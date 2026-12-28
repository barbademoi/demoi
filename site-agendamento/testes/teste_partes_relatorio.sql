\set QUIET on
-- ===== Nos meses fechados do relatório, a parte de cada profissional é a do relatório de lá (050) =====
-- Roda depois de teste_valor_pagamento.sql, com a 050 aplicada logo antes.
-- Chave de mentira 35999990678 (só em recebimentos; não vira assinante). O mês "que veio do Agenda Serviço"
-- fica em março/2017, longe de qualquer outro dado. Nada sai daqui.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table ppr(k text primary key, v jsonb);
create or replace function ppb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function ppv(p text) returns jsonb language sql as $$ select v from ppr where k = p $$;
create or replace function ppch() returns text language sql as $$ select ag_chave('35999990678') $$;
-- os dois profissionais do cenário (os dois primeiros ativos do cadastro)
create temp table ppb2 as
select row_number() over (order by ordem, nome) n, id, nome, comissao_clube pct
  from ag_barbeiros where barbearia_id = ppb() and ativo order by ordem, nome limit 2;
create or replace function ppid(p int) returns uuid language sql as $$ select id from ppb2 where n = p $$;
create or replace function pppor(p text) returns jsonb language sql as
$$ select tt('config_salvar', jsonb_build_object('clube_partes_por', p)) $$;
create or replace function pprel(p_de date, p_ate date, p_extra jsonb default '{}') returns jsonb language sql as
$$ select tt('relatorio', jsonb_build_object('de', p_de::text, 'ate', p_ate::text) || p_extra) $$;
-- um campo do profissional n dentro de um relatório guardado
create or replace function ppf(k text, p int, c text) returns numeric language sql as
$$ select (e->>c)::numeric from jsonb_array_elements(ppv(k)->'barbeiros') e where e->>'barbeiro_id' = ppid(p)::text $$;
create or replace function ppc(k text, c text) returns numeric language sql as $$ select (ppv(k)->'clube'->>c)::numeric $$;
-- soma das partes e conta que fecha (comissões = soma dos profissionais; casa = bruto − comissões − taxas)
create or replace function ppsoma(k text) returns numeric language sql as
$$ select coalesce(sum((e->>'fatia_clube')::numeric), 0) from jsonb_array_elements(ppv(k)->'barbeiros') e $$;
create or replace function ppfecha(k text) returns boolean language sql as
$$ select (ppv(k)->>'comissoes')::numeric = (select coalesce(sum((e->>'total_comissao')::numeric), 0) from jsonb_array_elements(ppv(k)->'barbeiros') e)
      and (ppv(k)->>'casa')::numeric = (ppv(k)->>'bruto')::numeric - (ppv(k)->>'comissoes')::numeric - (ppv(k)->>'taxas')::numeric
      and not exists(select 1 from jsonb_array_elements(ppv(k)->'barbeiros') e
                      where (e->>'comissao_clube')::numeric <> round((e->>'fatia_clube')::numeric * (e->>'pct_clube')::numeric / 100, 2)) $$;
-- o relatório sem a lista dos serviços mais feitos (empates na 15ª posição mudam de ordem de uma chamada para outra)
create or replace function ppsem(j jsonb) returns jsonb language sql as $$ select j - 'top_servicos' $$;

create temp table pp0 as
select (select count(*) from ag_wa_saida) wa, (select count(*) from ag_app_fila) app,
       (select clube_partes_por from ag_config where barbearia_id = ppb()) por,
       (select to_jsonb(c) - 'clube_partes_por' - 'atualizado_em' from ag_config c where c.barbearia_id = ppb()) cfg,
       (select count(*) from ag_clube_receb) rec, (select count(*) from ag_imp_assin_lotes) lotes,
       ag_clube_base(ppb()) base,
       ppsem(tt('relatorio', '{}')) hoje;

select chk('a regra nasce em "relatorio" e há dois profissionais para o cenário',
  (select por from pp0) = 'relatorio' and (select count(*) from ppb2) = 2,
  jsonb_build_object('por', (select por from pp0), 'profissionais', (select count(*) from ppb2)));

