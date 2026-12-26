\set QUIET on
-- ===== Tempo da comanda na agenda + cancelar a cobrança e encerrar o plano (041) =====
-- Roda depois de teste_cortesia.sql, com a 041 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Horários numa quarta-feira daqui a 15 semanas (longe dos outros testes), com o Saulo e o Gustavo
-- (08:30-12:00 e 13:30-19:00). Telefones de mentira 35999990566 a 35999990575.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create or replace function tp_dia() returns date language sql as
$$ select ag_hoje() + 105 + ((3 - extract(dow from ag_hoje() + 105)::int + 7) % 7) $$;
create temp table tp_v(k text primary key, id uuid);
create temp table tp_r(k text primary key, v jsonb);
create or replace function tpb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function tp(p text) returns uuid language sql as $$ select id from tp_v where k = p $$;
create or replace function tpr(p text) returns jsonb language sql as $$ select v from tp_r where k = p $$;
create or replace function tp_ok(k text) returns boolean language sql as $$ select coalesce((tpr(k)->>'ok')::boolean, false) $$;
create or replace function tp_mot(k text) returns text language sql as $$ select tpr(k)->>'motivo' $$;
create or replace function tp_tel(n int) returns text language sql as $$ select '359999905' || n::text $$;
create or replace function tp_ag(p_nome text, n int, p_barb text, p_ini text, p_serv text[]) returns uuid language sql as
$$ select (tt('agendar', jsonb_build_object('barbeiro_id', bid(p_barb), 'data', tp_dia(), 'inicio', p_ini,
     'servicos', (select jsonb_agg(sid(x)) from unnest(p_serv) x), 'cliente_nome', p_nome, 'cliente_telefone', tp_tel(n),
     'atraso_ok', true))->'criados'->0->>'id')::uuid $$;
create or replace function tp_s(p_id uuid, d jsonb) returns jsonb language sql as
$$ select tt('comanda_salvar', jsonb_build_object('id', p_id) || d) $$;
create or replace function tp_a(p_id uuid) returns ag_agendamentos language sql as $$ select * from ag_agendamentos where id = p_id $$;
create or replace function tp_ids(p text[]) returns jsonb language sql as $$ select jsonb_agg(sid(x)) from unnest(p) x $$;
-- "09:00-09:45 45 manual|auto" do horário
create or replace function tp_t(k text) returns text language sql as
$$ select to_char(a.inicio, 'HH24:MI') || '-' || to_char(a.fim, 'HH24:MI') || ' ' || a.duracao_min || ' ' ||
          case when a.tempo_manual then 'manual' else 'auto' end from ag_agendamentos a where a.id = tp(k) $$;
-- o horário como o painel recebe na agenda do dia
create or replace function tp_dia_item(k text) returns jsonb language sql as
$$ select x from jsonb_array_elements(tt('dia', jsonb_build_object('data', tp_dia()))->'agendamentos') x where x->>'id' = tp(k)::text $$;
-- tempo da Barba com o Saulo (o serviço que entra e sai no teste) e hora de término a partir do início
create or replace function tp_x() returns int language sql as $$ select ag_dur(bid('Saulo'), sid('Barba')) $$;
create or replace function tp_fim(p_ini text, p_min int) returns text language sql as $$ select to_char(p_ini::time + make_interval(mins => p_min), 'HH24:MI') $$;
-- avisos existentes (WhatsApp, app e painel), para conferir que nada sai
create or replace function tp_avisos() returns jsonb language sql as
$$ select jsonb_build_object('wa', (select count(*) from ag_wa_saida), 'app', (select count(*) from ag_app_fila),
     'painel', (select count(*) from ag_notificacoes)) $$;
-- clube
create or replace function tp_ch(n int) returns text language sql as $$ select ag_chave(tp_tel(n)) $$;
create or replace function tp_pl() returns uuid language sql as
$$ select id from ag_planos where barbearia_id = tpb() and ativo and preco > 0 order by preco, nome limit 1 $$;
create or replace function tp_ass(n int) returns ag_assinantes language sql as
$$ select * from ag_assinantes where barbearia_id = tpb() and telefone_chave = tp_ch(n) $$;
create or replace function tp_cob(n int) returns jsonb language sql as
$$ select coalesce(jsonb_object_agg(q.status, q.n), '{}'::jsonb)
     from (select c.status, count(*) n from ag_cob_ciclos(tpb(), ag_hoje() - 400, ag_hoje() + 62, tp_ch(n)) c group by c.status) q $$;
