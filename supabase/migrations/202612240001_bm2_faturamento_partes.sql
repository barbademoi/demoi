-- BarberMeta 2.0 · DE ONDE VEM O FATURAMENTO
-- Do relatório do sistema: quanto entrou de assinatura, serviço avulso,
-- serviço extra e produto, por barbeiro e no mês. A leitura guarda em
-- `bm2_partes_pendentes`; quando o dono salva o lançamento do mês, passa para
-- `bm2_faturamento_partes` (um registro por barbearia e mês).

create table if not exists public.bm2_partes_pendentes (
  barbearia_id uuid primary key references public.barbearias(id) on delete cascade,
  dados        jsonb not null default '{}'::jsonb,
  criado_em    timestamptz not null default now()
);

create table if not exists public.bm2_faturamento_partes (
  barbearia_id  uuid not null references public.barbearias(id) on delete cascade,
  ano           smallint not null,
  mes           smallint not null check (mes between 1 and 12),
  dados         jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now(),
  primary key (barbearia_id, ano, mes)
);

alter table public.bm2_partes_pendentes   enable row level security;
alter table public.bm2_faturamento_partes enable row level security;
-- sem políticas: só o servidor (service role) lê e grava
