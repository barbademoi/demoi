-- 067: liberar mais horários do clube para um assinante (pai e filhos que usam o mesmo número).
--  * ag_assinantes.limite_clube: quantos horários do clube ESTE contrato pode ter marcados por vez; vazio = o limite geral.
--  * ag_clube_lim é a conta única do limite: site, Meus horários, painel e comanda passam a usar ela no lugar de ag_config.clube_limite.
--  * Com limite próprio, o site pergunta para quem é o horário e a agenda mostra "Pedro (Jean)". Sem limite próprio, nada muda.
-- As funções são as últimas de cada uma, com as linhas marcadas "067". Pode rodar de novo.

alter table ag_assinantes add column if not exists limite_clube integer;

-- o limite próprio vale para o telefone do titular; para os outros telefones do plano, só quando o limite é somado por plano
create or replace function ag_clube_lim_proprio(p_b uuid, p_chave text) returns int
language sql stable set search_path = public as $$
  select a.limite_clube from ag_assinantes a
   where a.barbearia_id = p_b and a.telefone_chave = ag_titular(p_b, p_chave) and not a.excluido and a.status in ('ativo', 'inadimplente')
     and (a.telefone_chave = p_chave or (select c.clube_limite_por from ag_config c where c.barbearia_id = p_b) = 'plano')
   limit 1 $$;
create or replace function ag_clube_lim(p_b uuid, p_chave text) returns int
language sql stable set search_path = public as $$
  select coalesce(ag_clube_lim_proprio(p_b, p_chave), (select c.clube_limite from ag_config c where c.barbearia_id = p_b), 2) $$;

create or replace function ag_agendar(
  p_barbearia uuid, p_barbeiro uuid, p_data date, p_inicio time,
  p_cliente_nome text, p_cliente_telefone text,
  p_servico_id uuid, p_adicional_id uuid, p_pagamento text)
