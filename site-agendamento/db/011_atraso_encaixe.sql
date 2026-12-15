-- ============================================================================
-- 011: assinante com a mensalidade em atraso consegue marcar, com aviso.
--      E o agendamento só fica marcado como "Encaixe" quando o horário precisou.
--
-- Em atraso = contrato marcado "inadimplente" no Clube, ou cobrança MANUAL vencida
-- (vencimento antes de hoje, sem pagamento). Quem paga pelo Agenda Serviço só fica
-- em atraso se o contrato for marcado inadimplente: o painel não sabe se pagou lá.
--
-- Painel (ag_x_agendar): devolve o motivo 'inadimplente' com os detalhes; o painel
--   pergunta "Cliente inadimplente, marcar mesmo assim?" e manda de novo com atraso_ok.
--   Contrato inadimplente continua podendo marcar os serviços do plano dele.
-- Site (ag_reconhecer e ag_agendar): o assinante em atraso vê "Seu plano mensal venceu
--   dia ..." e escolhe "Pagar agora" (abre o link de pagamento) ou "Pagar na barbearia".
--   A escolha vai na observação do agendamento. O valor não aparece no site.
--   ag_agendar ganha uma versão com p_pagamento; a antiga continua valendo.
-- Configurações: link de pagamento (geral e por plano), se o site deixa o assinante
--   em atraso marcar e depois de quantos dias de atraso o site bloqueia.
-- Encaixe: ag_x_agendar e ag_x_remarcar só marcam encaixe quando o horário fica fora
--   do expediente, passa do fechamento ou cai em cima de outro horário ou de um
--   bloqueio. Os já marcados como encaixe em horário normal perdem a etiqueta.
--
-- Só mexe nas tabelas e funções ag_* do sistema novo. Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- colunas novas
-- (não ficam visíveis para o público: ag_config só libera colunas escolhidas, ver 004a)
alter table ag_config
  add column if not exists clube_link_pagamento text,
  add column if not exists atraso_site          boolean not null default true,
  add column if not exists atraso_dias_max      int     not null default 0;
alter table ag_planos
  add column if not exists link_pagamento text;

-- ---------------------------------------------------------------- link de pagamento
-- só aceita https:// e caracteres de endereço (nada de espaço, aspas ou < >)
create or replace function ag_link_ok(p text) returns text
language sql immutable set search_path = public as $$
  select case when length(btrim(p)) <= 500
               and btrim(p) ~ '^https://[A-Za-z0-9._~:/?#@!$&()*+,;=%-]+$' then btrim(p) end $$;

-- ---------------------------------------------------------------- atraso do assinante
-- null = em dia. Senão: contrato, qtd e valor das vencidas, a mais antiga e há quantos dias.
create or replace function ag_atraso(b uuid, p_chave text) returns jsonb
language sql stable set search_path = public as $$
  with s as (
    select s.status, s.recorrencia from ag_assinantes s
     where s.barbearia_id = b and s.telefone_chave = p_chave and not s.excluido
     order by (s.status = 'inadimplente') desc, (s.status = 'ativo') desc
     limit 1
  ), v as (
    select count(*)::int qtd, coalesce(sum(x.valor), 0)::numeric(10,2) valor, min(x.vencimento) venc
      from ag_cob_ciclos(b, ag_hoje() - 400, ag_hoje() - 1, p_chave) x
     where x.status = 'vencida'
  )
  select case when s.status = 'inadimplente' or v.qtd > 0 then
           jsonb_build_object('contrato', s.status, 'qtd', v.qtd, 'valor', v.valor,
                              'vencimento', v.venc, 'dias', ag_hoje() - v.venc,
                              'recorrencia', coalesce(s.recorrencia, 'mensal')) end
    from s cross join v $$;

