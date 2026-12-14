import Link from 'next/link'
import Cabecalho from '@/components/bm2/Cabecalho'
import Icone, { type NomeIcone } from '@/components/bm2/Icone'
import { whatsappUrl } from '@/lib/suporte'

type Secao = { id: string; titulo: string; icone: NomeIcone }

const SECOES: Secao[] = [
  { id: 'comeco', titulo: 'Começo rápido', icone: 'brilho' },
  { id: 'hoje', titulo: 'Hoje', icone: 'hoje' },
  { id: 'lancar', titulo: 'Lançar', icone: 'somar' },
  { id: 'metas', titulo: 'Metas', icone: 'metas' },
  { id: 'equipe', titulo: 'Equipe', icone: 'equipe' },
  { id: 'barbeiro', titulo: 'Tela do barbeiro', icone: 'link' },
  { id: 'pergunte', titulo: 'Pergunte', icone: 'conversa' },
  { id: 'financeiro', titulo: 'Financeiro', icone: 'dinheiro' },
  { id: 'turbo', titulo: 'Turbo de Vendas e Tarefas', icone: 'foguete' },
  { id: 'mensagens', titulo: 'Mensagens para clientes', icone: 'enviar' },
  { id: 'ferramentas', titulo: 'Mais ferramentas', icone: 'mais' },
  { id: 'avisos', titulo: 'Avisos no celular', icone: 'sino' },
  { id: 'ajustes', titulo: 'Configurações', icone: 'ajustes' },
  { id: 'duvidas', titulo: 'Dúvidas comuns', icone: 'ajuda' },
]

function Bloco({ secao, children }: { secao: Secao; children: React.ReactNode }) {
  return (
    <section id={secao.id} className="b2-cartao scroll-mt-4 p-5" aria-labelledby={`t-${secao.id}`}>
      <h2 id={`t-${secao.id}`} className="b2-titulo flex items-center gap-3 text-[18px] font-bold">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-b2-ouro/10 text-b2-ouro-texto">
          <Icone nome={secao.icone} tamanho={18} />
        </span>
        {secao.titulo}
      </h2>
      <div className="mt-3 space-y-3 text-[14px] leading-relaxed text-b2-suave [&_b]:font-semibold [&_b]:text-b2-texto">{children}</div>
    </section>
  )
}

function Lista({ itens }: { itens: React.ReactNode[] }) {
  return (
    <ul className="space-y-2">
      {itens.map((x, i) => (
        <li key={i} className="flex gap-2">
          <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-b2-ouro" aria-hidden />
          <span className="min-w-0">{x}</span>
        </li>
      ))}
    </ul>
  )
}

function Abrir({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="b2-botao-2 mt-1">
      {children}
      <Icone nome="seta" tamanho={16} />
    </Link>
  )
}

const DUVIDAS: { p: string; r: React.ReactNode }[] = [
  {
    p: 'O BarberMeta calcula a comissão?',
    r: 'Não. Ele mostra a comissão que você lança ou que vem do seu sistema, sem fazer conta de porcentagem. O simulador e a meta dos sonhos falam só em faturamento e no bônus que você define.',
  },
  {
    p: 'Lancei um valor errado. Como corrijo?',
    r: 'Lance de novo com o total certo do mês. Vale sempre o último lançamento: ele substitui o anterior.',
  },
  {
    p: 'O painel de sempre (1.0) continua funcionando?',
    r: (
      <>
        Sim. Os dois usam os mesmos números: o que você lança em um aparece no outro. Para abrir o de sempre, vá em <b>Mais → Abrir o painel de sempre</b>.
      </>
    ),
  },
  {
    p: 'Os barbeiros precisam baixar algum app?',
    r: 'Não. Cada um abre o próprio link no navegador do celular. Se quiser, pode adicionar o link à tela inicial para abrir como um app.',
  },
  {
    p: 'Mudei o dia de fechamento. O que acontece?',
    r: 'O mês da barbearia passa a começar e terminar nesse dia. Faça essa troca no começo de um mês, para os números não ficarem divididos.',
  },
  {
    p: 'Quanto a IA pode ser usada por dia?',
    r: 'Até 10 leituras (fala, print ou arquivo) e 10 perguntas por dia em cada barbearia. No dia seguinte libera de novo. Digitar os números não tem limite.',
  },
  {
    p: 'Como apago um barbeiro de vez?',
    r: (
      <>
        No 2.0 você desativa: ele some das telas e do ranking, mas o histórico fica guardado. Para apagar de vez, use <b>Configurações</b> no painel de sempre.
      </>
    ),
  },
]

