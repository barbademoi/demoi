# BarberMeta 2.0 · ideias guardadas

Conversa de dezembro de 2026. Nada disto está no ar. O plano é ligar tudo **só no login do admin** primeiro, usar no dia a dia, melhorar e só depois vender, por **assinatura mensal**, para quem já usa.

## Como vamos lançar

1. **Só o admin vê.** Tudo do 2.0 fica atrás de uma trava por login (mesmo esquema da allowlist do preview da Reunião e da Brindoleta). Nenhum assinante vê nada até a gente decidir.
2. **Rebranding junto.** O visual novo entra no mesmo pacote. O 2.0 tem que parecer outro sistema: mais bonito, mais rápido e pensado para o celular.
3. **Assinatura mensal.** Hoje a base é quase toda vitalícia, com uma parte anual. O 2.0 é o motivo para migrar para o mensal: ele precisa resolver uma dor que o 1.0 não resolve. **Decisão (12/12/2026):** quem assinar o 2.0 leva também o Tarefix, o Extrafix e todas as ferramentas novas que forem lançadas.

## A maior dor: lançar os números todo dia (deixada para depois)

O que o dono mais reclama é ter que alimentar o sistema, e isso pesa mais em quem tem muitos barbeiros. A ideia de uma IA que entra no sistema de gestão e lança sozinha ficou **parada**, mas as decisões já tomadas ficam aqui:

- **O BarberMeta nunca calcula comissão.** Ele só copia, ou soma as partes, do número que o sistema de gestão já mostra. Cada sistema tem a sua divisão do "pote" da assinatura e o dono confia nesse número. Se o BarberMeta calcular outro, vira confusão.
- **Cada sistema é diferente:**
  - **Agenda Serviço** (o nosso): já entrega tudo junto, dia a dia (avulso, produto e assinatura, com a comissão).
  - **AppBarber**: mostra as partes separadas, e a parte da assinatura aparece durante o mês. Dá para somar.
  - **Cash Barber**: a parte da assinatura só aparece no fim do mês. Durante o mês, só avulso e produto.
- **Começar pelo Agenda Serviço** (é o nosso e o mais fácil), depois um sistema por vez, cada um com a sua "receita" de onde tirar cada número.
- **O difícil não é a IA, é o passo a passo do usuário.** Explicar para cada dono, em cada sistema, como mandar o relatório é o que trava. Qualquer solução tem que ser de um toque: foto ou print do relatório, arquivo exportado, ou e-mail encaminhado.
- **Custo de IA por barbearia** (preços de dez/2026, por milhão de tokens): Haiku US$ 0,10 de entrada e US$ 0,50 de saída; Sonnet US$ 2 e US$ 10; Opus US$ 4 e US$ 20. Ler um print de relatório por dia com o Haiku sai a centavos por mês por barbearia. O custo não é o problema.
- Base atual para as contas: 657 barbearias, 173 lançaram nos últimos 30 dias, 4,8 barbeiros em média, cerca de 11 dias com lançamento por mês.

## Funcionalidades do 2.0 (todas aprovadas para testar no login do admin)

- **Comparativo entre barbearias.** "Sua barbearia está entre as 20% que mais vendem produto por atendimento." Anônimo, por faixa de tamanho da equipe.
- **Missões, sequências e ranking de quem mais evoluiu.** Não só quem fatura mais: quem mais cresceu contra ele mesmo. Dá chance para o barbeiro novo.
- **Temporadas da equipe.** *Cortado em dez/2026.* Ciclos de 4 a 6 semanas com tema, placar zerado e prêmio no fim. Renova o interesse.
- **Comemoração automática no celular.** Bateu a meta, recorde do mês ou sequência: aviso na hora para o barbeiro e para o dono.
- **Meta dos sonhos.** O barbeiro escolhe um objetivo pessoal (moto, viagem, curso) com valor. A projeção que já existe mostra quanto falta e em quantos meses ele chega, no ritmo atual.
- **Retrospectiva para compartilhar ("Wrapped").** Fim do mês e fim do ano, em imagem pronta para os stories: recorde, evolução, melhor semana. Cada post é propaganda do BarberMeta.
- **Diagnóstico semanal com IA.** Toda segunda: 3 fatos da semana e 1 ação. Curto, no celular.
- **Saúde do clube de assinatura.** *Cortado em dez/2026.* Lançamento mensal simples: quantos assinantes, quantos entraram, quantos saíram e o valor. Mostra a tendência e o alerta de queda.
- **Ticket médio por barbeiro.** Quem atende muito e vende pouco, e quem vende bem e atende pouco.
- QR Code e dados de cliente ficam de fora: quase não usamos QR, e os dados dos clientes já moram no sistema de gestão.

