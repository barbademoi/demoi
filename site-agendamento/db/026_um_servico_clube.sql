-- ============================================================================
-- 026: assinante marca um serviço do clube por horário.
--
--   · Quem tem o plano Cabelo + Barba escolhe Cabelo, Barba ou Cabelo + Barba, nunca
--     dois juntos (dois ou três serviços do clube somam tempo e tomam a agenda).
--     Os adicionais continuam liberados.
--   · No site já era assim: o assinante escolhe um serviço principal e um extra, e um
--     serviço não pode ser do clube e adicional ao mesmo tempo. A regra nova vale para
--     o painel: novo agendamento (ag_x_agendar) e troca de serviços da comanda em
--     aberto (ag_x_comanda_salvar). A finalização (ag_x_finalizar) não muda.
--   · Opção em Configurações (ag_config.clube_um_servico), ligada por padrão.
--     Desligada, o painel volta a deixar marcar mais de um serviço do clube.
--   · Horários que já existem ficam como estão.
--
-- Só mexe no que é do sistema novo (ag_*). Pode rodar de novo.
-- ============================================================================

alter table ag_config add column if not exists clube_um_servico boolean not null default true;

-- painel: novo agendamento. Igual à anterior, mais a regra de um serviço do clube por horário (base: 025_vagas_credito.sql)
create or replace function ag_x_agendar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  c ag_config;
  v_barb uuid := nullif(d->>'barbeiro_id','')::uuid;
  v_data0 date := nullif(d->>'data','')::date;
  v_ini time := nullif(d->>'inicio','')::time;
  v_tel text := btrim(coalesce(d->>'cliente_telefone',''));
  v_chave text := ag_chave(d->>'cliente_telefone');
  v_nome text := btrim(coalesce(d->>'cliente_nome',''));
  v_obs text := nullif(btrim(coalesce(d->>'obs','')),'');
  v_enc boolean := coalesce((d->>'encaixe')::boolean, false);
  v_forcar boolean := coalesce((d->>'forcar')::boolean, false);
  v_atraso_ok boolean := coalesce((d->>'atraso_ok')::boolean, false);
  v_sem int := greatest(coalesce(nullif(d->>'repetir_semanas','')::int, 0), 0);
  v_vezes int := least(greatest(coalesce(nullif(d->>'repetir_vezes','')::int, 1), 1), 52);
  v_servs uuid[]; v_sid uuid; sv ag_servicos; v_ass ag_assinantes; v_plano uuid[];
  v_dur int := 0; v_clube boolean := false; v_nclube int := 0; v_fimm int; v_fim time;
  v_rec uuid; v_dia date; k int; v_ag uuid; v_cnt int; v_mot text; v_enc_k boolean; v_atr jsonb;
  v_criados jsonb := '[]'::jsonb; v_falhas jsonb := '[]'::jsonb; v_membro boolean;
  v_cred numeric := 0; v_usar_cred boolean := coalesce((d->>'usar_credito')::boolean, true);
