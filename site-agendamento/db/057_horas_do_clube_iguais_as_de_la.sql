-- 057: HORAS DO CLUBE IGUAIS ÀS DO AGENDA SERVIÇO, TAMBÉM NOS DIAS DEPOIS DA LEITURA DO RELATÓRIO
-- 1) A leitura do Relatório guarda os minutos de cada profissional em cada plano (extensão 1.17.0). Para um
--    período maior que o lido, essas horas são a base e só os dias seguintes são contados pelas comandas daqui.
--    A base também vale quando entrou outra mensalidade depois da leitura: horas de lá, valor do clube daqui.
-- 2) Importar o "Ler tudo" guarda o plano que cada telefone tem lá. Até o dia da última importação, o atendimento
--    e a mensalidade contam no plano de lá (mesmo que o contrato tenha mudado aqui), e serviço do clube de número
--    sem contrato não conta. Dos dias seguintes em diante (e depois da troca de sistema) vale o contrato daqui.
-- Só tabelas e funções ag_*. Nada é enviado a ninguém. Pode rodar de novo.

alter table ag_rel_as add column if not exists detalhe jsonb not null default '[]'::jsonb;   -- [{nome, plano, qtd, minutos}]

create table if not exists ag_plano_la (
  barbearia_id uuid not null,
  telefone_chave text not null,
  plano_id uuid not null references ag_planos(id) on delete cascade,
  lido_em date not null,
  primary key (barbearia_id, telefone_chave)
);
alter table ag_plano_la enable row level security;
revoke all on ag_plano_la from public, anon, authenticated;

-- ---------------------------------------------------------------- plano de lá
-- o plano daqui que corresponde ao nome de um plano de lá
create or replace function ag_as_plano(b uuid, p_nome text) returns uuid
language sql stable set search_path = public as $$
  select coalesce(
    (select x.id from ag_planos x
      where x.barbearia_id = b and btrim(coalesce(p_nome, '')) <> ''
        and lower(regexp_replace(x.nome, '\s+', '', 'g')) = lower(regexp_replace(p_nome, '\s+', '', 'g'))
      order by x.ativo desc, x.ordem, x.nome limit 1),
    ag_plano_match(b, p_nome))
$$;

