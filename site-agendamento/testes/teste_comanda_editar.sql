\set QUIET on
-- ===== Comanda em aberto editável (016): nome, WhatsApp, serviços e observação =====
-- Roda depois de teste_whatsapp_lembretes.sql (o WhatsApp fica ligado, em modo de teste, com confirmação
-- e lembrete 2 horas antes). Hoje = terça 15/12/2026, perto das 10h (relógio fixo).
-- Telefones: 1190000033x e 1190000034x (nenhum outro teste usa). Quarta-feira daqui a 6 semanas,
-- longe das datas dos outros testes. Saulo, Gustavo e Ryan trabalham 08:30-12:00 e 13:30-19:00.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create or replace function tc_dia(k int default 0) returns date language sql as
$$ select ag_hoje() + 42 + ((3 - extract(dow from ag_hoje() + 42)::int + 7) % 7) + k $$;
create temp table tc_v(k text primary key, id uuid);
create temp table tc_r(k text primary key, v jsonb);
create or replace function tc(p text) returns uuid language sql as $$ select id from tc_v where k = p $$;
create or replace function tcr(p text) returns jsonb language sql as $$ select v from tc_r where k = p $$;
-- marca um horário pelo painel e devolve o id
create or replace function tc_ag(p_nome text, p_tel text, p_barb text, p_data date, p_ini text, p_serv text[],
                                 p_extra jsonb default '{}') returns uuid language sql as
$$ select (tt('agendar', jsonb_build_object('barbeiro_id', bid(p_barb), 'data', p_data, 'inicio', p_ini,
     'servicos', (select jsonb_agg(sid(x)) from unnest(p_serv) x), 'cliente_nome', p_nome, 'cliente_telefone', p_tel,
     'atraso_ok', true) || p_extra)->'criados'->0->>'id')::uuid $$;
-- salva a comanda (o id e o que mudar)
create or replace function tc_s(p_id uuid, d jsonb) returns jsonb language sql as
$$ select tt('comanda_salvar', jsonb_build_object('id', p_id) || d) $$;
-- lista de serviços pelo nome, como o painel manda (ids)
create or replace function tc_ids(p text[]) returns jsonb language sql as $$ select jsonb_agg(sid(x)) from unnest(p) x $$;
create or replace function tc_sv(p_id uuid) returns text language sql as
$$ select string_agg(nome, ' + ' order by nome) from ag_agendamento_servicos where agendamento_id = p_id $$;
create or replace function tc_a(p_id uuid) returns ag_agendamentos language sql as $$ select * from ag_agendamentos where id = p_id $$;
create or replace function tc_ok(k text) returns boolean language sql as $$ select coalesce((tcr(k)->>'ok')::boolean, false) $$;
create or replace function tc_mot(k text) returns text language sql as $$ select tcr(k)->>'motivo' $$;

-- ---------------------------------------------------------------- 0) preparação
insert into tc_v values ('a1', tc_ag('Cliente Comanda', '11900000331', 'Saulo', tc_dia(), '09:00', array['Corte de cabelo']));
insert into tc_v values ('a2', tc_ag('Vizinho Comanda', '11900000332', 'Saulo', tc_dia(), '09:45', array['Corte de cabelo']));
insert into tc_v values ('a3', tc_ag('Antes do Almoço', '11900000333', 'Saulo', tc_dia(), '11:15', array['Corte de cabelo']));
insert into tc_v values ('a4', tc_ag('Último do Dia', '11900000334', 'Saulo', tc_dia(), '18:15', array['Corte de cabelo']));
insert into tc_v values ('a5', tc_ag('Antes do Bloqueio', '11900000340', 'Saulo', tc_dia(), '15:15', array['Corte de cabelo']));
insert into tc_v values ('a6', tc_ag('Com Adicional', '11900000341', 'Saulo', tc_dia(), '13:30', array['Corte de cabelo', 'Sobrancelha']));
insert into tc_v values ('a7', tc_ag('Encaixado', '11900000342', 'Saulo', tc_dia(), '14:00', array['Barba'], '{"encaixe":true}'));
insert into tc_r values ('bloq', tt('bloquear', jsonb_build_object('barbeiro_id', bid('Saulo'), 'data', tc_dia(), 'inicio', '16:00',
  'fim', '17:00', 'motivo', 'Reunião')));
