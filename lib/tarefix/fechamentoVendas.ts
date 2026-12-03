import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { agoraSP, anoMesDe, dataCurta, mesPorExtenso } from '@/lib/tarefix/datas'
import { extrafixLiberado, ICONE_EXTRAFIX } from '@/lib/tarefix/extrafix'
import { alvosDoDono, enviar, inscricoesDosDonos, marcarEnviado, tiposLigados } from '@/lib/tarefix/push'
import { carregarVendasDia, carregarVendasMes } from '@/lib/tarefix/vendasPainel'

/**
 * EXTRAFIX · fechamento do dia no celular do dono, todo dia às 20h:
 * 1) quantos extras foram vendidos hoje e o valor total;
 * 2) o valor acumulado no mês.
 */
type Db = ReturnType<typeof createTarefixAdmin>

export const HORA_FECHAMENTO_VENDAS = 20 * 60 // 20:00 (SP)

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const num = (v: number) => (Math.round(v * 100) / 100).toFixed(2)
const img = (valor: number, legenda: string) => `/tarefix/api/push/valor?q=dono&v=${num(valor)}&s=${encodeURIComponent(legenda)}&d=3`

export type TotalVendas = { vendas: number; cheio: number }

/** Os dois avisos do fechamento (regra pura). */
export function avisosDoFechamento(dia: string, hoje: TotalVendas, mes: TotalVendas) {
  const nomeMes = mesPorExtenso(anoMesDe(dia)).split(' ')[0].toLowerCase()
  const extras = (n: number) => `${n} extra${n === 1 ? '' : 's'}`
  return {
    dia: {
      titulo: `📊 Fechamento de hoje · ${dataCurta(dia)}`,
      corpo: hoje.vendas > 0 ? `${extras(hoje.vendas)} vendido${hoje.vendas === 1 ? '' : 's'} · ${reais(hoje.cheio)}` : 'Nenhum extra vendido hoje.',
      imagem: hoje.cheio > 0 ? img(hoje.cheio, 'Fechamento de hoje') : undefined,
    },
    mes: {
      titulo: `📈 Acumulado de ${nomeMes}`,
      corpo: mes.vendas > 0 ? `${reais(mes.cheio)} em ${extras(mes.vendas)}` : `Nenhum extra vendido em ${nomeMes} ainda.`,
      imagem: mes.cheio > 0 ? img(mes.cheio, `Acumulado de ${nomeMes}`) : undefined,
    },
  }
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Manda o fechamento para o dono (o app Extrafix dele; se mudo, todos os aparelhos).
 * Uma vez por dia, a menos que `forcar`. Só para quem tem o Extrafix e um plano de vendas.
 */
export async function enviarFechamentoVendas(
  empresa: { id: string; push_tipos?: unknown; extrafix?: boolean | null; extrafix_ate?: string | null },
  opcoes: { forcar?: boolean; ref?: Date } = {},
  db: Db = createTarefixAdmin()
): Promise<{ enviado: boolean; motivo?: string; aparelhos?: number }> {
  if (!extrafixLiberado(empresa)) return { enviado: false, motivo: 'extrafix bloqueado' }
  if (!tiposLigados(empresa.push_tipos).extra && !opcoes.forcar) return { enviado: false, motivo: 'avisos de venda desligados' }
  const { count } = await db.from('plano_vendas_itens').select('*', { count: 'exact', head: true }).eq('empresa_id', empresa.id)
  if (!count) return { enviado: false, motivo: 'sem plano de vendas' }
  const alvos = alvosDoDono(await inscricoesDosDonos(empresa.id, db), 'extrafix')
  if (!alvos.length) return { enviado: false, motivo: 'dono sem notificações' }
  const hoje = agoraSP(opcoes.ref).data
  if (!opcoes.forcar && !(await marcarEnviado(`xf-fechamento:${empresa.id}:${hoje}`, empresa.id, db))) return { enviado: false, motivo: 'já enviado hoje' }

  const [dia, mes] = await Promise.all([carregarVendasDia(empresa.id, hoje), carregarVendasMes(empresa.id, anoMesDe(hoje), hoje)])
  const a = avisosDoFechamento(hoje, dia.total, mes.total)
  await db.from('avisos').insert({ empresa_id: empresa.id, tipo: 'geral', texto: `${a.dia.titulo}: ${a.dia.corpo} · ${a.mes.titulo}: ${a.mes.corpo}`, link: '/tarefix/painel/vendas', chave: `xf-fechamento:${hoje}:${Date.now()}` })
  const n = await enviar(alvos, { ...a.dia, icone: ICONE_EXTRAFIX, url: '/tarefix/painel/vendas', tag: `xf-fechamento-${hoje}` }, db)
  await esperar(1500)
  await enviar(alvos, { ...a.mes, icone: ICONE_EXTRAFIX, url: '/tarefix/painel/vendas/mes', tag: `xf-mes-${hoje}` }, db)
  return { enviado: n > 0, aparelhos: n }
}
