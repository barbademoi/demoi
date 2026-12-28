\set QUIET on
-- ===== 052: "Trazer tudo" confere com o que já veio =====
-- Mensalidade paga junto da comanda, sinal pago online sem a taxa, comanda que mudou lá, comanda lançada à mão
-- aqui, a que faltava no relatório do mês e o profissional que lá usa só o primeiro nome.
-- Hoje = terça 15/12/2026 ~10h. Clientes de mentira (11) 90000-0537, 0539 e 35 99999-0564, 0565, 0690, 0695 a 0699.
-- Dias usados: quarta 02/12 (relatório) e quinta 03/12/2026. O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table icr(k text primary key, v jsonb);
create or replace function icb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function icn(k0 text, campo text) returns int language sql as $$ select coalesce((v->'cmd'->>campo)::int, 0) from icr where k = k0 $$;
create or replace function icl(k0 text, campo text) returns jsonb language sql as $$ select v->campo from icr where k = k0 $$;
create or replace function icag(p text) returns ag_agendamentos language sql as $$ select * from ag_agendamentos where barbearia_id = icb() and as_id = p $$;
create or replace function icbarb(n text) returns uuid language sql as $$ select id from ag_barbeiros where nome = n and barbearia_id = icb() $$;
create or replace function icpag(p text) returns text language sql as $$
  select coalesce(string_agg(g.forma_nome || '=' || g.valor::numeric(12,2), '+' order by g.forma_nome), '-') from ag_pagamentos g where g.agendamento_id = (icag(p)).id $$;
create or replace function icser(p text) returns text language sql as $$
  select coalesce(string_agg(i.preco::numeric(12,2) || '/' || i.valor_final::numeric(12,2), '+' order by i.preco desc), '-') from ag_agendamento_servicos i where i.agendamento_id = (icag(p)).id $$;
create or replace function iccmd(p_id text, p_dia text, p_hora text, p_prof text, p_nome text, p_tel text, p_serv jsonb, p_prod jsonb, p_pag jsonb, p_extra jsonb default '{}')
returns jsonb language sql as
$$ select jsonb_build_object('id', p_id, 'dia', p_dia, 'hora', p_hora, 'ate', null, 'profissional', p_prof, 'cliente', p_nome, 'telefone', p_tel, 'lida', true,
     'servicos', p_serv, 'produtos', p_prod, 'pagamentos', p_pag, 'sinal', 0, 'assinaturas', 0, 'obs', '') || p_extra $$;
