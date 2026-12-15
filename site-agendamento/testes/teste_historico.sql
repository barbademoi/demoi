\set QUIET on
-- ===== histórico do cliente: faltas, cancelamentos, remarcações (migração 009) =====
-- Roda numa barbearia de TESTE separada (só no banco local). Datas relativas a hoje.
-- Cada passo é uma transação separada, como no painel de verdade.
truncate res;
create or replace function t3(acao text, d jsonb default '{}') returns jsonb language sql as
$$ select ag_adm('41570000-0000-4000-8000-000000000009'::uuid, 'TROQUE-ESTA-SENHA', acao, d) $$;

insert into ag_admin(barbearia_id, pin_hash)
values ('41570000-0000-4000-8000-000000000009', extensions.crypt('TROQUE-ESTA-SENHA', extensions.gen_salt('bf')))
on conflict (barbearia_id) do nothing;
insert into ag_config(barbearia_id) values ('41570000-0000-4000-8000-000000000009') on conflict do nothing;
insert into ag_barbeiros(barbearia_id, nome, ordem) values
  ('41570000-0000-4000-8000-000000000009', 'Hist Um', 1), ('41570000-0000-4000-8000-000000000009', 'Hist Dois', 2);
insert into ag_servicos(barbearia_id, nome, duracao_min, preco)
values ('41570000-0000-4000-8000-000000000009', 'Corte Hist', 30, 40);

create or replace function hb(n text) returns uuid language sql as
$$ select id from ag_barbeiros where barbearia_id = '41570000-0000-4000-8000-000000000009' and nome = n $$;
create or replace function hs() returns uuid language sql as
$$ select id from ag_servicos where barbearia_id = '41570000-0000-4000-8000-000000000009' and nome = 'Corte Hist' $$;
-- marca um horário (encaixe: não depende do horário de trabalho do profissional de teste)
create or replace function hag(p_dia date, p_hora text, p_tel text, p_barb text default 'Hist Um', p_rep int default 0, p_vezes int default 1)
returns uuid language sql as
$$ select (t3('agendar', jsonb_build_object('barbeiro_id',hb(p_barb),'data',p_dia,'inicio',p_hora,'servicos',jsonb_build_array(hs()),
     'cliente_nome','Cliente Hist','cliente_telefone',p_tel,'encaixe',true,'repetir_semanas',p_rep,'repetir_vezes',p_vezes))->'criados'->0->>'id')::uuid $$;
create or replace function hst(p_id uuid, p_st text, p_por text default null, p_serie boolean default false) returns jsonb language sql as
$$ select t3('status', jsonb_build_object('id',p_id,'status',p_st,'por',p_por,'serie',p_serie)) $$;
create or replace function hcont(p_tel text) returns jsonb language sql as
$$ select t3('cliente', jsonb_build_object('chave', ag_chave(p_tel)))->'contagem' $$;
create temp table hv(k text primary key, id uuid);

-- 1) cancelamento pelo cliente: grava quando e por quem
insert into hv values ('c1', hag(ag_hoje() + 10, '10:00', '11900000071'));
select chk('hist: agendou', (select id from hv where k='c1') is not null);
select chk('hist: cliente desmarcou', (hst((select id from hv where k='c1'), 'cancelado', 'cliente')->>'ok')::boolean);
select chk('hist: guardou quando e por quem', cancelado_em is not null and cancelado_por = 'cliente', to_jsonb(g))
  from ag_agendamentos g where id = (select id from hv where k='c1');
select chk('hist: devolve o id para o "Desfazer"', (hst((select id from hv where k='c1'), 'cancelado', 'cliente')->'ids'->>0)::uuid = (select id from hv where k='c1'));
select chk('hist: cancelamento conta 1, longe do horário', (c->>'cancelamentos')::int = 1 and (c->>'em_cima_da_hora')::int = 0
  and (c->>'cancelados_barbearia')::int = 0, c) from (select hcont('11900000071') c) x;

-- 2) desfazer: volta para agendado e limpa o registro do cancelamento
select chk('hist: desfazer (voltar para agendado)', (hst((select id from hv where k='c1'), 'confirmado')->>'ok')::boolean);
select chk('hist: desfazer limpa quando e por quem', cancelado_em is null and cancelado_por is null and status = 'confirmado', to_jsonb(g))
  from ag_agendamentos g where id = (select id from hv where k='c1');
select chk('hist: depois de desfazer, 0 cancelamentos e 1 agendado', (c->>'cancelamentos')::int = 0 and (c->>'agendados')::int = 1, c)
  from (select hcont('11900000071') c) x;

