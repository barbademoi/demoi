'use client'

import { useEffect, useState } from 'react'
import { abertoComoApp, ehIOS } from '@/lib/push/navegador'
import { LINK_INSTALAR_FIRE, MARCA_FIRE, START_URL_FIRE } from '@/lib/fire/app'

type Situacao = 'carregando' | 'iphone-safari' | 'iphone-outro' | 'outro-app' | 'android' | 'computador'

/** Navegador embutido de outro app (Instagram, WhatsApp, Facebook...): lá não dá para instalar. */
function navegadorEmbutido(ua: string): boolean {
  return /FBAN|FBAV|Instagram|WhatsApp|Line\/|GSA\//.test(ua)
}

function Passo({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-fire-marca/15 text-sm font-bold text-fire-marca-clara">{n}</span>
      <div className="pt-0.5 text-[15px] leading-relaxed text-fire-texto">{children}</div>
    </li>
  )
}

function IconeCompartilhar() {
  return (
    <svg viewBox="0 0 24 24" className="mx-0.5 inline h-4 w-4 -translate-y-0.5 text-fire-marca-clara" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label="Compartilhar">
      <path d="M12 3v12" /><path d="m8 7 4-4 4 4" /><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  )
}

function Copiar() {
  const [ok, setOk] = useState(false)
  return (
    <button
      type="button"
      onClick={() => navigator.clipboard?.writeText(`https://${LINK_INSTALAR_FIRE}`).then(() => { setOk(true); setTimeout(() => setOk(false), 2000) }).catch(() => {})}
      className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-fire-borda bg-fire-painel px-4 py-3 font-mono text-sm text-fire-texto"
    >
      {ok ? 'Link copiado ✓' : `${LINK_INSTALAR_FIRE} · copiar`}
    </button>
  )
}

export default function InstalarFire() {
  const [situacao, setSituacao] = useState<Situacao>('carregando')
  const [pedido, setPedido] = useState<{ prompt: () => Promise<void> } | null>(null)

  useEffect(() => {
    const comoApp = abertoComoApp()
    // aberto pelo ícone do Fire (sem página de origem): marca o app e vai para a Central
    if (comoApp && !document.referrer) {
      try { window.localStorage.setItem(MARCA_FIRE, '1') } catch { /* sem armazenamento */ }
      window.location.replace(START_URL_FIRE)
      return
    }
    const ua = navigator.userAgent
    const ios = ehIOS()
    setSituacao(comoApp ? 'outro-app' : ios ? (navegadorEmbutido(ua) ? 'iphone-outro' : 'iphone-safari') : /Android/i.test(ua) ? 'android' : 'computador')

    const aoPedir = (e: Event) => { e.preventDefault(); setPedido(e as unknown as { prompt: () => Promise<void> }) }
    window.addEventListener('beforeinstallprompt', aoPedir)
    return () => window.removeEventListener('beforeinstallprompt', aoPedir)
  }, [])

  if (situacao === 'carregando') return <div className="mt-8 h-64 animate-pulse rounded-2xl bg-fire-painel" />

  return (
    <div className="mt-8 space-y-4">
      {(situacao === 'outro-app' || situacao === 'iphone-outro') && (
        <div className="rounded-2xl border border-fire-marca/40 bg-fire-marca/10 p-4 text-sm leading-relaxed">
          <p className="font-semibold text-fire-texto">{situacao === 'outro-app' ? 'Você está dentro de outro app.' : 'Abra no Safari para instalar.'}</p>
          <p className="mt-1 text-fire-suave">
            {situacao === 'outro-app'
              ? 'O Fire precisa ser instalado pelo Safari, como um app separado. Copie o link e cole no Safari.'
              : 'Daqui não aparece a opção de adicionar à tela de início. Copie o link e cole no Safari.'}
          </p>
          <Copiar />
        </div>
      )}

      <section className="fire-painel rounded-2xl p-5">
        <h2 className="text-lg font-bold">{situacao === 'android' || situacao === 'computador' ? 'Instale em 2 passos' : 'Instale no iPhone'}</h2>
        {situacao === 'android' || situacao === 'computador' ? (
          <ol className="mt-4 space-y-4">
            <Passo n={1}>
              {pedido ? (
                <button type="button" onClick={() => pedido.prompt().catch(() => {})} className="btn-primary mt-0.5">Instalar o Demôi Fire</button>
              ) : (
                <>No menu do Chrome (<b>⋮</b>), toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</>
              )}
            </Passo>
            <Passo n={2}>Abra o Fire, entre com seu e-mail e senha e toque em <b>Ligar avisos</b> no topo.</Passo>
          </ol>
        ) : (
          <ol className="mt-4 space-y-4">
            <Passo n={1}>Com esta página aberta no <b>Safari</b>, toque em <b>Compartilhar</b><IconeCompartilhar /> na barra de baixo.</Passo>
            <Passo n={2}>Role e toque em <b>Adicionar à Tela de Início</b>. O nome já vem <b>Demôi Fire</b>, com a chama laranja. Toque em <b>Adicionar</b>.</Passo>
            <Passo n={3}>Abra o <b>Demôi Fire</b> pela tela de início e entre com seu e-mail e senha.</Passo>
            <Passo n={4}>Toque em <b>Ligar avisos</b> no topo e permita. Chega um aviso de teste na hora.</Passo>
          </ol>
        )}
      </section>

      <section className="rounded-2xl border border-fire-borda p-5 text-sm leading-relaxed text-fire-suave">
        <p className="font-semibold text-fire-texto">O que chega no Fire</p>
        <ul className="mt-2 space-y-1.5">
          <li>💰 Cada venda paga, de qualquer app (BarberMeta, Tarefix, Extrafix, Hotmart)</li>
          <li>⏳ Pix para conferir e aprovar</li>
          <li>↩️ Reembolsos</li>
          <li>📊 O fechamento de ontem, todo dia às 8h</li>
        </ul>
        <p className="mt-3">Com o Fire ligado, esses avisos param de chegar no BarberMeta, no Tarefix e no Extrafix. Cada aviso chega uma vez, num app só.</p>
      </section>

      <a href="/admin/vendas" className="block text-center text-sm font-semibold text-fire-suave hover:text-fire-texto">Já instalei · abrir a Central</a>
    </div>
  )
}
