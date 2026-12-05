-- =====================================================================
-- TAREFIX — 035 · EXTRAFIX: bônus por meta do plano de vendas
-- O dono liga (ou não) um bônus para quem bater a meta do plano no mês,
-- em níveis de % da meta (ex.: 80%, 100%, 120%) com o prêmio de cada um.
-- Vale para toda a equipe; separado do bônus das tarefas (bonus_config).
-- niveis = [{ "percentual": 100, "premio": "R$ 50" }, ...]
-- =====================================================================
alter table tarefix.empresas
  add column if not exists extrafix_bonus_ativo boolean not null default false,
  add column if not exists extrafix_bonus_niveis jsonb not null default '[]'::jsonb;
