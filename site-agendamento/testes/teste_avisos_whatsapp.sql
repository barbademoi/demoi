\set QUIET on
-- ===== 066: avisos pelo WhatsApp, aos poucos =====
-- Tudo inventado. Relógio: terça 15/12/2026, 10h. Usa tt e chk (teste_local.sql). Telefones 11 97xxx.
truncate res;
create or replace function avb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create temp table avr(k text primary key, v jsonb);
create or replace function av(p text) returns jsonb language sql as $$ select v from avr where k = p $$;
create or replace function avj(p uuid) returns jsonb language sql as $$ select ag_wa_aviso_json(a) from ag_wa_avisos a where id = p $$;
update ag_wa_saida set status = 'cancelado' where status in ('pendente', 'enviando');
create temp table avc as select * from ag_wa_config where barbearia_id = avb();
update ag_wa_config set ligado = true, modo_teste = true, teste_telefones = '{11970000001}', provedor = 'zapi', instancia = 'i', token = 't', client_token = 'c',
  status_conexao = 'conectado', site_url = 'https://site.exemplo', janela_ini = '00:00', janela_fim = '23:59', limite_dia = 2000, intervalo_seg = 15, proximo_envio_em = null where barbearia_id = avb();
update ag_assinantes set excluido = true where barbearia_id = avb();
insert into ag_clientes(barbearia_id, nome, telefone, chave, ultimo_as) values (avb(), 'AVULSO RECENTE', '11971110001', ag_chave('11971110001'), '2026-12-01'),
  (avb(), 'Avulso Antigo', '11971110002', ag_chave('11971110002'), '2024-01-01'), (avb(), 'Fixo', '1133334444', ag_chave('1133334444'), '2026-12-01'), (avb(), 'Lixo', '11999999999', ag_chave('11999999999'), '2026-12-01');
insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, status) select avb(), 'Clube ' || i, '1197222000' || i, ag_chave('1197222000' || i), 'ativo' from generate_series(1, 4) i;
insert into ag_wa_contatos(barbearia_id, chave, telefone, sair) values (avb(), ag_chave('11972220004'), '11972220004', true);

insert into avr select 'pc', tt('wa_aviso_publico', '{"publico":"clube"}');
insert into avr select 'pa', tt('wa_aviso_publico', '{"publico":"avulsos","dias":30}');
insert into avr select 'pa0', tt('wa_aviso_publico', '{"publico":"avulsos","dias":0}');
select chk('066 público do clube: só ativos, e quem pediu SAIR fica de fora', av('pc') @> '{"recebem":3,"sair":1}', av('pc'));
select chk('066 avulsos: respeita os dias e tira clube, telefone fixo e número inventado', (av('pa0')->>'recebem')::int > (av('pa')->>'recebem')::int
  and exists(select 1 from ag_wa_aviso_publico(avb(), 'avulsos', 30, true) where chave = ag_chave('11971110001'))
  and not exists(select 1 from ag_wa_aviso_publico(avb(), 'avulsos', 0, true) where chave in (ag_chave('1133334444'), ag_chave('11999999999'), ag_chave('11972220001')))
  and not exists(select 1 from ag_wa_aviso_publico(avb(), 'avulsos', 30, true) where chave = ag_chave('11971110002')), av('pa'));

insert into avr select 's', tt('wa_aviso_salvar', '{"titulo":"Link novo","texto":"{saudacao}, {primeiro_nome}! Agora é aqui: {link}","publico":"clube","por_dia":2}');
create or replace function avi() returns uuid language sql as $$ select (v->>'id')::uuid from avr where k = 's' $$;
select chk('066 salvar não envia nada', (av('s')->>'ok')::boolean and avj(avi())->>'status' = 'rascunho' and not exists(select 1 from ag_wa_saida where tipo = 'aviso'));
select chk('066 recusa texto vazio, hora ruim e mais de 300 por dia', tt('wa_aviso_salvar', '{"titulo":"x","texto":""}')->>'motivo' = 'aviso_texto'
  and tt('wa_aviso_salvar', '{"titulo":"x","texto":"y","hora_ini":"19:00","hora_fim":"09:00"}')->>'motivo' = 'aviso_hora'
  and tt('wa_aviso_salvar', '{"titulo":"x","texto":"y","por_dia":900}')->>'motivo' = 'aviso_por_dia');
