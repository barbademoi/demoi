do $$ begin if not exists(select 1 from pg_roles where rolname=$q$anon$q$) then create role anon nologin; create role authenticated nologin; create role service_role nologin; end if; end $$;
create schema if not exists extensions;
create extension if not exists pgcrypto schema extensions;
-- tabela do BarberMeta usada só pelo seed (stub local)
create table barbeiros(id uuid primary key default gen_random_uuid(), barbearia_id uuid, nome text, foto_url text, ativo boolean default true, tipo text default 'barbeiro');
insert into barbeiros(barbearia_id,nome,foto_url) select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', n, 'https://x/'||n||'.jpg'
 from unnest(array['Caique','Davi','Gustavo','Rael','Rangel','Ryan','Saulo','Zé Lucas']) n;