select chk('cmd: preparação (horários e bloqueio)', not exists(select 1 from tc_v where id is null) and tc_ok('bloq')
  and (tc_a(tc('a7'))).encaixe and not (tc_a(tc('a6'))).encaixe
  and (tc_a(tc('a6'))).fim = '14:25' and (tc_a(tc('a1'))).fim = '09:45',
  (select jsonb_object_agg(k, id) from tc_v));
select chk('cmd: a confirmação e o lembrete do horário estão esperando para sair',
  (select count(*) from ag_wa_saida where ref_id = tc('a1') and status = 'pendente' and tipo in ('confirmacao','lembrete_dia')) = 2);

-- ---------------------------------------------------------------- 1) observação
insert into tc_r values ('o1', tc_s(tc('a1'), '{"obs":"  Prefere máquina 2 na lateral  "}'));
select chk('cmd: observação salva (sem espaços nas pontas)', tc_ok('o1') and (tc_a(tc('a1'))).obs = 'Prefere máquina 2 na lateral', tcr('o1'));
select chk('cmd: a agenda do painel recebe a observação',
  (select e->>'obs' from jsonb_array_elements(tt('dia', jsonb_build_object('data', tc_dia()))->'agendamentos') e
    where (e->>'id')::uuid = tc('a1')) = 'Prefere máquina 2 na lateral');
insert into tc_r values ('o2', tc_s(tc('a1'), '{"obs":"Prefere máquina 2 na lateral"}'));
select chk('cmd: salvar igual não muda nada', tc_ok('o2') and tcr('o2')->>'mudou' = 'false', tcr('o2'));
insert into tc_r values ('o3', tc_s(tc('a2'), jsonb_build_object('obs', repeat('x', 600))));
select chk('cmd: observação fica com até 500 letras', tc_ok('o3') and length((tc_a(tc('a2'))).obs) = 500);
insert into tc_r values ('o4', tc_s(tc('a2'), '{"obs":"   "}'));
select chk('cmd: observação em branco apaga', tc_ok('o4') and (tc_a(tc('a2'))).obs is null);

-- ---------------------------------------------------------------- 2) nome
insert into tc_r values ('n1', tc_s(tc('a1'), '{"cliente_nome":"  Cliente    Comanda   Silva "}'));
select chk('cmd: nome novo (espaços arrumados)', tc_ok('n1') and (tc_a(tc('a1'))).cliente_nome = 'Cliente Comanda Silva', tcr('n1'));
select chk('cmd: ... as mensagens que vão sair ficam com o nome novo',
  not exists(select 1 from ag_wa_saida where ref_id = tc('a1') and status = 'pendente' and nome is distinct from 'Cliente Comanda Silva')
  and tcr('n1')->>'mensagens' = '2', tcr('n1'));
insert into tc_r values ('n2', tc_s(tc('a1'), '{"cliente_nome":" A "}'));
select chk('cmd: nome com menos de 2 letras não salva', tc_mot('n2') = 'nome' and (tc_a(tc('a1'))).cliente_nome = 'Cliente Comanda Silva', tcr('n2'));

-- ---------------------------------------------------------------- 3) WhatsApp
insert into tc_r values ('t1', tc_s(tc('a1'), '{"cliente_telefone":"(11) 9000"}'));
select chk('cmd: telefone inválido não salva', tc_mot('t1') = 'telefone_invalido' and (tc_a(tc('a1'))).cliente_telefone = '11900000331', tcr('t1'));
insert into tc_r values ('t2', tc_s(tc('a1'), '{"cliente_telefone":"(11) 90000-0339","cliente_nome":"Cliente Novo"}'));
select chk('cmd: telefone e nome novos', tc_ok('t2') and (tc_a(tc('a1'))).cliente_telefone = '(11) 90000-0339'
  and (tc_a(tc('a1'))).cliente_chave = ag_chave('11900000339') and (tc_a(tc('a1'))).cliente_nome = 'Cliente Novo', tcr('t2'));
select chk('cmd: ... a confirmação e o lembrete que vão sair passam para o número novo',
  (select count(*) from ag_wa_saida where ref_id = tc('a1') and status = 'pendente'
      and telefone = '5511900000339' and chave = ag_chave('11900000339') and nome = 'Cliente Novo') = 2
  and not exists(select 1 from ag_wa_saida where ref_id = tc('a1') and status = 'pendente' and telefone <> '5511900000339'));
