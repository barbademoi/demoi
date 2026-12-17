-- 020: área do cliente no site ("Meus horários").
-- O cliente entra com um código de 6 números que chega no WhatsApp dele (ou pelo link que vai
-- nas mensagens) e vê os próprios horários, remarca ou desmarca, dentro das regras do painel.
--
-- * O código só sai para número que já é cliente (agendou alguma vez ou é assinante). A resposta
--   do site é a mesma para qualquer número: não dá para descobrir quem é cliente.
-- * Limites para ninguém usar o site para disparar mensagens pelo número da barbearia:
--   por número, por aparelho (IP, guardado só como assinatura) e no total por hora e por dia.
-- * O código sai na hora, fora da fila do WhatsApp (que respeita intervalo entre mensagens), e
--   fica no histórico do WhatsApp escondido (••••••). Vale 10 minutos e aceita 5 tentativas.
-- * O link das mensagens ({link_horarios}) é assinado: vale para aquele horário e aquele
--   número, até 30 dias depois do horário. Se o número do horário mudar, o link deixa de valer.
-- * Entrou: o aparelho fica conectado por 60 dias (renova a cada uso). Até 10 aparelhos por número.
-- * Remarcar e desmarcar seguem as regras de Configurações: liga/desliga, "até X min antes",
--   quantas vezes pode remarcar o mesmo horário. Horário já pago online não se desmarca pelo site.
-- Só mexe em tabelas e funções ag_* do sistema novo. Pode rodar de novo.

-- ---------------------------------------------------------------- configurações
alter table ag_config
  add column if not exists cliente_area         boolean not null default true,   -- "Meus horários" no site
  add column if not exists cliente_cancelar     boolean not null default true,   -- pode desmarcar pelo site
  add column if not exists cliente_remarcar     boolean not null default true,   -- pode remarcar pelo site
  add column if not exists cliente_remarcar_max int     not null default 2;      -- vezes por horário

-- quantas vezes o próprio cliente remarcou esse horário pelo site
alter table ag_agendamentos add column if not exists remarcacoes_site int not null default 0;

-- ---------------------------------------------------------------- tabelas (nada aberto para o site)
create table if not exists ag_cli_segredo(
  barbearia_id uuid primary key,
  segredo      bytea not null,                       -- assina os links e os códigos
  criado_em    timestamptz not null default now()
);
create table if not exists ag_cli_codigos(
  id           bigint generated always as identity primary key,
  barbearia_id uuid not null,
  chave        text not null,                        -- DDD + 8 últimos dígitos
  hash         text not null,                        -- o código nunca fica guardado
  criado_em    timestamptz not null default now(),
  expira_em    timestamptz not null,
  tentativas   int not null default 0,
  usado_em     timestamptz,
  enviado      boolean not null default false,       -- false = número que não é cliente (nada sai)
  saida_id     bigint,                               -- mensagem no histórico do WhatsApp
  ip_hash      text                                  -- de onde pediram (só a assinatura do IP)
);
alter table ag_cli_codigos add column if not exists ip_hash text;
create index if not exists ag_cli_cod_chave on ag_cli_codigos(barbearia_id, chave, criado_em desc);
create index if not exists ag_cli_cod_b     on ag_cli_codigos(barbearia_id, criado_em desc) where enviado;
create index if not exists ag_cli_cod_ip    on ag_cli_codigos(ip_hash, criado_em desc) where ip_hash is not null;
create table if not exists ag_cli_sessoes(
  id           bigint generated always as identity primary key,
  barbearia_id uuid not null,
  chave        text not null,
  hash         text not null,                        -- sha256 do token do aparelho
  origem       text not null,                        -- codigo | link
  criado_em    timestamptz not null default now(),
  usado_em     timestamptz not null default now(),
  expira_em    timestamptz not null,
  revogado_em  timestamptz
);
create unique index if not exists ag_cli_ses_hash  on ag_cli_sessoes(hash);
create index if not exists ag_cli_ses_chave on ag_cli_sessoes(barbearia_id, chave) where revogado_em is null;

alter table ag_cli_segredo enable row level security;
alter table ag_cli_codigos enable row level security;
alter table ag_cli_sessoes enable row level security;
revoke all on table ag_cli_segredo, ag_cli_codigos, ag_cli_sessoes from public, anon, authenticated;

insert into ag_cli_segredo(barbearia_id, segredo)
select barbearia_id, extensions.gen_random_bytes(32) from ag_config
on conflict (barbearia_id) do nothing;

-- ---------------------------------------------------------------- ajudantes
create or replace function ag_cli_hash(p text) returns text
language sql immutable set search_path = public as $$
  select encode(extensions.digest(coalesce(p, ''), 'sha256'), 'hex') $$;

-- base64 que cabe num link (sem + / =)
create or replace function ag_cli_b64(p bytea) returns text
language sql immutable set search_path = public as $$
  select rtrim(translate(replace(encode(p, 'base64'), E'\n', ''), '+/', '-_'), '=') $$;

create or replace function ag_cli_b64d(p text) returns bytea
language plpgsql immutable set search_path = public as $$
declare t text := translate(coalesce(p, ''), '-_', '+/');
begin
  if t !~ '^[A-Za-z0-9+/]{4,200}$' then return null; end if;
  return decode(t || repeat('=', (4 - length(t) % 4) % 4), 'base64');
exception when others then return null;
end; $$;

-- IP de quem chamou o site (o Supabase repassa os cabeçalhos do pedido); nulo fora do site
create or replace function ag_cli_ip() returns text
language plpgsql stable set search_path = public as $$
declare h json;
begin
  h := nullif(current_setting('request.headers', true), '')::json;
  return nullif(btrim(coalesce(h->>'cf-connecting-ip', h->>'x-real-ip', '')), '');
exception when others then return null;
end; $$;

-- segredo da barbearia (cria se não tiver)
create or replace function ag_cli_seg(p_b uuid) returns bytea
language plpgsql security definer set search_path = public as $$
declare s bytea;
begin
  select segredo into s from ag_cli_segredo where barbearia_id = p_b;
  if s is null then
    insert into ag_cli_segredo(barbearia_id, segredo) values (p_b, extensions.gen_random_bytes(32))
    on conflict (barbearia_id) do nothing;
    select segredo into s from ag_cli_segredo where barbearia_id = p_b;
  end if;
  return s;
end; $$;

