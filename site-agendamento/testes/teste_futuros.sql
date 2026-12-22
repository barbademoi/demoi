\set QUIET on
-- ===== Agendamentos futuros do Agenda Serviço (036): prévia, importar em silêncio, lote e desfazer =====
-- Roda depois de teste_incentivo_app.sql, com a 036 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Clientes de mentira (11) 90000-0932 a 0949. Dias usados: domingo 07/02, segunda 08/02 e terça 09/02/2027;
-- nos ajustes da revisão (parte 5), quarta 17/02 e quinta 18/02/2027.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table fur(k text primary key, v jsonb);
create temp table fuwa0 as select * from ag_wa_config;
create temp table fuapp0 as select * from ag_app_config;
create temp table fucli0 as select barbearia_id, cliente_area from ag_config;
create temp table fun0 as select count(*) n from ag_notificacoes;
create or replace function fuv(p text) returns jsonb language sql as $$ select v from fur where k = p $$;
create or replace function fuok(k text) returns boolean language sql as $$ select coalesce((fuv(k)->>'ok')::boolean, false) $$;
create or replace function fub() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function fubarb(n text) returns uuid language sql as $$ select id from ag_barbeiros where nome = n and barbearia_id = fub() $$;
create or replace function fuserv(n text) returns uuid language sql as $$ select id from ag_servicos where nome = n and barbearia_id = fub() $$;
create or replace function futel(n int) returns text language sql as $$ select '(11) 90000-09' || lpad(n::text, 2, '0') $$;
create or replace function fuch(n int) returns text language sql as $$ select ag_chave(futel(n)) $$;
create or replace function fuc(k text, grupo text, campo text) returns int language sql as
$$ select coalesce((fuv(k)->grupo->>campo)::int, 0) $$;
-- um horário do arquivo
create or replace function fua(p_id text, p_dia text, p_hora text, p_ate text, p_prof text, n int, p_serv text[]) returns jsonb language sql as
$$ select jsonb_build_object('id', p_id, 'dia', p_dia, 'hora', p_hora, 'ate', p_ate, 'profissional', p_prof,
     'cliente', case when n is null then 'Sem Telefone Futuro' else 'Cliente Futuro ' || n end,
     'telefone', case when n is null then '' else futel(n) end, 'servicos', to_jsonb(p_serv)) $$;
create or replace function fubl(p_id text, p_dia text, p_ini text, p_fim text, p_prof text, p_nome text) returns jsonb language sql as
$$ select jsonb_build_object('id', p_id, 'dia', p_dia, 'hora', p_ini, 'fim', p_fim, 'profissional', p_prof, 'nome', p_nome) $$;
-- o arquivo de teste (14 horários e 6 bloqueios)
create or replace function fuarq() returns jsonb language sql as $$
  select jsonb_build_object('arquivo', 'teste-futuros.json', 'de', '2027-02-07', 'ate', '2027-02-09',
    'agendamentos', jsonb_build_array(
      fua('A1',  '2027-02-08', '09:00', '09:45', 'Saulo', 32, array['-CORTE DE CABELO']),
      fua('A2',  '2027-02-08', '09:45', '10:45', 'Saulo', 33, array['CABELO + BARBA CLUBE']),
      fua('A3',  '2027-02-08', '10:45', '11:45', 'Saulo', 34, array['-CORTE DE CABELO', 'SOBRANCELHA']),
      fua('A4',  '2027-02-08', '09:00', '09:45', 'RANGEL', 35, array['Corte Desconhecido']),
      fua('A5',  '2027-02-08', '10:00', '10:45', 'Fulano Novo', 36, array['Barba']),
      fua('A6',  '2027-02-08', '09:15', null,    'Saulo', 37, array['Barba']),
      fua('A7',  '2027-02-08', '09:00', '09:45', 'Saulo', 38, array['Barba']),
      fua('A8',  '2027-02-07', '10:00', null,    'Saulo', 39, array['Barba']),
      fua('A9',  '2026-12-14', '10:00', '10:45', 'Saulo', 40, array['Barba']),
      fua('A10', '2027-02-08', 'xx',    null,    'Saulo', 40, array['Barba']),
      fua('A11', '2027-02-08', '14:00:10', '14:45:10', 'Saulo', null, array['Barba']),
      fua('A1',  '2027-02-09', '09:00', '09:45', 'Saulo', 32, array['Barba']),
      fua('A13', '2027-02-09', '10:00', '11:30', 'Saulo', 40, array[]::text[]),
      fua('A14', '2027-02-09', '15:00', '17:30', 'RANGEL', 41, array['Barba'])),
    'bloqueios', jsonb_build_array(
      fubl('B1', '2027-02-09', '14:00', '15:00', 'Saulo', 'REUNIAO'),
      fubl('B2', '2027-02-07', '09:00', '18:00', 'Saulo', ''),
      fubl('B3', '2027-02-08', '12:00', '13:30', 'Saulo', 'Almoço'),
      fubl('B4', '2027-02-08', '16:00', '15:00', 'Saulo', ''),
      fubl('B5', '2027-02-09', '14:15', '14:45', 'Saulo', ''),
      fubl('B6', '2027-02-09', '16:00', '17:00', 'Fulano Novo', 'Curso'))) $$;
