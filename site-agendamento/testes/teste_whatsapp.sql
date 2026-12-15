\set QUIET on
-- ===== WhatsApp automático (012 e 013): fila, envio, respostas, cobrança e permissões =====
-- Cada passo é uma transação separada, como no painel e no site de verdade.
-- O pg_net aqui é de mentira (stub.sql): o pedido fica em net.pedidos e a
-- resposta da Z-API é escrita à mão em net._http_response.
-- Telefones de teste: 1190000030x (nenhum outro teste usa).
truncate res;
create or replace function bid(n text) returns uuid language sql as $$ select id from ag_barbeiros where nome = n $$;
create or replace function sid(n text) returns uuid language sql as $$ select id from ag_servicos where nome = n $$;
-- terça-feira daqui a 3 semanas (longe das datas dos outros testes); k soma dias
create or replace function tw_dia(k int default 0) returns date language sql as
$$ select ag_hoje() + 21 + ((2 - extract(dow from ag_hoje() + 21)::int + 7) % 7) + k $$;
create temp table wv(k text primary key, id uuid);
create or replace function tw(p text) returns uuid language sql as $$ select wv.id from wv where wv.k = p $$;
create or replace function tw_ag(p_nome text, p_tel text, p_barb text, p_data date, p_ini text, p_extra jsonb default '{}')
returns jsonb language sql as
$$ select tt('agendar', jsonb_build_object('barbeiro_id', bid(p_barb), 'data', p_data, 'inicio', p_ini,
     'servicos', jsonb_build_array(sid('Corte de cabelo')), 'cliente_nome', p_nome, 'cliente_telefone', p_tel) || p_extra) $$;
create or replace function tw_msg(p_ag uuid, p_tipo text) returns ag_wa_saida language sql as
$$ select * from ag_wa_saida where ref_id = p_ag and tipo = p_tipo order by id desc limit 1 $$;
create or replace function tw_u(p_unico text) returns ag_wa_saida language sql as
$$ select * from ag_wa_saida where unico = p_unico order by id desc limit 1 $$;
create or replace function tw_ent(p_msg text) returns ag_wa_entrada language sql as
$$ select * from ag_wa_entrada where msg_id = p_msg $$;
create or replace function tw_k(p_chave text) returns ag_wa_contatos language sql as
$$ select * from ag_wa_contatos where chave = p_chave $$;
create or replace function tw_c() returns ag_wa_config language sql as
$$ select * from ag_wa_config where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7' $$;
create or replace function tw_post() returns net.pedidos language sql as
$$ select * from net.pedidos where metodo = 'POST' order by id desc limit 1 $$;
create or replace function tw_ja(p_id bigint) returns void language sql as
$$ update ag_wa_saida set enviar_em = now() - interval '1 second' where id = p_id;
   update ag_wa_config set proximo_envio_em = null where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7' $$;
create or replace function tw_resp(p_id bigint, p_code int, p_body text, p_timeout boolean default false) returns void language sql as
$$ insert into net._http_response(id, status_code, content, timed_out)
   select req_id, p_code, p_body, p_timeout from ag_wa_saida where id = p_id $$;
-- só essa mensagem pode sair agora (as outras que já podiam sair esperam). Devolve o status.
create or replace function tw_so(p_id bigint) returns text language plpgsql as $$
declare v_outros bigint[];
begin
  with u as (update ag_wa_saida set enviar_em = enviar_em + interval '100 years'
              where status = 'pendente' and enviar_em <= now() and id <> p_id returning id)
  select array_agg(id) into v_outros from u;
  perform tw_ja(p_id);
  perform ag_wa_tick();
  update ag_wa_saida set enviar_em = enviar_em - interval '100 years' where id = any(v_outros);
  return (select status from ag_wa_saida where id = p_id);
end $$;
-- só essa mensagem pode sair agora; a Z-API responde 200 com o id dela. Devolve o status final.
create or replace function tw_sai(p_id bigint, p_msg text) returns text language plpgsql as $$
declare v_outros bigint[];
begin
  with u as (update ag_wa_saida set enviar_em = enviar_em + interval '100 years'
              where status = 'pendente' and enviar_em <= now() and id <> p_id returning id)
  select array_agg(id) into v_outros from u;
  perform tw_ja(p_id);
  perform ag_wa_tick();
  if (select status from ag_wa_saida where id = p_id) = 'enviando' then
    perform tw_resp(p_id, 200, jsonb_build_object('zaapId', 'Z' || p_msg, 'messageId', p_msg, 'id', p_msg)::text);
    perform ag_wa_tick();
  end if;
  update ag_wa_saida set enviar_em = enviar_em - interval '100 years' where id = any(v_outros);
  return (select status || case when status = 'enviado' then '' else ': ' || coalesce(motivo, '') end
            from ag_wa_saida where id = p_id);
end $$;
create or replace function tw_rec(p jsonb) returns jsonb language sql as
$$ select ag_wa_receber('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', (tw_c()).webhook_chave, p) $$;
create or replace function tw_in(p_fone text, p_txt text, p_msg text, p_ref text default null, p_extra jsonb default '{}')
returns jsonb language sql as
$$ select tw_rec(jsonb_build_object('type', 'ReceivedCallback', 'instanceId', 'INST123', 'phone', p_fone, 'fromMe', false,
     'isGroup', false, 'messageId', p_msg, 'senderName', 'Cliente Zap', 'text', jsonb_build_object('message', p_txt))
     || case when p_ref is null then '{}'::jsonb else jsonb_build_object('referenceMessageId', p_ref) end || p_extra) $$;

-- ---------------------------------------------------------------- 0) instalado
select chk('wa: instalado desligado, em modo de teste, sem conexão', not (c).ligado and (c).modo_teste and (c).instancia is null
  and (c).token is null and (c).site_url = 'https://demoi-agendamento.vercel.app' and length((c).webhook_chave) = 64, to_jsonb(c))
  from (select tw_c() c) x;
select chk('wa: aviso do site desligado', not (select wa_aviso_site from ag_config where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'));
select chk('wa: sem pg_cron, ag_wa_cron não quebra', ag_wa_cron() = 'sem_cron');

-- ---------------------------------------------------------------- 1) permissões
select chk('wa: anon/authenticated não executam nada do WhatsApp',
  not exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and (p.proname like 'ag\_wa\_%' or p.proname like 'ag\_x\_wa%')
                and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))),
  (select jsonb_agg(p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'ag\_wa\_%' or p.proname like 'ag\_x\_wa%')
      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))));
select chk('wa: só a função do webhook (service_role) chama ag_wa_receber',
  has_function_privilege('service_role', 'ag_wa_receber(uuid,text,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_wa_receber(uuid,text,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_wa_tick()', 'execute')
  and not has_function_privilege('anon', 'ag_x_wa_salvar(uuid,jsonb)', 'execute'));
select chk('wa: tabelas do WhatsApp fechadas para o público',
  not has_table_privilege('anon', 'ag_wa_config', 'select') and not has_table_privilege('authenticated', 'ag_wa_config', 'select')
  and not has_table_privilege('anon', 'ag_wa_saida', 'select') and not has_table_privilege('anon', 'ag_wa_saida', 'insert')
  and not has_table_privilege('anon', 'ag_wa_contatos', 'select') and not has_table_privilege('anon', 'ag_wa_entrada', 'select')
  and not has_table_privilege('authenticated', 'ag_wa_entrada', 'select'));
select chk('wa: o site lê só o aviso (wa_aviso_site) e o painel continua público pela senha',
  has_column_privilege('anon', 'ag_config', 'wa_aviso_site', 'select')
  and has_function_privilege('anon', 'ag_adm(uuid,text,text,jsonb)', 'execute'));

