\set QUIET on
-- ===== 059: ações e opções novas em lista =====
-- Tudo de mentira: ações 'zla_*' e colunas 'zla_*' criadas aqui e apagadas no fim.
truncate res;
create or replace function zlb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create temp table zlp as select row_number() over (order by ordem, nome) n, id from ag_barbeiros where barbearia_id = zlb() and ativo order by ordem, nome limit 2;
create or replace function zlid(p int) returns uuid language sql as $$ select id from zlp where n = p $$;
create or replace function zlerro(q text) returns text language plpgsql as $$ begin execute q; return null; exception when others then return sqlerrm; end $$;
create or replace function ag_x_zla_eco(b uuid, d jsonb) returns jsonb language sql as $$ select jsonb_build_object('ok', true, 'b', b, 'd', d->'v') $$;
create or replace function ag_x_zla_falha(b uuid, d jsonb) returns jsonb language plpgsql as $$ begin raise exception 'motivo:zla_nao'; end $$;
create or replace function ag_x_zla_com(b uuid, d jsonb) returns jsonb language sql as $$ select '{"ok":true}'::jsonb $$;
create or replace function ag_x_zla_prof(b uuid, d jsonb) returns jsonb language sql as $$ select '{"ok":true}'::jsonb $$;
create or replace function ag_x_zla_dono(b uuid, d jsonb) returns jsonb language sql as $$ select '{"ok":true}'::jsonb $$;
create or replace function ag_x_caixa_zla(b uuid, d jsonb) returns jsonb language sql as $$ select '{"ok":true}'::jsonb $$;

select chk('059 fora da lista: a ação não existe', tt('zla_eco')->>'motivo' = 'acao' and tt('zla_qualquer')->>'motivo' = 'acao');
select ag_acao_nova('zla_eco', 'todos');
select ag_acao_nova('zla_falha', 'acesso', '{caixa,clube}');
select ag_acao_nova('zla_com', 'acesso', '{agendar}', 'comanda', 'agendamento_id');
select ag_acao_nova('zla_prof', 'acesso', '{agendar}', 'profissional', 'barbeiro_id');
select ag_acao_nova('zla_dono', 'dono', p_nota => 'só o dono');
select ag_acao_nova('zla_dono', 'dono', p_nota => 'de novo');
select chk('059 na lista: o painel roda a ação, com a barbearia e os dados certos',
  tt('zla_eco', '{"v":7}') = jsonb_build_object('ok', true, 'b', zlb(), 'd', 7) and tt('zla_dono')->>'ok' = 'true'
  and (select count(*) from ag_acoes where acao = 'zla_dono' and nota = 'de novo') = 1, tt('zla_eco', '{"v":7}'));
select chk('059 o motivo que a ação levanta chega ao painel', tt('zla_falha')->>'motivo' = 'zla_nao', tt('zla_falha'));
select chk('059 a função da ação fica fechada para o site (só pelo painel)',
  not has_function_privilege('anon', 'ag_x_zla_eco(uuid,jsonb)', 'execute') and not has_function_privilege('authenticated', 'ag_x_zla_eco(uuid,jsonb)', 'execute'));

-- quem pode: p_perms = acessos da pessoa, p_b = qual profissional ela é
create or replace function zlpode(p_acao text, p_perms jsonb, p_d jsonb default '{}', p_b int default 1) returns boolean language sql as $$
  select ag_adm_permite(zlb(), jsonb_build_object('papel', 'equipe', 'barbeiro_id', zlid(p_b), 'perms', p_perms), p_acao, p_d) $$;
create temp table zlag as select id, barbeiro_id from ag_agendamentos where false;
with n as (insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, status, origem)
  values (zlb(), zlid(1), 'Zla', '', 'sem:zla', ag_hoje() + 41, '10:00', '10:30', 30, 'confirmado', 'painel') returning id, barbeiro_id) insert into zlag select * from n;
