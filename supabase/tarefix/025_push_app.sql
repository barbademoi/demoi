-- =====================================================================
-- TAREFIX — 025 · De qual app veio a inscrição de notificação do dono
-- No iPhone cada app da tela inicial tem a própria inscrição: o dono pode
-- ter o "Tarefix" (tarefas) e o "Extrafix" (vendas). Avisos de venda vão
-- para o Extrafix; os de tarefa, para o Tarefix (sem o outro, vão para o
-- que existir). null = Tarefix.
-- =====================================================================
alter table tarefix.push_inscricoes add column if not exists app text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'push_inscricoes_app_check') then
    alter table tarefix.push_inscricoes add constraint push_inscricoes_app_check check (app is null or app in ('tarefix', 'extrafix'));
  end if;
end $$;
