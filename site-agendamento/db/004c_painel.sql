-- ============================================================================
-- 004c — MOTOR DO PAINEL INTERNO
-- Um único ponto de entrada público: ag_adm(barbearia, senha, acao, dados).
-- Ele confere a senha (com trava de tentativas) e chama a função interna
-- ag_x_<acao>. As funções ag_x_* NÃO ficam expostas na API pública.
-- Qualquer erro dentro de uma ação desfaz tudo o que ela fez.
-- ============================================================================

-- ---------------------------------------------------------------- catálogo
create or replace function ag_x_dados(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
begin
  return jsonb_build_object('ok', true,
    'hoje', ag_hoje(),
    'agora', to_char(ag_agora(), 'HH24:MI'),
    'config', (select to_jsonb(c) from ag_config c where c.barbearia_id = b),
    'barbeiros', coalesce((select jsonb_agg(jsonb_build_object(
        'id',x.id,'nome',x.nome,'apelido',x.apelido,'foto_url',x.foto_url,'telefone',x.telefone,'ordem',x.ordem,
        'ativo',x.ativo,'site',x.site,'comissao_servico',x.comissao_servico,'comissao_produto',x.comissao_produto,
        'comissao_clube',x.comissao_clube,
        'servicos', coalesce((select jsonb_agg(jsonb_build_object('servico_id',bs.servico_id,'faz',bs.faz,
                                     'duracao_min',bs.duracao_min,'preco',bs.preco))
                                from ag_barbeiro_servico bs where bs.barbeiro_id = x.id),'[]'::jsonb),
        'horarios', coalesce((select jsonb_agg(jsonb_build_object('dow',h.dow,'inicio',to_char(h.inicio,'HH24:MI'),
                                     'fim',to_char(h.fim,'HH24:MI')) order by h.dow, h.inicio)
                                from ag_horarios h where h.barbeiro_id = x.id),'[]'::jsonb)
      ) order by x.ativo desc, x.ordem, x.nome) from ag_barbeiros x where x.barbearia_id = b),'[]'::jsonb),
    'servicos',  coalesce((select jsonb_agg(to_jsonb(s) order by s.ordem, s.nome) from ag_servicos s where s.barbearia_id = b),'[]'::jsonb),
    'produtos',  coalesce((select jsonb_agg(to_jsonb(p) order by p.ordem, p.nome) from ag_produtos p where p.barbearia_id = b),'[]'::jsonb),
    'formas',    coalesce((select jsonb_agg(to_jsonb(f) order by f.ordem, f.nome) from ag_formas_pagamento f where f.barbearia_id = b),'[]'::jsonb),
    'planos',    coalesce((select jsonb_agg(to_jsonb(p) order by p.ordem, p.nome) from ag_planos p where p.barbearia_id = b),'[]'::jsonb),
    'templates', coalesce((select jsonb_agg(to_jsonb(t) order by t.ordem, t.nome) from ag_templates t where t.barbearia_id = b),'[]'::jsonb)
  );
end; $$;

create or replace function ag_x_metrics(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true,
    'hoje',  (select count(*) from ag_agendamentos where barbearia_id = b and data = ag_hoje() and status in ('confirmado','concluido')),
    'prox7', (select count(*) from ag_agendamentos where barbearia_id = b and status = 'confirmado' and data >= ag_hoje() and data < ag_hoje() + 7),
    'fila',  (select count(*) from ag_fila_espera where barbearia_id = b and status in ('aguardando','chamado')),
    'assinantes', (select count(*) from ag_assinantes where barbearia_id = b and status = 'ativo' and not excluido),
    'faturado_hoje', (select coalesce(sum(valor),0) from ag_pagamentos where barbearia_id = b and data = ag_hoje())) $$;

-- ---------------------------------------------------------------- agenda do dia
create or replace function ag_x_dia(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_data date := coalesce(nullif(d->>'data','')::date, ag_hoje());
begin
  return jsonb_build_object('ok', true, 'data', v_data, 'dow', extract(dow from v_data)::int,
    'agendamentos', coalesce((select jsonb_agg(jsonb_build_object(
        'id',a.id,'barbeiro_id',a.barbeiro_id,'inicio',to_char(a.inicio,'HH24:MI'),'fim',to_char(a.fim,'HH24:MI'),
        'duracao_min',a.duracao_min,'cliente_nome',a.cliente_nome,'cliente_telefone',a.cliente_telefone,
        'cliente_chave',a.cliente_chave,'is_clube',a.is_clube,'status',a.status,'origem',a.origem,'obs',a.obs,
        'encaixe',a.encaixe,'recorrente',a.recorrencia_id is not null,'desconto',a.desconto,'total',a.total,
        'assinante', exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = a.cliente_chave
                              and s.status = 'ativo' and not s.excluido),
        'servicos', coalesce((select jsonb_agg(jsonb_build_object('servico_id',i.servico_id,'nome',i.nome,'preco',i.preco,
                                     'duracao_min',i.duracao_min,'tipo',i.tipo,'is_clube',i.is_clube,'valor_final',i.valor_final)
                                     order by i.tipo desc, i.nome)
                                from ag_agendamento_servicos i where i.agendamento_id = a.id),'[]'::jsonb),
        'produtos', coalesce((select jsonb_agg(jsonb_build_object('nome',v.nome,'qtd',v.qtd,'total',v.total))
                                from ag_vendas_produtos v where v.agendamento_id = a.id),'[]'::jsonb),
        'pagamentos', coalesce((select jsonb_agg(jsonb_build_object('forma_nome',p.forma_nome,'valor',p.valor))
                                from ag_pagamentos p where p.agendamento_id = a.id),'[]'::jsonb)
      ) order by a.inicio) from ag_agendamentos a where a.barbearia_id = b and a.data = v_data),'[]'::jsonb),
    'bloqueios', coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'barbeiro_id',x.barbeiro_id,
        'inicio',to_char(x.inicio,'HH24:MI'),'fim',to_char(x.fim,'HH24:MI'),'motivo',x.motivo) order by x.inicio)
      from ag_bloqueios x where x.barbearia_id = b and x.data = v_data),'[]'::jsonb),
    'resumo', (select jsonb_build_object(
        'agendados',  count(*) filter (where g.status = 'confirmado'),
        'concluidos', count(*) filter (where g.status = 'concluido'),
        'cancelados', count(*) filter (where g.status = 'cancelado'),
        'faltas',     count(*) filter (where g.status = 'nao_compareceu'),
        'faturado', (select coalesce(sum(p.valor),0) from ag_pagamentos p where p.barbearia_id = b and p.data = v_data))
      from ag_agendamentos g where g.barbearia_id = b and g.data = v_data)
  );
end; $$;

-- ---------------------------------------------------------------- agendar pelo painel
-- dados: barbeiro_id, data, inicio, servicos[uuid], cliente_nome, cliente_telefone, obs,
--        encaixe (ignora grade/choque), forcar (ignora limite e plano do clube),
--        repetir_semanas (0 = não repete), repetir_vezes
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
  v_sem int := greatest(coalesce(nullif(d->>'repetir_semanas','')::int, 0), 0);
  v_vezes int := least(greatest(coalesce(nullif(d->>'repetir_vezes','')::int, 1), 1), 52);
  v_servs uuid[]; v_sid uuid; sv ag_servicos; v_ass ag_assinantes; v_plano uuid[];
  v_dur int := 0; v_clube boolean := false; v_fimm int; v_fim time;
  v_rec uuid; v_dia date; k int; v_ag uuid; v_cnt int; v_mot text;
  v_criados jsonb := '[]'::jsonb; v_falhas jsonb := '[]'::jsonb;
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
    if sv.is_clube then v_clube := true; end if;
  end loop;
  if v_dur <= 0 then v_dur := c.passo_min; end if;
  v_fimm := ag_t2m(v_ini) + v_dur;
  if v_fimm > 1439 then return jsonb_build_object('ok',false,'motivo','fora_expediente'); end if;
  v_fim := ag_m2t(v_fimm);

  if v_clube then
    select * into v_ass from ag_assinantes
     where barbearia_id = b and telefone_chave = v_chave and status = 'ativo' and not excluido limit 1;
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
    if length(v_nome) < 2 then v_nome := btrim(coalesce(v_ass.nome,'')); end if;
  end if;
  if length(v_nome) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;

  if v_sem > 0 and v_vezes > 1 then v_rec := gen_random_uuid(); else v_vezes := 1; end if;

  for k in 0 .. v_vezes - 1 loop
    v_dia := v_data0 + (k * v_sem * 7);
    v_mot := null;
    perform pg_advisory_xact_lock(hashtext(v_barb::text || v_dia::text));
    if not v_enc then
      if v_fimm > ag_t2m(c.fechamento) then v_mot := 'fora_expediente';
      elsif not exists(select 1 from ag_horarios where barbeiro_id = v_barb and dow = extract(dow from v_dia)::int
                         and inicio <= v_ini and fim >= v_fim) then v_mot := 'fora_horario';
      else v_mot := ag_conflito(b, v_barb, v_dia, v_ini, v_fim, null);
      end if;
    end if;
    if v_mot is null and v_clube and not v_forcar then
      perform pg_advisory_xact_lock(hashtext(b::text || v_chave));
      select count(*) into v_cnt from ag_agendamentos
       where barbearia_id = b and cliente_chave = v_chave and is_clube and status = 'confirmado'
         and data >= ag_hoje() and data < ag_hoje() + c.clube_janela_dias;
      if v_cnt >= c.clube_limite then v_mot := 'limite_clube'; end if;
    end if;
    if v_mot is null then
      begin
        insert into ag_agendamentos(barbearia_id,barbeiro_id,cliente_nome,cliente_telefone,cliente_chave,data,inicio,fim,
                                    duracao_min,is_clube,origem,obs,encaixe,recorrencia_id)
        values(b,v_barb,v_nome,v_tel,v_chave,v_dia,v_ini,v_fim,v_dur,v_clube,'painel',v_obs,v_enc,v_rec)
        returning id into v_ag;
        insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo,is_clube)
        select v_ag, s2.id, s2.nome, ag_dur(v_barb, s2.id),
               case when s2.is_clube then 0 else ag_preco(v_barb, s2.id) end,
               case when s2.is_adicional then 'adicional' else 'principal' end, s2.is_clube
          from unnest(v_servs) with ordinality u(sid, ord) join ag_servicos s2 on s2.id = u.sid
         order by u.ord;
        v_criados := v_criados || jsonb_build_object('data', v_dia, 'id', v_ag);
      exception when unique_violation then
        v_mot := 'ocupado';
      end;
    end if;
    if v_mot is not null then v_falhas := v_falhas || jsonb_build_object('data', v_dia, 'motivo', v_mot); end if;
  end loop;
  if jsonb_array_length(v_criados) > 0 then perform ag_cliente_upsert(b, v_nome, v_tel); end if;
  return jsonb_build_object('ok', jsonb_array_length(v_criados) > 0, 'criados', v_criados, 'falhas', v_falhas,
                            'motivo', case when jsonb_array_length(v_criados) = 0 then v_falhas->0->>'motivo' end);
