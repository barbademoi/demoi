\set QUIET on
-- ===== 053: divisão do clube por plano e relatório lido no Agenda Serviço =====
-- Tudo em maio/2018, longe de qualquer outro dado. Clientes de mentira 35 99999-0940 a 0946. Nada sai daqui.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table cpr(k text primary key, v jsonb);
create or replace function cpb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create temp table cpp as select row_number() over (order by ordem, nome) n, id, nome from ag_barbeiros where barbearia_id = cpb() and ativo order by ordem, nome limit 2;
create or replace function cpid(p int) returns uuid language sql as $$ select id from cpp where n = p $$;
create or replace function cpnome(p int) returns text language sql as $$ select nome from cpp where n = p $$;
create or replace function cpplano(p text) returns uuid language sql as $$ select id from ag_planos where barbearia_id = cpb() and nome = p $$;
create or replace function cpsv(p text) returns uuid language sql as $$ select id from ag_servicos where barbearia_id = cpb() and nome = p limit 1 $$;
create or replace function cprel(p_extra jsonb default '{}') returns jsonb language sql as
$$ select tt('relatorio', '{"de":"2018-05-01","ate":"2018-05-31"}'::jsonb || p_extra) $$;
create or replace function cpf(k0 text, p int, c text) returns numeric language sql as
$$ select (e->>c)::numeric from cpr, jsonb_array_elements(v->'barbeiros') e where k = k0 and e->>'barbeiro_id' = cpid(p)::text $$;
create or replace function cpc(k0 text, c text) returns text language sql as $$ select v->'clube'->>c from cpr where k = k0 $$;
create or replace function cpfecha(k0 text) returns boolean language sql as
$$ select (v->>'comissoes')::numeric = (select sum((e->>'total_comissao')::numeric) from jsonb_array_elements(v->'barbeiros') e)
      and abs((select sum((e->>'fatia_clube')::numeric) from jsonb_array_elements(v->'barbeiros') e) - (v->'clube'->>'usado')::numeric) <= 0.02 from cpr where k = k0 $$;
insert into ag_servicos(barbearia_id, nome, preco, duracao_min, is_clube, is_adicional, ativo)
values (cpb(), 'Teste Cp Serv C', 0, 45, true, false, false), (cpb(), 'Teste Cp Serv B', 0, 45, true, false, false), (cpb(), 'Teste Cp Serv CB', 0, 60, true, false, false);
insert into ag_planos(barbearia_id, nome, preco, servicos, visivel, ativo, ordem)
values (cpb(), 'Teste Cp Plano C', 90, array[cpsv('Teste Cp Serv C')], false, true, 901), (cpb(), 'Teste Cp Plano B', 100, array[cpsv('Teste Cp Serv B')], false, true, 902),
       (cpb(), 'Teste Cp Plano CB', 240, array[cpsv('Teste Cp Serv CB'), cpsv('Teste Cp Serv C'), cpsv('Teste Cp Serv B')], false, true, 903);
create temp table cp0 as
select (select count(*) from ag_wa_saida) wa, (select count(*) from ag_app_fila) app, (select count(*) from ag_vendas_produtos) vd,
       (select count(*) from ag_pagamentos) pg, (select count(*) from ag_agendamentos) ag, (select count(*) from ag_clube_receb) rc,
       (select to_jsonb(c) from ag_config c where c.barbearia_id = cpb()) cfg;

select chk('053 a divisão nasce por plano e todo plano nasce pagando comissão',
  (select cfg->>'clube_divisao' from cp0) = 'plano' and not exists(select 1 from ag_planos where barbearia_id = cpb() and not paga_comissao), '{}');

