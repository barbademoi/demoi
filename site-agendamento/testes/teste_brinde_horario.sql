\set QUIET on
-- ===== O brinde do app já entra no horário (039) =====
-- Roda depois de teste_as_completo.sql, com a 039 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Clientes de mentira 35999990530 a 35999990549. Nada sai daqui (nenhum aviso é esperado).
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table bhr(k text primary key, v jsonb);
create temp table bhcfg0 as select * from ag_app_config;
create or replace function bhb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function bhv(p text) returns jsonb language sql as $$ select v from bhr where k = p $$;
create or replace function bhok(k text) returns boolean language sql as $$ select coalesce((bhv(k)->>'ok')::boolean, false) $$;
create or replace function bhbarb(n text) returns uuid language sql as $$ select id from ag_barbeiros where nome = n and barbearia_id = bhb() $$;
create or replace function bhserv(n text) returns uuid language sql as $$ select id from ag_servicos where nome = n and barbearia_id = bhb() $$;
create or replace function bhforma(n text) returns uuid language sql as $$ select id from ag_formas_pagamento where nome = n and barbearia_id = bhb() $$;
create or replace function bhtel(n int) returns text language sql as $$ select '359999905' || lpad(n::text, 2, '0') $$;
create or replace function bhch(n int) returns text language sql as $$ select ag_chave(bhtel(n)) $$;
create or replace function bhbd(n int) returns ag_app_brindes language sql as
$$ select * from ag_app_brindes where barbearia_id = bhb() and chave = bhch(n) $$;
-- o cliente n ganha o brinde (como o site faz ao ativar os avisos no app instalado)
create or replace function bhganha(n int, p_dias int default 30, p_tipo text default 'servico') returns bigint language sql as
$$ insert into ag_app_brindes(barbearia_id, chave, tipo, servico_id, nome, valor, texto, expira_em)
   values (bhb(), bhch(n), p_tipo, case when p_tipo = 'servico' then bhserv('Sobrancelha') end,
           case when p_tipo = 'servico' then 'Sobrancelha' else 'Desconto' end, case when p_tipo = 'servico' then 0 else 10 end,
           case when p_tipo = 'servico' then 'Sobrancelha grátis' else 'R$ 10,00 de desconto' end, ag_hoje() + p_dias)
   returning id $$;
create or replace function bhlivre(p_barb text, p_data date, k int default 0) returns text language sql as
$$ select h from ag_horarios_site(bhb(), bhbarb(p_barb), p_data, 60, false) h offset k limit 1 $$;
-- marca pelo painel
create or replace function bhmarca(p_barb text, p_data date, p_ini text, n int, p_serv text[] default array['Corte de cabelo']) returns jsonb language sql as
$$ select tt('agendar', jsonb_build_object('barbeiro_id', bhbarb(p_barb), 'data', p_data, 'inicio', p_ini,
     'servicos', (select jsonb_agg(bhserv(s)) from unnest(p_serv) s), 'cliente_nome', 'Cliente Horario ' || n, 'cliente_telefone', bhtel(n),
     'atraso_ok', true)) $$;
create or replace function bhag(k text) returns uuid language sql as
$$ select coalesce((bhv(k)->'criados'->0->>'id')::uuid, (bhv(k)->>'id')::uuid, (bhv(k)->>'agendamento_id')::uuid) $$;
create or replace function bhdin(p_valor numeric) returns jsonb language sql as
$$ select jsonb_build_object('pagamentos', jsonb_build_array(jsonb_build_object('forma_id', bhforma('Dinheiro'), 'valor', p_valor))) $$;
-- as linhas de um horário: "nome|preço|duração|tipo" em ordem
create or replace function bhlin(p_ag uuid) returns text language sql as
$$ select coalesce(string_agg(i.nome || '|' || i.preco || '|' || i.duracao_min || '|' || i.tipo, ' ; ' order by i.preco desc, i.nome), '')
     from ag_agendamento_servicos i where i.agendamento_id = p_ag $$;