end; $$;

-- cancelar / faltou / reativar (serie=true cancela os próximos da recorrência)
create or replace function ag_x_status(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_st text := d->>'status'; ag ag_agendamentos; n int := 0; v_conf text;
begin
  if v_st is null or v_st not in ('cancelado','nao_compareceu','confirmado') then
    return jsonb_build_object('ok',false,'motivo','status'); end if;
  select * into ag from ag_agendamentos where id = nullif(d->>'id','')::uuid and barbearia_id = b for update;
  if ag.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  if ag.status = 'concluido' then return jsonb_build_object('ok',false,'motivo','concluido'); end if;
  if v_st = 'confirmado' and ag.status <> 'confirmado' and not ag.encaixe then
    perform pg_advisory_xact_lock(hashtext(ag.barbeiro_id::text || ag.data::text));
    v_conf := ag_conflito(b, ag.barbeiro_id, ag.data, ag.inicio, ag.fim, ag.id);
    if v_conf is not null then return jsonb_build_object('ok',false,'motivo',v_conf); end if;
  end if;
  if v_st = 'cancelado' and coalesce((d->>'serie')::boolean, false) and ag.recorrencia_id is not null then
    update ag_agendamentos set status = 'cancelado', atualizado_em = now()
     where barbearia_id = b and recorrencia_id = ag.recorrencia_id and data >= ag.data and status = 'confirmado';
    get diagnostics n = row_count;
  else
    update ag_agendamentos set status = v_st, atualizado_em = now() where id = ag.id;
    n := 1;
  end if;
  return jsonb_build_object('ok', true, 'alterados', n);
end; $$;

-- remarcar: muda barbeiro / dia / hora conferindo tudo de novo
create or replace function ag_x_remarcar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare ag ag_agendamentos; c ag_config;
  v_barb uuid; v_dia date; v_ini time; v_dur int; v_fimm int; v_fim time; v_conf text;
  v_enc boolean := coalesce((d->>'encaixe')::boolean, false);
begin
  select * into c from ag_config where barbearia_id = b;
  select * into ag from ag_agendamentos where id = nullif(d->>'id','')::uuid and barbearia_id = b for update;
  if ag.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  if ag.status <> 'confirmado' then return jsonb_build_object('ok',false,'motivo','status'); end if;
  v_barb := coalesce(nullif(d->>'barbeiro_id','')::uuid, ag.barbeiro_id);
  v_dia  := coalesce(nullif(d->>'data','')::date, ag.data);
  v_ini  := coalesce(nullif(d->>'inicio','')::time, ag.inicio);
  if not exists(select 1 from ag_barbeiros where id = v_barb and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','barbeiro'); end if;
  select coalesce(sum(case when i.servico_id is not null then ag_dur(v_barb, i.servico_id) else i.duracao_min end),0)::int
    into v_dur from ag_agendamento_servicos i where i.agendamento_id = ag.id;
  if v_dur <= 0 then v_dur := ag.duracao_min; end if;
  v_fimm := ag_t2m(v_ini) + v_dur;
  if v_fimm > 1439 then return jsonb_build_object('ok',false,'motivo','fora_expediente'); end if;
  v_fim := ag_m2t(v_fimm);
  perform pg_advisory_xact_lock(hashtext(v_barb::text || v_dia::text));
  if not v_enc then
    if v_fimm > ag_t2m(c.fechamento) then return jsonb_build_object('ok',false,'motivo','fora_expediente'); end if;
    if not exists(select 1 from ag_horarios where barbeiro_id = v_barb and dow = extract(dow from v_dia)::int
                   and inicio <= v_ini and fim >= v_fim) then
      return jsonb_build_object('ok',false,'motivo','fora_horario'); end if;
    v_conf := ag_conflito(b, v_barb, v_dia, v_ini, v_fim, ag.id);
    if v_conf is not null then return jsonb_build_object('ok',false,'motivo',v_conf); end if;
  end if;
  update ag_agendamentos set barbeiro_id = v_barb, data = v_dia, inicio = v_ini, fim = v_fim, duracao_min = v_dur,
         encaixe = (v_enc or ag.encaixe), atualizado_em = now()
   where id = ag.id;
  update ag_agendamento_servicos set duracao_min = ag_dur(v_barb, servico_id)
   where agendamento_id = ag.id and servico_id is not null;
  return jsonb_build_object('ok', true);
end; $$;

-- "Serviço realizado": serviços cobrados, produtos, desconto e pagamentos.
-- Comissão e taxa ficam registradas no momento (mudança de regra não reescreve o passado).
create or replace function ag_x_finalizar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  ag ag_agendamentos; c ag_config; br ag_barbeiros;
  e jsonb; sv ag_servicos; pr ag_produtos; fp ag_formas_pagamento;
  v_sub numeric := 0; v_desc numeric; v_total numeric; v_pago numeric := 0; v_taxa numeric := 0;
  v_fator numeric; v_ratio numeric; v_preco numeric; v_qtd int; v_val numeric;
begin
  select * into c from ag_config where barbearia_id = b;
  select * into ag from ag_agendamentos where id = nullif(d->>'id','')::uuid and barbearia_id = b for update;
  if ag.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  if ag.status <> 'confirmado' then return jsonb_build_object('ok',false,'motivo','status'); end if;
  select * into br from ag_barbeiros where id = ag.barbeiro_id;

  if jsonb_typeof(d->'servicos') = 'array' then
    delete from ag_agendamento_servicos where agendamento_id = ag.id;
    for e in select value from jsonb_array_elements(d->'servicos') loop
      sv := null;
      if nullif(e->>'servico_id','') is not null then
        select * into sv from ag_servicos where id = (e->>'servico_id')::uuid and barbearia_id = b;
      end if;
      if sv.id is null and length(btrim(coalesce(e->>'nome',''))) < 2 then continue; end if;
      v_preco := case when coalesce(sv.is_clube, false) then 0
                      else greatest(coalesce(nullif(e->>'preco','')::numeric,
                                             case when sv.id is not null then ag_preco(ag.barbeiro_id, sv.id) end, 0), 0) end;
      insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo,is_clube)
      values(ag.id, sv.id, coalesce(sv.nome, btrim(e->>'nome')),
             coalesce(case when sv.id is not null then ag_dur(ag.barbeiro_id, sv.id) end, 0),
             round(v_preco, 2), case when coalesce(sv.is_adicional, false) then 'adicional' else 'principal' end,
             coalesce(sv.is_clube, false));
    end loop;
  end if;
  select coalesce(sum(preco),0) into v_sub from ag_agendamento_servicos where agendamento_id = ag.id;

  for e in select value from jsonb_array_elements(coalesce(d->'produtos','[]'::jsonb)) loop
    select * into pr from ag_produtos where id = nullif(e->>'produto_id','')::uuid and barbearia_id = b;
    if pr.id is null then continue; end if;
    v_qtd := greatest(coalesce(nullif(e->>'qtd','')::int, 1), 1);
    v_preco := greatest(coalesce(nullif(e->>'preco_unit','')::numeric, pr.preco), 0);
    insert into ag_vendas_produtos(barbearia_id,agendamento_id,barbeiro_id,data,produto_id,nome,qtd,preco_unit,total,comissao_pct)
    values(b, ag.id, ag.barbeiro_id, ag.data, pr.id, pr.nome, v_qtd, v_preco, round(v_qtd * v_preco, 2),
           coalesce(pr.comissao_pct, br.comissao_produto, 0));
    if pr.estoque is not null then update ag_produtos set estoque = estoque - v_qtd where id = pr.id; end if;
    v_sub := v_sub + round(v_qtd * v_preco, 2);
  end loop;

  v_desc := least(greatest(coalesce(nullif(d->>'desconto','')::numeric, 0), 0), v_sub);
  v_total := v_sub - v_desc;

  for e in select value from jsonb_array_elements(coalesce(d->'pagamentos','[]'::jsonb)) loop
    v_val := round(coalesce(nullif(e->>'valor','')::numeric, 0), 2);
    if v_val <= 0 then continue; end if;
    select * into fp from ag_formas_pagamento where id = nullif(e->>'forma_id','')::uuid and barbearia_id = b;
    if fp.id is null then raise exception 'motivo:forma'; end if;
    insert into ag_pagamentos(barbearia_id,agendamento_id,data,forma_id,forma_nome,valor,taxa_pct,taxa_valor)
    values(b, ag.id, ag.data, fp.id, fp.nome, v_val, fp.taxa_pct, round(v_val * fp.taxa_pct / 100, 2));
    v_pago := v_pago + v_val;
    v_taxa := v_taxa + round(v_val * fp.taxa_pct / 100, 2);
  end loop;
  if abs(v_pago - v_total) > 0.009 then raise exception 'motivo:pagamento_diferente'; end if;

  v_fator := case when v_sub > 0 then v_total / v_sub else 1 end;
  v_ratio := case when c.comissao_desconta_taxa and v_total > 0 then v_taxa / v_total else 0 end;
  update ag_agendamento_servicos i set
     valor_final = round(i.preco * v_fator, 2),
     comissao_pct = case when i.is_clube then 0
                         else coalesce((select s2.comissao_pct from ag_servicos s2 where s2.id = i.servico_id), br.comissao_servico, 0) end
   where i.agendamento_id = ag.id;
  update ag_agendamento_servicos i set comissao_valor = round(i.valor_final * (1 - v_ratio) * i.comissao_pct / 100, 2)
   where i.agendamento_id = ag.id;
  update ag_vendas_produtos v set
     valor_final = round(v.total * v_fator, 2),
     comissao_valor = round(round(v.total * v_fator, 2) * (1 - v_ratio) * v.comissao_pct / 100, 2)
   where v.agendamento_id = ag.id;

  update ag_agendamentos set status = 'concluido', desconto = v_desc, total = v_total, concluido_em = now(),
         atualizado_em = now(), obs = coalesce(nullif(btrim(coalesce(d->>'obs','')),''), obs)
   where id = ag.id;
  return jsonb_build_object('ok', true, 'total', v_total, 'taxas', v_taxa);
end; $$;

-- "Desfazer registro": volta pra agendado, apaga pagamentos e devolve estoque
create or replace function ag_x_desfazer(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare ag ag_agendamentos; r record;
begin
  select * into ag from ag_agendamentos where id = nullif(d->>'id','')::uuid and barbearia_id = b for update;
  if ag.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  if ag.status <> 'concluido' then return jsonb_build_object('ok',false,'motivo','status'); end if;
  for r in select produto_id, qtd from ag_vendas_produtos where agendamento_id = ag.id loop
    update ag_produtos set estoque = estoque + r.qtd where id = r.produto_id and estoque is not null;
  end loop;
  delete from ag_vendas_produtos where agendamento_id = ag.id;
  delete from ag_pagamentos where agendamento_id = ag.id;
  update ag_agendamento_servicos set valor_final = null, comissao_pct = null, comissao_valor = null where agendamento_id = ag.id;
  update ag_agendamentos set status = 'confirmado', total = null, desconto = 0, concluido_em = null, atualizado_em = now()
   where id = ag.id;
  return jsonb_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- bloqueios
-- dados: barbeiro_id (vazio = todos), data, data_fim (opcional), inicio, fim, motivo, dias_semana[] (opcional)
create or replace function ag_x_bloquear(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_barb uuid := nullif(d->>'barbeiro_id','')::uuid;
  v_de date := nullif(d->>'data','')::date;
  v_ate date := coalesce(nullif(d->>'data_fim','')::date, nullif(d->>'data','')::date);
  v_ini time := nullif(d->>'inicio','')::time; v_fim time := nullif(d->>'fim','')::time;
  v_mot text := nullif(btrim(coalesce(d->>'motivo','')),'');
  v_dias int[]; dt date; n int := 0; nc int := 0; k int;
begin
  if v_de is null or v_ini is null or v_fim is null or v_fim <= v_ini then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  if v_ate < v_de or v_ate - v_de > 366 then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  if v_barb is not null and not exists(select 1 from ag_barbeiros where id = v_barb and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','barbeiro'); end if;
  if jsonb_typeof(d->'dias_semana') = 'array' and jsonb_array_length(d->'dias_semana') > 0 then
    select array_agg(x::int) into v_dias from jsonb_array_elements_text(d->'dias_semana') x;
  end if;
  dt := v_de;
  while dt <= v_ate loop
    if v_dias is null or extract(dow from dt)::int = any(v_dias) then
      insert into ag_bloqueios(barbearia_id,barbeiro_id,data,inicio,fim,motivo) values(b, v_barb, dt, v_ini, v_fim, v_mot);
      n := n + 1;
      select count(*) into k from ag_agendamentos a
       where a.barbearia_id = b and a.data = dt and a.status = 'confirmado'
         and (v_barb is null or a.barbeiro_id = v_barb) and a.inicio < v_fim and a.fim > v_ini;
      nc := nc + k;
    end if;
    dt := dt + 1;
  end loop;
  return jsonb_build_object('ok', n > 0, 'criados', n, 'conflitos', nc, 'motivo', case when n = 0 then 'periodo' end);
end; $$;

create or replace function ag_x_desbloquear(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare n int;
begin
  delete from ag_bloqueios where barbearia_id = b and id = nullif(d->>'id','')::uuid;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0);
end; $$;

create or replace function ag_x_bloqueios(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true, 'itens', coalesce(jsonb_agg(jsonb_build_object(
     'id',x.id,'barbeiro_id',x.barbeiro_id,'barbeiro',coalesce(br.apelido,br.nome,'Todos'),'data',x.data,
     'inicio',to_char(x.inicio,'HH24:MI'),'fim',to_char(x.fim,'HH24:MI'),'motivo',x.motivo)
     order by x.data, x.inicio), '[]'::jsonb))
    from ag_bloqueios x left join ag_barbeiros br on br.id = x.barbeiro_id
   where x.barbearia_id = b
     and x.data >= coalesce(nullif(d->>'de','')::date, ag_hoje())
     and x.data <= coalesce(nullif(d->>'ate','')::date, ag_hoje() + 90) $$;

-- ---------------------------------------------------------------- funcionamento
-- dados: barbeiro_id, horarios[{dow,inicio,fim}], replicar[uuid] (copia pros outros)
create or replace function ag_x_horarios_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_alvos uuid[]; v_b uuid; e jsonb; n int := 0; v_prev_dow int := -1; v_prev_fim time;
begin
  select array_agg(x::uuid) into v_alvos from jsonb_array_elements_text(coalesce(d->'replicar','[]'::jsonb)) x;
  v_alvos := array_prepend(nullif(d->>'barbeiro_id','')::uuid, coalesce(v_alvos, '{}'::uuid[]));
  for e in select value from jsonb_array_elements(coalesce(d->'horarios','[]'::jsonb))
            order by (value->>'dow')::int, (value->>'inicio')::time loop
    if (e->>'dow')::int not between 0 and 6 or (e->>'fim')::time <= (e->>'inicio')::time then
      return jsonb_build_object('ok',false,'motivo','horario_invalido'); end if;
    if (e->>'dow')::int = v_prev_dow and (e->>'inicio')::time < v_prev_fim then
      return jsonb_build_object('ok',false,'motivo','horario_sobreposto'); end if;
    v_prev_dow := (e->>'dow')::int; v_prev_fim := (e->>'fim')::time;
  end loop;
  foreach v_b in array v_alvos loop
    if v_b is null or not exists(select 1 from ag_barbeiros where id = v_b and barbearia_id = b) then continue; end if;
    delete from ag_horarios where barbeiro_id = v_b;
    insert into ag_horarios(barbeiro_id, dow, inicio, fim)
    select v_b, (x->>'dow')::int, (x->>'inicio')::time, (x->>'fim')::time
      from jsonb_array_elements(coalesce(d->'horarios','[]'::jsonb)) x;
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', n > 0, 'barbeiros', n);
end; $$;

-- ---------------------------------------------------------------- cadastros
create or replace function ag_x_barbeiro_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid := nullif(d->>'id','')::uuid; v_nome text := btrim(coalesce(d->>'nome',''));
  e jsonb; v_novo boolean := false; v_mod uuid;
begin
  if length(v_nome) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;
  if v_id is null then
    insert into ag_barbeiros(barbearia_id, nome, ordem)
    values(b, v_nome, coalesce((select max(ordem) + 1 from ag_barbeiros where barbearia_id = b), 1))
    returning id into v_id;
    v_novo := true;
  elsif not exists(select 1 from ag_barbeiros where id = v_id and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','nao_encontrado');
  end if;
  update ag_barbeiros set
    nome = v_nome,
    apelido  = nullif(btrim(coalesce(d->>'apelido','')),''),
    foto_url = nullif(btrim(coalesce(d->>'foto_url','')),''),
    telefone = nullif(btrim(coalesce(d->>'telefone','')),''),
    ativo = coalesce((d->>'ativo')::boolean, ativo),
    site  = coalesce((d->>'site')::boolean, site),
    ordem = coalesce(nullif(d->>'ordem','')::int, ordem),
    comissao_servico = least(greatest(coalesce(nullif(d->>'comissao_servico','')::numeric, comissao_servico), 0), 100),
    comissao_produto = least(greatest(coalesce(nullif(d->>'comissao_produto','')::numeric, comissao_produto), 0), 100),
    comissao_clube   = least(greatest(coalesce(nullif(d->>'comissao_clube','')::numeric,   comissao_clube),   0), 100)
  where id = v_id;
  if jsonb_typeof(d->'servicos') = 'array' then
    for e in select value from jsonb_array_elements(d->'servicos') loop
      if not exists(select 1 from ag_servicos where id = nullif(e->>'servico_id','')::uuid and barbearia_id = b) then continue; end if;
      if coalesce((e->>'faz')::boolean, true) and nullif(e->>'duracao_min','') is null and nullif(e->>'preco','') is null then
        delete from ag_barbeiro_servico where barbeiro_id = v_id and servico_id = (e->>'servico_id')::uuid;
      else
        insert into ag_barbeiro_servico(barbeiro_id, servico_id, faz, duracao_min, preco)
        values(v_id, (e->>'servico_id')::uuid, coalesce((e->>'faz')::boolean, true),
               nullif(e->>'duracao_min','')::int, nullif(e->>'preco','')::numeric)
        on conflict (barbeiro_id, servico_id) do update
          set faz = excluded.faz, duracao_min = excluded.duracao_min, preco = excluded.preco;
      end if;
    end loop;
  end if;
  if v_novo then   -- profissional novo começa com o horário de outro (o dono ajusta depois)
    select id into v_mod from ag_barbeiros where barbearia_id = b and id <> v_id and ativo order by ordem limit 1;
    if v_mod is not null then
      insert into ag_horarios(barbeiro_id, dow, inicio, fim) select v_id, dow, inicio, fim from ag_horarios where barbeiro_id = v_mod;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

create or replace function ag_x_servico_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid := nullif(d->>'id','')::uuid; v_nome text := btrim(coalesce(d->>'nome',''));
begin
  if length(v_nome) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;
  if coalesce((d->>'is_clube')::boolean, false) and coalesce((d->>'is_adicional')::boolean, false) then
    return jsonb_build_object('ok',false,'motivo','tipo'); end if;
  if v_id is null then
    insert into ag_servicos(barbearia_id, nome, ordem)
    values(b, v_nome, coalesce((select max(ordem) + 1 from ag_servicos where barbearia_id = b), 1)) returning id into v_id;
  elsif not exists(select 1 from ag_servicos where id = v_id and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','nao_encontrado');
  end if;
  update ag_servicos set
    nome = v_nome,
    duracao_min = least(greatest(coalesce(nullif(d->>'duracao_min','')::int, duracao_min), 5), 600),
    preco = greatest(coalesce(nullif(d->>'preco','')::numeric, preco), 0),
    is_clube = coalesce((d->>'is_clube')::boolean, is_clube),
    is_adicional = coalesce((d->>'is_adicional')::boolean, is_adicional),
    categoria = nullif(btrim(coalesce(d->>'categoria','')),''),
    comissao_pct = case when nullif(d->>'comissao_pct','') is null then null
                        else least(greatest((d->>'comissao_pct')::numeric, 0), 100) end,
    descricao = nullif(btrim(coalesce(d->>'descricao','')),''),
    site  = coalesce((d->>'site')::boolean, site),
    ativo = coalesce((d->>'ativo')::boolean, ativo),
    ordem = coalesce(nullif(d->>'ordem','')::int, ordem)
  where id = v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

create or replace function ag_x_produto_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid := nullif(d->>'id','')::uuid; v_nome text := btrim(coalesce(d->>'nome',''));
begin
  if length(v_nome) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;
  if v_id is null then
    insert into ag_produtos(barbearia_id, nome, ordem)
    values(b, v_nome, coalesce((select max(ordem) + 1 from ag_produtos where barbearia_id = b), 1)) returning id into v_id;
  elsif not exists(select 1 from ag_produtos where id = v_id and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','nao_encontrado');
  end if;
  update ag_produtos set
    nome = v_nome,
    preco = greatest(coalesce(nullif(d->>'preco','')::numeric, preco), 0),
    custo = case when nullif(d->>'custo','') is null then null else greatest((d->>'custo')::numeric, 0) end,
    estoque = nullif(d->>'estoque','')::int,
    comissao_pct = case when nullif(d->>'comissao_pct','') is null then null
                        else least(greatest((d->>'comissao_pct')::numeric, 0), 100) end,
    ativo = coalesce((d->>'ativo')::boolean, ativo),
    ordem = coalesce(nullif(d->>'ordem','')::int, ordem)
  where id = v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

create or replace function ag_x_forma_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid := nullif(d->>'id','')::uuid; v_nome text := btrim(coalesce(d->>'nome',''));
begin
  if length(v_nome) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;
  if v_id is null then
    insert into ag_formas_pagamento(barbearia_id, nome, ordem)
    values(b, v_nome, coalesce((select max(ordem) + 1 from ag_formas_pagamento where barbearia_id = b), 1)) returning id into v_id;
  elsif not exists(select 1 from ag_formas_pagamento where id = v_id and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','nao_encontrado');
  end if;
  update ag_formas_pagamento set
    nome = v_nome,
    taxa_pct = least(greatest(coalesce(nullif(d->>'taxa_pct','')::numeric, taxa_pct), 0), 100),
    ativo = coalesce((d->>'ativo')::boolean, ativo),
    ordem = coalesce(nullif(d->>'ordem','')::int, ordem)
  where id = v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

create or replace function ag_x_template_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid := nullif(d->>'id','')::uuid; v_nome text := btrim(coalesce(d->>'nome',''));
  v_txt text := btrim(coalesce(d->>'texto',''));
begin
  if length(v_nome) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;
  if length(v_txt) < 3 then return jsonb_build_object('ok',false,'motivo','texto'); end if;
  if v_id is null then
    insert into ag_templates(barbearia_id, chave, nome, texto, ordem)
    values(b, 'livre_' || replace(gen_random_uuid()::text, '-', ''), v_nome, v_txt,
           coalesce((select max(ordem) + 1 from ag_templates where barbearia_id = b), 1)) returning id into v_id;
  elsif not exists(select 1 from ag_templates where id = v_id and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','nao_encontrado');
  else
    update ag_templates set nome = v_nome, texto = v_txt, ativo = coalesce((d->>'ativo')::boolean, ativo) where id = v_id;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

create or replace function ag_x_plano_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid := nullif(d->>'id','')::uuid; v_nome text := btrim(coalesce(d->>'nome','')); v_serv uuid[];
begin
  if length(v_nome) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;
  select array_agg(x::uuid) into v_serv
    from jsonb_array_elements_text(coalesce(d->'servicos','[]'::jsonb)) x
   where exists(select 1 from ag_servicos s2 where s2.id = x::uuid and s2.barbearia_id = b and s2.is_clube);
  if v_id is null then
    insert into ag_planos(barbearia_id, nome, ordem)
    values(b, v_nome, coalesce((select max(ordem) + 1 from ag_planos where barbearia_id = b), 1)) returning id into v_id;
  elsif not exists(select 1 from ag_planos where id = v_id and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','nao_encontrado');
  end if;
  update ag_planos set
    nome = v_nome,
    preco = greatest(coalesce(nullif(d->>'preco','')::numeric, preco), 0),
    servicos = coalesce(v_serv, '{}'::uuid[]),
    descricao = nullif(btrim(coalesce(d->>'descricao','')),''),
    visivel = case when d->>'visivel' = 'link' then 'link' else 'todos' end,
    ativo = coalesce((d->>'ativo')::boolean, ativo),
    ordem = coalesce(nullif(d->>'ordem','')::int, ordem)
  where id = v_id;
  update ag_assinantes set plano = v_nome where barbearia_id = b and plano_id = v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

create or replace function ag_x_config_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
begin
  update ag_config set
    fechamento = coalesce(nullif(d->>'fechamento','')::time, fechamento),
    passo_min = least(greatest(coalesce(nullif(d->>'passo_min','')::int, passo_min), 5), 120),
    clube_limite = greatest(coalesce(nullif(d->>'clube_limite','')::int, clube_limite), 0),
    clube_janela_dias = greatest(coalesce(nullif(d->>'clube_janela_dias','')::int, clube_janela_dias), 1),
    antecedencia_min = greatest(coalesce(nullif(d->>'antecedencia_min','')::int, antecedencia_min), 0),
    cancelar_antecedencia_min = greatest(coalesce(nullif(d->>'cancelar_antecedencia_min','')::int, cancelar_antecedencia_min), 0),
    remarcar_antecedencia_min = greatest(coalesce(nullif(d->>'remarcar_antecedencia_min','')::int, remarcar_antecedencia_min), 0),
    fila_ativa = coalesce((d->>'fila_ativa')::boolean, fila_ativa),
    fila_limite_dia = least(greatest(coalesce(nullif(d->>'fila_limite_dia','')::int, fila_limite_dia), 1), 50),
    dias_a_frente = least(greatest(coalesce(nullif(d->>'dias_a_frente','')::int, dias_a_frente), 1), 120),
    comissao_desconta_taxa = coalesce((d->>'comissao_desconta_taxa')::boolean, comissao_desconta_taxa),
    barbearia_nome = coalesce(nullif(btrim(coalesce(d->>'barbearia_nome','')),''), barbearia_nome),
    atualizado_em = now()
  where barbearia_id = b;
  return jsonb_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- fila de espera
create or replace function ag_x_fila(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true, 'itens', coalesce(jsonb_agg(jsonb_build_object(
     'id',f.id,'data',f.data,'barbeiro_id',f.barbeiro_id,'barbeiro',coalesce(br.apelido,br.nome),
     'cliente_nome',f.cliente_nome,'cliente_telefone',f.cliente_telefone,'cliente_chave',f.cliente_chave,
     'servico_id',f.servico_id,'servico_nome',f.servico_nome,'status',f.status,'obs',f.obs,'criado_em',f.criado_em,
     'assinante', exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = f.cliente_chave
                           and s.status = 'ativo' and not s.excluido))
     order by f.data nulls last, f.criado_em), '[]'::jsonb))
    from ag_fila_espera f left join ag_barbeiros br on br.id = f.barbeiro_id
   where f.barbearia_id = b
     and case when coalesce((d->>'todos')::boolean, false) then f.criado_em > now() - interval '30 days'
              else f.status in ('aguardando','chamado') end $$;

create or replace function ag_x_fila_status(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare n int;
begin
  if coalesce(d->>'status','') not in ('aguardando','chamado','resolvido','removido') then
    return jsonb_build_object('ok',false,'motivo','status'); end if;
  update ag_fila_espera set status = d->>'status', obs = coalesce(nullif(btrim(coalesce(d->>'obs','')),''), obs)
   where id = nullif(d->>'id','')::uuid and barbearia_id = b;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0);
end; $$;

create or replace function ag_x_fila_add(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid; v_ch text := ag_chave(d->>'cliente_telefone'); v_snome text; v_sid uuid; v_barb uuid;
begin
  if length(v_ch) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
  if length(btrim(coalesce(d->>'cliente_nome',''))) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;
  select id, nome into v_sid, v_snome from ag_servicos where id = nullif(d->>'servico_id','')::uuid and barbearia_id = b;
  select id into v_barb from ag_barbeiros where id = nullif(d->>'barbeiro_id','')::uuid and barbearia_id = b;
  insert into ag_fila_espera(barbearia_id,barbeiro_id,data,cliente_nome,cliente_telefone,cliente_chave,servico_id,servico_nome,obs,status)
  values(b, v_barb, nullif(d->>'data','')::date, btrim(d->>'cliente_nome'), d->>'cliente_telefone', v_ch,
         v_sid, v_snome, nullif(btrim(coalesce(d->>'obs','')),''), 'aguardando')
  returning id into v_id;
  perform ag_cliente_upsert(b, d->>'cliente_nome', d->>'cliente_telefone');
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

-- ---------------------------------------------------------------- clientes
create or replace function ag_x_clientes(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare q text := nullif(btrim(coalesce(d->>'busca','')),''); dg text; v jsonb;
begin
  dg := regexp_replace(coalesce(q,''), '\D', '', 'g');
  select coalesce(jsonb_agg(z.j order by z.rn), '[]'::jsonb) into v from (
    select row_number() over (order by case when q is null then st.ultima end desc nulls last, cl.nome) rn,
      jsonb_build_object('chave',cl.chave,'nome',cl.nome,'telefone',cl.telefone,'nascimento',cl.nascimento,'obs',cl.obs,
        'visitas',st.visitas,'ultima',st.ultima,'proxima',st.proxima,'gasto',coalesce(pg.gasto,0),
        'assinante',(asg.id is not null),'plano',asg.plano) j
      from ag_clientes cl
      left join lateral (select count(*) filter (where g.status = 'concluido' or (g.status = 'confirmado' and g.data < ag_hoje())) visitas,
                                max(g.data) filter (where g.status in ('concluido','confirmado') and g.data <= ag_hoje()) ultima,
                                min(g.data) filter (where g.status = 'confirmado' and g.data >= ag_hoje()) proxima
                           from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = cl.chave) st on true
      left join lateral (select sum(p.valor) gasto from ag_pagamentos p join ag_agendamentos g2 on g2.id = p.agendamento_id
                          where g2.barbearia_id = b and g2.cliente_chave = cl.chave) pg on true
      left join lateral (select s.id, coalesce(pl.nome, s.plano) plano from ag_assinantes s
                           left join ag_planos pl on pl.id = s.plano_id
                          where s.barbearia_id = b and s.telefone_chave = cl.chave and s.status = 'ativo' and not s.excluido
                          limit 1) asg on true
     where cl.barbearia_id = b
       and (q is null or cl.nome ilike '%' || q || '%'
            or (length(dg) >= 8 and right(cl.chave, 8) = right(dg, 8))
            or (length(dg) between 4 and 7 and cl.chave like '%' || dg || '%'))
     order by rn limit 200) z;
  return jsonb_build_object('ok', true, 'itens', v, 'total', (select count(*) from ag_clientes where barbearia_id = b));
end; $$;

create or replace function ag_x_cliente(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_ch text := d->>'chave'; cl ag_clientes;
begin
  select * into cl from ag_clientes where barbearia_id = b and chave = v_ch;
  if cl.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  return jsonb_build_object('ok', true, 'cliente', to_jsonb(cl),
    'assinante', (select to_jsonb(s) || jsonb_build_object('plano_nome', pl.nome)
                    from ag_assinantes s left join ag_planos pl on pl.id = s.plano_id
                   where s.barbearia_id = b and s.telefone_chave = v_ch and not s.excluido limit 1),
    'historico', coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'data',g.data,'inicio',to_char(g.inicio,'HH24:MI'),
          'status',g.status,'barbeiro',coalesce(br.apelido,br.nome),'total',g.total,'is_clube',g.is_clube,
          'servicos',(select string_agg(i.nome, ' + ' order by i.tipo desc) from ag_agendamento_servicos i where i.agendamento_id = g.id))
          order by g.data desc, g.inicio desc)
        from (select * from ag_agendamentos a2 where a2.barbearia_id = b and a2.cliente_chave = v_ch
               order by a2.data desc, a2.inicio desc limit 60) g
        left join ag_barbeiros br on br.id = g.barbeiro_id), '[]'::jsonb),
    'gasto', (select coalesce(sum(p.valor),0) from ag_pagamentos p join ag_agendamentos g3 on g3.id = p.agendamento_id
               where g3.barbearia_id = b and g3.cliente_chave = v_ch));
end; $$;

-- edita cliente; trocar o telefone leva junto o histórico (agendamentos e fila)
create or replace function ag_x_cliente_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_old text := nullif(d->>'chave',''); v_new text := ag_chave(d->>'telefone');
  v_nome text := nullif(btrim(coalesce(d->>'nome','')),'');
begin
  if length(v_new) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
  if v_old is null or v_old = v_new then
    insert into ag_clientes(barbearia_id, nome, telefone, chave, nascimento, email, obs)
    values(b, v_nome, d->>'telefone', v_new, nullif(d->>'nascimento','')::date,
           nullif(btrim(coalesce(d->>'email','')),''), nullif(btrim(coalesce(d->>'obs','')),''))
    on conflict (barbearia_id, chave) do update set nome = excluded.nome, telefone = excluded.telefone,
       nascimento = excluded.nascimento, email = excluded.email, obs = excluded.obs, atualizado_em = now();
  else
    if exists(select 1 from ag_clientes where barbearia_id = b and chave = v_new) then
      return jsonb_build_object('ok',false,'motivo','telefone_existe'); end if;
    update ag_clientes set nome = v_nome, telefone = d->>'telefone', chave = v_new,
           nascimento = nullif(d->>'nascimento','')::date, email = nullif(btrim(coalesce(d->>'email','')),''),
           obs = nullif(btrim(coalesce(d->>'obs','')),''), atualizado_em = now()
     where barbearia_id = b and chave = v_old;
    update ag_agendamentos set cliente_chave = v_new, cliente_telefone = d->>'telefone' where barbearia_id = b and cliente_chave = v_old;
    update ag_fila_espera set cliente_chave = v_new, cliente_telefone = d->>'telefone' where barbearia_id = b and cliente_chave = v_old;
  end if;
  return jsonb_build_object('ok', true, 'chave', v_new);
end; $$;

-- ---------------------------------------------------------------- clube
create or replace function ag_x_assinantes(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare q text := nullif(btrim(coalesce(d->>'busca','')),''); dg text; v_st text := nullif(d->>'status',''); v jsonb;
begin
  dg := regexp_replace(coalesce(q,''), '\D', '', 'g');
  select coalesce(jsonb_agg(z.j order by z.nm), '[]'::jsonb) into v from (
    select lower(coalesce(a.nome,'')) nm, jsonb_build_object('chave',a.telefone_chave,'nome',a.nome,'telefone',a.telefone,
      'plano_id',a.plano_id,'plano',coalesce(p.nome,a.plano),'valor',a.valor,'valor_mensal',coalesce(a.valor,p.preco),
      'dia_vencimento',a.dia_vencimento,'desde',a.desde,'status',a.status,'obs',a.obs,
      'clube_7d', (select count(*) from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = a.telefone_chave
                     and g.is_clube and g.status = 'confirmado' and g.data >= ag_hoje() and g.data < ag_hoje() + 7),
      'ultimo_receb', (select max(r.data) from ag_clube_receb r where r.barbearia_id = b and r.assinante_chave = a.telefone_chave)) j
      from ag_assinantes a left join ag_planos p on p.id = a.plano_id
     where a.barbearia_id = b and not a.excluido
       and (v_st is null or a.status = v_st)
       and (q is null or a.nome ilike '%' || q || '%'
            or (length(dg) >= 8 and right(a.telefone_chave, 8) = right(dg, 8))
            or (length(dg) between 4 and 7 and a.telefone_chave like '%' || dg || '%'))
     order by lower(coalesce(a.nome,'')) limit 1500) z;
  return jsonb_build_object('ok', true, 'itens', v,
    'resumo', (select jsonb_build_object(
        'ativos', count(*) filter (where a2.status = 'ativo'),
        'inadimplentes', count(*) filter (where a2.status = 'inadimplente'),
        'pausados', count(*) filter (where a2.status = 'pausado'),
        'cancelados', count(*) filter (where a2.status = 'cancelado'),
        'mensal', coalesce(sum(coalesce(a2.valor, p2.preco)) filter (where a2.status = 'ativo'), 0))
      from ag_assinantes a2 left join ag_planos p2 on p2.id = a2.plano_id
     where a2.barbearia_id = b and not a2.excluido));
end; $$;

create or replace function ag_x_assinante_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_old text := nullif(d->>'chave',''); v_new text := ag_chave(d->>'telefone');
  v_pl uuid := nullif(d->>'plano_id','')::uuid; v_pn text; v_st text := coalesce(nullif(d->>'status',''), 'ativo');
  v_nome text := nullif(btrim(coalesce(d->>'nome','')),'');
begin
  if length(v_new) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
  if v_st not in ('ativo','inadimplente','pausado','cancelado') then return jsonb_build_object('ok',false,'motivo','status'); end if;
  if v_pl is not null then
    select nome into v_pn from ag_planos where id = v_pl and barbearia_id = b;
    if v_pn is null then return jsonb_build_object('ok',false,'motivo','plano'); end if;
  end if;
  if v_old is not null and v_old <> v_new then
    if exists(select 1 from ag_assinantes where barbearia_id = b and telefone_chave = v_new and not excluido) then
      return jsonb_build_object('ok',false,'motivo','telefone_existe'); end if;
    delete from ag_assinantes where barbearia_id = b and telefone_chave = v_new and excluido;
    update ag_assinantes set telefone_chave = v_new where barbearia_id = b and telefone_chave = v_old;
  end if;
  insert into ag_assinantes(barbearia_id,nome,telefone,telefone_chave,plano,plano_id,valor,dia_vencimento,desde,status,obs,excluido,cancelado_em)
  values(b, v_nome, d->>'telefone', v_new, coalesce(v_pn, 'Clube'), v_pl, nullif(d->>'valor','')::numeric,
         nullif(d->>'dia_vencimento','')::int, coalesce(nullif(d->>'desde','')::date, ag_hoje()), v_st,
         nullif(btrim(coalesce(d->>'obs','')),''), false, case when v_st = 'cancelado' then ag_hoje() end)
  on conflict (barbearia_id, telefone_chave) do update set
    nome = excluded.nome, telefone = excluded.telefone, plano = excluded.plano, plano_id = excluded.plano_id,
    valor = excluded.valor, dia_vencimento = excluded.dia_vencimento,
    desde = coalesce(nullif(d->>'desde','')::date, ag_assinantes.desde, excluded.desde),
    status = excluded.status, obs = excluded.obs, excluido = false,
    cancelado_em = case when excluded.status = 'cancelado' then coalesce(ag_assinantes.cancelado_em, ag_hoje()) end,
    atualizado_em = now();
  perform ag_cliente_upsert(b, v_nome, d->>'telefone');
  return jsonb_build_object('ok', true, 'chave', v_new);
end; $$;

create or replace function ag_x_assinante_remover(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare n int;
begin
  update ag_assinantes set excluido = true, status = 'cancelado', cancelado_em = coalesce(cancelado_em, ag_hoje()), atualizado_em = now()
   where barbearia_id = b and telefone_chave = d->>'chave';
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0);
end; $$;

-- importa a lista de assinantes (ex.: copiada do Agenda Serviço).
-- desativar_ausentes=true cancela quem não está na lista (mantém o clube em dia).
create or replace function ag_x_assinantes_importar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare e jsonb; v_ch text; v_pl uuid; v_pn text; v_existe boolean;
  n_ins int := 0; n_upd int := 0; n_des int := 0; v_inval jsonb := '[]'::jsonb; v_chaves text[] := '{}';
begin
  if jsonb_typeof(d->'linhas') <> 'array' then return jsonb_build_object('ok',false,'motivo','linhas'); end if;
  if jsonb_array_length(d->'linhas') > 3000 then return jsonb_build_object('ok',false,'motivo','muitas_linhas'); end if;
  for e in select value from jsonb_array_elements(d->'linhas') loop
    v_ch := ag_chave(e->>'telefone');
    if length(v_ch) < 10 then v_inval := v_inval || to_jsonb(coalesce(e->>'telefone','') || ' ' || coalesce(e->>'nome','')); continue; end if;
    v_pl := ag_plano_match(b, e->>'plano');
    v_pn := (select nome from ag_planos where id = v_pl);
    v_existe := exists(select 1 from ag_assinantes where barbearia_id = b and telefone_chave = v_ch);
    insert into ag_assinantes(barbearia_id,nome,telefone,telefone_chave,plano,plano_id,valor,dia_vencimento,status,excluido,desde)
    values(b, nullif(btrim(coalesce(e->>'nome','')),''), e->>'telefone', v_ch,
           coalesce(v_pn, nullif(btrim(coalesce(e->>'plano','')),'')), v_pl,
           nullif(e->>'valor','')::numeric, nullif(e->>'dia_vencimento','')::int, 'ativo', false, ag_hoje())
    on conflict (barbearia_id, telefone_chave) do update set
      nome = coalesce(excluded.nome, ag_assinantes.nome), telefone = excluded.telefone,
      plano = coalesce(excluded.plano, ag_assinantes.plano), plano_id = coalesce(excluded.plano_id, ag_assinantes.plano_id),
      valor = coalesce(excluded.valor, ag_assinantes.valor),
      dia_vencimento = coalesce(excluded.dia_vencimento, ag_assinantes.dia_vencimento),
      status = 'ativo', excluido = false, cancelado_em = null, atualizado_em = now();
    if v_existe then n_upd := n_upd + 1; else n_ins := n_ins + 1; end if;
    v_chaves := v_chaves || v_ch;
    perform ag_cliente_upsert(b, e->>'nome', e->>'telefone');
  end loop;
  if coalesce((d->>'desativar_ausentes')::boolean, false) and cardinality(v_chaves) > 0 then
    update ag_assinantes set status = 'cancelado', cancelado_em = ag_hoje(), atualizado_em = now()
     where barbearia_id = b and not excluido and status <> 'cancelado' and not (telefone_chave = any(v_chaves));
    get diagnostics n_des = row_count;
  end if;
  return jsonb_build_object('ok', true, 'inseridos', n_ins, 'atualizados', n_upd, 'invalidos', v_inval, 'desativados', n_des);
end; $$;

-- recebimentos do clube (base do valor-hora). Pode lançar por assinante ou o total do mês.
create or replace function ag_x_clube_receb(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_de date := coalesce(nullif(d->>'de','')::date, date_trunc('month', ag_hoje())::date);
        v_ate date := coalesce(nullif(d->>'ate','')::date, ag_hoje());
begin
  return jsonb_build_object('ok', true, 'de', v_de, 'ate', v_ate,
    'itens', coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'data',r.data,'valor',r.valor,'assinante_chave',r.assinante_chave,
                 'assinante',(select s.nome from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = r.assinante_chave limit 1),
                 'forma_nome',r.forma_nome,'descricao',r.descricao) order by r.data desc, r.criado_em desc)
               from ag_clube_receb r where r.barbearia_id = b and r.data between v_de and v_ate), '[]'::jsonb),
    'total', (select coalesce(sum(r.valor),0) from ag_clube_receb r where r.barbearia_id = b and r.data between v_de and v_ate));
end; $$;

create or replace function ag_x_clube_receb_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_val numeric := round(coalesce(nullif(d->>'valor','')::numeric, 0), 2); v_ch text; v_id uuid;
begin
  if v_val <= 0 then return jsonb_build_object('ok',false,'motivo','valor'); end if;
  if nullif(btrim(coalesce(d->>'telefone','')),'') is not null then
    v_ch := ag_chave(d->>'telefone');
    if length(v_ch) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
  else
    v_ch := nullif(d->>'assinante_chave','');
  end if;
  insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao)
  values(b, coalesce(nullif(d->>'data','')::date, ag_hoje()), v_val, v_ch, nullif(d->>'forma_nome',''),
         nullif(btrim(coalesce(d->>'descricao','')),''))
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

create or replace function ag_x_clube_receb_remover(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare n int;
begin
  delete from ag_clube_receb where barbearia_id = b and id = nullif(d->>'id','')::uuid;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0);
end; $$;

-- ---------------------------------------------------------------- caixa
create or replace function ag_x_caixa(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_dia date := coalesce(nullif(d->>'data','')::date, ag_hoje());
begin
  return jsonb_build_object('ok', true, 'data', v_dia,
    'pagamentos', coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'forma_nome',p.forma_nome,'valor',p.valor,
         'taxa_valor',p.taxa_valor,'agendamento_id',p.agendamento_id,'venda_ref',p.venda_ref,'cliente',g.cliente_nome,
         'inicio',to_char(g.inicio,'HH24:MI'),
         'barbeiro',(select coalesce(br.apelido,br.nome) from ag_barbeiros br where br.id = coalesce(g.barbeiro_id,
                       (select v.barbeiro_id from ag_vendas_produtos v where v.venda_ref = p.venda_ref limit 1))),
         'descricao', case when p.agendamento_id is not null
                           then (select string_agg(i.nome, ' + ') from ag_agendamento_servicos i where i.agendamento_id = p.agendamento_id)
                           else (select string_agg(v.qtd || 'x ' || v.nome, ', ') from ag_vendas_produtos v where v.venda_ref = p.venda_ref) end)
         order by p.criado_em)
       from ag_pagamentos p left join ag_agendamentos g on g.id = p.agendamento_id
      where p.barbearia_id = b and p.data = v_dia), '[]'::jsonb),
    'movimentos', coalesce((select jsonb_agg(to_jsonb(m) order by m.criado_em) from ag_caixa_mov m
                             where m.barbearia_id = b and m.data = v_dia), '[]'::jsonb),
    'por_forma', coalesce((select jsonb_agg(jsonb_build_object('forma',z.forma,'recebido',z.recebido,'taxas',z.taxas,
                     'entradas',z.entradas,'saidas',z.saidas,'saldo',z.recebido + z.entradas - z.saidas) order by z.forma)
       from (select u.forma, sum(u.recebido) recebido, sum(u.taxas) taxas, sum(u.entradas) entradas, sum(u.saidas) saidas
               from (select p.forma_nome forma, p.valor recebido, p.taxa_valor taxas, 0::numeric entradas, 0::numeric saidas
                       from ag_pagamentos p where p.barbearia_id = b and p.data = v_dia
                     union all
                     select m.forma_nome, 0, 0, case when m.tipo in ('entrada','abertura') then m.valor else 0 end,
                            case when m.tipo = 'saida' then m.valor else 0 end
                       from ag_caixa_mov m where m.barbearia_id = b and m.data = v_dia) u
              group by u.forma) z), '[]'::jsonb),
    'dinheiro_esperado', (select coalesce(sum(q.x),0) from (
         select p.valor x from ag_pagamentos p where p.barbearia_id = b and p.data = v_dia and lower(p.forma_nome) = 'dinheiro'
         union all
         select case when m.tipo = 'saida' then -m.valor else m.valor end from ag_caixa_mov m
          where m.barbearia_id = b and m.data = v_dia and lower(m.forma_nome) = 'dinheiro') q),
    'fechamento', (select to_jsonb(f) from ag_caixa_fech f where f.barbearia_id = b and f.data = v_dia));
end; $$;

create or replace function ag_x_caixa_mov(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_val numeric := round(coalesce(nullif(d->>'valor','')::numeric, 0), 2); v_id uuid;
begin
  if coalesce(d->>'tipo','') not in ('entrada','saida','abertura') then return jsonb_build_object('ok',false,'motivo','tipo'); end if;
  if v_val <= 0 then return jsonb_build_object('ok',false,'motivo','valor'); end if;
  insert into ag_caixa_mov(barbearia_id, data, tipo, forma_nome, valor, descricao)
  values(b, coalesce(nullif(d->>'data','')::date, ag_hoje()), d->>'tipo',
         coalesce(nullif(btrim(coalesce(d->>'forma_nome','')),''), 'Dinheiro'), v_val, nullif(btrim(coalesce(d->>'descricao','')),''))
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

create or replace function ag_x_caixa_mov_remover(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare n int;
begin
  delete from ag_caixa_mov where barbearia_id = b and id = nullif(d->>'id','')::uuid;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0);
end; $$;

create or replace function ag_x_caixa_fechar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_dia date := coalesce(nullif(d->>'data','')::date, ag_hoje()); v_esp numeric; v_cont numeric := nullif(d->>'contado','')::numeric;
begin
  select coalesce(sum(q.x),0) into v_esp from (
    select p.valor x from ag_pagamentos p where p.barbearia_id = b and p.data = v_dia and lower(p.forma_nome) = 'dinheiro'
    union all
    select case when m.tipo = 'saida' then -m.valor else m.valor end from ag_caixa_mov m
     where m.barbearia_id = b and m.data = v_dia and lower(m.forma_nome) = 'dinheiro') q;
  insert into ag_caixa_fech(barbearia_id, data, dinheiro_esperado, dinheiro_contado, obs)
  values(b, v_dia, v_esp, v_cont, nullif(btrim(coalesce(d->>'obs','')),''))
  on conflict (barbearia_id, data) do update set dinheiro_esperado = excluded.dinheiro_esperado,
     dinheiro_contado = excluded.dinheiro_contado, obs = excluded.obs, fechado_em = now();
  return jsonb_build_object('ok', true, 'esperado', v_esp, 'contado', v_cont, 'diferenca', coalesce(v_cont,0) - v_esp);
end; $$;

-- venda de produto no balcão (sem agendamento)
create or replace function ag_x_venda(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_ref uuid := gen_random_uuid(); v_dia date := coalesce(nullif(d->>'data','')::date, ag_hoje());
  v_barb uuid := nullif(d->>'barbeiro_id','')::uuid; br ag_barbeiros; c ag_config;
  e jsonb; pr ag_produtos; fp ag_formas_pagamento;
  v_qtd int; v_preco numeric; v_sub numeric := 0; v_desc numeric; v_total numeric; v_pago numeric := 0;
  v_taxa numeric := 0; v_val numeric; v_fator numeric; v_ratio numeric; n int := 0;
begin
  select * into c from ag_config where barbearia_id = b;
  if v_barb is not null then
    select * into br from ag_barbeiros where id = v_barb and barbearia_id = b;
    if br.id is null then return jsonb_build_object('ok',false,'motivo','barbeiro'); end if;
  end if;
  for e in select value from jsonb_array_elements(coalesce(d->'produtos','[]'::jsonb)) loop
    select * into pr from ag_produtos where id = nullif(e->>'produto_id','')::uuid and barbearia_id = b;
    if pr.id is null then continue; end if;
    v_qtd := greatest(coalesce(nullif(e->>'qtd','')::int, 1), 1);
    v_preco := greatest(coalesce(nullif(e->>'preco_unit','')::numeric, pr.preco), 0);
    insert into ag_vendas_produtos(barbearia_id,venda_ref,barbeiro_id,data,produto_id,nome,qtd,preco_unit,total,comissao_pct)
    values(b, v_ref, v_barb, v_dia, pr.id, pr.nome, v_qtd, v_preco, round(v_qtd * v_preco, 2),
           case when v_barb is null then 0 else coalesce(pr.comissao_pct, br.comissao_produto, 0) end);
    if pr.estoque is not null then update ag_produtos set estoque = estoque - v_qtd where id = pr.id; end if;
    v_sub := v_sub + round(v_qtd * v_preco, 2);
    n := n + 1;
  end loop;
  if n = 0 then return jsonb_build_object('ok',false,'motivo','vazio'); end if;
  v_desc := least(greatest(coalesce(nullif(d->>'desconto','')::numeric, 0), 0), v_sub);
  v_total := v_sub - v_desc;
  for e in select value from jsonb_array_elements(coalesce(d->'pagamentos','[]'::jsonb)) loop
    v_val := round(coalesce(nullif(e->>'valor','')::numeric, 0), 2);
    if v_val <= 0 then continue; end if;
    select * into fp from ag_formas_pagamento where id = nullif(e->>'forma_id','')::uuid and barbearia_id = b;
    if fp.id is null then raise exception 'motivo:forma'; end if;
    insert into ag_pagamentos(barbearia_id,venda_ref,data,forma_id,forma_nome,valor,taxa_pct,taxa_valor)
    values(b, v_ref, v_dia, fp.id, fp.nome, v_val, fp.taxa_pct, round(v_val * fp.taxa_pct / 100, 2));
    v_pago := v_pago + v_val;
    v_taxa := v_taxa + round(v_val * fp.taxa_pct / 100, 2);
  end loop;
  if abs(v_pago - v_total) > 0.009 then raise exception 'motivo:pagamento_diferente'; end if;
  v_fator := case when v_sub > 0 then v_total / v_sub else 1 end;
  v_ratio := case when c.comissao_desconta_taxa and v_total > 0 then v_taxa / v_total else 0 end;
  update ag_vendas_produtos v set valor_final = round(v.total * v_fator, 2),
         comissao_valor = round(round(v.total * v_fator, 2) * (1 - v_ratio) * v.comissao_pct / 100, 2)
   where v.venda_ref = v_ref;
  return jsonb_build_object('ok', true, 'venda_ref', v_ref, 'total', v_total);
end; $$;

create or replace function ag_x_venda_desfazer(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_ref uuid := nullif(d->>'venda_ref','')::uuid; r record; n int;
begin
  for r in select produto_id, qtd from ag_vendas_produtos where barbearia_id = b and venda_ref = v_ref loop
    update ag_produtos set estoque = estoque + r.qtd where id = r.produto_id and estoque is not null;
  end loop;
  delete from ag_vendas_produtos where barbearia_id = b and venda_ref = v_ref;
  get diagnostics n = row_count;
  delete from ag_pagamentos where barbearia_id = b and venda_ref = v_ref;
  return jsonb_build_object('ok', n > 0);
end; $$;

-- ---------------------------------------------------------------- relatório
-- bruto = serviços + produtos + clube; comissões; taxas; casa = bruto − comissões − taxas
-- clube: valor_hora = recebido no período ÷ horas de clube atendidas (concluídas ou confirmadas que já passaram)
create or replace function ag_x_relatorio(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  v_de date := coalesce(nullif(d->>'de','')::date, date_trunc('month', ag_hoje())::date);
  v_ate date := coalesce(nullif(d->>'ate','')::date, ag_hoje());
  v_agora timestamp := ag_agora();
  v_reg numeric; v_pool numeric; v_horas numeric; v_vh numeric;
  v_serv numeric; v_prod numeric; v_taxas numeric; v_com numeric;
  v_barbs jsonb; v_formas jsonb; v_top jsonb; v_cont jsonb;
begin
  if v_ate < v_de then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  select coalesce(sum(valor),0) into v_reg from ag_clube_receb where barbearia_id = b and data between v_de and v_ate;
  v_pool := coalesce(nullif(d->>'clube_recebido','')::numeric, v_reg);

  select coalesce(sum(i.duracao_min),0) / 60.0 into v_horas
    from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
   where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube
     and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora));
  v_vh := case when v_horas > 0 then v_pool / v_horas else 0 end;

  select coalesce(sum(i.valor_final),0) into v_serv
    from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
   where g.barbearia_id = b and g.data between v_de and v_ate and g.status = 'concluido' and not i.is_clube;
  select coalesce(sum(valor_final),0) into v_prod from ag_vendas_produtos where barbearia_id = b and data between v_de and v_ate;
  select coalesce(sum(taxa_valor),0) into v_taxas from ag_pagamentos where barbearia_id = b and data between v_de and v_ate;

  select coalesce(jsonb_agg(jsonb_build_object(
      'barbeiro_id', x.id, 'nome', coalesce(x.apelido, x.nome), 'ativo', x.ativo,
      'atendimentos', x.atend, 'servicos', x.serv, 'comissao_servicos', x.com_serv,
      'produtos', x.prod, 'comissao_produtos', x.com_prod,
      'horas_clube', round(x.horas, 2), 'fatia_clube', round(x.horas * v_vh, 2), 'pct_clube', x.pct_clube,
      'comissao_clube', round(x.horas * v_vh * x.pct_clube / 100, 2),
      'total_comissao', round(x.com_serv + x.com_prod + x.horas * v_vh * x.pct_clube / 100, 2))
      order by (x.serv + x.prod + x.horas * v_vh) desc, x.ordem), '[]'::jsonb) into v_barbs
  from (
    select br.id, br.nome, br.apelido, br.ativo, br.ordem, br.comissao_clube pct_clube,
      (select count(*) from ag_agendamentos g where g.barbeiro_id = br.id and g.data between v_de and v_ate
          and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))) atend,
      (select coalesce(sum(i.valor_final),0) from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and g.status = 'concluido' and not i.is_clube) serv,
      (select coalesce(sum(i.comissao_valor),0) from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and g.status = 'concluido' and not i.is_clube) com_serv,
      (select coalesce(sum(v.valor_final),0) from ag_vendas_produtos v where v.barbeiro_id = br.id and v.data between v_de and v_ate) prod,
      (select coalesce(sum(v.comissao_valor),0) from ag_vendas_produtos v where v.barbeiro_id = br.id and v.data between v_de and v_ate) com_prod,
      (select coalesce(sum(i.duracao_min),0) / 60.0 from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and i.is_clube
            and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))) horas
      from ag_barbeiros br where br.barbearia_id = b
  ) x
  where x.ativo or x.atend > 0 or x.serv > 0 or x.prod > 0 or x.horas > 0;
  select coalesce(sum((e->>'total_comissao')::numeric),0) into v_com from jsonb_array_elements(v_barbs) e;

  select coalesce(jsonb_agg(jsonb_build_object('forma',z.forma_nome,'valor',z.v,'taxa',z.t,'liquido',z.v - z.t,'qtd',z.n)
         order by z.v desc), '[]'::jsonb) into v_formas
    from (select forma_nome, sum(valor) v, sum(taxa_valor) t, count(*) n from ag_pagamentos
           where barbearia_id = b and data between v_de and v_ate group by forma_nome) z;

  select coalesce(jsonb_agg(jsonb_build_object('nome',z.nome,'qtd',z.n,'valor',z.v,'clube',z.cl) order by z.n desc, z.v desc), '[]'::jsonb)
    into v_top
    from (select i.nome, count(*) n, coalesce(sum(i.valor_final),0) v, bool_or(i.is_clube) cl
            from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
           where g.barbearia_id = b and g.data between v_de and v_ate
             and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
           group by i.nome order by count(*) desc limit 15) z;

  select jsonb_build_object(
     'total', count(*),
     'concluidos', count(*) filter (where g.status = 'concluido'),
     'confirmados', count(*) filter (where g.status = 'confirmado'),
     'cancelados', count(*) filter (where g.status = 'cancelado'),
     'faltas', count(*) filter (where g.status = 'nao_compareceu'),
     'pelo_site', count(*) filter (where g.origem = 'site'),
     'pelo_painel', count(*) filter (where g.origem = 'painel'),
     'clube', count(*) filter (where g.is_clube and g.status in ('confirmado','concluido')),
     'fila', (select count(*) from ag_fila_espera f where f.barbearia_id = b
                and (f.criado_em at time zone 'America/Sao_Paulo')::date between v_de and v_ate),
     'novos_clientes', (select count(*) from ag_clientes cl where cl.barbearia_id = b
                and (cl.criado_em at time zone 'America/Sao_Paulo')::date between v_de and v_ate))
    into v_cont from ag_agendamentos g where g.barbearia_id = b and g.data between v_de and v_ate;

  return jsonb_build_object('ok', true, 'de', v_de, 'ate', v_ate,
    'bruto', v_serv + v_prod + v_pool, 'servicos', v_serv, 'produtos', v_prod,
    'clube', jsonb_build_object('registrado', v_reg, 'usado', v_pool, 'horas', round(v_horas, 2), 'valor_hora', round(v_vh, 2)),
    'taxas', v_taxas, 'comissoes', v_com, 'casa', v_serv + v_prod + v_pool - v_com - v_taxas,
    'barbeiros', v_barbs, 'formas', v_formas, 'top_servicos', v_top, 'contagem', v_cont,
    'desconta_taxa', (select comissao_desconta_taxa from ag_config where barbearia_id = b));
