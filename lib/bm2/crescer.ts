/**
 * BARBERMETA 2.0 · gerente, parte de crescer (regra pura, sem banco).
 *
 *   - Calendário de campanhas: de 15 a 21 dias antes de cada data forte, a
 *     campanha pronta (pontos extras, oferta e os textos para postar).
 *   - Conteúdo pronto: toda segunda, 3 textos de story com os números reais.
 *   - Carreira: no começo do ciclo, o nível de cada barbeiro, quem subiu ou
 *     caiu e o assunto da conversa do mês; para quem subiu, a sugestão de
 *     preço por nível.
 *   - Decisões grandes: no começo do ciclo, se é hora de contratar ou de
 *     subir o preço, com as premissas escritas.
 *   - Comparação: a casa perto das outras do mesmo tamanho de equipe, sem
 *     identificar ninguém e só com 5 ou mais barbearias no grupo.
 *
 * Nada aqui calcula comissão: usa o faturamento e os atendimentos lançados.
 */
import type { MensagemGerente, Bloco } from './gerente'
import { NOMES_NIVEL, type Nivel, type ResumoNivel } from './conquistas'
import { reais, pct, primeiroNome } from './formato'

// ═══════════════════════════════════════════════════════════════════════════
// DATAS
// ═══════════════════════════════════════════════════════════════════════════

const DIA = 86_400_000

function isoDe(d: Date): string {
  return d.toISOString().slice(0, 10)
}

function somarDias(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return isoDe(d)
}

