\set QUIET on
-- ===== Agendar sem telefone pelo painel + desconto de membro nos produtos (042) =====
-- Roda depois de teste_tempo_comanda.sql, com a 042 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Horários numa quinta-feira daqui a 17 semanas (longe dos outros testes), com o Saulo e o Gustavo
-- (08:30-12:00 e 13:30-19:00). Telefones de mentira 35999990576 a 35999990585.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create or replace function st_dia() returns date language sql as
$$ select ag_hoje() + 119 + ((4 - extract(dow from ag_hoje() + 119)::int + 7) % 7) $$;
create temp table st_v(k text primary key, id uuid);
create temp table st_r(k text primary key, v jsonb);
create or replace function stb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function st(p text) returns uuid language sql as $$ select id from st_v where k = p $$;
create or replace function str(p text) returns jsonb language sql as $$ select v from st_r where k = p $$;
create or replace function st_ok(k text) returns boolean language sql as $$ select coalesce((str(k)->>'ok')::boolean, false) $$;
create or replace function st_mot(k text) returns text language sql as $$ select str(k)->>'motivo' $$;
create or replace function st_tel(n int) returns text language sql as $$ select '359999905' || n::text $$;
create or replace function st_ch(n int) returns text language sql as $$ select ag_chave(st_tel(n)) $$;
create or replace function st_a(p_id uuid) returns ag_agendamentos language sql as $$ select * from ag_agendamentos where id = p_id $$;
create or replace function st_ids(p text[]) returns jsonb language sql as $$ select jsonb_agg(sid(x)) from unnest(p) x $$;
-- pedido de agendamento pelo painel; p_tel nulo = a chave do telefone nem vai no pedido
create or replace function st_ped(p_nome text, p_tel text, p_barb text, p_ini text, p_serv text[], p_extra jsonb default '{}') returns jsonb language sql as
$$ select tt('agendar', jsonb_strip_nulls(jsonb_build_object('barbeiro_id', bid(p_barb), 'data', st_dia(), 'inicio', p_ini,
     'servicos', st_ids(p_serv), 'cliente_nome', p_nome, 'cliente_telefone', p_tel, 'atraso_ok', true)) || p_extra) $$;
create or replace function st_id(k text) returns uuid language sql as $$ select (str(k)->'criados'->0->>'id')::uuid $$;
create or replace function st_s(p_id uuid, d jsonb) returns jsonb language sql as
$$ select tt('comanda_salvar', jsonb_build_object('id', p_id) || d) $$;
-- o horário como o painel recebe na agenda do dia
create or replace function st_item(p_id uuid) returns jsonb language sql as
$$ select x from jsonb_array_elements(tt('dia', jsonb_build_object('data', st_dia()))->'agendamentos') x where x->>'id' = p_id::text $$;
create or replace function st_sem(p_id uuid) returns boolean language sql as
$$ select a.cliente_telefone = '' and left(a.cliente_chave, 4) = 'sem:' and length(a.cliente_chave) > 20 from ag_agendamentos a where a.id = p_id $$;
create or replace function st_avisos() returns jsonb language sql as
$$ select jsonb_build_object('wa', (select count(*) from ag_wa_saida), 'app', (select count(*) from ag_app_fila)) $$;
create or replace function st_forma() returns uuid language sql as
$$ select id from ag_formas_pagamento where barbearia_id = stb() and nome = 'Dinheiro' $$;
create or replace function st_total(p_id uuid) returns numeric language sql as
$$ select coalesce(sum(preco), 0) from ag_agendamento_servicos where agendamento_id = p_id $$;
create or replace function st_din(p_valor numeric) returns jsonb language sql as
$$ select jsonb_build_object('pagamentos', jsonb_build_array(jsonb_build_object('forma_id', st_forma(), 'valor', p_valor))) $$;
create or replace function st_pl() returns uuid language sql as
$$ select id from ag_planos where barbearia_id = stb() and ativo and preco > 0 order by preco, nome limit 1 $$;
create or replace function st_prod(p_nome text) returns ag_produtos language sql as
$$ select * from ag_produtos where barbearia_id = stb() and nome = p_nome $$;
create or replace function st_cfg() returns ag_config language sql as $$ select * from ag_config where barbearia_id = stb() $$;

