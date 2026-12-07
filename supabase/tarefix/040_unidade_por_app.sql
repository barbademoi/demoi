-- 040 · Unidade extra por app e anual
-- A unidade comprada tem só os apps escolhidos (Tarefix, Extrafix ou os dois)
-- e vale 1 ano. As unidades antigas (unidade_apps nulo) continuam com todos os
-- apps da principal e sem vencimento.

alter table tarefix.empresas add column if not exists unidade_apps text[];
alter table tarefix.empresas add column if not exists unidade_ate date;

alter table tarefix.empresas drop constraint if exists empresas_unidade_apps_check;
alter table tarefix.empresas add constraint empresas_unidade_apps_check
  check (unidade_apps is null or unidade_apps <@ array['tarefix', 'extrafix']::text[]);

-- o dono (role authenticated) também não muda os apps nem a validade da unidade
create or replace function tarefix.empresas_protege_colunas()
returns trigger language plpgsql set search_path = tarefix as $$
begin
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::json->>'role', '') = 'authenticated' then
    new.id := old.id;
    new.ativo := old.ativo;
    new.tarefix := old.tarefix;
    new.extrafix := old.extrafix;
    new.extrafix_ate := old.extrafix_ate;
    new.matriz_id := old.matriz_id;
    new.criado_por := old.criado_por;
    new.criado_em := old.criado_em;
    new.unidade_apps := old.unidade_apps;
    new.unidade_ate := old.unidade_ate;
  end if;
  return new;
end $$;

-- a unidade nasce com os produtos da matriz; a comprada, só com os apps escolhidos
create or replace function tarefix.unidade_nasce_como_matriz()
returns trigger language plpgsql security definer set search_path = tarefix as $$
declare
  m record;
begin
  if new.matriz_id is null then
    return new;
  end if;
  select ativo, tarefix, extrafix, extrafix_ate, matriz_id into m from tarefix.empresas where id = new.matriz_id;
  if not found then
    raise exception 'Empresa principal não encontrada.';
  end if;
  if m.matriz_id is not null then
    raise exception 'Uma unidade não pode ter unidades.';
  end if;
  new.ativo := m.ativo;
  new.extrafix_ate := m.extrafix_ate;
  if new.unidade_apps is null then
    new.tarefix := m.tarefix;
    new.extrafix := m.extrafix;
  else
    new.tarefix := coalesce(m.tarefix, true) and 'tarefix' = any(new.unidade_apps);
    new.extrafix := coalesce(m.extrafix, false) and 'extrafix' = any(new.unidade_apps);
  end if;
  return new;
end $$;

-- a matriz mudou de produto/suspensão: as unidades acompanham (a comprada, só nos apps dela)
create or replace function tarefix.unidades_seguem_matriz()
returns trigger language plpgsql security definer set search_path = tarefix as $$
begin
  if new.matriz_id is null and (
    new.ativo is distinct from old.ativo or new.tarefix is distinct from old.tarefix
    or new.extrafix is distinct from old.extrafix or new.extrafix_ate is distinct from old.extrafix_ate
  ) then
    update tarefix.empresas
      set ativo = new.ativo, tarefix = new.tarefix, extrafix = new.extrafix, extrafix_ate = new.extrafix_ate
      where matriz_id = new.id and unidade_apps is null;
    update tarefix.empresas
      set ativo = new.ativo,
          tarefix = coalesce(new.tarefix, true) and 'tarefix' = any(unidade_apps),
          extrafix = coalesce(new.extrafix, false) and 'extrafix' = any(unidade_apps),
          extrafix_ate = new.extrafix_ate
      where matriz_id = new.id and unidade_apps is not null;
  end if;
  return new;
end $$;

-- comprou mais um app para a unidade: os produtos dela são refeitos a partir da matriz
drop trigger if exists empresas_unidade_apps on tarefix.empresas;
create trigger empresas_unidade_apps before update of unidade_apps on tarefix.empresas
  for each row when (new.matriz_id is not null and new.unidade_apps is distinct from old.unidade_apps)
  execute function tarefix.unidade_nasce_como_matriz();
