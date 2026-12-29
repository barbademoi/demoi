-- ============================================================================
-- 061: "DEIXAR IGUAL" TAMBÉM NO ARQUIVO DE HORÁRIOS FUTUROS
--
-- A 055 só valia para o arquivo completo. No arquivo "Levar os agendamentos" (só o que ainda vai acontecer), o horário
-- já ocupado no painel ficava como estava e o de lá não entrava. Agora vale a mesma regra: fica o que está lá.
--   - ag_as_livre: o que o cliente marcou pelo SITE também dá lugar quando lá tem outro na mesma hora (a troca leva
--     "site": true, para o dono avisar o cliente). O do site sem nada lá nessa hora continua ficando.
--   - ag_as_sumidos: com "so_futuros", hoje só é conferido o que começa mais de 1 hora depois da leitura, porque esse
--     arquivo não traz o que já passou nem o que já foi finalizado.
--   - ag_fut_processar: o que veio de lá e está numa hora que hoje é de outro cliente também dá lugar; o que mudou de
--     lugar lá vai para o lugar novo mesmo quando nem todos os dias foram lidos; quem não entra diz por quê.
-- Continuam sem sair sozinhos: mexido aqui depois da leitura, pagamento online, crédito, brinde e "a receber".
-- Tudo o que sai fica em ag_as_tirados e volta com "Desfazer". Nenhuma mensagem é enviada.
--
-- Só mexe em ag_*. Pode rodar de novo. Sem a opção, a importação é a mesma de antes.
-- ============================================================================
create or replace function ag_as_livre(a ag_agendamentos, p_ger timestamptz) returns boolean
language sql stable set search_path = public as $$
  select coalesce(p_ger is not null and a.imp_mes_id is null and a.origem in ('painel', 'agenda_servico', 'site')
     and greatest(a.criado_em, a.atualizado_em, a.concluido_em, a.cancelado_em) <= p_ger
     and coalesce(a.credito_usado, 0) = 0 and coalesce(a.a_receber, 0) = 0
     and not exists(select 1 from ag_checkouts k where k.agendamento_id = a.id)
     and not exists(select 1 from ag_creditos k where k.origem_agendamento_id = a.id)
     and not exists(select 1 from ag_credito_usos k where k.agendamento_id = a.id)
     and not exists(select 1 from ag_app_brindes k where k.agendamento_id = a.id), false) $$;

