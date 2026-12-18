\set QUIET on
-- ===== Comandas do Agenda Serviço na agenda e lista de comandas do Histórico (032) =====
-- Roda depois de teste_importado.sql, com a 032 aplicada logo antes. Relógio: hoje = terça 15/12/2026.
-- Usa tt e chk (teste_local.sql), te/te_entrar (teste_equipe.sql) e os ajudantes im* de teste_importado.sql.
-- Tudo aqui é de mentira: agosto de 2026 (e 14 e 15/12), clientes "Cliente Teste ...", valores pequenos.
truncate res;
create temp table ci_r(k text primary key, v jsonb);
create or replace function cir(p text) returns jsonb language sql as $$ select v from ci_r where k = p $$;
create or replace function ciok(k text) returns boolean language sql as $$ select coalesce((cir(k)->>'ok')::boolean, false) $$;
create or replace function cimot(k text) returns text language sql as $$ select cir(k)->>'motivo' $$;
-- roda um comando e desfaz sempre: devolve 'ci:passou' se o banco aceitou, ou a mensagem do erro
create or replace function ci_tenta(p_sql text, p_flag boolean default false) returns text language plpgsql as $$
begin
  begin
    if p_flag then perform set_config('ag.imp', 'on', true); end if;
    execute p_sql;
    raise exception 'ci:passou';
  exception when others then
    return sqlerrm;
  end;
end $$;
-- o que levar para a agenda NÃO pode criar
create or replace function ci_fora() returns jsonb language sql as $$
  select jsonb_build_object('whatsapp', (select count(*) from ag_wa_saida), 'avisos', (select count(*) from ag_notificacoes),
    'creditos', (select count(*) from ag_creditos), 'clientes', (select count(*) from ag_clientes),
    'clube', (select count(*) from ag_clube_receb), 'caixa', (select count(*) from ag_caixa_mov),
    'agendamentos_sistema', (select count(*) from ag_agendamentos where imp_mes_id is null),
    'pagamentos_sistema', (select count(*) from ag_pagamentos where imp_mes_id is null),
    'vendas_sistema', (select count(*) from ag_vendas_produtos where imp_mes_id is null)) $$;
create or replace function ci_n(p_tab text) returns bigint language plpgsql as $$
declare n bigint;
begin execute format('select count(*) from %I where imp_mes_id is not null', p_tab) into n; return n; end $$;
create or replace function ci_cab(p_extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('mes', '2026-08', 'inicio', '2026-08-01', 'fim', '2026-08-31', 'arquivo', 'Relatório de teste 032',
    'resumo', jsonb_build_array(
      jsonb_build_object('profissional', 'Caíque', 'servicos', '138.00', 'produtos', '81.00', 'assinaturas', '200.00',
                         'bruto', '419.00', 'comissoes', '200.00', 'liquido', '219.00'),
      jsonb_build_object('profissional', 'Zé', 'servicos', '51.50', 'produtos', '20.00', 'assinaturas', '100.00',
                         'bruto', '171.50', 'comissoes', '80.00', 'liquido', '91.50'),
      jsonb_build_object('profissional', 'Carlos Teste', 'servicos', '50.00', 'produtos', '30.00', 'assinaturas', '10.00',
                         'bruto', '90.00', 'comissoes', '0.00', 'liquido', '90.00'),
      jsonb_build_object('profissional', 'Casa Teste', 'servicos', '0.00', 'produtos', '25.00', 'assinaturas', '0.00',
                         'bruto', '25.00', 'comissoes', '0.00', 'liquido', '25.00')),
    'formas', jsonb_build_array(
      jsonb_build_object('forma', 'Pix', 'bruto', '200.00', 'taxa_pct', '0.99', 'liquido', '198.02'),
      jsonb_build_object('forma', 'Dinheiro', 'bruto', '13.50', 'taxa_pct', '0', 'liquido', '13.50'),
      jsonb_build_object('forma', 'Cartão Crédito', 'bruto', '38.00', 'taxa_pct', '3.00', 'liquido', '36.86'))) || p_extra $$;
create or replace function ci_p(p_data text, p_prof text, p_prod text, p_qtd int, p_valor text, p_cli text) returns jsonb language sql as $$
  select jsonb_build_object('data', p_data, 'profissional', p_prof, 'produto', p_prod, 'qtd', p_qtd, 'valor', p_valor, 'cliente', p_cli) $$;
create or replace function ci_linhas(p_mes uuid) returns jsonb language sql as $$
  select ag_imp_linhas(imb(), jsonb_build_object('mes_id', p_mes,
    'servicos', jsonb_build_array(
      im_s('2026-08-03', '09:00', 'Caíque', '-CORTE DE CABELO', '45.00', false, 'Pix', 'Cliente Teste Um'),
      im_s('2026-08-03', '09:00', 'Caíque', 'SOBRANCELHA', '15.00', false, 'Pix', 'Cliente Teste Um'),
      im_s('2026-08-03', '10:00', 'Caíque', 'CABELO CLUBE', '0', true, '', 'Cliente Teste Dois'),
      im_s('2026-08-03', '10:30', 'Caíque', 'BARBA', '38.00', false, 'Cartão Crédito', 'Cliente Teste Três'),
      im_s('2026-08-04', '09:00', 'Zé', 'CABELO CLUBE', '0', true, '-', 'Cliente Teste Quatro'),
      im_s('2026-08-04', '15:00', 'Zé', '', '13.50', false, 'Dinheiro', 'Cliente Teste Cinco'),
      im_s('2026-08-05', '09:00', 'Zé', '', '0', true, '', 'Cliente Teste Seis'),
      im_s('2026-08-05', '09:00', 'Carlos Teste', 'CORTE', '50.00', false, 'Pix', 'Cliente Teste Sete'),
      im_s('2026-08-06', '', 'Caíque', 'CORTE DE CABELO', '40.00', false, 'Pix', 'Cliente Teste Oito'),
      im_s('2026-08-07', '11:00', 'Zé', 'Barba', '38.00', false, 'Permuta', 'Cliente Teste Nove')),
    'produtos', jsonb_build_array(
      ci_p('2026-08-03', 'Caíque', 'POMADA DEMOI', 2, '60.00', 'Cliente Teste Um'),
      ci_p('2026-08-03', 'Caíque', 'BALM', 1, '30.00', 'Cliente Sem Atendimento'),
      ci_p('2026-08-04', 'Zé', 'GEL', 1, '10.00', 'Cliente Teste Quatro'),
      ci_p('2026-08-04', 'Zé', 'GEL', 1, '10.00', 'Cliente Teste Quatro'),
      ci_p('2026-08-04', 'Zé', 'GEL', 1, '10.00', 'Cliente Teste Quatro'),
      ci_p('2026-08-12', 'Casa Teste', 'ÓLEO DE BARBA', 1, '25.00', 'Cliente Teste Dez'),
      ci_p('2026-08-05', 'Carlos Teste', 'POMADA DEMOI', 1, '30.00', 'Cliente Teste Sete')))) $$;
-- a comanda de agosto pelo horário e profissional
create or replace function ci_ag(p_data text, p_hora text, p_barb text) returns ag_agendamentos language sql as $$
  select * from ag_agendamentos where imp_mes_id is not null and data = p_data::date and inicio = p_hora::time
     and barbeiro_id = imbarb(p_barb) $$;
create or replace function ci_rel(p_de text, p_ate text, p_extra jsonb default '{}') returns jsonb language sql as $$
  select tt('relatorio', jsonb_build_object('de', p_de, 'ate', p_ate) || p_extra) $$;
create or replace function ci_rb(r jsonb, p_nome text) returns jsonb language sql as $$
  select e from jsonb_array_elements(r->'barbeiros') e where e->>'nome' = p_nome $$;

-- ---------------------------------------------------------------- preparo
insert into ag_produtos(barbearia_id, nome, preco, estoque, comissao_pct, ativo, ordem, desconto_clube)
values (imb(), 'Pomada Demôi.', 30, 5, 20, true, 90, 0);
select coalesce((select sem_tempo from ag_servicos where barbearia_id = imb() and nome = 'Sobrancelha'), false) as ci_st,
       coalesce((select comissao_desconta_taxa from ag_config where barbearia_id = imb()), false) as ci_dt \gset
update ag_servicos set sem_tempo = true where barbearia_id = imb() and nome = 'Sobrancelha';
update ag_config set comissao_desconta_taxa = false where barbearia_id = imb();
insert into ci_r values ('fora0', ci_fora());
insert into ci_r values ('rel0', ci_rel('2026-08-01', '2026-08-31'));
insert into ci_r values ('rel0b', ci_rel('2026-08-01', '2026-08-03'));
insert into ci_r values ('cx0', tt('caixa', '{"data":"2026-08-04"}'));
insert into ci_r values ('cr0', tt('clube_resumo', '{"de":"2026-08-01","ate":"2026-08-31"}'));
insert into ci_r values ('m1', ag_imp_mes_criar(imb(), ci_cab()));
select (cir('m1')->>'mes_id') as ci_mes \gset
insert into ci_r values ('l1', ci_linhas(:'ci_mes'));
select chk('preparo: mês de agosto importado (10 serviços, 7 produtos), nada na agenda ainda, e o relatório funciona',
  ciok('m1') and ciok('l1') and (cir('l1')->>'servicos')::int = 10 and (cir('l1')->>'produtos')::int = 7
  and ci_n('ag_agendamentos') = 0 and ciok('rel0') and ciok('cx0') and ciok('cr0')
  and not (select na_agenda from ag_imp_meses where id = :'ci_mes'),
  jsonb_build_array(cir('m1'), cir('l1')));

-- ---------------------------------------------------------------- 1) levar para a agenda
insert into ci_r values ('a1', tt('imp_agenda', '{"mes":"2026-08"}'));
select chk('levar: 7 comandas (3 do clube), 8 serviços, 7 produtos, 3 vendas sem atendimento, 8 pagamentos, R$ 305,50',
  ciok('a1') and cir('a1') @> '{"comandas":7,"clube":3,"servicos":8,"produtos":7,"vendas_avulsas":3,"pagamentos":8}'::jsonb
  and (cir('a1')->>'valor')::numeric = 305.50
  and ci_n('ag_agendamentos') = 7 and ci_n('ag_pagamentos') = 8 and ci_n('ag_vendas_produtos') = 7, cir('a1'));
