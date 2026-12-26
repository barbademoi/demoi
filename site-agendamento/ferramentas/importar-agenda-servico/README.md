# Importar o histórico do Agenda Serviço

Lê o PDF "Relatório de faturamento total" que o Agenda Serviço exporta (um mês
por arquivo) e monta a carga para as tabelas `ag_imp_*` da migração
`031_importado.sql`. O resultado aparece no painel em Relatório › "Histórico do
Agenda Serviço".

**Os PDFs têm nomes de clientes.** Trabalhe sempre numa pasta fora do Git. Nunca
salve aqui PDFs, textos extraídos, JSON nem os arquivos `.sql` da carga (o
`.gitignore` desta pasta já recusa esses tipos).

## Passos

Precisa de Python 3 com `pdfplumber`. Rode com `python3 -I`, numa pasta de
trabalho separada:

1. Ler o PDF:
   `python3 -I ler.py relatorio.pdf mes.json`
   Mostra o período, quantas linhas de serviços e de produtos leu e quantos
   avisos deu. O certo é 0 avisos.
2. Conferir com a página 1:
   `python3 -I conferir.py mes.json`
   Os serviços de cada profissional têm que bater com a página 1. Os produtos do
   detalhe saem pelo preço de tabela; quem vale é a página 1.
3. Montar a carga:
   `python3 -I montar_carga.py mes.json carga/`
   Gera `01_mes.sql` (cria o mês e devolve o `mes_id`), `02_linhas_NN.sql` (as
   linhas, em partes) e `conferencia.json` (o que tem que bater depois).
   `--substituir` troca um mês que já foi importado.
4. Gravar, sem colar as linhas num editor de SQL (os nomes dos clientes vão
   direto para o banco):
   - crie uma chave de 64 letras e números num arquivo só seu, por exemplo
     `openssl rand -hex 32 > chave.txt` (com permissão só para você);
   - grave no banco só o sha256 dela (sem a quebra de linha), por dentro do banco:
     `select ag_imp_chave_nova('<barbearia>', '<sha256>', 30);` (vale 30 minutos,
     no máximo 120);
   - mande cada mês:
     `python3 -I enviar.py mes.json --url https://<projeto>.supabase.co --chave-publica <chave pública do site> --chave chave.txt`
     e, no último mês, acrescente `--fim` para apagar a chave.
   O `enviar.py` para no primeiro erro e confere as contagens e as somas que o
   banco devolve. Se parar no meio, rode o mesmo mês de novo com `--substituir`.
   Outro jeito (só por dentro do banco): rodar `01_mes.sql`, pegar o `mes_id` e
   rodar cada `02_linhas_NN.sql` trocando o texto `MES_ID` por ele.
5. Conferir no banco: linhas, somas e a coluna "Total" do mês têm que bater com
   o `conferencia.json`.
6. (Opcional) Levar o mês para a agenda: painel › Relatório › "Histórico do
   Agenda Serviço" › "Levar para a agenda" (só o dono). As comandas já atendidas
   entram na agenda como finalizadas, com pagamento, e passam a contar no Caixa,
   no Relatório e nas comissões. Nenhuma mensagem é enviada. Regras na 032, em
   `db/README.md`.

## Regras da carga

- Clube = linha com valor "assinatura" ou serviço com CLUBE no nome que saiu por
  R$ 0,00.
- O profissional é ligado ao cadastro do sistema pelo nome ou pelo apelido, sem
  acento e sem diferença de maiúsculas. Quem não existe no sistema (por exemplo
  a própria barbearia) fica sem ligação e aparece pelo nome do relatório.
- A taxa de cada forma de pagamento vai como está no relatório (por exemplo
  `1,50%` vira `1.5`).
- A carga sozinha não vira agendamento, mensagem, cobrança, comissão ou Caixa do
  sistema novo. Isso só acontece se o dono usar "Levar para a agenda" (032), e
  mesmo assim nada é enviado ao cliente.
- Para tirar um mês: painel › Histórico › "Apagar este mês do histórico" (só o
  dono).
- `--substituir` e "Apagar este mês" também tiram da agenda as comandas daquele
  mês (o banco devolve `estava_na_agenda` e o `enviar.py` avisa). Depois de
  substituir, use "Levar de novo" no painel.

## Assinantes (planilha do Agenda Serviço)

