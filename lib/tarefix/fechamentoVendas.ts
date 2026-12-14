import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { agoraSP, anoMesDe, dataCurta, diaDaSemana, fimDoMes, mesPorExtenso, somarDias } from '@/lib/tarefix/datas'
import { extrafixLiberado, ICONE_EXTRAFIX } from '@/lib/tarefix/extrafix'
import { alvosDoDono, donosDaEmpresa, enviar, inscricoesDoColaborador, marcarEnviado, tiposLigados } from '@/lib/tarefix/push'
import { mensagemDaUnidade } from '@/lib/tarefix/unidades'
import { carregarVendasDia, carregarVendasMes } from '@/lib/tarefix/vendasPainel'
import type { Turbo2 } from '@/lib/bm2/turboAvisos'

/**
 * EXTRAFIX · fechamento do dia, todo dia às 20h:
 * - dono: extras de hoje e valor total; acumulado do mês; previsão do mês;
 * - cada barbeiro: os números dele, no bolso (comissão): hoje, mês e previsão.
 */
type Db = ReturnType<typeof createTarefixAdmin>

export const HORA_FECHAMENTO_VENDAS = 20 * 60 // 20:00 (SP)
const SEG_A_SAB = [1, 2, 3, 4, 5, 6]

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const reaisRedondo = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const num = (v: number) => (Math.round(v * 100) / 100).toFixed(2)
const img = (q: 'dono' | 'colab', valor: number, legenda: string) => `/tarefix/api/push/valor?q=${q}&v=${num(valor)}&s=${encodeURIComponent(legenda)}&d=3`
const extras = (n: number) => `${n} extra${n === 1 ? '' : 's'}`

export type TotalVendas = { vendas: number; cheio: number }

/** Dias de trabalho do mês (pelos dias da semana) até `ate` (inclusive) e no mês todo. */
export function diasDeTrabalho(hoje: string, dias: number[] = SEG_A_SAB): { ateHoje: number; noMes: number } {
  const semana = dias.length ? dias : SEG_A_SAB
  const inicio = `${anoMesDe(hoje)}-01`
  const fim = fimDoMes(anoMesDe(hoje))
  let ateHoje = 0
  let noMes = 0
  for (let d = inicio; d <= fim; d = somarDias(d, 1)) {
    if (!semana.includes(diaDaSemana(d))) continue
    noMes++
    if (d <= hoje) ateHoje++
  }
  return { ateHoje, noMes }
}

/** "Se continuar nesse ritmo": acumulado ÷ dias trabalhados até hoje × dias de trabalho do mês. */
export function previsaoDoMes(acumulado: number, hoje: string, dias?: number[]): number {
  const { ateHoje, noMes } = diasDeTrabalho(hoje, dias)
  if (acumulado <= 0 || ateHoje <= 0) return 0
  return Math.round((acumulado / ateHoje) * noMes * 100) / 100
}

const nomeDoMes = (dia: string) => mesPorExtenso(anoMesDe(dia)).split(' ')[0].toLowerCase()

/** Os três avisos do dono (regra pura). Valores cheios (o que entrou na barbearia). */
export function avisosDoFechamento(dia: string, hoje: TotalVendas, mes: TotalVendas, previsao: number = 0) {
  const m = nomeDoMes(dia)
  return {
    dia: {
      titulo: `📊 Fechamento de hoje · ${dataCurta(dia)}`,
      corpo: hoje.vendas > 0 ? `${extras(hoje.vendas)} vendido${hoje.vendas === 1 ? '' : 's'} · ${reais(hoje.cheio)}` : 'Nenhum extra vendido hoje.',
      imagem: hoje.cheio > 0 ? img('dono', hoje.cheio, 'Fechamento de hoje') : undefined,
    },
    mes: {
      titulo: `📈 Acumulado de ${m}`,
      corpo: mes.vendas > 0 ? `${reais(mes.cheio)} em ${extras(mes.vendas)}` : `Nenhum extra vendido em ${m} ainda.`,
      imagem: mes.cheio > 0 ? img('dono', mes.cheio, `Acumulado de ${m}`) : undefined,
    },
    previsao:
      previsao > 0
        ? { titulo: `🚀 Previsão de ${m}`, corpo: `Se continuar nesse ritmo, a barbearia fecha ${m} com ${reaisRedondo(previsao)} em extras.`, imagem: img('dono', previsao, `Previsão de ${m}`) }
        : null,
  }
}

