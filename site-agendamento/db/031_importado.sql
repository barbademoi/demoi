-- ============================================================================
-- 031: histórico importado do Agenda Serviço (relatório de faturamento em PDF).
--
--   · Cada mês importado fica separado do resto do sistema, em tabelas próprias
--     (ag_imp_*). Não vira agendamento, não manda mensagem, não gera cobrança nem
--     comissão e não entra no Caixa nem no Relatório do sistema novo.
--   · Painel › Relatório › "Histórico do Agenda Serviço": o mês como no Agenda
--     Serviço (página 1: serviços, produtos, assinaturas, bruto, comissões e
--     líquido por profissional, e as formas de pagamento), mais as contagens
--     tiradas das linhas (atendimentos, clube e avulso, serviços e produtos mais
--     vendidos, dias da semana), a comparação entre os meses e a busca por
--     cliente, serviço ou produto.
--   · Quem vê: quem tem "Relatórios" (os números da casa). Apagar um mês: só o dono.
--   · A carga é feita por fora do painel (ag_imp_mes_criar e ag_imp_linhas,
--     fechadas para o público, ou ag_imp_carga com uma chave de uso único que
--     vale poucos minutos): o PDF é lido fora do banco e as somas são
--     conferidas com a página 1 antes de gravar.
--
-- Só mexe no que é do sistema novo (ag_*). Pode rodar de novo.
-- ============================================================================

create table if not exists ag_imp_meses(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  origem text not null default 'agenda_servico',
  mes date not null check (mes = date_trunc('month', mes)::date),
  inicio date not null,
  fim date not null,
  arquivo text,
  -- a coluna "Total" da página 1, como o Agenda Serviço mostra (ele soma antes de arredondar,
  -- então pode diferir em 1 centavo da soma das linhas dos profissionais)
  total jsonb,
  criado_em timestamptz not null default now(),
  unique (barbearia_id, origem, mes),
  check (inicio <= fim)
);
-- a página 1 do relatório: uma linha por profissional (a casa também, sem barbeiro_id)
create table if not exists ag_imp_resumo(
  mes_id uuid not null references ag_imp_meses(id) on delete cascade,
  ordem int not null,
  profissional text not null,
  barbeiro_id uuid,
  servicos numeric(12,2) not null default 0,
  produtos numeric(12,2) not null default 0,
  assinaturas numeric(12,2) not null default 0,
  bruto numeric(12,2) not null default 0,
  comissoes numeric(12,2) not null default 0,
  liquido numeric(12,2) not null default 0,
  primary key (mes_id, profissional)
);
create table if not exists ag_imp_formas(
  mes_id uuid not null references ag_imp_meses(id) on delete cascade,
  ordem int not null,
  forma text not null,
  bruto numeric(12,2) not null default 0,
  taxa_pct numeric(6,2) not null default 0,
  liquido numeric(12,2) not null default 0,
  primary key (mes_id, forma)
);
-- as linhas de serviço ("assinatura" no relatório = clube, valor 0)
create table if not exists ag_imp_servicos(
  id uuid primary key default gen_random_uuid(),
  mes_id uuid not null references ag_imp_meses(id) on delete cascade,
  barbearia_id uuid not null,
  data date not null,
  hora time,
  profissional text not null,
  barbeiro_id uuid,
  servico text not null default '',
  valor numeric(10,2) not null default 0,
  clube boolean not null default false,
  forma text not null default '',
  cliente text not null default ''
);
alter table ag_imp_meses add column if not exists total jsonb;
create index if not exists ag_imp_servicos_mes on ag_imp_servicos(mes_id);
create index if not exists ag_imp_servicos_data on ag_imp_servicos(barbearia_id, data);
-- as linhas de produto (o relatório mostra o preço de tabela; o total da página 1 já vem com os descontos)
create table if not exists ag_imp_produtos(
  id uuid primary key default gen_random_uuid(),
  mes_id uuid not null references ag_imp_meses(id) on delete cascade,
  barbearia_id uuid not null,
  data date not null,
  profissional text not null,
  barbeiro_id uuid,
  produto text not null default '',
  qtd int not null default 1,
  valor numeric(10,2) not null default 0,
  cliente text not null default ''
);
create index if not exists ag_imp_produtos_mes on ag_imp_produtos(mes_id);