create or replace function fumapa() returns jsonb language sql as $$
  select jsonb_build_object(
    'mapa_prof', jsonb_build_object('Fulano Novo', fubarb('Rangel')),
    'mapa_serv', jsonb_build_object('Corte Desconhecido', fuserv('Corte infantil (0 a 5 anos)'), '(não lido)', fuserv('Corte de cabelo'))) $$;
create or replace function fuag(p_asid text) returns ag_agendamentos language sql as
$$ select * from ag_agendamentos where barbearia_id = fub() and as_id = p_asid $$;
create or replace function fulote() returns uuid language sql as $$ select (fuv('i1')->>'lote')::uuid $$;
create or replace function funotif() returns int language sql as
$$ select (select count(*) from ag_notificacoes)::int - (select n from fun0)::int $$;

-- ---------------------------------------------------------------- 0. como a migração deixa
select chk('036: tabela dos lotes fechada (RLS ligado, sem política, sem acesso para o site)',
  (select c.relrowsecurity from pg_class c where c.relname = 'ag_fut_lotes')
  and not exists(select 1 from pg_policies where tablename = 'ag_fut_lotes')
  and not has_table_privilege('anon', 'ag_fut_lotes', 'select') and not has_table_privilege('authenticated', 'ag_fut_lotes', 'insert'));
select chk('036: o site não executa nenhuma função nova',
  not exists(select 1 from pg_proc p where p.proname ~ '^ag_(x_)?fut_' and (has_function_privilege('anon', p.oid, 'execute')
                                                                         or has_function_privilege('authenticated', p.oid, 'execute'))),
  (select to_jsonb(count(*)) from pg_proc p where p.proname ~ '^ag_(x_)?fut_'));
select chk('036: só o dono traz os agendamentos (quem cuida das Configurações não pode)',
  not ag_adm_permite_extra(fub(), '{"papel":"equipe","perms":{"config":true,"agendar":true,"relatorios":true}}', 'fut_previa', '{}')
  and not ag_adm_permite_extra(fub(), '{"papel":"equipe","perms":{"config":true}}', 'fut_importar', '{}')
  and not ag_adm_permite_extra(fub(), '{"papel":"equipe","perms":{"config":true}}', 'fut_lotes', '{}')
  and not ag_adm_permite_extra(fub(), '{"papel":"equipe","perms":{"config":true}}', 'fut_desfazer', '{}'));
select chk('os dias do teste começam vazios',
  not exists(select 1 from ag_agendamentos where barbearia_id = fub() and data between '2027-02-07' and '2027-02-09')
  and not exists(select 1 from ag_bloqueios where barbearia_id = fub() and data between '2027-02-07' and '2027-02-09'));
select chk('nomes: hífen na frente, maiúsculas e acento não atrapalham; nome desconhecido não casa',
  ag_fut_servico(fub(), '-CORTE DE CABELO') = fuserv('Corte de cabelo')
  and ag_fut_servico(fub(), ' cabelo + barba clube') = fuserv('Cabelo + Barba Clube')
  and ag_fut_servico(fub(), 'DEPILACAO NASAL') = fuserv('Depilação nasal')
  and ag_fut_servico(fub(), 'Corte Desconhecido') is null and ag_fut_servico(fub(), '') is null
  and ag_fut_hora('14:00:10') = '14:00'::time and ag_fut_hora('xx') is null and ag_fut_dia('2027-02-30') is null);

-- ---------------------------------------------------------------- 1. prévia: mostra tudo e não grava nada
insert into fur values ('p1', tt('fut_previa', fuarq()));
select chk('prévia: conta o que entra e o que não entra',
  fuok('p1') and (fuv('p1')->>'previa')::boolean and not (fuv('p1') ? 'lote')
  and fuc('p1','ag','total') = 14 and fuc('p1','ag','entram') = 7 and fuc('p1','ag','sem_servico') = 2
  and fuc('p1','ag','sem_profissional') = 1 and fuc('p1','ag','ocupado') = 1 and fuc('p1','ag','passados') = 1
  and fuc('p1','ag','invalidos') = 1 and fuc('p1','ag','ja_importados') = 1 and fuc('p1','ag','em_cima') = 1
  and fuc('p1','ag','fora_horario') = 1 and fuc('p1','ag','sem_telefone') = 1
  and fuc('p1','ag','clube') = 1 and fuc('p1','ag','clube_sem_plano') = 1, fuv('p1')->'ag');
select chk('prévia: bloqueios (1 entra, 2 fora do horário de trabalho, 1 inválido, 1 já coberto, 1 sem profissional)',
  fuc('p1','bl','total') = 6 and fuc('p1','bl','entram') = 1 and fuc('p1','bl','fechado') = 2 and fuc('p1','bl','invalidos') = 1
  and fuc('p1','bl','ja') = 1 and fuc('p1','bl','sem_profissional') = 1, fuv('p1')->'bl');
