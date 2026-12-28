-- ============================================================================
-- 056: O PAINEL ATUALIZA O BARBERMETA SOZINHO
--
-- Quando a ligação está ligada (nasce desligada, só o dono liga), o painel leva para o BarberMeta da MESMA barbearia:
--   - números: faturamento, comissão e atendimentos de cada profissional e da casa no mês, e a foto do dia;
--   - detalhe: quanto veio de avulso, extras, produtos e clube;
--   - clientes: as visitas finalizadas, a partir do dia seguinte à última que o BarberMeta já tem;
--   - assinantes: nome, plano e preço do plano (sem telefone) de quem está ativo;
--   - pontos: extras, produtos e planos vendidos, pela mesma regra do Turbo de Vendas (nunca em dobro);
--   - aviso de meta: quando alguém chega no Bronze, Prata ou Ouro, uma vez por faixa.
-- Vale sempre o número do painel, inclusive quando é menor (escolha do dono). O número anterior fica no histórico.
--
-- O que NUNCA muda: metas, prêmios, campanha e os meses fechados no BarberMeta; outra barbearia; a estrutura, as funções,
-- as permissões e as tarefas agendadas do BarberMeta. Profissional zerado no painel não zera o que já está lá.
--
-- Roda pelo pg_cron (ag-bm-tick, de minuto em minuto, mas só trabalha a cada 10 minutos ou quando o dono pede).
-- Cria só tabelas e funções ag_*. Pode rodar de novo.
-- ============================================================================
create table if not exists ag_bm_config(
  barbearia_id  uuid primary key,
  ligado        boolean not null default false,
  numeros       boolean not null default true,
  detalhe       boolean not null default true,
  clientes      boolean not null default true,
  clube         boolean not null default true,
  pontos        boolean not null default true,
  avisos        boolean not null default true,
  desde         date,                 -- primeiro dia da ligação: meses e pontos antes disso não mudam
  visitas_desde date,                 -- o BarberMeta já tinha as visitas até a véspera
  pedido_em     timestamptz,          -- "Atualizar agora"
  semeado       boolean not null default false,   -- as faixas que já tinham sido batidas ficaram anotadas sem aviso
  ultimo_em     timestamptz,
  ultimo_ok     boolean,
  ultimo_motivo text,
  mudou_em      timestamptz,
  atualizado_em timestamptz not null default now()
);
create table if not exists ag_bm_log(
  id bigint generated always as identity primary key,
  barbearia_id uuid not null,
  em timestamptz not null default now(),
  modo text not null,                 -- auto | pedido
  resumo jsonb not null
);
create index if not exists ag_bm_log_b on ag_bm_log(barbearia_id, id desc);
-- o que saiu daqui para o BarberMeta: só isso pode ser trocado ou retirado de lá
create table if not exists ag_bm_visitas(
  barbearia_id uuid not null,
  k text not null,                    -- dia|hora|cliente|profissional
  visita_id uuid not null,
  data date not null,
  h text not null,
  primary key (barbearia_id, k)
);
create table if not exists ag_bm_clube(
  barbearia_id uuid not null,
  assinante_id uuid not null,
  clube_id uuid not null,
  primary key (barbearia_id, assinante_id)
);
create table if not exists ag_bm_pontos(
  barbearia_id uuid not null,
  barbeiro_ref uuid not null,
  data date not null,
  servico_id uuid not null,
  antes int not null,                 -- quantidade que já existia lá
  nosso int not null,                 -- quantidade que o painel deixou
  primary key (barbeiro_ref, data, servico_id)
);
create table if not exists ag_bm_faixas(
  barbearia_id uuid not null,
  ano int not null, mes int not null,
  quem text not null,                 -- 'casa' ou o id do profissional no BarberMeta
  faixa text not null,
  avisado boolean not null default false,
  criado_em timestamptz not null default now(),
  primary key (barbearia_id, ano, mes, quem, faixa)
);
create table if not exists ag_bm_dias(barbearia_id uuid not null, data date not null, sinal text not null, primary key (barbearia_id, data));
-- quem vendeu o plano (ponto "Assinatura vendida"): fica mesmo que o contrato seja encerrado depois
create table if not exists ag_plano_vendas(
  id bigint generated always as identity primary key,
  barbearia_id uuid not null,
  assinante_id uuid not null,
  barbeiro_id uuid not null,
  data date not null,
  criado_em timestamptz not null default now(),
  unique (assinante_id, data)
);
do $$ declare t text; begin
  foreach t in array array['ag_bm_config','ag_bm_log','ag_bm_visitas','ag_bm_clube','ag_bm_pontos','ag_bm_faixas','ag_bm_dias','ag_plano_vendas'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from public, anon, authenticated', t);
  end loop;
end $$;
-- aparelhos que já recebem avisos passam a receber também o de meta (uma vez só: quem desmarcar depois fica desmarcado)
do $$ begin
  if not exists(select 1 from ag_bm_config) then
    update ag_push_inscricoes set tipos = tipos || 'meta'::text where not ('meta' = any(tipos));
  end if;
end $$;

-- ---------------------------------------------------------------- nomes: as mesmas regras do BarberMeta (lib/bm2/turbo.ts)
create or replace function ag_bm_norm(p text) returns text language sql immutable set search_path = public as $$
  select btrim(regexp_replace(lower(regexp_replace(normalize(coalesce(p, ''), NFD), E'[\u0300-\u036F]', '', 'g')), '[^a-z0-9]+', ' ', 'g')) $$;

create or replace function ag_bm_tokens(p text) returns text[] language sql immutable set search_path = public as $$
  select coalesce(array_agg(t order by o), '{}') from unnest(string_to_array(ag_bm_norm(p), ' ')) with ordinality x(t, o)
   where length(t) > 1 and t <> all(array['de','da','do','das','dos','so','com','sem','na','no','em','para','pra','mais']) $$;

create or replace function ag_bm_mesmo(a text, b text) returns boolean language sql immutable set search_path = public as $$
  select a = b or (least(length(a), length(b)) >= 4 and (starts_with(a, b) or starts_with(b, a))) $$;

create or replace function ag_bm_parecido(ta text[], tb text[]) returns float8 language sql immutable set search_path = public as $$
  select case when cardinality(ta) = 0 or cardinality(tb) = 0 then 0
    when not exists(select 1 from unnest(ta) x where x <> all(array['capilar','cabelo','barba','corte','facial','masculino','masculina',
                      'simples','completo','completa','express','servico','extra','tratamento'])
                      and exists(select 1 from unnest(tb) y where ag_bm_mesmo(x, y))) then 0
    else ((select count(*) from unnest(ta) x where exists(select 1 from unnest(tb) y where ag_bm_mesmo(x, y)))::float8 / cardinality(ta)
        + (select count(*) from unnest(tb) y where exists(select 1 from unnest(ta) x where ag_bm_mesmo(x, y)))::float8 / cardinality(tb)) / 2 end $$;

-- item da comanda -> extra do catálogo do Turbo (null = não é extra). p_cat: catálogo ativo, na ordem dele.
create or replace function ag_bm_extra(p_cat jsonb, p_item text, p_tipo text) returns uuid
language plpgsql immutable set search_path = public as $$
declare mi uuid; ni float8 := 0; mp uuid; np float8 := 0; x uuid; n float8; p text; v_partes text[];
begin
  select z.id, z.n into mi, ni from (
    select (c->>'id')::uuid id, ag_bm_parecido(ag_bm_tokens(p_item), array(select jsonb_array_elements_text(c->'tk'))) n, o
      from jsonb_array_elements(p_cat) with ordinality q(c, o)
     where ((c->>'produto')::boolean = (p_tipo = 'produto')) and not (c->>'generico')::boolean) z
   where z.n > 0 order by z.n desc, z.o limit 1;
  if mi is not null and ni >= 0.75 then return mi; end if;
  v_partes := array(select btrim(t) from regexp_split_to_table(coalesce(p_item, ''), '\s*[+,/&]\s*|\s+e\s+', 'i') t where btrim(t) <> '');
  if cardinality(v_partes) > 1 then
    foreach p in array v_partes loop
      select z.id, z.n into x, n from (
        select (c->>'id')::uuid id, ag_bm_parecido(ag_bm_tokens(p), array(select jsonb_array_elements_text(c->'tk'))) n, o
          from jsonb_array_elements(p_cat) with ordinality q(c, o)
         where ((c->>'produto')::boolean = (p_tipo = 'produto')) and not (c->>'generico')::boolean) z
       where z.n > 0 order by z.n desc, z.o limit 1;
      if x is not null and n > np then np := n; mp := x; end if;
    end loop;
    if mp is not null and np >= 0.5 then return mp; end if;
  end if;
  if mi is not null and ni >= 0.5 then return mi; end if;
  if p_tipo = 'produto' then
    return (select (c->>'id')::uuid from jsonb_array_elements(p_cat) with ordinality q(c, o) where (c->>'generico')::boolean order by o limit 1); end if;
  return null;
end; $$;

-- o catálogo ativo do Turbo desta barbearia, pronto para comparar ('[]' = Turbo desligado)
create or replace function ag_bm_catalogo(b uuid) returns jsonb language plpgsql stable set search_path = public as $$
declare v_emp uuid; r jsonb;
begin
  if to_regclass('public.bm2_vendas_ligacao') is null or to_regclass('tarefix.extrafix_catalogo') is null then return '[]'; end if;
  select l.empresa_id into v_emp from bm2_vendas_ligacao l where l.barbearia_id = b and l.ativo;
  if v_emp is null then return '[]'; end if;
  -- serviço sem preço (Marketing, por exemplo) não é venda: só o barbeiro marca
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'produto', c.natureza is not distinct from 'produto', 'tk', to_jsonb(c.tk),
           'generico', c.natureza is not distinct from 'produto' and exists(select 1 from unnest(c.tk) t where ag_bm_mesmo(t, 'produto') or ag_bm_mesmo(t, 'produtos')))
           order by coalesce(c.ordem, 0), c.nome), '[]') into r
    from (select k.id, k.natureza, k.ordem, k.nome, k.preco, ag_bm_tokens(k.nome) tk from tarefix.extrafix_catalogo k
           where k.empresa_id = v_emp and k.ativo) c
   where c.natureza is not distinct from 'produto' or coalesce(c.preco, 0) > 0;
  return r;
