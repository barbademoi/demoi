-- =====================================================================
-- TAREFIX — 038 · Unidades (um login, várias barbearias separadas)
--
-- empresas.matriz_id: a unidade aponta para a empresa principal do dono
-- (a de donos.empresa_id). A principal tem matriz_id null. Cada unidade é
-- uma empresa como outra qualquer: equipe, tarefas, Extrafix e avisos
-- próprios. O dono da unidade é o dono da matriz.
--
-- Produtos: a unidade é grátis para quem já tem. Ela nasce com os produtos
-- da matriz (ativo, tarefix, extrafix, extrafix_ate) e acompanha a matriz
-- quando ela muda (compra, renovação, suspensão) — gatilhos abaixo.
--
-- Unidade aberta: cada aparelho guarda a sua (cookie). O servidor manda o
-- cabeçalho x-tarefix-unidade; minha_empresa() só aceita uma unidade do
-- próprio dono e, sem cabeçalho (ou inválido), volta para a principal.
-- =====================================================================

alter table tarefix.empresas add column if not exists matriz_id uuid references tarefix.empresas(id) on delete cascade;
create index if not exists empresas_matriz_idx on tarefix.empresas (matriz_id) where matriz_id is not null;

-- empresa principal do dono logado
create or replace function tarefix.empresa_principal()
returns uuid language sql stable security definer set search_path = tarefix as $$
  select empresa_id from tarefix.donos where id = auth.uid()
$$;
revoke all on function tarefix.empresa_principal() from public, anon;
grant execute on function tarefix.empresa_principal() to authenticated;

-- principal + unidades do dono logado
create or replace function tarefix.minhas_empresas()
returns setof uuid language sql stable security definer set search_path = tarefix as $$
  select d.empresa_id from tarefix.donos d where d.id = auth.uid()
  union
  select e.id from tarefix.empresas e join tarefix.donos d on d.empresa_id = e.matriz_id where d.id = auth.uid()
$$;
revoke all on function tarefix.minhas_empresas() from public, anon;
grant execute on function tarefix.minhas_empresas() to authenticated;

-- a empresa aberta: a unidade pedida no cabeçalho (se for do dono) ou a principal
create or replace function tarefix.minha_empresa()
returns uuid language sql stable security definer set search_path = tarefix as $$
  select coalesce(
    (
      select e.id
      from tarefix.empresas e
      join tarefix.donos d on d.empresa_id = e.matriz_id and d.id = auth.uid()
      where e.id::text = nullif(nullif(current_setting('request.headers', true), '')::json->>'x-tarefix-unidade', '')
    ),
    (select empresa_id from tarefix.donos where id = auth.uid())
  )
$$;

-- donos: o próprio registro aparece em qualquer unidade; edita só o próprio, sem trocar a principal
drop policy if exists donos_select on tarefix.donos;
create policy donos_select on tarefix.donos for select to authenticated
  using (id = auth.uid() or empresa_id = tarefix.minha_empresa());
drop policy if exists donos_update on tarefix.donos;
create policy donos_update on tarefix.donos for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and empresa_id = tarefix.empresa_principal());

-- storage: o envio de logo/foto pelo navegador não passa o cabeçalho; vale a pasta de qualquer unidade do dono
drop policy if exists tarefix_provas_dono_select on storage.objects;
create policy tarefix_provas_dono_select on storage.objects for select to authenticated
  using (bucket_id = 'tarefix-provas' and (storage.foldername(name))[1] in (select tarefix.minhas_empresas()::text));
drop policy if exists tarefix_midia_dono_insert on storage.objects;
create policy tarefix_midia_dono_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'tarefix-midia' and (storage.foldername(name))[1] in (select tarefix.minhas_empresas()::text));
drop policy if exists tarefix_midia_dono_update on storage.objects;
create policy tarefix_midia_dono_update on storage.objects for update to authenticated
  using (bucket_id = 'tarefix-midia' and (storage.foldername(name))[1] in (select tarefix.minhas_empresas()::text));
drop policy if exists tarefix_midia_dono_delete on storage.objects;
create policy tarefix_midia_dono_delete on storage.objects for delete to authenticated
  using (bucket_id = 'tarefix-midia' and (storage.foldername(name))[1] in (select tarefix.minhas_empresas()::text));

-- o dono (sessão "authenticated") edita os ajustes da empresa, mas nunca o que é
-- liberado pela compra ou pelo admin: produtos, validade, suspensão e matriz.
-- O servidor (service role) continua podendo tudo.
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
  end if;
  return new;
end $$;
drop trigger if exists empresas_protege_colunas on tarefix.empresas;
create trigger empresas_protege_colunas before update on tarefix.empresas
  for each row execute function tarefix.empresas_protege_colunas();

-- a unidade nasce com os produtos da matriz (e a matriz não pode ser outra unidade)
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
  new.tarefix := m.tarefix;
  new.extrafix := m.extrafix;
  new.extrafix_ate := m.extrafix_ate;
  return new;
end $$;
drop trigger if exists empresas_unidade_nasce on tarefix.empresas;
create trigger empresas_unidade_nasce before insert on tarefix.empresas
  for each row execute function tarefix.unidade_nasce_como_matriz();

-- a matriz mudou de produto/suspensão: as unidades acompanham
create or replace function tarefix.unidades_seguem_matriz()
returns trigger language plpgsql security definer set search_path = tarefix as $$
begin
  if new.matriz_id is null and (
    new.ativo is distinct from old.ativo or new.tarefix is distinct from old.tarefix
    or new.extrafix is distinct from old.extrafix or new.extrafix_ate is distinct from old.extrafix_ate
  ) then
    update tarefix.empresas
      set ativo = new.ativo, tarefix = new.tarefix, extrafix = new.extrafix, extrafix_ate = new.extrafix_ate
      where matriz_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists empresas_unidades_seguem on tarefix.empresas;
create trigger empresas_unidades_seguem after update on tarefix.empresas
  for each row execute function tarefix.unidades_seguem_matriz();
