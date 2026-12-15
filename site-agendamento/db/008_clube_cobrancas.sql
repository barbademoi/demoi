-- ============================================================================
-- 008: Clube no formato da "Assinatura" do Agenda Serviço.
-- Cobranças de cada assinante, resumo do período (recebidos, a receber,
-- vencidos, novos), uso do clube (horas, valor-hora, retorno médio),
-- panorama de 12 meses e a ficha do assinante.
--
-- Não cobra ninguém. As cobranças são CALCULADAS pelo contrato de cada assinante
-- (início, dia de vencimento, recorrência, quantidade). Só vira linha gravada
-- quando o dono marca recebido, edita, cancela ou cria uma cobrança avulsa.
-- Quem paga pelo Agenda Serviço aparece como "No Agenda Serviço" (não vira vencido).
--
-- Só mexe em tabelas e funções ag_* do sistema novo. Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- contrato do assinante
alter table ag_assinantes
  add column if not exists recorrencia     text not null default 'mensal',          -- mensal|trimestral|semestral|anual
  add column if not exists cobranca        text not null default 'agenda_servico',  -- agenda_servico|manual (automática: futuro)
  add column if not exists forma_pagamento text,                                    -- cartao_pix|pix|cartao|dinheiro|boleto
  add column if not exists qtd_cobrancas   int,                                     -- null = contrato indeterminado
  add column if not exists pausado_desde   date,
  add column if not exists importado       boolean not null default false;          -- veio da lista: início real desconhecido

update ag_assinantes set pausado_desde = ag_hoje()
 where status = 'pausado' and pausado_desde is null and not excluido;
update ag_assinantes set cancelado_em = (atualizado_em at time zone 'America/Sao_Paulo')::date
 where status = 'cancelado' and cancelado_em is null and not excluido;
-- cadastro antigo sem data de início: fixa a do último cadastro (senão o vencimento "anda" todo dia)
-- e marca como importado (o início real não é conhecido, não conta como novo)
update ag_assinantes set desde = (atualizado_em at time zone 'America/Sao_Paulo')::date, importado = true
 where desde is null and not excluido;

-- ---------------------------------------------------------------- cobranças gravadas
create table if not exists ag_cobrancas(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  assinante_chave text not null,
  tipo text not null default 'mensalidade',     -- mensalidade|avulsa
  competencia date,                             -- mensalidade: 1º dia do mês do ciclo
  vencimento date not null,
  valor numeric(10,2) not null,
  descricao text,
  status text not null default 'aberta',        -- aberta|paga|cancelada
  pago_em date,
  forma_nome text,
  receb_id uuid,                                -- lançamento em ag_clube_receb (entra no valor-hora)
  editada boolean not null default false,       -- valor/vencimento mudados à mão
  criado_em timestamptz not null default now()
);
create unique index if not exists ag_cob_ciclo on ag_cobrancas(barbearia_id, assinante_chave, competencia) where tipo = 'mensalidade';
create index if not exists ag_cob_venc on ag_cobrancas(barbearia_id, vencimento);
create index if not exists ag_cob_chave on ag_cobrancas(barbearia_id, assinante_chave);
alter table ag_cobrancas enable row level security;
revoke all on ag_cobrancas from anon, authenticated;

-- mensagem pronta de cobrança (WhatsApp manual), só para quem já tem as mensagens do painel; não mexe nas que existem
insert into ag_templates(barbearia_id, chave, nome, texto, ordem)
select t.barbearia_id, 'cobranca', 'Cobrança do clube',
       'Oi, {primeiro_nome}! Aqui é da Demôi. A mensalidade do seu plano {plano}, de {valor}, vence {vencimento}. Qualquer dúvida, é só chamar aqui.', 7
  from (select distinct barbearia_id from ag_templates) t
on conflict (barbearia_id, chave) do nothing;

-- ---------------------------------------------------------------- ajudantes
create or replace function ag_mes(p date) returns date
language sql immutable set search_path = public as $$ select date_trunc('month', p::timestamp)::date $$;

create or replace function ag_midx(p date) returns int
language sql immutable set search_path = public as $$ select (extract(year from p) * 12 + extract(month from p) - 1)::int $$;

-- data em texto (aaaa-mm-dd) -> date; inválida vira null
create or replace function ag_cob_data(t text) returns date
language plpgsql immutable set search_path = public as $$
begin
  if t is null or t !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  return t::date;
exception when others then return null;
end; $$;

-- vencimento do ciclo k. O ciclo 0 de quem assinou pelo painel é o próprio dia da assinatura;
-- os outros caem no dia de vencimento (ou no último dia do mês, se o mês for mais curto).
create or replace function ag_cob_venc(p_desde date, p_dia int, p_passo int, p_k int, p_importado boolean default false)
returns date language sql immutable set search_path = public as $$
  select case when p_k = 0 and not coalesce(p_importado, false) then p_desde
    else x.m + (least(greatest(coalesce(p_dia, extract(day from p_desde)::int), 1),
                      extract(day from (x.m + interval '1 month' - interval '1 day'))::int) - 1)
  end
  from (select (date_trunc('month', p_desde::timestamp) + make_interval(months => p_k * p_passo))::date m) x $$;