-- 3) cancelamento pela barbearia não conta contra o cliente
select chk('hist: barbearia cancelou', (hst((select id from hv where k='c1'), 'cancelado', 'barbearia')->>'ok')::boolean);
select chk('hist: pela barbearia fica separado', (c->>'cancelamentos')::int = 0 and (c->>'cancelados_barbearia')::int = 1, c)
  from (select hcont('11900000071') c) x;
update ag_agendamentos set cancelado_em = ((data + inicio) at time zone 'America/Sao_Paulo') + interval '5 minutes'
 where id = (select id from hv where k='c1');
select chk('hist: cancelamento da barbearia nunca aparece como "em cima da hora"',
  exists(select 1 from jsonb_array_elements(t3('cliente', jsonb_build_object('chave', ag_chave('11900000071')))->'historico') e
          where (e->>'id')::uuid = (select id from hv where k='c1') and e->>'cancelado_por' = 'barbearia' and not (e->>'em_cima')::boolean)
  and (hcont('11900000071')->>'em_cima_da_hora')::int = 0);

-- 4) em cima da hora (limite padrão 120 min). A hora do cancelamento é ajustada
--    direto na tabela para o teste não depender da hora em que roda.
insert into hv values ('c2', hag(ag_hoje() + 2, '10:00', '11900000071', 'Hist Dois'));
select chk('hist: marcou outro horário', (select id from hv where k='c2') is not null);
select chk('hist: cliente desmarcou de novo', (hst((select id from hv where k='c2'), 'cancelado', 'cliente')->>'ok')::boolean);
update ag_agendamentos set cancelado_em = ((data + inicio) at time zone 'America/Sao_Paulo') - interval '1 hour'
 where id = (select id from hv where k='c2');
select chk('hist: 1h antes conta como em cima da hora', (c->>'cancelamentos')::int = 1 and (c->>'em_cima_da_hora')::int = 1 and (c->>'em_cima_min')::int = 120, c)
  from (select hcont('11900000071') c) x;
select chk('hist: o histórico marca "em cima da hora" e quem cancelou',
  exists(select 1 from jsonb_array_elements(t3('cliente', jsonb_build_object('chave', ag_chave('11900000071')))->'historico') e
          where (e->>'id')::uuid = (select id from hv where k='c2') and (e->>'em_cima')::boolean and e->>'cancelado_por' = 'cliente'));
select chk('hist: config salva o limite de 30 min', (t3('config_salvar', '{"cancel_em_cima_min":30}')->>'ok')::boolean);
select chk('hist: o limite ficou em 30 min', (select cancel_em_cima_min from ag_config where barbearia_id = '41570000-0000-4000-8000-000000000009') = 30);
select chk('hist: com 30 min, 1h antes já não é em cima da hora', (c->>'em_cima_da_hora')::int = 0 and (c->>'em_cima_min')::int = 30, c)
  from (select hcont('11900000071') c) x;
update ag_agendamentos set cancelado_em = ((data + inicio) at time zone 'America/Sao_Paulo') + interval '5 minutes'
 where id = (select id from hv where k='c2');
select chk('hist: cancelar depois do horário é sempre em cima da hora', (hcont('11900000071')->>'em_cima_da_hora')::int = 1);
select chk('hist: config com número negativo salva', (t3('config_salvar', '{"cancel_em_cima_min":-5}')->>'ok')::boolean);
select chk('hist: negativo vira 0', (select cancel_em_cima_min from ag_config where barbearia_id = '41570000-0000-4000-8000-000000000009') = 0);
select chk('hist: config volta para 120', (t3('config_salvar', '{"cancel_em_cima_min":120}')->>'ok')::boolean);
select chk('hist: salvar outra config', (t3('config_salvar', '{"fila_limite_dia":4}')->>'ok')::boolean);
select chk('hist: ... não mexe no limite', (select cancel_em_cima_min from ag_config where barbearia_id = '41570000-0000-4000-8000-000000000009') = 120);

-- 5) falta
insert into hv values ('f1', hag(ag_hoje() - 3, '09:00', '11900000071'));
select chk('hist: marcou falta', (hst((select id from hv where k='f1'), 'nao_compareceu')->>'ok')::boolean);
select chk('hist: 1 falta com a data', (c->>'faltas')::int = 1 and (c->>'ultima_falta')::date = ag_hoje() - 3, c)
  from (select hcont('11900000071') c) x;