-- ---------------------------------------------------------------- cenário
-- março/2017: mês inteiro do relatório de lá. Valor do clube R$ 900.
--   profissional 1: 1 h de clube (10/03) e R$ 500 na coluna Assinaturas do relatório
--   profissional 2: 2 h de clube (20/03) e R$ 400
--   um profissional do relatório que não está no cadastro: R$ 70 (não entra no valor do mês)
-- pelas horas daria R$ 300 e R$ 600.
do $$
declare b uuid := ppb(); m0 uuid; a1 uuid; a2 uuid;
begin
  perform set_config('ag.imp', 'on', true);
  insert into ag_imp_meses(barbearia_id, origem, mes, inicio, fim, arquivo, total, na_agenda, agenda_em, agenda_resumo)
  values (b, 'agenda_servico', '2017-03-01', '2017-03-01', '2017-03-31', 'Teste 050', '{}', true, now(), '{"clube_pool": 900, "clube_min": 180}')
  returning id into m0;
  insert into ag_imp_resumo(mes_id, ordem, profissional, assinaturas)
  select m0, n, nome, case n when 1 then 500 else 400 end from ppb2;
  insert into ag_imp_resumo(mes_id, ordem, profissional, assinaturas) values (m0, 9, 'Profissional Teste 050 Sem Cadastro', 70);
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              is_clube, origem, status, total, imp_mes_id)
  values (b, ppid(1), 'Comanda Teste 050', '', 'as:teste 050 a', '2017-03-10', '10:00', '11:00', 60, true, 'agenda_servico', 'concluido', 0, m0)
  returning id into a1;
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              is_clube, origem, status, total, imp_mes_id)
  values (b, ppid(2), 'Comanda Teste 050', '', 'as:teste 050 b', '2017-03-20', '10:00', '12:00', 120, true, 'agenda_servico', 'concluido', 0, m0)
  returning id into a2;
  insert into ag_agendamento_servicos(agendamento_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
  values (a1, 'CABELO CLUBE TESTE 050', 60, 0, 'principal', true, 0), (a2, 'CABELO CLUBE TESTE 050', 120, 0, 'principal', true, 0);
end $$;

-- ---------------------------------------------------------------- 1) mês inteiro: vale o relatório de lá
insert into ppr values ('r_mar', pprel('2017-03-01', '2017-03-31'));
select chk('mês inteiro do relatório: a parte de cada profissional é a da coluna Assinaturas de lá (R$ 500 e R$ 400), e não horas × valor-hora',
  ppf('r_mar', 1, 'fatia_clube') = 500 and ppf('r_mar', 2, 'fatia_clube') = 400
  and ppc('r_mar', 'partes_relatorio') = 1 and ppc('r_mar', 'partes_valor') = 900,
  jsonb_build_object('p1', ppf('r_mar', 1, 'fatia_clube'), 'p2', ppf('r_mar', 2, 'fatia_clube'), 'clube', ppv('r_mar')->'clube'));
select chk('mês inteiro: o valor do clube, as horas e o valor-hora mostrados não mudam (R$ 900, 3 h, R$ 300); as horas de cada um também não',
  ppc('r_mar', 'usado') = 900 and ppc('r_mar', 'horas') = 3 and ppc('r_mar', 'valor_hora') = 300
  and ppf('r_mar', 1, 'horas_clube') = 1 and ppf('r_mar', 2, 'horas_clube') = 2, ppv('r_mar')->'clube');
select chk('mês inteiro: a soma das partes é o valor do clube; a comissão é a parte × o percentual do cadastro; comissões e "fica pra casa" fecham',
  ppsoma('r_mar') = 900 and ppfecha('r_mar')
  and ppf('r_mar', 1, 'comissao_clube') = round(500 * (select pct from ppb2 where n = 1) / 100, 2)
  and ppf('r_mar', 2, 'comissao_clube') = round(400 * (select pct from ppb2 where n = 2) / 100, 2),
  jsonb_build_object('soma', ppsoma('r_mar'), 'c1', ppf('r_mar', 1, 'comissao_clube'), 'c2', ppf('r_mar', 2, 'comissao_clube')));

-- ---------------------------------------------------------------- 2) a outra escolha: pelas horas, como antes
insert into ppr values ('ph', pppor('horas'));
insert into ppr values ('h_mar', pprel('2017-03-01', '2017-03-31'));
insert into ppr values ('h_meio', pprel('2017-03-01', '2017-03-15'));
select chk('"Pelas horas do painel": a escolha grava e a divisão volta a ser horas × valor-hora (R$ 300 e R$ 600); o resto da configuração não muda',
  ppv('ph')->>'ok' = 'true' and (select clube_partes_por from ag_config where barbearia_id = ppb()) = 'horas'
  and ppf('h_mar', 1, 'fatia_clube') = 300 and ppf('h_mar', 2, 'fatia_clube') = 600 and ppc('h_mar', 'partes_relatorio') = 0
  and ppc('h_mar', 'usado') = 900 and ppsoma('h_mar') = 900 and ppfecha('h_mar')
  and (select to_jsonb(c) - 'clube_partes_por' - 'atualizado_em' from ag_config c where c.barbearia_id = ppb()) = (select cfg from pp0),
  jsonb_build_object('p1', ppf('h_mar', 1, 'fatia_clube'), 'p2', ppf('h_mar', 2, 'fatia_clube'), 'clube', ppv('h_mar')->'clube'));
