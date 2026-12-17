-- ============================================================================
-- 029: promoção de segunda a quarta (ou nos dias que a barbearia escolher).
--
--   · Painel › Promoções: nome, liga/desliga, dias da semana (seg, ter e qua já
--     vêm marcados no painel), horário e período opcionais, profissionais
--     (nenhum marcado = todos) e o preço da promoção de cada serviço.
--     Ler: qualquer pessoa do painel (o preço aparece ao agendar).
--     Mudar: quem mexe nas Configurações.
--   · O preço da promoção vale no site e no painel, para todos os clientes, no
--     dia e no horário do atendimento. Membro do clube paga o menor entre o preço
--     com o desconto de membro e o da promoção (os dois nunca se somam). Serviço
--     do clube continua sem cobrança.
--   · Remarcar recalcula o preço quando troca o profissional ou quando a
--     promoção do horário novo é outra (ex.: de terça para quinta).
--   · Site: ag_promos_site devolve só as promoções ligadas e não vencidas, com os
--     serviços e os profissionais que aparecem no site.
--
-- Só mexe no que é do sistema novo (ag_*). Pode rodar de novo.
-- ============================================================================

create table if not exists ag_promocoes(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  nome text not null default 'Promoção de segunda a quarta',
  ativo boolean not null default false,
  dias int[] not null default '{1,2,3}',                 -- dias da semana (0 = domingo ... 6 = sábado)
  hora_ini time,                                         -- opcional: só para quem começa nesse horário
  hora_fim time,
  data_ini date,                                         -- opcional: só nesse período
  data_fim date,
  barbeiros uuid[] not null default '{}',                -- vazio = todos os profissionais
  precos jsonb not null default '{}'::jsonb,             -- {id do serviço: preço da promoção}
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check ((hora_ini is null) = (hora_fim is null)),
  check (hora_fim is null or hora_fim > hora_ini),
  check (data_ini is null or data_fim is null or data_fim >= data_ini)
);
create index if not exists ag_promocoes_barbearia on ag_promocoes(barbearia_id);
alter table ag_promocoes enable row level security;
revoke all on table ag_promocoes from public, anon, authenticated;

-- preço da promoção de um serviço com um profissional, num dia e horário (null = sem promoção)
create or replace function ag_promo_preco(b uuid, p_barbeiro uuid, p_servico uuid, p_data date, p_ini time) returns numeric
language sql stable set search_path = public as $$
  select min(case when (p.precos->>p_servico::text) ~ '^[0-9]{1,7}([.][0-9]{1,4})?$'
                  then (p.precos->>p_servico::text)::numeric end)
    from ag_promocoes p
   where p.barbearia_id = b and p.ativo
     and p.precos ? p_servico::text
     and extract(dow from p_data)::int = any(p.dias)
     and (p.data_ini is null or p_data >= p.data_ini)
     and (p.data_fim is null or p_data <= p.data_fim)
     and (cardinality(p.barbeiros) = 0 or p_barbeiro = any(p.barbeiros))
     and (p.hora_ini is null or (p_ini >= p.hora_ini and p_ini < p.hora_fim)) $$;

-- preço de um serviço num agendamento: o do profissional, com o desconto de membro e a promoção
-- do dia (vale o menor dos dois); serviço do clube continua sem cobrança
create or replace function ag_preco_p(b uuid, p_barbeiro uuid, p_servico uuid, p_membro boolean, p_data date, p_ini time)
returns numeric language sql stable set search_path = public as $$
  select case when s.is_clube then 0
              else least(ag_preco_m(p_barbeiro, s.id, p_membro), ag_promo_preco(b, p_barbeiro, s.id, p_data, p_ini)) end
    from ag_servicos s where s.id = p_servico $$;

-- uma promoção como o painel mostra
create or replace function ag_promo_json(p ag_promocoes) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('id', p.id, 'nome', p.nome, 'ativo', p.ativo, 'dias', to_jsonb(p.dias),
    'hora_ini', to_char(p.hora_ini, 'HH24:MI'), 'hora_fim', to_char(p.hora_fim, 'HH24:MI'),
    'data_ini', p.data_ini, 'data_fim', p.data_fim, 'barbeiros', to_jsonb(p.barbeiros), 'precos', p.precos,
    'vencida', coalesce(p.data_fim < ag_hoje(), false)) $$;