create or replace function zlc() returns jsonb language sql as $$ select jsonb_build_object('agendamento_id', id) from zlag $$;
select chk('059 acesso: todos, só o dono e quem tem um dos acessos',
  zlpode('zla_eco', '{}') and not zlpode('zla_dono', '{"config":true,"caixa":true,"agenda_todos":true}')
  and not zlpode('zla_falha', '{"agendar":true}') and zlpode('zla_falha', '{"clube":true}') and zlpode('zla_falha', '{"caixa":true}')
  and not zlpode('zla_falha', '{"caixa":false}') and not zlpode('zla_falha', '{"caixa":"true"}') and not zlpode('zla_nada', '{"config":true}'));
select chk('059 alcance comanda: a própria, a de outro, a de todos e a que não existe',
  zlpode('zla_com', '{"agendar":true}', zlc()) and not zlpode('zla_com', '{"agendar":true}', zlc(), 2)
  and zlpode('zla_com', '{"agendar":true,"agenda_todos":true}', zlc(), 2) and not zlpode('zla_com', '{"agenda_todos":true}', zlc())
  and zlpode('zla_com', '{"agendar":true}', jsonb_build_object('agendamento_id', gen_random_uuid())) and zlpode('zla_com', '{"agendar":true}', '{}'));
select chk('059 alcance profissional: ele mesmo, outro, ninguém e quem vê todos',
  zlpode('zla_prof', '{"agendar":true}', jsonb_build_object('barbeiro_id', zlid(1))) and not zlpode('zla_prof', '{"agendar":true}', jsonb_build_object('barbeiro_id', zlid(2)))
  and not zlpode('zla_prof', '{"agendar":true}', '{}') and not zlpode('zla_prof', '{"agendar":true}', '{"barbeiro_id":"x"}')
  and zlpode('zla_prof', '{"agendar":true,"agenda_todos":true}', jsonb_build_object('barbeiro_id', zlid(2))));
select chk('059 quem não é da equipe nem dono não passa', not ag_adm_permite(zlb(), '{"papel":"outro"}', 'zla_dono', '{}') and not ag_adm_permite(zlb(), '{}', 'zla_falha', '{}'));

-- cadastro errado é recusado na migração, não no uso
select chk('059 cadastro recusado: sem função, acesso que não existe, ação antiga, sem acesso e nome estranho',
  zlerro($q$select ag_acao_nova('zla_sem_funcao', 'todos')$q$) like '%falta a função%'
  and zlerro($q$select ag_acao_nova('zla_eco', 'acesso', '{chefe}')$q$) like '%acesso que não existe%'
  and zlerro($q$select ag_acao_nova('finalizar', 'todos')$q$) like '%já existe%' and zlerro($q$select ag_acao_nova('comanda_vender_plano', 'todos')$q$) like '%já existe%'
  and zlerro($q$select ag_acao_nova('zla_eco', 'acesso')$q$) like '%ag_acoes_acessos_ck%' and zlerro($q$select ag_acao_nova('zla_eco', 'dono', '{caixa}')$q$) like '%ag_acoes_acessos_ck%'
  and zlerro($q$select ag_acao_nova('zla_eco', 'todos', '{}', 'lua')$q$) is not null and zlerro($q$select ag_acao_nova('caixa_zla''; x', 'todos')$q$) is not null
  and (select quem from ag_acoes where acao = 'zla_eco') = 'todos');

-- ---------------------------------------------------------------- opções de Configurações
alter table ag_config add column zla_liga boolean not null default false, add column zla_dias int not null default 3,
  add column zla_modo text not null default 'a', add column zla_texto text;
create or replace function zlcfg() returns jsonb language sql as $$ select jsonb_build_array(zla_liga, zla_dias, zla_modo, zla_texto) from ag_config where barbearia_id = zlb() $$;
create temp table zlc0 as select to_jsonb(c) - 'atualizado_em' v from ag_config c where barbearia_id = zlb();
select chk('059 opção fora da lista: o painel não grava', tt('config_salvar', '{"zla_dias":9}')->>'ok' = 'true' and zlcfg() = '[false,3,"a",null]', zlcfg());
select ag_opcao_nova('zla_liga', 'sim_nao');
select ag_opcao_nova('zla_dias', 'numero', 0, 30);
select ag_opcao_nova('zla_modo', 'escolha', p_escolhas => '{a,b}');
select ag_opcao_nova('zla_texto', 'texto', p_max => 20);
select chk('059 opção na lista: grava as quatro e devolve em dados',
  tt('config_salvar', '{"zla_liga":true,"zla_dias":"12","zla_modo":"b","zla_texto":"  oi  "}')->>'ok' = 'true' and zlcfg() = '[true,12,"b","oi"]'
  and tt('dados')->'config'->>'zla_dias' = '12', zlcfg());
