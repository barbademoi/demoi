-- ============================================================================
-- Sistema de agendamento Demôi — tabelas NOVAS e isoladas (prefixo ag_).
-- Não altera nenhuma tabela existente do BarberMeta. Seguro para os 662.
-- Acesso público (site) só via:
--   • SELECT nas tabelas de catálogo (config, barbeiros, serviços, horários)
--   • funções SECURITY DEFINER (reconhecer, horários livres, agendar, fila)
-- Tabelas sensíveis (assinantes, agendamentos, fila) ficam SEM leitura pública.
-- ============================================================================
create extension if not exists pgcrypto;

-- ---------- CONFIG (regras, tudo editável pelo dono) ----------
create table if not exists ag_config(
  barbearia_id uuid primary key,
  fechamento time not null default '19:00',
  passo_min int not null default 15,
  clube_limite int not null default 2,
  clube_janela_dias int not null default 7,
  antecedencia_min int not null default 0,
  cancelar_antecedencia_min int not null default 0,
  remarcar_antecedencia_min int not null default 0,
  fila_ativa boolean not null default true,
  tema text not null default 'escuro',
  atualizado_em timestamptz not null default now()
);

-- ---------- BARBEIROS (cópia p/ o site; liga em barbeiros.id) ----------
create table if not exists ag_barbeiros(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  barbeiro_ref uuid,
  nome text not null,
  apelido text,
  foto_url text,
  ordem int not null default 0,
  ativo boolean not null default true
);
create index if not exists ag_barbeiros_bar on ag_barbeiros(barbearia_id, ativo);

-- ---------- SERVIÇOS ----------
create table if not exists ag_servicos(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  nome text not null,
  duracao_min int not null default 45,
  preco numeric(10,2) not null default 0,
  is_clube boolean not null default false,
  is_adicional boolean not null default false,
  categoria text,
  ativo boolean not null default true,
  ordem int not null default 0
);
create index if not exists ag_servicos_bar on ag_servicos(barbearia_id, ativo);

-- ---------- BARBEIRO x SERVIÇO (override de duração/preço por barbeiro) ----------
create table if not exists ag_barbeiro_servico(
  barbeiro_id uuid not null references ag_barbeiros(id) on delete cascade,
  servico_id  uuid not null references ag_servicos(id)  on delete cascade,
  duracao_min int,
  preco numeric(10,2),
  primary key(barbeiro_id, servico_id)
);

-- ---------- HORÁRIOS (intervalos de trabalho; almoço = vão entre blocos) ----------
create table if not exists ag_horarios(
  id uuid primary key default gen_random_uuid(),
  barbeiro_id uuid not null references ag_barbeiros(id) on delete cascade,
  dow int not null check (dow between 0 and 6),   -- 0=domingo ... 6=sábado
  inicio time not null,
  fim time not null
);
create index if not exists ag_horarios_b on ag_horarios(barbeiro_id, dow);

-- ---------- BLOQUEIOS (folga, almoço especial, reunião) ----------
create table if not exists ag_bloqueios(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  barbeiro_id uuid references ag_barbeiros(id) on delete cascade,  -- null = todos
  data date not null,
  inicio time not null,
  fim time not null,
  motivo text
);
create index if not exists ag_bloqueios_b on ag_bloqueios(barbearia_id, data);

-- ---------- ASSINANTES (reconhecimento; vem do Agenda Serviço) ----------
create table if not exists ag_assinantes(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  nome text,
  telefone text,
  telefone_chave text not null,     -- DDD + 8 últimos dígitos
  plano text,
  status text not null default 'ativo',
  excluido boolean not null default false,
  desde date,
  cancelado_em date,
  atualizado_em timestamptz not null default now(),
  unique(barbearia_id, telefone_chave)
);