select chk('prévia: diz com quem cada nome casou (profissionais e serviços)',
  (fuv('p1')->'profissionais'->'Saulo'->>'id')::uuid = fubarb('Saulo') and (fuv('p1')->'profissionais'->'Saulo'->>'n')::int = 9
  and (fuv('p1')->'profissionais'->'RANGEL'->>'id')::uuid = fubarb('Rangel')
  and fuv('p1')->'profissionais'->'Fulano Novo'->>'id' is null and (fuv('p1')->'profissionais'->'Fulano Novo'->>'n')::int = 1
  and (fuv('p1')->'servicos'->'-CORTE DE CABELO'->>'id')::uuid = fuserv('Corte de cabelo')
  and (fuv('p1')->'servicos'->'SOBRANCELHA'->>'id')::uuid = fuserv('Sobrancelha')
  and fuv('p1')->'servicos'->'Corte Desconhecido'->>'id' is null and fuv('p1')->'servicos'->'(não lido)'->>'id' is null
  and (fuv('p1')->'por_dia'->>'2027-02-08')::int = 5 and (fuv('p1')->'por_dia'->>'2027-02-07')::int = 1,
  jsonb_build_object('p', fuv('p1')->'profissionais', 'd', fuv('p1')->'por_dia'));
select chk('prévia: a lista do que olhar traz o horário em cima de outro, o fora do horário e o do clube sem plano',
  (select count(*) from jsonb_array_elements(fuv('p1')->'problemas') x where x->>'t' = 'em_cima' and x->>'hora' = '09:15') = 1
  and (select count(*) from jsonb_array_elements(fuv('p1')->'problemas') x where x->>'t' = 'fora_horario' and x->>'dia' = '2027-02-07') = 1
  and (select count(*) from jsonb_array_elements(fuv('p1')->'problemas') x where x->>'t' = 'clube_sem_plano') = 1
  and (select count(*) from jsonb_array_elements(fuv('p1')->'problemas') x where x->>'t' in ('ocupado', 'invalido')) = 0, fuv('p1')->'problemas');
select chk('prévia: quem NÃO entra vem numa lista à parte, inteira (o do mesmo minuto de outro cliente e o de hora ilegível)',
  jsonb_array_length(fuv('p1')->'fora') = 2
  and (select count(*) from jsonb_array_elements(fuv('p1')->'fora') x where x->>'t' = 'ocupado' and x->>'hora' = '09:00'
         and x->>'prof' = 'Saulo' and x->>'cliente' = 'Cliente Futuro 38') = 1
  and (select count(*) from jsonb_array_elements(fuv('p1')->'fora') x where x->>'t' = 'invalido' and x->>'cliente' = 'Cliente Futuro 40') = 1, fuv('p1')->'fora');
select chk('prévia: nada foi gravado (nem horário, nem bloqueio, nem lote, nem cliente, nem aviso)',
  not exists(select 1 from ag_agendamentos where barbearia_id = fub() and data between '2027-02-07' and '2027-02-09')
  and not exists(select 1 from ag_bloqueios where barbearia_id = fub() and data between '2027-02-07' and '2027-02-09')
  and not exists(select 1 from ag_fut_lotes) and funotif() = 0
  and not exists(select 1 from ag_clientes where barbearia_id = fub() and chave in (select fuch(n) from generate_series(32, 49) n))
  and coalesce(current_setting('ag.fut', true), '') = '');
insert into fur values ('p2', tt('fut_previa', fuarq() || fumapa()));
select chk('prévia com as escolhas do dono: profissional e serviços ligados à mão passam a entrar',
  fuok('p2') and fuc('p2','ag','entram') = 10 and fuc('p2','ag','sem_servico') = 0 and fuc('p2','ag','sem_profissional') = 0
  and fuc('p2','bl','entram') = 2 and fuc('p2','bl','sem_profissional') = 0
  and (fuv('p2')->'profissionais'->'Fulano Novo'->>'id')::uuid = fubarb('Rangel'), fuv('p2')->'ag');
insert into fur values ('p3', tt('fut_previa', fuarq() || jsonb_build_object('mapa_prof', jsonb_build_object('Fulano Novo', 'pular', 'RANGEL', 'pular'), 'com_bloqueios', false)));
select chk('prévia: "não trazer este profissional" pula os horários dele; sem os bloqueios, nenhum entra',
  fuc('p3','ag','pulados') = 3 and fuc('p3','ag','sem_profissional') = 0 and fuc('p3','ag','entram') = 6
  and fuc('p3','bl','entram') = 0 and fuc('p3','bl','pulados') = 6, jsonb_build_object('ag', fuv('p3')->'ag', 'bl', fuv('p3')->'bl'));
insert into fur values ('p4', tt('fut_previa', jsonb_build_object('agendamentos',
  (select jsonb_agg(fua('G' || g, '2027-02-08', '09:00', null, 'Saulo', 40, array['Barba'])) from generate_series(1, 401) g))));
select chk('pedaço grande demais é recusado', not fuok('p4') and fuv('p4')->>'motivo' = 'pedaco_grande', fuv('p4'));
insert into fur values ('p5', tt('fut_previa', '{"agendamentos": "x"}'));
select chk('arquivo com formato errado é recusado', not fuok('p5') and fuv('p5')->>'motivo' = 'arquivo', fuv('p5'));

