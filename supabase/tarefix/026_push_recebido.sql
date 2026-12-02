-- =====================================================================
-- TAREFIX — 026 · Confirmação de entrega das notificações
-- O service worker do celular avisa o servidor quando mostra um aviso.
-- Com isso dá para ver qual aparelho está "mudo" e, no caso do dono, mandar
-- a venda também para o outro app quando o app Extrafix não confirma.
-- =====================================================================
alter table tarefix.push_inscricoes add column if not exists ultimo_enviado_em timestamptz;
alter table tarefix.push_inscricoes add column if not exists ultimo_recebido_em timestamptz;
