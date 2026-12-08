/**
 * DEPOIMENTO PREMIADO · regras puras (sem banco, sem React).
 *
 * Qualquer conta logada no BarberMeta, no Tarefix ou no Extrafix escreve um
 * depoimento guiado, de dentro do app. O admin escolhe os 10 melhores na
 * Demôi Fire e cada escolhido ganha 1 ano do app que pediu: +1 ano de um que
 * já tem ou um app novo.
 *
 * O que torna um depoimento útil para vender é o antes e depois com fatos:
 * como era, a dúvida que quase impediu a compra, como usa no dia a dia, o
 * resultado com números e para quem indicaria. As perguntas seguem essa
 * ordem, e o medidor de força empurra para números, prazos e detalhes, em vez
 * de "app muito bom, me ajudou muito".
 */

export type AppDepoimento = 'barbermeta' | 'tarefix' | 'extrafix'
export const APPS_DEPOIMENTO: AppDepoimento[] = ['barbermeta', 'tarefix', 'extrafix']
export const NOME: Record<AppDepoimento, string> = { barbermeta: 'BarberMeta', tarefix: 'Tarefix', extrafix: 'Extrafix' }

/** Quantos depoimentos serão premiados. Com as 10 vagas preenchidas, a campanha fecha sozinha. */
export const VAGAS = 10
/** Desligar aqui tira o popup e o item do menu dos 3 apps (a página passa a dizer "encerrado"). */
export const CAMPANHA_ATIVA = true

export const CARGOS = ['Dono', 'Sócio', 'Gerente', 'Barbeiro', 'Recepção'] as const
export const TEMPOS_DE_USO = ['Menos de 1 mês', '1 a 3 meses', '3 a 6 meses', '6 meses a 1 ano', 'Mais de 1 ano'] as const

export type CampoTexto = 'antes' | 'duvida' | 'como_usa' | 'resultado' | 'recomenda'

export type Pergunta = {
  campo: CampoTexto
  titulo: string
  ajuda: string
  /** abaixo disso não envia */
  minimo: number
  /** a partir daqui o campo conta inteiro no medidor */
  ideal: number
  /** a dica do medidor quando o campo está curto */
  dica: string
  maximo: number
}

export const PERGUNTAS: Pergunta[] = [
  {
    campo: 'antes',
    dica: 'Conte mais sobre como era antes: o problema, com detalhes.',
    titulo: '1. Como era a sua barbearia antes do app?',
    ajuda: 'O problema que você tinha, com detalhes. Quem lê precisa se enxergar aqui.',
    minimo: 60,
    ideal: 160,
    maximo: 1500,
  },
  {
    campo: 'duvida',
    dica: 'Conte mais sobre a dúvida que você tinha antes de começar.',
    titulo: '2. O que quase fez você não começar?',
    ajuda: 'A dúvida ou o medo antes de comprar. Isso ajuda quem está na mesma dúvida hoje.',
    minimo: 25,
    ideal: 80,
    maximo: 1000,
  },
  {
    campo: 'como_usa',
    dica: 'Conte mais sobre a rotina: quando usa, quanto tempo leva, quem participa.',
    titulo: '3. Como você usa no dia a dia?',
    ajuda: 'A rotina de verdade: quando, quanto tempo leva, quem participa.',
    minimo: 60,
    ideal: 160,
    maximo: 1500,
  },
  {
    campo: 'resultado',
    dica: 'Conte mais sobre o resultado: o que mudou na equipe e no caixa.',
    titulo: '4. O que mudou? Coloque números.',
    ajuda: 'Antes e depois, com R$, %, quantidade e em quanto tempo. É a parte mais importante.',
    minimo: 60,
    ideal: 160,
    maximo: 1500,
  },
  {
    campo: 'recomenda',
    dica: 'Diga para que tipo de barbearia você indicaria e por quê.',
    titulo: '5. Para quem você indicaria e por quê?',
    ajuda: 'Que tipo de barbearia ou dono mais ganharia com o app.',
    minimo: 30,
    ideal: 100,
    maximo: 1000,
  },
]

