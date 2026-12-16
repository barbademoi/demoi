-- ============================================================================
-- 016: comanda em aberto editável no painel.
--
--  * Nome e WhatsApp do cliente: muda neste horário (ou neste e nos próximos,
--    quando é recorrente). As mensagens automáticas que ainda vão sair passam a
--    ir para o número novo. Se a confirmação já tinha saído para o número
--    antigo, o número novo recebe uma confirmação nova.
--  * Serviços: acrescentar, tirar ou trocar. O término é refeito somando o
--    tempo dos serviços. Só o tempo que aumentou passa pelas conferências de
--    quando marca (fechamento, horário de trabalho, outro horário ou bloqueio);
--    "Encaixe" aceita mesmo assim. Serviço acrescentado usa o tempo e o preço
--    desse profissional (clube sem cobrança). Serviço do clube precisa de plano
--    ativo (ou inadimplente) nesse telefone; o plano tem que cobrir o serviço e
--    vale o limite do clube ("Liberar mesmo assim" passa por cima dos dois).
--  * Observação: em qualquer comanda, também na finalizada (até 500 letras).
--
-- Nada disso muda data, hora ou profissional: não sai aviso de remarcação.
-- Só mexe em tabelas e funções ag_* do sistema novo. Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- salvar a comanda
-- dados: id, e só o que mudar: cliente_nome, cliente_telefone, serie (true = nome e
-- telefone também nos próximos horários da série), servicos [uuid], encaixe, forcar, obs
create or replace function ag_x_comanda_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  ag ag_agendamentos; a2 ag_agendamentos; c ag_config; w ag_wa_config; sv ag_servicos;
  v_enc boolean := coalesce((d->>'encaixe')::boolean, false);
  v_forcar boolean := coalesce((d->>'forcar')::boolean, false);
  v_ids uuid[];
  v_nome text; v_tel text; v_chave text; v_fone text; v_obs text; v_ch text;
  m_nome boolean := false; m_tel boolean := false; m_srv boolean := false; m_obs boolean := false;
  v_chave_mudou boolean := false; v_fone_mudou boolean := false; v_clube_add boolean := false;
  v_servs uuid[]; v_old uuid[]; v_sid uuid; v_n int; v_tem int;
  v_dur int; v_fimm int; v_fim time; v_conf text; v_clube boolean; v_plano uuid[]; v_cnt int;
  v_msgs int := 0; v_nova bigint; v_ini timestamptz;
