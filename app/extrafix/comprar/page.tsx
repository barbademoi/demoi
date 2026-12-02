import type { Metadata } from 'next'
import Link from 'next/link'
import QRCode from 'qrcode'
import { LogoExtrafix, IconeExtrafix } from '@/components/extrafix/Logo'
import { MeuCelularHoje, PassosExtrafix, VideoCelular } from '@/components/extrafix/ComoFunciona'
import { agoraDoLancamento } from '@/lib/tarefix/extrafixAgora'
import { faseDoLancamento, LINK_GRUPO, precoDaFase, type Fase } from '@/lib/tarefix/extrafixLancamento'
import { lerConfigExtrafix } from '@/lib/tarefix/extrafixConfig'
import { pixCopiaECola } from '@/lib/tarefixModulo/pixCopiaECola'
import { FormCompra } from './FormCompra'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Comprar',
  description: 'Um plano de vendas que o dono monta junto com cada barbeiro, e que o barbeiro executa todo dia no celular.',
  openGraph: {
    title: 'Extrafix · plano de vendas de extras pra barbearia',
    description: 'O barbeiro lembra, oferece com a frase pronta, marca a venda e vê o dinheiro subir.',
    images: ['/extra/extrafix-celular.jpg'],
  },
}

const titulo = 'font-[family-name:var(--xf-titulo)] font-extrabold tracking-[-0.03em]'
const botao = 'flex min-h-[56px] items-center justify-center rounded-2xl bg-[#39FF14] px-7 text-[17px] font-extrabold text-[#0B0B0C]'

const VEM = [
  'Plano de cada barbeiro, com a meta do mês e quanto ele ganha',
  'Lembrete de hora em hora no celular do barbeiro, com a frase pronta',
  '"Venda aprovada!" no seu celular a cada extra vendido, com o valor',
  'Catálogo com os seus serviços e produtos, preço e comissão (R$ ou %)',
  'Painel do dia e do mês, com quem vendeu o quê',
  'Sem baixar app de loja: cada barbeiro entra pelo link dele',
]

const PERGUNTAS = [
  ['Precisa instalar algum app?', 'Não. Funciona no navegador do celular. Coloca o ícone na tela inicial e ele recebe as notificações como um app.'],
  ['Quantos barbeiros posso cadastrar?', 'A equipe toda. O preço é por barbearia, não por barbeiro.'],
  ['Como recebo o acesso?', 'Depois que eu confiro o Pix, você recebe no WhatsApp o link, o seu e-mail de login e uma senha provisória.'],
  ['O que acontece depois de 1 ano?', 'Você renova pelo Pix, se quiser continuar. Os planos e as vendas ficam guardados.'],
  ['Já uso o Tarefix. Consigo ter os dois?', 'Sim, no mesmo login. O Extrafix aparece como um módulo a mais no seu painel. Use o mesmo e-mail do Tarefix.'],
]

function CaixaPreco({ fase }: { fase: Fase }) {
  if (fase === 'antes') {
    return (
      <div className="rounded-3xl border border-[#26262a] bg-[#111113] p-7 text-center">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#9a9aa2]">Lançamento</p>
        <p className={`${titulo} mt-3 text-[clamp(30px,6vw,44px)] leading-tight`}>
          Abre domingo, 06/12, <span className="text-[#39FF14]">às 10h</span>
        </p>
        <p className="mt-3 text-[#c4c4cc]">Primeiro no grupo. Entra pra não perder o preço de lançamento.</p>
        <a href={LINK_GRUPO} target="_blank" rel="noopener noreferrer" className={`${botao} mt-6 w-full`}>
          Entrar no grupo da abertura
        </a>
      </div>
    )
  }
  const aberto = fase === 'aberto'
  return (
    <div className="rounded-3xl border border-[#26262a] bg-[#111113] p-7 text-center">
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#9a9aa2]">{aberto ? 'Preço de lançamento' : 'Extrafix'}</p>
      <p className={`${titulo} mt-3 text-[64px] leading-none text-[#39FF14]`} style={{ textShadow: '0 0 24px rgba(57,255,20,0.45)' }}>
        {aberto ? 'R$ 97' : 'R$ 147'}
      </p>
      <p className="mt-3 text-lg font-semibold">{aberto ? 'acesso de 1 ano · implantação ao vivo comigo' : 'acesso de 1 ano'}</p>
      {aberto ? (
        <p className="mt-3 rounded-xl bg-[#39FF14]/10 px-4 py-2.5 text-sm font-semibold text-[#39FF14]">Esse preço vale até segunda, 07/12, às 23h59</p>
      ) : (
        <p className="mt-3 text-sm text-[#9a9aa2]">Com a gravação da implantação, pra montar o plano no seu ritmo.</p>
      )}
    </div>
  )
}

