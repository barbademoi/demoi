# BarberMeta 2.0 · ideias guardadas

Conversa de dezembro de 2026. Nada disto está no ar. O plano é ligar tudo **só no login do admin** primeiro, usar no dia a dia, melhorar e só depois vender, por **assinatura mensal**, para quem já usa.

## Como vamos lançar

1. **Só o admin vê.** Tudo do 2.0 fica atrás de uma trava por login (mesmo esquema da allowlist do preview da Reunião e da Brindoleta). Nenhum assinante vê nada até a gente decidir.
2. **Rebranding junto.** O visual novo entra no mesmo pacote. O 2.0 tem que parecer outro sistema: mais bonito, mais rápido e pensado para o celular.
3. **Assinatura mensal.** Hoje a base é quase toda vitalícia, com uma parte anual. O 2.0 é o motivo para migrar para o mensal: ele precisa resolver uma dor que o 1.0 não resolve.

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
- **Temporadas da equipe.** Ciclos de 4 a 6 semanas com tema, placar zerado e prêmio no fim. Renova o interesse.
- **Comemoração automática no celular.** Bateu a meta, recorde do mês ou sequência: aviso na hora para o barbeiro e para o dono.
- **Meta dos sonhos.** O barbeiro escolhe um objetivo pessoal (moto, viagem, curso) com valor. A projeção que já existe mostra quanto falta e em quantos meses ele chega, no ritmo atual.
- **Retrospectiva para compartilhar ("Wrapped").** Fim do mês e fim do ano, em imagem pronta para os stories: recorde, evolução, melhor semana. Cada post é propaganda do BarberMeta.
- **Diagnóstico semanal com IA.** Toda segunda: 3 fatos da semana e 1 ação. Curto, no celular.
- **Saúde do clube de assinatura.** Lançamento mensal simples: quantos assinantes, quantos entraram, quantos saíram e o valor. Mostra a tendência e o alerta de queda.
- **Ticket médio por barbeiro.** Quem atende muito e vende pouco, e quem vende bem e atende pouco.
- QR Code e dados de cliente ficam de fora: quase não usamos QR, e os dados dos clientes já moram no sistema de gestão.

## Rebranding

- Fontes, cores, gráficos e ícones novos. Hoje o gráfico, as fontes e as cores estão simples demais e não parecem feitos por um time de produto.
- Base: a marca nova (símbolo B com o anel dourado, já no ar), espresso e latão, um dourado de destaque (#F0B429) e números grandes e legíveis.
- **Celular primeiro.** O dono abre o BarberMeta no celular, entre um cliente e outro.
- **Velocidade.** Telas que abrem na hora (dados em cache, carregamento por partes), sem tela branca.
- Gráficos com um padrão só: cores fixas por série, rótulos diretos, toque para ver o valor e modo escuro de verdade.

## Ideias novas da pesquisa (para conversar)

- **Ritmo do dia.** De manhã, cada barbeiro recebe quanto falta para a meta dividido pelos dias de trabalho que restam: "faltam R$ 1.240, são R$ 113 por dia". Meta grande vira meta do dia.
- **Alerta de ritmo.** No dia 10, quem está 20% abaixo do ritmo gera um aviso para o dono, com uma sugestão de conversa. Hoje o dono só descobre no fim do mês.
- **Modo TV.** Ranking e conquistas numa TV da barbearia (navegador da smart TV), com animação a cada lançamento. A equipe vê o placar o dia todo.
- **Simulador "e se".** "Se cada barbeiro vender mais 1 produto por dia, a barbearia fatura mais R$ X no mês." Simula faturamento, nunca comissão.
- **Mesmo mês do ano passado.** Comparação automática para quem já tem 12 meses de histórico.
- **Níveis do barbeiro.** Júnior, pleno e sênior pela constância em bater a meta. Dá plano de carreira sem o dono precisar montar.
- **Indique e ganhe entre donos.** Quem indica outra barbearia ganha 1 mês. Cresce pela confiança entre donos.
- **Depoimentos dentro do app** (já no ar desde dez/2026: Depoimento premiado). Os 10 melhores alimentam as páginas de venda do 2.0.

## Riscos para resolver antes do 2.0

- **Feedback Premiado e o Google.** Hoje o cliente só é levado para avaliar no Google se der a nota mínima ou mais (`app/c/[slug]/actions.ts`). Filtrar quem vai para o Google pela nota ("review gating") vai contra as regras do Google e pode derrubar avaliações. Antes de lançar o 2.0: oferecer o Google para todos, ou tirar a escolha pela nota.
- **Confiança nos números.** Qualquer automação de lançamento tem que mostrar de onde veio cada número e deixar o dono conferir antes de valer.
