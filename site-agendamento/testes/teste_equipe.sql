\set QUIET on
-- ===== Acesso da equipe (018): usuário e senha de cada barbeiro, permissões escolhidas pelo dono =====
-- Roda depois de teste_site_redes.sql, com a 018 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Telefones 1190000035x (nenhum outro teste usa). Quarta-feira daqui a 7 semanas.
-- Saulo e Gustavo trabalham 08:30-12:00 e 13:30-19:00.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table te_r(k text primary key, v jsonb);
create temp table te_tok(k text primary key, t text);
create or replace function ter(p text) returns jsonb language sql as $$ select v from te_r where k = p $$;
create or replace function te_ok(k text) returns boolean language sql as $$ select coalesce((ter(k)->>'ok')::boolean, false) $$;
create or replace function te_mot(k text) returns text language sql as $$ select ter(k)->>'motivo' $$;
create or replace function tk(p text) returns text language sql as $$ select t from te_tok where k = p $$;
create or replace function te_dia(k int default 0) returns date language sql as
$$ select ag_hoje() + 49 + ((3 - extract(dow from ag_hoje() + 49)::int + 7) % 7) + k $$;
-- chama o painel como alguém da equipe (pelo código da sessão)
create or replace function te(p_tok text, acao text, d jsonb default '{}') returns jsonb language sql as
$$ select ag_adm('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid, p_tok, acao, d) $$;
create or replace function te_entrar(p_login text, p_senha text) returns jsonb language sql as
$$ select ag_painel_entrar('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid, p_login, p_senha, 'aparelho-teste') $$;
create or replace function te_ag(p_tok text, p_barb text, p_ini text, p_tel text) returns jsonb language sql as
$$ select te(p_tok, 'agendar', jsonb_build_object('barbeiro_id', bid(p_barb), 'data', te_dia(), 'inicio', p_ini,
     'servicos', jsonb_build_array(sid('Corte de cabelo')), 'cliente_nome', 'Cliente Equipe', 'cliente_telefone', p_tel,
     'atraso_ok', true)) $$;
create or replace function te_id(k text) returns uuid language sql as $$ select (ter(k)->'criados'->0->>'id')::uuid $$;

-- ---------------------------------------------------------------- 1) o dono cria os acessos
insert into te_r values ('eq0', tt('equipe'));
select chk('equipe: começa sem ninguém e com a lista das 12 permissões',
  te_ok('eq0') and jsonb_array_length(ter('eq0')->'itens') = 0 and jsonb_array_length(ter('eq0')->'perms_lista') = 12, ter('eq0'));
insert into te_r values ('u1', tt('usuario_salvar', jsonb_build_object('nome', 'Saulo', 'login', '  Saulo ', 'senha', 'corte123',
  'barbeiro_id', bid('Saulo'), 'perms', '{}'::jsonb)));
select chk('equipe: dono cria o acesso do Saulo (usuário fica minúsculo, permissões padrão)',
  te_ok('u1') and (select login = 'saulo' and barbeiro_id = bid('Saulo') and senha_hash <> 'corte123' from ag_usuarios where id = (ter('u1')->>'id')::uuid), ter('u1'));
insert into te_r values ('u2', tt('usuario_salvar', jsonb_build_object('nome', 'Recepção', 'login', 'recepcao', 'senha', 'balcao99',
  'perms', '{"agenda_todos":true,"agendar":true,"remarcar":true,"fila":true,"clientes":true,"bloquear":false,"finalizar":false,"faturamento":false}'::jsonb)));
select chk('equipe: acesso sem profissional ligado (recepção)', te_ok('u2'), ter('u2'));
insert into te_r values ('v1', tt('usuario_salvar', jsonb_build_object('nome', 'X', 'login', 'saulo', 'senha', 'outra123')));
select chk('equipe: usuário repetido é recusado', te_mot('v1') = 'login_usado', ter('v1'));
insert into te_r values ('v2', tt('usuario_salvar', jsonb_build_object('nome', 'X', 'login', 'outro', 'senha', 'outra123', 'barbeiro_id', bid('Saulo'))));
select chk('equipe: o mesmo profissional não ganha dois acessos', te_mot('v2') = 'barbeiro_tem_acesso', ter('v2'));
insert into te_r values ('v3', tt('usuario_salvar', jsonb_build_object('nome', 'X', 'login', 'zé lucas', 'senha', 'outra123')));
select chk('equipe: usuário com espaço ou acento é recusado', te_mot('v3') = 'login', ter('v3'));
insert into te_r values ('v4', tt('usuario_salvar', jsonb_build_object('nome', 'X', 'login', 'curta', 'senha', '12345')));
select chk('equipe: senha com menos de 6 caracteres é recusada', te_mot('v4') = 'senha_curta', ter('v4'));
insert into te_r values ('v5', tt('usuario_salvar', jsonb_build_object('nome', '', 'login', 'semnome', 'senha', '123456')));
select chk('equipe: sem nome é recusado', te_mot('v5') = 'nome', ter('v5'));
insert into te_r values ('v6', tt('usuario_salvar', jsonb_build_object('nome', 'X', 'login', 'fantasma', 'senha', '123456',
  'barbeiro_id', '00000000-0000-4000-8000-000000000001')));
select chk('equipe: profissional que não existe é recusado', te_mot('v6') = 'barbeiro', ter('v6'));
insert into te_r values ('v7', tt('usuario_salvar', jsonb_build_object('nome', 'X', 'login', 'outrabarb', 'senha', '123456',
  'barbeiro_id', (select id from ag_barbeiros where barbearia_id = 'c1abe000-0000-4000-8000-000000000010' limit 1))));
select chk('equipe: profissional de outra barbearia é recusado', te_mot('v7') = 'barbeiro', ter('v7'));
select chk('equipe: nada foi criado pelas tentativas recusadas', (select count(*) from ag_usuarios) = 2);

-- ---------------------------------------------------------------- 2) login da equipe
insert into te_r values ('fd0', to_jsonb((select count(*) from ag_admin_falhas)));
insert into te_r values ('l1', te_entrar('saulo', 'errada'));
select chk('login: senha errada', not te_ok('l1') and te_mot('l1') = 'senha' and ter('l1') ? 'token' = false, ter('l1'));
insert into te_r values ('l2', te_entrar('ninguem', 'corte123'));
select chk('login: usuário que não existe dá a mesma resposta', te_mot('l2') = 'senha', ter('l2'));
insert into te_r values ('l3', te_entrar(' SAULO ', ' corte123 '));
select chk('login: certo (maiúsculas e espaços não atrapalham) devolve o código da sessão',
  te_ok('l3') and ter('l3')->>'token' like 'S1.%' and length(ter('l3')->>'token') = 51 and ter('l3')->>'nome' = 'Saulo', ter('l3'));