create temp table st_cfg0 as select agendar_sem_telefone, clube_desc_produtos from ag_config where barbearia_id = stb();
create temp table st_n0 as select (select coalesce(max(id), 0) from ag_notificacoes) n, (select coalesce(max(id), 0) from ag_wa_saida) w,
  (select coalesce(max(id), 0) from ag_app_fila) a, (select count(*) from ag_clientes where barbearia_id = stb()) cli;

-- ---------------------------------------------------------------- 0. o que a 042 criou
select chk('a 042 criou as duas opções (sem telefone ligado, desconto geral de 10%) e o desconto do produto pode ficar vazio',
  (st_cfg()).agendar_sem_telefone and (st_cfg()).clube_desc_produtos = 10
  and exists(select 1 from information_schema.columns where table_name = 'ag_produtos' and column_name = 'desconto_clube'
              and is_nullable = 'YES' and column_default is null),
  jsonb_build_object('sem', (st_cfg()).agendar_sem_telefone, 'pct', (st_cfg()).clube_desc_produtos));

-- ---------------------------------------------------------------- 1. agendar sem telefone
create temp table st_av0 as select st_avisos() v;
insert into st_r values ('a1', st_ped('Sem Fone Um', '', 'Saulo', '09:00', array['Corte de cabelo']));
insert into st_r values ('a2', st_ped('Sem Fone Dois', null, 'Saulo', '10:00', array['Corte de cabelo']));
insert into st_r values ('a3', st_ped('Sem Fone Três', '( ) -', 'Saulo', '11:00', array['Corte de cabelo']));
select chk('sem telefone: marca só com o nome (campo vazio, sem o campo ou só com traços e parênteses)',
  st_ok('a1') and st_ok('a2') and st_ok('a3') and st_sem(st_id('a1')) and st_sem(st_id('a2')) and st_sem(st_id('a3')),
  jsonb_build_object('a1', str('a1'), 'a2', str('a2'), 'a3', str('a3')));
select chk('sem telefone: cada cliente tem a sua chave, não é do clube e não entra em Clientes',
  (select count(distinct cliente_chave) from ag_agendamentos where id in (st_id('a1'), st_id('a2'), st_id('a3'))) = 3
  and not exists(select 1 from ag_agendamentos where id in (st_id('a1'), st_id('a2'), st_id('a3')) and is_clube)
  and (select count(*) from ag_clientes where barbearia_id = stb()) = (select cli from st_n0)
  and not exists(select 1 from ag_clientes where barbearia_id = stb() and (chave = '' or left(chave, 4) = 'sem:')));
select chk('sem telefone: nenhuma mensagem de WhatsApp nem aviso do app é criado', st_avisos() = (select v from st_av0),
  jsonb_build_object('antes', (select v from st_av0), 'depois', st_avisos()));
select chk('sem telefone: a agenda do dia mostra o horário sem telefone, sem clube, sem cobrança e sem crédito',
  (st_item(st_id('a1'))->>'cliente_telefone') = '' and (st_item(st_id('a1'))->>'cliente_nome') = 'Sem Fone Um'
  and (st_item(st_id('a1'))->>'assinante') = 'false' and (st_item(st_id('a1'))->>'desc_membro') = 'false'
  and st_item(st_id('a1'))->'clube_cob' in ('null'::jsonb) is not false and (st_item(st_id('a1'))->>'credito_disp') is null,
  st_item(st_id('a1')) - 'servicos');

insert into st_r values ('e1', st_ped('Fone Curto', '12345', 'Saulo', '13:30', array['Corte de cabelo']));
insert into st_r values ('e2', st_ped('', '', 'Saulo', '13:30', array['Corte de cabelo']));
insert into st_r values ('e3', st_ped('Sem Fone Clube', '', 'Saulo', '13:30', array['Barba Clube']));
select chk('sem telefone: número pela metade é recusado, o nome é obrigatório e serviço do clube pede o telefone',
  st_mot('e1') = 'telefone_invalido' and st_mot('e2') = 'nome' and st_mot('e3') = 'clube_telefone'
  and not exists(select 1 from ag_agendamentos where data = st_dia() and to_char(inicio, 'HH24:MI') = '13:30'),
  jsonb_build_object('e1', str('e1'), 'e2', str('e2'), 'e3', str('e3')));