function diasAte(deIso: string, ateIso: string): number {
  return Math.round((Date.parse(`${ateIso}T12:00:00Z`) - Date.parse(`${deIso}T12:00:00Z`)) / DIA)
}

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
export function pascoa(ano: number): string {
  const a = ano % 19
  const b = Math.floor(ano / 100)
  const c = ano % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mes = Math.floor((h + l - 7 * m + 114) / 31)
  const dia = ((h + l - 7 * m + 114) % 31) + 1
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

/** O n-ésimo dia da semana (0 = domingo) do mês. */
function enesimo(ano: number, mes: number, diaSemana: number, n: number): string {
  const primeiro = new Date(Date.UTC(ano, mes - 1, 1, 12))
  const ajuste = (diaSemana - primeiro.getUTCDay() + 7) % 7
  return isoDe(new Date(Date.UTC(ano, mes - 1, 1 + ajuste + 7 * (n - 1), 12)))
}

// ═══════════════════════════════════════════════════════════════════════════
// CALENDÁRIO DE CAMPANHAS
// ═══════════════════════════════════════════════════════════════════════════

export interface DataForte {
  slug: string
  nome: string
  /** O dia de referência (a campanha mira a semana antes). */
  data: string
  porque: string
  pontos: string
  oferta: string
  /** Textos com {barbearia} no lugar do nome. */
  story: string
  whatsapp: string
}

export function datasFortes(ano: number): DataForte[] {
  return [
    {
      slug: 'carnaval',
      nome: 'Carnaval',
      data: somarDias(pascoa(ano), -50),
      porque: 'Na semana antes do Carnaval a procura por corte e barba sobe, e quem deixa para a última hora fica sem horário.',
      pontos: 'em dobro na barba e na pigmentação na semana antes do feriado',
      oferta: 'corte + barba com horário garantido até a sexta antes do Carnaval',
      story: 'Carnaval chegando! 🎉 A agenda da semana antes do feriado lota rápido. Garanta o seu horário na {barbearia}: link na bio.',
      whatsapp: 'Oi! Aqui é da {barbearia}. O Carnaval está chegando e a agenda da semana antes lota rápido. Quer que eu já reserve o seu horário? 💈',
    },
    {
      slug: 'namorados',
      nome: 'Dia dos Namorados',
      data: `${ano}-06-12`,
      porque: 'Muita gente quer estar no capricho para o dia 12, e é uma boa data para vender produto como presente.',
      pontos: 'em dobro em produtos (perfume, pomada, óleo de barba) na semana do dia 12',
      oferta: 'kit presente (pomada + óleo de barba) e horários extras nos dias 11 e 12',
      story: 'Dia dos Namorados chegando ❤️ Corte e barba no capricho para o dia 12, e kit presente para quem quer surpreender. Agende na {barbearia}!',
      whatsapp: 'Oi! Aqui é da {barbearia}. Para o Dia dos Namorados abrimos horários extras nos dias 11 e 12 e temos kit presente. Quer reservar? ❤️',
    },
    {
      slug: 'pais',
      nome: 'Dia dos Pais',
      data: enesimo(ano, 8, 0, 2),
      porque: 'É uma das datas mais fortes do ano para barbearia: pai e filho juntos e muito vale-presente.',
      pontos: 'em dobro no combo pai + filho e no vale-presente',
      oferta: 'combo pai + filho com preço especial e vale-presente de corte',
      story: 'Dia dos Pais na {barbearia} 👨‍👦 Combo pai + filho com preço especial e vale-presente para quem quer presentear. Agende pelo link da bio!',
      whatsapp: 'Oi! Aqui é da {barbearia}. Para o Dia dos Pais temos combo pai + filho com preço especial e vale-presente. Quer garantir o horário? 👨‍👦',
    },
    {
      slug: 'cliente',
      nome: 'Dia do Cliente',
      data: `${ano}-09-15`,
      porque: 'Boa data para agradecer quem já é cliente e trazer de volta quem sumiu.',
      pontos: 'em dobro em assinatura nova do clube na semana do dia 15',
      oferta: 'um mimo para quem vier na semana (bebida ou amostra de produto) e condição especial no clube',
      story: 'Semana do Cliente na {barbearia} 🎁 Quem vier nesta semana ganha um mimo. Obrigado por confiar no nosso trabalho!',
      whatsapp: 'Oi! Aqui é da {barbearia}. É Semana do Cliente e quem vier ganha um mimo. Bora marcar? 🎁',
    },
    {
      slug: 'black-friday',
      nome: 'Black Friday',
      data: somarDias(enesimo(ano, 11, 4, 4), 1),
      porque: 'É a melhor data do ano para vender o clube de assinatura e produtos com desconto.',
      pontos: 'em dobro em assinatura nova e em produtos na semana da Black Friday',
      oferta: 'primeiro mês do clube com desconto e produtos com preço especial só na sexta',
      story: 'Black Friday na {barbearia} 🖤 Primeiro mês do clube com desconto e produtos com preço especial. Só nesta semana!',
      whatsapp: 'Oi! Aqui é da {barbearia}. Na Black Friday o primeiro mês do clube sai com desconto. Quer saber como funciona? 🖤',
    },
    {
      slug: 'natal',
      nome: 'Natal e Ano-Novo',
      data: `${ano}-12-23`,
      porque: 'Dezembro é o mês mais cheio do ano: vale abrir horários extras e vender vale-presente e kits.',
      pontos: 'em dobro em kits, vale-presente e produtos de 15 a 24 de dezembro',
      oferta: 'horários extras na semana do Natal, kit presente e vale-presente de corte',
      story: 'Fim de ano na {barbearia} 🎄 Agenda de dezembro aberta, com horários extras, kit presente e vale-presente. Garanta o seu antes que lote!',
      whatsapp: 'Oi! Aqui é da {barbearia}. A agenda de dezembro já está aberta, com horários extras na semana do Natal. Quer reservar o seu? 🎄',
    },
  ]
}

/** A data forte que está de 15 a 21 dias à frente (a janela da mensagem). */
export function proximaDataForte(hojeIso: string): { d: DataForte; dias: number } | null {
  const ano = Number(hojeIso.slice(0, 4))
  for (const d of [...datasFortes(ano), ...datasFortes(ano + 1)]) {
    const dias = diasAte(hojeIso, d.data)
    if (dias >= 15 && dias <= 21) return { d, dias }
  }
  return null
}

export interface EntradaCampanha {
  d: DataForte
  dias: number
  barbearia: string
  /** O mês da data no ano passado, perto da média dos meses em volta. */
  anoPassado: { mesNome: string; valor: number; media: number } | null
}

export function campanhaDaData(e: EntradaCampanha): MensagemGerente {
  const troca = (s: string) => s.split('{barbearia}').join(e.barbearia)
  const blocos: Bloco[] = [{ t: 'texto', v: e.d.porque }]
  const ap = e.anoPassado
  if (ap && ap.valor > 0 && ap.media > 0 && ap.valor >= ap.media * 1.05) {
    blocos.push({
      t: 'numeros',
      itens: [
        { rotulo: `${ap.mesNome} do ano passado`, valor: reais(ap.valor), tom: 'bom' },
        { rotulo: 'Média dos meses em volta', valor: reais(ap.media) },
      ],
    })
  }
  blocos.push(
    {
      t: 'lista',
      titulo: 'O plano',
      itens: [
        `Pontos ${e.d.pontos}.`,
        `Oferta: ${e.d.oferta}.`,
        'Mande o WhatsApp para os clientes uns 10 dias antes.',
        'Poste o story 7 dias antes e de novo na véspera.',
      ],
    },
    { t: 'copiar', titulo: 'Story', v: troca(e.d.story) },
    { t: 'copiar', titulo: 'WhatsApp para os clientes', v: troca(e.d.whatsapp) },
  )
  return {
    para: 'dono',
    tipo: 'campanha-dono',
    marco: `camp:${e.d.slug}:${e.d.data.slice(0, 4)}`,
    titulo: `🗓️ ${e.d.nome} em ${e.dias} dias`,
    corpo: 'A campanha está pronta: pontos extras, oferta e textos para postar.',
    blocos,
    acoes: [{ rotulo: 'Montar a campanha de pontos', href: '/dashboard/campanha', principal: true }],
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// CONTEÚDO PRONTO (toda segunda)
// ═══════════════════════════════════════════════════════════════════════════

export interface EntradaConteudo {
  barbearia: string
  semana: string
  mesNome: string
  /** Atendimentos do mês até agora. */
  atendimentos: number
  /** Quem lidera o ritmo do mês (só o nome; nada de valores). */
  destaque: string | null
  precoClube: number | null
}

export function conteudoDaSemana(e: EntradaConteudo): MensagemGerente {
  const b = e.barbearia
  const numeros = e.atendimentos >= 30
    ? `${e.atendimentos} atendimentos em ${e.mesNome} até agora 💈 Obrigado a cada cliente que senta na cadeira da ${b}!`
    : `Semana nova, agenda aberta na ${b} 💈 Garanta o seu horário pelo link da bio.`
  const destaque = e.destaque
    ? `Destaque de ${e.mesNome} até agora: ${primeiroNome(e.destaque)} 🏆 Quer sair na régua com quem está voando? Agende pelo link da bio.`
    : `Bastidores da ${b} ✂️ Cada detalhe conta. Qual corte você quer fazer nesta semana?`
  const oferta = e.precoClube
    ? `Clube ${b}: cabelo na régua o mês todo por ${reais(e.precoClube)} 💈 Chama no direct e saiba como funciona.`
    : `Ainda tem horário nesta semana na ${b}. Sem fila e sem pressa: agende pelo link da bio!`
  return {
    para: 'dono',
    tipo: 'conteudo-dono',
    marco: `conteudo:${e.semana}`,
    titulo: '📲 Conteúdo da semana pronto',
    corpo: '3 stories com os números da casa, prontos para copiar.',
    blocos: [
      { t: 'texto', v: 'Copie, cole no story e, se quiser, use as imagens da Retrospectiva por baixo.' },
      { t: 'copiar', titulo: 'Story 1 · Números', v: numeros },
      { t: 'copiar', titulo: 'Story 2 · Equipe', v: destaque },
      { t: 'copiar', titulo: 'Story 3 · Oferta', v: oferta },
    ],
    acoes: [{ rotulo: 'Fazer as imagens', href: '/v2/retrospectiva' }],
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// CARREIRA E PREÇO POR NÍVEL (começo do ciclo)
// ═══════════════════════════════════════════════════════════════════════════

const ORDEM: Record<Nivel, number> = { novo: 0, junior: 1, pleno: 2, senior: 3 }
/** Reajuste sugerido quando sobe para o nível. */
const REAJUSTE: Partial<Record<Nivel, number>> = { pleno: 0.05, senior: 0.1 }

export interface BarbeiroCarreira {
  id: string
  nome: string
  antes: ResumoNivel
  agora: ResumoNivel
  /** Do mês que fechou. */
  ticket: number | null
  atendimentos: number
}

export interface EntradaCarreira {
  mes: number
  ano: number
  /** O mês que fechou. */
  mesNome: string
  equipe: BarbeiroCarreira[]
}

export function precoPorNivel(nivel: Nivel, ticket: number, atendimentos: number): { pct: number; novo: number; ganho: number; empate: number } | null {
  const p = REAJUSTE[nivel]
  if (!p || ticket <= 0 || atendimentos < 20) return null
  return {
    pct: Math.round(p * 100),
    novo: Math.round(ticket * (1 + p)),
    ganho: Math.round(ticket * p * atendimentos / 10) * 10,
    empate: (p / (1 + p)) * 100,
  }
}

export function carreiraDoMes(e: EntradaCarreira): MensagemGerente[] {
  const comNivel = e.equipe.filter((b) => b.agora.meses >= 3 || b.antes.meses >= 3)
  if (comNivel.length === 0) return []
  const subiu = (b: BarbeiroCarreira) => ORDEM[b.agora.nivel] > ORDEM[b.antes.nivel] && b.antes.nivel !== 'novo'
  const caiu = (b: BarbeiroCarreira) => ORDEM[b.agora.nivel] < ORDEM[b.antes.nivel] && b.agora.nivel !== 'novo'
  const subiram = comNivel.filter(subiu)
  const cairam = comNivel.filter(caiu)

  const niveis = comNivel.map((b) => {
    const nome = primeiroNome(b.nome)
    const atual = NOMES_NIVEL[b.agora.nivel]
    if (subiu(b)) return `${nome}: ${atual} ⬆ (era ${NOMES_NIVEL[b.antes.nivel]})`
    if (caiu(b)) return `${nome}: ${atual} ⬇ (era ${NOMES_NIVEL[b.antes.nivel]})`
    return `${nome}: ${atual}`
  })
  const conversa = comNivel.map((b) => {
    const nome = primeiroNome(b.nome)
    if (subiu(b)) return `${nome}: comemore a subida na frente da equipe e combine o próximo passo.`
    if (caiu(b)) return `${nome}: pergunte o que mudou no mês e combinem uma meta de recuperação para este ciclo.`
    if (b.agora.proximo) return `${nome}: ${b.agora.proximo}`
    return `${nome}: elogie a constância e peça para mostrar à equipe o que funciona.`
  })
  const blocos: Bloco[] = [
    { t: 'lista', titulo: 'Nível de cada um', itens: niveis },
    { t: 'lista', titulo: 'Assunto da conversa do mês', itens: conversa },
  ]
  const precos = subiram
    .map((b) => ({ b, p: b.ticket ? precoPorNivel(b.agora.nivel, b.ticket, b.atendimentos) : null }))
    .filter((x) => x.p)
    .sort((a, z) => (z.p?.ganho ?? 0) - (a.p?.ganho ?? 0))
    .slice(0, 3)
  for (const { b, p } of precos) {
    if (!p || !b.ticket) continue
    blocos.push({
      t: 'texto',
      v: `💰 Preço por nível: ${primeiroNome(b.nome)} virou ${NOMES_NIVEL[b.agora.nivel]}. Com ticket de ${reais(b.ticket)}, subir ${p.pct}% (para uns ${reais(p.novo)}) daria uns ${reais(p.ganho)} a mais por mês com o mesmo movimento. Só deixa de compensar se perder mais de ${pct(p.empate)} dos atendimentos.`,
    })
  }
  const corpo = subiram.length
    ? `${subiram.length === 1 ? `${primeiroNome(subiram[0].nome)} subiu` : `${subiram.length} barbeiros subiram`} de nível. Veja o assunto da conversa de cada um.`
    : cairam.length
      ? `${cairam.length === 1 ? `${primeiroNome(cairam[0].nome)} caiu` : `${cairam.length} barbeiros caíram`} de nível. Veja o assunto da conversa de cada um.`
      : 'Níveis atualizados com o fechamento do mês e o assunto da conversa de cada um.'
  const out: MensagemGerente[] = [{
    para: 'dono',
    tipo: 'carreira-dono',
    marco: `carreira:${e.ano}-${e.mes}`,
    titulo: `📈 Carreira da equipe em ${e.mesNome}`,
    corpo,
    blocos,
    acoes: [{ rotulo: 'Ver a equipe', href: '/v2/equipe' }],
  }]
  for (const b of subiram) {
    out.push({
      para: b.id,
      tipo: 'nivel-barbeiro',
      marco: `nivel:${e.ano}-${e.mes}`,
      titulo: `🎉 Você subiu para ${NOMES_NIVEL[b.agora.nivel]}!`,
      corpo: `Bateu a meta em ${b.agora.comBronze} dos últimos ${b.agora.meses} meses.`,
      blocos: [
        { t: 'texto', v: `Subiu de ${NOMES_NIVEL[b.antes.nivel]} para ${NOMES_NIVEL[b.agora.nivel]} com o fechamento de ${e.mesNome}.` },
        { t: 'texto', v: b.agora.proximo ?? 'Você chegou no nível mais alto. Agora é manter a constância.' },
      ],
      acoes: [],
    })
  }
  return out
}

// ═══════════════════════════════════════════════════════════════════════════
// DECISÕES GRANDES (começo do ciclo)
// ═══════════════════════════════════════════════════════════════════════════

export interface EntradaDecisoes {
  mes: number
  ano: number
  /** O mês que fechou. */
  mesNome: string
  faturamento: number
  atendimentos: number
  /** Barbeiros com atendimento no mês. */
  barbeiros: number
  diasTrabalho: number
  horasDia: number
  minutosAtendimento: number
  /** % do mês que fechou contra a média dos 2 anteriores (null = sem base). */
  crescimento: number | null
}

export function capacidadeDoMes(e: Pick<EntradaDecisoes, 'barbeiros' | 'diasTrabalho' | 'horasDia' | 'minutosAtendimento'>): { porDia: number; total: number } {
  const porDia = Math.max(1, Math.floor((e.horasDia * 60) / e.minutosAtendimento))
  return { porDia, total: porDia * e.diasTrabalho * e.barbeiros }
}

export function decisoesDoMes(e: EntradaDecisoes): MensagemGerente | null {
  if (e.barbeiros <= 0 || e.diasTrabalho <= 0 || e.atendimentos < 50 || e.faturamento <= 0) return null
  const cap = capacidadeDoMes(e)
  const uso = e.atendimentos / cap.total
  const usoPct = Math.min(100, uso * 100)
  const ticket = e.faturamento / e.atendimentos
  const itens: string[] = []
  let corpo: string
  if (uso >= 0.85) {
    const novo = Math.round((ticket * cap.porDia * e.diasTrabalho * 0.5) / 100) * 100
    itens.push(`Contratar: a agenda está cheia. Um barbeiro a mais, com metade da agenda ocupada nos primeiros meses, pode somar uns ${reais(novo)} por mês.`)
    corpo = 'A agenda está cheia: hora de pensar em contratar ou subir o preço.'
  } else if (uso >= 0.6) {
    const vagas = Math.max(0, Math.round(cap.total * 0.85 - e.atendimentos))
    itens.push(`Contratar ainda não: a equipe tem espaço para uns ${vagas} atendimentos a mais por mês antes de lotar.`)
    corpo = 'Ainda cabe crescer com a equipe que já tem.'
  } else {
    itens.push(`Antes de contratar ou subir o preço, vale encher a agenda: só ${pct(usoPct)} dos horários foram usados. Comece pelos clientes atrasados e pelos candidatos ao clube.`)
    corpo = 'A agenda tem muito horário livre: o foco é encher antes de crescer.'
  }
  if (uso >= 0.7 || (e.crescimento !== null && e.crescimento >= 5)) {
    itens.push(`Subir o preço: com o mesmo movimento, R$ 5 a mais no ticket dá uns ${reais(5 * e.atendimentos)} por mês. Só deixa de compensar se a casa perder mais de ${pct((5 / (ticket + 5)) * 100)} dos atendimentos.`)
  } else {
    itens.push(`Subir o preço agora pesa mais: com ${pct(usoPct)} da agenda ocupada, cada cliente perdido faz falta. Melhor vender mais por atendimento (barba, sobrancelha e produto).`)
  }
  const numeros: { rotulo: string; valor: string; tom?: 'bom' | 'ruim' }[] = [
    { rotulo: 'Agenda ocupada', valor: pct(usoPct), tom: uso >= 0.6 ? 'bom' : 'ruim' },
    { rotulo: 'Ticket médio', valor: reais(ticket) },
    { rotulo: `Atendimentos em ${e.mesNome}`, valor: String(e.atendimentos) },
  ]
  if (e.crescimento !== null) {
    const c = Math.round(e.crescimento)
    numeros.push({ rotulo: 'Contra os 2 meses antes', valor: `${c > 0 ? '+' : ''}${c}%`, ...(c !== 0 ? { tom: c > 0 ? 'bom' as const : 'ruim' as const } : {}) })
  }
  return {
    para: 'dono',
    tipo: 'decisoes-dono',
    marco: `decisoes:${e.ano}-${e.mes}`,
    titulo: '🧭 Decisões do mês',
    corpo,
    blocos: [
      { t: 'numeros', itens: numeros },
      { t: 'lista', titulo: 'O que os números dizem', itens },
      {
        t: 'texto',
        v: `Premissas: ${e.horasDia}h de trabalho por dia, ${e.minutosAtendimento} min por atendimento, ${e.diasTrabalho} dias de trabalho e ${e.barbeiros} ${e.barbeiros === 1 ? 'barbeiro' : 'barbeiros'}. Se algo for diferente, a conta muda.`,
      },
    ],
    acoes: uso < 0.6 ? [{ rotulo: 'Ver os clientes', href: '/v2/clientes' }] : [],
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// COMPARAÇÃO COM OUTRAS BARBEARIAS (começo do ciclo)
// ═══════════════════════════════════════════════════════════════════════════

export interface LojaMes {
  id: string
  barbeiros: number
  faturamento: number
  atendimentos: number
}

export const MINIMO_GRUPO = 5

export function grupoDoTamanho(barbeiros: number): string {
  if (barbeiros <= 3) return '1 a 3'
  if (barbeiros <= 6) return '4 a 6'
  if (barbeiros <= 10) return '7 a 10'
  return '11 ou mais'
}

/** Só entra quem lançou um mês que faz sentido (evita lançamento pela metade). */
export function lojaValida(l: LojaMes): boolean {
  if (l.barbeiros < 1 || l.atendimentos < 30 || l.faturamento <= 0) return false
  const ticket = l.faturamento / l.atendimentos
  return ticket >= 15 && ticket <= 400 && l.faturamento / l.barbeiros >= 1000
}

function mediana(v: number[]): number {
  const s = [...v].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** % das outras abaixo do valor. */
function acimaDe(valor: number, outras: number[]): number {
  return (outras.filter((x) => x < valor).length / outras.length) * 100
}

export interface EntradaComparacao {
  mes: number
  ano: number
  mesNome: string
  casa: LojaMes
  /** Todas as lojas do mês (a casa pode estar junto; é tirada daqui). */
  lojas: LojaMes[]
}

export function comparacaoDoMes(e: EntradaComparacao): MensagemGerente | null {
  if (!lojaValida(e.casa)) return null
  const grupo = grupoDoTamanho(e.casa.barbeiros)
  const outras = e.lojas.filter((l) => l.id !== e.casa.id && lojaValida(l) && grupoDoTamanho(l.barbeiros) === grupo)
  if (outras.length < MINIMO_GRUPO) return null

  const metricas = [
    { nome: 'Faturamento por barbeiro', f: (l: LojaMes) => l.faturamento / l.barbeiros, moeda: true },
    { nome: 'Ticket médio', f: (l: LojaMes) => l.faturamento / l.atendimentos, moeda: true },
    { nome: 'Atendimentos por barbeiro', f: (l: LojaMes) => l.atendimentos / l.barbeiros, moeda: false },
  ]
  const linhas = metricas.map((m) => {
    const casa = m.f(e.casa)
    const valores = outras.map(m.f)
    const med = mediana(valores)
    const fmt = (v: number) => (m.moeda ? reais(v) : String(Math.round(v)))
    const acima = acimaDe(casa, valores)
    return { nome: m.nome, casa, med, acima, valor: fmt(casa), texto: `${m.nome}: acima de ${pct(acima)} do grupo (o do meio é ${fmt(med)})` }
  })
  const fraco = [...linhas].sort((a, b) => a.casa / a.med - b.casa / b.med)[0]
  const dica = fraco.casa >= fraco.med
    ? 'A casa está acima do meio do grupo nas três: o próximo passo é a meta de trás pra frente para crescer com folga.'
    : fraco.nome === 'Ticket médio'
      ? 'O ponto mais fraco é o ticket: ofereça barba, sobrancelha e produto em cada atendimento.'
      : fraco.nome === 'Atendimentos por barbeiro'
        ? 'O ponto mais fraco é o movimento: chame os clientes atrasados e venda o clube.'
        : 'O ponto mais fraco é o faturamento por barbeiro: veja quem está abaixo do ritmo e combine a missão do dia.'
  const fat = linhas[0]
  return {
    para: 'dono',
    tipo: 'comparacao-dono',
    marco: `comp:${e.ano}-${e.mes}`,
    titulo: `📊 A casa perto das outras em ${e.mesNome}`,
    corpo: `Faturamento por barbeiro acima de ${pct(fat.acima)} das barbearias com ${grupo} barbeiros.`,
    blocos: [
      {
        t: 'numeros',
        itens: linhas.map((l) => ({ rotulo: l.nome, valor: l.valor, tom: l.casa >= l.med ? 'bom' as const : 'ruim' as const })),
      },
      { t: 'lista', titulo: 'Perto das outras', itens: linhas.map((l) => l.texto) },
      { t: 'texto', v: dica },
      { t: 'texto', v: `Comparado com ${outras.length} barbearias do BarberMeta com ${grupo} barbeiros. Ninguém é identificado: entram só os números do grupo.` },
    ],
    acoes: [],
  }
}
