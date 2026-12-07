import { LANCAMENTO } from '@/lib/tarefix/extrafixLancamento'
import { NOME_APP, dataDaUnidade, nomeDosApps } from '@/lib/tarefix/unidades'
import { PRODUTO, dataCurta, infoDaCompra, marcaDaCompra, type MarcaCompra, type ProdutoCompra } from './produtos'
import type { UnidadeLiberada } from './unidade'
import { ITEM, nomeDoCombo, type ItemCombo } from './combo'
import type { UnidadeBMLiberada } from './unidadeBM'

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
  /** Unidade extra: criada, renovada ou com app novo (o botão abre direto nela) */
  unidade?: UnidadeLiberada | null
  /** de qual marca é (a unidade só com Extrafix sai como Extrafix) */
  marca?: MarcaCompra
  /** combo: os apps liberados e até quando cada um vale */
  combo?: { itens: ItemCombo[]; ate: Partial<Record<ItemCombo, string | null>> } | null
  /** unidade do BarberMeta: criada ou renovada */
  unidadeBM?: UnidadeBMLiberada | null
}

/** Onde cada app do combo abre. */
export const ABRIR_ITEM: Record<ItemCombo, string> = { barbermeta: '/dashboard', tarefix: '/tarefix/painel', extrafix: '/tarefix/painel/vendas', brindoleta: '/dashboard/brindoleta' }

/** "08/12/2027" de AAAA-MM-DD ou de um ISO. */
function dataDoItem(v: string | null | undefined): string {
  if (!v) return ''
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? dataDaUnidade(v) : dataCurta(v)
}

/** "Tarefix (até 08/12/2027)" · "Brindoleta (sem prazo)" */
export function itemComValidade(i: ItemCombo, ate: Partial<Record<ItemCombo, string | null>>): string {
  const d = dataDoItem(ate[i])
  return `${ITEM[i].nome} (${d ? `até ${d}` : i === 'brindoleta' ? 'sem prazo' : '1 ano'})`
}

const NOME_MARCA: Record<MarcaCompra, string> = { tarefix: 'Tarefix', extrafix: 'Extrafix', barbermeta: 'BarberMeta' }
const marcaDe = (d: Pick<DadosAcesso, 'produto' | 'marca'>): MarcaCompra => d.marca ?? marcaDaCompra(d.produto)

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** "BarberMeta <endereço do RESEND_FROM_EMAIL>" */
export function remetenteCompra(produto: ProdutoCompra, env: string | undefined = process.env.RESEND_FROM_EMAIL, marca?: MarcaCompra): string {
  const m = (env ?? '').match(/<([^>]+)>/)
  const addr = (m ? m[1] : env ?? '').trim() || 'onboarding@resend.dev'
  return `${NOME_MARCA[marca ?? marcaDaCompra(produto)]} <${addr}>`
}

