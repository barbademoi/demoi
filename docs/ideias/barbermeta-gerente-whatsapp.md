# BarberMeta novo: o gerente da barbearia no WhatsApp

Plano fechado em dezembro de 2026, numa conversa de estratégia.

**Situação (12/12/2026):** as 6 fases estão no ar dentro do app (caixa Gerente do
dono em /v2/gerente, Mensagens do barbeiro no link /b2 e avisos no celular), nos
PRs #387 a #392, mais o raio-x grátis em /raio-x. O WhatsApp entra depois, como
atualização: as mensagens já ficam guardadas sem depender do canal.
Exemplo navegável (privado): https://claude.ai/artifact/7fZVhhRbufPZhTftDMbMii

## A promessa

**Você não lança nada.** O BarberMeta lê os relatórios do sistema de gestão,
monta as metas e a campanha sozinho e fala todo dia com o dono e com cada barbeiro
pelo WhatsApp. O app fica só para quem quiser ver os detalhes.

Maior dor que o produto ataca: **equipe que não bate meta**.

## O que já está decidido

| Tema | Decisão |
|---|---|
| Onde o dono usa | Tudo pelo WhatsApp: resumo, alertas, perguntas por texto ou áudio e aprovação com um toque. |
| Barbeiro | Não lança nada. Recebe os pontos toda manhã pelo WhatsApp e usa o link só para ver. |
| De onde vêm os números | Dos relatórios do sistema de gestão. A coleta automática fica para depois: robô na nuvem para quem não bloqueia, app no iPhone para quem bloqueia e arquivo mandado no WhatsApp como plano B. |
| Clientes | Nome e telefone ficam guardados, com termo de uso (LGPD), só para a barbearia usar. |
| Mensagens para clientes | Saem do celular do barbeiro, com o texto pronto. Assim não há custo nem risco para o número do BarberMeta. |
| Contas e IA | O código calcula e confere com o total do relatório. A IA explica e sugere. **A comissão nunca é calculada**: vale o que o sistema mostra. |
| Preço | Fica para depois do piloto. O dono pagaria de R$ 60 a R$ 99 por mês, e o custo deve ficar abaixo de R$ 30 por barbearia. |
| O que a assinatura inclui | **O BarberMeta 2.0 por assinatura mensal leva junto o Tarefix, o Extrafix e todas as ferramentas que forem lançadas depois**, sem pagar a mais. Quando a assinatura mensal for montada, a liberação dos 3 apps entra junto com ela (hoje cada app ainda é liberado pelo que a pessoa comprou). |

## Funcionalidades por fase (29)

| Fase | O que entra | Precisa de |
|---|---|---|
| 0. Fundação | Número próprio no WhatsApp (plataforma oficial da Meta), textos aprovados, leitura dos relatórios, base de atendimentos e clientes | Conta da Meta para empresas verificada com o CNPJ, um número só do BarberMeta e relatórios de exemplo |
| 1. Base | Primeiro acesso (3 a 12 meses de relatório viram equipe, metas e campanha), metas e campanha automáticas, pontos do barbeiro toda manhã, link do barbeiro só para ver, bônus da meta, raio-x grátis na página de venda | Relatório de faturamento por barbeiro |
| 2. Gerente no WhatsApp | Resumo da manhã, perguntas por texto e áudio, Semana do dono, Missão do dia, Alerta no dia 10, Placar da semana | Nada novo |
| 3. Dinheiro | Dinheiro na mesa, Meta de trás pra frente, Dia do lucro, Previsão de queda | Contas fixas (cadastro único) e 12 meses de histórico |
| 4. Clientes e agenda | Agenda vazia de amanhã, Agenda do barbeiro, Candidatos ao clube, Melhores clientes, Cliente novo que não voltou, Reposição de produto, Clube no automático, Combo inteligente | Relatório por atendimento com cliente e telefone, e a agenda do dia seguinte |
| 5. Crescer | Calendário de campanhas, Conteúdo pronto, Time e carreira, Preço por nível, Decisões grandes, Comparação com outras barbearias | Para comparar: umas 30 barbearias do mesmo tamanho |
| 6. Vender o app | Prova de resultado em 90 dias, Ponte para a mentoria | 3 meses de uso |

### O que cada uma faz