export default async function ComprarExtrafix({ searchParams }: { searchParams: { agora?: string } }) {
  const { agora, simulado } = await agoraDoLancamento(searchParams.agora)
  const fase = faseDoLancamento(agora)
  const valor = precoDaFase(fase)
  const config = await lerConfigExtrafix()
  let copiaECola: string | null = null
  let qr: string | null = null
  if (valor && config.pix.chave) {
    copiaECola = pixCopiaECola({ chave: config.pix.chave, nome: config.pix.nome || 'EXTRAFIX', cidade: config.pix.cidade, valorCentavos: valor, txid: 'EXTRAFIX' })
    qr = await QRCode.toDataURL(copiaECola, { margin: 1, width: 420, errorCorrectionLevel: 'M' })
  }
  const precoCurto = fase === 'aberto' ? 'R$ 97' : 'R$ 147'

  return (
    <main className="overflow-x-clip pb-28">
      {simulado && <p className="bg-[#39FF14] px-4 py-1.5 text-center text-xs font-bold text-[#0B0B0C]">Teste: simulando {simulado} · fase {fase}</p>}

      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
        <LogoExtrafix tamanho={28} />
        <Link href="/extrafix/entrar" className="rounded-full border border-[#26262a] px-4 py-2 text-sm font-semibold text-[#c4c4cc] hover:border-[#39FF14] hover:text-white">
          Já comprei: entrar
        </Link>
      </header>

      {/* topo */}
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-4 sm:px-6 md:grid-cols-[1.25fr_0.75fr] md:pt-10">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#39FF14]">Plano de vendas de extras pra barbearia</p>
          <h1 className={`${titulo} mt-4 text-[clamp(25px,4.2vw,46px)] leading-[1.1]`}>
            Um plano de vendas que o dono monta junto com cada barbeiro, e que o barbeiro executa todo dia no celular: lembra, oferece com a frase pronta, marca a venda e <span className="text-[#39FF14]">vê o dinheiro subir.</span>
          </h1>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            {fase === 'antes' ? (
              <a href={LINK_GRUPO} target="_blank" rel="noopener noreferrer" className={botao}>
                Entrar no grupo da abertura
              </a>
            ) : (
              <a href="#comprar" className={botao}>
                Quero o Extrafix
              </a>
            )}
            <span className="text-sm text-[#9a9aa2]">
              {fase === 'antes' ? (
                <>
                  Abre <b className="text-white">domingo, 06/12, às 10h</b>
                </>
              ) : (
                <>
                  <b className="text-white">{precoCurto}</b> · acesso de 1 ano
                </>
              )}
            </span>
          </div>
        </div>
        <VideoCelular />
      </section>

      <div className="mx-auto max-w-6xl space-y-[clamp(36px,5vw,64px)] px-4 sm:px-6">
        <PassosExtrafix />
        <MeuCelularHoje />
      </div>

      {/* preço + compra */}
      <section id="comprar" className="mt-[clamp(36px,5vw,64px)] scroll-mt-4 border-y border-[#26262a] bg-[#0f0f11] py-16">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 sm:px-6 md:grid-cols-2 md:items-start">
          <div>
            <CaixaPreco fase={fase} />
            <ul className="mt-6 space-y-3">
              {VEM.map((r) => (
                <li key={r} className="flex gap-3">
                  <IconeExtrafix tamanho={22} className="mt-0.5" />
                  <span className="text-[#e4e4e7]">{r}</span>
                </li>
              ))}
            </ul>
          </div>
          {fase === 'antes' || !valor ? (
            <div className="rounded-3xl border border-dashed border-[#26262a] p-7 text-[#9a9aa2]">
              <p className="text-lg font-semibold text-white">O formulário de compra abre domingo, 06/12, às 10h.</p>
              <p className="mt-2">Até lá, entra no grupo: o link da compra chega lá primeiro.</p>
            </div>
          ) : (
            <FormCompra valorCentavos={valor} copiaECola={copiaECola} qr={qr} recebedor={config.pix.nome} linkPagamento={config.linkPagamento} agoraParam={simulado} />
          )}
        </div>
      </section>

      {/* dúvidas */}
      <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <h2 className={`${titulo} text-[clamp(28px,4vw,38px)] leading-tight`}>Dúvidas</h2>
        <div className="mt-6 divide-y divide-[#26262a] border-y border-[#26262a]">
          {PERGUNTAS.map(([p, r]) => (
            <details key={p} className="group py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-semibold">
                {p}
                <span className="text-2xl text-[#39FF14] transition group-open:rotate-45" aria-hidden>
                  +
                </span>
              </summary>
              <p className="mt-2 text-[#9a9aa2]">{r}</p>
            </details>
          ))}
        </div>
      </section>

      <footer className="border-t border-[#26262a]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm text-[#6b6b75] sm:px-6">
          <LogoExtrafix tamanho={20} />
          <Link href="/extrafix/entrar" className="hover:text-white">
            Já sou cliente: entrar
          </Link>
        </div>
      </footer>

      {/* botão fixo no celular */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-[#26262a] bg-[#0B0B0C]/95 px-4 pb-[calc(10px+env(safe-area-inset-bottom))] pt-2.5 backdrop-blur md:hidden">
        <p className={`${titulo} text-[17px] leading-tight`}>
          {fase === 'antes' ? 'Abre domingo' : precoCurto}
          <small className="block font-sans text-xs font-medium tracking-normal text-[#9a9aa2]">{fase === 'antes' ? '06/12, às 10h' : fase === 'aberto' ? 'até segunda, 07/12, às 23h59' : 'acesso de 1 ano'}</small>
        </p>
        {fase === 'antes' ? (
          <a href={LINK_GRUPO} target="_blank" rel="noopener noreferrer" className="flex min-h-[48px] items-center rounded-2xl bg-[#39FF14] px-5 text-[15px] font-extrabold text-[#0B0B0C]">
            Entrar no grupo
          </a>
        ) : (
          <a href="#comprar" className="flex min-h-[48px] items-center rounded-2xl bg-[#39FF14] px-5 text-[15px] font-extrabold text-[#0B0B0C]">
            Quero o Extrafix
          </a>
        )}
      </div>
    </main>
  )
}
