/**
 * Mensagem do dia do barbeiro, gerada pelo próprio sistema (sem IA paga).
 * Usa SOMENTE os números da tela: acumulado, metas, ritmo, dias e ranking.
 * Tom: direto, humano, sem exagero e sem emojis; no máximo 2 frases.
 * A variação vem da semente (barbeiro + dia), então a mensagem não muda
 * durante o dia e muda de um dia para o outro.
 */

export type DadosMensagem = {
  nome: string
  /** Acumulado no mês (comissão ou faturamento, conforme a barbearia). */
  valor: number
  /** 'comissão' ou 'faturamento' (minúsculo, para o meio da frase). */
  rotulo: 'comissão' | 'faturamento'
  bronze: number
  prata: number
  ouro: number
  /** R$ por dia já feito e R$ por dia necessário para a próxima meta. */
  ritmoAtual: number
  necessarioPorDia: number
  /** Dias de trabalho (ou úteis) que faltam no mês. */
  diasRestantes: number
  /** Posição no ranking (1 = primeiro); 0 ou inválido = não usa. */
  posicao: number
  totalBarbeiros: number
  /** Texto qualquer estável por barbeiro e dia (ex.: id + data). */
  semente: string
}

const real = (v: number) => `R$ ${Math.round(Math.max(0, v)).toLocaleString('pt-BR')}`

function escolher<T>(lista: T[], semente: string): T {
  let h = 0
  for (let i = 0; i < semente.length; i++) h = (h * 31 + semente.charCodeAt(i)) >>> 0
  return lista[h % lista.length]
}

export function gerarMensagemDiaria(d: DadosMensagem): string {
  const nome = (d.nome || '').trim().split(/\s+/)[0] || 'Parceiro'
  const v = Math.max(0, d.valor)
  const metas: [string, number][] = [
    ['Bronze', d.bronze],
    ['Prata', d.prata],
    ['Ouro', d.ouro],
  ]
  const temMeta = metas.some(([, m]) => m > 0)
  const proxima = metas.find(([, m]) => m > 0 && v < m)
  const ultimaBatida = [...metas].reverse().find(([, m]) => m > 0 && v >= m)
  const dias = Math.max(0, Math.round(d.diasRestantes))
  const porDia = Math.round(d.necessarioPorDia)
  const ritmo = Math.round(d.ritmoAtual)
  const rankingOk = d.posicao >= 1 && d.posicao <= d.totalBarbeiros && d.totalBarbeiros >= 2
  const ranking = !rankingOk ? null : d.posicao === 1 ? 'Você lidera a equipe este mês.' : `Hoje você está em ${d.posicao}º de ${d.totalBarbeiros} na equipe.`
  const s = d.semente

  // sem metas configuradas: só o acumulado
  if (!temMeta) {
    return escolher(
      [
        `${nome}, você soma ${real(v)} de ${d.rotulo} no mês até agora. Um atendimento bem feito de cada vez.`,
        `${real(v)} de ${d.rotulo} no mês, ${nome}. ${ranking ?? 'Cada cliente de hoje soma nesse número.'}`,
      ],
      s,
    )
  }

  // todas as metas batidas
  if (!proxima) {
    return escolher(
      [
        `${nome}, a meta ${ultimaBatida?.[0] ?? 'Ouro'} já foi batida com ${real(v)} de ${d.rotulo}. Daqui para a frente, tudo o que entrar é ganho a mais.`,
        `Meta ${ultimaBatida?.[0] ?? 'Ouro'} batida, ${nome}: ${real(v)} no mês. ${ranking ?? 'Mantenha o ritmo até o último dia.'}`,
      ],
      s,
    )
  }

  const [nivel, meta] = proxima
  const falta = meta - v
  const pct = Math.round((v / meta) * 100)

  // mês acabou (ou último dia) sem bater a próxima meta
  if (dias <= 0) {
    return escolher(
      [
        `${nome}, o mês fecha com ${real(v)} de ${d.rotulo}${ultimaBatida ? ` e a ${ultimaBatida[0]} garantida` : ''}. Para a ${nivel} faltaram ${real(falta)}: é a referência para começar o próximo mês mais forte.`,
        `Fechamento do mês: ${real(v)} de ${d.rotulo}, ${pct}% da ${nivel}, ${nome}. O próximo ciclo começa do zero, e os primeiros dias contam muito.`,
      ],
      s,
    )
  }

  // começo do mês, ainda sem nada lançado
  if (v <= 0) {
    return escolher(
      [
        `${nome}, mês novo e placar zerado: o primeiro atendimento de hoje já coloca você no jogo. Para a ${nivel} (${real(meta)}), a conta dá cerca de ${real(porDia)} por dia.`,
        `Começo de mês, ${nome}: a ${nivel} pede ${real(meta)}, em média ${real(porDia)} por dia de trabalho. Começar forte deixa o resto do mês mais leve.`,
      ],
      s,
    )
  }

  // reta final e perto da meta
  if (dias <= 4 && falta <= Math.max(porDia, 1) * dias) {
    return escolher(
      [
        `Reta final, ${nome}: faltam ${real(falta)} para a ${nivel}, cerca de ${real(porDia)} por dia nos ${dias === 1 ? 'próximo dia' : `próximos ${dias} dias`}. Dá para fechar.`,
        `${nome}, você já fez ${pct}% da ${nivel}. Faltam ${real(falta)} e ${dias === 1 ? '1 dia' : `${dias} dias`} de trabalho: cada atendimento agora pesa.`,
      ],
      s,
    )
  }

  // no ritmo ou acima
  if (porDia > 0 && ritmo >= porDia) {
    return escolher(
      [
        `${nome}, seu ritmo de ${real(ritmo)} por dia está acima do que a ${nivel} pede (${real(porDia)} por dia). Mantendo assim, a meta vem antes do fim do mês.`,
        `Você já tem ${pct}% da ${nivel}, ${nome}, e está no ritmo para bater. ${ranking ?? `Faltam ${real(falta)}.`}`,
        `${nome}, faltam ${real(falta)} para a ${nivel} e seu ritmo está bom: ${real(ritmo)} por dia. Siga assim.`,
      ],
      s,
    )
  }

  // abaixo do ritmo
  return escolher(
    [
      `${nome}, faltam ${real(falta)} para a ${nivel}: dá ${real(porDia)} por dia nos ${dias === 1 ? 'próximo dia' : `${dias} dias`} de trabalho que restam. Hoje seu ritmo está em ${real(ritmo)} por dia.`,
      `Você está com ${pct}% da ${nivel}, ${nome}. Para chegar, a média precisa subir para ${real(porDia)} por dia; um serviço extra por cliente já encurta essa conta.`,
      `${nome}, a ${nivel} está a ${real(falta)} de distância. ${ranking ?? `São ${real(porDia)} por dia até o fim do mês.`}`,
    ],
    s,
  )
}
