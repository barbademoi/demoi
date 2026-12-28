-- ============================================================================
-- 054: RELATÓRIO LIDO NO AGENDA SERVIÇO: PRODUTO COM O PREÇO NO NOME, VALOR DO CLUBE E CONFERÊNCIA
--
-- 1) Na tela Relatório de lá o produto vem com o preço no nome ("Pomada (R$ 30,00)"). A 053 comparava o nome inteiro,
--    não reconhecia o que já estava no painel e oferecia as vendas de novo. Agora compara sem o preço e sem a pontuação.
--    E só lança o que falta de verdade: o que for lançado de um profissional nunca passa da diferença entre o total
--    de produtos dele lá e o daqui.
-- 2) A comissão da venda lançada é a que o profissional tem no Relatório de lá, quando dá para calcular.
-- 3) Quando lá já entrou mais dinheiro do clube do que o lançado aqui, o Relatório desse mesmo período usa o valor
--    de lá e diz quanto falta lançar. Se aqui houver mais, a leitura é velha e continua fora de uso.
-- 4) A leitura guarda também as abas Total e Produtos: o Relatório mostra a conferência, profissional por
--    profissional (rel_as_conferir), e as horas do clube de lá.
-- 5) Nos meses fechados do relatório de lá (050), o total de comissão de cada profissional passa a ser o de lá.
--    Lá, o plano PAC e alguns serviços não pagam comissão; aqui eles entravam na conta. O mesmo vale para a leitura
--    do próprio período, quando os serviços e os produtos do profissional são iguais aos de lá.
--
-- Só mexe em ag_*. Pode rodar de novo. Nenhuma mensagem é enviada. Nenhuma venda já lançada muda.
-- ============================================================================
alter table ag_rel_as add column if not exists total jsonb not null default '[]'::jsonb;       -- [{nome, servicos, produtos, clube, comissoes}]
alter table ag_rel_as add column if not exists produtos jsonb not null default '[]'::jsonb;    -- [{nome, produto, qtd, valor}]
alter table ag_rel_as add column if not exists casa numeric;                                   -- o clube na coluna "Casa" de lá (sem o arredondamento da soma)

-- "Pomada (R$ 30,00)" → "Pomada"
create or replace function ag_rel_as_limpo(p text) returns text
language sql immutable set search_path = public as $$
  select btrim(regexp_replace(coalesce(p, ''), '\s*\(\s*R\$[^)]*\)\s*$', '', 'i'))
$$;
-- para comparar: sem o preço, sem acento, sem pontuação
create or replace function ag_rel_as_chave(p text) returns text
language sql immutable set search_path = public as $$
  select btrim(regexp_replace(ag_imp_norm(ag_rel_as_limpo(p)), '[^a-z0-9]+', ' ', 'g'))
$$;

-- as vendas de produto do relatório de lá comparadas com as daqui, por profissional e produto.
-- Profissional com o mesmo total nos dois lados não aparece: as diferenças de centavos entre os produtos dele são rateio de desconto.
create or replace function ag_rel_as_produtos(b uuid, d jsonb)
returns table(chave text, barbeiro_id uuid, produto text, qtd_la int, valor_la numeric, qtd_aqui int, valor_aqui numeric, falta boolean, ok boolean)
language sql stable set search_path = public as $$
  with la as (
    select ag_imp_barbeiro(b, x->>'nome') bid, ag_rel_as_chave(x->>'produto') n, max(left(ag_rel_as_limpo(x->>'produto'), 120)) nome,
           sum(greatest(coalesce(ag_int(x->>'qtd'), 0), 0))::int q, sum(ag_as_num(x->>'valor')) v
      from jsonb_array_elements(coalesce(d->'produtos', '[]'::jsonb)) x
     where ag_rel_as_chave(x->>'produto') <> ''
     group by 1, 2
  ), aq as (
    select v.barbeiro_id bid, ag_rel_as_chave(v.nome) n, max(v.nome) nome, sum(v.qtd)::int q, sum(v.valor_final) v
      from ag_vendas_produtos v
     where v.barbearia_id = b and v.barbeiro_id is not null and v.data between ag_fut_dia(d->>'de') and ag_fut_dia(d->>'ate')
     group by 1, 2
  ), j as (
    select coalesce(la.bid, aq.bid) bid, coalesce(la.n, aq.n) n, coalesce(la.nome, aq.nome) nome,
           coalesce(la.q, 0) ql, coalesce(la.v, 0) vl, coalesce(aq.q, 0) qa, coalesce(aq.v, 0) va
      from (select * from la where la.bid is not null) la full join aq on aq.bid = la.bid and aq.n = la.n
  ), k as (
    select j.*, (j.ql > j.qa and j.vl - j.va > 0.004) falta, sum(j.vl - j.va) over (partition by j.bid) dif from j
  ), m as (
    select k.*, coalesce(sum(k.vl - k.va) filter (where k.falta) over (partition by k.bid), 0) soma from k
     where k.ql <> k.qa or abs(k.vl - k.va) > 0.004
  )
  -- só pode ser lançada quando tudo o que falta do profissional cabe na diferença do total dele
  select m.bid::text || '|' || m.n, m.bid, m.nome, m.ql, m.vl, m.qa, m.va, m.falta, m.falta and m.soma <= m.dif + 1
    from m
   where abs(m.dif) > 0.05
     and jsonb_typeof(d->'produtos') = 'array' and (jsonb_array_length(d->'produtos') > 0 or coalesce((d->'tem'->>'produtos')::boolean, false))
