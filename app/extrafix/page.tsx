import Link from 'next/link'
import { tarefixPaymentConfig } from '@/lib/tarefixModulo/config'
import { EXTRAFIX_LANCAMENTO, EXTRAFIX_PRECO_DEPOIS_LABEL, EXTRAFIX_PRECO_LABEL } from '@/lib/tarefix/extrafix'
import { IconeExtrafix, LogoExtrafix } from '@/components/extrafix/Logo'
import { FormCompraExtrafix } from './FormCompraExtrafix'

export const metadata = { title: 'Extrafix · plano de vendas de extras pra barbearia' }

const titulo = 'font-[family-name:var(--xf-titulo)] font-extrabold tracking-[-0.03em]'
const cartao = 'rounded-3xl border border-[#26262a] bg-[#111113]'

const DORES = [
  ['O barbeiro esquece de oferecer', 'Na correria do dia, o extra só sai quando o cliente pede. E quase ninguém pede.'],
  ['Cada um oferece de um jeito', 'Um empurra, outro tem vergonha, outro nem fala o preço. O resultado muda de barbeiro pra barbeiro.'],
  ['Você só sabe no fim do mês', 'Quem vendeu o quê aparece no fechamento, quando já não dá pra corrigir nada.'],
  ['Meta no papel some', 'A meta combinada na reunião dura uma semana. Depois ninguém lembra.'],
]

const PASSOS = [
  ['Cadastre seus extras', 'Serviços e produtos com o seu preço e a comissão do barbeiro, em R$ ou em %. Produto pode ter comissão diferente.'],
  ['Escolha o nível com cada barbeiro', 'Bronze, Prata, Ouro ou Diamante: as metas saem do número de clientes dele, e ele vê quanto vai ganhar a mais.'],
  ['O celular dele lembra', 'De hora em hora: o que oferecer, com uma frase pronta que fala do benefício e do preço. E uma ação de marketing por dia.'],
  ['Cada venda vira dinheiro na tela', 'Ele toca em "+1 vendi", vê a comissão em verde e ouve o som de caixa. Você recebe no celular: "Venda aprovada!" com o valor.'],
]

const RECURSOS = [
  'Meta do mês por barbeiro, por nível',
  'Metas que se reequilibram sozinhas: vendeu mais de um, os outros diminuem',
  'Frases prontas de venda para cada serviço e produto, com o seu preço',
  'Lembrete de hora em hora e marketing do dia no celular do barbeiro',
  'Aviso de cada venda no seu celular, com o valor',
  'Painel do dia e do mês com ranking dos barbeiros',
  'Catálogo com comissão em R$ ou %, serviços e produtos',
  'Funciona no navegador do celular: sem baixar app de loja',
  'Cada barbeiro entra com o link dele e um PIN',
]

const PERGUNTAS = [
  ['Precisa instalar algum app?', 'Não. Funciona no navegador do celular. Se quiser, dá pra colocar o ícone na tela inicial, e aí ele recebe as notificações como um app.'],
  ['Quantos barbeiros posso cadastrar?', 'A equipe toda. O preço é por barbearia, não por barbeiro.'],
  ['Como o barbeiro marca a venda?', 'Na tela dele, toca em "+1 vendi" no serviço ou produto que vendeu. Na hora você recebe o aviso no celular.'],
  ['O que acontece depois de 1 ano?', 'Você renova pelo mesmo Pix, se quiser continuar. Os planos e as vendas ficam guardados.'],
  ['Já uso o Tarefix. Consigo ter os dois?', 'Sim, no mesmo login. O Extrafix aparece como um módulo a mais no seu painel.'],
]

