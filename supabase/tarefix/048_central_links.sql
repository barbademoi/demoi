-- Demôi Fire: aba Links.
-- 1) links: os links curtos (barbermeta.com.br/l/<codigo>) que levam a uma página de venda,
--    à Hotmart ou a qualquer endereço.
-- 2) links_cliques: cada clique (sem IP; só um id de visitante guardado num cookie e o tipo de aparelho).
-- 3) vendas.link e vendas_externas.link: o código do link que trouxe a venda
--    (cookie no checkout próprio; parâmetro src na Hotmart).
-- Só o servidor (service role) lê e grava: RLS ligado e nenhuma política.

create table if not exists tarefix.links (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (codigo ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  nome text not null check (char_length(nome) between 1 and 80),
  destino text not null check (char_length(destino) between 1 and 1000),
  canal text check (canal is null or char_length(canal) <= 40),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table if not exists tarefix.links_cliques (
  id bigint generated always as identity primary key,
  link_id uuid not null references tarefix.links(id) on delete cascade,
  em timestamptz not null default now(),
  visitante text check (visitante is null or char_length(visitante) <= 64),
  dispositivo text check (dispositivo is null or dispositivo in ('celular', 'computador'))
);
create index if not exists links_cliques_link_em on tarefix.links_cliques (link_id, em);
create index if not exists links_cliques_em on tarefix.links_cliques (em);

alter table tarefix.links enable row level security;
alter table tarefix.links_cliques enable row level security;
revoke all on tarefix.links, tarefix.links_cliques from anon, authenticated;
grant all on tarefix.links, tarefix.links_cliques to service_role;

alter table tarefix.vendas add column if not exists link text check (link is null or char_length(link) <= 40);
alter table tarefix.vendas_externas add column if not exists link text check (link is null or char_length(link) <= 40);

-- cliques e visitantes por link e por dia (dia de São Paulo)
create or replace function tarefix.links_por_dia(desde timestamptz, ate timestamptz)
returns table (link_id uuid, dia date, cliques bigint, visitantes bigint)
language sql stable security definer
set search_path = ''
as $$
  select c.link_id, (c.em at time zone 'America/Sao_Paulo')::date, count(*), count(distinct coalesce(c.visitante, c.id::text))
    from tarefix.links_cliques c
   where c.em >= desde and c.em < ate
   group by 1, 2
$$;

-- totais do período por link (visitante único no período todo, não somado dia a dia)
create or replace function tarefix.links_totais(desde timestamptz, ate timestamptz)
returns table (link_id uuid, cliques bigint, visitantes bigint, celular bigint)
language sql stable security definer
set search_path = ''
as $$
  select c.link_id, count(*), count(distinct coalesce(c.visitante, c.id::text)), count(*) filter (where c.dispositivo = 'celular')
    from tarefix.links_cliques c
   where c.em >= desde and c.em < ate
   group by 1
$$;

revoke all on function tarefix.links_por_dia(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function tarefix.links_totais(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function tarefix.links_por_dia(timestamptz, timestamptz) to service_role;
grant execute on function tarefix.links_totais(timestamptz, timestamptz) to service_role;

notify pgrst, 'reload schema';
