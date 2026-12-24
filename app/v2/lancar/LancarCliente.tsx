'use client'

import { useMemo, useRef, useState, useTransition, type CSSProperties } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { lerReais, reais } from '@/lib/bm2/formato'
import Avatar from '@/components/bm2/Avatar'
import Icone, { type NomeIcone } from '@/components/bm2/Icone'
import type { LeituraLancamento } from '@/lib/bm2/ia'
import { salvarLancamentoV2 } from './acoes'
import PainelIa, { type ComoSomar } from './PainelIa'
import type { DiarioBarbeiro } from '@/lib/bm2/arquivoPartes'

export interface BarbeiroLancar {
  id: string
  nome: string
  foto: string | null
  recepcao: boolean
  faturamento: number
  comissao: number
  atendimentos: number
}

type Campos = { fat: string; com: string; atend: string }
type Modo = 'digitar' | 'falar' | 'foto'

const MODOS: { id: Modo; rotulo: string; icone: NomeIcone }[] = [
  { id: 'digitar', rotulo: 'Digitar', icone: 'teclado' },
  { id: 'falar', rotulo: 'Falar', icone: 'microfone' },
  { id: 'foto', rotulo: 'Sistema', icone: 'arquivo' },
]

const NUM = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
const paraCampo = (v: number) => (v > 0 ? NUM.format(v) : '')
const lerInteiro = (t: string) => {
  const n = parseInt((t ?? '').replace(/\D/g, ''), 10)
  return Number.isFinite(n) ? n : 0
}

/**
 * Lançamento do 2.0: o dono copia do sistema dele o TOTAL do mês de cada um,
 * ou fala / manda o print ou o arquivo do sistema e a IA preenche os campos para ele conferir.
 * Grava pela mesma ação do lançamento do 1.0 (definirAcumuladoMes, via
 * salvarLancamentoV2), com a mesma proteção contra zerar quem já tinha valor.
 * O BarberMeta não calcula comissão: ele só guarda o que o dono confirmou.
 */
