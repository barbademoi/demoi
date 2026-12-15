-- ============================================================================
-- 009: histórico do cliente (faltas, cancelamentos e remarcações).
-- O horário cancelado sai da agenda do painel, mas o registro continua no banco
-- e entra na ficha do cliente: quantas vezes faltou, cancelou (e se foi em cima
-- da hora), quantas vezes a barbearia cancelou e quantas remarcações teve.
--
-- Grava sozinho (gatilho): quando e por quem foi cancelado, e cada remarcação.
-- "Em cima da hora" = cancelou com menos de ag_config.cancel_em_cima_min minutos
-- antes do horário (padrão 120, o dono muda em Configurações).
--
-- Só mexe em tabelas e funções ag_* do sistema novo. Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- colunas novas
alter table ag_agendamentos
  add column if not exists cancelado_em  timestamptz,                  -- quando foi cancelado
  add column if not exists cancelado_por text,                         -- cliente|barbearia (nulo = não informado)
  add column if not exists remarcacoes   int not null default 0;       -- quantas vezes mudou de dia, hora ou profissional

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ag_ag_cancelado_por_ck') then
    alter table ag_agendamentos add constraint ag_ag_cancelado_por_ck
      check (cancelado_por is null or cancelado_por in ('cliente','barbearia'));
  end if;
end $$;

alter table ag_config
  add column if not exists cancel_em_cima_min int not null default 120;

-- cancelados de antes desta versão: a melhor data que existe é a última alteração
update ag_agendamentos set cancelado_em = atualizado_em
 where status = 'cancelado' and cancelado_em is null;

-- ---------------------------------------------------------------- gatilho
create or replace function ag_ag_hist() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'cancelado' and old.status is distinct from 'cancelado' then
    new.cancelado_em := now();
  elsif new.status is distinct from 'cancelado' and old.status = 'cancelado' then
    new.cancelado_em := null;
    new.cancelado_por := null;
  end if;
  if new.status = 'confirmado' and old.status = 'confirmado'
     and (new.data, new.inicio, new.barbeiro_id) is distinct from (old.data, old.inicio, old.barbeiro_id) then
    new.remarcacoes := coalesce(old.remarcacoes, 0) + 1;
  end if;
  return new;
end; $$;

drop trigger if exists ag_ag_hist on ag_agendamentos;
create trigger ag_ag_hist before update of status, data, inicio, barbeiro_id on ag_agendamentos
  for each row execute function ag_ag_hist();

-- conta cancelamentos: um cancelamento da série inteira (recorrente) conta 1 vez
create or replace function ag_cli_ref(p_rec uuid, p_id uuid, p_em timestamptz) returns text
language sql stable set search_path = public as $$
  select case when p_rec is not null and p_em is not null
              then p_rec::text || '|' || extract(epoch from p_em)::text
              else p_id::text end $$;

-- cancelou com menos antecedência que o limite (ou depois do horário)?
create or replace function ag_cli_em_cima(p_data date, p_ini time, p_em timestamptz, p_lim int) returns boolean
language sql stable set search_path = public as $$
  select p_em is not null
     and ((p_data + p_ini) at time zone 'America/Sao_Paulo') - p_em < make_interval(mins => greatest(coalesce(p_lim, 0), 0)) $$;