create temp table icarq(n int, c jsonb);
insert into icarq values
 -- mensalidade paga junto: sozinha, com adicional num pagamento só e em pagamentos separados
 (1, iccmd('IC1', '2026-12-03', '09:00', 'Saulo', 'Teste Um', '35999990564', '[{"nome":"CABELO CLUBE","valor":0}]', '[]', '[{"forma":"Dinheiro","valor":79.9}]', '{"assinaturas":1}')),
 (2, iccmd('IC2', '2026-12-03', '10:00', 'Saulo', 'Teste Dois', '35999990565', '[{"nome":"CABELO CLUBE","valor":0},{"nome":"Barba","valor":27}]', '[]', '[{"forma":"Pix","valor":106.9}]', '{"assinaturas":1}')),
 (3, iccmd('IC3', '2026-12-03', '11:00', 'Saulo', 'Teste Tres', '35999990690', '[{"nome":"Barba","valor":38}]', '[]', '[{"forma":"Pix","valor":38},{"forma":"Dinheiro","valor":129.9}]', '{"assinaturas":1}')),
 -- pago a mais sem mensalidade: continua entrando a linha "Diferença"
 (4, iccmd('IC4', '2026-12-03', '12:00', 'Saulo', 'Teste Quatro', '35999990695', '[{"nome":"Barba","valor":38}]', '[]', '[{"forma":"Dinheiro","valor":45}]')),
 -- sinal online: cobre tudo; cobre uma parte; menor do que falta (é desconto de verdade)
 (5, iccmd('IC5', '2026-12-03', '13:00', 'Saulo', 'Teste Cinco', '35999990696', '[{"nome":"Barba","valor":43}]', '[]', '[]', '{"sinal":42.57}')),
 (6, iccmd('IC6', '2026-12-03', '14:00', 'Saulo', 'Teste Seis', '35999990697', '[{"nome":"Barba","valor":60},{"nome":"CORTE DE CABELO","valor":10}]', '[]', '[{"forma":"Pix","valor":10}]', '{"sinal":59.4}')),
 (7, iccmd('IC7', '2026-12-03', '15:00', 'Saulo', 'Teste Sete', '35999990698', '[{"nome":"Barba","valor":60}]', '[]', '[{"forma":"Pix","valor":20}]', '{"sinal":20}')),
 -- produto com 2 unidades (valor da unidade) e sinal
 (8, iccmd('IC8', '2026-12-03', '16:00', 'Saulo', 'Teste Oito', '35999990699', '[{"nome":"Barba","valor":38}]', '[{"nome":"pomada","qtd":2,"valor":30}]', '[{"forma":"Pix","valor":60}]', '{"sinal":37.62}')),
 -- lançadas à mão aqui: outra hora e sem telefone; mesmo telefone e valor diferente; nome parecido 2 h depois (é outra)
 (9, iccmd('IC9', '2026-12-03', '09:15', 'Rangel', 'José da Silva', '1190000-0537', '[{"nome":"Barba","valor":38}]', '[]', '[{"forma":"Pix","valor":38}]')),
 (10, iccmd('IC10', '2026-12-03', '10:30', 'Rangel', 'Maria Teste', '1190000-0539', '[{"nome":"Barba","valor":38}]', '[]', '[{"forma":"Pix","valor":38}]')),
 (11, iccmd('IC11', '2026-12-03', '14:00', 'Rangel', 'José da Silva', '1190000-0537', '[{"nome":"Barba","valor":38}]', '[]', '[{"forma":"Pix","valor":38}]')),
 -- dia do relatório: mesma hora (não entra), mesmo nome em outra hora (não entra) e a que faltava (entra)
 (12, iccmd('IC12', '2026-12-02', '09:00', 'Saulo', 'Outro Nome', '35999990564', '[{"nome":"Barba","valor":38}]', '[]', '[{"forma":"Pix","valor":38}]')),
 (13, iccmd('IC13', '2026-12-02', '11:30', 'Saulo', 'Relatorio Tres', '35999990565', '[{"nome":"Barba","valor":38}]', '[]', '[{"forma":"Pix","valor":38}]')),
 (14, iccmd('IC14', '2026-12-02', '14:00', 'Saulo', 'Teste Um', '35999990564', '[{"nome":"Barba","valor":38}]', '[]', '[{"forma":"Pix","valor":38}]')),
 -- profissional com o primeiro nome só
 (15, iccmd('IC15', '2026-12-03', '17:00', 'Zequinha', 'Teste Dois', '35999990565', '[{"nome":"Barba","valor":38}]', '[]', '[{"forma":"Pix","valor":38}]')),
 -- veio em aberto com outro número, foi finalizada aqui, e lá foi remarcada
 -- serviço que não existe aqui, com a escolha do dono na primeira vez
 (17, iccmd('IC17', '2026-12-03', '18:00', 'Rangel', 'Teste Tres', '35999990690', '[{"nome":"Servico Marciano","valor":33}]', '[]', '[{"forma":"Pix","valor":33}]')),
 (16, iccmd('IC16', '2026-12-03', '16:00', 'Rangel', 'Ana Remarcada', '35999990690', '[{"nome":"Barba","valor":38}]', '[]', '[{"forma":"Pix","valor":38}]'));
create or replace function icd(p_so int[] default null) returns jsonb language sql as
$$ select jsonb_build_object('parte', 'comandas', 'arquivo', 'conf.json', 'de', '2026-12-02', 'ate', '2026-12-03',
     'comandas', (select jsonb_agg(c order by n) from icarq where p_so is null or n = any(p_so))) $$;

