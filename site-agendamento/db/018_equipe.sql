-- ============================================================================
-- 018: ACESSO DA EQUIPE
-- Cada barbeiro (ou outra pessoa da equipe) entra no painel com usuário e senha
-- próprios. O dono escolhe no painel o que cada um pode fazer e ver.
-- A senha do dono continua funcionando como antes e pode tudo.
-- Tudo é conferido aqui no banco (não só escondido na tela).
-- Só cria tabelas/funções ag_* novas e troca o ag_adm (mesmas ações de antes).
-- Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- tabelas
create table if not exists ag_usuarios(
  id            uuid primary key default gen_random_uuid(),
  barbearia_id  uuid not null,
  barbeiro_id   uuid,                 -- profissional ligado ao acesso (vazio = recepção/gerente)
  nome          text not null,
  login         text not null,        -- minúsculo, sem espaço
  senha_hash    text not null,        -- bcrypt
  ativo         boolean not null default true,
  perms         jsonb not null default '{}'::jsonb,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  ultimo_acesso timestamptz
);
create unique index if not exists ag_usu_login on ag_usuarios(barbearia_id, login);
create unique index if not exists ag_usu_barb  on ag_usuarios(barbearia_id, barbeiro_id) where barbeiro_id is not null;

-- aparelhos conectados: o painel guarda só o código da sessão; aqui fica o hash dele
create table if not exists ag_sessoes(
  id           bigint generated always as identity primary key,
  barbearia_id uuid not null,
  usuario_id   uuid not null references ag_usuarios(id) on delete cascade,
  token_hash   text not null,
  disp         text,
  criado_em    timestamptz not null default now(),
  usado_em     timestamptz not null default now(),
  expira_em    timestamptz not null
);
create unique index if not exists ag_ses_token on ag_sessoes(token_hash);
create index if not exists ag_ses_usu on ag_sessoes(usuario_id);

-- senhas erradas da equipe (a trava do dono continua separada)
create table if not exists ag_usuarios_falhas(
  id           bigint generated always as identity primary key,
  barbearia_id uuid not null,
  login        text not null,
  em           timestamptz not null default now()
);
create index if not exists ag_usf_em on ag_usuarios_falhas(barbearia_id, em);

alter table ag_usuarios        enable row level security;
alter table ag_sessoes         enable row level security;
alter table ag_usuarios_falhas enable row level security;
revoke all on table ag_usuarios, ag_sessoes, ag_usuarios_falhas from public, anon, authenticated;
revoke all on sequence ag_sessoes_id_seq, ag_usuarios_falhas_id_seq from public, anon, authenticated;

-- ---------------------------------------------------------------- permissões
-- agenda_todos: vê e mexe na agenda de todos (senão, só na dele)
-- agendar: marca horário e edita a comanda | remarcar: remarca, cancela, marca falta
-- bloquear: bloqueia e desbloqueia horário | finalizar: finaliza a comanda e recebe
-- clientes: lista de clientes e histórico | fila: fila de espera | clube: assinantes e cobranças
-- caixa: caixa e vendas | relatorios: relatório da barbearia | faturamento: o próprio faturamento
-- config: serviços, preços, horários, mensagens, WhatsApp e configurações
create or replace function ag_perms_lista() returns text[] language sql immutable as $$
  select array['agenda_todos','agendar','remarcar','bloquear','finalizar','clientes','fila',
               'clube','caixa','relatorios','faturamento','config'] $$;

create or replace function ag_perms_padrao() returns jsonb language sql immutable as $$
  select jsonb_build_object('agenda_todos',false,'agendar',true,'remarcar',true,'bloquear',true,
    'finalizar',true,'clientes',false,'fila',false,'clube',false,'caixa',false,'relatorios',false,
    'faturamento',true,'config',false) $$;

-- só as chaves conhecidas, sempre true/false
create or replace function ag_perms_limpar(p jsonb) returns jsonb language sql immutable as $$
  select jsonb_object_agg(k, case when p->k = 'true'::jsonb then true
                                  when p->k = 'false'::jsonb then false
                                  else (ag_perms_padrao()->>k)::boolean end)
    from unnest(ag_perms_lista()) k $$;