create or replace function tp_novo_ass(n int) returns jsonb language sql as
$$ select tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Encerrar Teste ' || n, 'telefone', tp_tel(n),
     'plano_id', tp_pl(), 'cobranca', 'manual', 'desde', '2026-10-10', 'recorrencia', 'mensal', 'status', 'ativo')) $$;

create temp table tpcfg0 as select atraso_carencia from ag_config where barbearia_id = tpb();
create temp table tp_n0 as select (select coalesce(max(id), 0) from ag_notificacoes) n, (select coalesce(max(id), 0) from ag_wa_saida) w,
  (select coalesce(max(id), 0) from ag_app_fila) a;
update ag_config set atraso_carencia = 0 where barbearia_id = tpb();

-- ---------------------------------------------------------------- 0. preparação
select chk('a 041 criou a coluna tempo_manual e nenhum horário nasce ajustado',
  exists(select 1 from information_schema.columns where table_name = 'ag_agendamentos' and column_name = 'tempo_manual')
  and not exists(select 1 from ag_agendamentos where tempo_manual));
insert into tp_v values ('a1', tp_ag('Tempo Um', 66, 'Saulo', '09:00', array['Corte de cabelo']));
insert into tp_v values ('a2', tp_ag('Tempo Dois', 67, 'Saulo', '10:00', array['Corte de cabelo']));
insert into tp_v values ('a3', tp_ag('Tempo Fim do Dia', 68, 'Saulo', '18:15', array['Corte de cabelo']));
insert into tp_v values ('a4', tp_ag('Tempo Antes do Bloqueio', 69, 'Saulo', '15:15', array['Corte de cabelo']));
insert into tp_v values ('a5', tp_ag('Tempo Livre', 70, 'Saulo', '13:30', array['Corte de cabelo']));
insert into tp_r values ('bloq', tt('bloquear', jsonb_build_object('barbeiro_id', bid('Saulo'), 'data', tp_dia(), 'inicio', '16:00',
  'fim', '17:00', 'motivo', 'Reunião')));
create temp table tp_av0 as select tp_avisos() v;
select chk('preparação: 5 horários de 45 min e um bloqueio às 16:00', not exists(select 1 from tp_v where id is null) and tp_ok('bloq')
  and tp_t('a1') = '09:00-09:45 45 auto' and tp_t('a2') = '10:00-10:45 45 auto' and tp_t('a3') = '18:15-19:00 45 auto'
  and tp_t('a4') = '15:15-16:00 45 auto' and tp_t('a5') = '13:30-14:15 45 auto'
  and (tp_dia_item('a1')->>'tempo_manual') = 'false', jsonb_build_object('a1', tp_t('a1'), 'r', tpr('bloq')));

-- ---------------------------------------------------------------- 1. diminuir e aumentar
insert into tp_r values ('t1', tp_s(tp('a1'), '{"tempo_min":30}'));
select chk('diminuir para 30 min: termina 09:30 e fica marcado como ajustado',
  tp_ok('t1') and tp_t('a1') = '09:00-09:30 30 manual' and tpr('t1')->>'fim' = '09:30' and (tpr('t1')->>'tempo_min')::int = 30
  and (tpr('t1')->>'tempo_manual')::boolean and not (tp_a(tp('a1'))).encaixe, jsonb_build_object('t', tp_t('a1'), 'r', tpr('t1')));
select chk('mudar o tempo não manda mensagem nem aviso a ninguém (WhatsApp, app e painel)', tp_avisos() = (select v from tp_av0),
  jsonb_build_object('antes', (select v from tp_av0), 'depois', tp_avisos()));
