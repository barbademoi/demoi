\set QUIET on
-- ===== Valor do clube pelo vencimento, igual ao Agenda Serviço (047) =====
-- Roda depois de teste_taxa_clube.sql, com a 047 aplicada logo antes.
-- Assinantes de mentira 35999990660 a 35999990669. As datas dos assinantes são contadas a partir de hoje;
-- os meses "que vieram do Agenda Serviço" ficam em 2019, longe de qualquer outro dado. Nada sai daqui.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table vcr(k text primary key, v jsonb);
create or replace function vcb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function vcv(p text) returns jsonb language sql as $$ select v from vcr where k = p $$;
create or replace function vcn(k text, c text) returns numeric language sql as $$ select coalesce((vcv(k)->>c)::numeric, 0) $$;
create or replace function vctel(n int) returns text language sql as $$ select '35999990' || (660 + n)::text $$;
create or replace function vcch(n int) returns text language sql as $$ select ag_chave(vctel(n)) $$;
create or replace function vcpl() returns ag_planos language sql as
$$ select * from ag_planos where barbearia_id = vcb() and ativo and preco > 0 order by preco, nome limit 1 $$;
create or replace function vcnovo(n int, p_desde date) returns jsonb language sql as
$$ select tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Valor Teste ' || n, 'telefone', vctel(n),
     'plano_id', (vcpl()).id, 'cobranca', 'manual', 'desde', p_desde, 'recorrencia', 'mensal', 'status', 'ativo')) $$;
-- vencimentos das mensalidades do assinante n, em ordem
create or replace function vcvenc(n int, p_i int) returns date language sql as
$$ select c.vencimento from ag_cob_ciclos(vcb(), ag_hoje() - 400, ag_hoje() + 400, vcch(n)) c
    where c.tipo = 'mensalidade' order by c.vencimento offset p_i - 1 limit 1 $$;
-- recebe hoje a mensalidade do assinante n que vence em p_venc
create or replace function vcpaga(n int, p_venc date, p_forma text) returns jsonb language sql as
$$ select tt('cobranca_pagar', jsonb_build_object('chave', vcch(n), 'data', ag_hoje()::text, 'forma_nome', p_forma,
     'competencia', (select c.competencia::text from ag_cob_ciclos(vcb(), ag_hoje() - 400, ag_hoje() + 400, vcch(n)) c
                      where c.tipo = 'mensalidade' and c.vencimento = p_venc))) $$;
create or replace function vcpor(p text) returns jsonb language sql as
$$ select tt('config_salvar', jsonb_build_object('clube_valor_por', p)) $$;
create or replace function vcpool(p_de date, p_ate date) returns jsonb language sql as
$$ select ag_clube_pool(vcb(), p_de, p_ate) $$;
create or replace function vcrel(p_de date, p_ate date) returns jsonb language sql as
$$ select tt('relatorio', jsonb_build_object('de', p_de::text, 'ate', p_ate::text)) $$;
create or replace function vcuso(p_de date, p_ate date) returns jsonb language sql as
$$ select tt('clube_resumo', jsonb_build_object('de', p_de::text, 'ate', p_ate::text)) $$;
-- a linha de uma forma nas mensalidades por forma do Relatório
create or replace function vcfc(r jsonb, p text) returns jsonb language sql as
$$ select coalesce((select x from jsonb_array_elements(r->'formas_clube') x where x->>'forma' = p),
                   '{"valor":0,"taxa":0,"liquido":0,"qtd":0}'::jsonb) $$;
-- fotografia das contas de um dia: valor do clube, Relatório e tela do Clube
create or replace function vcfoto(p_dia date) returns jsonb language sql as
$$ select jsonb_build_object('pool', vcpool(p_dia, p_dia), 'rel', vcrel(p_dia, p_dia), 'uso', vcuso(p_dia, p_dia)->'uso',
                             'cob', vcuso(p_dia, p_dia)->'cobrancas'->'recebidos') $$;
