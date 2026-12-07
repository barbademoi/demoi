'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import FormCheckout from '@/components/comprar/FormCheckout'
import AvisoVincularUnidade from '@/components/comprar/AvisoVincularUnidade'
import { LIMITE_UNIDADES_BM, reaisBM, textoDaValidadeBM, validarNomeUnidade, type UnidadeBM } from '@/lib/unidadesBM/regras'
import { entrarNaUnidade } from './actions'

type Props = {
  unidades: UnidadeBM[]
  /** acabou de comprar: destaca a unidade nova */
  nova: string | null
  /** veio do painel porque a unidade aberta venceu */
  vencida: boolean
  origem: string
  preco: number
}

export default function UnidadesCliente({ unidades, nova, vencida, origem, preco }: Props) {
  const router = useRouter()
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [renovando, setRenovando] = useState<string | null>(null)
  const [nome, setNome] = useState('')
  const [, start] = useTransition()
  const aberta = unidades.find((u) => u.aberta) ?? null
  const varias = unidades.length > 1
  const nomeOk = validarNomeUnidade(nome)
  const noLimite = unidades.length >= LIMITE_UNIDADES_BM

  function entrar(u: UnidadeBM) {
    setErro(null)
    setOcupado(u.id)
    start(async () => {
      const r = await entrarNaUnidade(u.id)
      if (!r.ok) {
        setOcupado(null)
        setErro(r.erro)
        return
      }
      router.push(r.para)
      router.refresh()
    })
  }

  return (
    <main className="bm-theme min-h-screen px-4 pb-16 pt-6 sm:px-6">
      <div className="mx-auto w-full max-w-2xl">
        <a href="/dashboard" className="inline-flex min-h-11 items-center text-sm font-semibold text-text-muted hover:text-text">
          ← Voltar ao painel
        </a>

        <header className="mt-2">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Unidades</p>
          <h1 className="mt-2 font-serif text-3xl text-text sm:text-4xl">{varias ? 'Suas barbearias' : 'Tem outra barbearia?'}</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-text-muted">
            {varias
              ? 'Todas no mesmo login. Cada uma tem os barbeiros, as metas, os lançamentos e os relatórios dela. Toque para trocar.'
              : `Coloque a outra unidade aqui mesmo, no seu login, por ${reaisBM(preco)} por ano. Barbeiros, metas e relatórios ficam separados, e você troca de uma para outra sem sair da conta.`}
          </p>
        </header>

        {vencida && (
          <div className="mt-5 rounded-2xl border border-amber-400/40 bg-amber-400/[0.08] p-4">
            <p className="font-sans text-sm font-semibold text-text">A unidade {aberta?.nome ?? 'aberta'} venceu.</p>
            <p className="mt-1 text-sm leading-relaxed text-text-muted">Nada foi apagado. Renove por {reaisBM(preco)} para voltar a usar, ou entre em outra unidade.</p>
          </div>
        )}

        {erro && (
          <p role="alert" className="mt-5 rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-200">
            {erro}
          </p>
        )}

        <ul className="mt-6 space-y-3">
          {unidades.map((u) => {
            const destaque = u.id === nova
            return (
              <li
                key={u.id}
                className={`card p-4 sm:p-5 ${destaque ? 'ring-2 ring-primary' : ''} ${u.aberta ? 'border-primary/50' : ''}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-sans text-lg font-semibold text-text">{u.nome}</p>
                      {u.aberta && <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-bold text-primary">Aberta agora</span>}
                      {destaque && !u.aberta && <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-xs font-bold text-emerald-300">Nova</span>}
                      {u.vencida && <span className="rounded-full bg-red-400/15 px-2 py-0.5 text-xs font-bold text-red-300">Vencida</span>}
                    </div>
                    <p className={`mt-1 text-sm ${u.vencida || (u.dias !== null && u.dias <= 7) ? 'text-amber-300' : 'text-text-muted'}`}>{textoDaValidadeBM(u)}</p>
                    {u.configurar && !u.vencida && <p className="mt-1 text-sm text-text-muted">Falta cadastrar a barbearia e os barbeiros.</p>}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  {u.aberta && !u.vencida ? (
                    u.configurar ? (
                      <button type="button" onClick={() => entrar(u)} disabled={ocupado !== null} className="btn-primary min-h-11">
                        {ocupado === u.id ? 'Abrindo…' : 'Continuar a configuração'}
                      </button>
                    ) : (
                      <a href="/dashboard" className="btn-primary inline-flex min-h-11 items-center">Abrir o painel</a>
                    )
                  ) : !u.vencida ? (
                    <button type="button" onClick={() => entrar(u)} disabled={ocupado !== null} className="btn-primary min-h-11">
                      {ocupado === u.id ? 'Entrando…' : u.configurar ? 'Entrar e configurar' : 'Entrar nesta unidade'}
                    </button>
                  ) : null}
                  {(u.renovar || u.vencida) && renovando !== u.id && (
                    <button type="button" onClick={() => setRenovando(u.id)} className={`${u.vencida ? 'btn-primary' : 'btn-ghost'} min-h-11`}>
                      Renovar por 1 ano · {reaisBM(preco)}
                    </button>
                  )}
                </div>

                {renovando === u.id && (
                  <div className="mt-4 rounded-xl border border-border bg-surface-2 p-4">
                    <p className="text-sm leading-relaxed text-text-muted">
                      Mais 1 ano para <b className="text-text">{u.nome}</b>, contado a partir do vencimento. Pix ou cartão, libera na hora.
                    </p>
                    <FormCheckout
                      produto="unidade-bm"
                      tema="escuro"
                      soBotao
                      extras={{ tipo: 'renovar', unidadeId: u.id }}
                      botao={`Renovar ${u.nome} · ${reaisBM(preco)}`}
                      fazer="renovar a unidade"
                      origem={`${origem}-renovar`}
                      className="mt-3"
                    />
                  </div>
                )}
              </li>
            )
          })}
        </ul>

        <section className="card mt-8 overflow-hidden" aria-labelledby="adicionar-unidade">
          <div className="border-b border-border p-5 sm:p-6">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Mais uma unidade</p>
            <h2 id="adicionar-unidade" className="mt-2 font-serif text-2xl text-text">Adicionar barbearia no seu login</h2>
            <div className="mt-3 flex items-end gap-2">
              <strong className="font-serif text-4xl text-text">{reaisBM(preco)}</strong>
              <span className="pb-1 text-sm text-text-muted">por ano, cada unidade</span>
            </div>
            <ul className="mt-4 space-y-1.5 text-sm leading-relaxed text-text-muted">
              <li>✓ Barbeiros, metas, lançamentos e relatórios separados</li>
              <li>✓ Troca de uma para outra pelo menu, sem sair da conta</li>
              <li>✓ Mesmo login e mesma senha; sem outra assinatura</li>
            </ul>
          </div>
          <div className="p-5 sm:p-6">
            {noLimite ? (
              <p className="text-sm text-text-muted">Sua conta chegou ao limite de {LIMITE_UNIDADES_BM} barbearias. Me chama no WhatsApp.</p>
            ) : (
              <>
                <label htmlFor="nome-unidade" className="text-sm font-semibold text-text">Nome da unidade</label>
                <input
                  id="nome-unidade"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  maxLength={60}
                  placeholder="Ex.: Barbearia do Zé · Centro"
                  className="mt-2 min-h-12 w-full rounded-xl border border-border bg-surface-2 px-4 text-base text-text placeholder:text-text-muted/60 focus:border-primary focus:outline-none"
                />
                {nomeOk.ok ? (
                  <FormCheckout
                    produto="unidade-bm"
                    tema="escuro"
                    soBotao
                    extras={{ tipo: 'nova', unidade: nomeOk.nome }}
                    botao={`Adicionar unidade · ${reaisBM(preco)} por ano`}
                    fazer="criar a unidade"
                    origem={origem}
                    className="mt-4"
                  />
                ) : (
                  <p className="mt-3 text-sm text-text-muted">Escreva o nome da unidade para ir ao pagamento (Pix ou cartão, libera na hora).</p>
                )}
              </>
            )}
          </div>
        </section>

        <AvisoVincularUnidade tema="bm" comUnidade={false} className="mt-6" />
      </div>
    </main>
  )
}