create or replace function ag_pode(u jsonb, p text) returns boolean language sql immutable as $$
  select u->>'papel' = 'dono' or coalesce(u->'perms'->p = 'true'::jsonb, false) $$;

-- ---------------------------------------------------------------- quem está usando o painel
-- senha do dono  -> papel dono (pode tudo)
-- "S1.<código>"  -> sessão de alguém da equipe
-- nada disso     -> null (o painel volta para o login)
create or replace function ag_eu(p_barbearia uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  if p_barbearia is null or coalesce(p_pin, '') = '' then return null; end if;
  if left(p_pin, 3) = 'S1.' then
    if length(p_pin) > 200 then return null; end if;
    select se.id as sid, se.usado_em, u.id, u.nome, u.barbeiro_id, u.perms into s
      from ag_sessoes se join ag_usuarios u on u.id = se.usuario_id
     where se.token_hash = encode(extensions.digest(p_pin, 'sha256'), 'hex')
       and se.barbearia_id = p_barbearia and u.barbearia_id = p_barbearia
       and u.ativo and se.expira_em > now();
    if s.id is null then return null; end if;
    if s.usado_em < now() - interval '10 minutes' then
      update ag_sessoes set usado_em = now(), expira_em = greatest(expira_em, now() + interval '30 days') where id = s.sid;
      update ag_usuarios set ultimo_acesso = now() where id = s.id;
    end if;
    return jsonb_build_object('papel', 'equipe', 'usuario_id', s.id, 'nome', s.nome,
                              'barbeiro_id', s.barbeiro_id, 'perms', ag_perms_limpar(s.perms), 'sessao', s.sid);
  end if;
  if ag_adm_ok(p_barbearia, p_pin) then
    return jsonb_build_object('papel', 'dono', 'usuario_id', null, 'nome', 'Dono', 'barbeiro_id', null,
                              'perms', (select jsonb_object_agg(k, true) from unnest(ag_perms_lista()) k));
  end if;
  return null;
end; $$;

-- ---------------------------------------------------------------- login da equipe (o painel chama)
create or replace function ag_painel_entrar(p_barbearia uuid, p_login text, p_senha text, p_disp text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_login text := lower(btrim(coalesce(p_login, ''))); v_senha text := btrim(coalesce(p_senha, ''));
        u ag_usuarios; v_tok text; v_ok boolean;
begin
  if p_barbearia is null or v_login = '' or v_senha = '' then
    return jsonb_build_object('ok', false, 'motivo', 'senha'); end if;
  if (select count(*) from ag_usuarios_falhas where barbearia_id = p_barbearia and login = left(v_login, 60)
        and em > now() - interval '15 minutes') >= 8
     or (select count(*) from ag_usuarios_falhas where barbearia_id = p_barbearia
        and em > now() - interval '15 minutes') >= 40 then
    return jsonb_build_object('ok', false, 'motivo', 'bloqueado'); end if;
  select * into u from ag_usuarios where barbearia_id = p_barbearia and login = v_login and ativo;
  if u.id is null then
    perform extensions.crypt(v_senha, extensions.gen_salt('bf'));   -- mesmo tempo de resposta
    v_ok := false;
  else
    v_ok := u.senha_hash = extensions.crypt(v_senha, u.senha_hash);
  end if;
  if not v_ok then
    insert into ag_usuarios_falhas(barbearia_id, login) values (p_barbearia, left(v_login, 60));
    delete from ag_usuarios_falhas where em < now() - interval '1 day';
    return jsonb_build_object('ok', false, 'motivo', 'senha');
  end if;
  v_tok := 'S1.' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into ag_sessoes(barbearia_id, usuario_id, token_hash, disp, expira_em)
  values (p_barbearia, u.id, encode(extensions.digest(v_tok, 'sha256'), 'hex'), left(p_disp, 64), now() + interval '30 days');
  update ag_usuarios set ultimo_acesso = now() where id = u.id;
  -- no máximo 10 aparelhos por pessoa: os mais antigos saem
  delete from ag_sessoes where usuario_id = u.id
     and id not in (select id from ag_sessoes where usuario_id = u.id order by usado_em desc, id desc limit 10);
  delete from ag_sessoes where expira_em < now();
  return jsonb_build_object('ok', true, 'token', v_tok, 'nome', u.nome);
end; $$;

-- a senha do dono não pode começar como um código de sessão
create or replace function ag_adm_trocar_senha(p_barbearia uuid, p_pin text, p_nova text)
returns json language plpgsql security definer set search_path = public as $$
begin
  if left(coalesce(p_pin, ''), 3) = 'S1.' then return json_build_object('ok',false,'motivo','permissao'); end if;
  if not ag_adm_ok(p_barbearia, p_pin) then return json_build_object('ok',false,'motivo','senha'); end if;
  if p_nova is null or length(btrim(p_nova)) < 8 then return json_build_object('ok',false,'motivo','curta'); end if;
  if left(btrim(p_nova), 3) = 'S1.' then return json_build_object('ok',false,'motivo','curta'); end if;
  update ag_admin set pin_hash = extensions.crypt(btrim(p_nova), extensions.gen_salt('bf')), atualizado_em = now()
   where barbearia_id = p_barbearia;
  return json_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- telas do dono: equipe e acessos
create or replace function ag_x_equipe(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true, 'perms_lista', to_jsonb(ag_perms_lista()), 'padrao', ag_perms_padrao(),
    'itens', coalesce((select jsonb_agg(jsonb_build_object(
        'id', u.id, 'nome', u.nome, 'login', u.login, 'barbeiro_id', u.barbeiro_id, 'ativo', u.ativo,
        'perms', ag_perms_limpar(u.perms),
        'ultimo_acesso', to_char(u.ultimo_acesso at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI'),
        'aparelhos', (select count(*) from ag_sessoes s where s.usuario_id = u.id and s.expira_em > now()))
      order by u.ativo desc, u.nome) from ag_usuarios u where u.barbearia_id = b), '[]'::jsonb)) $$;

create or replace function ag_x_usuario_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid := nullif(d->>'id', '')::uuid; u ag_usuarios;
  v_nome  text := btrim(coalesce(d->>'nome', ''));
  v_login text := lower(btrim(coalesce(d->>'login', '')));
  v_senha text := btrim(coalesce(d->>'senha', ''));
  v_barb  uuid := nullif(d->>'barbeiro_id', '')::uuid;
  v_ativo boolean := coalesce(d->'ativo' <> 'false'::jsonb, true);
  v_perms jsonb := ag_perms_limpar(coalesce(d->'perms', '{}'::jsonb));
begin
  if v_id is not null then
    select * into u from ag_usuarios where id = v_id and barbearia_id = b for update;
    if u.id is null then raise exception 'motivo:nao_encontrado'; end if;
  end if;
  if v_nome = '' then raise exception 'motivo:nome'; end if;
  if v_login !~ '^[a-z0-9._-]{3,30}$' then raise exception 'motivo:login'; end if;
  if exists(select 1 from ag_usuarios where barbearia_id = b and login = v_login and id is distinct from v_id) then
    raise exception 'motivo:login_usado'; end if;
  if v_barb is not null then
    if not exists(select 1 from ag_barbeiros where id = v_barb and barbearia_id = b) then
      raise exception 'motivo:barbeiro'; end if;
    if exists(select 1 from ag_usuarios where barbearia_id = b and barbeiro_id = v_barb and id is distinct from v_id) then
      raise exception 'motivo:barbeiro_tem_acesso'; end if;
  end if;
  if (v_id is null or v_senha <> '') and length(v_senha) < 6 then raise exception 'motivo:senha_curta'; end if;
  if v_id is null then
    insert into ag_usuarios(barbearia_id, barbeiro_id, nome, login, senha_hash, ativo, perms)
    values (b, v_barb, left(v_nome, 60), v_login, extensions.crypt(v_senha, extensions.gen_salt('bf')), v_ativo, v_perms)
    returning id into v_id;
  else
    update ag_usuarios
       set barbeiro_id = v_barb, nome = left(v_nome, 60), login = v_login, ativo = v_ativo, perms = v_perms,
           senha_hash = case when v_senha <> '' then extensions.crypt(v_senha, extensions.gen_salt('bf')) else senha_hash end,
           atualizado_em = now()
     where id = v_id;
    -- senha nova ou acesso desligado: os aparelhos conectados saem
    if v_senha <> '' or not v_ativo then delete from ag_sessoes where usuario_id = v_id; end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

create or replace function ag_x_usuario_remover(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare n int;
begin
  delete from ag_usuarios where id = nullif(d->>'id', '')::uuid and barbearia_id = b;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'motivo:nao_encontrado'; end if;
  return jsonb_build_object('ok', true);
end; $$;

-- tira o acesso de todos os aparelhos dessa pessoa (ela entra de novo com a senha)
create or replace function ag_x_usuario_desconectar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare n int;
begin
  if not exists(select 1 from ag_usuarios where id = nullif(d->>'id', '')::uuid and barbearia_id = b) then
    raise exception 'motivo:nao_encontrado'; end if;
  delete from ag_sessoes where usuario_id = nullif(d->>'id', '')::uuid and barbearia_id = b;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'aparelhos', n);
end; $$;

-- a própria pessoa da equipe troca a senha (os outros aparelhos dela saem)
create or replace function ag_x_minha_senha(b uuid, u jsonb, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare x ag_usuarios; v_nova text := btrim(coalesce(d->>'nova', ''));
begin
  if u->>'papel' <> 'equipe' then return jsonb_build_object('ok', false, 'motivo', 'acao'); end if;
  select * into x from ag_usuarios where id = (u->>'usuario_id')::uuid and barbearia_id = b for update;
  if (select count(*) from ag_usuarios_falhas where barbearia_id = b and login = x.login
        and em > now() - interval '15 minutes') >= 8 then
    return jsonb_build_object('ok', false, 'motivo', 'bloqueado'); end if;
  if x.senha_hash <> extensions.crypt(btrim(coalesce(d->>'atual', '')), x.senha_hash) then
    insert into ag_usuarios_falhas(barbearia_id, login) values (b, x.login);
    return jsonb_build_object('ok', false, 'motivo', 'senha_atual');
  end if;
  if length(v_nova) < 6 then return jsonb_build_object('ok', false, 'motivo', 'senha_curta'); end if;
  update ag_usuarios set senha_hash = extensions.crypt(v_nova, extensions.gen_salt('bf')), atualizado_em = now()
   where id = x.id;
  delete from ag_sessoes where usuario_id = x.id and id <> (u->>'sessao')::bigint;
  return jsonb_build_object('ok', true);
end; $$;

-- faturamento de um profissional (pagamentos das comandas dele)
create or replace function ag_eq_faturado(b uuid, p_barb uuid, p_de date, p_ate date) returns numeric
language sql stable set search_path = public as $$
  select coalesce(sum(p.valor), 0) from ag_pagamentos p join ag_agendamentos a on a.id = p.agendamento_id
   where p.barbearia_id = b and a.barbeiro_id = p_barb and p.data between p_de and p_ate $$;

-- ---------------------------------------------------------------- o que a equipe pode pedir
-- (o dono pode tudo e não passa por aqui)
create or replace function ag_adm_permite(b uuid, u jsonb, p_acao text, d jsonb) returns boolean
language plpgsql stable set search_path = public as $$
declare v_barb uuid := nullif(u->>'barbeiro_id', '')::uuid;
        v_todos boolean := ag_pode(u, 'agenda_todos');
        v_alvo uuid; v_achou boolean := false; v_novo uuid;
begin
  -- leitura básica: cada uma é filtrada depois (ag_adm_filtrar)
  if p_acao in ('dados', 'metrics', 'dia', 'notificacoes', 'wa_dia', 'cliente') then return true; end if;

  if p_acao = 'agendar' then
    return ag_pode(u, 'agendar') and (v_todos or nullif(d->>'barbeiro_id', '')::uuid = v_barb);
  end if;

  if p_acao in ('status', 'remarcar', 'comanda_salvar', 'finalizar', 'desfazer', 'wa_ag')
     or (p_acao = 'wa_resposta_vista' and d ? 'agendamento_id') then
    if p_acao in ('status', 'remarcar') and not ag_pode(u, 'remarcar') then return false; end if;
    if p_acao = 'comanda_salvar' and not (ag_pode(u, 'agendar') or ag_pode(u, 'finalizar')) then return false; end if;
    if p_acao in ('finalizar', 'desfazer') and not ag_pode(u, 'finalizar') then return false; end if;
    select a.barbeiro_id, true into v_alvo, v_achou from ag_agendamentos a
     where a.barbearia_id = b
       and a.id = nullif(case when p_acao = 'wa_resposta_vista' then d->>'agendamento_id' else d->>'id' end, '')::uuid;
    if not v_achou then return true; end if;            -- a própria ação responde "não encontrado"
    if not (v_todos or v_alvo = v_barb) then return false; end if;
    if p_acao = 'remarcar' then
      v_novo := nullif(d->>'barbeiro_id', '')::uuid;
      if v_novo is not null and not v_todos and v_novo <> v_barb then return false; end if;
    end if;
    return true;
  end if;

  if p_acao = 'bloquear' then
    -- "todos os profissionais" (barbeiro vazio) só com Configurações
    if nullif(d->>'barbeiro_id', '') is null then return ag_pode(u, 'config'); end if;
    return ag_pode(u, 'bloquear') and (v_todos or nullif(d->>'barbeiro_id', '')::uuid = v_barb);
  end if;
  if p_acao = 'desbloquear' then
    if not ag_pode(u, 'bloquear') then return false; end if;
    select x.barbeiro_id, true into v_alvo, v_achou from ag_bloqueios x
     where x.barbearia_id = b and x.id = nullif(d->>'id', '')::uuid;
    if not v_achou then return true; end if;
    if v_alvo is null then return ag_pode(u, 'config'); end if;
    return v_todos or v_alvo = v_barb;
  end if;
  if p_acao = 'bloqueios' then return ag_pode(u, 'bloquear') or v_todos; end if;

  if p_acao in ('horarios_salvar', 'barbeiro_salvar', 'servico_salvar', 'produto_salvar', 'forma_salvar',
                'template_salvar', 'plano_salvar', 'config_salvar', 'wa', 'wa_salvar', 'wa_teste',
                'wa_conexao', 'wa_msg_cancelar', 'wa_resposta_vista') then
    return ag_pode(u, 'config');
  end if;
  if p_acao in ('fila', 'fila_status', 'fila_add') then return ag_pode(u, 'fila'); end if;
  if p_acao in ('clientes', 'cliente_salvar', 'wa_contato') then return ag_pode(u, 'clientes'); end if;
  if p_acao in ('assinantes', 'assinante', 'assinante_salvar', 'assinante_remover', 'assinantes_importar',
                'clube_resumo', 'cobrancas', 'cobranca_pagar', 'cobranca_desfazer', 'cobranca_salvar',
                'cobranca_cancelar', 'clube_receb', 'clube_receb_salvar', 'clube_receb_remover') then
    return ag_pode(u, 'clube');
  end if;
  if p_acao in ('caixa', 'caixa_mov', 'caixa_mov_remover', 'caixa_fechar', 'venda', 'venda_desfazer') then
    return ag_pode(u, 'caixa');
  end if;
  if p_acao = 'relatorio' then return ag_pode(u, 'relatorios') or ag_pode(u, 'faturamento'); end if;
  -- equipe e acessos: só o dono
  return false;
end; $$;

-- ---------------------------------------------------------------- o que a equipe vê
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
                 or (e->>'barbeiro_id' is null and e->>'tipo' in ('bloqueio', 'desbloqueio'))
                 or (e->>'tipo' = 'fila' and ag_pode(u, 'fila') and e->>'barbeiro_id' is null)), '[]'::jsonb));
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
      r := jsonb_build_object('ok', true, 'contagem', r->'contagem');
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

-- ---------------------------------------------------------------- as ações (mesmas de antes + equipe)
create or replace function ag_adm_exec(b uuid, p_acao text, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
begin
    case p_acao
      when 'dados'                  then return ag_x_dados(b, d);
      when 'metrics'                then return ag_x_metrics(b, d);
      when 'dia'                    then return ag_x_dia(b, d);
      when 'agendar'                then return ag_x_agendar(b, d);
      when 'status'                 then return ag_x_status(b, d);
      when 'remarcar'               then return ag_x_remarcar(b, d);
      when 'comanda_salvar'         then return ag_x_comanda_salvar(b, d);
      when 'finalizar'              then return ag_x_finalizar(b, d);
      when 'desfazer'               then return ag_x_desfazer(b, d);
      when 'bloquear'               then return ag_x_bloquear(b, d);
      when 'desbloquear'            then return ag_x_desbloquear(b, d);
      when 'bloqueios'              then return ag_x_bloqueios(b, d);
      when 'horarios_salvar'        then return ag_x_horarios_salvar(b, d);
      when 'barbeiro_salvar'        then return ag_x_barbeiro_salvar(b, d);
      when 'servico_salvar'         then return ag_x_servico_salvar(b, d);
      when 'produto_salvar'         then return ag_x_produto_salvar(b, d);
      when 'forma_salvar'           then return ag_x_forma_salvar(b, d);
      when 'template_salvar'        then return ag_x_template_salvar(b, d);
      when 'plano_salvar'           then return ag_x_plano_salvar(b, d);
      when 'config_salvar'          then return ag_x_config_salvar(b, d);
      when 'fila'                   then return ag_x_fila(b, d);
      when 'fila_status'            then return ag_x_fila_status(b, d);
      when 'fila_add'               then return ag_x_fila_add(b, d);
      when 'clientes'               then return ag_x_clientes(b, d);
      when 'cliente'                then return ag_x_cliente(b, d);
      when 'cliente_salvar'         then return ag_x_cliente_salvar(b, d);
      when 'assinantes'             then return ag_x_assinantes(b, d);
      when 'assinante'              then return ag_x_assinante(b, d);
      when 'assinante_salvar'       then return ag_x_assinante_salvar(b, d);
      when 'assinante_remover'      then return ag_x_assinante_remover(b, d);
      when 'assinantes_importar'    then return ag_x_assinantes_importar(b, d);
      when 'clube_resumo'           then return ag_x_clube_resumo(b, d);
      when 'cobrancas'              then return ag_x_cobrancas(b, d);
      when 'cobranca_pagar'         then return ag_x_cobranca_pagar(b, d);
      when 'cobranca_desfazer'      then return ag_x_cobranca_desfazer(b, d);
      when 'cobranca_salvar'        then return ag_x_cobranca_salvar(b, d);
      when 'cobranca_cancelar'      then return ag_x_cobranca_cancelar(b, d);
      when 'clube_receb'            then return ag_x_clube_receb(b, d);
      when 'clube_receb_salvar'     then return ag_x_clube_receb_salvar(b, d);
      when 'clube_receb_remover'    then return ag_x_clube_receb_remover(b, d);
      when 'caixa'                  then return ag_x_caixa(b, d);
      when 'caixa_mov'              then return ag_x_caixa_mov(b, d);
      when 'caixa_mov_remover'      then return ag_x_caixa_mov_remover(b, d);
      when 'caixa_fechar'           then return ag_x_caixa_fechar(b, d);
      when 'venda'                  then return ag_x_venda(b, d);
      when 'venda_desfazer'         then return ag_x_venda_desfazer(b, d);
      when 'relatorio'              then return ag_x_relatorio(b, d);
      when 'notificacoes'           then return ag_x_notificacoes(b, d);
      when 'wa'                     then return ag_x_wa(b, d);
      when 'wa_salvar'              then return ag_x_wa_salvar(b, d);
      when 'wa_teste'               then return ag_x_wa_teste(b, d);
      when 'wa_conexao'             then return ag_x_wa_conexao(b, d);
      when 'wa_dia'                 then return ag_x_wa_dia(b, d);
      when 'wa_ag'                  then return ag_x_wa_ag(b, d);
      when 'wa_msg_cancelar'        then return ag_x_wa_msg_cancelar(b, d);
      when 'wa_resposta_vista'      then return ag_x_wa_resposta_vista(b, d);
      when 'wa_contato'             then return ag_x_wa_contato(b, d);
      when 'equipe'                 then return ag_x_equipe(b, d);
      when 'usuario_salvar'         then return ag_x_usuario_salvar(b, d);
      when 'usuario_remover'        then return ag_x_usuario_remover(b, d);
      when 'usuario_desconectar'    then return ag_x_usuario_desconectar(b, d);
      else return jsonb_build_object('ok', false, 'motivo', 'acao');
    end case;
end; $$;

-- ---------------------------------------------------------------- ag_adm: dono ou equipe
create or replace function ag_adm(p_barbearia uuid, p_pin text, p_acao text, p_dados jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb := coalesce(p_dados, '{}'::jsonb); u jsonb;
begin
  u := ag_eu(p_barbearia, p_pin);
  if u is null then return jsonb_build_object('ok', false, 'motivo', 'senha'); end if;
  -- os avisos sabem que veio do painel e de qual aparelho (pra não avisar quem fez)
  perform set_config('ag.origem', 'painel', true);
  perform set_config('ag.disp', coalesce(left(d->>'_disp', 64), ''), true);
  begin
    if p_acao = 'sair' then
      if u->>'papel' = 'equipe' then delete from ag_sessoes where id = (u->>'sessao')::bigint; end if;
      return jsonb_build_object('ok', true);
    elsif p_acao = 'minha_senha' then
      return ag_x_minha_senha(p_barbearia, u, d);
    end if;
    if u->>'papel' <> 'dono' and not ag_adm_permite(p_barbearia, u, p_acao, d) then
      return jsonb_build_object('ok', false, 'motivo', 'permissao');
    end if;
    -- sem o relatório da casa, o valor do clube digitado não vale (é o dono quem lança)
    if u->>'papel' <> 'dono' and p_acao = 'relatorio' and not ag_pode(u, 'relatorios') then
      d := d - 'clube_recebido';
    end if;
    return ag_adm_filtrar(p_barbearia, u, p_acao, d, ag_adm_exec(p_barbearia, p_acao, d));
  exception
    when unique_violation then
      return jsonb_build_object('ok', false, 'motivo', 'ocupado');
    when others then
      if sqlerrm like 'motivo:%' then return jsonb_build_object('ok', false, 'motivo', substr(sqlerrm, 8)); end if;
      return jsonb_build_object('ok', false, 'motivo', 'erro', 'detalhe', sqlerrm);
  end;
end; $$;

-- ---------------------------------------------------------------- permissões
-- internas: só o painel (pelo ag_adm) chega nelas
revoke all on function ag_perms_lista(), ag_perms_padrao(), ag_perms_limpar(jsonb), ag_pode(jsonb, text),
  ag_eu(uuid, text), ag_x_equipe(uuid, jsonb), ag_x_usuario_salvar(uuid, jsonb), ag_x_usuario_remover(uuid, jsonb),
  ag_x_usuario_desconectar(uuid, jsonb), ag_x_minha_senha(uuid, jsonb, jsonb), ag_eq_faturado(uuid, uuid, date, date),
  ag_adm_permite(uuid, jsonb, text, jsonb), ag_adm_filtrar(uuid, jsonb, text, jsonb, jsonb), ag_adm_exec(uuid, text, jsonb)
  from public, anon, authenticated;
-- o painel chama estas com a chave pública; cada uma confere a senha ou a sessão
revoke all on function ag_painel_entrar(uuid, text, text, text), ag_adm(uuid, text, text, jsonb),
  ag_adm_trocar_senha(uuid, text, text) from public;
grant execute on function ag_painel_entrar(uuid, text, text, text), ag_adm(uuid, text, text, jsonb),
  ag_adm_trocar_senha(uuid, text, text) to anon, authenticated;