insert into ppr values ('pr', pppor('relatorio'));

-- ---------------------------------------------------------------- 3) pedaço do mês: pelas horas, igual nas duas escolhas
insert into ppr values ('r_meio', pprel('2017-03-01', '2017-03-15'));
select chk('período que pega só um pedaço do mês: fica pelas horas (R$ 300 para quem atendeu), igual nas duas escolhas',
  ppv('pr')->>'ok' = 'true' and ppc('r_meio', 'partes_relatorio') = 0 and ppc('r_meio', 'usado') = 300
  and ppf('r_meio', 1, 'fatia_clube') = 300 and coalesce(ppf('r_meio', 2, 'fatia_clube'), 0) = 0
  and ppsem(ppv('r_meio')) = ppsem(ppv('h_meio')),
  jsonb_build_object('clube', ppv('r_meio')->'clube', 'p1', ppf('r_meio', 1, 'fatia_clube')));

-- ---------------------------------------------------------------- 4) mês inteiro + dias fora dele
-- abril/2017 não veio do relatório: 1 h de clube do profissional 1 em 05/04 e R$ 100 lançados no painel
do $$
declare b uuid := ppb(); a3 uuid;
begin
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              is_clube, origem, status, total)
  values (b, ppid(1), 'Comanda Teste 050', '', 'as:teste 050 c', '2017-04-05', '10:00', '11:00', 60, true, 'agenda_servico', 'concluido', 0)
  returning id into a3;
  insert into ag_agendamento_servicos(agendamento_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
  values (a3, 'CABELO CLUBE TESTE 050', 60, 0, 'principal', true, 0);
  insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao)
  values (b, '2017-04-05', 100, ppch(), 'Pix', 'Teste 050 abril');
end $$;
insert into ppr values ('r_ma', pprel('2017-03-01', '2017-04-30'));
insert into ppr values ('r_abr', pprel('2017-04-01', '2017-04-30'));
select chk('março inteiro + abril: março vale o relatório (R$ 500 e R$ 400) e os R$ 100 de abril vão pelas horas de abril (tudo para quem atendeu em abril)',
  ppc('r_ma', 'usado') = 1000 and ppc('r_ma', 'partes_relatorio') = 1 and ppc('r_ma', 'partes_valor') = 900
  and ppf('r_ma', 1, 'fatia_clube') = 600 and ppf('r_ma', 2, 'fatia_clube') = 400
  and ppc('r_ma', 'horas') = 4 and ppc('r_ma', 'valor_hora') = 250 and ppsoma('r_ma') = 1000 and ppfecha('r_ma'),
  jsonb_build_object('clube', ppv('r_ma')->'clube', 'p1', ppf('r_ma', 1, 'fatia_clube'), 'p2', ppf('r_ma', 2, 'fatia_clube')));
select chk('a soma dos dois meses separados dá o mesmo que o período junto; abril sozinho (sem relatório) fica pelas horas',
  ppc('r_abr', 'partes_relatorio') = 0 and ppf('r_abr', 1, 'fatia_clube') = 100
  and ppf('r_mar', 1, 'fatia_clube') + ppf('r_abr', 1, 'fatia_clube') = ppf('r_ma', 1, 'fatia_clube')
  and ppf('r_mar', 2, 'fatia_clube') + coalesce(ppf('r_abr', 2, 'fatia_clube'), 0) = ppf('r_ma', 2, 'fatia_clube'),
  jsonb_build_object('abril', ppv('r_abr')->'clube', 'p1', ppf('r_abr', 1, 'fatia_clube')));
insert into ppr values ('ph2', pppor('horas'));
insert into ppr values ('h_ma', pprel('2017-03-01', '2017-04-30'));
insert into ppr values ('pr2', pppor('relatorio'));
select chk('o mesmo período pelas horas: R$ 1.000 ÷ 4 h, R$ 500 para cada um (a conta de antes)',
  ppf('h_ma', 1, 'fatia_clube') = 500 and ppf('h_ma', 2, 'fatia_clube') = 500 and ppc('h_ma', 'partes_relatorio') = 0
  and ppc('h_ma', 'usado') = 1000,
  jsonb_build_object('p1', ppf('h_ma', 1, 'fatia_clube'), 'p2', ppf('h_ma', 2, 'fatia_clube')));