-- ---------------------------------------------------------------- cenário
-- Mensalidades: Cabelo R$ 90 · Cabelo + Barba R$ 240 · Barba R$ 100 (sem nenhum atendimento) · avulso sem plano R$ 30 = R$ 460
-- Atendimentos (tempo padrão 45/45/60): profissional 1: Cabelo (Cabelo), Cabelo + Barba (Cabelo + Barba) = 105 min
--   profissional 2: Barba de quem é Cabelo + Barba, achado só pelo nome · Cabelo de quem não tem contrato aqui ·
--                   Barba de quem é do plano Cabelo (fora do plano: não entra na divisão do plano) = 135 min
do $$
declare b uuid := cpb(); a uuid; r record; pg uuid;
begin
  insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, plano, plano_id, valor, status, desde, dia_vencimento, recorrencia, cobranca, excluido, importado)
  select b, x.n, x.t, ag_chave(x.t), x.p, cpplano(x.p), x.v, 'ativo', '2018-05-01', 5, 'mensal', 'agenda_servico', false, false
    from (values ('Teste Cp Um', '35999990940', 'Teste Cp Plano C', 90), ('Teste Cp Dois', '35999990941', 'Teste Cp Plano CB', 240),
                 ('Teste Cp Tres', '35999990942', 'Teste Cp Plano B', 100)) x(n, t, p, v);
  insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao)
  values (b, '2018-05-05', 90, ag_chave('35999990940'), 'Pix', 'cp'), (b, '2018-05-05', 240, ag_chave('35999990941'), 'Pix', 'cp'),
         (b, '2018-05-06', 100, ag_chave('35999990942'), 'Pix', 'cp'), (b, '2018-05-07', 30, null, 'Dinheiro', 'cp');
  for r in select * from (values (1, 'Teste Cp Um', '35999990940', 'Teste Cp Serv C', '09:00'::time), (1, 'Teste Cp Dois', '35999990941', 'Teste Cp Serv CB', '10:00'),
                                 (2, 'Teste Cp Dois', 'as:cp1', 'Teste Cp Serv B', '09:00'), (2, 'Teste Cp Sem Contrato', '35999990944', 'Teste Cp Serv C', '10:00'),
                                 (2, 'Teste Cp Um', '35999990940', 'Teste Cp Serv B', '11:00')) x(p, n, t, s, h) loop
    insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, is_clube, status, origem)
    values (b, cpid(r.p), r.n, case when r.t like 'as:%' then '' else r.t end, case when r.t like 'as:%' then r.t else ag_chave(r.t) end,
            '2018-05-10', r.h, r.h + interval '45 min', 45, true, 'concluido', 'painel') returning id into a;
    insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
    values (a, cpsv(r.s), r.s, (select duracao_min from ag_servicos where id = cpsv(r.s)), 0, 'principal', true, 0);
  end loop;
end $$;
insert into cpr select 'plano', cprel();
select chk('053 o recebimento guarda o plano do contrato; o avulso fica sem plano',
  (select string_agg(coalesce(p.nome, '-'), ',' order by r.valor) from ag_clube_receb r left join ag_planos p on p.id = r.plano_id where r.descricao = 'cp')
   = '-,Teste Cp Plano C,Teste Cp Plano B,Teste Cp Plano CB',
  (select jsonb_agg(p.nome) from ag_clube_receb r left join ag_planos p on p.id = r.plano_id where r.descricao = 'cp'));
-- 1: 90/2 + 240×60/105 + 130×105/240 = 239,02 · 2: 90/2 + 240×45/105 + 130×135/240 = 220,98
select chk('053 cada plano divide o próprio dinheiro pelas próprias horas; o que não tem plano vai por todas as horas',
  cpf('plano', 1, 'fatia_clube') = 239.02 and cpf('plano', 2, 'fatia_clube') = 220.98 and cpf('plano', 1, 'comissao_clube') = 119.51 and cpf('plano', 2, 'comissao_clube') = 110.49
  and cpc('plano', 'usado')::numeric = 460 and cpc('plano', 'horas')::numeric = 4 and cpc('plano', 'valor_hora')::numeric = 115 and cpfecha('plano'),
  jsonb_build_object('f1', cpf('plano', 1, 'fatia_clube'), 'f2', cpf('plano', 2, 'fatia_clube'), 'c', (select v->'clube' from cpr where k = 'plano')));
select chk('053 o Relatório mostra cada plano, o que ficou sem plano e o serviço fora do plano',
  cpc('plano', 'divisao') = 'plano' and cpc('plano', 'sem_plano')::numeric = 130 and cpc('plano', 'fora_do_plano') = '1' and cpc('plano', 'leituras') = '0'
  and (select string_agg((e->>'nome') || '=' || (e->>'valor') || '/' || (e->>'horas') || '/' || (e->>'valor_hora'), ';' order by (e->>'valor')::numeric) from cpr, jsonb_array_elements(v->'clube'->'planos') e where k = 'plano')
      = 'Teste Cp Plano C=90.00/1.50/60.00;Teste Cp Plano CB=240.00/1.75/137.14',
  (select v->'clube' from cpr where k = 'plano'));