$$;

-- a comissão de produto (%) do profissional no relatório de lá: o total das comissões menos a do clube e a dos serviços.
-- null quando as abas não vieram ou a conta não dá um percentual redondo
create or replace function ag_rel_as_pct_prod(b uuid, d jsonb, p_barb uuid) returns numeric
language sql stable set search_path = public as $$
  with t as (
    select sum(ag_as_num(x->>'servicos')) s, sum(ag_as_num(x->>'produtos')) p, sum(ag_as_num(x->>'comissoes')) c
      from jsonb_array_elements(coalesce(d->'total', '[]'::jsonb)) x where ag_imp_barbeiro(b, x->>'nome') = p_barb
  ), a as (
    select coalesce(sum(ag_as_num(x->>'comissao')), 0) c
      from jsonb_array_elements(coalesce(d->'partes', '[]'::jsonb)) x where ag_imp_barbeiro(b, x->>'nome') = p_barb
  ), r as (
    select case when t.p > 0 and jsonb_array_length(coalesce(d->'partes', '[]'::jsonb)) > 0
                then (t.c - a.c - t.s * br.comissao_servico / 100) / t.p * 100 end v, t.p
      from t, a, ag_barbeiros br where br.id = p_barb and br.barbearia_id = b
  )
  -- percentual inteiro, com folga de poucos centavos (arredondamento de lá)
  select round(r.v) from r where round(r.v) between 0 and 100 and abs(r.v - round(r.v)) * r.p / 100 <= 0.06
$$;

create or replace function ag_rel_as_gravar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_de date := ag_fut_dia(d->>'de'); v_ate date := ag_fut_dia(d->>'ate'); v_id uuid; v_dia date; p record; br ag_barbeiros; pr ag_produtos;
        v_ref uuid; v_q int; v_v numeric; v_pct numeric; n int := 0; v_tot numeric := 0;
