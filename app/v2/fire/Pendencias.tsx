'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Icone, { type NomeIcone } from '@/components/bm2/Icone'
import { reais } from '@/lib/bm2/formato'
import { aprovarCompraAcao } from '@/app/admin/vendas/pagamentos/acoesExtrafix'
import { descartarAbertoAcao } from '@/app/admin/vendas/pagamentos/acoes'

export type ExtrafixPendente = {
  id: string
  nome: string
  empresa: string
  valor: number
  /** pago na InfinitePay (só aprovar) */
  pago: boolean
  /** 'pix' (conferir no banco) ou 'checkout' (abriu e não pagou) */
  forma: string
  quando: string
}
export type AbertoFire = { id: string; nome: string; empresa: string | null; produto: string; valor: number; quando: string; whats: string | null }
export type DepoimentoFire = { id: string; nome: string; barbearia: string; forca: number; premio: string }

type Aprovada = { id: string; nome: string; linkWhats: string; mensagem: string; emailEnviado: boolean }

/**
 * "Para fazer agora": o que espera o admin na Demôi Fire, com as ações de um
 * toque. Usa as mesmas ações da Central (aprovar compra do Extrafix, descartar
 * pedido aberto); o resto abre na Central.
 */
export default function Pendencias({
  extrafix,
  abertos,
  totalAbertos,
  depoimentos,
  totalDepoimentos,
}: {
  extrafix: ExtrafixPendente[]
  abertos: AbertoFire[]
  totalAbertos: number
  depoimentos: DepoimentoFire[]
  totalDepoimentos: number
}) {
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [aprovada, setAprovada] = useState<Aprovada | null>(null)
  const [copiado, setCopiado] = useState(false)
  const router = useRouter()
  const total = extrafix.length + totalAbertos + totalDepoimentos

  function aprovar(c: ExtrafixPendente) {
    if (!c.pago && !window.confirm(`Conferiu no banco o Pix de ${reais(c.valor)} de ${c.nome}?\n\nAprovar cria o acesso ao Extrafix e manda o login por e-mail.`)) return
    setErro(null)
    iniciar(async () => {
      const r = await aprovarCompraAcao(c.id)
      if (!r.ok) setErro(r.erro)
      else {
        setAprovada({ id: c.id, nome: r.nome, linkWhats: r.linkWhats, mensagem: r.mensagem, emailEnviado: r.emailEnviado })
        router.refresh()
      }
    })
  }

  function descartar(a: AbertoFire) {
    if (!window.confirm(`Descartar o pedido de ${a.nome} (${a.produto})?\n\nUse quando a pessoa desistiu: o pedido sai da lista.`)) return
    setErro(null)
    iniciar(async () => {
      const r = await descartarAbertoAcao(a.id)
      if (!r.ok) setErro(r.erro)
      else router.refresh()
    })
  }

  async function copiar(t: string) {
    try {
      await navigator.clipboard.writeText(t)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2000)
    } catch {
      window.prompt('Copie a mensagem:', t)
    }
  }

  return (
    <section className="b2-cartao overflow-hidden" aria-labelledby="t-pendencias">
      <div className="flex items-center gap-2 px-4 pb-1 pt-4">
        <h2 id="t-pendencias" className="b2-titulo flex-1 text-[17px] font-bold">Para fazer agora</h2>
        <span className={`b2-num grid h-7 min-w-[28px] place-items-center rounded-full px-2 text-[13px] font-bold ${total ? 'b2-metal-fundo text-b2-sobre-ouro' : 'bg-b2-sup2 text-b2-suave'}`}>{total}</span>
      </div>

      {aprovada && (
        <div className="mx-4 mt-3 rounded-2xl bg-b2-bom/10 p-3 ring-1 ring-b2-bom/30" role="status">
          <p className="text-[14px] font-semibold text-b2-bom-texto">Compra de {aprovada.nome} aprovada.</p>
          <p className="mt-0.5 text-[12px] text-b2-suave">{aprovada.emailEnviado ? 'O login foi por e-mail.' : 'O e-mail não saiu: mande o acesso no WhatsApp.'}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <a href={aprovada.linkWhats} target="_blank" rel="noopener noreferrer" className="b2-botao min-h-[40px] px-4 text-[13px]">Mandar no WhatsApp</a>
            <button type="button" onClick={() => copiar(aprovada.mensagem)} className="b2-botao-2 min-h-[40px] px-4 text-[13px]">{copiado ? 'Copiada' : 'Copiar a mensagem'}</button>
            <button type="button" onClick={() => setAprovada(null)} className="min-h-[40px] px-2 text-[13px] text-b2-suave">Fechar</button>
          </div>
        </div>
      )}
      {erro && <p role="alert" className="mx-4 mt-3 text-[13px] text-b2-alerta-texto">{erro}</p>}

      {total === 0 && !aprovada && (
        <p className="flex items-center gap-2 px-4 pb-4 pt-2 text-[14px] text-b2-suave">
          <Icone nome="ok" tamanho={18} className="text-b2-bom-texto" />Tudo em dia: nada esperando você.
        </p>
      )}

      {extrafix.length > 0 && (
        <Grupo icone="presente" titulo="Compras do Extrafix" qtd={extrafix.length} href="/admin/vendas/pagamentos#compras-extrafix">
          {extrafix.slice(0, 4).map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
              <div className="min-w-[240px] flex-1">
                <p className="truncate text-[14px] font-semibold">{c.nome}<span className="font-normal text-b2-suave"> · {c.empresa}</span></p>
                <p className="text-[12px] text-b2-suave">
                  {reais(c.valor)} · {c.quando} ·{' '}
                  {c.pago ? <span className="font-semibold text-b2-bom-texto">pago, é só aprovar</span> : c.forma === 'checkout' ? 'abriu e não pagou' : 'Pix: confira no banco'}
                </p>
              </div>
              {c.forma !== 'checkout' || c.pago ? (
                <button type="button" disabled={pendente} onClick={() => aprovar(c)} className="b2-botao ml-auto min-h-[40px] shrink-0 px-4 text-[13px] disabled:opacity-60">
                  <Icone nome="ok" tamanho={16} />Aprovar
                </button>
              ) : null}
            </li>
          ))}
        </Grupo>
      )}

      {totalAbertos > 0 && (
        <Grupo icone="relogio" titulo="Abriu o checkout e não pagou" qtd={totalAbertos} href="/admin/vendas/pagamentos">
          {abertos.slice(0, 4).map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
              <div className="min-w-[200px] flex-1">
                <p className="truncate text-[14px] font-semibold">{a.nome}{a.empresa && a.empresa !== a.nome && <span className="font-normal text-b2-suave"> · {a.empresa}</span>}</p>
                <p className="truncate text-[12px] text-b2-suave">{a.produto} · {reais(a.valor)} · {a.quando}</p>
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-1">
                {a.whats ? (
                  <a href={a.whats} target="_blank" rel="noopener noreferrer" className="b2-botao-2 min-h-[40px] px-3 text-[13px]">Recuperar</a>
                ) : (
                  <span className="px-2 text-[12px] text-b2-fraco">sem WhatsApp</span>
                )}
                <button type="button" disabled={pendente} onClick={() => descartar(a)} aria-label={`Descartar o pedido de ${a.nome}`} className="grid h-10 w-10 place-items-center rounded-full text-b2-fraco hover:bg-b2-sup2 hover:text-b2-texto disabled:opacity-50">
                  <Icone nome="fechar" tamanho={18} />
                </button>
              </div>
            </li>
          ))}
        </Grupo>
      )}

      {totalDepoimentos > 0 && (
        <Grupo icone="estrela" titulo="Depoimentos para avaliar" qtd={totalDepoimentos} href="/admin/vendas/depoimentos">
          {depoimentos.slice(0, 3).map((d) => (
            <li key={d.id}>
              <Link href="/admin/vendas/depoimentos" className="flex items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold">{d.nome}<span className="font-normal text-b2-suave"> · {d.barbearia}</span></span>
                  <span className="block text-[12px] text-b2-suave">Força {d.forca} · pediu {d.premio}</span>
                </span>
                <Icone nome="seta" tamanho={18} className="text-b2-fraco" />
              </Link>
            </li>
          ))}
        </Grupo>
      )}
    </section>
  )
}

function Grupo({ icone, titulo, qtd, href, children }: { icone: NomeIcone; titulo: string; qtd: number; href: string; children: React.ReactNode }) {
  return (
    <div className="mt-2 border-t border-b2-borda">
      <div className="flex items-center gap-2 px-4 pb-1 pt-3">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-b2-ouro/10 text-b2-ouro-texto"><Icone nome={icone} tamanho={16} /></span>
        <h3 className="flex-1 text-[14px] font-semibold">{titulo} <span className="text-b2-suave">({qtd})</span></h3>
        <Link href={href} className="text-[12px] font-semibold text-b2-ouro-texto">Ver tudo</Link>
      </div>
      <ul className="divide-y divide-b2-borda">{children}</ul>
    </div>
  )
}