-- ---------------------------------------------------------------- 2) desligado: nada entra na fila
insert into wv select 'off', (tw_ag('Zap Desligado', '11900000302', 'Rangel', tw_dia(0), '09:00')->'criados'->0->>'id')::uuid;
select chk('wa: desligado, agendar não põe nada na fila', tw('off') is not null
  and not exists(select 1 from ag_wa_saida where ref_id = tw('off')));

-- ---------------------------------------------------------------- 3) salvar: o que é recusado
select chk('wa: ligar sem conexão é recusado', tt('wa_salvar', '{"ligado":true}')->>'motivo' = 'sem_conexao');
select chk('wa: instância inválida', tt('wa_salvar', '{"instancia":"ab"}')->>'motivo' = 'instancia');
select chk('wa: token inválido', tt('wa_salvar', '{"instancia":"INST123","token":"tok en!"}')->>'motivo' = 'token');
select chk('wa: client-token inválido', tt('wa_salvar', '{"client_token":"x/y-zzz"}')->>'motivo' = 'client_token');
select chk('wa: telefone de teste inválido', tt('wa_salvar', '{"teste_telefones":["123"]}')->>'motivo' = 'telefone_teste');
select chk('wa: janela invertida', tt('wa_salvar', '{"janela_ini":"20:00","janela_fim":"08:00"}')->>'motivo' = 'janela');
select chk('wa: link do site inválido', tt('wa_salvar', '{"site_url":"javascript:alert(1)"}')->>'motivo' = 'link');
select chk('wa: texto longo demais', tt('wa_salvar', jsonb_build_object('textos', jsonb_build_object('confirmacao', repeat('a', 1001))))->>'motivo' = 'texto_longo');
select chk('wa: nada gravado nos recusados', (c).instancia is null and (c).token is null and (c).janela_ini = '08:00'
  and (c).textos = '{}' and not (c).ligado, to_jsonb(c)) from (select tw_c() c) x;

-- ---------------------------------------------------------------- 4) conectar e ligar (em modo de teste)
select chk('wa: salvar conexão, números de teste e ligar', (r->>'ok')::boolean, r) from (select tt('wa_salvar', jsonb_build_object(
  'instancia', 'INST123', 'token', 'TOK456', 'client_token', 'CT7890',
  'teste_telefones', jsonb_build_array('(11) 90000-0301', '11900000304', '11900000305', '11900000306', '5511900000303'),
  'janela_ini', '00:00', 'janela_fim', '23:59:59', 'ligado', true)) r) x;
-- a cobrança do clube só roda quando o teste pedir
update ag_wa_config set cobranca_rodou = ag_hoje() where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
select chk('wa: ao conectar pergunta o status à Z-API (com Client-Token)', (p).metodo = 'GET'
  and (p).url = 'https://api.z-api.io/instances/INST123/token/TOK456/status' and (p).headers->>'Client-Token' = 'CT7890', to_jsonb(p))
  from (select (select p from net.pedidos p order by id desc limit 1) p) x;
select chk('wa: ligado, em modo de teste, conexão a conferir', (c).ligado and (c).modo_teste and (c).status_conexao = 'desconhecido'
  and (c).status_req is not null and cardinality((c).teste_telefones) = 5
  and (c).teste_telefones @> array['11900000301','11900000304','5511900000303'], to_jsonb(c)) from (select tw_c() c) x;
select chk('wa: em modo de teste o site não mostra o aviso', not (select wa_aviso_site from ag_config where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'));
select chk('wa: o painel nunca recebe o token nem o Client-Token', r->'config'->>'token_fim' = 'K456'
  and r->'config'->>'client_token_fim' = '7890' and (r->'config'->>'tem_token')::boolean
  and position('TOK456' in r::text) = 0 and position('CT7890' in r::text) = 0, r->'config') from (select tt('wa') r) x;
select chk('wa: ligar programa os lembretes de quem já estava marcado (sem confirmação)',
  exists(select 1 from ag_wa_saida where ref_id = tw('off') and tipo = 'lembrete_vespera' and status = 'pendente')
  and exists(select 1 from ag_wa_saida where ref_id = tw('off') and tipo = 'lembrete_dia' and status = 'pendente')
  and not exists(select 1 from ag_wa_saida where ref_id = tw('off') and tipo = 'confirmacao'));
insert into net._http_response(id, status_code, content)
  select (tw_c()).status_req, 200, '{"connected":true,"error":null,"smartphoneConnected":true}';
select chk('wa: resposta da Z-API = conectado', r->>'status_conexao' = 'conectado' and not (r->>'conferindo')::boolean, r)
  from (select tt('wa_conexao') r) x;

-- ---------------------------------------------------------------- 5) agendou: confirmação + 2 lembretes
insert into wv select 'a1', (tw_ag('João Zap', '11900000301', 'Rangel', tw_dia(0), '16:00')->'criados'->0->>'id')::uuid;
select chk('wa: agendar põe a confirmação e os 2 lembretes na fila',
  (select count(*) from ag_wa_saida where ref_id = tw('a1') and status = 'pendente') = 3
  and (tw_msg(tw('a1'), 'confirmacao')).unico = 'conf:' || tw('a1')
  and (tw_msg(tw('a1'), 'confirmacao')).enviar_em between now() and now() + interval '61 seconds'
  and (tw_msg(tw('a1'), 'confirmacao')).validade = ((tw_dia(0) + time '16:00') at time zone 'America/Sao_Paulo') - interval '30 minutes'
  and (tw_msg(tw('a1'), 'lembrete_vespera')).enviar_em = ((tw_dia(-1) + time '18:00') at time zone 'America/Sao_Paulo')
  and (tw_msg(tw('a1'), 'lembrete_dia')).enviar_em = ((tw_dia(0) + time '14:00') at time zone 'America/Sao_Paulo')
  and (tw_msg(tw('a1'), 'confirmacao')).telefone = '5511900000301' and (tw_msg(tw('a1'), 'confirmacao')).chave = '1100000301',
  (select jsonb_agg(jsonb_build_object('t', tipo, 'e', enviar_em, 'v', validade, 'u', unico)) from ag_wa_saida where ref_id = tw('a1')));
select tw_so((tw_msg(tw('a1'), 'confirmacao')).id);
select chk('wa: a rodada manda a confirmação pela Z-API', (s).status = 'enviando' and (s).req_id = (p).id and (s).tentativas = 1
  and (p).url = 'https://api.z-api.io/instances/INST123/token/TOK456/send-text' and (p).headers->>'Client-Token' = 'CT7890'
  and (p).body->>'phone' = '5511900000301' and (p).body->>'message' = (s).texto and ((p).body->>'delayTyping')::int between 1 and 4,
  jsonb_build_object('s', to_jsonb(s), 'p', to_jsonb(p))) from (select tw_msg(tw('a1'), 'confirmacao') s, tw_post() p) x;
select chk('wa: texto da confirmação', (s).texto like 'Olá, João! Seu horário na Demôi Barbearia está confirmado: terça-feira, __/__, às 16:00, com Rangel (Corte de cabelo).'
  || E'\n\n' || 'Se precisar mudar, responda 2. Para não receber estas mensagens, responda SAIR.', to_jsonb((s).texto))
  from (select tw_msg(tw('a1'), 'confirmacao') s) x;
select chk('wa: espera o intervalo até a próxima (40 s com variação)',
  (tw_c()).proximo_envio_em between now() + interval '20 seconds' and now() + interval '61 seconds', to_jsonb(tw_c()));
select tw_resp((tw_msg(tw('a1'), 'confirmacao')).id, 200, '{"zaapId":"ZA1","messageId":"MSG-A1","id":"MSG-A1"}');
select ag_wa_tick();
select chk('wa: Z-API respondeu 200 → enviada, com o id da mensagem', (s).status = 'enviado' and (s).msg_id = 'MSG-A1'
  and (s).erro is null, to_jsonb(s)) from (select tw_msg(tw('a1'), 'confirmacao') s) x;

-- intervalo: a próxima espera
insert into wv select 'a2', (tw_ag('João Zap', '11900000301', 'Rangel', tw_dia(1), '16:00')->'criados'->0->>'id')::uuid;
update ag_wa_saida set enviar_em = now() - interval '1 second' where id = (tw_msg(tw('a2'), 'confirmacao')).id;
select ag_wa_tick();
select chk('wa: dentro do intervalo a próxima espera', (tw_msg(tw('a2'), 'confirmacao')).status = 'pendente');
select chk('wa: passou o intervalo, sai', tw_sai((tw_msg(tw('a2'), 'confirmacao')).id, 'MSG-A2') = 'enviado');

-- modo de teste: número que não é de teste fica de fora, sem gastar o intervalo
insert into wv select 'f1', (tw_ag('Maria Fora', '11900000302', 'Saulo', tw_dia(0), '16:00')->'criados'->0->>'id')::uuid;
update ag_wa_config set proximo_envio_em = now() + interval '1 hour' where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
update ag_wa_saida set enviar_em = now() - interval '1 second' where id = (tw_msg(tw('f1'), 'confirmacao')).id;
select ag_wa_tick();
select chk('wa: modo de teste não manda para quem não é número de teste (e não gasta o intervalo)',
  (s).status = 'pulado' and (s).motivo = 'modo de teste' and not exists(select 1 from net.pedidos where body->>'phone' = '5511900000302'),
  to_jsonb(s)) from (select tw_msg(tw('f1'), 'confirmacao') s) x;
update ag_wa_config set proximo_envio_em = null where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';

-- agendamento pelo site também entra na fila
select chk('wa: site: agendou', (ag_agendar('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', bid('Saulo'),
  ag_hoje() + 10 + ((3 - extract(dow from ag_hoje() + 10)::int + 7) % 7), '11:00', 'Site Zap', '11900000306', sid('Corte de cabelo'), null)->>'ok')::boolean);
select chk('wa: site: confirmação na fila', exists(select 1 from ag_wa_saida s join ag_agendamentos a on a.id = s.ref_id
  where a.cliente_nome = 'Site Zap' and s.tipo = 'confirmacao' and s.status = 'pendente'));
select tt('wa_msg_cancelar', jsonb_build_object('id', (select s.id from ag_wa_saida s join ag_agendamentos a on a.id = s.ref_id
  where a.cliente_nome = 'Site Zap' and s.tipo = 'confirmacao' and s.status = 'pendente')));

-- ---------------------------------------------------------------- 6) entregue / lida
select chk('wa: aviso com a chave errada é recusado', (ag_wa_receber('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', 'errada',
  '{"type":"MessageStatusCallback","status":"READ","ids":["MSG-A1"]}')->>'ok')::boolean = false);
