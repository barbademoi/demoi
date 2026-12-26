-- ============================================================================
-- 050: NOS MESES FECHADOS DO RELATÓRIO, A PARTE DE CADA PROFISSIONAL É A DO RELATÓRIO
--
-- Nos meses que vieram do relatório do Agenda Serviço e já estão fechados (antes da primeira lista de
-- assinantes), o valor do clube do mês já era o do relatório de lá. A divisão entre os profissionais, porém,
-- era refeita pelas horas contadas no painel, e a parte de cada um ficava alguns reais diferente da coluna
-- "Assinaturas" do relatório.
--
-- Agora, quando o período do Relatório cobre um desses meses inteiro, a parte de cada profissional nesse mês
-- é a que está no relatório de lá. O que sobra do valor do clube do período (outros meses, dias fora desses
-- meses, pagamento online lançado aqui) continua dividido pelas horas, só com as horas de fora desses meses.
--
-- Fica como antes (tudo pelas horas):
--   - período que pega só um pedaço do mês;
--   - mês que ainda não fechou (o do relatório parcial, depois da lista de assinantes);
--   - quando o dono digita o valor do clube no Relatório;
--   - quando a soma das partes do relatório não fecha com o valor do clube do mês (por exemplo, um
--     profissional que entrou no cadastro depois que o mês foi levado para a agenda);
--   - quando a opção em Configurações › Clube está em "Pelas horas do painel".
--
-- As horas e o valor-hora mostrados no Relatório continuam os mesmos. A comissão do clube continua sendo a
-- parte do profissional vezes o percentual do cadastro.
-- Só mexe em ag_*. Pode rodar de novo. Nenhum dado muda e nenhuma mensagem é enviada.
-- ============================================================================

-- ---------------------------------------------------------------- 1. a escolha
alter table ag_config add column if not exists clube_partes_por text not null default 'relatorio';
do $$ begin
  if not exists(select 1 from pg_constraint where conname = 'ag_config_clube_partes_por') then
    alter table ag_config add constraint ag_config_clube_partes_por
      check (clube_partes_por in ('relatorio', 'horas'));
  end if;
end $$;

-- ---------------------------------------------------------------- 2. os meses que valem pelo relatório
-- Meses do relatório de lá que estão inteiros dentro do período, já fechados, e cujas partes (coluna
-- "Assinaturas" de quem está no cadastro) fecham com o valor do clube que o mês põe no período.
create or replace function ag_imp_partes_meses(b uuid, p_de date, p_ate date) returns uuid[]
language sql stable set search_path = public as $$
  select coalesce(array_agg(m.id order by m.mes), '{}'::uuid[])
    from ag_imp_meses m
   where m.barbearia_id = b and m.na_agenda and m.inicio >= p_de and m.fim <= p_ate
     and ag_clube_mes_do_relatorio(b, m.fim)
     and coalesce((select c.clube_partes_por from ag_config c where c.barbearia_id = b), 'relatorio') = 'relatorio'
     and (select coalesce(sum(r.assinaturas), 0) from ag_imp_resumo r
           where r.mes_id = m.id and ag_imp_barbeiro(b, r.profissional) is not null)
         = ag_imp_clube_periodo(b, m.inicio, m.fim)
$$;

-- ---------------------------------------------------------------- 3. a parte de cada profissional nesses meses
create or replace function ag_imp_partes(b uuid, p_meses uuid[]) returns table(barbeiro_id uuid, valor numeric)
language sql stable set search_path = public as $$
  select z.bid, sum(z.v)
    from (select ag_imp_barbeiro(b, r.profissional) bid, r.assinaturas v
            from ag_imp_resumo r join ag_imp_meses m on m.id = r.mes_id
           where m.barbearia_id = b and r.mes_id = any(p_meses)) z
   where z.bid is not null
   group by z.bid
$$;

