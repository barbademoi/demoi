\set QUIET on
-- ===== notificações do painel + remarcar (arrastar) + fila com dia =====
-- Cada passo é uma transação separada, como acontece no site e no painel de verdade.
truncate res;
-- cascade: a fila de push (021) aponta para os avisos
truncate ag_notificacoes cascade;
create or replace function quinta() returns date language sql as
$$ select ag_hoje() + 7 + ((4 - extract(dow from ag_hoje())::int + 7) % 7) $$;
create or replace function bid(n text) returns uuid language sql as $$ select id from ag_barbeiros where nome = n $$;
create or replace function sid(n text) returns uuid language sql as $$ select id from ag_servicos where nome = n $$;
create or replace function ult() returns ag_notificacoes language sql as $$ select * from ag_notificacoes order by id desc limit 1 $$;
create temp table v(k text primary key, id uuid);

-- 1) agendamento pelo painel, vindo do aparelho A
insert into v select 'a1', (tt('agendar', jsonb_build_object('barbeiro_id',bid('Caique'),'data',quinta(),'inicio','09:00',
  'servicos',jsonb_build_array(sid('Corte de cabelo'),sid('Sobrancelha')),'cliente_nome','Notif Um','cliente_telefone','11900000081','_disp','apA'))->'criados'->0->>'id')::uuid;
select chk('painel: aviso de agendamento novo', (u).tipo='novo' and (u).origem='painel' and (u).disp='apA'
  and (u).titulo='Novo agendamento' and (u).texto like 'Notif Um · Caique · qui % às 09:00 · Corte de cabelo + Sobrancelha', to_jsonb(u)) from (select ult() u) x;

-- 2) agendamento pelo site
select chk('site: agenda ok', (ag_agendar('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', bid('Davi'), quinta(), '10:00', 'Notif Site', '11900000082', sid('Barba'), null)->>'ok')::boolean);
select chk('site: aviso "pelo site"', (u).tipo='novo' and (u).origem='site' and (u).disp is null and (u).titulo='Novo agendamento pelo site'
  and (u).texto like 'Notif Site · Davi · % às 10:00 · Barba', to_jsonb(u)) from (select ult() u) x;

-- 3) repetir toda semana: um aviso só
select chk('painel: recorrência agenda 3', jsonb_array_length(tt('agendar', jsonb_build_object('barbeiro_id',bid('Caique'),'data',quinta(),'inicio','15:00',
  'servicos',jsonb_build_array(sid('Barba')),'cliente_nome','Notif Rec','cliente_telefone','11900000083','repetir_semanas',1,'repetir_vezes',3))->'criados')=3);
select chk('recorrência vira um aviso só', (u).qtd=3 and (u).titulo='Novo agendamento recorrente' and (u).texto like 'Notif Rec · Caique · 15:00 · Barba · 3 datas, de %', to_jsonb(u)) from (select ult() u) x;
select chk('recorrência: 1 linha de aviso', (select count(*) from ag_notificacoes where tipo='novo' and texto like 'Notif Rec%')=1);

-- 4) cancelamento avisa a fila de espera do mesmo dia
select chk('fila do dia (manhã) ok', (ag_entrar_fila('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', null, quinta(), 'Notif Fila', '11900000084', sid('Corte de cabelo'), 'manha')->>'ok')::boolean);
select chk('aviso da fila com dia e horário', (u).tipo='fila' and (u).texto like 'Notif Fila · qui % · Manhã (até 12h) · Corte de cabelo · sem preferência de profissional', to_jsonb(u)) from (select ult() u) x;
select chk('cancelar ok', (tt('status', jsonb_build_object('id',(select id from v where k='a1'),'status','cancelado','_disp','apB'))->>'ok')::boolean);
select chk('aviso de cancelamento cita a fila', (u).tipo='cancelado' and (u).disp='apB' and (u).titulo='Agendamento cancelado'
  and (u).texto like 'Notif Um · Caique · % às 09:00 · % · 1 pessoa na fila de espera pode querer esse horário', to_jsonb(u)) from (select ult() u) x;

-- 5) remarcar (arrastar) avisa de → para
insert into v select 'a2', (tt('agendar', jsonb_build_object('barbeiro_id',bid('Caique'),'data',quinta(),'inicio','11:00',
  'servicos',jsonb_build_array(sid('Corte de cabelo')),'cliente_nome','Notif Dois','cliente_telefone','11900000085'))->'criados'->0->>'id')::uuid;
