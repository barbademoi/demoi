-- BarberMeta 2.0: metal do visual premium.
--
-- O dono escolhe a cor do metal (Ajustes > Barbearia ou Mais > Aparência).
-- Vale para as telas dele, para as telas dos barbeiros e para o Modo TV.
-- Escrita só pelo servidor (service role), como o resto da tabela.
alter table public.bm2_barbearias
  add column if not exists metal text not null default 'ouro';

alter table public.bm2_barbearias
  drop constraint if exists bm2_barbearias_metal_check;
alter table public.bm2_barbearias
  add constraint bm2_barbearias_metal_check
  check (metal in ('ouro', 'platina', 'rubi', 'cobre', 'rose', 'esmeralda', 'safira', 'violeta'));
