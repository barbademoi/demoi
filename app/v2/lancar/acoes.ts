'use server'

import { revalidatePath } from 'next/cache'
import { definirAcumuladoMes } from '@/app/dashboard/lancamento-diario/actions'
import { valorBase } from '@/lib/modoMeta'
import { quemEhDonoBm2 } from '@/lib/bm2/servidor'
import { lerFaixasDoMes, novasConquistas, textoConquista } from '@/lib/bm2/conquistasLancamento'
import { avisarConquistas } from '@/lib/bm2/avisosServidor'
import { aplicarExtrasPendentes } from '@/lib/bm2/turboServidor'
import { confirmarPartes, guardarPartesPendentes } from '@/lib/bm2/partesServidor'
import { NOME_TURBO } from '@/lib/bm2/nomesApps'
import { registrarCurvaDoArquivo } from '@/lib/fotoDoDia'
import { cicloDeData, hojeBrasil } from '@/lib/ciclo'
import type { DiarioBarbeiro } from '@/lib/bm2/arquivoPartes'

type Item = {
  barbeiro_id: string
  valor_faturamento: number | null
  valor_comissao: number | null
  numero_atendimentos: number
}

export type ResultadoSalvarV2 =
  | { error: string }
  | { ok: true; preservados: number; comemoracoes: string[] }

/**
 * Salva o lançamento do 2.0 pela MESMA ação do 1.0 (definirAcumuladoMes) e,
 * depois, vê quem subiu de faixa: vira a comemoração na tela e o aviso no
 * celular do barbeiro (só nos aparelhos que ativaram os avisos pelo 2.0).
 */
export async function salvarLancamentoV2(
  itens: Item[],
  faturamentoCasa: number,
  atendimentosCasa: number,
  mes: number,
  ano: number,
  /** Valor de cada dia que veio no arquivo do sistema (gráfico do mês). */
  diario?: DiarioBarbeiro[],
  /** Os números somaram no mês ("Do dia"): o relatório de alguns dias não vira a conta do mês. */
  somouDoDia = false,
): Promise<ResultadoSalvarV2> {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { error: quem.erro }
  const { db, barbearia: b } = quem

  const antes = await lerFaixasDoMes(db, b.id, mes, ano)
  const res = await definirAcumuladoMes(itens, faturamentoCasa, atendimentosCasa, mes, ano)
  if (res && 'error' in res && res.error) return { error: res.error }

  if (Array.isArray(diario) && diario.length > 0) {
    const diaFech = b.dia_fechamento ?? 1
    const ciclo = cicloDeData(new Date(ano, mes - 1, diaFech, 12, 0, 0), diaFech)
    await registrarCurvaDoArquivo(db, {
      barbeariaId: b.id,
      hoje: hojeBrasil(),
      cicloInicioIso: ciclo.inicioIso,
      cicloFimIso: ciclo.fimIso,
      curva: diario.map((d) => ({ barbeiroId: String(d.barbeiro_id), pontos: Array.isArray(d.pontos) ? d.pontos : [] })),
    })
  }

  // De onde vem o faturamento: a conta da última leitura do relatório vira a
  // do mês. Relatório de alguns dias ("Do dia") não troca a do mês inteiro.
  if (somouDoDia) {
    await guardarPartesPendentes(b.id, null).catch((e: unknown) => console.error('[bm2] partes do faturamento:', e))
  } else {
    const diaFech = b.dia_fechamento ?? 1
    const ciclo = cicloDeData(new Date(ano, mes - 1, diaFech, 12, 0, 0), diaFech)
    await confirmarPartes(b.id, mes, ano, { inicioIso: ciclo.inicioIso, fimIso: ciclo.fimIso })
      .catch((e: unknown) => console.error('[bm2] partes do faturamento:', e))
  }

  const depois = await lerFaixasDoMes(db, b.id, mes, ano)
  const conquistas = novasConquistas(antes, depois)

  let comemoracoes: string[] = []
  if (conquistas.length > 0) {
    const { data: nomesRaw } = await db.from('barbeiros').select('id, nome').eq('barbearia_id', b.id)
    const nomePor = new Map(((nomesRaw ?? []) as { id: string; nome: string }[]).map((x) => [x.id, x.nome]))
    comemoracoes = conquistas.map((c) => textoConquista(c, c.barbeiroId ? nomePor.get(c.barbeiroId) ?? null : null))
    await avisarConquistas({
      barbeariaId: b.id,
      mes,
      ano,
      rotuloBase: valorBase(b.modo_meta, b.base_meta) === 'faturamento' ? 'faturamento' : 'comissão',
      conquistas,
    })
  }

  // Turbo de Vendas: os extras do relatório viram vendas e pontos, e cada barbeiro recebe o aviso.
  const extras = await aplicarExtrasPendentes(b.id).catch((e: unknown) => {
    console.error('[turbo] extras do lançamento:', e)
    return null
  })
  if (extras && (extras.barbeiros > 0 || extras.acertadas > 0)) {
    const partes: string[] = []
    if (extras.novas > 0) partes.push(`${extras.novas} ${extras.novas === 1 ? 'venda de extra entrou' : 'vendas de extras entraram'}`)
    if (extras.tiradas > 0) partes.push(`${extras.tiradas} ${extras.tiradas === 1 ? 'saiu porque não está' : 'saíram porque não estão'} no relatório`)
    const valores = extras.acertadas > 0
      ? ` ${extras.acertadas} ${extras.acertadas === 1 ? 'venda ficou' : 'vendas ficaram'} com o valor e a comissão do relatório.`
      : ''
    const quem = extras.barbeiros > 0 ? ` e ${extras.barbeiros} ${extras.barbeiros === 1 ? 'barbeiro recebeu' : 'barbeiros receberam'} o aviso no celular` : ''
    comemoracoes = [
      ...comemoracoes,
      partes.length
        ? `🚀 ${NOME_TURBO} conferido com o relatório: ${partes.join(' e ')}. Os pontos da campanha acertaram${quem}.${valores}`
        : `🚀 ${NOME_TURBO} conferido com o relatório: os pontos da campanha acertaram com as vendas${quem}.${valores}`,
    ]
  }

  revalidatePath('/v2')
  revalidatePath('/v2/equipe')
  return { ok: true, preservados: (res as { preservados?: number })?.preservados ?? 0, comemoracoes }
}
