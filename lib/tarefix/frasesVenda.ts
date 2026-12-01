import { categoriaDe, type CategoriaServico } from '@/lib/tarefix/planoVendasRegras'

/**
 * Frases prontas para o barbeiro oferecer cada extra na cadeira.
 * Princípios: falar do BENEFÍCIO (não do preço), usar o que ele está vendo
 * no cliente, oferecer na hora certa (começo ou durante o corte), pergunta
 * fechada e curta ("bora?", "posso fazer?"), e mostrar que é rápido.
 * Os lembretes de hora em hora vão alternando entre elas.
 */
export const FRASES: Record<Exclude<CategoriaServico, 'outro'>, string[]> = {
  depilacao: [
    'Repare no nariz enquanto corta. Viu pelo aparecendo? “Vou dar aquele acabamento no nariz também? Leva 1 minutinho e fica muito mais limpo.”',
    '“Já que o corte vai ficar no capricho, bora tirar esses pelinhos do nariz? É rapidinho e faz diferença na foto.”',
    'Ofereça no fim, com o espelho na mão: “Pra fechar com chave de ouro, faço a depilação do nariz? Não dói como pinça, é bem rápido.”',
    '“Muita gente nem repara, mas o pelo do nariz é a primeira coisa que aparece de perto. Tiro pra você hoje?”',
    'Mostre que é rápido e prático: “Com a cera sai tudo de uma vez e demora bem mais pra voltar. Posso fazer?”',
    '“Vai ter festa de fim de ano? Deixa o nariz limpinho também, aí o visual fica completo.”',
  ],
  lanbena: [
    'Ofereça no começo, antes de molhar o cabelo: “Enquanto a gente corta, aplico uma Lanbena no nariz pra limpar os cravos? Não toma tempo nenhum.”',
    '“Tá vendo esses pontinhos pretos no nariz? A Lanbena puxa tudo enquanto eu corto o seu cabelo. Bora testar?”',
    '“É tipo uma máscara que seca enquanto a gente conversa. No fim você tira e vê os cravos saindo. Fica bem limpo.”',
    'Se o cliente tiver pele oleosa: “Sua pele tá com bastante oleosidade aqui no nariz e na testa, a Lanbena ajuda muito. Coloco pra você?”',
    '“Combo rápido: Lanbena + depilação do nariz e você sai daqui com o rosto renovado, sem ficar nem um minuto a mais.”',
    '“Fim de ano tem foto toda hora. Uma limpeza rápida no nariz enquanto corta faz diferença. Posso aplicar?”',
  ],
  hidratacao: [
    'Passe a mão no cabelo: “Seu cabelo tá meio ressecado, quer fazer uma hidratação térmica? Ela controla o volume e o frizz.”',
    '“Sol, piscina e praia de fim de ano ressecam o cabelo. Uma hidratação agora deixa ele macio e mais fácil de pentear.”',
    '“A hidratação térmica entra no lugar do creme e não atrasa nada: deixo agir enquanto finalizo o corte. Bora?”',
    'Ofereça na lavagem: “Já que vou lavar, posso aplicar a hidratação? Você vai sentir a diferença na hora de passar a mão.”',
    '“Se o seu cabelo armar muito durante o dia, a hidratação ajuda a assentar. Faço hoje pra você ver?”',
    '“Corte novo com cabelo hidratado fica outro nível. Fecho o serviço com uma hidratação?”',
  ],
  selagem: [
    'Para cabelo com 3 dedos ou mais, ondulado ou com volume: “Já pensou em fazer uma selagem? Tira o volume e o frizz e fica 100% natural.”',
    '“A selagem não alisa como progressiva: só deixa o cabelo alinhado e fácil de arrumar de manhã. Quer que eu te explique?”',
    '“Se você perde tempo arrumando o cabelo todo dia, a selagem resolve. Dura semanas. Quer marcar um horário pra fazer?”',
    'Mostre uma foto de antes e depois no celular: “Olha como ficou o cabelo desse cliente, parecido com o seu. Bora agendar a sua?”',
    '“Fim de ano com o cabelo alinhado, sem frizz, mesmo com calor. A selagem é perfeita pra isso. Te encaixo esta semana?”',
  ],
  limpeza: [
    '“Sua pele tá com bastante cravo e oleosidade. Já fez limpeza de pele? Sai daqui com o rosto renovado.”',
    '“Fim de ano é época de foto: uma limpeza de pele agora deixa o rosto limpo e com outra cara. Quer agendar?”',
    '“Muito homem nunca fez e se surpreende com o resultado. É relaxante e a pele fica bem mais lisa. Posso te encaixar?”',
    'Se a barba coça ou tem pelo encravado: “A limpeza de pele ajuda muito com pelo encravado e espinha da barba. Bora marcar?”',
    '“Que tal deixar a limpeza de pele já agendada pro seu próximo corte? Você sai pronto pras festas.”',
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

/** Frases para o serviço (a dica que o dono escreveu vem primeiro). */
export function frasesDoServico(titulo: string, dica?: string | null): string[] {
  const c = categoriaDe(titulo)
  const base = c === 'outro' ? [] : FRASES[c]
  return [...(dica?.trim() ? [dica.trim()] : []), ...base]
}

/** Escolhe uma frase alternando pelo número (ex.: hora do dia + dia do mês). */
export function fraseDaVez(lista: string[], n: number): string | null {
  return lista.length ? lista[Math.abs(n) % lista.length] : null
}
