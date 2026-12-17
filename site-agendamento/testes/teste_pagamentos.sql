\set QUIET on
-- ===== Pagamentos online pela InfinitePay (019) =====
-- Roda depois de teste_equipe.sql, com a 019 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Telefones 1190000036x e 1190000037x (nenhum outro teste usa). Quarta-feira daqui a 8 semanas.
-- A InfinitePay não é chamada aqui: quem fala com ela é a função ag-pagamento (teste_ag_pagamento.mjs).
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
grant execute on function chk(text, boolean, jsonb) to service_role;
create temp table pg_r(k text primary key, v jsonb);
create temp table pg_tok(k text primary key, t text);
create or replace function pr(p text) returns jsonb language sql as $$ select v from pg_r where k = p $$;
create or replace function pok(k text) returns boolean language sql as $$ select coalesce((pr(k)->>'ok')::boolean, false) $$;
create or replace function pmot(k text) returns text language sql as $$ select pr(k)->>'motivo' $$;
create or replace function pid(k text) returns uuid language sql as $$ select (pr(k)->>'id')::uuid $$;
create or replace function ptk(p text) returns text language sql as $$ select t from pg_tok where k = p $$;
create or replace function pb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function pdia(k int default 0) returns date language sql as
$$ select ag_hoje() + 56 + ((3 - extract(dow from ag_hoje() + 56)::int + 7) % 7) + k $$;
create or replace function bid(n text) returns uuid language sql as $$ select id from ag_barbeiros where nome = n $$;
create or replace function sid(n text) returns uuid language sql as $$ select id from ag_servicos where nome = n $$;
create or replace function pforma(n text) returns uuid language sql as
$$ select id from ag_formas_pagamento where barbearia_id = pb() and nome = n order by ativo desc limit 1 $$;
-- o que a função ag-pagamento chama: senha do painel, acesso da equipe ou vazio (= site)
create or replace function pprep(p_pin text, d jsonb) returns jsonb language sql as
$$ select ag_pag_preparar(pb(), p_pin, d) $$;
create or replace function pdono(d jsonb) returns jsonb language sql as $$ select pprep('TROQUE-ESTA-SENHA', d) $$;
create or replace function psite(d jsonb) returns jsonb language sql as $$ select pprep('', d) $$;
create or replace function plink(k text) returns jsonb language sql as
$$ select ag_pag_link_salvar(pid(k), 'https://checkout.infinitepay.io/demoi_barbearia/' || left(pid(k)::text, 8), null) $$;
create or replace function ppago(k text, centavos int, metodo text default 'pix', parcelas int default 1, tnsu text default null)
returns jsonb language sql as
$$ select ag_pag_confirmar(pid(k), jsonb_build_object('pago', true, 'valor_centavos', centavos, 'pago_centavos', centavos,
     'metodo', metodo, 'parcelas', parcelas, 'transaction_nsu', coalesce(tnsu, 'tx-' || k), 'slug', 'slug-' || k,
     'recibo_url', 'https://recibo.infinitepay.io/' || k)) $$;
create or replace function pag(p_barb text, p_ini text, p_tel text, p_serv jsonb) returns jsonb language sql as
$$ select tt('agendar', jsonb_build_object('barbeiro_id', bid(p_barb), 'data', pdia(), 'inicio', p_ini,
     'servicos', p_serv, 'cliente_nome', 'Cliente Pagamento', 'cliente_telefone', p_tel, 'atraso_ok', true)) $$;
create or replace function pag_id(k text) returns uuid language sql as $$ select (pr(k)->'criados'->0->>'id')::uuid $$;
create or replace function pnot(p_ref uuid, p_titulo text) returns int language sql as
$$ select count(*)::int from ag_notificacoes where tipo = 'pagamento' and ref_id = p_ref and titulo = p_titulo $$;
create or replace function pte(p_tok text, acao text, d jsonb default '{}') returns jsonb language sql as
$$ select ag_adm(pb(), p_tok, acao, d) $$;

-- ---------------------------------------------------------------- 1) configuração e link de teste
insert into pg_r values ('c0', tt('pag_config'));
select chk('config: começa desligado, sem InfiniteTag, com "pagar mensalidade online" marcado',
  pok('c0') and not (pr('c0')->>'ativo')::boolean and pr('c0')->>'infinitetag' is null and not (pr('c0')->>'pronto')::boolean
  and (pr('c0')->>'atraso_online')::boolean and not (pr('c0')->>'venda_site')::boolean, pr('c0'));
insert into pg_r values ('c1', tt('pag_config_salvar', '{"ativo":true}'));
select chk('config: não liga sem InfiniteTag', pmot('c1') = 'tag', pr('c1'));
insert into pg_r values ('c2', tt('pag_config_salvar', '{"infinitetag":"minha loja!"}'));
select chk('config: InfiniteTag com espaço ou símbolo é recusada', pmot('c2') = 'tag', pr('c2'));
insert into pg_r values ('c3', tt('pag_config_salvar', '{"site_url":"http://agendar.test/"}'));
select chk('config: endereço do site precisa ser https', pmot('c3') = 'site_url', pr('c3'));
insert into pg_r values ('c4', tt('pag_config_salvar', '{"infinitetag":"  $Demoi_Barbearia ","site_url":"https://agendar.test/"}'));
select chk('config: guarda a InfiniteTag sem o $ e minúscula, ainda desligado',
  pok('c4') and pr('c4')->>'infinitetag' = 'demoi_barbearia' and (pr('c4')->>'pronto')::boolean
  and not (pr('c4')->>'ativo')::boolean and pr('c4')->>'site_url' = 'https://agendar.test/', pr('c4'));
select chk('config: desligado, o site vê tudo desligado',
  not (ag_pag_site(pb())->>'ativo')::boolean and json_array_length(ag_pag_site(pb())->'planos') = 0, ag_pag_site(pb())::jsonb);

insert into pg_r values ('t1', pdono('{"tipo":"teste"}'));
select chk('teste: com a InfiniteTag, o dono gera o link de R$ 1,00 mesmo desligado',
  pok('t1') and (pr('t1')->>'novo')::boolean and (pr('t1')->>'valor')::numeric = 1 and (pr('t1')->>'valor_centavos')::int = 100
  and pr('t1')->>'handle' = 'demoi_barbearia' and pr('t1')->>'redirect_url' = 'https://agendar.test/'
  and pr('t1')->>'descricao' = 'Teste de pagamento online', pr('t1'));