insert into st_r values ('off', tt('config_salvar', jsonb_build_object('agendar_sem_telefone', false)));
insert into st_r values ('e4', st_ped('Sem Fone Desligado', '', 'Saulo', '13:30', array['Corte de cabelo']));
insert into st_r values ('on', tt('config_salvar', jsonb_build_object('agendar_sem_telefone', true)));
select chk('opção desligada nas Configurações: sem telefone volta a ser recusado; ligada de novo, vale',
  st_ok('off') and st_mot('e4') = 'telefone_invalido' and st_ok('on') and (st_cfg()).agendar_sem_telefone, str('e4'));

insert into st_r values ('rec', st_ped('Sem Fone Toda Semana', '', 'Gustavo', '09:00', array['Corte de cabelo'],
  jsonb_build_object('repetir_semanas', 1, 'repetir_vezes', 3)));
select chk('sem telefone e recorrente: os 3 horários da série ficam com a mesma chave',
  st_ok('rec') and jsonb_array_length(str('rec')->'criados') = 3
  and (select count(distinct a.cliente_chave) = 1 and bool_and(a.cliente_telefone = '' and left(a.cliente_chave, 4) = 'sem:')
         and count(distinct a.recorrencia_id) = 1
         from ag_agendamentos a where a.id in (select (x->>'id')::uuid from jsonb_array_elements(str('rec')->'criados') x)),
  str('rec'));

-- ---------------------------------------------------------------- 2. comanda: pôr e tirar o telefone
insert into st_r values ('s1', st_s(st_id('a1'), jsonb_build_object('cliente_telefone', st_tel(76))));
select chk('comanda: pôr o telefone depois liga o horário ao cliente (chave do telefone e cadastro em Clientes)',
  st_ok('s1') and (st_a(st_id('a1'))).cliente_chave = st_ch(76) and (st_a(st_id('a1'))).cliente_telefone = st_tel(76)
  and exists(select 1 from ag_clientes where barbearia_id = stb() and chave = st_ch(76)), str('s1'));
insert into st_r values ('s2', st_s(st_id('a1'), jsonb_build_object('cliente_telefone', '')));
select chk('comanda: tirar o telefone deixa o horário sem telefone, com chave própria',
  st_ok('s2') and st_sem(st_id('a1')) and (st_a(st_id('a1'))).cliente_nome = 'Sem Fone Um', str('s2'));
create temp table st_k1 as select cliente_chave ch from ag_agendamentos where id = st_id('a1');
insert into st_r values ('s3', st_s(st_id('a1'), jsonb_build_object('cliente_telefone', '', 'cliente_nome', 'Sem Fone Um Novo')));
select chk('comanda sem telefone: trocar só o nome funciona e a chave continua a mesma',
  st_ok('s3') and (st_a(st_id('a1'))).cliente_nome = 'Sem Fone Um Novo' and (st_a(st_id('a1'))).cliente_chave = (select ch from st_k1)
  and st_sem(st_id('a1')), str('s3'));
insert into st_r values ('s4', st_s(st_id('a1'), jsonb_build_object('cliente_telefone', '123')));
insert into st_r values ('s5', st_s(st_id('a1'), jsonb_build_object('servicos', st_ids(array['Corte de cabelo', 'Barba Clube']), 'forcar', true)));
select chk('comanda sem telefone: número pela metade é recusado e serviço do clube pede o telefone',
  st_mot('s4') = 'telefone_invalido' and st_mot('s5') = 'clube_telefone' and st_sem(st_id('a1'))
  and (select count(*) from ag_agendamento_servicos where agendamento_id = st_id('a1')) = 1,
  jsonb_build_object('s4', str('s4'), 's5', str('s5')));

-- horário com telefone: com a opção desligada o telefone não pode ser tirado
insert into st_r values ('b1', st_ped('Com Fone', st_tel(77), 'Saulo', '14:30', array['Corte de cabelo']));
insert into st_r values ('off2', tt('config_salvar', jsonb_build_object('agendar_sem_telefone', false)));
insert into st_r values ('s6', st_s(st_id('b1'), jsonb_build_object('cliente_telefone', '')));
insert into st_r values ('s7', st_s(st_id('a2'), jsonb_build_object('cliente_nome', 'Sem Fone Dois Novo')));
insert into st_r values ('on2', tt('config_salvar', jsonb_build_object('agendar_sem_telefone', true)));
select chk('opção desligada: não dá para tirar o telefone de um horário, mas quem já está sem telefone continua editável',
  st_ok('b1') and st_mot('s6') = 'telefone_invalido' and (st_a(st_id('b1'))).cliente_chave = st_ch(77)
  and st_ok('s7') and (st_a(st_id('a2'))).cliente_nome = 'Sem Fone Dois Novo' and st_sem(st_id('a2')),
  jsonb_build_object('s6', str('s6'), 's7', str('s7')));

