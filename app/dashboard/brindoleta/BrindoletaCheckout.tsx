'use client'

import FormCheckout from '@/components/comprar/FormCheckout'
import { ITEM, precoDoCombo, reaisCombo, type ItemCombo } from '@/lib/compra/combo'

/**
 * COMPRA DA BRINDOLETA pelo checkout próprio (InfinitePay: Pix ou cartão).
 * Pagou, a licença da barbearia é liberada sozinha (lib/compra/liberar). Antes
 * era Pix na mão com o admin conferindo; o pedido antigo em análise ainda
 * aparece aqui, mas dá para pagar pelo checkout e liberar na hora.
 */
interface Props {
  /** pedido antigo (Pix avisado) ainda em análise */
  pending: boolean
  /** os outros apps que a conta pode levar junto (para o combo) */
  outros: ItemCombo[]
}

export default function BrindoletaCheckout({ pending, outros }: Props) {
  const preco = ITEM.brindoleta.centavos
  const combo = outros.length ? precoDoCombo(['brindoleta', ...outros]) : null
  return (
    <div className="space-y-4">
      {pending && (
        <div className="rounded-2xl border border-amber-400/35 bg-amber-400/[0.08] p-5">
          <h3 className="font-sans font-semibold text-text">Seu aviso de Pix está em conferência</h3>
          <p className="mt-1 text-sm leading-relaxed text-text-muted">Assim que eu conferir, a Brindoleta é liberada. Se preferir não esperar, pague pelo checkout abaixo: libera na hora.</p>
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="border-b border-border p-5 sm:p-6">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Pagamento único</p>
          <div className="mt-2 flex items-end gap-2">
            <strong className="font-serif text-4xl text-text">{reaisCombo(preco)}</strong>
            <span className="pb-1 text-sm text-text-muted">uma vez, sem mensalidade</span>
          </div>
        </div>
        <div className="p-5 sm:p-6">
          <FormCheckout
            produto="combo"
            tema="escuro"
            soBotao
            extras={{ itens: ['brindoleta'] }}
            botao={`Liberar a Brindoleta · ${reaisCombo(preco)}`}
            fazer="liberar a Brindoleta"
            origem="painel-brindoleta"
          />
        </div>
      </div>

      {combo && (
        <a
          href={`/comprar/apps?apps=${['brindoleta', ...outros].join(',')}&o=brindoleta-combo`}
          className="block rounded-2xl border border-dashed border-[#d8ff00]/35 p-5 transition hover:border-[#d8ff00]/60"
        >
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#d8ff00]">Combo de cliente</p>
          <p className="mt-1 font-sans text-base font-semibold text-text">
            Brindoleta + {outros.map((i) => ITEM[i].nome).join(' + ')} por {reaisCombo(combo.centavos)}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-text-muted">
            Em vez de {reaisCombo(combo.cheio)}: economia de {reaisCombo(combo.economia)}. Tudo no mesmo login. <span className="underline">Ver o combo</span>
          </p>
        </a>
      )}
    </div>
  )
}