select chk('wa: ... e não mudou nada', (tw_msg(tw('a1'), 'confirmacao')).status = 'enviado');
select tw_rec('{"type":"MessageStatusCallback","status":"RECEIVED","ids":["MSG-A1"],"instanceId":"INST123"}');
select chk('wa: entregue', (tw_msg(tw('a1'), 'confirmacao')).status = 'entregue');
select tw_rec('{"type":"MessageStatusCallback","status":"READ","ids":["MSG-A1"],"instanceId":"inst123"}');
select chk('wa: lida', (tw_msg(tw('a1'), 'confirmacao')).status = 'lido');
select tw_rec('[{"type":"MessageStatusCallback","status":"RECEIVED","ids":["MSG-A1"],"instanceId":"INST123"}]');
select chk('wa: status não volta para trás', (tw_msg(tw('a1'), 'confirmacao')).status = 'lido');
select tw_rec('{"type":"MessageStatusCallback","status":"READ","ids":["MSG-A2"],"instanceId":"OUTRA999"}');
select chk('wa: aviso de outra instância é ignorado', (tw_msg(tw('a2'), 'confirmacao')).status = 'enviado');
select chk('wa: aviso estranho não quebra', (tw_rec('[1, "x", {"type":"Outro"}, null, {"type":"MessageStatusCallback"}]')->>'ok')::boolean);

-- ---------------------------------------------------------------- 7) respostas do cliente
select tw_in('5511900000301', 'Sim', 'IN-1', 'MSG-A1');
select chk('wa: "Sim" citando a confirmação = confirmou', (e).comando = 'confirmar' and (e).resultado = 'confirmado'
  and (e).agendamento_id = tw('a1') and (e).visto and (e).chave = '1100000301', to_jsonb(e)) from (select tw_ent('IN-1') e) x;
select chk('wa: responde sozinho ao 1', (s).texto like 'Obrigado, João! Te esperamos terça-feira, __/__, às 16:00.'
  and (s).status = 'pendente' and (s).ref_id = tw('a1') and (s).tipo = 'resposta', to_jsonb(s)) from (select tw_u('resp:IN-1') s) x;
select chk('wa: a resposta sai', tw_sai((tw_u('resp:IN-1')).id, 'MSG-R1') = 'enviado');
select chk('wa: agenda do dia mostra quem confirmou', (r->'itens'->(tw('a1')::text)->>'confirmou')::boolean, r)
  from (select tt('wa_dia', jsonb_build_object('data', tw_dia(0))) r) x;
select tw_in('5511900000301', 'Sim', 'IN-1', 'MSG-A1');
select chk('wa: aviso repetido (mesmo id) não duplica', (select count(*) from ag_wa_entrada where msg_id = 'IN-1') = 1
  and (select count(*) from ag_wa_saida where unico = 'resp:IN-1') = 1);

select tw_in('5511900000301', 'Oi, posso levar meu filho junto?', 'IN-X1');
select tw_in('5511900000301', '1', 'IN-X2', null, '{"isGroup":true}');
select tw_in('5511900000301', '3', 'IN-X3', null, '{"fromMe":true}');
select tw_in('5511900000301', '3 pessoas vao comigo', 'IN-X4');
select tw_in('5511900000301', '1', 'IN-X5', 'MSG-A1', '{"isStatusReply":true}');
select chk('wa: conversa normal, grupo, mensagem nossa, status e "3 pessoas" não são gravados nem respondidos',
  not exists(select 1 from ag_wa_entrada where msg_id like 'IN-X%') and not exists(select 1 from ag_wa_saida where unico like 'resp:IN-X%'));
select chk('wa: comandos', ag_wa_comando('1') = 'confirmar' and ag_wa_comando(' OK ') = 'confirmar' and ag_wa_comando('1 obrigado') = 'confirmar'
  and ag_wa_comando('Remarcar!') = 'remarcar' and ag_wa_comando('2') = 'remarcar' and ag_wa_comando('Quero desmarcar') = 'cancelar'
  and ag_wa_comando('3') = 'cancelar' and ag_wa_comando('3 horas') is null and ag_wa_comando('2 15') is null
  and ag_wa_comando('Não quero receber') = 'sair' and ag_wa_comando('PARE') = 'sair' and ag_wa_comando('voltar') = 'voltar'
  and ag_wa_comando('ok obrigado pela mensagem') is null and ag_wa_comando('👍') is null);