`assinantes.py` lê a planilha "Relatório de Assinantes" (Assinatura › Relatórios,
em Excel) e grava os contratos do clube no painel, pela migração
`033_assinantes_importados.sql`. **A planilha tem nomes e telefones**: deixe-a
numa pasta fora do Git (o `.gitignore` desta pasta também recusa `.xlsx` e
`.csv`). O programa só mostra contagens e somas, nunca nomes ou telefones.

O que vira cada aba (uma pessoa = DDD + 8 últimos números do telefone):

| Aba | Vira |
|---|---|
| 1. Recebidos | cobrança paga, com o recebimento do clube (data e forma) |
| 2. A Receber | cobrança em aberto |
| 3. Inadimplentes | cobrança em aberto já vencida (aparece como vencida) |
| 4. Novos | o contrato começa na data da venda |
| 5. Ativos sem cobrança | contrato "Pelo Agenda Serviço", com a observação "Conferir" |

Todo o resto entra com cobrança manual: daqui pra frente o dono dá baixa no
painel (Clube › ficha do assinante, ou na comanda). Valor e dia do contrato vêm
da cobrança mais nova de A Receber; senão de Inadimplentes; senão de Recebidos;
senão da venda. Quem já está no painel fica de fora (o banco conta e diz o motivo).
O contrato começa no mês da cobrança mais antiga da planilha (para os Novos, na
data da venda, ou antes se houver cobrança anterior); o banco recusa cobrança de
antes do início do contrato (`antes_do_inicio`).

Passos (Python 3 com `openpyxl`, sempre `python3 -I`, numa pasta de trabalho
separada):

1. Conferir sem gravar nada:
   `python3 -I assinantes.py planilha.xlsx --posicao AAAA-MM-DD --conferir`
   (`--posicao` é a data "posição em ..." da planilha). Mostra quantas pessoas,
   pagas, em aberto e vencidas, as somas de cada aba (têm que bater com a linha
   "Total" de cada uma) e os problemas encontrados. O certo é nenhum problema.
2. Chave de uso único, igual à dos relatórios: `openssl rand -hex 32 > chave.txt`
   (só você lê o arquivo) e, por dentro do banco,
   `select ag_imp_chave_nova('<barbearia>', '<sha256 da chave, sem a quebra de linha>', 30);`
3. Gravar:
   `python3 -I assinantes.py planilha.xlsx --posicao AAAA-MM-DD --enviar --url https://<projeto>.supabase.co --chave-publica <chave pública do site> --chave chave.txt --parte 50 --fim`
   Só aceita endereço `https://`. Abre um lote, manda as pessoas em partes de 50
   e confere, em cada parte, as contagens e as somas que o banco devolve. Se uma
   parte der erro, ela volta atrás inteira: rode de novo com a mesma planilha e o
   lote que ficou aberto continua de onde parou (quem já entrou volta como
   `ja_importado`). Enquanto esse lote estiver aberto, outra planilha é recusada
   (`lote_aberto`). No fim o banco compara o lote com a planilha (contratos, valor
   por mês, pagas, em aberto, recebimentos e as somas): o lote só fecha se tudo
   bater; se não bater, mostra o que ficou diferente e o lote continua aberto.
   Depois de fechado, a mesma planilha (mesma posição e mesmo arquivo) não abre
   outro lote. Com `--fim`, apaga a chave. Depois apague `chave.txt`.
4. Conferir no painel: Clube › Contratos (Ativos e Inadimplentes) e Clube ›
   Cobranças do mês.

Complemento (quem ficou de fora porque o número já estava no painel,
`ja_no_painel`): o banco pula qualquer número que já tenha contrato no painel,
de qualquer situação (ativo, encerrado, excluído ou de outro lote). Para trazer
essa pessoa como está na planilha:
- confira o contrato que já está no painel. Só um contrato de teste já
  excluído, sem recebimento, pode ser apagado de vez por dentro do banco, junto
  com as cobranças dele que não têm recebimento (o banco não aceita duas
  mensalidades do mesmo mês para o mesmo número). Contrato ativo, encerrado ou
  com pagamento não se apaga: deixe esse número fora do complemento;
- grave num arquivo fora do Git os telefones, um por linha (`#` começa um
  comentário; o arquivo precisa estar em UTF-8), e rode os passos 2 e 3 com
  `--somente numeros.txt`, com a mesma planilha e a mesma `--posicao` do lote
  principal. A conferência continua valendo para a planilha inteira (se ela
  mostrar problemas, nada é enviado) e, no fim, mostra numa linha à parte os
  totais só desses números;
