\set QUIET on
-- ===== 060: clube em vaga a mais (a pergunta do painel e a marca na comanda) =====
-- Tudo inventado. Usa tt e chk (teste_local.sql). Dia: hoje + 45.
truncate res;
create or replace function cvb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create temp table cvx as select ag_hoje() + 45 as dia,
  (select id from ag_barbeiros where barbearia_id = cvb() and ativo order by ordem, nome limit 1) as p1,
  (select id from ag_barbeiros where barbearia_id = cvb() and ativo order by ordem, nome offset 1 limit 1) as p2,
  (select id from ag_servicos where barbearia_id = cvb() and ativo and is_clube order by ordem, nome limit 1) as sc,
  (select id from ag_servicos where barbearia_id = cvb() and ativo and not is_clube and not is_adicional order by ordem, nome limit 1) as sa;
delete from ag_vagas where data in (select dia from cvx union select dia + 7 from cvx union select dia + 14 from cvx);
create temp table cvr(k text primary key, v jsonb);
insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, status, desde)
  values (cvb(), 'Clube Vaga Teste', '11900006001', ag_chave('11900006001'), 'ativo', ag_hoje());
insert into cvr select 'vaga', tt('vaga_salvar', jsonb_build_object('barbeiro_id', p1, 'data', dia, 'inicio', '05:00', 'fim', '06:00', 'visivel', 'avulso')) from cvx;
insert into cvr select 'vaga2', tt('vaga_salvar', jsonb_build_object('barbeiro_id', p1, 'data', dia + 7, 'inicio', '05:00', 'fim', '06:00', 'visivel', 'avulso')) from cvx;
create or replace function cvver(d jsonb) returns jsonb language sql as $$ select tt('clube_vaga_ver', d) $$;
create or replace function cvd(p_s text, p_ini text, p_x jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('barbeiro_id', p1, 'data', dia, 'inicio', p_ini, 'servicos', jsonb_build_array(case p_s when 'c' then sc else sa end),
    'cliente_nome', 'Clube Vaga Teste', 'cliente_telefone', '11900006001', 'atraso_ok', true, 'forcar', true) || p_x from cvx $$;
create or replace function cvag(p text) returns ag_agendamentos language sql as $$
  select a from ag_agendamentos a where id = (select (v->'criados'->0->>'id')::uuid from cvr where k = p) $$;

select chk('060 pergunta: clube na vaga sim, avulso não, clube fora da vaga não',
  (cvver(cvd('c', '05:00'))->>'perguntar')::boolean and not (cvver(cvd('a', '05:00'))->>'perguntar')::boolean
  and not (cvver(cvd('c', '10:00'))->>'perguntar')::boolean and cvver(cvd('c', '05:00'))->'vagas'->0->>'inicio' = '05:00', cvver(cvd('c', '05:00')));
select chk('060 pergunta: encostar na vaga não conta; entrar um pedaço conta',
  not (cvver(cvd('c', '06:00'))->>'perguntar')::boolean and (cvver(cvd('c', '05:55'))->>'perguntar')::boolean);
select chk('060 pergunta: horário que repete olha todas as datas',
  jsonb_array_length(cvver(cvd('c', '05:00', '{"repetir_semanas":1,"repetir_vezes":3}'))->'vagas') = 2);
select chk('060 pergunta: sem dados ou id que não existe',
  not (cvver('{}')->>'perguntar')::boolean and cvver(jsonb_build_object('id', gen_random_uuid()))->>'motivo' = 'nao_encontrado');

insert into cvr select 'c', tt('agendar', cvd('c', '05:00', '{"encaixe":true}'));
insert into cvr select 'a', tt('agendar', cvd('a', '05:30', '{"encaixe":true,"cliente_telefone":"11900006002","cliente_nome":"Avulso Vaga"}'));
insert into cvr select 'f', tt('agendar', cvd('c', '10:00', '{"encaixe":true}'));
select chk('060 marca: clube na vaga fica sinalizado; avulso na vaga e clube fora da vaga não',
  (cvag('c')).clube_vaga and not (cvag('a')).clube_vaga and (cvag('a')).id is not null and not (cvag('f')).clube_vaga and (cvag('f')).id is not null,
  (select jsonb_object_agg(k, v) from cvr));
select chk('060 a agenda do dia leva a marca', (select (x->>'clube_vaga')::boolean from cvx, jsonb_array_elements(tt('dia', jsonb_build_object('data', dia))->'agendamentos') x
  where x->>'id' = (cvag('c')).id::text));
select chk('060 já sinalizado no mesmo lugar: não pergunta de novo', not (cvver(jsonb_build_object('id', (cvag('c')).id))->>'perguntar')::boolean);
select chk('060 remarcar o de fora para a vaga pergunta', (select (cvver(jsonb_build_object('id', (cvag('f')).id, 'data', dia + 7, 'inicio', '05:15'))->>'perguntar')::boolean from cvx));
insert into cvr select 'rem1', tt('remarcar', jsonb_build_object('id', (cvag('f')).id, 'data', dia + 7, 'inicio', '05:15', 'encaixe', true)) from cvx;
select chk('060 remarcado para a vaga: fica sinalizado', (cvag('f')).clube_vaga, (select v from cvr where k = 'rem1'));
insert into cvr select 'rem2', tt('remarcar', jsonb_build_object('id', (cvag('f')).id, 'data', dia + 7, 'inicio', '11:00', 'encaixe', true)) from cvx;
select chk('060 remarcado para fora da vaga: a marca sai', not (cvag('f')).clube_vaga);

select chk('060 trocar o avulso por serviço do clube pergunta', (select (cvver(jsonb_build_object('id', (cvag('a')).id, 'servicos', jsonb_build_array(sc)))->>'perguntar')::boolean from cvx));
insert into cvr select 'apaga', tt('vaga_apagar', jsonb_build_object('id', v->>'id')) from cvr where k = 'vaga';
update ag_agendamentos set fim = fim + interval '5 minutes' where id = (cvag('c')).id;
select chk('060 vaga apagada e tempo mudado: a comanda continua sinalizada', (cvag('c')).clube_vaga);
insert into cvr select 'troca', tt('comanda_salvar', jsonb_build_object('id', (cvag('c')).id, 'servicos', jsonb_build_array(sa), 'encaixe', true)) from cvx;
select chk('060 deixou de ser clube: a marca sai', not (cvag('c')).clube_vaga and not (cvag('c')).is_clube, (select v from cvr where k = 'troca'));

insert into cvr values ('off', tt('config_salvar', '{"clube_vaga_perguntar":false}'));
select chk('060 opção desligada: não pergunta', (select v->>'ok' from cvr where k = 'off') = 'true'
  and (select not (cvver(cvd('c', '05:00') || jsonb_build_object('data', dia + 7))->>'perguntar')::boolean from cvx));
insert into cvr values ('on', tt('config_salvar', '{"clube_vaga_perguntar":true}'));
select chk('060 opção ligada de novo: pergunta', (select (cvver(cvd('c', '05:00') || jsonb_build_object('data', dia + 7))->>'perguntar')::boolean from cvx));
select chk('060 acesso: quem agenda pode, quem só vê o caixa não; e a função fica fechada para o site',
  ag_adm_permite(cvb(), jsonb_build_object('papel', 'equipe', 'barbeiro_id', (select p1 from cvx), 'perms', '{"agendar":true}'::jsonb), 'clube_vaga_ver', '{}')
  and not ag_adm_permite(cvb(), jsonb_build_object('papel', 'equipe', 'barbeiro_id', (select p1 from cvx), 'perms', '{"caixa":true}'::jsonb), 'clube_vaga_ver', '{}')
  and not has_function_privilege('anon', 'ag_x_clube_vaga_ver(uuid,jsonb)', 'execute') and not has_function_privilege('anon', 'ag_tg_clube_vaga()', 'execute'));

delete from ag_agendamentos where cliente_chave in (ag_chave('11900006001'), ag_chave('11900006002'));
delete from ag_vagas where data in (select dia + 7 from cvx);
delete from ag_assinantes where telefone_chave = ag_chave('11900006001');
drop function cvver(jsonb), cvd(text, text, jsonb), cvag(text), cvb();
\pset tuples_only on
select 'FAIL '||label||'  ->  '||coalesce(info, '') from res where not ok order by n;
select count(*) filter (where ok)||' ok / '||count(*) filter (where not ok)||' falhas (clube em vaga a mais)' from res;
