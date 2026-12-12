import { timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { configPush, segredoCron } from '@/lib/push/config'
import { lerBarbeariaPorId, carregarPainelDaBarbearia } from '@/lib/bm2/dono'
import { cicloAnterior } from '@/lib/bm2/retrospectiva'
import { aparelhosBm2, enviarUmaVez } from '@/lib/bm2/avisosServidor'
import { avisosDoDia } from '@/lib/bm2/avisosDiarios'
import { lerDiagnostico, gerarESalvarDiagnostico } from '@/lib/bm2/fase3'
import { segundaDaSemana } from '@/lib/bm2/fase3Regras'
import { rodarGerente } from '@/lib/bm2/gerenteServidor'
import { hojeSP } from '@/lib/tarefix/datas'

/**
 * BarberMeta 2.0 · avisos agendados (9h05 em Brasília). Gera as mensagens do
 * gerente de cada barbearia do 2.0 (ficam na caixa do app mesmo sem aparelho)
 * e, na segunda, o diagnóstico da semana.
 * Quem chama: o pg_cron (job barbermeta-bm2), com o segredo de push_config no
 * cabeçalho x-barbermeta-cron. Só vai para aparelhos ligados pelo 2.0.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60
export const preferredRegion = 'pdx1'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any

function iguais(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export async function GET(request: Request) {
  const doBanco = request.headers.get('x-barbermeta-cron') ?? ''
  const auth = request.headers.get('authorization') ?? ''
  const segredoEnv = process.env.CRON_SECRET
  let autorizado = !!segredoEnv && auth !== '' && iguais(auth, `Bearer ${segredoEnv}`)
  const admin: Admin = createAdminClient()
  if (!autorizado && doBanco !== '') {
    const segredo = await segredoCron(admin)
    autorizado = !!segredo && iguais(doBanco, segredo)
  }
  if (!autorizado) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const cfg = await configPush(admin)
  if (!cfg) return NextResponse.json({ ok: false, erro: 'push sem configuração' }, { status: 500 })

  const { data: ligadas, error } = await admin.from('bm2_barbearias').select('barbearia_id')
  if (error) return NextResponse.json({ ok: false, erro: 'não deu para ler as barbearias' }, { status: 500 })

  const resumo = { barbearias: 0, enviados: 0, pulados: 0, erros: 0, diagnosticos: 0, mensagens: 0 }
  const inicio = Date.now()
  const ehSegunda = new Date(`${hojeSP()}T12:00:00`).getDay() === 1
  for (const { barbearia_id: id } of (ligadas ?? []) as { barbearia_id: string }[]) {
    try {
      const aparelhos = await aparelhosBm2(admin, id)
      const b = await lerBarbeariaPorId(admin, id)
      if (!b) continue
      resumo.barbearias++
      const p = await carregarPainelDaBarbearia(admin, b)
      const donos = Array.from(aparelhos.keys()).filter((k) => k.startsWith('dono:'))

      // O gerente: grava as mensagens do dia e avisa quem tem aparelho.
      try {
        const g = await rodarGerente(admin, id, { push: true, painel: p, cfg, aparelhos })
        resumo.mensagens += g.novas
        resumo.enviados += g.avisos
      } catch (e) {
        resumo.erros++
        console.error('[bm2] erro no gerente de', id, e)
      }

      // Segunda: diagnóstico da semana (3 fatos + 1 ação). Se o tempo da rotina
      // estiver acabando, usa as regras em vez da IA, para não deixar ninguém sem.
      if (ehSegunda) {
        const semana = segundaDaSemana(p.calendario.hojeIso)
        const ja = await lerDiagnostico(admin, id, semana)
        if (!ja) {
          const d = await gerarESalvarDiagnostico(admin, p, { usuarioId: null, semIa: Date.now() - inicio > 30000 })
          resumo.diagnosticos++
          for (const destino of donos) {
            const ok = await enviarUmaVez({
              admin, cfg, barbeariaId: id, destino, tipo: 'bm2-diagnostico', marco: `bm2-diag:${semana}`,
              aparelhos: aparelhos.get(destino) ?? [],
              mensagem: { titulo: 'Diagnóstico da semana 📋', corpo: d.fatos[0] ?? 'Três fatos e uma ação para a sua semana.', url: '/v2', tag: 'bm2-diagnostico' },
            })
            if (ok) resumo.enviados++
            else resumo.pulados++
          }
        }
      }
      if (aparelhos.size === 0) continue

      // Retrospectiva: só nos 2 primeiros dias do ciclo e se o mês teve número.
      let retro: { mes: number; ano: number; barbeiros: string[] } | null = null
      if (p.calendario.indiceHoje >= 0 && p.calendario.indiceHoje <= 1) {
        const c = cicloAnterior(b.dia_fechamento ?? 1)
        const { data: lanc } = await admin.from('lancamentos').select('barbeiro_id, comissao_acumulada')
          .eq('barbearia_id', id).eq('mes', c.mesRef).eq('ano', c.anoRef)
        const com = ((lanc ?? []) as { barbeiro_id: string; comissao_acumulada: number | null }[])
          .filter((l) => (Number(l.comissao_acumulada) || 0) > 0).map((l) => l.barbeiro_id)
        if (com.length > 0) retro = { mes: c.mesRef, ano: c.anoRef, barbeiros: com }
      }

      for (const a of avisosDoDia(p, retro)) {
        const destinos = a.destino === 'donos' ? donos : [a.destino]
        for (const destino of destinos) {
          const lista = aparelhos.get(destino) ?? []
          if (lista.length === 0) continue
          const ok = await enviarUmaVez({ admin, cfg, barbeariaId: id, destino, tipo: a.tipo, marco: a.marco, aparelhos: lista, mensagem: a.mensagem })
          if (ok) resumo.enviados++
          else resumo.pulados++
        }
      }
    } catch (e) {
      resumo.erros++
      console.error('[bm2] erro nos avisos agendados de', id, e)
    }
  }
  return NextResponse.json({ ok: true, ...resumo })
}
