import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { concederAcesso } from '@/lib/tarefix/acessos'
import { hojeSP, somarDias } from '@/lib/tarefix/datas'
import { avisarAdminTarefix } from '@/lib/tarefixModulo/liberacao'
import { ICONE_EXTRAFIX } from '@/lib/tarefix/extrafix'
import { compraNoLancamento, DIAS_DE_ACESSO, faseDoLancamento, fimDoAcesso, implantacaoDaCompra, reaisDeCentavos, type Implantacao } from '@/lib/tarefix/extrafixLancamento'
import { precoDaCompra, validarCompra, type DadosCompra } from '@/lib/tarefix/extrafixCompraRegras'

/**
 * EXTRAFIX · compras do lançamento (/extrafix/comprar → "Já paguei").
 * A compra nasce pendente e avisa o admin no celular; no painel de Acessos o
 * admin confere o Pix e aprova: conta só Extrafix, 365 dias, mensagem pronta.
 * Só o servidor usa este módulo.
 */

export type CompraExtrafix = {
  id: string
  nome: string
  email: string
  whatsapp: string
  empresa: string
  payer_name: string | null
  status: 'pendente' | 'liberada' | 'recusada'
  valor_centavos: number
  barbeiros: number | null
  comprado_em: string | null
  criado_em: string
  revisado_em: string | null
  lancamento: boolean | null
  implantacao: Implantacao | null
  simulado: boolean
}

export async function registrarCompraExtrafix(
  d: DadosCompra,
  quando: { agora: Date; simulado: boolean; precoVisto?: number | null },
  podeCadastrar: () => Promise<boolean>
): Promise<{ ok: true; valor: number } | { ok: false; erro: string }> {
  if (d.site) return { ok: true, valor: 0 } // campo-isca: robô "consegue", nada é gravado
  const v = validarCompra(d)
  if (!v.ok) return v
  const valor = precoDaCompra(quando.agora, quando.precoVisto)
  if (valor === null) return { ok: false, erro: 'As vendas abrem domingo, 06/12, às 10h.' }

  const db = createTarefixAdmin()
  const { dados } = v
  // mesmo e-mail com compra em aberto: não duplica
  const { data: aberta } = await db.from('vendas').select('id').eq('status', 'pendente').eq('email', dados.email).eq('produto', 'extrafix').maybeSingle()
  if (aberta) return { ok: true, valor }
  if (!(await podeCadastrar())) return { ok: false, erro: 'Muitos pedidos seguidos daqui. Tente de novo mais tarde.' }

  const { error } = await db.from('vendas').insert({
    nome: dados.dono,
    email: dados.email,
    whatsapp: dados.whatsapp,
    empresa: dados.barbearia,
    payer_name: dados.payer,
    status: 'pendente',
    produto: 'extrafix',
    valor_centavos: valor,
    barbeiros: dados.barbeiros,
    comprado_em: quando.agora.toISOString(),
    lancamento: compraNoLancamento(quando.agora) && valor === 9700,
    implantacao: implantacaoDaCompra(quando.agora),
    simulado: quando.simulado,
  })
  if (error) return { ok: false, erro: 'Não consegui registrar a compra. Tente de novo.' }

  const reais = reaisDeCentavos(valor)
  await avisarAdminTarefix(`Nova compra Extrafix: ${dados.barbearia} · ${reais}. Confere o Pix.`, {
    titulo: 'Nova compra Extrafix',
    corpo: `${dados.barbearia} · ${reais}. Confere o Pix.`,
    url: '/tarefix/painel/acessos#compras-extrafix',
    icone: ICONE_EXTRAFIX,
    tag: `extrafix-compra:${dados.email}`,
  })
  return { ok: true, valor }
}

export async function listarComprasExtrafix(): Promise<CompraExtrafix[]> {
  const { data } = await createTarefixAdmin().from('vendas').select('*').eq('produto', 'extrafix').order('criado_em', { ascending: false }).limit(300)
  return ((data ?? []) as CompraExtrafix[]).map((c) => ({ ...c, simulado: c.simulado === true }))
}

