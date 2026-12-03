-- =====================================================================
-- TAREFIX — 030 · EXTRAFIX: roteiro da reunião do plano de vendas
-- - empresas: clube de assinatura (tem? desconto do assinante nos extras)
-- - catálogo: extra que já vem incluso na assinatura
-- - config do plano: atendimentos por dia, % de assinantes e agenda
-- - itens do plano: vendas do mês passado e facilidade do barbeiro
-- =====================================================================
alter table tarefix.empresas add column if not exists clube boolean;
alter table tarefix.empresas add column if not exists clube_desconto_pct numeric(5,2) not null default 0;
alter table tarefix.empresas drop constraint if exists empresas_clube_desconto_check;
alter table tarefix.empresas add constraint empresas_clube_desconto_check check (clube_desconto_pct between 0 and 100);

alter table tarefix.extrafix_catalogo add column if not exists incluso_clube boolean not null default false;

alter table tarefix.plano_vendas_config add column if not exists atend_dia numeric(5,1);
alter table tarefix.plano_vendas_config add column if not exists pct_assinantes integer;
alter table tarefix.plano_vendas_config add column if not exists agenda text;
alter table tarefix.plano_vendas_config drop constraint if exists plano_vendas_config_roteiro_check;
alter table tarefix.plano_vendas_config add constraint plano_vendas_config_roteiro_check check (
  (atend_dia is null or (atend_dia > 0 and atend_dia <= 100))
  and (pct_assinantes is null or pct_assinantes between 0 and 100)
  and (agenda is null or agenda in ('lotada', 'pouco', 'bastante'))
);

alter table tarefix.plano_vendas_itens add column if not exists base_mes integer;
alter table tarefix.plano_vendas_itens add column if not exists facilidade smallint not null default 0;
alter table tarefix.plano_vendas_itens drop constraint if exists plano_vendas_itens_roteiro_check;
alter table tarefix.plano_vendas_itens add constraint plano_vendas_itens_roteiro_check check (
  (base_mes is null or base_mes between 0 and 9999) and facilidade between -1 and 1
);