create or replace function vcd(k1 text, k0 text, VARIADIC caminho text[]) returns numeric language sql as
$$ select coalesce((vcv(k1) #>> caminho)::numeric, 0) - coalesce((vcv(k0) #>> caminho)::numeric, 0) $$;

create temp table vc0 as
select (select count(*) from ag_wa_saida) wa, (select count(*) from ag_app_fila) app,
       (select clube_valor_por from ag_config where barbearia_id = vcb()) por,
       (select count(*) from ag_clube_receb) rec, (select count(*) from ag_imp_assin_lotes) lotes;
insert into ag_formas_pagamento(barbearia_id, nome, taxa_pct, ativo, ordem)
values (vcb(), 'Crédito 047', 2.50, true, 901), (vcb(), 'Sem Taxa 047', 0, true, 902);

-- ---------------------------------------------------------------- 1) a escolha
select chk('a coluna nasce com "vencimento" e a regra só aceita vencimento ou pagamento',
  (select column_default like '%vencimento%' and is_nullable = 'NO' from information_schema.columns
    where table_name = 'ag_config' and column_name = 'clube_valor_por')
  and exists(select 1 from pg_constraint where conname = 'ag_config_clube_valor_por'));
insert into vcr values ('por_ruim', vcpor('semana'));
insert into vcr values ('por_venc', vcpor('vencimento'));
select chk('Configurações: valor desconhecido é recusado; "vencimento" é aceito e fica gravado',
  vcv('por_ruim')->>'ok' = 'false' and vcv('por_ruim')->>'motivo' = 'clube_valor_por'
  and vcv('por_venc')->>'ok' = 'true'
  and (select clube_valor_por from ag_config where barbearia_id = vcb()) = 'vencimento',
  jsonb_build_array(vcv('por_ruim'), vcv('por_venc')));
insert into vcr values ('salva_outra', tt('config_salvar', '{"fila_ativa":true}'));
select chk('salvar outra configuração não mexe na escolha',
  vcv('salva_outra')->>'ok' = 'true' and (select clube_valor_por from ag_config where barbearia_id = vcb()) = 'vencimento');

-- ---------------------------------------------------------------- 2) vencimento x pagamento
-- assinante 0 entrou há 40 dias: a 1ª mensalidade venceu há 40 dias, a 2ª há uns 10, a 3ª vence daqui a uns 20
insert into vcr values ('novo0', vcnovo(0, ag_hoje() - 40));
create temp table vcd0 as select vcvenc(0, 1) v1, vcvenc(0, 2) v2, vcvenc(0, 3) v3, (vcpl()).preco p;
select chk('assinante de mentira: três mensalidades, a 1ª e a 2ª vencidas, a 3ª ainda por vencer',
  vcv('novo0')->>'ok' = 'true' and (select v1 = ag_hoje() - 40 and v2 < ag_hoje() and v3 > ag_hoje() and p > 0 from vcd0),
  (select to_jsonb(vcd0) from vcd0));
-- fotografias antes, nas duas contas
insert into vcr select 'v_a1', vcfoto(v1) from vcd0;
insert into vcr select 'v_a3', vcfoto(v3) from vcd0;
insert into vcr values ('v_ah', vcfoto(ag_hoje()));
insert into vcr values ('v_ar', vcfoto(ag_hoje() - 3));
insert into vcr values ('rec_a', tt('clube_receb', jsonb_build_object('de', ag_hoje()::text, 'ate', ag_hoje()::text)));
insert into vcr values ('pp', vcpor('pagamento'));
insert into vcr select 'p_a1', vcfoto(v1) from vcd0;
insert into vcr select 'p_a3', vcfoto(v3) from vcd0;
insert into vcr values ('p_ah', vcfoto(ag_hoje()));
insert into vcr values ('pv', vcpor('vencimento'));
-- hoje: recebe a 1ª (atrasada, sem taxa), a 3ª adiantada (crédito 2,5%) e lança R$ 33 sem cobrança com data de 3 dias atrás
insert into vcr select 'pg1', vcpaga(0, v1, 'Sem Taxa 047') from vcd0;
insert into vcr select 'pg3', vcpaga(0, v3, 'Crédito 047') from vcd0;
insert into vcr values ('avulso', tt('clube_receb_salvar', jsonb_build_object('valor', '33', 'data', (ag_hoje() - 3)::text,
                                      'forma_nome', 'Crédito 047', 'telefone', vctel(0), 'descricao', 'Teste 047 sem cobrança')));
