\set QUIET on
-- ===== Histórico de vendas de produtos (editar e cancelar) + apagar vários bloqueios (043) =====
-- Roda depois de teste_sem_telefone.sql, com a 043 aplicada logo antes.
-- Vendas de balcão num dia de 200 dias atrás (longe dos outros testes); a comanda e os bloqueios numa
-- quinta-feira daqui a uns 150 dias. Telefone de mentira 35999990586.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create or replace function vhb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function vh_d0() returns date language sql as $$ select ag_hoje() - 200 $$;
create or replace function vh_dia(k int default 0) returns date language sql as
$$ select ag_hoje() + 150 + ((4 - extract(dow from ag_hoje() + 150)::int + 7) % 7) + k $$;
create temp table vh_r(k text primary key, v jsonb);
create or replace function vhr(p text) returns jsonb language sql as $$ select v from vh_r where k = p $$;
create or replace function vh_ok(k text) returns boolean language sql as $$ select coalesce((vhr(k)->>'ok')::boolean, false) $$;
create or replace function vh_mot(k text) returns text language sql as $$ select vhr(k)->>'motivo' $$;
create or replace function vh_p(p_nome text) returns ag_produtos language sql as
$$ select * from ag_produtos where barbearia_id = vhb() and nome = p_nome $$;
create or replace function vh_forma(p_nome text default 'Dinheiro') returns uuid language sql as
$$ select id from ag_formas_pagamento where barbearia_id = vhb() and nome = p_nome $$;
create or replace function vh_it(p_nome text, p_qtd int, p_preco numeric) returns jsonb language sql as
$$ select jsonb_build_object('produto_id', (vh_p(p_nome)).id, 'qtd', p_qtd, 'preco_unit', p_preco) $$;
create or replace function vh_pg(p_valor numeric, p_forma text default 'Dinheiro') returns jsonb language sql as
$$ select jsonb_build_array(jsonb_build_object('forma_id', vh_forma(p_forma), 'valor', p_valor)) $$;
-- a lista do histórico no período dos testes de balcão
create or replace function vh_lista(p_extra jsonb default '{}') returns jsonb language sql as
$$ select tt('vendas', jsonb_build_object('de', vh_d0(), 'ate', vh_d0() + 1) || p_extra) $$;
create or replace function vh_venda(p_ref uuid) returns jsonb language sql as
$$ select x from jsonb_array_elements(vh_lista()->'itens') x where x->>'venda_ref' = p_ref::text $$;
create or replace function vh_ref(k text) returns uuid language sql as $$ select (vhr(k)->>'venda_ref')::uuid $$;
create or replace function vh_linha(p_ref uuid, p_nome text) returns ag_vendas_produtos language sql as
$$ select * from ag_vendas_produtos where venda_ref = p_ref and nome = p_nome $$;
create or replace function vh_log(p_ref uuid, p_acao text) returns ag_vendas_log language sql as
$$ select * from ag_vendas_log where venda_ref = p_ref and acao = p_acao order by criado_em desc, id limit 1 $$;
create or replace function vh_foto(p_ref uuid) returns jsonb language sql as
$$ select jsonb_build_object('linhas', (select jsonb_agg(to_jsonb(v) order by v.nome) from ag_vendas_produtos v where v.venda_ref = p_ref),
     'pag', (select jsonb_agg(to_jsonb(p) order by p.valor) from ag_pagamentos p where p.venda_ref = p_ref),
     'estoque', (vh_p('Pomada VH A')).estoque, 'log', (select count(*) from ag_vendas_log where venda_ref = p_ref)) $$;
