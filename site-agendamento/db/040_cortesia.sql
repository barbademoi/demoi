-- ============================================================================
-- 040: PLANO DE CORTESIA (assinante com valor zero)
--
-- O dono dá o plano do clube para colaboradores e alguns clientes. Até aqui,
-- zerar o valor do contrato gerava mensalidades de R$ 0,00 que venciam e
-- deixavam a pessoa como inadimplente. Agora valor zero é cortesia:
--   * não gera mensalidade, não fica vencido nem inadimplente, não recebe
--     mensagem de cobrança (WhatsApp ou app) e não tem o que pagar no site;
--   * usa o clube normalmente (os atendimentos continuam contando nas horas
--     do clube);
--   * cobrança avulsa continua existindo: é uma cobrança que o dono cria;
--   * mensalidade que já estava em aberto some enquanto durar a cortesia.
--
-- Quando o contrato volta a ter valor, o que venceria no tempo de cortesia
-- fica como "Cortesia" (pulado), e não como dívida. Para isso o contrato
-- guarda o dia em que a cortesia começou (cortesia_desde). O que já estava em
-- aberto antes da cortesia volta a aparecer.
--
-- Quem pode: quem já pode editar o contrato (dono ou equipe com acesso ao
-- Clube). No painel: caixa "Cortesia" no contrato e filtro "Cortesias".
-- Só mexe nas tabelas/funções ag_* do sistema novo. Pode rodar de novo.
-- ============================================================================

alter table ag_assinantes add column if not exists cortesia_desde date;

-- ---------------------------------------------------------------- cobranças do período
create or replace function ag_cob_ciclos(b uuid, p_de date, p_ate date, p_chave text default null)
returns table(id uuid, chave text, nome text, telefone text, plano text, assinante_status text,
  tipo text, competencia date, vencimento date, valor numeric, descricao text, status text,
  pago_em date, forma_nome text, cobranca text, dia int, recorrencia text, primeira boolean, editada boolean)
language sql stable set search_path = public as $$
  with a as (
    select s.telefone_chave ch, s.nome nm, s.telefone tel, coalesce(p.nome, s.plano) pl, s.status st,
           coalesce(s.desde, ag_hoje()) desde, s.importado imp,
           coalesce(s.dia_vencimento, extract(day from coalesce(s.desde, ag_hoje()))::int) dia,
           case s.recorrencia when 'trimestral' then 3 when 'semestral' then 6 when 'anual' then 12 else 1 end passo,
           s.recorrencia rec, s.qtd_cobrancas qtd, s.cancelado_em ce, s.pausado_desde pd,
           coalesce(s.valor, p.preco, 0)::numeric(10,2) val, s.cobranca cob
      from ag_assinantes s left join ag_planos p on p.id = s.plano_id
     where s.barbearia_id = b and not s.excluido and (p_chave is null or s.telefone_chave = p_chave)
  ), v as (
    select a.*, k.k,
           (date_trunc('month', a.desde::timestamp) + make_interval(months => k.k * a.passo))::date comp,
           ag_cob_venc(a.desde, a.dia, a.passo, k.k, a.imp) venc
      from a cross join lateral generate_series(
             greatest(0, ceil((ag_midx(p_de) - ag_midx(a.desde))::numeric / a.passo)::int),
             floor((ag_midx(p_ate) - ag_midx(a.desde))::numeric / a.passo)::int) k(k)
     where a.qtd is null or k.k < a.qtd
  )
  select null::uuid, v.ch, v.nm, v.tel, v.pl, v.st, 'mensalidade'::text, v.comp, v.venc, v.val, null::text,
         case when v.cob = 'agenda_servico' then 'externa' when v.venc < ag_hoje() then 'vencida' else 'aberta' end,
         null::date, null::text, v.cob, v.dia, v.rec, (v.k = 0 and not v.imp), false
    from v
   where v.venc between p_de and p_ate
     and v.venc >= v.desde
     and v.val > 0   -- 040: cortesia (valor zero) não gera mensalidade
     and (v.st <> 'cancelado' or v.venc < coalesce(v.ce, v.desde))
     and (v.st <> 'pausado' or v.pd is null or v.venc < v.pd)
     and not exists(select 1 from ag_cobrancas c where c.barbearia_id = b and c.assinante_chave = v.ch
                     and c.tipo = 'mensalidade' and c.competencia = v.comp)
  union all
  select c.id, c.assinante_chave, a.nm, a.tel, a.pl, a.st, c.tipo, c.competencia, c.vencimento, c.valor, c.descricao,
         case when c.status in ('paga','cancelada') then c.status
              when c.tipo = 'mensalidade' and a.cob = 'agenda_servico' then 'externa'
              when c.vencimento < ag_hoje() then 'vencida' else 'aberta' end,
         c.pago_em, c.forma_nome, a.cob, a.dia, a.rec,
         (c.tipo = 'mensalidade' and not a.imp and c.competencia = ag_mes(a.desde)), c.editada
    from ag_cobrancas c join a on a.ch = c.assinante_chave
   where c.barbearia_id = b and c.vencimento between p_de and p_ate
     and not (c.tipo = 'mensalidade' and c.status = 'aberta'
              and ((a.st = 'pausado' and a.pd is not null and c.vencimento >= a.pd)
                or (a.st = 'cancelado' and c.vencimento >= coalesce(a.ce, a.desde))
                or c.competencia < ag_mes(a.desde)   -- sobra de um contrato anterior (assinante excluído e cadastrado de novo)
                or a.val = 0))                       -- 040: em cortesia, mensalidade em aberto não aparece