-- ---------------------------------------------------------------- em que plano conta cada serviço do clube
create or replace function ag_clube_usos(b uuid, p_de date, p_ate date)
returns table(agendamento_id uuid, barbeiro_id uuid, data date, minutos numeric, plano_id uuid, fora boolean)
language sql stable set search_path = public as $$
  with cfg as (select ag_clube_horas_padrao(b) pad, ag_agora() agora,
                      (select max(l.lido_em) from ag_plano_la l where l.barbearia_id = b) la_em),
  u as materialized (
    select g.id, g.barbeiro_id, g.data, g.cliente_chave k, ag_imp_norm(g.cliente_nome) n, i.servico_id sid, not i.is_clube zero,
           -- 057: até o dia da última importação, o cliente com telefone conta pelo contrato de lá
           (coalesce(g.data <= cfg.la_em, false) and coalesce(g.cliente_chave ~ '^\d{10}$', false)) la,
           coalesce(ag_clube_min(cfg.pad, i.duracao_min, sv.duracao_min), 0)::numeric mn
      from cfg, ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
      left join ag_servicos sv on sv.id = i.servico_id
     where g.barbearia_id = b and g.data between p_de and p_ate
       and (i.is_clube
            -- 057: serviço avulso que veio de lá sem preço e sem desconto é do plano especial do cliente
            or (g.as_id is not null and g.status = 'concluido' and i.tipo = 'principal' and i.preco = 0 and i.valor_final = 0
                and g.data <= cfg.la_em and exists(select 1 from ag_plano_la l where l.barbearia_id = b and l.telefone_chave = g.cliente_chave)))
       and not (cfg.pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))
       and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= cfg.agora))
  ), ct as materialized (
    select z.k, z.n, z.dep, a.plano_id, coalesce(p.servicos, '{}') servicos, (not a.excluido and a.status <> 'cancelado') vivo, a.desde, a.id
      from ag_assinantes a join ag_planos p on p.id = a.plano_id
      cross join lateral (select a.telefone_chave k, ag_imp_norm(a.nome) n, false dep
                          union all
                          select f.telefone_chave, ag_imp_norm(f.nome), true from ag_assinante_fones f where f.assinante_id = a.id) z
     where a.barbearia_id = b
  ), q as (
    select distinct u.la, u.k, u.n, u.sid from u
  ), m as materialized (
    select q.la, q.k, q.n, q.sid, coalesce(l.plano_id, x.plano_id) plano_id, coalesce(l.servicos, x.servicos) servicos
      from q
      left join lateral (select pl.plano_id, coalesce(p.servicos, '{}') servicos from ag_plano_la pl join ag_planos p on p.id = pl.plano_id
                          where q.la and pl.barbearia_id = b and pl.telefone_chave = q.k) l on true
      left join lateral (
        select c.plano_id, c.servicos from ct c
         where c.k = q.k or (not q.la and c.n = q.n and length(q.n) > 3)
         -- 057: quem tem contrato próprio lá conta nele, mesmo que aqui o telefone esteja no plano de outra pessoa
         order by case when q.la then case when not c.dep and c.vivo then 0 when not c.dep then 1 when c.vivo then 2 else 3 end else 0 end,
                  coalesce(c.k = q.k, false) desc, coalesce(c.n = q.n, false) desc,
                  (q.sid is null or q.sid = any(c.servicos) or cardinality(c.servicos) = 0) desc, c.vivo desc, c.desde desc nulls last, c.id
         limit 1) x on true
  ), sv as materialized (      -- o plano mais simples que tem cada serviço (cliente sem contrato aqui)
    select s.sid, (select p.id from ag_planos p where p.barbearia_id = b and (s.sid = any(p.servicos) or cardinality(p.servicos) = 0)   -- vazio = todos os serviços do clube
                    order by (cardinality(p.servicos) = 0), cardinality(p.servicos), p.ativo desc,
                             (select count(*) from ag_assinantes a where a.plano_id = p.id and not a.excluido) desc, p.ordem, p.nome, p.id
                    limit 1) pid
      from (select distinct q.sid from q where q.sid is not null) s
  )
  select u.id, u.barbeiro_id, u.data, u.mn,
         case when u.zero then m.plano_id
              when m.plano_id is null then case when not u.la then sv.pid end
              when u.sid is null or u.sid = any(m.servicos) or cardinality(m.servicos) = 0 or sv.pid is null then m.plano_id end,
         case when u.zero then false
              when m.plano_id is null then u.la
              else u.sid is not null and not (u.sid = any(m.servicos)) and cardinality(m.servicos) > 0 and sv.pid is not null end
    from u join m on m.la = u.la and m.k is not distinct from u.k and m.n is not distinct from u.n and m.sid is not distinct from u.sid
    left join sv on sv.sid = u.sid
$$;

-- ---------------------------------------------------------------- leituras que servem de base
-- minutos de cada profissional em cada plano, de uma leitura
create or replace function ag_rel_as_horas(b uuid, p_id uuid) returns table(barbeiro_id uuid, plano_id uuid, minutos numeric)
language sql stable set search_path = public as $$
  select ag_imp_barbeiro(b, x->>'nome'), ag_as_plano(b, x->>'plano'), sum(ag_int(x->>'minutos'))::numeric
    from ag_rel_as r, jsonb_array_elements(r.detalhe) x
   where r.id = p_id and r.barbearia_id = b and ag_int(x->>'minutos') > 0
   group by 1, 2
$$;