insert into te_tok values ('saulo', ter('l3')->>'token');
select chk('login: o banco guarda só o hash do código, não o código',
  not exists(select 1 from ag_sessoes where token_hash = tk('saulo'))
  and exists(select 1 from ag_sessoes where token_hash = encode(extensions.digest(tk('saulo'), 'sha256'), 'hex')));
select chk('login: as senhas erradas da equipe não contam na trava do dono',
  (select count(*) from ag_admin_falhas) = (ter('fd0'))::int);
insert into te_tok values ('rec', te_entrar('recepcao', 'balcao99')->>'token');
set role anon;
do $$ begin
  perform chk('login: o público consegue chamar o login da equipe',
    ag_painel_entrar('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', 'saulo', 'errada', null)->>'motivo' = 'senha');
exception when others then perform chk('login: o público consegue chamar o login da equipe', false, to_jsonb(sqlerrm)); end $$;
reset role;

-- ---------------------------------------------------------------- 3) o Saulo (padrão: só a agenda dele)
insert into te_r values ('d1', te(tk('saulo'), 'dados'));
select chk('saulo: dados dizem quem é ele e o que pode',
  te_ok('d1') and ter('d1')->'eu'->>'papel' = 'equipe' and ter('d1')->'eu'->>'barbeiro_id' = bid('Saulo')::text
  and ter('d1')->'eu'->'perms'->'agendar' = 'true'::jsonb and ter('d1')->'eu'->'perms'->'clube' = 'false'::jsonb, ter('d1')->'eu');