begin
  select * into c from ag_config where barbearia_id = b;
  if v_barb is null or not exists(select 1 from ag_barbeiros where id = v_barb and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','barbeiro'); end if;
  if v_data0 is null or v_ini is null then return jsonb_build_object('ok',false,'motivo','data'); end if;
  if length(v_chave) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
  select array_agg(x::uuid) into v_servs from jsonb_array_elements_text(coalesce(d->'servicos','[]'::jsonb)) x;
  if v_servs is null or cardinality(v_servs) = 0 then return jsonb_build_object('ok',false,'motivo','servico'); end if;
  foreach v_sid in array v_servs loop
    select * into sv from ag_servicos where id = v_sid and barbearia_id = b;
    if sv.id is null then return jsonb_build_object('ok',false,'motivo','servico'); end if;
    v_dur := v_dur + ag_dur(v_barb, v_sid);
    if sv.is_clube then v_clube := true; v_nclube := v_nclube + 1; end if;
  end loop;
  -- assinante: um serviço do clube por horário (Cabelo, Barba ou Cabelo + Barba); adicionais à vontade
  if v_nclube > 1 and coalesce(c.clube_um_servico, true) then
    return jsonb_build_object('ok',false,'motivo','clube_um_servico'); end if;
  if v_dur <= 0 then v_dur := c.passo_min; end if;
  v_fimm := ag_t2m(v_ini) + v_dur;
  if v_fimm > 1439 then return jsonb_build_object('ok',false,'motivo','fora_expediente'); end if;
  v_fim := ag_m2t(v_fimm);

  if v_clube then
    select * into v_ass from ag_assinantes
     where barbearia_id = b and telefone_chave = ag_titular(b, v_chave) and status in ('ativo','inadimplente') and not excluido
     order by (status = 'ativo') desc
     limit 1;
    if v_ass.id is null then return jsonb_build_object('ok',false,'motivo','sem_plano'); end if;
    if not v_forcar then
      v_plano := ag_plano_servicos(b, v_chave);
      if v_plano is not null and cardinality(v_plano) > 0 then
        foreach v_sid in array v_servs loop
          if (select s2.is_clube from ag_servicos s2 where s2.id = v_sid) and not (v_sid = any(v_plano)) then
            return jsonb_build_object('ok',false,'motivo','plano'); end if;
        end loop;
      end if;
    end if;
    if length(v_nome) < 2 then v_nome := btrim(coalesce(ag_assin_nome(b, v_chave), v_ass.nome, '')); end if;
  end if;
  if length(v_nome) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;

  -- mensalidade em atraso: o painel avisa e só marca depois do "marcar mesmo assim"
  if not v_atraso_ok then
    v_atr := ag_atraso(b, v_chave);
    if v_atr is not null then
      return jsonb_build_object('ok',false,'motivo','inadimplente','atraso',v_atr); end if;
  end if;

  v_membro := ag_membro_desc(b, v_chave);
  if v_sem > 0 and v_vezes > 1 then v_rec := gen_random_uuid(); else v_vezes := 1; end if;

  for k in 0 .. v_vezes - 1 loop
    v_dia := v_data0 + (k * v_sem * 7);
    v_mot := null; v_enc_k := false;
    perform pg_advisory_xact_lock(hashtext(v_barb::text || v_dia::text));
    -- confere sempre; com "Encaixe" o problema de horário é aceito e só então fica marcado como encaixe
    -- vagas a mais contam como horário de trabalho no painel
    v_mot := coalesce(ag_fora(b, v_barb, v_dia, ag_t2m(v_ini), v_fimm, 'painel'),
                      ag_conflito(b, v_barb, v_dia, v_ini, v_fim, null));
    if v_mot is not null and v_enc then v_enc_k := true; v_mot := null; end if;
    if v_mot is null and v_clube and not v_forcar then
      perform pg_advisory_xact_lock(hashtext(b::text || ag_titular(b, v_chave)));
      select count(*) into v_cnt from ag_agendamentos
       where barbearia_id = b and cliente_chave = any(ag_chaves_limite(b, v_chave)) and is_clube and status = 'confirmado'
         and data >= ag_hoje() and data < ag_hoje() + c.clube_janela_dias;
      if v_cnt >= c.clube_limite then v_mot := 'limite_clube'; end if;
    end if;
    if v_mot is null then
      begin
        insert into ag_agendamentos(barbearia_id,barbeiro_id,cliente_nome,cliente_telefone,cliente_chave,data,inicio,fim,
                                    duracao_min,is_clube,origem,obs,encaixe,recorrencia_id)
        values(b,v_barb,v_nome,v_tel,v_chave,v_dia,v_ini,v_fim,v_dur,v_clube,'painel',v_obs,v_enc_k,v_rec)
        returning id into v_ag;
        insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo,is_clube)
        select v_ag, s2.id, s2.nome, ag_dur(v_barb, s2.id),
               ag_preco_m(v_barb, s2.id, v_membro),
               case when s2.is_adicional then 'adicional' else 'principal' end, s2.is_clube
          from unnest(v_servs) with ordinality u(sid, ord) join ag_servicos s2 on s2.id = u.sid
         order by u.ord;
        if v_usar_cred then v_cred := v_cred + ag_cred_usar(b, v_ag); end if;
        v_criados := v_criados || jsonb_build_object('data', v_dia, 'id', v_ag);
      exception when unique_violation then
        v_mot := 'ocupado';
      end;
    end if;
    if v_mot is not null then v_falhas := v_falhas || jsonb_build_object('data', v_dia, 'motivo', v_mot); end if;
  end loop;
  if jsonb_array_length(v_criados) > 0 then perform ag_cliente_upsert(b, v_nome, v_tel); end if;
  return jsonb_build_object('ok', jsonb_array_length(v_criados) > 0, 'criados', v_criados, 'falhas', v_falhas,
                            'credito_usado', v_cred,
                            'motivo', case when jsonb_array_length(v_criados) = 0 then v_falhas->0->>'motivo' end);
end; $$;