-- a leitura cujas horas valem no lugar das comandas daqui, dentro do período e fora do que já tem divisão pronta.
-- Só serve a que foi feita depois do último atendimento do último dia dela, com todos os profissionais e planos conhecidos.
create or replace function ag_rel_as_bases(b uuid, p_de date, p_ate date, p_ini date[], p_fim date[]) returns uuid[]
language plpgsql stable set search_path = public as $$
declare r ag_rel_as; v uuid[] := '{}'; v_i date[] := coalesce(p_ini, '{}'); v_f date[] := coalesce(p_fim, '{}'); v_lido timestamp;
begin
  if coalesce((select c.clube_partes_por from ag_config c where c.barbearia_id = b), 'relatorio') <> 'relatorio' or not ag_clube_horas_padrao(b) then return v; end if;
  for r in select * from ag_rel_as x where x.barbearia_id = b and x.inicio >= p_de and x.fim <= p_ate
            and jsonb_array_length(x.detalhe) > 0 order by (x.fim - x.inicio) desc, x.lido_em desc loop
    if exists(select 1 from unnest(v_i, v_f) z(i, f) where z.i <= r.fim and z.f >= r.inicio) then continue; end if;
    v_lido := r.lido_em at time zone 'America/Sao_Paulo';
    if v_lido::date < r.fim or (v_lido::date = r.fim and exists(select 1 from ag_agendamentos g where g.barbearia_id = b and g.data = r.fim
         and g.status in ('confirmado', 'concluido') and g.data + g.fim > v_lido)) then continue; end if;
    if not exists(select 1 from ag_rel_as_horas(b, r.id)) or exists(select 1 from ag_rel_as_horas(b, r.id) h where h.barbeiro_id is null or h.plano_id is null) then continue; end if;
    v := v || r.id; v_i := v_i || r.inicio; v_f := v_f || r.fim;
  end loop;
  return v;
end; $$;

-- ---------------------------------------------------------------- divisão por plano com a base
drop function if exists ag_clube_divisao(uuid, date, date, numeric, numeric, date[], date[]);
create or replace function ag_clube_divisao(b uuid, p_de date, p_ate date, p_valor numeric, p_auto numeric, p_ini date[], p_fim date[], p_base uuid[])
returns jsonb language sql stable set search_path = public as $$
  with bs as (select r.id, r.inicio, r.fim from ag_rel_as r where r.barbearia_id = b and r.id = any(p_base))
  , u as materialized (
    select x.barbeiro_id, x.minutos, x.plano_id, x.fora from ag_clube_usos(b, p_de, p_ate) x
     where not exists(select 1 from unnest(p_ini, p_fim) r(i, f) where x.data between r.i and r.f)
       and not exists(select 1 from bs where x.data between bs.inicio and bs.fim)
    union all   -- 057: nos dias da leitura valem as horas de lá
    select h.barbeiro_id, h.minutos, h.plano_id, false from bs, ag_rel_as_horas(b, bs.id) h
  ), h as (select u.plano_id pid, sum(u.minutos) m from u where u.plano_id is not null and not u.fora group by 1 having sum(u.minutos) > 0)
  , ht as (select coalesce(sum(u.minutos), 0) m, count(*) filter (where u.fora) fora from u)
  , rc as (
    select c.plano_id pid, sum(r.valor) v
      from ag_clube_receb_ref(b, p_de, p_ate) r join ag_clube_receb c on c.id = r.id
     where not r.coberto and c.plano_id is not null
       and not exists(select 1 from unnest(p_ini, p_fim) z(i, f) where r.ref between z.i and z.f)
     group by 1
  ), s as (select coalesce(sum(rc.v), 0) v from rc join h on h.pid = rc.pid)
  , f as (      -- quanto de cada real dos planos vai para a divisão (1, ou a proporção do valor digitado)
    select case when s.v <= 0 then 0
                when p_auto > 0 and abs(p_auto - p_valor) > 0.004 then least(p_valor / p_auto, p_valor / s.v)
                else least(1, p_valor / s.v) end x, s.v from s
  ), pl as (
    select h.pid, h.m, coalesce(rc.v, 0) * f.x v, p.nome, p.paga_comissao paga, p.ordem
      from h cross join f left join rc on rc.pid = h.pid join ag_planos p on p.id = h.pid
  ), re as (select p_valor - coalesce((select sum(pl.v) from pl), 0) v)
  , pt as (
    select u.barbeiro_id bid,
           sum(case when pl.pid is not null and not u.fora then pl.v * u.minutos / pl.m else 0 end)
             + (select re.v from re) * sum(u.minutos) / (select ht.m from ht) v,
           sum(case when pl.pid is not null and not u.fora and not pl.paga then pl.v * u.minutos / pl.m else 0 end) s
      from u left join pl on pl.pid = u.plano_id
     group by u.barbeiro_id
  )
  select case when ht.m > 0 then jsonb_build_object(
      'partes', coalesce((select jsonb_object_agg(pt.bid::text, jsonb_build_object('v', pt.v, 's', pt.s)) from pt where pt.bid is not null), '{}'::jsonb),
      'planos', coalesce((select jsonb_agg(jsonb_build_object('nome', pl.nome, 'valor', round(pl.v, 2), 'horas', round(pl.m / 60.0, 2),
                            'valor_hora', round(pl.v / (pl.m / 60.0), 2), 'paga_comissao', pl.paga) order by pl.v desc, pl.ordem) from pl), '[]'::jsonb),
      'resto', round((select re.v from re), 2), 'fora', ht.fora,
      -- 057: as horas que entraram na divisão, quando são as de lá (leitura ou contratos lidos)
      'la', exists(select 1 from bs) or exists(select 1 from ag_plano_la l where l.barbearia_id = b and l.lido_em >= p_de),
      'minutos', coalesce((select jsonb_object_agg(z.bid::text, z.m) from (select u.barbeiro_id bid, sum(u.minutos) m from u
                            where not u.fora and u.barbeiro_id is not null group by 1) z), '{}'::jsonb)) end
    from ht
