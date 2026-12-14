'use server'

import { revalidatePath } from 'next/cache'
import { quemEhDonoBm2 } from '@/lib/bm2/servidor'
import { createAdminClient } from '@/lib/supabase/admin'
import { montarPublicos, textoFinal, infoPublico, PUBLICOS, type Publico } from '@/lib/bm2/disparos'
import {
  carregarBaseMensagens, criarDisparo, marcarEnvio, apagarDisparo, apagarContatos, type Situacao,
} from '@/lib/bm2/disparosServidor'

/** Mais que isso numa fila só fica pesado de mandar à mão (e chama atenção do WhatsApp). */
const MAX_FILA = 200

const hojeSp = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })

/**
 * Monta a fila: o texto de cada cliente é refeito aqui, com os dados do
 * servidor, a partir do modelo que o dono escreveu. Só entram clientes do
 * público escolhido e telefones da lista deles.
 */
export async function montarFila(e: {
  publico: Publico
  filtro?: 'todos' | 'clube' | 'avulsos'
  modelo: string
  comSair: boolean
  escolhidos: { chave: string; telefone: string }[]
}): Promise<{ ok: true; id: string } | { ok: false; erro: string }> {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { ok: false, erro: quem.erro }
  if (!PUBLICOS.includes(e.publico)) return { ok: false, erro: 'Público inválido.' }
  const modelo = String(e.modelo ?? '').trim().slice(0, 1500)
  if (modelo.length < 10) return { ok: false, erro: 'Escreva a mensagem antes de montar a fila.' }
  if (!Array.isArray(e.escolhidos) || e.escolhidos.length === 0) return { ok: false, erro: 'Escolha pelo menos um cliente.' }
  if (e.escolhidos.length > MAX_FILA) return { ok: false, erro: `Escolha até ${MAX_FILA} clientes por fila.` }

  const admin = createAdminClient()
  const b = quem.barbearia
  const base = await carregarBaseMensagens(admin, b.id, hojeSp())
  const lista = montarPublicos({ ...base, barbearia: b.nome, filtroCampanha: e.filtro })[e.publico]
  const porChave = new Map(lista.alvos.map((a) => [a.chave, a]))
  const itens: { chave: string; nome: string; telefone: string; texto: string }[] = []
  const vistos = new Set<string>()
  for (const x of e.escolhidos) {
    const a = porChave.get(String(x.chave))
    if (!a || vistos.has(a.chave)) continue
    const tel = a.telefones.find((t) => t.telefone === String(x.telefone))
    if (!tel) continue
    vistos.add(a.chave)
    itens.push({ chave: a.chave, nome: a.nome, telefone: tel.telefone, texto: textoFinal(modelo, a.vars, !!e.comSair) })
  }
  if (itens.length === 0) return { ok: false, erro: 'Esses clientes não estão mais na lista. Abra a tela de novo.' }

  try {
    const titulo = `${infoPublico(e.publico, base.preco).titulo}${e.publico === 'campanha' && e.filtro && e.filtro !== 'todos' ? ` (${e.filtro === 'clube' ? 'clube' : 'avulsos'})` : ''}`
    const id = await criarDisparo(admin, { barbeariaId: b.id, usuarioId: quem.userId, publico: e.publico, titulo, modelo, itens })
    revalidatePath('/v2/clientes/mensagens')
    return { ok: true, id }
  } catch {
    return { ok: false, erro: 'Não deu para montar a fila agora. Tente de novo.' }
  }
}

export async function marcar(envioId: string, situacao: Situacao): Promise<{ ok: boolean }> {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { ok: false }
  if (!['pendente', 'enviado', 'pulado', 'sair'].includes(situacao)) return { ok: false }
  const ok = await marcarEnvio(createAdminClient(), quem.barbearia.id, String(envioId), situacao)
  return { ok }
}

export async function apagarFila(id: string): Promise<{ ok: boolean }> {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { ok: false }
  await apagarDisparo(createAdminClient(), quem.barbearia.id, String(id))
  revalidatePath('/v2/clientes/mensagens')
  return { ok: true }
}

export async function apagarTelefones(): Promise<{ ok: boolean; erro?: string }> {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { ok: false, erro: quem.erro }
  try {
    await apagarContatos(createAdminClient(), quem.barbearia.id)
  } catch {
    return { ok: false, erro: 'Não deu para apagar agora. Tente de novo.' }
  }
  revalidatePath('/v2/clientes/mensagens')
  return { ok: true }
}
