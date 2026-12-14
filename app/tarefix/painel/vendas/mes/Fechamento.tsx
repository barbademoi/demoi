'use client'

import { useState } from 'react'
import { dataCurta, diaDaSemana, mesPorExtenso, NOMES_DIAS_CURTOS } from '@/lib/tarefix/datas'
import { textoFechamento, type BarbeiroMes } from '@/lib/tarefix/vendasPainelRegras'
import { ExcluirVenda, LancarVenda } from '@/components/extrafix/CorrigirVenda'

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/**
 * Vendas › Mês › Fechamento das comissões: quanto pagar a cada barbeiro pelos
 * extras do mês, com o extrato de cada venda e a mensagem pronta no WhatsApp.
 */
export function Fechamento({ anoMes, barbeiros, ate, ultimoDia }: { anoMes: string; barbeiros: Pick<BarbeiroMes, 'id' | 'nome' | 'extrato' | 'itens' | 'bonus'>[]; /** mês aberto: conta até este dia */ ate?: string; /** último dia que dá para lançar venda (hoje ou o fim do mês) */ ultimoDia: string }) {
  const [aberto, setAberto] = useState<string | null>(null)
  const [copiado, setCopiado] = useState<string | null>(null)
  const aPagar = (b: (typeof barbeiros)[number]) => Math.round((b.extrato.comissao + (b.bonus?.valor ?? 0)) * 100) / 100
  const total = Math.round(barbeiros.reduce((n, b) => n + aPagar(b), 0) * 100) / 100
  const outrosPremios = barbeiros.filter((b) => b.bonus?.atingido && b.bonus.valor === null).map((b) => `${b.nome.split(' ')[0]}: ${b.bonus!.atingido!.premio}`)
  const estimado = barbeiros.some((b) => b.extrato.estimado)

  async function copiar(id: string, texto: string) {
    try {
      await navigator.clipboard.writeText(texto)
      setCopiado(id)
      setTimeout(() => setCopiado((c) => (c === id ? null : c)), 2000)
    } catch {
      window.prompt('Copie o texto:', texto)
    }
  }

  return (
    <section className="tf-cartao overflow-hidden">
      <div className="px-5 pb-2 pt-5">
        <h2 className="text-lg font-extrabold">💵 Fechamento das comissões</h2>
        <p className="text-sm text-tf-suave">
          {ate ? `Parcial, até ${dataCurta(ate)}. No fim do mês, é o valor a pagar de cada um.` : `O que pagar a cada barbeiro pelos extras de ${mesPorExtenso(anoMes).split(' ')[0]}.`} Cada venda já entra com o valor exato (assinante com o desconto). Marcou errado? Abra o extrato e toque no ✕; esqueceu? “+ Lançar venda”.
        </p>
      </div>
      <ul className="divide-y divide-tf-borda">
        {barbeiros.map((b) => {
          const e = b.extrato
          const texto = textoFechamento(b.nome, anoMes, e, ate, b.bonus)
          const dias = Array.from(new Set(e.linhas.map((l) => l.data)))
          return (
            <li key={b.id} className="px-5 py-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-extrabold">{b.nome}</p>
                  <p className="text-sm text-tf-suave">
                    {e.vendas} venda{e.vendas === 1 ? '' : 's'} · {reais(e.cheio)} vendidos
                  </p>
                  {e.produtos.vendas > 0 && (
                    <p className="text-sm">
                      Serviços <b>{reais(e.servicos.comissao)}</b> · Produtos <b>{reais(e.produtos.comissao)}</b>
                    </p>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs font-bold text-tf-suave">{ate ? 'até agora' : 'a pagar'}</p>
                  <p className="text-lg font-black text-[#0E7A3B]">
                    {e.estimado ? '≈ ' : ''}
                    {reais(aPagar(b))}
                  </p>
                </div>
              </div>
              {b.bonus && (
                <p className="mt-1 text-sm">
                  {b.bonus.atingido ? (
                    <>
                      Comissão {reais(e.comissao)} + <b>🎁 bônus {b.bonus.atingido.premio}</b> <span className="text-tf-suave">({b.bonus.pct.toLocaleString('pt-BR')}% da meta)</span>
                    </>
                  ) : (
                    <span className="text-tf-suave">
                      🎁 {b.bonus.pct.toLocaleString('pt-BR')}% da meta: {b.bonus.proximo && b.bonus.faltaReais !== null ? `faltam ${reais(b.bonus.faltaReais)} de comissão para o bônus de ${b.bonus.proximo.premio}` : 'sem bônus'}
                    </span>
                  )}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <a href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noopener noreferrer" className="tf-botao !min-h-[40px] !bg-[#0E7A3B] !px-4 text-sm">
                  Mandar no WhatsApp
                </a>
                <button type="button" className="tf-botao2 !min-h-[40px] !px-4 text-sm" onClick={() => void copiar(b.id, texto)}>
                  {copiado === b.id ? 'Copiado ✓' : 'Copiar'}
                </button>
                {e.vendas > 0 && (
                  <button type="button" className="min-h-[40px] px-2 text-sm font-bold text-tf-marca-texto underline" aria-expanded={aberto === b.id} onClick={() => setAberto(aberto === b.id ? null : b.id)}>
                    {aberto === b.id ? 'Fechar extrato' : 'Ver extrato'}
                  </button>
                )}
                <LancarVenda colaborador={{ id: b.id, nome: b.nome }} itens={b.itens} min={`${anoMes}-01`} max={ultimoDia} />
              </div>
              {aberto === b.id && (
                <div className="mt-3 rounded-xl bg-tf-fundo px-3 py-2 text-sm">
                  {e.porItem.length > 1 && (
                    <ul className="mb-2 space-y-0.5 border-b border-tf-borda pb-2">
                      {e.porItem.map((g) => (
                        <li key={g.titulo} className="flex justify-between gap-2">
                          <span>
                            {g.titulo} <span className="text-tf-suave">× {g.vendas}</span>
                            {g.assinantes > 0 && <span className="text-xs text-tf-suave"> ({g.assinantes} assinante{g.assinantes > 1 ? 's' : ''})</span>}
                          </span>
                          <b className="shrink-0">{reais(g.comissao)}</b>
                        </li>
                      ))}
                    </ul>
                  )}
                  {dias.map((d) => (
                    <div key={d} className="mt-1.5">
                      <p className="text-xs font-extrabold uppercase tracking-wide text-tf-suave">
                        {NOMES_DIAS_CURTOS[diaDaSemana(d)]}, {dataCurta(d)}
                      </p>
                      {e.linhas
                        .filter((l) => l.data === d)
                        .map((l) => (
                          <p key={l.id} className="flex items-center justify-between gap-2 py-0.5">
                            <span className="min-w-0 flex-1">
                              {l.titulo}
                              {l.assinante && <span className="text-xs text-tf-suave"> · assinante</span>}
                              {l.depois && <span className="text-xs text-tf-suave"> · marcada depois</span>}
                              {l.peloDono && <span className="text-xs text-tf-suave"> · pelo dono</span>}
                              {l.peloSistema && <span className="text-xs text-tf-suave"> · do sistema</span>}
                            </span>
                            <span className="shrink-0 text-xs text-tf-suave">
                              {reais(l.preco)} · <b className="text-[#0E7A3B]">{reais(l.comissao)}</b>
                            </span>
                            <ExcluirVenda id={l.id} descricao={`${b.nome.split(' ')[0]} · ${l.titulo} · ${dataCurta(l.data)} · ${reais(l.preco)}`} />
                          </p>
                        ))}
                    </div>
                  ))}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <div className="border-t-2 border-tf-borda px-5 py-4">
        <div className="flex items-baseline justify-between gap-3 font-extrabold">
          <span>{barbeiros.some((b) => b.bonus?.atingido) ? 'Total (comissões + bônus)' : 'Total de comissões'}</span>
          <span className="text-lg text-[#0E7A3B]">
            {estimado ? '≈ ' : ''}
            {reais(total)}
          </span>
        </div>
        {outrosPremios.length > 0 && <p className="mt-1 text-sm text-tf-suave">Mais os prêmios: {outrosPremios.join(' · ')}</p>}
      </div>
    </section>
  )
}