insert into pg_r values ('t1s', psite('{"tipo":"teste"}'));
select chk('teste: o site não gera link de teste', pmot('t1s') = 'permissao', pr('t1s'));
insert into pg_r values ('t1l', plink('t1'));
select chk('teste: link guardado e o teste aparece como ok',
  pok('t1l') and (select status = 'aberto' and link_url like 'https://checkout.infinitepay.io/%' from ag_checkouts where id = pid('t1'))
  and (tt('pag_config')->>'teste_ok')::boolean, pr('t1l'));
insert into pg_r values ('t2', pdono('{"tipo":"teste"}'));
select chk('teste: cada teste é um link novo', pok('t2') and pid('t2') <> pid('t1'), pr('t2'));
insert into pg_r values ('t2l', ag_pag_link_salvar(pid('t2'), null, 'O checkout integrado está desligado na InfinitePay.'));
select chk('teste: erro da InfinitePay fica guardado e aparece na configuração',
  not pok('t2l') and (select status = 'erro' from ag_checkouts where id = pid('t2'))
  and not (tt('pag_config')->>'teste_ok')::boolean and tt('pag_config')->>'teste_erro' like '%checkout integrado%', pr('t2l'));
insert into pg_r values ('t3', pdono('{"tipo":"teste"}'));
insert into pg_r values ('t3l', ag_pag_link_salvar(pid('t3'), 'javascript:alert(1)', null));
select chk('teste: link que não é https vira erro',
  not pok('t3l') and (select status = 'erro' and link_url is null from ag_checkouts where id = pid('t3')), pr('t3l'));
insert into pg_r values ('t3x', ag_pag_link_salvar(pid('t3'), 'https://checkout.infinitepay.io/x', null));
select chk('teste: link com erro não volta a abrir', not pok('t3x') and pr('t3x')->>'status' = 'erro', pr('t3x'));
insert into pg_r values ('t1p', ppago('t1', 100));
select chk('teste: pagamento de teste conferido avisa o dono e marca o teste como ok',
  (pr('t1p')->>'pago')::boolean and pnot(pid('t1'), 'Pagamento de teste recebido') = 1
  and (tt('pag_config')->>'teste_ok')::boolean, pr('t1p'));

insert into pg_r values ('c5', tt('pag_config_salvar', '{"infinitetag":"outra.tag"}'));
select chk('config: trocar a InfiniteTag zera o teste',
  pok('c5') and pr('c5')->>'teste_ok' is null and pr('c5')->>'testado_em' is null, pr('c5'));
insert into pg_r values ('c6', tt('pag_config_salvar', '{"infinitetag":"demoi_barbearia","ativo":true,"ao_marcar":"sim"}'));
select chk('config: liga; valor que não é sim/não é ignorado',
  pok('c6') and (pr('c6')->>'ativo')::boolean and not (pr('c6')->>'ao_marcar')::boolean, pr('c6'));
insert into pg_r values ('c7', tt('pag_config_salvar', '{"ao_marcar":true}'));
insert into pg_r values ('c8', tt('pag_status'));
select chk('config: o painel vê o que está ligado (sem a InfiniteTag)',
  pok('c8') and (pr('c8')->>'ativo')::boolean and (pr('c8')->>'ao_marcar')::boolean and (pr('c8')->>'atraso_online')::boolean
  and not (pr('c8')->>'venda_site')::boolean and not (pr('c8') ? 'infinitetag'), pr('c8'));

-- ---------------------------------------------------------------- 2) pagar o horário marcado
insert into pg_r values ('a1', pag('Saulo', '09:00', '11900000361', jsonb_build_array(sid('Corte de cabelo'), sid('Sobrancelha'))));
select chk('horário: marcado pelo painel', pok('a1') and pag_id('a1') is not null, pr('a1'));
insert into pg_r values ('h1', pdono(jsonb_build_object('tipo', 'agendamento', 'agendamento_id', pag_id('a1'))));
select chk('horário: link com o valor dos serviços, a data e o cliente',
  pok('h1') and (pr('h1')->>'valor')::numeric = ag_preco(bid('Saulo'), sid('Corte de cabelo')) + ag_preco(bid('Saulo'), sid('Sobrancelha'))
  and (pr('h1')->>'valor')::numeric >= 1 and (pr('h1')->>'valor_centavos')::int = round((pr('h1')->>'valor')::numeric * 100)
  and pr('h1')->>'descricao' like '%· ' || to_char(pdia(), 'DD/MM') || ' às 09:00'
  and ag_chave(pr('h1')->'cliente'->>'telefone') = ag_chave('11900000361')
  and pr('h1')->'cliente'->>'nome' = 'Cliente Pagamento', pr('h1'));
insert into pg_r values ('h1l', plink('h1'));
insert into pg_r values ('h2', pdono(jsonb_build_object('tipo', 'agendamento', 'agendamento_id', pag_id('a1'))));
select chk('horário: pedir de novo devolve o mesmo link aberto',
  (pr('h2')->>'reuso')::boolean and pid('h2') = pid('h1') and pr('h2')->>'url' like 'https://checkout.infinitepay.io/%', pr('h2'));
insert into pg_r values ('h3', psite(jsonb_build_object('tipo', 'agendamento', 'agendamento_id', pag_id('a1'), 'telefone', '11900000369')));
select chk('horário: pelo site, só com o telefone do cliente', pmot('h3') = 'nao_encontrado', pr('h3'));
insert into pg_r values ('h4', psite(jsonb_build_object('tipo', 'agendamento', 'agendamento_id', pag_id('a1'), 'telefone', '(11) 90000-0361')));
select chk('horário: pelo site, com o telefone certo, usa o mesmo link', (pr('h4')->>'reuso')::boolean and pid('h4') = pid('h1'), pr('h4'));
insert into pg_r values ('h5', psite('{"tipo":"agendamento","agendamento_id":"nao-e-uuid","telefone":"11900000361"}'));
select chk('horário: id estranho não quebra', pmot('h5') = 'nao_encontrado', pr('h5'));
insert into pg_r values ('h5b', psite('{"tipo":"outro"}'));
select chk('horário: tipo desconhecido', pmot('h5b') = 'dados', pr('h5b'));
insert into pg_r values ('d1', ag_pag_dados(pid('h1')));
select chk('conferir: dados do pagamento para a função',
  pok('d1') and pr('d1')->>'status' = 'aberto' and pr('d1')->>'handle' = 'demoi_barbearia'
  and pr('d1')->'resumo'->'agendamento'->>'inicio' = '09:00' and pr('d1')->'resumo'->'agendamento'->>'barbeiro' = 'Saulo'
  and pr('d1')->'resumo'->>'primeiro_nome' = 'Cliente', pr('d1'));
