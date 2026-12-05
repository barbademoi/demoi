import { categoriaDe, type Categoria } from '@/lib/tarefix/planoVendasRegras'

/**
 * EXTRAFIX · frases prontas para o barbeiro oferecer cada extra na cadeira.
 *
 * Como foram escritas (pesquisa de venda consultiva em barbearia e salão):
 *  1. Observar antes de oferecer: falar do que ele está vendo no cliente
 *     ("notei", "tá vendo") ou perguntar da rotina ("o que você passa em casa?").
 *  2. Benefício + tempo + preço numa frase curta, o preço dito com naturalidade.
 *  3. Demonstrar no próprio cliente: usar o produto na finalização, mostrar no
 *     espelho, "passa a mão e sente".
 *  4. Fechar com duas opções positivas ("seco ou com brilho?", "agora ou no
 *     próximo corte?") em vez de "quer ou não quer?".
 *  5. Momento certo: máscara no começo (age enquanto corta), hidratação na
 *     lavagem, depilação e sobrancelha no espelho no fim, produto na
 *     finalização, serviço demorado = marcar horário.
 *  6. Ouviu "não"? Tudo bem, não insiste.
 *
 * {preco} = o preço que o dono cadastrou no catálogo · {nome} = o nome do item.
 * Sem preço cadastrado, as frases com {preco} ficam de fora.
 * Os lembretes de hora em hora vão alternando entre elas.
 */

/** O passo a passo que aparece para o barbeiro. */
export const COMO_OFERECER: string[] = [
  'Observe: fale do que você está vendo nele (pele, barba, cabelo).',
  'Diga o benefício, o tempo e o preço numa frase só.',
  'Mostre no espelho ou use o produto nele na finalização.',
  'Pergunte com duas opções: "faço agora ou no próximo corte?".',
  'Ouviu "não"? Tudo bem. Ofereça de novo só na próxima visita.',
]

