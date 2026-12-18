\set QUIET on
-- ===== Histórico importado do Agenda Serviço (031) =====
-- Roda depois de teste_fotos.sql, com a 031 aplicada logo antes.
-- Usa tt e chk (teste_local.sql) e te/te_entrar (teste_equipe.sql), que continuam valendo nesta sessão.
-- A Lu Equipe (11900000520, senha tesoura5, sem Relatórios) vem de teste_vagas_credito.sql.
-- Tudo aqui é de mentira: mês de agosto de 2026, clientes "Cliente Teste ...", valores pequenos.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table im_r(k text primary key, v jsonb);
create or replace function imr(p text) returns jsonb language sql as $$ select v from im_r where k = p $$;
create or replace function imok(k text) returns boolean language sql as $$ select coalesce((imr(k)->>'ok')::boolean, false) $$;
create or replace function immot(k text) returns text language sql as $$ select imr(k)->>'motivo' $$;
create or replace function imb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function imbarb(p text) returns uuid language sql as $$ select id from ag_barbeiros where barbearia_id = imb() and nome = p $$;
-- quantas linhas existem nas tabelas que a importação NÃO pode tocar
create or replace function im_fora() returns jsonb language sql as $$
  select jsonb_build_object('agendamentos', (select count(*) from ag_agendamentos), 'pagamentos', (select count(*) from ag_pagamentos),
    'vendas', (select count(*) from ag_vendas_produtos), 'whatsapp', (select count(*) from ag_wa_saida),
    'clube', (select count(*) from ag_clube_receb)) $$;
-- a página 1 de mentira (o total de comissões difere 1 centavo da soma das linhas, como acontece no Agenda Serviço)
create or replace function im_cab(p_extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('mes', '2026-08', 'inicio', '2026-08-01', 'fim', '2026-08-31', 'arquivo', 'Relatório de teste',
    'resumo', jsonb_build_array(
      jsonb_build_object('profissional', 'Caíque', 'servicos', '100.00', 'produtos', '30.00', 'assinaturas', '200.00',
                         'bruto', '330.00', 'comissoes', '150.00', 'liquido', '180.00'),
      jsonb_build_object('profissional', ' Zé ', 'servicos', '50.00', 'produtos', '0.00', 'assinaturas', '100.00',
                         'bruto', '150.00', 'comissoes', '70.00', 'liquido', '80.00'),
      jsonb_build_object('profissional', 'Casa Teste', 'servicos', '0.00', 'produtos', '20.00', 'assinaturas', '0.00',
                         'bruto', '20.00', 'comissoes', '4.00', 'liquido', '16.00')),
    'total', jsonb_build_object('servicos', '150.00', 'produtos', '50.00', 'assinaturas', '300.00', 'bruto', '500.00',
                                'comissoes', '224.01', 'liquido', '275.99'),
    'formas', jsonb_build_array(
      jsonb_build_object('forma', 'Pix', 'bruto', '120.00', 'taxa_pct', '0.99', 'liquido', '118.81'),
      jsonb_build_object('forma', 'Dinheiro', 'bruto', '80.00', 'taxa_pct', '0', 'liquido', '80.00'))) || p_extra $$;
create or replace function im_s(p_data text, p_hora text, p_prof text, p_serv text, p_valor text, p_clube boolean, p_forma text, p_cli text)
returns jsonb language sql as $$
  select jsonb_build_object('data', p_data, 'hora', p_hora, 'profissional', p_prof, 'servico', p_serv, 'valor', p_valor,
                            'clube', p_clube, 'forma', p_forma, 'cliente', p_cli) $$;
insert into im_r values ('fora0', im_fora());
insert into im_r values ('rel0', tt('relatorio', jsonb_build_object('de', '2026-08-01', 'ate', '2026-08-31')));
select chk('preparo: nenhum mês importado ainda e os profissionais do teste existem',
  not exists(select 1 from ag_imp_meses) and imbarb('Caique') is not null and imbarb('Zé Lucas') is not null and imok('rel0'));

-- ---------------------------------------------------------------- 1) carga: o mês (página 1)
insert into im_r values ('c0', ag_imp_mes_criar('00000000-0000-4000-8000-000000000031', im_cab()));
insert into im_r values ('c1', ag_imp_mes_criar(imb(), im_cab('{"mes":"2026-13"}')));
insert into im_r values ('c2', ag_imp_mes_criar(imb(), im_cab('{"fim":"2026-09-01"}')));
insert into im_r values ('c3', ag_imp_mes_criar(imb(), im_cab('{"inicio":"2026-08-20","fim":"2026-08-10"}')));
insert into im_r values ('c4', ag_imp_mes_criar(imb(), im_cab('{"resumo":[]}')));
select chk('carga: recusa barbearia que não existe, mês inválido, período fora do mês ou invertido e página 1 vazia',
  immot('c0') = 'barbearia' and immot('c1') = 'mes' and immot('c2') = 'periodo' and immot('c3') = 'periodo' and immot('c4') = 'resumo'
  and not exists(select 1 from ag_imp_meses),
  jsonb_build_array(imr('c0'), imr('c1'), imr('c2'), imr('c3'), imr('c4')));
