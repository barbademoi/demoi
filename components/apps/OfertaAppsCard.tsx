'use client'

import { useEffect, useState } from 'react'
import { IconeApp, Cadeado } from './IconeApp'
import { gravarLocal, lerLocal, medirOferta, useMeusApps } from './cliente'
import { NOME_DO_APP, RESUMO_DO_APP, appsQueFaltam, linkCombo, linkConhecer, origemDaMedicao, type AppId, type AppsDaConta } from '@/lib/apps/regras'
import { precoDoCombo, reaisCombo } from '@/lib/compra/combo'

/**
 * CARD FIXO na tela inicial do painel: os apps que a conta ainda não tem,
 * com o botão de conhecer. Fica até a pessoa comprar ou fechar no ×.
 */
const CHAVE = 'apps:card-fechado-v1'

type Tema = 'bm' | 'tf' | 'b2'
const ESTILO: Record<Tema, { caixa: string; titulo: string; suave: string; linha: string; botao: string; fechar: string; nome: string; combo: string }> = {
  bm: {
    caixa: 'card border border-border bg-surface p-4 sm:p-5',
    titulo: 'font-sans text-sm font-semibold text-text',
    suave: 'text-text-muted',
    linha: 'border-border',
    botao: 'border border-border text-text hover:bg-surface-2',
    fechar: 'text-text-muted hover:bg-surface-2 hover:text-text',
    nome: 'font-sans text-sm text-text',
    combo: 'border-[#C5A028]/50 hover:bg-surface-2',
  },
  b2: {
    caixa: 'b2-cartao p-4 sm:p-5',
    titulo: 'text-[15px] font-bold text-b2-texto',
    suave: 'text-b2-suave',
    linha: 'border-b2-borda',
    botao: 'border border-b2-borda bg-b2-sup2 text-b2-texto hover:bg-b2-sup3',
    fechar: 'text-b2-fraco hover:bg-b2-sup2 hover:text-b2-texto',
    nome: 'text-[15px] text-b2-texto',
    combo: 'border-b2-ouro/40 hover:bg-b2-sup2',
  },
  tf: {
    caixa: 'rounded-2xl border border-tf-borda bg-tf-card p-4 sm:p-5',
    titulo: 'text-base font-extrabold text-tf-texto',
    suave: 'text-tf-suave',
    linha: 'border-tf-borda',
    botao: 'border border-tf-borda text-tf-texto hover:bg-tf-marca-clara',
    fechar: 'text-tf-suave hover:bg-tf-marca-clara',
    nome: 'text-tf-texto',
    combo: 'border-tf-marca/40 hover:bg-tf-marca-clara',
  },
}

export default function OfertaAppsCard({ onde, tema, tem, className = '' }: { onde: AppId; tema: Tema; tem?: AppsDaConta | null; className?: string }) {
  const daConta = useMeusApps(tem === undefined)
  const apps = tem === undefined ? daConta : tem
  // começa fechado até ler o navegador: não pisca para quem já fechou
  const [fechado, setFechado] = useState(true)
  useEffect(() => setFechado(lerLocal<boolean>(CHAVE, false) === true), [])

  if (!apps || fechado) return null
  const faltam = appsQueFaltam(apps, onde)
  if (faltam.length === 0) return null
  const s = ESTILO[tema]

  function fechar() {
    gravarLocal(CHAVE, true)
    medirOferta('oferta_fechou', `card-${onde}`)
    setFechado(true)
  }

  return (
    <section className={`relative ${s.caixa} ${className}`} aria-label="Outros apps com o mesmo login">
      <button type="button" onClick={fechar} aria-label="Fechar" className={`absolute right-2 top-2 flex h-10 w-10 items-center justify-center rounded-full transition ${s.fechar}`}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-4 w-4" aria-hidden>
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>
      <p className={`pr-10 ${s.titulo}`}>Mais {faltam.length === 1 ? 'um app' : 'apps'} com o mesmo login</p>
      <ul className="mt-3">
        {faltam.map((app: AppId, i) => (
          <li key={app} className={`flex items-center gap-3 py-3 ${i > 0 ? `border-t ${s.linha}` : ''}`}>
            <IconeApp app={app} tamanho={40} />
            <div className="min-w-0 flex-1">
              <p className={`font-bold ${s.nome}`}>{NOME_DO_APP[app]}</p>
              <p className={`text-sm leading-snug ${s.suave}`}>{RESUMO_DO_APP[app]}</p>
            </div>
            <a
              href={linkConhecer(app, apps, 'card', onde)}
              onClick={() => medirOferta('oferta_clicou', origemDaMedicao('card', onde, app))}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-bold transition ${s.botao}`}
            >
              <Cadeado className="h-3.5 w-3.5 text-[#B8892B]" />
              Conhecer
            </a>
          </li>
        ))}
      </ul>
      {faltam.length >= 2 && <LinhaCombo faltam={faltam} onde={onde} tema={tema} />}
    </section>
  )
}

/** A esteira: os apps que faltam juntos, com o desconto de cliente. */
function LinhaCombo({ faltam, onde, tema }: { faltam: AppId[]; onde: AppId; tema: Tema }) {
  const p = precoDoCombo(faltam)
  const s = ESTILO[tema]
  return (
    <a
      href={linkCombo(faltam, 'card', onde)}
      onClick={() => medirOferta('oferta_clicou', origemDaMedicao('card', onde, faltam[0]))}
      className={`mt-2 flex items-center justify-between gap-3 rounded-xl border border-dashed px-3.5 py-3 transition ${s.combo}`}
    >
      <span className="min-w-0">
        <span className={`block text-sm font-bold ${s.nome}`}>
          Combo: {faltam.map((a) => NOME_DO_APP[a]).join(' + ')}
        </span>
        <span className={`block text-xs ${s.suave}`}>
          {reaisCombo(p.centavos)} em vez de {reaisCombo(p.cheio)} · economia de {reaisCombo(p.economia)}
        </span>
      </span>
      <span className="shrink-0 text-sm font-extrabold text-[#B8892B]">Ver ›</span>
    </a>
  )
}