select chk('cmd: ... a confirmação não tinha saído: continua uma só',
  (select count(*) from ag_wa_saida where ref_id = tc('a1') and tipo = 'confirmacao') = 1 and tcr('t2')->>'confirmacao' = 'false');
select chk('cmd: ... o número novo entra nos clientes', exists(select 1 from ag_clientes
  where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7' and chave = ag_chave('11900000339')));
-- a confirmação do a2 já saiu para o número antigo
update ag_wa_saida set status = 'enviado', enviado_em = now() where ref_id = tc('a2') and tipo = 'confirmacao' and status = 'pendente';
insert into tc_r values ('t3', tc_s(tc('a2'), '{"cliente_telefone":"11900000343"}'));
select chk('cmd: a confirmação já tinha saído: o número novo recebe uma confirmação nova', tc_ok('t3') and tcr('t3')->>'confirmacao' = 'true'
  and (tw_u('conf:' || tc('a2') || ':5511900000343')).status = 'pendente'
  and (tw_u('conf:' || tc('a2') || ':5511900000343')).telefone = '5511900000343'
  and (select count(*) from ag_wa_saida where ref_id = tc('a2') and tipo = 'confirmacao' and status = 'enviado' and telefone = '5511900000332') = 1,
  tcr('t3'));
insert into tc_r values ('t4', tc_s(tc('a2'), '{"cliente_telefone":"(11) 90000-0343"}'));
select chk('cmd: só arrumar o jeito de escrever o mesmo número não manda outra confirmação', tc_ok('t4')
  and tcr('t4')->>'confirmacao' = 'false' and (tc_a(tc('a2'))).cliente_telefone = '(11) 90000-0343'
  and (select count(*) from ag_wa_saida where ref_id = tc('a2') and tipo = 'confirmacao') = 2, tcr('t4'));
insert into tc_r values ('t5', tc_s(tc('a3'), '{"cliente_telefone":"44 11 90000-0344"}'));
select chk('cmd: número que o WhatsApp não aceita: as mensagens que iam sair são canceladas', tc_ok('t5')
  and not exists(select 1 from ag_wa_saida where ref_id = tc('a3') and status = 'pendente')
  and exists(select 1 from ag_wa_saida where ref_id = tc('a3') and status = 'cancelado' and motivo = 'telefone alterado'), tcr('t5'));
-- recorrente: toda quinta, 3 vezes
insert into tc_r values ('rec', tt('agendar', jsonb_build_object('barbeiro_id', bid('Gustavo'), 'data', tc_dia(1), 'inicio', '15:00',
  'servicos', tc_ids(array['Corte de cabelo']), 'cliente_nome', 'Série Antiga', 'cliente_telefone', '11900000345',
  'repetir_semanas', 1, 'repetir_vezes', 3)));
insert into tc_v select 'r' || o, (e->>'id')::uuid from jsonb_array_elements(tcr('rec')->'criados') with ordinality x(e, o);
insert into tc_r values ('rs', tc_s(tc('r2'), '{"cliente_nome":"Série Nova","cliente_telefone":"11900000346","serie":true}'));
select chk('cmd: recorrente: "este e os próximos" muda o 2º e o 3º, o 1º fica', tc_ok('rs') and tcr('rs')->>'alterados' = '2'
  and (tc_a(tc('r1'))).cliente_nome = 'Série Antiga' and (tc_a(tc('r1'))).cliente_chave = ag_chave('11900000345')
  and (tc_a(tc('r2'))).cliente_nome = 'Série Nova' and (tc_a(tc('r3'))).cliente_nome = 'Série Nova'
  and (tc_a(tc('r3'))).cliente_chave = ag_chave('11900000346'), tcr('rs'));
select chk('cmd: ... os lembretes da série que vão sair passam para o número novo',
  not exists(select 1 from ag_wa_saida where ref_id in (tc('r2'), tc('r3')) and status = 'pendente' and telefone <> '5511900000346')
  and exists(select 1 from ag_wa_saida where ref_id = tc('r3') and status = 'pendente' and telefone = '5511900000346'));
insert into tc_r values ('rs1', tc_s(tc('r1'), '{"cliente_nome":"Só o Primeiro"}'));
select chk('cmd: recorrente: sem "série", muda só aquele', tc_ok('rs1') and tcr('rs1')->>'alterados' = '1'
  and (tc_a(tc('r1'))).cliente_nome = 'Só o Primeiro' and (tc_a(tc('r2'))).cliente_nome = 'Série Nova');

-- ---------------------------------------------------------------- 4) serviços
insert into tc_r values ('s1', tc_s(tc('a6'), jsonb_build_object('servicos', tc_ids(array['Corte de cabelo']))));
select chk('cmd: tirar o adicional encurta o horário', tc_ok('s1') and tc_sv(tc('a6')) = 'Corte de cabelo'
  and (tc_a(tc('a6'))).fim = '14:15' and (tc_a(tc('a6'))).duracao_min = 45 and tcr('s1')->>'fim' = '14:15', tcr('s1'));
select chk('cmd: ... encurtar não confere o horário que já estava marcado (o encaixe das 14:00 continua lá)',
  not (tc_a(tc('a6'))).encaixe and (tc_a(tc('a7'))).encaixe);
insert into tc_r values ('s2', tc_s(tc('a6'), jsonb_build_object('servicos', tc_ids(array['Corte de cabelo', 'Sobrancelha']))));
select chk('cmd: aumentar e chocar com outro horário não salva', tc_mot('s2') = 'ocupado' and tc_sv(tc('a6')) = 'Corte de cabelo'
  and (tc_a(tc('a6'))).fim = '14:15', tcr('s2'));
insert into tc_r values ('s3', tc_s(tc('a6'), jsonb_build_object('servicos', tc_ids(array['Corte de cabelo', 'Sobrancelha']), 'encaixe', true)));
select chk('cmd: ... com "Encaixe" salva e fica marcado como encaixe', tc_ok('s3') and tc_sv(tc('a6')) = 'Corte de cabelo + Sobrancelha'
  and (tc_a(tc('a6'))).fim = '14:25' and (tc_a(tc('a6'))).encaixe and tcr('s3')->>'encaixe' = 'true', tcr('s3'));
insert into tc_r values ('s4', tc_s(tc('a1'), jsonb_build_object('servicos', tc_ids(array['Corte de cabelo', 'Pezinho / acabamento']))));
select chk('cmd: aumentar até o horário seguinte já marcado choca (encosta no das 09:45)', tc_mot('s4') = 'ocupado', tcr('s4'));
insert into tc_r values ('s5', tc_s(tc('a3'), jsonb_build_object('servicos', tc_ids(array['Corte de cabelo', 'Pezinho / acabamento']))));
select chk('cmd: passar do horário de trabalho (almoço) não salva', tc_mot('s5') = 'fora_horario' and (tc_a(tc('a3'))).fim = '12:00', tcr('s5'));
insert into tc_r values ('s6', tc_s(tc('a4'), jsonb_build_object('servicos', tc_ids(array['Corte de cabelo', 'Sobrancelha']))));
select chk('cmd: passar do fechamento não salva', tc_mot('s6') = 'fora_expediente' and (tc_a(tc('a4'))).fim = '19:00', tcr('s6'));
insert into tc_r values ('s7', tc_s(tc('a5'), jsonb_build_object('servicos', tc_ids(array['Corte de cabelo', 'Sobrancelha']))));
select chk('cmd: entrar no bloqueio não salva', tc_mot('s7') = 'bloqueado' and (tc_a(tc('a5'))).fim = '16:00', tcr('s7'));
insert into tc_r values ('s8', tc_s(tc('a5'), jsonb_build_object('servicos', tc_ids(array['Cabelo + Barba']))));
select chk('cmd: trocar por um serviço mais longo que entra no bloqueio não salva', tc_mot('s8') = 'bloqueado'
  and tc_sv(tc('a5')) = 'Corte de cabelo', tcr('s8'));
insert into tc_r values ('s9', tc_s(tc('a5'), jsonb_build_object('servicos', tc_ids(array['Barba']))));
select chk('cmd: trocar o serviço por outro de mesmo tempo', tc_ok('s9') and tc_sv(tc('a5')) = 'Barba'
  and (select preco from ag_agendamento_servicos where agendamento_id = tc('a5')) = 38 and (tc_a(tc('a5'))).fim = '16:00', tcr('s9'));
select chk('cmd: ... o {valor} das mensagens acompanha', ag_wa_valor(tc('a5')) = 38);
insert into tc_r values ('s10', tc_s(tc('a5'), jsonb_build_object('servicos', tc_ids(array['Barba']))));
select chk('cmd: mesma lista não muda nada', tc_ok('s10') and tcr('s10')->>'mudou' = 'false', tcr('s10'));
insert into tc_r values ('s11', tc_s(tc('a5'), '{"servicos":[]}'));
insert into tc_r values ('s12', tc_s(tc('a5'), '{"servicos":["nao-e-um-id"]}'));
insert into tc_r values ('s13', tc_s(tc('a5'), jsonb_build_object('servicos', jsonb_build_array(
  (select id from ag_servicos where barbearia_id = 'c1abe000-0000-4000-8000-000000000010' limit 1)))));
insert into tc_r values ('s14', tc_s(tc('a5'), '{"servicos":"Barba"}'));
select chk('cmd: lista vazia, id inválido, serviço de outra barbearia ou formato errado não salvam',
  tc_mot('s11') = 'servico' and tc_mot('s12') = 'servico' and tc_mot('s13') = 'servico' and tc_mot('s14') = 'servico'
  and tc_sv(tc('a5')) = 'Barba', (select jsonb_agg(tcr(k)) from unnest(array['s11','s12','s13','s14']) k));
-- tempo e preço do profissional; serviço que ele não faz
insert into ag_barbeiro_servico(barbeiro_id, servico_id, duracao_min, preco) values (bid('Ryan'), sid('Sobrancelha'), 20, 12)
  on conflict (barbeiro_id, servico_id) do update set duracao_min = 20, preco = 12, faz = true;
insert into ag_barbeiro_servico(barbeiro_id, servico_id, faz) values (bid('Ryan'), sid('Depilação nasal'), false)
  on conflict (barbeiro_id, servico_id) do update set faz = false;
insert into tc_v values ('e1', tc_ag('Cliente Ryan', '11900000347', 'Ryan', tc_dia(), '09:00', array['Corte de cabelo']));
insert into tc_r values ('p1', tc_s(tc('e1'), jsonb_build_object('servicos', tc_ids(array['Corte de cabelo', 'Sobrancelha']))));
select chk('cmd: serviço acrescentado usa o tempo e o preço desse profissional', tc_ok('p1') and (tc_a(tc('e1'))).fim = '10:05'
  and exists(select 1 from ag_agendamento_servicos where agendamento_id = tc('e1') and nome = 'Sobrancelha'
               and duracao_min = 20 and preco = 12 and tipo = 'adicional'), tcr('p1'));
insert into tc_r values ('p2', tc_s(tc('e1'), jsonb_build_object('servicos', tc_ids(array['Corte de cabelo', 'Sobrancelha', 'Depilação nasal']))));
select chk('cmd: serviço que o profissional não faz não entra', tc_mot('p2') = 'nao_faz' and tc_sv(tc('e1')) = 'Corte de cabelo + Sobrancelha', tcr('p2'));
insert into tc_r values ('p3', tc_s(tc('e1'), jsonb_build_object('servicos', tc_ids(array['Corte de cabelo', 'Sobrancelha', 'Depilação nasal']), 'encaixe', true)));
select chk('cmd: ... com "Encaixe" entra', tc_ok('p3') and tc_sv(tc('e1')) = 'Corte de cabelo + Depilação nasal + Sobrancelha', tcr('p3'));
insert into tc_r values ('p4', tc_s(tc('e1'), jsonb_build_object('servicos', tc_ids(array['Corte de cabelo', 'Depilação nasal']))));
select chk('cmd: ... e depois sai sem precisar de "Encaixe" (só confere o que foi acrescentado)', tc_ok('p4')
  and tc_sv(tc('e1')) = 'Corte de cabelo + Depilação nasal', tcr('p4'));

-- ---------------------------------------------------------------- 5) clube
-- planos próprios do teste (outros testes renomeiam os planos da instalação)
insert into tc_r values ('pC', tt('plano_salvar', jsonb_build_object('nome', 'Plano Comanda Cabelo', 'preco', 50,
  'servicos', tc_ids(array['Cabelo Clube']))));
