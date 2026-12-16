\set QUIET on
-- ===== WhatsApp automático pela Z-API Omni (014) =====
-- Roda depois de teste_whatsapp.sql (usa as funções de apoio de lá: tt, chk, tw_*), de
-- teste_omni_antes.sql e da 014 aplicada de novo. O pg_net aqui é de mentira (stub.sql): o pedido
-- fica em net.pedidos e a resposta da Omni é escrita à mão em net._http_response.
-- Telefones: os números de teste de teste_whatsapp.sql (1190000030x).
truncate res;
create or replace function to_ped(p_metodo text, p_url text) returns net.pedidos language sql as
$$ select * from net.pedidos where metodo = p_metodo and url = p_url order by id desc limit 1 $$;
-- pede o status à Omni e responde (código, corpo); devolve o que o painel recebe
create or replace function to_status(p_code int, p_body text) returns jsonb language plpgsql as $$
begin
  perform ag_wa_status_pedir('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', true);
  insert into net._http_response(id, status_code, content) select (tw_c()).status_req, p_code, p_body;
  return tt('wa_conexao');
end $$;
-- resposta da Omni ao último pedido de criar o aviso; devolve o que o painel recebe
create or replace function to_aviso(p_code int, p_body text) returns jsonb language plpgsql as $$
begin
  insert into net._http_response(id, status_code, content) select (tw_c()).webhook_req, p_code, p_body;
  return tt('wa_conexao');
end $$;
-- só essa mensagem sai e a Omni responde (código, corpo); devolve a mensagem depois de ler a resposta
create or replace function to_envio(p_id bigint, p_code int, p_body text) returns ag_wa_saida language plpgsql as $$
begin
  perform tw_so(p_id);
  if (select status from ag_wa_saida where id = p_id) = 'enviando' then
    perform tw_resp(p_id, p_code, p_body);
    perform ag_wa_conferir();
  end if;
  return (select s from ag_wa_saida s where s.id = p_id);
end $$;
create or replace function to_notif() returns ag_notificacoes language sql as
$$ select * from ag_notificacoes where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7' and tipo = 'whatsapp'
   order by id desc limit 1 $$;

-- ---------------------------------------------------------------- 1) conexões já salvas
select chk('omni: conexão salva no formato da Omni passa a usar a Omni (e o status é conferido de novo)',
  (c).provedor = 'omni' and (c).instancia = 'OMNICANALANTIGO1' and (c).client_token = 'chave_api_omni_antiga_0001'
  and (c).status_conexao = 'desconhecido' and (c).status_detalhe is null, to_jsonb(c)) from (select tw_c() c) x;
select chk('omni: conexão da Z-API normal continua na Z-API',
  (select provedor from ag_wa_config where barbearia_id = '0e000000-0000-4000-8000-000000000014') = 'zapi');
delete from ag_wa_config where barbearia_id = '0e000000-0000-4000-8000-000000000014';
select chk('omni: o provedor só pode ser zapi ou omni', exists(select 1 from pg_constraint where conname = 'ag_wa_config_provedor_ck'));
select chk('omni: apagar a conexão antiga', (tt('wa_salvar', '{"limpar_conexao":true}')->>'ok')::boolean);

-- ---------------------------------------------------------------- 2) o que é recusado ao salvar
select chk('omni: provedor desconhecido é recusado', tt('wa_salvar', '{"provedor":"outro"}')->>'motivo' = 'provedor');
select chk('omni: Public Key no lugar da Chave de API é recusada', tt('wa_salvar', jsonb_build_object('provedor', 'omni',
  'instancia', 'CANALOMNI1', 'token', 'TOKOMNI1', 'client_token', 'pk_live_abcdefghijklmnop'))->>'motivo' = 'public_key');
select chk('omni: Chave de API em formato errado é recusada', tt('wa_salvar', jsonb_build_object('provedor', 'omni',
  'instancia', 'CANALOMNI1', 'token', 'TOKOMNI1', 'client_token', 'ABC-123-XYZ-0000000'))->>'motivo' = 'chave_api');
select chk('omni: canal e token sem a Chave de API são recusados', tt('wa_salvar', jsonb_build_object('provedor', 'omni',
  'instancia', 'CANALOMNI1', 'token', 'TOKOMNI1'))->>'motivo' = 'falta_chave');
