-- 063: relatório completo. Ticket médio, ocupação, ganho por hora, novos e retorno, faltas, clube x avulso, mapa de horários,
-- previsão do mês, melhores clientes e clientes sumidos. Só leitura: não muda agendamento, caixa nem comissão.
-- Pode rodar duas vezes.
alter table ag_config add column if not exists rel_retorno_dias integer not null default 45;
select ag_opcao_nova('rel_retorno_dias', 'numero', 15, 180, '{}', 'dias para contar que o cliente voltou, no relatório');

-- quantos minutos tem um conjunto de faixas
create or replace function ag_rel_min(p int4multirange) returns int
language sql immutable set search_path = public as $$
  select coalesce(sum(upper(r) - lower(r)), 0)::int from unnest(coalesce(p, '{}'::int4multirange)) r $$;

-- Atendimentos feitos (finalizados ou com a hora já passada) até uma data, com a pessoa de cada um.
-- As comandas dos meses importados só trazem o nome: ele vira o telefone do cadastro quando só um cliente serve
-- (nome único, ou único com visita lá até aquela data). "solto" = ficou só pelo nome; "sabe" = dá para seguir essa pessoa.
create or replace function ag_rel_visitas(b uuid, p_ate date)
returns table(id uuid, barbeiro_id uuid, data date, minutos int, clube boolean, concl boolean, imp boolean, nome text, pk text, nm text, solto boolean, sabe boolean)
language sql stable set search_path = public as $$
  with c as materialized (select cl.chave, ag_imp_norm(cl.nome) nm, cl.ultimo_as from ag_clientes cl where cl.barbearia_id = b),
  g as materialized (
    select a.id, a.barbeiro_id, a.data, greatest(ag_t2m(a.fim) - ag_t2m(a.inicio), 0) minutos, a.is_clube, a.status = 'concluido' concl,
           a.imp_mes_id is not null imp, a.cliente_nome, a.cliente_chave ch, ag_imp_norm(a.cliente_nome) nm, a.cliente_chave !~ '^[0-9]{10}$' s
      from ag_agendamentos a
     where a.barbearia_id = b and a.data <= p_ate
       and (a.status = 'concluido' or (a.status = 'confirmado' and (a.data + a.fim) <= ag_agora()))),
  n as (select g.nm, max(g.data) ult from g where g.s group by g.nm),
  r as materialized (
    select n.nm, case when count(c.chave) = 1 then min(c.chave)
                      when count(c.chave) filter (where c.ultimo_as >= n.ult) = 1 then min(c.chave) filter (where c.ultimo_as >= n.ult) end ch
      from n join c on c.nm = n.nm group by n.nm)
  select g.id, g.barbeiro_id, g.data, g.minutos, g.is_clube, g.concl, g.imp, g.cliente_nome,
         case when g.s then coalesce(r.ch, g.ch) else g.ch end, g.nm, g.s and r.ch is null,
         not (g.s and r.ch is null) or (position(' ' in g.nm) > 0 and g.nm <> 'cliente sem nome')
    from g left join r on g.s and r.nm = g.nm $$;

-- Agenda de cada profissional em cada dia com atendimento: o que estava aberto e o que ficou ocupado (minutos do dia).
-- Aberto = horário de trabalho + vagas a mais - bloqueios + encaixes fora do horário (por isso nunca passa de 100%).
-- Dia sem nenhum atendimento do profissional não entra: é folga ou feriado.
create or replace function ag_rel_ocup(b uuid, p_de date, p_ate date)
returns table(barbeiro_id uuid, data date, aberto int4multirange, ocupado int4multirange)
language sql stable set search_path = public as $$
  with o as (select a.barbeiro_id, a.data, range_agg(int4range(ag_t2m(a.inicio), ag_t2m(a.fim))) r from ag_agendamentos a
              where a.barbearia_id = b and a.data between p_de and least(p_ate, ag_hoje())
                and a.status in ('concluido', 'confirmado') and a.fim > a.inicio group by 1, 2),
  f as (select coalesce((select ag_t2m(x.fechamento) from ag_config x where x.barbearia_id = b), 1440) m)
  select o.barbeiro_id, o.data,
         coalesce((select range_agg(int4range(ag_t2m(h.inicio), least(ag_t2m(h.fim), f.m))) from ag_horarios h
                    where h.barbeiro_id = o.barbeiro_id and h.dow = extract(dow from o.data)::int and ag_t2m(h.inicio) < least(ag_t2m(h.fim), f.m)), '{}')
         + coalesce((select range_agg(int4range(ag_t2m(v.inicio), ag_t2m(v.fim))) from ag_vagas v
                    where v.barbearia_id = b and v.barbeiro_id = o.barbeiro_id and v.data = o.data and v.fim > v.inicio), '{}')
         - coalesce((select range_agg(int4range(ag_t2m(q.inicio), ag_t2m(q.fim))) from ag_bloqueios q
                    where q.barbearia_id = b and (q.barbeiro_id is null or q.barbeiro_id = o.barbeiro_id) and q.data = o.data and q.fim > q.inicio), '{}')
         + o.r, o.r
    from o cross join f $$;

