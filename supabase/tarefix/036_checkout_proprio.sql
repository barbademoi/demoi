-- 036 · Checkout próprio (InfinitePay) também para o Tarefix, o BarberMeta e o Plus.
-- As compras ficam na mesma tabela das vendas do Extrafix (tarefix.vendas):
-- o pedido nasce pendente, o pagamento é conferido na InfinitePay e a conta
-- é liberada sozinha. A Hotmart deixa de vender.

alter table tarefix.vendas drop constraint if exists vendas_produto_check;
alter table tarefix.vendas
  add constraint vendas_produto_check check (produto in ('tarefix', 'extrafix', 'barbermeta', 'plus'));

create index if not exists vendas_email_produto_idx on tarefix.vendas (email, produto, criado_em desc);