-- alguém da equipe, para conferir quem pode o quê
create or replace function vh_u(p_barb text, p_perms jsonb) returns jsonb language sql as
$$ select jsonb_build_object('papel', 'equipe', 'nome', 'Equipe VH', 'barbeiro_id', bid(p_barb), 'perms', p_perms) $$;
create or replace function vh_pode(p_u jsonb, p_acao text, d jsonb default '{}') returns boolean language sql as
$$ select coalesce(ag_adm_permite(vhb(), p_u, p_acao, d), false) $$;
-- o histórico como alguém da equipe o recebe (a comissão depende da permissão)
create or replace function vh_como(p_u jsonb, d jsonb) returns jsonb language plpgsql as
$$ begin perform set_config('ag.eu', p_u::text, true); return ag_x_vendas(vhb(), d); end $$;
create or replace function vh_blq(p_barb text, p_dia date, p_ini text, p_fim text, p_extra jsonb default '{}') returns jsonb language sql as
$$ select tt('bloquear', jsonb_strip_nulls(jsonb_build_object('barbeiro_id', bid(p_barb), 'data', p_dia, 'inicio', p_ini, 'fim', p_fim, 'motivo', 'Teste VH')) || p_extra) $$;
create or replace function vh_bid(p_barb text, p_dia date, p_ini text) returns uuid language sql as
$$ select id from ag_bloqueios where barbearia_id = vhb() and motivo = 'Teste VH' and barbeiro_id is not distinct from bid(p_barb)
    and data = p_dia and inicio = p_ini::time $$;
create or replace function vh_nblq() returns int language sql as
$$ select count(*)::int from ag_bloqueios where barbearia_id = vhb() and motivo = 'Teste VH' $$;
create or replace function vh_aviso() returns ag_notificacoes language sql as
$$ select * from ag_notificacoes where barbearia_id = vhb() and tipo = 'desbloqueio' order by id desc limit 1 $$;

-- ---------------------------------------------------------------- 0) preparo
insert into vh_r values ('pa', tt('produto_salvar', jsonb_build_object('nome', 'Pomada VH A', 'preco', 50, 'estoque', 10, 'ativo', true)));
insert into vh_r values ('pb', tt('produto_salvar', jsonb_build_object('nome', 'Oleo VH B', 'preco', 30, 'comissao_pct', 20, 'ativo', true)));
update ag_barbeiros set comissao_produto = 10 where id = bid('Saulo');
select chk('preparo: dois produtos de mentira (um com estoque) e nenhuma venda no período do teste',
  vh_ok('pa') and vh_ok('pb') and (vh_p('Pomada VH A')).estoque = 10 and (vh_p('Oleo VH B')).estoque is null
  and (vh_lista()->'resumo'->>'vendas')::int = 0 and jsonb_array_length(vh_lista()->'itens') = 0 and jsonb_array_length(vh_lista()->'canceladas') = 0, vh_lista());

-- ---------------------------------------------------------------- 1) a venda aparece no histórico
insert into vh_r values ('v1', tt('venda', jsonb_build_object('data', vh_d0(), 'barbeiro_id', bid('Saulo'), 'desconto', 13,
  'produtos', jsonb_build_array(vh_it('Pomada VH A', 2, 50), vh_it('Oleo VH B', 1, 30)), 'pagamentos', vh_pg(117))));
insert into vh_r values ('l1', vh_lista());
select chk('histórico: a venda de balcão aparece com produtos, desconto, total, quem ofereceu e pagamento',
  vh_ok('v1') and (vhr('l1')->'resumo'->>'vendas')::int = 1 and (vhr('l1')->'resumo'->>'unidades')::int = 3
  and (vhr('l1')->'resumo'->>'total')::numeric = 117 and (vh_venda(vh_ref('v1'))->>'origem') = 'balcao'
  and (vh_venda(vh_ref('v1'))->>'bruto')::numeric = 130 and (vh_venda(vh_ref('v1'))->>'desconto')::numeric = 13
  and (vh_venda(vh_ref('v1'))->>'total')::numeric = 117 and vh_venda(vh_ref('v1'))->>'barbeiro' = 'Saulo'
  and vh_venda(vh_ref('v1'))->>'barbeiro_id' = bid('Saulo')::text and jsonb_array_length(vh_venda(vh_ref('v1'))->'itens') = 2
  and vh_venda(vh_ref('v1'))->'pagamentos'->0->>'forma_nome' = 'Dinheiro' and (vh_venda(vh_ref('v1'))->'pagamentos'->0->>'valor')::numeric = 117
  and vh_venda(vh_ref('v1'))->'editada' = 'null'::jsonb and vh_venda(vh_ref('v1'))->>'data' = vh_d0()::text
  and vh_venda(vh_ref('v1'))->>'hora' ~ '^\d\d:\d\d$', vhr('l1'));
