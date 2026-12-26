-- ============================================================================
-- 041: TEMPO DA COMANDA NA AGENDA + CANCELAR A COBRANÇA E ENCERRAR O PLANO
--
-- 1. Tempo na agenda. Até aqui o horário ocupava sempre a soma do tempo dos
--    serviços. Agora, na comanda em aberto, dá para dizer quantos minutos ela
--    ocupa (ex.: cliente que demora mais, ou um corte rápido):
--      * comanda_salvar aceita tempo_min (de 5 a 720, de 5 em 5); vazio volta
--        ao tempo dos serviços;
--      * só o tempo a mais é conferido (fechamento, bloqueio, outro horário);
--        com "encaixe" passa por cima, como na troca de serviços;
--      * o tempo ajustado fica marcado (tempo_manual) e acompanha o horário:
--        ao remarcar ou arrastar, continua o mesmo; ao trocar serviços, cresce
--        ou diminui o tempo do serviço que entrou ou saiu; no site, quando
--        o cliente remarca, os horários livres já contam o tempo ajustado;
--      * muda só o espaço na agenda: preço, comissão e as horas do clube
--        continuam pelo tempo de cada serviço. Nenhuma mensagem é enviada.
--
-- 2. Cobrança do clube. cobranca_cancelar aceita encerrar=true: cancela a
--    cobrança e encerra o contrato na mesma hora (o mesmo que salvar o
--    contrato como Encerrado). Quem pode: quem já pode mexer no Clube.
--
-- Só mexe nas tabelas/funções ag_* do sistema novo. Pode rodar de novo.
-- ============================================================================

alter table ag_agendamentos add column if not exists tempo_manual boolean not null default false;

-- ---------------------------------------------------------------- salvar a comanda em aberto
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

-- ---------------------------------------------------------------- remarcar (ou arrastar)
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
  if ag.tempo_manual then v_dur := ag.duracao_min; end if;   -- 041: o tempo ajustado à mão vai junto com o horário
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

