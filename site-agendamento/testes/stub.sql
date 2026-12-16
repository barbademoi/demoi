do $$ begin if not exists(select 1 from pg_roles where rolname=$q$anon$q$) then create role anon nologin; create role authenticated nologin; create role service_role nologin; end if; end $$;
create schema if not exists extensions;
create extension if not exists pgcrypto schema extensions;
-- tabela do BarberMeta usada só pelo seed (stub local)
create table barbeiros(id uuid primary key default gen_random_uuid(), barbearia_id uuid, nome text, foto_url text, ativo boolean default true, tipo text default 'barbeiro');
insert into barbeiros(barbearia_id,nome,foto_url) select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', n, 'https://x/'||n||'.jpg'
 from unnest(array['Caique','Davi','Gustavo','Rael','Rangel','Ryan','Saulo','Zé Lucas']) n;
-- pg_net de mentira (só no banco local de teste): guarda os pedidos numa tabela
create schema if not exists net;
create table if not exists net._http_response(id bigint primary key, status_code int, content_type text, headers jsonb,
  content text, timed_out boolean, error_msg text, created timestamptz not null default now());
create table if not exists net.pedidos(id bigserial primary key, metodo text, url text, body jsonb, headers jsonb,
  em timestamptz not null default now());
create or replace function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb,
  headers jsonb default '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds int default 5000)
returns bigint language sql as $$ insert into net.pedidos(metodo, url, body, headers) values ('POST', url, body, headers) returning id $$;
create or replace function net.http_get(url text, params jsonb default '{}'::jsonb, headers jsonb default '{}'::jsonb,
  timeout_milliseconds int default 5000)
returns bigint language sql as $$ insert into net.pedidos(metodo, url, headers) values ('GET', url, headers) returning id $$;
create or replace function net.http_delete(url text, params jsonb default '{}'::jsonb, headers jsonb default '{}'::jsonb,
  timeout_milliseconds int default 5000, body jsonb default null)
returns bigint language sql as $$ insert into net.pedidos(metodo, url, body, headers) values ('DELETE', url, body, headers) returning id $$;
