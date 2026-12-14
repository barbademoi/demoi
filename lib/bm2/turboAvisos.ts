/**
 * BARBERMETA 2.0 · avisos das vendas do Turbo pelo próprio 2.0.
 *
 * Com o Turbo ligado, a venda avisa o dono e o barbeiro nos aparelhos do 2.0
 * (push_inscricoes.origem = 'bm2'), não mais no app de vendas antigo. Quem
 * ainda não ligou os avisos do 2.0 continua recebendo pelo app antigo: quem
 * chama manda por lá quando aqui volta `false`.
 */
import { createAdminClient } from '@/lib/supabase/admin'
import { configPush } from '@/lib/push/config'
import { aparelhosBm2, enviarUmaVez } from './avisosServidor'


export type TextoAviso = { titulo: string; corpo: string }

/**
 * Manda o aviso da venda pelo 2.0. `chave` identifica o fato (ex.: "venda:<id>"):
 * o mesmo aviso nunca sai duas vezes para o mesmo aparelho.
 * Devolve se chegou a algum aparelho do dono e do barbeiro.
 */
export async function avisarVendaPelo2(o: {
  empresaId: string
  colaboradorId: string
  /** já conhecidos (tela do barbeiro no 2.0): economiza a busca */
  barbeariaId?: string
  barbeiroId?: string
  codigo?: string
  dono?: TextoAviso | null
  barbeiro?: TextoAviso | null
  chave: string
}): Promise<{ dono: boolean; barbeiro: boolean }> {
  const fora = { dono: false, barbeiro: false }
  try {
    const admin = createAdminClient()
    const quem = o.barbeariaId
      ? { barbeariaId: o.barbeariaId, barbeiroId: o.barbeiroId ?? null, codigo: o.codigo ?? null }
      : await (await import('./turboServidor')).barbeiroDoVendedor(o.empresaId, o.colaboradorId)
    if (!quem) return fora
    const cfg = await configPush(admin)
    if (!cfg) return fora
    const aparelhos = await aparelhosBm2(admin, quem.barbeariaId)
    let dono = false
    if (o.dono) {
      for (const [destino, lista] of Array.from(aparelhos.entries())) {
        if (!destino.startsWith('dono:')) continue
        const ok = await enviarUmaVez({
          admin, cfg, barbeariaId: quem.barbeariaId, destino, tipo: 'bm2-venda', marco: `dono-${o.chave}`, aparelhos: lista,
          mensagem: { ...o.dono, url: '/v2/extrafix', tag: `venda-${o.chave}` },
        }).catch(() => false)
        dono = dono || ok
      }
    }
    let barbeiro = false
    if (o.barbeiro && quem.barbeiroId) {
      const destino = `barbeiro:${quem.barbeiroId}`
      barbeiro = await enviarUmaVez({
        admin, cfg, barbeariaId: quem.barbeariaId, destino, tipo: 'bm2-venda', marco: `eu-${o.chave}`, aparelhos: aparelhos.get(destino) ?? [],
        mensagem: { ...o.barbeiro, url: quem.codigo ? `/b2/${encodeURIComponent(quem.codigo)}/vendas` : '/', tag: `venda-eu-${o.chave}` },
      }).catch(() => false)
    }
    return { dono, barbeiro }
  } catch (e) {
    console.error('[turbo] aviso da venda pelo 2.0:', e)
    return fora
  }
}
