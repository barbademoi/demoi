# Extensão "Atualizar infos no BarberMeta" (uso próprio)

Pega o relatório de faturamento do **Agenda Serviço** — usando a sessão que já
está logada no seu navegador — e envia pro **BarberMeta**, gravando igual ao
lançamento diário (acumulado por dia, sobrescreve o dia se reenviar, não
duplica). **Nunca pede nem guarda senha:** o código roda dentro da aba já logada
e reaproveita os cookies dela. O tráfego pro BarberMeta leva só os números do
relatório + um token de importação.

---

## Como funciona (visão rápida)

1. Você abre o Agenda Serviço, faz login e vai até a **tela do relatório de
   faturamento** (por barbeiro).
2. Clica no ícone da extensão → **Atualizar infos**.
3. A extensão injeta um leitor na própria aba (mesma sessão) e extrai:
   faturamento, comissão, serviços, produtos, assinaturas e atendimentos por
   barbeiro.
4. Manda pro `POST /api/import-agenda` do BarberMeta com o token.
5. Mostra "✓ Enviado — X barbeiros atualizados" (ou o erro).

Se o Agenda Serviço **não** estiver aberto/logado na tela do relatório, ela
avisa sem quebrar nada.

---

## PARTE 0 — de onde vêm os dados (já investigado no agendas.link)

Investigado pelo Network do Agenda Serviço (`agendas.link`). Conclusão:

- **Totais da CASA → endpoint JSON interno (CASO A).** A extensão chama, na
  própria sessão logada, `get-dados-faturamento-bruto.ajax.php`, que devolve
  `{ faturamento_total, faturamento_servicos, faturamento_assinaturas,
  faturamento_produtos }`. Números oficiais, limpos.