-- todas as cobranças (calculadas + gravadas) com vencimento entre p_de e p_ate.
-- status: paga | cancelada | externa (paga no Agenda Serviço) | vencida | aberta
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
                or c.competencia < ag_mes(a.desde)))   -- sobra de um contrato anterior (assinante excluído e cadastrado de novo)
$$;

-- acha a cobrança (pelo id) ou grava a calculada (pela chave + mês) pra poder mexer nela
create or replace function ag_cob_achar(b uuid, d jsonb) returns ag_cobrancas
language plpgsql set search_path = public as $$
declare r ag_cobrancas; v_ch text := nullif(d->>'chave',''); v_comp date := ag_cob_data(d->>'competencia');
  v_venc date; v_val numeric;
begin
  if nullif(d->>'id','') is not null then
    select * into r from ag_cobrancas c where c.barbearia_id = b and c.id = (d->>'id')::uuid for update;
    if not found then raise exception 'motivo:cobranca'; end if;
    return r;
  end if;
  if v_ch is null or v_comp is null then raise exception 'motivo:cobranca'; end if;
  v_comp := ag_mes(v_comp);
  select * into r from ag_cobrancas c where c.barbearia_id = b and c.assinante_chave = v_ch
     and c.tipo = 'mensalidade' and c.competencia = v_comp for update;
  if found then return r; end if;
  select x.vencimento, x.valor into v_venc, v_val
    from ag_cob_ciclos(b, v_comp, (v_comp + interval '1 month' - interval '1 day')::date, v_ch) x
   where x.id is null and x.tipo = 'mensalidade' and x.competencia = v_comp limit 1;
  if not found then raise exception 'motivo:cobranca'; end if;
  insert into ag_cobrancas(barbearia_id, assinante_chave, tipo, competencia, vencimento, valor, status)
  values (b, v_ch, 'mensalidade', v_comp, v_venc, v_val, 'aberta')
  on conflict (barbearia_id, assinante_chave, competencia) where tipo = 'mensalidade' do nothing;
  select * into r from ag_cobrancas c where c.barbearia_id = b and c.assinante_chave = v_ch
     and c.tipo = 'mensalidade' and c.competencia = v_comp for update;
  return r;
end; $$;

-- marca como "pulada" (cancelada) cada cobrança calculada entre p_de e p_ate (pausa / contrato encerrado)
create or replace function ag_cob_pular(b uuid, p_chave text, p_de date, p_ate date, p_motivo text) returns int
language plpgsql set search_path = public as $$
declare n int;
begin
  if p_de is null or p_ate is null or p_ate < p_de then return 0; end if;
  update ag_cobrancas c set status = 'cancelada', descricao = coalesce(c.descricao, p_motivo)
   where c.barbearia_id = b and c.assinante_chave = p_chave and c.tipo = 'mensalidade'
     and c.status = 'aberta' and c.vencimento between p_de and p_ate;
  insert into ag_cobrancas(barbearia_id, assinante_chave, tipo, competencia, vencimento, valor, descricao, status)
  select b, c.chave, 'mensalidade', c.competencia, c.vencimento, c.valor, p_motivo, 'cancelada'
    from ag_cob_ciclos(b, p_de, p_ate, p_chave) c
   where c.id is null and c.tipo = 'mensalidade'
  on conflict (barbearia_id, assinante_chave, competencia) where tipo = 'mensalidade' do nothing;
  get diagnostics n = row_count;
  return n;
end; $$;

