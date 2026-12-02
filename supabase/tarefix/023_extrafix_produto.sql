-- =====================================================================
-- TAREFIX — 023 · EXTRAFIX vendido separado
-- - empresas.tarefix: a empresa usa as tarefas (false = conta só Extrafix).
-- - empresas.extrafix_ate: até quando o Extrafix vale (assinatura anual);
--   null = sem vencimento (liberado pelo admin).
-- - vendas.produto: qual produto a pessoa comprou na página de vendas.
-- =====================================================================

alter table tarefix.empresas add column if not exists tarefix boolean not null default true;
alter table tarefix.empresas add column if not exists extrafix_ate date;

alter table tarefix.vendas add column if not exists produto text not null default 'tarefix';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'vendas_produto_check') then
    alter table tarefix.vendas add constraint vendas_produto_check check (produto in ('tarefix', 'extrafix'));
  end if;
end $$;
