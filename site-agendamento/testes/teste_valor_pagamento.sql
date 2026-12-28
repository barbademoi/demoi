\set QUIET on
-- ===== Valor do clube pelo dia do pagamento, com as mensalidades do painel (049) =====
-- Roda depois de teste_horas_clube.sql, com a 049 aplicada logo antes.
-- Chave de mentira 35999990676 (só em recebimentos e cobranças; não vira assinante). Os meses "que vieram do
-- Agenda Serviço" ficam em 2019, longe de qualquer outro dado. Nada sai daqui.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table vpr(k text primary key, v jsonb);
create or replace function vpb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function vpv(p text) returns jsonb language sql as $$ select v from vpr where k = p $$;
create or replace function vpn(k text, c text) returns numeric language sql as $$ select coalesce((vpv(k)->>c)::numeric, 0) $$;
create or replace function vpch() returns text language sql as $$ select ag_chave('35999990676') $$;
create or replace function vppor(p text) returns jsonb language sql as
$$ select tt('config_salvar', jsonb_build_object('clube_valor_por', p)) $$;
create or replace function vppool(p_de date, p_ate date) returns jsonb language sql as
$$ select ag_clube_pool(vpb(), p_de, p_ate) $$;
create or replace function vprel(p_de date, p_ate date) returns jsonb language sql as
$$ select tt('relatorio', jsonb_build_object('de', p_de::text, 'ate', p_ate::text)) $$;
create or replace function vpuso(p_de date, p_ate date) returns jsonb language sql as
$$ select tt('clube_resumo', jsonb_build_object('de', p_de::text, 'ate', p_ate::text)) $$;
-- equipe que cuida do Clube sem ver o Relatório
create or replace function vpfil(p_de date, p_ate date) returns jsonb language sql as
$$ select ag_adm_filtrar(vpb(), '{"papel":"barbeiro","perms":{"clube":true}}'::jsonb, 'clube_resumo', '{}'::jsonb, vpuso(p_de, p_ate))->'uso' $$;
-- como os meses de 2019 se dividem na opção que estiver gravada
create or replace function vpdiv() returns jsonb language sql as
$$ select jsonb_build_object('base', ag_clube_base(vpb()), 'marco', ag_clube_mes_do_relatorio(vpb(), '2019-03-31'),
                             'junho', ag_clube_mes_do_relatorio(vpb(), '2019-06-18'),
                             'por', (select clube_valor_por from ag_config where barbearia_id = vpb())) $$;

create temp table vp0 as
select (select count(*) from ag_wa_saida) wa, (select count(*) from ag_app_fila) app,
       (select clube_valor_por from ag_config where barbearia_id = vpb()) por,
       (select count(*) from ag_clube_receb) rec, (select count(*) from ag_cobrancas) cob,
       (select count(*) from ag_imp_assin_lotes where desfeito_em is null and fim_em is not null) lotes,
       ag_clube_pool(vpb(), ag_hoje(), ag_hoje()) hoje;

