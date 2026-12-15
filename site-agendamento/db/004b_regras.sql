-- ============================================================================
-- 004b — REGRAS: utilitários, funções públicas do site (corrigidas) e login
--  • "hoje" e "agora" sempre no horário de Brasília (o banco roda em UTC)
--  • não aceita horário que já passou nem além do horizonte configurado
--  • assinante só marca serviços do plano dele; nome vem do cadastro do clube
--  • respeita "barbeiro não faz este serviço" e barbeiro escondido do site
--  • agendamento concluído continua ocupando o horário
--  • fila de espera com limite por telefone/dia
--  • senha do painel: trava após muitas tentativas erradas; mínimo 8 caracteres
-- ============================================================================

create or replace function ag_agora() returns timestamp
language sql stable set search_path = public as $$ select (now() at time zone 'America/Sao_Paulo') $$;
create or replace function ag_hoje() returns date
language sql stable set search_path = public as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create or replace function ag_t2m(t time) returns int
language sql immutable set search_path = public as $$ select (extract(hour from t)*60 + extract(minute from t))::int $$;
create or replace function ag_m2t(m int) returns time
language sql immutable set search_path = public as $$
  select make_time(least(greatest(m,0),1439)/60, least(greatest(m,0),1439)%60, 0) $$;

create or replace function ag_dur(p_barbeiro uuid, p_servico uuid) returns int
language sql stable set search_path = public as $$
  select coalesce((select bs.duracao_min from ag_barbeiro_servico bs where bs.barbeiro_id = p_barbeiro and bs.servico_id = p_servico),
                  (select s.duracao_min from ag_servicos s where s.id = p_servico), 0) $$;
create or replace function ag_preco(p_barbeiro uuid, p_servico uuid) returns numeric
language sql stable set search_path = public as $$
  select coalesce((select bs.preco from ag_barbeiro_servico bs where bs.barbeiro_id = p_barbeiro and bs.servico_id = p_servico),
                  (select s.preco from ag_servicos s where s.id = p_servico), 0) $$;
create or replace function ag_faz(p_barbeiro uuid, p_servico uuid) returns boolean
language sql stable set search_path = public as $$
  select coalesce((select bs.faz from ag_barbeiro_servico bs where bs.barbeiro_id = p_barbeiro and bs.servico_id = p_servico), true) $$;

-- choque com agendamento (confirmado ou concluído) ou bloqueio
create or replace function ag_conflito(p_barbearia uuid, p_barbeiro uuid, p_data date, p_ini time, p_fim time, p_ignorar uuid)
returns text language sql stable set search_path = public as $$
  select case
    when exists(select 1 from ag_agendamentos a
                 where a.barbeiro_id = p_barbeiro and a.data = p_data and a.status in ('confirmado','concluido')
                   and a.inicio < p_fim and a.fim > p_ini and a.id is distinct from p_ignorar) then 'ocupado'
    when exists(select 1 from ag_bloqueios x
                 where x.barbearia_id = p_barbearia and x.data = p_data
                   and (x.barbeiro_id = p_barbeiro or x.barbeiro_id is null)
                   and x.inicio < p_fim and x.fim > p_ini) then 'bloqueado'
  end $$;

-- serviços do clube liberados pelo plano do assinante (null/vazio = todos)
create or replace function ag_plano_servicos(p_barbearia uuid, p_chave text) returns uuid[]
language sql stable set search_path = public as $$
  select p.servicos
    from ag_assinantes a
    join ag_planos p on p.barbearia_id = a.barbearia_id and p.ativo
                    and (p.id = a.plano_id or (a.plano_id is null and lower(btrim(p.nome)) = lower(btrim(a.plano))))
   where a.barbearia_id = p_barbearia and a.telefone_chave = p_chave and a.status = 'ativo' and not a.excluido
   limit 1 $$;

-- acha o plano pelo texto (importação): nome exato, senão cabelo / barba / cabelo+barba
create or replace function ag_plano_match(p_barbearia uuid, p_txt text) returns uuid
language sql stable set search_path = public as $$
  with t as (select lower(btrim(coalesce(p_txt,''))) as x)
  select coalesce(
    (select p.id from ag_planos p, t where p.barbearia_id = p_barbearia and lower(btrim(p.nome)) = t.x order by p.ordem limit 1),
    (select p.id from ag_planos p, t
      where p.barbearia_id = p_barbearia and t.x <> '' and p.ativo
        and case when t.x like '%cabelo%' and t.x like '%barba%' then lower(p.nome) like '%cabelo%' and lower(p.nome) like '%barba%'
                 when t.x like '%barba%'  then lower(p.nome) like '%barba%'  and lower(p.nome) not like '%cabelo%'
                 when t.x like '%cabelo%' then lower(p.nome) like '%cabelo%' and lower(p.nome) not like '%barba%'
                 else false end
      order by p.ordem limit 1)) $$;