-- "2" sem citar: vale a última mensagem automática (a2)
select tw_in('5511900000301', '2', 'IN-2');
select chk('wa: "2" sem citar = última mensagem automática e avisa a equipe', (e).comando = 'remarcar' and (e).resultado = 'avisado'
  and (e).agendamento_id = tw('a2') and not (e).visto, to_jsonb(e)) from (select tw_ent('IN-2') e) x;
select chk('wa: notificação "Cliente quer remarcar"', (n).tipo = 'whatsapp' and (n).titulo = 'Cliente quer remarcar' and (n).ref_id = tw('a2')
  and (n).texto like 'João Zap · Rangel · qua __/__ às 16:00 · respondeu 2 no WhatsApp', to_jsonb(n))
  from (select (select n from ag_notificacoes n order by id desc limit 1) n) x;
select chk('wa: responde ao 2', (tw_u('resp:IN-2')).texto = 'Combinado, João! Já avisamos a equipe, que vai te chamar aqui para combinar o novo horário.',
  to_jsonb(tw_u('resp:IN-2')));
select chk('wa: resposta ao 2 sai', tw_sai((tw_u('resp:IN-2')).id, 'MSG-R2') = 'enviado');
select chk('wa: agenda mostra o pedido de remarcar', r->'itens'->(tw('a2')::text)->>'pedido' = 'remarcar', r)
  from (select tt('wa_dia', jsonb_build_object('data', tw_dia(1))) r) x;
select chk('wa: marcar como visto', (tt('wa_resposta_vista', jsonb_build_object('agendamento_id', tw('a2')))->>'ok')::boolean);
select chk('wa: visto some da agenda', (tw_ent('IN-2')).visto and (r->'itens'->(tw('a2')::text)->>'pedido') is null, r)
  from (select tt('wa_dia', jsonb_build_object('data', tw_dia(1))) r) x;

-- "desmarcar" com o desmarcar sozinho DESLIGADO: só avisa a equipe
select tw_in('5511900000301', 'desmarcar', 'IN-3', 'MSG-A1');
select chk('wa: "desmarcar" só avisa a equipe (desmarcar sozinho desligado)', (e).comando = 'cancelar' and (e).resultado = 'avisado'
  and (e).agendamento_id = tw('a1') and (select status from ag_agendamentos where id = tw('a1')) = 'confirmado', to_jsonb(e))
  from (select tw_ent('IN-3') e) x;
select chk('wa: notificação "Cliente pediu para desmarcar"', exists(select 1 from ag_notificacoes where tipo = 'whatsapp'
  and titulo = 'Cliente pediu para desmarcar' and ref_id = tw('a1')));
select chk('wa: responde que a equipe foi avisada', (tw_u('resp:IN-3')).texto like 'Recebemos, João! Já avisamos a equipe para desmarcar seu horário de terça-feira, __/__, às 16:00.',
  to_jsonb((tw_u('resp:IN-3')).texto));
select chk('wa: resposta ao 3 sai', tw_sai((tw_u('resp:IN-3')).id, 'MSG-R3') = 'enviado');
select chk('wa: mensagem citada de outro número não vale', (tw_in('5511900000304', '3', 'IN-X6', 'MSG-A1')->>'ok')::boolean
  and (tw_ent('IN-X6')).id is null);

-- ---------------------------------------------------------------- 8) mudou o horário
select chk('wa: remarcar a1 de 16:00 para 16:30', (tt('remarcar', jsonb_build_object('id', tw('a1'), 'inicio', '16:30'))->>'ok')::boolean);
select chk('wa: cliente já sabia do horário → aviso "remarcado" em 2 min e lembretes refeitos',
  (tw_msg(tw('a1'), 'remarcado')).status = 'pendente' and (tw_msg(tw('a1'), 'remarcado')).ref_txt = tw_dia(0)::text || ' 16:30'
  and (tw_msg(tw('a1'), 'remarcado')).enviar_em between now() + interval '90 seconds' and now() + interval '121 seconds'
  and (select count(*) from ag_wa_saida where ref_id = tw('a1') and tipo like 'lembrete%' and status = 'cancelado' and motivo = 'horário mudou') = 2
  and (select count(*) from ag_wa_saida where ref_id = tw('a1') and tipo like 'lembrete%' and status = 'pendente'
         and ref_txt = tw_dia(0)::text || ' 16:30') = 2,
  (select jsonb_agg(jsonb_build_object('t', tipo, 's', status, 'r', ref_txt, 'm', motivo)) from ag_wa_saida where ref_id = tw('a1')));
select chk('wa: aviso de remarcado sai', tw_sai((tw_msg(tw('a1'), 'remarcado')).id, 'MSG-A1B') = 'enviado');
select chk('wa: texto do remarcado', (tw_msg(tw('a1'), 'remarcado')).texto like
  'Oi, João! Seu horário na Demôi Barbearia mudou para terça-feira, __/__, às 16:30, com Rangel. Qualquer dúvida, é só responder aqui.',
  to_jsonb((tw_msg(tw('a1'), 'remarcado')).texto));

insert into wv select 'a5', (tw_ag('João Zap', '11900000301', 'Saulo', tw_dia(2), '10:00')->'criados'->0->>'id')::uuid;
select chk('wa: remarcar a5 antes da confirmação sair', (tt('remarcar', jsonb_build_object('id', tw('a5'), 'inicio', '11:00'))->>'ok')::boolean);
select chk('wa: confirmação antiga cancelada, nova já com o horário novo, sem "remarcado"',
  exists(select 1 from ag_wa_saida where ref_id = tw('a5') and tipo = 'confirmacao' and status = 'cancelado' and motivo = 'horário mudou')
  and exists(select 1 from ag_wa_saida where ref_id = tw('a5') and tipo = 'confirmacao' and status = 'pendente'
               and unico = 'conf:' || tw('a5') || ':' || tw_dia(2)::text || ' 11:00')
  and not exists(select 1 from ag_wa_saida where ref_id = tw('a5') and tipo = 'remarcado'),
  (select jsonb_agg(jsonb_build_object('t', tipo, 's', status, 'u', unico)) from ag_wa_saida where ref_id = tw('a5')));
select chk('wa: cancelar a5', (tt('status', jsonb_build_object('id', tw('a5'), 'status', 'cancelado'))->>'ok')::boolean);
select chk('wa: desmarcado logo depois de marcar (nada saiu) não manda aviso',
  not exists(select 1 from ag_wa_saida where ref_id = tw('a5') and tipo = 'cancelado')
  and not exists(select 1 from ag_wa_saida where ref_id = tw('a5') and status = 'pendente'));

-- ---------------------------------------------------------------- 9) desmarcado e "Desfazer"
select chk('wa: cancelar a1 pelo painel', (tt('status', jsonb_build_object('id', tw('a1'), 'status', 'cancelado'))->>'ok')::boolean);
select chk('wa: aviso "desmarcado" em 2 min e nada mais pendente',
  (tw_msg(tw('a1'), 'cancelado')).status = 'pendente' and (tw_msg(tw('a1'), 'cancelado')).enviar_em > now() + interval '90 seconds'
  and not exists(select 1 from ag_wa_saida where ref_id = tw('a1') and tipo <> 'cancelado' and status = 'pendente'));