-- site: o assinante em atraso ainda pode marcar? (Configurações > Clube)
create or replace function ag_atraso_site(b uuid, p_atraso jsonb) returns boolean
language sql stable set search_path = public as $$
  select coalesce((select c.atraso_site and (c.atraso_dias_max <= 0 or (p_atraso->>'dias') is null
                                             or (p_atraso->>'dias')::int <= c.atraso_dias_max)
                     from ag_config c where c.barbearia_id = b), true) $$;

-- link de pagamento do assinante: o do plano dele, senão o geral
create or replace function ag_link_pagamento(b uuid, p_chave text) returns text
language sql stable set search_path = public as $$
  select coalesce(
    (select ag_link_ok(p.link_pagamento)
       from ag_assinantes a
       join ag_planos p on p.barbearia_id = a.barbearia_id
                       and (p.id = a.plano_id or (a.plano_id is null and lower(btrim(p.nome)) = lower(btrim(a.plano))))
      where a.barbearia_id = b and a.telefone_chave = p_chave and not a.excluido
        and ag_link_ok(p.link_pagamento) is not null
      order by (a.status = 'ativo') desc
      limit 1),
    (select ag_link_ok(c.clube_link_pagamento) from ag_config c where c.barbearia_id = b)) $$;

-- ---------------------------------------------------------------- plano: inadimplente continua com o plano
create or replace function ag_plano_servicos(p_barbearia uuid, p_chave text) returns uuid[]
language sql stable set search_path = public as $$
  select p.servicos
    from ag_assinantes a
    join ag_planos p on p.barbearia_id = a.barbearia_id and p.ativo
                    and (p.id = a.plano_id or (a.plano_id is null and lower(btrim(p.nome)) = lower(btrim(a.plano))))
   where a.barbearia_id = p_barbearia and a.telefone_chave = p_chave
     and a.status in ('ativo','inadimplente') and not a.excluido
   order by (a.status = 'ativo') desc
   limit 1 $$;

-- ---------------------------------------------------------------- site: reconhecer o telefone
-- igual à 004b, mais: contrato inadimplente também é reconhecido como assinante, e quem
-- está em atraso recebe "atraso" (vencimento, se o plano é mensal, se pode marcar e o link).
create or replace function ag_reconhecer(p_barbearia uuid, p_telefone text)
returns json language plpgsql security definer set search_path = public as $$
declare v_ch text := ag_chave(p_telefone); a ag_assinantes; p ag_planos; v_atr jsonb;
begin
  select * into a from ag_assinantes
   where barbearia_id = p_barbearia and telefone_chave = v_ch
     and status in ('ativo','inadimplente') and not excluido
   order by (status = 'ativo') desc
   limit 1;
  if a.id is null then return json_build_object('assinante', false); end if;
  select * into p from ag_planos
   where barbearia_id = p_barbearia and ativo
     and (id = a.plano_id or (a.plano_id is null and lower(btrim(nome)) = lower(btrim(a.plano))))
   limit 1;
  v_atr := ag_atraso(p_barbearia, v_ch);
  return json_build_object('assinante', true,
    'nome', split_part(btrim(coalesce(a.nome,'')), ' ', 1),
    'plano', coalesce(p.nome, a.plano),
    'servicos', case when p.id is not null and cardinality(p.servicos) > 0 then to_json(p.servicos) end,
    'atraso', case when v_atr is not null then json_build_object(
        'vencimento',   v_atr->>'vencimento',
        'mensal',       v_atr->>'recorrencia' = 'mensal',
        'pode_agendar', ag_atraso_site(p_barbearia, v_atr),
        'link',         ag_link_pagamento(p_barbearia, v_ch)) end);
end; $$;

-- ---------------------------------------------------------------- site: agendar
-- p_pagamento: 'agora' (abriu o link) | 'barbearia' | null. Só vale para quem está em atraso.
create or replace function ag_agendar(
  p_barbearia uuid, p_barbeiro uuid, p_data date, p_inicio time,
  p_cliente_nome text, p_cliente_telefone text,
  p_servico_id uuid, p_adicional_id uuid, p_pagamento text)