select chk('levar: avisa o que ficou de fora (Carlos Teste sem cadastro: 1 comanda de R$ 50; 1 linha sem horário; 2 serviços fora do cadastro)',
  cir('a1')->'pulados' = '[{"profissional":"Carlos Teste","comandas":1,"valor":50.00}]'::jsonb
  and (cir('a1')->>'sem_horario')::int = 1 and (cir('a1')->>'de_hoje')::int = 0 and (cir('a1')->>'fora_do_cadastro')::int = 2
  and (cir('a1')->>'clube_pool')::numeric = 300 and (cir('a1')->>'clube_min')::int = 120, cir('a1'));
select chk('levar: o mês fica marcado como na agenda, com o resumo guardado',
  (select na_agenda and agenda_em is not null and (agenda_resumo->>'comandas')::int = 7 from ag_imp_meses where id = :'ci_mes'));
select chk('comanda: finalizada, origem Agenda Serviço, sem telefone, ligada só ao nome (chave as:...) e com as horas certas',
  (select bool_and(status = 'concluido' and origem = 'agenda_servico' and cliente_telefone = '' and cliente_chave like 'as:%'
                   and concluido_em is not null and encaixe = false and a_receber = 0 and credito_usado = 0)
     from ag_agendamentos where imp_mes_id is not null)
  and (ci_ag('2026-08-03', '09:00', 'Caique')).cliente_chave = 'as:cliente teste um'
  and (ci_ag('2026-08-03', '09:00', 'Caique')).criado_em = timestamptz '2026-08-03 09:00:00-03'
  and (ci_ag('2026-08-03', '09:00', 'Caique')).concluido_em = timestamptz '2026-08-03 09:45:00-03');
select chk('comanda: bloco = tempo do cadastro (corte 45 min; a sobrancelha não ocupa tempo), cortado no próximo atendimento (clube 10:00 vira 30 min); serviço sem cadastro ocupa 30',
  (ci_ag('2026-08-03', '09:00', 'Caique')).fim = '09:45' and (ci_ag('2026-08-03', '09:00', 'Caique')).duracao_min = 45
  and (ci_ag('2026-08-03', '10:00', 'Caique')).fim = '10:30' and (ci_ag('2026-08-03', '10:00', 'Caique')).duracao_min = 30
  and (ci_ag('2026-08-03', '10:30', 'Caique')).fim = '11:15'
  and (ci_ag('2026-08-04', '15:00', 'Zé Lucas')).fim = '15:30' and (ci_ag('2026-08-05', '09:00', 'Zé Lucas')).fim = '09:30');