select chk('remarcar hora ok', (tt('remarcar', jsonb_build_object('id',(select id from v where k='a2'),'inicio','11:30'))->>'ok')::boolean);
select chk('aviso de remarcação (mesmo profissional)', (u).tipo='remarcado' and (u).texto like 'Notif Dois · Caique · qui % · 11:00 → 11:30', to_jsonb(u)) from (select ult() u) x;
insert into ag_barbeiro_servico(barbeiro_id, servico_id, preco) values (bid('Davi'), sid('Corte de cabelo'), 55)
  on conflict (barbeiro_id, servico_id) do update set preco = 55;
select chk('arrastar para outro profissional ok', (tt('remarcar', jsonb_build_object('id',(select id from v where k='a2'),'barbeiro_id',bid('Davi'),'inicio','13:00'))->>'ok')::boolean);
select chk('aviso de remarcação (outro profissional)', (u).tipo='remarcado' and (u).texto like 'Notif Dois · qui % · Caique 11:30 → Davi 13:00', to_jsonb(u)) from (select ult() u) x;
select chk('trocar de profissional usa o preço dele', (select preco from ag_agendamento_servicos where agendamento_id=(select id from v where k='a2'))=55);

-- 6) profissional que não faz o serviço
insert into ag_barbeiro_servico(barbeiro_id, servico_id, faz) values (bid('Caique'), sid('Barba'), false)
  on conflict (barbeiro_id, servico_id) do update set faz = false;
select chk('remarcar para quem não faz o serviço é recusado', tt('remarcar', jsonb_build_object('id',(select id from ag_agendamentos where cliente_nome='Notif Site'),'barbeiro_id',bid('Caique'),'inicio','16:00'))->>'motivo'='nao_faz');
select chk('... e passa se confirmar (forcar)', (tt('remarcar', jsonb_build_object('id',(select id from ag_agendamentos where cliente_nome='Notif Site'),'barbeiro_id',bid('Caique'),'inicio','16:00','forcar',true))->>'ok')::boolean);
insert into ag_barbeiro_servico(barbeiro_id, servico_id, preco) values (bid('Davi'), sid('Cabelo Clube'), 30)
  on conflict (barbeiro_id, servico_id) do update set preco = 30;
insert into v select 'a3', (tt('agendar', jsonb_build_object('barbeiro_id',bid('Caique'),'data',quinta(),'inicio','14:00',
  'servicos',jsonb_build_array(sid('Cabelo Clube')),'cliente_nome','Notif Clube','cliente_telefone','35900000002','forcar',true))->'criados'->0->>'id')::uuid;
select chk('clube: arrastar para outro profissional ok', (tt('remarcar', jsonb_build_object('id',(select id from v where k='a3'),'barbeiro_id',bid('Davi'),'inicio','14:00'))->>'ok')::boolean);
select chk('clube continua sem cobrança ao trocar', (select preco from ag_agendamento_servicos where agendamento_id=(select id from v where k='a3'))=0);
update ag_barbeiro_servico set faz = true where barbeiro_id = bid('Caique') and servico_id = sid('Barba');

-- 7) bloquear 3 dias = um aviso; liberar = outro aviso
select chk('bloquear 3 dias', (tt('bloquear', jsonb_build_object('barbeiro_id',bid('Davi'),'data',quinta(),'data_fim',quinta()+2,'inicio','08:30','fim','08:45','motivo','Médico','_disp','apC'))->>'criados')::int=3);
select chk('aviso de bloqueio agrupado', (u).tipo='bloqueio' and (u).qtd=3 and (u).titulo='Horários bloqueados' and (u).disp='apC'
  and (u).texto like 'Davi · 08:30 às 08:45 · Médico · 3 datas, de %', to_jsonb(u)) from (select ult() u) x;
select chk('liberar horário', (tt('desbloquear', jsonb_build_object('id',(select id from ag_bloqueios where motivo='Médico' order by data limit 1)))->>'ok')::boolean);
select chk('aviso de horário liberado', (u).tipo='desbloqueio' and (u).titulo='Horário liberado' and (u).texto like 'Davi · qui % · 08:30 às 08:45%', to_jsonb(u)) from (select ult() u) x;