-- ---------------------------------------------------------------- 2. importar (com o WhatsApp e o app ligados, para provar o silêncio)
update ag_wa_config set ligado = true, modo_teste = false, confirmacao = true, lembrete_vespera = true, lembrete_min = 120 where barbearia_id = fub();
update ag_config set cliente_area = true where barbearia_id = fub();
update ag_app_config set modo = 'todos', avisar_marcado = true where barbearia_id = fub();
-- o cliente 32 tem o app com os avisos ligados
insert into fur values ('s32', to_jsonb(ag_app_inscrever(fub(), ag_cli_sessao_nova(fub(), fuch(32), 'codigo'),
  'https://fcm.googleapis.com/fcm/send/teste-fut-32', 'B' || left(repeat(md5('kfut32'), 3), 86), left(md5('authfut32'), 22), 'Android · Chrome (app)', false)));
select chk('preparo: o cliente 32 tem o app', ag_app_tem(fub(), fuch(32)), fuv('s32'));
insert into fur values ('i1', tt('fut_importar', fuarq() || fumapa()));
select chk('importar: os mesmos números da prévia',
  fuok('i1') and fulote() is not null and fuc('i1','ag','entram') = 10 and fuc('i1','ag','ocupado') = 1
  and fuc('i1','ag','passados') = 1 and fuc('i1','ag','invalidos') = 1 and fuc('i1','ag','ja_importados') = 1
  and fuc('i1','bl','entram') = 2 and fuc('i1','bl','fechado') = 2, jsonb_build_object('ag', fuv('i1')->'ag', 'bl', fuv('i1')->'bl'));
select chk('importar: 10 horários e 2 bloqueios no lote, marcados como vindos do Agenda Serviço e editáveis',
  (select count(*) = 10 and bool_and(a.origem = 'agenda_servico' and a.status = 'confirmado' and a.imp_mes_id is null
                                      and a.as_id is not null and a.atualizado_em = a.criado_em)
     from ag_agendamentos a where a.fut_lote = fulote())
  and (select count(*) = 2 from ag_bloqueios q where q.fut_lote = fulote())
  and (select l.arquivo = 'teste-futuros.json' and l.de = '2027-02-07' and l.ate = '2027-02-09' and l.desfeito_em is null
              and (l.resumo->'ag'->>'entram')::int = 10 and (l.resumo->'bl'->>'entram')::int = 2
         from ag_fut_lotes l where l.id = fulote()));
select chk('A1: nome com hífen casou; fim pela agenda de lá; preço e duração do sistema novo; cliente criado',
  (select a.barbeiro_id = fubarb('Saulo') and a.inicio = '09:00' and a.fim = '09:45' and a.duracao_min = 45 and not a.is_clube
          and not a.encaixe and a.cliente_nome = 'Cliente Futuro 32' and a.cliente_chave = fuch(32) from fuag('A1') a)
  and (select count(*) = 1 and min(s.nome) = 'Corte de cabelo' and min(s.preco) = 40 and min(s.tipo) = 'principal'
         from ag_agendamento_servicos s where s.agendamento_id = (fuag('A1')).id)
  and exists(select 1 from ag_clientes c where c.barbearia_id = fub() and c.chave = fuch(32)));
select chk('A2: serviço do clube sem plano entra como clube (o dono confere depois)',
  (select a.is_clube and a.fim = '10:45' and not a.encaixe from fuag('A2') a)
  and (select bool_and(s.is_clube and s.preco = 0) from ag_agendamento_servicos s where s.agendamento_id = (fuag('A2')).id));
select chk('A3: dois serviços (principal + adicional), na ordem; a hora da próxima linha de lá vira o fim',
  (select a.fim = '11:45' and a.duracao_min = 60 from fuag('A3') a)
  and (select string_agg(s.nome || ':' || s.tipo, ',' order by s.tipo desc) = 'Corte de cabelo:principal,Sobrancelha:adicional'
         from ag_agendamento_servicos s where s.agendamento_id = (fuag('A3')).id));
select chk('A4 e A5: serviço e profissional ligados à mão pelo dono',
  (select a.barbeiro_id = fubarb('Rangel') from fuag('A4') a)
  and (select min(s.nome) = 'Corte infantil (0 a 5 anos)' from ag_agendamento_servicos s where s.agendamento_id = (fuag('A4')).id)
  and (select a.barbeiro_id = fubarb('Rangel') and a.inicio = '10:00' from fuag('A5') a));
select chk('A6 em cima de outro e A8 no domingo entram como encaixe; A7 (mesmo minuto de outro cliente) não entra',
  (select a.encaixe and a.inicio = '09:15' and a.fim = '10:00' from fuag('A6') a)
  and (select a.encaixe and a.data = '2027-02-07' from fuag('A8') a)
  and (fuag('A7')).id is null);
select chk('A11 sem telefone: entra com o nome, sem cadastro de cliente; segundos da hora são ignorados',
  (select a.cliente_telefone = '' and a.cliente_chave like 'as:%' and a.inicio = '14:00' and a.fim = '14:45' from fuag('A11') a)
  and not exists(select 1 from ag_clientes c where c.barbearia_id = fub() and c.nome = 'Sem Telefone Futuro'));
select chk('A13 (serviços não lidos, ligado à mão) usa o fim de lá; A14 com fim de lá absurdo usa a duração do sistema novo',
  (select a.inicio = '10:00' and a.fim = '11:30' and a.obs like 'Veio do Agenda Serviço com mais de um serviço%'
          and a.atualizado_em = a.criado_em from fuag('A13') a)
  and fuc('i1','ag','nao_lidos') = 1 and (fuag('A1')).obs is null
  and (select a.inicio = '15:00' and a.fim = '15:45' and a.barbeiro_id = fubarb('Rangel') from fuag('A14') a));
