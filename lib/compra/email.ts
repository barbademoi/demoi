import { LANCAMENTO } from '@/lib/tarefix/extrafixLancamento'
import { PRODUTO, dataCurta, ehDoTarefix, type ProdutoCompra } from './produtos'

/**
 * E-mail (e mensagem de WhatsApp) com o acesso depois do pagamento.
 * Regras puras: quem manda é lib/compra/liberar.
 */

/** O mesmo WhatsApp de suporte do Extrafix (o do Carlos). */
export const SUPORTE_COMPRA = LANCAMENTO.suporte
export const ZAP_SUPORTE_COMPRA = `https://wa.me/55${SUPORTE_COMPRA.replace(/\D/g, '')}`

export type DadosAcesso = {
  produto: ProdutoCompra
  nome: string
  email: string
  /** null = a conta já existia e a senha não muda */
  senha: string | null
  site: string
  /** BarberMeta: a conta já tinha o BarberMeta e ganhou mais 1 ano */
  renovou?: boolean
  /** BarberMeta: até quando vale */
  validoAte?: string | null
  /** BarberMeta: a conta é vitalícia (não precisava renovar) */
  vitalicio?: boolean
  /** Tarefix: a conta é do BarberMeta (o Tarefix abre com o mesmo login) */
  clienteBarbermeta?: boolean
  /** Unidade extra: a barbearia criada (o botão abre direto nela) */
  unidade?: { id: string; nome: string } | null
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** "BarberMeta <endereço do RESEND_FROM_EMAIL>" */
export function remetenteCompra(produto: ProdutoCompra, env: string | undefined = process.env.RESEND_FROM_EMAIL): string {
  const m = (env ?? '').match(/<([^>]+)>/)
  const addr = (m ? m[1] : env ?? '').trim() || 'onboarding@resend.dev'
  return `${ehDoTarefix(produto) ? 'Tarefix' : 'BarberMeta'} <${addr}>`
}

/** Para onde o botão do e-mail leva. */
export function linkDeEntrada(d: Pick<DadosAcesso, 'produto' | 'site' | 'clienteBarbermeta' | 'unidade'>): string {
  if (d.produto === 'tarefix' && d.clienteBarbermeta) return `${d.site}/tarefix/painel`
  if (d.produto === 'unidade' && d.unidade?.id) return `${d.site}/tarefix/u/${d.unidade.id}?para=${encodeURIComponent('/tarefix/painel/colaboradores')}`
  return `${d.site}${PRODUTO[d.produto].entrar}`
}

/** As linhas do texto (o e-mail e o WhatsApp usam as mesmas). */
export function linhasDoAcesso(d: DadosAcesso): { abertura: string; login: string[]; passo: string; garantia: string | null } {
  const ate = dataCurta(d.validoAte)
  const senha = d.senha ? `Senha provisória: ${d.senha}` : 'Senha: a mesma que você já usa (esse e-mail já tinha conta).'
  if (d.produto === 'barbermeta') {
    const abertura = d.vitalicio
      ? 'Seu pagamento foi aprovado. Sua conta do BarberMeta é vitalícia e continua liberada.'
      : d.renovou
        ? `Seu pagamento foi aprovado e o seu BarberMeta foi renovado${ate ? ` até ${ate}` : ' por mais 1 ano'}.`
        : `Seu pagamento foi aprovado e o seu BarberMeta está liberado por 1 ano${ate ? ` (até ${ate})` : ''}.`
    const passo = d.senha
      ? 'Primeiro passo: entre com o e-mail e a senha provisória e cadastre a barbearia e os barbeiros: o próprio BarberMeta te guia. No celular, coloque o BarberMeta na tela inicial (iPhone: Compartilhar → Adicionar à Tela de Início · Android: menu ⋮ → Instalar app). Para trocar a senha, use "Esqueci minha senha" na tela de entrar.'
      : 'É só entrar com o seu e-mail e a senha de sempre.'
    return { abertura, login: [`E-mail: ${d.email}`, senha], passo, garantia: d.renovou || d.vitalicio ? null : 'Você tem 30 dias de garantia: se não for pra sua barbearia, devolvemos 100%.' }
  }
  if (d.produto === 'unidade') {
    const nome = d.unidade?.nome ? `"${d.unidade.nome}"` : 'nova'
    return {
      abertura: `Seu pagamento foi aprovado e a unidade ${nome} já está criada na sua conta.`,
      login: [`Conta: ${d.email}`, 'Senha: a mesma de sempre.'],
      passo: 'Ela já vem com os mesmos apps da sua conta. Abra a unidade e cadastre a equipe dela: tarefas, vendas e relatórios ficam separados. Para trocar de barbearia, toque no nome dela no topo do painel.',
      garantia: null,
    }
  }
  if (d.produto === 'plus') {
    return {
      abertura: 'Seu pagamento foi aprovado e o Plus está liberado na sua conta: Controle Financeiro e Feedback Premiado.',
      login: [`Conta: ${d.email}`],
      passo: 'Abra o BarberMeta e toque em Financeiro ou Feedback Premiado no menu. Se estiver com o app aberto, atualize a página.',
      garantia: null,
    }
  }
  return {
    abertura: 'Seu pagamento foi aprovado e o seu Tarefix já está liberado.',
    login: d.clienteBarbermeta ? [`E-mail: ${d.email}`, 'Senha: a mesma do BarberMeta.'] : [`E-mail: ${d.email}`, senha],
    passo: `Primeiro passo: abra o link no celular, coloque o Tarefix na tela inicial (iPhone: Compartilhar → Adicionar à Tela de Início · Android: menu ⋮ → Instalar app) e cadastre a equipe e as primeiras tarefas.${d.senha && !d.clienteBarbermeta ? ' Para trocar a senha: Ajustes → Conta.' : ''}`,
    garantia: null,
  }
}

export function assuntoDoAcesso(d: DadosAcesso): string {
  if (d.produto === 'barbermeta') return d.renovou ? 'Seu BarberMeta foi renovado' : 'Seu acesso ao BarberMeta está liberado'
  if (d.produto === 'plus') return 'O Plus está liberado na sua conta'
  if (d.produto === 'unidade') return d.unidade?.nome ? `A unidade ${d.unidade.nome} está pronta` : 'Sua unidade nova está pronta'
  return 'Seu acesso ao Tarefix está liberado'
}

export function emailDoAcessoCompra(d: DadosAcesso): { assunto: string; html: string; texto: string } {
  const p = PRODUTO[d.produto]
  const primeiro = (d.nome || '').trim().split(/\s+/)[0] || 'tudo bem'
  const entrar = linkDeEntrada(d)
  const l = linhasDoAcesso(d)
  const assinatura = `Carlos · ${ehDoTarefix(d.produto) ? 'Tarefix' : 'BarberMeta'}`
  const ajuda = `Qualquer dúvida, me chama no WhatsApp ${SUPORTE_COMPRA}.`
  const texto = [`Oi, ${primeiro}!`, '', l.abertura, '', `Acesso: ${entrar}`, ...l.login, '', l.passo, '', ...(l.garantia ? [l.garantia, ''] : []), ajuda, '', assinatura].join('\n')
  const par = (t: string, estilo = '') => `<p style="margin:0 0 14px;font-size:16px;line-height:1.55;${estilo}">${t}</p>`
  const marca =
    ehDoTarefix(d.produto)
      ? '<span style="font-size:26px;font-weight:800;letter-spacing:-0.04em;color:#ffffff">tarefix</span>'
      : '<span style="font-size:24px;font-weight:700;letter-spacing:-0.02em;color:#ffffff">Barber<span style="color:#F4B942">Meta</span></span>'
  const loginHtml = l.login
    .map((linha) => {
      const [rot, ...resto] = linha.split(': ')
      const valor = resto.join(': ')
      const ehSenha = /^Senha provisória/.test(linha)
      return `${esc(rot)}: <b${ehSenha ? ' style="font-family:ui-monospace,Menlo,monospace;font-size:17px"' : ''}>${esc(valor)}</b>`
    })
    .join('<br>')
  const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:Inter,'Segoe UI',Roboto,Arial,sans-serif;color:#18181b">
<div style="max-width:520px;margin:32px auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e4e4e7">
<div style="background:${p.fundo};padding:22px 28px">${marca}</div>
<div style="padding:28px">
${par(`Oi, ${esc(primeiro)}!`)}
${par(esc(l.abertura))}
<div style="background:#f4f4f5;border-radius:12px;padding:16px 18px;margin:0 0 18px;font-size:16px;line-height:1.7">${loginHtml}</div>
<p style="margin:0 0 22px"><a href="${esc(entrar)}" style="display:inline-block;background:${p.cor};color:${p.corTexto};text-decoration:none;font-weight:800;font-size:16px;padding:13px 22px;border-radius:999px">${esc(p.abrir)}</a></p>
${par(esc(l.passo))}
${l.garantia ? par(esc(l.garantia), 'color:#52525b;font-size:14px') : ''}
${par(esc(ajuda), 'color:#52525b;font-size:14px')}
${par(esc(assinatura), 'margin:0;color:#52525b;font-size:14px')}
</div></div></body></html>`
  return { assunto: assuntoDoAcesso(d), html, texto }
}

/** Texto pronto para o admin mandar no WhatsApp (aprovação manual). */
export function mensagemWhatsappCompra(d: DadosAcesso): string {
  const primeiro = (d.nome || '').trim().split(/\s+/)[0] || ''
  const l = linhasDoAcesso(d)
  return [`Olá${primeiro ? `, ${primeiro}` : ''}! ${l.abertura}`, '', `Acesso: ${linkDeEntrada(d)}`, ...l.login, '', l.passo].join('\n')
}
