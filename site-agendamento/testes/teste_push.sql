\set QUIET on
-- ===== Notificações no celular (021): aparelhos, quem recebe o quê, fila de envio, resumo do dia =====
-- Roda depois de teste_area_cliente.sql, com a 021 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Acessos novos: pdavi (Davi), prangel (Rangel, sem faturamento), pfila (sem profissional, só a fila),
-- ptodos (agenda de todos + relatórios), plimite (para o limite de aparelhos). Telefones 1190000039x.
-- Os endereços de push são de mentira (fcm.googleapis.com/fcm/send/teste-<nome>-...): nada sai daqui;
-- o "acordar a função" fica em net.pedidos (pg_net de mentira). Datas daqui a uns 4 meses.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table celr(k text primary key, v jsonb);
create temp table celtk(k text primary key, t text);
create temp table celfx(k text primary key, id bigint);
create or replace function celv(p text) returns jsonb language sql as $$ select v from celr where k = p $$;
create or replace function celok(k text) returns boolean language sql as $$ select coalesce((celv(k)->>'ok')::boolean, false) $$;
create or replace function celmot(k text) returns text language sql as $$ select celv(k)->>'motivo' $$;
create or replace function celnum(k text) returns bigint language sql as $$ select (celv(k)#>>'{}')::bigint $$;
create or replace function celtok(p text) returns text language sql as $$ select t from celtk where k = p $$;
create or replace function celb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function celbarb(n text) returns uuid language sql as $$ select id from ag_barbeiros where nome = n and barbearia_id = celb() $$;
create or replace function celusu(p_login text) returns uuid language sql as $$ select id from ag_usuarios where login = p_login $$;
create or replace function celdia(k int default 0) returns date language sql as $$ select ag_hoje() + 120 + k $$;
-- endereço de push de mentira (Chrome) e as chaves do navegador no formato certo
create or replace function celep(k text) returns text language sql as $$ select 'https://fcm.googleapis.com/fcm/send/teste-' || k || '-' || md5(k) $$;
create or replace function celkey(k text default 'a') returns text language sql as $$ select 'B' || left(repeat(md5(k), 3), 86) $$;
create or replace function celauth(k text default 'a') returns text language sql as $$ select left(md5('auth' || k), 22) $$;
-- o dono no computador (disp-dono-pc); outro aparelho dele: mande "_disp" em d
create or replace function celdono(acao text, d jsonb default '{}') returns jsonb language sql as
$$ select ag_adm(celb(), 'TROQUE-ESTA-SENHA', acao, '{"_disp":"disp-dono-pc"}'::jsonb || d) $$;
-- alguém da equipe (pelo código da sessão); o aparelho dele vai junto, como o painel faz
create or replace function celeq(p_quem text, acao text, d jsonb default '{}') returns jsonb language sql as
$$ select ag_adm(celb(), celtok(p_quem), acao, jsonb_build_object('_disp', 'disp-' || p_quem) || d) $$;
create or replace function celinsc(p_quem text, p_ep text, p_nome text default null) returns jsonb language sql as
$$ select case p_quem
    when 'dono'  then celdono('push_inscrever', jsonb_build_object('endpoint', celep(p_ep), 'p256dh', celkey(p_ep), 'auth', celauth(p_ep), 'aparelho', p_nome))
    when 'dono2' then celdono('push_inscrever', jsonb_build_object('_disp', 'disp-dono-cel', 'endpoint', celep(p_ep), 'p256dh', celkey(p_ep), 'auth', celauth(p_ep), 'aparelho', p_nome))
    else celeq(p_quem, 'push_inscrever', jsonb_build_object('endpoint', celep(p_ep), 'p256dh', celkey(p_ep), 'auth', celauth(p_ep), 'aparelho', p_nome)) end $$;
-- o aparelho (pelo nome do endereço)
create or replace function celi(p_ep text) returns ag_push_inscricoes language sql as $$ select * from ag_push_inscricoes where endpoint = celep(p_ep) $$;
create or replace function celid(p_ep text) returns bigint language sql as $$ select id from ag_push_inscricoes where endpoint = celep(p_ep) $$;
-- para quais aparelhos foi o aviso (nomes em ordem alfabética)
create or replace function celquem(p_notif bigint) returns text language sql as
$$ select coalesce(string_agg(k, ',' order by k), '') from (
     select substring(i.endpoint from 'teste-([a-z0-9]+)-') k
       from ag_push_fila f join ag_push_inscricoes i on i.id = f.inscricao_id where f.notificacao_id = p_notif) x $$;
create or replace function celquem_tag(p_tag text) returns text language sql as
$$ select coalesce(string_agg(k, ',' order by k), '') from (
     select substring(i.endpoint from 'teste-([a-z0-9]+)-') k
       from ag_push_fila f join ag_push_inscricoes i on i.id = f.inscricao_id where f.tag = p_tag) x $$;
create or replace function celnot(p_tipo text) returns bigint language sql as $$ select max(id) from ag_notificacoes where barbearia_id = celb() and tipo = p_tipo $$;
create or replace function celchave() returns text language sql as $$ select chave_acordar from ag_push_sistema where id = 1 $$;
create or replace function celacordou() returns int language sql as
$$ select count(*)::int from net.pedidos where url like '%/functions/v1/ag-push' and headers->>'x-ag-push' = celchave() $$;
create or replace function celfid(p text) returns bigint language sql as $$ select id from celfx where k = p $$;
create or replace function celf(p text) returns ag_push_fila language sql as $$ select * from ag_push_fila where id = celfid(p) $$;
create or replace function celresumo(p_ep text) returns ag_push_fila language sql as
$$ select * from ag_push_fila where inscricao_id = celid(p_ep) and tag = 'resumo' order by id desc limit 1 $$;
create or replace function celjwk(k text) returns jsonb language sql as
$$ select jsonb_build_object('kty', 'EC', 'crv', 'P-256', 'x', left(md5('x' || k) || md5('X' || k), 43),
     'y', left(md5('y' || k) || md5('Y' || k), 43), 'd', left(md5('d' || k) || md5('D' || k), 43),
     'ext', true, 'key_ops', jsonb_build_array('sign')) $$;

-- ---------------------------------------------------------------- 0) preparo: acessos da equipe
insert into celr values ('u1', celdono('usuario_salvar', jsonb_build_object('nome', 'Davi', 'login', 'pdavi', 'senha', 'senha123',
  'barbeiro_id', celbarb('Davi'), 'perms', '{}'::jsonb)));
insert into celr values ('u2', celdono('usuario_salvar', jsonb_build_object('nome', 'Rangel', 'login', 'prangel', 'senha', 'senha123',
  'barbeiro_id', celbarb('Rangel'), 'perms', '{"faturamento":false}'::jsonb)));
insert into celr values ('u3', celdono('usuario_salvar', jsonb_build_object('nome', 'Fila', 'login', 'pfila', 'senha', 'senha123',
  'perms', '{"fila":true}'::jsonb)));
