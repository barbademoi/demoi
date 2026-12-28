\set QUIET on
-- ===== 054: Relatório lido no Agenda Serviço: produto com o preço no nome, valor do clube de lá e conferência =====
-- Tudo em abril/2017, com valores inventados. Nenhum cliente. Nada sai daqui.
truncate res;
create temp table cfr(k text primary key, v jsonb);
create or replace function cfb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create temp table cfp as select row_number() over (order by ordem, nome) n, id, nome, comissao_servico cs, comissao_produto cp, comissao_clube cc from ag_barbeiros where barbearia_id = cfb() and ativo order by ordem, nome limit 2;
create or replace function cfid(p int) returns uuid language sql as $$ select id from cfp where n = p $$;
create or replace function cfnome(p int) returns text language sql as $$ select nome from cfp where n = p $$;
create or replace function cfrel(p_extra jsonb default '{}') returns jsonb language sql as
$$ select tt('relatorio', '{"de":"2017-04-01","ate":"2017-04-30"}'::jsonb || p_extra) $$;
create or replace function cff(k0 text, p int, c text) returns numeric language sql as
$$ select (e->>c)::numeric from cfr, jsonb_array_elements(v->'barbeiros') e where k = k0 and e->>'barbeiro_id' = cfid(p)::text $$;
create or replace function cfc(k0 text, c text) returns text language sql as $$ select v->'clube'->>c from cfr where k = k0 $$;
-- "produto falta/ok" da prévia, em ordem
create or replace function cfprod(k0 text) returns text language sql as
$$ select coalesce(string_agg((p->>'barbeiro' = (select coalesce(nullif(btrim(apelido), ''), nome) from ag_barbeiros where id = cfid(1)))::int || ' ' || (p->>'produto') || ' ' || ((p->>'qtd_la')::int - (p->>'qtd')::int) || ' ' || ((p->>'valor_la')::numeric - (p->>'valor')::numeric) || ' ' || (p->>'ok'), '; ' order by p->>'barbeiro', p->>'produto'), '')
     from cfr, jsonb_array_elements(v->'antes'->'produtos') p where k = k0 $$;
create temp table cf0 as
select (select count(*) from ag_wa_saida) wa, (select count(*) from ag_app_fila) app, (select count(*) from ag_vendas_produtos) vd,
       (select count(*) from ag_pagamentos) pg, (select count(*) from ag_agendamentos) ag, (select count(*) from ag_clube_receb) rc,
       (select to_jsonb(c) from ag_config c where c.barbearia_id = cfb()) cfg;
insert into cfr select 'cfgp', tt('config_salvar', '{"clube_valor_por":"pagamento"}');

-- ---------------------------------------------------------------- nomes
select chk('054 o nome é comparado sem o preço, a pontuação e os acentos; parêntese que não é preço continua',
  ag_rel_as_limpo('Pomada Forte (R$ 30,00)') = 'Pomada Forte' and ag_rel_as_limpo('Xampu (4 em 1) (R$ 1.035,00) ') = 'Xampu (4 em 1)' and ag_rel_as_limpo('Xampu (4 em 1)') = 'Xampu (4 em 1)'
  and ag_rel_as_chave('Pomada Forte (R$ 30,00)') = ag_rel_as_chave('POMADA  FORTE.') and ag_rel_as_chave('Óleo-de Barba') = ag_rel_as_chave('oleo de barba (R$ 9,90)')
  and ag_rel_as_chave('Xampu (4 em 1) (R$ 35,00)') = ag_rel_as_chave('Xampu (4 em 1)') and ag_rel_as_chave('Xampu (2 em 1)') <> ag_rel_as_chave('Xampu (4 em 1)'), '{}');

