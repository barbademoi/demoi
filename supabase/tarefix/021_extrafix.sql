-- =====================================================================
-- TAREFIX — 021 · EXTRAFIX (plano de vendas) só para quem o admin liberar
-- O módulo de plano de vendas virou o EXTRAFIX. Fica bloqueado (com cadeado
-- e aviso "em breve") para quem não tem a liberação. O admin libera por
-- empresa na tela Acessos. As empresas do próprio admin já vêm liberadas.
-- =====================================================================

alter table tarefix.empresas add column if not exists extrafix boolean not null default false;

update tarefix.empresas e
   set extrafix = true
  from tarefix.donos d
  join tarefix.admins a on a.user_id = d.id
 where d.empresa_id = e.id;