insert into vcr select 'v_d1', vcfoto(v1) from vcd0;
insert into vcr select 'v_d3', vcfoto(v3) from vcd0;
insert into vcr values ('v_dh', vcfoto(ag_hoje()));
insert into vcr values ('v_dr', vcfoto(ag_hoje() - 3));
select chk('as três entradas foram lançadas (duas mensalidades e um recebimento sem cobrança)',
  vcv('pg1')->>'ok' = 'true' and vcv('pg3')->>'ok' = 'true' and vcv('avulso')->>'ok' = 'true'
  and (vcv('pg3')->>'taxa_valor')::numeric = (select round(p * 2.5 / 100, 2) from vcd0)
  and (vcv('avulso')->>'taxa_valor')::numeric = 0.83,
  jsonb_build_array(vcv('pg1'), vcv('pg3'), vcv('avulso')));
select chk('vencimento: a mensalidade atrasada conta no dia em que venceu, não hoje',
  (select vcd('v_d1', 'v_a1', 'pool', 'registrado') = p and vcd('v_d1', 'v_a1', 'pool', 'valor') = p from vcd0)
  and vcd('v_dh', 'v_ah', 'pool', 'registrado') = 0 and vcd('v_dh', 'v_ah', 'pool', 'valor') = 0,
  jsonb_build_array(vcv('v_a1')->'pool', vcv('v_d1')->'pool', vcv('v_ah')->'pool', vcv('v_dh')->'pool'));
select chk('vencimento: a mensalidade paga adiantada conta no dia em que vai vencer',
  (select vcd('v_d3', 'v_a3', 'pool', 'registrado') = p and vcd('v_d3', 'v_a3', 'pool', 'valor') = p from vcd0),
  jsonb_build_array(vcv('v_a3')->'pool', vcv('v_d3')->'pool'));
select chk('vencimento: recebimento sem cobrança conta no dia em que foi lançado',
  vcd('v_dr', 'v_ar', 'pool', 'registrado') = 33 and vcd('v_dr', 'v_ar', 'pool', 'valor') = 33,
  jsonb_build_array(vcv('v_ar')->'pool', vcv('v_dr')->'pool'));
select chk('vencimento: a taxa e a linha da forma vão para o dia do vencimento, junto com o valor',
  (select vcd('v_d3', 'v_a3', 'rel', 'taxas_clube') = round(p * 2.5 / 100, 2)
      and (vcfc(vcv('v_d3')->'rel', 'Crédito 047')->>'valor')::numeric - (vcfc(vcv('v_a3')->'rel', 'Crédito 047')->>'valor')::numeric = p
      and (vcfc(vcv('v_d3')->'rel', 'Crédito 047')->>'qtd')::int - (vcfc(vcv('v_a3')->'rel', 'Crédito 047')->>'qtd')::int = 1
      and (vcfc(vcv('v_d1')->'rel', 'Sem Taxa 047')->>'valor')::numeric - (vcfc(vcv('v_a1')->'rel', 'Sem Taxa 047')->>'valor')::numeric = p
     from vcd0)
  and vcd('v_dh', 'v_ah', 'rel', 'taxas_clube') = 0
  and vcd('v_dr', 'v_ar', 'rel', 'taxas_clube') = 0.83
  and vcv('v_dh')->'rel'->'formas_clube' = vcv('v_ah')->'rel'->'formas_clube',
  jsonb_build_array(vcv('v_d3')->'rel'->'formas_clube', vcv('v_d3')->'rel'->'taxas_clube', vcv('v_dh')->'rel'->'taxas_clube'));
select chk('vencimento: Relatório e tela do Clube usam a mesma conta, e o recebido bate com as cobranças recebidas do período',
  (select vcd('v_d3', 'v_a3', 'rel', 'clube', 'usado') = p and vcd('v_d3', 'v_a3', 'rel', 'clube', 'registrado') = p
      and vcd('v_d3', 'v_a3', 'uso', 'recebido') = p and vcd('v_d3', 'v_a3', 'uso', 'valor_clube') = p
      and vcd('v_d3', 'v_a3', 'cob', 'valor') = p and vcd('v_d1', 'v_a1', 'cob', 'valor') = p
      and vcd('v_d1', 'v_a1', 'uso', 'recebido') = p from vcd0)
  and vcd('v_dh', 'v_ah', 'uso', 'recebido') = 0 and vcd('v_dh', 'v_ah', 'cob', 'valor') = 0
  and vcv('v_d3')->'rel'->>'clube_valor_por' = 'vencimento',
  jsonb_build_array(vcv('v_d3')->'rel'->'clube', vcv('v_d3')->'uso', vcv('v_d3')->'cob'));
