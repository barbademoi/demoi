\set QUIET on
-- ===== Quem paga a taxa do cartão em cada tipo de cobrança (023) =====
-- Roda depois de teste_push.sql, com a 023 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Usa as funções de apoio do teste_pagamentos.sql (pr, pok, pmot, pid, pb, pdono, pte, plink) e as
-- tabelas temporárias pg_r e pg_tok, que continuam valendo nesta mesma sessão.
-- Telefones 1190000039x (nenhum outro teste usa). Nenhuma chave aqui é de verdade.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;

-- ---------------------------------------------------------------- 0) ponto de partida
insert into pg_r values ('tx0', tt('pag_config_salvar', '{"infinitetag":"demoi_barbearia","ativo":true}'));
select chk('taxa: começa com o clube e a assinatura pagos pela barbearia no 1x e o serviço seguindo o app',
  pok('tx0') and (pr('tx0')->>'taxa_clube')::int = 1 and (pr('tx0')->>'taxa_assinatura')::int = 1
  and jsonb_typeof(pr('tx0')->'taxa_servico') = 'null' and not (pr('tx0')->>'tem_chave')::boolean
  and jsonb_typeof(pr('tx0')->'chave_fim') = 'null', pr('tx0'));
select chk('taxa: barbearia ainda sem configuração mostra o padrão (1, 1 e segue o app)',
  (ag_x_pag_config(gen_random_uuid(), '{}')->>'taxa_clube')::int = 1
  and (ag_x_pag_config(gen_random_uuid(), '{}')->>'taxa_assinatura')::int = 1
  and jsonb_typeof(ag_x_pag_config(gen_random_uuid(), '{}')->'taxa_servico') = 'null'
  and not (ag_x_pag_config(gen_random_uuid(), '{}')->>'tem_chave')::boolean);

-- ---------------------------------------------------------------- 1) escolha de quem paga
insert into pg_r values ('tx1', tt('pag_config_salvar', '{"taxa_clube":13}'));
insert into pg_r values ('tx2', tt('pag_config_salvar', '{"taxa_servico":"x"}'));
insert into pg_r values ('tx3', tt('pag_config_salvar', '{"taxa_assinatura":-1}'));
insert into pg_r values ('tx4', tt('pag_config_salvar', '{"taxa_clube":2.5}'));
insert into pg_r values ('tx4b', tt('pag_config_salvar', '{"taxa_clube":true}'));
select chk('taxa: número fora de 0 a 12, quebrado ou que não é número é recusado',
  pmot('tx1') = 'taxa' and pmot('tx2') = 'taxa' and pmot('tx3') = 'taxa' and pmot('tx4') = 'taxa' and pmot('tx4b') = 'taxa',
  jsonb_build_array(pr('tx1'), pr('tx2'), pr('tx3'), pr('tx4'), pr('tx4b')));
select chk('taxa: recusado não muda nada',
  (select taxa_clube = 1 and taxa_assinatura = 1 and taxa_servico is null from ag_pag_config where barbearia_id = pb()));
insert into pg_r values ('tx5', tt('pag_config_salvar', '{"taxa_clube":"3","taxa_assinatura":0,"taxa_servico":""}'));
select chk('taxa: guarda 3 (texto), 0 e vazio (= segue o app)',
  pok('tx5') and (pr('tx5')->>'taxa_clube')::int = 3 and (pr('tx5')->>'taxa_assinatura')::int = 0
  and jsonb_typeof(pr('tx5')->'taxa_servico') = 'null', pr('tx5'));
insert into pg_r values ('tx6', tt('pag_config_salvar', '{"taxa_servico":12}'));
select chk('taxa: só o que veio muda (12 no serviço, o resto fica como estava)',
  pok('tx6') and (pr('tx6')->>'taxa_servico')::int = 12 and (pr('tx6')->>'taxa_clube')::int = 3
  and (pr('tx6')->>'taxa_assinatura')::int = 0 and (pr('tx6')->>'ativo')::boolean, pr('tx6'));
