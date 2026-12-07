import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { listarUnidades } from '@/lib/tarefix/dono'
import { extrafixLiberado, tarefixLiberado, validadeMaisUmAno } from '@/lib/tarefix/extrafix'
import { hojeSP, somarDias } from '@/lib/tarefix/datas'
import { DIAS_DE_ACESSO, LANCAMENTO } from '@/lib/tarefix/extrafixLancamento'
import { precoDaCompra } from '@/lib/tarefix/extrafixCompraRegras'
import { bloqueioDaUnidade, criarUnidade } from '@/lib/tarefix/unidadesServidor'
import {
  APPS_UNIDADE,
  NOME_APP,
  PRECO_UNIDADE,
  appDaOferta,
  limparApps,
  nomeDosApps,
  precoDaUnidade,
  precoParaAdicionar,
  validadeDaUnidade,
  type AppUnidade,
} from '@/lib/tarefix/unidades'
import { PRODUTO, type DetalhesRenovacao, type DetalhesUnidade, type PedidoLimpo } from './produtos'

/**
 * CHECKOUT PRÓPRIO · unidade extra do Tarefix/Extrafix (por app, anual).
 * - nova: R$ 47/ano com um app, R$ 67/ano com Tarefix + Extrafix (só os apps
 *   que a conta principal tem);
 * - renovar: +1 ano de uma ou mais unidades (paga a soma);
 * - app: mais um app numa unidade comprada (paga a diferença até o combo).
 * O preço é sempre calculado aqui, no servidor. Só o servidor usa este módulo.
 */

type Db = ReturnType<typeof createTarefixAdmin>
type Conta = { id?: string | null; email: string } | null

/** O que foi liberado (vai para o e-mail, a tela de obrigado e o aviso do admin). */
export type UnidadeLiberada = {
  tipo: 'nova' | 'renovar' | 'app'
  /** a unidade para abrir (null quando renovou várias) */
  id: string | null
  /** nome da unidade (ou "Centro e Bairro" na renovação) */
  nome: string
  apps: AppUnidade[]
  /** até quando vale (null = unidade antiga, não vence) */
  ate: string | null
  /** adicionar app: qual */
  app?: AppUnidade
  /** oferta: o app que também foi ligado na principal */
  oferta?: AppUnidade
}

/**
 * Preço do app da conta na oferta "app que falta + unidade": o mesmo da compra
 * avulsa (Tarefix R$ 47; Extrafix pelo preço do dia).
 */
export function precoDoAppNaOferta(app: AppUnidade, agora: Date = new Date()): number {
  return app === 'tarefix' ? PRODUTO.tarefix.centavos : (precoDaCompra(agora) ?? LANCAMENTO.precoDepoisCentavos)
}

/** Oferta: a unidade com os dois apps sai pelo preço de um app, mais o app da conta. */
export const precoDaOferta = (app: AppUnidade, agora: Date = new Date()) => PRECO_UNIDADE.app + precoDoAppNaOferta(app, agora)

/** Dono do Tarefix/Extrafix desta conta (pelo login; senão, pelo e-mail). */
export async function donoDaConta(email: string, conta: Conta, db: Db = createTarefixAdmin()): Promise<{ id: string; email: string | null; empresa_id: string } | null> {
  type Linha = { id: string; email: string | null; empresa_id: string }
  if (conta?.id) {
    const { data } = await db.from('donos').select('id, email, empresa_id').eq('id', conta.id).maybeSingle()
    if (data) return data as Linha
  }
  const { data } = await db.from('donos').select('id, email, empresa_id').eq('email', email.toLowerCase()).maybeSingle()
  return (data as Linha | null) ?? null
}

