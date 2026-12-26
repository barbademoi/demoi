\set QUIET on
-- ===== Trazer a lista de clientes do Agenda Serviço (045) =====
-- Roda depois de teste_encerrar_exclui.sql, com a 045 aplicada logo antes.
-- Clientes de mentira 35999990620 a 35999990639. Nada sai daqui (não existe aviso ligado ao cadastro de clientes).
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table lcr(k text primary key, v jsonb);
grant all on lcr to anon;
create or replace function lcb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function lcv(p text) returns jsonb language sql as $$ select v from lcr where k = p $$;
create or replace function lcok(k text) returns boolean language sql as $$ select coalesce((lcv(k)->>'ok')::boolean, false) $$;
create or replace function lctel(n int) returns text language sql as $$ select '35999990' || (620 + n)::text $$;
create or replace function lcch(n int) returns text language sql as $$ select ag_chave(lctel(n)) $$;
create or replace function lcc(n int) returns ag_clientes language sql security definer as
$$ select * from ag_clientes where barbearia_id = lcb() and chave = lcch(n) $$;
create or replace function lcl(p text) returns ag_cli_listas language sql security definer as
$$ select * from ag_cli_listas where id = (lcv(p)->>'lote')::uuid $$;
-- um cliente do arquivo
create or replace function lcp(n int, p_nome text, p_nasc text default null, p_ult text default null, p_srv text default null) returns jsonb language sql as
$$ select jsonb_build_object('nome', p_nome, 'telefone', lctel(n), 'nascimento', p_nasc, 'ultimo', p_ult, 'servico', p_srv) $$;
-- o cliente n na lista do painel, e a posição dele
create or replace function lcitem(n int) returns jsonb language sql as
$$ select x from jsonb_array_elements(tt('clientes', '{}')->'itens') x where x->>'chave' = lcch(n) $$;
create or replace function lcpos(n int) returns int language sql as
$$ select (o - 1)::int from jsonb_array_elements(tt('clientes', '{}')->'itens') with ordinality t(x, o) where x->>'chave' = lcch(n) $$;

create temp table lc0 as select (select count(*) from ag_clientes where barbearia_id = lcb()) clientes,
  (select count(*) from ag_wa_saida) wa, (select count(*) from ag_app_fila) app;
grant select on lc0 to anon;

-- ---------------------------------------------------------------- 0. como a migração deixa
select chk('a 045 criou o lote (fechado para o site) e as colunas; ninguém ganhou data nem marca de lista',
  exists(select 1 from pg_class where relname = 'ag_cli_listas' and relrowsecurity)
  and not has_table_privilege('anon', 'ag_cli_listas', 'select')
  and (select count(*) from information_schema.columns where table_name = 'ag_clientes' and column_name in ('lista_id','ultimo_as','ultimo_as_servico')) = 3
  and not exists(select 1 from ag_clientes where lista_id is not null or ultimo_as is not null)
  and not exists(select 1 from ag_cli_listas));
select chk('o site só chega na carga pela chave de uso único: as funções da lista são fechadas',
  has_function_privilege('anon', 'ag_imp_carga(uuid, text, text, jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_imp_cli_lote(uuid, jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_imp_cli_parte(uuid, jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_imp_cli_fim(uuid, jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_imp_cli_desfazer(uuid, uuid)', 'execute'));

insert into lcr values ('rel0', tt('relatorio', jsonb_build_object('de', ag_hoje()::text, 'ate', ag_hoje()::text))->'contagem'->'novos_clientes');
-- quem já estava em Clientes: um com nome e um sem nome
select ag_cliente_upsert(lcb(), 'Ja Existe', lctel(0));
select ag_cliente_upsert(lcb(), null, lctel(1));

-- ---------------------------------------------------------------- 1. chave de uso único e lote
-- chave de mentira (64 letras); o banco só guarda o sha256 da chave
select repeat('ab45', 16) as lc_k, encode(sha256(convert_to(repeat('ab45', 16), 'UTF8')), 'hex') as lc_h \gset
insert into lcr values ('k0', ag_imp_chave_nova(lcb(), :'lc_h', 30));
set role anon;
insert into lcr values ('l_errada', ag_imp_carga(lcb(), left(:'lc_k', 31), 'cli_lote', '{"arquivo":"Lista teste 045"}'));
insert into lcr values ('l1', ag_imp_carga(lcb(), :'lc_k', 'cli_lote', '{"arquivo":"Lista teste 045"}'));
reset role;
select chk('chave errada não abre lote; a certa abre',
  lcok('k0') and not lcok('l_errada') and lcv('l_errada')->>'motivo' = 'chave' and lcok('l1')
  and (select count(*) from ag_cli_listas) = 1 and (lcl('l1')).arquivo = 'Lista teste 045' and (lcl('l1')).fim_em is null, lcv('l1'));

