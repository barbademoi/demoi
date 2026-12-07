'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

/**
 * Atalho para as unidades do BarberMeta, embaixo do nome da barbearia no menu.
 * Quem tem várias vê "Trocar de unidade"; quem tem uma vê o convite para
 * adicionar a outra (R$ 67 por ano). A contagem vem pelo RLS (o dono só lê as
 * próprias linhas); se a leitura falhar, fica o convite, que leva à mesma tela.
 */
export default function TrocaUnidade({ aoNavegar }: { aoNavegar?: () => void }) {
  const [quantas, setQuantas] = useState<number | null>(null)
  useEffect(() => {
    let vivo = true
    ;(async () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { count } = await (createClient() as any).from('barbearia_unidades').select('barbearia_id', { count: 'exact', head: true })
        if (vivo) setQuantas(typeof count === 'number' ? count : 0)
      } catch {
        if (vivo) setQuantas(0)
      }
    })()
    return () => {
      vivo = false
    }
  }, [])
  const varias = (quantas ?? 0) > 1
  return (
    <Link
      href="/unidades"
      onClick={aoNavegar}
      className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-semibold text-text-muted transition hover:border-primary/50 hover:text-text"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden>
        <path d="M7 7h11l-3-3M17 17H6l3 3" />
      </svg>
      {varias ? `Trocar de unidade (${quantas})` : 'Outra unidade? Adicione'}
    </Link>
  )
}
