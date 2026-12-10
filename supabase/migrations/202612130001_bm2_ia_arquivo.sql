-- BarberMeta 2.0: leitura do arquivo exportado do sistema (Excel, CSV ou PDF)
-- entra no registro de uso da IA como 'ler_arquivo' (conta no limite de leituras).
alter table public.bm2_ia_uso drop constraint if exists bm2_ia_uso_tipo_check;
alter table public.bm2_ia_uso add constraint bm2_ia_uso_tipo_check
  check (tipo in ('ler_texto', 'ler_foto', 'ler_arquivo', 'pergunta', 'diagnostico'));
