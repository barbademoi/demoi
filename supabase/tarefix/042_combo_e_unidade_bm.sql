-- CHECKOUT PRÓPRIO · produtos novos na tabela de vendas:
-- - combo: um ou vários apps para a conta logada (BarberMeta, Tarefix,
--   Extrafix, Brindoleta), com o preço de cliente e desconto no combo;
-- - unidade-bm: unidade extra do BarberMeta (R$ 67 por ano).
alter table tarefix.vendas drop constraint if exists vendas_produto_check;
alter table tarefix.vendas add constraint vendas_produto_check
  check (produto = any (array['tarefix', 'extrafix', 'barbermeta', 'plus', 'unidade', 'combo', 'unidade-bm']));
