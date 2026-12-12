import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { lerBarbeariaDoUsuario, carregarPainelDaBarbearia } from '@/lib/bm2/dono'
import { temIa } from '@/lib/bm2/ia'
import { usosHoje, LIMITE_DIARIO, inicioDoDiaBrasilia } from '@/lib/bm2/servidor'
import { lerFeed, marcarLidas } from '@/lib/bm2/gerenteServidor'
import Cabecalho from '@/components/bm2/Cabecalho'
import Feed, { type ItemFeed } from './Feed'

export const dynamic = 'force-dynamic'

/** O gerente do dono: as mensagens do dia e as perguntas, como uma conversa. */
export default async function GerenteV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/gerente')
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')

  const admin = createAdminClient()
  const ligado = temIa()
  const [feed, usadas, painel] = await Promise.all([
    lerFeed(admin, b.id, 'dono'),
    ligado ? usosHoje(b.id, 'pergunta').catch(() => 0) : Promise.resolve(0),
    carregarPainelDaBarbearia(supabase, b).catch(() => null),
  ])
  const naoLidas = feed.filter((m) => !m.lida_em).map((m) => m.id)
  if (naoLidas.length > 0) await marcarLidas(admin, b.id, 'dono')

  const inicioHoje = inicioDoDiaBrasilia()
  const temHoje = feed.some((m) => m.criada_em >= inicioHoje && m.tipo !== 'pergunta' && m.tipo !== 'resposta')
  const cal = painel?.calendario
  const diaAberto = !!cal && cal.indiceHoje >= 0 && !!cal.dias[cal.indiceHoje]?.aberto

  const itens: ItemFeed[] = feed.map((m) => ({
    id: m.id, tipo: m.tipo, titulo: m.titulo, corpo: m.corpo,
    blocos: Array.isArray(m.blocos) ? m.blocos : [], acoes: Array.isArray(m.acoes) ? m.acoes : [],
    criada_em: m.criada_em, lida_em: m.lida_em, resolvida_em: m.resolvida_em, resultado: m.resultado, dados: m.dados,
  }))

  return (
    <main className="b2-entra b2-leitura">
      <Cabecalho titulo="Gerente" subtitulo="O resumo do dia, os alertas e as suas perguntas" voltar="/v2" />
      <Feed
        inicial={itens}
        naoLidasAntes={naoLidas}
        temHoje={temHoje}
        diaAberto={diaAberto}
        ligado={ligado}
        restantes={ligado ? Math.max(0, LIMITE_DIARIO.pergunta - usadas) : null}
      />
    </main>
  )
}