do $$
declare t0 timestamptz := '2026-12-03 23:00:00+00'; v uuid; m uuid;
begin
  perform set_config('ag.fut', 'on', true);
  insert into ag_barbeiros(barbearia_id, nome, apelido, ativo, comissao_servico, comissao_produto, comissao_clube)
  values (icb(), 'Zequinha Teste', 'Zq', true, 50, 20, 50);
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, origem, criado_em, atualizado_em, status, total)
  values (icb(), icbarb('Rangel'), 'Jose', '', 'sem:052', '2026-12-03', '09:00', '09:30', 30, 'painel', t0, t0, 'concluido', 38),
         (icb(), icbarb('Rangel'), 'Maria Teste', '1190000-0539', ag_chave('1190000-0539'), '2026-12-03', '10:30', '11:00', 30, 'painel', t0, t0, 'concluido', 40);
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, origem, criado_em, atualizado_em, status, total, as_id)
  values (icb(), icbarb('Rangel'), 'Ana Remarcada', '35999990690', ag_chave('35999990690'), '2026-12-03', '16:30', '17:00', 30, 'agenda_servico', t0, t0 + interval '1 hour', 'concluido', 38, 'ICX');
  insert into ag_imp_meses(barbearia_id, origem, mes, inicio, fim, na_agenda)
  select icb(), 'agenda_servico', '2026-12-01', '2026-12-01', '2026-12-02', true
   where not exists(select 1 from ag_imp_meses where barbearia_id = icb() and mes = '2026-12-01');
  select id into m from ag_imp_meses where barbearia_id = icb() and mes = '2026-12-01';
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, origem, criado_em, atualizado_em, status, total, imp_mes_id)
  values (icb(), icbarb('Saulo'), 'Relatorio Um', '', 'as:relatorio um', '2026-12-02', '09:00', '09:30', 30, 'agenda_servico', t0, t0, 'concluido', 38, m),
         (icb(), icbarb('Saulo'), 'RELATORIO TRÊS', '', 'as:relatorio tres', '2026-12-02', '11:00', '11:30', 30, 'agenda_servico', t0, t0, 'concluido', 38, m);
end $$;
create temp table icq0 as select (select count(*) from ag_wa_saida) w, (select count(*) from ag_notificacoes) n, (select count(*) from ag_app_fila) a, (select count(*) from ag_agendamentos) g;

insert into icr select 'p', ag_x_as_previa(icb(), icd());
select chk('052 prévia: entram 12, com a que faltava no relatório; 3 mensalidades; 3 já aqui; 2 do relatório ficam',
  icn('p','entram') = 12 and icn('p','faltavam') = 1 and icn('p','mensalidades') = 3 and icn('p','ja_existe') = 3 and icn('p','ja_no_historico') = 2
  and icn('p','sem_profissional') = 0 and icn('p','sem_pagamento') = 0 and icn('p','total') = 17, icl('p','cmd'));
select chk('052 prévia: o serviço que não existe aqui aparece', icn('p','fora_do_cadastro') = 1, icl('p','cmd'));
select chk('052 prévia: não deixa nada', (select g from icq0) = (select count(*) from ag_agendamentos), '{}');
select chk('052 lançadas à mão e diferentes de lá: hora e valor dos dois lados', jsonb_array_length(icl('p','conferir')) = 3
  and icl('p','conferir') @> '[{"hora":"16:00","hora_aqui":"16:30"}]' and icl('p','conferir') @> '[{"hora":"09:15","hora_aqui":"09:00","aqui":38,"la":38},{"hora":"10:30","hora_aqui":"10:30","aqui":40,"la":38}]', icl('p','conferir'));

insert into icr select 'l', ag_x_as_importar(icb(), '{"parte":"lote","arquivo":"conf.json","de":"2026-12-02","ate":"2026-12-03"}');
insert into icr select 'i', ag_x_as_importar(icb(), icd() || jsonb_build_object('lote', icl('l','lote'), 'mapa_serv',
  jsonb_build_object('Servico Marciano', (select id from ag_servicos where barbearia_id = icb() and nome = 'Barba' limit 1))));
