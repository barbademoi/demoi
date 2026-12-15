'use client'

// Modulo Financeiro do BarberMeta.
// Estado salvo no Supabase via lib/financeiro/supabaseStore (substitui o
// armazenamento local window.storage original). A area de backup/exportar
// foi removida — o Supabase ja sincroniza entre aparelhos automaticamente.

/* eslint-disable @typescript-eslint/no-explicit-any */

import React, { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import {
  loadState as remoteLoad,
  saveState as remoteSave,
} from '@/lib/financeiro/supabaseStore'
import {
  buscarComissoesBarbermeta,
  buscarPremiacaoBarbermeta,
  type PremiacaoDaFolha,
  salvarComissaoBrutaBarbeiro,
  listarAjustesComissao,
  type AjusteComissao,
} from '@/lib/financeiro/serverActions'
import {
  nomeArquivoComprovante,
  nomeArquivoZip,
  selecionarParaZip,
} from '@/lib/financeiro/comprovantes'
// Régua das parcelas: quem aparece em qual mês, quanto vale ali, e o que cada
// escopo de exclusão/edição faz. Definição única — a tela não tem cópia.
import {
  decidir as decidirPremiacao,
  divergencia as divergenciaPremiacao,
  selo as seloPremiacao,
  linhaAutomatica,
  premiacaoManual,
  TIPO_PREMIACAO,
} from '@/lib/financeiro/premiacaoFolha'
import {
  addMonths,
  monthDiff,
  apareceNoMes as appearsIn,
  estaPaga as isDone,
  valorNoMes,
  descricaoNoMes,
  ehSerie,
  resumoEscopo,
  excluirParcela,
  excluirSerie,
  editarParcela,
  editarSerie,
} from '@/lib/financeiro/parcelas'
import {
  montarPreviaImport,
  aplicarImport,
  type ComissaoImportada,
  type PreviaImport,
} from '@/lib/financeiro/importComissoes'

// ---- Design tokens (alinhados com BarberMeta) ----------------------------
// Cada cor é uma variável com o valor de sempre como padrão: no /dashboard
// nada muda; no BarberMeta 2.0 (.fin-v2, components/bm2/bm2.css) elas viram
// o grafite, o metal da barbearia e o tema claro.
const C = {
  bg: 'var(--fin-bg, #08090D)',                 // BM background
  surface: 'var(--fin-surface, #0F1117)',       // BM surface
  surface2: 'var(--fin-surface2, #161820)',     // BM surface-2
  ink: 'var(--fin-ink, #EEF0F6)',               // BM text
  inkSoft: 'var(--fin-ink-soft, #C4CDD4)',
  faint: 'var(--fin-faint, #8B96A0)',
  line: 'var(--fin-line, #1E2028)',             // BM border
  primary: 'var(--fin-primary, #D2AE62)',       // brass/gold (mantido — combina com financeiro)
  primaryInk: 'var(--fin-primary-ink, #0F1117)', // texto sobre o primary
  primarySoft: 'var(--fin-primary-soft, rgba(210,174,98,0.18))',
  in: 'var(--fin-in, #4ADE80)',                 // entradas (verde)
  out: 'var(--fin-out, #F87171)',               // saidas (vermelho)
}

const FONT_BODY = "var(--fin-fonte, 'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif)"
const FONT_NUM = "var(--fin-fonte, 'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif)"

const brl = (n: any) =>
  (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
const pad = (n: number) => String(n).padStart(2, '0')

const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro']

// Timestamps do banco vêm em UTC. O dono lê a hora dele — sem forçar o fuso,
// um ajuste das 22h de São Paulo apareceria como do dia seguinte.
const fmtDataHoraBR = (iso: string) => {
  try {
    return new Date(iso).toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit', month: '2-digit', year: '2-digit',
      hour: '2-digit', minute: '2-digit',
    })
  } catch { return iso }
}
function currentMonth() { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}` }
function monthLabel(ym: string) { const [y, m] = ym.split('-').map(Number); return `${MESES[m - 1]} ${y}` }
const collabValue = (c: any, ym: string) => (c.type === 'comissao' ? Number(c.monthly && c.monthly[ym]) || 0 : Number(c.amount) || 0)

const EMPTY: any = { accounts: [], payables: [], receivables: [], collaborators: [], openings: {}, seenGuide: false }

// ---- Storage (agora via Supabase) ---------------------------------------
async function loadState() {
  return migrate({ ...EMPTY, ...(await remoteLoad() || {}) })
}
async function saveState(state: any) {
  await remoteSave(state)
}

function migrateBill(i: any, anchor: string) {
  const startMonth = i.startMonth || (i.dueDate ? i.dueDate.slice(0, 7) : anchor)
  const done = { ...(i.done || {}) }
  if (i.paid || i.received) done[startMonth] = true
  return { recurrence: 'once', installments: 1, ...i, scope: i.scope || 'empresa', startMonth, done }
}
function migrate(s: any) {
  const anchor = currentMonth()
  const base = (arr: any[]) => (arr || []).map((i: any) => ({ ...i, scope: i.scope || 'empresa' }))
  return {
    accounts: base(s.accounts),
    collaborators: (s.collaborators || []).map((c: any) => {
      const m: any = { ...c, scope: 'empresa' }
      if (m.type === 'comissao' && !m.monthly) m.monthly = m.amount ? { [currentMonth()]: m.amount } : {}
      // Descontos / bonus por mes (listas) e registro de pagamento por mes —
      // inicializa vazios pra colaboradores antigos (mantem compat).
      if (!m.descontos) m.descontos = {}
      if (!m.bonus) m.bonus = {}
      if (!m.paid) m.paid = {}
      return m
    }),
    payables: (s.payables || []).map((i: any) => migrateBill(i, anchor)),
    receivables: (s.receivables || []).map((i: any) => migrateBill(i, anchor)),
    openings: s.openings || {},
    seenGuide: s.seenGuide || false,
  }
}

// ---- Helpers de colaboradores (descontos / bonus / liquido / pagamento) --
const descontosDoMes = (c: any, ym: string): any[] => (c.descontos && c.descontos[ym]) || []
const descontoSumDoMes = (c: any, ym: string): number =>
  descontosDoMes(c, ym).reduce((s: number, d: any) => s + (Number(d.valor) || 0), 0)
const bonusDoMes = (c: any, ym: string): any[] => (c.bonus && c.bonus[ym]) || []
const bonusSumDoMes = (c: any, ym: string): number =>
  bonusDoMes(c, ym).reduce((s: number, b: any) => s + (Number(b.valor) || 0), 0)
const liquidoDoMes = (c: any, ym: string): number =>
  Math.max(0, collabValue(c, ym) - descontoSumDoMes(c, ym) + bonusSumDoMes(c, ym))
const isCollabPaid = (c: any, ym: string): boolean => !!(c.paid && c.paid[ym])
const collabPaidAccount = (c: any, ym: string): string | null => {
  const p = c.paid && c.paid[ym]
  return p && typeof p === 'object' ? p.account : null
}

const TIPOS_BONUS = ['Líder', 'Gincana', 'Meta batida', 'Outro']

// ---- Card de pagamento (SVG -> PNG) -------------------------------------
const CARD_W = 1080
const CARD_PAD = 56
const CARD_HEADER = 220
const CARD_FOOTER = 230
const ROW_H = 56

function computeCardHeight(numDescs: number, numBons: number): number {
  // header + (titulo "Bruto") + brutoRow + (descontos block) + (bonus block)
  // + (titulo "liquido") + footer
  let h = CARD_HEADER + ROW_H + 50  // header + label + bruto
  if (numDescs > 0) h += 50 + numDescs * ROW_H + 20
  if (numBons > 0)  h += 50 + numBons * ROW_H + 20
  h += 50 + ROW_H + CARD_FOOTER  // liquido + footer
  return h
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildCardSVG(p: any): string {
  const { barbeariaNome, logoData, colaboradorNome, mes, tipo, bruto, descs, bons, descSum, bonSum, liq } = p

  const W = CARD_W
  const H = computeCardHeight(descs.length, bons.length)
  const PAD = CARD_PAD
  const accent = '#D2AE62'
  const ink = '#EEF0F6'
  const inkSoft = '#C4CDD4'
  const faint = '#8B96A0'
  const surface = '#0F1117'
  const line = '#1E2028'
  const out = '#F87171'
  const inColor = '#4ADE80'

  const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const brlSVG = (n: number) =>
    'R$ ' + (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  // ── Header ──
  let y = PAD + 30
  let header = ''
  if (logoData) {
    header += `<image x="${PAD}" y="${PAD}" width="120" height="120" preserveAspectRatio="xMidYMid slice" href="${esc(logoData)}" clip-path="inset(0 round 24)" />`
    header += `<text x="${PAD + 144}" y="${PAD + 50}" font-family="Helvetica, Arial, sans-serif" font-size="22" font-weight="700" fill="${accent}" letter-spacing="3">PAGAMENTO</text>`
    header += `<text x="${PAD + 144}" y="${PAD + 86}" font-family="Helvetica, Arial, sans-serif" font-size="32" font-weight="700" fill="${ink}">${esc(barbeariaNome)}</text>`
    header += `<text x="${PAD + 144}" y="${PAD + 118}" font-family="Helvetica, Arial, sans-serif" font-size="22" fill="${faint}">${esc(mes)}</text>`
    y = PAD + 160
  } else {
    header += `<text x="${PAD}" y="${PAD + 28}" font-family="Helvetica, Arial, sans-serif" font-size="22" font-weight="700" fill="${accent}" letter-spacing="3">PAGAMENTO</text>`
    header += `<text x="${PAD}" y="${PAD + 70}" font-family="Helvetica, Arial, sans-serif" font-size="40" font-weight="700" fill="${ink}">${esc(barbeariaNome)}</text>`
    header += `<text x="${PAD}" y="${PAD + 104}" font-family="Helvetica, Arial, sans-serif" font-size="22" fill="${faint}">${esc(mes)}</text>`
    y = PAD + 140
  }

  // ── Linha divisória + nome do colaborador ──
  header += `<line x1="${PAD}" y1="${y}" x2="${W - PAD}" y2="${y}" stroke="${line}" stroke-width="1"/>`
  y += 50
  header += `<text x="${PAD}" y="${y}" font-family="Georgia, serif" font-size="46" font-weight="700" fill="${ink}">${esc(colaboradorNome)}</text>`
  y += 32
  header += `<text x="${PAD}" y="${y}" font-family="Helvetica, Arial, sans-serif" font-size="20" fill="${faint}">${tipo === 'comissao' ? 'Comissão' : 'Salário'} · ${esc(mes)}</text>`
  y += 50

  // ── Bruto ──
  let body = ''
  body += `<text x="${PAD}" y="${y}" font-family="Helvetica, Arial, sans-serif" font-size="18" font-weight="600" fill="${faint}" letter-spacing="2">BRUTO</text>`
  y += 12
  body += `<text x="${PAD}" y="${y + 32}" font-family="Helvetica, Arial, sans-serif" font-size="40" font-weight="700" fill="${ink}">${brlSVG(bruto)}</text>`
  y += 60

  // ── Descontos ──
  if (descs.length > 0) {
    y += 10
    body += `<text x="${PAD}" y="${y}" font-family="Helvetica, Arial, sans-serif" font-size="18" font-weight="600" fill="${out}" letter-spacing="2">DESCONTOS</text>`
    y += 22
    for (const d of descs) {
      body += `<text x="${PAD}" y="${y + 24}" font-family="Helvetica, Arial, sans-serif" font-size="22" fill="${inkSoft}">${esc(d.tipo)}${d.obs ? ' · ' + esc(d.obs) : ''}</text>`
      body += `<text x="${W - PAD}" y="${y + 24}" font-family="Helvetica, Arial, sans-serif" font-size="22" font-weight="600" fill="${out}" text-anchor="end">− ${brlSVG(d.valor)}</text>`
      y += ROW_H
    }
    body += `<text x="${W - PAD}" y="${y + 6}" font-family="Helvetica, Arial, sans-serif" font-size="20" font-weight="700" fill="${out}" text-anchor="end">Total: − ${brlSVG(descSum)}</text>`
    y += 36
  }

  // ── Bonus ──
  if (bons.length > 0) {
    y += 10
    body += `<text x="${PAD}" y="${y}" font-family="Helvetica, Arial, sans-serif" font-size="18" font-weight="600" fill="${inColor}" letter-spacing="2">BÔNUS</text>`
    y += 22
    for (const b of bons) {
      body += `<text x="${PAD}" y="${y + 24}" font-family="Helvetica, Arial, sans-serif" font-size="22" fill="${inkSoft}">${esc(b.tipo)}${b.obs ? ' · ' + esc(b.obs) : ''}</text>`
      body += `<text x="${W - PAD}" y="${y + 24}" font-family="Helvetica, Arial, sans-serif" font-size="22" font-weight="600" fill="${inColor}" text-anchor="end">+ ${brlSVG(b.valor)}</text>`
      y += ROW_H
    }
    body += `<text x="${W - PAD}" y="${y + 6}" font-family="Helvetica, Arial, sans-serif" font-size="20" font-weight="700" fill="${inColor}" text-anchor="end">Total: + ${brlSVG(bonSum)}</text>`
    y += 36
  }

  // ── Liquido (destaque dourado) ──
  y += 30
  body += `<rect x="${PAD - 20}" y="${y - 8}" width="${W - 2 * PAD + 40}" height="120" rx="20" fill="${accent}"/>`
  body += `<text x="${W / 2}" y="${y + 26}" font-family="Helvetica, Arial, sans-serif" font-size="18" font-weight="700" fill="${surface}" letter-spacing="3" text-anchor="middle">LÍQUIDO A RECEBER</text>`
  body += `<text x="${W / 2}" y="${y + 90}" font-family="Georgia, serif" font-size="64" font-weight="700" fill="${surface}" text-anchor="middle">${brlSVG(liq)}</text>`
  y += 140

  // ── Footer ──
  const footer = `<text x="${W / 2}" y="${H - 50}" font-family="Helvetica, Arial, sans-serif" font-size="18" fill="${faint}" text-anchor="middle">Gerado pelo BarberMeta · Controle Financeiro</text>`

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    <rect width="${W}" height="${H}" fill="${surface}"/>
    <rect x="0" y="0" width="${W}" height="6" fill="${accent}"/>
    ${header}
    ${body}
    ${footer}
  </svg>`
}

// ---- UI primitives -------------------------------------------------------
function Field({ label, children, grow = '1 1 140px' }: any) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: grow }}>
      <span style={{ fontSize: 12, color: C.inkSoft, fontWeight: 600, letterSpacing: 0.2 }}>{label}</span>
      {children}
    </label>
  )
}
const inputStyle: React.CSSProperties = {
  fontFamily: FONT_BODY, fontSize: 15, color: C.ink, background: C.surface2,
  border: `1px solid ${C.line}`, borderRadius: 10, padding: '11px 12px',
  outline: 'none', width: '100%', boxSizing: 'border-box', colorScheme: 'dark',
}
function Btn({ children, onClick, tone = 'primary', small, type = 'button' as 'button' }: any) {
  const tones: any = {
    primary: { bg: C.primary, fg: C.primaryInk, bd: C.primary },
    ghost: { bg: 'transparent', fg: C.inkSoft, bd: C.line },
    danger: { bg: 'transparent', fg: C.out, bd: 'transparent' },
  }
  const t = tones[tone]
  return (
    <button type={type} onClick={onClick}
      style={{ fontFamily: FONT_BODY, fontWeight: 600, fontSize: small ? 13 : 15, color: t.fg, background: t.bg,
        border: `1px solid ${t.bd}`, borderRadius: 10, padding: small ? '7px 12px' : '11px 18px', cursor: 'pointer', whiteSpace: 'nowrap' }}
      onMouseDown={(e: any) => (e.currentTarget.style.filter = 'brightness(.92)')}
      onMouseUp={(e: any) => (e.currentTarget.style.filter = 'none')}
      onMouseLeave={(e: any) => (e.currentTarget.style.filter = 'none')}>
      {children}
    </button>
  )
}
function Card({ children, style }: any) {
  return <div style={{ background: C.surface, border: `1px solid ${C.line}`, borderRadius: 16, padding: 20, ...style }}>{children}</div>
}
function Empty({ children }: any) {
  return <div style={{ textAlign: 'center', padding: '32px 16px', color: C.faint, fontSize: 14, border: `1px dashed ${C.line}`, borderRadius: 12 }}>{children}</div>
}
function Num({ value, color = C.ink, size = 15, weight = 600 }: any) {
  return <span style={{ fontFamily: FONT_NUM, fontSize: size, color, fontWeight: weight, fontVariantNumeric: 'tabular-nums' }}>{brl(value)}</span>
}
function Badge({ children, color }: any) {
  return <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: 0.5, textTransform: 'uppercase', color, border: `1px solid ${color}`, padding: '2px 7px', borderRadius: 6, display: 'inline-block' }}>{children}</span>
}
const rowStyle = (accent: string, muted?: boolean): React.CSSProperties => ({
  background: C.surface, border: `1px solid ${C.line}`, borderLeft: `3px solid ${muted ? C.line : accent}`,
  borderRadius: 12, padding: '13px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12,
})
const linkStyle: React.CSSProperties = { color: C.primary, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 2 }