select chk('comanda: serviços com o nome do cadastro, principal e adicional, e comissão do profissional (50%); clube sem comissão na comanda',
  (select jsonb_agg(jsonb_build_object('n', i.nome, 't', i.tipo, 'v', i.valor_final, 'c', i.comissao_valor, 'd', i.duracao_min,
                                       'cad', i.servico_id is not null) order by i.tipo desc, i.nome)
     from ag_agendamento_servicos i where i.agendamento_id = (ci_ag('2026-08-03', '09:00', 'Caique')).id)
  = '[{"n":"Corte de cabelo","t":"principal","v":45.00,"c":22.50,"d":45,"cad":true},{"n":"Sobrancelha","t":"adicional","v":15.00,"c":7.50,"d":0,"cad":true}]'::jsonb
  and (select i.is_clube and i.comissao_valor = 0 and i.duracao_min = 45 and i.nome = 'Cabelo Clube'
         from ag_agendamento_servicos i where i.agendamento_id = (ci_ag('2026-08-03', '10:00', 'Caique')).id)
  and (select i.nome = 'Serviço do clube' and i.is_clube and i.duracao_min = 30 and i.servico_id is null
         from ag_agendamento_servicos i where i.agendamento_id = (ci_ag('2026-08-05', '09:00', 'Zé Lucas')).id)
  and (select i.nome = 'Serviço sem nome' and not i.is_clube and i.duracao_min = 0 and i.comissao_valor = 6.75
         from ag_agendamento_servicos i where i.agendamento_id = (ci_ag('2026-08-04', '15:00', 'Zé Lucas')).id));
select chk('comanda: produto na comanda do mesmo cliente, com o desconto da página 1 (60 de tabela vira 54) e comissão do produto (20%)',
  (select v.nome = 'Pomada Demôi.' and v.qtd = 2 and v.preco_unit = 30 and v.total = 60 and v.valor_final = 54 and v.comissao_valor = 10.80
          and v.barbeiro_id = imbarb('Caique') and v.produto_id is not null
     from ag_vendas_produtos v where v.agendamento_id = (ci_ag('2026-08-03', '09:00', 'Caique')).id)
  and (ci_ag('2026-08-03', '09:00', 'Caique')).total = 114 and (ci_ag('2026-08-03', '09:00', 'Caique')).desconto = 6,
  jsonb_build_object('vendas', (select jsonb_agg(jsonb_build_object('n', v.nome, 'q', v.qtd, 'pu', v.preco_unit, 't', v.total, 'vf', v.valor_final,
                                                                    'c', v.comissao_valor, 'b', v.barbeiro_id = imbarb('Caique'), 'p', v.produto_id is not null))
                                from ag_vendas_produtos v where v.agendamento_id = (ci_ag('2026-08-03', '09:00', 'Caique')).id),
                     'total', (ci_ag('2026-08-03', '09:00', 'Caique')).total, 'desc', (ci_ag('2026-08-03', '09:00', 'Caique')).desconto));
select chk('comanda: pagamento único com a forma e a taxa do Agenda Serviço naquele mês (Pix 0,99% = 1,13; crédito 3% = 1,14)',
  (select p.forma_nome = 'Pix' and p.forma_id is not null and p.valor = 114 and p.taxa_pct = 0.99 and p.taxa_valor = 1.13
     from ag_pagamentos p where p.agendamento_id = (ci_ag('2026-08-03', '09:00', 'Caique')).id)
  and (select p.forma_nome = 'Cartão Crédito' and p.taxa_pct = 3 and p.taxa_valor = 1.14
     from ag_pagamentos p where p.agendamento_id = (ci_ag('2026-08-03', '10:30', 'Caique')).id)
  and not exists(select 1 from ag_pagamentos p where p.agendamento_id = (ci_ag('2026-08-03', '10:00', 'Caique')).id));
select chk('comanda: forma que não está no cadastro fica com o nome (Permuta); clube com produto e sem forma vira "Não informada"',
  (select p.forma_nome = 'Permuta' and p.forma_id is null and p.taxa_valor = 0
     from ag_pagamentos p where p.agendamento_id = (ci_ag('2026-08-07', '11:00', 'Zé Lucas')).id)
  and (select p.forma_nome = 'Não informada' and p.valor = 20
     from ag_pagamentos p where p.agendamento_id = (ci_ag('2026-08-04', '09:00', 'Zé Lucas')).id));
select chk('produtos: os 3 de R$ 10 com 1/3 de desconto somam exatamente a página 1 (R$ 20,00: o centavo vai num deles)',
  (select sum(v.valor_final) = 20 and min(v.valor_final) = 6.66 and max(v.valor_final) = 6.67 and count(*) = 3
     from ag_vendas_produtos v where v.agendamento_id = (ci_ag('2026-08-04', '09:00', 'Zé Lucas')).id)
  and (select sum(v.valor_final) from ag_vendas_produtos v where v.imp_mes_id = :'ci_mes' and v.barbeiro_id = imbarb('Caique')) = 81);
select chk('produtos sem atendimento: venda de quem vendeu (BALM, Caíque) e, sem cadastro, venda da barbearia sem comissão',
  (select v.agendamento_id is null and v.venda_ref is not null and v.valor_final = 27 and v.comissao_valor = 5.40
     from ag_vendas_produtos v where v.imp_mes_id = :'ci_mes' and v.nome = 'BALM')
  and (select count(*) = 2 and bool_and(v.agendamento_id is null and v.comissao_valor = 0 and v.comissao_pct = 0) and sum(v.valor_final) = 55
     from ag_vendas_produtos v where v.imp_mes_id = :'ci_mes' and v.barbeiro_id is null)
  and (select count(*) = 3 and bool_and(p.forma_nome = 'Não informada' and p.agendamento_id is null) and sum(p.valor) = 82
     from ag_pagamentos p where p.imp_mes_id = :'ci_mes' and p.venda_ref is not null));
