\set QUIET on
-- ===== Horas do clube pelo tempo padrão do serviço, igual ao Agenda Serviço (048) =====
-- Roda depois de teste_valor_clube.sql, com a 048 aplicada logo antes.
-- Assinante de mentira 35999990675. As comandas ficam em 2018, longe de qualquer outro dado. Nada sai daqui.
-- D = tempo padrão do serviço do clube escolhido; E = D + 15 (o "tempo próprio" de um profissional).
truncate res;
create temp table hcr(k text primary key, v jsonb);
create or replace function hcb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function hcv(p text) returns jsonb language sql as $$ select v from hcr where k = p $$;
create or replace function hcn(k text, VARIADIC caminho text[]) returns numeric language sql as
$$ select coalesce((hcv(k) #>> caminho)::numeric, 0) $$;
create or replace function hcch() returns text language sql as $$ select ag_chave('35999990675') $$;
create or replace function hcpor(p text) returns jsonb language sql as
$$ select tt('config_salvar', jsonb_build_object('clube_horas_por', p)) $$;
create or replace function hcrel(p_de date, p_ate date) returns jsonb language sql as
$$ select tt('relatorio', jsonb_build_object('de', p_de::text, 'ate', p_ate::text)) $$;
create or replace function hcuso(p_de date, p_ate date) returns jsonb language sql as
$$ select tt('clube_resumo', jsonb_build_object('de', p_de::text, 'ate', p_ate::text)) $$;
-- a linha de um profissional no Relatório
create or replace function hcbar(r jsonb, p_barb uuid) returns jsonb language sql as
$$ select coalesce((select x from jsonb_array_elements(r->'barbeiros') x where x->>'barbeiro_id' = p_barb::text), '{}'::jsonb) $$;
-- a linha de um serviço na lista de serviços do clube usados
create or replace function hcsrv(r jsonb, p_nome text) returns jsonb language sql as
$$ select (select x from jsonb_array_elements(r->'servicos') x where x->>'nome' = p_nome) $$;

create temp table hc0 as
select (select count(*) from ag_wa_saida) wa, (select count(*) from ag_app_fila) app,
       (select count(*) from ag_notificacoes) notif, (select count(*) from ag_clube_receb) rec,
       (select clube_horas_por from ag_config where barbearia_id = hcb()) por,
       (select clube_valor_por from ag_config where barbearia_id = hcb()) vpor;
-- o serviço do clube, dois profissionais e os tempos
create temp table hcx as
select s.id sid, s.nome snome, s.duracao_min d, s.duracao_min + 15 e,
       (select id from ag_barbeiros where barbearia_id = hcb() and ativo order by ordem, nome limit 1) ba,
       (select id from ag_barbeiros where barbearia_id = hcb() and ativo order by ordem, nome offset 1 limit 1) bb
  from ag_servicos s where s.barbearia_id = hcb() and s.is_clube and s.ativo and s.duracao_min > 0
 order by s.duracao_min, s.nome limit 1;

-- ---------------------------------------------------------------- 1) a escolha
select chk('a coluna nasce com "padrao" e a regra só aceita padrao ou barbeiro',
  (select column_default like '%padrao%' and is_nullable = 'NO' from information_schema.columns
    where table_name = 'ag_config' and column_name = 'clube_horas_por')
  and exists(select 1 from pg_constraint where conname = 'ag_config_clube_horas_por'));
insert into hcr values ('por_ruim', hcpor('dobro'));
insert into hcr values ('por_bar', hcpor('barbeiro'));
select chk('Configurações: valor desconhecido é recusado; "barbeiro" é aceito e fica gravado',
  hcv('por_ruim')->>'ok' = 'false' and hcv('por_ruim')->>'motivo' = 'clube_horas_por'
  and hcv('por_bar')->>'ok' = 'true'
  and (select clube_horas_por from ag_config where barbearia_id = hcb()) = 'barbeiro' and not ag_clube_horas_padrao(hcb()),
  jsonb_build_array(hcv('por_ruim'), hcv('por_bar')));
insert into hcr values ('salva_outra', tt('config_salvar', '{"fila_ativa":true}'));
select chk('salvar outra configuração não mexe na escolha (nem na do valor do clube)',
  hcv('salva_outra')->>'ok' = 'true' and (select clube_horas_por from ag_config where barbearia_id = hcb()) = 'barbeiro'
  and (select clube_valor_por from ag_config where barbearia_id = hcb()) = (select vpor from hc0));
insert into hcr values ('por_pad', hcpor('padrao'));
select chk('"padrao" é aceito, fica gravado e é o que vale quando a barbearia não tem configuração',
  hcv('por_pad')->>'ok' = 'true' and ag_clube_horas_padrao(hcb()) and ag_clube_horas_padrao(gen_random_uuid()));

-- ---------------------------------------------------------------- 2) a conta de um item
select chk('tempo de cada barbeiro: vale o tempo do item',
  ag_clube_min(false, 60, 45) = 60 and ag_clube_min(false, 60, null) = 60 and ag_clube_min(null, 60, 45) = 60);