-- ---------------------------------------------------------------- resumo do clube (os 4 quadros)
create or replace function ag_x_clube_resumo(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  v_hoje date := ag_hoje(); v_agora timestamp := ag_agora();
  v_de date := coalesce(ag_cob_data(d->>'de'), ag_mes(ag_hoje()));
  v_ate date := coalesce(ag_cob_data(d->>'ate'), (ag_mes(ag_hoje()) + interval '1 month' - interval '1 day')::date);
  v_cob jsonb; v_uso jsonb; v_serv jsonb; v_pan jsonb; v_cont jsonb;
  v_receb numeric; v_prev numeric; v_min numeric; v_venc int; v_fim date; v_ini date; v_base date;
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
     where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube
       and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
     group by g.id, g.cliente_chave, g.data
  ), gap as (
    select x.data - lag(x.data) over (partition by x.ch order by x.data) dias from (select distinct ch, data from g) x
  )
  select jsonb_build_object('minutos', coalesce(sum(g.mins), 0), 'atendimentos', count(*), 'clientes', count(distinct g.ch),
           'retorno_dias', (select round(avg(gap.dias)::numeric, 1) from gap where gap.dias is not null))
    into v_uso from g;
  v_min := (v_uso->>'minutos')::numeric;
  select coalesce(sum(r.valor), 0) into v_receb from ag_clube_receb r where r.barbearia_id = b and r.data between v_de and v_ate;
  v_uso := v_uso || jsonb_build_object(
    'recebido', v_receb, 'previsto', v_prev,
    'valor_hora', case when v_min > 0 then round(v_receb / (v_min / 60.0), 2) else 0 end,
    'valor_hora_previsto', case when v_min > 0 then round(v_prev / (v_min / 60.0), 2) else 0 end,
    'frequencia', case when (v_uso->>'clientes')::int > 0 then round((v_uso->>'atendimentos')::numeric / (v_uso->>'clientes')::int, 1) else 0 end,
    'marcados', (select count(distinct g.id) from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
                  where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube
                    and g.status = 'confirmado' and (g.data + g.fim) > v_agora));

  -- 3) serviços do clube usados no período
  select coalesce(jsonb_agg(jsonb_build_object('nome', z.nome, 'qtd', z.n, 'minutos', z.m) order by z.n desc, z.nome), '[]'::jsonb)
    into v_serv
    from (select i.nome, count(*) n, sum(i.duracao_min) m
            from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
           where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube
             and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
           group by i.nome) z;

  -- 4) panorama dos 12 meses até o fim do período (no máximo até este mês)
  v_fim := least(ag_mes(v_ate), ag_mes(v_hoje));
  v_ini := (v_fim - interval '11 months')::date;
  -- antes da 1ª importação da lista, o sistema não sabia de todos os assinantes: esses meses ficam sem total
  select coalesce(min(coalesce(s.desde, v_hoje)) filter (where s.importado), min(coalesce(s.desde, v_hoje))) into v_base
    from ag_assinantes s where s.barbearia_id = b and not s.excluido;
  with m as (
    select gs::date ini, least((gs + interval '1 month' - interval '1 day')::date, v_hoje) fim
      from generate_series(v_ini::timestamp, v_fim::timestamp, interval '1 month') gs
  ), s as (
    select s.telefone_chave ch, coalesce(s.desde, v_hoje) desde, s.cancelado_em ce, s.status st, s.importado imp
      from ag_assinantes s where s.barbearia_id = b and not s.excluido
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
    'cobrancas', v_cob, 'uso', v_uso, 'servicos', v_serv, 'panorama', v_pan, 'vencidas', v_venc, 'contratos', v_cont);
end; $$;

-- ---------------------------------------------------------------- lista de cobranças
create or replace function ag_x_cobrancas(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  v_de date := coalesce(ag_cob_data(d->>'de'), ag_mes(ag_hoje()));
  v_ate date := coalesce(ag_cob_data(d->>'ate'), (ag_mes(ag_hoje()) + interval '1 month' - interval '1 day')::date);
  q text := nullif(btrim(coalesce(d->>'busca','')),''); dg text; v_f text := coalesce(nullif(d->>'filtro',''), 'todas');
  v jsonb; v_n jsonb;
begin
  if v_ate < v_de or v_ate - v_de > 731 then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  if v_f not in ('todas','recebidas','a_receber','vencidas','externas','novos','canceladas') then v_f := 'todas'; end if;
  dg := regexp_replace(coalesce(q,''), '\D', '', 'g');
  with t as (
    select c.* from ag_cob_ciclos(b, v_de, v_ate) c
     where q is null or c.nome ilike '%' || q || '%'
        or (length(dg) >= 8 and right(c.chave, 8) = right(dg, 8))
        or (length(dg) between 4 and 7 and c.chave like '%' || dg || '%')
  )
  select (select jsonb_build_object(
            'todas', count(*) filter (where t.status <> 'cancelada'), 'recebidas', count(*) filter (where t.status = 'paga'),
            'a_receber', count(*) filter (where t.status = 'aberta'), 'vencidas', count(*) filter (where t.status = 'vencida'),
            'externas', count(*) filter (where t.status = 'externa'), 'novos', count(*) filter (where t.primeira and t.status <> 'cancelada'),
            'canceladas', count(*) filter (where t.status = 'cancelada')) from t),
         (select coalesce(jsonb_agg(to_jsonb(z) order by z.vencimento desc, lower(coalesce(z.nome,''))), '[]'::jsonb)
            from (select * from t
                   where case v_f when 'todas' then t.status <> 'cancelada' when 'recebidas' then t.status = 'paga'
                                  when 'a_receber' then t.status = 'aberta' when 'vencidas' then t.status = 'vencida'
                                  when 'externas' then t.status = 'externa' when 'novos' then t.primeira and t.status <> 'cancelada'
                                  else t.status = 'cancelada' end
                   order by t.vencimento desc, lower(coalesce(t.nome,'')) limit 2000) z)
    into v_n, v;
  return jsonb_build_object('ok', true, 'de', v_de, 'ate', v_ate, 'hoje', ag_hoje(), 'filtro', v_f, 'itens', v, 'contagem', v_n);
end; $$;

-- ---------------------------------------------------------------- mexer numa cobrança
create or replace function ag_x_cobranca_pagar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare r ag_cobrancas; v_dt date := coalesce(ag_cob_data(d->>'data'), ag_hoje());
  v_fn text := nullif(btrim(coalesce(d->>'forma_nome','')),''); v_rid uuid;
begin
  if v_dt > ag_hoje() then return jsonb_build_object('ok',false,'motivo','data_futura'); end if;
  r := ag_cob_achar(b, d);
  if r.status = 'paga' then raise exception 'motivo:ja_paga'; end if;
  if r.status = 'cancelada' then raise exception 'motivo:cobranca_cancelada'; end if;
  if r.valor > 0 then
    insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao)
    values (b, v_dt, r.valor, r.assinante_chave, v_fn,
            coalesce(r.descricao, case when r.tipo = 'mensalidade' then 'Mensalidade ' || to_char(r.competencia, 'MM/YYYY') else 'Cobrança avulsa' end))
    returning id into v_rid;
  end if;
  update ag_cobrancas c set status = 'paga', pago_em = v_dt, forma_nome = v_fn, receb_id = v_rid where c.id = r.id;
  return jsonb_build_object('ok', true, 'id', r.id, 'receb_id', v_rid);