/** Os avisos de cada barbeiro (regra pura). Valores no bolso dele (comissão). */
export function avisosDoFechamentoBarbeiro(dia: string, hoje: { vendas: number; comissao: number }, mes: { vendas: number; comissao: number }, previsao: number, folga = false) {
  const m = nomeDoMes(dia)
  return {
    dia: folga
      ? null
      : {
          titulo: `📊 Seu fechamento de hoje · ${dataCurta(dia)}`,
          corpo: hoje.vendas > 0 ? `${extras(hoje.vendas)} vendido${hoje.vendas === 1 ? '' : 's'} · ${reais(hoje.comissao)} no seu bolso` : 'Nenhum extra hoje. Amanhã tem mais! 💪',
          imagem: hoje.comissao > 0 ? img('colab', hoje.comissao, 'Seu dia') : undefined,
        },
    mes: {
      titulo: `📈 Seu acumulado de ${m}`,
      corpo: mes.vendas > 0 ? `${reais(mes.comissao)} no bolso em ${extras(mes.vendas)}` : `Nenhum extra em ${m} ainda. Bora começar! 💪`,
      imagem: mes.comissao > 0 ? img('colab', mes.comissao, `Seu acumulado de ${m}`) : undefined,
    },
    previsao:
      previsao > 0
        ? { titulo: `🚀 Sua previsão de ${m}`, corpo: `Se continuar nesse ritmo, você fecha ${m} com ${reaisRedondo(previsao)} no bolso.`, imagem: img('colab', previsao, `Previsão de ${m}`) }
        : null,
  }
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))
type Aviso = { titulo: string; corpo: string; imagem?: string } | null

/** Manda os avisos em sequência (chegam na ordem). */
type Msg = Parameters<typeof enviar>[1]

async function mandarEmOrdem(alvos: Parameters<typeof enviar>[0], avisos: Aviso[], url: string, tag: string, db: Db, ajustar: (m: Msg) => Msg = (m) => m): Promise<number> {
  let n = 0
  const lista = avisos.filter((a): a is NonNullable<Aviso> => Boolean(a))
  for (let i = 0; i < lista.length; i++) {
    if (i > 0) await esperar(900)
    n = Math.max(n, await enviar(alvos, ajustar({ ...lista[i], icone: ICONE_EXTRAFIX, url, tag: `${tag}-${i}` }), db))
  }
  return n
}

/**
 * Fechamento do dia para o dono (app Extrafix dele; se mudo, todos os aparelhos)
 * e para cada barbeiro do plano (no celular dele). Uma vez por dia, a menos que `forcar`.
 */
