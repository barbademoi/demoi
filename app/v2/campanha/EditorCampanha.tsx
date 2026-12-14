'use client'

import Link from 'next/link'
import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Cabecalho from '@/components/bm2/Cabecalho'
import Icone from '@/components/bm2/Icone'
import { lerReais, nomeDoMes, reais } from '@/lib/bm2/formato'
import type { ModoPontos } from '@/types/database'
import { salvarCampanhaV2 } from './acoes'

type Periodo = { mes: number; ano: number }
export interface ItemInicial { id?: string; emoji: string; nome: string; pontos: number; assinatura: boolean; feedback: boolean; lancados: number }
export interface CampanhaInicial {
  existe: boolean
  copiadaDe: Periodo | null
  ativo: boolean
  modo: ModoPontos
  minPontos: number
  minPontosRecep: number
  bonusQtd: number
  bonusValor: number
  quemLanca: 'barbeiro' | 'dono'
  observacoes: string
  servicos: ItemInicial[]
  premios: number[]
  regrasGerais: string[]
  regrasPadrao: boolean
}

type Item = ItemInicial & { chave: string }

const MODOS: { valor: ModoPontos; titulo: string; texto: string }[] = [
  { valor: 'ambos', titulo: 'Metas e pontos', texto: 'Bronze, prata e ouro do faturamento, mais o ranking de pontos.' },
  { valor: 'pontos', titulo: 'Só pontos', texto: 'Só o ranking de pontos conta neste mês.' },
  { valor: 'metas', titulo: 'Só metas', texto: 'Sem campanha de pontos neste mês.' },
]

const SUGESTOES = [
  { emoji: '💇', nome: 'Cliente novo', pontos: 50 },
  { emoji: '📲', nome: 'Marketing', pontos: 10 },
  { emoji: '🧴', nome: 'Produto vendido', pontos: 30 },
  { emoji: '💆', nome: 'Limpeza de pele', pontos: 50 },
  { emoji: '💧', nome: 'Hidratação', pontos: 20 },
]

let seq = 0
const novaChave = () => `n${++seq}`
const rotulo = (p: Periodo) => `${nomeDoMes(p.mes)}${p.ano !== new Date().getFullYear() ? ` de ${p.ano}` : ''}`
const ordinal = (i: number) => `${i + 1}º`
/** tira as posições vazias do fim da lista */
function semZerosNoFim(l: number[]) {
  const r = l.slice()
  while (r.length && !(r[r.length - 1] > 0)) r.pop()
  return r
}

