\set QUIET on
-- ===== 063: relatório completo =====
-- Tudo de mentira, em março e abril/2015 (terça 07/04 a sexta 10/04), numa barbearia só deste teste. Contas feitas à mão.
truncate res;
create or replace function zrb() returns uuid language sql immutable as $$ select '63636363-0000-0000-0000-000000000063'::uuid $$;
insert into ag_config(barbearia_id, fechamento) values (zrb(), '19:00');
insert into ag_barbeiros(id, barbearia_id, nome, ordem) values ('63636363-0000-0000-0000-0000000000a1', zrb(), 'Rela', 1), ('63636363-0000-0000-0000-0000000000a2', zrb(), 'Relb', 2);
insert into ag_horarios(barbeiro_id, dow, inicio, fim) select b.id, w, h.i, h.f from ag_barbeiros b, generate_series(2, 5) w, (values ('09:00'::time, '12:00'::time), ('13:00', '19:30')) h(i, f) where b.barbearia_id = zrb();
create or replace function zrag(p_b int, p_n text, p_t text, p_d date, p_i time, p_min int, p_v numeric, p_cl boolean default false, p_st text default 'concluido', p_por text default null, p_ad numeric default null)
returns uuid language plpgsql as $$ declare a uuid; begin
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, is_clube, status, origem, cancelado_por)
  values (zrb(), ('63636363-0000-0000-0000-0000000000a' || p_b)::uuid, p_n, p_t, case when p_t = '' then 'as:' || ag_imp_norm(p_n) else ag_chave(p_t) end, p_d, p_i, p_i + p_min * interval '1 min', p_min, p_cl, p_st, 'painel', p_por) returning id into a;
  insert into ag_agendamento_servicos(agendamento_id, nome, duracao_min, preco, tipo, is_clube, valor_final) values (a, 'Corte', p_min, p_v, 'principal', p_cl, p_v);
  if p_ad is not null then insert into ag_agendamento_servicos(agendamento_id, nome, duracao_min, preco, tipo, is_clube, valor_final) values (a, 'Extra', 0, p_ad, 'adicional', false, p_ad); end if;
  return a; end $$;
insert into ag_clientes(barbearia_id, nome, telefone, chave, ultimo_as) values (zrb(), 'Ana Rel', '35999630001', ag_chave('35999630001'), null), (zrb(), 'Beto Rel', '35999630002', ag_chave('35999630002'), null),
  (zrb(), 'Caio Rel', '35999630003', ag_chave('35999630003'), '2015-04-08'), (zrb(), 'Caio Rel', '35999630004', ag_chave('35999630004'), '2015-01-01'), (zrb(), 'Duda Rel', '35999630005', ag_chave('35999630005'), null), (zrb(), 'Duda Rel', '35999630006', ag_chave('35999630006'), null);
