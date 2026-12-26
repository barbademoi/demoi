-- ============================================================================
-- 044: ENCERRAR O PLANO TIRA O CONTRATO DA LISTA
--
-- Até aqui, encerrar um contrato do clube deixava ele na lista como "Encerrado" (dava para reativar).
-- Agora, encerrar tira o contrato do painel: some de Contratos, das cobranças em aberto e do atraso.
-- Quando o cliente voltar, cadastra-se um contrato novo, que começa do zero.
--   * O que ele já pagou continua nos recebimentos, nas cobranças recebidas e no valor do clube.
--   * A saída continua contando no panorama do clube (Encerrados do mês e Ativos dos meses anteriores).
--   * "Excluir" continua existindo para o contrato cadastrado por engano (não conta como saída).
--   * A opção fica em Configurações (clube_encerrar_exclui, ligada). Desligada, volta a ser como antes.
--   * Os contratos que já estavam encerrados não mudam sozinhos: o painel oferece tirar todos de uma vez.
--
-- Só cria e troca colunas e funções ag_*. Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- 1. a opção e a marca de quem saiu
alter table ag_config add column if not exists clube_encerrar_exclui boolean not null default true;
-- dia em que o contrato foi encerrado e tirado da lista (vazio: está na lista, ou foi excluído por engano)
alter table ag_assinantes add column if not exists saiu_em date;

-- tira da lista um contrato encerrado (os outros telefones do plano saem junto, pelo gatilho que já existe)
create or replace function ag_assin_sair(b uuid, p_chave text) returns boolean
language plpgsql set search_path = public as $$
declare n int;
begin
  update ag_assinantes s
     set excluido = true, status = 'cancelado', cancelado_em = coalesce(s.cancelado_em, ag_hoje()),
         saiu_em = coalesce(s.cancelado_em, ag_hoje()), pausado_desde = null, atualizado_em = now()
   where s.barbearia_id = b and s.telefone_chave = p_chave and not s.excluido;
  get diagnostics n = row_count;
  return n > 0;
end; $$;

-- contrato excluído que volta à lista é um contrato novo: deixa de contar como saída
create or replace function ag_assin_volta() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.excluido and not new.excluido then new.saiu_em := null; end if;
  return new;
end; $$;
drop trigger if exists ag_assin_volta on ag_assinantes;
create trigger ag_assin_volta before update of excluido on ag_assinantes
  for each row execute function ag_assin_volta();

-- ---------------------------------------------------------------- 2. cancelar a cobrança e encerrar o plano
create or replace function ag_x_cobranca_cancelar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare r ag_cobrancas; v_n int := 0; v_saiu boolean := false;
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
    -- 044: encerrado sai da lista
    if v_n > 0 and coalesce((select g.clube_encerrar_exclui from ag_config g where g.barbearia_id = b), true) then
      v_saiu := ag_assin_sair(b, r.assinante_chave);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'id', r.id, 'encerrado', v_n > 0, 'saiu', v_saiu);
end; $$;

-- ---------------------------------------------------------------- 3. tirar da lista os que já estavam encerrados
-- Para os contratos encerrados antes desta mudança (ou encerrados ao trazer a lista do Agenda Serviço).
create or replace function ag_x_assinantes_tirar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select s.telefone_chave ch from ag_assinantes s
            where s.barbearia_id = b and not s.excluido and s.status = 'cancelado' loop
    if ag_assin_sair(b, r.ch) then n := n + 1; end if;
  end loop;
  return jsonb_build_object('ok', true, 'tirados', n);
end; $$;

