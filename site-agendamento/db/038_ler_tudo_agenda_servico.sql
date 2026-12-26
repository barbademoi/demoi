-- ============================================================================
-- 038: LER TUDO DO AGENDA SERVIÇO
--
-- A extensão (1.11.0) passou a gerar um arquivo só, "agenda-servico-completo-….json", com:
--   - os horários marcados para frente e os bloqueios (como na 036);
--   - as comandas já finalizadas, com serviços, produtos, valores e formas de pagamento;
--   - o clube: contratos e mensalidades (quem pagou, em que dia e como);
--   - o cadastro de produtos.
-- O dono escolhe o arquivo em Cadastros › Trazer do Agenda Serviço, confere a prévia de cada parte
-- e toca em "Trazer tudo". O arquivo vai do computador dele direto para o painel.
--
-- O que esta migração faz:
--   1. ag_as_comandas: grava as comandas finalizadas na agenda como finalizadas (entram no Caixa, no
--      Relatório e nas comissões), ligadas à ficha do cliente pelo telefone. Dia que já veio pelo
--      relatório do mês (Histórico) não entra de novo. Horário que estava em aberto no painel com o
--      mesmo número de lá (veio numa importação anterior e ninguém mexeu) dá lugar à comanda.
--   2. ag_as_sumidos: horário que veio de lá, continua em aberto no painel sem ninguém ter mexido e
--      não existe mais lá (ou mudou de dia, hora ou profissional) sai da agenda. O que mudou entra de
--      novo, no lugar certo, pela importação dos horários (036).
--   3. ag_as_clube: contrato novo de lá vira contrato no painel; mensalidade paga lá e em aberto no
--      painel recebe baixa (com o dia e a forma). Nada que já está pago no painel muda. Quem saiu de
--      lá aparece numa lista; só é encerrado se o dono marcar a caixa (e só quem veio da lista de lá).
--   4. ag_as_produtos: produto que não existe no painel é criado; os que já existem só mudam se o
--      dono marcar a caixa.
--   5. Prévia (roda e desfaz), lote e "Desfazer": tudo entra no mesmo lote da 036 (ag_fut_lotes).
--      Desfazer tira as comandas em que ninguém mexeu, os recebimentos do clube, os contratos e os
--      produtos que o lote criou.
-- Nada disso manda mensagem para cliente nem aviso para a equipe.
-- Só mexe nas tabelas e funções ag_*. Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- colunas
alter table ag_agendamentos add column if not exists as_imp_em timestamptz;   -- comanda finalizada que veio de lá: quando entrou
alter table ag_produtos     add column if not exists fut_lote uuid;           -- produto criado por um lote
alter table ag_clube_receb  add column if not exists as_id text;              -- número da cobrança no Agenda Serviço
create index if not exists ag_clube_receb_as_id on ag_clube_receb(barbearia_id, as_id) where as_id is not null;

-- ---------------------------------------------------------------- pequenos
-- número que veio do arquivo (em reais), sem deixar texto estranho virar erro
create or replace function ag_as_num(p text) returns numeric
language plpgsql immutable set search_path = public as $$
begin
  if p is null or p !~ '^-?\d{1,9}(\.\d{1,20})?$' then return 0; end if;
  return round(p::numeric, 2);
exception when others then return 0;
end; $$;

-- data e hora de um texto, sem dar erro
create or replace function ag_as_ts(p text) returns timestamptz
language plpgsql stable set search_path = public as $$
begin
  return nullif(btrim(coalesce(p, '')), '')::timestamptz;
exception when others then return null;
end; $$;