-- 8) fila: qualquer dia, dia fora do prazo, pelo painel
select chk('fila qualquer dia ok', (ag_entrar_fila('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', null, null, 'Notif Qualquer', '11900000086', sid('Barba'), 'qualquer')->>'ok')::boolean);
select chk('aviso da fila "qualquer dia"', (u).tipo='fila' and (u).data is null and (u).texto like 'Notif Qualquer · qualquer dia · Qualquer horário · Barba · %', to_jsonb(u)) from (select ult() u) x;
select chk('fila: dia que já passou é recusado', ag_entrar_fila('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', null, ag_hoje()-1, 'Notif Velho', '11900000087', sid('Barba'), 'qualquer')->>'motivo'='data');
select chk('fila: dia além do prazo é recusado', ag_entrar_fila('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', null, ag_hoje()+60, 'Notif Longe', '11900000087', sid('Barba'), 'qualquer')->>'motivo'='data');
select chk('fila pelo painel tem origem painel', (tt('fila_add', jsonb_build_object('cliente_nome','Notif Painel','cliente_telefone','11900000088','data',quinta(),'horario','tarde'))->>'ok')::boolean
  and (ult()).origem='painel');

-- 9) dia que já passou não gera aviso; serviço realizado não gera aviso
insert into ag_bloqueios(barbearia_id, barbeiro_id, data, inicio, fim, motivo) values ('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', bid('Davi'), ag_hoje()-3, '10:00','11:00','Passado');
select chk('bloqueio no passado não avisa', (ult()).texto not like '%Passado%');
select chk('serviço realizado não avisa', (select count(*) from ag_notificacoes) = (select count(*) from ag_notificacoes where tipo <> 'concluido'));

-- 10) se o aviso falhar, a operação continua valendo
alter table ag_notificacoes rename to ag_notificacoes_off;
select chk('sem a tabela de avisos, agendar continua funcionando', (ag_agendar('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', bid('Davi'), quinta(), '17:00', 'Notif Sem Aviso', '11900000089', sid('Barba'), null)->>'ok')::boolean);
select chk('sem a tabela de avisos, cancelar e bloquear continuam', (tt('status', jsonb_build_object('id',(select id from ag_agendamentos where cliente_nome='Notif Sem Aviso'),'status','cancelado'))->>'ok')::boolean
  and (tt('bloquear', jsonb_build_object('barbeiro_id',bid('Davi'),'data',quinta(),'inicio','18:30','fim','18:45'))->>'ok')::boolean);
alter table ag_notificacoes_off rename to ag_notificacoes;
select chk('agendamento sem aviso ficou gravado', (select count(*) from ag_agendamentos where cliente_nome='Notif Sem Aviso')=1);

-- 11) lista do painel
select chk('lista de avisos', (r->>'ok')::boolean and jsonb_array_length(r->'itens') >= 10 and (r->>'ultimo')::bigint = (select max(id) from ag_notificacoes)
  and r->'itens'->0->>'quando' ~ '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$', r) from (select tt('notificacoes') r) x;
select chk('lista: só os novos depois de "desde"', jsonb_array_length(tt('notificacoes', jsonb_build_object('desde',(select max(id) from ag_notificacoes)))->'itens')=0
  and jsonb_array_length(tt('notificacoes', jsonb_build_object('desde',(select max(id)-2 from ag_notificacoes)))->'itens')=2);
select chk('lista: limite', jsonb_array_length(tt('notificacoes', jsonb_build_object('limite',3))->'itens')=3);
select chk('lista pede a senha', ag_adm('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7','errada','notificacoes','{}')->>'motivo'='senha');

-- 12) segurança
select chk('público não lê a tabela de avisos', not has_table_privilege('anon','ag_notificacoes','select') and not has_table_privilege('authenticated','ag_notificacoes','select'));
select chk('público não chama as funções internas de aviso', not has_function_privilege('anon','ag_x_notificacoes(uuid,jsonb)','execute')
  and not has_function_privilege('anon','ag_n_add(uuid,text,text,text,text,text,uuid,date,uuid)','execute')
  and not has_function_privilege('authenticated','ag_x_remarcar(uuid,jsonb)','execute'));
select chk('público continua chamando o site e o painel', has_function_privilege('anon','ag_entrar_fila(uuid,uuid,date,text,text,uuid,text)','execute')
  and has_function_privilege('anon','ag_adm(uuid,text,text,jsonb)','execute'));
select chk('RLS ligado na tabela de avisos', (select relrowsecurity from pg_class where relname='ag_notificacoes'));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