returns json language plpgsql security definer set search_path = public as $$
declare
  c ag_config; v_chave text := ag_chave(p_cliente_telefone);
  v_sp ag_servicos; v_sa ag_servicos; v_ass ag_assinantes;
  v_dur int; v_fimm int; v_fim time; v_ag uuid; v_cnt int; v_conf text; v_plano uuid[];
  v_nome text := btrim(coalesce(p_cliente_nome,''));
  v_agora timestamp := ag_agora(); v_hoje date := ag_agora()::date;
  v_atr jsonb; v_obs text;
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

  -- assinante (em dia ou com a mensalidade atrasada)
  select * into v_ass from ag_assinantes
   where barbearia_id = p_barbearia and telefone_chave = v_chave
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
    insert into ag_agendamentos(barbearia_id,barbeiro_id,cliente_nome,cliente_telefone,cliente_chave,data,inicio,fim,duracao_min,is_clube,origem,obs)
    values(p_barbearia,p_barbeiro,v_nome,p_cliente_telefone,v_chave,p_data,p_inicio,v_fim,v_dur,v_sp.is_clube,'site',v_obs)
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

-- a versão antiga (site aberto antes desta atualização) passa pela nova, sem escolha de pagamento
create or replace function ag_agendar(
  p_barbearia uuid, p_barbeiro uuid, p_data date, p_inicio time,
  p_cliente_nome text, p_cliente_telefone text,
  p_servico_id uuid, p_adicional_id uuid)
returns json language sql security definer set search_path = public as $$
  select ag_agendar(p_barbearia, p_barbeiro, p_data, p_inicio, p_cliente_nome, p_cliente_telefone,
                    p_servico_id, p_adicional_id, null::text) $$;

-- ---------------------------------------------------------------- painel: agendar
-- igual à 004c, mais: atraso_ok (o painel já perguntou "marcar mesmo assim?"), contrato
-- inadimplente marca serviço do clube, e encaixe só fica marcado quando o horário precisou.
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
  v_dur int := 0; v_clube boolean := false; v_fimm int; v_fim time;
  v_rec uuid; v_dia date; k int; v_ag uuid; v_cnt int; v_mot text; v_enc_k boolean; v_atr jsonb;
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
     where barbearia_id = b and telefone_chave = v_chave and status in ('ativo','inadimplente') and not excluido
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
    if length(v_nome) < 2 then v_nome := btrim(coalesce(v_ass.nome,'')); end if;
  end if;
  if length(v_nome) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;

  -- mensalidade em atraso: o painel avisa e só marca depois do "marcar mesmo assim"
  if not v_atraso_ok then
    v_atr := ag_atraso(b, v_chave);
    if v_atr is not null then
      return jsonb_build_object('ok',false,'motivo','inadimplente','atraso',v_atr); end if;
  end if;

  if v_sem > 0 and v_vezes > 1 then v_rec := gen_random_uuid(); else v_vezes := 1; end if;

  for k in 0 .. v_vezes - 1 loop
    v_dia := v_data0 + (k * v_sem * 7);
    v_mot := null; v_enc_k := false;
    perform pg_advisory_xact_lock(hashtext(v_barb::text || v_dia::text));
    -- confere sempre; com "Encaixe" o problema de horário é aceito e só então fica marcado como encaixe
    if v_fimm > ag_t2m(c.fechamento) then v_mot := 'fora_expediente';
    elsif not exists(select 1 from ag_horarios where barbeiro_id = v_barb and dow = extract(dow from v_dia)::int
                       and inicio <= v_ini and fim >= v_fim) then v_mot := 'fora_horario';
    else v_mot := ag_conflito(b, v_barb, v_dia, v_ini, v_fim, null);
    end if;
    if v_mot is not null and v_enc then v_enc_k := true; v_mot := null; end if;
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
        values(b,v_barb,v_nome,v_tel,v_chave,v_dia,v_ini,v_fim,v_dur,v_clube,'painel',v_obs,v_enc_k,v_rec)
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