-- Os números de um período: da casa e de cada profissional. p_rel = o relatório do mesmo período (faturamento e parte do clube).
create or replace function ag_rel_numeros(b uuid, p_de date, p_ate date, p_rel jsonb, p_dias int) returns jsonb
language plpgsql stable set search_path = public set jit = off as $$
declare v_ate date := least(p_ate, ag_hoje()); v_ini date; v_n int := p_ate - p_de + 1; v jsonb;
begin
  select min(a.data) into v_ini from ag_agendamentos a where a.barbearia_id = b;
  with vt as materialized (select * from ag_rel_visitas(b, ag_hoje())),
  pr as materialized (select * from vt where vt.data between p_de and p_ate),
  -- valor de cada comanda: serviços fora do clube e produtos
  cm as materialized (
    select p.id, p.barbeiro_id, p.pk, p.clube, p.minutos,
           coalesce((select sum(i.valor_final) from ag_agendamento_servicos i where i.agendamento_id = p.id and not i.is_clube), 0)
             + coalesce((select sum(x.valor_final) from ag_vendas_produtos x where x.agendamento_id = p.id), 0) valor,
           exists(select 1 from ag_vendas_produtos x where x.agendamento_id = p.id) produto,
           exists(select 1 from ag_agendamento_servicos i where i.agendamento_id = p.id and i.tipo = 'adicional') adicional
      from pr p where p.concl),
  -- as chaves de uma pessoa: o telefone (ou nome) e, quando um dos lados só tem o nome, o nome
  ks as materialized (select vt.data, 'p' || vt.pk k, false s from vt union all select vt.data, 'n' || vt.nm, vt.solto from vt),
  dv as (select p.barbeiro_id, p.pk, min(p.data) d, min(p.nm) nm, bool_or(p.solto) s from pr p where p.sabe group by grouping sets ((p.pk), (p.barbeiro_id, p.pk))),
  dk as (select 'p' || d.pk k, false s, d.pk from (select distinct pk from dv) d union select 'n' || d.nm, d.s, d.pk from dv d),
  antes as materialized (select distinct dk.pk from dk join ks on ks.k = dk.k and ks.data < p_de where left(dk.k, 1) = 'p' or dk.s or ks.s),
  nv as (select dv.barbeiro_id, count(*) filter (where a.pk is null) novos, count(*) filter (where a.pk is not null) voltaram
           from dv left join antes a on a.pk = dv.pk group by dv.barbeiro_id),
  -- retorno: quem veio até p_dias antes, com o prazo para voltar já completo
  rb as materialized (select t.barbeiro_id, t.pk, min(t.data) d, min(t.nm) nm, bool_or(t.solto) s from vt t
          where t.sabe and t.data between p_de - p_dias and v_ate - p_dias group by grouping sets ((t.pk), (t.barbeiro_id, t.pk))),
  rk as (select r.barbeiro_id, r.pk, r.d, 'p' || r.pk k, false s from rb r union all select r.barbeiro_id, r.pk, r.d, 'n' || r.nm, r.s from rb r),
  rv as materialized (select distinct rk.barbeiro_id, rk.pk from rk join ks on ks.k = rk.k and ks.data > rk.d and ks.data <= rk.d + p_dias
                       where left(rk.k, 1) = 'p' or rk.s or ks.s),
  el as materialized (select distinct r.barbeiro_id, r.pk from rb r join vt e on e.barbeiro_id = r.barbeiro_id and e.pk = r.pk where e.data > r.d and e.data <= r.d + p_dias),
  re as (select r.barbeiro_id, count(*) base, count(v.pk) ok,
                count(el.pk) ele
           from rb r left join rv v on v.pk = r.pk and coalesce(v.barbeiro_id::text, '') = coalesce(r.barbeiro_id::text, '')
                left join el on el.pk = r.pk and el.barbeiro_id = r.barbeiro_id group by r.barbeiro_id),
  a1 as (select p.barbeiro_id, count(*) atend, count(distinct p.pk) clientes, count(*) filter (where not p.sabe) sem_nome, sum(p.minutos) minutos,
                sum(p.minutos) filter (where p.clube) min_clube, count(*) filter (where p.clube) cl_visitas, count(distinct p.pk) filter (where p.clube) cl_clientes
           from pr p group by grouping sets ((), (p.barbeiro_id))),
  a2 as (select c.barbeiro_id, count(*) concl, count(*) filter (where not c.clube) av_atend, count(distinct c.pk) filter (where not c.clube) av_clientes,
                coalesce(sum(c.valor) filter (where not c.clube), 0) av_valor, coalesce(sum(c.minutos) filter (where not c.clube), 0) av_min,
                count(*) filter (where c.produto) com_produto, count(*) filter (where c.adicional) com_adicional, count(*) filter (where c.produto or c.adicional) extras
           from cm c group by grouping sets ((), (c.barbeiro_id))),
  oc as (select o.barbeiro_id, sum(ag_rel_min(o.ocupado)) ocup, sum(ag_rel_min(o.aberto)) aberto, count(*) dias
           from ag_rel_ocup(b, p_de, p_ate) o group by grouping sets ((), (o.barbeiro_id))),
  -- faltas e desmarcados pelo cliente: os meses importados só trazem o que foi feito, então ficam fora desta conta
  fl as (select g.barbeiro_id, g.status, g.is_clube, g.id,
                case when g.status = 'concluido' or g.status = 'confirmado' then 0
                     when exists(select 1 from ag_agendamentos y where y.barbeiro_id = g.barbeiro_id and y.data = g.data and y.status in ('concluido', 'confirmado')
                                   and y.inicio < g.fim and y.fim > g.inicio) then 0
                     else (select coalesce(sum(i.preco), 0) from ag_agendamento_servicos i where i.agendamento_id = g.id and not i.is_clube) end perda
           from ag_agendamentos g where g.barbearia_id = b and g.imp_mes_id is null and g.data between p_de and v_ate
            and (g.status in ('concluido', 'nao_compareceu') or (g.status = 'confirmado' and (g.data + g.fim) <= ag_agora())
                 or (g.status = 'cancelado' and g.cancelado_por = 'cliente'))),
  a3 as (select f.barbeiro_id, count(*) marcados, count(*) filter (where f.status = 'nao_compareceu') faltas,
                count(*) filter (where f.status = 'cancelado') desmarcados, sum(f.perda) perda
           from fl f group by grouping sets ((), (f.barbeiro_id))),
  q as (select null::uuid bid, null::text nome, (p_rel->>'servicos')::numeric serv, (p_rel->>'produtos')::numeric prod, (p_rel->'clube'->>'usado')::numeric clube
        union all select (e->>'barbeiro_id')::uuid, e->>'nome', (e->>'servicos')::numeric, (e->>'produtos')::numeric, (e->>'fatia_clube')::numeric
          from jsonb_array_elements(p_rel->'barbeiros') e),
  j as (select q.bid, jsonb_build_object('barbeiro_id', q.bid, 'nome', q.nome,
      'bruto', q.serv + q.prod + q.clube, 'servicos', q.serv, 'produtos', q.prod, 'clube', q.clube,
      'atendimentos', coalesce(a1.atend, 0), 'clientes', coalesce(a1.clientes, 0), 'sem_nome', coalesce(a1.sem_nome, 0),
      'ticket_atend', round((q.serv + q.prod + q.clube) / nullif(a1.atend, 0), 2), 'ticket_cliente', round((q.serv + q.prod + q.clube) / nullif(a1.clientes, 0), 2),
      'av_atend', coalesce(a2.av_atend, 0), 'av_clientes', coalesce(a2.av_clientes, 0), 'av_valor', coalesce(a2.av_valor, 0),
      'av_ticket_atend', round(a2.av_valor / nullif(a2.av_atend, 0), 2), 'av_ticket_cliente', round(a2.av_valor / nullif(a2.av_clientes, 0), 2),
      'ocup_min', coalesce(oc.ocup, 0), 'aberto_min', coalesce(oc.aberto, 0), 'ocup_pct', round(100.0 * oc.ocup / nullif(oc.aberto, 0), 1), 'dias', coalesce(oc.dias, 0),
      'horas', round(coalesce(a1.minutos, 0) / 60.0, 1), 'por_hora', round((q.serv + q.prod + q.clube) * 60 / nullif(a1.minutos, 0), 2),
      'horas_clube', round(coalesce(a1.min_clube, 0) / 60.0, 1), 'clube_pct', round(100.0 * coalesce(a1.min_clube, 0) / nullif(a1.minutos, 0), 1),
      'hora_clube', round(q.clube * 60 / nullif(a1.min_clube, 0), 2), 'hora_avulso', round(a2.av_valor * 60 / nullif(a2.av_min, 0), 2),
      'clube_visitas', coalesce(a1.cl_visitas, 0), 'clube_clientes', coalesce(a1.cl_clientes, 0),
      'clube_por_mes', case when v_ate - p_de + 1 >= 14 then round(a1.cl_visitas * 30.0 / (v_ate - p_de + 1) / nullif(a1.cl_clientes, 0), 1) end,
      'concluidos', coalesce(a2.concl, 0), 'extras', coalesce(a2.extras, 0), 'com_produto', coalesce(a2.com_produto, 0), 'com_adicional', coalesce(a2.com_adicional, 0),
      'extras_pct', round(100.0 * a2.extras / nullif(a2.concl, 0), 1)) || jsonb_build_object(
      -- menos de 30 dias de histórico antes do período: todo mundo pareceria novo
      'novos', case when p_de - v_ini >= 30 then coalesce(nv.novos, 0) end, 'voltaram', case when p_de - v_ini >= 30 then coalesce(nv.voltaram, 0) end,
      'retorno_base', case when p_de - p_dias >= v_ini then coalesce(re.base, 0) end, 'retorno_ok', case when p_de - p_dias >= v_ini then coalesce(re.ok, 0) end,
      'retorno_pct', case when p_de - p_dias >= v_ini then round(100.0 * re.ok / nullif(re.base, 0), 1) end,
      'retorno_ele_pct', case when p_de - p_dias >= v_ini and q.bid is not null then round(100.0 * re.ele / nullif(re.base, 0), 1) end,
      'marcados', coalesce(a3.marcados, 0), 'faltas', coalesce(a3.faltas, 0), 'desmarcados', coalesce(a3.desmarcados, 0), 'perda', coalesce(a3.perda, 0),
      'faltas_pct', round(100.0 * a3.faltas / nullif(a3.marcados, 0), 1), 'desmarcados_pct', round(100.0 * a3.desmarcados / nullif(a3.marcados, 0), 1)) o
    from q left join a1 on a1.barbeiro_id is not distinct from q.bid left join a2 on a2.barbeiro_id is not distinct from q.bid
           left join oc on oc.barbeiro_id is not distinct from q.bid left join a3 on a3.barbeiro_id is not distinct from q.bid
           left join nv on nv.barbeiro_id is not distinct from q.bid left join re on re.barbeiro_id is not distinct from q.bid)
  select jsonb_build_object('geral', (select j.o - 'barbeiro_id' - 'nome' - 'retorno_ele_pct' from j where j.bid is null),
    'barbeiros', coalesce((select jsonb_agg(j.o order by (j.o->>'bruto')::numeric desc, j.o->>'nome') from j
       where j.bid is not null and ((j.o->>'atendimentos')::int > 0 or (j.o->>'bruto')::numeric > 0)), '[]'::jsonb)) into v;
  return v;