select chk('tempo padrão: vale o do serviço; sem serviço no cadastro, o do item; item sem tempo continua sem tempo',
  ag_clube_min(true, 60, 45) = 45 and ag_clube_min(true, 30, 45) = 45 and ag_clube_min(true, 30, null) = 30
  and ag_clube_min(true, 0, 45) = 0);
select chk('linha "assinatura" sem nome: só a que veio do relatório, sem serviço e com o nome "Serviço do clube"',
  ag_clube_sem_nome(gen_random_uuid(), null, 'Serviço do clube')
  and not ag_clube_sem_nome(null, null, 'Serviço do clube')
  and not ag_clube_sem_nome(gen_random_uuid(), gen_random_uuid(), 'Serviço do clube')
  and not ag_clube_sem_nome(gen_random_uuid(), null, 'Cabelo Clube'));

-- ---------------------------------------------------------------- 3) comandas de mentira
-- março/2018: mês que veio do relatório do Agenda Serviço (valor do clube R$ 600)
--   dia 10, profissional A: serviço do clube com o tempo próprio (E)
--   dia 11, profissional B: serviço do clube com o tempo padrão (D)
--   dia 12, profissional B: corte avulso + a linha "assinatura" sem nome (30 min)
-- setembro/2018: comandas que não vieram do relatório, com R$ 300 de clube lançados no dia 10
--   dia 10: A com o serviço do clube (E), cliente = o assinante de mentira; B com o serviço do clube (D)
--   dia 11: B com um serviço do clube que não está no cadastro (30 min)
--   dia 12: B com o serviço do clube sem tempo (0 min)
insert into hcr values ('novo', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Horas Teste 048',
  'telefone', '35999990675', 'cobranca', 'manual', 'desde', '2018-01-05', 'recorrencia', 'mensal', 'status', 'ativo',
  'plano_id', (select id from ag_planos where barbearia_id = hcb() and ativo and preco > 0 order by preco, nome limit 1))));
