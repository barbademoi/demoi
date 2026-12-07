import Link from 'next/link'
import { Logo } from '@/components/tarefix/Logo'
import { BotaoRenovarTarefix } from '@/components/tarefix/BotaoRenovarTarefix'
import { JANELA_RENOVACAO_TAREFIX_DIAS, validadeMaisUmAno, type SituacaoTarefix } from '@/lib/tarefix/extrafix'
import { somarDias } from '@/lib/tarefix/datas'
import { dataDaUnidade } from '@/lib/tarefix/unidades'

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** "vence hoje", "vence amanhã", "vence em 12 dias" */
export function quandoVence(dias: number): string {
  if (dias <= 0) return 'vence hoje'
  if (dias === 1) return 'vence amanhã'
  return `vence em ${plural(dias, 'dia', 'dias')}`
}

/**
 * Cartão do Tarefix anual: a validade e, quando já dá (30 dias antes, na
 * tolerância ou pausado), o botão de renovar por R$ 47. O ano novo soma à
 * validade que ainda não venceu.
 */
export function RenovarTarefix({ situacao, hoje, barbearia, extrafix, voltar = true }: { situacao: SituacaoTarefix; hoje: string; barbearia: string; extrafix: boolean; voltar?: boolean }) {
  const s = situacao
  const novaValidade = validadeMaisUmAno('ate' in s ? s.ate : null, hoje)
  const podeRenovar = s.estado === 'renovar' || s.estado === 'tolerancia' || s.estado === 'pausado' || s.estado === 'desligado'

  let selo = ''
  let titulo = ''
  let texto = ''
  let corSelo = 'bg-tf-marca-clara text-tf-marca-texto'
  if (s.estado === 'desligado') {
    selo = 'Só Extrafix'
    titulo = 'Ligue as tarefas da equipe'
    texto = 'Sua conta usa só o Extrafix. Com o Tarefix, cada barbeiro recebe as tarefas do dia no celular e você acompanha tudo daqui.'
  } else if (s.estado === 'sem-vencimento') {
    selo = 'Sem vencimento'
    titulo = 'Seu Tarefix não vence'
    texto = 'Esta conta foi liberada sem data de vencimento. Não precisa renovar.'
  } else if (s.estado === 'em-dia') {
    selo = 'Em dia'
    corSelo = 'bg-emerald-500/15 text-emerald-600'
    titulo = `Seu Tarefix vale até ${dataDaUnidade(s.ate)}`
    texto = `A renovação abre ${JANELA_RENOVACAO_TAREFIX_DIAS} dias antes de vencer, em ${dataDaUnidade(somarDias(s.ate, -JANELA_RENOVACAO_TAREFIX_DIAS))}. Perto da data eu te aviso no celular.`
  } else if (s.estado === 'renovar') {
    selo = 'Renovação aberta'
    corSelo = 'bg-amber-500/15 text-amber-600'
    titulo = `Seu Tarefix ${quandoVence(s.dias)}`
    texto = `Vale até ${dataDaUnidade(s.ate)}. Renove agora sem perder nada: o ano novo soma ao que falta.`
  } else if (s.estado === 'tolerancia') {
    selo = 'Venceu'
    corSelo = 'bg-red-500/15 text-red-600'
    titulo = `Seu Tarefix venceu em ${dataDaUnidade(s.ate)}`
    texto = `Ele ainda funciona até ${dataDaUnidade(s.ultimoDia)}. Renove para a equipe não parar.`
  } else if (s.estado === 'pausado') {
    selo = 'Pausado'
    corSelo = 'bg-red-500/15 text-red-600'
    titulo = 'Seu Tarefix está pausado'
    texto = `Venceu em ${dataDaUnidade(s.ate)}. As tarefas da equipe pararam${extrafix ? ' (o Extrafix segue normal)' : ''}. Funções, tarefas e histórico estão guardados: renovou, volta tudo na hora.`
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <section className="tf-cartao space-y-4 p-6">
        <div className="flex items-center justify-between gap-3">
          <Logo className="text-2xl" />
          <span className={`rounded-full px-3 py-1 text-xs font-extrabold uppercase tracking-wide ${corSelo}`}>{selo}</span>
        </div>
        <div>
          <h1 className="text-2xl font-extrabold leading-tight text-tf-texto">{titulo}</h1>
          <p className="mt-2 text-sm leading-relaxed text-tf-suave">{texto}</p>
          {barbearia && <p className="mt-2 text-xs font-semibold text-tf-suave">Conta: {barbearia}</p>}
        </div>
        {podeRenovar && (
          <>
            <ul className="space-y-1.5 rounded-2xl bg-tf-fundo p-4 text-sm text-tf-texto">
              <li>✅ Tarefas do dia no celular de cada barbeiro</li>
              <li>✅ Placar da equipe, Meu dia e histórico</li>
              <li>✅ Lembretes no celular, sem planilha</li>
            </ul>
            <BotaoRenovarTarefix ligar={s.estado === 'desligado'} />
            <p className="text-center text-xs text-tf-suave">
              R$ 47 por ano, sem mensalidade. Pagou, vale até <b>{dataDaUnidade(novaValidade)}</b>.
            </p>
          </>
        )}
      </section>
      {voltar && (
        <Link href="/tarefix/painel" className="tf-botao2 w-full">
          Voltar para o início
        </Link>
      )}
    </div>
  )
}

/**
 * Faixa no topo do painel: perto de vencer (15 dias), vencido na tolerância
 * ou pausado com o Extrafix ainda ativo. Leva à renovação.
 */
export function AvisoRenovarTarefix({ situacao }: { situacao: SituacaoTarefix }) {
  const s = situacao
  if (s.estado !== 'renovar' && s.estado !== 'tolerancia' && s.estado !== 'pausado') return null
  if (s.estado === 'renovar' && s.dias > 15) return null
  const forte = s.estado !== 'renovar'
  const texto =
    s.estado === 'renovar'
      ? `Seu Tarefix ${quandoVence(s.dias)} (${dataDaUnidade(s.ate)}).`
      : s.estado === 'tolerancia'
        ? `Seu Tarefix venceu. Funciona até ${dataDaUnidade(s.ultimoDia)}.`
        : 'Tarefix pausado: as tarefas da equipe pararam.'
  return (
    <Link
      href="/tarefix/painel/renovar"
      className={`flex min-h-[48px] items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-sm font-semibold transition active:scale-[0.99] ${
        forte ? 'bg-red-600 text-white hover:bg-red-700' : 'border border-amber-500/40 bg-amber-500/10 text-tf-texto hover:bg-amber-500/20'
      }`}
    >
      <span>{texto}</span>
      <span className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-extrabold ${forte ? 'bg-white text-red-700' : 'bg-tf-marca text-white'}`}>Renovar · R$ 47</span>
    </Link>
  )
}