select chk('levar não manda mensagem, não avisa ninguém, não gera crédito, não cria cliente, não mexe no caixa nem no estoque',
  ci_fora() = cir('fora0') and (select estoque from ag_produtos where barbearia_id = imb() and nome = 'Pomada Demôi.') = 5,
  jsonb_build_object('antes', cir('fora0'), 'depois', ci_fora()));

-- ---------------------------------------------------------------- 2) relatório, caixa, agenda do dia e clube
insert into ci_r values ('rel1', ci_rel('2026-08-01', '2026-08-31'));
select chk('relatório: serviços +149,50, produtos +156,00, clube +300 (página 1 de quem tem cadastro) e 2 horas de clube',
  ciok('rel1') and (cir('rel1')->>'servicos')::numeric - (cir('rel0')->>'servicos')::numeric = 149.50
  and (cir('rel1')->>'produtos')::numeric - (cir('rel0')->>'produtos')::numeric = 156.00
  and (cir('rel1')->'clube'->>'agenda_servico')::numeric = 300
  and (cir('rel1')->'clube'->>'usado')::numeric - (cir('rel0')->'clube'->>'usado')::numeric = 300
  and (cir('rel1')->'clube'->>'horas')::numeric - (cir('rel0')->'clube'->>'horas')::numeric = 2
  and (cir('rel1')->>'bruto')::numeric - (cir('rel0')->>'bruto')::numeric = 605.50
  and (cir('rel1')->>'taxas')::numeric - (cir('rel0')->>'taxas')::numeric = 2.27
  and (cir('rel1')->'contagem'->>'do_agenda_servico')::int = 7, jsonb_build_object('antes', cir('rel0'), 'depois', cir('rel1')));
select chk('relatório: Caíque +3 atendimentos, +98 em serviços (comissão +49), +81 em produtos (comissão +16,20) e +0,75 h de clube',
  (ci_rb(cir('rel1'), 'Caique')->>'atendimentos')::int - coalesce((ci_rb(cir('rel0'), 'Caique')->>'atendimentos')::int, 0) = 3
  and (ci_rb(cir('rel1'), 'Caique')->>'servicos')::numeric - coalesce((ci_rb(cir('rel0'), 'Caique')->>'servicos')::numeric, 0) = 98
  and (ci_rb(cir('rel1'), 'Caique')->>'comissao_servicos')::numeric - coalesce((ci_rb(cir('rel0'), 'Caique')->>'comissao_servicos')::numeric, 0) = 49
  and (ci_rb(cir('rel1'), 'Caique')->>'produtos')::numeric - coalesce((ci_rb(cir('rel0'), 'Caique')->>'produtos')::numeric, 0) = 81
  and (ci_rb(cir('rel1'), 'Caique')->>'comissao_produtos')::numeric - coalesce((ci_rb(cir('rel0'), 'Caique')->>'comissao_produtos')::numeric, 0) = 16.20
  and (ci_rb(cir('rel1'), 'Caique')->>'horas_clube')::numeric - coalesce((ci_rb(cir('rel0'), 'Caique')->>'horas_clube')::numeric, 0) = 0.75
  and (ci_rb(cir('rel1'), 'Zé')->>'horas_clube')::numeric - coalesce((ci_rb(cir('rel0'), 'Zé')->>'horas_clube')::numeric, 0) = 1.25,
  (select jsonb_object_agg(k, round((ci_rb(cir('rel1'), 'Caique')->>k)::numeric - coalesce((ci_rb(cir('rel0'), 'Caique')->>k)::numeric, 0), 2))
     from unnest(array['atendimentos', 'servicos', 'comissao_servicos', 'produtos', 'comissao_produtos', 'horas_clube']) k)
  || jsonb_build_object('ze_horas', (ci_rb(cir('rel1'), 'Zé')->>'horas_clube')::numeric - coalesce((ci_rb(cir('rel0'), 'Zé')->>'horas_clube')::numeric, 0)));
insert into ci_r values ('rel1b', ci_rel('2026-08-01', '2026-08-03'));
insert into ci_r values ('rel1c', ci_rel('2026-08-01', '2026-08-31', '{"clube_recebido":"1000"}'));
select chk('relatório: em parte do mês o clube entra proporcional às horas (1 a 3/8: 45 de 120 min = R$ 112,50); valor digitado manda',
  (cir('rel1b')->'clube'->>'agenda_servico')::numeric = 112.50
  and (cir('rel1b')->'clube'->>'usado')::numeric - (cir('rel0b')->'clube'->>'usado')::numeric = 112.50
  and (cir('rel1c')->'clube'->>'usado')::numeric = 1000,
  jsonb_build_array(cir('rel1b')->'clube', cir('rel1c')->'clube'));
insert into ci_r values ('cx1', tt('caixa', '{"data":"2026-08-04"}'));
select chk('caixa do dia 4/8: os 2 pagamentos do Agenda Serviço aparecem marcados e o dinheiro esperado soma os R$ 13,50',
  ciok('cx1') and (select count(*) from jsonb_array_elements(cir('cx1')->'pagamentos') e where (e->>'imp')::boolean) = 2
  and jsonb_array_length(cir('cx1')->'pagamentos') - jsonb_array_length(cir('cx0')->'pagamentos') = 2
  and (cir('cx1')->>'dinheiro_esperado')::numeric - (cir('cx0')->>'dinheiro_esperado')::numeric = 13.50, cir('cx1'));
insert into ci_r values ('dia1', tt('dia', '{"data":"2026-08-03"}'));
select chk('agenda do dia 3/8: as 3 comandas do Agenda Serviço, marcadas (imp), sem procurar clube, com serviços, produto e pagamento',
  ciok('dia1') and (select count(*) from jsonb_array_elements(cir('dia1')->'agendamentos') e where (e->>'imp')::boolean) = 3
  and (select bool_and(not (e->>'assinante')::boolean and e->'clube_cob' = 'null'::jsonb)
         from jsonb_array_elements(cir('dia1')->'agendamentos') e where (e->>'imp')::boolean)
  and (select jsonb_array_length(e->'servicos') = 2 and jsonb_array_length(e->'produtos') = 1 and jsonb_array_length(e->'pagamentos') = 1
         from jsonb_array_elements(cir('dia1')->'agendamentos') e where e->>'inicio' = '09:00' and (e->>'imp')::boolean),
  cir('dia1')->'agendamentos');
