-- 021: notificações no celular (Web Push) para o dono e a equipe.
--
-- Cada pessoa ativa as notificações no próprio aparelho (no painel) e escolhe o que quer receber:
-- novo agendamento, cancelamento, remarcação, fila de espera, bloqueio de horário, pagamento online,
-- respostas do WhatsApp e o resumo do dia (faturamento). A equipe só recebe o que já veria nos avisos
-- do painel (a própria coluna, ou a agenda de todos se tiver essa permissão). Quem fez a ação pelo painel
-- não é avisado (nem no aparelho em que fez, nem nos outros aparelhos dele).
--
-- Tabelas novas, todas fechadas para a chave pública:
--   ag_push_sistema     chaves VAPID (criadas pela função ag-push; a privada nunca sai do servidor),
--                       a chave que acorda a função e o endereço dela
--   ag_push_config      por barbearia: resumo do dia ligado e a hora
--   ag_push_inscricoes  cada aparelho: de quem é, o endereço do serviço de push do navegador e as chaves
--                       dele (o conteúdo vai cifrado: o Google/Apple/Mozilla não leem), o que quer receber
--   ag_push_fila        o que falta mandar para cada aparelho, com tentativas e a resposta do serviço
-- Quem manda é a função ag-push (Deno, chave de serviço): ag_push_vapid, ag_push_vapid_salvar,
-- ag_push_lote e ag_push_resultado (só a chave de serviço chama, e só com a chave que acorda a função).
-- O aviso entra na fila quando a operação termina (gatilho adiado em ag_notificacoes) e acorda a função
-- pelo pg_net. O pg_cron 'ag-push-tick' (1 por minuto) manda o resumo do dia, acorda a função quando
-- sobrou fila e pede as chaves VAPID enquanto elas não existem.
-- Ações do painel (ag_adm): push_info, push_inscrever, push_preferencias, push_remover, push_teste
-- (qualquer pessoa logada, sempre nos próprios aparelhos; o dono vê e tira os de todos) e
-- push_config_salvar (precisa de 'config').
-- O ag_adm passa a deixar quem está usando o painel em ag.eu (só dentro da transação).

-- ---------------------------------------------------------------- tabelas
create table if not exists ag_push_sistema(
  id              int primary key default 1 check (id = 1),
  vapid_publica   text,
  vapid_privada   jsonb,
  chave_acordar   text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  funcao_url      text not null default 'https://pibuakgjfphxlhvcilwv.supabase.co/functions/v1/ag-push',
  assunto         text not null default 'https://demoi-agendamento.vercel.app',
  vapid_pedido_em timestamptz,
  criado_em       timestamptz not null default now()
);
insert into ag_push_sistema(id) values (1) on conflict (id) do nothing;

create table if not exists ag_push_config(
  barbearia_id  uuid primary key,
  resumo_ligado boolean not null default true,
  resumo_hora   time not null default '20:00',
  resumo_dia    date,
  atualizado_em timestamptz not null default now()
);
insert into ag_push_config(barbearia_id) select barbearia_id from ag_config on conflict (barbearia_id) do nothing;