function MonthNav({ month, setMonth }: any) {
  const now = currentMonth()
  const arrow = (label: string, onClick: () => void) => (
    <button onClick={onClick} aria-label={label} style={{ fontFamily: FONT_BODY, fontSize: 20, lineHeight: 1, color: C.ink, background: C.surface2, border: `1px solid ${C.line}`, borderRadius: 9, width: 38, height: 38, cursor: 'pointer' }}>
      {label}
    </button>
  )
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, marginBottom: 18 }}>
      {arrow('‹', () => setMonth(addMonths(month, -1)))}
      <div style={{ textAlign: 'center', minWidth: 168 }}>
        <div style={{ fontSize: 16.5, fontWeight: 700, color: C.ink }}>{monthLabel(month)}</div>
        {month !== now && (
          <button onClick={() => setMonth(now)} style={{ fontFamily: FONT_BODY, fontSize: 12, color: C.primary, background: 'none', border: 'none', cursor: 'pointer', padding: '2px 0 0' }}>
            voltar para {monthLabel(now)}
          </button>
        )}
      </div>
      {arrow('›', () => setMonth(addMonths(month, 1)))}
    </div>
  )
}

// ---- App -----------------------------------------------------------------
interface ControleFinanceiroProps {
  barbeariaNome?: string
  barbeariaLogo?: string | null
  /** Dentro do BarberMeta 2.0: sem fundo de tela cheia, sem "Voltar" e sem o título (a casca do 2.0 já mostra). */
  embutido?: boolean
}

export default function ControleFinanceiro({ barbeariaNome = '', barbeariaLogo = null, embutido = false }: ControleFinanceiroProps = {}) {
  const [state, setState] = useState<any>(EMPTY)
  const [tab, setTab] = useState('overview')
  const [scope, setScope] = useState('empresa')
  const [month, setMonth] = useState(currentMonth())
  const [ready, setReady] = useState(false)
  const first = useRef(true)

  useEffect(() => {
    const id = 'fin-fonts'
    if (embutido) return // o 2.0 usa a letra dele
    if (typeof document !== 'undefined' && !document.getElementById(id)) {
      const l = document.createElement('link')
      l.id = id; l.rel = 'stylesheet'
      l.href = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&display=swap'
      document.head.appendChild(l)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { loadState().then((s: any) => { setState(s); setReady(true) }) }, [])
  useEffect(() => {
    if (!ready) return
    if (first.current) { first.current = false; return }
    saveState(state)
  }, [state, ready])

  // Auto-sync das comissoes do BarberMeta:
  // Apos carregar o state, busca a comissao acumulada do CICLO ATUAL e
  // atualiza monthly[mesAno] dos colaboradores tipo 'comissao' que ja
  // existem (matching por nome, case-insensitive). NAO cria novos — quem
  // ainda nao foi importado nem aparece (o botao de importar faz isso).
  // Colaboradores tipo 'salario' ou de scope 'pessoal' ficam intocados.
  //
  // Aqui o ciclo atual E' o certo, e por isso a chamada segue sem `ym`: este
  // sync existe pra manter o mes corrente vivo sozinho. Meses passados nao
  // sao mexidos por ele — quem escolhe outro mes e' o botao de importar, com
  // o mes da tela e confirmacao antes de sobrescrever.
  const synced = useRef(false)
  useEffect(() => {
    if (!ready || synced.current) return
    synced.current = true
    const temComissao = state.collaborators.some(
      (c: any) => c.scope === 'empresa' && c.type === 'comissao',
    )
    if (!temComissao) return
    buscarComissoesBarbermeta().then((res) => {
      if ('error' in res) return
      const { mesAno, barbeiros } = res
      const norm = (s: string) => s.trim().toLowerCase()
      const mapa = new Map(barbeiros.map((b) => [norm(b.nome), b]))
      setState((s: any) => ({
        ...s,
        collaborators: s.collaborators.map((c: any) => {
          if (c.scope !== 'empresa' || c.type !== 'comissao') return c
          const b = mapa.get(norm(c.name))
          if (b === undefined) return c
          // Carimba o barbeiroId em quem foi importado antes de existir esse
          // vínculo. É ele que permite a edição gravar de volta no BarberMeta
          // em vez de só no blob do Financeiro — o nome sozinho não serve como
          // chave: dois barbeiros podem trocar de nome, e um nome digitado
          // diferente quebraria o vínculo em silêncio.
          const jaCasa = c.barbeiroId === b.id && (c.monthly?.[mesAno] ?? null) === b.comissao
          if (jaCasa) return c
          return {
            ...c,
            barbeiroId: b.id,
            monthly: { ...(c.monthly || {}), [mesAno]: b.comissao },
          }
        }),
      }))
    }).catch(() => { /* sync silencioso, ignora erros */ })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  // Aceita objeto (uso historico) ou funcao do estado atual. A forma de funcao
  // existe pra patch assincrono — o rollback de uma gravacao que falhou nao
  // pode partir de um `state` capturado antes da requisicao.
  const update = (patch: any) =>
    setState((s: any) => ({ ...s, ...(typeof patch === 'function' ? patch(s) : patch) }))

  const [showGuide, setShowGuide] = useState(false)
  const isEmpty = state.accounts.length === 0 && state.payables.length === 0 && state.receivables.length === 0 && state.collaborators.length === 0
  useEffect(() => {
    if (ready && isEmpty && !state.seenGuide) setShowGuide(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])
  const closeGuide = () => { setShowGuide(false); if (!state.seenGuide) update({ seenGuide: true }) }

  const accountsSum = (sf: string) => state.accounts.filter((a: any) => a.scope === sf).reduce((a: number, x: any) => a + (Number(x.balance) || 0), 0)
  const computeScope = (sf: string) => {
    const f = (arr: any[]) => arr.filter((i: any) => i.scope === sf)
    const caixa = accountsSum(sf)
    const aPagar = f(state.payables).filter((p: any) => appearsIn(p, month) && !isDone(p, month)).reduce((a: number, x: any) => a + valorNoMes(x, month), 0)
    const aReceber = f(state.receivables).filter((r: any) => appearsIn(r, month) && !isDone(r, month)).reduce((a: number, x: any) => a + valorNoMes(x, month), 0)
    const pago = f(state.payables).filter((p: any) => appearsIn(p, month) && isDone(p, month)).reduce((a: number, x: any) => a + valorNoMes(x, month), 0)
    const recebido = f(state.receivables).filter((r: any) => appearsIn(r, month) && isDone(r, month)).reduce((a: number, x: any) => a + valorNoMes(x, month), 0)
    // Folha (a pagar) = soma do LIQUIDO dos colaboradores ainda nao pagos
    // no mes. Quem ja foi pago saiu do caixa e nao conta mais como saida
    // prevista — entra em pagoFolha (realizado).
    const folha = f(state.collaborators).filter((c: any) => !isCollabPaid(c, month)).reduce((a: number, c: any) => a + liquidoDoMes(c, month), 0)
    const pagoFolha = f(state.collaborators).filter((c: any) => isCollabPaid(c, month)).reduce((a: number, c: any) => a + liquidoDoMes(c, month), 0)
    const sobra = caixa + aReceber - aPagar - folha
    return { caixa, aPagar, aReceber, pago, recebido, folha, pagoFolha, sobra }
  }
  const empresaT = computeScope('empresa')
  const pessoalT = computeScope('pessoal')
  const scoped = scope === 'empresa' ? empresaT : pessoalT
  const combined = {
    caixa: empresaT.caixa + pessoalT.caixa,
    aPagar: empresaT.aPagar + pessoalT.aPagar,
    aReceber: empresaT.aReceber + pessoalT.aReceber,
    pago: empresaT.pago + pessoalT.pago,
    recebido: empresaT.recebido + pessoalT.recebido,
    folha: empresaT.folha + pessoalT.folha,
    pagoFolha: empresaT.pagoFolha + pessoalT.pagoFolha,
    sobra: empresaT.sobra + pessoalT.sobra,
  }
  const caixa = scoped.caixa
  const folha = scoped.folha

  const adjustAccount = (accounts: any[], accId: string | null, delta: number) =>
    accId ? accounts.map((a: any) => (a.id === accId ? { ...a, balance: (Number(a.balance) || 0) + delta } : a)) : accounts
  const settleBill = (listKey: string, sign: number) => (id: string, ym: string, accId: string | null) => {
    const list = state[listKey]
    const bill = list.find((b: any) => b.id === id)
    if (!bill) return
    const amt = valorNoMes(bill, ym)
    update({
      [listKey]: list.map((b: any) => (b.id === id ? { ...b, done: { ...(b.done || {}), [ym]: accId ? { account: accId } : true } } : b)),
      accounts: adjustAccount(state.accounts, accId, sign * amt),
    })
  }
  const unsettleBill = (listKey: string, sign: number) => (id: string, ym: string) => {
    const list = state[listKey]
    const bill = list.find((b: any) => b.id === id)
    if (!bill) return
    const prev = bill.done && bill.done[ym]
    const accId = prev && typeof prev === 'object' ? prev.account : null
    const amt = valorNoMes(bill, ym)
    const nextDone = { ...(bill.done || {}) }
    delete nextDone[ym]
    update({
      [listKey]: list.map((b: any) => (b.id === id ? { ...b, done: nextDone } : b)),
      accounts: adjustAccount(state.accounts, accId, -sign * amt),
    })
  }
  const tabs = [
    { id: 'overview', label: 'Visão geral' },
    { id: 'payables', label: 'A pagar' },
    { id: 'receivables', label: 'A receber' },
    { id: 'collaborators', label: 'Colaboradores' },
    { id: 'accounts', label: 'Caixa' },
  ].filter((t) => !(t.id === 'collaborators' && scope === 'pessoal'))
  const showMonth = ['overview', 'payables', 'receivables', 'collaborators'].includes(tab)

  useEffect(() => {
    if (scope === 'pessoal' && tab === 'collaborators') setTab('overview')
  }, [scope, tab])

  return (
    <div style={{ background: embutido ? 'transparent' : C.bg, minHeight: embutido ? undefined : '100vh', fontFamily: FONT_BODY, color: C.ink }}>
      <style>{`
        input::placeholder, textarea::placeholder { color: ${C.faint}; }
        select option { background: ${C.surface2}; color: ${C.ink}; }
        ::selection { background: ${C.primarySoft}; }
        * { -webkit-font-smoothing: antialiased; }
      `}</style>

      <div style={embutido ? { padding: '4px 16px 32px' } : { maxWidth: 920, margin: '0 auto', padding: '28px 18px 64px' }}>
        {!embutido && (
          <div style={{ marginBottom: 18 }}>
            <Link href="/dashboard" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontFamily: FONT_BODY, fontSize: 13, fontWeight: 600, color: C.inkSoft, background: C.surface, border: `1px solid ${C.line}`, borderRadius: 9, padding: '8px 14px', textDecoration: 'none' }}>
              <span aria-hidden>←</span> Voltar ao BarberMeta
            </Link>
          </div>
        )}
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: embutido ? 'center' : 'flex-start', gap: embutido ? 10 : 16, flexWrap: 'wrap', marginBottom: embutido ? 14 : 20 }}>
          <div>
            {!embutido && (
              <>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.5, color: C.primary, textTransform: 'uppercase', marginBottom: 2 }}>BarberMeta</div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                  <span style={{ fontWeight: 700, fontSize: 25, letterSpacing: -0.4, color: C.ink }}>Controle Financeiro</span>
                  <span style={{ width: 7, height: 7, borderRadius: 8, background: C.primary, display: 'inline-block' }} />
                </div>
                <p style={{ margin: '4px 0 0', color: C.inkSoft, fontSize: 14 }}>Entradas, saídas, equipe e caixa — por mês, pessoa e empresa.</p>
              </>
            )}
            <button onClick={() => setShowGuide(true)} style={{ marginTop: embutido ? 0 : 8, fontFamily: FONT_BODY, fontSize: 13, fontWeight: 600, color: C.primary, background: 'transparent', border: `1px solid ${C.line}`, borderRadius: 9, padding: embutido ? '9px 14px' : '6px 12px', cursor: 'pointer' }}>
              Como usar
            </button>
          </div>
          <div style={{ display: 'flex', background: C.surface, border: `1px solid ${C.line}`, borderRadius: 12, padding: 4 }}>
            {[['empresa', 'Empresa'], ['pessoal', 'Pessoal']].map(([id, label]) => {
              const active = scope === id
              return (
                <button key={id} onClick={() => setScope(id)} style={{ fontFamily: FONT_BODY, fontWeight: 600, fontSize: 13.5, color: active ? C.primaryInk : C.inkSoft, background: active ? C.primary : 'transparent', border: 'none', borderRadius: 9, padding: '8px 16px', cursor: 'pointer' }}>{label}</button>
              )
            })}
          </div>
        </header>

        <nav style={{ display: 'flex', gap: 6, flexWrap: 'wrap', background: C.surface, border: `1px solid ${C.line}`, borderRadius: 14, padding: 6, marginBottom: 22 }}>
          {tabs.map((t) => {
            const active = tab === t.id
            return (
              <button key={t.id} onClick={() => setTab(t.id)} style={{ flex: '1 1 auto', fontFamily: FONT_BODY, fontWeight: 600, fontSize: 14, color: active ? C.ink : C.inkSoft, background: active ? C.surface2 : 'transparent', border: active ? `1px solid ${C.line}` : '1px solid transparent', borderRadius: 9, padding: '9px 10px', cursor: 'pointer' }}>{t.label}</button>
            )
          })}
        </nav>

        {!ready ? (
          <Empty>Carregando seus dados…</Empty>
        ) : (
          <>
            {showMonth && <MonthNav month={month} setMonth={setMonth} />}
            {tab === 'overview' && <Overview {...{ scoped, combined, scope, month, setTab }} />}
            {tab === 'payables' && <Payables state={state} update={update} scope={scope} month={month} setMonth={setMonth} onSettle={settleBill('payables', -1)} onUnsettle={unsettleBill('payables', -1)} />}
            {tab === 'receivables' && <Receivables state={state} update={update} scope={scope} month={month} setMonth={setMonth} onSettle={settleBill('receivables', +1)} onUnsettle={unsettleBill('receivables', +1)} />}
            {tab === 'collaborators' && <Collaborators state={state} update={update} scope={scope} folha={folha} month={month} barbeariaNome={barbeariaNome} barbeariaLogo={barbeariaLogo} embutido={embutido} />}
            {tab === 'accounts' && <Accounts state={state} update={update} scope={scope} caixa={caixa} />}
          </>
        )}
      </div>

      {showGuide && <Guide onClose={closeGuide} />}
    </div>
  )
}