-- ---------------------------------------------------------------- 4. salvar o contrato: encerrado sai da lista; contrato novo começa do zero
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
  v_saiu boolean := false;                       -- 044: encerrado sai da lista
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
  -- 044: contrato novo em cima de um que saiu ou foi excluído: o que ficou sem pagar do contrato antigo sai,
  -- e a mensalidade já paga do mês em que ele volta fica como recebimento avulso (não vale pela do contrato novo)
  if a.id is not null and a.excluido and v_old is null then
    delete from ag_cobrancas c where c.barbearia_id = b and c.assinante_chave = v_new and c.status <> 'paga';
    update ag_cobrancas c set tipo = 'avulsa',
           descricao = coalesce(c.descricao, 'Mensalidade de ' || to_char(c.competencia, 'MM/YYYY') || ' (contrato anterior)')
     where c.barbearia_id = b and c.assinante_chave = v_new and c.tipo = 'mensalidade' and c.status = 'paga'
       and c.competencia >= ag_mes(coalesce(v_desde, ag_hoje()));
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
  if a.status = 'cancelado' and v_st <> 'cancelado' and not a.excluido then   -- 044: contrato novo não herda o antigo
    perform ag_cob_pular(b, v_new, a.cancelado_em, ag_hoje() - 1, 'Contrato encerrado'); end if;
  -- 044: encerrado sai da lista (se o cliente voltar, é um contrato novo)
  if v_st = 'cancelado' and a.id is not null and not a.excluido
     and coalesce((select g.clube_encerrar_exclui from ag_config g where g.barbearia_id = b), true) then
    v_saiu := ag_assin_sair(b, v_new);
  end if;
  perform ag_cliente_upsert(b, v_nome, d->>'telefone');
  return jsonb_build_object('ok', true, 'chave', v_new, 'saiu', v_saiu);
end; $$;

