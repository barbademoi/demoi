\set QUIET on
-- ===== Avisos sem código (037): ligar os avisos do app só com o número, sem entrar em Meus horários =====
-- Roda depois de teste_futuros.sql, com a 037 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Clientes de mentira (11) 90000-0702 a 0719. Endereços de push de mentira: nada sai daqui.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table scr(k text primary key, v jsonb);
create temp table sccfg0 as select * from ag_app_config;
create temp table sccli0 as select barbearia_id, cliente_area from ag_config;
create temp table scsis0 as select vapid_publica from ag_push_sistema where id = 1;
create or replace function scv(p text) returns jsonb language sql as $$ select v from scr where k = p $$;
create or replace function scok(k text) returns boolean language sql as $$ select coalesce((scv(k)->>'ok')::boolean, false) $$;
create or replace function scmot(k text) returns text language sql as $$ select scv(k)->>'motivo' $$;
create or replace function scb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function sctel(n int) returns text language sql as $$ select '119000007' || lpad(n::text, 2, '0') $$;
create or replace function scch(n int) returns text language sql as $$ select ag_chave(sctel(n)) $$;
create or replace function scep(k text) returns text language sql as $$ select 'https://fcm.googleapis.com/fcm/send/teste-sc-' || k || '-' || md5(k) $$;
create or replace function scp(k text) returns text language sql as $$ select 'B' || left(repeat(md5('k' || k), 3), 86) $$;
create or replace function sca(k text) returns text language sql as $$ select left(md5('auth' || k), 22) $$;
-- liga os avisos de um número num celular, sem login (p_promo vazio = o site refazendo sozinho)
create or replace function scliga(n int, p_ep text, p_promo boolean default false) returns jsonb language sql as
$$ select ag_app_inscrever_direto(scb(), sctel(n), scep(p_ep), scp(p_ep), sca(p_ep), 'Android · Chrome (app)', p_promo)::jsonb $$;
create or replace function scsit(n int, p_ep text) returns jsonb language sql as
$$ select ag_app_situacao(scb(), case when n is null then null else sctel(n) end, case when p_ep is null then null else scep(p_ep) end)::jsonb $$;
create or replace function scbr(p_ep text, p_inst boolean) returns jsonb language sql as
$$ select ag_app_brinde_direto(scb(), scep(p_ep), p_inst)::jsonb $$;
create or replace function scin(p_ep text) returns ag_app_inscricoes language sql as
$$ select * from ag_app_inscricoes where endpoint = scep(p_ep) $$;
create or replace function scativos(n int) returns text language sql as
$$ select coalesce(string_agg(substring(endpoint from 'teste-sc-([a-z0-9]+)-'), ',' order by id), '')
     from ag_app_inscricoes where barbearia_id = scb() and chave = scch(n) and ativo $$;

update ag_config set cliente_area = true where barbearia_id = scb();
update ag_push_sistema set vapid_publica = 'B' || left(repeat(md5('vapid-sc'), 3), 86) where id = 1;
insert into ag_app_config(barbearia_id) values (scb()) on conflict (barbearia_id) do nothing;

-- ---------------------------------------------------------------- 0. como a migração deixa
select chk('037: "sem código" começa ligado; os celulares que já existiam contam como "com código"',
  (select sem_codigo from ag_app_config where barbearia_id = scb())
  and (select column_default from information_schema.columns
        where table_name = 'ag_app_inscricoes' and column_name = 'sem_codigo') = 'false'
  and (select column_default from information_schema.columns
        where table_name = 'ag_app_config' and column_name = 'sem_codigo') = 'true');