create or replace function ag_as_sumidos(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_mp jsonb := case when jsonb_typeof(d->'mapa_prof') = 'object' then d->'mapa_prof' else '{}'::jsonb end;
  v_pres jsonb := d->'presentes';
  v_so boolean := coalesce((d->>'so_contar')::boolean, false);
  v_lote uuid := ag_uuid(d->>'lote');
  v_dias date[]; v_barbs uuid[] := '{}'; v_profs jsonb := '{}'::jsonb; v_n text; j jsonb; a ag_agendamentos; p jsonb;
  v_ids uuid[] := '{}'; n_sum int := 0; n_mud int := 0; n_mex int := 0; n int := 0; v_lim int := 300; v_outro boolean;
  v_lista jsonb := '[]'::jsonb;
  -- 055: espelho
  v_esp boolean := coalesce((d->>'espelho')::boolean, false) and jsonb_typeof(d->'horarios') = 'array' and ag_as_ts(d->>'gerado_em') is not null;
  v_ger timestamptz := ag_as_ts(d->>'gerado_em');
  v_slots text[] := '{}'; v_todos uuid[] := '{}'; v_saem jsonb := '[]'::jsonb; v_aqui jsonb := '[]'::jsonb;
  n_mao int := 0; n_site int := 0; n_novo int := 0; n_din int := 0; v_fixo boolean;
  -- 061: arquivo só de horários futuros: hoje, só confere o que começa mais de 1 hora depois da leitura
  v_fut boolean := coalesce((d->>'so_futuros')::boolean, false);
  v_corte timestamp := (ag_as_ts(d->>'gerado_em') at time zone 'America/Sao_Paulo') + interval '1 hour';
begin
  if jsonb_typeof(v_pres) is distinct from 'object' or jsonb_typeof(d->'dias') is distinct from 'array'
     or jsonb_typeof(d->'profissionais') is distinct from 'array' then
    return jsonb_build_object('ok', false, 'motivo', 'arquivo');
  end if;
  if not v_so and (v_lote is null or not exists(select 1 from ag_fut_lotes where id = v_lote and barbearia_id = b and desfeito_em is null)) then
    return jsonb_build_object('ok', false, 'motivo', 'lote');
  end if;
  select array_agg(z.x) into v_dias
    from (select distinct ag_fut_dia(t.v) x from jsonb_array_elements_text(d->'dias') t(v)) z where z.x is not null;
  if v_fut and v_corte is null then return jsonb_build_object('ok', false, 'motivo', 'arquivo'); end if;
  if v_dias is null or cardinality(v_dias) > 400 then return jsonb_build_object('ok', false, 'motivo', 'dias'); end if;
  for v_n in select distinct left(btrim(t.v), 80) from jsonb_array_elements_text(d->'profissionais') t(v) loop
    if v_n = '' then continue; end if;
    j := ag_as_prof(b, v_mp, v_n, false);
    v_profs := v_profs || jsonb_build_object(v_n, j);
    if not (j->>'pular')::boolean and ag_uuid(j->>'id') is not null then v_barbs := v_barbs || ag_uuid(j->>'id'); end if;
  end loop;

  for a in
    select x.* from ag_agendamentos x
     where x.barbearia_id = b and (x.fut_lote is not null or v_esp) and x.as_id is not null and x.status = 'confirmado'
       and (not v_fut or x.data + x.inicio > v_corte)
       and x.data = any(v_dias) and x.barbeiro_id = any(v_barbs)
     order by x.data, x.inicio, x.id
  loop
    p := v_pres->a.as_id;
    v_outro := false;
    if jsonb_typeof(p) = 'array' then
      -- continua lá: no mesmo dia, hora e profissional?
      if ag_fut_dia(p->>0) = a.data and ag_fut_hora(p->>1) = a.inicio
         and ag_uuid(v_profs->left(btrim(coalesce(p->>2, '')), 80)->>'id') is not distinct from a.barbeiro_id then
        continue;
      end if;
      v_outro := true;
    end if;
    -- com o espelho, o que foi alterado aqui antes da leitura também dá lugar ao de lá
    if not ag_as_intacto(a) and not (v_esp and ag_as_livre(a, v_ger)
         and not exists(select 1 from ag_pagamentos q where q.agendamento_id = a.id)
         and not exists(select 1 from ag_vendas_produtos q where q.agendamento_id = a.id)) then
      n_mex := n_mex + 1;
      if jsonb_array_length(v_lista) < 80 then
        v_lista := v_lista || jsonb_build_object('t', 'mexido', 'dia', a.data, 'hora', to_char(a.inicio, 'HH24:MI'), 'cliente', a.cliente_nome);
      end if;
      continue;
    end if;
    if v_outro then n_mud := n_mud + 1; else n_sum := n_sum + 1; end if;
    if cardinality(v_ids) < v_lim then v_ids := v_ids || a.id; end if;
    if v_esp then v_todos := v_todos || a.id; end if;
  end loop;

  -- 055: marcados à mão aqui. Quem tem horário lá na mesma hora e profissional é tratado junto com o de lá;
  -- quem não tem, só existe no painel.
  if v_esp then
    select coalesce(array_agg(distinct (h.v->>0) || ' ' || to_char(ag_fut_hora(h.v->>1), 'HH24:MI') || ' '
                                       || (v_profs->left(btrim(coalesce(h.v->>2, '')), 80)->>'id')), '{}')
      into v_slots from jsonb_array_elements(d->'horarios') h(v);
    for a in
      select x.* from ag_agendamentos x
       where x.barbearia_id = b and x.as_id is null and x.imp_mes_id is null and x.status = 'confirmado'
         and (not v_fut or x.data + x.inicio > v_corte)
         and x.data = any(v_dias) and x.barbeiro_id = any(v_barbs)
       order by x.data, x.inicio, x.id
    loop
      if (a.data || ' ' || to_char(a.inicio, 'HH24:MI') || ' ' || a.barbeiro_id) = any(v_slots) then continue; end if;
      v_fixo := true;
      if a.origem = 'site' then n_site := n_site + 1;
      elsif greatest(a.criado_em, a.atualizado_em) > v_ger then n_novo := n_novo + 1;
      elsif not ag_as_livre(a, v_ger) or exists(select 1 from ag_pagamentos q where q.agendamento_id = a.id)
            or exists(select 1 from ag_vendas_produtos q where q.agendamento_id = a.id) then n_din := n_din + 1;
      else v_fixo := false; n_mao := n_mao + 1; v_todos := v_todos || a.id;
        if cardinality(v_ids) < v_lim then v_ids := v_ids || a.id; end if;
      end if;
      if jsonb_array_length(v_saem) < 200 then
        v_saem := v_saem || jsonb_build_object('t', case when not v_fixo then 'sai' when a.origem = 'site' then 'site'
                      when greatest(a.criado_em, a.atualizado_em) > v_ger then 'novo' else 'dinheiro' end,
                    'dia', a.data, 'hora', to_char(a.inicio, 'HH24:MI'), 'cliente', a.cliente_nome,
                    'prof', (select coalesce(nullif(z.apelido, ''), z.nome) from ag_barbeiros z where z.id = a.barbeiro_id));
      end if;
    end loop;
    -- comanda finalizada que só existe aqui: o dono confere (tem dinheiro, não sai sozinha)
    select coalesce(jsonb_agg(q.j order by q.j->>'dia', q.j->>'hora'), '[]'::jsonb) into v_aqui from (
      select jsonb_build_object('dia', x.data, 'hora', to_char(x.inicio, 'HH24:MI'), 'cliente', x.cliente_nome, 'valor', coalesce(x.total, 0),
                                'prof', (select coalesce(nullif(z.apelido, ''), z.nome) from ag_barbeiros z where z.id = x.barbeiro_id)) j
        from ag_agendamentos x
       where x.barbearia_id = b and x.status = 'concluido' and x.imp_mes_id is null and not v_fut   -- 061: esse arquivo não traz as finalizadas
         and x.data = any(v_dias) and x.barbeiro_id = any(v_barbs)
         and (x.as_id is null or not (v_pres ? x.as_id))
         and not exists(select 1 from jsonb_array_elements(d->'horarios') h(v)
                         where h.v->>0 = x.data::text and (v_profs->left(btrim(coalesce(h.v->>2, '')), 80)->>'id') = x.barbeiro_id::text
                           and (ag_fut_hora(h.v->>1) = x.inicio
                                or (abs(ag_t2m(ag_fut_hora(h.v->>1)) - ag_t2m(x.inicio)) <= 60 and ag_as_mesmo(null, h.v->>3, null, x.cliente_nome))))
       order by x.data, x.inicio limit 200) q;
  end if;

  if v_so then
    return jsonb_build_object('ok', true, 'previa', true, 'sumiram', n_sum, 'mudaram', n_mud, 'mexidos', n_mex, 'lista', v_lista)
           || case when v_esp then jsonb_build_object('espelho', true, 'so_painel', n_mao, 'do_site', n_site, 'novos', n_novo, 'com_dinheiro', n_din,
                                     'saem', v_saem, 'so_aqui', v_aqui, 'ids', to_jsonb(v_todos)) else '{}'::jsonb end;
  end if;
  n := case when v_esp then ag_as_trocar(b, v_lote, v_ids, 'saiu') else ag_as_tirar(b, v_ids) end;
  update ag_fut_lotes
     set resumo = coalesce(resumo, '{}'::jsonb)
                  || jsonb_build_object('sumidos', coalesce((resumo->>'sumidos')::int, 0) + n)
   where id = v_lote;
  return jsonb_build_object('ok', true, 'tirados', n, 'resta', n_sum + n_mud + n_mao > n, 'sumiram', n_sum, 'mudaram', n_mud,
                            'mexidos', n_mex, 'lista', v_lista)
         || case when v_esp then jsonb_build_object('espelho', true, 'so_painel', n_mao, 'saem', v_saem, 'so_aqui', v_aqui) else '{}'::jsonb end;
end; $$;

create or replace function ag_fut_processar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  c ag_config;
  v_lote uuid := ag_uuid(d->>'lote');
  v_mp jsonb := case when jsonb_typeof(d->'mapa_prof') = 'object' then d->'mapa_prof' else '{}'::jsonb end;
  v_ms jsonb := case when jsonb_typeof(d->'mapa_serv') = 'object' then d->'mapa_serv' else '{}'::jsonb end;
  v_com_bl boolean := coalesce((d->>'com_bloqueios')::boolean, true);
  e jsonb; x text; sv ag_servicos;
  v_dia date; v_ini time; v_ate time; v_fim time; v_prof text; v_barb uuid; v_tel text; v_chave text; v_nome text;
  v_asid text; v_sid uuid; v_sids uuid[]; v_sn text; v_dur int; v_durf int; v_clube boolean; v_mot text;
  v_ag uuid; v_membro boolean; v_falta text; v_outro text; i int; v_m int; v_nl boolean;
  v_dsis int; v_semtel boolean;
  na jsonb := '{}'::jsonb;      -- contadores dos agendamentos
  nb jsonb := '{}'::jsonb;      -- contadores dos bloqueios
  v_profs jsonb := '{}'::jsonb; -- nome no arquivo -> {id, n, pular}
  v_servs jsonb := '{}'::jsonb; -- nome no arquivo -> {id, n}
  v_dias jsonb := '{}'::jsonb;  -- dia -> quantos entram
  v_prob jsonb := '[]'::jsonb;  -- entrou, mas merece ser olhado (até 80 por chamada)
  v_fora jsonb := '[]'::jsonb;  -- NÃO entrou: lista inteira (o pedaço tem no máximo 400 itens)
  v_vistos text[] := '{}';
  -- 055: espelho (o que está lá vale)
  v_esp boolean := coalesce((d->>'espelho')::boolean, false); v_ger timestamptz := ag_as_ts(d->>'gerado_em');
  a ag_agendamentos; o ag_agendamentos; v_row uuid; v_tira uuid; v_obs text; v_ord uuid[]; v_igual boolean; v_mudou boolean;
  v_troc jsonb := '[]'::jsonb;  -- o que muda aqui para ficar igual ao de lá
begin
  select * into c from ag_config where barbearia_id = b;
  if jsonb_typeof(coalesce(d->'agendamentos', '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(d->'bloqueios', '[]'::jsonb)) <> 'array' then
    return jsonb_build_object('ok', false, 'motivo', 'arquivo');
  end if;
  if jsonb_array_length(coalesce(d->'agendamentos', '[]'::jsonb)) + jsonb_array_length(coalesce(d->'bloqueios', '[]'::jsonb)) > 400 then
    return jsonb_build_object('ok', false, 'motivo', 'pedaco_grande');
  end if;
  if v_lote is null then
    insert into ag_fut_lotes(barbearia_id, arquivo, de, ate)
    values (b, left(nullif(btrim(coalesce(d->>'arquivo', '')), ''), 120), ag_fut_dia(d->>'de'), ag_fut_dia(d->>'ate'))
    returning id into v_lote;
  elsif not exists(select 1 from ag_fut_lotes where id = v_lote and barbearia_id = b and desfeito_em is null) then
    return jsonb_build_object('ok', false, 'motivo', 'lote');
  end if;
  perform set_config('ag.fut', 'on', true);

  -- ---------------------------------------------------------------- agendamentos
  for e in select value from jsonb_array_elements(coalesce(d->'agendamentos', '[]'::jsonb)) loop
    na := ag_fut_mais(na, 'total');
    v_dia := ag_fut_dia(e->>'dia'); v_ini := ag_fut_hora(e->>'hora'); v_ate := ag_fut_hora(e->>'ate');
    v_prof := left(btrim(coalesce(e->>'profissional', '')), 80);
    v_nome := left(btrim(regexp_replace(coalesce(e->>'cliente', ''), '\s+', ' ', 'g')), 120);
    v_tel := left(btrim(coalesce(e->>'telefone', '')), 30);
    v_asid := nullif(left(btrim(coalesce(e->>'id', '')), 40), '');
    if v_dia is null or v_ini is null or v_prof = '' or v_dia > ag_hoje() + 400 then
      na := ag_fut_mais(na, 'invalidos');
      v_fora := v_fora || jsonb_build_object('t', 'invalido', 'dia', left(e->>'dia', 12), 'hora', left(e->>'hora', 8), 'prof', v_prof, 'cliente', v_nome);
      continue;
    end if;
    -- 055: o de hoje que já passou e continua em aberto lá também entra
    if (v_dia + v_ini) <= ag_agora() and not (v_esp and v_dia = ag_hoje()) then na := ag_fut_mais(na, 'passados'); continue; end if;

    -- profissional: a escolha do dono vale; sem escolha, o mesmo nome ou apelido
    if not (v_profs ? v_prof) then
      x := v_mp->>v_prof;
      v_barb := null;
      if x is distinct from 'pular' then
        select br.id into v_barb from ag_barbeiros br where br.barbearia_id = b and br.id = ag_uuid(x);
        if v_barb is null then
          v_barb := ag_imp_barbeiro(b, v_prof);
          if v_barb is not null and not exists(select 1 from ag_barbeiros br where br.id = v_barb and br.ativo) then v_barb := null; end if;
        end if;
      end if;
      v_profs := v_profs || jsonb_build_object(v_prof, jsonb_build_object('id', v_barb, 'n', 0, 'pular', x is not distinct from 'pular'));
    end if;
    v_barb := ag_uuid(v_profs->v_prof->>'id');
    v_profs := jsonb_set(v_profs, array[v_prof, 'n'], to_jsonb((v_profs->v_prof->>'n')::int + 1));
    if (v_profs->v_prof->>'pular')::boolean then na := ag_fut_mais(na, 'pulados'); continue; end if;
    if v_barb is null then na := ag_fut_mais(na, 'sem_profissional'); continue; end if;

    -- já veio numa importação anterior (ou duas vezes no mesmo arquivo)
    v_row := null; v_tira := null; v_obs := null; v_mudou := false;
    if v_asid is not null then
      if v_asid = any(v_vistos) then na := ag_fut_mais(na, 'ja_importados'); continue; end if;
      select * into a from ag_agendamentos x where x.barbearia_id = b and x.as_id = v_asid
       order by (x.status = 'confirmado') desc, x.criado_em limit 1;
      if found then
        if v_esp and a.status = 'confirmado' and ag_as_livre(a, v_ger) then
          v_row := a.id;      -- 055: confere os serviços adiante
        else
          na := ag_fut_mais(na, 'ja_importados');
          if v_esp and a.status = 'cancelado' then
            na := ag_fut_mais(na, 'desmarcados_aqui');
            v_troc := v_troc || jsonb_build_object('t', 'desmarcado_aqui', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
          end if;
          continue;
        end if;
      end if;
      v_vistos := v_vistos || v_asid;
    end if;

    -- cliente
    v_chave := ag_chave(v_tel);
    if length(v_nome) < 2 then v_nome := 'Cliente sem nome'; end if;
    v_semtel := length(v_chave) < 10;
    if v_semtel then
      v_tel := ''; v_chave := 'as:' || coalesce(nullif(ag_imp_norm(v_nome), ''), 'sem nome');
    end if;

    -- serviços: cada nome precisa casar com um serviço do cadastro (ou com a escolha do dono)
    v_sids := '{}'; v_falta := null; v_dur := 0; v_clube := false;
    -- a extensão não conseguiu ler os serviços (horário com mais de um): o dono escolhe um para todos
    v_nl := not (jsonb_typeof(e->'servicos') = 'array' and jsonb_array_length(e->'servicos') > 0);
    for v_sn in
      select left(btrim(t.n), 120) from jsonb_array_elements_text(
        case when jsonb_typeof(e->'servicos') = 'array' and jsonb_array_length(e->'servicos') > 0
             then e->'servicos' else '["(não lido)"]'::jsonb end) t(n)
    loop
      if v_sn = '' then v_sn := '(não lido)'; end if;
      if not (v_servs ? v_sn) then
        select s.id into v_sid from ag_servicos s where s.barbearia_id = b and s.id = ag_uuid(v_ms->>v_sn);
        if v_sid is null and v_sn <> '(não lido)' then v_sid := ag_fut_servico(b, v_sn); end if;
        v_servs := v_servs || jsonb_build_object(v_sn, jsonb_build_object('id', v_sid, 'n', 0));
      end if;
      v_sid := ag_uuid(v_servs->v_sn->>'id');
      v_servs := jsonb_set(v_servs, array[v_sn, 'n'], to_jsonb((v_servs->v_sn->>'n')::int + 1));
      if v_sid is null then v_falta := v_sn; continue; end if;
      if v_sid = any(v_sids) then continue; end if;
      select * into sv from ag_servicos where id = v_sid;
      v_sids := v_sids || v_sid;
      v_dur := v_dur + ag_dur(v_barb, v_sid);
      if sv.is_clube then v_clube := true; end if;
    end loop;
    -- 055: já veio: igual fica como está; com outros serviços lá, é trocado
    if v_row is not null then
      select array_agg(q.x order by q.x) into v_ord from unnest(v_sids) q(x);
      v_mudou := a.data <> v_dia or a.inicio <> v_ini or a.barbeiro_id <> v_barb;
      -- 061: mudou de lugar lá e continua no lugar antigo aqui (nem todos os dias foram lidos): vai para o lugar novo
      if v_nl or v_falta is not null or cardinality(v_sids) = 0 or (not v_mudou and ag_as_sids(v_row) = v_ord)
         or (v_mudou and (exists(select 1 from ag_pagamentos q where q.agendamento_id = a.id)
                          or exists(select 1 from ag_vendas_produtos q where q.agendamento_id = a.id))) then
        na := ag_fut_mais(na, 'ja_importados'); continue;
      end if;
      v_tira := v_row; v_obs := a.obs;
    end if;
    -- 055: a extensão não leu os serviços, e aqui o mesmo cliente já está marcado à mão nessa hora: vale o daqui, ligado ao de lá
    if v_esp and v_nl and v_row is null then
      select x.* into o from ag_agendamentos x
       where x.barbeiro_id = v_barb and x.data = v_dia and x.inicio = v_ini and x.status = 'confirmado' and x.as_id is null limit 1;
      if found and ag_as_livre(o, v_ger) and ag_as_mesmo(o.cliente_chave, o.cliente_nome, v_chave, v_nome) then
        if v_asid is not null then update ag_agendamentos set as_id = v_asid where id = o.id; end if;
        na := ag_fut_mais(na, 'ja_existe'); continue;
      end if;
    end if;
    if v_falta is not null or cardinality(v_sids) = 0 then
      na := ag_fut_mais(na, 'sem_servico');
      continue;
    end if;

    -- fim: "ate" é a próxima linha da agenda de lá. Ela só vale quando fica perto da duração do
    -- sistema novo (até 15 min a menos, até 30 a mais): mais curta que isso costuma ser um encaixe
    -- no meio do horário; mais longa, um intervalo sem linha. Fora dessa faixa vale a duração daqui.
    v_m := case when v_ate is not null then ag_t2m(v_ate) - ag_t2m(v_ini) end;
    v_dsis := case when v_dur > 0 then v_dur else greatest(coalesce(c.passo_min, 15), 30) end;
    if v_nl then
      -- serviços não lidos: a próxima linha é a única pista do tamanho. Nunca menor que o serviço
      -- que o dono escolheu, e até 3 horas.
      v_durf := case when v_m is not null and v_m >= 10 then greatest(least(v_m, 180), v_dsis) else v_dsis end;
    elsif v_m is not null and v_m >= greatest(v_dsis - 15, 10) and v_m <= v_dsis + 30 then
      v_durf := v_m;
    else
      v_durf := v_dsis;
    end if;
    v_durf := least(v_durf, 1439 - ag_t2m(v_ini));
    if v_durf < 5 then
      na := ag_fut_mais(na, 'invalidos');
      v_fora := v_fora || jsonb_build_object('t', 'invalido', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
      continue;
    end if;
    v_fim := ag_m2t(ag_t2m(v_ini) + v_durf);

    -- 055: finalizado à mão aqui (mesmo cliente, até 1 hora de diferença) e ainda em aberto lá: não entra outro ao lado
    if v_esp and v_row is null and exists(select 1 from ag_agendamentos x
         where x.barbearia_id = b and x.barbeiro_id = v_barb and x.data = v_dia and x.status = 'concluido' and x.as_id is null
           and abs(ag_t2m(x.inicio) - ag_t2m(v_ini)) <= 60 and ag_as_mesmo(x.cliente_chave, x.cliente_nome, v_chave, v_nome)) then
      na := ag_fut_mais(na, 'ja_existe'); continue;
    end if;

    -- o mesmo minuto do mesmo profissional já tem alguém
    select x.* into o from ag_agendamentos x
     where x.barbeiro_id = v_barb and x.data = v_dia and x.inicio = v_ini and x.status = 'confirmado' and x.id is distinct from v_row limit 1;
    if found then
      v_outro := o.cliente_chave;
      -- 055: marcado à mão aqui: igual ao de lá fica ligado a ele; diferente, dá lugar
      -- 061: também o que veio de lá e não está mais nessa hora no arquivo
      if v_esp and ag_as_livre(o, v_ger) and (o.as_id is null or not exists(
           select 1 from jsonb_array_elements(d->'agendamentos') z
            where z->>'id' = o.as_id and ag_fut_dia(z->>'dia') = v_dia and ag_fut_hora(z->>'hora') = v_ini)) then
        if v_row is not null then perform ag_as_trocar(b, v_lote, array[v_row], 'trocado'); end if;   -- 061: sai do lugar antigo
        v_igual := ag_as_mesmo(o.cliente_chave, o.cliente_nome, v_chave, v_nome);
        select array_agg(q.x order by q.x) into v_ord from unnest(v_sids) q(x);
        if v_igual and ag_as_sids(o.id) = v_ord then
          if v_asid is not null then update ag_agendamentos set as_id = v_asid where id = o.id; end if;
          na := ag_fut_mais(na, 'ja_existe'); continue;
        end if;
        v_tira := o.id; if v_igual then v_obs := o.obs; end if;
      elsif v_outro = v_chave then
        v_tira := null; na := ag_fut_mais(na, 'ja_existe');
      else
        v_tira := null; na := ag_fut_mais(na, 'ocupado');
        v_fora := v_fora || (jsonb_build_object('t', 'ocupado', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome)
                  -- 061: por que o daqui não saiu
                  || case when v_esp and v_ger is not null then jsonb_build_object('aqui', o.cliente_nome,
                            'pq', case when greatest(o.criado_em, o.atualizado_em) > v_ger then 'novo' else 'dinheiro' end) else '{}'::jsonb end);
      end if;
      if v_tira is null then continue; end if;
    end if;
    if v_tira is not null then
      select * into o from ag_agendamentos where id = v_tira;
      v_igual := ag_as_mesmo(o.cliente_chave, o.cliente_nome, v_chave, v_nome);
      v_troc := v_troc || jsonb_build_object('t', case when not v_igual then 'cliente' when o.id = v_row and v_mudou then 'mudou' else 'servico' end, 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'),
                  'prof', v_prof, 'cliente', v_nome,
                  'site', o.origem = 'site',      -- 061: o cliente marcou pelo site: o dono precisa avisar
                  'aqui', case when v_igual and o.id = v_row and v_mudou then to_char(o.data, 'DD/MM') || ' ' || to_char(o.inicio, 'HH24:MI')
                               when v_igual then (select string_agg(i.nome, ' + ' order by i.tipo desc, i.nome) from ag_agendamento_servicos i where i.agendamento_id = o.id)
                               else o.cliente_nome end,
                  'la', (select string_agg(s.nome, ' + ' order by u.ord) from unnest(v_sids) with ordinality u(sid, ord) join ag_servicos s on s.id = u.sid));
      perform ag_as_trocar(b, v_lote, array[v_tira], 'trocado');
    end if;

    -- em cima de outro horário, de um bloqueio ou fora do horário de trabalho: entra como encaixe
    v_mot := coalesce(ag_fora(b, v_barb, v_dia, ag_t2m(v_ini), ag_t2m(v_ini) + v_durf, 'painel'),
                      ag_conflito(b, v_barb, v_dia, v_ini, v_fim, null));
    if v_mot is not null then
      na := ag_fut_mais(na, case v_mot when 'ocupado' then 'em_cima' when 'bloqueado' then 'sobre_bloqueio' else 'fora_horario' end);
      if jsonb_array_length(v_prob) < 80 then
        v_prob := v_prob || jsonb_build_object('t', case v_mot when 'ocupado' then 'em_cima' when 'bloqueado' then 'sobre_bloqueio' else 'fora_horario' end,
                    'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
      end if;
    end if;

    -- serviço do clube para quem não tem plano no painel: entra, e o dono confere em Clube
    if v_clube then
      na := ag_fut_mais(na, 'clube');
      if left(v_chave, 3) = 'as:' or not exists(select 1 from ag_assinantes s
                      where s.barbearia_id = b and s.telefone_chave = ag_titular(b, v_chave)
                        and s.status in ('ativo', 'inadimplente') and not s.excluido) then
        na := ag_fut_mais(na, 'clube_sem_plano');
        if jsonb_array_length(v_prob) < 80 then
          v_prob := v_prob || jsonb_build_object('t', 'clube_sem_plano', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
        end if;
      end if;
    end if;

    begin
      v_membro := case when left(v_chave, 3) = 'as:' then false else ag_membro_desc(b, v_chave) end;
      insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim,
                                  duracao_min, is_clube, origem, encaixe, fut_lote, as_id, obs)
      values (b, v_barb, v_nome, v_tel, v_chave, v_dia, v_ini, v_fim, v_durf, v_clube, 'agenda_servico', v_mot is not null, v_lote, v_asid,
              case when v_nl then left('Veio do Agenda Serviço com ' || coalesce(nullif(btrim(e->>'servico_texto'), ''), 'mais de um serviço')
                                       || ': confira os serviços.', 200) else v_obs end)
      returning id into v_ag;
      insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube)
      select v_ag, s2.id, s2.nome, ag_dur(v_barb, s2.id), ag_preco_p(b, v_barb, s2.id, v_membro, v_dia, v_ini),
             case when s2.is_adicional then 'adicional' else 'principal' end, s2.is_clube
        from unnest(v_sids) with ordinality u(sid, ord) join ag_servicos s2 on s2.id = u.sid
       order by u.ord;
      if v_tel <> '' then perform ag_cliente_upsert(b, v_nome, v_tel); end if;
      -- 055: já estava na agenda e só ficou igual ao de lá: não conta como novo
      if v_tira is not null and v_igual then na := ag_fut_mais(na, 'trocados'); continue; end if;
      na := ag_fut_mais(na, 'entram');
      if v_semtel then na := ag_fut_mais(na, 'sem_telefone'); end if;
      if v_nl then na := ag_fut_mais(na, 'nao_lidos'); end if;
      v_dias := ag_fut_mais(v_dias, v_dia::text);
    exception when unique_violation then
      na := ag_fut_mais(na, 'ocupado');
      v_fora := v_fora || jsonb_build_object('t', 'ocupado', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
    end;
  end loop;

  -- ---------------------------------------------------------------- bloqueios
  for e in select value from jsonb_array_elements(coalesce(d->'bloqueios', '[]'::jsonb)) loop
    nb := ag_fut_mais(nb, 'total');
    if not v_com_bl then nb := ag_fut_mais(nb, 'pulados'); continue; end if;
    v_dia := ag_fut_dia(e->>'dia'); v_ini := ag_fut_hora(e->>'hora'); v_fim := ag_fut_hora(e->>'fim');
    v_prof := left(btrim(coalesce(e->>'profissional', '')), 80);
    v_asid := nullif(left(btrim(coalesce(e->>'id', '')), 40), '');
    if v_dia is null or v_ini is null or v_fim is null or v_fim <= v_ini or v_prof = '' or v_dia > ag_hoje() + 400 then
      nb := ag_fut_mais(nb, 'invalidos'); continue;
    end if;
    if (v_dia + v_fim) <= ag_agora() then nb := ag_fut_mais(nb, 'passados'); continue; end if;
    if not (v_profs ? v_prof) then
      x := v_mp->>v_prof;
      v_barb := null;
      if x is distinct from 'pular' then
        select br.id into v_barb from ag_barbeiros br where br.barbearia_id = b and br.id = ag_uuid(x);
        if v_barb is null then
          v_barb := ag_imp_barbeiro(b, v_prof);
          if v_barb is not null and not exists(select 1 from ag_barbeiros br where br.id = v_barb and br.ativo) then v_barb := null; end if;
        end if;
      end if;
      v_profs := v_profs || jsonb_build_object(v_prof, jsonb_build_object('id', v_barb, 'n', 0, 'pular', x is not distinct from 'pular'));
    end if;
    v_barb := ag_uuid(v_profs->v_prof->>'id');
    if (v_profs->v_prof->>'pular')::boolean then nb := ag_fut_mais(nb, 'pulados'); continue; end if;
    if v_barb is null then nb := ag_fut_mais(nb, 'sem_profissional'); continue; end if;
    if (v_asid is not null and (('b:' || v_asid || ':' || v_dia) = any(v_vistos)
          or exists(select 1 from ag_bloqueios q where q.barbearia_id = b and q.as_id = v_asid and q.data = v_dia)))
       or exists(select 1 from ag_bloqueios q where q.barbearia_id = b and q.barbeiro_id = v_barb and q.data = v_dia
                    and q.inicio <= v_ini and q.fim >= v_fim) then
      nb := ag_fut_mais(nb, 'ja'); continue;
    end if;
    if v_asid is not null then v_vistos := v_vistos || ('b:' || v_asid || ':' || v_dia); end if;
    -- fora do horário de trabalho o sistema novo já não oferece horário
    if not exists(select 1 from ag_janelas(b, v_barb, v_dia, 'painel') j where j.ini < ag_t2m(v_fim) and j.fim > ag_t2m(v_ini)) then
      nb := ag_fut_mais(nb, 'fechado'); continue;
    end if;
    insert into ag_bloqueios(barbearia_id, barbeiro_id, data, inicio, fim, motivo, fut_lote, as_id)
    values (b, v_barb, v_dia, v_ini, v_fim, nullif(left(btrim(coalesce(e->>'nome', '')), 80), ''), v_lote, v_asid);
    nb := ag_fut_mais(nb, 'entram');
  end loop;

  update ag_fut_lotes
     set resumo = coalesce(resumo, '{}'::jsonb)
                  || jsonb_build_object('ag', ag_fut_soma(resumo->'ag', na), 'bl', ag_fut_soma(resumo->'bl', nb))
   where id = v_lote;
  return jsonb_build_object('ok', true, 'lote', v_lote, 'ag', na, 'bl', nb, 'profissionais', v_profs, 'servicos', v_servs,
                            'por_dia', v_dias, 'problemas', v_prob, 'fora', v_fora)
         || case when v_esp then jsonb_build_object('trocas', v_troc) else '{}'::jsonb end;
end; $$;

revoke all on function ag_as_livre(ag_agendamentos, timestamptz), ag_as_sumidos(uuid, jsonb), ag_fut_processar(uuid, jsonb)
  from public, anon, authenticated;
