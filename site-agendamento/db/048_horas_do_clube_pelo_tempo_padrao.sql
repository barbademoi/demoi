-- ============================================================================
-- 048: HORAS DO CLUBE PELO TEMPO PADRÃO DO SERVIÇO (IGUAL AO AGENDA SERVIÇO)
--
-- Até aqui as horas de clube somavam o tempo que cada item ocupou na agenda: o tempo do
-- profissional para aquele serviço, quando ele tem um tempo próprio. No Agenda Serviço a conta é
-- outra: cada serviço do clube vale o tempo padrão do serviço, igual para todos os profissionais.
-- Com isso, quem tem tempo próprio maior ficava com uma parte maior do valor do clube aqui do que lá.
--
-- Além disso, o relatório do Agenda Serviço traz uma linha "assinatura" sem nome de serviço quando a
-- mensalidade é paga na barbearia. A 032 trouxe essas linhas como "Serviço do clube" de 30 minutos.
-- Elas não são atendimento e, lá, não contam nas horas.
--
-- A escolha fica em Configurações › Clube:
--   'padrao' (padrão): tempo padrão do serviço, e as linhas "assinatura" sem nome ficam de fora
--                      das horas, dos atendimentos e dos serviços usados
--   'barbeiro': como era antes desta migração (o tempo de cada item, com essas linhas)
-- Vale para o Relatório (horas, valor-hora e a parte de cada profissional), a tela do Clube, a ficha
-- do assinante e a divisão do valor do clube nos meses que vieram do relatório do Agenda Serviço.
-- Serviço que não está no cadastro continua com o tempo gravado no item. O tempo padrão é o do
-- cadastro de hoje: mudar o tempo padrão de um serviço do clube muda a conta dos meses anteriores.
-- Nenhum dado muda: agenda, comandas e durações ficam como estão. Nenhuma mensagem é enviada.
-- ============================================================================

-- ---------------------------------------------------------------- 1. a escolha
alter table ag_config add column if not exists clube_horas_por text not null default 'padrao';
do $$ begin
  if not exists(select 1 from pg_constraint where conname = 'ag_config_clube_horas_por') then
    alter table ag_config add constraint ag_config_clube_horas_por
      check (clube_horas_por in ('padrao', 'barbeiro'));
  end if;
end $$;

-- ---------------------------------------------------------------- 2. as contas
-- a barbearia conta as horas do clube pelo tempo padrão do serviço?
create or replace function ag_clube_horas_padrao(b uuid) returns boolean
language sql stable set search_path = public as $$
  select coalesce((select c.clube_horas_por from ag_config c where c.barbearia_id = b), 'padrao') = 'padrao'
$$;

-- minutos de clube de um item: o tempo padrão do serviço (p_servico) ou o tempo do item (p_item).
-- Item que não ocupa tempo continua sem tempo; serviço fora do cadastro fica com o tempo do item.
create or replace function ag_clube_min(p_padrao boolean, p_item int, p_servico int) returns int
language sql immutable set search_path = public as $$
  select case when not coalesce(p_padrao, false) then p_item
              when coalesce(p_item, 0) = 0 then 0
              when p_servico is not null then p_servico
              else p_item end
$$;

-- a linha "assinatura" sem nome de serviço que veio do relatório do Agenda Serviço (032): é a
-- mensalidade paga na barbearia, não um atendimento
create or replace function ag_clube_sem_nome(p_imp_mes uuid, p_servico uuid, p_nome text) returns boolean
language sql immutable set search_path = public as $$
  select p_imp_mes is not null and p_servico is null and p_nome = 'Serviço do clube'
$$;

-- ---------------------------------------------------------------- 3. meses que vieram do relatório do Agenda Serviço
-- O valor do clube do mês (página 1 do relatório) entra proporcional às horas de clube do período.
-- 048: as horas seguem a escolha. Com 'barbeiro' a conta é a mesma de antes (o total do mês é o
-- gravado quando as comandas foram para a agenda).
create or replace function ag_imp_clube_periodo(b uuid, p_de date, p_ate date) returns numeric
language sql stable set search_path = public as $$
  with p as (select ag_clube_horas_padrao(b) pad)
  select coalesce(round(sum(case when x.tot > 0 then (m.agenda_resumo->>'clube_pool')::numeric * x.mins / x.tot else 0 end), 2), 0)
    from ag_imp_meses m
    cross join p
    cross join lateral (
      select coalesce(sum(z.mn) filter (where z.data between p_de and p_ate), 0) mins,
             case when p.pad then coalesce(sum(z.mn), 0) else (m.agenda_resumo->>'clube_min')::numeric end tot
        from (select g.data, ag_clube_min(p.pad, i.duracao_min, sv.duracao_min) mn
                from ag_agendamentos g
                join ag_agendamento_servicos i on i.agendamento_id = g.id
                left join ag_servicos sv on sv.id = i.servico_id
               where g.imp_mes_id = m.id and i.is_clube
                 and not (p.pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))) z) x
   where m.barbearia_id = b and m.na_agenda and m.inicio <= p_ate and m.fim >= p_de
     and ag_clube_mes_do_relatorio(b, m.fim)   -- 047