insert into tc_r values ('pB', tt('plano_salvar', jsonb_build_object('nome', 'Plano Comanda Barba', 'preco', 50,
  'servicos', tc_ids(array['Barba Clube']))));
-- S: plano de cabelo; T: plano de barba; U: plano de cabelo, já com 2 horários do clube nesta semana
insert into tc_r values ('aS', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Assinante S', 'telefone', '11900000335',
  'plano_id', tcr('pC')->>'id')));
insert into tc_r values ('aT', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Assinante T', 'telefone', '11900000336',
  'plano_id', tcr('pB')->>'id')));
insert into tc_r values ('aU', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Assinante U', 'telefone', '11900000337',
  'plano_id', tcr('pC')->>'id')));
insert into tc_v values ('u1', tc_ag('Assinante U', '11900000337', 'Zé Lucas', ag_hoje() + 1, '09:00', array['Cabelo Clube'], '{"encaixe":true}'));
insert into tc_v values ('u2', tc_ag('Assinante U', '11900000337', 'Zé Lucas', ag_hoje() + 2, '09:00', array['Cabelo Clube'], '{"encaixe":true}'));
insert into tc_v values ('c1', tc_ag('Assinante S', '11900000335', 'Saulo', tc_dia(), '10:30', array['Cabelo Clube']));
insert into tc_v values ('d1', tc_ag('Assinante S', '11900000335', 'Gustavo', tc_dia(), '09:00', array['Corte de cabelo']));
select chk('cmd: clube: preparação', tc_ok('pC') and tc_ok('pB') and tc_ok('aS') and tc_ok('aT') and tc_ok('aU')
  and tc('u1') is not null and tc('u2') is not null and tc('c1') is not null and tc('d1') is not null
  and (tc_a(tc('c1'))).is_clube and not (tc_a(tc('d1'))).is_clube,
  jsonb_build_object('aS', tcr('aS'), 'aT', tcr('aT'), 'aU', tcr('aU')));
