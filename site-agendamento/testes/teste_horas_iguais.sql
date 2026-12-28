\set QUIET on
-- ===== 057: horas do clube iguais às do Agenda Serviço, também depois da leitura do Relatório =====
-- Tudo em junho/2015, longe de qualquer outro dado. Clientes de mentira 35 99999-0880 a 0885. Valores inventados. Nada sai daqui.
truncate res;
create temp table cir(k text primary key, v jsonb);
create or replace function cib() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create temp table cip as select row_number() over (order by ordem, nome) n, id, nome from ag_barbeiros where barbearia_id = cib() and ativo order by ordem, nome limit 2;
create or replace function ciid(p int) returns uuid language sql as $$ select id from cip where n = p $$;
create or replace function cinome(p int) returns text language sql as $$ select nome from cip where n = p $$;
create or replace function cipl(p text) returns uuid language sql as $$ select id from ag_planos where barbearia_id = cib() and nome = 'Teste Ci Plano ' || p $$;
create or replace function cisv(p text) returns uuid language sql as $$ select id from ag_servicos where barbearia_id = cib() and nome = 'Teste Ci Serv ' || p limit 1 $$;
create or replace function cirel(p_ate text, p_extra jsonb default '{}') returns jsonb language sql as
$$ select tt('relatorio', jsonb_build_object('de', '2015-06-01', 'ate', p_ate) || p_extra) $$;
create or replace function cif(k0 text, p int, c text) returns numeric language sql as
$$ select (e->>c)::numeric from cir, jsonb_array_elements(v->'barbeiros') e where k = k0 and e->>'barbeiro_id' = ciid(p)::text $$;
create or replace function cic(k0 text, c text) returns text language sql as $$ select v->'clube'->>c from cir where k = k0 $$;
-- cada atendimento: dia, profissional, hora, plano em que conta (- = não conta)
create or replace function ciusos() returns text language sql as $$
  select string_agg(to_char(u.data, 'DD') || ' p' || p.n || ' ' || to_char(g.inicio, 'HH24') || ' ' || coalesce(replace(pl.nome, 'Teste Ci Plano ', ''), '-') || case when u.fora then '!' else '' end || ' ' || u.minutos::int, ', '
                    order by u.data, p.n, g.inicio)
    from ag_clube_usos(cib(), '2015-06-01', '2015-06-30') u join ag_agendamentos g on g.id = u.agendamento_id join cip p on p.id = u.barbeiro_id left join ag_planos pl on pl.id = u.plano_id $$;
create or replace function cimarca(p int, p_nome text, p_tel text, p_serv text, p_dia date, p_hora time, p_as text default null) returns void language plpgsql as $$
declare a uuid; s ag_servicos;
begin
  select * into s from ag_servicos where id = cisv(p_serv);
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, is_clube, status, origem, as_id)
  values (cib(), ciid(p), p_nome, p_tel, ag_chave(p_tel), p_dia, p_hora, p_hora + interval '45 min', 45, s.is_clube, 'concluido', 'painel', p_as) returning id into a;
  insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
  values (a, s.id, s.nome, s.duracao_min, 0, 'principal', s.is_clube, 0);