- **Metas e campanha automáticas**: no dia 1 de cada mês, as metas (bronze, prata e ouro) e a campanha de pontos chegam prontas. O dono só aprova.
- **Bônus da meta**: o dono define o bônus de cada faixa, e o barbeiro vê quanto falta de faturamento para chegar nele.
- **Pontos toda manhã**: o barbeiro recebe os pontos de ontem com a conta aberta, a posição no ranking e quanto falta.
- **Resumo da manhã**: o dono recebe ontem, o mês, o ritmo, quem está na frente e quem está atrás, e uma sugestão para o dia.
- **Perguntas por texto e áudio**: o dono pergunta e recebe a resposta com os números da barbearia. A resposta pode vir em áudio.
- **Semana do dono**: toda segunda, só as 3 prioridades da semana.
- **Missão do dia**: cada barbeiro recebe uma ação concreta tirada dos números dele.
- **Alerta no dia 10**: quem está abaixo do ritmo recebe um plano de recuperação, e o dono recebe o roteiro da conversa.
- **Placar da semana**: na segunda, cada barbeiro recebe o placar da semana.
- **Dinheiro na mesa**: um número por mês com o que a barbearia deixou de ganhar e de onde veio.
- **Meta de trás pra frente**: o dono diz quanto quer tirar por mês e recebe o caminho, com quanto faturar e de onde vem cada parte. Usa a proporção de comissão que o sistema mostra.
- **Dia do lucro**: o aviso do dia em que as contas do mês foram pagas.
- **Previsão de queda**: um mês antes de um mês fraco, avisa quanto costuma cair e manda o plano.
- **Agenda vazia de amanhã**: à noite, os horários vagos do dia seguinte e um texto pronto para os stories.
- **Agenda do barbeiro**: à noite, cada barbeiro recebe os vagos dele e os clientes certos para chamar, com o texto pronto.
- **Candidatos ao clube**: clientes que gastaram em avulso mais do que o plano custa.
- **Melhores clientes**: os que mais gastam e estão atrasados, com uma sugestão de mimo.
- **Cliente novo que não voltou**: quanto cada barbeiro segura de cliente novo, com a mensagem de segunda visita.
- **Reposição de produto**: lembrete para quem comprou produto há uns 45 dias.
- **Clube no automático**: quem pode cancelar, quem vem demais, a meta de assinantes e os candidatos.
- **Combo inteligente**: serviços que os clientes já fazem juntos viram uma sugestão de combo com preço.
- **Calendário de campanhas**: três semanas antes de cada data forte, a campanha chega pronta.
- **Conteúdo pronto**: toda segunda, 3 stories com números reais.
- **Time e carreira**: níveis (júnior, pleno e sênior), evolução e o que falta para subir.
- **Preço por nível**: quando o barbeiro sobe de nível, sugere o reajuste do preço dele.
- **Decisões grandes**: quando contratar, se dá para subir o preço e que horário abrir.
- **Comparação com outras barbearias**: como a barbearia está perto das outras do mesmo tamanho, sem identificar ninguém.
- **Raio-x grátis na venda**: antes de comprar, o dono sobe o relatório e vê quanto deixou na mesa.
- **Prova de resultado em 90 dias**: mostra quanto a barbearia cresceu e pede o depoimento.
- **Ponte para a mentoria**: quem fica 3 meses abaixo do bronze recebe a oferta de mentoria.

## WhatsApp

- Usa a plataforma oficial da Meta para empresas, com um número próprio do BarberMeta.
- Cada pessoa autoriza receber. O barbeiro toca em "Receber no WhatsApp" no link que o dono manda no grupo.
- Mensagens que o BarberMeta começa (resumo, pontos, alertas) usam textos aprovados pela Meta e são cobradas uma a uma.
- Respostas às perguntas do dono dentro de 24 horas não são cobradas.
- Se muita gente bloquear o número, a Meta limita os envios. Por isso o aviso do app fica de reserva.

### Custo estimado (barbearia com 5 barbeiros, por mês)

| Item | Mensagens | Custo |
|---|---|---|
| Resumo do dono + pontos dos barbeiros + semana, dia 10, agenda e virada | ~200 | R$ 8 a 16 |
| Respostas às perguntas do dono | à vontade | grátis |
| IA (Haiku) | — | R$ 1 a 3 |
| **Total** | | **R$ 9 a 19** |

Conta feita com R$ 0,04 a R$ 0,08 por mensagem de utilidade, valor de fontes de terceiros.
A tabela oficial em reais da Meta será conferida antes de fechar o preço.
Fontes: https://developers.facebook.com/docs/whatsapp/pricing e
https://hyperleap.ai/whatsapp-pricing-calculator-brazil

## Riscos

| Risco | O que fazemos |
|---|---|
| A coleta automática ainda está em aberto | Enquanto isso, o dono manda o PDF no WhatsApp, em 1 minuto por dia. |
| Nem todo sistema exporta cliente e telefone por atendimento | Testar com Agenda Serviço, AppBarber e Cash Barber. Sem esses dados, a fase 4 fica menor. |
| O número precisa bater ao centavo | O código confere com o total do relatório. Se não bater, não lança e avisa no Demôi Fire. |
| Dependência da Meta | Textos simples de utilidade e o aviso do app como reserva. |
| LGPD | Termo de uso aceito pelo dono. Os dados ficam só com a barbearia e são apagados quando ela sair. |
| Comparação | Só liga com umas 30 barbearias do mesmo tamanho. |

## Piloto de 4 semanas

A Demôi e 2 compradores. Medir:

- quantos barbeiros abrem a mensagem da manhã;
- quantas missões são aceitas e quantos clientes são chamados;
- faturamento e produtos, comparados com o mês anterior;
- custo real de WhatsApp e IA por barbearia.

## O que depende do dono do produto

- Conta da Meta para empresas, verificada com o CNPJ.
- Um número de celular só do BarberMeta, que não esteja em uso no WhatsApp comum.
- Relatórios de exemplo por atendimento e de agenda (Agenda Serviço, AppBarber e Cash Barber).
- A escolha dos 2 compradores do piloto.

## Ideias que ficaram de fora

Desafio relâmpago, Times, Meta escolhida pelo barbeiro, Lista de retorno do dia, Olho do dono,
Relatório para sócio e contador, Estoque no automático, Reputação no Google, Barbeiro novo no
automático, Modo férias, Sair da cadeira, Aula de 2 minutos, Serviço do mês, Nota do cliente vira
ponto, Confirmação para quem falta, Aniversário do cliente, Preço por horário, Carteira de cada
barbeiro, Escala inteligente, Liga nacional de barbeiros e Perfil público do barbeiro.