select chk('bloqueios: B1 e B6 entram com o nome; almoço, domingo, inválido e o já coberto não',
  (select count(*) = 1 from ag_bloqueios q where q.as_id = 'B1' and q.barbeiro_id = fubarb('Saulo') and q.inicio = '14:00' and q.fim = '15:00' and q.motivo = 'REUNIAO')
  and (select count(*) = 1 from ag_bloqueios q where q.as_id = 'B6' and q.barbeiro_id = fubarb('Rangel') and q.motivo = 'Curso')
  and not exists(select 1 from ag_bloqueios q where q.as_id in ('B2', 'B3', 'B4', 'B5')));
select chk('silêncio: nenhum aviso no painel, nenhuma confirmação no WhatsApp e nenhum aviso no app do cliente',
  funotif() = 0
  and not exists(select 1 from ag_wa_saida w where w.barbearia_id = fub() and w.tipo = 'confirmacao'
                    and w.ref_id in (select id from ag_agendamentos where fut_lote = fulote()))
  and not exists(select 1 from ag_app_fila f where f.barbearia_id = fub() and f.chave = fuch(32) and f.tipo = 'marcado')
  and coalesce(current_setting('ag.fut', true), '') = '',
  jsonb_build_object('notif', funotif()));
select chk('lembretes do WhatsApp seguem a chave do painel: com ele ligado, o horário importado ganha lembrete',
  exists(select 1 from ag_wa_saida w where w.barbearia_id = fub() and w.ref_id = (fuag('A1')).id
            and w.tipo in ('lembrete_dia', 'lembrete_vespera') and w.status = 'pendente')
  and not exists(select 1 from ag_wa_saida w where w.ref_id = (fuag('A11')).id));
-- um horário marcado no painel, do jeito normal, continua avisando
insert into fur values ('n1', tt('agendar', jsonb_build_object('barbeiro_id', fubarb('Rangel'), 'data', '2027-02-09', 'inicio', '13:30',
  'servicos', jsonb_build_array(fuserv('Barba')), 'cliente_nome', 'Cliente Futuro 32', 'cliente_telefone', futel(32), 'atraso_ok', true)));
select chk('fora da importação tudo avisa como antes (painel, confirmação no WhatsApp e app do cliente)',
  fuok('n1') and funotif() = 1
  and exists(select 1 from ag_wa_saida w where w.barbearia_id = fub() and w.tipo = 'confirmacao'
               and w.ref_id = coalesce((fuv('n1')->'criados'->0->>'id')::uuid, (fuv('n1')->>'id')::uuid))
  and exists(select 1 from ag_app_fila f where f.barbearia_id = fub() and f.chave = fuch(32) and f.tipo = 'marcado'),
  jsonb_build_object('n1', fuv('n1'), 'notif', funotif()));

-- ---------------------------------------------------------------- 3. importar de novo não duplica
insert into fur values ('i2', tt('fut_importar', fuarq() || fumapa()));
select chk('o mesmo arquivo de novo: tudo já está lá, nada entra em dobro',
  fuok('i2') and fuc('i2','ag','entram') = 0 and fuc('i2','ag','ja_importados') = 11 and fuc('i2','ag','ocupado') = 1
  and fuc('i2','bl','entram') = 0 and fuc('i2','bl','ja') = 3
  and (select count(*) = 10 from ag_agendamentos a where a.barbearia_id = fub() and a.as_id is not null)
  and (select count(*) = 0 from ag_agendamentos a where a.fut_lote = (fuv('i2')->>'lote')::uuid),
  jsonb_build_object('ag', fuv('i2')->'ag', 'bl', fuv('i2')->'bl'));
insert into fur values ('l1', tt('fut_lotes'));
select chk('lista das importações: 2 lotes, o primeiro com 10 horários na agenda e 2 bloqueios',
  fuok('l1') and jsonb_array_length(fuv('l1')->'lotes') = 2
  and (select (x->>'agendamentos')::int = 10 and (x->>'na_agenda')::int = 10 and (x->>'bloqueios')::int = 2
              and x->>'primeiro' = '2027-02-07' and x->>'ultimo' = '2027-02-09'
         from jsonb_array_elements(fuv('l1')->'lotes') x where (x->>'id')::uuid = fulote())
  and (fuv('l1')->>'futuros_as')::int = 10, fuv('l1')->'lotes'->0);

-- ---------------------------------------------------------------- 4. desfazer: sai só o que ninguém mexeu
insert into fur values ('m1', tt('status', jsonb_build_object('id', (fuag('A2')).id, 'status', 'cancelado')));
insert into fur values ('m2', tt('remarcar', jsonb_build_object('id', (fuag('A3')).id, 'data', '2027-02-09', 'inicio', '16:00')));
insert into fur values ('m3', tt('comanda_salvar', jsonb_build_object('id', (fuag('A5')).id, 'obs', 'cliente pediu máquina 2')));
select chk('preparo: um desmarcado, um remarcado e um com observação na comanda',
  fuok('m1') and fuok('m2') and fuok('m3') and (fuag('A2')).status = 'cancelado' and (fuag('A3')).remarcacoes = 1
  and (fuag('A5')).atualizado_em > (fuag('A5')).criado_em, jsonb_build_object('m1', fuv('m1'), 'm2', fuv('m2'), 'm3', fuv('m3')));
