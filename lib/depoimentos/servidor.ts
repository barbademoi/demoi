import { createAdminClient } from '@/lib/supabase/admin'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { APPS_DEPOIMENTO, campanhaAberta, vagasRestantes, type AppDepoimento, type CampoTexto, type EntradaDepoimento, type SituacaoApp } from './regras'

/**
 * DEPOIMENTO PREMIADO · leituras do servidor (chave de serviço, sempre pelo id
 * da sessão). A tabela mora em tarefix.depoimentos, junto das outras coisas da
 * Demôi Fire.
 */

export type LinhaDepoimento = Record<CampoTexto, string> & {
  id: string
  user_id: string
  email: string
  app_origem: AppDepoimento
  sobre: AppDepoimento[]
  nome: string
  barbearia: string
  cidade: string
  cargo: string
  equipe: number | null
  tempo_de_uso: string
  whatsapp: string
  instagram: string | null
  premio_app: AppDepoimento
  autoriza_uso: boolean
  topa_video: boolean
  forca: number
  status: 'enviado' | 'escolhido' | 'recusado'
  premiado_em: string | null
  obs_admin: string | null
  criado_em: string
  atualizado_em: string
}

export const COLUNAS_DEPOIMENTO =
  'id, user_id, email, app_origem, sobre, nome, barbearia, cidade, cargo, equipe, tempo_de_uso, whatsapp, instagram, antes, duvida, como_usa, resultado, recomenda, premio_app, autoriza_uso, topa_video, forca, status, premiado_em, obs_admin, criado_em, atualizado_em'

type Empresa = { id: string; nome: string; tarefix: boolean | null; tarefix_ate: string | null; extrafix: boolean | null; extrafix_ate: string | null; matriz_id: string | null }

/** A empresa principal do dono no Tarefix/Extrafix (os produtos moram na principal). */
async function empresaPrincipal(userId: string): Promise<Empresa | null> {
  const db = createTarefixAdmin()
  const { data: dono } = await db.from('donos').select('empresa_id').eq('id', userId).maybeSingle()
  if (!dono) return null
  const cols = 'id, nome, tarefix, tarefix_ate, extrafix, extrafix_ate, matriz_id'
  const { data: e } = await db.from('empresas').select(cols).eq('id', dono.empresa_id).maybeSingle()
  if (!e) return null
  if (!e.matriz_id) return e as Empresa
  const { data: p } = await db.from('empresas').select(cols).eq('id', e.matriz_id).maybeSingle()
  return ((p ?? e) as Empresa)
}

export type ContaDepoimento = {
  situacao: Record<AppDepoimento, SituacaoApp>
  /** para já vir preenchido no formulário */
  nome: string
  barbearia: string
  whatsapp: string
}

/**
 * Como a conta está em cada app. Vitalício (BarberMeta) e "sem prazo" (Tarefix,
 * Extrafix) não podem ser o prêmio: +1 ano ali trocaria o sem prazo por uma
 * validade.
 */
export async function contaDoDepoimento(userId: string, nomeDoLogin?: string | null): Promise<ContaDepoimento> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bm = createAdminClient() as any
  const [{ data: u }, e] = await Promise.all([
    bm.from('usuarios').select('tipo_acesso, barbearia_id, whatsapp').eq('id', userId).maybeSingle(),
    empresaPrincipal(userId).catch(() => null),
  ])
  let barbearia = e?.nome ?? ''
  if (u?.barbearia_id && !barbearia) {
    const { data: b } = await bm.from('barbearias').select('nome').eq('id', u.barbearia_id).maybeSingle()
    barbearia = (b?.nome as string | undefined) ?? ''
  }
  const tf = (ligado: boolean | null | undefined, ate: string | null | undefined): SituacaoApp => (!ligado ? 'nao-tem' : ate ? 'com-prazo' : 'sem-prazo')
  return {
    situacao: {
      barbermeta: !u ? 'nao-tem' : u.tipo_acesso === 'vitalicio' ? 'sem-prazo' : 'com-prazo',
      tarefix: tf(e?.tarefix, e?.tarefix_ate),
      extrafix: tf(e?.extrafix, e?.extrafix_ate),
    },
    nome: (nomeDoLogin ?? '').trim().slice(0, 80),
    barbearia: barbearia.slice(0, 80),
    whatsapp: ((u?.whatsapp as string | null | undefined) ?? '').replace(/\D/g, '').slice(0, 15),
  }
}

export async function meuDepoimento(userId: string): Promise<LinhaDepoimento | null> {
  const { data } = await createTarefixAdmin().from('depoimentos').select(COLUNAS_DEPOIMENTO).eq('user_id', userId).maybeSingle()
  return (data as LinhaDepoimento | null) ?? null
}

export async function contarEscolhidos(): Promise<number> {
  const { count } = await createTarefixAdmin().from('depoimentos').select('id', { count: 'exact', head: true }).eq('status', 'escolhido')
  return count ?? 0
}

export async function todosOsDepoimentos(): Promise<LinhaDepoimento[]> {
  const { data, error } = await createTarefixAdmin().from('depoimentos').select(COLUNAS_DEPOIMENTO).order('forca', { ascending: false }).order('criado_em', { ascending: false })
  if (error) throw new Error(error.message)
  return ((data ?? []) as LinhaDepoimento[]).map((d) => ({ ...d, sobre: (d.sobre ?? []).filter((a) => APPS_DEPOIMENTO.includes(a)) }))
}

/** Tudo o que o formulário precisa: o que já foi enviado (para editar) ou o pré-preenchido da conta. */
export async function dadosDoFormulario(userId: string, nomeDoLogin: string | null | undefined, onde: AppDepoimento) {
  const [conta, meu, escolhidos] = await Promise.all([contaDoDepoimento(userId, nomeDoLogin), meuDepoimento(userId), contarEscolhidos()])
  const tem = APPS_DEPOIMENTO.filter((a) => conta.situacao[a] !== 'nao-tem')
  const inicial: Partial<EntradaDepoimento> = meu
    ? { ...meu, instagram: meu.instagram ?? '', equipe: meu.equipe ?? '' }
    : { nome: conta.nome, barbearia: conta.barbearia, whatsapp: conta.whatsapp, sobre: tem.includes(onde) ? [onde] : tem.slice(0, 1), autoriza_uso: false, topa_video: false }
  return {
    onde,
    situacao: conta.situacao,
    inicial,
    status: (meu?.status ?? 'novo') as 'novo' | 'enviado' | 'escolhido' | 'recusado',
    restantes: vagasRestantes(escolhidos),
    aberto: campanhaAberta(escolhidos),
  }
}
