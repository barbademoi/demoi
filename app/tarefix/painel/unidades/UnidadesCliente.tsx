'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Erro, Modal, Titulo, useAcao } from '@/components/tarefix/ui'
import FormCheckout from '@/components/comprar/FormCheckout'
import {
  JANELA_RENOVACAO_DIAS,
  NOME_APP,
  PRECO_UNIDADE,
  dataDaUnidade,
  limparApps,
  marcaDosApps,
  nomeDosApps,
  precoDaUnidade,
  precoParaAdicionar,
  reaisUnidade,
  ultimoDiaDaUnidade,
  urlDaUnidade,
  validarNomeUnidade,
  type AppUnidade,
} from '@/lib/tarefix/unidades'
import { adicionarUnidade, renomearUnidade } from './acoes'

export type ResumoUnidade = {
  id: string
  nome: string
  principal: boolean
  aberta: boolean
  equipe: number
  tarefas: { percentual: number | null; feitas: number; total: number; fechado: boolean } | null
  vendas: { hoje: number; hojeR: number; mes: number; mesR: number } | null
  /** os apps ligados nesta barbearia (para mostrar tarefas e extras) */
  temTarefix: boolean
  temExtrafix: boolean
  /** unidade comprada por app (null = principal ou unidade antiga, com todos os apps) */
  apps: AppUnidade[] | null
  /** até quando vale (null = não vence) */
  vence: string | null
  /** dias até vencer (negativo: já venceu) */
  dias: number | null
  /** venceu e passou a tolerância: parada até renovar */
  vencida: boolean
}

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
const ECONOMIA = PRECO_UNIDADE.app * 2 - PRECO_UNIDADE.combo

/** O painel segue o tema do celular: o checkout acompanha. */
function useEscuro() {
  const [escuro, setEscuro] = useState(false)
  useEffect(() => {
    const m = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!m) return
    setEscuro(m.matches)
    const mudou = (e: MediaQueryListEvent) => setEscuro(e.matches)
    m.addEventListener?.('change', mudou)
    return () => m.removeEventListener?.('change', mudou)
  }, [])
  return escuro
}

function corDoPercentual(p: number) {
  if (p >= 80) return 'bg-emerald-500'
  if (p >= 50) return 'bg-amber-500'
  return 'bg-red-500'
}

/** Preço da renovação de uma unidade comprada. */
const precoDe = (r: ResumoUnidade) => precoDaUnidade(r.apps?.length ? r.apps : ['tarefix'])
/** Já está na hora de renovar (ou venceu). */
const naJanela = (r: ResumoUnidade) => Boolean(r.vence) && (r.vencida || (r.dias !== null && r.dias <= JANELA_RENOVACAO_DIAS))

/** Situação da validade, curta. */
function situacao(r: ResumoUnidade): { texto: string; tom: 'ok' | 'atencao' | 'vencida' } | null {
  if (!r.vence || r.dias === null) return null
  if (r.vencida) return { texto: `Venceu em ${dataDaUnidade(r.vence)}`, tom: 'vencida' }
  if (r.dias < 0) return { texto: `Venceu em ${dataDaUnidade(r.vence)} · renove até ${dataDaUnidade(ultimoDiaDaUnidade(r.vence))}`, tom: 'vencida' }
  if (r.dias === 0) return { texto: 'Vence hoje', tom: 'atencao' }
  if (r.dias <= JANELA_RENOVACAO_DIAS) return { texto: `Vence em ${plural(r.dias, 'dia', 'dias')} (${dataDaUnidade(r.vence)})`, tom: 'atencao' }
  return { texto: `Renova em ${dataDaUnidade(r.vence)}`, tom: 'ok' }
}

const COR_TOM = { ok: 'text-tf-texto', atencao: 'text-amber-600 dark:text-amber-400', vencida: 'text-red-600 dark:text-red-400' }

function SeloApp({ app }: { app: AppUnidade }) {
  return app === 'extrafix' ? (
    <span className="rounded-full bg-[#0B0B0C] px-2 py-0.5 text-[#39FF14]">Extrafix</span>
  ) : (
    <span className="rounded-full bg-[#6E56FF] px-2 py-0.5 text-white">Tarefix</span>
  )
}