insert into ci_r values ('cr1', tt('clube_resumo', '{"de":"2026-08-01","ate":"2026-08-31"}'));
select chk('Clube › Resumo continua só com o sistema novo (as horas do Agenda Serviço não entram)',
  ciok('cr1') and cir('cr1')->'uso' = cir('cr0')->'uso', jsonb_build_object('antes', cir('cr0')->'uso', 'depois', cir('cr1')->'uso'));
-- com "a comissão desconta a taxa" ligado, a comissão sai do que sobra depois da taxa, como no finalizar do sistema
update ag_config set comissao_desconta_taxa = true where barbearia_id = imb();
insert into ci_r values ('dt1', tt('imp_agenda', '{"mes":"2026-08"}'));
select chk('comissão que desconta a taxa: corte 22,28, sobrancelha 7,43 e pomada 10,69 (Pix: 1,13 de 114); barba no crédito 18,43 (1,14 de 38)',
  ciok('dt1')
  and (select jsonb_object_agg(i.nome, i.comissao_valor) from ag_agendamento_servicos i
        where i.agendamento_id = (ci_ag('2026-08-03', '09:00', 'Caique')).id) = '{"Corte de cabelo":22.28,"Sobrancelha":7.43}'::jsonb
  and (select v.comissao_valor from ag_vendas_produtos v where v.agendamento_id = (ci_ag('2026-08-03', '09:00', 'Caique')).id) = 10.69
  and (select i.comissao_valor from ag_agendamento_servicos i where i.agendamento_id = (ci_ag('2026-08-03', '10:30', 'Caique')).id) = 18.43,
  jsonb_build_object('c1', (select jsonb_object_agg(i.nome, i.comissao_valor) from ag_agendamento_servicos i
                             where i.agendamento_id = (ci_ag('2026-08-03', '09:00', 'Caique')).id),
                     'pomada', (select v.comissao_valor from ag_vendas_produtos v where v.agendamento_id = (ci_ag('2026-08-03', '09:00', 'Caique')).id),
                     'barba', (select i.comissao_valor from ag_agendamento_servicos i where i.agendamento_id = (ci_ag('2026-08-03', '10:30', 'Caique')).id)));
update ag_config set comissao_desconta_taxa = false where barbearia_id = imb();
insert into ci_r values ('dt2', tt('imp_agenda', '{"mes":"2026-08"}'));
select chk('desligado de novo e levado outra vez: volta à comissão cheia (corte 22,50)',
  ciok('dt2') and (select i.comissao_valor from ag_agendamento_servicos i
                    where i.agendamento_id = (ci_ag('2026-08-03', '09:00', 'Caique')).id and i.nome = 'Corte de cabelo') = 22.50);

-- ---------------------------------------------------------------- 3) só leitura
select (ci_ag('2026-08-03', '09:00', 'Caique')).id as ci_c1, imb() as ci_b,
       (select venda_ref from ag_vendas_produtos where imp_mes_id = :'ci_mes' and nome = 'BALM') as ci_ref,
       (select id from ag_vendas_produtos where imp_mes_id = :'ci_mes' and nome = 'BALM') as ci_vp,
       (select id from ag_agendamentos where imp_mes_id is null order by criado_em limit 1) as ci_novo \gset
insert into ci_r values ('g', jsonb_build_object(
  'obs', ci_tenta(format('update ag_agendamentos set obs = %L where id = %L', 'x', :'ci_c1')),
  'status', ci_tenta(format('update ag_agendamentos set status = %L where id = %L', 'confirmado', :'ci_c1')),
  'apagar', ci_tenta(format('delete from ag_agendamentos where id = %L', :'ci_c1')),
  'pag_apagar', ci_tenta(format('delete from ag_pagamentos where agendamento_id = %L', :'ci_c1')),
  'pag_valor', ci_tenta(format('update ag_pagamentos set valor = 1 where agendamento_id = %L', :'ci_c1')),
  'pag_novo', ci_tenta(format('insert into ag_pagamentos(barbearia_id, agendamento_id, data, forma_nome, valor) values (%L, %L, %L, %L, 1)',
                              :'ci_b', :'ci_c1', '2026-08-03', 'Pix')),
  'vp_apagar', ci_tenta(format('delete from ag_vendas_produtos where agendamento_id = %L', :'ci_c1')),
  'vp_novo', ci_tenta(format('insert into ag_vendas_produtos(barbearia_id, agendamento_id, data, nome) values (%L, %L, %L, %L)',
                             :'ci_b', :'ci_c1', '2026-08-03', 'X')),
  'serv_novo', ci_tenta(format('insert into ag_agendamento_servicos(agendamento_id, nome) values (%L, %L)', :'ci_c1', 'X')),
  'serv_preco', ci_tenta(format('update ag_agendamento_servicos set preco = 1 where agendamento_id = %L', :'ci_c1')),
  'serv_apagar', ci_tenta(format('delete from ag_agendamento_servicos where agendamento_id = %L', :'ci_c1')),
  'venda_apagar', ci_tenta(format('delete from ag_vendas_produtos where venda_ref = %L', :'ci_ref')),
  'venda_pag', ci_tenta(format('delete from ag_pagamentos where venda_ref = %L', :'ci_ref'))));
select chk('só leitura: a comanda, os serviços, o pagamento e os produtos do Agenda Serviço não mudam nem saem (motivo importado)',
  (select bool_and(value = '"motivo:importado"'::jsonb) and count(*) = 13 from jsonb_each(cir('g'))), cir('g'));
insert into ci_r values ('g2', jsonb_build_object(
  'com_chave', ci_tenta(format('update ag_agendamentos set obs = %L where id = %L', 'x', :'ci_c1'), true),
  'fk_nula', ci_tenta(format('update ag_vendas_produtos set barbeiro_id = null, produto_id = null where id = %L', :'ci_vp')),
  'normal', ci_tenta(format('update ag_agendamentos set obs = obs where id = %L', :'ci_novo')),
  'normal_serv', ci_tenta(format('insert into ag_agendamento_servicos(agendamento_id, nome) values (%L, %L)', :'ci_novo', 'X'))));
