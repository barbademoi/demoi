\set QUIET on
-- ===== Mensalidade do clube: vencimento na comanda e taxa da forma de pagamento (046) =====
-- Roda depois de teste_lista_clientes.sql, com a 046 aplicada logo antes.
-- Assinantes de mentira 35999990651 a 35999990659. As datas são contadas a partir de hoje, então o teste vale
-- em qualquer dia. Nada sai daqui (nenhum aviso é esperado).
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table tcr(k text primary key, v jsonb);
create or replace function tcb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function tcv(p text) returns jsonb language sql as $$ select v from tcr where k = p $$;
create or replace function tcok(k text) returns boolean language sql as $$ select coalesce((tcv(k)->>'ok')::boolean, false) $$;
create or replace function tcn(k text, c text) returns numeric language sql as $$ select coalesce((tcv(k)->>c)::numeric, 0) $$;
create or replace function tctel(n int) returns text language sql as $$ select '35999990' || (651 + n)::text $$;
create or replace function tcch(n int) returns text language sql as $$ select ag_chave(tctel(n)) $$;
-- o plano mais barato e três formas próprias deste teste, com taxa conhecida (outros testes mudam as do banco)
create or replace function tcpl() returns ag_planos language sql as
$$ select * from ag_planos where barbearia_id = tcb() and ativo and preco > 0 order by preco, nome limit 1 $$;
create or replace function tcf(p text) returns ag_formas_pagamento language sql as
$$ select * from ag_formas_pagamento where barbearia_id = tcb() and nome = p $$;
-- cadastra o assinante n (p_valor nulo = preço do plano; '0' = cortesia)
create or replace function tcnovo(n int, p_desde date, p_valor text default null) returns jsonb language sql as
$$ select tt('assinante_salvar', jsonb_strip_nulls(jsonb_build_object('novo', true, 'nome', 'Taxa Teste ' || n, 'telefone', tctel(n),
     'plano_id', (tcpl()).id, 'valor', p_valor, 'cobranca', 'manual', 'desde', p_desde, 'recorrencia', 'mensal', 'status', 'ativo'))) $$;
-- recebe a mensalidade do assinante n que vence em p_venc (a competência é a da cobrança)
create or replace function tcpaga(n int, p_venc date, p_forma text, p_forma_id uuid default null) returns jsonb language sql as
$$ select tt('cobranca_pagar', jsonb_strip_nulls(jsonb_build_object('chave', tcch(n), 'data', ag_hoje()::text, 'forma_nome', p_forma, 'forma_id', p_forma_id,
     'competencia', (select c.competencia::text from ag_cob_ciclos(tcb(), ag_hoje() - 400, ag_hoje() + 400, tcch(n)) c
                      where c.tipo = 'mensalidade' and c.vencimento = p_venc)))) $$;
-- vencimentos das mensalidades do assinante n, em ordem (a 1ª é a do dia em que entrou)
create or replace function tcvenc(n int, p_i int) returns date language sql as
$$ select c.vencimento from ag_cob_ciclos(tcb(), ag_hoje() - 400, ag_hoje() + 400, tcch(n)) c
    where c.tipo = 'mensalidade' order by c.vencimento offset p_i - 1 limit 1 $$;
-- o recebimento do clube de uma cobrança paga
create or replace function tcrec(n int, p_venc date) returns ag_clube_receb language sql as
$$ select r.* from ag_cobrancas c join ag_clube_receb r on r.id = c.receb_id
    where c.barbearia_id = tcb() and c.assinante_chave = tcch(n) and c.vencimento = p_venc $$;
-- Relatório de hoje
create or replace function tcrel() returns jsonb language sql as
$$ select tt('relatorio', jsonb_build_object('de', ag_hoje()::text, 'ate', ag_hoje()::text)) $$;
-- a linha de uma forma nas mensalidades por forma do Relatório
create or replace function tcfc(r jsonb, p text) returns jsonb language sql as
$$ select coalesce((select x from jsonb_array_elements(r->'formas_clube') x where x->>'forma' = p),
                   '{"valor":0,"taxa":0,"liquido":0,"qtd":0}'::jsonb) $$;