insert into celr values ('u4', celdono('usuario_salvar', jsonb_build_object('nome', 'Gerente', 'login', 'ptodos', 'senha', 'senha123',
  'perms', '{"agenda_todos":true,"relatorios":true}'::jsonb)));
insert into celr values ('u5', celdono('usuario_salvar', jsonb_build_object('nome', 'Limite', 'login', 'plimite', 'senha', 'senha123',
  'perms', '{}'::jsonb)));
select chk('preparo: 5 acessos novos da equipe', celok('u1') and celok('u2') and celok('u3') and celok('u4') and celok('u5'),
  jsonb_build_array(celv('u1'), celv('u2'), celv('u3'), celv('u4'), celv('u5')));
insert into celtk select k, ag_painel_entrar(celb(), k, 'senha123', 'disp-' || k)->>'token'
  from unnest(array['pdavi', 'prangel', 'pfila', 'ptodos', 'plimite']) k;
select chk('preparo: todos entram no painel', (select count(*) from celtk where t is not null) = 5);

-- ---------------------------------------------------------------- 1) o que cada um pode escolher
insert into celr values ('i1', celdono('push_info'));
select chk('info (dono): sem chave do servidor ainda, 8 tipos, nenhum aparelho, resumo às 20:00 ligado',
  celok('i1') and celv('i1')->'publica' = 'null'::jsonb and jsonb_array_length(celv('i1')->'tipos') = 8
  and celv('i1')->'aparelhos' = '[]'::jsonb and celv('i1')->'este' = 'null'::jsonb
  and celv('i1')->'resumo' = '{"hora":"20:00","ligado":true}'::jsonb, celv('i1'));
insert into celr values ('i2', celeq('pdavi', 'push_info'));
select chk('info (barbeiro): agendamentos, bloqueios, pagamentos, WhatsApp e o resumo dele; sem fila; sem o ajuste do resumo',
  celok('i2') and celv('i2')->'tipos' = '["novo","cancelado","remarcado","bloqueio","pagamento","whatsapp","resumo"]'::jsonb
  and celv('i2')->'resumo' = 'null'::jsonb, celv('i2'));
insert into celr values ('i3', celeq('pfila', 'push_info'));
select chk('info (sem profissional, só a fila): fila e bloqueios', celv('i3')->'tipos' = '["fila","bloqueio"]'::jsonb, celv('i3'));
insert into celr values ('i4', celeq('ptodos', 'push_info'));
select chk('info (agenda de todos + relatórios): os 8 tipos', jsonb_array_length(celv('i4')->'tipos') = 8, celv('i4'));
insert into celr values ('i4b', celeq('plimite', 'push_info'));
select chk('info (sem profissional e sem permissões): só bloqueios', celv('i4b')->'tipos' = '["bloqueio"]'::jsonb, celv('i4b'));

-- ---------------------------------------------------------------- 2) ativar no aparelho
select chk('endereços aceitos: Chrome/Android, Firefox, Safari/iPhone e Edge; outros não',
  ag_push_endpoint_ok('https://fcm.googleapis.com/fcm/send/abc:APA91b' || md5('1'))
  and ag_push_endpoint_ok('https://updates.push.services.mozilla.com/wpush/v2/gAAAAAB' || md5('2'))
  and ag_push_endpoint_ok('https://web.push.apple.com/QGuQyavXutnMH' || md5('3'))
  and ag_push_endpoint_ok('https://wns2-bl2p.notify.windows.com/w/?token=BQYAAA' || md5('4'))
  and not ag_push_endpoint_ok('https://evil.com/fcm.googleapis.com/' || md5('5'))
  and not ag_push_endpoint_ok(null));
insert into celr values ('v1', celdono('push_inscrever', jsonb_build_object('endpoint', 'https://evil.example.com/push/' || md5('x'), 'p256dh', celkey(), 'auth', celauth())));
select chk('ativar: endereço que não é de serviço de push é recusado', celmot('v1') = 'push_endpoint', celv('v1'));
insert into celr values ('v2', celdono('push_inscrever', jsonb_build_object('endpoint', 'http://fcm.googleapis.com/fcm/send/' || md5('x'), 'p256dh', celkey(), 'auth', celauth())));
select chk('ativar: sem https é recusado', celmot('v2') = 'push_endpoint', celv('v2'));
insert into celr values ('v3', celdono('push_inscrever', jsonb_build_object('endpoint', 'https://fcm.googleapis.com.evil.com/x/' || md5('x'), 'p256dh', celkey(), 'auth', celauth())));
select chk('ativar: domínio parecido é recusado', celmot('v3') = 'push_endpoint', celv('v3'));
insert into celr values ('v4', celdono('push_inscrever', jsonb_build_object('endpoint', celep('v4') || ' x', 'p256dh', celkey(), 'auth', celauth())));
select chk('ativar: endereço com espaço é recusado', celmot('v4') = 'push_endpoint', celv('v4'));
insert into celr values ('v5', celdono('push_inscrever', jsonb_build_object('endpoint', celep('v5'), 'p256dh', left(celkey(), 80), 'auth', celauth())));
select chk('ativar: chave do navegador com tamanho errado é recusada', celmot('v5') = 'push_chaves', celv('v5'));
insert into celr values ('v6', celdono('push_inscrever', jsonb_build_object('endpoint', celep('v6'), 'p256dh', celkey(), 'auth', 'abc')));
select chk('ativar: segredo do navegador errado é recusado', celmot('v6') = 'push_chaves', celv('v6'));
select chk('ativar: nada foi gravado pelas tentativas recusadas', (select count(*) from ag_push_inscricoes) = 0);

insert into celr values ('d1', celinsc('dono', 'd1', 'Chrome no Windows'));
insert into celr values ('d2', celinsc('dono2', 'd2', 'iPhone'));
insert into celr values ('g1', celinsc('pdavi', 'g1', 'Android'));
insert into celr values ('f1', celinsc('pfila', 'f1', 'Android'));
insert into celr values ('t1', celinsc('ptodos', 't1', 'iPhone'));
insert into celr values ('r1', celinsc('prangel', 'r1', 'Android'));
select chk('ativar: o dono (2 aparelhos) e 4 pessoas da equipe', celok('d1') and celok('d2') and celok('g1') and celok('f1') and celok('t1') and celok('r1'),
  jsonb_build_array(celv('d1'), celv('d2'), celv('g1'), celv('f1'), celv('t1'), celv('r1')));
select chk('ativar: o aparelho do dono fica sem pessoa, com os 8 tipos e o aparelho do painel',
  (select usuario_id is null and disp = 'disp-dono-pc' and aparelho = 'Chrome no Windows' and array_length(tipos, 1) = 8 and ativo from celi('d1')),
  to_jsonb(celi('d1')));
select chk('ativar: o do barbeiro fica com ele, com os tipos que ele pode receber',
  (select usuario_id = celusu('pdavi') and disp = 'disp-pdavi'
          and tipos = array['novo','cancelado','remarcado','bloqueio','pagamento','whatsapp','resumo'] from celi('g1')), to_jsonb(celi('g1')));