export default function EditorCampanha(props: {
  periodo: Periodo
  atual: Periodo
  proximo: Periodo
  fechado: boolean
  turbo: boolean
  temRecepcao: boolean
  regrasPadrao: string[]
  inicial: CampanhaInicial
}) {
  const { periodo, inicial, fechado } = props
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [salvo, setSalvo] = useState<string | null>(null)

  const [ativo, setAtivo] = useState(inicial.ativo)
  const [modo, setModo] = useState<ModoPontos>(inicial.modo)
  const [itens, setItens] = useState<Item[]>(() => {
    const lista = inicial.servicos.map((s) => ({ ...s, chave: novaChave() }))
    if (!lista.some((s) => s.assinatura)) lista.unshift({ emoji: '⭐', nome: 'Assinatura vendida', pontos: 100, assinatura: true, feedback: false, lancados: 0, chave: novaChave() })
    return lista
  })
  const [premios, setPremios] = useState<string[]>(() => (inicial.premios.length ? inicial.premios : [600, 400, 250, 150, 100]).map((v) => String(v).replace('.', ',')))
  const [minPontos, setMinPontos] = useState(String(inicial.minPontos))
  const [minRecep, setMinRecep] = useState(String(inicial.minPontosRecep))
  const [bonusQtd, setBonusQtd] = useState(String(inicial.bonusQtd))
  const [bonusValor, setBonusValor] = useState(String(inicial.bonusValor).replace('.', ','))
  const [quemLanca, setQuemLanca] = useState(inicial.quemLanca)
  const [observacoes, setObservacoes] = useState(inicial.observacoes)
  const [regras, setRegras] = useState<string[]>(inicial.regrasGerais)
  const [regrasPadrao, setRegrasPadrao] = useState(inicial.regrasPadrao)
  const [regrasMudaram, setRegrasMudaram] = useState(false)
  const [mexeu, setMexeu] = useState(false)
  const mexer = () => { setMexeu(true); setSalvo(null) }

  const desligada = !ativo || modo === 'metas'
  const totalPremios = useMemo(() => premios.reduce((n, v) => n + (lerReais(v) ?? 0), 0), [premios])

  function mudarItem(chave: string, campo: 'emoji' | 'nome' | 'pontos', valor: string | number) {
    setItens((l) => l.map((s) => (s.chave === chave ? { ...s, [campo]: valor } : s)))
    mexer()
  }
  function somarPontos(chave: string, delta: number) {
    setItens((l) => l.map((s) => (s.chave === chave ? { ...s, pontos: Math.max(0, s.pontos + delta) } : s)))
    mexer()
  }
  function remover(chave: string) {
    const s = itens.find((x) => x.chave === chave)
    if (s && s.lancados > 0 && !window.confirm(`"${s.nome}" já tem ${s.lancados} lançado${s.lancados === 1 ? '' : 's'} neste mês. Remover apaga esses pontos de todo mundo. Remover mesmo?`)) return
    setItens((l) => l.filter((x) => x.chave !== chave))
    mexer()
  }
  function adicionar(base?: { emoji: string; nome: string; pontos: number }) {
    setItens((l) => [...l, { emoji: base?.emoji ?? '✂️', nome: base?.nome ?? '', pontos: base?.pontos ?? 10, assinatura: false, feedback: false, lancados: 0, chave: novaChave() }])
    mexer()
  }
  const nomesUsados = new Set(itens.map((s) => s.nome.trim().toLocaleLowerCase('pt-BR')))
  const sugestoesLivres = SUGESTOES.filter((s) => !nomesUsados.has(s.nome.toLocaleLowerCase('pt-BR')))

  function salvar() {
    setErro(null)
    setSalvo(null)
    iniciar(async () => {
      const res = await salvarCampanhaV2({
        mes: periodo.mes,
        ano: periodo.ano,
        ativo,
        modo,
        minPontos: Number(minPontos) || 0,
        minPontosRecep: Number(minRecep) || 0,
        bonusQtd: Number(bonusQtd) || 0,
        bonusValor: lerReais(bonusValor) ?? 0,
        quemLanca,
        observacoes,
        servicos: itens.map((s) => ({ id: s.id, emoji: s.emoji, nome: s.nome, pontos: s.pontos, assinatura: s.assinatura, feedback: s.feedback })),
        premios: semZerosNoFim(premios.map((v) => lerReais(v) ?? 0)),
        regrasGerais: regrasPadrao ? null : regras.map((r) => r.trim()).filter(Boolean),
        regrasMudaram,
      })
      if ('erro' in res) { setErro(res.erro); return }
      setSalvo(`Campanha de ${rotulo(periodo)} salva. A tela dos barbeiros já mostra as mudanças.`)
      setMexeu(false)
      setRegrasMudaram(false)
      router.refresh()
    })
  }

  return (
    <main className="b2-entra">
      <Cabecalho titulo="Campanha de pontos" subtitulo={`O que vale ponto, prêmios e regras · ${rotulo(periodo)}`} voltar="/v2/mais" />
      <div className="mx-auto max-w-[720px] space-y-4 px-4 pb-6">
        {/* Mês */}
        <nav aria-label="Mês da campanha" className="flex gap-2">
          {[props.atual, props.proximo].map((p, i) => {
            const on = p.mes === periodo.mes && p.ano === periodo.ano
            return (
              <Link key={i} href={i === 0 ? '/v2/campanha' : `/v2/campanha?mes=${p.mes}&ano=${p.ano}`} aria-current={on ? 'page' : undefined}
                className={`rounded-full px-4 py-2 text-[13px] font-semibold ring-1 ${on ? 'b2-metal-fundo text-b2-sobre-ouro ring-transparent' : 'bg-b2-sup2 text-b2-suave ring-b2-borda'}`}>
                <span className="first-letter:uppercase">{i === 0 ? `Este mês (${nomeDoMes(p.mes)})` : `Mês que vem (${nomeDoMes(p.mes)})`}</span>
              </Link>
            )
          })}
        </nav>

        {fechado && (
          <p className="flex items-start gap-2 rounded-xl bg-b2-alerta/10 px-3 py-3 text-[13px] text-b2-alerta-texto" role="status">
            <Icone nome="cadeado" tamanho={16} className="mt-0.5 shrink-0" />
            Este mês está fechado. Para mudar a campanha, reabra o mês em <Link href="/v2/pontos" className="font-semibold text-b2-ouro-texto underline">Pontos da equipe</Link>.
          </p>
        )}
        {inicial.copiadaDe && (
          <p className="flex items-start gap-2 rounded-xl bg-b2-ouro/10 px-3 py-3 text-[13px]" role="status">
            <Icone nome="copiar" tamanho={16} className="mt-0.5 shrink-0 text-b2-ouro-texto" />
            <span>A campanha de {rotulo(periodo)} ainda não foi salva. Ela começa igual à de {rotulo(inicial.copiadaDe)}: ajuste o que quiser e toque em Salvar.</span>
          </p>
        )}

        <fieldset disabled={fechado} className="space-y-4 disabled:opacity-60">
          {/* Liga/desliga e modo do mês */}
          <section className="b2-cartao p-4" aria-labelledby="t-modo">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 id="t-modo" className="text-[15px] font-bold">Campanha {ativo ? 'ligada' : 'pausada'}</h2>
                <p className="text-[13px] text-b2-suave">{ativo ? 'Os barbeiros veem os pontos e o ranking.' : 'Ninguém vê nem ganha pontos enquanto estiver pausada.'}</p>
              </div>
              <button type="button" role="switch" aria-checked={ativo} aria-label="Campanha ligada" onClick={() => { setAtivo((v) => !v); mexer() }}
                className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${ativo ? 'b2-metal-fundo' : 'bg-b2-sup3'}`}>
                <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${ativo ? 'left-7' : 'left-1'}`} />
              </button>
            </div>
            <p className="mb-2 mt-4 text-[13px] font-semibold">Neste mês vale</p>
            <div className="space-y-2" role="radiogroup" aria-label="Neste mês vale">
              {MODOS.map((m) => {
                const on = modo === m.valor
                return (
                  <button key={m.valor} type="button" role="radio" aria-checked={on} onClick={() => { setModo(m.valor); mexer() }}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left ${on ? 'border-b2-ouro bg-b2-ouro/10' : 'border-b2-borda bg-b2-sup2'}`}>
                    <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-b2-ouro' : 'border-b2-fraco'}`}>
                      {on && <span className="h-2.5 w-2.5 rounded-full bg-b2-ouro" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[14px] font-semibold">{m.titulo}</span>
                      <span className="block text-[13px] text-b2-suave">{m.texto}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </section>

          <div className={`space-y-4 ${desligada ? 'opacity-70' : ''}`}>
            {/* O que vale ponto */}
            <section className="b2-cartao p-4" aria-labelledby="t-itens">
              <h2 id="t-itens" className="text-[15px] font-bold">O que vale ponto</h2>
              <p className="mb-3 text-[13px] text-b2-suave">
                {props.turbo
                  ? 'Com o Turbo de Vendas ligado, cada extra vendido vira ponto no item com o mesmo nome. Confira a ligação em Turbo de Vendas → Pontos.'
                  : 'Cada vez que o barbeiro lança um destes, ganha os pontos ao lado.'}
              </p>
              <ul className="space-y-2.5">
                {itens.map((s) => (
                  <li key={s.chave} className="rounded-xl bg-b2-sup2 p-3 ring-1 ring-b2-borda">
                    <div className="flex items-center gap-2">
                      <input aria-label="Emoji" value={s.emoji} maxLength={8} onChange={(e) => mudarItem(s.chave, 'emoji', e.target.value)} disabled={s.feedback}
                        className="b2-campo min-h-[44px] !w-12 shrink-0 !px-0 text-center text-[18px]" />
                      <input aria-label="Nome do item" value={s.nome} maxLength={60} placeholder="Ex.: Cliente novo" onChange={(e) => mudarItem(s.chave, 'nome', e.target.value)} disabled={s.feedback}
                        className="b2-campo min-h-[44px] min-w-0 flex-1 text-[15px]" />
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="flex items-center rounded-xl bg-b2-sup ring-1 ring-b2-borda">
                        <button type="button" aria-label={`Menos 5 pontos em ${s.nome || 'item'}`} onClick={() => somarPontos(s.chave, -5)} disabled={s.feedback} className="grid h-11 w-11 place-items-center text-[20px] font-bold text-b2-suave">−</button>
                        <label className="flex items-baseline gap-1">
                          <input aria-label={`Pontos de ${s.nome || 'item'}`} inputMode="numeric" value={String(s.pontos)} disabled={s.feedback}
                            onChange={(e) => mudarItem(s.chave, 'pontos', Math.max(0, Math.min(10000, Number(e.target.value.replace(/\D/g, '')) || 0)))}
                            className="b2-num w-14 bg-transparent text-center text-[17px] font-bold outline-none" />
                          <span className="pr-1 text-[12px] text-b2-suave">pts</span>
                        </label>
                        <button type="button" aria-label={`Mais 5 pontos em ${s.nome || 'item'}`} onClick={() => somarPontos(s.chave, 5)} disabled={s.feedback} className="grid h-11 w-11 place-items-center text-[20px] font-bold text-b2-suave">+</button>
                      </div>
                      <p className="min-w-0 flex-1 text-[12px] leading-snug text-b2-fraco">
                        {s.assinatura ? 'Conta para o bônus de assinaturas' : s.feedback ? 'Vem do Feedback Premiado' : s.lancados > 0 ? `${s.lancados} lançado${s.lancados === 1 ? '' : 's'} no mês` : ''}
                      </p>
                      {!s.assinatura && !s.feedback && (
                        <button type="button" onClick={() => remover(s.chave)} aria-label={`Remover ${s.nome || 'item'}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-b2-suave hover:text-b2-alerta-texto">
                          <Icone nome="fechar" tamanho={18} />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => adicionar()} className="b2-botao-2 mt-3 w-full"><Icone nome="somar" tamanho={18} />Adicionar item</button>
              {sugestoesLivres.length > 0 && (
                <div className="mt-3">
                  <p className="mb-1.5 text-[12px] text-b2-fraco">Ideias com um toque:</p>
                  <div className="flex flex-wrap gap-2">
                    {sugestoesLivres.map((s) => (
                      <button key={s.nome} type="button" onClick={() => adicionar(s)} className="rounded-full bg-b2-sup2 px-3 py-1.5 text-[13px] font-semibold text-b2-suave ring-1 ring-b2-borda">
                        {s.emoji} {s.nome} · {s.pontos}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Prêmios por posição */}
            <section className="b2-cartao p-4" aria-labelledby="t-premios">
              <h2 id="t-premios" className="flex items-center gap-2 text-[15px] font-bold"><Icone nome="trofeu" tamanho={18} className="text-b2-ouro-texto" />Prêmio por posição</h2>
              <p className="mb-3 text-[13px] text-b2-suave">No fim do mês, quem passou do mínimo de pontos ganha pela posição no ranking.</p>
              <ul className="space-y-2">
                {premios.map((v, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <span className="w-10 shrink-0 text-[15px] font-bold">{ordinal(i)}</span>
                    <label className="relative min-w-0 flex-1">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-b2-suave">R$</span>
                      <input aria-label={`Prêmio do ${ordinal(i)} lugar`} inputMode="decimal" value={v} placeholder="0"
                        onChange={(e) => { setPremios((l) => l.map((x, j) => (j === i ? e.target.value : x))); mexer() }}
                        className="b2-campo b2-num min-h-[44px] !pl-9 text-[16px]" />
                    </label>
                    <button type="button" onClick={() => { setPremios((l) => l.filter((_, j) => j !== i)); mexer() }} aria-label={`Remover o ${ordinal(i)} lugar`} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-b2-suave">
                      <Icone nome="fechar" tamanho={18} />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <button type="button" onClick={() => { setPremios((l) => [...l, '']); mexer() }} disabled={premios.length >= 20} className="b2-botao-2"><Icone nome="somar" tamanho={18} />Adicionar posição</button>
                <p className="text-[13px] text-b2-suave">Total: <strong className="b2-num text-b2-texto">{reais(totalPremios)}</strong></p>
              </div>
            </section>

            {/* Regras do ranking */}
            <section className="b2-cartao p-4" aria-labelledby="t-regras-rank">
              <h2 id="t-regras-rank" className="text-[15px] font-bold">Mínimo, bônus e quem lança</h2>
              <div className={`mt-3 grid items-end gap-3 ${props.temRecepcao ? 'grid-cols-2' : ''}`}>
                <label className="block">
                  <span className="mb-1 block text-[13px] font-semibold">Mínimo para ganhar prêmio</span>
                  <span className="relative block">
                    <input inputMode="numeric" value={minPontos} onChange={(e) => { setMinPontos(e.target.value.replace(/\D/g, '')); mexer() }} className="b2-campo b2-num min-h-[44px] !pr-12 text-[16px]" />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-b2-suave">pts</span>
                  </span>
                </label>
                {props.temRecepcao && (
                  <label className="block">
                    <span className="mb-1 block text-[13px] font-semibold">Mínimo da recepção</span>
                    <span className="relative block">
                      <input inputMode="numeric" value={minRecep} onChange={(e) => { setMinRecep(e.target.value.replace(/\D/g, '')); mexer() }} className="b2-campo b2-num min-h-[44px] !pr-12 text-[16px]" />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-b2-suave">pts</span>
                    </span>
                  </label>
                )}
              </div>

              <div className="mt-4 rounded-xl bg-b2-sup2 p-3">
                <p className="flex items-center gap-2 text-[14px] font-semibold"><Icone nome="estrela" tamanho={16} className="text-b2-ouro-texto" />Bônus de assinaturas</p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[14px] text-b2-suave">
                  <span>A cada</span>
                  <input aria-label="Quantidade de assinaturas" inputMode="numeric" value={bonusQtd} onChange={(e) => { setBonusQtd(e.target.value.replace(/\D/g, '')); mexer() }} className="b2-campo b2-num min-h-[44px] !w-16 text-center text-[16px]" />
                  <span>assinaturas no mês, ganha</span>
                  <span className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px]">R$</span>
                    <input aria-label="Valor do bônus" inputMode="decimal" value={bonusValor} onChange={(e) => { setBonusValor(e.target.value); mexer() }} className="b2-campo b2-num min-h-[44px] !w-28 !pl-9 text-[16px]" />
                  </span>
                </div>
                <p className="mt-1.5 text-[12px] text-b2-fraco">Deixe 0 para não ter bônus.</p>
              </div>

              <p className="mb-2 mt-4 text-[13px] font-semibold">Quem lança os pontos</p>
              <div className="grid grid-cols-2 gap-2">
                {(['barbeiro', 'dono'] as const).map((v) => (
                  <button key={v} type="button" aria-pressed={quemLanca === v} onClick={() => { setQuemLanca(v); mexer() }}
                    className={`min-h-[44px] rounded-xl border px-3 text-[14px] font-semibold ${quemLanca === v ? 'border-b2-ouro bg-b2-ouro/10 text-b2-ouro-texto' : 'border-b2-borda bg-b2-sup2'}`}>
                    {v === 'barbeiro' ? 'Cada barbeiro' : 'Só eu (dono)'}
                  </button>
                ))}
              </div>
              {props.turbo && <p className="mt-2 text-[12px] text-b2-fraco">Com o Turbo ligado, as vendas viram pontos sozinhas e o barbeiro não lança à noite. Os ajustes ficam em <Link href="/v2/pontos" className="font-semibold text-b2-ouro-texto underline">Pontos da equipe</Link>.</p>}
            </section>

            {/* Regras */}
            <section className="b2-cartao p-4" aria-labelledby="t-regras">
              <h2 id="t-regras" className="text-[15px] font-bold">Regras gerais</h2>
              <p className="mb-3 text-[13px] text-b2-suave">Aparecem para os barbeiros na tela Regras. Valem para todos os meses.</p>
              <ul className="space-y-2">
                {regras.map((r, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="b2-num mt-3 w-5 shrink-0 text-[13px] text-b2-fraco">{i + 1}.</span>
                    <textarea aria-label={`Regra ${i + 1}`} value={r} rows={2} maxLength={500}
                      onChange={(e) => { setRegras((l) => l.map((x, j) => (j === i ? e.target.value : x))); setRegrasPadrao(false); setRegrasMudaram(true); mexer() }}
                      className="b2-campo min-h-[44px] flex-1 resize-y py-2.5 text-[14px]" />
                    <button type="button" onClick={() => { setRegras((l) => l.filter((_, j) => j !== i)); setRegrasPadrao(false); setRegrasMudaram(true); mexer() }} aria-label={`Remover a regra ${i + 1}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-b2-suave">
                      <Icone nome="fechar" tamanho={18} />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => { setRegras((l) => [...l, '']); setRegrasPadrao(false); setRegrasMudaram(true); mexer() }} disabled={regras.length >= 30} className="b2-botao-2"><Icone nome="somar" tamanho={18} />Adicionar regra</button>
                {!regrasPadrao && (
                  <button type="button" onClick={() => { setRegras([...props.regrasPadrao]); setRegrasPadrao(true); setRegrasMudaram(true); mexer() }} className="b2-botao-2">Voltar às regras padrão</button>
                )}
              </div>
              <label className="mt-4 block">
                <span className="mb-1 block text-[13px] font-semibold">Observações deste mês (opcional)</span>
                <textarea value={observacoes} rows={3} maxLength={2000} placeholder="Ex.: em dezembro, cliente novo vale em dobro aos sábados."
                  onChange={(e) => { setObservacoes(e.target.value); mexer() }} className="b2-campo resize-y py-2.5 text-[14px]" />
              </label>
            </section>
          </div>
        </fieldset>

        {/* Salvar */}
        {!fechado && (
          <div className="sticky bottom-[calc(84px+env(safe-area-inset-bottom,0px))] z-30 lg:bottom-4">
            <div className="b2-cartao space-y-2 p-3 shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.5)]">
              {erro && <p className="text-[13px] font-semibold text-b2-alerta-texto" role="alert">{erro}</p>}
              {salvo && <p className="flex items-center gap-1.5 text-[13px] font-semibold text-b2-bom-texto" role="status"><Icone nome="ok" tamanho={16} />{salvo}</p>}
              <button type="button" onClick={salvar} disabled={pendente || (!mexeu && inicial.existe)} className="b2-botao w-full">
                {pendente ? 'Salvando…' : `Salvar campanha de ${rotulo(periodo)}`}
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