export const FRASES: Record<Categoria, string[]> = {
  /* ------------------------------ serviços ------------------------------ */
  depilacao: [
    'No fim, com o espelho: “Quer que eu tire esses pelinhos do nariz na cera? É 1 minutinho e fecha o visual. Sai {preco}.”',
    'Viu pelo aparecendo: “Tem uns pelinhos do nariz aparecendo de frente. Tiro rapidinho? Fica bem mais limpo.”',
    '“Na cera sai pela raiz e demora muito mais pra voltar do que na tesourinha. Faço hoje? {preco}.”',
    '“Corte novo com o nariz limpinho é outro nível. Leva 1 minuto. Posso fazer?”',
    'Se ele tiver receio: “É um puxão rápido e pronto, dói menos do que parece. Quer testar?”',
    'Para quem faz barba: “Já que fiz a barba, tiro os pelinhos do nariz junto? Fica tudo alinhado.”',
  ],
  sobrancelha: [
    'No fim, com o espelho: “Quer que eu dê uma alinhada na sobrancelha? Só tiro os fios do meio e os soltos. Fica natural. {preco}.”',
    '“Sobrancelha limpa abre o olhar e combina com o corte. São 5 minutinhos. Faço?”',
    'Se ele tiver receio: “Fica natural: ninguém percebe que foi feita, só que você tá mais arrumado.”',
    'Com duas opções: “Prefere só limpar o meio ou alinhar a sobrancelha toda?”',
    '“Corte, barba e sobrancelha: você sai daqui pronto pra foto. Coloco a sobrancelha?”',
  ],
  lanbena: [
    'No começo, antes de cortar: “Vou passar a máscara no seu nariz enquanto eu corto? Seca sozinha e no fim você vê os cravos saindo. {preco}.”',
    'Viu cravo: “Tá vendo esses pontinhos pretos no nariz? A máscara puxa eles. Não toma tempo: age enquanto eu trabalho.”',
    '“É o extra mais rápido que tem: aplico agora e tiro no final. Bora?”',
    'Curiosidade: “Quer ver o que sai do seu nariz? A hora de tirar é a parte que a galera mais gosta.”',
    'Pele oleosa: “Pra pele oleosa é a melhor coisa: limpa os poros na hora. Sai {preco}.”',
    'Com duas opções: “Passo só no nariz ou no nariz e na testa?”',
  ],
  lanbena_testa: [
    'Brilho na testa: “Sua testa tá com bastante oleosidade. Passo a máscara no nariz e na testa enquanto corto? Fica tudo limpo. {preco}.”',
    '“Já que vou passar no nariz, passo na testa também? Limpa o rosto todo e não demora nada a mais.”',
    '“No nariz e na testa a diferença aparece na foto: pele sem brilho e sem cravo. Faço?”',
    'Se ele aceitou só o nariz: “Quer pôr na testa também? Aí você limpa o rosto todo de uma vez.”',
  ],
  hidratacao: [
    'Na lavagem, passando a mão: “Seu cabelo tá ressecado nas pontas. Já que vou lavar, aplico uma hidratação? Fica macio. {preco}.”',
    'Cabelo armado ou com frizz: “Esse frizz é falta de hidratação. Ela segura o volume e dá brilho. Faço enquanto finalizo?”',
    'Depois da lavagem: “Passa a mão e sente a diferença de onde eu hidratei. Quer no cabelo todo?”',
    '“Sol, cloro e água do mar ressecam o fio. Uma hidratação de {preco} devolve a maciez. Coloco?”',
    'Quem descolore ou alisa: “Cabelo com química precisa de hidratação pra não quebrar. Faço hoje pra proteger?”',
    'Com duas opções: “Faço a hidratação hoje ou já deixo marcada junto com o próximo corte?”',
  ],
  selagem: [
    'Cabelo volumoso ou com frizz: “Você briga com o cabelo de manhã? A selagem tira o volume e o frizz por semanas, e fica natural, não liso de chapinha.”',
    'Mostre no celular um antes e depois: “Olha esse cliente, o cabelo era parecido com o seu. Ficou assim. Quer ver um horário?”',
    '“Sai {preco} e dura semanas. É acordar e o cabelo já estar no lugar.”',
    'Com duas opções: “Te encaixo ainda nesta semana ou prefere a próxima?”',
    'Se ele achar demorado: “Leva um pouco mais, então eu marco num horário tranquilo pra você. Qual dia é melhor?”',
  ],
  limpeza: [
    'Rosto com cravo ou oleosidade: “Já fez limpeza de pele? Tira os cravos e a oleosidade, e o rosto fica outro. Sai {preco}. Quer marcar?”',
    '“Muito homem nunca fez e sai daqui querendo voltar: é relaxante e a pele fica lisinha.”',
    'Pelo encravado na barba: “A limpeza de pele ajuda muito com pelo encravado e espinha da barba. Bora marcar?”',
    'Com duas opções: “Prefere fazer junto com o próximo corte ou num dia separado?”',
    '“Tem casamento, formatura ou viagem chegando? A limpeza uns dias antes deixa a pele no ponto.”',
  ],
  barboterapia: [
    '“Já fez a barba com toalha quente? Abre os poros, a navalha desliza e não irrita. É o momento mais relaxante da semana. {preco}.”',
    'Pele vermelha depois de barbear: “Sua pele fica irritada depois da barba? Com a toalha quente e o óleo, isso some.”',
    '“Já que vou fazer a barba, faço a completa com toalha quente? Sai {preco}.”',
    'Com duas opções: “Faço a barba normal ou a completa, com toalha quente?”',
    'Cliente cansado: “Dia puxado? Dez minutos de toalha quente e você sai daqui novo.”',
  ],
  pigmentacao: [
    'Falhas na barba: “Essas falhas eu disfarço com pigmentação. A barba fica cheia, até na foto. Sai {preco}. Quer ver como fica?”',
    '“A pigmentação dá contorno e destaca o degradê. É rápido. Faço?”',
    'Fios brancos: “Quer disfarçar os fios brancos da barba? Fica natural, sem cara de pintado.”',
    'Com duas opções: “Faço só o contorno ou a barba toda?”',
  ],
  coloracao: [
    '“Já pensou em fazer um platinado ou umas luzes? Tá em alta e muda o visual. Quer ver umas fotos e marcar?”',
    'Com duas opções: “Prefere algo discreto, só umas luzes, ou mudar tudo?”',
    '“Sai {preco}. Precisa de um horário maior, então eu já deixo marcado pra você. Qual dia fica bom?”',
    'Antes de evento: “Quer chegar diferente no fim de semana? Dá tempo de fazer a cor antes.”',
  ],
  outro: [
    '“Hoje tá saindo muito {nome}. Quer aproveitar e fazer também? Sai {preco}.”',
    '“Já que você tá aqui, faço {nome} junto? Combina com o que a gente fez hoje.”',
    'Com duas opções: “Faço {nome} agora ou deixo marcado pro próximo corte?”',
    '“Recomendo {nome} pra você. Quer que eu faça hoje?”',
  ],

  /* ------------------------------ produtos ------------------------------ */
  pomada: [
    'Na finalização: “Finalizei com esta pomada. É ela que segura o penteado o dia todo. Quer levar pra fazer igual em casa? {preco}.”',
    'Pergunte da rotina: “O que você passa no cabelo em casa? Se não segura, esta aqui resolve.”',
    'Com duas opções: “Você prefere efeito seco, sem brilho, ou com brilho molhado?”',
    'Deixe ele sentir: “Passa a mão: segura sem ficar duro. É essa que eu usei em você.”',
    '“Um pouquinho já basta, então o pote dura bastante. Separo uma pra você?”',
  ],
  oleo: [
    'Barba que coça: “Essa coceira é a pele ressecada por baixo dos fios. O óleo hidrata e acaba com ela. {preco}.”',
    'Na finalização: “Passei o óleo na sua barba agora. Sente a maciez e o cheiro. Quer levar?”',
    'Barba crescendo: “Pra quem tá deixando crescer, o óleo deixa os fios macios e alinhados.”',
    'Com duas opções: “Quer levar só o óleo ou o óleo com o balm?”',
  ],
  balm: [
    'Barba armada: “Sua barba tá armando pra fora? O balm segura os fios no lugar e ainda hidrata. {preco}.”',
    'Na finalização: “Usei o balm pra modelar sua barba. É ele que deixa ela assim o dia todo. Quer levar?”',
    '“Fica no lugar sem pesar e sem brilho exagerado. Separo um?”',
  ],
  shampoo: [
    'Pergunte da rotina: “Com o que você lava o cabelo? Se fica ressecado, este aqui resolve.”',
    '“Shampoo comum resseca. Este limpa sem ressecar e o corte fica bonito por mais tempo. {preco}.”',
    'Barba: “Barba se lava com shampoo próprio: sabonete resseca e dá coceira.”',
    'Com duas opções: “Quer levar só o shampoo ou o kit com o condicionador?”',
  ],
  perfume: [
    'Depois de aplicar: “Gostou do cheiro? É este aqui. Quer levar? {preco}.”',
    'Presente: “É presente certeiro pra pai, namorado ou amigo. Quer que eu separe um?”',
    '“Fixa bem e dura o dia. Separo um pra você?”',
  ],
  produto: [
    '“Usei {nome} em você hoje. Quer levar pra manter o resultado em casa? Sai {preco}.”',
    'Pergunte da rotina: “O que você usa em casa? {nome} é o que eu indico pro seu caso.”',
    '“Muita gente leva {nome} pra manter o visual até o próximo corte. Separo um?”',
    'Presente: “{nome} é um ótimo presente. Quer que eu separe um?”',
  ],
}