-- ---------------------------------------------------------------- cenário
-- março/2019: mês inteiro do relatório de lá (R$ 600), antes da lista de assinantes
-- junho/2019: relatório parcial de lá (01 a 18, R$ 900), depois da lista de assinantes (10/05/2019)
do $$
declare b uuid := vpb(); v_barb uuid; m0 uuid; m1 uuid; a0 uuid; a1 uuid; r1 uuid; r2 uuid;
begin
  perform set_config('ag.imp', 'on', true);
  select id into v_barb from ag_barbeiros where barbearia_id = b order by ordem, nome limit 1;
  insert into ag_imp_meses(barbearia_id, origem, mes, inicio, fim, arquivo, total, na_agenda, agenda_em, agenda_resumo)
  values (b, 'agenda_servico', '2019-03-01', '2019-03-01', '2019-03-31', 'Teste 049', '{}', true, now(), '{"clube_pool": 600, "clube_min": 60}')
  returning id into m0;
  insert into ag_imp_meses(barbearia_id, origem, mes, inicio, fim, arquivo, total, na_agenda, agenda_em, agenda_resumo)
  values (b, 'agenda_servico', '2019-06-01', '2019-06-01', '2019-06-18', 'Teste 049', '{}', true, now(), '{"clube_pool": 900, "clube_min": 45}')
  returning id into m1;
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              is_clube, origem, status, total, imp_mes_id)
  values (b, v_barb, 'Comanda Teste 049', '', 'as:teste 049 a', '2019-03-10', '10:00', '11:00', 60, true, 'agenda_servico', 'concluido', 0, m0)
  returning id into a0;
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              is_clube, origem, status, total, imp_mes_id)
  values (b, v_barb, 'Comanda Teste 049', '', 'as:teste 049 b', '2019-06-05', '10:00', '10:45', 45, true, 'agenda_servico', 'concluido', 0, m1)
  returning id into a1;
  insert into ag_agendamento_servicos(agendamento_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
  values (a0, 'CABELO CLUBE TESTE 049', 60, 0, 'principal', true, 0), (a1, 'CABELO CLUBE TESTE 049', 45, 0, 'principal', true, 0);
  insert into ag_imp_assin_lotes(barbearia_id, arquivo, posicao, fim_em) values (b, 'Teste 049', '2019-05-10', now());
  -- lançados sem cobrança: R$ 50 em março, R$ 20 em março pagos online, R$ 70 em junho (dentro do relatório parcial)
  -- e R$ 30 em 25/06 (depois do relatório parcial)
  insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao)
  values (b, '2019-03-15', 50, vpch(), 'Pix', 'Teste 049 março'),
         (b, '2019-03-20', 20, vpch(), 'InfinitePay Pix', 'Teste 049 março online'),
         (b, '2019-06-10', 70, vpch(), 'Pix', 'Teste 049 junho'),
         (b, '2019-06-25', 30, vpch(), 'Pix', 'Teste 049 junho depois do relatório parcial');
  -- R$ 40: venceu em março e foi pago em junho
  insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao)
  values (b, '2019-06-12', 40, vpch(), 'Pix', 'Teste 049 venceu em março, pago em junho') returning id into r1;
  insert into ag_cobrancas(barbearia_id, assinante_chave, tipo, vencimento, valor, descricao, status, pago_em, forma_nome, receb_id)
  values (b, vpch(), 'avulsa', '2019-03-25', 40, 'Teste 049 atrasada', 'paga', '2019-06-12', 'Pix', r1);
  -- R$ 60: vence em junho e foi pago adiantado em março
  insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao)
  values (b, '2019-03-28', 60, vpch(), 'Pix', 'Teste 049 vence em junho, pago em março') returning id into r2;
  insert into ag_cobrancas(barbearia_id, assinante_chave, tipo, vencimento, valor, descricao, status, pago_em, forma_nome, receb_id)
  values (b, vpch(), 'avulsa', '2019-06-08', 60, 'Teste 049 adiantada', 'paga', '2019-03-28', 'Pix', r2);
end $$;

-- ---------------------------------------------------------------- 1) pelo dia do pagamento
insert into vpr values ('pp', vppor('pagamento'));
insert into vpr values ('p_div', vpdiv());
insert into vpr values ('p_m3', vppool('2019-03-01', '2019-03-31'));
insert into vpr values ('p_m6', vppool('2019-06-01', '2019-06-30'));
insert into vpr values ('p_d12', vppool('2019-06-12', '2019-06-12'));
insert into vpr values ('p_d25', vppool('2019-03-25', '2019-03-25'));
insert into vpr values ('p_r6', vprel('2019-06-01', '2019-06-30'));
insert into vpr values ('p_u6', vpuso('2019-06-01', '2019-06-30')->'uso');
insert into vpr values ('p_f6', vpfil('2019-06-01', '2019-06-30'));
select chk('pagamento: a opção grava, e os meses se dividem pela lista de assinantes (março sai do relatório, junho das mensalidades do painel)',
  vpv('pp')->>'ok' = 'true' and vpv('p_div')->>'por' = 'pagamento' and vpv('p_div')->>'base' = '2019-05-01'
  and (vpv('p_div')->>'marco')::boolean and not (vpv('p_div')->>'junho')::boolean, vpv('p_div'));