-- ---------------------------------------------------------------- 5) pagamento online lançado num dia do mês do relatório
-- R$ 30 pagos pela InfinitePay em 20/03: não estão no relatório de lá, somam ao valor do mês e vão pelas horas
insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao)
values (ppb(), '2017-03-20', 30, ppch(), 'InfinitePay Pix', 'Teste 050 março online');
insert into ppr values ('r_on', pprel('2017-03-01', '2017-03-31'));
select chk('pagamento online num dia do mês do relatório: cada um fica com a parte do relatório e os R$ 30 a mais vão pelas horas (R$ 510 e R$ 420)',
  ppc('r_on', 'usado') = 930 and ppc('r_on', 'partes_relatorio') = 1 and ppc('r_on', 'partes_valor') = 900
  and ppf('r_on', 1, 'fatia_clube') = 510 and ppf('r_on', 2, 'fatia_clube') = 420 and ppsoma('r_on') = 930 and ppfecha('r_on'),
  jsonb_build_object('clube', ppv('r_on')->'clube', 'p1', ppf('r_on', 1, 'fatia_clube'), 'p2', ppf('r_on', 2, 'fatia_clube')));
delete from ag_clube_receb where barbearia_id = ppb() and descricao = 'Teste 050 março online';

-- ---------------------------------------------------------------- 6) quando não vale o relatório
-- o dono digitou o valor do clube
insert into ppr values ('r_dig', pprel('2017-03-01', '2017-03-31', '{"clube_recebido": "600"}'));
select chk('valor do clube digitado no Relatório: vale o digitado, dividido pelas horas (R$ 200 e R$ 400)',
  ppc('r_dig', 'usado') = 600 and ppc('r_dig', 'partes_relatorio') = 0
  and ppf('r_dig', 1, 'fatia_clube') = 200 and ppf('r_dig', 2, 'fatia_clube') = 400,
  jsonb_build_object('clube', ppv('r_dig')->'clube', 'p1', ppf('r_dig', 1, 'fatia_clube')));
-- as partes do relatório não fecham com o valor do mês (alguém entrou no cadastro depois de o mês ir para a agenda)
update ag_imp_meses set agenda_resumo = agenda_resumo || '{"clube_pool": 800}' where arquivo = 'Teste 050';
insert into ppr values ('r_nf', pprel('2017-03-01', '2017-03-31'));
insert into ppr values ('m_nf', to_jsonb(cardinality(ag_imp_partes_meses(ppb(), '2017-03-01', '2017-03-31'))));
update ag_imp_meses set agenda_resumo = agenda_resumo || '{"clube_pool": 900}' where arquivo = 'Teste 050';
select chk('partes do relatório que não fecham com o valor do clube do mês: o mês fica pelas horas (R$ 800 ÷ 3 h)',
  ppv('m_nf') = '0'::jsonb and ppc('r_nf', 'partes_relatorio') = 0 and ppc('r_nf', 'usado') = 800
  and ppf('r_nf', 1, 'fatia_clube') = 266.67 and ppf('r_nf', 2, 'fatia_clube') = 533.33,
  jsonb_build_object('clube', ppv('r_nf')->'clube', 'p1', ppf('r_nf', 1, 'fatia_clube'), 'p2', ppf('r_nf', 2, 'fatia_clube')));
-- mês que ainda não fechou: há lista de assinantes antes do fim dele
insert into ag_imp_assin_lotes(barbearia_id, arquivo, posicao, fim_em) values (ppb(), 'Teste 050', '2017-02-10', now());
insert into ppr values ('r_ab', pprel('2017-03-01', '2017-03-31'));
insert into ppr values ('m_ab', jsonb_build_object('meses', cardinality(ag_imp_partes_meses(ppb(), '2017-03-01', '2017-03-31')),
                                                   'base', ag_clube_base(ppb()), 'fechado', ag_clube_mes_do_relatorio(ppb(), '2017-03-31')));
delete from ag_imp_assin_lotes where barbearia_id = ppb() and arquivo = 'Teste 050';
select chk('mês que não fechou (há lista de assinantes antes do fim dele): não vale o relatório de lá',
  ppv('m_ab')->>'meses' = '0' and ppv('m_ab')->>'base' = '2017-02-01' and ppv('m_ab')->>'fechado' = 'false'
  and ppc('r_ab', 'partes_relatorio') = 0 and ppc('r_ab', 'agenda_servico') = 0,
  jsonb_build_object('m', ppv('m_ab'), 'clube', ppv('r_ab')->'clube'));
