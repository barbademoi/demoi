import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { carregarBaseMensagens } from '@/lib/bm2/disparosServidor'
import { montarPublicos, infoPublico, PUBLICOS, IDEIAS_CAMPANHA, type Publico } from '@/lib/bm2/disparos'
import MontarFila from './MontarFila'

export const dynamic = 'force-dynamic'

/** Escolher os clientes e a mensagem de um público antes de montar a fila. */
export default async function NovaFila({ searchParams }: { searchParams: { publico?: string; filtro?: string } }) {
  const publico = (PUBLICOS.includes(searchParams.publico as Publico) ? searchParams.publico : 'sumidos') as Publico
  const filtro = searchParams.filtro === 'clube' || searchParams.filtro === 'avulsos' ? searchParams.filtro : 'todos'
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(`/login?proximo=/v2/clientes/mensagens/novo?publico=${publico}`)
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')

  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
  const base = await carregarBaseMensagens(createAdminClient(), b.id, hoje)
  const lista = montarPublicos({ ...base, barbearia: b.nome, filtroCampanha: filtro })[publico]
  const info = infoPublico(publico, base.preco)
  return (
    <MontarFila
      publico={publico}
      filtro={filtro}
      titulo={info.titulo}
      sub={info.sub}
      modeloPadrao={info.modelo}
      ideias={publico === 'campanha' ? IDEIAS_CAMPANHA : []}
      alvos={lista.alvos}
      semTelefone={lista.semTelefone}
      recentes={lista.recentes}
      sairam={lista.sairam}
      temHistorico={!!base.cob}
      coberturaCurta={!base.cob || base.cob.dias < 28}
      semContatos={base.contatos.length === 0}
    />
  )
}