select chk('wa: desfazer', (tt('status', jsonb_build_object('id', tw('a1'), 'status', 'confirmado'))->>'ok')::boolean);
select chk('wa: desfazer antes de sair cancela o aviso e refaz os lembretes',
  (tw_msg(tw('a1'), 'cancelado')).status = 'cancelado' and (tw_msg(tw('a1'), 'cancelado')).motivo = 'o horário voltou'
  and (select count(*) from ag_wa_saida where ref_id = tw('a1') and tipo like 'lembrete%' and status = 'pendente') = 2
  and not exists(select 1 from ag_wa_saida where ref_id = tw('a1') and tipo = 'confirmacao' and status = 'pendente'));
select tt('status', jsonb_build_object('id', tw('a1'), 'status', 'cancelado'));
select chk('wa: aviso de desmarcado sai', tw_sai((tw_msg(tw('a1'), 'cancelado')).id, 'MSG-A1C') = 'enviado');
select chk('wa: texto do desmarcado', (tw_msg(tw('a1'), 'cancelado')).texto =
  'Oi, João. Seu horário de terça-feira, ' || to_char(tw_dia(0), 'DD/MM') || ', às 16:30, com Rangel, foi desmarcado. Para marcar de novo: https://demoi-agendamento.vercel.app',
  to_jsonb((tw_msg(tw('a1'), 'cancelado')).texto));
select tt('status', jsonb_build_object('id', tw('a1'), 'status', 'confirmado'));
select chk('wa: voltou depois do aviso → confirma de novo', (tw_msg(tw('a1'), 'confirmacao')).status = 'pendente'
  and (tw_msg(tw('a1'), 'confirmacao')).unico like 'conf:' || tw('a1') || ':%');
select chk('wa: cancelar uma mensagem da fila pelo painel', (tt('wa_msg_cancelar', jsonb_build_object('id', (tw_msg(tw('a1'), 'confirmacao')).id))->>'ok')::boolean);
select chk('wa: ... ficou cancelada', (tw_msg(tw('a1'), 'confirmacao')).status = 'cancelado'
  and (tw_msg(tw('a1'), 'confirmacao')).motivo = 'cancelada no painel');
select chk('wa: cancelar mensagem que não está na fila', tt('wa_msg_cancelar', jsonb_build_object('id', (tw_msg(tw('a1'), 'confirmacao')).id))->>'motivo' = 'nao_encontrado');

-- ---------------------------------------------------------------- 10) "3" desmarca sozinho
select chk('wa: ligar "3 desmarca sozinho"', (tt('wa_salvar', '{"cancelar_resposta":true}')->>'ok')::boolean);
create temp table wcfg as select cancelar_antecedencia_min from ag_config where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
update ag_config set cancelar_antecedencia_min = 100000 where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
select tw_in('5511900000301', '3', 'IN-4', 'MSG-A2');
select chk('wa: "3" fora do prazo de cancelamento só avisa', (tw_ent('IN-4')).resultado = 'avisado'
  and (select status from ag_agendamentos where id = tw('a2')) = 'confirmado', to_jsonb(tw_ent('IN-4')));
update ag_config set cancelar_antecedencia_min = (select cancelar_antecedencia_min from wcfg) where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
select tt('wa_msg_cancelar', jsonb_build_object('id', (tw_u('resp:IN-4')).id));
select tw_in('5511900000301', '3', 'IN-4B');
select chk('wa: "3" sem citar com 2 horários marcados só avisa (não dá para saber qual)', (tw_ent('IN-4B')).resultado = 'avisado'
  and (tw_ent('IN-4B')).agendamento_id = tw('a1') and (select status from ag_agendamentos where id = tw('a1')) = 'confirmado'
  and (select status from ag_agendamentos where id = tw('a2')) = 'confirmado', to_jsonb(tw_ent('IN-4B')));
select tt('wa_msg_cancelar', jsonb_build_object('id', (tw_u('resp:IN-4B')).id));
select tw_in('5511900000301', '3', 'IN-5', 'MSG-A2');
select chk('wa: "3" desmarca', (tw_ent('IN-5')).resultado = 'cancelado' and (tw_ent('IN-5')).visto
  and (select status || '/' || cancelado_por from ag_agendamentos where id = tw('a2')) = 'cancelado/cliente', to_jsonb(tw_ent('IN-5')));
select chk('wa: desmarcado pelo "3" não manda o aviso de desmarcado (a resposta já avisa)',
  not exists(select 1 from ag_wa_saida where ref_id = tw('a2') and tipo = 'cancelado')
  and not exists(select 1 from ag_wa_saida where ref_id = tw('a2') and tipo like 'lembrete%' and status = 'pendente'));
select chk('wa: resposta "desmarcamos"', (tw_u('resp:IN-5')).texto = 'Pronto, João: desmarcamos seu horário de quarta-feira, '
  || to_char(tw_dia(1), 'DD/MM') || ', às 16:00. Quando quiser marcar de novo: https://demoi-agendamento.vercel.app', to_jsonb((tw_u('resp:IN-5')).texto));
select chk('wa: resposta ao 3 sai', tw_sai((tw_u('resp:IN-5')).id, 'MSG-R5') = 'enviado');
select chk('wa: equipe vê que o cliente desmarcou', exists(select 1 from ag_notificacoes where tipo = 'cancelado' and ref_id = tw('a2')
  and titulo = 'Cliente desmarcou'));
select tw_in('5511900000301', '3', 'IN-X7', 'MSG-A2');
select chk('wa: "3" de horário já desmarcado não faz nada', (tw_ent('IN-X7')).agendamento_id is null
  and not exists(select 1 from ag_wa_saida where unico = 'resp:IN-X7'));

-- limite de 8 mensagens por cliente no dia (João já recebeu 8 hoje)
select tw_in('5511900000301', '1', 'IN-10', 'MSG-A1B');
select chk('wa: "1" citando o aviso de remarcado confirma', (tw_ent('IN-10')).resultado = 'confirmado' and (tw_ent('IN-10')).agendamento_id = tw('a1'));
select chk('wa: limite de 8 mensagens por cliente no dia', tw_sai((tw_u('resp:IN-10')).id, 'X') = 'pulado: limite de 8 mensagens por cliente no dia');

-- ---------------------------------------------------------------- 11) SAIR / VOLTAR (e o LID do WhatsApp)
insert into wv select 'b1', (tw_ag('Pedro Zap', '11900000304', 'Saulo', tw_dia(0), '17:00')->'criados'->0->>'id')::uuid;
select chk('wa: confirmação de b1 sai', tw_sai((tw_msg(tw('b1'), 'confirmacao')).id, 'MSG-B1') = 'enviado');
select tw_in('5511900000304', 'SAIR', 'IN-6', null, '{"senderLid":"98765@lid"}');
select chk('wa: SAIR grava o contato (com o LID) e tira os lembretes', (k).sair and (k).lid = '98765@lid' and (k).telefone = '5511900000304'
  and (select count(*) from ag_wa_saida where ref_id = tw('b1') and status = 'pulado' and motivo = 'pediu SAIR') = 2
  and (tw_ent('IN-6')).resultado = 'sair' and (tw_ent('IN-6')).visto, to_jsonb(k)) from (select tw_k('1100000304') k) x;
select chk('wa: a resposta ao SAIR sai mesmo assim', (tw_u('resp:IN-6')).ignora_sair
  and (tw_u('resp:IN-6')).texto = 'Pronto! Você não vai mais receber nossas mensagens automáticas. Se mudar de ideia, responda VOLTAR.');
