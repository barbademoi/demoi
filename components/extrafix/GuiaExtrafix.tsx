import Link from 'next/link'
import { AssimSim, Cuidado, Dicao, Exemplo, Indice, Passo, Passos, Pergunta, Secao } from '@/components/tarefix/guia'
import { LogoExtrafix } from '@/components/extrafix/Logo'
import { LANCAMENTO } from '@/lib/tarefix/extrafixLancamento'
import { AvisoImplantacao } from '@/components/extrafix/AvisoImplantacao'

/** Link público deste guia (para mandar para a equipe). */
export const LINK_GUIA_EXTRAFIX = 'https://www.barbermeta.com.br/tarefix/como-usar-extrafix'

/** Print de uma tela do app, com moldura de celular e legenda. */
function Tela({ src, alt, legenda, largura = 300 }: { src: string; alt: string; legenda?: string; largura?: number }) {
  return (
    <figure className="mx-auto" style={{ maxWidth: largura }}>
      <div className="overflow-hidden rounded-[28px] border-[6px] border-[#0B0B0C] bg-[#0B0B0C] shadow-lg">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} loading="lazy" className="block w-full" />
      </div>
      {legenda && <figcaption className="mt-2 text-center text-sm text-tf-suave">{legenda}</figcaption>}
    </figure>
  )
}

/** Um elo do ciclo do hábito (gatilho → ação → recompensa). */
function Elo({ emoji, titulo, children }: { emoji: string; titulo: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3 px-4 py-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-tf-marca-clara text-xl" aria-hidden>
        {emoji}
      </span>
      <div className="min-w-0">
        <p className="font-extrabold">{titulo}</p>
        <p className="text-tf-texto/90">{children}</p>
      </div>
    </li>
  )
}

/**
 * EXTRAFIX · guia "Como usar": passo a passo do dono e do barbeiro, com prints
 * das telas, e por que funciona (recompensa imediata / dopamina).
 * `painel` = aberto de dentro do painel do dono (mostra os botões para as telas).
 */
