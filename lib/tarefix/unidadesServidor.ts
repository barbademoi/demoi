import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { listarUnidades } from '@/lib/tarefix/dono'
import { LIMITE_UNIDADES, limparApps, validarNomeUnidade, type AppUnidade } from '@/lib/tarefix/unidades'

/**
 * Cria uma unidade (outra barbearia do mesmo dono). Usada pela compra da
 * unidade extra (depois do pagamento: só os apps comprados, por 1 ano) e pelo
 * admin (sem pagar: todos os apps da principal, sem vencer). Os produtos dela
 * vêm da principal (gatilho no banco); equipe, tarefas e vendas são próprias.
 * Só o servidor usa este módulo.
 */

type Db = ReturnType<typeof createTarefixAdmin>

const NIVEIS_PADRAO = [
  { percentual: 90, premio: 'R$ 50' },
  { percentual: 100, premio: 'R$ 100' },
]

const igual = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }) === 0

/** Já existe uma barbearia do dono com este nome? (o nome que sobrar livre, se `livre`) */
export function nomeDisponivel(nome: string, existentes: string[], livre = false): string | null {
  if (!existentes.some((e) => igual(e, nome))) return nome
  if (!livre) return null
  for (let i = 2; i <= 99; i++) {
    const outro = `${nome} ${i}`.slice(0, 60)
    if (!existentes.some((e) => igual(e, outro))) return outro
  }
  return null
}

/**
 * Confere se dá para criar (dono ativo, abaixo do limite e nome livre).
 * Devolve o recado para o dono, ou null se pode.
 */
export async function bloqueioDaUnidade(principalId: string, nome: string, db: Db = createTarefixAdmin()): Promise<string | null> {
  const lista = await listarUnidades(principalId, db)
  const principal = lista.find((u) => u.id === principalId)
  if (!principal) return 'Não achei a sua barbearia principal.'
  if (!principal.ativo) return 'Seu acesso está suspenso. Me chama no WhatsApp.'
  if (lista.length >= LIMITE_UNIDADES) return `Limite de ${LIMITE_UNIDADES} barbearias por conta. Me chama no WhatsApp.`
  if (!nomeDisponivel(nome, lista.map((u) => u.nome))) return 'Você já tem uma barbearia com esse nome.'
  return null
}

export async function criarUnidade(
  d: {
    principalId: string
    nome: string
    /** copiar funções e catálogo do Extrafix */
    copiar: boolean
    /** de qual barbearia do dono copiar (precisa ser dele; senão, a principal) */
    copiarDe?: string | null
    /** depois do pagamento: nunca falha por nome repetido (vira "Nome 2") */
    nomeLivre?: boolean
    /** unidade comprada: os apps dela (sem = todos os da principal) */
    apps?: AppUnidade[] | null
    /** unidade comprada: até quando vale (sem = não vence) */
    ate?: string | null
  },
  db: Db = createTarefixAdmin()
): Promise<{ ok: true; id: string; nome: string } | { ok: false; erro: string }> {
  const v = validarNomeUnidade(d.nome)
  if (!v.ok) return v
  const lista = await listarUnidades(d.principalId, db)
  const principalNaLista = lista.find((u) => u.id === d.principalId)
  if (!principalNaLista) return { ok: false, erro: 'Barbearia principal não encontrada.' }
  if (lista.length >= LIMITE_UNIDADES) return { ok: false, erro: `Limite de ${LIMITE_UNIDADES} barbearias por conta.` }
  const nome = nomeDisponivel(v.nome, lista.map((u) => u.nome), d.nomeLivre)
  if (!nome) return { ok: false, erro: 'Você já tem uma barbearia com esse nome.' }

  const origemId = d.copiarDe && lista.some((u) => u.id === d.copiarDe) ? d.copiarDe : d.principalId
  const [{ data: p }, { data: origem }] = await Promise.all([
    db.from('empresas').select('*').eq('id', d.principalId).single(),
    db.from('empresas').select('*').eq('id', origemId).single(),
  ])
  if (!p || !origem) return { ok: false, erro: 'Barbearia principal não encontrada.' }

  const { data: nova, error } = await db
    .from('empresas')
    .insert({
      nome,
      matriz_id: d.principalId,
      criado_por: p.criado_por ?? null,
      logo_url: p.logo_url ?? null,
      horario_fechamento: origem.horario_fechamento,
      tom_mensagens: origem.tom_mensagens,
      liberar_continuas_min: origem.liberar_continuas_min,
      ...(origem.push_tipos ? { push_tipos: origem.push_tipos } : {}),
      ...(d.apps?.length ? { unidade_apps: limparApps(d.apps) } : {}),
      ...(d.ate ? { unidade_ate: d.ate } : {}),
      ...(d.copiar
        ? {
            clube: origem.clube ?? null,
            clube_desconto_pct: origem.clube_desconto_pct ?? 0,
            clube_desconto_produtos_pct: origem.clube_desconto_produtos_pct ?? null,
          }
        : {}),
    })
    .select('id')
    .single()
  if (error || !nova) return { ok: false, erro: `Não deu para criar a unidade: ${error?.message ?? 'erro desconhecido'}` }
  const id = nova.id as string

  await db.from('bonus_config').insert({ empresa_id: id, ativo: false, mostrar_para_colaborador: true, niveis: NIVEIS_PADRAO })

  if (d.copiar) {
    const [{ data: funcoes }, { data: catalogo }] = await Promise.all([
      db.from('funcoes').select('nome, descricao, ativo').eq('empresa_id', origemId).eq('ativo', true),
      db.from('extrafix_catalogo').select('nome, natureza, preco, comissao_pct, comissao, rapido, frase, ativo, ordem, incluso_clube').eq('empresa_id', origemId).eq('ativo', true),
    ])
    if (funcoes?.length) await db.from('funcoes').insert(funcoes.map((f) => ({ ...f, empresa_id: id })))
    if (catalogo?.length) await db.from('extrafix_catalogo').insert(catalogo.map((c) => ({ ...c, empresa_id: id })))
  }
  return { ok: true, id, nome }
}