end; $$;

-- Quanto o mês de hoje deve fechar: o que já entrou, o que está marcado e a média do mesmo dia da semana (últimas 4 semanas)
create or replace function ag_rel_previsao(b uuid) returns jsonb
language plpgsql stable set search_path = public set jit = off as $$
declare v_h date := ag_hoje(); v_i date := date_trunc('month', v_h)::date; v_f date := (v_i + interval '1 month' - interval '1 day')::date;
        v_feito numeric; v_total numeric; v_marc numeric; v_cl numeric; v_ant numeric;
begin
  with dia as materialized (
    select d.d::date d,
      coalesce((select sum(i.valor_final) from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
                 where g.barbearia_id = b and g.data = d.d::date and g.status = 'concluido' and not i.is_clube), 0)
      + coalesce((select sum(p.valor_final) from ag_vendas_produtos p where p.barbearia_id = b and p.data = d.d::date), 0) feito,
      coalesce((select sum(i.preco) from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
                 where g.barbearia_id = b and g.data = d.d::date and g.status = 'confirmado' and not i.is_clube), 0) marcado,
      exists(select 1 from ag_agendamentos g where g.barbearia_id = b and g.data = d.d::date and g.status in ('concluido', 'confirmado')) tem
      from generate_series(least(v_i, v_h - 28)::timestamp, v_f::timestamp, interval '1 day') d(d)),
  md as (select extract(dow from dia.d)::int w, avg(dia.feito + dia.marcado) m from dia where dia.d between v_h - 28 and v_h - 1 and dia.tem group by 1)
  select sum(x.feito), sum(x.marcado),
         -- dia bem perto (até 2 dias) e sem ninguém marcado = fechado
         sum(case when x.d < v_h or (not x.tem and x.d <= v_h + 2) then x.feito + x.marcado else greatest(x.feito + x.marcado, coalesce(md.m, 0)) end)
    into v_feito, v_marc, v_total
    from dia x left join md on md.w = extract(dow from x.d)::int where x.d between v_i and v_f;
  v_cl := (ag_clube_pool(b, v_i, v_h)->>'valor')::numeric;
  v_ant := (ag_clube_pool(b, (v_i - interval '1 month')::date, v_i - 1)->>'valor')::numeric;
  return jsonb_build_object('mes', v_i, 'feito', round(v_feito, 2), 'marcado', round(v_marc, 2), 'avulso', round(v_total, 2), 'clube_ate_hoje', round(v_cl, 2),
    'clube', round(greatest(v_cl, v_ant), 2), 'clube_do_mes_passado', v_ant > v_cl, 'total', round(v_total + greatest(v_cl, v_ant), 2));