function Guide({ onClose }: any) {
  const steps = [
    ['Escolha o perfil', 'No topo, alterne entre Empresa (a barbearia) e Pessoal. Tudo fica separado entre os dois — contas, equipe e caixa.'],
    ['Cadastre seu caixa', 'Na aba Caixa, adicione onde está o dinheiro (conta no banco, dinheiro, Pix) e quanto tem em cada um.'],
    ['Lance as contas a pagar', 'Na aba A pagar, coloque aluguel, produtos, etc. Escolha se é Única, Fixa (todo mês) ou Parcelada, e informe o dia do vencimento.'],
    ['Lance o que tem a receber', 'Na aba A receber, registre valores que vão entrar.'],
    ['Cadastre a equipe', 'Na aba Colaboradores (só na Empresa), adicione barbeiros, recepcionistas e qualquer pessoa da equipe — com salário fixo ou comissão. A comissão você informa o valor a cada mês.'],
    ['Navegue pelos meses', 'Use as setas para mudar de mês. Conta fixa aparece sozinha todos os meses; o que você marca como pago é por mês.'],
    ['Marque pago/recebido pelo caixa', 'Ao marcar uma conta como paga, o app pergunta de qual caixa saiu e desconta dali. Ao receber, pergunta em qual caixa entrou e soma. Assim seu saldo fica sempre real.'],
    ['Veja o que sobra', 'Na Visão geral, o demonstrativo mostra quanto deve sobrar no mês. Como o dinheiro entra e sai do caixa de verdade, o saldo já segue certo para o mês seguinte.'],
  ]
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, zIndex: 50 }}>
      <div onClick={(e: any) => e.stopPropagation()} style={{ background: C.surface, border: `1px solid ${C.line}`, borderRadius: 16, maxWidth: 520, width: '100%', maxHeight: '86vh', overflowY: 'auto', padding: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 6 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.5, color: C.primary, textTransform: 'uppercase' }}>BarberMeta</div>
            <div style={{ fontSize: 19, fontWeight: 700, color: C.ink }}>Como usar — passo a passo</div>
          </div>
          <button onClick={onClose} aria-label="Fechar" style={{ fontSize: 20, lineHeight: 1, color: C.inkSoft, background: 'transparent', border: 'none', cursor: 'pointer', padding: 4 }}>✕</button>
        </div>
        <p style={{ fontSize: 13, color: C.faint, margin: '0 0 16px' }}>Leva 1 minuto. Seus dados ficam salvos sozinhos, na nuvem (sincroniza entre aparelhos).</p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {steps.map(([title, body], idx) => (
            <div key={idx} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <div style={{ flexShrink: 0, width: 26, height: 26, borderRadius: 13, background: C.primary, color: C.primaryInk, fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{idx + 1}</div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14.5, fontWeight: 700, color: C.ink }}>{title}</div>
                <div style={{ fontSize: 13, color: C.inkSoft, marginTop: 2 }}>{body}</div>
              </div>
            </div>
          ))}
        </div>

        <button onClick={onClose} style={{ marginTop: 20, width: '100%', fontFamily: FONT_BODY, fontWeight: 700, fontSize: 15, color: C.primaryInk, background: C.primary, border: 'none', borderRadius: 10, padding: '12px 16px', cursor: 'pointer' }}>
          Entendi, começar
        </button>
      </div>
    </div>
  )
}

function Overview({ scoped, combined, scope, month, setTab }: any) {
  const [view, setView] = useState('scope')
  const t = view === 'all' ? combined : scoped
  const single = view !== 'all'
  const scopeLabel = scope === 'empresa' ? 'Empresa' : 'Pessoal'
  const viewLabel = view === 'all' ? 'Empresa + Pessoal' : scopeLabel
  const sobraColor = t.sobra >= 0 ? C.in : C.out

  const segBtn = (id: string, label: string) => {
    const active = view === id
    return (
      <button onClick={() => setView(id)} style={{
        flex: '1 1 auto', fontFamily: FONT_BODY, fontWeight: 600, fontSize: 13.5,
        color: active ? C.primaryInk : C.inkSoft, background: active ? C.primary : 'transparent',
        border: 'none', borderRadius: 9, padding: '9px 14px', cursor: 'pointer',
      }}>{label}</button>
    )
  }

  const Line = ({ label, value, color, onClick, sub, strong }: any) => (
    <div onClick={onClick} style={{
      display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12,
      padding: strong ? '14px 6px 2px' : '11px 6px', borderTop: strong ? `1px solid ${C.line}` : 'none',
      marginTop: strong ? 4 : 0, cursor: onClick ? 'pointer' : 'default',
    }}>
      <div style={{ minWidth: 0 }}>
        <span style={{ fontSize: strong ? 15.5 : 14, fontWeight: strong ? 700 : 500, color: strong ? C.ink : C.inkSoft }}>{label}</span>
        {sub && <div style={{ fontSize: 11.5, color: C.faint, marginTop: 2 }}>{sub}</div>}
      </div>
      <Num value={value} color={color} size={strong ? 26 : 15.5} weight={strong ? 700 : 600} />
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', background: C.surface, border: `1px solid ${C.line}`, borderRadius: 12, padding: 4 }}>
        {segBtn('scope', `Só ${scopeLabel}`)}
        {segBtn('all', 'Empresa + Pessoal')}
      </div>

      {/* Card "Ja realizado em <mes>" — soma do que ja entrou e ja saiu
          do caixa. So aparece quando ha algo pra mostrar. */}
      {(t.pago > 0 || t.recebido > 0 || (t.pagoFolha || 0) > 0) && (
        <Card style={{ padding: '8px 18px 14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 6px 4px' }}>
            <div style={{ fontSize: 13, color: C.inkSoft, fontWeight: 600 }}>Já realizado em {monthLabel(month)}</div>
            <Badge color={C.in}>Concluído</Badge>
          </div>
          <Line
            label="✓ Já recebido"
            value={t.recebido}
            color={C.in}
            sub={t.recebido > 0 ? 'entrou no caixa' : undefined}
            onClick={() => setTab('receivables')}
          />
          <Line
            label="✓ Já pago (contas)"
            value={t.pago}
            color={C.out}
            sub={t.pago > 0 ? 'saiu do caixa' : undefined}
            onClick={() => setTab('payables')}
          />
          {(t.pagoFolha || 0) > 0 && (
            <Line
              label="✓ Já pago à equipe"
              value={t.pagoFolha}
              color={C.out}
              sub="líquido (já com descontos)"
              onClick={() => setTab('collaborators')}
            />
          )}
        </Card>
      )}

      <Card style={{ padding: '8px 18px 18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 6px 4px' }}>
          <div style={{ fontSize: 13, color: C.inkSoft, fontWeight: 600 }}>Demonstrativo de {monthLabel(month)}</div>
          <Badge color={C.primary}>{viewLabel}</Badge>
        </div>
        <Line label="Em caixa agora" value={t.caixa} color={C.ink} sub="saldo atual das suas contas" onClick={() => setTab('accounts')} />
        <Line label="+ A receber (falta entrar)" value={t.aReceber} color={C.in} onClick={() => setTab('receivables')} />
        <Line label="− A pagar (falta pagar)" value={t.aPagar} color={C.out} onClick={() => setTab('payables')} />
        {!(single && scope === 'pessoal') && (
          <Line label="− Folha (equipe)" value={t.folha} color={C.ink} onClick={() => setTab('collaborators')} />
        )}
        <Line label={`= Sobra prevista em ${monthLabel(month)}`} value={t.sobra} color={sobraColor} strong />
      </Card>

      <p style={{ fontSize: 12.5, color: C.faint, textAlign: 'center', margin: 0 }}>
        Ao marcar contas como pagas/recebidas, o dinheiro entra e sai do caixa real — então o saldo já segue certo para o mês seguinte, sem precisar transferir nada à mão.
      </p>
      <p style={{ fontSize: 13, color: C.faint, textAlign: 'center', margin: 0 }}>
        {single ? `Mostrando só ${scopeLabel}.` : 'Mostrando Empresa e Pessoal somados.'} Use as setas acima para mudar de mês; toque numa linha para abrir a aba.
      </p>
    </div>
  )
}

/**
 * CONFIRMAÇÃO DE ESCOPO — o que acontece com as outras parcelas.
 *
 * Existe porque o botão ✕ apagava o registro inteiro no clique, e com ele as
 * parcelas passadas já pagas. Quem quisesse tirar só a do mês não tinha como.
 *
 * Os dois botões são DELIBERADAMENTE diferentes — um tom, um tamanho e um
 * texto cada. Dois botões parecidos lado a lado, num diálogo destrutivo, é
 * convite a clicar no errado; e aqui o errado apaga um ano de histórico.
 */
function ModalEscopo({ titulo, aviso, rotuloUma, rotuloTodas, explicaUma, explicaTodas, onUma, onTodas, onCancelar }: any) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      onClick={onCancelar}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, zIndex: 60 }}
    >
      <div
        onClick={(e: any) => e.stopPropagation()}
        style={{ background: C.surface, border: `1px solid ${C.line}`, borderRadius: 16, padding: 20, maxWidth: 460, width: '100%', display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <div style={{ fontSize: 16.5, fontWeight: 700, color: C.ink }}>{titulo}</div>

        {aviso && (
          <div style={{ fontSize: 13, lineHeight: 1.5, color: C.inkSoft, background: C.bg, border: `1px solid ${C.line}`, borderRadius: 10, padding: '10px 12px' }}>
            {aviso}
          </div>
        )}

        {/* Cada opção traz a própria explicação, colada no botão. Um parágrafo
            solto acima obrigaria a pessoa a lembrar qual frase era de qual
            botão na hora de clicar. */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <Btn onClick={onUma}>{rotuloUma}</Btn>
            <p style={{ margin: '6px 2px 0', fontSize: 12.5, lineHeight: 1.45, color: C.faint }}>{explicaUma}</p>
          </div>
          <div>
            <Btn tone="ghost" onClick={onTodas}>{rotuloTodas}</Btn>
            <p style={{ margin: '6px 2px 0', fontSize: 12.5, lineHeight: 1.45, color: C.faint }}>{explicaTodas}</p>
          </div>
        </div>

        <div style={{ borderTop: `1px solid ${C.line}`, paddingTop: 12 }}>
          <Btn small tone="ghost" onClick={onCancelar}>Cancelar</Btn>
        </div>
      </div>
    </div>
  )
}

/** Confirmação sem escopo — conta única, onde "todas" não quer dizer nada. */
function ModalSimples({ titulo, texto, rotuloConfirmar, onConfirmar, onCancelar }: any) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      onClick={onCancelar}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, zIndex: 60 }}
    >
      <div
        onClick={(e: any) => e.stopPropagation()}
        style={{ background: C.surface, border: `1px solid ${C.line}`, borderRadius: 16, padding: 20, maxWidth: 420, width: '100%', display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <div style={{ fontSize: 16.5, fontWeight: 700, color: C.ink }}>{titulo}</div>
        <div style={{ fontSize: 13.5, lineHeight: 1.5, color: C.inkSoft }}>{texto}</div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Btn onClick={onConfirmar}>{rotuloConfirmar}</Btn>
          <Btn tone="ghost" onClick={onCancelar}>Cancelar</Btn>
        </div>
      </div>
    </div>
  )
}