begin
  insert into ag_rel_as(barbearia_id, inicio, fim, lido_em, arquivo, partes, planos, total, produtos, casa)
  values (b, v_de, v_ate, least(coalesce(ag_rel_as_quando(d->>'lido_em'), now()), now()), left(d->>'arquivo', 120),
          coalesce(d->'partes', '[]'::jsonb), coalesce(d->'planos', '[]'::jsonb), coalesce(d->'total', '[]'::jsonb), coalesce(d->'produtos', '[]'::jsonb),
          nullif(ag_as_num(d->'casa'->>'clube'), 0))
  on conflict (barbearia_id, inicio, fim) do update
     set lido_em = excluded.lido_em, arquivo = excluded.arquivo,
         partes = case when jsonb_array_length(excluded.partes) > 0 then excluded.partes else ag_rel_as.partes end,
         planos = case when jsonb_array_length(excluded.planos) > 0 then excluded.planos else ag_rel_as.planos end,
         total = case when jsonb_array_length(excluded.total) > 0 then excluded.total else ag_rel_as.total end,
         produtos = case when jsonb_array_length(excluded.produtos) > 0 then excluded.produtos else ag_rel_as.produtos end,
         casa = case when jsonb_array_length(excluded.partes) > 0 then excluded.casa else ag_rel_as.casa end
  returning id into v_id;
  v_dia := coalesce(ag_fut_dia(d->>'dia'), v_ate);
  v_dia := greatest(least(v_dia, v_ate, ag_hoje()), v_de);
  for p in select * from ag_rel_as_produtos(b, d) x
            where x.ok and (jsonb_typeof(d->'lancar') is distinct from 'array' or d->'lancar' ? x.chave) loop   -- 054: nunca o que já está aqui
    select * into br from ag_barbeiros where id = p.barbeiro_id and barbearia_id = b;
    pr := null;
    select * into pr from ag_produtos x where x.barbearia_id = b and ag_rel_as_chave(x.nome) = ag_rel_as_chave(p.produto) order by x.ativo desc, x.id limit 1;
    v_ref := gen_random_uuid(); v_q := p.qtd_la - p.qtd_aqui; v_v := p.valor_la - p.valor_aqui;
    v_pct := coalesce(ag_rel_as_pct_prod(b, d, br.id), pr.comissao_pct, br.comissao_produto, 0);   -- 054: a de lá
    insert into ag_vendas_produtos(barbearia_id, venda_ref, barbeiro_id, data, produto_id, nome, qtd, preco_unit, total, valor_final, comissao_pct, comissao_valor, rel_as)
    values (b, v_ref, br.id, v_dia, pr.id, coalesce(pr.nome, p.produto), v_q, round(v_v / v_q, 2), v_v, v_v, v_pct, round(v_v * v_pct / 100, 2), v_id);
    insert into ag_pagamentos(barbearia_id, venda_ref, data, forma_id, forma_nome, valor, taxa_pct, taxa_valor)
    values (b, v_ref, v_dia, null, 'Agenda Serviço (sem a forma)', v_v, 0, 0);
    n := n + 1; v_tot := v_tot + v_v;
  end loop;
  return jsonb_build_object('id', v_id, 'vendas', n, 'vendas_valor', v_tot, 'dia', v_dia);
end; $$;

create or replace function ag_rel_as_usadas(b uuid, p_de date, p_ate date) returns uuid[]
language plpgsql stable set search_path = public as $$
declare v_pag boolean := coalesce((select c.clube_valor_por from ag_config c where c.barbearia_id = b), 'pagamento') = 'pagamento';
  r ag_rel_as; v uuid[] := '{}'; v_i date[] := '{}'; v_f date[] := '{}'; v_pool numeric; v_soma numeric;
begin
  if coalesce((select c.clube_partes_por from ag_config c where c.barbearia_id = b), 'relatorio') <> 'relatorio' then return v; end if;
  for r in select * from ag_rel_as x where x.barbearia_id = b and x.inicio >= p_de and x.fim <= p_ate
            and jsonb_array_length(x.partes) > 0 order by (x.fim - x.inicio) desc, x.lido_em desc loop
    if exists(select 1 from unnest(v_i, v_f) z(i, f) where z.i <= r.fim and z.f >= r.inicio) then continue; end if;
    v_pool := (ag_clube_pool(b, r.inicio, r.fim)->>'valor')::numeric;
    select coalesce(sum(p.valor), 0) into v_soma from ag_rel_as_partes(b, r.id) p;
    -- 054: no próprio período, vale também quando lá já entrou mais do que foi lançado aqui
    if v_soma <= 0 or v_pool - v_soma > 0.05
       or (v_soma - v_pool > 0.05 and not (v_pag and r.inicio = p_de and r.fim = p_ate)) then continue; end if;
    if not ((r.inicio = p_de and r.fim = p_ate)
            or (r.inicio = date_trunc('month', r.inicio)::date and r.fim = (date_trunc('month', r.fim) + interval '1 month - 1 day')::date)
            or (abs((ag_clube_pool(b, p_de, p_ate)->>'valor')::numeric - v_pool) < 0.005
                and not exists(select 1 from ag_clube_usos(b, p_de, p_ate) u where u.data not between r.inicio and r.fim))) then
      continue;
    end if;
    v := v || r.id; v_i := v_i || r.inicio; v_f := v_f || r.fim;
  end loop;
  return v;
end; $$;