$$;

-- ---------------------------------------------------------------- relatório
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
  v_bases uuid[] := '{}'; v_hla boolean := false;   -- 057: leituras que servem de base, e se as horas mostradas são as de lá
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
  if v_por_plano then
    -- 057: nos dias já lidos as horas são as de lá; os outros dias contam pelas comandas daqui
    v_bases := ag_rel_as_bases(b, v_de, v_ate, v_ini, v_fim);
    v_dv := ag_clube_divisao(b, v_de, v_ate, v_pool - v_ex, (v_cp->>'valor')::numeric - v_ex, v_ini, v_fim, v_bases);
    if cardinality(v_ini) = 0 and coalesce((v_dv->>'la')::boolean, false) then
      v_hla := true; v_ml := v_dv->'minutos';
      select sum(e.value::numeric) into v_mla from jsonb_each_text(v_ml) e;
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
      'horas_clube', round(x.horas, 2), 'horas_la', round(coalesce((v_ml->>(x.id::text))::numeric, case when v_hla then 0 end) / 60, 2), 'fatia_clube', round(x.fatia, 2), 'pct_clube', x.pct_clube,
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
  where x.ativo or x.atend > 0 or x.serv > 0 or x.prod > 0 or x.horas > 0 or x.ex > 0 or x.exr > 0 or x.acerto <> 0 or x.fatia > 0;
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
                                 -- 057: até que dia as horas são as da leitura de lá
                                 'bases', cardinality(v_bases), 'base_ate', (select max(x.fim) from ag_rel_as x where x.id = any(v_bases)),
                                 'base_em', (select max(x.lido_em) from ag_rel_as x where x.id = any(v_bases)),
                                 'leitura_velha', cardinality(v_rels) = 0 and cardinality(v_bases) = 0 and nullif(d->>'clube_recebido','') is null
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

-- ---------------------------------------------------------------- guardar a leitura
create or replace function ag_rel_as_valido(d jsonb) returns text
language plpgsql stable set search_path = public as $$
declare v_de date := ag_fut_dia(d->>'de'); v_ate date := ag_fut_dia(d->>'ate'); k text;
begin
  if v_de is null or v_ate is null or v_ate < v_de or v_ate - v_de > 366 or v_de > ag_hoje() then return 'periodo'; end if;
  foreach k in array array['partes', 'planos', 'produtos', 'total', 'detalhe'] loop
    if d ? k and jsonb_typeof(d->k) is distinct from 'array' then return 'arquivo'; end if;
    if d ? k and jsonb_array_length(d->k) > 3000 then return 'arquivo'; end if;
  end loop;
  if coalesce(jsonb_array_length(d->'partes'), 0) + coalesce(jsonb_array_length(d->'produtos'), 0)
     + coalesce(jsonb_array_length(d->'total'), 0) = 0 then return 'arquivo'; end if;
  return null;