insert into pg_r values ('tx7', tt('pag_config_salvar', '{"taxa_servico":null}'));
select chk('taxa: null volta a seguir o app', pok('tx7') and jsonb_typeof(pr('tx7')->'taxa_servico') = 'null', pr('tx7'));

-- ---------------------------------------------------------------- 2) chave de API do checkout
insert into pg_r values ('tk1', tt('pag_config_salvar', '{"api_chave":"curta"}'));
insert into pg_r values ('tk2', tt('pag_config_salvar', '{"api_chave":"tem espaco no meio 1234567"}'));
select chk('chave: curta ou com espaço no meio é recusada',
  pmot('tk1') = 'chave_api' and pmot('tk2') = 'chave_api' and not exists(select 1 from ag_pag_chave where barbearia_id = pb()),
  jsonb_build_array(pr('tk1'), pr('tk2')));
select chk('chave: sem chave guardada, nenhum tipo manda regra (tudo segue o app)',
  ag_pag_assumir(pb(), 'cobranca') is null and ag_pag_assumir(pb(), 'assinatura') is null
  and ag_pag_assumir(pb(), 'agendamento') is null and ag_pag_assumir(pb(), 'teste') is null);
-- um teste antigo aprovado: a chave nova tem que pedir o teste de novo
update ag_pag_config set testado_em = now(), teste_ok = true, teste_erro = null where barbearia_id = pb();
insert into pg_r values ('tk3', tt('pag_config_salvar', '{"api_chave":"  sk_teste_ABCDEFGH12345678wxyz  "}'));
select chk('chave: guarda a chave sem os espaços; o painel só fica sabendo que existe e o fim',
  pok('tk3') and (pr('tk3')->>'tem_chave')::boolean and pr('tk3')->>'chave_fim' = 'wxyz'
  and position('ABCDEFGH' in pr('tk3')::text) = 0
  and (select api_chave from ag_pag_chave where barbearia_id = pb()) = 'sk_teste_ABCDEFGH12345678wxyz', pr('tk3'));
select chk('chave: chave nova pede o teste de R$ 1,00 de novo',
  pr('tk3')->>'testado_em' is null and pr('tk3')->'teste_ok' = 'null'::jsonb, pr('tk3'));
update ag_pag_config set testado_em = now(), teste_ok = true where barbearia_id = pb();
insert into pg_r values ('tk3b', tt('pag_config_salvar', '{"api_chave":"sk_teste_ABCDEFGH12345678wxyz","taxa_clube":3}'));
select chk('chave: mandar a mesma chave de novo não apaga o teste',
  pok('tk3b') and pr('tk3b')->>'testado_em' is not null and (pr('tk3b')->>'teste_ok')::boolean, pr('tk3b'));
insert into pg_r values ('tk4', tt('pag_config'));
select chk('chave: a leitura do painel também não traz a chave',
  pok('tk4') and position('ABCDEFGH' in pr('tk4')::text) = 0 and pr('tk4')->>'chave_fim' = 'wxyz', pr('tk4'));
select chk('chave: com a chave, cada tipo manda a sua regra (clube 3, assinatura 0, serviço segue o app, teste = clube)',
  ag_pag_assumir(pb(), 'cobranca') = 3 and ag_pag_assumir(pb(), 'assinatura') = 0
  and ag_pag_assumir(pb(), 'agendamento') is null and ag_pag_assumir(pb(), 'teste') = 3);

-- ---------------------------------------------------------------- 3) equipe
insert into pg_r values ('tu1', tt('usuario_salvar', jsonb_build_object('nome', 'Config Taxa', 'login', 'ctaxa',
  'senha', 'config1234', 'perms', '{"config":true}'::jsonb)));
