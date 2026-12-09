-- ════════════════════════════════════════════════════════════════════════════
-- BARBERMETA 2.0 · FASE 3
--
-- Tabelas novas do 2.0. Todas com RLS ligado e SEM política: só o servidor lê
-- e escreve (o dono passa pela checagem do /v2 e o barbeiro pelo link dele).
-- Os números de meta continuam nas tabelas do 1.0; nada aqui calcula comissão.
--
--   bm2_sonhos            meta dos sonhos do barbeiro (o que quer comprar)
--   bm2_temporadas        desafios de 2 a 4 semanas com prêmio
--   bm2_diagnosticos      diagnóstico da semana (IA ou regras), um por semana
--   bm2_clube             assinantes do clube da barbearia (saúde do clube)
--   bm2_vinculos_apps     barbeiro do BarberMeta ↔ colaborador do Tarefix/Extrafix
--   bm2_elogios           elogio de um colega para outro
--   bm2_termometro        "como foi sua semana" (o dono só vê a média)
--   bm2_loja_premios      prêmios que a equipe troca por pontos
--   bm2_resgates          pedidos de troca dos barbeiros
--   bm2_indicacoes        link "indique e ganhe" de cada barbearia
--   bm2_indicacoes_premios prêmios já dados por indicação (não dar duas vezes)
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists public.bm2_sonhos (
  barbeiro_id      uuid primary key references public.barbeiros(id) on delete cascade,
  barbearia_id     uuid not null references public.barbearias(id) on delete cascade,
  titulo           text not null check (char_length(titulo) between 2 and 60),
  valor_alvo       numeric(12,2) not null check (valor_alvo > 0),
  guardar_por_mes  numeric(12,2) not null default 0 check (guardar_por_mes >= 0),
  guardado         numeric(12,2) not null default 0 check (guardado >= 0),
  mostrar_dono     boolean not null default true,
  apoio_dono       text check (apoio_dono is null or char_length(apoio_dono) <= 200),
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now()
);
create index if not exists bm2_sonhos_barbearia on public.bm2_sonhos (barbearia_id);

create table if not exists public.bm2_temporadas (
  id            uuid primary key default gen_random_uuid(),
  barbearia_id  uuid not null references public.barbearias(id) on delete cascade,
  nome          text not null check (char_length(nome) between 2 and 50),
  inicio        date not null,
  fim           date not null,
  metrica       text not null default 'valor' check (metrica in ('valor', 'evolucao')),
  premio        text check (premio is null or char_length(premio) <= 80),
  criada_em     timestamptz not null default now(),
  check (fim >= inicio)
);
create index if not exists bm2_temporadas_barbearia on public.bm2_temporadas (barbearia_id, fim desc);

create table if not exists public.bm2_diagnosticos (
  id            uuid primary key default gen_random_uuid(),
  barbearia_id  uuid not null references public.barbearias(id) on delete cascade,
  semana        date not null,
  fatos         jsonb not null default '[]'::jsonb,
  acao          text not null default '',
  fonte         text not null default 'regras' check (fonte in ('ia', 'regras')),
  criado_em     timestamptz not null default now(),
  unique (barbearia_id, semana)
);

create table if not exists public.bm2_clube (
  id             uuid primary key default gen_random_uuid(),
  barbearia_id   uuid not null references public.barbearias(id) on delete cascade,
  nome           text not null check (char_length(nome) between 2 and 60),
  telefone       text check (telefone is null or char_length(telefone) <= 20),
  plano          text check (plano is null or char_length(plano) <= 40),
  valor          numeric(10,2) not null default 0 check (valor >= 0),
  barbeiro_id    uuid references public.barbeiros(id) on delete set null,
  desde          date not null default current_date,
  ultima_visita  date,
  status         text not null default 'ativo' check (status in ('ativo', 'cancelado')),
  cancelado_em   date,
  criado_em      timestamptz not null default now()
);
create index if not exists bm2_clube_barbearia on public.bm2_clube (barbearia_id, status);

create table if not exists public.bm2_vinculos_apps (
  barbeiro_id     uuid primary key references public.barbeiros(id) on delete cascade,
  barbearia_id    uuid not null references public.barbearias(id) on delete cascade,
  -- colaborador do Tarefix/Extrafix (schema tarefix). null = "não é ninguém de lá".
  colaborador_id  uuid,
  atualizado_em   timestamptz not null default now()
);
create index if not exists bm2_vinculos_barbearia on public.bm2_vinculos_apps (barbearia_id);

