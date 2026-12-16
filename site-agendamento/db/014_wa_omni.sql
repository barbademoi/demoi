-- ============================================================================
-- 014: WhatsApp automático também pela Z-API Omni (app.omni.z-api.io).
--
-- A Omni é outro produto da Z-API. Ela tem uma rota "compatível com a Z-API":
-- o envio usa o mesmo caminho e o mesmo corpo; muda o endereço
-- (zapi.omni.z-api.io/channels/...) e a chave, que vai como
-- "Authorization: Bearer <Chave de API>" no lugar do Client-Token. Os avisos
-- (webhooks) chegam no mesmo formato da Z-API quando o aviso do canal usa o
-- formato Z_API. O que muda de verdade:
--   * conferir a conexão: na Omni, a rota compatível /status não funciona em
--     canal de WhatsApp Web; usa a API da própria Omni
--     (api.omni.z-api.io/v1/channels/<canal>/zapi/status);
--   * as recusas da Omni (chave errada, canal desconectado, canal que não é
--     de QR code...) aparecem no painel em português; a mensagem que não saiu
--     porque o celular estava desconectado volta para a fila e sai quando a
--     conexão voltar (se ainda valer);
--   * o próprio sistema cria o aviso (webhook) na Omni, já no formato certo
--     (botão "Configurar aviso na Omni" no painel). Trocar a chave do
--     endereço ou o canal refaz o aviso; apagar a conexão apaga o aviso;
--   * envio aceito que falhou depois (DeliveryCallback com "error") vira
--     "falhou" no histórico;
--   * aviso no formato padrão da Omni (que o sistema não lê) deixa um alerta
--     no painel.
-- A Z-API normal continua igual.
--
-- Conexões já salvas com dados no formato da Omni (a Chave de API da Omni só
-- tem letras minúsculas, números e _; o Client-Token da Z-API normal tem
-- maiúsculas) passam a usar a Omni.
--
-- Só acrescenta colunas em ag_wa_config e troca funções ag_wa_* e ag_x_wa_*.
-- Pode rodar de novo sem erro.
-- ============================================================================

-- ---------------------------------------------------------------- colunas novas
alter table ag_wa_config add column if not exists webhook_base      text;        -- endereço da função ag-wa-webhook
alter table ag_wa_config add column if not exists webhook_id        text;        -- aviso criado pelo sistema na Omni
alter table ag_wa_config add column if not exists webhook_req       bigint;      -- pedido de criação esperando resposta
alter table ag_wa_config add column if not exists webhook_pedido_em timestamptz;
alter table ag_wa_config add column if not exists webhook_status    text;        -- criando | ok | erro
alter table ag_wa_config add column if not exists webhook_detalhe   text;
alter table ag_wa_config add column if not exists webhook_em        timestamptz;

do $$ begin
  if not exists(select 1 from pg_constraint where conname = 'ag_wa_config_provedor_ck'
                   and conrelid = 'public.ag_wa_config'::regclass) then
    alter table ag_wa_config add constraint ag_wa_config_provedor_ck check (provedor in ('zapi', 'omni'));
  end if;
end $$;

revoke all on ag_wa_config from public, anon, authenticated;

-- conexões já salvas com dados no formato da Omni passam a usar a Omni
update ag_wa_config
   set provedor = 'omni', status_conexao = 'desconhecido', status_detalhe = null, status_em = null,
       status_req = null, status_pedido_em = null, atualizado_em = now()
 where provedor = 'zapi' and instancia is not null and token is not null
   and client_token ~ '^[a-z0-9_]{16,200}$';

-- ---------------------------------------------------------------- endereços e chave
create or replace function ag_wa_prov_nome(p text) returns text
language sql immutable set search_path = public as $$
  select case when p = 'omni' then 'Omni' else 'Z-API' end $$;

-- envio (rota da Z-API; na Omni, a rota compatível). Canal/instância e token só têm
-- letras, números, _ e -: conferido ao salvar.
create or replace function ag_wa_url(c ag_wa_config, p_acao text) returns text
language sql stable set search_path = public as $$
  select case when c.provedor = 'omni'
              then 'https://zapi.omni.z-api.io/channels/' || c.instancia || '/token/' || c.token || '/' || p_acao
              else 'https://api.z-api.io/instances/' || c.instancia || '/token/' || c.token || '/' || p_acao end $$;

-- API da própria Omni (conferir a conexão, criar e apagar o aviso): só o canal e a Chave de API
create or replace function ag_wa_omni_api(c ag_wa_config, p_caminho text) returns text
language sql stable set search_path = public as $$
  select 'https://api.omni.z-api.io/v1/channels/' || c.instancia || '/' || p_caminho $$;

create or replace function ag_wa_headers(c ag_wa_config) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('Content-Type', 'application/json')
         || case when coalesce(c.client_token, '') = '' then '{}'::jsonb
                 when c.provedor = 'omni' then jsonb_build_object('Authorization', 'Bearer ' || c.client_token)
                 else jsonb_build_object('Client-Token', c.client_token) end $$;