-- o arquivo é mais antigo que outro já trazido para os mesmos dias? devolve quando o mais novo foi gerado.
-- (um arquivo antigo tiraria da agenda o que foi marcado depois dele e traria de volta o que foi desmarcado)
create or replace function ag_as_antigo(b uuid, d jsonb) returns text
language plpgsql stable set search_path = public as $$
declare v_g timestamptz := ag_as_ts(d->>'gerado_em'); v_de date := ag_fut_dia(d->>'de'); v_ate date := ag_fut_dia(d->>'ate'); v_u timestamptz;
begin
  if v_g is null or v_de is null or v_ate is null then return null; end if;
  select max(ag_as_ts(l.resumo->>'gerado_em')) into v_u from ag_fut_lotes l
   where l.barbearia_id = b and l.desfeito_em is null and l.de <= v_ate and l.ate >= v_de;
  if v_u is not null and v_u > v_g + interval '1 minute' then
    return to_char(v_u at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI');
  end if;
  return null;
end; $$;

-- quem já saiu do clube lá (e não tem contrato ativo aqui): o que ele pagou ainda é dinheiro do clube do mês.
-- Entra só o recebimento, sem contrato e sem cobrança. Devolve quantos e quanto (em centavos).
create or replace function ag_as_receb_saiu(b uuid, p_cl uuid, p_chave text, p jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare k jsonb; v_hoje date := ag_hoje(); v_venc date; v_val numeric; v_asid text; n int := 0; v_cent bigint := 0;
begin
  for k in select value from jsonb_array_elements(case when jsonb_typeof(p->'cobrancas') = 'array' then p->'cobrancas' else '[]'::jsonb end) loop
    v_venc := ag_fut_dia(k->>'vencimento');
    if v_venc is null or v_venc < v_hoje - 400 or v_venc > v_hoje + 62 then continue; end if;
    if not coalesce((k->>'pago')::boolean, false) then continue; end if;
    v_val := ag_as_num(k->>'valor');
    v_asid := nullif(left(btrim(coalesce(k->>'id', '')), 40), '');
    if v_val <= 0 or v_asid is null then continue; end if;
    if exists(select 1 from ag_clube_receb x where x.barbearia_id = b and x.as_id = v_asid) then continue; end if;
    -- o mês já está pago aqui para essa pessoa (baixa do dono ou lista importada): é o mesmo dinheiro
    if p_chave is not null and exists(select 1 from ag_cobrancas x where x.barbearia_id = b and x.assinante_chave = p_chave
          and x.tipo = 'mensalidade' and x.competencia = ag_mes(v_venc) and x.status = 'paga') then continue; end if;
    insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao, imp_lote, as_id)
    values (b, least(coalesce(ag_fut_dia(k->>'pago_em'), v_venc), v_hoje), v_val, p_chave,
            case when coalesce((k->>'pix')::boolean, false) then 'Pix'
                 when coalesce((k->>'online')::boolean, false) then 'Cartão' else 'Na barbearia' end,
            'Mensalidade ' || to_char(ag_mes(v_venc), 'MM/YYYY') || ' (saiu do clube)', p_cl, v_asid);
    n := n + 1; v_cent := v_cent + round(v_val * 100)::bigint;
  end loop;
  return jsonb_build_object('n', n, 'cent', v_cent);
end; $$;

-- o lote: o que veio em d.lote (tem de existir e não estar desfeito) ou um novo
create or replace function ag_as_lote(b uuid, d jsonb) returns uuid
language plpgsql set search_path = public as $$
declare v uuid := ag_uuid(d->>'lote');
begin
  if v is null then
    insert into ag_fut_lotes(barbearia_id, arquivo, de, ate, resumo)
    values (b, left(nullif(btrim(coalesce(d->>'arquivo', '')), ''), 120), ag_fut_dia(d->>'de'), ag_fut_dia(d->>'ate'),
            case when ag_as_ts(d->>'gerado_em') is not null then jsonb_build_object('gerado_em', d->>'gerado_em') else '{}'::jsonb end)
    returning id into v;
    return v;
  end if;
  if not exists(select 1 from ag_fut_lotes where id = v and barbearia_id = b and desfeito_em is null) then return null; end if;
  return v;
end; $$;

-- profissional do arquivo -> profissional do painel: a escolha do dono vale; sem escolha, o mesmo nome
-- ou apelido. p_inativo: aceita quem já saiu da equipe (comanda antiga).
create or replace function ag_as_prof(b uuid, p_mapa jsonb, p_nome text, p_inativo boolean) returns jsonb
language plpgsql stable set search_path = public as $$
declare x text := p_mapa->>p_nome; v uuid;
begin
  if x is not distinct from 'pular' then return jsonb_build_object('id', null, 'n', 0, 'pular', true); end if;
  select br.id into v from ag_barbeiros br where br.barbearia_id = b and br.id = ag_uuid(x);
  if v is null then
    v := ag_imp_barbeiro(b, p_nome);
    if v is not null and not p_inativo and not exists(select 1 from ag_barbeiros br where br.id = v and br.ativo) then v := null; end if;
  end if;
  return jsonb_build_object('id', v, 'n', 0, 'pular', false);
end; $$;

-- horário em aberto em que ninguém mexeu desde que entrou (o mesmo critério do "Desfazer" da 036)
create or replace function ag_as_intacto(a ag_agendamentos) returns boolean
language sql stable set search_path = public as $$
  select a.status = 'confirmado' and a.remarcacoes = 0 and a.remarcacoes_site = 0
     and a.atualizado_em = a.criado_em
     and coalesce(a.credito_usado, 0) = 0 and coalesce(a.a_receber, 0) = 0
     and not exists(select 1 from ag_pagamentos p where p.agendamento_id = a.id)
     and not exists(select 1 from ag_vendas_produtos v where v.agendamento_id = a.id)
     and not exists(select 1 from ag_checkouts k where k.agendamento_id = a.id) $$;

-- tira horários da agenda sem avisar ninguém (o que estava para sair para eles não sai mais)
create or replace function ag_as_tirar(b uuid, p_ids uuid[]) returns int
language plpgsql set search_path = public as $$
declare n int := 0;
begin
  if p_ids is null or cardinality(p_ids) = 0 then return 0; end if;
  perform set_config('ag.fut', 'on', true);
  update ag_wa_saida set status = 'cancelado', motivo = 'saiu do Agenda Serviço', atualizado_em = now()
   where barbearia_id = b and ref_id = any(p_ids) and status = 'pendente';
  update ag_app_fila set status = 'anulado'
   where barbearia_id = b and ref_id = any(p_ids) and status = 'pendente';
  delete from ag_agendamentos where barbearia_id = b and id = any(p_ids);
  get diagnostics n = row_count;
  return n;
end; $$;

-- divide o valor pago pelas linhas da comanda: cada linha {valor, desc} ganha "fin" e a soma dos
-- "fin" dá p_alvo. Se os descontos das linhas explicam a diferença, vale o desconto de cada uma;
-- senão, na proporção do valor (o centavo que sobrar fica na linha maior).
create or replace function ag_as_rateio(p jsonb, p_alvo numeric) returns jsonb
language plpgsql immutable set search_path = public as $$
declare v_soma numeric; v_sd numeric; r jsonb := '[]'::jsonb; e jsonb; v_fin numeric; v_tot numeric := 0;
  v_max numeric := -1; v_imax int := -1; i int := -1; v_pelo_desc boolean;
begin
  select coalesce(sum((x->>'valor')::numeric), 0), coalesce(sum(coalesce((x->>'desc')::numeric, 0)), 0)
    into v_soma, v_sd from jsonb_array_elements(p) x;
  if v_soma <= 0 or abs(v_soma - p_alvo) <= 0.01 then
    select coalesce(jsonb_agg(x || jsonb_build_object('fin', (x->>'valor')::numeric) order by o), '[]'::jsonb)
      into r from jsonb_array_elements(p) with ordinality t(x, o);
    return r;
  end if;
  v_pelo_desc := v_sd > 0 and abs(v_soma - v_sd - p_alvo) <= 0.01;
  for e in select x from jsonb_array_elements(p) with ordinality t(x, o) order by o loop
    i := i + 1;
    v_fin := case when v_pelo_desc then greatest((e->>'valor')::numeric - coalesce((e->>'desc')::numeric, 0), 0)
                  else round((e->>'valor')::numeric * p_alvo / v_soma, 2) end;
    v_tot := v_tot + v_fin;
    if (e->>'valor')::numeric > v_max then v_max := (e->>'valor')::numeric; v_imax := i; end if;
    r := r || jsonb_build_array(e || jsonb_build_object('fin', v_fin));
  end loop;
  if v_imax >= 0 and v_tot <> p_alvo then
    r := jsonb_set(r, array[v_imax::text, 'fin'], to_jsonb(greatest((r->v_imax->>'fin')::numeric + (p_alvo - v_tot), 0)));
  end if;
  return r;
end; $$;

-- ---------------------------------------------------------------- 1. comandas finalizadas
-- d: {lote, arquivo, de, ate, mapa_prof, mapa_serv, comandas: [{id, dia, hora, ate, profissional, cliente,
--     telefone, lida, servicos: [{nome, valor, desconto}], produtos: [{nome, qtd, valor, desconto}],
--     pagamentos: [{forma, valor}], sinal, obs}]} — até 300 comandas por chamada.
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
begin
  if jsonb_typeof(coalesce(d->'comandas', '[]'::jsonb)) <> 'array' then
    return jsonb_build_object('ok', false, 'motivo', 'arquivo'); end if;
  if jsonb_array_length(coalesce(d->'comandas', '[]'::jsonb)) > 300 then
    return jsonb_build_object('ok', false, 'motivo', 'pedaco_grande'); end if;
  v_lote := ag_as_lote(b, d);
  if v_lote is null then return jsonb_build_object('ok', false, 'motivo', 'lote'); end if;
  select * into c from ag_config where barbearia_id = b;
  perform set_config('ag.fut', 'on', true);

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
    if (v_hist->>(v_dia::text))::boolean then nc := ag_fut_mais(nc, 'ja_no_historico'); continue; end if;

    -- o mesmo número de lá já está no painel?
    v_tirar := null;
    if v_asid is not null then
      if v_asid = any(v_vistos) then nc := ag_fut_mais(nc, 'repetidas'); continue; end if;
      v_vistos := v_vistos || v_asid;
      select * into a from ag_agendamentos x where x.barbearia_id = b and x.as_id = v_asid
       order by (x.status = 'concluido') desc, (x.status = 'confirmado') desc, x.criado_em limit 1;
      if found then
        if a.status = 'concluido' then nc := ag_fut_mais(nc, 'ja_importados'); continue; end if;
        if a.status <> 'confirmado' then
          nc := ag_fut_mais(nc, 'desmarcado_no_painel');
          v_fora := v_fora || jsonb_build_object('t', 'desmarcado_no_painel', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
          continue;
        end if;
        if not ag_as_intacto(a) then
          nc := ag_fut_mais(nc, 'aberto_mexido');
          v_fora := v_fora || jsonb_build_object('t', 'aberto_mexido', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
          continue;
        end if;
        v_tirar := a.id;      -- veio de lá em aberto e ninguém mexeu: dá lugar à comanda finalizada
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
    if exists(select 1 from ag_agendamentos x where x.barbearia_id = b and x.barbeiro_id = v_barb and x.data = v_dia
                 and x.inicio = v_ini and x.status = 'concluido' and x.cliente_chave = v_chave) then
      nc := ag_fut_mais(nc, 'ja_existe'); continue;
    end if;
    -- o mesmo horário está em aberto aqui e não é o que veio de lá: não entra outro ao lado (contaria em dobro).
    -- O dono finaliza o daqui, ou apaga e traz o arquivo de novo.
    if exists(select 1 from ag_agendamentos x where x.barbearia_id = b and x.barbeiro_id = v_barb and x.data = v_dia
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
    if v_pg > 0 then
      if abs(v_pg - (v_s + v_p)) <= 0.01 then null;
      elsif v_p > 0 and abs(v_pg - (v_s + v_pu)) <= 0.01 then v_unit := true;
      elsif v_sinal > 0 and abs(v_pg + v_sinal - (v_s + v_p)) <= 0.01 then
        v_pags := v_pags || jsonb_build_object('forma', 'Sinal online', 'valor', v_sinal); v_pg := v_pg + v_sinal;
      elsif v_sinal > 0 and v_p > 0 and abs(v_pg + v_sinal - (v_s + v_pu)) <= 0.01 then
        v_unit := true;
        v_pags := v_pags || jsonb_build_object('forma', 'Sinal online', 'valor', v_sinal); v_pg := v_pg + v_sinal;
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
        nc := ag_fut_mais(nc, 'sem_pagamento');
      end if;
    end if;
    if v_ajust then nc := ag_fut_mais(nc, 'ajustadas'); end if;
    v_lin := ag_as_rateio(v_itens || v_prods, v_total);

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
            v_agora, v_agora, greatest(v_lista - v_total, 0), v_total, v_lote, v_asid,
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
    nc := ag_fut_mais(nc, 'entram');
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
                            'por_dia', v_dias, 'fora', v_fora);
end; $$;

-- ---------------------------------------------------------------- 2. o que sumiu de lá
-- d: {lote, mapa_prof, dias: [dias lidos], profissionais: [nomes lidos], so_contar,
--     presentes: {número de lá: [dia, hora, profissional]}}
-- Só olha horário que veio de lá (as_id e lote), em aberto, nos dias e profissionais que o arquivo leu.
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
     where x.barbearia_id = b and x.fut_lote is not null and x.as_id is not null and x.status = 'confirmado'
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
    if not ag_as_intacto(a) then
      n_mex := n_mex + 1;
      if jsonb_array_length(v_lista) < 80 then
        v_lista := v_lista || jsonb_build_object('t', 'mexido', 'dia', a.data, 'hora', to_char(a.inicio, 'HH24:MI'), 'cliente', a.cliente_nome);
      end if;
      continue;
    end if;
    if v_outro then n_mud := n_mud + 1; else n_sum := n_sum + 1; end if;
    if cardinality(v_ids) < v_lim then v_ids := v_ids || a.id; end if;
  end loop;

  if v_so then
    return jsonb_build_object('ok', true, 'previa', true, 'sumiram', n_sum, 'mudaram', n_mud, 'mexidos', n_mex, 'lista', v_lista);
  end if;
  n := ag_as_tirar(b, v_ids);
  update ag_fut_lotes
     set resumo = coalesce(resumo, '{}'::jsonb)
                  || jsonb_build_object('sumidos', coalesce((resumo->>'sumidos')::int, 0) + n)
   where id = v_lote;
  return jsonb_build_object('ok', true, 'tirados', n, 'resta', n_sum + n_mud > n, 'sumiram', n_sum, 'mudaram', n_mud,
                            'mexidos', n_mex, 'lista', v_lista);
end; $$;

-- ---------------------------------------------------------------- 3. clube
-- d: {lote, encerrar, pessoas: [{telefone, nome, plano, ativo, desde, cartao,
--     cobrancas: [{id, vencimento, dia, valor, pago, pago_em, pix, online, recusada}]}]} — até 150 pessoas.
-- Uma pessoa = um telefone (o painel junta os contratos do mesmo número).
create or replace function ag_as_clube(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_lote uuid; v_cl uuid; v_enc boolean := coalesce((d->>'encerrar')::boolean, false);
  p jsonb; k jsonb; s ag_assinantes; r ag_cobrancas;
  v_tel text; v_ch text; v_tit text; v_nome text; v_pl uuid; v_pn text; v_preco numeric; v_val numeric; v_dia int;
  v_desde date; v_real date; v_venc date; v_comp date; v_pg date; v_fn text; v_rid uuid; v_asid text; v_k int; v_passo int;
  v_ativo boolean; v_novo boolean; v_obs text; v_hoje date := ag_hoje();
  nk jsonb := '{}'::jsonb; v_fora jsonb := '[]'::jsonb; v_cent bigint := 0; v_encs jsonb := '[]'::jsonb; v_vistos text[] := '{}';
  v_det jsonb := '{}'::jsonb; j2 jsonb; v_online boolean;
begin
  -- depois que a lista passou a ser cobrada por este sistema, ninguém é encerrado por ter saído de lá
  v_online := coalesce((select g.importados_online from ag_pag_config g where g.barbearia_id = b), false);
  if jsonb_typeof(d->'pessoas') is distinct from 'array' then return jsonb_build_object('ok', false, 'motivo', 'arquivo'); end if;
  if jsonb_array_length(d->'pessoas') > 150 then return jsonb_build_object('ok', false, 'motivo', 'pedaco_grande'); end if;
  v_lote := ag_as_lote(b, d);
  if v_lote is null then return jsonb_build_object('ok', false, 'motivo', 'lote'); end if;
  -- o que este lote criar no clube fica marcado como "veio da lista de lá" (033): o site não cobra
  -- esses contratos enquanto o dono não ligar, e o "Desfazer" sabe o que tirar
  select ag_uuid(l.resumo->>'clube_lote') into v_cl from ag_fut_lotes l where l.id = v_lote;
  if v_cl is null then
    insert into ag_imp_assin_lotes(barbearia_id, arquivo, posicao, fim_em)
    values (b, 'Leitura completa do Agenda Serviço', v_hoje, now()) returning id into v_cl;
    update ag_fut_lotes set resumo = coalesce(resumo, '{}'::jsonb) || jsonb_build_object('clube_lote', v_cl) where id = v_lote;
  end if;

  for p in select value from jsonb_array_elements(d->'pessoas') loop
    nk := ag_fut_mais(nk, 'total');
    v_tel := left(btrim(coalesce(p->>'telefone', '')), 30);
    v_nome := nullif(left(btrim(regexp_replace(coalesce(p->>'nome', ''), '\s+', ' ', 'g')), 120), '');
    v_ch := ag_chave(v_tel);
    v_ativo := coalesce((p->>'ativo')::boolean, false);
    if length(v_ch) < 10 then
      nk := ag_fut_mais(nk, 'sem_telefone');
      if v_ativo then v_fora := v_fora || jsonb_build_object('t', 'sem_telefone', 'nome', v_nome, 'plano', left(p->>'plano', 60)); end if;
      continue;
    end if;
    if v_ch = any(v_vistos) then nk := ag_fut_mais(nk, 'repetidos'); continue; end if;
    v_vistos := v_vistos || v_ch;
    v_tit := ag_titular(b, v_ch);
    s := null;
    select * into s from ag_assinantes x where x.barbearia_id = b and x.telefone_chave = v_tit;
    v_novo := false;
    j2 := null;
    if not v_ativo and (s.id is null or s.excluido or s.status = 'cancelado' or v_tit <> v_ch) then
      -- não está mais ativo lá e aqui não tem contrato ativo próprio (um telefone a mais no plano de outra
      -- pessoa não mexe no plano dela): só o que ele pagou entra, como recebimento do clube
      nk := ag_fut_mais(nk, 'inativos');
      j2 := ag_as_receb_saiu(b, v_cl, case when s.id is not null then s.telefone_chave end, p);
      if (j2->>'n')::int > 0 then
        nk := nk || jsonb_build_object('baixas', coalesce((nk->>'baixas')::int, 0) + (j2->>'n')::int,
                                       'baixas_sairam', coalesce((nk->>'baixas_sairam')::int, 0) + (j2->>'n')::int);
        v_cent := v_cent + (j2->>'cent')::bigint;
      end if;
      continue;
    end if;

    if s.id is null then
      -- não está no painel
      v_pl := null; v_pn := null; v_preco := null;
      select x.id, x.nome, x.preco into v_pl, v_pn, v_preco from ag_planos x
       where x.barbearia_id = b
         and lower(regexp_replace(x.nome, '\s+', '', 'g')) = lower(regexp_replace(coalesce(p->>'plano', ''), '\s+', '', 'g'))
       order by x.ativo desc, x.ordem, x.nome limit 1;
      if v_pl is null then
        select x.id, x.nome, x.preco into v_pl, v_pn, v_preco from ag_planos x where x.id = ag_plano_match(b, p->>'plano');
      end if;
      if v_pl is null then
        nk := ag_fut_mais(nk, 'sem_plano');
        v_fora := v_fora || jsonb_build_object('t', 'sem_plano', 'nome', v_nome, 'plano', left(p->>'plano', 60));
        continue;
      end if;
      -- valor e dia: os da cobrança mais recente; o contrato começa na primeira cobrança que veio
      -- (antes disso o painel não sabe o que foi pago, então não cobra)
      select ag_as_num(x->>'valor'), nullif(ag_int(x->>'dia'), 0), ag_fut_dia(x->>'vencimento')
        into v_val, v_dia, v_venc
        from jsonb_array_elements(case when jsonb_typeof(p->'cobrancas') = 'array' then p->'cobrancas' else '[]'::jsonb end) x
       where ag_fut_dia(x->>'vencimento') is not null and ag_as_num(x->>'valor') > 0
       order by ag_fut_dia(x->>'vencimento') desc limit 1;
      if not found or v_val is null or v_val <= 0 then v_val := v_preco; end if;
      if v_dia is null or v_dia not between 1 and 31 then v_dia := extract(day from coalesce(v_venc, v_hoje))::int; end if;
      select min(ag_fut_dia(x->>'vencimento')) into v_desde
        from jsonb_array_elements(case when jsonb_typeof(p->'cobrancas') = 'array' then p->'cobrancas' else '[]'::jsonb end) x
       where ag_fut_dia(x->>'vencimento') is not null;
      if v_desde is null or v_desde > v_hoje then v_desde := v_hoje; end if;
      v_desde := greatest(v_desde, v_hoje - 400);
      v_real := ag_fut_dia(p->>'desde');
      v_obs := 'Veio do Agenda Serviço.' || coalesce(' Cliente do clube desde ' || to_char(v_real, 'DD/MM/YYYY') || '.', '');
      if v_preco > 0 and v_val > 0 and (v_val >= v_preco * 1.5 or v_val <= v_preco * 0.5) then
        v_obs := v_obs || ' Conferir valor (plano: R$ ' || replace(to_char(v_preco, 'FM999990.00'), '.', ',') || ').';
      end if;
      if coalesce(v_val, 0) <= 0 then
        nk := ag_fut_mais(nk, 'sem_valor');
        v_fora := v_fora || jsonb_build_object('t', 'sem_valor', 'nome', v_nome, 'plano', left(p->>'plano', 60));
        continue;
      end if;
      insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, plano, plano_id, valor, dia_vencimento, desde,
                                status, obs, excluido, recorrencia, cobranca, forma_pagamento, qtd_cobrancas, importado, imp_lote,
                                atualizado_em, imp_em)
      values (b, v_nome, v_tel, v_ch, v_pn, v_pl, v_val, v_dia, v_desde, 'ativo', left(v_obs, 200), false, 'mensal', 'manual',
              case when coalesce((p->>'cartao')::boolean, false) then 'cartao' end, null, true, v_cl, now(), now())
      returning * into s;
      if not exists(select 1 from ag_clientes x where x.barbearia_id = b and x.chave = v_ch) then
        insert into ag_clientes(barbearia_id, nome, telefone, chave, imp_lote) values (b, v_nome, v_tel, v_ch, v_cl);
      end if;
      nk := ag_fut_mais(nk, 'novos');
      v_novo := true;
    elsif s.excluido or s.status = 'cancelado' then
      -- encerrado no painel: nada muda sozinho; se continua ativo lá, o dono fica sabendo
      nk := ag_fut_mais(nk, 'voltaram');
      v_fora := v_fora || jsonb_build_object('t', 'voltou', 'nome', coalesce(s.nome, v_nome), 'plano', left(p->>'plano', 60));
      continue;
    else
      nk := ag_fut_mais(nk, 'ja_no_painel');
    end if;

    -- mensalidades pagas lá
    v_passo := case s.recorrencia when 'trimestral' then 3 when 'semestral' then 6 when 'anual' then 12 else 1 end;
    for k in select value from jsonb_array_elements(case when jsonb_typeof(p->'cobrancas') = 'array' then p->'cobrancas' else '[]'::jsonb end) loop
      v_venc := ag_fut_dia(k->>'vencimento');
      if v_venc is null or v_venc < v_hoje - 400 or v_venc > v_hoje + 62 then nk := ag_fut_mais(nk, 'cob_invalidas'); continue; end if;
      if not coalesce((k->>'pago')::boolean, false) then
        nk := ag_fut_mais(nk, case when coalesce((k->>'recusada')::boolean, false) then 'recusadas' else 'abertas_la' end);
        continue;
      end if;
      v_val := ag_as_num(k->>'valor');
      if v_val <= 0 then nk := ag_fut_mais(nk, 'valor_zero'); continue; end if;
      v_asid := nullif(left(btrim(coalesce(k->>'id', '')), 40), '');
      -- esta cobrança de lá já entrou (importar o mesmo arquivo de novo não duplica)
      if v_asid is not null and exists(select 1 from ag_clube_receb x where x.barbearia_id = b and x.as_id = v_asid) then
        nk := ag_fut_mais(nk, 'ja_pagas'); continue;
      end if;
      v_comp := ag_mes(v_venc);
      if v_comp < ag_mes(coalesce(s.desde, v_hoje)) then nk := ag_fut_mais(nk, 'antes_do_contrato'); continue; end if;
      v_pg := least(coalesce(ag_fut_dia(k->>'pago_em'), v_venc), v_hoje);
      v_fn := case when coalesce((k->>'pix')::boolean, false) then 'Pix'
                   when coalesce((k->>'online')::boolean, false) then 'Cartão' else 'Na barbearia' end;
      r := null;
      select * into r from ag_cobrancas x
       where x.barbearia_id = b and x.assinante_chave = s.telefone_chave and x.tipo = 'mensalidade' and x.competencia = v_comp
       for update;
      if r.id is not null and r.status = 'cancelada' then
        nk := ag_fut_mais(nk, 'canceladas_no_painel');
        v_fora := v_fora || jsonb_build_object('t', 'cancelada_no_painel', 'nome', coalesce(s.nome, v_nome), 'mes', to_char(v_comp, 'MM/YYYY'));
        continue;
      end if;
      if r.id is not null and r.status = 'paga' then
        -- o mês já está pago no painel. Se quem pagou foi outra cobrança de lá (neste arquivo ou num anterior),
        -- esta é uma segunda cobrança no mês: entra como cobrança avulsa. Senão, é a mesma: não mexe.
        if exists(select 1 from ag_clube_receb x where x.id = r.receb_id and x.as_id is not null) and v_asid is not null then
          insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao, imp_lote, as_id)
          values (b, v_pg, v_val, s.telefone_chave, v_fn, 'Mensalidade ' || to_char(v_comp, 'MM/YYYY') || ' (outra cobrança no mês)', v_cl, v_asid)
          returning id into v_rid;
          insert into ag_cobrancas(barbearia_id, assinante_chave, tipo, competencia, vencimento, valor, descricao, status,
                                   pago_em, forma_nome, receb_id, editada, imp_lote)
          values (b, s.telefone_chave, 'avulsa', null, v_venc, v_val, 'Outra cobrança de ' || to_char(v_comp, 'MM/YYYY') || ' (Agenda Serviço)',
                  'paga', v_pg, v_fn, v_rid, true, v_cl);
          nk := ag_fut_mais(nk, 'baixas'); nk := ag_fut_mais(nk, 'segundas');
          v_cent := v_cent + round(v_val * 100)::bigint;
        else
          nk := ag_fut_mais(nk, 'ja_pagas');
        end if;
        continue;
      end if;
      insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao, imp_lote, as_id)
      values (b, v_pg, v_val, s.telefone_chave, v_fn, 'Mensalidade ' || to_char(v_comp, 'MM/YYYY'), v_cl, v_asid)
      returning id into v_rid;
      if r.id is not null then
        -- estava em aberto no painel: baixa
        update ag_cobrancas x set status = 'paga', pago_em = v_pg, forma_nome = v_fn, receb_id = v_rid,
               valor = v_val, editada = x.editada or x.valor <> v_val
         where x.id = r.id;
      else
        v_k := (ag_midx(v_comp) - ag_midx(s.desde)) / v_passo;
        insert into ag_cobrancas(barbearia_id, assinante_chave, tipo, competencia, vencimento, valor, status,
                                 pago_em, forma_nome, receb_id, editada, imp_lote)
        values (b, s.telefone_chave, 'mensalidade', v_comp, v_venc, v_val, 'paga', v_pg, v_fn, v_rid,
                not (v_k >= 0 and (ag_midx(v_comp) - ag_midx(s.desde)) % v_passo = 0
                     and v_val = coalesce(s.valor, (select x.preco from ag_planos x where x.id = s.plano_id), 0)
                     and v_venc = ag_cob_venc(s.desde, coalesce(s.dia_vencimento, extract(day from s.desde)::int), v_passo, v_k, s.importado)),
                v_cl);
      end if;
      nk := ag_fut_mais(nk, 'baixas');
      v_cent := v_cent + round(v_val * 100)::bigint;
    end loop;

    -- saiu de lá e continua ativo no painel: o dono fica sabendo; só encerra se ele pediu, e só
    -- contrato que veio da lista de lá
    if not v_novo and not v_ativo then
      nk := ag_fut_mais(nk, 'sairam');
      v_fora := v_fora || jsonb_build_object('t', 'saiu', 'nome', coalesce(s.nome, v_nome), 'plano', s.plano,
                  'encerra', v_enc and s.imp_lote is not null and not v_online, 'pode', s.imp_lote is not null and not v_online);
      if v_enc and s.imp_lote is not null and not v_online then
        update ag_assinantes x set status = 'cancelado', cancelado_em = v_hoje, pausado_desde = null, atualizado_em = now()
         where x.id = s.id;
        v_encs := v_encs || to_jsonb(s.id);
        -- como estava antes (para o desfazer devolver igual): situação, pausado desde, dia em que foi encerrado
        v_det := v_det || jsonb_build_object(s.id::text, jsonb_build_array(s.status, s.pausado_desde, v_hoje));
        nk := ag_fut_mais(nk, 'encerrados');
      end if;
    end if;
  end loop;

  nk := nk || jsonb_build_object('valor_centavos', v_cent);
  update ag_fut_lotes l
     set resumo = coalesce(l.resumo, '{}'::jsonb)
                  || jsonb_build_object('clube', ag_fut_soma(l.resumo->'clube', nk))
                  || case when jsonb_array_length(v_encs) > 0
                          then jsonb_build_object('clube_encerrados', coalesce(l.resumo->'clube_encerrados', '[]'::jsonb) || v_encs,
                                                  'clube_encerrados_det', coalesce(l.resumo->'clube_encerrados_det', '{}'::jsonb) || v_det,
                                                  'clube_encerrados_em', v_hoje)
                          else '{}'::jsonb end
   where l.id = v_lote;
  return jsonb_build_object('ok', true, 'lote', v_lote, 'clube', nk, 'fora', v_fora);
end; $$;

-- ---------------------------------------------------------------- 4. produtos
-- d: {lote, atualizar, produtos: [{nome, preco, custo, controla_estoque, estoque, comissao, ativo, ordem}]} — até 500.
create or replace function ag_as_produtos(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_lote uuid; v_atu boolean := coalesce((d->>'atualizar')::boolean, false);
  e jsonb; pr ag_produtos; v_nome text; v_preco numeric; v_custo numeric; v_est int; v_com numeric; v_ordem int;
  np jsonb := '{}'::jsonb; v_dif jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(d->'produtos') is distinct from 'array' then return jsonb_build_object('ok', false, 'motivo', 'arquivo'); end if;
  if jsonb_array_length(d->'produtos') > 500 then return jsonb_build_object('ok', false, 'motivo', 'pedaco_grande'); end if;
  v_lote := ag_as_lote(b, d);
  if v_lote is null then return jsonb_build_object('ok', false, 'motivo', 'lote'); end if;
  for e in select value from jsonb_array_elements(d->'produtos') loop
    np := ag_fut_mais(np, 'total');
    v_nome := left(btrim(regexp_replace(coalesce(e->>'nome', ''), '\s+', ' ', 'g')), 120);
    if v_nome = '' or ag_imp_k(v_nome) = '' then np := ag_fut_mais(np, 'invalidos'); continue; end if;
    v_preco := greatest(ag_as_num(e->>'preco'), 0);
    v_custo := nullif(greatest(ag_as_num(e->>'custo'), 0), 0);
    v_est := case when coalesce((e->>'controla_estoque')::boolean, false) then greatest(coalesce(ag_int(e->>'estoque'), 0), 0) end;
    v_com := ag_as_num(e->>'comissao');
    if v_com < 0 or v_com > 100 then v_com := 0; end if;
    v_ordem := coalesce(ag_int(e->>'ordem'), 0);
    pr := null;
    select p.* into pr from ag_produtos p
     where p.barbearia_id = b and (ag_imp_k(p.nome) = ag_imp_k(v_nome) or ag_imp_kw(p.nome) = ag_imp_kw(v_nome))
     order by (ag_imp_k(p.nome) = ag_imp_k(v_nome)) desc, p.ativo desc, p.ordem nulls last, p.nome limit 1;
    if pr.id is null then
      insert into ag_produtos(barbearia_id, nome, preco, custo, estoque, comissao_pct, ativo, ordem, fut_lote)
      values (b, v_nome, v_preco, v_custo, v_est, v_com, coalesce((e->>'ativo')::boolean, true), v_ordem, v_lote);
      np := ag_fut_mais(np, 'novos');
    elsif pr.preco is distinct from v_preco or (v_custo is not null and pr.custo is distinct from v_custo)
          or (v_est is not null and pr.estoque is distinct from v_est) then
      if v_atu then
        -- custo zerado lá é "não informado": o custo daqui fica
        update ag_produtos p set preco = v_preco, custo = coalesce(v_custo, p.custo), estoque = coalesce(v_est, p.estoque) where p.id = pr.id;
        np := ag_fut_mais(np, 'atualizados');
      else
        np := ag_fut_mais(np, 'diferentes');
        if jsonb_array_length(v_dif) < 60 then
          v_dif := v_dif || jsonb_build_object('nome', pr.nome, 'preco', pr.preco, 'preco_la', v_preco,
                                               'estoque', pr.estoque, 'estoque_la', v_est);
        end if;
      end if;
    else
      np := ag_fut_mais(np, 'iguais');
    end if;
  end loop;
  update ag_fut_lotes l
     set resumo = coalesce(l.resumo, '{}'::jsonb) || jsonb_build_object('prod', ag_fut_soma(l.resumo->'prod', np))
   where l.id = v_lote;
  return jsonb_build_object('ok', true, 'lote', v_lote, 'prod', np, 'diferentes', v_dif);
end; $$;

-- ---------------------------------------------------------------- 5. painel: prévia e importar
create or replace function ag_as_parte(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
begin
  case coalesce(d->>'parte', '')
    when 'comandas' then return ag_as_comandas(b, d);
    when 'clube'    then return ag_as_clube(b, d);
    when 'produtos' then return ag_as_produtos(b, d);
    when 'sumidos'  then return ag_as_sumidos(b, d);
    else return jsonb_build_object('ok', false, 'motivo', 'parte');
  end case;
end; $$;

-- a prévia roda a parte de verdade e desfaz tudo (o que sumiu de lá só é contado)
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
    r := ag_as_parte(b, d - 'lote');
    raise exception using errcode = 'FU001', message = 'as_previa';
  exception when sqlstate 'FU001' then null;
  end;
  return (r - 'lote') || jsonb_build_object('previa', true);
end; $$;

-- importar: "lote" abre o lote (o arquivo todo entra no mesmo); as outras partes precisam dele
create or replace function ag_x_as_importar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v uuid;
begin
  if d->>'parte' = 'lote' then
    if ag_as_antigo(b, d) is not null then
      return jsonb_build_object('ok', false, 'motivo', 'arquivo_antigo', 'ultimo', ag_as_antigo(b, d));
    end if;
    v := ag_as_lote(b, d - 'lote');
    return jsonb_build_object('ok', true, 'lote', v);
  end if;
  if ag_uuid(d->>'lote') is null then return jsonb_build_object('ok', false, 'motivo', 'lote'); end if;
  return ag_as_parte(b, d - 'so_contar');
end; $$;

-- levar um mês do Histórico para a agenda (032): recusa quando a extensão já trouxe comandas de dias desse mês
create or replace function ag_x_imp_agenda(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_mes date := ag_imp_mes_de(d->>'mes'); v_ini date; v_fim date; n int;
begin
  if v_mes is null then return jsonb_build_object('ok', false, 'motivo', 'mes'); end if;
  select min(m.inicio), max(m.fim) into v_ini, v_fim from ag_imp_meses m where m.barbearia_id = b and m.mes = v_mes;
  select count(distinct a.data) into n from ag_agendamentos a
   where a.barbearia_id = b and a.as_imp_em is not null and a.status = 'concluido' and a.imp_mes_id is null
     and a.data between coalesce(v_ini, v_mes) and coalesce(v_fim, (v_mes + interval '1 month' - interval '1 day')::date);
  if n > 0 then return jsonb_build_object('ok', false, 'motivo', 'as_comandas', 'dias', n); end if;
  return ag_imp_agenda(b, v_mes);
end; $$;

-- ---------------------------------------------------------------- 6. lotes e desfazer (036), com as partes novas
create or replace function ag_x_fut_lotes(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true,
    'lotes', coalesce((select jsonb_agg(z.j order by z.criado_em desc) from (
       select l.criado_em, jsonb_build_object('id', l.id, 'arquivo', l.arquivo, 'de', l.de, 'ate', l.ate,
                'criado_em', l.criado_em, 'desfeito_em', l.desfeito_em, 'resumo', l.resumo - 'clube_encerrados' - 'clube_encerrados_det' - 'clube_lote',
                'agendamentos', (select count(*) from ag_agendamentos a where a.fut_lote = l.id and a.as_imp_em is null),
                'na_agenda', (select count(*) from ag_agendamentos a where a.fut_lote = l.id and a.status = 'confirmado' and a.data >= ag_hoje()),
                'atendidos', (select count(*) from ag_agendamentos a where a.fut_lote = l.id and a.status = 'concluido' and a.as_imp_em is null),
                'desmarcados', (select count(*) from ag_agendamentos a where a.fut_lote = l.id and a.status in ('cancelado', 'nao_compareceu')),
                'primeiro', (select min(a.data) from ag_agendamentos a where a.fut_lote = l.id),
                'ultimo', (select max(a.data) from ag_agendamentos a where a.fut_lote = l.id),
                'bloqueios', (select count(*) from ag_bloqueios q where q.fut_lote = l.id),
                'comandas', (select count(*) from ag_agendamentos a where a.fut_lote = l.id and a.as_imp_em is not null),
                'comandas_valor', (select coalesce(sum(a.total), 0) from ag_agendamentos a where a.fut_lote = l.id and a.as_imp_em is not null),
                'clube_recebimentos', (select count(*) from ag_clube_receb r where r.imp_lote = ag_uuid(l.resumo->>'clube_lote')),
                'clube_valor', (select coalesce(sum(r.valor), 0) from ag_clube_receb r where r.imp_lote = ag_uuid(l.resumo->>'clube_lote')),
                'clube_contratos', (select count(*) from ag_assinantes s where s.imp_lote = ag_uuid(l.resumo->>'clube_lote')),
                'produtos', (select count(*) from ag_produtos p where p.fut_lote = l.id)) j
         from ag_fut_lotes l where l.barbearia_id = b
        order by l.criado_em desc limit 30) z), '[]'::jsonb),
    'futuros', (select count(*) from ag_agendamentos a where a.barbearia_id = b and a.status = 'confirmado' and a.data >= ag_hoje()),
    'futuros_as', (select count(*) from ag_agendamentos a where a.barbearia_id = b and a.status = 'confirmado' and a.data >= ag_hoje()
                      and a.fut_lote is not null))
$$;

create or replace function ag_x_fut_desfazer(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare l ag_fut_lotes; v_ids uuid[]; n_ag int := 0; n_fica int := 0; n_bl int := 0; v_resta boolean := false;
  v_lim int := least(greatest(coalesce(ag_int(d->>'limite'), 150), 10), 500);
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

  update ag_fut_lotes set desfeito_em = now(),
         resumo = coalesce(resumo, '{}'::jsonb) || jsonb_build_object('tirados', n_ag, 'ficaram', n_fica, 'bloqueios_tirados', n_bl,
                    'clube_tirados', n_rc, 'contratos_tirados', n_ct, 'contratos_ficaram', n_ctf, 'contratos_voltaram', n_vol,
                    'produtos_tirados', n_pr)
   where id = l.id;
  return jsonb_build_object('ok', true, 'tirados', n_ag, 'ficaram', n_fica, 'bloqueios', n_bl, 'clube', n_rc,
                            'contratos', n_ct, 'contratos_ficaram', n_ctf, 'contratos_voltaram', n_vol, 'produtos', n_pr);
end; $$;

-- ---------------------------------------------------------------- 7. as ações do painel (só o dono)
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
  -- 030: foto do serviço (como editar um serviço: Configurações)
  if p_acao in ('servico_foto_salvar', 'servico_foto_apagar') then return coalesce(ag_pode(u, 'config'), false); end if;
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
  -- 031: histórico importado do Agenda Serviço (ler: Relatórios, os números da casa; apagar um mês: só o dono)
  if p_acao in ('imp_meses', 'imp_mes', 'imp_busca') then return coalesce(ag_pode(u, 'relatorios'), false); end if;
  if p_acao = 'imp_apagar' then return false; end if;
  -- 032: as comandas do mês importado (ler: Relatórios; levar para a agenda e tirar: só o dono)
  if p_acao = 'imp_comandas' then return coalesce(ag_pode(u, 'relatorios'), false); end if;
  if p_acao in ('imp_agenda', 'imp_agenda_tirar') then return false; end if;
  -- 034: app do cliente (ver e mudar os ajustes: Configurações; mandar aviso para os clientes: só o dono)
  if p_acao in ('app', 'app_salvar') then return coalesce(ag_pode(u, 'config'), false); end if;
  if p_acao in ('app_previa', 'app_enviar') then return false; end if;
  -- 035: incentivos do app
  if p_acao in ('app_brinde', 'app_brinde_salvar') then return coalesce(ag_pode(u, 'config'), false); end if;
  if p_acao = 'app_marcas' then return true; end if;
  if p_acao = 'finalizar_brinde' then
    if not coalesce(ag_pode(u, 'finalizar'), false) then return false; end if;
    select a.barbeiro_id, true into v_alvo, v_achou from ag_agendamentos a
     where a.barbearia_id = b and a.id = ag_uuid(d->>'id');
    if not coalesce(v_achou, false) then return true; end if;   -- a própria ação responde
    return v_todos or coalesce(v_alvo = v_barb, false);
  end if;
  -- 036: agendamentos futuros do Agenda Serviço (só o dono)
  if p_acao in ('fut_previa', 'fut_importar', 'fut_lotes', 'fut_desfazer') then return false; end if;
  -- 038: ler tudo do Agenda Serviço (só o dono)
  if p_acao in ('as_previa', 'as_importar') then return false; end if;
  return false;
end; $$;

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
    when 'servico_foto_salvar'    then return ag_x_servico_foto_salvar(b, d);
    when 'servico_foto_apagar'    then return ag_x_servico_foto_apagar(b, d);
    when 'imp_meses'              then return ag_x_imp_meses(b, d);
    when 'imp_mes'                then return ag_x_imp_mes(b, d);
    when 'imp_busca'              then return ag_x_imp_busca(b, d);
    when 'imp_apagar'             then return ag_x_imp_apagar(b, d);
    when 'imp_comandas'           then return ag_x_imp_comandas(b, d);
    when 'imp_agenda'             then return ag_x_imp_agenda(b, d);
    when 'imp_agenda_tirar'       then return ag_x_imp_agenda_tirar(b, d);
    when 'app'                    then return ag_x_app(b, d);
    when 'app_salvar'             then return ag_x_app_salvar(b, d);
    when 'app_previa'             then return ag_x_app_previa(b, d);
    when 'app_enviar'             then return ag_x_app_enviar(b, d);
    when 'app_brinde'             then return ag_x_app_brinde(b, d);
    when 'app_brinde_salvar'      then return ag_x_app_brinde_salvar(b, d);
    when 'app_marcas'             then return ag_x_app_marcas(b, d);
    when 'finalizar_brinde'       then return ag_x_finalizar_brinde(b, d);
    when 'fut_previa'             then return ag_x_fut_previa(b, d);
    when 'fut_importar'           then return ag_x_fut_importar(b, d);
    when 'fut_lotes'              then return ag_x_fut_lotes(b, d);
    when 'fut_desfazer'           then return ag_x_fut_desfazer(b, d);
    when 'as_previa'              then return ag_x_as_previa(b, d);
    when 'as_importar'            then return ag_x_as_importar(b, d);
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

-- ---------------------------------------------------------------- permissões
-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
revoke all on function
  ag_as_num(text), ag_as_ts(text), ag_as_antigo(uuid, jsonb), ag_as_receb_saiu(uuid, uuid, text, jsonb),
  ag_x_imp_agenda(uuid, jsonb), ag_as_lote(uuid, jsonb), ag_as_prof(uuid, jsonb, text, boolean), ag_as_intacto(ag_agendamentos),
  ag_as_tirar(uuid, uuid[]), ag_as_rateio(jsonb, numeric), ag_as_comandas(uuid, jsonb), ag_as_sumidos(uuid, jsonb),
  ag_as_clube(uuid, jsonb), ag_as_produtos(uuid, jsonb), ag_as_parte(uuid, jsonb), ag_x_as_previa(uuid, jsonb),
  ag_x_as_importar(uuid, jsonb), ag_x_fut_lotes(uuid, jsonb), ag_x_fut_desfazer(uuid, jsonb),
  ag_adm_exec_extra(uuid, text, jsonb), ag_adm_permite_extra(uuid, jsonb, text, jsonb)
  from public, anon, authenticated;