-- ---------------------------------------------------------------- agenda do dia
create or replace function ag_x_dia(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_data date := coalesce(nullif(d->>'data','')::date, ag_hoje()); v_cob jsonb;
begin
  -- assinantes com horário no dia que têm mensalidade em aberto até o dia, ou contrato inadimplente
  select coalesce(jsonb_object_agg(x.ch, x.j), '{}'::jsonb) into v_cob from (
    select g.ch ch,
           jsonb_build_object('contrato', s.status, 'qtd', coalesce(p.qtd, 0), 'valor', coalesce(p.valor, 0),
                              'vencimento', p.venc,
                              'atrasado', ag_atraso(b, s.telefone_chave) is not null) j   -- 033: com a carência
      from (select distinct a.cliente_chave ch from ag_agendamentos a
             where a.barbearia_id = b and a.data = v_data and a.status in ('confirmado','concluido')
               and a.imp_mes_id is null) g
      join ag_assinantes s on s.barbearia_id = b and s.telefone_chave = ag_titular(b, g.ch) and not s.excluido
      left join lateral (select count(*) qtd, sum(c.valor) valor, min(c.vencimento) venc
                           from ag_cob_ciclos(b, v_data - 400, v_data, s.telefone_chave) c
                          where c.status in ('aberta','vencida')) p on true
     where s.status = 'inadimplente' or p.qtd > 0
  ) x;

  return jsonb_build_object('ok', true, 'data', v_data, 'dow', extract(dow from v_data)::int,
    'agendamentos', coalesce((select jsonb_agg(jsonb_build_object(
        'id',a.id,'barbeiro_id',a.barbeiro_id,'inicio',to_char(a.inicio,'HH24:MI'),'fim',to_char(a.fim,'HH24:MI'),
        'duracao_min',a.duracao_min,'tempo_manual',a.tempo_manual,'cliente_nome',a.cliente_nome,'cliente_telefone',a.cliente_telefone,
        'cliente_chave',a.cliente_chave,'is_clube',a.is_clube,'status',a.status,'origem',a.origem,'obs',a.obs,
        'encaixe',a.encaixe,'recorrente',a.recorrencia_id is not null,'desconto',a.desconto,'total',a.total,
        'credito_usado',a.credito_usado,'a_receber',a.a_receber,'imp',a.imp_mes_id is not null,
        'credito_disp', case when a.status = 'confirmado' then (ag_cred_info(b, a.cliente_chave)->>'saldo')::numeric end,
        'assinante', a.imp_mes_id is null and exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = ag_titular(b, a.cliente_chave)
                              and s.status = 'ativo' and not s.excluido),
        'clube_cob', case when a.status in ('confirmado','concluido') then v_cob -> a.cliente_chave end,
        'desc_membro', a.status = 'confirmado' and exists(select 1 from ag_assinantes s where s.barbearia_id = b
                         and s.telefone_chave = ag_titular(b, a.cliente_chave) and s.status in ('ativo','inadimplente') and not s.excluido)
                       and ag_membro_desc(b, a.cliente_chave),
        'servicos', coalesce((select jsonb_agg(jsonb_build_object('servico_id',i.servico_id,'nome',i.nome,'preco',i.preco,
                                     'duracao_min',i.duracao_min,'tipo',i.tipo,'is_clube',i.is_clube,'valor_final',i.valor_final)
                                     order by i.tipo desc, i.nome)
                                from ag_agendamento_servicos i where i.agendamento_id = a.id),'[]'::jsonb),
        'produtos', coalesce((select jsonb_agg(jsonb_build_object('nome',v.nome,'qtd',v.qtd,'total',v.total,
                                     'barbeiro_id',v.barbeiro_id,'barbearia',v.barbeiro_id is null))
                                from ag_vendas_produtos v where v.agendamento_id = a.id),'[]'::jsonb),
        'pagamentos', coalesce((select jsonb_agg(jsonb_build_object('forma_nome',p.forma_nome,'valor',p.valor,'online',p.checkout_id is not null))
                                from ag_pagamentos p where p.agendamento_id = a.id),'[]'::jsonb)
      ) order by a.inicio) from ag_agendamentos a where a.barbearia_id = b and a.data = v_data),'[]'::jsonb),
    'bloqueios', coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'barbeiro_id',x.barbeiro_id,
        'inicio',to_char(x.inicio,'HH24:MI'),'fim',to_char(x.fim,'HH24:MI'),'motivo',x.motivo,
        'recorrente',x.recorrencia_id is not null) order by x.inicio)
      from ag_bloqueios x where x.barbearia_id = b and x.data = v_data),'[]'::jsonb),
    'vagas', coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'barbeiro_id',v.barbeiro_id,
        'inicio',to_char(v.inicio,'HH24:MI'),'fim',to_char(v.fim,'HH24:MI'),'visivel',v.visivel,'obs',v.obs,
        'recorrente',v.recorrencia_id is not null) order by v.inicio)
      from ag_vagas v where v.barbearia_id = b and v.data = v_data),'[]'::jsonb),
    'resumo', (select jsonb_build_object(
        'agendados',  count(*) filter (where g.status = 'confirmado'),
        'concluidos', count(*) filter (where g.status = 'concluido'),
        'cancelados', count(*) filter (where g.status = 'cancelado'),
        'faltas',     count(*) filter (where g.status = 'nao_compareceu'),
        'faturado', (select coalesce(sum(p.valor),0) from ag_pagamentos p where p.barbearia_id = b and p.data = v_data))
      from ag_agendamentos g where g.barbearia_id = b and g.data = v_data)
  );
end; $$;

-- ---------------------------------------------------------------- site: tempo do horário ao remarcar
create or replace function ag_cli_dur(p_ag uuid, p_barb uuid) returns int
language sql stable security definer set search_path = public as $$
  select case when (select a.tempo_manual from ag_agendamentos a where a.id = p_ag)   -- 041: tempo ajustado à mão
              then (select a.duracao_min from ag_agendamentos a where a.id = p_ag)
         else coalesce(nullif((select sum(case when i.servico_id is not null then ag_dur(p_barb, i.servico_id) else i.duracao_min end)
                            from ag_agendamento_servicos i where i.agendamento_id = p_ag), 0)::int,
                  (select a.duracao_min from ag_agendamentos a where a.id = p_ag)) end $$;

-- ---------------------------------------------------------------- cancelar cobrança do clube
create or replace function ag_x_cobranca_cancelar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare r ag_cobrancas; v_n int := 0;
begin
  r := ag_cob_achar(b, d);
  if r.status = 'paga' then raise exception 'motivo:ja_paga'; end if;
  update ag_cobrancas c set status = 'cancelada',
         descricao = coalesce(nullif(btrim(coalesce(d->>'descricao','')),''), c.descricao) where c.id = r.id;
  -- 041: encerra o plano junto (o mesmo que salvar o contrato como Encerrado)
  if coalesce((d->>'encerrar')::boolean, false) then
    update ag_assinantes s set status = 'cancelado', cancelado_em = coalesce(s.cancelado_em, ag_hoje()),
           pausado_desde = null, atualizado_em = now()
     where s.barbearia_id = b and s.telefone_chave = r.assinante_chave and not s.excluido and s.status <> 'cancelado';
    get diagnostics v_n = row_count;
  end if;
  return jsonb_build_object('ok', true, 'id', r.id, 'encerrado', v_n > 0);
end; $$;