returns json language plpgsql security definer set search_path = public as $$
declare
  c ag_config; v_chave text := ag_chave(p_cliente_telefone);
  v_sp ag_servicos; v_sa ag_servicos; v_ass ag_assinantes;
  v_dur int; v_fimm int; v_fim time; v_ag uuid; v_cnt int; v_conf text; v_plano uuid[]; v_cred numeric := 0;
  v_nome text := btrim(coalesce(p_cliente_nome,''));
  v_agora timestamp := ag_agora(); v_hoje date := ag_agora()::date;
  v_atr jsonb; v_obs text; v_membro boolean;
  v_lim int; v_lp int; v_max int; v_tit text; v_para text;   -- 067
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
  -- o horário de trabalho (com as vagas a mais) é conferido depois de saber se é do clube
  if v_fimm > 1440 then return json_build_object('ok',false,'motivo','fora_expediente'); end if;
  v_fim := ag_m2t(v_fimm);

  -- assinante (em dia ou com a mensalidade atrasada)
  select * into v_ass from ag_assinantes
   where barbearia_id = p_barbearia and telefone_chave = ag_titular(p_barbearia, v_chave)
     and status in ('ativo','inadimplente') and not excluido
   order by (status = 'ativo') desc
   limit 1;
  if v_ass.id is not null then
    v_atr := ag_atraso(p_barbearia, v_chave);
    if v_atr is not null then
      if not ag_atraso_site(p_barbearia, v_atr) then
        return json_build_object('ok',false,'motivo','inadimplente'); end if;
      v_obs := 'Mensalidade em atraso' || case p_pagamento when 'agora' then ': escolheu pagar pelo link'
                                                         when 'barbearia' then ': vai pagar na barbearia'
                                                         else '' end;
    end if;
  end if;
  if v_sp.is_clube then
    if v_ass.id is null then return json_build_object('ok',false,'motivo','sem_plano'); end if;
    v_plano := ag_plano_servicos(p_barbearia, v_chave);
    if v_plano is not null and cardinality(v_plano) > 0 and not (v_sp.id = any(v_plano)) then
      return json_build_object('ok',false,'motivo','plano'); end if;
    if length(btrim(coalesce(ag_assin_nome(p_barbearia, v_chave), ''))) >= 2 then v_nome := btrim(ag_assin_nome(p_barbearia, v_chave));
    elsif length(btrim(coalesce(v_ass.nome,''))) >= 2 then v_nome := btrim(v_ass.nome); end if;
  end if;
  -- 067: contrato com limite próprio (pai e filhos no mesmo número): o horário leva o nome de quem vem, "Pedro (Jean)"
  v_tit := v_nome;
  if v_ass.id is not null then
    v_lim := ag_clube_lim(p_barbearia, v_chave); v_lp := ag_clube_lim_proprio(p_barbearia, v_chave);
    if v_lp is not null then
      v_tit := coalesce(nullif(btrim(coalesce(ag_assin_nome(p_barbearia, v_chave), v_ass.nome, '')), ''), v_nome);
      v_para := btrim(left(regexp_replace(regexp_replace(coalesce(p_cliente_nome, ''), '[^[:alpha:] .''-]', '', 'g'), '\s+', ' ', 'g'), 40));
      if length(v_para) >= 2 and lower(v_para) not in (lower(v_tit), lower(split_part(v_tit, ' ', 1)), 'cliente clube') then
        v_nome := v_para || ' (' || split_part(v_tit, ' ', 1) || ')';
      else v_nome := v_tit; end if;
    end if;
  end if;
  if length(v_nome) < 2 then return json_build_object('ok',false,'motivo','nome'); end if;
  -- 065: um telefone (ou um aparelho) não enche a agenda sozinho
  if c.site_max_por_telefone > 0 then
    perform pg_advisory_xact_lock(hashtext('ag_site_fone|' || p_barbearia::text || v_chave));
    select count(*) into v_cnt from ag_agendamentos
     where barbearia_id = p_barbearia and cliente_chave = v_chave and origem = 'site' and status = 'confirmado'
       and (data + fim) > v_agora;
    -- 067: quem tem limite próprio ganha espaço na mesma proporção
    v_max := greatest(c.site_max_por_telefone, ceil(c.site_max_por_telefone * coalesce(v_lp, 0)::numeric / greatest(c.clube_limite, 1))::int);
    if v_cnt >= v_max then
      return json_build_object('ok',false,'motivo','limite_telefone','limite',v_max); end if;
  end if;
  if c.site_protecao and not ag_uso_ok(p_barbearia, 'marcar', 30, false) then
    return json_build_object('ok',false,'motivo','limite_aparelho'); end if;
  v_membro := ag_membro_desc(p_barbearia, v_chave);
  v_conf := ag_fora(p_barbearia, p_barbeiro, p_data, ag_t2m(p_inicio), v_fimm,
                    case when v_sp.is_clube or v_ass.id is not null then 'site' else 'avulso' end);
  if v_conf is not null then return json_build_object('ok',false,'motivo',v_conf); end if;

  -- serializa reservas do mesmo barbeiro/dia (e do mesmo cliente do clube)
  perform pg_advisory_xact_lock(hashtext(p_barbeiro::text || p_data::text));
  if v_sp.is_clube then
    perform pg_advisory_xact_lock(hashtext(p_barbearia::text || ag_titular(p_barbearia, v_chave)));
    select count(*) into v_cnt from ag_agendamentos
     where barbearia_id = p_barbearia and cliente_chave = any(ag_chaves_limite(p_barbearia, v_chave))
       and is_clube and status = 'confirmado'
       and data >= v_hoje and data < v_hoje + c.clube_janela_dias;
    if v_cnt >= v_lim then   -- 067
      return json_build_object('ok',false,'motivo','limite_clube','limite',v_lim); end if;
  end if;
  v_conf := ag_conflito(p_barbearia, p_barbeiro, p_data, p_inicio, v_fim, null);
  if v_conf is not null then return json_build_object('ok',false,'motivo',v_conf); end if;

  begin
    insert into ag_agendamentos(barbearia_id,barbeiro_id,cliente_nome,cliente_telefone,cliente_chave,data,inicio,fim,duracao_min,is_clube,origem,obs)
    values(p_barbearia,p_barbeiro,v_nome,p_cliente_telefone,v_chave,p_data,p_inicio,v_fim,v_dur,v_sp.is_clube,'site',v_obs)
    returning id into v_ag;
  exception when unique_violation then
    return json_build_object('ok',false,'motivo','ocupado');
  end;
  insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo,is_clube)
  values(v_ag, v_sp.id, v_sp.nome, ag_dur(p_barbeiro, v_sp.id),
         ag_preco_p(p_barbearia, p_barbeiro, v_sp.id, v_membro, p_data, p_inicio), 'principal', v_sp.is_clube);
  if v_sa.id is not null then
    insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo,is_clube)
    values(v_ag, v_sa.id, v_sa.nome, ag_dur(p_barbeiro, v_sa.id), ag_preco_p(p_barbearia, p_barbeiro, v_sa.id, v_membro, p_data, p_inicio), 'adicional', false);
  end if;
  perform ag_cliente_upsert(p_barbearia, v_tit, p_cliente_telefone);   -- 067: o cadastro fica no nome do titular
  v_cred := ag_cred_usar(p_barbearia, v_ag);
  if c.site_protecao then perform ag_uso_ok(p_barbearia, 'marcar', 30, true); end if;   -- 065: só conta o que foi marcado
  return json_build_object('ok', true, 'id', v_ag,
    'inicio', to_char(p_inicio,'HH24:MI'), 'fim', to_char(v_fim,'HH24:MI'), 'duracao', v_dur,
    'credito_usado', v_cred);
