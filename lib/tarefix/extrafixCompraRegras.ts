import { aoVivoJaFoi, faseDoLancamento, LANCAMENTO, precoDaFase, quandoTexto, type Implantacao } from '@/lib/tarefix/extrafixLancamento'

/**
 * EXTRAFIX · compra em /extrafix/comprar: conferência do formulário, preço da
 * compra, mensagem de aprovação no WhatsApp e a lista do ao vivo.
 * Regras puras (o formulário e o servidor usam as mesmas).
 */

export type FormaPagamento = 'pix' | 'cartao'

export type DadosCompra = {
  barbearia: string
  dono: string
  whatsapp: string
  email: string
  /** quantas pessoas da equipe vão usar (1 a 10) */
  barbeiros: number | string
  /** ?o= da página (de onde a pessoa veio) */
  origem?: string
  forma?: FormaPagamento
  /** nome de quem fez o Pix, se foi outro */
  payer?: string
  /** campo-isca para robôs */
  site?: string
}

export type CompraLimpa = { barbearia: string; dono: string; whatsapp: string; email: string; barbeiros: number; payer: string | null; origem: string | null; forma: FormaPagamento }

/** WhatsApp só com dígitos (10 a 13, com ou sem o 55). */
export function soDigitosZap(v: string): string | null {
  const d = (v ?? '').replace(/\D/g, '')
  return d.length >= 10 && d.length <= 13 ? d : null
}

/** Origem (?o=): só letras, números, - e _, até 40. */
export function limparOrigem(v: string | null | undefined): string | null {
  const o = (v ?? '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40)
  return o || null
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
  if (!Number.isInteger(barbeiros) || barbeiros < 1 || barbeiros > LANCAMENTO.limiteEquipe) return { ok: false, erro: `Quantas pessoas da equipe vão usar? (de 1 a ${LANCAMENTO.limiteEquipe})` }
  const payer = (d.payer ?? '').trim().slice(0, 120) || null
  return { ok: true, dados: { barbearia, dono, whatsapp, email, barbeiros, payer, origem: limparOrigem(d.origem), forma: d.forma === 'cartao' ? 'cartao' : 'pix' } }
}

/** Tolerância pra quem abriu a página no preço de lançamento e pagou logo depois da meia-noite. */
const TOLERANCIA_MS = 30 * 60 * 1000

/**
 * Preço da compra (na hora do pedido). Antes da abertura não vende (null).
 * Quem viu o preço de lançamento na tela e clicou até 30 min depois do
 * fechamento paga o preço de lançamento.
 */
export function precoDaCompra(agora: Date, precoVisto?: number | null): number | null {
  const fase = faseDoLancamento(agora)
  const preco = precoDaFase(fase)
  if (fase === 'depois' && precoVisto === LANCAMENTO.precoLancamentoCentavos && faseDoLancamento(new Date(agora.getTime() - TOLERANCIA_MS)) === 'aberto') return LANCAMENTO.precoLancamentoCentavos
  return preco
}

/** wa.me do comprador (põe o 55 quando falta). */
export function linkWhatsapp(whatsapp: string, texto: string): string {
  const d = whatsapp.replace(/\D/g, '')
  const numero = d.length <= 11 ? `55${d}` : d
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`
}

export const SUPORTE_EXTRAFIX = LANCAMENTO.suporte

export function dataBR(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** A frase da implantação, pelo horário do PEDIDO (não da aprovação). Depois da live: o Como usar (ou a aula, quando o link estiver em Acessos). */
export function textoImplantacao(i: Implantacao, linkGravacao?: string | null, agora: Date = new Date()): string {
  if (i === 'ao-vivo' && !aoVivoJaFoi(agora)) return `${maiuscula(quandoTexto(LANCAMENTO.aoVivo))}, tem a implantação ao vivo comigo. O link do Meet chega aqui no domingo à noite.`
  return linkGravacao
    ? `A aula de como usar já tá dentro do app, no topo da tela de vendas. Se preferir, assista aqui: ${linkGravacao}`
    : 'Pra começar, abra o Como usar dentro do app: é o passo a passo com as telas, do catálogo ao plano de cada barbeiro.'
}

export const TEXTO_GARANTIA = `Você tem ${LANCAMENTO.diasDeGarantia} dias de garantia. Se não for pra sua barbearia, me chama aqui.`

/** Mensagem pronta do WhatsApp quando a compra é aprovada. */
export function mensagemAcessoExtrafix(d: {
  nome?: string
  email: string
  senha: string | null
  site: string
  implantacao: Implantacao
  linkGravacao?: string | null
}): string {
  return [
    `Seu acesso ao Extrafix tá liberado. ${textoImplantacao(d.implantacao, d.linkGravacao)}`,
    '',
    `Acesso: ${d.site}/extrafix/entrar`,
    `E-mail: ${d.email}`,
    d.senha ? `Senha provisória: ${d.senha}` : 'Senha: a mesma que você já usa (esse e-mail já tinha conta).',
    '',
    'Primeiro passo: abra o link no celular, coloque o Extrafix na tela inicial (iPhone: Compartilhar → Adicionar à Tela de Início · Android: menu ⋮ → Instalar app) e ative as notificações quando ele pedir.',
    '',
    TEXTO_GARANTIA,
  ].join('\n')
}

/** Mensagem quando a aula de como usar entra no app (para todos os compradores). */
export function mensagemGravacao(link: string): string {
  return `A aula de como usar o Extrafix chegou! Tá dentro do app, no topo da tela de vendas. Se preferir, assista aqui: ${link}`
}

export type CompraDaLista = {
  dono: string
  barbearia: string
  whatsapp: string
  implantacao: string | null
  status: string
}

function zapBonito(v: string): string {
  const d = v.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : v
}

const aoVivo = (c: CompraDaLista) => c.status === 'liberada' && (c.implantacao === 'ao-vivo' || c.implantacao === '07/12')

/** Quem fez o pedido antes das 8h de segunda e já foi aprovado (para mandar o link do Meet). */
export function listaAoVivo(compras: CompraDaLista[]): CompraDaLista[] {
  return compras.filter(aoVivo)
}

/** Texto pra copiar: nome e WhatsApp de quem vai na implantação ao vivo. */
export function textoAoVivo(compras: CompraDaLista[]): string {
  const l = listaAoVivo(compras)
  return [`Implantação ao vivo · ${quandoTexto(LANCAMENTO.aoVivo)} (${l.length})`, ...(l.length ? l.map((c) => `${c.dono} · ${zapBonito(c.whatsapp)}`) : ['ninguém ainda'])].join('\n')
}

/** Só os WhatsApps (um por linha), pra colar numa lista de transmissão. */
export function whatsappsAoVivo(compras: CompraDaLista[]): string {
  return listaAoVivo(compras).map((c) => zapBonito(c.whatsapp)).join('\n')
}