-- ---------------------------------------------------------------- cenário
-- Clube: R$ 300 recebidos, 45 min de cada um dos 2 profissionais. Avulso: R$ 80 do profissional 1.
-- Produtos aqui: profissional 1: 1 pomada R$ 30 e 2 óleos R$ 70 (com desconto); profissional 2: 1 pomada R$ 30.
insert into ag_servicos(barbearia_id, nome, preco, duracao_min, is_clube, is_adicional, ativo) values (cfb(), 'Teste Cf Serv C', 0, 45, true, false, false);
insert into ag_produtos(barbearia_id, nome, preco, estoque, comissao_pct, ativo) values (cfb(), 'Teste Cf Pomada.', 30, 5, null, true), (cfb(), 'Teste Cf Óleo', 36, 5, null, true);
do $$
declare b uuid := cfb(); a uuid; i int;
begin
  insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao) values (b, '2017-04-05', 180, null, 'Pix', 'cf'), (b, '2017-04-06', 120, null, 'Pix', 'cf');
  for i in 1..2 loop
    insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, is_clube, status, origem)
    values (b, cfid(i), 'Teste Cf', '', 'as:cf' || i, '2017-04-10', '09:00', '09:45', 45, true, 'concluido', 'painel') returning id into a;
    insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
    select a, s.id, s.nome, 45, 0, 'principal', true, 0 from ag_servicos s where s.nome = 'Teste Cf Serv C' and s.barbearia_id = b;
  end loop;
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, is_clube, status, origem, total)
  values (b, cfid(1), 'Teste Cf', '', 'as:cf3', '2017-04-11', '10:00', '10:45', 45, false, 'concluido', 'painel', 80) returning id into a;
  insert into ag_agendamento_servicos(agendamento_id, nome, duracao_min, preco, tipo, is_clube, valor_final, comissao_pct, comissao_valor)
  values (a, 'Teste Cf Corte', 45, 80, 'principal', false, 80, (select cs from cfp where n = 1), round(80 * (select cs from cfp where n = 1) / 100, 2));
  insert into ag_vendas_produtos(barbearia_id, venda_ref, barbeiro_id, data, produto_id, nome, qtd, preco_unit, total, valor_final, comissao_pct, comissao_valor)
  select b, gen_random_uuid(), cfid(x.p), '2017-04-12', p.id, p.nome, x.q, p.preco, x.v, x.v, 20, round(x.v * 0.2, 2)
    from (values (1, 'Teste Cf Pomada.', 1, 30.00), (1, 'Teste Cf Óleo', 2, 70.00), (2, 'Teste Cf Pomada.', 1, 30.00)) x(p, n, q, v) join ag_produtos p on p.nome = x.n and p.barbearia_id = b;
end $$;
insert into cfr select 'antes', cfrel();

-- o Relatório de lá, no formato de verdade: "Produto (R$ preço)". Só faltam 2 pomadas do profissional 1.
-- Comissão de lá do profissional 1: serviços R$ 80 no % dele + clube R$ 90 + produtos R$ 160 a 10%
create or replace function cfarq(p_clube1 numeric, p_clube2 numeric, p_extra jsonb default '{}') returns jsonb language sql as $$
select jsonb_build_object('de', '2017-04-01', 'ate', '2017-04-30', 'lido_em', '2026-12-15T10:00:00Z', 'arquivo', 'cf.json', 'tem', '{"produtos":true}'::jsonb,
  'casa', jsonb_build_object('clube', p_clube1 + p_clube2),
  'partes', jsonb_build_array(jsonb_build_object('nome', cfnome(1), 'valor', p_clube1, 'comissao', 90, 'minutos', 45), jsonb_build_object('nome', cfnome(2), 'valor', p_clube2, 'comissao', 60, 'minutos', 30)),
  'planos', '[{"nome":"Cabelo (Comissão por hora)","qtd":2,"minutos":75}]'::jsonb,
  'produtos', jsonb_build_array(jsonb_build_object('nome', cfnome(1), 'produto', 'Teste Cf Pomada (R$ 30,00)', 'qtd', 3, 'valor', 90), jsonb_build_object('nome', cfnome(1), 'produto', 'Teste Cf Óleo (R$ 36,00)', 'qtd', 2, 'valor', 70),
                                jsonb_build_object('nome', cfnome(2), 'produto', 'Teste Cf Pomada (R$ 30,00)', 'qtd', 1, 'valor', 30)),
  'total', jsonb_build_array(jsonb_build_object('nome', cfnome(1), 'servicos', 80, 'produtos', 160, 'clube', p_clube1, 'comissoes', round(80 * (select cs from cfp where n = 1) / 100, 2) + 90 + 16),
                             jsonb_build_object('nome', cfnome(2), 'servicos', 0, 'produtos', 30, 'clube', p_clube2, 'comissoes', 66))) || p_extra $$;

