-- BarberMeta 2.0: relatório longo do sistema (30+ páginas) é lido em partes.
-- O arquivo conta como uma leitura ('ler_arquivo'); cada parte grava 'ler_parte'
-- (com teto próprio por dia), para o custo ficar registrado.
alter table public.bm2_ia_uso drop constraint if exists bm2_ia_uso_tipo_check;
alter table public.bm2_ia_uso add constraint bm2_ia_uso_tipo_check
  check (tipo in ('ler_texto', 'ler_foto', 'ler_arquivo', 'ler_parte', 'pergunta', 'diagnostico'));