begin
  select * into c from ag_config where barbearia_id = b;
  select * into ag from ag_agendamentos where id = nullif(d->>'id','')::uuid and barbearia_id = b for update;
  if ag.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  v_ids := array[ag.id];
  -- serviços que o horário tem agora
  select array_agg(i.servico_id order by i.servico_id) into v_old
    from ag_agendamento_servicos i where i.agendamento_id = ag.id and i.servico_id is not null;

  -- ------------------------------------------------ o que mudou
  if d ? 'obs' then
    v_obs := nullif(left(btrim(coalesce(d->>'obs','')), 500), '');
    m_obs := v_obs is distinct from ag.obs;
  end if;
  if d ? 'cliente_nome' then
    v_nome := left(btrim(regexp_replace(coalesce(d->>'cliente_nome',''), '\s+', ' ', 'g')), 120);
    if length(v_nome) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;
    m_nome := v_nome is distinct from ag.cliente_nome;
  end if;
  if d ? 'cliente_telefone' then
    v_tel := left(btrim(coalesce(d->>'cliente_telefone','')), 30);
    v_chave := ag_chave(v_tel);
    if length(coalesce(v_chave,'')) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
    m_tel := v_tel is distinct from ag.cliente_telefone;
    v_chave_mudou := v_chave is distinct from ag.cliente_chave;
    v_fone := ag_wa_fone(v_tel);
    v_fone_mudou := v_fone is distinct from ag_wa_fone(ag.cliente_telefone);
  end if;
  if d ? 'servicos' then
    if jsonb_typeof(d->'servicos') is distinct from 'array' then
      return jsonb_build_object('ok',false,'motivo','servico'); end if;
    if exists(select 1 from jsonb_array_elements_text(d->'servicos') x
               where x !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
      return jsonb_build_object('ok',false,'motivo','servico'); end if;
    select array_agg(x::uuid order by x::uuid) into v_servs from jsonb_array_elements_text(d->'servicos') x;
    if v_servs is null or cardinality(v_servs) > 30 then return jsonb_build_object('ok',false,'motivo','servico'); end if;
    m_srv := v_servs is distinct from v_old;
  end if;

  if not (m_nome or m_tel or m_srv or m_obs) then return jsonb_build_object('ok', true, 'mudou', false); end if;
  -- nome, telefone e serviços só na comanda em aberto
  if (m_nome or m_tel or m_srv) and ag.status <> 'confirmado' then
    return jsonb_build_object('ok',false,'motivo','status'); end if;

  -- recorrente: nome e telefone também nos próximos horários da série
  if coalesce((d->>'serie')::boolean, false) and ag.recorrencia_id is not null and (m_nome or m_tel) then
    select array_agg(x.id order by x.data, x.inicio) into v_ids from ag_agendamentos x
     where x.barbearia_id = b and x.recorrencia_id = ag.recorrencia_id and x.status = 'confirmado'
       and (x.data, x.inicio) >= (ag.data, ag.inicio);
    perform 1 from ag_agendamentos x where x.id = any(v_ids) order by x.id for update;
  end if;

  -- ------------------------------------------------ serviços
  if m_srv then
    -- confere só os acrescentados (os que já estavam ficam como estão)
    for v_sid, v_n in select u, count(*)::int from unnest(v_servs) u group by u loop
      select count(*)::int into v_tem from ag_agendamento_servicos i where i.agendamento_id = ag.id and i.servico_id = v_sid;
      continue when v_n <= v_tem;
      select * into sv from ag_servicos where id = v_sid and barbearia_id = b;
      if sv.id is null then return jsonb_build_object('ok',false,'motivo','servico'); end if;
      if not (v_enc or v_forcar) and not ag_faz(ag.barbeiro_id, v_sid) then
        return jsonb_build_object('ok',false,'motivo','nao_faz'); end if;
      if sv.is_clube then v_clube_add := true; end if;
    end loop;
  end if;

  -- ------------------------------------------------ clube: telefone novo ou serviço do clube acrescentado
  -- (antes de mexer em qualquer coisa; serviços do clube da lista final pelo cadastro do serviço)
  v_ch := case when m_tel then v_chave else ag.cliente_chave end;
  v_clube := case when m_srv then v_clube_add or exists(select 1 from ag_agendamento_servicos i
                                   where i.agendamento_id = ag.id and i.is_clube and i.servico_id = any(v_servs))
                  else ag.is_clube end;
  if v_clube and (v_chave_mudou or v_clube_add) then
    if not exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = v_ch
                    and s.status in ('ativo','inadimplente') and not s.excluido) then
      return jsonb_build_object('ok',false,'motivo','sem_plano'); end if;
    if not v_forcar then
      -- o plano cobre os serviços do clube (só os acrescentados, se o telefone é o mesmo)
      v_plano := ag_plano_servicos(b, v_ch);
      if v_plano is not null and cardinality(v_plano) > 0 and exists(
           select 1 from unnest(case when m_srv then v_servs else v_old end) u
             join ag_servicos s2 on s2.id = u and s2.is_clube
            where not (u = any(v_plano)) and (v_chave_mudou or not (u = any(coalesce(v_old, '{}'::uuid[]))))) then
        return jsonb_build_object('ok',false,'motivo','plano'); end if;
      -- limite do clube: conta como horário novo do clube para esse telefone
      if v_chave_mudou or not ag.is_clube then
        perform pg_advisory_xact_lock(hashtext(b::text || v_ch));
        select count(*) into v_cnt from ag_agendamentos x
         where x.barbearia_id = b and x.cliente_chave = v_ch and x.is_clube and x.status = 'confirmado'
           and x.data >= ag_hoje() and x.data < ag_hoje() + c.clube_janela_dias and not (x.id = any(v_ids));
        if v_cnt >= c.clube_limite then return jsonb_build_object('ok',false,'motivo','limite_clube'); end if;
      end if;
    end if;
  end if;

  if m_srv then
    -- daqui em diante, um problema desfaz tudo (raise 'motivo:...': o ag_adm desfaz e devolve o motivo)
    delete from ag_agendamento_servicos x
     using (select i.id, i.servico_id, row_number() over (partition by i.servico_id order by i.id) rn
              from ag_agendamento_servicos i where i.agendamento_id = ag.id and i.servico_id is not null) k
     where x.id = k.id and k.rn > (select count(*) from unnest(v_servs) u where u = k.servico_id);
    insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube)
    select ag.id, s.id, s.nome, ag_dur(ag.barbeiro_id, s.id),
           case when s.is_clube then 0 else ag_preco(ag.barbeiro_id, s.id) end,
           case when s.is_adicional then 'adicional' else 'principal' end, s.is_clube
      from (select u, count(*)::int n from unnest(v_servs) u group by u) q
      join ag_servicos s on s.id = q.u and s.barbearia_id = b
      cross join lateral generate_series(1, q.n - (select count(*)::int from ag_agendamento_servicos i
                                                    where i.agendamento_id = ag.id and i.servico_id = q.u)) g;

    select coalesce(sum(i.duracao_min), 0)::int, coalesce(bool_or(i.is_clube), false)
      into v_dur, v_clube from ag_agendamento_servicos i where i.agendamento_id = ag.id;
    if v_dur <= 0 then v_dur := c.passo_min; end if;
    v_fimm := ag_t2m(ag.inicio) + v_dur;
    if v_fimm > 1439 then raise exception 'motivo:fora_expediente'; end if;
    v_fim := ag_m2t(v_fimm);
    -- só o tempo a mais é conferido (o que já estava marcado continua valendo)
    if v_fim > ag.fim then
      perform pg_advisory_xact_lock(hashtext(ag.barbeiro_id::text || ag.data::text));
      if v_fimm > ag_t2m(c.fechamento) then v_conf := 'fora_expediente';
      elsif not exists(select 1 from ag_horarios h where h.barbeiro_id = ag.barbeiro_id
                         and h.dow = extract(dow from ag.data)::int and h.inicio <= ag.fim and h.fim >= v_fim) then
        v_conf := 'fora_horario';
      else v_conf := ag_conflito(b, ag.barbeiro_id, ag.data, ag.fim, v_fim, ag.id);
      end if;
      if v_conf is not null and not v_enc then raise exception 'motivo:%', v_conf; end if;
    end if;
    update ag_agendamentos set fim = v_fim, duracao_min = v_dur, is_clube = v_clube,
           encaixe = ag.encaixe or v_conf is not null, atualizado_em = now()
     where id = ag.id;
  end if;

  -- ------------------------------------------------ nome e telefone
  if m_nome or m_tel then
    update ag_agendamentos set
       cliente_nome     = case when m_nome then v_nome else cliente_nome end,
       cliente_telefone = case when m_tel then v_tel else cliente_telefone end,
       cliente_chave    = case when m_tel then v_chave else cliente_chave end,
       atualizado_em    = now()
     where id = any(v_ids);
    if m_tel then perform ag_cliente_upsert(b, coalesce(v_nome, ag.cliente_nome), v_tel); end if;

    -- mensagens automáticas que ainda vão sair: nome novo e número novo
    if v_fone_mudou and v_fone is null then
      update ag_wa_saida set status = 'cancelado', motivo = 'telefone alterado', atualizado_em = now()
       where barbearia_id = b and ref_id = any(v_ids) and status = 'pendente';
    else
      update ag_wa_saida set
         nome     = case when m_nome then left(v_nome, 120) else nome end,
         telefone = case when v_fone_mudou then v_fone else telefone end,
         chave    = case when v_fone_mudou then ag_chave(v_fone) else chave end,
         atualizado_em = now()
       where barbearia_id = b and ref_id = any(v_ids) and status = 'pendente';
    end if;
    get diagnostics v_msgs = row_count;

    -- a confirmação já tinha saído para o número antigo: o número novo recebe uma
    if v_fone_mudou and v_fone is not null then
      select * into w from ag_wa_config where barbearia_id = b;
      select * into a2 from ag_agendamentos where id = ag.id;
      v_ini := ag_wa_inicio(a2);
      if w.barbearia_id is not null and w.ligado and w.confirmacao and v_ini > now() + interval '30 minutes'
         and not exists(select 1 from ag_wa_saida s where s.ref_id = a2.id and s.status = 'pendente'
                          and s.tipo in ('confirmacao','remarcado'))
         and exists(select 1 from ag_wa_saida s where s.ref_id = a2.id and s.tipo in ('confirmacao','remarcado')
                      and s.status in ('enviando','enviado','entregue','lido') and s.telefone is distinct from v_fone) then
        v_nova := ag_wa_por(b, 'confirmacao', a2.id, ag_wa_ref(a2), 'conf:' || a2.id || ':' || v_fone,
                            a2.cliente_telefone, a2.cliente_nome, null, now() + interval '1 minute',
                            v_ini - interval '30 minutes');
      end if;
    end if;
  end if;

  -- ------------------------------------------------ observação
  if m_obs then update ag_agendamentos set obs = v_obs, atualizado_em = now() where id = ag.id; end if;

  return jsonb_build_object('ok', true, 'mudou', true, 'alterados', cardinality(v_ids),
    'mensagens', v_msgs, 'confirmacao', v_nova is not null,
    'fim', case when m_srv then to_char(v_fim, 'HH24:MI') end,
    'encaixe', case when m_srv then ag.encaixe or v_conf is not null end);