-- ---------------------------------------------------------------- painel: remarcar (e arrastar)
-- igual à 006; encaixe passa a valer para o horário novo (horário normal tira a etiqueta)
create or replace function ag_x_remarcar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare ag ag_agendamentos; c ag_config;
  v_barb uuid; v_dia date; v_ini time; v_dur int; v_fimm int; v_fim time; v_conf text;
  v_enc boolean := coalesce((d->>'encaixe')::boolean, false);
  v_forcar boolean := coalesce((d->>'forcar')::boolean, false);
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
  -- outro profissional: ele precisa fazer os serviços do agendamento (forcar/encaixe passa por cima)
  if v_barb <> ag.barbeiro_id and not (v_enc or v_forcar) and exists(
       select 1 from ag_agendamento_servicos i
        where i.agendamento_id = ag.id and i.servico_id is not null and not ag_faz(v_barb, i.servico_id)) then
    return jsonb_build_object('ok',false,'motivo','nao_faz'); end if;
  select coalesce(sum(case when i.servico_id is not null then ag_dur(v_barb, i.servico_id) else i.duracao_min end),0)::int
    into v_dur from ag_agendamento_servicos i where i.agendamento_id = ag.id;
  if v_dur <= 0 then v_dur := ag.duracao_min; end if;
  v_fimm := ag_t2m(v_ini) + v_dur;
  if v_fimm > 1439 then return jsonb_build_object('ok',false,'motivo','fora_expediente'); end if;
  v_fim := ag_m2t(v_fimm);
  perform pg_advisory_xact_lock(hashtext(v_barb::text || v_dia::text));
  -- confere sempre; com "Encaixe" o problema de horário é aceito e só então fica marcado como encaixe
  if v_fimm > ag_t2m(c.fechamento) then v_conf := 'fora_expediente';
  elsif not exists(select 1 from ag_horarios where barbeiro_id = v_barb and dow = extract(dow from v_dia)::int
                     and inicio <= v_ini and fim >= v_fim) then v_conf := 'fora_horario';
  else v_conf := ag_conflito(b, v_barb, v_dia, v_ini, v_fim, ag.id);
  end if;
  if v_conf is not null and not v_enc then return jsonb_build_object('ok',false,'motivo',v_conf); end if;
  update ag_agendamentos set barbeiro_id = v_barb, data = v_dia, inicio = v_ini, fim = v_fim, duracao_min = v_dur,
         encaixe = (v_conf is not null), atualizado_em = now()
   where id = ag.id;
  -- trocou de profissional: tempo e preço passam a ser os dele (clube continua sem cobrança)
  update ag_agendamento_servicos
     set duracao_min = ag_dur(v_barb, servico_id),
         preco = case when v_barb <> ag.barbeiro_id and not is_clube then ag_preco(v_barb, servico_id) else preco end
   where agendamento_id = ag.id and servico_id is not null;
  return jsonb_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- painel: clientes