-- ---------------------------------------------------------------- só o que falta
insert into cfr select 'prev', tt('rel_as_previa', cfarq(180, 120));
select chk('054 com o preço no nome, só aparece a venda que falta de verdade (nada do que já está aqui)',
  cfprod('prev') = '1 Teste Cf Pomada 2 60.00 true' and (select v->'grava'->>'vendas' = '1' and (v->'grava'->>'vendas_valor')::numeric = 60 from cfr where k = 'prev'), jsonb_build_object('p', cfprod('prev')));
-- mesmo pedindo tudo, o que já está aqui não entra de novo
insert into cfr select 'usar', tt('rel_as_usar', cfarq(180, 120) || jsonb_build_object('lancar', jsonb_build_array(cfid(1)::text || '|teste cf pomada', cfid(1)::text || '|teste cf oleo', cfid(2)::text || '|teste cf pomada')));
insert into cfr select 'depois', cfrel();
select chk('054 lança só ela, com o nome do cadastro e a comissão que o profissional tem no Relatório de lá',
  (select v->>'vendas' from cfr where k = 'usar') = '1'
  and (select count(*) = 1 and bool_and(v.nome = 'Teste Cf Pomada.' and v.qtd = 2 and v.valor_final = 60 and v.comissao_pct = 10 and v.comissao_valor = 6 and v.barbeiro_id = cfid(1)) from ag_vendas_produtos v where v.rel_as is not null and v.barbearia_id = cfb())
  and cff('depois', 1, 'produtos') = 160 and cff('depois', 2, 'produtos') = 30, (select jsonb_agg(jsonb_build_object('n', v.nome, 'q', v.qtd, 'v', v.valor_final, 'c', v.comissao_pct)) from ag_vendas_produtos v where v.rel_as is not null));
insert into cfr select 'usar2', tt('rel_as_usar', cfarq(180, 120));
insert into cfr select 'conf', tt('rel_as_conferir', '{"de":"2017-04-01","ate":"2017-04-30"}');
select chk('054 usar de novo não repete; a conferência não aponta mais nenhum produto',
  (select v->>'vendas' from cfr where k = 'usar2') = '0' and (select v->'depois'->'produtos' from cfr where k = 'usar2') = '[]' and (select v->'produtos' from cfr where k = 'conf') = '[]', (select v->'produtos' from cfr where k = 'conf'));
-- as vendas já gravadas aqui a 20% não mudam; como serviços e produtos são iguais aos de lá, o total de comissão é o de lá (acerto de R$ 10)
select chk('054 a conferência guarda o Relatório de lá e compara agora, profissional por profissional',
  (select v->>'tem' = 'true' and v->>'usada' = 'true' and v->'clube' @> '{"la":300,"aqui":300,"bate":true,"falta":0}' from cfr where k = 'conf')
  and (select l @> '{"servicos":80,"servicos_la":80,"produtos":160,"produtos_la":160,"clube":180,"clube_la":180}' and (l->>'comissao')::numeric = (l->>'comissao_la')::numeric from cfr, jsonb_array_elements(v->'linhas') l where k = 'conf' and l->>'barbeiro_id' = cfid(1)::text)
  and (select l @> '{"produtos":30,"produtos_la":30,"clube":120,"clube_la":120,"comissao":66,"comissao_la":66}' from cfr, jsonb_array_elements(v->'linhas') l where k = 'conf' and l->>'barbeiro_id' = cfid(2)::text)
  and cff('depois', 1, 'acerto_la') = -10 and cff('depois', 2, 'acerto_la') = 0 and cff('depois', 1, 'comissao_produtos') = 26
  and (tt('rel_as_conferir', '{"de":"2017-04-01","ate":"2017-04-29"}')) = '{"ok":true,"tem":false,"perto":{"de":"2017-04-01","ate":"2017-04-30"}}'
  and (tt('rel_as_conferir', '{"de":"2017-05-01","ate":"2017-05-29"}'))->'perto' = 'null', (select v from cfr where k = 'conf'));