select chk('wa: ... e sai', tw_sai((tw_u('resp:IN-6')).id, 'MSG-R6') = 'enviado');
insert into wv select 'b2', (tw_ag('Pedro Zap', '11900000304', 'Saulo', tw_dia(1), '17:00')->'criados'->0->>'id')::uuid;
select chk('wa: quem pediu SAIR não recebe a confirmação', tw_sai((tw_msg(tw('b2'), 'confirmacao')).id, 'X') = 'pulado: pediu SAIR');
select chk('wa: painel lista quem saiu (telefone escondido)', exists(select 1 from jsonb_array_elements(r->'sair') e
  where e->>'chave' = '1100000304' and e->>'telefone' = '(11) •••••-0304'), r->'sair') from (select tt('wa') r) x;
select tw_in('98765@lid', 'Voltar', 'IN-7');
select chk('wa: VOLTAR só com o LID (sem número) acha o cliente', not (k).sair and (tw_ent('IN-7')).resultado = 'voltar'
  and (tw_ent('IN-7')).chave = '1100000304', to_jsonb(k)) from (select tw_k('1100000304') k) x;
select chk('wa: VOLTAR refaz os lembretes dos próximos horários',
  (select count(*) from ag_wa_saida where ref_id = tw('b1') and status = 'pendente' and tipo like 'lembrete%') = 2
  and (select count(*) from ag_wa_saida where ref_id = tw('b2') and status = 'pendente' and tipo like 'lembrete%') = 2);
select chk('wa: resposta ao VOLTAR', (tw_u('resp:IN-7')).texto = 'Pronto, Pedro! Você volta a receber a confirmação e os lembretes dos seus horários.'
  and (tw_u('resp:IN-7')).telefone = '5511900000304', to_jsonb(tw_u('resp:IN-7')));
select chk('wa: ... e sai', tw_sai((tw_u('resp:IN-7')).id, 'MSG-R7') = 'enviado');
select tw_in('11111@lid', 'SAIR', 'IN-8');
select tw_in('11111@lid', '1', 'IN-8B');
select chk('wa: modo de teste: SAIR de quem não conhecemos não é gravado (nem o nome); "1" também não',
  (tw_ent('IN-8')).id is null and (tw_ent('IN-8B')).id is null
  and not exists(select 1 from ag_wa_saida where unico in ('resp:IN-8','resp:IN-8B')));
select tw_in('5511900000302', '1', 'IN-9');
select chk('wa: "1" de quem não recebeu nada nosso não é gravado (nem o número)', (tw_ent('IN-9')).id is null
  and (tw_k('1100000302')).chave is null);
-- celular pessoal conectado para testar: as conversas pessoais ficam de fora
select tw_in('5511900000302', 'SAIR', 'IN-9S');
select tw_in('5511900000302', 'pare', 'IN-9P');
select chk('wa: modo de teste: SAIR/pare de número que não é de teste é ignorado (nada gravado, nada respondido)',
  (tw_ent('IN-9S')).id is null and (tw_ent('IN-9P')).id is null and (tw_k('1100000302')).chave is null
  and not exists(select 1 from ag_wa_saida where unico in ('resp:IN-9S','resp:IN-9P')));

-- ---------------------------------------------------------------- 12) falhas da Z-API
insert into wv select 'c1', (tw_ag('Ana Zap', '11900000305', 'Saulo', tw_dia(0), '18:00')->'criados'->0->>'id')::uuid;
select tw_so((tw_msg(tw('c1'), 'confirmacao')).id);
select tw_resp((tw_msg(tw('c1'), 'confirmacao')).id, 401, '{"error":"Invalid client-token"}');
select ag_wa_tick();
select chk('wa: 401 = falhou e a conexão fica com erro', (tw_msg(tw('c1'), 'confirmacao')).status = 'falhou'
  and (tw_msg(tw('c1'), 'confirmacao')).erro = 'Invalid client-token' and (tw_c()).status_conexao = 'erro', to_jsonb(tw_msg(tw('c1'), 'confirmacao')));
select chk('wa: aviso no painel "confira a conexão"', exists(select 1 from ag_notificacoes where tipo = 'whatsapp' and titulo = 'WhatsApp: confira a conexão'));
insert into wv select 'c2', (tw_ag('Ana Zap', '11900000305', 'Saulo', tw_dia(1), '18:00')->'criados'->0->>'id')::uuid;
select chk('wa: com a conexão com erro nada sai', tw_sai((tw_msg(tw('c2'), 'confirmacao')).id, 'X') = 'pendente: ');
select tw_rec('{"type":"ConnectedCallback","instanceId":"INST123","connected":true}');
select chk('wa: aviso "conectou" volta a conexão', (tw_c()).status_conexao = 'conectado');
select tw_so((tw_msg(tw('c2'), 'confirmacao')).id);
select tw_resp((tw_msg(tw('c2'), 'confirmacao')).id, 503, 'Service Unavailable');
select ag_wa_tick();
select chk('wa: 503 = tenta de novo daqui a pouco', (s).status = 'pendente' and (s).tentativas = 1
  and (s).enviar_em > now() + interval '90 seconds' and (s).erro is not null, to_jsonb(s)) from (select tw_msg(tw('c2'), 'confirmacao') s) x;
select chk('wa: na segunda tentativa sai', tw_sai((tw_msg(tw('c2'), 'confirmacao')).id, 'MSG-C2') = 'enviado'
  and (tw_msg(tw('c2'), 'confirmacao')).tentativas = 2);
insert into wv select 'c3', (tw_ag('Ana Zap', '11900000305', 'Saulo', tw_dia(2), '18:00')->'criados'->0->>'id')::uuid;
select tw_so((tw_msg(tw('c3'), 'confirmacao')).id);
select tw_resp((tw_msg(tw('c3'), 'confirmacao')).id, null, null, true);
select ag_wa_tick();
select chk('wa: sem resposta (timeout) = falhou, sem repetir (pode ter chegado)', (s).status = 'falhou'
  and (s).motivo = 'sem resposta (pode ter chegado)', to_jsonb(s)) from (select tw_msg(tw('c3'), 'confirmacao') s) x;
select tw_rec('{"type":"DisconnectedCallback","instanceId":"INST123","error":"Celular sem internet"}');
select chk('wa: desconectou → aviso no painel', (tw_c()).status_conexao = 'desconectado' and (tw_c()).status_detalhe = 'Celular sem internet'
  and exists(select 1 from ag_notificacoes where tipo = 'whatsapp' and titulo = 'WhatsApp desconectado'));
select tw_rec('{"type":"ConnectedCallback","instanceId":"INST123"}');

-- ---------------------------------------------------------------- 13) janela, limite do dia, validade
select chk('wa: janela de envio que não inclui agora', (tt('wa_salvar', case when ag_agora()::time < '12:00'
  then '{"janela_ini":"13:00","janela_fim":"14:00"}'::jsonb else '{"janela_ini":"06:00","janela_fim":"07:00"}'::jsonb end)->>'ok')::boolean);
insert into wv select 'c4', (tw_ag('Ana Zap', '11900000305', 'Saulo', tw_dia(3), '15:00')->'criados'->0->>'id')::uuid;
select chk('wa: fora da janela a confirmação espera', tw_sai((tw_msg(tw('c4'), 'confirmacao')).id, 'X') = 'pendente: ');
select tw_in('5511900000305', '1', 'IN-11', 'MSG-C2');
select chk('wa: fora da janela a resposta ao cliente sai', tw_sai((tw_u('resp:IN-11')).id, 'MSG-R11') = 'enviado');
select chk('wa: janela o dia todo de novo', (tt('wa_salvar', '{"janela_ini":"00:00","janela_fim":"23:59:59"}')->>'ok')::boolean);
update ag_wa_config set limite_dia = (select count(*) from ag_wa_saida where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'
  and enviado_em >= ag_hoje()::timestamp at time zone 'America/Sao_Paulo' and status in ('enviando','enviado','entregue','lido','falhou'))
 where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