-- bolo único: 460 × 105/240 e 460 × 135/240
insert into cpr select 'cfg', tt('config_salvar', '{"clube_divisao":"unico"}');
insert into cpr select 'unico', cprel();
insert into cpr select 'cfgruim', tt('config_salvar', '{"clube_divisao":"xis"}');
insert into cpr select 'cfgvolta', tt('config_salvar', '{"clube_divisao":"plano"}');
select chk('053 bolo único continua disponível e dá a conta de antes',
  cpf('unico', 1, 'fatia_clube') = 201.25 and cpf('unico', 2, 'fatia_clube') = 258.75 and cpc('unico', 'planos') = '[]' and cpfecha('unico')
  and (select v->>'motivo' from cpr where k = 'cfgruim') = 'clube_divisao' and (select clube_divisao from ag_config where barbearia_id = cpb()) = 'plano',
  jsonb_build_object('f1', cpf('unico', 1, 'fatia_clube'), 'ruim', (select v from cpr where k = 'cfgruim')));

-- valor digitado: tudo na mesma proporção
insert into cpr select 'dig', cprel('{"clube_recebido":920}');
insert into cpr select 'dig0', cprel('{"clube_recebido":0}');
select chk('053 valor do clube digitado: cada plano na mesma proporção; zero dá zero',
  abs(cpf('dig', 1, 'fatia_clube') - 478.04) <= 0.01 and abs(cpf('dig', 2, 'fatia_clube') - 441.96) <= 0.01 and cpfecha('dig')
  and coalesce(cpf('dig0', 1, 'fatia_clube'), 0) = 0 and cpc('dig0', 'usado')::numeric = 0,
  jsonb_build_object('f1', cpf('dig', 1, 'fatia_clube'), 'f0', cpf('dig0', 1, 'fatia_clube')));

-- plano que não paga comissão
insert into cpr select 'pl', tt('plano_salvar', jsonb_build_object('id', p.id, 'nome', p.nome, 'preco', p.preco, 'servicos', to_jsonb(p.servicos), 'visivel', p.visivel, 'paga_comissao', false))
  from ag_planos p where p.id = cpplano('Teste Cp Plano CB');
insert into cpr select 'semcom', cprel();
insert into cpr select 'pl2', tt('plano_salvar', jsonb_build_object('id', p.id, 'nome', p.nome, 'preco', p.preco, 'servicos', to_jsonb(p.servicos), 'visivel', p.visivel))
  from ag_planos p where p.id = cpplano('Teste Cp Plano CB');
select chk('053 plano sem comissão: a fatia continua, a comissão não; salvar sem o campo não religa',
  cpf('semcom', 1, 'fatia_clube') = 239.02 and cpf('semcom', 1, 'comissao_clube') = 50.94 and cpf('semcom', 2, 'comissao_clube') = 59.06 and cpfecha('semcom')
  and not (select paga_comissao from ag_planos where id = cpplano('Teste Cp Plano CB')),
  jsonb_build_object('c1', cpf('semcom', 1, 'comissao_clube'), 'c2', cpf('semcom', 2, 'comissao_clube')));
update ag_planos set paga_comissao = true where id = cpplano('Teste Cp Plano CB');

-- telefone a mais no plano de outra pessoa: conta no plano dela
insert into ag_assinante_fones(barbearia_id, assinante_id, nome, telefone, telefone_chave)
select cpb(), id, 'Teste Cp Filho', '35999990944', ag_chave('35999990944') from ag_assinantes where telefone_chave = ag_chave('35999990941') and barbearia_id = cpb();
select chk('053 telefone a mais do plano conta no plano do titular',
  (select plano_id from ag_clube_usos(cpb(), '2018-05-01', '2018-05-31') where agendamento_id = (select id from ag_agendamentos where cliente_nome = 'Teste Cp Sem Contrato')) = cpplano('Teste Cp Plano CB'), '{}');