export default function LancarCliente({
  mes, ano, ciclo, fechado, temMeta, exibeFat, exibeCom, base, barbeiros, faturamentoCasa, atendimentosCasa, lancouHojeTexto, iaLigada, navegador,
}: {
  mes: number
  ano: number
  /** Mês do lançamento e hoje, para as datas do arquivo do sistema. */
  ciclo: { inicioIso: string; fimIso: string; anoRef: number; hojeIso: string }
  fechado: boolean
  temMeta: boolean
  exibeFat: boolean
  exibeCom: boolean
  base: 'faturamento' | 'comissao'
  barbeiros: BarbeiroLancar[]
  faturamentoCasa: number
  atendimentosCasa: number
  lancouHojeTexto: string | null
  iaLigada: boolean
  /** Navegador do sistema na nuvem (teste, só o admin). */
  navegador?: boolean
}) {
  const router = useRouter()
  const [modo, setModo] = useState<Modo>('digitar')
  const [daIa, setDaIa] = useState<Set<string>>(new Set())
  const [festa, setFesta] = useState<string[]>([])
  const listaRef = useRef<HTMLUListElement>(null)
  const [salvando, iniciar] = useTransition()
  const [campos, setCampos] = useState<Record<string, Campos>>(() =>
    Object.fromEntries(barbeiros.map((b) => [b.id, { fat: paraCampo(b.faturamento), com: paraCampo(b.comissao), atend: b.atendimentos > 0 ? String(b.atendimentos) : '' }])),
  )
  const [fatCasa, setFatCasa] = useState(paraCampo(faturamentoCasa))
  const [fatCasaTocado, setFatCasaTocado] = useState(faturamentoCasa > 0)
  const [atendCasa, setAtendCasa] = useState(atendimentosCasa > 0 ? String(atendimentosCasa) : '')
  const [atendCasaTocado, setAtendCasaTocado] = useState(atendimentosCasa > 0)
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)
  /** Valor de cada dia que veio no arquivo do sistema: vai junto ao salvar (gráfico do mês). */
  const [diario, setDiario] = useState<DiarioBarbeiro[] | null>(null)
  /** A leitura somou no mês ("Do dia"): um relatório de alguns dias não troca a conta do mês inteiro. */
  const [doDia, setDoDia] = useState(false)

  const somas = useMemo(() => {
    let fat = 0, com = 0, atend = 0, antes = 0, agora = 0
    for (const b of barbeiros) {
      const c = campos[b.id]
      const f = lerReais(c?.fat ?? '') ?? 0
      const m = lerReais(c?.com ?? '') ?? 0
      fat += f
      com += m
      atend += lerInteiro(c?.atend ?? '')
      antes += base === 'faturamento' ? b.faturamento : b.comissao
      agora += base === 'faturamento' ? f : m
    }
    return { fat, com, atend, antes, agora }
  }, [campos, barbeiros, base])

  // Enquanto o dono não mexer, o total da casa acompanha a soma da equipe.
  const fatCasaMostrado = fatCasaTocado ? fatCasa : exibeFat ? paraCampo(somas.fat) : ''
  const atendCasaMostrado = atendCasaTocado ? atendCasa : (somas.atend > 0 ? String(somas.atend) : '')

  function mudar(id: string, campo: keyof Campos, valor: string) {
    setMsg(null)
    setCampos((c) => ({ ...c, [id]: { ...c[id], [campo]: valor } }))
  }

  /** Põe nos campos o que a IA leu. "dia" soma no que já está; "mes" troca. */
  function aplicarLeitura(l: LeituraLancamento, como: ComoSomar, curva?: DiarioBarbeiro[]) {
    // A curva do arquivo é o acumulado desde o 1º dia dele: só vale no total do mês.
    setDiario(como === 'mes' && curva && curva.length ? curva : null)
    setDoDia(como === 'dia')
    const tocados = new Set<string>()
    let somaFatLido = 0, somaAtendLido = 0
    setCampos((atual) => {
      const novo = { ...atual }
      for (const it of l.itens) {
        const c = novo[it.barbeiro_id]
        if (!c) continue
        tocados.add(it.barbeiro_id)
        const junta = (txt: string, lido: number | null, inteiro: boolean) => {
          if (lido == null) return txt
          const antes = inteiro ? lerInteiro(txt) : (lerReais(txt) ?? 0)
          const v = como === 'dia' ? antes + lido : lido
          return inteiro ? (v > 0 ? String(Math.round(v)) : '') : paraCampo(Math.round(v * 100) / 100)
        }
        if (it.faturamento != null) somaFatLido += it.faturamento
        if (it.atendimentos != null) somaAtendLido += it.atendimentos
        novo[it.barbeiro_id] = {
          fat: exibeFat ? junta(c.fat, it.faturamento, false) : c.fat,
          com: exibeCom ? junta(c.com, it.comissao, false) : c.com,
          atend: junta(c.atend, it.atendimentos, true),
        }
      }
      return novo
    })
    // Total da casa: o lido manda; sem ele, a casa segue a soma da equipe
    // (e, se o dono já tinha mexido, no "do dia" soma o que entrou agora).
    if (l.casa.faturamento != null) {
      const antes = lerReais(fatCasaMostrado) ?? 0
      setFatCasa(paraCampo(como === 'dia' ? antes + l.casa.faturamento : l.casa.faturamento))
      setFatCasaTocado(true)
    } else if (fatCasaTocado && como === 'dia' && somaFatLido > 0) {
      setFatCasa(paraCampo((lerReais(fatCasa) ?? 0) + somaFatLido))
    }
    if (l.casa.atendimentos != null) {
      const antes = lerInteiro(atendCasaMostrado)
      setAtendCasa(String(como === 'dia' ? antes + l.casa.atendimentos : l.casa.atendimentos))
      setAtendCasaTocado(true)
    } else if (atendCasaTocado && como === 'dia' && somaAtendLido > 0) {
      setAtendCasa(String(lerInteiro(atendCasa) + somaAtendLido))
    }
    setDaIa(tocados)
    setModo('digitar')
    setMsg({ ok: true, texto: `Preenchi ${tocados.size} ${tocados.size === 1 ? 'pessoa' : 'pessoas'} (marcadas com ✦). Confira os campos e toque em Salvar.` })
    requestAnimationFrame(() => listaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  function salvar() {
    setMsg(null)
    const itens = barbeiros.map((b) => {
      const c = campos[b.id]
      return {
        barbeiro_id: b.id,
        valor_faturamento: exibeFat ? (lerReais(c.fat) ?? 0) : null,
        valor_comissao: exibeCom ? (lerReais(c.com) ?? 0) : null,
        numero_atendimentos: lerInteiro(c.atend),
      }
    })
    const fatNum = lerReais(fatCasaMostrado) ?? 0
    const atendNum = lerInteiro(atendCasaMostrado)
    iniciar(async () => {
      const res = await salvarLancamentoV2(itens, fatNum, atendNum, mes, ano, diario ?? undefined, doDia)
      if ('error' in res) {
        setMsg({ ok: false, texto: res.error })
        return
      }
      const preservados = res.preservados
      setDaIa(new Set())
      setDiario(null)
      setDoDia(false)
      if (res.comemoracoes.length > 0) setFesta(res.comemoracoes)
      setMsg({
        ok: true,
        texto: preservados > 0
          ? `Salvo. ${preservados} ${preservados === 1 ? 'pessoa ficou' : 'pessoas ficaram'} com o valor de antes porque o campo veio vazio.`
          : 'Salvo! Os números já estão no Hoje e na tela de cada barbeiro.',
      })
      router.refresh()
    })
  }

  const diferenca = somas.agora - somas.antes
  const rotuloBase = base === 'faturamento' ? 'faturamento' : 'comissão'

  return (
    <div className="space-y-4 px-4">
      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-b2-sup2 p-1" role="tablist" aria-label="Jeito de lançar">
        {MODOS.map((m) => {
          const bloqueado = m.id !== 'digitar' && (!iaLigada || fechado)
          return (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={modo === m.id}
              disabled={bloqueado}
              onClick={() => { setModo(m.id); setMsg(null) }}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-[14px] font-semibold transition ${modo === m.id ? 'bg-b2-ouro text-b2-sobre-ouro' : 'text-b2-suave'} disabled:opacity-40`}
            >
              <Icone nome={m.icone} tamanho={17} />{m.rotulo}
            </button>
          )
        })}
      </div>

      {modo === 'digitar' ? (
        <p className="text-[13px] leading-snug text-b2-suave">
          Copie do seu sistema o <strong className="text-b2-texto">total do mês até agora</strong> de cada um. O BarberMeta não calcula comissão: ele guarda o que você digitar.
        </p>
      ) : (
        <PainelIa
          modo={modo}
          pessoas={barbeiros.map((b) => ({
            id: b.id,
            nome: b.nome,
            foto: b.foto,
            atual: { fat: lerReais(campos[b.id]?.fat ?? '') ?? 0, com: lerReais(campos[b.id]?.com ?? '') ?? 0, atend: lerInteiro(campos[b.id]?.atend ?? '') },
          }))}
          exibeFat={exibeFat}
          exibeCom={exibeCom}
          base={base}
          ciclo={ciclo}
          lancouHojeTexto={lancouHojeTexto}
          aoAplicar={aplicarLeitura}
          navegador={navegador}
        />
      )}
      {!iaLigada && (
        <p className="text-[12px] text-b2-fraco">Falar e Sistema (print ou arquivo) ficam disponíveis quando a leitura por IA estiver ligada.</p>
      )}

      {fechado && (
        <p className="flex items-center gap-2 rounded-xl bg-b2-alerta/15 px-3 py-2.5 text-[14px] text-b2-alerta-texto">
          <Icone nome="alerta" tamanho={18} />
          Este mês está fechado. Reabra no painel de sempre para editar.
        </p>
      )}

      <ul ref={listaRef} className="scroll-mt-4 space-y-3">
        {barbeiros.map((b) => {
          const c = campos[b.id]
          const novo = lerReais(base === 'faturamento' ? c.fat : c.com) ?? 0
          const antes = base === 'faturamento' ? b.faturamento : b.comissao
          const d = novo - antes
          return (
            <li key={b.id} className={`b2-cartao p-4 ${daIa.has(b.id) ? 'ring-1 ring-b2-ouro' : ''}`}>
              <div className="flex items-center gap-3">
                <Avatar nome={b.nome} foto={b.foto} tamanho={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {daIa.has(b.id) && <span className="mr-1 text-b2-ouro-texto" title="Preenchido pela IA">✦</span>}
                    {b.nome}
                  </p>
                  <p className="text-[12px] text-b2-suave">
                    {b.recepcao ? 'Recepção · ' : ''}
                    {antes > 0 ? `Antes: ${reais(antes)}` : 'Ainda sem lançamento no mês'}
                  </p>
                </div>
                {d !== 0 && (antes > 0 || novo > 0) && (
                  <span className={`b2-num shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold ${d > 0 ? 'bg-b2-bom/15 text-b2-bom-texto' : 'bg-b2-alerta/15 text-b2-alerta-texto'}`}>
                    {d > 0 ? `+${reais(d)}` : `−${reais(-d)}`}
                  </span>
                )}
              </div>
              <div className={`mt-3 grid gap-2 ${exibeFat && exibeCom ? 'grid-cols-[1fr_1fr_84px]' : 'grid-cols-[1fr_96px]'}`}>
                {exibeFat && (
                  <Campo rotulo="Faturamento" prefixo="R$" valor={c.fat} onChange={(v) => mudar(b.id, 'fat', v)} desativado={fechado} rotuloAcessivel={`Faturamento de ${b.nome}`} />
                )}
                {exibeCom && (
                  <Campo rotulo="Comissão" prefixo="R$" valor={c.com} onChange={(v) => mudar(b.id, 'com', v)} desativado={fechado} rotuloAcessivel={`Comissão de ${b.nome}`} />
                )}
                <Campo rotulo="Atend." valor={c.atend} onChange={(v) => mudar(b.id, 'atend', v.replace(/\D/g, ''))} inteiro desativado={fechado} rotuloAcessivel={`Atendimentos de ${b.nome}`} />
              </div>
              {d < 0 && antes > 0 && (
                <p className="mt-2 text-[12px] text-b2-alerta-texto">Ficou menor que antes. O total do mês costuma só subir: confere o número?</p>
              )}
            </li>
          )
        })}
      </ul>

      <section className="b2-cartao p-4" aria-labelledby="t-casa-l">
        <h2 id="t-casa-l" className="font-semibold">Total da barbearia</h2>
        <p className="mb-3 text-[12px] text-b2-suave">Usado no faturamento da casa e no ticket médio.</p>
        <div className="grid grid-cols-[1fr_96px] gap-2">
          <Campo
            rotulo="Faturamento"
            prefixo="R$"
            valor={fatCasaMostrado}
            onChange={(v) => { setFatCasaTocado(true); setFatCasa(v) }}
            desativado={fechado || !temMeta}
            rotuloAcessivel="Faturamento da barbearia"
          />
          <Campo
            rotulo="Atend."
            valor={atendCasaMostrado}
            onChange={(v) => { setAtendCasaTocado(true); setAtendCasa(v.replace(/\D/g, '')) }}
            inteiro
            desativado={fechado || !temMeta}
            rotuloAcessivel="Atendimentos da barbearia"
          />
        </div>
        {!temMeta ? (
          <p className="mt-2 text-[12px] text-b2-alerta-texto">Cadastre as metas do mês para guardar o total da casa. Os valores da equipe salvam normalmente.</p>
        ) : exibeFat && fatCasaTocado && Math.abs((lerReais(fatCasa) ?? 0) - somas.fat) >= 1 && somas.fat > 0 ? (
          <button type="button" className="mt-2 text-[12px] font-semibold text-b2-ouro-texto" onClick={() => { setFatCasaTocado(false); setAtendCasaTocado(false) }}>
            Usar a soma da equipe ({reais(somas.fat)})
          </button>
        ) : null}
      </section>

      {msg && (
        <div role="status" className={`flex items-start gap-2 rounded-xl px-3 py-3 text-[14px] ${msg.ok ? 'bg-b2-bom/15 text-b2-bom-texto' : 'bg-b2-alerta/15 text-b2-alerta-texto'}`}>
          <Icone nome={msg.ok ? 'ok' : 'alerta'} tamanho={18} className="mt-0.5 shrink-0" />
          <div className="flex-1">
            <p>{msg.texto}</p>
            {msg.ok && <Link href="/v2" className="mt-1 inline-block font-semibold underline underline-offset-2">Ver o Hoje</Link>}
          </div>
        </div>
      )}

      {festa.length > 0 && <Comemoracao textos={festa} aoFechar={() => setFesta([])} />}

      <div className="sticky bottom-[calc(88px+env(safe-area-inset-bottom,0px))] z-30 rounded-2xl border border-b2-borda bg-b2-sup/95 p-3 backdrop-blur">
        <div className="mb-2 flex items-baseline justify-between text-[13px]">
          <span className="text-b2-suave">Equipe ({rotuloBase})</span>
          <span>
            <span className="b2-num font-semibold">{reais(somas.agora)}</span>
            {Math.abs(diferenca) >= 1 && (
              <span className={`b2-num ml-2 ${diferenca > 0 ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}>
                {diferenca > 0 ? `+${reais(diferenca)}` : `−${reais(-diferenca)}`}
              </span>
            )}
          </span>
        </div>
        <button type="button" className="b2-botao w-full" onClick={salvar} disabled={salvando || fechado || barbeiros.length === 0}>
          {salvando ? 'Salvando…' : 'Salvar lançamento'}
        </button>
      </div>

      {barbeiros.length === 0 && (
        <p className="text-center text-[14px] text-b2-suave">Nenhum barbeiro ativo. Cadastre a equipe no painel de sempre.</p>
      )}
      <p className="pb-2 text-center text-[12px] text-b2-fraco">
        {barbeiros.length > 0 && `${barbeiros.length} na equipe · `}lançar de novo só troca pelos números novos
      </p>
    </div>
  )
}

function Campo({
  rotulo, prefixo, valor, onChange, inteiro = false, desativado = false, rotuloAcessivel,
}: {
  rotulo: string
  prefixo?: string
  valor: string
  onChange: (v: string) => void
  inteiro?: boolean
  desativado?: boolean
  rotuloAcessivel: string
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold text-b2-suave">{rotulo}</span>
      <span className="relative block">
        {prefixo && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-b2-fraco">{prefixo}</span>}
        <input
          type="text"
          inputMode={inteiro ? 'numeric' : 'decimal'}
          autoComplete="off"
          aria-label={rotuloAcessivel}
          value={valor}
          onChange={(e) => onChange(e.target.value)}
          disabled={desativado}
          placeholder="0"
          className={`b2-campo b2-num ${prefixo ? '' : 'text-center'} disabled:opacity-60`}
          // o padding do .b2-campo ganha do Tailwind; o espaço do "R$" vai aqui
          style={prefixo ? { paddingLeft: 38 } : undefined}
        />
      </span>
    </label>
  )
}


const CORES_CONFETE = ['rgb(var(--b2-ouro))', 'rgb(var(--b2-bom))', 'rgb(var(--b2-bronze))', 'rgb(var(--b2-prata))', 'rgb(var(--b2-texto))']

/** Faixa batida no lançamento: confete e a lista de quem subiu. */
function Comemoracao({ textos, aoFechar }: { textos: string[]; aoFechar: () => void }) {
  const pedacos = useMemo(
    () => Array.from({ length: 36 }, (_, i) => ({
      x: `${(i * 37) % 100}%`,
      c: CORES_CONFETE[i % CORES_CONFETE.length],
      d: `${2 + ((i * 13) % 10) / 10}s`,
      a: `${((i * 7) % 10) / 20}s`,
    })),
    [],
  )
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-6" role="dialog" aria-modal="true" aria-labelledby="t-festa" onClick={aoFechar}>
      <div className="b2-confete" aria-hidden>
        {pedacos.map((p, i) => <i key={i} style={{ '--x': p.x, '--c': p.c, '--d': p.d, '--a': p.a } as CSSProperties} />)}
      </div>
      <div className="b2-festa b2-cartao w-full max-w-sm p-6 text-center" onClick={(e) => e.stopPropagation()}>
        <span className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="trofeu" tamanho={28} /></span>
        <h2 id="t-festa" className="b2-titulo text-[22px] font-bold">Bateu meta!</h2>
        <ul className="mt-3 space-y-1.5 text-[15px]">
          {textos.map((t) => <li key={t}>{t}</li>)}
        </ul>
        <p className="mt-3 text-[12px] text-b2-suave">Quem tem o app 2.0 com avisos ligados já recebeu no celular.</p>
        <button type="button" className="b2-botao mt-4 w-full" onClick={aoFechar}>Fechar</button>
      </div>
    </div>
  )
}