-- ---------- AGENDAMENTOS ----------
create table if not exists ag_agendamentos(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  barbeiro_id uuid not null references ag_barbeiros(id),
  cliente_nome text not null,
  cliente_telefone text not null,
  cliente_chave text not null,
  data date not null,
  inicio time not null,
  fim time not null,
  duracao_min int not null,
  is_clube boolean not null default false,
  status text not null default 'confirmado',   -- confirmado|cancelado|concluido|nao_compareceu
  origem text not null default 'site',
  obs text,
  criado_em timestamptz not null default now()
);
create index if not exists ag_ag_bar_data on ag_agendamentos(barbearia_id, barbeiro_id, data, status);
create index if not exists ag_ag_chave on ag_agendamentos(barbearia_id, cliente_chave, data);
create unique index if not exists ag_ag_slot_uni on ag_agendamentos(barbeiro_id, data, inicio) where status='confirmado';

-- ---------- SERVIÇOS DE CADA AGENDAMENTO ----------
create table if not exists ag_agendamento_servicos(
  id uuid primary key default gen_random_uuid(),
  agendamento_id uuid not null references ag_agendamentos(id) on delete cascade,
  servico_id uuid,
  nome text not null,
  duracao_min int not null default 0,
  preco numeric(10,2) not null default 0,
  tipo text not null default 'principal'   -- principal|adicional
);

-- ---------- FILA DE ESPERA ----------
create table if not exists ag_fila_espera(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  barbeiro_id uuid references ag_barbeiros(id) on delete set null,
  cliente_nome text,
  cliente_telefone text,
  cliente_chave text,
  data date,
  servico_id uuid,
  servico_nome text,
  status text not null default 'aguardando',  -- aguardando|chamado|resolvido
  obs text,
  criado_em timestamptz not null default now()
);

-- ============================================================================
-- FUNÇÕES
-- ============================================================================

-- chave do telefone: DDD + 8 últimos dígitos (resolve cadastro antigo sem o 9)
create or replace function ag_chave(p text) returns text
language sql immutable set search_path = public as $$
  with d as (select regexp_replace(coalesce(p,''),'\D','','g') as x)
  select case
    when length(x) >= 12 and left(x,2)='55' then left(substr(x,3),2) || right(x,8)
    when length(x) >= 10 then left(x,2) || right(x,8)
    else x end
  from d;
$$;

-- reconhece assinante ativo pelo telefone
create or replace function ag_reconhecer(p_barbearia uuid, p_telefone text)
returns json language sql security definer set search_path = public as $$
  select coalesce(
    (select json_build_object('assinante', true, 'nome', a.nome, 'plano', a.plano)
       from ag_assinantes a
      where a.barbearia_id = p_barbearia
        and a.telefone_chave = ag_chave(p_telefone)
        and a.status = 'ativo' and a.excluido = false
      limit 1),
    json_build_object('assinante', false));
$$;

-- horários livres de um barbeiro num dia, pra uma duração (min)
create or replace function ag_horarios_livres(p_barbearia uuid, p_barbeiro uuid, p_data date, p_duracao int)
returns setof text language plpgsql security definer set search_path = public as $$
declare
  v_passo int; v_fech time; v_antec int;
  v_agora timestamp := (now() at time zone 'America/Sao_Paulo');
  r record; t time;
begin
  select passo_min, fechamento, antecedencia_min into v_passo, v_fech, v_antec
    from ag_config where barbearia_id = p_barbearia;
  v_passo := coalesce(v_passo,15); v_fech := coalesce(v_fech,'19:00'); v_antec := coalesce(v_antec,0);

  for r in select inicio, fim from ag_horarios
            where barbeiro_id = p_barbeiro and dow = extract(dow from p_data)::int
            order by inicio loop
    t := r.inicio;
    while (t + make_interval(mins => p_duracao)) <= least(r.fim, v_fech) loop
      if not (p_data = current_date and (p_data + t) < v_agora + make_interval(mins => v_antec)) then
        if not exists(select 1 from ag_agendamentos a
                       where a.barbeiro_id = p_barbeiro and a.data = p_data and a.status='confirmado'
                         and a.inicio < (t + make_interval(mins=>p_duracao)) and a.fim > t) then
          if not exists(select 1 from ag_bloqueios b
                         where b.data = p_data and (b.barbeiro_id = p_barbeiro or b.barbeiro_id is null)
                           and b.inicio < (t + make_interval(mins=>p_duracao)) and b.fim > t) then
            return next to_char(t,'HH24:MI');
          end if;
        end if;
      end if;
      t := t + make_interval(mins => v_passo);
    end loop;
  end loop;