alter table ag_imp_meses enable row level security;
alter table ag_imp_resumo enable row level security;
alter table ag_imp_formas enable row level security;
alter table ag_imp_servicos enable row level security;
alter table ag_imp_produtos enable row level security;
revoke all on ag_imp_meses, ag_imp_resumo, ag_imp_formas, ag_imp_servicos, ag_imp_produtos
  from public, anon, authenticated;

-- texto para comparar: minúsculo, sem acento, espaços simples, sem "-" ou espaço nas pontas
-- ("-CORTE DE CABELO" e "corte de cabelo" ficam iguais; "Caíque" e "Caique" também)
create or replace function ag_imp_norm(p text) returns text
language sql immutable set search_path = public as $$
  select btrim(regexp_replace(translate(lower(coalesce(p, '')),
           'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '\s+', ' ', 'g'), ' -')
$$;

-- "2026-09", "2026-09-01" ou "2026-09-30" -> 2026-09-01 (null se não for uma data)
create or replace function ag_imp_mes_de(p text) returns date
language plpgsql immutable set search_path = public as $$
begin
  if p is null or p !~ '^\d{4}-\d{2}(-\d{2})?$' then return null; end if;
  return make_date(substr(p, 1, 4)::int, substr(p, 6, 2)::int, 1);
exception when others then return null;
end; $$;

-- o profissional do sistema novo com esse nome ou apelido (null: não achou, ex.: a casa)
create or replace function ag_imp_barbeiro(b uuid, p_nome text) returns uuid
language sql stable set search_path = public as $$
  select br.id from ag_barbeiros br
   where br.barbearia_id = b and ag_imp_norm(p_nome) <> ''
     and (ag_imp_norm(br.apelido) = ag_imp_norm(p_nome) or ag_imp_norm(br.nome) = ag_imp_norm(p_nome))
   order by (ag_imp_norm(br.apelido) = ag_imp_norm(p_nome)) desc, br.ativo desc, br.ordem nulls last, br.nome
   limit 1
$$;

-- ---------------------------------------------------------------------------- carga (fora do painel)
-- cria o mês com a página 1. d = {mes, inicio, fim, arquivo, substituir,
--   resumo: [{profissional, servicos, produtos, assinaturas, bruto, comissoes, liquido}],
--   total: {servicos, produtos, assinaturas, bruto, comissoes, liquido} (a coluna "Total"),
--   formas: [{forma, bruto, taxa_pct, liquido}]}
-- O mês que já existe só é trocado com substituir = true (e aí as linhas dele saem junto).
create or replace function ag_imp_mes_criar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_mes date := ag_imp_mes_de(d->>'mes');
        v_ini date; v_fim date; v_id uuid; v_old uuid;
begin
  if b is null or not exists(select 1 from ag_config c where c.barbearia_id = b) then
    return jsonb_build_object('ok', false, 'motivo', 'barbearia'); end if;
  if v_mes is null then return jsonb_build_object('ok', false, 'motivo', 'mes'); end if;
  begin
    v_ini := (d->>'inicio')::date; v_fim := (d->>'fim')::date;
  exception when others then return jsonb_build_object('ok', false, 'motivo', 'periodo'); end;
  if v_ini is null or v_fim is null or v_ini > v_fim or v_ini < v_mes
     or v_fim > (v_mes + interval '1 month' - interval '1 day')::date then
    return jsonb_build_object('ok', false, 'motivo', 'periodo'); end if;
  if jsonb_typeof(d->'resumo') is distinct from 'array' or jsonb_array_length(d->'resumo') = 0 then
    return jsonb_build_object('ok', false, 'motivo', 'resumo'); end if;
  select id into v_old from ag_imp_meses where barbearia_id = b and origem = 'agenda_servico' and mes = v_mes;
  if v_old is not null then
    if not coalesce((d->>'substituir')::boolean, false) then
      return jsonb_build_object('ok', false, 'motivo', 'ja_importado', 'mes', v_mes); end if;
    delete from ag_imp_meses where id = v_old;
  end if;
  insert into ag_imp_meses(barbearia_id, mes, inicio, fim, arquivo, total)
  values (b, v_mes, v_ini, v_fim, left(nullif(btrim(d->>'arquivo'), ''), 120),
          case when jsonb_typeof(d->'total') = 'object' then jsonb_build_object(
            'servicos', coalesce((d->'total'->>'servicos')::numeric, 0),
            'produtos', coalesce((d->'total'->>'produtos')::numeric, 0),
            'assinaturas', coalesce((d->'total'->>'assinaturas')::numeric, 0),
            'bruto', coalesce((d->'total'->>'bruto')::numeric, 0),
            'comissoes', coalesce((d->'total'->>'comissoes')::numeric, 0),
            'liquido', coalesce((d->'total'->>'liquido')::numeric, 0)) end)
  returning id into v_id;
  insert into ag_imp_resumo(mes_id, ordem, profissional, barbeiro_id, servicos, produtos, assinaturas, bruto, comissoes, liquido)
  select v_id, o, btrim(r->>'profissional'), ag_imp_barbeiro(b, r->>'profissional'),
         coalesce((r->>'servicos')::numeric, 0), coalesce((r->>'produtos')::numeric, 0),
         coalesce((r->>'assinaturas')::numeric, 0), coalesce((r->>'bruto')::numeric, 0),
         coalesce((r->>'comissoes')::numeric, 0), coalesce((r->>'liquido')::numeric, 0)
    from jsonb_array_elements(d->'resumo') with ordinality x(r, o)
   where coalesce(btrim(r->>'profissional'), '') <> '';
  insert into ag_imp_formas(mes_id, ordem, forma, bruto, taxa_pct, liquido)
  select v_id, o, btrim(f->>'forma'), coalesce((f->>'bruto')::numeric, 0),
         coalesce((f->>'taxa_pct')::numeric, 0), coalesce((f->>'liquido')::numeric, 0)
    from jsonb_array_elements(case when jsonb_typeof(d->'formas') = 'array' then d->'formas' else '[]'::jsonb end)
         with ordinality x(f, o)
   where coalesce(btrim(f->>'forma'), '') <> '';
  return jsonb_build_object('ok', true, 'mes_id', v_id, 'mes', v_mes,
    'profissionais', (select count(*) from ag_imp_resumo where mes_id = v_id),
    'sem_cadastro', (select coalesce(jsonb_agg(profissional order by ordem), '[]'::jsonb)
                       from ag_imp_resumo where mes_id = v_id and barbeiro_id is null));
end; $$;

-- linhas de um mês já criado (pode ser em várias partes). d = {mes_id,
--   servicos: [{data, hora, profissional, servico, valor, clube, forma, cliente}],
--   produtos: [{data, profissional, produto, qtd, valor, cliente}]}
-- Se alguma linha estiver fora do período do mês ou sem profissional, nada da parte é gravado.
create or replace function ag_imp_linhas(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare m ag_imp_meses;
        v_s jsonb := case when jsonb_typeof(d->'servicos') = 'array' then d->'servicos' else '[]'::jsonb end;
        v_p jsonb := case when jsonb_typeof(d->'produtos') = 'array' then d->'produtos' else '[]'::jsonb end;
        v_ns int; v_np int; v_vs numeric; v_vp numeric;
begin
  select * into m from ag_imp_meses where id = ag_uuid(d->>'mes_id') and barbearia_id = b;
  if m.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  if exists(select 1 from jsonb_array_elements(v_s || v_p) e
             where (e->>'data')::date not between m.inicio and m.fim
                or coalesce(btrim(e->>'profissional'), '') = '') then
    return jsonb_build_object('ok', false, 'motivo', 'linha_fora_do_mes'); end if;
  with nomes as (
    select distinct btrim(e->>'profissional') n from jsonb_array_elements(v_s || v_p) e),
  mapa as (select n, ag_imp_barbeiro(b, n) id from nomes)
  insert into ag_imp_servicos(mes_id, barbearia_id, data, hora, profissional, barbeiro_id, servico, valor, clube, forma, cliente)
  select m.id, b, (e->>'data')::date, nullif(e->>'hora', '')::time, btrim(e->>'profissional'), mp.id,
         coalesce(btrim(e->>'servico'), ''), coalesce((e->>'valor')::numeric, 0),
         coalesce((e->>'clube')::boolean, false), coalesce(btrim(e->>'forma'), ''), coalesce(btrim(e->>'cliente'), '')
    from jsonb_array_elements(v_s) e join mapa mp on mp.n = btrim(e->>'profissional');
  get diagnostics v_ns = row_count;
  with nomes as (
    select distinct btrim(e->>'profissional') n from jsonb_array_elements(v_p) e),
  mapa as (select n, ag_imp_barbeiro(b, n) id from nomes)
  insert into ag_imp_produtos(mes_id, barbearia_id, data, profissional, barbeiro_id, produto, qtd, valor, cliente)
  select m.id, b, (e->>'data')::date, btrim(e->>'profissional'), mp.id, coalesce(btrim(e->>'produto'), ''),
         greatest(coalesce((e->>'qtd')::int, 1), 1), coalesce((e->>'valor')::numeric, 0), coalesce(btrim(e->>'cliente'), '')
    from jsonb_array_elements(v_p) e join mapa mp on mp.n = btrim(e->>'profissional');
  get diagnostics v_np = row_count;
  select coalesce(sum((e->>'valor')::numeric), 0) into v_vs from jsonb_array_elements(v_s) e;
  select coalesce(sum((e->>'valor')::numeric), 0) into v_vp from jsonb_array_elements(v_p) e;
  return jsonb_build_object('ok', true, 'servicos', v_ns, 'produtos', v_np, 'valor_servicos', v_vs, 'valor_produtos', v_vp);
end; $$;

-- ---------------------------------------------------------------------------- carga pela internet
-- Para gravar um mês sem colar as linhas (com nomes de clientes) num editor de SQL: quem cuida do
-- banco cria uma chave de uso único (ag_imp_chave_nova, que só recebe o sha256 da chave e não é
-- pública), e o programa de carga manda as partes para ag_imp_carga pela chave pública do site.
-- A chave vale poucos minutos (padrão 30, no máximo 120), serve só para a barbearia dela e é
-- apagada com a ação 'fim'. Sem chave válida, ag_imp_carga não faz nada.
create table if not exists ag_imp_chave(
  barbearia_id uuid primary key,
  chave_hash text not null,
  expira_em timestamptz not null
);
alter table ag_imp_chave enable row level security;
revoke all on ag_imp_chave from public, anon, authenticated;

create or replace function ag_imp_chave_nova(b uuid, p_hash text, p_minutos int default 30) returns jsonb
language plpgsql set search_path = public as $$
declare v_exp timestamptz := now() + make_interval(mins => least(greatest(coalesce(p_minutos, 30), 1), 120));
begin
  if b is null or not exists(select 1 from ag_config c where c.barbearia_id = b) then
    return jsonb_build_object('ok', false, 'motivo', 'barbearia'); end if;
  if coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'motivo', 'chave'); end if;
  insert into ag_imp_chave(barbearia_id, chave_hash, expira_em) values (b, p_hash, v_exp)
  on conflict (barbearia_id) do update set chave_hash = excluded.chave_hash, expira_em = excluded.expira_em;
  return jsonb_build_object('ok', true, 'expira_em', v_exp);
end; $$;

create or replace function ag_imp_carga(p_barbearia uuid, p_chave text, p_acao text, d jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k ag_imp_chave;
begin
  select * into k from ag_imp_chave where barbearia_id = p_barbearia;
  if k.barbearia_id is null or k.expira_em <= now() or coalesce(length(p_chave), 0) < 32
     or k.chave_hash <> encode(sha256(convert_to(p_chave, 'UTF8')), 'hex') then
    return jsonb_build_object('ok', false, 'motivo', 'chave');
  end if;
  case p_acao
    when 'mes'    then return ag_imp_mes_criar(p_barbearia, coalesce(d, '{}'::jsonb));
    when 'linhas' then return ag_imp_linhas(p_barbearia, coalesce(d, '{}'::jsonb));
    when 'fim'    then
      delete from ag_imp_chave where barbearia_id = p_barbearia;
      return jsonb_build_object('ok', true);
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

-- ---------------------------------------------------------------------------- painel
-- os meses importados, com os totais da página 1 e os números de cada profissional (para comparar)
create or replace function ag_x_imp_meses(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true, 'meses', coalesce(jsonb_agg(x.j order by x.mes desc), '[]'::jsonb))
  from (
    select m.mes, jsonb_build_object(
      'mes', m.mes, 'inicio', m.inicio, 'fim', m.fim, 'origem', m.origem,
      'servicos', coalesce((m.total->>'servicos')::numeric, sum(r.servicos), 0),
      'produtos', coalesce((m.total->>'produtos')::numeric, sum(r.produtos), 0),
      'assinaturas', coalesce((m.total->>'assinaturas')::numeric, sum(r.assinaturas), 0),
      'bruto', coalesce((m.total->>'bruto')::numeric, sum(r.bruto), 0),
      'comissoes', coalesce((m.total->>'comissoes')::numeric, sum(r.comissoes), 0),
      'liquido', coalesce((m.total->>'liquido')::numeric, sum(r.liquido), 0),
      'atendimentos', (select count(distinct s.data::text || ' ' || coalesce(s.hora::text, '') || ' ' || s.profissional
                                       || ' ' || ag_imp_norm(s.cliente))
                         from ag_imp_servicos s where s.mes_id = m.id),
      'profissionais', (select coalesce(jsonb_agg(jsonb_build_object(
            'profissional', q.profissional, 'barbeiro_id', q.barbeiro_id,
            'servicos', q.servicos, 'produtos', q.produtos, 'assinaturas', q.assinaturas,
            'bruto', q.bruto, 'comissoes', q.comissoes, 'liquido', q.liquido,
            'atendimentos', (select count(distinct s.data::text || ' ' || coalesce(s.hora::text, '') || ' '
                                             || ag_imp_norm(s.cliente))
                               from ag_imp_servicos s where s.mes_id = m.id and s.profissional = q.profissional))
            order by q.ordem), '[]'::jsonb)
          from ag_imp_resumo q where q.mes_id = m.id)) j
    from ag_imp_meses m left join ag_imp_resumo r on r.mes_id = m.id
    where m.barbearia_id = b
    group by m.id
  ) x
$$;

-- um mês: a página 1, as formas de pagamento e as contagens das linhas. d = {mes}
-- Um atendimento = mesmo dia, hora, profissional e cliente (o adicional vem numa linha à parte).
create or replace function ag_x_imp_mes(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare m ag_imp_meses;
        v_prof jsonb; v_tot jsonb; v_formas jsonb; v_cont jsonb; v_top jsonb; v_topp jsonb; v_dias jsonb;
        v_taxas numeric; v_tab numeric;
begin
  select * into m from ag_imp_meses
   where barbearia_id = b and origem = 'agenda_servico' and mes = ag_imp_mes_de(d->>'mes');
  if m.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'profissional', r.profissional, 'barbeiro_id', r.barbeiro_id,
      'servicos', r.servicos, 'produtos', r.produtos, 'assinaturas', r.assinaturas,
      'bruto', r.bruto, 'comissoes', r.comissoes, 'liquido', r.liquido,
      'produtos_tabela', coalesce((select sum(p.valor) from ag_imp_produtos p
                                    where p.mes_id = m.id and p.profissional = r.profissional), 0),
      'atendimentos', coalesce(v.n, 0), 'clube', coalesce(v.cl, 0), 'avulso', coalesce(v.n, 0) - coalesce(v.cl, 0))
      order by r.ordem), '[]'::jsonb)
    into v_prof
    from ag_imp_resumo r
    left join (select x.profissional, count(*) n, count(*) filter (where x.clube) cl
                 from (select s.profissional, bool_or(s.clube) clube from ag_imp_servicos s where s.mes_id = m.id
                        group by s.profissional, s.data, s.hora, ag_imp_norm(s.cliente)) x
                group by x.profissional) v on v.profissional = r.profissional
   where r.mes_id = m.id;

  select coalesce(jsonb_agg(jsonb_build_object('forma', f.forma, 'bruto', f.bruto, 'taxa_pct', f.taxa_pct,
           'taxa', f.bruto - f.liquido, 'liquido', f.liquido) order by f.ordem), '[]'::jsonb),
         coalesce(sum(f.bruto - f.liquido), 0)
    into v_formas, v_taxas
    from ag_imp_formas f where f.mes_id = m.id;

  select coalesce(sum(p.valor), 0) into v_tab from ag_imp_produtos p where p.mes_id = m.id;
  select jsonb_build_object(
      'servicos', coalesce((m.total->>'servicos')::numeric, sum(r.servicos), 0),
      'produtos', coalesce((m.total->>'produtos')::numeric, sum(r.produtos), 0),
      'assinaturas', coalesce((m.total->>'assinaturas')::numeric, sum(r.assinaturas), 0),
      'bruto', coalesce((m.total->>'bruto')::numeric, sum(r.bruto), 0),
      'comissoes', coalesce((m.total->>'comissoes')::numeric, sum(r.comissoes), 0),
      'liquido', coalesce((m.total->>'liquido')::numeric, sum(r.liquido), 0),
      'taxas', v_taxas,
      'casa', coalesce((m.total->>'liquido')::numeric, sum(r.liquido), 0) - v_taxas,
      'produtos_tabela', v_tab)
    into v_tot from ag_imp_resumo r where r.mes_id = m.id;

  select jsonb_build_object(
      'linhas', (select count(*) from ag_imp_servicos s where s.mes_id = m.id),
      'atendimentos', count(*), 'clube', count(*) filter (where x.clube),
      'avulso', count(*) filter (where not x.clube),
      'sem_nome', (select count(*) from ag_imp_servicos s where s.mes_id = m.id and s.servico = ''),
      'produtos_linhas', (select count(*) from ag_imp_produtos p where p.mes_id = m.id),
      'produtos_qtd', (select coalesce(sum(p.qtd), 0) from ag_imp_produtos p where p.mes_id = m.id),
      'dias_trabalhados', count(distinct x.data))
    into v_cont
    from (select s.data, bool_or(s.clube) clube from ag_imp_servicos s where s.mes_id = m.id
           group by s.profissional, s.data, s.hora, ag_imp_norm(s.cliente)) x;

  -- clube: a maioria das linhas daquele serviço é do clube
  select coalesce(jsonb_agg(jsonb_build_object('nome', z.nome, 'qtd', z.n, 'valor', z.v, 'clube', z.cl)
           order by z.n desc, z.v desc, z.nome), '[]'::jsonb)
    into v_top
    from (select min(s.servico) nome, count(*) n, coalesce(sum(s.valor), 0) v, count(*) filter (where s.clube) * 2 > count(*) cl
            from ag_imp_servicos s where s.mes_id = m.id
           group by ag_imp_norm(s.servico)
           order by count(*) desc, coalesce(sum(s.valor), 0) desc limit 15) z;

  select coalesce(jsonb_agg(jsonb_build_object('nome', z.nome, 'qtd', z.n, 'valor', z.v)
           order by z.n desc, z.v desc, z.nome), '[]'::jsonb)
    into v_topp
    from (select min(p.produto) nome, sum(p.qtd) n, coalesce(sum(p.valor), 0) v
            from ag_imp_produtos p where p.mes_id = m.id
           group by ag_imp_norm(p.produto)
           order by sum(p.qtd) desc, coalesce(sum(p.valor), 0) desc limit 15) z;

  -- dia da semana: 1 = segunda ... 7 = domingo; datas = quantos dias daquele dia da semana tiveram atendimento
  select coalesce(jsonb_agg(jsonb_build_object('dia', z.dia, 'atendimentos', z.n, 'clube', z.cl, 'datas', z.dt) order by z.dia), '[]'::jsonb)
    into v_dias
    from (select extract(isodow from x.data)::int dia, count(*) n, count(*) filter (where x.clube) cl, count(distinct x.data) dt
            from (select s.data, bool_or(s.clube) clube from ag_imp_servicos s where s.mes_id = m.id
                   group by s.profissional, s.data, s.hora, ag_imp_norm(s.cliente)) x
           group by 1) z;

  return jsonb_build_object('ok', true, 'mes', m.mes, 'inicio', m.inicio, 'fim', m.fim, 'origem', m.origem,
    'arquivo', m.arquivo, 'importado_em', m.criado_em,
    'totais', v_tot, 'profissionais', v_prof, 'formas', v_formas, 'contagem', v_cont,
    'top_servicos', v_top, 'top_produtos', v_topp, 'dias', v_dias);
end; $$;

-- procurar cliente, serviço ou produto nos meses importados. d = {q, mes (opcional)}
-- Devolve as 300 linhas mais novas e quantas acharam no total.
create or replace function ag_x_imp_busca(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_q text := ag_imp_norm(d->>'q');
        v_mes date := ag_imp_mes_de(nullif(d->>'mes', ''));
        v_lk text; v_total int; v_lin jsonb;
begin
  if length(v_q) < 2 then return jsonb_build_object('ok', false, 'motivo', 'busca_curta'); end if;
  if nullif(d->>'mes', '') is not null and v_mes is null then
    return jsonb_build_object('ok', false, 'motivo', 'mes'); end if;
  v_lk := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  with l as (
    select 'servico'::text tipo, s.data, s.hora, s.profissional, s.servico item, s.valor, s.clube, s.forma, s.cliente, 1 qtd
      from ag_imp_servicos s join ag_imp_meses m on m.id = s.mes_id
     where s.barbearia_id = b and (v_mes is null or m.mes = v_mes)
       and (ag_imp_norm(s.cliente) like v_lk or ag_imp_norm(s.servico) like v_lk)
    union all
    select 'produto', p.data, null::time, p.profissional, p.produto, p.valor, false, '', p.cliente, p.qtd
      from ag_imp_produtos p join ag_imp_meses m on m.id = p.mes_id
     where p.barbearia_id = b and (v_mes is null or m.mes = v_mes)
       and (ag_imp_norm(p.cliente) like v_lk or ag_imp_norm(p.produto) like v_lk)),
  n as (select l.*, row_number() over (order by l.data desc, l.hora desc nulls last, l.profissional, l.item) rn from l)
  select count(*)::int,
         coalesce(jsonb_agg(to_jsonb(n) - 'rn' order by n.rn) filter (where n.rn <= 300), '[]'::jsonb)
    into v_total, v_lin from n;
  return jsonb_build_object('ok', true, 'total', v_total, 'limite', 300, 'linhas', v_lin);
end; $$;

-- apagar um mês importado (as linhas saem junto). d = {mes}
create or replace function ag_x_imp_apagar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_mes date := ag_imp_mes_de(d->>'mes'); v_id uuid; v_s int; v_p int;
begin
  select id into v_id from ag_imp_meses where barbearia_id = b and origem = 'agenda_servico' and mes = v_mes;
  if v_id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  select count(*) into v_s from ag_imp_servicos where mes_id = v_id;
  select count(*) into v_p from ag_imp_produtos where mes_id = v_id;
  delete from ag_imp_meses where id = v_id;
  return jsonb_build_object('ok', true, 'mes', v_mes, 'servicos', v_s, 'produtos', v_p);
end; $$;


-- quem pode cada ação nova (base: 030_fotos.sql); o dono pode tudo e nem passa por aqui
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
  return false;
end; $$;

-- ações novas: histórico importado (base: 030_fotos.sql)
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
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
-- Nenhuma destas é pública: as do painel passam pelo ag_adm; as da carga são só para quem cuida do banco.
revoke all on function ag_imp_norm(text) from public, anon, authenticated;
revoke all on function ag_imp_mes_de(text) from public, anon, authenticated;
revoke all on function ag_imp_barbeiro(uuid, text) from public, anon, authenticated;
revoke all on function ag_imp_mes_criar(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_imp_linhas(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_x_imp_meses(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_x_imp_mes(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_x_imp_busca(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_x_imp_apagar(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_imp_chave_nova(uuid, text, int) from public, anon, authenticated;
-- a única pública: sem uma chave válida (criada por dentro do banco) ela só responde "chave"
revoke all on function ag_imp_carga(uuid, text, text, jsonb) from public;
grant execute on function ag_imp_carga(uuid, text, text, jsonb) to anon, authenticated;