insert into pg_tok values ('ctx', ag_painel_entrar(pb(), 'ctaxa', 'config1234', 'aparelho-taxa')->>'token');
insert into pg_r values ('tu2', pte(ptk('ctx'), 'pag_config_salvar', '{"taxa_clube":1}'));
insert into pg_r values ('tu3', pte(ptk('ctx'), 'pag_config_salvar', '{"api_chave":"outra_chave_da_equipe_123456"}'));
insert into pg_r values ('tu4', pte(ptk('ctx'), 'pag_config_salvar', '{"apagar_chave":true}'));
insert into pg_r values ('tu5', pte(ptk('ctx'), 'pag_config'));
select chk('equipe: quem pode configurar muda a taxa do clube', pok('tu1') and pok('tu2') and (pr('tu2')->>'taxa_clube')::int = 1, pr('tu2'));
select chk('equipe: só o dono grava ou apaga a chave',
  pmot('tu3') = 'permissao' and pmot('tu4') = 'permissao'
  and (select api_chave from ag_pag_chave where barbearia_id = pb()) = 'sk_teste_ABCDEFGH12345678wxyz',
  jsonb_build_array(pr('tu3'), pr('tu4')));
select chk('equipe: a leitura não traz a chave', pok('tu5') and position('ABCDEFGH' in pr('tu5')::text) = 0, pr('tu5'));

-- ---------------------------------------------------------------- 4) cada link guarda a regra
insert into pg_r values ('tl1', pdono(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'),
  'nome', 'Cliente Taxa', 'telefone', '11900000391')));
select chk('link: assinatura manda a regra 0 (o cliente paga a taxa) e guarda no link',
  pok('tl1') and (pr('tl1')->>'novo')::boolean and (pr('tl1')->>'assumir')::int = 0
  and (select parcelas_assumidas from ag_checkouts where id = pid('tl1')) = 0, pr('tl1'));
select chk('chave: a função ag-pagamento pega a chave do link que acabou de ser preparado',
  ag_pag_chave_api(pid('tl1'))->>'chave' = 'sk_teste_ABCDEFGH12345678wxyz');
insert into pg_r values ('tl1s', plink('tl1'));
select chk('chave: link já aberto não devolve mais a chave', pok('tl1s') and not (ag_pag_chave_api(pid('tl1'))->>'ok')::boolean);
insert into pg_r values ('tl2', pdono(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'),
  'nome', 'Cliente Taxa', 'telefone', '11900000391')));
select chk('link: com a mesma regra, reaproveita o link aberto',
  pok('tl2') and pid('tl2') = pid('tl1') and (pr('tl2')->>'reuso')::boolean, pr('tl2'));
insert into pg_r values ('tl3c', tt('pag_config_salvar', '{"taxa_assinatura":1}'));
insert into pg_r values ('tl3', pdono(jsonb_build_object('tipo', 'assinatura', 'plano_id', pid('pl'),
  'nome', 'Cliente Taxa', 'telefone', '11900000391')));
select chk('link: a regra mudou, sai um link novo com a regra nova',
  pok('tl3c') and pok('tl3') and pid('tl3') <> pid('tl1') and (pr('tl3')->>'assumir')::int = 1
  and (select parcelas_assumidas from ag_checkouts where id = pid('tl3')) = 1, pr('tl3'));
insert into pg_r values ('tl4', pdono('{"tipo":"teste"}'));
select chk('link: o teste de R$ 1,00 usa a regra do clube e a chave',
  pok('tl4') and (pr('tl4')->>'assumir')::int = 1 and ag_pag_chave_api(pid('tl4'))->>'chave' is not null, pr('tl4'));
insert into pg_r values ('tl5c', tt('pag_config_salvar', '{"taxa_clube":null,"taxa_assinatura":null,"taxa_servico":null}'));
insert into pg_r values ('tl5', pdono('{"tipo":"teste"}'));
select chk('link: tudo seguindo o app, o link sai sem regra e a função não recebe a chave',
  pok('tl5c') and pok('tl5') and jsonb_typeof(pr('tl5')->'assumir') = 'null'
  and not (ag_pag_chave_api(pid('tl5'))->>'ok')::boolean
  and (select parcelas_assumidas is null from ag_checkouts where id = pid('tl5')), pr('tl5'));