create table if not exists public.bm2_elogios (
  id               uuid primary key default gen_random_uuid(),
  barbearia_id     uuid not null references public.barbearias(id) on delete cascade,
  de_barbeiro_id   uuid not null references public.barbeiros(id) on delete cascade,
  para_barbeiro_id uuid not null references public.barbeiros(id) on delete cascade,
  motivo           text not null check (char_length(motivo) between 2 and 40),
  texto            text check (texto is null or char_length(texto) <= 140),
  criado_em        timestamptz not null default now(),
  check (de_barbeiro_id <> para_barbeiro_id)
);
create index if not exists bm2_elogios_barbearia on public.bm2_elogios (barbearia_id, criado_em desc);
create index if not exists bm2_elogios_de on public.bm2_elogios (de_barbeiro_id, criado_em desc);

create table if not exists public.bm2_termometro (
  barbeiro_id   uuid not null references public.barbeiros(id) on delete cascade,
  barbearia_id  uuid not null references public.barbearias(id) on delete cascade,
  semana        date not null,
  nota          smallint not null check (nota between 1 and 5),
  criado_em     timestamptz not null default now(),
  primary key (barbeiro_id, semana)
);
create index if not exists bm2_termometro_barbearia on public.bm2_termometro (barbearia_id, semana);

create table if not exists public.bm2_loja_premios (
  id            uuid primary key default gen_random_uuid(),
  barbearia_id  uuid not null references public.barbearias(id) on delete cascade,
  nome          text not null check (char_length(nome) between 2 and 50),
  pontos        integer not null check (pontos between 1 and 1000000),
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now()
);
create index if not exists bm2_loja_barbearia on public.bm2_loja_premios (barbearia_id, ativo);

create table if not exists public.bm2_resgates (
  id            uuid primary key default gen_random_uuid(),
  barbearia_id  uuid not null references public.barbearias(id) on delete cascade,
  barbeiro_id   uuid not null references public.barbeiros(id) on delete cascade,
  premio_id     uuid references public.bm2_loja_premios(id) on delete set null,
  nome_premio   text not null,
  pontos        integer not null check (pontos > 0),
  mes           smallint not null check (mes between 1 and 12),
  ano           smallint not null,
  status        text not null default 'pedido' check (status in ('pedido', 'entregue', 'recusado')),
  criado_em     timestamptz not null default now(),
  resolvido_em  timestamptz
);
create index if not exists bm2_resgates_barbearia on public.bm2_resgates (barbearia_id, status, criado_em desc);
create index if not exists bm2_resgates_barbeiro on public.bm2_resgates (barbeiro_id, ano, mes);

create table if not exists public.bm2_indicacoes (
  barbearia_id  uuid primary key references public.barbearias(id) on delete cascade,
  codigo        text not null unique check (codigo ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  criado_em     timestamptz not null default now()
);

create table if not exists public.bm2_indicacoes_premios (
  venda_id       text primary key,
  barbearia_id   uuid not null references public.barbearias(id) on delete cascade,
  concedido_em   timestamptz not null default now(),
  concedido_por  uuid
);

alter table public.bm2_sonhos             enable row level security;
alter table public.bm2_temporadas         enable row level security;
alter table public.bm2_diagnosticos       enable row level security;
alter table public.bm2_clube              enable row level security;
alter table public.bm2_vinculos_apps      enable row level security;
alter table public.bm2_elogios            enable row level security;
alter table public.bm2_termometro         enable row level security;
alter table public.bm2_loja_premios       enable row level security;
alter table public.bm2_resgates           enable row level security;
alter table public.bm2_indicacoes         enable row level security;
alter table public.bm2_indicacoes_premios enable row level security;

comment on table public.bm2_termometro is
  'BarberMeta 2.0: "como foi sua semana" de cada barbeiro. O dono só vê a média, e só com 3 respostas ou mais.';
comment on table public.bm2_clube is
  'BarberMeta 2.0: assinantes do clube da barbearia, cadastrados pelo dono, para ver quem está para cancelar.';

-- O diagnóstico da semana também usa a IA: entra no registro de uso.
alter table public.bm2_ia_uso drop constraint if exists bm2_ia_uso_tipo_check;
alter table public.bm2_ia_uso add constraint bm2_ia_uso_tipo_check
  check (tipo in ('ler_texto', 'ler_foto', 'pergunta', 'diagnostico'));
