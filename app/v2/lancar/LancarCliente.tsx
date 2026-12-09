'use client'

import { useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { definirAcumuladoMes } from '@/app/dashboard/lancamento-diario/actions'
import { lerReais, reais } from '@/lib/bm2/formato'
import Avatar from '@/components/bm2/Avatar'
import Icone from '@/components/bm2/Icone'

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

const NUM = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
const paraCampo = (v: number) => (v > 0 ? NUM.format(v) : '')
const lerInteiro = (t: string) => {
  const n = parseInt((t ?? '').replace(/\D/g, ''), 10)
  return Number.isFinite(n) ? n : 0
}

/**
 * Lançamento do 2.0: o dono copia do sistema dele o TOTAL do mês de cada um.
 * Grava pela mesma ação do lançamento do 1.0 (definirAcumuladoMes), com a
 * mesma proteção contra zerar quem já tinha valor e a mesma foto do dia.
 * O BarberMeta não calcula comissão: ele só guarda o que o dono digitou.
 */
export default function LancarCliente({
  mes, ano, fechado, temMeta, exibeFat, exibeCom, base, barbeiros, faturamentoCasa, atendimentosCasa,
}: {
  mes: number
  ano: number
  fechado: boolean
  temMeta: boolean
  exibeFat: boolean
  exibeCom: boolean
  base: 'faturamento' | 'comissao'
  barbeiros: BarbeiroLancar[]
  faturamentoCasa: number
  atendimentosCasa: number
}) {
  const router = useRouter()
  const [salvando, iniciar] = useTransition()
  const [campos, setCampos] = useState<Record<string, Campos>>(() =>
    Object.fromEntries(barbeiros.map((b) => [b.id, { fat: paraCampo(b.faturamento), com: paraCampo(b.comissao), atend: b.atendimentos > 0 ? String(b.atendimentos) : '' }])),
  )
  const [fatCasa, setFatCasa] = useState(paraCampo(faturamentoCasa))
  const [fatCasaTocado, setFatCasaTocado] = useState(faturamentoCasa > 0)
  const [atendCasa, setAtendCasa] = useState(atendimentosCasa > 0 ? String(atendimentosCasa) : '')
  const [atendCasaTocado, setAtendCasaTocado] = useState(atendimentosCasa > 0)
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)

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
      const res = await definirAcumuladoMes(itens, fatNum, atendNum, mes, ano)
      if (res && 'error' in res && res.error) {
        setMsg({ ok: false, texto: res.error })
        return
      }
      const preservados = (res as { preservados?: number })?.preservados ?? 0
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
      <div className="flex gap-2" role="group" aria-label="Jeito de lançar">
        <span className="whitespace-nowrap rounded-full bg-b2-ouro px-3 py-1.5 text-[13px] font-semibold text-b2-sobre-ouro">Digitar</span>
        <span className="whitespace-nowrap rounded-full bg-b2-sup2 px-3 py-1.5 text-[13px] text-b2-fraco">Falar · em breve</span>
        <span className="whitespace-nowrap rounded-full bg-b2-sup2 px-3 py-1.5 text-[13px] text-b2-fraco">Foto · em breve</span>
      </div>

      <p className="text-[13px] leading-snug text-b2-suave">
        Copie do seu sistema o <strong className="text-b2-texto">total do mês até agora</strong> de cada um. O BarberMeta não calcula comissão: ele guarda o que você digitar.
      </p>

      {fechado && (
        <p className="flex items-center gap-2 rounded-xl bg-b2-alerta/15 px-3 py-2.5 text-[14px] text-b2-alerta-texto">
          <Icone nome="alerta" tamanho={18} />
          Este mês está fechado. Reabra no painel de sempre para editar.
        </p>
      )}

      <ul className="space-y-3">
        {barbeiros.map((b) => {
          const c = campos[b.id]
          const novo = lerReais(base === 'faturamento' ? c.fat : c.com) ?? 0
          const antes = base === 'faturamento' ? b.faturamento : b.comissao
          const d = novo - antes
          return (
            <li key={b.id} className="b2-cartao p-4">
              <div className="flex items-center gap-3">
                <Avatar nome={b.nome} foto={b.foto} tamanho={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{b.nome}</p>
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