-- igual à 009, mais "atraso" quando a busca é um telefone (formulário de agendamento)
create or replace function ag_x_clientes(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare q text := nullif(btrim(coalesce(d->>'busca','')),''); dg text; v jsonb;
begin
  dg := regexp_replace(coalesce(q,''), '\D', '', 'g');
  select coalesce(jsonb_agg(z.j order by z.rn), '[]'::jsonb) into v from (
    select row_number() over (order by case when q is null then st.ultima end desc nulls last, cl.nome) rn,
      jsonb_build_object('chave',cl.chave,'nome',cl.nome,'telefone',cl.telefone,'nascimento',cl.nascimento,'obs',cl.obs,
        'visitas',st.visitas,'ultima',st.ultima,'proxima',st.proxima,'gasto',coalesce(pg.gasto,0),
        'faltas',st.faltas,'cancelamentos',st.cancelamentos,
        'assinante',(asg.id is not null),'plano',asg.plano,
        'atraso',case when length(dg) >= 10 then ag_atraso(b, cl.chave) end) j
      from ag_clientes cl
      left join lateral (select count(*) filter (where g.status = 'concluido' or (g.status = 'confirmado' and g.data < ag_hoje())) visitas,
                                max(g.data) filter (where g.status in ('concluido','confirmado') and g.data <= ag_hoje()) ultima,
                                min(g.data) filter (where g.status = 'confirmado' and g.data >= ag_hoje()) proxima,
                                count(*) filter (where g.status = 'nao_compareceu') faltas,
                                count(distinct ag_cli_ref(g.recorrencia_id, g.id, g.cancelado_em))
                                  filter (where g.status = 'cancelado' and g.cancelado_por is distinct from 'barbearia') cancelamentos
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

-- ---------------------------------------------------------------- painel: configurações
-- igual à 009, mais o link de pagamento e as regras do site para quem está em atraso
create or replace function ag_x_config_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_link text := nullif(btrim(coalesce(d->>'clube_link_pagamento','')),'');
begin
  if v_link is not null and ag_link_ok(v_link) is null then
    return jsonb_build_object('ok',false,'motivo','link'); end if;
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
    atualizado_em = now()
  where barbearia_id = b;
  return jsonb_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- painel: planos
-- igual à 004c, mais o link de pagamento do plano (vazio = usa o geral)
create or replace function ag_x_plano_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid := nullif(d->>'id','')::uuid; v_nome text := btrim(coalesce(d->>'nome','')); v_serv uuid[];
  v_link text := nullif(btrim(coalesce(d->>'link_pagamento','')),'');
begin
  if length(v_nome) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;
  if v_link is not null and ag_link_ok(v_link) is null then
    return jsonb_build_object('ok',false,'motivo','link'); end if;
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
    ordem = coalesce(nullif(d->>'ordem','')::int, ordem),
    link_pagamento = case when d ? 'link_pagamento' then ag_link_ok(v_link) else link_pagamento end
  where id = v_id;
  update ag_assinantes set plano = v_nome where barbearia_id = b and plano_id = v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

-- ---------------------------------------------------------------- encaixes antigos em horário normal
-- Só os que aparecem na agenda. Mexe só na coluna encaixe: os gatilhos de avisos (006) e
-- de histórico (009) olham status, data, início e profissional, então não disparam.
update ag_agendamentos a set encaixe = false
  from ag_config c
 where c.barbearia_id = a.barbearia_id
   and a.encaixe and a.status in ('confirmado','concluido')
   and a.fim > a.inicio and ag_t2m(a.fim) <= ag_t2m(c.fechamento)
   and exists(select 1 from ag_horarios h where h.barbeiro_id = a.barbeiro_id
               and h.dow = extract(dow from a.data)::int and h.inicio <= a.inicio and h.fim >= a.fim)
   and ag_conflito(a.barbearia_id, a.barbeiro_id, a.data, a.inicio, a.fim, a.id) is null;

-- ---------------------------------------------------------------- permissões
-- o site chama ag_reconhecer e ag_agendar (as duas versões); o resto fica só por dentro
revoke all on function ag_agendar(uuid,uuid,date,time,text,text,uuid,uuid,text) from public;
grant execute on function ag_agendar(uuid,uuid,date,time,text,text,uuid,uuid,text) to anon, authenticated;
grant execute on function ag_agendar(uuid,uuid,date,time,text,text,uuid,uuid), ag_reconhecer(uuid,text)
  to anon, authenticated;
revoke all on function ag_link_ok(text), ag_atraso(uuid,text), ag_atraso_site(uuid,jsonb),
  ag_link_pagamento(uuid,text), ag_plano_servicos(uuid,text)
  from public, anon, authenticated;
revoke all on function ag_x_agendar(uuid,jsonb), ag_x_remarcar(uuid,jsonb), ag_x_clientes(uuid,jsonb),
  ag_x_config_salvar(uuid,jsonb), ag_x_plano_salvar(uuid,jsonb)
  from public, anon, authenticated;
