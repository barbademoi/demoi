-- =====================================================================
-- TAREFIX — 019 · Plano de vendas: comissão, níveis e marketing diário
--  - item: comissão aproximada por venda (R$) e se é "extra rápido"
--    (não ocupa agenda: depilação, lanbena, hidratação).
--  - config: clientes atendidos por mês (base da meta), média atual de
--    extras (R$/mês), nível escolhido na reunião e o lembrete diário de
--    marketing.
-- =====================================================================

alter table tarefix.plano_vendas_itens add column if not exists comissao numeric(8,2);
alter table tarefix.plano_vendas_itens add column if not exists rapido boolean not null default false;

alter table tarefix.plano_vendas_config add column if not exists clientes_mes integer check (clientes_mes is null or clientes_mes between 1 and 5000);
alter table tarefix.plano_vendas_config add column if not exists base_extras_mes numeric(8,2);
alter table tarefix.plano_vendas_config add column if not exists nivel text check (nivel is null or nivel in ('bronze', 'prata', 'ouro', 'diamante'));
alter table tarefix.plano_vendas_config add column if not exists lembrete_marketing boolean not null default true;