insert into tc_r values ('k1', tc_s(tc('c1'), '{"cliente_telefone":"11900000338","cliente_nome":"Sem Plano"}'));
select chk('cmd: clube: telefone novo sem plano não salva, e nada muda', tc_mot('k1') = 'sem_plano'
  and (tc_a(tc('c1'))).cliente_chave = ag_chave('11900000335') and (tc_a(tc('c1'))).cliente_nome = 'Assinante S', tcr('k1'));
insert into tc_r values ('k2', tc_s(tc('c1'), '{"cliente_telefone":"11900000336"}'));
select chk('cmd: clube: telefone de um plano que não cobre o serviço não salva', tc_mot('k2') = 'plano', tcr('k2'));
insert into tc_r values ('k3', tc_s(tc('c1'), '{"cliente_telefone":"11900000337"}'));
select chk('cmd: clube: telefone de quem já está no limite do clube não salva', tc_mot('k3') = 'limite_clube', tcr('k3'));
insert into tc_r values ('k4', tc_s(tc('c1'), '{"cliente_telefone":"11900000337","forcar":true}'));
select chk('cmd: clube: ... com "Liberar mesmo assim" salva', tc_ok('k4') and (tc_a(tc('c1'))).cliente_chave = ag_chave('11900000337'), tcr('k4'));
insert into tc_r values ('aV', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Assinante V', 'telefone', '11900000348',
  'plano_id', tcr('pC')->>'id')));
