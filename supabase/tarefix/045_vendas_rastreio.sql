-- PIXEL DA META: o rastreio da visita de cada pedido do checkout próprio
-- (cookies _fbp/_fbc do Pixel, IP, navegador e a página). Gravado quando a
-- pessoa clica em "Ir para o pagamento"; lido na confirmação do pagamento
-- para mandar o Purchase pela Conversions API ligado ao anúncio certo.
-- Só o servidor (service role) lê e grava: RLS ligado e nenhuma política.

create table if not exists tarefix.vendas_rastreio (
  venda_id uuid primary key references tarefix.vendas(id) on delete cascade,
  fbp text check (fbp is null or char_length(fbp) <= 255),
  fbc text check (fbc is null or char_length(fbc) <= 255),
  ip text check (ip is null or char_length(ip) <= 64),
  ua text check (ua is null or char_length(ua) <= 500),
  url text check (url is null or char_length(url) <= 1000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table tarefix.vendas_rastreio enable row level security;

revoke all on tarefix.vendas_rastreio from anon, authenticated;
grant all on tarefix.vendas_rastreio to service_role;