select chk('066 no modo de teste não inicia para clientes', tt('wa_aviso_acao', jsonb_build_object('id', avi(), 'fazer', 'iniciar')::text::jsonb)->>'motivo' = 'aviso_modo_teste');
insert into avr select 't1', tt('wa_aviso_teste', jsonb_build_object('id', avi(), 'telefone', '11970000001'));
select chk('066 teste: sai só para o número de teste, com o link', (av('t1')->>'ok')::boolean
  and (select texto like '%https://site.exemplo%SAIR.' from ag_wa_saida where tipo = 'teste' order by id desc limit 1)
  and tt('wa_aviso_teste', jsonb_build_object('id', avi(), 'telefone', '11972220001'))->>'motivo' = 'nao_teste');
update ag_wa_config set proximo_envio_em = null where barbearia_id = avb();

update ag_wa_config set ligado = false, modo_teste = false where barbearia_id = avb();
select chk('066 com o WhatsApp desligado não inicia', tt('wa_aviso_acao', jsonb_build_object('id', avi(), 'fazer', 'iniciar'))->>'motivo' = 'aviso_desligado');
update ag_wa_config set ligado = true where barbearia_id = avb();
insert into avr select 'i', tt('wa_aviso_acao', jsonb_build_object('id', avi(), 'fazer', 'iniciar'));
select chk('066 iniciar monta a lista e ainda não enche a fila', (av('i')->>'ok')::boolean and avj(avi()) @> '{"status":"enviando","total":3,"faltam":3}'
  and not exists(select 1 from ag_wa_saida where tipo = 'aviso'), avj(avi()));
select ag_wa_por(avb(), 'confirmacao', null, null, 'av-teste-prio', '11970000009', 'X', 'oi', now(), now() + interval '1 hour');
select chk('066 confirmação na fila passa na frente do aviso', ag_wa_avisos_passo(avb()) is null);
update ag_wa_saida set status = 'cancelado' where unico = 'av-teste-prio';
select ag_wa_tick();
select chk('066 o relógio manda um, com o nome do cliente', (select count(*) = 1 and bool_and(status = 'enviando' and texto like 'Bom dia, Clube!%') from ag_wa_saida where tipo = 'aviso'),
  (select jsonb_agg(to_jsonb(s)) from ag_wa_saida s where tipo = 'aviso'));
update ag_wa_saida set status = 'enviado' where tipo = 'aviso'; update ag_wa_config set proximo_envio_em = null where barbearia_id = avb();
select ag_wa_tick();
select chk('066 o seguinte espera o intervalo (o dia dividido pela quantidade)', (select count(*) = 1 from ag_wa_saida where tipo = 'aviso')
  and (select proximo_em > now() + interval '2 hours' from ag_wa_avisos where id = avi()));
update ag_wa_avisos set proximo_em = null where id = avi();
select ag_wa_avisos_passo(avb());
insert into avr select 'p', tt('wa_aviso_acao', jsonb_build_object('id', avi(), 'fazer', 'pausar'));
select chk('066 pausar tira da fila e guarda a vez de quem não recebeu', avj(avi()) @> '{"status":"pausado","sairam":1,"faltam":2}'
  and not exists(select 1 from ag_wa_saida where tipo = 'aviso' and status = 'pendente'), avj(avi()));
select ag_wa_tick();
select chk('066 pausado não manda', avj(avi())->>'sairam' = '1');
select chk('066 pausado: dá para mudar o texto, mas não o público', (tt('wa_aviso_salvar', jsonb_build_object('id', avi(), 'texto', 'Novo {link}', 'publico', 'todos'))->>'ok')::boolean
  and avj(avi()) @> '{"texto":"Novo {link}","publico":"clube"}');
insert into avr select 'c', tt('wa_aviso_acao', jsonb_build_object('id', avi(), 'fazer', 'continuar'));
select ag_wa_tick(); update ag_wa_saida set status = 'enviado' where tipo = 'aviso' and status = 'enviando';
update ag_wa_avisos set proximo_em = null where id = avi(); update ag_wa_config set proximo_envio_em = null where barbearia_id = avb(); select ag_wa_tick();
select chk('066 para no limite do dia', avj(avi()) @> '{"status":"enviando","sairam":2,"faltam":1,"hoje":2}', avj(avi()));
update ag_wa_avisos set por_dia = 50, hora_ini = '11:00' where id = avi(); select ag_wa_tick();
select chk('066 fora do horário escolhido não manda', avj(avi())->>'sairam' = '2');
update ag_wa_avisos set hora_ini = '09:00' where id = avi();
update ag_wa_config set status_conexao = 'desconectado' where barbearia_id = avb();
select chk('066 celular desconectado: espera', ag_wa_avisos_passo(avb()) is null and avj(avi())->>'faltam' = '1');
update ag_wa_config set status_conexao = 'conectado' where barbearia_id = avb();
-- entra na fila e vence sem sair: volta para a vez
select ag_wa_avisos_passo(avb()); update ag_wa_saida set status = 'expirado' where tipo = 'aviso' and status = 'pendente';
select chk('066 o que venceu sem sair continua na lista', avj(avi())->>'faltam' = '1');
update ag_wa_avisos set proximo_em = null where id = avi(); update ag_wa_config set proximo_envio_em = null where barbearia_id = avb();
select ag_wa_tick(); update ag_wa_saida set status = 'lido' where tipo = 'aviso' and status = 'enviando'; select ag_wa_tick();
select chk('066 conclui sozinho e ninguém recebe duas vezes', avj(avi()) @> '{"status":"concluido","sairam":3,"lidas":1,"faltam":0}'
  and (select count(*) = count(distinct chave) from ag_wa_saida where tipo = 'aviso' and status in ('enviado', 'lido')), avj(avi()));