export async function enviarFechamentoVendas(
  empresa: { id: string; push_tipos?: unknown; extrafix?: boolean | null; extrafix_ate?: string | null },
  opcoes: { forcar?: boolean; ref?: Date; barbeiros?: boolean; /** Turbo do 2.0 (já carregado pelo tick); sem isso, busca aqui */ turbo2?: Turbo2 | null } = {},
  db: Db = createTarefixAdmin()
): Promise<{ enviado: boolean; motivo?: string; aparelhos?: number; barbeiros?: number }> {
  if (!extrafixLiberado(empresa)) return { enviado: false, motivo: 'extrafix bloqueado' }
  if (!tiposLigados(empresa.push_tipos).extra && !opcoes.forcar) return { enviado: false, motivo: 'avisos de venda desligados' }
  const { count } = await db.from('plano_vendas_itens').select('*', { count: 'exact', head: true }).eq('empresa_id', empresa.id)
  if (!count) return { enviado: false, motivo: 'sem plano de vendas' }
  const hoje = agoraSP(opcoes.ref).data
  if (!opcoes.forcar && !(await marcarEnviado(`xf-fechamento:${empresa.id}:${hoje}`, empresa.id, db))) return { enviado: false, motivo: 'já enviado hoje' }

  const [dia, mes, { data: cfgs }, { data: colabs }] = await Promise.all([
    carregarVendasDia(empresa.id, hoje),
    carregarVendasMes(empresa.id, anoMesDe(hoje), hoje),
    db.from('plano_vendas_config').select('colaborador_id, dias_semana').eq('empresa_id', empresa.id),
    db.from('colaboradores').select('id, token_acesso').eq('empresa_id', empresa.id),
  ])
  const linkDe = new Map((colabs ?? []).map((c) => [c.id as string, `/tarefix/c/${c.token_acesso}`]))
  const diasDe = new Map((cfgs ?? []).map((c) => [c.colaborador_id as string, (c.dias_semana as number[] | null) ?? SEG_A_SAB]))
  const diasDaBarbearia = Array.from(new Set(Array.from(diasDe.values()).flat())).sort()

  // dono
  const a = avisosDoFechamento(hoje, dia.total, mes.total, previsaoDoMes(mes.total.cheio, hoje, diasDaBarbearia.length ? diasDaBarbearia : undefined))
  await db.from('avisos').insert({
    empresa_id: empresa.id,
    tipo: 'geral',
    texto: [`${a.dia.titulo}: ${a.dia.corpo}`, `${a.mes.titulo}: ${a.mes.corpo}`, a.previsao ? a.previsao.corpo : ''].filter(Boolean).join(' · '),
    link: '/tarefix/painel/vendas',
    chave: `xf-fechamento:${hoje}:${Date.now()}`,
  })
  // BarberMeta 2.0 com o Turbo ligado: dono e barbeiros recebem pelo 2.0 (sem o aviso do 2.0, pelo app de vendas)
  const b2 = await import('@/lib/bm2/turboAvisos')
  const t2 = opcoes.turbo2 !== undefined ? opcoes.turbo2 : await b2.turbo2DaEmpresa(empresa.id)
  const vez = opcoes.forcar ? `-${Date.now()}` : ''
  const pelo2 = async (enviar2: (m: { titulo: string; corpo: string; tag: string }, marco: string) => Promise<boolean>, avisos: Aviso[], tag: string) => {
    let ok = false
    const lista = avisos.filter((x): x is NonNullable<Aviso> => Boolean(x))
    for (let i = 0; i < lista.length; i++) {
      if (i > 0) await esperar(900)
      ok = (await enviar2({ titulo: lista[i].titulo, corpo: lista[i].corpo, tag: `${tag}-${i}` }, `fech-${hoje}-${i}${vez}`)) || ok
    }
    return ok
  }

  // dono com várias barbearias: o aviso diz a unidade e abre nela
  const envioDono = (async () => {
    if (b2.donoComAviso2(t2) && (await pelo2((m, marco) => b2.mandarAoDono2(t2, 'bm2-fechamento', marco, m), [a.dia, a.mes, a.previsao], `xf-fechamento-${hoje}`))) return 1
    const { inscricoes: doDono, unidade } = await donosDaEmpresa(empresa.id, db)
    const alvosDono = alvosDoDono(doDono, 'extrafix')
    return alvosDono.length ? mandarEmOrdem(alvosDono, [a.dia, a.mes, a.previsao], '/tarefix/painel/vendas', `xf-fechamento-${hoje}`, db, (m) => mensagemDaUnidade(m, empresa.id, unidade)) : 0
  })()

  // barbeiros (cada um com os números dele), em paralelo
  const envioBarbeiros =
    opcoes.barbeiros === false
      ? Promise.resolve([] as number[])
      : Promise.all(
          dia.barbeiros.map(async (b) => {
            const doMes = mes.barbeiros.find((x) => x.id === b.id)
            const comissaoMes = doMes?.comissao ?? 0
            const av = avisosDoFechamentoBarbeiro(hoje, { vendas: b.vendas, comissao: b.comissao }, { vendas: doMes?.vendas ?? 0, comissao: comissaoMes }, previsaoDoMes(comissaoMes, hoje, diasDe.get(b.id)), b.folga && b.vendas === 0)
            if (b2.colabsComAviso2(t2).includes(b.id) && (await pelo2((m, marco) => b2.mandarAoBarbeiro2(t2, b.id, 'bm2-fechamento', marco, m), [av.dia, av.mes, av.previsao], `xf-fechamento-${hoje}-${b.id}`))) return 1
            const alvos = await inscricoesDoColaborador(b.id, db)
            if (!alvos.length) return 0
            return mandarEmOrdem(alvos, [av.dia, av.mes, av.previsao], linkDe.get(b.id) ?? '/tarefix', `xf-fechamento-${hoje}-${b.id}`, db)
          })
        )
  const [n, porBarbeiro] = await Promise.all([envioDono, envioBarbeiros])
  return { enviado: n > 0 || porBarbeiro.some((x) => x > 0), aparelhos: n, barbeiros: porBarbeiro.filter((x) => x > 0).length }
}