/** Os exemplos (placeholder) de cada pergunta, no tom do app em que a pessoa está. */
export const EXEMPLOS: Record<AppDepoimento, Record<CampoTexto, string>> = {
  barbermeta: {
    antes: 'Eu só sabia quanto cada barbeiro tinha faturado no fim do mês, quando já não dava para fazer nada. A meta ficava num caderno e ninguém olhava.',
    duvida: 'Achei que ia dar trabalho lançar todo dia e que a equipe não ia levar o ranking a sério.',
    como_usa: 'Lanço os números às 21h, leva 3 minutos. Na segunda de manhã mostro o ranking na reunião e cada barbeiro vê quanto falta para a meta.',
    resultado: 'Em 3 meses o ticket médio foi de R$ 48 para R$ 57. Dois barbeiros bateram a meta pela primeira vez e a equipe passou a me cobrar o ranking.',
    recomenda: 'Para quem tem 3 ou mais barbeiros e sente que a equipe trabalha sem saber onde quer chegar no mês.',
  },
  tarefix: {
    antes: 'Eu chegava e a barbearia não estava pronta: bancada suja, toalha faltando, produto acabado. Eu cobrava no grupo e cada um dizia que era do outro.',
    duvida: 'Achei que a equipe ia achar chato mandar foto de tarefa e que eu ia ter mais uma coisa para olhar.',
    como_usa: 'Cada um recebe as tarefas do dia no celular com horário. A limpeza da bancada vai com foto. Eu olho o painel às 10h e às 18h, leva 2 minutos.',
    resultado: 'No primeiro mês parei de cobrar no grupo. A abertura fica pronta 15 minutos antes do primeiro cliente e o bônus de 90% das tarefas virou disputa.',
    recomenda: 'Para o dono que vive repetindo as mesmas cobranças e quer a barbearia funcionando mesmo quando não está lá.',
  },
  extrafix: {
    antes: 'Os barbeiros quase não ofereciam produto nem o clube. Tinha mês em que a barbearia vendia 15 pomadas para mais de 600 atendimentos.',
    duvida: 'Fiquei com medo de a equipe achar que era pressão para empurrar produto no cliente.',
    como_usa: 'Cada barbeiro vê a meta de vendas do dia e quanto já ganhou de comissão. Quando vende, toca o som no celular. Na sexta eu mostro quem mais vendeu.',
    resultado: 'Em 6 semanas as pomadas foram de 18 para 47 por mês e o clube ganhou 12 assinantes. Um barbeiro tirou R$ 380 a mais de comissão no mês.',
    recomenda: 'Para quem tem produto parado na prateleira e equipe que atende bem, mas não oferece nada.',
  },
}

/** Um depoimento fraco e um forte, lado a lado, para mostrar o que é pedido. */
export const EXEMPLO_FRACO = 'App muito bom, me ajudou muito, recomendo!'
export const EXEMPLO_FORTE: Record<AppDepoimento, string> = {
  barbermeta: 'Antes eu só sabia o faturamento de cada barbeiro no fim do mês. Hoje lanço os números às 21h em 3 minutos e mostro o ranking na segunda. Em 3 meses o ticket médio foi de R$ 48 para R$ 57 e dois barbeiros bateram a meta pela primeira vez.',
  tarefix: 'Eu chegava e a barbearia não estava pronta. Hoje cada um recebe as tarefas no celular, com horário e foto da bancada limpa. No primeiro mês parei de cobrar no grupo e a abertura fica pronta 15 minutos antes do primeiro cliente.',
  extrafix: 'A equipe quase não oferecia produto. Com a meta de vendas do dia e a comissão na tela, em 6 semanas as pomadas foram de 18 para 47 por mês e o clube ganhou 12 assinantes.',
}

