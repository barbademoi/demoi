-- ============================================================================
-- 055: IMPORTAÇÃO "DEIXAR IGUAL AO AGENDA SERVIÇO" (espelho)
--
-- Até a 054, o que foi lançado ou alterado à mão no painel ficava como estava, mesmo quando lá era diferente.
-- Com a opção "espelho" ligada na importação do arquivo completo, vale o que está lá:
--   - horário marcado à mão aqui, na mesma hora e com o mesmo cliente: fica ligado ao de lá; se os serviços ou o
--     cliente forem outros, dá lugar ao de lá;
--   - horário que só existe no painel (marcado à mão e sem nada lá nessa hora): sai da agenda;
--   - horário que veio de lá e mudou lá, mesmo alterado aqui: fica com o dia, a hora e os serviços de lá;
--   - comanda finalizada lá e em aberto, desmarcada ou finalizada diferente aqui: fica igual à de lá;
--   - horário de hoje que já passou e continua em aberto lá: entra em aberto.
-- Nunca muda sozinho, só mostra: o que foi mexido aqui depois da leitura, o que tem pagamento online, crédito,
-- "a receber" ou brinde, o que o cliente marcou pelo site, a comanda finalizada que só existe aqui e o horário
-- que veio de lá e foi desmarcado aqui.
-- Tudo o que sai fica guardado (ag_as_tirados, fechada para o site e o painel) e volta com "Desfazer".
--
-- Só mexe em ag_*. Pode rodar de novo. Nenhuma mensagem é enviada. Sem a opção, a importação é a mesma de antes.
-- ============================================================================
create table if not exists ag_as_tirados(
  id bigint generated always as identity primary key,
  barbearia_id uuid not null,
  lote uuid not null references ag_fut_lotes(id) on delete cascade,
  motivo text,
  antes jsonb not null,                 -- {ag, sv, vd, pg}: a linha e os itens dela, como estavam
  criado_em timestamptz not null default now()
);
create index if not exists ag_as_tirados_lote on ag_as_tirados(lote);
alter table ag_as_tirados enable row level security;
revoke all on ag_as_tirados from public, anon, authenticated;

-- o espelho pode trocar este horário? (nada de dinheiro online, crédito, a receber ou brinde; nem mexido depois da leitura)
create or replace function ag_as_livre(a ag_agendamentos, p_ger timestamptz) returns boolean
language sql stable set search_path = public as $$
  select coalesce(p_ger is not null and a.imp_mes_id is null and a.origem in ('painel', 'agenda_servico')
     and greatest(a.criado_em, a.atualizado_em, a.concluido_em, a.cancelado_em) <= p_ger
     and coalesce(a.credito_usado, 0) = 0 and coalesce(a.a_receber, 0) = 0
     and not exists(select 1 from ag_checkouts k where k.agendamento_id = a.id)
     and not exists(select 1 from ag_creditos k where k.origem_agendamento_id = a.id)
     and not exists(select 1 from ag_credito_usos k where k.agendamento_id = a.id)
     and not exists(select 1 from ag_app_brindes k where k.agendamento_id = a.id), false) $$;

-- o mesmo cliente? (pelo telefone, ou um nome começa com o outro)
create or replace function ag_as_mesmo(p_ch1 text, p_n1 text, p_ch2 text, p_n2 text) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(p_ch1 = p_ch2, false)
      or (length(ag_imp_norm(p_n1)) > 1 and length(ag_imp_norm(p_n2)) > 1
          and (ag_imp_norm(p_n1) || ' ' like ag_imp_norm(p_n2) || ' %' or ag_imp_norm(p_n2) || ' ' like ag_imp_norm(p_n1) || ' %')) $$;

-- os serviços do horário, em ordem fixa, para comparar
create or replace function ag_as_sids(p_ag uuid) returns uuid[]
language sql stable set search_path = public as $$
  select coalesce(array_agg(i.servico_id order by i.servico_id), '{}') from ag_agendamento_servicos i where i.agendamento_id = p_ag $$;

-- guarda e tira: o que sai da agenda para dar lugar ao de lá
create or replace function ag_as_trocar(b uuid, p_lote uuid, p_ids uuid[], p_motivo text) returns int
language plpgsql set search_path = public as $$
begin
  if p_ids is null or cardinality(p_ids) = 0 then return 0; end if;
  insert into ag_as_tirados(barbearia_id, lote, motivo, antes)
  select b, p_lote, p_motivo, jsonb_build_object('ag', to_jsonb(a),
           'sv', (select jsonb_agg(to_jsonb(i)) from ag_agendamento_servicos i where i.agendamento_id = a.id),
           'vd', (select jsonb_agg(to_jsonb(v)) from ag_vendas_produtos v where v.agendamento_id = a.id),
           'pg', (select jsonb_agg(to_jsonb(p)) from ag_pagamentos p where p.agendamento_id = a.id))
    from ag_agendamentos a where a.barbearia_id = b and a.id = any(p_ids);
  return ag_as_tirar(b, p_ids);
end; $$;

-- "Desfazer": o que saiu volta, se o lugar continua livre
create or replace function ag_as_devolver(b uuid, p_lote uuid) returns jsonb
language plpgsql set search_path = public as $$
declare t ag_as_tirados; a ag_agendamentos; n int := 0; n_nao int := 0;
begin
  perform set_config('ag.fut', 'on', true);
  for t in select * from ag_as_tirados where barbearia_id = b and lote = p_lote order by id loop
    a := jsonb_populate_record(null::ag_agendamentos, t.antes->'ag');
    if exists(select 1 from ag_agendamentos x where x.id = a.id
                 or (x.barbearia_id = b and a.as_id is not null and x.as_id = a.as_id)
                 or (a.status = 'confirmado' and x.barbeiro_id = a.barbeiro_id and x.data = a.data and x.inicio = a.inicio and x.status = 'confirmado')) then
      n_nao := n_nao + 1; continue;
    end if;
    if a.fut_lote is not null and not exists(select 1 from ag_fut_lotes l where l.id = a.fut_lote) then a.fut_lote := null; end if;
    insert into ag_agendamentos select (a).*;
    insert into ag_agendamento_servicos select (jsonb_populate_record(null::ag_agendamento_servicos, x)).*
      from jsonb_array_elements(case when jsonb_typeof(t.antes->'sv') = 'array' then t.antes->'sv' else '[]'::jsonb end) x;
    insert into ag_vendas_produtos select (jsonb_populate_record(null::ag_vendas_produtos, x)).*
      from jsonb_array_elements(case when jsonb_typeof(t.antes->'vd') = 'array' then t.antes->'vd' else '[]'::jsonb end) x;
    insert into ag_pagamentos select (jsonb_populate_record(null::ag_pagamentos, x)).*
      from jsonb_array_elements(case when jsonb_typeof(t.antes->'pg') = 'array' then t.antes->'pg' else '[]'::jsonb end) x;
    n := n + 1;
  end loop;
  delete from ag_as_tirados where barbearia_id = b and lote = p_lote;
  return jsonb_build_object('voltaram', n, 'nao_voltaram', n_nao);