-- assinante: o horário do clube não pode ficar sem telefone
insert into st_r values ('ass', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Assinante Sem Fone', 'telefone', st_tel(78),
  'plano_id', st_pl(), 'cobranca', 'manual', 'desde', (ag_hoje() - 5)::text, 'recorrencia', 'mensal', 'status', 'ativo')));
create temp table st_sv as select s.id, s.nome from ag_servicos s
  where s.id = any(ag_plano_servicos(stb(), st_ch(78))) and s.is_clube order by s.ordem limit 1;
insert into st_r values ('c1', tt('agendar', jsonb_build_object('barbeiro_id', bid('Saulo'), 'data', st_dia(), 'inicio', '15:30',
  'servicos', (select jsonb_build_array(id) from st_sv), 'cliente_nome', 'Assinante Sem Fone', 'cliente_telefone', st_tel(78), 'atraso_ok', true)));
insert into st_r values ('s8', st_s(st_id('c1'), jsonb_build_object('cliente_telefone', '')));
select chk('clube: o horário do assinante não pode ficar sem telefone',
  st_ok('ass') and st_ok('c1') and (st_a(st_id('c1'))).is_clube and st_mot('s8') = 'clube_telefone'
  and (st_a(st_id('c1'))).cliente_chave = st_ch(78), jsonb_build_object('c1', str('c1'), 's8', str('s8')));

-- ---------------------------------------------------------------- 3. finalizar, cancelar e crédito
insert into st_r values ('f2', tt('finalizar', jsonb_build_object('id', st_id('a2')) || st_din(st_total(st_id('a2')))));
select chk('sem telefone: a comanda fecha e recebe normalmente',
  st_ok('f2') and (st_a(st_id('a2'))).status = 'concluido' and (st_a(st_id('a2'))).total = st_total(st_id('a2'))
  and st_sem(st_id('a2')), str('f2'));
insert into st_r values ('x2', tt('status', jsonb_build_object('id', st_id('a2'), 'status', 'cancelado', 'credito', true)));
insert into st_r values ('a4', st_ped('Sem Fone Quatro', '', 'Gustavo', '10:00', array['Corte de cabelo']));
select chk('sem telefone: o crédito de uma comanda paga e cancelada fica só na chave dela e não vai para outro cliente sem telefone',
  st_ok('x2') and (st_a(st_id('a2'))).status = 'cancelado'
  and (select count(*) = 1 and bool_and(k.cliente_chave = (st_a(st_id('a2'))).cliente_chave and k.saldo = st_total(st_id('a2')) and k.status = 'aberto')
         from ag_creditos k where k.origem_agendamento_id = st_id('a2'))
  and st_ok('a4') and coalesce((str('a4')->>'credito_usado')::numeric, 0) = 0 and (st_a(st_id('a4'))).credito_usado = 0
  and (st_item(st_id('a4'))->>'credito_disp') is null,
  jsonb_build_object('x2', str('x2'), 'a4', str('a4')));
insert into st_r values ('x3', tt('status', jsonb_build_object('id', st_id('a3'), 'status', 'nao_compareceu')));
insert into st_r values ('m4', tt('remarcar', jsonb_build_object('id', st_id('a4'), 'inicio', '11:00')));
select chk('sem telefone: marcar falta e mudar de horário funcionam, sem avisar ninguém',
  st_ok('x3') and (st_a(st_id('a3'))).status = 'nao_compareceu' and st_ok('m4') and to_char((st_a(st_id('a4'))).inicio, 'HH24:MI') = '11:00'
  and st_sem(st_id('a4'))
  and not exists(select 1 from ag_wa_saida w where w.id > (select w from st_n0) and w.ref_id in (st_id('a1'), st_id('a2'), st_id('a3'), st_id('a4')))
  and not exists(select 1 from ag_app_fila f where f.id > (select a from st_n0) and f.chave like 'sem:%'),
  jsonb_build_object('x3', str('x3'), 'm4', str('m4')));