end; $$;

-- desfaz o recebimento (apaga o lançamento) ou reabre uma cobrança cancelada
create or replace function ag_x_cobranca_desfazer(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare r ag_cobrancas;
begin
  select * into r from ag_cobrancas c where c.barbearia_id = b and c.id = nullif(d->>'id','')::uuid for update;
  if not found then return jsonb_build_object('ok',false,'motivo','cobranca'); end if;
  if r.status = 'aberta' then return jsonb_build_object('ok',false,'motivo','cobranca_aberta'); end if;
  if r.receb_id is not null then delete from ag_clube_receb x where x.barbearia_id = b and x.id = r.receb_id; end if;
  if r.tipo = 'mensalidade' and not r.editada then
    delete from ag_cobrancas c where c.id = r.id;      -- volta a ser calculada pelo contrato
  else
    update ag_cobrancas c set status = 'aberta', pago_em = null, forma_nome = null, receb_id = null where c.id = r.id;
  end if;
  return jsonb_build_object('ok', true);
end; $$;

-- edita valor/vencimento/descrição, ou cria uma cobrança avulsa (tipo=avulsa, sem id)
create or replace function ag_x_cobranca_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare r ag_cobrancas; v_val numeric := round(nullif(d->>'valor','')::numeric, 2);
  v_venc date := ag_cob_data(d->>'vencimento'); v_desc text := nullif(btrim(coalesce(d->>'descricao','')),''); v_id uuid;
begin
  if v_val is null or v_val <= 0 then return jsonb_build_object('ok',false,'motivo','valor'); end if;
  if v_venc is null then return jsonb_build_object('ok',false,'motivo','vencimento'); end if;
  if nullif(d->>'id','') is null and d->>'tipo' = 'avulsa' then
    if not exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = d->>'chave' and not s.excluido) then
      return jsonb_build_object('ok',false,'motivo','assinante'); end if;
    insert into ag_cobrancas(barbearia_id, assinante_chave, tipo, vencimento, valor, descricao, status, editada)
    values (b, d->>'chave', 'avulsa', v_venc, v_val, coalesce(v_desc, 'Cobrança avulsa'), 'aberta', true)
    returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id);
  end if;
  r := ag_cob_achar(b, d);
  if r.status = 'paga' then raise exception 'motivo:ja_paga'; end if;
  if r.tipo = 'mensalidade' and ag_mes(v_venc) <> r.competencia then raise exception 'motivo:mesmo_mes'; end if;
  update ag_cobrancas c set valor = v_val, vencimento = v_venc, descricao = v_desc, editada = true where c.id = r.id;
  return jsonb_build_object('ok', true, 'id', r.id);
end; $$;

create or replace function ag_x_cobranca_cancelar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare r ag_cobrancas;
begin
  r := ag_cob_achar(b, d);
  if r.status = 'paga' then raise exception 'motivo:ja_paga'; end if;
  update ag_cobrancas c set status = 'cancelada',
         descricao = coalesce(nullif(btrim(coalesce(d->>'descricao','')),''), c.descricao) where c.id = r.id;
  return jsonb_build_object('ok', true, 'id', r.id);
end; $$;