insert into im_r values ('m1', ag_imp_mes_criar(imb(), im_cab()));
select (imr('m1')->>'mes_id') as im_mes \gset
select chk('carga: cria o mês com 3 linhas da página 1 e avisa quem não tem cadastro (a casa)',
  imok('m1') and (imr('m1')->>'profissionais')::int = 3 and imr('m1')->'sem_cadastro' = '["Casa Teste"]'::jsonb
  and (select count(*) from ag_imp_formas where mes_id = :'im_mes') = 2, imr('m1'));
select chk('carga: "Caíque" acha o Caique (sem acento) e "Zé" acha o Zé Lucas pelo apelido',
  (select barbeiro_id from ag_imp_resumo where mes_id = :'im_mes' and profissional = 'Caíque') = imbarb('Caique')
  and (select barbeiro_id from ag_imp_resumo where mes_id = :'im_mes' and profissional = 'Zé') = imbarb('Zé Lucas')
  and (select barbeiro_id from ag_imp_resumo where mes_id = :'im_mes' and profissional = 'Casa Teste') is null);
insert into im_r values ('m2', ag_imp_mes_criar(imb(), im_cab()));
select chk('carga: o mesmo mês de novo é recusado (sem "substituir")',
  immot('m2') = 'ja_importado' and (select count(*) from ag_imp_meses) = 1, imr('m2'));

-- ---------------------------------------------------------------- 2) carga: as linhas
insert into im_r values ('l0', ag_imp_linhas(imb(), jsonb_build_object('mes_id', :'im_mes',
  'servicos', jsonb_build_array(im_s('2026-08-03', '09:00', 'Caíque', 'X', '10.00', false, 'Pix', 'Cliente Teste Um'),
                                im_s('2026-09-01', '09:00', 'Caíque', 'X', '10.00', false, 'Pix', 'Cliente Teste Um')))));
insert into im_r values ('l1', ag_imp_linhas(imb(), jsonb_build_object('mes_id', :'im_mes',
  'servicos', jsonb_build_array(im_s('2026-08-03', '09:00', ' ', 'X', '10.00', false, 'Pix', 'Cliente Teste Um')))));
insert into im_r values ('l2', ag_imp_linhas(imb(), jsonb_build_object('mes_id', gen_random_uuid(),
  'servicos', jsonb_build_array(im_s('2026-08-03', '09:00', 'Caíque', 'X', '10.00', false, 'Pix', 'Cliente Teste Um')))));
insert into im_r values ('l3', ag_imp_linhas('00000000-0000-4000-8000-000000000031', jsonb_build_object('mes_id', :'im_mes',
  'servicos', jsonb_build_array(im_s('2026-08-03', '09:00', 'Caíque', 'X', '10.00', false, 'Pix', 'Cliente Teste Um')))));
select chk('linhas: uma linha fora do mês ou sem profissional recusa a parte inteira; mês de outra barbearia não é achado',
  immot('l0') = 'linha_fora_do_mes' and immot('l1') = 'linha_fora_do_mes' and immot('l2') = 'nao_encontrado' and immot('l3') = 'nao_encontrado'
  and not exists(select 1 from ag_imp_servicos), jsonb_build_array(imr('l0'), imr('l1'), imr('l2'), imr('l3')));