end; $$;

create or replace function ag_reconhecer(p_barbearia uuid, p_telefone text)
returns json language plpgsql security definer set search_path = public as $$
declare v_ch text := ag_chave(p_telefone); a ag_assinantes; p ag_planos; v_atr jsonb;
        v_on boolean; v_itens jsonb := '[]'::jsonb; c ag_config; v_cnt int;
        v_lim int := ag_clube_lim(p_barbearia, v_ch);   -- 067
begin
  -- 065: um aparelho não fica consultando número por número para descobrir quem é do clube
  if coalesce((select g.site_protecao from ag_config g where g.barbearia_id = p_barbearia), true)
     and not ag_uso_ok(p_barbearia, 'consulta', 120, true) then
    return json_build_object('assinante', false, 'limite', true); end if;
  select * into a from ag_assinantes
   where barbearia_id = p_barbearia and telefone_chave = ag_titular(p_barbearia, v_ch)
     and status in ('ativo','inadimplente') and not excluido
   order by (status = 'ativo') desc
   limit 1;
  if a.id is null then return json_build_object('assinante', false, 'credito', ag_cred_info(p_barbearia, v_ch)); end if;
  select * into p from ag_planos
   where barbearia_id = p_barbearia and ativo
     and (id = a.plano_id or (a.plano_id is null and lower(btrim(nome)) = lower(btrim(a.plano))))
   limit 1;
  v_atr := ag_atraso(p_barbearia, v_ch);
  v_on := ag_pag_clube_on(p_barbearia, v_ch);
  select * into c from ag_config where barbearia_id = p_barbearia;
  -- a mesma conta do ag_agendar (horários do clube confirmados na janela)
  select count(*) into v_cnt from ag_agendamentos
   where barbearia_id = p_barbearia and cliente_chave = any(ag_chaves_limite(p_barbearia, v_ch))
     and is_clube and status = 'confirmado'
     and data >= ag_hoje() and data < ag_hoje() + coalesce(c.clube_janela_dias, 7);
  if v_on then v_itens := ag_pag_itens(p_barbearia, v_ch); end if;
  return json_build_object('assinante', true,
    'nome', split_part(btrim(coalesce(ag_assin_nome(p_barbearia, v_ch), a.nome, '')), ' ', 1),
    'plano', coalesce(p.nome, a.plano),
    'servicos', case when p.id is not null and cardinality(p.servicos) > 0 then to_json(p.servicos) end,
    'desconto', ag_membro_desc(p_barbearia, v_ch),
    'limite', v_lim,
    'no_limite', v_cnt >= v_lim,
    'varios', ag_clube_lim_proprio(p_barbearia, v_ch) is not null,   -- 067: o site pergunta para quem é o horário
    'credito', ag_cred_info(p_barbearia, v_ch),
    'atraso', case when v_atr is not null then json_build_object(
        'vencimento',   v_atr->>'vencimento',
        'mensal',       v_atr->>'recorrencia' = 'mensal',
        'pode_agendar', ag_atraso_site(p_barbearia, v_atr),
        'link',         ag_link_estatico(p_barbearia, v_ch),
        'online',       v_on and jsonb_array_length(v_itens) > 0) end,
    -- mensalidade que dá para pagar online agora (vencida ou vencendo)
    'cobranca', case when v_on and jsonb_array_length(v_itens) > 0 then json_build_object(
        'qtd',        jsonb_array_length(v_itens),
        'valor',      (select sum((e->>'valor')::numeric) from jsonb_array_elements(v_itens) e),
        'vencimento', v_itens->0->>'vencimento',
        'vencida',    (v_itens->0->>'vencimento')::date < ag_hoje()) end);
end; $$;

