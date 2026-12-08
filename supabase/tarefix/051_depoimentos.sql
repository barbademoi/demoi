-- Depoimento premiado (BarberMeta, Tarefix e Extrafix).
-- Qualquer conta logada escreve UM depoimento guiado, de dentro do app. O admin
-- escolhe os 10 melhores na Demôi Fire (/admin/vendas/depoimentos) e cada
-- escolhido ganha 1 ano do app que pediu (+1 ano de um que já tem, ou um novo).
-- Regras em lib/depoimentos/regras.ts. Só o servidor (service role) lê e grava:
-- RLS ligado e nenhuma política.

create table if not exists tarefix.depoimentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique,
  email text not null check (char_length(email) <= 200),
  app_origem text not null check (app_origem in ('barbermeta', 'tarefix', 'extrafix')),
  sobre text[] not null default '{}',
  nome text not null check (char_length(nome) between 2 and 80),
  barbearia text not null check (char_length(barbearia) between 2 and 80),
  cidade text not null check (char_length(cidade) between 2 and 80),
  cargo text not null check (char_length(cargo) <= 40),
  equipe int check (equipe is null or equipe between 0 and 500),
  tempo_de_uso text not null check (char_length(tempo_de_uso) <= 40),
  whatsapp text not null check (char_length(whatsapp) <= 20),
  instagram text check (instagram is null or char_length(instagram) <= 60),
  antes text not null check (char_length(antes) <= 1500),
  duvida text not null check (char_length(duvida) <= 1000),
  como_usa text not null check (char_length(como_usa) <= 1500),
  resultado text not null check (char_length(resultado) <= 1500),
  recomenda text not null check (char_length(recomenda) <= 1000),
  premio_app text not null check (premio_app in ('barbermeta', 'tarefix', 'extrafix')),
  autoriza_uso boolean not null check (autoriza_uso),
  topa_video boolean not null default false,
  forca int not null default 0 check (forca between 0 and 100),
  status text not null default 'enviado' check (status in ('enviado', 'escolhido', 'recusado')),
  premiado_em timestamptz,
  premiado_por uuid,
  obs_admin text check (obs_admin is null or char_length(obs_admin) <= 500),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists depoimentos_status_idx on tarefix.depoimentos (status, forca desc);
alter table tarefix.depoimentos enable row level security;
revoke all on tarefix.depoimentos from anon, authenticated;
grant all on tarefix.depoimentos to service_role;

notify pgrst, 'reload schema';
