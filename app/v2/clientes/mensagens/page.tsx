import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { carregarBaseMensagens, listarDisparos } from '@/lib/bm2/disparosServidor'
import { montarPublicos, resultadoDisparo, infoPublico, PUBLICOS } from '@/lib/bm2/disparos'
import TelaMensagens, { type CartaoPublico, type LinhaFila } from './TelaMensagens'

export const dynamic = 'force-dynamic'

/** Mensagens para clientes: telefones, os 4 públicos e as filas de envio. */
export default async function MensagensV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/clientes/mensagens')
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')

  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
  const admin = createAdminClient()
  const [base, disparos] = await Promise.all([
    carregarBaseMensagens(admin, b.id, hoje),
    listarDisparos(admin, b.id).catch(() => []),
  ])
  const pubs = montarPublicos({ ...base, barbearia: b.nome })
  const cartoes: CartaoPublico[] = PUBLICOS.map((p) => {
    const info = infoPublico(p, base.preco)
    const l = pubs[p]
    return { publico: p, titulo: info.titulo, sub: info.sub, prontos: l.alvos.length, semTelefone: l.semTelefone, recentes: l.recentes }
  })
  const chavesHistorico = new Set(base.clientes.map((c) => c.chave))
  const comTelefone = new Set(base.contatos.filter((c) => !c.naoEnviar).map((c) => c.chave))
  const ligados = Array.from(comTelefone).filter((k) => chavesHistorico.has(k)).length
  const filas: LinhaFila[] = disparos.map((d) => {
    const r = resultadoDisparo(d.enviados, base.visitas, base.cob?.fim ?? null)
    return { id: d.id, titulo: d.titulo, criadoEm: d.criadoEm, total: d.total, enviados: d.enviados.length, pendentes: d.pendentes, voltaram: r.voltaram, valor: r.valor, aguardando: r.aguardando }
  })

  return (
    <TelaMensagens
      telefones={base.contatos.filter((c) => !c.naoEnviar).length}
      sairam={base.contatos.filter((c) => c.naoEnviar).length}
      ligados={ligados}
      clientesHistorico={base.clientes.length}
      fimRelatorio={base.cob?.fim ?? null}
      cartoes={cartoes}
      filas={filas}
    />
  )
}