end; $$;

-- Dia a dia (para os gráficos): serviços e produtos finalizados e quantos atendimentos, do clube e avulsos
create or replace function ag_rel_dias(b uuid, p_de date, p_ate date) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('d', x.d, 's', x.s, 'p', x.p, 'n', x.n, 'c', x.c) order by x.d), '[]'::jsonb) from (
    select d.d::date d, coalesce(sv.s, 0) s, coalesce(pr.p, 0) p, coalesce(at.n, 0) n, coalesce(at.c, 0) c
      from generate_series(p_de::timestamp, least(p_ate, ag_hoje())::timestamp, interval '1 day') d(d)
      left join (select g.data, sum(i.valor_final) s from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
                  where g.barbearia_id = b and g.data between p_de and p_ate and g.status = 'concluido' and not i.is_clube group by 1) sv on sv.data = d.d::date
      left join (select v.data, sum(v.valor_final) p from ag_vendas_produtos v where v.barbearia_id = b and v.data between p_de and p_ate group by 1) pr on pr.data = d.d::date
      left join (select g.data, count(*) n, count(*) filter (where g.is_clube) c from ag_agendamentos g where g.barbearia_id = b and g.data between p_de and p_ate
                    and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= ag_agora())) group by 1) at on at.data = d.d::date) x $$;