/** Para onde o botão do e-mail leva. */
export function linkDeEntrada(d: Pick<DadosAcesso, 'produto' | 'site' | 'clienteBarbermeta' | 'unidade' | 'combo' | 'unidadeBM'>): string {
  if (d.produto === 'unidade-bm') return `${d.site}/unidades${d.unidadeBM?.id && d.unidadeBM.acao === 'nova' ? `?nova=${d.unidadeBM.id}` : ''}`
  if (d.produto === 'tarefix' && d.clienteBarbermeta) return `${d.site}/tarefix/painel`
  if (d.produto === 'combo' && d.combo?.itens.length) return `${d.site}${ABRIR_ITEM[d.combo.itens[0]]}`
  if (d.produto === 'unidade' && d.unidade?.id) {
    const para = d.unidade.tipo === 'nova' ? '/tarefix/painel/colaboradores' : '/tarefix/painel/unidades'
    return `${d.site}/tarefix/u/${d.unidade.id}?para=${encodeURIComponent(para)}`
  }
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
    const u = d.unidade
    const login = [`Conta: ${d.email}`, 'Senha: a mesma de sempre.']
    const ate = u?.ate ? dataDaUnidade(u.ate) : ''
    if (u?.tipo === 'renovar') {
      const varias = u.id === null
      return {
        abertura: `Seu pagamento foi aprovado e ${varias ? `as unidades ${u.nome} foram renovadas` : `a unidade "${u.nome}" foi renovada`}${ate ? `: ${varias ? 'valem' : 'vale'} até ${ate}` : ' por mais 1 ano'}.`,
        login,
        passo: 'Não precisa fazer nada: a equipe continua usando normalmente. Você pode ver as datas em Unidades, no painel.',
        garantia: null,
      }
    }
    if (u?.tipo === 'app' && u.app) {
      return {
        abertura: `Seu pagamento foi aprovado e o ${NOME_APP[u.app]} foi liberado na unidade "${u.nome}".`,
        login,
        passo: `A unidade agora tem ${nomeDosApps(u.apps)}${ate ? `, e continua valendo até ${ate}` : ''}. Abra a unidade e atualize a página se ela já estiver aberta.`,
        garantia: null,
      }
    }
    const nome = u?.nome ? `"${u.nome}"` : 'nova'
    const apps = u?.apps?.length ? nomeDosApps(u.apps) : ''
    if (u?.oferta) {
      return {
        abertura: `Seu pagamento foi aprovado: o ${NOME_APP[u.oferta]} já está liberado na sua conta e a unidade ${nome} foi criada com ${apps || 'Tarefix e Extrafix'}${ate ? `. Ela vale até ${ate}` : ''}.`,
        login,
        passo: `${u.oferta === 'tarefix' ? 'Na sua barbearia principal, o Tarefix já aparece no painel: tarefas, checklists e avisos da equipe.' : 'Na sua barbearia principal, o Extrafix já aparece no painel: vendas, comissões e metas da equipe.'} Abra a unidade nova e cadastre a equipe dela. Para trocar de barbearia, toque no nome dela no topo do painel. Perto do vencimento eu te aviso para renovar.`,
        garantia: null,
      }
    }
    return {
      abertura: `Seu pagamento foi aprovado e a unidade ${nome} já está criada na sua conta${apps ? `, com ${apps}` : ''}${ate ? `. Ela vale até ${ate}` : ''}.`,
      login,
      passo: `Abra a unidade e cadastre a equipe dela: ${u?.apps?.length === 1 && u.apps[0] === 'extrafix' ? 'vendas, comissões' : 'tarefas, vendas'} e relatórios ficam separados. Para trocar de barbearia, toque no nome dela no topo do painel. Perto do vencimento eu te aviso para renovar.`,
      garantia: null,
    }
  }
  if (d.produto === 'unidade-bm') {
    const u = d.unidadeBM
    const ate = u?.ate ? dataDaUnidade(u.ate) : ''
    const login = [`Conta: ${d.email}`, 'Senha: a mesma de sempre.']
    if (u?.acao === 'renovar') {
      return {
        abertura: `Seu pagamento foi aprovado e a unidade ${u.nome} foi renovada${ate ? `: vale até ${ate}` : ' por mais 1 ano'}.`,
        login,
        passo: 'Não precisa fazer nada: a unidade continua funcionando, com os barbeiros, as metas e o histórico de sempre. As datas ficam em Unidades, no menu do BarberMeta.',
        garantia: null,
      }
    }
    return {
      abertura: `Seu pagamento foi aprovado e a unidade ${u?.nome ? `"${u.nome}"` : 'nova'} já está no seu login do BarberMeta${ate ? `, valendo até ${ate}` : ''}.`,
      login,
      passo: 'Abra Unidades no menu do BarberMeta e toque em "Entrar e configurar": o BarberMeta te guia no cadastro da barbearia e dos barbeiros. Cada unidade tem a equipe, as metas e os relatórios dela, e você troca de uma para outra pelo menu, sem sair da conta. Perto do vencimento eu te aviso para renovar.',
      garantia: null,
    }
  }
  if (d.produto === 'combo') {
    const itens = d.combo?.itens ?? []
    const ate = d.combo?.ate ?? {}
    const lista = itens.map((i) => itemComValidade(i, ate))
    const onde = itens.map((i) =>
      i === 'barbermeta'
        ? 'o BarberMeta abre em barbermeta.com.br/login (cadastre a barbearia e os barbeiros: ele te guia)'
        : i === 'tarefix'
          ? 'o Tarefix aparece no painel do Tarefix, em Tarefas (cadastre a equipe e as primeiras tarefas)'
          : i === 'extrafix'
            ? 'o Extrafix aparece no painel, em Vendas (cadastre os serviços extras e mande o link para cada barbeiro)'
            : 'a Brindoleta aparece no menu do BarberMeta (monte os brindes e imprima o QR Code)'
    )
    return {
      abertura: `Seu pagamento foi aprovado e já está liberado na sua conta: ${lista.length > 1 ? `${lista.slice(0, -1).join(', ')} e ${lista[lista.length - 1]}` : lista[0] ?? 'os apps'}.`,
      login: [`Conta: ${d.email}`, d.senha ? `Senha provisória: ${d.senha}` : 'Senha: a mesma de sempre.'],
      passo: `Por onde começar: ${onde.join('; ')}. Se algum painel estiver aberto, atualize a página.`,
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
  // Tarefix (anual): a validade vem como AAAA-MM-DD
  const ateTf = d.validoAte && /^\d{4}-\d{2}-\d{2}$/.test(d.validoAte) ? dataDaUnidade(d.validoAte) : ''
  if (d.renovou) {
    return {
      abertura: `Seu pagamento foi aprovado e o seu Tarefix foi renovado${ateTf ? `: vale até ${ateTf}` : ' por mais 1 ano'}.`,
      login: [`Conta: ${d.email}`, 'Senha: a mesma de sempre.'],
      passo: 'A equipe continua usando normalmente, sem perder nada. Se o painel estiver aberto, atualize a página. Perto do próximo vencimento eu te aviso.',
      garantia: null,
    }
  }
  return {
    abertura: `Seu pagamento foi aprovado e o seu Tarefix já está liberado${ateTf ? ` por 1 ano (até ${ateTf})` : ''}.`,
    login: d.clienteBarbermeta ? [`E-mail: ${d.email}`, 'Senha: a mesma do BarberMeta.'] : [`E-mail: ${d.email}`, senha],
    passo: `Primeiro passo: abra o link no celular, coloque o Tarefix na tela inicial (iPhone: Compartilhar → Adicionar à Tela de Início · Android: menu ⋮ → Instalar app) e cadastre a equipe e as primeiras tarefas.${d.senha && !d.clienteBarbermeta ? ' Para trocar a senha: Ajustes → Conta.' : ''}`,
    garantia: null,
  }
}

export function assuntoDoAcesso(d: DadosAcesso): string {
  if (d.produto === 'barbermeta') return d.renovou ? 'Seu BarberMeta foi renovado' : 'Seu acesso ao BarberMeta está liberado'
  if (d.produto === 'plus') return 'O Plus está liberado na sua conta'
  if (d.produto === 'unidade-bm') {
    const u = d.unidadeBM
    if (u?.acao === 'renovar') return `A unidade ${u.nome} foi renovada`
    return u?.nome ? `A unidade ${u.nome} está no seu BarberMeta` : 'Sua unidade nova está no BarberMeta'
  }
  if (d.produto === 'combo') {
    const itens = d.combo?.itens ?? []
    if (itens.length === 1) return itens[0] === 'brindoleta' ? 'A Brindoleta está liberada na sua conta' : `O ${ITEM[itens[0]].nome} está liberado na sua conta`
    return `${nomeDoCombo(itens) || 'Seus apps'}: tudo liberado na sua conta`
  }
  if (d.produto === 'unidade') {
    const u = d.unidade
    if (u?.tipo === 'renovar') return u.id === null ? 'Suas unidades foram renovadas' : `A unidade ${u.nome} foi renovada`
    if (u?.tipo === 'app' && u.app) return `O ${NOME_APP[u.app]} está liberado na unidade ${u.nome}`
    if (u?.oferta) return `O ${NOME_APP[u.oferta]} e a unidade ${u.nome || 'nova'} estão prontos`
    return u?.nome ? `A unidade ${u.nome} está pronta` : 'Sua unidade nova está pronta'
  }
  return d.renovou ? 'Seu Tarefix foi renovado' : 'Seu acesso ao Tarefix está liberado'
}

export function emailDoAcessoCompra(d: DadosAcesso): { assunto: string; html: string; texto: string } {
  const marcaDaVenda = marcaDe(d)
  const p = infoDaCompra(d.produto, marcaDaVenda === 'barbermeta' ? null : marcaDaVenda)
  const primeiro = (d.nome || '').trim().split(/\s+/)[0] || 'tudo bem'
  const entrar = linkDeEntrada(d)
  const l = linhasDoAcesso(d)
  const assinatura = `Carlos · ${NOME_MARCA[marcaDaVenda]}`
  const ajuda = `Qualquer dúvida, me chama no WhatsApp ${SUPORTE_COMPRA}.`
  const texto = [`Oi, ${primeiro}!`, '', l.abertura, '', `Acesso: ${entrar}`, ...l.login, '', l.passo, '', ...(l.garantia ? [l.garantia, ''] : []), ajuda, '', assinatura].join('\n')
  const par = (t: string, estilo = '') => `<p style="margin:0 0 14px;font-size:16px;line-height:1.55;${estilo}">${t}</p>`
  const marca =
    marcaDaVenda === 'extrafix'
      ? '<span style="font-size:26px;font-weight:800;letter-spacing:-0.04em;color:#ffffff">e<span style="color:#39FF14">x</span>trafix</span>'
      : marcaDaVenda === 'tarefix'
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