select chk('omni: nada foi gravado nas recusas', (c).provedor = 'omni' and (c).instancia is null and (c).token is null
  and (c).client_token is null, to_jsonb(c)) from (select tw_c() c) x;
select chk('omni: endereço do aviso fora da função do Supabase é recusado',
  tt('wa_salvar', '{"webhook_base":"https://exemplo.com/functions/v1/ag-wa-webhook"}')->>'motivo' = 'webhook_base'
  and tt('wa_salvar', '{"webhook_base":"https://abcdefghijklmnopqrst.supabase.co/functions/v1/outra-funcao"}')->>'motivo' = 'webhook_base');
select chk('omni: configurar o aviso sem conexão é recusado', tt('wa_salvar', '{"configurar_aviso":true}')->>'motivo' = 'sem_conexao');
select chk('omni: mensagem de teste sem conexão é recusada', tt('wa_teste', '{"telefone":"11900000301"}')->>'motivo' = 'sem_conexao');

-- ---------------------------------------------------------------- 3) conectar
select chk('omni: salvar canal, token e Chave de API', (r->>'ok')::boolean and not (r ? 'aviso'), r)
  from (select tt('wa_salvar', jsonb_build_object('provedor', 'omni', 'instancia', 'CANALOMNI1', 'token', 'TOKOMNI1',
    'client_token', 'sk_teste_omni_0001')) r) x;
select chk('omni: ao conectar confere o status na API da Omni, com a Chave de API (sem Client-Token)',
  (p).id = (tw_c()).status_req and (p).headers->>'Authorization' = 'Bearer sk_teste_omni_0001'
  and not ((p).headers ? 'Client-Token'), to_jsonb(p))
  from (select to_ped('GET', 'https://api.omni.z-api.io/v1/channels/CANALOMNI1/zapi/status') p) x;
select chk('omni: o painel nunca recebe o token nem a Chave de API', r->'config'->>'provedor' = 'omni'
  and r->'config'->>'client_token_fim' = '0001' and r->'config'->>'token_fim' = 'MNI1'
  and position('sk_teste_omni_0001' in r::text) = 0 and position('TOKOMNI1' in r::text) = 0
  and not (r->'config'->>'tem_webhook')::boolean and r->'config'->>'webhook_base' is null, r->'config')
  from (select tt('wa') r) x;
select chk('omni: configurar o aviso sem o endereço da função é recusado',
  tt('wa_salvar', '{"configurar_aviso":true}')->>'motivo' = 'webhook_base');
select chk('omni: endereço da função salvo',
  (tt('wa_salvar', '{"webhook_base":"https://abcdefghijklmnopqrst.supabase.co/functions/v1/ag-wa-webhook"}')->>'ok')::boolean);
select chk('omni: ... e guardado', (tw_c()).webhook_base = 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/ag-wa-webhook');

-- ---------------------------------------------------------------- 4) conferir a conexão
select chk('omni: status 200 conectado', r->>'status_conexao' = 'conectado' and not (r->>'conferindo')::boolean, r)
  from (select to_status(200, '{"connected":true,"session":true,"created":1765800000,"error":null,"smartphoneConnected":true}') r) x;
select chk('omni: instabilidade (502) não muda o status e fica anotada', r->>'status_conexao' = 'conectado'
  and r->>'ultimo_erro' = 'Falha ao conferir a conexão: A Omni está instável agora. O sistema tenta de novo sozinho.', r)
  from (select to_status(502, '{"error":"integration_unavailable","message":"Integration temporarily unavailable"}') r) x;
select chk('omni: canal não encontrado (404)', r->>'status_conexao' = 'erro'
  and r->>'status_detalhe' = 'A Omni não achou esse canal. Confira o ID do canal.', r)
  from (select to_status(404, '{"error":"Instance not found"}') r) x;
select chk('omni: Chave de API recusada (401)', r->>'status_conexao' = 'erro'
  and r->>'status_detalhe' like 'A Omni recusou a Chave de API.%', r)
  from (select to_status(401, '{"error":"Authorization invalid","message":"Authorization invalid"}') r) x;
select chk('omni: canal que não é de QR code (422, código 413)', r->>'status_detalhe' like 'Esse canal não é de WhatsApp Web%', r)
  from (select to_status(422, '{"error":{"errors":[{"code":"413","name":"IS_NOT_Z_API_WHATSAPP_CHANNEL","message":"Channel is not a Z-API WhatsApp channel"}]}}') r) x;