select chk('ativar: devolve o número do aparelho', (celv('g1')->>'id')::bigint = celid('g1'), celv('g1'));
insert into celr values ('n1', celdono('push_inscrever', jsonb_build_object('endpoint', celep('n1'),
  'p256dh', replace(replace(celkey('n1'), 'a', '+'), 'b', '/') || '=', 'auth', celauth('n1') || '==')));
select chk('ativar: chave em base64 comum (com + / =) é guardada em base64url', celok('n1')
  and (select p256dh = replace(replace(celkey('n1'), 'a', '-'), 'b', '_') and auth = celauth('n1') from celi('n1')), celv('n1'));
insert into celr values ('n2', celdono('push_remover', jsonb_build_object('endpoint', celep('n1'))));
select chk('remover: o dono tira o próprio aparelho pelo endereço', celok('n2') and celid('n1') is null, celv('n2'));

insert into celr values ('i5', celdono('push_info', jsonb_build_object('endpoint', celep('d1'))));
select chk('info (dono): reconhece este aparelho e vê os aparelhos de todos, os dele primeiro',
  (celv('i5')->>'este')::bigint = celid('d1') and jsonb_array_length(celv('i5')->'aparelhos') = 6
  and (celv('i5')->'aparelhos'->0->>'meu')::boolean and (celv('i5')->'aparelhos'->1->>'meu')::boolean
  and not (celv('i5')->'aparelhos'->2->>'meu')::boolean
  and exists(select 1 from jsonb_array_elements(celv('i5')->'aparelhos') a where a->>'quem' = 'Davi' and a->>'aparelho' = 'Android')
  and exists(select 1 from jsonb_array_elements(celv('i5')->'aparelhos') a where a->>'quem' = 'Dono' and a->>'aparelho' = 'iPhone'), celv('i5'));
insert into celr values ('i6', celeq('pdavi', 'push_info', jsonb_build_object('endpoint', celep('g1'))));
insert into celr values ('i7', celeq('pdavi', 'push_info', jsonb_build_object('endpoint', celep('d1'))));
select chk('info (barbeiro): vê só o próprio aparelho', (celv('i6')->>'este')::bigint = celid('g1')
  and jsonb_array_length(celv('i6')->'aparelhos') = 1 and celv('i6')->'aparelhos'->0->>'id' = celid('g1')::text, celv('i6'));
select chk('info (barbeiro): o aparelho do dono não é "este" para ele', celv('i7')->'este' = 'null'::jsonb, celv('i7'));
select chk('o painel não recebe as chaves dos aparelhos', position(celkey('d1') in celv('i5')::text) = 0 and position(celauth('d1') in celv('i5')::text) = 0);

-- ---------------------------------------------------------------- 3) escolher o que receber
insert into celr values ('p1', celeq('pdavi', 'push_preferencias', jsonb_build_object('id', celid('g1'), 'tipos', '["resumo","fila","novo","xyz","novo"]'::jsonb)));
select chk('escolher: o barbeiro escolhe; o que ele não pode receber fica de fora', celok('p1')
  and (select tipos = array['novo','resumo'] from celi('g1')), to_jsonb(celi('g1')));
insert into celr values ('p2', celeq('pdavi', 'push_preferencias', jsonb_build_object('id', celid('d1'), 'tipos', '["novo"]'::jsonb)));
select chk('escolher: não mexe no aparelho de outra pessoa', celmot('p2') = 'nao_encontrado' and array_length((celi('d1')).tipos, 1) = 8, celv('p2'));
insert into celr values ('p3', celeq('pdavi', 'push_preferencias', jsonb_build_object('id', celid('g1'), 'tipos', '"novo"'::jsonb)));
select chk('escolher: lista inválida é recusada', celmot('p3') = 'dados', celv('p3'));
insert into celr values ('p4', celeq('pdavi', 'push_inscrever', jsonb_build_object('endpoint', celep('g1'), 'p256dh', celkey('g1b'), 'auth', celauth('g1b'))));
select chk('ativar de novo no mesmo aparelho: troca as chaves e mantém as escolhas e o nome', celok('p4')
  and (select tipos = array['novo','resumo'] and p256dh = celkey('g1b') and auth = celauth('g1b') and aparelho = 'Android' from celi('g1'))
  and (celv('p4')->>'id')::bigint = celid('g1'), to_jsonb(celi('g1')));
insert into celr values ('p5', celeq('pdavi', 'push_preferencias', jsonb_build_object('id', celid('g1'),
  'tipos', '["novo","cancelado","remarcado","bloqueio","pagamento","whatsapp","resumo"]'::jsonb)));
select chk('escolher: volta a receber tudo', celok('p5') and array_length((celi('g1')).tipos, 1) = 7, to_jsonb(celi('g1')));
insert into celr values ('c1', celinsc('pdavi', 'comp', 'Computador da recepção'));
insert into celr values ('c2', celinsc('pfila', 'comp'));
select chk('mesmo navegador, outra pessoa entrou: o aparelho passa para ela, com os tipos dela',
  celok('c1') and celok('c2') and (select usuario_id = celusu('pfila') and tipos = array['fila','bloqueio']
     and aparelho = 'Computador da recepção' and disp = 'disp-pfila' from celi('comp')), to_jsonb(celi('comp')));
insert into celr values ('c3', celeq('pdavi', 'push_info'));
select chk('mesmo navegador: some da lista de quem saiu', jsonb_array_length(celv('c3')->'aparelhos') = 1, celv('c3'));
insert into celr values ('c4', celeq('pfila', 'push_remover', jsonb_build_object('endpoint', celep('comp'))));
select chk('remover: a equipe tira o próprio aparelho pelo endereço', celok('c4') and celid('comp') is null, celv('c4'));

-- ---------------------------------------------------------------- 4) tirar aparelho
insert into celr values ('x1', celeq('pdavi', 'push_remover', jsonb_build_object('id', celid('d1'))));
select chk('remover: a equipe não tira aparelho de outra pessoa', celmot('x1') = 'nao_encontrado' and celid('d1') is not null, celv('x1'));
insert into celr values ('x2', celinsc('pdavi', 'g2', 'Tablet'));
insert into celr values ('x3', celdono('push_remover', jsonb_build_object('id', celid('g2'))));
select chk('remover: o dono tira o aparelho de alguém da equipe', celok('x2') and celok('x3') and celid('g2') is null, celv('x3'));
insert into celr values ('x4', celeq('pdavi', 'push_remover', '{}'));
select chk('remover: sem dizer qual, nada sai', celmot('x4') = 'nao_encontrado', celv('x4'));

-- ---------------------------------------------------------------- 5) até 10 aparelhos por pessoa
insert into celr select 'lim' || g, celinsc('plimite', 'lim' || g) from generate_series(1, 12) g;
select chk('limite: cada pessoa fica com até 10 aparelhos (os mais antigos saem)',
  (select count(*) from ag_push_inscricoes where usuario_id = celusu('plimite') and ativo) = 10
  and not (celi('lim1')).ativo and not (celi('lim2')).ativo and (celi('lim3')).ativo and (celi('lim12')).ativo);
