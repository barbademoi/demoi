-- ============================================================================
-- 045: TRAZER A LISTA DE CLIENTES DO AGENDA SERVIÇO
--
-- O Agenda Serviço exporta a lista de clientes num arquivo (nome, telefone, nascimento, último agendamento).
-- Esta migração recebe essa lista em partes, pela mesma chave de uso único das outras cargas (ag_imp_carga):
--   * quem ainda não existe em Clientes entra com nome, telefone e nascimento;
--   * quem já existe não tem o nome nem o telefone trocados: só recebe o que estava vazio;
--   * a data do último agendamento de lá (só quando já passou) e o serviço ficam guardados no cliente;
--   * CPF, CNPJ e valores do arquivo não entram;
--   * cada carga é um lote, com contagem e com como desfazer (apaga só quem a lista criou e não foi usado).
-- Nenhuma mensagem é enviada: não existe aviso ligado ao cadastro de clientes.
--
-- Só cria e troca tabelas, colunas e funções ag_*. Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- 1. o lote e as colunas
create table if not exists ag_cli_listas(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  arquivo text,
  criado_em timestamptz not null default now(),
  fim_em timestamptz,
  desfeito_em timestamptz,
  linhas int not null default 0,       -- clientes recebidos
  novos int not null default 0,        -- criados por esta lista
  existentes int not null default 0,   -- já estavam em Clientes
  ignorados int not null default 0     -- telefone que não serve
);
create index if not exists ag_cli_listas_b on ag_cli_listas(barbearia_id, criado_em desc);
alter table ag_cli_listas enable row level security;
revoke all on ag_cli_listas from public, anon, authenticated;

alter table ag_clientes add column if not exists lista_id uuid references ag_cli_listas(id) on delete set null;   -- só em quem a lista criou
alter table ag_clientes add column if not exists ultimo_as date;            -- último agendamento no Agenda Serviço
alter table ag_clientes add column if not exists ultimo_as_servico text;
create index if not exists ag_clientes_lista on ag_clientes(lista_id) where lista_id is not null;

