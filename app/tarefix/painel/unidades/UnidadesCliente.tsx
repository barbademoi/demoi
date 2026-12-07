'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Erro, Modal, Titulo, useAcao } from '@/components/tarefix/ui'
import FormCheckout from '@/components/comprar/FormCheckout'
import { PRODUTO } from '@/lib/compra/produtos'
import { urlDaUnidade, validarNomeUnidade } from '@/lib/tarefix/unidades'
import { adicionarUnidade, renomearUnidade } from './acoes'

export type ResumoUnidade = {
  id: string
  nome: string
  principal: boolean
  aberta: boolean
  equipe: number
  tarefas: { percentual: number | null; feitas: number; total: number; fechado: boolean } | null
  vendas: { hoje: number; hojeR: number; mes: number; mesR: number } | null
}

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

const UNIDADE = PRODUTO.unidade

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

export function UnidadesCliente({
  resumos,
  abertaNome,
  abrirNova,
  temTarefix,
  temExtrafix,
  admin = false,
}: {
  resumos: ResumoUnidade[]
  abertaNome: string
  abrirNova: boolean
  temTarefix: boolean
  temExtrafix: boolean
  /** o administrador cria sem pagar */
  admin?: boolean
}) {
  const router = useRouter()
  const [nova, setNova] = useState(abrirNova)
  const [nome, setNome] = useState('')
  const [copiar, setCopiar] = useState(true)
  const [renomear, setRenomear] = useState<ResumoUnidade | null>(null)
  const [novoNome, setNovoNome] = useState('')
  const acao = useAcao()
  const acaoNome = useAcao()
  const escuro = useEscuro()
  const abertaId = resumos.find((r) => r.aberta)?.id ?? null
  const nomeOk = validarNomeUnidade(nome).ok
  const varias = resumos.length > 1
  const comVendas = resumos.filter((r) => r.vendas)
  const soma = comVendas.reduce((s, r) => ({ hoje: s.hoje + r.vendas!.hoje, hojeR: s.hojeR + r.vendas!.hojeR, mes: s.mes + r.vendas!.mes, mesR: s.mesR + r.vendas!.mesR }), { hoje: 0, hojeR: 0, mes: 0, mesR: 0 })

  function fecharNova() {
    setNova(false)
    acao.setErro(null)
    if (abrirNova) router.replace('/tarefix/painel/unidades')
  }

  /** Só o admin: cria sem pagar. */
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
            Adicione cada unidade aqui. Cada uma tem a <b className="text-tf-texto">própria equipe, tarefas, vendas e avisos</b>, tudo separado, e você
            troca de uma para outra pelo nome da barbearia no topo do app. Cada unidade extra custa {UNIDADE.rotulo}, pagamento único.
          </p>
          <button type="button" className="tf-botao mt-4 w-full sm:w-auto" onClick={() => setNova(true)}>
            + Adicionar unidade
          </button>
        </div>
      ) : (
        <p className="-mt-2 mb-5 text-tf-suave">Como cada barbearia está hoje. Toque em Abrir para entrar numa delas.</p>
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
        {resumos.map((r) => (
          <li key={r.id} className={`tf-cartao flex flex-col p-5 ${r.aberta ? 'border-tf-marca ring-1 ring-tf-marca' : ''}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-lg font-extrabold">{r.nome}</p>
                <p className="mt-0.5 flex flex-wrap gap-1.5 text-xs font-bold">
                  {r.principal && <span className="rounded-full bg-tf-marca-clara px-2 py-0.5 text-tf-marca-texto">Principal</span>}
                  {r.aberta && <span className="rounded-full bg-tf-marca px-2 py-0.5 text-white">Aberta agora</span>}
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
                <dd className="font-bold">{r.equipe ? plural(r.equipe, 'pessoa', 'pessoas') : 'ninguém ainda'}</dd>
              </div>
              {temTarefix && (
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
              {temExtrafix && (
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
            </dl>

            <div className="mt-auto pt-5">
              {r.aberta ? (
                <a href="/tarefix/painel" className="tf-botao2 w-full">
                  Ir para o Hoje
                </a>
              ) : (
                <a href={urlDaUnidade(r.id, '/tarefix/painel')} className="tf-botao w-full">
                  Abrir {r.nome}
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>

      <Modal aberto={nova} aoFechar={fecharNova} titulo="Adicionar unidade">
        <div className="space-y-4">
          <div>
            <label htmlFor="u-nome" className="tf-rotulo">
              Nome da unidade
            </label>
            <input id="u-nome" className="tf-campo" autoFocus maxLength={60} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Unidade Centro" />
          </div>
          <label className="flex min-h-[48px] cursor-pointer items-start gap-3 rounded-xl border border-tf-borda p-3">
            <input type="checkbox" className="mt-1 h-5 w-5 accent-tf-marca" checked={copiar} onChange={(e) => setCopiar(e.target.checked)} />
            <span>
              <span className="block font-bold">Copiar as funções e o catálogo de {abertaNome}</span>
              <span className="block text-sm text-tf-suave">Atendimento, Limpeza… e os serviços e produtos com preço e comissão. Dá para mudar depois.</span>
            </span>
          </label>
          <div className="flex items-center justify-between gap-3 rounded-xl bg-tf-marca-clara px-4 py-3">
            <div>
              <p className="font-extrabold text-tf-marca-texto">Unidade extra</p>
              <p className="text-sm text-tf-suave">{UNIDADE.resumo}</p>
            </div>
            <p className="shrink-0 text-2xl font-extrabold text-tf-marca-texto">{UNIDADE.rotulo}</p>
          </div>
          <p className="text-sm text-tf-suave">
            Ela tem os mesmos apps da sua conta. Pagou, a unidade é criada na hora e você já cadastra a equipe dela: tarefas, vendas e avisos ficam separados.
          </p>
          {nomeOk ? (
            <FormCheckout
              produto="unidade"
              tema={escuro ? 'escuro' : 'claro'}
              soBotao
              botao={`Pagar ${UNIDADE.rotulo} e criar a unidade`}
              extras={{ unidade: nome, copiar, copiarDe: abertaId }}
              origem="painel-unidades"
            />
          ) : (
            <button type="button" className="tf-botao w-full" disabled>
              {`Pagar ${UNIDADE.rotulo} e criar a unidade`}
            </button>
          )}
          {admin && (
            <div className="border-t border-tf-borda pt-3">
              <Erro texto={acao.erro} />
              <button type="button" className="tf-botao2 w-full" disabled={acao.pendente || !nomeOk} onClick={criar}>
                {acao.pendente ? 'Criando…' : 'Criar sem pagar (admin)'}
              </button>
            </div>
          )}
        </div>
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