-- 6) remarcar conta; mudar só o status não conta
insert into hv values ('r1', hag(ag_hoje() + 12, '14:00', '11900000072'));
select chk('hist: remarcar hora ok', (t3('remarcar', jsonb_build_object('id',(select id from hv where k='r1'),'inicio','15:00','encaixe',true))->>'ok')::boolean);
select chk('hist: remarcar para outro profissional ok', (t3('remarcar', jsonb_build_object('id',(select id from hv where k='r1'),'barbeiro_id',hb('Hist Dois'),'inicio','15:00','encaixe',true))->>'ok')::boolean);
select chk('hist: 2 remarcações', remarcacoes = 2, to_jsonb(g)) from ag_agendamentos g where id = (select id from hv where k='r1');
select chk('hist: falta não conta como remarcação', (hst((select id from hv where k='r1'), 'nao_compareceu')->>'ok')::boolean
  and (select remarcacoes from ag_agendamentos where id = (select id from hv where k='r1')) = 2);
select chk('hist: contagem de remarcações', (c->>'remarcacoes')::int = 2 and (c->>'faltas')::int = 1, c)
  from (select hcont('11900000072') c) x;

-- 7) série recorrente cancelada de uma vez conta 1
insert into hv values ('s1', hag(ag_hoje() + 7, '16:00', '11900000073', 'Hist Um', 1, 3));
select chk('hist: série de 3 criada', (select count(*) from ag_agendamentos where cliente_chave = ag_chave('11900000073')) = 3);
select chk('hist: cancelar a série (cliente)', (r->>'alterados')::int = 3 and jsonb_array_length(r->'ids') = 3, r)
  from (select hst((select id from hv where k='s1'), 'cancelado', 'cliente', true) r) x;
select chk('hist: série inteira conta 1 cancelamento', (c->>'cancelamentos')::int = 1, c) from (select hcont('11900000073') c) x;
select chk('hist: a série guardou quem cancelou', (select count(*) from ag_agendamentos where cliente_chave = ag_chave('11900000073')
  and status = 'cancelado' and cancelado_por = 'cliente' and cancelado_em is not null) = 3);
select chk('hist: desfazer a série pelos ids', (select bool_and((hst(i::uuid, 'confirmado')->>'ok')::boolean)
  from jsonb_array_elements_text((select jsonb_agg(id) from ag_agendamentos where cliente_chave = ag_chave('11900000073'))) i));
select chk('hist: série de volta, 0 cancelamentos', (c->>'cancelamentos')::int = 0 and (c->>'agendados')::int = 3, c)
  from (select hcont('11900000073') c) x;

-- 8) lista de clientes e busca mostram faltas e cancelamentos
select chk('hist: lista de clientes traz faltas e cancelamentos', (i->>'faltas')::int = 1 and (i->>'cancelamentos')::int = 1, i)
  from (select t3('clientes', '{"busca":"11900000071"}')->'itens'->0 i) x;
select chk('hist: cliente sem nada vem com 0', (i->>'faltas')::int = 0 and (i->>'cancelamentos')::int = 0, i)
  from (select t3('clientes', '{"busca":"11900000073"}')->'itens'->0 i) x;

-- 9) "por" inválido vira não informado (conta como cliente); sem "por" mantém o que já tinha
insert into hv values ('p1', hag(ag_hoje() + 20, '11:00', '11900000074'));
select chk('hist: "por" inválido não quebra', (hst((select id from hv where k='p1'), 'cancelado', 'xyz')->>'ok')::boolean
  and (select cancelado_por from ag_agendamentos where id = (select id from hv where k='p1')) is null);
select chk('hist: não informado conta como do cliente', (hcont('11900000074')->>'cancelamentos')::int = 1);
do $$ begin
  update ag_agendamentos set cancelado_por = 'xyz' where id = (select id from hv where k='p1');
  perform chk('hist: a tabela recusa valor estranho em "quem cancelou"', false);
exception when check_violation then
  perform chk('hist: a tabela recusa valor estranho em "quem cancelou"', true);
end $$;

-- 10) segurança
select chk('hist: público não chama as funções novas', not has_function_privilege('anon','ag_cli_ref(uuid,uuid,timestamptz)','execute')
  and not has_function_privilege('anon','ag_cli_em_cima(date,time,timestamptz,integer)','execute')
  and not has_function_privilege('authenticated','ag_ag_hist()','execute')
  and not has_function_privilege('anon','ag_x_status(uuid,jsonb)','execute')
  and not has_function_privilege('anon','ag_x_cliente(uuid,jsonb)','execute'));
select chk('hist: painel continua pedindo a senha', ag_adm('41570000-0000-4000-8000-000000000009','errada','cliente','{"chave":"11900000071"}')->>'motivo' = 'senha');
select chk('hist: outra barbearia não vê a ficha', t3('cliente', jsonb_build_object('chave', ag_chave('11900000071'))) ->> 'ok' = 'true'
  and ag_adm('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7','TROQUE-ESTA-SENHA','cliente',jsonb_build_object('chave', ag_chave('11900000071')))->>'motivo' = 'nao_encontrado');

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
