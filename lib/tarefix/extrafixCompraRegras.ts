import { faseDoLancamento, precoDaFase, textoImplantacao, type Implantacao } from '@/lib/tarefix/extrafixLancamento'

/**
 * EXTRAFIX · compra em /extrafix/comprar: conferência do formulário, preço da
 * compra, mensagem de acesso no WhatsApp e a lista da implantação.
 * Regras puras (o formulário e o servidor usam as mesmas).
 */

export type DadosCompra = {
  barbearia: string
  dono: string
  whatsapp: string
  email: string
  barbeiros: number | string
  /** nome de quem fez o Pix, se foi outro */
  payer?: string
  /** campo-isca para robôs */
  site?: string
}

export type CompraLimpa = { barbearia: string; dono: string; whatsapp: string; email: string; barbeiros: number; payer: string | null }

/** WhatsApp só com dígitos (10 a 13, com ou sem o 55). */
export function soDigitosZap(v: string): string | null {
  const d = (v ?? '').replace(/\D/g, '')
  return d.length >= 10 && d.length <= 13 ? d : null
}

export function validarCompra(d: DadosCompra): { ok: true; dados: CompraLimpa } | { ok: false; erro: string } {
  const barbearia = (d.barbearia ?? '').trim().replace(/\s+/g, ' ').slice(0, 80)
  const dono = (d.dono ?? '').trim().replace(/\s+/g, ' ').slice(0, 80)
  const email = (d.email ?? '').trim().toLowerCase().slice(0, 160)
  const whatsapp = soDigitosZap(d.whatsapp)
  const barbeiros = Number(d.barbeiros)
  if (barbearia.length < 2) return { ok: false, erro: 'Qual o nome da barbearia?' }
  if (dono.length < 2) return { ok: false, erro: 'Qual o seu nome?' }
  if (!whatsapp) return { ok: false, erro: 'Coloque um WhatsApp válido, com DDD.' }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, erro: 'Esse e-mail não parece certo. Ele vai ser o seu login.' }
  if (!Number.isInteger(barbeiros) || barbeiros < 1 || barbeiros > 20) return { ok: false, erro: 'Quantos barbeiros atendem? (de 1 a 20)' }
  const payer = (d.payer ?? '').trim().slice(0, 120) || null
  return { ok: true, dados: { barbearia, dono, whatsapp, email, barbeiros, payer } }
}

/** Tolerância pra quem abriu a página no preço de lançamento e pagou logo depois da meia-noite. */
const TOLERANCIA_MS = 30 * 60 * 1000

/**
 * Preço da compra no "Já paguei". Antes da abertura não vende (null).
 * Quem viu R$ 97 na tela e clicou até 30 min depois do fechamento paga R$ 97.
 */
export function precoDaCompra(agora: Date, precoVisto?: number | null): number | null {
  const fase = faseDoLancamento(agora)
  const preco = precoDaFase(fase)
  if (fase === 'depois' && precoVisto === 9700 && faseDoLancamento(new Date(agora.getTime() - TOLERANCIA_MS)) === 'aberto') return 9700
  return preco
}

/** wa.me do comprador (põe o 55 quando falta). */
export function linkWhatsapp(whatsapp: string, texto: string): string {
  const d = whatsapp.replace(/\D/g, '')
  const numero = d.length <= 11 ? `55${d}` : d
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`
}

export const SUPORTE_EXTRAFIX = '(35) 99824-8211'

export function dataBR(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

/** Mensagem pronta do WhatsApp quando a compra é aprovada. */
export function mensagemAcessoExtrafix(d: {
  nome: string
  email: string
  senha: string | null
  site: string
  implantacao: Implantacao
  fimDoAcesso: string
}): string {
  const primeiro = d.nome.trim().split(' ')[0] || d.nome
  return [
    `Olá, ${primeiro}! Seu Extrafix está liberado ✅`,
    '',
    `Acesso: ${d.site}/extrafix/entrar`,
    `E-mail: ${d.email}`,
    d.senha ? `Senha provisória: ${d.senha}` : 'Senha: a mesma que você já usa (esse e-mail já tinha conta).',
    '',
    'Primeiro passo: abra o link no celular, coloque o Extrafix na tela inicial (iPhone: Compartilhar → Adicionar à Tela de Início · Android: menu ⋮ → Instalar app) e ative as notificações quando ele pedir.',
    '',
    textoImplantacao(d.implantacao),
    '',
    `Seu acesso vale até ${dataBR(d.fimDoAcesso)}.`,
    `Suporte: WhatsApp ${SUPORTE_EXTRAFIX}.`,
  ].join('\n')
}

export type CompraDaLista = {
  dono: string
  barbearia: string
  whatsapp: string
  implantacao: string | null
  lancamento: boolean | null
  status: string
}

/** Quem comprou no lançamento, separado pela implantação (07/12 e 14/12). Recusadas ficam de fora. */
export function listaDaImplantacao(compras: CompraDaLista[]): { '07/12': CompraDaLista[]; '14/12': CompraDaLista[] } {
  const r: { '07/12': CompraDaLista[]; '14/12': CompraDaLista[] } = { '07/12': [], '14/12': [] }
  for (const c of compras) {
    if (!c.lancamento || c.status === 'recusada') continue
    r[c.implantacao === '07/12' ? '07/12' : '14/12'].push(c)
  }
  return r
}

function zapBonito(v: string): string {
  const d = v.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : v
}

/** Texto pra copiar e colar (nome e WhatsApp por implantação). */
export function textoDaLista(compras: CompraDaLista[]): string {
  const g = listaDaImplantacao(compras)
  const bloco = (titulo: string, l: CompraDaLista[]) => [`${titulo} (${l.length})`, ...(l.length ? l.map((c) => `${c.dono} · ${zapBonito(c.whatsapp)}`) : ['ninguém ainda'])].join('\n')
  return [bloco('Implantação 07/12', g['07/12']), '', bloco('Implantação 14/12', g['14/12'])].join('\n')
}

const celula = (v: string) => (/[",;\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

/** CSV (separado por ; pra abrir direto no Excel em português). */
export function csvDaLista(compras: CompraDaLista[]): string {
  const g = listaDaImplantacao(compras)
  const linhas = [['implantacao', 'nome', 'whatsapp', 'barbearia', 'status']]
  for (const imp of ['07/12', '14/12'] as const) for (const c of g[imp]) linhas.push([imp, c.dono, zapBonito(c.whatsapp), c.barbearia, c.status])
  return linhas.map((l) => l.map(celula).join(';')).join('\n')
}