-- assinatura do link: horário + validade + número de agora
create or replace function ag_cli_link_mac(p_seg bytea, p_id uuid, p_exp int, p_chave text) returns bytea
language sql immutable set search_path = public as $$
  select substring(extensions.hmac(decode(replace(p_id::text, '-', ''), 'hex')
                                   || decode(lpad(to_hex(p_exp), 4, '0'), 'hex')
                                   || convert_to(coalesce(p_chave, ''), 'UTF8'),
                                   p_seg, 'sha256') from 1 for 14) $$;

-- token do link de um horário (vale até 30 dias depois dele); nulo se não houver segredo
create or replace function ag_cli_link_token(a ag_agendamentos) returns text
language sql stable security definer set search_path = public as $$
  select ag_cli_b64(decode(replace(a.id::text, '-', ''), 'hex') || decode(lpad(to_hex(x.e), 4, '0'), 'hex')
                    || ag_cli_link_mac(s.segredo, a.id, x.e, a.cliente_chave))
    from ag_cli_segredo s, (select ((a.data + 30) - date '2020-01-01')::int as e) x
   where s.barbearia_id = a.barbearia_id and a.id is not null and a.data is not null $$;

-- confere um token de link: devolve o horário, ou nulo (inválido, vencido ou o número mudou)
create or replace function ag_cli_link_ler(p_b uuid, p_tok text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v bytea := ag_cli_b64d(p_tok); v_id uuid; v_e int; a ag_agendamentos; s bytea;
begin
  if v is null or length(v) <> 32 then return null; end if;
  v_id := encode(substring(v from 1 for 16), 'hex')::uuid;
  v_e := ('x' || encode(substring(v from 17 for 2), 'hex'))::bit(16)::int;
  if date '2020-01-01' + v_e < ag_hoje() then return null; end if;
  select * into a from ag_agendamentos where id = v_id and barbearia_id = p_b;
  if a.id is null then return null; end if;
  select segredo into s from ag_cli_segredo where barbearia_id = p_b;
  if s is null or ag_cli_link_mac(s, a.id, v_e, a.cliente_chave) <> substring(v from 19 for 14) then return null; end if;
  return a.id;
end; $$;

-- {link_horarios} das mensagens: abre "Meus horários" já conectado. Com a área desligada
-- (ou sem segredo), vira o link do site, para o texto continuar fazendo sentido.
create or replace function ag_wa_link_horarios(a ag_agendamentos, c ag_wa_config) returns text
language sql stable security definer set search_path = public as $$
  select case
    when coalesce(btrim(c.site_url), '') = '' then ''
    when not coalesce((select g.cliente_area from ag_config g where g.barbearia_id = a.barbearia_id), false)
      or ag_cli_link_token(a) is null then btrim(c.site_url)
    when position('?' in c.site_url) > 0 then btrim(c.site_url) || '&h=' || ag_cli_link_token(a)
    else regexp_replace(btrim(c.site_url), '/+$', '') || '/?h=' || ag_cli_link_token(a)
  end $$;

-- aparelho conectado: cria (até 10 por número; os mais antigos saem)
create or replace function ag_cli_sessao_nova(p_b uuid, p_chave text, p_origem text) returns text
language plpgsql security definer set search_path = public as $$
declare v_tok text := 'C1.' || encode(extensions.gen_random_bytes(24), 'hex');
begin
  insert into ag_cli_sessoes(barbearia_id, chave, hash, origem, expira_em)
  values (p_b, p_chave, ag_cli_hash(v_tok), p_origem, now() + interval '60 days');
  update ag_cli_sessoes set revogado_em = now()
   where id in (select id from ag_cli_sessoes
                 where barbearia_id = p_b and chave = p_chave and revogado_em is null
                 order by usado_em desc, id desc offset 10);
  return v_tok;
end; $$;

-- aparelho conectado: confere (e renova: 60 dias a cada uso, no máximo 180 desde que entrou)
create or replace function ag_cli_sessao(p_b uuid, p_tok text) returns ag_cli_sessoes
language plpgsql security definer set search_path = public as $$
declare s ag_cli_sessoes;
begin
  if p_tok is null or p_tok !~ '^C1\.[0-9a-f]{48}$' then return null; end if;
  select * into s from ag_cli_sessoes
   where hash = ag_cli_hash(p_tok) and barbearia_id = p_b and revogado_em is null and expira_em > now();
  if s.id is null then return null; end if;
  if s.usado_em < now() - interval '10 minutes' then
    update ag_cli_sessoes set usado_em = now(), expira_em = least(criado_em + interval '180 days', now() + interval '60 days')
     where id = s.id;
  end if;
  return s;
end; $$;

-- código de 6 números: guarda só a assinatura
create or replace function ag_cli_cod_hash(p_b uuid, p_chave text, p_cod text) returns text
language sql stable security definer set search_path = public as $$
  select encode(extensions.hmac(convert_to(p_chave || '|' || p_cod, 'UTF8'), s.segredo, 'sha256'), 'hex')
    from ag_cli_segredo s where s.barbearia_id = p_b $$;

-- o WhatsApp consegue mandar o código para esse número agora?
create or replace function ag_cli_wa_ok(p_b uuid, p_chave text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select w.instancia is not null and w.token is not null
                          and coalesce(w.status_conexao, '') not in ('desconectado', 'erro')
                          and ((w.ligado and not w.modo_teste)
                               or p_chave = any(array(select ag_chave(x) from unnest(w.teste_telefones) x)))
                     from ag_wa_config w where w.barbearia_id = p_b), false) $$;

-- melhor telefone para o código: o que já recebeu mensagem, senão o do último horário, do cadastro...
create or replace function ag_cli_fone(p_b uuid, p_chave text, p_digitado text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select s.telefone from ag_wa_saida s where s.barbearia_id = p_b and s.chave = p_chave
        and s.status in ('enviado', 'entregue', 'lido') order by s.id desc limit 1),
    (select ag_wa_fone(a.cliente_telefone) from ag_agendamentos a where a.barbearia_id = p_b and a.cliente_chave = p_chave
        and ag_wa_fone(a.cliente_telefone) is not null order by a.criado_em desc limit 1),
    (select ag_wa_fone(k.telefone) from ag_clientes k where k.barbearia_id = p_b and k.chave = p_chave),
    (select ag_wa_fone(x.telefone) from ag_assinantes x where x.barbearia_id = p_b and x.telefone_chave = p_chave
        and not x.excluido and ag_wa_fone(x.telefone) is not null order by (x.status = 'ativo') desc limit 1),
    ag_wa_fone(p_digitado)) $$;

