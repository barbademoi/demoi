-- =====================================================================
-- TAREFIX — 027 · Cada notificação enviada, por aparelho, e se chegou
-- O service worker confirma pela tag; o painel do Extrafix mostra se o
-- aviso de cada venda chegou no celular do dono e deixa reenviar.
-- Guardado por 7 dias (faxina no agendador).
-- =====================================================================
create table if not exists tarefix.push_envios (
  id uuid primary key default gen_random_uuid(),
  inscricao_id uuid not null references tarefix.push_inscricoes(id) on delete cascade,
  tag text not null,
  enviado_em timestamptz not null default now(),
  recebido_em timestamptz
);
create index if not exists push_envios_tag_idx on tarefix.push_envios (tag);
create index if not exists push_envios_inscricao_idx on tarefix.push_envios (inscricao_id, tag);
create index if not exists push_envios_enviado_idx on tarefix.push_envios (enviado_em);

-- só o servidor (service role) lê e grava
alter table tarefix.push_envios enable row level security;
revoke all on tarefix.push_envios from anon, authenticated;
grant all on tarefix.push_envios to service_role;