-- ---------------------------------------------------------------- ficha do assinante
create or replace function ag_x_assinante(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_ch text := nullif(d->>'chave',''); a record; v_hoje date := ag_hoje(); v_agora timestamp := ag_agora();
  v_de date := coalesce(ag_cob_data(d->>'de'), ag_mes(ag_hoje()));
  v_ate date := coalesce(ag_cob_data(d->>'ate'), (ag_mes(ag_hoje()) + interval '1 month' - interval '1 day')::date);
  v_uso jsonb; v_serv jsonb; v_cob jsonb; v_at jsonb; v_receb numeric; v_prev numeric; v_min numeric; v_feitas int;
begin
  if v_ate < v_de or v_ate - v_de > 731 then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  select s.*, coalesce(p.nome, s.plano) plano_nome, p.preco plano_preco into a
    from ag_assinantes s left join ag_planos p on p.id = s.plano_id
   where s.barbearia_id = b and s.telefone_chave = v_ch and not s.excluido;
  if not found then return jsonb_build_object('ok',false,'motivo','assinante'); end if;

  with g as (
    select g.id, g.data, sum(i.duracao_min) mins
      from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
     where g.barbearia_id = b and g.cliente_chave = v_ch and g.data between v_de and v_ate and i.is_clube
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
           where g.barbearia_id = b and g.cliente_chave = v_ch and g.data between v_de and v_ate and i.is_clube
             and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
           group by i.nome) z;

  -- cobranças: até 2 anos para trás e os próximos 2 meses
  select coalesce(jsonb_agg(to_jsonb(z) order by z.vencimento desc), '[]'::jsonb) into v_cob
    from (select * from ag_cob_ciclos(b, greatest(coalesce(a.desde, v_hoje), v_hoje - 730), v_hoje + 62, v_ch) c
           order by c.vencimento desc limit 40) z;
  select count(*) into v_feitas from ag_cob_ciclos(b, coalesce(a.desde, v_hoje), v_hoje, v_ch) c where c.tipo = 'mensalidade';

  select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'data', z.data, 'inicio', to_char(z.inicio, 'HH24:MI'),
           'fim', to_char(z.fim, 'HH24:MI'), 'status', z.status, 'is_clube', z.is_clube, 'barbeiro', z.barbeiro, 'servicos', z.servicos)
           order by z.data desc, z.inicio desc), '[]'::jsonb) into v_at
    from (select g.id, g.data, g.inicio, g.fim, g.status, g.is_clube, coalesce(br.apelido, br.nome) barbeiro,
                 (select string_agg(i.nome, ' + ' order by i.tipo desc, i.nome) from ag_agendamento_servicos i where i.agendamento_id = g.id) servicos
            from ag_agendamentos g join ag_barbeiros br on br.id = g.barbeiro_id
           where g.barbearia_id = b and g.cliente_chave = v_ch
           order by g.data desc, g.inicio desc limit 40) z;

  return jsonb_build_object('ok', true, 'de', v_de, 'ate', v_ate, 'hoje', v_hoje,
    'assinante', jsonb_build_object('chave', a.telefone_chave, 'nome', a.nome, 'telefone', a.telefone, 'plano_id', a.plano_id,
       'plano', a.plano_nome, 'valor', a.valor, 'valor_mensal', coalesce(a.valor, a.plano_preco), 'dia_vencimento', a.dia_vencimento,
       'desde', a.desde, 'status', a.status, 'obs', a.obs, 'recorrencia', a.recorrencia, 'cobranca', a.cobranca,
       'forma_pagamento', a.forma_pagamento, 'qtd_cobrancas', a.qtd_cobrancas, 'pausado_desde', a.pausado_desde,
       'cancelado_em', a.cancelado_em, 'importado', a.importado, 'cobrancas_feitas', v_feitas,
       'clube_7d', (select count(*) from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = v_ch
                     and g.is_clube and g.status = 'confirmado' and g.data >= v_hoje and g.data < v_hoje + 7)),
    'uso', v_uso, 'servicos', v_serv, 'cobrancas', v_cob, 'atendimentos', v_at);
end; $$;