end $$;
create or replace function cileitura(p_ate text, p_lido text, p_extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('de', '2015-06-01', 'ate', p_ate, 'lido_em', p_lido, 'arquivo', 'teste-057.json', 'tem', '{"produtos":false}'::jsonb,
    'partes', jsonb_build_array(jsonb_build_object('nome', cinome(1), 'valor', '330.00', 'comissao', '165.00', 'minutos', 150), jsonb_build_object('nome', cinome(2), 'valor', '300.00', 'comissao', '150.00', 'minutos', 350)),
    'planos', '[{"nome":"TESTE CI PLANO C","qtd":6,"minutos":300},{"nome":"Teste Ci Plano B","qtd":1,"minutos":50},{"nome":"Teste Ci Plano CB","qtd":3,"minutos":150}]'::jsonb,
    'detalhe', jsonb_build_array(jsonb_build_object('nome', cinome(1), 'plano', 'TESTE CI  PLANO C', 'qtd', 2, 'minutos', 100), jsonb_build_object('nome', cinome(1), 'plano', 'Teste Ci Plano B', 'qtd', 1, 'minutos', 50),
                                 jsonb_build_object('nome', cinome(2), 'plano', 'TESTE CI PLANO C', 'qtd', 4, 'minutos', 200), jsonb_build_object('nome', cinome(2), 'plano', 'Teste Ci Plano CB', 'qtd', 3, 'minutos', 150))) || p_extra $$;
insert into ag_servicos(barbearia_id, nome, preco, duracao_min, is_clube, is_adicional, ativo)
values (cib(), 'Teste Ci Serv C', 0, 45, true, false, false), (cib(), 'Teste Ci Serv B', 0, 45, true, false, false), (cib(), 'Teste Ci Serv CB', 0, 60, true, false, false),
       (cib(), 'Teste Ci Serv Avulso', 80, 60, false, false, false);
insert into ag_planos(barbearia_id, nome, preco, servicos, visivel, ativo, ordem)
values (cib(), 'Teste Ci Plano C', 90, array[cisv('C')], false, true, 911), (cib(), 'Teste Ci Plano B', 100, array[cisv('B')], false, true, 912),
       (cib(), 'Teste Ci Plano CB', 240, array[cisv('CB'), cisv('C'), cisv('B')], false, true, 913);
create temp table ci0 as
select (select count(*) from ag_wa_saida) wa, (select count(*) from ag_app_fila) app, (select count(*) from ag_notificacoes) nt, (select count(*) from ag_agendamentos) ag,
       (select count(*) from ag_clube_receb) rc, (select count(*) from ag_plano_la) pla, (select count(*) from ag_cobrancas) cb, (select count(*) from ag_assinantes) ass,
       (select to_jsonb(c) from ag_config c where c.barbearia_id = cib()) cfg;
insert into cir select 'cfg0', tt('config_salvar', '{"clube_valor_por":"pagamento","clube_horas_por":"padrao","clube_partes_por":"relatorio","clube_divisao":"plano"}');

-- ---------------------------------------------------------------- cenário
-- Um: plano C aqui e lá · Dois: aqui trocou para CB, lá é B · Três: contrato próprio C encerrado aqui, telefone no plano do Dois
-- Sem contrato: número que não existe em contrato nenhum, com o mesmo nome do Um · Quatro: CB, com um avulso de R$ 0 vindo de lá
do $$
declare b uuid := cib(); d uuid;
begin
  perform set_config('ag.fut', 'on', true);
  insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, plano, plano_id, valor, status, desde, dia_vencimento, recorrencia, cobranca, excluido, importado, cancelado_em)
  select b, x.n, x.t, ag_chave(x.t), 'Teste Ci Plano ' || x.p, cipl(x.p), x.v, x.s, '2015-06-01', 5, 'mensal', 'manual', x.s = 'cancelado', true, case when x.s = 'cancelado' then date '2015-06-01' end
    from (values ('Teste Ci Um', '35999990880', 'C', 90, 'ativo'), ('Teste Ci Dois', '35999990881', 'CB', 240, 'ativo'), ('Teste Ci Tres', '35999990882', 'C', 90, 'cancelado'),
                 ('Teste Ci Quatro', '35999990884', 'CB', 300, 'ativo')) x(n, t, p, v, s);
  select id into d from ag_assinantes where barbearia_id = b and telefone_chave = ag_chave('35999990881');
  insert into ag_assinante_fones(barbearia_id, assinante_id, nome, telefone, telefone_chave) values (b, d, 'Teste Ci Tres', '35999990882', ag_chave('35999990882'));
  perform cimarca(1, 'Teste Ci Um', '35999990880', 'C', '2015-06-10', '09:00');
  perform cimarca(1, 'Teste Ci Dois', '35999990881', 'B', '2015-06-10', '10:00');
  perform cimarca(1, 'Teste Ci Quatro', '35999990884', 'Avulso', '2015-06-10', '12:00', 'ci-zero');
  perform cimarca(2, 'Teste Ci Tres', '35999990882', 'C', '2015-06-10', '09:00');
  perform cimarca(2, 'Teste Ci Um', '35999990883', 'C', '2015-06-10', '10:00');
  perform cimarca(2, 'Teste Ci Dois', '35999990881', 'C', '2015-06-10', '11:00');
  perform cimarca(1, 'Teste Ci Dois', '35999990881', 'B', '2015-06-20', '09:00');
  perform cimarca(2, 'Teste Ci Um', '35999990880', 'C', '2015-06-20', '09:00');
