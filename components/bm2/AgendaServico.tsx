'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import Icone from '@/components/bm2/Icone'
import { reaisCentavos as reais, dataCurta } from '@/lib/bm2/formato'

/**
 * Conversa com a extensão "BarberMeta: Agenda Serviço" (ponte.js) pela própria
 * página: a extensão só roda no Chrome do computador do dono, com o login dele
 * no Agenda Serviço. Nenhuma senha passa pelo BarberMeta.
 *
 * Mensagens: ver extensao-agenda-servico/README.md.
 */

export type EstadoExtensao =
  | { tipo: 'verificando' }
  | { tipo: 'ausente' }
  | { tipo: 'instalada'; versao: string; temRelatorio: boolean }

const FONTE_PAGINA = 'barbermeta'
const FONTE_EXTENSAO = 'bm-extensao'

/** Pergunta à extensão se ela está aí. Sem resposta em ~2 s, não está. */
export function useExtensaoAgenda() {
  const [estado, setEstado] = useState<EstadoExtensao>({ tipo: 'verificando' })

  const perguntar = useCallback(() => {
    window.postMessage({ fonte: FONTE_PAGINA, tipo: 'agenda-ping' }, window.location.origin)
  }, [])

  useEffect(() => {
    let respondeu = false
    const ouvir = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== window.location.origin) return
      const d = e.data
      if (!d || d.fonte !== FONTE_EXTENSAO || d.tipo !== 'agenda-pong') return
      respondeu = true
      setEstado({ tipo: 'instalada', versao: String(d.versao ?? ''), temRelatorio: Boolean(d.temRelatorio) })
    }
    window.addEventListener('message', ouvir)
    perguntar()
    // Pergunta de novo: a extensão pode ter acabado de ser instalada, ou o
    // primeiro recado pode ter saído antes de a ponte começar a ouvir.
    const t1 = window.setTimeout(perguntar, 600)
    const t2 = window.setTimeout(() => { if (!respondeu) setEstado({ tipo: 'ausente' }) }, 2000)
    // Quem volta para a aba depois de instalar ou de usar o ícone vê o estado novo.
    const aoVoltar = () => { if (document.visibilityState === 'visible') perguntar() }
    document.addEventListener('visibilitychange', aoVoltar)
    return () => {
      window.removeEventListener('message', ouvir)
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      document.removeEventListener('visibilitychange', aoVoltar)
    }
  }, [perguntar])

  return estado
}

interface BarbeiroLido {
  nome: string
  faturamento?: number
  comissao?: number
  servicos?: number
  produtos?: number
  assinaturas?: number
  atendimentos?: number
}

interface Leitura {
  referencia: string
  casa: { faturamento?: number; servicos?: number; produtos?: number; assinaturas?: number } | null
  barbeiros: BarbeiroLido[]
}

type Passo =
  | { tipo: 'parado' }
  | { tipo: 'lendo' }
  | { tipo: 'conferir'; leitura: Leitura; periodo: { inicio: string; fim: string } | null }
  | { tipo: 'salvando'; leitura: Leitura; periodo: { inicio: string; fim: string } | null }
  | { tipo: 'pronto'; ok: boolean; linhas: string[] }
  | { tipo: 'erro'; texto: string; comoResolver?: boolean }

const MOTIVOS: Record<string, { texto: string; comoResolver?: boolean }> = {
  sem_relatorio: {
    texto: 'Falta um passo: abra o relatório de faturamento no Agenda Serviço e toque no ícone da extensão uma vez. Ela aprende onde fica o relatório.',
    comoResolver: true,
  },
  login: { texto: 'O Agenda Serviço pediu login. Abrimos a aba dele: entre com a sua conta e toque em Atualizar de novo.' },
  nao_achou: {
    texto: 'Abrimos o relatório, mas a tabela por barbeiro não apareceu. Confira a aba do Agenda Serviço que ficou aberta: se o relatório estiver na tela, toque no ícone da extensão.',
  },
  aba_fechada: { texto: 'A aba do Agenda Serviço foi fechada antes de terminar. Toque em Atualizar de novo.' },
  recarregar: { texto: 'A extensão foi atualizada. Recarregue esta página e toque em Atualizar de novo.' },
}

