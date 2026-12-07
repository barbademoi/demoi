-- =====================================================================
-- TAREFIX — 039 · Unidade extra paga (R$ 47, pagamento único)
--
-- A unidade (038) passa a ser vendida no checkout próprio (InfinitePay:
-- Pix ou cartão), como o Tarefix e o Plus. O pedido guarda em `detalhes`
-- o nome da unidade, se copia funções e catálogo e, depois de liberado,
-- o id da unidade criada.
-- =====================================================================

alter table tarefix.vendas drop constraint if exists vendas_produto_check;
alter table tarefix.vendas add constraint vendas_produto_check
  check (produto = any (array['tarefix', 'extrafix', 'barbermeta', 'plus', 'unidade']));

alter table tarefix.vendas add column if not exists detalhes jsonb;