end $$;
create temp table ciu(k text primary key, v text);
insert into ciu select 'antes', ciusos();
select chk('057 sem nenhuma importação, tudo conta como antes (contrato daqui, nome igual e telefone da família)',
  (select v from ciu where k = 'antes') = '10 p1 09 C 45, 10 p1 10 CB 45, 10 p2 09 CB 45, 10 p2 10 C 45, 10 p2 11 CB 45, 20 p1 09 CB 45, 20 p2 09 C 45', to_jsonb((select v from ciu where k = 'antes')));

-- ---------------------------------------------------------------- importar o clube guarda o plano de lá
-- o Dois já tem a mensalidade deste mês paga aqui, no plano CB; a do Quatro ainda não veio
do $$
declare b uuid := cib(); r uuid;
begin
  perform set_config('ag.fut', 'on', true);
  insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao) values (b, ag_hoje(), 240, ag_chave('35999990881'), 'Pix', 'ci-mes') returning id into r;
  insert into ag_cobrancas(barbearia_id, assinante_chave, tipo, competencia, vencimento, valor, status, pago_em, forma_nome, receb_id)
  values (b, ag_chave('35999990881'), 'mensalidade', ag_mes(ag_hoje()), ag_hoje(), 240, 'paga', ag_hoje(), 'Pix', r);
end $$;
create temp table cil as select gen_random_uuid() id;
insert into ag_fut_lotes(id, barbearia_id, arquivo, de, ate) select id, cib(), 'teste-057.json', ag_hoje() - 30, ag_hoje() from cil;
insert into cir select 'imp', ag_x_as_importar(cib(), jsonb_build_object('parte', 'clube', 'arquivo', 'teste-057.json', 'lote', (select id from cil), 'pessoas', jsonb_build_array(
  jsonb_build_object('telefone', '(35) 99999-0880', 'nome', 'Teste Ci Um', 'plano', 'TESTE CI PLANO C', 'ativo', true, 'cobrancas', '[]'::jsonb),
  jsonb_build_object('telefone', '35 99999-0881', 'nome', 'Teste Ci Dois', 'plano', 'Teste Ci Plano B', 'ativo', true, 'cobrancas', jsonb_build_array(
    jsonb_build_object('id', 'ci-900', 'vencimento', ag_hoje(), 'dia', 5, 'valor', 240, 'pago', true, 'pago_em', ag_hoje(), 'pix', true, 'online', true, 'recusada', false))),
  jsonb_build_object('telefone', '35999990884', 'nome', 'Teste Ci Quatro', 'plano', 'Teste Ci Plano CB', 'ativo', true, 'cobrancas', jsonb_build_array(
    jsonb_build_object('id', 'ci-901', 'vencimento', ag_hoje(), 'dia', 5, 'valor', 300, 'pago', true, 'pago_em', ag_hoje(), 'pix', true, 'online', true, 'recusada', false))))));