insert into celr values ('lim1b', celinsc('plimite', 'lim1'));
select chk('limite: o aparelho que volta entra e o mais antigo sai', celok('lim1b') and (celi('lim1')).ativo and not (celi('lim3')).ativo
  and (select count(*) from ag_push_inscricoes where usuario_id = celusu('plimite') and ativo) = 10);
delete from ag_push_inscricoes where usuario_id = celusu('plimite');

-- ---------------------------------------------------------------- 6) aviso novo: quem recebe no celular
delete from ag_push_fila;
insert into celr values ('a0', to_jsonb(celacordou()));
select ag_n_add(celb(), 'novo', 'Novo agendamento pelo site', null, 'Cliente Push · Davi · 09:00', null, celbarb('Davi'), celdia(), null);
select chk('aviso do site na coluna do Davi: dono (2 aparelhos), Davi e quem vê a agenda de todos',
  celquem(celnot('novo')) = 'd1,d2,g1,t1', to_jsonb(celquem(celnot('novo'))));
select chk('acorda a função ag-push uma vez, no endereço dela e com a chave', celacordou() = celnum('a0') + 1
  and (select url = (select funcao_url from ag_push_sistema) and body = '{}'::jsonb from net.pedidos
        where headers->>'x-ag-push' = celchave() order by id desc limit 1));
insert into celr values ('ag1', celdono('agendar', jsonb_build_object('barbeiro_id', celbarb('Davi'), 'data', celdia(), 'inicio', '09:00',
  'servicos', jsonb_build_array((select id from ag_servicos where nome = 'Corte de cabelo' and barbearia_id = celb())),
  'cliente_nome', 'Cliente Push', 'cliente_telefone', '11900000390', 'atraso_ok', true)));
select chk('o dono marca pelo painel: avisa o Davi e quem vê tudo; nenhum aparelho do dono',
  celok('ag1') and celquem(celnot('novo')) = 'g1,t1', jsonb_build_object('r', celv('ag1'), 'quem', celquem(celnot('novo'))));
insert into celr values ('g4', celeq('pdavi', 'push_inscrever', jsonb_build_object('_disp', 'disp-pdavi-pc', 'endpoint', celep('g4'),
  'p256dh', celkey('g4'), 'auth', celauth('g4'), 'aparelho', 'Computador')));
insert into celr values ('b1', celeq('pdavi', 'bloquear', jsonb_build_object('barbeiro_id', celbarb('Davi'), 'data', celdia(),
  'inicio', '16:00', 'fim', '17:00', 'motivo', 'Dentista')));
select chk('o Davi bloqueia a própria coluna pelo celular: avisa o dono e quem vê tudo; nenhum aparelho do Davi',
  celok('g4') and celok('b1') and celquem(celnot('bloqueio')) = 'd1,d2,t1', jsonb_build_object('r', celv('b1'), 'quem', celquem(celnot('bloqueio'))));
insert into celr values ('b2', celdono('bloquear', jsonb_build_object('data', celdia(1), 'inicio', '12:00', 'fim', '13:00', 'motivo', 'Reunião')));
select chk('o dono bloqueia a casa toda: avisa toda a equipe; nenhum aparelho do dono',
  celok('b2') and celquem(celnot('bloqueio')) = 'f1,g1,g4,r1,t1', jsonb_build_object('r', celv('b2'), 'quem', celquem(celnot('bloqueio'))));
select ag_n_add(celb(), 'fila', 'Fila de espera', null, 'Cliente Fila · qualquer profissional', null, null, celdia(), null);
select chk('fila sem preferência: dono, quem cuida da fila e quem vê tudo', celquem(celnot('fila')) = 'd1,d2,f1,t1', to_jsonb(celquem(celnot('fila'))));
select ag_n_add(celb(), 'fila', 'Fila de espera', null, 'Cliente Fila · Rangel', null, celbarb('Rangel'), celdia(), null);
select chk('fila querendo o Rangel: dono e quem vê tudo (o Rangel não cuida da fila)', celquem(celnot('fila')) = 'd1,d2,t1', to_jsonb(celquem(celnot('fila'))));
select ag_n_add(celb(), 'pagamento', 'Mensalidade paga', null, 'Cliente Clube · R$ 100,00', null, null, ag_hoje(), null);
select chk('pagamento do clube: só o dono (sem "clube" ou "caixa", quem vê tudo não recebe)', celquem(celnot('pagamento')) = 'd1,d2',
  to_jsonb(celquem(celnot('pagamento'))));
select ag_n_add(celb(), 'pagamento', 'Pagamento online', null, 'Cliente · Davi · R$ 45,00', null, celbarb('Davi'), celdia(), null);
select chk('pagamento de um horário do Davi: dono, Davi (2 aparelhos) e quem vê tudo', celquem(celnot('pagamento')) = 'd1,d2,g1,g4,t1',
  to_jsonb(celquem(celnot('pagamento'))));
select ag_n_add(celb(), 'desbloqueio', 'Horário liberado', null, 'Rangel · 16:00', null, celbarb('Rangel'), celdia(), null);
select chk('horário liberado na coluna do Rangel: vai como bloqueio para o dono, o Rangel e quem vê tudo', celquem(celnot('desbloqueio')) = 'd1,d2,r1,t1',
  to_jsonb(celquem(celnot('desbloqueio'))));
do $$ begin
  perform ag_n_add(celb(), 'novo', 'Novo agendamento pelo site', 'Novo agendamento recorrente', 'Cliente Rec · Rangel · ' || to_char(d, 'DD/MM'),
                   'Cliente Rec · Rangel · 10:00', celbarb('Rangel'), d, null)
     from (select celdia(7 * g) d from generate_series(0, 2) g) x;
end $$;
insert into celr values ('rec', to_jsonb(celnot('novo')));
select chk('recorrente: 3 datas viram um aviso só e cada aparelho recebe uma vez',
  celquem(celnot('novo')) = 'd1,d2,r1,t1' and (select qtd from ag_notificacoes where id = celnot('novo')) = 3,
  jsonb_build_object('quem', celquem(celnot('novo')), 'n', (select to_jsonb(n) from ag_notificacoes n where id = celnot('novo'))));
insert into celr values ('w0', to_jsonb(celacordou()));
do $$ begin
  perform ag_n_add(celb(), 'fila', 'Fila de espera', null, 'Cliente W1', null, null, celdia(), null);
  perform ag_n_add(celb(), 'cancelado', 'Agendamento cancelado', null, 'Cliente W2 · Davi', null, celbarb('Davi'), celdia(), null);
end $$;
select chk('dois avisos na mesma operação: acorda a função uma vez só', celacordou() = celnum('w0') + 1
  and celquem(celnot('cancelado')) = 'd1,d2,g1,g4,t1', jsonb_build_object('acordou', celacordou() - celnum('w0'), 'quem', celquem(celnot('cancelado'))));
do $$ begin
  perform ag_n_add(celb(), 'xyz', 'Outro aviso', null, 'não vai para o celular', null, null, celdia(), null);