-- ---------------------------------------------------------------- o preço da promoção nos agendamentos

-- site: o preço de cada serviço já sai com a promoção do dia e do horário (base: 025_vagas_credito.sql)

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
  if length(v_nome) < 2 then return json_build_object('ok',false,'motivo','nome'); end if;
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
         ag_preco_p(p_barbearia, p_barbeiro, v_sp.id, v_membro, p_data, p_inicio), 'principal', v_sp.is_clube);
  if v_sa.id is not null then
    insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo,is_clube)
    values(v_ag, v_sa.id, v_sa.nome, ag_dur(p_barbeiro, v_sa.id), ag_preco_p(p_barbearia, p_barbeiro, v_sa.id, v_membro, p_data, p_inicio), 'adicional', false);
  end if;
  perform ag_cliente_upsert(p_barbearia, v_nome, p_cliente_telefone);
  v_cred := ag_cred_usar(p_barbearia, v_ag);
  return json_build_object('ok', true, 'id', v_ag,
    'inicio', to_char(p_inicio,'HH24:MI'), 'fim', to_char(v_fim,'HH24:MI'), 'duracao', v_dur,
    'credito_usado', v_cred);
end; $$;



-- painel: agendar com o preço da promoção de cada dia (também nos que se repetem) (base: 026_um_servico_clube.sql)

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



-- comanda em aberto: serviço novo entra com o preço da promoção do dia do atendimento (base: 026_um_servico_clube.sql)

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
           ag_preco_p(b, ag.barbeiro_id, s.id, v_membro, ag.data, ag.inicio),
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



-- remarcar: recalcula o preço quando troca o profissional ou a promoção do horário novo é outra;
-- devolve o total antes e depois (o painel avisa quando mudou) (base: 025_vagas_credito.sql)

create or replace function ag_x_remarcar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare ag ag_agendamentos; c ag_config;
  v_barb uuid; v_dia date; v_ini time; v_dur int; v_fimm int; v_fim time; v_conf text;
  v_antes numeric; v_depois numeric;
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
  v_conf := coalesce(ag_fora(b, v_barb, v_dia, ag_t2m(v_ini), v_fimm, 'painel'),
                     ag_conflito(b, v_barb, v_dia, v_ini, v_fim, ag.id));
  if v_conf is not null and not v_enc then return jsonb_build_object('ok',false,'motivo',v_conf); end if;
  update ag_agendamentos set barbeiro_id = v_barb, data = v_dia, inicio = v_ini, fim = v_fim, duracao_min = v_dur,
         encaixe = (v_conf is not null), atualizado_em = now()
   where id = ag.id;
  -- trocou de profissional, ou a promoção do horário novo é outra (ex.: de terça para quinta): o preço é
  -- recalculado (o do profissional, com desconto de membro e promoção). Clube continua sem cobrança.
  select coalesce(sum(preco), 0) into v_antes from ag_agendamento_servicos where agendamento_id = ag.id;
  update ag_agendamento_servicos
     set duracao_min = ag_dur(v_barb, servico_id),
         preco = case when not is_clube and (v_barb <> ag.barbeiro_id
                             or ag_promo_preco(b, ag.barbeiro_id, servico_id, ag.data, ag.inicio)
                                is distinct from ag_promo_preco(b, v_barb, servico_id, v_dia, v_ini))
                      then ag_preco_p(b, v_barb, servico_id, ag_membro_desc(b, ag.cliente_chave), v_dia, v_ini)
                      else preco end
   where agendamento_id = ag.id and servico_id is not null;
  select coalesce(sum(preco), 0) into v_depois from ag_agendamento_servicos where agendamento_id = ag.id;
  return jsonb_build_object('ok', true, 'preco_antes', v_antes, 'preco', v_depois);
end; $$;