select chk('054 com a leitura em uso, as horas de lá aparecem ao lado das daqui',
  cfc('depois', 'horas_la')::numeric = 1.25 and cfc('depois', 'valor_hora_la')::numeric = 240 and cff('depois', 1, 'horas_la') = 0.75 and cff('depois', 2, 'horas_la') = 0.5 and cff('depois', 2, 'horas_clube') = 0.75
  and cfc('antes', 'horas_la') is null and cff('antes', 1, 'horas_la') is null and cfc('depois', 'leitura_falta')::numeric = 0, (select v->'clube' from cfr where k = 'depois'));
-- com uma venda a mais aqui, os produtos já não são os de lá: sem acerto, e a diferença aparece
insert into ag_vendas_produtos(barbearia_id, venda_ref, barbeiro_id, data, nome, qtd, preco_unit, total, valor_final, comissao_pct, comissao_valor) values (cfb(), gen_random_uuid(), cfid(1), '2017-04-13', 'Teste Cf Extra', 1, 10, 10, 10, 20, 2);
insert into cfr select 'extra', cfrel();
delete from ag_vendas_produtos where barbearia_id = cfb() and nome = 'Teste Cf Extra';
select chk('054 se os produtos ou serviços daqui não são os de lá, a comissão não é forçada', cff('extra', 1, 'acerto_la') = 0 and cff('extra', 1, 'comissao_produtos') = 28 and cff('extra', 2, 'acerto_la') = 0, (select v->'barbeiros' from cfr where k = 'extra'));
insert into cfr select 'tira', tt('rel_as_tirar', jsonb_build_object('id', id)) from ag_rel_as where barbearia_id = cfb() and inicio = '2017-04-01';

-- ---------------------------------------------------------------- nome trocado e o que não cabe na diferença
insert into cfr select 'troca', tt('rel_as_previa', cfarq(180, 120, jsonb_build_object('produtos', jsonb_build_array(
  jsonb_build_object('nome', cfnome(1), 'produto', 'Teste Cf Pomada (R$ 30,00)', 'qtd', 1, 'valor', 30), jsonb_build_object('nome', cfnome(1), 'produto', 'Teste Cf Óleo (R$ 36,00)', 'qtd', 2, 'valor', 70),
  jsonb_build_object('nome', cfnome(2), 'produto', 'Teste Cf Pomada Nova (R$ 30,00)', 'qtd', 1, 'valor', 30)))));
insert into cfr select 'naocabe', tt('rel_as_previa', cfarq(180, 120, jsonb_build_object('lancar', jsonb_build_array(cfid(2)::text || '|teste cf pomada nova', cfid(2)::text || '|teste cf cera'), 'produtos', jsonb_build_array(
  jsonb_build_object('nome', cfnome(1), 'produto', 'Teste Cf Pomada (R$ 30,00)', 'qtd', 1, 'valor', 30), jsonb_build_object('nome', cfnome(1), 'produto', 'Teste Cf Óleo (R$ 36,00)', 'qtd', 2, 'valor', 70),
  jsonb_build_object('nome', cfnome(2), 'produto', 'Teste Cf Pomada Nova (R$ 30,00)', 'qtd', 1, 'valor', 30), jsonb_build_object('nome', cfnome(2), 'produto', 'Teste Cf Cera (R$ 50,00)', 'qtd', 1, 'valor', 50)))));
select chk('054 mesmo total com nome trocado: nada a lançar; se passaria da diferença do profissional, mostra mas não lança nem se pedirem',
  cfprod('troca') = '' and (select v->'grava'->>'vendas' from cfr where k = 'troca') = '0'
  and cfprod('naocabe') = '0 Teste Cf Cera 1 50.00 false; 0 Teste Cf Pomada Nova 1 30.00 false; 0 Teste Cf Pomada. -1 -30.00 false' and (select v->'grava'->>'vendas' from cfr where k = 'naocabe') = '0',
  jsonb_build_object('t', cfprod('troca'), 'n', cfprod('naocabe')));
