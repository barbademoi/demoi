-- ============================================================================
-- 027: ordem dos serviços e várias vagas a mais de uma vez.
--
--   · Ordem dos serviços: o painel manda a lista inteira na ordem nova
--     (ação servicos_ordem) e o banco grava 1, 2, 3... em ag_servicos.ordem.
--     A ordem vale no site, no agendamento do painel e na comanda (todos já
--     leem por ordem). Quem pode: quem pode editar serviço (Configurações).
--   · Vagas a mais: ag_x_vaga_salvar aceita a lista "horarios" para criar
--     várias vagas no mesmo dia em horários diferentes (ex.: 07:30, 12:00 e
--     19:00), até 12 de uma vez. Os horários da lista não podem se cruzar.
--     Com "repetir", cada horário vira uma série própria. Um horário só
--     (inicio, fim) e editar continuam como antes.
--
-- Só mexe no que é do sistema novo (ag_*). Pode rodar de novo.
-- ============================================================================

-- painel: ordem dos serviços. Recebe a lista inteira na ordem nova (ids) e grava 1, 2, 3...
create or replace function ag_x_servicos_ordem(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_ids uuid[]; v_n int;
begin
  if jsonb_typeof(d->'ids') is distinct from 'array' or jsonb_array_length(d->'ids') = 0
     or jsonb_array_length(d->'ids') > 300 then
    return jsonb_build_object('ok',false,'motivo','servico'); end if;
  if exists(select 1 from jsonb_array_elements(d->'ids') x
             where jsonb_typeof(x) <> 'string'
                or x #>> '{}' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    return jsonb_build_object('ok',false,'motivo','servico'); end if;
  select array_agg(x::uuid order by o) into v_ids from jsonb_array_elements_text(d->'ids') with ordinality t(x, o);
  v_n := cardinality(v_ids);
  -- sem repetidos e todos desta barbearia
  if (select count(distinct u) from unnest(v_ids) u) <> v_n
     or (select count(*) from ag_servicos s where s.barbearia_id = b and s.id = any(v_ids)) <> v_n then
    return jsonb_build_object('ok',false,'motivo','servico'); end if;
  -- os da lista ficam 1, 2, 3...; um que não veio (criado agora em outro aparelho) vai para o fim, na ordem de antes
  update ag_servicos s set ordem = q.o
    from (select u, o::int as o from unnest(v_ids) with ordinality t(u, o)) q
   where s.barbearia_id = b and s.id = q.u and s.ordem is distinct from q.o;
  update ag_servicos s set ordem = v_n + q.rn
    from (select x.id, (row_number() over (order by x.ordem, x.nome, x.id))::int as rn
            from ag_servicos x where x.barbearia_id = b and not (x.id = any(v_ids))) q
   where s.id = q.id and s.ordem is distinct from v_n + q.rn;
  return jsonb_build_object('ok', true, 'servicos', v_n);
end; $$;

-- painel: criar ou editar vaga a mais. Igual à anterior, e agora cria várias vagas de uma vez em horários
-- diferentes do mesmo dia (lista "horarios"); um horário só continua igual (base: 025_vagas_credito.sql)
create or replace function ag_x_vaga_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v ag_vagas; v_barb uuid := ag_uuid(d->>'barbeiro_id');
  v_de date := nullif(d->>'data','')::date;
  v_ate date := coalesce(nullif(d->>'data_fim','')::date, nullif(d->>'data','')::date);
  v_ini time; v_fim time;
  v_vis text := coalesce(nullif(d->>'visivel',''), 'painel');
  v_obs text := left(nullif(btrim(coalesce(d->>'obs','')),''), 200);
  v_cada int := least(greatest(coalesce(ag_int(d->>'a_cada_semanas'), 1), 1), 8);
  v_trab boolean := coalesce((d->>'so_dias_trabalho')::boolean, false);
  v_dias int[]; v_datas date[]; dt date; v_rec uuid; n int := 0; v_sob int := 0; v_id uuid;
  v_hs jsonb; v_hi time[] := '{}'; v_hf time[] := '{}'; i int; j int; v_t1 text; v_t2 text;
begin
  if v_vis not in ('painel', 'avulso') then return jsonb_build_object('ok',false,'motivo','visivel'); end if;
  -- os horários: a lista "horarios" ([{inicio, fim}, ...], várias vagas no mesmo dia, em horários
  -- diferentes) ou um só (inicio, fim). Editar (id) é sempre um horário só.
  if ag_uuid(d->>'id') is null and jsonb_typeof(d->'horarios') = 'array' and jsonb_array_length(d->'horarios') > 0 then
    v_hs := d->'horarios';
  else
    v_hs := jsonb_build_array(jsonb_build_object('inicio', d->'inicio', 'fim', d->'fim'));
  end if;
  if jsonb_array_length(v_hs) > 12 then return jsonb_build_object('ok',false,'motivo','vaga_muitas'); end if;
  for i in 0 .. jsonb_array_length(v_hs) - 1 loop
    v_t1 := coalesce(v_hs->i->>'inicio', ''); v_t2 := coalesce(v_hs->i->>'fim', '');
    v_ini := case when v_t1 ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' then v_t1::time end;
    v_fim := case when v_t2 ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' then v_t2::time end;
    if v_ini is null or v_fim is null or v_fim <= v_ini then
      return jsonb_build_object('ok',false,'motivo','periodo','horario', i + 1); end if;
    v_hi := v_hi || v_ini; v_hf := v_hf || v_fim;
  end loop;
  -- dois horários da mesma lista não podem se cruzar
  for i in 1 .. cardinality(v_hi) loop
    for j in i + 1 .. cardinality(v_hi) loop
      if v_hi[i] < v_hf[j] and v_hf[i] > v_hi[j] then
        return jsonb_build_object('ok',false,'motivo','vaga_horarios_cruzam','horarios', jsonb_build_array(i, j)); end if;
    end loop;
  end loop;
  v_ini := v_hi[1]; v_fim := v_hf[1];
  if ag_uuid(d->>'id') is not null then
    select * into v from ag_vagas where barbearia_id = b and id = ag_uuid(d->>'id');
    if v.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
    if exists(select 1 from ag_vagas x where x.barbearia_id = b and x.barbeiro_id = v.barbeiro_id and x.data = v.data
               and x.id <> v.id and x.inicio < v_fim and x.fim > v_ini) then
      return jsonb_build_object('ok',false,'motivo','vaga_sobreposta'); end if;
    update ag_vagas set inicio = v_ini, fim = v_fim, visivel = v_vis, obs = v_obs where id = v.id;
    return jsonb_build_object('ok', true, 'criadas', 0, 'alteradas', 1);
  end if;
  if v_barb is null or not exists(select 1 from ag_barbeiros where id = v_barb and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','barbeiro'); end if;
  if v_de is null or v_ate < v_de or v_ate - v_de > 366 then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  if v_de < ag_hoje() then return jsonb_build_object('ok',false,'motivo','passado'); end if;
  if jsonb_typeof(d->'dias_semana') = 'array' and jsonb_array_length(d->'dias_semana') > 0 then
    select array_agg(x::int) into v_dias from jsonb_array_elements_text(d->'dias_semana') x;
  end if;
  select array_agg(g order by g) into v_datas from ag_datas_serie(v_de, v_ate, v_dias, v_cada) g
   where not v_trab or exists(select 1 from ag_horarios h where h.barbeiro_id = v_barb and h.dow = extract(dow from g)::int);
  if v_datas is null then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  -- cada horário que se repete é uma série própria ("este e os próximos" apaga só aquele horário)
  for i in 1 .. cardinality(v_hi) loop
    v_rec := case when cardinality(v_datas) > 1 then gen_random_uuid() end;
    foreach dt in array v_datas loop
      if exists(select 1 from ag_vagas x where x.barbearia_id = b and x.barbeiro_id = v_barb and x.data = dt
                 and x.inicio < v_hf[i] and x.fim > v_hi[i]) then
        v_sob := v_sob + 1; continue; end if;
      insert into ag_vagas(barbearia_id, barbeiro_id, data, inicio, fim, visivel, obs, recorrencia_id)
      values (b, v_barb, dt, v_hi[i], v_hf[i], v_vis, v_obs, v_rec) returning id into v_id;
      n := n + 1;
    end loop;
  end loop;
  if n = 0 then return jsonb_build_object('ok',false,'motivo','vaga_sobreposta','sobrepostas',v_sob); end if;
  return jsonb_build_object('ok', true, 'criadas', n, 'sobrepostas', v_sob, 'horarios', cardinality(v_hi),
                            'recorrencia_id', case when cardinality(v_hi) = 1 then v_rec end,
                            'id', case when n = 1 then v_id end);
end; $$;

-- painel: o que a equipe pode fazer nas ações novas. Igual à anterior, mais a ordem dos serviços (base: 025_vagas_credito.sql)
create or replace function ag_adm_permite_extra(b uuid, u jsonb, p_acao text, d jsonb) returns boolean
language plpgsql stable set search_path = public as $$
declare v_barb uuid := ag_uuid(u->>'barbeiro_id');
        v_todos boolean := coalesce(ag_pode(u, 'agenda_todos'), false);
        v_alvo uuid; v_achou boolean := false;
begin
  if p_acao = 'pag_status' then return true; end if;
  if p_acao = 'cli_sugerir' then
    return ag_pode(u, 'agendar') or ag_pode(u, 'finalizar') or ag_pode(u, 'clientes'); end if;
  if p_acao = 'profissional_salvar' then
    if d ? 'acesso' and coalesce(u->>'papel', '') <> 'dono' then return false; end if;
    return ag_pode(u, 'config'); end if;
  -- a chave de API do checkout: só o dono grava ou apaga (023)
  if p_acao = 'pag_config_salvar' and (d ? 'api_chave' or d ? 'apagar_chave')
     and coalesce(u->>'papel', '') <> 'dono' then
    return false; end if;
  if p_acao in ('pag_config', 'pag_config_salvar', 'cli_config_salvar', 'push_config_salvar') then return ag_pode(u, 'config'); end if;
  if p_acao in ('pagamentos', 'pag_cancelar') then
    return ag_pode(u, 'caixa') or ag_pode(u, 'relatorios') or ag_pode(u, 'clube'); end if;
  -- cada um mexe só nos próprios aparelhos (as funções conferem quem é)
  if p_acao in ('push_info', 'push_inscrever', 'push_preferencias', 'push_remover', 'push_teste') then return true; end if;
  -- 025: mensagem na fila da comanda, telefones do plano, vagas a mais, crédito e comandas a receber
  if p_acao = 'wa_ag_cancelar' then
    if not coalesce(ag_pode(u, 'agendar') or ag_pode(u, 'remarcar') or ag_pode(u, 'finalizar') or ag_pode(u, 'config'), false) then
      return false; end if;
    select a.barbeiro_id, true into v_alvo, v_achou from ag_agendamentos a
     where a.barbearia_id = b and a.id = ag_uuid(d->>'agendamento_id');
    if not v_achou then return true; end if;            -- a própria ação responde
    return v_todos or coalesce(v_alvo = v_barb, false);
  end if;
  if p_acao = 'assinante_fones_salvar' then return coalesce(ag_pode(u, 'clube'), false); end if;
  if p_acao = 'vagas' then
    if not coalesce(ag_pode(u, 'bloquear') or ag_pode(u, 'agendar') or v_todos, false) then return false; end if;
    return v_todos or coalesce(ag_uuid(d->>'barbeiro_id') = v_barb, false);
  end if;
  if p_acao in ('vaga_salvar', 'vaga_apagar') then
    if not coalesce(ag_pode(u, 'bloquear'), false) then return false; end if;
    if ag_uuid(d->>'id') is not null then
      select x.barbeiro_id, true into v_alvo, v_achou from ag_vagas x
       where x.barbearia_id = b and x.id = ag_uuid(d->>'id');
      if not v_achou then return true; end if;
    else
      v_alvo := ag_uuid(d->>'barbeiro_id');
    end if;
    return v_todos or coalesce(v_alvo = v_barb, false);
  end if;
  if p_acao = 'creditos' then return coalesce(ag_pode(u, 'caixa') or ag_pode(u, 'clientes'), false); end if;
  -- 027: ordem dos serviços (como editar um serviço: Configurações)
  if p_acao = 'servicos_ordem' then return coalesce(ag_pode(u, 'config'), false); end if;
  if p_acao in ('credito_reembolsar', 'credito_anular') then return coalesce(ag_pode(u, 'caixa'), false); end if;
  if p_acao = 'receber_lista' then
    if not coalesce(ag_pode(u, 'finalizar') or ag_pode(u, 'caixa'), false) then return false; end if;
    return v_todos or coalesce(ag_pode(u, 'caixa'), false) or coalesce(ag_uuid(d->>'barbeiro_id') = v_barb, false);
  end if;
  if p_acao in ('receber_baixa', 'receber_enviar') then
    if not coalesce(ag_pode(u, 'finalizar') or ag_pode(u, 'caixa'), false) then return false; end if;
    select a.barbeiro_id, true into v_alvo, v_achou from ag_agendamentos a
     where a.barbearia_id = b and a.id = ag_uuid(d->>'id');
    if not v_achou then return true; end if;
    return v_todos or coalesce(ag_pode(u, 'caixa'), false) or coalesce(v_alvo = v_barb, false);
  end if;
  return false;
end; $$;

-- painel: ações novas. Igual à anterior, mais a ordem dos serviços (base: 025_vagas_credito.sql)
create or replace function ag_adm_exec_extra(b uuid, p_acao text, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
begin
  case p_acao
    when 'pag_status'         then return ag_x_pag_status(b, d);
    when 'pag_config'         then return ag_x_pag_config(b, d);
    when 'pag_config_salvar'  then return ag_x_pag_config_salvar(b, d);
    when 'pagamentos'         then return ag_x_pagamentos(b, d);
    when 'pag_cancelar'       then return ag_x_pag_cancelar(b, d);
    when 'cli_config_salvar'  then return ag_x_cli_config_salvar(b, d);
    when 'push_info'          then return ag_x_push_info(b, d);
    when 'push_inscrever'     then return ag_x_push_inscrever(b, d);
    when 'push_preferencias'  then return ag_x_push_preferencias(b, d);
    when 'push_remover'       then return ag_x_push_remover(b, d);
    when 'push_teste'         then return ag_x_push_teste(b, d);
    when 'push_config_salvar' then return ag_x_push_config_salvar(b, d);
    when 'cli_sugerir'        then return ag_x_cli_sugerir(b, d);
    when 'profissional_salvar' then return ag_x_profissional_salvar(b, d);
    when 'wa_ag_cancelar'         then return ag_x_wa_ag_cancelar(b, d);
    when 'assinante_fones_salvar' then return ag_x_assinante_fones_salvar(b, d);
    when 'vagas'                  then return ag_x_vagas(b, d);
    when 'vaga_salvar'            then return ag_x_vaga_salvar(b, d);
    when 'vaga_apagar'            then return ag_x_vaga_apagar(b, d);
    when 'creditos'               then return ag_x_creditos(b, d);
    when 'credito_reembolsar'     then return ag_x_credito_reembolsar(b, d);
    when 'credito_anular'         then return ag_x_credito_anular(b, d);
    when 'receber_lista'          then return ag_x_receber_lista(b, d);
    when 'receber_baixa'          then return ag_x_receber_baixa(b, d);
    when 'receber_enviar'         then return ag_x_receber_enviar(b, d);
    when 'servicos_ordem'         then return ag_x_servicos_ordem(b, d);
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public: a nova é só do painel.
revoke all on function ag_x_servicos_ordem(uuid, jsonb) from public, anon, authenticated;
