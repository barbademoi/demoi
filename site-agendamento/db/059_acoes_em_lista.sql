-- ============================================================================
-- 059: AÇÕES E CONFIGURAÇÕES NOVAS EM LISTA
--
-- Até aqui, cada ação nova do painel fazia reescrever duas funções grandes (ag_adm_exec_extra e
-- ag_adm_permite_extra) e cada opção nova de Configurações, a ag_x_config_salvar inteira.
-- Daqui pra frente basta uma linha na migração:
--
--   select ag_acao_nova('minha_acao', 'acesso', '{caixa,clube}', 'comanda');
--   select ag_opcao_nova('minha_opcao', 'sim_nao');
--
-- As ações e opções que já existem continuam exatamente como estão (as listas só valem para as novas).
-- Só mexe em ag_*. Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- as duas listas (fechadas: só as funções do painel leem)
create table if not exists ag_acoes(
  acao       text primary key check (acao ~ '^[a-z][a-z0-9_]{1,40}$'),
  quem       text not null check (quem in ('todos', 'dono', 'acesso')),
  acessos    text[] not null default '{}',
  alcance    text not null default 'tudo' check (alcance in ('tudo', 'comanda', 'profissional')),
  campo      text not null default 'id' check (campo ~ '^[a-z][a-z0-9_]{0,40}$'),
  nota       text,
  criado_em  timestamptz not null default now(),
  constraint ag_acoes_acessos_ck check ((quem = 'acesso') = (cardinality(acessos) > 0))
);
create table if not exists ag_opcoes(
  campo      text primary key check (campo ~ '^[a-z][a-z0-9_]{1,50}$'),
  tipo       text not null check (tipo in ('sim_nao', 'numero', 'escolha', 'texto')),
  minimo     int,
  maximo     int,
  escolhas   text[] not null default '{}',
  nota       text,
  criado_em  timestamptz not null default now(),
  constraint ag_opcoes_regra_ck check (case tipo when 'numero' then minimo is not null and maximo is not null and minimo <= maximo
                                                 when 'texto' then maximo is not null and maximo between 1 and 5000
                                                 when 'escolha' then cardinality(escolhas) > 0 else true end)
);
alter table ag_acoes enable row level security;
alter table ag_opcoes enable row level security;
revoke all on ag_acoes, ag_opcoes from public, anon, authenticated;

-- ---------------------------------------------------------------- cadastrar uma ação (usada só nas migrações)
-- quem: 'todos' (qualquer pessoa do painel), 'dono' ou 'acesso' (quem tem pelo menos um dos acessos da lista).
-- alcance: 'tudo'; 'comanda' = d->>campo é um horário e quem não vê a agenda de todos só mexe no próprio;
--          'profissional' = d->>campo é um profissional e quem não vê a agenda de todos só mexe em si mesmo.
-- A função da ação se chama ag_x_<acao>(uuid, jsonb) e precisa existir antes.
create or replace function ag_acao_nova(p_acao text, p_quem text, p_acessos text[] default '{}',
  p_alcance text default 'tudo', p_campo text default 'id', p_nota text default null) returns void
