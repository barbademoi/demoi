-- BarberMeta 2.0 · TURBO DE VENDAS
-- As vendas de extras (tarefix.plano_vendas_registros) viram pontos na
-- campanha (controle_diario, lancado_por = 'vendas'). Só vale para a
-- barbearia com a ligação ativa e dos dias a partir de `desde`.

create table if not exists public.bm2_vendas_ligacao (
  barbearia_id  uuid primary key references public.barbearias(id) on delete cascade,
  empresa_id    uuid not null,
  desde         date not null default (now() at time zone 'America/Sao_Paulo')::date,
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists bm2_vendas_ligacao_empresa on public.bm2_vendas_ligacao (empresa_id) where ativo;

-- Em que serviço da campanha cada extra do catálogo pontua (pela chave do nome do serviço,
-- para valer em todo mês). null = não pontua.
create table if not exists public.bm2_vendas_mapa (
  barbearia_id  uuid not null references public.barbearias(id) on delete cascade,
  catalogo_id   uuid not null,
  servico_chave text,
  manual        boolean not null default false,
  atualizado_em timestamptz not null default now(),
  primary key (barbearia_id, catalogo_id)
);

-- Vendas de extras lidas do relatório do sistema, esperando o dono salvar o lançamento.
create table if not exists public.bm2_vendas_pendentes (
  barbearia_id uuid primary key references public.barbearias(id) on delete cascade,
  dados        jsonb not null default '{}'::jsonb,
  criado_em    timestamptz not null default now()
);

alter table public.bm2_vendas_ligacao  enable row level security;
alter table public.bm2_vendas_mapa      enable row level security;
alter table public.bm2_vendas_pendentes enable row level security;
-- sem políticas: só o servidor (service role) lê e grava

alter table public.controle_diario drop constraint if exists controle_diario_lancado_por_check;
alter table public.controle_diario add constraint controle_diario_lancado_por_check
  check (lancado_por = any (array['dono'::text, 'barbeiro'::text, 'vendas'::text]));

-- Venda gravada pelo relatório do sistema (não pelo toque do barbeiro).
alter table tarefix.plano_vendas_registros add column if not exists pelo_sistema boolean not null default false;