end; $$;

-- serviços (fora do clube) e produtos vendidos no período (brinde e cortesia, com valor zero, não são venda), com o extra do catálogo e o serviço da campanha de cada um
create or replace function ag_bm_itens(b uuid, p_de date, p_ate date)
returns table(barbeiro_id uuid, data date, tipo text, qtd int, valor numeric, extra uuid, chave text)
language plpgsql stable set search_path = public as $$
declare v_cat jsonb := ag_bm_catalogo(b);
begin
  return query
  with base as (
    select g.barbeiro_id bid, g.data dt, 'servico'::text tp, i.nome nm, 1 q, i.valor_final vl
      from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
     where g.barbearia_id = b and g.data between p_de and p_ate and g.status = 'concluido' and not i.is_clube and i.valor_final > 0
    union all
    select v.barbeiro_id, v.data, 'produto', v.nome, v.qtd::int, v.valor_final
      from ag_vendas_produtos v where v.barbearia_id = b and v.data between p_de and p_ate and v.valor_final > 0),
  nomes as materialized (select z.tp, z.nm, case when jsonb_array_length(v_cat) > 0 then ag_bm_extra(v_cat, z.nm, z.tp) end ex
                           from (select distinct base.tp, base.nm from base) z)
  select x.bid, x.dt, x.tp, x.q, x.vl, n.ex, m.servico_chave
    from base x join nomes n on n.tp = x.tp and n.nm is not distinct from x.nm
    left join bm2_vendas_mapa m on m.barbearia_id = b and m.catalogo_id = n.ex;
end; $$;

-- em que faixa o valor está (mesma conta do BarberMeta)
create or replace function ag_bm_faixa(p_valor numeric, p_bronze numeric, p_prata numeric, p_ouro numeric) returns jsonb
language sql immutable set search_path = public as $$
  with l as (select * from (values ('bronze', 1, coalesce(p_bronze, 0)), ('prata', 2, coalesce(p_prata, 0)), ('ouro', 3, coalesce(p_ouro, 0))) x(f, o, alvo) where alvo > 0),
       a as (select * from l where coalesce(p_valor, 0) >= alvo order by alvo desc, o desc limit 1),
       p as (select * from l where coalesce(p_valor, 0) < alvo order by alvo, o limit 1)
  select jsonb_build_object('faixa', (select f from a), 'nivel', coalesce((select o from a), 0), 'proxima', (select f from p),
                            'falta', (select round(alvo - coalesce(p_valor, 0), 2) from p)) $$;

create or replace function ag_bm_fechado(b uuid, p_mes date) returns boolean language plpgsql stable set search_path = public as $$
begin return exists(select 1 from meses_fechados f where f.barbearia_id = b and f.mes = extract(month from p_mes)::int and f.ano = extract(year from p_mes)::int); end; $$;