select chk('052 importou igual à prévia', icl('i','cmd') = icl('p','cmd') - 'fora_do_cadastro', icl('i','cmd'));
select chk('052 a escolha do dono valeu', exists(select 1 from ag_agendamento_servicos i where i.agendamento_id = (icag('IC17')).id and i.servico_id is not null), '{}');
select chk('052 mensalidade sozinha: comanda de R$ 0,00 sem pagamento', (icag('IC1')).total = 0 and icpag('IC1') = '-' and icser('IC1') = '0.00/0.00', to_jsonb(icpag('IC1')));
select chk('052 mensalidade com adicional num Pix só: fica só o adicional', (icag('IC2')).total = 27 and icpag('IC2') = 'Pix=27.00' and icser('IC2') = '27.00/27.00+0.00/0.00', to_jsonb(icpag('IC2') || icser('IC2')));
select chk('052 mensalidade em pagamento separado: sai o maior, fica o do serviço', (icag('IC3')).total = 38 and icpag('IC3') = 'Pix=38.00', to_jsonb(icpag('IC3')));
select chk('052 pago a mais sem mensalidade: segue com a linha "Diferença"', (icag('IC4')).total = 45 and icser('IC4') = '38.00/38.00+7.00/7.00', to_jsonb(icser('IC4')));
select chk('052 sinal que cobre tudo: "Sinal online" cheio, sem desconto', (icag('IC5')).total = 43 and (icag('IC5')).desconto = 0 and icpag('IC5') = 'Sinal online=43.00', to_jsonb(icpag('IC5')));
select chk('052 sinal que cobre uma parte: comanda cheia e comissão cheia', (icag('IC6')).total = 70 and (icag('IC6')).desconto = 0
  and icpag('IC6') = 'Pix=10.00+Sinal online=60.00' and icser('IC6') = '60.00/60.00+10.00/10.00', to_jsonb(icpag('IC6') || ' ' || icser('IC6')));
select chk('052 sinal menor do que falta: segue como desconto', (icag('IC7')).total = 20 and (icag('IC7')).desconto = 40, to_jsonb((icag('IC7')).total));
select chk('052 produto por unidade com sinal', (icag('IC8')).total = 98 and icpag('IC8') = 'Pix=60.00+Sinal online=38.00', to_jsonb(icpag('IC8')));
select chk('052 à mão: a de outra hora e a de outro valor não repetem; a de 14:00 é outra e entra',
  (icag('IC9')).id is null and (icag('IC10')).id is null and (icag('IC11')).id is not null, '{}');
