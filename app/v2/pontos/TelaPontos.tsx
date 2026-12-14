'use client'

import Link from 'next/link'
import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Cabecalho from '@/components/bm2/Cabecalho'
import Icone from '@/components/bm2/Icone'
import { nomeDoMes, reais } from '@/lib/bm2/formato'
import { fecharMesV2, lancarDiaV2 } from './acoes'

export interface ItemCampanha { id: string; emoji: string; nome: string; pontos: number }
export interface Pessoa {
  id: string
  nome: string
  recepcao: boolean
  ativo: boolean
  pts: number
  porItem: Record<string, number>
  dias: { data: string; pts: number; itens: Record<string, number> }[]
}

interface Props {
  ciclo: { mes: number; ano: number; inicio: string; fim: string; ehAtual: boolean }
  hoje: string
  fechado: boolean
  campanha: { ativo: boolean; minPontos: number; minRecep: number; premios: number[] } | null
  itens: ItemCampanha[]
  nomes: Record<string, { nome: string; emoji: string; pontos: number }>
  pessoas: Pessoa[]
}

const pts = (n: number) => `${n.toLocaleString('pt-BR')} pts`
const diaCurto = (iso: string) => {
  const [, m, d] = iso.split('-')
  return `${d}/${m}`
}
const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const diaSemana = (iso: string) => DIAS_SEMANA[new Date(iso + 'T12:00:00').getDay()]

/** Mesma regra do painel de sempre: o N-ésimo qualificado de cada grupo leva o N-ésimo prêmio. */
function rankear(lista: Pessoa[], min: number, premios: number[]) {
  const ordem = lista.slice().sort((a, b) => b.pts - a.pts || a.nome.localeCompare(b.nome, 'pt-BR'))
  const validos = premios.filter((v) => v > 0)
  let q = 0
  return ordem.map((p) => {
    const qualificado = p.pts >= min && (min > 0 || p.pts > 0)
    const premio = qualificado ? validos[q] ?? 0 : 0
    if (qualificado) q++
    return { p, qualificado, premio }
  })
}