create table if not exists ag_push_inscricoes(
  id            bigint generated always as identity primary key,
  barbearia_id  uuid not null,
  usuario_id    uuid references ag_usuarios(id) on delete cascade,   -- null = dono
  disp          text,
  aparelho      text,
  endpoint      text not null,
  p256dh        text not null,
  auth          text not null,
  tipos         text[] not null default '{}',
  ativo         boolean not null default true,
  falhas        int not null default 0,
  ultimo_ok     timestamptz,
  ultimo_erro   text,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists ag_push_insc_endpoint on ag_push_inscricoes(endpoint);
create index if not exists ag_push_insc_b on ag_push_inscricoes(barbearia_id) where ativo;

create table if not exists ag_push_fila(
  id             bigint generated always as identity primary key,
  barbearia_id   uuid not null,
  inscricao_id   bigint not null references ag_push_inscricoes(id) on delete cascade,
  notificacao_id bigint references ag_notificacoes(id) on delete cascade,
  titulo         text,
  texto          text,
  url            text,
  tag            text,
  status         text not null default 'pendente',   -- pendente | enviando | enviado | falhou | expirado
  tentativas     int not null default 0,
  enviar_em      timestamptz not null default now(),
  pego_em        timestamptz,
  http           int,
  erro           text,
  criado_em      timestamptz not null default now(),
  enviado_em     timestamptz
);
create index if not exists ag_push_fila_pend on ag_push_fila(enviar_em) where status = 'pendente';
create index if not exists ag_push_fila_insc on ag_push_fila(inscricao_id, criado_em desc);
create index if not exists ag_push_fila_notif on ag_push_fila(notificacao_id) where notificacao_id is not null;

alter table ag_push_sistema enable row level security;
alter table ag_push_config enable row level security;
alter table ag_push_inscricoes enable row level security;
alter table ag_push_fila enable row level security;
revoke all on ag_push_sistema, ag_push_config, ag_push_inscricoes, ag_push_fila from public, anon, authenticated;

-- ---------------------------------------------------------------- ajudantes
-- quem está usando o painel nesta chamada (o ag_adm grava; vazio fora dele)
create or replace function ag_push_eu() returns jsonb language sql stable as $$
  select nullif(current_setting('ag.eu', true), '')::jsonb $$;

-- categoria do aviso no celular
create or replace function ag_push_categoria(p_tipo text) returns text language sql immutable as $$
  select case p_tipo
    when 'novo' then 'novo' when 'cancelado' then 'cancelado' when 'remarcado' then 'remarcado'
    when 'fila' then 'fila' when 'bloqueio' then 'bloqueio' when 'desbloqueio' then 'bloqueio'
    when 'pagamento' then 'pagamento' when 'whatsapp' then 'whatsapp' end $$;

-- o que cada pessoa pode escolher receber (a equipe: só o que pode chegar nos avisos dela)
create or replace function ag_push_tipos_de(u jsonb) returns text[] language sql stable set search_path = public as $$
  select case when u->>'papel' = 'dono'
    then array['novo','cancelado','remarcado','fila','bloqueio','pagamento','whatsapp','resumo']
    else array(select t from unnest(array['novo','cancelado','remarcado','fila','bloqueio','pagamento','whatsapp','resumo'])
                               with ordinality x(t, o)
      where case t
        when 'bloqueio'  then true
        when 'fila'      then ag_pode(u, 'fila') or ag_pode(u, 'agenda_todos')
        when 'pagamento' then nullif(u->>'barbeiro_id', '') is not null or ag_pode(u, 'agenda_todos')
                              or ag_pode(u, 'clube') or ag_pode(u, 'caixa')
        when 'resumo'    then nullif(u->>'barbeiro_id', '') is not null or ag_pode(u, 'relatorios')
        else nullif(u->>'barbeiro_id', '') is not null or ag_pode(u, 'agenda_todos') end
      order by o)
  end $$;

-- a equipe recebe o mesmo que vê nos avisos do painel (ag_adm_filtrar da 019, ação 'notificacoes')
create or replace function ag_push_ve(us ag_usuarios, n ag_notificacoes) returns boolean
language sql stable set search_path = public as $$
  with u as (select jsonb_build_object('papel', 'equipe', 'perms', ag_perms_limpar(us.perms)) as j)
  select coalesce(case
    -- pagamento do clube (sem profissional): só quem cuida do clube ou do caixa
    when n.tipo = 'pagamento' and n.barbeiro_id is null
      then ag_pode((select j from u), 'clube') or ag_pode((select j from u), 'caixa')
    when ag_pode((select j from u), 'agenda_todos') then true
    when n.barbeiro_id is not null then n.barbeiro_id = us.barbeiro_id
    when n.tipo in ('bloqueio', 'desbloqueio') then true
    when n.tipo = 'fila' then ag_pode((select j from u), 'fila')
    else false end, false) $$;

-- base64url sem "="
create or replace function ag_push_b64u(p text) returns text language sql immutable as $$
  select rtrim(translate(btrim(coalesce(p, '')), '+/', '-_'), '=') $$;

-- só os serviços de push dos navegadores (Chrome/Android, Firefox, Safari/iPhone, Edge/Windows)
create or replace function ag_push_endpoint_ok(p text) returns boolean language sql immutable as $$
  select coalesce(length(p) between 30 and 1000
    and p ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[!-~]*$', false) $$;

-- acorda a função ag-push (uma vez por transação; o pg_net só manda depois do commit)
create or replace function ag_push_acordar() returns void
language plpgsql security definer set search_path = public as $$
declare s ag_push_sistema;
begin
  if current_setting('ag.push_acordou', true) = '1' then return; end if;
  select * into s from ag_push_sistema where id = 1;
  if s.id is null or coalesce(s.funcao_url, '') = '' then return; end if;
  perform net.http_post(url := s.funcao_url, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-ag-push', s.chave_acordar),
    timeout_milliseconds := 10000);
  perform set_config('ag.push_acordou', '1', true);
exception when others then null;
end; $$;

-- ---------------------------------------------------------------- aviso novo -> fila dos aparelhos
-- Roda no fim da operação (gatilho adiado): o aviso já está com o texto final (vários dias viram um só).
-- Quem fez pelo painel está em ag.eu (o ag_adm grava na mesma transação): ele não é avisado, em nenhum aparelho.
create or replace function ag_push_tg_notif() returns trigger
language plpgsql security definer set search_path = public as $$
declare n ag_notificacoes; v_cat text; v_eu jsonb; v_autor uuid; v_autor_dono boolean; k int;
begin
  begin
    select * into n from ag_notificacoes where id = new.id;
    v_cat := ag_push_categoria(n.tipo);
    if n.id is null or v_cat is null then return null; end if;
    v_eu := ag_push_eu();
    v_autor_dono := coalesce(v_eu->>'papel' = 'dono', false);
    v_autor := case when v_eu->>'papel' = 'equipe' then nullif(v_eu->>'usuario_id', '')::uuid end;
    insert into ag_push_fila(barbearia_id, inscricao_id, notificacao_id)
    select n.barbearia_id, i.id, n.id
      from ag_push_inscricoes i left join ag_usuarios us on us.id = i.usuario_id
     where i.barbearia_id = n.barbearia_id and i.ativo and v_cat = any(i.tipos)
       and (n.disp is null or i.disp is distinct from n.disp)
       and not (v_autor_dono and i.usuario_id is null)
       and (v_autor is null or i.usuario_id is distinct from v_autor)
       and (i.usuario_id is null or (us.ativo and ag_push_ve(us, n)));
    get diagnostics k = row_count;
    if k > 0 then perform ag_push_acordar(); end if;
  exception when others then null;   -- o celular nunca atrapalha a operação
  end;
  return null;
end; $$;

drop trigger if exists ag_push_notif on ag_notificacoes;
create constraint trigger ag_push_notif after insert on ag_notificacoes
  deferrable initially deferred for each row execute function ag_push_tg_notif();

-- ---------------------------------------------------------------- resumo do dia
create or replace function ag_push_resumo(b uuid, p_dia date) returns int
language plpgsql security definer set search_path = public as $$
declare i record; u jsonb; v_txt text; v_url text; v_n int := 0;
        h_at int; h_cl int; h_av int; h_fal int; h_fat numeric; h_am int;
        p_at int; p_am int; p_fat numeric;
begin
  select count(*) filter (where status = 'concluido'), count(*) filter (where status = 'concluido' and is_clube),
         count(*) filter (where status = 'concluido' and not is_clube), count(*) filter (where status = 'nao_compareceu')
    into h_at, h_cl, h_av, h_fal
    from ag_agendamentos where barbearia_id = b and data = p_dia;
  select coalesce(sum(valor), 0) into h_fat from ag_pagamentos where barbearia_id = b and data = p_dia;
  select count(*) into h_am from ag_agendamentos where barbearia_id = b and data = p_dia + 1 and status = 'confirmado';
  if h_at = 0 and h_fat = 0 and h_am = 0 then return 0; end if;   -- dia sem movimento: não manda nada
  for i in select s.id, s.usuario_id, us.perms, us.barbeiro_id, us.ativo as u_ativo
             from ag_push_inscricoes s left join ag_usuarios us on us.id = s.usuario_id
            where s.barbearia_id = b and s.ativo and 'resumo' = any(s.tipos)
  loop
    if i.usuario_id is null then
      u := jsonb_build_object('papel', 'dono');
    else
      if not coalesce(i.u_ativo, false) then continue; end if;
      u := jsonb_build_object('papel', 'equipe', 'perms', ag_perms_limpar(i.perms), 'barbeiro_id', i.barbeiro_id);
    end if;
    if ag_pode(u, 'relatorios') then
      v_txt := ag_wa_brl(h_fat) || ' em ' || h_at || case when h_at = 1 then ' atendimento' else ' atendimentos' end
            || case when h_at > 0 then ' (' || h_cl || ' clube, ' || h_av || ' avulso)' else '' end
            || case when h_fal = 1 then ' · 1 falta' when h_fal > 1 then ' · ' || h_fal || ' faltas' else '' end
            || ' · Amanhã: ' || h_am || case when h_am = 1 then ' marcado' else ' marcados' end;
      v_url := '/#relatorio';
    elsif i.barbeiro_id is not null then
      select count(*) filter (where data = p_dia and status = 'concluido'),
             count(*) filter (where data = p_dia + 1 and status = 'confirmado')
        into p_at, p_am
        from ag_agendamentos where barbearia_id = b and barbeiro_id = i.barbeiro_id and data in (p_dia, p_dia + 1);
      if p_at = 0 and p_am = 0 then continue; end if;
      p_fat := case when ag_pode(u, 'faturamento') then ag_eq_faturado(b, i.barbeiro_id, p_dia, p_dia) end;
      v_txt := 'Você: ' || p_at || case when p_at = 1 then ' atendimento' else ' atendimentos' end
            || case when p_fat is not null then ' · ' || ag_wa_brl(p_fat) else '' end
            || ' · Amanhã: ' || p_am || case when p_am = 1 then ' marcado' else ' marcados' end || ' com você';
      v_url := '/#agenda';
    else
      continue;
    end if;
    insert into ag_push_fila(barbearia_id, inscricao_id, titulo, texto, url, tag)
    values (b, i.id, 'Resumo de hoje · ' || ag_n_dia(p_dia), v_txt, v_url, 'resumo');
    v_n := v_n + 1;
  end loop;
  if v_n > 0 then perform ag_push_acordar(); end if;
  return v_n;
end; $$;

-- ---------------------------------------------------------------- relógio (pg_cron, 1 por minuto)
create or replace function ag_push_tick() returns jsonb
language plpgsql security definer set search_path = public as $$
declare s ag_push_sistema; c record; v_agora timestamp := ag_agora(); v_resumos int := 0; v_acordou boolean := false;
begin
  for c in select p.barbearia_id from ag_push_config p
            where p.resumo_ligado and (p.resumo_dia is null or p.resumo_dia < v_agora::date)
              and v_agora::time >= p.resumo_hora
  loop
    update ag_push_config set resumo_dia = v_agora::date where barbearia_id = c.barbearia_id;
    v_resumos := v_resumos + ag_push_resumo(c.barbearia_id, v_agora::date);
  end loop;
  select * into s from ag_push_sistema where id = 1;
  if s.vapid_publica is null then
    if s.vapid_pedido_em is null or s.vapid_pedido_em < now() - interval '10 minutes' then
      update ag_push_sistema set vapid_pedido_em = now() where id = 1;
      perform ag_push_acordar(); v_acordou := true;
    end if;
  elsif exists(select 1 from ag_push_fila where status = 'pendente' and enviar_em <= now())
     or exists(select 1 from ag_push_fila where status = 'enviando' and pego_em < now() - interval '2 minutes') then
    perform ag_push_acordar(); v_acordou := true;
  end if;
  return jsonb_build_object('resumos', v_resumos, 'acordou', v_acordou or v_resumos > 0);
end; $$;

do $$
begin
  if exists(select 1 from pg_extension where extname = 'pg_cron') then
    if not exists(select 1 from cron.job where jobname = 'ag-push-tick') then
      perform cron.schedule('ag-push-tick', '* * * * *', 'select public.ag_push_tick()');
    end if;
  end if;
end $$;

-- ---------------------------------------------------------------- a função ag-push chama (chave de serviço)
create or replace function ag_push_vapid(p_chave text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when s.chave_acordar = p_chave
    then jsonb_build_object('ok', true, 'publica', s.vapid_publica, 'privada', s.vapid_privada, 'assunto', s.assunto)
    else jsonb_build_object('ok', false, 'motivo', 'chave') end
  from ag_push_sistema s where s.id = 1 $$;

create or replace function ag_push_vapid_salvar(p_chave text, p_publica text, p_privada jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists(select 1 from ag_push_sistema where id = 1 and chave_acordar = p_chave) then
    return jsonb_build_object('ok', false, 'motivo', 'chave'); end if;
  if coalesce(p_publica, '') !~ '^[A-Za-z0-9_-]{87}$' or p_privada->>'kty' is distinct from 'EC'
     or p_privada->>'crv' is distinct from 'P-256' or coalesce(p_privada->>'d', '') !~ '^[A-Za-z0-9_-]{43}$' then
    return jsonb_build_object('ok', false, 'motivo', 'chave_invalida'); end if;
  -- só grava se ainda não houver: duas chamadas ao mesmo tempo ficam com a mesma chave
  update ag_push_sistema set vapid_publica = p_publica,
         vapid_privada = jsonb_build_object('kty', 'EC', 'crv', 'P-256', 'x', p_privada->>'x', 'y', p_privada->>'y', 'd', p_privada->>'d')
   where id = 1 and vapid_publica is null;
  return ag_push_vapid(p_chave);
end; $$;

-- separa até p_max envios (cada um vira 'enviando') e devolve o que a função precisa para mandar
create or replace function ag_push_lote(p_chave text, p_max int default 50) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ids bigint[];
begin
  if not exists(select 1 from ag_push_sistema where id = 1 and chave_acordar = p_chave) then
    return jsonb_build_object('ok', false, 'motivo', 'chave'); end if;
  delete from ag_push_fila where criado_em < now() - interval '15 days';
  -- a função caiu no meio: volta para a fila (até 3 tentativas)
  update ag_push_fila set status = case when tentativas >= 3 then 'falhou' else 'pendente' end,
         erro = coalesce(erro, 'sem resposta'), pego_em = null
   where status = 'enviando' and pego_em < now() - interval '2 minutes';
  -- aviso velho não sai mais; aparelho desligado também não
  update ag_push_fila f set status = 'expirado', erro = 'venceu na fila'
   where f.status = 'pendente' and f.criado_em < now() - interval '6 hours';
  update ag_push_fila f set status = 'expirado', erro = 'aparelho desligado'
    from ag_push_inscricoes i where i.id = f.inscricao_id and f.status = 'pendente' and not i.ativo;
  with x as (
    select f.id from ag_push_fila f
     where f.status = 'pendente' and f.enviar_em <= now()
     order by f.id limit least(greatest(coalesce(p_max, 50), 1), 200)
     for update of f skip locked),
  y as (update ag_push_fila f set status = 'enviando', tentativas = f.tentativas + 1, pego_em = now()
          from x where f.id = x.id returning f.id)
  select array_agg(id) into v_ids from y;
  return jsonb_build_object('ok', true, 'itens', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', f.id, 'endpoint', i.endpoint, 'p256dh', i.p256dh, 'auth', i.auth,
      'titulo', coalesce(n.titulo, f.titulo, 'Demôi'), 'texto', coalesce(n.texto, f.texto, ''),
      'url', coalesce(f.url, case when n.id is not null then '/?aviso=' || n.id else '/' end),
      'tag', coalesce(f.tag, 'n' || n.id), 'aviso', n.id,
      'ttl', case when n.id is not null then 21600 when f.tag = 'teste' then 600 else 43200 end,
      'urgencia', case when f.tag = 'resumo' then 'normal' else 'high' end) order by f.id)
      from ag_push_fila f join ag_push_inscricoes i on i.id = f.inscricao_id
      left join ag_notificacoes n on n.id = f.notificacao_id
     where f.id = any(v_ids)), '[]'::jsonb));
