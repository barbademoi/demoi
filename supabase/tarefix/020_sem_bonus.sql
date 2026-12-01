-- =====================================================================
-- TAREFIX — 020 · Colaborador sem bônus das tarefas
-- Ex.: barbeiro que só usa o plano de vendas: o bônus das tarefas do mês
-- some da tela dele e do fechamento.
-- =====================================================================

alter table tarefix.colaboradores add column if not exists sem_bonus boolean not null default false;
