-- =====================================================================
-- TAREFIX — 037 · Tarefas quinzenais e mensais (com prazo)
--
-- tarefas_modelo.repeticao (jsonb, null = semanal como sempre foi):
--   {"tipo":"quinzenal","base":"2026-12-07"}        a cada 2 semanas (dias_semana)
--   {"tipo":"mensal_dia","dias":[1,15]}             todo mês nesses dias (-1 = último)
--   {"tipo":"mensal_posicao","semana":1,"dia":1}    1ª segunda do mês (-1 = última)
-- Fora do semanal, dias_semana são os "dias de trabalho": se a data cair
-- fora deles (ou numa folga), a tarefa começa no próximo dia de trabalho.
--
-- tarefas_modelo.prazo_dias: quantos dias depois do início ela continua na
-- tela até ser feita (0 = só no dia).
--
-- tarefas_dia.ocorrencia: a data da regra que gerou a linha (identifica a
-- ocorrência quando a linha anda de um dia para o outro dentro do prazo).
-- tarefas_dia.prazo_ate: último dia do prazo (só em tarefa com prazo).
-- tarefas_dia.selo: 'mes' ou 'quinzena' (o selo na tela do barbeiro).
-- =====================================================================

alter table tarefix.tarefas_modelo add column if not exists repeticao jsonb;
alter table tarefix.tarefas_modelo add column if not exists prazo_dias smallint not null default 0;
alter table tarefix.tarefas_modelo drop constraint if exists tarefas_modelo_prazo_dias;
alter table tarefix.tarefas_modelo add constraint tarefas_modelo_prazo_dias check (prazo_dias between 0 and 27);

alter table tarefix.tarefas_dia add column if not exists ocorrencia date;
alter table tarefix.tarefas_dia add column if not exists prazo_ate date;
alter table tarefix.tarefas_dia add column if not exists selo text;
alter table tarefix.tarefas_dia drop constraint if exists tarefas_dia_selo;
alter table tarefix.tarefas_dia add constraint tarefas_dia_selo check (selo is null or selo in ('mes', 'quinzena'));

create index if not exists tarefas_dia_ocorrencia_idx
  on tarefix.tarefas_dia (colaborador_id, origem_id, ocorrencia)
  where ocorrencia is not null;
