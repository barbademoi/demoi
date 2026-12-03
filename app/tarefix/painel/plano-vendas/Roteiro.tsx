'use client'

import { useState } from 'react'
import { Erro, resumoDias, useAcao } from '@/components/tarefix/ui'
import {
  AGENDAS,
  NIVEIS,
  atendimentosNoMes,
  diasDeTrabalho,
  facilidadeDe,
  naturezaDe,
  nivelPorId,
  planoIndicado,
  simularNivel,
  situacaoAtual,
  type Agenda,
  type Clube,
  type ConfigPlano,
  type Contexto,
  type ItemPlano,
  type NivelId,
  type Situacao,
} from '@/lib/tarefix/planoVendasRegras'
import { anoMesDe } from '@/lib/tarefix/datas'
import type { ItemCatalogo } from '@/lib/tarefix/catalogoRegras'
import { salvarClube } from '../vendas/catalogo/acoes'
import { aplicarRoteiro } from './acoes'

/**
 * ROTEIRO DA REUNIÃO do plano de vendas, feito com o barbeiro do lado:
 * 1. Como ele está hoje (clube da barbearia, atendimentos, vendas do mês passado)
 * 2. O que ele faz e onde tem facilidade
 * 3. Agenda (só se ele faz serviço que precisa de horário)
 * 4. Plano indicado: o degrau acima do que ele já faz, com o bolso dele e o faturamento da barbearia
 */

const real = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const maisMenos = (v: number) => (v >= 0 ? `+${real(v)}` : real(v))

type Linha = { base: string; fac: -1 | 0 | 1; faz: boolean }
export type ClubeLocal = { tem: boolean | null; desconto: string; inclusos: string[] }
type Passo = 'hoje' | 'faz' | 'agenda' | 'plano'

const TITULOS: Record<Passo, string> = { hoje: 'Como ele está hoje', faz: 'O que ele faz', agenda: 'Agenda', plano: 'Plano indicado' }
export const PARTES_ASSINANTES = [
  { pct: 10, rotulo: 'Poucos' },
  { pct: 25, rotulo: '1 em cada 4' },
  { pct: 50, rotulo: 'Metade' },
  { pct: 75, rotulo: '3 em cada 4' },
  { pct: 90, rotulo: 'Quase todos' },
]
const FACILIDADES: { v: -1 | 0 | 1; rotulo: string }[] = [
  { v: -1, rotulo: '😬 Dificuldade' },
  { v: 0, rotulo: 'Normal' },
  { v: 1, rotulo: '💪 Facilidade' },
]
const EMOJI_AGENDA: Record<Agenda, string> = { lotada: '🚫', pouco: '🕒', bastante: '📅' }
const EFEITO_AGENDA: Record<Agenda, string> = {
  lotada: 'Metas menores do que precisa de horário.',
  pouco: 'Metas normais do que precisa de horário.',
  bastante: 'Metas maiores, para encher os horários vazios.',
}

const tipoDoItem = (i: ItemPlano) => (naturezaDe(i) === 'produto' ? 'produto' : i.rapido ? '⚡ feito na hora' : '📅 precisa de horário')

export const clubeLocalDe = (c: Clube | null, catalogo: Pick<ItemCatalogo, 'id' | 'incluso_clube'>[]): ClubeLocal => ({
  tem: c ? c.ativo : null,
  desconto: c?.ativo && c.descontoPct ? String(c.descontoPct) : '',
  inclusos: catalogo.filter((x) => x.incluso_clube).map((x) => x.id),
})
export const clubeDoLocal = (l: ClubeLocal): Clube | null => (l.tem === null ? null : { ativo: l.tem, descontoPct: l.tem ? Math.min(100, Math.max(0, Number(l.desconto) || 0)) : 0 })
export const salvarClubeLocal = (l: ClubeLocal) => salvarClube({ clube: Boolean(l.tem), descontoPct: Number(l.desconto) || 0, inclusos: l.inclusos })

export function resumoClube(c: Clube | null, inclusos: string[]): string {
  if (!c) return 'Clube de assinatura: ainda não respondido.'
  if (!c.ativo) return 'A barbearia não tem clube de assinatura.'
  const desc = c.descontoPct > 0 ? `assinante tem ${c.descontoPct.toLocaleString('pt-BR')}% de desconto nos extras` : 'assinante paga os extras com preço cheio'
  return `Clube: ${desc}${inclusos.length ? ` · já inclusos: ${inclusos.join(', ')}` : ''}.`
}