-- antes: em fevereiro/março (histórico)
select zrag(1, 'Ana Rel', '', '2015-02-10', '09:00', 30, 40) \g /dev/null
select zrag(1, 'Ana Rel', '35999630001', '2015-03-10', '09:00', 30, 40) \g /dev/null
select zrag(1, 'Beto Rel', '35999630002', '2015-03-03', '10:00', 30, 40) \g /dev/null
select zrag(2, 'Caio Rel', '', '2015-03-04', '10:00', 30, 40) \g /dev/null
select zrag(2, 'Joao', '', '2015-03-04', '11:00', 30, 40) \g /dev/null
-- período 07 a 10/04: Rela faz 3 na terça; Relb 1 na quarta e 1 encaixe às 19:00 (fora do horário: fecha às 19)
select zrag(1, 'Ana Rel', '35999630001', '2015-04-07', '09:00', 60, 50, p_ad => 10) \g /dev/null
select zrag(1, 'Ana Rel', '35999630001', '2015-04-07', '13:00', 30, 40) \g /dev/null
select zrag(1, 'Novo Rel', '35999630009', '2015-04-07', '14:00', 30, 0, true) \g /dev/null
select zrag(2, 'Caio Rel', '', '2015-04-08', '09:00', 30, 40) \g /dev/null
select zrag(2, 'Duda Rel', '', '2015-04-08', '19:00', 60, 60) \g /dev/null
-- falta, desmarcado pelo cliente (um com a vaga reaproveitada) e tirado pela barbearia (não conta)
select zrag(1, 'Beto Rel', '35999630002', '2015-04-07', '15:00', 30, 45, p_st => 'nao_compareceu') \g /dev/null
select zrag(1, 'Beto Rel', '35999630002', '2015-04-07', '13:00', 30, 45, p_st => 'cancelado', p_por => 'cliente') \g /dev/null
select zrag(2, 'Beto Rel', '35999630002', '2015-04-08', '16:00', 30, 45, p_st => 'cancelado', p_por => 'barbearia') \g /dev/null
insert into ag_vendas_produtos(barbearia_id, agendamento_id, barbeiro_id, data, nome, qtd, preco_unit, total, valor_final)
  select zrb(), id, barbeiro_id, data, 'Pomada', 1, 30, 30, 30 from ag_agendamentos where barbearia_id = zrb() and data = '2015-04-08' and cliente_nome = 'Caio Rel';
-- terça da Rela: 9:00 às 12:00 e 13:00 às 19:00 = 540 min, menos 60 bloqueados, mais 60 de vaga no almoço
insert into ag_bloqueios(barbearia_id, barbeiro_id, data, inicio, fim) values (zrb(), null, '2015-04-07', '18:00', '19:00');
insert into ag_vagas(barbearia_id, barbeiro_id, data, inicio, fim, visivel) values (zrb(), '63636363-0000-0000-0000-0000000000a1', '2015-04-07', '12:00', '13:00', 'avulso');
create temp table zr as select ag_x_relatorio_mais(zrb(), '{"de":"2015-04-07","ate":"2015-04-10","clube_recebido":"100"}') r;
create or replace function zg(k text) returns numeric language sql as $$ select (r->'geral'->>k)::numeric from zr $$;
create or replace function zb(n text, k text) returns numeric language sql as $$ select (e->>k)::numeric from zr, jsonb_array_elements(r->'barbeiros') e where e->>'nome' = n $$;

select chk('063 pessoa: nome único vira o telefone; repetido vale quem ainda vinha; dúvida fica só pelo nome',
  (select jsonb_object_agg(nome || data, pk || solto || sabe) from ag_rel_visitas(zrb(), '2015-04-10') where nome in ('Caio Rel', 'Duda Rel', 'Joao') or data = '2015-02-10')
  = '{"Ana Rel2015-02-10":"3599630001falsetrue","Caio Rel2015-03-04":"3599630003falsetrue","Caio Rel2015-04-08":"3599630003falsetrue","Duda Rel2015-04-08":"as:duda reltruetrue","Joao2015-03-04":"as:joaotruefalse"}',
  (select jsonb_object_agg(nome || data, pk || solto || sabe) from ag_rel_visitas(zrb(), '2015-04-10') where nome in ('Caio Rel', 'Duda Rel', 'Joao') or data = '2015-02-10'));
-- bruto 200 serviços + 30 produto + 100 clube = 330, 5 atendimentos, 4 clientes; avulsos: 230 em 4 comandas de 3 clientes
select chk('063 ticket médio da casa: por atendimento e por cliente, com tudo e só avulsos',
  zg('atendimentos') = 5 and zg('clientes') = 4 and zg('bruto') = 330 and zg('ticket_atend') = 66 and zg('ticket_cliente') = 82.5
  and zg('av_atend') = 4 and zg('av_clientes') = 3 and zg('av_ticket_atend') = 57.5 and zg('av_ticket_cliente') = 76.67, (select r->'geral' from zr));