$$;

-- ---------------------------------------------------------------- salvar o contrato
create or replace function ag_x_assinante_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_old text := nullif(d->>'chave',''); v_new text := ag_chave(d->>'telefone');
  v_pl uuid := nullif(d->>'plano_id','')::uuid; v_pn text; v_st text := coalesce(nullif(d->>'status',''), 'ativo');
  v_nome text := nullif(btrim(coalesce(d->>'nome','')),'');
  v_rec text := coalesce(nullif(d->>'recorrencia',''), 'mensal');
  v_cob text := coalesce(nullif(d->>'cobranca',''), 'agenda_servico');
  v_fp text := nullif(d->>'forma_pagamento','');
  v_qtd int := nullif(d->>'qtd_cobrancas','')::int;
  v_dia int := nullif(d->>'dia_vencimento','')::int;
  v_desde date := ag_cob_data(d->>'desde');
  a ag_assinantes;
  v_val numeric; v_val_old numeric; v_cd date;   -- 040: cortesia
begin
  if length(v_new) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
  if v_st not in ('ativo','inadimplente','pausado','cancelado') then return jsonb_build_object('ok',false,'motivo','status'); end if;
  if v_rec not in ('mensal','trimestral','semestral','anual') then return jsonb_build_object('ok',false,'motivo','recorrencia'); end if;
  if v_cob not in ('agenda_servico','manual') then return jsonb_build_object('ok',false,'motivo','forma_cobranca'); end if;
  if v_fp is not null and v_fp not in ('cartao_pix','pix','cartao','dinheiro','boleto') then return jsonb_build_object('ok',false,'motivo','forma_cobranca'); end if;
  if v_qtd is not null and (v_qtd < 1 or v_qtd > 120) then return jsonb_build_object('ok',false,'motivo','qtd_cobrancas'); end if;
  if v_dia is not null and (v_dia < 1 or v_dia > 31) then return jsonb_build_object('ok',false,'motivo','dia_vencimento'); end if;
  if coalesce(d->>'valor','') !~ '^\s*(\d{1,6}(\.\d{1,2})?)?\s*$' then return jsonb_build_object('ok',false,'motivo','valor_contrato'); end if;
  if nullif(d->>'desde','') is not null and (v_desde is null or v_desde > ag_hoje() + 366) then
    return jsonb_build_object('ok',false,'motivo','desde'); end if;
  if v_pl is not null then
    select nome into v_pn from ag_planos where id = v_pl and barbearia_id = b;
    if v_pn is null then return jsonb_build_object('ok',false,'motivo','plano'); end if;
  end if;
  select * into a from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = coalesce(v_old, v_new);
  -- 040: valor zero = cortesia (não cobra). Sem valor no contrato, vale o preço do plano.
  v_val := coalesce(nullif(btrim(d->>'valor'),'')::numeric, (select p.preco from ag_planos p where p.id = v_pl and p.barbearia_id = b), 0);
  v_val_old := coalesce(a.valor, (select p.preco from ag_planos p where p.id = a.plano_id), 0);
  v_cd := case when v_val > 0 then null
               when a.id is null or a.excluido then least(coalesce(v_desde, ag_hoje()), ag_hoje())   -- já nasce de cortesia
               when v_val_old = 0 then a.cortesia_desde                                             -- já era
               else ag_hoje() end;                                                                  -- virou hoje
  if coalesce((d->>'novo')::boolean, false) and found and not a.excluido then
    return jsonb_build_object('ok',false,'motivo','telefone_existe'); end if;
  if exists(select 1 from ag_assinante_fones f join ag_assinantes x on x.id = f.assinante_id
             where f.barbearia_id = b and f.telefone_chave = v_new and not x.excluido
               and x.telefone_chave <> coalesce(v_old, v_new)) then
    return jsonb_build_object('ok',false,'motivo','telefone_outro_plano'); end if;
  delete from ag_assinante_fones where barbearia_id = b and telefone_chave = v_new;
  if v_old is not null and v_old <> v_new then
    if exists(select 1 from ag_assinantes where barbearia_id = b and telefone_chave = v_new and not excluido) then
      return jsonb_build_object('ok',false,'motivo','telefone_existe'); end if;
    if exists(select 1 from ag_assinantes where barbearia_id = b and telefone_chave = v_new and excluido) then
      delete from ag_cobrancas where barbearia_id = b and assinante_chave = v_new;   -- restos de um assinante excluído com esse número
      delete from ag_assinantes where barbearia_id = b and telefone_chave = v_new and excluido;
    end if;
    update ag_assinantes set telefone_chave = v_new where barbearia_id = b and telefone_chave = v_old;
    update ag_cobrancas set assinante_chave = v_new where barbearia_id = b and assinante_chave = v_old;
    update ag_clube_receb set assinante_chave = v_new where barbearia_id = b and assinante_chave = v_old;
  end if;
  insert into ag_assinantes(barbearia_id,nome,telefone,telefone_chave,plano,plano_id,valor,dia_vencimento,desde,status,obs,excluido,
                            cancelado_em,pausado_desde,recorrencia,cobranca,forma_pagamento,qtd_cobrancas,importado,cortesia_desde)
  values(b, v_nome, d->>'telefone', v_new, coalesce(v_pn, 'Clube'), v_pl, nullif(btrim(d->>'valor'),'')::numeric,
         v_dia, coalesce(v_desde, ag_hoje()), v_st, nullif(btrim(coalesce(d->>'obs','')),''), false,
         case when v_st = 'cancelado' then ag_hoje() end, case when v_st = 'pausado' then ag_hoje() end,
         v_rec, v_cob, v_fp, v_qtd, false, v_cd)
  on conflict (barbearia_id, telefone_chave) do update set
    nome = excluded.nome, telefone = excluded.telefone, plano = excluded.plano, plano_id = excluded.plano_id,
    valor = excluded.valor, dia_vencimento = excluded.dia_vencimento,
    desde = case when ag_assinantes.excluido then coalesce(v_desde, ag_hoje())   -- excluído e cadastrado de novo: contrato novo
                 else coalesce(v_desde, ag_assinantes.desde, excluded.desde) end,
    importado = case when v_desde is not null and v_desde is distinct from ag_assinantes.desde then false
                     when ag_assinantes.excluido then false else ag_assinantes.importado end,
    status = excluded.status, obs = excluded.obs, excluido = false,
    cancelado_em = case when excluded.status = 'cancelado' then coalesce(ag_assinantes.cancelado_em, ag_hoje()) end,
    pausado_desde = case when excluded.status = 'pausado' then coalesce(ag_assinantes.pausado_desde, ag_hoje()) end,
    recorrencia = excluded.recorrencia, cobranca = excluded.cobranca, forma_pagamento = excluded.forma_pagamento,
    qtd_cobrancas = excluded.qtd_cobrancas, cortesia_desde = excluded.cortesia_desde, atualizado_em = now();
  -- 033: a cobrança passou do Agenda Serviço para o painel: o que venceu até ontem foi cobrado por lá.
  -- Contrato importado que ganhou a data real de início: os meses antes da importação também não viram vencidos.
  if a.id is not null and not a.excluido and v_cob = 'manual' then
    if a.cobranca = 'agenda_servico' then
      perform ag_cob_pular(b, v_new, coalesce(v_desde, a.desde), ag_hoje() - 1, 'Cobrada pelo Agenda Serviço');
    elsif a.importado and v_desde is not null and v_desde < a.desde then
      perform ag_cob_pular(b, v_new, v_desde, least(a.desde, ag_hoje()) - 1, 'Antes da importação');
    end if;
  end if;
  -- 040: saiu da cortesia: o que venceria no tempo de cortesia fica "pulado", não vencido.
  -- O que já estava em aberto antes da cortesia volta a aparecer.
  if a.id is not null and not a.excluido and v_val_old = 0 and v_val > 0 then
    perform ag_cob_pular(b, v_new, coalesce(a.cortesia_desde, a.desde, v_desde), ag_hoje() - 1, 'Cortesia'); end if;
  -- saiu da pausa ou voltou de um contrato encerrado: as cobranças desse tempo ficam "puladas", não vencidas
  if a.status = 'pausado' and v_st <> 'pausado' then
    perform ag_cob_pular(b, v_new, a.pausado_desde, ag_hoje() - 1, 'Contrato pausado'); end if;
  if a.status = 'cancelado' and v_st <> 'cancelado' then
    perform ag_cob_pular(b, v_new, a.cancelado_em, ag_hoje() - 1, 'Contrato encerrado'); end if;
  perform ag_cliente_upsert(b, v_nome, d->>'telefone');
  return jsonb_build_object('ok', true, 'chave', v_new);