exception when others then null; end $$;
select chk('tipo de aviso que não vai para o celular: nada entra na fila',
  not exists(select 1 from ag_push_fila f join ag_notificacoes n on n.id = f.notificacao_id where n.tipo = 'xyz'));
-- acesso desligado: o aparelho para de receber; religado, volta
insert into celr values ('ina1', celdono('usuario_salvar', jsonb_build_object('id', celusu('prangel'), 'nome', 'Rangel', 'login', 'prangel',
  'barbeiro_id', celbarb('Rangel'), 'ativo', false, 'perms', '{"faturamento":false}'::jsonb)));
select ag_n_add(celb(), 'novo', 'Novo agendamento pelo site', null, 'Cliente Ina · Rangel · 11:00', null, celbarb('Rangel'), celdia(), null);
select chk('acesso desligado: o celular dele não recebe', celok('ina1') and celquem(celnot('novo')) = 'd1,d2,t1',
  jsonb_build_object('r', celv('ina1'), 'quem', celquem(celnot('novo'))));
insert into celr values ('ina2', celdono('usuario_salvar', jsonb_build_object('id', celusu('prangel'), 'nome', 'Rangel', 'login', 'prangel',
  'barbeiro_id', celbarb('Rangel'), 'ativo', true, 'perms', '{"faturamento":false}'::jsonb)));
update celtk set t = ag_painel_entrar(celb(), 'prangel', 'senha123', 'disp-prangel')->>'token' where k = 'prangel';
select ag_n_add(celb(), 'novo', 'Novo agendamento pelo site', null, 'Cliente Ina · Rangel · 11:30', null, celbarb('Rangel'), celdia(), null);
select chk('acesso religado: volta a receber', celok('ina2') and celtok('prangel') is not null and celquem(celnot('novo')) = 'd1,d2,r1,t1',
  to_jsonb(celquem(celnot('novo'))));
-- o celular nunca atrapalha a operação: mesmo com erro na fila do celular, o bloqueio e o aviso do painel ficam
insert into celr values ('qb0', to_jsonb(celnot('bloqueio')));
alter table ag_push_fila add constraint ag_push_fila_quebra check (false) not valid;
insert into celr values ('qb1', celdono('bloquear', jsonb_build_object('data', celdia(2), 'inicio', '12:00', 'fim', '13:00', 'motivo', 'Teste quebra')));
select chk('erro na fila do celular: o bloqueio e o aviso do painel continuam', celok('qb1') and celnot('bloqueio') > celnum('qb0')
  and celquem(celnot('bloqueio')) = '', celv('qb1'));
alter table ag_push_fila drop constraint ag_push_fila_quebra;
select chk('fora do painel não fica ninguém marcado como "quem fez"', coalesce(current_setting('ag.eu', true), '') = '');

-- ---------------------------------------------------------------- 7) chave do servidor (VAPID), antes de existir
insert into celr values ('k0', to_jsonb(celacordou()));
insert into celr values ('k1', ag_push_tick());
select chk('relógio sem a chave do servidor: pede à função (acorda)', (celv('k1')->>'acordou')::boolean and celacordou() = celnum('k0') + 1
  and (select vapid_pedido_em is not null from ag_push_sistema), celv('k1'));
insert into celr values ('k2', ag_push_tick());
select chk('relógio: não pede de novo antes de 10 minutos', not (celv('k2')->>'acordou')::boolean and celacordou() = celnum('k0') + 1, celv('k2'));
select chk('chave do servidor: com a chave errada não mostra nada', ag_push_vapid('errada') = '{"ok":false,"motivo":"chave"}'::jsonb);
select chk('chave do servidor: ainda não existe', (ag_push_vapid(celchave())->>'ok')::boolean and ag_push_vapid(celchave())->'publica' = 'null'::jsonb);
insert into celr values ('vp1', ag_push_vapid_salvar(celchave(), left(celkey('v'), 86), celjwk('v')));
select chk('chave do servidor: pública com tamanho errado é recusada', celmot('vp1') = 'chave_invalida', celv('vp1'));
insert into celr values ('vp2', ag_push_vapid_salvar(celchave(), celkey('v'), celjwk('v') || '{"kty":"RSA"}'));
select chk('chave do servidor: privada que não é EC P-256 é recusada', celmot('vp2') = 'chave_invalida', celv('vp2'));
insert into celr values ('vp2b', ag_push_vapid_salvar(celchave(), celkey('v'), celjwk('v') || '{"d":"curta"}'));
select chk('chave do servidor: privada com tamanho errado é recusada', celmot('vp2b') = 'chave_invalida', celv('vp2b'));
insert into celr values ('vp3', ag_push_vapid_salvar('errada', celkey('v'), celjwk('v')));
select chk('chave do servidor: sem a chave que acorda a função, não grava', celmot('vp3') = 'chave'
  and (select vapid_publica is null from ag_push_sistema), celv('vp3'));
insert into celr values ('vp4', ag_push_vapid_salvar(celchave(), celkey('v'), celjwk('v')));
select chk('chave do servidor: grava (a privada só com o necessário) e devolve a pública', celok('vp4') and celv('vp4')->>'publica' = celkey('v')
  and (select vapid_privada = jsonb_build_object('kty', 'EC', 'crv', 'P-256', 'x', celjwk('v')->>'x', 'y', celjwk('v')->>'y', 'd', celjwk('v')->>'d')
        from ag_push_sistema)
  and celv('vp4')->>'assunto' like 'https://%', celv('vp4') - 'privada');
insert into celr values ('vp5', ag_push_vapid_salvar(celchave(), celkey('w'), celjwk('w')));
select chk('chave do servidor: a segunda gravação não troca (fica a primeira)', celv('vp5')->>'publica' = celkey('v')
  and (select vapid_publica = celkey('v') from ag_push_sistema), celv('vp5') - 'privada');
insert into celr values ('vp6', celdono('push_info'));
select chk('info: com a chave pronta, o painel recebe a pública (nunca a privada)', celv('vp6')->>'publica' = celkey('v')
  and position(celjwk('v')->>'d' in celv('vp6')::text) = 0, celv('vp6'));

-- ---------------------------------------------------------------- 8) envio: lote e resposta de cada aparelho
insert into celr values ('l0', ag_push_lote('errada'));
select chk('lote: chave errada não leva nada', celmot('l0') = 'chave' and not celok('l0'), celv('l0'));
insert into celr values ('l1', ag_push_lote(celchave(), 3));
select chk('lote: separa no máximo o pedido, do mais antigo ao mais novo, e marca como saindo',
  celok('l1') and jsonb_array_length(celv('l1')->'itens') = 3
  and (select count(*) from ag_push_fila where status = 'enviando') = 3
  and (select bool_and(tentativas = 1 and pego_em is not null) from ag_push_fila where status = 'enviando')
  and (celv('l1')->'itens'->0->>'id')::bigint < (celv('l1')->'itens'->1->>'id')::bigint, celv('l1'));