-- manda na hora, fora da fila (para o que o próprio cliente pediu, como o código).
-- O histórico guarda p_registro (o código escondido); se a mensagem precisar ser reenviada pela
-- fila, ela já nasce vencida e não sai de novo (o cliente pede outro código).
create or replace function ag_wa_enviar_ja(p_b uuid, p_tipo text, p_tel text, p_nome text, p_texto text, p_registro text)
returns bigint language plpgsql security definer set search_path = public as $$
declare c ag_wa_config; v_tel text := ag_wa_fone(p_tel); v_req bigint; v_id bigint;
begin
  select * into c from ag_wa_config where barbearia_id = p_b;
  if c.barbearia_id is null or c.instancia is null or c.token is null or v_tel is null
     or coalesce(c.status_conexao, '') in ('desconectado', 'erro') then return null; end if;
  v_req := net.http_post(url := ag_wa_url(c, 'send-text'),
                         body := jsonb_build_object('phone', v_tel, 'message', p_texto, 'delayTyping', 1),
                         headers := ag_wa_headers(c), timeout_milliseconds := 20000);
  insert into ag_wa_saida(barbearia_id, tipo, telefone, chave, nome, texto, enviar_em, validade, status,
                          ignora_sair, tentativas, req_id, enviado_em)
  values (p_b, p_tipo, v_tel, ag_chave(v_tel), left(p_nome, 120), coalesce(p_registro, p_texto), now(), now(),
          'enviando', true, 1, v_req, now())
  returning id into v_id;
  return v_id;
end; $$;