select chk('saulo: vê a comissão dele, não a dos colegas',
  (select bool_and(case when e->>'id' = bid('Saulo')::text then e ? 'comissao_servico' else not (e ? 'comissao_servico') and not (e ? 'telefone') end)
     from jsonb_array_elements(ter('d1')->'barbeiros') e)
  and jsonb_array_length(ter('d1')->'barbeiros') = (select count(*) from ag_barbeiros where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'));
insert into te_r values ('a1', te_ag(tk('saulo'), 'Saulo', '09:00', '11900000351'));
select chk('saulo: marca horário para ele mesmo', te_ok('a1') and te_id('a1') is not null, ter('a1'));
insert into te_r values ('a2', te_ag(tk('saulo'), 'Gustavo', '09:00', '11900000352'));
select chk('saulo: não marca na agenda do Gustavo', te_mot('a2') = 'permissao' and not exists(
  select 1 from ag_agendamentos where cliente_telefone like '%900000352%'), ter('a2'));
insert into te_r values ('ag', te_ag('TROQUE-ESTA-SENHA', 'Gustavo', '09:00', '11900000352'));
select chk('dono: marca na agenda do Gustavo (para os próximos testes)', te_ok('ag'), ter('ag'));
insert into te_r values ('bq', tt('bloquear', jsonb_build_object('barbeiro_id', bid('Gustavo'), 'data', te_dia(), 'inicio', '16:00', 'fim', '17:00', 'motivo', 'Médico')));
insert into te_r values ('bt', tt('bloquear', jsonb_build_object('data', te_dia(), 'inicio', '12:00', 'fim', '13:00', 'motivo', 'Reunião geral')));
insert into te_r values ('dia', te(tk('saulo'), 'dia', jsonb_build_object('data', te_dia())));
select chk('saulo: a agenda do dia mostra só os horários dele',
  te_ok('dia') and jsonb_array_length(ter('dia')->'agendamentos') = 1
  and ter('dia')->'agendamentos'->0->>'id' = te_id('a1')::text, ter('dia')->'agendamentos');
select chk('saulo: vê o bloqueio geral, não o bloqueio do Gustavo',
  jsonb_array_length(ter('dia')->'bloqueios') = 1 and ter('dia')->'bloqueios'->0->>'motivo' = 'Reunião geral', ter('dia')->'bloqueios');
select chk('saulo: o resumo do dia conta só os dele e o faturado é o dele',
  (ter('dia')->'resumo'->>'agendados')::int = 1 and ter('dia')->'resumo'->'faturado_proprio' = 'true'::jsonb
  and (ter('dia')->'resumo'->>'faturado')::numeric = 0, ter('dia')->'resumo');
insert into te_r values ('s1', te(tk('saulo'), 'status', jsonb_build_object('id', te_id('ag'), 'status', 'cancelado')));
select chk('saulo: não cancela horário do Gustavo', te_mot('s1') = 'permissao'
  and (select status from ag_agendamentos where id = te_id('ag')) = 'confirmado', ter('s1'));
insert into te_r values ('r1', te(tk('saulo'), 'remarcar', jsonb_build_object('id', te_id('a1'), 'barbeiro_id', bid('Gustavo'), 'inicio', '10:00')));
select chk('saulo: não passa um horário dele para o Gustavo', te_mot('r1') = 'permissao'
  and (select barbeiro_id from ag_agendamentos where id = te_id('a1')) = bid('Saulo'), ter('r1'));
insert into te_r values ('r2', te(tk('saulo'), 'remarcar', jsonb_build_object('id', te_id('a1'), 'inicio', '10:00')));
select chk('saulo: remarca o horário dele', te_ok('r2') and (select inicio from ag_agendamentos where id = te_id('a1')) = '10:00', ter('r2'));
insert into te_r values ('f1', te(tk('saulo'), 'finalizar', jsonb_build_object('id', te_id('ag'))));
select chk('saulo: não finaliza a comanda do Gustavo', te_mot('f1') = 'permissao', ter('f1'));
insert into te_r values ('c1', te(tk('saulo'), 'comanda_salvar', jsonb_build_object('id', te_id('ag'), 'obs', 'invadindo')));
select chk('saulo: não mexe na comanda do Gustavo', te_mot('c1') = 'permissao'
  and (select obs from ag_agendamentos where id = te_id('ag')) is null, ter('c1'));
insert into te_r values ('c2', te(tk('saulo'), 'comanda_salvar', jsonb_build_object('id', te_id('a1'), 'obs', 'Traz o filho')));
select chk('saulo: escreve observação na comanda dele', te_ok('c2')
  and (select obs from ag_agendamentos where id = te_id('a1')) = 'Traz o filho', ter('c2'));
insert into te_r values ('b1', te(tk('saulo'), 'bloquear', jsonb_build_object('barbeiro_id', bid('Saulo'), 'data', te_dia(), 'inicio', '17:00', 'fim', '17:30', 'motivo', 'Saída')));
select chk('saulo: bloqueia horário dele', te_ok('b1'), ter('b1'));
insert into te_r values ('b2', te(tk('saulo'), 'bloquear', jsonb_build_object('barbeiro_id', bid('Gustavo'), 'data', te_dia(), 'inicio', '18:00', 'fim', '18:30')));
select chk('saulo: não bloqueia o Gustavo', te_mot('b2') = 'permissao', ter('b2'));
insert into te_r values ('b3', te(tk('saulo'), 'bloquear', jsonb_build_object('data', te_dia(), 'inicio', '18:00', 'fim', '18:30')));
select chk('saulo: não bloqueia todos os profissionais de uma vez', te_mot('b3') = 'permissao', ter('b3'));
insert into te_r values ('b4', te(tk('saulo'), 'desbloquear', jsonb_build_object('id',
  (select id from ag_bloqueios where barbeiro_id = bid('Gustavo') and data = te_dia() and motivo = 'Médico'))));
select chk('saulo: não apaga bloqueio do Gustavo', te_mot('b4') = 'permissao'
  and exists(select 1 from ag_bloqueios where barbeiro_id = bid('Gustavo') and data = te_dia() and motivo = 'Médico'), ter('b4'));
insert into te_r values ('b5', te(tk('saulo'), 'desbloquear', jsonb_build_object('id',
  (select id from ag_bloqueios where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7' and barbeiro_id is null and data = te_dia()))));
select chk('saulo: não apaga o bloqueio geral', te_mot('b5') = 'permissao', ter('b5'));
insert into te_r values ('bl', te(tk('saulo'), 'bloqueios', jsonb_build_object('de', te_dia(), 'ate', te_dia())));
select chk('saulo: lista de bloqueios sem os do Gustavo', te_ok('bl')
  and not exists(select 1 from jsonb_array_elements(ter('bl')->'itens') e where e->>'barbeiro_id' = bid('Gustavo')::text), ter('bl'));

-- ---------------------------------------------------------------- 4) o que o padrão não deixa
insert into te_r values ('p1', te(tk('saulo'), 'equipe'));
insert into te_r values ('p2', te(tk('saulo'), 'usuario_salvar', jsonb_build_object('id', (select id from ag_usuarios where login = 'saulo'),
  'nome', 'Saulo', 'login', 'saulo', 'perms', '{"config":true,"clube":true}'::jsonb)));
insert into te_r values ('p3', te(tk('saulo'), 'config_salvar', '{"fechamento":"23:00"}'));
insert into te_r values ('p4', te(tk('saulo'), 'clientes'));
insert into te_r values ('p5', te(tk('saulo'), 'assinantes'));
insert into te_r values ('p6', te(tk('saulo'), 'caixa'));
insert into te_r values ('p7', te(tk('saulo'), 'fila'));
insert into te_r values ('p8', te(tk('saulo'), 'wa'));
insert into te_r values ('p9', te(tk('saulo'), 'servico_salvar', jsonb_build_object('id', sid('Corte de cabelo'), 'preco', 1)));
insert into te_r values ('pa', te(tk('saulo'), 'barbeiro_salvar', jsonb_build_object('id', bid('Saulo'), 'comissao_servico', 100)));
insert into te_r values ('pb', te(tk('saulo'), 'acao_que_nao_existe'));
select chk('saulo: sem permissão para equipe, configurações, clientes, clube, caixa, fila, WhatsApp, serviços e profissionais',
  te_mot('p1') = 'permissao' and te_mot('p2') = 'permissao' and te_mot('p3') = 'permissao' and te_mot('p4') = 'permissao'
  and te_mot('p5') = 'permissao' and te_mot('p6') = 'permissao' and te_mot('p7') = 'permissao' and te_mot('p8') = 'permissao'
  and te_mot('p9') = 'permissao' and te_mot('pa') = 'permissao' and te_mot('pb') = 'permissao',
  jsonb_build_array(ter('p1'), ter('p2'), ter('p3'), ter('p9'), ter('pb')));
select chk('saulo: as tentativas não mudaram nada (permissões, fechamento, comissão)',
  (select perms->>'config' is distinct from 'true' from ag_usuarios where login = 'saulo')
  and (select fechamento from ag_config where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7') <> '23:00'
  and (select comissao_servico from ag_barbeiros where id = bid('Saulo')) <> 100);
insert into te_r values ('cl', te(tk('saulo'), 'cliente', jsonb_build_object('chave', ag_chave('11900000351'))));
select chk('saulo: na comanda vê só as contagens do cliente, não a ficha',
  te_ok('cl') and ter('cl') ? 'contagem' and not (ter('cl') ? 'cliente') and not (ter('cl') ? 'historico'), ter('cl'));
insert into te_r values ('rl', te(tk('saulo'), 'relatorio', jsonb_build_object('de', te_dia() - 60, 'ate', te_dia())));
select chk('saulo: relatório mostra só o faturamento dele',
  te_ok('rl') and ter('rl')->'proprio' = 'true'::jsonb and not (ter('rl') ? 'bruto') and not (ter('rl') ? 'casa')
  and jsonb_array_length(ter('rl')->'barbeiros') = 1 and ter('rl')->'barbeiros'->0->>'barbeiro_id' = bid('Saulo')::text, ter('rl'));
insert into te_r values ('mt', te(tk('saulo'), 'metrics'));
select chk('saulo: números do topo sem assinantes, sem fila e com o faturado dele',
  te_ok('mt') and not (ter('mt') ? 'assinantes') and not (ter('mt') ? 'fila') and ter('mt')->'faturado_proprio' = 'true'::jsonb, ter('mt'));
insert into te_r values ('nt', te(tk('saulo'), 'notificacoes'));
select chk('saulo: avisos só dos horários dele (e bloqueios gerais)',
  te_ok('nt') and not exists(select 1 from jsonb_array_elements(ter('nt')->'itens') e
    where e->>'barbeiro_id' is not null and e->>'barbeiro_id' <> bid('Saulo')::text), ter('nt'));
insert into te_r values ('wd', te(tk('saulo'), 'wa_dia', jsonb_build_object('data', te_dia())));
select chk('saulo: confirmações do WhatsApp só dos horários dele',
  te_ok('wd') and not (ter('wd')->'itens' ? te_id('ag')::text), ter('wd'));

-- ---------------------------------------------------------------- 5) recepção (vê todos, sem faturamento)
insert into te_r values ('rd', te(tk('rec'), 'dia', jsonb_build_object('data', te_dia())));
select chk('recepção: vê a agenda de todos', te_ok('rd') and jsonb_array_length(ter('rd')->'agendamentos') = 2
  and jsonb_array_length(ter('rd')->'bloqueios') = 3, ter('rd'));
select chk('recepção: sem relatório nem caixa, não vê o faturado da casa', ter('rd')->'resumo'->'faturado' = 'null'::jsonb, ter('rd')->'resumo');
insert into te_r values ('ra', te_ag(tk('rec'), 'Gustavo', '10:30', '11900000353'));
select chk('recepção: marca para qualquer profissional', te_ok('ra'), ter('ra'));
insert into te_r values ('rb', te(tk('rec'), 'bloquear', jsonb_build_object('barbeiro_id', bid('Gustavo'), 'data', te_dia(), 'inicio', '18:00', 'fim', '18:30')));
select chk('recepção: sem "bloquear", não bloqueia', te_mot('rb') = 'permissao', ter('rb'));
insert into te_r values ('rf', te(tk('rec'), 'finalizar', jsonb_build_object('id', te_id('ra'))));
select chk('recepção: sem "finalizar", não finaliza', te_mot('rf') = 'permissao', ter('rf'));
insert into te_r values ('rc', te(tk('rec'), 'clientes'));
select chk('recepção: com "clientes", vê a lista', te_ok('rc'), ter('rc'));
insert into te_r values ('rq', te(tk('rec'), 'fila'));
select chk('recepção: com "fila", vê a fila de espera', te_ok('rq'), ter('rq'));
insert into te_r values ('rr', te(tk('rec'), 'relatorio'));
select chk('recepção: sem relatório e sem faturamento, não vê relatório', te_mot('rr') = 'permissao', ter('rr'));
insert into te_r values ('rs', te(tk('rec'), 'status', jsonb_build_object('id', te_id('ra'), 'status', 'cancelado')));
select chk('recepção: com "remarcar", cancela horário de qualquer profissional', te_ok('rs'), ter('rs'));

-- ---------------------------------------------------------------- 6) o dono muda o acesso
insert into te_r values ('m1', tt('usuario_salvar', jsonb_build_object('id', (select id from ag_usuarios where login = 'saulo'),
  'nome', 'Saulo', 'login', 'saulo', 'barbeiro_id', bid('Saulo'), 'perms', '{"clube":true,"agenda_todos":true}'::jsonb)));
insert into te_r values ('m2', te(tk('saulo'), 'assinantes'));
select chk('dono libera o clube: o Saulo passa a ver (na hora, sem sair)', te_ok('m1') and te_ok('m2'), ter('m2'));
insert into te_r values ('m3', te(tk('saulo'), 'dia', jsonb_build_object('data', te_dia())));
select chk('dono libera a agenda de todos: o Saulo vê o Gustavo', jsonb_array_length(ter('m3')->'agendamentos') >= 2, ter('m3'));
insert into te_r values ('m4', tt('usuario_salvar', jsonb_build_object('id', (select id from ag_usuarios where login = 'saulo'),
  'nome', 'Saulo', 'login', 'saulo', 'barbeiro_id', bid('Saulo'), 'ativo', false)));
insert into te_r values ('m5', te(tk('saulo'), 'dados'));
insert into te_r values ('m6', te_entrar('saulo', 'corte123'));
select chk('dono desliga o acesso: o aparelho do Saulo sai e ele não entra de novo',
  te_ok('m4') and te_mot('m5') = 'senha' and te_mot('m6') = 'senha'
  and not exists(select 1 from ag_sessoes s join ag_usuarios u on u.id = s.usuario_id where u.login = 'saulo'),
  jsonb_build_array(ter('m5'), ter('m6')));
insert into te_r values ('m7', tt('usuario_salvar', jsonb_build_object('id', (select id from ag_usuarios where login = 'saulo'),
  'nome', 'Saulo', 'login', 'saulo', 'barbeiro_id', bid('Saulo'), 'ativo', true, 'senha', 'nova4567')));
insert into te_r values ('m8', te_entrar('saulo', 'corte123'));
insert into te_r values ('m9', te_entrar('saulo', 'nova4567'));
select chk('dono liga de novo com senha nova: a antiga não entra, a nova sim',
  te_ok('m7') and te_mot('m8') = 'senha' and te_ok('m9'), jsonb_build_array(ter('m8'), ter('m9')));
delete from te_tok where k = 'saulo';
insert into te_tok values ('saulo', ter('m9')->>'token');
insert into te_tok values ('saulo2', te_entrar('saulo', 'nova4567')->>'token');

-- ---------------------------------------------------------------- 7) a própria pessoa troca a senha e sai
insert into te_r values ('ms1', te(tk('saulo'), 'minha_senha', '{"atual":"errada","nova":"trocada99"}'));
select chk('minha senha: a atual errada não troca', te_mot('ms1') = 'senha_atual', ter('ms1'));
insert into te_r values ('ms2', te(tk('saulo'), 'minha_senha', '{"atual":"nova4567","nova":"123"}'));
select chk('minha senha: nova curta é recusada', te_mot('ms2') = 'senha_curta', ter('ms2'));
insert into te_r values ('ms3', te(tk('saulo'), 'minha_senha', '{"atual":"nova4567","nova":"trocada99"}'));
insert into te_r values ('ms4', te(tk('saulo'), 'dados'));
insert into te_r values ('ms5', te(tk('saulo2'), 'dados'));
select chk('minha senha: troca, este aparelho continua e o outro aparelho sai',
  te_ok('ms3') and te_ok('ms4') and te_mot('ms5') = 'senha', jsonb_build_array(ter('ms3'), ter('ms5')));
insert into te_r values ('ms6', tt('minha_senha', '{"atual":"x","nova":"y"}'));
select chk('minha senha: o dono usa a troca de senha do dono, não esta', te_mot('ms6') = 'acao', ter('ms6'));
insert into te_r values ('sa1', te(tk('saulo'), 'sair'));
insert into te_r values ('sa2', te(tk('saulo'), 'dados'));
select chk('sair: o código para de valer', te_ok('sa1') and te_mot('sa2') = 'senha', ter('sa2'));
select chk('trocar a senha do dono com código de sessão não funciona',
  (ag_adm_trocar_senha('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', tk('rec'), 'invadida123')->>'motivo') = 'permissao');

-- ---------------------------------------------------------------- 8) trava e casos de borda
insert into te_r values ('tr0', to_jsonb((select count(*) from generate_series(1, 8) g where te_entrar('recepcao', 'chute' || g)->>'ok' = 'false')));
insert into te_r values ('tr1', te_entrar('recepcao', 'balcao99'));
select chk('trava: depois de 8 senhas erradas, nem a certa entra por 15 minutos', te_mot('tr1') = 'bloqueado', ter('tr1'));
select chk('trava: a equipe travada não trava o dono', te_ok('eq0') and (tt('metrics')->>'ok')::boolean);
insert into te_r values ('tr2', te(tk('rec'), 'dados'));
select chk('trava: quem já estava conectado continua', te_ok('tr2'), ter('tr2'));
delete from ag_usuarios_falhas;
update ag_sessoes set expira_em = now() - interval '1 minute' where usuario_id = (select id from ag_usuarios where login = 'recepcao');
insert into te_r values ('ex', te(tk('rec'), 'dados'));
select chk('sessão vencida (30 dias sem usar) volta para o login', te_mot('ex') = 'senha', ter('ex'));
select chk('código de outra barbearia não vale aqui', (ag_adm('c1abe000-0000-4000-8000-000000000010', tk('rec'), 'dados')->>'motivo') = 'senha');
select chk('código inventado não vale', (te('S1.' || repeat('a', 48), 'dados')->>'motivo') = 'senha');
select chk('código gigante é recusado sem procurar', (te('S1.' || repeat('a', 400), 'dados')->>'motivo') = 'senha');
insert into te_tok values ('rec2', te_entrar('recepcao', 'balcao99')->>'token');
insert into te_r values ('dc', tt('usuario_desconectar', jsonb_build_object('id', (select id from ag_usuarios where login = 'recepcao'))));
select chk('dono desconecta os aparelhos da recepção', te_ok('dc') and (ter('dc')->>'aparelhos')::int >= 1
  and te(tk('rec2'), 'dados')->>'motivo' = 'senha', ter('dc'));
insert into te_tok values ('rec3', te_entrar('recepcao', 'balcao99')->>'token');
insert into te_r values ('rm', tt('usuario_remover', jsonb_build_object('id', (select id from ag_usuarios where login = 'recepcao'))));
select chk('dono remove o acesso: some com os aparelhos', te_ok('rm') and not exists(select 1 from ag_usuarios where login = 'recepcao')
  and te(tk('rec3'), 'dados')->>'motivo' = 'senha', ter('rm'));
select chk('dono: dados dizem que é o dono e com todas as permissões',
  (tt('dados')->'eu'->>'papel') = 'dono' and (select bool_and(v = 'true'::jsonb) from jsonb_each(tt('dados')->'eu'->'perms') t(k, v)));
select chk('dono: comanda do Gustavo continua intacta depois de tudo',
  (select status = 'confirmado' and obs is null from ag_agendamentos where id = te_id('ag')));
-- 10 aparelhos no máximo por pessoa
insert into te_r values ('ap', to_jsonb((select count(*) from generate_series(1, 12) g where te_entrar('saulo', 'trocada99')->>'ok' = 'true')));
select chk('no máximo 10 aparelhos conectados por pessoa (os mais antigos saem)', (ter('ap'))::int = 12
  and (select count(*) from ag_sessoes s join ag_usuarios u on u.id = s.usuario_id where u.login = 'saulo') = 10);

-- ---------------------------------------------------------------- 9) segurança
set role anon;
do $$ begin
  perform 1 from ag_usuarios limit 1;
  perform chk('segurança: o público não lê os usuários', false);
exception when insufficient_privilege then perform chk('segurança: o público não lê os usuários', true); end $$;
do $$ begin
  perform 1 from ag_sessoes limit 1;
  perform chk('segurança: o público não lê as sessões', false);
exception when insufficient_privilege then perform chk('segurança: o público não lê as sessões', true); end $$;
do $$ begin
  perform ag_eu('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', 'x');
  perform chk('segurança: o público não chama as funções internas', false);
exception when insufficient_privilege then perform chk('segurança: o público não chama as funções internas', true); end $$;
do $$ begin
  perform ag_adm_exec('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', 'dados', '{}');
  perform chk('segurança: o público não chama as ações sem senha', false);
exception when insufficient_privilege then perform chk('segurança: o público não chama as ações sem senha', true); end $$;
do $$ begin
  perform ag_x_usuario_salvar('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', '{"nome":"h","login":"hacker","senha":"123456"}');
  perform chk('segurança: o público não cria acesso direto', false);
exception when insufficient_privilege then perform chk('segurança: o público não cria acesso direto', true); end $$;
do $$ begin
  perform chk('segurança: como público, o painel com a senha do dono continua funcionando',
    (ag_adm('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', 'TROQUE-ESTA-SENHA', 'equipe')->>'ok')::boolean);
exception when others then perform chk('segurança: como público, o painel com a senha do dono continua funcionando', false, to_jsonb(sqlerrm)); end $$;
reset role;

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