update ag_app_config set modo = 'todos' where barbearia_id = bhb();
insert into bhr values ('s0', tt('app_brinde_salvar', jsonb_build_object('brinde_ativo', true, 'brinde_tipo', 'servico',
  'brinde_servico_id', bhserv('Sobrancelha'), 'brinde_validade_dias', 30)));

-- ---------------------------------------------------------------- 0. como a migração deixa
select chk('039: a chave "brinde já entra no horário" começa ligada e aparece nos ajustes do painel',
  (select brinde_no_agendamento from ag_app_config where barbearia_id = bhb())
  and bhok('s0') and (bhv('s0')#>>'{config,brinde_no_agendamento}')::boolean
  and (bhv('s0')#>>'{brindes,reservados}')::int = 0, bhv('s0')->'config');
select chk('039: o site não chama as funções novas; o painel continua chamando só ag_adm',
  not exists(select 1 from unnest(array['ag_app_brinde_linha(uuid, uuid)', 'ag_app_brinde_nome(text)',
      'ag_app_brinde_reservar(bigint, uuid)', 'ag_app_brinde_soltar(uuid)', 'ag_app_brinde_proximo(ag_app_brindes)',
      'ag_app_brinde_passar(uuid, text)', 'ag_app_brinde_encaixar(uuid)', 'ag_app_brinde_tg_ag()', 'ag_app_brinde_tg_novo()',
      'ag_app_brinde_tg_status()', 'ag_app_brinde_tg_apaga2()', 'ag_app_brinde_json(ag_app_brindes)',
      'ag_x_app_brinde(uuid, jsonb)', 'ag_x_app_brinde_salvar(uuid, jsonb)']) f, unnest(array['anon', 'authenticated']) rl
     where has_function_privilege(rl, f, 'execute'))
  and has_function_privilege('anon', 'ag_adm(uuid, text, text, jsonb)', 'execute')
  and has_function_privilege('anon', 'ag_agendar(uuid, uuid, date, time, text, text, uuid, uuid, text)', 'execute'));

-- ---------------------------------------------------------------- 1. já tem o brinde e marca um horário (painel)
select bhganha(30);
select chk('ganhou o brinde sem ter horário: fica guardado', (bhbd(30)).status = 'disponivel' and (bhbd(30)).agendamento_id is null);
insert into bhr values ('a30', bhmarca('Saulo', '2026-12-17', bhlivre('Saulo', '2026-12-17'), 30));
select chk('marcou pelo painel: o brinde entra no horário como linha de graça, sem ocupar tempo',
  bhok('a30') and (bhbd(30)).status = 'reservado' and (bhbd(30)).agendamento_id = bhag('a30')
  and not (bhbd(30)).item_da_comanda and (bhbd(30)).usado_valor is null
  and bhlin(bhag('a30')) = 'Corte de cabelo|40.00|45|principal ; Sobrancelha (brinde do app)|0.00|0|adicional'
  and (select a.duracao_min = 45 and a.atualizado_em = a.criado_em from ag_agendamentos a where a.id = bhag('a30')),
  jsonb_build_object('linhas', bhlin(bhag('a30')), 'brinde', to_jsonb(bhbd(30))));
select chk('site: o brinde vem como "reservado", com o dia e a hora do horário',
  ag_app_brinde_json(bhbd(30))->>'status' = 'reservado' and ag_app_brinde_json(bhbd(30))#>>'{horario,data}' = '2026-12-17'
  and ag_app_brinde_json(bhbd(30))#>>'{horario,inicio}' = (select to_char(inicio, 'HH24:MI') from ag_agendamentos where id = bhag('a30'))
  and (ag_app_brinde_json(bhbd(30))->>'no_horario')::boolean, ag_app_brinde_json(bhbd(30)));
insert into bhr values ('m30', tt('app_marcas', '{"data":"2026-12-17"}'));
select chk('painel: brinde que já está na comanda não aparece mais como "usar ao finalizar"',
  bhok('m30') and bhv('m30')#>'{chaves}'->bhch(30)->'brinde' is null, bhv('m30')->'chaves'->bhch(30));
insert into bhr values ('a30b', bhmarca('Saulo', '2026-12-18', bhlivre('Saulo', '2026-12-18'), 30));
select chk('segundo horário do mesmo cliente: o brinde continua só no primeiro',
  bhok('a30b') and (bhbd(30)).agendamento_id = bhag('a30') and bhlin(bhag('a30b')) = 'Corte de cabelo|40.00|45|principal', to_jsonb(bhlin(bhag('a30b'))));

-- ---------------------------------------------------------------- 2. marca pelo site
select bhganha(31);
insert into bhr values ('a31', ag_agendar(bhb(), bhbarb('Rangel'), '2026-12-17', bhlivre('Rangel', '2026-12-17')::time,
  'Cliente Horario 31', bhtel(31), bhserv('Corte de cabelo'), null, 'local')::jsonb);
select chk('marcou pelo site: o brinde entra no horário',
  bhok('a31') and (bhbd(31)).status = 'reservado'
  and bhlin((bhbd(31)).agendamento_id) = 'Corte de cabelo|50.00|45|principal ; Sobrancelha (brinde do app)|0.00|0|adicional',
  jsonb_build_object('r', bhv('a31'), 'linhas', bhlin((bhbd(31)).agendamento_id)));

-- ---------------------------------------------------------------- 3. já tem horário e ganha o brinde
insert into bhr values ('a32b', bhmarca('Saulo', '2026-12-22', bhlivre('Saulo', '2026-12-22'), 32));
insert into bhr values ('a32',  bhmarca('Saulo', '2026-12-17', bhlivre('Saulo', '2026-12-17'), 32));
create temp table bhq as select (select count(*) from ag_notificacoes) n, (select count(*) from ag_app_fila) a,
                                (select count(*) from ag_push_fila) p, (select count(*) from ag_wa_saida) w;
select bhganha(32);
select chk('o brinde entrar num horário já marcado não avisa ninguém (painel, app, celular da equipe, WhatsApp)',
  (select q.n = (select count(*) from ag_notificacoes) and q.a = (select count(*) from ag_app_fila)
          and q.p = (select count(*) from ag_push_fila) and q.w = (select count(*) from ag_wa_saida) from bhq q));
select chk('ganhou o brinde com dois horários marcados: entra no mais próximo',
  (bhbd(32)).status = 'reservado' and (bhbd(32)).agendamento_id = bhag('a32')
  and bhlin(bhag('a32')) like '%Sobrancelha (brinde do app)|0.00|0|adicional' and bhlin(bhag('a32b')) = 'Corte de cabelo|40.00|45|principal',
  to_jsonb(bhbd(32)));
insert into bhr values ('a33', bhmarca('Rangel', '2026-12-15', bhlivre('Rangel', '2026-12-15'), 33));
-- como o site recebe: a função que dá o brinde devolve a linha que acabou de criar (de antes de entrar no horário)
do $$ declare x ag_app_brindes; begin
  insert into ag_app_brindes(barbearia_id, chave, tipo, servico_id, nome, valor, texto, expira_em)
  values (bhb(), bhch(33), 'servico', bhserv('Sobrancelha'), 'Sobrancelha', 0, 'Sobrancelha grátis', ag_hoje() + 30) returning * into x;
  insert into bhr values ('j33', jsonb_build_object('antes', x.status, 'json', ag_app_brinde_json(x)));
end $$;
select chk('o site já recebe o brinde novo como "reservado", com o dia e a hora (mesmo vindo da linha de antes)',
  bhv('j33')->>'antes' = 'disponivel' and bhv('j33')#>>'{json,status}' = 'reservado' and bhv('j33')#>>'{json,horario,data}' = '2026-12-15', bhv('j33'));
select chk('cliente na barbearia hoje: o brinde entra na comanda de hoje',
  bhok('a33') and (bhbd(33)).status = 'reservado' and (bhbd(33)).agendamento_id = bhag('a33'), bhv('a33'));

-- ---------------------------------------------------------------- 4. o cliente já tinha marcado o mesmo serviço
insert into bhr values ('a34', bhmarca('Rangel', '2026-12-18', bhlivre('Rangel', '2026-12-18'), 34, array['Corte de cabelo', 'Sobrancelha']));
select chk('antes do brinde: corte e sobrancelha cobrados', bhlin(bhag('a34')) = 'Corte de cabelo|50.00|45|principal ; Sobrancelha|10.00|0|adicional',
  to_jsonb(bhlin(bhag('a34'))));
select bhganha(34);
select chk('a sobrancelha que o cliente marcou sai de graça; não entra outra linha',
  (bhbd(34)).status = 'reservado' and (bhbd(34)).item_da_comanda and (bhbd(34)).usado_valor = 10
  and bhlin(bhag('a34')) = 'Corte de cabelo|50.00|45|principal ; Sobrancelha (brinde do app)|0.00|0|adicional',
  jsonb_build_object('linhas', bhlin(bhag('a34')), 'brinde', to_jsonb(bhbd(34))));
insert into bhr values ('c34', tt('status', jsonb_build_object('id', bhag('a34'), 'status', 'cancelado')));
select chk('cancelou: a linha volta ao preço e ao nome de antes e o brinde volta a ficar guardado',
  bhok('c34') and (bhbd(34)).status = 'disponivel' and (bhbd(34)).agendamento_id is null and (bhbd(34)).usado_valor is null
  and bhlin(bhag('a34')) = 'Corte de cabelo|50.00|45|principal ; Sobrancelha|10.00|0|adicional',
  jsonb_build_object('linhas', bhlin(bhag('a34')), 'brinde', to_jsonb(bhbd(34))));
insert into bhr values ('d34', tt('status', jsonb_build_object('id', bhag('a34'), 'status', 'confirmado')));
select chk('desfez o cancelamento: o brinde entra de novo no horário',
  bhok('d34') and (bhbd(34)).status = 'reservado' and (bhbd(34)).agendamento_id = bhag('a34')
  and bhlin(bhag('a34')) = 'Corte de cabelo|50.00|45|principal ; Sobrancelha (brinde do app)|0.00|0|adicional',
  jsonb_build_object('r', bhv('d34'), 'linhas', bhlin(bhag('a34'))));

-- horário com pagamento online aberto: o preço da linha do cliente não muda; o brinde fica para o caixa
insert into bhr values ('a35', bhmarca('Rangel', '2026-12-21', bhlivre('Rangel', '2026-12-21'), 35, array['Corte de cabelo', 'Sobrancelha']));
insert into ag_checkouts(barbearia_id, tipo, handle, agendamento_id, cliente_chave, descricao, valor, status)
values (bhb(), 'agendamento', 'teste', bhag('a35'), bhch(35), 'Teste brinde no horario', 50, 'aberto');
select bhganha(35);
select chk('pagamento online aberto: não mexe no preço e o brinde continua guardado',
  (bhbd(35)).status = 'disponivel' and bhlin(bhag('a35')) = 'Corte de cabelo|50.00|45|principal ; Sobrancelha|10.00|0|adicional',
  jsonb_build_object('linhas', bhlin(bhag('a35')), 'brinde', to_jsonb(bhbd(35))));

-- ---------------------------------------------------------------- 5. cancelar, faltar, remarcar e apagar
insert into bhr values ('c30', tt('status', jsonb_build_object('id', bhag('a30'), 'status', 'cancelado')));
select chk('cancelou o horário do brinde: a linha sai e o brinde passa para o próximo horário do cliente',
  bhok('c30') and (bhbd(30)).status = 'reservado' and (bhbd(30)).agendamento_id = bhag('a30b')
  and bhlin(bhag('a30')) = 'Corte de cabelo|40.00|45|principal'
  and bhlin(bhag('a30b')) = 'Corte de cabelo|40.00|45|principal ; Sobrancelha (brinde do app)|0.00|0|adicional',
  jsonb_build_object('a30', bhlin(bhag('a30')), 'a30b', bhlin(bhag('a30b')), 'brinde', to_jsonb(bhbd(30))));
insert into bhr values ('f30', tt('status', jsonb_build_object('id', bhag('a30b'), 'status', 'nao_compareceu')));
select chk('faltou e não tem outro horário: o brinde volta a ficar guardado',
  bhok('f30') and (bhbd(30)).status = 'disponivel' and (bhbd(30)).agendamento_id is null
  and bhlin(bhag('a30b')) = 'Corte de cabelo|40.00|45|principal', jsonb_build_object('r', bhv('f30'), 'brinde', to_jsonb(bhbd(30))));
insert into bhr values ('r32', tt('remarcar', jsonb_build_object('id', bhag('a32'), 'data', '2026-12-19', 'inicio', bhlivre('Saulo', '2026-12-19'))));
select chk('remarcou: o brinde vai junto com o horário',
  bhok('r32') and (bhbd(32)).status = 'reservado' and (bhbd(32)).agendamento_id = bhag('a32')
  and ag_app_brinde_json(bhbd(32))#>>'{horario,data}' = '2026-12-19'
  and bhlin(bhag('a32')) like '%Sobrancelha (brinde do app)|0.00|0|adicional', jsonb_build_object('r', bhv('r32'), 'brinde', to_jsonb(bhbd(32))));
delete from ag_agendamentos where id = bhag('a32');
select chk('horário apagado: o brinde volta a ficar guardado (sem apontar para nada)',
  (bhbd(32)).status = 'disponivel' and (bhbd(32)).agendamento_id is null and (bhbd(32)).item_id is null, to_jsonb(bhbd(32)));

-- ---------------------------------------------------------------- 6. finalizar
-- a) o painel manda as linhas da comanda (a do brinde junto, a R$ 0): conta como usado
insert into bhr values ('g31', tt('finalizar', jsonb_build_object('id', (bhbd(31)).agendamento_id, 'servicos', jsonb_build_array(
    jsonb_build_object('servico_id', bhserv('Corte de cabelo'), 'nome', 'Corte de cabelo', 'preco', 40),
    jsonb_build_object('servico_id', bhserv('Sobrancelha'), 'nome', 'Sobrancelha (brinde do app)', 'preco', 0))) || bhdin(40)));
select chk('finalizou com a linha do brinde: usado, vale R$ 10, a comanda fecha em R$ 40 e a linha fica com o nome do brinde',
  bhok('g31') and (bhbd(31)).status = 'usado' and (bhbd(31)).usado_valor = 10 and (bhbd(31)).usado_em is not null
  and (select a.status = 'concluido' and a.total = 40 from ag_agendamentos a where a.id = (bhbd(31)).agendamento_id)
  and (select i.nome = 'Sobrancelha (brinde do app)' and i.preco = 0 from ag_agendamento_servicos i where i.id = (bhbd(31)).item_id),
  jsonb_build_object('r', bhv('g31'), 'brinde', to_jsonb(bhbd(31)), 'linhas', bhlin((bhbd(31)).agendamento_id)));
insert into bhr values ('m31', tt('app_marcas', '{"data":"2026-12-17"}'));
select chk('painel: a comanda finalizada mostra o brinde usado',
  bhv('m31')->'usados'->((bhbd(31)).agendamento_id::text)->>'texto' = 'Sobrancelha grátis', bhv('m31')->'usados');
create temp table bh31 as select (bhbd(31)).agendamento_id id;
insert into bhr values ('u31', tt('desfazer', jsonb_build_object('id', (select id from bh31))));
select chk('reabriu a comanda: o brinde volta e entra de novo no mesmo horário, uma linha só',
  bhok('u31') and (bhbd(31)).status = 'reservado' and (bhbd(31)).agendamento_id = (select id from bh31)
  and bhlin((select id from bh31)) = 'Corte de cabelo|40.00|45|principal ; Sobrancelha (brinde do app)|0.00|0|adicional',
  jsonb_build_object('r', bhv('u31'), 'brinde', to_jsonb(bhbd(31)), 'linhas', bhlin((select id from bh31))));
-- b) finalizar sem mandar as linhas: a comanda fica como está
insert into bhr values ('g31b', tt('finalizar', jsonb_build_object('id', (select id from bh31)) || bhdin(40)));
select chk('finalizou sem mexer nas linhas: usado do mesmo jeito',
  bhok('g31b') and (bhbd(31)).status = 'usado' and (bhbd(31)).usado_valor = 10
  and (select a.total = 40 from ag_agendamentos a where a.id = (select id from bh31)), jsonb_build_object('r', bhv('g31b'), 'brinde', to_jsonb(bhbd(31))));
-- c) a equipe tirou a linha do brinde da comanda: o brinde volta a ficar guardado
insert into bhr values ('g33', tt('finalizar', jsonb_build_object('id', bhag('a33'), 'servicos', jsonb_build_array(
    jsonb_build_object('servico_id', bhserv('Corte de cabelo'), 'nome', 'Corte de cabelo', 'preco', 40))) || bhdin(40)));
select chk('finalizou sem a linha do brinde: o brinde volta a ficar guardado para outro dia',
  bhok('g33') and (bhbd(33)).status = 'disponivel' and (bhbd(33)).agendamento_id is null and (bhbd(33)).usado_em is null,
  jsonb_build_object('r', bhv('g33'), 'brinde', to_jsonb(bhbd(33))));
-- d) a linha do cliente que saiu de graça: usado vale o preço dela; reabrir e cancelar devolve o preço
insert into bhr values ('g34', tt('finalizar', jsonb_build_object('id', bhag('a34')) || bhdin(50)));
select chk('finalizou a comanda em que a linha do cliente saiu de graça: usado, R$ 10',
  bhok('g34') and (bhbd(34)).status = 'usado' and (bhbd(34)).usado_valor = 10 and (bhbd(34)).item_da_comanda
  and (select a.total = 50 from ag_agendamentos a where a.id = bhag('a34')), jsonb_build_object('r', bhv('g34'), 'brinde', to_jsonb(bhbd(34))));
-- e) com o brinde em outro horário, "usar o brinde" num horário diferente é recusado
insert into bhr values ('a36', bhmarca('Saulo', '2026-12-16', bhlivre('Saulo', '2026-12-16'), 36));
select bhganha(36);
insert into bhr values ('a36b', bhmarca('Rangel', '2026-12-16', bhlivre('Rangel', '2026-12-16', 3), 36));
insert into bhr values ('x36', tt('finalizar_brinde', jsonb_build_object('id', bhag('a36b')) || bhdin(40)));
select chk('brinde já está em outro horário: "usar o brinde" aqui é recusado e nada muda',
  (bhbd(36)).agendamento_id = bhag('a36') and bhv('x36')->>'motivo' = 'brinde_indisponivel'
  and (select status = 'confirmado' from ag_agendamentos where id = bhag('a36b')), bhv('x36'));