select chk('lote: cada item leva o endereço, as chaves, o texto do aviso e o link que abre o aviso',
  (select bool_and(x->>'endpoint' like 'https://fcm.googleapis.com/%' and x->>'p256dh' ~ '^[A-Za-z0-9_-]{87}$' and length(x->>'auth') = 22
     and x->>'url' = '/?aviso=' || (x->>'aviso') and x->>'tag' = 'n' || (x->>'aviso') and (x->>'ttl')::int = 21600
     and x->>'urgencia' = 'high' and coalesce(x->>'titulo', '') <> '' and coalesce(x->>'texto', '') <> '')
     from jsonb_array_elements(celv('l1')->'itens') x), celv('l1'));
insert into celr values ('l2', ag_push_lote(celchave(), 200));
select chk('lote: o resto sai no segundo lote e não sobra nada esperando', celok('l2') and jsonb_array_length(celv('l2')->'itens') > 10
  and not exists(select 1 from ag_push_fila where status = 'pendente'), to_jsonb(jsonb_array_length(celv('l2')->'itens')));
select chk('lote: o aviso recorrente sai com o texto final (3 datas)', exists(select 1 from jsonb_array_elements((celv('l1')->'itens') || (celv('l2')->'itens')) x
   where (x->>'aviso')::bigint = celnum('rec') and x->>'titulo' = 'Novo agendamento recorrente' and x->>'texto' like '%3 datas%'));
insert into celr values ('l3', ag_push_lote(celchave(), 200));
select chk('lote: sem nada esperando, volta vazio', celok('l3') and celv('l3')->'itens' = '[]'::jsonb, celv('l3'));
insert into celfx select 'ok', min(id) from ag_push_fila where inscricao_id = celid('g1') and status = 'enviando';
insert into celfx select 'saiu', min(id) from ag_push_fila where inscricao_id = celid('d2') and status = 'enviando';
insert into celfx select 'rede', min(id) from ag_push_fila where inscricao_id = celid('t1') and status = 'enviando';
insert into celfx select 'ruim', min(id) from ag_push_fila where inscricao_id = celid('f1') and status = 'enviando';
insert into celr values ('rs0', ag_push_resultado(celchave(), jsonb_build_array(
  jsonb_build_object('id', celfid('ok'), 'http', 201),
  jsonb_build_object('id', celfid('saiu'), 'http', 410, 'erro', 'Gone'),
  jsonb_build_object('id', celfid('rede'), 'http', 503, 'erro', 'Service Unavailable'),
  jsonb_build_object('id', celfid('ruim'), 'http', 400, 'erro', 'Bad Request'),
  jsonb_build_object('id', 999999999, 'http', 201))));
select chk('resposta: conta só os que estavam saindo', celok('rs0') and (celv('rs0')->>'n')::int = 4, celv('rs0'));
select chk('resposta 201: entregue e o aparelho fica em dia', (celf('ok')).status = 'enviado' and (celf('ok')).enviado_em is not null
  and (celi('g1')).ultimo_ok is not null and (celi('g1')).falhas = 0, to_jsonb(celf('ok')));
select chk('resposta 410: o aparelho saiu das notificações e fica desligado', (celf('saiu')).status = 'expirado'
  and not (celi('d2')).ativo and (celi('d2')).ultimo_erro like '%410%', to_jsonb(celi('d2')));
select chk('resposta 503: volta para a fila, para tentar de novo em 30 segundos', (celf('rede')).status = 'pendente'
  and (celf('rede')).http = 503 and (celf('rede')).enviar_em > now() + interval '20 seconds' and (celi('t1')).ativo, to_jsonb(celf('rede')));
select chk('resposta 400: não entregue, conta a falha e o aparelho continua', (celf('ruim')).status = 'falhou'
  and (celi('f1')).falhas = 1 and (celi('f1')).ativo and (celi('f1')).ultimo_erro like '400:%', to_jsonb(celi('f1')));
insert into celr values ('rt1', ag_push_lote(celchave(), 200));
select chk('nova tentativa: antes da hora, não sai', celv('rt1')->'itens' = '[]'::jsonb, celv('rt1'));
update ag_push_fila set enviar_em = now() - interval '1 second' where id = celfid('rede');
insert into celr values ('rt2', ag_push_lote(celchave(), 200));
select chk('nova tentativa: na hora, sai de novo (tentativa 2)', jsonb_array_length(celv('rt2')->'itens') = 1
  and (celf('rede')).tentativas = 2, celv('rt2'));
insert into celr values ('rt3', ag_push_resultado(celchave(), jsonb_build_array(jsonb_build_object('id', celfid('rede'), 'http', 429))));
select chk('nova tentativa: 429 (muitos envios) também espera e tenta de novo', (celf('rede')).status = 'pendente'
  and (celf('rede')).enviar_em > now() + interval '100 seconds', to_jsonb(celf('rede')));
update ag_push_fila set enviar_em = now() - interval '1 second' where id = celfid('rede');
insert into celr values ('rt4', ag_push_lote(celchave(), 200));
insert into celr values ('rt5', ag_push_resultado(celchave(), jsonb_build_array(jsonb_build_object('id', celfid('rede'), 'erro', 'tempo esgotado'))));
select chk('nova tentativa: na 3ª sem resposta, desiste e conta a falha', (celf('rede')).status = 'falhou' and (celf('rede')).tentativas = 3
  and (celi('t1')).falhas = 1 and (celi('t1')).ativo, to_jsonb(celf('rede')));
insert into celfx select 'preso', min(id) from ag_push_fila where status = 'enviando';
update ag_push_fila set pego_em = now() - interval '3 minutes' where id = celfid('preso');
insert into celr values ('st1', ag_push_lote(celchave(), 200));
select chk('a função caiu no meio: depois de 2 minutos, o envio volta e sai de novo', (celf('preso')).status = 'enviando'
  and (celf('preso')).tentativas = 2 and exists(select 1 from jsonb_array_elements(celv('st1')->'itens') x where (x->>'id')::bigint = celfid('preso')),
  jsonb_build_object('f', to_jsonb(celf('preso')), 'lote', celv('st1')));
insert into celfx select 'velho', min(id) from ag_push_fila where status = 'enviando' and id <> celfid('preso');
update ag_push_fila set status = 'pendente', criado_em = now() - interval '7 hours' where id = celfid('velho');
with x as (insert into ag_push_fila(barbearia_id, inscricao_id, titulo, texto, tag) values (celb(), celid('d2'), 'Teste', 'Aparelho desligado', 'outro') returning id)
insert into celfx select 'desl', id from x;
with x as (insert into ag_push_fila(barbearia_id, inscricao_id, titulo, texto, tag, status, criado_em)
           values (celb(), celid('g1'), 'Teste', 'Antigo', 'outro', 'enviado', now() - interval '16 days') returning id)
