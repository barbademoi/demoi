/**
 * BARBERMETA 2.0 · os avisos agendados do dia (regra pura, sem banco).
 *
 * O agendador das 9h05 (Brasília) carrega o painel de cada barbearia com o
 * 2.0 e pergunta aqui o que mandar. Cada aviso tem um marco: o mesmo marco
 * nunca sai duas vezes para o mesmo destino (cadeado de push_enviadas).
 */
import type { Mensagem } from '@/lib/push/mensagens'
import type { PainelDono } from './dono'
import { avisoRetrospectiva } from './avisos'

export interface AvisoPlanejado {
  /** "barbeiro:<id>" ou "donos" (todos os aparelhos de dono da barbearia). */
  destino: string
  tipo: 'bm2-retro'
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

  // O resumo da manhã e o alerta de ritmo agora são mensagens do gerente
  // (lib/bm2/gerente.ts), que também vão para o celular.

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