/** Clube de assinatura da barbearia (o mesmo no roteiro e no Catálogo). */
export function EditorClube({ valor, aoMudar, servicos }: { valor: ClubeLocal; aoMudar: (v: ClubeLocal) => void; servicos: { id: string; nome: string }[] }) {
  return (
    <div className="space-y-4">
      <div>
        <span className="tf-rotulo">A barbearia tem clube de assinatura?</span>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              [false, 'Não tem'],
              [true, 'Tem clube'],
            ] as const
          ).map(([v, t]) => (
            <button
              key={t}
              type="button"
              aria-pressed={valor.tem === v}
              onClick={() => aoMudar({ ...valor, tem: v })}
              className={`min-h-[48px] rounded-xl border px-3 font-bold ${valor.tem === v ? 'border-tf-marca bg-tf-marca-clara' : 'border-tf-borda text-tf-suave'}`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      {valor.tem && (
        <>
          <div>
            <label className="tf-rotulo" htmlFor="clube-desc">
              Desconto do assinante nos extras
            </label>
            <div className="flex items-center gap-2">
              <input id="clube-desc" type="number" min={0} max={100} inputMode="numeric" className="tf-campo max-w-[110px]" value={valor.desconto} onChange={(e) => aoMudar({ ...valor, desconto: e.target.value })} placeholder="0" />
              <span className="font-bold text-tf-suave">%</span>
            </div>
            <p className="mt-1 text-xs text-tf-suave">Deixe 0 se o assinante paga o preço cheio nos extras.</p>
          </div>
          {servicos.length > 0 && (
            <div>
              <span className="tf-rotulo">Algum extra já vem incluso na assinatura?</span>
              <div className="flex flex-wrap gap-2">
                {servicos.map((s) => {
                  const on = valor.inclusos.includes(s.id)
                  return (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => aoMudar({ ...valor, inclusos: on ? valor.inclusos.filter((x) => x !== s.id) : [...valor.inclusos, s.id] })}
                      className={`min-h-[40px] rounded-full border px-3 py-1.5 text-sm font-bold ${on ? 'border-tf-marca bg-tf-marca text-white' : 'border-tf-borda text-tf-suave'}`}
                    >
                      {on ? '✓ ' : ''}
                      {s.nome}
                    </button>
                  )
                })}
              </div>
              <p className="mt-1 text-xs text-tf-suave">O incluso não conta como venda para o assinante (só para o avulso).</p>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function ResumoHoje({ sit, atendMes }: { sit: Situacao; atendMes: number }) {
  if (atendMes <= 0) return null
  const facil = NIVEIS[0]
  if (!sit.conhecido) {
    return (
      <p className="rounded-xl bg-tf-marca-clara p-3 text-sm">
        Sem as vendas do mês passado, o indicado é começar pelo {facil.emoji} <b>{facil.rotulo}</b>.
      </p>
    )
  }
  return (
    <div className="space-y-1 rounded-xl bg-tf-marca-clara p-3 text-sm">
      <p className="font-extrabold">Hoje: {sit.aCada ? `1 extra feito na hora a cada ${sit.aCada} atendimentos` : 'nenhum extra feito na hora'}</p>
      <p>
        ≈ <b>{real(sit.bolso)}</b> no bolso dele · ≈ <b>{real(sit.faturamento)}</b> para a barbearia por mês
      </p>
      <p>
        {sit.nivel ? (
          <>
            Já faz o {sit.nivel.emoji} <b>{sit.nivel.rotulo}</b>.
          </>
        ) : (
          <>
            Está abaixo do {facil.emoji} <b>{facil.rotulo}</b>.
          </>
        )}
      </p>
    </div>
  )
}

type Props = {
  colaboradorId: string
  primeiro: string
  /** Itens do plano com o que vem do catálogo (incluso no clube, comissão em %). */
  itens: ItemPlano[]
  config: ConfigPlano
  hoje: string
  clube: Clube | null
  /** Itens ativos do catálogo da barbearia. */
  catalogo: ItemCatalogo[]
  aoAplicar: () => void
}

export function Roteiro({ colaboradorId, primeiro, itens, config, hoje, clube, catalogo, aoAplicar }: Props) {
  const mes = anoMesDe(hoje)
  const dias = diasDeTrabalho(mes, `${mes}-01`, config.dias_semana).length
  const ativosNoCatalogo = new Set(catalogo.map((c) => c.id))
  // itens do mês que entram na reunião (o que está pausado no catálogo fica de fora)
  const doMes = itens.filter((i) => i.tipo === 'mes' && (!i.catalogo_id || ativosNoCatalogo.has(i.catalogo_id)))
  const feita = Boolean(config.atend_dia) || Boolean(config.nivel)
  const [aberto, setAberto] = useState(!feita)
  const [passo, setPasso] = useState(0)
  const [atend, setAtend] = useState(() => (config.atend_dia ? String(Number(config.atend_dia)) : config.clientes_mes && dias ? String(Math.round(config.clientes_mes / dias)) : ''))
  const [pct, setPct] = useState<number | null>(config.pct_assinantes ?? null)
  const [agenda, setAgenda] = useState<Agenda | null>(config.agenda ?? null)
  const [linhas, setLinhas] = useState<Record<string, Linha>>(() =>
    Object.fromEntries(doMes.map((i) => [i.id, { base: i.base_mes === null || i.base_mes === undefined ? '' : String(i.base_mes), fac: facilidadeDe(i), faz: i.ativo }])),
  )
  const [clubeL, setClubeL] = useState<ClubeLocal>(() => clubeLocalDe(clube, catalogo))
  const [mudandoClube, setMudandoClube] = useState(clube === null)
  const [nivelAberto, setNivelAberto] = useState<NivelId | null>(null)
  const salvar = useAcao()
  const aplicar = useAcao()
  if (!doMes.length) return null

  const setLinha = (id: string, l: Partial<Linha>) => setLinhas((t) => ({ ...t, [id]: { ...(t[id] ?? { base: '', fac: 0, faz: true }), ...l } }))
  const clubeAtual = clubeDoLocal(clubeL)
  const atendDia = Number(atend.replace(',', '.')) || 0
  const atendMes = atendimentosNoMes(atendDia, dias)
  const vivos: ItemPlano[] = doMes.map((i) => {
    const l = linhas[i.id] ?? { base: '', fac: 0, faz: i.ativo }
    return {
      ...i,
      ativo: l.faz,
      base_mes: l.base.trim() === '' ? null : Math.max(0, Math.round(Number(l.base)) || 0),
      facilidade: l.fac,
      incluso_clube: Boolean(i.catalogo_id && clubeL.inclusos.includes(i.catalogo_id)),
    }
  })
  const ctx: Contexto = { clube: clubeAtual, pctAssinantes: clubeAtual?.ativo ? pct : null, agenda }
  const sit = situacaoAtual(vivos, atendMes, ctx)
  const indicado = planoIndicado(sit)
  const nivelIndicado = nivelPorId(indicado)!
  const baseLegada = config.base_extras_mes !== null && config.base_extras_mes !== undefined ? Number(config.base_extras_mes) : null
  const comHorario = vivos.filter((i) => i.ativo && naturezaDe(i) === 'servico' && !i.rapido)
  const passos: Passo[] = ['hoje', 'faz', ...(comHorario.length ? (['agenda'] as Passo[]) : []), 'plano']
  const k = Math.min(passo, passos.length - 1)
  const atual = passos[k]
  const servicosCat = catalogo.filter((c) => c.natureza === 'servico').map((c) => ({ id: c.id, nome: c.nome }))
  const nomesInclusos = catalogo.filter((c) => clubeL.inclusos.includes(c.id)).map((c) => c.nome)
  const temVendavel = vivos.some((i) => i.ativo && (i.rapido || naturezaDe(i) === 'produto'))

  const pendencia =
    atual === 'hoje'
      ? clubeL.tem === null
        ? 'Responda se a barbearia tem clube de assinatura.'
        : atendMes <= 0
          ? 'Quantos atendimentos ele faz por dia?'
          : clubeL.tem && pct === null
            ? 'Quantos dos atendimentos são de assinantes?'
            : null
      : atual === 'faz'
        ? temVendavel
          ? null
          : 'Ele precisa fazer pelo menos um extra feito na hora ou vender um produto.'
        : atual === 'agenda' && agenda === null
          ? 'Escolha como está a agenda dele.'
          : null

  const avancar = () => {
    const ir = () => {
      if (passos[k + 1] === 'plano') setNivelAberto(indicado)
      setPasso(k + 1)
    }
    if (atual === 'hoje' && mudandoClube) {
      salvar.rodar(
        () => salvarClubeLocal(clubeL),
        () => {
          setMudandoClube(false)
          ir()
        },
      )
    } else ir()
  }

  if (!aberto) {
    const n = nivelPorId(config.nivel)
    const ag = AGENDAS.find((a) => a.id === config.agenda)
    return (
      <section className="tf-cartao space-y-3 p-4">
        <div>
          <h2 className="text-lg font-extrabold">🎯 Reunião com {primeiro}</h2>
          <p className="text-sm text-tf-suave">
            {n ? `${n.emoji} Plano ${n.rotulo}` : 'Plano personalizado'}
            {config.clientes_mes ? ` · ${config.clientes_mes} atendimentos no mês` : ''}
            {ag ? ` · agenda: ${ag.rotulo.toLowerCase()}` : ''}
          </p>
        </div>
        <button type="button" className="tf-botao2 w-full" onClick={() => setAberto(true)}>
          Refazer a reunião
        </button>
      </section>
    )
  }

  const sims =
    atual === 'plano'
      ? NIVEIS.map((n) => simularNivel(vivos, atendMes, n.id, dias, sit.conhecido ? sit.bolso : baseLegada, { ...ctx, baseFaturamento: sit.conhecido ? sit.faturamento : null }))
      : []

  return (
    <section className="tf-cartao space-y-4 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold">🎯 Reunião com {primeiro}</h2>
          <p className="text-sm text-tf-suave">
            Passo {k + 1} de {passos.length} · {TITULOS[atual]}
          </p>
        </div>
        {feita && (
          <button type="button" className="shrink-0 text-sm font-bold text-tf-suave" onClick={() => setAberto(false)}>
            Fechar
          </button>
        )}
      </div>
      <div className="flex gap-1.5" aria-hidden>
        {passos.map((p, i) => (
          <span key={p} className={`h-1.5 flex-1 rounded-full ${i <= k ? 'bg-tf-marca' : 'bg-tf-borda'}`} />
        ))}
      </div>

      {atual === 'hoje' && (
        <>
          <div className="rounded-2xl border border-tf-borda p-3">
            {mudandoClube ? (
              <>
                <EditorClube valor={clubeL} aoMudar={setClubeL} servicos={servicosCat} />
                <p className="mt-3 text-xs text-tf-suave">Vale para todos os barbeiros. Dá para mudar depois aqui ou no Catálogo.</p>
              </>
            ) : (
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm">💳 {resumoClube(clubeAtual, nomesInclusos)}</p>
                <button type="button" className="shrink-0 text-sm font-bold text-tf-marca-texto underline" onClick={() => setMudandoClube(true)}>
                  Mudar
                </button>
              </div>
            )}
          </div>
          <div>
            <label className="tf-rotulo" htmlFor="rt-atend">
              Atendimentos por dia (avulsos + assinantes)
            </label>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <input id="rt-atend" type="number" min={1} max={100} step="0.5" inputMode="decimal" className="tf-campo max-w-[120px]" value={atend} onChange={(e) => setAtend(e.target.value)} placeholder="Ex.: 12" />
              {atendMes > 0 && (
                <span className="text-sm text-tf-suave">
                  × {dias} dias = <b className="text-tf-texto">{atendMes} no mês</b>
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-tf-suave">Dias de trabalho: {config.dias_semana.length ? resumoDias(config.dias_semana) : 'todos os dias'} (muda no Lembrete, mais abaixo).</p>
          </div>
          {clubeL.tem && (
            <div>
              <span className="tf-rotulo">Quantos desses atendimentos são de assinantes?</span>
              <div className="flex flex-wrap gap-2">
                {PARTES_ASSINANTES.map((p) => (
                  <button
                    key={p.pct}
                    type="button"
                    aria-pressed={pct === p.pct}
                    onClick={() => setPct(p.pct)}
                    className={`min-h-[40px] rounded-full border px-3 py-1.5 text-sm font-bold ${pct === p.pct ? 'border-tf-marca bg-tf-marca text-white' : 'border-tf-borda text-tf-suave'}`}
                  >
                    {p.rotulo}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <span className="tf-rotulo">Quanto ele vendeu no mês passado</span>
            <ul className="divide-y divide-tf-borda rounded-xl border border-tf-borda">
              {doMes.map((i) => (
                <li key={i.id} className="flex items-center gap-3 px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">{i.titulo}</span>
                    <span className="block text-xs text-tf-suave">{tipoDoItem(i)}</span>
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    inputMode="numeric"
                    aria-label={`Vendas de ${i.titulo} no mês passado`}
                    placeholder="não sei"
                    className="h-10 w-24 shrink-0 rounded-lg border border-tf-borda bg-tf-card px-2 text-center font-bold placeholder:text-xs placeholder:font-medium placeholder:text-tf-suave"
                    value={linhas[i.id]?.base ?? ''}
                    onChange={(e) => setLinha(i.id, { base: e.target.value })}
                  />
                </li>
              ))}
            </ul>
            <p className="mt-1 text-xs text-tf-suave">Deixe em branco o que ele não lembrar.</p>
          </div>
          <ResumoHoje sit={sit} atendMes={atendMes} />
        </>
      )}

      {atual === 'faz' && (
        <>
          <p className="text-sm text-tf-suave">
            Desmarque o que {primeiro} não faz. Onde ele tem facilidade, a meta fica maior; onde tem dificuldade, menor. O total do plano não muda.
          </p>
          <ul className="divide-y divide-tf-borda rounded-xl border border-tf-borda">
            {doMes.map((i) => {
              const l = linhas[i.id]
              if (!l) return null
              return (
                <li key={i.id} className="space-y-2 px-3 py-3">
                  <label className="flex items-center gap-3">
                    <input type="checkbox" className="h-5 w-5 shrink-0 accent-tf-marca" checked={l.faz} onChange={(e) => setLinha(i.id, { faz: e.target.checked })} />
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm font-bold ${l.faz ? '' : 'text-tf-suave line-through'}`}>{i.titulo}</span>
                      <span className="block text-xs text-tf-suave">{l.faz ? tipoDoItem(i) : 'Não faz: sai do plano dele'}</span>
                    </span>
                  </label>
                  {l.faz && (
                    <div className="grid grid-cols-3 gap-1.5 sm:pl-8" role="group" aria-label={`Facilidade em ${i.titulo}`}>
                      {FACILIDADES.map((f) => (
                        <button
                          key={f.v}
                          type="button"
                          aria-pressed={l.fac === f.v}
                          onClick={() => setLinha(i.id, { fac: f.v })}
                          className={`min-h-[36px] whitespace-nowrap rounded-lg border px-1 text-xs font-bold ${l.fac === f.v ? 'border-tf-marca bg-tf-marca-clara text-tf-texto' : 'border-tf-borda text-tf-suave'}`}
                        >
                          {f.rotulo}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}

      {atual === 'agenda' && (
        <>
          <p className="text-sm text-tf-suave">
            Sobra horário na agenda de {primeiro}? Isso define as metas do que precisa de horário: {comHorario.map((i) => i.titulo).join(', ')}.
          </p>
          <div className="space-y-2">
            {AGENDAS.map((a) => (
              <button
                key={a.id}
                type="button"
                aria-pressed={agenda === a.id}
                onClick={() => setAgenda(a.id)}
                className={`w-full rounded-2xl border p-3 text-left ${agenda === a.id ? 'border-tf-marca bg-tf-marca-clara' : 'border-tf-borda'}`}
              >
                <span className="block font-extrabold">
                  {EMOJI_AGENDA[a.id]} {a.rotulo}
                </span>
                <span className="block text-sm text-tf-suave">
                  {a.sub}. {EFEITO_AGENDA[a.id]}
                </span>
              </button>
            ))}
          </div>
        </>
      )}

      {atual === 'plano' && (
        <>
          <ResumoHoje sit={sit} atendMes={atendMes} />
          <p className="text-sm">
            Indicado para {primeiro}:{' '}
            <b>
              {nivelIndicado.emoji} {nivelIndicado.rotulo}
            </b>
            {sit.conhecido ? (sit.nivel?.id === 'intenso' ? ', ele já está no plano mais alto.' : ', o próximo degrau acima do que ele já faz.') : ', para começar.'}
          </p>
          <ul className="space-y-2">
            {sims.map((s) => {
              const ind = s.nivel.id === indicado
              const escolhido = config.nivel === s.nivel.id
              const ab = nivelAberto === s.nivel.id
              return (
                <li key={s.nivel.id} className={`rounded-2xl border-2 p-3 ${ind ? 'border-[#0E7A3B] bg-[#0E7A3B]/10' : 'border-tf-borda'}`}>
                  <button type="button" className="flex w-full items-start gap-3 text-left" onClick={() => setNivelAberto(ab ? null : s.nivel.id)} aria-expanded={ab}>
                    <span className="text-2xl" aria-hidden>
                      {s.nivel.emoji}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-extrabold">
                        {s.nivel.rotulo}
                        {ind && <span className="ml-2 rounded-full bg-[#0E7A3B] px-2 py-0.5 align-middle text-[11px] font-bold text-white">indicado</span>}
                        {escolhido && <span className="ml-2 rounded-full border border-tf-borda px-2 py-0.5 align-middle text-[11px] font-bold text-tf-suave">atual</span>}
                      </span>
                      <span className="block text-sm text-tf-suave">
                        1 extra na hora a cada {Math.round(1 / s.nivel.taxa)} atendimentos · {s.rapidas} no mês (≈ {(Math.round(s.porDia * 10) / 10).toLocaleString('pt-BR')} por dia)
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-lg font-black text-[#0E7A3B]">≈ {real(s.valor)}</span>
                      <span className="block text-xs font-bold text-tf-suave">{s.aMais !== null ? `${maisMenos(s.aMais)} para ele` : 'para ele'}</span>
                    </span>
                  </button>
                  <p className="mt-2 flex items-baseline justify-between gap-2 border-t border-dashed border-tf-borda pt-2 text-sm">
                    <span className="text-tf-suave">💈 Barbearia fatura</span>
                    <span className="text-right">
                      <b>≈ {real(s.faturamento)}</b>
                      {s.faturamentoAMais !== null && <span className="ml-1 text-xs font-bold text-tf-suave">({maisMenos(s.faturamentoAMais)})</span>}
                    </span>
                  </p>
                  {ab && (
                    <div className="mt-3 border-t border-tf-borda pt-3">
                      <ul className="space-y-1 text-sm">
                        {s.itens.map((l) => (
                          <li key={l.id} className="flex justify-between gap-2">
                            <span>
                              <b>{l.meta}</b> {l.titulo}
                            </span>
                            <span className="shrink-0 text-tf-suave">≈ {real(l.valor)}</span>
                          </li>
                        ))}
                      </ul>
                      <Erro texto={aplicar.erro} />
                      <button
                        type="button"
                        className="tf-botao mt-3 w-full"
                        disabled={aplicar.pendente}
                        onClick={() =>
                          aplicar.rodar(
                            () =>
                              aplicarRoteiro(colaboradorId, {
                                nivel: s.nivel.id,
                                atend_dia: atendDia,
                                pct_assinantes: ctx.pctAssinantes ?? null,
                                agenda: comHorario.length ? agenda : null,
                                itens: vivos.map((i) => ({ id: i.id, base_mes: i.base_mes ?? null, facilidade: facilidadeDe(i), faz: i.ativo })),
                              }),
                            () => {
                              setAberto(false)
                              setPasso(0)
                              aoAplicar()
                            },
                          )
                        }
                      >
                        {aplicar.pendente ? 'Aplicando…' : `Escolher o plano ${s.nivel.emoji} ${s.nivel.rotulo} para ${primeiro}`}
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          <p className="text-xs text-tf-suave">
            Valores aproximados por mês: {atendMes} atendimentos em {dias} dias de trabalho
            {clubeAtual?.ativo && clubeAtual.descontoPct > 0 ? `, com o desconto de ${clubeAtual.descontoPct.toLocaleString('pt-BR')}% dos assinantes` : ''}. Toque num plano para ver as metas por serviço.
          </p>
        </>
      )}

      <Erro texto={salvar.erro} />
      <div className={`grid gap-2 ${atual === 'plano' ? 'grid-cols-1' : 'grid-cols-2'}`}>
        <button type="button" className="tf-botao2" disabled={k === 0 || salvar.pendente || aplicar.pendente} onClick={() => setPasso(k - 1)}>
          ← Voltar
        </button>
        {atual !== 'plano' && (
          <button type="button" className="tf-botao" disabled={pendencia !== null || salvar.pendente} onClick={avancar}>
            {salvar.pendente ? 'Salvando…' : 'Próximo →'}
          </button>
        )}
      </div>
      {pendencia && atual !== 'plano' && <p className="-mt-2 text-center text-xs text-tf-suave">{pendencia}</p>}
    </section>
  )
}
