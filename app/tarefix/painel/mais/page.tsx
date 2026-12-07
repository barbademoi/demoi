import Link from 'next/link'
import { exigirDono } from '@/lib/tarefix/dono'
import { Titulo } from '@/components/tarefix/ui'
import { ehAdmin } from '@/lib/tarefix/acessos'
import { appsDaConta } from '@/lib/apps/conta'
import MeusApps from '@/components/apps/MeusApps'

export const metadata = { title: 'Mais' }

const LINKS = [
  { href: '/tarefix/painel/mes', titulo: 'Mês da equipe', texto: 'Percentual de cada um, bônus e fechamento' },
  { href: '/tarefix/painel/historico', titulo: 'Histórico', texto: 'Como foi um dia de cada colaborador' },
  { href: '/tarefix/painel/funcoes', titulo: 'Funções', texto: 'Atendimento, Limpeza, Caixa…' },
  { href: '/tarefix/painel/avisos', titulo: 'Avisos', texto: 'Fechamentos, fotos e extras' },
  { href: '/tarefix/painel/unidades', titulo: 'Unidades', texto: 'Mais de uma barbearia: cada uma separada, com visão geral' },
  { href: '/tarefix/painel/configuracoes', titulo: 'Ajustes', texto: 'Empresa, horário, mensagens, bônus e tema' },
  { href: '/tarefix/painel/como-usar', titulo: 'Como usar', texto: 'Passo a passo com exemplos, dicas e dúvidas' },
]

export default async function Mais() {
  const { userId, empresa } = await exigirDono()
  // EXTRAFIX (plano de vendas): liberado pelo admin; sem liberação aparece com cadeado e abre o aviso "em breve"
  const extrafix = empresa.extrafix === true
  const LINKS_COM_EXTRAFIX = [
    { href: '/tarefix/painel/vendas', titulo: extrafix ? 'EXTRAFIX' : '🔒 EXTRAFIX', texto: extrafix ? 'Plano de vendas: vendas de hoje e do mês, metas e lembrete de hora em hora' : 'Plano de vendas da equipe · em breve' },
    ...(extrafix ? [{ href: '/tarefix/painel/vendas/como-usar', titulo: 'Como usar o EXTRAFIX', texto: 'Passo a passo com as telas e por que funciona' }] : []),
    ...LINKS,
  ]
  const apps = await appsDaConta(userId).catch(() => null)
  const links = (await ehAdmin(userId))
    ? [
        { href: '/tarefix/painel/mentoria', titulo: 'Mentoria', texto: 'Missões, prazos e reuniões dos mentorados' },
        ...LINKS_COM_EXTRAFIX,
        { href: '/tarefix/painel/acessos', titulo: 'Acessos', texto: 'Conceder e suspender acessos ao Tarefix' },
      ]
    : LINKS_COM_EXTRAFIX
  return (
    <>
      <Titulo>Mais</Titulo>
      {/* os três apps com o mesmo login, com o que cada um faz */}
      <div className="tf-cartao mb-5 p-3">
        <MeusApps onde="tarefix" tema="tf" tem={apps} variante="completa" />
      </div>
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
