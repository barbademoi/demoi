import { createAdminClient } from './supabase/admin'
import { dataLocalStr } from './utils'
import { calcularRitmo } from './ritmo'
import type { MetaIndividual } from '@/types/database'
import { gerarMensagemDiaria } from './mensagemLocal'
import { baseEfetiva } from './rotuloValor'

interface Params {
  barbeiro_id: string
  nome: string
  comissao: number
  metaInd: MetaIndividual | null
  diasRestantes: number
  diasCorridos: number
  diasUteisRestantes: number
  diasUteisCorridos: number
  // Base "dias de trabalho" (null → usa dias úteis, comportamento legado)
  diasTrabalhoMes: number | null
  diasCorridosCiclo: number
  totalDiasCiclo: number
  posicaoRanking: number   // 1-based; 0 = não está no ranking este mês
  totalBarbeiros: number   // total de barbeiros ATIVOS da barbearia (não só quem lançou)
  // Modo da barbearia — define o rótulo do valor ("faturamento"/"comissão")
  modoMeta?: 'faturamento' | 'comissao' | 'ambos'
  baseMeta?: 'faturamento' | 'comissao'
}

export async function obterMensagemDiaria(params: Params): Promise<string | null> {
  const hoje = dataLocalStr()
  const supabase = createAdminClient()

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: cached } = await (supabase as any)
    .from('mensagens_ia')
    .select('mensagem')
    .eq('barbeiro_id', params.barbeiro_id)
    .eq('data', hoje)
    .single()

  if (cached?.mensagem) return cached.mensagem as string

  try {
    const { nome, comissao, metaInd, diasUteisRestantes, diasUteisCorridos, diasTrabalhoMes, diasCorridosCiclo, totalDiasCiclo, posicaoRanking, totalBarbeiros } = params

    const b = metaInd?.bronze_comm ?? 0
    const p = metaInd?.prata_comm  ?? 0
    const o = metaInd?.ouro_comm   ?? 0

    let proximaMeta = 0
    let proximaNivel = ''
    if (b > 0 && comissao < b) { proximaMeta = b; proximaNivel = 'Bronze' }
    else if (p > 0 && comissao < p) { proximaMeta = p; proximaNivel = 'Prata' }
    else if (o > 0 && comissao < o) { proximaMeta = o; proximaNivel = 'Ouro' }

    // Ritmo com base nos dias de trabalho do barbeiro (ou dias úteis se não
    // configurado). A "unidade de dia" muda conforme a base usada.
    const ritmo = calcularRitmo({
      comissao,
      metaFoco: proximaMeta,
      diasCorridosCiclo,
      totalDiasCiclo,
      diasTrabalhoMes,
      diasUteisCorridos,
      diasUteisRestantes,
    })
    const ritmoAtual = ritmo.ritmoAtual
    const necesarioPorDiaUtil = Math.round(ritmo.necessarioPorDia)

    // Só inclui ranking se o dado é confiável
    const rankingValido = posicaoRanking >= 1 && posicaoRanking <= totalBarbeiros && totalBarbeiros >= 2

    // Mensagem gerada pelo próprio sistema (sem IA paga): mesmos números da tela,
    // frases prontas que variam por barbeiro e por dia. Fica salva no banco
    // (mensagens_ia), uma por barbeiro por dia, como antes.
    const mensagem = gerarMensagemDiaria({
      nome,
      valor: comissao,
      rotulo: baseEfetiva(params.modoMeta, params.baseMeta) === 'faturamento' ? 'faturamento' : 'comissão',
      bronze: b,
      prata: p,
      ouro: o,
      ritmoAtual,
      necessarioPorDia: necesarioPorDiaUtil,
      diasRestantes: ritmo.usaDiasTrabalho ? ritmo.baseRestantes : diasUteisRestantes,
      posicao: rankingValido ? posicaoRanking : 0,
      totalBarbeiros,
      semente: `${params.barbeiro_id}:${hoje}`,
    })

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any).from('mensagens_ia').insert({
      barbeiro_id: params.barbeiro_id,
      data: hoje,
      mensagem,
    })

    return mensagem
  } catch (err) {
    console.error('[IA-MENSAGEM] Erro ao gerar mensagem:', err)
    return null
  }
}