-- Meus horários: remarcar devolve também o valor antes e depois (o site avisa quando mudou) (base: 025_vagas_credito.sql)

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
    if v_cnt >= c.clube_limite then
      return json_build_object('ok', false, 'motivo', 'limite_clube', 'limite', c.clube_limite); end if;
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



-- ---------------------------------------------------------------- painel: promoções
create or replace function ag_x_promos(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true, 'promos', coalesce(
    (select jsonb_agg(ag_promo_json(p) order by p.criado_em, p.id) from ag_promocoes p where p.barbearia_id = b),
    '[]'::jsonb)) $$;

-- cria (sem id) ou muda (com id) uma promoção. Ao mudar, o que não vier fica como estava
-- (o botão liga/desliga da lista manda só id e ativo).
create or replace function ag_x_promo_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare p ag_promocoes; v_novo boolean := ag_uuid(d->>'id') is null;
  v_nome text; v_ativo boolean; v_dias int[]; v_hi time; v_hf time; v_di date; v_df date;
  v_barbs uuid[]; v_precos jsonb; k text; v text; t1 text; t2 text; s ag_servicos; v_num numeric; v_max numeric;
begin
  if v_novo then
    if coalesce(d->>'id', '') <> '' then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
    if (select count(*) from ag_promocoes where barbearia_id = b) >= 20 then
      return jsonb_build_object('ok',false,'motivo','promo_muitas'); end if;
  else
    select * into p from ag_promocoes where barbearia_id = b and id = ag_uuid(d->>'id') for update;
    if p.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  end if;
  v_nome := coalesce(p.nome, 'Promoção de segunda a quarta');
  v_ativo := coalesce(p.ativo, false);
  v_dias := coalesce(p.dias, '{1,2,3}'::int[]);
  v_hi := p.hora_ini; v_hf := p.hora_fim; v_di := p.data_ini; v_df := p.data_fim;
  v_barbs := coalesce(p.barbeiros, '{}'::uuid[]);
  v_precos := coalesce(p.precos, '{}'::jsonb);

  if d ? 'nome' then
    v_nome := btrim(coalesce(d->>'nome', ''));
    if v_nome = '' or length(v_nome) > 60 then return jsonb_build_object('ok',false,'motivo','promo_nome'); end if;
  end if;
  if d ? 'ativo' then
    if jsonb_typeof(d->'ativo') is distinct from 'boolean' then return jsonb_build_object('ok',false,'motivo','promo_ativo'); end if;
    v_ativo := (d->>'ativo')::boolean;
  end if;
  if d ? 'dias' then
    if jsonb_typeof(d->'dias') is distinct from 'array' or jsonb_array_length(d->'dias') = 0
       or exists(select 1 from jsonb_array_elements(d->'dias') x
                  where jsonb_typeof(x) not in ('number', 'string') or (x #>> '{}') !~ '^[0-6]$') then
      return jsonb_build_object('ok',false,'motivo','promo_dias'); end if;
    select array_agg(distinct (x #>> '{}')::int order by (x #>> '{}')::int) into v_dias from jsonb_array_elements(d->'dias') x;
  end if;
  if d ? 'hora_ini' or d ? 'hora_fim' then
    t1 := coalesce(d->>'hora_ini', ''); t2 := coalesce(d->>'hora_fim', '');
    if t1 = '' and t2 = '' then
      v_hi := null; v_hf := null;
    else
      if t1 !~ '^([01]?[0-9]|2[0-3]):[0-5][0-9](:00)?$' or t2 !~ '^([01]?[0-9]|2[0-3]):[0-5][0-9](:00)?$' then
        return jsonb_build_object('ok',false,'motivo','promo_hora'); end if;
      v_hi := t1::time; v_hf := t2::time;
      if v_hf <= v_hi then return jsonb_build_object('ok',false,'motivo','promo_hora'); end if;
    end if;
  end if;
  if d ? 'data_ini' then
    t1 := coalesce(d->>'data_ini', '');
    if t1 = '' then v_di := null;
    elsif t1 ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      begin v_di := t1::date; exception when others then return jsonb_build_object('ok',false,'motivo','promo_data'); end;
    else return jsonb_build_object('ok',false,'motivo','promo_data'); end if;
  end if;
  if d ? 'data_fim' then
    t2 := coalesce(d->>'data_fim', '');
    if t2 = '' then v_df := null;
    elsif t2 ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      begin v_df := t2::date; exception when others then return jsonb_build_object('ok',false,'motivo','promo_data'); end;
    else return jsonb_build_object('ok',false,'motivo','promo_data'); end if;
  end if;
  if v_di is not null and v_df is not null and v_df < v_di then return jsonb_build_object('ok',false,'motivo','promo_data'); end if;
  if d ? 'barbeiros' then
    if jsonb_typeof(d->'barbeiros') is distinct from 'array' or jsonb_array_length(d->'barbeiros') > 50
       or exists(select 1 from jsonb_array_elements(d->'barbeiros') x
                  where jsonb_typeof(x) <> 'string' or ag_uuid(x #>> '{}') is null) then
      return jsonb_build_object('ok',false,'motivo','barbeiro'); end if;
    select coalesce(array_agg(distinct (x #>> '{}')::uuid), '{}'::uuid[]) into v_barbs from jsonb_array_elements(d->'barbeiros') x;
    if (select count(*) from ag_barbeiros where barbearia_id = b and id = any(v_barbs)) <> cardinality(v_barbs) then
      return jsonb_build_object('ok',false,'motivo','barbeiro'); end if;
  end if;
  if d ? 'precos' then
    if jsonb_typeof(d->'precos') is distinct from 'object' then return jsonb_build_object('ok',false,'motivo','promo_servicos'); end if;
    if (select count(*) from jsonb_object_keys(d->'precos')) > 100 then
      return jsonb_build_object('ok',false,'motivo','promo_servicos'); end if;
    v_precos := '{}'::jsonb;
    for k, v in select e.key, case when jsonb_typeof(e.value) in ('number', 'string') then e.value #>> '{}' end
                  from jsonb_each(d->'precos') e loop
      s := null;
      select * into s from ag_servicos where barbearia_id = b and id = ag_uuid(k);
      if s.id is null then return jsonb_build_object('ok',false,'motivo','promo_servicos'); end if;
      if s.is_clube then return jsonb_build_object('ok',false,'motivo','promo_clube','servico',s.nome); end if;
      if coalesce(v, '') !~ '^[0-9]{1,5}([.][0-9]{1,2})?$' then
        return jsonb_build_object('ok',false,'motivo','promo_preco','servico',s.nome); end if;
      v_num := round(v::numeric, 2);
      -- a promoção precisa baixar o preço de alguém (o normal ou o de algum profissional)
      v_max := greatest(coalesce(s.preco, 0),
                        coalesce((select max(bs.preco) from ag_barbeiro_servico bs where bs.servico_id = s.id), 0));
      if v_num >= v_max then
        return jsonb_build_object('ok',false,'motivo','promo_preco_maior','servico',s.nome,'preco_normal',v_max); end if;
      v_precos := v_precos || jsonb_build_object(s.id::text, v_num);
    end loop;
  end if;
  if (select count(*) from jsonb_object_keys(v_precos)) = 0 then
    return jsonb_build_object('ok',false,'motivo','promo_servicos'); end if;

  if v_novo then
    insert into ag_promocoes(barbearia_id, nome, ativo, dias, hora_ini, hora_fim, data_ini, data_fim, barbeiros, precos)
    values (b, v_nome, v_ativo, v_dias, v_hi, v_hf, v_di, v_df, v_barbs, v_precos)
    returning * into p;
  else
    update ag_promocoes set nome = v_nome, ativo = v_ativo, dias = v_dias, hora_ini = v_hi, hora_fim = v_hf,
           data_ini = v_di, data_fim = v_df, barbeiros = v_barbs, precos = v_precos, atualizado_em = now()
     where id = p.id
    returning * into p;
  end if;
  return jsonb_build_object('ok', true, 'promo', ag_promo_json(p));
end; $$;

create or replace function ag_x_promo_apagar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid;
begin
  delete from ag_promocoes where barbearia_id = b and id = ag_uuid(d->>'id') returning id into v_id;
  if v_id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  return jsonb_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- site: promoções ligadas
-- Só o que o site mostra: promoções ligadas e não vencidas, com os serviços e os profissionais
-- que aparecem no site. "todos" = vale para todos os profissionais.
create or replace function ag_promos_site(p_barbearia uuid) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(q.j order by q.criado_em, q.id), '[]'::json)
    from (select p.id, p.criado_em,
                 json_build_object('id', p.id, 'nome', p.nome, 'dias', to_json(p.dias),
                   'hora_ini', to_char(p.hora_ini, 'HH24:MI'), 'hora_fim', to_char(p.hora_fim, 'HH24:MI'),
                   'data_ini', p.data_ini, 'data_fim', p.data_fim,
                   'todos', cardinality(p.barbeiros) = 0, 'barbeiros', to_json(bb.ids), 'precos', pp.precos) as j
            from ag_promocoes p
            cross join lateral (select coalesce(array_agg(br.id order by br.id), '{}'::uuid[]) as ids
                                  from ag_barbeiros br
                                 where br.barbearia_id = p.barbearia_id and br.id = any(p.barbeiros)
                                   and br.ativo and br.site) bb
            cross join lateral (select jsonb_object_agg(sv.id::text, (p.precos->>sv.id::text)::numeric) as precos
                                  from ag_servicos sv
                                 where sv.barbearia_id = p.barbearia_id and p.precos ? sv.id::text
                                   and (p.precos->>sv.id::text) ~ '^[0-9]{1,7}([.][0-9]{1,4})?$'
                                   and sv.ativo and sv.site and not sv.is_clube) pp
           where p.barbearia_id = p_barbearia and p.ativo
             and (p.data_fim is null or p.data_fim >= ag_hoje())
             and pp.precos is not null
             and (cardinality(p.barbeiros) = 0 or cardinality(bb.ids) > 0)) q $$;



-- ---------------------------------------------------------------- painel: quem pode e qual função responde

-- ações novas: promoções (ler: todos do painel; mudar: Configurações) (base: 028_mensagens_clube.sql)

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
  -- 028: mensagens do clube (ler: clube ou Configurações; mudar: Configurações; cartão recusado: clube)
  if p_acao = 'clube_msgs' then return coalesce(ag_pode(u, 'clube') or ag_pode(u, 'config'), false); end if;
  if p_acao = 'clube_msgs_salvar' then return coalesce(ag_pode(u, 'config'), false); end if;
  if p_acao = 'clube_aviso' then return coalesce(ag_pode(u, 'clube'), false); end if;
  -- 029: promoções (ler: todos do painel, porque o preço da promoção aparece ao agendar; mudar: Configurações)
  if p_acao = 'promos' then return true; end if;
  if p_acao in ('promo_salvar', 'promo_apagar') then return coalesce(ag_pode(u, 'config'), false); end if;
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



-- ações novas: promoções (base: 028_mensagens_clube.sql)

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
    when 'clube_msgs'             then return ag_x_clube_msgs(b, d);
    when 'clube_msgs_salvar'      then return ag_x_clube_msgs_salvar(b, d);
    when 'clube_aviso'            then return ag_x_clube_aviso(b, d);
    when 'promos'                 then return ag_x_promos(b, d);
    when 'promo_salvar'           then return ag_x_promo_salvar(b, d);
    when 'promo_apagar'           then return ag_x_promo_apagar(b, d);
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;



-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
-- Só a lista do site é pública; as outras são do painel e das funções que agendam.
revoke all on function ag_promo_preco(uuid, uuid, uuid, date, time) from public, anon, authenticated;
revoke all on function ag_preco_p(uuid, uuid, uuid, boolean, date, time) from public, anon, authenticated;
revoke all on function ag_promo_json(ag_promocoes) from public, anon, authenticated;
revoke all on function ag_x_promos(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_x_promo_salvar(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_x_promo_apagar(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_promos_site(uuid) from public;
grant execute on function ag_promos_site(uuid) to anon, authenticated;