select chk('histórico: mais vendidos, comissão de cada produto (10% do Saulo e 20% do produto) e estoque baixado',
  vhr('l1')->'por_produto'->0->>'nome' = 'Pomada VH A' and (vhr('l1')->'por_produto'->0->>'qtd')::int = 2
  and (vh_linha(vh_ref('v1'), 'Pomada VH A')).comissao_pct = 10 and (vh_linha(vh_ref('v1'), 'Oleo VH B')).comissao_pct = 20
  and (vhr('l1')->'resumo'->>'comissao')::numeric = (select sum(comissao_valor) from ag_vendas_produtos where venda_ref = vh_ref('v1'))
  and (vh_p('Pomada VH A')).estoque = 8, vhr('l1'));

insert into vh_r values ('lq', vh_como(vh_u('Saulo', '{"caixa":true}'), jsonb_build_object('de', vh_d0(), 'ate', vh_d0())));
insert into vh_r values ('lr', vh_como(vh_u('Saulo', '{"relatorios":true}'), jsonb_build_object('de', vh_d0(), 'ate', vh_d0())));
select chk('histórico: quem só tem o Caixa vê a venda sem nenhuma comissão; com Relatórios, a comissão aparece',
  (vhr('lq')->'resumo'->>'vendas')::int = 1 and vhr('lq')->'resumo'->'comissao' = 'null'::jsonb and vhr('lq')->'itens'->0->'comissao' = 'null'::jsonb
  and not (vhr('lq')->'itens'->0->'itens'->0 ? 'comissao_valor') and vhr('lq')::text not like '%comissao_valor%'
  and jsonb_array_length(vhr('lq')->'itens'->0->'itens') = 2 and vhr('lq')->'itens'->0->'itens'->0->>'nome' = 'Oleo VH B'
  and (vhr('lr')->'resumo'->>'comissao')::numeric > 0 and (vhr('lr')->'itens'->0->'itens'->0 ? 'comissao_valor'), vhr('lq'));

-- ---------------------------------------------------------------- 2) editar
insert into vh_r values ('c1', to_jsonb((select min(criado_em) from ag_vendas_produtos where venda_ref = vh_ref('v1'))));
update ag_produtos set comissao_pct = 35 where id = (vh_p('Pomada VH A')).id;
insert into vh_r values ('e1', tt('venda_editar', jsonb_build_object('venda_ref', vh_ref('v1'), 'barbeiro_id', bid('Saulo'), 'desconto', 0,
  'produtos', jsonb_build_array(vh_it('Pomada VH A', 1, 50)), 'pagamentos', vh_pg(50, 'Pix'))));
select chk('editar: tira um produto, muda a quantidade e o pagamento; mesma venda, mesmo dia e mesma hora; estoque acertado',
  vh_ok('e1') and vhr('e1')->>'venda_ref' = vh_ref('v1')::text and (vhr('e1')->>'total')::numeric = 50
  and (select count(*) from ag_vendas_produtos where venda_ref = vh_ref('v1')) = 1
  and (vh_linha(vh_ref('v1'), 'Pomada VH A')).qtd = 1 and (vh_linha(vh_ref('v1'), 'Pomada VH A')).valor_final = 50
  and (vh_linha(vh_ref('v1'), 'Pomada VH A')).data = vh_d0()
  and to_jsonb((vh_linha(vh_ref('v1'), 'Pomada VH A')).criado_em) = vhr('c1')
  and (select count(*) = 1 and min(forma_nome) = 'Pix' and sum(valor) = 50 from ag_pagamentos where venda_ref = vh_ref('v1'))
  and (vh_p('Pomada VH A')).estoque = 9, vh_foto(vh_ref('v1')));
select chk('editar: com o mesmo profissional, o produto que já estava fica com a comissão (%) do dia da venda',
  (vh_linha(vh_ref('v1'), 'Pomada VH A')).comissao_pct = 10 and (vh_linha(vh_ref('v1'), 'Pomada VH A')).comissao_valor = 5.00, vh_foto(vh_ref('v1')));
select chk('editar: fica registrado quem mudou e como era; o histórico mostra "editada"',
  (select count(*) from ag_vendas_log where venda_ref = vh_ref('v1')) = 1 and (vh_log(vh_ref('v1'), 'editada')).quem = 'Dono'
  and ((vh_log(vh_ref('v1'), 'editada')).antes->>'total')::numeric = 117 and ((vh_log(vh_ref('v1'), 'editada')).depois->>'total')::numeric = 50
  and jsonb_array_length((vh_log(vh_ref('v1'), 'editada')).antes->'itens') = 2 and (vh_log(vh_ref('v1'), 'editada')).data = vh_d0()
  and vh_venda(vh_ref('v1'))->'editada'->>'quem' = 'Dono' and vh_venda(vh_ref('v1'))->'editada'->>'quando' ~ '^\d\d/\d\d \d\d:\d\d$'
  and (vh_lista()->'resumo'->>'vendas')::int = 1, vh_venda(vh_ref('v1')));