select chk('conferir: o resumo que vai para o site não leva telefone', pr('d1')::text not like '%90000%', pr('d1'));
insert into pg_r values ('d2', ag_pag_dados('00000000-0000-4000-8000-000000000000'));
select chk('conferir: pagamento que não existe', pmot('d2') = 'nao_encontrado', pr('d2'));
insert into pg_r values ('p0', ag_pag_confirmar(pid('h1'), '{"pago":false}'));
select chk('conferir: ainda não pago não muda nada',
  pok('p0') and not (pr('p0')->>'pago')::boolean and (select status = 'aberto' from ag_checkouts where id = pid('h1')), pr('p0'));
insert into pg_r values ('p0b', ag_pag_confirmar(pid('h1'), '{"pago":"true"}'));
select chk('conferir: "pago" precisa ser verdadeiro de fato', not (pr('p0b')->>'pago')::boolean, pr('p0b'));
insert into pg_r values ('p1', ppago('h1', (pr('h1')->>'valor_centavos')::int, 'pix', 1, 'tx-h1'));
select chk('conferir: pago vira pagamento na comanda (InfinitePay Pix, na data do horário)',
  (pr('p1')->>'pago')::boolean and pr('p1')->>'status' = 'pago'
  and (select count(*) = 1 and min(forma_nome) = 'InfinitePay Pix' and min(data) = pdia() and sum(valor) = (pr('h1')->>'valor')::numeric
         from ag_pagamentos where agendamento_id = pag_id('a1') and checkout_id = pid('h1')), pr('p1'));
select chk('conferir: forma "InfinitePay Pix" criada (taxa 0, o dono ajusta)',
  (select count(*) = 1 from ag_formas_pagamento where barbearia_id = pb() and nome = 'InfinitePay Pix' and taxa_pct = 0 and ativo));
select chk('conferir: aviso "Pagamento online recebido" para o Saulo',
  (select count(*) = 1 from ag_notificacoes where ref_id = pid('h1') and titulo = 'Pagamento online recebido' and barbeiro_id = bid('Saulo')));
insert into pg_r values ('p2', ppago('h1', (pr('h1')->>'valor_centavos')::int, 'pix', 1, 'tx-h1'));
select chk('conferir: aviso repetido da InfinitePay não lança de novo',
  (pr('p2')->>'ja')::boolean and (select count(*) = 1 from ag_pagamentos where checkout_id = pid('h1'))
  and pnot(pid('h1'), 'Pagamento online recebido') = 1, pr('p2'));
select chk('conferir: recibo, método e transação guardados',
  (select metodo = 'pix' and transaction_nsu = 'tx-h1' and recibo_url = 'https://recibo.infinitepay.io/h1' and pago_valor = valor
     from ag_checkouts where id = pid('h1')));
insert into pg_r values ('dia1', tt('dia', jsonb_build_object('data', pdia())));
select chk('agenda: o pagamento aparece como online na comanda',
  exists(select 1 from jsonb_array_elements(pr('dia1')->'agendamentos') a, jsonb_array_elements(a->'pagamentos') p
          where a->>'id' = pag_id('a1')::text and (p->>'online')::boolean), pr('dia1')->'resumo');
insert into pg_r values ('h6', pdono(jsonb_build_object('tipo', 'agendamento', 'agendamento_id', pag_id('a1'))));
select chk('horário: já pago, não gera outro link', pmot('h6') = 'valor', pr('h6'));

insert into pg_r values ('a2', pag('Saulo', '10:00', '11900000362', jsonb_build_array(sid('Corte de cabelo'))));
insert into pg_r values ('h7', pdono(jsonb_build_object('tipo', 'agendamento', 'agendamento_id', pag_id('a2'))));
insert into pg_r values ('h7l', plink('h7'));
insert into pg_r values ('p3', ppago('h7', (pr('h7')->>'valor_centavos')::int, 'pix', 1, 'tx-h1'));
select chk('conferir: a mesma transação não paga dois pedidos',
  pmot('p3') = 'transacao' and (select status = 'aberto' from ag_checkouts where id = pid('h7')), pr('p3'));
insert into pg_r values ('p5', ag_pag_confirmar(pid('h7'), jsonb_build_object('pago', true,
  'valor_centavos', (pr('h7')->>'valor_centavos')::int, 'pago_centavos', (pr('h7')->>'valor_centavos')::int - 500,
  'metodo', 'pix', 'transaction_nsu', 'tx-h7')));
select chk('conferir: pago a menos não libera nada e avisa',
  pr('p5')->>'status' = 'pago_menor' and not exists(select 1 from ag_pagamentos where agendamento_id = pag_id('a2'))
  and pnot(pid('h7'), 'Pagamento online com valor menor') = 1, pr('p5'));

-- comanda com pagamento online
insert into pg_r values ('f1', tt('finalizar', jsonb_build_object('id', pag_id('a1'), 'pagamentos', '[]'::jsonb)));
select chk('comanda: pago online inteiro, finaliza sem lançar mais nada',
  pok('f1') and (pr('f1')->>'pago_online')::numeric = (pr('h1')->>'valor')::numeric
  and (select status = 'concluido' from ag_agendamentos where id = pag_id('a1'))
  and (select count(*) = 1 from ag_pagamentos where agendamento_id = pag_id('a1')), pr('f1'));
insert into pg_r values ('f2', tt('desfazer', jsonb_build_object('id', pag_id('a1'))));
select chk('comanda: desfazer mantém o que foi pago online',
  pok('f2') and (select status = 'confirmado' from ag_agendamentos where id = pag_id('a1'))
  and (select count(*) = 1 from ag_pagamentos where agendamento_id = pag_id('a1') and checkout_id = pid('h1')), pr('f2'));
insert into pg_r values ('f3', tt('finalizar', jsonb_build_object('id', pag_id('a1'), 'desconto', 10, 'pagamentos', '[]'::jsonb)));
select chk('comanda: desconto que deixa o total menor que o pago online é recusado',
  pmot('f3') = 'pago_online_maior' and (select status = 'confirmado' from ag_agendamentos where id = pag_id('a1')), pr('f3'));