-- sem a aba Total, a comissão é a do cadastro; percentual que não fecha também
select chk('054 sem a aba Total, ou se a conta não dá um percentual redondo, vale a comissão do cadastro',
  ag_rel_as_pct_prod(cfb(), cfarq(180, 120) - 'total', cfid(1)) is null and ag_rel_as_pct_prod(cfb(), cfarq(180, 120), cfid(1)) = 10 and ag_rel_as_pct_prod(cfb(), cfarq(180, 120), cfid(2)) = 20
  and ag_rel_as_pct_prod(cfb(), jsonb_set(cfarq(180, 120), '{total,0,comissoes}', '147.13'), cfid(1)) is null, jsonb_build_object('1', ag_rel_as_pct_prod(cfb(), cfarq(180, 120), cfid(1))));

-- ---------------------------------------------------------------- lá já entrou mais dinheiro do clube
insert into cfr select 'mais', tt('rel_as_usar', cfarq(200.01, 150, '{"casa":{"clube":"350.00"},"produtos":[],"tem":{}}'));
insert into cfr select 'rmais', cfrel();
insert into cfr select 'rmaior', tt('relatorio', '{"de":"2017-04-01","ate":"2017-05-31"}');
insert into cfr select 'cmais', tt('rel_as_conferir', '{"de":"2017-04-01","ate":"2017-04-30"}');
insert into cfr select 'cfgv', tt('config_salvar', '{"clube_valor_por":"vencimento"}');
insert into cfr select 'rvenc', cfrel();
insert into cfr select 'cfgp2', tt('config_salvar', '{"clube_valor_por":"pagamento"}');
select chk('054 lá entrou mais do que foi lançado aqui: no período da leitura vale o valor de lá (coluna Casa, sem o centavo da soma)',
  cfc('rmais', 'usado')::numeric = 350 and cfc('rmais', 'leitura_falta')::numeric = 50 and cfc('rmais', 'leitura_inteira') = 'true' and cfc('rmais', 'leitura_velha') = 'false'
  and cff('rmais', 1, 'fatia_clube') = 200.01 and cff('rmais', 2, 'fatia_clube') = 150 and cff('rmais', 1, 'comissao_clube') = 90 and cff('rmais', 2, 'comissao_clube') = 60
  and (select (v->>'bruto')::numeric from cfr where k = 'rmais') = (select (v->>'bruto')::numeric + 50 from cfr where k = 'antes')
  and (select v->>'usada' = 'true' and v->'clube' @> '{"la":350.01,"aqui":300,"bate":false,"falta":50.01}' from cfr where k = 'cmais'), (select v->'clube' from cfr where k = 'rmais'));
select chk('054 num período maior, ou com o valor do clube pelo vencimento, não inventa: vale o que está lançado aqui',
  cfc('rmaior', 'usado')::numeric = 300 and cfc('rmaior', 'leituras') = '0' and cfc('rmaior', 'leitura_falta')::numeric = 0 and cfc('rvenc', 'leituras') = '0' and cfc('rvenc', 'usado')::numeric = cfc('antes', 'usado')::numeric,
  jsonb_build_object('maior', (select v->'clube' from cfr where k = 'rmaior'), 'venc', cfc('rvenc', 'usado')));