function BillSection({ items, scope, month, setMonth, onAdd, onSettle, onUnsettle, onRemove, onRemoveParcela, onEditParcela, onEditSerie, onMove, accounts, pickPrompt, showDest, destLabel, accent, addLabel, doneLabel }: any) {
  const [desc, setDesc] = useState('')
  const [amount, setAmount] = useState('')
  const [due, setDue] = useState('')
  const [recurrence, setRecurrence] = useState('once')
  const [installments, setInstallments] = useState('2')
  const [dueDay, setDueDay] = useState('')
  const [editId, setEditId] = useState<string | null>(null)
  const [eDesc, setEDesc] = useState('')
  const [eAmount, setEAmount] = useState('')
  const [eDue, setEDue] = useState('')
  const [eRec, setERec] = useState('once')
  const [eInst, setEInst] = useState('2')
  const [eDay, setEDay] = useState('')
  const [dest, setDest] = useState('')
  const [eDest, setEDest] = useState('')
  const [payingId, setPayingId] = useState<string | null>(null)
  // Conta aguardando confirmação de exclusão, e escopo já escolhido pra edição.
  // `editScope` guarda a resposta do modal até o Salvar — a pergunta é feita
  // ANTES do formulário abrir, como manda o fluxo: quem já decidiu "só esta"
  // não deve descobrir no fim que mudou tudo.
  const [removendo, setRemovendo] = useState<any | null>(null)
  const [perguntandoEdicao, setPerguntandoEdicao] = useState<any | null>(null)
  const [editScope, setEditScope] = useState<'uma' | 'serie'>('serie')
  const scopeLabel = scope === 'empresa' ? 'Empresa' : 'Pessoal'
  const otherLabel = scope === 'empresa' ? 'Pessoal' : 'Empresa'

  const submit = () => {
    if (!desc.trim() || !amount) return
    const startMonth = recurrence === 'once' ? (due ? due.slice(0, 7) : month) : month
    const day = (recurrence === 'fixed' || recurrence === 'installments') && dueDay ? Math.min(31, Math.max(1, parseInt(dueDay) || 0)) : null
    onAdd({
      id: uid(), scope, description: desc.trim(), amount: parseFloat(amount), dueDate: recurrence === 'once' ? due : '', dueDay: day,
      recurrence, installments: recurrence === 'installments' ? Math.max(2, parseInt(installments) || 2) : 1,
      destAccount: showDest && dest ? dest : null,
      startMonth, done: {},
    })
    setDesc(''); setAmount(''); setDue(''); setRecurrence('once'); setInstallments('2'); setDueDay(''); setDest('')
    if (startMonth !== month) setMonth(startMonth)
  }

  const appearing = items.filter((i: any) => i.scope === scope && appearsIn(i, month))
  const pending = appearing.filter((i: any) => !isDone(i, month))
  const done = appearing.filter((i: any) => isDone(i, month))
  const totalPending = pending.reduce((a: number, x: any) => a + valorNoMes(x, month), 0)

  const meta = (i: any) => {
    if (i.recurrence === 'fixed') return i.dueDay ? `Fixa · vence todo dia ${i.dueDay}` : 'Fixa · repete todo mês'
    if (i.recurrence === 'installments') {
      const d = i.dueDay ? ` · vence dia ${i.dueDay}` : ''
      return `Parcela ${monthDiff(month, i.startMonth) + 1}/${i.installments}${d} · total ${brl(i.amount * i.installments)}${i.overrides && i.overrides[month] ? ' · valor ajustado só nesta' : ''}`
    }
    return i.dueDate ? `Vence ${fmtDate(i.dueDate)}` : 'Lançamento único'
  }
  const destName = (i: any) => {
    if (!i.destAccount) return null
    const a = accounts.find((x: any) => x.id === i.destAccount)
    return a ? a.name : null
  }

  const abrirFormulario = (i: any, escopo: 'uma' | 'serie') => {
    setEditScope(escopo)
    setPerguntandoEdicao(null)
    abrirEdicao(i, escopo)
  }
  // Conta única vai direto; série pergunta o escopo primeiro.
  const startEdit = (i: any) => {
    if (!ehSerie(i)) { setEditScope('serie'); abrirEdicao(i, 'serie'); return }
    setPerguntandoEdicao(i)
  }
  const abrirEdicao = (i: any, escopo: 'uma' | 'serie') => {
    // Editando só esta parcela, o formulário mostra o que vale NESTE mês — que
    // pode já ser um ajuste anterior, não o valor da série.
    const valor = escopo === 'uma' ? valorNoMes(i, month) : Number(i.amount) || 0
    setEditId(i.id); setEDesc(escopo === 'uma' ? descricaoNoMes(i, month) : i.description); setEAmount(String(valor))
    setEDue(i.dueDate || ''); setERec(i.recurrence); setEInst(String(i.installments || 2)); setEDay(i.dueDay ? String(i.dueDay) : '')
    setEDest(i.destAccount || '')
  }
  const saveEdit = () => {
    if (!eDesc.trim() || !eAmount) return
    const day = (eRec === 'fixed' || eRec === 'installments') && eDay ? Math.min(31, Math.max(1, parseInt(eDay) || 0)) : null

    // "Só esta parcela" grava um ajuste no mês, e nada mais. Repetição e número
    // de parcelas ficam de fora de propósito: são propriedades da SÉRIE, e
    // mudá-las a partir de uma parcela mexeria justamente no que a pessoa
    // escolheu não mexer.
    if (editScope === 'uma') {
      onEditParcela(editId, month, { description: eDesc.trim(), amount: parseFloat(eAmount), dueDay: day })
      setEditId(null)
      return
    }

    onEditSerie(editId, month, {
      description: eDesc.trim(), amount: parseFloat(eAmount),
      recurrence: eRec, installments: eRec === 'installments' ? Math.max(2, parseInt(eInst) || 2) : 1,
      dueDate: eRec === 'once' ? eDue : '', dueDay: day,
      ...(showDest ? { destAccount: eDest || null } : {}),
    })
    setEditId(null)
  }
  const editForm = (i: any) => (
    <div key={i.id} style={{ background: C.surface, border: `1px solid ${C.primary}`, borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {ehSerie(i) && (
        <div style={{ fontSize: 12.5, lineHeight: 1.45, color: C.inkSoft, background: C.bg, border: `1px solid ${C.line}`, borderRadius: 10, padding: '8px 10px' }}>
          {editScope === 'uma'
            ? <>Editando <strong style={{ color: C.ink }}>somente a parcela de {monthLabel(month)}</strong>. As outras ficam como estão.</>
            : <>Editando <strong style={{ color: C.ink }}>{monthLabel(month)} e as próximas</strong>. As parcelas anteriores, e qualquer uma já paga, não mudam.</>}
        </div>
      )}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <Field label="Descrição" grow="2 1 160px"><input style={inputStyle} value={eDesc} onChange={(e) => setEDesc(e.target.value)} /></Field>
        <Field label="Valor (R$)"><input style={inputStyle} type="number" min="0" step="0.01" value={eAmount} onChange={(e) => setEAmount(e.target.value)} /></Field>
        {editScope !== 'uma' && (
          <Field label="Repetição">
            <select style={inputStyle} value={eRec} onChange={(e) => setERec(e.target.value)}>
              <option value="once">Única</option>
              <option value="fixed">Fixa (mensal)</option>
              <option value="installments">Parcelada</option>
            </select>
          </Field>
        )}
        {editScope === 'uma' ? null : eRec === 'installments' ? (
          <Field label="Parcelas" grow="0 1 100px"><input style={inputStyle} type="number" min="2" step="1" value={eInst} onChange={(e) => setEInst(e.target.value)} /></Field>
        ) : eRec === 'once' ? (
          <Field label="Vencimento"><input style={inputStyle} type="date" value={eDue} onChange={(e) => setEDue(e.target.value)} /></Field>
        ) : null}
        {(eRec === 'fixed' || eRec === 'installments') && (
          <Field label="Dia do venc." grow="0 1 110px"><input style={inputStyle} type="number" min="1" max="31" step="1" value={eDay} onChange={(e) => setEDay(e.target.value)} placeholder="ex.: 10" /></Field>
        )}
        {showDest && (
          <Field label={destLabel} grow="1 1 160px">
            <select style={inputStyle} value={eDest} onChange={(e) => setEDest(e.target.value)}>
              <option value="">— perguntar ao receber —</option>
              {accounts.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        )}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <Btn small onClick={saveEdit}>Salvar</Btn>
        <Btn small tone="ghost" onClick={() => setEditId(null)}>Cancelar</Btn>
      </div>
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 4px', flexWrap: 'wrap' }}>
        <Badge color={C.primary}>{scopeLabel}</Badge>
        <span style={{ fontSize: 12.5, color: C.faint }}>Lançamentos do perfil {scopeLabel}. Troque Empresa/Pessoal no topo, ou use &ldquo;mover&rdquo; em cada conta.</span>
      </div>
      <Card>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <Field label="Descrição" grow="2 1 180px">
            <input style={inputStyle} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Ex.: Fornecedor, aluguel…" />
          </Field>
          <Field label="Valor (R$)">
            <input style={inputStyle} type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" />
          </Field>
          <Field label="Repetição">
            <select style={inputStyle} value={recurrence} onChange={(e) => setRecurrence(e.target.value)}>
              <option value="once">Única</option>
              <option value="fixed">Fixa (mensal)</option>
              <option value="installments">Parcelada</option>
            </select>
          </Field>
          {recurrence === 'installments' ? (
            <Field label="Parcelas" grow="0 1 100px">
              <input style={inputStyle} type="number" min="2" step="1" value={installments} onChange={(e) => setInstallments(e.target.value)} />
            </Field>
          ) : recurrence === 'once' ? (
            <Field label="Vencimento">
              <input style={inputStyle} type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            </Field>
          ) : null}
          {(recurrence === 'fixed' || recurrence === 'installments') && (
            <Field label="Dia do venc." grow="0 1 110px">
              <input style={inputStyle} type="number" min="1" max="31" step="1" value={dueDay} onChange={(e) => setDueDay(e.target.value)} placeholder="ex.: 10" />
            </Field>
          )}
          {showDest && (
            <Field label={destLabel} grow="1 1 160px">
              <select style={inputStyle} value={dest} onChange={(e) => setDest(e.target.value)}>
                <option value="">— perguntar ao receber —</option>
                {accounts.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
          )}
          <div style={{ flex: '0 0 auto' }}><Btn onClick={submit}>{addLabel}</Btn></div>
        </div>
        <p style={{ margin: '12px 4px 0', fontSize: 12.5, color: C.faint }}>
          Lançando em <strong style={{ color: C.inkSoft }}>{monthLabel(month)}</strong>. Conta fixa aparece sozinha nos próximos meses; parcelada se espalha mês a mês.
        </p>
      </Card>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 4px' }}>
        <span style={{ fontSize: 13.5, color: C.inkSoft, fontWeight: 600 }}>{pending.length} em aberto em {monthLabel(month)}</span>
        <Num value={totalPending} color={accent} size={17} weight={700} />
      </div>

      {pending.length === 0 && done.length === 0 && <Empty>Nenhum lançamento neste mês. Adicione acima.</Empty>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {pending.map((i: any) => {
          if (editId === i.id) return editForm(i)
          if (payingId === i.id) {
            const ordered = i.destAccount && accounts.some((a: any) => a.id === i.destAccount)
              ? [...accounts.filter((a: any) => a.id === i.destAccount), ...accounts.filter((a: any) => a.id !== i.destAccount)]
              : accounts
            return (
              <div key={i.id} style={{ background: C.surface, border: `1px solid ${C.primary}`, borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: 13.5, color: C.ink, fontWeight: 600 }}>{pickPrompt} <span style={{ color: C.faint, fontWeight: 400 }}>({brl(valorNoMes(i, month))})</span></div>
                {ordered.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: C.faint }}>Você ainda não tem caixa cadastrado. Cadastre na aba Caixa, ou conclua sem mexer no saldo.</div>
                ) : (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {ordered.map((a: any) => (
                      <Btn key={a.id} small onClick={() => { onSettle(i.id, month, a.id); setPayingId(null) }}>
                        {a.id === i.destAccount ? '★ ' : ''}{a.name} · {brl(a.balance)}
                      </Btn>
                    ))}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Btn small tone="ghost" onClick={() => { onSettle(i.id, month, null); setPayingId(null) }}>Concluir sem descontar</Btn>
                  <Btn small tone="ghost" onClick={() => setPayingId(null)}>Cancelar</Btn>
                </div>
              </div>
            )
          }
          return (
            <div key={i.id} style={rowStyle(accent)}>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 600, fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{descricaoNoMes(i, month)}</span>
                  {i.recurrence === 'fixed' && <Badge color={C.primary}>Fixa</Badge>}
                  {i.recurrence === 'installments' && <Badge color={C.primary}>{monthDiff(month, i.startMonth) + 1}/{i.installments}</Badge>}
                </div>
                <div style={{ fontSize: 12.5, color: C.faint, marginTop: 3 }}>
                  {meta(i)}
                  {destName(i) && <span> · cai em {destName(i)}</span>}
                  {' · '}
                  <span onClick={() => startEdit(i)} style={linkStyle}>editar</span>
                  {' · '}
                  <span onClick={() => onMove(i.id)} style={linkStyle}>mover p/ {otherLabel}</span>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
                <Num value={valorNoMes(i, month)} color={accent} />
                <Btn small tone="ghost" onClick={() => setPayingId(i.id)}>{doneLabel}</Btn>
                <Btn small tone="danger" onClick={() => setRemovendo(i)}>✕</Btn>
              </div>
            </div>
          )
        })}
      </div>

      {done.length > 0 && (
        <div style={{ marginTop: 4 }}>
          <div style={{ fontSize: 13, color: C.faint, fontWeight: 600, margin: '4px 4px 10px' }}>Concluídos em {monthLabel(month)}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {done.map((i: any) => {
              if (editId === i.id) return editForm(i)
              const di = i.done && i.done[month]
              const accId = di && typeof di === 'object' ? di.account : null
              const acc = accId ? accounts.find((a: any) => a.id === accId) : null
              return (
                <div key={i.id} style={rowStyle(C.line, true)}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ textDecoration: 'line-through', color: C.faint, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{descricaoNoMes(i, month)}</div>
                    <div style={{ fontSize: 11.5, color: C.faint, marginTop: 2 }}>
                      {acc && <span>{acc.name} · </span>}
                      <span onClick={() => startEdit(i)} style={linkStyle}>editar</span>
                      {' · '}
                      <span onClick={() => onMove(i.id)} style={linkStyle}>mover p/ {otherLabel}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                    <Num value={valorNoMes(i, month)} color={C.faint} size={14} />
                    <Btn small tone="ghost" onClick={() => onUnsettle(i.id, month)}>Reabrir</Btn>
                    <Btn small tone="danger" onClick={() => setRemovendo(i)}>✕</Btn>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ── Confirmações ────────────────────────────────────────────────── */}
      {removendo && !ehSerie(removendo) && (
        <ModalSimples
          titulo="Excluir esta conta?"
          texto={<>&ldquo;{descricaoNoMes(removendo, month)}&rdquo; · {brl(valorNoMes(removendo, month))}. Isso não pode ser desfeito.</>}
          rotuloConfirmar="Excluir"
          onConfirmar={() => { onRemove(removendo.id); setRemovendo(null) }}
          onCancelar={() => setRemovendo(null)}
        />
      )}
      {removendo && ehSerie(removendo) && (() => {
        const r = resumoEscopo(removendo, month)
        return (
          <ModalEscopo
            titulo={`Excluir "${descricaoNoMes(removendo, month)}"`}
            aviso={r.limpa
              ? <>Nenhuma parcela foi paga ainda — escolhendo &ldquo;todas&rdquo;, a conta some por completo.</>
              : <>Esta conta tem <strong style={{ color: C.ink }}>{r.pagasAntes + r.pagasDepois} parcela(s) já paga(s)</strong>. Elas <strong style={{ color: C.ink }}>não serão apagadas</strong> em nenhuma das opções: o dinheiro já saiu do caixa e o histórico precisa continuar batendo.</>}
            rotuloUma={`Excluir só a parcela de ${monthLabel(month)}`}
            explicaUma="Tira esta parcela do mês aberto. As outras continuam aparecendo normalmente."
            rotuloTodas="Excluir esta e as próximas"
            explicaTodas={r.limpa
              ? 'A conta deixa de existir.'
              : 'Encerra a conta: as parcelas em aberto somem e as já pagas continuam no histórico.'}
            onUma={() => { onRemoveParcela(removendo.id, month); setRemovendo(null) }}
            onTodas={() => { onRemove(removendo.id, month); setRemovendo(null) }}
            onCancelar={() => setRemovendo(null)}
          />
        )
      })()}
      {perguntandoEdicao && (
        <ModalEscopo
          titulo={`Editar "${descricaoNoMes(perguntandoEdicao, month)}"`}
          aviso={<>Parcelas <strong style={{ color: C.ink }}>já pagas não mudam de valor</strong>, seja qual for a opção.</>}
          rotuloUma={`Editar só a parcela de ${monthLabel(month)}`}
          explicaUma="Vale um ajuste avulso neste mês — um aluguel que veio mais caro uma vez, por exemplo. Os outros meses ficam como estão."
          rotuloTodas="Editar esta e as próximas"
          explicaTodas="O novo valor passa a valer deste mês em diante. Os meses anteriores continuam com o valor antigo."
          onUma={() => abrirFormulario(perguntandoEdicao, 'uma')}
          onTodas={() => abrirFormulario(perguntandoEdicao, 'serie')}
          onCancelar={() => setPerguntandoEdicao(null)}
        />
      )}
    </div>
  )
}

const flipScope = (arr: any[], id: string) =>
  arr.map((x: any) => (x.id === id ? { ...x, scope: x.scope === 'empresa' ? 'pessoal' : 'empresa' } : x))

function Payables({ state, update, scope, month, setMonth, onSettle, onUnsettle }: any) {
  const accounts = state.accounts.filter((a: any) => a.scope === scope)
  return (
    <BillSection items={state.payables} scope={scope} month={month} setMonth={setMonth} accounts={accounts} pickPrompt="Pagou de qual caixa?" addLabel="Adicionar conta" doneLabel="Marcar paga" accent={C.out}
      onAdd={(item: any) => update({ payables: [item, ...state.payables] })}
      onSettle={onSettle}
      onUnsettle={onUnsettle}
      onMove={(id: string) => update({ payables: flipScope(state.payables, id) })}
      onEditParcela={(id: string, ym: string, patch: any) =>
        update({ payables: state.payables.map((p: any) => (p.id === id ? editarParcela(p, ym, patch) : p)) })}
      onEditSerie={(id: string, ym: string, patch: any) => {
        const alvo = state.payables.find((p: any) => p.id === id)
        if (!alvo) return
        const { original, novo } = editarSerie(alvo, ym, patch, uid())
        // `original` null = não havia passado a preservar; o próprio registro
        // foi alterado e não nasce um segundo.
        update({ payables: state.payables.flatMap((p: any) => (p.id !== id ? [p] : original ? [original, novo] : [novo])) })
      }}
      onRemoveParcela={(id: string, ym: string) =>
        update({ payables: state.payables.map((p: any) => (p.id === id ? excluirParcela(p, ym) : p)) })}
      onRemove={(id: string, ym?: string) => {
        const alvo = state.payables.find((p: any) => p.id === id)
        // Sem mês (conta única) ou sem parcela paga, o registro sai da lista.
        // Com pagamento no histórico, `excluirSerie` devolve a conta encerrada
        // em vez de null — e ela FICA, senão o caixa passado deixa de bater.
        const cortada = alvo && ym ? excluirSerie(alvo, ym) : null
        update({ payables: cortada
          ? state.payables.map((p: any) => (p.id === id ? cortada : p))
          : state.payables.filter((p: any) => p.id !== id) })
      }} />
  )
}
function Receivables({ state, update, scope, month, setMonth, onSettle, onUnsettle }: any) {
  const accounts = state.accounts.filter((a: any) => a.scope === scope)
  return (
    <BillSection items={state.receivables} scope={scope} month={month} setMonth={setMonth} accounts={accounts} pickPrompt="Recebeu em qual caixa?" showDest destLabel="Cai em qual caixa?" addLabel="Adicionar recebimento" doneLabel="Marcar recebida" accent={C.in}
      onAdd={(item: any) => update({ receivables: [item, ...state.receivables] })}
      onSettle={onSettle}
      onUnsettle={onUnsettle}
      onMove={(id: string) => update({ receivables: flipScope(state.receivables, id) })}
      onEditParcela={(id: string, ym: string, patch: any) =>
        update({ receivables: state.receivables.map((p: any) => (p.id === id ? editarParcela(p, ym, patch) : p)) })}
      onEditSerie={(id: string, ym: string, patch: any) => {
        const alvo = state.receivables.find((p: any) => p.id === id)
        if (!alvo) return
        const { original, novo } = editarSerie(alvo, ym, patch, uid())
        // `original` null = não havia passado a preservar; o próprio registro
        // foi alterado e não nasce um segundo.
        update({ receivables: state.receivables.flatMap((p: any) => (p.id !== id ? [p] : original ? [original, novo] : [novo])) })
      }}
      onRemoveParcela={(id: string, ym: string) =>
        update({ receivables: state.receivables.map((p: any) => (p.id === id ? excluirParcela(p, ym) : p)) })}
      onRemove={(id: string, ym?: string) => {
        const alvo = state.receivables.find((p: any) => p.id === id)
        // Sem mês (conta única) ou sem parcela paga, o registro sai da lista.
        // Com pagamento no histórico, `excluirSerie` devolve a conta encerrada
        // em vez de null — e ela FICA, senão o caixa passado deixa de bater.
        const cortada = alvo && ym ? excluirSerie(alvo, ym) : null
        update({ receivables: cortada
          ? state.receivables.map((p: any) => (p.id === id ? cortada : p))
          : state.receivables.filter((p: any) => p.id !== id) })
      }} />
  )
}

const TIPOS_DESCONTO = ['Vale', 'MEI', 'Produtos', 'Outro']

function Collaborators({ state, update, scope, folha, month, barbeariaNome, barbeariaLogo, embutido = false }: any) {
  const [name, setName] = useState('')
  const [type, setType] = useState('salario')
  const [amount, setAmount] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [editVal, setEditVal] = useState('')
  const [fullId, setFullId] = useState<string | null>(null)
  const [fName, setFName] = useState('')
  const [fType, setFType] = useState('salario')
  const [fVal, setFVal] = useState('')
  const [importando, setImportando] = useState(false)
  const [importMsg, setImportMsg] = useState<string | null>(null)
  // Import aguardando decisão: o mês de destino já tem valor lançado e o dono
  // precisa ver o que seria substituído antes de qualquer coisa mudar.
  const [previaImport, setPreviaImport] = useState<{
    previa: PreviaImport
    barbeiros: ComissaoImportada[]
    mesAno: string
    cicloLabel: string
  } | null>(null)

  // Detalhes (descontos + pagar): so 1 colaborador expandido por vez.
  const [expandedId, setExpandedId] = useState<string | null>(null)
  // Form de novo desconto: { colabId, tipo, valor, obs, step: 'form' | 'picker' }
  const [descForm, setDescForm] = useState<any>(null)
  // Form de novo bonus: { colabId, tipo, valor, obs }
  const [bonusForm, setBonusForm] = useState<any>(null)
  // Picker de "Pagar de qual caixa?" — colabId em que clicou "Marcar pago"
  const [payingId, setPayingId] = useState<string | null>(null)
  // ID do colaborador gerando card. Pra mostrar feedback de loading.
  const [generatingCardId, setGeneratingCardId] = useState<string | null>(null)
  // Zip de todos os comprovantes do mes.
  const [zipando, setZipando] = useState(false)
  const [zipMsg, setZipMsg] = useState<string | null>(null)

  // ── Sincronia da comissao bruta com o BarberMeta ──
  // Por colaborador: { estado: 'salvando'|'ok'|'erro', msg }. O bruto de quem
  // tem barbeiroId nao vive so no blob do Financeiro — ele e' o mesmo numero
  // do ranking, entao a tela precisa dizer se a gravacao pegou ou nao.
  const [syncBruto, setSyncBruto] = useState<Record<string, { estado: 'salvando' | 'ok' | 'erro'; msg: string }>>({})
  // Colaborador aguardando confirmacao pra zerar o bruto (protecao contra
  // apagar premiacao por engano — mesmo espirito do guard anti-zerar do
  // lancamento diario, mas sem impedir o zero quando ele e' de proposito).
  const [zerarId, setZerarId] = useState<string | null>(null)
  // Historico de ajustes carregado por colaborador (painel de detalhes).
  const [ajustes, setAjustes] = useState<Record<string, AjusteComissao[]>>({})

  // ── Premiação do ciclo como adicional ──────────────────────────────────
  // Vem de `buscarPremiacaoBarbermeta`, que reutiliza o MESMO carregamento do
  // bloco "Premiação do mês" do dashboard. A folha não calcula prêmio: ela
  // recebe o número pronto e decide o que fazer com a linha.
  const [premiacao, setPremiacao] = useState<{
    porBarbeiro: Record<string, PremiacaoDaFolha>
    cicloLabel: string
    fechado: boolean
    temPremiacao: boolean
  } | null>(null)

  useEffect(() => {
    let vivo = true
    setPremiacao(null)
    buscarPremiacaoBarbermeta(month).then((res) => {
      if (!vivo || 'error' in res) return
      const porBarbeiro: Record<string, PremiacaoDaFolha> = {}
      for (const b of res.barbeiros) porBarbeiro[b.barbeiroId] = b
      setPremiacao({ porBarbeiro, cicloLabel: res.cicloLabel, fechado: res.fechado, temPremiacao: res.temPremiacao })
    }).catch(() => { /* sem premiação a folha segue normal */ })
    return () => { vivo = false }
  }, [month])

  /** A regra pra este colaborador neste mês. null = não há prêmio pra ele. */
  const regraDe = (c: any) => {
    if (!premiacao || !c.barbeiroId) return null
    const p = premiacao.porBarbeiro[c.barbeiroId]
    if (!p) return null
    return { total: p.total, composicao: p.composicao, ciclo: premiacao.cicloLabel }
  }

  // Aplica a regra em todos os colaboradores de uma vez. Roda quando a
  // premiação chega e quando o mês muda — e só grava se algo realmente mudou,
  // pra não disparar save em loop.
  useEffect(() => {
    if (!premiacao) return
    let mexeu = false
    const novos = state.collaborators.map((c: any) => {
      if (!c.barbeiroId) return c
      const bonus = bonusDoMes(c, month)
      const acao = decidirPremiacao({
        atual: linhaAutomatica(bonus),
        removida: !!(c.premiacaoRemovida && c.premiacaoRemovida[month]),
        paga: isCollabPaid(c, month),
        fechado: premiacao.fechado,
        temManual: premiacaoManual(bonus).length > 0,
        regra: regraDe(c),
      })
      if (acao.tipo === 'nada') return c
      mexeu = true
      const lista = acao.tipo === 'criar'
        ? [...bonus, { id: uid(), ...acao.linha }]
        : bonus.map((b: any) => (b.origem === 'premiacao' ? { ...b, ...acao.patch } : b))
      return { ...c, bonus: { ...(c.bonus || {}), [month]: lista } }
    })
    if (mexeu) update({ collaborators: novos })
    // `state.collaborators` fora das dependências de propósito: a gravação
    // muda ele, e incluí-lo faria o efeito se re-disparar em cima da própria
    // escrita. Premiação e mês são o que define o que deve existir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [premiacao, month])

  const marcarSync = (id: string, estado: 'salvando' | 'ok' | 'erro', msg: string) =>
    setSyncBruto((s) => ({ ...s, [id]: { estado, msg } }))

  const carregarAjustes = (c: any) => {
    if (!c?.barbeiroId) return
    listarAjustesComissao(c.barbeiroId, month).then((res) => {
      if ('error' in res) return
      setAjustes((a) => ({ ...a, [c.id]: res.ajustes }))
    }).catch(() => { /* historico e' informativo; falha nao trava a tela */ })
  }

  /**
   * Manda a comissao BRUTA pro BarberMeta.
   *
   * Quando o colaborador esta vinculado a um barbeiro, o valor vai pro MESMO
   * lugar que alimenta ranking, meta e historico (`lancamentos`) — nao e' um
   * campo paralelo. O blob do Financeiro ja foi atualizado por quem chamou,
   * pra a tela responder na hora; se o servidor recusar, ele VOLTA ao valor
   * anterior, senao o dono ficaria olhando um numero que o ranking nao tem.
   *
   * Salario fixo e colaborador sem vinculo nao passam por aqui: nao existe
   * barbeiro do outro lado pra receber o valor.
   */
  const sincronizarBruto = (c: any, v: number, anterior: number) => {
    if (c?.type !== 'comissao' || !c?.barbeiroId) return

    marcarSync(c.id, 'salvando', 'Salvando no BarberMeta…')
    salvarComissaoBrutaBarbeiro(c.barbeiroId, month, v)
      .then((res) => {
        if ('error' in res) {
          // Desfaz o valor otimista — o ranking nao mudou, a tela nao pode
          // dizer que mudou.
          update((s: any) => ({
            collaborators: s.collaborators.map((x: any) =>
              x.id === c.id ? { ...x, monthly: { ...(x.monthly || {}), [month]: anterior } } : x,
            ),
          }))
          marcarSync(c.id, 'erro', res.error)
          return
        }
        const rotulo = res.campo === 'faturamento' ? 'faturamento' : 'comissão'
        marcarSync(
          c.id,
          'ok',
          res.avisoMetaCasa
            ? `✓ ${rotulo} do ranking atualizada. O total da casa é digitado à parte no Lançamento e continua como está.`
            : `✓ ${rotulo} atualizada no ranking e na meta.`,
        )
        carregarAjustes(c)
      })
      .catch((e: any) => marcarSync(c.id, 'erro', e?.message || 'Falha ao salvar no BarberMeta.'))
  }

  /** Grava o bruto no Financeiro e manda pro BarberMeta na sequencia. */
  const aplicarBruto = (c: any, v: number) => {
    const anterior = collabValue(c, month)
    update({
      collaborators: state.collaborators.map((x: any) => {
        if (x.id !== c.id) return x
        return c.type === 'comissao'
          ? { ...x, monthly: { ...(x.monthly || {}), [month]: v } }
          : { ...x, amount: v }
      }),
    })
    sincronizarBruto(c, v, anterior)
  }

  // Helper: ajusta saldo da conta (delta pode ser + ou -). Reaproveita o
  // padrao usado nas contas a pagar/receber.
  const adjustAccount = (accounts: any[], accId: string | null, delta: number) =>
    accId ? accounts.map((a: any) => (a.id === accId ? { ...a, balance: (Number(a.balance) || 0) + delta } : a)) : accounts

  // ── Adicionar desconto ──
  const startDesconto = (colabId: string) => {
    setDescForm({ colabId, tipo: 'Vale', valor: '', obs: '', step: 'form' })
  }
  const goToDescPicker = () => {
    if (!descForm) return
    const v = parseFloat(descForm.valor) || 0
    if (v <= 0) return
    setDescForm({ ...descForm, step: 'picker' })
  }
  // Confirma desconto: accId=null -> "Registrar sem descontar" (caixa intocada).
  // accId=string -> subtrai o valor da caixa escolhida.
  const confirmDesconto = (accId: string | null) => {
    if (!descForm) return
    const { colabId, tipo, obs } = descForm
    const valor = parseFloat(descForm.valor) || 0
    if (valor <= 0) { setDescForm(null); return }
    const novoDesc = {
      id: uid(),
      tipo,
      valor,
      obs: (obs || '').trim() || undefined,
      account: accId || null,
    }
    update({
      collaborators: state.collaborators.map((c: any) => {
        if (c.id !== colabId) return c
        const prev = (c.descontos && c.descontos[month]) || []
        return { ...c, descontos: { ...(c.descontos || {}), [month]: [...prev, novoDesc] } }
      }),
      accounts: adjustAccount(state.accounts, accId, -valor),
    })
    setDescForm(null)
  }
  const cancelDesconto = () => setDescForm(null)

  // ── Remover desconto: devolve a caixa se tinha saido de alguma ──
  const removeDesconto = (colabId: string, descId: string) => {
    const c = state.collaborators.find((x: any) => x.id === colabId)
    if (!c) return
    const desc = ((c.descontos && c.descontos[month]) || []).find((d: any) => d.id === descId)
    if (!desc) return
    update({
      collaborators: state.collaborators.map((cc: any) => {
        if (cc.id !== colabId) return cc
        const prev = (cc.descontos && cc.descontos[month]) || []
        return { ...cc, descontos: { ...(cc.descontos || {}), [month]: prev.filter((d: any) => d.id !== descId) } }
      }),
      accounts: adjustAccount(state.accounts, desc.account || null, +(Number(desc.valor) || 0)),
    })
  }

  // ── Pagar colaborador (subtrai LIQUIDO da caixa escolhida) ──
  const startPay = (colabId: string) => setPayingId(colabId)
  const confirmPay = (colabId: string, accId: string | null) => {
    const c = state.collaborators.find((x: any) => x.id === colabId)
    if (!c) return
    const liq = liquidoDoMes(c, month)
    update({
      collaborators: state.collaborators.map((cc: any) => {
        if (cc.id !== colabId) return cc
        return { ...cc, paid: { ...(cc.paid || {}), [month]: accId ? { account: accId } : true } }
      }),
      accounts: adjustAccount(state.accounts, accId, -liq),
    })
    setPayingId(null)
  }
  const cancelPay = () => setPayingId(null)

  // ── Reabrir pagamento (devolve o liquido pra caixa) ──
  const reopenPay = (colabId: string) => {
    const c = state.collaborators.find((x: any) => x.id === colabId)
    if (!c) return
    const accId = collabPaidAccount(c, month)
    const liq = liquidoDoMes(c, month)
    update({
      collaborators: state.collaborators.map((cc: any) => {
        if (cc.id !== colabId) return cc
        const nextPaid = { ...(cc.paid || {}) }
        delete nextPaid[month]
        return { ...cc, paid: nextPaid }
      }),
      accounts: adjustAccount(state.accounts, accId, +liq),
    })
  }

  // ── Bonus: adicionar / remover ──
  const startBonus = (colabId: string) => {
    setBonusForm({ colabId, tipo: 'Líder', valor: '', obs: '' })
  }
  const confirmBonus = () => {
    if (!bonusForm) return
    const valor = parseFloat(bonusForm.valor) || 0
    if (valor <= 0) { setBonusForm(null); return }
    const novoBonus = {
      id: uid(),
      tipo: bonusForm.tipo,
      valor,
      obs: (bonusForm.obs || '').trim() || undefined,
    }
    update({
      collaborators: state.collaborators.map((c: any) => {
        if (c.id !== bonusForm.colabId) return c
        const prev = (c.bonus && c.bonus[month]) || []
        return { ...c, bonus: { ...(c.bonus || {}), [month]: [...prev, novoBonus] } }
      }),
    })
    setBonusForm(null)
  }
  const cancelBonus = () => setBonusForm(null)
  /**
   * Remove a linha automática de premiação e MARCA o mês como removido.
   * Sem a marca ela renasceria no próximo carregamento da tela — o clique no
   * ✕ pareceria não funcionar.
   */
  const removerPremiacao = (colabId: string, bonusId: string) => {
    update({
      collaborators: state.collaborators.map((c: any) => {
        if (c.id !== colabId) return c
        const lista = bonusDoMes(c, month).filter((b: any) => b.id !== bonusId)
        return {
          ...c,
          bonus: { ...(c.bonus || {}), [month]: lista },
          premiacaoRemovida: { ...(c.premiacaoRemovida || {}), [month]: true },
        }
      }),
    })
  }

  /** Dono digitou outro valor: a regra vira referência, não ordem. */
  const editarPremiacao = (colabId: string, bonusId: string, valor: number) => {
    update({
      collaborators: state.collaborators.map((c: any) => {
        if (c.id !== colabId) return c
        const lista = bonusDoMes(c, month).map((b: any) =>
          b.id === bonusId ? { ...b, valor, editado: true, previsto: false } : b)
        return { ...c, bonus: { ...(c.bonus || {}), [month]: lista } }
      }),
    })
  }

  /** Divergência aceita: adota o valor da regra e destrava a comparação. */
  const adotarRegra = (colabId: string, bonusId: string, valor: number) => {
    update({
      collaborators: state.collaborators.map((c: any) => {
        if (c.id !== colabId) return c
        const lista = bonusDoMes(c, month).map((b: any) =>
          b.id === bonusId ? { ...b, valor, valorRegra: valor } : b)
        return { ...c, bonus: { ...(c.bonus || {}), [month]: lista } }
      }),
    })
  }

  const removeBonus = (colabId: string, bonusId: string) => {
    update({
      collaborators: state.collaborators.map((cc: any) => {
        if (cc.id !== colabId) return cc
        const prev = (cc.bonus && cc.bonus[month]) || []
        return { ...cc, bonus: { ...(cc.bonus || {}), [month]: prev.filter((b: any) => b.id !== bonusId) } }
      }),
    })
  }

  // ── Card PNG de pagamento ──
  // O comprovante do BarberMeta é GERADO, não anexado: monta um SVG inline com
  // logo + dados do colaborador e rasteriza em PNG via canvas. Tudo no
  // navegador, sem servidor e sem armazenamento — o arquivo nasce na hora do
  // download, a partir do que já está no state.

  // Logo em base64, buscada UMA vez e guardada. O zip do mês inteiro chamaria
  // o mesmo fetch uma vez por colaborador sem isso.
  const logoDataRef = useRef<string | null | undefined>(undefined)
  const carregarLogo = async (): Promise<string | null> => {
    if (logoDataRef.current !== undefined) return logoDataRef.current
    let out: string | null = null
    if (barbeariaLogo) {
      try {
        const res = await fetch(barbeariaLogo)
        const blob = await res.blob()
        out = await new Promise<string>((resolve) => {
          const reader = new FileReader()
          reader.onloadend = () => resolve(reader.result as string)
          reader.readAsDataURL(blob)
        })
      } catch { /* segue sem logo */ }
    }
    logoDataRef.current = out
    return out
  }

  /** Rasteriza o comprovante de um colaborador. null = não deu pra gerar. */
  const renderCardBlob = async (c: any, logoData: string | null): Promise<Blob | null> => {
    const descs = descontosDoMes(c, month)
    const bons = bonusDoMes(c, month)

    const svg = buildCardSVG({
      barbeariaNome: barbeariaNome || 'Barbearia',
      logoData,
      colaboradorNome: c.name,
      mes: monthLabel(month),
      tipo: c.type,
      bruto: collabValue(c, month),
      descs, bons,
      descSum: descontoSumDoMes(c, month),
      bonSum: bonusSumDoMes(c, month),
      liq: liquidoDoMes(c, month),
    })

    const width = 1080
    const height = computeCardHeight(descs.length, bons.length)

    return new Promise<Blob | null>((resolve) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) { resolve(null); return }
      const img = new Image()
      img.onload = () => {
        ctx.fillStyle = '#08090D'
        ctx.fillRect(0, 0, width, height)
        ctx.drawImage(img, 0, 0, width, height)
        canvas.toBlob((blob) => resolve(blob), 'image/png')
      }
      img.onerror = () => resolve(null)
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
    })
  }

  const baixarBlob = (blob: Blob, nome: string) => {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = nome
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  const gerarCardPagamento = async (colabId: string) => {
    const c = state.collaborators.find((x: any) => x.id === colabId)
    if (!c) return
    setGeneratingCardId(colabId)
    try {
      const blob = await renderCardBlob(c, await carregarLogo())
      if (blob) baixarBlob(blob, `${nomeArquivoComprovante(c, month)}.png`)
    } catch (e) {
      console.error('[gerarCardPagamento]', e)
    } finally {
      setGeneratingCardId(null)
    }
  }

  // ── Baixar TODOS os comprovantes do mês num zip ──
  //
  // Reúne os comprovantes de todos os colaboradores do perfil que têm valor no
  // mês selecionado — o mesmo mês da navegação da tela, não o de hoje. Gera com
  // a MESMA função do download individual: um comprovante do zip é byte a byte
  // o mesmo arquivo que o botão de cada colaborador produz.
  //
  // Quem não tem valor no mês fica de fora, em silêncio: colaborador cadastrado
  // que ainda não teve comissão lançada não gera comprovante de R$ 0,00, e a
  // ausência dele não é erro nem trava o resto do lote.
  const baixarTodosComprovantes = async () => {
    setZipando(true)
    setZipMsg(null)
    try {
      const doMes = selecionarParaZip<any>(visible, month, liquidoDoMes)
      if (doMes.length === 0) {
        setZipMsg(`Nenhum colaborador com valor em ${monthLabel(month)} — não há comprovante pra baixar.`)
        return
      }

      const logoData = await carregarLogo()
      const JSZip = (await import('jszip')).default
      const zip = new JSZip()

      let dentro = 0
      const falharam: string[] = []
      for (const c of doMes) {
        const blob = await renderCardBlob(c, logoData)
        if (!blob) { falharam.push(c.name); continue }
        zip.file(`${nomeArquivoComprovante(c, month)}.png`, blob)
        dentro++
      }

      if (dentro === 0) {
        setZipMsg('Não foi possível gerar nenhum comprovante. Tente de novo.')
        return
      }

      const conteudo = await zip.generateAsync({ type: 'blob' })
      baixarBlob(conteudo, nomeArquivoZip(barbeariaNome, month))

      const forasDoLote = doMes.length - dentro
      setZipMsg(
        `${dentro} comprovante(s) de ${monthLabel(month)} no zip.` +
        (forasDoLote > 0 ? ` ${forasDoLote} não gerou: ${falharam.join(', ')}.` : ''),
      )
    } catch (e: any) {
      console.error('[baixarTodosComprovantes]', e)
      setZipMsg(e?.message || 'Erro ao montar o zip.')
    } finally {
      setZipando(false)
    }
  }

  // ── Importar comissões do BarberMeta ──
  //
  // O destino é o MÊS QUE ESTÁ NA TELA (`month`), o mesmo da navegação que já
  // manda em todo o resto da aba. Antes o botão ignorava essa navegação e
  // gravava sempre no ciclo de hoje: o dono voltava até agosto, clicava em
  // importar, e o valor caía em setembro sem aviso nenhum.
  //
  // Em dois passos, e não porque dá mais trabalho: importar sobrescreve. Se o
  // mês já tem número lançado — à mão ou por um import anterior — o dono vê o
  // que vai mudar antes de qualquer coisa ser alterada.
  const novoColaboradorDeBarbeiro = (b: ComissaoImportada, ym: string) => ({
    id: uid(), scope: 'empresa', barbeiroId: b.id, name: b.nome,
    type: 'comissao', monthly: { [ym]: b.comissao },
  })

  const importarBM = async () => {
    setImportando(true)
    setImportMsg(null)
    setPreviaImport(null)
    try {
      const res = await buscarComissoesBarbermeta(month)
      if ('error' in res) { setImportMsg(res.error); return }
      const { mesAno, cicloLabel, barbeiros } = res
      if (barbeiros.length === 0) {
        setImportMsg('Nenhum barbeiro ativo encontrado no BarberMeta.')
        return
      }

      // O mês pode não existir do LADO DE LÁ. É o caso que motivou o seletor:
      // "agosto ficou sem dado". Importar puxa do BarberMeta pro Financeiro —
      // se lá está vazio, não há o que puxar, e insistir só apagaria o que foi
      // digitado à mão aqui. Melhor dizer isso e apontar o caminho que resolve.
      if (barbeiros.every((b) => b.comissao === 0)) {
        setImportMsg(
          `O BarberMeta não tem comissão lançada em ${monthLabel(mesAno)}${sufixoCiclo(mesAno, cicloLabel)} — não há o que importar. ` +
          'Pra preencher esse mês, edite a comissão bruta de cada colaborador aqui embaixo: o valor vai pro BarberMeta e entra no ranking.',
        )
        return
      }

      const previa = montarPreviaImport<any>(state.collaborators, barbeiros, mesAno, collabValue)

      if (previa.mudam.length === 0) {
        setImportMsg(`O Financeiro já está igual ao BarberMeta em ${monthLabel(mesAno)}${sufixoCiclo(mesAno, cicloLabel)}. Nada a importar.`)
        return
      }

      // Sem nada a substituir, aplica direto — parar pra confirmar o
      // preenchimento de um mês vazio seria só um clique a mais.
      if (previa.semConflito) {
        aplicarImportNaTela(previa, barbeiros, mesAno, cicloLabel, false)
        return
      }

      setPreviaImport({ previa, barbeiros, mesAno, cicloLabel })
    } catch (e: any) {
      setImportMsg(e?.message || 'Erro ao importar.')
    } finally {
      setImportando(false)
    }
  }

  // O label do ciclo só aparece quando diz algo que o nome do mês não diz.
  // Com fechamento no dia 1 ele É o mês ("agosto 2026") e repetir viraria
  // "Agosto 2026 (agosto 2026)"; num ciclo deslocado ele vira "26 ago — 25 set",
  // que é a informação de que o dono precisa pra saber o intervalo real.
  const sufixoCiclo = (mesAno: string, cicloLabel: string) =>
    cicloLabel.toLowerCase() === monthLabel(mesAno).toLowerCase() ? '' : ` (${cicloLabel})`

  const aplicarImportNaTela = (
    previa: PreviaImport,
    barbeiros: ComissaoImportada[],
    mesAno: string,
    cicloLabel: string,
    manterConflitos: boolean,
  ) => {
    const r = aplicarImport<any>(
      state.collaborators, previa, barbeiros, mesAno, novoColaboradorDeBarbeiro,
      { manterConflitos },
    )
    update({ collaborators: r.lista })
    setPreviaImport(null)
    setImportMsg(
      `${monthLabel(mesAno)}${sufixoCiclo(mesAno, cicloLabel)}: ${r.criados} novo(s) · ${r.atualizados} atualizado(s)` +
      (r.mantidos > 0 ? ` · ${r.mantidos} preservado(s)` : '') + '.',
    )
  }

  const submit = () => {
    if (!name.trim()) return
    const val = parseFloat(amount) || 0
    const base: any = { id: uid(), scope: 'empresa', name: name.trim(), type }
    const item = type === 'comissao'
      ? { ...base, monthly: val ? { [month]: val } : {} }
      : { ...base, amount: val }
    update({ collaborators: [item, ...state.collaborators] })
    setName(''); setAmount('')
  }
  const remove = (id: string) => update({ collaborators: state.collaborators.filter((c: any) => c.id !== id) })
  const startFull = (c: any) => {
    setFullId(c.id); setFName(c.name); setFType(c.type)
    setFVal(c.type === 'comissao' ? (c.monthly && c.monthly[month] != null ? String(c.monthly[month]) : '') : String(c.amount || ''))
  }
  const saveFull = () => {
    if (!fName.trim()) return
    const v = parseFloat(fVal) || 0
    const alvo = state.collaborators.find((x: any) => x.id === fullId)
    const anterior = alvo ? collabValue(alvo, month) : 0
    const brutoMudou = !!alvo && fType === 'comissao' && anterior !== v

    update({
      collaborators: state.collaborators.map((x: any) => {
        if (x.id !== fullId) return x
        if (fType === 'comissao') {
          const { amount: _a, ...rest } = x
          return { ...rest, name: fName.trim(), type: 'comissao', monthly: { ...(x.monthly || {}), [month]: v } }
        }
        const { monthly: _m, ...rest } = x
        return { ...rest, name: fName.trim(), type: 'salario', amount: v }
      }),
    })
    // Nome e tipo sao so do Financeiro; o BRUTO e' que precisa ir pro
    // BarberMeta, e so quando mudou de fato — reenviar o mesmo valor sujaria
    // a auditoria com ajustes que nao ajustaram nada.
    if (brutoMudou) sincronizarBruto({ ...alvo, type: 'comissao' }, v, anterior)
    setFullId(null)
  }

  const saveEdit = (c: any) => {
    const v = parseFloat(editVal) || 0
    const anterior = collabValue(c, month)
    // Zerar um bruto que tinha valor apaga a premiacao do mes desse barbeiro.
    // Pede confirmacao — mas nao proibe: barbeiro que faltou o mes inteiro
    // fecha em zero de verdade.
    if (v === 0 && anterior > 0 && c.type === 'comissao' && c.barbeiroId && zerarId !== c.id) {
      setZerarId(c.id)
      return
    }
    setZerarId(null)
    aplicarBruto(c, v)
    setEditing(null)
  }

  const visible = state.collaborators.filter((c: any) => c.scope === scope)
  const salarios = visible.filter((c: any) => c.type === 'salario').reduce((a: number, c: any) => a + (Number(c.amount) || 0), 0)
  const comissoes = visible.filter((c: any) => c.type === 'comissao').reduce((a: number, c: any) => a + collabValue(c, month), 0)
  // Totais do mês (só no 2.0): descontos e bônus lançados, por tipo, e o
  // líquido da equipe (bruto − descontos + bônus de cada um).
  const totalDescontos = visible.reduce((a: number, c: any) => a + descontoSumDoMes(c, month), 0)
  const totalBonus = visible.reduce((a: number, c: any) => a + bonusSumDoMes(c, month), 0)
  const totalLiquido = visible.reduce((a: number, c: any) => a + liquidoDoMes(c, month), 0)
  const porTipo = (listas: any[][]) => {
    const m = new Map<string, number>()
    for (const l of listas) for (const x of l) {
      const tipo = String(x.tipo || 'Outro')
      m.set(tipo, (m.get(tipo) || 0) + (Number(x.valor) || 0))
    }
    return Array.from(m.entries()).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
  }
  const descontosPorTipo = porTipo(visible.map((c: any) => descontosDoMes(c, month)))
  const bonusPorTipo = porTipo(visible.map((c: any) => bonusDoMes(c, month)))
  const accountsScope = state.accounts.filter((a: any) => a.scope === scope)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {embutido && visible.length > 0 && (
        <Card style={{ padding: 16 }}>
          <div style={{ fontSize: 13, color: C.inkSoft, fontWeight: 600, marginBottom: 12 }}>Descontos e bônus de {monthLabel(month)}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
            {[
              { rotulo: 'Bruto', valor: salarios + comissoes, cor: C.ink, sinal: '', tipos: [] as [string, number][] },
              { rotulo: 'Descontos', valor: totalDescontos, cor: C.out, sinal: '− ', tipos: descontosPorTipo },
              { rotulo: 'Bônus', valor: totalBonus, cor: C.in, sinal: '+ ', tipos: bonusPorTipo },
              { rotulo: 'Líquido da equipe', valor: totalLiquido, cor: C.primary, sinal: '', tipos: [] as [string, number][] },
            ].map((b) => (
              <div key={b.rotulo} style={{ background: C.surface2, borderRadius: 12, padding: '12px 14px', minWidth: 0 }}>
                <div style={{ fontSize: 12, color: C.faint, fontWeight: 600 }}>{b.rotulo}</div>
                <div style={{ marginTop: 4, whiteSpace: 'nowrap' }}>
                  {b.sinal && <span style={{ color: b.cor, fontWeight: 700 }}>{b.sinal}</span>}
                  <Num value={b.valor} color={b.cor} size={18} weight={700} />
                </div>
                {b.tipos.length > 0 && (
                  <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {b.tipos.map(([tipo, v]) => (
                      <div key={tipo} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, color: C.inkSoft }}>
                        <span style={{ minWidth: 0 }}>{tipo}</span>
                        <span style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{brl(v)}</span>
                      </div>
                    ))}
                  </div>
                )}
                {b.rotulo !== 'Bruto' && b.rotulo !== 'Líquido da equipe' && b.tipos.length === 0 && (
                  <div style={{ marginTop: 6, fontSize: 12, color: C.faint }}>nada lançado</div>
                )}
              </div>
            ))}
          </div>
          <div style={{ marginTop: 10, fontSize: 12, color: C.faint }}>Soma do que foi lançado em cada colaborador neste mês. Os detalhes ficam no nome de cada um, mais abaixo.</div>
        </Card>
      )}
      <Card>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <Field label="Nome do colaborador" grow="2 1 180px">
            <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Maria Silva" />
          </Field>
          <Field label="Tipo">
            <select style={inputStyle} value={type} onChange={(e) => setType(e.target.value)}>
              <option value="salario">Salário (fixo)</option>
              <option value="comissao">Comissão (por mês)</option>
            </select>
          </Field>
          <Field label={type === 'salario' ? 'Salário fixo (R$)' : `Comissão de ${monthLabel(month)} (R$)`}>
            <input style={inputStyle} type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" />
          </Field>
          <div style={{ flex: '0 0 auto' }}><Btn onClick={submit}>Cadastrar</Btn></div>
        </div>
        <p style={{ margin: '12px 4px 0', fontSize: 12.5, color: C.faint }}>
          Salário entra igual todos os meses. Comissão você informa por mês — comece pela de <strong style={{ color: C.inkSoft }}>{monthLabel(month)}</strong> e ajuste nos próximos.
        </p>
      </Card>

      {/* Importar comissões do BarberMeta — para o mês que está na tela */}
      <Card style={{ background: C.surface, border: `1px dashed ${C.primary}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, color: C.ink, fontWeight: 700 }}>
              <span style={{ marginRight: 6 }}>⚡</span>Importar comissões de {monthLabel(month)}
            </div>
            <div style={{ fontSize: 12.5, color: C.faint, marginTop: 4 }}>
              Puxa os barbeiros ativos e a comissão acumulada <strong style={{ color: C.inkSoft }}>de {monthLabel(month)}</strong>.
              Pra importar outro mês, mude o mês aí em cima e clique de novo.
            </div>
          </div>
          <Btn small onClick={importarBM}>
            {importando ? 'Buscando…' : `Importar ${monthLabel(month)}`}
          </Btn>
        </div>

        {/* Conflito: o mês já tem valor lançado. Mostra o antes e o depois e
            deixa a decisão com o dono — nada foi alterado ainda. */}
        {previaImport && (
          <div style={{ marginTop: 12, background: C.surface2, border: `1px solid ${C.out}`, borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 13.5, color: C.ink, fontWeight: 700 }}>
              {monthLabel(previaImport.mesAno)} já tem valor lançado
            </div>
            <div style={{ fontSize: 12, color: C.faint, lineHeight: 1.5 }}>
              Nada foi alterado ainda — veja o que muda e escolha.{sufixoCiclo(previaImport.mesAno, previaImport.cicloLabel) && ` Ciclo ${previaImport.cicloLabel}.`}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 260, overflowY: 'auto' }}>
              {previaImport.previa.mudam.map((l) => {
                const cor = l.efeito === 'zera' ? C.out : (l.efeito === 'novo' || l.efeito === 'preenche' ? C.in : C.primary)
                const rotulo = l.efeito === 'novo' ? 'novo colaborador'
                  : l.efeito === 'preenche' ? 'mês vazio'
                  : l.efeito === 'zera' ? 'APAGA o valor'
                  : 'substitui'
                return (
                  <div key={l.barbeiroId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '7px 10px', background: C.surface, border: `1px solid ${C.line}`, borderRadius: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 13, color: C.ink, fontWeight: 600, minWidth: 0 }}>
                      {l.nome} <Badge color={cor}>{rotulo}</Badge>
                    </span>
                    <span style={{ fontSize: 12.5, color: C.inkSoft }}>
                      {l.atual === null ? <span style={{ color: C.faint }}>—</span> : brl(l.atual)}
                      <span style={{ color: C.faint }}> → </span>
                      <strong style={{ color: cor }}>{brl(l.novo)}</strong>
                    </span>
                  </div>
                )
              })}
            </div>

            {previaImport.previa.linhas.some((l) => l.efeito === 'zera') && (
              <div style={{ fontSize: 12, color: C.out, lineHeight: 1.5 }}>
                ⚠️ Os marcados em vermelho não têm valor no BarberMeta neste ciclo.
                Substituir tudo APAGA o que está lançado aqui, sem colocar nada no lugar.
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Btn small tone="ghost" onClick={() => aplicarImportNaTela(previaImport.previa, previaImport.barbeiros, previaImport.mesAno, previaImport.cicloLabel, true)}>
                Importar só o que falta ({previaImport.previa.mudam.length - previaImport.previa.conflitos.length})
              </Btn>
              <Btn small tone="danger" onClick={() => aplicarImportNaTela(previaImport.previa, previaImport.barbeiros, previaImport.mesAno, previaImport.cicloLabel, false)}>
                Substituir tudo ({previaImport.previa.mudam.length})
              </Btn>
              <Btn small tone="ghost" onClick={() => setPreviaImport(null)}>Cancelar</Btn>
            </div>
          </div>
        )}

        {importMsg && (
          <p style={{ margin: '10px 4px 0', fontSize: 12.5, color: C.in }}>{importMsg}</p>
        )}
      </Card>

      {/* Baixar todos os comprovantes do mês de uma vez */}
      {visible.length > 0 && (
        <Card style={{ background: C.surface, border: `1px dashed ${C.line}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14, color: C.ink, fontWeight: 700 }}>
                <span style={{ marginRight: 6 }}>🗂️</span>Baixar todos os comprovantes
              </div>
              <div style={{ fontSize: 12.5, color: C.faint, marginTop: 4 }}>
                Um .zip com o comprovante de cada colaborador com valor em {monthLabel(month)}.
                Os arquivos vêm nomeados por mês, nome e tipo — quem não tem valor no mês fica de fora.
              </div>
            </div>
            <Btn small onClick={baixarTodosComprovantes}>
              {zipando ? 'Montando o zip…' : 'Baixar .zip'}
            </Btn>
          </div>
          {zipMsg && (
            <p style={{ margin: '10px 4px 0', fontSize: 12.5, color: C.inkSoft }}>{zipMsg}</p>
          )}
        </Card>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 4px', flexWrap: 'wrap', gap: 6 }}>
        <span style={{ fontSize: 13.5, color: C.inkSoft, fontWeight: 600 }}>{visible.length} colaborador(es)</span>
        <span style={{ fontSize: 13.5, color: C.inkSoft }}>
          Folha de {monthLabel(month)} <Num value={folha} color={C.primary} size={16} weight={700} />
          <span style={{ color: C.faint }}> · salários {brl(salarios)} + comissões {brl(comissoes)}</span>
        </span>
      </div>

      {visible.length === 0 ? (
        <Empty>Nenhum colaborador cadastrado neste perfil ainda.</Empty>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {visible.map((c: any) => {
            const isComm = c.type === 'comissao'
            const val = collabValue(c, month)
            const notSet = isComm && !(c.monthly && c.monthly[month] != null)
            if (fullId === c.id) {
              return (
                <div key={c.id} style={{ background: C.surface, border: `1px solid ${C.primary}`, borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                    <Field label="Nome do colaborador" grow="2 1 160px">
                      <input autoFocus style={inputStyle} value={fName} onChange={(e) => setFName(e.target.value)} />
                    </Field>
                    <Field label="Tipo">
                      <select style={inputStyle} value={fType} onChange={(e) => setFType(e.target.value)}>
                        <option value="salario">Salário (fixo)</option>
                        <option value="comissao">Comissão (por mês)</option>
                      </select>
                    </Field>
                    <Field label={fType === 'salario' ? 'Salário fixo (R$)' : `Comissão de ${monthLabel(month)} (R$)`}>
                      <input style={inputStyle} type="number" min="0" step="0.01" value={fVal} onChange={(e) => setFVal(e.target.value)} />
                    </Field>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <Btn small onClick={saveFull}>Salvar</Btn>
                    <Btn small tone="ghost" onClick={() => setFullId(null)}>Cancelar</Btn>
                  </div>
                </div>
              )
            }
            const descontos = descontosDoMes(c, month)
            const descSum = descontoSumDoMes(c, month)
            const bonusList = bonusDoMes(c, month)
            const bonSum = bonusSumDoMes(c, month)
            const liq = liquidoDoMes(c, month)
            const pago = isCollabPaid(c, month)
            const pagoAcc = collabPaidAccount(c, month)
            const pagoAccName = pagoAcc ? (state.accounts.find((a: any) => a.id === pagoAcc)?.name || '') : ''
            const expanded = expandedId === c.id
            const accent = pago ? C.line : (isComm ? C.in : C.primary)
            // Vinculado = o bruto deste colaborador E' o numero do ranking.
            const vinculado = isComm && !!c.barbeiroId
            const sync = syncBruto[c.id]
            const confirmandoZero = zerarId === c.id

            // ── Picker "Pagar de qual caixa?" pra este colaborador ──
            if (payingId === c.id) {
              const ordered = accountsScope
              return (
                <div key={c.id} style={{ background: C.surface, border: `1px solid ${C.primary}`, borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: 13.5, color: C.ink, fontWeight: 600 }}>
                    Pagar {c.name} de qual caixa? <span style={{ color: C.faint, fontWeight: 400 }}>(líquido {brl(liq)})</span>
                  </div>
                  {descSum > 0 && (
                    <div style={{ fontSize: 11.5, color: C.faint }}>
                      Bruto {brl(collabValue(c, month))} − descontos {brl(descSum)} = líquido {brl(liq)}
                    </div>
                  )}
                  {ordered.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: C.faint }}>
                      Você ainda não tem caixa cadastrado. Cadastre na aba Caixa, ou conclua sem mexer no saldo.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {ordered.map((a: any) => (
                        <Btn key={a.id} small onClick={() => confirmPay(c.id, a.id)}>
                          {a.name} · {brl(a.balance)}
                        </Btn>
                      ))}
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <Btn small tone="ghost" onClick={() => confirmPay(c.id, null)}>Concluir sem descontar</Btn>
                    <Btn small tone="ghost" onClick={cancelPay}>Cancelar</Btn>
                  </div>
                </div>
              )
            }

            return (
              <div key={c.id} style={{ display: 'flex', flexDirection: 'column' }}>
                {/* Linha resumida */}
                <div style={{ ...rowStyle(accent, pago), borderBottomLeftRadius: expanded ? 0 : 12, borderBottomRightRadius: expanded ? 0 : 12 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 15, color: pago ? C.faint : C.ink, textDecoration: pago ? 'line-through' : 'none' }}>{c.name}</div>
                    <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <Badge color={isComm ? C.in : C.inkSoft}>{isComm ? 'Comissão' : 'Salário fixo'}</Badge>
                      {vinculado && <Badge color={C.primary}>⚡ ranking</Badge>}
                      {pago && <Badge color={C.in}>✓ Pago{pagoAccName ? ` · ${pagoAccName}` : ''}</Badge>}
                      {descontos.length > 0 && !pago && (
                        <Badge color={C.out}>{descontos.length} desconto{descontos.length > 1 ? 's' : ''}</Badge>
                      )}
                      {bonusList.length > 0 && !pago && (
                        <Badge color={C.in}>{bonusList.length} bônus</Badge>
                      )}
                      <span style={{ fontSize: 12, color: C.faint }}>
                        {isComm ? (notSet ? `comissão de ${monthLabel(month)} não informada` : `referente a ${monthLabel(month)}`) : 'todo mês'}
                      </span>
                      <span onClick={() => startFull(c)} style={{ ...linkStyle, fontSize: 12 }}>editar</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                    <div style={{ textAlign: 'right' }}>
                      <Num value={descSum > 0 ? liq : val} color={notSet ? C.faint : (pago ? C.faint : C.ink)} />
                      {descSum > 0 && !notSet && (
                        <div style={{ fontSize: 10.5, color: C.faint, marginTop: 1 }}>
                          líquido (bruto {brl(val)})
                        </div>
                      )}
                    </div>
                    <Btn small tone="ghost" onClick={() => { const abrindo = !expanded; setExpandedId(abrindo ? c.id : null); if (abrindo) carregarAjustes(c) }}>
                      {expanded ? 'Fechar' : 'Detalhes'}
                    </Btn>
                    <Btn small tone="danger" onClick={() => remove(c.id)}>✕</Btn>
                  </div>
                </div>

                {/* Painel expandido: descontos + pagamento */}
                {expanded && (
                  <div style={{ background: C.surface, border: `1px solid ${C.line}`, borderTop: 'none', borderBottomLeftRadius: 12, borderBottomRightRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {/* Resumo Bruto - Descontos + Bonus = Liquido */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', padding: '8px 10px', background: C.surface2, borderRadius: 8 }}>
                      <div>
                        <div style={{ fontSize: 11, color: C.faint, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.4 }}>Bruto</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Num value={val} size={15} weight={700} color={C.ink} />
                          {!pago && (
                            <span
                              onClick={() => { setEditing(c.id); setEditVal(val ? String(val) : ''); setZerarId(null) }}
                              style={{ ...linkStyle, fontSize: 11.5 }}
                            >
                              editar
                            </span>
                          )}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: 11, color: C.faint, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.4 }}>− Descontos</div>
                        <Num value={descSum} size={15} weight={700} color={descSum > 0 ? C.out : C.faint} />
                      </div>
                      <div>
                        <div style={{ fontSize: 11, color: C.faint, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.4 }}>+ Bônus</div>
                        <Num value={bonSum} size={15} weight={700} color={bonSum > 0 ? C.in : C.faint} />
                      </div>
                      <div>
                        <div style={{ fontSize: 11, color: C.primary, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.4 }}>= Líquido</div>
                        <Num value={liq} size={17} weight={700} color={C.primary} />
                      </div>
                    </div>

                    {/* ── Editar a comissão BRUTA ──
                        Quando o colaborador está vinculado a um barbeiro, este
                        campo NÃO é do Financeiro: é o mesmo número que o
                        ranking, a meta e o histórico leem. A tela diz isso em
                        letras, porque o dono precisa saber que está mexendo na
                        premiação e não numa anotação de folha. */}
                    {editing === c.id && (
                      <div style={{ background: C.surface2, border: `1px dashed ${vinculado ? C.primary : C.line}`, borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div style={{ fontSize: 13, color: C.ink, fontWeight: 600 }}>
                          {isComm ? `Comissão bruta de ${monthLabel(month)}` : 'Salário fixo'}
                        </div>
                        {vinculado && (
                          <div style={{ fontSize: 11.5, color: C.primary, lineHeight: 1.5 }}>
                            ⚡ Este valor é o mesmo que alimenta o ranking e a meta de {monthLabel(month)}.
                            Salvar aqui altera o BarberMeta, não só o Financeiro — e o ajuste fica
                            registrado com data e valor anterior.
                          </div>
                        )}
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                          <Field label="Valor (R$)" grow="0 1 150px">
                            <input
                              autoFocus style={inputStyle} type="number" min="0" step="0.01"
                              value={editVal}
                              onChange={(e) => { setEditVal(e.target.value); setZerarId(null) }}
                              onKeyDown={(e: any) => e.key === 'Enter' && saveEdit(c)}
                              placeholder="0,00"
                            />
                          </Field>
                        </div>
                        {confirmandoZero ? (
                          <>
                            <div style={{ fontSize: 12, color: C.out, lineHeight: 1.5 }}>
                              Zerar o bruto de {c.name} apaga a premiação dele em {monthLabel(month)}.
                              Se foi isso mesmo, confirme.
                            </div>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <Btn small tone="danger" onClick={() => saveEdit(c)}>Confirmar zerar</Btn>
                              <Btn small tone="ghost" onClick={() => { setZerarId(null); setEditing(null) }}>Cancelar</Btn>
                            </div>
                          </>
                        ) : (
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <Btn small onClick={() => saveEdit(c)}>Salvar</Btn>
                            <Btn small tone="ghost" onClick={() => { setEditing(null); setZerarId(null) }}>Cancelar</Btn>
                          </div>
                        )}
                      </div>
                    )}

                    {sync && (
                      <div style={{
                        fontSize: 12, lineHeight: 1.5, padding: '8px 10px', borderRadius: 8,
                        background: C.surface2,
                        color: sync.estado === 'erro' ? C.out : (sync.estado === 'ok' ? C.in : C.faint),
                        border: `1px solid ${sync.estado === 'erro' ? C.out : C.line}`,
                      }}>
                        {sync.msg}
                      </div>
                    )}

                    {/* Histórico dos ajustes manuais deste ciclo */}
                    {vinculado && (ajustes[c.id]?.length ?? 0) > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{ fontSize: 11, color: C.faint, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4, padding: '0 4px' }}>
                          Ajustes manuais em {monthLabel(month)}
                        </div>
                        {ajustes[c.id].map((a) => (
                          <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '7px 12px', background: C.surface2, border: `1px solid ${C.line}`, borderRadius: 8, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: 12.5, color: C.inkSoft }}>
                              {brl(a.valorAnterior)} <span style={{ color: C.faint }}>→</span>{' '}
                              <strong style={{ color: C.ink }}>{brl(a.valorNovo)}</strong>
                            </span>
                            <span style={{ fontSize: 11.5, color: C.faint }}>
                              {fmtDataHoraBR(a.criadoEm)}{a.autor ? ` · ${a.autor}` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Lista de descontos */}
                    {descontos.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: C.faint, padding: '6px 4px' }}>
                        Sem descontos em {monthLabel(month)}.
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {descontos.map((d: any) => {
                          const acc = d.account ? state.accounts.find((a: any) => a.id === d.account) : null
                          return (
                            <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '8px 12px', background: C.surface2, border: `1px solid ${C.line}`, borderRadius: 8 }}>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                                  <Badge color={C.out}>{d.tipo}</Badge>
                                  <span style={{ marginLeft: 8 }}>{brl(d.valor)}</span>
                                </div>
                                <div style={{ fontSize: 11.5, color: C.faint, marginTop: 3 }}>
                                  {acc ? `saiu de ${acc.name}` : 'só registro (não saiu da caixa)'}
                                  {d.obs && <span> · {d.obs}</span>}
                                </div>
                              </div>
                              <Btn small tone="danger" onClick={() => removeDesconto(c.id, d.id)}>✕</Btn>
                            </div>
                          )
                        })}
                      </div>
                    )}

                    {/* Form de novo desconto */}
                    {descForm && descForm.colabId === c.id ? (
                      descForm.step === 'form' ? (
                        <div style={{ background: C.surface2, border: `1px dashed ${C.primary}`, borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                          <div style={{ fontSize: 13, color: C.ink, fontWeight: 600 }}>Novo desconto</div>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                            <Field label="Tipo" grow="1 1 120px">
                              <select style={inputStyle} value={descForm.tipo} onChange={(e) => setDescForm({ ...descForm, tipo: e.target.value })}>
                                {TIPOS_DESCONTO.map((t) => <option key={t} value={t}>{t}</option>)}
                              </select>
                            </Field>
                            <Field label="Valor (R$)" grow="0 1 130px">
                              <input autoFocus style={inputStyle} type="number" min="0" step="0.01" value={descForm.valor} onChange={(e) => setDescForm({ ...descForm, valor: e.target.value })} placeholder="0,00" />
                            </Field>
                            <Field label="Obs (opcional)" grow="2 1 160px">
                              <input style={inputStyle} value={descForm.obs} onChange={(e) => setDescForm({ ...descForm, obs: e.target.value })} placeholder="ex.: vale farmácia" />
                            </Field>
                          </div>
                          <div style={{ display: 'flex', gap: 8 }}>
                            <Btn small onClick={goToDescPicker}>Próximo: caixa</Btn>
                            <Btn small tone="ghost" onClick={cancelDesconto}>Cancelar</Btn>
                          </div>
                        </div>
                      ) : (
                        <div style={{ background: C.surface2, border: `1px solid ${C.primary}`, borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                          <div style={{ fontSize: 13.5, color: C.ink, fontWeight: 600 }}>
                            Descontar de qual caixa agora? <span style={{ color: C.faint, fontWeight: 400 }}>({brl(parseFloat(descForm.valor) || 0)})</span>
                          </div>
                          {accountsScope.length === 0 ? (
                            <div style={{ fontSize: 12.5, color: C.faint }}>
                              Você ainda não tem caixa cadastrado. Registre sem descontar ou crie uma conta na aba Caixa.
                            </div>
                          ) : (
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              {accountsScope.map((a: any) => (
                                <Btn key={a.id} small onClick={() => confirmDesconto(a.id)}>
                                  {a.name} · {brl(a.balance)}
                                </Btn>
                              ))}
                            </div>
                          )}
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <Btn small tone="ghost" onClick={() => confirmDesconto(null)}>Registrar sem descontar</Btn>
                            <Btn small tone="ghost" onClick={cancelDesconto}>Cancelar</Btn>
                          </div>
                        </div>
                      )
                    ) : (
                      !pago && (
                        <Btn small tone="ghost" onClick={() => startDesconto(c.id)}>+ Adicionar desconto</Btn>
                      )
                    )}

                    {/* ── Bonus ── */}
                    {bonusList.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{ fontSize: 11, color: C.in, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4, padding: '0 4px' }}>Bônus</div>
                        {bonusList.map((b: any) => {
                          // A linha da premiação é a mesma caixa, com três
                          // acréscimos: o selo do estado, a composição do
                          // prêmio e — quando o valor final deixou de bater
                          // com a regra — o aviso de divergência.
                          const auto = b.origem === 'premiacao'
                          const regra = auto ? regraDe(c) : null
                          const diverge = auto ? divergenciaPremiacao(b, regra) : null
                          const marca = auto ? seloPremiacao(b) : null
                          return (
                          <div key={b.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '8px 12px', background: C.surface2, border: `1px solid ${auto ? C.primary : C.line}`, borderRadius: 8 }}>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 13.5, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <Badge color={auto ? C.primary : C.in}>{b.tipo}</Badge>
                                <span>+ {brl(b.valor)}</span>
                                {marca && (
                                  <span style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4, color: b.editado ? C.faint : b.travado ? C.in : C.primary }}>
                                    {marca}
                                  </span>
                                )}
                              </div>
                              {auto && b.ciclo && (
                                <div style={{ fontSize: 11.5, color: C.faint, marginTop: 3 }}>
                                  {b.composicao || b.obs} · ciclo {b.ciclo}
                                </div>
                              )}
                              {!auto && b.obs && <div style={{ fontSize: 11.5, color: C.faint, marginTop: 3 }}>{b.obs}</div>}
                              {auto && b.editado && (
                                <div style={{ fontSize: 11.5, color: C.faint, marginTop: 2 }}>
                                  pela regra seria {brl(b.valorRegra ?? 0)}
                                </div>
                              )}
                              {auto && b.previsto && (
                                <div style={{ fontSize: 11.5, color: C.faint, marginTop: 2 }}>
                                  ciclo em aberto — o valor ainda pode mudar até o fechamento
                                </div>
                              )}
                              {diverge !== null && (
                                <div style={{ fontSize: 11.5, color: C.ink, marginTop: 6, background: C.bg, border: `1px solid ${C.line}`, borderRadius: 8, padding: '8px 10px' }}>
                                  Um lançamento deste ciclo foi editado depois do fechamento:
                                  a regra agora dá <strong>{brl(diverge)}</strong>, a folha está com{' '}
                                  <strong>{brl(b.valor)}</strong>. Não mexi sozinho.
                                  <div style={{ marginTop: 8 }}>
                                    <Btn small onClick={() => adotarRegra(c.id, b.id, diverge)}>Atualizar pra {brl(diverge)}</Btn>
                                  </div>
                                </div>
                              )}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                              {auto && (
                                <input
                                  style={{ ...inputStyle, width: 96 }}
                                  type="number" min="0" step="0.01"
                                  defaultValue={b.valor}
                                  onBlur={(e: any) => {
                                    const v = parseFloat(e.target.value)
                                    if (Number.isFinite(v) && v !== b.valor) editarPremiacao(c.id, b.id, v)
                                  }}
                                  aria-label="Valor da premiação"
                                />
                              )}
                              <Btn small tone="danger" onClick={() => (auto ? removerPremiacao(c.id, b.id) : removeBonus(c.id, b.id))}>✕</Btn>
                            </div>
                          </div>
                          )
                        })}
                      </div>
                    )}

                    {(() => {
                      // A linha automática não entra quando já existe prêmio
                      // lançado à mão — somar os dois pagaria duas vezes. O
                      // dono precisa saber que isso aconteceu.
                      const manual = premiacaoManual(bonusList)
                      const regra = regraDe(c)
                      if (manual.length === 0 || !regra || regra.total <= 0 || linhaAutomatica(bonusList)) return null
                      return (
                        <div style={{ fontSize: 12, lineHeight: 1.5, color: C.inkSoft, background: C.bg, border: `1px dashed ${C.line}`, borderRadius: 8, padding: '9px 11px' }}>
                          Não lancei a <strong style={{ color: C.ink }}>{TIPO_PREMIACAO}</strong> ({brl(regra.total)}) porque
                          já existe {manual.length === 1 ? 'um bônus' : `${manual.length} bônus`} de premiação aqui
                          ({manual.map((m: any) => m.tipo).join(', ')}). Somar os dois pagaria duas vezes —
                          apague o manual se quiser o automático.
                        </div>
                      )
                    })()}

                    {/* Form de novo bonus */}
                    {bonusForm && bonusForm.colabId === c.id ? (
                      <div style={{ background: C.surface2, border: `1px dashed ${C.in}`, borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div style={{ fontSize: 13, color: C.ink, fontWeight: 600 }}>Novo bônus</div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                          <Field label="Tipo" grow="1 1 120px">
                            <select style={inputStyle} value={bonusForm.tipo} onChange={(e) => setBonusForm({ ...bonusForm, tipo: e.target.value })}>
                              {TIPOS_BONUS.map((t) => <option key={t} value={t}>{t}</option>)}
                            </select>
                          </Field>
                          <Field label="Valor (R$)" grow="0 1 130px">
                            <input autoFocus style={inputStyle} type="number" min="0" step="0.01" value={bonusForm.valor} onChange={(e) => setBonusForm({ ...bonusForm, valor: e.target.value })} placeholder="0,00" />
                          </Field>
                          <Field label="Obs (opcional)" grow="2 1 160px">
                            <input style={inputStyle} value={bonusForm.obs} onChange={(e) => setBonusForm({ ...bonusForm, obs: e.target.value })} placeholder="ex.: bateu meta de ouro" />
                          </Field>
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <Btn small onClick={confirmBonus}>Adicionar bônus</Btn>
                          <Btn small tone="ghost" onClick={cancelBonus}>Cancelar</Btn>
                        </div>
                      </div>
                    ) : (
                      !pago && (
                        <Btn small tone="ghost" onClick={() => startBonus(c.id)}>+ Adicionar bônus</Btn>
                      )
                    )}

                    {/* Pagar / Reabrir */}
                    <div style={{ borderTop: `1px solid ${C.line}`, marginTop: 4, paddingTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      {pago ? (
                        <>
                          <span style={{ fontSize: 12.5, color: C.in }}>
                            ✓ Pago em {monthLabel(month)}{pagoAccName ? ` · ${pagoAccName}` : ''}
                          </span>
                          <Btn small tone="ghost" onClick={() => reopenPay(c.id)}>Reabrir</Btn>
                        </>
                      ) : (
                        <>
                          <span style={{ fontSize: 12.5, color: C.faint }}>
                            {liq > 0 ? <>Vai sair <strong style={{ color: C.ink }}>{brl(liq)}</strong> do caixa</> : 'Valor a pagar ainda não informado.'}
                          </span>
                          <Btn small onClick={() => startPay(c.id)} >Marcar como pago</Btn>
                        </>
                      )}
                    </div>

                    {/* Gerar card PNG pra enviar pro colaborador */}
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                      <Btn small tone="ghost" onClick={() => gerarCardPagamento(c.id)}>
                        {generatingCardId === c.id ? 'Gerando…' : '📤 Gerar card de pagamento (PNG)'}
                      </Btn>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Accounts({ state, update, scope }: any) {
  const [name, setName] = useState('')
  const [balance, setBalance] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editVal, setEditVal] = useState('')
  const submit = () => {
    if (!name.trim()) return
    update({ accounts: [{ id: uid(), scope, name: name.trim(), balance: parseFloat(balance) || 0 }, ...state.accounts] })
    setName(''); setBalance('')
  }
  const remove = (id: string) => update({ accounts: state.accounts.filter((a: any) => a.id !== id) })
  const startEdit = (a: any) => { setEditing(a.id); setEditName(a.name); setEditVal(String(a.balance)) }
  const saveEdit = (id: string) => {
    if (!editName.trim()) return
    update({ accounts: state.accounts.map((a: any) => (a.id === id ? { ...a, name: editName.trim(), balance: parseFloat(editVal) || 0 } : a)) })
    setEditing(null)
  }
  const visible = state.accounts.filter((a: any) => a.scope === scope)
  const total = visible.reduce((a: number, x: any) => a + (Number(x.balance) || 0), 0)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <Card>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <Field label="Nome da conta" grow="2 1 180px">
            <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Caixa, Banco, Carteira…" />
          </Field>
          <Field label="Valor em caixa (R$)">
            <input style={inputStyle} type="number" step="0.01" value={balance} onChange={(e) => setBalance(e.target.value)} placeholder="0,00" />
          </Field>
          <div style={{ flex: '0 0 auto' }}><Btn onClick={submit}>Cadastrar conta</Btn></div>
        </div>
      </Card>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 4px' }}>
        <span style={{ fontSize: 13.5, color: C.inkSoft, fontWeight: 600 }}>{visible.length} conta(s)</span>
        <span style={{ fontSize: 13.5, color: C.inkSoft }}>Total em caixa <Num value={total} color={C.primary} size={16} weight={700} /></span>
      </div>
      {visible.length === 0 ? (
        <Empty>Cadastre as contas (caixa, banco, carteira) deste perfil e o valor disponível em cada uma.</Empty>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {visible.map((a: any) => editing === a.id ? (
            <div key={a.id} style={{ background: C.surface, border: `1px solid ${C.primary}`, borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <Field label="Nome da conta" grow="2 1 160px">
                  <input autoFocus style={inputStyle} value={editName} onChange={(e) => setEditName(e.target.value)} />
                </Field>
                <Field label="Valor em caixa (R$)">
                  <input style={inputStyle} type="number" step="0.01" value={editVal} onChange={(e) => setEditVal(e.target.value)} onKeyDown={(e: any) => e.key === 'Enter' && saveEdit(a.id)} />
                </Field>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <Btn small onClick={() => saveEdit(a.id)}>Salvar</Btn>
                <Btn small tone="ghost" onClick={() => setEditing(null)}>Cancelar</Btn>
              </div>
            </div>
          ) : (
            <div key={a.id} style={rowStyle(C.primary)}>
              <div style={{ fontWeight: 600, fontSize: 15 }}>{a.name}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                <Num value={a.balance} color={C.primary} />
                <Btn small tone="ghost" onClick={() => startEdit(a)}>Editar</Btn>
                <Btn small tone="danger" onClick={() => remove(a.id)}>✕</Btn>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function fmtDate(d: string) {
  if (!d) return ''
  const [y, m, day] = d.split('-')
  if (!day) return d
  return `${day}/${m}/${y}`
}