export default function TelaPontos({ ciclo, hoje, fechado, campanha, itens, nomes, pessoas }: Props) {
  const router = useRouter()
  const [aberto, setAberto] = useState<string | null>(null)
  const [editor, setEditor] = useState<{ pessoa: Pessoa; data: string } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()

  const grupos = useMemo(() => {
    const premios = campanha?.premios ?? []
    const barbeiros = rankear(pessoas.filter((p) => !p.recepcao), campanha?.minPontos ?? 0, premios)
    const recepcao = rankear(pessoas.filter((p) => p.recepcao), campanha?.minRecep ?? 0, premios)
    return { barbeiros, recepcao }
  }, [pessoas, campanha])

  const totalPts = pessoas.reduce((s, p) => s + p.pts, 0)
  const totalPremios = [...grupos.barbeiros, ...grupos.recepcao].reduce((s, r) => s + r.premio, 0)
  const qualificados = [...grupos.barbeiros, ...grupos.recepcao].filter((r) => r.qualificado).length
  const podeEditar = !fechado && !!campanha && campanha.ativo
  const ultimoDia = ciclo.fim < hoje ? ciclo.fim : hoje

  function alternarMes() {
    const fechar = !fechado
    const msg = fechar
      ? `Fechar ${nomeDoMes(ciclo.mes)}? Ninguém lança nem muda pontos deste mês depois disso. Dá para reabrir quando quiser.`
      : `Reabrir ${nomeDoMes(ciclo.mes)}? A equipe volta a poder lançar e você volta a poder corrigir os pontos.`
    if (!window.confirm(msg)) return
    setErro(null)
    iniciar(async () => {
      const r = await fecharMesV2(ciclo.mes, ciclo.ano, fechar)
      if ('erro' in r) setErro(r.erro)
      else router.refresh()
    })
  }

  return (
    <>
    <div className="b2-entra">
      <Cabecalho
        titulo="Pontos da equipe"
        subtitulo={`Ranking, prêmios e correções · ${nomeDoMes(ciclo.mes)} ${ciclo.ano}`}
        voltar="/v2/mais"
        direita={
          <button type="button" onClick={() => window.print()} className="b2-nao-imprimir grid h-10 w-10 place-items-center rounded-full bg-b2-sup2 text-b2-suave ring-1 ring-b2-borda" aria-label="Imprimir ou salvar em PDF">
            <Icone nome="baixar" className="h-5 w-5" />
          </button>
        }
      />

      <div className="space-y-4 px-4 pb-6">
        <nav aria-label="Mês" className="b2-nao-imprimir flex gap-2">
          {[{ m: '', rot: 'Este mês', on: ciclo.ehAtual }, { m: 'anterior', rot: 'Mês passado', on: !ciclo.ehAtual }].map((c) => (
            <Link key={c.rot} href={c.m ? `/v2/pontos?m=${c.m}` : '/v2/pontos'} aria-current={c.on ? 'page' : undefined}
              className={`rounded-full px-4 py-2 text-[13px] font-semibold ring-1 ${c.on ? 'b2-metal-fundo text-b2-sobre-ouro ring-transparent' : 'bg-b2-sup2 text-b2-suave ring-b2-borda'}`}>
              {c.rot}
            </Link>
          ))}
        </nav>

        <p className="text-[13px] text-b2-suave">
          De {diaCurto(ciclo.inicio)} a {diaCurto(ciclo.fim)}
          {fechado ? ' · mês fechado' : ''}
          {campanha && !campanha.ativo ? ' · campanha pausada' : ''}
        </p>

        {!campanha && (
          <div className="b2-cartao p-4">
            <p className="font-semibold text-b2-texto">Sem campanha de pontos neste mês</p>
            <p className="mt-1 text-[14px] text-b2-suave">Monte o que vale ponto, os prêmios e as regras para a equipe começar a pontuar.</p>
            <Link href="/v2/campanha" className="b2-botao mt-3 inline-flex">Montar a campanha</Link>
          </div>
        )}

        <div className="grid grid-cols-3 gap-2">
          <Numero rotulo="Pontos no mês" valor={totalPts.toLocaleString('pt-BR')} />
          <Numero rotulo="Bateram o mínimo" valor={`${qualificados} de ${pessoas.filter((p) => p.ativo).length}`} />
          <Numero rotulo="Prêmios" valor={reais(totalPremios)} />
        </div>

        {erro && <p role="alert" className="rounded-xl bg-b2-sup2 p-3 text-[14px] text-b2-alerta-texto">{erro}</p>}

        <Grupo titulo="Barbeiros" min={campanha?.minPontos ?? 0} linhas={grupos.barbeiros} itens={itens} nomes={nomes}
          aberto={aberto} setAberto={setAberto} podeEditar={podeEditar} onEditar={(p, d) => setEditor({ pessoa: p, data: d ?? ultimoDia })} />
        {grupos.recepcao.length > 0 && (
          <Grupo titulo="Recepção" min={campanha?.minRecep ?? 0} linhas={grupos.recepcao} itens={itens} nomes={nomes}
            aberto={aberto} setAberto={setAberto} podeEditar={podeEditar} onEditar={(p, d) => setEditor({ pessoa: p, data: d ?? ultimoDia })} />
        )}

        <div className="b2-nao-imprimir b2-cartao p-4">
          <div className="flex items-start gap-3">
            <Icone nome={fechado ? 'cadeado' : 'calendario'} className="mt-0.5 h-5 w-5 shrink-0 text-b2-ouro-texto" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-b2-texto">{fechado ? `${nomeDoMes(ciclo.mes)} está fechado` : `Fechar ${nomeDoMes(ciclo.mes)}`}</p>
              <p className="mt-1 text-[14px] text-b2-suave">
                {fechado
                  ? 'Os pontos e os prêmios ficaram travados. Reabra só se precisar corrigir alguma coisa.'
                  : 'Quando pagar os prêmios, feche o mês. Depois disso ninguém lança nem muda os pontos dele.'}
              </p>
              <button type="button" onClick={alternarMes} disabled={pendente} className={`${fechado ? 'b2-botao-2' : 'b2-botao'} mt-3`}>
                {pendente ? 'Salvando…' : fechado ? 'Reabrir o mês' : 'Fechar o mês'}
              </button>
            </div>
          </div>
        </div>

        <div className="b2-nao-imprimir flex flex-wrap gap-2">
          <Link href="/v2/campanha" className="b2-botao-2 inline-flex items-center gap-2"><Icone nome="ajustes" className="h-4 w-4" />Editar a campanha</Link>
        </div>
      </div>
    </div>

      {editor && (
        <EditorDia
          key={`${editor.pessoa.id}-${editor.data}`}
          pessoa={editor.pessoa}
          dataInicial={editor.data}
          min={ciclo.inicio}
          max={ultimoDia}
          itens={itens}
          nomes={nomes}
          onFechar={() => setEditor(null)}
          onSalvo={() => { setEditor(null); router.refresh() }}
        />
      )}
    </>
  )
}

