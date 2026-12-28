# Como o Agenda Serviço funciona (Barbearia Demôi)

> Notas de engenharia reversa do painel do Agenda Serviço (agendas.link), feitas
> a partir de capturas do próprio painel da Demôi. Servem de base para o sistema
> de agendamento próprio. **Não** são a API deles (que não foi liberada) — é só o
> entendimento das **regras** do negócio, pra replicar o comportamento certo.
>
> Este arquivo registra o MODELO (regras e percentuais), não números de
> faturamento. Os valores reais ficam no painel do Agenda Serviço / BarberMeta.
>
> Marcações: ✅ = conferido com os números reais do painel · ❓ = a confirmar.

## 1. Visão geral

- Plataforma atual: **agendas.link**, link público `agendas.link/barbademoi`.
- Equipe: 8 barbeiros + **Carlos** (dono, também atende).
- Expediente: **08:30 às 19:00**. Blocos de "Almoço", "Reunião" e avulsos
  bloqueiam horários. Grade de 15 em 15 minutos.
- Cada barbeiro tem **turno e almoço próprios** (configuráveis). Tudo no Agenda
  Serviço é editável pelo dono: horários, serviços, planos, comissões e regras.
- O faturamento vem de **3 fontes**: Serviços, Produtos e Assinaturas (clube).

## 2. Comissão ✅

Conferido no centavo com o relatório de uma quinzena.

Cada fonte é dividida entre o **profissional** e a **casa**:

| Fonte | Profissional | Casa |
|---|---|---|
| **Serviço** (corte, barba avulsa…) | 50% | 50% |
| **Produto** (pomada, shampoo…) | 20% | 80% |
| **Assinatura / clube** (ver §3) | 50% | 50% |

- Os percentuais de serviço são **configuráveis por serviço** (a maioria em 50%,
  alguns em 0%). Abas de configuração: Comissões · Taxas · Serviços ·
  Planos/Pacotes, com "Herdar regra" e "Replicar" (aplicar a todos).
- O **dono (Carlos)** não tira comissão de funcionário: fica com **100%** do que
  ele mesmo produz.
- No relatório: **"Faturamento bruto"** = soma das 3 fontes; a linha de comissão
  é o que o profissional recebe; **"Saldos"** é a parte da casa (não é desconto
  de taxa — é o complemento da comissão). Ex.: no produto, profissional 20% +
  casa 80% = 100%.

Exemplo do modelo (números redondos, só pra ilustrar a conta):
serviços R$ 1.000 → R$ 500 pro profissional; produto R$ 100 → R$ 20; a fatia de
assinatura do mês (ver §3) também entra a 50%.

## 3. Clube / assinatura — "distribui por hora" ✅

Este é o ponto central e o mais importante pro sistema novo.

- O dinheiro do clube **não fica com quem vendeu a mensalidade**. Todo o valor
  recebido do clube no período vira um bolo.
- **Cada plano tem o seu próprio bolo e o seu próprio valor-hora** (descoberto em 27/12/2026; antes
  estas notas diziam que era um bolo só). Na aba "Assinaturas" do Relatório de lá, cada plano tem uma
  linha com os atendimentos e as horas de cada barbeiro:
  `parte do barbeiro = soma, em cada plano, de (recebido do plano ÷ horas do plano) × horas dele no plano`.
  As horas são as do tempo padrão (cabelo 30, barba 30, cabelo + barba 45 min). O atendimento conta no
  plano do **contrato do cliente**, não no serviço feito (assinante de cabelo + barba que faz só a barba
  conta no bolo do cabelo + barba). Conferido com a captura da aba de 14/12/2026: diferença máxima de
  menos de 1 centavo por barbeiro, e o bolo de cada plano é a soma das mensalidades daquele plano pagas no período.
  O atendimento conta no plano do **contrato do cliente**; serviço que não faz parte do plano dele não entra na
  divisão. O plano PAC aparece na parte do profissional, mas **não paga comissão** (só ele).