-- ---------------------------------------------------------------- 5. cobranças: de quem saiu, o que foi pago continua contando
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
           coalesce(s.valor, p.preco, 0)::numeric(10,2) val, s.cobranca cob, s.excluido exc
      from ag_assinantes s left join ag_planos p on p.id = s.plano_id
     -- 044: o contrato que saiu ou foi excluído entra só para o que ele já pagou continuar contando
     where s.barbearia_id = b and (p_chave is null or s.telefone_chave = p_chave)
  ), v as (
    select a.*, k.k,
           (date_trunc('month', a.desde::timestamp) + make_interval(months => k.k * a.passo))::date comp,
           ag_cob_venc(a.desde, a.dia, a.passo, k.k, a.imp) venc
      from a cross join lateral generate_series(
             greatest(0, ceil((ag_midx(p_de) - ag_midx(a.desde))::numeric / a.passo)::int),
             floor((ag_midx(p_ate) - ag_midx(a.desde))::numeric / a.passo)::int) k(k)
     where not a.exc and (a.qtd is null or k.k < a.qtd)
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
     and (not a.exc or c.status = 'paga')            -- 044: de quem saiu, só o que foi pago
$$;

-- ---------------------------------------------------------------- 6. panorama do clube: quem saiu continua contando como encerrado
create or replace function ag_x_clube_resumo(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  v_hoje date := ag_hoje(); v_agora timestamp := ag_agora();
  v_de date := coalesce(ag_cob_data(d->>'de'), ag_mes(ag_hoje()));
  v_ate date := coalesce(ag_cob_data(d->>'ate'), (ag_mes(ag_hoje()) + interval '1 month' - interval '1 day')::date);
  v_cob jsonb; v_uso jsonb; v_serv jsonb; v_pan jsonb; v_cont jsonb;
  v_receb numeric; v_prev numeric; v_min numeric; v_venc int; v_fim date; v_ini date; v_base date;
  v_cp jsonb; v_mint numeric; v_att int; v_planilha boolean := false;
begin
  if v_ate < v_de or v_ate - v_de > 731 then return jsonb_build_object('ok',false,'motivo','periodo'); end if;

  -- 1) cobranças com vencimento no período
  select jsonb_build_object(
      'total',      jsonb_build_object('qtd', count(*) filter (where c.status <> 'cancelada'), 'valor', coalesce(sum(c.valor) filter (where c.status <> 'cancelada'), 0)),
      'recebidos',  jsonb_build_object('qtd', count(*) filter (where c.status = 'paga'),      'valor', coalesce(sum(c.valor) filter (where c.status = 'paga'), 0)),
      'a_receber',  jsonb_build_object('qtd', count(*) filter (where c.status = 'aberta'),    'valor', coalesce(sum(c.valor) filter (where c.status = 'aberta'), 0)),
      'vencidos',   jsonb_build_object('qtd', count(*) filter (where c.status = 'vencida'),   'valor', coalesce(sum(c.valor) filter (where c.status = 'vencida'), 0)),
      'externas',   jsonb_build_object('qtd', count(*) filter (where c.status = 'externa'),   'valor', coalesce(sum(c.valor) filter (where c.status = 'externa'), 0)),
      'novos',      jsonb_build_object('qtd', count(*) filter (where c.primeira and c.status <> 'cancelada'),
                                       'valor', coalesce(sum(c.valor) filter (where c.primeira and c.status <> 'cancelada'), 0)),
      'canceladas', jsonb_build_object('qtd', count(*) filter (where c.status = 'cancelada'), 'valor', coalesce(sum(c.valor) filter (where c.status = 'cancelada'), 0)))
    into v_cob from ag_cob_ciclos(b, v_de, v_ate) c;
  v_prev := (v_cob->'total'->>'valor')::numeric;

  -- 2) uso do clube: horas atendidas (mesma regra do relatório), atendimentos, clientes, retorno médio
  with g as (
    select g.id, g.cliente_chave ch, g.data, sum(i.duracao_min) mins
      from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
     where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube and g.imp_mes_id is null
       and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
     group by g.id, g.cliente_chave, g.data
  ), gap as (
    select x.data - lag(x.data) over (partition by x.ch order by x.data) dias from (select distinct ch, data from g) x
  )
  select jsonb_build_object('minutos', coalesce(sum(g.mins), 0), 'atendimentos', count(*), 'clientes', count(distinct g.ch),
           'retorno_dias', (select round(avg(gap.dias)::numeric, 1) from gap where gap.dias is not null))
    into v_uso from g;
  v_min := (v_uso->>'minutos')::numeric;
  -- 033: o valor-hora é o do relatório: valor do clube (sem contar em dobro o que veio do Agenda Serviço)
  -- ÷ horas de clube de todas as comandas do período, inclusive as levadas do Agenda Serviço
  v_cp := ag_clube_pool(b, v_de, v_ate);
  v_receb := (v_cp->>'registrado')::numeric;
  select coalesce(sum(i.duracao_min), 0), count(distinct g.id) into v_mint, v_att
    from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
   where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube
     and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora));
  v_uso := v_uso || jsonb_build_object(
    'recebido', v_receb, 'previsto', v_prev,
    'coberto', (v_cp->>'coberto')::numeric, 'agenda_servico', (v_cp->>'agenda_servico')::numeric,
    'valor_clube', (v_cp->>'valor')::numeric, 'minutos_total', v_mint, 'atendimentos_total', v_att,
    'valor_hora', case when v_mint > 0 then round((v_cp->>'valor')::numeric / (v_mint / 60.0), 2) else 0 end,
    'valor_hora_previsto', case when v_mint > 0 then round(v_prev / (v_mint / 60.0), 2) else 0 end,
    'frequencia', case when (v_uso->>'clientes')::int > 0 then round((v_uso->>'atendimentos')::numeric / (v_uso->>'clientes')::int, 1) else 0 end,
    'marcados', (select count(distinct g.id) from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
                  where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube and g.imp_mes_id is null
                    and g.status = 'confirmado' and (g.data + g.fim) > v_agora));

  -- 3) serviços do clube usados no período
  select coalesce(jsonb_agg(jsonb_build_object('nome', z.nome, 'qtd', z.n, 'minutos', z.m) order by z.n desc, z.nome), '[]'::jsonb)
    into v_serv
    from (select i.nome, count(*) n, sum(i.duracao_min) m
            from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
           where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube   -- 033: com as do Agenda Serviço
             and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
           group by i.nome) z;

  -- 4) panorama dos 12 meses até o fim do período (no máximo até este mês)
  v_fim := least(ag_mes(v_ate), ag_mes(v_hoje));
  v_ini := (v_fim - interval '11 months')::date;
  -- antes da 1ª importação da lista, o sistema não sabia de todos os assinantes: esses meses ficam sem total
  -- 033: com contrato vindo da planilha do Agenda Serviço, o total só é conhecido a partir da data da planilha
  -- (o início do contrato pode ser mais antigo, mas quem saiu antes da planilha não está na lista)
  select min(l.posicao) into v_base
    from ag_assinantes s join ag_imp_assin_lotes l on l.id = s.imp_lote and l.barbearia_id = b
   where s.barbearia_id = b and not s.excluido;
  v_planilha := v_base is not null;
  if v_base is null then
    select coalesce(min(coalesce(s.desde, v_hoje)) filter (where s.importado), min(coalesce(s.desde, v_hoje))) into v_base
      from ag_assinantes s where s.barbearia_id = b and not s.excluido;
  end if;
  with m as (
    select gs::date ini, least((gs + interval '1 month' - interval '1 day')::date, v_hoje) fim
      from generate_series(v_ini::timestamp, v_fim::timestamp, interval '1 month') gs
  ), s as (
    select s.telefone_chave ch, coalesce(s.desde, v_hoje) desde, s.cancelado_em ce, s.status st, s.importado imp
      from ag_assinantes s where s.barbearia_id = b
       and (not s.excluido or s.saiu_em is not null)   -- 044: quem encerrou e saiu da lista continua contando
  ), cb as (
    select c.chave, c.vencimento, c.status, c.pago_em
      from ag_cob_ciclos(b, (v_ini - interval '2 months')::date, v_hoje) c
     where c.status <> 'cancelada' and (c.cobranca = 'manual' or c.tipo = 'avulsa')
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'mes', m.ini,
      'ativos', case when v_base is null or m.fim < v_base then null
                     else (select count(*) from s where s.desde <= m.fim and (s.ce is null or s.ce > m.fim)) end,
      'novos', (select count(*) from s where not s.imp and s.desde between m.ini and m.fim),
      'encerrados', (select count(*) from s where s.st = 'cancelado' and s.ce between m.ini and m.fim),
      'inadimplentes', (select count(distinct cb.chave) from cb where cb.vencimento < m.fim
                          and (cb.status <> 'paga' or cb.pago_em > m.fim))) order by m.ini), '[]'::jsonb)
    into v_pan from m;

  -- aviso: cobranças manuais vencidas (até 400 dias)
  select count(*) into v_venc from ag_cob_ciclos(b, v_hoje - 400, v_hoje - 1) c where c.status = 'vencida';

  select jsonb_build_object(
      'ativos', count(*) filter (where s.status = 'ativo'),
      'inadimplentes', count(*) filter (where s.status = 'inadimplente'),
      'pausados', count(*) filter (where s.status = 'pausado'),
      'cancelados', count(*) filter (where s.status = 'cancelado'),
      'manual', count(*) filter (where s.status <> 'cancelado' and s.cobranca = 'manual'),
      'agenda_servico', count(*) filter (where s.status <> 'cancelado' and s.cobranca = 'agenda_servico'),
      'mensal', coalesce(sum(coalesce(s.valor, p.preco)) filter (where s.status = 'ativo' and s.recorrencia = 'mensal'), 0))
    into v_cont from ag_assinantes s left join ag_planos p on p.id = s.plano_id where s.barbearia_id = b and not s.excluido;

  return jsonb_build_object('ok', true, 'de', v_de, 'ate', v_ate, 'hoje', v_hoje,
    'cobrancas', v_cob, 'uso', v_uso, 'servicos', v_serv, 'panorama', v_pan, 'vencidas', v_venc, 'contratos', v_cont,
    'panorama_base', v_base, 'panorama_planilha', v_planilha);   -- 033