export type Respostas = Record<CampoTexto, string>

export type Avaliacao = {
  pontos: number
  nivel: 'fraco' | 'bom' | 'forte'
  /** até 3 dicas do que mais aumenta a força agora */
  dicas: string[]
  /** campos ainda abaixo do mínimo para enviar */
  faltando: CampoTexto[]
}

const limpo = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()
const palavras = (s: string) => (limpo(s) ? limpo(s).split(' ').length : 0)
const TEM_NUMERO = /\d|r\$|%/i
const NUMERO_POR_EXTENSO = /\b(dobr(ou|ei|amos|aram)|tripl(icou|iquei)|o dobro|metade|dez vezes)\b/i
const TEM_PRAZO = /\b(dias?|semanas?|m[eê]s|meses|anos?|primeira semana|primeiro m[eê]s)\b/i
const GENERICO = /^(o )?(app|aplicativo|sistema)?\s*(é |e )?(muito )?(bom|ótimo|otimo|top|excelente|show|maravilhoso|perfeito|recomendo|me ajudou( muito)?)([.! ]|,)*(recomendo|me ajudou( muito)?)?[.! ]*$/i

/** Medidor de força: 0 a 100. Pesa o que faz um depoimento vender. */
export function avaliarDepoimento(r: Partial<Respostas>): Avaliacao {
  let pontos = 0
  const faltando: CampoTexto[] = []
  const curtos: Pergunta[] = []
  let genericos = 0
  for (const p of PERGUNTAS) {
    const t = limpo(r[p.campo])
    if (t.length < p.minimo) faltando.push(p.campo)
    if (t.length < p.ideal) curtos.push(p)
    // completude: 8 pontos por pergunta (40)
    pontos += 8 * Math.min(1, t.length / p.ideal)
    if (t && GENERICO.test(t)) genericos++
  }
  const resultado = limpo(r.resultado)
  const tudo = PERGUNTAS.map((p) => limpo(r[p.campo])).join(' ')
  // números no resultado (20)
  const numeroNoResultado = TEM_NUMERO.test(resultado)
  if (numeroNoResultado) pontos += 20
  else if (NUMERO_POR_EXTENSO.test(resultado)) pontos += 12
  // fatos concretos no resto (10): horário, minutos, tamanho da equipe…
  if (TEM_NUMERO.test(`${limpo(r.antes)} ${limpo(r.como_usa)} ${limpo(r.duvida)}`)) pontos += 10
  // em quanto tempo (10)
  const temPrazo = TEM_PRAZO.test(tudo)
  if (temPrazo) pontos += 10
  // tamanho total (20): de 60 a 220 palavras
  pontos += 20 * Math.max(0, Math.min(1, (palavras(tudo) - 60) / 160))
  pontos -= genericos * 15
  pontos = Math.max(0, Math.min(100, Math.round(pontos)))

  const dicas: string[] = []
  if (genericos) dicas.push('Troque frases como "muito bom" por um fato: o que aconteceu, com quem e quando.')
  if (!numeroNoResultado) dicas.push('Coloque números no resultado: quanto era antes e quanto ficou (R$, %, quantidade).')
  if (!temPrazo) dicas.push('Diga em quanto tempo: "em 2 meses", "na primeira semana"…')
  for (const p of curtos) {
    if (dicas.length >= 3) break
    dicas.push(p.dica)
  }
  const nivel = pontos >= 75 ? 'forte' : pontos >= 45 ? 'bom' : 'fraco'
  return { pontos, nivel, dicas: dicas.slice(0, 3), faltando }
}

// ── o prêmio ────────────────────────────────────────────────────────────────

/** Como a conta está em cada app, para saber o que o prêmio vira. */
export type SituacaoApp = 'nao-tem' | 'com-prazo' | 'sem-prazo'
export type OpcaoPremio = { app: AppDepoimento; pode: boolean; titulo: string; texto: string }

