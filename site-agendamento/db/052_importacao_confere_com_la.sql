-- ============================================================================
-- 052: "TRAZER TUDO" DO AGENDA SERVIÇO CONFERE COM O QUE JÁ VEIO
--
-- Na comparação de dezembro com a leitura de lá, a importação da 038 deixava diferenças:
--   1. Mensalidade paga junto com a comanda virava uma linha "Diferença": o mesmo dinheiro contava
--      como serviço e como clube. Agora ela sai da comanda (o valor entra em Clube, pela cobrança).
--   2. Sinal pago pelo site de lá chega já sem a taxa e não fechava a conta: virava desconto (e o
--      profissional perdia comissão) ou "Não informada". Agora entra como "Sinal online".
--   3. Comanda que mudou lá depois de trazida ficava com o valor antigo. Agora é trocada, se
--      ninguém mexeu nela aqui.
--   4. Comanda finalizada à mão no painel entrava de novo se a hora era outra ou se foi lançada sem
--      telefone. Agora é reconhecida pelo profissional, pelo cliente e pela hora (até 1 hora).
--   5. Dia que veio do relatório do mês: a comanda que faltava no relatório agora entra.
--   6. Profissional que lá usa só o primeiro nome é reconhecido, se só um daqui tem esse nome.
--
-- Só troca funções da importação; nenhum dado muda na instalação. Nada é enviado a ninguém.
-- Pode rodar de novo sem estragar nada.
-- ============================================================================

-- ---------------------------------------------------------------- quanto a comanda de lá vale (serviços + produtos)
create or replace function ag_as_itens_soma(e jsonb) returns numeric
language sql immutable set search_path = public as $$
  select coalesce((select sum(greatest(ag_as_num(x->>'valor'), 0)) from jsonb_array_elements(
                     case when jsonb_typeof(e->'servicos') = 'array' then e->'servicos' else '[]'::jsonb end) x), 0)
       + coalesce((select sum(greatest(ag_as_num(x->>'valor'), 0)) from jsonb_array_elements(
                     case when jsonb_typeof(e->'produtos') = 'array' then e->'produtos' else '[]'::jsonb end) x), 0)
$$;

-- ---------------------------------------------------------------- profissional pelo nome de lá
-- Apelido ou nome igual, como antes. Sem nenhum igual: um nome só ("Carlos") vale para quem tem esse
-- primeiro nome ("Carlos Demoi"), se for um profissional ativo e o único.
create or replace function ag_imp_barbeiro(b uuid, p_nome text) returns uuid
language sql stable set search_path = public as $$
  select coalesce(
    (select br.id from ag_barbeiros br
      where br.barbearia_id = b and ag_imp_norm(p_nome) <> ''
        and (ag_imp_norm(br.apelido) = ag_imp_norm(p_nome) or ag_imp_norm(br.nome) = ag_imp_norm(p_nome))
      order by (ag_imp_norm(br.apelido) = ag_imp_norm(p_nome)) desc, br.ativo desc, br.ordem nulls last, br.nome
      limit 1),
    (select case when count(*) = 1 then (array_agg(br.id))[1] end from ag_barbeiros br
      where br.barbearia_id = b and br.ativo and length(ag_imp_norm(p_nome)) >= 3 and ag_imp_norm(p_nome) !~ ' '
        and split_part(ag_imp_norm(br.nome), ' ', 1) = ag_imp_norm(p_nome)))
$$;

-- ---------------------------------------------------------------- comandas finalizadas (base: 038)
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
            v_upd := a.id; v_upd_lote := a.fut_lote;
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
        if v_upd is null and a.status <> 'confirmado' then
          nc := ag_fut_mais(nc, 'desmarcado_no_painel');
          v_fora := v_fora || jsonb_build_object('t', 'desmarcado_no_painel', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
          continue;
        end if;
        if v_upd is null and not ag_as_intacto(a) then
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
    -- o mesmo horário está em aberto aqui e não é o que veio de lá: não entra outro ao lado (contaria em dobro).
    -- O dono finaliza o daqui, ou apaga e traz o arquivo de novo.
    if v_upd is null and exists(select 1 from ag_agendamentos x where x.barbearia_id = b and x.barbeiro_id = v_barb and x.data = v_dia
                 and x.inicio = v_ini and x.status = 'confirmado' and x.cliente_chave = v_chave
                 and x.id is distinct from v_tirar) then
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
      perform ag_as_tirar(b, array[v_upd]);
    end if;
    v_fim := ag_m2t(ag_t2m(v_ini) + v_dur);
    v_cri := least((v_dia + v_ini) at time zone 'America/Sao_Paulo', v_agora);
    v_conc := least((v_dia + v_fim) at time zone 'America/Sao_Paulo', v_agora);

    if v_tirar is not null then
      perform ag_as_tirar(b, array[v_tirar]);
      nc := ag_fut_mais(nc, 'substituidos');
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

-- ---------------------------------------------------------------- permissões
-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
revoke all on function ag_as_itens_soma(jsonb), ag_imp_barbeiro(uuid, text), ag_as_comandas(uuid, jsonb)
  from public, anon, authenticated;