insert into cfr select 'digit', cfrel('{"clube_recebido":1000}');
insert into ag_clube_receb(barbearia_id, data, valor, forma_nome, descricao) values (cfb(), '2017-04-20', 60, 'Pix', 'cf2');
insert into cfr select 'velha', cfrel();
insert into cfr select 'cvelha', tt('rel_as_conferir', '{"de":"2017-04-01","ate":"2017-04-30"}');
delete from ag_clube_receb where barbearia_id = cfb() and descricao = 'cf2';
select chk('054 aqui há mais do que na leitura: ela é velha e fica fora de uso; o valor digitado continua valendo mais que tudo',
  cfc('velha', 'usado')::numeric = 360 and cfc('velha', 'leituras') = '0' and cfc('velha', 'leitura_velha') = 'true' and (select v->>'usada' = 'false' and v->'clube'->>'falta' = '0' from cfr where k = 'cvelha')
  and cfc('digit', 'usado')::numeric = 1000 and cfc('digit', 'leituras') = '0', (select v->'clube' from cfr where k = 'velha'));

-- ---------------------------------------------------------------- mês fechado do relatório: o total de comissão é o de lá
-- fevereiro/2017: profissional 1 com R$ 500 de clube e R$ 80 de serviço, e R$ 25 a menos de comissão lá; profissional 2 igual
do $$
declare b uuid := cfb(); m0 uuid; a uuid; i int;
begin
  perform set_config('ag.imp', 'on', true);
  insert into ag_imp_meses(barbearia_id, origem, mes, inicio, fim, arquivo, total, na_agenda, agenda_em, agenda_resumo)
  values (b, 'agenda_servico', '2017-02-01', '2017-02-01', '2017-02-28', 'Teste 054', '{}', true, now(), '{"clube_pool": 900, "clube_min": 90}') returning id into m0;
  insert into ag_imp_resumo(mes_id, ordem, profissional, servicos, assinaturas, comissoes)
  select m0, n, nome, case n when 1 then 80 else 0 end, case n when 1 then 500 else 400 end, case n when 1 then 500 * cc / 100 + 80 * cs / 100 - 25 else 400 * cc / 100 end from cfp;
  for i in 1..3 loop
    insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, is_clube, origem, status, total, imp_mes_id)
    values (b, cfid(least(i, 2)), 'Teste Cf', '', 'as:teste cf ' || i, '2017-02-10', time '09:00' + i * interval '1 hour', time '09:45' + i * interval '1 hour', 45, i < 3, 'agenda_servico', 'concluido', case i when 3 then 80 else 0 end, m0) returning id into a;
    if i = 3 then update ag_agendamentos set barbeiro_id = cfid(1) where id = a; end if;
    insert into ag_agendamento_servicos(agendamento_id, nome, duracao_min, preco, tipo, is_clube, valor_final, comissao_pct, comissao_valor)
    select a, case i when 3 then 'Teste Cf Corte' else 'Teste Cf Serv C' end, 45, case i when 3 then 80 else 0 end, 'principal', i < 3, case i when 3 then 80 else 0 end, cs, case i when 3 then 80 * cs / 100 end from cfp where n = 1;
  end loop;
end $$;
create temp table cfe as select n, cc, cs from cfp;
insert into cfr select 'fev', tt('relatorio', '{"de":"2017-02-01","ate":"2017-02-28"}');
insert into cfr select 'fevp', tt('relatorio', '{"de":"2017-02-01","ate":"2017-02-20"}');
insert into cfr select 'fevm', tt('relatorio', '{"de":"2017-02-01","ate":"2017-04-30"}');
insert into cfr select 'cfh', tt('config_salvar', '{"clube_partes_por":"horas"}');
insert into cfr select 'fevh', tt('relatorio', '{"de":"2017-02-01","ate":"2017-02-28"}');
insert into cfr select 'cfh2', tt('config_salvar', '{"clube_partes_por":"relatorio"}');
select chk('054 mês fechado: o total de comissão é o do relatório de lá, com o acerto à mostra; num período maior ele continua',
  cff('fev', 1, 'fatia_clube') = 500 and cff('fev', 1, 'acerto_la') = -25 and cff('fev', 2, 'acerto_la') = 0
  and cff('fev', 1, 'total_comissao') = (select 500 * cc / 100 + 80 * cs / 100 - 25 from cfe where n = 1) and cff('fev', 2, 'total_comissao') = (select 400 * cc / 100 from cfe where n = 2)
  and (select (v->>'comissoes')::numeric = (select sum((e->>'total_comissao')::numeric) from jsonb_array_elements(v->'barbeiros') e) and (v->>'casa')::numeric = (v->>'bruto')::numeric - (v->>'comissoes')::numeric - (v->>'taxas')::numeric from cfr where k = 'fev')
  and cff('fevm', 1, 'acerto_la') = -25, (select v->'barbeiros' from cfr where k = 'fev'));
