'use client'

import { Children, useEffect, useRef, useState, type ReactNode } from 'react'
import Icone from './Icone'

/**
 * Slides da Retrospectiva: arrastar para o lado (ou tocar nas setas), com os
 * pontinhos embaixo e o botão de compartilhar a imagem dos stories.
 */
export default function Carrossel({ children, imagem, nomeArquivo, textoCompartilhar }: {
  children: ReactNode
  /** Endereço da imagem 1080×1920 para compartilhar. */
  imagem: string | null
  nomeArquivo: string
  textoCompartilhar: string
}) {
  const slides = Children.toArray(children)
  const trilho = useRef<HTMLDivElement>(null)
  const [atual, setAtual] = useState(0)
  const [enviando, setEnviando] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)

  useEffect(() => {
    const el = trilho.current
    if (!el) return
    const ao = () => setAtual(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)))
    el.addEventListener('scroll', ao, { passive: true })
    return () => el.removeEventListener('scroll', ao)
  }, [])

  function ir(i: number) {
    const el = trilho.current
    if (!el) return
    const alvo = Math.max(0, Math.min(slides.length - 1, i))
    el.scrollTo({ left: alvo * el.clientWidth, behavior: 'smooth' })
  }

  async function compartilhar() {
    if (!imagem) return
    setAviso(null)
    setEnviando(true)
    try {
      const r = await fetch(imagem)
      if (!r.ok) throw new Error('imagem')
      const blob = await r.blob()
      const arquivo = new File([blob], nomeArquivo, { type: 'image/png' })
      const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean }
      if (nav.canShare?.({ files: [arquivo] })) {
        await nav.share({ files: [arquivo], text: textoCompartilhar })
      } else {
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = nomeArquivo
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 2000)
        setAviso('Imagem baixada. É só postar nos stories ou mandar no grupo.')
      }
    } catch (e) {
      if ((e as { name?: string })?.name !== 'AbortError') setAviso('Não deu para gerar a imagem agora. Tente de novo.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div>
      <div
        ref={trilho}
        className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        aria-roledescription="carrossel"
      >
        {slides.map((s, i) => (
          <div key={i} className="w-full shrink-0 snap-center px-4" aria-roledescription="slide" aria-label={`${i + 1} de ${slides.length}`}>
            {s}
          </div>
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between px-4">
        <button type="button" onClick={() => ir(atual - 1)} disabled={atual === 0} className="grid h-10 w-10 place-items-center rounded-full bg-b2-sup2 disabled:opacity-30" aria-label="Anterior">
          <Icone nome="voltar" />
        </button>
        <div className="flex gap-1.5" aria-hidden>
          {slides.map((_, i) => (
            <span key={i} className={`h-1.5 rounded-full transition-all ${i === atual ? 'w-5 bg-b2-ouro' : 'w-1.5 bg-b2-sup3'}`} />
          ))}
        </div>
        <button type="button" onClick={() => ir(atual + 1)} disabled={atual >= slides.length - 1} className="grid h-10 w-10 place-items-center rounded-full bg-b2-sup2 disabled:opacity-30" aria-label="Próximo">
          <Icone nome="seta" />
        </button>
      </div>

      {imagem && (
        <div className="mt-4 px-4">
          <button type="button" className="b2-botao w-full" onClick={compartilhar} disabled={enviando}>
            <Icone nome="compartilhar" tamanho={18} />{enviando ? 'Gerando a imagem…' : 'Compartilhar nos stories'}
          </button>
          {aviso && <p className="mt-2 text-center text-[13px] text-b2-suave">{aviso}</p>}
        </div>
      )}
    </div>
  )
}

/** Um slide: cartão alto, conteúdo centralizado. */
export function Slide({ children, destaque = false }: { children: ReactNode; destaque?: boolean }) {
  return (
    <section className={`b2-cartao flex min-h-[62dvh] flex-col justify-center gap-4 p-6 ${destaque ? 'b2-brilho' : ''}`}>
      {children}
    </section>
  )
}