-- ---------------------------------------------------------------- 1. números do mês (r = o Relatório do painel no período)
create or replace function ag_bm_numeros(b uuid, p_mes date, r jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_mes int := extract(month from p_mes); v_ano int := extract(year from p_mes); v_base text; e record;
  v_f numeric; v_c numeric; v_a numeric; v_n int; v_tem boolean; v_esp numeric; v_muda boolean; v_mud int := 0;
  v_lista jsonb := '[]'; v_meta uuid; v_mf numeric; v_mn int; v_cf numeric; v_cn int := 0; v_casa jsonb;
begin
  select case when coalesce(z.modo_meta, 'comissao') = 'ambos' then coalesce(z.base_meta, 'comissao') else coalesce(z.modo_meta, 'comissao') end
    into v_base from barbearias z where z.id = b;
  for e in
    select x.nome, y.id ref, greatest(round(x.servicos + x.produtos + x.fatia_clube, 2), 0) fat,
           greatest(round(x.total_comissao, 2), 0) com, coalesce(x.atendimentos, 0) n
      from jsonb_to_recordset(r->'barbeiros') x(barbeiro_id uuid, nome text, servicos numeric, produtos numeric, fatia_clube numeric,
                                                total_comissao numeric, atendimentos int)
      join ag_barbeiros a on a.id = x.barbeiro_id and a.barbearia_id = b
      left join barbeiros y on y.id = a.barbeiro_ref and y.barbearia_id = b
     order by a.ordem, x.nome
  loop
    v_cn := v_cn + e.n; v_tem := false; v_f := null; v_c := null; v_a := null; v_n := null; v_muda := false;
    if e.ref is not null then
      select q.valor_faturamento, q.valor_comissao, q.comissao_acumulada, q.numero_atendimentos, true into v_f, v_c, v_a, v_n, v_tem
        from lancamentos q where q.barbearia_id = b and q.barbeiro_id = e.ref and q.mes = v_mes and q.ano = v_ano;
      v_tem := coalesce(v_tem, false);
      v_esp := case when v_base = 'faturamento' then e.fat else e.com end;
      -- zerado aqui não zera lá (mesma proteção do BarberMeta)
      v_muda := (e.fat > 0 or e.com > 0 or e.n > 0) and (not v_tem or (v_f, v_c, v_a, v_n) is distinct from (e.fat, e.com, v_esp, e.n));
      if v_muda then
        insert into lancamentos(barbearia_id, barbeiro_id, mes, ano, modo, valor_faturamento, valor_comissao, comissao_acumulada, numero_atendimentos)
        values (b, e.ref, v_mes, v_ano, 'direto', e.fat, e.com, v_esp, e.n)
        on conflict (barbearia_id, barbeiro_id, mes, ano) do update set modo = 'direto', valor_faturamento = excluded.valor_faturamento,
          valor_comissao = excluded.valor_comissao, comissao_acumulada = excluded.comissao_acumulada, numero_atendimentos = excluded.numero_atendimentos;
        v_mud := v_mud + 1;
      end if;
    end if;
    v_lista := v_lista || jsonb_build_object('nome', e.nome, 'ligado', e.ref is not null, 'muda', v_muda,
      'aqui', jsonb_build_array(e.fat, e.com, e.n), 'la', case when v_tem then jsonb_build_array(coalesce(v_f, 0), coalesce(v_c, v_a, 0), coalesce(v_n, 0)) end);
  end loop;

  v_cf := greatest(round((r->>'bruto')::numeric, 2), 0);
  select m.id, coalesce(m.faturamento_acumulado, 0), m.numero_atendimentos into v_meta, v_mf, v_mn
    from metas m where m.barbearia_id = b and m.mes = v_mes and m.ano = v_ano;
  v_muda := false;
  if v_meta is not null then
    v_cf := case when v_cf = 0 then v_mf else v_cf end; v_cn := case when v_cn = 0 then v_mn else v_cn end;
    v_muda := (v_mf, v_mn) is distinct from (v_cf, v_cn);
    if v_muda then
      update metas set faturamento_acumulado = v_cf, numero_atendimentos = v_cn where id = v_meta and barbearia_id = b;
      v_mud := v_mud + 1;
    end if;
  end if;
  v_casa := jsonb_build_object('muda', v_muda, 'aqui', jsonb_build_array(v_cf, v_cn), 'la', case when v_meta is not null then jsonb_build_array(v_mf, v_mn) end);
  return jsonb_build_object('mudou', v_mud, 'lista', v_lista, 'casa', v_casa, 'base', v_base);
end; $$;

-- a foto do acumulado de cada dia (o gráfico do mês): só dos dias da ligação para cá
create or replace function ag_bm_foto(b uuid, p_dia date, r jsonb) returns int
language plpgsql set search_path = public as $$
declare v_base text; k int;
begin
  select case when coalesce(z.modo_meta, 'comissao') = 'ambos' then coalesce(z.base_meta, 'comissao') else coalesce(z.modo_meta, 'comissao') end
    into v_base from barbearias z where z.id = b;
  insert into lancamentos_diarios(barbearia_id, barbeiro_id, data, valor, atualizado_em)
  select b, y.id, p_dia, v.valor, now()
    from jsonb_to_recordset(r->'barbeiros') x(barbeiro_id uuid, servicos numeric, produtos numeric, fatia_clube numeric, total_comissao numeric)
    join ag_barbeiros a on a.id = x.barbeiro_id and a.barbearia_id = b
    join barbeiros y on y.id = a.barbeiro_ref and y.barbearia_id = b
    cross join lateral (select round(case when v_base = 'faturamento' then x.servicos + x.produtos + x.fatia_clube else x.total_comissao end, 2) valor) v
   where v.valor > 0
  on conflict (barbeiro_id, data) do update set valor = excluded.valor, atualizado_em = now()
    where lancamentos_diarios.barbearia_id = b and lancamentos_diarios.valor is distinct from excluded.valor;
  get diagnostics k = row_count;
  return k;
end; $$;

-- dias que já passaram e mudaram no painel (arquivo trazido, venda editada): refaz a foto deles e dos seguintes
create or replace function ag_bm_fotos_passadas(b uuid, p_de date, p_ate date, p_max int) returns int
language plpgsql set search_path = public as $$
declare v_ini date; x record; k int := 0;
begin
  if p_ate < p_de then return 0; end if;
  for x in
    with d as (select z::date dia from generate_series(p_de, p_ate, interval '1 day') z),
    s as (select d.dia, md5(concat_ws('|',
            (select concat_ws(',', count(distinct g.id), count(*), sum(i.valor_final), sum(i.comissao_valor), count(*) filter (where i.is_clube))
               from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
              where g.barbearia_id = b and g.data = d.dia and g.status = 'concluido'),
            (select concat_ws(',', count(*), sum(v.valor_final), sum(v.comissao_valor)) from ag_vendas_produtos v where v.barbearia_id = b and v.data = d.dia),
            (select concat_ws(',', count(*), sum(c.valor)) from ag_clube_receb c where c.barbearia_id = b and c.data = d.dia))) sinal from d)
    select s.dia, s.sinal, q.sinal is distinct from s.sinal as novo from s left join ag_bm_dias q on q.barbearia_id = b and q.data = s.dia order by s.dia
  loop
    if v_ini is null and x.novo then v_ini := x.dia; end if;
    if v_ini is null then continue; end if;
    if k >= p_max then   -- o resto fica para a próxima rodada
      update ag_bm_dias set sinal = '' where barbearia_id = b and data = x.dia; continue; end if;
    perform ag_bm_foto(b, x.dia, ag_x_relatorio(b, jsonb_build_object('de', date_trunc('month', x.dia)::date, 'ate', x.dia)));
    insert into ag_bm_dias(barbearia_id, data, sinal) values (b, x.dia, x.sinal) on conflict (barbearia_id, data) do update set sinal = excluded.sinal;
    k := k + 1;
  end loop;
  return k;
end; $$;

-- ---------------------------------------------------------------- 2. de onde veio o faturamento
create or replace function ag_bm_detalhe(b uuid, p_de date, p_ate date, r jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_dados jsonb; v_ant jsonb; v_mes int := extract(month from p_de); v_ano int := extract(year from p_de); v_ex boolean; v_i date; v_f date;
begin
  v_ex := exists(select 1 from jsonb_array_elements(ag_bm_catalogo(b)) c where not (c->>'produto')::boolean);
  select min(g.data), max(g.data) into v_i, v_f from ag_agendamentos g where g.barbearia_id = b and g.data between p_de and p_ate and g.status = 'concluido';
  if v_i is null then return jsonb_build_object('mudou', 0); end if;
  with ext as (select i.barbeiro_id bid, sum(i.valor) v from ag_bm_itens(b, p_de, p_ate) i where i.tipo = 'servico' and i.extra is not null group by 1),
  vis as (select z.bid, count(*) filter (where z.clube) c, count(*) filter (where not z.clube and z.sv > 0) a from (
            select g.barbeiro_id bid, g.data, g.inicio, ag_bm_norm(g.cliente_nome), count(i.id) sv,
                   bool_or(coalesce(i.is_clube, false)) or (count(i.id) > 0 and coalesce(sum(i.valor_final), 0) = 0
                     and not exists(select 1 from ag_vendas_produtos v where v.agendamento_id = any(array_agg(g.id)))) clube
              from ag_agendamentos g left join ag_agendamento_servicos i on i.agendamento_id = g.id
             where g.barbearia_id = b and g.data between p_de and p_ate and g.status = 'concluido'
             group by 1, 2, 3, 4) z group by 1),
  l as (select coalesce(y.id, a.id) id, coalesce(y.nome, a.nome) nome, round(x.fatia_clube, 2) cl, round(x.produtos, 2) pr,
               least(coalesce(ext.v, 0), greatest(x.servicos, 0)) ex, x.servicos sv, coalesce(vis.c, 0) vc, coalesce(vis.a, 0) va
          from jsonb_to_recordset(r->'barbeiros') x(barbeiro_id uuid, servicos numeric, produtos numeric, fatia_clube numeric)
          join ag_barbeiros a on a.id = x.barbeiro_id and a.barbearia_id = b
          left join barbeiros y on y.id = a.barbeiro_ref and y.barbearia_id = b
          left join ext on ext.bid = a.id left join vis on vis.bid = a.id)
  select jsonb_build_object('inicio', v_i, 'fim', v_f, 'quadro', true, 'extras', v_ex, 'barbeiros', jsonb_agg(jsonb_build_object(
           'barbeiro_id', l.id, 'nome', l.nome, 'visitasClube', l.vc, 'visitasAvulsas', l.va,
           'partes', jsonb_build_object('assinaturas', greatest(l.cl, 0), 'avulso', greatest(l.sv - l.ex, 0), 'extras', l.ex, 'produtos', greatest(l.pr, 0)))
           order by l.cl + l.sv + l.pr desc, l.nome)) into v_dados
    from l where l.cl + l.sv + l.pr > 0 or l.vc + l.va > 0;
  if v_dados->'barbeiros' is null or v_dados->'barbeiros' = 'null'::jsonb then return jsonb_build_object('mudou', 0); end if;
  select p.dados into v_ant from bm2_faturamento_partes p where p.barbearia_id = b and p.ano = v_ano and p.mes = v_mes;
  if v_ant is not distinct from v_dados then return jsonb_build_object('mudou', 0, 'fim', v_f); end if;
  insert into bm2_faturamento_partes(barbearia_id, ano, mes, dados, atualizado_em) values (b, v_ano, v_mes, v_dados, now())
  on conflict (barbearia_id, ano, mes) do update set dados = excluded.dados, atualizado_em = now();
  return jsonb_build_object('mudou', 1, 'fim', v_f, 'fim_antes', v_ant->>'fim');
end; $$;

-- ---------------------------------------------------------------- 3. visitas dos clientes (sem telefone)
create or replace function ag_bm_visitas_levar(b uuid, p_desde date) returns jsonb
language plpgsql set search_path = public as $$
declare v_hoje date := ag_hoje(); v_de date := greatest(p_desde, ag_hoje() - 35); v jsonb; n_e int; n_m int; n_s int;
begin
  with nm as (   -- o nome do profissional do jeito que o BarberMeta já usa nas visitas
    select a.id, y.id ref, coalesce(
             (select q.barbeiro_nome from bm2_visitas q where q.barbearia_id = b and q.barbeiro_nome <> ''
                 and (q.barbeiro_id = y.id or (y.id is null and ag_bm_norm(q.barbeiro_nome) in (ag_bm_norm(a.nome), ag_bm_norm(a.apelido))))
               order by q.data desc, q.criada_em desc limit 1), y.nome, a.nome) nome
      from ag_barbeiros a left join barbeiros y on y.id = a.barbeiro_ref and y.barbearia_id = b where a.barbearia_id = b),
  g as (select x.id, x.data, to_char(x.inicio, 'HH24:MI') hora, x.cliente_nome, ag_bm_norm(x.cliente_nome) chave, nm.ref, left(nm.nome, 80) prof, x.criado_em
          from ag_agendamentos x join nm on nm.id = x.barbeiro_id
         where x.barbearia_id = b and x.status = 'concluido' and x.data between v_de and v_hoje and ag_bm_norm(x.cliente_nome) <> ''),
  s as (select g.id, coalesce(jsonb_agg(jsonb_build_object('n', left(btrim(i.nome), 80), 'v', i.valor_final) order by i.id)
                     filter (where not (i.is_clube and i.nome = 'Serviço do clube')), '[]') l, coalesce(sum(i.valor_final), 0) v,
               bool_or(i.is_clube) cl, count(*) n from g join ag_agendamento_servicos i on i.agendamento_id = g.id group by 1),
  p as (select g.id, jsonb_agg(jsonb_build_object('n', left(btrim(v.nome), 80), 'v', v.valor_final) order by v.id) l, sum(v.valor_final) v
          from g join ag_vendas_produtos v on v.agendamento_id = g.id group by 1),
  c as (select g.data, g.hora, left(g.chave, 120) chave, g.prof, min(g.ref::text) ref, min(left(btrim(g.cliente_nome), 120)) cliente,
               coalesce(jsonb_agg(s.l order by g.criado_em, g.id) filter (where s.l is not null), '[]') sl,
               coalesce(jsonb_agg(p.l order by g.criado_em, g.id) filter (where p.l is not null), '[]') pl,
               coalesce(sum(s.v), 0) + coalesce(sum(p.v), 0) valor, coalesce(bool_or(s.cl), false) cl, coalesce(sum(s.n), 0) ns
          from g left join s on s.id = g.id left join p on p.id = g.id group by 1, 2, 3, 4)
  select coalesce(jsonb_agg(jsonb_build_object('data', c.data, 'hora', c.hora, 'chave', c.chave, 'prof', c.prof, 'ref', c.ref, 'cliente', c.cliente,
           'valor', c.valor, 'assinatura', c.cl or (c.valor = 0 and c.ns > 0 and c.pl = '[]'),
           'servicos', (select coalesce(jsonb_agg(e), '[]') from jsonb_array_elements(c.sl) z, jsonb_array_elements(z) e),
           'produtos', (select coalesce(jsonb_agg(e), '[]') from jsonb_array_elements(c.pl) z, jsonb_array_elements(z) e))), '[]') into v from c;

  -- saiu da agenda finalizada aqui: sai de lá também (só o que foi o painel que levou)
  with fora as (delete from ag_bm_visitas t where t.barbearia_id = b and t.data >= v_de
                   and not exists(select 1 from jsonb_to_recordset(v) w(data date, hora text, chave text, prof text)
                                   where t.k = concat_ws('|', w.data, w.hora, w.chave, w.prof)) returning t.visita_id)
  delete from bm2_visitas q using fora where q.id = fora.visita_id and q.barbearia_id = b;
  get diagnostics n_s = row_count;
  -- mudou aqui
  with w as (select concat_ws('|', x.data, x.hora, x.chave, x.prof) k, x.*, md5(to_jsonb(x)::text) h
               from jsonb_to_recordset(v) x(data date, hora text, chave text, prof text, ref uuid, cliente text, valor numeric, assinatura boolean, servicos jsonb, produtos jsonb)),
  t as (update ag_bm_visitas z set h = w.h from w where z.barbearia_id = b and z.k = w.k and z.h <> w.h returning z.visita_id, z.k)
  update bm2_visitas q set cliente = w.cliente, barbeiro_id = w.ref, servicos = w.servicos, produtos = w.produtos, valor = w.valor, assinatura = w.assinatura
    from t join w on w.k = t.k where q.id = t.visita_id and q.barbearia_id = b;
  get diagnostics n_m = row_count;
  -- nova (a que já está lá, por um relatório, fica como está; a que foi apagada lá não volta)
  with w as (select concat_ws('|', x.data, x.hora, x.chave, x.prof) k, x.*, md5(to_jsonb(x)::text) h
               from jsonb_to_recordset(v) x(data date, hora text, chave text, prof text, ref uuid, cliente text, valor numeric, assinatura boolean, servicos jsonb, produtos jsonb)),
  i as (insert into bm2_visitas(barbearia_id, data, hora, cliente, cliente_chave, barbeiro_id, barbeiro_nome, servicos, produtos, valor, assinatura)
        select b, w.data, w.hora, w.cliente, w.chave, w.ref, w.prof, w.servicos, w.produtos, w.valor, w.assinatura from w
         where not exists(select 1 from ag_bm_visitas t where t.barbearia_id = b and t.k = w.k)
        on conflict (barbearia_id, data, hora, cliente_chave, barbeiro_nome) do nothing
        returning id, data, hora, cliente_chave, barbeiro_nome)
  insert into ag_bm_visitas(barbearia_id, k, visita_id, data, h)
  select b, w.k, i.id, w.data, w.h from i join w on w.k = concat_ws('|', i.data, i.hora, i.cliente_chave, i.barbeiro_nome);
  get diagnostics n_e = row_count;
  return jsonb_build_object('entram', n_e, 'mudam', n_m, 'saem', n_s, 'mudou', n_e + n_m + n_s, 'de', v_de);
end; $$;

-- ---------------------------------------------------------------- 4. assinantes (nome, plano e preço do plano; sem telefone)
create or replace function ag_bm_clube_levar(b uuid) returns jsonb
language plpgsql set search_path = public as $$
declare x record; v_id uuid; n_e int := 0; n_m int := 0; n_s int := 0;
begin
  for x in
    select s.id, left(btrim(s.nome), 60) nome, left(coalesce(p.nome, s.plano), 40) plano, greatest(coalesce(p.preco, 0), 0) valor, coalesce(s.desde, ag_hoje()) desde,
           t.clube_id, q.id qid, q.nome qn, q.plano qp, q.valor qv, q.status qs
      from ag_assinantes s left join ag_planos p on p.id = s.plano_id
      left join ag_bm_clube t on t.barbearia_id = b and t.assinante_id = s.id
      left join bm2_clube q on q.id = t.clube_id and q.barbearia_id = b
     where s.barbearia_id = b and not s.excluido and s.status in ('ativo', 'inadimplente', 'pausado') and length(btrim(coalesce(s.nome, ''))) >= 2
  loop
    if x.clube_id is null then
      insert into bm2_clube(barbearia_id, nome, plano, valor, desde, status) values (b, x.nome, x.plano, x.valor, x.desde, 'ativo') returning id into v_id;
      insert into ag_bm_clube(barbearia_id, assinante_id, clube_id) values (b, x.id, v_id);
      n_e := n_e + 1;
    elsif x.qid is not null and (x.qn, x.qp, x.qv, x.qs) is distinct from (x.nome, x.plano, x.valor, 'ativo'::text) then
      update bm2_clube set nome = x.nome, plano = x.plano, valor = x.valor, status = 'ativo', cancelado_em = null where id = x.qid and barbearia_id = b;
      n_m := n_m + 1;
    end if;
  end loop;
  update bm2_clube q set status = 'cancelado', cancelado_em = ag_hoje()
    from ag_bm_clube t where t.barbearia_id = b and q.id = t.clube_id and q.barbearia_id = b and q.status = 'ativo'
     and not exists(select 1 from ag_assinantes s where s.id = t.assinante_id and s.barbearia_id = b and not s.excluido and s.status in ('ativo', 'inadimplente', 'pausado'));
  get diagnostics n_s = row_count;
  return jsonb_build_object('entram', n_e, 'mudam', n_m, 'saem', n_s, 'mudou', n_e + n_m + n_s);
end; $$;

-- ---------------------------------------------------------------- 5. pontos da campanha
-- O maior entre o que já está lá e o que foi vendido no painel: a venda que o barbeiro já marcou não conta duas vezes.
-- Só desce o que foi o painel que subiu (venda cancelada aqui), até o que existia antes.
create or replace function ag_bm_pontos_levar(b uuid, p_de date, p_ate date) returns jsonb
language plpgsql set search_path = public as $$
declare v_camp uuid; v_assin uuid; x record; v_q int; v_lp text; v_id uuid; v_tem boolean; v_base int; v_alvo int; v_itens jsonb := '[]'; k int := 0;
begin
  select c.id into v_camp from campanha c where c.barbearia_id = b and c.ativo and c.mes = extract(month from p_de)::int and c.ano = extract(year from p_de)::int;
  if v_camp is null or p_ate < p_de then return jsonb_build_object('mudou', 0, 'itens', '[]'::jsonb, 'sem_campanha', v_camp is null); end if;
  select s.id into v_assin from campanha_servicos s where s.campanha_id = v_camp and s.conta_como_assinatura order by s.created_at, s.id limit 1;
  for x in
    with sv as (select distinct on (ag_bm_norm(s.nome)) ag_bm_norm(s.nome) ch, s.id from campanha_servicos s where s.campanha_id = v_camp order by 1, s.created_at, s.id),
    q as (select a.barbeiro_ref ref, z.data, z.sid, sum(z.qtd)::int q from (
            select i.barbeiro_id bid, i.data, sv.id sid, i.qtd from ag_bm_itens(b, p_de, p_ate) i join sv on sv.ch = i.chave
            union all
            select v.barbeiro_id, v.data, v_assin, 1 from ag_plano_vendas v where v.barbearia_id = b and v.data between p_de and p_ate and v_assin is not null
               -- contrato excluído por engano não é venda (o encerrado continua valendo)
               and not exists(select 1 from ag_assinantes s where s.id = v.assinante_id and s.excluido and s.saiu_em is null)) z
          join ag_barbeiros a on a.id = z.bid and a.barbearia_id = b group by 1, 2, 3),
    t as (select t.* from ag_bm_pontos t where t.barbearia_id = b and t.data between p_de and p_ate)
    select coalesce(q.ref, t.barbeiro_ref) ref, coalesce(q.data, t.data) data, coalesce(q.sid, t.servico_id) sid, coalesce(q.q, 0) q, t.antes, t.nosso, y.nome, s.nome sn
      from q full join t on t.barbeiro_ref = q.ref and t.data = q.data and t.servico_id = q.sid
      join barbeiros y on y.id = coalesce(q.ref, t.barbeiro_ref) and y.barbearia_id = b
      join campanha_servicos s on s.id = coalesce(q.sid, t.servico_id) and s.campanha_id = v_camp
     order by 2, 7, 8
  loop
    v_id := null; v_q := 0; v_lp := null;
    select c.id, c.quantidade, c.lancado_por into v_id, v_q, v_lp from controle_diario c
     where c.barbeiro_id = x.ref and c.data = x.data and c.servico_id = x.sid for update;
    v_tem := found; v_q := coalesce(v_q, 0);
    v_base := case when x.nosso is not null and v_tem and v_q = x.nosso then x.antes else v_q end;
    v_alvo := greatest(x.q, v_base);
    if v_alvo <> v_q then
      if v_alvo = 0 then delete from controle_diario where id = v_id;
      elsif v_tem then update controle_diario set quantidade = v_alvo, lancado_por = case when v_alvo > v_base then 'vendas' else lancado_por end where id = v_id;
      else insert into controle_diario(barbeiro_id, campanha_id, data, servico_id, quantidade, lancado_por) values (x.ref, v_camp, x.data, x.sid, v_alvo, 'vendas');
      end if;
      if v_alvo > 0 then delete from dias_sem_pontuacao d where d.barbeiro_id = x.ref and d.barbearia_id = b and d.data = x.data; end if;
      k := k + 1;
      if k <= 60 then v_itens := v_itens || jsonb_build_object('nome', x.nome, 'data', x.data, 'servico', x.sn, 'antes', v_q, 'depois', v_alvo); end if;
    end if;
    if v_alvo > v_base then
      insert into ag_bm_pontos(barbearia_id, barbeiro_ref, data, servico_id, antes, nosso) values (b, x.ref, x.data, x.sid, v_base, v_alvo)
      on conflict (barbeiro_ref, data, servico_id) do update set antes = excluded.antes, nosso = excluded.nosso;
    else
      delete from ag_bm_pontos where barbeiro_ref = x.ref and data = x.data and servico_id = x.sid;
    end if;
  end loop;
  return jsonb_build_object('mudou', k, 'itens', v_itens);
end; $$;

-- ---------------------------------------------------------------- 6. chegou no Bronze, Prata ou Ouro
create or replace function ag_bm_avisar(b uuid, p_mes date, p_avisar boolean) returns jsonb
language plpgsql set search_path = public as $$
declare v_mes int := extract(month from p_mes); v_ano int := extract(year from p_mes); m record; x record; f jsonb; v_max int; v_out jsonb := '[]'; v_ja boolean;
  v_nm text[] := array['Bronze', 'Prata', 'Ouro']; v_fx text[] := array['bronze', 'prata', 'ouro']; v_nmes text;
begin
  select q.id, q.meta_coletiva_bronze br, q.meta_coletiva_prata pr, q.meta_coletiva ou, coalesce(q.faturamento_acumulado, 0) v into m
    from metas q where q.barbearia_id = b and q.mes = v_mes and q.ano = v_ano;
  if not found then return v_out; end if;
  v_nmes := (array['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'])[v_mes];
  for x in
    select 'casa' quem, null::uuid bid, null::text nome, m.v v, m.br br, m.pr pr, m.ou ou
    union all
    select y.id::text, a.id, coalesce(nullif(a.apelido, ''), a.nome), l.comissao_acumulada, i.bronze_comm, i.prata_comm, i.ouro_comm
      from metas_individuais i join barbeiros y on y.id = i.barbeiro_id and y.barbearia_id = b
      join ag_barbeiros a on a.barbeiro_ref = y.id and a.barbearia_id = b
      join lancamentos l on l.barbearia_id = b and l.barbeiro_id = y.id and l.mes = v_mes and l.ano = v_ano
     where i.meta_id = m.id
  loop
    f := ag_bm_faixa(x.v, x.br, x.pr, x.ou);
    if (f->>'nivel')::int = 0 then continue; end if;
    select coalesce(max(array_position(v_fx, z.faixa)), 0) into v_max from ag_bm_faixas z
     where z.barbearia_id = b and z.ano = v_ano and z.mes = v_mes and z.quem = x.quem;
    if (f->>'nivel')::int <= v_max then continue; end if;
    -- o BarberMeta já avisou esta faixa (lançamento à mão)
    v_ja := x.quem <> 'casa' and exists(select 1 from push_enviadas p where p.destino = 'barbeiro:' || x.quem
              and p.marco = 'bm2-faixa:' || v_ano || '-' || lpad(v_mes::text, 2, '0') || ':' || (f->>'faixa'));
    insert into ag_bm_faixas(barbearia_id, ano, mes, quem, faixa, avisado)
    select b, v_ano, v_mes, x.quem, v_fx[n], p_avisar and not v_ja and n = (f->>'nivel')::int from generate_series(1, (f->>'nivel')::int) n on conflict do nothing;
    if p_avisar and not v_ja then
      insert into ag_notificacoes(barbearia_id, tipo, titulo, texto, barbeiro_id, data, origem)
      values (b, 'meta',
        case when x.quem = 'casa' then 'A barbearia chegou no ' else x.nome || ' chegou no ' end || v_nm[(f->>'nivel')::int] || ' de ' || v_nmes || '!',
        case when x.quem = 'casa' then case when f->>'proxima' is not null then 'Agora é buscar o ' || v_nm[array_position(v_fx, f->>'proxima')] || '.' else 'Meta máxima da casa batida.' end
             when f->>'proxima' is not null then 'Faltam ' || ag_bm_reais((f->>'falta')::numeric) || ' para o ' || v_nm[array_position(v_fx, f->>'proxima')] || '.'
             else 'Meta máxima batida.' end,
        x.bid, ag_hoje(), 'painel');
      v_out := v_out || jsonb_build_object('nome', coalesce(x.nome, 'A barbearia'), 'faixa', f->>'faixa');
    end if;
  end loop;
  return v_out;
end; $$;
create or replace function ag_bm_reais(p numeric) returns text language sql immutable set search_path = public as $$
  select 'R$ ' || translate(to_char(coalesce(p, 0), 'FM999,999,990.00'), ',.', '.,') $$;

-- ---------------------------------------------------------------- a rodada
create or replace function ag_bm_rodar(b uuid, p_modo text, p_partes text[], p_fotos int default 40) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_bm_config; v_hoje date := ag_hoje(); m date; v_ate date; r jsonb; x jsonb; v_num jsonb; v_meses jsonb := '[]'; v_o jsonb; v_out jsonb := '{}';
  v_mud int := 0; v_itens jsonb := '[]'; v_metas jsonb := '[]'; v_fech int;
begin
  if not pg_try_advisory_xact_lock(hashtext('ag_bm'), hashtext(b::text)) then raise exception 'motivo:bm_rodando'; end if;
  select * into c from ag_bm_config g where g.barbearia_id = b;
  select coalesce(z.dia_fechamento, 1) into v_fech from barbearias z where z.id = b;
  if v_fech is null then raise exception 'motivo:bm_sem_barbearia'; end if;
  if v_fech <> 1 then raise exception 'motivo:bm_fechamento'; end if;
  c.desde := coalesce(c.desde, v_hoje);
  c.visitas_desde := coalesce(c.visitas_desde, ag_bm_visitas_inicio(b));

  for m in select z::date from generate_series(date_trunc('month', greatest(c.desde, v_hoje - 62))::date, v_hoje, interval '1 month') z loop
    exit when not p_partes && array['numeros','detalhe','pontos'];
    v_ate := least((m + interval '1 month - 1 day')::date, v_hoje);
    v_o := jsonb_build_object('mes', extract(month from m)::int, 'ano', extract(year from m)::int);
    if ag_bm_fechado(b, m) then v_meses := v_meses || (v_o || '{"fechado":true}'); continue; end if;
    if p_partes && array['numeros','detalhe'] then
      r := ag_x_relatorio(b, jsonb_build_object('de', m, 'ate', v_ate));
      if r->'ok' is distinct from 'true'::jsonb then raise exception 'motivo:%', coalesce(r->>'motivo', 'erro'); end if;
    end if;
    if 'numeros' = any(p_partes) then
      v_num := ag_bm_numeros(b, m, r); v_mud := v_mud + (v_num->>'mudou')::int;
      if v_ate = v_hoje then perform ag_bm_foto(b, v_hoje, r); end if;
      if p_fotos > 0 then
        perform ag_bm_fotos_passadas(b, greatest(m, c.desde), least(v_ate, v_hoje - 1), p_fotos); end if;
      v_o := v_o || jsonb_build_object('numeros', v_num);
    end if;
    if 'detalhe' = any(p_partes) then x := ag_bm_detalhe(b, m, v_ate, r); v_mud := v_mud + (x->>'mudou')::int; v_o := v_o || jsonb_build_object('detalhe', x); end if;
    if 'pontos' = any(p_partes) then
      x := ag_bm_pontos_levar(b, greatest(m, c.desde), v_ate); v_mud := v_mud + (x->>'mudou')::int; v_itens := v_itens || (x->'itens');
      v_o := v_o || jsonb_build_object('pontos', (x->>'mudou')::int, 'sem_campanha', coalesce((x->>'sem_campanha')::boolean, false)); end if;
    if 'numeros' = any(p_partes) and p_modo <> 'previa' then
      v_metas := v_metas || ag_bm_avisar(b, m, 'avisos' = any(p_partes) and coalesce(c.semeado, false)); end if;
    v_meses := v_meses || v_o;
  end loop;
  if 'clientes' = any(p_partes) then x := ag_bm_visitas_levar(b, c.visitas_desde); v_mud := v_mud + (x->>'mudou')::int; v_out := v_out || jsonb_build_object('clientes', x); end if;
  if 'clube' = any(p_partes) then x := ag_bm_clube_levar(b); v_mud := v_mud + (x->>'mudou')::int; v_out := v_out || jsonb_build_object('clube', x); end if;
  v_out := v_out || jsonb_build_object('ok', true, 'mudou', v_mud, 'meses', v_meses, 'pontos', v_itens, 'metas', v_metas);
  if p_modo <> 'previa' then
    update ag_bm_config set desde = c.desde, visitas_desde = c.visitas_desde, ultimo_em = now(), ultimo_ok = true, ultimo_motivo = null, pedido_em = null,
           semeado = semeado or 'numeros' = any(p_partes), mudou_em = case when v_mud > 0 then now() else mudou_em end where barbearia_id = b;
    if v_mud > 0 or p_modo = 'pedido' then
      insert into ag_bm_log(barbearia_id, modo, resumo) values (b, p_modo, ag_bm_resumo(v_out));
      delete from ag_bm_log l where l.barbearia_id = b and l.id not in (select z.id from ag_bm_log z where z.barbearia_id = b order by z.id desc limit 400);
    end if;
  end if;
  return v_out;
end; $$;

-- o primeiro dia de visitas que o BarberMeta ainda não tem
create or replace function ag_bm_visitas_inicio(b uuid) returns date language plpgsql stable set search_path = public as $$
begin return coalesce((select max(q.data) + 1 from bm2_visitas q where q.barbearia_id = b and q.data <= ag_hoje()
                          and not exists(select 1 from ag_bm_visitas t where t.visita_id = q.id)), date_trunc('month', ag_hoje())::date); end; $$;

-- para o histórico: só o que mudou, com o valor de antes e o de depois (nenhum cliente)
create or replace function ag_bm_resumo(p jsonb) returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object('mudou', p->'mudou', 'pontos', p->'pontos', 'metas', p->'metas',
    'clientes', p->'clientes', 'clube', p->'clube',
    'meses', (select coalesce(jsonb_agg(jsonb_build_object('mes', m->'mes', 'ano', m->'ano', 'detalhe', coalesce((m->'detalhe'->>'mudou')::int, 0),
        'casa', case when (m->'numeros'->'casa'->>'muda')::boolean then m->'numeros'->'casa' end,
        'lista', (select coalesce(jsonb_agg(e - 'muda' - 'ligado'), '[]') from jsonb_array_elements(m->'numeros'->'lista') e where (e->>'muda')::boolean))), '[]')
      from jsonb_array_elements(p->'meses') m)) $$;

create or replace function ag_bm_partes(c ag_bm_config) returns text[] language sql immutable set search_path = public as $$
  select array_remove(array[case when c.numeros then 'numeros' end, case when c.detalhe then 'detalhe' end, case when c.clientes then 'clientes' end,
    case when c.clube then 'clube' end, case when c.pontos then 'pontos' end, case when c.avisos then 'avisos' end], null) $$;

create or replace function ag_bm_tick() returns int
language plpgsql security definer set search_path = public as $$
declare c ag_bm_config; k int := 0;
begin
  for c in select * from ag_bm_config g where g.ligado
              and (g.pedido_em is not null or g.ultimo_em is null or g.ultimo_em < now() - interval '9 minutes 30 seconds') loop
    begin
      perform ag_bm_rodar(c.barbearia_id, case when c.pedido_em is not null then 'pedido' else 'auto' end, ag_bm_partes(c));
      k := k + 1;
    exception when others then
      if sqlerrm = 'motivo:bm_rodando' then continue; end if;      -- a prévia está aberta: tenta de novo no próximo minuto
      update ag_bm_config set ultimo_em = now(), ultimo_ok = false, pedido_em = null,
             ultimo_motivo = left(case when sqlerrm like 'motivo:%' then substr(sqlerrm, 8) else sqlerrm end, 200) where barbearia_id = c.barbearia_id;
    end;
  end loop;
  return k;
end; $$;

-- ---------------------------------------------------------------- painel (só o dono)
create or replace function ag_x_bm_info(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_bm_config; v_hoje date := ag_hoje(); q text := 'YYYY-MM-DD"T"HH24:MI:SS';
begin
  if to_regclass('public.lancamentos') is null or not exists(select 1 from barbearias z where z.id = b) then return jsonb_build_object('ok', false, 'motivo', 'bm_sem_barbearia'); end if;
  select * into c from ag_bm_config g where g.barbearia_id = b;
  return jsonb_build_object('ok', true,
    'config', jsonb_build_object('ligado', coalesce(c.ligado, false), 'numeros', coalesce(c.numeros, true), 'detalhe', coalesce(c.detalhe, true),
      'clientes', coalesce(c.clientes, true), 'clube', coalesce(c.clube, true), 'pontos', coalesce(c.pontos, true), 'avisos', coalesce(c.avisos, true),
      'desde', c.desde, 'visitas_desde', coalesce(c.visitas_desde, ag_bm_visitas_inicio(b)), 'pedido', c.pedido_em is not null,
      'ultimo', to_char(c.ultimo_em at time zone 'America/Sao_Paulo', q), 'ultimo_ok', c.ultimo_ok, 'ultimo_motivo', c.ultimo_motivo,
      'mudou', to_char(c.mudou_em at time zone 'America/Sao_Paulo', q)),
    'fechado', ag_bm_fechado(b, v_hoje),
    'tem_meta', exists(select 1 from metas m where m.barbearia_id = b and m.mes = extract(month from v_hoje)::int and m.ano = extract(year from v_hoje)::int),
    'tem_campanha', exists(select 1 from campanha m where m.barbearia_id = b and m.ativo and m.mes = extract(month from v_hoje)::int and m.ano = extract(year from v_hoje)::int),
    'tem_turbo', jsonb_array_length(ag_bm_catalogo(b)) > 0,
    'ligados', (select coalesce(jsonb_agg(jsonb_build_object('nome', coalesce(nullif(a.apelido, ''), a.nome), 'la', y.nome) order by a.ordem), '[]')
                  from ag_barbeiros a left join barbeiros y on y.id = a.barbeiro_ref and y.barbearia_id = b where a.barbearia_id = b and a.ativo),
    'historico', (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'em', to_char(z.em at time zone 'America/Sao_Paulo', q), 'modo', z.modo, 'resumo', z.resumo) order by z.id desc), '[]')
                    from (select * from ag_bm_log l where l.barbearia_id = b order by l.id desc limit least(greatest(coalesce(ag_int(d->>'limite'), 15), 1), 60)) z));
