-- BarberMeta 2.0 · Clientes: subir relatórios só para o histórico de
-- clientes (sem lançar o mês) conta à parte, com limite próprio por dia.
alter table public.bm2_ia_uso drop constraint if exists bm2_ia_uso_tipo_check;
alter table public.bm2_ia_uso add constraint bm2_ia_uso_tipo_check
  check (tipo = any (array['ler_texto','ler_foto','ler_arquivo','ler_parte','pergunta','diagnostico','ler_clientes']));