export type ResultadoAprovacao =
  | { ok: true; email: string; senha: string | null; jaTinhaConta: boolean; nome: string; whatsapp: string; implantacao: Implantacao; fimDoAcesso: string }
  | { ok: false; erro: string }

/**
 * Pix conferido: faz tudo de uma vez.
 * - E-mail novo: cria a empresa e o dono (senha provisória), com o EXTRAFIX
 *   ligado e sem tarefas, válido por 365 dias a partir da aprovação.
 * - E-mail que já é dono: liga o Extrafix na empresa dele (+365 dias, sem
 *   encurtar uma validade maior que já exista).
 */
export async function aprovarCompraExtrafix(adminId: string, id: string, aprovadoEm: Date = new Date()): Promise<ResultadoAprovacao> {
  const db = createTarefixAdmin()
  const { data: v } = await db.from('vendas').select('*').eq('id', id).eq('produto', 'extrafix').maybeSingle()
  if (!v) return { ok: false, erro: 'Compra não encontrada.' }
  if (v.status !== 'pendente') return { ok: false, erro: 'Esta compra já foi decidida.' }
  const email = String(v.email).toLowerCase()
  const compradoEm = new Date(v.comprado_em ?? v.criado_em)
  const implantacao: Implantacao = v.implantacao === '07/12' || v.implantacao === '14/12' ? v.implantacao : implantacaoDaCompra(compradoEm)
  const hoje = hojeSP(aprovadoEm)

  let fim = fimDoAcesso(aprovadoEm)
  let resultado: { email: string; senha: string | null; jaTinhaConta: boolean }
  const { data: jaDono } = await db.from('donos').select('id, empresa_id').eq('email', email).maybeSingle()
  if (jaDono) {
    const { data: emp } = await db.from('empresas').select('extrafix, extrafix_ate').eq('id', jaDono.empresa_id).maybeSingle()
    const atual = emp?.extrafix_ate as string | null | undefined
    if (atual && atual > hoje) fim = somarDias(atual, DIAS_DE_ACESSO)
    // já tinha o Extrafix sem vencimento (liberado pelo admin): não ganha data de fim
    const semVencimento = emp?.extrafix === true && !atual
    const { error } = await db.from('empresas').update({ extrafix: true, extrafix_ate: semVencimento ? null : fim }).eq('id', jaDono.empresa_id)
    if (error) return { ok: false, erro: 'Não consegui ligar o Extrafix na empresa dele.' }
    resultado = { email, senha: null, jaTinhaConta: true }
  } else {
    const r = await concederAcesso(adminId, { nome: v.nome, email, empresa: v.empresa }, { tarefix: false, extrafix: true, extrafix_ate: fim })
    if (!r.ok) return r
    resultado = r
  }

  const { data: dono } = await db.from('donos').select('id').eq('email', email).maybeSingle()
  await db
    .from('vendas')
    .update({
      status: 'liberada',
      revisado_em: aprovadoEm.toISOString(),
      user_id: dono?.id ?? null,
      lancamento: v.lancamento ?? (compraNoLancamento(compradoEm) && v.valor_centavos === 9700),
      implantacao,
    })
    .eq('id', id)
  return { ok: true, ...resultado, nome: v.nome, whatsapp: v.whatsapp, implantacao, fimDoAcesso: fim }
}

export async function descartarCompraExtrafix(id: string, motivo: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  const { error } = await createTarefixAdmin()
    .from('vendas')
    .update({ status: 'recusada', motivo: motivo.trim().slice(0, 240) || 'descartada', revisado_em: new Date().toISOString() })
    .eq('id', id)
    .eq('produto', 'extrafix')
    .eq('status', 'pendente')
  return error ? { ok: false, erro: 'Não consegui descartar.' } : { ok: true }
}

/** Fase do lançamento agora (para telas do admin). */
export { faseDoLancamento }