export function opcoesDePremio(s: Record<AppDepoimento, SituacaoApp>): OpcaoPremio[] {
  return APPS_DEPOIMENTO.map((app) => {
    const nome = NOME[app]
    if (s[app] === 'sem-prazo') return { app, pode: false, titulo: nome, texto: 'Você já tem sem prazo de validade' }
    if (s[app] === 'com-prazo') return { app, pode: true, titulo: `+1 ano de ${nome}`, texto: 'Soma 1 ano na sua validade' }
    return { app, pode: true, titulo: `${nome} por 1 ano`, texto: 'App novo na sua conta, com o mesmo login' }
  })
}

// ── validação do envio ──────────────────────────────────────────────────────

export type EntradaDepoimento = Respostas & {
  nome: string
  barbearia: string
  cidade: string
  cargo: string
  equipe: string | number | null
  tempo_de_uso: string
  whatsapp: string
  instagram: string
  sobre: string[]
  premio_app: string
  autoriza_uso: boolean
  topa_video: boolean
}

export type Depoimento = Respostas & {
  nome: string
  barbearia: string
  cidade: string
  cargo: string
  equipe: number | null
  tempo_de_uso: string
  whatsapp: string
  instagram: string | null
  sobre: AppDepoimento[]
  premio_app: AppDepoimento
  autoriza_uso: true
  topa_video: boolean
  forca: number
}

const ehApp = (x: unknown): x is AppDepoimento => APPS_DEPOIMENTO.includes(x as AppDepoimento)

/** Confere tudo (o servidor chama de novo) e devolve a linha pronta ou o primeiro erro. */
export function validarDepoimento(e: Partial<EntradaDepoimento>, situacao?: Record<AppDepoimento, SituacaoApp>): { ok: true; d: Depoimento } | { ok: false; erro: string } {
  const nome = limpo(e.nome).slice(0, 80)
  const barbearia = limpo(e.barbearia).slice(0, 80)
  const cidade = limpo(e.cidade).slice(0, 80)
  const cargo = limpo(e.cargo).slice(0, 40)
  const tempo = limpo(e.tempo_de_uso).slice(0, 40)
  const zap = String(e.whatsapp ?? '').replace(/\D/g, '').slice(0, 15)
  const insta = limpo(e.instagram).replace(/^@+/, '').replace(/[^\w.]/g, '').slice(0, 30)
  const equipeNum = e.equipe === '' || e.equipe === null || e.equipe === undefined ? null : Math.round(Number(e.equipe))
  const sobre = Array.from(new Set((e.sobre ?? []).filter(ehApp)))
  if (nome.length < 2) return { ok: false, erro: 'Escreva o seu nome.' }
  if (barbearia.length < 2) return { ok: false, erro: 'Escreva o nome da barbearia.' }
  if (cidade.length < 2) return { ok: false, erro: 'Escreva a cidade e o estado.' }
  if (!CARGOS.includes(cargo as (typeof CARGOS)[number])) return { ok: false, erro: 'Escolha a sua função na barbearia.' }
  if (equipeNum !== null && (!Number.isFinite(equipeNum) || equipeNum < 0 || equipeNum > 500)) return { ok: false, erro: 'Confira o número de barbeiros.' }
  if (!TEMPOS_DE_USO.includes(tempo as (typeof TEMPOS_DE_USO)[number])) return { ok: false, erro: 'Escolha há quanto tempo você usa.' }
  if (zap.length < 10) return { ok: false, erro: 'Coloque o seu WhatsApp com DDD (é por ele que avisamos quem ganhou).' }
  if (!sobre.length) return { ok: false, erro: 'Marque sobre qual app é o seu depoimento.' }
  const respostas = {} as Respostas
  for (const p of PERGUNTAS) {
    const t = String(e[p.campo] ?? '').trim().replace(/\n{3,}/g, '\n\n').slice(0, p.maximo)
    if (limpo(t).length < p.minimo) return { ok: false, erro: `Conte um pouco mais na pergunta ${p.titulo.split('.')[0]} (mínimo de ${p.minimo} letras).` }
    respostas[p.campo] = t
  }
  if (!ehApp(e.premio_app)) return { ok: false, erro: 'Escolha o app que você quer ganhar.' }
  if (situacao && situacao[e.premio_app] === 'sem-prazo') return { ok: false, erro: `Você já tem o ${NOME[e.premio_app]} sem prazo. Escolha outro app de prêmio.` }
  if (e.autoriza_uso !== true) return { ok: false, erro: 'Para participar, marque a autorização de uso do depoimento.' }
  const forca = avaliarDepoimento(respostas).pontos
  return {
    ok: true,
    d: { ...respostas, nome, barbearia, cidade, cargo, equipe: equipeNum, tempo_de_uso: tempo, whatsapp: zap, instagram: insta || null, sobre, premio_app: e.premio_app, autoriza_uso: true, topa_video: e.topa_video === true, forca },
  }
}