/**
 * Dicas de venda curtas e gerais para o lembrete de hora em hora.
 * Não falam de um extra específico: cada barbearia cadastra os seus, e estas
 * valem para qualquer um. Base (pesquisa de upsell em barbearia/salão e de
 * persuasão em vendas): oferecer durante o serviço e não no caixa; recomendar
 * em vez de perguntar "quer?"; partir do que se vê no cliente; duas opções em
 * vez de sim/não; preço dito com segurança; uma oferta por visita; benefício
 * em vez de característica; mostrar no espelho; dar liberdade de dizer não;
 * prova social; não insistir; oferecer para todos.
 */
export const DICAS_VENDA: string[] = [
  'Ofereça durante o serviço, não na hora de pagar: na cadeira o cliente está relaxado e ouvindo você.',
  'Recomende em vez de perguntar. Troque “quer mais alguma coisa?” por “pra você eu recomendo isso aqui”.',
  'Comece pelo que você está vendo nele. Oferta que parte do cliente não soa como venda.',
  'Dê duas opções em vez de sim ou não: “faço agora ou deixo pro próximo corte?”.',
  'Diga o preço com naturalidade, sem pedir desculpa. Preço dito com segurança vende mais.',
  'Uma oferta por cliente basta. Várias de uma vez fazem ele dizer não para tudo.',
  'Fale do resultado, não do produto: “fica mais arrumado”, “dura mais”, “sai pronto pra foto”.',
  'Mostre no espelho. O cliente compra o que ele vê.',
  'Feche com “mas fica à vontade”. Dar liberdade de dizer não aumenta o sim.',
  'Ouviu um não? Agradeça e siga o atendimento. Quem não insiste ganha a próxima chance.',
  'Ofereça para todos, não só para quem parece que vai comprar. Você não sabe quem vai dizer sim.',
  'Pergunte da rotina: “o que você usa em casa?”. A resposta mostra o que oferecer.',
  'Chame o cliente pelo nome antes de recomendar. Atenção pessoal gera confiança.',
  'Use a prova social: “é o que mais sai aqui” deixa a decisão mais fácil.',
  'Ligue o extra ao que você já está fazendo: “já que vou lavar…”, “aproveitando a barba…”.',
  'Ofereça no começo do atendimento: dá tempo de fazer sem atrasar o próximo cliente.',
  'Elogie algo verdadeiro antes de oferecer. Quem se sente bem cuidado fica aberto a ouvir.',
  'Fale curto: uma frase com o benefício e o preço. Explicação longa parece que você está empurrando.',
  'Ofereça o que você mesmo usaria. O cliente sente a convicção na sua voz.',
  'Antes de ele ir embora, ofereça já marcar o próximo horário. É a venda mais fácil do dia.',
]