select chk('vencimento: "Fica pra casa" fecha (bruto - comissões - taxas) no dia do vencimento',
  (vcv('v_d3')->'rel'->>'casa')::numeric = (vcv('v_d3')->'rel'->>'bruto')::numeric - (vcv('v_d3')->'rel'->>'comissoes')::numeric
                                           - (vcv('v_d3')->'rel'->>'taxas')::numeric
  and (vcv('v_d3')->'rel'->>'taxas')::numeric = (vcv('v_d3')->'rel'->>'taxas_comandas')::numeric + (vcv('v_d3')->'rel'->>'taxas_clube')::numeric,
  jsonb_build_object('casa', vcv('v_d3')->'rel'->'casa', 'bruto', vcv('v_d3')->'rel'->'bruto', 'comissoes', vcv('v_d3')->'rel'->'comissoes',
                     'taxas', vcv('v_d3')->'rel'->'taxas', 'taxas_clube', vcv('v_d3')->'rel'->'taxas_clube'));
insert into vcr values ('rec_d', tt('clube_receb', jsonb_build_object('de', ag_hoje()::text, 'ate', ag_hoje()::text)));
select chk('Clube › Recebimentos continua pelo dia do pagamento: as duas mensalidades aparecem hoje',
  (select vcn('rec_d', 'total') - vcn('rec_a', 'total') = 2 * p from vcd0)
  and jsonb_array_length(vcv('rec_d')->'itens') - jsonb_array_length(vcv('rec_a')->'itens') = 2,
  jsonb_build_array(vcv('rec_a')->'total', vcv('rec_d')->'total'));
-- a mesma coisa pela conta antiga
insert into vcr values ('pp2', vcpor('pagamento'));
insert into vcr select 'p_d1', vcfoto(v1) from vcd0;
insert into vcr select 'p_d3', vcfoto(v3) from vcd0;
insert into vcr values ('p_dh', vcfoto(ag_hoje()));
select chk('pagamento (como era): as duas mensalidades e a taxa contam hoje, e nada no dia do vencimento',
  vcv('pp2')->>'ok' = 'true'
  and (select vcd('p_dh', 'p_ah', 'pool', 'registrado') = 2 * p and vcd('p_dh', 'p_ah', 'pool', 'valor') = 2 * p
          and vcd('p_dh', 'p_ah', 'rel', 'taxas_clube') = round(p * 2.5 / 100, 2)
          and vcd('p_dh', 'p_ah', 'uso', 'recebido') = 2 * p from vcd0)
  and vcd('p_d1', 'p_a1', 'pool', 'registrado') = 0 and vcd('p_d3', 'p_a3', 'pool', 'registrado') = 0
  and vcd('p_d3', 'p_a3', 'rel', 'taxas_clube') = 0
  and vcv('p_dh')->'rel'->>'clube_valor_por' = 'pagamento',
  jsonb_build_array(vcv('p_ah')->'pool', vcv('p_dh')->'pool', vcv('p_dh')->'rel'->'taxas_clube'));
insert into vcr values ('pv2', vcpor('vencimento'));

