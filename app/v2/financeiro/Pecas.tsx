import Icone from '@/components/bm2/Icone'
import { CHECKOUT_PLUS_URL } from '@/lib/checkout'

export function TopoFinanceiro() {
  return (
    <header className="flex items-center gap-3 px-4 pb-2 pt-[max(16px,env(safe-area-inset-top))]">
      <span className="b2-metal-fundo grid h-10 w-10 shrink-0 place-items-center rounded-full text-b2-sobre-ouro" aria-hidden>
        <Icone nome="dinheiro" />
      </span>
      <div className="min-w-0 flex-1">
        <h1 className="b2-titulo truncate text-[20px] font-bold leading-tight">Financeiro</h1>
        <p className="truncate text-[13px] text-b2-suave">Caixa, contas a pagar e a receber, folha e fluxo de caixa</p>
      </div>
    </header>
  )
}

/** Quem ainda não tem o Plus: o que ele traz e o botão de compra, sem sair do 2.0 até tocar. */
export function FinanceiroTrancado() {
  return (
      <div className="min-w-0">
        <TopoFinanceiro />
        <div className="px-4 pb-10 pt-2">
          <div className="b2-cartao p-6">
            <p className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-b2-ouro-texto">
              <Icone nome="cadeado" /> BarberMeta Plus
            </p>
            <p className="b2-titulo mt-3 text-[18px] font-bold">Plus: Financeiro + Feedback Premiado</p>
            <p className="mt-2 text-[14px] text-b2-suave">Os 2 módulos premium do BarberMeta, de uma vez só.</p>
            <ul className="mt-4 space-y-3 text-[14px]">
              <li>
                <span className="font-semibold text-b2-texto">Controle Financeiro</span>
                <span className="text-b2-suave">: caixa, contas a pagar e a receber, folha com as comissões que você já lança e fluxo de caixa</span>
              </li>
              <li>
                <span className="font-semibold text-b2-texto">Feedback Premiado</span>
                <span className="text-b2-suave">: link para o cliente avaliar, brindes sorteados e convite para avaliar no Google</span>
              </li>
            </ul>
            <a href={CHECKOUT_PLUS_URL} className="b2-botao mt-5 inline-flex">
              Desbloquear o Plus
            </a>
          </div>
        </div>
      </div>
  )
}