insert into vh_r values ('e2', tt('venda_editar', jsonb_build_object('venda_ref', vh_ref('v1'), 'barbeiro_id', bid('Gustavo'), 'desconto', 0, 'data', vh_d0() + 1,
  'produtos', jsonb_build_array(vh_it('Pomada VH A', 1, 50), vh_it('Oleo VH B', 2, 25)), 'pagamentos', vh_pg(100, 'Cartão Crédito'))));
select chk('editar: trocar quem ofereceu usa a comissão de hoje (35% do produto); dá para pôr produto, mudar o preço e o dia',
  vh_ok('e2') and (vh_linha(vh_ref('v1'), 'Pomada VH A')).barbeiro_id = bid('Gustavo') and (vh_linha(vh_ref('v1'), 'Pomada VH A')).comissao_pct = 35
  and (vh_linha(vh_ref('v1'), 'Oleo VH B')).qtd = 2 and (vh_linha(vh_ref('v1'), 'Oleo VH B')).preco_unit = 25
  and (vh_linha(vh_ref('v1'), 'Oleo VH B')).data = vh_d0() + 1 and (select min(data) = vh_d0() + 1 and min(taxa_valor) = round(100 * (select taxa_pct from ag_formas_pagamento where id = vh_forma('Cartão Crédito')) / 100, 2)
         and min(taxa_valor) > 0 from ag_pagamentos where venda_ref = vh_ref('v1'))
  and vh_venda(vh_ref('v1'))->>'barbeiro' = 'Gustavo' and (vh_venda(vh_ref('v1'))->>'total')::numeric = 100, vh_foto(vh_ref('v1')));
insert into vh_r values ('e3', tt('venda_editar', jsonb_build_object('venda_ref', vh_ref('v1'), 'barbeiro_id', '', 'desconto', 0,
  'produtos', jsonb_build_array(vh_it('Pomada VH A', 1, 50)), 'pagamentos', vh_pg(50))));
select chk('editar: venda da barbearia fica sem comissão',
  vh_ok('e3') and (vh_linha(vh_ref('v1'), 'Pomada VH A')).barbeiro_id is null and (vh_linha(vh_ref('v1'), 'Pomada VH A')).comissao_valor = 0
  and vh_venda(vh_ref('v1'))->>'barbeiro' is null and (select count(*) from ag_vendas_log where venda_ref = vh_ref('v1')) = 3, vh_foto(vh_ref('v1')));

-- recusas: nada muda
insert into vh_r values ('f0', vh_foto(vh_ref('v1')));
insert into vh_r values ('r1', tt('venda_editar', jsonb_build_object('venda_ref', vh_ref('v1'), 'barbeiro_id', bid('Saulo'), 'desconto', 0,
  'produtos', jsonb_build_array(vh_it('Pomada VH A', 3, 50)), 'pagamentos', vh_pg(10))));
insert into vh_r values ('r2', tt('venda_editar', jsonb_build_object('venda_ref', vh_ref('v1'), 'barbeiro_id', bid('Saulo'),
  'produtos', jsonb_build_array(jsonb_build_object('produto_id', '00000000-0000-4000-8000-000000000001', 'qtd', 1, 'preco_unit', 5)), 'pagamentos', vh_pg(5))));
insert into vh_r values ('r3', tt('venda_editar', jsonb_build_object('venda_ref', vh_ref('v1'), 'produtos', '[]'::jsonb)));
insert into vh_r values ('r4', tt('venda_editar', jsonb_build_object('venda_ref', '00000000-0000-4000-8000-000000000002',
  'produtos', jsonb_build_array(vh_it('Pomada VH A', 1, 50)), 'pagamentos', vh_pg(50))));