export default function PaginaExtrafix() {
  const pay = tarefixPaymentConfig()
  return (
    <div className="overflow-x-hidden">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
        <LogoExtrafix tamanho={28} />
        <Link href="/extrafix/entrar" className="rounded-full border border-[#26262a] px-4 py-2 text-sm font-semibold text-[#c4c4cc] hover:border-[#39FF14] hover:text-white">
          Entrar
        </Link>
      </header>

      {/* Herói */}
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-6 sm:px-6 lg:grid-cols-[1.15fr_1fr] lg:pt-12">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#39FF14]">Plano de vendas de extras pra barbearia</p>
          <h1 className={`${titulo} mt-4 text-[clamp(40px,7vw,68px)] leading-[1.02]`}>
            Seus barbeiros vendendo extras <span className="text-[#39FF14]">todo dia.</span> Sem você precisar cobrar.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-[#c4c4cc]">
            O Extrafix dá a cada barbeiro uma meta de serviços extras e produtos, lembra de hora em hora o que oferecer, com a frase pronta, e avisa no seu celular a cada venda, com o valor.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <a href="#comprar" className="flex min-h-[56px] items-center rounded-xl bg-[#39FF14] px-7 text-lg font-bold text-[#0B0B0C]">
              Quero o Extrafix · {EXTRAFIX_PRECO_LABEL}/ano
            </a>
            {EXTRAFIX_LANCAMENTO && <p className="text-sm text-[#9a9aa2]">Preço de lançamento. Depois, {EXTRAFIX_PRECO_DEPOIS_LABEL}/ano.</p>}
          </div>
        </div>
        <div className="relative mx-auto w-full max-w-[380px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/extrafix/vendas/comemoracao.jpg" alt="Tela do barbeiro ao vender: mais R$ 33,25 na comissão, em verde neon" className="w-full rounded-[32px] border border-[#26262a] shadow-[0_0_80px_rgba(57,255,20,0.18)]" />
        </div>
      </section>

      {/* A dor */}
      <section className="border-y border-[#26262a] bg-[#111113]">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className={`${titulo} max-w-3xl text-[clamp(30px,4.5vw,44px)] leading-tight`}>Extra é o dinheiro mais fácil da barbearia. E o mais esquecido.</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            {DORES.map(([t, d]) => (
              <div key={t} className="rounded-2xl border border-[#26262a] bg-[#0B0B0C] p-6">
                <p className="text-lg font-bold">{t}</p>
                <p className="mt-2 text-[#9a9aa2]">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Como funciona */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 className={`${titulo} text-[clamp(30px,4.5vw,44px)] leading-tight`}>Como funciona</h2>
        <ol className="mt-10 grid gap-4 md:grid-cols-2">
          {PASSOS.map(([t, d], i) => (
            <li key={t} className={`${cartao} flex gap-4 p-6`}>
              <span className={`${titulo} flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#18181b] text-2xl text-[#39FF14]`}>{i + 1}</span>
              <div>
                <p className="text-lg font-bold">{t}</p>
                <p className="mt-1.5 text-[#9a9aa2]">{d}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Telas */}
      <section className="border-y border-[#26262a] bg-[#111113]">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className={`${titulo} text-[clamp(30px,4.5vw,44px)] leading-tight`}>Por dentro</h2>
          <div className="mt-10 grid gap-6 sm:grid-cols-3">
            {(
              [
                ['/extrafix/vendas/barbeiro.jpg', 'Tela do barbeiro', 'A meta do mês, o que oferecer e a frase pronta de cada extra.'],
                ['/extrafix/vendas/notificacoes.jpg', 'Seu celular', 'Cada venda chega como notificação, com o valor.'],
                ['/extrafix/vendas/painel.jpg', 'Seu painel', 'O total do dia, quem vendeu o quê e a meta de cada um.'],
              ] as const
            ).map(([src, t, d]) => (
              <figure key={src}>
                <div className="overflow-hidden rounded-[28px] border border-[#26262a] bg-[#0B0B0C]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={t} className="aspect-[9/16] w-full object-cover object-top" loading="lazy" />
                </div>
                <figcaption className="mt-3">
                  <p className="font-bold">{t}</p>
                  <p className="text-sm text-[#9a9aa2]">{d}</p>
                </figcaption>
              </figure>
            ))}
          </div>
          <p className="mt-6 text-xs text-[#6b6b75]">Telas com nomes de exemplo.</p>
        </div>
      </section>

      {/* O que vem + preço */}
      <section className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[1.2fr_1fr]">
        <div>
          <h2 className={`${titulo} text-[clamp(30px,4.5vw,44px)] leading-tight`}>O que vem no Extrafix</h2>
          <ul className="mt-8 space-y-3">
            {RECURSOS.map((r) => (
              <li key={r} className="flex gap-3">
                <IconeExtrafix tamanho={22} className="mt-0.5" />
                <span className="text-[#e4e4e7]">{r}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className={`${cartao} flex flex-col justify-center p-8 text-center`}>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#9a9aa2]">{EXTRAFIX_LANCAMENTO ? 'Preço de lançamento' : 'Assinatura anual'}</p>
          <p className={`${titulo} mt-3 text-[64px] leading-none text-[#39FF14]`} style={{ textShadow: '0 0 24px rgba(57,255,20,0.45)' }}>
            {EXTRAFIX_PRECO_LABEL}
            <span className="text-2xl text-white">/ano</span>
          </p>
          {EXTRAFIX_LANCAMENTO && <p className="mt-2 text-[#9a9aa2]">Depois do lançamento: {EXTRAFIX_PRECO_DEPOIS_LABEL}/ano</p>}
          <p className="mt-5 text-[#c4c4cc]">Pagamento por Pix · acesso por 1 ano · equipe toda incluída</p>
          <a href="#comprar" className="mt-7 flex min-h-[56px] items-center justify-center rounded-xl bg-[#39FF14] px-6 text-lg font-bold text-[#0B0B0C]">
            Quero o Extrafix
          </a>
        </div>
      </section>

      {/* Compra */}
      <section id="comprar" className="scroll-mt-6 border-t border-[#26262a] bg-[#111113]">
        <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
          <h2 className={`${titulo} text-center text-[clamp(30px,4.5vw,44px)] leading-tight`}>Comece hoje</h2>
          <p className="mt-3 text-center text-[#9a9aa2]">Preencha, faça o Pix e receba o acesso no WhatsApp.</p>
          <div className="mt-8">
            <FormCompraExtrafix pixKey={pay.pixKey} pixReceiver={pay.pixReceiver} pixQrImageUrl={pay.pixQrImageUrl} pixPaymentUrl={pay.pixPaymentUrl} preco={`${EXTRAFIX_PRECO_LABEL},00`} />
          </div>
        </div>
      </section>

      {/* Dúvidas */}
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
    </div>
  )
}
