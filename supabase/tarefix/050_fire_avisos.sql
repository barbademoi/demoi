-- Demôi Fire: avisos no app próprio.
-- fire_inscricoes: os aparelhos em que o admin ligou os avisos DENTRO do app
-- Demôi Fire (service worker /fire/sw.js). Os avisos de admin (cada venda,
-- reembolso, pagamento para aprovar e o fechamento das 8h) vão só para cá,
-- e não mais para o BarberMeta, o Tarefix e o Extrafix.
-- Só o servidor (service role) lê e grava: RLS ligado e nenhuma política.

create table if not exists tarefix.fire_inscricoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  endpoint text not null unique check (char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  user_agent text check (user_agent is null or char_length(user_agent) <= 300),
  falhas int not null default 0,
  ultimo_envio timestamptz,
  criado_em timestamptz not null default now()
);
alter table tarefix.fire_inscricoes enable row level security;
revoke all on tarefix.fire_inscricoes from anon, authenticated;
grant all on tarefix.fire_inscricoes to service_role;

notify pgrst, 'reload schema';