insert into im_r values ('l4', ag_imp_linhas(imb(), jsonb_build_object('mes_id', :'im_mes',
  'servicos', jsonb_build_array(
    im_s('2026-08-03', '09:00', 'Caíque', '-CORTE DE CABELO', '45.00', false, 'Pix', 'Cliente Teste Um'),
    im_s('2026-08-03', '09:00', 'Caíque', 'SOBRANCELHA', '15.00', false, 'Pix', 'Cliente Teste Um'),
    im_s('2026-08-03', '10:00', 'Caíque', 'CABELO CLUBE', '0', true, '', 'Cliente Teste Dois'),
    im_s('2026-08-04', '09:00', 'Zé', 'CABELO CLUBE', '0', true, '', 'Cliénte Teste Três'),
    im_s('2026-08-10', '11:00', 'Caíque', 'corte de cabelo', '40.00', false, 'Dinheiro', 'Cliente Teste Um'),
    im_s('2026-08-04', '15:00', 'Zé', '', '13.50', false, 'Dinheiro', 'Cliente Teste Quatro'),
    im_s('2026-08-05', '09:00', 'Zé', 'BARBA CLUBE', '0', true, '', 'Cliente_100%')),
  'produtos', jsonb_build_array(
    jsonb_build_object('data', '2026-08-03', 'profissional', 'Caíque', 'produto', 'POMADA MODELADORA', 'qtd', 2, 'valor', '70.00', 'cliente', 'Cliente Teste Um'),
    jsonb_build_object('data', '2026-08-12', 'profissional', 'Casa Teste', 'produto', 'ÓLEO DE BARBA', 'qtd', 1, 'valor', '25.00', 'cliente', 'Cliente Teste Cinco')))));
select chk('linhas: grava 7 serviços e 2 produtos e devolve as somas para conferir com a página 1',
  imok('l4') and (imr('l4')->>'servicos')::int = 7 and (imr('l4')->>'produtos')::int = 2
  and (imr('l4')->>'valor_servicos')::numeric = 113.50 and (imr('l4')->>'valor_produtos')::numeric = 95.00, imr('l4'));
select chk('linhas: cada linha fica ligada ao profissional certo (a casa fica sem profissional)',
  (select count(*) from ag_imp_servicos where mes_id = :'im_mes' and barbeiro_id = imbarb('Caique')) = 4
  and (select count(*) from ag_imp_servicos where mes_id = :'im_mes' and barbeiro_id = imbarb('Zé Lucas')) = 3
  and (select barbeiro_id from ag_imp_produtos where mes_id = :'im_mes' and profissional = 'Casa Teste') is null);
select chk('importar não cria agendamento, pagamento, venda, mensagem nem recebimento do clube',
  im_fora() = imr('fora0'), jsonb_build_object('antes', imr('fora0'), 'depois', im_fora()));
insert into im_r values ('rel1', tt('relatorio', jsonb_build_object('de', '2026-08-01', 'ate', '2026-08-31')));
select chk('o relatório do sistema novo do mesmo período não muda',
  imok('rel1') and imr('rel1')->'bruto' = imr('rel0')->'bruto' and imr('rel1')->'comissoes' = imr('rel0')->'comissoes',
  jsonb_build_object('antes', imr('rel0')->'bruto', 'depois', imr('rel1')->'bruto'));

-- ---------------------------------------------------------------- 3) painel do dono: os meses e um mês
insert into im_r values ('p1', tt('imp_meses'));
select chk('meses: um mês, com os totais da coluna Total da página 1 (comissões 224,01, não a soma 224,00)',
  imok('p1') and jsonb_array_length(imr('p1')->'meses') = 1 and imr('p1')->'meses'->0->>'mes' = '2026-08-01'
  and (imr('p1')->'meses'->0->>'comissoes')::numeric = 224.01 and (imr('p1')->'meses'->0->>'liquido')::numeric = 275.99
  and (imr('p1')->'meses'->0->>'bruto')::numeric = 500.00, imr('p1'));
select chk('meses: 6 atendimentos (corte + sobrancelha do mesmo cliente e horário contam 1) e 3 por profissional',
  (imr('p1')->'meses'->0->>'atendimentos')::int = 6
  and (select (e->>'atendimentos')::int from jsonb_array_elements(imr('p1')->'meses'->0->'profissionais') e where e->>'profissional' = 'Caíque') = 3
  and (select (e->>'atendimentos')::int from jsonb_array_elements(imr('p1')->'meses'->0->'profissionais') e where e->>'profissional' = 'Zé') = 3
  and (select (e->>'atendimentos')::int from jsonb_array_elements(imr('p1')->'meses'->0->'profissionais') e where e->>'profissional' = 'Casa Teste') = 0,
  imr('p1')->'meses'->0->'profissionais');