end; $$;

-- cria o agendamento com todas as travas (releitura da agenda, clube, limite)
create or replace function ag_agendar(
  p_barbearia uuid, p_barbeiro uuid, p_data date, p_inicio time,
  p_cliente_nome text, p_cliente_telefone text,
  p_servico_id uuid, p_adicional_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_chave text := ag_chave(p_cliente_telefone);
  v_sprinc ag_servicos; v_sadic ag_servicos;
  v_dur int := 0; v_fim time; v_isclube boolean := false;
  v_limite int; v_janela int; v_cnt int; v_fech time; v_ag uuid;
begin
  if p_cliente_nome is null or length(btrim(p_cliente_nome)) < 2 then
    return json_build_object('ok', false, 'motivo', 'nome'); end if;

  select * into v_sprinc from ag_servicos where id = p_servico_id and barbearia_id = p_barbearia and ativo;
  if not found then return json_build_object('ok', false, 'motivo', 'servico'); end if;
  v_isclube := v_sprinc.is_clube;
  v_dur := coalesce((select duracao_min from ag_barbeiro_servico where barbeiro_id=p_barbeiro and servico_id=v_sprinc.id), v_sprinc.duracao_min);

  if p_adicional_id is not null then
    select * into v_sadic from ag_servicos where id = p_adicional_id and barbearia_id = p_barbearia and ativo;
    if found then
      v_dur := v_dur + coalesce((select duracao_min from ag_barbeiro_servico where barbeiro_id=p_barbeiro and servico_id=v_sadic.id), v_sadic.duracao_min);
    end if;
  end if;
  v_fim := p_inicio + make_interval(mins => v_dur);

  -- serviço de clube exige assinante ativo + respeita o limite na janela
  if v_isclube then
    if not exists(select 1 from ag_assinantes where barbearia_id=p_barbearia and telefone_chave=v_chave and status='ativo' and excluido=false) then
      return json_build_object('ok', false, 'motivo', 'sem_plano'); end if;
    select clube_limite, clube_janela_dias into v_limite, v_janela from ag_config where barbearia_id=p_barbearia;
    select count(*) into v_cnt from ag_agendamentos
      where barbearia_id=p_barbearia and cliente_chave=v_chave and is_clube and status='confirmado'
        and data >= current_date and data < current_date + coalesce(v_janela,7);
    if v_cnt >= coalesce(v_limite,2) then
      return json_build_object('ok', false, 'motivo', 'limite_clube', 'limite', coalesce(v_limite,2)); end if;
  end if;

  -- cabe no expediente e dentro de um bloco de trabalho?
  select fechamento into v_fech from ag_config where barbearia_id=p_barbearia;
  if v_fim > coalesce(v_fech,'19:00') then return json_build_object('ok', false, 'motivo', 'fora_expediente'); end if;
  if not exists(select 1 from ag_horarios where barbeiro_id=p_barbeiro and dow=extract(dow from p_data)::int and inicio<=p_inicio and fim>=v_fim) then
    return json_build_object('ok', false, 'motivo', 'fora_horario'); end if;

  -- serializa reservas do mesmo barbeiro/dia pra evitar corrida
  perform pg_advisory_xact_lock(hashtext(p_barbeiro::text || p_data::text));

  if exists(select 1 from ag_agendamentos a where a.barbeiro_id=p_barbeiro and a.data=p_data and a.status='confirmado' and a.inicio < v_fim and a.fim > p_inicio) then
    return json_build_object('ok', false, 'motivo', 'ocupado'); end if;
  if exists(select 1 from ag_bloqueios b where b.data=p_data and (b.barbeiro_id=p_barbeiro or b.barbeiro_id is null) and b.inicio < v_fim and b.fim > p_inicio) then
    return json_build_object('ok', false, 'motivo', 'bloqueado'); end if;

  insert into ag_agendamentos(barbearia_id,barbeiro_id,cliente_nome,cliente_telefone,cliente_chave,data,inicio,fim,duracao_min,is_clube,origem)
  values(p_barbearia,p_barbeiro,btrim(p_cliente_nome),p_cliente_telefone,v_chave,p_data,p_inicio,v_fim,v_dur,v_isclube,'site')
  returning id into v_ag;

  insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo)
  values(v_ag, v_sprinc.id, v_sprinc.nome,
         coalesce((select duracao_min from ag_barbeiro_servico where barbeiro_id=p_barbeiro and servico_id=v_sprinc.id), v_sprinc.duracao_min),
         case when v_isclube then 0 else v_sprinc.preco end, 'principal');
  if v_sadic.id is not null then
    insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo)
    values(v_ag, v_sadic.id, v_sadic.nome,
           coalesce((select duracao_min from ag_barbeiro_servico where barbeiro_id=p_barbeiro and servico_id=v_sadic.id), v_sadic.duracao_min),
           v_sadic.preco, 'adicional');
  end if;

  return json_build_object('ok', true, 'id', v_ag,
    'inicio', to_char(p_inicio,'HH24:MI'), 'fim', to_char(v_fim,'HH24:MI'), 'duracao', v_dur);