select chk('057 importar guarda o plano que cada telefone tem lá, sem mexer no contrato daqui',
  (select v->>'ok' from cir where k = 'imp') = 'true'
  and (select string_agg(replace(p.nome, 'Teste Ci Plano ', ''), ',' order by l.telefone_chave) from ag_plano_la l join ag_planos p on p.id = l.plano_id where l.barbearia_id = cib() and l.lido_em = ag_hoje() and p.nome like 'Teste Ci%') = 'C,B,CB'
  and (select plano_id from ag_assinantes where barbearia_id = cib() and telefone_chave = ag_chave('35999990881')) = cipl('CB'), (select v from cir where k = 'imp'));
select chk('057 a mensalidade que já estava paga aqui passa para o plano de lá, e a nova já entra nele; nada em dobro',
  (select plano_id from ag_clube_receb where barbearia_id = cib() and descricao = 'ci-mes') = cipl('B')
  and (select string_agg(p.nome || '=' || r.valor, ',') from ag_clube_receb r join ag_planos p on p.id = r.plano_id where r.barbearia_id = cib() and r.as_id = 'ci-901') = 'Teste Ci Plano CB=300.00'
  and not exists(select 1 from ag_clube_receb where barbearia_id = cib() and as_id = 'ci-900'),
  (select jsonb_agg(jsonb_build_object('as', r.as_id, 'v', r.valor, 'p', r.plano_id)) from ag_clube_receb r where r.barbearia_id = cib() and r.data = ag_hoje()));
insert into ciu select 'la', ciusos();
select chk('057 até a última importação: conta no plano de lá; número sem contrato e serviço fora do plano não contam; avulso de R$ 0 conta no plano do cliente',
  (select v from ciu where k = 'la') = '10 p1 09 C 45, 10 p1 10 B 45, 10 p1 12 CB 60, 10 p2 09 C 45, 10 p2 10 -! 45, 10 p2 11 -! 45, 20 p1 09 B 45, 20 p2 09 C 45', to_jsonb((select v from ciu where k = 'la')));
-- importação antiga: só até o dia dela
update ag_plano_la set lido_em = '2015-06-15' where barbearia_id = cib() and plano_id in (cipl('C'), cipl('B'), cipl('CB'));
create temp table ciout as select telefone_chave, lido_em from ag_plano_la where barbearia_id = cib() and plano_id not in (cipl('C'), cipl('B'), cipl('CB'));
insert into ciu select 'dia', case when exists(select 1 from ciout) then 'outros' else ciusos() end;
select chk('057 depois do dia da última importação vale o contrato daqui (dia 20: o Dois é CB)',
  (select v from ciu where k = 'dia') = '10 p1 09 C 45, 10 p1 10 B 45, 10 p1 12 CB 60, 10 p2 09 C 45, 10 p2 10 -! 45, 10 p2 11 -! 45, 20 p1 09 CB 45, 20 p2 09 C 45', to_jsonb((select v from ciu where k = 'dia')));

-- ---------------------------------------------------------------- a leitura como base
-- mensalidades de junho: C 90 · B 240 · CB 300 = 630. Leitura de 01 a 15: p1 C 100 e B 50 min · p2 C 200 e CB 150 min
insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao, plano_id)
values (cib(), '2015-06-05', 90, ag_chave('35999990880'), 'Pix', 'ci', cipl('C')), (cib(), '2015-06-05', 240, ag_chave('35999990881'), 'Pix', 'ci', cipl('B')), (cib(), '2015-06-05', 300, ag_chave('35999990884'), 'Pix', 'ci', cipl('CB'));
insert into cir select 'semleitura', cirel('2015-06-20');
insert into cir select 'usar', tt('rel_as_usar', cileitura('2015-06-15', '2015-06-16T13:00:00Z'));
insert into cir select 'exato', cirel('2015-06-15');
insert into cir select 'maior', cirel('2015-06-20');
select chk('057 sem leitura: conta pelas comandas e mostra as horas que contaram (sem as de fora do plano)',
  cic('semleitura', 'bases') = '0' and cic('semleitura', 'fora_do_plano') = '2' and cif('semleitura', 1, 'horas_la') = 3.25 and cif('semleitura', 2, 'horas_la') = 1.50 and cic('semleitura', 'horas_la')::numeric = 4.75,
  (select v->'clube' from cir where k = 'semleitura'));
