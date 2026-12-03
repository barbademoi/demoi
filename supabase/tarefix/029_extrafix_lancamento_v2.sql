-- =====================================================================
-- TAREFIX — 029 · Lançamento do Extrafix (versão final)
-- - vendas: origem (?o= da página), forma de pagamento (pix/cartão),
--   status "reembolsada" (garantia de 30 dias) e implantação "ao-vivo"/"gravacao".
-- - extrafix_config: link do cartão e quando a gravação foi avisada.
-- =====================================================================
alter table tarefix.vendas add column if not exists origem text;
alter table tarefix.vendas add column if not exists forma_pagamento text not null default 'pix';
alter table tarefix.vendas drop constraint if exists vendas_status_check;
alter table tarefix.vendas add constraint vendas_status_check check (status in ('pendente', 'liberada', 'recusada', 'reembolsada'));
update tarefix.vendas set implantacao = case implantacao when '07/12' then 'ao-vivo' when '14/12' then 'gravacao' else implantacao end where implantacao in ('07/12', '14/12');

alter table tarefix.extrafix_config add column if not exists link_cartao text;
alter table tarefix.extrafix_config add column if not exists gravacao_avisada_em timestamptz;
grant all on tarefix.extrafix_config to service_role;