-- o plano que a comanda recebe para o telefone n
create or replace function tcplano(n int) returns jsonb language sql as
$$ select tt('cliente', jsonb_build_object('chave', tcch(n)))->'plano' $$;

delete from ag_formas_pagamento where barbearia_id = tcb() and nome in ('Crédito 046', 'Débito 046', 'Sem Taxa 046');
insert into ag_formas_pagamento(barbearia_id, nome, taxa_pct, ativo, ordem) values
  (tcb(), 'Crédito 046', 2.50, true, 90), (tcb(), 'Débito 046', 0.99, true, 91), (tcb(), 'Sem Taxa 046', 0, true, 92);
create temp table tc0 as select (select count(*) from ag_wa_saida) wa, (select count(*) from ag_app_fila) app,
  (select clube_encerrar_exclui from ag_config where barbearia_id = tcb()) exclui;
update ag_config set clube_encerrar_exclui = true where barbearia_id = tcb();
-- 047: este teste confere a taxa no dia em que a mensalidade foi PAGA (como era na 046). Com a regra nova
-- (pelo vencimento) a taxa vai para o dia do vencimento: isso é conferido em teste_valor_clube.sql.
create temp table tc_por(por text);
do $$ begin
  if exists(select 1 from information_schema.columns where table_name = 'ag_config' and column_name = 'clube_valor_por') then
    execute 'insert into tc_por select clube_valor_por from ag_config where barbearia_id = tcb()';
    execute 'update ag_config set clube_valor_por = ''pagamento'' where barbearia_id = tcb()';
  end if;
end $$;

