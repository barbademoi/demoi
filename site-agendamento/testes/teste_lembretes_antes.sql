\set QUIET on
-- ===== antes de rodar a 015 de novo: a configuração do jeito que era antes dela =====
-- Sem as colunas novas e com o lembrete em horas: a Demôi com 3 horas e outra barbearia
-- com o lembrete desligado (0). A 015 roda logo depois; teste_whatsapp_lembretes.sql
-- confere a conversão.
alter table ag_wa_config drop column if exists lembrete_min;
alter table ag_wa_config drop column if exists lembrete_extra_min;
update ag_wa_config set lembrete_horas = 3 where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
insert into ag_wa_config(barbearia_id, lembrete_horas) values ('0e000000-0000-4000-8000-000000000015', 0)
on conflict (barbearia_id) do update set lembrete_horas = 0;