insert into pg_r values ('f4', tt('finalizar', jsonb_build_object('id', pag_id('a1'),
  'servicos', jsonb_build_array(jsonb_build_object('servico_id', sid('Corte de cabelo')), jsonb_build_object('servico_id', sid('Sobrancelha')),
                                jsonb_build_object('servico_id', sid('Barba'))),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma_id', pforma('Dinheiro'), 'valor', ag_preco(bid('Saulo'), sid('Barba')))))));
select chk('comanda: serviço a mais, paga só a diferença',
  pok('f4') and (pr('f4')->>'total')::numeric = (pr('h1')->>'valor')::numeric + ag_preco(bid('Saulo'), sid('Barba'))
  and (select count(*) = 2 from ag_pagamentos where agendamento_id = pag_id('a1')), pr('f4'));
insert into pg_r values ('f5', tt('desfazer', jsonb_build_object('id', pag_id('a1'))));
insert into pg_r values ('f6', tt('finalizar', jsonb_build_object('id', pag_id('a1'), 'pagamentos',
  jsonb_build_array(jsonb_build_object('forma_id', pforma('Dinheiro'), 'valor', (pr('f4')->>'total')::numeric)))));
select chk('comanda: lançar de novo o que já foi pago online dá diferença',
  pok('f5') and pmot('f6') = 'pagamento_diferente', jsonb_build_array(pr('f5'), pr('f6')));

-- pago depois de cancelado
insert into pg_r values ('a3', pag('Saulo', '11:00', '11900000363', jsonb_build_array(sid('Corte de cabelo'))));
insert into pg_r values ('h8', pdono(jsonb_build_object('tipo', 'agendamento', 'agendamento_id', pag_id('a3'))));
insert into pg_r values ('h8l', plink('h8'));
insert into pg_r values ('x3', tt('status', jsonb_build_object('id', pag_id('a3'), 'status', 'cancelado')));
insert into pg_r values ('h8b', pdono(jsonb_build_object('tipo', 'agendamento', 'agendamento_id', pag_id('a3'))));
select chk('horário: cancelado não gera link', pok('x3') and pmot('h8b') = 'status', pr('h8b'));
insert into pg_r values ('p4', ppago('h8', (pr('h8')->>'valor_centavos')::int, 'credit_card', 3));
select chk('conferir: pago depois de cancelado não entra na comanda e avisa para conferir',
  (pr('p4')->>'pago')::boolean and (select efeito->>'aviso' = 'agendamento_cancelado' from ag_checkouts where id = pid('h8'))
  and not exists(select 1 from ag_pagamentos where agendamento_id = pag_id('a3'))
  and pnot(pid('h8'), 'Pagamento online para conferir') = 1, pr('p4'));
select chk('conferir: cartão em 3x aparece como "Cartão 3x"', pr('p4')->'resumo'->>'metodo' = 'Cartão 3x', pr('p4'));

-- ---------------------------------------------------------------- 3) equipe
insert into pg_r values ('u1', tt('usuario_salvar', jsonb_build_object('nome', 'Gustavo Pag', 'login', 'pgustavo', 'senha', 'tesoura12',
  'barbeiro_id', bid('Gustavo'), 'perms', '{"agendar":true,"finalizar":true}'::jsonb)));
insert into pg_r values ('u2', tt('usuario_salvar', jsonb_build_object('nome', 'Recepção Pag', 'login', 'precep', 'senha', 'balcao77',
  'perms', '{"agenda_todos":true,"agendar":true}'::jsonb)));
insert into pg_r values ('u3', tt('usuario_salvar', jsonb_build_object('nome', 'Clube Pag', 'login', 'pclube', 'senha', 'clube1234',
  'perms', '{"agenda_todos":true,"clube":true}'::jsonb)));
insert into pg_tok values ('gus', ag_painel_entrar(pb(), 'pgustavo', 'tesoura12', 'aparelho-pag')->>'token');
insert into pg_tok values ('rec', ag_painel_entrar(pb(), 'precep', 'balcao77', 'aparelho-pag')->>'token');
insert into pg_tok values ('clu', ag_painel_entrar(pb(), 'pclube', 'clube1234', 'aparelho-pag')->>'token');
select chk('equipe: três acessos de teste entram',
  pok('u1') and pok('u2') and pok('u3') and ptk('gus') is not null and ptk('rec') is not null and ptk('clu') is not null);
insert into pg_r values ('e1', pte(ptk('gus'), 'pag_status'));
insert into pg_r values ('e2', pte(ptk('gus'), 'pag_config'));
insert into pg_r values ('e3', pte(ptk('gus'), 'pagamentos'));
select chk('equipe: todos veem se o pagamento online está ligado', pok('e1') and (pr('e1')->>'ativo')::boolean, pr('e1'));
select chk('equipe: configuração só com a permissão Configurações', pmot('e2') = 'permissao', pr('e2'));
select chk('equipe: lista de pagamentos só com caixa, relatórios ou clube', pmot('e3') = 'permissao', pr('e3'));
insert into pg_r values ('e4', pprep(ptk('gus'), jsonb_build_object('tipo', 'agendamento', 'agendamento_id', pag_id('a2'))));
select chk('equipe: link do horário de outro profissional é recusado', pmot('e4') = 'permissao', pr('e4'));
insert into pg_r values ('a4', pag('Gustavo', '09:00', '11900000364', jsonb_build_array(sid('Corte de cabelo'))));
insert into pg_r values ('e5', pprep(ptk('gus'), jsonb_build_object('tipo', 'agendamento', 'agendamento_id', pag_id('a4'))));
select chk('equipe: link do próprio horário, com o nome de quem gerou',
  pok('e5') and (select criado_por = 'Gustavo Pag' and origem = 'painel' from ag_checkouts where id = pid('e5')), pr('e5'));
insert into pg_r values ('e6', pprep(ptk('gus'), '{"tipo":"teste"}'));
select chk('equipe: teste de pagamento só com Configurações', pmot('e6') = 'permissao', pr('e6'));
insert into pg_r values ('e7', pprep('S1.nao-existe', '{"tipo":"teste"}'));
select chk('equipe: acesso que não existe', pmot('e7') = 'senha', pr('e7'));
insert into pg_r values ('e8', pprep(ptk('rec'), jsonb_build_object('tipo', 'agendamento', 'agendamento_id', pag_id('a2'))));
select chk('equipe: recepção (agenda de todos e agendar) gera link de qualquer horário', pok('e8'), pr('e8'));

-- ---------------------------------------------------------------- 4) mensalidade do clube
insert into pg_r values ('pl', tt('plano_salvar', jsonb_build_object('nome', 'Clube Pag', 'preco', 99.90,
  'servicos', jsonb_build_array(sid('Cabelo Clube')), 'link_pagamento', 'https://pagar.exemplo.com/clube')));
select chk('clube: plano criado com link fixo',
  pok('pl') and (select link_pagamento = 'https://pagar.exemplo.com/clube' from ag_planos where id = pid('pl')), pr('pl'));
-- S1: cobrança manual, duas mensalidades vencidas (10/11 e 10/12)
insert into pg_r values ('s1', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Assinante Atrasado',
  'telefone', '(11) 90000-0371', 'plano_id', pid('pl'), 'cobranca', 'manual', 'forma_pagamento', 'pix',
  'dia_vencimento', 10, 'desde', '2026-11-10')));