-- ---------------------------------------------------------------- mudar status
-- igual à anterior, e agora guarda quem cancelou (d->>'por' = cliente|barbearia)
-- e devolve os ids alterados (para o "Desfazer" do painel).
create or replace function ag_x_status(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_st text := d->>'status'; ag ag_agendamentos; n int := 0; v_conf text; v_ids uuid[];
        v_por text := case when d->>'por' in ('cliente','barbearia') then d->>'por' end;
begin
  if v_st is null or v_st not in ('cancelado','nao_compareceu','confirmado') then
    return jsonb_build_object('ok',false,'motivo','status'); end if;
  select * into ag from ag_agendamentos where id = nullif(d->>'id','')::uuid and barbearia_id = b for update;
  if ag.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  if ag.status = 'concluido' then return jsonb_build_object('ok',false,'motivo','concluido'); end if;
  if v_st = 'confirmado' and ag.status <> 'confirmado' and not ag.encaixe then
    perform pg_advisory_xact_lock(hashtext(ag.barbeiro_id::text || ag.data::text));
    v_conf := ag_conflito(b, ag.barbeiro_id, ag.data, ag.inicio, ag.fim, ag.id);
    if v_conf is not null then return jsonb_build_object('ok',false,'motivo',v_conf); end if;
  end if;
  if v_st = 'cancelado' and coalesce((d->>'serie')::boolean, false) and ag.recorrencia_id is not null then
    with u as (
      update ag_agendamentos set status = 'cancelado', cancelado_por = coalesce(v_por, cancelado_por), atualizado_em = now()
       where barbearia_id = b and recorrencia_id = ag.recorrencia_id and data >= ag.data and status = 'confirmado'
      returning id)
    select array_agg(id) into v_ids from u;
    n := coalesce(cardinality(v_ids), 0);
  else
    update ag_agendamentos set status = v_st,
           cancelado_por = case when v_st = 'cancelado' then coalesce(v_por, cancelado_por) else cancelado_por end,
           atualizado_em = now()
     where id = ag.id;
    n := 1; v_ids := array[ag.id];
  end if;
  return jsonb_build_object('ok', true, 'alterados', n, 'ids', to_jsonb(coalesce(v_ids, '{}'::uuid[])));
end; $$;

-- ---------------------------------------------------------------- lista de clientes
-- igual à anterior + faltas e cancelamentos de cada cliente
create or replace function ag_x_clientes(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare q text := nullif(btrim(coalesce(d->>'busca','')),''); dg text; v jsonb;
begin
  dg := regexp_replace(coalesce(q,''), '\D', '', 'g');
  select coalesce(jsonb_agg(z.j order by z.rn), '[]'::jsonb) into v from (
    select row_number() over (order by case when q is null then st.ultima end desc nulls last, cl.nome) rn,
      jsonb_build_object('chave',cl.chave,'nome',cl.nome,'telefone',cl.telefone,'nascimento',cl.nascimento,'obs',cl.obs,
        'visitas',st.visitas,'ultima',st.ultima,'proxima',st.proxima,'gasto',coalesce(pg.gasto,0),
        'faltas',st.faltas,'cancelamentos',st.cancelamentos,
        'assinante',(asg.id is not null),'plano',asg.plano) j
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
                          where s.barbearia_id = b and s.telefone_chave = cl.chave and s.status = 'ativo' and not s.excluido
                          limit 1) asg on true
     where cl.barbearia_id = b
       and (q is null or cl.nome ilike '%' || q || '%'
            or (length(dg) >= 8 and right(cl.chave, 8) = right(dg, 8))
            or (length(dg) between 4 and 7 and cl.chave like '%' || dg || '%'))
     order by rn limit 200) z;
  return jsonb_build_object('ok', true, 'itens', v, 'total', (select count(*) from ag_clientes where barbearia_id = b));
end; $$;

-- ---------------------------------------------------------------- ficha do cliente
-- igual à anterior + 'contagem' (faltas, cancelamentos, remarcações...) e, no
-- histórico, quem cancelou, se foi em cima da hora e quantas remarcações.
create or replace function ag_x_cliente(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_ch text := d->>'chave'; cl ag_clientes; v_lim int;
begin
  select * into cl from ag_clientes where barbearia_id = b and chave = v_ch;
  if cl.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  select c.cancel_em_cima_min into v_lim from ag_config c where c.barbearia_id = b;
  v_lim := coalesce(v_lim, 120);
  return jsonb_build_object('ok', true, 'cliente', to_jsonb(cl),
    'assinante', (select to_jsonb(s) || jsonb_build_object('plano_nome', pl.nome)
                    from ag_assinantes s left join ag_planos pl on pl.id = s.plano_id
                   where s.barbearia_id = b and s.telefone_chave = v_ch and not s.excluido limit 1),
    'historico', coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'data',g.data,'inicio',to_char(g.inicio,'HH24:MI'),
          'status',g.status,'barbeiro',coalesce(br.apelido,br.nome),'total',g.total,'is_clube',g.is_clube,
          'cancelado_por',g.cancelado_por,'cancelado_em',g.cancelado_em,'remarcacoes',g.remarcacoes,
          'em_cima',(g.status = 'cancelado' and g.cancelado_por is distinct from 'barbearia'
                     and ag_cli_em_cima(g.data, g.inicio, g.cancelado_em, v_lim)),
          'servicos',(select string_agg(i.nome, ' + ' order by i.tipo desc) from ag_agendamento_servicos i where i.agendamento_id = g.id))
          order by g.data desc, g.inicio desc)
        from (select * from ag_agendamentos a2 where a2.barbearia_id = b and a2.cliente_chave = v_ch
               order by a2.data desc, a2.inicio desc limit 60) g
        left join ag_barbeiros br on br.id = g.barbeiro_id), '[]'::jsonb),
    'contagem', (select jsonb_build_object(
          'atendimentos', count(*) filter (where g.status = 'concluido' or (g.status = 'confirmado' and g.data < ag_hoje())),
          'agendados',    count(*) filter (where g.status = 'confirmado' and g.data >= ag_hoje()),
          'faltas',       count(*) filter (where g.status = 'nao_compareceu'),
          'cancelamentos', count(distinct ag_cli_ref(g.recorrencia_id, g.id, g.cancelado_em))
                             filter (where g.status = 'cancelado' and g.cancelado_por is distinct from 'barbearia'),
          'em_cima_da_hora', count(distinct ag_cli_ref(g.recorrencia_id, g.id, g.cancelado_em))
                             filter (where g.status = 'cancelado' and g.cancelado_por is distinct from 'barbearia'
                                       and ag_cli_em_cima(g.data, g.inicio, g.cancelado_em, v_lim)),
          'cancelados_barbearia', count(distinct ag_cli_ref(g.recorrencia_id, g.id, g.cancelado_em))
                             filter (where g.status = 'cancelado' and g.cancelado_por = 'barbearia'),
          'remarcacoes',  coalesce(sum(g.remarcacoes), 0),
          'ultima_falta', max(g.data) filter (where g.status = 'nao_compareceu'),
          'ultimo_cancelamento', max(g.data) filter (where g.status = 'cancelado' and g.cancelado_por is distinct from 'barbearia'),
          'em_cima_min',  v_lim)
        from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = v_ch),
    'gasto', (select coalesce(sum(p.valor),0) from ag_pagamentos p join ag_agendamentos g3 on g3.id = p.agendamento_id
               where g3.barbearia_id = b and g3.cliente_chave = v_ch));
end; $$;

-- ---------------------------------------------------------------- configurações
-- igual à anterior + cancel_em_cima_min
create or replace function ag_x_config_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
begin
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
    atualizado_em = now()
  where barbearia_id = b;
  return jsonb_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- permissões
-- funções internas: só o painel (ag_adm) chama. Ninguém de fora chama o gatilho.
do $$ declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public'
              and (p.proname like 'ag\_x\_%' or p.proname like 'ag\_cli\_%' or p.proname = 'ag_ag_hist')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
revoke all on function ag_adm(uuid, text, text, jsonb) from public;
grant execute on function ag_adm(uuid, text, text, jsonb) to anon, authenticated;
