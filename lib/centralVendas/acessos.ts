/**
 * DEMÔI FIRE · ABA ACESSOS · leitura (só no servidor).
 * Junta numa lista só as contas do Auth, o BarberMeta (usuarios), o Tarefix e o
 * Extrafix (donos → empresas) e as marcas de mentorado. Quem chama já conferiu
 * que é o admin (exigirAdminCentral).
 */

import { createAdminClient } from '@/lib/supabase/admin'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { montarPessoas, type ContaAuth, type LinhaDono, type LinhaEmpresa, type LinhaPessoa, type LinhaUsuario, type Pessoa } from './pessoas'

const PAGINA = 1000

type Consulta = { range: (de: number, ate: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }> }

/** Lê todas as páginas (o PostgREST devolve no máximo 1000 linhas por vez). */
async function todas<T>(nome: string, consulta: () => Consulta): Promise<T[]> {
  const out: T[] = []
  for (let de = 0; de < 100_000; de += PAGINA) {
    const { data, error } = await consulta().range(de, de + PAGINA - 1)
    if (error) throw new Error(`${nome}: ${error.message}`)
    out.push(...((data ?? []) as T[]))
    if (!data || data.length < PAGINA) break
  }
  return out
}

export const COLUNAS_USUARIO = 'id, email, barbearia_id, tipo_acesso, status_assinatura, valido_ate, plus_manual, plus_manual_ate, origem, whatsapp'
export const COLUNAS_EMPRESA = 'id, nome, ativo, tarefix, tarefix_ate, extrafix, extrafix_ate, matriz_id'

export async function lerPessoas(agora = new Date()): Promise<Pessoa[]> {
  const tf = createTarefixAdmin()
  const bm = createAdminClient()
  const [contas, usuarios, barbearias, donos, empresas, marcas, vendas] = await Promise.all([
    todas<ContaAuth>('contas', () => tf.rpc('central_contas').order('criado_em', { ascending: false }) as unknown as Consulta),
    todas<LinhaUsuario>('usuarios', () => bm.from('usuarios').select(COLUNAS_USUARIO).order('created_at') as unknown as Consulta),
    todas<{ id: string; nome: string }>('barbearias', () => bm.from('barbearias').select('id, nome').order('id') as unknown as Consulta),
    todas<LinhaDono>('donos', () => tf.from('donos').select('id, empresa_id, nome, email').order('id') as unknown as Consulta),
    todas<LinhaEmpresa>('empresas', () => tf.from('empresas').select(COLUNAS_EMPRESA).order('id') as unknown as Consulta),
    todas<LinhaPessoa>('marcas', () => tf.from('central_pessoas').select('email, mentorado, nota').order('email') as unknown as Consulta),
    // o WhatsApp de quem comprou no checkout (para quem não tem no BarberMeta)
    todas<{ email: string | null; whatsapp: string | null }>('vendas', () => tf.from('vendas').select('email, whatsapp').not('whatsapp', 'is', null).order('criado_em', { ascending: false }) as unknown as Consulta),
  ])
  const whatsapps: Record<string, string> = {}
  for (const v of vendas) {
    const e = v.email?.toLowerCase()
    if (e && v.whatsapp && !whatsapps[e]) whatsapps[e] = v.whatsapp
  }
  return montarPessoas({ contas, usuarios, barbearias, donos, empresas, marcas, whatsapps }, agora)
}