select chk('a agenda do dia devolve o tempo ajustado, e o tempo de cada serviço não muda',
  (tp_dia_item('a1')->>'tempo_manual')::boolean and (tp_dia_item('a1')->>'duracao_min')::int = 30 and tp_dia_item('a1')->>'fim' = '09:30'
  and (select sum(duracao_min) from ag_agendamento_servicos where agendamento_id = tp('a1')) = 45, tp_dia_item('a1'));
insert into tp_r values ('t2', tp_s(tp('a1'), '{"tempo_min":60}'));
select chk('aumentar até encostar no próximo (10:00) passa sem encaixe',
  tp_ok('t2') and tp_t('a1') = '09:00-10:00 60 manual' and not (tp_a(tp('a1'))).encaixe, jsonb_build_object('t', tp_t('a1'), 'r', tpr('t2')));
insert into tp_r values ('t3', tp_s(tp('a1'), '{"tempo_min":75}'));
select chk('aumentar por cima do próximo horário não salva', tp_mot('t3') = 'ocupado' and tp_t('a1') = '09:00-10:00 60 manual',
  jsonb_build_object('t', tp_t('a1'), 'r', tpr('t3')));
insert into tp_r values ('t4', tp_s(tp('a1'), '{"tempo_min":75,"encaixe":true}'));
select chk('com encaixe, passa por cima e fica como encaixe',
  tp_ok('t4') and tp_t('a1') = '09:00-10:15 75 manual' and (tp_a(tp('a1'))).encaixe and (tpr('t4')->>'encaixe')::boolean,
  jsonb_build_object('t', tp_t('a1'), 'r', tpr('t4')));
insert into tp_r values ('t5', tp_s(tp('a1'), '{"tempo_min":null}'));
select chk('vazio: volta ao tempo dos serviços e deixa de ser ajustado',
  tp_ok('t5') and tp_t('a1') = '09:00-09:45 45 auto' and not (tpr('t5')->>'tempo_manual')::boolean,
  jsonb_build_object('t', tp_t('a1'), 'r', tpr('t5')));
insert into tp_r values ('t6', tp_s(tp('a1'), '{"tempo_min":null}'));
insert into tp_r values ('t7', tp_s(tp('a1'), '{"tempo_min":45}'));
select chk('pedir o que já está (vazio no automático, ou o mesmo número) não muda nada',
  tp_ok('t6') and tpr('t6')->>'mudou' = 'false' and tp_ok('t7') and tpr('t7')->>'mudou' = 'false' and tp_t('a1') = '09:00-09:45 45 auto',
  jsonb_build_object('t6', tpr('t6'), 't7', tpr('t7')));
insert into tp_r values ('t8', tp_s(tp('a5'), '{"tempo_min":20}'));
insert into tp_r values ('t9', tp_s(tp('a5'), '{"tempo_min":45}'));
select chk('digitar o próprio tempo dos serviços desfaz o ajuste',
  tp_ok('t8') and tp_ok('t9') and tp_t('a5') = '13:30-14:15 45 auto', jsonb_build_object('t', tp_t('a5'), 'r', tpr('t9')));

-- ---------------------------------------------------------------- 2. valores recusados
insert into tp_r values ('v1', tp_s(tp('a5'), '{"tempo_min":3}'));
insert into tp_r values ('v2', tp_s(tp('a5'), '{"tempo_min":22}'));
insert into tp_r values ('v3', tp_s(tp('a5'), '{"tempo_min":725}'));
insert into tp_r values ('v4', tp_s(tp('a5'), '{"tempo_min":"abc"}'));
insert into tp_r values ('v5', tp_s(tp('a5'), '{"tempo_min":-30}'));
insert into tp_r values ('v6', tp_s(tp('a5'), '{"tempo_min":30.5}'));
select chk('tempo menor que 5, fora de 5 em 5, maior que 12 horas, com letra, negativo ou quebrado não salva',
  tp_mot('v1') = 'tempo' and tp_mot('v2') = 'tempo' and tp_mot('v3') = 'tempo' and tp_mot('v4') = 'tempo'
  and tp_mot('v5') = 'tempo' and tp_mot('v6') = 'tempo' and tp_t('a5') = '13:30-14:15 45 auto',
  jsonb_build_object('t', tp_t('a5'), 'v1', tpr('v1'), 'v6', tpr('v6')));