-- com telefone tudo continua igual
select chk('com telefone nada mudou: chave do telefone, cadastro em Clientes e horário normal',
  (st_a(st_id('b1'))).cliente_chave = st_ch(77) and (st_a(st_id('b1'))).cliente_telefone = st_tel(77)
  and exists(select 1 from ag_clientes where barbearia_id = stb() and chave = st_ch(77)));

-- ---------------------------------------------------------------- 4. desconto de membro nos produtos
insert into st_r values ('p1', tt('produto_salvar', jsonb_build_object('nome', 'Pomada ST Geral', 'preco', 50)));
insert into st_r values ('p2', tt('produto_salvar', jsonb_build_object('nome', 'Pomada ST Vinte', 'preco', 50, 'desconto_clube', 20)));
insert into st_r values ('p3', tt('produto_salvar', jsonb_build_object('nome', 'Pomada ST Zero', 'preco', 50, 'desconto_clube', 0)));
insert into st_r values ('p4', tt('produto_salvar', jsonb_build_object('nome', 'Pomada ST Errada', 'preco', 50, 'desconto_clube', -1)));
select chk('produto: desconto vazio fica vazio (usa o geral), 20 e 0 ficam como foram postos e valor errado é recusado',
  st_ok('p1') and (st_prod('Pomada ST Geral')).desconto_clube is null and st_ok('p2') and (st_prod('Pomada ST Vinte')).desconto_clube = 20
  and st_ok('p3') and (st_prod('Pomada ST Zero')).desconto_clube = 0 and st_mot('p4') = 'desconto'
  and (st_prod('Pomada ST Errada')).id is null, jsonb_build_object('p1', str('p1'), 'p4', str('p4')));
select chk('preço do membro: 10% no produto sem desconto próprio, 20% no que tem, cheio no que está em 0 e para quem não é membro',
  ag_preco_prod_m((st_prod('Pomada ST Geral')).id, true) = 45 and ag_preco_prod_m((st_prod('Pomada ST Vinte')).id, true) = 40
  and ag_preco_prod_m((st_prod('Pomada ST Zero')).id, true) = 50 and ag_preco_prod_m((st_prod('Pomada ST Geral')).id, false) = 50
  and ag_preco_prod_m((st_prod('Pomada ST Geral')).id, null) = 50,
  jsonb_build_object('geral', ag_preco_prod_m((st_prod('Pomada ST Geral')).id, true), 'vinte', ag_preco_prod_m((st_prod('Pomada ST Vinte')).id, true),
    'zero', ag_preco_prod_m((st_prod('Pomada ST Zero')).id, true)));
insert into st_r values ('g1', tt('config_salvar', jsonb_build_object('clube_desc_produtos', '15')));
select chk('Configurações: mudar o desconto geral para 15% muda só o produto que usa o geral',
  st_ok('g1') and (st_cfg()).clube_desc_produtos = 15 and ag_preco_prod_m((st_prod('Pomada ST Geral')).id, true) = 42.5
  and ag_preco_prod_m((st_prod('Pomada ST Vinte')).id, true) = 40 and ag_preco_prod_m((st_prod('Pomada ST Zero')).id, true) = 50, str('g1'));
insert into st_r values ('g2', tt('config_salvar', jsonb_build_object('clube_desc_produtos', '150')));
insert into st_r values ('g3', tt('config_salvar', jsonb_build_object('clube_desc_produtos', 'abc')));
insert into st_r values ('g4', tt('config_salvar', jsonb_build_object('barbearia_nome', (st_cfg()).barbearia_nome)));
select chk('Configurações: desconto fora de 0 a 100 é recusado e salvar outra opção não mexe no desconto',
  st_mot('g2') = 'desconto' and st_mot('g3') = 'desconto' and st_ok('g4') and (st_cfg()).clube_desc_produtos = 15
  and (st_cfg()).agendar_sem_telefone, jsonb_build_object('g2', str('g2'), 'g3', str('g3')));
insert into st_r values ('g5', tt('config_salvar', jsonb_build_object('clube_desc_produtos', '0')));
select chk('Configurações: desconto geral 0 = produto sem desconto próprio sai pelo preço cheio',
  st_ok('g5') and ag_preco_prod_m((st_prod('Pomada ST Geral')).id, true) = 50 and ag_preco_prod_m((st_prod('Pomada ST Vinte')).id, true) = 40, str('g5'));