const ESPERA_MAX_MS = 60000

/**
 * Botão "Atualizar do Agenda Serviço": a extensão abre o relatório em segundo
 * plano, lê os números e devolve. O dono confere aqui e só então salva, pelo
 * mesmo caminho que a extensão sempre usou (/api/import-agenda).
 */
export function AtualizarAgenda({
  ciclo,
  aoSalvar,
}: {
  ciclo: { inicioIso: string; ateIso: string }
  /** Depois de salvar: recarregar os números da tela. */
  aoSalvar?: () => void
}) {
  const estado = useExtensaoAgenda()
  const [passo, setPasso] = useState<Passo>({ tipo: 'parado' })
  const pedidoRef = useRef<string | null>(null)
  const [escondido, setEscondido] = useState(false)

  useEffect(() => {
    try { setEscondido(window.localStorage.getItem('bm2-agenda-nao-uso') === '1') } catch { /* sem armazenamento: mostra */ }
  }, [])

  useEffect(() => {
    const ouvir = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== window.location.origin) return
      const d = e.data
      if (!d || d.fonte !== FONTE_EXTENSAO || d.tipo !== 'agenda-resultado') return
      if (!pedidoRef.current || d.id !== pedidoRef.current) return
      pedidoRef.current = null
      if (d.ok && d.dados && Array.isArray(d.dados.barbeiros)) {
        setPasso({ tipo: 'conferir', leitura: d.dados as Leitura, periodo: d.periodo ?? null })
        return
      }
      const m = MOTIVOS[String(d.motivo)]
      setPasso({ tipo: 'erro', texto: m?.texto ?? `Não deu certo (${String(d.detalhe || d.motivo || 'sem detalhe')}). Tente de novo.`, comoResolver: m?.comoResolver })
    }
    window.addEventListener('message', ouvir)
    return () => window.removeEventListener('message', ouvir)
  }, [])

  const atualizar = () => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    pedidoRef.current = id
    setPasso({ tipo: 'lendo' })
    window.postMessage({ fonte: FONTE_PAGINA, tipo: 'agenda-atualizar', id, ciclo }, window.location.origin)
    window.setTimeout(() => {
      if (pedidoRef.current !== id) return
      pedidoRef.current = null
      setPasso({ tipo: 'erro', texto: 'O Agenda Serviço demorou demais para responder. Confira a aba dele e tente de novo.' })
    }, ESPERA_MAX_MS)
  }

  const salvar = async (leitura: Leitura, periodo: { inicio: string; fim: string } | null) => {
    setPasso({ tipo: 'salvando', leitura, periodo })
    try {
      const r = await fetch('/api/import-agenda', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ referencia: leitura.referencia, barbeiros: leitura.barbeiros, casa: leitura.casa }),
      })
      const dados = await r.json().catch(() => ({}))
      if (!r.ok) {
        setPasso({ tipo: 'erro', texto: `O BarberMeta recusou: ${dados?.error ?? `erro ${r.status}`}` })
        return
      }
      const linhas: string[] = Array.isArray(dados.mensagens) && dados.mensagens.length
        ? dados.mensagens
        : [`Salvo: ${dados.atualizados ?? 0} barbeiro(s) atualizados.`]
      const nenhum = dados.resumo ? dados.resumo.importados?.length === 0 : dados.atualizados === 0
      setPasso({ tipo: 'pronto', ok: !nenhum, linhas })
      if (!nenhum) aoSalvar?.()
    } catch {
      setPasso({ tipo: 'erro', texto: 'Sem conexão com o BarberMeta. Tente de novo.' })
    }
  }

  if (estado.tipo === 'verificando') return null

  if (estado.tipo === 'ausente') {
    // Extensão só existe no computador: no celular o convite não ajuda.
    if (escondido) return null
    return (
      <div className="mx-4 hidden items-center gap-3 rounded-2xl border border-b2-borda bg-b2-sup px-4 py-3 md:flex">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-b2-sup2 text-b2-ouro-texto" aria-hidden>
          <Icone nome="atualizar" tamanho={18} />
        </span>
        <p className="min-w-0 flex-1 text-[14px] text-b2-suave">
          <strong className="text-b2-texto">Usa o Agenda Serviço?</strong> Atualize os números com um toque, sem digitar.
        </p>
        <Link href="/v2/conectar/agenda-servico" className="b2-botao-2 shrink-0">Conectar</Link>
        <button
          type="button"
          className="shrink-0 text-[13px] text-b2-fraco underline-offset-2 hover:underline"
          onClick={() => { setEscondido(true); try { window.localStorage.setItem('bm2-agenda-nao-uso', '1') } catch { /* tudo bem */ } }}
        >
          Não uso
        </button>
      </div>
    )
  }

  const ocupado = passo.tipo === 'lendo' || passo.tipo === 'salvando'

  return (
    <section className="b2-cartao mx-4 p-4" aria-live="polite">
      <div className="flex flex-wrap items-center gap-3">
        <span className="b2-metal-fundo grid h-9 w-9 shrink-0 place-items-center rounded-full text-b2-sobre-ouro" aria-hidden>
          <Icone nome="atualizar" tamanho={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Agenda Serviço</p>
          <p className="text-[13px] text-b2-suave">
            {estado.temRelatorio
              ? 'A extensão abre o relatório, lê os números e você confere antes de salvar.'
              : 'Falta um passo: use o ícone da extensão uma vez no relatório de faturamento.'}
          </p>
        </div>
        {estado.temRelatorio ? (
          <button type="button" className="b2-botao" onClick={atualizar} disabled={ocupado || fechadoParaNovo(passo)}>
            <Icone nome="atualizar" tamanho={18} />
            {passo.tipo === 'lendo' ? 'Lendo o relatório…' : 'Atualizar do Agenda Serviço'}
          </button>
        ) : (
          <Link href="/v2/conectar/agenda-servico" className="b2-botao-2">Como fazer</Link>
        )}
      </div>

      {passo.tipo === 'lendo' && (
        <p className="mt-3 text-[13px] text-b2-suave">Abrindo o relatório numa aba em segundo plano. Leva uns segundos.</p>
      )}

      {(passo.tipo === 'conferir' || passo.tipo === 'salvando') && (
        <Conferir
          leitura={passo.leitura}
          periodo={passo.periodo}
          ciclo={ciclo}
          salvando={passo.tipo === 'salvando'}
          aoSalvar={() => salvar(passo.leitura, passo.periodo)}
          aoCancelar={() => setPasso({ tipo: 'parado' })}
        />
      )}

      {passo.tipo === 'pronto' && (
        <div className={`mt-3 space-y-1.5 rounded-xl px-3 py-2.5 text-[14px] ${passo.ok ? 'bg-b2-bom/15 text-b2-bom-texto' : 'bg-b2-alerta/15 text-b2-alerta-texto'}`}>
          {passo.linhas.map((l, i) => <p key={i}>{l}</p>)}
        </div>
      )}

      {passo.tipo === 'erro' && (
        <div className="mt-3 rounded-xl bg-b2-alerta/15 px-3 py-2.5 text-[14px] text-b2-alerta-texto">
          <p>{passo.texto}</p>
          {passo.comoResolver && (
            <Link href="/v2/conectar/agenda-servico" className="mt-1 inline-block font-semibold underline underline-offset-2">Ver o passo a passo</Link>
          )}
        </div>
      )}
    </section>
  )
}