select chk('omni: chave sem permissão (403) diz qual permissão falta',
  r->>'status_detalhe' like 'A Chave de API não tem a permissão "channels:read".%', r)
  from (select to_status(403, '{"error":"credential_scope_denied","message":"Secret key scope does not allow this route","scope":"channels:read"}') r) x;
select chk('omni: canal sem assinatura', r->>'status_detalhe' like 'O canal está sem assinatura ativa na Omni.%', r)
  from (select to_status(422, '{"error":{"errors":[{"code":"422","name":"NEED_SIGN_ZAPI","message":"Signature required"}]}}') r) x;
select chk('omni: 200 com connected=false = desconectado', r->>'status_conexao' = 'desconectado', r)
  from (select to_status(200, '{"connected":false,"session":false,"error":"You are not connected.","smartphoneConnected":false}') r) x;
select chk('omni: conectado de novo', r->>'status_conexao' = 'conectado', r)
  from (select to_status(200, '{"connected":true,"error":null,"smartphoneConnected":true}') r) x;
select chk('omni: "Conferir conexão" do painel pergunta à Omni na hora', (r->>'conferindo')::boolean
  and (to_ped('GET', 'https://api.omni.z-api.io/v1/channels/CANALOMNI1/zapi/status')).id = (tw_c()).status_req, r)
  from (select tt('wa_conexao', '{"pedir":true}') r) x;
insert into net._http_response(id, status_code, content) select (tw_c()).status_req, 200, '{"connected":true}';
select chk('omni: ... e lê a resposta', tt('wa_conexao')->>'status_conexao' = 'conectado');

-- ---------------------------------------------------------------- 5) envio pela rota compatível da Omni
-- números de teste só destes testes (os de teste_whatsapp.sql já bateram o limite de mensagens do dia)
select chk('omni: mais números de teste', (tt('wa_salvar', jsonb_build_object('teste_telefones', jsonb_build_array('11900000301',
  '11900000304', '11900000305', '11900000306', '5511900000303', '11900000310', '11900000311', '11900000312', '11900000313')))->>'ok')::boolean);
update ag_wa_config set proximo_envio_em = null where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
insert into wv select 'oteste', null where (tt('wa_teste', '{"telefone":"(11) 90000-0313"}')->>'ok')::boolean;
select chk('omni: mensagem de teste sai pela Omni, com a Chave de API no lugar do Client-Token',
  exists(select 1 from wv where k = 'oteste') and (s).status = 'enviando' and (s).req_id = (p).id
  and (p).url = 'https://zapi.omni.z-api.io/channels/CANALOMNI1/token/TOKOMNI1/send-text'
  and (p).headers->>'Authorization' = 'Bearer sk_teste_omni_0001' and not ((p).headers ? 'Client-Token')
  and (p).body->>'phone' = '5511900000313', jsonb_build_object('s', to_jsonb(s), 'p', to_jsonb(p)))
  from (select (select s from ag_wa_saida s where tipo = 'teste' order by id desc limit 1) s, tw_post() p) x;
select chk('omni: ligar (em modo de teste)', (tt('wa_salvar', '{"ligado":true}')->>'ok')::boolean and (tw_c()).modo_teste);
insert into wv select 'o1', (tw_ag('Omni Um', '11900000310', 'Gustavo', tw_dia(1), '10:00')->'criados'->0->>'id')::uuid;
select chk('omni: agendou, a confirmação entrou na fila', (tw_msg(tw('o1'), 'confirmacao')).status = 'pendente');
select tw_so((tw_msg(tw('o1'), 'confirmacao')).id);
select chk('omni: a confirmação sai pela rota compatível da Omni',
  (s).status = 'enviando' and (s).req_id = (p).id
  and (p).url = 'https://zapi.omni.z-api.io/channels/CANALOMNI1/token/TOKOMNI1/send-text'
  and (p).headers->>'Authorization' = 'Bearer sk_teste_omni_0001' and not ((p).headers ? 'Client-Token')
  and (p).body->>'phone' = '5511900000310' and (p).body->>'message' = (s).texto, jsonb_build_object('s', to_jsonb(s), 'p', to_jsonb(p)))
  from (select tw_msg(tw('o1'), 'confirmacao') s, tw_post() p) x;
