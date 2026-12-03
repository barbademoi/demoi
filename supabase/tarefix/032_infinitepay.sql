-- =====================================================================
-- TAREFIX — 032 · EXTRAFIX: checkout da InfinitePay (Pix e cartão)
-- A página de compra cria um link de pagamento por pedido (order_nsu = id
-- da venda). O webhook e a volta do comprador confirmam na InfinitePay
-- (payment_check) e gravam o pagamento; o admin só aprova.
-- =====================================================================
alter table tarefix.extrafix_config add column if not exists infinitepay_tag text;

alter table tarefix.vendas
  add column if not exists checkout_url text,
  add column if not exists pago_em timestamptz,
  add column if not exists pago_centavos integer,
  add column if not exists pago_metodo text,
  add column if not exists pago_parcelas integer,
  add column if not exists transacao_nsu text,
  add column if not exists fatura_slug text,
  add column if not exists comprovante_url text;

-- último erro ao criar o link (aparece no painel; o aviso ao admin sai no máximo a cada 30 min)
alter table tarefix.extrafix_config
  add column if not exists checkout_erro text,
  add column if not exists checkout_erro_em timestamptz;