- **Aba Total × aba Assinaturas:** usam a mesma conta. Quando diferem, é porque algo foi finalizado entre a abertura
  de uma e da outra.
- **Estrutura da tela Relatório** (uma tabela por aba, última coluna = "Casa", que é a soma): Total tem as linhas
  `#servicoTotalTable`, `#produtoTotalTable`, `#assinaturaTotalTable`, `#totalCTotalTable`; Produtos tem
  `.produtoNameProduto` ("2 (R$ 30,00)"), `#produtoFaturamentoB` e `#produtoTotalC`; Assinaturas tem
  `.assinaturaNameAssinatura#<plano>` ("12 (7h15min)"), `#assinaturaFaturamentoB` e `#assinaturaTotalC`. Os rótulos
  das linhas ficam fora da tabela, na mesma ordem. O período está em `#data_inicio` e `#data_fim`.
- **Produto no Relatório de lá vem com o preço no nome** ("Pomada (R$ 30,00)"). Comparar sem o preço (054): a 053 comparava
  o nome inteiro e lançou de novo o que já existia.
- **Serviço sem nome** (apagado do cadastro de lá) entra no faturamento, mas não paga comissão. A comissão de produto é
  20% para todos, inclusive o dono. Por isso o total de comissão dos meses fechados vem do relatório (054).
- **"Casa" de lá não desconta as taxas de cartão**; o painel novo desconta e mostra também o valor antes das taxas.
- O sistema novo dividia tudo num bolo só até a migração 052: o total batia, mas a parte de cada
  barbeiro não. A 053 divide por plano. Nos meses fechados que vieram do relatório, a 050 usa a parte pronta do relatório.
- **Qual plano conta (conferido em 3 leituras):** o do contrato do próprio telefone do cliente lá. Telefone sem contrato não conta, mesmo que
  o serviço seja do clube; serviço fora do plano dele também não. No PAC só conta o serviço de valor zero. A 057 segue essa regra.
- Na conta de um bolo só, ele seria convertido num **valor por hora**:
  `valor_hora = total recebido do clube ÷ horas de clube atendidas`.
  (No período que observamos deu ~R$ 57/hora — mas o número muda a cada período.)
- O Agenda Serviço tem **duas contas** para o dinheiro do clube, e elas não dão o
  mesmo número:
  - **Relatório** (o que divide o valor do clube entre os barbeiros): soma as
    mensalidades pelo **dia em que foram pagas**, de qualquer vencimento. Uma
    mensalidade de novembro paga em dezembro conta em dezembro. Conferido ao
    centavo com o relatório parcial de dezembro/2026: o total de "Assinaturas" de
    lá é igual à soma dos pagamentos feitos naqueles dias. No sistema novo é a
    opção "Pelo dia do pagamento" (Configurações › Clube › Valor do clube de cada
    mês), que desde a migração 049 usa as mensalidades lançadas no painel em todo
    mês a partir da lista de assinantes.
  - **Tela Assinatura** ("Recebidos"): soma as cobranças com **vencimento** no
    período que já foram pagas. A mesma mensalidade de novembro paga em dezembro
    conta em novembro. No sistema novo é a opção "Pelo vencimento" (migração 047).
- No Relatório de lá, o dono também aparece como profissional e fica com uma parte
  do valor do clube quando atende assinante. No sistema novo, o que ele atender
  só entra na divisão se a comanda estiver no nome dele como profissional.
- "Horas de clube atendidas", lá, usam o **tempo padrão de cada serviço do clube**, o
  mesmo para todos os barbeiros (o tempo próprio de um barbeiro não muda a conta).
  Conferido em dezembro/2026 (o total bate ao minuto) e na divisão por barbeiro de
  setembro a novembro. O sistema novo faz a mesma conta desde a migração 048
  (opção em Configurações › Clube › Horas do clube; antes somava o tempo de cada
  barbeiro e mostrava mais horas para quem tem tempo maior cadastrado).