-- ---------------------------------------------------------------- assinantes (lista e salvar), agora com o contrato
create or replace function ag_x_assinantes(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare q text := nullif(btrim(coalesce(d->>'busca','')),''); dg text; v_st text := nullif(d->>'status',''); v jsonb;
begin
  dg := regexp_replace(coalesce(q,''), '\D', '', 'g');
  select coalesce(jsonb_agg(z.j order by z.nm), '[]'::jsonb) into v from (
    select lower(coalesce(a.nome,'')) nm, jsonb_build_object('chave',a.telefone_chave,'nome',a.nome,'telefone',a.telefone,
      'plano_id',a.plano_id,'plano',coalesce(p.nome,a.plano),'valor',a.valor,'valor_mensal',coalesce(a.valor,p.preco),
      'dia_vencimento',a.dia_vencimento,'desde',a.desde,'status',a.status,'obs',a.obs,
      'recorrencia',a.recorrencia,'cobranca',a.cobranca,'forma_pagamento',a.forma_pagamento,'qtd_cobrancas',a.qtd_cobrancas,
      'pausado_desde',a.pausado_desde,'cancelado_em',a.cancelado_em,'importado',a.importado,
      'vencidas', coalesce(vc.n, 0),
      'clube_7d', (select count(*) from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = a.telefone_chave
                     and g.is_clube and g.status = 'confirmado' and g.data >= ag_hoje() and g.data < ag_hoje() + 7),
      'ultimo_receb', (select max(r.data) from ag_clube_receb r where r.barbearia_id = b and r.assinante_chave = a.telefone_chave)) j
      from ag_assinantes a left join ag_planos p on p.id = a.plano_id
      left join (select c.chave, count(*) n from ag_cob_ciclos(b, ag_hoje() - 400, ag_hoje() - 1) c
                  where c.status = 'vencida' group by c.chave) vc on vc.chave = a.telefone_chave
     where a.barbearia_id = b and not a.excluido
       and (v_st is null or a.status = v_st)
       and (q is null or a.nome ilike '%' || q || '%'
            or (length(dg) >= 8 and right(a.telefone_chave, 8) = right(dg, 8))
            or (length(dg) between 4 and 7 and a.telefone_chave like '%' || dg || '%'))
     order by lower(coalesce(a.nome,'')) limit 1500) z;
  return jsonb_build_object('ok', true, 'itens', v,
    'resumo', (select jsonb_build_object(
        'ativos', count(*) filter (where a2.status = 'ativo'),
        'inadimplentes', count(*) filter (where a2.status = 'inadimplente'),
        'pausados', count(*) filter (where a2.status = 'pausado'),
        'cancelados', count(*) filter (where a2.status = 'cancelado'),
        'mensal', coalesce(sum(coalesce(a2.valor, p2.preco)) filter (where a2.status = 'ativo'), 0))
      from ag_assinantes a2 left join ag_planos p2 on p2.id = a2.plano_id
     where a2.barbearia_id = b and not a2.excluido));
end; $$;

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
begin
  if length(v_new) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
  if v_st not in ('ativo','inadimplente','pausado','cancelado') then return jsonb_build_object('ok',false,'motivo','status'); end if;
  if v_rec not in ('mensal','trimestral','semestral','anual') then return jsonb_build_object('ok',false,'motivo','recorrencia'); end if;
  if v_cob not in ('agenda_servico','manual') then return jsonb_build_object('ok',false,'motivo','forma_cobranca'); end if;
  if v_fp is not null and v_fp not in ('cartao_pix','pix','cartao','dinheiro','boleto') then return jsonb_build_object('ok',false,'motivo','forma_cobranca'); end if;
  if v_qtd is not null and (v_qtd < 1 or v_qtd > 120) then return jsonb_build_object('ok',false,'motivo','qtd_cobrancas'); end if;
  if v_dia is not null and (v_dia < 1 or v_dia > 31) then return jsonb_build_object('ok',false,'motivo','dia_vencimento'); end if;
  if nullif(d->>'desde','') is not null and (v_desde is null or v_desde > ag_hoje() + 366) then
    return jsonb_build_object('ok',false,'motivo','desde'); end if;
  if v_pl is not null then
    select nome into v_pn from ag_planos where id = v_pl and barbearia_id = b;
    if v_pn is null then return jsonb_build_object('ok',false,'motivo','plano'); end if;
  end if;
  select * into a from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = coalesce(v_old, v_new);
  if coalesce((d->>'novo')::boolean, false) and found and not a.excluido then
    return jsonb_build_object('ok',false,'motivo','telefone_existe'); end if;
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
                            cancelado_em,pausado_desde,recorrencia,cobranca,forma_pagamento,qtd_cobrancas,importado)
  values(b, v_nome, d->>'telefone', v_new, coalesce(v_pn, 'Clube'), v_pl, nullif(d->>'valor','')::numeric,
         v_dia, coalesce(v_desde, ag_hoje()), v_st, nullif(btrim(coalesce(d->>'obs','')),''), false,
         case when v_st = 'cancelado' then ag_hoje() end, case when v_st = 'pausado' then ag_hoje() end,
         v_rec, v_cob, v_fp, v_qtd, false)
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
    qtd_cobrancas = excluded.qtd_cobrancas, atualizado_em = now();
  -- saiu da pausa ou voltou de um contrato encerrado: as cobranças desse tempo ficam "puladas", não vencidas
  if a.status = 'pausado' and v_st <> 'pausado' then
    perform ag_cob_pular(b, v_new, a.pausado_desde, ag_hoje() - 1, 'Contrato pausado'); end if;
  if a.status = 'cancelado' and v_st <> 'cancelado' then
    perform ag_cob_pular(b, v_new, a.cancelado_em, ag_hoje() - 1, 'Contrato encerrado'); end if;
  perform ag_cliente_upsert(b, v_nome, d->>'telefone');
  return jsonb_build_object('ok', true, 'chave', v_new);
end; $$;

-- importar lista: quem entra pela lista fica "importado" (início real desconhecido), a não ser que a linha traga o início
create or replace function ag_x_assinantes_importar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare e jsonb; v_ch text; v_pl uuid; v_pn text; v_existe boolean; v_desde date; a_old ag_assinantes;
  n_ins int := 0; n_upd int := 0; n_des int := 0; v_inval jsonb := '[]'::jsonb; v_chaves text[] := '{}';