end; $$;

-- ---------------------------------------------------------------- ag_adm: + comanda_salvar
create or replace function ag_adm(p_barbearia uuid, p_pin text, p_acao text, p_dados jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb := coalesce(p_dados, '{}'::jsonb);
begin
  if not ag_adm_ok(p_barbearia, p_pin) then
    return jsonb_build_object('ok', false, 'motivo', 'senha'); end if;
  -- os avisos sabem que veio do painel e de qual aparelho (pra não avisar quem fez)
  perform set_config('ag.origem', 'painel', true);
  perform set_config('ag.disp', coalesce(left(d->>'_disp', 64), ''), true);
  begin
    case p_acao
      when 'dados'               then return ag_x_dados(p_barbearia, d);
      when 'metrics'             then return ag_x_metrics(p_barbearia, d);
      when 'dia'                 then return ag_x_dia(p_barbearia, d);
      when 'agendar'             then return ag_x_agendar(p_barbearia, d);
      when 'status'              then return ag_x_status(p_barbearia, d);
      when 'remarcar'            then return ag_x_remarcar(p_barbearia, d);
      when 'comanda_salvar'      then return ag_x_comanda_salvar(p_barbearia, d);
      when 'finalizar'           then return ag_x_finalizar(p_barbearia, d);
      when 'desfazer'            then return ag_x_desfazer(p_barbearia, d);
      when 'bloquear'            then return ag_x_bloquear(p_barbearia, d);
      when 'desbloquear'         then return ag_x_desbloquear(p_barbearia, d);
      when 'bloqueios'           then return ag_x_bloqueios(p_barbearia, d);
      when 'horarios_salvar'     then return ag_x_horarios_salvar(p_barbearia, d);
      when 'barbeiro_salvar'     then return ag_x_barbeiro_salvar(p_barbearia, d);
      when 'servico_salvar'      then return ag_x_servico_salvar(p_barbearia, d);
      when 'produto_salvar'      then return ag_x_produto_salvar(p_barbearia, d);
      when 'forma_salvar'        then return ag_x_forma_salvar(p_barbearia, d);
      when 'template_salvar'     then return ag_x_template_salvar(p_barbearia, d);
      when 'plano_salvar'        then return ag_x_plano_salvar(p_barbearia, d);
      when 'config_salvar'       then return ag_x_config_salvar(p_barbearia, d);
      when 'fila'                then return ag_x_fila(p_barbearia, d);
      when 'fila_status'         then return ag_x_fila_status(p_barbearia, d);
      when 'fila_add'            then return ag_x_fila_add(p_barbearia, d);
      when 'clientes'            then return ag_x_clientes(p_barbearia, d);
      when 'cliente'             then return ag_x_cliente(p_barbearia, d);
      when 'cliente_salvar'      then return ag_x_cliente_salvar(p_barbearia, d);
      when 'assinantes'          then return ag_x_assinantes(p_barbearia, d);
      when 'assinante'           then return ag_x_assinante(p_barbearia, d);
      when 'assinante_salvar'    then return ag_x_assinante_salvar(p_barbearia, d);
      when 'assinante_remover'   then return ag_x_assinante_remover(p_barbearia, d);
      when 'assinantes_importar' then return ag_x_assinantes_importar(p_barbearia, d);
      when 'clube_resumo'        then return ag_x_clube_resumo(p_barbearia, d);
      when 'cobrancas'           then return ag_x_cobrancas(p_barbearia, d);
      when 'cobranca_pagar'      then return ag_x_cobranca_pagar(p_barbearia, d);
      when 'cobranca_desfazer'   then return ag_x_cobranca_desfazer(p_barbearia, d);
      when 'cobranca_salvar'     then return ag_x_cobranca_salvar(p_barbearia, d);
      when 'cobranca_cancelar'   then return ag_x_cobranca_cancelar(p_barbearia, d);
      when 'clube_receb'         then return ag_x_clube_receb(p_barbearia, d);
      when 'clube_receb_salvar'  then return ag_x_clube_receb_salvar(p_barbearia, d);
      when 'clube_receb_remover' then return ag_x_clube_receb_remover(p_barbearia, d);
      when 'caixa'               then return ag_x_caixa(p_barbearia, d);
      when 'caixa_mov'           then return ag_x_caixa_mov(p_barbearia, d);
      when 'caixa_mov_remover'   then return ag_x_caixa_mov_remover(p_barbearia, d);
      when 'caixa_fechar'        then return ag_x_caixa_fechar(p_barbearia, d);
      when 'venda'               then return ag_x_venda(p_barbearia, d);
      when 'venda_desfazer'      then return ag_x_venda_desfazer(p_barbearia, d);
      when 'relatorio'           then return ag_x_relatorio(p_barbearia, d);
      when 'notificacoes'        then return ag_x_notificacoes(p_barbearia, d);
      when 'wa'                  then return ag_x_wa(p_barbearia, d);
      when 'wa_salvar'           then return ag_x_wa_salvar(p_barbearia, d);
      when 'wa_teste'            then return ag_x_wa_teste(p_barbearia, d);
      when 'wa_conexao'          then return ag_x_wa_conexao(p_barbearia, d);
      when 'wa_dia'              then return ag_x_wa_dia(p_barbearia, d);
      when 'wa_ag'               then return ag_x_wa_ag(p_barbearia, d);
      when 'wa_msg_cancelar'     then return ag_x_wa_msg_cancelar(p_barbearia, d);
      when 'wa_resposta_vista'   then return ag_x_wa_resposta_vista(p_barbearia, d);
      when 'wa_contato'          then return ag_x_wa_contato(p_barbearia, d);
      else return jsonb_build_object('ok', false, 'motivo', 'acao');
    end case;
  exception
    when unique_violation then
      return jsonb_build_object('ok', false, 'motivo', 'ocupado');
    when others then
      if sqlerrm like 'motivo:%' then return jsonb_build_object('ok', false, 'motivo', substr(sqlerrm, 8)); end if;
      return jsonb_build_object('ok', false, 'motivo', 'erro', 'detalhe', sqlerrm);
  end;
end; $$;

-- ---------------------------------------------------------------- permissões
-- a função nova é interna: só o painel (pelo ag_adm) chega nela
revoke all on function ag_x_comanda_salvar(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_adm(uuid, text, text, jsonb) from public;
grant execute on function ag_adm(uuid, text, text, jsonb) to anon, authenticated;
