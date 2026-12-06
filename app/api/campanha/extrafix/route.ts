import { timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { configPush, segredoCron } from '@/lib/push/config'
import { enviarPara, reservarEnvio, devolverReserva, type Inscricao } from '@/lib/push/enviar'
import { enviar as enviarTarefix } from '@/lib/tarefix/push'
import { appsDaConta } from '@/lib/apps/conta'
import { disparoDaVez, linkDoDisparo, TAG_CAMPANHA, TIPO_CAMPANHA } from '@/lib/campanha/extrafixLancamento'

/**
 * CAMPANHA DO LANÇAMENTO DO EXTRAFIX: a notificação desta hora para os donos
 * que ainda não têm o Extrafix (BarberMeta e Tarefix). Os horários e textos
 * ficam em lib/campanha/extrafixLancamento.ts.
 *
 * Quem chama: o pg_cron do Supabase, a cada 10 minutos (só até o fim do
 * lançamento), com o segredo de `push_config` no cabeçalho `x-barbermeta-cron`,
 * como o agendador das notificações do BarberMeta.
 *
 * Sem repetir: cada dono recebe cada disparo uma vez só. No BarberMeta o
 * cadeado é `push_enviadas` (destino + marco); no Tarefix, `push_enviados`
 * (chave). Quem recebeu pelo BarberMeta não recebe o mesmo pelo Tarefix.
 * Só para donos (nunca para barbeiros) e só para quem não tem o Extrafix.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60

function iguais(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Roda em lotes pequenos para não abrir conexões demais de uma vez. */
async function emLotes<T>(itens: T[], tamanho: number, fn: (item: T) => Promise<void>) {
  for (let i = 0; i < itens.length; i += tamanho) await Promise.all(itens.slice(i, i + tamanho).map(fn))
}

/** Só para quem com certeza não tem o Extrafix (na dúvida, não manda). */
async function semExtrafix(userId: string): Promise<boolean> {
  const apps = await appsDaConta(userId).catch(() => null)
  return Boolean(apps) && apps!.extrafix === false
}

export async function GET(request: Request) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = createAdminClient() as any
  const doBanco = request.headers.get('x-barbermeta-cron') ?? ''
  const auth = request.headers.get('authorization') ?? ''
  const segredoEnv = process.env.CRON_SECRET
  let autorizado = !!segredoEnv && auth !== '' && iguais(auth, `Bearer ${segredoEnv}`)
  if (!autorizado && doBanco !== '') {
    const segredo = await segredoCron(admin)
    autorizado = !!segredo && iguais(doBanco, segredo)
  }
  if (!autorizado) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const disparo = disparoDaVez(new Date())
  if (!disparo) return NextResponse.json({ ok: true, disparo: null })

  const avisados = new Set<string>()
  const r = { disparo: disparo.marco, barbermeta: 0, tarefix: 0, comExtrafix: 0, jaEnviados: 0 }
  // quem já recebeu este disparo pelo Tarefix (numa rodada anterior) não recebe de novo pelo BarberMeta
  const tf = createTarefixAdmin()
  const prefixo = `campanha:${disparo.marco}:`
  const { data: jaTf } = await tf.from('push_enviados').select('chave').like('chave', `${prefixo}%`)
  for (const l of (jaTf ?? []) as { chave: string }[]) avisados.add(l.chave.slice(prefixo.length))

  // ── BarberMeta: aparelhos dos donos ──
  const cfg = await configPush(admin)
  if (cfg) {
    const { data } = await admin.from('push_inscricoes').select('id, endpoint, p256dh, auth, falhas, usuario_id, barbearia_id').not('usuario_id', 'is', null)
    type Linha = Inscricao & { usuario_id: string; barbearia_id: string | null }
    const porDono = new Map<string, { barbearia: string | null; aparelhos: Inscricao[] }>()
    for (const l of (data ?? []) as Linha[]) {
      const g = porDono.get(l.usuario_id) ?? { barbearia: l.barbearia_id, aparelhos: [] }
      g.aparelhos.push({ id: l.id, endpoint: l.endpoint, p256dh: l.p256dh, auth: l.auth, falhas: l.falhas })
      porDono.set(l.usuario_id, g)
    }
    await emLotes(Array.from(porDono.entries()), 8, async ([uid, g]) => {
      if (avisados.has(uid)) {
        r.jaEnviados++
        return
      }
      if (!(await semExtrafix(uid))) {
        r.comExtrafix++
        return
      }
      const destino = `dono:${uid}`
      if (!(await reservarEnvio(admin, g.barbearia, destino, TIPO_CAMPANHA, disparo.marco))) {
        r.jaEnviados++
        avisados.add(uid)
        return
      }
      const env = await enviarPara(admin, g.aparelhos, { titulo: disparo.titulo, corpo: disparo.corpo, url: linkDoDisparo('barbermeta'), tag: TAG_CAMPANHA }, cfg)
      if (env.entregues > 0) {
        r.barbermeta++
        avisados.add(uid)
      } else {
        await devolverReserva(admin, destino, disparo.marco)
      }
    })
  }

  // ── Tarefix: aparelhos dos donos (quem já recebeu pelo BarberMeta fica de fora) ──
  const { data: insTf } = await tf.from('push_inscricoes').select('id, endpoint, p256dh, auth, dono_id, empresa_id').not('dono_id', 'is', null)
  type LinhaTf = { id: string; endpoint: string; p256dh: string; auth: string; dono_id: string; empresa_id: string }
  const porDonoTf = new Map<string, { empresa: string; aparelhos: LinhaTf[] }>()
  for (const l of (insTf ?? []) as LinhaTf[]) {
    const g = porDonoTf.get(l.dono_id) ?? { empresa: l.empresa_id, aparelhos: [] }
    g.aparelhos.push(l)
    porDonoTf.set(l.dono_id, g)
  }
  await emLotes(Array.from(porDonoTf.entries()), 8, async ([uid, g]) => {
    if (avisados.has(uid)) return
    if (!(await semExtrafix(uid))) {
      r.comExtrafix++
      return
    }
    const chave = `${prefixo}${uid}`
    const { error } = await tf.from('push_enviados').insert({ chave, empresa_id: g.empresa })
    if (error) {
      r.jaEnviados++
      return
    }
    const ok = await enviarTarefix(g.aparelhos, {
      titulo: disparo.titulo,
      corpo: disparo.corpo,
      url: linkDoDisparo('tarefix'),
      tag: TAG_CAMPANHA,
      icone: '/extrafix/icone-192.png',
    }).catch(() => 0)
    if (ok > 0) r.tarefix++
    else await tf.from('push_enviados').delete().eq('chave', chave)
  })

  return NextResponse.json({ ok: true, ...r })
}