create or replace function ag_x_relatorio_mais(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public set jit = off as $$
declare v_de date := coalesce(nullif(d->>'de', '')::date, date_trunc('month', ag_hoje())::date); v_ate date := coalesce(nullif(d->>'ate', '')::date, ag_hoje());
        v_dias int := coalesce((select g.rel_retorno_dias from ag_config g where g.barbearia_id = b), 45);
        v_ini date; v_pd date; v_pa date; v_at jsonb; v_an jsonb; v_mapa jsonb;
begin
  if v_ate < v_de or v_ate - v_de > 400 then return jsonb_build_object('ok', false, 'motivo', 'periodo'); end if;
  select min(a.data) into v_ini from ag_agendamentos a where a.barbearia_id = b;
  v_at := ag_rel_numeros(b, v_de, v_ate, ag_x_relatorio(b, d), v_dias);
  -- período anterior: os mesmos dias do mês passado (mês inteiro com mês inteiro) ou os dias logo antes
  if extract(day from v_de) = 1 and date_trunc('month', v_de) = date_trunc('month', v_ate) then
    v_pd := (v_de - interval '1 month')::date;
    v_pa := case when v_ate = (v_de + interval '1 month' - interval '1 day')::date then v_de - 1 else least((v_ate - interval '1 month')::date, v_de - 1) end;
  else v_pa := v_de - 1; v_pd := v_de - (v_ate - v_de + 1); end if;
  if v_pd >= v_ini then
    v_an := ag_rel_numeros(b, v_pd, v_pa, ag_x_relatorio(b, jsonb_build_object('de', v_pd, 'ate', v_pa)), v_dias);
    if (v_an->'geral'->>'atendimentos')::int = 0 then v_an := null; end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('dow', z.w, 'hora', z.h, 'pct', round(100.0 * z.o / z.a), 'livres', round((z.a - z.o) / 60.0 / z.n, 1)) order by z.w, z.h), '[]'::jsonb) into v_mapa
    from (select extract(dow from o.data)::int w, h.h, sum(ag_rel_min(o.ocupado * int4multirange(int4range(h.h * 60, h.h * 60 + 60)))) o,
                 sum(ag_rel_min(o.aberto * int4multirange(int4range(h.h * 60, h.h * 60 + 60)))) a, count(distinct o.data) n
            from ag_rel_ocup(b, v_de, v_ate) o cross join generate_series(5, 23) h(h) group by 1, 2) z where z.a > 0;
  return jsonb_build_object('ok', true, 'de', v_de, 'ate', v_ate, 'desde', v_ini, 'retorno_dias', v_dias,
    'geral', v_at->'geral', 'barbeiros', v_at->'barbeiros',
    'anterior', case when v_an is not null then jsonb_build_object('de', v_pd, 'ate', v_pa, 'dias', ag_rel_dias(b, v_pd, v_pa)) || v_an end,
    'dias', ag_rel_dias(b, v_de, v_ate),
    'mapa', v_mapa, 'importado', exists(select 1 from ag_agendamentos g where g.barbearia_id = b and g.data between v_de and v_ate and g.imp_mes_id is not null),
    'previsao', case when date_trunc('month', v_de) = date_trunc('month', ag_hoje()) and v_ate >= ag_hoje() then ag_rel_previsao(b) end);