-- ---------------------------------------------------------------- 3) meses que vieram do relatório do Agenda Serviço
-- março/2019 (antes da lista de assinantes) e junho/2019 (depois dela), cada um com uma comanda de clube
do $$
declare b uuid := vcb(); v_barb uuid; m0 uuid; m1 uuid; a0 uuid; a1 uuid; v_rid uuid;
begin
  perform set_config('ag.imp', 'on', true);
  select id into v_barb from ag_barbeiros where barbearia_id = b order by ordem, nome limit 1;
  insert into ag_imp_meses(barbearia_id, origem, mes, inicio, fim, arquivo, total, na_agenda, agenda_em, agenda_resumo)
  values (b, 'agenda_servico', '2019-03-01', '2019-03-01', '2019-03-31', 'Teste 047', '{}', true, now(), '{"clube_pool": 600, "clube_min": 120}')
  returning id into m0;
  insert into ag_imp_meses(barbearia_id, origem, mes, inicio, fim, arquivo, total, na_agenda, agenda_em, agenda_resumo)
  values (b, 'agenda_servico', '2019-06-01', '2019-06-01', '2019-06-18', 'Teste 047', '{}', true, now(), '{"clube_pool": 900, "clube_min": 90}')
  returning id into m1;
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              is_clube, origem, status, total, imp_mes_id)
  values (b, v_barb, 'Comanda Teste 047', '', 'as:teste 047 a', '2019-03-10', '10:00', '11:00', 60, true, 'agenda_servico', 'concluido', 0, m0)
  returning id into a0;
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              is_clube, origem, status, total, imp_mes_id)
  values (b, v_barb, 'Comanda Teste 047', '', 'as:teste 047 b', '2019-06-05', '10:00', '10:45', 45, true, 'agenda_servico', 'concluido', 0, m1)
  returning id into a1;
  insert into ag_agendamento_servicos(agendamento_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
  values (a0, 'CABELO CLUBE TESTE 047', 60, 0, 'principal', true, 0), (a1, 'CABELO CLUBE TESTE 047', 45, 0, 'principal', true, 0);
  -- a lista de assinantes: de maio/2019 em diante o painel conhece as mensalidades
  insert into ag_imp_assin_lotes(barbearia_id, arquivo, posicao, fim_em) values (b, 'Teste 047', '2019-05-10', now());
  -- lançados sem cobrança: R$ 50 em março, R$ 20 em março pagos online, R$ 70 em junho
  insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao)
  values (b, '2019-03-15', 50, vcch(1), 'Pix', 'Teste 047 março'),
         (b, '2019-03-20', 20, vcch(1), 'InfinitePay Pix', 'Teste 047 março online'),
         (b, '2019-06-10', 70, vcch(1), 'Pix', 'Teste 047 junho');
  -- R$ 40 pagos hoje de uma cobrança que venceu em março/2019
  insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao)
  values (b, ag_hoje(), 40, vcch(1), 'Pix', 'Teste 047 atrasada de março') returning id into v_rid;
  insert into ag_cobrancas(barbearia_id, assinante_chave, tipo, vencimento, valor, descricao, status, pago_em, forma_nome, receb_id)
  values (b, vcch(1), 'avulsa', '2019-03-25', 40, 'Teste 047 atrasada de março', 'paga', ag_hoje(), 'Pix', v_rid);
end $$;
insert into vcr values ('m_v3', vcpool('2019-03-01', '2019-03-31'));
insert into vcr values ('m_v6', vcpool('2019-06-01', '2019-06-30'));
insert into vcr values ('m_vh', vcfoto(ag_hoje()));
select chk('vencimento: a lista de assinantes de maio/2019 separa os meses (março sai do relatório, junho das mensalidades)',
  ag_clube_base(vcb()) = '2019-05-01'
  and ag_clube_mes_do_relatorio(vcb(), '2019-03-31') and not ag_clube_mes_do_relatorio(vcb(), '2019-06-18'));
select chk('vencimento, março (antes da lista): vale o valor do relatório; o lançado nesses dias não soma de novo, só o pago online',
  vcn('m_v3', 'registrado') = 110 and vcn('m_v3', 'coberto') = 90 and vcn('m_v3', 'fora') = 20
  and vcn('m_v3', 'agenda_servico') = 300 and vcn('m_v3', 'valor') = 320, vcv('m_v3'));
select chk('vencimento, junho (depois da lista): o valor do relatório não entra; vale o que está lançado',
  vcn('m_v6', 'registrado') = 70 and vcn('m_v6', 'coberto') = 0 and vcn('m_v6', 'agenda_servico') = 0 and vcn('m_v6', 'valor') = 70,
  vcv('m_v6'));
select chk('vencimento: a cobrança de março paga hoje não entra na conta de hoje',
  vcd('m_vh', 'v_dh', 'pool', 'registrado') = 0 and vcd('m_vh', 'v_dh', 'pool', 'valor') = 0,
  jsonb_build_array(vcv('v_dh')->'pool', vcv('m_vh')->'pool'));