select chk('066 quem recebeu aviso nos últimos 7 dias fica de fora do próximo, se quiser', tt('wa_aviso_publico', '{"publico":"clube"}') @> '{"recebem":0,"recentes":3}'
  and tt('wa_aviso_publico', '{"publico":"clube","pular_recentes":false}') @> '{"recebem":3}');
-- falhas seguidas
update ag_wa_contatos set sair = false where chave = ag_chave('11972220004');
insert into avr select 's2', tt('wa_aviso_salvar', '{"titulo":"Falhas","texto":"Oi","publico":"todos","dias":0,"pular_recentes":false}');
select tt('wa_aviso_acao', jsonb_build_object('id', av('s2')->>'id', 'fazer', 'iniciar'));
update ag_wa_aviso_para x set saida_id = ag_wa_por(avb(), 'aviso', null, null, null, x.telefone, 'F', 'f', now(), null) where aviso_id = (av('s2')->>'id')::uuid and ordem <= 5;
update ag_wa_saida set status = 'falhou', enviado_em = now() where nome = 'F';
select ag_wa_avisos_passo(avb());
select chk('066 cinco falhas seguidas pausam sozinhas', avj((av('s2')->>'id')::uuid) @> '{"status":"pausado","falhas":5}' and avj((av('s2')->>'id')::uuid)->>'motivo' like 'As 5%', avj((av('s2')->>'id')::uuid));
select tt('wa_aviso_acao', jsonb_build_object('id', av('s2')->>'id', 'fazer', 'continuar'));
select chk('066 continuar depois das falhas volta a mandar', ag_wa_avisos_passo(avb()) is not null);
select tt('wa_aviso_acao', jsonb_build_object('id', av('s2')->>'id', 'fazer', 'encerrar'));
select chk('066 encerrar cancela o resto', avj((av('s2')->>'id')::uuid)->>'status' = 'encerrado' and not exists(select 1 from ag_wa_saida where tipo = 'aviso' and status = 'pendente'));
-- números de teste, no modo de teste
update ag_wa_config set modo_teste = true, proximo_envio_em = null where barbearia_id = avb();
insert into avr select 's3', tt('wa_aviso_salvar', '{"titulo":"Ensaio","texto":"Oi","publico":"teste"}');
select tt('wa_aviso_acao', jsonb_build_object('id', av('s3')->>'id', 'fazer', 'iniciar')); select ag_wa_tick();
select chk('066 ensaio: no modo de teste roda inteiro só para os números de teste', avj((av('s3')->>'id')::uuid) @> '{"total":1,"sairam":1}'
  and (select telefone = '5511970000001' from ag_wa_saida where tipo = 'aviso' order by id desc limit 1));
-- acesso
insert into avr select 'usu', tt('usuario_salvar', '{"nome":"Av Equipe","login":"avequipe","senha":"abc12345","perms":{"config":true,"clientes":true}}');
insert into avr select 'eq', ag_painel_entrar(avb(), 'avequipe', 'abc12345', 'x');
select chk('066 só o dono: a equipe não vê nem inicia', ag_adm(avb(), av('eq')->>'token', 'wa_avisos', '{}')->>'motivo' = 'permissao'
  and ag_adm(avb(), av('eq')->>'token', 'wa_aviso_acao', '{}')->>'motivo' = 'permissao');
select chk('066 ninguém de fora chama as funções nem lê as tabelas', not has_function_privilege('anon', 'ag_x_wa_aviso_acao(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_wa_avisos_passo(uuid)', 'execute') and not has_table_privilege('anon', 'ag_wa_aviso_para', 'select'));
select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