-- mantém a base de clientes (não sobrescreve um nome já cadastrado)
create or replace function ag_cliente_upsert(p_barbearia uuid, p_nome text, p_tel text) returns void
language sql set search_path = public as $$
  insert into ag_clientes(barbearia_id, nome, telefone, chave)
  select p_barbearia, nullif(btrim(coalesce(p_nome,'')),''), p_tel, ag_chave(p_tel)
   where length(ag_chave(p_tel)) >= 10
  on conflict (barbearia_id, chave) do update
     set nome = coalesce(ag_clientes.nome, excluded.nome),
         telefone = coalesce(excluded.telefone, ag_clientes.telefone),
         atualizado_em = now() $$;

-- ---------------------------------------------------------------- SITE
-- reconhece assinante: devolve só o primeiro nome (privacidade) e os serviços do plano
create or replace function ag_reconhecer(p_barbearia uuid, p_telefone text)
returns json language sql security definer set search_path = public as $$
  select coalesce(
    (select json_build_object('assinante', true,
            'nome', split_part(btrim(coalesce(a.nome,'')), ' ', 1),
            'plano', coalesce(p.nome, a.plano),
            'servicos', case when p.id is not null and cardinality(p.servicos) > 0 then to_json(p.servicos) end)
       from ag_assinantes a
       left join ag_planos p on p.barbearia_id = a.barbearia_id and p.ativo
            and (p.id = a.plano_id or (a.plano_id is null and lower(btrim(p.nome)) = lower(btrim(a.plano))))
      where a.barbearia_id = p_barbearia and a.telefone_chave = ag_chave(p_telefone)
        and a.status = 'ativo' and a.excluido = false
      limit 1),
    json_build_object('assinante', false));
$$;

create or replace function ag_horarios_livres(p_barbearia uuid, p_barbeiro uuid, p_data date, p_duracao int)
returns setof text language plpgsql security definer set search_path = public as $$
declare
  c ag_config; v_agora timestamp := ag_agora(); v_lim timestamp; r record;
  m int; v_fimb int; v_dur int := greatest(coalesce(p_duracao,0), 5); v_passo int;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or p_data is null then return; end if;
  if p_data < v_agora::date or p_data > v_agora::date + c.dias_a_frente then return; end if;
  if not exists(select 1 from ag_barbeiros where id = p_barbeiro and barbearia_id = p_barbearia and ativo) then return; end if;
  v_passo := greatest(coalesce(c.passo_min,15), 5);
  v_lim := v_agora + make_interval(mins => coalesce(c.antecedencia_min,0));
  for r in select inicio, fim from ag_horarios
            where barbeiro_id = p_barbeiro and dow = extract(dow from p_data)::int order by inicio loop
    m := ag_t2m(r.inicio);
    v_fimb := least(ag_t2m(r.fim), ag_t2m(c.fechamento));
    while m + v_dur <= v_fimb loop
      if (p_data + ag_m2t(m)) >= v_lim
         and ag_conflito(p_barbearia, p_barbeiro, p_data, ag_m2t(m), ag_m2t(m + v_dur), null) is null then
        return next to_char(ag_m2t(m), 'HH24:MI');
      end if;
      m := m + v_passo;
    end loop;
  end loop;
end; $$;

