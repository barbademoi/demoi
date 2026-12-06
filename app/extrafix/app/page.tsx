import type { Metadata } from 'next'
import { LogoExtrafix } from '@/components/extrafix/Logo'
import { AbrirApp } from './AbrirApp'

/**
 * barbermeta.com.br/extrafix/app · instalar o app Extrafix no celular do dono.
 * Quem usa Tarefix e Extrafix fica com dois apps: as vendas chegam no
 * "Extrafix" e as tarefas no "Tarefix". Aberto pela tela inicial, esta página
 * marca o app como Extrafix e segue para o login (que leva ao painel).
 * Aberta no navegador, tem o botão de entrar: ninguém fica preso aqui.
 */
export const metadata: Metadata = {
  title: 'Instalar o app',
  manifest: '/extrafix/manifest.webmanifest?inicio=app',
  appleWebApp: { capable: true, title: 'Extrafix', statusBarStyle: 'black' },
}

const passo = 'flex gap-3 rounded-2xl border border-[#26262a] bg-[#111113] p-4'
const n = 'flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#39FF14] font-extrabold text-[#0B0B0C]'

export default function InstalarApp() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-4 py-10">
      <AbrirApp />
      <LogoExtrafix tamanho={34} />
      <div>
        <h1 className="font-[family-name:var(--xf-titulo)] text-3xl font-extrabold leading-tight tracking-[-0.03em]">Instale o Extrafix no seu celular</h1>
        <p className="mt-2 text-[#c4c4cc]">Cada &quot;Venda aprovada!&quot; chega com o nome e o ícone do Extrafix. Os avisos de tarefa continuam no app do Tarefix.</p>
      </div>
      <ol className="space-y-3">
        <li className={passo}>
          <span className={n}>1</span>
          <div>
            <p className="font-bold">Adicione à tela inicial</p>
            <p className="mt-1 text-sm text-[#9a9aa2]">
              iPhone (Safari): Compartilhar → Adicionar à Tela de Início, com &quot;Abrir como App Web&quot; ligado. Android (Chrome): menu ⋮ → Instalar app.
            </p>
          </div>
        </li>
        <li className={passo}>
          <span className={n}>2</span>
          <div>
            <p className="font-bold">Abra o Extrafix pela tela inicial e entre</p>
            <p className="mt-1 text-sm text-[#9a9aa2]">Com o mesmo e-mail e senha de sempre.</p>
          </div>
        </li>
        <li className={passo}>
          <span className={n}>3</span>
          <div>
            <p className="font-bold">Toque em &quot;Ativar notificações&quot;</p>
            <p className="mt-1 text-sm text-[#9a9aa2]">Aparece no topo do Extrafix. A partir daí, as vendas chegam por ele.</p>
          </div>
        </li>
      </ol>
      {/* saída: aberto no navegador (ou pelo ícone que abre no Safari), a pessoa não pode ficar presa aqui */}
      <div className="space-y-3">
        <a href="/extrafix/entrar" className="flex min-h-[54px] items-center justify-center rounded-2xl bg-[#39FF14] px-5 text-base font-extrabold text-[#0B0B0C]">
          Entrar no Extrafix
        </a>
        <p className="text-center text-sm text-[#9a9aa2]">
          O ícone abre no Safari e para nesta tela? Apague o ícone e adicione de novo deixando ligado &quot;Abrir como App Web&quot;.
        </p>
      </div>
    </main>
  )
}