begin
  if jsonb_typeof(d->'linhas') <> 'array' then return jsonb_build_object('ok',false,'motivo','linhas'); end if;
  if jsonb_array_length(d->'linhas') > 3000 then return jsonb_build_object('ok',false,'motivo','muitas_linhas'); end if;
  for e in select value from jsonb_array_elements(d->'linhas') loop
    v_ch := ag_chave(e->>'telefone');
    if length(v_ch) < 10 then v_inval := v_inval || to_jsonb(coalesce(e->>'telefone','') || ' ' || coalesce(e->>'nome','')); continue; end if;
    v_pl := ag_plano_match(b, e->>'plano');
    v_pn := (select nome from ag_planos where id = v_pl);
    v_desde := ag_cob_data(e->>'desde');
    if v_desde > ag_hoje() then v_desde := null; end if;
    select * into a_old from ag_assinantes where barbearia_id = b and telefone_chave = v_ch;
    v_existe := found;
    insert into ag_assinantes(barbearia_id,nome,telefone,telefone_chave,plano,plano_id,valor,dia_vencimento,status,excluido,desde,importado)
    values(b, nullif(btrim(coalesce(e->>'nome','')),''), e->>'telefone', v_ch,
           coalesce(v_pn, nullif(btrim(coalesce(e->>'plano','')),'')), v_pl,
           nullif(e->>'valor','')::numeric, nullif(e->>'dia_vencimento','')::int, 'ativo', false,
           coalesce(v_desde, ag_hoje()), v_desde is null)
    on conflict (barbearia_id, telefone_chave) do update set
      nome = coalesce(excluded.nome, ag_assinantes.nome), telefone = excluded.telefone,
      plano = coalesce(excluded.plano, ag_assinantes.plano), plano_id = coalesce(excluded.plano_id, ag_assinantes.plano_id),
      valor = coalesce(excluded.valor, ag_assinantes.valor),
      dia_vencimento = coalesce(excluded.dia_vencimento, ag_assinantes.dia_vencimento),
      desde = case when ag_assinantes.excluido then coalesce(v_desde, ag_hoje()) else coalesce(v_desde, ag_assinantes.desde) end,
      importado = case when v_desde is not null then false when ag_assinantes.excluido then true else ag_assinantes.importado end,
      status = 'ativo', excluido = false, cancelado_em = null, pausado_desde = null, atualizado_em = now();
    -- voltou a ficar ativo pela lista: o tempo pausado/encerrado fica "pulado", não vencido
    if v_existe and a_old.status = 'pausado' then
      perform ag_cob_pular(b, v_ch, a_old.pausado_desde, ag_hoje() - 1, 'Contrato pausado'); end if;
    if v_existe and a_old.status = 'cancelado' then
      perform ag_cob_pular(b, v_ch, a_old.cancelado_em, ag_hoje() - 1, 'Contrato encerrado'); end if;
    if v_existe then n_upd := n_upd + 1; else n_ins := n_ins + 1; end if;
    v_chaves := v_chaves || v_ch;
    perform ag_cliente_upsert(b, e->>'nome', e->>'telefone');
  end loop;
  if coalesce((d->>'desativar_ausentes')::boolean, false) and cardinality(v_chaves) > 0 then
    update ag_assinantes set status = 'cancelado', cancelado_em = ag_hoje(), pausado_desde = null, atualizado_em = now()
     where barbearia_id = b and not excluido and status <> 'cancelado' and not (telefone_chave = any(v_chaves));
    get diagnostics n_des = row_count;
  end if;
  return jsonb_build_object('ok', true, 'inseridos', n_ins, 'atualizados', n_upd, 'invalidos', v_inval, 'desativados', n_des);
end; $$;

-- ---------------------------------------------------------------- recebimentos: avisam quando vieram de uma cobrança
create or replace function ag_x_clube_receb(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_de date := coalesce(nullif(d->>'de','')::date, date_trunc('month', ag_hoje())::date);
        v_ate date := coalesce(nullif(d->>'ate','')::date, ag_hoje());
begin
  return jsonb_build_object('ok', true, 'de', v_de, 'ate', v_ate,
    'itens', coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'data',r.data,'valor',r.valor,'assinante_chave',r.assinante_chave,
                 'assinante',(select s.nome from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = r.assinante_chave limit 1),
                 'forma_nome',r.forma_nome,'descricao',r.descricao,
                 'cobranca', exists(select 1 from ag_cobrancas c where c.barbearia_id = b and c.receb_id = r.id)) order by r.data desc, r.criado_em desc)
               from ag_clube_receb r where r.barbearia_id = b and r.data between v_de and v_ate), '[]'::jsonb),
    'total', (select coalesce(sum(r.valor),0) from ag_clube_receb r where r.barbearia_id = b and r.data between v_de and v_ate));
end; $$;

create or replace function ag_x_clube_receb_remover(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare n int;
begin
  if exists(select 1 from ag_cobrancas c where c.barbearia_id = b and c.receb_id = nullif(d->>'id','')::uuid) then
    return jsonb_build_object('ok', false, 'motivo', 'vinculado'); end if;
  delete from ag_clube_receb where barbearia_id = b and id = nullif(d->>'id','')::uuid;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0);
end; $$;