select chk('só leitura: com a chave da migração passa; profissional ou produto apagado do cadastro (fica vazio) passa; comanda do sistema novo não muda nada',
  :'ci_novo' <> '' and cir('g2') = '{"com_chave":"ci:passou","fk_nula":"ci:passou","normal":"ci:passou","normal_serv":"ci:passou"}'::jsonb, cir('g2'));
insert into ci_r values ('p1', tt('desfazer', jsonb_build_object('id', :'ci_c1')));
insert into ci_r values ('p2', tt('comanda_salvar', jsonb_build_object('id', :'ci_c1', 'obs', 'mudou')));
insert into ci_r values ('p3', tt('venda_desfazer', jsonb_build_object('venda_ref', :'ci_ref')));
insert into ci_r values ('p4', tt('status', jsonb_build_object('id', :'ci_c1', 'status', 'cancelado')));
insert into ci_r values ('p5', tt('finalizar', jsonb_build_object('id', :'ci_c1')));
insert into ci_r values ('p6', tt('remarcar', jsonb_build_object('id', :'ci_c1', 'data', '2026-12-16', 'inicio', '10:00')));
select chk('só leitura pelo painel: desfazer, editar, desfazer venda, cancelar, finalizar e remarcar são recusados e nada muda',
  cimot('p1') = 'importado' and cimot('p2') = 'importado' and cimot('p3') = 'importado'
  and not ciok('p4') and cimot('p5') = 'status' and cimot('p6') = 'status'
  and (ci_ag('2026-08-03', '09:00', 'Caique')).status = 'concluido' and (ci_ag('2026-08-03', '09:00', 'Caique')).obs is null
  and (ci_ag('2026-08-03', '09:00', 'Caique')).total = 114
  and ci_n('ag_agendamentos') = 7 and ci_n('ag_pagamentos') = 8 and ci_n('ag_vendas_produtos') = 7,
  jsonb_build_array(cir('p1'), cir('p2'), cir('p3'), cir('p4'), cir('p5'), cir('p6')));

-- ---------------------------------------------------------------- 4) Histórico: comandas do dia e o mês
insert into ci_r values ('h1', tt('imp_comandas', '{"mes":"2026-08","data":"2026-08-03"}'));
select chk('comandas do dia 3/8: Caíque com 3 comandas (corte + sobrancelha + pomada; clube; barba) e o BALM sem atendimento',
  ciok('h1') and cir('h1')->>'data' = '2026-08-03' and (cir('h1')->>'na_agenda')::boolean
  and jsonb_array_length(cir('h1')->'dias') = 6
  and cir('h1')->'totais' = '{"comandas":3,"servicos":98.00,"produtos":90.00,"clube":1}'::jsonb
  and jsonb_array_length(cir('h1')->'profissionais') = 1
  and cir('h1')->'profissionais'->0 @> '{"profissional":"Caíque","cadastro":true,"qtd":3,"total":188.00}'::jsonb
  and cir('h1')->'profissionais'->0->'comandas'->0 @> '{"hora":"09:00","cliente":"Cliente Teste Um","clube":false,"forma":"Pix","total":120.00}'::jsonb
  and jsonb_array_length(cir('h1')->'profissionais'->0->'comandas'->0->'servicos') = 2
  and cir('h1')->'profissionais'->0->'comandas'->0->'produtos' = '[{"nome":"POMADA DEMOI","qtd":2,"valor":60.00}]'::jsonb
  and (cir('h1')->'profissionais'->0->'comandas'->1->>'clube')::boolean
  and cir('h1')->'profissionais'->0->'avulsos' = '[{"nome":"BALM","qtd":1,"valor":30.00,"cliente":"Cliente Sem Atendimento"}]'::jsonb,
  cir('h1'));
insert into ci_r values ('h2', tt('imp_comandas', '{"mes":"2026-08","data":"2026-08-05"}'));
insert into ci_r values ('h3', tt('imp_comandas', '{"mes":"2026-08","data":"2026-08-20"}'));
insert into ci_r values ('h4', tt('imp_comandas', '{"mes":"2026-08","data":"ontem"}'));
insert into ci_r values ('h5', tt('imp_comandas', '{"mes":"2026-07"}'));
select chk('comandas: profissional sem cadastro aparece marcado; dia sem lançamento ou data inválida mostram o último dia; mês não importado não é achado',
  ciok('h2') and (select (e->>'cadastro')::boolean = false and (e->>'qtd')::int = 1 and jsonb_array_length(e->'comandas'->0->'produtos') = 1
                    from jsonb_array_elements(cir('h2')->'profissionais') e where e->>'profissional' = 'Carlos Teste')
  and cir('h3')->>'data' = '2026-08-12' and cir('h4')->>'data' = '2026-08-12'
  and cir('h3')->'profissionais'->0 @> '{"profissional":"Casa Teste","cadastro":false,"qtd":0,"total":25.00}'::jsonb
  and cimot('h5') = 'nao_encontrado', jsonb_build_array(cir('h2')->'profissionais', cir('h3'), cimot('h5')));
insert into ci_r values ('h6', tt('imp_meses'));
insert into ci_r values ('h7', tt('imp_mes', '{"mes":"2026-08"}'));
select chk('o mês diz que está na agenda (lista de meses e o mês, com o resumo)',
  (select (e->>'na_agenda')::boolean and (e->>'comandas_agenda')::int = 7 and e->>'agenda_em' is not null
     from jsonb_array_elements(cir('h6')->'meses') e where e->>'mes' = '2026-08-01')
  and (cir('h7')->'agenda'->>'na_agenda')::boolean and (cir('h7')->'agenda'->'resumo'->>'comandas')::int = 7,
  jsonb_build_array(cir('h6'), cir('h7')->'agenda'));

-- ---------------------------------------------------------------- 5) equipe
insert into ci_r values ('lu', jsonb_build_object('t', te_entrar('11900000520', 'tesoura5')->>'token'));
insert into ci_r values ('e1', te(cir('lu')->>'t', 'imp_comandas', '{"mes":"2026-08"}'));
insert into ci_r values ('e2', te(cir('lu')->>'t', 'imp_agenda', '{"mes":"2026-08"}'));
insert into ci_r values ('e3', te(cir('lu')->>'t', 'imp_agenda_tirar', '{"mes":"2026-08"}'));
insert into ci_r values ('u1', tt('usuario_salvar', jsonb_build_object('nome', 'Rita Comandas', 'login', 'rita.cmd', 'senha', 'relat123',
  'perms', jsonb_build_object('relatorios', true))));