-- S2: cobrança manual, a 1ª vence em 3 dias (18/12)
insert into pg_r values ('s2', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Assinante Em Dia',
  'telefone', '11900000372', 'plano_id', pid('pl'), 'cobranca', 'manual', 'forma_pagamento', 'pix',
  'dia_vencimento', 18, 'desde', '2026-12-18')));
-- S3: cobrado pelo Agenda Serviço, em atraso
insert into pg_r values ('s3', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Assinante Externo',
  'telefone', '11900000373', 'plano_id', pid('pl'), 'cobranca', 'agenda_servico', 'dia_vencimento', 10,
  'desde', '2026-11-10', 'status', 'inadimplente')));
-- S4: contrato marcado inadimplente, uma mensalidade vencida (01/12)
insert into pg_r values ('s4', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Assinante Inadimplente',
  'telefone', '11900000374', 'plano_id', pid('pl'), 'cobranca', 'manual', 'forma_pagamento', 'pix',
  'dia_vencimento', 1, 'desde', '2026-12-01', 'status', 'inadimplente')));
select chk('clube: quatro assinantes de teste', pok('s1') and pok('s2') and pok('s3') and pok('s4'),
  jsonb_build_array(pr('s1'), pr('s2'), pr('s3'), pr('s4')));

insert into pg_r values ('r1', ag_reconhecer(pb(), '11900000371')::jsonb);
select chk('site: assinante atrasado pode pagar online as 2 mensalidades',
  (pr('r1')->>'assinante')::boolean and (pr('r1')->'atraso'->>'online')::boolean
  and pr('r1')->'atraso'->>'link' = 'https://pagar.exemplo.com/clube'
  and (pr('r1')->'cobranca'->>'qtd')::int = 2 and (pr('r1')->'cobranca'->>'valor')::numeric = 199.80
  and (pr('r1')->'cobranca'->>'vencida')::boolean and pr('r1')->'cobranca'->>'vencimento' = '2026-11-10', pr('r1'));
insert into pg_r values ('r2', ag_reconhecer(pb(), '11900000372')::jsonb);
select chk('site: assinante em dia com mensalidade vencendo pode adiantar (sem aviso de atraso)',
  (pr('r2')->>'assinante')::boolean and jsonb_typeof(pr('r2')->'atraso') = 'null'
  and (pr('r2')->'cobranca'->>'qtd')::int = 1 and not (pr('r2')->'cobranca'->>'vencida')::boolean
  and pr('r2')->'cobranca'->>'vencimento' = '2026-12-18', pr('r2'));
insert into pg_r values ('r3', ag_reconhecer(pb(), '11900000373')::jsonb);
select chk('site: assinante cobrado pelo Agenda Serviço não paga aqui (fica o link fixo)',
  (pr('r3')->>'assinante')::boolean and not (pr('r3')->'atraso'->>'online')::boolean
  and pr('r3')->'atraso'->>'link' = 'https://pagar.exemplo.com/clube' and jsonb_typeof(pr('r3')->'cobranca') = 'null', pr('r3'));
insert into pg_r values ('r0', ag_reconhecer(pb(), '11900000369')::jsonb);
select chk('site: quem não é assinante continua só "assinante: não"', pr('r0') = '{"assinante": false}'::jsonb, pr('r0'));
select chk('cobrança no WhatsApp: com o online ligado, o link leva ao site (?pagar=1)',
  ag_link_pagamento(pb(), ag_chave('11900000372')) = 'https://agendar.test/?pagar=1');
select chk('cobrança no WhatsApp: cobrado pelo Agenda Serviço continua com o link fixo',
  ag_link_pagamento(pb(), ag_chave('11900000373')) = 'https://pagar.exemplo.com/clube');

insert into pg_r values ('k1', psite('{"tipo":"cobranca","telefone":"(11) 90000-0371"}'));
select chk('clube: pelo site, um link com as 2 mensalidades',
  pok('k1') and (pr('k1')->>'valor')::numeric = 199.80 and pr('k1')->>'descricao' = '2 mensalidades · Clube Pag'
  and (select jsonb_array_length(itens) = 2 and origem = 'site' and cliente_chave = ag_chave('11900000371')
         from ag_checkouts where id = pid('k1')), pr('k1'));
insert into pg_r values ('k2', psite('{"tipo":"cobranca","telefone":"11900000373"}'));
select chk('clube: cobrado pelo Agenda Serviço é recusado no site', pmot('k2') = 'cobranca_externa', pr('k2'));
insert into pg_r values ('k3', psite('{"tipo":"cobranca","telefone":"11900000369"}'));
select chk('clube: número que não é assinante', pmot('k3') = 'assinante', pr('k3'));
insert into pg_r values ('k1l', plink('k1'));
insert into pg_r values ('k1p', ppago('k1', 19980, 'credit_card', 2));
select chk('clube: pago online dá baixa nas 2 mensalidades (InfinitePay Cartão)',
  (pr('k1p')->>'pago')::boolean
  and (select count(*) = 2 from ag_cobrancas where barbearia_id = pb() and assinante_chave = ag_chave('11900000371')
          and status = 'paga' and forma_nome = 'InfinitePay Cartão')
  and (select count(*) = 2 and sum(valor) = 199.80 from ag_clube_receb where barbearia_id = pb() and assinante_chave = ag_chave('11900000371'))
  and (select (efeito->>'pagas')::int = 2 from ag_checkouts where id = pid('k1'))
  and pnot(pid('k1'), 'Mensalidade paga online') = 1, pr('k1p'));
insert into pg_r values ('r1b', ag_reconhecer(pb(), '11900000371')::jsonb);
select chk('site: depois de pagar, sem atraso e sem mensalidade a pagar',
  jsonb_typeof(pr('r1b')->'atraso') = 'null' and jsonb_typeof(pr('r1b')->'cobranca') = 'null', pr('r1b'));