select chk('o site chama as três funções novas; as de dentro não ficam abertas',
  has_function_privilege('anon', 'ag_app_situacao(uuid, text, text)', 'execute')
  and has_function_privilege('anon', 'ag_app_inscrever_direto(uuid, text, text, text, text, text, boolean)', 'execute')
  and has_function_privilege('anon', 'ag_app_brinde_direto(uuid, text, boolean)', 'execute')
  and not has_function_privilege('anon', 'ag_app_insc_codigo_tg()', 'execute')
  and not has_function_privilege('anon', 'ag_x_app(uuid, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'ag_x_app_salvar(uuid, jsonb)', 'execute'));
select chk('segurança: com a 037, o site chama exatamente 8 funções do app do cliente (as 5 de antes e as 3 novas)',
  (select string_agg(p.proname, ',' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'ag\_app\_%' and has_function_privilege('anon', p.oid, 'execute'))
  = 'ag_app_brinde,ag_app_brinde_direto,ag_app_estado,ag_app_inscrever,ag_app_inscrever_direto,ag_app_preferencias,ag_app_remover,ag_app_situacao',
  (select to_jsonb(string_agg(p.proname, ',' order by p.proname)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'ag\_app\_%' and has_function_privilege('anon', p.oid, 'execute')));

-- ---------------------------------------------------------------- 1. app desligado
update ag_app_config set modo = 'desligado', brinde_ativo = false where barbearia_id = scb();
insert into scr values ('d1', scsit(2, null)), ('d2', scliga(2, 'a'));
select chk('app desligado: não oferece nem liga',
  scok('d1') and not (scv('d1')->>'direto')::boolean and not (scv('d1')->>'pode')::boolean
  and not (scv('d1')->>'ligado')::boolean and scmot('d2') = 'desligado'
  and not exists(select 1 from ag_app_inscricoes where chave = scch(2)), scv('d1') || scv('d2'));

-- ---------------------------------------------------------------- 2. ligar só com o número
update ag_app_config set modo = 'todos' where barbearia_id = scb();
insert into scr values ('t1', scsit(null, null)), ('t2', scsit(2, null));
select chk('sem login e sem número: pode ativar (vai pedir o número) e manda a chave pública',
  scok('t1') and (scv('t1')->>'direto')::boolean and (scv('t1')->>'pode')::boolean and (scv('t1')->>'ligado')::boolean
  and scv('t1')->>'publica' is not null and not (scv('t1')->>'inscrito')::boolean and scv('t1')->>'final' is null
  and (scv('t2')->>'pode')::boolean, scv('t1') - 'publica');
insert into scr values
  ('e1', ag_app_inscrever_direto(scb(), '1190', scep('a'), scp('a'), sca('a'), null, false)::jsonb),
  ('e2', ag_app_inscrever_direto(scb(), '(00) 00000-0000', scep('a'), scp('a'), sca('a'), null, false)::jsonb),
  ('e3', ag_app_inscrever_direto(scb(), sctel(2), 'https://exemplo.com/x', scp('a'), sca('a'), null, false)::jsonb),
  ('e4', ag_app_inscrever_direto(scb(), sctel(2), scep('a'), 'curta', sca('a'), null, false)::jsonb);
select chk('número curto ou zerado, endereço de fora e chaves erradas não entram',
  scmot('e1') = 'telefone' and scmot('e2') = 'telefone' and scmot('e3') = 'push_endpoint' and scmot('e4') = 'push_chaves'
  and not exists(select 1 from ag_app_inscricoes where chave = scch(2))
  and not exists(select 1 from ag_app_novos where chave = scch(2)), scv('e1') || scv('e2') || scv('e3') || scv('e4'));
insert into scr values ('l1', scliga(2, 'a'));
select chk('liga com o número: celular marcado como "sem código", avisos ligados, boas-vindas na fila',
  scok('l1') and (scv('l1')->>'avisos')::boolean and not (scv('l1')->>'promo')::boolean
  and (scin('a')).ativo and (scin('a')).sem_codigo and (scin('a')).sessao_id is null and (scin('a')).chave = scch(2)
  and (select count(*) from ag_app_fila where inscricao_id = (scin('a')).id and tipo = 'boas_vindas' and status = 'pendente') = 1
  and (select count(*) from ag_app_novos where chave = scch(2) and direto) = 1
  and ag_app_tem(scb(), scch(2)), scv('l1'));
insert into scr values ('s1', scsit(2, 'a')), ('s2', scsit(null, 'a')), ('s3', scsit(3, 'a')), ('s4', scsit(2, 'zz'));
select chk('situação: ligado para o número da tela; sem número, vale o deste celular; mostra só o final',
  (scv('s1')->>'inscrito')::boolean and not (scv('s1')->>'outro')::boolean and scv('s1')->>'final' = right(sctel(2), 4)
  and (scv('s2')->>'inscrito')::boolean and scv('s2')->>'final' = right(sctel(2), 4)
  and not (scv('s4')->>'inscrito')::boolean and scv('s4')->>'final' is null, scv('s1') - 'publica');
select chk('outro número na tela: este celular ainda não está ligado para ele, e diz de quem são os avisos',
  not (scv('s3')->>'inscrito')::boolean and (scv('s3')->>'outro')::boolean and scv('s3')->>'final' = right(sctel(2), 4)
  and (scv('s3')->>'pode')::boolean, scv('s3') - 'publica');
-- o mesmo celular de novo: não conta como celular novo e guarda as escolhas
insert into scr values ('p1', ag_app_preferencias(scb(), scep('a'), null, true)::jsonb);
insert into scr values ('l2', scliga(2, 'a', null));
select chk('refazendo sozinho no mesmo celular: guarda as escolhas, não conta de novo e não repete as boas-vindas',
  scok('p1') and scok('l2') and (scv('l2')->>'promo')::boolean and (scin('a')).promo and (scin('a')).sem_codigo
  and (select count(*) from ag_app_novos where chave = scch(2)) = 1
  and (select count(*) from ag_app_fila where inscricao_id = (scin('a')).id and tipo = 'boas_vindas') = 1, scv('l2'));
-- o celular passa para outro número
insert into scr values ('l3', scliga(3, 'a'));
select chk('o celular passa para outro número: o aviso que ia sair para o de antes não sai mais',
  scok('l3') and (scin('a')).chave = scch(3) and (scin('a')).sem_codigo and not (scin('a')).promo
  and (select count(*) from ag_app_fila where inscricao_id = (scin('a')).id and chave = scch(2)
        and status = 'anulado' and erro = 'outro número') = 1
  and not ag_app_tem(scb(), scch(2)) and ag_app_tem(scb(), scch(3)), scv('l3'));

-- ---------------------------------------------------------------- 3. limites
insert into scr select 'b' || k, scliga(4, 'b' || k) from generate_series(1, 5) k;
insert into scr values ('b6', scliga(4, 'b6'));
select chk('por número: 5 celulares novos por hora; no máximo 3 sem código recebem (os mais antigos saem)',
  (select bool_and(scok('b' || k)) from generate_series(1, 5) k) and scmot('b6') = 'limite'
  and scativos(4) = 'b3,b4,b5' and not exists(select 1 from ag_app_inscricoes where endpoint = scep('b6')),
  jsonb_build_object('ativos', scativos(4), 'b6', scv('b6')));
update ag_app_novos set em = em - interval '2 hours' where chave = scch(4);
insert into scr select 'b' || k, scliga(4, 'b' || k) from generate_series(7, 11) k;
update ag_app_novos set em = em - interval '2 hours' where chave = scch(4) and em > now() - interval '1 hour';
insert into scr values ('b12', scliga(4, 'b12'));
select chk('por número: 10 celulares novos por dia',
  (select bool_and(scok('b' || k)) from generate_series(7, 11) k) and scmot('b12') = 'limite'
  and scativos(4) = 'b9,b10,b11', jsonb_build_object('ativos', scativos(4), 'b12', scv('b12')));
-- por endereço de internet: 20 por hora
select set_config('request.headers', '{"x-real-ip":"203.0.113.9"}', false) \g /dev/null
insert into scr select 'i' || n || '_' || k, scliga(n, 'i' || n || 'x' || k) from generate_series(10, 13) n, generate_series(1, 5) k;
insert into scr values ('i14', scliga(14, 'i14'));
select set_config('request.headers', '{"x-real-ip":"203.0.113.10"}', false) \g /dev/null
insert into scr values ('i14b', scliga(14, 'i14b'));
select set_config('request.headers', '', false) \g /dev/null
select chk('por endereço de internet: 20 celulares novos por hora; de outro endereço entra',
  (select count(*) from scr where k like 'i1%\_%' and scok(k)) = 20 and scmot('i14') = 'limite' and scok('i14b')
  and (select count(distinct ip_hash) from ag_app_novos where direto and ip_hash is not null) = 2
  and not exists(select 1 from ag_app_novos where ip_hash like '%203.0.113%'), scv('i14') || scv('i14b'));

-- ---------------------------------------------------------------- 4. com código e sem código juntos
create temp table sctk(k text primary key, t text);
insert into sctk select n::text, ag_cli_sessao_nova(scb(), scch(n), 'codigo') from generate_series(5, 6) n;
insert into scr values ('v1', ag_app_inscrever(scb(), (select t from sctk where k = '5'), scep('v1'), scp('v1'), sca('v1'), 'iPhone · Safari (app)', false)::jsonb);
insert into scr select 'c' || k, scliga(5, 'c' || k) from generate_series(1, 4) k;
select chk('quem entrou com o código fica; dos sem código, só os 3 mais novos',
  scok('v1') and not (scin('v1')).sem_codigo and (scin('v1')).sessao_id is not null
  and (select bool_and(scok('c' || k)) from generate_series(1, 4) k) and scativos(5) = 'v1,c2,c3,c4',
  jsonb_build_object('ativos', scativos(5)));
-- sem código primeiro, depois entra em Meus horários no mesmo celular
insert into scr values ('m1', scliga(6, 'm'));
insert into scr values ('m2', ag_app_estado(scb(), (select t from sctk where k = '6'), scep('m'))::jsonb);
select chk('entrou em Meus horários no mesmo celular: o celular deixa de ser "sem código"',
  scok('m1') and scok('m2') and (scv('m2')->>'inscrito')::boolean
  and not (scin('m')).sem_codigo and (scin('m')).sessao_id is not null and (scin('m')).ativo, scv('m2') - 'publica');
insert into scr values ('m3', scliga(6, 'm', null));
select chk('depois do código, refazer sem login no mesmo celular não tira a marca "com código"',
  scok('m3') and not (scin('m')).sem_codigo and (scin('m')).sessao_id is not null, scv('m3'));
-- 5 celulares que entraram com o código: um sem código não tira o lugar de nenhum deles
-- (cada celular com o seu login: um login vale para um celular só)
insert into sctk select 'w' || k, ag_cli_sessao_nova(scb(), scch(18), 'codigo') from generate_series(1, 5) k;
insert into scr select 'w' || k, ag_app_inscrever(scb(), (select t from sctk where k = 'w' || g.k), scep('w' || k), scp('w' || k), sca('w' || k),
  'Android · Chrome (app)', false)::jsonb from generate_series(1, 5) g(k);
insert into scr values ('w6', scliga(18, 'w6'));
select chk('5 celulares com o código no número: o sem código é recusado (cheio), ninguém sai e não conta nos limites',
  (select bool_and(scok('w' || k)) from generate_series(1, 5) k) and scmot('w6') = 'cheio'
  and scativos(18) = 'w1,w2,w3,w4,w5' and not exists(select 1 from ag_app_inscricoes where endpoint = scep('w6'))
  and not exists(select 1 from ag_app_novos where chave = scch(18) and direto),
  scv('w6') || jsonb_build_object('ativos', scativos(18)));
insert into scr values ('w7', ag_app_remover(scb(), scep('w1'))::jsonb);
insert into scr values ('w8', scliga(18, 'w6'));
select chk('um deles desligou os avisos: agora o sem código entra',
  scok('w7') and scok('w8') and scativos(18) = 'w2,w3,w4,w5,w6' and (scin('w6')).sem_codigo,
  scv('w8') || jsonb_build_object('ativos', scativos(18)));
-- religar sem código o celular que tinha desligado: conta nos limites e entra como "sem código" (o outro sem código sai)
insert into scr values ('w9', scliga(18, 'w1'));
select chk('religar um celular que tinha saído conta nos limites e entra como sem código',
  scok('w9') and (scin('w1')).ativo and (scin('w1')).sem_codigo and (scin('w1')).sessao_id is null
  and (select count(*) from ag_app_novos where chave = scch(18) and direto) = 2
  and scativos(18) = 'w1,w2,w3,w4,w5', scv('w9') || jsonb_build_object('ativos', scativos(18),
    'novos', (select count(*) from ag_app_novos where chave = scch(18) and direto)));
-- o login de Meus horários também respeita: com 2 celulares com código (mais antigos) e 3 sem código (mais novos),
-- o 6º que entra com o código tira um sem código, nunca um com código
insert into sctk select 'vp' || k, ag_cli_sessao_nova(scb(), scch(19), 'codigo') from generate_series(1, 3) k;
insert into scr select 'vp' || k, ag_app_inscrever(scb(), (select t from sctk where k = 'vp' || g.k), scep('vp' || k), scp('vp' || k), sca('vp' || k),
  'iPhone · Safari (app)', false)::jsonb from generate_series(1, 2) g(k);
insert into scr select 'vq' || k, scliga(19, 'vq' || k) from generate_series(1, 3) k;
update ag_app_inscricoes set visto_em = now() - interval '3 days' where endpoint in (scep('vp1'), scep('vp2'));
insert into scr values ('vp3', ag_app_inscrever(scb(), (select t from sctk where k = 'vp3'), scep('vp3'), scp('vp3'), sca('vp3'),
  'iPhone · Safari (app)', false)::jsonb);
select chk('login de Meus horários: o 6º celular tira um sem código (o mais antigo), não quem entrou com o código',
  scok('vp1') and scok('vp2') and scok('vp3') and (select bool_and(scok('vq' || k)) from generate_series(1, 3) k)
  and scativos(19) = 'vp1,vp2,vq2,vq3,vp3', jsonb_build_object('ativos', scativos(19)));

-- ---------------------------------------------------------------- 5. o brinde sem login
insert into scr values ('g0', tt('app_brinde_salvar', jsonb_build_object('brinde_ativo', true, 'brinde_tipo', 'servico',
  'brinde_servico_id', (select id from ag_servicos where nome = 'Sobrancelha' and barbearia_id = scb()))));
insert into scr values ('g1', scliga(7, 'g')), ('g2', scsit(7, null));
insert into scr values ('g3', scbr('g', false)), ('g3x', scbr('nada', true)), ('g3y', scbr('nada', false));
select chk('brinde: sem abrir como app, falta instalar; celular sem avisos, falta ativar',
  scok('g0') and scok('g1') and scv('g2')->>'oferta' = 'Sobrancelha grátis'
  and scok('g3') and scv('g3')->>'falta' = 'instalar' and scv('g3')->'brinde' = 'null'::jsonb
  and scv('g3x')->>'falta' = 'avisos' and scv('g3x')->>'oferta' = 'Sobrancelha grátis' and scv('g3y')->>'falta' = 'instalar'
  and not exists(select 1 from ag_app_brindes where chave = scch(7)), scv('g2') - 'publica' || scv('g3'));
insert into scr values ('g4', scbr('g', true));
insert into scr values ('g5', scbr('g', true)), ('g6', scsit(7, 'g'));
select chk('brinde: abriu como app com os avisos ligados, ganha uma vez e conta a instalação',
  (scv('g4')->>'novo')::boolean and scv('g4')->'brinde'->>'texto' = 'Sobrancelha grátis'
  and scv('g4')->'brinde'->>'status' = 'disponivel' and not (scv('g5')->>'novo')::boolean
  and scv('g5')->'brinde'->>'texto' = 'Sobrancelha grátis' and scv('g5')->>'oferta' is null
  and (scv('g6')->>'brinde')::boolean and scv('g6')->>'oferta' is null
  and (select count(*) from ag_app_brindes where chave = scch(7)) = 1
  and (select count(*) from ag_app_instalacoes where chave = scch(7) and inscricao_id = (scin('g')).id) = 1, scv('g4'));
-- o mesmo celular com outro número: não ganha de novo
insert into scr values ('g7', scliga(8, 'g'));
insert into scr values ('g8', scbr('g', true));
select chk('um brinde por celular: o mesmo celular com outro número não ganha nem conta de novo',
  scok('g7') and scok('g8') and not (scv('g8')->>'novo')::boolean and scv('g8')->'brinde' = 'null'::jsonb
  and scv('g8')->>'oferta' is null and scv('g8')->>'falta' is null
  and not exists(select 1 from ag_app_brindes where chave = scch(8))
  and not exists(select 1 from ag_app_instalacoes where chave = scch(8)), scv('g8'));
-- avisos dos horários desligados: falta ligar
insert into scr values ('h1', scliga(9, 'h'));
insert into scr values ('h2', ag_app_preferencias(scb(), scep('h'), false, null)::jsonb);
insert into scr values ('h3', scbr('h', true));
select chk('brinde: com os avisos dos horários desligados, falta ligar',
  scok('h1') and scok('h2') and scv('h3')->>'falta' = 'avisos' and not (scv('h3')->>'novo')::boolean
  and not exists(select 1 from ag_app_brindes where chave = scch(9))
  and not exists(select 1 from ag_app_instalacoes where chave = scch(9)), scv('h3'));

-- ---------------------------------------------------------------- 6. só teste
update ag_app_config set modo = 'teste', teste_telefones = array[sctel(15)] where barbearia_id = scb();
insert into scr values ('x1', scsit(15, null)), ('x2', scsit(16, null)), ('x3', scsit(null, null)),
  ('x4', scliga(16, 'x16')), ('x5', scliga(15, 'x15'));
select chk('só teste: o número de teste ativa sem código; os outros não veem nem ligam',
  (scv('x1')->>'pode')::boolean and (scv('x1')->>'ligado')::boolean and (scv('x1')->>'direto')::boolean
  and not (scv('x2')->>'pode')::boolean and not (scv('x2')->>'ligado')::boolean and scv('x2')->>'oferta' is null
  and not (scv('x3')->>'pode')::boolean and not (scv('x3')->>'ligado')::boolean
  and scmot('x4') = 'desligado' and scok('x5') and (scin('x15')).sem_codigo, scv('x1') - 'publica' || scv('x2'));
update ag_app_config set modo = 'todos', teste_telefones = '{}' where barbearia_id = scb();

-- ---------------------------------------------------------------- 7. o dono pede o código de novo
insert into scr values ('k0', tt('app'));
select chk('painel: mostra a chave ligada e quantos celulares ativaram sem código',
  scok('k0') and (scv('k0')->'config'->>'sem_codigo')::boolean
  and (scv('k0')->>'sem_codigo_aparelhos')::int = (select count(*) from ag_app_inscricoes where barbearia_id = scb() and ativo and sem_codigo and (avisos or promo))
  and (scv('k0')->>'sem_codigo_aparelhos')::int > 5, scv('k0')->'config');
insert into scr values ('k1', tt('app_salvar', '{"sem_codigo":"talvez"}'));
select chk('painel: valor errado na chave não salva', scmot('k1') = 'dados'
  and (select sem_codigo from ag_app_config where barbearia_id = scb()), scv('k1'));
insert into scr values ('k2', tt('app_salvar', '{"sem_codigo":false}'));
select chk('painel: desligou "sem código": os celulares sem código param, os com código ficam e a fila deles é anulada',
  scok('k2') and not (scv('k2')->'config'->>'sem_codigo')::boolean and (scv('k2')->>'sem_codigo_aparelhos')::int = 0
  and not exists(select 1 from ag_app_inscricoes where barbearia_id = scb() and ativo and sem_codigo)
  and (scin('v1')).ativo and (scin('m')).ativo and scativos(5) = 'v1'
  and (select status || '/' || erro from ag_app_fila where inscricao_id = (scin('c2')).id and tipo = 'boas_vindas') = 'anulado/desligado'
  and (select count(*) from ag_app_fila where inscricao_id = (scin('v1')).id and status = 'pendente') = 1,
  jsonb_build_object('ativos5', scativos(5)));
insert into scr values ('k3', scsit(9, 'h')), ('k4', scliga(9, 'h')), ('k5', scbr('g', true)), ('k6', scliga(17, 'k6'));
select chk('com a chave desligada: o site não oferece, não liga e não dá brinde sem login',
  scok('k3') and not (scv('k3')->>'direto')::boolean and not (scv('k3')->>'pode')::boolean and (scv('k3')->>'ligado')::boolean
  and not (scv('k3')->>'inscrito')::boolean
  and scmot('k4') = 'codigo' and scmot('k5') = 'codigo' and scmot('k6') = 'codigo'
  and not exists(select 1 from ag_app_inscricoes where chave = scch(17)), scv('k3') - 'publica');
insert into scr values ('k7', ag_app_inscrever(scb(), (select t from sctk where k = '5'), scep('v1'), scp('v1'), sca('v1'), null, null)::jsonb);
select chk('com a chave desligada: o caminho de Meus horários continua igual', scok('k7') and (scin('v1')).ativo, scv('k7'));
insert into scr values ('k8', tt('app_salvar', '{"sem_codigo":true}'));
insert into scr values ('k9', scliga(9, 'h', null)), ('k10', scsit(9, 'h'));
select chk('ligou de novo: o celular refaz sozinho, com as escolhas que tinha, e continua "sem código"',
  scok('k8') and (scv('k8')->'config'->>'sem_codigo')::boolean and scok('k9')
  and (scin('h')).ativo and (scin('h')).sem_codigo and not (scin('h')).avisos
  and (scv('k10')->>'inscrito')::boolean and (scv('k10')->>'direto')::boolean, scv('k9') || (scv('k10') - 'publica'));

-- ---------------------------------------------------------------- 8. desligar neste celular
insert into scr values ('r1', ag_app_remover(scb(), scep('h'))::jsonb);
insert into scr values ('r2', scsit(9, 'h'));
select chk('desligar neste celular: sai da lista e não sobra aviso na fila',
  scok('r1') and not (scin('h')).ativo and (scin('h')).p256dh = '' and not (scv('r2')->>'inscrito')::boolean
  and not exists(select 1 from ag_app_fila where inscricao_id = (scin('h')).id and status = 'pendente'), scv('r2') - 'publica');

-- ---------------------------------------------------------------- limpeza
create temp table sc_ch as select scch(n) ch from generate_series(2, 19) n;
delete from ag_app_brindes where barbearia_id = scb() and chave in (select ch from sc_ch);
delete from ag_app_instalacoes where barbearia_id = scb() and chave in (select ch from sc_ch);
delete from ag_app_fila where barbearia_id = scb() and chave in (select ch from sc_ch);
delete from ag_app_inscricoes where barbearia_id = scb() and chave in (select ch from sc_ch);
delete from ag_app_novos where barbearia_id = scb() and chave in (select ch from sc_ch);
delete from ag_cli_sessoes where barbearia_id = scb() and chave in (select ch from sc_ch);
delete from ag_app_config;
insert into ag_app_config select * from sccfg0;
update ag_config c set cliente_area = o.cliente_area from sccli0 o where c.barbearia_id = o.barbearia_id;
update ag_push_sistema set vapid_publica = (select vapid_publica from scsis0) where id = 1;
select chk('limpeza: nada dos clientes de mentira ficou e os ajustes voltaram como estavam',
  not exists(select 1 from ag_app_brindes) and not exists(select 1 from ag_app_instalacoes)
  and not exists(select 1 from ag_app_inscricoes) and not exists(select 1 from ag_app_fila)
  and not exists(select 1 from ag_app_novos where chave in (select ch from sc_ch))
  and not exists(select 1 from ag_cli_sessoes where barbearia_id = scb() and chave in (select ch from sc_ch))
  and coalesce((select modo = 'desligado' and not brinde_ativo and sem_codigo from ag_app_config where barbearia_id = scb()), true));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
