import { createClient } from '@supabase/supabase-js'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import sql1 from '@/supabase/tarefix/001_estrutura.sql'
import sql2 from '@/supabase/tarefix/002_rls.sql'
import sql3 from '@/supabase/tarefix/003_storage.sql'
import sql4 from '@/supabase/tarefix/004_horario_tempo.sql'
import sql5 from '@/supabase/tarefix/005_horario_inicio.sql'
import sql6 from '@/supabase/tarefix/006_tarefas_dia_todo.sql'
import sql7 from '@/supabase/tarefix/007_observacoes.sql'
import sql8 from '@/supabase/tarefix/008_push.sql'
import sql9 from '@/supabase/tarefix/009_acessos.sql'
import sql10 from '@/supabase/tarefix/010_meu_dia.sql'
import sql11 from '@/supabase/tarefix/011_mentoria.sql'
import sql12 from '@/supabase/tarefix/012_periodo.sql'
import sql13 from '@/supabase/tarefix/013_checklist_missoes.sql'
import sql14 from '@/supabase/tarefix/014_missao_destaque.sql'
import sql15 from '@/supabase/tarefix/015_mentoria_acessos.sql'
import sql16 from '@/supabase/tarefix/016_comentario_entrega.sql'
import sql17 from '@/supabase/tarefix/017_vendas.sql'
import sql18 from '@/supabase/tarefix/018_plano_vendas.sql'
import sql19 from '@/supabase/tarefix/019_plano_niveis.sql'
import sql20 from '@/supabase/tarefix/020_sem_bonus.sql'
import sql21 from '@/supabase/tarefix/021_extrafix.sql'
import sql22 from '@/supabase/tarefix/022_extrafix_catalogo.sql'
import sql23 from '@/supabase/tarefix/023_extrafix_produto.sql'
import sql24 from '@/supabase/tarefix/024_extrafix_lancamento.sql'
import sql25 from '@/supabase/tarefix/025_push_app.sql'
import sql26 from '@/supabase/tarefix/026_push_recebido.sql'
import sql27 from '@/supabase/tarefix/027_push_envios.sql'
import sql28 from '@/supabase/tarefix/028_planos_dificuldade.sql'
import sql29 from '@/supabase/tarefix/029_extrafix_lancamento_v2.sql'
import sql30 from '@/supabase/tarefix/030_roteiro_reuniao.sql'
import sql31 from '@/supabase/tarefix/031_historico_reuniao.sql'
import sql32 from '@/supabase/tarefix/032_infinitepay.sql'
import sql33 from '@/supabase/tarefix/033_extrafix_liberacao_auto.sql'

/** SQL completo de instalação, numa transação só (se der erro, nada fica pela metade). */
export const SQL_INSTALACAO = ['begin;', sql1, sql2, sql3, sql4, sql5, sql6, sql7, sql8, sql9, sql10, sql11, sql12, sql13, sql14, sql15, sql16, sql17, sql18, sql19, sql20, sql21, sql22, sql23, sql24, sql25, sql26, sql27, sql28, sql29, sql30, sql31, sql32, sql33, 'commit;'].join('\n\n')

export const VARIAVEIS = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'] as const

export type EstadoInstalacao = {
  variaveisOk: boolean
  conexaoErro: string | null
  sqlRodou: boolean
  schemaExposto: boolean
  temDono: boolean
  linkSqlEditor: string | null
  linkApiSettings: string | null
}

/** ref do projeto a partir da URL (https://REF.supabase.co) */
function refDoProjeto(): string | null {
  const m = process.env.NEXT_PUBLIC_SUPABASE_URL?.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/i)
  return m ? m[1] : null
}

export async function estadoInstalacao(): Promise<EstadoInstalacao> {
  const variaveisOk = VARIAVEIS.every((v) => Boolean(process.env[v]))
  const ref = refDoProjeto()
  const estado: EstadoInstalacao = {
    variaveisOk,
    conexaoErro: null,
    sqlRodou: false,
    schemaExposto: false,
    temDono: false,
    linkSqlEditor: ref ? `https://supabase.com/dashboard/project/${ref}/sql/new` : null,
    linkApiSettings: ref ? `https://supabase.com/dashboard/project/${ref}/settings/api` : null,
  }
  if (!variaveisOk) return estado

  try {
    // 1) O SQL já rodou? (função de marcação no schema public, sempre visível na API)
    const publico = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: marca, error: erroMarca } = await publico.rpc('tarefix_instalado')
    if (erroMarca) {
      const naoExiste = erroMarca.code === 'PGRST202' || erroMarca.code === '42883' || /could not find|does not exist/i.test(erroMarca.message)
      if (!naoExiste) estado.conexaoErro = erroMarca.message
      return estado
    }
    estado.sqlRodou = marca === '1'

    // 2) O schema "tarefix" está exposto na API?
    const db = createTarefixAdmin()
    const { count, error } = await db.from('donos').select('*', { count: 'exact', head: true })
    if (error) {
      const naoExposto = error.code === 'PGRST106' || /schema must be one of/i.test(error.message)
      if (!naoExposto) estado.conexaoErro = error.message
      return estado
    }
    estado.schemaExposto = true
    estado.temDono = (count ?? 0) > 0
  } catch (e) {
    estado.conexaoErro = e instanceof Error ? e.message : String(e)
  }
  return estado
}