-- ---------------------------------------------------------------- 2. a carga, em partes
-- abre um lote: d = {arquivo}
create or replace function ag_imp_cli_lote(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid;
begin
  if b is null or not exists(select 1 from ag_config c where c.barbearia_id = b) then
    return jsonb_build_object('ok', false, 'motivo', 'barbearia'); end if;
  insert into ag_cli_listas(barbearia_id, arquivo)
  values (b, nullif(left(btrim(coalesce(d->>'arquivo', '')), 120), '')) returning id into v_id;
  return jsonb_build_object('ok', true, 'lote', v_id);
end; $$;

-- uma parte: d = {lote, clientes: [{nome, telefone, nascimento, ultimo, servico}]} (até 300 por vez)
-- Quem já existe fica como está; só recebe o que estava vazio e a data do último agendamento de lá.
-- Cliente criado por uma carga que parou no meio (lote sem fim) passa para este lote e conta como novo.
create or replace function ag_imp_cli_parte(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  l ag_cli_listas; v_lote uuid; p jsonb; i int := -1; v_hoje date := ag_hoje();
  v_tel text; v_ch text; v_nome text; v_nasc date; v_ult date; v_srv text; v_meu boolean;
  n_novo int := 0; n_ex int := 0; n_ig int := 0;
begin
  begin
    v_lote := (d->>'lote')::uuid;
  exception when others then v_lote := null;
  end;
  select * into l from ag_cli_listas where id = v_lote and barbearia_id = b for update;
  if l.id is null or l.fim_em is not null or l.desfeito_em is not null then
    return jsonb_build_object('ok', false, 'motivo', 'lote'); end if;
  if jsonb_typeof(d->'clientes') is distinct from 'array' or jsonb_array_length(d->'clientes') not between 1 and 300 then
    return jsonb_build_object('ok', false, 'motivo', 'clientes'); end if;
  for p in select x from jsonb_array_elements(d->'clientes') x loop
    i := i + 1;
    v_tel := regexp_replace(coalesce(p->>'telefone', ''), '\D', '', 'g');
    v_ch := ag_chave(v_tel);
    if length(v_tel) not in (10, 11) or length(v_ch) <> 10 then n_ig := n_ig + 1; continue; end if;
    v_nome := nullif(left(btrim(regexp_replace(coalesce(p->>'nome', ''), '\s+', ' ', 'g')), 80), '');
    begin
      v_nasc := nullif(p->>'nascimento', '')::date;
      v_ult := nullif(p->>'ultimo', '')::date;
    exception when others then raise exception 'motivo:data na posição %', i;   -- a parte inteira volta atrás
    end;
    if v_nasc is not null and (v_nasc < date '1900-01-01' or v_nasc > v_hoje) then v_nasc := null; end if;
    if v_ult is not null and (v_ult < date '2000-01-01' or v_ult > v_hoje) then v_ult := null; end if;   -- horário futuro não é visita
    v_srv := case when v_ult is not null then nullif(left(btrim(coalesce(p->>'servico', '')), 80), '') end;
    insert into ag_clientes as k (barbearia_id, nome, telefone, chave, nascimento, ultimo_as, ultimo_as_servico, lista_id)
    values (b, v_nome, v_tel, v_ch, v_nasc, v_ult, v_srv, v_lote)
    on conflict (barbearia_id, chave) do update set
      nome = coalesce(nullif(btrim(k.nome), ''), excluded.nome),
      telefone = coalesce(nullif(btrim(k.telefone), ''), excluded.telefone),
      nascimento = coalesce(k.nascimento, excluded.nascimento),
      ultimo_as_servico = case when excluded.ultimo_as is not null and (k.ultimo_as is null or excluded.ultimo_as >= k.ultimo_as)
                               then excluded.ultimo_as_servico else k.ultimo_as_servico end,
      ultimo_as = case when excluded.ultimo_as is not null and (k.ultimo_as is null or excluded.ultimo_as >= k.ultimo_as)
                       then excluded.ultimo_as else k.ultimo_as end,
      lista_id = case when k.lista_id is not null and k.lista_id <> v_lote
                           and exists(select 1 from ag_cli_listas x where x.id = k.lista_id and x.fim_em is null and x.desfeito_em is null)
                      then v_lote else k.lista_id end
    returning (k.lista_id is not distinct from v_lote) into v_meu;
    if v_meu then n_novo := n_novo + 1; else n_ex := n_ex + 1; end if;
  end loop;
  update ag_cli_listas set linhas = linhas + i + 1, ignorados = ignorados + n_ig where id = v_lote;
  return jsonb_build_object('ok', true, 'novos', n_novo, 'existentes', n_ex, 'ignorados', n_ig);
end; $$;

-- fecha o lote e devolve a conta (os novos são contados na tabela, não somados das partes)
create or replace function ag_imp_cli_fim(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare l ag_cli_listas; v_lote uuid; v_novos int;
begin
  begin
    v_lote := (d->>'lote')::uuid;
  exception when others then v_lote := null;
  end;
  select * into l from ag_cli_listas where id = v_lote and barbearia_id = b for update;
  if l.id is null or l.desfeito_em is not null then return jsonb_build_object('ok', false, 'motivo', 'lote'); end if;
  select count(*) into v_novos from ag_clientes k where k.barbearia_id = b and k.lista_id = v_lote;
  update ag_cli_listas x set fim_em = coalesce(x.fim_em, now()), novos = v_novos,
         existentes = greatest(x.linhas - x.ignorados - v_novos, 0)
   where x.id = v_lote returning * into l;
  return jsonb_build_object('ok', true, 'lote', l.id, 'linhas', l.linhas, 'novos', l.novos, 'existentes', l.existentes,
    'ignorados', l.ignorados, 'total_clientes', (select count(*) from ag_clientes k where k.barbearia_id = b));
end; $$;

-- desfaz um lote (só por dentro do banco): apaga os clientes que a lista criou e que continuam sem uso.
-- Quem já tem horário, contrato, fila, crédito, app ou conversa fica, só perde a marca da lista.
-- O que a lista preencheu em quem já existia (nascimento, último agendamento de lá) não volta atrás.
create or replace function ag_imp_cli_desfazer(b uuid, p_lote uuid) returns jsonb
language plpgsql set search_path = public as $$
declare l ag_cli_listas; n_ap int; n_fi int;
begin
  select * into l from ag_cli_listas where id = p_lote and barbearia_id = b for update;
  if l.id is null then return jsonb_build_object('ok', false, 'motivo', 'lote'); end if;
  if l.desfeito_em is not null then return jsonb_build_object('ok', false, 'motivo', 'ja_desfeito'); end if;
  delete from ag_clientes k
   where k.barbearia_id = b and k.lista_id = p_lote
     and k.atualizado_em = k.criado_em and coalesce(btrim(k.obs), '') = '' and k.email is null
     and not exists(select 1 from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = k.chave)
     and not exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = k.chave)
     and not exists(select 1 from ag_assinante_fones f where f.barbearia_id = b and f.telefone_chave = k.chave)
     and not exists(select 1 from ag_fila_espera f where f.barbearia_id = b and f.cliente_chave = k.chave)
     and not exists(select 1 from ag_creditos c where c.barbearia_id = b and c.cliente_chave = k.chave)
     and not exists(select 1 from ag_app_inscricoes a where a.barbearia_id = b and a.chave = k.chave)
     and not exists(select 1 from ag_wa_contatos w where w.barbearia_id = b and w.chave = k.chave);
  get diagnostics n_ap = row_count;
  update ag_clientes k set lista_id = null where k.barbearia_id = b and k.lista_id = p_lote;
  get diagnostics n_fi = row_count;
  update ag_cli_listas set desfeito_em = now(), fim_em = coalesce(fim_em, now()) where id = p_lote;
  return jsonb_build_object('ok', true, 'apagados', n_ap, 'ficaram', n_fi);
end; $$;

-- ---------------------------------------------------------------- 3. a chave de uso único também carrega a lista de clientes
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
    when 'assin_lote'  then return ag_imp_assin_lote(p_barbearia, coalesce(d, '{}'::jsonb));
    when 'assin_parte' then
      begin
        return ag_imp_assin_parte(p_barbearia, coalesce(d, '{}'::jsonb));
      exception when others then   -- a parte inteira volta atrás; o motivo diz a posição, nunca o nome
        return jsonb_build_object('ok', false, 'motivo',
          case when sqlerrm like 'motivo:%' then substr(sqlerrm, 8) else 'erro ' || sqlstate end);
      end;
    when 'assin_fim'   then return ag_imp_assin_fim(p_barbearia, coalesce(d, '{}'::jsonb));
    when 'cli_lote'    then return ag_imp_cli_lote(p_barbearia, coalesce(d, '{}'::jsonb));
    when 'cli_parte'   then
      begin
        return ag_imp_cli_parte(p_barbearia, coalesce(d, '{}'::jsonb));
      exception when others then   -- a parte inteira volta atrás; o motivo diz a posição, nunca o nome
        return jsonb_build_object('ok', false, 'motivo',
          case when sqlerrm like 'motivo:%' then substr(sqlerrm, 8) else 'erro ' || sqlstate end);
      end;
    when 'cli_fim'     then return ag_imp_cli_fim(p_barbearia, coalesce(d, '{}'::jsonb));
    when 'fim'    then
      delete from ag_imp_chave where barbearia_id = p_barbearia;
      return jsonb_build_object('ok', true);
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

-- ---------------------------------------------------------------- 4. Clientes no painel: mostra e ordena também pelo último agendamento de lá
create or replace function ag_x_clientes(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare q text := nullif(btrim(coalesce(d->>'busca','')),''); dg text; v jsonb;
begin
  dg := regexp_replace(coalesce(q,''), '\D', '', 'g');
  select coalesce(jsonb_agg(z.j order by z.rn), '[]'::jsonb) into v from (
    select row_number() over (order by case when q is null then greatest(st.ultima, cl.ultimo_as) end desc nulls last, cl.nome) rn,
      jsonb_build_object('chave',cl.chave,'nome',cl.nome,'telefone',cl.telefone,'nascimento',cl.nascimento,'obs',cl.obs,
        'visitas',st.visitas,'ultima',st.ultima,'proxima',st.proxima,'gasto',coalesce(pg.gasto,0),
        'ultimo_as',cl.ultimo_as,   -- 045: último agendamento no Agenda Serviço (veio da lista de clientes)
        'faltas',st.faltas,'cancelamentos',st.cancelamentos,
        'assinante',(asg.id is not null),'plano',asg.plano,
        'atraso',case when length(dg) >= 10 then ag_atraso(b, cl.chave) end) j
      from ag_clientes cl
      left join lateral (select count(*) filter (where g.status = 'concluido' or (g.status = 'confirmado' and g.data < ag_hoje())) visitas,
                                max(g.data) filter (where g.status in ('concluido','confirmado') and g.data <= ag_hoje()) ultima,
                                min(g.data) filter (where g.status = 'confirmado' and g.data >= ag_hoje()) proxima,
                                count(*) filter (where g.status = 'nao_compareceu') faltas,
                                count(distinct ag_cli_ref(g.recorrencia_id, g.id, g.cancelado_em))
                                  filter (where g.status = 'cancelado' and g.cancelado_por is distinct from 'barbearia') cancelamentos
                           from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = cl.chave) st on true
      left join lateral (select sum(p.valor) gasto from ag_pagamentos p join ag_agendamentos g2 on g2.id = p.agendamento_id
                          where g2.barbearia_id = b and g2.cliente_chave = cl.chave) pg on true
      left join lateral (select s.id, coalesce(pl.nome, s.plano) plano from ag_assinantes s
                           left join ag_planos pl on pl.id = s.plano_id
                          where s.barbearia_id = b and s.telefone_chave = ag_titular(b, cl.chave) and s.status = 'ativo' and not s.excluido
                          limit 1) asg on true
     where cl.barbearia_id = b
       and (q is null or cl.nome ilike '%' || q || '%'
            or (length(dg) >= 8 and right(cl.chave, 8) = right(dg, 8))
            or (length(dg) between 4 and 7 and cl.chave like '%' || dg || '%'))
     order by rn limit 200) z;
  return jsonb_build_object('ok', true, 'itens', v, 'total', (select count(*) from ag_clientes where barbearia_id = b));
end; $$;

-- ---------------------------------------------------------------- 5. Relatório: "Clientes novos" não conta quem veio da lista
create or replace function ag_x_relatorio(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  v_de date := coalesce(nullif(d->>'de','')::date, date_trunc('month', ag_hoje())::date);
  v_ate date := coalesce(nullif(d->>'ate','')::date, ag_hoje());
  v_agora timestamp := ag_agora();
  v_reg numeric; v_as numeric; v_pool numeric; v_horas numeric; v_vh numeric; v_cp jsonb;
  v_serv numeric; v_prod numeric; v_taxas numeric; v_com numeric;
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

  select coalesce(sum(i.duracao_min),0) / 60.0 into v_horas
    from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
   where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube
     and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora));
  v_vh := case when v_horas > 0 then v_pool / v_horas else 0 end;

  select coalesce(sum(i.valor_final),0) into v_serv
    from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
   where g.barbearia_id = b and g.data between v_de and v_ate and g.status = 'concluido' and not i.is_clube;
  select coalesce(sum(valor_final),0) into v_prod from ag_vendas_produtos where barbearia_id = b and data between v_de and v_ate;
  select coalesce(sum(taxa_valor),0) into v_taxas from ag_pagamentos where barbearia_id = b and data between v_de and v_ate;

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
      (select coalesce(sum(i.duracao_min),0) / 60.0 from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and i.is_clube
            and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))) horas
      from ag_barbeiros br where br.barbearia_id = b
  ) x
  where x.ativo or x.atend > 0 or x.serv > 0 or x.prod > 0 or x.horas > 0;
  select coalesce(sum((e->>'total_comissao')::numeric),0) into v_com from jsonb_array_elements(v_barbs) e;

  select coalesce(jsonb_agg(jsonb_build_object('forma',z.forma_nome,'valor',z.v,'taxa',z.t,'liquido',z.v - z.t,'qtd',z.n)
         order by z.v desc), '[]'::jsonb) into v_formas
    from (select forma_nome, sum(valor) v, sum(taxa_valor) t, count(*) n from ag_pagamentos
           where barbearia_id = b and data between v_de and v_ate group by forma_nome) z;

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
    'taxas', v_taxas, 'comissoes', v_com, 'casa', v_serv + v_prod + v_pool - v_com - v_taxas,
    'barbeiros', v_barbs, 'formas', v_formas, 'top_servicos', v_top, 'contagem', v_cont,
    'desconta_taxa', (select comissao_desconta_taxa from ag_config where barbearia_id = b));
end; $$;

-- ---------------------------------------------------------------- permissões
-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
-- A carga só entra por ag_imp_carga (com a chave de uso único); o desfazer, só por dentro do banco.
revoke all on function ag_imp_cli_lote(uuid, jsonb), ag_imp_cli_parte(uuid, jsonb), ag_imp_cli_fim(uuid, jsonb),
  ag_imp_cli_desfazer(uuid, uuid) from public, anon, authenticated;