$$;

-- ---------------------------------------------------------------- 4. Relatório: horas, valor-hora e a parte de cada profissional
create or replace function ag_x_relatorio(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  v_de date := coalesce(nullif(d->>'de','')::date, date_trunc('month', ag_hoje())::date);
  v_ate date := coalesce(nullif(d->>'ate','')::date, ag_hoje());
  v_agora timestamp := ag_agora();
  v_reg numeric; v_as numeric; v_pool numeric; v_horas numeric; v_vh numeric; v_cp jsonb;
  v_serv numeric; v_prod numeric; v_taxas numeric; v_com numeric;
  v_tx_cl numeric; v_formas_cl jsonb;   -- 046: taxa das mensalidades do clube
  v_pad boolean := ag_clube_horas_padrao(b);   -- 048: horas do clube pelo tempo padrão do serviço
  v_barbs jsonb; v_formas jsonb; v_top jsonb; v_cont jsonb;
begin
  if v_ate < v_de then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  -- 032: as horas de clube das comandas do Agenda Serviço contam; o dinheiro do clube daquele mês
  -- (página 1 do relatório de lá) entra junto, proporcional às horas de clube do período.
  -- 033: recebimento lançado num dia que veio do Agenda Serviço já está nesse valor: não soma de novo
  v_cp := ag_clube_pool(b, v_de, v_ate);
  v_reg := (v_cp->>'registrado')::numeric;
  v_as := (v_cp->>'agenda_servico')::numeric;
  v_pool := coalesce(nullif(d->>'clube_recebido','')::numeric, (v_cp->>'valor')::numeric);

  -- 048: cada serviço do clube conta o tempo padrão do serviço (ou o do item, conforme a escolha)
  select coalesce(sum(ag_clube_min(v_pad, i.duracao_min, sv.duracao_min)),0) / 60.0 into v_horas
    from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
    left join ag_servicos sv on sv.id = i.servico_id
   where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube
     and not (v_pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))   -- 048
     and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora));
  v_vh := case when v_horas > 0 then v_pool / v_horas else 0 end;

  select coalesce(sum(i.valor_final),0) into v_serv
    from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
   where g.barbearia_id = b and g.data between v_de and v_ate and g.status = 'concluido' and not i.is_clube;
  select coalesce(sum(valor_final),0) into v_prod from ag_vendas_produtos where barbearia_id = b and data between v_de and v_ate;
  select coalesce(sum(taxa_valor),0) into v_taxas from ag_pagamentos where barbearia_id = b and data between v_de and v_ate;
  -- 047: a taxa das mensalidades conta na mesma data do valor do clube (vencimento ou pagamento)
  select coalesce(sum(x.taxa_valor),0) into v_tx_cl from ag_clube_receb_ref(b, v_de, v_ate) x;

  select coalesce(jsonb_agg(jsonb_build_object(
      'barbeiro_id', x.id, 'nome', coalesce(x.apelido, x.nome), 'ativo', x.ativo,
      'atendimentos', x.atend, 'servicos', x.serv, 'comissao_servicos', x.com_serv,
      'produtos', x.prod, 'comissao_produtos', x.com_prod,
      'horas_clube', round(x.horas, 2), 'fatia_clube', round(x.horas * v_vh, 2), 'pct_clube', x.pct_clube,
      'comissao_clube', round(x.horas * v_vh * x.pct_clube / 100, 2),
      'total_comissao', round(x.com_serv + x.com_prod + x.horas * v_vh * x.pct_clube / 100, 2))
      order by (x.serv + x.prod + x.horas * v_vh) desc, x.ordem), '[]'::jsonb) into v_barbs
  from (
    select br.id, br.nome, br.apelido, br.ativo, br.ordem, br.comissao_clube pct_clube,
      (select count(*) from ag_agendamentos g where g.barbeiro_id = br.id and g.data between v_de and v_ate
          and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))) atend,
      (select coalesce(sum(i.valor_final),0) from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and g.status = 'concluido' and not i.is_clube) serv,
      (select coalesce(sum(i.comissao_valor),0) from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and g.status = 'concluido' and not i.is_clube) com_serv,
      (select coalesce(sum(v.valor_final),0) from ag_vendas_produtos v where v.barbeiro_id = br.id and v.data between v_de and v_ate) prod,
      (select coalesce(sum(v.comissao_valor),0) from ag_vendas_produtos v where v.barbeiro_id = br.id and v.data between v_de and v_ate) com_prod,
      (select coalesce(sum(ag_clube_min(v_pad, i.duracao_min, sv.duracao_min)),0) / 60.0
         from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
         left join ag_servicos sv on sv.id = i.servico_id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and i.is_clube
            and not (v_pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))
            and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))) horas
      from ag_barbeiros br where br.barbearia_id = b
  ) x
  where x.ativo or x.atend > 0 or x.serv > 0 or x.prod > 0 or x.horas > 0;
  select coalesce(sum((e->>'total_comissao')::numeric),0) into v_com from jsonb_array_elements(v_barbs) e;

  select coalesce(jsonb_agg(jsonb_build_object('forma',z.forma_nome,'valor',z.v,'taxa',z.t,'liquido',z.v - z.t,'qtd',z.n)
         order by z.v desc), '[]'::jsonb) into v_formas
    from (select forma_nome, sum(valor) v, sum(taxa_valor) t, count(*) n from ag_pagamentos
           where barbearia_id = b and data between v_de and v_ate group by forma_nome) z;
  -- 046: mensalidades e outros recebimentos do clube do período, por forma de pagamento (047: mesma data do valor)
  select coalesce(jsonb_agg(jsonb_build_object('forma',z.forma,'valor',z.v,'taxa',z.t,'liquido',z.v - z.t,'qtd',z.n)
         order by z.v desc, z.forma), '[]'::jsonb) into v_formas_cl
    from (select coalesce(nullif(btrim(forma_nome), ''), 'Sem forma') forma, sum(valor) v, sum(taxa_valor) t, count(*) n
            from ag_clube_receb_ref(b, v_de, v_ate) group by 1) z;

  select coalesce(jsonb_agg(jsonb_build_object('nome',z.nome,'qtd',z.n,'valor',z.v,'clube',z.cl) order by z.n desc, z.v desc), '[]'::jsonb)
    into v_top
    from (select i.nome, count(*) n, coalesce(sum(i.valor_final),0) v, bool_or(i.is_clube) cl
            from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
           where g.barbearia_id = b and g.data between v_de and v_ate
             and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
           group by i.nome order by count(*) desc limit 15) z;

  select jsonb_build_object(
     'total', count(*),
     'concluidos', count(*) filter (where g.status = 'concluido'),
     'confirmados', count(*) filter (where g.status = 'confirmado'),
     'cancelados', count(*) filter (where g.status = 'cancelado'),
     'faltas', count(*) filter (where g.status = 'nao_compareceu'),
     'pelo_site', count(*) filter (where g.origem = 'site'),
     'pelo_painel', count(*) filter (where g.origem = 'painel'),
     'do_agenda_servico', count(*) filter (where g.origem = 'agenda_servico'),
     'clube', count(*) filter (where g.is_clube and g.status in ('confirmado','concluido')),
     'fila', (select count(*) from ag_fila_espera f where f.barbearia_id = b
                and (f.criado_em at time zone 'America/Sao_Paulo')::date between v_de and v_ate),
     'novos_clientes', (select count(*) from ag_clientes cl where cl.barbearia_id = b
                and cl.lista_id is null   -- 045: quem veio da lista do Agenda Serviço não é cliente novo
                and (cl.criado_em at time zone 'America/Sao_Paulo')::date between v_de and v_ate))
    into v_cont from ag_agendamentos g where g.barbearia_id = b and g.data between v_de and v_ate;

  return jsonb_build_object('ok', true, 'de', v_de, 'ate', v_ate,
    'bruto', v_serv + v_prod + v_pool, 'servicos', v_serv, 'produtos', v_prod,
    'clube', jsonb_build_object('registrado', v_reg, 'coberto', (v_cp->>'coberto')::numeric, 'agenda_servico', v_as, 'usado', v_pool, 'horas', round(v_horas, 2), 'valor_hora', round(v_vh, 2)),
    'taxas', v_taxas + v_tx_cl, 'taxas_comandas', v_taxas, 'taxas_clube', v_tx_cl,
    'comissoes', v_com, 'casa', v_serv + v_prod + v_pool - v_com - v_taxas - v_tx_cl,
    'barbeiros', v_barbs, 'formas', v_formas, 'formas_clube', v_formas_cl, 'top_servicos', v_top, 'contagem', v_cont,
    'desconta_taxa', (select comissao_desconta_taxa from ag_config where barbearia_id = b),
    'clube_valor_por', (select clube_valor_por from ag_config where barbearia_id = b),   -- 047
    'clube_horas_por', case when v_pad then 'padrao' else 'barbeiro' end);   -- 048