-- os minutos de clube de cada profissional na leitura (a extensão 1.15.1 em diante manda)
create or replace function ag_rel_as_minutos(b uuid, p_id uuid) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_object_agg(z.bid::text, z.m), '{}'::jsonb)
    from (select ag_imp_barbeiro(b, x->>'nome') bid, sum(ag_int(x->>'minutos')) m
            from ag_rel_as r, jsonb_array_elements(r.partes) x
           where r.id = p_id and r.barbearia_id = b and x ? 'minutos' group by 1) z
   where z.bid is not null and z.m is not null
$$;

-- a aba Total da leitura, por profissional: serviços, produtos e comissão
create or replace function ag_rel_as_totais(b uuid, p_id uuid) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_object_agg(z.bid::text, jsonb_build_object('s', z.s, 'p', z.p, 'c', z.c)), '{}'::jsonb)
    from (select ag_imp_barbeiro(b, x->>'nome') bid, sum(ag_as_num(x->>'servicos')) s, sum(ag_as_num(x->>'produtos')) p, sum(ag_as_num(x->>'comissoes')) c
            from ag_rel_as r, jsonb_array_elements(r.total) x where r.id = p_id and r.barbearia_id = b group by 1) z
   where z.bid is not null
$$;

-- quanto somar (ou tirar) da comissão de cada profissional para o mês fechado dar o total que está no relatório de lá
create or replace function ag_imp_acerto(b uuid, p_meses uuid[]) returns table(barbeiro_id uuid, valor numeric)
language sql stable set search_path = public as $$
  with la as (
    select r.mes_id, ag_imp_barbeiro(b, r.profissional) bid, sum(r.comissoes) c, sum(r.assinaturas) a
      from ag_imp_resumo r join ag_imp_meses m on m.id = r.mes_id
     where m.barbearia_id = b and r.mes_id = any(p_meses)
       and (select sum(x.comissoes) from ag_imp_resumo x where x.mes_id = r.mes_id) > 0   -- relatório sem as comissões: não acerta nada
     group by 1, 2
  )
  select la.bid, sum(la.c - la.a * br.comissao_clube / 100
      - coalesce((select sum(i.comissao_valor) from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
                   where g.imp_mes_id = la.mes_id and g.barbeiro_id = la.bid and g.status = 'concluido' and not i.is_clube), 0)
      - coalesce((select sum(v.comissao_valor) from ag_vendas_produtos v where v.imp_mes_id = la.mes_id and v.barbeiro_id = la.bid), 0))
    from la join ag_barbeiros br on br.id = la.bid and br.barbearia_id = b
   group by la.bid