-- ---------------------------------------------------------------- 2. uma parte
set role anon;
insert into lcr values ('p1', ag_imp_carga(lcb(), :'lc_k', 'cli_parte', jsonb_build_object('lote', lcv('l1')->>'lote', 'clientes', jsonb_build_array(
  lcp(2, '  Cliente   Novo  ', '2001-05-20', (ag_hoje() - 10)::text, 'CORTE DE CABELO'),
  lcp(0, 'Outro Nome', '1990-01-02', (ag_hoje() - 3)::text, 'BARBA'),
  lcp(1, 'Nome Que Faltava', null, null, null),
  jsonb_build_object('nome', 'Telefone Curto', 'telefone', '3599999'),
  jsonb_build_object('nome', 'Com Mais Cinco', 'telefone', '5535999990639'),
  lcp(3, 'Marcado Para Frente', '1800-01-01', (ag_hoje() + 30)::text, 'CABELO CLUBE'),
  jsonb_build_object('nome', 'Com Mascara', 'telefone', '(35) 99999-0624', 'ultimo', (ag_hoje() - 400)::text, 'servico', 'x'),
  lcp(5, '', null, (ag_hoje() - 1)::text, null)))));
reset role;
select chk('parte: 4 novos, 2 que já existiam e 2 de fora (telefone curto e com +55)',
  lcok('p1') and (lcv('p1')->>'novos')::int = 4 and (lcv('p1')->>'existentes')::int = 2 and (lcv('p1')->>'ignorados')::int = 2
  and (select count(*) from ag_clientes where barbearia_id = lcb()) = (select clientes from lc0) + 2 + 4, lcv('p1'));
select chk('cliente novo: nome sem espaços a mais, só os números do telefone, nascimento, último agendamento e serviço',
  (lcc(2)).nome = 'Cliente Novo' and (lcc(2)).telefone = lctel(2) and (lcc(2)).nascimento = date '2001-05-20'
  and (lcc(2)).ultimo_as = ag_hoje() - 10 and (lcc(2)).ultimo_as_servico = 'CORTE DE CABELO'
  and (lcc(2)).lista_id = (lcv('l1')->>'lote')::uuid, to_jsonb(lcc(2)) - 'id');
select chk('quem já existia: o nome e o telefone ficam; entra o nascimento que faltava e a data de lá; sem marca da lista',
  (lcc(0)).nome = 'Ja Existe' and (lcc(0)).telefone = lctel(0) and (lcc(0)).nascimento = date '1990-01-02'
  and (lcc(0)).ultimo_as = ag_hoje() - 3 and (lcc(0)).ultimo_as_servico = 'BARBA' and (lcc(0)).lista_id is null
  and (lcc(1)).nome = 'Nome Que Faltava' and (lcc(1)).lista_id is null and (lcc(1)).ultimo_as is null, to_jsonb(lcc(0)) - 'id');
select chk('horário marcado para a frente não é visita; nascimento absurdo não entra; telefone com máscara vira só números; sem nome entra',
  (lcc(3)).nome = 'Marcado Para Frente' and (lcc(3)).ultimo_as is null and (lcc(3)).ultimo_as_servico is null and (lcc(3)).nascimento is null
  and (lcc(4)).telefone = lctel(4) and (lcc(4)).ultimo_as = ag_hoje() - 400
  and (lcc(5)).nome is null and (lcc(5)).ultimo_as = ag_hoje() - 1
  and not exists(select 1 from ag_clientes where barbearia_id = lcb() and chave = lcch(19)), to_jsonb(lcc(3)) - 'id');

-- ---------------------------------------------------------------- 3. o que é recusado não deixa nada
set role anon;
insert into lcr values ('e_data', ag_imp_carga(lcb(), :'lc_k', 'cli_parte', jsonb_build_object('lote', lcv('l1')->>'lote', 'clientes', jsonb_build_array(
  lcp(6, 'Entraria', null, null, null), lcp(7, 'Data Torta', '20/05/2001', null, null)))));
insert into lcr values ('e_lote', ag_imp_carga(lcb(), :'lc_k', 'cli_parte', jsonb_build_object('lote', 'isto não é um lote', 'clientes', jsonb_build_array(lcp(6, 'X')))));
insert into lcr values ('e_vazio', ag_imp_carga(lcb(), :'lc_k', 'cli_parte', jsonb_build_object('lote', lcv('l1')->>'lote', 'clientes', '[]'::jsonb)));
insert into lcr values ('e_muitos', ag_imp_carga(lcb(), :'lc_k', 'cli_parte', jsonb_build_object('lote', lcv('l1')->>'lote',
  'clientes', (select jsonb_agg(lcp(6, 'Muitos')) from generate_series(1, 301)))));