end; $$;

-- o que mudaria agora: faz a conta de verdade e desfaz tudo antes de responder (nada fica gravado)
create or replace function ag_x_bm_previa(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare r jsonb;
begin
  begin
    r := ag_bm_rodar(b, 'previa', case when d->>'parte' = 'resto' then array['clientes','clube','pontos'] else array['numeros','detalhe'] end, 0);
    raise exception 'previa' using errcode = 'BM056';
  exception when sqlstate 'BM056' then null;
  end;
  return r;
end; $$;

create or replace function ag_x_bm_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_lig boolean := coalesce((d->>'ligado')::boolean, false); c ag_bm_config;
begin
  if not exists(select 1 from barbearias z where z.id = b) then return jsonb_build_object('ok', false, 'motivo', 'bm_sem_barbearia'); end if;
  if v_lig and coalesce((select z.dia_fechamento from barbearias z where z.id = b), 1) <> 1 then return jsonb_build_object('ok', false, 'motivo', 'bm_fechamento'); end if;
  insert into ag_bm_config(barbearia_id) values (b) on conflict do nothing;
  select * into c from ag_bm_config g where g.barbearia_id = b for update;
  update ag_bm_config set ligado = v_lig,
    numeros  = coalesce((d->>'numeros')::boolean, numeros),   detalhe = coalesce((d->>'detalhe')::boolean, detalhe),
    clientes = coalesce((d->>'clientes')::boolean, clientes), clube   = coalesce((d->>'clube')::boolean, clube),
    pontos   = coalesce((d->>'pontos')::boolean, pontos),     avisos  = coalesce((d->>'avisos')::boolean, avisos),
    desde = case when v_lig then coalesce(desde, ag_hoje()) else desde end,
    visitas_desde = case when v_lig then coalesce(visitas_desde, ag_bm_visitas_inicio(b)) else visitas_desde end,
    -- religou: o que foi batido enquanto estava desligado fica anotado sem aviso
    semeado = case when v_lig and not c.ligado then false else semeado end,
    pedido_em = case when v_lig then now() end, atualizado_em = now()
   where barbearia_id = b;
  return jsonb_build_object('ok', true, 'ligou', v_lig and not c.ligado);
end; $$;

create or replace function ag_x_bm_agora(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
begin
  update ag_bm_config set pedido_em = now() where barbearia_id = b and ligado;
  if not found then return jsonb_build_object('ok', false, 'motivo', 'bm_desligado'); end if;
  return jsonb_build_object('ok', true);
end; $$;

-- quem vendeu o plano: sem "barbeiro_id" só responde quem está anotado
create or replace function ag_x_assinante_vendedor(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare a ag_assinantes; v_barb uuid := ag_uuid(d->>'barbeiro_id'); v_dia date;
begin
  select * into a from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = d->>'chave' and not s.excluido;
  if a.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  v_dia := least(coalesce(a.desde, ag_hoje()), ag_hoje());
  if d ? 'barbeiro_id' then
    if v_barb is not null and not exists(select 1 from ag_barbeiros x where x.id = v_barb and x.barbearia_id = b) then return jsonb_build_object('ok', false, 'motivo', 'barbeiro'); end if;
    -- a venda deste contrato é uma só (se a data de início mudou, a anotação acompanha)
    delete from ag_plano_vendas v where v.assinante_id = a.id and v.barbearia_id = b and (v.data >= v_dia or v.data >= ag_hoje() - 31) and (v_barb is null or v.data <> v_dia);
    if v_barb is not null then
      insert into ag_plano_vendas(barbearia_id, assinante_id, barbeiro_id, data) values (b, a.id, v_barb, v_dia)
      on conflict (assinante_id, data) do update set barbeiro_id = excluded.barbeiro_id;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'barbeiro_id', (select v.barbeiro_id from ag_plano_vendas v where v.assinante_id = a.id order by v.data desc limit 1));
end; $$;


-- ---------------------------------------------------------------- avisos: o de meta chega para o profissional, para o dono e para quem vê os relatórios

create or replace function ag_push_categoria(p_tipo text) returns text language sql immutable as $$
  select case p_tipo
    when 'novo' then 'novo' when 'cancelado' then 'cancelado' when 'remarcado' then 'remarcado'
    when 'fila' then 'fila' when 'bloqueio' then 'bloqueio' when 'desbloqueio' then 'bloqueio'
    when 'pagamento' then 'pagamento' when 'whatsapp' then 'whatsapp'
    when 'meta' then 'meta' end $$;

create or replace function ag_push_tipos_de(u jsonb) returns text[] language sql stable set search_path = public as $$
  select case when u->>'papel' = 'dono'
    then array['novo','cancelado','remarcado','fila','bloqueio','pagamento','whatsapp','resumo','meta']
    else array(select t from unnest(array['novo','cancelado','remarcado','fila','bloqueio','pagamento','whatsapp','resumo','meta'])
                               with ordinality x(t, o)
      where case t
        when 'bloqueio'  then true
        when 'meta'      then true
        when 'fila'      then ag_pode(u, 'fila') or ag_pode(u, 'agenda_todos')
        when 'pagamento' then nullif(u->>'barbeiro_id', '') is not null or ag_pode(u, 'agenda_todos')
                              or ag_pode(u, 'clube') or ag_pode(u, 'caixa')
        when 'resumo'    then nullif(u->>'barbeiro_id', '') is not null or ag_pode(u, 'relatorios')
        else nullif(u->>'barbeiro_id', '') is not null or ag_pode(u, 'agenda_todos') end
      order by o)
  end $$;

create or replace function ag_push_ve(us ag_usuarios, n ag_notificacoes) returns boolean
language sql stable set search_path = public as $$
  with u as (select jsonb_build_object('papel', 'equipe', 'perms', ag_perms_limpar(us.perms)) as j)
  select coalesce(case
    -- pagamento do clube (sem profissional): só quem cuida do clube ou do caixa
    when n.tipo = 'pagamento' and n.barbeiro_id is null
      then ag_pode((select j from u), 'clube') or ag_pode((select j from u), 'caixa')
    -- 056: a meta da casa é de todos; a de um profissional, só dele e de quem vê os relatórios
    when n.tipo = 'meta' then n.barbeiro_id is null or n.barbeiro_id = us.barbeiro_id or ag_pode((select j from u), 'relatorios')
    when ag_pode((select j from u), 'agenda_todos') then true
    when n.barbeiro_id is not null then n.barbeiro_id = us.barbeiro_id
    when n.tipo in ('bloqueio', 'desbloqueio') then true
    when n.tipo = 'fila' then ag_pode((select j from u), 'fila')
    else false end, false) $$;

create or replace function ag_adm_filtrar(b uuid, u jsonb, p_acao text, d jsonb, r jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_barb uuid := nullif(u->>'barbeiro_id', '')::uuid;
        v_todos boolean := ag_pode(u, 'agenda_todos');
        v_casa boolean := ag_pode(u, 'relatorios') or ag_pode(u, 'caixa');
        v_fat boolean := ag_pode(u, 'faturamento');
        v_data date; x jsonb;
begin
  if r is null or jsonb_typeof(r) <> 'object' or r->'ok' = 'false'::jsonb then return r; end if;
  if p_acao = 'dados' then
    r := r || jsonb_build_object('eu', jsonb_build_object('papel', u->>'papel', 'nome', u->>'nome',
              'barbeiro_id', u->'barbeiro_id', 'perms', u->'perms'));
  end if;
  if u->>'papel' = 'dono' then return r; end if;

  if p_acao = 'dados' then
    -- comissão e telefone dos colegas ficam só com o dono
    r := jsonb_set(r, '{barbeiros}', coalesce((
           select jsonb_agg(case when e->>'id' = v_barb::text then e
                                 else e - 'comissao_servico' - 'comissao_produto' - 'comissao_clube' - 'telefone' end
                            order by o)
             from jsonb_array_elements(r->'barbeiros') with ordinality t(e, o)), '[]'::jsonb));

  elsif p_acao = 'metrics' then
    if not v_todos then
      r := r || jsonb_build_object(
        'hoje',  (select count(*) from ag_agendamentos where barbearia_id = b and barbeiro_id = v_barb
                    and data = ag_hoje() and status in ('confirmado', 'concluido')),
        'prox7', (select count(*) from ag_agendamentos where barbearia_id = b and barbeiro_id = v_barb
                    and status = 'confirmado' and data >= ag_hoje() and data < ag_hoje() + 7));
    end if;
    if not (v_casa and v_todos) then
      r := r - 'faturado_hoje';
      if v_fat and v_barb is not null then
        r := r || jsonb_build_object('faturado_hoje', ag_eq_faturado(b, v_barb, ag_hoje(), ag_hoje()), 'faturado_proprio', true);
      end if;
    end if;
    if not ag_pode(u, 'clube') then r := r - 'assinantes'; end if;
    if not ag_pode(u, 'fila') then r := r - 'fila'; end if;

  elsif p_acao = 'dia' then
    v_data := (r->>'data')::date;
    if not v_todos then
      r := jsonb_set(r, '{agendamentos}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'agendamentos') with ordinality t(e, o)
              where e->>'barbeiro_id' = v_barb::text), '[]'::jsonb));
      r := jsonb_set(r, '{bloqueios}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'bloqueios') with ordinality t(e, o)
              where e->>'barbeiro_id' is null or e->>'barbeiro_id' = v_barb::text), '[]'::jsonb));
      r := jsonb_set(r, '{vagas}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'vagas') with ordinality t(e, o)
              where e->>'barbeiro_id' = v_barb::text), '[]'::jsonb));
      select jsonb_build_object(
               'agendados',  count(*) filter (where e->>'status' = 'confirmado'),
               'concluidos', count(*) filter (where e->>'status' = 'concluido'),
               'cancelados', count(*) filter (where e->>'status' = 'cancelado'),
               'faltas',     count(*) filter (where e->>'status' = 'nao_compareceu'))
        into x from jsonb_array_elements(r->'agendamentos') e;
      r := jsonb_set(r, '{resumo}', x || jsonb_build_object('faturado', null));
    end if;
    if not (v_casa and v_todos) then
      r := jsonb_set(r, '{resumo,faturado}',
             case when v_fat and v_barb is not null then to_jsonb(ag_eq_faturado(b, v_barb, v_data, v_data)) else 'null'::jsonb end);
      r := jsonb_set(r, '{resumo,faturado_proprio}', 'true'::jsonb);
    end if;

  elsif p_acao = 'notificacoes' then
    if not v_todos then
      r := jsonb_set(r, '{itens}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'itens') with ordinality t(e, o)
              where e->>'barbeiro_id' = v_barb::text
                 or (e->>'barbeiro_id' is null and e->>'tipo' in ('bloqueio', 'desbloqueio', 'meta'))
                 or (e->>'tipo' = 'fila' and ag_pode(u, 'fila') and e->>'barbeiro_id' is null)
                 or (e->>'tipo' = 'pagamento' and e->>'barbeiro_id' is null
                     and (ag_pode(u, 'clube') or ag_pode(u, 'caixa')))), '[]'::jsonb));
    elsif not (ag_pode(u, 'clube') or ag_pode(u, 'caixa')) then
      -- pagamento do clube (sem profissional): só quem cuida do clube ou do caixa
      r := jsonb_set(r, '{itens}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'itens') with ordinality t(e, o)
              where not (e->>'tipo' = 'pagamento' and e->>'barbeiro_id' is null)), '[]'::jsonb));
    end if;
    -- 056: a meta de um profissional é dele, do dono e de quem vê os relatórios
    if not ag_pode(u, 'relatorios') then
      r := jsonb_set(r, '{itens}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'itens') with ordinality t(e, o)
              where not (e->>'tipo' = 'meta' and e->>'barbeiro_id' is not null and e->>'barbeiro_id' is distinct from v_barb::text)), '[]'::jsonb));
    end if;

  elsif p_acao = 'wa_dia' then
    if not v_todos then
      r := jsonb_set(r, '{itens}', coalesce((
             select jsonb_object_agg(k, v) from jsonb_each(r->'itens') t(k, v)
              join ag_agendamentos a on a.id::text = k and a.barbearia_id = b
             where a.barbeiro_id = v_barb), '{}'::jsonb));
    end if;

  elsif p_acao = 'bloqueios' then
    if not v_todos then
      r := jsonb_set(r, '{itens}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'itens') with ordinality t(e, o)
              where e->>'barbeiro_id' is null or e->>'barbeiro_id' = v_barb::text), '[]'::jsonb));
    end if;

  elsif p_acao = 'cliente' then
    -- sem "Clientes": a comanda mostra só as contagens (faltas, cancelamentos)
    if not ag_pode(u, 'clientes') then
      -- 046: e o plano do clube (vencimento); o telefone do titular só vai para quem cuida do Clube
      r := jsonb_build_object('ok', true, 'contagem', r->'contagem',
             'plano', case when jsonb_typeof(r->'plano') = 'object' and not ag_pode(u, 'clube')
                           then (r->'plano') - 'chave' else r->'plano' end);
    end if;

  elsif p_acao = 'clube_resumo' then
    if not ag_pode(u, 'relatorios') and jsonb_typeof(r->'uso') = 'object' then
      r := jsonb_set(r, '{uso}', (
        select ((r->'uso') - 'agenda_servico' - 'coberto' - 'valor_clube' - 'minutos_total' - 'atendimentos_total')
               || jsonb_build_object(
                    'recebido', z.fora,
                    -- 047: período com horas de clube que vieram do Agenda Serviço num mês em que o valor do clube sai
                    -- das mensalidades do painel: o valor é do mês todo e as horas daqui são só uma parte. Dividir um
                    -- pelo outro daria um valor-hora errado; o completo fica no Relatório.
                    'valor_hora', case when z.mn > 0 and not z.so_horas then round(z.fora / (z.mn / 60.0), 2) else 0 end,
                    -- previsto de um período com dias do Agenda Serviço inclui as mensalidades das horas de lá
                    'valor_hora_previsto', case when z.mn > 0 and not z.tem_as and not z.so_horas then round(z.prev / (z.mn / 60.0), 2) else 0 end,
                    -- período com dias do Agenda Serviço: o painel diz que é só a parte deste sistema
                    'parcial', z.tem_as or z.so_horas,
                    'so_horas', z.so_horas)
          from (select coalesce((r->'uso'->>'recebido')::numeric, 0) - coalesce((r->'uso'->>'coberto')::numeric, 0) fora,
                       coalesce((r->'uso'->>'minutos')::numeric, 0) mn,
                       coalesce((r->'uso'->>'previsto')::numeric, 0) prev,
                       (coalesce((r->'uso'->>'agenda_servico')::numeric, 0) > 0
                        or coalesce((r->'uso'->>'coberto')::numeric, 0) > 0) tem_as,
                       exists(select 1 from ag_imp_meses m
                                join ag_agendamentos g on g.imp_mes_id = m.id
                                join ag_agendamento_servicos i on i.agendamento_id = g.id
                               where m.barbearia_id = b and m.na_agenda and not ag_clube_mes_do_relatorio(b, m.fim)
                                 and g.data between (r->>'de')::date and (r->>'ate')::date and i.is_clube
                                 and (g.status = 'concluido' or g.status = 'confirmado')) so_horas) z));
    end if;

  elsif p_acao = 'relatorio' then
    if not ag_pode(u, 'relatorios') then
      r := jsonb_build_object('ok', true, 'de', r->'de', 'ate', r->'ate', 'proprio', true,
             'barbeiros', coalesce((select jsonb_agg(e) from jsonb_array_elements(r->'barbeiros') e
                                     where e->>'barbeiro_id' = v_barb::text), '[]'::jsonb));
    end if;
  end if;
  return r;