select chk('059 valor inválido: diz qual campo e não grava nada (nem as opções antigas)',
  tt('config_salvar', '{"zla_dias":"31","fila_limite_dia":"7","zla_liga":false}')->>'motivo' = 'zla_dias' and tt('config_salvar', '{"zla_modo":"c"}')->>'motivo' = 'zla_modo'
  and tt('config_salvar', '{"zla_liga":"talvez"}')->>'motivo' = 'zla_liga' and tt('config_salvar', '{"zla_dias":""}')->>'motivo' = 'zla_dias'
  and tt('config_salvar', '{"zla_texto":"123456789012345678901"}')->>'motivo' = 'zla_texto' and tt('config_salvar', '{"zla_liga":null}')->>'motivo' = 'zla_liga'
  and zlcfg() = '[true,12,"b","oi"]', zlcfg());
select chk('059 texto vazio apaga; opção antiga recusada também não deixa a nova pela metade',
  tt('config_salvar', '{"zla_texto":" "}')->>'ok' = 'true' and zlcfg() = '[true,12,"b",null]'
  and tt('config_salvar', '{"zla_dias":5,"credito_dias":"999"}')->>'motivo' = 'credito_dias' and zlcfg() = '[true,12,"b",null]', zlcfg());
select chk('059 as outras configurações ficaram como estavam',
  (select v - 'zla_liga' - 'zla_dias' - 'zla_modo' - 'zla_texto' from zlc0) = (select to_jsonb(c) - 'atualizado_em' - 'zla_liga' - 'zla_dias' - 'zla_modo' - 'zla_texto' from ag_config c where barbearia_id = zlb()));
select chk('059 opção recusada no cadastro: sem coluna, tipo errado, já gravada por outra e sem limites',
  zlerro($q$select ag_opcao_nova('zla_nada', 'sim_nao')$q$) like '%não tem a coluna%' and zlerro($q$select ag_opcao_nova('zla_dias', 'texto', p_max => 5)$q$) like '%não serve%'
  and zlerro($q$select ag_opcao_nova('credito_dias', 'numero', 1, 9)$q$) like '%já é gravada%' and zlerro($q$select ag_opcao_nova('zla_dias', 'numero')$q$) like '%ag_opcoes_regra_ck%');
select chk('059 as listas são fechadas para o site',
  not has_table_privilege('anon', 'ag_acoes', 'select') and not has_table_privilege('anon', 'ag_opcoes', 'select') and not has_table_privilege('authenticated', 'ag_acoes', 'insert')
  and (select bool_and(relrowsecurity) from pg_class where relname in ('ag_acoes', 'ag_opcoes'))
  and not has_function_privilege('anon', 'ag_acao_rodar(uuid,text,jsonb)', 'execute') and not has_function_privilege('anon', 'ag_opcoes_gravar(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_acao_nova(text,text,text[],text,text,text)', 'execute'));

-- limpeza: nada de mentira fica
delete from ag_acoes where acao like 'zla%'; delete from ag_opcoes where campo like 'zla%';
delete from ag_agendamentos where id in (select id from zlag);
alter table ag_config drop column zla_liga, drop column zla_dias, drop column zla_modo, drop column zla_texto;
drop function ag_x_zla_eco(uuid, jsonb), ag_x_zla_falha(uuid, jsonb), ag_x_zla_com(uuid, jsonb), ag_x_zla_prof(uuid, jsonb), ag_x_zla_dono(uuid, jsonb), ag_x_caixa_zla(uuid, jsonb);
drop function zlpode(text, jsonb, jsonb, int), zlc(), zlcfg(), zlerro(text), zlid(int), zlb();
\pset tuples_only on
select 'FAIL '||label||'  ->  '||coalesce(info, '') from res where not ok order by n;
select count(*) filter (where ok)||' ok / '||count(*) filter (where not ok)||' falhas (ações em lista)' from res;