insert into lcr values ('e_acao', ag_imp_carga(lcb(), :'lc_k', 'cli_desfazer', jsonb_build_object('lote', lcv('l1')->>'lote')));
reset role;
select chk('data torta: a parte inteira volta atrás e o motivo diz só a posição',
  not lcok('e_data') and lcv('e_data')->>'motivo' = 'data na posição 1' and (lcc(6)).id is null and (lcc(7)).id is null, lcv('e_data'));
select chk('lote que não existe, parte vazia, parte com mais de 300 e desfazer pela chave: recusados',
  lcv('e_lote')->>'motivo' = 'lote' and lcv('e_vazio')->>'motivo' = 'clientes' and lcv('e_muitos')->>'motivo' = 'clientes'
  and lcv('e_acao')->>'motivo' = 'acao' and (lcc(6)).id is null, jsonb_build_object('l', lcv('e_lote'), 'v', lcv('e_vazio'), 'm', lcv('e_muitos'), 'a', lcv('e_acao')));

-- ---------------------------------------------------------------- 4. fechar o lote
set role anon;
insert into lcr values ('f1', ag_imp_carga(lcb(), :'lc_k', 'cli_fim', jsonb_build_object('lote', lcv('l1')->>'lote')));
insert into lcr values ('p_fechado', ag_imp_carga(lcb(), :'lc_k', 'cli_parte', jsonb_build_object('lote', lcv('l1')->>'lote', 'clientes', jsonb_build_array(lcp(6, 'Depois Do Fim')))));
reset role;
select chk('fim: 8 recebidos = 4 novos + 2 que já existiam + 2 de fora; o lote fecha e não aceita mais parte',
  lcok('f1') and (lcv('f1')->>'linhas')::int = 8 and (lcv('f1')->>'novos')::int = 4 and (lcv('f1')->>'existentes')::int = 2
  and (lcv('f1')->>'ignorados')::int = 2 and (lcv('f1')->>'total_clientes')::int = (select clientes from lc0) + 6
  and (lcl('l1')).fim_em is not null and lcv('p_fechado')->>'motivo' = 'lote' and (lcc(6)).id is null, lcv('f1'));

-- ---------------------------------------------------------------- 5. no painel
select chk('lista de Clientes: traz a data de lá; quem tem data mais nova vem antes de quem tem data antiga, e os sem data ficam no fim',
  (lcitem(2)->>'ultimo_as')::date = ag_hoje() - 10 and lcitem(2)->>'ultima' is null and (lcitem(2)->>'visitas')::int = 0
  and lcpos(5) < lcpos(0) and lcpos(0) < lcpos(2) and lcpos(2) < lcpos(4) and lcpos(4) < lcpos(3),
  jsonb_build_object('p5', lcpos(5), 'p0', lcpos(0), 'p2', lcpos(2), 'p4', lcpos(4), 'p3', lcpos(3)));
select chk('Relatório: "Clientes novos" de hoje conta os 2 cadastrados no painel, não os 4 que a lista criou',
  (tt('relatorio', jsonb_build_object('de', ag_hoje()::text, 'ate', ag_hoje()::text))->'contagem'->>'novos_clientes')::int = (lcv('rel0'))::int + 2,
  jsonb_build_object('antes', lcv('rel0'), 'agora', tt('relatorio', jsonb_build_object('de', ag_hoje()::text, 'ate', ag_hoje()::text))->'contagem'->'novos_clientes'));
select chk('ficha do cliente: data e serviço do último agendamento de lá',
  (tt('cliente', jsonb_build_object('chave', lcch(2)))->'cliente'->>'ultimo_as')::date = ag_hoje() - 10
  and tt('cliente', jsonb_build_object('chave', lcch(2)))->'cliente'->>'ultimo_as_servico' = 'CORTE DE CABELO');

-- ---------------------------------------------------------------- 6. a mesma lista de novo e carga que parou no meio
set role anon;
insert into lcr values ('l2', ag_imp_carga(lcb(), :'lc_k', 'cli_lote', '{"arquivo":"Lista teste 045"}'));
insert into lcr values ('p2', ag_imp_carga(lcb(), :'lc_k', 'cli_parte', jsonb_build_object('lote', lcv('l2')->>'lote', 'clientes', jsonb_build_array(
  lcp(2, 'Cliente Novo Mudou', '1999-09-09', (ag_hoje() - 20)::text, 'BARBA'), lcp(8, 'Do Lote Dois', null, (ag_hoje() - 5)::text, 'BARBA')))));