select chk('pagamento, março (antes da lista): vale o valor do relatório; o que foi lançado nesses dias não soma de novo, só o pago online',
  vpn('p_m3', 'registrado') = 130 and vpn('p_m3', 'coberto') = 110 and vpn('p_m3', 'fora') = 20
  and vpn('p_m3', 'agenda_servico') = 600 and vpn('p_m3', 'valor') = 620, vpv('p_m3'));
select chk('pagamento, junho (depois da lista): o valor do relatório parcial não entra; conta tudo que foi pago no mês, até depois do relatório parcial',
  vpn('p_m6', 'registrado') = 140 and vpn('p_m6', 'coberto') = 0 and vpn('p_m6', 'agenda_servico') = 0 and vpn('p_m6', 'valor') = 140,
  vpv('p_m6'));
select chk('pagamento: a mensalidade que venceu em março e foi paga em junho conta no dia em que foi paga',
  vpn('p_d12', 'registrado') = 40 and vpn('p_d12', 'valor') = 40 and vpn('p_d25', 'registrado') = 0 and vpn('p_d25', 'coberto') = 0,
  jsonb_build_array(vpv('p_d12'), vpv('p_d25')));
select chk('pagamento: Relatório de junho usa o valor pago no mês, e as partes dos profissionais somam esse valor',
  (vpv('p_r6')->'clube'->>'usado')::numeric = 140 and (vpv('p_r6')->'clube'->>'registrado')::numeric = 140
  and (vpv('p_r6')->'clube'->>'agenda_servico')::numeric = 0 and (vpv('p_r6')->'clube'->>'horas')::numeric = 0.75
  and (vpv('p_r6')->'clube'->>'valor_hora')::numeric = round(140 / 0.75, 2)
  and (select coalesce(sum((x->>'fatia_clube')::numeric), 0) from jsonb_array_elements(vpv('p_r6')->'barbeiros') x) = 140
  and vpv('p_r6')->>'clube_valor_por' = 'pagamento',
  jsonb_build_array(vpv('p_r6')->'clube', vpv('p_r6')->'clube_valor_por'));
select chk('pagamento: a tela do Clube mostra o mesmo valor e o mesmo valor-hora do Relatório',
  vpn('p_u6', 'recebido') = 140 and vpn('p_u6', 'valor_clube') = 140 and vpn('p_u6', 'coberto') = 0
  and vpn('p_u6', 'minutos_total') = 45 and vpn('p_u6', 'valor_hora') = round(140 / 0.75, 2), vpv('p_u6'));
select chk('pagamento, equipe sem Relatório em junho (horas de lá, valor daqui): vê o recebido, mas não o valor-hora',
  (vpv('p_f6')->>'so_horas')::boolean and (vpv('p_f6')->>'parcial')::boolean
  and vpn('p_f6', 'recebido') = 140 and vpn('p_f6', 'valor_hora') = 0
  and not vpv('p_f6') ? 'valor_clube' and not vpv('p_f6') ? 'minutos_total', vpv('p_f6'));

-- ---------------------------------------------------------------- 2) pelo vencimento (não muda com a 049)
insert into vpr values ('pv', vppor('vencimento'));
insert into vpr values ('v_div', vpdiv());
insert into vpr values ('v_m3', vppool('2019-03-01', '2019-03-31'));
insert into vpr values ('v_m6', vppool('2019-06-01', '2019-06-30'));
select chk('vencimento: os meses se dividem do mesmo jeito',
  vpv('pv')->>'ok' = 'true' and vpv('v_div')->>'por' = 'vencimento' and vpv('v_div')->>'base' = '2019-05-01'
  and (vpv('v_div')->>'marco')::boolean and not (vpv('v_div')->>'junho')::boolean, vpv('v_div'));