/** Textos do lembrete de hora em hora: a frase do dono (se tiver) e as dicas gerais. */
export function dicasDoLembrete(i: { dica?: string | null }): string[] {
  const propria = i.dica?.trim()
  return propria ? [propria, ...DICAS_VENDA] : DICAS_VENDA
}

/** Reforço diário de marketing (sem nomes de pessoas: vale para qualquer barbearia). */
export const FRASES_MARKETING: string[] = [
  '📸 Tire uma foto do cliente no espelho (com a autorização dele) e poste agradecendo pela confiança.',
  '🎬 Grave 15 segundos do antes e depois de um corte e poste no story.',
  '💬 Peça para um cliente satisfeito marcar a barbearia no story dele.',
  '⭐ Peça uma avaliação no Google para o cliente que elogiou o corte hoje.',
  '📲 Poste um story mostrando um extra que você fez hoje.',
  '🔁 Reposte no seu perfil o story do cliente que marcou a barbearia.',
  '🧴 Mostre no story o produto que você usou na finalização, com o preço.',
  '🗓️ Poste no story os horários que ainda estão livres amanhã.',
  '🤝 Antes do cliente ir embora, ofereça já marcar o próximo corte.',
  '💈 Grave um vídeo curto do seu degradê mais caprichado do dia.',
]

/** "R$ 15" ou "R$ 13,50". */
export function precoTexto(preco: number): string {
  return Number.isInteger(preco) ? `R$ ${preco}` : `R$ ${preco.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export type ItemFrase = { titulo: string; preco?: number | string | null; natureza?: 'servico' | 'produto' | null; dica?: string | null }

/**
 * Frases do item, já com o preço e o nome. A frase própria do dono (catálogo)
 * vem primeiro; depois as do Extrafix para aquele tipo de serviço ou produto.
 */
export function frasesDoItem(i: ItemFrase): string[] {
  const preco = Number(i.preco ?? 0)
  const temPreco = Number.isFinite(preco) && preco > 0
  const nome = i.titulo.trim()
  const base = FRASES[categoriaDe(nome, i.natureza ?? 'servico')]
  const prontas = base
    .filter((f) => temPreco || !f.includes('{preco}'))
    .map((f) => f.replaceAll('{nome}', nome.toLowerCase()).replaceAll('{preco}', temPreco ? precoTexto(preco) : ''))
  const propria = i.dica?.trim()
  return propria ? [propria, ...prontas] : prontas
}

/** Escolhe uma frase alternando pelo número (ex.: hora do dia + dia do mês). */
export function fraseDaVez(lista: string[], n: number): string | null {
  return lista.length ? lista[Math.abs(n) % lista.length] : null
}
