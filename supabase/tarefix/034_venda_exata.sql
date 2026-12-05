-- =====================================================================
-- TAREFIX — 034 · EXTRAFIX: valor exato de cada venda
-- Cada "+1 vendi" grava o preço que o cliente pagou, a comissão do barbeiro
-- e se era assinante do clube (com o desconto). O Hoje, o Mês, o extrato e o
-- fechamento somam esses valores: mudar o preço depois não mexe no passado.
-- Vendas antigas (sem valor gravado) continuam estimadas pelo item do plano.
-- Clube: o desconto em produtos é separado do dos serviços (null = sem
-- desconto em produtos).
-- =====================================================================
alter table tarefix.plano_vendas_registros
  add column if not exists assinante boolean not null default false,
  add column if not exists desconto_pct numeric(5,2) not null default 0,
  add column if not exists preco numeric(10,2),
  add column if not exists comissao numeric(10,2),
  add column if not exists pelo_dono boolean not null default false;

alter table tarefix.empresas
  add column if not exists clube_desconto_produtos_pct numeric(5,2);
