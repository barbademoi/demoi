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