-- ---------------------------------------------------------------- ponto de entrada do painel (47 ações)
create or replace function ag_adm(p_barbearia uuid, p_pin text, p_acao text, p_dados jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb := coalesce(p_dados, '{}'::jsonb);
begin
  if not ag_adm_ok(p_barbearia, p_pin) then
    return jsonb_build_object('ok', false, 'motivo', 'senha'); end if;
  -- os avisos sabem que veio do painel e de qual aparelho (pra não avisar quem fez)
  perform set_config('ag.origem', 'painel', true);
  perform set_config('ag.disp', coalesce(left(d->>'_disp', 64), ''), true);
  begin
    case p_acao
      when 'dados'               then return ag_x_dados(p_barbearia, d);
      when 'metrics'             then return ag_x_metrics(p_barbearia, d);
      when 'dia'                 then return ag_x_dia(p_barbearia, d);
      when 'agendar'             then return ag_x_agendar(p_barbearia, d);
      when 'status'              then return ag_x_status(p_barbearia, d);
      when 'remarcar'            then return ag_x_remarcar(p_barbearia, d);
      when 'finalizar'           then return ag_x_finalizar(p_barbearia, d);
      when 'desfazer'            then return ag_x_desfazer(p_barbearia, d);
      when 'bloquear'            then return ag_x_bloquear(p_barbearia, d);
      when 'desbloquear'         then return ag_x_desbloquear(p_barbearia, d);
      when 'bloqueios'           then return ag_x_bloqueios(p_barbearia, d);
      when 'horarios_salvar'     then return ag_x_horarios_salvar(p_barbearia, d);
      when 'barbeiro_salvar'     then return ag_x_barbeiro_salvar(p_barbearia, d);
      when 'servico_salvar'      then return ag_x_servico_salvar(p_barbearia, d);
      when 'produto_salvar'      then return ag_x_produto_salvar(p_barbearia, d);
      when 'forma_salvar'        then return ag_x_forma_salvar(p_barbearia, d);
      when 'template_salvar'     then return ag_x_template_salvar(p_barbearia, d);
      when 'plano_salvar'        then return ag_x_plano_salvar(p_barbearia, d);
      when 'config_salvar'       then return ag_x_config_salvar(p_barbearia, d);
      when 'fila'                then return ag_x_fila(p_barbearia, d);
      when 'fila_status'         then return ag_x_fila_status(p_barbearia, d);
      when 'fila_add'            then return ag_x_fila_add(p_barbearia, d);
      when 'clientes'            then return ag_x_clientes(p_barbearia, d);
      when 'cliente'             then return ag_x_cliente(p_barbearia, d);
      when 'cliente_salvar'      then return ag_x_cliente_salvar(p_barbearia, d);
      when 'assinantes'          then return ag_x_assinantes(p_barbearia, d);
      when 'assinante'           then return ag_x_assinante(p_barbearia, d);
      when 'assinante_salvar'    then return ag_x_assinante_salvar(p_barbearia, d);
      when 'assinante_remover'   then return ag_x_assinante_remover(p_barbearia, d);
      when 'assinantes_importar' then return ag_x_assinantes_importar(p_barbearia, d);
      when 'clube_resumo'        then return ag_x_clube_resumo(p_barbearia, d);
      when 'cobrancas'           then return ag_x_cobrancas(p_barbearia, d);
      when 'cobranca_pagar'      then return ag_x_cobranca_pagar(p_barbearia, d);
      when 'cobranca_desfazer'   then return ag_x_cobranca_desfazer(p_barbearia, d);
      when 'cobranca_salvar'     then return ag_x_cobranca_salvar(p_barbearia, d);
      when 'cobranca_cancelar'   then return ag_x_cobranca_cancelar(p_barbearia, d);
      when 'clube_receb'         then return ag_x_clube_receb(p_barbearia, d);
      when 'clube_receb_salvar'  then return ag_x_clube_receb_salvar(p_barbearia, d);
      when 'clube_receb_remover' then return ag_x_clube_receb_remover(p_barbearia, d);
      when 'caixa'               then return ag_x_caixa(p_barbearia, d);
      when 'caixa_mov'           then return ag_x_caixa_mov(p_barbearia, d);
      when 'caixa_mov_remover'   then return ag_x_caixa_mov_remover(p_barbearia, d);
      when 'caixa_fechar'        then return ag_x_caixa_fechar(p_barbearia, d);
      when 'venda'               then return ag_x_venda(p_barbearia, d);
      when 'venda_desfazer'      then return ag_x_venda_desfazer(p_barbearia, d);
      when 'relatorio'           then return ag_x_relatorio(p_barbearia, d);
      when 'notificacoes'        then return ag_x_notificacoes(p_barbearia, d);
      else return jsonb_build_object('ok', false, 'motivo', 'acao');
    end case;
  exception
    when unique_violation then
      return jsonb_build_object('ok', false, 'motivo', 'ocupado');
    when others then
      if sqlerrm like 'motivo:%' then return jsonb_build_object('ok', false, 'motivo', substr(sqlerrm, 8)); end if;
      return jsonb_build_object('ok', false, 'motivo', 'erro', 'detalhe', sqlerrm);
  end;
end; $$;

-- ---------------------------------------------------------------- permissões
-- funções internas: só o painel (ag_adm) chama. O público só chama o site e o ag_adm.
do $$ declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public'
              and (p.proname like 'ag\_x\_%' or p.proname like 'ag\_cob\_%' or p.proname in ('ag_mes','ag_midx'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
revoke all on function ag_adm(uuid, text, text, jsonb) from public;
grant execute on function ag_adm(uuid, text, text, jsonb) to anon, authenticated;