create temp table fun1 as select count(*) n from ag_notificacoes;
create temp table fucanc as select (select count(*) from ag_agendamentos where barbearia_id = fub() and status = 'cancelado') n;
insert into fur values ('d1', tt('fut_desfazer', jsonb_build_object('lote', fulote())));
select chk('desfazer: saem os 7 em que ninguém mexeu e os 2 bloqueios; ficam os 3 mexidos',
  fuok('d1') and (fuv('d1')->>'tirados')::int = 7 and (fuv('d1')->>'ficaram')::int = 3 and (fuv('d1')->>'bloqueios')::int = 2
  and (select count(*) = 3 from ag_agendamentos a where a.fut_lote = fulote())
  and (fuag('A2')).id is not null and (fuag('A3')).id is not null and (fuag('A5')).id is not null and (fuag('A1')).id is null
  and not exists(select 1 from ag_bloqueios q where q.fut_lote = fulote())
  and (select l.desfeito_em is not null and (l.resumo->>'tirados')::int = 7 from ag_fut_lotes l where l.id = fulote()), fuv('d1'));
select chk('desfazer em silêncio: nenhum aviso de horário liberado, nenhum cancelamento contado, lembretes pendentes anulados',
  (select count(*) from ag_notificacoes) = (select n from fun1)
  and (select count(*) from ag_agendamentos where barbearia_id = fub() and status = 'cancelado') = (select n from fucanc)
  and not exists(select 1 from ag_wa_saida w where w.barbearia_id = fub() and w.status = 'pendente'
                   and w.ref_id is not null and w.tipo like 'lembrete%'
                   and not exists(select 1 from ag_agendamentos a where a.id = w.ref_id))
  and not exists(select 1 from ag_app_fila f where f.barbearia_id = fub() and f.tipo = 'vaga' and f.criado_em > now() - interval '5 minutes'));
insert into fur values ('d2', tt('fut_desfazer', jsonb_build_object('lote', gen_random_uuid())));
insert into fur values ('d3', tt('fut_importar', fuarq() || jsonb_build_object('lote', fulote())));
select chk('lote que não existe e lote já desfeito são recusados',
  not fuok('d2') and fuv('d2')->>'motivo' = 'lote' and not fuok('d3') and fuv('d3')->>'motivo' = 'lote',
  jsonb_build_object('d2', fuv('d2'), 'd3', fuv('d3')));
insert into fur values ('i3', tt('fut_importar', fuarq() || fumapa()));
select chk('depois de desfazer, o arquivo novo traz de volta os 7 que saíram; os 3 mexidos não voltam em dobro',
  fuok('i3') and fuc('i3','ag','entram') = 7 and fuc('i3','ag','ja_importados') = 4 and fuc('i3','bl','entram') = 2
  and (select count(*) = 10 from ag_agendamentos a where a.barbearia_id = fub() and a.as_id is not null)
  and (fuag('A2')).status = 'cancelado' and (fuag('A3')).data = '2027-02-09',
  jsonb_build_object('ag', fuv('i3')->'ag', 'bl', fuv('i3')->'bl'));
insert into fur values ('i4', tt('fut_importar', jsonb_build_object('lote', fuv('i3')->>'lote', 'agendamentos',
  jsonb_build_array(fua('A20', '2027-02-09', '17:00', '17:45', 'Saulo', 42, array['Barba'])))));
select chk('o segundo pedaço do arquivo entra no mesmo lote e soma no resumo',
  fuok('i4') and fuv('i4')->>'lote' = fuv('i3')->>'lote' and fuc('i4','ag','entram') = 1
  and (select (l.resumo->'ag'->>'entram')::int = 8 and (l.resumo->'ag'->>'total')::int = 15 from ag_fut_lotes l where l.id = (fuv('i3')->>'lote')::uuid),
  (select l.resumo from ag_fut_lotes l where l.id = (fuv('i3')->>'lote')::uuid));

