import { anoMesDe, dataCurta, mesPorExtenso } from '@/lib/tarefix/datas'
import { cheioDoRegistro, comissaoDoRegistro, dinheiroDoMes, extratoDoMes, resumoVendasMes, situacaoBonusVendas, temValor, type BonusVendas, type ConfigPlano, type Extrato, type SituacaoBonusVendas, type ItemPlano, type NivelId, type ResumoVendaMes, type ValoresRegistro } from '@/lib/tarefix/planoVendasRegras'

/**
 * Painel do dono › PLANO DE VENDAS (separado das tarefas).
 * Regras puras (sem banco) do "Hoje" e do "Mês" de vendas.
 * Valores para o dono: CHEIO (comissão ÷ parte do barbeiro), porque entra no
 * faturamento da barbearia; a comissão aparece como informação secundária.
 */

export type ColabVendas = { id: string; nome: string; foto_url: string | null; /** tem notificações ativas no celular */ avisos?: boolean; /** o celular parou de confirmar os avisos */ avisosMudos?: boolean }
export type RegistroVenda = { id: string; colaborador_id: string; item_id: string; data: string; criado_em: string; pelo_dono?: boolean | null; desconto_pct?: number | string | null } & ValoresRegistro

export type VendaFeed = { id: string; hora: string; colaboradorId: string; colaborador: string; servico: string; cheio: number; comissao: number; assinante: boolean }

export type ProgressoMes = { ganho: number; meta: number; nivel: NivelId | null; faltamVendas: number; pct: number }

export type BarbeiroDia = {
  id: string
  nome: string
  foto_url: string | null
  /** notificações ativas no celular dele (lembretes e "Venda aprovada!") */
  avisos: boolean
  /** ativou, mas o celular não está confirmando os avisos */
  avisosMudos: boolean
  folga: boolean
  vendas: number
  cheio: number
  comissao: number
  servicos: { titulo: string; n: number }[]
  vendasMes: number
  cheioMes: number
  mes: ProgressoMes | null
}

export type VendasDia = {
  dia: string
  /** alguma venda (antiga) sem valor gravado: o total é estimado */
  estimado: boolean
  total: { vendas: number; cheio: number; comissao: number; /** comissão dos serviços extras e dos produtos */ comissaoServicos: number; comissaoProdutos: number }
  totalMes: { vendas: number; cheio: number; comissao: number; comissaoServicos: number; comissaoProdutos: number }
  feed: VendaFeed[]
  barbeiros: BarbeiroDia[]
}

const soma = (xs: number[]) => Math.round(xs.reduce((n, x) => n + x, 0) * 100) / 100
/** Valor que entrou na barbearia e comissão de cada venda (gravados na hora; antiga: pelo item). */
const cheioR = (r: RegistroVenda, item: Map<string, ItemPlano>) => cheioDoRegistro(r, item.get(r.item_id))
const ehProduto = (r: RegistroVenda, item: Map<string, ItemPlano>) => item.get(r.item_id)?.natureza === 'produto'
const comissaoR = (r: RegistroVenda, item: Map<string, ItemPlano>) => comissaoDoRegistro(r, item.get(r.item_id))

function progresso(itens: ItemPlano[], doMes: { item_id: string; data: string }[], cfg: ConfigPlano | null, ate: string): ProgressoMes | null {
  const d = dinheiroDoMes(itens, doMes, cfg, ate)
  if (!d) return null
  return { ganho: d.ganho, meta: d.meta, nivel: d.nivel, faltamVendas: d.faltamVendas, pct: d.meta ? Math.min(100, Math.round((d.ganho / d.meta) * 100)) : 0 }
}

/** Bônus da meta: mesma conta da tela do barbeiro (comissão do mês ÷ meta do plano). */
function bonusDoMes(itens: ItemPlano[], doMes: RegistroVenda[], cfg: ConfigPlano | null, ate: string, bonus: BonusVendas | null): SituacaoBonusVendas | null {
  if (!bonus) return null
  const d = dinheiroDoMes(itens, doMes, cfg, ate)
  return d ? situacaoBonusVendas(bonus, d.ganho, d.meta) : null
}

/** Quem entra no painel de vendas: tem item ativo no plano ou vendeu no período. */
function quemTemPlano(colabs: ColabVendas[], itens: ItemPlano[], regs: RegistroVenda[]): ColabVendas[] {
  const comItem = new Set(itens.filter((i) => i.ativo).map((i) => i.colaborador_id))
  const vendeu = new Set(regs.map((r) => r.colaborador_id))
  return colabs.filter((c) => comItem.has(c.id) || vendeu.has(c.id))
}