select chk('wa: chegou no limite do dia → espera', tw_sai((tw_msg(tw('c4'), 'confirmacao')).id, 'X') = 'pendente: '
  and (tw_c()).ultimo_erro like 'Chegou no limite de % mensagens do dia.%', to_jsonb(tw_c()));
update ag_wa_config set limite_dia = 300 where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
update ag_wa_saida set validade = now() - interval '1 second' where id = (tw_msg(tw('c4'), 'confirmacao')).id;
select ag_wa_tick();
select chk('wa: passou da validade = expirada', (tw_msg(tw('c4'), 'confirmacao')).status = 'expirado');

-- ---------------------------------------------------------------- 14) cobrança do clube
select chk('wa: assinante que paga direto (manual)', (tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Cobra Zap',
  'telefone', '11900000303', 'plano_id', (select id from ag_planos where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7' order by nome limit 1),
  'cobranca', 'manual', 'forma_pagamento', 'pix', 'dia_vencimento', extract(day from ag_hoje() + 3)::int, 'desde', ag_hoje() + 3,
  'recorrencia', 'mensal'))->>'ok')::boolean);
select chk('wa: assinante que paga no Agenda Serviço', (tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Externo Zap',
  'telefone', '11900000307', 'plano_id', (select id from ag_planos where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7' order by nome limit 1),
  'dia_vencimento', extract(day from ag_hoje() + 3)::int, 'desde', ag_hoje() + 3, 'recorrencia', 'mensal'))->>'ok')::boolean);
select chk('wa: assinante manual que vence hoje', (tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Hoje Zap',
  'telefone', '11900000308', 'plano_id', (select id from ag_planos where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7' order by nome limit 1),
  'cobranca', 'manual', 'forma_pagamento', 'pix', 'dia_vencimento', extract(day from ag_hoje())::int, 'desde', ag_hoje(),
  'recorrencia', 'mensal'))->>'ok')::boolean);
update ag_wa_config set cobranca_rodou = null, cobranca_hora = '00:00' where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
select chk('wa: cobranças do dia entram na fila', ag_wa_cobrancas('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7') >= 2);
select chk('wa: 3 dias antes (manual), no dia (manual) e nada para quem paga no Agenda Serviço',
  exists(select 1 from ag_wa_saida where chave = '1100000303' and tipo = 'cobranca_antes' and status = 'pendente')
  and exists(select 1 from ag_wa_saida where chave = '1100000308' and tipo = 'cobranca_dia' and status = 'pendente')
  and not exists(select 1 from ag_wa_saida where chave = '1100000307'),
  (select jsonb_agg(jsonb_build_object('c', chave, 't', tipo, 's', status, 'r', ref_txt)) from ag_wa_saida where tipo like 'cobranca%'));
select chk('wa: a cobrança roda uma vez por dia', ag_wa_cobrancas('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7') = 0);
insert into wv select 'pago', (tt('cobranca_pagar', jsonb_build_object('chave', '1100000303', 'forma_nome', 'Pix',
  'competencia', (select competencia from ag_cob_ciclos('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', ag_hoje(), ag_hoje() + 5, '1100000303')
                   where tipo = 'mensalidade' order by vencimento limit 1)))->>'id')::uuid;
select chk('wa: pagou antes de sair → a cobrança não sai', tw('pago') is not null
  and tw_sai((select id from ag_wa_saida where chave = '1100000303' and tipo = 'cobranca_antes' order by id desc limit 1), 'X') = 'cancelado: não vale mais');
select chk('wa: desfazer o pagamento', (tt('cobranca_desfazer', jsonb_build_object('id', tw('pago')))->>'ok')::boolean);
update ag_wa_config set cobranca_rodou = null where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
select ag_wa_cobrancas('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7');
select chk('wa: cobrança em aberto sai', tw_sai((select id from ag_wa_saida where chave = '1100000303' and tipo = 'cobranca_antes'
  and status = 'pendente' order by id desc limit 1), 'MSG-COB') = 'enviado');
select chk('wa: valor em reais', ag_wa_brl(84.9) = 'R$ 84,90' and ag_wa_brl(1234.5) = 'R$ 1234,50' and ag_wa_brl(null) = 'R$ 0,00');
select chk('wa: texto da cobrança', (select texto from ag_wa_saida where msg_id = 'MSG-COB') = 'Oi, Cobra! A mensalidade do seu plano '
  || (select x.plano || ', de ' || ag_wa_brl(x.valor) from ag_cob_ciclos('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', ag_hoje() + 3, ag_hoje() + 3, '1100000303') x
       where x.tipo = 'mensalidade' limit 1)
  || ', vence ' || to_char(ag_hoje() + 3, 'DD/MM') || '. Você pode pagar na barbearia.', (select to_jsonb(texto) from ag_wa_saida where msg_id = 'MSG-COB'));

-- ---------------------------------------------------------------- 15) repetir toda semana
insert into wv select 's1', (tw_ag('Lucas Zap', '11900000306', 'Rangel', tw_dia(4), '15:00', '{"repetir_semanas":1,"repetir_vezes":3}')->'criados'->0->>'id')::uuid;
insert into wv select 'serie', (select recorrencia_id from ag_agendamentos where id = tw('s1'));
select chk('wa: série toda semana = uma confirmação só (e lembrete de cada data)', tw('serie') is not null
  and (select count(*) from ag_wa_saida s join ag_agendamentos a on a.id = s.ref_id where a.recorrencia_id = tw('serie') and s.tipo = 'confirmacao') = 1
  and (select s.ref_id from ag_wa_saida s join ag_agendamentos a on a.id = s.ref_id where a.recorrencia_id = tw('serie') and s.tipo = 'confirmacao') = tw('s1')
  and (select count(*) from ag_wa_saida s join ag_agendamentos a on a.id = s.ref_id where a.recorrencia_id = tw('serie') and s.tipo like 'lembrete%') = 6);
update ag_agendamentos set criado_em = now() - interval '1 hour' where recorrencia_id = tw('serie');
select chk('wa: desmarcar a série toda', (tt('status', jsonb_build_object('id', tw('s1'), 'status', 'cancelado', 'serie', true))->>'alterados')::int = 3);
select chk('wa: série desmarcada junta = um aviso só', (select count(*) from ag_wa_saida s join ag_agendamentos a on a.id = s.ref_id
  where a.recorrencia_id = tw('serie') and s.tipo = 'cancelado') = 1);
select chk('wa: aviso da série sai', tw_sai((select s.id from ag_wa_saida s join ag_agendamentos a on a.id = s.ref_id
  where a.recorrencia_id = tw('serie') and s.tipo = 'cancelado'), 'MSG-S1') = 'enviado');
select chk('wa: texto da série', (select texto from ag_wa_saida where msg_id = 'MSG-S1') = 'Oi, Lucas. Seus horários fixos de sábado, às 15:00, com Rangel, a partir de '
  || to_char(tw_dia(4), 'DD/MM') || ', foram desmarcados. Para marcar de novo: https://demoi-agendamento.vercel.app', (select to_jsonb(texto) from ag_wa_saida where msg_id = 'MSG-S1'));

-- ---------------------------------------------------------------- 16) painel
select chk('wa: mensagens e respostas de um agendamento', jsonb_array_length(r->'saida') >= 6 and jsonb_array_length(r->'entrada') = 4, r->'entrada')
  from (select tt('wa_ag', jsonb_build_object('id', tw('a1'))) r) x;