insert into vh_r values ('r5', tt('venda_editar', jsonb_build_object('venda_ref', vh_ref('v1'), 'barbeiro_id', bid('Saulo'), 'desconto', 0,
  'produtos', jsonb_build_array(vh_it('Pomada VH A', 1, 50)), 'pagamentos',
  jsonb_build_array(jsonb_build_object('forma_id', '00000000-0000-4000-8000-000000000003', 'valor', 50)))));
select chk('editar recusado: pagamento diferente do total, produto ou forma que não existe, lista vazia e venda que não existe',
  vh_mot('r1') = 'pagamento_diferente' and vh_mot('r2') = 'produto' and vh_mot('r3') = 'vazio' and vh_mot('r4') = 'venda' and vh_mot('r5') = 'forma',
  jsonb_build_object('r1', vhr('r1'), 'r2', vhr('r2'), 'r3', vhr('r3'), 'r4', vhr('r4'), 'r5', vhr('r5')));
select chk('editar recusado: a venda, o pagamento, o estoque e o registro ficam exatamente como estavam', vh_foto(vh_ref('v1')) = vhr('f0'),
  jsonb_build_object('antes', vhr('f0'), 'depois', vh_foto(vh_ref('v1'))));

-- ---------------------------------------------------------------- 3) venda feita na comanda
insert into vh_r values ('ag', tt('agendar', jsonb_build_object('barbeiro_id', bid('Saulo'), 'data', vh_dia(), 'inicio', '09:00',
  'servicos', jsonb_build_array(sid('Corte de cabelo')), 'cliente_nome', 'Cliente VH', 'cliente_telefone', '35999990586', 'atraso_ok', true)));
insert into vh_r values ('fz', tt('finalizar', jsonb_build_object('id', vhr('ag')->'criados'->0->>'id',
  'produtos', jsonb_build_array(vh_it('Oleo VH B', 1, 30)),
  'pagamentos', vh_pg((select coalesce(sum(preco), 0) + 30 from ag_agendamento_servicos where agendamento_id = (vhr('ag')->'criados'->0->>'id')::uuid)))));
insert into vh_r values ('lc', tt('vendas', jsonb_build_object('de', vh_dia(), 'ate', vh_dia(), 'produto_id', (vh_p('Oleo VH B')).id)));
select chk('comanda: a venda feita no atendimento aparece como "comanda", com o cliente, e não dá para editar por aqui',
  vh_ok('ag') and vh_ok('fz') and jsonb_array_length(vhr('lc')->'itens') = 1 and vhr('lc')->'itens'->0->>'origem' = 'comanda'
  and vhr('lc')->'itens'->0->>'cliente' = 'Cliente VH' and vhr('lc')->'itens'->0->>'agendamento_id' = vhr('ag')->'criados'->0->>'id'
  and vhr('lc')->'itens'->0->'venda_ref' = 'null'::jsonb and vhr('lc')->'itens'->0->'pagamentos' = 'null'::jsonb
  and vhr('lc')->'itens'->0->>'inicio' = '09:00' and (vhr('lc')->'itens'->0->>'total')::numeric = 30, jsonb_build_object('ag', vhr('ag'), 'fz', vhr('fz'), 'lc', vhr('lc')));
-- uma venda com referência presa a uma comanda (como as que vieram do Agenda Serviço) também não muda por aqui
update ag_vendas_produtos set agendamento_id = (vhr('ag')->'criados'->0->>'id')::uuid where venda_ref = vh_ref('v1');
insert into vh_r values ('r6', tt('venda_editar', jsonb_build_object('venda_ref', vh_ref('v1'), 'barbeiro_id', bid('Saulo'), 'desconto', 0,
  'produtos', jsonb_build_array(vh_it('Pomada VH A', 1, 50)), 'pagamentos', vh_pg(50))));
update ag_vendas_produtos set agendamento_id = null where venda_ref = vh_ref('v1');
select chk('editar recusado: venda presa a uma comanda', vh_mot('r6') = 'venda_fixa' and vh_foto(vh_ref('v1')) = vhr('f0'), vhr('r6'));

-- ---------------------------------------------------------------- 4) filtros
insert into vh_r values ('v2', tt('venda', jsonb_build_object('data', vh_d0(), 'barbeiro_id', bid('Saulo'), 'desconto', 0,
  'produtos', jsonb_build_array(vh_it('Oleo VH B', 1, 30)), 'pagamentos', vh_pg(30))));
