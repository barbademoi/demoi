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
4. Gravar: rodar `01_mes.sql`, pegar o `mes_id` e rodar cada `02_linhas_NN.sql`
   trocando o texto `MES_ID` por ele.
5. Conferir no banco: linhas, somas e a coluna "Total" do mês têm que bater com
   o `conferencia.json`.

## Regras da carga

- Clube = linha com valor "assinatura" ou serviço com CLUBE no nome que saiu por
  R$ 0,00.
- O profissional é ligado ao cadastro do sistema pelo nome ou pelo apelido, sem
  acento e sem diferença de maiúsculas. Quem não existe no sistema (por exemplo
  a própria barbearia) fica sem ligação e aparece pelo nome do relatório.
- A taxa de cada forma de pagamento vai como está no relatório (por exemplo
  `1,50%` vira `1.5`).
- Nada da carga vira agendamento, mensagem, cobrança, comissão ou Caixa do
  sistema novo.
- Para tirar um mês: painel › Histórico › "Apagar este mês do histórico" (só o
  dono).
