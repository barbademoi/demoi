\set QUIET on
-- ===== entre duas rodadas da 015: o dono já mexeu nos lembretes =====
-- Rodar a 015 de novo não pode converter as horas outra vez nem apagar o lembrete extra.
update ag_wa_config set lembrete_horas = 5, lembrete_extra_min = 90 where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