$$;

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
  -- 053: leituras da tela Relatório de lá que valem no período, e a divisão por plano
  v_rels uuid[] := '{}'; v_ini date[] := '{}'; v_fim date[] := '{}'; v_pr jsonb := '{}'; v_dv jsonb; v_exr numeric := 0;
  v_la uuid; v_soma numeric; v_falta numeric := 0; v_mla numeric; v_ml jsonb := '{}'; v_tl jsonb := '{}';   -- 054: a leitura do próprio período
  v_por_plano boolean := coalesce((select g.clube_divisao from ag_config g where g.barbearia_id = b), 'plano') = 'plano';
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
  if nullif(d->>'clube_recebido','') is null then
    v_meses := ag_imp_partes_meses(b, v_de, v_ate);
    -- 053: a leitura da tela Relatório de lá vale no lugar do mês do PDF (ela traz também a comissão)
    v_rels := ag_rel_as_usadas(b, v_de, v_ate);
    -- 054: na leitura do próprio período, se lá já entrou mais do que foi lançado aqui, vale o valor de lá
    select x.id into v_la from ag_rel_as x where x.id = any(v_rels) and x.inicio = v_de and x.fim = v_ate;
    if v_la is not null then
      select coalesce(sum(p.valor), 0) into v_soma from ag_rel_as_partes(b, v_la) p;
      -- a soma dos profissionais pode ter centavos de arredondamento: vale a coluna Casa de lá
      select x.casa into v_mla from ag_rel_as x where x.id = v_la and abs(x.casa - v_soma) <= 0.05;
      v_soma := coalesce(v_mla, v_soma);
      if v_soma - v_pool > 0.05 then
        v_falta := v_soma - v_pool; v_pool := v_soma;
        v_vh := case when v_horas > 0 then v_pool / v_horas else 0 end; v_vh_r := v_vh;
      end if;
      select sum(ag_int(x->>'minutos')) into v_mla from ag_rel_as q, jsonb_array_elements(q.planos) x where q.id = v_la;
      v_ml := ag_rel_as_minutos(b, v_la); v_tl := ag_rel_as_totais(b, v_la);
    end if;
    if cardinality(v_rels) > 0 and cardinality(v_meses) > 0 then
      select coalesce(array_agg(m.id order by m.mes), '{}') into v_meses from ag_imp_meses m
       where m.id = any(v_meses) and not exists(select 1 from ag_rel_as x where x.id = any(v_rels) and x.inicio <= m.fim and x.fim >= m.inicio);
    end if;
  end if;
  if cardinality(v_meses) > 0 or cardinality(v_rels) > 0 then
    select coalesce(jsonb_object_agg(x.barbeiro_id::text, x.valor), '{}'::jsonb), coalesce(sum(x.valor), 0)
      into v_partes, v_ex from ag_imp_partes(b, v_meses) x;
    select coalesce(jsonb_object_agg(z.bid::text, jsonb_build_object('v', z.v, 'c', z.c)), '{}'::jsonb) into v_pr
      from (select x.barbeiro_id bid, sum(x.valor) v, sum(x.comissao) c from unnest(v_rels) q(id), ag_rel_as_partes(b, q.id) x group by 1) z;
    -- o valor da leitura é o do clube daqui no período dela (a soma das partes pode ter centavos de arredondamento)
    select coalesce(sum((ag_clube_pool(b, x.inicio, x.fim)->>'valor')::numeric), 0) into v_exr from ag_rel_as x where x.id = any(v_rels);
    v_exr := v_exr + v_falta;   -- 054
    v_ex := v_ex + v_exr;
    if v_pool - v_ex < -0.005 then   -- não fecha com o valor do período: fica tudo pelas horas
      v_meses := '{}'; v_partes := '{}'; v_ex := 0; v_rels := '{}'; v_pr := '{}'; v_exr := 0;
    else
      select coalesce(array_agg(z.i order by z.i), '{}'), coalesce(array_agg(z.f order by z.i), '{}') into v_ini, v_fim
        from (select m.inicio i, m.fim f from ag_imp_meses m where m.id = any(v_meses)
              union all select x.inicio, x.fim from ag_rel_as x where x.id = any(v_rels)) z;
      select coalesce(sum(ag_clube_min(v_pad, i.duracao_min, sv.duracao_min)),0) / 60.0 into v_horas_r
        from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
        left join ag_servicos sv on sv.id = i.servico_id
       where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube
         and not (v_pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))
         and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
         and not exists(select 1 from unnest(v_ini, v_fim) m(i, f) where g.data between m.i and m.f);
      -- sem horas fora desses meses, o que sobrar (pagamento online lançado aqui) vai pelas horas do período todo
      v_tot := v_horas_r <= 0;
      v_vh_r := case when v_horas_r > 0 then (v_pool - v_ex) / v_horas_r
                     when v_horas > 0 then (v_pool - v_ex) / v_horas else 0 end;
    end if;
  end if;
  -- 053: cada plano divide o próprio dinheiro pelas próprias horas (sem atendimento fora das leituras, fica como acima)
  if v_por_plano then v_dv := ag_clube_divisao(b, v_de, v_ate, v_pool - v_ex, (v_cp->>'valor')::numeric - v_ex, v_ini, v_fim); end if;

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
      'horas_clube', round(x.horas, 2), 'horas_la', round((v_ml->>(x.id::text))::numeric / 60, 2), 'fatia_clube', round(x.fatia, 2), 'pct_clube', x.pct_clube,
      -- 053: na leitura de lá vale a comissão de lá; plano que não paga comissão fica de fora
      'comissao_clube', round((x.fatia - x.exr - x.sem) * x.pct_clube / 100 + x.comr, 2),
      'acerto_la', round(x.acerto, 2),   -- 054: para o mês fechado dar a comissão do relatório de lá
      'total_comissao', round(x.com_serv + x.com_prod + (x.fatia - x.exr - x.sem) * x.pct_clube / 100 + x.comr + x.acerto, 2))
      order by (x.serv + x.prod + x.fatia) desc, x.ordem), '[]'::jsonb) into v_barbs
  from (select y.*, y.ex + y.exr + case when v_dv is not null then coalesce((v_dv->'partes'->(y.id::text)->>'v')::numeric, 0)   -- 053
                              else (case when v_tot then y.horas else y.horas - y.horas_m end) * v_vh_r end fatia,
               coalesce((v_dv->'partes'->(y.id::text)->>'s')::numeric, 0) sem,
               -- 054: na leitura do próprio período, com serviços e produtos iguais aos de lá, o total de comissão é o de lá
               y.acerto_m + case when abs(y.serv - (v_tl->(y.id::text)->>'s')::numeric) <= 0.005 and abs(y.prod - (v_tl->(y.id::text)->>'p')::numeric) <= 0.005
                                 then (v_tl->(y.id::text)->>'c')::numeric - y.com_serv - y.com_prod - y.comr else 0 end acerto from (   -- 050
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
      coalesce((select q.valor from ag_imp_acerto(b, v_meses) q where q.barbeiro_id = br.id), 0) acerto_m,   -- 054
      coalesce((v_pr->(br.id::text)->>'v')::numeric, 0) exr, coalesce((v_pr->(br.id::text)->>'c')::numeric, 0) comr,   -- 053
      case when cardinality(v_ini) > 0 then
        (select coalesce(sum(ag_clube_min(v_pad, i.duracao_min, sv.duracao_min)),0) / 60.0
           from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
           left join ag_servicos sv on sv.id = i.servico_id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and i.is_clube
            and not (v_pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))
            and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
            and exists(select 1 from unnest(v_ini, v_fim) m(i, f) where g.data between m.i and m.f))
      else 0 end horas_m
      from ag_barbeiros br where br.barbearia_id = b
  ) y) x
  where x.ativo or x.atend > 0 or x.serv > 0 or x.prod > 0 or x.horas > 0 or x.ex > 0 or x.exr > 0 or x.acerto <> 0;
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
                                 'partes_relatorio', cardinality(v_meses), 'partes_valor', v_ex - v_exr,   -- 050
                                 -- 053
                                 'divisao', case when v_por_plano then 'plano' else 'unico' end, 'planos', coalesce(v_dv->'planos', '[]'::jsonb),
                                 'sem_plano', coalesce((v_dv->>'resto')::numeric, 0), 'fora_do_plano', coalesce((v_dv->>'fora')::int, 0),
                                 'leituras', cardinality(v_rels), 'leitura_valor', v_exr,
                                 'leitura_em', (select max(x.lido_em) from ag_rel_as x where x.id = any(v_rels)),
                                 'leitura_velha', cardinality(v_rels) = 0 and nullif(d->>'clube_recebido','') is null
                                   and exists(select 1 from ag_rel_as x where x.barbearia_id = b and x.inicio = v_de and x.fim = v_ate and jsonb_array_length(x.partes) > 0)
                                   and coalesce((select g.clube_partes_por from ag_config g where g.barbearia_id = b), 'relatorio') = 'relatorio',
                                 'leitura_inteira', cardinality(v_rels) > 0 and abs(v_pool - v_ex) < 0.005 and cardinality(v_meses) = 0,
                                 -- 054: quanto do clube de lá ainda não foi lançado aqui, e as horas de lá
                                 'leitura_falta', round(v_falta, 2), 'horas_la', round(v_mla / 60, 2),
                                 'valor_hora_la', case when v_mla > 0 then round(v_pool / (v_mla / 60), 2) end),
    'taxas', v_taxas + v_tx_cl, 'taxas_comandas', v_taxas, 'taxas_clube', v_tx_cl,
    'comissoes', v_com, 'casa', v_serv + v_prod + v_pool - v_com - v_taxas - v_tx_cl,
    'barbeiros', v_barbs, 'formas', v_formas, 'formas_clube', v_formas_cl, 'top_servicos', v_top, 'contagem', v_cont,
    'desconta_taxa', (select comissao_desconta_taxa from ag_config where barbearia_id = b),
    'clube_valor_por', (select clube_valor_por from ag_config where barbearia_id = b),   -- 047
    'clube_horas_por', case when v_pad then 'padrao' else 'barbeiro' end);   -- 048