insert into im_r values ('p2', tt('imp_mes', '{"mes":"2026-08"}'));
select chk('mês: taxas 1,19 (das formas de pagamento) e fica pra casa = líquido − taxas = 274,80',
  imok('p2') and (imr('p2')->'totais'->>'taxas')::numeric = 1.19 and (imr('p2')->'totais'->>'casa')::numeric = 274.80
  and (imr('p2')->'totais'->>'produtos_tabela')::numeric = 95.00 and imr('p2')->>'arquivo' = 'Relatório de teste', imr('p2')->'totais');
select chk('mês: contagens (7 linhas, 6 atendimentos, 3 do clube, 3 avulsos, 1 sem nome, 3 produtos, 4 dias)',
  imr('p2')->'contagem' @> '{"linhas":7,"atendimentos":6,"clube":3,"avulso":3,"sem_nome":1,"produtos_linhas":2,"produtos_qtd":3,"dias_trabalhados":4}'::jsonb,
  imr('p2')->'contagem');
select chk('mês: por profissional (Caíque: 3 atendimentos, 1 do clube; produtos 30 na página 1 e 70 pelo preço de tabela)',
  (select e @> '{"atendimentos":3,"clube":1,"avulso":2}'::jsonb and (e->>'produtos')::numeric = 30 and (e->>'produtos_tabela')::numeric = 70
     from jsonb_array_elements(imr('p2')->'profissionais') e where e->>'profissional' = 'Caíque'),
  imr('p2')->'profissionais');
select chk('mês: formas de pagamento com a taxa de cada uma',
  jsonb_array_length(imr('p2')->'formas') = 2 and imr('p2')->'formas'->0->>'forma' = 'Pix'
  and (imr('p2')->'formas'->0->>'taxa')::numeric = 1.19 and (imr('p2')->'formas'->0->>'taxa_pct')::numeric = 0.99, imr('p2')->'formas');
select chk('mês: serviços mais feitos juntam "-CORTE DE CABELO" e "corte de cabelo" (2x, R$ 85) e marcam o do clube',
  ag_imp_norm(imr('p2')->'top_servicos'->0->>'nome') = 'corte de cabelo' and (imr('p2')->'top_servicos'->0->>'qtd')::int = 2
  and (imr('p2')->'top_servicos'->0->>'valor')::numeric = 85 and (imr('p2')->'top_servicos'->0->>'clube')::boolean = false
  and (select (e->>'clube')::boolean and (e->>'qtd')::int = 2 from jsonb_array_elements(imr('p2')->'top_servicos') e where e->>'nome' = 'CABELO CLUBE')
  and exists(select 1 from jsonb_array_elements(imr('p2')->'top_servicos') e where e->>'nome' = ''),
  imr('p2')->'top_servicos');
select chk('mês: produtos mais vendidos (pomada 2 un)',
  imr('p2')->'top_produtos'->0->>'nome' = 'POMADA MODELADORA' and (imr('p2')->'top_produtos'->0->>'qtd')::int = 2, imr('p2')->'top_produtos');
select chk('mês: dias da semana (segunda 3 atendimentos em 2 dias; terça 2; quarta 1)',
  imr('p2')->'dias' = '[{"dia":1,"clube":1,"datas":2,"atendimentos":3},{"dia":2,"clube":1,"datas":1,"atendimentos":2},{"dia":3,"clube":1,"datas":1,"atendimentos":1}]'::jsonb,
  imr('p2')->'dias');
insert into im_r values ('p3', tt('imp_mes', '{"mes":"2026-07"}'));
insert into im_r values ('p4', tt('imp_mes', '{"mes":"julho"}'));
select chk('mês que não foi importado (ou escrito errado) não é achado', immot('p3') = 'nao_encontrado' and immot('p4') = 'nao_encontrado',
  jsonb_build_array(imr('p3'), imr('p4')));