do $$
declare b uuid := hcb(); x record; m0 uuid; v_ag uuid;
begin
  select * into x from hcx;
  perform set_config('ag.imp', 'on', true);
  insert into ag_imp_meses(barbearia_id, origem, mes, inicio, fim, arquivo, total, na_agenda, agenda_em, agenda_resumo)
  values (b, 'agenda_servico', '2018-03-01', '2018-03-01', '2018-03-31', 'Teste 048', '{}', true, now(),
          jsonb_build_object('clube_pool', 600, 'clube_min', x.e + x.d + 30))
  returning id into m0;
  -- março (do relatório)
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              is_clube, origem, status, total, imp_mes_id)
  values (b, x.ba, 'Comanda Teste 048', '', 'as:teste 048 a', '2018-03-10', '10:00', '11:00', x.e, true, 'agenda_servico', 'concluido', 0, m0)
  returning id into v_ag;
  insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
  values (v_ag, x.sid, x.snome, x.e, 0, 'principal', true, 0);
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              is_clube, origem, status, total, imp_mes_id)
  values (b, x.bb, 'Comanda Teste 048', '', 'as:teste 048 b', '2018-03-11', '10:00', '11:00', x.d, true, 'agenda_servico', 'concluido', 0, m0)
  returning id into v_ag;
  insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
  values (v_ag, x.sid, x.snome, x.d, 0, 'principal', true, 0);
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              is_clube, origem, status, total, imp_mes_id)
  values (b, x.bb, 'Comanda Teste 048', '', 'as:teste 048 c', '2018-03-12', '10:00', '11:00', 30, true, 'agenda_servico', 'concluido', 40, m0)
  returning id into v_ag;
  insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
  values (v_ag, null, 'Corte Teste 048', 0, 40, 'principal', false, 40),
         (v_ag, null, 'Serviço do clube', 30, 0, 'adicional', true, 0);
  -- setembro (não veio do relatório)
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              is_clube, origem, status, total)
  values (b, x.ba, 'Comanda Teste 048', '35999990675', hcch(), '2018-09-10', '10:00', '11:00', x.e, true, 'agenda_servico', 'concluido', 0)
  returning id into v_ag;
  insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
  values (v_ag, x.sid, x.snome, x.e, 0, 'principal', true, 0);
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              is_clube, origem, status, total)
  values (b, x.bb, 'Comanda Teste 048', '', 'as:teste 048 d', '2018-09-10', '10:00', '11:00', x.d, true, 'agenda_servico', 'concluido', 0)
  returning id into v_ag;
  insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
  values (v_ag, x.sid, x.snome, x.d, 0, 'principal', true, 0);
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              is_clube, origem, status, total)
  values (b, x.bb, 'Comanda Teste 048', '', 'as:teste 048 e', '2018-09-11', '10:00', '10:30', 30, true, 'agenda_servico', 'concluido', 0)
  returning id into v_ag;
  insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
  values (v_ag, null, 'CLUBE FORA DO CADASTRO 048', 30, 0, 'principal', true, 0);
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              is_clube, origem, status, total)
  values (b, x.bb, 'Comanda Teste 048', '', 'as:teste 048 f', '2018-09-12', '10:00', '10:15', 15, true, 'agenda_servico', 'concluido', 0)
  returning id into v_ag;
  insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
  values (v_ag, x.sid, x.snome, 0, 0, 'principal', true, 0);
  insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao)
  values (b, '2018-09-10', 300, hcch(), 'Pix', 'Teste 048');
end $$;
select chk('preparo: assinante, serviço do clube com tempo padrão, dois profissionais e 7 comandas de mentira',
  hcv('novo')->>'ok' = 'true' and (select d > 0 and e = d + 15 and ba is not null and bb is not null and ba <> bb from hcx)
  and (select count(*) from ag_agendamentos where cliente_nome = 'Comanda Teste 048') = 7, hcv('novo'));

-- ---------------------------------------------------------------- 4) tempo padrão (igual ao Agenda Serviço)
insert into hcr values ('p_r10', hcrel('2018-09-10', '2018-09-10'));
insert into hcr values ('p_r12', hcrel('2018-09-10', '2018-09-12'));
insert into hcr values ('p_u12', hcuso('2018-09-10', '2018-09-12'));
insert into hcr values ('p_as', tt('assinante', jsonb_build_object('chave', hcch(), 'de', '2018-09-01', 'ate', '2018-09-30')));
select chk('padrão, dia 10: os dois profissionais contam o mesmo tempo (o padrão do serviço) e dividem o valor do clube ao meio',
  (select hcn('p_r10', 'clube', 'usado') = 300 and hcn('p_r10', 'clube', 'horas') = round(2 * d / 60.0, 2)
          and hcn('p_r10', 'clube', 'valor_hora') = round(300 / (2 * d / 60.0), 2)
          and (hcbar(hcv('p_r10'), ba)->>'horas_clube')::numeric = round(d / 60.0, 2)
          and (hcbar(hcv('p_r10'), bb)->>'horas_clube')::numeric = round(d / 60.0, 2)
          and (hcbar(hcv('p_r10'), ba)->>'fatia_clube')::numeric = 150
          and (hcbar(hcv('p_r10'), bb)->>'fatia_clube')::numeric = 150 from hcx)
  and hcv('p_r10')->>'clube_horas_por' = 'padrao',
  jsonb_build_array(hcv('p_r10')->'clube', (select hcbar(hcv('p_r10'), ba) from hcx)));
