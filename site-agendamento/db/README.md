# Banco do agendamento Demôi

Backend do site de agendamento, no Supabase do BarberMeta (projeto `barbermeta`).
Tudo em **tabelas novas e isoladas** com prefixo `ag_`. **Nenhuma tabela
existente do BarberMeta é alterada** — seguro para os 662.

Barbearia Demôi: `barbearia_id = 60cd4fbd-dc1b-45ba-97d1-052cb6c191c7`.

## Arquivos
- `001_init.sql` — tabelas, funções e segurança (RLS + grants).
- `002_seed_demoi.sql` — dados iniciais da Demôi (config, barbeiros, serviços,
  horários, assinantes de teste). Idempotente.
- `003_admin.sql` — senha do painel (primeira versão do painel).
- `004a_estrutura.sql`, `004b_regras.sql`, `004c_painel.sql` — tabelas do painel
  completo, regras do site e motor do painel (`ag_adm`).
- `005_fila_perguntas.sql` — a fila de espera guarda as respostas do cliente:
  horário desejado, serviço e profissional de preferência.
- `006_notificacoes.sql` — avisos do painel (`ag_notificacoes`, preenchida por
  gatilhos), fila com escolha do dia (ou "qualquer dia") e remarcar usado pelo
  "arrastar" da agenda (confere se o profissional faz o serviço e passa a usar o
  preço dele). Os gatilhos nunca travam um agendamento: se o aviso falhar, é só
  pulado.
- `007_search_path.sql` — as 4 ajudantes dos avisos (`ag_n_origem`, `ag_n_disp`,
  `ag_n_dia`, `ag_n_fila_txt`) ganham `search_path` fixo, como as outras `ag_*`.
- `008_clube_cobrancas.sql` — Clube no formato da tela "Assinatura" do Agenda
  Serviço: contrato de cada assinante, cobranças (`ag_cobrancas`), resumo do
  período, panorama de 12 meses e a ficha do assinante. **Não cobra ninguém**:
  as cobranças são calculadas pelo contrato e só viram linha gravada quando o
  dono marca recebido, edita, cancela ou cria uma avulsa. Quem paga pelo Agenda
  Serviço aparece como "No Agenda Serviço" e nunca vira vencido.
- `009_historico_cliente.sql` — histórico do cliente. O horário cancelado sai da
  agenda do painel, mas o registro fica no banco: `ag_agendamentos` ganha
  `cancelado_em`, `cancelado_por` (cliente|barbearia) e `remarcacoes`, gravados
  por um gatilho. A ficha do cliente conta atendimentos, faltas, cancelamentos
  (e quantos em cima da hora), cancelamentos da barbearia (não contam contra o
  cliente) e remarcações. Uma série recorrente cancelada de uma vez conta 1.
  "Em cima da hora" = menos que `ag_config.cancel_em_cima_min` (padrão 120 min).
- `010_comanda_clube.sql` — a comanda mostra quando o assinante está com a
  mensalidade em aberto. Só troca `ag_x_dia` (agenda do painel): cada horário de
  assinante leva `clube_cob` (status do contrato, quantas cobranças em aberto
  vencem até o dia do horário, o valor e a mais antiga). Só entram cobranças
  **manuais**: as do Agenda Serviço o painel não sabe se foram pagas. Contrato
  marcado como "inadimplente" à mão também aparece. Não mexe em tabela.
- `011_atraso_encaixe.sql` — assinante com a mensalidade em atraso consegue
  marcar, com aviso. Em atraso = contrato "inadimplente" ou cobrança **manual**
  vencida (antes de hoje). O painel devolve o motivo `inadimplente` e só marca
  depois do "marcar mesmo assim" (`atraso_ok`). O site recebe `atraso` em
  `ag_reconhecer` (vencimento, se é mensal, se pode marcar e o link; nunca o
  valor) e `ag_agendar` ganha uma versão com `p_pagamento` ('agora' ou
  'barbearia', vai na observação do horário); a versão antiga continua valendo.
  Configurações: `ag_config.clube_link_pagamento`, `atraso_site`,
  `atraso_dias_max` e `ag_planos.link_pagamento` (só `https://`, fora da leitura
  pública). Encaixe: painel e remarcar só gravam `encaixe` quando o horário
  precisou (fora do expediente, depois do fechamento, em cima de outro horário
  ou de bloqueio); os antigos em horário normal perdem a etiqueta.