select chk('outra barbearia não vê nada deste histórico',
  ag_x_imp_meses('00000000-0000-4000-8000-000000000031', '{}')->'meses' = '[]'::jsonb
  and ag_x_imp_mes('00000000-0000-4000-8000-000000000031', '{"mes":"2026-08"}')->>'motivo' = 'nao_encontrado'
  and (ag_x_imp_busca('00000000-0000-4000-8000-000000000031', '{"q":"cliente"}')->>'total')::int = 0);

-- ---------------------------------------------------------------- 4) procurar
insert into im_r values ('b1', tt('imp_busca', '{"q":"cliente teste um"}'));
select chk('procurar cliente: 3 serviços e 1 produto, do mais novo para o mais velho',
  imok('b1') and (imr('b1')->>'total')::int = 4 and jsonb_array_length(imr('b1')->'linhas') = 4
  and imr('b1')->'linhas'->0->>'data' = '2026-08-10' and imr('b1')->'linhas'->0->>'tipo' = 'servico'
  and exists(select 1 from jsonb_array_elements(imr('b1')->'linhas') e where e->>'tipo' = 'produto' and (e->>'qtd')::int = 2), imr('b1'));
insert into im_r values ('b2', tt('imp_busca', '{"q":"  TRÊS "}'));
insert into im_r values ('b3', tt('imp_busca', '{"q":"tres"}'));
insert into im_r values ('b4', tt('imp_busca', '{"q":"barba clube"}'));
select chk('procurar sem diferença de acento e maiúscula, e pelo nome do serviço',
  (imr('b2')->>'total')::int = 1 and (imr('b3')->>'total')::int = 1 and (imr('b4')->>'total')::int = 1
  and imr('b4')->'linhas'->0->>'cliente' = 'Cliente_100%' and (imr('b4')->'linhas'->0->>'clube')::boolean,
  jsonb_build_array(imr('b2'), imr('b3'), imr('b4')));
insert into im_r values ('b5', tt('imp_busca', '{"q":"%%"}'));
insert into im_r values ('b6', tt('imp_busca', '{"q":"0%"}'));
select chk('procurar "%%" não traz tudo (o % é procurado como letra) e "0%" acha só a cliente com 100%',
  imok('b5') and (imr('b5')->>'total')::int = 0 and (imr('b6')->>'total')::int = 1, jsonb_build_array(imr('b5'), imr('b6')));
insert into im_r values ('b7', tt('imp_busca', '{"q":"x"}'));
insert into im_r values ('b8', tt('imp_busca', '{"q":"cliente","mes":"2026-09"}'));
insert into im_r values ('b9', tt('imp_busca', '{"q":"cliente","mes":"setembro"}'));
insert into im_r values ('b10', tt('imp_busca', '{"q":"cliente","mes":"2026-08"}'));
select chk('procurar: menos de 2 letras é recusado; filtro de mês funciona e mês inválido é recusado',
  immot('b7') = 'busca_curta' and imok('b8') and (imr('b8')->>'total')::int = 0 and immot('b9') = 'mes'
  and (imr('b10')->>'total')::int = 9, jsonb_build_array(imr('b7'), imr('b8'), imr('b9'), imr('b10')->'total'));

-- ---------------------------------------------------------------- 5) equipe: quem vê e quem apaga
insert into im_r values ('lu', jsonb_build_object('t', te_entrar('11900000520', 'tesoura5')->>'token'));
insert into im_r values ('e1', te(imr('lu')->>'t', 'imp_meses'));
insert into im_r values ('e2', te(imr('lu')->>'t', 'imp_mes', '{"mes":"2026-08"}'));
insert into im_r values ('e3', te(imr('lu')->>'t', 'imp_busca', '{"q":"cliente"}'));
insert into im_r values ('e4', te(imr('lu')->>'t', 'imp_apagar', '{"mes":"2026-08"}'));
select chk('equipe sem Relatórios: não vê os meses, um mês nem a busca, e não apaga',
  imr('lu')->>'t' is not null and immot('e1') = 'permissao' and immot('e2') = 'permissao' and immot('e3') = 'permissao' and immot('e4') = 'permissao'
  and (select count(*) from ag_imp_meses) = 1, jsonb_build_array(imr('e1'), imr('e2'), imr('e3'), imr('e4')));
insert into im_r values ('u1', tt('usuario_salvar', jsonb_build_object('nome', 'Rita Relatórios', 'login', 'rita.imp', 'senha', 'relat123',
  'perms', jsonb_build_object('relatorios', true))));