-- ---------------------------------------------------------------- 5. ajustes da revisão
-- quarta 17/02 e quinta 18/02/2027 (dias que nenhum outro teste usa). Barba = 45 min; "(não lido)" ligado à mão a Corte de cabelo (45 min).
create or replace function fuarq2() returns jsonb language sql as $$
  select jsonb_build_object('arquivo', 'teste-futuros-2.json', 'de', '2027-02-17', 'ate', '2027-02-18',
    'mapa_serv', jsonb_build_object('(não lido)', fuserv('Corte de cabelo')),
    'agendamentos', jsonb_build_array(
      fua('R1',  '2027-02-17', '09:00', '09:15', 'Davi', 43, array['Barba']),       -- a linha seguinte de lá vem 15 min depois (encaixe no meio)
      fua('R2',  '2027-02-17', '10:00', '10:30', 'Davi', 44, array['Barba']),       -- 15 min a menos que aqui: vale o de lá
      fua('R3',  '2027-02-17', '11:00', '12:15', 'Davi', 45, array['Barba']),       -- 30 min a mais que aqui: vale o de lá
      fua('R4',  '2027-02-17', '13:00', '14:30', 'Davi', 46, array['Barba']),       -- 45 min a mais: vale a duração daqui
      fua('R5',  '2027-02-17', '15:00', '15:30', 'Davi', 47, array[]::text[]),      -- não lido, 30 min: nunca menor que o serviço escolhido
      fua('R6',  '2027-02-17', '16:00', '18:00', 'Davi', 48, array[]::text[]),      -- não lido, 2 h: vale o de lá
      fua('R7',  '2027-02-17', '09:00', '14:00', 'Gustavo', 49, array[]::text[]),   -- não lido, 5 h: no máximo 3 h
      fua('R8',  '2027-02-17', '09:00', '09:45', 'Davi', 49, array['Barba']),       -- mesmo minuto do R1, outro cliente: fica de fora
      fua('R9',  '2027-02-17', '10:00', '10:45', 'Ryan', 49, array['Barba']),       -- profissional desativado aqui
      fua('R10', '2027-02-17', '11:00', '11:45', 'Rael', null, array['Corte Desconhecido'])),  -- sem telefone e sem serviço: não entra
    'bloqueios', jsonb_build_array(
      fubl('BX', '2027-02-17', '14:00', '15:00', 'Rael', 'Curso'),                  -- o mesmo número de bloqueio em dois dias
      fubl('BX', '2027-02-18', '14:00', '15:00', 'Rael', 'Curso'))) $$;
select chk('os dias dos ajustes começam vazios (17 e 18/02)',
  not exists(select 1 from ag_agendamentos where barbearia_id = fub() and data between '2027-02-17' and '2027-02-18')
  and not exists(select 1 from ag_bloqueios where barbearia_id = fub() and data between '2027-02-17' and '2027-02-18'));
update ag_barbeiros set ativo = false where id = fubarb('Ryan');
insert into fur values ('r1', tt('fut_previa', fuarq2()));
insert into fur values ('r2', tt('fut_previa', fuarq2() || jsonb_build_object('mapa_prof', jsonb_build_object('Ryan', fubarb('Ryan')))));
update ag_barbeiros set ativo = true where id = fubarb('Ryan');
select chk('profissional desativado não casa sozinho pelo nome; se o dono escolher, entra',
  fuok('r1') and fuc('r1','ag','sem_profissional') = 1 and fuv('r1')->'profissionais'->'Ryan'->>'id' is null and fuc('r1','ag','entram') = 7
  and fuok('r2') and fuc('r2','ag','sem_profissional') = 0 and fuc('r2','ag','entram') = 8,
  jsonb_build_object('r1', fuv('r1')->'ag', 'r2', fuv('r2')->'ag', 'p', fuv('r1')->'profissionais'));
select chk('"sem telefone" só conta quem entra; o que ficou de fora (mesmo minuto de outro cliente) vem na lista à parte',
  fuc('r1','ag','sem_servico') = 1 and fuc('r1','ag','sem_telefone') = 0 and fuc('r1','ag','ocupado') = 1
  and jsonb_array_length(fuv('r1')->'fora') = 1
  and (select count(*) from jsonb_array_elements(fuv('r1')->'fora') x where x->>'t' = 'ocupado' and x->>'prof' = 'Davi'
         and x->>'hora' = '09:00' and x->>'cliente' = 'Cliente Futuro 49') = 1,
  jsonb_build_object('ag', fuv('r1')->'ag', 'fora', fuv('r1')->'fora'));
select chk('o mesmo número de bloqueio em dois dias: a prévia conta os dois',
  fuc('r1','bl','total') = 2 and fuc('r1','bl','entram') = 2, fuv('r1')->'bl');
insert into fur values ('i5', tt('fut_importar', fuarq2()));
select chk('o mesmo número de bloqueio em dois dias vira um bloqueio em cada dia',
  fuok('i5') and fuc('i5','bl','entram') = 2
  and (select count(*) = 2 and count(distinct q.data) = 2 from ag_bloqueios q
        where q.barbearia_id = fub() and q.as_id = 'BX' and q.barbeiro_id = fubarb('Rael') and q.inicio = '14:00' and q.fim = '15:00'),
  fuv('i5')->'bl');
select chk('fim do horário: a linha seguinte de lá só vale perto da duração daqui (15 min a menos, 30 a mais)',
  (select a.fim = '09:45' from fuag('R1') a) and (select a.fim = '10:30' from fuag('R2') a)
  and (select a.fim = '12:15' from fuag('R3') a) and (select a.fim = '13:45' from fuag('R4') a),
  (select jsonb_object_agg(a.as_id, a.fim) from ag_agendamentos a where a.barbearia_id = fub() and a.as_id in ('R1','R2','R3','R4')));
select chk('serviços não lidos: nunca menor que o serviço escolhido, vale a linha seguinte de lá, no máximo 3 horas',
  (select a.fim = '15:45' from fuag('R5') a) and (select a.fim = '18:00' from fuag('R6') a)
  and (select a.inicio = '09:00' and a.fim = '12:00' and a.barbeiro_id = fubarb('Gustavo') from fuag('R7') a)
  and fuc('i5','ag','nao_lidos') = 3 and (fuag('R8')).id is null and (fuag('R9')).barbeiro_id = fubarb('Ryan'),
  (select jsonb_object_agg(a.as_id, a.fim) from ag_agendamentos a where a.barbearia_id = fub() and a.as_id in ('R5','R6','R7')));