end; $$;

-- ---------------------------------------------------------------- 5. tela do Clube: horas, atendimentos e serviços usados
create or replace function ag_x_clube_resumo(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  v_hoje date := ag_hoje(); v_agora timestamp := ag_agora();
  v_de date := coalesce(ag_cob_data(d->>'de'), ag_mes(ag_hoje()));
  v_ate date := coalesce(ag_cob_data(d->>'ate'), (ag_mes(ag_hoje()) + interval '1 month' - interval '1 day')::date);
  v_cob jsonb; v_uso jsonb; v_serv jsonb; v_pan jsonb; v_cont jsonb;
  v_receb numeric; v_prev numeric; v_min numeric; v_venc int; v_fim date; v_ini date; v_base date;
  v_cp jsonb; v_mint numeric; v_att int; v_planilha boolean := false;
  v_pad boolean := ag_clube_horas_padrao(b);   -- 048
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
    select g.id, g.cliente_chave ch, g.data, sum(ag_clube_min(v_pad, i.duracao_min, sv.duracao_min)) mins   -- 048
      from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
      left join ag_servicos sv on sv.id = i.servico_id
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
  -- 048: tempo padrão do serviço (ou o do item); as linhas "assinatura" sem nome do relatório não são atendimento
  select coalesce(sum(ag_clube_min(v_pad, i.duracao_min, sv.duracao_min)), 0), count(distinct g.id) into v_mint, v_att
    from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
    left join ag_servicos sv on sv.id = i.servico_id
   where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube
     and not (v_pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))   -- 048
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
    from (select i.nome, count(*) n, sum(ag_clube_min(v_pad, i.duracao_min, sv.duracao_min)) m
            from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
            left join ag_servicos sv on sv.id = i.servico_id
           where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube   -- 033: com as do Agenda Serviço
             and not (v_pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))   -- 048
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
    'panorama_base', v_base, 'panorama_planilha', v_planilha,   -- 033
    'clube_horas_por', case when v_pad then 'padrao' else 'barbeiro' end);   -- 048