select chk('054 pedaço do mês, ou a opção "pelas horas do painel": sem acerto',
  coalesce(cff('fevp', 1, 'acerto_la'), 0) = 0 and cff('fevh', 1, 'acerto_la') = 0, jsonb_build_object('p', cff('fevp', 1, 'acerto_la'), 'h', cff('fevh', 1, 'acerto_la')));
update ag_imp_resumo r set comissoes = 0 from ag_imp_meses m where m.id = r.mes_id and m.arquivo = 'Teste 054';
insert into cfr select 'fev0', tt('relatorio', '{"de":"2017-02-01","ate":"2017-02-28"}');
select chk('054 relatório importado sem as comissões: não zera a de ninguém', cff('fev0', 1, 'acerto_la') = 0 and cff('fev0', 1, 'total_comissao') > 0, '{}');
do $$
begin
  perform set_config('ag.imp', 'on', true);
  delete from ag_agendamentos where barbearia_id = cfb() and cliente_nome = 'Teste Cf' and data = '2017-02-10';
  delete from ag_imp_meses where barbearia_id = cfb() and arquivo = 'Teste 054';
end $$;
delete from ag_clientes where barbearia_id = cfb() and chave like 'as:teste cf %';

-- ---------------------------------------------------------------- permissões
select chk('054 a conferência é só do dono, e nada novo fica aberto ao site',
  not ag_adm_permite_extra(cfb(), jsonb_build_object('papel', 'equipe', 'barbeiro_id', cfid(1), 'perms', '{"relatorios":true,"caixa":true,"config":true,"clube":true}'::jsonb), 'rel_as_conferir', '{}')
  and not exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and (p.proname like 'ag\_rel\_as%' or p.proname like 'ag\_x\_rel\_as%' or p.proname = 'ag_imp_acerto')
                  and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))), '{}');

-- ---------------------------------------------------------------- limpeza
insert into cfr select 'tira2', tt('rel_as_tirar', jsonb_build_object('id', id)) from ag_rel_as where barbearia_id = cfb() and inicio = '2017-04-01';
insert into cfr select 'cfgfim', tt('config_salvar', jsonb_build_object('clube_valor_por', (select cfg->>'clube_valor_por' from cf0)));
delete from ag_agendamentos where barbearia_id = cfb() and data in ('2017-04-10', '2017-04-11') and cliente_nome = 'Teste Cf';
delete from ag_clube_receb where barbearia_id = cfb() and descricao = 'cf';
delete from ag_vendas_produtos where barbearia_id = cfb() and nome like 'Teste Cf %';
delete from ag_produtos where barbearia_id = cfb() and nome like 'Teste Cf %';
delete from ag_servicos where barbearia_id = cfb() and nome like 'Teste Cf %';
select chk('054 limpeza: nada sobrou, as configurações voltaram e nenhuma mensagem saiu',
  (select count(*) from ag_agendamentos) = (select ag from cf0) and (select count(*) from ag_clube_receb) = (select rc from cf0) and (select count(*) from ag_vendas_produtos) = (select vd from cf0)
  and (select count(*) from ag_pagamentos) = (select pg from cf0) and (select count(*) from ag_wa_saida) = (select wa from cf0) and (select count(*) from ag_app_fila) = (select app from cf0)
  and not exists(select 1 from ag_rel_as where barbearia_id = cfb() and inicio = '2017-04-01')
  and (select to_jsonb(c) - 'atualizado_em' from ag_config c where c.barbearia_id = cfb()) = (select cfg - 'atualizado_em' from cf0),
  jsonb_build_object('pg', (select count(*) from ag_pagamentos) - (select pg from cf0), 'vd', (select count(*) from ag_vendas_produtos) - (select vd from cf0)));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