create or replace function ag_cli_dados(p_barbearia uuid, p_token text) returns json
language plpgsql security definer set search_path = public as $$
declare c ag_config; s ag_cli_sessoes; v_agora timestamp := ag_agora(); v_tel text; v_nome text;
        v_rec json; v_prox jsonb; v_hist jsonb;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or not c.cliente_area then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  s := ag_cli_sessao(p_barbearia, p_token);
  if s.id is null then return json_build_object('ok', false, 'motivo', 'sessao'); end if;

  select k.telefone, nullif(btrim(k.nome), '') into v_tel, v_nome
    from ag_clientes k where k.barbearia_id = p_barbearia and k.chave = s.chave;
  if v_nome is null or v_tel is null then
    select coalesce(v_tel, a.cliente_telefone), coalesce(v_nome, nullif(btrim(a.cliente_nome), ''))
      into v_tel, v_nome
      from ag_agendamentos a where a.barbearia_id = p_barbearia and a.cliente_chave = s.chave
     order by a.criado_em desc limit 1;
  end if;
  if v_nome is null or v_tel is null then
    select coalesce(v_tel, x.telefone), coalesce(v_nome, nullif(btrim(x.nome), '')) into v_tel, v_nome
      from ag_assinantes x where x.barbearia_id = p_barbearia and x.telefone_chave = s.chave and not x.excluido
     order by (x.status = 'ativo') desc limit 1;
  end if;
  if v_nome is null or v_tel is null then
    select coalesce(v_tel, f.telefone), coalesce(v_nome, nullif(btrim(f.nome), '')) into v_tel, v_nome
      from ag_assinante_fones f where f.barbearia_id = p_barbearia and f.telefone_chave = s.chave;
  end if;
  v_tel := coalesce(regexp_replace(coalesce(v_tel, ''), '\D', '', 'g'), '');
  if length(v_tel) in (12, 13) and left(v_tel, 2) = '55' then v_tel := substr(v_tel, 3); end if;
  if length(v_tel) not in (10, 11) then v_tel := s.chave; end if;
  v_rec := ag_reconhecer(p_barbearia, v_tel);

  select coalesce(jsonb_agg(x.j order by x.data, x.inicio), '[]'::jsonb) into v_prox from (
    select a.data, a.inicio, jsonb_build_object(
      'id', a.id, 'data', a.data, 'inicio', to_char(a.inicio, 'HH24:MI'), 'fim', to_char(a.fim, 'HH24:MI'),
      'duracao', a.duracao_min,
      'barbeiro_id', a.barbeiro_id, 'barbeiro', coalesce(ag_n_barb(a.barbeiro_id), ''),
      'servicos', coalesce(ag_n_servicos(a.id), ''),
      'clube', a.is_clube,
      'para', case when ag_clube_lim_proprio(p_barbearia, s.chave) is not null then btrim(regexp_replace(a.cliente_nome, '\s*\([^)]*\)\s*$', '')) end,   -- 067
      'valor', (select coalesce(sum(i.preco), 0) from ag_agendamento_servicos i where i.agendamento_id = a.id and not i.is_clube),
      'pago', (select coalesce(sum(p.valor), 0) from ag_pagamentos p where p.agendamento_id = a.id),
      'credito_usado', a.credito_usado,
      'cancelar', ag_cli_pode(a, c, 'cancelar'),
      'remarcar', ag_cli_pode(a, c, 'remarcar'),
      'pode_com', ag_cli_barbs(a)) as j
      from ag_agendamentos a
     where a.barbearia_id = p_barbearia and a.cliente_chave = s.chave and a.status = 'confirmado'
       and (a.data + a.fim) > v_agora
     order by a.data, a.inicio limit 20) x;

  select coalesce(jsonb_agg(x.j order by x.data desc, x.inicio desc), '[]'::jsonb) into v_hist from (
    select a.data, a.inicio, jsonb_build_object(
      'data', a.data, 'inicio', to_char(a.inicio, 'HH24:MI'),
      'barbeiro', coalesce(ag_n_barb(a.barbeiro_id), ''), 'servicos', coalesce(ag_n_servicos(a.id), '')) as j
      from ag_agendamentos a
     where a.barbearia_id = p_barbearia and a.cliente_chave = s.chave
       and (a.status = 'concluido' or (a.status = 'confirmado' and (a.data + a.fim) <= v_agora))
     order by a.data desc, a.inicio desc limit 6) x;

  return json_build_object('ok', true,
    'nome', coalesce(v_nome, ''),
    'telefone', v_tel,
    'regras', json_build_object(
      'cancelar', c.cliente_cancelar, 'remarcar', c.cliente_remarcar,
      'cancelar_min', c.cancelar_antecedencia_min, 'remarcar_min', c.remarcar_antecedencia_min,
      'remarcar_max', greatest(c.cliente_remarcar_max, 1)),
    'proximos', v_prox,
    'historico', v_hist,
    'credito', ag_cred_info(p_barbearia, s.chave),
    'a_receber', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', a.id, 'data', a.data, 'servicos', coalesce(ag_n_servicos(a.id), ''),
        'barbeiro', coalesce(ag_n_barb(a.barbeiro_id), ''), 'valor', a.a_receber) order by a.data), '[]'::jsonb)
        from ag_agendamentos a where a.barbearia_id = p_barbearia and a.cliente_chave = s.chave
         and a.status = 'concluido' and a.a_receber > 0),
    'pagar_online', ag_pag_on(p_barbearia),
    'clube', case when coalesce((v_rec->>'assinante')::boolean, false) then json_build_object(
        'plano', v_rec->'plano', 'atraso', v_rec->'atraso', 'cobranca', v_rec->'cobranca') end);