function fechadoParaNovo(p: Passo) {
  return p.tipo === 'conferir'
}

function Conferir({
  leitura, periodo, ciclo, salvando, aoSalvar, aoCancelar,
}: {
  leitura: Leitura
  periodo: { inicio: string; fim: string } | null
  ciclo: { inicioIso: string; ateIso: string }
  salvando: boolean
  aoSalvar: () => void
  aoCancelar: () => void
}) {
  const barbeiros = [...leitura.barbeiros].sort((a, z) => (z.faturamento ?? 0) - (a.faturamento ?? 0))
  const somaFat = barbeiros.reduce((s, b) => s + (b.faturamento ?? 0), 0)
  const totalCasa = leitura.casa?.faturamento ?? 0
  const periodoBate = periodo ? periodo.inicio === ciclo.inicioIso && periodo.fim >= ciclo.ateIso : null

  return (
    <div className="mt-4 space-y-3">
      {periodo ? (
        <p className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-[14px] ${periodoBate ? 'bg-b2-sup2 text-b2-suave' : 'bg-b2-alerta/15 text-b2-alerta-texto'}`}>
          <Icone nome={periodoBate ? 'calendario' : 'alerta'} tamanho={18} className="mt-0.5 shrink-0" />
          <span>
            Relatório de <strong>{dataCurta(periodo.inicio)}</strong> a <strong>{dataCurta(periodo.fim)}</strong>.
            {!periodoBate && ` O mês no BarberMeta vai de ${dataCurta(ciclo.inicioIso)} até ${dataCurta(ciclo.ateIso)}: confira antes de salvar, porque salvar troca o total do mês de cada um.`}
          </span>
        </p>
      ) : (
        <p className="flex items-start gap-2 rounded-xl bg-b2-alerta/15 px-3 py-2.5 text-[14px] text-b2-alerta-texto">
          <Icone nome="alerta" tamanho={18} className="mt-0.5 shrink-0" />
          <span>Não achei o período na tela do relatório. Confira se os números são do mês todo ({dataCurta(ciclo.inicioIso)} até {dataCurta(ciclo.ateIso)}) antes de salvar.</span>
        </p>
      )}

      <div className="overflow-hidden rounded-xl border border-b2-borda">
        <table className="w-full table-fixed text-[13px] sm:text-[14px]">
          <thead className="bg-b2-sup2 text-left text-[11px] uppercase tracking-wide text-b2-fraco sm:text-[12px]">
            <tr>
              <th className="px-2 py-2 font-semibold sm:px-3">Barbeiro</th>
              <th className="w-[6.5rem] px-2 py-2 text-right font-semibold sm:w-[9rem] sm:px-3">
                <span className="sm:hidden">Fatur.</span><span className="hidden sm:inline">Faturamento</span>
              </th>
              <th className="w-[6.5rem] px-2 py-2 text-right font-semibold sm:w-[9rem] sm:px-3">Comissão</th>
              <th className="hidden w-[5.5rem] px-3 py-2 text-right font-semibold sm:table-cell">Atend.</th>
            </tr>
          </thead>
          <tbody>
            {barbeiros.map((b) => (
              <tr key={b.nome} className="border-t border-b2-borda">
                <td className="truncate px-2 py-2 font-medium sm:px-3">{b.nome}</td>
                <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums sm:px-3">{b.faturamento ? reais(b.faturamento) : '—'}</td>
                <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums sm:px-3">{b.comissao ? reais(b.comissao) : '—'}</td>
                <td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">{b.atendimentos || '—'}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-b2-borda bg-b2-sup2">
            <tr>
              <td className="truncate px-2 py-2 font-semibold sm:px-3">{totalCasa > 0 ? 'Casa (total)' : 'Soma'}</td>
              <td className="whitespace-nowrap px-2 py-2 text-right font-semibold tabular-nums sm:px-3">{reais(totalCasa > 0 ? totalCasa : somaFat)}</td>
              <td className="px-2 py-2 sm:px-3" />
              <td className="hidden sm:table-cell" />
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="text-[12px] text-b2-fraco">
        Salvar troca o total do mês de cada barbeiro por estes números. Nomes que o BarberMeta não reconhecer aparecem para você ligar uma vez.
      </p>

      <div className="flex flex-wrap gap-2">
        <button type="button" className="b2-botao" onClick={aoSalvar} disabled={salvando}>
          <Icone nome="ok" tamanho={18} />
          {salvando ? 'Salvando…' : 'Salvar no BarberMeta'}
        </button>
        <button type="button" className="b2-botao-2" onClick={aoCancelar} disabled={salvando}>Cancelar</button>
      </div>
    </div>
  )
}
