-- BarberMeta · raio-x grátis (/raio-x).
-- O arquivo do visitante é lido na memória e descartado: aqui fica só a marca
-- de uso (endereço de rede embaralhado, se deu certo e quantos barbeiros), para
-- o limite por endereço e para saber quantas pessoas usam.
create table if not exists public.bm2_raiox_uso (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  ok boolean not null default false,
  barbeiros smallint,
  criado_em timestamptz not null default now()
);

create index if not exists bm2_raiox_uso_ip on public.bm2_raiox_uso (ip_hash, criado_em desc);
create index if not exists bm2_raiox_uso_quando on public.bm2_raiox_uso (criado_em desc);

alter table public.bm2_raiox_uso enable row level security;
-- Sem políticas: só o servidor (chave de serviço) lê e grava.

comment on table public.bm2_raiox_uso is 'Uso do raio-x grátis: só o endereço embaralhado, se deu certo e o tamanho da equipe. Nenhum dado do relatório.';