- as opções vão separadas do valor (`--somente numeros.txt`); opção
  desconhecida, repetida ou escrita com `=` faz o programa parar sem enviar nada;
- o complemento abre um lote à parte, com nome próprio ("... - complemento
  <código>, N números"), e só fecha se todos os números do arquivo entrarem: se
  algum ficar de fora, o programa diz qual (só os 4 últimos números) e quantos do
  arquivo já entraram (esses já valem no painel), e o lote continua aberto,
  segurando outras cargas, até rodar de novo com o mesmo arquivo ou ser desfeito.
  O mesmo complemento não entra duas vezes. Os pagamentos entram como os do lote
  principal: os que caem nos dias que vieram do Agenda Serviço não somam de novo
  no valor do clube;
- a ficha de cliente que já existia continua como estava (o banco só cria ficha
  nova). Se ela tinha um nome de teste, troque pelo nome do contrato.

Para desfazer um lote inteiro (só por dentro do banco):
`select ag_imp_assin_desfazer('<barbearia>', '<id do lote>');` Se o painel já
mexeu nesses contratos depois da importação, ele recusa (`mexido`) e diz quantas
coisas; `ag_imp_assin_desfazer('<barbearia>', '<id do lote>', true)` apaga mesmo
assim, inclusive o contrato da lista que foi cadastrado de novo, reativado ou
corrigido. Nunca apaga o que já existia antes do lote (cobranças e recebimentos
lançados antes voltam em `anteriores` e ficam), nem ficha de cliente que o painel
editou. Depois de ligar "Inclusive os assinantes que vieram do Agenda Serviço"
(Configurações › Pagamentos online), o lote não pode mais ser desfeito
(`importados_online`).
O id do lote está em `ag_imp_assin_lotes`.

Cuidados enquanto o Agenda Serviço ainda cobra o cartão:
- toda mensalidade que ele cobrar precisa da baixa no painel, senão o assinante
  aparece como vencido. Use Configurações › Clube › "Considerar em atraso
  depois de (dias)" (por exemplo 3) para dar tempo de dar a baixa antes de o
  assinante ver "Seu plano venceu" no site;
- as mensagens de cobrança do clube (Clube › Mensagens) não vão para quem veio
  da planilha enquanto "Inclusive os assinantes que vieram do Agenda Serviço"
  estiver desligado; ligadas, elas vão só para os outros contratos de cobrança
  manual (a tela diz quantos);
- ao dar baixa do que o Agenda Serviço cobrou, use a data em que ele cobrou (não
  a de hoje): o que cai nos dias que vieram do Agenda Serviço já está no valor do
  clube de lá e não soma de novo;
- o pagamento online da mensalidade (Configurações › Pagamentos online) e o
  link fixo de pagamento (do plano ou do clube) não valem para quem veio da
  planilha enquanto "Inclusive os assinantes que vieram do Agenda Serviço"
  estiver desligado: o site não mostra "Pagar", as mensagens não levam link e a
  venda do plano para um número da lista, pelo site ou pelo painel, é recusada.
  Ligue só quando o Agenda Serviço parar de cobrar, para ninguém pagar duas
  vezes. Contrato da lista continua da lista mesmo excluído e cadastrado de
  novo, reativado ou com a data de início corrigida: se ele recomeçar, cancele as
  cobranças antigas que não valem mais;
- passar um contrato de "Pelo Agenda Serviço" para Manual deixa os meses que já
  venceram como cobrados pelo Agenda Serviço (dá para reabrir cada um no painel).

## Lista de clientes (`clientes.py`)

O Agenda Serviço exporta a lista de clientes num `.csv` (nome, telefone, nascimento, último agendamento). O
arquivo tem nomes e telefones: fica fora do Git, como os PDFs.

1. Conferir, sem mandar nada (só contagens, nunca nomes nem números):
   `python3 -I clientes.py clientes.csv --posicao AAAA-MM-DD --conferir`
   `--posicao` é o dia em que a lista foi exportada.
2. Mandar, com a mesma chave de uso único do passo 4 acima:
   `python3 -I clientes.py clientes.csv --posicao AAAA-MM-DD --enviar --url https://<projeto>.supabase.co --chave-publica <chave pública do site> --chave chave.txt --fim`
   O programa confere a conta de cada parte e a do lote (novos, já existentes e de fora).

Regras em `db/README.md`, na 045. Precisa da migração `045_lista_clientes.sql`.
