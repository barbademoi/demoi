'use server'

import { revalidatePath } from 'next/cache'
import { donoOuErro, type Resultado } from '@/lib/tarefix/dono'
import { concederAcesso, ehAdmin, empresaDosProdutos, type ResultadoConcessao } from '@/lib/tarefix/acessos'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { validadeMaisUmAno } from '@/lib/tarefix/extrafix'

export async function concederAcessoAcao(d: { nome: string; email: string; empresa: string; produto?: 'tarefix' | 'extrafix' }): Promise<ResultadoConcessao> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  if (!(await ehAdmin(s.userId))) return { ok: false, erro: 'Só o administrador pode conceder acesso.' }
  // "Só Extrafix": a conta nasce igual à de quem compra (sem tarefas), sem vencimento
  const r = await concederAcesso(s.userId, { nome: d.nome, email: d.email, empresa: d.empresa }, d.produto === 'extrafix' ? { tarefix: false, extrafix: true, extrafix_ate: null } : undefined)
  revalidatePath('/tarefix/painel/acessos')
  return r
}

/** Suspende ou reativa a empresa de um mentorado (não vale para a própria). */
export async function definirAcessoAtivo(empresaId: string, ativo: boolean): Promise<Resultado> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  if (!(await ehAdmin(s.userId))) return { ok: false, erro: 'Só o administrador pode mudar acessos.' }
  if (s.unidades.some((u) => u.id === empresaId)) return { ok: false, erro: 'Você não pode suspender a sua própria empresa.' }
  const db = createTarefixAdmin()
  const { error } = await db.from('empresas').update({ ativo }).eq('id', await empresaDosProdutos(empresaId, db))
  if (error) return { ok: false, erro: error.message }
  revalidatePath('/tarefix/painel/acessos')
  return { ok: true }
}

/** Libera ou bloqueia o EXTRAFIX (plano de vendas) de uma empresa. Só o admin. */
export async function definirExtrafix(empresaId: string, liberado: boolean): Promise<Resultado> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  if (!(await ehAdmin(s.userId))) return { ok: false, erro: 'Só o administrador pode liberar o EXTRAFIX.' }
  const db = createTarefixAdmin()
  const { error } = await db.from('empresas').update({ extrafix: liberado }).eq('id', await empresaDosProdutos(empresaId, db))
  if (error) return { ok: false, erro: error.message }
  revalidatePath('/tarefix/painel/acessos')
  revalidatePath('/tarefix/painel', 'layout')
  return { ok: true }
}

/** Renova o Extrafix por mais 1 ano (a partir da validade atual, se ainda não venceu). Só o admin. */
export async function renovarExtrafix(empresaId: string): Promise<Resultado> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  if (!(await ehAdmin(s.userId))) return { ok: false, erro: 'Só o administrador pode renovar o EXTRAFIX.' }
  const db = createTarefixAdmin()
  const alvo = await empresaDosProdutos(empresaId, db)
  const { data: e } = await db.from('empresas').select('extrafix_ate').eq('id', alvo).maybeSingle()
  const { error } = await db.from('empresas').update({ extrafix: true, extrafix_ate: validadeMaisUmAno(e?.extrafix_ate ?? null) }).eq('id', alvo)
  if (error) return { ok: false, erro: error.message }
  revalidatePath('/tarefix/painel/acessos')
  return { ok: true }
}

/** Renova o Tarefix por mais 1 ano (a partir da validade atual, se ainda não venceu). Só o admin. */
export async function renovarTarefixAdmin(empresaId: string): Promise<Resultado> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  if (!(await ehAdmin(s.userId))) return { ok: false, erro: 'Só o administrador pode renovar o Tarefix.' }
  const db = createTarefixAdmin()
  const alvo = await empresaDosProdutos(empresaId, db)
  const { data: e } = await db.from('empresas').select('tarefix_ate').eq('id', alvo).maybeSingle()
  const { error } = await db.from('empresas').update({ tarefix: true, tarefix_ate: validadeMaisUmAno(e?.tarefix_ate ?? null) }).eq('id', alvo)
  if (error) return { ok: false, erro: error.message }
  revalidatePath('/tarefix/painel/acessos')
  return { ok: true }
}

/** Tira o vencimento do Tarefix (acesso sem prazo, dado pelo admin). Só o admin. */
export async function tarefixSemVencer(empresaId: string): Promise<Resultado> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  if (!(await ehAdmin(s.userId))) return { ok: false, erro: 'Só o administrador pode mudar o Tarefix.' }
  const db = createTarefixAdmin()
  const { error } = await db.from('empresas').update({ tarefix_ate: null }).eq('id', await empresaDosProdutos(empresaId, db))
  if (error) return { ok: false, erro: error.message }
  revalidatePath('/tarefix/painel/acessos')
  return { ok: true }
}

/** Liga ou desliga as tarefas do Tarefix (conta só Extrafix ↔ os dois produtos). Só o admin. */
export async function definirTarefix(empresaId: string, liberado: boolean): Promise<Resultado> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  if (!(await ehAdmin(s.userId))) return { ok: false, erro: 'Só o administrador pode mudar os produtos.' }
  if (s.unidades.some((u) => u.id === empresaId) && !liberado) return { ok: false, erro: 'Você não pode tirar o Tarefix da sua própria empresa.' }
  const db = createTarefixAdmin()
  const { error } = await db.from('empresas').update({ tarefix: liberado }).eq('id', await empresaDosProdutos(empresaId, db))
  if (error) return { ok: false, erro: error.message }
  revalidatePath('/tarefix/painel/acessos')
  revalidatePath('/tarefix/painel', 'layout')
  return { ok: true }
}