end; $$;

-- resposta de cada envio: [{id, http, erro}]
create or replace function ag_push_resultado(p_chave text, p_res jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record; f ag_push_fila; v_n int := 0;
begin
  if not exists(select 1 from ag_push_sistema where id = 1 and chave_acordar = p_chave) then
    return jsonb_build_object('ok', false, 'motivo', 'chave'); end if;
  if jsonb_typeof(p_res) is distinct from 'array' then return jsonb_build_object('ok', false, 'motivo', 'dados'); end if;
  for r in select * from jsonb_to_recordset(p_res) as x(id bigint, http int, erro text) loop
    select * into f from ag_push_fila where id = r.id and status = 'enviando';
    if f.id is null then continue; end if;
    v_n := v_n + 1;
    if r.http between 200 and 299 then
      update ag_push_fila set status = 'enviado', http = r.http, erro = null, enviado_em = now(), pego_em = null where id = f.id;
      update ag_push_inscricoes set falhas = 0, ultimo_ok = now(), ultimo_erro = null where id = f.inscricao_id;
    elsif r.http in (404, 410) then
      -- o navegador tirou a permissão ou trocou a inscrição: o aparelho sai
      update ag_push_fila set status = 'expirado', http = r.http, erro = left(r.erro, 300), pego_em = null where id = f.id;
      update ag_push_inscricoes set ativo = false, ultimo_erro = 'o aparelho saiu das notificações (' || r.http || ')',
             atualizado_em = now() where id = f.inscricao_id;
    elsif (r.http is null or r.http = 0 or r.http = 429 or r.http >= 500) and f.tentativas < 3 then
      update ag_push_fila set status = 'pendente', http = r.http, erro = left(r.erro, 300), pego_em = null,
             enviar_em = now() + make_interval(secs => 30 * f.tentativas * f.tentativas) where id = f.id;
    else
      update ag_push_fila set status = 'falhou', http = r.http, erro = left(r.erro, 300), pego_em = null where id = f.id;
      update ag_push_inscricoes set falhas = falhas + 1,
             ultimo_erro = left(coalesce(r.http::text, 'rede') || ': ' || coalesce(r.erro, ''), 300),
             ativo = case when falhas + 1 >= 10 then false else ativo end
       where id = f.inscricao_id;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'n', v_n);
