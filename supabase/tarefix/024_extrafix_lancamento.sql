-- =====================================================================
-- TAREFIX — 024 · Lançamento do EXTRAFIX (compra em /extrafix/comprar)
-- - vendas: quantos barbeiros, hora da compra (a simulada, no teste do
--   admin), se foi no lançamento e qual implantação ao vivo pega.
-- - extrafix_config: uma linha só, editada pelo admin no painel de Acessos
--   (link da gravação da implantação e a chave Pix que gera o QR com valor).
-- =====================================================================

alter table tarefix.vendas add column if not exists barbeiros int;
alter table tarefix.vendas add column if not exists comprado_em timestamptz;
alter table tarefix.vendas add column if not exists lancamento boolean;
alter table tarefix.vendas add column if not exists implantacao text;
alter table tarefix.vendas add column if not exists simulado boolean not null default false;

create table if not exists tarefix.extrafix_config (
  id int primary key default 1 check (id = 1),
  video_implantacao text,
  pix_chave text,
  pix_nome text,
  pix_cidade text,
  atualizado_em timestamptz not null default now()
);
insert into tarefix.extrafix_config (id) values (1) on conflict (id) do nothing;

-- só o servidor (service role) lê e grava
alter table tarefix.extrafix_config enable row level security;
revoke all on tarefix.extrafix_config from anon, authenticated;
grant all on tarefix.extrafix_config to service_role;
