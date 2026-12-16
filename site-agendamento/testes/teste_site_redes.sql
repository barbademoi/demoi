\set QUIET on
-- ===== Instagram e WhatsApp da barbearia no site (017) =====
-- Roda depois de teste_comanda_editar.sql, com a 017 aplicada de novo logo antes
-- (a 011 é reaplicada no meio dos testes e volta a versão antiga de ag_x_config_salvar).
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table tr_r(k text primary key, v jsonb);
create or replace function trr(p text) returns jsonb language sql as $$ select v from tr_r where k = p $$;
create or replace function tr_cfg() returns ag_config language sql as
$$ select * from ag_config where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7' $$;
create or replace function tr_ok(k text) returns boolean language sql as $$ select coalesce((trr(k)->>'ok')::boolean, false) $$;
create or replace function tr_mot(k text) returns text language sql as $$ select trr(k)->>'motivo' $$;
-- como estavam as configurações antes deste teste (para conferir que nada mais mudou)
create temp table tr_antes as select * from ag_config where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';

-- ---------------------------------------------------------------- 0) depois da migração
select chk('redes: a Demôi já começa com o Instagram dela e sem WhatsApp',
  (tr_cfg()).instagram = 'demoibarbearia' and (tr_cfg()).whatsapp is null, to_jsonb(tr_cfg()));
select chk('redes: outra barbearia não ganha o Instagram da Demôi',
  (select instagram from ag_config where barbearia_id = 'c1abe000-0000-4000-8000-000000000010') is null);

-- ---------------------------------------------------------------- 1) Instagram
insert into tr_r values ('i1', tt('config_salvar',
  '{"instagram":"https://www.instagram.com/demoibarbearia?jplx=MXYzaWs3dnJ2YnAxNQ%3D%3D&utm_source=qr"}'));
select chk('redes: link do perfil com ?utm vira só o usuário', tr_ok('i1') and (tr_cfg()).instagram = 'demoibarbearia', trr('i1'));
insert into tr_r values ('i2', tt('config_salvar', '{"instagram":"  @Outra.Conta_1  "}'));
select chk('redes: "@Usuário" vira minúsculas e sem @', tr_ok('i2') and (tr_cfg()).instagram = 'outra.conta_1', trr('i2'));
insert into tr_r values ('i3', tt('config_salvar', '{"instagram":"instagram.com/demoibarbearia/"}'));
select chk('redes: link sem https e com barra no fim', tr_ok('i3') and (tr_cfg()).instagram = 'demoibarbearia', trr('i3'));
insert into tr_r values ('i4', tt('config_salvar', jsonb_build_object('instagram', 'demoi barbearia',
  'fechamento', case when (select fechamento from tr_antes) = '18:00' then '17:00' else '18:00' end)));
select chk('redes: Instagram com espaço é recusado e nada é salvo (nem o fechamento)',
  tr_mot('i4') = 'instagram' and (tr_cfg()).instagram = 'demoibarbearia'
  and (tr_cfg()).fechamento = (select fechamento from tr_antes), trr('i4'));
insert into tr_r values ('i5', tt('config_salvar', '{"instagram":"https://www.instagram.com/p/DAbc123/"}'));
select chk('redes: link de um post (não do perfil) é recusado', tr_mot('i5') = 'instagram' and (tr_cfg()).instagram = 'demoibarbearia', trr('i5'));
insert into tr_r values ('i6', tt('config_salvar', '{"instagram":"@"}'));
select chk('redes: só "@" é recusado', tr_mot('i6') = 'instagram', trr('i6'));
insert into tr_r values ('i7', tt('config_salvar', jsonb_build_object('instagram', repeat('a', 31))));
select chk('redes: mais de 30 letras é recusado', tr_mot('i7') = 'instagram', trr('i7'));
insert into tr_r values ('i8', tt('config_salvar', '{"instagram":"<script>x</script>"}'));
select chk('redes: código no lugar do usuário é recusado', tr_mot('i8') = 'instagram' and (tr_cfg()).instagram = 'demoibarbearia', trr('i8'));