end; $$;

-- ---------------------------------------------------------------- painel
create or replace function ag_x_push_info(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare u jsonb := ag_push_eu(); v_usu uuid; v_dono boolean; s ag_push_sistema; p ag_push_config; v_este bigint;
begin
  if u is null then return jsonb_build_object('ok', false, 'motivo', 'senha'); end if;
  v_usu := nullif(u->>'usuario_id', '')::uuid; v_dono := u->>'papel' = 'dono';
  select * into s from ag_push_sistema where id = 1;
  select * into p from ag_push_config where barbearia_id = b;
  if coalesce(d->>'endpoint', '') <> '' then
    select id into v_este from ag_push_inscricoes
     where endpoint = d->>'endpoint' and barbearia_id = b and usuario_id is not distinct from v_usu and ativo;
  end if;
  return jsonb_build_object('ok', true,
    'publica', s.vapid_publica,
    'tipos', to_jsonb(ag_push_tipos_de(u)),
    'este', v_este,
    'aparelhos', coalesce((select jsonb_agg(jsonb_build_object(
        'id', i.id, 'aparelho', coalesce(i.aparelho, 'Aparelho'), 'tipos', to_jsonb(i.tipos),
        'quem', case when i.usuario_id is null then 'Dono' else coalesce(us.nome, '') end,
        'meu', i.usuario_id is not distinct from v_usu,
        'criado_em', i.criado_em, 'ultimo_ok', i.ultimo_ok, 'ultimo_erro', i.ultimo_erro)
        order by (i.usuario_id is not distinct from v_usu) desc, i.atualizado_em desc)
      from ag_push_inscricoes i left join ag_usuarios us on us.id = i.usuario_id
     where i.barbearia_id = b and i.ativo and (v_dono or i.usuario_id = v_usu)), '[]'::jsonb),
    'resumo', case when ag_pode(u, 'config') then jsonb_build_object(
        'ligado', coalesce(p.resumo_ligado, true), 'hora', to_char(coalesce(p.resumo_hora, '20:00'::time), 'HH24:MI')) end);
end; $$;

create or replace function ag_x_push_inscrever(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare u jsonb := ag_push_eu(); v_usu uuid; v_ep text := btrim(coalesce(d->>'endpoint', ''));
        v_p text := ag_push_b64u(d->>'p256dh'); v_a text := ag_push_b64u(d->>'auth');
        v_disp text := left(nullif(btrim(coalesce(d->>'_disp', '')), ''), 64);
        v_nome text := left(nullif(btrim(coalesce(d->>'aparelho', '')), ''), 60);
        v_ant ag_push_inscricoes; v_id bigint; v_tipos text[];
begin
  if u is null then return jsonb_build_object('ok', false, 'motivo', 'senha'); end if;
  v_usu := nullif(u->>'usuario_id', '')::uuid;
  if not ag_push_endpoint_ok(v_ep) then return jsonb_build_object('ok', false, 'motivo', 'push_endpoint'); end if;
  if v_p !~ '^[A-Za-z0-9_-]{87}$' or v_a !~ '^[A-Za-z0-9_-]{22}$' then
    return jsonb_build_object('ok', false, 'motivo', 'push_chaves'); end if;
  v_tipos := ag_push_tipos_de(u);
  select * into v_ant from ag_push_inscricoes where endpoint = v_ep for update;
  if v_ant.id is not null then
    update ag_push_inscricoes set barbearia_id = b, usuario_id = v_usu, disp = v_disp, aparelho = coalesce(v_nome, aparelho),
           p256dh = v_p, auth = v_a, ativo = true, falhas = 0, ultimo_erro = null, atualizado_em = now(),
           tipos = case when v_ant.barbearia_id = b and v_ant.usuario_id is not distinct from v_usu and v_ant.ativo
                        then array(select t from unnest(v_ant.tipos) t where t = any(v_tipos))
                        else v_tipos end
     where id = v_ant.id returning id into v_id;
  else
    insert into ag_push_inscricoes(barbearia_id, usuario_id, disp, aparelho, endpoint, p256dh, auth, tipos)
    values (b, v_usu, v_disp, v_nome, v_ep, v_p, v_a, v_tipos) returning id into v_id;
  end if;
  -- cada pessoa: até 10 aparelhos (os mais antigos saem)
  update ag_push_inscricoes set ativo = false, atualizado_em = now()
   where id in (select id from ag_push_inscricoes
                 where barbearia_id = b and usuario_id is not distinct from v_usu and ativo
                 order by atualizado_em desc, id desc offset 10);
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

create or replace function ag_x_push_preferencias(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare u jsonb := ag_push_eu(); v_usu uuid;
        v_id bigint := case when d->>'id' ~ '^\d{1,18}$' then (d->>'id')::bigint end;
begin
  if u is null then return jsonb_build_object('ok', false, 'motivo', 'senha'); end if;
  v_usu := nullif(u->>'usuario_id', '')::uuid;
  if jsonb_typeof(d->'tipos') is distinct from 'array' then return jsonb_build_object('ok', false, 'motivo', 'dados'); end if;
  update ag_push_inscricoes
     set tipos = array(select t from unnest(ag_push_tipos_de(u)) with ordinality x(t, o)
                        where t in (select jsonb_array_elements_text(d->'tipos')) order by o),
         atualizado_em = now()
   where id = v_id and barbearia_id = b and usuario_id is not distinct from v_usu and ativo;
  if not found then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  return jsonb_build_object('ok', true);
end; $$;

create or replace function ag_x_push_remover(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare u jsonb := ag_push_eu(); v_usu uuid; v_n int;
        v_id bigint := case when d->>'id' ~ '^\d{1,18}$' then (d->>'id')::bigint end;
begin
  if u is null then return jsonb_build_object('ok', false, 'motivo', 'senha'); end if;
  v_usu := nullif(u->>'usuario_id', '')::uuid;
  delete from ag_push_inscricoes
   where barbearia_id = b and (u->>'papel' = 'dono' or usuario_id is not distinct from v_usu)
     and (id = v_id or (v_id is null and coalesce(d->>'endpoint', '') <> '' and endpoint = d->>'endpoint'));
  get diagnostics v_n = row_count;
  if v_n = 0 then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  return jsonb_build_object('ok', true);
end; $$;

create or replace function ag_x_push_teste(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare u jsonb := ag_push_eu(); v_usu uuid; i ag_push_inscricoes; v_nome text;
        v_id bigint := case when d->>'id' ~ '^\d{1,18}$' then (d->>'id')::bigint end;
begin
  if u is null then return jsonb_build_object('ok', false, 'motivo', 'senha'); end if;
  v_usu := nullif(u->>'usuario_id', '')::uuid;
  select * into i from ag_push_inscricoes
   where id = v_id and barbearia_id = b and usuario_id is not distinct from v_usu and ativo;
  if i.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  if (select count(*) from ag_push_fila where inscricao_id = i.id and tag = 'teste'
        and criado_em > now() - interval '10 minutes') >= 5 then
    return jsonb_build_object('ok', false, 'motivo', 'limite'); end if;
  select coalesce(nullif(btrim(barbearia_nome), ''), 'barbearia') into v_nome from ag_config where barbearia_id = b;
  insert into ag_push_fila(barbearia_id, inscricao_id, titulo, texto, url, tag)
  values (b, i.id, 'Notificações ligadas', 'Pronto! Os avisos da ' || v_nome || ' vão chegar neste aparelho.', '/', 'teste');
  perform ag_push_acordar();
  return jsonb_build_object('ok', true);
end; $$;

create or replace function ag_x_push_config_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
begin
  insert into ag_push_config(barbearia_id) values (b) on conflict (barbearia_id) do nothing;
  update ag_push_config set
    resumo_ligado = coalesce((d->>'resumo_ligado')::boolean, resumo_ligado),
    resumo_hora = case when d->>'resumo_hora' ~ '^([01]\d|2[0-3]):[0-5]\d$' then (d->>'resumo_hora')::time else resumo_hora end,
    atualizado_em = now()
   where barbearia_id = b;
  return jsonb_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- ações do painel: as da 020 + notificações no celular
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
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

create or replace function ag_adm_permite_extra(b uuid, u jsonb, p_acao text, d jsonb) returns boolean
language plpgsql stable set search_path = public as $$
begin
  if p_acao = 'pag_status' then return true; end if;
  if p_acao in ('pag_config', 'pag_config_salvar', 'cli_config_salvar', 'push_config_salvar') then return ag_pode(u, 'config'); end if;
  if p_acao in ('pagamentos', 'pag_cancelar') then
    return ag_pode(u, 'caixa') or ag_pode(u, 'relatorios') or ag_pode(u, 'clube'); end if;
  -- cada um mexe só nos próprios aparelhos (as funções conferem quem é)
  if p_acao in ('push_info', 'push_inscrever', 'push_preferencias', 'push_remover', 'push_teste') then return true; end if;
  return false;
end; $$;

-- ---------------------------------------------------------------- ag_adm (o mesmo da 018, agora deixa quem é em ag.eu)
create or replace function ag_adm(p_barbearia uuid, p_pin text, p_acao text, p_dados jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb := coalesce(p_dados, '{}'::jsonb); u jsonb;
begin
  u := ag_eu(p_barbearia, p_pin);
  if u is null then return jsonb_build_object('ok', false, 'motivo', 'senha'); end if;
  -- os avisos sabem que veio do painel e de qual aparelho (pra não avisar quem fez)
  perform set_config('ag.origem', 'painel', true);
  perform set_config('ag.disp', coalesce(left(d->>'_disp', 64), ''), true);
  -- quem está usando (as ações que dependem da pessoa, como os aparelhos do celular, leem daqui)
  perform set_config('ag.eu', u::text, true);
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
revoke all on function
  ag_push_eu(), ag_push_categoria(text), ag_push_tipos_de(jsonb), ag_push_ve(ag_usuarios, ag_notificacoes),
  ag_push_b64u(text), ag_push_endpoint_ok(text), ag_push_acordar(), ag_push_tg_notif(), ag_push_resumo(uuid, date),
  ag_push_tick(), ag_push_vapid(text), ag_push_vapid_salvar(text, text, jsonb), ag_push_lote(text, int),
  ag_push_resultado(text, jsonb), ag_x_push_info(uuid, jsonb), ag_x_push_inscrever(uuid, jsonb),
  ag_x_push_preferencias(uuid, jsonb), ag_x_push_remover(uuid, jsonb), ag_x_push_teste(uuid, jsonb),
  ag_x_push_config_salvar(uuid, jsonb), ag_adm_exec_extra(uuid, text, jsonb), ag_adm_permite_extra(uuid, jsonb, text, jsonb)
  from public, anon, authenticated;
-- só a função ag-push (chave de serviço)
grant execute on function ag_push_vapid(text), ag_push_vapid_salvar(text, text, jsonb), ag_push_lote(text, int),
  ag_push_resultado(text, jsonb) to service_role;
revoke all on function ag_adm(uuid, text, text, jsonb) from public;
grant execute on function ag_adm(uuid, text, text, jsonb) to anon, authenticated;
