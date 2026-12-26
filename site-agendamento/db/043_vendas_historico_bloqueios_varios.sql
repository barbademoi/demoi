-- ============================================================================
-- 043: HISTÓRICO DE VENDAS DE PRODUTOS (EDITAR E CANCELAR) + APAGAR VÁRIOS BLOQUEIOS
--
-- 1. Produtos › Histórico de vendas: as vendas de produtos de um período (balcão e comanda), com o
--    que foi vendido, por quanto, quem ofereceu e como foi pago. A venda de balcão pode ser editada
--    (produtos, quantidade, preço, desconto, quem ofereceu, pagamento e dia) ou cancelada. Editar e
--    cancelar deixam registro do que era, de quem mexeu e de quando (ag_vendas_log).
--    A venda feita dentro de uma comanda muda pela comanda; a que veio do Agenda Serviço é só leitura.
-- 2. Horários bloqueados: apagar vários bloqueios (ou todos os da lista) de uma vez, com a mesma
--    regra de quem pode apagar um. O painel recebe um aviso só.
--
-- Só cria e troca tabelas e funções ag_*. Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- 1. registro de quem mexeu numa venda
create table if not exists ag_vendas_log(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  venda_ref uuid not null,
  acao text not null check (acao in ('editada', 'cancelada')),
  data date not null,                 -- o dia da venda (antes da mudança)
  quem text,                          -- quem estava usando o painel
  antes jsonb not null,               -- a venda como era
  depois jsonb,                       -- como ficou (só na edição)
  criado_em timestamptz not null default now()
);
create index if not exists ag_vendas_log_b on ag_vendas_log(barbearia_id, data desc, criado_em desc);
create index if not exists ag_vendas_log_ref on ag_vendas_log(venda_ref);
alter table ag_vendas_log enable row level security;
revoke all on ag_vendas_log from public, anon, authenticated;

-- a venda de balcão como está agora (produtos, valores, quem ofereceu e pagamentos)
create or replace function ag_venda_foto(b uuid, p_ref uuid) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'data', min(v.data),
    'barbeiro_id', (array_agg(v.barbeiro_id) filter (where v.barbeiro_id is not null))[1],
    'barbeiro', ag_n_barb((array_agg(v.barbeiro_id) filter (where v.barbeiro_id is not null))[1]),
    'bruto', coalesce(sum(v.total), 0), 'total', coalesce(sum(v.valor_final), 0), 'comissao', coalesce(sum(v.comissao_valor), 0),
    'itens', coalesce(jsonb_agg(jsonb_build_object('produto_id', v.produto_id, 'nome', v.nome, 'qtd', v.qtd, 'preco_unit', v.preco_unit,
               'total', v.total, 'valor_final', v.valor_final, 'comissao_pct', v.comissao_pct, 'comissao_valor', v.comissao_valor)
               order by v.nome, v.id), '[]'::jsonb),
    'pagamentos', coalesce((select jsonb_agg(jsonb_build_object('forma_id', p.forma_id, 'forma_nome', p.forma_nome, 'valor', p.valor)
                              order by p.criado_em, p.id)
                    from ag_pagamentos p where p.barbearia_id = b and p.venda_ref = p_ref), '[]'::jsonb))
    from ag_vendas_produtos v where v.barbearia_id = b and v.venda_ref = p_ref $$;