insert into st_r values ('g6', tt('config_salvar', jsonb_build_object('clube_desc_produtos', '10')));
insert into st_r values ('p5', tt('produto_salvar', jsonb_build_object('id', (st_prod('Pomada ST Vinte')).id, 'nome', 'Pomada ST Vinte', 'desconto_clube', '')));
insert into st_r values ('p6', tt('produto_salvar', jsonb_build_object('id', (st_prod('Pomada ST Zero')).id, 'nome', 'Pomada ST Zero', 'preco', 60)));
select chk('produto: apagar o desconto volta a usar o geral; salvar sem mandar o desconto não mexe nele',
  st_ok('g6') and st_ok('p5') and (st_prod('Pomada ST Vinte')).desconto_clube is null and ag_preco_prod_m((st_prod('Pomada ST Vinte')).id, true) = 45
  and st_ok('p6') and (st_prod('Pomada ST Zero')).desconto_clube = 0 and (st_prod('Pomada ST Zero')).preco = 60,
  jsonb_build_object('p5', str('p5'), 'p6', str('p6')));

-- aplicar a 042 de novo não mexe no que já foi escolhido
\i ../db/042_sem_telefone_desconto_produtos.sql
select chk('rodar a 042 de novo: o produto em 0 continua em 0, as opções continuam e o horário sem telefone continua igual',
  (st_prod('Pomada ST Zero')).desconto_clube = 0 and (st_prod('Pomada ST Geral')).desconto_clube is null
  and (st_cfg()).clube_desc_produtos = 10 and (st_cfg()).agendar_sem_telefone and st_sem(st_id('a1')));
insert into st_r values ('a5', st_ped('Sem Fone Cinco', '', 'Gustavo', '14:00', array['Corte de cabelo']));
select chk('depois de rodar a 042 de novo, agendar sem telefone continua funcionando', st_ok('a5') and st_sem(st_id('a5')), str('a5'));

-- ---------------------------------------------------------------- limpeza
create temp table st_ids_l as
  select id from ag_agendamentos where barbearia_id = stb()
     and (id in (st_id('a1'), st_id('a2'), st_id('a3'), st_id('a4'), st_id('a5'), st_id('b1'), st_id('c1'))
          or id in (select (x->>'id')::uuid from jsonb_array_elements(str('rec')->'criados') x));
create temp table st_ch_l as select st_ch(n) ch from generate_series(76, 85) n;
delete from ag_wa_saida where id > (select w from st_n0);
delete from ag_app_fila where id > (select a from st_n0);
delete from ag_notificacoes where id > (select n from st_n0);
delete from ag_credito_usos where agendamento_id in (select id from st_ids_l);
delete from ag_creditos where origem_agendamento_id in (select id from st_ids_l);
delete from ag_pagamentos where agendamento_id in (select id from st_ids_l);
delete from ag_agendamentos where id in (select id from st_ids_l);
delete from ag_cobrancas where barbearia_id = stb() and assinante_chave in (select ch from st_ch_l);
delete from ag_clube_receb where barbearia_id = stb() and assinante_chave in (select ch from st_ch_l);
delete from ag_assinantes where barbearia_id = stb() and telefone_chave in (select ch from st_ch_l);
delete from ag_clientes where barbearia_id = stb() and chave in (select ch from st_ch_l);
delete from ag_produtos where barbearia_id = stb() and nome like 'Pomada ST %';
update ag_config set agendar_sem_telefone = (select agendar_sem_telefone from st_cfg0),
       clube_desc_produtos = (select clube_desc_produtos from st_cfg0) where barbearia_id = stb();
select chk('limpeza: nada dos horários, produtos e assinante de mentira ficou',
  not exists(select 1 from ag_agendamentos where barbearia_id = stb() and left(cliente_chave, 4) = 'sem:')
  and not exists(select 1 from ag_agendamentos where barbearia_id = stb() and cliente_chave in (select ch from st_ch_l))
  and not exists(select 1 from ag_creditos where left(cliente_chave, 4) = 'sem:')
  and not exists(select 1 from ag_assinantes where barbearia_id = stb() and telefone_chave in (select ch from st_ch_l))
  and not exists(select 1 from ag_produtos where barbearia_id = stb() and nome like 'Pomada ST %')
  and (st_cfg()).agendar_sem_telefone = (select agendar_sem_telefone from st_cfg0)
  and (st_cfg()).clube_desc_produtos = (select clube_desc_produtos from st_cfg0));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