insert into pg_r values ('k4', psite('{"tipo":"cobranca","telefone":"11900000374"}'));
insert into pg_r values ('k4l', plink('k4'));
insert into pg_r values ('k4p', ppago('k4', 9990));
select chk('clube: inadimplente que paga tudo volta a ativo',
  (pr('k4p')->>'pago')::boolean
  and (select status = 'ativo' from ag_assinantes where barbearia_id = pb() and telefone_chave = ag_chave('11900000374'))
  and (select (efeito->>'reativado')::boolean from ag_checkouts where id = pid('k4')), pr('k4p'));
insert into pg_r values ('k5', pdono(jsonb_build_object('tipo', 'cobranca', 'chave', ag_chave('11900000372'), 'competencia', '2026-12-01')));
select chk('clube: pelo painel, link de uma mensalidade (pelo mês)',
  pok('k5') and (pr('k5')->>'valor')::numeric = 99.90 and pr('k5')->>'descricao' = 'Mensalidade 12/2026 · Clube Pag', pr('k5'));
insert into pg_r values ('k6', pdono(jsonb_build_object('tipo', 'cobranca', 'chave', ag_chave('11900000371'), 'competencia', '2026-11-01')));
select chk('clube: mensalidade já paga não gera link', pmot('k6') = 'ja_paga', pr('k6'));
insert into pg_r values ('k7', pdono(jsonb_build_object('tipo', 'cobranca', 'chave', ag_chave('11900000373'), 'competencia', '2026-12-01')));
select chk('clube: mensalidade cobrada pelo Agenda Serviço não gera link', pmot('k7') = 'cobranca_externa', pr('k7'));
insert into pg_r values ('k8', pdono(jsonb_build_object('tipo', 'cobranca', 'id',
  (select id from ag_cobrancas where barbearia_id = pb() and assinante_chave = ag_chave('11900000371') and competencia = '2026-12-01'))));
select chk('clube: pelo id da cobrança também acha (e vê que está paga)', pmot('k8') = 'ja_paga', pr('k8'));
insert into pg_r values ('k9', pprep(ptk('gus'), jsonb_build_object('tipo', 'cobranca', 'chave', ag_chave('11900000372'), 'competencia', '2026-12-01')));
insert into pg_r values ('k10', pprep(ptk('clu'), jsonb_build_object('tipo', 'cobranca', 'chave', ag_chave('11900000372'), 'competencia', '2026-12-01')));
select chk('clube: link de mensalidade só para quem cuida do clube', pmot('k9') = 'permissao' and pok('k10'),
  jsonb_build_array(pr('k9'), pr('k10')));