-- painel: comanda em aberto. Igual à anterior, mais a regra de um serviço do clube por horário (base: 025_vagas_credito.sql)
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
  v_msgs int := 0; v_nova bigint; v_ini timestamptz; v_membro boolean;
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

  -- assinante: um serviço do clube por horário. Só barra quando um serviço do clube é acrescentado
  -- (num horário antigo com dois, ainda dá para tirar serviço e trocar nome, telefone ou observação)
  if m_srv and v_clube_add and coalesce(c.clube_um_servico, true)
     and (select count(*) from unnest(v_servs) u join ag_servicos s2 on s2.id = u and s2.is_clube) > 1 then
    return jsonb_build_object('ok',false,'motivo','clube_um_servico'); end if;

  -- ------------------------------------------------ clube: telefone novo ou serviço do clube acrescentado
  -- (antes de mexer em qualquer coisa; serviços do clube da lista final pelo cadastro do serviço)
  v_ch := case when m_tel then v_chave else ag.cliente_chave end;
  v_clube := case when m_srv then v_clube_add or exists(select 1 from ag_agendamento_servicos i
                                   where i.agendamento_id = ag.id and i.is_clube and i.servico_id = any(v_servs))
                  else ag.is_clube end;
  if v_clube and (v_chave_mudou or v_clube_add) then
    if not exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = ag_titular(b, v_ch)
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
        perform pg_advisory_xact_lock(hashtext(b::text || ag_titular(b, v_ch)));
        select count(*) into v_cnt from ag_agendamentos x
         where x.barbearia_id = b and x.cliente_chave = any(ag_chaves_limite(b, v_ch)) and x.is_clube and x.status = 'confirmado'
           and x.data >= ag_hoje() and x.data < ag_hoje() + c.clube_janela_dias and not (x.id = any(v_ids));
        if v_cnt >= c.clube_limite then return jsonb_build_object('ok',false,'motivo','limite_clube'); end if;
      end if;
    end if;
  end if;

  if m_srv then
    v_membro := ag_membro_desc(b, v_ch);
    -- daqui em diante, um problema desfaz tudo (raise 'motivo:...': o ag_adm desfaz e devolve o motivo)
    delete from ag_agendamento_servicos x
     using (select i.id, i.servico_id, row_number() over (partition by i.servico_id order by i.id) rn
              from ag_agendamento_servicos i where i.agendamento_id = ag.id and i.servico_id is not null) k
     where x.id = k.id and k.rn > (select count(*) from unnest(v_servs) u where u = k.servico_id);
    insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube)
    select ag.id, s.id, s.nome, ag_dur(ag.barbeiro_id, s.id),
           ag_preco_m(ag.barbeiro_id, s.id, v_membro),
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
      v_conf := coalesce(ag_fora(b, ag.barbeiro_id, ag.data, ag_t2m(ag.fim), v_fimm, 'painel'),
                         ag_conflito(b, ag.barbeiro_id, ag.data, ag.fim, v_fim, ag.id));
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

-- painel: salvar Configurações. Igual à anterior, mais a opção nova (base: 025_vagas_credito.sql)
create or replace function ag_x_config_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_link text := nullif(btrim(coalesce(d->>'clube_link_pagamento','')),'');
  v_ig text := nullif(btrim(coalesce(d->>'instagram','')),'');
  v_wa text := nullif(btrim(coalesce(d->>'whatsapp','')),'');
  v_ptipo text; v_pix text;