select chk('filtros: por produto, por quem ofereceu, só as da barbearia e período invertido',
  vh_ok('v2') and (vh_lista()->'resumo'->>'vendas')::int = 2
  and (vh_lista(jsonb_build_object('produto_id', (vh_p('Oleo VH B')).id))->'resumo'->>'vendas')::int = 1
  and (vh_lista(jsonb_build_object('barbeiro_id', bid('Saulo')))->'itens'->0->>'venda_ref') = vh_ref('v2')::text
  and (vh_lista(jsonb_build_object('barbeiro_id', bid('Saulo')))->'resumo'->>'vendas')::int = 1
  and (vh_lista(jsonb_build_object('barbeiro_id', 'casa'))->'itens'->0->>'venda_ref') = vh_ref('v1')::text
  and (vh_lista(jsonb_build_object('barbeiro_id', bid('Rangel')))->'resumo'->>'vendas')::int = 0
  and (tt('vendas', jsonb_build_object('de', vh_d0() + 1, 'ate', vh_d0()))->'resumo'->>'vendas')::int = 2
  and (tt('vendas', jsonb_build_object('de', vh_d0() + 1, 'ate', vh_d0() + 1))->'itens'->0->>'venda_ref') = vh_ref('v1')::text
  and (tt('vendas', jsonb_build_object('de', vh_d0(), 'ate', vh_d0()))->'itens'->0->>'venda_ref') = vh_ref('v2')::text
  and (tt('vendas', jsonb_build_object('de', vh_d0() - 3, 'ate', vh_d0() - 1))->'resumo'->>'vendas')::int = 0
  and (tt('vendas')->>'ok')::boolean and tt('vendas')->>'ate' = ag_hoje()::text and tt('vendas')->>'de' = (ag_hoje() - 29)::text, vh_lista());

-- ---------------------------------------------------------------- 5) cancelar
insert into vh_r values ('x1', tt('venda_desfazer', jsonb_build_object('venda_ref', vh_ref('v1'))));
insert into vh_r values ('x2', tt('venda_desfazer', jsonb_build_object('venda_ref', vh_ref('v1'))));
select chk('cancelar: a venda some, o pagamento sai, o estoque volta e fica registrado o que era e quem cancelou',
  vh_ok('x1') and not vh_ok('x2') and not exists(select 1 from ag_vendas_produtos where venda_ref = vh_ref('v1'))
  and not exists(select 1 from ag_pagamentos where venda_ref = vh_ref('v1')) and (vh_p('Pomada VH A')).estoque = 10
  and (select count(*) from ag_vendas_log where venda_ref = vh_ref('v1') and acao = 'cancelada') = 1
  and (vh_log(vh_ref('v1'), 'cancelada')).quem = 'Dono' and ((vh_log(vh_ref('v1'), 'cancelada')).antes->>'total')::numeric = 50
  and (vh_log(vh_ref('v1'), 'cancelada')).data = vh_d0() + 1
  and (vh_lista()->'resumo'->>'vendas')::int = 1 and jsonb_array_length(vh_lista()->'canceladas') = 1
  and vh_lista()->'canceladas'->0->>'itens' = '1x Pomada VH A' and vh_lista()->'canceladas'->0->>'quem' = 'Dono'
  and (vh_lista()->'canceladas'->0->>'total')::numeric = 50
  and jsonb_array_length(vh_lista(jsonb_build_object('produto_id', (vh_p('Oleo VH B')).id))->'canceladas') = 0, vh_lista());
insert into vh_r values ('x3', tt('venda_desfazer', jsonb_build_object('venda_ref', vh_ref('v2'))));

-- ---------------------------------------------------------------- 6) quem pode ver, editar e cancelar
select chk('acesso: o histórico abre com Caixa ou Relatórios; editar pede Caixa (como registrar e desfazer a venda)',
  vh_pode(vh_u('Saulo', '{"caixa":true}'), 'vendas') and vh_pode(vh_u('Saulo', '{"relatorios":true}'), 'vendas')
  and not vh_pode(vh_u('Saulo', '{"finalizar":true,"agendar":true}'), 'vendas')
  and vh_pode(vh_u('Saulo', '{"caixa":true}'), 'venda_editar') and not vh_pode(vh_u('Saulo', '{"relatorios":true}'), 'venda_editar')
  and vh_pode(vh_u('Saulo', '{"caixa":true}'), 'venda_desfazer') and not vh_pode(vh_u('Saulo', '{"relatorios":true}'), 'venda_desfazer'));