select chk('057 no próprio período da leitura continua valendo a divisão de lá, ao centavo',
  cic('exato', 'leituras') = '1' and cic('exato', 'bases') = '0' and cif('exato', 1, 'fatia_clube') = 330 and cif('exato', 2, 'fatia_clube') = 300 and cif('exato', 1, 'comissao_clube') = 165 and cic('exato', 'leitura_inteira') = 'true',
  (select v->'clube' from cir where k = 'exato'));
-- 01 a 20: C 90 ÷ 345 min (p1 100, p2 200 + 45) · B 240 (só p1) · CB 300 ÷ 195 min (p2 150, p1 45 do dia 20)
select chk('057 em período maior, as horas de lá são a base e só os dias seguintes contam pelas comandas daqui',
  cic('maior', 'bases') = '1' and cic('maior', 'base_ate') = '2015-06-15' and cic('maior', 'leituras') = '0' and cic('maior', 'leitura_velha') = 'false'
  and cif('maior', 1, 'fatia_clube') = 335.32 and cif('maior', 2, 'fatia_clube') = 294.68 and cif('maior', 1, 'horas_la') = 3.25 and cif('maior', 2, 'horas_la') = 6.58
  and cic('maior', 'horas_la')::numeric = 9.83 and cic('maior', 'fora_do_plano') = '0' and (select (v->>'comissoes')::numeric from cir where k = 'maior') = (select sum((e->>'total_comissao')::numeric) from cir, jsonb_array_elements(v->'barbeiros') e where k = 'maior'),
  jsonb_build_object('c', (select v->'clube' from cir where k = 'maior'), 'f1', cif('maior', 1, 'fatia_clube'), 'f2', cif('maior', 2, 'fatia_clube'), 'h', cif('maior', 2, 'horas_la')));
select chk('057 o quadro dos planos mostra as horas da base mais as dos dias seguintes',
  (select string_agg(replace(e->>'nome', 'Teste Ci Plano ', '') || '=' || (e->>'valor') || '/' || (e->>'horas'), ' ' order by (e->>'valor')::numeric) from cir, jsonb_array_elements(v->'clube'->'planos') e where k = 'maior') = 'C=90.00/5.75 B=240.00/0.83 CB=300.00/3.25',
  (select v->'clube'->'planos' from cir where k = 'maior'));

-- entrou outra mensalidade depois da leitura: horas de lá, valor do clube daqui
insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao, plano_id) values (cib(), '2015-06-12', 60, ag_chave('35999990880'), 'Pix', 'ci', cipl('C'));
insert into cir select 'velha', cirel('2015-06-15');
insert into cir select 'conf', tt('rel_as_conferir', '{"de":"2015-06-01","ate":"2015-06-15"}');
insert into cir select 'lista', tt('rel_as_lista');
select chk('057 mais uma mensalidade depois da leitura: as horas de lá continuam valendo, com o valor do clube daqui',
  cic('velha', 'leituras') = '0' and cic('velha', 'bases') = '1' and cic('velha', 'leitura_velha') = 'false' and cif('velha', 1, 'fatia_clube') = 290 and cif('velha', 2, 'fatia_clube') = 400
  and (select v->>'usada' from cir where k = 'conf') = 'false' and (select v->>'base' from cir where k = 'conf') = 'true'
  and exists(select 1 from cir, jsonb_array_elements(v->'itens') e where k = 'lista' and e->>'de' = '2015-06-01' and e->>'base' = 'true' and e->>'usada' = 'false'),
  jsonb_build_object('c', (select v->'clube' from cir where k = 'velha'), 'f1', cif('velha', 1, 'fatia_clube'), 'f2', cif('velha', 2, 'fatia_clube')));