end; $$;

-- entra na fila de espera
create or replace function ag_entrar_fila(p_barbearia uuid, p_barbeiro uuid, p_data date, p_cliente_nome text, p_cliente_telefone text, p_servico_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_nome text;
begin
  select nome into v_nome from ag_servicos where id = p_servico_id;
  insert into ag_fila_espera(barbearia_id,barbeiro_id,data,cliente_nome,cliente_telefone,cliente_chave,servico_id,servico_nome)
  values(p_barbearia,p_barbeiro,p_data,btrim(p_cliente_nome),p_cliente_telefone,ag_chave(p_cliente_telefone),p_servico_id,v_nome)
  returning id into v_id;
  return json_build_object('ok', true, 'id', v_id);
end; $$;

-- ============================================================================
-- SEGURANÇA (RLS + grants)
-- ============================================================================
alter table ag_config               enable row level security;
alter table ag_barbeiros            enable row level security;
alter table ag_servicos             enable row level security;
alter table ag_barbeiro_servico     enable row level security;
alter table ag_horarios             enable row level security;
alter table ag_bloqueios            enable row level security;
alter table ag_assinantes           enable row level security;
alter table ag_agendamentos         enable row level security;
alter table ag_agendamento_servicos enable row level security;
alter table ag_fila_espera          enable row level security;

-- zera privilégios do público e libera só o necessário
revoke all on ag_config, ag_barbeiros, ag_servicos, ag_barbeiro_servico, ag_horarios,
               ag_bloqueios, ag_assinantes, ag_agendamentos, ag_agendamento_servicos, ag_fila_espera
  from anon, authenticated;

-- catálogo: leitura pública (não tem dado pessoal)
grant select on ag_config, ag_barbeiros, ag_servicos, ag_barbeiro_servico, ag_horarios, ag_bloqueios to anon, authenticated;
create policy ag_cfg_sel  on ag_config           for select to anon, authenticated using (true);
create policy ag_barb_sel on ag_barbeiros        for select to anon, authenticated using (ativo);
create policy ag_serv_sel on ag_servicos         for select to anon, authenticated using (ativo);
create policy ag_bs_sel   on ag_barbeiro_servico for select to anon, authenticated using (true);
create policy ag_hor_sel  on ag_horarios         for select to anon, authenticated using (true);
create policy ag_bloq_sel on ag_bloqueios        for select to anon, authenticated using (true);
-- assinantes/agendamentos/fila: SEM policy de leitura pública (RLS on + sem policy = negado).
-- O site só chega nelas pelas funções SECURITY DEFINER abaixo.

grant execute on function ag_reconhecer(uuid,text)                              to anon, authenticated;
grant execute on function ag_horarios_livres(uuid,uuid,date,int)                to anon, authenticated;
grant execute on function ag_agendar(uuid,uuid,date,time,text,text,uuid,uuid)   to anon, authenticated;
grant execute on function ag_entrar_fila(uuid,uuid,date,text,text,uuid)         to anon, authenticated;