create or replace function ag_agendar(
  p_barbearia uuid, p_barbeiro uuid, p_data date, p_inicio time,
  p_cliente_nome text, p_cliente_telefone text,
  p_servico_id uuid, p_adicional_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  c ag_config; v_chave text := ag_chave(p_cliente_telefone);
  v_sp ag_servicos; v_sa ag_servicos; v_ass ag_assinantes;
  v_dur int; v_fimm int; v_fim time; v_ag uuid; v_cnt int; v_conf text; v_plano uuid[];
  v_nome text := btrim(coalesce(p_cliente_nome,''));
  v_agora timestamp := ag_agora(); v_hoje date := ag_agora()::date;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null then return json_build_object('ok',false,'motivo','servico'); end if;
  if length(v_chave) < 10 then return json_build_object('ok',false,'motivo','telefone_invalido'); end if;
  if p_data is null or p_inicio is null then return json_build_object('ok',false,'motivo','data'); end if;
  if not exists(select 1 from ag_barbeiros where id = p_barbeiro and barbearia_id = p_barbearia and ativo and site) then
    return json_build_object('ok',false,'motivo','barbeiro'); end if;

  select * into v_sp from ag_servicos
   where id = p_servico_id and barbearia_id = p_barbearia and ativo and site and not is_adicional;
  if v_sp.id is null then return json_build_object('ok',false,'motivo','servico'); end if;
  if not ag_faz(p_barbeiro, v_sp.id) then return json_build_object('ok',false,'motivo','barbeiro_servico'); end if;
  v_dur := ag_dur(p_barbeiro, v_sp.id);
  if p_adicional_id is not null then
    select * into v_sa from ag_servicos
     where id = p_adicional_id and barbearia_id = p_barbearia and ativo and site and is_adicional;
    if v_sa.id is null then return json_build_object('ok',false,'motivo','servico'); end if;
    if not ag_faz(p_barbeiro, v_sa.id) then return json_build_object('ok',false,'motivo','barbeiro_servico'); end if;
    v_dur := v_dur + ag_dur(p_barbeiro, v_sa.id);
  end if;

  if p_data < v_hoje or p_data > v_hoje + c.dias_a_frente then return json_build_object('ok',false,'motivo','data'); end if;
  if (p_data + p_inicio) < v_agora + make_interval(mins => c.antecedencia_min) then
    return json_build_object('ok',false,'motivo','passado'); end if;
  v_fimm := ag_t2m(p_inicio) + v_dur;
  if v_fimm > ag_t2m(c.fechamento) then return json_build_object('ok',false,'motivo','fora_expediente'); end if;
  v_fim := ag_m2t(v_fimm);
  if not exists(select 1 from ag_horarios where barbeiro_id = p_barbeiro and dow = extract(dow from p_data)::int
                 and inicio <= p_inicio and fim >= v_fim) then
    return json_build_object('ok',false,'motivo','fora_horario'); end if;

  if v_sp.is_clube then
    select * into v_ass from ag_assinantes
     where barbearia_id = p_barbearia and telefone_chave = v_chave and status = 'ativo' and not excluido limit 1;
    if v_ass.id is null then return json_build_object('ok',false,'motivo','sem_plano'); end if;
    v_plano := ag_plano_servicos(p_barbearia, v_chave);
    if v_plano is not null and cardinality(v_plano) > 0 and not (v_sp.id = any(v_plano)) then
      return json_build_object('ok',false,'motivo','plano'); end if;
    if length(btrim(coalesce(v_ass.nome,''))) >= 2 then v_nome := btrim(v_ass.nome); end if;
  end if;
  if length(v_nome) < 2 then return json_build_object('ok',false,'motivo','nome'); end if;

  -- serializa reservas do mesmo barbeiro/dia (e do mesmo cliente do clube)
  perform pg_advisory_xact_lock(hashtext(p_barbeiro::text || p_data::text));
  if v_sp.is_clube then
    perform pg_advisory_xact_lock(hashtext(p_barbearia::text || v_chave));
    select count(*) into v_cnt from ag_agendamentos
     where barbearia_id = p_barbearia and cliente_chave = v_chave and is_clube and status = 'confirmado'
       and data >= v_hoje and data < v_hoje + c.clube_janela_dias;
    if v_cnt >= c.clube_limite then
      return json_build_object('ok',false,'motivo','limite_clube','limite',c.clube_limite); end if;
  end if;
  v_conf := ag_conflito(p_barbearia, p_barbeiro, p_data, p_inicio, v_fim, null);
  if v_conf is not null then return json_build_object('ok',false,'motivo',v_conf); end if;

  begin
    insert into ag_agendamentos(barbearia_id,barbeiro_id,cliente_nome,cliente_telefone,cliente_chave,data,inicio,fim,duracao_min,is_clube,origem)
    values(p_barbearia,p_barbeiro,v_nome,p_cliente_telefone,v_chave,p_data,p_inicio,v_fim,v_dur,v_sp.is_clube,'site')
    returning id into v_ag;
  exception when unique_violation then
    return json_build_object('ok',false,'motivo','ocupado');
  end;
  insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo,is_clube)
  values(v_ag, v_sp.id, v_sp.nome, ag_dur(p_barbeiro, v_sp.id),
         case when v_sp.is_clube then 0 else ag_preco(p_barbeiro, v_sp.id) end, 'principal', v_sp.is_clube);
  if v_sa.id is not null then
    insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo,is_clube)
    values(v_ag, v_sa.id, v_sa.nome, ag_dur(p_barbeiro, v_sa.id), ag_preco(p_barbeiro, v_sa.id), 'adicional', false);
  end if;
  perform ag_cliente_upsert(p_barbearia, v_nome, p_cliente_telefone);
  return json_build_object('ok', true, 'id', v_ag,
    'inicio', to_char(p_inicio,'HH24:MI'), 'fim', to_char(v_fim,'HH24:MI'), 'duracao', v_dur);