select chk('052 relatório: entra só a que faltava', (icag('IC12')).id is null and (icag('IC13')).id is null and (icag('IC14')).id is not null and (icag('IC14')).imp_mes_id is null, '{}');
select chk('052 profissional pelo primeiro nome', (icag('IC15')).barbeiro_id = icbarb('Zequinha Teste'), '{}');
select chk('052 pagamentos fecham com o total de cada comanda', not exists(select 1 from ag_agendamentos a where a.fut_lote = (icl('i','lote')#>>'{}')::uuid
  and abs(a.total - coalesce((select sum(p.valor) from ag_pagamentos p where p.agendamento_id = a.id), 0)) > 0.005), '{}');

insert into icr select 'r', ag_x_as_importar(icb(), icd() || jsonb_build_object('lote', icl('l','lote')));
select chk('052 trazer de novo: nada muda', icn('r','entram') = 0 and icn('r','atualizadas') = 0 and icn('r','ja_importados') = 12 and jsonb_array_length(icl('r','mudaram')) = 0, icl('r','cmd'));
select chk('052 trazer de novo sem as escolhas (outro computador): a escolha já feita fica', exists(select 1 from ag_agendamento_servicos i
  where i.agendamento_id = (icag('IC17')).id and i.servico_id is not null and i.nome = 'Barba'), '{}');

-- mudou lá: serviço, valor, profissional e hora. Uma foi mexida aqui (fica) e outra foi finalizada no painel
create temp table icids as select (icag('IC2')).id a2, (icag('IC3')).id a3, (icag('IC5')).id a5;
update ag_agendamentos set atualizado_em = now() + interval '1 second' where as_id = 'IC3';
update icarq set c = c || '{"servicos":[{"nome":"CABELO + BARBA CLUBE","valor":0},{"nome":"Barba","valor":30}],"pagamentos":[{"forma":"Pix","valor":109.9}],"profissional":"Rangel","hora":"10:15"}' where n = 2;
update icarq set c = c || '{"servicos":[{"nome":"Barba","valor":50}],"pagamentos":[{"forma":"Pix","valor":50}]}' where n in (3, 5);
insert into icr select 'l2', ag_x_as_importar(icb(), '{"parte":"lote","arquivo":"conf2.json","de":"2026-12-02","ate":"2026-12-03"}');
insert into icr select 'm', ag_x_as_importar(icb(), icd() || jsonb_build_object('lote', icl('l2','lote')));
select chk('052 mudou lá: troca as 2 em que ninguém mexeu, mostra antes e agora, e não conta como nova',
  icn('m','atualizadas') = 2 and icn('m','entram') = 0 and icn('m','ja_importados') = 10 and jsonb_array_length(icl('m','mudaram')) = 2
  and icl('m','mudaram') @> '[{"hora":"10:15","antes":27,"agora":30},{"hora":"13:00","antes":43,"agora":50}]', icl('m','mudaram'));
select chk('052 mudou lá: valor, profissional, hora e pagamento novos, na importação em que veio, uma vez só',
  (icag('IC2')).total = 30 and (icag('IC2')).barbeiro_id = icbarb('Rangel') and (icag('IC2')).inicio = '10:15' and icpag('IC2') = 'Pix=30.00'
  and (icag('IC2')).fut_lote = (icl('l','lote')#>>'{}')::uuid and (select count(*) from ag_agendamentos where as_id = 'IC2') = 1, to_jsonb(icpag('IC2')));
select chk('052 mexida aqui: não muda, e o dono vê a diferença', (icag('IC3')).id = (select a3 from icids) and (icag('IC3')).total = 38
  and icl('m','conferir') @> '[{"hora":"11:00","aqui":38,"la":50}]', icl('m','conferir'));
select chk('052 nada saiu: WhatsApp, painel e app', (select w from icq0) = (select count(*) from ag_wa_saida) and (select n from icq0) = (select count(*) from ag_notificacoes)
  and (select a from icq0) = (select count(*) from ag_app_fila), '{}');
insert into icr select 'u2', ag_x_fut_desfazer(icb(), jsonb_build_object('lote', icl('l2','lote')));
select chk('052 desfazer a segunda importação não tira a comanda trocada', (icag('IC2')).id is not null and (icl('u2','tirados')#>>'{}')::int = 0, icl('u2','tirados'));
insert into icr select 'u1', ag_x_fut_desfazer(icb(), jsonb_build_object('lote', icl('l','lote')));
select chk('052 desfazer a primeira tira tudo, menos a mexida', (icag('IC2')).id is null and (icag('IC3')).id is not null and (icl('u1','tirados')#>>'{}')::int = 11, icl('u1','tirados'));
select chk('052 o site não chama as funções da importação', not has_function_privilege('anon', 'ag_as_comandas(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_as_itens_soma(jsonb)', 'execute') and not has_function_privilege('authenticated', 'ag_imp_barbeiro(uuid,text)', 'execute'), '{}');
insert into ag_barbeiros(barbearia_id, nome, apelido, ativo) values (icb(), 'Zequinha Outro', 'Zo', true);
select chk('052 primeiro nome de dois profissionais: não escolhe sozinho', ag_imp_barbeiro(icb(), 'Zequinha') is null, '{}');
delete from ag_barbeiros where barbearia_id = icb() and nome = 'Zequinha Outro';
update ag_barbeiros set ativo = false where nome = 'Zequinha Teste' and barbearia_id = icb();
select chk('052 primeiro nome de quem está inativo não casa; o apelido casa', ag_imp_barbeiro(icb(), 'Zequinha') is null and ag_imp_barbeiro(icb(), 'zq') is not null, '{}');
-- limpa
delete from ag_agendamentos where barbearia_id = icb() and data = '2026-12-03' and (as_id in ('IC3', 'ICX') or cliente_chave = 'sem:052' or cliente_nome = 'Maria Teste');
select set_config('ag.imp', 'on', false);
delete from ag_agendamentos where barbearia_id = icb() and cliente_chave in ('as:relatorio um', 'as:relatorio tres');
delete from ag_imp_meses m where m.barbearia_id = icb() and m.fim = '2026-12-02' and not exists(select 1 from ag_agendamentos a where a.imp_mes_id = m.id);
select set_config('ag.imp', '', false);
delete from ag_barbeiros where barbearia_id = icb() and nome = 'Zequinha Teste';
delete from ag_clientes where barbearia_id = icb() and nome in ('Teste Um', 'Teste Dois', 'Teste Tres', 'Teste Quatro', 'Teste Cinco', 'Teste Seis', 'Teste Sete', 'Teste Oito', 'José da Silva');
delete from ag_fut_lotes where barbearia_id = icb() and arquivo in ('conf.json', 'conf2.json');
select chk('052 limpeza: a agenda voltou ao que era antes do teste', (select count(*) from ag_agendamentos) = (select g from icq0) - 5, '{}');

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