end; $$;

-- ---------------------------------------------------------------- 7. a opção nas Configurações
create or replace function ag_x_config_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_link text := nullif(btrim(coalesce(d->>'clube_link_pagamento','')),'');
  v_ig text := nullif(btrim(coalesce(d->>'instagram','')),'');
  v_wa text := nullif(btrim(coalesce(d->>'whatsapp','')),'');
  v_ptipo text; v_pix text;
begin
  if v_link is not null and ag_link_ok(v_link) is null then
    return jsonb_build_object('ok',false,'motivo','link'); end if;
  if v_ig is not null and ag_instagram_ok(v_ig) is null then
    return jsonb_build_object('ok',false,'motivo','instagram'); end if;
  if v_wa is not null and ag_whatsapp_ok(v_wa) is null then
    return jsonb_build_object('ok',false,'motivo','whatsapp'); end if;
  if d ? 'clube_limite_por' and coalesce(d->>'clube_limite_por', '') not in ('pessoa', 'plano') then
    return jsonb_build_object('ok',false,'motivo','clube_limite_por'); end if;
  if d ? 'receber_mandar' and coalesce(d->>'receber_mandar', '') not in ('link', 'pix', 'os_dois') then
    return jsonb_build_object('ok',false,'motivo','receber_mandar'); end if;
  -- 042: desconto geral dos membros do clube nos produtos (0 a 100)
  if d ? 'clube_desc_produtos' and ag_pct_ok(d->>'clube_desc_produtos') is null then
    return jsonb_build_object('ok',false,'motivo','desconto'); end if;
  if d ? 'credito_dias' and coalesce(ag_int(d->>'credito_dias'), 0) not between 1 and 365 then
    return jsonb_build_object('ok',false,'motivo','credito_dias'); end if;
  v_ptipo := case when d ? 'receber_pix_tipo' then nullif(d->>'receber_pix_tipo', '')
                  else (select receber_pix_tipo from ag_config where barbearia_id = b) end;
  if v_ptipo is not null and v_ptipo not in ('cpf', 'cnpj', 'celular', 'email', 'aleatoria') then
    return jsonb_build_object('ok',false,'motivo','pix_tipo'); end if;
  if d ? 'receber_pix_chave' or d ? 'receber_pix_tipo' then
    v_pix := nullif(btrim(coalesce(case when d ? 'receber_pix_chave' then d->>'receber_pix_chave'
               else (select receber_pix_chave from ag_config where barbearia_id = b) end, '')), '');
    if v_pix is not null then
      v_pix := ag_pix_chave_ok(v_ptipo, v_pix);
      if v_pix is null then return jsonb_build_object('ok',false,'motivo','pix_chave'); end if;
    end if;
  end if;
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
    atraso_carencia = least(greatest(coalesce(nullif(d->>'atraso_carencia','')::int, atraso_carencia), 0), 30),
    instagram = case when d ? 'instagram' then ag_instagram_ok(v_ig) else instagram end,
    whatsapp = case when d ? 'whatsapp' then ag_whatsapp_ok(v_wa) else whatsapp end,
    desconto_clube_atraso = coalesce((d->>'desconto_clube_atraso')::boolean, desconto_clube_atraso),
    credito_ativo = coalesce((d->>'credito_ativo')::boolean, credito_ativo),
    credito_dias = coalesce(ag_int(d->>'credito_dias'), credito_dias),
    clube_limite_por = coalesce(nullif(d->>'clube_limite_por', ''), clube_limite_por),
    clube_um_servico = coalesce((d->>'clube_um_servico')::boolean, clube_um_servico),
    receber_pix_tipo = case when d ? 'receber_pix_tipo' then v_ptipo else receber_pix_tipo end,
    receber_pix_chave = case when d ? 'receber_pix_chave' or d ? 'receber_pix_tipo' then v_pix else receber_pix_chave end,
    receber_pix_nome = case when d ? 'receber_pix_nome'
                         then left(nullif(btrim(coalesce(d->>'receber_pix_nome', '')), ''), 25) else receber_pix_nome end,
    receber_pix_cidade = case when d ? 'receber_pix_cidade'
                           then left(nullif(btrim(coalesce(d->>'receber_pix_cidade', '')), ''), 15) else receber_pix_cidade end,
    receber_texto = case when d ? 'receber_texto'
                      then left(nullif(btrim(coalesce(d->>'receber_texto', '')), ''), 1500) else receber_texto end,
    receber_mandar = coalesce(nullif(d->>'receber_mandar', ''), receber_mandar),
    agendar_sem_telefone = coalesce((d->>'agendar_sem_telefone')::boolean, agendar_sem_telefone),
    clube_encerrar_exclui = coalesce((d->>'clube_encerrar_exclui')::boolean, clube_encerrar_exclui),
    clube_desc_produtos = case when d ? 'clube_desc_produtos' then ag_pct_ok(d->>'clube_desc_produtos') else clube_desc_produtos end,
    atualizado_em = now()
  where barbearia_id = b;
  return jsonb_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- 8. a ação nova no painel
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
    when 'assinantes_tirar'       then return ag_x_assinantes_tirar(b, d);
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
  -- 044: tirar da lista os contratos encerrados (como encerrar ou excluir um contrato: Clube)
  if p_acao = 'assinantes_tirar' then return coalesce(ag_pode(u, 'clube'), false); end if;
  return false;
end; $$;

-- ---------------------------------------------------------------- permissões
-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
revoke all on function ag_assin_sair(uuid, text), ag_assin_volta(), ag_x_assinantes_tirar(uuid, jsonb)
  from public, anon, authenticated;