select tw_resp((tw_msg(tw('o1'), 'confirmacao')).id, 200, '{"zaapId":"ZO-1","messageId":"OM-1","id":"OM-1"}');
select ag_wa_conferir();
select chk('omni: 200 = enviado, com o id da Omni', (s).status = 'enviado' and (s).msg_id = 'OM-1', to_jsonb(s))
  from (select tw_msg(tw('o1'), 'confirmacao') s) x;
-- os avisos chegam no formato Z-API, com o id do canal no instanceId
select tw_rec('{"type":"MessageStatusCallback","instanceId":"CANALOMNI1","status":"RECEIVED","ids":["OM-1"],"phone":"5511900000310"}');
select chk('omni: aviso de entregue (formato Z-API) vale', (tw_msg(tw('o1'), 'confirmacao')).status = 'entregue');
select tw_in('5511900000310', '1', 'IN-O1', 'OM-1', '{"instanceId":"CANALOMNI1"}');
select chk('omni: resposta "1" do cliente confirma o horário', (tw_ent('IN-O1')).resultado = 'confirmado'
  and (tw_ent('IN-O1')).agendamento_id = tw('o1'), to_jsonb(tw_ent('IN-O1')));
select tw_in('5511900000310', '2', 'IN-O2', 'OM-1', '{"instanceId":"INST123"}');
select chk('omni: aviso de outra instância (a conexão antiga) é ignorado', (tw_ent('IN-O2')).id is null);
-- envio aceito que falhou depois
insert into wv select 'o2', (tw_ag('Omni Dois', '11900000311', 'Gustavo', tw_dia(1), '11:00')->'criados'->0->>'id')::uuid;
select chk('omni: segunda mensagem enviada', (to_envio((tw_msg(tw('o2'), 'confirmacao')).id, 200,
  '{"zaapId":"ZO-2","messageId":"OM-2","id":"OM-2"}')).status = 'enviado');
select tw_rec('{"type":"DeliveryCallback","instanceId":"CANALOMNI1","phone":"5511900000311","zaapId":"ZO-2","messageId":"OM-2"}');
select chk('omni: aviso de entrega sem erro não muda nada', (tw_msg(tw('o2'), 'confirmacao')).status = 'enviado');
select tw_rec('{"type":"DeliveryCallback","instanceId":"CANALOMNI1","phone":"5511900000311","zaapId":"ZO-2","messageId":"OM-2","error":"Recipient not on WhatsApp"}');
select chk('omni: envio aceito que falhou depois vira "falhou", com o motivo', (s).status = 'falhou'
  and (s).erro = 'O WhatsApp não entregou: Recipient not on WhatsApp', to_jsonb(s))
  from (select tw_msg(tw('o2'), 'confirmacao') s) x;
select tw_rec('{"type":"DeliveryCallback","instanceId":"CANALOMNI1","messageId":"OM-1","error":"late failure"}');
select chk('omni: aviso de falha não desfaz o que já foi entregue', (tw_msg(tw('o1'), 'confirmacao')).status = 'entregue');
-- celular desconectado: volta para a fila, o envio para, e sai quando a conexão volta
insert into wv select 'o3', (tw_ag('Omni Tres', '11900000312', 'Gustavo', tw_dia(1), '14:00')->'criados'->0->>'id')::uuid;
select chk('omni: 422 "Channel is disconnected" devolve a mensagem para a fila', (s).status = 'pendente' and (s).tentativas = 1
  and (s).enviar_em > now() + interval '100 seconds' and (s).erro like 'O celular está desconectado da Omni.%', to_jsonb(s))
  from (select to_envio((tw_msg(tw('o3'), 'confirmacao')).id, 422, '{"error":"failed to send message: Channel is disconnected"}') s) x;
select chk('omni: ... a conexão fica "desconectado" e o painel avisa', (tw_c()).status_conexao = 'desconectado'
  and (n).titulo = 'WhatsApp desconectado' and (n).texto like '%Leia o QR code de novo na Omni.', to_jsonb(n))
  from (select to_notif() n) x;