insert into ci_r values ('rita', jsonb_build_object('t', te_entrar('rita.cmd', 'relat123')->>'token'));
insert into ci_r values ('e4', te(cir('rita')->>'t', 'imp_comandas', '{"mes":"2026-08","data":"2026-08-03"}'));
insert into ci_r values ('e5', te(cir('rita')->>'t', 'imp_agenda', '{"mes":"2026-08"}'));
insert into ci_r values ('e6', te(cir('rita')->>'t', 'imp_agenda_tirar', '{"mes":"2026-08"}'));
select chk('equipe: sem Relatórios não vê as comandas; com Relatórios vê; levar e tirar da agenda só o dono',
  cir('lu')->>'t' is not null and cimot('e1') = 'permissao' and cimot('e2') = 'permissao' and cimot('e3') = 'permissao'
  and ciok('u1') and ciok('e4') and (cir('e4')->'totais'->>'comandas')::int = 3
  and cimot('e5') = 'permissao' and cimot('e6') = 'permissao' and ci_n('ag_agendamentos') = 7,
  jsonb_build_array(cir('e1'), cir('e2'), cir('e3'), cir('u1'), cir('e4')->'ok', cir('e5'), cir('e6')));
delete from ag_sessoes where usuario_id = (cir('u1')->>'id')::uuid;
delete from ag_usuarios where id = (cir('u1')->>'id')::uuid;

-- ---------------------------------------------------------------- 6) de novo, tirar, trocar o mês e apagar
select (select jsonb_agg(jsonb_build_object('d', data, 'i', inicio, 'b', barbeiro_id, 't', total, 'f', fim) order by data, inicio, barbeiro_id)
          from ag_agendamentos where imp_mes_id is not null)::text as ci_antes \gset
insert into ci_r values ('a2', tt('imp_agenda', '{"mes":"2026-08"}'));
select chk('levar de novo dá o mesmo resultado (as comandas antigas saem e entram iguais)',
  ciok('a2') and (cir('a2') - 'pulados') = (cir('a1') - 'pulados') and ci_n('ag_agendamentos') = 7 and ci_n('ag_pagamentos') = 8
  and not exists(select 1 from ag_agendamentos where id = :'ci_c1')
  and (select jsonb_agg(jsonb_build_object('d', data, 'i', inicio, 'b', barbeiro_id, 't', total, 'f', fim) order by data, inicio, barbeiro_id)
         from ag_agendamentos where imp_mes_id is not null) = :'ci_antes'::jsonb, cir('a2'));
insert into ci_r values ('t1', tt('imp_agenda_tirar', '{"mes":"2026-08"}'));
insert into ci_r values ('rel2', ci_rel('2026-08-01', '2026-08-31'));
select chk('tirar da agenda: comandas, pagamentos e vendas saem; o mês continua no Histórico; o relatório volta ao que era',
  ciok('t1') and (cir('t1')->>'comandas')::int = 7 and ci_n('ag_agendamentos') = 0 and ci_n('ag_pagamentos') = 0
  and ci_n('ag_vendas_produtos') = 0 and not exists(select 1 from ag_agendamento_servicos i where not exists(
        select 1 from ag_agendamentos g where g.id = i.agendamento_id))
  and (select not na_agenda and agenda_resumo is null from ag_imp_meses where id = :'ci_mes')
  and (select count(*) from ag_imp_servicos where mes_id = :'ci_mes') = 10
  and cir('rel2')->'bruto' = cir('rel0')->'bruto' and cir('rel2')->'clube' = cir('rel0')->'clube'
  and ci_fora() = cir('fora0'), jsonb_build_array(cir('t1'), cir('rel2')->'clube'));
insert into ci_r values ('a3', tt('imp_agenda', '{"mes":"2026-08"}'));
insert into ci_r values ('s1', ag_imp_mes_criar(imb(), ci_cab('{"substituir":true}')));
select (cir('s1')->>'mes_id') as ci_mes2 \gset
select chk('trocar o mês (substituir) tira as comandas dele da agenda e avisa que estava lá',
  ciok('a3') and ciok('s1') and (cir('s1')->>'estava_na_agenda')::boolean and ci_n('ag_agendamentos') = 0 and ci_n('ag_pagamentos') = 0
  and ci_n('ag_vendas_produtos') = 0 and (select not na_agenda from ag_imp_meses where id = :'ci_mes2'), cir('s1'));
insert into ci_r values ('l2', ci_linhas(:'ci_mes2'));
insert into ci_r values ('a4', tt('imp_agenda', '{"mes":"2026-08"}'));
insert into ci_r values ('d1', tt('imp_apagar', '{"mes":"2026-08"}'));
select chk('apagar o mês tira as comandas dele da agenda e conta quantas eram',
  ciok('l2') and ciok('a4') and (cir('a4')->>'comandas')::int = 7 and ciok('d1') and (cir('d1')->>'comandas_agenda')::int = 7
  and ci_n('ag_agendamentos') = 0 and ci_n('ag_pagamentos') = 0 and ci_n('ag_vendas_produtos') = 0
  and not exists(select 1 from ag_imp_meses where mes = '2026-08-01') and ci_fora() = cir('fora0'), cir('d1'));

-- ---------------------------------------------------------------- 7) dezembro: hoje e depois de hoje ficam de fora
insert into ci_r values ('z1', ag_imp_mes_criar(imb(), jsonb_build_object('mes', '2026-12', 'inicio', '2026-12-01', 'fim', '2026-12-15',
  'resumo', jsonb_build_array(jsonb_build_object('profissional', 'Caíque', 'servicos', '80.00', 'produtos', '30.00', 'assinaturas', '0',
                                                 'bruto', '110.00', 'comissoes', '0', 'liquido', '110.00')))));
insert into ci_r values ('z2', ag_imp_linhas(imb(), jsonb_build_object('mes_id', cir('z1')->>'mes_id',
  'servicos', jsonb_build_array(im_s('2026-12-14', '10:00', 'Caíque', 'CORTE DE CABELO', '40.00', false, 'Pix', 'Cliente Teste Dez'),
                                im_s('2026-12-15', '09:00', 'Caíque', 'CORTE DE CABELO', '40.00', false, 'Pix', 'Cliente Teste Onze')),
  'produtos', jsonb_build_array(ci_p('2026-12-15', 'Caíque', 'POMADA DEMOI', 1, '30.00', 'Cliente Teste Onze')))));