select chk('padrão, dias 10 a 12: serviço fora do cadastro conta o tempo do item (30) e item sem tempo não conta',
  (select hcn('p_r12', 'clube', 'horas') = round((2 * d + 30) / 60.0, 2) from hcx), hcv('p_r12')->'clube');
select chk('padrão, tela do Clube: mesmas horas do Relatório, 4 atendimentos e os minutos de cada serviço pelo tempo padrão',
  (select hcn('p_u12', 'uso', 'minutos_total') = 2 * d + 30 and hcn('p_u12', 'uso', 'minutos') = 2 * d + 30
          and hcn('p_u12', 'uso', 'atendimentos_total') = 4
          and hcn('p_u12', 'uso', 'valor_hora') = round(300 / ((2 * d + 30) / 60.0), 2)
          and (hcsrv(hcv('p_u12'), snome)->>'qtd')::int = 3 and (hcsrv(hcv('p_u12'), snome)->>'minutos')::int = 2 * d
          and (hcsrv(hcv('p_u12'), 'CLUBE FORA DO CADASTRO 048')->>'minutos')::int = 30 from hcx)
  and hcv('p_u12')->>'clube_horas_por' = 'padrao',
  jsonb_build_array(hcv('p_u12')->'uso', hcv('p_u12')->'servicos'));
select chk('padrão, ficha do assinante: o atendimento dele conta o tempo padrão, não o tempo próprio do profissional',
  hcv('p_as')->>'ok' = 'true' and (select hcn('p_as', 'uso', 'minutos') = d from hcx) and hcn('p_as', 'uso', 'atendimentos') = 1,
  hcv('p_as')->'uso');
