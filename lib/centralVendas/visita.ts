import { cookies } from 'next/headers'
import { COOKIE_LINK, codigoValido } from './links'

/**
 * O código do link curto que trouxe a pessoa (cookie de 30 dias posto em
 * /l/<codigo>). Fora de uma requisição (testes, tarefas) devolve null.
 */
export function linkDaVisita(): string | null {
  try {
    return codigoValido(cookies().get(COOKIE_LINK)?.value)
  } catch {
    return null
  }
}

/** Para espalhar nos campos do pedido: só grava quando há link (não apaga o que já estava). */
export function campoLink(): { link?: string } {
  const link = linkDaVisita()
  return link ? { link } : {}
}
