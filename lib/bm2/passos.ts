/**
 * Primeiros passos do BarberMeta 2.0: o que falta para a barbearia ficar
 * pronta. Quase tudo é conferido nos próprios dados (equipe, metas,
 * lançamento, avisos); só o que o sistema não enxerga é marcado à mão e fica
 * em bm2_barbearias.passos.
 */

export type ChavePasso = 'barbearia' | 'operacao' | 'equipe' | 'metas' | 'lancamento' | 'links' | 'avisos'

export interface Passo {
  chave: ChavePasso
  titulo: string
  detalhe: string
  href: string
  botao: string
  feito: boolean
  /** Feito só quando o dono marca (o sistema não tem como saber). */
  manual: boolean
}

export interface ResumoPassos {
  passos: Passo[]
  feitos: number
  total: number
  /** O dono escondeu o cartão do Hoje. A página dos passos continua no menu. */
  oculto: boolean
  proximo: Passo | null
}

export interface EstadoPassos {
  nome: string | null
  cidade: string | null
  temLogo: boolean
  barbeiros: number
  temMetaNoMes: boolean
  lancouNoMes: boolean
  avisosLigados: boolean
  marcados: { operacao?: boolean; links?: boolean; oculto?: boolean }
}

/** Monta a lista na ordem em que faz sentido fazer. Sem efeito colateral. */
export function montarPassos(e: EstadoPassos): ResumoPassos {
  const passos: Passo[] = [
    {
      chave: 'barbearia',
      titulo: 'Dados da barbearia',
      detalhe: e.temLogo ? 'Nome, cidade e logo.' : 'Nome, cidade e logo. A logo aparece nas telas e nas imagens dos stories.',
      href: '/v2/ajustes?aba=barbearia',
      botao: 'Conferir',
      feito: !!(e.nome?.trim() && e.cidade?.trim()),
      manual: false,
    },
    {
      chave: 'operacao',
      titulo: 'Dias que a barbearia abre',
      detalhe: 'Dias da semana, folgas e feriados, e o dia em que o mês fecha. É daqui que sai o "quanto falta por dia".',
      href: '/v2/ajustes?aba=operacao',
      botao: 'Conferir',
      feito: !!e.marcados.operacao,
      manual: true,
    },
    {
      chave: 'equipe',
      titulo: 'Equipe cadastrada',
      detalhe: e.barbeiros > 0 ? `${e.barbeiros} ${e.barbeiros === 1 ? 'barbeiro' : 'barbeiros'} na equipe.` : 'Cadastre cada barbeiro. Cada um ganha um link próprio.',
      href: '/v2/ajustes?aba=equipe',
      botao: e.barbeiros > 0 ? 'Ver equipe' : 'Cadastrar',
      feito: e.barbeiros > 0,
      manual: false,
    },
    {
      chave: 'metas',
      titulo: 'Metas do mês',
      detalhe: 'Bronze, prata e ouro da casa e de cada barbeiro. Dá para copiar do mês passado ou usar a sugestão.',
      href: '/v2/metas/editar',
      botao: 'Cadastrar',
      feito: e.temMetaNoMes,
      manual: false,
    },
    {
      chave: 'lancamento',
      titulo: 'Primeiro lançamento',
      detalhe: 'Digite, fale ou suba o print ou o arquivo do seu sistema. Você confere antes de salvar.',
      href: '/v2/lancar',
      botao: 'Lançar',
      feito: e.lancouNoMes,
      manual: false,
    },
    {
      chave: 'links',
      titulo: 'Tela 2.0 de cada barbeiro',
      detalhe: 'Mande o link de cada um no WhatsApp. Ali ele vê a meta, o ritmo e o ranking.',
      href: '/v2/mais#links',
      botao: 'Ver links',
      feito: !!e.marcados.links,
      manual: true,
    },
    {
      chave: 'avisos',
      titulo: 'Avisos no celular',
      detalhe: 'Quem está atrás no ritmo, o diagnóstico da segunda e a retrospectiva do mês.',
      href: '/v2/mais',
      botao: 'Ligar',
      feito: e.avisosLigados,
      manual: false,
    },
  ]
  const feitos = passos.filter((p) => p.feito).length
  return { passos, feitos, total: passos.length, oculto: !!e.marcados.oculto, proximo: passos.find((p) => !p.feito) ?? null }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

/** Lê o estado no banco. Nunca derruba a tela: sem dado, o passo fica por fazer. */
export async function lerPassos(
  admin: Db,
  barbeariaId: string,
  base: { temMetaNoMes: boolean; lancouNoMes: boolean },
): Promise<ResumoPassos | null> {
  try {
    const [{ data: b }, { count: barbeiros }, { count: avisos }, { data: cfg }] = await Promise.all([
      admin.from('barbearias').select('nome, cidade, logo_url').eq('id', barbeariaId).maybeSingle(),
      admin.from('barbeiros').select('id', { count: 'exact', head: true }).eq('barbearia_id', barbeariaId).eq('ativo', true).neq('tipo', 'recepcionista'),
      admin.from('push_inscricoes').select('endpoint', { count: 'exact', head: true }).eq('barbearia_id', barbeariaId).is('barbeiro_id', null).eq('origem', 'bm2'),
      admin.from('bm2_barbearias').select('passos').eq('barbearia_id', barbeariaId).maybeSingle(),
    ])
    return montarPassos({
      nome: b?.nome ?? null,
      cidade: b?.cidade ?? null,
      temLogo: !!b?.logo_url,
      barbeiros: Number(barbeiros) || 0,
      temMetaNoMes: base.temMetaNoMes,
      lancouNoMes: base.lancouNoMes,
      avisosLigados: (Number(avisos) || 0) > 0,
      marcados: (cfg?.passos ?? {}) as EstadoPassos['marcados'],
    })
  } catch (e) {
    console.error('[bm2] primeiros passos:', e)
    return null
  }
}