insert into lcr values ('l3', ag_imp_carga(lcb(), :'lc_k', 'cli_lote', '{"arquivo":"Lista teste 045"}'));
insert into lcr values ('p3', ag_imp_carga(lcb(), :'lc_k', 'cli_parte', jsonb_build_object('lote', lcv('l3')->>'lote', 'clientes', jsonb_build_array(
  lcp(8, 'Do Lote Dois', null, (ag_hoje() - 5)::text, 'BARBA'), lcp(9, 'Do Lote Tres', null, null, null)))));
insert into lcr values ('f3', ag_imp_carga(lcb(), :'lc_k', 'cli_fim', jsonb_build_object('lote', lcv('l3')->>'lote')));
reset role;
select chk('a mesma pessoa de novo: nada muda nela (data mais antiga não troca a mais nova) e conta como já existente',
  (lcv('p2')->>'novos')::int = 1 and (lcv('p2')->>'existentes')::int = 1 and (lcc(2)).nome = 'Cliente Novo'
  and (lcc(2)).nascimento = date '2001-05-20' and (lcc(2)).ultimo_as = ag_hoje() - 10 and (lcc(2)).ultimo_as_servico = 'CORTE DE CABELO'
  and (lcc(2)).lista_id = (lcv('l1')->>'lote')::uuid, lcv('p2'));
select chk('carga que parou no meio (lote sem fim): rodando de novo, o que ela criou passa para o lote novo e conta como novo',
  (lcv('p3')->>'novos')::int = 2 and (lcv('p3')->>'existentes')::int = 0 and (lcc(8)).lista_id = (lcv('l3')->>'lote')::uuid
  and (lcv('f3')->>'novos')::int = 2 and (lcv('f3')->>'linhas')::int = 2
  and (select count(*) from ag_clientes where lista_id = (lcv('l2')->>'lote')::uuid) = 0, jsonb_build_object('p3', lcv('p3'), 'f3', lcv('f3')));

-- ---------------------------------------------------------------- 7. desfazer
-- o cliente 3 foi mexido no painel depois da lista: esse fica
insert into lcr values ('ed', tt('cliente_salvar', jsonb_build_object('chave', lcch(3), 'nome', 'Marcado Para Frente', 'telefone', lctel(3), 'obs', 'gosta de café')));
insert into lcr values ('d1', ag_imp_cli_desfazer(lcb(), (lcv('l1')->>'lote')::uuid));
insert into lcr values ('d1b', ag_imp_cli_desfazer(lcb(), (lcv('l1')->>'lote')::uuid));
select chk('desfazer: apaga quem a lista criou e ninguém usou; quem foi mexido no painel fica, sem a marca; quem já existia fica como ficou',
  lcok('ed') and lcok('d1') and (lcv('d1')->>'apagados')::int = 3 and (lcv('d1')->>'ficaram')::int = 1
  and (lcc(2)).id is null and (lcc(4)).id is null and (lcc(5)).id is null
  and (lcc(3)).id is not null and (lcc(3)).lista_id is null and (lcc(3)).obs = 'gosta de café'
  and (lcc(0)).nome = 'Ja Existe' and (lcc(0)).ultimo_as = ag_hoje() - 3 and (lcc(8)).id is not null
  and (lcl('l1')).desfeito_em is not null and lcv('d1b')->>'motivo' = 'ja_desfeito', jsonb_build_object('d1', lcv('d1'), 'd1b', lcv('d1b')));
select chk('nenhuma mensagem saiu (WhatsApp e app do cliente)',
  (select count(*) from ag_wa_saida) = (select wa from lc0) and (select count(*) from ag_app_fila) = (select app from lc0));

-- ---------------------------------------------------------------- limpeza
set role anon;
insert into lcr values ('fim', ag_imp_carga(lcb(), :'lc_k', 'fim', '{}'));
insert into lcr values ('sem_chave', ag_imp_carga(lcb(), :'lc_k', 'cli_lote', '{}'));
reset role;
create temp table lc_ch as select lcch(n) ch from generate_series(0, 19) n;
delete from ag_clientes where barbearia_id = lcb() and chave in (select ch from lc_ch);
delete from ag_cli_listas where barbearia_id = lcb();
select chk('limpeza: a chave foi apagada (e sem ela nada entra), e nada da lista de mentira ficou',
  lcok('fim') and lcv('sem_chave')->>'motivo' = 'chave' and not exists(select 1 from ag_imp_chave where barbearia_id = lcb())
  and not exists(select 1 from ag_cli_listas) and not exists(select 1 from ag_clientes where lista_id is not null or ultimo_as is not null)
  and (select count(*) from ag_clientes where barbearia_id = lcb()) = (select clientes from lc0));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