end; $$;

create or replace function ag_cli_remarcar(p_barbearia uuid, p_token text, p_id uuid, p_barbeiro uuid, p_data date, p_inicio time)
returns json language plpgsql security definer set search_path = public as $$
declare c ag_config; s ag_cli_sessoes; a ag_agendamentos; v_mot text; v_dur int; v_hoje date := ag_hoje();
        v_cnt int; r jsonb; n ag_agendamentos;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or not c.cliente_area then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  s := ag_cli_sessao(p_barbearia, p_token);
  if s.id is null then return json_build_object('ok', false, 'motivo', 'sessao'); end if;
  if p_data is null or p_inicio is null then return json_build_object('ok', false, 'motivo', 'data'); end if;
  select * into a from ag_agendamentos where id = p_id and barbearia_id = p_barbearia and cliente_chave = s.chave for update;
  if a.id is null then return json_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  v_mot := ag_cli_pode(a, c, 'remarcar');
  if v_mot is not null then return json_build_object('ok', false, 'motivo', v_mot); end if;
  if (p_barbeiro, p_data, p_inicio) = (a.barbeiro_id, a.data, a.inicio) then
    return json_build_object('ok', false, 'motivo', 'igual'); end if;
  if not (ag_cli_barbs(a) ? coalesce(p_barbeiro::text, '')) then return json_build_object('ok', false, 'motivo', 'barbeiro'); end if;
  if p_data < v_hoje or p_data > v_hoje + c.dias_a_frente then return json_build_object('ok', false, 'motivo', 'data'); end if;
  if (p_data + p_inicio) < ag_agora() + make_interval(mins => coalesce(c.antecedencia_min, 0)) then
    return json_build_object('ok', false, 'motivo', 'passado'); end if;
  v_dur := ag_cli_dur(a.id, p_barbeiro);
  perform pg_advisory_xact_lock(hashtext(p_barbeiro::text || p_data::text));
  if not exists(select 1 from ag_cli_livres(p_barbearia, p_barbeiro, p_data, v_dur, a.id) h
                 where h = to_char(p_inicio, 'HH24:MI')) then
    return json_build_object('ok', false, 'motivo', coalesce(
      ag_conflito(p_barbearia, p_barbeiro, p_data, p_inicio, ag_m2t(least(ag_t2m(p_inicio) + v_dur, 1439)), a.id), 'indisponivel'));
  end if;
  -- clube: trazer o horário para dentro do período não pode passar do limite
  if a.is_clube and p_data < v_hoje + c.clube_janela_dias
     and not (a.data >= v_hoje and a.data < v_hoje + c.clube_janela_dias) then
    perform pg_advisory_xact_lock(hashtext(p_barbearia::text || ag_titular(p_barbearia, a.cliente_chave)));
    select count(*) into v_cnt from ag_agendamentos
     where barbearia_id = p_barbearia and cliente_chave = any(ag_chaves_limite(p_barbearia, a.cliente_chave))
       and is_clube and status = 'confirmado'
       and id <> a.id and data >= v_hoje and data < v_hoje + c.clube_janela_dias;
    if v_cnt >= ag_clube_lim(p_barbearia, a.cliente_chave) then   -- 067
      return json_build_object('ok', false, 'motivo', 'limite_clube', 'limite', ag_clube_lim(p_barbearia, a.cliente_chave)); end if;
  end if;
  r := ag_x_remarcar(p_barbearia, jsonb_build_object('id', a.id, 'barbeiro_id', p_barbeiro, 'data', p_data,
                                                     'inicio', to_char(p_inicio, 'HH24:MI')));
  if not coalesce((r->>'ok')::boolean, false) then return r::json; end if;
  update ag_agendamentos set remarcacoes_site = coalesce(remarcacoes_site, 0) + 1 where id = a.id
  returning * into n;
  return json_build_object('ok', true, 'id', n.id, 'data', n.data, 'inicio', to_char(n.inicio, 'HH24:MI'),
                           'fim', to_char(n.fim, 'HH24:MI'), 'barbeiro', coalesce(ag_n_barb(n.barbeiro_id), ''),
                           'preco_antes', r->'preco_antes', 'preco', r->'preco');
end; $$;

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
  v_sem_tel boolean := false;   -- 042: cliente sem telefone