end; $$;

create or replace function ag_rel_as_conferencia(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_de date := ag_fut_dia(d->>'de'); v_ate date := ag_fut_dia(d->>'ate'); r jsonb; v_l jsonb; v_sem jsonb; v_la numeric; v_pool numeric; v_id uuid;
        v_tot boolean := coalesce(jsonb_array_length(d->'total'), 0) > 0;
begin
  r := ag_x_relatorio(b, jsonb_build_object('de', v_de, 'ate', v_ate));
  with t as (
    select ag_imp_barbeiro(b, x->>'nome') bid, x->>'nome' nome, ag_as_num(x->>'servicos') s, ag_as_num(x->>'produtos') p,
           ag_as_num(x->>'clube') c, ag_as_num(x->>'comissoes') m
      from jsonb_array_elements(coalesce(d->'total', '[]'::jsonb)) x
  ), a as (
    select ag_imp_barbeiro(b, x->>'nome') bid, x->>'nome' nome, ag_as_num(x->>'valor') c, ag_as_num(x->>'comissao') m
      from jsonb_array_elements(coalesce(d->'partes', '[]'::jsonb)) x
  ), pr as (
    select ag_imp_barbeiro(b, x->>'nome') bid, x->>'nome' nome, sum(ag_as_num(x->>'valor')) p
      from jsonb_array_elements(coalesce(d->'produtos', '[]'::jsonb)) x group by 1, 2
  ), br as (select e->>'barbeiro_id' id, e from jsonb_array_elements(r->'barbeiros') e)
  , ids as (select bid from t union select bid from a union select bid from pr union select ag_uuid(br.id) from br)
  , z as (
    select ids.bid, br.e, (select x.ordem from ag_barbeiros x where x.id = ids.bid) ordem,
           (select coalesce(nullif(btrim(x.apelido), ''), x.nome) from ag_barbeiros x where x.id = ids.bid) nome,
           (select sum(t.s) from t where t.bid = ids.bid) sl,
           case when v_tot then coalesce((select sum(t.p) from t where t.bid = ids.bid), 0) else (select sum(pr.p) from pr where pr.bid = ids.bid) end pl,
           case when jsonb_array_length(coalesce(d->'partes', '[]'::jsonb)) > 0 then coalesce((select sum(a.c) from a where a.bid = ids.bid), 0)
                else (select sum(t.c) from t where t.bid = ids.bid) end cl,
           (select sum(t.m) from t where t.bid = ids.bid) ml
      from ids left join br on br.id = ids.bid::text where ids.bid is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object('barbeiro_id', z.bid, 'nome', z.nome,
           'servicos_la', case when v_tot then coalesce(z.sl, 0) end, 'servicos', coalesce((z.e->>'servicos')::numeric, 0),
           'produtos_la', z.pl, 'produtos', coalesce((z.e->>'produtos')::numeric, 0),
           'clube_la', z.cl, 'clube', coalesce((z.e->>'fatia_clube')::numeric, 0),
           'comissao_la', case when v_tot then coalesce(z.ml, 0) end, 'comissao', coalesce((z.e->>'total_comissao')::numeric, 0))
           order by z.ordem nulls last, z.nome)
           filter (where coalesce(z.sl, 0) + coalesce(z.pl, 0) + coalesce(z.cl, 0) + coalesce(z.ml, 0) > 0
                      or coalesce((z.e->>'servicos')::numeric, 0) + coalesce((z.e->>'produtos')::numeric, 0) + coalesce((z.e->>'fatia_clube')::numeric, 0) > 0), '[]'::jsonb)
    into v_l from z;
  -- profissional de lá que não está no cadastro daqui, com algum valor
  select coalesce(jsonb_agg(distinct q.n), '[]'::jsonb) into v_sem from (
    select x->>'nome' n from jsonb_array_elements(coalesce(d->'partes', '[]'::jsonb)) x where ag_as_num(x->>'valor') > 0
    union select x->>'nome' from jsonb_array_elements(coalesce(d->'produtos', '[]'::jsonb)) x where ag_as_num(x->>'valor') > 0
    union select x->>'nome' from jsonb_array_elements(coalesce(d->'total', '[]'::jsonb)) x
           where ag_as_num(x->>'servicos') + ag_as_num(x->>'produtos') + ag_as_num(x->>'clube') > 0) q
   where ag_imp_barbeiro(b, q.n) is null;
  select sum(ag_as_num(x->>'valor')) into v_la from jsonb_array_elements(coalesce(d->'partes', '[]'::jsonb)) x;
  v_pool := (ag_clube_pool(b, v_de, v_ate)->>'valor')::numeric;
  select x.id into v_id from ag_rel_as x where x.barbearia_id = b and x.inicio = v_de and x.fim = v_ate;
  return jsonb_build_object('linhas', v_l, 'sem_cadastro', v_sem,
    'clube', jsonb_build_object('la', v_la, 'aqui', v_pool, 'bate', v_la is not null and abs(v_la - v_pool) <= 0.05,
                                'falta', case when v_la - v_pool > 0.05 then v_la - v_pool else 0 end),   -- 054
    'usada', v_id is not null and v_id = any(ag_rel_as_usadas(b, v_de, v_ate)),
    'produtos', coalesce((select jsonb_agg(jsonb_build_object('chave', p.chave, 'barbeiro', (select coalesce(nullif(btrim(x.apelido), ''), x.nome) from ag_barbeiros x where x.id = p.barbeiro_id),
                  'produto', p.produto, 'qtd_la', p.qtd_la, 'valor_la', p.valor_la, 'qtd', p.qtd_aqui, 'valor', p.valor_aqui, 'falta', p.falta, 'ok', p.ok)
                  order by p.falta desc, p.barbeiro_id, p.produto) from ag_rel_as_produtos(b, d) p), '[]'::jsonb));
