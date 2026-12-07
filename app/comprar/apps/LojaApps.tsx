'use client'

import { useMemo, useState } from 'react'
import FormCheckout from '@/components/comprar/FormCheckout'
import { IconeItem } from '@/components/comprar/IconeItem'
import { ITEM, combosSugeridos, limparItens, marcaDoCombo, nomeDoCombo, precoDoCombo, reaisCombo, type ItemCombo } from '@/lib/compra/combo'

/**
 * LOJA DE APPS (cliente): marca os apps que quer, vê o desconto do combo e
 * paga tudo de uma vez (Pix ou cartão). O preço de verdade é calculado no
 * servidor; aqui é só a conta para mostrar.
 */
type Props = {
  disponiveis: ItemCombo[]
  tem: ItemCombo[]
  inicial: ItemCombo[]
  email: string
  origem?: string
}

export default function LojaApps({ disponiveis, tem, inicial, email, origem }: Props) {
  const [sel, setSel] = useState<ItemCombo[]>(limparItens(inicial))
  const preco = useMemo(() => precoDoCombo(sel), [sel])
  const sugeridos = useMemo(() => combosSugeridos(disponiveis), [disponiveis])
  const marca = marcaDoCombo(sel)

  const alternar = (i: ItemCombo) => setSel((s) => limparItens(s.includes(i) ? s.filter((x) => x !== i) : [...s, i]))
  const igual = (a: ItemCombo[], b: ItemCombo[]) => a.length === b.length && a.every((x) => b.includes(x))
  // com o BarberMeta marcado, a Brindoleta já vem nele
  const brindoletaInclusa = sel.includes('barbermeta')

  return (
    <div className="space-y-6">
      {sugeridos.length > 0 && (
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#9DACBD]">Combos prontos</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {sugeridos.map((c) => {
              const ativo = igual(c.itens, sel)
              return (
                <button
                  key={c.itens.join('+')}
                  type="button"
                  onClick={() => setSel(c.itens)}
                  aria-pressed={ativo}
                  className={`min-h-11 rounded-full border px-4 text-sm font-bold transition ${ativo ? 'border-[#F4B942] bg-[#F4B942] text-[#101828]' : 'border-white/15 bg-white/[0.04] text-white hover:border-white/30'}`}
                >
                  {c.itens.length === disponiveis.length && c.itens.length > 2 ? `Todos (${c.itens.length})` : nomeDoCombo(c.itens)} · {reaisCombo(c.preco.centavos)}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <ul className="space-y-3">
        {disponiveis.map((i) => {
          const marcado = sel.includes(i)
          const desabilitado = i === 'brindoleta' && brindoletaInclusa
          const info = ITEM[i]
          return (
            <li key={i}>
              <label
                className={`flex cursor-pointer items-start gap-3.5 rounded-2xl border p-4 transition ${desabilitado ? 'cursor-default opacity-60' : ''} ${marcado ? 'border-[#F4B942]/70 bg-[#F4B942]/[0.07]' : 'border-white/10 bg-white/[0.03] hover:border-white/25'}`}
              >
                <input type="checkbox" className="mt-3 h-5 w-5 shrink-0 accent-[#F4B942]" checked={marcado || desabilitado} disabled={desabilitado} onChange={() => alternar(i)} />
                <IconeItem item={i} tamanho={44} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="text-lg font-bold">{info.nome}</span>
                    <span className="text-base font-bold">
                      {desabilitado ? 'já vem no BarberMeta' : reaisCombo(info.centavos)}
                      {!desabilitado && <span className="ml-1 text-xs font-semibold text-[#9DACBD]">{info.prazo === '1 ano' ? '/ano' : 'uma vez'}</span>}
                    </span>
                  </span>
                  <span className="mt-1 block text-sm leading-relaxed text-[#B8C3D1]">{info.texto}</span>
                  {i === 'extrafix' && <span className="mt-2 inline-block rounded-full bg-[#39FF14]/12 px-2.5 py-1 text-xs font-bold text-[#39FF14]">Preço de cliente: sempre R$ 67</span>}
                </span>
              </label>
            </li>
          )
        })}
      </ul>

      {tem.length > 0 && (
        <p className="text-sm text-[#9DACBD]">
          Já na sua conta: <b className="text-white">{tem.map((i) => ITEM[i].nome).join(', ')}</b> ✓
        </p>
      )}

      <div className="rounded-3xl border-2 border-[#F4B942]/60 bg-[#101828] p-6">
        {sel.length === 0 ? (
          <p className="text-center leading-relaxed text-[#B8C3D1]">Marque os apps que você quer na sua conta.</p>
        ) : (
          <>
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#9DACBD]">{sel.length === 1 ? ITEM[sel[0]].nome : `Combo com ${sel.length} apps`}</p>
                {preco.pct > 0 && <p className="mt-1 text-base text-[#9DACBD] line-through">{reaisCombo(preco.cheio)}</p>}
                <p className="text-5xl font-bold leading-none">{reaisCombo(preco.centavos)}</p>
              </div>
              {preco.pct > 0 && <p className="rounded-full bg-[#39FF14]/15 px-3 py-1.5 text-sm font-extrabold text-[#39FF14]">economia de {reaisCombo(preco.economia)}</p>}
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#9DACBD]">
              {sel.some((i) => ITEM[i].prazo === '1 ano') ? 'Pagamento único, sem mensalidade: 1 ano de acesso' : 'Pagamento único'}
              {sel.includes('brindoleta') ? ' (a Brindoleta é sem prazo)' : ''}. Libera na hora, na conta {email}.
            </p>
            {sel.length === 1 && disponiveis.length > 1 && (
              <p className="mt-2 text-sm font-semibold text-[#F4B942]">Levando 2 apps, sai 15% mais barato. Com 3 ou mais, 20%.</p>
            )}
            <FormCheckout
              produto="combo"
              tema="escuro"
              soBotao
              extras={{ itens: sel }}
              marcaUnidade={marca === 'barbermeta' ? null : marca}
              botao={`Ir para o pagamento · ${reaisCombo(preco.centavos)}`}
              fazer="liberar os apps na sua conta"
              origem={origem}
              className="mt-5"
            />
          </>
        )}
      </div>
    </div>
  )
}