## Rebranding

- Fontes, cores, gráficos e ícones novos. Hoje o gráfico, as fontes e as cores estão simples demais e não parecem feitos por um time de produto.
- Base: a marca nova (símbolo B com o anel dourado, já no ar), espresso e latão, um dourado de destaque (#F0B429) e números grandes e legíveis.
- **Celular primeiro.** O dono abre o BarberMeta no celular, entre um cliente e outro.
- **Velocidade.** Telas que abrem na hora (dados em cache, carregamento por partes), sem tela branca.
- Gráficos com um padrão só: cores fixas por série, rótulos diretos, toque para ver o valor e modo escuro de verdade.
- **Visual premium (dez/2026, no ar):** fundo grafite, cartões com fio de luz no topo, metal polido nos números grandes, botões e barras, e os três anéis de volta (mês, hoje e equipe no ritmo; no barbeiro: mês, hoje e ritmo). Letra dos títulos: Urbanist.
- **Metal escolhido pelo dono:** ouro, platina, rubi, cobre, rosé, esmeralda, safira ou violeta (`bm2_barbearias.metal`, `lib/bm2/metal.ts`). Vale para o dono, os barbeiros e a TV. Os anéis 2 e 3 usam metais escuros que combinam com o escolhido.

## Ideias novas da pesquisa (para conversar)

- **Ritmo do dia.** De manhã, cada barbeiro recebe quanto falta para a meta dividido pelos dias de trabalho que restam: "faltam R$ 1.240, são R$ 113 por dia". Meta grande vira meta do dia.
- **Alerta de ritmo.** No dia 10, quem está 20% abaixo do ritmo gera um aviso para o dono, com uma sugestão de conversa. Hoje o dono só descobre no fim do mês.
- **Modo TV.** Ranking e conquistas numa TV da barbearia (navegador da smart TV), com animação a cada lançamento. A equipe vê o placar o dia todo.
- **Simulador "e se".** "Se cada barbeiro vender mais 1 produto por dia, a barbearia fatura mais R$ X no mês." Simula faturamento, nunca comissão.
- **Mesmo mês do ano passado.** Comparação automática para quem já tem 12 meses de histórico.
- **Níveis do barbeiro.** Júnior, pleno e sênior pela constância em bater a meta. Dá plano de carreira sem o dono precisar montar.
- **Indique e ganhe entre donos.** Quem indica outra barbearia ganha 1 mês. Cresce pela confiança entre donos.
- **Depoimentos dentro do app** (já no ar desde dez/2026: Depoimento premiado). Os 10 melhores alimentam as páginas de venda do 2.0.

## Ideias novas da pesquisa de 09/12

- **Lançar falando ou por foto do caderno.** O dono fala "Pedro 820, Rafael 640…" ou fotografa o caderno, ou o fechamento do caixa, e a IA preenche o lançamento para ele conferir e salvar. Ataca a maior dor sem depender de cada sistema de gestão. Continua valendo a regra: só os números que o dono passou, nunca cálculo de comissão.
- **Pergunte ao BarberMeta.** O dono pergunta em português ("quem mais cresceu em produto este mês?") e a IA responde com os números e de onde eles vieram. É o que os sistemas grandes de salão estão lançando.
- **Onde está escapando dinheiro.** A IA aponta a diferença em reais: "o Lucas vende metade do produto por atendimento da equipe, são uns R$ 900 por mês".
- **Produto por atendimento** como indicador fixo, por barbeiro. Referências de fornecedores (só para ter noção): salão saudável vende em produto de 10% a 15% do que fatura em serviço, e a maioria fica entre 4% e 6%.
- **Placar único dos 3 apps.** Meta do BarberMeta, tarefas do Tarefix e vendas do Extrafix somando pontos num placar só, valendo também o comportamento (lançou em dia, fez as tarefas, ofereceu produto), não só o faturamento.
- **Elogio entre colegas ("salve").** *Cortado em dez/2026.* Cada barbeiro manda até 3 por semana para um colega, com o motivo. Pesquisa de RH (Strategic HR Review, 2024) liga o reconhecimento entre colegas a mais engajamento.
- **Loja de prêmios.** *Cortado em dez/2026.* Pontos trocados por prêmios que o dono escolhe (folga, produto, curso, giro na Brindoleta). Ponto que não troca por nada frustra mais do que motiva.
- **Termômetro da equipe.** *Cortado em dez/2026.* Uma pergunta por mês, de um toque e anônima ("como foi o seu mês?"), para avisar o dono cedo de quem pode estar querendo sair. Trocar barbeiro é o custo mais caro da barbearia.
- **Meta sugerida do mês.** O BarberMeta sugere a meta de cada barbeiro pelo histórico e pela época do ano (dezembro forte, janeiro fraco). O dono só ajusta.
- **Visão da rede.** Para quem tem unidades: ranking entre as unidades e a soma da rede numa tela.
- **Ranking do clube por barbeiro.** Quem mais vende assinatura, ligado ao "+1 assinante" do Extrafix.

## Rebranding: exemplo

Exemplo visual em `docs/ideias/rebranding/` (é ilustração, não tela do app):

- `guia.webp`: cores, letras, botões e selos.
- `dono.webp`: a tela Hoje do dono (faturamento com o ritmo do dia, projeção, botão de lançar, semana em 1 minuto com IA, gráfico do mês contra o ritmo da meta, equipe, ticket, produto por corte, clube e temporada).
- `barbeiro.webp`: a tela do barbeiro (anel da meta, quanto falta por dia, rival, sequência, meta dos sonhos, missões e conquistas).
- `story.webp`: a retrospectiva do ano pronta para os stories.
- `exemplo.html`: o mesmo exemplo para abrir no navegador.

Escolhas: fundo espresso, ouro só para ação e marca, um ouro um pouco mais escuro nos gráficos, verde só para "bateu/subiu", laranja só para atenção. Títulos e números em Bricolage Grotesque, textos em Inter. A meta dos sonhos usa o que o barbeiro guarda e o bônus que o dono definiu, nunca comissão calculada.

## Riscos para resolver antes do 2.0

- **Feedback Premiado e o Google.** Hoje o cliente só é levado para avaliar no Google se der a nota mínima ou mais (`app/c/[slug]/actions.ts`). Filtrar quem vai para o Google pela nota ("review gating") vai contra as regras do Google e pode derrubar avaliações. Antes de lançar o 2.0: oferecer o Google para todos, ou tirar a escolha pela nota.
- **Confiança nos números.** Qualquer automação de lançamento tem que mostrar de onde veio cada número e deixar o dono conferir antes de valer.

## Andamento

- **Fase 1 (no ar):** login Admin 2, telas Hoje, Lançar, Equipe, Metas e Mais, e a tela nova do barbeiro (/b2).
- **Fase 2 (no ar):**
  - Lançar falando, pelo sistema (print da tela ou o arquivo que ele exporta: Excel, CSV ou PDF) ou digitando. A IA só copia números e o dono confere antes de salvar. (A foto do caderno saiu em dezembro: o print do sistema é mais confiável e mais barato de ler.)
  - Pergunte ao BarberMeta.
  - Modo TV.
  - Níveis e missões.
  - Retrospectiva do mês e do ano, com imagem para os stories.
  - Avisos no celular do 2.0: faixa batida, ritmo da manhã, alerta de ritmo e retrospectiva pronta.
- **Limites da IA:** 10 leituras e 10 perguntas por dia por barbearia (eram 40). O modelo padrão é o Claude Haiku 5.5 desde 10/12 (antes Sonnet 5.5, e antes Opus 5.5) e se troca pela variável BM2_MODELO_IA. Gasto real medido no Sonnet: R$ 0,11 por print, R$ 0,09 por pergunta, R$ 0,08 por diagnóstico; no Haiku a estimativa é menos de R$ 0,01 cada.
- **Fase 2, segunda parte (no ar):**
  - TV por código: a TV abre barbermeta.com.br/tv, mostra um código e um QR, e o dono conecta pelo celular em Mais → Modo TV. A TV lembra depois.
  - Botão Transmitir para Chromecast, só no Chrome do computador.
  - Modo TV com mais informação: gráfico do mês, quem está no ritmo, quem subiu hoje, sequências e letreiro.
  - Retrospectiva com dia a dia, melhor semana, dia mais forte, pódio, metas, últimos 6 meses e comparação com o ano anterior.
  - Imagens dos stories com números, barras e pódio.
  - Medalhas do barbeiro e temas prontos no Pergunte.

## Fase 3 (no ar)

- **Meta dos sonhos:** o barbeiro escolhe o que quer juntar e quanto guarda por mês. O dono vê e pode deixar um recado ou o bônus que ele define. Nada calcula comissão.
- **Temporadas:** *Cortado em dez/2026.* Desafio de 2 a 4 semanas, por valor ou por evolução, com prêmio e ranking próprio.
- **Diagnóstico da semana:** toda segunda às 9h05, 3 fatos e 1 ação. Usa a IA e, se ela falhar, as regras. Avisa o dono no celular.
- **Saúde do clube:** *Cortado em dez/2026.* Cadastro dos assinantes, quem está há 30 dias sem vir e quem cancelou.
- **Ticket e produto:** aba Ticket na Equipe, com quanto cada um ganharia subindo o ticket ao da equipe e os produtos por atendimento (do Extrafix).
- **Ano passado:** o mesmo mês do ano anterior no Hoje e no Metas, comparando só números do mesmo tipo.
- **Meta sugerida:** para o mês que vem, a partir dos últimos 3 meses e do mesmo mês do ano passado.
- **Lançar pelo sistema:** print da tela ou o arquivo exportado (Excel .xlsx, CSV ou PDF, até 3 MB e umas 150 páginas). O servidor tira o texto do arquivo (PDF com texto pelo `unpdf`, sem limite de 15 páginas; PDF escaneado só até 15 páginas). O dono confere antes de salvar. Um arquivo conta como 1 leitura no limite de 10 por dia (tipo `ler_arquivo` em bm2_ia_uso).
  - **Arquivo curto** (até 250 linhas): vai para a IA como texto numa leitura só.
  - **Relatório longo, uma linha por atendimento (30+ páginas):** a "receita" diz onde fica cada coluna (data, hora, profissional, item, valor, comissão, cliente). Primeiro ela sai do próprio cabeçalho da tabela, sem IA ("Data | Hora | Valor | Serviço | Cliente"); cada cabeçalho vira um formato (a Agenda Serviço tem a tabela de serviços com 6 colunas e a de produtos com 5). Só se o cabeçalho não servir a IA olha uma amostra. O título "Serviços"/"Produtos" decide o tipo das linhas; se o relatório não diz, uma chamada curta separa os itens. O código lê todas as linhas e soma (`lib/bm2/arquivoReceita.ts`). Atendimentos = visitas diferentes (hora + cliente), contando a do clube que vem sem valor ("assinatura" ou R$ 0,00); produto vendido não conta. Testado com o relatório real da Agenda Serviço (34 páginas) e com dois de 42 páginas: bateu ao centavo, sem nenhuma chamada de IA.
  - **Quadro de resumo do PDF** (`lib/bm2/arquivoResumo.ts`): o começo do relatório da Agenda Serviço tem um quadro deitado (um profissional por coluna) com serviços, produtos, assinaturas, rendimento bruto e comissões. O valor quebra em duas linhas ("R$" em cima, o número embaixo), então ele é lido pela posição de cada pedaço na página. É o único lugar com a receita das assinaturas, então o faturamento de cada um sai dele: rendimento bruto (ou serviços + assinaturas, sem os produtos) e a comissão que o quadro mostra. Vale mais que a soma das linhas. Em planilha (Excel, CSV, "Excel" de página da web) o mesmo quadro é lido pelas células, deitado ou em pé; coluna de porcentagem ("Comissão (%)") é ignorada.
  - **Arquivo curto (até 250 linhas):** também passa primeiro pelo cabeçalho da tabela, e o código soma. Se for só o resumo por profissional, os números saem do quadro. A IA só lê o texto inteiro quando nenhum dos dois serve.
  - **Excel:** data e hora em célula de data viram "DD/MM/AAAA HH:MM" (antes chegavam como número de série, 46357), e valores como 45.000000001 são arredondados. No cabeçalho, "Total" vale mais que "Valor unit."; "Vendedor" e "Responsável" contam como profissional.
  - **Relatório de comissões do AppBarber** (testado com um real, set/2026, 12 páginas): a coluna "Valor a receber" é a comissão de cada linha (o corte aparece como R$ 18), não o preço. Quando o começo do relatório fala em comissão, "Valor a receber"/"Repasse" vira a coluna de comissão e o faturamento fica em branco (o relatório não traz o preço). A primeira coluna vale; "líquido" e "descontado" (sem as taxas do cartão) não. Seções Gorjetas, Vales/Adiantamentos, Comandas de consumo (o que o profissional consumiu), Descontos, Deduções, Bonificações e Remunerações não entram. No PDF, Cliente e Pagamento às vezes grudam numa célula só; a linha entra assim mesmo (data e valor conferem). O rodapé (TOTAIS, Formas de pagamento, Saldo) e o "TOTAL DESCONTADO" que quebra para a linha de baixo não contam como linha perdida. Resultado: Davi R$ 2.777,50 (serviços 2.682,70 + produtos 94,80) e Felipe Rodrigues R$ 518,60, batendo com o total do relatório, sem IA.
  - **Testes de formato** (arquivos inventados, bateram ao centavo sem IA): Agenda em .xlsx e em CSV com quadro deitado, PDF com quadro em pé, lista corrida .xlsx com "Data/Hora | Valor unit. | Total | Comissão (%) | Comissão (R$)", "Excel" HTML, planilha com duas abas, CSV com data 2026-12-01 e ponto decimal, planilha só com o resumo. Não lê: .xls antigo de verdade (binário) e PDF escaneado com mais de 15 páginas. Relatório real só foi testado o da Agenda Serviço.
  - **Quando a receita não serve** (linhas sem colunas fixas ou menos de 95% das linhas com valor lidas), cai na leitura em partes: o arquivo é cortado em pedaços de ~170 linhas, a tela manda cada um para `/api/bm2/ler-parte` (3 por vez), a IA copia os valores e o código soma (`lib/bm2/arquivoPartes.ts`). Custa uns R$ 0,03 por pedaço (uns R$ 0,30 num arquivo de 40 páginas), com teto de 200 pedaços por dia (tipo `ler_parte`). No teste, a lista corrida errou 2 de 6 pedaços (produto contado como serviço, linha pulada): por isso a receita vem primeiro.
  - **O que o arquivo longo traz a mais:** resumo por barbeiro (serviços, produtos, assinaturas, número de serviços, ticket e dias com movimento), a opção de somar ou não os produtos no faturamento, quem aparece no relatório e não está na equipe, e a curva do mês: ao salvar, o acumulado de cada dia vai para a foto do dia (`lancamentos_diarios`), só subindo e só dentro do mês.
- **Placar dos 3 apps:** BarberMeta, Tarefix e Extrafix numa tabela só, com o vínculo de cada barbeiro.
- **Elogio e termômetro (clima da equipe):** *Cortado em dez/2026.* O barbeiro elogia um colega e responde "como foi sua semana". O dono só vê a média, com 3 respostas ou mais.
- **Loja de prêmios:** *Cortado em dez/2026.* O dono cadastra prêmios em pontos, o barbeiro pede e o dono entrega ou recusa.
- **Rede:** comparação entre as unidades de quem tem mais de uma.
- **Indique e ganhe:** link do dono. Cada compra pelo link aparece na Central, e o prêmio (1 ano de BarberMeta) é dado com um toque. Não vale para quem já é vitalício.
- **Feedback Premiado:** o Google agora é oferecido para todos os clientes, com qualquer nota.
- **Liberar o 2.0:** na Central, pelo e-mail do dono, sem preço por enquanto.
- **Tela do barbeiro (/b2):** menu de baixo com Lançar o dia, Conferência, Regras, Feedbacks, Recados, Brindoleta e Meta dos sonhos. (Elogiar e Loja saíram com o corte de dez/2026.)
- **Ficou de fora:** o botão de transmitir no celular. Precisa registrar um app pago no Google Cast e não funciona no iPhone.

## Cortado em dez/2026

O dono do produto decidiu tirar quatro funcionalidades da fase 3. Saíram das telas (dono e barbeiro), dos menus, do guia Como usar, das ações do servidor e das leituras; nenhum aviso, rotina agendada ou prompt da IA lê essas tabelas. As tabelas continuam no banco, sem uso (nada foi apagado).

- **Temporadas** (`bm2_temporadas`): o desafio de 2 a 4 semanas, a tela /v2/temporadas e o cartão no Hoje e na tela do barbeiro.
- **Loja de prêmios** (`bm2_loja_premios`, `bm2_resgates`): /v2/loja, /b2/…/loja e o número de pedidos esperando no Mais.
- **Clima da equipe** (`bm2_elogios`, `bm2_termometro`): /v2/clima, /b2/…/elogiar, a pergunta "como foi sua semana", os elogios na tela do barbeiro e na ficha do barbeiro.
- **Saúde do clube** (`bm2_clube`): /v2/clube. A pergunta "Tem clube de assinatura?" das Configurações (`tem_assinatura`, do painel de sempre) continua.

## Para usar sem o painel de sempre (no ar desde 10/12)

- **Computador:** menu fixo à esquerda (Hoje, Equipe, Metas, Pergunte, Mais ferramentas e "Sua barbearia") e telas em duas colunas a partir de 1024 px. No celular continua o menu de baixo.
- **Cadastrar metas no 2.0** (/v2/metas/editar): mês atual ou os próximos, o que a meta conta (faturamento, comissão ou os dois), bronze/prata/ouro da casa e de cada barbeiro, prêmios, "mesma meta para todos", copiar do mês anterior e usar a meta sugerida. Grava pela mesma ação do 1.0 (`salvarMetas`) e mantém o faturamento acumulado. Antes, todo botão de metas do 2.0 levava para /dashboard/metas, que não existe.
- **Configurações** (/v2/ajustes): Barbearia (nome, cidade, cor e logo), Operação (dias que abre, horário, folgas e feriados no calendário, dia de fechamento, dias padrão, evolução mínima, modalidade, clube, quem vê o ranking, ticket e faturamento na tela do barbeiro), Equipe (cadastrar, editar nome e foto, dias, desativar e reativar, copiar o link /b2) e Conta (senha e sair). Usa as ações do 1.0; apagar de vez continua só no 1.0.
- **Primeiros passos** (/v2/comecar e cartão no Hoje): 7 passos (dados, operação, equipe, metas do mês, primeiro lançamento, links, avisos). Os automáticos se marcam sozinhos; operação e links o dono marca. O cartão pode ser escondido. Coluna `bm2_barbearias.passos` (jsonb).
- **Como usar** (/v2/como-usar): guia de cada tela, com índice fixo no computador e dúvidas comuns.
