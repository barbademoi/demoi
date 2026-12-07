-- Central de vendas: status "teste" para compras de cupom de teste/cortesia
-- (ex.: R$ 1 na Hotmart). Aparecem na lista, mas não contam no faturamento.
alter table tarefix.vendas_externas drop constraint if exists vendas_externas_status_check;
alter table tarefix.vendas_externas add constraint vendas_externas_status_check
  check (status = any (array['pago', 'pendente', 'reembolsado', 'cancelado', 'teste']));