-- ---------------------------------------------------------------- 7) apagar vários bloqueios
insert into vh_r values ('b1', vh_blq('Saulo', vh_dia(1), '10:00', '11:00'));
insert into vh_r values ('b2', vh_blq('Saulo', vh_dia(1), '15:00', '15:30'));
insert into vh_r values ('b3', vh_blq('Gustavo', vh_dia(2), '10:00', '11:00'));
insert into vh_r values ('b4', vh_blq(null, vh_dia(2), '12:00', '13:00'));
insert into vh_r values ('b5', vh_blq('Saulo', vh_dia(7), '17:00', '18:00', jsonb_build_object('data_fim', vh_dia(28),
  'dias_semana', jsonb_build_array(extract(dow from vh_dia(7))::int))));
insert into vh_r values ('b6', vh_blq('Rangel', vh_dia(3), '10:00', '11:00'));
insert into vh_r values ('b7', vh_blq('Rangel', vh_dia(4), '10:00', '11:00'));
select chk('bloqueios: preparo (6 avulsos e uma série de 4 semanas)', vh_nblq() = 10 and (vhr('b5')->>'criados')::int = 4, vhr('b5'));
select chk('acesso: apagar vários segue a regra de apagar um (só os meus; "todos os profissionais" pede Configurações)',
  vh_pode(vh_u('Saulo', '{"bloquear":true}'), 'desbloquear_varios', jsonb_build_object('ids', jsonb_build_array(vh_bid('Saulo', vh_dia(1), '10:00'), vh_bid('Saulo', vh_dia(1), '15:00'))))
  and not vh_pode(vh_u('Saulo', '{"bloquear":true}'), 'desbloquear_varios', jsonb_build_object('ids', jsonb_build_array(vh_bid('Saulo', vh_dia(1), '10:00'), vh_bid('Gustavo', vh_dia(2), '10:00'))))
  and vh_pode(vh_u('Saulo', '{"bloquear":true,"agenda_todos":true}'), 'desbloquear_varios', jsonb_build_object('ids', jsonb_build_array(vh_bid('Saulo', vh_dia(1), '10:00'), vh_bid('Gustavo', vh_dia(2), '10:00'))))
  and not vh_pode(vh_u('Saulo', '{"bloquear":true,"agenda_todos":true}'), 'desbloquear_varios', jsonb_build_object('ids', jsonb_build_array(vh_bid(null, vh_dia(2), '12:00'))))
  and vh_pode(vh_u('Saulo', '{"bloquear":true,"config":true}'), 'desbloquear_varios', jsonb_build_object('ids', jsonb_build_array(vh_bid(null, vh_dia(2), '12:00'), vh_bid('Saulo', vh_dia(1), '10:00'))))
  and not vh_pode(vh_u('Saulo', '{"agenda_todos":true,"config":true}'), 'desbloquear_varios', jsonb_build_object('ids', jsonb_build_array(vh_bid('Saulo', vh_dia(1), '10:00')))));
insert into vh_r values ('n0', to_jsonb((select coalesce(max(id), 0) from ag_notificacoes)));
insert into vh_r values ('d1', tt('desbloquear_varios', jsonb_build_object('ids', jsonb_build_array(vh_bid('Saulo', vh_dia(1), '10:00'),
  vh_bid('Saulo', vh_dia(1), '15:00'), vh_bid('Gustavo', vh_dia(2), '10:00'), vh_bid(null, vh_dia(2), '12:00'), 'lixo', '00000000-0000-4000-8000-000000000009'))));
select chk('bloqueios: apaga os 4 escolhidos de uma vez (o que não é bloqueio é ignorado) e deixa os outros',
  vh_ok('d1') and (vhr('d1')->>'apagados')::int = 4 and vh_nblq() = 6, vhr('d1'));