const juntar = (nomes: string[]) => (nomes.length <= 1 ? nomes.join('') : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`)

/**
 * Confere o pedido na conta e calcula o valor. Devolve o pedido pronto
 * (com o valor, o texto do checkout e os detalhes) ou o recado para o dono.
 */
export async function prepararUnidade(dados: PedidoLimpo, conta: Conta, hoje: string = hojeSP(), db: Db = createTarefixAdmin()): Promise<{ ok: true; dados: PedidoLimpo } | { ok: false; erro: string }> {
  const det = dados.detalhes
  if (!det || det.tipo === 'combo' || det.tipo === 'unidade-bm') return { ok: false, erro: 'Pedido incompleto. Tente de novo.' }
  const dono = await donoDaConta(dados.email, conta, db)
  if (!dono) return { ok: false, erro: 'A unidade extra é para quem já usa o Tarefix ou o Extrafix. Entre com a conta da sua barbearia.' }
  const { data: principal } = await db.from('empresas').select('*').eq('id', dono.empresa_id).maybeSingle()
  if (!principal) return { ok: false, erro: 'Não achei a sua barbearia principal.' }
  if (principal.ativo === false) return { ok: false, erro: 'Seu acesso está suspenso. Me chama no WhatsApp.' }
  const temApps = APPS_UNIDADE.filter((a) => (a === 'tarefix' ? tarefixLiberado(principal) : extrafixLiberado(principal, hoje)))
  const lista = (await listarUnidades(dono.empresa_id, db)).filter((u) => u.id !== dono.empresa_id)

  if (det.tipo === 'renovar') {
    const itens = det.ids
      .map((id) => lista.find((u) => u.id === id))
      .filter((u): u is NonNullable<typeof u> => Boolean(u?.vence))
      .map((u) => {
        const apps = u.apps?.length ? u.apps : (['tarefix'] as AppUnidade[])
        return { id: u.id, nome: u.nome, apps, centavos: precoDaUnidade(apps) }
      })
    if (!itens.length) return { ok: false, erro: 'Nenhuma dessas unidades tem renovação.' }
    const centavos = itens.reduce((s, i) => s + i.centavos, 0)
    const nomes = itens.map((i) => i.nome)
    return {
      ok: true,
      dados: {
        ...dados,
        empresa: juntar(nomes).slice(0, 80),
        centavos,
        descricao: itens.length === 1 ? `Renovação da unidade ${nomes[0]} (1 ano)` : `Renovação de ${itens.length} unidades (1 ano)`,
        detalhes: { tipo: 'renovar', ids: itens.map((i) => i.id), itens },
      },
    }
  }

  if (det.tipo === 'app') {
    const u = lista.find((x) => x.id === det.id)
    if (!u) return { ok: false, erro: 'Unidade não encontrada.' }
    if (!u.apps) return { ok: false, erro: 'Essa unidade já tem todos os apps da sua conta.' }
    if (u.apps.includes(det.app)) return { ok: false, erro: `Essa unidade já tem o ${NOME_APP[det.app]}.` }
    if (!temApps.includes(det.app)) return { ok: false, erro: `Sua conta ainda não tem o ${NOME_APP[det.app]}.` }
    const apps = limparApps([...u.apps, det.app])
    return {
      ok: true,
      dados: { ...dados, empresa: u.nome, centavos: precoParaAdicionar(u.apps, det.app), descricao: `${NOME_APP[det.app]} na unidade ${u.nome}`, detalhes: { tipo: 'app', id: u.id, app: det.app, nome: u.nome, apps } },
    }
  }

  if (det.oferta) {
    // oferta: só para quem tem um app e não tem o outro
    if (appDaOferta(temApps) !== det.oferta) return { ok: false, erro: temApps.includes(det.oferta) ? `Sua conta já tem o ${NOME_APP[det.oferta]}. Escolha a unidade com os dois apps.` : 'Essa oferta não vale para a sua conta.' }
    const bloqueio = await bloqueioDaUnidade(dono.empresa_id, det.unidade, db)
    if (bloqueio) return { ok: false, erro: bloqueio }
    const apps = limparApps(['tarefix', 'extrafix'])
    return {
      ok: true,
      dados: { ...dados, centavos: precoDaOferta(det.oferta), descricao: `${NOME_APP[det.oferta]} na conta + unidade com Tarefix e Extrafix (1 ano)`, detalhes: { ...det, apps } },
    }
  }
  const apps = limparApps(det.apps)
  if (!temApps.length) return { ok: false, erro: 'Sua conta não tem nenhum app ativo para a unidade. Me chama no WhatsApp.' }
  const falta = apps.find((a) => !temApps.includes(a))
  if (falta) return { ok: false, erro: `Sua conta não tem o ${NOME_APP[falta]}. Escolha entre os apps que você já usa.` }
  if (!apps.length) return { ok: false, erro: 'Escolha o app da unidade.' }
  const bloqueio = await bloqueioDaUnidade(dono.empresa_id, det.unidade, db)
  if (bloqueio) return { ok: false, erro: bloqueio }
  return { ok: true, dados: { ...dados, centavos: precoDaUnidade(apps), descricao: `${nomeDosApps(apps)} · unidade extra (1 ano)`, detalhes: { ...det, apps } } }
}

/**
 * Libera o pedido pago: cria a unidade, renova ou põe o app. Pode ser
 * repetido sem efeito dobrado (a venda guarda o que já foi feito).
 */
export async function liberarUnidade(
  v: { id: string; email: string; empresa: string; user_id: string | null; detalhes?: DetalhesUnidade | null },
  hoje: string = hojeSP(),
  db: Db = createTarefixAdmin(),
  /** oferta com o Tarefix: liga as tarefas na conta (a mesma liberação da compra do Tarefix) */
  ligarTarefix?: () => Promise<{ ok: true } | { ok: false; erro: string }>
): Promise<{ ok: true; donoId: string; email: string; unidade: UnidadeLiberada; aviso?: string } | { ok: false; erro: string }> {
  const email = String(v.email).toLowerCase()
  const dono = await donoDaConta(email, v.user_id ? { id: v.user_id, email } : null, db)
  if (!dono) return { ok: false, erro: 'Não achei o dono desta compra no Tarefix.' }
  const conta = { donoId: dono.id, email: dono.email || email }
  const det: DetalhesUnidade = v.detalhes ?? { unidade: v.empresa, copiar: true, copiar_de: null }

  if (det.tipo === 'renovar') {
    const lista = (await listarUnidades(dono.empresa_id, db)).filter((u) => u.id !== dono.empresa_id)
    type Item = NonNullable<DetalhesRenovacao['itens']>[number]
    let itens: Item[] = det.itens ?? det.ids.map((id) => {
      const u = lista.find((x) => x.id === id)
      const apps = u?.apps?.length ? u.apps : (['tarefix'] as AppUnidade[])
      return { id, nome: u?.nome ?? 'Unidade', apps, centavos: precoDaUnidade(apps) }
    })
    itens = itens.filter((i) => lista.some((u) => u.id === i.id))
    if (!itens.length) return { ok: false, erro: 'As unidades desta renovação não estão mais na conta.' }
    const info = (lista2: typeof itens): UnidadeLiberada => ({
      tipo: 'renovar',
      id: lista2.length === 1 ? lista2[0].id : null,
      nome: juntar(lista2.map((i) => i.nome)),
      apps: limparApps(lista2.flatMap((i) => i.apps)),
      ate: lista2.map((i) => i.ate ?? '').sort()[0] || null,
    })
    if (det.feito) return { ok: true, ...conta, unidade: info(itens) }
    // as datas novas ficam gravadas antes: repetir a liberação não soma outro ano
    if (!itens.every((i) => i.ate)) {
      itens = itens.map((i) => ({ ...i, ate: i.ate ?? validadeDaUnidade(lista.find((u) => u.id === i.id)?.vence ?? null, hoje) }))
      await db.from('vendas').update({ detalhes: { ...det, itens } satisfies DetalhesRenovacao }).eq('id', v.id)
    }
    for (const i of itens) {
      const { error } = await db.from('empresas').update({ unidade_ate: i.ate }).eq('id', i.id).eq('matriz_id', dono.empresa_id)
      if (error) return { ok: false, erro: `Não consegui renovar ${i.nome}: ${error.message}` }
    }
    await db.from('vendas').update({ detalhes: { ...det, itens, feito: true } satisfies DetalhesRenovacao }).eq('id', v.id)
    return { ok: true, ...conta, unidade: info(itens) }
  }

  if (det.tipo === 'app') {
    const { data: u } = await db.from('empresas').select('id, nome, unidade_apps, unidade_ate').eq('id', det.id).eq('matriz_id', dono.empresa_id).maybeSingle()
    if (!u) return { ok: false, erro: 'A unidade desta compra não está mais na conta.' }
    const apps = limparApps([...((u.unidade_apps as string[] | null) ?? []), det.app])
    // o gatilho do banco refaz os produtos da unidade a partir da principal
    const { error } = await db.from('empresas').update({ unidade_apps: apps }).eq('id', u.id)
    if (error) return { ok: false, erro: `Não consegui liberar o ${NOME_APP[det.app]}: ${error.message}` }
    return { ok: true, ...conta, unidade: { tipo: 'app', id: u.id as string, nome: u.nome as string, apps, ate: (u.unidade_ate as string | null) ?? null, app: det.app } }
  }

  // unidade nova (pedido antigo sem apps: todos os apps, sem vencer)
  const apps = det.apps ? limparApps(det.apps) : null
  const pedido = det.unidade || v.empresa
  const oferta = det.oferta ? { oferta: det.oferta } : {}
  if (det.oferta && !det.oferta_feita) {
    // oferta: primeiro o app que faltava na principal (a unidade nasce com ele ligado)
    if (det.oferta === 'tarefix') {
      const r = ligarTarefix ? await ligarTarefix() : await ligarNaPrincipal(db, dono.empresa_id, { tarefix: true, tarefix_ate: validadeMaisUmAno(null, hoje), ativo: true })
      if (!r.ok) return r
    } else {
      const r = await ligarNaPrincipal(db, dono.empresa_id, { extrafix: true, extrafix_ate: somarDias(hoje, DIAS_DE_ACESSO), ativo: true })
      if (!r.ok) return r
    }
    det.oferta_feita = true
    await db.from('vendas').update({ detalhes: det }).eq('id', v.id)
  }
  if (det.empresa_id) {
    // liberação repetida (a unidade foi criada e algo falhou depois): não cria outra
    const { data: ja } = await db.from('empresas').select('id, nome, unidade_ate').eq('id', det.empresa_id).eq('matriz_id', dono.empresa_id).maybeSingle()
    if (ja) return { ok: true, ...conta, unidade: { tipo: 'nova', id: ja.id as string, nome: ja.nome as string, apps: apps ?? ['tarefix', 'extrafix'], ate: (ja.unidade_ate as string | null) ?? null, ...oferta } }
  }
  const ate = apps ? validadeDaUnidade(null, hoje) : null
  const r = await criarUnidade({ principalId: dono.empresa_id, nome: pedido, copiar: det.copiar !== false, copiarDe: det.copiar_de, nomeLivre: true, apps, ate }, db)
  if (!r.ok) return r
  await db.from('vendas').update({ detalhes: { ...det, unidade: r.nome, empresa_id: r.id, ...(ate ? { ate } : {}) } }).eq('id', v.id)
  return {
    ok: true,
    ...conta,
    unidade: { tipo: 'nova', id: r.id, nome: r.nome, apps: apps ?? ['tarefix', 'extrafix'], ate, ...oferta },
    aviso: r.nome !== pedido ? `já existia uma barbearia "${pedido}": a nova ficou "${r.nome}"` : undefined,
  }
}

/** Liga um app na barbearia principal (as unidades seguem pelo gatilho do banco). */
async function ligarNaPrincipal(db: Db, empresaId: string, campos: Record<string, unknown>): Promise<{ ok: true } | { ok: false; erro: string }> {
  const { error } = await db.from('empresas').update(campos).eq('id', empresaId)
  return error ? { ok: false, erro: `Não consegui liberar o app na conta: ${error.message}` } : { ok: true }
}