end; $$;

-- ---------------------------------------------------------------- lista de contratos
create or replace function ag_x_assinantes(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare q text := nullif(btrim(coalesce(d->>'busca','')),''); dg text; v_st text := nullif(d->>'status',''); v jsonb;
  v_vm jsonb;   -- vencidas por contrato (chave -> quantidade), calculado uma vez só
  v_at jsonb;   -- só as vencidas há mais dias que a carência: é o que conta como atraso
  v_car int := coalesce((select g.atraso_carencia from ag_config g where g.barbearia_id = b), 0);
begin
  dg := regexp_replace(coalesce(q,''), '\D', '', 'g');
  select coalesce(jsonb_object_agg(z.chave, z.n), '{}'::jsonb),
         coalesce(jsonb_object_agg(z.chave, z.na) filter (where z.na > 0), '{}'::jsonb)
    into v_vm, v_at
    from (select c.chave, count(*) n, count(*) filter (where c.vencimento < ag_hoje() - v_car) na
            from ag_cob_ciclos(b, ag_hoje() - 400, ag_hoje() - 1) c
           where c.status = 'vencida' group by c.chave) z;
  select coalesce(jsonb_agg(z.j order by z.nm), '[]'::jsonb) into v from (
    select lower(coalesce(a.nome,'')) nm, jsonb_build_object('chave',a.telefone_chave,'nome',a.nome,'telefone',a.telefone,
      'fones',(select count(*) from ag_assinante_fones f where f.assinante_id = a.id),
      'plano_id',a.plano_id,'plano',coalesce(p.nome,a.plano),'valor',a.valor,'valor_mensal',coalesce(a.valor,p.preco),
      'cortesia',coalesce(a.valor,p.preco,0) = 0,
      'dia_vencimento',a.dia_vencimento,'desde',a.desde,'status',a.status,'obs',a.obs,
      'recorrencia',a.recorrencia,'cobranca',a.cobranca,'forma_pagamento',a.forma_pagamento,'qtd_cobrancas',a.qtd_cobrancas,
      'pausado_desde',a.pausado_desde,'cancelado_em',a.cancelado_em,'importado',a.importado,
      'vencidas', coalesce((v_vm->>a.telefone_chave)::int, 0), 'atrasado', v_at ? a.telefone_chave,
      'clube_7d', (select count(*) from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = any(ag_chaves_plano(b, a.telefone_chave))
                     and g.is_clube and g.status = 'confirmado' and g.data >= ag_hoje() and g.data < ag_hoje() + 7),
      'ultimo_receb', (select max(r.data) from ag_clube_receb r where r.barbearia_id = b and r.assinante_chave = a.telefone_chave)) j
      from ag_assinantes a left join ag_planos p on p.id = a.plano_id
     where a.barbearia_id = b and not a.excluido
       and (v_st is null
            or (v_st = 'inadimplente' and (a.status = 'inadimplente' or (a.status = 'ativo' and v_at ? a.telefone_chave)))
            or (v_st = 'ativo' and a.status = 'ativo' and not v_at ? a.telefone_chave)
            or (v_st = 'cortesia' and a.status in ('ativo','inadimplente') and coalesce(a.valor,p.preco,0) = 0)   -- 040
            or (v_st not in ('ativo','inadimplente','cortesia') and a.status = v_st))
       and (q is null or a.nome ilike '%' || q || '%'
            or (length(dg) >= 8 and right(a.telefone_chave, 8) = right(dg, 8))
            or (length(dg) between 4 and 7 and a.telefone_chave like '%' || dg || '%')
            or exists(select 1 from ag_assinante_fones f where f.assinante_id = a.id
                         and (f.nome ilike '%' || q || '%'
                              or (length(dg) >= 8 and right(f.telefone_chave, 8) = right(dg, 8))
                              or (length(dg) between 4 and 7 and f.telefone_chave like '%' || dg || '%'))))
     order by lower(coalesce(a.nome,'')) limit 1500) z;
  return jsonb_build_object('ok', true, 'itens', v,
    'resumo', (select jsonb_build_object(
        'ativos', count(*) filter (where a2.status = 'ativo' and not v_at ? a2.telefone_chave),
        'inadimplentes', count(*) filter (where a2.status = 'inadimplente' or (a2.status = 'ativo' and v_at ? a2.telefone_chave)),
        'pausados', count(*) filter (where a2.status = 'pausado'),
        'cancelados', count(*) filter (where a2.status = 'cancelado'),
        'cortesias', count(*) filter (where a2.status in ('ativo','inadimplente') and coalesce(a2.valor, p2.preco, 0) = 0),
        'mensal', coalesce(sum(coalesce(a2.valor, p2.preco)) filter (where a2.status = 'ativo' and not v_at ? a2.telefone_chave), 0))
      from ag_assinantes a2 left join ag_planos p2 on p2.id = a2.plano_id
     where a2.barbearia_id = b and not a2.excluido));
end; $$;

-- ---------------------------------------------------------------- ficha do assinante
create or replace function ag_x_assinante(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_ch text := nullif(d->>'chave',''); a record; v_chs text[]; v_hoje date := ag_hoje(); v_agora timestamp := ag_agora();
  v_de date := coalesce(ag_cob_data(d->>'de'), ag_mes(ag_hoje()));
  v_ate date := coalesce(ag_cob_data(d->>'ate'), (ag_mes(ag_hoje()) + interval '1 month' - interval '1 day')::date);
  v_uso jsonb; v_serv jsonb; v_cob jsonb; v_at jsonb; v_receb numeric; v_prev numeric; v_min numeric; v_feitas int;
begin
  if v_ate < v_de or v_ate - v_de > 731 then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  select s.*, coalesce(p.nome, s.plano) plano_nome, p.preco plano_preco into a
    from ag_assinantes s left join ag_planos p on p.id = s.plano_id
   where s.barbearia_id = b and s.telefone_chave = v_ch and not s.excluido;
  if not found then return jsonb_build_object('ok',false,'motivo','assinante'); end if;
  v_chs := ag_chaves_plano(b, v_ch);

  with g as (
    select g.id, g.data, sum(i.duracao_min) mins
      from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
     where g.barbearia_id = b and g.cliente_chave = any(v_chs) and g.data between v_de and v_ate and i.is_clube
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
       'cancelado_em', a.cancelado_em, 'importado', a.importado, 'cobrancas_feitas', v_feitas,
       'clube_7d', (select count(*) from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = any(v_chs)
                     and g.is_clube and g.status = 'confirmado' and g.data >= v_hoje and g.data < v_hoje + 7)),
    'uso', v_uso, 'servicos', v_serv, 'cobrancas', v_cob, 'atendimentos', v_at,
    'fones', (select coalesce(jsonb_agg(jsonb_build_object('nome', f.nome, 'telefone', f.telefone,
                'chave', f.telefone_chave) order by f.criado_em), '[]'::jsonb)
                from ag_assinante_fones f where f.assinante_id = a.id));
end; $$;