select chk('omni: ... desconectado, nada sai', tw_so((tw_msg(tw('o3'), 'confirmacao')).id) = 'pendente');
select tw_rec('{"type":"ConnectedCallback","instanceId":"CANALOMNI1","connected":true}');
select chk('omni: aviso de conectado da Omni religa', (tw_c()).status_conexao = 'conectado');
select chk('omni: ... e a mensagem sai na segunda tentativa', (s).status = 'enviado' and (s).tentativas = 2, to_jsonb(s))
  from (select to_envio((tw_msg(tw('o3'), 'confirmacao')).id, 200, '{"zaapId":"ZO-3","messageId":"OM-3","id":"OM-3"}') s) x;
-- Chave de API recusada no envio: volta para a fila e o painel pede para conferir
select chk('omni: envio recusado pela chave volta para a fila', (s).status = 'pendente'
  and (s).erro like 'A Omni recusou a Chave de API.%', to_jsonb(s))
  from (select to_envio((tw_msg(tw('o3'), 'lembrete_vespera')).id, 422, '{"error":"Authorization invalid"}') s) x;
select chk('omni: ... a conexão fica com erro e o painel avisa', (tw_c()).status_conexao = 'erro'
  and (tw_c()).status_detalhe like 'A Omni recusou a Chave de API.%'
  and (n).titulo = 'WhatsApp: confira a conexão' and (n).texto like 'A Omni recusou os dados da conexão.%', to_jsonb(n))
  from (select to_notif() n) x;
select chk('omni: conferir de novo e voltar a conectar', to_status(200, '{"connected":true}')->>'status_conexao' = 'conectado');
-- instabilidade: tenta de novo com espera crescente; na terceira tentativa desiste
select chk('omni: 502 no envio tenta de novo depois', (s).status = 'pendente' and (s).tentativas = 2
  and (s).erro = 'A Omni está instável agora. O sistema tenta de novo sozinho.', to_jsonb(s))
  from (select to_envio((tw_msg(tw('o3'), 'lembrete_vespera')).id, 502, '{"error":"failed to send message"}') s) x;
select chk('omni: na terceira tentativa com instabilidade, desiste com o motivo', (s).status = 'falhou' and (s).tentativas = 3
  and (s).erro = 'A Omni ficou instável e a mensagem não saiu depois de 3 tentativas.', to_jsonb(s))
  from (select to_envio((tw_msg(tw('o3'), 'lembrete_vespera')).id, 503, '{"error":"temporarily unavailable"}') s) x;
update ag_wa_saida set tentativas = 2 where id = (tw_msg(tw('o3'), 'lembrete_dia')).id;
select chk('omni: desconectado na terceira tentativa: falhou, com o motivo', (s).status = 'falhou' and (s).tentativas = 3
  and (s).erro like 'O celular está desconectado da Omni.%', to_jsonb(s))
  from (select to_envio((tw_msg(tw('o3'), 'lembrete_dia')).id, 422, '{"error":"failed to send message: Channel is disconnected"}') s) x;
select chk('omni: religar depois do teste de desconexão', to_status(200, '{"connected":true}')->>'status_conexao' = 'conectado');

-- ---------------------------------------------------------------- 6) aviso no formato errado
select tw_rec('{"message":{"id":"m1","type":"text","text":{"body":"oi"}},"messageEventType":"MESSAGE_RECEIVED","channelId":"CANALOMNI1"}');
select chk('omni: aviso no formato padrão da Omni deixa um alerta no painel',
  (tw_c()).ultimo_erro like 'Chegou um aviso da Omni num formato que o sistema não lê.%');

-- ---------------------------------------------------------------- 7) aviso (webhook) criado pelo sistema na Omni
select chk('omni: "Configurar aviso na Omni" pede o aviso', (r->>'ok')::boolean and r->>'aviso' = 'ok', r)
  from (select tt('wa_salvar', '{"configurar_aviso":true}') r) x;
select chk('omni: o pedido vai para a API da Omni, no formato Z_API, com o endereço desta barbearia',
  (p).id = (tw_c()).webhook_req and (p).headers->>'Authorization' = 'Bearer sk_teste_omni_0001'
  and not ((p).headers ? 'Client-Token') and (p).body->>'payloadFormat' = 'Z_API'
  and (p).body->'events' = '["MESSAGE_RECEIVED","MESSAGE_STATUS","MESSAGE_DELIVERY","CONNECTED","DISCONNECTED"]'::jsonb
  and (p).body->>'url' = 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/ag-wa-webhook?b=60cd4fbd-dc1b-45ba-97d1-052cb6c191c7&k='
                         || (tw_c()).webhook_chave
  and (tw_c()).webhook_status = 'criando', to_jsonb(p))
  from (select to_ped('POST', 'https://api.omni.z-api.io/v1/channels/CANALOMNI1/webhooks') p) x;