end; $$;

-- ---------------------------------------------------------------- ponto de entrada
create or replace function ag_adm(p_barbearia uuid, p_pin text, p_acao text, p_dados jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb := coalesce(p_dados, '{}'::jsonb);
begin
  if not ag_adm_ok(p_barbearia, p_pin) then
    return jsonb_build_object('ok', false, 'motivo', 'senha'); end if;
  begin
    case p_acao
      when 'dados'               then return ag_x_dados(p_barbearia, d);
      when 'metrics'             then return ag_x_metrics(p_barbearia, d);
      when 'dia'                 then return ag_x_dia(p_barbearia, d);
      when 'agendar'             then return ag_x_agendar(p_barbearia, d);
      when 'status'              then return ag_x_status(p_barbearia, d);
      when 'remarcar'            then return ag_x_remarcar(p_barbearia, d);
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
      when 'assinante_salvar'    then return ag_x_assinante_salvar(p_barbearia, d);
      when 'assinante_remover'   then return ag_x_assinante_remover(p_barbearia, d);
      when 'assinantes_importar' then return ag_x_assinantes_importar(p_barbearia, d);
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

-- itens de clube agendados pelo site antes desta versão
update ag_agendamento_servicos i set is_clube = true
  from ag_servicos s where s.id = i.servico_id and s.is_clube and not i.is_clube;

-- só o ponto de entrada fica na API; as funções internas não
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'ag\_x\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.f);
  end loop;
end $$;
grant execute on function ag_adm(uuid, text, text, jsonb) to anon, authenticated;
