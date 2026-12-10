import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { lerExcecoesCalendario } from '@/lib/operacao/excecoes'
import { SITE } from '@/lib/tarefix/extrafixEntrega'
import { createAdminClient } from '@/lib/supabase/admin'
import { metalDaBarbearia } from '@/lib/bm2/metal'
import TelaAjustes, { type AbaAjustes, type BarbeariaAjustes, type ProfissionalAjustes } from './TelaAjustes'

export const metadata = { title: 'Configurações · BarberMeta 2.0' }

const ABAS: AbaAjustes[] = ['barbearia', 'operacao', 'equipe', 'conta']

export default async function AjustesV2({ searchParams }: { searchParams: { aba?: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/ajustes')

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any
  const { data: usuario } = await db.from('usuarios').select('barbearia_id').eq('id', user.id).maybeSingle()
  if (!usuario?.barbearia_id) redirect('/dashboard?v1=1')

  const [{ data: b }, excecoes, { data: equipeRaw }, metal] = await Promise.all([
    db
      .from('barbearias')
      .select('nome, cidade, logo_url, cor_principal, dias_trabalhados, horario_abertura, horario_fechamento, modalidade, tem_assinatura, visibilidade_ranking, dia_fechamento, mostrar_ticket_medio, mostrar_faturamento_geral, dias_trabalho_padrao, evolucao_faturamento_minimo')
      .eq('id', usuario.barbearia_id)
      .single(),
    lerExcecoesCalendario(supabase, usuario.barbearia_id),
    db.from('barbeiros').select('id, nome, foto_url, tipo, ativo, link_codigo, dias_trabalho_mes').eq('barbearia_id', usuario.barbearia_id).order('nome'),
    metalDaBarbearia(createAdminClient(), usuario.barbearia_id),
  ])

  const barbearia: BarbeariaAjustes = {
    nome: b?.nome ?? '',
    cidade: b?.cidade ?? '',
    logoUrl: b?.logo_url ?? null,
    cor: b?.cor_principal ?? '#C78F10',
    metal,
    diasTrabalhados: b?.dias_trabalhados ?? null,
    fechados: excecoes.fechadosManuais,
    abertos: excecoes.abertosManuais,
    abertura: (b?.horario_abertura ?? '09:00').slice(0, 5),
    fechamento: (b?.horario_fechamento ?? '20:00').slice(0, 5),
    modalidade: b?.modalidade === 'sozinho' ? 'sozinho' : 'equipe',
    temAssinatura: !!b?.tem_assinatura,
    visibilidade: (['completo', 'posicoes', 'proprio'].includes(b?.visibilidade_ranking) ? b.visibilidade_ranking : 'completo'),
    diaFechamento: Number(b?.dia_fechamento) || 1,
    mostrarTicket: !!b?.mostrar_ticket_medio,
    mostrarFaturamento: b?.mostrar_faturamento_geral ?? true,
    diasPadrao: b?.dias_trabalho_padrao != null ? String(b.dias_trabalho_padrao) : '',
    evolucaoMinimo: b?.evolucao_faturamento_minimo != null ? String(b.evolucao_faturamento_minimo) : '500',
  }
  const equipe: ProfissionalAjustes[] = ((equipeRaw ?? []) as {
    id: string; nome: string; foto_url: string | null; tipo: string | null; ativo: boolean; link_codigo: string | null; dias_trabalho_mes: number | null
  }[]).map((x) => ({
    id: x.id,
    nome: x.nome,
    foto: x.foto_url,
    recepcao: x.tipo === 'recepcionista',
    ativo: x.ativo !== false,
    link: x.link_codigo ? `${SITE}/b2/${x.link_codigo}` : null,
    dias: x.dias_trabalho_mes != null ? String(x.dias_trabalho_mes) : '',
  }))

  const aba = ABAS.includes(searchParams.aba as AbaAjustes) ? (searchParams.aba as AbaAjustes) : 'barbearia'
  return <TelaAjustes abaInicial={aba} barbearia={barbearia} equipe={equipe} email={user.email ?? ''} />
}