-- equipe que cuida do Clube sem ver o Relatório
create or replace function vcfil(p_de date, p_ate date) returns jsonb language sql as
$$ select ag_adm_filtrar(vcb(), '{"papel":"barbeiro","perms":{"clube":true}}'::jsonb, 'clube_resumo', '{}'::jsonb, vcuso(p_de, p_ate))->'uso' $$;
insert into vcr values ('f_v6', vcfil('2019-06-01', '2019-06-30'));
insert into vcr values ('f_v3', vcfil('2019-03-01', '2019-03-31'));
insert into vcr values ('f_vh', vcfil(ag_hoje(), ag_hoje()));
insert into vcr values ('d_v6', vcuso('2019-06-01', '2019-06-30')->'uso');
select chk('equipe sem Relatório, junho (horas de lá, valor daqui): vê o recebido, mas não o valor-hora (seria o mês todo ÷ só as horas daqui)',
  (vcv('f_v6')->>'so_horas')::boolean and (vcv('f_v6')->>'parcial')::boolean
  and vcn('f_v6', 'recebido') = 70 and vcn('f_v6', 'valor_hora') = 0 and vcn('f_v6', 'valor_hora_previsto') = 0
  and not vcv('f_v6') ? 'valor_clube' and not vcv('f_v6') ? 'minutos_total' and not vcv('f_v6') ? 'agenda_servico',
  vcv('f_v6'));
select chk('equipe sem Relatório, março (valor do relatório de lá): continua como era, só a parte lançada fora dos dias de lá',
  not (vcv('f_v3')->>'so_horas')::boolean and (vcv('f_v3')->>'parcial')::boolean and vcn('f_v3', 'recebido') = 20,
  vcv('f_v3'));
select chk('equipe sem Relatório, período sem horas de lá: nada muda (não é parcial)',
  not (vcv('f_vh')->>'so_horas')::boolean and not (vcv('f_vh')->>'parcial')::boolean, vcv('f_vh'));
select chk('dono, junho: vê o valor do clube e o valor-hora pelas horas todas (valor 70 ÷ 45 min de lá)',
  vcn('d_v6', 'valor_clube') = 70 and vcn('d_v6', 'minutos_total') = 45 and vcn('d_v6', 'valor_hora') = round(70 / 0.75, 2)
  and not vcv('d_v6') ? 'so_horas', vcv('d_v6'));
insert into vcr values ('pp3', vcpor('pagamento'));
insert into vcr values ('f_p6', vcfil('2019-06-01', '2019-06-30'));
select chk('equipe sem Relatório, junho pela conta antiga: volta a ser a parte lançada fora dos dias de lá (sem a marca nova)',
  not (vcv('f_p6')->>'so_horas')::boolean and (vcv('f_p6')->>'parcial')::boolean and vcn('f_p6', 'recebido') = 0, vcv('f_p6'));
insert into vcr values ('m_p3', vcpool('2019-03-01', '2019-03-31'));
insert into vcr values ('m_p6', vcpool('2019-06-01', '2019-06-30'));
insert into vcr values ('m_ph', vcfoto(ag_hoje()));
select chk('pagamento (como era): os dois meses usam o valor do relatório, e a cobrança de março paga hoje conta hoje',
  ag_clube_mes_do_relatorio(vcb(), '2019-03-31') and ag_clube_mes_do_relatorio(vcb(), '2019-06-18')
  and vcn('m_p3', 'registrado') = 70 and vcn('m_p3', 'coberto') = 50 and vcn('m_p3', 'agenda_servico') = 300 and vcn('m_p3', 'valor') = 320
  and vcn('m_p6', 'registrado') = 70 and vcn('m_p6', 'coberto') = 70 and vcn('m_p6', 'agenda_servico') = 450 and vcn('m_p6', 'valor') = 450
  and vcd('m_ph', 'p_dh', 'pool', 'registrado') = 40,
  jsonb_build_array(vcv('m_p3'), vcv('m_p6'), vcv('m_ph')->'pool'));
insert into vcr values ('pv3', vcpor('vencimento'));
-- lista desfeita não vale como "o painel já conhecia as mensalidades"
update ag_imp_assin_lotes set desfeito_em = now() where barbearia_id = vcb() and arquivo = 'Teste 047';
insert into vcr values ('m_x6', vcpool('2019-06-01', '2019-06-30'));
select chk('vencimento: lista desfeita não conta; sem lista nenhuma, junho volta a usar o valor do relatório',
  (select lotes from vc0) > 0
  or (ag_clube_base(vcb()) is null and ag_clube_mes_do_relatorio(vcb(), '2019-06-18')
      and vcn('m_x6', 'coberto') = 70 and vcn('m_x6', 'agenda_servico') = 450 and vcn('m_x6', 'valor') = 450),
  jsonb_build_array(to_jsonb(ag_clube_base(vcb())), vcv('m_x6')));