delete from ag_clube_receb where barbearia_id = cib() and descricao = 'ci' and valor = 60;

-- quando a leitura não serve de base
create or replace function cibase() returns int language sql as $$ select cardinality(ag_rel_as_bases(cib(), '2015-06-01', '2015-06-20', '{}', '{}')) $$;
do $$ begin perform set_config('ag.fut', 'on', true); perform cimarca(1, 'Teste Ci Um', '35999990880', 'C', '2015-06-15', '15:00'); end $$;
create temp table cib1(k text, n int);
insert into cir select 'l1', tt('rel_as_usar', cileitura('2015-06-15', '2015-06-15T12:00:00Z')); insert into cib1 select 'manha', cibase();
insert into cir select 'l2', tt('rel_as_usar', cileitura('2015-06-15', '2015-06-15T23:00:00Z')); insert into cib1 select 'noite', cibase();
insert into cir select 'l3', tt('rel_as_usar', cileitura('2015-06-15', '2015-06-16T13:00:00Z', '{"detalhe":[{"nome":"Fulano De La","plano":"Teste Ci Plano C","minutos":30}]}')); insert into cib1 select 'fulano', cibase();
insert into cir select 'l4', tt('rel_as_usar', cileitura('2015-06-15', '2015-06-16T13:00:00Z') - 'detalhe'); insert into cib1 select 'sem', cibase();
insert into cir select 'l5', tt('rel_as_usar', cileitura('2015-06-15', '2015-06-16T13:00:00Z')); insert into cib1 select 'volta', cibase();
insert into cib1 select 'dentro', cardinality(ag_rel_as_bases(cib(), '2015-06-01', '2015-06-14', '{}', '{}'));
insert into cib1 select 'cruza', cardinality(ag_rel_as_bases(cib(), '2015-06-01', '2015-06-20', array['2015-06-10'::date], array['2015-06-12'::date]));
insert into cir select 'cfg1', tt('config_salvar', '{"clube_horas_por":"barbeiro"}'); insert into cib1 select 'horas', cibase();
insert into cir select 'cfg2', tt('config_salvar', '{"clube_horas_por":"padrao","clube_divisao":"unico"}'); insert into cir select 'unico', cirel('2015-06-20');
insert into cir select 'cfg3', tt('config_salvar', '{"clube_divisao":"plano"}');
select chk('057 não serve de base: lida antes do fim do dia, com profissional desconhecido, sem as horas por plano, fora do período ou cruzando outra',
  (select string_agg(k || '=' || n, ' ' order by k) from cib1) = 'cruza=0 dentro=0 fulano=0 horas=0 manha=0 noite=1 sem=0 volta=1', (select jsonb_object_agg(k, n) from cib1));
select chk('057 com um valor-hora só, a base não entra', cic('unico', 'bases') = '0' and cic('unico', 'divisao') = 'unico' and cic('unico', 'horas_la') is null, (select v->'clube' from cir where k = 'unico'));
insert into cir select 'ruim', tt('rel_as_usar', cileitura('2015-06-15', '2015-06-16T13:00:00Z', '{"detalhe":"xis"}'));
select chk('057 arquivo com as horas em formato errado é recusado', (select v->>'motivo' from cir where k = 'ruim') = 'arquivo', (select v from cir where k = 'ruim'));

-- valor digitado à mão: continua dividindo pelas mesmas horas
insert into cir select 'mao', cirel('2015-06-20', '{"clube_recebido":"1260"}');
select chk('057 valor do clube digitado: mesma divisão, na proporção', cif('mao', 1, 'fatia_clube') = 670.64 and cif('mao', 2, 'fatia_clube') = 589.36, jsonb_build_object('f1', cif('mao', 1, 'fatia_clube'), 'f2', cif('mao', 2, 'fatia_clube')));

