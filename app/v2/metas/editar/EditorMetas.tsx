'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { cicloDeData } from '@/lib/ciclo'
import { lerReais, primeiroNome, reais } from '@/lib/bm2/formato'
import Cabecalho from '@/components/bm2/Cabecalho'
import Avatar from '@/components/bm2/Avatar'
import Icone from '@/components/bm2/Icone'
import type { SugestaoMetas } from '@/components/bm2/MetaSugerida'
import { carregarMetasV2, salvarMetasV2, type MetasDoPeriodo, type DadosMetasV2 } from '../acoes'

type Modo = 'faturamento' | 'comissao' | 'ambos'
type Base = 'faturamento' | 'comissao'
type Faixas = { bronze: string; prata: string; ouro: string; premioBronze: string; premioPrata: string; premioOuro: string }
type Periodo = { mes: number; ano: number }

const VAZIA: Faixas = { bronze: '', prata: '', ouro: '', premioBronze: '', premioPrata: '', premioOuro: '' }

const MODOS: { valor: Modo; titulo: string; texto: string }[] = [
  { valor: 'faturamento', titulo: 'Faturamento', texto: 'O quanto cada barbeiro faturou. Meta e ranking contam o faturamento.' },
  { valor: 'comissao', titulo: 'Comissão', texto: 'O quanto cada barbeiro recebeu de comissão. Meta e ranking contam a comissão.' },
  { valor: 'ambos', titulo: 'Os dois', texto: 'Cada barbeiro lança faturamento e comissão. Você escolhe qual conta para a meta.' },
]

const FAIXAS = [
  { chave: 'bronze', premio: 'premioBronze', nome: 'Bronze', cor: 'bg-b2-bronze', exemplo: 'Ex.: almoço' },
  { chave: 'prata', premio: 'premioPrata', nome: 'Prata', cor: 'bg-b2-prata', exemplo: 'Ex.: pizza' },
  { chave: 'ouro', premio: 'premioOuro', nome: 'Ouro', cor: 'bg-b2-ouro-faixa', exemplo: 'Ex.: churrasco' },
] as const

function txt(v: number) {
  return v > 0 ? (Number.isInteger(v) ? String(v) : v.toFixed(2).replace('.', ',')) : ''
}
function deDados(c: DadosMetasV2['casa'] | null | undefined): Faixas {
  if (!c) return { ...VAZIA }
  return { bronze: txt(c.bronze), prata: txt(c.prata), ouro: txt(c.ouro), premioBronze: c.premioBronze, premioPrata: c.premioPrata, premioOuro: c.premioOuro }
}
function num(s: string) {
  return lerReais(s) ?? 0
}
function fora(f: Faixas) {
  const b = num(f.bronze), p = num(f.prata), o = num(f.ouro)
  return (b > 0 && p > 0 && b > p) || (p > 0 && o > 0 && p > o) || (b > 0 && o > 0 && b > o)
}
function mesmoPeriodo(a: Periodo, b: Periodo) {
  return a.mes === b.mes && a.ano === b.ano
}
function andar(p: Periodo, delta: number): Periodo {
  let m = p.mes + delta
  let a = p.ano
  if (m > 12) { m = 1; a += 1 }
  if (m < 1) { m = 12; a -= 1 }
  return { mes: m, ano: a }
}