-- ---------------------------------------------------------------- 7. validade
select bhganha(37, 3);
insert into bhr values ('a37', bhmarca('Saulo', '2026-12-22', bhlivre('Saulo', '2026-12-22', 2), 37));
select chk('horário depois do "vale até": o brinde não entra', bhok('a37') and (bhbd(37)).status = 'disponivel'
  and bhlin(bhag('a37')) = 'Corte de cabelo|40.00|45|principal', to_jsonb(bhbd(37)));
insert into bhr values ('a37b', bhmarca('Saulo', '2026-12-18', bhlivre('Saulo', '2026-12-18', 2), 37));
select chk('horário dentro da validade: entra', bhok('a37b') and (bhbd(37)).status = 'reservado' and (bhbd(37)).agendamento_id = bhag('a37b'),
  to_jsonb(bhbd(37)));

-- ---------------------------------------------------------------- 8. a chave do dono e o brinde em dinheiro
insert into bhr values ('k1', tt('app_brinde_salvar', '{"brinde_no_agendamento":false}'));
select bhganha(38);
insert into bhr values ('a38', bhmarca('Rangel', '2026-12-19', bhlivre('Rangel', '2026-12-19'), 38));
select chk('chave desligada: tudo como antes (o brinde fica guardado e entra ao finalizar)',
  bhok('k1') and not (bhv('k1')#>>'{config,brinde_no_agendamento}')::boolean and bhok('a38')
  and (bhbd(38)).status = 'disponivel' and bhlin(bhag('a38')) = 'Corte de cabelo|50.00|45|principal'
  and not (ag_app_brinde_json(bhbd(38))->>'no_horario')::boolean
  and (bhbd(37)).status = 'reservado', jsonb_build_object('brinde', to_jsonb(bhbd(38)), 'json', ag_app_brinde_json(bhbd(38))));
insert into bhr values ('m38', tt('app_marcas', '{"data":"2026-12-19"}'));
select chk('chave desligada: o painel mostra o brinde para usar ao finalizar, como antes',
  bhv('m38')->'chaves'->bhch(38)->'brinde'->>'texto' = 'Sobrancelha grátis', bhv('m38')->'chaves'->bhch(38));
insert into bhr values ('k2', tt('app_brinde_salvar', '{"brinde_no_agendamento":true}'));
select chk('ligou a chave: os brindes guardados entram nos horários que já estavam marcados',
  bhok('k2') and (bhv('k2')#>>'{config,brinde_no_agendamento}')::boolean
  and (bhbd(38)).status = 'reservado' and (bhbd(38)).agendamento_id = bhag('a38')
  and (bhbd(33)).status = 'disponivel' and (bhbd(35)).status = 'disponivel'
  and (bhv('k2')#>>'{brindes,reservados}')::int = (select count(*) from ag_app_brindes where barbearia_id = bhb() and status = 'reservado'),
  jsonb_build_object('brindes', bhv('k2')->'brindes', 'b38', to_jsonb(bhbd(38))));
select chk('painel: a lista dos últimos brindes mostra "reservado" com o dia do horário',
  exists(select 1 from jsonb_array_elements(bhv('k2')->'ultimos') u where u->>'status' = 'reservado' and u->>'horario' = '2026-12-19'),
  bhv('k2')->'ultimos'->0);
select bhganha(39, 30, 'valor');
insert into bhr values ('a39', bhmarca('Rangel', '2026-12-22', bhlivre('Rangel', '2026-12-22'), 39));
select chk('brinde em dinheiro: não entra no horário; continua para usar ao finalizar',
  bhok('a39') and (bhbd(39)).status = 'disponivel' and bhlin(bhag('a39')) = 'Corte de cabelo|50.00|45|principal'
  and not (ag_app_brinde_json(bhbd(39))->>'no_horario')::boolean, to_jsonb(bhbd(39)));

-- ---------------------------------------------------------------- limpeza
create temp table bh_ch as select bhch(n) ch from generate_series(30, 49) n;
delete from ag_checkouts where barbearia_id = bhb() and cliente_chave in (select ch from bh_ch);
delete from ag_app_brindes where barbearia_id = bhb() and chave in (select ch from bh_ch);
delete from ag_wa_saida where barbearia_id = bhb() and ref_id in
  (select id from ag_agendamentos where barbearia_id = bhb() and cliente_chave in (select ch from bh_ch));
delete from ag_app_fila where barbearia_id = bhb() and ref_id in
  (select id from ag_agendamentos where barbearia_id = bhb() and cliente_chave in (select ch from bh_ch));
delete from ag_notificacoes where barbearia_id = bhb() and ref_id in
  (select id from ag_agendamentos where barbearia_id = bhb() and cliente_chave in (select ch from bh_ch));
delete from ag_pagamentos where agendamento_id in
  (select id from ag_agendamentos where barbearia_id = bhb() and cliente_chave in (select ch from bh_ch));
delete from ag_agendamentos where barbearia_id = bhb() and cliente_chave in (select ch from bh_ch);
delete from ag_clientes where barbearia_id = bhb() and chave in (select ch from bh_ch);
delete from ag_app_config;
insert into ag_app_config select * from bhcfg0;
select chk('limpeza: nada dos clientes de mentira ficou e os ajustes voltaram como estavam',
  not exists(select 1 from ag_app_brindes where barbearia_id = bhb() and chave in (select ch from bh_ch))
  and not exists(select 1 from ag_agendamentos where barbearia_id = bhb() and cliente_chave in (select ch from bh_ch))
  and not exists(select 1 from ag_checkouts where barbearia_id = bhb() and cliente_chave in (select ch from bh_ch))
  and (select brinde_no_agendamento from ag_app_config where barbearia_id = bhb()));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