select chk('063 ticket médio por profissional',
  zb('Rela', 'av_ticket_atend') = 50 and zb('Rela', 'av_ticket_cliente') = 100 and zb('Rela', 'ticket_atend') = 66.67 and zb('Rela', 'ticket_cliente') = 100
  and zb('Relb', 'av_ticket_atend') = 65 and zb('Relb', 'ticket_cliente') = 65, (select r->'barbeiros' from zr));
-- Rela: 120 de 540 min. Relb: 90 de 540 + 60 do encaixe = 600. Casa: 210 de 1140
select chk('063 ocupação: bloqueio sai, vaga a mais entra, encaixe fora do horário entra nos dois lados, dia sem atendimento não conta',
  zb('Rela', 'aberto_min') = 540 and zb('Rela', 'ocup_pct') = 22.2 and zb('Relb', 'aberto_min') = 600 and zb('Relb', 'ocup_pct') = 15 and zg('ocup_pct') = 18.4 and zg('dias') = 2,
  jsonb_build_object('a', zb('Rela', 'aberto_min'), 'b', zb('Relb', 'aberto_min'), 'g', zg('ocup_pct')));
-- horas: 3,5 h no total; 330/3,5; clube 100 em meia hora; avulso 230 em 3 h
select chk('063 ganho por hora e clube x avulso', zg('por_hora') = 94.29 and zg('hora_clube') = 200 and zg('hora_avulso') = 76.67 and zg('clube_pct') = 14.3 and zg('clube_clientes') = 1
  and zb('Relb', 'por_hora') = 86.67, (select r->'geral' from zr));
select chk('063 extras: produto ou serviço adicional', zg('extras') = 2 and zg('extras_pct') = 40 and zg('com_produto') = 1 and zg('com_adicional') = 1 and zb('Relb', 'extras_pct') = 50);
-- Novo Rel é novo; Duda (só o nome) nunca veio: nova; Ana e Caio já tinham vindo
select chk('063 novos e que voltaram', zg('novos') = 2 and zg('voltaram') = 2 and zb('Rela', 'novos') = 1 and zb('Rela', 'voltaram') = 1, (select r->'geral' from zr));
-- retorno (45 dias): janela de 21/02 a 24/02, sem ninguém. Em abril inteiro: 15/02 a 16/03 → Ana e Caio voltaram, Beto não; João não dá para seguir
select chk('063 retorno: só quem já teve os dias para voltar', zg('retorno_base') = 0
  and (select (r->'geral'->>'retorno_base')::int = 3 and (r->'geral'->>'retorno_ok')::int = 2 and (r->'geral'->>'retorno_pct')::numeric = 66.7
         and (select (e->>'retorno_pct')::numeric = 50 from jsonb_array_elements(r->'barbeiros') e where e->>'nome' = 'Rela') from (select ag_x_relatorio_mais(zrb(), '{"de":"2015-04-01","ate":"2015-04-30"}') r) x),
  (select ag_x_relatorio_mais(zrb(), '{"de":"2015-04-01","ate":"2015-04-30"}')->'geral'));
select chk('063 sem histórico antes do período, novos e retorno ficam em branco',
  (select r->'geral'->'novos' = 'null' and r->'geral'->'retorno_pct' = 'null' and r->'anterior' = 'null' from (select ag_x_relatorio_mais(zrb(), '{"de":"2015-02-10","ate":"2015-02-20"}') r) x));
-- 7 marcados (5 feitos, 1 falta, 1 desmarcado pelo cliente); perda só da falta: a outra hora foi reaproveitada
select chk('063 faltas e desmarcados: vaga reaproveitada não é perda e o que a barbearia tirou não conta',
  zg('marcados') = 7 and zg('faltas') = 1 and zg('desmarcados') = 1 and zg('perda') = 45 and zg('faltas_pct') = 14.3 and zb('Relb', 'marcados') = 2, (select r->'geral' from zr));