/**
 * "Hoje" do plano de vendas (ou um dia anterior): total do dia, quem vendeu o
 * quê, o andamento do mês de cada um e a lista das vendas com a hora.
 * `regsMes` = vendas do mês do dia (o dia em si sai dele).
 */
export function montarVendasDia(
  colabs: ColabVendas[],
  itens: ItemPlano[],
  cfgs: ConfigPlano[],
  regsMes: RegistroVenda[],
  folgas: string[],
  dia: string,
  hora: (iso: string) => string,
): VendasDia {
  const mes = anoMesDe(dia)
  const ateDia = regsMes.filter((r) => anoMesDe(r.data) === mes && r.data <= dia)
  const doDia = ateDia.filter((r) => r.data === dia)
  const item = new Map(itens.map((i) => [i.id, i]))
  const nome = new Map(colabs.map((c) => [c.id, c.nome]))
  const emFolga = new Set(folgas)

  const barbeiros: BarbeiroDia[] = quemTemPlano(colabs, itens, ateDia).map((c) => {
    const meusItens = itens.filter((i) => i.colaborador_id === c.id)
    const hoje = doDia.filter((r) => r.colaborador_id === c.id)
    const noMes = ateDia.filter((r) => r.colaborador_id === c.id)
    const contagem = new Map<string, number>()
    for (const r of hoje) {
      const t = item.get(r.item_id)?.titulo ?? 'Serviço'
      contagem.set(t, (contagem.get(t) ?? 0) + 1)
    }
    const cfg = cfgs.find((x) => x.colaborador_id === c.id) ?? null
    return {
      id: c.id,
      nome: c.nome,
      foto_url: c.foto_url,
      avisos: c.avisos !== false,
      avisosMudos: c.avisosMudos === true,
      folga: emFolga.has(c.id),
      vendas: hoje.length,
      cheio: soma(hoje.map((r) => cheioR(r, item))),
      comissao: soma(hoje.map((r) => comissaoR(r, item))),
      servicos: Array.from(contagem.entries()).map(([titulo, n]) => ({ titulo, n })).sort((a, b) => b.n - a.n || a.titulo.localeCompare(b.titulo)),
      vendasMes: noMes.length,
      cheioMes: soma(noMes.map((r) => cheioR(r, item))),
      mes: progresso(meusItens.filter((i) => i.ativo), noMes, cfg, dia),
    }
  })
  barbeiros.sort((a, b) => b.cheio - a.cheio || b.vendas - a.vendas || a.nome.localeCompare(b.nome))

  const feed: VendaFeed[] = [...doDia]
    .sort((a, b) => (b.criado_em ?? '').localeCompare(a.criado_em ?? ''))
    .map((r) => {
      const i = item.get(r.item_id)
      return {
        id: r.id,
        hora: r.criado_em ? hora(r.criado_em) : '',
        colaboradorId: r.colaborador_id,
        colaborador: (nome.get(r.colaborador_id) ?? '').split(' ')[0],
        servico: i?.titulo ?? 'Serviço',
        cheio: cheioR(r, item),
        comissao: comissaoR(r, item),
        assinante: r.assinante === true,
      }
    })

  return {
    dia,
    estimado: ateDia.some((r) => !temValor(r) && (cheioR(r, item) > 0 || comissaoR(r, item) > 0)),
    total: {
      vendas: doDia.length,
      cheio: soma(barbeiros.map((b) => b.cheio)),
      comissao: soma(barbeiros.map((b) => b.comissao)),
      comissaoServicos: soma(doDia.filter((r) => !ehProduto(r, item)).map((r) => comissaoR(r, item))),
      comissaoProdutos: soma(doDia.filter((r) => ehProduto(r, item)).map((r) => comissaoR(r, item))),
    },
    totalMes: {
      vendas: ateDia.length,
      cheio: soma(barbeiros.map((b) => b.cheioMes)),
      comissao: soma(ateDia.map((r) => comissaoR(r, item))),
      comissaoServicos: soma(ateDia.filter((r) => !ehProduto(r, item)).map((r) => comissaoR(r, item))),
      comissaoProdutos: soma(ateDia.filter((r) => ehProduto(r, item)).map((r) => comissaoR(r, item))),
    },
    feed,
    barbeiros,
  }
}

export type BarbeiroMes = {
  id: string
  nome: string
  foto_url: string | null
  vendas: number
  cheio: number
  comissao: number
  mes: ProgressoMes | null
  servicos: ResumoVendaMes[]
  /** cada venda do mês (fechamento das comissões) */
  extrato: Extrato
  /** itens do plano dele (para o dono lançar uma venda esquecida) */
  itens: { id: string; titulo: string }[]
  /** bônus da meta do plano (se o dono ligou) */
  bonus: SituacaoBonusVendas | null
}