-- ---------------------------------------------------------------- 3. fechamento e bloqueio
insert into tp_r values ('f1', tp_s(tp('a3'), '{"tempo_min":60}'));
select chk('passar do fechamento não salva', tp_mot('f1') = 'fora_expediente' and tp_t('a3') = '18:15-19:00 45 auto', tpr('f1'));
insert into tp_r values ('f2', tp_s(tp('a3'), '{"tempo_min":60,"encaixe":true}'));
select chk('com encaixe, passa do fechamento', tp_ok('f2') and tp_t('a3') = '18:15-19:15 60 manual' and (tp_a(tp('a3'))).encaixe,
  jsonb_build_object('t', tp_t('a3'), 'r', tpr('f2')));
insert into tp_r values ('f3', tp_s(tp('a4'), '{"tempo_min":60}'));
select chk('entrar no bloqueio não salva', tp_mot('f3') = 'bloqueado' and tp_t('a4') = '15:15-16:00 45 auto', tpr('f3'));
insert into tp_r values ('f4', tp_s(tp('a4'), '{"tempo_min":30}'));
select chk('diminuir nunca é conferido (15:15 às 15:45)', tp_ok('f4') and tp_t('a4') = '15:15-15:45 30 manual', tpr('f4'));

-- ---------------------------------------------------------------- 4. trocar serviços com o tempo ajustado
insert into tp_r values ('s0', tp_s(tp('a2'), '{"tempo_min":30}'));
select chk('site: ao remarcar, o tempo do horário ajustado é o ajustado (30); sem ajuste, é o dos serviços (45)',
  ag_cli_dur(tp('a2'), bid('Saulo')) = 30 and ag_cli_dur(tp('a2'), bid('Gustavo')) = 30 and ag_cli_dur(tp('a1'), bid('Saulo')) = 45
  and ag_cli_dur(gen_random_uuid(), bid('Saulo')) is null,
  jsonb_build_object('a2', ag_cli_dur(tp('a2'), bid('Saulo')), 'a1', ag_cli_dur(tp('a1'), bid('Saulo'))));
insert into tp_r values ('s1', tp_s(tp('a2'), jsonb_build_object('servicos', tp_ids(array['Corte de cabelo', 'Barba']))));
select chk('ajustado para 30 e entrou a barba: cresce o tempo da barba e continua ajustado',
  tp_x() between 10 and 60 and tp_ok('s0') and tp_ok('s1')
  and tp_t('a2') = '10:00-' || tp_fim('10:00', 30 + tp_x()) || ' ' || (30 + tp_x()) || ' manual' and (tpr('s1')->>'tempo_min')::int = 30 + tp_x(),
  jsonb_build_object('t', tp_t('a2'), 'barba', tp_x(), 'r', tpr('s1')));
insert into tp_r values ('s2', tp_s(tp('a2'), jsonb_build_object('servicos', tp_ids(array['Corte de cabelo']))));
select chk('tirou a barba: volta a 30, ainda ajustado', tp_ok('s2') and tp_t('a2') = '10:00-10:30 30 manual',
  jsonb_build_object('t', tp_t('a2'), 'r', tpr('s2')));
insert into tp_r values ('s3', tp_s(tp('a5'), jsonb_build_object('servicos', tp_ids(array['Corte de cabelo', 'Barba']))));
select chk('sem ajuste, trocar serviços continua como antes: a soma dos serviços',
  tp_ok('s3') and tp_t('a5') = '13:30-' || tp_fim('13:30', 45 + tp_x()) || ' ' || (45 + tp_x()) || ' auto' and not (tpr('s3')->>'tempo_manual')::boolean,
  jsonb_build_object('t', tp_t('a5'), 'r', tpr('s3')));

-- ---------------------------------------------------------------- 5. remarcar leva o tempo ajustado
insert into tp_r values ('r1', tt('remarcar', jsonb_build_object('id', tp('a2'), 'inicio', '11:00')));
select chk('remarcar para 11:00: o tempo ajustado (30) vai junto', tp_ok('r1') and tp_t('a2') = '11:00-11:30 30 manual',
  jsonb_build_object('t', tp_t('a2'), 'r', tpr('r1')));
