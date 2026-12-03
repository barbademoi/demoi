-- =====================================================================
-- TAREFIX — 033 · EXTRAFIX: liberação automática depois do pagamento
-- Pagou na InfinitePay (conferido): a conta é criada sozinha, o login
-- aparece na tela "Pagamento aprovado" e vai por e-mail.
-- acesso_cifrado = e-mail + senha provisória cifrados (AES-GCM, chave do
-- servidor), para a tela de volta e a mensagem do WhatsApp do admin.
-- =====================================================================
alter table tarefix.vendas
  add column if not exists acesso_cifrado text,
  add column if not exists liberada_auto boolean not null default false,
  add column if not exists email_acesso_em timestamptz,
  add column if not exists email_acesso_erro text;