end; $$;

-- ---------------------------------------------------------------- ações do painel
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
    when 'bm_info'                then return ag_x_bm_info(b, d);
    when 'bm_previa'              then return ag_x_bm_previa(b, d);
    when 'bm_salvar'              then return ag_x_bm_salvar(b, d);
    when 'bm_agora'               then return ag_x_bm_agora(b, d);
    when 'assinante_vendedor'     then return ag_x_assinante_vendedor(b, d);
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
  -- 056: a ligação com o BarberMeta é só do dono; quem vendeu o plano, de quem cuida do Clube
  if p_acao in ('bm_info', 'bm_previa', 'bm_salvar', 'bm_agora') then return false; end if;
  if p_acao = 'assinante_vendedor' then return coalesce(ag_pode(u, 'clube'), false); end if;
  if p_acao = 'assinantes_tirar' then return coalesce(ag_pode(u, 'clube'), false); end if;
  return false;
end; $$;

-- ---------------------------------------------------------------- permissões: nada disso fica aberto ao site
do $$ declare r record; begin
  for r in select p.oid::regprocedure f from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname = any(array['ag_adm_exec_extra', 'ag_adm_filtrar', 'ag_adm_permite_extra', 'ag_bm_avisar', 'ag_bm_catalogo', 'ag_bm_clube_levar', 'ag_bm_detalhe', 'ag_bm_extra', 'ag_bm_faixa', 'ag_bm_fechado', 'ag_bm_foto', 'ag_bm_fotos_passadas', 'ag_bm_itens', 'ag_bm_mesmo', 'ag_bm_norm', 'ag_bm_numeros', 'ag_bm_parecido', 'ag_bm_partes', 'ag_bm_pontos_levar', 'ag_bm_reais', 'ag_bm_resumo', 'ag_bm_rodar', 'ag_bm_tick', 'ag_bm_tokens', 'ag_bm_visitas_inicio', 'ag_bm_visitas_levar', 'ag_push_categoria', 'ag_push_tipos_de', 'ag_push_ve', 'ag_x_assinante_vendedor', 'ag_x_bm_agora', 'ag_x_bm_info', 'ag_x_bm_previa', 'ag_x_bm_salvar']) loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
  end loop;
end $$;

-- de minuto em minuto (só trabalha se estiver ligado e na hora)
do $$ begin
  if exists(select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('ag-bm-tick', '* * * * *', 'select public.ag_bm_tick()');
  end if;
end $$;