end; $$;

-- Melhores clientes do período e clientes sumidos (vinham sempre e pararam). Tem nome e telefone: pede o acesso Clientes.
create or replace function ag_x_relatorio_clientes(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public set jit = off as $$
declare v_de date := coalesce(nullif(d->>'de', '')::date, date_trunc('month', ag_hoje())::date); v_ate date := coalesce(nullif(d->>'ate', '')::date, ag_hoje());
        v_h date := ag_hoje(); v_dias int := coalesce((select g.rel_retorno_dias from ag_config g where g.barbearia_id = b), 45); v_m jsonb; v_s jsonb; v_n int;
begin
  if v_ate < v_de then return jsonb_build_object('ok', false, 'motivo', 'periodo'); end if;
  with p as (select t.pk, max(t.nome) nome, count(*) visitas, max(t.data) ultima,
               sum(coalesce((select sum(i.valor_final) from ag_agendamento_servicos i where t.concl and i.agendamento_id = t.id and not i.is_clube), 0)
                 + coalesce((select sum(x.valor_final) from ag_vendas_produtos x where x.agendamento_id = t.id), 0)) gasto
               from ag_rel_visitas(b, v_ate) t where t.data >= v_de and t.sabe group by t.pk),
  m as (select r.assinante_chave ch, sum(r.valor) v from ag_clube_receb r where r.barbearia_id = b and r.data between v_de and v_ate and r.assinante_chave is not null group by 1),
  u as (select coalesce(p.pk, m.ch) pk, p.nome, coalesce(p.visitas, 0) visitas, p.ultima, coalesce(p.gasto, 0) + coalesce(m.v, 0) gasto, coalesce(m.v, 0) mens
          from p full join m on m.ch = p.pk),
  k as (select u.*, row_number() over (order by u.gasto desc, u.visitas desc, u.pk) rg, row_number() over (order by u.visitas desc, u.gasto desc, u.pk) rv from u)
  select coalesce(jsonb_agg(jsonb_build_object('nome', coalesce(c.nome, k.nome, a.nome, 'Sem nome'), 'telefone', c.telefone, 'visitas', k.visitas, 'ultima', k.ultima,
           'gasto', k.gasto, 'mensalidades', k.mens, 'rg', k.rg, 'rv', k.rv) order by k.rg), '[]'::jsonb) into v_m
    from k left join ag_clientes c on c.barbearia_id = b and c.chave = k.pk left join ag_assinantes a on a.barbearia_id = b and a.telefone_chave = k.pk
   where (k.rg <= 20 and k.gasto > 0) or (k.rv <= 20 and k.visitas > 0);

  with vt as materialized (select * from ag_rel_visitas(b, v_h)),
  p as (select t.pk, max(t.nm) nm, max(t.nome) nome, bool_or(t.solto) s, count(distinct t.data) n, min(t.data) pri, max(t.data) ult from vt t where t.sabe group by t.pk),
  x as (select p.*, c.nome cn, c.telefone, greatest(p.ult, c.ultimo_as) u2, (p.ult - p.pri)::numeric / nullif(p.n - 1, 0) media
          from p left join ag_clientes c on c.barbearia_id = b and c.chave = p.pk where p.n >= 3),
  y as (select x.*, v_h - x.u2 parado from x
         where v_h - x.u2 > greatest(v_dias, x.media * 1.5) and v_h - x.u2 <= 365
           and not exists(select 1 from ag_agendamentos g where g.barbearia_id = b and g.status = 'confirmado' and g.data >= v_h
                            and (g.cliente_chave = x.pk or (x.s and ag_imp_norm(g.cliente_nome) = x.nm)))
           -- um lado só com o nome: se alguém com esse nome veio depois, não dá para dizer que sumiu
           and not exists(select 1 from vt o where o.nm = x.nm and o.data > x.ult and (o.solto or x.s))),
  r as (select y.*, row_number() over (order by y.n desc, y.parado, y.pk) o from y)
  select count(*), coalesce(jsonb_agg(jsonb_build_object('nome', coalesce(r.cn, r.nome), 'telefone', r.telefone, 'visitas', r.n, 'ultima', r.u2, 'dias', r.parado, 'media', round(r.media),
           'assinante', exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = r.pk and s.status in ('ativo', 'inadimplente') and not s.excluido))
           order by r.o) filter (where r.o <= 60), '[]'::jsonb) into v_n, v_s from r;
  return jsonb_build_object('ok', true, 'melhores', v_m, 'sumidos', v_s, 'sumidos_total', v_n, 'retorno_dias', v_dias);
end; $$;

select ag_acao_nova('relatorio_mais', 'acesso', '{relatorios}', p_nota => '063 números do relatório');
select ag_acao_nova('relatorio_clientes', 'acesso', '{clientes}', p_nota => '063 melhores clientes e sumidos');
revoke all on function ag_rel_min(int4multirange), ag_rel_visitas(uuid, date), ag_rel_ocup(uuid, date, date), ag_rel_dias(uuid, date, date),
  ag_rel_numeros(uuid, date, date, jsonb, int), ag_rel_previsao(uuid) from public, anon, authenticated;