// ── para o admin ────────────────────────────────────────────────────────────

const listaDeApps = (a: AppDepoimento[]) => {
  const n = a.map((x) => NOME[x])
  return n.length > 1 ? `${n.slice(0, -1).join(', ')} e ${n[n.length - 1]}` : n[0] ?? ''
}

/** O depoimento organizado para colar numa página de venda, num anúncio ou num post. */
export function textoParaVenda(d: Pick<Depoimento, CampoTexto | 'nome' | 'cargo' | 'barbearia' | 'cidade' | 'equipe' | 'tempo_de_uso' | 'sobre'>): string {
  const quem = `${d.nome}, ${d.cargo.toLowerCase()} da ${d.barbearia} (${d.cidade})`
  const equipe = d.equipe ? ` · ${d.equipe} barbeiro${d.equipe === 1 ? '' : 's'}` : ''
  return [
    `${quem}${equipe}`,
    `Usa ${listaDeApps(d.sobre)} · ${d.tempo_de_uso.toLowerCase()}`,
    '',
    `ANTES: ${d.antes}`,
    `A DÚVIDA: ${d.duvida}`,
    `NO DIA A DIA: ${d.como_usa}`,
    `RESULTADO: ${d.resultado}`,
    `INDICA PARA: ${d.recomenda}`,
  ].join('\n')
}

/** Vagas que ainda restam. */
export const vagasRestantes = (escolhidos: number) => Math.max(0, VAGAS - escolhidos)
export const campanhaAberta = (escolhidos: number) => CAMPANHA_ATIVA && escolhidos < VAGAS

// ── popup ───────────────────────────────────────────────────────────────────

/** O popup aparece no primeiro acesso e depois a cada 3 dias, até 5 vezes. Some de vez depois do envio. */
export const POPUP = { intervaloDias: 3, maximo: 5 }
export type EstadoPopup = { vezes: number; ultimo: string | null; enviado: boolean }

export function lerEstadoPopup(x: unknown): EstadoPopup {
  const o = (x && typeof x === 'object' ? x : {}) as Partial<EstadoPopup>
  return {
    vezes: Number.isFinite(o.vezes) ? Math.max(0, Number(o.vezes)) : 0,
    ultimo: typeof o.ultimo === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.ultimo) ? o.ultimo : null,
    enviado: o.enviado === true,
  }
}

const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)

export function popupNaVez(e: EstadoPopup, hoje: string): boolean {
  if (!CAMPANHA_ATIVA || e.enviado || e.vezes >= POPUP.maximo) return false
  return !e.ultimo || diasEntre(e.ultimo, hoje) >= POPUP.intervaloDias
}

export const popupVisto = (e: EstadoPopup, hoje: string): EstadoPopup => ({ ...e, vezes: e.vezes + 1, ultimo: hoje })