insert into celfx select 'antigo', id from x;
with x as (insert into ag_push_fila(barbearia_id, inscricao_id, titulo, texto, url, tag) values (celb(), celid('g1'), 'Teste', 'Outro', '/#agenda', 'outro') returning id)
insert into celfx select 'outro', id from x;
insert into celr values ('ex1', ag_push_lote(celchave(), 200));
select chk('aviso com mais de 6 horas na fila não sai mais', (celf('velho')).status = 'expirado' and (celf('velho')).erro = 'venceu na fila',
  to_jsonb(celf('velho')));
select chk('aparelho desligado: o que estava esperando não sai', (celf('desl')).status = 'expirado' and (celf('desl')).erro = 'aparelho desligado',
  to_jsonb(celf('desl')));
select chk('a fila guarda 15 dias', (celf('antigo')).id is null);
select chk('lote: mensagem que não é aviso vai com o próprio título, o link dela e validade de 12 horas',
  exists(select 1 from jsonb_array_elements(celv('ex1')->'itens') x where (x->>'id')::bigint = celfid('outro')
    and x->>'titulo' = 'Teste' and x->>'texto' = 'Outro' and x->>'url' = '/#agenda' and (x->>'ttl')::int = 43200
    and x->'aviso' = 'null'::jsonb and x->>'tag' = 'outro'), celv('ex1'));
update ag_push_inscricoes set falhas = 9 where id = celid('f1');
with x as (insert into ag_push_fila(barbearia_id, inscricao_id, titulo, texto, tag) values (celb(), celid('f1'), 'Teste', 'Falha', 'outro') returning id)
insert into celfx select 'f10', id from x;
insert into celr values ('f10a', ag_push_lote(celchave(), 200));
insert into celr values ('f10b', ag_push_resultado(celchave(), jsonb_build_array(jsonb_build_object('id', celfid('f10'), 'http', 403, 'erro', 'Forbidden'))));
select chk('10 falhas seguidas: o aparelho é desligado', not (celi('f1')).ativo and (celi('f1')).falhas = 10, to_jsonb(celi('f1')));
select chk('resposta: chave errada', ag_push_resultado('errada', '[]') = '{"ok":false,"motivo":"chave"}'::jsonb);
select chk('resposta: dados que não são lista', ag_push_resultado(celchave(), '{}') = '{"ok":false,"motivo":"dados"}'::jsonb);

-- ---------------------------------------------------------------- 9) relógio com a chave pronta
update ag_push_fila set status = 'enviado' where status in ('pendente', 'enviando');
insert into celr values ('k3', ag_push_tick());
select chk('relógio com a chave e nada na fila: não acorda', not (celv('k3')->>'acordou')::boolean, celv('k3'));
insert into ag_push_fila(barbearia_id, inscricao_id, titulo, texto, tag) values (celb(), celid('g1'), 'Teste', 'Sobrou', 'outro');
insert into celr values ('k4', to_jsonb(celacordou()));
insert into celr values ('k5', ag_push_tick());
select chk('relógio: sobrou aviso na fila, acorda a função', (celv('k5')->>'acordou')::boolean and celacordou() = celnum('k4') + 1, celv('k5'));
update ag_push_fila set status = 'enviado' where status = 'pendente';

-- ---------------------------------------------------------------- 10) "Enviar teste"
insert into celr values ('te1', celeq('pdavi', 'push_teste', jsonb_build_object('id', celid('g1'))));
select chk('teste: entra na fila do próprio aparelho, com o nome da barbearia', celok('te1')
  and exists(select 1 from ag_push_fila where inscricao_id = celid('g1') and tag = 'teste' and titulo = 'Notificações ligadas'
             and texto like '%' || (select barbearia_nome from ag_config where barbearia_id = celb()) || '%' and status = 'pendente'), celv('te1'));
insert into celr select 'te' || g, celeq('pdavi', 'push_teste', jsonb_build_object('id', celid('g1'))) from generate_series(2, 6) g;
select chk('teste: até 5 a cada 10 minutos', celok('te5') and celmot('te6') = 'limite', jsonb_build_array(celv('te5'), celv('te6')));
insert into celr values ('te7', celeq('pdavi', 'push_teste', jsonb_build_object('id', celid('d1'))));
select chk('teste: não manda para aparelho de outra pessoa', celmot('te7') = 'nao_encontrado', celv('te7'));
insert into celr values ('te8', ag_push_lote(celchave(), 200));
select chk('teste: sai com validade de 10 minutos e abre o painel', jsonb_array_length(celv('te8')->'itens') = 5
  and (select bool_and(x->>'tag' = 'teste' and (x->>'ttl')::int = 600 and x->>'url' = '/' and x->'aviso' = 'null'::jsonb)
         from jsonb_array_elements(celv('te8')->'itens') x), celv('te8'));
update ag_push_fila set status = 'enviado' where status = 'enviando';

-- ---------------------------------------------------------------- 11) resumo do dia
insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, is_clube, status, origem)
values (celb(), celbarb('Davi'), 'Resumo A', '11900000391', ag_chave('11900000391'), celdia(30), '09:00', '09:30', 30, false, 'concluido', 'painel'),
       (celb(), celbarb('Davi'), 'Resumo B', '11900000392', ag_chave('11900000392'), celdia(30), '10:00', '10:30', 30, true, 'concluido', 'painel'),
       (celb(), celbarb('Rangel'), 'Resumo C', '11900000393', ag_chave('11900000393'), celdia(30), '14:00', '14:30', 30, false, 'concluido', 'painel'),
       (celb(), celbarb('Rael'), 'Resumo D', '11900000394', ag_chave('11900000394'), celdia(30), '11:00', '11:30', 30, false, 'nao_compareceu', 'painel'),
       (celb(), celbarb('Davi'), 'Resumo E', '11900000395', ag_chave('11900000395'), celdia(31), '09:00', '09:30', 30, false, 'confirmado', 'painel');
insert into ag_pagamentos(barbearia_id, agendamento_id, data, forma_nome, valor)
select celb(), id, celdia(30), 'Dinheiro', 60 from ag_agendamentos where cliente_nome = 'Resumo A' and data = celdia(30);
insert into ag_pagamentos(barbearia_id, venda_ref, data, forma_nome, valor) values (celb(), gen_random_uuid(), celdia(30), 'Pix', 40);
delete from ag_push_fila;
insert into celr values ('rz1', to_jsonb(ag_push_resumo(celb(), celdia(30))));
select chk('resumo: dono, quem vê os relatórios, o Davi (2 aparelhos) e o Rangel (aparelhos desligados ficam de fora)',
  celnum('rz1') = 5 and celquem_tag('resumo') = 'd1,g1,g4,r1,t1', jsonb_build_object('n', celv('rz1'), 'quem', celquem_tag('resumo')));
select chk('resumo do dono: faturamento, atendimentos (clube e avulso), faltas e quantos amanhã',
  (celresumo('d1')).texto = 'R$ 100,00 em 3 atendimentos (1 clube, 2 avulso) · 1 falta · Amanhã: 1 marcado'
  and (celresumo('d1')).titulo = 'Resumo de hoje · ' || ag_n_dia(celdia(30)) and (celresumo('d1')).url = '/#relatorio', to_jsonb(celresumo('d1')));