export type VendasMes = { anoMes: string; /** alguma venda antiga sem valor gravado */ estimado: boolean; total: { vendas: number; cheio: number; comissao: number }; barbeiros: BarbeiroMes[] }

/** "Mês" do plano de vendas: total e ranking por barbeiro, com cada serviço vs. a meta. */
export function montarVendasMes(colabs: ColabVendas[], itens: ItemPlano[], cfgs: ConfigPlano[], regs: RegistroVenda[], anoMes: string, ate: string, bonus: BonusVendas | null = null): VendasMes {
  const doMes = regs.filter((r) => anoMesDe(r.data) === anoMes && r.data <= ate)
  const item = new Map(itens.map((i) => [i.id, i]))
  const barbeiros: BarbeiroMes[] = quemTemPlano(colabs, itens, doMes).map((c) => {
    const meus = doMes.filter((r) => r.colaborador_id === c.id)
    const meusItens = itens.filter((i) => i.colaborador_id === c.id)
    const cfg = cfgs.find((x) => x.colaborador_id === c.id) ?? null
    return {
      id: c.id,
      nome: c.nome,
      foto_url: c.foto_url,
      vendas: meus.length,
      cheio: soma(meus.map((r) => cheioR(r, item))),
      comissao: soma(meus.map((r) => comissaoR(r, item))),
      mes: progresso(meusItens.filter((i) => i.ativo), meus, cfg, ate),
      servicos: resumoVendasMes(meusItens, meus, anoMes, ate),
      extrato: extratoDoMes(meusItens, meus, anoMes, ate),
      itens: meusItens.filter((i) => i.ativo).sort((a, b) => a.ordem - b.ordem || a.titulo.localeCompare(b.titulo)).map((i) => ({ id: i.id, titulo: i.titulo })),
      bonus: bonusDoMes(meusItens, meus, cfg, ate, bonus),
    }
  })
  barbeiros.sort((a, b) => b.cheio - a.cheio || b.vendas - a.vendas || a.nome.localeCompare(b.nome))
  return {
    anoMes,
    estimado: doMes.some((r) => !temValor(r) && (cheioR(r, item) > 0 || comissaoR(r, item) > 0)),
    total: { vendas: doMes.length, cheio: soma(barbeiros.map((b) => b.cheio)), comissao: soma(barbeiros.map((b) => b.comissao)) },
    barbeiros,
  }
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/**
 * Mensagem do fechamento das comissões de um barbeiro (WhatsApp): resumo por
 * item, total de vendas e a comissão a receber. `ate` = mês ainda aberto.
 */
export function textoFechamento(nome: string, anoMes: string, e: Extrato, ate?: string, bonus?: SituacaoBonusVendas | null): string {
  const linhas = [`💵 *Fechamento Extrafix · ${mesPorExtenso(anoMes)}*`, nome.trim()]
  if (ate) linhas.push(`(parcial, até ${dataCurta(ate)})`)
  linhas.push('')
  if (!e.vendas) linhas.push('Nenhuma venda marcada no mês.')
  for (const g of e.porItem) {
    const ass = g.assinantes ? ` (${g.assinantes} assinante${g.assinantes > 1 ? 's' : ''})` : ''
    linhas.push(`${g.titulo}: ${g.vendas} venda${g.vendas > 1 ? 's' : ''}${ass} → ${brl(g.comissao)}`)
  }
  if (e.vendas) {
    linhas.push('', `${e.vendas} venda${e.vendas > 1 ? 's' : ''} · ${brl(e.cheio)} vendidos`)
    if (e.produtos.vendas > 0) {
      linhas.push(`Comissão de serviços: ${e.estimado ? '≈ ' : ''}${brl(e.servicos.comissao)}`)
      linhas.push(`Comissão de produtos: ${brl(e.produtos.comissao)}`)
    }
    const pct = bonus ? ` (${bonus.pct.toLocaleString('pt-BR')}% da meta)` : ''
    if (!bonus?.atingido) linhas.push(`*Comissão a receber: ${e.estimado ? '≈ ' : ''}${brl(e.comissao)}*${pct}`)
    else {
      linhas.push(`Comissão: ${e.estimado ? '≈ ' : ''}${brl(e.comissao)}`)
      linhas.push(`🎁 Bônus da meta${pct}: ${bonus.atingido.premio}`)
      linhas.push(bonus.valor !== null ? `*Total a receber: ${e.estimado ? '≈ ' : ''}${brl(Math.round((e.comissao + bonus.valor) * 100) / 100)}*` : `*Total a receber: ${brl(e.comissao)} + ${bonus.atingido.premio}*`)
    }
  }
  return linhas.join('\n')
}
