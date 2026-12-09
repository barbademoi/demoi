/**
 * BARBERMETA 2.0 · os avisos agendados do dia (regra pura, sem banco).
 *
 * O agendador das 9h05 (Brasília) carrega o painel de cada barbearia com o
 * 2.0 e pergunta aqui o que mandar. Cada aviso tem um marco: o mesmo marco
 * nunca sai duas vezes para o mesmo destino (cadeado de push_enviadas).
 */
import type { Mensagem } from '@/lib/push/mensagens'
import type { PainelDono } from './dono'
import { avisoRitmoManha, avisoAlertaRitmo, avisoRetrospectiva, atrasadosNoRitmo, janelaAlertaRitmo } from './avisos'

export interface AvisoPlanejado {
  /** "barbeiro:<id>" ou "donos" (todos os aparelhos de dono da barbearia). */
  destino: string
  tipo: 'bm2-ritmo' | 'bm2-alerta-ritmo' | 'bm2-retro'
  marco: string
  mensagem: Mensagem
}

/**
 * @param retro o mês que acabou de fechar e quem teve número nele (só nos 2
 *   primeiros dias do ciclo; null fora disso ou se o mês ficou vazio).
 */
export function avisosDoDia(p: PainelDono, retro: { mes: number; ano: number; barbeiros: string[] } | null): AvisoPlanejado[] {
  const out: AvisoPlanejado[] = []
  const cal = p.calendario
  if (cal.indiceHoje < 0) return out
  const diaDoCiclo = cal.indiceHoje + 1
  const hojeAberto = !!cal.dias[cal.indiceHoje]?.aberto

  // 1) De manhã, em dia de trabalho: quanto falta para a próxima faixa.
  if (hojeAberto) {
    for (const b of p.equipe) {
      const s = b.situacao
      if (!s.temMeta || !s.proxima || s.falta <= 0) continue
      if (b.trabalho.restantes <= 0 || b.porDia <= 0) continue
      out.push({
        destino: `barbeiro:${b.id}`,
        tipo: 'bm2-ritmo',
        marco: `bm2-ritmo:${cal.hojeIso}`,
        mensagem: avisoRitmoManha({ codigo: b.codigo, faixa: s.proxima.nome, falta: s.falta, porDia: b.porDia, diasRestantes: b.trabalho.restantes }),
      })
    }
  }

  // 2) Para o dono, uma vez por ciclo entre o 10º e o 20º dia: quem está atrás.
  if (janelaAlertaRitmo(diaDoCiclo)) {
    const atrasados = atrasadosNoRitmo(p.equipe.filter((b) => b.situacao.temMeta))
    if (atrasados.length > 0) {
      out.push({
        destino: 'donos',
        tipo: 'bm2-alerta-ritmo',
        marco: `bm2-alerta-ritmo:${p.ciclo.ano}-${p.ciclo.mes}`,
        mensagem: avisoAlertaRitmo(atrasados),
      })
    }
  }

  // 3) Nos 2 primeiros dias do ciclo: a retrospectiva do mês que fechou.
  if (retro && diaDoCiclo <= 2) {
    const m = `${retro.ano}-${retro.mes}`
    const marco = `bm2-retro:${m}`
    out.push({ destino: 'donos', tipo: 'bm2-retro', marco, mensagem: avisoRetrospectiva({ mes: retro.mes, url: `/v2/retrospectiva?m=${m}` }) })
    const teve = new Set(retro.barbeiros)
    for (const b of p.equipe) {
      if (!teve.has(b.id)) continue
      out.push({
        destino: `barbeiro:${b.id}`,
        tipo: 'bm2-retro',
        marco,
        mensagem: avisoRetrospectiva({ mes: retro.mes, url: `/b2/${encodeURIComponent(b.codigo)}/retrospectiva?m=${m}` }),
      })
    }
  }
  return out
}