select chk('resumo de quem vê os relatórios: o mesmo da casa', (celresumo('t1')).texto = (celresumo('d1')).texto, to_jsonb(celresumo('t1')));
select chk('resumo do barbeiro: só os números dele, com o faturamento dele', (celresumo('g1')).texto = 'Você: 2 atendimentos · R$ 60,00 · Amanhã: 1 marcado com você'
  and (celresumo('g1')).url = '/#agenda', to_jsonb(celresumo('g1')));
select chk('resumo do barbeiro sem "faturamento": sem valores', (celresumo('r1')).texto = 'Você: 1 atendimento · Amanhã: 0 marcados com você', to_jsonb(celresumo('r1')));
select chk('resumo: sai com prioridade normal e validade de 12 horas', exists(select 1 from jsonb_array_elements(ag_push_lote(celchave(), 200)->'itens') x
  where x->>'tag' = 'resumo' and x->>'urgencia' = 'normal' and (x->>'ttl')::int = 43200));
insert into celr values ('rz2', celeq('pdavi', 'push_preferencias', jsonb_build_object('id', celid('g4'), 'tipos', '["novo"]'::jsonb)));
delete from ag_push_fila;
insert into celr values ('rz3', to_jsonb(ag_push_resumo(celb(), celdia(30))));
select chk('resumo: quem desmarcou o resumo no aparelho não recebe nele', celok('rz2') and celnum('rz3') = 4 and celquem_tag('resumo') = 'd1,g1,r1,t1',
  to_jsonb(celquem_tag('resumo')));
insert into celr values ('rz4', to_jsonb(ag_push_resumo(celb(), celdia(60))));
select chk('resumo: dia sem movimento não manda nada', celnum('rz4') = 0 and (select count(*) from ag_push_fila where tag = 'resumo') = 4);
insert into celr values ('rc0', celeq('pdavi', 'push_config_salvar', '{"resumo_hora":"18:00"}'));
select chk('ajuste do resumo: a equipe sem "config" não muda', celmot('rc0') = 'permissao', celv('rc0'));
insert into celr values ('rc1', celdono('push_config_salvar', '{"resumo_hora":"09:00"}'));
insert into celr values ('rc2', ag_push_tick());
select chk('relógio: passou da hora do resumo, faz o resumo de hoje', celok('rc1')
  and (select resumo_dia = ag_hoje() from ag_push_config where barbearia_id = celb()), celv('rc2'));
insert into celr values ('rc3', ag_push_tick());
select chk('relógio: no mesmo dia não repete o resumo', (celv('rc3')->>'resumos')::int = 0, celv('rc3'));
insert into celr values ('rc4', celdono('push_config_salvar', '{"resumo_ligado":false,"resumo_hora":"21:30"}'));
insert into celr values ('rc5', celdono('push_config_salvar', '{"resumo_hora":"25:00"}'));
insert into celr values ('rc6', celdono('push_info'));
select chk('ajuste do resumo: o dono desliga e muda a hora (hora inválida não muda nada)', celok('rc4') and celok('rc5')
  and celv('rc6')->'resumo' = '{"hora":"21:30","ligado":false}'::jsonb, celv('rc6'));
update ag_push_config set resumo_dia = null, resumo_hora = '00:00' where barbearia_id = celb();
insert into celr values ('rc7', ag_push_tick());
select chk('resumo desligado: o relógio não faz', (select resumo_dia is null from ag_push_config where barbearia_id = celb()), celv('rc7'));

-- ---------------------------------------------------------------- 12) segurança
select chk('segurança: a chave que acorda a função tem 48 caracteres', length(celchave()) = 48);
set role anon;
do $$ begin
  perform 1 from ag_push_inscricoes limit 1;
  perform chk('segurança: o público não lê os aparelhos', false);
exception when insufficient_privilege then perform chk('segurança: o público não lê os aparelhos', true); end $$;
do $$ begin
  perform 1 from ag_push_sistema limit 1;
  perform chk('segurança: o público não lê as chaves do servidor', false);
exception when insufficient_privilege then perform chk('segurança: o público não lê as chaves do servidor', true); end $$;
do $$ begin
  perform 1 from ag_push_fila limit 1;
  perform chk('segurança: o público não lê a fila do celular', false);
exception when insufficient_privilege then perform chk('segurança: o público não lê a fila do celular', true); end $$;
do $$ begin
  perform 1 from ag_push_config limit 1;
  perform chk('segurança: o público não lê o ajuste do resumo', false);
exception when insufficient_privilege then perform chk('segurança: o público não lê o ajuste do resumo', true); end $$;
do $$ begin
  perform ag_push_lote('x');
  perform chk('segurança: o público não pega o lote de envio', false);
exception when insufficient_privilege then perform chk('segurança: o público não pega o lote de envio', true); end $$;
do $$ begin
  perform ag_push_vapid('x');
  perform chk('segurança: o público não pede a chave do servidor', false);
exception when insufficient_privilege then perform chk('segurança: o público não pede a chave do servidor', true); end $$;
do $$ begin
  perform ag_push_resultado('x', '[]');
  perform chk('segurança: o público não manda resposta de envio', false);
exception when insufficient_privilege then perform chk('segurança: o público não manda resposta de envio', true); end $$;
do $$ begin
  perform ag_push_tick();
  perform chk('segurança: o público não chama o relógio', false);
exception when insufficient_privilege then perform chk('segurança: o público não chama o relógio', true); end $$;
do $$ begin
  perform ag_push_resumo('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', current_date);
  perform chk('segurança: o público não manda resumo', false);
exception when insufficient_privilege then perform chk('segurança: o público não manda resumo', true); end $$;
do $$ begin
  perform ag_x_push_inscrever('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', '{}');
  perform chk('segurança: o público não ativa aparelho sem senha', false);
exception when insufficient_privilege then perform chk('segurança: o público não ativa aparelho sem senha', true); end $$;
do $$ begin
  perform chk('segurança: senha errada não vê os aparelhos',
    ag_adm('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', 'errada', 'push_info')->>'motivo' = 'senha');
exception when others then perform chk('segurança: senha errada não vê os aparelhos', false, to_jsonb(sqlerrm)); end $$;
do $$ begin
  perform chk('segurança: como público, o painel com a senha do dono vê os aparelhos',
    (ag_adm('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', 'TROQUE-ESTA-SENHA', 'push_info')->>'ok')::boolean);
exception when others then perform chk('segurança: como público, o painel com a senha do dono vê os aparelhos', false, to_jsonb(sqlerrm)); end $$;
reset role;
set role service_role;
do $$ begin
  perform chk('segurança: a chave de serviço (função ag-push) chama o lote, mas precisa da chave que acorda',
    ag_push_lote('x')->>'motivo' = 'chave' and ag_push_vapid('x')->>'motivo' = 'chave');
exception when others then perform chk('segurança: a chave de serviço (função ag-push) chama o lote, mas precisa da chave que acorda', false, to_jsonb(sqlerrm)); end $$;
reset role;

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