insert into im_r values ('rita', jsonb_build_object('t', te_entrar('rita.imp', 'relat123')->>'token'));
insert into im_r values ('e5', te(imr('rita')->>'t', 'imp_meses'));
insert into im_r values ('e6', te(imr('rita')->>'t', 'imp_mes', '{"mes":"2026-08"}'));
insert into im_r values ('e7', te(imr('rita')->>'t', 'imp_busca', '{"q":"pomada"}'));
insert into im_r values ('e8', te(imr('rita')->>'t', 'imp_apagar', '{"mes":"2026-08"}'));
select chk('equipe com Relatórios: vê os meses, o mês e a busca, mas só o dono apaga',
  imok('u1') and imr('rita')->>'t' is not null and imok('e5') and jsonb_array_length(imr('e5')->'meses') = 1
  and imok('e6') and (imr('e6')->'totais'->>'bruto')::numeric = 500 and imok('e7') and (imr('e7')->>'total')::int = 1
  and immot('e8') = 'permissao' and (select count(*) from ag_imp_meses) = 1,
  jsonb_build_array(imr('u1'), imr('e5')->'ok', imr('e6')->'ok', imr('e7')->'ok', imr('e8')));
delete from ag_sessoes where usuario_id = (imr('u1')->>'id')::uuid;
delete from ag_usuarios where id = (imr('u1')->>'id')::uuid;

-- ---------------------------------------------------------------- 6) segurança: fechado para o site e para quem não está logado
select chk('as tabelas do histórico ficam fechadas (RLS ligado e sem acesso para anon e authenticated)',
  (select count(*) filter (where c.relrowsecurity) from pg_class c
    where c.relname in ('ag_imp_meses', 'ag_imp_resumo', 'ag_imp_formas', 'ag_imp_servicos', 'ag_imp_produtos', 'ag_imp_chave')
      and c.relnamespace = 'public'::regnamespace) = 6
  and not exists(select 1 from unnest(array['ag_imp_meses', 'ag_imp_resumo', 'ag_imp_formas', 'ag_imp_servicos', 'ag_imp_produtos', 'ag_imp_chave']) t,
                   unnest(array['anon', 'authenticated']) r
                  where has_table_privilege(r, 'public.' || t, 'select') or has_table_privilege(r, 'public.' || t, 'insert')
                     or has_table_privilege(r, 'public.' || t, 'delete')));
select chk('as funções do histórico não podem ser chamadas pelo site (anon) nem por authenticated',
  not exists(select 1 from unnest(array['ag_imp_mes_criar(uuid,jsonb)', 'ag_imp_linhas(uuid,jsonb)', 'ag_x_imp_meses(uuid,jsonb)',
                   'ag_x_imp_mes(uuid,jsonb)', 'ag_x_imp_busca(uuid,jsonb)', 'ag_x_imp_apagar(uuid,jsonb)', 'ag_imp_norm(text)',
                   'ag_imp_mes_de(text)', 'ag_imp_barbeiro(uuid,text)', 'ag_imp_chave_nova(uuid,text,integer)']) f,
                   unnest(array['anon', 'authenticated']) r
              where has_function_privilege(r, f, 'execute')));
select chk('a carga pela internet (ag_imp_carga) é a única pública, roda como dono do banco e não é aberta para "public"',
  has_function_privilege('anon', 'ag_imp_carga(uuid,text,text,jsonb)', 'execute')
  and has_function_privilege('authenticated', 'ag_imp_carga(uuid,text,text,jsonb)', 'execute')
  and (select p.prosecdef from pg_proc p where p.oid = 'ag_imp_carga(uuid,text,text,jsonb)'::regprocedure)
  and not exists(select 1 from pg_proc p, aclexplode(p.proacl) a
                  where p.oid = 'ag_imp_carga(uuid,text,text,jsonb)'::regprocedure and a.grantee = 0)
  and (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace
         and (p.proname like 'ag_imp_%' or p.proname like 'ag_x_imp_%')
         and has_function_privilege('anon', p.oid, 'execute')) = 1);
select chk('as funções do histórico têm search_path fixo',
  not exists(select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
              and (p.proname like 'ag_imp_%' or p.proname like 'ag_x_imp_%')
              and not coalesce(p.proconfig::text like '%search_path=public%', false)));