-- ---------------------------------------------------------------- 4. Relatório: a parte de cada profissional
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
  -- 050: meses fechados do relatório de lá, inteiros no período: a parte de cada profissional é a do relatório
  v_meses uuid[] := '{}'; v_partes jsonb := '{}'; v_ex numeric := 0; v_horas_r numeric; v_vh_r numeric; v_tot boolean := false;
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

  -- 050: nos meses fechados que vieram do relatório do Agenda Serviço e estão inteiros no período, a parte de
  -- cada profissional é a do relatório de lá; o resto do valor do clube é dividido pelas horas de fora desses meses
  v_horas_r := v_horas; v_vh_r := v_vh;
  if nullif(d->>'clube_recebido','') is null then v_meses := ag_imp_partes_meses(b, v_de, v_ate); end if;
  if cardinality(v_meses) > 0 then
    select coalesce(jsonb_object_agg(x.barbeiro_id::text, x.valor), '{}'::jsonb), coalesce(sum(x.valor), 0)
      into v_partes, v_ex from ag_imp_partes(b, v_meses) x;
    if v_pool - v_ex < -0.005 then   -- não fecha com o valor do período: fica tudo pelas horas
      v_meses := '{}'; v_partes := '{}'; v_ex := 0;
    else
      select coalesce(sum(ag_clube_min(v_pad, i.duracao_min, sv.duracao_min)),0) / 60.0 into v_horas_r
        from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
        left join ag_servicos sv on sv.id = i.servico_id
       where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube
         and not (v_pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))
         and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
         and not exists(select 1 from ag_imp_meses m where m.id = any(v_meses) and g.data between m.inicio and m.fim);
      -- sem horas fora desses meses, o que sobrar (pagamento online lançado aqui) vai pelas horas do período todo
      v_tot := v_horas_r <= 0;
      v_vh_r := case when v_horas_r > 0 then (v_pool - v_ex) / v_horas_r
                     when v_horas > 0 then (v_pool - v_ex) / v_horas else 0 end;
    end if;
  end if;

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
      'horas_clube', round(x.horas, 2), 'fatia_clube', round(x.fatia, 2), 'pct_clube', x.pct_clube,
      'comissao_clube', round(x.fatia * x.pct_clube / 100, 2),
      'total_comissao', round(x.com_serv + x.com_prod + x.fatia * x.pct_clube / 100, 2))
      order by (x.serv + x.prod + x.fatia) desc, x.ordem), '[]'::jsonb) into v_barbs
  from (select y.*, y.ex + (case when v_tot then y.horas else y.horas - y.horas_m end) * v_vh_r fatia from (   -- 050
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
            and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))) horas,
      -- 050: a parte que vem do relatório de lá e as horas de clube dentro desses meses
      coalesce((v_partes->>br.id::text)::numeric, 0) ex,
      case when cardinality(v_meses) > 0 then
        (select coalesce(sum(ag_clube_min(v_pad, i.duracao_min, sv.duracao_min)),0) / 60.0
           from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
           left join ag_servicos sv on sv.id = i.servico_id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and i.is_clube
            and not (v_pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))
            and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
            and exists(select 1 from ag_imp_meses m where m.id = any(v_meses) and g.data between m.inicio and m.fim))
      else 0 end horas_m
      from ag_barbeiros br where br.barbearia_id = b
  ) y) x
  where x.ativo or x.atend > 0 or x.serv > 0 or x.prod > 0 or x.horas > 0 or x.ex > 0;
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
    'clube', jsonb_build_object('registrado', v_reg, 'coberto', (v_cp->>'coberto')::numeric, 'agenda_servico', v_as, 'usado', v_pool, 'horas', round(v_horas, 2), 'valor_hora', round(v_vh, 2),
                                 'partes_relatorio', cardinality(v_meses), 'partes_valor', v_ex),   -- 050
    'taxas', v_taxas + v_tx_cl, 'taxas_comandas', v_taxas, 'taxas_clube', v_tx_cl,
    'comissoes', v_com, 'casa', v_serv + v_prod + v_pool - v_com - v_taxas - v_tx_cl,
    'barbeiros', v_barbs, 'formas', v_formas, 'formas_clube', v_formas_cl, 'top_servicos', v_top, 'contagem', v_cont,
    'desconta_taxa', (select comissao_desconta_taxa from ag_config where barbearia_id = b),
    'clube_valor_por', (select clube_valor_por from ag_config where barbearia_id = b),   -- 047
    'clube_horas_por', case when v_pad then 'padrao' else 'barbeiro' end);   -- 048
end; $$;

-- ---------------------------------------------------------------- 5. Configurações guarda a escolha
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
  -- 050: a parte de cada profissional nos meses fechados do relatório: a do relatório de lá ou pelas horas
  if d ? 'clube_partes_por' and coalesce(d->>'clube_partes_por', '') not in ('relatorio', 'horas') then
    return jsonb_build_object('ok',false,'motivo','clube_partes_por'); end if;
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
    clube_partes_por = coalesce(nullif(d->>'clube_partes_por', ''), clube_partes_por),
    clube_desc_produtos = case when d ? 'clube_desc_produtos' then ag_pct_ok(d->>'clube_desc_produtos') else clube_desc_produtos end,
    atualizado_em = now()
  where barbearia_id = b;
  return jsonb_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- permissões
-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
revoke all on function ag_imp_partes_meses(uuid, date, date), ag_imp_partes(uuid, uuid[])
  from public, anon, authenticated;
