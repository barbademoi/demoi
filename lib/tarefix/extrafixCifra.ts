import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto'
import { segredoSessao } from '@/lib/tarefix/segredo'

/**
 * EXTRAFIX · login do comprador guardado cifrado (AES-256-GCM, chave
 * derivada do segredo do servidor). Serve para a tela "Pagamento aprovado"
 * e para a mensagem do WhatsApp do admin. Só o servidor usa este módulo.
 */
export type AcessoGuardado = { email: string; senha: string | null }

const chave = () => createHash('sha256').update(`extrafix-acesso:${segredoSessao()}`).digest()

export function cifrarAcesso(a: AcessoGuardado): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', chave(), iv)
  const corpo = Buffer.concat([c.update(JSON.stringify(a), 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), corpo]).toString('base64url')
}

export function decifrarAcesso(txt: string | null | undefined): AcessoGuardado | null {
  if (!txt) return null
  try {
    const b = Buffer.from(txt, 'base64url')
    const d = createDecipheriv('aes-256-gcm', chave(), b.subarray(0, 12))
    d.setAuthTag(b.subarray(12, 28))
    const o = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')) as AcessoGuardado
    return typeof o?.email === 'string' ? { email: o.email, senha: typeof o.senha === 'string' ? o.senha : null } : null
  } catch {
    return null
  }
}