function Numero({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="b2-cartao p-3">
      <p className="text-[12px] text-b2-suave">{rotulo}</p>
      <p className="b2-num mt-1 truncate text-[18px] font-bold text-b2-texto">{valor}</p>
    </div>
  )
}

function Grupo({ titulo, min, linhas, itens, nomes, aberto, setAberto, podeEditar, onEditar }: {
  titulo: string
  min: number
  linhas: { p: Pessoa; qualificado: boolean; premio: number }[]
  itens: ItemCampanha[]
  nomes: Props['nomes']
  aberto: string | null
  setAberto: (id: string | null) => void
  podeEditar: boolean
  onEditar: (p: Pessoa, data?: string) => void
}) {
  if (!linhas.length) return null
  return (
    <section className="b2-cartao overflow-hidden">
      <header className="flex items-baseline justify-between gap-2 px-4 pb-2 pt-4">
        <h2 className="b2-titulo text-[17px] text-b2-texto">{titulo}</h2>
        <span className="text-[12px] text-b2-suave">{min > 0 ? `mínimo ${pts(min)}` : 'sem mínimo'}</span>
      </header>
      <ol>
        {linhas.map(({ p, qualificado, premio }, i) => {
          const on = aberto === p.id
          const pct = min > 0 ? Math.min(100, Math.round((p.pts / min) * 100)) : p.pts > 0 ? 100 : 0
          const ordemItens = Object.entries(p.porItem).filter(([, q]) => q > 0)
            .sort((a, b) => (nomes[b[0]]?.pontos ?? 0) * b[1] - (nomes[a[0]]?.pontos ?? 0) * a[1])
          return (
            <li key={p.id} className="border-t border-b2-borda">
              <button type="button" onClick={() => setAberto(on ? null : p.id)} aria-expanded={on} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-bold ${i < 3 && p.pts > 0 ? 'b2-metal-fundo text-b2-sobre-ouro' : 'bg-b2-sup2 text-b2-suave'}`}>{i + 1}º</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-semibold text-b2-texto">{p.nome}{!p.ativo ? ' (saiu)' : ''}</span>
                    <span className="b2-num shrink-0 font-bold text-b2-texto">{p.pts.toLocaleString('pt-BR')}</span>
                  </span>
                  <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-b2-sup3">
                    <span className="b2-metal-fundo block h-full rounded-full" style={{ width: `${pct}%` }} />
                  </span>
                  <span className="mt-1 flex items-center justify-between gap-2 text-[12px]">
                    <span className={qualificado ? 'text-b2-bom-texto' : 'text-b2-suave'}>
                      {qualificado ? 'Bateu o mínimo' : min > 0 ? `Faltam ${pts(min - p.pts)}` : 'Sem pontos'}
                    </span>
                    {premio > 0 && <span className="font-semibold text-b2-ouro-texto">Prêmio {reais(premio)}</span>}
                  </span>
                </span>
              </button>
              {on && (
                <div className="space-y-3 bg-b2-sup2 px-4 py-3">
                  {ordemItens.length ? (
                    <ul className="space-y-1 text-[14px]">
                      {ordemItens.map(([id, q]) => {
                        const s = nomes[id]
                        return (
                          <li key={id} className="flex justify-between gap-2">
                            <span className="min-w-0 truncate text-b2-texto">{s?.emoji ?? '✂️'} {s?.nome ?? 'Item apagado'} <span className="text-b2-suave">× {q}</span></span>
                            <span className="b2-num shrink-0 text-b2-suave">{pts((s?.pontos ?? 0) * q)}</span>
                          </li>
                        )
                      })}
                    </ul>
                  ) : <p className="text-[14px] text-b2-suave">Nenhum ponto neste mês.</p>}

                  {p.dias.length > 0 && (
                    <details className="group">
                      <summary className="cursor-pointer text-[13px] font-semibold text-b2-ouro-texto">Ver dia a dia ({p.dias.length} {p.dias.length === 1 ? 'dia' : 'dias'})</summary>
                      <ul className="mt-2 divide-y divide-b2-borda">
                        {p.dias.map((d) => (
                          <li key={d.data} className="flex items-center gap-2 py-2 text-[14px]">
                            <span className="w-16 shrink-0 text-b2-suave">{diaSemana(d.data)} {diaCurto(d.data)}</span>
                            <span className="min-w-0 flex-1 truncate text-b2-texto">
                              {Object.entries(d.itens).filter(([, q]) => q > 0).map(([id, q]) => `${nomes[id]?.emoji ?? '✂️'}${q > 1 ? `×${q}` : ''}`).join(' ')}
                            </span>
                            <span className="b2-num shrink-0 text-b2-suave">{d.pts}</span>
                            {podeEditar && (
                              <button type="button" onClick={() => onEditar(p, d.data)} className="b2-nao-imprimir grid h-8 w-8 shrink-0 place-items-center rounded-full text-b2-suave ring-1 ring-b2-borda" aria-label={`Corrigir ${diaCurto(d.data)}`}>
                                <Icone nome="lapis" className="h-4 w-4" />
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}

                  {podeEditar && itens.length > 0 && (
                    <button type="button" onClick={() => onEditar(p)} className="b2-nao-imprimir b2-botao-2 inline-flex items-center gap-2">
                      <Icone nome="somar" className="h-4 w-4" />Lançar ou corrigir um dia
                    </button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function EditorDia({ pessoa, dataInicial, min, max, itens, nomes, onFechar, onSalvo }: {
  pessoa: Pessoa
  dataInicial: string
  min: string
  max: string
  itens: ItemCampanha[]
  nomes: Props['nomes']
  onFechar: () => void
  onSalvo: () => void
}) {
  const [data, setData] = useState(dataInicial)
  const doDia = (d: string) => pessoa.dias.find((x) => x.data === d)?.itens ?? {}
  const [qtd, setQtd] = useState<Record<string, number>>(() => doDia(dataInicial))
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()

  const deOutra = Object.entries(doDia(data)).filter(([id, q]) => q > 0 && !itens.some((i) => i.id === id))
  const total = itens.reduce((s, i) => s + (qtd[i.id] ?? 0) * i.pontos, 0)

  function trocarData(d: string) {
    setData(d)
    setQtd(doDia(d))
  }
  function mudar(id: string, n: number) {
    setQtd((q) => ({ ...q, [id]: Math.max(0, Math.min(999, n)) }))
  }
  function salvar(zerar = false) {
    if (!data || data < min || data > max) { setErro('Escolha um dia deste mês, até hoje.'); return }
    if (zerar && !window.confirm(`Apagar os pontos de ${pessoa.nome} em ${diaCurto(data)}?`)) return
    setErro(null)
    iniciar(async () => {
      const r = await lancarDiaV2(pessoa.id, data, itens.map((i) => ({ servicoId: i.id, quantidade: zerar ? 0 : qtd[i.id] ?? 0 })))
      if ('erro' in r) setErro(r.erro)
      else onSalvo()
    })
  }

  return (
    <div className="b2-nao-imprimir fixed inset-0 z-50 flex items-end justify-center bg-black/60 lg:items-center" role="dialog" aria-modal="true" aria-label={`Pontos de ${pessoa.nome}`} onClick={onFechar}>
      <div className="max-h-[88dvh] w-full max-w-[520px] overflow-y-auto rounded-t-3xl bg-b2-sup p-4 pb-[max(16px,env(safe-area-inset-bottom))] lg:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="b2-titulo text-[18px] text-b2-texto">Pontos de {pessoa.nome}</h2>
          <button type="button" onClick={onFechar} className="grid h-9 w-9 place-items-center rounded-full bg-b2-sup2 text-b2-suave" aria-label="Fechar"><Icone nome="fechar" className="h-4 w-4" /></button>
        </div>

        <label className="mt-3 block text-[13px] text-b2-suave">
          Dia
          <input type="date" value={data} min={min} max={max} onChange={(e) => trocarData(e.target.value)} className="b2-campo mt-1 w-full" />
        </label>

        <ul className="mt-3 divide-y divide-b2-borda">
          {itens.map((i) => {
            const n = qtd[i.id] ?? 0
            return (
              <li key={i.id} className="flex items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] text-b2-texto">{i.emoji} {i.nome}</span>
                  <span className="text-[12px] text-b2-suave">{pts(i.pontos)} cada</span>
                </span>
                <button type="button" onClick={() => mudar(i.id, n - 1)} disabled={n <= 0} className="grid h-9 w-9 place-items-center rounded-full bg-b2-sup2 text-[20px] font-bold text-b2-texto ring-1 ring-b2-borda disabled:opacity-40" aria-label={`Menos ${i.nome}`}>−</button>
                <span className="b2-num w-7 text-center text-[17px] font-bold text-b2-texto" aria-live="polite">{n}</span>
                <button type="button" onClick={() => mudar(i.id, n + 1)} className="grid h-9 w-9 place-items-center rounded-full bg-b2-sup2 text-[20px] font-bold text-b2-texto ring-1 ring-b2-borda" aria-label={`Mais ${i.nome}`}>+</button>
              </li>
            )
          })}
        </ul>

        {deOutra.length > 0 && (
          <p className="mt-2 text-[12px] text-b2-suave">
            Também tem neste dia, de outra campanha: {deOutra.map(([id, q]) => `${nomes[id]?.nome ?? 'item apagado'} × ${q}`).join(', ')}. Esses ficam como estão.
          </p>
        )}
        <p className="mt-2 text-[12px] text-b2-suave">Os itens de venda do Turbo seguem as vendas e o relatório do sistema. Se você mudar um deles, a próxima venda ou o próximo relatório desse dia pode acertar de novo.</p>

        {erro && <p role="alert" className="mt-3 rounded-xl bg-b2-sup2 p-3 text-[14px] text-b2-alerta-texto">{erro}</p>}

        <div className="mt-4 flex items-center gap-2">
          <button type="button" onClick={() => salvar(false)} disabled={pendente} className="b2-botao flex-1">
            {pendente ? 'Salvando…' : `Salvar · ${pts(total)}`}
          </button>
          {Object.values(doDia(data)).some((q) => q > 0) && (
            <button type="button" onClick={() => salvar(true)} disabled={pendente} className="b2-botao-2">Apagar o dia</button>
          )}
        </div>
      </div>
    </div>
  )
}