insert into tc_r values ('k4b', tc_s(tc('c1'), '{"cliente_telefone":"(11) 90000-0348","cliente_nome":"Assinante V"}'));
select chk('cmd: clube: telefone de outro assinante com o plano certo e sem horários salva direto', tc_ok('aV') and tc_ok('k4b')
  and (tc_a(tc('c1'))).cliente_chave = ag_chave('11900000348') and (tc_a(tc('c1'))).is_clube, tcr('k4b'));
insert into tc_r values ('k5', tc_s(tc('a5'), jsonb_build_object('servicos', tc_ids(array['Barba', 'Cabelo Clube']))));
select chk('cmd: clube: acrescentar serviço do clube para quem não tem plano não salva', tc_mot('k5') = 'sem_plano'
  and tc_sv(tc('a5')) = 'Barba' and not (tc_a(tc('a5'))).is_clube, tcr('k5'));
insert into tc_r values ('k6', tc_s(tc('d1'), jsonb_build_object('servicos', tc_ids(array['Corte de cabelo', 'Cabelo Clube']))));
select chk('cmd: clube: acrescentar o serviço do plano para o assinante', tc_ok('k6') and (tc_a(tc('d1'))).is_clube
  and exists(select 1 from ag_agendamento_servicos where agendamento_id = tc('d1') and nome = 'Cabelo Clube' and preco = 0 and is_clube)
  and (tc_a(tc('d1'))).fim = '10:30', tcr('k6'));
