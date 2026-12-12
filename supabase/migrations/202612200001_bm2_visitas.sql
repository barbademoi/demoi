-- BarberMeta 2.0: visitas dos clientes lidas dos relatórios do sistema de
-- gestão (nome, dia, hora, barbeiro, itens). Alimenta o gerente: clientes
-- para chamar, melhores clientes, clube, clientes novos, combo e horários.
-- Só o servidor lê e grava (RLS ligado, sem políticas).

create table if not exists public.bm2_visitas (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  data date not null,
  hora text not null default '',
  cliente text not null,
  cliente_chave text not null,
  barbeiro_id uuid references public.barbeiros(id) on delete set null,
  barbeiro_nome text not null default '',
  servicos jsonb not null default '[]'::jsonb,
  produtos jsonb not null default '[]'::jsonb,
  valor numeric(12,2) not null default 0,
  assinatura boolean not null default false,
  criada_em timestamptz not null default now(),
  constraint bm2_visitas_unica unique (barbearia_id, data, hora, cliente_chave, barbeiro_nome)
);

create index if not exists bm2_visitas_barbearia_data on public.bm2_visitas (barbearia_id, data desc);
create index if not exists bm2_visitas_cliente on public.bm2_visitas (barbearia_id, cliente_chave);

alter table public.bm2_visitas enable row level security;

comment on table public.bm2_visitas is
  'Visitas de clientes lidas dos relatórios (2.0). Dados só da barbearia; o dono pode apagar em Configurações.';
