\set QUIET on
-- ===== Quem recebe os avisos do horário no WhatsApp (051) =====
-- Roda depois de teste_partes_relatorio.sql, com a 051 aplicada logo antes.
-- Telefones de mentira 35999990679 a 35999990684 (nenhum outro teste usa). Os horários ficam numa terça-feira
-- daqui a 5 semanas. O WhatsApp aqui é de mentira: nada sai de verdade, só entra na fila.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table qrr(k text primary key, v jsonb);
create temp table qri(k text primary key, id uuid);
create or replace function qb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function qv(p text) returns jsonb language sql as $$ select v from qrr where k = p $$;
create or replace function qi(p text) returns uuid language sql as $$ select id from qri where k = p $$;
create or replace function qc() returns ag_wa_config language sql as $$ select * from ag_wa_config where barbearia_id = qb() $$;
create or replace function qdia() returns date language sql as
$$ select ag_hoje() + 35 + ((2 - extract(dow from ag_hoje() + 35)::int + 7) % 7) $$;
create or replace function qbarb() returns uuid language sql as
$$ select id from ag_barbeiros where barbearia_id = qb() and ativo order by ordem, nome limit 1 $$;
create or replace function qserv() returns uuid language sql as
$$ select id from ag_servicos where barbearia_id = qb() and ativo and not is_clube and not is_adicional order by ordem, nome limit 1 $$;
-- marca pelo painel, como a recepção faz (como encaixe, para não depender do horário de trabalho que os outros testes deixaram)
create or replace function qag(p_nome text, p_tel text, p_ini text) returns uuid language sql as
$$ select (tt('agendar', jsonb_build_object('barbeiro_id', qbarb(), 'data', qdia(), 'inicio', p_ini, 'encaixe', true,
     'servicos', jsonb_build_array(qserv()), 'cliente_nome', p_nome, 'cliente_telefone', p_tel))->'criados'->0->>'id')::uuid $$;
-- chega do Agenda Serviço, como a importação grava
create or replace function qas(p_nome text, p_tel text, p_ini time, p_asid text) returns uuid language sql as
$$ insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim,
                               duracao_min, is_clube, origem, encaixe, as_id)
   values (qb(), qbarb(), p_nome, p_tel, ag_chave(p_tel), qdia(), p_ini, p_ini + interval '45 minutes', 45, false,
           'agenda_servico', false, p_asid)
   returning id $$;