delete from ag_assinante_fones where telefone_chave = ag_chave('35999990944') and barbearia_id = cpb();
-- serviço do clube que não está em nenhum plano fica no plano do cliente
create temp table cpsvc as select servicos from ag_planos where id = cpplano('Teste Cp Plano C');
insert into ag_servicos(barbearia_id, nome, preco, duracao_min, is_clube, is_adicional, ativo) values (cpb(), 'Teste Cp Ozonio', 0, 45, true, false, false);
update ag_agendamento_servicos set servico_id = cpsv('Teste Cp Ozonio') where agendamento_id = (select id from ag_agendamentos where cliente_nome = 'Teste Cp Um' and barbeiro_id = cpid(2)) and is_clube;
select chk('053 serviço que não está em nenhum plano conta no plano do cliente',
  (select plano_id = cpplano('Teste Cp Plano C') and not fora from ag_clube_usos(cpb(), '2018-05-01', '2018-05-31')
    where agendamento_id = (select id from ag_agendamentos where cliente_nome = 'Teste Cp Um' and barbeiro_id = cpid(2))), '{}');
update ag_agendamento_servicos set servico_id = cpsv('Teste Cp Serv B') where servico_id = cpsv('Teste Cp Ozonio');
delete from ag_servicos where nome = 'Teste Cp Ozonio' and barbearia_id = cpb();

-- plano sem nenhum serviço marcado vale para todos os serviços do clube
update ag_planos set servicos = '{}' where id = cpplano('Teste Cp Plano C');
select chk('053 plano sem serviço marcado vale para todos: nada fica fora do plano, e ele não passa na frente dos outros',
  (select count(*) filter (where fora) = 0 and count(*) filter (where plano_id = cpplano('Teste Cp Plano C')) = 2 from ag_clube_usos(cpb(), '2018-05-01', '2018-05-31')),
  (select jsonb_agg(to_jsonb(x)) from ag_clube_usos(cpb(), '2018-05-01', '2018-05-31') x));
update ag_planos set servicos = array[cpsv('Teste Cp Serv C')] where id = cpplano('Teste Cp Plano C');

-- ---------------------------------------------------------------- relatório lido no Agenda Serviço
insert into ag_produtos(barbearia_id, nome, preco, estoque, comissao_pct, ativo) values (cpb(), 'Teste Cp Pomada', 30, 5, null, true);
insert into ag_vendas_produtos(barbearia_id, venda_ref, barbeiro_id, data, nome, qtd, preco_unit, total, valor_final, comissao_pct, comissao_valor)
values (cpb(), gen_random_uuid(), cpid(2), '2018-05-12', 'Teste Cp Creme', 1, 25, 25, 25, 20, 5);
create temp table cparq as select jsonb_build_object('de', '2018-05-01', 'ate', '2018-05-31', 'lido_em', '2026-12-15T10:00:00Z', 'arquivo', 'cp.json',
  'partes', jsonb_build_array(jsonb_build_object('nome', cpnome(1), 'valor', 300.10, 'comissao', 150.05), jsonb_build_object('nome', cpnome(2), 'valor', 159.88, 'comissao', 70),
                              jsonb_build_object('nome', 'Fulano Sem Cadastro', 'valor', 0, 'comissao', 0)),
  'planos', '[{"nome":"Cabelo (ILIMITADO)","qtd":3,"minutos":135}]'::jsonb,
  'produtos', jsonb_build_array(jsonb_build_object('nome', cpnome(1), 'produto', 'TESTE CP POMADA', 'qtd', 2, 'valor', 57), jsonb_build_object('nome', cpnome(2), 'produto', 'Teste Cp Creme Novo', 'qtd', 1, 'valor', 25)),
  'total', jsonb_build_array(jsonb_build_object('nome', cpnome(1), 'servicos', 0, 'produtos', 57, 'clube', 300.10, 'comissoes', 161.45), jsonb_build_object('nome', cpnome(2), 'servicos', 0, 'produtos', 25, 'clube', 159.88, 'comissoes', 75))) d;