- O **sinal pago pelo site de lá** aparece na comanda já sem a taxa (cerca de 1%), e a
  comanda pode não ter nenhum pagamento lançado: o valor certo é o dos serviços.
- Produto vendido fora de comanda aparece no relatório de lá, mas não na leitura das
  comandas.
- No relatório de lá, a comanda em que o cliente paga a mensalidade na barbearia
  traz uma linha "assinatura" sem nome de serviço. Não é atendimento: não conta
  hora. Na importação do relatório (032) essas linhas entraram como "Serviço do
  clube" de 30 min; desde a 048 ficam fora das horas e dos atendimentos.
- Os quatro números da tela Assinatura (total, recebidos, a receber, vencidos) contam
  **todas** as linhas da lista do mês, inclusive as de contrato já excluído lá. A
  extensão 1.13.0 mostra esses números no fim da leitura, para conferir.
- Cada barbeiro recebe `valor_hora × horas de clube que ele atendeu`. Quem atende
  mais clube, leva uma fatia maior. Sobre essa fatia incide a comissão de 50%.
- Por isso, na agenda, os serviços de clube aparecem **R$ 0,00** no atendimento:
  o cliente já pagou a mensalidade; o rateio acontece depois, por hora.

### Planos do clube (preços públicos, no link de assinatura)

| Plano | Preço/mês | Visibilidade |
|---|---|---|
| Cabelo (ILIMITADO) | R$ 79,90 | Para todos |
| Barba (ILIMITADO) | R$ 84,90 | Para todos |
| Cabelo+Barba (ILIMITADO) | R$ 129,90 | Para todos |
| PAC. CABELO E BARBA CH | R$ 109,90 | Somente com link |

Serviços do clube: CABELO CLUBE, BARBA CLUBE, CABELO + BARBA CLUBE.

### Cobrança recorrente (AS Pay)

- Avisos automáticos por WhatsApp: **5 dias antes**, **no dia** do vencimento e
  quando o **cartão é recusado**. Mandam link de pagamento + opção de PIX.
- Painel de recebimento: recebidos / a receber / vencidos / inadimplentes /
  novos / encerrados.
- É a parte que, no sistema próprio, um dia seria feita por um gateway
  (ex.: Asaas). **Por ora a cobrança continua no Agenda Serviço.**
- No sistema novo, nos meses fechados que vieram do relatório de lá, a parte de cada
  profissional é a da coluna **Assinaturas** do relatório (migração 050), e não a conta
  refeita pelas horas do painel. Dá para voltar às horas em Configurações › Clube.

## 4. Regras de agendamento (Preferências) ✅

- **Cancelamento pelo cliente:** permitido, 0 min de antecedência.
- **Remarcação pelo cliente:** permitida, 0 min de antecedência.
- **Horários disponíveis:** mostrados sem antecedência mínima.
- Cliente consegue cancelar/remarcar sozinho pelo login dele (avulso ou
  assinante).

## 5. Produtos (referência)

Linha de produtos vendida no balcão (pomada, balm, body splash, shampoo,
leav-in, minoxidil etc.). Comissão do barbeiro em produto: **20%**.

## 6. O que o site próprio precisa resolver (observado)

1. **Reconhecer o cliente pelo WhatsApp** logo na entrada: assinante vê os
   serviços do plano dele; avulso segue o fluxo normal.
2. **Fechar a brecha do clube:** hoje o assinante com 2 agendamentos ativos
   consegue burlar marcando como "avulso". O site deve barrar: limite de **2
   agendamentos de clube por 7 dias** pelo telefone (DDD + 8 últimos dígitos,
   por causa de cadastros antigos sem o 9).