update ag_imp_assin_lotes set desfeito_em = null, fim_em = null where barbearia_id = vcb() and arquivo = 'Teste 047';
select chk('vencimento: lista que não terminou de entrar também não conta',
  (select lotes from vc0) > 0 or ag_clube_base(vcb()) is null, to_jsonb(ag_clube_base(vcb())));

-- ---------------------------------------------------------------- 4) permissões e mensagens
select chk('as funções novas e as da conta do clube ficam fechadas para o site',
  not exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public'
                and p.proname in ('ag_clube_base', 'ag_clube_mes_do_relatorio', 'ag_clube_receb_ref', 'ag_clube_pool',
                                  'ag_imp_clube_periodo', 'ag_x_relatorio', 'ag_x_config_salvar')
                and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')))
  and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname in ('ag_clube_base', 'ag_clube_mes_do_relatorio', 'ag_clube_receb_ref')) = 3);
select chk('equipe sem acesso às Configurações não muda a escolha',
  not coalesce(ag_adm_permite(vcb(), '{"papel":"equipe","perms":{"clube":true,"relatorios":true,"caixa":true}}'::jsonb,
                              'config_salvar', '{"clube_valor_por":"pagamento"}'::jsonb), false));
select chk('nenhuma mensagem saiu (WhatsApp e app do cliente)',
  (select count(*) from ag_wa_saida) = (select wa from vc0) and (select count(*) from ag_app_fila) = (select app from vc0));

-- ---------------------------------------------------------------- limpeza
do $$
declare b uuid := vcb();
begin
  perform set_config('ag.imp', 'on', true);
  delete from ag_agendamento_servicos where agendamento_id in
    (select g.id from ag_agendamentos g join ag_imp_meses m on m.id = g.imp_mes_id where m.arquivo = 'Teste 047');
  delete from ag_agendamentos where imp_mes_id in (select id from ag_imp_meses where arquivo = 'Teste 047');
  delete from ag_imp_meses where barbearia_id = b and arquivo = 'Teste 047';
  delete from ag_imp_assin_lotes where barbearia_id = b and arquivo = 'Teste 047';
end $$;
create temp table vc_ch as select vcch(n) ch from generate_series(0, 9) n;
delete from ag_cobrancas where barbearia_id = vcb() and assinante_chave in (select ch from vc_ch);
delete from ag_clube_receb where barbearia_id = vcb() and assinante_chave in (select ch from vc_ch);
delete from ag_assinantes where barbearia_id = vcb() and telefone_chave in (select ch from vc_ch);
delete from ag_clientes where barbearia_id = vcb() and chave in (select ch from vc_ch);
delete from ag_formas_pagamento where barbearia_id = vcb() and nome in ('Crédito 047', 'Sem Taxa 047');
update ag_config set clube_valor_por = (select por from vc0) where barbearia_id = vcb();
insert into vcr values ('fim_h', vcfoto(ag_hoje()));
select chk('limpeza: nada de mentira ficou, a escolha voltou ao que era e a conta de hoje também',
  not exists(select 1 from ag_assinantes where barbearia_id = vcb() and telefone_chave in (select ch from vc_ch))
  and not exists(select 1 from ag_cobrancas where barbearia_id = vcb() and assinante_chave in (select ch from vc_ch))
  and not exists(select 1 from ag_clube_receb where barbearia_id = vcb() and assinante_chave in (select ch from vc_ch))
  and not exists(select 1 from ag_imp_meses where arquivo = 'Teste 047')
  and not exists(select 1 from ag_imp_assin_lotes where arquivo = 'Teste 047')
  and not exists(select 1 from ag_agendamentos where cliente_nome = 'Comanda Teste 047')
  and not exists(select 1 from ag_formas_pagamento where nome in ('Crédito 047', 'Sem Taxa 047'))
  and (select count(*) from ag_clube_receb) = (select rec from vc0)
  and (select clube_valor_por from ag_config where barbearia_id = vcb()) = (select por from vc0)
  and vcv('fim_h')->'pool' = vcv('v_ah')->'pool');

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
