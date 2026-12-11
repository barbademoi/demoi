import Link from 'next/link'
import Cabecalho from '@/components/bm2/Cabecalho'
import Icone from '@/components/bm2/Icone'
import { EXTENSAO_AGENDA_VERSAO, EXTENSAO_AGENDA_ZIP } from '@/lib/bm2/extensao'
import StatusExtensao from './StatusExtensao'

/** Passo a passo para ligar a extensão do Agenda Serviço. `loja`: link da Chrome Web Store, ou vazio. */
export default function ConteudoConectar({ loja }: { loja: string }) {
  return (
    <main className="b2-entra b2-leitura pb-12">
      <Cabecalho titulo="Conectar o Agenda Serviço" subtitulo="Os números do mês sem digitar" voltar="/v2/lancar" />

      <div className="space-y-4 px-4">
        <StatusExtensao versaoAtual={EXTENSAO_AGENDA_VERSAO} />

        <section className="b2-cartao p-5">
          <p className="text-[14px] leading-relaxed text-b2-suave">
            Uma extensão do Chrome leva o <strong className="text-b2-texto">faturamento e a comissão de cada barbeiro</strong> do
            relatório do Agenda Serviço para o BarberMeta. Ela usa o login que você já tem no Agenda Serviço, no seu
            computador: <strong className="text-b2-texto">você não passa a sua senha para o BarberMeta</strong>.
          </p>
          <p className="mt-2 text-[13px] text-b2-fraco">Funciona no Chrome ou no Edge do computador. No celular, use a aba Sistema do Lançar para subir o arquivo.</p>
        </section>

        <ol className="space-y-3">
          <Passo n={1} titulo="Instale a extensão">
            {loja ? (
              <>
                <p>Abra a página da extensão na Chrome Web Store e toque em <strong>Usar no Chrome</strong>.</p>
                <a href={loja} target="_blank" rel="noopener noreferrer" className="b2-botao mt-3">
                  <Icone nome="baixar" tamanho={18} /> Instalar na Chrome Web Store
                </a>
              </>
            ) : (
              <>
                <p>Enquanto a extensão não chega na Chrome Web Store, instale pelo arquivo:</p>
                <a href={EXTENSAO_AGENDA_ZIP} download className="b2-botao mt-3">
                  <Icone nome="baixar" tamanho={18} /> Baixar a extensão
                </a>
                <ol className="mt-3 list-decimal space-y-1 pl-5 text-[14px] text-b2-suave">
                  <li>Descompacte o arquivo numa pasta que você não vai apagar.</li>
                  <li>No Chrome, abra o endereço <code className="rounded bg-b2-sup2 px-1">chrome://extensions</code>.</li>
                  <li>Ligue o <strong className="text-b2-texto">Modo do desenvolvedor</strong>, no canto de cima.</li>
                  <li>Toque em <strong className="text-b2-texto">Carregar sem compactação</strong> e escolha a pasta.</li>
                  <li>Toque no ícone de quebra-cabeça e fixe o BarberMeta na barra.</li>
                </ol>
              </>
            )}
            <p className="mt-3 text-[13px] text-b2-fraco">Já usa a versão antiga da extensão? Remova ela e instale esta: só a nova tem o botão dentro do BarberMeta.</p>
          </Passo>

          <Passo n={2} titulo="Fique logado no BarberMeta neste Chrome">
            <p>É assim que a extensão sabe em qual barbearia salvar. Se você está vendo esta página, já está.</p>
          </Passo>

          <Passo n={3} titulo="Use o ícone uma vez no relatório">
            <p>
              Entre no Agenda Serviço, abra o <strong>relatório de faturamento</strong> com o período do mês e toque no ícone do
              BarberMeta → <strong>Atualizar infos</strong>. A extensão salva os números e aprende onde fica o relatório.
            </p>
          </Passo>

          <Passo n={4} titulo="Depois é um toque">
            <p>
              No <Link href="/v2/lancar" className="font-semibold text-b2-ouro-texto underline-offset-2 hover:underline">Lançar</Link>,
              toque em <strong>Atualizar do Agenda Serviço</strong>. A extensão abre o relatório em segundo plano, lê os números e
              você confere antes de salvar.
            </p>
          </Passo>
        </ol>

        <section className="b2-cartao p-5 text-[14px] text-b2-suave">
          <p className="font-semibold text-b2-texto">Privacidade</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>A extensão nunca pede nem guarda a sua senha do Agenda Serviço.</li>
            <li>Ela só lê o relatório de faturamento e manda para o BarberMeta os totais de cada barbeiro. Nomes e telefones de clientes não saem do Agenda Serviço.</li>
            <li>Ela não muda nada no Agenda Serviço.</li>
          </ul>
          <Link href="/extensao#privacidade" className="mt-2 inline-block text-[13px] text-b2-ouro-texto underline-offset-2 hover:underline">Política de privacidade da extensão</Link>
        </section>
      </div>
    </main>
  )
}

function Passo({ n, titulo, children }: { n: number; titulo: string; children: React.ReactNode }) {
  return (
    <li className="b2-cartao flex gap-4 p-5">
      <span className="b2-metal-fundo grid h-8 w-8 shrink-0 place-items-center rounded-full text-[15px] font-extrabold text-b2-sobre-ouro" aria-hidden>{n}</span>
      <div className="min-w-0 flex-1 text-[14px] leading-relaxed text-b2-suave [&_strong]:text-b2-texto">
        <p className="b2-titulo mb-1 text-[16px] font-bold text-b2-texto">{titulo}</p>
        {children}
      </div>
    </li>
  )
}