insert into cpr select 'previa', tt('rel_as_previa', d) from cparq;
insert into cpr select 'posprevia', cprel();
select chk('053 a prévia mostra antes e depois, com a venda que falta marcada e a de nome trocado desmarcada',
  (select v->>'ok' = 'true' and v->'antes'->'clube' = '{"la":459.98,"aqui":460,"bate":true}'::jsonb and v->'grava'->>'vendas' = '1' and (v->'grava'->>'vendas_valor')::numeric = 57
      and (select string_agg((p->>'produto') || ':' || (p->>'falta') || ':' || (p->>'ok'), ';' order by p->>'produto') from jsonb_array_elements(v->'antes'->'produtos') p)
          = 'TESTE CP POMADA:true:true;Teste Cp Creme:false:false;Teste Cp Creme Novo:true:false'
      and (select (l->>'clube')::numeric = 300.10 and (l->>'produtos')::numeric = 57 and (l->>'comissao')::numeric = 161.45 and (l->>'comissao_la')::numeric = 161.45
             from jsonb_array_elements(v->'depois'->'linhas') l where l->>'barbeiro_id' = cpid(1)::text) from cpr where k = 'previa'),
  (select v from cpr where k = 'previa'));
select chk('053 a prévia não deixa nada gravado',
  (select v from cpr where k = 'posprevia') - 'top_servicos' = (select v from cpr where k = 'plano') - 'top_servicos'
      || jsonb_build_object('produtos', 25, 'bruto', 485, 'casa', (select (v->>'casa')::numeric + 20 from cpr where k = 'plano'), 'comissoes', (select (v->>'comissoes')::numeric + 5 from cpr where k = 'plano'),
                            'barbeiros', (select v->'barbeiros' from cpr where k = 'posprevia'))
  and not exists(select 1 from ag_rel_as where barbearia_id = cpb()) and cpf('posprevia', 1, 'fatia_clube') = 239.02, (select v->'clube' from cpr where k = 'posprevia'));

insert into cpr select 'usar', tt('rel_as_usar', d) from cparq;
insert into cpr select 'lido', cprel();
select chk('053 usar a leitura: parte e comissão do clube são as de lá, centavos de arredondamento não atrapalham',
  cpf('lido', 1, 'fatia_clube') = 300.10 and cpf('lido', 2, 'fatia_clube') = 159.88 and cpf('lido', 1, 'comissao_clube') = 150.05 and cpf('lido', 2, 'comissao_clube') = 70
  and cpc('lido', 'usado')::numeric = 460 and cpc('lido', 'leituras') = '1' and cpc('lido', 'leitura_inteira') = 'true' and cpc('lido', 'horas')::numeric = 4
  and cpf('lido', 1, 'produtos') = 57 and cpf('lido', 1, 'comissao_produtos') = 11.40 and (select (v->>'comissoes')::numeric from cpr where k = 'lido') = 236.45,
  jsonb_build_object('usar', (select v - 'depois' from cpr where k = 'usar'), 'b', (select v->'barbeiros' from cpr where k = 'lido')));
select chk('053 a venda entra no último dia do período, com o pagamento sem forma, sem mexer no estoque',
  (select v.data = '2018-05-31' and v.qtd = 2 and v.valor_final = 57 and v.preco_unit = 28.50 and v.nome = 'Teste Cp Pomada' and v.produto_id is not null and p.valor = 57 and p.taxa_valor = 0 and p.forma_id is null
     from ag_vendas_produtos v join ag_pagamentos p on p.venda_ref = v.venda_ref where v.rel_as is not null)
  and (select estoque from ag_produtos where nome = 'Teste Cp Pomada') = 5, (select jsonb_agg(to_jsonb(v)) from ag_vendas_produtos v where v.rel_as is not null));

-- a mesma leitura de novo não repete a venda; com a lista, entra só o que o dono marcou
insert into cpr select 'usar2', tt('rel_as_usar', d) from cparq;
insert into cpr select 'usar3', tt('rel_as_usar', d || jsonb_build_object('dia', '2018-05-20', 'lancar', jsonb_build_array(cpid(2)::text || '|teste cp creme novo', 'xis|nada'))) from cparq;
select chk('053 repetir não duplica; a venda marcada à mão entra no dia escolhido',
  (select v->>'vendas' from cpr where k = 'usar2') = '0' and (select v->>'vendas' from cpr where k = 'usar3') = '1'
  and (select count(*) from ag_rel_as where barbearia_id = cpb()) = 1
  and (select string_agg(nome || ' ' || data, ';' order by data) from ag_vendas_produtos where rel_as is not null) = 'Teste Cp Creme Novo 2018-05-20;Teste Cp Pomada 2018-05-31',
  jsonb_build_object('2', (select v - 'depois' from cpr where k = 'usar2'), '3', (select v - 'depois' from cpr where k = 'usar3')));