export default function EditorMetas(props: {
  atual: Periodo
  periodoInicial: Periodo
  diaFechamento: number
  modoMeta: Modo
  baseMeta: Base
  barbeiros: { id: string; nome: string; foto: string | null }[]
  inicial: MetasDoPeriodo
  sugestoes: SugestaoMetas[]
  usarSugestao: boolean
  casaFonte: 'faturamento' | 'equipe'
}) {
  const { atual, barbeiros, diaFechamento, sugestoes } = props
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [periodo, setPeriodo] = useState<Periodo>(props.periodoInicial)
  const [dados, setDados] = useState<MetasDoPeriodo>(props.inicial)
  const [carregando, setCarregando] = useState(false)
  const [modo, setModo] = useState<Modo>(props.modoMeta)
  const [base, setBase] = useState<Base>(props.baseMeta)
  const [casa, setCasa] = useState<Faixas>(deDados(props.inicial.casa))
  const [metas, setMetas] = useState<Record<string, Faixas>>(() => montarMetas(props.inicial.barbeiros))
  const [abertos, setAbertos] = useState<Record<string, boolean>>({})
  const [premiosCasa, setPremiosCasa] = useState(!!(props.inicial.casa.premioBronze || props.inicial.casa.premioPrata || props.inicial.casa.premioOuro))
  const [todos, setTodos] = useState<Faixas>({ ...VAZIA })
  const [sujo, setSujo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [salvo, setSalvo] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  function montarMetas(lista: MetasDoPeriodo['barbeiros']): Record<string, Faixas> {
    const r: Record<string, Faixas> = {}
    for (const b of barbeiros) {
      const m = lista.find((x) => x.id === b.id)
      r[b.id] = m ? deDados(m) : { ...VAZIA }
    }
    return r
  }

  const label = (p: Periodo) => cicloDeData(new Date(p.ano, p.mes - 1, diaFechamento), diaFechamento).label
  const ehAtual = mesmoPeriodo(periodo, atual)
  const sugestao = useMemo(() => sugestoes.find((s) => mesmoPeriodo(s, periodo) && (s.casa || s.equipe.some((e) => e.s))) ?? null, [sugestoes, periodo])
  const modoMudou = modo !== props.modoMeta || (modo === 'ambos' && base !== props.baseMeta)
  const rotulo = (modo === 'ambos' ? base : modo) === 'faturamento' ? 'faturamento' : 'comissão'

  // Avisa antes de sair com metas digitadas e não salvas.
  useEffect(() => {
    if (!sujo) return
    const f = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', f)
    return () => window.removeEventListener('beforeunload', f)
  }, [sujo])

  // Veio da "Sugestão para o mês que vem": já preenche (sem salvar).
  useEffect(() => {
    if (props.usarSugestao && sugestao && !props.inicial.existe) aplicarSugestao()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function mexer() {
    setSujo(true)
    setSalvo(null)
    setErro(null)
  }

  function irPara(delta: number) {
    const novo = andar(periodo, delta)
    if (novo.ano < atual.ano || (novo.ano === atual.ano && novo.mes < atual.mes)) return
    if (sujo && !window.confirm('Trocar de mês sem salvar? O que você digitou aqui some.')) return
    setCarregando(true)
    setErro(null)
    setSalvo(null)
    setAviso(null)
    iniciar(async () => {
      const r = await carregarMetasV2(novo.mes, novo.ano)
      setCarregando(false)
      if ('error' in r) { setErro(r.error); return }
      setPeriodo(novo)
      setDados(r)
      setCasa(deDados(r.casa))
      setMetas(montarMetas(r.barbeiros))
      setPremiosCasa(!!(r.casa.premioBronze || r.casa.premioPrata || r.casa.premioOuro))
      setSujo(false)
    })
  }

  function copiarAnterior() {
    if (!dados.anterior) return
    setCasa(deDados(dados.anterior.casa))
    setMetas(montarMetas(dados.anterior.barbeiros))
    setPremiosCasa(!!(dados.anterior.casa.premioBronze || dados.anterior.casa.premioPrata || dados.anterior.casa.premioOuro))
    setAviso(`Copiei as metas de ${label(dados.anterior)}. Confira e toque em Salvar.`)
    mexer()
  }

  function aplicarSugestao() {
    if (!sugestao) return
    if (sugestao.casa) setCasa((c) => ({ ...c, bronze: txt(sugestao.casa!.bronze), prata: txt(sugestao.casa!.prata), ouro: txt(sugestao.casa!.ouro) }))
    setMetas((m) => {
      const r = { ...m }
      for (const e of sugestao.equipe) {
        if (!e.s || !r[e.id]) continue
        r[e.id] = { ...r[e.id], bronze: txt(e.s.bronze), prata: txt(e.s.prata), ouro: txt(e.s.ouro) }
      }
      return r
    })
    setAviso('Preenchi com a sugestão (média dos últimos meses; prata +10%, ouro +20%). Ajuste o que quiser e salve.')
    mexer()
  }

  function aplicarTodos() {
    if (!num(todos.bronze) && !num(todos.prata) && !num(todos.ouro)) return
    setMetas((m) => {
      const r = { ...m }
      for (const id of Object.keys(r)) r[id] = { ...r[id], bronze: todos.bronze, prata: todos.prata, ouro: todos.ouro }
      return r
    })
    setAviso(`Coloquei a mesma meta para os ${barbeiros.length} barbeiros.`)
    mexer()
  }

  function salvar() {
    setErro(null)
    setSalvo(null)
    if (fora(casa) || barbeiros.some((b) => fora(metas[b.id]))) {
      setErro('Alguma faixa está fora de ordem: o bronze tem que ser o menor e o ouro o maior. Confira os campos marcados.')
      return
    }
    const d: DadosMetasV2 = {
      mes: periodo.mes,
      ano: periodo.ano,
      modoMeta: modo,
      baseMeta: base,
      casa: { bronze: num(casa.bronze), prata: num(casa.prata), ouro: num(casa.ouro), premioBronze: casa.premioBronze, premioPrata: casa.premioPrata, premioOuro: casa.premioOuro },
      barbeiros: barbeiros.map((b) => {
        const f = metas[b.id] ?? VAZIA
        return { id: b.id, bronze: num(f.bronze), prata: num(f.prata), ouro: num(f.ouro), premioBronze: f.premioBronze, premioPrata: f.premioPrata, premioOuro: f.premioOuro }
      }),
    }
    iniciar(async () => {
      const r = await salvarMetasV2(d)
      if ('error' in r) { setErro(r.error); return }
      setSujo(false)
      setDados((x) => ({ ...x, existe: true }))
      setSalvo(`Metas de ${label(periodo)} salvas.`)
      router.refresh()
    })
  }

  const semNada = !num(casa.bronze) && !num(casa.prata) && !num(casa.ouro) && barbeiros.every((b) => !num(metas[b.id]?.ouro ?? '') && !num(metas[b.id]?.bronze ?? ''))

  return (
    <main className="b2-entra b2-leitura">
      <Cabecalho titulo="Cadastrar metas" subtitulo="Faixas da casa e de cada barbeiro" voltar="/v2/metas" />
      <div className="space-y-4 px-4">
        {/* ── Mês ── */}
        <section className="b2-cartao flex items-center gap-2 p-2" aria-label="Mês das metas">
          <button type="button" onClick={() => irPara(-1)} disabled={ehAtual || pendente} aria-label="Mês anterior" className="grid h-11 w-11 place-items-center rounded-xl text-b2-suave disabled:opacity-30">
            <Icone nome="voltar" />
          </button>
          <div className="min-w-0 flex-1 text-center">
            <p className="b2-titulo truncate text-[18px] font-bold capitalize">{label(periodo)}</p>
            <p className="text-[12px] text-b2-suave">
              {carregando ? 'Carregando…' : ehAtual ? 'mês atual' : mesmoPeriodo(periodo, andar(atual, 1)) ? 'próximo mês' : 'mais à frente'}
              {!carregando && !dados.existe && <span className="font-semibold text-b2-alerta-texto"> · ainda sem metas</span>}
            </p>
          </div>
          <button type="button" onClick={() => irPara(1)} disabled={pendente} aria-label="Próximo mês" className="grid h-11 w-11 place-items-center rounded-xl text-b2-suave disabled:opacity-30">
            <Icone nome="seta" />
          </button>
        </section>

        {/* ── Atalhos para não digitar tudo ── */}
        {(dados.anterior || sugestao) && (
          <section className="b2-cartao p-4" aria-labelledby="t-atalhos">
            <h2 id="t-atalhos" className="text-[15px] font-bold">{dados.existe ? 'Atalhos' : 'Comece rápido'}</h2>
            <p className="mb-3 text-[13px] text-b2-suave">Preenche os campos abaixo. Nada é salvo até você tocar em Salvar.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {dados.anterior && (
                <button type="button" onClick={copiarAnterior} className="b2-botao-2 justify-start text-left">
                  <Icone nome="copiar" tamanho={18} className="shrink-0 text-b2-ouro-texto" />
                  <span className="min-w-0">Copiar de <span className="capitalize">{label(dados.anterior)}</span></span>
                </button>
              )}
              {sugestao && (
                <button type="button" onClick={aplicarSugestao} className="b2-botao-2 justify-start text-left">
                  <Icone nome="brilho" tamanho={18} className="shrink-0 text-b2-ouro-texto" />
                  Usar a meta sugerida
                </button>
              )}
            </div>
          </section>
        )}
        {aviso && (
          <p className="flex items-start gap-2 rounded-xl bg-b2-ouro/10 px-3 py-3 text-[13px]" role="status">
            <Icone nome="ok" tamanho={16} className="mt-0.5 shrink-0 text-b2-ouro-texto" />{aviso}
          </p>
        )}

        {/* ── Base da meta ── */}
        <section className="b2-cartao p-4" aria-labelledby="t-base">
          <h2 id="t-base" className="text-[15px] font-bold">A meta conta o quê?</h2>
          <p className="mb-3 text-[13px] text-b2-suave">Vale para a barbearia toda. O BarberMeta só soma o que é lançado; ele não calcula comissão.</p>
          <div className="space-y-2" role="radiogroup" aria-label="A meta conta o quê?">
            {MODOS.map((m) => {
              const on = modo === m.valor
              return (
                <button
                  key={m.valor}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => { setModo(m.valor); mexer() }}
                  className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left ${on ? 'border-b2-ouro bg-b2-ouro/10' : 'border-b2-borda bg-b2-sup2'}`}
                >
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
          {modo === 'ambos' && (
            <div className="mt-3 rounded-xl bg-b2-sup2 p-3">
              <p className="mb-2 text-[13px] font-semibold">A meta e o ranking contam pelo</p>
              <div className="grid grid-cols-2 gap-2">
                {(['faturamento', 'comissao'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={base === v}
                    onClick={() => { setBase(v); mexer() }}
                    className={`min-h-[44px] rounded-xl border px-3 text-[14px] font-semibold ${base === v ? 'border-b2-ouro bg-b2-ouro/10 text-b2-ouro-texto' : 'border-b2-borda bg-b2-sup'}`}
                  >
                    {v === 'faturamento' ? 'Faturamento' : 'Comissão'}
                  </button>
                ))}
              </div>
            </div>
          )}
          {modoMudou && (
            <p className="mt-3 flex items-start gap-2 rounded-xl bg-b2-alerta/10 px-3 py-2.5 text-[13px] text-b2-alerta-texto">
              <Icone nome="alerta" tamanho={16} className="mt-0.5 shrink-0" />
              Isso muda como a meta e o ranking contam daqui para frente. Os lançamentos antigos não mudam.
            </p>
          )}
        </section>

        {/* ── Casa ── */}
        <section className="b2-cartao p-4" aria-labelledby="t-casa-meta">
          <h2 id="t-casa-meta" className="text-[15px] font-bold">Meta da casa</h2>
          <p className="mb-3 text-[13px] text-b2-suave">
            {props.casaFonte === 'faturamento'
              ? 'Comparada com o faturamento da barbearia que você lança no Lançar.'
              : 'Comparada com o faturamento da barbearia lançado no Lançar. Enquanto ele não é lançado, vale a soma da equipe.'}
          </p>
          <TresFaixas f={casa} onChange={(f) => { setCasa(f); mexer() }} id="casa" />
          {fora(casa) && <AvisoOrdem />}
          <button type="button" onClick={() => setPremiosCasa((v) => !v)} aria-expanded={premiosCasa} className="mt-3 inline-flex min-h-[40px] items-center gap-2 text-[13px] font-semibold text-b2-ouro-texto">
            <Icone nome="presente" tamanho={16} />
            {premiosCasa ? 'Esconder prêmios da equipe' : 'Prêmios da equipe (opcional)'}
          </button>
          {premiosCasa && <TresPremios f={casa} onChange={(f) => { setCasa(f); mexer() }} id="casa" />}
        </section>

        {/* ── Cada barbeiro ── */}
        <section className="b2-cartao p-4" aria-labelledby="t-cada">
          <h2 id="t-cada" className="text-[15px] font-bold">Meta de cada barbeiro</h2>
          <p className="mb-3 text-[13px] text-b2-suave">Por {rotulo}. Deixe em branco quem não vai ter meta neste mês.</p>

          {barbeiros.length > 1 && (
            <div className="mb-4 rounded-xl bg-b2-sup2 p-3">
              <p className="mb-2 text-[13px] font-semibold">Mesma meta para todos</p>
              <TresFaixas f={todos} onChange={setTodos} id="todos" compacto />
              <button type="button" onClick={aplicarTodos} className="b2-botao-2 mt-2 w-full sm:w-auto">Aplicar a todos</button>
            </div>
          )}

          {barbeiros.length === 0 ? (
            <p className="rounded-xl bg-b2-sup2 px-3 py-3 text-[13px] text-b2-suave">
              Nenhum barbeiro cadastrado. <Link href="/v2/ajustes?aba=equipe" className="font-semibold text-b2-ouro-texto">Cadastre a equipe</Link> e volte aqui.
            </p>
          ) : (
            <ul className="divide-y divide-b2-borda">
              {barbeiros.map((b) => {
                const f = metas[b.id] ?? VAZIA
                const temPremio = !!(f.premioBronze || f.premioPrata || f.premioOuro)
                const aberto = abertos[b.id] ?? temPremio
                return (
                  <li key={b.id} className="py-3">
                    <div className="mb-2 flex items-center gap-2.5">
                      <Avatar nome={b.nome} foto={b.foto} tamanho={30} />
                      <p className="min-w-0 flex-1 truncate text-[14px] font-semibold">{b.nome}</p>
                      <button type="button" onClick={() => setAbertos((a) => ({ ...a, [b.id]: !aberto }))} aria-expanded={aberto} className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-[12px] font-semibold text-b2-ouro-texto">
                        <Icone nome="presente" tamanho={14} />{aberto ? 'Fechar' : temPremio ? 'Prêmios ✓' : 'Prêmios'}
                      </button>
                    </div>
                    <TresFaixas f={f} onChange={(n) => { setMetas((m) => ({ ...m, [b.id]: n })); mexer() }} id={b.id} rotuloPessoa={primeiroNome(b.nome)} />
                    {fora(f) && <AvisoOrdem />}
                    {aberto && <TresPremios f={f} onChange={(n) => { setMetas((m) => ({ ...m, [b.id]: n })); mexer() }} id={b.id} dinheiro />}
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {/* ── Salvar (fica à mão no fim da tela) ── */}
        <div className="sticky bottom-[calc(84px+env(safe-area-inset-bottom,0px))] z-30 lg:bottom-4">
          <div className="b2-cartao space-y-2 p-3 shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.5)]">
            {erro && <p className="text-[13px] font-semibold text-b2-alerta-texto" role="alert">{erro}</p>}
            {salvo && (
              <p className="flex items-center justify-between gap-2 text-[13px] font-semibold text-b2-bom-texto" role="status">
                <span className="flex items-center gap-1.5"><Icone nome="ok" tamanho={16} />{salvo}</span>
                <Link href="/v2/metas" className="text-b2-ouro-texto">Ver metas</Link>
              </p>
            )}
            <button type="button" onClick={salvar} disabled={pendente || carregando || (semNada && !dados.existe)} className="b2-botao w-full">
              {pendente && !carregando ? 'Salvando…' : `Salvar metas de ${label(periodo)}`}
            </button>
          </div>
        </div>
      </div>
    </main>
  )
}

function AvisoOrdem() {
  return (
    <p className="mt-2 flex items-center gap-1.5 text-[12px] font-semibold text-b2-alerta-texto">
      <Icone nome="alerta" tamanho={14} />O bronze tem que ser menor que a prata, e a prata menor que o ouro.
    </p>
  )
}

function TresFaixas({ f, onChange, id, compacto, rotuloPessoa }: { f: Faixas; onChange: (f: Faixas) => void; id: string; compacto?: boolean; rotuloPessoa?: string }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {FAIXAS.map((x) => {
        const v = f[x.chave]
        const n = lerReais(v)
        return (
          <label key={x.chave} className="block min-w-0">
            <span className="mb-1 flex items-center gap-1.5 text-[12px] font-semibold text-b2-suave">
              <span className={`h-2 w-2 shrink-0 rounded-full ${x.cor}`} aria-hidden />{x.nome}
            </span>
            <span className="relative block">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-b2-fraco">R$</span>
              <input
                id={`${id}-${x.chave}`}
                inputMode="decimal"
                autoComplete="off"
                value={v}
                onChange={(e) => onChange({ ...f, [x.chave]: e.target.value })}
                placeholder="0"
                aria-label={`${x.nome}${rotuloPessoa ? ` de ${rotuloPessoa}` : ''} em reais`}
                className={`b2-campo b2-num !pl-9 ${compacto ? 'min-h-[44px] text-[15px]' : 'text-[16px]'}`}
              />
            </span>
            {!compacto && v && n != null && n >= 1000 && <span className="mt-0.5 block truncate text-[11px] text-b2-fraco">{reais(n)}</span>}
          </label>
        )
      })}
    </div>
  )
}

function TresPremios({ f, onChange, id, dinheiro }: { f: Faixas; onChange: (f: Faixas) => void; id: string; dinheiro?: boolean }) {
  return (
    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
      {FAIXAS.map((x) => (
        <label key={x.premio} className="block">
          <span className="mb-1 block text-[12px] font-semibold text-b2-suave">Prêmio {x.nome}</span>
          <input
            id={`${id}-${x.premio}`}
            value={f[x.premio]}
            maxLength={80}
            onChange={(e) => onChange({ ...f, [x.premio]: e.target.value })}
            placeholder={dinheiro ? (x.chave === 'bronze' ? 'Ex.: R$ 200' : x.chave === 'prata' ? 'Ex.: R$ 350' : 'Ex.: R$ 500') : x.exemplo}
            className="b2-campo min-h-[44px] text-[15px]"
          />
        </label>
      ))}
    </div>
  )
}