begin
  select * into c from ag_config where barbearia_id = b;
  if v_barb is null or not exists(select 1 from ag_barbeiros where id = v_barb and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','barbeiro'); end if;
  if v_data0 is null or v_ini is null then return jsonb_build_object('ok',false,'motivo','data'); end if;
  -- 042: cliente sem telefone (só pelo painel): o campo vem vazio. Cada um fica com uma chave própria, que não
  -- é telefone, para nada dele se misturar com o de outro cliente (crédito, histórico, limite, mensagens).
  if regexp_replace(v_tel, '\D', '', 'g') = '' then
    if not coalesce(c.agendar_sem_telefone, true) then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
    v_sem_tel := true; v_tel := ''; v_chave := 'sem:' || gen_random_uuid();
  elsif length(v_chave) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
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

  -- 042: serviço do clube precisa do telefone do assinante
  if v_clube and v_sem_tel then return jsonb_build_object('ok',false,'motivo','clube_telefone'); end if;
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
      if v_cnt >= ag_clube_lim(b, v_chave) then   /* 067 */ v_mot := 'limite_clube'; end if;
    end if;
    if v_mot is null then
      begin
        insert into ag_agendamentos(barbearia_id,barbeiro_id,cliente_nome,cliente_telefone,cliente_chave,data,inicio,fim,
                                    duracao_min,is_clube,origem,obs,encaixe,recorrencia_id)
        values(b,v_barb,v_nome,v_tel,v_chave,v_dia,v_ini,v_fim,v_dur,v_clube,'painel',v_obs,v_enc_k,v_rec)
        returning id into v_ag;
        insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo,is_clube)
        select v_ag, s2.id, s2.nome, ag_dur(v_barb, s2.id),
               ag_preco_p(b, v_barb, s2.id, v_membro, v_dia, v_ini),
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
  m_tempo boolean := false; v_tm int; v_soma0 int; v_soma int; v_auto int; v_man boolean;   -- 041: tempo na agenda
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
    if regexp_replace(v_tel, '\D', '', 'g') = '' then
      -- 042: campo vazio = cliente sem telefone. A chave dele não é telefone e é só deste horário (ou da série).
      if ag.cliente_telefone <> '' and not coalesce(c.agendar_sem_telefone, true) then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
      v_tel := '';
      v_chave := case when ag.cliente_telefone = '' then ag.cliente_chave else 'sem:' || gen_random_uuid() end;
    else
      v_chave := ag_chave(v_tel);
      if length(coalesce(v_chave,'')) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
    end if;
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
  -- 041: tempo que o horário ocupa na agenda, em minutos. Vazio = voltar ao tempo dos serviços.
  if d ? 'tempo_min' then
    if jsonb_typeof(d->'tempo_min') = 'null' or btrim(coalesce(d->>'tempo_min','')) = '' then
      m_tempo := ag.tempo_manual;
    else
      if d->>'tempo_min' !~ '^\d{1,3}$' then return jsonb_build_object('ok',false,'motivo','tempo'); end if;
      v_tm := (d->>'tempo_min')::int;
      if v_tm < 5 or v_tm > 720 or v_tm % 5 <> 0 then return jsonb_build_object('ok',false,'motivo','tempo'); end if;
      m_tempo := v_tm is distinct from ag.duracao_min;
    end if;
  end if;

  if not (m_nome or m_tel or m_srv or m_obs or m_tempo) then return jsonb_build_object('ok', true, 'mudou', false); end if;
  -- nome, telefone, serviços e tempo só na comanda em aberto
  if (m_nome or m_tel or m_srv or m_tempo) and ag.status <> 'confirmado' then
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
  -- 042: serviço do clube precisa do telefone do assinante
  if v_clube and (v_chave_mudou or v_clube_add) and left(v_ch, 4) = 'sem:' then
    return jsonb_build_object('ok',false,'motivo','clube_telefone'); end if;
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
        if v_cnt >= ag_clube_lim(b, v_ch) then   /* 067 */ return jsonb_build_object('ok',false,'motivo','limite_clube'); end if;
      end if;
    end if;
  end if;

  -- 041: tempo dos serviços antes da troca (o ajuste feito à mão acompanha o que entrar ou sair)
  select coalesce(sum(i.duracao_min), 0)::int into v_soma0 from ag_agendamento_servicos i where i.agendamento_id = ag.id;
  if m_srv then
    v_membro := ag_membro_desc(b, v_ch);
    -- daqui em diante, um problema desfaz tudo (raise 'motivo:...': o ag_adm desfaz e devolve o motivo)
    delete from ag_agendamento_servicos x
     using (select i.id, i.servico_id, row_number() over (partition by i.servico_id order by i.id) rn
              from ag_agendamento_servicos i where i.agendamento_id = ag.id and i.servico_id is not null) k
     where x.id = k.id and k.rn > (select count(*) from unnest(v_servs) u where u = k.servico_id);
    insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube)
    select ag.id, s.id, s.nome, ag_dur(ag.barbeiro_id, s.id),
           ag_preco_p(b, ag.barbeiro_id, s.id, v_membro, ag.data, ag.inicio),
           case when s.is_adicional then 'adicional' else 'principal' end, s.is_clube
      from (select u, count(*)::int n from unnest(v_servs) u group by u) q
      join ag_servicos s on s.id = q.u and s.barbearia_id = b
      cross join lateral generate_series(1, q.n - (select count(*)::int from ag_agendamento_servicos i
                                                    where i.agendamento_id = ag.id and i.servico_id = q.u)) g;
  end if;

  -- ------------------------------------------------ tempo na agenda (serviços trocados ou tempo ajustado à mão)
  if m_srv or m_tempo then
    select coalesce(sum(i.duracao_min), 0)::int, coalesce(bool_or(i.is_clube), false)
      into v_soma, v_clube from ag_agendamento_servicos i where i.agendamento_id = ag.id;
    v_auto := case when v_soma <= 0 then c.passo_min else v_soma end;   -- o tempo dos serviços
    v_dur := case when m_tempo and v_tm is not null then v_tm                                   -- 041: digitado agora
                  when not m_tempo and ag.tempo_manual then ag.duracao_min + (v_soma - v_soma0)  -- 041: já ajustado, acompanha a troca
                  else v_auto end;
    if v_dur <= 0 then v_dur := c.passo_min; end if;
    v_man := v_dur <> v_auto;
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
    update ag_agendamentos set fim = v_fim, duracao_min = v_dur, tempo_manual = v_man,
           is_clube = case when m_srv then v_clube else is_clube end,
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
         and not ag_wa_pular(w, a2)   -- 051: horário que não recebe avisos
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
    'fim', case when m_srv or m_tempo then to_char(v_fim, 'HH24:MI') end,
    'encaixe', case when m_srv or m_tempo then ag.encaixe or v_conf is not null end,
    'tempo_min', case when m_srv or m_tempo then v_dur end,
    'tempo_manual', case when m_srv or m_tempo then v_man end);