3. **Fila de espera:** hoje é feita **na mão** (anotações tipo "colocar depois
   das 19h"). O site automatiza: sem horário → cliente entra na fila → Carlos vê
   no painel interno e chama pelo WhatsApp.

## 7. Detalhes confirmados pelo Carlos ✅

- **Taxas:** cada **forma de pagamento** tem uma taxa % configurável (o custo da
  maquininha) — ex. vistos: ~0,99%, ~1,50%, ~2,50% (Pix costuma ser 0%).
  Cadastra em Relatório → Configurar → Taxas → "+ Forma de pagamento". No sistema
  próprio, essas taxas virão do gateway de pagamento que a gente adotar.
- **Horários/turnos por barbeiro:** cada barbeiro tem horário e almoço próprios;
  **todas** as configurações do Agenda Serviço são editáveis pelo dono.
- **Valor-hora do clube:** calculado pelo período selecionado — serve pro mês
  fechado **ou** pra qualquer intervalo. É sempre
  `recebido no período ÷ horas de clube no período` (não é um valor fixo).

## 8. Decisões de produto do site próprio (Carlos)

Regras que valem pro sistema novo, confirmadas pelo Carlos:

- **Clube não mostra opção de avulso.** Quando o número é reconhecido como
  assinante, o fluxo oferece **só os serviços do plano** dele. Se quiser algo a
  mais, usa **adicional** dentro do próprio serviço de clube (pago à parte) — não
  precisa (nem deve) cair no caminho de avulso. Isso também fecha a brecha do §6.2
  pela própria interface.
- **Todas as travas e regras são configuráveis pelo dono.** Nada de valor
  "chumbado" no código. Precisa de painel de configuração pra, no mínimo:
  limite de agendamentos de clube por período (hoje 2 / 7 dias) e a janela;
  antecedência mínima pra marcar, cancelar e remarcar;
  fila de espera ligada/desligada; horário de funcionamento e almoço por barbeiro;
  serviços, durações e preços; adicionais permitidos; planos e quais serviços cada
  plano libera. (O Agenda Serviço já deixa tudo editável — o site tem que manter
  essa liberdade.)
- **Pagamento fica pro final.** Enquanto o site não cobra, a cobrança segue no
  Agenda Serviço. Gateway candidato: **Asaas** (mesma engine de recorrência que o
  Agenda Serviço usa).

### Protótipo clicável (demonstração)

- Local: `site-agendamento/prototipo/index.html` — HTML único, mobile-first, sem
  back-end. Dados de exemplo embutidos só pra sentir o fluxo; **não marca nada de
  verdade**.
- Fluxo das telas: WhatsApp → reconhece Clube/avulso → serviço (+adicional só no
  clube) → barbeiro → horário (com os ocupados riscados) → confere → agendado; e o
  caminho de **fila de espera** quando não há horário.
- **Visual (decidido com o Carlos):** acabamento premium — degradês sutis, toques
  metálicos (grafite/prata, dentro da paleta), títulos em **CAIXA ALTA** (Inter
  ExtraBold), texto enxuto, e **espaço marcado pra fotos** (barbearia, serviços e
  barbeiros, com selo de câmera). Segue o manual: fundo preto **ou** branco,
  vermelho como destaque, **azul só nas listras** da logo.
- **Tema oficial: escuro** (decidido pelo Carlos). O botão de alternar foi
  removido pra deixar a experiência limpa; a versão clara (e o toggle) ficam
  guardados no histórico do Git, caso um dia queira retomar.
- É protótipo de interface, não de integração. A ligação real com a agenda e o
  BarberMeta (Supabase) vem depois, em módulo separado.

## Serviços de um horário em aberto

A linha da agenda só diz "2 serviços". Ao abrir um horário em aberto, a tela pede `getComanda.ajax.php` (POST
`id_agendamento` e `data`) e recebe `data[0]` com `nome_cliente`, `telefone`, `horario_inicio`, `horario_fim` e
`comanda[]` (`nome`, `valor`, `tipo`). A extensão (1.16.0) usa a mesma leitura, sem abrir nada na tela.