export function UnidadesCliente({
  resumos,
  abertaNome,
  abrirNova,
  appsDaConta,
  oferta = null,
  principalNome = '',
  abrirRenovar = false,
  admin = false,
}: {
  resumos: ResumoUnidade[]
  abertaNome: string
  abrirNova: boolean
  /** os apps da conta principal: a unidade nova escolhe entre eles */
  appsDaConta: AppUnidade[]
  /** conta com um app só: o app que falta + unidade com os dois (1º ano), e quanto sairia separado */
  oferta?: { app: AppUnidade; centavos: number; separado: number } | null
  /** nome da barbearia principal (onde o app da oferta é liberado) */
  principalNome?: string
  /** veio do aviso de vencimento (?renovar=1) */
  abrirRenovar?: boolean
  /** o administrador cria sem pagar */
  admin?: boolean
}) {
  const router = useRouter()
  const pagas = resumos.filter((r) => !r.principal && r.vence)
  const aRenovar = pagas.filter(naJanela)
  const temCombo = appsDaConta.includes('tarefix') && appsDaConta.includes('extrafix')

  const [nova, setNova] = useState(abrirNova)
  const [nome, setNome] = useState('')
  const [copiar, setCopiar] = useState(true)
  const [apps, setApps] = useState<AppUnidade[]>(temCombo || oferta ? ['tarefix', 'extrafix'] : appsDaConta.slice(0, 1))
  const [renomear, setRenomear] = useState<ResumoUnidade | null>(null)
  const [novoNome, setNovoNome] = useState('')
  const [renovar, setRenovar] = useState(abrirRenovar && pagas.length > 0)
  const [marcadas, setMarcadas] = useState<string[]>(() => (aRenovar.length ? aRenovar : pagas).map((r) => r.id))
  const [comApp, setComApp] = useState<{ r: ResumoUnidade; app: AppUnidade } | null>(null)
  const acao = useAcao()
  const acaoNome = useAcao()
  const escuro = useEscuro()
  const tema = escuro ? 'escuro' : 'claro'
  const abertaId = resumos.find((r) => r.aberta)?.id ?? null
  const nomeOk = validarNomeUnidade(nome).ok
  const varias = resumos.length > 1
  const comVendas = resumos.filter((r) => r.vendas)
  const soma = comVendas.reduce((s, r) => ({ hoje: s.hoje + r.vendas!.hoje, hojeR: s.hojeR + r.vendas!.hojeR, mes: s.mes + r.vendas!.mes, mesR: s.mesR + r.vendas!.mesR }), { hoje: 0, hojeR: 0, mes: 0, mesR: 0 })
  // os dois apps numa conta com um só: é a oferta (o app que falta entra também na principal)
  const naOferta = Boolean(oferta) && !temCombo && apps.length === 2
  const precoNova = naOferta && oferta ? oferta.centavos : precoDaUnidade(apps)
  const principal = principalNome || 'sua barbearia principal'
  const escolhidas = pagas.filter((r) => marcadas.includes(r.id))
  const totalRenovar = escolhidas.reduce((s, r) => s + precoDe(r), 0)
  const menorPreco = reaisUnidade(PRECO_UNIDADE.app)

  function fecharNova() {
    setNova(false)
    acao.setErro(null)
    if (abrirNova) router.replace('/tarefix/painel/unidades')
  }

  function fecharRenovar() {
    setRenovar(false)
    if (abrirRenovar) router.replace('/tarefix/painel/unidades')
  }

  /** Abre a renovação (com esta unidade marcada, ou as que estão vencendo). */
  function abrirRenovacao(r?: ResumoUnidade) {
    setMarcadas(r ? Array.from(new Set([r.id, ...aRenovar.map((x) => x.id)])) : (aRenovar.length ? aRenovar : pagas).map((x) => x.id))
    setRenovar(true)
  }

  const marcar = (id: string) => setMarcadas((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]))

  /** Só o admin: cria sem pagar (unidade antiga: todos os apps, não vence). */
  function criar() {
    let id = ''
    acao.rodar(
      async () => {
        const r = await adicionarUnidade({ nome, copiar })
        if (r.ok) id = r.id
        return r
      },
      // abre a unidade nova neste aparelho, já no cadastro da equipe
      () => window.location.assign(urlDaUnidade(id, '/tarefix/painel/colaboradores'))
    )
  }

  function salvarNome(e: React.FormEvent) {
    e.preventDefault()
    if (!renomear) return
    acaoNome.rodar(
      () => renomearUnidade({ id: renomear.id, nome: novoNome }),
      () => {
        setRenomear(null)
        router.refresh()
      }
    )
  }

  const opcoes: { apps: AppUnidade[]; titulo: string; sub: string; oferta?: boolean }[] = temCombo
    ? [
        { apps: ['tarefix', 'extrafix'], titulo: 'Tarefix + Extrafix', sub: `tarefas e vendas · economize ${reaisUnidade(ECONOMIA).replace(' ', '\u00a0')}` },
        { apps: ['tarefix'], titulo: 'Só o Tarefix', sub: 'tarefas da equipe' },
        { apps: ['extrafix'], titulo: 'Só o Extrafix', sub: 'vendas de extras' },
      ]
    : [
        ...(oferta
          ? [{ apps: ['tarefix', 'extrafix'] as AppUnidade[], titulo: 'Tarefix + Extrafix', sub: `a unidade com os dois e o ${NOME_APP[oferta.app]} também na ${principal}`, oferta: true }]
          : []),
        ...appsDaConta.map((a) => ({ apps: [a], titulo: `${oferta ? 'Só o ' : ''}${NOME_APP[a]}`, sub: a === 'tarefix' ? 'tarefas da equipe' : 'vendas de extras' })),
      ]
  const mesmos = (a: AppUnidade[], b: AppUnidade[]) => a.length === b.length && a.every((x) => b.includes(x))

  return (
    <>
      <Titulo
        acao={
          <button type="button" className="tf-botao" onClick={() => setNova(true)}>
            + Adicionar
          </button>
        }
      >
        Unidades
      </Titulo>

      {!varias ? (
        <div className="tf-cartao mb-5 p-5">
          <p className="text-lg font-extrabold">Tem mais de uma barbearia?</p>
          <p className="mt-1 text-tf-suave">
            Adicione cada unidade aqui. Cada uma tem a{' '}
            <b className="text-tf-texto">
              própria equipe, {temCombo ? 'tarefas, vendas' : appsDaConta.includes('extrafix') ? 'vendas' : 'tarefas'} e avisos
            </b>
            , tudo separado, e você troca de uma para outra pelo nome da barbearia no topo do app. Cada unidade extra custa {menorPreco} por ano
            {temCombo ? ` com um app ou ${reaisUnidade(PRECO_UNIDADE.combo)} por ano com o Tarefix e o Extrafix` : ''}
            {oferta ? `. Ou leve o ${NOME_APP[oferta.app]} junto: ${reaisUnidade(oferta.centavos)} libera ele na ${principal} e cria a unidade com os dois apps` : ''}.
          </p>
          <button type="button" className="tf-botao mt-4 w-full sm:w-auto" onClick={() => setNova(true)}>
            + Adicionar unidade
          </button>
        </div>
      ) : (
        <p className="-mt-2 mb-5 text-tf-suave">Como cada barbearia está hoje. Toque em Abrir para entrar numa delas.</p>
      )}

      {aRenovar.length > 0 && (
        <div className="tf-cartao mb-5 flex flex-col gap-3 border-amber-400 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-extrabold">
              {aRenovar.length === 1 ? `A unidade ${aRenovar[0].nome} precisa renovar` : `${aRenovar.length} unidades precisam renovar`}
            </p>
            <p className="text-sm text-tf-suave">
              {aRenovar.some((r) => r.vencida) ? 'Unidade vencida fica parada: a equipe não entra e os avisos param.' : 'Renove antes de vencer para a equipe não parar.'} Um
              pagamento só, de {reaisUnidade(aRenovar.reduce((s, r) => s + precoDe(r), 0))}, vale mais 1 ano.
            </p>
          </div>
          <button type="button" className="tf-botao shrink-0" onClick={() => abrirRenovacao()}>
            Renovar
          </button>
        </div>
      )}

      {varias && comVendas.length > 1 && (
        <div className="tf-cartao mb-5 grid grid-cols-2 divide-x divide-tf-borda">
          <div className="p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-tf-suave">Extras hoje · todas</p>
            <p className="mt-1 text-2xl font-extrabold">{soma.hoje}</p>
            <p className="text-sm text-tf-suave">{reais(soma.hojeR)}</p>
          </div>
          <div className="p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-tf-suave">Extras no mês · todas</p>
            <p className="mt-1 text-2xl font-extrabold">{soma.mes}</p>
            <p className="text-sm text-tf-suave">{reais(soma.mesR)}</p>
          </div>
        </div>
      )}

      <ul className="grid gap-4 sm:grid-cols-2">
        {resumos.map((r) => {
          const sit = situacao(r)
          const falta = r.apps ? appsDaConta.filter((a) => !r.apps!.includes(a)) : []
          return (
            <li key={r.id} className={`tf-cartao flex flex-col p-5 ${r.aberta ? 'border-tf-marca ring-1 ring-tf-marca' : ''} ${r.vencida ? 'opacity-90' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-lg font-extrabold">{r.nome}</p>
                  <p className="mt-0.5 flex flex-wrap gap-1.5 text-xs font-bold">
                    {r.principal && <span className="rounded-full bg-tf-marca-clara px-2 py-0.5 text-tf-marca-texto">Principal</span>}
                    {r.aberta && <span className="rounded-full bg-tf-marca px-2 py-0.5 text-white">Aberta agora</span>}
                    {r.vencida && <span className="rounded-full bg-red-600 px-2 py-0.5 text-white">Parada</span>}
                    {r.apps?.map((a) => <SeloApp key={a} app={a} />)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRenomear(r)
                    setNovoNome(r.nome)
                    acaoNome.setErro(null)
                  }}
                  className="shrink-0 rounded-lg px-2 py-1 text-sm font-bold text-tf-suave hover:bg-tf-marca-clara"
                >
                  Renomear
                </button>
              </div>

              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-tf-suave">Equipe</dt>
                  <dd className="font-bold">{r.equipe ? plural(r.equipe, 'pessoa', 'pessoas') : r.vencida ? '—' : 'ninguém ainda'}</dd>
                </div>
                {r.temTarefix && !r.vencida && (
                  <div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-tf-suave">Tarefas hoje</dt>
                      <dd className="font-bold">
                        {r.tarefas?.percentual != null ? `${r.tarefas.percentual}% · ${r.tarefas.feitas} de ${r.tarefas.total}` : r.equipe ? 'sem tarefas hoje' : '—'}
                      </dd>
                    </div>
                    {r.tarefas?.percentual != null && (
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-tf-marca-clara" aria-hidden>
                        <div className={`h-full rounded-full ${corDoPercentual(r.tarefas.percentual)}`} style={{ width: `${r.tarefas.percentual}%` }} />
                      </div>
                    )}
                  </div>
                )}
                {r.temExtrafix && !r.vencida && (
                  <>
                    <div className="flex justify-between gap-3">
                      <dt className="text-tf-suave">Extras hoje</dt>
                      <dd className="font-bold">{r.vendas ? `${r.vendas.hoje} · ${reais(r.vendas.hojeR)}` : 'sem plano de vendas'}</dd>
                    </div>
                    {r.vendas && (
                      <div className="flex justify-between gap-3">
                        <dt className="text-tf-suave">Extras no mês</dt>
                        <dd className="font-bold">{`${r.vendas.mes} · ${reais(r.vendas.mesR)}`}</dd>
                      </div>
                    )}
                  </>
                )}
                {sit && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-tf-suave">Validade</dt>
                    <dd className={`text-right font-bold ${COR_TOM[sit.tom]}`}>
                      {sit.texto}
                      <span className="block text-xs font-semibold text-tf-suave">{reaisUnidade(precoDe(r))}/ano</span>
                    </dd>
                  </div>
                )}
              </dl>

              <div className="mt-auto space-y-2 pt-5">
                {r.vencida ? (
                  <button type="button" className="tf-botao w-full" onClick={() => abrirRenovacao(r)}>
                    Renovar · {reaisUnidade(precoDe(r))}
                  </button>
                ) : r.aberta ? (
                  <a href="/tarefix/painel" className="tf-botao2 w-full">
                    Ir para o Hoje
                  </a>
                ) : (
                  <a href={urlDaUnidade(r.id, '/tarefix/painel')} className="tf-botao w-full">
                    Abrir {r.nome}
                  </a>
                )}
                {!r.vencida && r.vence && naJanela(r) && (
                  <button type="button" className="tf-botao2 w-full" onClick={() => abrirRenovacao(r)}>
                    Renovar · {reaisUnidade(precoDe(r))}
                  </button>
                )}
                {!r.vencida &&
                  r.apps &&
                  falta.map((a) => (
                    <button key={a} type="button" className="tf-botao2 w-full" onClick={() => setComApp({ r, app: a })}>
                      + {NOME_APP[a]} nesta unidade · {reaisUnidade(precoParaAdicionar(r.apps!, a))}
                    </button>
                  ))}
              </div>
            </li>
          )
        })}
      </ul>

      <Modal aberto={nova} aoFechar={fecharNova} titulo="Adicionar unidade">
        <div className="space-y-4">
          <div>
            <label htmlFor="u-nome" className="tf-rotulo">
              Nome da unidade
            </label>
            <input id="u-nome" className="tf-campo" autoFocus maxLength={60} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Unidade Centro" />
          </div>

          {appsDaConta.length === 0 ? (
            <p className="rounded-xl bg-tf-marca-clara px-4 py-3 text-sm text-tf-marca-texto">
              Sua conta não tem nenhum app ativo agora. Me chama no WhatsApp para resolver antes de adicionar uma unidade.
            </p>
          ) : (
            <fieldset>
              <legend className="tf-rotulo">{opcoes.length > 1 ? 'O que a unidade vai usar' : 'App da unidade'}</legend>
              <div className="space-y-2">
                {opcoes.map((o) => {
                  const sel = mesmos(o.apps, apps)
                  const combo = o.apps.length > 1 && !o.oferta
                  return (
                    <label
                      key={o.titulo}
                      className={`flex min-h-[56px] cursor-pointer items-center gap-3 rounded-xl border p-3 transition ${sel ? 'border-tf-marca bg-tf-marca-clara/60 ring-1 ring-tf-marca' : 'border-tf-borda'}`}
                    >
                      <input type="radio" name="u-apps" className="h-5 w-5 accent-tf-marca" checked={sel} onChange={() => setApps(o.apps)} />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2 font-bold">
                          {o.titulo}
                          {combo && <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-white">Combo</span>}
                          {o.oferta && <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-black">Oferta</span>}
                        </span>
                        <span className="block text-sm text-tf-suave">{o.sub}</span>
                      </span>
                      {o.oferta && oferta ? (
                        <span className="shrink-0 text-right">
                          <span className="block text-xs text-tf-suave line-through">{reaisUnidade(oferta.separado)}</span>
                          <span className="block text-lg font-extrabold">{reaisUnidade(oferta.centavos)}</span>
                          <span className="block text-xs text-tf-suave">no 1º ano</span>
                        </span>
                      ) : (
                        <span className="shrink-0 text-right">
                          <span className="block text-lg font-extrabold">{reaisUnidade(precoDaUnidade(o.apps))}</span>
                          <span className="block text-xs text-tf-suave">por ano</span>
                        </span>
                      )}
                    </label>
                  )
                })}
              </div>
            </fieldset>
          )}

          <label className="flex min-h-[48px] cursor-pointer items-start gap-3 rounded-xl border border-tf-borda p-3">
            <input type="checkbox" className="mt-1 h-5 w-5 accent-tf-marca" checked={copiar} onChange={(e) => setCopiar(e.target.checked)} />
            <span>
              <span className="block font-bold">Copiar as configurações de {abertaNome}</span>
              <span className="block text-sm text-tf-suave">
                {apps.includes('tarefix') && apps.includes('extrafix')
                  ? 'As funções (Atendimento, Limpeza…) e os serviços e produtos com preço e comissão.'
                  : apps.includes('extrafix')
                    ? 'Os serviços e produtos com preço e comissão.'
                    : 'As funções da equipe (Atendimento, Limpeza…).'}{' '}
                Dá para mudar depois.
              </span>
            </span>
          </label>

          {naOferta && oferta ? (
            <p className="text-sm text-tf-suave">
              Pagou, o <b className="text-tf-texto">{NOME_APP[oferta.app]}</b> entra na {principal} e a unidade é criada na hora, com Tarefix e Extrafix. Você economiza{' '}
              {reaisUnidade(oferta.separado - oferta.centavos).replace(' ', '\u00a0')}. A unidade vale 1 ano e depois renova por {reaisUnidade(PRECO_UNIDADE.combo)} por ano: perto do
              vencimento eu te aviso.
            </p>
          ) : (
            <p className="text-sm text-tf-suave">
              Pagou, a unidade é criada na hora, com {apps.length ? nomeDosApps(apps) : 'o app escolhido'}, e você já cadastra a equipe dela. Vale 1 ano: perto do vencimento eu te
              aviso para renovar.
            </p>
          )}
          {nomeOk && apps.length > 0 ? (
            <FormCheckout
              produto="unidade"
              tema={tema}
              soBotao
              marcaUnidade={marcaDosApps(apps)}
              botao={`Pagar ${reaisUnidade(precoNova)} e ${naOferta ? 'liberar tudo' : 'criar a unidade'}`}
              fazer={naOferta && oferta ? `liberar o ${NOME_APP[oferta.app]} e criar a unidade` : undefined}
              extras={{ tipo: 'nova', unidade: nome, copiar, copiarDe: abertaId, apps, ...(naOferta && oferta ? { oferta: oferta.app } : {}) }}
              origem="painel-unidades"
            />
          ) : (
            <button type="button" className="tf-botao w-full" disabled>
              {nomeOk ? 'Escolha o app da unidade' : `Pagar ${reaisUnidade(precoNova || PRECO_UNIDADE.app)} e ${naOferta ? 'liberar tudo' : 'criar a unidade'}`}
            </button>
          )}
          {admin && (
            <div className="border-t border-tf-borda pt-3">
              <Erro texto={acao.erro} />
              <button type="button" className="tf-botao2 w-full" disabled={acao.pendente || !nomeOk} onClick={criar}>
                {acao.pendente ? 'Criando…' : 'Criar sem pagar (admin)'}
              </button>
              <p className="mt-1 text-center text-xs text-tf-suave">Sem pagar, a unidade tem todos os apps da conta e não vence.</p>
            </div>
          )}
        </div>
      </Modal>

      <Modal aberto={renovar} aoFechar={fecharRenovar} titulo="Renovar unidades">
        <div className="space-y-4">
          <p className="text-sm text-tf-suave">Marque as unidades e pague tudo de uma vez. Cada uma ganha mais 1 ano a partir do vencimento dela.</p>
          <ul className="space-y-2">
            {pagas.map((r) => {
              const sit = situacao(r)
              const sel = marcadas.includes(r.id)
              return (
                <li key={r.id}>
                  <label className={`flex min-h-[56px] cursor-pointer items-center gap-3 rounded-xl border p-3 ${sel ? 'border-tf-marca bg-tf-marca-clara/60' : 'border-tf-borda'}`}>
                    <input type="checkbox" className="h-5 w-5 accent-tf-marca" checked={sel} onChange={() => marcar(r.id)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{r.nome}</span>
                      <span className="block text-xs text-tf-suave">
                        {nomeDosApps(r.apps ?? ['tarefix'])}
                        {sit ? <span className={`font-bold ${COR_TOM[sit.tom]}`}> · {sit.texto}</span> : null}
                      </span>
                    </span>
                    <span className="shrink-0 font-extrabold">{reaisUnidade(precoDe(r))}</span>
                  </label>
                </li>
              )
            })}
          </ul>
          <div className="flex items-center justify-between gap-3 rounded-xl bg-tf-marca-clara px-4 py-3">
            <div>
              <p className="font-extrabold text-tf-marca-texto">Total</p>
              <p className="text-sm text-tf-suave">{escolhidas.length ? `${plural(escolhidas.length, 'unidade', 'unidades')} · mais 1 ano` : 'nenhuma marcada'}</p>
            </div>
            <p className="shrink-0 text-2xl font-extrabold text-tf-marca-texto">{reaisUnidade(totalRenovar)}</p>
          </div>
          {escolhidas.length ? (
            <FormCheckout
              produto="unidade"
              tema={tema}
              soBotao
              marcaUnidade={marcaDosApps(limparApps(escolhidas.flatMap((r) => r.apps ?? ['tarefix'])))}
              botao={`Pagar ${reaisUnidade(totalRenovar)} e renovar`}
              fazer={escolhidas.length === 1 ? 'renovar a unidade' : 'renovar as unidades'}
              extras={{ tipo: 'renovar', renovar: escolhidas.map((r) => r.id) }}
              origem="painel-unidades-renovar"
            />
          ) : (
            <button type="button" className="tf-botao w-full" disabled>
              Marque uma unidade
            </button>
          )}
        </div>
      </Modal>

      <Modal aberto={Boolean(comApp)} aoFechar={() => setComApp(null)} titulo={comApp ? `${NOME_APP[comApp.app]} na unidade` : 'Adicionar app'}>
        {comApp && comApp.r.apps && (
          <div className="space-y-4">
            <p>
              A unidade <b>{comApp.r.nome}</b> passa a ter <b>{nomeDosApps([...comApp.r.apps, comApp.app])}</b>. Você paga só a diferença para o combo.
            </p>
            <div className="flex items-center justify-between gap-3 rounded-xl bg-tf-marca-clara px-4 py-3">
              <div>
                <p className="font-extrabold text-tf-marca-texto">{NOME_APP[comApp.app]} nesta unidade</p>
                <p className="text-sm text-tf-suave">{comApp.r.vence ? `até ${dataDaUnidade(comApp.r.vence)}, a mesma data da unidade` : 'uma vez'}</p>
              </div>
              <p className="shrink-0 text-2xl font-extrabold text-tf-marca-texto">{reaisUnidade(precoParaAdicionar(comApp.r.apps, comApp.app))}</p>
            </div>
            <p className="text-sm text-tf-suave">
              Na próxima renovação, a unidade fica {reaisUnidade(precoDaUnidade([...comApp.r.apps, comApp.app]))} por ano, com os dois apps.
            </p>
            <FormCheckout
              produto="unidade"
              tema={tema}
              soBotao
              marcaUnidade={marcaDosApps([...comApp.r.apps, comApp.app])}
              botao={`Pagar ${reaisUnidade(precoParaAdicionar(comApp.r.apps, comApp.app))} e liberar`}
              fazer={`liberar o ${NOME_APP[comApp.app]}`}
              extras={{ tipo: 'app', unidadeId: comApp.r.id, app: comApp.app }}
              origem="painel-unidades-app"
            />
          </div>
        )}
      </Modal>

      <Modal aberto={Boolean(renomear)} aoFechar={() => setRenomear(null)} titulo="Renomear">
        <form onSubmit={salvarNome} className="space-y-4">
          <div>
            <label htmlFor="u-renomear" className="tf-rotulo">
              Nome
            </label>
            <input id="u-renomear" className="tf-campo" autoFocus maxLength={60} value={novoNome} onChange={(e) => setNovoNome(e.target.value)} />
          </div>
          <Erro texto={acaoNome.erro} />
          <button type="submit" className="tf-botao w-full" disabled={acaoNome.pendente}>
            {acaoNome.pendente ? 'Salvando…' : 'Salvar'}
          </button>
        </form>
      </Modal>
    </>
  )
}
