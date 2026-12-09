/**
 * BARBERMETA 2.0 · entrega dos avisos do 2.0 (servidor).
 *
 * Usa a mesma entrega do 1.0 (lib/push/enviar): o cadeado de `push_enviadas`
 * garante que cada aviso sai uma vez só, e a inscrição morta se apaga sozinha.
 * A diferença: só entram aparelhos com `origem = 'bm2'`.
 */
import { createAdminClient } from '@/lib/supabase/admin'
import { configPush, type ConfigPush } from '@/lib/push/config'
import { enviarPara, reservarEnvio, devolverReserva, type Inscricao } from '@/lib/push/enviar'
import type { Mensagem } from '@/lib/push/mensagens'
import { avisoFaixaBarbeiro, avisoFaixaCasa } from './avisos'
import type { Conquista } from './conquistasLancamento'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any

/** Aparelhos do 2.0 de uma barbearia, por destino ("dono:<id>" ou "barbeiro:<id>"). */
export async function aparelhosBm2(admin: Admin, barbeariaId: string): Promise<Map<string, Inscricao[]>> {
  const mapa = new Map<string, Inscricao[]>()
  const { data, error } = await admin
    .from('push_inscricoes')
    .select('id, endpoint, p256dh, auth, falhas, usuario_id, barbeiro_id')
    .eq('barbearia_id', barbeariaId)
    .eq('origem', 'bm2')
  if (error) {
    console.error('[bm2] não deu pra ler os aparelhos:', error)
    return mapa
  }
  type Linha = Inscricao & { usuario_id: string | null; barbeiro_id: string | null }
  for (const l of (data ?? []) as Linha[]) {
    const destino = l.usuario_id ? `dono:${l.usuario_id}` : l.barbeiro_id ? `barbeiro:${l.barbeiro_id}` : null
    if (!destino) continue
    const lista = mapa.get(destino) ?? []
    lista.push({ id: l.id, endpoint: l.endpoint, p256dh: l.p256dh, auth: l.auth, falhas: l.falhas })
    mapa.set(destino, lista)
  }
  return mapa
}

/** Reserva, manda e devolve a reserva se nenhum aparelho recebeu. */
export async function enviarUmaVez(o: {
  admin: Admin
  cfg: ConfigPush
  barbeariaId: string
  destino: string
  tipo: string
  marco: string
  aparelhos: Inscricao[]
  mensagem: Mensagem
}): Promise<boolean> {
  if (o.aparelhos.length === 0) return false
  if (!(await reservarEnvio(o.admin, o.barbeariaId, o.destino, o.tipo, o.marco))) return false
  const r = await enviarPara(o.admin, o.aparelhos, o.mensagem, o.cfg)
  if (r.entregues === 0) {
    await devolverReserva(o.admin, o.destino, o.marco)
    return false
  }
  return true
}

/**
 * Depois de um lançamento do dono no 2.0: avisa quem subiu de faixa e, se a
 * casa subiu, todos os barbeiros. Nunca derruba o lançamento: erro só vai
 * para o log.
 */
export async function avisarConquistas(o: {
  barbeariaId: string
  mes: number
  ano: number
  rotuloBase: string
  conquistas: Conquista[]
}): Promise<void> {
  if (o.conquistas.length === 0) return
  try {
    const admin: Admin = createAdminClient()
    const cfg = await configPush(admin)
    if (!cfg) return
    const aparelhos = await aparelhosBm2(admin, o.barbeariaId)
    if (aparelhos.size === 0) return

    const { data: barbeirosRaw } = await admin
      .from('barbeiros').select('id, link_codigo').eq('barbearia_id', o.barbeariaId).eq('ativo', true)
    const codigoPor = new Map(((barbeirosRaw ?? []) as { id: string; link_codigo: string }[]).map((b) => [b.id, b.link_codigo]))
    const periodo = `${o.ano}-${String(o.mes).padStart(2, '0')}`

    for (const c of o.conquistas) {
      if (c.tipo === 'barbeiro' && c.barbeiroId) {
        const destino = `barbeiro:${c.barbeiroId}`
        const codigo = codigoPor.get(c.barbeiroId)
        if (!codigo) continue
        await enviarUmaVez({
          admin, cfg, barbeariaId: o.barbeariaId, destino,
          tipo: 'bm2-faixa',
          marco: `bm2-faixa:${periodo}:${c.faixa}`,
          aparelhos: aparelhos.get(destino) ?? [],
          mensagem: avisoFaixaBarbeiro({ codigo, faixa: c.faixa, valor: c.valor, rotuloBase: o.rotuloBase, proxima: c.proxima }),
        })
      } else if (c.tipo === 'casa') {
        for (const [id, codigo] of Array.from(codigoPor.entries())) {
          const destino = `barbeiro:${id}`
          await enviarUmaVez({
            admin, cfg, barbeariaId: o.barbeariaId, destino,
            tipo: 'bm2-casa',
            marco: `bm2-casa:${periodo}:${c.faixa}`,
            aparelhos: aparelhos.get(destino) ?? [],
            mensagem: avisoFaixaCasa({ codigo, faixa: c.faixa }),
          })
        }
      }
    }
  } catch (e) {
    console.error('[bm2] aviso de conquista falhou:', e)
  }
}