-- o que está esperando para sair para um horário
create or replace function qm(p text) returns text[] language sql as
$$ select coalesce(array_agg(s.tipo order by s.tipo), '{}'::text[]) from ag_wa_saida s where s.ref_id = qi(p) and s.status = 'pendente' $$;
create or replace function qsp(t timestamptz) returns text language sql as
$$ select to_char(t at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI') $$;
create or replace function qal(k text, c text) returns int language sql as $$ select (qv(k)->'alcance'->>c)::int $$;

-- como estava antes do teste
create temp table q0 as
select (select to_jsonb(w) from ag_wa_config w where w.barbearia_id = qb()) wa,
       (select coalesce(max(id), 0) from ag_wa_saida) saida,
       (select coalesce(max(id), 0) from ag_notificacoes) notif,
       (select wa_aviso_site from ag_config where barbearia_id = qb()) aviso_site;

-- ---------------------------------------------------------------- 1. as escolhas nascem ligadas
select chk('as duas escolhas nascem ligadas e a data nasce em branco',
  (select column_default = 'true' and is_nullable = 'NO' from information_schema.columns where table_name = 'ag_wa_config' and column_name = 'so_novos')
  and (select column_default = 'true' and is_nullable = 'NO' from information_schema.columns where table_name = 'ag_wa_config' and column_name = 'pular_agenda_servico')
  and (select column_default is null and is_nullable = 'YES' from information_schema.columns where table_name = 'ag_wa_config' and column_name = 'avisar_desde'));

-- preparo: WhatsApp desligado, com conexão de mentira, confirmação, lembrete de 2 h e lembrete na véspera
update ag_wa_config set instancia = 'inst051teste', token = 'tok051testetok051', client_token = null, provedor = 'zapi',
       ligado = false, modo_teste = false, confirmacao = true, lembrete_vespera = true, vespera_hora = '18:00',
       lembrete_min = 120, lembrete_horas = 2, lembrete_extra_min = 0, avisar_remarcado = true, avisar_cancelado = true,
       so_novos = true, avisar_desde = null, pular_agenda_servico = true
 where barbearia_id = qb();
insert into qrr values ('a0', tt('wa', '{}'));

-- ---------------------------------------------------------------- 2. quem já estava na agenda antes de ligar
insert into qri values ('m1', qag('Manual Um 051', '35999990679', '10:00'));
insert into qri values ('m2', qag('Manual Dois 051', '35999990680', '11:00'));
insert into qri values ('m3', qag('Manual Três 051', '35999990681', '09:00'));
insert into qri values ('as1', qas('Veio De Lá 051', '35999990682', '14:00', 'teste051-as1'));
update ag_agendamentos set criado_em = now() - interval '2 hours' where id in (qi('m1'), qi('m2'), qi('m3'), qi('as1'));
select chk('preparo: 3 horários marcados à mão e 1 vindo do Agenda Serviço, com o WhatsApp desligado e nada na fila',
  (select count(*) = 4 and bool_and(a.status = 'confirmado') from ag_agendamentos a where a.id in (qi('m1'), qi('m2'), qi('m3'), qi('as1')))
  and (select origem from ag_agendamentos where id = qi('m1')) = 'painel'
  and (select origem from ag_agendamentos where id = qi('as1')) = 'agenda_servico'
  and not exists(select 1 from ag_wa_saida where ref_id in (qi('m1'), qi('m2'), qi('m3'), qi('as1'))),
  jsonb_build_object('m1', qi('m1'), 'as1', qi('as1')));
insert into qrr values ('a1', tt('wa', '{}'));
select chk('desligado: o painel já mostra que os 4 ficam de fora se ligar agora (1 por ter vindo do Agenda Serviço)',
  qal('a1', 'sem_aviso') - qal('a0', 'sem_aviso') = 4 and qal('a1', 'sem_aviso_as') - qal('a0', 'sem_aviso_as') = 1
  and qal('a1', 'horarios') = qal('a0', 'horarios') and qal('a1', 'horarios') = 0,
  jsonb_build_object('antes', qv('a0')->'alcance', 'depois', qv('a1')->'alcance'));

-- ---------------------------------------------------------------- 3. ligar pelo painel: a data é gravada sozinha
insert into qrr values ('l1', tt('wa_salvar', '{"ligado":true}'));
select chk('ligar: a data "só quem marcar a partir de" é gravada na hora em que o envio é ligado',
  (qv('l1')->>'ok')::boolean and (qc()).ligado and (qc()).so_novos
  and (qc()).avisar_desde is not null and abs(extract(epoch from now() - (qc()).avisar_desde)) < 120, qv('l1'));
select chk('ligar: quem já estava na agenda (marcado à mão ou vindo do Agenda Serviço) não entra na fila',
  qm('m1') = '{}' and qm('m2') = '{}' and qm('m3') = '{}' and qm('as1') = '{}'
  and not exists(select 1 from ag_wa_saida s join ag_agendamentos a on a.id = s.ref_id
                  where s.id > (select saida from q0) and a.barbearia_id = qb() and a.criado_em < (qc()).avisar_desde),
  jsonb_build_object('m1', qm('m1'), 'as1', qm('as1')));

-- ---------------------------------------------------------------- 4. quem marca depois recebe; o que chega do Agenda Serviço não
insert into qri values ('n1', qag('Novo Um 051', '35999990684', '15:00'));
select chk('quem marca depois de ligar recebe a confirmação e os lembretes',
  qm('n1') = array['confirmacao', 'lembrete_dia', 'lembrete_vespera'], to_jsonb(qm('n1')));
insert into qri values ('as2', qas('Veio De Lá Depois 051', '35999990683', '16:00', 'teste051-as2'));
select chk('o que chega do Agenda Serviço depois de ligar não recebe nada',
  qm('as2') = '{}' and (select criado_em >= (qc()).avisar_desde from ag_agendamentos where id = qi('as2')), to_jsonb(qm('as2')));

-- ---------------------------------------------------------------- 5. mudar e desmarcar quem está de fora: nenhuma mensagem
update ag_agendamentos set inicio = '10:15', fim = '11:00' where id = qi('m1');
select chk('mudar o horário de quem está de fora não manda "mudou", confirmação nem lembrete',
  not exists(select 1 from ag_wa_saida where ref_id = qi('m1')), to_jsonb(qm('m1')));
update ag_agendamentos set status = 'cancelado', cancelado_em = now() where id = qi('m2');
select chk('desmarcar quem está de fora não manda "desmarcado"',
  not exists(select 1 from ag_wa_saida where ref_id = qi('m2')), to_jsonb(qm('m2')));
insert into qrr values ('a2', tt('wa', '{}'));
select chk('ligado: a conta do painel bate com a regra (quem recebe e quem fica de fora)',
  qal('a2', 'horarios') = (select count(*) from ag_agendamentos a where a.barbearia_id = qb() and a.status = 'confirmado'
                              and a.data >= ag_hoje() and ag_wa_inicio(a) > now() and not ag_wa_pular(qc(), a))
  and qal('a2', 'sem_aviso') = (select count(*) from ag_agendamentos a where a.barbearia_id = qb() and a.status = 'confirmado'
                              and a.data >= ag_hoje() and ag_wa_inicio(a) > now() and ag_wa_pular(qc(), a))
  and qal('a2', 'sem_aviso') >= 4 and qal('a2', 'sem_aviso_as') >= 2 and qal('a2', 'horarios') >= 1, qv('a2')->'alcance');

-- ---------------------------------------------------------------- 6. desligar "só quem marcar a partir de"
insert into qrr values ('s1', tt('wa_salvar', '{"so_novos":false}'));
select chk('sem "só quem marcar a partir de": os marcados à mão passam a receber os lembretes; os do Agenda Serviço continuam de fora',
  (qv('s1')->>'ok')::boolean and not (qc()).so_novos
  and qm('m1') = array['lembrete_dia', 'lembrete_vespera'] and qm('m3') = array['lembrete_dia', 'lembrete_vespera']
  and qm('as1') = '{}' and qm('as2') = '{}' and qm('n1') = array['confirmacao', 'lembrete_dia', 'lembrete_vespera'],
  jsonb_build_object('m1', qm('m1'), 'm3', qm('m3'), 'as1', qm('as1'), 'n1', qm('n1')));
update ag_agendamentos set status = 'cancelado', cancelado_em = now() where id = qi('m3');
select chk('quem recebe continua sendo avisado quando o horário é desmarcado',
  qm('m3') = array['cancelado'], to_jsonb(qm('m3')));

-- ---------------------------------------------------------------- 7. a escolha do Agenda Serviço
insert into qrr values ('p1', tt('wa_salvar', '{"pular_agenda_servico":false}'));
select chk('com a escolha do Agenda Serviço desligada, os horários de lá passam a receber os lembretes',
  (qv('p1')->>'ok')::boolean and not (qc()).pular_agenda_servico
  and qm('as1') = array['lembrete_dia', 'lembrete_vespera'] and qm('as2') = array['lembrete_dia', 'lembrete_vespera'],
  jsonb_build_object('as1', qm('as1'), 'as2', qm('as2')));
insert into qrr values ('p2', tt('wa_salvar', '{"pular_agenda_servico":true}'));
select chk('ligando de novo, o que estava esperando para os horários de lá não sai mais',
  (qv('p2')->>'ok')::boolean and (qc()).pular_agenda_servico and qm('as1') = '{}' and qm('as2') = '{}'
  and (select count(*) = 4 and bool_and(s.status = 'cancelado' and s.motivo = 'horário não recebe avisos')
         from ag_wa_saida s where s.ref_id in (qi('as1'), qi('as2')))
  and qm('m1') = array['lembrete_dia', 'lembrete_vespera'],
  jsonb_build_object('as1', qm('as1'), 'm1', qm('m1')));

-- ---------------------------------------------------------------- 8. a data
insert into qrr values ('d0', to_jsonb((qc()).avisar_desde));
insert into qrr values ('d1', tt('wa_salvar', '{"so_novos":true}'));
select chk('ligando "só quem marcar a partir de" de novo, a data guardada continua valendo e quem é de antes sai da fila',
  (qv('d1')->>'ok')::boolean and (qc()).so_novos and to_jsonb((qc()).avisar_desde) = qv('d0')
  and qm('m1') = '{}' and qm('n1') = array['confirmacao', 'lembrete_dia', 'lembrete_vespera'],
  jsonb_build_object('m1', qm('m1'), 'n1', qm('n1')));
insert into qrr values ('d2', tt('wa_salvar', jsonb_build_object('avisar_desde', qsp(now() - interval '3 hours'))));
select chk('data mais antiga escolhida no painel: quem marcou depois dela passa a receber',
  (qv('d2')->>'ok')::boolean and qsp((qc()).avisar_desde) = qsp(now() - interval '3 hours')
  and qm('m1') = array['lembrete_dia', 'lembrete_vespera'] and qm('as1') = '{}',
  jsonb_build_object('m1', qm('m1'), 'data', qsp((qc()).avisar_desde)));
insert into qrr values ('d3', tt('wa_salvar', jsonb_build_object('avisar_desde', qsp(now() + interval '1 day'))));
select chk('data no futuro: quem já marcou sai da fila',
  (qv('d3')->>'ok')::boolean and (qc()).avisar_desde > now() and qm('m1') = '{}' and qm('n1') = '{}',
  jsonb_build_object('m1', qm('m1'), 'n1', qm('n1')));
update ag_wa_config set avisar_desde = date_trunc('minute', now()) - interval '1 hour' + interval '37 seconds' where barbearia_id = qb();
insert into qrr values ('d4a', to_jsonb((qc()).avisar_desde));
insert into qrr values ('d4', tt('wa_salvar', jsonb_build_object('avisar_desde', qsp((qc()).avisar_desde), 'confirmacao', true)));
select chk('salvar os ajustes sem mexer na data não muda a data guardada (o painel mostra só até o minuto)',
  (qv('d4')->>'ok')::boolean and to_jsonb((qc()).avisar_desde) = qv('d4a'), jsonb_build_object('antes', qv('d4a'), 'depois', (qc()).avisar_desde));
insert into qrr values ('d5', tt('wa_salvar', '{"avisar_desde":"amanhã cedo"}'));
insert into qrr values ('d6', tt('wa_salvar', '{"avisar_desde":"2026-13-45T10:00"}'));
select chk('data inválida é recusada e nada muda',
  qv('d5')->>'motivo' = 'avisar_desde' and qv('d6')->>'motivo' = 'avisar_desde' and to_jsonb((qc()).avisar_desde) = qv('d4a'),
  jsonb_build_object('d5', qv('d5'), 'd6', qv('d6')));

-- ---------------------------------------------------------------- 9. desligar e ligar de novo; data em branco
insert into qrr values ('o1', tt('wa_salvar', '{"ligado":false}'));
insert into qrr values ('o2', tt('wa_salvar', '{"ligado":true}'));
select chk('desligar e ligar de novo não mexe na data guardada',
  (qv('o1')->>'ok')::boolean and (qv('o2')->>'ok')::boolean and (qc()).ligado and to_jsonb((qc()).avisar_desde) = qv('d4a'),
  jsonb_build_object('data', (qc()).avisar_desde));
insert into qrr values ('o3', tt('wa_salvar', '{"avisar_desde":""}'));
select chk('apagar a data com o envio ligado: vale a partir de agora',
  (qv('o3')->>'ok')::boolean and (qc()).avisar_desde is not null and abs(extract(epoch from now() - (qc()).avisar_desde)) < 120,
  jsonb_build_object('data', (qc()).avisar_desde));
insert into qrr values ('o4', tt('wa_salvar', '{"ligado":false}'));
insert into qrr values ('o5', tt('wa_salvar', '{"avisar_desde":""}'));
select chk('apagar a data com o envio desligado: fica em branco até ligar',
  (qv('o5')->>'ok')::boolean and not (qc()).ligado and (qc()).avisar_desde is null, jsonb_build_object('data', (qc()).avisar_desde));

-- ---------------------------------------------------------------- 10. o painel lê; permissões; nada saiu
insert into qrr values ('c1', tt('wa', '{}'));
select chk('o painel recebe as duas escolhas e a data',
  (qv('c1')->'config'->>'so_novos')::boolean and (qv('c1')->'config'->>'pular_agenda_servico')::boolean
  and qv('c1')->'config' ? 'avisar_desde' and qv('c1')->'config'->>'avisar_desde' is null
  and qv('c1')->'alcance' ? 'sem_aviso' and qv('c1')->'alcance' ? 'sem_aviso_as',
  (qv('c1')->'config') - 'webhook_chave' - 'instancia');
select chk('a função nova não pode ser chamada pelo site',
  not has_function_privilege('anon', 'ag_wa_pular(ag_wa_config, ag_agendamentos)', 'execute')
  and not has_function_privilege('authenticated', 'ag_wa_pular(ag_wa_config, ag_agendamentos)', 'execute'));
select chk('nada saiu de verdade: tudo que o teste pôs na fila ficou esperando ou foi cancelado',
  not exists(select 1 from ag_wa_saida where id > (select saida from q0) and status not in ('pendente', 'cancelado')),
  (select jsonb_object_agg(z.status, z.n) from (select status, count(*) n from ag_wa_saida where id > (select saida from q0) group by 1) z));

-- ---------------------------------------------------------------- limpeza
delete from ag_wa_saida where id > (select saida from q0);
delete from ag_notificacoes where id > (select notif from q0);
delete from ag_agendamentos where id in (select id from qri);
delete from ag_clientes where barbearia_id = qb()
   and chave in (select ag_chave(t) from unnest(array['35999990679','35999990680','35999990681','35999990682','35999990683','35999990684']) t);
update ag_wa_config w set
  (instancia, token, client_token, provedor, ligado, modo_teste, confirmacao, lembrete_vespera, vespera_hora, lembrete_min,
   lembrete_horas, lembrete_extra_min, avisar_remarcado, avisar_cancelado, so_novos, avisar_desde, pular_agenda_servico,
   status_conexao, status_detalhe, status_req, status_pedido_em, ultimo_erro, proximo_envio_em, atualizado_em)
  = (select r.instancia, r.token, r.client_token, r.provedor, r.ligado, r.modo_teste, r.confirmacao, r.lembrete_vespera, r.vespera_hora,
            r.lembrete_min, r.lembrete_horas, r.lembrete_extra_min, r.avisar_remarcado, r.avisar_cancelado, r.so_novos, r.avisar_desde,
            r.pular_agenda_servico, r.status_conexao, r.status_detalhe, r.status_req, r.status_pedido_em, r.ultimo_erro,
            r.proximo_envio_em, r.atualizado_em
       from jsonb_populate_record(null::ag_wa_config, (select wa from q0)) r)
 where w.barbearia_id = qb();
update ag_config set wa_aviso_site = (select aviso_site from q0) where barbearia_id = qb();
select chk('limpeza: nada do teste ficou e o WhatsApp voltou a como estava',
  not exists(select 1 from ag_agendamentos where cliente_nome like '% 051')
  and not exists(select 1 from ag_wa_saida where id > (select saida from q0))
  and (select to_jsonb(w) from ag_wa_config w where w.barbearia_id = qb()) = (select wa from q0)
  and (select wa_aviso_site from ag_config where barbearia_id = qb()) is not distinct from (select aviso_site from q0),
  jsonb_build_object('wa', (select to_jsonb(w) - 'token' - 'instancia' - 'client_token' - 'webhook_chave' from ag_wa_config w where w.barbearia_id = qb())));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
