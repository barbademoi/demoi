import { SUPORTE_COMPRA, ZAP_SUPORTE_COMPRA } from '@/lib/compra/email'

/**
 * AVISO PARA QUEM TEM MAIS DE UMA BARBEARIA: quem já comprou outro acesso do
 * BarberMeta para a outra unidade fala com o Carlos, que junta tudo num login
 * só (o admin vincula em /admin/unidades). Quem ainda não comprou adiciona a
 * unidade por dentro do BarberMeta (R$ 67 por ano, em /unidades).
 */
const TEXTO_ZAP = 'Oi Carlos, tenho mais de uma barbearia no BarberMeta e quero juntar os acessos num login só.'

export function linkVincular(): string {
  return `${ZAP_SUPORTE_COMPRA}?text=${encodeURIComponent(TEXTO_ZAP)}`
}

type Props = {
  /** escuro (páginas de venda) ou bm (painel do BarberMeta) */
  tema?: 'escuro' | 'bm'
  /** mostra a linha da unidade nova (R$ 67 por ano, por dentro do BarberMeta) */
  comUnidade?: boolean
  className?: string
}

export default function AvisoVincularUnidade({ tema = 'escuro', comUnidade = true, className = '' }: Props) {
  const escuro = tema === 'escuro'
  return (
    <aside
      className={`rounded-2xl border p-4 sm:p-5 ${escuro ? 'border-sky-300/25 bg-sky-300/[0.06] text-white' : 'border-border bg-surface-2 text-text'} ${className}`}
      aria-label="Mais de uma barbearia"
    >
      <p className={`text-sm font-bold ${escuro ? 'text-sky-200' : 'font-sans text-text'}`}>Tem mais de uma barbearia?</p>
      <p className={`mt-1.5 text-sm leading-relaxed ${escuro ? 'text-[#C9D4E0]' : 'text-text-muted'}`}>
        <b className={escuro ? 'text-white' : 'text-text'}>Já comprou outro acesso para a outra unidade?</b> Me chama no WhatsApp que eu junto tudo num login só, sem perder nada.
        {comUnidade && <> Ainda não comprou? Não precisa de outra conta: dentro do BarberMeta você adiciona a unidade por R$ 67 por ano.</>}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a
          href={linkVincular()}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-bold transition ${escuro ? 'bg-white/10 text-white hover:bg-white/15' : 'border border-border text-text hover:bg-surface'}`}
        >
          Juntar meus acessos · WhatsApp {SUPORTE_COMPRA}
        </a>
        {comUnidade && (
          <a
            href="/unidades?o=aviso-vincular"
            className={`inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-bold transition ${escuro ? 'border border-white/20 text-white hover:bg-white/10' : 'border border-border text-text hover:bg-surface'}`}
          >
            Adicionar unidade · R$ 67 por ano
          </a>
        )}
      </div>
    </aside>
  )
}