end; $$;

create or replace function ag_entrar_fila(p_barbearia uuid, p_barbeiro uuid, p_data date, p_cliente_nome text, p_cliente_telefone text, p_servico_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_snome text; v_chave text := ag_chave(p_cliente_telefone); c ag_config; v_n int; v_barb uuid;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or not c.fila_ativa then return json_build_object('ok',false,'motivo','fila_off'); end if;
  if length(v_chave) < 10 then return json_build_object('ok',false,'motivo','telefone_invalido'); end if;
  if length(btrim(coalesce(p_cliente_nome,''))) < 2 then return json_build_object('ok',false,'motivo','nome'); end if;
  select count(*) into v_n from ag_fila_espera
   where barbearia_id = p_barbearia and cliente_chave = v_chave and criado_em > now() - interval '1 day';
  if v_n >= c.fila_limite_dia then return json_build_object('ok', true, 'id', null, 'repetido', true); end if;
  select id into v_barb from ag_barbeiros where id = p_barbeiro and barbearia_id = p_barbearia;
  select nome into v_snome from ag_servicos where id = p_servico_id and barbearia_id = p_barbearia;
  insert into ag_fila_espera(barbearia_id,barbeiro_id,data,cliente_nome,cliente_telefone,cliente_chave,servico_id,servico_nome)
  values(p_barbearia, v_barb, p_data, btrim(p_cliente_nome), p_cliente_telefone, v_chave,
         case when v_snome is not null then p_servico_id end, v_snome)
  returning id into v_id;
  perform ag_cliente_upsert(p_barbearia, p_cliente_nome, p_cliente_telefone);
  return json_build_object('ok', true, 'id', v_id);
end; $$;

-- ---------------------------------------------------------------- LOGIN DO PAINEL
-- confere a senha; registra erro; trava depois de 20 erros em 15 minutos
create or replace function ag_adm_ok(p_barbearia uuid, p_pin text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_ok boolean;
begin
  if (select count(*) from ag_admin_falhas where barbearia_id = p_barbearia and em > now() - interval '15 minutes') >= 20 then
    return false; end if;
  select exists(select 1 from ag_admin where barbearia_id = p_barbearia
                  and pin_hash = extensions.crypt(coalesce(p_pin,''), pin_hash)) into v_ok;
  if not v_ok then
    insert into ag_admin_falhas(barbearia_id) values (p_barbearia);
    delete from ag_admin_falhas where em < now() - interval '1 day';
  end if;
  return v_ok;
end; $$;

create or replace function ag_adm_login(p_barbearia uuid, p_pin text)
returns json language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from ag_admin_falhas where barbearia_id = p_barbearia and em > now() - interval '15 minutes') >= 20 then
    return json_build_object('ok', false, 'motivo', 'bloqueado'); end if;
  return json_build_object('ok', ag_adm_ok(p_barbearia, p_pin));
end; $$;

create or replace function ag_adm_trocar_senha(p_barbearia uuid, p_pin text, p_nova text)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not ag_adm_ok(p_barbearia, p_pin) then return json_build_object('ok',false,'motivo','senha'); end if;
  if p_nova is null or length(btrim(p_nova)) < 8 then return json_build_object('ok',false,'motivo','curta'); end if;
  update ag_admin set pin_hash = extensions.crypt(btrim(p_nova), extensions.gen_salt('bf')), atualizado_em = now()
   where barbearia_id = p_barbearia;
  return json_build_object('ok', true);
end; $$;

-- utilitários internos não ficam expostos na API pública
revoke execute on function ag_conflito(uuid,uuid,date,time,time,uuid), ag_dur(uuid,uuid), ag_preco(uuid,uuid),
  ag_faz(uuid,uuid), ag_plano_servicos(uuid,text), ag_plano_match(uuid,text), ag_cliente_upsert(uuid,text,text),
  ag_adm_ok(uuid,text)
  from public, anon, authenticated;
grant execute on function ag_reconhecer(uuid,text), ag_horarios_livres(uuid,uuid,date,int),
  ag_agendar(uuid,uuid,date,time,text,text,uuid,uuid), ag_entrar_fila(uuid,uuid,date,text,text,uuid),
  ag_adm_login(uuid,text), ag_adm_trocar_senha(uuid,text,text)
  to anon, authenticated;

-- a senha do painel só é lida pelas funções acima, nunca direto pela API.
-- O Supabase dá permissão automática a toda tabela nova; aqui ela é retirada.
revoke all on table ag_admin, ag_admin_falhas from public, anon, authenticated;