insert into tp_r values ('r2', tt('remarcar', jsonb_build_object('id', tp('a2'), 'barbeiro_id', bid('Gustavo'), 'inicio', '14:00')));
select chk('trocar de profissional: o tempo ajustado continua 30',
  tp_ok('r2') and tp_t('a2') = '14:00-14:30 30 manual' and (tp_a(tp('a2'))).barbeiro_id = bid('Gustavo'),
  jsonb_build_object('t', tp_t('a2'), 'r', tpr('r2')));
insert into tp_r values ('r3', tt('remarcar', jsonb_build_object('id', tp('a1'), 'inicio', '08:30')));
select chk('sem ajuste, remarcar continua pelo tempo dos serviços (45)', tp_ok('r3') and tp_t('a1') = '08:30-09:15 45 auto',
  jsonb_build_object('t', tp_t('a1'), 'r', tpr('r3')));
insert into tp_r values ('r4', tp_s(tp('a2'), '{"tempo_min":null}'));
select chk('voltar ao tempo dos serviços no outro profissional: usa o tempo dele',
  tp_ok('r4') and (tp_a(tp('a2'))).duracao_min = ag_dur(bid('Gustavo'), sid('Corte de cabelo')) and not (tp_a(tp('a2'))).tempo_manual
  and ag_cli_dur(tp('a2'), bid('Gustavo')) = ag_dur(bid('Gustavo'), sid('Corte de cabelo')),
  jsonb_build_object('t', tp_t('a2'), 'r', tpr('r4')));

-- ---------------------------------------------------------------- 6. só na comanda em aberto
insert into tp_r values ('c0', tt('status', jsonb_build_object('id', tp('a4'), 'status', 'cancelado', 'por', 'barbearia')));
insert into tp_r values ('c1', tp_s(tp('a4'), '{"tempo_min":45}'));
select chk('horário cancelado: não deixa mudar o tempo', tp_ok('c0') and tp_mot('c1') = 'status', jsonb_build_object('c0', tpr('c0'), 'c1', tpr('c1')));

-- ---------------------------------------------------------------- 7. cancelar a cobrança e encerrar o plano
insert into tp_r values ('k0', tp_novo_ass(71));
insert into tp_r values ('k0b', tp_novo_ass(72));
insert into tp_r values ('k0c', tp_novo_ass(73));
select chk('3 assinantes manuais desde 10/10: cada um com 3 mensalidades vencidas e 2 a vencer',
  tp_ok('k0') and tp_ok('k0b') and tp_ok('k0c') and tp_cob(71) = '{"aberta": 2, "vencida": 3}'::jsonb and tp_cob(72) = tp_cob(71) and tp_cob(73) = tp_cob(71),
  jsonb_build_object('c', tp_cob(71), 'r', tpr('k0')));
insert into tp_r values ('k1', tt('cobranca_cancelar', jsonb_build_object('chave', tp_ch(71), 'competencia', '2026-12-01', 'encerrar', true)));
select chk('cancelar a de dezembro e encerrar: contrato encerrado hoje, essa cobrança cancelada, as a vencer somem e as 2 vencidas antigas continuam',
  tp_ok('k1') and (tpr('k1')->>'encerrado')::boolean and (tp_ass(71)).status = 'cancelado' and (tp_ass(71)).cancelado_em = ag_hoje()
  and tp_cob(71) = '{"vencida": 2, "cancelada": 1}'::jsonb, jsonb_build_object('c', tp_cob(71), 'a', (tp_ass(71)).status, 'r', tpr('k1')));
select chk('na lista de contratos ele aparece como encerrado',
  exists(select 1 from jsonb_array_elements(tt('assinantes', '{"status":"cancelado"}')->'itens') x where x->>'chave' = tp_ch(71)));