/** O guia do 2.0 (fica separado da página para a prévia poder mostrar). */
export default function GuiaComoUsar() {
  return (
    <main className="b2-entra">
      <Cabecalho titulo="Como usar" subtitulo="O guia de cada tela do 2.0" voltar="/v2/mais" />
      <div className="px-4 lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:items-start lg:gap-6">
        <nav aria-label="Índice do guia" className="b2-cartao mb-4 p-4 lg:sticky lg:top-6 lg:mb-0">
          <h2 className="mb-2 text-[13px] font-semibold text-b2-suave">Neste guia</h2>
          <ol className="grid grid-cols-2 gap-x-3 gap-y-1 lg:grid-cols-1">
            {SECOES.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="flex min-h-[36px] items-center gap-2 rounded-lg px-1 text-[13px] font-medium hover:text-b2-ouro-texto">
                  <Icone nome={s.icone} tamanho={15} className="shrink-0 text-b2-ouro-texto" />
                  <span className="truncate">{s.titulo}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="mx-auto w-full max-w-[760px] space-y-4">
          <Bloco secao={SECOES[0]}>
            <p>Faça uma vez, nesta ordem. Leva uns 15 minutos.</p>
            <ol className="space-y-2">
              {[
                <><b>Dados da barbearia:</b> nome, cidade, cor e logo, em Configurações.</>,
                <><b>Operação:</b> dias que abre, dia de fechamento do mês e quem vê o ranking.</>,
                <><b>Equipe:</b> cadastre cada barbeiro. Cada um ganha um link próprio.</>,
                <><b>Metas do mês:</b> bronze, prata e ouro da casa e de cada barbeiro.</>,
                <><b>Primeiro lançamento:</b> o total do mês até hoje de cada barbeiro.</>,
                <><b>Links:</b> mande para cada barbeiro o link da tela dele.</>,
                <><b>Avisos:</b> ligue os avisos no seu celular.</>,
              ].map((x, i) => (
                <li key={i} className="flex gap-3">
                  <span className="b2-num grid h-6 w-6 shrink-0 place-items-center rounded-full bg-b2-ouro text-[12px] font-bold text-b2-sobre-ouro" aria-hidden>{i + 1}</span>
                  <span className="min-w-0">{x}</span>
                </li>
              ))}
            </ol>
            <p>A tela <b>Primeiros passos</b> mostra o que já está pronto e leva direto a cada passo. Enquanto faltar algo, ela também aparece como um cartão no Hoje.</p>
            <Abrir href="/v2/comecar">Abrir Primeiros passos</Abrir>
          </Bloco>

          <Bloco secao={SECOES[1]}>
            <p>A primeira tela. Mostra como a barbearia está no mês, sem você precisar fazer conta.</p>
            <Lista
              itens={[
                <><b>Meta da casa:</b> quanto já entrou, quanto falta para cada faixa e quanto precisa entrar por dia até o fechamento.</>,
                <><b>Previsão:</b> onde o mês deve fechar se o ritmo continuar igual.</>,
                <><b>Gráfico do mês:</b> passe o dedo (ou o mouse) para ver o valor de cada dia.</>,
                <><b>Quem está atrás:</b> os barbeiros abaixo do ritmo da meta, para você agir antes do fim do mês.</>,
                <><b>Ranking da equipe</b>, diagnóstico da semana pela IA e o mesmo mês do ano passado.</>,
              ]}
            />
          </Bloco>

          <Bloco secao={SECOES[2]}>
            <p>
              Você lança o <b>total do mês até hoje</b> de cada barbeiro, não o valor do dia. Assim, se esquecer um dia, é só lançar o total no dia seguinte. Toque no botão dourado <b>Lançar</b>.
            </p>
            <Lista
              itens={[
                <><b>Digitar:</b> escreve o valor de cada um. Não gasta IA.</>,
                <><b>Falar:</b> diga algo como &quot;Pedro 4.200, Ana 3.900&quot; e a IA preenche.</>,
                <><b>Sistema:</b> suba o print da tela do seu sistema de gestão ou o arquivo exportado (PDF, Excel ou CSV). O BarberMeta lê faturamento, comissão, atendimentos e o valor de cada dia.</>,
              ]}
            />
            <p>
              Em todos os jeitos, os números aparecem para você <b>conferir antes de salvar</b>. Nada entra sem você confirmar. O arquivo que funciona melhor é o relatório de vendas ou comissões por profissional do período.
            </p>
            <p>
              <b>Usa o Agenda Serviço?</b> Com a extensão do BarberMeta no Chrome do computador, o botão <b>Atualizar do Agenda Serviço</b> aparece no topo do Lançar: ela abre o relatório, lê os números e você confere antes de salvar. Sem passar a sua senha.
            </p>
            <p>Quando alguém passa de faixa, a tela comemora e o barbeiro recebe um aviso no celular, se tiver ligado os avisos.</p>
            <Abrir href="/v2/lancar">Abrir Lançar</Abrir>
            <Abrir href="/v2/conectar/agenda-servico">Conectar o Agenda Serviço</Abrir>
          </Bloco>

          <Bloco secao={SECOES[3]}>
            <p>Cada meta tem 3 faixas: <b>bronze</b> (a menor), <b>prata</b> e <b>ouro</b> (a maior). Você define as faixas da casa e de cada barbeiro.</p>
            <Lista
              itens={[
                <><b>A meta conta o quê:</b> faturamento, comissão ou os dois. Escolha uma vez e mantenha.</>,
                <><b>Copiar do mês anterior</b> ou <b>usar a meta sugerida</b>, que o BarberMeta calcula pelos últimos meses e pelo mesmo mês do ano passado.</>,
                <><b>Mesma meta para todos:</b> preenche as faixas de toda a equipe de uma vez.</>,
                <><b>Prêmios:</b> opcional. Escreva o que cada faixa ganha, como um almoço ou um bônus.</>,
                <><b>Próximo mês:</b> use as setas no topo para deixar as metas prontas antes de virar o mês.</>,
              ]}
            />
            <p>Na tela Metas também tem o <b>simulador &quot;e se&quot;</b>: mostra o que muda no faturamento se o ticket, os atendimentos ou os dias trabalhados subirem.</p>
            <Abrir href="/v2/metas/editar">Cadastrar as metas</Abrir>
            <p><b>Campanha de pontos:</b> em Mais → Campanha de pontos você monta o que vale ponto (cliente novo, assinatura, produto…), o prêmio de cada posição, o mínimo, o bônus de assinaturas e as regras. Dá para deixar o mês que vem pronto antes de virar o mês.</p>
            <p><b>Pontos da equipe:</b> o ranking com o prêmio de cada um, os pontos por item e o dia a dia. Toque no lápis para corrigir um dia. Depois de pagar os prêmios, feche o mês ali mesmo.</p>
            <Abrir href="/v2/campanha">Abrir a campanha</Abrir>
            <Abrir href="/v2/pontos">Abrir Pontos da equipe</Abrir>
          </Bloco>

          <Bloco secao={SECOES[4]}>
            <p>O ranking completo, com abas:</p>
            <Lista
              itens={[
                <><b>Meta:</b> quanto cada um já fez da própria meta.</>,
                <><b>Evolução:</b> quem mais cresceu em relação ao mês passado.</>,
                <><b>Ritmo:</b> quem está na frente ou atrás do ritmo para bater a meta.</>,
                <><b>Ticket:</b> quanto cada um ganharia subindo o ticket ao da equipe, e produtos por atendimento.</>,
                <><b>Níveis:</b> júnior, pleno ou sênior, pelas metas batidas nos últimos 6 meses.</>,
                <><b>Pontos:</b> aparece quando a campanha de pontos está ligada.</>,
              ]}
            />
            <p>Toque no nome de um barbeiro para abrir a ficha dele, com histórico, medalhas e o link da tela dele.</p>
            <Abrir href="/v2/equipe">Abrir Equipe</Abrir>
          </Bloco>

          <Bloco secao={SECOES[5]}>
            <p>
              Cada barbeiro tem um link próprio (barbermeta.com.br/b2/…), sem senha. Os links ficam em <b>Configurações → Equipe</b> e em <b>Mais</b>. O link de sempre (/b/…) continua funcionando.
            </p>
            <Lista
              itens={[
                <><b>Início:</b> anel da meta, quanto falta por dia, posição no ranking, sequência no ritmo e prêmio.</>,
                <><b>Feedbacks</b> dos clientes e <b>Recados</b> que você manda.</>,
                <><b>Lançar:</b> aparece quando o barbeiro lança o próprio dia.</>,
                <><b>Mais:</b> regras da casa, conferência, meta dos sonhos e retrospectiva.</>,
              ]}
            />
            <p>
              O que um barbeiro vê dos colegas depende do que você escolheu em <b>Configurações → Operação → Quem vê o ranking</b>.
            </p>
          </Bloco>

          <Bloco secao={SECOES[6]}>
            <p>Faça perguntas sobre a barbearia em palavras simples, como &quot;quem mais cresceu este mês?&quot; ou &quot;quanto falta para a casa bater o ouro?&quot;. A resposta usa os números que você lançou e diz de onde veio cada um.</p>
            <p>Tem perguntas prontas para tocar e o limite é de 10 perguntas por dia.</p>
            <Abrir href="/v2/pergunte">Abrir Pergunte</Abrir>
          </Bloco>

          <Bloco secao={SECOES[7]}>
            <p>O Controle Financeiro faz parte do <b>Plus</b> e abre aqui dentro, no menu (ou em Mais → Negócio).</p>
            <Lista
              itens={[
                <><b>Empresa e Pessoal:</b> o dinheiro da barbearia e o seu ficam separados. A troca fica no topo.</>,
                <><b>A pagar e A receber:</b> conta única, fixa (repete todo mês) ou parcelada, com o dia do vencimento. Marcar como paga tira o valor do caixa escolhido.</>,
                <><b>Colaboradores:</b> salário fixo ou comissão. O botão de importar traz a comissão que você já lançou no BarberMeta; o Financeiro não calcula comissão. Dá para lançar vales e bônus e gerar o comprovante de cada um.</>,
                <><b>Caixa:</b> onde está o dinheiro (banco, dinheiro, Pix) e quanto tem em cada um.</>,
                <><b>Visão geral:</b> o que já entrou e saiu no mês e quanto deve sobrar.</>,
              ]}
            />
            <p>O seu login de sempre e o Admin 2 abrem o mesmo Financeiro. Evite mexer nos dois ao mesmo tempo, porque vale a última mudança salva.</p>
            <Abrir href="/v2/financeiro">Abrir Financeiro</Abrir>
          </Bloco>

          <Bloco secao={SECOES[8]}>
            <p>As vendas de extras e a rotina da equipe também moram no BarberMeta, no menu (ou em Mais → Campanha, vendas e rotina).</p>
            <Lista
              itens={[
                <><b>Turbo de Vendas:</b> o barbeiro toca &quot;vendi&quot; em cada extra (depilação, hidratação, produto). A venda entra e os pontos da campanha sobem na hora, sem lançar de novo na tela de pontos.</>,
                <><b>Sem contar em dobro:</b> se o barbeiro lançar os pontos na tela dele, a venda também entra. O número de pontos de um extra nunca passa do que foi vendido.</>,
                <><b>Relatório do sistema:</b> toda vez que você salva o arquivo do sistema no Lançar, o BarberMeta confere as vendas de extras de cada barbeiro, dia a dia. A que faltou tocar entra; a que foi marcada e não está no relatório sai. Os pontos acertam junto e cada um recebe o aviso no celular. As vendas de hoje só entram: o que sobrar hoje é conferido no próximo relatório.</>,
                <><b>Pontos do Turbo:</b> mostra em que serviço da campanha cada extra pontua. O BarberMeta acha pelo nome; se errar, você troca.</>,
                <><b>Tarefas:</b> a rotina da equipe (abrir, limpar, repor), com lembrete no celular de cada um e o placar do dia.</>,
              ]}
            />
            <Abrir href="/v2/extrafix/turbo">Abrir Pontos do Turbo</Abrir>
          </Bloco>

          <Bloco secao={SECOES[9]}>
            <p>Uma fila de WhatsApp com a mensagem pronta para cada cliente. Fica em Clientes → Mandar mensagem no WhatsApp (ou no menu, em Mensagens).</p>
            <Lista
              itens={[
                <><b>Telefones:</b> exporte a lista de clientes do seu sistema (Excel ou CSV, com nome e telefone) e suba em Mensagens. Pode subir de novo quando quiser: o mesmo telefone só atualiza.</>,
                <><b>Para quem mandar:</b> Sumidos (passaram do tempo de voltar, pelo ritmo de cada um), Novos que não voltaram, Candidatos ao clube e Campanha (todos, só o clube ou só os avulsos).</>,
                <><b>A fila:</b> escolha os clientes e ajuste o texto. Toque em Abrir no WhatsApp: a conversa abre com a mensagem pronta, você manda e volta para o próximo.</>,
                <><b>Cuidado com o número:</b> mande do WhatsApp da barbearia, uns 50 por dia no máximo, só para quem já é cliente. Quem recebeu fica 14 dias fora das listas, e quem pediu para sair não entra mais.</>,
                <><b>Resultado:</b> depois, suba o relatório dos dias seguintes. A fila mostra quantos voltaram em até 30 dias e quanto gastaram.</>,
              ]}
            />
            <Abrir href="/v2/clientes/mensagens">Abrir Mensagens</Abrir>
          </Bloco>

          <Bloco secao={SECOES[10]}>
            <p>Em <b>Mais</b> ficam as ferramentas que você não usa todo dia:</p>
            <Lista
              itens={[
                <><b>Placar da equipe:</b> meta, tarefas e vendas de cada barbeiro numa tabela só.</>,
                <><b>Rede:</b> compara as suas unidades.</>,
                <><b>Retrospectiva:</b> o mês e o ano em números, com imagem pronta para os stories.</>,
                <><b>Modo TV:</b> o ranking na TV da barbearia. Na TV, abra barbermeta.com.br/tv e digite o código em Mais → Modo TV. Por padrão a TV não mostra valores em R$.</>,
                <><b>Indique e ganhe:</b> indique outro dono e ganhe 1 ano de BarberMeta.</>,
              ]}
            />
            <Abrir href="/v2/mais">Abrir Mais</Abrir>
          </Bloco>

          <Bloco secao={SECOES[11]}>
            <p>Cada pessoa liga os avisos no próprio celular: você em <b>Mais</b>, o barbeiro na tela dele.</p>
            <Lista
              itens={[
                <><b>Você recebe:</b> quem está bem abaixo do ritmo entre o dia 10 e o 20, o diagnóstico da segunda e a retrospectiva do mês.</>,
                <><b>O barbeiro recebe:</b> quando bate uma faixa, o ritmo da manhã e a retrospectiva dele.</>,
                <><b>No iPhone:</b> antes, abra o site no Safari, toque em Compartilhar e em <b>Adicionar à Tela de Início</b>. Depois abra pelo ícone novo e ligue os avisos.</>,
              ]}
            />
          </Bloco>

          <Bloco secao={SECOES[12]}>
            <Lista
              itens={[
                <><b>Barbearia:</b> nome, cidade, cor e logo, e o <b>metal do visual</b> (ouro, platina, rubi, cobre, rosé, esmeralda, safira ou violeta). O metal troca na hora e vale para as suas telas, as dos barbeiros e a TV. Também dá para trocar em Mais, em Aparência.</>,
                <><b>Operação:</b> dias e horário de funcionamento, feriados e folgas no calendário, dia de fechamento do mês, dias de trabalho padrão, quem vê o ranking e o que aparece na tela do barbeiro.</>,
                <><b>Equipe:</b> cadastrar, editar nome e foto, dias de trabalho, desativar e reativar, e copiar o link de cada um.</>,
                <><b>Conta:</b> trocar a senha e sair.</>,
              ]}
            />
            <Abrir href="/v2/ajustes">Abrir Configurações</Abrir>
          </Bloco>

          <Bloco secao={SECOES[13]}>
            <div className="divide-y divide-b2-borda">
              {DUVIDAS.map((d) => (
                <details key={d.p} className="group py-1">
                  <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-3 font-semibold text-b2-texto [&::-webkit-details-marker]:hidden">
                    <span className="flex-1">{d.p}</span>
                    <Icone nome="seta" tamanho={16} className="shrink-0 text-b2-fraco transition-transform group-open:rotate-90" />
                  </summary>
                  <p className="pb-3">{d.r}</p>
                </details>
              ))}
            </div>
          </Bloco>

          <section className="b2-cartao flex flex-wrap items-center gap-3 p-5" aria-labelledby="t-suporte">
            <div className="min-w-0 flex-1">
              <h2 id="t-suporte" className="font-semibold">Ficou alguma dúvida?</h2>
              <p className="text-[13px] text-b2-suave">Fale com o suporte pelo WhatsApp.</p>
            </div>
            <a href={whatsappUrl('Olá! Tenho uma dúvida sobre o BarberMeta 2.0.')} target="_blank" rel="noopener noreferrer" className="b2-botao min-h-[44px]">
              <Icone nome="conversa" tamanho={18} />
              Chamar no WhatsApp
            </a>
          </section>
        </div>
      </div>
    </main>
  )
}
