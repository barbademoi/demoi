-- 064: o faturamento dia a dia do relatório passa a trazer o clube ("v"), e a soma dos dias fecha com o faturamento bruto. Só leitura.
-- Pode rodar duas vezes.
drop function if exists ag_rel_dias(uuid, date, date);

-- Cada dia: serviços (s), produtos (p), clube (v), atendimentos (n) e quantos do clube (c). p_clube = valor do clube no período, igual ao do relatório.
-- O clube entra no dia do vencimento ou do pagamento (o mesmo critério do relatório). Nos meses fechados do Agenda Serviço, que só trazem
-- o total do mês, ele é repartido pelas horas de clube de cada dia. O que vence depois de hoje e já foi pago fica no último dia.
create or replace function ag_rel_dias(b uuid, p_de date, p_ate date, p_clube numeric) returns jsonb
language sql stable set search_path = public as $$
  with f as (select least(p_ate, ag_hoje()) fim),
  dd as materialized (select d.d::date d from f, generate_series(p_de::timestamp, f.fim::timestamp, interval '1 day') d(d)),
  im as materialized (select m.id, ag_imp_clube_periodo(b, greatest(m.inicio, p_de), least(m.fim, p_ate)) v from ag_imp_meses m
                       where m.barbearia_id = b and m.na_agenda and m.inicio <= p_ate and m.fim >= p_de),
  mi as materialized (select g.imp_mes_id id, g.data, sum(greatest(ag_t2m(g.fim) - ag_t2m(g.inicio), 0))::numeric mn from ag_agendamentos g
                       where g.barbearia_id = b and g.is_clube and g.imp_mes_id in (select im.id from im) and g.data between p_de and p_ate group by 1, 2),
  bruto as (select least(x.ref, f.fim) d, x.valor v from ag_clube_receb_ref(b, p_de, p_ate) x cross join f where not x.coberto
            union all
            select mi.data, im.v * mi.mn / nullif(sum(mi.mn) over (partition by mi.id), 0) from mi join im on im.id = mi.id),
  cl as (select dd.d, coalesce((select sum(q.v) from bruto q where q.d = dd.d), 0) v from dd),
  -- parte de cada dia no total, somando sempre: o arredondamento não deixa centavo sobrando
  ac as (select cl.d, sum(cl.v) over (order by cl.d) ac, sum(cl.v) over () tot, row_number() over (order by cl.d) i, count(*) over () n from cl),
  pt as (select ac.d, round(coalesce(p_clube, 0) * case when ac.i = ac.n then 1 when ac.tot > 0 then ac.ac / ac.tot else ac.i::numeric / ac.n end, 2) v from ac)
  select coalesce(jsonb_agg(jsonb_build_object('d', x.d, 's', x.s, 'p', x.p, 'v', x.v, 'n', x.n, 'c', x.c) order by x.d), '[]'::jsonb) from (
    select dd.d, coalesce(sv.s, 0) s, coalesce(pr.p, 0) p, pt.v - lag(pt.v, 1, 0::numeric) over (order by dd.d) v, coalesce(at.n, 0) n, coalesce(at.c, 0) c
      from dd join pt on pt.d = dd.d
      left join (select g.data, sum(i.valor_final) s from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
                  where g.barbearia_id = b and g.data between p_de and p_ate and g.status = 'concluido' and not i.is_clube group by 1) sv on sv.data = dd.d
      left join (select v.data, sum(v.valor_final) p from ag_vendas_produtos v where v.barbearia_id = b and v.data between p_de and p_ate group by 1) pr on pr.data = dd.d
      left join (select g.data, count(*) n, count(*) filter (where g.is_clube) c from ag_agendamentos g where g.barbearia_id = b and g.data between p_de and p_ate
                    and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= ag_agora())) group by 1) at on at.data = dd.d) x $$;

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
    'anterior', case when v_an is not null then jsonb_build_object('de', v_pd, 'ate', v_pa, 'dias', ag_rel_dias(b, v_pd, v_pa, (v_an->'geral'->>'clube')::numeric)) || v_an end,
    'dias', ag_rel_dias(b, v_de, v_ate, (v_at->'geral'->>'clube')::numeric),
    'mapa', v_mapa, 'importado', exists(select 1 from ag_agendamentos g where g.barbearia_id = b and g.data between v_de and v_ate and g.imp_mes_id is not null),
    'previsao', case when date_trunc('month', v_de) = date_trunc('month', ag_hoje()) and v_ate >= ag_hoje() then ag_rel_previsao(b) end);
end; $$;

revoke all on function ag_rel_dias(uuid, date, date, numeric) from public, anon, authenticated;
