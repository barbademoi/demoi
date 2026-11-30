-- =====================================================================
-- TAREFIX — 018 · Plano de vendas do colaborador
-- O dono cadastra o que cada colaborador deve oferecer:
--  - tipo 'dia': serviço do dia (nos dias da semana escolhidos); vendeu →
--    check do dia.
--  - tipo 'mes': cota do mês (ex.: 3 hidratações); aparece todo dia com o
--    contador e some quando bate a cota.
-- Lembrete de hora em hora (janela e dias configuráveis) com o próximo
-- serviço a oferecer.
-- =====================================================================

create table if not exists tarefix.plano_vendas_itens (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references tarefix.empresas(id) on delete cascade,
  colaborador_id uuid not null references tarefix.colaboradores(id) on delete cascade,
  titulo         text not null,
  dica           text,
  tipo           text not null check (tipo in ('dia', 'mes')),
  dias_semana    smallint[] not null default '{}',   -- 'dia': 0=dom..6=sáb (vazio = todos)
  meta_mes       integer check (meta_mes is null or meta_mes between 1 and 999),
  ativo          boolean not null default true,
  ordem          integer not null default 0,
  criado_em      timestamptz not null default now()
);
create index if not exists plano_vendas_itens_colab_idx on tarefix.plano_vendas_itens(colaborador_id);

create table if not exists tarefix.plano_vendas_registros (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references tarefix.empresas(id) on delete cascade,
  colaborador_id uuid not null references tarefix.colaboradores(id) on delete cascade,
  item_id        uuid not null references tarefix.plano_vendas_itens(id) on delete cascade,
  data           date not null,
  criado_em      timestamptz not null default now()
);
create index if not exists plano_vendas_registros_idx on tarefix.plano_vendas_registros(colaborador_id, data);

create table if not exists tarefix.plano_vendas_config (
  colaborador_id uuid primary key references tarefix.colaboradores(id) on delete cascade,
  empresa_id     uuid not null references tarefix.empresas(id) on delete cascade,
  lembrete_ativo boolean not null default true,
  hora_inicio    time not null default '09:00',
  hora_fim       time not null default '19:00',
  dias_semana    smallint[] not null default '{1,2,3,4,5,6}'
);

do $$
declare t text;
begin
  foreach t in array array['plano_vendas_itens', 'plano_vendas_registros', 'plano_vendas_config'] loop
    execute format('alter table tarefix.%1$s enable row level security', t);
    execute format('drop policy if exists %1$s_dono on tarefix.%1$s', t);
    execute format('create policy %1$s_dono on tarefix.%1$s for all to authenticated
       using (empresa_id = tarefix.minha_empresa()) with check (empresa_id = tarefix.minha_empresa())', t);
    execute format('grant select, insert, update, delete on tarefix.%1$s to authenticated', t);
    execute format('grant all on tarefix.%1$s to service_role', t);
    execute format('revoke all on tarefix.%1$s from anon', t);
  end loop;
end $$;
