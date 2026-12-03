'use client'

import { useEffect, useState } from 'react'

/**
 * Atalho antigo na tela inicial (ícone roxo do Tarefix) num link que agora é
 * Extrafix. O iPhone guarda o nome e o ícone de quando o atalho foi criado, e
 * é esse ícone que aparece nas notificações. O atalho novo abre com
 * ?app=extrafix (start_url do manifesto); aberto pela tela inicial sem isso,
 * é o antigo: pede para apagar e instalar de novo.
 */
const CHAVE = 'extrafix:app-novo'

export function AvisoReinstalar() {
  const [mostrar, setMostrar] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const [link, setLink] = useState('')

  useEffect(() => {
    const url = new URL(window.location.href)
    setLink(`${url.origin}${url.pathname}?app=extrafix`)
    const instalado = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
    const marcado = url.searchParams.get('app') === 'extrafix'
    if (!instalado) {
      // no navegador: deixa o ?app=extrafix no endereço, assim o atalho criado daqui já é o novo
      if (!marcado) {
        url.searchParams.set('app', 'extrafix')
        window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
      }
      return
    }
    if (marcado) {
      try {
        localStorage.setItem(CHAVE, '1')
      } catch {
        /* sem storage: só não lembra */
      }
      return
    }
    // só no iPhone: no Android o Chrome atualiza o nome e o ícone do app sozinho
    if (!/iphone|ipad|ipod/i.test(navigator.userAgent)) return
    try {
      if (localStorage.getItem(CHAVE) === '1') return
    } catch {
      /* segue */
    }
    setMostrar(true)
  }, [])

  if (!mostrar) return null

  async function copiar() {
    try {
      await navigator.clipboard.writeText(link)
      setCopiado(true)
    } catch {
      prompt('Copie o link:', link)
    }
  }

  return (
    <div className="mb-4 rounded-2xl border-2 border-[#39FF14] bg-[#0B0B0C] p-4 text-white">
      <p className="font-extrabold">O Extrafix tem ícone novo 💚</p>
      <p className="mt-1 text-sm text-white/75">Esse atalho é o antigo. Para os avisos de venda chegarem com o ícone do Extrafix, troque o atalho (leva 1 minuto):</p>
      <ol className="mt-2 space-y-1 text-sm text-white/85">
        <li>1. Copie o seu link no botão abaixo.</li>
        <li>2. Abra o Safari, cole o link e entre.</li>
        <li>3. Compartilhar → <b>Adicionar à Tela de Início</b>.</li>
        <li>4. Abra pelo ícone novo e ative as notificações.</li>
        <li>5. Apague o atalho antigo (o roxo).</li>
      </ol>
      <button type="button" onClick={copiar} className="mt-3 min-h-[44px] w-full rounded-xl bg-[#39FF14] px-4 font-extrabold text-[#0B0B0C]">
        {copiado ? 'Link copiado ✓' : 'Copiar o meu link'}
      </button>
    </div>
  )
}