select chk('vencimento: a atrasada conta em março (dentro do relatório de lá) e a adiantada em junho',
  vpn('v_m3', 'registrado') = 110 and vpn('v_m3', 'coberto') = 90 and vpn('v_m3', 'fora') = 20
  and vpn('v_m3', 'agenda_servico') = 600 and vpn('v_m3', 'valor') = 620
  and vpn('v_m6', 'registrado') = 160 and vpn('v_m6', 'coberto') = 0 and vpn('v_m6', 'agenda_servico') = 0 and vpn('v_m6', 'valor') = 160,
  jsonb_build_array(vpv('v_m3'), vpv('v_m6')));

-- ---------------------------------------------------------------- 3) sem lista de assinantes
update ag_imp_assin_lotes set desfeito_em = now() where barbearia_id = vpb() and arquivo = 'Teste 049';
insert into vpr values ('pp2', vppor('pagamento'));
insert into vpr values ('x_div', vpdiv());
insert into vpr values ('x_m6', vppool('2019-06-01', '2019-06-30'));
select chk('pagamento, sem lista de assinantes: junho volta a usar o valor do relatório parcial, e só o pago depois dele soma',
  (select lotes from vp0) > 0
  or (vpv('x_div')->>'base' is null and (vpv('x_div')->>'junho')::boolean
      and vpn('x_m6', 'registrado') = 140 and vpn('x_m6', 'coberto') = 110 and vpn('x_m6', 'fora') = 30
      and vpn('x_m6', 'agenda_servico') = 900 and vpn('x_m6', 'valor') = 930),
  jsonb_build_array(vpv('x_div'), vpv('x_m6')));
insert into vpr values ('pv2', vppor('vencimento'));

-- ---------------------------------------------------------------- 4) permissões e mensagens
select chk('a função continua fechada para o site e com search_path fixo',
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'ag_clube_mes_do_relatorio'
      and array_to_string(p.proconfig, ',') like '%search_path=public%'
      and not has_function_privilege('anon', p.oid, 'execute')
      and not has_function_privilege('authenticated', p.oid, 'execute')) = 1);
select chk('nenhuma mensagem saiu (WhatsApp e app do cliente)',
  (select count(*) from ag_wa_saida) = (select wa from vp0) and (select count(*) from ag_app_fila) = (select app from vp0));

-- ---------------------------------------------------------------- limpeza
do $$
declare b uuid := vpb();
begin
  perform set_config('ag.imp', 'on', true);
  delete from ag_agendamento_servicos where agendamento_id in
    (select g.id from ag_agendamentos g join ag_imp_meses m on m.id = g.imp_mes_id where m.arquivo = 'Teste 049');
  delete from ag_agendamentos where imp_mes_id in (select id from ag_imp_meses where arquivo = 'Teste 049');
  delete from ag_imp_meses where barbearia_id = b and arquivo = 'Teste 049';
  delete from ag_imp_assin_lotes where barbearia_id = b and arquivo = 'Teste 049';
end $$;
delete from ag_cobrancas where barbearia_id = vpb() and assinante_chave = vpch();
delete from ag_clube_receb where barbearia_id = vpb() and assinante_chave = vpch();
update ag_config set clube_valor_por = (select por from vp0) where barbearia_id = vpb();
select chk('limpeza: nada de mentira ficou, a escolha voltou ao que era e a conta de hoje também',
  not exists(select 1 from ag_cobrancas where barbearia_id = vpb() and assinante_chave = vpch())
  and not exists(select 1 from ag_clube_receb where barbearia_id = vpb() and assinante_chave = vpch())
  and not exists(select 1 from ag_imp_meses where arquivo = 'Teste 049')
  and not exists(select 1 from ag_imp_assin_lotes where arquivo = 'Teste 049')
  and not exists(select 1 from ag_agendamentos where cliente_nome = 'Comanda Teste 049')
  and (select count(*) from ag_clube_receb) = (select rec from vp0)
  and (select count(*) from ag_cobrancas) = (select cob from vp0)
  and (select clube_valor_por from ag_config where barbearia_id = vpb()) = (select por from vp0)
  and ag_clube_pool(vpb(), ag_hoje(), ag_hoje()) = (select hoje from vp0));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