end; $$;

-- ---------------------------------------------------------------- 6. ficha do assinante
create or replace function ag_x_assinante(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_ch text := nullif(d->>'chave',''); a record; v_chs text[]; v_hoje date := ag_hoje(); v_agora timestamp := ag_agora();
  v_de date := coalesce(ag_cob_data(d->>'de'), ag_mes(ag_hoje()));
  v_ate date := coalesce(ag_cob_data(d->>'ate'), (ag_mes(ag_hoje()) + interval '1 month' - interval '1 day')::date);
  v_uso jsonb; v_serv jsonb; v_cob jsonb; v_at jsonb; v_receb numeric; v_prev numeric; v_min numeric; v_feitas int;
  v_pad boolean := ag_clube_horas_padrao(b);   -- 048
begin
  if v_ate < v_de or v_ate - v_de > 731 then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  select s.*, coalesce(p.nome, s.plano) plano_nome, p.preco plano_preco into a
    from ag_assinantes s left join ag_planos p on p.id = s.plano_id
   where s.barbearia_id = b and s.telefone_chave = v_ch and not s.excluido;
  if not found then return jsonb_build_object('ok',false,'motivo','assinante'); end if;
  v_chs := ag_chaves_plano(b, v_ch);

  with g as (
    select g.id, g.data, sum(ag_clube_min(v_pad, i.duracao_min, sv.duracao_min)) mins   -- 048
      from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
      left join ag_servicos sv on sv.id = i.servico_id
     where g.barbearia_id = b and g.cliente_chave = any(v_chs) and g.data between v_de and v_ate and i.is_clube
       and not (v_pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))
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
             and not (v_pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))   -- 048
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

-- ---------------------------------------------------------------- 7. Configurações guarda a escolha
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
  -- 047: valor do clube de cada período: pelo vencimento (igual ao Agenda Serviço) ou pelo pagamento
  if d ? 'clube_valor_por' and coalesce(d->>'clube_valor_por', '') not in ('vencimento', 'pagamento') then
    return jsonb_build_object('ok',false,'motivo','clube_valor_por'); end if;
  -- 048: horas do clube: pelo tempo padrão do serviço (igual ao Agenda Serviço) ou pelo tempo de cada item
  if d ? 'clube_horas_por' and coalesce(d->>'clube_horas_por', '') not in ('padrao', 'barbeiro') then
    return jsonb_build_object('ok',false,'motivo','clube_horas_por'); end if;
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
    clube_valor_por = coalesce(nullif(d->>'clube_valor_por', ''), clube_valor_por),
    clube_horas_por = coalesce(nullif(d->>'clube_horas_por', ''), clube_horas_por),
    clube_desc_produtos = case when d ? 'clube_desc_produtos' then ag_pct_ok(d->>'clube_desc_produtos') else clube_desc_produtos end,
    atualizado_em = now()
  where barbearia_id = b;
  return jsonb_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- permissões
-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
revoke all on function ag_clube_horas_padrao(uuid), ag_clube_min(boolean, int, int), ag_clube_sem_nome(uuid, uuid, text)
  from public, anon, authenticated;