-- desfazer em partes: 12 horários no lote, 10 por chamada
insert into fur values ('i6', tt('fut_importar', jsonb_build_object('lote', fuv('i5')->>'lote', 'agendamentos',
  (select jsonb_agg(fua('U' || g, '2027-02-18', to_char(time '09:00' + g * interval '45 minutes', 'HH24:MI'), null, 'Gustavo', null, array['Barba']))
     from generate_series(0, 3) g))));
insert into fur values ('d4', tt('fut_desfazer', jsonb_build_object('lote', fuv('i5')->>'lote', 'limite', 10)));
select chk('desfazer em partes: a primeira chamada tira 10, avisa que resta e deixa o lote aberto, com os bloqueios',
  fuok('i6') and fuc('i6','ag','entram') = 4 and fuc('i6','ag','sem_telefone') = 4
  and fuok('d4') and (fuv('d4')->>'resta')::boolean and (fuv('d4')->>'tirados')::int = 10
  and (select count(*) = 2 from ag_agendamentos a where a.fut_lote = (fuv('i5')->>'lote')::uuid)
  and (select count(*) = 2 from ag_bloqueios q where q.fut_lote = (fuv('i5')->>'lote')::uuid)
  and (select l.desfeito_em is null from ag_fut_lotes l where l.id = (fuv('i5')->>'lote')::uuid),
  jsonb_build_object('i6', fuv('i6')->'ag', 'd4', fuv('d4')));
insert into fur values ('d5', tt('fut_desfazer', jsonb_build_object('lote', fuv('i5')->>'lote', 'limite', 10)));
select chk('desfazer em partes: a segunda chamada termina, soma os 12 e tira os 2 bloqueios',
  fuok('d5') and not (fuv('d5') ? 'resta') and (fuv('d5')->>'tirados')::int = 12 and (fuv('d5')->>'ficaram')::int = 0
  and (fuv('d5')->>'bloqueios')::int = 2
  and not exists(select 1 from ag_agendamentos a where a.fut_lote = (fuv('i5')->>'lote')::uuid)
  and not exists(select 1 from ag_bloqueios q where q.as_id = 'BX')
  and (select l.desfeito_em is not null and (l.resumo->>'tirados')::int = 12 from ag_fut_lotes l where l.id = (fuv('i5')->>'lote')::uuid),
  fuv('d5'));

-- ---------------------------------------------------------------- limpeza
create temp table fu_ch as select fuch(n) ch from generate_series(32, 49) n;
create temp table fu_ag as select id from ag_agendamentos where barbearia_id = fub()
  and (as_id is not null or cliente_chave in (select ch from fu_ch) or data between '2027-02-07' and '2027-02-09');
delete from ag_wa_saida where barbearia_id = fub() and (ref_id in (select id from fu_ag) or chave in (select ch from fu_ch));
delete from ag_app_fila where barbearia_id = fub() and (ref_id in (select id from fu_ag) or chave in (select ch from fu_ch));
delete from ag_app_inscricoes where barbearia_id = fub() and chave in (select ch from fu_ch);
delete from ag_cli_sessoes where barbearia_id = fub() and chave in (select ch from fu_ch);
delete from ag_notificacoes where barbearia_id = fub() and (ref_id in (select id from fu_ag) or data between '2027-02-07' and '2027-02-09');
delete from ag_agendamento_servicos where agendamento_id in (select id from fu_ag);
delete from ag_agendamentos where id in (select id from fu_ag);
delete from ag_bloqueios where barbearia_id = fub() and (data between '2027-02-07' and '2027-02-09' or as_id is not null);
delete from ag_notificacoes where barbearia_id = fub() and data between '2027-02-07' and '2027-02-09';
delete from ag_clientes where barbearia_id = fub() and chave in (select ch from fu_ch);
delete from ag_fut_lotes;
delete from ag_wa_config;
insert into ag_wa_config select * from fuwa0;
delete from ag_app_config;
insert into ag_app_config select * from fuapp0;
update ag_config c set cliente_area = o.cliente_area from fucli0 o where c.barbearia_id = o.barbearia_id;
select chk('limpeza: nada dos clientes de mentira ficou e os ajustes voltaram como estavam',
  not exists(select 1 from ag_agendamentos where barbearia_id = fub() and (as_id is not null or fut_lote is not null
                 or cliente_chave in (select ch from fu_ch) or data between '2027-02-07' and '2027-02-09'))
  and not exists(select 1 from ag_bloqueios where barbearia_id = fub() and (as_id is not null or fut_lote is not null))
  and not exists(select 1 from ag_fut_lotes) and not exists(select 1 from ag_clientes where chave in (select ch from fu_ch))
  and not exists(select 1 from ag_app_inscricoes where chave in (select ch from fu_ch))
  and not exists(select 1 from ag_wa_saida where chave in (select ch from fu_ch))
  and (select w.ligado is not distinct from o.ligado and w.confirmacao is not distinct from o.confirmacao
         from ag_wa_config w join fuwa0 o on o.barbearia_id = w.barbearia_id where w.barbearia_id = fub())
  and (select a.modo is not distinct from o.modo from ag_app_config a join fuapp0 o on o.barbearia_id = a.barbearia_id where a.barbearia_id = fub()));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