begin
  if v_link is not null and ag_link_ok(v_link) is null then
    return jsonb_build_object('ok',false,'motivo','link'); end if;
  if v_ig is not null and ag_instagram_ok(v_ig) is null then
    return jsonb_build_object('ok',false,'motivo','instagram'); end if;
  if v_wa is not null and ag_whatsapp_ok(v_wa) is null then
    return jsonb_build_object('ok',false,'motivo','whatsapp'); end if;
  if d ? 'clube_limite_por' and coalesce(d->>'clube_limite_por', '') not in ('pessoa', 'plano') then
    return jsonb_build_object('ok',false,'motivo','clube_limite_por'); end if;
  if d ? 'receber_mandar' and coalesce(d->>'receber_mandar', '') not in ('link', 'pix', 'os_dois') then
    return jsonb_build_object('ok',false,'motivo','receber_mandar'); end if;
  if d ? 'credito_dias' and coalesce(ag_int(d->>'credito_dias'), 0) not between 1 and 365 then
    return jsonb_build_object('ok',false,'motivo','credito_dias'); end if;
  v_ptipo := case when d ? 'receber_pix_tipo' then nullif(d->>'receber_pix_tipo', '')
                  else (select receber_pix_tipo from ag_config where barbearia_id = b) end;
  if v_ptipo is not null and v_ptipo not in ('cpf', 'cnpj', 'celular', 'email', 'aleatoria') then
    return jsonb_build_object('ok',false,'motivo','pix_tipo'); end if;
  if d ? 'receber_pix_chave' or d ? 'receber_pix_tipo' then
    v_pix := nullif(btrim(coalesce(case when d ? 'receber_pix_chave' then d->>'receber_pix_chave'
               else (select receber_pix_chave from ag_config where barbearia_id = b) end, '')), '');
    if v_pix is not null then
      v_pix := ag_pix_chave_ok(v_ptipo, v_pix);
      if v_pix is null then return jsonb_build_object('ok',false,'motivo','pix_chave'); end if;
    end if;
  end if;
  update ag_config set
    fechamento = coalesce(nullif(d->>'fechamento','')::time, fechamento),
    passo_min = least(greatest(coalesce(nullif(d->>'passo_min','')::int, passo_min), 5), 120),
    clube_limite = greatest(coalesce(nullif(d->>'clube_limite','')::int, clube_limite), 0),
    clube_janela_dias = greatest(coalesce(nullif(d->>'clube_janela_dias','')::int, clube_janela_dias), 1),
    antecedencia_min = greatest(coalesce(nullif(d->>'antecedencia_min','')::int, antecedencia_min), 0),
    cancelar_antecedencia_min = greatest(coalesce(nullif(d->>'cancelar_antecedencia_min','')::int, cancelar_antecedencia_min), 0),
    remarcar_antecedencia_min = greatest(coalesce(nullif(d->>'remarcar_antecedencia_min','')::int, remarcar_antecedencia_min), 0),
    cancel_em_cima_min = least(greatest(coalesce(nullif(d->>'cancel_em_cima_min','')::int, cancel_em_cima_min), 0), 10080),
    fila_ativa = coalesce((d->>'fila_ativa')::boolean, fila_ativa),
    fila_limite_dia = least(greatest(coalesce(nullif(d->>'fila_limite_dia','')::int, fila_limite_dia), 1), 50),
    dias_a_frente = least(greatest(coalesce(nullif(d->>'dias_a_frente','')::int, dias_a_frente), 1), 120),
    comissao_desconta_taxa = coalesce((d->>'comissao_desconta_taxa')::boolean, comissao_desconta_taxa),
    barbearia_nome = coalesce(nullif(btrim(coalesce(d->>'barbearia_nome','')),''), barbearia_nome),
    clube_link_pagamento = case when d ? 'clube_link_pagamento' then ag_link_ok(v_link) else clube_link_pagamento end,
    atraso_site = coalesce((d->>'atraso_site')::boolean, atraso_site),
    atraso_dias_max = least(greatest(coalesce(nullif(d->>'atraso_dias_max','')::int, atraso_dias_max), 0), 365),
    instagram = case when d ? 'instagram' then ag_instagram_ok(v_ig) else instagram end,
    whatsapp = case when d ? 'whatsapp' then ag_whatsapp_ok(v_wa) else whatsapp end,
    desconto_clube_atraso = coalesce((d->>'desconto_clube_atraso')::boolean, desconto_clube_atraso),
    credito_ativo = coalesce((d->>'credito_ativo')::boolean, credito_ativo),
    credito_dias = coalesce(ag_int(d->>'credito_dias'), credito_dias),
    clube_limite_por = coalesce(nullif(d->>'clube_limite_por', ''), clube_limite_por),
    clube_um_servico = coalesce((d->>'clube_um_servico')::boolean, clube_um_servico),
    receber_pix_tipo = case when d ? 'receber_pix_tipo' then v_ptipo else receber_pix_tipo end,
    receber_pix_chave = case when d ? 'receber_pix_chave' or d ? 'receber_pix_tipo' then v_pix else receber_pix_chave end,
    receber_pix_nome = case when d ? 'receber_pix_nome'
                         then left(nullif(btrim(coalesce(d->>'receber_pix_nome', '')), ''), 25) else receber_pix_nome end,
    receber_pix_cidade = case when d ? 'receber_pix_cidade'
                           then left(nullif(btrim(coalesce(d->>'receber_pix_cidade', '')), ''), 15) else receber_pix_cidade end,
    receber_texto = case when d ? 'receber_texto'
                      then left(nullif(btrim(coalesce(d->>'receber_texto', '')), ''), 1500) else receber_texto end,
    receber_mandar = coalesce(nullif(d->>'receber_mandar', ''), receber_mandar),
    atualizado_em = now()
  where barbearia_id = b;
  return jsonb_build_object('ok', true);
end; $$;
