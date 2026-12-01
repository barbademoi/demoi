import { categoriaDe, type CategoriaServico } from '@/lib/tarefix/planoVendasRegras'

/**
 * Frases prontas para o barbeiro oferecer cada extra na cadeira.
 *
 * Como foram escritas (boas práticas de venda de "add-on" em barbearia):
 *  - Olhar primeiro, oferecer depois: falar do que ele está vendo no cliente.
 *  - Benefício + preço + tempo, em uma frase curta. Cliente simples, papo simples.
 *  - Preço baixo dito com naturalidade ("é só R$ 15").
 *  - Pergunta fechada no fim ("faço?", "bora?") e a decisão fica com o cliente.
 *  - Momento certo: Lanbena no começo (age enquanto corta), hidratação na
 *    lavagem, depilação no fim com o espelho, selagem/limpeza para agendar.
 * Os lembretes de hora em hora vão alternando entre elas.
 */
export const FRASES: Record<Exclude<CategoriaServico, 'outro'>, string[]> = {
  depilacao: [
    'No fim do corte, com o espelho: “Quer que eu tire esses pelinhos do nariz? É 1 minutinho e sai só R$ 15. Faço?”',
    'Viu pelo saindo do nariz? “Deixa eu tirar esse pelinho do nariz pra fechar o visual? Rapidinho e baratinho, R$ 15.”',
    '“Corte novo e o nariz limpinho, aí fica completo. É só R$ 15 e não demora nada. Bora?”',
    '“Na cera sai tudo de uma vez e demora bem mais pra voltar do que na pinça. R$ 15, faço agora?”',
    'Para assinante: “Pra você que é assinante sai R$ 13,50. Tiro os pelinhos do nariz?”',
    '“Fim de ano tem foto toda hora. Tira o pelinho do nariz por R$ 15? Leva 1 minuto.”',
  ],
  lanbena: [
    'No começo, antes de lavar: “Vou passar uma Lanbena no seu nariz pra tirar os cravos enquanto eu corto? Não perde tempo nenhum e é só R$ 10.”',
    'Viu cravo no nariz? “Tá vendo esses pontinhos pretos? A Lanbena puxa tudo enquanto a gente corta. R$ 10. Coloco?”',
    '“É uma máscara que seca sozinha enquanto eu corto. No fim você tira e vê os cravos saindo. Só R$ 10, bora?”',
    'Para assinante: “Pra assinante sai R$ 9. Aplico a Lanbena no nariz enquanto corto?”',
    '“Combo rápido: Lanbena + tirar os pelinhos do nariz. Você sai com o rosto limpo e não fica nem um minuto a mais.”',
  ],
  lanbena_testa: [
    'Pele oleosa (brilho na testa)? “Sua testa tá com bastante oleosidade. Passo a Lanbena no nariz e na testa enquanto corto? Fica tudo limpo, R$ 18.”',
    '“A Lanbena no nariz e na testa limpa os cravos do rosto todo e não toma tempo: age enquanto eu corto. R$ 18. Faço?”',
    'Para assinante: “Pra assinante, nariz e testa sai R$ 16,20. Aproveita que já tá aqui?”',
    'Se ele aceitou só o nariz: “Quer pôr na testa também? Por mais R$ 8 você limpa o rosto todo.”',
  ],
  hidratacao: [
    'Na lavagem, passando a mão: “Seu cabelo tá ressecado. Faço uma hidratação agora? Fica macio e é só R$ 20.”',
    'Cabelo armado ou com frizz? “A hidratação térmica segura o volume e tira o frizz. R$ 20 e faço enquanto finalizo. Bora?”',
    '“Sol e piscina de fim de ano ressecam o cabelo. Uma hidratação de R$ 20 já deixa ele bem mais macio. Coloco?”',
    'Para assinante: “Pra assinante a hidratação sai R$ 18. Já que vou lavar, aplico?”',
    '“Passa a mão depois e sente a diferença. É rapidinho e baratinho, R$ 20. Faço?”',
  ],
  selagem: [
    'Cabelo grande, ondulado ou armado? “Já fez selagem? Tira o volume e o frizz e fica natural, não fica liso de chapinha.”',
    '“Se você briga com o cabelo de manhã, a selagem resolve por semanas. R$ 70. Quer que eu marque um horário?”',
    'Mostre no celular uma foto de antes e depois: “Olha esse cliente, o cabelo era parecido com o seu. Bora agendar o seu?”',
    'Para assinante: “Pra assinante a selagem sai R$ 63. Te encaixo esta semana?”',
    '“Passar o fim de ano com o cabelo alinhado, sem frizz, mesmo no calor. Quer agendar a selagem?”',
  ],
  limpeza: [
    'Rosto com cravo ou oleosidade? “Já fez limpeza de pele? Tira os cravos e o rosto fica outro. A partir de R$ 45. Quer agendar?”',
    '“Muito homem nunca fez e se surpreende. É relaxante e a pele fica lisinha. A partir de R$ 45, te encaixo?”',
    'Pelo encravado na barba? “A limpeza de pele ajuda muito com pelo encravado e espinha da barba. Bora marcar?”',
    '“Fim de ano é época de foto. Que tal uma limpeza de pele antes das festas? A partir de R$ 45.”',
    '“Deixo a limpeza de pele já marcada junto com o seu próximo corte? Você sai pronto pras festas.”',
  ],
}

/** Reforço diário de marketing (era uma meta; virou lembrete). */
export const FRASES_MARKETING: string[] = [
  '📸 Tire uma foto do cliente no espelho e poste com uma legenda agradecendo pela confiança.',
  '🎬 Grave 15 segundos do acabamento de um corte (antes e depois) e poste no story.',
  '💬 Peça para um cliente satisfeito marcar a barbearia no story dele.',
  '⭐ Peça uma avaliação no Google para o cliente que elogiou o corte hoje.',
  '🎥 Peça para o Brenno gravar ou editar uma mídia sua atendendo.',
  '📲 Poste um story mostrando um extra que você fez hoje (depilação, Lanbena, hidratação…).',
  '🔁 Reposte no seu perfil o story do cliente que marcou a barbearia.',
]

/** Frases prontas do serviço (só as do sistema; a dica do dono só vale para serviço fora da lista). */
export function frasesDoServico(titulo: string, dica?: string | null): string[] {
  const c = categoriaDe(titulo)
  if (c !== 'outro') return FRASES[c]
  return dica?.trim() ? [dica.trim()] : []
}

/** Escolhe uma frase alternando pelo número (ex.: hora do dia + dia do mês). */
export function fraseDaVez(lista: string[], n: number): string | null {
  return lista.length ? lista[Math.abs(n) % lista.length] : null
}