select chk('063 mapa: terça às 9h cheia (60 de 60), às 14h metade, às 18h bloqueada não aparece',
  (select jsonb_agg(e->'pct' order by e->>'hora') from zr, jsonb_array_elements(r->'mapa') e where e->>'dow' = '2' and (e->>'hora')::int in (9, 14)) = '[50, 100]'
  and not exists(select 1 from zr, jsonb_array_elements(r->'mapa') e where e->>'dow' = '2' and e->>'hora' = '18'), (select r->'mapa' from zr));
select chk('063 dia a dia: soma o mesmo que o relatório e tem os dias vazios', (select jsonb_array_length(r->'dias') = 4 and r->'dias'->1 = '{"d":"2015-04-08","s":100,"p":30,"v":25.00,"n":2,"c":0}'
  and r->'dias'->0->>'s' = '100.00' and r->'dias'->0->>'c' = '1' and (r->'dias'->3->>'n')::int = 0 from zr), (select r->'dias' from zr));
select chk('064 dia a dia com o clube: a soma dos dias é o faturamento bruto', (select sum((e->>'s')::numeric + (e->>'p')::numeric + (e->>'v')::numeric) = 330 from zr, jsonb_array_elements(r->'dias') e));
select chk('064 clube no dia do recebimento, sem sobrar centavo', (select ag_rel_dias(zrb(), '2015-04-07', '2015-04-10', 100) #>> '{1,v}') = '25.00'
  and (select sum((e->>'v')::numeric) from jsonb_array_elements(ag_rel_dias(zrb(), '2015-04-07', '2015-04-09', 100)) e) = 100);
select chk('063 comparação: mês inteiro com mês inteiro, mês pela metade com os mesmos dias, semana com a semana antes',
  (select ag_x_relatorio_mais(zrb(), '{"de":"2015-04-01","ate":"2015-04-30"}')->'anterior'->>'ate') = '2015-03-31'
  and (select ag_x_relatorio_mais(zrb(), '{"de":"2015-04-01","ate":"2015-04-10"}')->'anterior'->>'ate') = '2015-03-10'
  and (select ag_x_relatorio_mais(zrb(), '{"de":"2015-03-10","ate":"2015-03-16"}')->'anterior'->>'de') = '2015-03-03'
  and (select (ag_x_relatorio_mais(zrb(), '{"de":"2015-04-01","ate":"2015-04-30"}')->'anterior'->'geral'->>'atendimentos')::int) = 4);
select chk('063 período ao contrário ou grande demais', ag_x_relatorio_mais(zrb(), '{"de":"2015-04-10","ate":"2015-04-01"}')->>'motivo' = 'periodo' and ag_x_relatorio_mais(zrb(), '{"de":"2013-04-10","ate":"2015-04-01"}')->>'motivo' = 'periodo');

-- melhores do período e sumidos (contados a partir de hoje)
insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome) values (zrb(), '2015-04-08', 120, ag_chave('35999630009'), 'Pix');
select chk('064 clube entra inteiro no dia em que foi recebido', (select jsonb_agg((e->>'v')::numeric) from jsonb_array_elements(ag_x_relatorio_mais(zrb(), '{"de":"2015-04-07","ate":"2015-04-10"}')->'dias') e) = '[0, 120.00, 0, 0]',
  ag_x_relatorio_mais(zrb(), '{"de":"2015-04-07","ate":"2015-04-10"}')->'dias');
create temp table zc as select ag_x_relatorio_clientes(zrb(), '{"de":"2015-04-07","ate":"2015-04-10"}') r;
select chk('063 melhores clientes: mensalidade soma e a ordem é pelo gasto',
  (select r->'melhores'->0->>'gasto' = '120.00' and (r->'melhores'->0->>'mensalidades')::numeric = 120 and r->'melhores'->1->>'nome' = 'Ana Rel' and (r->'melhores'->1->>'gasto')::numeric = 100
     and (r->'melhores'->1->>'rv')::int = 1 from zc), (select r->'melhores' from zc));