-- entrou mais uma mensalidade depois da leitura: ela deixa de valer e a divisão volta a ser por plano
insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao) values (cpb(), '2018-05-25', 90, ag_chave('35999990940'), 'Pix', 'cp2');
insert into cpr select 'velha', cprel();
insert into cpr select 'lista1', tt('rel_as_lista', '{}');
delete from ag_clube_receb where descricao = 'cp2' and barbearia_id = cpb();
insert into cpr select 'dois', tt('relatorio', '{"de":"2018-05-01","ate":"2018-06-30"}');
insert into cpr select 'pedaco', tt('relatorio', '{"de":"2018-05-01","ate":"2018-05-20"}');
insert into cpr select 'lista2', tt('rel_as_lista', '{}');
select chk('053 leitura velha (o valor do clube mudou) não é usada; a lista avisa',
  cpc('velha', 'leituras') = '0' and cpc('velha', 'leitura_velha') = 'true' and cpc('lido', 'leitura_velha') = 'false' and cpf('velha', 1, 'fatia_clube') = 284.02 and (select v->'itens'->0->>'usada' from cpr where k = 'lista1') = 'false'
  and (select v->'itens'->0->>'usada' = 'true' and v->'itens'->0->>'vendas' = '2' from cpr where k = 'lista2'),
  jsonb_build_object('f1', cpf('velha', 1, 'fatia_clube'), 'l', (select v from cpr where k = 'lista2')));
select chk('053 mês inteiro dentro de um período maior usa a leitura; pedaço do mês não usa',
  cpc('dois', 'leituras') = '1' and cpf('dois', 1, 'fatia_clube') = 300.10 and cpc('pedaco', 'leituras') = '0' and cpf('pedaco', 1, 'fatia_clube') = 239.02,
  jsonb_build_object('dois', cpf('dois', 1, 'fatia_clube'), 'pedaco', cpf('pedaco', 1, 'fatia_clube')));

-- leitura de um pedaço: vale no próprio período e num maior em que não houve mais nada de clube
insert into cpr select 'peda', tt('rel_as_usar', (d - 'produtos' - 'total') || '{"de":"2018-05-05","ate":"2018-05-10"}') from cparq;
insert into cpr select 'ped2', tt('relatorio', '{"de":"2018-05-03","ate":"2018-05-12"}');
insert into cpr select 'pag', tt('config_salvar', '{"clube_partes_por":"horas"}');
insert into cpr select 'horas', cprel();
insert into cpr select 'pagv', tt('config_salvar', '{"clube_partes_por":"relatorio"}');
select chk('053 leitura de um pedaço vale quando não houve mais nada de clube em volta; a opção "pelas horas" desliga',
  cpc('ped2', 'leituras') = '1' and cpf('ped2', 1, 'fatia_clube') = 300.10 and cpc('horas', 'leituras') = '0' and cpf('horas', 1, 'fatia_clube') = 239.02,
  jsonb_build_object('p', cpc('ped2', 'leituras'), 'h', cpf('horas', 1, 'fatia_clube')));

-- cancelar a venda que veio da leitura não aumenta o estoque; tirar a leitura tira o resto
insert into cpr select 'canc', tt('venda_desfazer', jsonb_build_object('venda_ref', venda_ref)) from ag_vendas_produtos where rel_as is not null and nome = 'Teste Cp Pomada';
insert into cpr select 'tirar', tt('rel_as_tirar', jsonb_build_object('id', id)) from ag_rel_as where barbearia_id = cpb() and fim = '2018-05-31';
insert into cpr select 'tirar2', tt('rel_as_tirar', jsonb_build_object('id', id)) from ag_rel_as where barbearia_id = cpb() and fim = '2018-05-10';
insert into cpr select 'tirarx', tt('rel_as_tirar', jsonb_build_object('id', gen_random_uuid()));
insert into cpr select 'fim', cprel();
select chk('053 cancelar a venda não mexe no estoque; tirar a leitura tira as vendas dela e volta a divisão por plano',
  (select estoque from ag_produtos where nome = 'Teste Cp Pomada') = 5 and (select v->>'vendas' from cpr where k = 'tirar') = '1' and (select v->>'motivo' from cpr where k = 'tirarx') = 'nao_encontrado'
  and not exists(select 1 from ag_vendas_produtos where rel_as is not null) and (select count(*) from ag_rel_as where barbearia_id = cpb()) = 0
  and cpf('fim', 1, 'fatia_clube') = 239.02 and cpf('fim', 1, 'produtos') = 0, jsonb_build_object('t', (select v from cpr where k = 'tirar')));