select chk('tirada a lista de mentira, o mês volta a valer pelo relatório',
  ag_imp_partes_meses(ppb(), '2017-03-01', '2017-03-31') = array(select id from ag_imp_meses where arquivo = 'Teste 050')
  and ag_imp_partes_meses(ppb(), '2017-03-02', '2017-03-31') = '{}'
  and ag_imp_partes_meses(ppb(), '2017-03-01', '2017-03-30') = '{}'
  and (select count(*) from ag_imp_partes(ppb(), ag_imp_partes_meses(ppb(), '2017-01-01', '2017-12-31'))) = 2
  and (select sum(valor) from ag_imp_partes(ppb(), ag_imp_partes_meses(ppb(), '2017-01-01', '2017-12-31'))) = 900);

-- ---------------------------------------------------------------- 7) equipe, escolha inválida, permissões e mensagens
insert into ppr values ('eq', ag_adm_filtrar(ppb(), jsonb_build_object('papel', 'barbeiro', 'barbeiro_id', ppid(1), 'perms', '{"faturamento": true}'::jsonb),
                                             'relatorio', '{}'::jsonb, pprel('2017-03-01', '2017-03-31')));
select chk('profissional que só vê o próprio faturamento: vê só a linha dele, com a parte do relatório (R$ 500), sem os números da casa',
  ppv('eq')->>'proprio' = 'true' and jsonb_array_length(ppv('eq')->'barbeiros') = 1
  and ppf('eq', 1, 'fatia_clube') = 500 and not (ppv('eq') ? 'clube') and not (ppv('eq') ? 'casa'), ppv('eq') - 'barbeiros');
insert into ppr values ('inv', pppor('qualquer'));
select chk('escolha inválida é recusada e não grava',
  ppv('inv')->>'ok' = 'false' and ppv('inv')->>'motivo' = 'clube_partes_por'
  and (select clube_partes_por from ag_config where barbearia_id = ppb()) = 'relatorio', ppv('inv'));
select chk('as funções novas ficam fechadas para o site e com search_path fixo',
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('ag_imp_partes_meses', 'ag_imp_partes')
      and array_to_string(p.proconfig, ',') like '%search_path=public%'
      and not has_function_privilege('anon', p.oid, 'execute')
      and not has_function_privilege('authenticated', p.oid, 'execute')) = 2);
select chk('nenhuma mensagem saiu (WhatsApp e app do cliente)',
  (select count(*) from ag_wa_saida) = (select wa from pp0) and (select count(*) from ag_app_fila) = (select app from pp0));

-- ---------------------------------------------------------------- limpeza
do $$
declare b uuid := ppb();
begin
  perform set_config('ag.imp', 'on', true);
  delete from ag_agendamento_servicos where agendamento_id in (select id from ag_agendamentos where cliente_nome = 'Comanda Teste 050');
  delete from ag_agendamentos where cliente_nome = 'Comanda Teste 050';
  delete from ag_imp_meses where barbearia_id = b and arquivo = 'Teste 050';
  delete from ag_imp_assin_lotes where barbearia_id = b and arquivo = 'Teste 050';
end $$;
delete from ag_clube_receb where barbearia_id = ppb() and assinante_chave = ppch();
delete from ag_clientes where barbearia_id = ppb() and chave like 'as:teste 050 %';
update ag_config set clube_partes_por = (select por from pp0) where barbearia_id = ppb();
select chk('limpeza: nada de mentira ficou, a escolha voltou ao que era e o relatório de hoje também',
  not exists(select 1 from ag_clube_receb where barbearia_id = ppb() and assinante_chave = ppch())
  and not exists(select 1 from ag_imp_meses where arquivo = 'Teste 050')
  and not exists(select 1 from ag_imp_resumo where profissional = 'Profissional Teste 050 Sem Cadastro')
  and not exists(select 1 from ag_imp_assin_lotes where arquivo = 'Teste 050')
  and not exists(select 1 from ag_agendamentos where cliente_nome = 'Comanda Teste 050')
  and (select count(*) from ag_clube_receb) = (select rec from pp0)
  and (select count(*) from ag_imp_assin_lotes) = (select lotes from pp0)
  and ag_clube_base(ppb()) is not distinct from (select base from pp0)
  and (select clube_partes_por from ag_config where barbearia_id = ppb()) = (select por from pp0)
  and ppsem(tt('relatorio', '{}')) = (select hoje from pp0));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