-- pode remarcar/desmarcar? nulo = pode; senão o motivo
create or replace function ag_cli_pode(a ag_agendamentos, c ag_config, p_acao text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when a.status <> 'confirmado' then 'status'
    when (a.data + a.inicio) <= ag_agora() then 'passou'
    when p_acao = 'cancelar' and not c.cliente_cancelar then 'desligado'
    when p_acao = 'remarcar' and not c.cliente_remarcar then 'desligado'
    when p_acao = 'cancelar' and (a.data + a.inicio) < ag_agora() + make_interval(mins => greatest(c.cancelar_antecedencia_min, 0)) then 'prazo'
    when p_acao = 'remarcar' and (a.data + a.inicio) < ag_agora() + make_interval(mins => greatest(c.remarcar_antecedencia_min, 0)) then 'prazo'
    when p_acao = 'cancelar' and exists(select 1 from ag_pagamentos p where p.agendamento_id = a.id) then 'pago'
    when p_acao = 'remarcar' and coalesce(a.remarcacoes_site, 0) >= greatest(c.cliente_remarcar_max, 1) then 'limite'
  end $$;

-- duração do horário com outro profissional (os serviços dele)
create or replace function ag_cli_dur(p_ag uuid, p_barb uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(nullif((select sum(case when i.servico_id is not null then ag_dur(p_barb, i.servico_id) else i.duracao_min end)
                            from ag_agendamento_servicos i where i.agendamento_id = p_ag), 0)::int,
                  (select a.duracao_min from ag_agendamentos a where a.id = p_ag)) $$;

-- profissionais do site que fazem todos os serviços do horário
create or replace function ag_cli_barbs(a ag_agendamentos) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(b.id order by b.ordem, b.nome), '[]'::jsonb)
    from ag_barbeiros b
   where b.barbearia_id = a.barbearia_id and b.ativo and b.site
     and not exists(select 1 from ag_agendamento_servicos i
                     where i.agendamento_id = a.id and i.servico_id is not null and not ag_faz(b.id, i.servico_id)) $$;

-- horários livres (como ag_horarios_livres), sem contar o próprio horário que vai mudar
create or replace function ag_cli_livres(p_b uuid, p_barb uuid, p_data date, p_dur int, p_ignorar uuid)
returns setof text language plpgsql stable security definer set search_path = public as $$
declare c ag_config; v_agora timestamp := ag_agora(); v_lim timestamp; r record;
        m int; v_fimb int; v_dur int := greatest(coalesce(p_dur, 0), 5); v_passo int;
begin
  select * into c from ag_config where barbearia_id = p_b;
  if c.barbearia_id is null or p_data is null then return; end if;
  if p_data < v_agora::date or p_data > v_agora::date + c.dias_a_frente then return; end if;
  if not exists(select 1 from ag_barbeiros where id = p_barb and barbearia_id = p_b and ativo and site) then return; end if;
  v_passo := greatest(coalesce(c.passo_min, 15), 5);
  v_lim := v_agora + make_interval(mins => coalesce(c.antecedencia_min, 0));
  for r in select inicio, fim from ag_horarios
            where barbeiro_id = p_barb and dow = extract(dow from p_data)::int order by inicio loop
    m := ag_t2m(r.inicio);
    v_fimb := least(ag_t2m(r.fim), ag_t2m(c.fechamento));
    while m + v_dur <= v_fimb loop
      if (p_data + ag_m2t(m)) >= v_lim
         and ag_conflito(p_b, p_barb, p_data, ag_m2t(m), ag_m2t(m + v_dur), p_ignorar) is null then
        return next to_char(ag_m2t(m), 'HH24:MI');
      end if;
      m := m + v_passo;
    end loop;
  end loop;
end; $$;

-- ---------------------------------------------------------------- site: o que está ligado
create or replace function ag_cli_info(p_barbearia uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'area',     g.cliente_area,
    -- o código chega para os clientes (WhatsApp ligado, fora do modo de teste e conectado)
    'entrar',   g.cliente_area and coalesce((select w.instancia is not null and w.token is not null
                                                    and coalesce(w.status_conexao, '') not in ('desconectado', 'erro')
                                                    and w.ligado and not w.modo_teste
                                               from ag_wa_config w where w.barbearia_id = g.barbearia_id), false),
    'cancelar', g.cliente_cancelar,
    'remarcar', g.cliente_remarcar)
  from ag_config g where g.barbearia_id = p_barbearia $$;

-- ---------------------------------------------------------------- site: pedir o código
create or replace function ag_cli_pedir_codigo(p_barbearia uuid, p_telefone text) returns json
language plpgsql security definer set search_path = public as $$
declare c ag_config; v_ch text := ag_chave(p_telefone); v_cod text; v_id bigint; v_saida bigint;
        v_conhecido boolean; v_nome text; v_txt text; v_ip text := ag_cli_hash(ag_cli_ip());
begin
  if ag_cli_ip() is null then v_ip := null; end if;
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or not c.cliente_area then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  if length(v_ch) <> 10 then return json_build_object('ok', false, 'motivo', 'telefone_invalido'); end if;
  perform pg_advisory_xact_lock(hashtext('ag_cli_cod' || p_barbearia::text || v_ch));
  -- limpa o que já venceu há tempo
  delete from ag_cli_codigos where barbearia_id = p_barbearia and criado_em < now() - interval '3 days';
  delete from ag_cli_sessoes where barbearia_id = p_barbearia
     and (expira_em < now() - interval '30 days' or revogado_em < now() - interval '30 days');
  -- protege o número do WhatsApp contra quem tenta disparar códigos:
  -- por número: 3 a cada 15 minutos e 8 por dia; por aparelho (IP): 10 por hora;
  -- no total (os que saem de verdade): 60 por hora e 300 por dia
  if (select count(*) from ag_cli_codigos where barbearia_id = p_barbearia and chave = v_ch
        and criado_em > now() - interval '15 minutes') >= 3
     or (select count(*) from ag_cli_codigos where barbearia_id = p_barbearia and chave = v_ch
           and criado_em > now() - interval '1 day') >= 8
     or (v_ip is not null and (select count(*) from ag_cli_codigos where ip_hash = v_ip
           and criado_em > now() - interval '1 hour') >= 10)
     or (select count(*) from ag_cli_codigos where barbearia_id = p_barbearia and enviado
           and criado_em > now() - interval '1 hour') >= 60
     or (select count(*) from ag_cli_codigos where barbearia_id = p_barbearia and enviado
           and criado_em > now() - interval '1 day') >= 300 then
    return json_build_object('ok', false, 'motivo', 'limite');
  end if;
  if not ag_cli_wa_ok(p_barbearia, v_ch) then return json_build_object('ok', false, 'motivo', 'whatsapp_off'); end if;
  v_conhecido := exists(select 1 from ag_clientes where barbearia_id = p_barbearia and chave = v_ch)
              or exists(select 1 from ag_assinantes where barbearia_id = p_barbearia and telefone_chave = v_ch and not excluido);
  perform ag_cli_seg(p_barbearia);
  v_cod := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
  insert into ag_cli_codigos(barbearia_id, chave, hash, expira_em, enviado, ip_hash)
  values (p_barbearia, v_ch, ag_cli_cod_hash(p_barbearia, v_ch, v_cod), now() + interval '10 minutes', v_conhecido, v_ip)
  returning id into v_id;
  if v_conhecido then
    v_nome := coalesce(nullif(btrim(c.barbearia_nome), ''), 'barbearia');
    v_txt := 'Seu código da ' || v_nome || ': ' || '%s' || E'\n\n'
          || 'Use para entrar em "Meus horários" no site. Vale por 10 minutos. Não passe este código para ninguém.';
    v_saida := ag_wa_enviar_ja(p_barbearia, 'codigo', ag_cli_fone(p_barbearia, v_ch, p_telefone),
                               (select k.nome from ag_clientes k where k.barbearia_id = p_barbearia and k.chave = v_ch),
                               replace(v_txt, '%s', v_cod), replace(v_txt, '%s', '••••••'));
    update ag_cli_codigos set saida_id = v_saida, enviado = (v_saida is not null) where id = v_id;
  end if;
  -- a resposta é a mesma para quem é e para quem não é cliente
  return json_build_object('ok', true, 'telefone', ag_wa_mascara(p_telefone), 'minutos', 10);
end; $$;

-- ---------------------------------------------------------------- site: entrar com o código
create or replace function ag_cli_entrar(p_barbearia uuid, p_telefone text, p_codigo text) returns json
language plpgsql security definer set search_path = public as $$
declare c ag_config; v_ch text := ag_chave(p_telefone); v_cod text := regexp_replace(coalesce(p_codigo, ''), '\D', '', 'g');
        v_id bigint; v_validos int;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or not c.cliente_area then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  if length(v_ch) <> 10 then return json_build_object('ok', false, 'motivo', 'telefone_invalido'); end if;
  if length(v_cod) <> 6 then return json_build_object('ok', false, 'motivo', 'codigo'); end if;
  perform pg_advisory_xact_lock(hashtext('ag_cli_cod' || p_barbearia::text || v_ch));
  -- 10 erros na última hora: espera
  if (select coalesce(sum(tentativas), 0) from ag_cli_codigos where barbearia_id = p_barbearia and chave = v_ch
        and criado_em > now() - interval '1 hour') >= 10 then
    return json_build_object('ok', false, 'motivo', 'limite');
  end if;
  select count(*) into v_validos from ag_cli_codigos
   where barbearia_id = p_barbearia and chave = v_ch and usado_em is null and expira_em > now() and tentativas < 5;
  if v_validos = 0 then return json_build_object('ok', false, 'motivo', 'expirado'); end if;
  select id into v_id from ag_cli_codigos
   where barbearia_id = p_barbearia and chave = v_ch and usado_em is null and expira_em > now() and tentativas < 5
     and hash = ag_cli_cod_hash(p_barbearia, v_ch, v_cod)
   order by id desc limit 1;
  if v_id is null then
    update ag_cli_codigos set tentativas = tentativas + 1
     where barbearia_id = p_barbearia and chave = v_ch and usado_em is null and expira_em > now() and tentativas < 5;
    return json_build_object('ok', false, 'motivo', 'codigo');
  end if;
  update ag_cli_codigos set usado_em = now() where barbearia_id = p_barbearia and chave = v_ch and usado_em is null;
  return json_build_object('ok', true, 'token', ag_cli_sessao_nova(p_barbearia, v_ch, 'codigo'));
end; $$;

-- ---------------------------------------------------------------- site: entrar pelo link da mensagem
create or replace function ag_cli_link(p_barbearia uuid, p_link text) returns json
language plpgsql security definer set search_path = public as $$
declare c ag_config; v_ag uuid; v_ch text;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or not c.cliente_area then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  v_ag := ag_cli_link_ler(p_barbearia, p_link);
  if v_ag is null then return json_build_object('ok', false, 'motivo', 'link'); end if;
  select cliente_chave into v_ch from ag_agendamentos where id = v_ag;
  return json_build_object('ok', true, 'token', ag_cli_sessao_nova(p_barbearia, v_ch, 'link'), 'destaque', v_ag);
end; $$;

-- ---------------------------------------------------------------- site: sair deste aparelho
create or replace function ag_cli_sair(p_barbearia uuid, p_token text) returns json
language plpgsql security definer set search_path = public as $$
begin
  if p_token ~ '^C1\.[0-9a-f]{48}$' then
    update ag_cli_sessoes set revogado_em = now()
     where hash = ag_cli_hash(p_token) and barbearia_id = p_barbearia and revogado_em is null;
  end if;
  return json_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- site: meus horários
create or replace function ag_cli_dados(p_barbearia uuid, p_token text) returns json
language plpgsql security definer set search_path = public as $$
declare c ag_config; s ag_cli_sessoes; v_agora timestamp := ag_agora(); v_tel text; v_nome text;
        v_rec json; v_prox jsonb; v_hist jsonb;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or not c.cliente_area then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  s := ag_cli_sessao(p_barbearia, p_token);
  if s.id is null then return json_build_object('ok', false, 'motivo', 'sessao'); end if;

  select k.telefone, nullif(btrim(k.nome), '') into v_tel, v_nome
    from ag_clientes k where k.barbearia_id = p_barbearia and k.chave = s.chave;
  if v_nome is null or v_tel is null then
    select coalesce(v_tel, a.cliente_telefone), coalesce(v_nome, nullif(btrim(a.cliente_nome), ''))
      into v_tel, v_nome
      from ag_agendamentos a where a.barbearia_id = p_barbearia and a.cliente_chave = s.chave
     order by a.criado_em desc limit 1;
  end if;
  if v_nome is null or v_tel is null then
    select coalesce(v_tel, x.telefone), coalesce(v_nome, nullif(btrim(x.nome), '')) into v_tel, v_nome
      from ag_assinantes x where x.barbearia_id = p_barbearia and x.telefone_chave = s.chave and not x.excluido
     order by (x.status = 'ativo') desc limit 1;
  end if;
  v_tel := coalesce(regexp_replace(coalesce(v_tel, ''), '\D', '', 'g'), '');
  if length(v_tel) in (12, 13) and left(v_tel, 2) = '55' then v_tel := substr(v_tel, 3); end if;
  if length(v_tel) not in (10, 11) then v_tel := s.chave; end if;
  v_rec := ag_reconhecer(p_barbearia, v_tel);

  select coalesce(jsonb_agg(x.j order by x.data, x.inicio), '[]'::jsonb) into v_prox from (
    select a.data, a.inicio, jsonb_build_object(
      'id', a.id, 'data', a.data, 'inicio', to_char(a.inicio, 'HH24:MI'), 'fim', to_char(a.fim, 'HH24:MI'),
      'duracao', a.duracao_min,
      'barbeiro_id', a.barbeiro_id, 'barbeiro', coalesce(ag_n_barb(a.barbeiro_id), ''),
      'servicos', coalesce(ag_n_servicos(a.id), ''),
      'clube', a.is_clube,
      'valor', (select coalesce(sum(i.preco), 0) from ag_agendamento_servicos i where i.agendamento_id = a.id and not i.is_clube),
      'pago', (select coalesce(sum(p.valor), 0) from ag_pagamentos p where p.agendamento_id = a.id),
      'cancelar', ag_cli_pode(a, c, 'cancelar'),
      'remarcar', ag_cli_pode(a, c, 'remarcar'),
      'pode_com', ag_cli_barbs(a)) as j
      from ag_agendamentos a
     where a.barbearia_id = p_barbearia and a.cliente_chave = s.chave and a.status = 'confirmado'
       and (a.data + a.fim) > v_agora
     order by a.data, a.inicio limit 20) x;

  select coalesce(jsonb_agg(x.j order by x.data desc, x.inicio desc), '[]'::jsonb) into v_hist from (
    select a.data, a.inicio, jsonb_build_object(
      'data', a.data, 'inicio', to_char(a.inicio, 'HH24:MI'),
      'barbeiro', coalesce(ag_n_barb(a.barbeiro_id), ''), 'servicos', coalesce(ag_n_servicos(a.id), '')) as j
      from ag_agendamentos a
     where a.barbearia_id = p_barbearia and a.cliente_chave = s.chave
       and (a.status = 'concluido' or (a.status = 'confirmado' and (a.data + a.fim) <= v_agora))
     order by a.data desc, a.inicio desc limit 6) x;

  return json_build_object('ok', true,
    'nome', coalesce(v_nome, ''),
    'telefone', v_tel,
    'regras', json_build_object(
      'cancelar', c.cliente_cancelar, 'remarcar', c.cliente_remarcar,
      'cancelar_min', c.cancelar_antecedencia_min, 'remarcar_min', c.remarcar_antecedencia_min,
      'remarcar_max', greatest(c.cliente_remarcar_max, 1)),
    'proximos', v_prox,
    'historico', v_hist,
    'clube', case when coalesce((v_rec->>'assinante')::boolean, false) then json_build_object(
        'plano', v_rec->'plano', 'atraso', v_rec->'atraso', 'cobranca', v_rec->'cobranca') end);
end; $$;

-- ---------------------------------------------------------------- site: horários para remarcar
create or replace function ag_cli_horarios(p_barbearia uuid, p_token text, p_id uuid, p_barbeiro uuid, p_data date)
returns json language plpgsql security definer set search_path = public as $$
declare c ag_config; s ag_cli_sessoes; a ag_agendamentos; v_mot text; v_dur int; v_lst text[];
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or not c.cliente_area then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  s := ag_cli_sessao(p_barbearia, p_token);
  if s.id is null then return json_build_object('ok', false, 'motivo', 'sessao'); end if;
  select * into a from ag_agendamentos where id = p_id and barbearia_id = p_barbearia and cliente_chave = s.chave;
  if a.id is null then return json_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  v_mot := ag_cli_pode(a, c, 'remarcar');
  if v_mot is not null then return json_build_object('ok', false, 'motivo', v_mot); end if;
  if not (ag_cli_barbs(a) ? coalesce(p_barbeiro::text, '')) then return json_build_object('ok', false, 'motivo', 'barbeiro'); end if;
  v_dur := ag_cli_dur(a.id, p_barbeiro);
  v_lst := array(select h from ag_cli_livres(p_barbearia, p_barbeiro, p_data, v_dur, a.id) h
                  where not (p_barbeiro = a.barbeiro_id and p_data = a.data and h = to_char(a.inicio, 'HH24:MI')));
  return json_build_object('ok', true, 'horarios', to_json(v_lst), 'duracao', v_dur);
end; $$;

-- ---------------------------------------------------------------- site: remarcar
create or replace function ag_cli_remarcar(p_barbearia uuid, p_token text, p_id uuid, p_barbeiro uuid, p_data date, p_inicio time)
returns json language plpgsql security definer set search_path = public as $$
declare c ag_config; s ag_cli_sessoes; a ag_agendamentos; v_mot text; v_dur int; v_hoje date := ag_hoje();
        v_cnt int; r jsonb; n ag_agendamentos;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or not c.cliente_area then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  s := ag_cli_sessao(p_barbearia, p_token);
  if s.id is null then return json_build_object('ok', false, 'motivo', 'sessao'); end if;
  if p_data is null or p_inicio is null then return json_build_object('ok', false, 'motivo', 'data'); end if;
  select * into a from ag_agendamentos where id = p_id and barbearia_id = p_barbearia and cliente_chave = s.chave for update;
  if a.id is null then return json_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  v_mot := ag_cli_pode(a, c, 'remarcar');
  if v_mot is not null then return json_build_object('ok', false, 'motivo', v_mot); end if;
  if (p_barbeiro, p_data, p_inicio) = (a.barbeiro_id, a.data, a.inicio) then
    return json_build_object('ok', false, 'motivo', 'igual'); end if;
  if not (ag_cli_barbs(a) ? coalesce(p_barbeiro::text, '')) then return json_build_object('ok', false, 'motivo', 'barbeiro'); end if;
  if p_data < v_hoje or p_data > v_hoje + c.dias_a_frente then return json_build_object('ok', false, 'motivo', 'data'); end if;
  if (p_data + p_inicio) < ag_agora() + make_interval(mins => coalesce(c.antecedencia_min, 0)) then
    return json_build_object('ok', false, 'motivo', 'passado'); end if;
  v_dur := ag_cli_dur(a.id, p_barbeiro);
  perform pg_advisory_xact_lock(hashtext(p_barbeiro::text || p_data::text));
  if not exists(select 1 from ag_cli_livres(p_barbearia, p_barbeiro, p_data, v_dur, a.id) h
                 where h = to_char(p_inicio, 'HH24:MI')) then
    return json_build_object('ok', false, 'motivo', coalesce(
      ag_conflito(p_barbearia, p_barbeiro, p_data, p_inicio, ag_m2t(least(ag_t2m(p_inicio) + v_dur, 1439)), a.id), 'indisponivel'));
  end if;
  -- clube: trazer o horário para dentro do período não pode passar do limite
  if a.is_clube and p_data < v_hoje + c.clube_janela_dias
     and not (a.data >= v_hoje and a.data < v_hoje + c.clube_janela_dias) then
    perform pg_advisory_xact_lock(hashtext(p_barbearia::text || a.cliente_chave));
    select count(*) into v_cnt from ag_agendamentos
     where barbearia_id = p_barbearia and cliente_chave = a.cliente_chave and is_clube and status = 'confirmado'
       and id <> a.id and data >= v_hoje and data < v_hoje + c.clube_janela_dias;
    if v_cnt >= c.clube_limite then
      return json_build_object('ok', false, 'motivo', 'limite_clube', 'limite', c.clube_limite); end if;
  end if;
  r := ag_x_remarcar(p_barbearia, jsonb_build_object('id', a.id, 'barbeiro_id', p_barbeiro, 'data', p_data,
                                                     'inicio', to_char(p_inicio, 'HH24:MI')));
  if not coalesce((r->>'ok')::boolean, false) then return r::json; end if;
  update ag_agendamentos set remarcacoes_site = coalesce(remarcacoes_site, 0) + 1 where id = a.id
  returning * into n;
  return json_build_object('ok', true, 'id', n.id, 'data', n.data, 'inicio', to_char(n.inicio, 'HH24:MI'),
                           'fim', to_char(n.fim, 'HH24:MI'), 'barbeiro', coalesce(ag_n_barb(n.barbeiro_id), ''));
end; $$;

-- ---------------------------------------------------------------- site: desmarcar
create or replace function ag_cli_cancelar(p_barbearia uuid, p_token text, p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare c ag_config; s ag_cli_sessoes; a ag_agendamentos; v_mot text; r jsonb;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or not c.cliente_area then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  s := ag_cli_sessao(p_barbearia, p_token);
  if s.id is null then return json_build_object('ok', false, 'motivo', 'sessao'); end if;
  select * into a from ag_agendamentos where id = p_id and barbearia_id = p_barbearia and cliente_chave = s.chave for update;
  if a.id is null then return json_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  v_mot := ag_cli_pode(a, c, 'cancelar');
  if v_mot is not null then return json_build_object('ok', false, 'motivo', v_mot); end if;
  r := ag_x_status(p_barbearia, jsonb_build_object('id', a.id, 'status', 'cancelado', 'por', 'cliente'));
  if not coalesce((r->>'ok')::boolean, false) then return r::json; end if;
  return json_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- textos do WhatsApp
-- {link_horarios}: abre "Meus horários" (ver, remarcar ou desmarcar) já conectado
create or replace function ag_wa_vars_ag(a ag_agendamentos, c ag_wa_config) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'primeiro_nome', ag_wa_pnome(a.cliente_nome),
    'nome',          btrim(coalesce(a.cliente_nome, '')),
    'dia_semana',    ag_wa_semana(a.data),
    'data',          to_char(a.data, 'DD/MM'),
    'hora',          to_char(a.inicio, 'HH24:MI'),
    'quando',        ag_wa_quando(a.data),
    'barbeiro',      coalesce(ag_n_barb(a.barbeiro_id), ''),
    'servicos',      coalesce(ag_n_servicos(a.id), ''),
    'barbearia',     coalesce((select g.barbearia_nome from ag_config g where g.barbearia_id = a.barbearia_id), ''),
    'link',          coalesce(c.site_url, ''),
    'link_horarios', coalesce(ag_wa_link_horarios(a, c), ''),
    'valor',         ag_wa_brl(ag_wa_valor(a.id)),
    'saudacao',      ag_wa_saudacao()) $$;

-- igual à 015; muda a confirmação (link para remarcar ou desmarcar) e a resposta ao 2
create or replace function ag_wa_padrao(p_tipo text) returns text
language sql immutable set search_path = public as $$
  select case p_tipo
    when 'confirmacao' then
      'Olá, {primeiro_nome}! Seu horário na {barbearia} está confirmado: {dia_semana}, {data}, às {hora}, com {barbeiro} ({servicos}).'
      || E'\n\n' || 'Para ver, remarcar ou desmarcar: {link_horarios}'
      || E'\n' || 'Para não receber estas mensagens, responda SAIR.'
    when 'lembrete_vespera' then
      'Oi, {primeiro_nome}! Passando para lembrar do seu horário {quando}, às {hora}, com {barbeiro} na {barbearia}.'
      || E'\n\n' || 'Responda 1 para confirmar, 2 para remarcar ou 3 para desmarcar.'
    when 'lembrete_dia' then
      'Oi, {primeiro_nome}! Seu horário é {quando}, às {hora}, com {barbeiro}. Te esperamos na {barbearia}!'
      || E'\n\n' || 'Responda 1 para confirmar, 2 para remarcar ou 3 para desmarcar.'
    when 'lembrete_extra' then
      'Oi, {primeiro_nome}! Posso confirmar seu horário {quando}, às {hora}, com {barbeiro} na {barbearia}?'
      || E'\n\n' || 'Responda 1 para confirmar, 2 para remarcar ou 3 para desmarcar.'
    when 'remarcado' then
      'Oi, {primeiro_nome}! Seu horário na {barbearia} mudou para {dia_semana}, {data}, às {hora}, com {barbeiro}. Qualquer dúvida, é só responder aqui.'
    when 'cancelado' then
      'Oi, {primeiro_nome}. Seu horário de {dia_semana}, {data}, às {hora}, com {barbeiro}, foi desmarcado. Para marcar de novo: {link}'
    when 'cancelado_serie' then
      'Oi, {primeiro_nome}. Seus horários fixos de {dia_semana}, às {hora}, com {barbeiro}, a partir de {data}, foram desmarcados. Para marcar de novo: {link}'
    when 'cobranca_antes' then
      'Oi, {primeiro_nome}! A mensalidade do seu plano {plano}, de {valor}, vence {vencimento}. {pagamento}'
    when 'cobranca_dia' then
      'Oi, {primeiro_nome}! A mensalidade do seu plano {plano}, de {valor}, vence hoje. {pagamento}'
    when 'cobranca_atraso' then
      'Oi, {primeiro_nome}! Ainda não encontramos o pagamento da mensalidade do seu plano {plano}, de {valor}, que venceu {vencimento}. {pagamento} Se já pagou, pode desconsiderar.'
    when 'resp_confirmou' then 'Obrigado, {primeiro_nome}! Te esperamos {quando}, às {hora}.'
    when 'resp_remarcar'  then 'Combinado, {primeiro_nome}! Você mesmo escolhe o novo horário por aqui: {link_horarios}'
                               || E'\n\n' || 'Se preferir, a equipe te chama aqui para combinar.'
    when 'resp_cancelou'  then 'Pronto, {primeiro_nome}: desmarcamos seu horário de {quando}, às {hora}. Quando quiser marcar de novo: {link}'
    when 'resp_cancelar'  then 'Recebemos, {primeiro_nome}! Já avisamos a equipe para desmarcar seu horário de {quando}, às {hora}.'
    when 'resp_sair'      then 'Pronto! Você não vai mais receber nossas mensagens automáticas. Se mudar de ideia, responda VOLTAR.'
    when 'resp_voltar'    then 'Pronto, {primeiro_nome}! Você volta a receber a confirmação e os lembretes dos seus horários.'
    when 'teste'          then 'Teste do WhatsApp automático da {barbearia}. Se esta mensagem chegou, está funcionando!'
  end $$;

-- igual à 015 + o código de acesso
create or replace function ag_wa_nome_tipo(p text) returns text
language sql immutable set search_path = public as $$
  select case p
    when 'confirmacao' then 'Confirmação' when 'lembrete_vespera' then 'Lembrete na véspera'
    when 'lembrete_dia' then 'Lembrete' when 'lembrete_extra' then 'Lembrete extra' when 'remarcado' then 'Horário mudou'
    when 'cancelado' then 'Horário desmarcado' when 'cancelado_serie' then 'Horários fixos desmarcados'
    when 'cobranca_antes' then 'Cobrança: antes de vencer' when 'cobranca_dia' then 'Cobrança: no dia'
    when 'cobranca_atraso' then 'Cobrança: atrasada'
    when 'resp_confirmou' then 'Resposta ao 1 (confirmou)' when 'resp_remarcar' then 'Resposta ao 2 (remarcar)'
    when 'resp_cancelou' then 'Resposta ao 3 (desmarcado sozinho)' when 'resp_cancelar' then 'Resposta ao 3 (equipe avisada)'
    when 'resp_sair' then 'Resposta ao SAIR' when 'resp_voltar' then 'Resposta ao VOLTAR'
    when 'resposta' then 'Resposta automática' when 'teste' then 'Teste'
    when 'codigo' then 'Código de acesso (Meus horários)' else p end $$;

-- ---------------------------------------------------------------- aviso no painel
-- igual à 006; quando o próprio cliente remarca pelo site, o aviso diz "Cliente remarcou"
create or replace function ag_n_tg_upd() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_serv text; v_barb text; v_de text; v_para text;
begin
  begin
    if new.status = 'cancelado' and old.status is distinct from 'cancelado' then
      if new.data < ag_hoje() then return null; end if;
      v_serv := ag_n_servicos(new.id); v_barb := ag_n_barb(new.barbeiro_id);
      perform ag_n_add(new.barbearia_id, 'cancelado',
        case when ag_n_origem() = 'site' then 'Cliente desmarcou' else 'Agendamento cancelado' end,
        'Agendamentos cancelados',
        new.cliente_nome || ' · ' || v_barb || ' · ' || ag_n_dia(new.data) || ' às ' || to_char(new.inicio, 'HH24:MI')
          || coalesce(' · ' || v_serv, '') || ag_n_fila_txt(ag_n_fila(new.barbearia_id, new.barbeiro_id, new.data, new.inicio, new.fim)),
        new.cliente_nome || ' · ' || v_barb || ' · ' || to_char(new.inicio, 'HH24:MI') || coalesce(' · ' || v_serv, ''),
        new.barbeiro_id, new.data, new.id);
    elsif new.status = 'confirmado' and old.status = 'confirmado'
          and (new.data, new.inicio, new.barbeiro_id) is distinct from (old.data, old.inicio, old.barbeiro_id) then
      if new.data < ag_hoje() and old.data < ag_hoje() then return null; end if;
      if new.data = old.data and new.barbeiro_id = old.barbeiro_id then
        v_de := ag_n_barb(new.barbeiro_id) || ' · ' || ag_n_dia(new.data) || ' · ' || to_char(old.inicio, 'HH24:MI');
        v_para := to_char(new.inicio, 'HH24:MI');
      elsif new.data = old.data then
        v_de := ag_n_dia(new.data) || ' · ' || ag_n_barb(old.barbeiro_id) || ' ' || to_char(old.inicio, 'HH24:MI');
        v_para := ag_n_barb(new.barbeiro_id) || ' ' || to_char(new.inicio, 'HH24:MI');
      else
        v_de := ag_n_barb(old.barbeiro_id) || ' ' || ag_n_dia(old.data) || ' ' || to_char(old.inicio, 'HH24:MI');
        v_para := ag_n_barb(new.barbeiro_id) || ' ' || ag_n_dia(new.data) || ' ' || to_char(new.inicio, 'HH24:MI');
      end if;
      perform ag_n_add(new.barbearia_id, 'remarcado',
        case when ag_n_origem() = 'site' then 'Cliente remarcou' else 'Agendamento remarcado' end, null,
        new.cliente_nome || ' · ' || v_de || ' → ' || v_para, null, new.barbeiro_id, new.data, new.id);
    end if;
  exception when others then null;
  end;
  return null;
end; $$;

-- ---------------------------------------------------------------- painel: Configurações › Área do cliente
create or replace function ag_x_cli_config_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
begin
  update ag_config set
    cliente_area         = coalesce((d->>'cliente_area')::boolean, cliente_area),
    cliente_cancelar     = coalesce((d->>'cliente_cancelar')::boolean, cliente_cancelar),
    cliente_remarcar     = coalesce((d->>'cliente_remarcar')::boolean, cliente_remarcar),
    cliente_remarcar_max = case when d->>'cliente_remarcar_max' ~ '^\d{1,4}$'
                                then least(greatest((d->>'cliente_remarcar_max')::int, 1), 10)
                                else cliente_remarcar_max end,
    atualizado_em = now()
  where barbearia_id = b;
  return jsonb_build_object('ok', true);
end; $$;

-- ações do painel: as da 019 + a área do cliente
create or replace function ag_adm_exec_extra(b uuid, p_acao text, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
begin
  case p_acao
    when 'pag_status'        then return ag_x_pag_status(b, d);
    when 'pag_config'        then return ag_x_pag_config(b, d);
    when 'pag_config_salvar' then return ag_x_pag_config_salvar(b, d);
    when 'pagamentos'        then return ag_x_pagamentos(b, d);
    when 'pag_cancelar'      then return ag_x_pag_cancelar(b, d);
    when 'cli_config_salvar' then return ag_x_cli_config_salvar(b, d);
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

create or replace function ag_adm_permite_extra(b uuid, u jsonb, p_acao text, d jsonb) returns boolean
language plpgsql stable set search_path = public as $$
begin
  if p_acao = 'pag_status' then return true; end if;
  if p_acao in ('pag_config', 'pag_config_salvar', 'cli_config_salvar') then return ag_pode(u, 'config'); end if;
  if p_acao in ('pagamentos', 'pag_cancelar') then
    return ag_pode(u, 'caixa') or ag_pode(u, 'relatorios') or ag_pode(u, 'clube'); end if;
  return false;
end; $$;

-- ---------------------------------------------------------------- permissões
-- por dentro: só o banco (e o painel pelo ag_adm)
revoke all on function
  ag_cli_hash(text), ag_cli_b64(bytea), ag_cli_b64d(text), ag_cli_ip(), ag_cli_seg(uuid), ag_cli_link_mac(bytea, uuid, int, text),
  ag_cli_link_token(ag_agendamentos), ag_cli_link_ler(uuid, text), ag_wa_link_horarios(ag_agendamentos, ag_wa_config),
  ag_cli_sessao_nova(uuid, text, text), ag_cli_sessao(uuid, text), ag_cli_cod_hash(uuid, text, text),
  ag_cli_wa_ok(uuid, text), ag_cli_fone(uuid, text, text),
  ag_wa_enviar_ja(uuid, text, text, text, text, text), ag_cli_pode(ag_agendamentos, ag_config, text),
  ag_cli_dur(uuid, uuid), ag_cli_barbs(ag_agendamentos), ag_cli_livres(uuid, uuid, date, int, uuid),
  ag_wa_vars_ag(ag_agendamentos, ag_wa_config), ag_wa_padrao(text), ag_wa_nome_tipo(text), ag_n_tg_upd(),
  ag_x_cli_config_salvar(uuid, jsonb), ag_adm_exec_extra(uuid, text, jsonb), ag_adm_permite_extra(uuid, jsonb, text, jsonb)
  from public, anon, authenticated;
-- o site chama estas (cada uma confere o aparelho conectado ou só responde o que pode)
revoke all on function
  ag_cli_info(uuid), ag_cli_pedir_codigo(uuid, text), ag_cli_entrar(uuid, text, text), ag_cli_link(uuid, text),
  ag_cli_sair(uuid, text), ag_cli_dados(uuid, text), ag_cli_horarios(uuid, text, uuid, uuid, date),
  ag_cli_remarcar(uuid, text, uuid, uuid, date, time), ag_cli_cancelar(uuid, text, uuid)
  from public;
grant execute on function
  ag_cli_info(uuid), ag_cli_pedir_codigo(uuid, text), ag_cli_entrar(uuid, text, text), ag_cli_link(uuid, text),
  ag_cli_sair(uuid, text), ag_cli_dados(uuid, text), ag_cli_horarios(uuid, text, uuid, uuid, date),
  ag_cli_remarcar(uuid, text, uuid, uuid, date, time), ag_cli_cancelar(uuid, text, uuid)
  to anon, authenticated;