-- ---------------------------------------------------------------- permissões
select chk('057 nada novo fica aberto ao site, e a tabela de planos de lá é fechada',
  not exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('ag_as_plano', 'ag_rel_as_horas', 'ag_rel_as_bases', 'ag_clube_usos', 'ag_clube_divisao', 'ag_as_clube', 'ag_as_receb_saiu')
              and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')))
  and not has_table_privilege('anon', 'ag_plano_la', 'select') and not has_table_privilege('authenticated', 'ag_plano_la', 'select')
  and (select relrowsecurity from pg_class where oid = 'ag_plano_la'::regclass)
  and (select count(*) from pg_proc where proname = 'ag_clube_divisao') = 1, '{}');

-- ---------------------------------------------------------------- limpeza
insert into cir select 'tira', tt('rel_as_tirar', jsonb_build_object('id', id)) from ag_rel_as where barbearia_id = cib() and inicio = '2015-06-01';
do $$ begin perform set_config('ag.fut', 'on', true);
  delete from ag_agendamentos where barbearia_id = cib() and data between '2015-06-01' and '2015-06-30' and cliente_nome like 'Teste Ci %'; end $$;
delete from ag_cobrancas where barbearia_id = cib() and assinante_chave in (select ag_chave('3599999088' || i) from generate_series(0, 5) i);
delete from ag_clube_receb where barbearia_id = cib() and (descricao in ('ci', 'ci-mes') or as_id like 'ci-%');
delete from ag_plano_la where barbearia_id = cib() and plano_id in (cipl('C'), cipl('B'), cipl('CB'));
delete from ag_assinantes where barbearia_id = cib() and nome like 'Teste Ci %';
delete from ag_clientes where barbearia_id = cib() and nome like 'Teste Ci %';
delete from ag_imp_assin_lotes where id = (select ag_uuid(l.resumo->>'clube_lote') from ag_fut_lotes l where l.id = (select id from cil));
delete from ag_fut_lotes where id = (select id from cil);
delete from ag_planos where barbearia_id = cib() and nome like 'Teste Ci %';
delete from ag_servicos where barbearia_id = cib() and nome like 'Teste Ci %';
insert into cir select 'cfgfim', tt('config_salvar', (select jsonb_build_object('clube_valor_por', cfg->>'clube_valor_por', 'clube_horas_por', cfg->>'clube_horas_por', 'clube_partes_por', cfg->>'clube_partes_por', 'clube_divisao', cfg->>'clube_divisao') from ci0));
select chk('057 limpeza: nada sobrou, as configurações voltaram e nenhuma mensagem saiu',
  (select count(*) from ag_agendamentos) = (select ag from ci0) and (select count(*) from ag_clube_receb) = (select rc from ci0) and (select count(*) from ag_plano_la) = (select pla from ci0)
  and (select count(*) from ag_cobrancas) = (select cb from ci0) and (select count(*) from ag_assinantes) = (select ass from ci0)
  and (select count(*) from ag_wa_saida) = (select wa from ci0) and (select count(*) from ag_app_fila) = (select app from ci0) and (select count(*) from ag_notificacoes) = (select nt from ci0)
  and (select to_jsonb(c) - 'atualizado_em' from ag_config c where c.barbearia_id = cib()) = (select cfg - 'atualizado_em' from ci0),
  jsonb_build_object('ag', (select count(*) from ag_agendamentos) - (select ag from ci0), 'rc', (select count(*) from ag_clube_receb) - (select rc from ci0), 'cb', (select count(*) from ag_cobrancas) - (select cb from ci0), 'nt', (select count(*) from ag_notificacoes) - (select nt from ci0), 'ass', (select count(*) from ag_assinantes) - (select ass from ci0)));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