select zrag(1, x.n, x.t, ag_hoje() - x.d, '09:00', 30, 40) from (values ('Some Rel', '35999630011', 120), ('Some Rel', '35999630011', 90), ('Some Rel', '35999630011', 60),
  ('Marc Rel', '35999630012', 121), ('Marc Rel', '35999630012', 91), ('Marc Rel', '35999630012', 61), ('Lento Rel', '35999630013', 200), ('Lento Rel', '35999630013', 130), ('Lento Rel', '35999630013', 59),
  ('Pouco Rel', '35999630014', 122), ('Pouco Rel', '35999630014', 62)) x(n, t, d) \g /dev/null
select zrag(1, 'Marc Rel', '35999630012', ag_hoje() + 5, '09:00', 30, 40, p_st => 'confirmado') \g /dev/null
select chk('063 sumidos: só quem vinha sempre, parou mais que o normal dele e não tem horário marcado',
  (select ag_x_relatorio_clientes(zrb(), '{}') @> '{"sumidos_total":1,"sumidos":[{"nome":"Some Rel","visitas":3,"dias":60,"media":30}]}'), ag_x_relatorio_clientes(zrb(), '{}')->'sumidos');

-- previsão: aparece só no mês de hoje e nunca é menor que o que já entrou
select chk('063 previsão do mês', (select (p->>'total')::numeric >= (p->>'feito')::numeric + (p->>'marcado')::numeric and p->>'mes' = date_trunc('month', ag_hoje())::date::text
   from (select ag_x_relatorio_mais(zrb(), '{}')->'previsao' p) x) and (select r->'previsao' = 'null' from zr), ag_x_relatorio_mais(zrb(), '{}')->'previsao');
-- acesso e opção
select chk('063 acesso: números pedem Relatórios; nomes e telefones pedem Clientes; o site não chama nada',
  not ag_adm_permite(zrb(), '{"papel":"equipe","perms":{"clientes":true}}', 'relatorio_mais', '{}') and ag_adm_permite(zrb(), '{"papel":"equipe","perms":{"relatorios":true}}', 'relatorio_mais', '{}')
  and not ag_adm_permite(zrb(), '{"papel":"equipe","perms":{"relatorios":true}}', 'relatorio_clientes', '{}')
  and not has_function_privilege('anon', 'ag_x_relatorio_mais(uuid,jsonb)', 'execute') and not has_function_privilege('anon', 'ag_x_relatorio_clientes(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_rel_visitas(uuid,date)', 'execute') and not has_function_privilege('authenticated', 'ag_rel_numeros(uuid,date,date,jsonb,int)', 'execute'));
select chk('063 opção dos dias de retorno: grava, tem limite e muda a conta', tt('config_salvar', '{"rel_retorno_dias":30}')->>'ok' = 'true' and tt('relatorio_mais')->>'retorno_dias' = '30'
  and tt('config_salvar', '{"rel_retorno_dias":5}')->>'ok' is distinct from 'true' and tt('config_salvar', '{"rel_retorno_dias":45}')->>'ok' = 'true', tt('config_salvar', '{"rel_retorno_dias":5}'));

delete from ag_clube_receb where barbearia_id = zrb(); delete from ag_vendas_produtos where barbearia_id = zrb(); delete from ag_agendamentos where barbearia_id = zrb();
delete from ag_vagas where barbearia_id = zrb(); delete from ag_bloqueios where barbearia_id = zrb(); delete from ag_clientes where barbearia_id = zrb(); delete from ag_barbeiros where barbearia_id = zrb(); delete from ag_config where barbearia_id = zrb();
drop function zg(text), zb(text, text), zrag(int, text, text, date, time, int, numeric, boolean, text, text, numeric), zrb();
drop table zr, zc;
select case when not ok then 'FAIL: ' || label || ' → ' || coalesce(info, '') end from res where not ok;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas (063)' from res;