-- março: mês que veio do relatório
insert into hcr values ('p_m', to_jsonb(ag_imp_clube_periodo(hcb(), '2018-03-01', '2018-03-31')));
insert into hcr values ('p_m10', to_jsonb(ag_imp_clube_periodo(hcb(), '2018-03-10', '2018-03-10')));
insert into hcr values ('p_m12', to_jsonb(ag_imp_clube_periodo(hcb(), '2018-03-12', '2018-03-12')));
insert into hcr values ('p_rm', hcrel('2018-03-01', '2018-03-31'));
insert into hcr values ('p_um', hcuso('2018-03-01', '2018-03-31'));
select chk('padrão, mês do relatório: o valor do mês inteiro entra; o dia 10 leva metade e o dia da linha "assinatura" não leva nada',
  ag_clube_mes_do_relatorio(hcb(), '2018-03-31')
  and (hcv('p_m') #>> '{}')::numeric = 600 and (hcv('p_m10') #>> '{}')::numeric = 300 and (hcv('p_m12') #>> '{}')::numeric = 0,
  jsonb_build_array(hcv('p_m'), hcv('p_m10'), hcv('p_m12')));
select chk('padrão, Relatório de março: a linha "assinatura" fica fora das horas e os dois profissionais recebem partes iguais',
  (select hcn('p_rm', 'clube', 'usado') = 600 and hcn('p_rm', 'clube', 'horas') = round(2 * d / 60.0, 2)
          and (hcbar(hcv('p_rm'), ba)->>'fatia_clube')::numeric = 300
          and (hcbar(hcv('p_rm'), bb)->>'fatia_clube')::numeric = 300 from hcx),
  jsonb_build_array(hcv('p_rm')->'clube', (select hcbar(hcv('p_rm'), ba) from hcx), (select hcbar(hcv('p_rm'), bb) from hcx)));
select chk('padrão, tela do Clube de março: 2 atendimentos e a linha "assinatura" não aparece nos serviços usados',
  (select hcn('p_um', 'uso', 'minutos_total') = 2 * d from hcx) and hcn('p_um', 'uso', 'atendimentos_total') = 2
  and hcsrv(hcv('p_um'), 'Serviço do clube') is null and (select (hcsrv(hcv('p_um'), snome)->>'qtd')::int = 2 from hcx),
  jsonb_build_array(hcv('p_um')->'uso', hcv('p_um')->'servicos'));

-- ---------------------------------------------------------------- 5) tempo de cada barbeiro (como era)
insert into hcr values ('b_set', hcpor('barbeiro'));
insert into hcr values ('b_r10', hcrel('2018-09-10', '2018-09-10'));
insert into hcr values ('b_r12', hcrel('2018-09-10', '2018-09-12'));
insert into hcr values ('b_u12', hcuso('2018-09-10', '2018-09-12'));
insert into hcr values ('b_as', tt('assinante', jsonb_build_object('chave', hcch(), 'de', '2018-09-01', 'ate', '2018-09-30')));
select chk('barbeiro, dia 10: cada um conta o tempo do próprio item e quem tem tempo maior fica com a parte maior',
  (select hcn('b_r10', 'clube', 'usado') = 300 and hcn('b_r10', 'clube', 'horas') = round((d + e) / 60.0, 2)
          and (hcbar(hcv('b_r10'), ba)->>'horas_clube')::numeric = round(e / 60.0, 2)
          and (hcbar(hcv('b_r10'), bb)->>'horas_clube')::numeric = round(d / 60.0, 2)
          and (hcbar(hcv('b_r10'), ba)->>'fatia_clube')::numeric = round(300.0 * e / (d + e), 2)
          and (hcbar(hcv('b_r10'), bb)->>'fatia_clube')::numeric = round(300.0 * d / (d + e), 2) from hcx)
  and hcv('b_r10')->>'clube_horas_por' = 'barbeiro',
  jsonb_build_array(hcv('b_r10')->'clube', (select hcbar(hcv('b_r10'), ba) from hcx)));
select chk('barbeiro, dias 10 a 12, tela do Clube e ficha do assinante: tudo pelo tempo do item',
  (select hcn('b_r12', 'clube', 'horas') = round((d + e + 30) / 60.0, 2)
          and hcn('b_u12', 'uso', 'minutos_total') = d + e + 30 and hcn('b_u12', 'uso', 'atendimentos_total') = 4
          and (hcsrv(hcv('b_u12'), snome)->>'minutos')::int = d + e
          and hcn('b_as', 'uso', 'minutos') = e from hcx)
  and hcv('b_u12')->>'clube_horas_por' = 'barbeiro',
  jsonb_build_array(hcv('b_r12')->'clube', hcv('b_u12')->'uso', hcv('b_as')->'uso'));