-- ---------------------------------------------------------------- 7) trocar o mês e apagar
insert into im_r values ('s1', ag_imp_mes_criar(imb(), im_cab('{"substituir":true,"total":{"servicos":"1","produtos":"1","assinaturas":"1","bruto":"3","comissoes":"1","liquido":"2"}}')));
select (imr('s1')->>'mes_id') as im_mes2 \gset
select chk('substituir: troca o mês inteiro (as linhas antigas saem junto) e continua 1 mês',
  imok('s1') and :'im_mes2' <> :'im_mes' and (select count(*) from ag_imp_meses) = 1
  and not exists(select 1 from ag_imp_servicos) and not exists(select 1 from ag_imp_produtos)
  and not exists(select 1 from ag_imp_resumo where mes_id = :'im_mes')
  and (select (total->>'bruto')::numeric from ag_imp_meses where id = :'im_mes2') = 3, imr('s1'));
insert into im_r values ('s2', ag_imp_linhas(imb(), jsonb_build_object('mes_id', :'im_mes2',
  'servicos', jsonb_build_array(im_s('2026-08-20', '14:00', 'Caíque', 'CORTE', '40.00', false, 'Pix', 'Cliente Teste Seis'),
                                im_s('2026-08-21', '14:00', 'Zé', 'BARBA CLUBE', '0', true, '', 'Cliente Teste Sete')))));
insert into im_r values ('d1', tt('imp_apagar', '{"mes":"2026-08"}'));
select chk('apagar (dono): o mês e todas as linhas dele somem',
  imok('s2') and imok('d1') and (imr('d1')->>'servicos')::int = 2 and (imr('d1')->>'produtos')::int = 0
  and not exists(select 1 from ag_imp_meses) and not exists(select 1 from ag_imp_resumo) and not exists(select 1 from ag_imp_formas)
  and not exists(select 1 from ag_imp_servicos) and not exists(select 1 from ag_imp_produtos), imr('d1'));
insert into im_r values ('d2', tt('imp_apagar', '{"mes":"2026-08"}'));
insert into im_r values ('d3', tt('imp_meses'));
select chk('apagar de novo: não encontrado; a lista de meses fica vazia',
  immot('d2') = 'nao_encontrado' and imok('d3') and imr('d3')->'meses' = '[]'::jsonb, jsonb_build_array(imr('d2'), imr('d3')));

-- ---------------------------------------------------------------- 8) carga pela internet com chave de uso único
-- chaves de mentira (64 letras); o banco só guarda o sha256 da chave
select repeat('ab12', 16) as im_k1, repeat('cd34', 16) as im_k2, im_cab()::text as im_cabtxt,
       encode(sha256(convert_to(repeat('ab12', 16), 'UTF8')), 'hex') as im_h1 \gset
insert into im_r values ('k0', ag_imp_carga(imb(), :'im_k1', 'mes', im_cab()));
insert into im_r values ('k1', ag_imp_chave_nova(imb(), 'nao-e-um-hash'));
insert into im_r values ('k2', ag_imp_chave_nova('00000000-0000-4000-8000-000000000031', :'im_h1'));
insert into im_r values ('k3', ag_imp_chave_nova(imb(), :'im_h1', 999));
select chk('chave: sem chave criada nada é gravado; hash inválido e barbearia que não existe são recusados; vale no máximo 120 min',
  immot('k0') = 'chave' and immot('k1') = 'chave' and immot('k2') = 'barbearia' and imok('k3')
  and (select expira_em from ag_imp_chave where barbearia_id = imb()) between now() + interval '119 minutes' and now() + interval '121 minutes'
  and (select chave_hash from ag_imp_chave where barbearia_id = imb()) = :'im_h1'
  and not exists(select 1 from ag_imp_meses), jsonb_build_array(imr('k0'), imr('k1'), imr('k2'), imr('k3')));
