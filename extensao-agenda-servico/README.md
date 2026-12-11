# Extensão "BarberMeta: Agenda Serviço" (v2.0, pronta para a Chrome Web Store)

Pega o relatório de faturamento do **Agenda Serviço**, usando a sessão que já
está logada no navegador do dono, e envia pro **BarberMeta**. **Nunca pede nem
guarda senha:** o código roda dentro da aba já logada e reaproveita os cookies
dela. O tráfego pro BarberMeta leva só os números do relatório.

Por que extensão e não um robô no servidor: o Agenda Serviço fica atrás do
Cloudflare, que recusa acessos vindos de servidor ("Attention Required").
A extensão roda no navegador do próprio dono, com o login dele.

---

## Como funciona

**Primeira vez (pelo ícone da extensão):**

1. O dono abre o Agenda Serviço, faz login e vai até a **tela do relatório de
   faturamento** (por barbeiro).
2. Clica no ícone da extensão → **Atualizar infos**.
3. A extensão lê a tela, manda pro `POST /api/import-agenda` e **guarda o
   endereço do relatório** (`relatorioUrl` no `chrome.storage.local`).

**Depois (pelo BarberMeta 2.0, Lançar → "Atualizar do Agenda Serviço"):**

1. A página do BarberMeta conversa com a extensão por `window.postMessage`
   (`ponte.js`, content script só em barbermeta.com.br).
2. O `fundo.js` (service worker) abre o relatório guardado numa aba em segundo
   plano, troca as datas do endereço pelas do mês atual quando o endereço tem
   exatamente duas datas, espera a tabela aparecer e roda o mesmo extrator.
3. Os números voltam pra página, que mostra para o dono **conferir** (com o
   período lido na tela) antes de salvar pelo mesmo `/api/import-agenda`.
4. Se o Agenda Serviço pedir login ou o relatório não aparecer em 45 s, a aba
   fica aberta na frente e o BarberMeta explica o que fazer.

Mensagens da ponte:

| Da página | Resposta |
|---|---|
| `{ fonte:'barbermeta', tipo:'agenda-ping' }` | `{ fonte:'bm-extensao', tipo:'agenda-pong', versao, temRelatorio }` |
| `{ fonte:'barbermeta', tipo:'agenda-atualizar', id, ciclo:{ inicioIso, ateIso } }` | `{ fonte:'bm-extensao', tipo:'agenda-resultado', id, ok, dados?, periodo?, motivo? }` |

`motivo`: `sem_relatorio`, `login`, `nao_achou`, `aba_fechada`, `recarregar`, `origem`, `erro`.

## Publicar uma versão nova

1. Suba `version` no `manifest.json`.
2. Gere o zip: `cd extensao-agenda-servico && zip -r ../public/extensao/barbermeta-agenda-servico.zip . -x README.md`
3. Na Chrome Web Store (painel do desenvolvedor) → o item → **Pacote** → enviar o zip novo.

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

Pela loja: link na página **Conectar o Agenda Serviço** do BarberMeta 2.0
(`/v2/conectar/agenda-servico`). Enquanto a loja não aprova, ou para testar
uma versão nova:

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