insert into hcr values ('b_m', to_jsonb(ag_imp_clube_periodo(hcb(), '2018-03-01', '2018-03-31')));
insert into hcr values ('b_m10', to_jsonb(ag_imp_clube_periodo(hcb(), '2018-03-10', '2018-03-10')));
insert into hcr values ('b_m12', to_jsonb(ag_imp_clube_periodo(hcb(), '2018-03-12', '2018-03-12')));
insert into hcr values ('b_rm', hcrel('2018-03-01', '2018-03-31'));
insert into hcr values ('b_um', hcuso('2018-03-01', '2018-03-31'));
select chk('barbeiro, mês do relatório: a divisão é a de antes da 048 (pelo total gravado, com a linha "assinatura")',
  (select (hcv('b_m') #>> '{}')::numeric = 600
          and (hcv('b_m10') #>> '{}')::numeric = round(600.0 * e / (d + e + 30), 2)
          and (hcv('b_m12') #>> '{}')::numeric = round(600.0 * 30 / (d + e + 30), 2)
          and hcn('b_rm', 'clube', 'horas') = round((d + e + 30) / 60.0, 2)
          and (hcbar(hcv('b_rm'), ba)->>'fatia_clube')::numeric = round(600.0 * e / (d + e + 30), 2) from hcx)
  and hcn('b_um', 'uso', 'atendimentos_total') = 3 and (hcsrv(hcv('b_um'), 'Serviço do clube')->>'qtd')::int = 1,
  jsonb_build_array(hcv('b_m10'), hcv('b_m12'), hcv('b_rm')->'clube', hcv('b_um')->'servicos'));
insert into hcr values ('p_volta', hcpor('padrao'));
insert into hcr values ('p_r10b', hcrel('2018-09-10', '2018-09-10'));
select chk('voltar para o tempo padrão devolve a mesma conta',
  hcv('p_r10b')->'clube' = hcv('p_r10')->'clube' and hcv('p_r10b')->'barbeiros' = hcv('p_r10')->'barbeiros');
select chk('trocar a escolha não mexe em nenhuma duração gravada',
  (select (select sum(i.duracao_min) from ag_agendamento_servicos i join ag_agendamentos g on g.id = i.agendamento_id
            where g.cliente_nome = 'Comanda Teste 048') = 2 * (d + e) + 60 from hcx));

-- ---------------------------------------------------------------- 6) permissões e mensagens
select chk('as funções novas e as trocadas ficam fechadas para o site e têm o search_path fixo',
  not exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public'
                and p.proname in ('ag_clube_horas_padrao', 'ag_clube_min', 'ag_clube_sem_nome', 'ag_imp_clube_periodo',
                                  'ag_x_relatorio', 'ag_x_clube_resumo', 'ag_x_assinante', 'ag_x_config_salvar')
                and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')
                     or not coalesce(array_to_string(p.proconfig, ',') like '%search_path=public%', false)))
  and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname in ('ag_clube_horas_padrao', 'ag_clube_min', 'ag_clube_sem_nome')) = 3);
select chk('equipe sem acesso às Configurações não muda a escolha',
  not coalesce(ag_adm_permite(hcb(), '{"papel":"equipe","perms":{"clube":true,"relatorios":true,"caixa":true}}'::jsonb,
                              'config_salvar', '{"clube_horas_por":"barbeiro"}'::jsonb), false));
select chk('nenhuma mensagem saiu (WhatsApp, app do cliente e avisos do painel)',
  (select count(*) from ag_wa_saida) = (select wa from hc0) and (select count(*) from ag_app_fila) = (select app from hc0)
  and (select count(*) from ag_notificacoes) = (select notif from hc0));

-- ---------------------------------------------------------------- limpeza
do $$
declare b uuid := hcb();
begin
  perform set_config('ag.imp', 'on', true);
  delete from ag_agendamento_servicos where agendamento_id in (select id from ag_agendamentos where cliente_nome = 'Comanda Teste 048');
  delete from ag_agendamentos where cliente_nome = 'Comanda Teste 048';
  delete from ag_imp_meses where barbearia_id = b and arquivo = 'Teste 048';
end $$;
delete from ag_cobrancas where barbearia_id = hcb() and assinante_chave = hcch();
delete from ag_clube_receb where barbearia_id = hcb() and assinante_chave = hcch();
delete from ag_assinantes where barbearia_id = hcb() and telefone_chave = hcch();
delete from ag_clientes where barbearia_id = hcb() and chave = hcch();
update ag_config set clube_horas_por = (select por from hc0) where barbearia_id = hcb();
select chk('limpeza: nada de mentira ficou e a escolha voltou ao que era',
  not exists(select 1 from ag_assinantes where barbearia_id = hcb() and telefone_chave = hcch())
  and not exists(select 1 from ag_agendamentos where cliente_nome = 'Comanda Teste 048')
  and not exists(select 1 from ag_imp_meses where arquivo = 'Teste 048')
  and not exists(select 1 from ag_clientes where barbearia_id = hcb() and (chave = hcch() or chave like 'as:teste 048%'))
  and (select count(*) from ag_clube_receb) = (select rec from hc0)
  and (select clube_horas_por from ag_config where barbearia_id = hcb()) = (select por from hc0));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