-- ---------------------------------------------------------------- 5) assinatura pelo site
insert into pg_r values ('v0', psite(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'), 'nome', 'Novo Assinante', 'telefone', '11900000375')));
select chk('assinatura: com a venda desligada, o site não vende', pmot('v0') = 'pag_off', pr('v0'));
select chk('assinatura: com a venda desligada, o site não lista planos',
  json_array_length(ag_pag_site(pb())->'planos') = 0 and not (ag_pag_site(pb())->>'venda_site')::boolean);
insert into pg_r values ('v1', tt('pag_config_salvar', '{"venda_site":true}'));
insert into pg_r values ('pl2', tt('plano_salvar', jsonb_build_object('nome', 'Clube Secreto', 'preco', 50,
  'servicos', jsonb_build_array(sid('Cabelo Clube')), 'visivel', 'link')));
select chk('assinatura: o site lista os planos à venda (sem o plano só por link e sem a InfiniteTag)',
  pok('v1') and pok('pl2')
  and exists(select 1 from json_array_elements(ag_pag_site(pb())->'planos') p
              where p->>'nome' = 'Clube Pag' and (p->>'preco')::numeric = 99.90 and (p->'servicos')::jsonb = '["Cabelo Clube"]'::jsonb)
  and not exists(select 1 from json_array_elements(ag_pag_site(pb())->'planos') p where p->>'nome' = 'Clube Secreto')
  and ag_pag_site(pb())::text not like '%demoi_barbearia%', ag_pag_site(pb())::jsonb);
insert into pg_r values ('v2', psite(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl2'), 'nome', 'Novo Assinante', 'telefone', '11900000375')));
select chk('assinatura: plano só por link não é vendido no site', pmot('v2') = 'plano', pr('v2'));
insert into pg_r values ('v3', psite(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'), 'nome', 'A', 'telefone', '11900000375')));
select chk('assinatura: pede o nome', pmot('v3') = 'nome', pr('v3'));
insert into pg_r values ('v4', psite(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'), 'nome', 'Fulano', 'telefone', '123')));
select chk('assinatura: telefone inválido', pmot('v4') = 'telefone_invalido', pr('v4'));
insert into pg_r values ('v5', psite(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'), 'nome', 'Fulano', 'telefone', '11900000372')));
select chk('assinatura: quem já é assinante não assina de novo', pmot('v5') = 'ja_assinante', pr('v5'));
insert into pg_r values ('v6', psite(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'), 'nome', '  Novo   Assinante ', 'telefone', '(11) 90000-0375')));
select chk('assinatura: link do 1º mês',
  pok('v6') and (pr('v6')->>'valor')::numeric = 99.90 and pr('v6')->>'descricao' = 'Assinatura Clube Pag · 1º mês'
  and pr('v6')->'cliente'->>'nome' = 'Novo Assinante', pr('v6'));
insert into pg_r values ('v6l', plink('v6'));
insert into pg_r values ('v6p', ppago('v6', 9990, 'pix'));
select chk('assinatura: pago vira assinante ativo, cobrança manual, 1º mês pago',
  (pr('v6p')->>'pago')::boolean
  and (select status = 'ativo' and cobranca = 'manual' and forma_pagamento = 'pix' and recorrencia = 'mensal' and plano_id = pid('pl')
            and desde = ag_hoje() and dia_vencimento = extract(day from ag_hoje())::int and nome = 'Novo Assinante'
         from ag_assinantes where barbearia_id = pb() and telefone_chave = ag_chave('11900000375'))
  and (select count(*) = 1 from ag_cobrancas where barbearia_id = pb() and assinante_chave = ag_chave('11900000375')
          and competencia = date_trunc('month', ag_hoje())::date and status = 'paga' and forma_nome = 'InfinitePay Pix')
  and pnot(pid('v6'), 'Nova assinatura pelo site') = 1, pr('v6p'));
insert into pg_r values ('r5', ag_reconhecer(pb(), '11900000375')::jsonb);
select chk('assinatura: o site já reconhece como assinante em dia',
  (pr('r5')->>'assinante')::boolean and jsonb_typeof(pr('r5')->'atraso') = 'null' and pr('r5')->>'plano' = 'Clube Pag', pr('r5'));
insert into pg_r values ('v7', pdono(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'), 'nome', 'Venda Painel', 'telefone', '11900000379')));
insert into pg_r values ('v7l', plink('v7'));
insert into pg_r values ('v7p', ppago('v7', 9990, 'credit_card', 3));
select chk('assinatura vendida pelo painel: aviso "pelo link" e assinante no cartão',
  pok('v7') and (pr('v7p')->>'pago')::boolean and pnot(pid('v7'), 'Nova assinatura pelo link') = 1
  and pnot(pid('v7'), 'Nova assinatura pelo site') = 0
  and (select forma_pagamento = 'cartao' and status = 'ativo' from ag_assinantes
        where barbearia_id = pb() and telefone_chave = ag_chave('11900000379')), pr('v7p'));
insert into pg_r values ('w1', psite(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'), 'nome', 'Duplo Pagador', 'telefone', '11900000376')));
insert into pg_r values ('w2', psite(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'), 'nome', 'Duplo Pagador', 'telefone', '11900000376')));
insert into pg_r values ('w1l', plink('w1'));
insert into pg_r values ('w2l', plink('w2'));
insert into pg_r values ('w1p', ppago('w1', 9990));
insert into pg_r values ('w2p', ppago('w2', 9990));
select chk('assinatura: pago duas vezes: o segundo fica para conferir',
  pid('w1') <> pid('w2') and (select efeito->>'aviso' = 'ja_assinante' from ag_checkouts where id = pid('w2'))
  and pnot(pid('w2'), 'Pagamento online para conferir') = 1
  and (select count(*) = 1 from ag_cobrancas where barbearia_id = pb() and assinante_chave = ag_chave('11900000376') and status = 'paga'), pr('w2p'));

-- ---------------------------------------------------------------- 6) limite por número no site
insert into pg_r values ('lim1', psite(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'), 'nome', 'Muitas Vezes', 'telefone', '11900000377')));
insert into pg_r values ('lim2', psite(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'), 'nome', 'Muitas Vezes', 'telefone', '11900000377')));
insert into pg_r values ('lim3', psite(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'), 'nome', 'Muitas Vezes', 'telefone', '11900000377')));
insert into pg_r values ('lim4', psite(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'), 'nome', 'Muitas Vezes', 'telefone', '11900000377')));
insert into pg_r values ('lim5', psite(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'), 'nome', 'Muitas Vezes', 'telefone', '11900000377')));
insert into pg_r values ('lim6', psite(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'), 'nome', 'Muitas Vezes', 'telefone', '11900000377')));
insert into pg_r values ('lim7', psite(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'), 'nome', 'Muitas Vezes', 'telefone', '11900000377')));
select chk('limite: no site, no máximo 6 links por hora para o mesmo número',
  pok('lim1') and pok('lim6') and pmot('lim7') = 'limite', pr('lim7'));

-- ---------------------------------------------------------------- 7) lista e cancelar
insert into pg_r values ('e5l', plink('e5'));
insert into pg_r values ('l1', tt('pagamentos'));
select chk('lista: resumo de hoje (pagos, com problema, abertos)',
  pok('l1') and (pr('l1')->'resumo'->>'pagos')::int = 9 and (pr('l1')->'resumo'->>'problemas')::int = 3
  and (pr('l1')->'resumo'->>'abertos')::int = 1, pr('l1')->'resumo');
select chk('lista: link só aparece enquanto está aberto',
  (select bool_and((e->>'link_url' is null) = (e->>'status' <> 'aberto')) from jsonb_array_elements(pr('l1')->'itens') e));
insert into pg_r values ('l2', tt('pagamentos', jsonb_build_object('agendamento_id', pag_id('a1'))));
select chk('lista: pelo horário', pok('l2') and jsonb_array_length(pr('l2')->'itens') = 1
  and pr('l2')->'itens'->0->>'id' = pid('h1')::text and pr('l2')->'itens'->0->>'metodo' = 'Pix', pr('l2'));
insert into pg_r values ('l3', tt('pagamentos', '{"status":"aberto"}'));
select chk('lista: só os abertos, com o link para copiar',
  pok('l3') and jsonb_array_length(pr('l3')->'itens') = 1 and pr('l3')->'itens'->0->>'link_url' like 'https://checkout.infinitepay.io/%', pr('l3'));
insert into pg_r values ('l4', pte(ptk('clu'), 'pagamentos'));
select chk('lista: quem cuida do clube vê a lista', pok('l4'), pr('l4')->'resumo');
insert into pg_r values ('x1', tt('pag_cancelar', jsonb_build_object('id', pid('e5'))));
insert into pg_r values ('x2', tt('pag_cancelar', jsonb_build_object('id', pid('h1'))));
select chk('cancelar: link aberto pode ser cancelado; pago não',
  pok('x1') and pmot('x2') = 'status' and (select status = 'cancelado' from ag_checkouts where id = pid('e5')),
  jsonb_build_array(pr('x1'), pr('x2')));
insert into pg_r values ('x1p', ppago('e5', (pr('e5')->>'valor_centavos')::int));
select chk('cancelar: se o cliente pagar mesmo assim, o pagamento entra (o dinheiro chegou)',
  (pr('x1p')->>'pago')::boolean and (select count(*) = 1 from ag_pagamentos where checkout_id = pid('e5')), pr('x1p'));

-- quem vê os avisos de pagamento
insert into pg_r values ('n1', pte(ptk('rec'), 'notificacoes', '{"limite":100}'));
insert into pg_r values ('n2', pte(ptk('clu'), 'notificacoes', '{"limite":100}'));
insert into pg_r values ('n3', pte(ptk('gus'), 'notificacoes', '{"limite":100}'));
select chk('avisos: agenda de todos, sem clube nem caixa: vê pagamento de horário, não o do clube',
  pok('n1') and not exists(select 1 from jsonb_array_elements(pr('n1')->'itens') e where e->>'tipo' = 'pagamento' and e->>'barbeiro_id' is null)
  and exists(select 1 from jsonb_array_elements(pr('n1')->'itens') e where e->>'tipo' = 'pagamento' and e->>'barbeiro_id' = bid('Saulo')::text));
select chk('avisos: quem cuida do clube vê os pagamentos do clube',
  exists(select 1 from jsonb_array_elements(pr('n2')->'itens') e where e->>'titulo' = 'Mensalidade paga online'));
select chk('avisos: o barbeiro vê o pagamento do próprio cliente e não o dos outros',
  exists(select 1 from jsonb_array_elements(pr('n3')->'itens') e where e->>'tipo' = 'pagamento' and e->>'barbeiro_id' = bid('Gustavo')::text)
  and not exists(select 1 from jsonb_array_elements(pr('n3')->'itens') e
                  where e->>'tipo' = 'pagamento' and e->>'barbeiro_id' is distinct from bid('Gustavo')::text));

-- ---------------------------------------------------------------- 8) desligado
insert into pg_r values ('o1', tt('pag_config_salvar', '{"ativo":false}'));
insert into pg_r values ('o2', psite('{"tipo":"cobranca","telefone":"11900000372"}'));
insert into pg_r values ('o3', pdono(jsonb_build_object('tipo', 'agendamento', 'agendamento_id', pag_id('a2'))));
select chk('desligado: nada gera link (site e painel)', pok('o1') and pmot('o2') = 'pag_off' and pmot('o3') = 'pag_off',
  jsonb_build_array(pr('o2'), pr('o3')));
select chk('desligado: a cobrança do WhatsApp volta para o link fixo',
  ag_link_pagamento(pb(), ag_chave('11900000372')) = 'https://pagar.exemplo.com/clube');
insert into pg_r values ('o4', ag_reconhecer(pb(), '11900000372')::jsonb);
select chk('desligado: o site não oferece pagar online', jsonb_typeof(pr('o4')->'cobranca') = 'null', pr('o4'));
select chk('desligado: o site vê tudo desligado',
  not (ag_pag_site(pb())->>'ativo')::boolean and not (ag_pag_site(pb())->>'venda_site')::boolean
  and json_array_length(ag_pag_site(pb())->'planos') = 0);
insert into pg_r values ('o5', ppago('k5', 9990));
select chk('desligado: pagamento que já estava em andamento ainda é conferido',
  (pr('o5')->>'pago')::boolean and (select status = 'paga' from ag_cobrancas where barbearia_id = pb()
     and assinante_chave = ag_chave('11900000372') and competencia = '2026-12-01'), pr('o5'));

-- limite geral do site: 40 links por hora
insert into pg_r values ('o6', tt('pag_config_salvar', '{"ativo":true}'));
insert into ag_checkouts(barbearia_id, tipo, handle, descricao, valor, status, origem, cliente_chave)
select pb(), 'assinatura', 'demoi_barbearia', 'falso', 10, 'erro', 'site', '119' || lpad(g::text, 8, '0') from generate_series(1, 40) g;
insert into pg_r values ('o7', psite(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'), 'nome', 'Mais Um', 'telefone', '11900000378')));
select chk('limite: no site, no máximo 40 links novos por hora', pok('o6') and pmot('o7') = 'limite', pr('o7'));

-- ---------------------------------------------------------------- 9) segurança
select chk('segurança: tabelas novas com RLS ligado',
  (select bool_and(relrowsecurity) and count(*) = 2 from pg_class where relname in ('ag_pag_config', 'ag_checkouts')));
set role anon;
do $$ begin
  perform ag_pag_preparar('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', '', '{"tipo":"cobranca","telefone":"11900000372"}');
  perform chk('segurança: o público não chama o preparar direto', false);
exception when insufficient_privilege then perform chk('segurança: o público não chama o preparar direto', true); end $$;
do $$ begin
  perform ag_pag_confirmar('00000000-0000-4000-8000-000000000000', '{"pago":true,"valor_centavos":100}');
  perform chk('segurança: o público não confirma pagamento', false);
exception when insufficient_privilege then perform chk('segurança: o público não confirma pagamento', true); end $$;
do $$ begin
  perform ag_pag_link_salvar('00000000-0000-4000-8000-000000000000', 'https://exemplo.com', null);
  perform chk('segurança: o público não grava link', false);
exception when insufficient_privilege then perform chk('segurança: o público não grava link', true); end $$;
do $$ begin
  perform ag_pag_dados('00000000-0000-4000-8000-000000000000');
  perform chk('segurança: o público não lê os dados de um pagamento', false);
exception when insufficient_privilege then perform chk('segurança: o público não lê os dados de um pagamento', true); end $$;
do $$ begin
  perform count(*) from ag_checkouts;
  perform chk('segurança: o público não lê a tabela de pagamentos', false);
exception when insufficient_privilege then perform chk('segurança: o público não lê a tabela de pagamentos', true); end $$;
do $$ begin
  perform count(*) from ag_pag_config;
  perform chk('segurança: o público não lê a InfiniteTag', false);
exception when insufficient_privilege then perform chk('segurança: o público não lê a InfiniteTag', true); end $$;
do $$ begin
  perform ag_x_pag_config_salvar('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', '{"infinitetag":"golpe"}');
  perform chk('segurança: o público não troca a InfiniteTag', false);
exception when insufficient_privilege then perform chk('segurança: o público não troca a InfiniteTag', true); end $$;
do $$ begin
  perform ag_adm_exec_extra('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', 'pag_config', '{}');
  perform chk('segurança: o público não chama as ações novas sem senha', false);
exception when insufficient_privilege then perform chk('segurança: o público não chama as ações novas sem senha', true); end $$;
do $$ begin
  perform chk('segurança: o site lê o que está ligado', (ag_pag_site('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7')->>'ativo')::boolean);
exception when others then perform chk('segurança: o site lê o que está ligado', false, to_jsonb(sqlerrm)); end $$;
do $$ begin
  perform chk('segurança: o site ainda reconhece o número',
    (ag_reconhecer('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', '11900000372')->>'assinante')::boolean);
exception when others then perform chk('segurança: o site ainda reconhece o número', false, to_jsonb(sqlerrm)); end $$;
do $$ begin
  perform chk('segurança: o painel com a senha do dono vê os pagamentos',
    (ag_adm('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', 'TROQUE-ESTA-SENHA', 'pagamentos')->>'ok')::boolean);
exception when others then perform chk('segurança: o painel com a senha do dono vê os pagamentos', false, to_jsonb(sqlerrm)); end $$;
reset role;
set role service_role;
do $$ begin
  perform chk('segurança: a função ag-pagamento (chave de serviço) chega no banco',
    ag_pag_dados('00000000-0000-4000-8000-000000000000')->>'motivo' = 'nao_encontrado');
exception when others then perform chk('segurança: a função ag-pagamento (chave de serviço) chega no banco', false, to_jsonb(sqlerrm)); end $$;
reset role;

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
