import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { carregarPainelDono } from '@/lib/bm2/dono'
import { lerDiagnostico, carregarAnoPassado, fatorDoPainel } from '@/lib/bm2/fase3'
import { segundaDaSemana } from '@/lib/bm2/fase3Regras'
import { lerPassos } from '@/lib/bm2/passos'
import { naoLidas } from '@/lib/bm2/gerenteServidor'
import { lerPartesDaBarbearia } from '@/lib/bm2/partesServidor'
import { partesDaCasa } from '@/lib/bm2/partesFaturamento'
import TelaHoje, { type ExtrasHoje } from './TelaHoje'

export default async function HojeV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2')
  const p = await carregarPainelDono(supabase, user.id)
  if (!p) redirect('/dashboard?v1=1')

  // As tabelas da fase 3 só o servidor lê (o layout já conferiu o login do 2.0).
  const admin = createAdminClient()
  const hojeIso = p.calendario.hojeIso
  const [diagnostico, anoPassado, passos, gerente, partes] = await Promise.all([
    lerDiagnostico(admin, p.barbearia.id, segundaDaSemana(hojeIso)).catch(() => null),
    carregarAnoPassado(admin, p.barbearia.id, p.ciclo.mes, p.ciclo.ano, {
      casa: p.casa.valor,
      fonte: p.casa.fonte,
      porBarbeiro: Object.fromEntries(p.equipe.map((b) => [b.id, b.valor])),
    }, fatorDoPainel(p)).catch(() => null),
    lerPassos(admin, p.barbearia.id, {
      temMetaNoMes: p.casa.situacao.temMeta || p.equipe.some((b) => b.situacao.temMeta),
      lancouNoMes: !!p.casa.ultimoLancamento,
    }),
    ultimaDoGerente(admin, p.barbearia.id),
    lerPartesDaBarbearia(admin, p.barbearia.id, { mes: p.ciclo.mes, ano: p.ciclo.ano }).catch(() => null),
  ])
  const x: ExtrasHoje = {
    diagnostico, anoPassado, passos, gerente,
    partes: partes ? { mes: partes.atual.mes, partes: partesDaCasa(partes.atual.dados).partes, extras: partes.atual.dados.extras } : null,
  }
  return <TelaHoje p={p} x={x} />
}

/** A última mensagem do gerente para o dono (resumo, semana, alerta), dos últimos 2 dias. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function ultimaDoGerente(admin: any, barbeariaId: string): Promise<ExtrasHoje['gerente']> {
  try {
    const desde = new Date(Date.now() - 2 * 86_400_000).toISOString()
    const { data } = await admin.from('bm2_mensagens').select('titulo, corpo')
      .eq('barbearia_id', barbeariaId).eq('destino', 'dono').not('tipo', 'in', '(pergunta,resposta)')
      .gte('criada_em', desde).order('criada_em', { ascending: false }).limit(1).maybeSingle()
    if (!data) return null
    return { titulo: data.titulo, corpo: data.corpo, naoLidas: await naoLidas(admin, barbeariaId, 'dono') }
  } catch {
    return null
  }
}
