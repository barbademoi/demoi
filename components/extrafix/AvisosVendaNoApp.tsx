'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AtivarNotificacoes } from '@/components/tarefix/AtivarNotificacoes'
import { ativarPushDono, chavePushDono, desativarPushDono } from '@/app/tarefix/painel/acoesPush'
import { abertoComoApp, appDoAparelho } from '@/lib/tarefix/appDoAparelho'

/**
 * Dono que usa Tarefix e Extrafix: dentro do app Extrafix, ativa os avisos de
 * venda neste app; fora dele (no celular), convida a instalar o app Extrafix.
 */
export function AvisosVendaNoApp() {
  const [modo, setModo] = useState<'app' | 'instalar' | 'safari' | null>(null)
  const [copiado, setCopiado] = useState(false)
  // dentro do app Tarefix o link não pode abrir aqui (viraria Extrafix): pede para abrir no Safari
  useEffect(() => setModo(appDoAparelho() === 'extrafix' ? 'app' : abertoComoApp() ? 'safari' : 'instalar'), [])
  if (modo === 'app') {
    return (
      <div className="mb-4">
        <AtivarNotificacoes
          obterChave={chavePushDono}
          ativar={(s, n) => ativarPushDono(s, n, 'extrafix')}
          desativar={desativarPushDono}
          texto="Receba cada venda aprovada neste app, com o ícone do Extrafix. Os avisos de tarefa continuam no Tarefix."
        />
      </div>
    )
  }
  if (modo === 'safari') {
    return (
      <div className="mb-4 rounded-2xl border border-[#0E7A3B]/30 bg-[#0E7A3B]/5 px-4 py-3 text-sm lg:hidden">
        <b className="block">📲 Receba as vendas no app Extrafix</b>
        <span className="text-tf-suave">
          Abra <b className="text-tf-texto">barbermeta.com.br/extrafix/app</b> no Safari (ou no Chrome) e adicione à tela inicial.
        </span>
        <button
          type="button"
          className="mt-2 block font-bold text-[#0E7A3B] underline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText('https://www.barbermeta.com.br/extrafix/app')
              setCopiado(true)
            } catch {
              /* sem área de transferência: o endereço está escrito acima */
            }
          }}
        >
          {copiado ? 'Link copiado ✓' : 'Copiar o link'}
        </button>
      </div>
    )
  }
  if (modo === 'instalar') {
    return (
      <Link href="/extrafix/app" className="mb-4 flex items-center gap-3 rounded-2xl border border-[#0E7A3B]/30 bg-[#0E7A3B]/5 px-4 py-3 lg:hidden">
        <span aria-hidden className="text-xl">📲</span>
        <span className="min-w-0 flex-1 text-sm">
          <b className="block">Receba as vendas no app Extrafix</b>
          <span className="text-tf-suave">Instale o Extrafix na tela inicial: as vendas chegam com a marca dele.</span>
        </span>
        <span aria-hidden className="text-xl text-[#0E7A3B]">›</span>
      </Link>
    )
  }
  return null
}