select chk('bloqueios: o painel recebe um aviso só, falando do conjunto (4 horários e o período)',
  (select count(*) from ag_notificacoes where id > (vhr('n0')#>>'{}')::bigint and tipo = 'desbloqueio') = 1 and (vh_aviso()).qtd = 4
  and (vh_aviso()).titulo = 'Horários liberados'
  and (vh_aviso()).texto = '4 horários, de ' || to_char(vh_dia(1), 'DD/MM') || ' a ' || to_char(vh_dia(2), 'DD/MM'), to_jsonb(vh_aviso()));
insert into vh_r values ('d2', tt('desbloquear_varios', jsonb_build_object('ids', jsonb_build_array(vh_bid('Rangel', vh_dia(3), '10:00'), vh_bid('Rangel', vh_dia(4), '10:00')))));
select chk('bloqueios: o mesmo horário do mesmo profissional em dias diferentes mantém o aviso de sempre (2 datas)',
  vh_ok('d2') and (vhr('d2')->>'apagados')::int = 2 and (vh_aviso()).qtd = 2 and (vh_aviso()).texto like 'Rangel · 10:00 às 11:00 · 2 datas%', to_jsonb(vh_aviso()));
insert into vh_r values ('d3', tt('desbloquear_varios', jsonb_build_object('ids', jsonb_build_array(vh_bid('Saulo', vh_dia(7), '17:00')))));
select chk('bloqueios: de um que se repete, sem pedir as próximas, sai só o escolhido', vh_ok('d3') and (vhr('d3')->>'apagados')::int = 1 and vh_nblq() = 3, vhr('d3'));
insert into vh_r values ('d4', tt('desbloquear_varios', jsonb_build_object('serie', 'proximos', 'ids', jsonb_build_array(vh_bid('Saulo', vh_dia(14), '17:00')))));
select chk('bloqueios: pedindo "este e os próximos", sai a série dali em diante', vh_ok('d4') and (vhr('d4')->>'apagados')::int = 3 and vh_nblq() = 0, vhr('d4'));
insert into vh_r values ('d5', tt('desbloquear_varios', jsonb_build_object('ids', '[]'::jsonb)));
insert into vh_r values ('d6', tt('desbloquear_varios', jsonb_build_object('ids', 'x')));
insert into vh_r values ('d7', tt('desbloquear_varios', jsonb_build_object('ids', jsonb_build_array('00000000-0000-4000-8000-000000000009'))));
insert into vh_r values ('d8', tt('desbloquear_varios', jsonb_build_object('ids',
  (select jsonb_agg(id) from (select id from ag_bloqueios where barbearia_id <> vhb() limit 3) q))));
select chk('bloqueios: lista vazia ou errada é recusada; bloqueio que não existe ou de outra barbearia não é apagado',
  vh_mot('d5') = 'vazio' and vh_mot('d6') = 'vazio' and not vh_ok('d7') and (vhr('d7')->>'apagados')::int = 0
  and (vh_mot('d8') = 'vazio' or (not vh_ok('d8') and (vhr('d8')->>'apagados')::int = 0)),
  jsonb_build_object('d5', vhr('d5'), 'd6', vhr('d6'), 'd7', vhr('d7'), 'd8', vhr('d8')));

-- ---------------------------------------------------------------- limpeza
delete from ag_agendamentos where id = (vhr('ag')->'criados'->0->>'id')::uuid;
delete from ag_clientes where barbearia_id = vhb() and chave = ag_chave('35999990586');
delete from ag_vendas_log where barbearia_id = vhb() and venda_ref in (vh_ref('v1'), vh_ref('v2'));
delete from ag_notificacoes where id > (vhr('n0')#>>'{}')::bigint and tipo in ('bloqueio', 'desbloqueio');
delete from ag_produtos where barbearia_id = vhb() and nome in ('Pomada VH A', 'Oleo VH B');
update ag_barbeiros set comissao_produto = 20 where id = bid('Saulo');
select chk('limpeza: nada das vendas, da comanda, dos produtos e dos bloqueios de mentira ficou',
  not exists(select 1 from ag_vendas_produtos where barbearia_id = vhb() and nome in ('Pomada VH A', 'Oleo VH B'))
  and not exists(select 1 from ag_pagamentos where venda_ref in (vh_ref('v1'), vh_ref('v2')))
  and not exists(select 1 from ag_agendamentos where barbearia_id = vhb() and cliente_chave = ag_chave('35999990586'))
  and not exists(select 1 from ag_vendas_log where venda_ref in (vh_ref('v1'), vh_ref('v2'))) and vh_nblq() = 0
  and not exists(select 1 from ag_produtos where barbearia_id = vhb() and nome in ('Pomada VH A', 'Oleo VH B')));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