insert into im_r values ('k4', ag_imp_chave_nova(imb(), :'im_h1'));
set role anon;
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'im_k2', 'mes', :'im_cabtxt'::jsonb)::text as im_a1,
       ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', left(:'im_k1', 20), 'mes', :'im_cabtxt'::jsonb)::text as im_a2,
       ag_imp_carga('00000000-0000-4000-8000-000000000031', :'im_k1', 'mes', :'im_cabtxt'::jsonb)::text as im_a3,
       ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'im_k1', 'apagar', '{}')::text as im_a4 \gset
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'im_k1', 'mes', :'im_cabtxt'::jsonb)::text as im_a5 \gset
reset role;
select chk('chave: pelo site (anon), chave errada, curta ou de outra barbearia e ação desconhecida não fazem nada; a certa cria o mês',
  (:'im_a1'::jsonb)->>'motivo' = 'chave' and (:'im_a2'::jsonb)->>'motivo' = 'chave' and (:'im_a3'::jsonb)->>'motivo' = 'chave'
  and (:'im_a4'::jsonb)->>'motivo' = 'acao' and coalesce(((:'im_a5'::jsonb)->>'ok')::boolean, false)
  and (select count(*) from ag_imp_meses) = 1 and (select count(*) from ag_imp_resumo) = 3,
  jsonb_build_array(:'im_a1'::jsonb, :'im_a2'::jsonb, :'im_a3'::jsonb, :'im_a4'::jsonb, :'im_a5'::jsonb));
select jsonb_build_object('mes_id', (:'im_a5'::jsonb)->>'mes_id',
  'servicos', jsonb_build_array(im_s('2026-08-03', '09:00', 'Caíque', '-CORTE DE CABELO', '45.00', false, 'Pix', 'Cliente Teste Oito'),
                                im_s('2026-08-04', '10:00', 'Zé', 'CABELO CLUBE', '0', true, '', 'Cliente Teste Nove')),
  'produtos', jsonb_build_array(jsonb_build_object('data', '2026-08-04', 'profissional', 'Zé', 'produto', 'POMADA', 'qtd', 1,
                                                   'valor', '30.00', 'cliente', 'Cliente Teste Nove')))::text as im_lin \gset
set role anon;
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'im_k1', 'linhas', :'im_lin'::jsonb)::text as im_a6 \gset
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'im_k1', 'mes', :'im_cabtxt'::jsonb)::text as im_a7 \gset
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'im_k1', 'fim')::text as im_a8 \gset
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'im_k1', 'linhas', :'im_lin'::jsonb)::text as im_a9 \gset
reset role;
insert into im_r values ('k5', tt('imp_mes', '{"mes":"2026-08"}'));
select chk('chave: grava as linhas, recusa o mesmo mês de novo e, depois do "fim", a chave some e não vale mais',
  coalesce(((:'im_a6'::jsonb)->>'ok')::boolean, false) and ((:'im_a6'::jsonb)->>'servicos')::int = 2
  and ((:'im_a6'::jsonb)->>'produtos')::int = 1 and (:'im_a7'::jsonb)->>'motivo' = 'ja_importado'
  and coalesce(((:'im_a8'::jsonb)->>'ok')::boolean, false) and (:'im_a9'::jsonb)->>'motivo' = 'chave'
  and not exists(select 1 from ag_imp_chave) and (select count(*) from ag_imp_servicos) = 2 and (select count(*) from ag_imp_produtos) = 1
  and imok('k5') and (imr('k5')->'contagem'->>'atendimentos')::int = 2,
  jsonb_build_array(:'im_a6'::jsonb, :'im_a7'::jsonb, :'im_a8'::jsonb, :'im_a9'::jsonb, imr('k5')->'contagem'));
insert into im_r values ('k6', ag_imp_chave_nova(imb(), :'im_h1'));
update ag_imp_chave set expira_em = now() - interval '1 second' where barbearia_id = imb();
set role anon;
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'im_k1', 'fim')::text as im_a10 \gset
reset role;
insert into im_r values ('k7', tt('imp_apagar', '{"mes":"2026-08"}'));
delete from ag_imp_chave where barbearia_id = imb();
select chk('chave vencida não vale (nem para o "fim"); o mês da carga é apagado pelo dono',
  imok('k6') and (:'im_a10'::jsonb)->>'motivo' = 'chave' and imok('k7') and not exists(select 1 from ag_imp_meses),
  jsonb_build_array(imr('k6'), :'im_a10'::jsonb, imr('k7')));

-- ---------------------------------------------------------------- limpeza
select chk('limpeza: nada do teste ficou (histórico vazio, sem chave, acesso da Rita apagado) e o resto do sistema não mudou',
  not exists(select 1 from ag_imp_meses) and not exists(select 1 from ag_imp_chave)
  and not exists(select 1 from ag_usuarios where login = 'rita.imp')
  and im_fora() = imr('fora0'));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