-- ---------------------------------------------------------------- 0. como a migração deixa
select chk('a 046 criou as colunas da taxa (zero em tudo o que já existia) e a função fechada para o site',
  (select count(*) from information_schema.columns where table_name = 'ag_clube_receb' and column_name in ('taxa_pct', 'taxa_valor')
      and is_nullable = 'NO') = 2
  and not exists(select 1 from ag_clube_receb where taxa_pct <> 0 or taxa_valor <> 0)
  and not has_function_privilege('anon', 'ag_forma_taxa(uuid, text, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'ag_forma_taxa(uuid, text, uuid)', 'execute'));
select chk('taxa da forma: pelo nome sem diferença de maiúscula e espaço, pelo id, e zero para forma que não existe',
  (tcf('Crédito 046')).taxa_pct = 2.50 and (tcf('Débito 046')).taxa_pct = 0.99
  and ag_forma_taxa(tcb(), 'Crédito 046') = 2.50 and ag_forma_taxa(tcb(), '  crédito 046 ') = 2.50
  and ag_forma_taxa(tcb(), 'Sem Taxa 046') = 0 and ag_forma_taxa(tcb(), 'Agenda Serviço Pay') = 0 and ag_forma_taxa(tcb(), null) = 0
  and ag_forma_taxa(tcb(), null, (tcf('Débito 046')).id) = 0.99
  and ag_forma_taxa(tcb(), 'Crédito 046', (tcf('Débito 046')).id) = 0.99);

-- ---------------------------------------------------------------- 1. o plano na comanda
-- assinante 0 entrou há 5 dias: a 1ª mensalidade venceu há 5 dias, a 2ª vence daqui a uns 25 dias
insert into tcr values ('n0', tcnovo(0, ag_hoje() - 5));
select ag_cliente_upsert(tcb(), 'Taxa Teste 0', tctel(0));
select ag_cliente_upsert(tcb(), 'Sem Plano', tctel(5));
select chk('comanda: traz o plano, o valor e a próxima mensalidade ainda não recebida (a mais antiga)',
  tcok('n0') and tcplano(0)->>'nome' = (tcpl()).nome and (tcplano(0)->>'valor')::numeric = (tcpl()).preco
  and not (tcplano(0)->>'cortesia')::boolean and tcplano(0)->>'status' = 'ativo' and tcplano(0)->>'chave' = tcch(0)
  and (tcplano(0)->'proxima'->>'vencimento')::date = ag_hoje() - 5 and tcplano(0)->'proxima'->>'status' = 'vencida'
  and (tcplano(0)->'proxima'->>'valor')::numeric = (tcpl()).preco and tcvenc(0, 1) = ag_hoje() - 5 and tcvenc(0, 2) > ag_hoje(), tcplano(0));
select chk('comanda de quem não é do clube: sem plano',
  tt('cliente', jsonb_build_object('chave', tcch(5)))->>'ok' = 'true' and jsonb_typeof(tt('cliente', jsonb_build_object('chave', tcch(5)))->'plano') = 'null');

-- ---------------------------------------------------------------- 2. receber com forma que tem taxa
insert into tcr values ('rel0', tcrel());
insert into tcr values ('rec0', tt('clube_receb', jsonb_build_object('de', ag_hoje()::text, 'ate', ag_hoje()::text)));
insert into tcr values ('p1', tcpaga(0, tcvenc(0, 1), 'Crédito 046'));
insert into tcr values ('rel1', tcrel());
select chk('receber no crédito: a taxa da forma (2,5%) fica guardada no recebimento e volta na resposta',
  tcok('p1') and tcn('p1', 'taxa_pct') = 2.50 and tcn('p1', 'taxa_valor') = round((tcpl()).preco * 2.5 / 100, 2)
  and (tcrec(0, tcvenc(0, 1))).taxa_pct = 2.50 and (tcrec(0, tcvenc(0, 1))).taxa_valor = round((tcpl()).preco * 2.5 / 100, 2)
  and (tcrec(0, tcvenc(0, 1))).valor = (tcpl()).preco and (tcrec(0, tcvenc(0, 1))).forma_nome = 'Crédito 046', tcv('p1'));
select chk('Relatório: a taxa da mensalidade entra em Taxas (separada da das comandas) e sai do "Fica pra casa"',
  tcn('rel1', 'taxas_clube') = tcn('rel0', 'taxas_clube') + round((tcpl()).preco * 2.5 / 100, 2)
  and tcn('rel1', 'taxas_comandas') = tcn('rel0', 'taxas_comandas')
  and tcn('rel1', 'taxas') = tcn('rel1', 'taxas_comandas') + tcn('rel1', 'taxas_clube')
  and tcn('rel1', 'casa') = tcn('rel1', 'bruto') - tcn('rel1', 'comissoes') - tcn('rel1', 'taxas')
  and tcn('rel0', 'casa') = tcn('rel0', 'bruto') - tcn('rel0', 'comissoes') - tcn('rel0', 'taxas')
  and tcv('rel1')->'formas' = tcv('rel0')->'formas',
  jsonb_build_object('antes', tcv('rel0') - 'barbeiros' - 'top_servicos', 'depois', tcv('rel1') - 'barbeiros' - 'top_servicos'));
select chk('Relatório: mensalidades por forma de pagamento, com valor, taxa e líquido',
  (tcfc(tcv('rel1'), 'Crédito 046')->>'valor')::numeric = (tcfc(tcv('rel0'), 'Crédito 046')->>'valor')::numeric + (tcpl()).preco
  and (tcfc(tcv('rel1'), 'Crédito 046')->>'taxa')::numeric = (tcfc(tcv('rel0'), 'Crédito 046')->>'taxa')::numeric + round((tcpl()).preco * 2.5 / 100, 2)
  and (tcfc(tcv('rel1'), 'Crédito 046')->>'liquido')::numeric = (tcfc(tcv('rel1'), 'Crédito 046')->>'valor')::numeric - (tcfc(tcv('rel1'), 'Crédito 046')->>'taxa')::numeric
  and (tcfc(tcv('rel1'), 'Crédito 046')->>'qtd')::int = (tcfc(tcv('rel0'), 'Crédito 046')->>'qtd')::int + 1,
  jsonb_build_object('antes', tcv('rel0')->'formas_clube', 'depois', tcv('rel1')->'formas_clube'));
select chk('Recebimentos do clube: a linha mostra a taxa e o total das taxas sobe',
  (select (x->>'taxa_valor')::numeric = round((tcpl()).preco * 2.5 / 100, 2) and (x->>'taxa_pct')::numeric = 2.50
     from jsonb_array_elements(tt('clube_receb', jsonb_build_object('de', ag_hoje()::text, 'ate', ag_hoje()::text))->'itens') x
    where x->>'assinante_chave' = tcch(0))
  and (tt('clube_receb', jsonb_build_object('de', ag_hoje()::text, 'ate', ag_hoje()::text))->>'taxas')::numeric
      = coalesce((tcv('rec0')->>'taxas')::numeric, 0) + round((tcpl()).preco * 2.5 / 100, 2));
select chk('o valor do clube que vai para os profissionais não muda com a taxa: entra o valor cheio',
  (tcv('rel1')->'clube'->>'registrado')::numeric = (tcv('rel0')->'clube'->>'registrado')::numeric + (tcpl()).preco,
  jsonb_build_object('antes', tcv('rel0')->'clube', 'depois', tcv('rel1')->'clube'));

-- ---------------------------------------------------------------- 3. receber adiantado
select chk('comanda depois de receber: a próxima é a que ainda vai vencer',
  (tcplano(0)->'proxima'->>'vencimento')::date = tcvenc(0, 2) and tcplano(0)->'proxima'->>'status' = 'aberta', tcplano(0));
insert into tcr values ('p2', tcpaga(0, tcvenc(0, 2), 'Sem Taxa 046'));
select chk('receber adiantado (antes de vencer) em forma sem taxa: recebe, sem taxa, e a comanda passa para a mensalidade seguinte',
  tcok('p2') and tcn('p2', 'taxa_valor') = 0 and (tcrec(0, tcvenc(0, 2))).taxa_valor = 0 and (tcrec(0, tcvenc(0, 2))).data = ag_hoje()
  and (tcplano(0)->'proxima'->>'vencimento')::date = tcvenc(0, 3) and tcvenc(0, 3) > tcvenc(0, 2), jsonb_build_object('p2', tcv('p2'), 'plano', tcplano(0)));
insert into tcr values ('p3', tcpaga(0, tcvenc(0, 3), 'Débito 046', (tcf('Débito 046')).id));
insert into tcr values ('p4', tcpaga(0, tcvenc(0, 4), 'Agenda Serviço Pay'));
select chk('receber duas adiantadas: pelo id da forma (débito 0,99%) e por forma que não está cadastrada (taxa zero)',
  tcok('p3') and tcn('p3', 'taxa_pct') = 0.99 and tcn('p3', 'taxa_valor') = round((tcpl()).preco * 0.99 / 100, 2)
  and tcok('p4') and tcn('p4', 'taxa_valor') = 0 and (tcrec(0, tcvenc(0, 4))).forma_nome = 'Agenda Serviço Pay'
  and (tcplano(0)->'proxima'->>'vencimento')::date = tcvenc(0, 5), jsonb_build_object('p3', tcv('p3'), 'p4', tcv('p4')));

-- ---------------------------------------------------------------- 4. desfazer o recebimento tira a taxa
insert into tcr values ('d1', tt('cobranca_desfazer', jsonb_build_object('id',
  (select c.id from ag_cobrancas c where c.barbearia_id = tcb() and c.assinante_chave = tcch(0) and c.vencimento = tcvenc(0, 1)))));
insert into tcr values ('rel2', tcrel());
select chk('desfazer o recebimento do crédito: a taxa sai do Relatório e a comanda volta a mostrar a mensalidade vencida',
  tcok('d1') and tcn('rel2', 'taxas_clube') = tcn('rel1', 'taxas_clube') - round((tcpl()).preco * 2.5 / 100, 2) + round((tcpl()).preco * 0.99 / 100, 2)
  and (tcplano(0)->'proxima'->>'vencimento')::date = tcvenc(0, 1) and tcplano(0)->'proxima'->>'status' = 'vencida',
  jsonb_build_object('d1', tcv('d1'), 'taxas', tcv('rel2')->'taxas_clube', 'plano', tcplano(0)));

-- ---------------------------------------------------------------- 5. recebimento lançado à mão
insert into tcr values ('m1', tt('clube_receb_salvar', jsonb_build_object('valor', '100', 'telefone', tctel(0), 'forma_nome', 'crédito 046', 'descricao', 'Teste 046')));
insert into tcr values ('m2', tt('clube_receb_salvar', jsonb_build_object('valor', '50', 'telefone', tctel(0), 'descricao', 'Teste 046 sem forma')));
insert into tcr values ('rel3', tcrel());
select chk('recebimento lançado à mão com forma: mesma taxa; sem forma: zero e aparece como "Sem forma"',
  tcok('m1') and tcn('m1', 'taxa_valor') = 2.50 and tcok('m2') and tcn('m2', 'taxa_valor') = 0
  and (select r.taxa_pct = 2.50 and r.taxa_valor = 2.50 from ag_clube_receb r where r.id = (tcv('m1')->>'id')::uuid)
  and tcn('rel3', 'taxas_clube') = tcn('rel2', 'taxas_clube') + 2.50
  and (tcfc(tcv('rel3'), 'Sem forma')->>'valor')::numeric = (tcfc(tcv('rel2'), 'Sem forma')->>'valor')::numeric + 50,
  jsonb_build_object('m1', tcv('m1'), 'formas', tcv('rel3')->'formas_clube'));

-- ---------------------------------------------------------------- 6. cortesia e contrato encerrado
insert into tcr values ('n1', tcnovo(1, ag_hoje() - 40, '0'));
insert into tcr values ('n2', tcnovo(2, ag_hoje() - 40));
select ag_cliente_upsert(tcb(), 'Taxa Teste 1', tctel(1));
select ag_cliente_upsert(tcb(), 'Taxa Teste 2', tctel(2));
select chk('cortesia: a comanda diz que é cortesia e não tem próxima mensalidade',
  tcok('n1') and (tcplano(1)->>'cortesia')::boolean and jsonb_typeof(tcplano(1)->'proxima') = 'null', tcplano(1));
insert into tcr values ('e2', tt('assinante_salvar', jsonb_build_object('chave', tcch(2), 'nome', 'Taxa Teste 2', 'telefone', tctel(2),
  'plano_id', (tcpl()).id, 'cobranca', 'manual', 'recorrencia', 'mensal', 'status', 'cancelado')));
select chk('contrato encerrado: a comanda não mostra plano',
  tcok('n2') and tcok('e2') and jsonb_typeof(tcplano(2)) = 'null', tcplano(2));

-- ---------------------------------------------------------------- 7. o que cada acesso vê
insert into tcr values ('cli', tt('cliente', jsonb_build_object('chave', tcch(0))));
select chk('equipe sem "Clientes": a comanda recebe só as contagens e o plano, sem o telefone do titular',
  (select array_agg(k order by k) from jsonb_object_keys(ag_adm_filtrar(tcb(), '{"papel":"barbeiro","perms":{}}', 'cliente', '{}', tcv('cli'))) k)
     = array['contagem', 'ok', 'plano']
  and not (ag_adm_filtrar(tcb(), '{"papel":"barbeiro","perms":{}}', 'cliente', '{}', tcv('cli'))->'plano') ? 'chave'
  and (ag_adm_filtrar(tcb(), '{"papel":"barbeiro","perms":{}}', 'cliente', '{}', tcv('cli'))->'plano'->'proxima'->>'vencimento')::date = tcvenc(0, 1));
select chk('equipe que cuida do Clube recebe o plano inteiro; quem não é do clube vem sem plano e sem erro',
  ag_adm_filtrar(tcb(), '{"papel":"barbeiro","perms":{"clube":true}}', 'cliente', '{}', tcv('cli'))->'plano'->>'chave' = tcch(0)
  and jsonb_typeof(ag_adm_filtrar(tcb(), '{"papel":"barbeiro","perms":{}}', 'cliente', '{}', tt('cliente', jsonb_build_object('chave', tcch(5))))->'plano') = 'null');
select chk('equipe sem "Relatórios" continua vendo só o próprio: nada de taxas nem de formas do clube',
  not (ag_adm_filtrar(tcb(), '{"papel":"barbeiro","perms":{}}', 'relatorio', '{}', tcv('rel3')) ?| array['taxas', 'taxas_clube', 'formas_clube', 'casa'])
  and (ag_adm_filtrar(tcb(), '{"papel":"barbeiro","perms":{}}', 'relatorio', '{}', tcv('rel3'))->>'proprio')::boolean);
select chk('nenhuma mensagem saiu (WhatsApp e app do cliente)',
  (select count(*) from ag_wa_saida) = (select wa from tc0) and (select count(*) from ag_app_fila) = (select app from tc0));

-- ---------------------------------------------------------------- limpeza
create temp table tc_ch as select tcch(n) ch from generate_series(0, 8) n;
delete from ag_cobrancas where barbearia_id = tcb() and assinante_chave in (select ch from tc_ch);
delete from ag_clube_receb where barbearia_id = tcb() and assinante_chave in (select ch from tc_ch);
delete from ag_assinantes where barbearia_id = tcb() and telefone_chave in (select ch from tc_ch);
delete from ag_formas_pagamento where barbearia_id = tcb() and nome in ('Crédito 046', 'Débito 046', 'Sem Taxa 046');
delete from ag_clientes where barbearia_id = tcb() and chave in (select ch from tc_ch);
update ag_config set clube_encerrar_exclui = (select exclui from tc0) where barbearia_id = tcb();
insert into tcr values ('rel9', tcrel());
select chk('limpeza: nada dos assinantes de mentira ficou e o Relatório voltou ao que era',
  not exists(select 1 from ag_assinantes where barbearia_id = tcb() and telefone_chave in (select ch from tc_ch))
  and not exists(select 1 from ag_cobrancas where barbearia_id = tcb() and assinante_chave in (select ch from tc_ch))
  and not exists(select 1 from ag_clube_receb where barbearia_id = tcb() and assinante_chave in (select ch from tc_ch))
  and not exists(select 1 from ag_clube_receb where taxa_valor <> 0)
  and not exists(select 1 from ag_formas_pagamento where nome in ('Crédito 046', 'Débito 046', 'Sem Taxa 046'))
  and tcn('rel9', 'taxas_clube') = tcn('rel0', 'taxas_clube') and tcv('rel9')->'formas_clube' = tcv('rel0')->'formas_clube');
-- 047: a regra do valor do clube volta ao que era
do $$ begin
  if exists(select 1 from tc_por) then
    execute 'update ag_config set clube_valor_por = (select por from tc_por) where barbearia_id = tcb()';
  end if;
end $$;
select chk('047: a regra do valor do clube voltou ao que era antes do teste',
  not exists(select 1 from tc_por)
  or (select to_jsonb(c)->>'clube_valor_por' from ag_config c where c.barbearia_id = tcb()) = (select por from tc_por));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
