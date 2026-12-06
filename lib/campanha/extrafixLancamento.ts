import { faseDoLancamento } from '@/lib/tarefix/extrafixLancamento'

/**
 * CAMPANHA DO LANÇAMENTO DO EXTRAFIX POR NOTIFICAÇÃO (regras puras).
 *
 * Domingo e segunda (06 e 07/12), em horários fixos, uma notificação para os
 * donos que ainda não têm o Extrafix, no app que eles usam (BarberMeta e/ou
 * Tarefix). O ângulo: dezembro é o mês de mais movimento, e fazer a equipe
 * vender é papel do dono. Cada texto é da sua hora ("faltam 6 horas"), então
 * cada disparo só vale por pouco tempo depois do horário: se o agendador
 * falhar, a notificação não sai com a hora errada.
 */
export type Disparo = { marco: string; quando: string; titulo: string; corpo: string }

export const DISPAROS: Disparo[] = [
  {
    marco: 'xf-lanc-dom-11',
    quando: '2026-12-06T11:00:00-03:00',
    titulo: 'Dezembro é o mês que mais vende',
    corpo: 'Seus barbeiros oferecem os extras em todo atendimento? O Extrafix lembra cada um, com a frase pronta. R$ 67 só até segunda.',
  },
  {
    marco: 'xf-lanc-dom-15',
    quando: '2026-12-06T15:00:00-03:00',
    titulo: 'Extrafix a R$ 67 só até segunda',
    corpo: 'Fazer a equipe vender é papel do dono. Coloque o lembrete dos extras no celular de cada barbeiro e feche dezembro vendendo mais.',
  },
  {
    marco: 'xf-lanc-dom-20',
    quando: '2026-12-06T20:00:00-03:00',
    titulo: 'Amanhã, 8h30: implantação ao vivo',
    corpo: 'Garanta o Extrafix a R$ 67 até amanhã, 8h, e monte comigo, ao vivo, o plano de vendas de dezembro da sua equipe.',
  },
  {
    marco: 'xf-lanc-seg-07',
    quando: '2026-12-07T07:00:00-03:00',
    titulo: 'Último dia: Extrafix a R$ 67',
    corpo: 'Compre até 8h e faça a implantação ao vivo comigo às 8h30. Depois de hoje, R$ 97.',
  },
  {
    marco: 'xf-lanc-seg-12',
    quando: '2026-12-07T12:00:00-03:00',
    titulo: 'Último dia a R$ 67',
    corpo: 'Dezembro é o mês que mais vende: coloque cada barbeiro oferecendo os extras, com a frase pronta no celular. Até 23h59.',
  },
  {
    marco: 'xf-lanc-seg-18',
    quando: '2026-12-07T18:00:00-03:00',
    titulo: 'Faltam 6 horas: Extrafix a R$ 67',
    corpo: 'Às 23h59 o preço vai para R$ 97. Cada extra vendido em dezembro é mais dinheiro para a barbearia e para o barbeiro.',
  },
  {
    marco: 'xf-lanc-seg-22',
    quando: '2026-12-07T22:00:00-03:00',
    titulo: 'Últimas 2 horas a R$ 67',
    corpo: 'À meia-noite o Extrafix passa para R$ 97. Garanta agora e coloque sua equipe para vender mais em dezembro.',
  },
]

/** Quanto tempo depois do horário o disparo ainda vale (o agendador roda a cada 10 minutos). */
export const JANELA_MS = 40 * 60 * 1000

/** O disparo desta hora, ou null (fora dos horários ou com as vendas fechadas). */
export function disparoDaVez(agora: Date): Disparo | null {
  if (faseDoLancamento(agora) !== 'aberto') return null
  const t = agora.getTime()
  return DISPAROS.find((d) => {
    const h = new Date(d.quando).getTime()
    return t >= h && t < h + JANELA_MS
  }) ?? null
}

/** Para onde a notificação leva (o ?o= mede de onde veio a compra). */
export function linkDoDisparo(app: 'barbermeta' | 'tarefix'): string {
  return `/extrafix/comprar?o=push-${app}`
}

export const TAG_CAMPANHA = 'extrafix-lancamento'
export const TIPO_CAMPANHA = 'extrafix_lancamento'