- `012_whatsapp.sql` — WhatsApp automático pelo número da barbearia, conectado
  por QR code num gateway (hoje a Z-API). Manda confirmação, lembrete na véspera
  e no dia, aviso de horário mudado ou desmarcado e lembrete de mensalidade do
  clube (só cobrança **manual**), e lê as respostas: 1 confirma, 2 quer
  remarcar, 3 quer desmarcar, SAIR para de receber, VOLTAR volta a receber. Vem
  **desligado e em modo de teste** (só os números de teste recebem). O texto de
  cada mensagem é montado na hora de sair: se o horário mudou ou foi
  desmarcado, a mensagem antiga não sai. Sai uma por vez, com intervalo,
  horário de envio, limite do dia e no máximo 8 por cliente no dia. O relógio é
  o pg_cron (`ag-wa-tick`, a cada 30 s), que só existe enquanto houver conexão
  cadastrada; o envio usa o pg_net. Os avisos da Z-API (resposta, entregue,
  lida, desconectou) chegam pela função `../supabase/functions/ag-wa-webhook`,
  que roda sem login do Supabase, só aceita a chave `k` da URL (que só o banco
  conhece) e chama `ag_wa_receber`. Gatilhos novos em `ag_agendamentos` (nunca
  travam o agendamento) e coluna `ag_config.wa_aviso_site` (o site mostra "você
  vai receber pelo WhatsApp").
- `013_wa_modo_teste.sql` — em modo de teste, o WhatsApp só lê as respostas dos
  números de teste. Para testar, o dono pode conectar o próprio celular: aí as
  conversas pessoais também chegam ao sistema, e antes um contato pessoal que
  mandasse só "sair" ou "pare" ficava gravado. Agora, de quem não é número de
  teste nada é lido nem gravado (exceção: quem recebeu de verdade uma mensagem
  automática nos últimos 7 dias, caso o modo de teste seja ligado de novo depois
  de valer para todos). Fora do modo de teste nada muda. Só troca a função
  `ag_wa_rec_msg`.
- `014_wa_omni.sql` — WhatsApp automático também pela **Z-API Omni**
  (app.omni.z-api.io), além da Z-API normal (o painel escolhe uma das duas). Na
  Omni o envio usa a rota compatível (`zapi.omni.z-api.io/channels/<canal>/token/<token>/...`)
  com `Authorization: Bearer <Chave de API>`; a conexão é conferida pela API da
  própria Omni (`api.omni.z-api.io/v1/channels/<canal>/zapi/status`). O sistema
  cria sozinho o aviso (webhook) na Omni, no formato Z_API, com os eventos de
  mensagem recebida, status, entrega, conectado e desconectado; trocar o
  endereço ou o canal refaz o aviso e apagar a conexão apaga o aviso na Omni.
  Recusas da Omni aparecem em português (chave errada ou sem permissão, canal
  que não é de QR code, sem assinatura, celular desconectado, instabilidade);
  a mensagem que não saiu porque o celular estava desconectado volta para a
  fila (até 3 tentativas). A Public Key (`pk_`) é recusada ao salvar. Conexão
  já salva com a chave no formato da Omni passa a usar a Omni sozinha.
  Acrescenta 7 colunas `webhook_*` em `ag_wa_config` e troca funções `ag_wa_*`
  e `ag_x_wa*` (nenhuma tabela ou função do BarberMeta).
- `015_wa_lembretes.sql` — lembretes como no "Avisar Clientes" do Agenda
  Serviço. **Lembrete**: o dono escolhe quanto tempo antes (de 10 minutos a
  7 dias; `ag_wa_config.lembrete_min`, quem tinha 2 horas ficou com 120).
  **Lembrete extra** (`lembrete_extra_min`, começa desligado): segundo lembrete
  com texto próprio (tipo `lembrete_extra`), e as respostas 1, 2 e 3 valem para
  ele. Dois lembretes não saem com menos de 30 minutos de diferença (vale o
  Lembrete, depois o da véspera, depois o extra) e o lembrete só sai se faltar
  pelo menos 1 hora para ele quando o horário é marcado. Variáveis novas nos
  textos dos horários: `{valor}` (soma dos serviços, como R$ 45,00) e
  `{saudacao}` (Bom dia, Boa tarde ou Boa noite, pela hora em que sai). O
  painel recebe quantos horários e clientes vão receber (`alcance`) e o total
  enviado. Painel antigo que manda o lembrete em horas não apaga os minutos.
  Duas colunas novas em `ag_wa_config`; troca funções `ag_wa_*` e `ag_x_wa*`.
- `016_comanda.sql` — comanda em aberto editável no painel (ação
  `comanda_salvar`). **Cliente**: muda nome e WhatsApp neste horário (ou neste e
  nos próximos, se é recorrente); as mensagens automáticas que ainda vão sair
  passam para o número novo e, se a confirmação já tinha saído para o número
  antigo, o novo recebe outra. **Serviços**: acrescentar, tirar ou trocar; o
  término é refeito e só o tempo a mais passa pelas conferências de quando marca
  ("Encaixe" aceita mesmo assim). Serviço acrescentado usa o tempo e o preço do
  profissional; serviço do clube exige plano no telefone, cobertura e limite
  ("Salvar mesmo assim" passa por cima). **Observação**: em qualquer comanda,
  também na finalizada (até 500 letras). Nada disso muda data, hora ou
  profissional, então não sai aviso de remarcação. Cria `ag_x_comanda_salvar`
  (fechada para a chave pública) e recria `ag_adm` com a ação nova.
- `017_site_redes.sql` — Instagram e WhatsApp da barbearia, que viram botões no
  site. Duas colunas novas em `ag_config` (`instagram`, só o nome do perfil, e
  `whatsapp`, só números com 55 na frente). O painel aceita `@perfil` ou o link
  do perfil (tira `?utm...`), e telefone com DDD em qualquer formato; recusa o
  que não for perfil ou telefone brasileiro válido sem mudar nada; em branco
  apaga e o botão some. `ag_instagram_ok` e `ag_whatsapp_ok` fazem a conferência
  (fechadas para a chave pública). Recria `ag_x_config_salvar` (a da 011 com os
  dois campos). A chave pública só lê as duas colunas novas. Já deixa o
  Instagram da Demôi preenchido.
- `018_equipe.sql` — acesso de cada profissional (ou da recepção) com usuário e
  senha próprios e permissões escolhidas pelo dono. Tabelas `ag_usuarios` (senha
  com bcrypt), `ag_sessoes` (só o hash do token `S1.`; 30 dias, renovando com o
  uso; até 10 aparelhos por pessoa) e `ag_usuarios_falhas` (8 senhas erradas do
  mesmo usuário em 15 min, ou 40 da barbearia, travam o login; não contam na
  trava do dono). `ag_painel_entrar` faz o login da equipe. O `ag_adm` passa a
  conferir quem é (`ag_eu`), se a pessoa pode fazer a ação (`ag_adm_permite`) e
  filtra o que volta (`ag_adm_filtrar`): sem "Ver a agenda de todos", o
  profissional só vê e mexe na própria coluna, nos próprios avisos e no próprio
  faturamento, e não vê comissão de colega. As ações antigas foram para
  `ag_adm_exec`, sem mudança. Permissões: agenda_todos, agendar, remarcar,
  bloquear, finalizar, clientes, fila, clube, caixa, relatorios, faturamento,
  config (padrão: agendar, remarcar, bloquear, finalizar e faturamento). A equipe
  nunca troca a senha do dono nem mexe nos acessos. Ação nova entra em
  `ag_adm_exec` e em `ag_adm_permite` (não precisa recriar `ag_adm`); depois da
  019, nas versões `_extra` (veja abaixo).
- `019_pagamentos.sql` — pagamentos online pela InfinitePay (link de Pix e
  cartão). Tabelas `ag_pag_config` (InfiniteTag, ligado, onde usar, endereço do
  site e resultado do teste) e `ag_checkouts` (cada link: o que cobra, valor,
  situação aberto/pago/pago_menor/erro/cancelado, comprovante e o que foi feito
  quando pagou), as duas fechadas para a chave pública; `ag_pagamentos` ganha
  `checkout_id`. Quem fala com a InfinitePay é a função `ag-pagamento`
  (`../supabase/functions/ag-pagamento`, com a chave de serviço):
  `ag_pag_preparar` confere as regras e grava o pedido (o mesmo link aberto vale
  por 12 horas; limite de links por hora no site e no painel),
  `ag_pag_link_salvar` guarda o link, `ag_pag_dados` e `ag_pag_confirmar` dão
  baixa quando a InfinitePay confirma. O aviso (webhook) da InfinitePay não é
  assinado: a função sempre confere o pagamento na InfinitePay antes de dar
  baixa, e o valor pago precisa bater (pago a menos não baixa nada e avisa).
  Quando paga: horário → entra na comanda como "InfinitePay Pix" ou
  "InfinitePay Cartão" (formas criadas sozinhas; o dono põe a taxa); mensalidade
  → baixa as cobranças em aberto (o contrato volta a ativo); assinatura →
  cadastra o assinante com cobrança manual e baixa o 1º mês; teste → "Teste
  pago". Todo pagamento vira aviso no painel (tipo `pagamento`). Site:
  `ag_pag_site` (o que está ligado e os planos à venda) e `ag_reconhecer` passa a
  devolver a mensalidade que dá para pagar online. Com a opção ligada, o aviso
  de cobrança do WhatsApp manda o link do site (`?pagar=1`) para quem tem
  cobrança manual. Finalizar conta o que já foi pago online; desfazer não apaga
  o pago online. Ações do painel: `pag_status`, `pag_config`,
  `pag_config_salvar`, `pagamentos` e `pag_cancelar`. **Daqui pra frente, ação
  nova entra em `ag_adm_exec_extra` e `ag_adm_permite_extra`** (não precisa
  recriar `ag_adm_exec` nem `ag_adm_permite`).
- `020_area_cliente.sql` — "Meus horários" no site: o cliente vê os próprios
  horários, remarca e desmarca. Entra com um código de 6 números que chega no
  WhatsApp dele (só vai para número que já marcou ou tem plano; a resposta é a
  mesma para qualquer número) ou pelo link `{link_horarios}` das mensagens
  (assinado, preso ao horário e ao telefone, vale até 30 dias depois do
  horário). O aparelho fica conectado 60 dias (renova com o uso, no máximo 180;
  até 10 aparelhos por número). Tabelas fechadas: `ag_cli_segredo` (a chave que
  assina os links), `ag_cli_codigos` (só o hash do código; 5 tentativas; 10
  minutos) e `ag_cli_sessoes` (só o hash do token `C1.`). Contra abuso do
  WhatsApp da barbearia: 3 códigos a cada 15 minutos e 8 por dia por número, 10
  por hora por aparelho (IP, guardado só como hash), 60 por hora e 300 por dia
  no total. O código sai na hora e fica mascarado no histórico. Remarcar segue
  as mesmas travas do site (expediente, bloqueios, conflito, limite do clube) e
  o preço do novo profissional; desmarcar não vale para horário pago online.
  Regras no `ag_config`: `cliente_area`, `cliente_cancelar`,
  `cliente_remarcar`, `cliente_remarcar_max` (1 a 10 por horário) e as
  antecedências que já existiam. Remarcado ou desmarcado pelo site vira aviso
  no painel ("Cliente remarcou"/"Cliente desmarcou") e segue a regra de
  mensagens da 015. Ação do painel: `cli_config_salvar` (precisa de `config`).
- `021_push.sql` — **notificações no celular** (Web Push), mesmo com o painel
  fechado, para o dono e para cada pessoa da equipe. Cada aparelho se inscreve
  no painel (Configurações ou Minha conta) e escolhe o que recebe: agendamento
  novo, cancelamento, remarcação, fila de espera, bloqueio, pagamento online,
  resposta do WhatsApp e resumo do dia. Cada pessoa só pode escolher o que o
  sino dela mostraria (mesma regra da 019: sem "ver a agenda de todos", o
  barbeiro recebe o que é dele; fila precisa de `fila`; pagamento da casa precisa
  de `clube` ou `caixa`; resumo precisa ser profissional ou ter `relatorios`).
  Quem fez a ação não recebe (nem o aparelho, nem a pessoa: `ag_adm` agora
  guarda quem é em `ag.eu`, lido no fim da transação). Um gatilho adiado em
  `ag_notificacoes` põe uma linha por aparelho em `ag_push_fila` e acorda (uma
  vez por transação, pelo `pg_net`) a função `ag-push`
  (`../supabase/functions/ag-push`, sem login; só entra quem manda a chave
  `x-ag-push`, que fica na tabela fechada `ag_push_sistema`). A função cifra
  cada notificação (RFC 8291, aes128gcm) e assina com VAPID (RFC 8292); o par de
  chaves VAPID é criado pela própria função na primeira vez e guardado no banco
  (a chave privada nunca sai de lá). Só aceita endereços dos serviços de push
  conhecidos (Google, Mozilla, Apple, Microsoft). Repete até 3 vezes em falha
  passageira, tira da lista o aparelho que saiu (404/410) ou que falhou 10 vezes
  seguidas, descarta o que ficou 6 horas na fila e apaga o histórico depois de
  15 dias. Até 10 aparelhos por pessoa; 5 testes a cada 10 minutos por
  aparelho. Resumo do dia no horário escolhido (`ag_push_config`, padrão
  20:00): o dono recebe faturamento, atendimentos (clube e avulso), faltas e
  marcados para amanhã; cada profissional recebe o dia dele (valor só com
  `faturamento`). O relógio (`ag-push-tick`, a cada minuto, pg_cron) manda os
  resumos e reacorda o envio que ficou parado. Ações do painel: `push_info`,
  `push_inscrever`, `push_preferencias`, `push_remover`, `push_teste` e
  `push_config_salvar` (precisa de `config`). Painel: `sw.js` (mostra a
  notificação e, no toque, abre o painel no aviso), `manifest.webmanifest` e
  ícones (dá para instalar na tela inicial). No iPhone, só funciona com o painel
  adicionado à Tela de Início (iOS 16.4 ou mais novo).
- `022_search_path.sql` — as 8 ajudantes novas da 018 e da 021 (`ag_perms_lista`,
  `ag_perms_padrao`, `ag_perms_limpar`, `ag_pode`, `ag_push_eu`,
  `ag_push_categoria`, `ag_push_b64u`, `ag_push_endpoint_ok`) ganham
  `search_path` fixo, como as outras `ag_*` (o verificador de segurança do
  Supabase apontou). Não muda o que fazem. Se uma migração futura recriar alguma
  delas, ponha `set search_path = public` na própria definição.
- `023_pag_taxas.sql` — **quem paga a taxa do cartão** em cada tipo de cobrança
  online. O ajuste "repassar taxas" do app da InfinitePay vale para a conta
  inteira; o checkout integrado aceita, em cada link, `assured_installments`
  (0 a 12: até quantas parcelas o lojista paga a taxa; acima disso paga o
  cliente; 0 = o cliente paga sempre), mas só com a **chave de API do checkout**
  (cabeçalho `X-Api-Key`). A chave fica em `ag_pag_chave` (fechada, sem acesso
  público): só o dono grava ou apaga pelo painel, e o painel recebe só se existe e
  os 4 últimos caracteres. `ag_pag_config` ganha `taxa_clube` (mensalidades e
  cobranças do clube), `taxa_assinatura` (assinatura vendida no site) e
  `taxa_servico` (serviço pago ao marcar ou pelo link da comanda); padrão 1, 1 e
  "segue o app" (null). Sem a chave, tudo segue o ajuste do app e o link sai como
  antes. Cada link guarda a regra mandada (`ag_checkouts.parcelas_assumidas`) e um
  link aberto só é reaproveitado com a mesma regra. A função `ag-pagamento` pega a
  chave com `ag_pag_chave_api` (só a chave de serviço chama, e só para um link
  "criando" com regra). `ag_adm_permite_extra` foi recriada a partir da versão da
  021 (mantém as ações da 020 e da 021) com a trava da chave.
- `024_profissionais.sql` — **ficha do profissional, desconto de membro e
  sugestão de clientes**. Profissionais: a ficha de cada um salva dados,
  serviços, horário de trabalho e o acesso ao painel de uma vez
  (`profissional_salvar`); o usuário de quem tem acesso é o WhatsApp do cadastro
  (guardado como DDD + 8 últimos: entra com ou sem o 9; quem tem usuário antigo
  continua entrando com ele). Adicional "não ocupa tempo" (`ag_servicos.sem_tempo`,
  `ag_dur` = 0). Desconto de membro: `desconto_clube` (%) em cada serviço e
  produto, para quem tem plano ativo e a mensalidade em dia (ou também em atraso,
  com `ag_config.desconto_clube_atraso`); entra no preço ao marcar (site e
  painel), ao acrescentar serviço na comanda e ao trocar de profissional.
  `cli_sugerir`: até 8 clientes ao digitar nome ou número no agendamento, com
  quem é do clube e os serviços do plano. Site: `ag_reconhecer` diz se o
  assinante já está no limite de horários do clube (só sim ou não) e se tem
  desconto; `ag_livres_dia` (pública, como `ag_horarios_livres`) diz quantos
  horários livres cada profissional tem no dia, para o popup da fila.
- `025_vagas_credito.sql` — **vagas a mais, bloqueio que se repete, telefones
  do clube, crédito e comandas a receber**. Vagas a mais (`ag_vagas`): cada
  profissional abre horário além do expediente (antes, depois ou no almoço) ou
  dentro dele; "só painel" (o site não mostra) ou "site para avulsos" (o site
  mostra só para quem não é do clube: `ag_horarios_site(..., p_avulso)`, com
  `ag_janelas` e `ag_fora`); no painel a vaga conta como horário de trabalho
  (não precisa de encaixe). Bloqueio e vaga podem se repetir a cada N semanas,
  só nos dias de trabalho (`ag_datas_serie`), e apagar "este e os próximos" da
  série. Clube: até 10 telefones a mais por plano, cada um com nome
  (`ag_assinante_fones`, `ag_titular`, `ag_chaves_plano`); o limite do clube
  conta por pessoa ou pelo plano (`ag_config.clube_limite_por`, padrão
  "pessoa"). Comanda: o "x" cancela a mensagem do WhatsApp que ainda está na
  fila (`wa_ag_cancelar`); produto vendido com a comissão de quem ofereceu ou
  da barbearia (sem comissão). Crédito do cliente (`ag_creditos`,
  `ag_credito_usos`): horário pago e cancelado (painel ou site) vira crédito por
  `ag_config.credito_dias` (padrão 7), usado sozinho no próximo horário (site e
  painel); o painel reembolsa (saída no caixa) ou anula. Comandas a receber:
  fechar a comanda com o que falta "a receber" (`ag_agendamentos.a_receber`),
  lista com filtro e mensagem pronta no WhatsApp com o link de pagamento (dá
  baixa sozinha quando é pago) e/ou o Pix copia e cola da chave que o dono
  digita no painel (baixa no "Recebi"); `receber_mandar` escolhe o que vai
  (padrão "link").
- `026_um_servico_clube.sql` — **assinante marca um serviço do clube por
  horário**: Cabelo, Barba ou Cabelo + Barba, nunca dois juntos (somariam tempo
  na agenda); os adicionais continuam liberados. No site já era assim (um
  principal e um extra, e o extra nunca é do clube). A regra vale para o painel:
  `ag_x_agendar` (novo agendamento, nem "Encaixe" nem "forçar" passam por cima) e
  `ag_x_comanda_salvar` (só barra quando um serviço do clube é acrescentado; num
  horário antigo com dois ainda dá para tirar serviço e trocar nome, telefone ou
  observação). Opção `ag_config.clube_um_servico` (Configurações › Clube,
  ligada por padrão). No painel, tocar num serviço do clube desmarca o outro, e
  o grupo do clube mostra "escolha 1". Horários que já existem ficam como estão.
- `027_ordem_vagas.sql` — **ordem dos serviços e várias vagas a mais de uma
  vez**. `ag_x_servicos_ordem` (ação `servicos_ordem`, quem pode Configurações)
  recebe a lista inteira na ordem nova e grava 1, 2, 3... em
  `ag_servicos.ordem`; um serviço que não veio na lista vai para o fim, na ordem
  de antes. A ordem vale no site (`order=ordem,nome`), no agendamento do painel
  e na comanda. `ag_x_vaga_salvar` aceita a lista `horarios` para criar até 12
  vagas no mesmo dia em horários diferentes (os da lista não podem se cruzar:
  motivo `vaga_horarios_cruzam`); com "repetir", cada horário vira uma série
  própria; horário que já tinha vaga é pulado e contado em `sobrepostas`. Um
  horário só e editar continuam como antes. No painel, o horário livre abre
  direto o agendamento, com "Bloquear horário" (bloqueio rápido e "Mais opções
  de bloqueio") no topo.
- `028_mensagens_clube.sql` — **mensagens do clube**. Clube › Mensagens (ação
  `clube_msgs` para ler: quem cuida do clube ou das Configurações;
  `clube_msgs_salvar` para salvar: quem mexe nas Configurações) junta o que já
  existia em `ag_wa_config.cobranca_*`: lembrete de vencimento X dias antes
  (0 a 15; 0 desliga), cobrança no dia (liga/desliga), cobrança X dias depois do
  vencimento (0 a 30) e o horário de envio, que precisa ficar dentro do horário
  do WhatsApp (motivo `cobranca_hora_janela`), mais os textos das 4 mensagens do
  clube (vazio ou igual ao padrão volta ao padrão). Saem sozinhas só para quem
  tem cobrança manual (`ag_wa_cobrancas`, sem mudança); quem paga pelo Agenda
  Serviço recebe as de lá. Mensagem nova `clube_recusa` (cartão recusado):
  `ag_x_clube_aviso` (ação `clube_aviso`, quem cuida do clube) mostra a prévia
  com os dados do assinante (`ag_clube_aviso_vars`: plano, valor e vencimento da
  última mensalidade, link de pagamento) e o que impede de sair (assinante
  inativo, telefone inválido, WhatsApp desligado, modo de teste, pediu SAIR, já
  mandada hoje); com `enviar`, põe na fila do WhatsApp automático para o
  telefone do titular, no máximo uma por dia (`unico` = `clube_recusa:chave:dia`).
  No painel: aba Mensagens no Clube e botão "Cartão recusado" na ficha do
  assinante; os Ajustes do WhatsApp apontam para lá.
- `029_promocoes.sql` — **promoções** (ex.: de segunda a quarta). Tabela
  `ag_promocoes`: nome, ligada ou desligada, dias da semana, horário e período
  opcionais, profissionais (nenhum = todos) e o preço da promoção de cada serviço
  avulso ou adicional (serviço do clube não entra: motivo `promo_clube`; o preço
  precisa ser menor que o normal ou que o de algum profissional:
  `promo_preco_maior`; no máximo 20 promoções). Painel › Promoções: ação `promos`
  para ler (todos do painel, porque o preço aparece ao agendar), `promo_salvar` e
  `promo_apagar` para mudar (quem mexe nas Configurações). `ag_promo_preco` dá o
  preço da promoção num dia e horário (vale o horário de início) e `ag_preco_p` o
  preço final: o menor entre o do profissional com desconto de membro e o da
  promoção (nunca somados). Vale ao marcar pelo site (`ag_agendar`), pelo painel
  (`ag_x_agendar`, também nos que se repetem) e ao acrescentar serviço na comanda
  (`ag_x_comanda_salvar`). Remarcar (`ag_x_remarcar`, também pelo "Meus horários"
  em `ag_cli_remarcar`) recalcula o preço quando troca o profissional ou quando a
  promoção do horário novo é outra, e devolve `preco_antes` e `preco`. Site:
  `ag_promos_site` (pública) devolve só as promoções ligadas e não vencidas, com
  os serviços e os profissionais do site. No painel também: venda de produto com
  preço editável e "Dar 10% de desconto" (usa o `preco_unit` e o `desconto` que
  `ag_x_venda` já aceitava; a comissão sai do valor com desconto). No site: marca
  da promoção no serviço, no profissional, no dia e no horário, e o carrossel
  "Gostaria de adicionar algum serviço extra?" acima do Continuar.
- `030_fotos.sql` — **foto de cada serviço e adicional**. Coluna `foto_v` em
  `ag_servicos` (a versão da foto: os 12 primeiros caracteres do md5 dela; vazia
  sem foto; o site lê pela chave pública) e tabela fechada `ag_servico_fotos` (a
  foto em si: WebP, JPEG ou PNG, até 400 KB, reconhecida pelos primeiros bytes,
  nunca pelo nome do arquivo). Painel › Serviços › (serviço) › "Escolher foto": o
  painel diminui a foto antes de enviar (lado maior até 960 px, WebP ou JPEG, até
  uns 300 KB) e salva com `servico_foto_salvar`; "Tirar foto" chama
  `servico_foto_apagar` (só quem mexe nas Configurações). Motivos: `foto_invalida`,
  `foto_grande`, `foto_tipo`, `nao_encontrado`. A função `ag-foto` (Supabase,
  publicada sem exigir login) entrega a foto em `?s=<serviço>&v=<versão>`, com
  cache de 1 ano quando a versão bate (foto nova = versão nova = endereço novo);
  ela lê pela `ag_foto_servico`, que só a chave de serviço pode chamar. Site: a
  foto aparece no cartão do serviço e no carrossel de extras (se não abrir, volta
  o ícone). O carrossel ficou com cartões maiores e passa devagar sem parar (com o
  mouse em cima ele espera); dá para arrastar com o dedo ou com o mouse e usar a
  rodinha. Também no site: quando o profissional escolhido não tem horário nos
  próximos dias e ninguém mais tem no primeiro dia (por exemplo à noite, quando o
  dia de hoje já acabou), o aviso procura nos dias seguintes quem tem horário e
  oferece "Ver outro profissional".
- `031_importado.sql` — **histórico importado do Agenda Serviço** (relatório de
  faturamento em PDF, um mês por vez). Tabelas próprias e fechadas: `ag_imp_meses`
  (o mês, o período e a coluna "Total" da página 1, guardada como o Agenda Serviço
  mostra, porque ele soma antes de arredondar), `ag_imp_resumo` (por profissional:
  serviços, produtos, assinaturas, bruto, comissões e líquido), `ag_imp_formas`
  (formas de pagamento com a taxa), `ag_imp_servicos` e `ag_imp_produtos` (as
  linhas do relatório). Nada disso vira agendamento, mensagem, cobrança, comissão,
  Caixa ou Relatório do sistema novo. A carga é feita por fora do painel
  (`ag_imp_mes_criar` e `ag_imp_linhas`, fechadas para o público; recusa mês
  repetido com `ja_importado`, a não ser com `substituir`, e linha fora do mês).
  O PDF é lido fora do banco e as somas são conferidas com a página 1 antes de
  gravar; os PDFs e as linhas com nomes de clientes não vão para o Git. Para não
  colar as linhas num editor de SQL, a carga também pode ir pela internet:
  `ag_imp_chave_nova` (fechada; recebe só o sha256 de uma chave de uso único,
  que vale de 1 a 120 minutos, padrão 30) e `ag_imp_carga` (a única função
  pública da 031: sem chave válida responde `chave` e não faz nada; com ela
  chama o mês, as linhas ou `fim`, que apaga a chave). Tabela fechada
  `ag_imp_chave` (uma linha por barbearia, só o hash). Programa:
  `../ferramentas/importar-agenda-servico/enviar.py`. Profissional
  do relatório é ligado ao do sistema pelo nome ou apelido, sem acento; quem não
  existe no sistema fica sem ligação. Clube = linha de "assinatura" ou serviço do
  clube a R$ 0,00. Painel › Relatório › "Histórico do Agenda Serviço"
  (`imp_meses`, `imp_mes`, `imp_busca`: quem tem "Relatórios"; `imp_apagar`: só o
  dono): o mês com bruto, serviços, produtos, clube, comissões, taxas, líquido e
  "fica pra casa"; por profissional; formas de pagamento; atendimentos (clube e
  avulso, dias trabalhados, média por dia); dias da semana; serviços e produtos
  mais vendidos; busca por cliente, serviço ou produto (no mês ou em todos, até
  300 linhas); copiar resumo, baixar planilha (CSV) e comparar os meses.
  Motivos: `busca_curta`, `mes`, `nao_encontrado`, `permissao` (painel); `chave`,
  `acao`, `barbearia`, `periodo`, `resumo`, `ja_importado`, `linha_fora_do_mes` (carga).
- `032_comandas_importadas.sql` — **comandas do Agenda Serviço na agenda**
  (opcional, mês a mês, só o dono). "Levar para a agenda" (`ag_imp_agenda`) pega
  as linhas de um mês já importado pela 031 e cria na agenda do sistema novo as
  comandas já atendidas, como finalizadas, com pagamento e venda de produto, para
  que entrem no Caixa, no Relatório e nas comissões. Nada é enviado: nenhuma
  mensagem, cobrança, aviso ou push. Regras:
  - só entram linhas com profissional cadastrado (nome ou apelido, sem acento),
    com horário e com data antes de hoje; o resto aparece no resumo da operação
    (`pulados`, `sem_horario`, `de_hoje`, `fora_do_cadastro`). Para trazer quem
    ficou de fora, cadastre o profissional com o mesmo nome e use "Levar de novo";
  - uma comanda por cliente, profissional, dia e horário. O tempo na agenda é a
    duração do serviço no cadastro (a do profissional, quando houver), limitada
    pelo próximo horário diferente do mesmo profissional (duas comandas no mesmo
    horário não se cortam), de no mínimo 15 minutos e sem passar das 23:59;
    adicional sem tempo não ocupa tempo. Serviço que não existe no cadastro fica
    com o nome do Agenda Serviço (o do clube ocupa 30 minutos). Comanda
    finalizada pode encostar em outra: a trava de horário só vale para
    agendamento confirmado;
  - produto vai para a comanda do mesmo cliente com o mesmo profissional no mesmo
    dia (se o cliente teve duas comandas no dia, na primeira); sem comanda, vira
    venda avulsa. O valor do produto é o da página 1 (com o desconto), dividido
    entre as linhas na proporção. Os centavos do arredondamento vão um por item,
    dos maiores para os menores, até a soma de cada profissional bater com a
    página 1, sem passar do preço de tabela nem ficar abaixo de zero. Produto de
    quem não tem cadastro de profissional vira venda da barbearia;
  - um pagamento para cada forma de pagamento da comanda, com a taxa daquela
    forma no mês. O que veio sem forma e os produtos entram na forma que pagou
    mais (no empate, a primeira pelo nome); comanda sem forma nenhuma (e venda
    avulsa sem forma) fica como "Não informada". Uma forma que somou zero ou
    menos (um desconto lançado nela) não vira pagamento: entra na forma que
    pagou mais, e os pagamentos somam o total da comanda. Na aba "Comandas", a
    forma mostra todas as formas da comanda;
  - comissão: a mesma conta do "Finalizar" (percentuais do profissional; só
    desconta a taxa, a soma das taxas dos pagamentos da comanda, se "comissão
    desconta a taxa" estiver ligada);
  - "Levar de novo" sem nenhuma comanda para levar (`nada_para_agenda`, por
    exemplo quando nenhum profissional do mês está no cadastro, mesmo que o mês
    tenha produtos) não mexe em nada: o que já estava na agenda continua lá;
  - clube: a comanda do clube entra com valor zero. No Relatório, o dinheiro do
    clube daquele período vem da coluna "assinaturas" da página 1 dos
    profissionais cadastrados, na proporção do tempo de clube atendido dentro do
    período (minutos no período ÷ minutos do mês), e é repartido entre eles pelo
    valor-hora, como o resto do clube. Se o dono digitar o valor do clube no
    Relatório, vale o digitado. Se o mesmo dinheiro também foi lançado no sistema
    novo (cobranças recebidas do clube), digite o valor para não contar duas
    vezes. Clube › Resumo e a cor de "vencendo" na agenda ignoram as comandas
    importadas (elas não têm telefone e não se ligam à ficha do cliente);
  - só para consulta: comanda, itens, pagamento e venda importados ficam
    marcados (`imp_mes_id`) e travados por gatilhos (`ag_imp_guarda` e
    `ag_imp_guarda_filho`). Não dá para editar, cancelar, mudar serviço, desfazer
    venda, usar crédito nem gerar checkout em cima deles (`importado`). Só as
    funções da 032 mexem neles, e "Tirar da agenda" (`ag_imp_agenda_tirar`) apaga
    tudo de uma vez;
  - substituir o mês na carga (`--substituir`) ou apagar o mês no painel tira as
    comandas dele da agenda (`estava_na_agenda` na carga, `comandas_agenda` no
    apagar). Depois de substituir, use "Levar de novo".
  Painel: Relatório › "Histórico do Agenda Serviço" ganha as abas "Resumo" e
  "Comandas". "Comandas" (`imp_comandas`, quem tem "Relatórios") mostra o mês
  por dia e por profissional (cliente, serviços, produtos, forma e total), com
  "Ver este dia na agenda" quando o mês está na agenda. No "Resumo", o cartão da
  agenda tem "Levar para a agenda", "Levar de novo" e "Tirar da agenda"
  (`imp_agenda` e `imp_agenda_tirar`: só o dono). Na agenda a comanda aparece com
  a etiqueta "Agenda Serviço", sem telefone e só com "Imprimir"; no Caixa, com a
  etiqueta e sem "desfazer venda"; no Relatório, "Do Agenda Serviço" na contagem
  e "inclui R$ … do Agenda Serviço" no clube. Motivos: `importado`,
  `nada_para_agenda`, `nao_encontrado`, `mes`, `permissao`.
- `033_assinantes_importados.sql` — **assinantes do Agenda Serviço, valor do
  clube sem contar em dobro, carência do atraso e pagamento online dos
  importados**.
  - Importação da planilha "Relatório de Assinantes" por lote
    (`ag_imp_assin_lote`, `ag_imp_assin_parte`, `ag_imp_assin_fim`), pela mesma
    chave de uso único da 031 (`ag_imp_carga`, ações `assin_lote`, `assin_parte`
    e `assin_fim`). O carregador é `ferramentas/importar-agenda-servico/assinantes.py`.
    Cada contrato entra ativo, mensal, com o valor e o dia de cada assinante e
    com cobrança manual (o dono dá baixa no painel). Junto entram as cobranças da
    planilha: as pagas, com o recebimento do clube (data e forma), e as em
    aberto (a de vencimento passado aparece como vencida). Quem está ativo sem
    cobrança no Agenda Serviço entra como "Pelo Agenda Serviço", com a
    observação "Conferir". Valor a 50% ou mais acima ou abaixo do preço do plano
    ganha "Conferir valor". Ficha de cliente só é criada quando não existe.
    Número que já está no painel (contrato de qualquer situação ou telefone
    extra de outro plano) fica de fora e volta só com a posição e o motivo
    (`ja_no_painel`, `ja_importado`, `outro_plano`). Erro em qualquer assinante
    desfaz a parte inteira; mandar a mesma parte de novo não duplica nada. Cobrança
    igual à que o contrato calcularia fica "não editada" (desfazer a baixa volta
    para o cálculo); outro valor ou outro dia fica gravada. Cobrança de antes do
    início do contrato é recusada (`antes_do_inicio`): o carregador começa o
    contrato no mês da cobrança mais antiga. Nada é enviado: nenhuma mensagem,
    aviso ou push.
  - O lote guarda o que cada parte gravou (`parcial`) e cada contrato, quando
    foi criado (`imp_em`). Com um lote aberto, outra planilha é recusada
    (`lote_aberto`, com o lote); a mesma planilha continua nele. Depois de
    fechado, a mesma planilha (posição e arquivo) devolve `ja_importado`.
    `assin_fim` exige o que a planilha diz (`esperado`: contratos, manual, pelo
    Agenda Serviço, valor por mês, pagas, em aberto, recebimentos e as somas) e
    só fecha o lote se o banco bater; senão devolve `nao_bateu` com o que ficou
    `diferente`, e o lote continua aberto.
  - Tudo o que a importação cria leva o id do lote (`imp_lote`).
    `ag_imp_assin_desfazer(barbearia, lote)` apaga o lote (só por dentro do
    banco). Se o painel já mexeu nesses contratos depois da importação (baixa,
    recebimento, cobrança cancelada, telefone extra, edição, horário do clube
    marcado depois), recusa com `mexido` e a quantidade; com `p_forcar => true`
    apaga mesmo assim, inclusive o contrato da lista que foi cadastrado de novo,
    reativado ou corrigido. Com "Inclusive os assinantes que vieram do Agenda
    Serviço" ligado, recusa sempre (`importados_online`): a lista já é deste
    sistema. Nunca apaga o que já existia antes do lote (volta em
    `anteriores`). Ficha de cliente criada pelo lote só sai se o cliente não tem
    horário e a ficha não mudou.
  - Painel: passar um contrato de "Pelo Agenda Serviço" para Manual cancela, como
    "Cobrada pelo Agenda Serviço", o que venceu até ontem; pôr num contrato
    importado uma data de início anterior à importação cancela, como "Antes da
    importação", os meses antes dela (os dois dá para reabrir no painel).
    Contrato da lista continua da lista (não perde `imp_lote` nem `imp_em`)
    mesmo excluído e cadastrado de novo, encerrado e reativado ou com a data de
    início corrigida; mudar a data só tira dele a marca `importado` (a data
    deixa de ser a da planilha). Enquanto "Inclusive os assinantes que vieram do
    Agenda Serviço" estiver desligado, vender o plano de novo para um número da
    lista, pelo site ou pelo painel, é recusado (`pag_off` no site,
    `importado_externo` no painel), mesmo com o contrato excluído ou encerrado.
  - Valor do clube (`ag_clube_pool`): recebimento lançado num dia que veio do
    Agenda Serviço (mês levado para a agenda) já está no valor do clube de lá e
    não soma de novo, nem no Relatório nem no valor-hora do Clube. Pagamento
    online (InfinitePay) lançado aqui soma sempre: o Agenda Serviço não o viu; o
    que veio da planilha é de lá, qualquer que seja o nome da forma. O valor-hora da
    tela do Clube passa a ser a mesma conta do Relatório (com as horas das
    comandas importadas) e "Serviços do clube" conta as comandas importadas.
    Quem não vê Relatórios não vê, na tela do Clube, o valor que veio do Agenda
    Serviço; o recebido e o valor-hora dele usam só o lançado fora dos dias que
    vieram do Agenda Serviço (÷ horas deste sistema), com `parcial` e um aviso
    na tela, e o "previsto ÷ horas" só aparece em período sem dias de lá. Valor
    digitado no Relatório continua valendo.
  - Panorama do Clube: com a lista importada, os meses antes da data da
    planilha ficam sem total de ativos (o início do contrato pode ser mais
    antigo, mas quem saiu antes da planilha não está na lista). A conta devolve
    a data (`panorama_base`, `panorama_planilha`) e o painel diz a partir de
    quando o total é conhecido.
  - Contrato ativo com mensalidade em atraso aparece e é contado em
    "Inadimplentes" (`atrasado` na lista e na ficha); o "por mês" de Contratos
    soma só os Ativos.
  - Carência do atraso (`ag_config.atraso_carencia`, 0 a 30 dias, Configurações
    › Clube): quantos dias depois do vencimento o sistema passa a tratar a
    mensalidade como atraso (aviso no site com "Pagar agora", aviso ao marcar no
    painel, "Inadimplente no clube" na comanda, desconto de membro em atraso e
    "Inadimplentes"). A cobrança continua "vencida" desde o dia seguinte ao
    vencimento; passada a carência, a quantidade e o valor contam todas as
    vencidas. "Bloquear no site depois de N dias" conta os dias depois da
    carência. 0 = como antes. Serve para dar tempo de dar a baixa do que o
    Agenda Serviço cobrou no cartão.
  - Pagamento online dos importados (`ag_pag_config.importados_online`,
    desligado): enquanto o Agenda Serviço ainda cobra deles, quem veio da
    planilha não vê "Pagar" no site (aviso da mensalidade, botão do atraso e
    link das mensagens do clube), não recebe o link fixo de pagamento (do plano
    ou do clube), no site ou nas mensagens, não recebe as cobranças automáticas
    do WhatsApp (Clube › Mensagens diz quantos ficam de fora: `importados`) e
    não compra o plano de novo pelo sistema. O dono ainda pode gerar no painel o
    link de uma cobrança. Liga em Configurações › Pagamentos online ›
    "Inclusive os assinantes que vieram do Agenda Serviço". Contratos criados no
    painel ou vendidos no site não mudam.
  Motivos da carga: `posicao`, `lote_aberto`, `ja_importado`, `lote`, `pessoas`,
  `esperado`, `nao_bateu` e, com a posição na parte, `pessoa`, `telefone`,
  `plano`, `valor`, `dia`, `desde`, `importado`, `cobranca`, `forma_pagamento`,
  `cobrancas`, `cobranca_externa`, `vencimento`, `status`,
  `competencia_repetida`, `pago_em`, `antes_do_inicio`. Fora da carga:
  `pag_off` (site) e `importado_externo` (painel) na venda do plano para um
  número da lista; `mexido` e `importados_online` no desfazer.

- `034_app_cliente.sql` — **app do cliente: atalho no celular e avisos pelo
  navegador** (notificações do site para os clientes).
  - Tabelas `ag_app_config` (uma linha por barbearia: quem recebe — desligado,
    só os números de teste ou todos —, números de teste, convite para
    instalar, lembrete, véspera, avisos do que a barbearia faz pelo painel,
    fila, mensalidade e limite de avisos do dono por dia), `ag_app_inscricoes`
    (cada celular: chave do cliente, endereço e chaves do navegador, avisos e
    promoções, com a data do aceite), `ag_app_avisos` (avisos do dono),
    `ag_app_fila` (cada notificação a sair, com validade e o número a que
    pertence) e `ag_app_novos` (celulares novos de cada número na última hora,
    para o limite; o relógio apaga depois de um dia). Nenhuma tem leitura
    pública; o site só chama funções.
  - Site: `ag_app_estado`, `ag_app_inscrever` (precisa da sessão de Meus
    horários; o número vem da sessão, nunca é digitado), `ag_app_preferencias`
    e `ag_app_remover`. No máximo 10 celulares novos por hora e 5 ativos por
    número (trocar de número no mesmo celular não fura esses limites).
    Promoções só com o aceite marcado pelo cliente (a caixa volta
    desmarcada depois de ativar, ao desligar, ao sair e quando outro login entra
    no celular). "Notificações ligadas" só quando o cliente toca em Ativar, no
    máximo 3 por número por hora; a reinscrição que o site refaz sozinho guarda
    as escolhas e não manda aviso. Desligar ou sair desativa a linha do celular,
    sem as chaves (não apaga: o limite por hora continua valendo); trocar de
    número no mesmo celular anula o que ia para o número anterior, até o que já
    estava saindo e voltou para a fila porque o serviço de push falhou. Um link
    novo do WhatsApp (outro login do mesmo número) leva junto as escolhas do
    celular. Se o celular recebe os avisos de outro número, o site diz isso no
    cartão de avisos e na pergunta de "Sair deste celular", e a reinscrição que
    ele refaz sozinho não toma o celular do outro número.
    "Marcar com outro número" troca só desta vez (o número lembrado, Meus
    horários e os avisos continuam, também depois de abrir Meus horários e na
    volta do pagamento; voltar ao número lembrado limpa o nome digitado para o
    outro); "Não é você? Sair deste celular" esquece o número, sai de Meus
    horários e desliga os avisos, com uma pergunta antes sempre que houver
    login ou avisos neste celular.
    `ag_cli_sair` e `ag_app_remover`, que o site chama juntas, mexem primeiro no
    celular e depois na fila (na ordem trocada uma travava a outra).
  - O que sai: lembrete X minutos antes (se cair entre 21h e 8h, sai às 8h, se
    ainda faltar pelo menos 30 minutos, ou às 20h da véspera), véspera na hora
    escolhida, "Horário marcado" quando a barbearia marca pelo painel, horário
    mudado ou desmarcado pela barbearia (cada mudança tem o seu aviso; "Antes
    era" mostra o horário que o cliente conhecia; mudar, desmarcar e desfazer
    avisa o horário novo), "Abriu um horário!" para quem está na fila (só
    quando o site oferece aquele horário para o serviço pedido, com
    profissional e serviço que aparecem no site, dentro dos dias à frente; sem
    serviço, conta o serviço mais curto do profissional no site; no máximo 3
    por pedido por dia; o link abre o dia, o profissional, o serviço e o
    horário), mensalidade (só cobrança manual em
    aberto e só até as 21h; quem veio do Agenda Serviço fica de fora enquanto
    ele cobra) e os avisos do dono (aviso ou promoção, para todos, só clube ou
    só avulsos; só das 8h às 21h e até o limite do dia, os de teste não contam;
    no modo Só teste vão só para os números de teste). Na hora de sair, tudo é
    conferido de novo (modo, lista de teste, escolhas do celular, se o horário
    ou a vaga ainda valem). O cron `ag-app-tick` (a cada minuto) monta a fila e
    acorda a função `ag-push`, a mesma das notificações da equipe. Aviso fora do
    horário espera; o que passou da validade não sai.
  - Painel: Cadastros › App do cliente, com Início (quem recebe, números de
    teste, convite e quantos clientes têm os avisos ligados), Avisos
    automáticos (véspera e mensalidade num horário entre 08:00 e 20:30) e
    Enviar aviso (só o dono, com a prévia e quantos recebem; no modo Só teste a
    caixa "Só para os números de teste" fica marcada e travada e o texto de
    ajuda fala do teste). No histórico, cada aviso mostra Enviando, Enviado,
    Não chegou ou Não saiu (anulado antes de sair: o app foi desligado, o
    número saiu da lista de teste ou o cliente desligou os avisos).
    Ações `app` e `app_salvar` (permissão Configurações), `app_previa` e
    `app_enviar` (só o dono).
  Motivos: `desligado`, `sessao`, `push_endpoint`, `push_chaves`, `limite` e
  `nao_encontrado` (site); `teste_vazio`, `telefone`, `app_hora`, `app_titulo`,
  `app_titulo_longo`, `app_texto`, `app_texto_longo`, `app_desligado`,
  `app_horario`, `app_limite`, `app_limite_teste` e `app_ninguem` (painel).
- `035_incentivo_app.sql` — **incentivos para instalar o app: brinde de
  boas-vindas, convite grande depois de marcar e cartaz com QR code**.
  - Colunas novas em `ag_app_config`: `brinde_ativo` (começa desligado),
    `brinde_tipo` (`servico` = um serviço grátis, quase sempre um adicional;
    `valor` = desconto em reais), `brinde_servico_id`, `brinde_valor`, `brinde_validade_dias` (7 a
    365, padrão 30), `convite_grande` e `etiqueta_comanda` (as duas começam
    ligadas). Tabelas `ag_app_instalacoes` (uma linha por número que instalou,
    com o profissional que tinha horário com o cliente naquele dia) e
    `ag_app_brindes` (um brinde por número: disponível ou usado, validade, em
    qual comanda entrou, quanto valeu e se a linha já estava na comanda). Sem
    leitura pública: RLS ligada, sem política e sem nenhum direito de tabela
    para o site.
  - Site: `ag_app_brinde` (o cliente ganha o brinde uma vez só, quando abre o
    site como app instalado, com os avisos ligados neste celular para o número
    do login, enquanto a oferta vale e o número está liberado pelo modo do
    app). `ag_app_estado` passa a dizer a oferta, se o número tem brinde
    guardado e se o convite grande está ligado. O brinde ganho vale até a data
    de validade, mesmo se a oferta ou o app forem desligados depois.
  - Painel: ações `app_brinde` e `app_brinde_salvar` (permissão Configurações),
    `app_marcas` (quem tem o app e quem tem brinde guardado entre os clientes
    do dia ou da fila; cada pessoa só recebe o que já vê na agenda) e
    `finalizar_brinde` (permissão Finalizar): desconto em reais soma com o
    desconto digitado e é usado inteiro, de uma vez. Serviço do brinde que já
    está na comanda: só essa linha sai de graça (preço 0, sem comissão, nome
    com "(brinde do app)"); as outras linhas e os produtos ficam com valor e
    comissão cheios. Serviço que não está na comanda entra como "Nome (brinde
    do app)", sem cobrança, sem tempo e sem comissão. Comanda de R$ 0 não
    gasta o brinde em reais. Comanda já paga online por mais do que o total
    com o brinde: o banco recusa (`pago_online_maior`) e o painel abre com o
    brinde desmarcado (ele continua guardado). Desfazer ou apagar a comanda
    devolve o brinde: o item de graça sai, e a linha que já estava na comanda
    volta ao preço e ao nome de antes. As funções `ag_x_finalizar` e
    `ag_x_desfazer` não mudaram.
  - A validade do brinde é conferida contra a data da comanda (ou hoje, o que
    for menor): comanda de um dia dentro da validade ainda usa o brinde se for
    finalizada depois.
  - Se o serviço do brinde for desativado (ou virar do clube), a oferta some
    sozinha; o painel mostra "Parado" e as outras chaves continuam salvando.
  - "Tem o app" = instalou e tem um celular com os avisos ligados. A etiqueta
    só aparece para números liberados pelo modo do app (com o app desligado,
    nada aparece).
  Motivos: `brinde_indisponivel`, `brinde_servico` e `brinde_valor`.
- `036_agendamentos_futuros.sql` — **trazer para a agenda os horários que os
  clientes já marcaram no Agenda Serviço** (para o dia da troca de sistema).
  - De onde vem: a extensão do Chrome (1.9.0, "Levar os agendamentos para o
    painel novo") lê a agenda do Agenda Serviço dia a dia, só olhando, e baixa
    um arquivo `agendamentos-futuros-….json` com os horários marcados e os
    bloqueios. O dono escolhe esse arquivo no painel, em Cadastros › Trazer do
    Agenda Serviço. O arquivo tem nome e telefone de cliente: não vai para o
    Git nem para conversa nenhuma.
  - Tabela `ag_fut_lotes` (uma linha por importação) e colunas `fut_lote` e
    `as_id` em `ag_agendamentos` e `ag_bloqueios` (de qual importação veio e o
    número do registro no Agenda Serviço, para não trazer duas vezes).
  - Painel, só o dono: `fut_previa` (roda a importação inteira e desfaz no
    banco: o que a prévia mostra é o que entra), `fut_importar` (em partes de
    dias inteiros, até 400 itens por parte; a primeira cria o lote e as outras
    mandam o `lote`), `fut_lotes` (lista) e `fut_desfazer`.
  - O que entra: origem `agenda_servico`, status confirmado, preço e duração
    do serviço daqui. Profissional e serviço casam pelo nome; o que não casar
    o dono escolhe na tela (ou escolhe "Não trazer"). Horário com mais de um
    serviço que a extensão não leu entra com o serviço escolhido e uma
    observação para conferir. Profissional desativado aqui não casa sozinho
    pelo nome: só entra se o dono escolher.
  - Fim do horário: a linha seguinte da agenda de lá só vale quando fica perto
    da duração daqui (até 15 min a menos, até 30 a mais); fora disso vale a
    duração daqui. Com os serviços não lidos, vale a linha seguinte de lá,
    nunca menos que o serviço escolhido e no máximo 3 horas.
  - O que não entra: horário que já passou, o que já veio numa importação
    anterior, o mesmo cliente no mesmo horário que já existe aqui e horário
    que aqui já está ocupado por outro cliente no mesmo minuto, com o mesmo
    profissional. Estes últimos (e os de dia ou hora ilegível) voltam na lista
    `fora`, inteira, e o painel mostra todos, antes e depois de trazer.
    Horário que fica por cima de outro, cai num bloqueio ou fora do horário de
    trabalho entra como encaixe. Serviço do clube de quem não tem plano ativo
    entra, e a comanda avisa. O mesmo número de bloqueio em dias diferentes
    vira um bloqueio em cada dia.
  - **Não avisa ninguém**: sem confirmação por WhatsApp, sem aviso no painel e
    sem notificação do app, nem ao trazer nem ao desfazer (as funções dos
    gatilhos `ag_wa_tg_novo`, `ag_n_tg_novo`, `ag_app_tg_novo`, `ag_n_tg_bloq`
    e `ag_app_tg_bloq` ganharam só essa trava). Os lembretes seguem as chaves
    do WhatsApp automático, como em qualquer agendamento.
  - Desfazer tira só o que ninguém mexeu: fica o que foi atendido,
    desmarcado, remarcado, editado ou pago. Sai em partes (150 horários por
    chamada; enquanto a resposta traz `resta`, o painel chama de novo). Para
    atualizar perto do dia da troca: desfazer a importação anterior e trazer
    um arquivo novo.
  - Tempo medido aqui: 150 horários entram em 0,3 s e saem em 0,01 s. O painel
    manda dias inteiros, em partes de até 100 itens (um dia sozinho, até 150).
  Motivos: `arquivo`, `lote` e `pedaco_grande`.
- `037_avisos_sem_codigo.sql` — **ligar os avisos do app só com o número**, na
  tela inicial, sem entrar em "Meus horários" (e por isso sem o código do
  WhatsApp). Nasceu porque, com o WhatsApp da barbearia fora do ar, ninguém
  conseguia ligar os avisos.
  - Chave do dono: `ag_app_config.sem_codigo` (começa ligada), no painel em
    App do cliente › Início, "Ativar avisos sem código do WhatsApp". Desligada,
    tudo volta a ser como na 034: só liga os avisos quem entra em Meus horários
    com o código, e os celulares que ativaram sem código param de receber.
  - Site, sem login: `ag_app_situacao(barbearia, telefone, endpoint)` (o que
    mostrar na tela inicial; devolve só os 4 últimos dígitos do número a que
    os avisos deste celular pertencem), `ag_app_inscrever_direto(...)` (liga) e
    `ag_app_brinde_direto(barbearia, endpoint, instalado)` (o brinde de quem
    instala, para o número dos avisos deste celular; um por número e um por
    celular). `ag_app_preferencias` e `ag_app_remover` já valiam só com o
    endereço do celular.
  - O que continua pedindo o código: ver, remarcar e desmarcar em Meus
    horários. Nada disso mudou.
  - O que isso abre, dito sem rodeio: quem souber o número de um cliente pode
    ligar no próprio celular os avisos daquele número e passar a receber o
    lembrete dele (dia, hora e profissional). Para segurar: no máximo 3
    celulares ativos sem código por número (o mais antigo sai), 5 no total
    (com 5 que entraram com o código, o sem código é recusado: `cheio`);
    5 ativações por hora e 10 por dia por número; 20 por hora por endereço de
    internet; e a chave do dono para voltar a exigir o código.
  - `ag_app_inscricoes.sem_codigo` marca o celular que ativou assim. Quando o
    cliente entra em Meus horários naquele celular, a marca sai (gatilho
    `ag_app_insc_codigo`) e o celular passa a contar como conferido.
  - `ag_app_novos` ganhou `ip_hash` e `direto` (para os limites).
  Motivos novos: `codigo` (o dono exige o código), `telefone`, `limite` e `cheio`.
  Depois da revisão independente: religar um celular que tinha saído também conta nos limites; a chave do
  dono é lida com trava (quem ativa e o dono desligando não se cruzam); o login de Meus horários
  (`ag_app_inscrever`) passa a tirar primeiro quem ativou sem código quando o número passa de 5 celulares.
  No site: um login antigo guardado no celular, que o banco não aceita mais, não esconde o botão (vale o
  caminho sem código); a marca local dos avisos guarda o final do número (`direto:1234`), e a inscrição só é
  refeita sozinha para o número lembrado; depois de marcar com outro número, o convite liga os avisos do
  número que marcou. No painel: se salvar a chave falhar, ela volta para o que está gravado, e o texto da
  Situação fala da tela inicial do app quando a chave está ligada.

Aplicadas no banco real (horário de Brasília): 001 a 005 em 14/12/2026; 006, 007, 008, 009, 010, 011, 012 e 013 em 15/12/2026; 014, 015, 016 e 017 em 16/12/2026; 018, 019, 020, 021, 022, 023, 024, 025 (em 3 partes, mais um ajuste), 026, 027, 028, 029 e 030 em 17/12/2026; 031, 032 e 033 (em 4 partes) em 18/12/2026; 034 (em 4 partes) em 19/12/2026. Função `ag-push` versão 2 (avisos do app do cliente) publicada em 19/12/2026, junto com o site e o painel que têm o app do cliente. O app do cliente começa desligado: ninguém recebe aviso até o dono ligar no painel. 035 (em 2 partes) em 22/12/2026, com o site e o painel dos incentivos do app publicados no mesmo dia (site `dpl_Cr4JsbUGihHpQikizrskiE7vkyda`, 22/22 arquivos iguais; painel `dpl_FM3GNVSmnb337PAgRBR3thVT8V8f`, 10/10 iguais). O brinde do app começa desligado: o dono liga em Cadastros › App do cliente › Brinde. Depois de instalar, o banco real ficou igual ao do ensaio (impressão digital conferida nas duas partes), o teste com número falso passou e foi desfeito, e nada saiu para clientes. 037 (em 2 partes) em 23/12/2026, com o site e o painel dos avisos sem código publicados no mesmo dia.

- `038_ler_tudo_agenda_servico.sql` — **ler tudo do Agenda Serviço**: além dos
  horários marcados (036), entram as comandas já finalizadas, as mensalidades
  pagas do clube e o cadastro de produtos. Nasceu porque o relatório do Agenda
  Serviço parou de abrir. O arquivo vem da extensão 1.11.0 ("Ler tudo do
  Agenda Serviço", `formato: demoi-agenda-servico-completo`) e vai do
  computador do dono direto para o banco, em partes, pela tela Cadastros ›
  Trazer do Agenda Serviço. Só o dono (`as_previa`, `as_importar`).
  - Tudo entra num lote só (`ag_fut_lotes`), o mesmo dos horários, e
    "Desfazer" tira o que o lote trouxe e em que ninguém mexeu depois.
  - **Comandas finalizadas** (`ag_as_comandas`, até 300 por chamada): viram
    `ag_agendamentos` com `status 'concluido'`, `origem 'agenda_servico'`,
    `as_id` (o número de lá) e `as_imp_em`; com serviços, produtos (o estoque
    não mexe) e pagamentos, ligadas à ficha do cliente pelo telefone. O total
    é sempre o que foi pago lá: pago a menos vira desconto nas linhas, pago a
    mais vira a linha "Diferença (Agenda Serviço)", sem pagamento entra como
    "Não informada". Comissão e taxa seguem as regras daqui. Não entram: dia
    que já veio pelo relatório do mês (`imp_mes_id`), comanda que a extensão
    não abriu, a que já veio antes (mesmo `as_id`), horário desmarcado ou
    alterado no painel. O horário em aberto que veio de lá e em que ninguém
    mexeu dá lugar à comanda. Nada é avisado a ninguém.
  - **O que mudou lá** (`ag_as_sumidos`): entre os horários em aberto que
    vieram de lá, sai o que foi desmarcado lá e o que mudou de dia, hora ou
    profissional (este entra de novo no lugar certo, pelos horários do
    arquivo). O que foi alterado no painel fica. O painel só oferece isso
    quando todos os dias do período foram lidos.
  - **Clube** (`ag_as_clube`, até 150 pessoas por chamada): cada mensalidade
    paga lá entra com o dia e a forma de pagamento (`ag_clube_receb.as_id`
    guarda o número da cobrança de lá, para não repetir). Cobrança em aberto
    no painel recebe baixa; se não existe, é criada já paga; a que já está
    paga aqui não muda. Assinante ativo lá e que não existe aqui vira contrato
    novo (`cobranca 'manual'`, `importado`). Quem saiu de lá só é encerrado se
    o dono marcar a caixa, e só contrato que veio da lista de lá
    (`imp_lote`). Encerrado aqui e ativo lá: nada muda, só aparece na lista.
  - **Produtos** (`ag_as_produtos`): o que não existe é criado; o que já
    existe com preço, custo ou estoque diferente só muda se o dono marcar.
  - A prévia (`ag_x_as_previa`) é a importação de verdade, desfeita no banco.
  - `ag_x_fut_lotes` e `ag_x_fut_desfazer` foram refeitas para contar e
    desfazer também essas partes.
  - Testes: `teste_as_completo.sql` (banco), passos "ler tudo" em
    `admin.test.js` (painel) e `extensao_completo.test.js` (extensão).


### 038: o que a revisão independente mudou

- **Arquivo antigo:** um arquivo mais antigo que outro já trazido para os mesmos dias é recusado (prévia e importar, motivo `arquivo_antigo`). O lote guarda `gerado_em` no resumo. Sem isso, o arquivo antigo tiraria da agenda o que foi marcado depois dele e traria de volta o que foi desmarcado.
- **Horário em várias linhas:** um horário que ocupa várias linhas lá vem mais de uma vez com o mesmo número. O painel usa a primeira linha (a hora de início), igual à 036. Antes, cada nova importação via esse horário como "mudou".
- **Profissionais lidos:** a extensão manda `profissionais_lidos` (todas as colunas lidas). Um profissional que ficou sem nenhuma linha no período também é conferido.
- **Linha não reconhecida:** se o arquivo tem linha que a extensão não reconheceu, nada sai da agenda.
- **Produtos antes das comandas:** a venda da comanda acha o produto e usa a comissão dele.
- **Comanda com o mesmo horário em aberto aqui:** não entra ao lado (`aberto_aqui`); o dono finaliza o daqui.
- **Clube, segunda cobrança:** outra cobrança paga no mesmo mês entra como avulsa também quando vem num arquivo posterior.
- **Clube, quem já saiu:** quem não está mais ativo lá e não tem contrato ativo aqui não ganha contrato, mas o que pagou entra como recebimento do clube (`baixas_sairam`), para o valor do mês fechar.
- **Clube, encerrar quem saiu:** não encerra por um telefone a mais de outro plano, nem depois que a lista passou a ser cobrada por este sistema (`importados_online`). O desfazer devolve o contrato como estava (ativo ou pausado).
- **Produtos:** custo zerado lá é "não informado" e não apaga o custo daqui.
- **Histórico:** "Levar para a agenda" é recusado quando o mês tem dias com comandas trazidas pela extensão (`as_comandas`), para não contar em dobro.
- **Escolhas guardadas:** o painel guarda neste aparelho as escolhas de profissional e de serviço e usa de novo no arquivo seguinte.
- **Fica como está (limites conhecidos):** comanda ou cobrança já trazida não é conferida de novo se for reaberta ou anulada lá; reabrir uma comanda trazida devolve o produto ao estoque, que a importação não baixou.

## `039_brinde_no_horario.sql`: o brinde do app já entra no horário

Quem instalou o app e ativou os avisos ganha o brinde (035). Com a 039, o brinde de **serviço** não fica mais esperando alguém lembrar: ele entra sozinho no horário do cliente.

- **Chave:** `ag_app_config.brinde_no_agendamento` (padrão ligado). No painel: App do cliente › Brinde › "Marcar o brinde junto com o horário do cliente". Desligada, tudo volta a ser como na 035.
- **Quando entra:** ao marcar um horário (site ou painel) com o brinde guardado; ao ganhar o brinde já tendo horário marcado (vai para o mais próximo); ao ligar a chave; e uma vez na instalação, para os brindes que já estavam guardados.
- **Como entra:** uma linha do serviço a R$ 0,00, com "(brinde do app)" no nome e duração 0 (não ocupa tempo na agenda). Se o cliente já tinha marcado esse mesmo serviço, a linha dele passa a R$ 0,00 em vez de entrar outra. Com pagamento online aberto ou feito, o preço não muda e o brinde continua guardado.
- **Situações:** `disponivel` (guardado), `reservado` (dentro de um horário), `usado`.
- **Cancelou ou faltou:** a linha sai (ou volta ao preço normal) e o brinde passa para o próximo horário do cliente; sem outro horário, volta a ficar guardado. Desfazer o cancelamento coloca de novo.
- **Finalizou:** vira `usado`. Se a equipe tirou a linha antes de finalizar, o brinde volta a ficar guardado.
- **Validade:** só entra em horário até o "vale até" do brinde.
- **Brinde em dinheiro:** não muda; continua sendo usado ao finalizar.
- **Avisos:** nada é enviado a ninguém por causa disso.
- **Site:** o cartão do brinde e a tela de horário confirmado dizem "Já está no seu horário de dd/mm às hh:mm".
- **Teste:** `testes/teste_brinde_horario.sql`.

## `040_cortesia.sql`: plano de cortesia (assinante com valor zero)

Para o plano que a barbearia dá a um colaborador ou a um cliente convidado. Contrato com **valor zero = cortesia**.

- **Como marcar:** no painel, em Clube › Contratos, a caixa "Cortesia (não cobra mensalidade)" aparece ao editar um contrato e ao cadastrar um assinante novo. Marcada, o valor fica travado em 0,00. No cadastro novo, a cortesia pula a etapa "Forma de cobrança".
- **Quem pode:** quem já pode editar contratos do clube (o dono, ou alguém da equipe com acesso ao Clube). Não há regra nova de acesso.
- **O que muda:** não gera mensalidade, nunca fica em atraso nem inadimplente por mensalidade, não recebe mensagem de cobrança (WhatsApp ou app) e não tem nada a pagar no site.
- **O que não muda:** marca os serviços do plano normalmente e os atendimentos continuam contando nas horas do clube (valor-hora dos barbeiros). Cobrança avulsa continua valendo e, vencida, conta como atraso.
- **Mensalidade em aberto já guardada:** fica escondida enquanto durar a cortesia. Mensalidade já recebida continua no histórico.
- **Ao tirar a cortesia:** as mensalidades do tempo de cortesia viram "Cortesia" (não cobradas) e não dívida; o que estava em aberto antes da cortesia volta a aparecer. Marcar e desmarcar no mesmo dia não perdoa nada.
- **Coluna:** `ag_assinantes.cortesia_desde` (dia em que a cortesia começou; vazio quando o contrato tem valor).
- **Lista e ficha:** etiqueta "Cortesia", filtro "Cortesias" e a contagem no resumo (`resumo.cortesias`). A ficha diz "Sem cobrança desde dd/mm/aaaa" e não mostra o botão "Cartão recusado".
- **Limites:** uma situação "Inadimplente" marcada à mão continua como está. Plano com preço zero não existe (mínimo R$ 1,00), então a cortesia vem sempre do valor do contrato. Se quem tem cortesia comprar um plano pelo site, o contrato volta ao preço do plano e o tempo de cortesia não é cobrado.
- **Na instalação:** nenhum contrato muda de valor. Só passa a ser cortesia o que o dono marcar depois.
- **Teste:** `testes/teste_cortesia.sql` e dois passos em `testes/admin.test.js`.

## `041_tempo_comanda.sql`: tempo da comanda na agenda + cancelar a cobrança e encerrar o plano

Duas opções do painel numa instalação só.

### Tempo na agenda (comanda em aberto)

Até aqui o horário ocupava sempre a soma do tempo dos serviços. Agora dá para dizer quantos minutos ele ocupa na agenda (cliente que demora mais, corte rápido, encaixe apertado).

- **Como mudar:** na comanda em aberto, linha "Tempo na agenda" › "Alterar". Minutos de 5 em 5, de 5 minutos a 12 horas. "Voltar ao tempo dos serviços" desfaz o ajuste.
- **Quem pode:** quem já pode editar a comanda (acesso de agendar ou de finalizar). Não há regra nova de acesso; a ação é a mesma `comanda_salvar`, com a chave `tempo_min` (vazio = voltar ao tempo dos serviços).
- **O que é conferido:** só o tempo a mais (fechamento, horário de trabalho, bloqueio, outro horário). Se chocar, o painel pergunta "Salvar mesmo assim, como encaixe?". Diminuir nunca é recusado.
- **O que muda:** só o espaço na agenda (`fim` e `duracao_min` do horário). Preço, comissão e as horas do clube continuam pelo tempo de cada serviço. Nenhuma mensagem é enviada ao cliente.
- **Marca:** `ag_agendamentos.tempo_manual`. A comanda mostra a etiqueta "Ajustado". Digitar o próprio tempo dos serviços desfaz a marca.
- **O ajuste acompanha o horário:** ao remarcar ou arrastar (inclusive para outro profissional), o tempo ajustado continua o mesmo. Ao trocar serviços, cresce ou diminui o tempo do serviço que entrou ou saiu.
- **No site:** quando o cliente remarca um horário com tempo ajustado, a lista de horários livres já conta o tempo ajustado (`ag_cli_dur`), e o horário novo fica com ele.
- **Só na comanda em aberto:** finalizada, cancelada ou falta não muda de tempo.

### Cobrança do clube: cancelar e encerrar o plano

- **Como usar:** na tela da cobrança (Clube › Cobranças, ficha do assinante ou comanda), botão "Cancelar cobrança e encerrar o plano", com confirmação. Aparece só quando o contrato ainda não está encerrado.
- **O que faz:** cancela aquela cobrança e encerra o contrato na mesma hora (o mesmo que salvar o contrato como Encerrado: `status = cancelado`, `cancelado_em` = hoje). O plano para de gerar cobranças e o cliente não marca mais os serviços do clube.
- **O que não faz:** outras cobranças vencidas do mesmo assinante continuam na lista; cobrança já recebida não é cancelada (e o plano não é encerrado). Dá para reativar depois em Contratos.
- **Quem pode:** quem já pode mexer no Clube. A ação é a mesma `cobranca_cancelar`, com `encerrar: true`; sem a chave, tudo continua como antes.

- **Na instalação:** nenhum horário e nenhum contrato mudam. Entra 1 coluna e 5 funções são trocadas (`ag_x_comanda_salvar`, `ag_x_remarcar`, `ag_x_dia`, `ag_cli_dur`, `ag_x_cobranca_cancelar`). O site continua podendo chamar as mesmas funções de antes.
- **Teste:** `testes/teste_tempo_comanda.sql` e dois passos em `testes/admin.test.js`.

## `042_sem_telefone_desconto_produtos.sql`: agendar sem telefone + desconto de membro nos produtos

Duas mudanças do painel numa instalação só.

### Cliente sem telefone (só pelo painel)

Tem cliente que não tem telefone. Agora o painel marca o horário só com o nome.

- **Como usar:** no Novo agendamento, deixe o campo Telefone vazio e coloque o nome. Na comanda em aberto, "Editar" o cliente e deixar o WhatsApp vazio tira o número; preencher põe de volta.
- **Opção:** Configurações › Agenda e site › "Deixar agendar sem telefone pelo painel" (`ag_config.agendar_sem_telefone`, vem ligada). Desligada, o painel volta a exigir o telefone e não deixa tirar o número de uma comanda; horário que já está sem telefone continua editável.
- **Como fica guardado:** `cliente_telefone = ''` e `cliente_chave = 'sem:' || uuid`, uma chave só daquele horário (a série recorrente inteira usa a mesma). Como a chave não é telefone e não se repete, nada é misturado entre dois clientes sem telefone: crédito, histórico de faltas e limite ficam cada um no seu horário.
- **O que ele não tem:** não entra em Clientes, não recebe WhatsApp nem aviso do app, e a comanda não mostra os botões de WhatsApp. Serviço do clube é recusado (`clube_telefone`: precisa do telefone do assinante), tanto ao marcar quanto ao tirar o número de uma comanda do clube.
- **Vazio é vazio:** só vale campo sem nenhum número. De 1 a 9 dígitos continua "Telefone inválido".
- **No site:** nada muda. O WhatsApp continua obrigatório (`ag_agendar` não foi tocada).

### Desconto de membro nos produtos

Até aqui o desconto de membro só existia no produto que tivesse o próprio percentual; os outros saíam pelo preço cheio. Agora há um desconto geral, e ele entra sozinho.

- **Geral:** Configurações › Clube › "Desconto dos membros nos produtos (%)" (`ag_config.clube_desc_produtos`, vem com 10; de 0 a 100).
- **Por produto:** em Produtos, o campo "Desconto para membros do clube (%)" vazio usa o geral; um número vale só para aquele produto; 0 deixa o produto sem desconto. `ag_produtos.desconto_clube` passa a aceitar vazio.
- **Na comanda:** o produto adicionado na comanda de um membro já entra com o desconto (como antes, agora com o geral).
- **Na venda de produto (balcão):** campo novo "Cliente do clube (opcional)". Ao escolher um membro com direito ao desconto, o preço de cada produto vira o de membro e a caixa "Dar 10% de desconto" some (não soma dois descontos). Preço mexido à mão fica como está. A venda não fica ligada ao cliente; o campo serve só para o preço.
- **Quem tem direito:** o mesmo de sempre (`ag_membro_desc`): assinante ativo; em atraso só se a opção "Dar o desconto também a quem está com a mensalidade em atraso" estiver ligada.
- **O preço é do painel:** o banco continua aceitando o preço que o painel manda (dá para mexer à mão). `ag_preco_prod_m` foi atualizada para a mesma regra.

- **Na instalação:** entram 2 colunas em `ag_config` e 5 funções são trocadas (`ag_x_agendar`, `ag_x_comanda_salvar`, `ag_x_config_salvar`, `ag_x_produto_salvar`, `ag_preco_prod_m`). Único dado que muda: produto com desconto de membro 0 passa a "vazio", ou seja, passa a usar o geral de 10%. Isso acontece só na primeira vez; rodar de novo não apaga um 0 posto depois. Nenhum horário muda e nenhuma mensagem é enviada.
- **Teste:** `testes/teste_sem_telefone.sql` e quatro passos em `testes/admin.test.js`.

## `043_vendas_historico_bloqueios_varios.sql`: histórico de vendas de produtos + apagar vários bloqueios

Duas mudanças do painel numa instalação só.

### Histórico de vendas de produtos (editar e cancelar)

Em Produtos entra a aba "Histórico de vendas" (para quem tem acesso ao Caixa ou aos Relatórios).

- **O que mostra:** período (30 dias por padrão, até 366), filtro por produto e por quem ofereceu, resumo (vendas, unidades, total), os mais vendidos e a lista por dia. Cada venda diz de onde veio: balcão, comanda ou Agenda Serviço. A lista traz as 300 mais recentes do período.
- **Editar:** só a venda de balcão, com acesso ao Caixa. Dá para mudar produtos, quantidade, preço, desconto (em R$), quem ofereceu, forma de pagamento e o dia. A venda continua a mesma (`venda_ref` e a hora do registro não mudam), o estoque é acertado e o pagamento é refeito pela mesma conta do registro (`ag_x_venda`).
- **Comissão ao editar:** com o mesmo profissional, o produto que já estava na venda fica com o percentual do dia da venda; produto novo ou troca de quem ofereceu usa o percentual de hoje.
- **Cancelar:** a venda sai, o pagamento sai do Caixa e o estoque volta (como o "desfazer venda" do Caixa, que continua existindo e agora também fica registrado).
- **Registro:** `ag_vendas_log` guarda cada edição e cada cancelamento, com como era, como ficou, quem fez e quando. O histórico mostra "Editada" na venda e a lista "Vendas canceladas no período".
- **O que não muda por aqui:** venda feita na comanda (muda pela comanda, na agenda) e venda que veio do Agenda Serviço (só consulta). Motivo `venda_fixa`.
- **Comissão só para quem vê Relatórios:** com acesso só ao Caixa, a resposta de `ag_x_vendas` vem sem nenhum valor de comissão.
- **Ações do painel:** `vendas` (Caixa ou Relatórios), `venda_editar` (Caixa) e `venda_desfazer` (Caixa, já existia).

### Apagar vários bloqueios de uma vez

Em Bloqueios e vagas › Bloqueios: filtro por profissional, período (90 dias ou 12 meses) e o botão "Selecionar vários".

- **Como usar:** toque em "Selecionar vários", marque os bloqueios (ou "Selecionar todos") e toque em "Apagar selecionados". Se algum se repete, o painel pergunta se apaga só os selecionados ou também as próximas repetições.
- **Quem pode:** a mesma regra de apagar um (`ag_adm_permite_extra`): precisa do acesso "bloquear"; o bloqueio de um profissional pede a agenda de todos ou ser o próprio; o de "todos os profissionais" pede Configurações. Se um dos escolhidos não puder ser apagado, nada é apagado.
- **Avisos:** o painel recebe um aviso só ("N horários, de dd/mm a dd/mm"), e não um por bloqueio. Quem está na fila de espera com o app recebe o aviso de vaga como ao apagar um bloqueio por vez.
- **Ação do painel:** `desbloquear_varios` (`ids`, até 5000 por vez, e `serie: 'proximos'`).

- **Na instalação:** entra a tabela `ag_vendas_log` (vazia, fechada para o site) e 4 funções novas; 3 são trocadas (`ag_x_venda_desfazer`, `ag_adm_exec_extra`, `ag_adm_permite_extra`). Nenhum dado existente muda e nenhuma mensagem é enviada.
- **Teste:** `testes/teste_vendas_historico.sql` e três passos em `testes/admin.test.js`.

## `044_encerrar_exclui_contrato.sql`: encerrar o plano tira o contrato da lista

Pedido do dono: ao cancelar uma assinatura, o contrato sai do painel; se o cliente voltar, cadastra-se um contrato novo.

- **O que muda:** encerrar um contrato (ficha › "Encerrar contrato", Situação "Encerrado" ou cobrança › "Cancelar cobrança e encerrar o plano") deixa o contrato excluído (`excluido`), com a data em `saiu_em`. Ele some de Contratos, das cobranças em aberto ou vencidas e do atraso; os outros telefones do plano saem junto; o site deixa de reconhecer o número como do clube.
- **O que ele já pagou continua:** os recebimentos (`ag_clube_receb`), o valor do clube e as cobranças recebidas (`ag_cob_ciclos` traz, de quem saiu ou foi excluído, só o que está pago). No painel, a cobrança recebida mostra "Contrato: Encerrado".
- **Panorama do clube:** quem saiu continua contando como "Encerrado" no mês da saída e como "Ativo" nos meses anteriores (`ag_x_clube_resumo` considera `saiu_em`).
- **Voltou:** cadastrar o mesmo número de novo cria um contrato novo (a mesma linha, zerada: `desde` de hoje, sem `saiu_em`, sem marca de importado). O que ficou sem pagar do contrato antigo é apagado; a mensalidade já paga do mês da volta vira recebimento avulso ("contrato anterior"), para o contrato novo ter a sua primeira mensalidade. Vale também para a compra do plano pelo site.
- **"Excluir" continua existindo**, para o contrato cadastrado por engano: some da lista e não conta como saída (`saiu_em` fica vazio).
- **Opção:** Configurações › Clube › "Ao encerrar um plano, tirar o contrato da lista" (`ag_config.clube_encerrar_exclui`, ligada). Desligada, volta a ser como antes: fica na lista como Encerrado e dá para reativar.
- **Encerrados de antes:** a instalação não muda nenhum contrato. Com a opção ligada, Contratos mostra "N contratos encerrados ainda estão na lista" e o botão "Tirar da lista" (ação `assinantes_tirar`, acesso ao Clube), que tira todos de uma vez com a data em que cada um foi encerrado. Sem encerrados, o filtro "Encerrados" some.
- **Outras portas:** "encerrar quem saiu" ao trazer o arquivo do Agenda Serviço (038) e a importação de lista (008 e 033) continuam como eram: deixam o contrato na lista como Encerrado, e o botão "Tirar da lista" resolve. Contrato que volta à lista por qualquer caminho perde a marca de saída (gatilho `ag_assin_volta`).
- **Na instalação:** entram 2 colunas (`ag_config.clube_encerrar_exclui`, `ag_assinantes.saiu_em`), 3 funções novas (`ag_assin_sair`, `ag_assin_volta`, `ag_x_assinantes_tirar`) e 7 são trocadas (`ag_x_assinante_salvar`, `ag_x_cobranca_cancelar`, `ag_cob_ciclos`, `ag_x_clube_resumo`, `ag_x_config_salvar`, `ag_adm_exec_extra`, `ag_adm_permite_extra`). Nenhum contrato, cobrança ou recebimento muda e nenhuma mensagem é enviada.
- **Teste:** `testes/teste_encerrar_exclui.sql` e três passos em `testes/admin.test.js`.

## `045_lista_clientes.sql`: trazer a lista de clientes do Agenda Serviço

O Agenda Serviço exporta a lista de clientes num arquivo `.csv`. Esta migração recebe a lista em partes, pela mesma chave de uso único das outras cargas (`ag_imp_carga`, ações `cli_lote`, `cli_parte` e `cli_fim`). Quem lê o arquivo e manda é `ferramentas/importar-agenda-servico/clientes.py`.

- **O que entra:** nome, telefone, nascimento, a data do último agendamento de lá (`ag_clientes.ultimo_as`, só quando já passou) e o serviço desse agendamento (`ultimo_as_servico`). CPF, CNPJ, observação e valor do arquivo não entram.
- **Quem já está em Clientes:** o nome e o telefone não mudam; só entra o que estava vazio (nome, nascimento) e a data de lá, quando é mais nova que a guardada.
- **Telefone que não serve fica de fora:** o programa separa o curto, o de DDD que não existe e o "cortado" (digitado com +55, que o Agenda Serviço cortou no fim); o banco recusa o que não tem 10 ou 11 números.
- **Lote:** cada carga é uma linha de `ag_cli_listas` (fechada para o site), com a conta de recebidos, novos, já existentes e de fora. Só o cliente que a lista criou leva a marca (`lista_id`). Se uma carga parar no meio, rodar de novo abre outro lote e o que a anterior criou passa para ele.
- **Desfazer:** `ag_imp_cli_desfazer(barbearia, lote)`, só por dentro do banco. Apaga quem a lista criou e continua sem uso (sem horário, contrato, fila, crédito, app, conversa nem edição no painel); os outros ficam, sem a marca. O que foi preenchido em quem já existia não volta atrás.
- **No painel:** em Clientes, quem ainda não tem visita no sistema novo mostra "última dd/mm/aaaa (Agenda Serviço)" e a lista sem busca ordena pela data mais nova entre as duas. A ficha mostra "No Agenda Serviço: último agendamento em ..." com o serviço.
- **Relatório:** "Clientes novos" não conta quem a lista criou (`lista_id` preenchido): eram clientes de antes, não do mês da carga.
- **Mensagens:** nenhuma. Não existe gatilho nem aviso ligado ao cadastro de clientes.
- **Na instalação:** entram a tabela `ag_cli_listas`, 3 colunas em `ag_clientes` e 4 funções novas (fechadas para o site); 3 são trocadas (`ag_imp_carga`, `ag_x_clientes`, `ag_x_relatorio`). Nenhum cliente muda.
- **Teste:** `testes/teste_lista_clientes.sql` e um passo em `testes/admin.test.js`.

## `046_vencimento_e_taxa_do_clube.sql`: vencimento do plano na comanda e taxa das mensalidades

- **Vencimento na comanda:** a ficha do cliente que a comanda já pede (`ag_x_cliente`) passa a trazer `plano`: nome do plano, valor, se é cortesia e a `proxima` mensalidade ainda não recebida (a mais antiga em aberto, vencida ou cobrada pelo Agenda Serviço, até 400 dias à frente). A comanda mostra "Vence dia dd/mm/aaaa" numa caixa azul; quando já existe cobrança em aberto até o dia do horário, continua valendo o aviso vermelho de antes, que já traz o vencimento e o "Dar baixa".
- **Receber adiantado:** o botão **Receber mensalidade** da comanda abre essa próxima mensalidade mesmo antes de vencer (o banco já aceitava; faltava o caminho pela comanda). Pede acesso ao Clube.
- **Quem vê:** quem abre a comanda vê o vencimento, mesmo sem acesso a Clientes (`ag_adm_filtrar` deixa passar `plano`, sem o telefone do titular). O botão de receber só aparece para quem cuida do Clube.
- **Taxa da forma de pagamento:** `ag_clube_receb` ganhou `taxa_pct` e `taxa_valor`. Ao receber uma cobrança (`ag_x_cobranca_pagar`) ou lançar um recebimento à mão (`ag_x_clube_receb_salvar`), a taxa é a da forma de pagamento com aquele nome (`ag_forma_taxa`), pelo mesmo critério da comanda: valor x taxa da forma. Forma que não está cadastrada (ex.: "Agenda Serviço Pay") fica com taxa zero. O pagamento online entra pela mesma função, com a taxa das formas "InfinitePay Pix" e "InfinitePay Cartão".
- **Relatório:** `taxas` passa a somar a das mensalidades (`taxas_comandas` + `taxas_clube`) e ela sai do "Fica pra casa". `formas_clube` traz o que foi lançado em Clube › Recebimentos no período, por forma (valor, taxa, líquido, quantidade).
- **O que não muda:** o valor do clube que vai para os profissionais (valor-hora) continua pelo valor cheio; a taxa não sai dele. O que foi recebido antes desta migração fica com taxa zero; nada é recalculado.
- **Na instalação:** 2 colunas novas em `ag_clube_receb` (zero em tudo o que existe), 1 função nova (`ag_forma_taxa`, fechada para o site) e 6 trocadas. Nenhum recebimento, cobrança ou contrato muda e nenhuma mensagem é enviada.
- **Teste:** `testes/teste_taxa_clube.sql` e um passo em `testes/admin.test.js`.

## `047_valor_do_clube_pelo_vencimento.sql`: valor do clube pelo vencimento, igual ao Agenda Serviço

- **O problema:** o valor do clube de um período era o que foi **pago** no período. O Agenda Serviço conta as cobranças com **vencimento** no período que já foram recebidas. Uma mensalidade de novembro paga em dezembro entrava em dezembro aqui e em novembro lá, e os dois totais não fechavam.
- **A regra nova:** cada recebimento do clube conta no dia do vencimento da cobrança que ele pagou (`ag_cobrancas.receb_id`). Recebimento sem cobrança (lançado à mão em Clube › Recebimentos, ou de quem já saiu do clube) conta no dia em que foi lançado. A conta fica em `ag_clube_receb_ref(barbearia, de, ate)`.
- **A escolha:** `ag_config.clube_valor_por`, em Configurações › Clube › **Valor do clube de cada mês**: `vencimento` (padrão) ou `pagamento` (como era até a 046; a 049 corrigiu essa opção nos meses com relatório parcial e mostrou que ela é a conta do Relatório do Agenda Serviço).
- **Onde vale:** valor do clube e valor-hora (`ag_clube_pool`, usado pelo Relatório e pela tela do Clube), a taxa das mensalidades e o quadro "mensalidades por forma de pagamento" do Relatório. Com `vencimento`, o "Recebido" do quadro Uso do clube passa a bater com o "Recebidas" do quadro Cobranças, a menos de recebimentos sem cobrança.
- **Onde não vale:** Clube › Recebimentos continua listando pelo dia do pagamento (é o extrato do que entrou). A ficha do assinante também.
- **Meses que vieram do Agenda Serviço:** com `vencimento`, o valor do clube do relatório de lá (`ag_imp_meses.agenda_resumo.clube_pool`) só vale para os meses anteriores à lista de assinantes (`ag_clube_base`: primeiro dia do mês da lista mais antiga, terminada e não desfeita). Do mês da lista em diante o painel conhece as mensalidades e o valor sai delas (`ag_clube_mes_do_relatorio`). Sem lista nenhuma, ou com `pagamento`, tudo fica como era.
- **O que não muda:** nenhum dado. Cobranças, recebimentos, contratos e taxas já gravadas ficam como estão; só muda em que período cada recebimento é contado. Comissão de comanda e de produto não mudam.
- **Equipe sem acesso ao Relatório:** quem cuida do Clube sem ver o Relatório não vê valor-hora num período que tem horas de clube vindas do Agenda Serviço e valor do clube vindo das mensalidades do painel (`so_horas` em `ag_adm_filtrar`). Dividir o valor do mês todo só pelas horas marcadas aqui daria um número errado; o valor-hora completo fica no Relatório.
- **Na instalação:** 1 coluna nova em `ag_config` (nasce `vencimento`), 1 índice (`ag_cob_receb`), 3 funções novas fechadas para o site (`ag_clube_base`, `ag_clube_mes_do_relatorio`, `ag_clube_receb_ref`) e 5 trocadas (`ag_clube_pool`, `ag_imp_clube_periodo`, `ag_x_relatorio`, `ag_x_config_salvar`, `ag_adm_filtrar`). Nenhuma mensagem é enviada.
- **Teste:** `testes/teste_valor_clube.sql` e o passo da mensalidade adiantada em `testes/admin.test.js` (troca a opção pelo painel e confere o Relatório nas duas contas). `testes/teste_taxa_clube.sql` roda com `pagamento`, porque confere a taxa no dia em que o dinheiro entrou.

## `048_horas_do_clube_pelo_tempo_padrao.sql`: horas do clube pelo tempo padrão do serviço, igual ao Agenda Serviço

- **O problema:** as horas de clube somavam o tempo que cada item ocupou na agenda, que é o tempo próprio do profissional quando ele tem um (`ag_barbeiro_servico.duracao_min`). O Agenda Serviço conta cada serviço do clube pelo tempo padrão do serviço, igual para todos. Quem tem tempo próprio maior ficava com uma parte maior do valor do clube aqui do que lá. Além disso, a linha "assinatura" sem nome de serviço do relatório de lá (a mensalidade paga na barbearia) tinha entrado pela 032 como "Serviço do clube" de 30 minutos e contava como atendimento.
- **A regra nova:** cada item de clube conta `ag_servicos.duracao_min` do serviço dele (`ag_clube_min`). Item sem tempo continua sem tempo; serviço que não está no cadastro continua com o tempo gravado no item. As linhas "assinatura" sem nome que vieram do relatório (`ag_clube_sem_nome`: comanda de mês importado, sem serviço, nome "Serviço do clube") ficam fora das horas, dos atendimentos e dos serviços usados.
- **A escolha:** `ag_config.clube_horas_por`, em Configurações › Clube › **Horas do clube**: `padrao` (padrão) ou `barbeiro` (como era até a 047, com as linhas "assinatura").
- **Onde vale:** horas, valor-hora e a parte de cada profissional no Relatório (`ag_x_relatorio`), a tela do Clube (`ag_x_clube_resumo`), a ficha do assinante (`ag_x_assinante`) e a divisão do valor do clube nos meses que vieram do relatório do Agenda Serviço (`ag_imp_clube_periodo`: com `padrao` o total do mês é somado na hora; com `barbeiro` continua o total gravado em `agenda_resumo.clube_min`).
- **Cuidado:** o tempo padrão é o do cadastro de hoje. Mudar o tempo padrão de um serviço do clube muda a conta das horas dos meses anteriores.
- **O que não muda:** nenhum dado. Agenda, comandas, durações gravadas, cobranças e recebimentos ficam como estão. O valor do clube do período não muda; muda como ele é dividido entre os profissionais e o valor-hora.
- **Na instalação:** 1 coluna nova em `ag_config` (nasce `padrao`), 3 funções novas fechadas para o site (`ag_clube_horas_padrao`, `ag_clube_min`, `ag_clube_sem_nome`) e 5 trocadas (`ag_imp_clube_periodo`, `ag_x_relatorio`, `ag_x_clube_resumo`, `ag_x_assinante`, `ag_x_config_salvar`). O site continua podendo chamar as mesmas funções. Nenhuma mensagem sai.
- **Teste:** `testes/teste_horas_clube.sql` e o passo "Horas do clube" em `testes/admin.test.js`.
- **No banco real (26/12/2026):** instalada como `ag_048_horas_do_clube_pelo_tempo_padrao`, numa chamada só. Antes e depois, a impressão digital do banco real ficou igual à do ensaio local (1655 e 1660 objetos; 46 funções abertas ao site nas duas). Para comparar, a impressão local roda com a mesma ordem de esquemas do banco real (`"$user", public, extensions`). Teste desfeito no fim (`raise exception`): de setembro a dezembro, as horas e os atendimentos do Relatório e da tela do Clube batem com uma conta feita por fora nas duas opções, o valor do clube é o mesmo nas duas, as partes dos profissionais somam o valor, e a troca da opção grava e volta. Nenhuma mensagem saiu e nada do teste ficou gravado.

## `049_valor_do_clube_pelo_pagamento.sql`: "Pelo dia do pagamento" igual ao Relatório do Agenda Serviço

- **O que descobrimos:** o Agenda Serviço faz duas contas. A tela Assinatura soma as mensalidades pelo vencimento (a 047 copiou essa). O **Relatório**, que divide o valor do clube entre os profissionais, soma pelo **dia do pagamento**, de qualquer vencimento. Conferido ao centavo com o relatório parcial de dezembro/2026.
- **O problema:** na opção `pagamento`, todo mês que tinha relatório importado usava o valor do relatório, até o mês parcial. Em dezembro, os dias do relatório parcial ficavam com o valor de lá (sem os pagamentos lançados depois e sem a parte do dono), em vez das mensalidades que o painel já conhece.
- **A regra nova:** as duas opções dividem os meses do mesmo jeito (`ag_clube_mes_do_relatorio`): mês que termina antes da primeira lista de assinantes (`ag_clube_base`) usa o valor do relatório; dali em diante usa as mensalidades do painel. Com `pagamento`, o mês soma tudo que foi pago nele. Sem lista de assinantes, nada muda (todo mês importado continua no valor do relatório).
- **O que não muda:** nenhum dado, a opção gravada (`ag_config.clube_valor_por`), a conta pelo vencimento e os meses anteriores à lista de assinantes.
- **Na instalação:** 1 função trocada (`ag_clube_mes_do_relatorio`), fechada para o site. Nenhuma tabela, coluna ou função nova.
- **Painel:** os textos de Configurações › Clube › Valor do clube de cada mês e do cartão "Clube · mensalidades por forma de pagamento" dizem qual opção bate com o Relatório e qual bate com a tela Assinatura de lá.
- **Teste:** `testes/teste_valor_pagamento.sql`.
- **No banco real (26/12/2026):** instalada como `ag_049_valor_do_clube_pelo_pagamento`. Antes e depois, a impressão digital do banco real ficou igual à do ensaio local (1660 objetos; 46 funções que o site pode chamar). A conferência no banco real (um bloco que se desfaz no fim) passou: com `pagamento`, dezembro soma o que foi pago no mês e o Relatório e a tela do Clube mostram o mesmo valor; com `vencimento` nada mudou; setembro a novembro iguais nas duas opções; nenhuma mensagem saiu. Depois, com a aprovação do dono, a opção gravada passou a `pagamento` (pela `ag_x_config_salvar`) e o painel foi publicado.

## `050_partes_do_clube_pelo_relatorio.sql`: nos meses fechados do relatório, a parte de cada profissional é a do relatório de lá

- **O que mudou:** nos meses que vieram do relatório do Agenda Serviço e já fecharam (antes da primeira lista de assinantes), o valor do clube do mês já era o do relatório. A divisão entre os profissionais era refeita pelas horas contadas no painel e ficava alguns reais diferente da coluna "Assinaturas" de lá. Agora, quando o período do Relatório cobre o mês inteiro, a parte de cada profissional nesse mês é a do relatório de lá.
- **O resto do período:** o que sobra do valor do clube (outros meses, dias fora desses meses, pagamento online lançado aqui) continua dividido pelas horas, só com as horas de fora desses meses. Um período com dois meses dá a soma dos dois meses separados.
- **Continua pelas horas:** período que pega só um pedaço do mês; mês que ainda não fechou; valor do clube digitado no Relatório; mês em que a soma das partes do relatório não fecha com o valor do clube do mês (por exemplo, profissional que entrou no cadastro depois de o mês ir para a agenda: é só levar o mês de novo); e quando a escolha está em "Pelas horas do painel".
- **A escolha:** `ag_config.clube_partes_por` (`relatorio`, que é como nasce, ou `horas`), em Configurações › Clube › "Parte de cada profissional nos meses do relatório do Agenda Serviço".
- **O que não muda:** valor do clube, horas e valor-hora mostrados; a comissão do clube continua sendo a parte × o percentual do cadastro. Nenhum dado é alterado.
- **No Relatório:** `clube.partes_relatorio` diz quantos meses do período valeram pelo relatório de lá e `clube.partes_valor` quanto veio deles; o painel explica isso no cartão do clube.
- **Funções novas (fechadas para o site):** `ag_imp_partes_meses(b, de, ate)` e `ag_imp_partes(b, meses)`.
- **Testes:** `testes/teste_partes_relatorio.sql` (19 conferências) e um passo no teste do painel.
- **No banco real (26/12/2026):** instalada; o banco ficou idêntico ao ensaio e o site continua podendo chamar as mesmas 46 funções. A escolha nasceu em "Igual ao relatório de lá". Conferência sem deixar nada gravado: em setembro, outubro e novembro a parte de cada profissional ficou igual à coluna Assinaturas do relatório e a soma fecha com o valor do clube; valor, horas, valor-hora e faturamento iguais a antes; em "Pelas horas do painel" o Relatório dá exatamente o de antes da 050; dezembro igual nas duas escolhas; nenhuma mensagem saiu. Painel publicado com a opção nova.

## `051_quem_recebe_avisos.sql`: quem já estava na agenda não recebe as mensagens do horário

- **Por quê:** o WhatsApp do painel vai ser ligado com a agenda já cheia. Os horários que vieram do Agenda Serviço já são avisados por lá, e os marcados à mão no painel antes da troca também não devem receber. Sem isso, ligar o envio programava lembrete para todos os horários futuros.
- **Duas escolhas em `ag_wa_config`, as duas nascem ligadas:**
  - `so_novos`: só recebe quem marcou a partir de uma data e hora. A data é `avisar_desde` quando o dono escolhe uma; em branco, vale `avisar_auto_em`, o momento em que o envio começou a chegar aos clientes de verdade (ligou fora do modo de teste, ou saiu do modo de teste com o envio ligado). Esse momento é gravado de novo cada vez que isso acontece.
  - `pular_agenda_servico`: horário com `origem = 'agenda_servico'` não recebe, inclusive o que for trazido de lá depois.
- **Modo de teste:** ligar em modo de teste não grava o momento. Ao liberar para todos, o momento é gravado e o que estava esperando na fila para quem marcou antes (inclusive durante o teste) é cancelado.
- **O que o horário de fora deixa de receber:** confirmação, lembretes (véspera, "X antes" e extra), "seu horário mudou", "seu horário foi desmarcado" e a confirmação para o número novo quando o telefone é trocado na comanda.
- **O que não muda:** respostas do cliente, mensagens do clube, cobrança da comanda, mensagem de teste e os avisos do app do cliente.
- **Ao salvar no painel:** o que estava esperando na fila para um horário que passou a ficar de fora é cancelado (motivo "horário não recebe avisos"); quem passou a receber ganha os lembretes (`ag_wa_completar`), sem mexer nos que já estavam esperando.
- **No painel:** WhatsApp › Ajustes › Avisar clientes ("Só avisar quem marcar a partir de uma data", "Marcou a partir de", "Horário que veio do Agenda Serviço não recebe"). O Início, a pergunta ao ligar e a pergunta ao liberar para todos dizem quem recebe e quantos ficam de fora (`alcance.horarios`, `alcance.sem_aviso`, `alcance.sem_aviso_as`). O painel só manda a data quando o campo foi mudado.
- **Envio já ligado antes da 051:** fica sem momento gravado até o primeiro salvar no painel, que grava o momento e cancela o que estava esperando para quem já estava na agenda.
- **Funções novas (fechadas para o site):** `ag_wa_pular(config, agendamento)` e `ag_wa_completar(b)`. Novas versões de `ag_wa_agendar_msgs`, `ag_wa_tg_upd`, `ag_x_wa`, `ag_x_wa_salvar` e `ag_x_comanda_salvar`.
- **Limite conhecido:** horário que veio do Agenda Serviço e é remarcado no painel continua de fora (a origem não muda).
- **Testes:** `testes/teste_quem_recebe.sql` (36 conferências) e passos no teste do painel. Uma revisão independente apontou o caso do modo de teste, corrigido antes de instalar.
- **No banco real (27/12/2026):** instalada com o envio desligado; o banco ficou idêntico ao ensaio e o site continua podendo chamar as mesmas 46 funções. Conferência sem deixar nada gravado (o envio foi ligado só dentro do bloco desfeito): ao liberar para todos, nenhum dos horários que já estavam na agenda entrou na fila; com as duas escolhas desligadas, entrariam também os do Agenda Serviço, como antes. As duas escolhas nasceram ligadas e o momento ficou em branco até o dono ligar o envio. Painel publicado com as opções.
- **Mensagens do Agenda Serviço:** enquanto "Horário que veio do Agenda Serviço não recebe" estiver marcado, as mensagens de lá precisam continuar ligadas (senão esses horários ficam sem aviso nenhum). As perguntas de ligar o envio e de liberar para todos dizem isso; com a opção desmarcada, voltam a pedir para desligar os lembretes de lá.

## `052_importacao_confere_com_la.sql`: "Trazer tudo" confere com o que já veio

- **Como apareceu:** a extensão 1.14.0 gera uma conferência sem nomes de clientes. Comparando dezembro comanda por comanda, quase tudo batia; as diferenças vinham da importação (038).
- **Mensalidade paga junto da comanda:** a extensão marca isso em `assinaturas`, mas o painel não mandava a marca para o banco, e o dinheiro da mensalidade virava uma linha "Diferença" na comanda. Ele contava como serviço e também em Clube. Agora o painel manda a marca, e o que passa dos itens sai da comanda: conta só em Clube, pela cobrança. Pago a mais sem mensalidade continua virando "Diferença".
- **Sinal pago pelo site de lá:** chega já sem a taxa (R$ 60,00 vira R$ 59,40) e não fechava a conta: virava desconto, e o profissional perdia comissão, ou "Não informada". Se o que falta para fechar é do tamanho do sinal (até 6% a mais), entra como "Sinal online".
- **Comanda que mudou lá:** a que já veio finalizada e em que ninguém mexeu aqui é trocada quando serviço, produto, pagamento, valor, profissional ou hora são outros. Continua na importação em que veio, então desfazer a importação nova não a tira. A prévia mostra o valor de antes e o de agora. Se ela tem serviço que não casa com o cadastro daqui, só os valores são comparados, para não perder a escolha feita em outro computador.
- **Lançada à mão aqui:** não entra de novo quando é o mesmo profissional, o mesmo cliente (telefone ou nome) e até 1 hora de diferença. Vale também para a que veio em aberto, foi finalizada aqui e lá ganhou outro número. Se o valor ou a hora são diferentes, aparece em "Lançadas à mão aqui e diferentes de lá"; nada muda sozinho.
- **Dia que veio do relatório do mês:** entra só a comanda que não estava no relatório (ninguém com esse nome e nada nessa hora, nesse profissional).
- **Profissional:** um nome só ("Carlos") casa com quem tem esse primeiro nome no cadastro, se for ativo e o único. A escolha feita na prévia continua mandando.
- **O que não faz:** não apaga comanda que existe aqui e não existe lá, e não lê venda de produto feita fora de comanda (a extensão não lê isso).
- **Na instalação:** 1 função nova fechada para o site (`ag_as_itens_soma`) e 2 trocadas (`ag_as_comandas`, `ag_imp_barbeiro`). Nenhum dado muda.
- **Teste:** `testes/teste_importacao_confere.sql` e o passo "ler tudo (052)" em `testes/admin.test.js`.
- **No banco real (27/12/2026):** instalada; o banco ficou idêntico ao ensaio e o site continua podendo chamar as mesmas 46 funções. Conferência com dados de mentira, desfeita no final: passou em tudo e nada foi enviado. O painel foi publicado junto.
- **Acerto à parte, aprovado pelo dono:** uma comanda de 02/12 que veio do relatório tinha um item de R$ 10,00 que lá passou a R$ 9,00. Dia de relatório não é trocado pela importação, então o acerto foi feito direto na comanda (item, comissão, pagamento e total).

## Tabelas (`ag_`)
- `ag_config` — regras configuráveis pelo dono (fechamento, passo da grade,
  limite do clube e janela, antecedências de marcar/cancelar/remarcar, fila
  ligada, tema).
- `ag_barbeiros` — barbeiros do site (cópia de `barbeiros`, com `barbeiro_ref`
  apontando pro registro original; traz `foto_url`).
- `ag_servicos` — serviços (clube / avulso / adicional), duração e preço.
- `ag_barbeiro_servico` — override de **duração/preço por barbeiro** (a duração
  muda de barbeiro pra barbeiro).
- `ag_horarios` — blocos de trabalho por dia da semana (almoço = vão entre
  blocos).
- `ag_bloqueios` — folgas/almoços especiais/reuniões.
- `ag_assinantes` — quem é do clube (telefone, plano, status). Alimentado pela
  importação do **Agenda Serviço** (fonte da verdade). `telefone_chave` = DDD +
  8 últimos dígitos, pra casar cadastro antigo sem o 9. Desde a 008 guarda
  também o contrato: `recorrencia` (mensal, trimestral, semestral, anual),
  `cobranca` (`agenda_servico` ou `manual`), `forma_pagamento`, `qtd_cobrancas`
  (vazio = sem prazo), `pausado_desde` e `importado` (veio da lista: o início
  real não é conhecido, então não conta como assinante novo).
- `ag_cobrancas` — só as cobranças que o dono mexeu: recebida (com a forma de
  pagamento e o lançamento em `ag_clube_receb`, que entra no valor-hora),
  editada, cancelada ou avulsa. As outras são calculadas na hora pelo contrato.
  No máximo uma mensalidade por assinante por mês.
- `ag_agendamentos` + `ag_agendamento_servicos` — os agendamentos e seus itens.
  Cancelado não é apagado: fica com `status = cancelado`, quando e por quem
  (009), e some da agenda do painel.
- `ag_fila_espera` — fila quando não há horário. `data` vazia = qualquer dia.
- `ag_notificacoes` — avisos do painel: agendamento novo (site ou painel),
  cancelamento, remarcação, pedido na fila, horário bloqueado e liberado. Guarda
  de qual aparelho do painel veio a ação (`disp`), pra não avisar quem fez.
  Várias datas na mesma operação viram um aviso só. Apaga sozinho depois de 60
  dias. Sem acesso público: só pelo painel (`ag_adm` → `notificacoes`).
- `ag_wa_config` — WhatsApp (012): ligado, modo de teste, números de teste,
  conexão (instância, token e Client-Token: o painel nunca recebe o token de
  volta, só o final), chave do webhook, horário de envio, intervalo, limites,
  quais mensagens saem e os textos que o dono mudou.
- `ag_wa_saida` — fila e histórico das mensagens (pendente, enviada, entregue,
  lida, falhou, não enviada e por quê). Apaga sozinho depois de 180 dias.
- `ag_wa_contatos` — quem pediu SAIR (e o "LID" do WhatsApp, pra reconhecer
  quem respondeu sem o número).
- `ag_wa_entrada` — só as respostas que são comando (1, 2, 3, SAIR, VOLTAR);
  conversa normal não é gravada. Apaga sozinho depois de 180 dias.

## Segurança (RLS)
- **Catálogo** (`ag_config`, `ag_barbeiros`, `ag_servicos`, `ag_barbeiro_servico`,
  `ag_horarios`, `ag_bloqueios`): leitura pública (não tem dado pessoal).
- **Sensíveis** (`ag_assinantes`, `ag_cobrancas`, `ag_agendamentos`, `ag_fila_espera`): **sem
  leitura pública**. O site só chega nelas pelas funções abaixo, que devolvem
  só o necessário.
- **WhatsApp** (`ag_wa_*`, 012): nenhum acesso público. Só pelo painel (`ag_adm`
  → ações `wa*`), pelo relógio (pg_cron) e pela função do webhook
  (`service_role` chama `ag_wa_receber`). O site lê só `ag_config.wa_aviso_site`.
- **Notificações no celular** (`ag_push_*`, 021): nenhum acesso público. O
  painel só chega pelas ações `push_*` (cada pessoa vê e mexe só nos próprios
  aparelhos; o dono vê e remove os de todos). A função `ag-push` (`service_role`)
  só chama `ag_push_vapid`, `ag_push_vapid_salvar`, `ag_push_lote` e
  `ag_push_resultado`, e todas conferem a chave de `ag_push_sistema`.

## Funções (o site chama via RPC)
- `ag_reconhecer(barbearia, telefone)` → `{assinante, nome, plano, servicos,
  atraso, cobranca}`. Não expõe a lista de assinantes; só diz se aquele número
  é do clube, se a mensalidade está em atraso e (019) quanto dá para pagar
  online agora.
- `ag_pag_site(barbearia)` (019) → o que está ligado no pagamento online e os
  planos à venda no site (ativos, "Para todos", a partir de R$ 1,00).
- Meus horários (020): `ag_cli_info` (está ligado? o código chega?),
  `ag_cli_pedir_codigo`, `ag_cli_entrar` (código → token do aparelho),
  `ag_cli_link` (link da mensagem → token), `ag_cli_dados` (próximos horários,
  o que dá para fazer em cada um, regras, clube e últimos atendimentos),
  `ag_cli_horarios` e `ag_cli_remarcar`, `ag_cli_cancelar` e `ag_cli_sair`.
  Tudo confere o token; o site nunca recebe dado de outro número.
- `ag_horarios_livres(barbearia, barbeiro, data, duracao_min)` → lista de horários
  livres (respeita expediente, almoço, bloqueios e agendamentos).
- `ag_agendar(barbearia, barbeiro, data, inicio, nome, telefone, servico, adicional)`
  → cria com todas as travas (relê a agenda, exige plano ativo pra clube, aplica
  o limite 2/janela, evita horário ocupado/bloqueado). Devolve `{ok, ...}` ou
  `{ok:false, motivo}`.
- `ag_entrar_fila(barbearia, barbeiro, data, nome, telefone, servico, horario)` →
  coloca na fila de espera com as respostas do cliente. `horario`: `qualquer`,
  `manha`, `tarde`, `fim` ou um horário certo (`17:30`); `barbeiro` vazio =
  sem preferência. Sem `horario` (site antigo) também entra. `data` vazia =
  qualquer dia; um dia fora do prazo do site (passado ou além de
  `dias_a_frente`) é recusado com `motivo: data`.

## Painel
- Uma porta só: `ag_adm(barbearia, senha, acao, dados)`. Confere a senha e chama
  a função da ação (lista fechada). As funções de cada ação não podem ser
  chamadas direto pela chave pública.
- Os avisos chegam no painel aberto a cada 20 segundos (sino com contador, som
  e aviso do sistema opcionais, escolha por aparelho).
- Clube (008): resumo do período (recebidos, a receber, vencidos, novos), uso do
  clube (horas, valor-hora, retorno médio), panorama de 12 meses, cobranças com
  filtros, contratos, ficha do assinante, cadastro em passos e mensagem de
  cobrança pronta (modelo `cobranca`, enviada à mão pelo WhatsApp).
- Cancelar (009): o painel pergunta "Cliente desmarcou" ou "Barbearia cancelou",
  tira o horário da agenda e mostra "Desfazer" por 10 segundos. A ficha do
  cliente mostra o quadro "Presença"; a lista de clientes, a busca do
  agendamento e o detalhe do horário mostram "Faltou N×" e "Cancelou N×".
- Faltou (010): também sai da agenda, com "Desfazer", e conta na ficha.
- Cores das comandas (010): azul = agendado (avulso ou clube), verde =
  finalizado, vermelho = cliente do clube com mensalidade vencida ou vencendo
  até o dia, contrato inadimplente ou plano inativo. O detalhe mostra o aviso
  com o valor em aberto e "Ver cobranças" (abre a ficha do assinante).
- Cobrança do clube (010): "Editar valor" e "Cancelar cobrança" ficam à vista.
- Mensalidade em atraso (011): no painel, ao marcar, aparece "Cliente
  inadimplente · marcar mesmo assim?" (com quantas cobranças, valor e desde
  quando); a busca pelo telefone já mostra "Inadimplente". No site, o assinante
  vê "Seu plano mensal venceu dia dd/mm" com "Pagar agora" (abre o link de
  pagamento em outra aba) e "Pagar na barbearia". Configurações › Clube: link de
  pagamento, se o site deixa marcar e depois de quantos dias bloqueia (com o site
  travado só aparece "Pagar agora"). Cada plano pode ter o próprio link.
- Encaixe (011): a etiqueta só aparece quando o horário precisou de encaixe.
- WhatsApp automático (012): Início (situação, conferir conexão, ligar e
  desligar, modo de teste, mensagem de teste), Enviadas, Respostas, Textos (com
  variáveis e prévia) e Ajustes (conexão, endereço do webhook, números de teste,
  horário de envio, intervalo, limites, quais mensagens saem). Na agenda o
  horário mostra "Confirmou", "Quer remarcar" ou "Pediu p/ desmarcar"; a ficha do
  cliente tem "Recebe as mensagens automáticas".
- Comanda em aberto (016): "Editar" no nome (nome e WhatsApp), "Adicionar ou
  trocar serviço" (mostra o novo término e o total; pergunta "Salvar como
  encaixe?" quando choca) e "Adicionar observação". Com observação, a comanda
  mostra um quadro amarelo e o horário na agenda ganha um ícone amarelo e o
  começo do texto. No aviso vermelho da mensalidade, "Dar baixa" abre a cobrança
  mais antiga em aberto (ou pergunta qual, se houver mais de uma).
- Configurações › "Instagram e WhatsApp no site" (017): o WhatsApp ganha a
  máscara enquanto digita; valor inválido mostra o motivo e não salva.
- Equipe e acessos (018): o dono cria um acesso por profissional (usuário e
  senha), marca o que cada um pode fazer, desliga, troca a senha, desconecta os
  aparelhos ou apaga. O login tem "Dono" e "Equipe". O profissional vê só o menu
  permitido e a própria coluna da agenda; em "Minha conta" troca a própria senha.
- Pagamentos online (019): Configurações › "Pagamentos online (InfinitePay)":
  InfiniteTag, ligar, onde usar no site e "Testar com R$ 1,00". "Link de
  pagamento" na comanda em aberto, na cobrança do clube e no plano ("Vender por
  link"), com a mensagem pronta para o WhatsApp. A comanda mostra "Pago online"
  (e quanto falta) e o finalizar já conta o que foi pago. Tela "Pagamentos
  online": recebido, esperando, para conferir, o que cada pagamento fez e
  cancelar link. No site: "Quer deixar pago?" depois de marcar, "Pagar agora"
  na mensalidade em atraso (o cliente paga e volta para marcar), aviso da
  mensalidade vencendo na lista de serviços, `?pagar=1` abre direto a
  mensalidade, e "Clube Demôi" no início com os planos à venda (paga o 1º mês e
  já entra no clube). O cliente paga na página da InfinitePay, na mesma aba, e
  volta para o site, que confere o pagamento.
- Meus horários (020): Configurações › "Meus horários (cliente)": mostrar no
  site, deixar desmarcar, deixar remarcar, até quanto tempo antes e quantas
  remarcações por horário. `{link_horarios}` nos textos do WhatsApp. No site:
  "Já tem horário marcado?" no início, código no WhatsApp, lista com Remarcar e
  Desmarcar (com confirmação), mensalidade do clube com "Pagar", últimos
  atendimentos, "Agendar novo horário" já com o número e "Sair deste aparelho".
- Notificações no celular (021): cartão "Notificações no celular" em
  Configurações (dono) e em Minha conta (equipe): "Ativar neste aparelho",
  escolher o que chega, "Enviar teste", "Desativar neste aparelho", lista de
  aparelhos (o dono vê e remove os da equipe) e horário do resumo do dia. Tocar
  na notificação abre o painel no aviso (dia da agenda, fila, pagamentos ou
  relatório). "Sair deste aparelho" também tira o aparelho das notificações. Com
  a notificação do celular ligada, o painel não repete o mesmo aviso do sistema.

## Testes
Máquina nova: `../ferramentas/preparar.sh`. `../testes/rodar.sh` monta um Postgres **local** com todas as migrações e roda, em paralelo
(`rodar.sh lista` mostra os nomes; `rodar.sh banco vender` roda só esses):
1925 verificações das funções (painel, site, avisos, clube, histórico do cliente,
comanda do clube, mensalidade em atraso, encaixe, WhatsApp pela Z-API e pela
Omni, lembretes com tempo escolhido e lembrete extra, edição da comanda em
aberto, Instagram e WhatsApp do site, acesso da equipe com permissões,
pagamentos online, quem paga a taxa do cartão, "Meus horários" do cliente,
notificações no celular, profissionais, vagas a mais, crédito, a receber, um
serviço do clube por horário, ordem dos serviços, várias vagas de uma vez,
mensagens do clube, cartão recusado, promoções, fotos dos serviços, histórico importado do Agenda
Serviço com a carga por chave de uso único, comandas e assinantes importados, app do cliente,
brinde do app, agendamentos trazidos do Agenda Serviço, avisos sem código e segurança),
63 da função `ag-pagamento` (com uma InfinitePay de mentira,
`teste_ag_pagamento.mjs`), 52 da função `ag-push` (com um serviço de push de
mentira; a notificação cifrada é aberta de volta e a assinatura VAPID é
conferida, para a equipe e para os clientes, `teste_ag_push.mjs`), 5 de "Sair deste celular" e "Desligar os
avisos" ao mesmo tempo, 30 vezes seguidas, sem travar o banco (`teste_concorrencia_app.mjs`),
22 da função `ag-foto` (`teste_ag_foto.mjs`), 24 do receptor `sw.js` do painel (`teste_sw.mjs`),
32 do receptor `sw.js` do site (`teste_sw_cliente.mjs`), 30 da exportação da extensão
(numa página de mentira do Agenda Serviço, `extensao_exportar.test.js`), 31 da leitura completa
(`extensao_completo.test.js`), 21 do mapa das telas da
extensão (`extensao_mapa.test.js`: só o formato, nenhum dado de cliente, nenhum pedido próprio) e 10 com a
extensão carregada de verdade no Chromium (`extensao_mapa_real.test.js`), 174
passos do painel no navegador (o navegador de mentira simula a inscrição; o QR code
do cartaz é conferido quadrado por quadrado) e 111
do site, sem erro de página nem do servidor (23/12/2026, com a 037: banco em 31 grupos, tudo ok).
`./rodar.sh banco` roda só as verificações do banco.
Os testes de banco usam datas fixas ("hoje" = terça 15/12/2026, 10h). Por isso
rodam num segundo Postgres local com o relógio começando nessa hora
(libfaketime: `apt-get install -y faketime`); o resultado não depende do dia em
que o teste roda. Os testes no navegador usam o relógio de verdade.
Nunca roda no banco real.

## Testado (14/12/2026)
Reconhecimento de assinante ✓ · horários livres com almoço ✓ · agendamento ✓ ·
recusa de horário ocupado ✓ · limite 2/semana do clube ✓ · clube com número sem
plano recusado ✓. Agendamentos de teste removidos depois.

## Testado no banco real (15/12/2026, depois da 006)
Teste com telefones falsos, desfeito no fim (nada ficou gravado): agendamento
pelo site → aviso "Novo agendamento pelo site" ✓ · arrastar para outro horário →
"Agendamento remarcado" ✓ · bloquear 15 min e liberar → "Horário bloqueado" e
"Horário liberado" ✓ · cancelar pelo painel → "Agendamento cancelado" ✓ · fila
com dia e com "qualquer dia" → "Novo pedido na fila de espera" ✓ · fila em dia
passado ou além do prazo → recusada ✓ · lista do painel com os 7 avisos ✓.
As 16 funções da 006 no banco real conferem (md5) com as testadas no local.

## Testado no banco real (15/12/2026, depois da 008)
Antes de instalar: a estrutura das tabelas `ag_` no banco real conferia com a do
banco de teste, e nenhum assinante cadastrado precisava de correção. Depois:
as 20 funções da 008 conferem (md5) com as testadas no local; a chave pública só
chama o `ag_adm`; `ag_cobrancas` sem leitura pública. Teste com telefones falsos,
desfeito no fim (nada ficou gravado): contrato manual e contrato pago no Agenda
Serviço ✓ · mesmo telefone de novo recusado ✓ · cobranças calculadas (vencidas,
"No Agenda Serviço", primeira conta como "novo") ✓ · receber → lançamento no
valor-hora ✓ · receber de novo e com data futura recusados ✓ · resumo do mês e
panorama de 12 meses ✓ · desfazer o recebimento → lançamento some e a cobrança
volta a ser calculada ✓ · cobrança avulsa, editar no mesmo mês e mudar de mês
(recusado) ✓ · cancelar ✓ · ficha do assinante ✓ · importar lista sem desativar
ninguém, com e sem data de início ✓ · assinantes já cadastrados sem nenhuma
mudança ✓. Painel novo publicado em seguida (mesmo arquivo do GitHub).

## Testado no banco real (15/12/2026, depois da 009)
Antes de instalar: as 5 funções que a 009 troca conferiam (md5) com as do banco
de teste. Depois: as 8 funções, o gatilho e a regra de "quem cancelou" conferem
(md5) com os testados no local; a chave pública só chama o `ag_adm`; os 6
cancelamentos antigos ganharam a data do cancelamento, sem "quem cancelou".
Teste com telefones falsos, desfeito no fim (nada ficou gravado): cliente
desmarcou → guarda quando e quem e devolve o id pro "Desfazer" ✓ · ficha conta 1
cancelamento ✓ · resumo do dia conta o cancelado ✓ · desfazer limpa tudo ✓ ·
barbearia cancelou → não conta contra o cliente ✓ · desmarcar depois do horário
→ "em cima da hora" ✓ · falta com a data ✓ · remarcar conta 1 ✓ · série de 2
cancelada junto conta 1 ✓ · lista de clientes com faltas e cancelamentos ✓ ·
limite "em cima da hora" salvo na configuração ✓ (16 de 16). Painel novo
publicado em seguida (mesmo arquivo do GitHub).

## Testado no banco real (15/12/2026, depois da 010)
Depois de instalar: `ag_x_dia` confere (md5) com a testada no local e a chave
pública não chama ela. Teste com telefones falsos, desfeito no fim (nada ficou
gravado): assinante manual com 3 mensalidades em aberto ✓ · daqui a 10 dias
continuam 3 ✓ · ontem eram 2 ✓ · horário avulso do assinante também mostra ✓ ·
quem paga no Agenda Serviço nunca aparece ✓ · quem não é assinante não aparece ✓
· contrato que começa daqui a 5 dias: nada no dia 3 e 1 no dia 5 ✓ · contrato
inadimplente ✓ · faltou não leva a informação ✓ · editar o valor muda a soma ✓ ·
cancelar a cobrança tira da conta ✓ · tudo pago, nada aparece ✓ · senha errada
recusada ✓ (23 de 23). Painel novo publicado em seguida (mesmo arquivo do GitHub).

## Testado no banco real (15/12/2026, depois da 011)
Antes de instalar: a limpeza do encaixe não mudaria nenhum horário ativo (os 2
com a etiqueta estão cancelados). Depois: as 13 funções conferem (md5) com as
testadas no local; a chave pública chama `ag_reconhecer` e as duas versões de
`ag_agendar`, e não chama as de dentro nem lê as colunas novas. Teste com
telefones falsos, desfeito no fim (nada ficou gravado): assinante manual há 2
meses sem pagar ✓ · site reconhece com o vencimento, sem valor ✓ · painel avisa
e marca com "mesmo assim" ✓ · site "pagar na barbearia", "pagar agora" e versão
antiga gravam a observação certa ✓ · busca pelo telefone mostra o atraso ✓ ·
link http recusado e https aparece no site ✓ · site travado e limite de dias ✓ ·
encaixe em horário normal não marca, fora do expediente marca, remarcar
recalcula ✓ · permissões ✓ (19 de 19). Painel e site publicados em seguida
(mesmos arquivos do GitHub).

## Testado no banco real (15/12/2026, depois da 012)
Instalada desligada e em modo de teste. As 49 funções do WhatsApp e o `ag_adm`,
as 79 colunas, os 15 índices e os 2 gatilhos conferem (md5) com os testados no
local; nenhum agendamento novo no pg_cron (os 5 do BarberMeta seguem iguais).
Função `ag-wa-webhook` publicada: sem chave ou com chave falsa recusa (401),
JSON quebrado 400, outro método 405. A chave pública lê só `wa_aviso_site` e não
lê as tabelas `ag_wa_*` nem chama `ag_wa_receber` ou `ag_wa_tick`. Teste com
telefones falsos e conexão de mentira, desfeito no fim (nada ficou gravado e
nada foi enviado): ligar cria o relógio e pergunta o status à Z-API com o
Client-Token ✓ · agendar põe confirmação e 2 lembretes ✓ · remarcar antes de
sair troca pelo horário novo ✓ · modo de teste: o número de teste sai (POST
certo) e outro número fica "não enviada" ✓ · resposta da Z-API grava o id ✓ ·
"1" confirma e responde ✓ · "2" avisa no painel ✓ · lida ✓ · SAIR para tudo e
VOLTAR refaz os lembretes ✓ · painel não recebe o token e mostra o telefone
escondido ✓ · desmarcar para os lembretes e avisa em 2 min ✓ · cobrança do
clube com os dados reais: nenhuma mensalidade manual perto do vencimento ✓ ·
desligar e apagar a conexão tiram o relógio ✓. Ao ligar, nenhum lembrete de
cliente foi programado: ainda não há horários futuros marcados no sistema novo
(os de hoje estão no Agenda Serviço). Painel e site publicados em seguida
(mesmos arquivos do GitHub).

## Testado no banco real (15/12/2026, depois da 013)
A função `ag_wa_rec_msg` confere (md5) com a testada no local, continua fora do
alcance da chave pública e só a `ag_wa_receber` (webhook) chega nela. Teste com
telefones falsos, desfeito no fim (nada ficou gravado, configuração intocada):
modo de teste: SAIR e "pare" de número que não é de teste e SAIR de contato
desconhecido não gravam nada ✓ · SAIR do número de teste vale e tem resposta ✓ ·
fora do modo de teste, SAIR de contato desconhecido fica "sem dono" como antes ✓.
No teste local, sem a 013 essas três verificações falham; com ela passam.
Painel publicado com a dica nova nos números de teste.

## Testado no banco real (16/12/2026, depois da 014)
As 19 funções da 014 conferem (md5) com as testadas no local; migração
registrada como `ag_014_wa_omni`. A conexão já salva (que estava na Z-API normal
com os dados da Omni e dava "Instance not found") passou para a Omni sem
redigitar. Nenhuma função do WhatsApp pode ser chamada pela chave pública,
`ag_wa_config` continua fechada e só o webhook (service_role) chama
`ag_wa_receber`. Teste desfeito no fim (nada gravado nem enviado): recusas da
Omni em português ✓ · endereços de envio e de status e o cabeçalho Bearer ✓ ·
Z-API normal continua com Client-Token ✓ · salvar recusa Public Key, chave fora
do formato, provedor e endereço inválidos ✓ · o painel recebe a Omni sem receber
o token nem a chave ✓ · conexão salva intacta ✓. Primeira conferência real da
conexão: a Omni respondeu 401 "this Secret Key does not exist or is no longer
valid" — a chave salva não vale mais; o painel mostra "A Omni recusou a Chave de
API". Falta o Carlos gerar uma Chave de API nova na Omni e colar no painel.
Painel publicado (o arquivo no ar confere com o do GitHub; continua com o login
da Vercel).

## Testado no banco real (16/12/2026, depois da 015)
As 14 funções da 015 conferem (md5) com as testadas no local; migração
registrada como `ag_015_wa_lembretes`. O lembrete de 2 horas virou 120 minutos e
o extra ficou desligado. Nenhuma das 59 funções do WhatsApp pode ser chamada pela
chave pública. Teste desfeito no fim (nada gravado nem enviado), com horário
falso em 02/02/2027 às 15:00 e telefone falso: o painel lê os minutos, o texto
do lembrete extra, o alcance e o total ✓ · ligar o extra 3 horas antes ✓ ·
lembrete às 13:00 e extra às 12:00, os dois valendo até 14:40 ✓ · `{valor}` =
preço do serviço ✓ · `{saudacao}` ✓ · texto do extra montado com o barbeiro e a
data ✓ · o horário falso conta como "fora do teste" no alcance ✓. Painel
publicado (o arquivo no ar confere com o do GitHub; continua com o login da
Vercel).

## Testado no banco real (16/12/2026, depois da 016)
`ag_x_comanda_salvar` e `ag_adm` conferem (md5) com as testadas no local;
migração registrada como `ag_016_comanda`. Antes de instalar, o `ag_adm` do banco
era idêntico ao da 012; o novo só acrescenta a ação `comanda_salvar`.
`ag_x_comanda_salvar` não pode ser chamada pela chave pública e os advisors do
Supabase não apontaram nada novo. Teste desfeito no fim (nada gravado nem
enviado), com horários falsos em 03/02/2027 e telefones falsos: observação ✓ ·
trocar nome e WhatsApp leva as 3 mensagens pendentes para o número novo ✓ ·
acrescentar serviço soma tempo e preço e refaz o término ✓ · choque com o
horário seguinte recusa sem mudar nada e "encaixe" aceita ✓ · serviço do clube
sem plano no telefone é recusado sem mudar nada ✓ · salvar sem mudança não mexe
em nada ✓ · nenhum aviso de remarcação ✓. Painel e site publicados (os arquivos
no ar conferem com os do GitHub; o painel continua com o login da Vercel).
No site saiu a frase "Usamos seu número só para reconhecer se você é do Clube".

## Testado no banco real (16/12/2026, depois da 017)
Antes de instalar, o `ag_x_config_salvar` do banco era idêntico ao da 011
testada no local. Depois, `ag_instagram_ok`, `ag_whatsapp_ok` e
`ag_x_config_salvar` conferem (md5) com as do local; migração registrada como
`ag_017_site_redes`. A chave pública lê `instagram` e `whatsapp` e continua sem
ler as outras colunas fechadas (ex.: `comissao_desconta_taxa`); as três funções
não podem ser chamadas por ela. Advisors do Supabase sem nada novo. Teste
desfeito no fim (nada gravado): link do Instagram com `?utm` vira o perfil ✓ ·
Instagram inválido recusado sem mudar nada ✓ · WhatsApp sem DDD recusado ✓ · a
chave pública lê os dois ✓ · em branco apaga ✓ · o resto das configurações fica
igual ✓. No fim, Instagram `demoibarbearia` e WhatsApp vazio (preencher no
painel).

## Testado no banco real (17/12/2026, depois da 018 a 022)
Instaladas uma por vez (`ag_018_equipe`, `ag_019_pagamentos`,
`ag_020_area_cliente`, `ag_021_push`, `ag_022_search_path`). Antes e depois de
cada uma, uma "impressão digital" de tudo que é `ag_*` no banco (código de cada
função, colunas, restrições, índices, gatilhos, RLS e quem pode chamar cada
função) foi comparada com a do Postgres local depois da mesma migração: bateu em
todas. Única diferença de texto: o banco real tem `extensions` no `search_path`,
então mostra o padrão de `ag_push_sistema.chave_acordar` como
`gen_random_bytes(...)` sem o nome do schema; com o mesmo `search_path` no local,
a impressão é idêntica. Teste desfeito no fim (nada gravado): acesso da equipe
criado, login com a senha certa ✓ e com a errada recusado ✓, permissões padrão
mais as marcadas ✓, sem `config` não abre os pagamentos ✓, a equipe só pode
escolher "bloqueio" no celular quando não é profissional nem vê a agenda de
todos ✓ · pagamento online desligado até digitar a InfiniteTag (o site vê tudo
desligado e nenhum plano à venda) ✓ · "Meus horários" ligado, com o código
chegando pelo WhatsApp ✓, segredo da barbearia criado (32 bytes, não lido) ✓ ·
celular: chave que acorda a função criada (48 caracteres, não lida) ✓, relógio
`ag-push-tick` agendado ✓, resumo às 20:00 ✓, aparelho de mentira inscrito ✓,
aviso vindo do site entra na fila do aparelho do dono ✓, aviso feito pelo próprio
dono não entra ✓, lote com chave errada recusado ✓. Funções `ag-pagamento` e
`ag-push` publicadas (sem login do Supabase, como planejado) e conferidas
arquivo por arquivo com as daqui. Painel (9 arquivos) e site (16 arquivos)
publicados e conferidos (sha1) com os do Git; o painel continua com o login da
Vercel. Advisors do Supabase: os 8 avisos de `search_path` das ajudantes novas
resolvidos na 022; sobram só os de sempre (veja a revisão de segurança). Às
06:56 o relógio `ag-push-tick` acordou a função `ag-push` pelo `pg_net` e ela
criou e guardou o par de chaves VAPID (pública com 87 caracteres; a privada não
foi lida): o caminho banco → função → banco funciona no real.

## Domínio próprio (17/12/2026)
- **agendar.demoibarbearia.com.br** → projeto `demoi-agendamento` (site do cliente).
- **painel.demoibarbearia.com.br** → projeto `demoi-painel` (dono e equipe).
  Na Vercel o painel tem a proteção "todos menos os domínios próprios": no
  endereço da Vercel continua fechado; no domínio próprio abre a tela de
  entrada, que pede a senha do dono ou o usuário e a senha de cada pessoa da
  equipe. O painel só tem a chave publicável do Supabase (a mesma do site) e
  `noindex,nofollow`.
- DNS do domínio na HostGator (dns3/dns4.hostgator.com.br): dois CNAME,
  `painel` → `6474925972d78c9a.vercel-dns-016.com` e `agendar` →
  `7824027f42b852af.vercel-dns-016.com`. A raiz (demoibarbearia.com.br) e o
  e-mail continuam na HostGator, sem mudança.
- Certificados (HTTPS) emitidos pela Vercel, com renovação automática.
- Links trocados para o domínio novo: o link do site no WhatsApp
  (`ag_wa_config.site_url`, vale para {link} e {link_horarios}) e a volta do
  pagamento (`ag_pag_config.site_url`), pelas mesmas funções de salvar do
  painel; `SITE_URL` e `PAINEL_URL` no painel ("Copiar link do painel" da
  equipe usa o domínio novo); `og:url` e `og:image` do site.
- Os endereços antigos (`*.vercel.app`) continuam no ar.
- As notificações no celular valem por endereço: quem ativou no endereço antigo
  precisa ativar de novo em painel.demoibarbearia.com.br.
- Testes depois da troca: banco 1231 ok, ag-pagamento 53, ag-push 38, sw.js 24,
  painel no navegador 105, site no navegador 36, 0 falhas. Publicados o painel
  `dpl_5DTjijrzZDYhoeeXs8AimNKjuv7y` (9/9 arquivos iguais) e o site
  `dpl_7TeHUdDwxPBQvPPA3qp8ihfDYFxu` (16/16), já com os domínios próprios.

## Testado no banco real (17/12/2026, depois da 023)
Instalada como `ag_023_pag_taxas`. Impressão digital antes = a do local depois
da 022 (952 objetos); depois = a do local depois da 023 (966 objetos, mesmas 34
funções liberadas para a chave pública, nenhuma nova). Rodar a 023 duas vezes no
local dá a mesma impressão. Teste desfeito no fim (nada gravado): a configuração
da Demôi lê clube 1, assinatura 1, serviço "segue o app", sem chave ✓; com uma
chave de mentira e o clube em 2, o painel recebe só o final da chave ✓ e as regras
saem clube 2, assinatura 1, serviço nenhuma, teste = clube ✓; apagar a chave volta
tudo para o app ✓; a equipe com `config` muda as escolhas mas não a chave ✓ e as
ações da 020 e da 021 continuam liberadas ✓. A chave pública e o usuário logado
não leem `ag_pag_chave` nem chamam `ag_pag_chave_api`; a chave de serviço chama ✓.
Nenhuma chave guardada no real (o dono digita no painel). Função `ag-pagamento`
versão 2 publicada (sem login do Supabase, como antes) e conferida arquivo por
arquivo; painel `dpl_AtB4Vn8LhVpYqRqXwe38MmEQBPnJ` publicado (9/9 iguais), já em
painel.demoibarbearia.com.br. Advisors: só o aviso esperado de `ag_pag_chave`
"RLS sem policy" (proposital).

## Testado no banco real (17/12/2026, depois da 024)
Instalada como `ag_024_profissionais`. Impressão digital antes = a do local
depois da 023 (966 objetos, 34 funções liberadas para a chave pública); depois =
a do local depois da 024 (982 objetos, 35 liberadas: a única nova é
`ag_livres_dia`, de propósito). Teste desfeito no fim (nada gravado): um número
que não é do clube sai como não assinante ✓; `ag_livres_dia` responde para os 8
profissionais do site ✓; `cli_sugerir` responde ✓; nenhum serviço ainda com
"não ocupa tempo" nem com desconto (o dono liga no painel). Testes antes de
instalar: banco 1334 ok (18 grupos), ag-pagamento 63, ag-push 38, sw.js 24,
painel 108, site 39 (0 falhas). Painel `dpl_BPoBYiauZ5Sx7VsZ92nwyLqefFKj` (9/9
iguais) e site `dpl_3EvXGo8B3yrDTtjS3tQtvyUxH8yG` (16/16 iguais) publicados, já
em painel. e agendar.demoibarbearia.com.br. Advisors: só o aviso esperado de
`ag_livres_dia` (função pública do site, devolve só quantos horários livres).

## Testado no banco real (17/12/2026, depois da 025)
Grande demais para uma chamada só (197 KB): instalada em 3 partes,
`ag_025a_vagas_credito` (tabelas, colunas, ajudantes, horários do site e
permissões), `ag_025b_vagas_credito` (agendar, remarcar, comanda, dia, status,
fechar, caixa e pagamentos online) e `ag_025c_vagas_credito` (clientes, clube,
ações novas do painel e permissões). No banco de teste, as 3 partes em sequência
deram a mesma impressão digital da 025 inteira, e entre uma parte e outra
nenhuma função ficou liberada a mais (36). No banco real: antes = a do local
depois da 024 (982 objetos); depois de cada parte = a do local (1089, 1089 e 1101
objetos). O advisor apontou `ag_datas_serie` sem search_path fixo: corrigido no
arquivo e no banco real (`ag_025d_search_path`); depois disso o banco real = um
banco montado do zero com os arquivos (1101 objetos, 36 funções liberadas: a
única nova é `ag_horarios_site`, de propósito). Conferência só de leitura com os
dados reais: dia, caixa, a receber, créditos, vagas, bloqueios, clube e sugestão
de clientes respondem; o site mostra os mesmos horários com a função nova e com
a antiga (ainda não há vaga a mais). Testes: banco 1392 ok (19 grupos),
ag-pagamento 63, ag-push 38, sw.js 24, painel 120, site 42 (0 falhas). Painel
`dpl_EKwBhJmmfEAFxn39Nvno4bSZKfBs` (9/9 iguais) e site
`dpl_FsxycfDhQK56bLSFDqYqataJ44Uc` (16/16 iguais) publicados, já em painel. e
agendar.demoibarbearia.com.br. Advisors: as 4 tabelas novas com "RLS sem
policy" (proposital: só as funções leem e gravam) e `ag_horarios_site` (função
pública do site, como `ag_horarios_livres`).

## Testado no banco real (17/12/2026, depois da 026)
`ag_026_um_servico_clube` numa chamada só. Antes: banco real = um banco montado
do zero com os arquivos até a 025 (1101 objetos). Depois: banco real = um banco
montado do zero com os arquivos até a 026 (1102 objetos: a coluna nova; mesmas
36 funções liberadas e mesmas permissões; as 3 funções mudadas continuam com
search_path fixo e fechadas para o público). Teste no banco real que desfaz tudo
no fim (telefone de mentira): dois ou três serviços do clube recusados com
`clube_um_servico`, também com "Encaixe" e "forçar"; um serviço do clube com
adicional ou com avulso passa pela regra (para em `sem_plano`, porque o número
não é do clube); nenhum horário gravado. Opção ligada no banco real. Advisors:
nada novo (a 026 não cria função). Testes: banco 1416 ok (20 grupos),
ag-pagamento 63, ag-push 38, sw.js 24, painel 122, site 42 (0 falhas). Painel
`dpl_3vj6hvaj1wH3wGT4UHmYvDB6up5N` (9/9 iguais) publicado, já em
painel.demoibarbearia.com.br. O site não mudou.

## Testado no banco real (17/12/2026, depois da 027)
`ag_027_ordem_vagas` numa chamada só. Antes: banco real = um banco montado do
zero com os arquivos até a 026 (1102 objetos). Depois: banco real = um banco
montado do zero com os arquivos até a 027 (1103 objetos: a função nova; mesmas
36 funções liberadas; a nova fechada para o público e com search_path fixo).
Teste no banco real que desfaz tudo no fim: a ordem atual dos 20 serviços
gravada de novo como 1 a 20, na mesma sequência; lista com serviço repetido
recusada (`servico`); 2 vagas criadas de uma vez num dia daqui a 70 dias
(0 sobrepostas); dois horários que se cruzam recusados
(`vaga_horarios_cruzam`, horários 1 e 2); nada gravado. Advisors: nada novo.
Testes: banco 21 grupos ok, ag-pagamento 63, ag-push 38, sw.js 24, painel 126,
site 42 (0 falhas). Painel `dpl_CRcTcvhHTVQpJjMDc1cso75xUJJx` (9/9 iguais) e
site `dpl_4dv4NBDEyxWMvTC1uikYso3AjoLf` (16/16 iguais) publicados, já em
painel. e agendar.demoibarbearia.com.br.

## Testado no banco real (17/12/2026, depois da 028)
`ag_028_mensagens_clube` numa chamada só. Antes: banco real = um banco montado
do zero com os arquivos até a 027 (1103 objetos). Depois: banco real = um banco
montado do zero com os arquivos até a 028 (1107 objetos: as 4 funções novas;
mesmas 36 funções liberadas; as novas fechadas para o público e com search_path
fixo). Rodar a 028 duas vezes dá o mesmo resultado. Teste no banco real que
desfaz tudo no fim: Clube › Mensagens lida (4 textos, nenhum mudado); horário
25:00, 20 dias antes, horário no fim do horário de envio do WhatsApp e "no dia"
que não é sim/não recusados (`cobranca_hora`, `cobranca_antes`,
`cobranca_hora_janela`, `cobranca_no_dia`); dias gravados e relidos (5 e 7);
assinante de mentira com telefone falso: prévia do cartão recusado com o valor
certo e sem palavra por trocar (com o WhatsApp ligado e sem bloqueio, o envio
para o número de mentira foi pulado de propósito); assinante que não existe
recusado (`assinante`); permissões da equipe certas (sem nada: nenhuma; clube:
ler e cartão recusado; Configurações: ler e salvar). Conferido depois: nada
gravado e as configurações como estavam. Advisors: nada novo. Testes: banco 22
grupos ok (1449 verificações), ag-pagamento 63, ag-push 38, sw.js 24, painel
129, site 42 (0 falhas). Painel `dpl_2QXoywJeSBosGh5UQ7eVTTfzQjGW` (9/9 iguais)
publicado, já em painel.demoibarbearia.com.br; o site não mudou.

## Testado no banco real (17/12/2026, depois da 029)
`ag_029_promocoes` numa chamada só. Antes: banco real = um banco montado do zero
com os arquivos até a 028 (1107 objetos). Depois: banco real = um banco montado
do zero com os arquivos até a 029 (1134 objetos: a tabela `ag_promocoes` e as 7
funções novas; 37 funções liberadas, a única nova é `ag_promos_site`, pública de
propósito; as outras fechadas para o público e com search_path fixo). Rodar a
029 duas vezes dá o mesmo resultado. Teste no banco real que desfaz tudo no fim:
promoção criada só no dia da semana de daqui a 20 dias, com o serviço avulso
mais caro R$ 5 mais barato; apareceu no site (0 → 1); preço da promoção nesse
dia e nenhum no dia seguinte; horário de mentira (telefone falso, encaixe às
23h) gravado com o preço da promoção; remarcado para o dia seguinte, voltou ao
preço normal (valor antes e depois certos); desligada, sumiu do site; apagada;
permissões certas (barbeiro sem nada lê e não muda; a chave pública não salva e
lê a lista do site). Conferido depois: nenhuma promoção, agendamento, cliente ou
mensagem do teste gravados. Advisors: nada novo além de `ag_promos_site`.
Testes: banco 23 grupos ok (1476 verificações), ag-pagamento 63, ag-push 38,
sw.js 24, painel 133, site 47 (0 falhas). Painel
`dpl_HUvGU2z7wKYXeTt3WLwrFvgTWJti` (9/9 iguais) e site
`dpl_FF7cHRiDVojEMH7VyYdcWQyyS1ek` (16/16 iguais) publicados, já em painel. e
agendar.demoibarbearia.com.br.

## Testado no banco real (17/12/2026, depois da 030)
`ag_030_fotos` numa chamada só. Antes: banco real = um banco montado do zero
com os arquivos até a 029 (1134 objetos). Depois: banco real = um banco montado
do zero com os arquivos até a 030 (1151 objetos: a tabela `ag_servico_fotos`, a
coluna `ag_servicos.foto_v` e as 4 funções novas; continuam 37 funções
liberadas; `ag_foto_servico` só para o service_role, as outras fechadas para o
público e com search_path fixo). Teste no banco real que desfaz tudo no fim, no
primeiro adicional ativo: sem foto antes; foto PNG pequena salva (tipo
image/png, versão igual à guardada no serviço); `ag_foto_servico` devolveu a
mesma versão e os mesmos bytes; GIF recusado (`foto_tipo`); outra barbearia
recusada (`nao_encontrado`); apagada pelo painel, sem foto depois; permissões
certas (a chave pública lê só a versão da foto, não lê a tabela, não salva e não
chama `ag_foto_servico`; o service_role chama). Conferido depois: nenhuma foto
nem versão gravadas. Advisors: só o aviso informativo da tabela nova
`ag_servico_fotos` (fechada de propósito, sem regra de leitura). Função
`ag-foto` publicada (verify_jwt desligado, porque o site abre a foto direto);
no ar, serviço que não existe → 404 e endereço inválido → 400. Testes: banco 24
grupos ok (1494 verificações), ag-pagamento 63, ag-push 38, ag-foto 22, sw.js
24, painel 135, site 50 (0 falhas). Painel `dpl_7Ahj89q2t4EkajPkqF4MmR6PNAmP`
(9/9 iguais) e site `dpl_6ktS7xXQ8yzVD7ZfCyRYk1UA9p5v` (16/16 iguais)
publicados, já em painel. e agendar.demoibarbearia.com.br.

## Testado no banco real (18/12/2026, depois da 031)
`ag_031_importado` numa chamada só. Antes: banco real = um banco montado do zero
com os arquivos até a 030 (1151 objetos). Depois: banco real = um banco montado
do zero com os arquivos até a 031 (1241 objetos: as 6 tabelas `ag_imp_*`, todas
com RLS e fechadas, e as funções novas; 38 funções liberadas, a nova é
`ag_imp_carga`, que sem chave válida só responde `chave`). Carga de setembro,
outubro e novembro de 2026 pelo `enviar.py`, com uma chave de uso único de 30
minutos (só o sha256 dela passou pelo banco; apagada pela ação `fim`, e o arquivo
dela apagado): 6, 7 e 6 partes, cada chamada abaixo de 1 s. Conferido no banco
real: em cada mês, a quantidade e a soma das linhas de serviço e de produto e os
totais da página 1 iguais aos do relatório; a tela do mês (`ag_x_imp_mes`, sem
os ids dos profissionais) com o mesmo md5 da carga de teste nos 3 meses; 2 nomes
da página 1 sem cadastro de profissional (o dono e os produtos da casa); nenhuma
chave sobrando. Pela chave pública: `ag_imp_carga` com chave errada → `chave`;
`ag_imp_mes_criar`, `ag_imp_linhas`, `ag_imp_chave_nova`, `ag_x_imp_mes`,
`ag_x_imp_busca` e `ag_x_imp_apagar` → 401 (sem permissão). Advisors: os avisos
informativos das 6 tabelas novas (fechadas de propósito, sem regra de leitura) e
o aviso de função security definer liberada para `ag_imp_carga`, o mesmo das
outras portas de entrada do site e do painel. Testes: banco 25 grupos ok (1536
verificações), ag-pagamento 63, ag-push 38, ag-foto 22, sw.js 24, painel 137,
site 50 (0 falhas). Painel `dpl_44TTogkUWBMA8UBFaUri3gRLnSPq` (9/9 iguais)
publicado, já em painel.demoibarbearia.com.br. Os PDFs, o texto extraído e os
arquivos de carga ficaram fora do Git.

Dezembro de 2026, parcial (relatório tirado em 18/12, com atendimentos de 1 a
17/12), gravado do mesmo jeito em 18/12: outra chave de uso único de 30 minutos,
5 partes, conferido igual aos outros meses (quantidade e soma das linhas, totais
da página 1 e a tela do mês com o mesmo md5 da carga de teste), chave apagada.
Quando o mês fechar, o relatório completo entra no lugar com `--substituir`.

## Testado no banco real (18/12/2026, depois da 032)
Antes de instalar, a pedido do dono, a confirmação e os lembretes do WhatsApp
foram desligados no banco real (`ag_x_wa_salvar`: confirmação, lembrete antes do
horário, lembrete extra e lembrete de vencimento do clube). Ele liga de novo pelo
painel. Logo depois, também a pedido dele, foram desligados os avisos de
horário mudado e desmarcado, a cobrança do clube (antes, no dia e depois do
vencimento), as respostas do cliente e o aviso do site. Nenhuma mensagem
automática sai até ele ligar de novo em WhatsApp › Ajustes e Clube › Mensagens.

`ag_032_comandas_importadas` numa chamada só. Antes: banco real = um banco
montado do zero com os arquivos até a 031 (1241 objetos). Depois: banco real =
um banco montado do zero com os arquivos até a 032 (1273 objetos; continuam 38
funções liberadas, nenhuma nova: as funções da 032 só respondem pelo painel).
Advisors: nada novo para os objetos da 032.

Teste no banco real dentro de uma transação desfeita no fim (`raise exception`):
"Levar para a agenda" nos 4 meses (setembro a dezembro), cada mês abaixo de
0,7 s. Em cada mês: os serviços e os produtos de cada profissional iguais aos da
página 1, os pagamentos de cada comanda somando o total dela, nenhuma comanda sem
horário, de hoje ou já no sistema. Nada fora do histórico mudou: mensagens do
WhatsApp, avisos, push, créditos, clientes, clube, caixa, estoque, agendamentos,
pagamentos e vendas do sistema e a fila de chamadas web, contados antes e depois.

Painel `dpl_FU3WYSGC72rUDqAhLEbbsYdhVFSn` (9/9 iguais) publicado, já em
painel.demoibarbearia.com.br. Depois, os 4 meses levados de verdade, com o mesmo
resultado. Conferido de novo no banco real: os 4 meses marcados como "na agenda";
todas as comandas finalizadas, com origem Agenda Serviço e sem telefone; os
mesmos totais por profissional; nenhuma mensagem, aviso, push, crédito, cliente
ou movimento de caixa criado; o mesmo retrato do banco (1273 objetos). Os
atendimentos do dono ficam de fora, porque ele não está em Profissionais.
Testes: banco 26 grupos, ag-pagamento 63, ag-push 38, ag-foto 22, sw.js 24,
painel 138, site 50 (0 falhas).

## Site publicado (teste)
- Front: `../app/index.html` (mesma identidade escura premium do protótipo),
  chama as funções acima via REST com a **chave publicável** (anon) do Supabase.
- No ar: **https://agendar.demoibarbearia.com.br** (produção, pública, desde
  17/12/2026). O endereço antigo https://demoi-agendamento.vercel.app continua
  funcionando, então os links já enviados não quebram.
- Fluxos conferidos sem erro: assinante (clube + adicional), avulso (com nome),
  e recusa (limite do clube) mostrando o aviso sem reenviar.
- Visual (16/12/2026): vídeo do salão em looping no topo (sem som; com
  "economia de dados" ou "reduzir movimento" fica a foto), logo grande com
  brilho metálico, fotos do salão, botões do Instagram e do WhatsApp (no topo, no
  cabeçalho, no fim da página, no sucesso e na fila), barra de passos com listras
  de barbearia e "Passo 2 de 4 · Profissional". No computador, vídeo à esquerda
  e agendamento à direita. Os botões só aparecem com o perfil e o telefone
  válidos (o site confere de novo o que vem do banco). Nomes de serviço e de
  profissional entram como texto; foto do profissional que não abre mostra a
  inicial.
- Mídia em `../app/midia/` (sobe junto com a página): só versões para a web,
  sem metadados nem localização (vídeo em MP4 H.264 e WebM VP9, ~1,3 MB cada;
  fotos 864x1080; imagem de compartilhamento 1200x630). Os originais do Carlos
  não vão para o Git. Quem aparece nas fotos e no vídeo precisa ter autorizado o
  uso da imagem.
- Lembrar neste celular (19/12/2026): depois de marcar, entrar na fila,
  assinar ou entrar em Meus horários, o site guarda no próprio aparelho o
  número e o nome (180 dias). Na volta mostra "Olá, Nome!" com o número
  escondido e "Agendar horário" direto; "Não é você? Usar outro número"
  esquece tudo (e sai de Meus horários). Desmarcar "Lembrar neste celular"
  não guarda nada. O banco nunca devolve o nome de quem não é do clube: o nome
  lembrado é só o que o cliente digitou nesse aparelho.
- App do cliente (034): `manifest.webmanifest`, ícones em `midia/app-*.png` e o
  receptor `sw.js` (só mostra a notificação e abre o site no lugar certo; não
  guarda páginas). Convite para instalar o atalho no começo do site, depois de
  marcar, na fila e em Meus horários (Android: botão "Instalar"; iPhone: passo a
  passo do Compartilhar; navegador do Instagram: "Abra no navegador" com
  "Copiar link"). Em Meus horários, "Ativar avisos" pede a permissão no toque,
  com "Promoções e novidades" desmarcado; depois dá para tirar as promoções ou
  desligar neste celular. Link de horário livre (`?vaga=dia&prof=`) abre o
  barbeiro e o dia.

## Revisão de segurança (advisors do Supabase, 14/12/2026)
- Corrigido: `ag_chave` ganhou `search_path` fixo (igual às outras funções).
- Por desenho (não é falha): tabelas sensíveis aparecem como "RLS sem policy" —
  é o bloqueio proposital; o acesso é só pelas funções. As 4 RPCs podem ser
  chamadas pela chave anon — é assim que o site público agenda.
- A chave anon no HTML é pública por natureza (protegida por RLS + funções).
  Anti-abuso (limite por número/captcha) fica pra fase de lapidação.
- 15/12/2026: `ag_notificacoes` aparece como "RLS sem policy" (proposital, igual
  às outras). As 4 ajudantes dos avisos ganharam `search_path` fixo (007). Os 15
  avisos de `search_path` que sobram são de funções do BarberMeta, que o sistema
  novo não altera.
- 15/12/2026 (008): nenhum aviso novo. `ag_cobrancas` aparece como "RLS sem
  policy" (proposital). As funções antigas do primeiro painel (`ag_adm_*`) ainda
  podem ser chamadas pela chave pública (pedem a senha): desligar quando o painel
  novo for aprovado.
- 15/12/2026 (009): nenhum aviso novo. As 3 funções novas (`ag_cli_ref`,
  `ag_cli_em_cima`, `ag_ag_hist`) não podem ser chamadas pela chave pública e já
  nascem com `search_path` fixo.
- 15/12/2026 (010): nenhum aviso novo. `ag_x_dia` continua fora do alcance da
  chave pública e com `search_path` fixo.
- 15/12/2026 (011): um aviso novo, por desenho: a versão de `ag_agendar` com
  `p_pagamento` pode ser chamada pela chave pública (o site usa). As 4 ajudantes
  novas (`ag_link_ok`, `ag_atraso`, `ag_atraso_site`, `ag_link_pagamento`) não
  podem e nascem com `search_path` fixo. Atenção: quem digitar o número de um
  assinante em atraso no site vê a data do vencimento (não o valor), até existir
  a confirmação por código no WhatsApp.
- 15/12/2026 (012): nenhum aviso de risco novo. As 4 tabelas `ag_wa_*` aparecem
  como "RLS sem policy" (proposital: sem acesso público). Nenhuma função do
  WhatsApp (`ag_wa_*`, `ag_x_wa*`) pode ser chamada pela chave pública, e todas
  nascem com `search_path` fixo. A função `ag-wa-webhook` roda sem login do
  Supabase (a Z-API não tem) e só aceita aviso com a chave certa da barbearia;
  não grava o conteúdo das conversas.
- 15/12/2026 (013): com um celular pessoal conectado para testar, as conversas
  pessoais chegam ao webhook. Em modo de teste agora nada delas é gravado (só as
  respostas dos números de teste contam). Conversa normal (que não é 1, 2, 3,
  SAIR ou VOLTAR) nunca foi gravada, em modo nenhum.
- 16/12/2026 (014): nenhum aviso novo. A Chave de API da Omni fica só em
  `ag_wa_config` (fechada); o painel recebe só os 4 últimos caracteres. O banco
  só aceita como endereço do aviso a função `ag-wa-webhook` de um projeto
  Supabase. Com a Omni, o webhook continua exigindo a chave `k` da barbearia.
- 17/12/2026 (018 a 022): as 12 tabelas novas aparecem como "RLS sem policy"
  (proposital: sem acesso público). Podem ser chamadas pela chave pública, por
  desenho: `ag_painel_entrar` e `ag_adm_trocar_senha` (pedem usuário e senha,
  com limite de tentativas), `ag_pag_site` (só diz o que está ligado) e as
  funções de "Meus horários" (`ag_cli_*`: entram só com o código do WhatsApp ou
  o link assinado). As de pagamento que dão efeito (`ag_pag_preparar`,
  `ag_pag_confirmar`...) e as do celular (`ag_push_*`) só a chave de serviço
  chama; as do celular ainda pedem a chave `x-ag-push`. Os 8 avisos de
  `search_path` das ajudantes novas foram resolvidos na 022.
- 17/12/2026 (023): `ag_pag_chave` aparece como "RLS sem policy" (proposital: a
  chave de API do checkout não tem acesso público). `ag_pag_chave_api` só a chave
  de serviço chama; a lista de funções que a chave pública chama não mudou.
- 17/12/2026 (027): nenhum aviso novo. `ag_x_servicos_ordem` é só do painel
  (passa por `ag_adm`), fechada para a chave pública.
- 17/12/2026 (028): nenhum aviso novo. As 4 funções novas (`ag_clube_aviso_vars`,
  `ag_x_clube_msgs`, `ag_x_clube_msgs_salvar`, `ag_x_clube_aviso`) são só do
  painel (passam por `ag_adm`), fechadas para a chave pública. A leitura de
  Clube › Mensagens não devolve nada da conexão do WhatsApp além de "conectado",
  "ligado" e "modo de teste".
- 17/12/2026 (029): `ag_promocoes` aparece como "RLS sem policy" (proposital: só
  as funções leem e gravam). `ag_promos_site` entra na lista das funções que a
  chave pública chama (de propósito: o site lê as promoções ligadas, sem dados de
  cliente). As outras 6 funções novas são só do painel e das funções que agendam,
  fechadas para a chave pública.

## Testado no banco real (22/12/2026, depois da 036)
Instalada em duas partes (`ag_036a_agendamentos_futuros` e `ag_036b_agendamentos_futuros`).
Antes: banco real = um banco montado do zero com os arquivos até a 035 (1512 objetos).
Depois da parte a (1541) e da parte b (1545): igual ao ensaio local e a um banco montado
do zero com a 036, no código e nas permissões (o site continua podendo chamar as mesmas
43 funções; nenhuma das novas).

Testes no banco real dentro de transações desfeitas no fim (`raise exception`), com número
de mentira, devolvendo só contagens:
- Prévia de 1 horário e 1 bloqueio: mostra o que entraria e não grava nada.
- Trazer: entra 1 horário (origem `agenda_servico`) e 1 bloqueio; nenhum WhatsApp, aviso do
  painel, aviso do app ou notificação a mais. O mesmo arquivo de novo não repete.
- Desfazer: tira os dois; não sobra horário nem bloqueio.
- Marcação normal pelo painel (para conferir que os gatilhos trocados continuam valendo):
  entra 1 horário e 1 aviso no painel; nenhum WhatsApp (as mensagens automáticas seguem
  desligadas, como o dono pediu).

Conferido depois: nenhum lote, horário, bloqueio ou cliente de teste ficou gravado; os 8
relógios do banco continuam ativos; a tabela `ag_fut_lotes` tem RLS e nenhuma política.

## Testado no banco real (23/12/2026, depois da 037)
Instalada em duas partes (`ag_037a_avisos_sem_codigo` e `ag_037b_avisos_sem_codigo`).
Antes: banco real = um banco montado do zero com os arquivos até a 036 (1545 objetos).
Depois da parte a (1555) e da parte b (1556): igual ao ensaio local e a um banco montado
do zero com a 037, no código e nas permissões. O site passa a poder chamar 46 funções (eram
43): entram só `ag_app_situacao`, `ag_app_inscrever_direto` e `ag_app_brinde_direto`.

Teste no banco real dentro de uma transação desfeita no fim (`raise exception`), com número
de mentira, devolvendo só contagens e marcas:
- Situação sem login: dá para ativar (com e sem o número); a chave "sem código" vem ligada.
- Ligar só com o número: entra 1 celular marcado como "sem código", com 1 aviso de boas-vindas
  na fila; a situação daquele celular mostra os avisos ligados e o final certo do número.
- Brinde sem login: 1 brinde e 1 instalação para o número de mentira.
- Painel: mostra a chave e 1 celular sem código. Desligar a chave para o celular e anula o
  aviso de boas-vindas; com ela desligada, ativar responde `codigo`. Ligar de novo funciona.
- Nenhum WhatsApp, aviso do painel ou notificação da equipe a mais.

Conferido depois: nenhum celular, brinde, instalação ou aviso de teste ficou gravado; nenhum
celular real ativou sem código ainda; os 8 relógios do banco continuam ativos; o site não lê
`ag_app_config`, `ag_app_inscricoes` nem `ag_app_novos`; as mensagens automáticas do WhatsApp
seguem desligadas e a conexão do WhatsApp continua com erro (canal sem assinatura na Omni).
Site (`dpl_2ehXRLTDvBbxfYbxxwaYoFBYupKh`, 22/22 arquivos iguais) e painel
(`dpl_675Uoiygsgmt5fAQPTDXZ3wybCJZ`, 10/10 iguais) publicados no mesmo dia.

## No banco real (26/12/2026): atendimentos do dono como profissional

- **O que acontecia:** o dono entrou no cadastro de profissionais depois que os meses do relatório do Agenda Serviço tinham sido levados para a agenda. As linhas dele tinham ficado em "pulados" e não entravam nas horas nem na divisão do valor do clube.
- **O que foi feito, com a aprovação dele:** os quatro meses foram levados de novo para a agenda (`ag_imp_agenda`, a mesma função do botão do Histórico). Entraram as comandas dele, nenhum profissional ficou de fora, as comandas dos outros ficaram com as mesmas quantidades e totais, e nenhuma mensagem saiu. Nos meses fechados o valor do clube passou a ser o total do relatório (antes era o total menos a parte dele).
- **Comandas manuais dele:** a pedido dele, as comandas de dezembro que ele tinha lançado à mão no próprio nome (duplicavam o que veio de lá) foram tiradas com `ag_as_tirar`, depois de conferidas uma a uma por dia, situação e valor.
- **Para lembrar:** quando um profissional novo entra no cadastro, os meses que vieram do relatório precisam ser levados de novo para a agenda (Histórico › mês › Levar para a agenda) para as comandas dele entrarem.

## `053_clube_por_plano_e_relatorio_lido.sql`: clube por plano e Relatório lido no Agenda Serviço

**Instalada no banco real em 27/12/2026** (28/12 em UTC), com a aprovação do dono, e painel publicado no mesmo dia
(`dpl_C39EtE24rJ9ba89yrqmHBBB8cKU5`, 10/10 arquivos iguais). O banco ficou idêntico ao ensaio, o site continua podendo
chamar as mesmas 46 funções, a opção "um valor-hora só" dá o número de antes e os meses do relatório (setembro a
novembro) não mudaram.

- **Divisão por plano** (`ag_config.clube_divisao`: `plano`, o padrão, ou `unico`): cada plano divide o próprio
  dinheiro pelas próprias horas (`ag_clube_divisao`). O plano da mensalidade fica em `ag_clube_receb.plano_id`
  (gatilho `ag_clube_receb_plano`, pelo contrato do telefone; com mais de um, o de valor mais perto). O plano de
  cada atendimento sai de `ag_clube_usos`: contrato do cliente pelo telefone, depois pelo nome; sem contrato, o plano
  mais simples que tem o serviço. Serviço fora do plano do cliente não entra na divisão do plano. O que não tem plano
  (valor digitado, mês do relatório antigo, plano sem atendimento) é dividido por todas as horas. O valor do clube, as
  horas e o valor-hora médio não mudam. `unico` dá exatamente a conta de antes da 053.
- **Plano sem comissão** (`ag_planos.paga_comissao`, ligado por padrão): a fatia aparece, a comissão não.
- **Relatório lido** (`ag_rel_as`, fechada para o site; uma leitura por período): a extensão lê as abas Total,
  Produtos e Assinaturas da tela de lá, sem nenhum cliente. No Relatório do mesmo período, ou de um maior com o mês
  inteiro dentro, a parte **e a comissão** do clube são as de lá. Só vale enquanto o valor do clube daqui for o mesmo
  (até R$ 0,05): se entrar outra mensalidade, a leitura fica "Fora de uso", o Relatório avisa e a divisão volta a ser
  por plano. `clube_partes_por = horas` desliga as leituras também.
- **Vendas de produto que só existem lá** (fora de comanda): a conferência compara profissional × produto e lança as
  que o dono marcar, com `ag_vendas_produtos.rel_as`, pagamento "Agenda Serviço (sem a forma)", taxa zero e sem mexer
  no estoque. Quando o mesmo profissional tem outro produto a mais aqui (nome trocado, por exemplo), a venda vem
  desmarcada. Tirar a leitura tira essas vendas.
- **Ações do painel** (só o dono): `rel_as_previa` (a gravação de verdade, desfeita), `rel_as_usar`, `rel_as_lista`,
  `rel_as_tirar`.
- **Testes:** `teste_clube_por_plano.sql` (banco), `admin_relatorio.test.js` (painel) e `extensao_relatorio.test.js`.

## `054_relatorio_lido_confere.sql`: o Relatório lido confere produto, clube e comissão

**Instalada no banco real em 28/12/2026**, com a aprovação do dono, e painel publicado no mesmo dia
(`dpl_7c2xdCgFkpf4MyqzczozdYDGYtP7`, 10/10 arquivos iguais). O banco ficou idêntico ao ensaio e o site continua podendo
chamar as mesmas 46 funções. No mesmo dia, também com aprovação, um acerto de dados "tudo ou nada" tirou as vendas em
dobro, lançou as que faltavam, acertou três comandas e deixou o plano PAC sem comissão: serviços, produtos, clube e
comissão de cada profissional ficaram iguais aos do Relatório de lá, e a comissão dos meses fechados também.

- **Produto com o preço no nome:** na tela Relatório de lá o produto vem como "Pomada (R$ 30,00)". A 053 comparava o nome
  inteiro, não reconhecia o que já estava no painel e oferecia tudo de novo: as vendas entraram em dobro. Agora a comparação
  é sem o preço, sem acento e sem pontuação (`ag_rel_as_limpo`, `ag_rel_as_chave`), o produto entra com o nome do cadastro,
  e o que é lançado de um profissional nunca passa da diferença entre o total de produtos dele lá e aqui, nem que se peça.
  Profissional com o mesmo total nos dois lados não aparece na lista (o resto é rateio de desconto).
- **Comissão da venda lançada:** a que o profissional tem no Relatório de lá (`ag_rel_as_pct_prod`, só se der um percentual
  inteiro); senão, a do produto ou a do cadastro.
- **Lá entrou mais dinheiro do clube:** no período exato da leitura, com o valor do clube pelo dia do pagamento, vale o
  valor de lá (coluna Casa, `ag_rel_as.casa`), e o Relatório diz quanto ainda não foi lançado aqui. Num período maior, ou se
  aqui houver mais, continua valendo o que está lançado aqui.
- **Total de comissão igual ao de lá:** nos meses fechados do relatório (`ag_imp_acerto`) e no período da leitura, quando os
  serviços e os produtos do profissional são iguais aos de lá. A diferença aparece como "acerto" (`acerto_la`): lá, o plano
  PAC e alguns serviços não pagam comissão. Com um serviço ou produto diferente, a comissão não é forçada.
- **Conferência** (`rel_as_conferir`, só o dono): a leitura guarda as abas Total e Produtos, e o Relatório do mesmo período
  mostra aqui × lá por profissional. Noutro período, oferece o que foi lido.
- **Horas:** com a leitura em uso, as horas do clube são as de lá (as de cada profissional, da extensão 1.15.1 em diante).
- **Testes:** `teste_relatorio_confere.sql`, com o nome de produto no formato de verdade, e `admin_relatorio.test.js`.


## `055_igual_ao_agenda_servico.sql`: "Deixar igual ao Agenda Serviço"

**Instalada no banco real em 28/12/2026**, com a aprovação do dono, e painel publicado no mesmo dia
(`dpl_2K9NrHFXSJeiJRJRB4V1CwJfWttA`, 10/10 arquivos iguais). O banco ficou idêntico ao ensaio e o site continua podendo
chamar as mesmas 46 funções. No mesmo dia, também com aprovação, um acerto "tudo ou nada" tirou os horários que só
existiam no painel e colocou o que faltava, por uma importação pequena que volta com "Desfazer".

Enquanto os dois sistemas andam juntos, o que vale é o que está lá. Na tela Trazer do Agenda Serviço, o arquivo
completo ganha a caixa **O que está lá vale, mesmo se aqui foi marcado, alterado ou finalizado à mão** (vem ligada; a
escolha fica guardada no aparelho). O painel manda `espelho: true`, `gerado_em` e, em "sumidos", `horarios` (dia, hora,
profissional e cliente de tudo o que está no arquivo).

| No painel | Lá | O que acontece |
|---|---|---|
| marcado à mão, mesma hora e cliente, mesmos serviços | marcado | fica o daqui, ligado ao número de lá (`as_id`) |
| marcado à mão, mesma hora, outros serviços ou outro cliente | marcado | dá lugar ao de lá |
| marcado à mão | nada nessa hora com o profissional | sai da agenda |
| veio de lá e foi alterado aqui | outro dia, hora ou serviço | fica como lá |
| em aberto, desmarcado ou finalizado diferente | finalizado | fica a comanda de lá |
| (não está) | de hoje, já passou, em aberto | entra em aberto |

- **Nunca muda sozinho, só aparece na lista** (`ag_as_livre`): mexido aqui depois da leitura do arquivo, marcado pelo
  site, com pagamento online, crédito, brinde ou valor a receber. Também só aparecem: a comanda finalizada que só
  existe aqui (tem valor no Caixa) e o horário de lá que foi desmarcado aqui.
- **Volta com "Desfazer":** o que sai é guardado inteiro em `ag_as_tirados` (fechada, RLS sem política) e volta com
  os serviços, produtos e pagamentos, se o lugar continuar livre.
- A prévia recebe `vao_sair` (o que a parte "sumidos" vai tirar) para já contar o lugar como livre.
- Sem a opção, sem a hora da leitura ou no arquivo só de horários futuros, tudo funciona como antes.
- Nenhuma mensagem sai na importação. No "Desfazer", o lembrete que estava na fila volta junto com o horário.

Testes: `teste_igual_la.sql` (banco) e `admin_igual.test.js` (painel).

## `056_ligacao_barbermeta.sql`: o painel atualiza o BarberMeta sozinho

Só a mesma barbearia, nasce desligado, só o dono liga (tela BarberMeta). A tarefa `ag-bm-tick` roda de minuto em
minuto e só trabalha a cada 10 minutos ou quando o dono toca em "Atualizar agora".

- O que vai: `lancamentos` (faturamento, comissão, atendimentos), `metas` (só o total realizado), `lancamentos_diarios` (foto do dia),
  `bm2_faturamento_partes`, `bm2_visitas` e `bm2_clube` (sem telefone), `controle_diario` (pontos) e o aviso `meta` nas notificações do painel.
- **Vale sempre o número do painel**, mesmo menor (decisão do dono). O valor anterior fica em `ag_bm_log`. Profissional zerado aqui não zera lá.
- Nunca muda: metas, prêmios, campanha, meses fechados no BarberMeta, outra barbearia, e nenhuma tabela/função/tarefa de lá.
- Meses: do mês de `desde` (dia em que ligou) até hoje, no máximo os 2 anteriores. Pontos e fotos de dias: só de `desde` para cá. Visitas: do dia
  seguinte à última que o BarberMeta já tinha.
- Só troca ou retira o que ele mesmo levou (`ag_bm_visitas`, `ag_bm_clube`, `ag_bm_pontos`). Pontos: o maior entre o que já está lá e o que foi
  vendido aqui (mesma regra do Turbo de Vendas, `lib/bm2/turbo.ts`); venda cancelada aqui volta ao que era antes.
- "Assinatura vendida" vem de `ag_plano_vendas` ("Quem vendeu o plano", no contrato). "Cliente Novo" e "Marketing" continuam à mão.
- A prévia (`bm_previa`) faz a conta de verdade e desfaz tudo antes de responder.
- Para parar: desligar na tela, ou `select cron.unschedule('ag-bm-tick')`.
- Testes: `teste_barbermeta.sql` e `admin_barbermeta.test.js`, com as tabelas do BarberMeta de mentira de `stub_barbermeta.sql`.

## 057: horas do clube iguais às de lá (`057_horas_do_clube_iguais_as_de_la.sql`)
- **Plano de lá:** ao trazer o arquivo com o clube, `ag_plano_la` guarda o plano que cada telefone tem no Agenda Serviço. Até o dia da última
  importação, `ag_clube_usos` conta o atendimento nesse plano; telefone sem contrato e serviço fora do plano **não contam**. Depois desse dia
  (e depois da troca de sistema), valem os contratos do painel, como antes.
- Serviço avulso com valor zero, em comanda que veio de lá, conta no plano do cliente (tempo padrão do serviço).
- A mensalidade entra no plano de lá (`ag_clube_receb.plano_id`), inclusive a que já estava aqui em outro plano. O contrato daqui não muda.
- **Leitura como base:** a extensão 1.17.0 manda `detalhe` (minutos de cada profissional em cada plano), gravado em `ag_rel_as.detalhe`. Dentro de um
  período maior, `ag_rel_as_bases` usa essas horas e só os dias seguintes são contados pelas comandas. Também vale no próprio período quando
  entra outra mensalidade depois da leitura. Só serve de base se foi lida depois do último horário do último dia e com todos os profissionais e planos conhecidos.
- Só com "Horas do clube" no tempo padrão, "Parte de cada profissional" pelo relatório e divisão por plano (Configurações › Clube).
- Testes: `teste_horas_iguais.sql`, `extensao_relatorio.test.js` e `admin_relatorio.test.js`.

## 058: vender assinatura pela comanda (`058_vender_assinatura_na_comanda.sql`)
- **Ação `comanda_vender_plano`** (uma transação só): cria o contrato (começa hoje), registra a primeira mensalidade se já foi recebida (com a taxa da
  forma, como em 046), anota quem vendeu (`ag_plano_vendas`, vira ponto no BarberMeta) e, se pedido, troca os serviços da comanda pelos do plano
  (pelas regras de `ag_x_comanda_salvar`). Se qualquer parte é recusada, nada fica.
- O número do contrato vai para a comanda aberta. O que continua cobrado nela ganha o desconto de membro (nunca sobe o preço).
- Comanda finalizada: vende sem mexer nela. Comanda com pagamento online ou crédito separado: vende, mas não troca os serviços.
- Contrato encerrado que ainda estava na lista sai dela, e a venda é um contrato novo. Contrato ativo, pausado ou telefone de outro plano: recusa.
- **Acesso `vender_plano`** (nasce desligado): vende só nas comandas que a pessoa vê, pelo preço do plano e em nome dela. Quem tem o Clube pode mudar o valor.
- Testes: `teste_vender_na_comanda.sql` e `admin_vender.test.js`.

## 059: ações e configurações novas em lista (`059_acoes_em_lista.sql`)
Cada ação nova do painel fazia reescrever `ag_adm_exec_extra` e `ag_adm_permite_extra`; cada opção nova, a `ag_x_config_salvar`.
Agora é uma linha na migração: `ag_acao_nova(...)` grava em `ag_acoes` e `ag_opcao_nova(...)` em `ag_opcoes`. As funções
antigas consultam as listas só no fim, então **o que já existia continua igual** (comparado ação por ação e acesso por acesso).
- `ag_acoes`: quem pode (`todos`, `dono` ou `acesso` + lista) e o alcance (`tudo`, `comanda`, `profissional`: quem não vê a agenda de
  todos só mexe no que é dele). Ao cadastrar, confere se a função `ag_x_<acao>(uuid, jsonb)` existe, se o acesso existe e se a ação não
  é uma das antigas; e fecha a função para o site.
- `ag_opcoes`: `sim_nao`, `numero` (mínimo e máximo), `escolha` (lista) e `texto` (tamanho). Valor inválido é recusado com o nome do
  campo e nada é gravado, nem as outras opções do mesmo pedido.
- Fora da lista, a ação continua respondendo `acao` (não existe). As duas tabelas são fechadas: só as funções do painel leem.
- No banco real desde 28/12/2026: impressão digital igual à do ensaio; configurações, acessos da equipe e agendamentos iguais antes e depois.

## 060: clube em vaga a mais e comanda numa tela só
- `ag_agendamentos.clube_vaga`: marcada pelo gatilho `ag_clube_vaga` quando um serviço do clube cai numa vaga a mais, por qualquer
  caminho (agendar, remarcar, arrastar, trocar serviço, vender plano). Mudou de lugar ou deixou de ser clube: a marca sai. Apagar a
  vaga depois não tira a marca. Comanda importada não muda.
- `ag_x_clube_vaga_ver`: só leitura; o painel consulta antes e pergunta. Opção `clube_vaga_perguntar` em Configurações › Clube.
- Painel: vaga a mais só muda de cor; tocar nela dá agendar, editar ou excluir; toda vaga criada ou salva vai "no site, só avulsos"
  (as antigas `painel` ficam como estão até alguém salvar). A comanda lança, recebe e finaliza na mesma tela (`ligarCaixa`).
- Site: assinante não vê os planos à venda; avisos ligados viram uma linha; fotos em carrossel.
- No banco real desde 28/12/2026 (horário de Brasília): impressão digital igual à do ensaio; agendamentos iguais antes e depois, fora a marca.

## `061_igual_nos_horarios_futuros.sql`: "Deixar igual" também no arquivo de horários futuros

- **O problema:** a 055 só valia para o arquivo completo. No de horários futuros, o horário já ocupado no painel ficava e
  o de lá não entrava; o que mudava ou era desmarcado lá também não era conferido.
- **Agora:** a mesma caixa "O que está lá vale" (vem ligada) aparece nesse arquivo e segue as regras da 055. Desligada,
  a importação é a de antes.
- **Marcado pelo site:** se lá a hora é de outro cliente, dá lugar também (vale nos dois arquivos). A prévia e o fim
  listam essas pessoas, porque o painel não avisa ninguém. O do site sem nada lá nessa hora continua ficando.
- **Hoje:** o arquivo não traz o que já passou nem o que foi finalizado, então só é conferido o que começa mais de 1 hora
  depois da leitura (`so_futuros`).
- **Continuam sem sair:** mexido aqui depois da leitura, pagamento online, crédito, brinde e "a receber". A lista diz o motivo.
- **Desmarcado aqui e ainda marcado lá:** continua só avisando, como na 055.
- A extensão não mudou. Testes: `teste_igual_futuros.sql` e os passos "061" de `admin_igual.test.js`.
- Instalada em 29/12/2026: impressão digital igual à do ensaio, nenhum agendamento alterado. No banco real, com dados inventados
  e desfeitos: um do site e um à mão deram lugar aos de lá, "Desfazer" devolveu os dois e nenhum aviso foi criado.

## 063: relatório completo (análise do período)
`ag_x_relatorio_mais` (acesso Relatórios) e `ag_x_relatorio_clientes` (acesso Clientes, porque traz nome e telefone). Só leitura.
- **Pessoa:** comanda importada só traz o nome. Ele vira o telefone do cadastro quando só um cliente serve (nome único, ou único com
  visita no Agenda Serviço até aquela data). Quem fica só com o primeiro nome não entra em novos, retorno, melhores nem sumidos.
- **Ticket:** avulsos = serviços e produtos das comandas finalizadas sem clube. Com o clube = faturamento do relatório ÷ todos.
- **Ocupação:** minutos com cliente ÷ minutos abertos (horário + vagas a mais − bloqueios + encaixes fora do horário). Dia sem
  atendimento do profissional não conta. O horário de trabalho usado é o de hoje: não há histórico de horários.
- **Retorno:** quem veio até N dias antes (`rel_retorno_dias`, 45) já teve o prazo para voltar; conta a primeira visita da janela.
- **Faltas:** meses importados ficam fora (só trazem o que foi feito); o que a barbearia tirou não conta; vaga reaproveitada não é perda.
- **Comparação:** mesmos dias do mês passado, mês inteiro com mês inteiro, ou os dias logo antes. Sem dados antes, fica em branco.
- **Previsão:** finalizado + marcado + média do mesmo dia da semana (4 semanas) + clube (o maior entre este mês e o passado).
- **Gráficos** (painel, bloco "gráficos dos relatórios"): `gAnel`, `gBarras`, `gCols`, `gAcum`, `gAneis`, `gDiv`. Cor fixa por assunto: serviços azul, produtos
  laranja, clube violeta, casa verde, comissões rosa, taxas amarelo. As tabelas continuam embaixo, em "Tabela completa". `dias` = série por dia.
- Testes: `teste_relatorio_completo.sql` (contas à mão) e `admin_relatorio_completo.test.js`.
- Instalada em 30/12/2026 (`ag_063_relatorio_completo`): impressão digital igual à do ensaio, nenhum agendamento alterado; total, dias e
  profissionais iguais ao relatório nos 3 últimos meses. Painel publicado (`dpl_78TzcvtFhXLQUTVYejh9GMQMFn7R`).

## 064: faturamento total por dia no relatório
- `ag_rel_dias` ganhou o valor do clube no período e devolve `v` (clube do dia). Serviços + produtos + clube de todos os dias = faturamento bruto, sem sobrar centavo.
- O clube entra no dia do vencimento ou do pagamento, como no relatório. Mês fechado do Agenda Serviço só traz o total: é repartido pelas horas de clube de cada dia.
- Painel: gráficos por dia com o clube e o total escrito em cima; ticket médio geral (todos os clientes) na frente do de avulsos.
- Instalada em 29/12/2026, horário de Brasília (`ag_064_faturamento_total_por_dia`): impressão digital igual à do ensaio; a soma dos dias fechou com o faturamento bruto em outubro,
  novembro e dezembro. Painel publicado (`dpl_5PA1cpxCwDZiokJXiPRPoHKFx2ex`).

## 065: blindagem para virar o sistema principal
Sessão do dono (`D1.`, tabela `ag_dono_sessoes`), equipe não cai ao recarregar, senha errada conta por aparelho, limites do
site (`site_protecao`, `site_max_por_telefone`), `painel_principal` trava a importação de horários de lá, funções do primeiro
painel fechadas. O dono cria senha nova de um aparelho em que já está dentro, sem a antiga. Painel: aviso sem internet, espera máxima de 45 s, aviso de versão nova e `admin/vercel.json` (cabeçalhos).
Impressão digital esperada depois: `1935|97ee8a49b28bbd661362508759587ece|38|c2ab1011639da26ec3324e20912861ad`.
Instalada no banco real em 30/12/2026 (impressão conferida, nenhum agendamento mudou, teste desfeito) e painel e site publicados no mesmo dia.

## 066: avisos pelo WhatsApp, aos poucos
WhatsApp automático › Avisos (só o dono): recado para o clube, avulsos, todos ou só os números de teste. Tabelas `ag_wa_avisos` e `ag_wa_aviso_para`.
`ag_wa_avisos_passo` roda dentro de `ag_wa_tick` e põe um aviso por vez em `ag_wa_saida` (tipo `aviso`), só sem outra mensagem esperando; o resto
das travas é o do envio de sempre. Precisa do WhatsApp ligado e liberado para todos (o público "Só teste" roda também no modo de teste). Um aviso por vez; 5 falhas seguidas pausam sozinhas.
Instalada no banco real em 02/01/2027 (`ag_066_avisos_whatsapp`), impressão `1981|e8c2c1cb490cbdb8f13e9d3ea101f683|38|91f7537465c6ce3908ccc8e2436104b7`, igual à do ensaio; painel publicado em seguida.

## Painel, sem mudança no banco (30/12/2026)
- Vaga a mais em turquesa com "Encaixar: avulso ou membro ausente" (`VG_QUEM`).
- Topo da agenda da equipe: quem atende e tem a permissão "faturamento" vê a própria comissão do dia (`vePropriaCom`, `carregarCom`), e não o valor das
  comandas. Serviços e produtos pela comissão gravada; clube = comissão do clube no mês × horas de clube do dia ÷ horas do mês (estimativa até o mês fechar).
- "Horários livres para o cliente" na agenda (`horariosLivres`, `livresDoDia`, `livresTexto`): monta o texto para o WhatsApp a partir da ação `dia`, com os mesmos
  horários "Livre" da tela em que cabe o tempo escolhido; as vagas a mais só entram se a pessoa escolher.
  Com mais de um profissional, "Sem preferência" junta os horários de todos sem repetir e sem nome.
- Bloqueios: `formBloqueio` tem três modos (um dia, vários dias, repetir) com resumo dos dias antes de bloquear; "Bloqueio recorrente" na tela de Bloqueios
  abre direto em repetir, com 1 ano (o máximo do servidor). Usa a ação `bloquear` de sempre (`ag_x_bloquear`, 025).
- Clube › "Hoje" (`cbDia`, `cbUmDia`): um dia só no período mostra o resumo do dia no lugar dos quadros, com setas para o dia anterior e o próximo.

## 067 (instalada em 02/01/2027): mais horários para um assinante

Pai e filhos que usam o mesmo número. `ag_assinantes.limite_clube` (vazio = limite geral) e `ag_clube_lim`, a conta única do limite
no site, em Meus horários, no painel e na comanda. Na ficha do assinante: "Liberar mais horários" (ação `assinante_limite`, acesso do clube).
Com a liberação, o site pergunta "Para quem é este horário?" e a agenda mostra "Pedro (Jorge)"; o cadastro do cliente fica no nome do titular.
Ordem: banco primeiro, depois painel e site.

## 068: cartão cadastrado no Agenda Serviço

`ag_assinantes.cartao_la` (ficha do assinante, ação `assinante_cartao`, acesso do clube): quem tem cartão no AS Pay não recebe o aviso
antes nem no dia do vencimento (só o de atraso), no WhatsApp (`ag_wa_cobrancas`) e no app (`ag_app_tick`). A regra liga e desliga em Clube › Mensagens
(`ag_wa_config.cobranca_pula_cartao`). O aviso de cartão recusado continua à mão, pela ficha. A migração não marca ninguém.
Ordem: banco primeiro, depois painel.

## 068, 069 e 070 (02/01/2027, instaladas no banco real)
- **068** Cartão no Agenda Serviço: quem tem a marca não recebe o aviso antes nem no dia do vencimento, só o de atraso. 142 assinantes marcados a pedido do dono.
- **069** Site: primeiro o dia, depois o profissional (`ag_config.site_ordem`, 'dia' ou 'profissional') e dias à frente só para avulsos (`ag_config.dias_avulso`, 0 = igual ao clube). `ag_livres_dia` devolve `atende`: folga não é "Esgotado".
- **070** Luz do WhatsApp na Agenda (`wa_luz`), faixa vermelha em todas as telas quando cai e aviso repetido das 7h às 22h (`ag_config.wa_avisar_min`, 0 = só na hora em que cai).
- Impressão digital depois da 070: `1997|cdc035320674d8ac4bf9d8542959e3fb|38|7eaa5096a8857213251a25add27914ed`.

## Próximos passos
1. **Importar a lista real de assinantes** do Agenda Serviço (Assinatura ›
   Contratos) pra `ag_assinantes`, mantendo atualizado (a do BarberMeta está
   desatualizada). A extensão já captura essa tela.
2. ~~Conectar o site (front) a essas funções e publicar pra teste.~~ **Feito.**
3. Painel interno do Carlos (ver fila, agendamentos) — usa `service_role`.
4. ~~Pagamento~~ **Feito pela InfinitePay (019)**: falta o Carlos digitar a
   InfiniteTag em Configurações › Pagamentos online, ligar e testar com R$ 1,00.
5. **Ligar o WhatsApp**: na Z-API Omni, ter o canal de WhatsApp Web com
   assinatura ativa e o QR code lido; gerar uma **Chave de API** nova (Segurança,
   acesso total) e colar no painel (WhatsApp automático › Ajustes, com ID do
   canal e Token do canal); o painel configura o aviso na Omni sozinho. Cadastrar
   os números de teste e mandar a mensagem de teste. (Com a Z-API normal: Instance
   ID, Token e Client-Token, e o endereço do webhook colado à mão na Z-API.)
   Com o celular pessoal conectado, o número de teste tem que ser **outro**
   celular (o que está conectado não recebe dele mesmo). Depois do teste,
   desconectar (WhatsApp › Aparelhos conectados, e no painel "Apagar conexão").
   Os horários que vieram do Agenda Serviço continuam avisados por lá (051): só
   desligar os lembretes de lá se "Horário que veio do Agenda Serviço não recebe"
   for desmarcado (senão o cliente recebe dobrado).