insert into tc_r values ('k7', tc_s(tc('d1'), jsonb_build_object('servicos', tc_ids(array['Corte de cabelo', 'Cabelo Clube', 'Barba Clube']))));
select chk('cmd: clube: serviço fora do plano não entra', tc_mot('k7') = 'plano' and tc_sv(tc('d1')) = 'Cabelo Clube + Corte de cabelo', tcr('k7'));
insert into tc_r values ('k8', tc_s(tc('d1'), jsonb_build_object('servicos', tc_ids(array['Corte de cabelo', 'Cabelo Clube', 'Barba Clube']), 'forcar', true)));
select chk('cmd: clube: ... com "Liberar mesmo assim" entra', tc_ok('k8') and tc_sv(tc('d1')) = 'Barba Clube + Cabelo Clube + Corte de cabelo', tcr('k8'));
insert into tc_r values ('k9', tc_s(tc('d1'), jsonb_build_object('servicos', tc_ids(array['Corte de cabelo']))));
select chk('cmd: clube: tirar os serviços do clube volta a ser avulso', tc_ok('k9') and not (tc_a(tc('d1'))).is_clube
  and (tc_a(tc('d1'))).fim = '09:45', tcr('k9'));

-- ---------------------------------------------------------------- 6) comanda que não está em aberto
insert into tc_r values ('f0', tt('status', jsonb_build_object('id', tc('a7'), 'status', 'nao_compareceu')));
insert into tc_r values ('f1', tc_s(tc('a7'), '{"cliente_nome":"Outro Nome"}'));
insert into tc_r values ('f2', tc_s(tc('a7'), jsonb_build_object('servicos', tc_ids(array['Corte de cabelo']))));
insert into tc_r values ('f3', tc_s(tc('a7'), '{"obs":"Avisou que se atrasaria"}'));
select chk('cmd: fora do aberto: nome e serviços não mudam, a observação muda', tc_ok('f0') and tc_mot('f1') = 'status'
  and tc_mot('f2') = 'status' and tc_ok('f3') and (tc_a(tc('a7'))).obs = 'Avisou que se atrasaria'
  and (tc_a(tc('a7'))).cliente_nome = 'Encaixado' and tc_sv(tc('a7')) = 'Barba',
  jsonb_build_object('f1', tcr('f1'), 'f2', tcr('f2'), 'f3', tcr('f3')));

-- ---------------------------------------------------------------- 7) nada vira remarcação
select chk('cmd: editar a comanda não conta como remarcação nem manda aviso de remarcado',
  not exists(select 1 from ag_agendamentos where id in (select id from tc_v) and remarcacoes > 0)
  and not exists(select 1 from ag_wa_saida where ref_id in (select id from tc_v) and tipo = 'remarcado'));
select chk('cmd: as mensagens que vão sair continuam valendo (dia e hora não mudaram)',
  not exists(select 1 from ag_wa_saida s join ag_agendamentos a on a.id = s.ref_id
              where s.ref_id in (select id from tc_v) and s.status = 'pendente' and s.ref_txt is distinct from ag_wa_ref(a)));

-- ---------------------------------------------------------------- 8) segurança
select chk('cmd: o público e quem entra pelo login não chamam a função nova',
  not has_function_privilege('anon', 'ag_x_comanda_salvar(uuid,jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'ag_x_comanda_salvar(uuid,jsonb)', 'execute'));
select chk('cmd: sem a senha não salva', ag_adm('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', 'errada', 'comanda_salvar',
  jsonb_build_object('id', tc('a1'), 'obs', 'invasor'))->>'motivo' = 'senha' and (tc_a(tc('a1'))).obs = 'Prefere máquina 2 na lateral');
insert into tc_r values ('x1', tt('comanda_salvar', jsonb_build_object('id',
  (select id from ag_agendamentos where barbearia_id = 'c1abe000-0000-4000-8000-000000000010' limit 1), 'obs', 'de outra barbearia')));
select chk('cmd: horário de outra barbearia não é encontrado', tc_mot('x1') = 'nao_encontrado', tcr('x1'));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
