-- 041 · Tarefix anual
-- O Tarefix comprado vale 1 ano (empresas.tarefix_ate). Sem data = sem vencer:
-- quem comprou antes (pagamento único) e os acessos dados pelo admin.
-- As unidades seguem a validade da principal (como o extrafix_ate).

alter table tarefix.empresas add column if not exists tarefix_ate date;

-- o dono (role authenticated) também não muda a validade do Tarefix
create or replace function tarefix.empresas_protege_colunas()
returns trigger language plpgsql set search_path = tarefix as $$
begin
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::json->>'role', '') = 'authenticated' then
    new.id := old.id;
    new.ativo := old.ativo;
    new.tarefix := old.tarefix;
    new.tarefix_ate := old.tarefix_ate;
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

-- a unidade nasce com os produtos (e as validades) da matriz; a comprada, só com os apps escolhidos
create or replace function tarefix.unidade_nasce_como_matriz()
returns trigger language plpgsql security definer set search_path = tarefix as $$
declare
  m record;
begin
  if new.matriz_id is null then
    return new;
  end if;
  select ativo, tarefix, tarefix_ate, extrafix, extrafix_ate, matriz_id into m from tarefix.empresas where id = new.matriz_id;
  if not found then
    raise exception 'Empresa principal não encontrada.';
  end if;
  if m.matriz_id is not null then
    raise exception 'Uma unidade não pode ter unidades.';
  end if;
  new.ativo := m.ativo;
  new.tarefix_ate := m.tarefix_ate;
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

-- a matriz mudou de produto, validade ou suspensão: as unidades acompanham (a comprada, só nos apps dela)
create or replace function tarefix.unidades_seguem_matriz()
returns trigger language plpgsql security definer set search_path = tarefix as $$
begin
  if new.matriz_id is null and (
    new.ativo is distinct from old.ativo or new.tarefix is distinct from old.tarefix
    or new.tarefix_ate is distinct from old.tarefix_ate
    or new.extrafix is distinct from old.extrafix or new.extrafix_ate is distinct from old.extrafix_ate
  ) then
    update tarefix.empresas
      set ativo = new.ativo, tarefix = new.tarefix, tarefix_ate = new.tarefix_ate, extrafix = new.extrafix, extrafix_ate = new.extrafix_ate
      where matriz_id = new.id and unidade_apps is null;
    update tarefix.empresas
      set ativo = new.ativo,
          tarefix = coalesce(new.tarefix, true) and 'tarefix' = any(unidade_apps),
          tarefix_ate = new.tarefix_ate,
          extrafix = coalesce(new.extrafix, false) and 'extrafix' = any(unidade_apps),
          extrafix_ate = new.extrafix_ate
      where matriz_id = new.id and unidade_apps is not null;
  end if;
  return new;
end $$;

-- quem já tinha o Tarefix (pagamento único ou liberado pelo admin): 1 ano a partir
-- do primeiro dia (a criação da conta); a conta do administrador não vence
update tarefix.empresas e
  set tarefix_ate = ((e.criado_em at time zone 'America/Sao_Paulo')::date + interval '1 year')::date
  where e.matriz_id is null and e.tarefix is not false and e.tarefix_ate is null
    and not exists (select 1 from tarefix.donos d join tarefix.admins a on a.user_id = d.id where d.empresa_id = e.id);