end; $$;

-- ---------------------------------------------------------------- o que saiu ou mudou de lugar lá, e o que só existe aqui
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
       where x.barbearia_id = b and x.status = 'concluido' and x.imp_mes_id is null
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

-- ---------------------------------------------------------------- comandas finalizadas
create or replace function ag_as_comandas(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  c ag_config; br ag_barbeiros; sv ag_servicos; pr ag_produtos; a ag_agendamentos;
  v_lote uuid;
  v_mp jsonb := case when jsonb_typeof(d->'mapa_prof') = 'object' then d->'mapa_prof' else '{}'::jsonb end;
  v_ms jsonb := case when jsonb_typeof(d->'mapa_serv') = 'object' then d->'mapa_serv' else '{}'::jsonb end;
  e jsonb; it jsonb;
  v_dia date; v_ini time; v_ate time; v_fim time; v_prof text; v_barb uuid; v_tel text; v_chave text; v_nome text; v_asid text;
  v_sn text; v_sid uuid; v_cl boolean; v_val numeric; v_qtd int; v_semtel boolean; v_tirar uuid;
  v_itens jsonb; v_prods jsonb; v_pags jsonb; v_lin jsonb;
  v_s numeric; v_p numeric; v_pu numeric; v_pg numeric; v_sinal numeric; v_total numeric; v_lista numeric; v_taxa numeric; v_ratio numeric;
  v_unit boolean; v_ajust boolean; v_clube boolean; v_bloco int; v_m int; v_dur int; v_ag uuid;
  v_agora timestamptz := now(); v_cri timestamptz; v_conc timestamptz;
  nc jsonb := '{}'::jsonb;        -- contadores
  v_profs jsonb := '{}'::jsonb;   -- nome no arquivo -> {id, n, pular}
  v_servs jsonb := '{}'::jsonb;   -- nome no arquivo -> {id, n}
  v_dias jsonb := '{}'::jsonb;    -- dia -> quantas entram
  v_hist jsonb := '{}'::jsonb;    -- dia -> já veio pelo relatório do mês?
  v_fora jsonb := '[]'::jsonb;    -- não entrou e o dono precisa saber (o pedaço tem no máximo 300)
  v_vistos text[] := '{}'; v_cent bigint := 0;
  v_upd uuid; v_upd_lote uuid; v_falt boolean; v_mens numeric; v_resta numeric; v_soma numeric; v_igual uuid; v_usados uuid[] := '{}'; v_ids text[]; v_frouxo boolean;
  v_nova text; v_velha text; v_antes numeric; v_hora_aqui time;
  v_mudou jsonb := '[]'::jsonb;    -- já tinha vindo e mudou lá: valor de antes e de agora
  -- 055: espelho (o que está lá vale)
  v_esp boolean := coalesce((d->>'espelho')::boolean, false); v_ger timestamptz := ag_as_ts(d->>'gerado_em'); v_outros uuid[];
  v_conf jsonb := '[]'::jsonb;     -- já está finalizada aqui, mas com valor ou hora diferente: o dono confere
begin
  if jsonb_typeof(coalesce(d->'comandas', '[]'::jsonb)) <> 'array' then
    return jsonb_build_object('ok', false, 'motivo', 'arquivo'); end if;
  if jsonb_array_length(coalesce(d->'comandas', '[]'::jsonb)) > 300 then
    return jsonb_build_object('ok', false, 'motivo', 'pedaco_grande'); end if;
  v_lote := ag_as_lote(b, d);
  if v_lote is null then return jsonb_build_object('ok', false, 'motivo', 'lote'); end if;
  select * into c from ag_config where barbearia_id = b;
  perform set_config('ag.fut', 'on', true);
  select coalesce(array_agg(x->>'id') filter (where x->>'id' is not null), '{}') into v_ids from jsonb_array_elements(coalesce(d->'comandas', '[]'::jsonb)) x;

  for e in select value from jsonb_array_elements(coalesce(d->'comandas', '[]'::jsonb)) loop
    nc := ag_fut_mais(nc, 'total');
    v_dia := ag_fut_dia(e->>'dia'); v_ini := ag_fut_hora(e->>'hora'); v_ate := ag_fut_hora(e->>'ate');
    v_prof := left(btrim(coalesce(e->>'profissional', '')), 80);
    v_nome := left(btrim(regexp_replace(coalesce(e->>'cliente', ''), '\s+', ' ', 'g')), 120);
    v_tel := left(btrim(coalesce(e->>'telefone', '')), 30);
    v_asid := nullif(left(btrim(coalesce(e->>'id', '')), 40), '');
    if v_dia is null or v_ini is null or v_prof = '' or v_dia > ag_hoje() or v_dia < ag_hoje() - 400 then
      nc := ag_fut_mais(nc, 'invalidos');
      v_fora := v_fora || jsonb_build_object('t', 'invalido', 'dia', left(e->>'dia', 12), 'hora', left(e->>'hora', 8), 'prof', v_prof, 'cliente', v_nome);
      continue;
    end if;
    -- a extensão não conseguiu abrir a comanda: sem valores não entra
    if not coalesce((e->>'lida')::boolean, false) then
      nc := ag_fut_mais(nc, 'nao_lidas');
      v_fora := v_fora || jsonb_build_object('t', 'nao_lida', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
      continue;
    end if;

    -- profissional (quem já saiu da equipe também vale: a comanda é antiga)
    if not (v_profs ? v_prof) then v_profs := v_profs || jsonb_build_object(v_prof, ag_as_prof(b, v_mp, v_prof, true)); end if;
    v_barb := ag_uuid(v_profs->v_prof->>'id');
    v_profs := jsonb_set(v_profs, array[v_prof, 'n'], to_jsonb((v_profs->v_prof->>'n')::int + 1));
    if (v_profs->v_prof->>'pular')::boolean then nc := ag_fut_mais(nc, 'pulados'); continue; end if;
    if v_barb is null then nc := ag_fut_mais(nc, 'sem_profissional'); continue; end if;
    select * into br from ag_barbeiros where id = v_barb;

    -- o dia já veio pelo relatório do mês (Histórico levado para a agenda): não entra de novo
    if not (v_hist ? v_dia::text) then
      v_hist := v_hist || jsonb_build_object(v_dia::text, exists(select 1 from ag_agendamentos x
                  where x.barbearia_id = b and x.data = v_dia and x.imp_mes_id is not null));
    end if;
    -- 052: só entra a que falta no relatório: ninguém com esse nome e nada nessa hora, nesse profissional
    v_falt := false;
    if (v_hist->>(v_dia::text))::boolean then
      if exists(select 1 from ag_agendamentos x
                 where x.barbearia_id = b and x.data = v_dia and x.barbeiro_id = v_barb and x.imp_mes_id is not null
                   and (x.inicio = v_ini or ag_imp_norm(x.cliente_nome) = ag_imp_norm(v_nome))) then
        nc := ag_fut_mais(nc, 'ja_no_historico'); continue;
      end if;
      v_falt := true;
    end if;

    -- o mesmo número de lá já está no painel?
    v_tirar := null; v_upd := null; v_upd_lote := null;
    if v_asid is not null then
      if v_asid = any(v_vistos) then nc := ag_fut_mais(nc, 'repetidas'); continue; end if;
      v_vistos := v_vistos || v_asid;
      select * into a from ag_agendamentos x where x.barbearia_id = b and x.as_id = v_asid
       order by (x.status = 'concluido') desc, (x.status = 'confirmado') desc, x.criado_em limit 1;
      if found then
        if a.status = 'concluido' then
          -- 052: já veio finalizada e ninguém mexeu aqui: se mudou lá, é trocada pela de agora (compara adiante)
          if a.as_imp_em is not null and a.atualizado_em = a.as_imp_em
             and coalesce(a.credito_usado, 0) = 0 and coalesce(a.a_receber, 0) = 0
             and not exists(select 1 from ag_checkouts k where k.agendamento_id = a.id) then
            v_upd := a.id; v_upd_lote := case when v_esp then null else a.fut_lote end;
          elsif v_esp and ag_as_livre(a, v_ger) then
            v_upd := a.id;      -- 055: finalizada ou corrigida aqui: compara adiante e, se for diferente, fica a de lá
          else
            nc := ag_fut_mais(nc, 'ja_importados');
            -- finalizada no painel com valor diferente do de lá: não muda, mas o dono fica sabendo
            v_soma := ag_as_itens_soma(e);
            if abs(coalesce(a.total, 0) - v_soma) > 0.01 then
              v_conf := v_conf || jsonb_build_object('dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome,
                                                     'hora_aqui', to_char(a.inicio, 'HH24:MI'), 'aqui', coalesce(a.total, 0), 'la', v_soma);
            end if;
            continue;
          end if;
        end if;
        if v_upd is null and a.status <> 'confirmado' and not (v_esp and ag_as_livre(a, v_ger)) then
          nc := ag_fut_mais(nc, 'desmarcado_no_painel');
          v_fora := v_fora || jsonb_build_object('t', 'desmarcado_no_painel', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
          continue;
        end if;
        if v_upd is null and not ag_as_intacto(a) and not (v_esp and ag_as_livre(a, v_ger)) then
          nc := ag_fut_mais(nc, 'aberto_mexido');
          v_fora := v_fora || jsonb_build_object('t', 'aberto_mexido', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
          continue;
        end if;
        if v_upd is null then v_tirar := a.id; end if;      -- veio de lá em aberto e ninguém mexeu: dá lugar à comanda finalizada
      end if;
    end if;

    -- cliente
    v_chave := ag_chave(v_tel);
    if length(v_nome) < 2 then v_nome := 'Cliente sem nome'; end if;
    v_semtel := length(v_chave) < 10;
    if v_semtel then
      v_tel := ''; v_chave := 'as:' || coalesce(nullif(ag_imp_norm(v_nome), ''), 'sem nome');
    end if;
    -- a mesma comanda já foi finalizada no painel (mesmo profissional, minuto e cliente)
    if v_upd is null and exists(select 1 from ag_agendamentos x where x.barbearia_id = b and x.barbeiro_id = v_barb and x.data = v_dia
                 and x.inicio = v_ini and x.status = 'concluido' and x.cliente_chave = v_chave and x.as_id is not null) then
      nc := ag_fut_mais(nc, 'ja_existe'); continue;
    end if;
    -- 052: ou foi lançada à mão aqui: mesmo profissional e cliente (pelo telefone ou pelo nome), até 1 hora de
    -- diferença. Cada uma daqui vale por uma só de lá.
    if v_upd is null then
      v_igual := null;
      select x.id, x.inicio, coalesce(x.total, 0) into v_igual, v_hora_aqui, v_antes from ag_agendamentos x
       where x.barbearia_id = b and x.barbeiro_id = v_barb and x.data = v_dia and x.status = 'concluido'
         and x.imp_mes_id is null and not (x.id = any(v_usados))
         -- lançada aqui, ou veio de lá em aberto, foi finalizada aqui e lá ganhou outro número (remarcada)
         and (x.as_id is null or (x.as_imp_em is null and not (x.as_id = any(v_ids))))
         and (x.cliente_chave = v_chave
              or (length(ag_imp_norm(v_nome)) > 1 and length(ag_imp_norm(x.cliente_nome)) > 1
                  and (ag_imp_norm(x.cliente_nome) || ' ' like ag_imp_norm(v_nome) || ' %'
                       or ag_imp_norm(v_nome) || ' ' like ag_imp_norm(x.cliente_nome) || ' %')))
         and abs(ag_t2m(x.inicio) - ag_t2m(v_ini)) <= 60
       order by abs(ag_t2m(x.inicio) - ag_t2m(v_ini)), (x.cliente_chave = v_chave) desc, x.criado_em limit 1;
      if v_igual is not null and v_esp then
        select * into a from ag_agendamentos where id = v_igual;
        if ag_as_livre(a, v_ger) then v_usados := v_usados || v_igual; v_upd := v_igual; v_igual := null; end if;
      end if;
      if v_igual is not null then
        v_usados := v_usados || v_igual;
        nc := ag_fut_mais(nc, 'ja_existe');
        v_soma := ag_as_itens_soma(e);
        if v_hora_aqui <> v_ini or abs(v_antes - v_soma) > 0.01 then
          v_conf := v_conf || jsonb_build_object('dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome,
                                                 'hora_aqui', to_char(v_hora_aqui, 'HH24:MI'), 'aqui', v_antes, 'la', v_soma);
        end if;
        continue;
      end if;
    end if;
    -- 055: marcado à mão aqui e em aberto (na mesma hora, ou o mesmo cliente até 1 hora de diferença): dá lugar a esta
    v_outros := null;
    if v_esp and v_upd is null then
      select array_agg(x.id) into v_outros from ag_agendamentos x
       where x.barbearia_id = b and x.barbeiro_id = v_barb and x.data = v_dia and x.status = 'confirmado' and x.as_id is null
         and x.id is distinct from v_tirar and ag_as_livre(x, v_ger)
         and (x.inicio = v_ini or (abs(ag_t2m(x.inicio) - ag_t2m(v_ini)) <= 60 and ag_as_mesmo(x.cliente_chave, x.cliente_nome, v_chave, v_nome)));
    end if;
    -- o mesmo horário está em aberto aqui e não é o que veio de lá: não entra outro ao lado (contaria em dobro).
    -- O dono finaliza o daqui, ou apaga e traz o arquivo de novo.
    if v_upd is null and exists(select 1 from ag_agendamentos x where x.barbearia_id = b and x.barbeiro_id = v_barb and x.data = v_dia
                 and x.inicio = v_ini and x.status = 'confirmado' and x.cliente_chave = v_chave
                 and x.id is distinct from v_tirar and not (x.id = any(coalesce(v_outros, '{}')))) then
      nc := ag_fut_mais(nc, 'aberto_aqui');
      v_fora := v_fora || jsonb_build_object('t', 'aberto_aqui', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
      continue;
    end if;

    -- serviços: o do cadastro com o mesmo nome (ou a escolha do dono); sem par, entra com o nome de lá
    v_itens := '[]'::jsonb; v_s := 0; v_clube := false; v_bloco := 0;
    for it in select value from jsonb_array_elements(case when jsonb_typeof(e->'servicos') = 'array' then e->'servicos' else '[]'::jsonb end) loop
      v_sn := left(btrim(coalesce(it->>'nome', '')), 120);
      if v_sn = '' then continue; end if;
      if not (v_servs ? v_sn) then
        select s.id into v_sid from ag_servicos s where s.barbearia_id = b and s.id = ag_uuid(v_ms->>v_sn);
        if v_sid is null then v_sid := ag_fut_servico(b, v_sn); end if;
        v_servs := v_servs || jsonb_build_object(v_sn, jsonb_build_object('id', v_sid, 'n', 0));
      end if;
      v_sid := ag_uuid(v_servs->v_sn->>'id');
      v_servs := jsonb_set(v_servs, array[v_sn, 'n'], to_jsonb((v_servs->v_sn->>'n')::int + 1));
      v_val := greatest(ag_as_num(it->>'valor'), 0);
      if v_sid is not null then
        select * into sv from ag_servicos where id = v_sid;
        v_itens := v_itens || jsonb_build_object('k', 's', 'sid', v_sid, 'nome', sv.nome, 'dur', ag_dur(v_barb, v_sid), 'valor', v_val,
                     'desc', greatest(ag_as_num(it->>'desconto'), 0), 'clube', sv.is_clube, 'adic', sv.is_adicional, 'pct', sv.comissao_pct);
        v_bloco := v_bloco + ag_dur(v_barb, v_sid);
        if sv.is_clube then v_clube := true; end if;
      else
        v_cl := v_sn ~* 'clube';
        v_itens := v_itens || jsonb_build_object('k', 's', 'sid', null, 'nome', v_sn, 'dur', case when v_cl then 30 else 0 end, 'valor', v_val,
                     'desc', greatest(ag_as_num(it->>'desconto'), 0), 'clube', v_cl, 'adic', false, 'pct', null);
        v_bloco := v_bloco + case when v_cl then 30 else 0 end;
        if v_cl then v_clube := true; end if;
        nc := ag_fut_mais(nc, 'fora_do_cadastro');
      end if;
      v_s := v_s + v_val;
    end loop;
    if jsonb_array_length(v_itens) = 0 then
      nc := ag_fut_mais(nc, 'sem_servico');
      v_fora := v_fora || jsonb_build_object('t', 'sem_servico', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
      continue;
    end if;

    -- produtos da comanda (o do cadastro com o mesmo nome, se tiver; o estoque não muda)
    v_prods := '[]'::jsonb; v_p := 0; v_pu := 0;
    for it in select value from jsonb_array_elements(case when jsonb_typeof(e->'produtos') = 'array' then e->'produtos' else '[]'::jsonb end) loop
      v_sn := left(btrim(coalesce(it->>'nome', '')), 120);
      if v_sn = '' then continue; end if;
      v_qtd := least(greatest(coalesce(ag_int(it->>'qtd'), 1), 1), 99);
      v_val := greatest(ag_as_num(it->>'valor'), 0);
      pr := null;
      select p.* into pr from ag_produtos p
       where p.barbearia_id = b and ag_imp_k(v_sn) <> '' and (ag_imp_k(p.nome) = ag_imp_k(v_sn) or ag_imp_kw(p.nome) = ag_imp_kw(v_sn))
       order by (ag_imp_k(p.nome) = ag_imp_k(v_sn)) desc, p.ativo desc, p.ordem nulls last, p.nome limit 1;
      v_prods := v_prods || jsonb_build_object('k', 'p', 'pid', pr.id, 'nome', coalesce(pr.nome, v_sn), 'qtd', v_qtd, 'valor', v_val,
                   'desc', greatest(ag_as_num(it->>'desconto'), 0), 'pct', pr.comissao_pct);
      v_p := v_p + v_val; v_pu := v_pu + v_val * v_qtd;
      nc := ag_fut_mais(nc, 'produtos');
    end loop;

    -- pagamentos
    v_pags := '[]'::jsonb; v_pg := 0;
    for it in select value from jsonb_array_elements(case when jsonb_typeof(e->'pagamentos') = 'array' then e->'pagamentos' else '[]'::jsonb end) loop
      v_sn := left(btrim(coalesce(it->>'forma', '')), 60);
      v_val := ag_as_num(it->>'valor');
      if v_sn = '' or v_val <= 0 then continue; end if;
      v_pags := v_pags || jsonb_build_object('forma', v_sn, 'valor', v_val);
      v_pg := v_pg + v_val;
    end loop;
    v_sinal := greatest(ag_as_num(e->>'sinal'), 0);

    -- o total da comanda é o que foi pago. O valor do produto pode vir da linha ou da unidade: vale o
    -- que fechar com os pagamentos. Pago a menos = desconto (sai das linhas); pago a mais = uma linha
    -- "Diferença". Sem pagamento nenhum, fica em "Não informada".
    v_unit := false; v_ajust := false;
    -- 052: o cliente pagou a mensalidade do clube junto. O que passou dos itens é a mensalidade: ela entra em
    -- Clube (pela cobrança), então sai do pagamento da comanda e não vira serviço.
    v_mens := 0;
    if ag_as_num(e->>'assinaturas') > 0 and v_pg > v_s + v_p + 0.01 then
      v_mens := v_pg - (v_s + v_p); v_resta := v_mens;
      select coalesce(jsonb_agg(q.x || jsonb_build_object('valor', q.v - q.tira) order by q.o) filter (where q.v - q.tira > 0.005), '[]'::jsonb)
        into v_pags
        from (select z.x, z.o, z.v, least(z.v, greatest(v_resta - coalesce(sum(z.v) over (order by z.ig desc, z.v desc, z.o
                                                          rows between unbounded preceding and 1 preceding), 0), 0)) tira
                from (select t.x, t.o, (t.x->>'valor')::numeric v, (abs((t.x->>'valor')::numeric - v_resta) <= 0.01) ig
                        from jsonb_array_elements(v_pags) with ordinality t(x, o)) z) q;
      v_pg := v_s + v_p;
      nc := ag_fut_mais(nc, 'mensalidades');
    end if;
    -- 052: o sinal pago pelo site de lá chega já sem a taxa (R$ 60,00 vira R$ 59,40): o que falta para fechar a
    -- comanda, se for do tamanho do sinal, foi pago online
    if v_sinal > 0 then
      v_unit := v_p > 0 and v_pu > v_p + 0.01 and v_s + v_pu - v_pg between v_sinal - 0.01 and v_sinal * 1.06 + 0.01
                and not (v_s + v_p - v_pg between v_sinal - 0.01 and v_sinal * 1.06 + 0.01);
      v_resta := v_s + (case when v_unit then v_pu else v_p end) - v_pg;
      if v_resta between v_sinal - 0.01 and v_sinal * 1.06 + 0.01 then
        v_pags := v_pags || jsonb_build_object('forma', 'Sinal online', 'valor', v_resta); v_pg := v_pg + v_resta;
      end if;
    end if;
    if v_pg > 0 then
      if v_unit then null;
      elsif abs(v_pg - (v_s + v_p)) <= 0.01 then null;
      elsif v_p > 0 and abs(v_pg - (v_s + v_pu)) <= 0.01 then v_unit := true;
      else
        v_ajust := true;
      end if;
    end if;
    if v_unit then
      select coalesce(jsonb_agg(x || jsonb_build_object('valor', (x->>'valor')::numeric * (x->>'qtd')::int) order by o), '[]'::jsonb)
        into v_prods from jsonb_array_elements(v_prods) with ordinality t(x, o);
      v_p := v_pu;
    end if;
    v_lista := v_s + v_p;
    if v_pg > 0 then
      v_total := v_pg;
      if v_pg > v_lista + 0.01 then
        v_itens := v_itens || jsonb_build_object('k', 's', 'sid', null, 'nome', 'Diferença (Agenda Serviço)', 'dur', 0,
                     'valor', v_pg - v_lista, 'desc', 0, 'clube', false, 'adic', true, 'pct', 0);
        v_lista := v_pg;
      end if;
    else
      v_total := v_lista;
      if v_total > 0 then
        v_pags := jsonb_build_array(jsonb_build_object('forma', 'Não informada', 'valor', v_total));
        if v_upd is null then nc := ag_fut_mais(nc, 'sem_pagamento'); end if;
      end if;
    end if;
    if v_ajust and v_upd is null then nc := ag_fut_mais(nc, 'ajustadas'); end if;
    v_lin := ag_as_rateio(v_itens || v_prods, v_total);

    -- 052: já tinha vindo: igual fica como está; diferente é trocada (continua na importação em que veio)
    -- Serviço que hoje não casa com o cadastro (a escolha do dono fica no computador dele): compara só os valores,
    -- para não trocar uma comanda igual e perder a escolha já feita.
    if v_upd is not null then
      v_frouxo := exists(select 1 from jsonb_array_elements(v_lin) x where x->>'k' = 's' and x->>'sid' is null);
      select v_barb::text || v_dia || v_ini || coalesce(string_agg(q.t, '|' order by q.t), '') into v_nova from (
        select 's:' || case when v_frouxo then '' else x->>'sid' end || ':' || (x->>'valor')::numeric(12,2) || ':' || (x->>'fin')::numeric(12,2) t
          from jsonb_array_elements(v_lin) x where x->>'k' = 's'
        union all
        select 'p:' || ag_imp_norm(x->>'nome') || ':' || (x->>'qtd')::int || ':' || (x->>'valor')::numeric(12,2) || ':' || (x->>'fin')::numeric(12,2)
          from jsonb_array_elements(v_lin) x where x->>'k' = 'p'
        union all
        select 'g:' || ag_imp_norm(x->>'forma') || ':' || (x->>'valor')::numeric(12,2) from jsonb_array_elements(v_pags) x) q;
      select a.barbeiro_id::text || a.data || a.inicio || coalesce(string_agg(q.t, '|' order by q.t), '') into v_velha from (
        select 's:' || case when v_frouxo then '' else coalesce(i.servico_id::text, '-') end || ':' || i.preco::numeric(12,2) || ':' || coalesce(i.valor_final, i.preco)::numeric(12,2) t
          from ag_agendamento_servicos i where i.agendamento_id = v_upd
        union all
        select 'p:' || ag_imp_norm(v.nome) || ':' || v.qtd || ':' || v.total::numeric(12,2) || ':' || coalesce(v.valor_final, v.total)::numeric(12,2)
          from ag_vendas_produtos v where v.agendamento_id = v_upd
        union all
        select 'g:' || ag_imp_norm(p.forma_nome) || ':' || p.valor::numeric(12,2) from ag_pagamentos p where p.agendamento_id = v_upd) q;
      if v_nova is not distinct from v_velha then
        -- 055: igual à de lá e lançada à mão: fica ligada ao número de lá
        if v_esp and a.as_id is null and v_asid is not null then update ag_agendamentos set as_id = v_asid where id = a.id and as_id is null; end if;
        nc := ag_fut_mais(nc, 'ja_importados'); continue;
      end if;
    end if;

    -- as taxas das formas de pagamento (as do cadastro do painel)
    select coalesce(sum(round((x->>'valor')::numeric * coalesce(f.taxa_pct, 0) / 100, 2)), 0) into v_taxa
      from jsonb_array_elements(v_pags) x
      left join lateral (select f.taxa_pct from ag_formas_pagamento f
                          where f.barbearia_id = b and ag_imp_norm(f.nome) = ag_imp_norm(x->>'forma')
                          order by f.ativo desc limit 1) f on true;
    v_ratio := case when coalesce(c.comissao_desconta_taxa, false) and v_total > 0 then v_taxa / v_total else 0 end;

    -- o bloco na agenda: o tempo do cadastro, até a próxima linha de lá; 15 min no mínimo
    if v_bloco <= 0 then v_bloco := 30; end if;
    v_m := case when v_ate is not null then ag_t2m(v_ate) - ag_t2m(v_ini) end;
    v_dur := greatest(case when v_m is not null and v_m >= 5 then least(v_bloco, v_m) else v_bloco end, 15);
    v_dur := least(v_dur, 1439 - ag_t2m(v_ini));
    if v_dur < 1 then
      nc := ag_fut_mais(nc, 'invalidos');
      v_fora := v_fora || jsonb_build_object('t', 'invalido', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
      continue;
    end if;
    if v_upd is not null then
      v_mudou := v_mudou || jsonb_build_object('dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome,
                                               'antes', coalesce(a.total, 0), 'agora', v_total);
      if v_esp then perform ag_as_trocar(b, v_lote, array[v_upd], 'finalizada'); else perform ag_as_tirar(b, array[v_upd]); end if;
    end if;
    v_fim := ag_m2t(ag_t2m(v_ini) + v_dur);
    v_cri := least((v_dia + v_ini) at time zone 'America/Sao_Paulo', v_agora);
    v_conc := least((v_dia + v_fim) at time zone 'America/Sao_Paulo', v_agora);

    if v_tirar is not null then
      if v_esp then perform ag_as_trocar(b, v_lote, array[v_tirar], 'finalizada'); else perform ag_as_tirar(b, array[v_tirar]); end if;
      nc := ag_fut_mais(nc, 'substituidos');
    end if;
    if v_outros is not null then
      perform ag_as_trocar(b, v_lote, v_outros, 'finalizada');
      if v_tirar is null then nc := ag_fut_mais(nc, 'substituidos'); end if;
    end if;
    insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
           is_clube, status, origem, criado_em, concluido_em, atualizado_em, as_imp_em, desconto, total, fut_lote, as_id, obs)
    values (b, v_barb, v_nome, v_tel, v_chave, v_dia, v_ini, v_fim, v_dur, v_clube, 'concluido', 'agenda_servico', v_cri, v_conc,
            v_agora, v_agora, greatest(v_lista - v_total, 0), v_total, coalesce(v_upd_lote, v_lote), v_asid,
            nullif(left(btrim(coalesce(e->>'obs', '')), 200), ''))
    returning id into v_ag;

    -- serviços: comissão pelas regras do painel (clube: pelas horas, no relatório). Com "a comissão
    -- desconta a taxa", sai o que as taxas da comanda levaram.
    insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube,
           valor_final, comissao_pct, comissao_valor)
    select v_ag, ag_uuid(x->>'sid'), left(x->>'nome', 120), (x->>'dur')::int, (x->>'valor')::numeric,
           case when (x->>'adic')::boolean then 'adicional'
                when row_number() over (order by (x->>'adic')::boolean, o) = 1 then 'principal'
                else 'adicional' end,
           (x->>'clube')::boolean, (x->>'fin')::numeric, q.pct, round((x->>'fin')::numeric * (1 - v_ratio) * q.pct / 100, 2)
      from jsonb_array_elements(v_lin) with ordinality t(x, o)
      cross join lateral (select case when (x->>'clube')::boolean then 0
                                      else coalesce((x->>'pct')::numeric, br.comissao_servico, 0) end pct) q
     where x->>'k' = 's';

    insert into ag_vendas_produtos(barbearia_id, agendamento_id, barbeiro_id, data, produto_id, nome, qtd, preco_unit, total,
           valor_final, comissao_pct, comissao_valor, criado_em)
    select b, v_ag, v_barb, v_dia, ag_uuid(x->>'pid'), left(x->>'nome', 120), (x->>'qtd')::int,
           round((x->>'valor')::numeric / (x->>'qtd')::int, 2), (x->>'valor')::numeric, (x->>'fin')::numeric,
           q.pct, round((x->>'fin')::numeric * (1 - v_ratio) * q.pct / 100, 2), v_conc
      from jsonb_array_elements(v_lin) x
      cross join lateral (select coalesce((x->>'pct')::numeric, br.comissao_produto, 0) pct) q
     where x->>'k' = 'p';

    insert into ag_pagamentos(barbearia_id, agendamento_id, data, forma_id, forma_nome, valor, taxa_pct, taxa_valor, criado_em)
    select b, v_ag, v_dia, f.id, coalesce(f.nome, left(x->>'forma', 60)), (x->>'valor')::numeric, coalesce(f.taxa_pct, 0),
           round((x->>'valor')::numeric * coalesce(f.taxa_pct, 0) / 100, 2), v_conc
      from jsonb_array_elements(v_pags) x
      left join lateral (select f.id, f.nome, f.taxa_pct from ag_formas_pagamento f
                          where f.barbearia_id = b and ag_imp_norm(f.nome) = ag_imp_norm(x->>'forma')
                          order by f.ativo desc limit 1) f on true;

    if v_tel <> '' then perform ag_cliente_upsert(b, v_nome, v_tel); end if;
    if v_upd is not null then nc := ag_fut_mais(nc, 'atualizadas'); continue; end if;
    nc := ag_fut_mais(nc, 'entram');
    if v_falt then nc := ag_fut_mais(nc, 'faltavam'); end if;
    if v_semtel then nc := ag_fut_mais(nc, 'sem_telefone'); end if;
    if v_clube then nc := ag_fut_mais(nc, 'clube'); end if;
    v_cent := v_cent + round(v_total * 100)::bigint;
    v_dias := ag_fut_mais(v_dias, v_dia::text);
  end loop;

  nc := nc || jsonb_build_object('valor_centavos', v_cent);
  update ag_fut_lotes
     set resumo = coalesce(resumo, '{}'::jsonb) || jsonb_build_object('cmd', ag_fut_soma(resumo->'cmd', nc))
   where id = v_lote;
  return jsonb_build_object('ok', true, 'lote', v_lote, 'cmd', nc, 'profissionais', v_profs, 'servicos', v_servs,
                            'por_dia', v_dias, 'fora', v_fora, 'mudaram', v_mudou, 'conferir', v_conf);
end; $$;

-- ---------------------------------------------------------------- horários em aberto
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
  a ag_agendamentos; o ag_agendamentos; v_row uuid; v_tira uuid; v_obs text; v_ord uuid[]; v_igual boolean;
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
    v_row := null; v_tira := null; v_obs := null;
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
      if v_nl or v_falta is not null or cardinality(v_sids) = 0 or a.data <> v_dia or a.inicio <> v_ini or a.barbeiro_id <> v_barb
         or ag_as_sids(v_row) = v_ord then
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
      if v_esp and o.as_id is null and ag_as_livre(o, v_ger) then
        v_igual := ag_as_mesmo(o.cliente_chave, o.cliente_nome, v_chave, v_nome);
        select array_agg(q.x order by q.x) into v_ord from unnest(v_sids) q(x);
        if v_igual and ag_as_sids(o.id) = v_ord then
          if v_asid is not null then update ag_agendamentos set as_id = v_asid where id = o.id; end if;
          na := ag_fut_mais(na, 'ja_existe'); continue;
        end if;
        v_tira := o.id; if v_igual then v_obs := o.obs; end if;
      elsif v_outro = v_chave then
        na := ag_fut_mais(na, 'ja_existe');
      else
        na := ag_fut_mais(na, 'ocupado');
        v_fora := v_fora || jsonb_build_object('t', 'ocupado', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
      end if;
      if v_tira is null then continue; end if;
    end if;
    if v_tira is not null then
      select * into o from ag_agendamentos where id = v_tira;
      v_igual := ag_as_mesmo(o.cliente_chave, o.cliente_nome, v_chave, v_nome);
      v_troc := v_troc || jsonb_build_object('t', case when v_igual then 'servico' else 'cliente' end, 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'),
                  'prof', v_prof, 'cliente', v_nome,
                  'aqui', case when v_igual then (select string_agg(i.nome, ' + ' order by i.tipo desc, i.nome) from ag_agendamento_servicos i where i.agendamento_id = o.id)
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

-- ---------------------------------------------------------------- prévias
create or replace function ag_x_fut_previa(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare r jsonb;
begin
  begin
    -- 055: na importação, o que sai já saiu antes desta parte (aqui tudo é desfeito no fim)
    if jsonb_typeof(d->'vao_sair') = 'array' then
      perform ag_as_tirar(b, (select array_agg(ag_uuid(q.x)) from (select x from jsonb_array_elements_text(d->'vao_sair') x limit 2000) q));
    end if;
    r := ag_fut_processar(b, d - 'lote');
    raise exception using errcode = 'FU001', message = 'fut_previa';
  exception when sqlstate 'FU001' then null;     -- desfaz tudo o que a prévia gravou
  end;
  return (r - 'lote') || jsonb_build_object('previa', true,
    'wa_ligado', coalesce((select w.ligado from ag_wa_config w where w.barbearia_id = b), false));
end; $$;

create or replace function ag_x_as_previa(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare r jsonb;
begin
  if d->>'parte' = 'idade' then
    return case when ag_as_antigo(b, d) is null then jsonb_build_object('ok', true, 'previa', true)
                else jsonb_build_object('ok', false, 'motivo', 'arquivo_antigo', 'ultimo', ag_as_antigo(b, d)) end;
  end if;
  if d->>'parte' = 'sumidos' then return ag_as_sumidos(b, (d - 'lote') || jsonb_build_object('so_contar', true)); end if;
  begin
    -- 055: na importação, o que sai já saiu antes desta parte (aqui tudo é desfeito no fim)
    if jsonb_typeof(d->'vao_sair') = 'array' then
      perform ag_as_tirar(b, (select array_agg(ag_uuid(q.x)) from (select x from jsonb_array_elements_text(d->'vao_sair') x limit 2000) q));
    end if;
    r := ag_as_parte(b, d - 'lote');
    raise exception using errcode = 'FU001', message = 'as_previa';
  exception when sqlstate 'FU001' then null;
  end;
  return (r - 'lote') || jsonb_build_object('previa', true);
end; $$;

-- ---------------------------------------------------------------- desfazer
create or replace function ag_x_fut_desfazer(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare l ag_fut_lotes; v_ids uuid[]; n_ag int := 0; n_fica int := 0; n_bl int := 0; v_resta boolean := false;
  v_lim int := least(greatest(coalesce(ag_int(d->>'limite'), 150), 10), 500);
  v_dev jsonb;
  v_cl uuid; n_rc int := 0; n_ct int := 0; n_ctf int := 0; n_pr int := 0; n_vol int := 0;
begin
  select * into l from ag_fut_lotes where barbearia_id = b and id = ag_uuid(d->>'lote') for update;
  if l.id is null then return jsonb_build_object('ok', false, 'motivo', 'lote'); end if;
  perform set_config('ag.fut', 'on', true);
  select array_agg(t.id) into v_ids from (
    select a.id from ag_agendamentos a
     where a.barbearia_id = b and a.fut_lote = l.id
       and coalesce(a.credito_usado, 0) = 0 and coalesce(a.a_receber, 0) = 0
       and not exists(select 1 from ag_checkouts k where k.agendamento_id = a.id)
       and (   -- horário marcado que veio de lá e ninguém editou
               (a.status = 'confirmado' and a.remarcacoes = 0 and a.remarcacoes_site = 0
                and a.atualizado_em = a.criado_em
                and not exists(select 1 from ag_pagamentos p where p.agendamento_id = a.id)
                and not exists(select 1 from ag_vendas_produtos v where v.agendamento_id = a.id))
               -- 038: comanda finalizada que veio de lá e ninguém editou (pagamentos e produtos saem junto)
            or (a.status = 'concluido' and a.as_imp_em is not null and a.atualizado_em = a.as_imp_em))
     order by a.data, a.inicio, a.id limit v_lim + 1) t;
  v_resta := coalesce(cardinality(v_ids), 0) > v_lim;   -- ainda tem mais para tirar na próxima chamada
  if v_resta then v_ids := v_ids[1:v_lim]; end if;
  if v_ids is not null then
    -- o que estava esperando para sair para esses horários não sai mais
    update ag_wa_saida set status = 'cancelado', motivo = 'importação desfeita', atualizado_em = now()
     where barbearia_id = b and ref_id = any(v_ids) and status = 'pendente';
    update ag_app_fila set status = 'anulado'
     where barbearia_id = b and ref_id = any(v_ids) and status = 'pendente';
    delete from ag_agendamentos where id = any(v_ids);
    get diagnostics n_ag = row_count;
  end if;
  n_ag := n_ag + coalesce((l.resumo->>'tirados')::int, 0);   -- soma com o que saiu nas chamadas anteriores
  if v_resta then
    update ag_fut_lotes set resumo = coalesce(resumo, '{}'::jsonb) || jsonb_build_object('tirados', n_ag) where id = l.id;
    return jsonb_build_object('ok', true, 'resta', true, 'tirados', n_ag);
  end if;
  select count(*) into n_fica from ag_agendamentos a where a.fut_lote = l.id;
  delete from ag_bloqueios where barbearia_id = b and fut_lote = l.id;
  get diagnostics n_bl = row_count;

  -- 038: o clube que este lote lançou
  v_cl := ag_uuid(l.resumo->>'clube_lote');
  if v_cl is not null then
    -- mensalidade que já existia em aberto e recebeu baixa: volta a ficar em aberto
    update ag_cobrancas c set status = 'aberta', pago_em = null, forma_nome = null, receb_id = null
     where c.barbearia_id = b and c.imp_lote is distinct from v_cl and c.status = 'paga'
       and c.receb_id in (select r.id from ag_clube_receb r where r.barbearia_id = b and r.imp_lote = v_cl);
    -- cobrança que o lote criou e o recebimento dela: saem
    delete from ag_cobrancas c where c.barbearia_id = b and c.imp_lote = v_cl;
    delete from ag_clube_receb r where r.barbearia_id = b and r.imp_lote = v_cl;
    get diagnostics n_rc = row_count;
    -- contrato que o lote criou: sai se ninguém mexeu nele depois
    delete from ag_assinantes s where s.barbearia_id = b and s.imp_lote = v_cl
       and s.atualizado_em <= coalesce(s.imp_em, s.atualizado_em)
       and not exists(select 1 from ag_cobrancas c where c.barbearia_id = b and c.assinante_chave = s.telefone_chave)
       and not exists(select 1 from ag_clube_receb r where r.barbearia_id = b and r.assinante_chave = s.telefone_chave)
       and not exists(select 1 from ag_assinante_fones f where f.assinante_id = s.id);
    get diagnostics n_ct = row_count;
    select count(*) into n_ctf from ag_assinantes s where s.barbearia_id = b and s.imp_lote = v_cl;
    -- quem o lote encerrou volta a ficar ativo (se continua do jeito que o lote deixou)
    update ag_assinantes s
       set status = case when q.det->>0 = 'pausado' then 'pausado' else 'ativo' end,
           pausado_desde = case when q.det->>0 = 'pausado' then ag_fut_dia(q.det->>1) end,
           cancelado_em = null, atualizado_em = now()
      from (select ag_uuid(x.v) id, l.resumo->'clube_encerrados_det'->x.v det
              from jsonb_array_elements_text(coalesce(l.resumo->'clube_encerrados', '[]'::jsonb)) x(v)) q
     where s.id = q.id and s.barbearia_id = b and s.status = 'cancelado' and not s.excluido
       and s.cancelado_em = coalesce(ag_fut_dia(q.det->>2), ag_fut_dia(l.resumo->>'clube_encerrados_em'));
    get diagnostics n_vol = row_count;
    -- ficha de cliente criada pelo lote: sai se o cliente não tem horário e a ficha não mudou
    delete from ag_clientes x where x.barbearia_id = b and x.imp_lote = v_cl
       and not exists(select 1 from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = x.chave)
       and not exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = x.chave)
       and x.atualizado_em <= x.criado_em;
    update ag_clientes set imp_lote = null where barbearia_id = b and imp_lote = v_cl;
    update ag_imp_assin_lotes set desfeito_em = now() where id = v_cl and desfeito_em is null;
  end if;
  -- 038: produto que o lote criou e não foi vendido
  delete from ag_produtos p where p.barbearia_id = b and p.fut_lote = l.id
     and not exists(select 1 from ag_vendas_produtos v where v.produto_id = p.id);
  get diagnostics n_pr = row_count;

  v_dev := ag_as_devolver(b, l.id);     -- 055: o que o espelho tirou volta

  update ag_fut_lotes set desfeito_em = now(),
         resumo = coalesce(resumo, '{}'::jsonb) || jsonb_build_object('tirados', n_ag, 'ficaram', n_fica, 'bloqueios_tirados', n_bl,
                    'clube_tirados', n_rc, 'contratos_tirados', n_ct, 'contratos_ficaram', n_ctf, 'contratos_voltaram', n_vol,
                    'produtos_tirados', n_pr) || v_dev
   where id = l.id;
  return jsonb_build_object('ok', true, 'tirados', n_ag, 'ficaram', n_fica, 'bloqueios', n_bl, 'clube', n_rc,
                            'contratos', n_ct, 'contratos_ficaram', n_ctf, 'contratos_voltaram', n_vol, 'produtos', n_pr) || v_dev;
end; $$;

-- ---------------------------------------------------------------- permissões
revoke all on function ag_as_livre(ag_agendamentos, timestamptz), ag_as_mesmo(text, text, text, text), ag_as_sids(uuid), ag_as_trocar(uuid, uuid, uuid[], text),
  ag_as_devolver(uuid, uuid), ag_as_sumidos(uuid, jsonb), ag_as_comandas(uuid, jsonb), ag_fut_processar(uuid, jsonb),
  ag_x_fut_previa(uuid, jsonb), ag_x_as_previa(uuid, jsonb), ag_x_fut_desfazer(uuid, jsonb)
  from public, anon, authenticated;