select chk('wa: lista do painel: só pendentes, com o texto pronto e telefone escondido',
  jsonb_array_length(r->'saida') > 0
  and (select bool_and(e->>'status' = 'pendente' and e->>'texto' is not null and e->>'telefone' like '(__) •••••-____')
         from jsonb_array_elements(r->'saida') e), r->'saida'->0) from (select tt('wa', '{"filtro":"pendentes"}') r) x;
select chk('wa: lista do painel: problemas', (select bool_and(e->>'status' in ('falhou','expirado')) from jsonb_array_elements(r->'saida') e)
  and jsonb_array_length(r->'saida') = 3, r->'saida') from (select tt('wa', '{"filtro":"problemas"}') r) x;
select chk('wa: resumo do dia', (r->'hoje'->>'enviadas')::int >= 15 and (r->'hoje'->>'falhas')::int = 2 and (r->>'pendentes')::int > 0
  and jsonb_array_length(r->'textos') = 16 and jsonb_array_length(r->'entrada') > 0, r->'hoje') from (select tt('wa') r) x;
select chk('wa: texto personalizado', (tt('wa_salvar', jsonb_build_object('textos', jsonb_build_object(
  'confirmacao', 'Fala {primeiro_nome}! {hora} com {barbeiro}. {inexistente}', 'xyz', 'ignorado')))->>'ok')::boolean);
select chk('wa: usa o texto novo e some com variável que não existe', ag_wa_preencher(ag_wa_texto(c, 'confirmacao'),
  '{"primeiro_nome":"Ana","hora":"10:00","barbeiro":"Davi"}') = 'Fala Ana! 10:00 com Davi.' and not ((c).textos ? 'xyz'), to_jsonb(c))
  from (select tw_c() c) x;
select chk('wa: texto vazio volta ao padrão', (tt('wa_salvar', '{"textos":{"confirmacao":""}}')->>'ok')::boolean and (tw_c()).textos = '{}');
select chk('wa: painel marca "não recebe"', (tt('wa_contato', '{"telefone":"11900000306","sair":true}')->>'sair')::boolean);
select chk('wa: ... os pendentes dele ficam de fora', not exists(select 1 from ag_wa_saida where chave = '1100000306' and status = 'pendente' and not ignora_sair));
select chk('wa: painel volta a mandar', (tt('wa_contato', '{"telefone":"11900000306","sair":false}')->>'sair')::boolean = false);
select chk('wa: telefone inválido', tt('wa_contato', '{"telefone":"123"}')->>'motivo' = 'telefone');
select chk('wa: teste para número que não é de teste é recusado', tt('wa_teste', '{"telefone":"11900000302"}')->>'motivo' = 'nao_teste');
update ag_wa_config set proximo_envio_em = null where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
insert into wv select 'teste', null where (tt('wa_teste', '{"telefone":"(11) 90000-0306"}')->>'ok')::boolean;
select chk('wa: mensagem de teste sai na hora', exists(select 1 from wv where k = 'teste')
  and (select status from ag_wa_saida where tipo = 'teste' order by id desc limit 1) = 'enviando'
  and (select texto from ag_wa_saida where tipo = 'teste' order by id desc limit 1) = 'Teste do WhatsApp automático da Demôi Barbearia. Se esta mensagem chegou, está funcionando!');

-- ---------------------------------------------------------------- 17) desligar e ligar de verdade
select chk('wa: desligar', (tt('wa_salvar', '{"ligado":false}')->>'ok')::boolean);
select chk('wa: desligar cancela o que esperava', not exists(select 1 from ag_wa_saida where status = 'pendente')
  and exists(select 1 from ag_wa_saida where motivo = 'WhatsApp desligado'));
insert into wv select 'd1', (tw_ag('Zap Off', '11900000306', 'Saulo', tw_dia(3), '09:00')->'criados'->0->>'id')::uuid;
select chk('wa: desligado não põe nada na fila', tw('d1') is not null and not exists(select 1 from ag_wa_saida where ref_id = tw('d1')));
select chk('wa: ligar fora do modo de teste', (tt('wa_salvar', '{"ligado":true,"modo_teste":false}')->>'ok')::boolean);
select chk('wa: ligado de verdade → o site avisa o cliente', (select wa_aviso_site from ag_config where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'));
select chk('wa: ligar refaz os lembretes (sem confirmação)',
  (select count(*) from ag_wa_saida where ref_id = tw('d1') and status = 'pendente' and tipo like 'lembrete%') = 2
  and not exists(select 1 from ag_wa_saida where ref_id = tw('d1') and tipo = 'confirmacao'));
select tw_in('22222@lid', 'SAIR', 'IN-P1');
select tw_in('22222@lid', '1', 'IN-P1B');
select chk('wa: fora do modo de teste, SAIR de quem não conhecemos fica "sem dono" para a equipe ver; "1" não',
  (tw_ent('IN-P1')).resultado = 'sem_dono' and (tw_ent('IN-P1')).chave is null and (tw_ent('IN-P1B')).id is null
  and not exists(select 1 from ag_wa_saida where unico in ('resp:IN-P1','resp:IN-P1B')));
select tw_in('5511900000300', 'SAIR', 'IN-P2');
select chk('wa: fora do modo de teste, SAIR de qualquer número vale e tem resposta', (tw_k('1100000300')).sair
  and (tw_ent('IN-P2')).resultado = 'sair' and (tw_u('resp:IN-P2')).telefone = '5511900000300', to_jsonb(tw_k('1100000300')));
insert into wv select 'p3', (tw_ag('Zap Real', '11900000309', 'Saulo', tw_dia(2), '11:00')->'criados'->0->>'id')::uuid;
select chk('wa: fora do modo de teste a confirmação vai para o cliente', tw_sai((tw_msg(tw('p3'), 'confirmacao')).id, 'MSG-P3') = 'enviado');
select chk('wa: voltar ao modo de teste', (tt('wa_salvar', '{"modo_teste":true}')->>'ok')::boolean);
select tw_in('5511900000309', '1', 'IN-P3', 'MSG-P3');
select chk('wa: de volta ao modo de teste, quem recebeu mensagem de verdade nos últimos 7 dias ainda responde',
  (tw_ent('IN-P3')).resultado = 'confirmado' and (tw_ent('IN-P3')).agendamento_id = tw('p3'), to_jsonb(tw_ent('IN-P3')));
select tw_in('5511900000302', 'SAIR', 'IN-P4');
select chk('wa: ... e quem não é número de teste nem recebeu nada continua sem ser gravado',
  (tw_ent('IN-P4')).id is null and (tw_k('1100000302')).chave is null);
select chk('wa: ... e o site para de avisar', not (select wa_aviso_site from ag_config where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'));
create temp table wk as select webhook_chave from ag_wa_config where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
select chk('wa: nova chave do webhook', (tt('wa_salvar', '{"nova_chave":true}')->>'ok')::boolean);
select chk('wa: ... a antiga para de valer e a nova vale', (tw_c()).webhook_chave <> (select webhook_chave from wk)
  and length((tw_c()).webhook_chave) = 64
  and (ag_wa_receber('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', (select webhook_chave from wk), '{"type":"ConnectedCallback"}')->>'ok')::boolean = false
  and (tw_rec('{"type":"ConnectedCallback"}')->>'ok')::boolean);
select chk('wa: apagar a conexão desliga', (tt('wa_salvar', '{"limpar_conexao":true}')->>'ok')::boolean);
select chk('wa: conexão apagada', (c).instancia is null and (c).token is null and (c).client_token is null and not (c).ligado
  and (c).status_conexao = 'desconhecido', to_jsonb(c)) from (select tw_c() c) x;

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