insert into tp_r values ('k2', tt('cobranca_cancelar', jsonb_build_object('chave', tp_ch(72), 'competencia', '2026-12-01')));
select chk('sem pedir para encerrar, continua como antes: só a cobrança é cancelada',
  tp_ok('k2') and not (tpr('k2')->>'encerrado')::boolean and (tp_ass(72)).status = 'ativo' and (tp_ass(72)).cancelado_em is null
  and tp_cob(72) = '{"aberta": 2, "vencida": 2, "cancelada": 1}'::jsonb, jsonb_build_object('c', tp_cob(72), 'r', tpr('k2')));
insert into tp_r values ('k3', tt('cobranca_cancelar', jsonb_build_object('chave', tp_ch(71), 'competencia', '2026-11-01', 'encerrar', true)));
select chk('contrato já encerrado: cancela a cobrança e diz que não encerrou de novo',
  tp_ok('k3') and not (tpr('k3')->>'encerrado')::boolean and (tp_ass(71)).cancelado_em = ag_hoje() and tp_cob(71) = '{"vencida": 1, "cancelada": 2}'::jsonb,
  jsonb_build_object('c', tp_cob(71), 'r', tpr('k3')));
insert into tp_r values ('k4', tt('cobranca_pagar', jsonb_build_object('chave', tp_ch(73), 'competencia', '2026-12-01', 'data', ag_hoje()::text, 'forma_nome', 'Pix')));
insert into tp_r values ('k5', tt('cobranca_cancelar', jsonb_build_object('chave', tp_ch(73), 'competencia', '2026-12-01', 'encerrar', true)));
select chk('cobrança já recebida: não cancela e o plano não é encerrado',
  tp_ok('k4') and tp_mot('k5') = 'ja_paga' and (tp_ass(73)).status = 'ativo' and (tp_ass(73)).cancelado_em is null,
  jsonb_build_object('k4', tpr('k4'), 'k5', tpr('k5'), 'c', tp_cob(73)));
insert into tp_r values ('k6', tt('assinante_salvar', jsonb_build_object('chave', tp_ch(71), 'nome', 'Encerrar Teste 71', 'telefone', tp_tel(71),
  'plano_id', tp_pl(), 'cobranca', 'manual', 'recorrencia', 'mensal', 'status', 'ativo')));
select chk('dá para reativar depois pelo contrato', tp_ok('k6') and (tp_ass(71)).status = 'ativo' and (tp_ass(71)).cancelado_em is null,
  jsonb_build_object('a', (tp_ass(71)).status, 'r', tpr('k6')));

-- ---------------------------------------------------------------- limpeza
create temp table tp_ch_l as select tp_ch(n) ch from generate_series(66, 75) n;
delete from ag_wa_saida where id > (select w from tp_n0);
delete from ag_app_fila where id > (select a from tp_n0);
delete from ag_notificacoes where id > (select n from tp_n0);
delete from ag_agendamentos where id in (select id from tp_v);
delete from ag_bloqueios where barbearia_id = tpb() and data = tp_dia() and barbeiro_id = bid('Saulo');
delete from ag_cobrancas where barbearia_id = tpb() and assinante_chave in (select ch from tp_ch_l);
delete from ag_clube_receb where barbearia_id = tpb() and assinante_chave in (select ch from tp_ch_l);
delete from ag_assinantes where barbearia_id = tpb() and telefone_chave in (select ch from tp_ch_l);
delete from ag_clientes where barbearia_id = tpb() and chave in (select ch from tp_ch_l);
update ag_config set atraso_carencia = (select atraso_carencia from tpcfg0) where barbearia_id = tpb();
select chk('limpeza: nada dos horários e assinantes de mentira ficou',
  not exists(select 1 from ag_agendamentos where data = tp_dia() and cliente_chave in (select ch from tp_ch_l))
  and not exists(select 1 from ag_assinantes where barbearia_id = tpb() and telefone_chave in (select ch from tp_ch_l))
  and not exists(select 1 from ag_cobrancas where barbearia_id = tpb() and assinante_chave in (select ch from tp_ch_l))
  and not exists(select 1 from ag_agendamentos where tempo_manual)
  and (select atraso_carencia from ag_config where barbearia_id = tpb()) = (select atraso_carencia from tpcfg0));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