-- ---------------------------------------------------------------- 2) WhatsApp
insert into tr_r values ('w1', tt('config_salvar', '{"whatsapp":"(35) 99999-0000"}'));
select chk('redes: celular com DDD ganha o 55 na frente', tr_ok('w1') and (tr_cfg()).whatsapp = '5535999990000', trr('w1'));
insert into tr_r values ('w2', tt('config_salvar', '{"whatsapp":"+55 35 3333-4444"}'));
select chk('redes: fixo com +55', tr_ok('w2') and (tr_cfg()).whatsapp = '553533334444', trr('w2'));
insert into tr_r values ('w3', tt('config_salvar', '{"whatsapp":"035 99999-0000"}'));
select chk('redes: zero na frente do DDD é tirado', tr_ok('w3') and (tr_cfg()).whatsapp = '5535999990000', trr('w3'));
insert into tr_r values ('w4', tt('config_salvar', '{"whatsapp":"https://wa.me/5535988887777"}'));
select chk('redes: link wa.me colado funciona', tr_ok('w4') and (tr_cfg()).whatsapp = '5535988887777', trr('w4'));
insert into tr_r values ('w5', tt('config_salvar', '{"whatsapp":"99999-0000"}'));
select chk('redes: sem DDD é recusado e não muda', tr_mot('w5') = 'whatsapp' and (tr_cfg()).whatsapp = '5535988887777', trr('w5'));
insert into tr_r values ('w6', tt('config_salvar', '{"whatsapp":"abc"}'));
select chk('redes: letras no lugar do número é recusado', tr_mot('w6') = 'whatsapp', trr('w6'));
insert into tr_r values ('w7', tt('config_salvar', '{"whatsapp":"(05) 99999-0000"}'));
select chk('redes: DDD que não existe (começa com 0) é recusado', tr_mot('w7') = 'whatsapp', trr('w7'));
insert into tr_r values ('w8', tt('config_salvar', '{"whatsapp":"+1 415 555 2671"}'));
select chk('redes: número de fora do Brasil é recusado', tr_mot('w8') = 'whatsapp' and (tr_cfg()).whatsapp = '5535988887777', trr('w8'));
insert into tr_r values ('w9', tt('config_salvar', '{"whatsapp":"(59) 99999-0000"}'));
select chk('redes: DDD 59 (não existe) é recusado', tr_mot('w9') = 'whatsapp', trr('w9'));
insert into tr_r values ('w10', tt('config_salvar', '{"whatsapp":"(35) 19999-0000"}'));
select chk('redes: celular que não começa com 9 é recusado', tr_mot('w10') = 'whatsapp', trr('w10'));
insert into tr_r values ('w11', tt('config_salvar', '{"whatsapp":"55 3222-1111"}'));
select chk('redes: fixo do DDD 55 (RS) funciona', tr_ok('w11') and (tr_cfg()).whatsapp = '555532221111', trr('w11'));
insert into tr_r values ('w12', tt('config_salvar', '{"whatsapp":"https://wa.me/5535988887777"}'));
select chk('redes: (volta o número do teste)', tr_ok('w12') and (tr_cfg()).whatsapp = '5535988887777');

-- ---------------------------------------------------------------- 3) junto com o resto das configurações
insert into tr_r values ('c1', tt('config_salvar', (select jsonb_build_object('fechamento', fechamento::text,
  'fila_ativa', fila_ativa) from tr_antes)));
select chk('redes: salvar outras configurações sem mandar os dois não apaga nada',
  tr_ok('c1') and (tr_cfg()).instagram = 'demoibarbearia' and (tr_cfg()).whatsapp = '5535988887777', trr('c1'));
insert into tr_r values ('c2', tt('config_salvar', '{"instagram":"@demoibarbearia","whatsapp":"(35) 99999-0000","atraso_dias_max":5}'));
select chk('redes: salva os dois e o resto na mesma vez',
  tr_ok('c2') and (tr_cfg()).instagram = 'demoibarbearia' and (tr_cfg()).whatsapp = '5535999990000'
  and (tr_cfg()).atraso_dias_max = 5, trr('c2'));
insert into tr_r values ('c3', tt('config_salvar', (select jsonb_build_object('atraso_dias_max', atraso_dias_max) from tr_antes)));
select chk('redes: (volta o atraso como estava)', tr_ok('c3') and (tr_cfg()).atraso_dias_max = (select atraso_dias_max from tr_antes));
select chk('redes: o resto das configurações ficou como estava',
  (select to_jsonb(c) - 'instagram' - 'whatsapp' - 'atualizado_em' from ag_config c
    where c.barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7')
  = (select to_jsonb(a) - 'instagram' - 'whatsapp' - 'atualizado_em' from tr_antes a));
select chk('redes: a agenda do painel recebe os dois',
  tt('dados')->'config'->>'instagram' = 'demoibarbearia' and tt('dados')->'config'->>'whatsapp' = '5535999990000');

-- ---------------------------------------------------------------- 4) apagar
insert into tr_r values ('a1', tt('config_salvar', '{"instagram":"  ","whatsapp":""}'));
select chk('redes: em branco apaga os dois (o ícone some do site)',
  tr_ok('a1') and (tr_cfg()).instagram is null and (tr_cfg()).whatsapp is null, trr('a1'));
insert into tr_r values ('a2', tt('config_salvar', '{"instagram":"demoibarbearia"}'));
select chk('redes: (Instagram de volta)', tr_ok('a2') and (tr_cfg()).instagram = 'demoibarbearia');

-- ---------------------------------------------------------------- 5) segurança
select chk('redes: o site (público) lê os dois',
  has_column_privilege('anon', 'ag_config', 'instagram', 'select')
  and has_column_privilege('anon', 'ag_config', 'whatsapp', 'select'));
select chk('redes: o público continua sem ler o que não é do site',
  not has_column_privilege('anon', 'ag_config', 'comissao_desconta_taxa', 'select')
  and not has_column_privilege('anon', 'ag_config', 'cancel_em_cima_min', 'select'));
select chk('redes: o público e quem entra pelo login não salvam configurações nem usam as conferências',
  not has_function_privilege('anon', 'ag_x_config_salvar(uuid,jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'ag_x_config_salvar(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_instagram_ok(text)', 'execute')
  and not has_function_privilege('anon', 'ag_whatsapp_ok(text)', 'execute'));
select chk('redes: sem a senha não salva', ag_adm('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', 'errada', 'config_salvar',
  '{"instagram":"invasor"}')->>'motivo' = 'senha' and (tr_cfg()).instagram = 'demoibarbearia');
select chk('redes: a outra barbearia continua sem Instagram e sem WhatsApp',
  (select instagram is null and whatsapp is null from ag_config where barbearia_id = 'c1abe000-0000-4000-8000-000000000010'));
set role anon;
do $$ declare r record; begin
  select instagram, whatsapp into r from ag_config where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
  perform chk('redes: como público, a leitura funciona de verdade', r.instagram = 'demoibarbearia', to_jsonb(r));
exception when others then perform chk('redes: como público, a leitura funciona de verdade', false, to_jsonb(sqlerrm)); end $$;
reset role;

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