- **Por barbeiro → montado na tela (CASO B).** Os endpoints JSON do Agenda
  Serviço são **só a nível de casa ou de cadastro** (`getDadosFuncionarios` =
  id/nome/% comissão; `getDadosServicosParaFuncionarios` = configuração).
  **Nenhum devolve o valor em R$ por barbeiro** — esse detalhe (tabela "Total
  detalhado" + cards) é calculado na página. Então a extensão lê essa tabela
  renderizada na mesma aba logada.

O extrator já faz isso automaticamente: totais da casa via JSON + por barbeiro
lendo a tabela "Total detalhado" (barbeiros nas colunas, métricas nas linhas).
Como tentativa extra, ainda chama `getPagamento.ajax.php` — se um dia ele
responder com comissão por barbeiro, entra no lugar da leitura de tela.

### Se algum número sair errado

Abra `extrator.js` e ajuste:
- **`EP_CASA`** — caminho(s) do endpoint de totais da casa (já preenchido).
- **`classificar()`** — sinônimos das colunas/linhas (serviços, produtos,
  assinaturas, comissão…) caso a sua tela use outros títulos.
- Rode uma vez com o relatório aberto: o popup mostra quantos barbeiros casaram
  e quais ficaram "sem correspondência", então dá pra ver na hora se algo saiu
  torto.

---

## Instalar a extensão

1. Chrome → `chrome://extensions`.
2. Ligue o **Modo do desenvolvedor** (canto superior direito).
3. **Carregar sem compactação** → selecione a pasta `extensao-agenda-servico`.
4. Fixe a extensão na barra (opcional).
5. **Faça login no barbermeta.com.br** numa aba do mesmo navegador. É só isso —
   não precisa configurar token nem mexer na Vercel.

O campo de token continua no popup, mas é **opcional**: serve pra quem quer usar
sem estar logado. Deixe em branco e a extensão se identifica pela sua sessão.

---

## Lado BarberMeta — variáveis de ambiente (OPCIONAIS)

**Não são mais necessárias.** O endpoint aceita a sessão do dono logado, que é
o caminho normal e é também mais correto: cada dono importa pra barbearia dele,
em vez de todo mundo cair na conta de um e-mail fixo.

As duas abaixo continuam funcionando pra quem quer chamar o endpoint **sem
navegador** (um agendador, por exemplo):

| Variável | O que é |
|---|---|
| `AGENDA_IMPORT_TOKEN` | Um segredo forte que você inventa (ex.: 40+ caracteres aleatórios). Protege o endpoint — só quem tem o token importa. É o mesmo que você cola na extensão. |
| `AGENDA_IMPORT_EMAIL` | O e-mail do **seu** login no BarberMeta. O endpoint resolve a barbearia por esse e-mail, então a importação sempre cai na **sua** conta (RLS por barbearia). |

> Gerar um token bom: `openssl rand -hex 32` (ou qualquer gerador de senha
> longa). Guarde só na Vercel e na extensão — em lugar nenhum público.

Depois de setar as duas, faça um redeploy pra elas entrarem em vigor.

---

## Segurança / privacidade

- **Sem senha, em lugar nenhum.** A leitura acontece na aba já logada; a extensão
  não vê nem trafega sua senha do Agenda Serviço.
- **Endpoint protegido por token** + amarrado ao seu e-mail (`AGENDA_IMPORT_EMAIL`).
  Grava sempre na sua barbearia (RLS).
- **Fuso America/Sao_Paulo:** o ciclo é calculado pelo `dia_fechamento` da sua
  barbearia; `referencia` é o dia (BR) em que você clicou.
- **Idempotente:** reenviar o mesmo dia sobrescreve a foto daquele dia — não
  duplica. Ciclo fechado é recusado (reabra pra reimportar).

---

## Resolução de problemas

| Mensagem | O que fazer |
|---|---|
| "Abra e faça login no Agenda Serviço…" | Vá pra aba do Agenda Serviço, na tela do relatório, e clique de novo. |
| "Entre no BarberMeta neste navegador…" | Abra barbermeta.com.br numa aba, faça login, e clique de novo. É assim que a extensão sabe quem você é — o token virou opcional. |
| "Falha ao falar com o BarberMeta" | Só aparece se **os dois** caminhos de envio falharem (veja abaixo). Abra "Configurar (uma vez)" → **Testar conexão**: ele diz se o problema é permissão, alcance ou login. |
| Aviso vermelho "acesso ao BarberMeta bloqueado" | O Chrome está com o **acesso ao site retido** pra esta extensão. Clique em "Permitir acesso ao BarberMeta". À mão: `chrome://extensions` → esta extensão → Detalhes → **Acesso ao site** → "Em todos os sites". |
| "BarberMeta recusou: Não autorizado." | Só acontece se você preencheu um token: ele está diferente do `AGENDA_IMPORT_TOKEN` da Vercel. Apague o campo e use a sessão. |
| "…Ciclo … está fechado." | Reabra o ciclo no BarberMeta e reimporte. |
| "…Importação indisponível no momento." | Faltam `AGENDA_IMPORT_TOKEN`/`AGENDA_IMPORT_EMAIL` no ambiente da Vercel. |
| "…Conta configurada não encontrada." | `AGENDA_IMPORT_EMAIL` não bate com nenhum usuário do BarberMeta. |
| "…erro 500 no servidor (nenhuma mensagem)" | Variável de ambiente faltando na Vercel — em geral `SUPABASE_SERVICE_ROLE_KEY`. Não é problema do seu cadastro. |
| "…Nada foi gravado: as escritas no banco falharam." | Os nomes casaram, mas o banco recusou a escrita. Tente de novo; se persistir, é problema no BarberMeta. |

### Permissão de acesso ao site (a causa que se disfarça de site fora do ar)

Estar no `host_permissions` **não garante** o acesso: o Chrome deixa a pessoa
retê-lo ("Acesso ao site → Ao clicar"), e a extensão nunca é avisada. O sintoma
é cruel — o `fetch` some com "Failed to fetch", igualzinho a site fora do ar,
enquanto o BarberMeta abre normalmente numa aba comum.

E o extrator seguir funcionando reforça o engano: ele lê o Agenda Serviço por
`activeTab`, que o Chrome concede a cada clique no ícone. O BarberMeta não é a
aba ativa, então depende da permissão de verdade.

O popup detecta isso ao abrir e mostra um botão que pede o acesso.

### Como o envio chega no BarberMeta (dois caminhos)

O popup é uma página `chrome-extension://`. Pra ele, o BarberMeta é um site de
terceiros — e isso quebra de duas formas que dão a **mesma** mensagem seca
("Failed to fetch"): se o domínio redireciona pra outro host, o Chrome só segue
o salto se o destino estiver no `host_permissions`; e o cookie de sessão é de
primeira parte, então dependendo da política do navegador ele não acompanha um
POST vindo de outra origem.

Por isso o envio tem dois caminhos e a extensão troca sozinha:

1. **Direto** do popup pra `https://barbermeta.com.br/api/import-agenda`.
2. **Pela aba**: se o primeiro falhar na rede, ou voltar 401 sem token, a
   extensão procura uma aba do BarberMeta aberta (e abre uma em segundo plano
   se não houver) e refaz a chamada de lá — mesma origem, cookie garantido,
   redirecionamento irrelevante. Aba que ela abriu, ela fecha; aba sua, ela
   deixa em paz.

A linha final do resultado diz por onde foi (`envio: direto` ou `envio: pela aba
do BarberMeta`). O botão **Testar conexão** sonda os dois e informa, de cada um,
se alcançou e se a sessão chegou junto.

### Barbeiro que não foi importado

A importação **nunca falha inteira** por causa de um nome: quem casa entra, quem não casa é listado com o motivo. São três motivos diferentes, e a ação é diferente em cada um:

| Mensagem | O que fazer |
|---|---|
| "○ Ignorado por estar DESATIVADO no BarberMeta: Fulano" | O nome está certo. Reative em Configurações → Equipe se ele ainda trabalha aí. Não procure erro de digitação. |
| "○ Ignorado por ter sido EXCLUÍDO do BarberMeta: Fulano" | Ele foi apagado de vez. Se voltou, cadastre de novo. |
| "○ Falta confirmar o de-para de: Fulano" | Abra **Importar relatório** no BarberMeta e diga uma vez quem é esse nome. Depois disso ele entra sozinho em toda importação — sem precisar renomear ninguém. Se o nome não for uma pessoa (linha de total, serviço avulso), marque "Não é ninguém" e ele para de aparecer. |
| "Nenhum barbeiro foi importado…" | Nenhum nome do relatório casou com a equipe. A extensão mostra isso em vermelho — não é sucesso. |

---

## Teste de agendamento pelo painel (1.6.0)

Tela separada, aberta pelo link **"Teste de agendamento (painel) →"** no rodapé
do popup. Não mexe no "Atualizar infos".

**Arquivos**

| Arquivo | O que faz |
|---|---|
| `agenda/fonte-painel.js` | Único arquivo que conhece a tela do Agenda Serviço: lê a agenda, abre o formulário, lê a duração na lista "Adicionar serviço", preenche e clica em Agendar. **Quando sair a API, troque só este** por um `fonte-api.js` com os mesmos métodos (lista no topo do arquivo). |
| `agenda/regras.js` | Telefone (DDD + 8 últimos), "cabe até as 19h", limite do clube, comparação de serviços. |
| `agenda/fluxo.js` | Passo a passo, prazo de 2 min, histórico, parada por "conexões diferentes". |
| `agendamento.html/js` | A tela do popup. |

**Como roda:** a extensão acha a aba da Agenda que já está aberta (não abre
outra; recusa se houver duas) e roda o teste dentro dela, com a sessão de quem
estiver logado. Trocar de usuário é só entrar com outro login no painel.
O teste continua mesmo se o popup fechar.

**Ordem do teste:** confere o telefone de teste → (clube) conta os horários do
clube desse telefone de hoje até daqui 6 dias, para no 3º → relê o dia → clica no
horário livre → lê a duração do serviço e do adicional **desse barbeiro** na
lista → confere se cabe sem invadir ocupado, bloqueio ou as 19h → tira o serviço
pré-marcado → preenche nome/telefone, desliga Recorrente → confere tudo → clica
em Agendar **uma vez** → relê a agenda e confere nome, telefone, barbeiro,
horário e serviços.

**Resultados:** Agendado · Não confirmado (clicou e não deu pra confirmar, ou
apareceu "conexões diferentes") · Recusado (regra) · Cancelado (passou de 2 min,
parado, ou falhou antes de clicar; nada foi marcado).

**Nunca clica** em Bloquear horário, Encaixe, Editar, Excluir nem "Atualizar a
página". Não cancela testes: isso é feito à mão.

**Se a leitura der errado:** "Diagnóstico da agenda" copia a estrutura da tela
(telefones mascarados). Com o formulário ou a lista de serviços aberta, descreve
eles também.

## Levar os agendamentos futuros para o painel novo (1.9.0)

Serve para o dia da troca de sistema: os horários que os clientes já marcaram no Agenda Serviço
passam a aparecer na agenda do painel novo.

1. Abra a **Agenda** do Agenda Serviço, logado, numa aba só.
2. Clique no ícone da extensão › **Levar os agendamentos para o painel novo**.
3. Escolha o primeiro e o último dia (já vem de hoje até 60 dias) e clique em **Exportar agendamentos**.
   Não mexa na aba enquanto roda (alguns minutos). No fim o arquivo é baixado sozinho.
4. No painel novo, como dono: **Cadastros › Trazer do Agenda Serviço** › escolha o arquivo ›
   confira a prévia › **Trazer para a agenda**.

O que a exportação faz (arquivo `agenda/exportar.js`, rodando na aba do painel):

- **Só lê.** Troca o dia no campo de data e lê as linhas de cada profissional. Nunca clica em horário
  livre, bloqueio, Bloquear horário, Encaixe, Editar ou Excluir.
- Nos horários que mostram "2 serviços", abre o agendamento **só para ler** os serviços e fecha
  (dá para desligar na caixinha). Se não conseguir ler, o horário vai sem os serviços e o painel novo
  avisa para conferir.
- Para ler os serviços, só abre o agendamento se a linha ainda for do mesmo agendamento (pelo número
  dele). Se o horário mudou de cliente no meio da exportação, não abre o de outro.
- Profissional com uma ou duas linhas no dia também é lido. Se sobrar na tela alguma linha da agenda
  fora da leitura, o dia entra como "não lido".
- Dia que aparece como "Sem horários para esta data" só vale como fechado quando a tela prova (as
  linhas do dia anterior sumiram). Se a tela já estava assim, a exportação confere depois: abre um
  dia com agenda e volta. Sem conseguir a prova, o dia entra como "não lido" e o arquivo sai marcado
  como incompleto.
- Linha da agenda que não foi reconhecida NÃO entra no arquivo: a exportação termina com "ATENÇÃO",
  mostra a lista, e o painel novo repete o aviso ao abrir o arquivo.
- Se aparecer "Existem conexões diferentes abertas", para tudo na hora e não clica em nada.
- No fim volta a agenda para o dia em que estava (se não conseguir, avisa).
- O arquivo tem nome e telefone dos clientes. Ele vai do seu computador direto para o painel novo:
  não mande por WhatsApp nem e-mail. A cópia guardada na extensão pode ser apagada no botão
  "Apagar o arquivo guardado na extensão".

No painel novo, trazer os agendamentos não manda confirmação nem aviso para ninguém, e dá para
desfazer (sai o que ninguém mexeu). Quem não entra (mesmo minuto de outro cliente já marcado com o
mesmo profissional, ou dia/hora ilegível) aparece numa lista à parte, inteira, antes e depois de trazer.

Teste: `site-agendamento/testes/extensao_exportar.test.js` (página de mentira com a mesma estrutura
da agenda; confere que só agendamentos são abertos).

## Mapear as telas, para a extensão aprender a ler tudo (1.10.0)

O relatório do Agenda Serviço parou de abrir, então as comandas já finalizadas e os pagamentos do
clube vão passar a vir pela extensão. Antes de escrever essa leitura é preciso saber o FORMATO das
informações que o painel carrega (quais campos existem numa comanda finalizada, como o pagamento
aparece, como vêm os contratos e as cobranças do clube). O mapa serve só para isso.

1. Abra o painel do Agenda Serviço, logado, **numa aba só**.
2. Ícone da extensão › **Mapear as telas (para ler tudo)** › **Ligar o mapa**.
3. Com o mapa ligado, navegue no Agenda Serviço:
   - **Agenda:** um dia já atendido; abrir e fechar 3 comandas (avulsa finalizada, do clube
     finalizada e uma com produto ou de quem faltou);
   - **Caixa**; **Assinatura** (todas as abas e a ficha de um assinante que já pagou); **Relatório**.
4. Volte à extensão › **Baixar o mapa** e anexe o arquivo `mapa-agenda-servico-….txt` na conversa.
5. **Desligar e apagar o mapa.**

O que o mapa guarda: o endereço de cada informação que o painel pediu, o nome dos campos e o TIPO de
cada valor (`<texto 12>`, `<tel>`, `<R$>`, `<data>`), a forma das tabelas e das linhas da tela e os
valores de campos que são categorias (status, forma de pagamento, nome de serviço e de plano; nos
demais, só número curto ou sim/não). O que ele nunca guarda: nome, telefone, e-mail, documento,
endereço, observação, cartão, rótulo ou texto de tela. Chave que é um dado (nome ou telefone usado
como chave) vira só o tipo.

Como funciona: `mapa-hook.js` entra nas telas do painel (`content_scripts`, no mundo da página) e sai
na primeira linha quando o mapa está desligado. Ligado, ele só OBSERVA o que o painel já pediu
(`XMLHttpRequest` e `fetch`): não faz pedido próprio, não clica e não muda nada. O mapa fica no
`localStorage` da própria página do painel até "Desligar e apagar". Nenhuma permissão nova.

Testes: `site-agendamento/testes/extensao_mapa.test.js` (página de mentira: nenhum dado de pessoa
no mapa, nenhum pedido próprio, o painel recebe as respostas inteiras, desligado não instala nada) e
`extensao_mapa_real.test.js` (a extensão carregada no Chromium: ligar, ver, baixar, desligar).

## Ler tudo do Agenda Serviço (1.11.0)

Com o mapa das telas em mãos, a extensão passou a ler, num arquivo só, tudo o que o painel novo
precisa: os horários marcados, as comandas já finalizadas (serviços, produtos, valor e forma de
pagamento), o clube (contratos e mensalidades, com quem pagou) e o cadastro de produtos.

1. Abra a **Agenda** do Agenda Serviço, logado, **numa aba só**.
2. Ícone da extensão › **Ler tudo do Agenda Serviço**.
3. Em **Do dia**, o primeiro dia que ainda não está no painel novo. Em **Até o dia**, o último dia
   com horário marcado.
4. **Ler tudo** e não mexer na aba enquanto roda. No fim o arquivo
   `agenda-servico-completo-….json` é baixado sozinho.
5. No painel novo: Cadastros › **Trazer do Agenda Serviço** › escolher o arquivo › conferir a
   prévia › **Trazer tudo**.

O arquivo tem nome e telefone de clientes: vai do computador direto para o painel. Não mande por
mensagem nem guarde em pasta compartilhada.

Como funciona: a agenda de cada dia é lida na tela, como antes. As comandas, o clube e os produtos
são lidos pelas mesmas informações que o próprio painel do Agenda Serviço carrega, com a sessão que
já está aberta: sem senha, sem chave e sem servidor no meio. São só 6 endereços de leitura, numa
lista fixa em `agenda/exportar.js` (`ENDERECOS`), um pedido por vez. A extensão não finaliza, não
cancela, não edita e não exclui nada. Como o resto da extensão, é uma leitura não oficial: se o
Agenda Serviço mudar essas telas, a leitura para de funcionar até ser ajustada.

O arquivo sai marcado como incompleto quando algum dia não foi lido, quando alguma comanda não
abriu ou quando o clube ou os produtos não vieram. O painel avisa e não tira da agenda o que foi
desmarcado lá enquanto houver dia sem ler.

O link antigo continua no popup: **Levar só os agendamentos futuros**.

Testes: `site-agendamento/testes/extensao_completo.test.js` (página de mentira).

## Assinantes sem cobrança cadastrada (1.12.0)

No Agenda Serviço, os filhos e adicionais de um plano ficavam como assinantes ativos **sem cobrança**,
porque a mensalidade era cobrada junto com a de outro titular. A extensão lista quem está assim.

1. Abra a **Agenda** do Agenda Serviço, logado, **numa aba só**.
2. Ícone da extensão › **Assinantes sem cobrança (clube)** › **Ler os assinantes**.
3. A lista aparece na própria extensão: nome, telefone, plano, desde quando, a última cobrança que
   teve (se teve) e, quando o telefone é o mesmo de um assinante que tem cobrança, o nome dele.
4. **Copiar a lista** ou **Baixar como planilha (.csv)**.

Como decide: assinante com contrato ativo e nenhuma cobrança (não excluída) com vencimento neste
mês ou depois. Para isso lê os contratos e as cobranças de 4 meses (dois para trás, este e o
próximo), pelos mesmos dois endereços de leitura do "Ler tudo", um pedido de cada vez. Não clica em
nada e não muda nada lá.

No painel novo, cada um desses vira **Cortesia** (Clube › Contratos) ou entra em **Outros telefones**
na ficha do titular. A lista tem nome e telefone de clientes: fica só no computador do dono.

## Clube só pelas cobranças (1.13.0)

O "Ler tudo" passou a ler o clube **só pelas cobranças** dos meses do período: as recebidas, as
vencidas e as a receber, que é a mesma lista da tela **Assinatura** de lá. A lista de contratos não
é mais lida: ela trazia quem está ativo lá sem cobrança cadastrada (filhos e adicionais cobrados
junto com outro titular), e essas pessoas viravam contrato normal no painel novo.

- Quem tem cobrança no período vai para o arquivo com nome, telefone, plano, valor e vencimento da
  própria cobrança. Quem não tem cobrança não vai, e nada muda para ele no painel novo.
- No fim da leitura aparece, mês a mês, o mesmo que a tela Assinatura mostra: total, recebidas, a
  receber e vencidas, com os valores. Serve para conferir com a tela de lá antes de levar ao painel.
- A caixa **Ler também a lista de contratos** continua na tela, desligada. Ligada, a leitura volta a
  ser como na 1.11.0.
- Sem a lista de contratos são 4 endereços de leitura em vez de 5. A lista `ENDERECOS` não mudou.

A tela **Assinantes sem cobrança (clube)** continua lendo os contratos, porque é para isso que ela
serve.

## Conferência sem dados de clientes (1.14.0)

Na tela **Ler tudo do Agenda Serviço**, depois de uma leitura, o botão **Baixar a conferência (sem nomes de
clientes)** gera `conferencia-sem-nomes-….txt`. Serve para achar a diferença quando o Relatório do painel novo
não bate com o de lá, mesmo com a tela de Relatório de lá fora do ar.

- **Leva:** dia, hora, profissional, serviços, produtos, valores, formas de pagamento e número de cada comanda
  finalizada; os horários que passaram e ficaram em aberto lá; e as cobranças do clube (vencimento, dia do
  pagamento, valor e situação).
- **Não leva:** nome, telefone nem observação de cliente. Os campos são escolhidos um a um; um texto livre com
  nome ou telefone de cliente é retirado; e, se algum dado de cliente ainda aparecer no texto, o arquivo não é gerado.
- **Não lê nada a mais:** usa o arquivo que a leitura já guardou (`agenda/conferencia.js`). Nenhum endereço novo.

A tela **Levar só os agendamentos futuros** passou a avisar que o arquivo dela não leva comandas finalizadas nem
pagamentos: para o Relatório e o clube, o certo é o **Ler tudo**.

## Ler o Relatório (1.15.0; a 1.15.1 lê também as horas de clube de cada profissional)

Tela **Ler o Relatório (divisão do clube e produtos)**. Serve para o painel novo ficar com a mesma divisão do clube
do Relatório de lá e para achar as vendas de produto feitas fora de comanda, que o **Ler tudo** não alcança.

1. Na aba do Agenda Serviço, abra **Relatório**, escolha o período e deixe todos os profissionais marcados.
2. Na extensão, **Ler o Relatório** › **Começar a ler**. Aparece um aviso no canto da página.
3. Clique nas abas **Produtos**, **Assinaturas** e **Total**, esperando o ✅ de cada uma.
4. No aviso, **Baixar o arquivo** (`relatorio-agenda-servico-….json`) e abra no painel novo, em **Trazer do Agenda Serviço**.

- **Horas por plano (1.17.0):** o arquivo leva também os minutos de cada profissional em cada plano (`detalhe`). O painel usa essas
  horas como base nos dias seguintes, sem precisar ler de novo a cada mensalidade. Se as horas não fecharem com o total do plano, vai vazio.
- **Só lê o que está na tela:** não clica, não muda a data e não chama nenhum endereço (`agenda/relatorio.js`).
- **Não leva cliente:** só profissionais, planos, produtos e valores.
- **Confere antes de liberar o arquivo:** a soma dos profissionais tem de dar a coluna "Casa", as três abas têm de ser
  do mesmo período e concordar entre si. Se algo foi finalizado no meio da leitura, pede para abrir as abas de novo.
- Se aparecer "Existem conexões diferentes abertas", para na hora.

## Serviços de quem marcou mais de um (1.16.0)

Na agenda de lá, quem marcou mais de um serviço aparece só como "2 serviços". Até a 1.15 a extensão
tentava abrir o agendamento na tela para ler, e no painel de verdade isso não trazia os nomes.

Agora ela pergunta ao painel pelo número do agendamento (`getComanda`, a mesma leitura que a tela faz
quando alguém abre um horário), só leitura e sem abrir nada. Vêm os nomes dos serviços e, quando o
telefone está fora do padrão, também o nome e o telefone certos. Se a resposta for de outro cliente ou
de outra hora, não é usada. Vale para "Ler tudo" e para "Levar só os agendamentos futuros".
