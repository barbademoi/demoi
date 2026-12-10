-- BarberMeta 2.0: primeiros passos.
--
-- O que o dono marca à mão na lista de primeiros passos (o que o sistema não
-- consegue ver sozinho): conferiu a operação, mandou os links aos barbeiros,
-- escondeu o cartão do Hoje. O resto (metas, equipe, lançamento, avisos) é
-- conferido nos próprios dados, sem ficar guardado aqui.
--
-- Escrita só pelo servidor (service role), como o resto da tabela.
alter table public.bm2_barbearias
  add column if not exists passos jsonb not null default '{}'::jsonb;