-- o que a Omni recusou, em português, e o tipo da recusa:
--   credencial (Chave de API), canal (canal errado, sem assinatura...), desconectado (celular),
--   temporario (instabilidade: tenta de novo) ou outro
create or replace function ag_wa_omni_erro(p_code int, p_corpo text) returns jsonb
language plpgsql immutable set search_path = public as $$
declare j jsonb; e text; m text; nome text; cod text; esc text; t text;
begin
  begin j := p_corpo::jsonb; exception when others then j := null; end;
  if jsonb_typeof(j) is distinct from 'object' then j := null; end if;
  e := case when jsonb_typeof(j->'error') = 'string' then j->>'error' end;
  m := case when jsonb_typeof(j->'message') = 'string' then j->>'message' end;
  nome := coalesce(j#>>'{error,errors,0,name}', '');
  cod := coalesce(j#>>'{error,errors,0,code}', '');
  esc := coalesce(case when jsonb_typeof(j->'scope') = 'string' then j->>'scope' end, '');
  t := lower(coalesce(e, '') || ' ' || coalesce(m, '') || ' ' || nome || ' ' || coalesce(j#>>'{error,errors,0,message}', ''));
  if t like '%disconnected%' then
    return jsonb_build_object('tipo', 'desconectado',
      'texto', 'O celular está desconectado da Omni. Leia o QR code de novo no painel da Omni.');
  elsif esc <> '' or e = 'credential_scope_denied' or t like '%scope does not allow%' then
    return jsonb_build_object('tipo', 'credencial',
      'texto', 'A Chave de API não tem a permissão ' || case when esc <> '' then '"' || left(esc, 40) || '"' else 'necessária' end
               || '. Na Omni, em Segurança, gere uma chave com acesso total e salve de novo aqui.');
  elsif e = 'ip_not_allowed' then
    return jsonb_build_object('tipo', 'credencial',
      'texto', 'A Omni bloqueou o acesso pela restrição de IP. Na Omni, em Segurança, tire a restrição de IP.');
  elsif t like '%authorization invalid%' or p_code = 401 then
    return jsonb_build_object('tipo', 'credencial',
      'texto', 'A Omni recusou a Chave de API. Confira se colou a Chave de API (não a Public Key) e se ela não venceu.');
  elsif cod = '413' or nome = 'IS_NOT_Z_API_WHATSAPP_CHANNEL' then
    return jsonb_build_object('tipo', 'canal',
      'texto', 'Esse canal não é de WhatsApp Web (QR code). Na Omni, use um canal do tipo WhatsApp Web.');
  elsif nome = 'NEED_SIGN_ZAPI' or t like '%signature required%' then
    return jsonb_build_object('tipo', 'canal',
      'texto', 'O canal está sem assinatura ativa na Omni. Ative a assinatura do canal no painel da Omni.');
  elsif e = 'channel_type_not_enabled' then
    return jsonb_build_object('tipo', 'canal',
      'texto', 'O WhatsApp Web não está liberado na sua conta da Omni. Fale com o suporte da Omni.');
  elsif e = 'plan_required' then
    return jsonb_build_object('tipo', 'canal', 'texto', 'A Omni pede um plano maior para isso. Fale com o suporte da Omni.');
  elsif t like '%you are blocked%' then
    return jsonb_build_object('tipo', 'canal', 'texto', 'Sua conta da Omni está bloqueada. Fale com o suporte da Omni.');
  elsif t like '%instance not found%' or p_code = 404 then
    return jsonb_build_object('tipo', 'canal', 'texto', 'A Omni não achou esse canal. Confira o ID do canal.');
  elsif t like '%does not support sending%' then
    return jsonb_build_object('tipo', 'canal', 'texto', 'Esse canal da Omni ainda não envia mensagens.');
  elsif p_code is null or p_code in (408, 429, 500, 502, 503, 504) then
    return jsonb_build_object('tipo', 'temporario', 'texto', 'A Omni está instável agora. O sistema tenta de novo sozinho.');
  end if;
  return jsonb_build_object('tipo', 'outro',
    'texto', left('A Omni respondeu: ' || coalesce(nullif(m, ''), nullif(e, ''), nullif(nome, ''), 'código ' || p_code::text), 200));
end; $$;

-- ---------------------------------------------------------------- conexão
create or replace function ag_wa_status_pedir(p_b uuid, p_forcar boolean default false) returns boolean
language plpgsql security definer set search_path = public as $$
declare c ag_wa_config; v_req bigint;
begin
  select * into c from ag_wa_config where barbearia_id = p_b;
  if c.barbearia_id is null or c.instancia is null or c.token is null then return false; end if;
  if c.provedor = 'omni' and coalesce(c.client_token, '') = '' then return false; end if;
  if not p_forcar and c.status_pedido_em is not null and c.status_pedido_em > now() - interval '5 minutes' then
    return false; end if;
  -- na Omni, a rota compatível /status não funciona em canal de WhatsApp Web: usa a API da Omni
  v_req := net.http_get(url := case when c.provedor = 'omni' then ag_wa_omni_api(c, 'zapi/status')
                                    else ag_wa_url(c, 'status') end,
                        headers := ag_wa_headers(c), timeout_milliseconds := 15000);
  update ag_wa_config set status_req = v_req, status_pedido_em = now() where barbearia_id = p_b;
  return true;
end; $$;

-- muda o estado da conexão; avisa no painel quando cai (só se estiver ligado)
create or replace function ag_wa_conexao_mudou(p_b uuid, p_status text, p_detalhe text) returns void
language plpgsql security definer set search_path = public as $$
declare c ag_wa_config;
begin
  select * into c from ag_wa_config where barbearia_id = p_b for update;
  if c.barbearia_id is null then return; end if;
  update ag_wa_config set status_conexao = p_status, status_em = now(), status_detalhe = left(p_detalhe, 300)
   where barbearia_id = p_b;
  if c.ligado and p_status in ('desconectado','erro') and c.status_conexao is distinct from p_status then
    perform ag_n_add(p_b, 'whatsapp',
      case when p_status = 'erro' then 'WhatsApp: confira a conexão' else 'WhatsApp desconectado' end, null,
      case when p_status = 'erro' then 'A ' || ag_wa_prov_nome(c.provedor) || ' recusou os dados da conexão. Abra o painel > WhatsApp.'
           else 'As mensagens automáticas estão paradas. Leia o QR code de novo na ' || ag_wa_prov_nome(c.provedor) || '.' end,
      null, null, null, null);
  end if;
end; $$;

create or replace function ag_wa_conferir_status(p_b uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c ag_wa_config; r record; j jsonb; e jsonb;
begin
  select * into c from ag_wa_config where barbearia_id = p_b;
  if c.status_req is null then return; end if;
  select * into r from net._http_response where id = c.status_req;
  if r.id is null then
    if c.status_pedido_em < now() - interval '2 minutes' then
      update ag_wa_config set status_req = null, ultimo_erro = 'A ' || ag_wa_prov_nome(c.provedor) || ' não respondeu ao conferir a conexão.', ultimo_erro_em = now()
       where barbearia_id = p_b;
    end if;
    return;
  end if;
  update ag_wa_config set status_req = null where barbearia_id = p_b;
  begin j := r.content::jsonb; exception when others then j := null; end;
  if r.status_code between 200 and 299 and j is not null and j ? 'connected' then
    if coalesce((j->>'connected')::boolean, false) then
      perform ag_wa_conexao_mudou(p_b, 'conectado', null);
    else
      perform ag_wa_conexao_mudou(p_b, 'desconectado', j->>'error');
    end if;
  elsif c.provedor = 'omni' then
    e := ag_wa_omni_erro(r.status_code, r.content);
    if e->>'tipo' in ('credencial', 'canal') then
      perform ag_wa_conexao_mudou(p_b, 'erro', e->>'texto');
    elsif e->>'tipo' = 'desconectado' then
      perform ag_wa_conexao_mudou(p_b, 'desconectado', e->>'texto');
    else
      update ag_wa_config set ultimo_erro = left('Falha ao conferir a conexão: ' || coalesce(r.error_msg, e->>'texto'), 300),
                              ultimo_erro_em = now()
       where barbearia_id = p_b;
    end if;
  elsif r.status_code in (400, 401, 403, 404) then
    perform ag_wa_conexao_mudou(p_b, 'erro', coalesce(j->>'error', j->>'message', 'código ' || r.status_code));
  else
    update ag_wa_config set ultimo_erro = left('Falha ao conferir a conexão: ' || coalesce(r.error_msg, j->>'error', 'código ' || r.status_code::text, 'sem resposta'), 300),
                            ultimo_erro_em = now()
     where barbearia_id = p_b;
  end if;
end; $$;

-- ---------------------------------------------------------------- aviso (webhook) na Omni
-- endereço com a chave desta barbearia (a mesma que o painel mostra para colar à mão)
create or replace function ag_wa_aviso_url(c ag_wa_config) returns text
language sql stable set search_path = public as $$
  select c.webhook_base || '?b=' || c.barbearia_id::text || '&k=' || c.webhook_chave $$;

-- apaga na Omni o aviso que o sistema criou (com os dados de conexão de c)
create or replace function ag_wa_aviso_apagar(c ag_wa_config) returns void
language plpgsql security definer set search_path = public as $$
begin
  if c.provedor = 'omni' and c.webhook_id is not null and c.instancia is not null
     and coalesce(c.client_token, '') <> '' then
    perform net.http_delete(url := ag_wa_omni_api(c, 'webhooks/' || c.webhook_id),
                            headers := ag_wa_headers(c), timeout_milliseconds := 15000);
  end if;
end; $$;

-- lê a resposta da Omni ao pedido de criar o aviso; deu certo: o aviso anterior é apagado
create or replace function ag_wa_aviso_ler(p_b uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c ag_wa_config; r record; j jsonb; v_id text; e jsonb;
begin
  select * into c from ag_wa_config where barbearia_id = p_b;
  if c.barbearia_id is null or c.webhook_req is null then return; end if;
  select * into r from net._http_response where id = c.webhook_req;
  if r.id is null then
    if c.webhook_pedido_em < now() - interval '2 minutes' then
      update ag_wa_config set webhook_req = null, webhook_status = 'erro', webhook_em = now(),
             webhook_detalhe = 'A Omni não respondeu. Toque em "Configurar aviso na Omni" de novo.'
       where barbearia_id = p_b;
    end if;
    return;
  end if;
  begin j := r.content::jsonb; exception when others then j := null; end;
  v_id := case when jsonb_typeof(j) = 'object' then j->>'id' end;
  if r.status_code between 200 and 299 and v_id ~ '^[A-Za-z0-9_-]{1,100}$' then
    if c.webhook_id is not null and c.webhook_id <> v_id then perform ag_wa_aviso_apagar(c); end if;
    update ag_wa_config set webhook_req = null, webhook_id = v_id, webhook_status = 'ok', webhook_detalhe = null,
                            webhook_em = now()
     where barbearia_id = p_b;
  else
    e := ag_wa_omni_erro(r.status_code, r.content);
    update ag_wa_config set webhook_req = null, webhook_status = 'erro', webhook_em = now(),
           webhook_detalhe = left(case when e->>'tipo' = 'temporario'
                                       then 'A Omni está instável agora. Toque em "Configurar aviso na Omni" de novo daqui a pouco.'
                                       else e->>'texto' end, 300)
     where barbearia_id = p_b;
  end if;
end; $$;

-- pede à Omni o aviso deste canal, já no formato que o sistema lê (Z_API)
create or replace function ag_wa_aviso_criar(p_b uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c ag_wa_config; v_req bigint;
begin
  perform ag_wa_aviso_ler(p_b);
  select * into c from ag_wa_config where barbearia_id = p_b for update;
  if c.barbearia_id is null or c.provedor <> 'omni' then return 'provedor'; end if;
  if c.instancia is null or c.token is null or coalesce(c.client_token, '') = '' then return 'sem_conexao'; end if;
  if c.webhook_base is null then return 'webhook_base'; end if;
  if c.webhook_req is not null then return 'aguarde'; end if;
  v_req := net.http_post(url := ag_wa_omni_api(c, 'webhooks'),
    body := jsonb_build_object(
      'url', ag_wa_aviso_url(c),
      'events', jsonb_build_array('MESSAGE_RECEIVED', 'MESSAGE_STATUS', 'MESSAGE_DELIVERY', 'CONNECTED', 'DISCONNECTED'),
      'payloadFormat', 'Z_API',
      'description', 'Agendamento: respostas e status do WhatsApp automático'),
    headers := ag_wa_headers(c), timeout_milliseconds := 20000);
  update ag_wa_config set webhook_req = v_req, webhook_pedido_em = now(), webhook_status = 'criando',
                          webhook_detalhe = null, webhook_em = now()
   where barbearia_id = p_b;
  return 'ok';
end; $$;

-- ---------------------------------------------------------------- resposta dos envios
create or replace function ag_wa_conferir() returns int
language plpgsql security definer set search_path = public as $$
declare s ag_wa_saida; r record; j jsonb; v_msg text; n int := 0; v_b uuid; v_prov text; e jsonb;
begin
  for s in select * from ag_wa_saida where status = 'enviando' order by id limit 300 loop
    select g.provedor into v_prov from ag_wa_config g where g.barbearia_id = s.barbearia_id;
    select * into r from net._http_response where id = s.req_id;
    if r.id is null then
      if s.enviado_em < now() - interval '10 minutes' then
        update ag_wa_saida set status = 'falhou', motivo = 'a ' || ag_wa_prov_nome(v_prov) || ' não respondeu', atualizado_em = now() where id = s.id;
      end if;
      continue;
    end if;
    n := n + 1;
    begin j := r.content::jsonb; exception when others then j := null; end;
    v_msg := coalesce(j->>'messageId', j->>'id');
    e := case when v_prov = 'omni' then ag_wa_omni_erro(r.status_code, r.content) end;
    if r.status_code between 200 and 299 and v_msg is not null then
      update ag_wa_saida set status = 'enviado', msg_id = v_msg, erro = null, atualizado_em = now() where id = s.id;
    elsif e->>'tipo' in ('desconectado', 'credencial', 'canal') and r.status_code is not null then
      -- Omni: não saiu (celular desconectado ou dados recusados). Volta para a fila e sai
      -- quando a conexão voltar, se ainda valer; na terceira tentativa desiste.
      if s.tentativas < 3 then
        update ag_wa_saida set status = 'pendente', enviar_em = now() + interval '2 minutes',
                               erro = left(e->>'texto', 300), atualizado_em = now()
         where id = s.id;
      else
        update ag_wa_saida set status = 'falhou', erro = left(e->>'texto', 300), atualizado_em = now() where id = s.id;
      end if;
      perform ag_wa_conexao_mudou(s.barbearia_id, case when e->>'tipo' = 'desconectado' then 'desconectado' else 'erro' end,
                                  e->>'texto');
    elsif (r.status_code in (429, 500, 502, 503, 504) or (r.status_code is null and not coalesce(r.timed_out, false)))
          and s.tentativas < 3 then
      update ag_wa_saida set status = 'pendente', enviar_em = now() + make_interval(mins => power(2, s.tentativas)::int),
                             erro = left(coalesce(e->>'texto', r.error_msg, j->>'error', 'código ' || r.status_code::text, 'falha'), 300),
                             atualizado_em = now()
       where id = s.id;
    else
      update ag_wa_saida
         set status = 'falhou', atualizado_em = now(),
             motivo = case when coalesce(r.timed_out, false) then 'sem resposta (pode ter chegado)' end,
             erro = left(case when e is null then coalesce(j->>'error', j->>'message', r.error_msg, r.content, 'código ' || r.status_code::text)
                              when r.status_code is null then coalesce(r.error_msg, 'sem resposta')
                              when e->>'tipo' = 'temporario' then 'A Omni ficou instável e a mensagem não saiu depois de 3 tentativas.'
                              else e->>'texto' end, 300)
       where id = s.id;
      if e is null and r.status_code in (401, 403) then
        perform ag_wa_conexao_mudou(s.barbearia_id, 'erro', coalesce(j->>'error', 'código ' || r.status_code));
      end if;
    end if;
  end loop;
  for v_b in select barbearia_id from ag_wa_config where status_req is not null loop
    perform ag_wa_conferir_status(v_b);
  end loop;
  for v_b in select barbearia_id from ag_wa_config where webhook_req is not null loop
    perform ag_wa_aviso_ler(v_b);
  end loop;
  return n;
end; $$;

-- ---------------------------------------------------------------- avisos que chegam do gateway
-- aviso de envio: na Omni (formato Z-API), o envio aceito que falhou depois chega com "error"
create or replace function ag_wa_rec_entrega(c ag_wa_config, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_err text; v_ids text[];
begin
  v_err := nullif(btrim(coalesce(p->>'error', '')), '');
  if v_err is null then return; end if;          -- saiu: "entregue" e "lida" chegam em outro aviso
  v_ids := array(select jsonb_array_elements_text(case when jsonb_typeof(p->'ids') = 'array' then p->'ids' else '[]'::jsonb end));
  if p->>'messageId' is not null then v_ids := v_ids || (p->>'messageId'); end if;
  if p->>'id' is not null then v_ids := v_ids || (p->>'id'); end if;
  if cardinality(v_ids) = 0 then return; end if;
  update ag_wa_saida set status = 'falhou', erro = left('O WhatsApp não entregou: ' || v_err, 300), atualizado_em = now()
   where barbearia_id = c.barbearia_id and msg_id = any(v_ids) and status = 'enviado';
end; $$;

create or replace function ag_wa_receber(p_barbearia uuid, p_chave text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c ag_wa_config; p jsonb; t text; n int := 0;
begin
  select * into c from ag_wa_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or coalesce(p_chave, '') = '' or c.webhook_chave is distinct from p_chave then
    return jsonb_build_object('ok', false); end if;
  for p in select x.value from jsonb_array_elements(case when jsonb_typeof(p_payload) = 'array' then p_payload
                                                         else jsonb_build_array(p_payload) end) as x loop
    begin
      if jsonb_typeof(p) <> 'object' then continue; end if;
      -- aviso de outra instância (conexão antiga): ignora
      if c.instancia is not null and p ? 'instanceId' and upper(p->>'instanceId') is distinct from upper(c.instancia) then
        continue; end if;
      t := coalesce(p->>'type', '');
      if t = 'MessageStatusCallback' then perform ag_wa_rec_status(c, p);
      elsif t = 'ReceivedCallback' then perform ag_wa_rec_msg(c, p);
      elsif t = 'DeliveryCallback' then perform ag_wa_rec_entrega(c, p);
      elsif t = 'DisconnectedCallback' then perform ag_wa_conexao_mudou(c.barbearia_id, 'desconectado', p->>'error');
      elsif t = 'ConnectedCallback' then perform ag_wa_conexao_mudou(c.barbearia_id, 'conectado', null);
      elsif t = '' and (p ? 'messageEventType' or jsonb_typeof(p->'message') = 'object') then
        -- aviso no formato padrão da Omni: o sistema só lê o formato Z-API
        update ag_wa_config
           set ultimo_erro = 'Chegou um aviso da Omni num formato que o sistema não lê. No painel, em WhatsApp > Ajustes, '
                             || 'toque em "Configurar aviso na Omni".',
               ultimo_erro_em = now()
         where barbearia_id = c.barbearia_id;
      end if;
      n := n + 1;
    exception when others then
      update ag_wa_config set ultimo_erro = left('Erro ao ler um aviso do WhatsApp: ' || sqlerrm, 300), ultimo_erro_em = now()
       where barbearia_id = c.barbearia_id;
    end;
  end loop;
  return jsonb_build_object('ok', true, 'lidos', n);
end; $$;

-- ---------------------------------------------------------------- painel
create or replace function ag_x_wa(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_wa_config; v_hoje0 timestamptz := ag_hoje()::timestamp at time zone 'America/Sao_Paulo';
begin
  insert into ag_wa_config(barbearia_id) values (b) on conflict (barbearia_id) do nothing;
  perform ag_wa_conferir_status(b);
  perform ag_wa_aviso_ler(b);
  select * into c from ag_wa_config where barbearia_id = b;
  return jsonb_build_object('ok', true,
    'config', jsonb_build_object(
      'ligado', c.ligado, 'modo_teste', c.modo_teste, 'teste_telefones', to_jsonb(c.teste_telefones),
      'provedor', c.provedor, 'instancia', c.instancia,
      'tem_token', c.token is not null, 'token_fim', right(c.token, 4),
      'tem_client_token', c.client_token is not null, 'client_token_fim', right(c.client_token, 4),
      'webhook_chave', c.webhook_chave, 'site_url', c.site_url,
      'janela_ini', to_char(c.janela_ini, 'HH24:MI'), 'janela_fim', to_char(c.janela_fim, 'HH24:MI'),
      'intervalo_seg', c.intervalo_seg, 'limite_dia', c.limite_dia,
      'confirmacao', c.confirmacao, 'lembrete_vespera', c.lembrete_vespera, 'vespera_hora', to_char(c.vespera_hora, 'HH24:MI'),
      'lembrete_horas', c.lembrete_horas, 'avisar_remarcado', c.avisar_remarcado, 'avisar_cancelado', c.avisar_cancelado,
      'cobranca_antes', c.cobranca_antes, 'cobranca_no_dia', c.cobranca_no_dia, 'cobranca_depois', c.cobranca_depois,
      'cobranca_hora', to_char(c.cobranca_hora, 'HH24:MI'),
      'respostas', c.respostas, 'cancelar_resposta', c.cancelar_resposta,
      'status_conexao', c.status_conexao, 'status_detalhe', c.status_detalhe,
      'status_em', to_char(c.status_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'),
      'conferindo', c.status_req is not null,
      'ultimo_erro', c.ultimo_erro,
      'ultimo_erro_em', to_char(c.ultimo_erro_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'),
      'ultimo_envio_em', to_char(c.ultimo_envio_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'))
      || jsonb_build_object(
      'webhook_base', c.webhook_base, 'tem_webhook', c.webhook_id is not null,
      'webhook_status', c.webhook_status, 'webhook_detalhe', c.webhook_detalhe,
      'configurando_aviso', c.webhook_req is not null,
      'webhook_em', to_char(c.webhook_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS')),
    'textos', (select jsonb_agg(jsonb_build_object('tipo', t, 'nome', ag_wa_nome_tipo(t), 'texto', ag_wa_texto(c, t),
                                                    'padrao', ag_wa_padrao(t), 'mudou', coalesce(btrim(c.textos->>t), '') <> '')
                                order by o)
                 from unnest(ag_wa_tipos()) with ordinality u(t, o)),
    'hoje', (select jsonb_build_object(
        'enviadas', count(*) filter (where s.status in ('enviando','enviado','entregue','lido')),
        'entregues', count(*) filter (where s.status in ('entregue','lido')),
        'lidas', count(*) filter (where s.status = 'lido'),
        'falhas', count(*) filter (where s.status = 'falhou'))
      from ag_wa_saida s where s.barbearia_id = b and s.enviado_em >= v_hoje0),
    'pendentes', (select count(*) from ag_wa_saida s where s.barbearia_id = b and s.status = 'pendente'),
    'saida', coalesce((select jsonb_agg(q.j order by q.id desc) from (
        select s.id, jsonb_build_object(
          'id', s.id, 'tipo', s.tipo, 'nome_tipo', ag_wa_nome_tipo(s.tipo), 'nome', s.nome, 'telefone', ag_wa_mascara(s.telefone),
          'status', s.status, 'motivo', s.motivo, 'erro', s.erro, 'ref_id', s.ref_id,
          'texto', case when s.texto is null and s.status = 'pendente' then ag_wa_montar(s) else s.texto end,
          'enviar_em', to_char(s.enviar_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'),
          'enviado_em', to_char(s.enviado_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS')) j
          from ag_wa_saida s
         where s.barbearia_id = b
           and (coalesce(d->>'filtro', '') = '' or (d->>'filtro' = 'pendentes' and s.status = 'pendente')
                or (d->>'filtro' = 'problemas' and s.status in ('falhou','expirado')))
         order by s.id desc limit 120) q), '[]'::jsonb),
    'entrada', coalesce((select jsonb_agg(jsonb_build_object(
        'id', e.id, 'nome', e.nome, 'telefone', ag_wa_mascara(e.telefone), 'texto', e.texto, 'comando', e.comando,
        'resultado', e.resultado, 'visto', e.visto, 'agendamento_id', e.agendamento_id,
        'recebido_em', to_char(e.recebido_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS')) order by e.id desc)
      from (select * from ag_wa_entrada x where x.barbearia_id = b order by x.id desc limit 60) e), '[]'::jsonb),
    'sair', coalesce((select jsonb_agg(jsonb_build_object('chave', k.chave, 'telefone', ag_wa_mascara(k.telefone),
        'nome', (select cl.nome from ag_clientes cl where cl.barbearia_id = b and cl.chave = k.chave limit 1),
        'sair_em', to_char(k.sair_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS')) order by k.sair_em desc)
      from ag_wa_contatos k where k.barbearia_id = b and k.sair), '[]'::jsonb));
end; $$;

create or replace function ag_x_wa_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_wa_config; n ag_wa_config; v text; v_tels text[]; k text; v_txt jsonb; v_conexao_mudou boolean := false;
        rx constant text := '^[A-Za-z0-9_-]{6,128}$';
        v_limpar boolean := coalesce((d->>'limpar_conexao')::boolean, false);
        v_canal_mudou boolean; v_aviso boolean := false; v_res text;
begin
  insert into ag_wa_config(barbearia_id) values (b) on conflict (barbearia_id) do nothing;
  select * into c from ag_wa_config where barbearia_id = b for update;
  n := c;
  -- conexão (o token só muda se vier um novo; vazio mantém o atual)
  if v_limpar then
    n.instancia := null; n.token := null; n.client_token := null; n.ligado := false; v_conexao_mudou := true;
  else
    -- provedor: Z-API normal ou Z-API Omni; os dados de um não servem no outro
    v := nullif(btrim(coalesce(d->>'provedor', '')), '');
    if v is not null and v is distinct from c.provedor then
      if v not in ('zapi', 'omni') then return jsonb_build_object('ok', false, 'motivo', 'provedor'); end if;
      n.provedor := v; n.instancia := null; n.token := null; n.client_token := null; v_conexao_mudou := true;
    end if;
    v := nullif(btrim(coalesce(d->>'instancia', '')), '');
    if v is not null and v is distinct from n.instancia then
      if v !~ rx then return jsonb_build_object('ok', false, 'motivo', 'instancia'); end if;
      n.instancia := v; v_conexao_mudou := true;
    end if;
    v := nullif(btrim(coalesce(d->>'token', '')), '');
    if v is not null then
      if v !~ rx then return jsonb_build_object('ok', false, 'motivo', 'token'); end if;
      if v is distinct from n.token then n.token := v; v_conexao_mudou := true; end if;
    end if;
    v := nullif(btrim(coalesce(d->>'client_token', '')), '');
    if v is not null then
      if n.provedor = 'omni' then
        -- a Chave de API (Secret Key) da Omni só tem minúsculas, números e _; a Public Key começa com pk_
        if v like 'pk\_%' then return jsonb_build_object('ok', false, 'motivo', 'public_key'); end if;
        if v !~ '^[a-z0-9_]{16,200}$' then return jsonb_build_object('ok', false, 'motivo', 'chave_api'); end if;
      elsif v !~ rx then return jsonb_build_object('ok', false, 'motivo', 'client_token');
      end if;
      if v is distinct from n.client_token then n.client_token := v; v_conexao_mudou := true; end if;
    end if;
    -- na Omni, sem a Chave de API nada funciona
    if n.provedor = 'omni' and (n.instancia is not null or n.token is not null) and n.client_token is null then
      return jsonb_build_object('ok', false, 'motivo', 'falta_chave'); end if;
  end if;
  if d ? 'teste_telefones' then
    v_tels := array(select distinct regexp_replace(x, '\D', '', 'g')
                      from jsonb_array_elements_text(case when jsonb_typeof(d->'teste_telefones') = 'array'
                                                          then d->'teste_telefones' else '[]'::jsonb end) x
                     where btrim(x) <> '');
    if exists(select 1 from unnest(v_tels) t where ag_wa_fone(t) is null) then
      return jsonb_build_object('ok', false, 'motivo', 'telefone_teste'); end if;
    if cardinality(v_tels) > 10 then return jsonb_build_object('ok', false, 'motivo', 'telefone_teste'); end if;
    n.teste_telefones := v_tels;
  end if;
  if d ? 'site_url' then
    v := nullif(btrim(coalesce(d->>'site_url', '')), '');
    if v is not null and ag_link_ok(v) is null then return jsonb_build_object('ok', false, 'motivo', 'link'); end if;
    n.site_url := v;
  end if;
  -- endereço da função que recebe os avisos (o painel manda; só a ag-wa-webhook de um projeto Supabase)
  if d ? 'webhook_base' then
    v := nullif(btrim(coalesce(d->>'webhook_base', '')), '');
    if v is not null and v !~ '^https://[a-z0-9]{20}\.supabase\.co/functions/v1/ag-wa-webhook$' then
      return jsonb_build_object('ok', false, 'motivo', 'webhook_base'); end if;
    n.webhook_base := coalesce(v, n.webhook_base);
  end if;
  n.janela_ini := coalesce(nullif(d->>'janela_ini', '')::time, c.janela_ini);
  n.janela_fim := coalesce(nullif(d->>'janela_fim', '')::time, c.janela_fim);
  if n.janela_fim <= n.janela_ini then return jsonb_build_object('ok', false, 'motivo', 'janela'); end if;
  n.intervalo_seg := least(greatest(coalesce(nullif(d->>'intervalo_seg', '')::int, c.intervalo_seg), 15), 600);
  n.limite_dia := least(greatest(coalesce(nullif(d->>'limite_dia', '')::int, c.limite_dia), 1), 2000);
  n.modo_teste := coalesce((d->>'modo_teste')::boolean, c.modo_teste);
  n.ligado := case when coalesce((d->>'limpar_conexao')::boolean, false) then false
                   else coalesce((d->>'ligado')::boolean, c.ligado) end;
  n.confirmacao := coalesce((d->>'confirmacao')::boolean, c.confirmacao);
  n.lembrete_vespera := coalesce((d->>'lembrete_vespera')::boolean, c.lembrete_vespera);
  n.vespera_hora := coalesce(nullif(d->>'vespera_hora', '')::time, c.vespera_hora);
  n.lembrete_horas := least(greatest(coalesce(nullif(d->>'lembrete_horas', '')::int, c.lembrete_horas), 0), 12);
  n.avisar_remarcado := coalesce((d->>'avisar_remarcado')::boolean, c.avisar_remarcado);
  n.avisar_cancelado := coalesce((d->>'avisar_cancelado')::boolean, c.avisar_cancelado);
  n.cobranca_antes := least(greatest(coalesce(nullif(d->>'cobranca_antes', '')::int, c.cobranca_antes), 0), 15);
  n.cobranca_no_dia := coalesce((d->>'cobranca_no_dia')::boolean, c.cobranca_no_dia);
  n.cobranca_depois := least(greatest(coalesce(nullif(d->>'cobranca_depois', '')::int, c.cobranca_depois), 0), 30);
  n.cobranca_hora := coalesce(nullif(d->>'cobranca_hora', '')::time, c.cobranca_hora);
  n.respostas := coalesce((d->>'respostas')::boolean, c.respostas);
  n.cancelar_resposta := coalesce((d->>'cancelar_resposta')::boolean, c.cancelar_resposta);
  -- textos: vazio ou igual ao padrão volta ao padrão
  if jsonb_typeof(d->'textos') = 'object' then
    v_txt := c.textos;
    for k in select jsonb_object_keys(d->'textos') loop
      if not (k = any(ag_wa_tipos())) then continue; end if;
      v := btrim(coalesce(d->'textos'->>k, ''));
      if length(v) > 1000 then return jsonb_build_object('ok', false, 'motivo', 'texto_longo'); end if;
      if v = '' or v = ag_wa_padrao(k) then v_txt := v_txt - k; else v_txt := v_txt || jsonb_build_object(k, v); end if;
    end loop;
    n.textos := v_txt;
  end if;
  if coalesce((d->>'nova_chave')::boolean, false) then
    n.webhook_chave := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  end if;
  if n.ligado and (n.instancia is null or n.token is null) then
    return jsonb_build_object('ok', false, 'motivo', 'sem_conexao'); end if;
  -- aviso (webhook) na Omni: pedido pelo painel, ou refeito sozinho quando muda a chave do endereço ou o canal
  v_canal_mudou := v_limpar or n.provedor is distinct from c.provedor or n.instancia is distinct from c.instancia;
  if coalesce((d->>'configurar_aviso')::boolean, false) then
    if n.provedor <> 'omni' then return jsonb_build_object('ok', false, 'motivo', 'provedor'); end if;
    if n.instancia is null or n.token is null or n.client_token is null then
      return jsonb_build_object('ok', false, 'motivo', 'sem_conexao'); end if;
    if n.webhook_base is null then return jsonb_build_object('ok', false, 'motivo', 'webhook_base'); end if;
    if c.webhook_req is not null and c.webhook_pedido_em > now() - interval '2 minutes' then
      return jsonb_build_object('ok', false, 'motivo', 'aguarde'); end if;
    v_aviso := true;
  elsif c.webhook_id is not null and not v_limpar and n.provedor = 'omni' and n.webhook_base is not null
        and n.instancia is not null and n.token is not null and n.client_token is not null
        and (n.webhook_chave is distinct from c.webhook_chave or v_canal_mudou) then
    v_aviso := true;
  end if;
  -- daqui para baixo nada mais é recusado
  -- o aviso do canal antigo é apagado na Omni com os dados antigos
  if v_canal_mudou and c.webhook_id is not null then
    perform ag_wa_aviso_apagar(c);
    n.webhook_id := null; n.webhook_req := null; n.webhook_status := null; n.webhook_detalhe := null;
  end if;

  update ag_wa_config set
    provedor = n.provedor, webhook_base = n.webhook_base, webhook_id = n.webhook_id, webhook_req = n.webhook_req,
    webhook_status = n.webhook_status, webhook_detalhe = n.webhook_detalhe,
    ligado = n.ligado, modo_teste = n.modo_teste, teste_telefones = n.teste_telefones,
    instancia = n.instancia, token = n.token, client_token = n.client_token, webhook_chave = n.webhook_chave,
    site_url = n.site_url, janela_ini = n.janela_ini, janela_fim = n.janela_fim, intervalo_seg = n.intervalo_seg,
    limite_dia = n.limite_dia, confirmacao = n.confirmacao, lembrete_vespera = n.lembrete_vespera,
    vespera_hora = n.vespera_hora, lembrete_horas = n.lembrete_horas, avisar_remarcado = n.avisar_remarcado,
    avisar_cancelado = n.avisar_cancelado, cobranca_antes = n.cobranca_antes, cobranca_no_dia = n.cobranca_no_dia,
    cobranca_depois = n.cobranca_depois, cobranca_hora = n.cobranca_hora, respostas = n.respostas,
    cancelar_resposta = n.cancelar_resposta, textos = n.textos, atualizado_em = now(),
    status_conexao = case when v_conexao_mudou then 'desconhecido' else status_conexao end,
    status_detalhe = case when v_conexao_mudou then null else status_detalhe end,
    status_req = case when v_conexao_mudou then null else status_req end,
    status_pedido_em = case when v_conexao_mudou then null else status_pedido_em end,
    ultimo_erro = case when v_conexao_mudou then null else ultimo_erro end
  where barbearia_id = b;

  -- desligou: o que estava esperando não sai mais
  if c.ligado and not n.ligado then
    update ag_wa_saida set status = 'cancelado', motivo = 'WhatsApp desligado', atualizado_em = now()
     where barbearia_id = b and status = 'pendente';
  end if;
  -- ligou, ou mudou a hora dos lembretes: refaz os lembretes dos próximos horários
  if n.ligado and (not c.ligado or (n.lembrete_vespera, n.vespera_hora, n.lembrete_horas)
                                   is distinct from (c.lembrete_vespera, c.vespera_hora, c.lembrete_horas)) then
    perform ag_wa_reprogramar(b);
  end if;
  update ag_config set wa_aviso_site = (n.ligado and not n.modo_teste
                                        and (n.confirmacao or n.lembrete_vespera or n.lembrete_horas > 0))
   where barbearia_id = b;
  if v_conexao_mudou then perform ag_wa_status_pedir(b, true); end if;
  if v_aviso then v_res := ag_wa_aviso_criar(b); end if;
  perform ag_wa_cron();
  return jsonb_build_object('ok', true) || case when v_aviso then jsonb_build_object('aviso', v_res) else '{}'::jsonb end;
end; $$;

-- mensagem de teste (só para número de teste; sai mesmo com o WhatsApp desligado)
create or replace function ag_x_wa_teste(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_wa_config; v_tel text := ag_wa_fone(d->>'telefone'); v_id bigint;
begin
  select * into c from ag_wa_config where barbearia_id = b;
  if c.barbearia_id is null or c.instancia is null or c.token is null
     or (c.provedor = 'omni' and coalesce(c.client_token, '') = '') then
    return jsonb_build_object('ok', false, 'motivo', 'sem_conexao'); end if;
  if v_tel is null or not (ag_chave(v_tel) = any(array(select ag_chave(x) from unnest(c.teste_telefones) x))) then
    return jsonb_build_object('ok', false, 'motivo', 'nao_teste'); end if;
  v_id := ag_wa_por(b, 'teste', null, null, null, v_tel, null,
    ag_wa_preencher(ag_wa_texto(c, 'teste'), jsonb_build_object('barbearia',
      coalesce((select g.barbearia_nome from ag_config g where g.barbearia_id = b), ''))),
    now(), now() + interval '10 minutes', true);
  perform ag_wa_cron();
  perform ag_wa_enviar(b);
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

-- conferir a conexão agora (pedir = manda perguntar; sem pedir = lê a resposta)
create or replace function ag_x_wa_conexao(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_wa_config;
begin
  if coalesce((d->>'pedir')::boolean, false) then
    if not ag_wa_status_pedir(b, true) then return jsonb_build_object('ok', false, 'motivo', 'sem_conexao'); end if;
  end if;
  perform ag_wa_conferir_status(b);
  perform ag_wa_aviso_ler(b);
  select * into c from ag_wa_config where barbearia_id = b;
  return jsonb_build_object('ok', true, 'status_conexao', c.status_conexao, 'status_detalhe', c.status_detalhe,
    'conferindo', c.status_req is not null, 'ultimo_erro', c.ultimo_erro,
    'status_em', to_char(c.status_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'),
    'tem_webhook', c.webhook_id is not null, 'webhook_status', c.webhook_status, 'webhook_detalhe', c.webhook_detalhe,
    'configurando_aviso', c.webhook_req is not null);
end; $$;

-- ---------------------------------------------------------------- permissões
-- tudo do WhatsApp é interno: só o painel (pelo ag_adm), o cron e a função ag-wa-webhook (service_role)
do $$ declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'ag\_wa\_%' or p.proname like 'ag\_x\_wa%')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
grant execute on function ag_wa_receber(uuid, text, jsonb) to service_role;