select chk('link: id que não existe não devolve chave', not (ag_pag_chave_api(gen_random_uuid())->>'ok')::boolean);

-- ---------------------------------------------------------------- 5) apagar a chave
insert into pg_r values ('tk5c', tt('pag_config_salvar', '{"taxa_clube":1}'));
insert into pg_r values ('tk5', tt('pag_config_salvar', '{"apagar_chave":true}'));
select chk('chave: o dono apaga a chave e tudo volta a seguir o app (a escolha fica guardada)',
  pok('tk5c') and pok('tk5') and not (pr('tk5')->>'tem_chave')::boolean
  and not exists(select 1 from ag_pag_chave where barbearia_id = pb())
  and ag_pag_assumir(pb(), 'cobranca') is null and (pr('tk5')->>'taxa_clube')::int = 1, pr('tk5'));
-- guarda a chave de novo (fica guardada para os testes de segurança)
insert into pg_r values ('tk6k', tt('pag_config_salvar', '{"api_chave":"sk_teste_ABCDEFGH12345678wxyz"}'));
insert into pg_r values ('tk6', tt('pag_config_salvar', '{"apagar_chave":"sim"}'));
select chk('chave: "apagar" que não é sim/não é ignorado (a chave fica)',
  pok('tk6k') and pok('tk6') and (pr('tk6')->>'tem_chave')::boolean, pr('tk6'));

-- ---------------------------------------------------------------- 6) segurança
set role anon;
do $$ begin
  perform count(*) from ag_pag_chave;
  perform chk('segurança: o público não lê a tabela da chave', false);
exception when insufficient_privilege then perform chk('segurança: o público não lê a tabela da chave', true); end $$;
do $$ begin
  perform ag_pag_chave_api('00000000-0000-4000-8000-000000000000');
  perform chk('segurança: o público não pede a chave', false);
exception when insufficient_privilege then perform chk('segurança: o público não pede a chave', true); end $$;
do $$ begin
  perform ag_pag_assumir('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', 'cobranca');
  perform chk('segurança: o público não chama as funções internas da taxa', false);
exception when insufficient_privilege then perform chk('segurança: o público não chama as funções internas da taxa', true); end $$;
do $$ begin
  perform ag_x_pag_config_salvar('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', '{"apagar_chave":true}');
  perform chk('segurança: o público não salva a configuração direto', false);
exception when insufficient_privilege then perform chk('segurança: o público não salva a configuração direto', true); end $$;
do $$ begin
  perform chk('segurança: o site ainda lê o que está ligado (sem chave nem taxa)',
    (ag_pag_site('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7')::jsonb ? 'ativo')
    and position('ABCDEFGH' in ag_pag_site('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7')::text) = 0);
exception when others then perform chk('segurança: o site ainda lê o que está ligado (sem chave nem taxa)', false, to_jsonb(sqlerrm)); end $$;
reset role;
set role authenticated;
do $$ begin
  perform ag_pag_chave_api('00000000-0000-4000-8000-000000000000');
  perform chk('segurança: usuário logado no Supabase também não pede a chave', false);
exception when insufficient_privilege then perform chk('segurança: usuário logado no Supabase também não pede a chave', true); end $$;
reset role;
set role service_role;
do $$ begin
  perform chk('segurança: a função ag-pagamento (chave de serviço) pede a chave',
    not (ag_pag_chave_api('00000000-0000-4000-8000-000000000000')->>'ok')::boolean);
exception when others then perform chk('segurança: a função ag-pagamento (chave de serviço) pede a chave', false, to_jsonb(sqlerrm)); end $$;
reset role;
select chk('segurança: a tabela da chave tem RLS ligado',
  (select relrowsecurity from pg_class where relname = 'ag_pag_chave'));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
