-- =====================================================================
-- TAREFIX — 031 · EXTRAFIX: últimos 3 meses na reunião do plano
-- O dono digita, mês a mês, os atendimentos, o total dos extras e o R$ de
-- cada item (como sai no relatório do sistema); o Extrafix tira a média.
-- historico = { atendimentos: {'AAAA-MM': n}, extras: {'AAAA-MM': R$}, itens: {item_id: {'AAAA-MM': R$}} }
-- =====================================================================
alter table tarefix.plano_vendas_config add column if not exists historico jsonb;