end; $$;

create or replace function ag_x_assinante(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_ch text := nullif(d->>'chave',''); a record; v_chs text[]; v_hoje date := ag_hoje(); v_agora timestamp := ag_agora();
  v_de date := coalesce(ag_cob_data(d->>'de'), ag_mes(ag_hoje()));
  v_ate date := coalesce(ag_cob_data(d->>'ate'), (ag_mes(ag_hoje()) + interval '1 month' - interval '1 day')::date);
  v_uso jsonb; v_serv jsonb; v_cob jsonb; v_at jsonb; v_receb numeric; v_prev numeric; v_min numeric; v_feitas int;
  v_pad boolean := ag_clube_horas_padrao(b);   -- 048
begin
  if v_ate < v_de or v_ate - v_de > 731 then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  select s.*, coalesce(p.nome, s.plano) plano_nome, p.preco plano_preco into a
    from ag_assinantes s left join ag_planos p on p.id = s.plano_id
   where s.barbearia_id = b and s.telefone_chave = v_ch and not s.excluido;
  if not found then return jsonb_build_object('ok',false,'motivo','assinante'); end if;
  v_chs := ag_chaves_plano(b, v_ch);

  with g as (
    select g.id, g.data, sum(ag_clube_min(v_pad, i.duracao_min, sv.duracao_min)) mins   -- 048
      from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
      left join ag_servicos sv on sv.id = i.servico_id
     where g.barbearia_id = b and g.cliente_chave = any(v_chs) and g.data between v_de and v_ate and i.is_clube
       and not (v_pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))
       and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
     group by g.id, g.data
  ), gap as (
    select x.data - lag(x.data) over (order by x.data) dias from (select distinct data from g) x
  )
  select jsonb_build_object('minutos', coalesce(sum(g.mins), 0), 'atendimentos', count(*),
           'retorno_dias', (select round(avg(gap.dias)::numeric, 1) from gap where gap.dias is not null))
    into v_uso from g;
  v_min := (v_uso->>'minutos')::numeric;
  select coalesce(sum(r.valor), 0) into v_receb from ag_clube_receb r
   where r.barbearia_id = b and r.assinante_chave = v_ch and r.data between v_de and v_ate;
  select coalesce(sum(c.valor), 0) into v_prev from ag_cob_ciclos(b, v_de, v_ate, v_ch) c where c.status <> 'cancelada';
  v_uso := v_uso || jsonb_build_object('recebido', v_receb, 'previsto', v_prev,
    'valor_hora', case when v_min > 0 then round(v_receb / (v_min / 60.0), 2) else 0 end,
    'valor_hora_previsto', case when v_min > 0 then round(v_prev / (v_min / 60.0), 2) else 0 end,
    'semanas', greatest(1, round((v_ate - v_de + 1) / 7.0, 1)));

  select coalesce(jsonb_agg(jsonb_build_object('nome', z.nome, 'qtd', z.n) order by z.n desc, z.nome), '[]'::jsonb) into v_serv
    from (select i.nome, count(*) n from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
           where g.barbearia_id = b and g.cliente_chave = any(v_chs) and g.data between v_de and v_ate and i.is_clube
             and not (v_pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))   -- 048
             and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
           group by i.nome) z;

  -- cobranças: até 2 anos para trás e os próximos 2 meses
  select coalesce(jsonb_agg(to_jsonb(z) order by z.vencimento desc), '[]'::jsonb) into v_cob
    from (select * from ag_cob_ciclos(b, greatest(coalesce(a.desde, v_hoje), v_hoje - 730), v_hoje + 62, v_ch) c
           order by c.vencimento desc limit 40) z;
  select count(*) into v_feitas from ag_cob_ciclos(b, coalesce(a.desde, v_hoje), v_hoje, v_ch) c where c.tipo = 'mensalidade';

  select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'data', z.data, 'inicio', to_char(z.inicio, 'HH24:MI'),
           'fim', to_char(z.fim, 'HH24:MI'), 'status', z.status, 'is_clube', z.is_clube, 'barbeiro', z.barbeiro, 'servicos', z.servicos, 'cliente', z.cliente)
           order by z.data desc, z.inicio desc), '[]'::jsonb) into v_at
    from (select g.id, g.data, g.inicio, g.fim, g.status, g.is_clube, coalesce(br.apelido, br.nome) barbeiro,
                 g.cliente_nome cliente,
                 (select string_agg(i.nome, ' + ' order by i.tipo desc, i.nome) from ag_agendamento_servicos i where i.agendamento_id = g.id) servicos
            from ag_agendamentos g join ag_barbeiros br on br.id = g.barbeiro_id
           where g.barbearia_id = b and g.cliente_chave = any(v_chs)
           order by g.data desc, g.inicio desc limit 40) z;

  return jsonb_build_object('ok', true, 'de', v_de, 'ate', v_ate, 'hoje', v_hoje,
    'assinante', jsonb_build_object('chave', a.telefone_chave, 'nome', a.nome, 'telefone', a.telefone, 'plano_id', a.plano_id,
       'plano', a.plano_nome, 'valor', a.valor, 'valor_mensal', coalesce(a.valor, a.plano_preco), 'dia_vencimento', a.dia_vencimento,
       'cortesia', coalesce(a.valor, a.plano_preco, 0) = 0, 'cortesia_desde', a.cortesia_desde,
       'desde', a.desde, 'status', a.status, 'atrasado', (ag_atraso(b, a.telefone_chave) is not null), 'obs', a.obs, 'recorrencia', a.recorrencia, 'cobranca', a.cobranca,
       'forma_pagamento', a.forma_pagamento, 'qtd_cobrancas', a.qtd_cobrancas, 'pausado_desde', a.pausado_desde,
       'limite_clube', a.limite_clube,   -- 067
       'cancelado_em', a.cancelado_em, 'importado', a.importado, 'cobrancas_feitas', v_feitas,
       'clube_7d', (select count(*) from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = any(v_chs)
                     and g.is_clube and g.status = 'confirmado' and g.data >= v_hoje and g.data < v_hoje + 7)),
    'uso', v_uso, 'servicos', v_serv, 'cobrancas', v_cob, 'atendimentos', v_at,
    'fones', (select coalesce(jsonb_agg(jsonb_build_object('nome', f.nome, 'telefone', f.telefone,
                'chave', f.telefone_chave) order by f.criado_em), '[]'::jsonb)
                from ag_assinante_fones f where f.assinante_id = a.id));
end; $$;

-- painel, ficha do assinante: d = {chave, limite} (limite vazio = volta ao limite geral)
create or replace function ag_x_assinante_limite(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_l text := btrim(coalesce(d->>'limite', ''));
begin
  if v_l <> '' and (v_l !~ '^\d{1,2}$' or v_l::int not between 1 and 30) then return jsonb_build_object('ok', false, 'motivo', 'assin_limite'); end if;
  update ag_assinantes set limite_clube = nullif(v_l, '')::int
   where barbearia_id = b and telefone_chave = nullif(d->>'chave', '') and not excluido;
  if not found then return jsonb_build_object('ok', false, 'motivo', 'assinante'); end if;
  return jsonb_build_object('ok', true, 'limite', nullif(v_l, '')::int);
end; $$;
select ag_acao_nova('assinante_limite', 'acesso', '{clube}', p_nota => '067 horários do clube por assinante');
revoke all on function ag_clube_lim(uuid, text), ag_clube_lim_proprio(uuid, text), ag_x_assinante_limite(uuid, jsonb),
  ag_x_agendar(uuid, jsonb), ag_x_comanda_salvar(uuid, jsonb), ag_x_assinante(uuid, jsonb) from public, anon, authenticated;