insert into ci_r values ('z3', tt('imp_agenda', '{"mes":"2026-12"}'));
insert into ci_r values ('z4', tt('dia', '{"data":"2026-12-14"}'));
insert into ci_r values ('z5', tt('dia', '{"data":"2026-12-15"}'));
select chk('dezembro: só o dia 14 vai para a agenda; o atendimento e o produto de hoje (15/12) ficam de fora e são contados',
  ciok('z1') and ciok('z2') and ciok('z3') and cir('z3') @> '{"comandas":1,"produtos":0,"pagamentos":1,"de_hoje":1}'::jsonb
  and (select count(*) from jsonb_array_elements(cir('z4')->'agendamentos') e where (e->>'imp')::boolean) = 1
  and (select count(*) from jsonb_array_elements(cir('z5')->'agendamentos') e where (e->>'imp')::boolean) = 0, cir('z3'));
insert into ci_r values ('z6', tt('imp_apagar', '{"mes":"2026-12"}'));
insert into ci_r values ('j1', ag_imp_mes_criar(imb(), jsonb_build_object('mes', '2026-07', 'inicio', '2026-07-01', 'fim', '2026-07-31',
  'resumo', jsonb_build_array(jsonb_build_object('profissional', 'Carlos Teste', 'servicos', '50.00', 'produtos', '0', 'assinaturas', '0',
                                                 'bruto', '50.00', 'comissoes', '0', 'liquido', '50.00')))));
insert into ci_r values ('j2', ag_imp_linhas(imb(), jsonb_build_object('mes_id', cir('j1')->>'mes_id',
  'servicos', jsonb_build_array(im_s('2026-07-10', '10:00', 'Carlos Teste', 'CORTE', '50.00', false, 'Pix', 'Cliente Teste Doze')))));
insert into ci_r values ('j3', tt('imp_agenda', '{"mes":"2026-07"}'));
insert into ci_r values ('j4', tt('imp_agenda', '{"mes":"2026-06"}'));
insert into ci_r values ('j5', tt('imp_agenda', '{"mes":"junho"}'));
insert into ci_r values ('j6', tt('imp_agenda_tirar', '{"mes":"2026-06"}'));
select chk('mês só com quem não tem cadastro: nada para levar (e o mês não fica marcado); mês que não existe ou escrito errado é recusado',
  ciok('z6') and ciok('j1') and ciok('j2') and cimot('j3') = 'nada_para_agenda'
  and cir('j3')->'pulados' = '[{"profissional":"Carlos Teste","comandas":1,"valor":50.00}]'::jsonb
  and (select not na_agenda from ag_imp_meses where mes = '2026-07-01') and ci_n('ag_agendamentos') = 0
  and cimot('j4') = 'nao_encontrado' and cimot('j5') = 'mes' and cimot('j6') = 'nao_encontrado',
  jsonb_build_array(cir('j3'), cir('j4'), cir('j5'), cir('j6')));
insert into ci_r values ('j7', tt('imp_apagar', '{"mes":"2026-07"}'));
select chk('outra barbearia não vê nem leva nada',
  ag_x_imp_comandas('00000000-0000-4000-8000-000000000031', '{"mes":"2026-07"}')->>'motivo' = 'nao_encontrado'
  and ag_x_imp_agenda('00000000-0000-4000-8000-000000000031', '{"mes":"2026-07"}')->>'motivo' = 'nao_encontrado');

-- ---------------------------------------------------------------- 8) segurança
select chk('as funções novas não podem ser chamadas pelo site (anon) nem por authenticated e têm search_path fixo',
  not exists(select 1 from unnest(array['ag_imp_k(text)', 'ag_imp_kw(text)', 'ag_imp_guarda()', 'ag_imp_guarda_filho()',
                   'ag_imp_agenda(uuid,date)', 'ag_imp_agenda_tirar(uuid,date)', 'ag_imp_clube_periodo(uuid,date,date)',
                   'ag_x_imp_comandas(uuid,jsonb)', 'ag_x_imp_agenda(uuid,jsonb)', 'ag_x_imp_agenda_tirar(uuid,jsonb)']) f,
                   unnest(array['anon', 'authenticated']) r
              where has_function_privilege(r, f, 'execute'))
  and (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace
         and (p.proname like 'ag_imp_%' or p.proname like 'ag_x_imp_%') and has_function_privilege('anon', p.oid, 'execute')) = 1
  and not exists(select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
              and (p.proname like 'ag_imp_%' or p.proname like 'ag_x_imp_%')
              and not coalesce(p.proconfig::text like '%search_path=public%', false)));
select chk('as regras de só leitura estão nas 6 tabelas (comanda, serviços, pagamentos, produtos, créditos usados e links de pagamento)',
  (select count(*) from pg_trigger t where not t.tgisinternal and t.tgname in ('ag_aa_imp_guarda', 'ag_aa_imp_filho')) = 8
  and (select count(distinct t.tgrelid) from pg_trigger t where not t.tgisinternal and t.tgname in ('ag_aa_imp_guarda', 'ag_aa_imp_filho')) = 6);
select chk('ligar a chave da migração só vale dentro da função (fica desligada depois)',
  coalesce(current_setting('ag.imp', true), '') = '');

-- ---------------------------------------------------------------- limpeza
delete from ag_produtos where barbearia_id = imb() and nome = 'Pomada Demôi.' and ordem = 90;
update ag_servicos set sem_tempo = :'ci_st' where barbearia_id = imb() and nome = 'Sobrancelha';
update ag_config set comissao_desconta_taxa = :'ci_dt' where barbearia_id = imb();
select chk('limpeza: nada do teste ficou (sem meses, sem comandas importadas, sem a pomada e sem a Rita) e o resto não mudou',
  not exists(select 1 from ag_imp_meses) and ci_n('ag_agendamentos') = 0 and ci_n('ag_pagamentos') = 0 and ci_n('ag_vendas_produtos') = 0
  and not exists(select 1 from ag_produtos where nome = 'Pomada Demôi.') and not exists(select 1 from ag_usuarios where login = 'rita.cmd')
  and ci_fora() = cir('fora0'));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
