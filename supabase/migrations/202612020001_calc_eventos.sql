-- Calculadora do Extrafix (barbermeta.com.br/extra) e popup do painel:
-- medição anônima. O público só INSERE (chave anon); ninguém lê pela API.
create table if not exists public.calc_eventos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  evento text not null check (evento ~ '^[a-z_]{2,30}$'),
  origem text not null default 'direto' check (char_length(origem) <= 40),
  barbeiros int check (barbeiros between 0 and 100),
  clientes_dia int check (clientes_dia between 0 and 200),
  preco numeric(10,2) check (preco between 0 and 100000),
  comissao int check (comissao between 0 and 100),
  dias int check (dias between 0 and 31),
  extras_dia int check (extras_dia between 0 and 20),
  resultado_ano numeric(14,2) check (resultado_ano between 0 and 100000000)
);

create index if not exists calc_eventos_criado_idx on public.calc_eventos (criado_em desc);

alter table public.calc_eventos enable row level security;

revoke all on public.calc_eventos from anon, authenticated;
grant insert on public.calc_eventos to anon, authenticated;

drop policy if exists calc_eventos_inserir on public.calc_eventos;
create policy calc_eventos_inserir on public.calc_eventos
  for insert to anon, authenticated
  with check (true);