end; $$;

create or replace function ag_rel_as_gravar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_de date := ag_fut_dia(d->>'de'); v_ate date := ag_fut_dia(d->>'ate'); v_id uuid; v_dia date; p record; br ag_barbeiros; pr ag_produtos;
        v_ref uuid; v_q int; v_v numeric; v_pct numeric; n int := 0; v_tot numeric := 0;
begin
  insert into ag_rel_as(barbearia_id, inicio, fim, lido_em, arquivo, partes, planos, total, produtos, casa, detalhe)
  values (b, v_de, v_ate, least(coalesce(ag_rel_as_quando(d->>'lido_em'), now()), now()), left(d->>'arquivo', 120),
          coalesce(d->'partes', '[]'::jsonb), coalesce(d->'planos', '[]'::jsonb), coalesce(d->'total', '[]'::jsonb), coalesce(d->'produtos', '[]'::jsonb),
          nullif(ag_as_num(d->'casa'->>'clube'), 0), coalesce(d->'detalhe', '[]'::jsonb))
  on conflict (barbearia_id, inicio, fim) do update
     set lido_em = excluded.lido_em, arquivo = excluded.arquivo,
         partes = case when jsonb_array_length(excluded.partes) > 0 then excluded.partes else ag_rel_as.partes end,
         planos = case when jsonb_array_length(excluded.planos) > 0 then excluded.planos else ag_rel_as.planos end,
         total = case when jsonb_array_length(excluded.total) > 0 then excluded.total else ag_rel_as.total end,
         produtos = case when jsonb_array_length(excluded.produtos) > 0 then excluded.produtos else ag_rel_as.produtos end,
         detalhe = case when jsonb_array_length(excluded.partes) > 0 then excluded.detalhe else ag_rel_as.detalhe end,   -- 057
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

create or replace function ag_x_rel_as_lista(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true, 'itens', coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'de', x.inicio, 'ate', x.fim, 'lido_em', x.lido_em,
           'usada', x.id = any(ag_rel_as_usadas(b, x.inicio, x.fim)), 'tem_partes', jsonb_array_length(x.partes) > 0,
           'base', x.id = any(ag_rel_as_bases(b, x.inicio, x.fim, '{}', '{}')),   -- 057
           'vendas', (select count(*) from ag_vendas_produtos v where v.rel_as = x.id),
           'vendas_valor', (select coalesce(sum(v.valor_final), 0) from ag_vendas_produtos v where v.rel_as = x.id)) order by x.fim desc, x.inicio desc), '[]'::jsonb))
    from ag_rel_as x where x.barbearia_id = b
$$;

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
    'base', v_id is not null and v_id = any(ag_rel_as_bases(b, v_de, v_ate, '{}', '{}')),   -- 057
    'produtos', coalesce((select jsonb_agg(jsonb_build_object('chave', p.chave, 'barbeiro', (select coalesce(nullif(btrim(x.apelido), ''), x.nome) from ag_barbeiros x where x.id = p.barbeiro_id),
                  'produto', p.produto, 'qtd_la', p.qtd_la, 'valor_la', p.valor_la, 'qtd', p.qtd_aqui, 'valor', p.valor_aqui, 'falta', p.falta, 'ok', p.ok)
                  order by p.falta desc, p.barbeiro_id, p.produto) from ag_rel_as_produtos(b, d) p), '[]'::jsonb));
end; $$;