select chk('omni: pedir de novo antes da Omni responder: aguarde', tt('wa_salvar', '{"configurar_aviso":true}')->>'motivo' = 'aguarde');
select chk('omni: Omni criou o aviso (201)', (r->>'tem_webhook')::boolean and r->>'webhook_status' = 'ok'
  and not (r->>'configurando_aviso')::boolean and (tw_c()).webhook_id = 'WH-1', r)
  from (select to_aviso(201, '{"id":"WH-1","channelId":"CANALOMNI1","instanceId":"CANALOMNI1","status":"ENABLED","payloadFormat":"Z_API"}') r) x;
select chk('omni: o painel mostra o aviso configurado', r->'config'->>'webhook_status' = 'ok'
  and (r->'config'->>'tem_webhook')::boolean
  and r->'config'->>'webhook_base' = 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/ag-wa-webhook', r->'config')
  from (select tt('wa') r) x;
select tt('wa_salvar', '{"configurar_aviso":true}');
select chk('omni: chave sem permissão de aviso: erro claro e o aviso que já existe fica', r->>'webhook_status' = 'erro'
  and r->>'webhook_detalhe' like 'A Chave de API não tem a permissão "webhooks:write".%' and (tw_c()).webhook_id = 'WH-1'
  and not exists(select 1 from net.pedidos where metodo = 'DELETE'), r)
  from (select to_aviso(403, '{"error":"Secret key scope does not allow this route","scope":"webhooks:write","type":"credential.scope.denied"}') r) x;
select tt('wa_salvar', '{"configurar_aviso":true}');
select chk('omni: Omni instável ao criar o aviso: pede para tentar de novo',
  r->>'webhook_detalhe' = 'A Omni está instável agora. Toque em "Configurar aviso na Omni" de novo daqui a pouco.', r)
  from (select to_aviso(503, '{"error":"Service Unavailable"}') r) x;
select tt('wa_salvar', '{"configurar_aviso":true}');
update ag_wa_config set webhook_pedido_em = now() - interval '3 minutes' where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
select chk('omni: Omni não respondeu ao pedido do aviso em 2 minutos', r->>'webhook_status' = 'erro'
  and r->>'webhook_detalhe' like 'A Omni não respondeu.%' and not (r->>'configurando_aviso')::boolean, r)
  from (select tt('wa_conexao') r) x;
select tt('wa_salvar', '{"configurar_aviso":true}');
select chk('omni: resposta sem id válido não grava o aviso', r->>'webhook_status' = 'erro' and (tw_c()).webhook_id = 'WH-1', r)
  from (select to_aviso(201, '{"id":"../../outro"}') r) x;
-- nova chave do endereço: o sistema refaz o aviso sozinho e só apaga o antigo depois que o novo existe
select chk('omni: nova chave refaz o aviso', r->>'aviso' = 'ok', r) from (select tt('wa_salvar', '{"nova_chave":true}') r) x;
select chk('omni: ... com a chave nova no endereço, sem apagar o antigo ainda',
  (p).body->>'url' like '%&k=' || (tw_c()).webhook_chave and not exists(select 1 from net.pedidos where metodo = 'DELETE'), to_jsonb(p))
  from (select to_ped('POST', 'https://api.omni.z-api.io/v1/channels/CANALOMNI1/webhooks') p) x;
select to_aviso(201, '{"id":"WH-2"}');
select chk('omni: ... criado o novo, o antigo é apagado na Omni', (tw_c()).webhook_id = 'WH-2'
  and (d).headers->>'Authorization' = 'Bearer sk_teste_omni_0001', to_jsonb(d))
  from (select to_ped('DELETE', 'https://api.omni.z-api.io/v1/channels/CANALOMNI1/webhooks/WH-1') d) x;
-- outro canal: o aviso do canal antigo é apagado com os dados antigos e o canal novo ganha o seu
select chk('omni: trocar de canal', r->>'aviso' = 'ok', r) from (select tt('wa_salvar', '{"instancia":"CANALOMNI2"}') r) x;
select chk('omni: ... apaga o aviso do canal antigo, pede o do canal novo e confere o status do canal novo',
  (to_ped('DELETE', 'https://api.omni.z-api.io/v1/channels/CANALOMNI1/webhooks/WH-2')).id is not null
  and (to_ped('POST', 'https://api.omni.z-api.io/v1/channels/CANALOMNI2/webhooks')).id = (tw_c()).webhook_req
  and (to_ped('GET', 'https://api.omni.z-api.io/v1/channels/CANALOMNI2/zapi/status')).id = (tw_c()).status_req
  and (tw_c()).webhook_id is null and (tw_c()).status_conexao = 'desconhecido', to_jsonb(tw_c()));
select to_aviso(201, '{"id":"WH-3"}');
select chk('omni: ... aviso do canal novo criado', (tw_c()).webhook_id = 'WH-3' and (tw_c()).webhook_status = 'ok');
select chk('omni: aviso do canal antigo é ignorado', (tw_rec('{"type":"DisconnectedCallback","instanceId":"CANALOMNI1"}')->>'ok')::boolean
  and (tw_c()).status_conexao = 'desconhecido');
select chk('omni: apagar a conexão', (tt('wa_salvar', '{"limpar_conexao":true}')->>'ok')::boolean);
select chk('omni: ... também apaga o aviso na Omni', (d).id is not null and (d).headers->>'Authorization' = 'Bearer sk_teste_omni_0001'
  and (c).webhook_id is null and (c).webhook_status is null and (c).instancia is null and (c).client_token is null and not (c).ligado,
  jsonb_build_object('d', to_jsonb(d), 'c', to_jsonb(c)))
  from (select to_ped('DELETE', 'https://api.omni.z-api.io/v1/channels/CANALOMNI2/webhooks/WH-3') d, tw_c() c) x;

-- ---------------------------------------------------------------- 8) trocar de provedor
select chk('omni: voltar para a Z-API normal', (tt('wa_salvar', jsonb_build_object('provedor', 'zapi', 'instancia', 'INSTZAPI9',
  'token', 'TOKZAPI9', 'client_token', 'CTZAPI9'))->>'ok')::boolean);