-- ---------------------------------------------------------------- 2. a lista do histórico
-- d: {de, ate, produto_id, barbeiro_id ('casa' = vendas da barbearia, sem comissão)}. Padrão: últimos 30 dias.
create or replace function ag_x_vendas(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_ate date := coalesce(nullif(d->>'ate','')::date, ag_hoje());
        v_de date := coalesce(nullif(d->>'de','')::date, v_ate - 29);
        v_prod uuid := ag_uuid(d->>'produto_id'); v_barb uuid := ag_uuid(d->>'barbeiro_id');
        v_casa boolean := coalesce(d->>'barbeiro_id', '') = 'casa';
        v_lim constant int := 300; v_t date; r jsonb;
        -- a comissão só aparece para quem vê os Relatórios (o Caixa, sozinho, não mostra comissão)
        v_com boolean := coalesce(ag_pode(ag_push_eu(), 'relatorios'), false);
begin
  if v_de > v_ate then v_t := v_de; v_de := v_ate; v_ate := v_t; end if;
  if v_ate - v_de > 366 then v_de := v_ate - 366; end if;
  -- uma venda = os produtos de um mesmo registro de balcão (venda_ref) ou de uma mesma comanda
  with g as materialized (
    select coalesce(v.venda_ref::text, 'c' || v.agendamento_id::text, 'l' || v.id::text) as chave,
           max(v.venda_ref::text) as venda_ref, max(v.agendamento_id::text) as agendamento_id,
           min(v.data) as data, min(v.criado_em) as quando, bool_or(v.imp_mes_id is not null) as imp,
           sum(v.qtd) as unidades, sum(v.total) as bruto, sum(v.valor_final) as total, sum(v.comissao_valor) as comissao,
           (array_agg(v.barbeiro_id) filter (where v.barbeiro_id is not null))[1] as barbeiro_id,
           count(distinct v.barbeiro_id) as n_barb,
           string_agg(distinct coalesce(nullif(btrim(br.apelido), ''), br.nome), ', ') as barbeiro,
           jsonb_agg(jsonb_build_object('produto_id', v.produto_id, 'nome', v.nome, 'qtd', v.qtd, 'preco_unit', v.preco_unit,
             'total', v.total, 'valor_final', v.valor_final, 'comissao_valor', v.comissao_valor) order by v.nome, v.id) as itens
      from ag_vendas_produtos v left join ag_barbeiros br on br.id = v.barbeiro_id
     where v.barbearia_id = b and v.data between v_de and v_ate
     group by 1
    having (v_prod is null or bool_or(v.produto_id = v_prod))
       and (v_barb is null or bool_or(v.barbeiro_id = v_barb))
       and (not v_casa or bool_or(v.barbeiro_id is null))
  )
  select jsonb_build_object('ok', true, 'de', v_de, 'ate', v_ate, 'limite', v_lim,
    'resumo', (select jsonb_build_object('vendas', count(*), 'unidades', coalesce(sum(g.unidades), 0),
                 'total', coalesce(sum(g.total), 0), 'comissao', case when v_com then coalesce(sum(g.comissao), 0) end) from g),
    'por_produto', coalesce((select jsonb_agg(jsonb_build_object('nome', q.nome, 'qtd', q.qtd, 'total', q.total)
                                      order by q.qtd desc, q.total desc, q.nome)
       from (select i->>'nome' as nome, sum((i->>'qtd')::int) as qtd, sum((i->>'valor_final')::numeric) as total
               from g, jsonb_array_elements(g.itens) i group by 1 order by 2 desc, 3 desc, 1 limit 8) q), '[]'::jsonb),
    'itens', coalesce((select jsonb_agg(jsonb_build_object(
         'chave', x.chave, 'venda_ref', x.venda_ref, 'agendamento_id', x.agendamento_id, 'data', x.data,
         'hora', to_char(x.quando at time zone 'America/Sao_Paulo', 'HH24:MI'),
         'origem', case when x.imp or a.imp_mes_id is not null or a.as_id is not null then 'importada'
                        when x.agendamento_id is not null then 'comanda' else 'balcao' end,
         'cliente', a.cliente_nome, 'inicio', to_char(a.inicio, 'HH24:MI'), 'dia_comanda', a.data,
         'barbeiro_id', case when x.n_barb = 1 then x.barbeiro_id end, 'barbeiro', x.barbeiro,
         'unidades', x.unidades, 'bruto', x.bruto, 'total', x.total, 'desconto', x.bruto - x.total,
         'comissao', case when v_com then x.comissao end,
         'itens', case when v_com then x.itens else (select jsonb_agg(i.v - 'comissao_valor' order by i.n)
                                                   from jsonb_array_elements(x.itens) with ordinality i(v, n)) end,
         'pagamentos', case when x.venda_ref is not null then coalesce((
              select jsonb_agg(jsonb_build_object('forma_id', p.forma_id, 'forma_nome', p.forma_nome, 'valor', p.valor) order by p.criado_em, p.id)
                from ag_pagamentos p where p.barbearia_id = b and p.venda_ref = x.venda_ref::uuid), '[]'::jsonb) end,
         'editada', (select jsonb_build_object('quem', l.quem, 'quando', to_char(l.criado_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'))
                       from ag_vendas_log l where l.barbearia_id = b and l.venda_ref = x.venda_ref::uuid and l.acao = 'editada'
                      order by l.criado_em desc limit 1))
         order by x.data desc, x.quando desc, x.chave)
       from (select * from g order by g.data desc, g.quando desc, g.chave limit v_lim) x
       left join ag_agendamentos a on a.id = x.agendamento_id::uuid), '[]'::jsonb),
    'canceladas', coalesce((select jsonb_agg(jsonb_build_object(
         'quando', to_char(l.criado_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'), 'quem', l.quem, 'data', l.data,
         'total', l.antes->'total', 'barbeiro', l.antes->'barbeiro',
         'itens', (select string_agg((i->>'qtd') || 'x ' || (i->>'nome'), ', ') from jsonb_array_elements(l.antes->'itens') i))
         order by l.criado_em desc)
       from (select * from ag_vendas_log k where k.barbearia_id = b and k.acao = 'cancelada' and k.data between v_de and v_ate
                and (v_prod is null or exists(select 1 from jsonb_array_elements(k.antes->'itens') i where i->>'produto_id' = v_prod::text))
                and (v_barb is null or k.antes->>'barbeiro_id' = v_barb::text)
                and (not v_casa or k.antes->>'barbeiro_id' is null)
              order by k.criado_em desc limit 100) l), '[]'::jsonb))
    into r;
  return r;
end; $$;

-- ---------------------------------------------------------------- 3. editar uma venda de balcão
-- d: {venda_ref, data (opcional), barbeiro_id (vazio = barbearia), desconto, produtos:[{produto_id,qtd,preco_unit}],
--     pagamentos:[{forma_id,valor}]}. Devolve o estoque da venda antiga, grava a nova pelas mesmas contas de
-- registrar uma venda (ag_x_venda) e mantém a mesma referência e a hora em que foi feita.
create or replace function ag_x_venda_editar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_ref uuid := ag_uuid(d->>'venda_ref'); v_antes jsonb; v_cri timestamptz; v_data date; v_n int; v_fora boolean;
        r record; e jsonb; x jsonb; v_novo uuid; c ag_config; v_ratio numeric;
begin
  if v_ref is null then return jsonb_build_object('ok', false, 'motivo', 'venda'); end if;
  perform 1 from ag_vendas_produtos v where v.barbearia_id = b and v.venda_ref = v_ref for update;
  select min(v.criado_em), min(v.data), count(*), bool_or(v.imp_mes_id is not null or v.agendamento_id is not null)
    into v_cri, v_data, v_n, v_fora
    from ag_vendas_produtos v where v.barbearia_id = b and v.venda_ref = v_ref;
  if v_n = 0 then return jsonb_build_object('ok', false, 'motivo', 'venda'); end if;
  -- venda de comanda ou trazida do Agenda Serviço não muda por aqui
  if v_fora then return jsonb_build_object('ok', false, 'motivo', 'venda_fixa'); end if;
  if jsonb_typeof(d->'produtos') is distinct from 'array' or jsonb_array_length(d->'produtos') = 0 then
    return jsonb_build_object('ok', false, 'motivo', 'vazio'); end if;
  -- todo produto da lista precisa existir (senão a venda nova ficaria sem ele, calada)
  for e in select value from jsonb_array_elements(d->'produtos') loop
    if not exists(select 1 from ag_produtos p where p.id = ag_uuid(e->>'produto_id') and p.barbearia_id = b) then
      return jsonb_build_object('ok', false, 'motivo', 'produto'); end if;
  end loop;

  v_antes := ag_venda_foto(b, v_ref);
  for r in select produto_id, qtd from ag_vendas_produtos where barbearia_id = b and venda_ref = v_ref loop
    update ag_produtos set estoque = estoque + r.qtd where id = r.produto_id and estoque is not null;
  end loop;
  delete from ag_vendas_produtos where barbearia_id = b and venda_ref = v_ref;
  delete from ag_pagamentos where barbearia_id = b and venda_ref = v_ref;

  x := ag_x_venda(b, d || jsonb_build_object('data', coalesce(nullif(d->>'data', ''), v_data::text)));
  -- daqui em diante qualquer recusa desfaz tudo (a venda antiga já saiu)
  if not coalesce((x->>'ok')::boolean, false) then raise exception 'motivo:%', coalesce(x->>'motivo', 'erro'); end if;
  v_novo := (x->>'venda_ref')::uuid;
  update ag_vendas_produtos set venda_ref = v_ref, criado_em = v_cri where barbearia_id = b and venda_ref = v_novo;
  update ag_pagamentos set venda_ref = v_ref, criado_em = v_cri where barbearia_id = b and venda_ref = v_novo;

  -- quem ofereceu continua o mesmo: os produtos que já estavam na venda ficam com a comissão (%) do dia da venda
  if ag_uuid(v_antes->>'barbeiro_id') is not null then
    select * into c from ag_config where barbearia_id = b;
    select case when coalesce(c.comissao_desconta_taxa, false) and coalesce(sum(p.valor), 0) > 0
                then sum(p.taxa_valor) / sum(p.valor) else 0 end into v_ratio
      from ag_pagamentos p where p.barbearia_id = b and p.venda_ref = v_ref;
    update ag_vendas_produtos v set comissao_pct = o.pct,
           comissao_valor = round(v.valor_final * (1 - coalesce(v_ratio, 0)) * o.pct / 100, 2)
      from (select (i->>'produto_id')::uuid as pid, max((i->>'comissao_pct')::numeric) as pct
              from jsonb_array_elements(v_antes->'itens') i where i->>'produto_id' is not null group by 1) o
     where v.barbearia_id = b and v.venda_ref = v_ref and v.produto_id = o.pid
       and v.barbeiro_id = ag_uuid(v_antes->>'barbeiro_id') and v.comissao_pct is distinct from o.pct;
  end if;

  insert into ag_vendas_log(barbearia_id, venda_ref, acao, data, quem, antes, depois)
  values (b, v_ref, 'editada', v_data, nullif(btrim(coalesce(ag_push_eu()->>'nome', '')), ''), v_antes, ag_venda_foto(b, v_ref));
  return jsonb_build_object('ok', true, 'venda_ref', v_ref, 'total', x->'total');
end; $$;

-- ---------------------------------------------------------------- 4. cancelar (desfazer) uma venda de balcão
-- Igual a antes (o estoque volta e o pagamento sai do Caixa); agora guarda o que foi cancelado, por quem e quando.
create or replace function ag_x_venda_desfazer(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_ref uuid := nullif(d->>'venda_ref','')::uuid; r record; n int; v_antes jsonb;
begin
  if v_ref is not null and exists(select 1 from ag_vendas_produtos where barbearia_id = b and venda_ref = v_ref) then
    v_antes := ag_venda_foto(b, v_ref);
  end if;
  for r in select produto_id, qtd from ag_vendas_produtos where barbearia_id = b and venda_ref = v_ref loop
    update ag_produtos set estoque = estoque + r.qtd where id = r.produto_id and estoque is not null;
  end loop;
  delete from ag_vendas_produtos where barbearia_id = b and venda_ref = v_ref;
  get diagnostics n = row_count;
  delete from ag_pagamentos where barbearia_id = b and venda_ref = v_ref;
  if n > 0 and v_antes is not null then
    insert into ag_vendas_log(barbearia_id, venda_ref, acao, data, quem, antes)
    values (b, v_ref, 'cancelada', coalesce((v_antes->>'data')::date, ag_hoje()),
            nullif(btrim(coalesce(ag_push_eu()->>'nome', '')), ''), v_antes);
  end if;
  return jsonb_build_object('ok', n > 0);
end; $$;

-- ---------------------------------------------------------------- 5. apagar vários bloqueios de uma vez
-- d: {ids:[...], serie: 'proximos' para levar junto as próximas repetições dos que se repetem}.
create or replace function ag_x_desbloquear_varios(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_ids uuid[]; v_serie boolean := coalesce(d->>'serie', '') = 'proximos';
        n int := 0; v_de date; v_ate date; v_jeitos int; v_barbs int; v_barb uuid;
begin
  if jsonb_typeof(d->'ids') is distinct from 'array' then return jsonb_build_object('ok', false, 'motivo', 'vazio'); end if;
  select array_agg(distinct ag_uuid(t)) into v_ids from jsonb_array_elements_text(d->'ids') t where ag_uuid(t) is not null;
  if v_ids is null then return jsonb_build_object('ok', false, 'motivo', 'vazio'); end if;
  if cardinality(v_ids) > 5000 then return jsonb_build_object('ok', false, 'motivo', 'muitos'); end if;
  with alvo as (
    select x.id from ag_bloqueios x where x.barbearia_id = b and x.id = any(v_ids)
    union
    select y.id from ag_bloqueios x
      join ag_bloqueios y on y.barbearia_id = b and y.recorrencia_id = x.recorrencia_id and y.data >= x.data
     where v_serie and x.barbearia_id = b and x.id = any(v_ids) and x.recorrencia_id is not null
  ), del as (
    delete from ag_bloqueios k using alvo where k.id = alvo.id
    returning k.data, k.barbeiro_id, k.inicio, k.fim
  )
  select count(*), min(data) filter (where data >= ag_hoje()), max(data) filter (where data >= ag_hoje()),
         count(distinct (coalesce(barbeiro_id::text, ''), inicio, fim)), count(distinct coalesce(barbeiro_id::text, '')),
         (array_agg(barbeiro_id))[1]
    into n, v_de, v_ate, v_jeitos, v_barbs, v_barb from del;
  -- o painel junta tudo num aviso só, com o texto do primeiro bloqueio: quando são horários ou profissionais
  -- diferentes, o aviso passa a falar do conjunto
  if n > 1 and v_jeitos > 1 and v_de is not null then
    update ag_notificacoes
       set texto = case when v_barbs = 1 then coalesce(ag_n_barb(v_barb), 'Todos os profissionais') || ' · ' else '' end
                   || qtd || ' horários'
                   || case when v_de = v_ate then ' em ' || to_char(v_de, 'DD/MM')
                           else ', de ' || to_char(v_de, 'DD/MM') || ' a ' || to_char(v_ate, 'DD/MM') end
     where barbearia_id = b and tipo = 'desbloqueio' and tx = txid_current() and qtd > 1;
  end if;
  return jsonb_build_object('ok', n > 0, 'apagados', n);
end; $$;

-- ---------------------------------------------------------------- 6. as ações novas no painel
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
    when 'vendas'                 then return ag_x_vendas(b, d);
    when 'venda_editar'           then return ag_x_venda_editar(b, d);
    when 'desbloquear_varios'     then return ag_x_desbloquear_varios(b, d);
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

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
  -- 043: histórico de vendas de produtos (ver: Caixa ou Relatórios; editar: Caixa, como registrar e desfazer a venda)
  if p_acao = 'vendas' then return coalesce(ag_pode(u, 'caixa') or ag_pode(u, 'relatorios'), false); end if;
  if p_acao = 'venda_editar' then return coalesce(ag_pode(u, 'caixa'), false); end if;
  -- 043: apagar vários bloqueios de uma vez: cada um segue a regra de apagar um (o de "todos os profissionais"
  -- pede Configurações; o de um profissional, a agenda de todos ou ser o próprio)
  if p_acao = 'desbloquear_varios' then
    if not coalesce(ag_pode(u, 'bloquear'), false) then return false; end if;
    if jsonb_typeof(d->'ids') is distinct from 'array' then return true; end if;   -- a própria ação responde
    return not exists(
      select 1 from ag_bloqueios x
       where x.barbearia_id = b and x.id in (select ag_uuid(t) from jsonb_array_elements_text(d->'ids') t)
         and not coalesce(case when x.barbeiro_id is null then ag_pode(u, 'config')
                               else v_todos or x.barbeiro_id = v_barb end, false));
  end if;
  return false;
end; $$;

-- ---------------------------------------------------------------- permissões
-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
revoke all on function
  ag_venda_foto(uuid, uuid), ag_x_vendas(uuid, jsonb), ag_x_venda_editar(uuid, jsonb), ag_x_venda_desfazer(uuid, jsonb),
  ag_x_desbloquear_varios(uuid, jsonb), ag_adm_exec_extra(uuid, text, jsonb), ag_adm_permite_extra(uuid, jsonb, text, jsonb)
  from public, anon, authenticated;