end; $$;

-- 054: o Relatório de lá guardado, comparado com o daqui agora (o período tem de ser o mesmo)
create or replace function ag_x_rel_as_conferir(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare r ag_rel_as;
begin
  select * into r from ag_rel_as x where x.barbearia_id = b and x.inicio = ag_fut_dia(d->>'de') and x.fim = ag_fut_dia(d->>'ate');
  if r.id is null then   -- sem leitura deste período: aponta a mais nova que cruza com ele
    return jsonb_build_object('ok', true, 'tem', false, 'perto', (select jsonb_build_object('de', x.inicio, 'ate', x.fim) from ag_rel_as x
       where x.barbearia_id = b and x.inicio <= ag_fut_dia(d->>'ate') and x.fim >= ag_fut_dia(d->>'de') order by x.fim desc, x.lido_em desc limit 1));
  end if;
  return jsonb_build_object('ok', true, 'tem', true, 'lido_em', r.lido_em) || ag_rel_as_conferencia(b, jsonb_build_object(
    'de', r.inicio, 'ate', r.fim, 'partes', r.partes, 'planos', r.planos, 'total', r.total, 'produtos', r.produtos,
    'tem', jsonb_build_object('produtos', jsonb_array_length(r.total) > 0)));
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
    when 'vendas'                 then return ag_x_vendas(b, d);
    when 'venda_editar'           then return ag_x_venda_editar(b, d);
    when 'desbloquear_varios'     then return ag_x_desbloquear_varios(b, d);
    when 'assinantes_tirar'       then return ag_x_assinantes_tirar(b, d);
    when 'rel_as_previa'          then return ag_x_rel_as_previa(b, d);
    when 'rel_as_usar'            then return ag_x_rel_as_usar(b, d);
    when 'rel_as_lista'           then return ag_x_rel_as_lista(b, d);
    when 'rel_as_tirar'           then return ag_x_rel_as_tirar(b, d);
    when 'rel_as_conferir'        then return ag_x_rel_as_conferir(b, d);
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
  -- 053: relatório lido no Agenda Serviço (só o dono)
  if p_acao in ('rel_as_previa', 'rel_as_usar', 'rel_as_lista', 'rel_as_tirar', 'rel_as_conferir') then return false; end if;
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
revoke all on function ag_rel_as_limpo(text), ag_rel_as_chave(text), ag_rel_as_pct_prod(uuid, jsonb, uuid), ag_rel_as_minutos(uuid, uuid), ag_rel_as_totais(uuid, uuid),
  ag_imp_acerto(uuid, uuid[]),
  ag_x_rel_as_conferir(uuid, jsonb)
  from public, anon, authenticated;