-- recusas e permissões
insert into cpr select 'r1', tt('rel_as_previa', '{"de":"2018-05-31","ate":"2018-05-01","partes":[{"nome":"x","valor":1}]}');
insert into cpr select 'r2', tt('rel_as_previa', '{"de":"2018-05-01","ate":"2018-05-31"}');
insert into cpr select 'r3', tt('rel_as_usar', '{"de":"2018-05-01","ate":"2018-05-31","partes":"xis"}');
insert into cpr select 'r4', tt('rel_as_previa', '{"de":"2018-05-01","ate":"2018-05-31","partes":[{"nome":"Fulano Sem Cadastro","valor":10}]}');
select chk('053 recusa período ao contrário, arquivo vazio ou estragado, e avisa quem não está no cadastro',
  (select v->>'motivo' from cpr where k = 'r1') = 'periodo' and (select v->>'motivo' from cpr where k = 'r2') = 'arquivo' and (select v->>'motivo' from cpr where k = 'r3') = 'arquivo'
  and (select v->'antes'->'sem_cadastro' from cpr where k = 'r4') = '["Fulano Sem Cadastro"]', (select jsonb_object_agg(k, v->'motivo') from cpr where k in ('r1', 'r2', 'r3')));
select chk('053 só o dono: quem é da equipe não lê nem grava, mesmo com todas as permissões; nada aberto ao site',
  not exists(select 1 from unnest(array['rel_as_previa', 'rel_as_usar', 'rel_as_lista', 'rel_as_tirar']) a
              where ag_adm_permite_extra(cpb(), jsonb_build_object('papel', 'equipe', 'barbeiro_id', cpid(1), 'perms', '{"relatorios":true,"caixa":true,"config":true,"clube":true}'::jsonb), a, '{}'))
  and not exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
                  and (p.proname like 'ag\_rel\_as%' or p.proname like 'ag\_x\_rel\_as%' or p.proname in ('ag_clube_usos', 'ag_clube_divisao', 'ag_clube_plano_de', 'ag_clube_receb_plano'))
                  and has_function_privilege('anon', p.oid, 'execute'))
  and not has_table_privilege('anon', 'ag_rel_as', 'select') and (select relrowsecurity from pg_class where oid = 'ag_rel_as'::regclass), '{}');

-- ---------------------------------------------------------------- limpeza
delete from ag_agendamentos where barbearia_id = cpb() and data = '2018-05-10';
delete from ag_clube_receb where barbearia_id = cpb() and descricao = 'cp';
delete from ag_assinantes where barbearia_id = cpb() and nome like 'Teste Cp %';
delete from ag_planos where barbearia_id = cpb() and nome like 'Teste Cp %';
delete from ag_servicos where barbearia_id = cpb() and nome like 'Teste Cp %';
delete from ag_vendas_produtos where barbearia_id = cpb() and nome like 'Teste Cp %';
delete from ag_vendas_log where barbearia_id = cpb() and data between '2018-05-01' and '2018-05-31';
delete from ag_produtos where barbearia_id = cpb() and nome like 'Teste Cp %';
select chk('053 limpeza: nada sobrou, as configurações voltaram e nenhuma mensagem saiu',
  (select count(*) from ag_agendamentos) = (select ag from cp0) and (select count(*) from ag_clube_receb) = (select rc from cp0) and (select count(*) from ag_vendas_produtos) = (select vd from cp0)
  and (select count(*) from ag_pagamentos) = (select pg from cp0) and (select count(*) from ag_wa_saida) = (select wa from cp0) and (select count(*) from ag_app_fila) = (select app from cp0)
  and (select to_jsonb(c) - 'atualizado_em' from ag_config c where c.barbearia_id = cpb()) = (select cfg - 'atualizado_em' from cp0),
  jsonb_build_object('pg', (select count(*) from ag_pagamentos) - (select pg from cp0), 'vd', (select count(*) from ag_vendas_produtos) - (select vd from cp0)));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
