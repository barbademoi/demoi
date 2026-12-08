import Link from 'next/link'
import { exigirDono } from '@/lib/tarefix/dono'
import { Titulo } from '@/components/tarefix/ui'
import { ehAdmin } from '@/lib/tarefix/acessos'
import { appsDaConta } from '@/lib/apps/conta'
import MeusApps from '@/components/apps/MeusApps'
import { IconeUnidades } from '@/components/tarefix/CartaoNovaUnidade'
import { PRECO_UNIDADE, reaisUnidade } from '@/lib/tarefix/unidades'
import { lerConfigExtrafix } from '@/lib/tarefix/extrafixConfig'
import { CAMPANHA_ATIVA as DEPOIMENTO_ATIVO, VAGAS } from '@/lib/depoimentos/regras'

export const metadata = { title: 'Mais' }

const LINKS = [
  { href: '/tarefix/painel/mes', titulo: 'Mês da equipe', texto: 'Percentual de cada um, bônus e fechamento' },
  { href: '/tarefix/painel/historico', titulo: 'Histórico', texto: 'Como foi um dia de cada colaborador' },
  { href: '/tarefix/painel/funcoes', titulo: 'Funções', texto: 'Atendimento, Limpeza, Caixa…' },
  { href: '/tarefix/painel/avisos', titulo: 'Avisos', texto: 'Fechamentos, fotos e extras' },
  { href: '/tarefix/painel/configuracoes', titulo: 'Ajustes', texto: 'Empresa, horário, mensagens, bônus e tema' },
  { href: '/tarefix/painel/como-usar', titulo: 'Como usar', texto: 'Passo a passo com exemplos, dicas e dúvidas' },
]

export default async function Mais() {
  const { userId, empresa, unidades } = await exigirDono()
  const umaSo = unidades.length <= 1
  // EXTRAFIX (plano de vendas): liberado pelo admin; sem liberação aparece com cadeado e abre o aviso "em breve"
  const extrafix = empresa.extrafix === true
  // a aula de como usar só entra no menu quando o link estiver em Acessos (antes: selo "em breve" na tela de Vendas)
  const temAula = extrafix && Boolean((await lerConfigExtrafix()).video)
  const LINKS_COM_EXTRAFIX = [
    { href: '/tarefix/painel/vendas', titulo: extrafix ? 'EXTRAFIX' : '🔒 EXTRAFIX', texto: extrafix ? 'Plano de vendas: vendas de hoje e do mês, metas e lembrete de hora em hora' : 'Plano de vendas da equipe · em breve' },
    ...(extrafix ? [{ href: '/tarefix/painel/vendas/como-usar', titulo: 'Como usar o EXTRAFIX', texto: 'Passo a passo com as telas e por que funciona' }] : []),
    ...(temAula ? [{ href: '/tarefix/painel/vendas/como-montar', titulo: 'Aula de como usar o EXTRAFIX', texto: 'O vídeo do catálogo ao plano de cada barbeiro' }] : []),
    ...LINKS,
  ]
  const apps = await appsDaConta(userId).catch(() => null)
  const links = (await ehAdmin(userId))
    ? [
        { href: '/tarefix/painel/mentoria', titulo: 'Mentoria', texto: 'Missões, prazos e reuniões dos mentorados' },
        ...LINKS_COM_EXTRAFIX,
        { href: '/admin/vendas/acessos', titulo: 'Demôi Fire', texto: 'Acessos dos 3 apps, aprovações de compra e vendas (central do admin)' },
      ]
    : LINKS_COM_EXTRAFIX
  return (
    <>
      <Titulo>Mais</Titulo>
      {/* os três apps com o mesmo login, com o que cada um faz */}
      <div className="tf-cartao mb-5 p-3">
        <MeusApps onde="tarefix" tema="tf" tem={apps} variante="completa" />
      </div>
      {/* Depoimento premiado: 10 depoimentos ganham 1 ano de qualquer app */}
      {DEPOIMENTO_ATIVO && (
        <Link href="/tarefix/painel/depoimento" className="mb-5 flex min-h-[72px] items-center gap-4 rounded-2xl border border-tf-marca/40 bg-tf-marca-clara px-5 py-4 transition hover:brightness-[0.98]">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-tf-marca text-white">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 010-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 000-5C13 2 12 7 12 7z" />
            </svg>
          </span>
          <span className="flex-1">
            <span className="block font-bold">Ganhe 1 ano de qualquer app</span>
            <span className="block text-sm text-tf-suave">Escreva o seu depoimento. Os {VAGAS} melhores ganham 1 ano de BarberMeta, Tarefix ou Extrafix.</span>
          </span>
          <span className="text-xl font-black text-tf-marca-texto" aria-hidden>›</span>
        </Link>
      )}
      {/* Unidades em destaque: quem tem uma barbearia só vê que pode adicionar outra */}
      <Link
        href={umaSo ? '/tarefix/painel/unidades?nova=1' : '/tarefix/painel/unidades'}
        className={`mb-5 flex min-h-[72px] items-center gap-4 rounded-2xl border px-5 py-4 transition ${umaSo ? 'border-tf-marca/40 bg-tf-marca-clara hover:brightness-[0.98]' : 'border-tf-borda bg-tf-card hover:bg-tf-marca-clara/50'}`}
      >
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${umaSo ? 'bg-tf-marca text-white' : 'bg-tf-marca-clara text-tf-marca-texto'}`}>
          <IconeUnidades />
        </span>
        <span className="flex-1">
          <span className="block font-bold">{umaSo ? 'Adicionar outra barbearia' : `Unidades · ${unidades.length} barbearias`}</span>
          <span className="block text-sm text-tf-suave">
            {umaSo
              ? `No mesmo login, cada uma com a sua equipe. ${reaisUnidade(PRECO_UNIDADE.app)}/ano por unidade.`
              : 'Troque entre elas, veja a visão geral e adicione mais'}
          </span>
        </span>
        <span className={`text-xl ${umaSo ? 'font-black text-tf-marca-texto' : 'text-tf-suave'}`} aria-hidden>
          {umaSo ? '+' : '›'}
        </span>
      </Link>
      <ul className="tf-cartao divide-y divide-tf-borda">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="flex min-h-[72px] items-center gap-4 px-5 py-4 hover:bg-tf-marca-clara/50">
              <span className="flex-1">
                <span className="block font-bold">{l.titulo}</span>
                <span className="block text-sm text-tf-suave">{l.texto}</span>
              </span>
              <span className="text-xl text-tf-suave" aria-hidden>›</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