select chk('omni: Z-API normal continua com o endereço e o Client-Token de sempre', (tw_c()).provedor = 'zapi'
  and (p).id = (tw_c()).status_req and (p).headers->>'Client-Token' = 'CTZAPI9' and not ((p).headers ? 'Authorization'), to_jsonb(p))
  from (select to_ped('GET', 'https://api.z-api.io/instances/INSTZAPI9/token/TOKZAPI9/status') p) x;
select chk('omni: na Z-API normal não existe "Configurar aviso na Omni"',
  tt('wa_salvar', '{"configurar_aviso":true}')->>'motivo' = 'provedor');
select chk('omni: trocar de provedor', (tt('wa_salvar', '{"provedor":"omni"}')->>'ok')::boolean);
select chk('omni: ... apaga os dados do outro provedor', (c).provedor = 'omni' and (c).instancia is null and (c).token is null
  and (c).client_token is null, to_jsonb(c)) from (select tw_c() c) x;

-- ---------------------------------------------------------------- 9) permissões
select chk('omni: o público e quem entra pelo login não chamam as funções novas',
  not exists(select 1 from unnest(array['ag_wa_prov_nome(text)', 'ag_wa_url(ag_wa_config,text)', 'ag_wa_omni_api(ag_wa_config,text)',
      'ag_wa_headers(ag_wa_config)', 'ag_wa_omni_erro(integer,text)', 'ag_wa_aviso_url(ag_wa_config)',
      'ag_wa_aviso_apagar(ag_wa_config)', 'ag_wa_aviso_ler(uuid)', 'ag_wa_aviso_criar(uuid)',
      'ag_wa_rec_entrega(ag_wa_config,jsonb)', 'ag_x_wa_salvar(uuid,jsonb)', 'ag_wa_receber(uuid,text,jsonb)']) f,
      unnest(array['anon', 'authenticated']) r
    where has_function_privilege(r, f, 'execute')));
select chk('omni: só a função do webhook (service_role) chama ag_wa_receber',
  has_function_privilege('service_role', 'ag_wa_receber(uuid,text,jsonb)', 'execute'));
select chk('omni: o público não lê a configuração (nem a Chave de API)',
  not has_table_privilege('anon', 'ag_wa_config', 'select') and not has_table_privilege('authenticated', 'ag_wa_config', 'select'));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
