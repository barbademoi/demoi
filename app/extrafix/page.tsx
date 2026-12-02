import { redirect } from 'next/navigation'

/** barbermeta.com.br/extrafix → a página de compra (leva junto o ?o= e o ?agora=). */
export default function PaginaExtrafix({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(searchParams)) if (typeof v === 'string') q.set(k, v)
  const s = q.toString()
  redirect(`/extrafix/comprar${s ? `?${s}` : ''}`)
}
