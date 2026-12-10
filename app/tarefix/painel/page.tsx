import Link from 'next/link'
import { exigirTarefix } from '@/lib/tarefix/produtos'
import { redirect } from 'next/navigation'
import { ehUnidade, exigirDono } from '@/lib/tarefix/dono'
import { dataPorExtenso, hojeSP, horarioCurto, somarDias } from '@/lib/tarefix/datas'
import { carregarPainelHoje, DIAS_PAINEL_PARA_TRAS } from '@/lib/tarefix/painelHoje'
import { Titulo } from '@/components/tarefix/ui'
import { PainelHojeCliente } from './PainelHojeCliente'
import { carregarVendasDia, temPlanoVendas } from '@/lib/tarefix/vendasPainel'
import { extrafixLiberado } from '@/lib/tarefix/extrafix'
import { lerConfigExtrafix } from '@/lib/tarefix/extrafixConfig'
import { BoasVindasExtrafix } from '@/components/extrafix/BoasVindasExtrafix'
import OfertaAppsCard from '@/components/apps/OfertaAppsCard'
import { appsDaConta } from '@/lib/apps/conta'
import { rotaPainel } from '@/lib/tarefix/rotaPainel'

export const metadata = { title: 'Hoje' }

export default async function PainelHoje({ searchParams }: { searchParams: { c?: string; d?: string } }) {
  const sessao = await exigirDono()
  const { db, dono, empresa, userId } = sessao
  exigirTarefix(empresa)
  const [funcoes, colaboradores, modelos] = await Promise.all([
    db.from('funcoes').select('*', { count: 'exact', head: true }),
    db.from('colaboradores').select('*', { count: 'exact', head: true }).eq('ativo', true).eq('eh_dono', false),
    db.from('tarefas_modelo').select('*', { count: 'exact', head: true }).eq('ativo', true),
  ])
  const passos = [
    { feito: (funcoes.count ?? 0) > 0, titulo: 'Cadastre as funções', texto: 'Ex.: Atendimento, Limpeza, Caixa.', href: '/tarefix/painel/funcoes' },
    { feito: (colaboradores.count ?? 0) > 0, titulo: 'Cadastre a equipe', texto: 'Nome, foto, função e PIN de cada um.', href: '/tarefix/painel/colaboradores' },
    { feito: (modelos.count ?? 0) > 0, titulo: 'Monte as tarefas', texto: 'O que cada um faz em cada dia da semana.', href: '/tarefix/painel/tarefas' },
  ]
  // Sem equipe: o Tarefix é de uso pessoal → abre direto no Meu dia (sem ?d= de dia anterior)
  // (numa unidade não: o Meu dia fica na principal, e a unidade nova mostra os passos)
  if ((colaboradores.count ?? 0) === 0 && !searchParams.d && !ehUnidade(sessao)) redirect(rotaPainel('/tarefix/painel/meu-dia'))
  const configurado = passos.every((p) => p.feito)
  const primeiroNome = dono.nome.split(' ')[0]

  const painel = (colaboradores.count ?? 0) > 0 ? await carregarPainelHoje(empresa, searchParams.d) : null
  const hoje = hojeSP()
  const dia = painel?.hoje ?? hoje
  const ehHoje = dia === hoje
  const anterior = somarDias(dia, -1)
  const podeVoltar = anterior >= somarDias(hoje, -DIAS_PAINEL_PARA_TRAS)
  const seta = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-2xl font-bold hover:bg-tf-marca-clara'
  // atalho para o módulo Plano de vendas (separado das tarefas)
  // comprou o Extrafix junto com o Tarefix: aviso de boas-vindas até a segunda da implantação
  const boasVindas =
    extrafixLiberado(empresa) && empresa.extrafix_ate ? <BoasVindasExtrafix video={Boolean((await lerConfigExtrafix()).video)} /> : null
  const vendas = painel && extrafixLiberado(empresa) && (await temPlanoVendas(empresa.id)) ? await carregarVendasDia(empresa.id, dia) : null

  return (
    <>
      <Titulo>{ehHoje ? `Olá, ${primeiroNome}` : 'Dia anterior'}</Titulo>
      <div className="-mt-3 mb-6 flex flex-wrap items-center gap-x-1 gap-y-2 text-tf-suave">
        {painel && podeVoltar ? (
          <Link href={`/tarefix/painel?d=${anterior}`} className={`-ml-2 ${seta}`} aria-label="Ver o dia anterior">‹</Link>
        ) : null}
        <span className="first-letter:uppercase">
          {dataPorExtenso(dia)}
          {ehHoje && ` · ${painel?.fechado ? 'dia fechado às' : 'fecha às'} ${horarioCurto(empresa.horario_fechamento)}`}
        </span>
        {painel && !ehHoje && (
          <>
            <Link href={somarDias(dia, 1) >= hoje ? '/tarefix/painel' : `/tarefix/painel?d=${somarDias(dia, 1)}`} className={seta} aria-label="Ver o dia seguinte">›</Link>
            <Link href="/tarefix/painel" className="ml-auto rounded-full bg-tf-marca px-3 py-1 text-sm font-bold text-white">Voltar para hoje</Link>
          </>
        )}
      </div>

      {ehHoje && boasVindas}
      {!configurado && (
        <Link href="/tarefix/painel/como-usar" className="tf-cartao mb-3 flex items-center gap-4 !border-tf-marca p-4 hover:bg-tf-marca-clara/50">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-tf-marca text-lg font-black text-white">?</span>
          <span className="flex-1">
            <span className="block font-extrabold">Primeira vez? Veja o “Como usar”</span>
            <span className="block text-sm text-tf-suave">Passo a passo com exemplos reais, do cadastro ao bônus.</span>
          </span>
          <span className="text-xl text-tf-suave" aria-hidden>›</span>
        </Link>
      )}
      {!configurado && (
        <section className="tf-cartao mb-6 divide-y divide-tf-borda">
          {passos.map((p, i) => (
            <Link key={p.href} href={p.href} className="flex min-h-[72px] items-center gap-4 px-5 py-4 hover:bg-tf-marca-clara/50">
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${
                  p.feito ? 'bg-tf-marca text-white' : 'bg-tf-marca-clara text-tf-marca-texto'
                }`}
              >
                {p.feito ? '✓' : i + 1}
              </span>
              <span className="flex-1">
                <span className="block font-bold">{p.titulo}</span>
                <span className="block text-sm text-tf-suave">{p.texto}</span>
              </span>
              <span className="text-xl text-tf-suave" aria-hidden>›</span>
            </Link>
          ))}
        </section>
      )}

      {vendas && vendas.barbeiros.length > 0 && (
        <Link
          href={ehHoje ? '/tarefix/painel/vendas' : `/tarefix/painel/vendas?d=${dia}`}
          className="mb-5 flex items-center gap-4 rounded-2xl p-4 text-white"
          style={{ background: 'radial-gradient(circle at 20% 30%, #12451a 0%, #0a2410 60%, #06120a 100%)' }}
        >
          <span className="text-2xl" aria-hidden>💈</span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-black uppercase tracking-[0.18em] text-[#b9ffb0]">EXTRAFIX · Plano de vendas</span>
            <span className="block font-extrabold">
              {vendas.total.vendas} venda{vendas.total.vendas === 1 ? '' : 's'} {ehHoje ? 'hoje' : 'no dia'} ·{' '}
              <span style={{ color: '#39FF14' }}>{vendas.total.cheio.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
            </span>
          </span>
          <span className="text-xl text-white/70" aria-hidden>›</span>
        </Link>
      )}
      {painel && <PainelHojeCliente painel={painel} destaque={searchParams.c ?? null} />}
      {ehHoje && <OfertaAppsCard onde="tarefix" tema="tf" tem={await appsDaConta(userId).catch(() => null)} className="mt-6" />}
    </>
  )
}