language plpgsql set search_path = public as $$
declare v_f regprocedure := to_regprocedure('public.ag_x_' || p_acao || '(uuid,jsonb)');
begin
  if v_f is null then raise exception 'ag_acao_nova: falta a função ag_x_%(uuid, jsonb)', p_acao; end if;
  if not (coalesce(p_acessos, '{}') <@ ag_perms_lista()) then
    raise exception 'ag_acao_nova: acesso que não existe em %', p_acessos; end if;
  -- uma ação que já está nas funções antigas não vai para a lista (a antiga valeria e a lista enganaria)
  if exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname in ('ag_adm', 'ag_adm_exec', 'ag_adm_exec_extra', 'ag_adm_permite', 'ag_adm_permite_extra')
               and position('''' || p_acao || '''' in p.prosrc) > 0) then
    raise exception 'ag_acao_nova: a ação % já existe nas funções do painel', p_acao; end if;
  insert into ag_acoes(acao, quem, acessos, alcance, campo, nota)
  values (p_acao, p_quem, coalesce(p_acessos, '{}'), p_alcance, p_campo, p_nota)
  on conflict (acao) do update set quem = excluded.quem, acessos = excluded.acessos, alcance = excluded.alcance,
    campo = excluded.campo, nota = excluded.nota;
  -- ninguém de fora chama a função direto: só pelo painel
  execute format('revoke all on function %s from public, anon, authenticated', v_f);
end; $$;

create or replace function ag_acao_permite(b uuid, u jsonb, p_acao text, d jsonb) returns boolean
language plpgsql stable set search_path = public as $$
declare a ag_acoes; v_barb uuid := ag_uuid(u->>'barbeiro_id'); v_alvo uuid; v_achou boolean;
begin
  select * into a from ag_acoes where acao = p_acao;
  if a.acao is null then return false; end if;
  if coalesce(u->>'papel', '') = 'dono' then return true; end if;
  if a.quem = 'dono' then return false; end if;
  if a.quem = 'acesso' and not exists(select 1 from unnest(a.acessos) x where ag_pode(u, x)) then return false; end if;
  if a.alcance = 'tudo' or coalesce(ag_pode(u, 'agenda_todos'), false) then return true; end if;
  if a.alcance = 'profissional' then return coalesce(ag_uuid(d->>a.campo) = v_barb, false); end if;
  select g.barbeiro_id, true into v_alvo, v_achou from ag_agendamentos g
   where g.barbearia_id = b and g.id = ag_uuid(d->>a.campo);
  if not coalesce(v_achou, false) then return true; end if;   -- a própria ação responde "não encontrado"
  return coalesce(v_alvo = v_barb, false);
end; $$;

create or replace function ag_acao_rodar(b uuid, p_acao text, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v text; r jsonb;
begin
  select acao into v from ag_acoes where acao = p_acao;
  if v is null then return jsonb_build_object('ok', false, 'motivo', 'acao'); end if;
  execute format('select public.%I($1, $2)', 'ag_x_' || v) into r using b, d;
  return r;
end; $$;

-- ---------------------------------------------------------------- cadastrar uma opção de Configurações (usada só nas migrações)
-- A coluna já precisa existir em ag_config. O painel recebe a opção sozinho (a config vai inteira em 'dados')
-- e grava mandando o campo em 'config_salvar'. Valor inválido: motivo = o nome do campo, e nada é gravado.
create or replace function ag_opcao_nova(p_campo text, p_tipo text, p_min int default null, p_max int default null,
  p_escolhas text[] default '{}', p_nota text default null) returns void
language plpgsql set search_path = public as $$
declare v_t text;
begin
  select c.data_type into v_t from information_schema.columns c
   where c.table_schema = 'public' and c.table_name = 'ag_config' and c.column_name = p_campo;
  if v_t is null then raise exception 'ag_opcao_nova: ag_config não tem a coluna %', p_campo; end if;
  if v_t is distinct from (case p_tipo when 'sim_nao' then 'boolean' when 'numero' then 'integer' else 'text' end) then
    raise exception 'ag_opcao_nova: a coluna % é %, não serve para %', p_campo, v_t, p_tipo; end if;
  if exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname in ('ag_x_config_salvar', 'ag_x_cli_config_salvar', 'ag_x_pag_config_salvar', 'ag_x_push_config_salvar')
               and position('''' || p_campo || '''' in p.prosrc) > 0) then
    raise exception 'ag_opcao_nova: a opção % já é gravada por uma função do painel', p_campo; end if;
  insert into ag_opcoes(campo, tipo, minimo, maximo, escolhas, nota)
  values (p_campo, p_tipo, p_min, p_max, coalesce(p_escolhas, '{}'), p_nota)
  on conflict (campo) do update set tipo = excluded.tipo, minimo = excluded.minimo, maximo = excluded.maximo,
    escolhas = excluded.escolhas, nota = excluded.nota;
end; $$;

create or replace function ag_opcoes_conferir(d jsonb) returns text
language sql stable set search_path = public as $$
  select o.campo from ag_opcoes o
   where d ? o.campo and not coalesce(case o.tipo
     when 'sim_nao' then d->>o.campo in ('true', 'false')
     when 'numero'  then ag_int(d->>o.campo) between o.minimo and o.maximo
     when 'escolha' then d->>o.campo = any(o.escolhas)
     else length(btrim(coalesce(d->>o.campo, ''))) <= o.maximo end, false)
   order by o.campo limit 1 $$;

create or replace function ag_opcoes_gravar(b uuid, d jsonb) returns void
language plpgsql set search_path = public as $$
declare o record;
begin
  for o in select campo, tipo from ag_opcoes where d ? campo order by campo loop
    execute format('update ag_config set %I = $1::%s where barbearia_id = $2', o.campo,
                   case o.tipo when 'sim_nao' then 'boolean' when 'numero' then 'integer' else 'text' end)
      using nullif(btrim(coalesce(d->>o.campo, '')), ''), b;
  end loop;
end; $$;

-- ---------------------------------------------------------------- as três funções do painel, iguais às de antes,
-- com a lista no final (última vez que são reescritas só para ganhar uma ação ou uma opção)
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
  -- 058: vender assinatura pela comanda: quem cuida do Clube, ou quem tem "Vender assinatura", só nas comandas que ele vê.
  -- Sem o acesso ao Clube, vende pelo preço do plano e só em nome dele (ou de ninguém).
  if p_acao = 'comanda_vender_plano' then
    if not coalesce(ag_pode(u, 'clube') or ag_pode(u, 'vender_plano'), false) then return false; end if;
    select a.barbeiro_id, true into v_alvo, v_achou from ag_agendamentos a
     where a.barbearia_id = b and a.id = ag_uuid(d->>'id');
    if not coalesce(v_achou, false) then return true; end if;   -- a própria ação responde
    if not (v_todos or coalesce(v_alvo = v_barb, false)) then return false; end if;
    if coalesce(ag_pode(u, 'clube'), false) then return true; end if;
    if nullif(btrim(coalesce(d->>'valor', '')), '') is not null
       and not exists(select 1 from ag_planos p where p.barbearia_id = b and p.id = ag_uuid(d->>'plano_id')
                         and to_char(p.preco, 'FM999990.00') = to_char(case when d->>'valor' ~ '^\s*\d{1,6}(\.\d{1,2})?\s*$'
                                                                            then (d->>'valor')::numeric else -1 end, 'FM999990.00')) then
      return false; end if;
    return nullif(d->>'vendedor_id', '') is null or v_todos or coalesce(ag_uuid(d->>'vendedor_id') = v_barb, false);
  end if;
  if p_acao = 'assinante_vendedor' then return coalesce(ag_pode(u, 'clube'), false); end if;
  if p_acao = 'assinantes_tirar' then return coalesce(ag_pode(u, 'clube'), false); end if;
  -- 059: ações da lista (ag_acoes)
  return coalesce(ag_acao_permite(b, u, p_acao, d), false);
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
    when 'bm_info'                then return ag_x_bm_info(b, d);
    when 'bm_previa'              then return ag_x_bm_previa(b, d);
    when 'bm_salvar'              then return ag_x_bm_salvar(b, d);
    when 'bm_agora'               then return ag_x_bm_agora(b, d);
    when 'assinante_vendedor'     then return ag_x_assinante_vendedor(b, d);
    when 'comanda_vender_plano'   then return ag_x_comanda_vender_plano(b, d);
    else return ag_acao_rodar(b, p_acao, d);   -- 059: ações da lista (ag_acoes)
  end case;
end; $$;

create or replace function ag_x_config_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_link text := nullif(btrim(coalesce(d->>'clube_link_pagamento','')),'');
  v_ig text := nullif(btrim(coalesce(d->>'instagram','')),'');
  v_wa text := nullif(btrim(coalesce(d->>'whatsapp','')),'');
  v_ptipo text; v_pix text; v_mau text := ag_opcoes_conferir(d);
begin
  -- 059: opções da lista (ag_opcoes): confere todas antes de gravar qualquer coisa
  if v_mau is not null then return jsonb_build_object('ok',false,'motivo',v_mau); end if;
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
  -- 053
  if d ? 'clube_divisao' and coalesce(d->>'clube_divisao', '') not in ('plano', 'unico') then
    return jsonb_build_object('ok',false,'motivo','clube_divisao'); end if;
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
    clube_divisao = coalesce(nullif(d->>'clube_divisao', ''), clube_divisao),   -- 053
    clube_desc_produtos = case when d ? 'clube_desc_produtos' then ag_pct_ok(d->>'clube_desc_produtos') else clube_desc_produtos end,
    atualizado_em = now()
  where barbearia_id = b;
  perform ag_opcoes_gravar(b, d);   -- 059
  return jsonb_build_object('ok', true);
end; $$;

revoke all on function ag_acao_nova(text, text, text[], text, text, text), ag_acao_permite(uuid, jsonb, text, jsonb),
  ag_acao_rodar(uuid, text, jsonb), ag_opcao_nova(text, text, int, int, text[], text), ag_opcoes_conferir(jsonb),
  ag_opcoes_gravar(uuid, jsonb), ag_adm_permite_extra(uuid, jsonb, text, jsonb), ag_adm_exec_extra(uuid, text, jsonb),
  ag_x_config_salvar(uuid, jsonb) from public, anon, authenticated;