-- ---------------------------------------------------------------- importar o clube: guarda o plano de lá
create or replace function ag_as_clube(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_lote uuid; v_cl uuid; v_enc boolean := coalesce((d->>'encerrar')::boolean, false);
  p jsonb; k jsonb; s ag_assinantes; r ag_cobrancas;
  v_tel text; v_ch text; v_tit text; v_nome text; v_pl uuid; v_pn text; v_preco numeric; v_val numeric; v_dia int;
  v_desde date; v_real date; v_venc date; v_comp date; v_pg date; v_fn text; v_rid uuid; v_asid text; v_k int; v_passo int;
  v_ativo boolean; v_novo boolean; v_obs text; v_hoje date := ag_hoje();
  nk jsonb := '{}'::jsonb; v_fora jsonb := '[]'::jsonb; v_cent bigint := 0; v_encs jsonb := '[]'::jsonb; v_vistos text[] := '{}';
  v_det jsonb := '{}'::jsonb; j2 jsonb; v_online boolean; v_pla uuid;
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
    -- 057: o plano desse telefone lá; até hoje, atendimento e mensalidade contam nele
    v_pla := ag_as_plano(b, p->>'plano');
    if v_pla is not null then
      insert into ag_plano_la(barbearia_id, telefone_chave, plano_id, lido_em) values (b, v_ch, v_pla, v_hoje)
      on conflict (barbearia_id, telefone_chave) do update set plano_id = excluded.plano_id, lido_em = excluded.lido_em;
    end if;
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
        update ag_clube_receb x set plano_id = v_pla where x.barbearia_id = b and x.as_id = v_asid and v_pla is not null and x.plano_id is distinct from v_pla;   -- 057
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
          insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao, imp_lote, as_id, plano_id)
          values (b, v_pg, v_val, s.telefone_chave, v_fn, 'Mensalidade ' || to_char(v_comp, 'MM/YYYY') || ' (outra cobrança no mês)', v_cl, v_asid, v_pla)
          returning id into v_rid;
          insert into ag_cobrancas(barbearia_id, assinante_chave, tipo, competencia, vencimento, valor, descricao, status,
                                   pago_em, forma_nome, receb_id, editada, imp_lote)
          values (b, s.telefone_chave, 'avulsa', null, v_venc, v_val, 'Outra cobrança de ' || to_char(v_comp, 'MM/YYYY') || ' (Agenda Serviço)',
                  'paga', v_pg, v_fn, v_rid, true, v_cl);
          nk := ag_fut_mais(nk, 'baixas'); nk := ag_fut_mais(nk, 'segundas');
          v_cent := v_cent + round(v_val * 100)::bigint;
        else
          update ag_clube_receb x set plano_id = v_pla where x.id = r.receb_id and v_pla is not null and x.plano_id is distinct from v_pla;   -- 057
          nk := ag_fut_mais(nk, 'ja_pagas');
        end if;
        continue;
      end if;
      insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao, imp_lote, as_id, plano_id)
      values (b, v_pg, v_val, s.telefone_chave, v_fn, 'Mensalidade ' || to_char(v_comp, 'MM/YYYY'), v_cl, v_asid, v_pla)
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
    insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao, imp_lote, as_id, plano_id)
    values (b, least(coalesce(ag_fut_dia(k->>'pago_em'), v_venc), v_hoje), v_val, p_chave,
            case when coalesce((k->>'pix')::boolean, false) then 'Pix'
                 when coalesce((k->>'online')::boolean, false) then 'Cartão' else 'Na barbearia' end,
            'Mensalidade ' || to_char(ag_mes(v_venc), 'MM/YYYY') || ' (saiu do clube)', p_cl, v_asid, ag_as_plano(b, p->>'plano'));
    n := n + 1; v_cent := v_cent + round(v_val * 100)::bigint;
  end loop;
  return jsonb_build_object('n', n, 'cent', v_cent);
end; $$;

revoke all on function ag_as_plano(uuid, text), ag_clube_usos(uuid, date, date), ag_rel_as_horas(uuid, uuid),
  ag_rel_as_bases(uuid, date, date, date[], date[]), ag_clube_divisao(uuid, date, date, numeric, numeric, date[], date[], uuid[]),
  ag_x_relatorio(uuid, jsonb), ag_rel_as_valido(jsonb), ag_rel_as_gravar(uuid, jsonb), ag_x_rel_as_lista(uuid, jsonb),
  ag_rel_as_conferencia(uuid, jsonb), ag_as_clube(uuid, jsonb), ag_as_receb_saiu(uuid, uuid, text, jsonb)
  from public, anon, authenticated;
