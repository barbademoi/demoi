-- BarberMeta 2.0: telefones dos clientes (lista exportada do sistema de
-- gestão) e mensagens mandadas pelo WhatsApp da barbearia, uma por uma, a
-- partir da fila do dono. O BarberMeta não manda nada sozinho: só monta a
-- lista, o texto e guarda quem já recebeu, para medir quem voltou.
-- Só o servidor lê e grava (RLS ligado, sem políticas).

create table if not exists public.bm2_contatos (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  -- Só dígitos, com 55 e DDD (ex.: 5535999998888).
  telefone text not null,
  nome text not null,
  cliente_chave text not null,
  nascimento date,
  ultimo_agendamento date,
  -- Cliente pediu para não receber mais (SAIR).
  nao_enviar boolean not null default false,
  nao_enviar_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint bm2_contatos_unico unique (barbearia_id, telefone)
);

create index if not exists bm2_contatos_cliente on public.bm2_contatos (barbearia_id, cliente_chave);

alter table public.bm2_contatos enable row level security;

comment on table public.bm2_contatos is
  'Telefones dos clientes (2.0), da lista exportada do sistema. Dados só da barbearia; o dono pode apagar.';

create table if not exists public.bm2_disparos (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  -- sumidos | novos | clube | campanha
  publico text not null,
  titulo text not null,
  modelo text not null,
  criado_por uuid,
  criado_em timestamptz not null default now()
);

create index if not exists bm2_disparos_barbearia on public.bm2_disparos (barbearia_id, criado_em desc);

alter table public.bm2_disparos enable row level security;

create table if not exists public.bm2_disparo_envios (
  id uuid primary key default gen_random_uuid(),
  disparo_id uuid not null references public.bm2_disparos(id) on delete cascade,
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  cliente_chave text not null,
  nome text not null,
  telefone text,
  texto text not null,
  ordem int not null default 0,
  -- pendente | enviado | pulado | sair
  situacao text not null default 'pendente',
  enviado_em timestamptz,
  criado_em timestamptz not null default now(),
  constraint bm2_disparo_envios_unico unique (disparo_id, cliente_chave)
);

create index if not exists bm2_disparo_envios_disparo on public.bm2_disparo_envios (disparo_id, ordem);
create index if not exists bm2_disparo_envios_cliente on public.bm2_disparo_envios (barbearia_id, cliente_chave, enviado_em desc);

alter table public.bm2_disparo_envios enable row level security;

comment on table public.bm2_disparo_envios is
  'Fila de mensagens de um disparo (2.0): cada cliente, o texto e quando o dono mandou pelo WhatsApp.';