export function GuiaExtrafix({ painel, video, agora = new Date() }: { painel: boolean; video: boolean; agora?: Date }) {
  const secoes = [
    { id: 'o-que-e', titulo: 'O que é o Extrafix' },
    { id: 'por-que', titulo: 'Por que funciona: a mágica da dopamina' },
    { id: 'dono', titulo: 'Passo a passo do dono' },
    { id: 'barbeiro', titulo: 'O que o barbeiro faz' },
    { id: 'rotina', titulo: 'Rotina que dá resultado' },
    { id: 'duvidas', titulo: 'Dúvidas' },
  ]
  let n = 0
  const num = () => ++n
  const abrir = (href: string) => (painel ? href : undefined)

  return (
    <div className="space-y-10" data-marca="extrafix">
      <header className="space-y-3">
        <LogoExtrafix tamanho={28} sobre="claro" />
        <h1 className="text-3xl font-black tracking-tight">Como usar o Extrafix</h1>
        <p className="text-tf-suave">O passo a passo para a sua equipe vender extras todos os dias, com as telas do app, e por que isso funciona.</p>
      </header>

      <AvisoImplantacao agora={agora} comBotaoGuia={false} video={video} />

      <Indice itens={secoes} />

      <Secao id="o-que-e" numero={num()} titulo="O que é o Extrafix" resumo="Um plano de vendas de extras para cada barbeiro, no celular dele.">
        <p>
          Cada barbeiro tem um <b>plano de vendas</b>: o que oferecer hoje, a meta do mês e quanto ele ganha em cada venda. Vendeu uma sobrancelha, uma hidratação ou uma pomada? Ele
          toca em <b>+1 vendi</b>. Na mesma hora a tela dele comemora e o aviso da venda chega no seu celular.
        </p>
        <p>De hora em hora, o celular do barbeiro lembra o que oferecer, junto com uma dica curta de venda.</p>
        <Tela src="/extrafix/guia/barbeiro-plano.webp" alt="Tela do barbeiro com o plano de vendas: extras do mês, metas e botão +1 vendi" legenda="A tela do barbeiro: quanto já ganhou no mês, o que oferecer e o botão +1 vendi." />
      </Secao>

      <Secao id="por-que" numero={num()} titulo="Por que funciona: a mágica da dopamina" resumo="Recompensa na hora transforma oferecer em hábito.">
        <p>
          <b>Dopamina</b> é a substância que o cérebro libera quando a gente conquista alguma coisa, e principalmente quando espera conquistar. É ela que faz a gente querer repetir o que deu
          certo. É o mesmo motivo de ser tão bom ver as curtidas subindo ou fechar o anel de atividade do relógio.
        </p>
        <p>
          O problema da venda de extras na barbearia é que a recompensa chega tarde: a comissão aparece no fim do mês, misturada com o resto. O cérebro não liga a oferta de hoje ao dinheiro
          de daqui a 30 dias, e o barbeiro para de oferecer.
        </p>
        <p>
          <b>O Extrafix traz a recompensa para o segundo da venda.</b> Ele monta o ciclo do hábito (gatilho → ação → recompensa) dentro do dia do barbeiro:
        </p>
        <ul className="tf-cartao divide-y divide-tf-borda">
          <Elo emoji="🔔" titulo="Gatilho: o lembrete">
            De hora em hora chega “💈 Ofereça: Hidratação”, com uma dica curta. Ele lembra de oferecer no meio da correria.
          </Elo>
          <Elo emoji="💈" titulo="Ação: oferecer e marcar">
            Ofereceu e vendeu? Um toque em +1 vendi. Sem papel, sem planilha, sem esperar o fim do dia.
          </Elo>
          <Elo emoji="🎉" titulo="Recompensa na hora">
            Som de caixa, confete e o valor da comissão na tela: “+R$ 7,50”. O cérebro registra: oferecer = ganhar.
          </Elo>
          <Elo emoji="📈" titulo="Progresso que dá para ver">
            A barra da meta enche a cada venda. Quanto mais perto da linha de chegada, mais vontade de terminar.
          </Elo>
          <Elo emoji="👀" titulo="Reconhecimento do dono">
            Você recebe o aviso de cada venda e pode elogiar na hora. Ser visto pelo dono é uma das recompensas que mais pesam.
          </Elo>
        </ul>
        <div className="grid gap-6 sm:grid-cols-2">
          <Tela src="/extrafix/guia/barbeiro-comemoracao.webp" alt="Comemoração na tela do barbeiro: +R$ 7,50 na sua comissão, com confete" legenda="O que o barbeiro vê ao tocar em +1 vendi." largura={280} />
          <Tela src="/extrafix/guia/notificacoes.webp" alt="Notificações no celular: lembrete com dica de venda e aviso de venda aprovada" legenda="O lembrete com dica e o aviso de cada venda." largura={280} />
        </div>
        <Exemplo titulo="Na prática">
          <p>
            Repetido todo dia, oferecer vira automático, como escovar os dentes. O barbeiro não vende mais por sorte nem por pressão: vende mais porque <b>oferece mais vezes</b>, e oferece mais
            porque cada oferta tem uma recompensa na hora.
          </p>
        </Exemplo>
      </Secao>

      <Secao id="dono" numero={num()} titulo="Passo a passo do dono" resumo="Uns 15 minutos para deixar tudo pronto.">
        <Passos>
          <Passo titulo="Instale o app e ative as notificações">
            <p>
              No celular, abra o Extrafix e coloque na tela inicial. <b>iPhone:</b> no Safari, toque em Compartilhar → Adicionar à Tela de Início. <b>Android:</b> no Chrome, toque em ⋮ →
              Instalar app.
            </p>
            <p>Abra pelo ícone e aceite as notificações. É assim que o aviso de cada venda chega no seu celular.</p>
          </Passo>
          <Passo titulo="Cadastre o catálogo" href={abrir('/tarefix/painel/vendas/catalogo')} botao="Abrir o Catálogo">
            <p>
              Os serviços extras e os produtos que a barbearia vende, com o <b>preço</b> e a <b>comissão</b> do barbeiro (em R$ ou %). Marque ⚡ “na hora” o que dá para fazer sem agendar.
            </p>
            <Tela src="/extrafix/guia/dono-catalogo.webp" alt="Catálogo com serviços extras e produtos, preço e comissão" legenda="Catálogo: preço e quanto o barbeiro ganha em cada extra." largura={280} />
          </Passo>
          <Passo titulo="Cadastre a equipe e mande o link" href={abrir('/tarefix/painel/colaboradores')} botao="Abrir a Equipe">
            <p>
              Em <b>Equipe</b>, cadastre cada barbeiro (até {LANCAMENTO.limiteEquipe}) com um PIN de 4 números. Abra o barbeiro e toque em <b>Enviar no WhatsApp</b>: cada um tem um link só dele.
              Passe o PIN pessoalmente.
            </p>
          </Passo>
          <Passo titulo="Faça a reunião e monte o plano de cada barbeiro" href={abrir('/tarefix/painel/plano-vendas')} botao="Abrir os Planos">
            <p>
              Em <b>Planos</b>, escolha o barbeiro e faça a <b>Reunião</b> junto com ele: os números dos últimos 3 meses, o que ele faz, a agenda e o <b>plano indicado</b> (Fácil, Moderado,
              Desafiador ou Intenso). O Extrafix calcula as metas e quanto ele pode ganhar a mais.
            </p>
            <p>Meta combinada é meta cumprida: decidam o nível juntos.</p>
            <div className="grid gap-6 sm:grid-cols-2">
              <Tela src="/extrafix/guia/dono-reuniao.webp" alt="Reunião com o barbeiro: passo 1, como ele está hoje" legenda="A reunião, passo a passo." largura={260} />
              <Tela src="/extrafix/guia/dono-plano.webp" alt="Plano do barbeiro com metas do mês e serviços do dia" legenda="O plano pronto: metas e lembrete." largura={260} />
            </div>
          </Passo>
          <Passo titulo="Acompanhe as vendas" href={abrir('/tarefix/painel/vendas')} botao="Abrir o Hoje">
            <p>
              <b>Hoje</b>: quanto a equipe vendeu, quem vendeu o quê e a hora de cada venda. <b>Mês</b>: o total, o ranking e quanto falta para cada meta.
            </p>
            <div className="grid gap-6 sm:grid-cols-2">
              <Tela src="/extrafix/guia/dono-hoje.webp" alt="Tela Hoje do dono: extras vendidos hoje, quem vendeu e lista de vendas" legenda="Hoje: as vendas do dia." largura={260} />
              <Tela src="/extrafix/guia/dono-mes.webp" alt="Tela Mês do dono: total do mês e ranking dos barbeiros" legenda="Mês: total e ranking." largura={260} />
            </div>
          </Passo>
        </Passos>
      </Secao>

      <Secao id="barbeiro" numero={num()} titulo="O que o barbeiro faz" resumo="Mande esta parte para a equipe.">
        <Passos>
          <Passo titulo="Abre o link que você mandou e instala no celular">
            <p>Digita o PIN, coloca na tela inicial (igual ao passo 1 do dono) e aceita as notificações.</p>
          </Passo>
          <Passo titulo="Vê o plano do dia">
            <p>O que oferecer, uma frase pronta para cada extra, quanto ganha em cada venda e a meta do mês.</p>
          </Passo>
          <Passo titulo="Vendeu? Toca em +1 vendi">
            <p>
              Na hora, não no fim do dia: é isso que dá a comemoração. Marcou por engano? <b>Desfazer a última de hoje</b> (o dono é avisado).
            </p>
          </Passo>
          <Passo titulo="Recebe os lembretes">
            <p>De hora em hora, “💈 Ofereça: …” com uma dica de venda. Uma vez por dia, o “📣 Marketing do dia” (story, foto no espelho, avaliação no Google).</p>
          </Passo>
        </Passos>
        <Dicao>
          <p>
            Para a equipe ler: <span className="break-all font-bold">{LINK_GUIA_EXTRAFIX}#barbeiro</span>
          </p>
        </Dicao>
      </Secao>

      <Secao id="rotina" numero={num()} titulo="Rotina que dá resultado" resumo="O app faz a parte dele. O resto é você reconhecer.">
        <Passos>
          <Passo titulo="Todo dia: elogie quem vendeu">
            <p>No fim do expediente, abra o Hoje e elogie quem vendeu, de preferência na frente da equipe. Reconhecimento é a recompensa que mais pesa.</p>
          </Passo>
          <Passo titulo="Toda semana: olhe o Mês">
            <p>Quem está longe da meta? Converse, veja o que ele está oferecendo e ajuste se precisar (Planos → Ajustar quantidades).</p>
          </Passo>
          <Passo titulo="Todo mês: refaça a reunião">
            <p>Com os números do mês na mão, refaça a reunião com cada barbeiro e combinem o nível do próximo mês.</p>
          </Passo>
        </Passos>
        <AssimSim
          linhas={[
            ['Cobrar quem não vendeu', 'Elogiar quem vendeu, na frente da equipe'],
            ['Meta que o dono decide sozinho', 'Meta combinada na reunião'],
            ['Oferecer tudo para todo cliente', 'Uma oferta por cliente, a partir do que ele precisa'],
            ['Marcar as vendas no fim do dia', 'Marcar na hora (é o que dá a recompensa)'],
          ]}
        />
        <Cuidado>
          <p>Não use o Extrafix para punir. Se o barbeiro sentir que cada número vira cobrança, ele para de marcar, e aí ninguém ganha.</p>
        </Cuidado>
      </Secao>

      <Secao id="duvidas" numero={num()} titulo="Dúvidas">
        <div className="space-y-3">
          <Pergunta q="O aviso de venda não chega no meu celular.">
            <p>
              Abra o Extrafix pelo ícone da tela inicial e aceite as notificações. No iPhone, as notificações só funcionam com o app instalado na Tela de Início. No Hoje, o Extrafix mostra se o
              aviso de cada venda chegou e deixa reenviar.
            </p>
          </Pergunta>
          <Pergunta q="O barbeiro marcou uma venda errada.">
            <p>Ele mesmo desfaz no mesmo dia, em “Desfazer a última de hoje”. Você recebe o aviso de que foi desfeita.</p>
          </Pergunta>
          <Pergunta q="Os valores são exatos?">
            <p>São aproximados: usam o preço e a comissão do catálogo. Assinantes de clube pagam com desconto, então o valor real pode ser um pouco menor.</p>
          </Pergunta>
          <Pergunta q="Posso mudar a meta no meio do mês?">
            <p>Pode: Planos → escolha o barbeiro → Ajustar quantidades. Ou refaça a reunião.</p>
          </Pergunta>
          <Pergunta q="Quantos barbeiros posso cadastrar?">
            <p>Até {LANCAMENTO.limiteEquipe} barbeiros por barbearia.</p>
          </Pergunta>
          <Pergunta q="Preciso de ajuda.">
            <p>
              Me chama no WhatsApp:{' '}
              <a className="font-bold underline" href={`https://wa.me/55${LANCAMENTO.suporte.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">
                {LANCAMENTO.suporte}
              </a>
              .
            </p>
          </Pergunta>
        </div>
      </Secao>

      {painel && (
        <p className="text-center text-sm text-tf-suave">
          <Link href="/tarefix/painel/vendas" className="font-bold underline">
            Voltar para o Hoje
          </Link>
        </p>
      )}
    </div>
  )
}
