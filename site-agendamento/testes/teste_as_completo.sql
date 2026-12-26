\set QUIET on
-- ===== Ler tudo do Agenda Serviço (038): comandas finalizadas, o que sumiu de lá, clube, produtos e desfazer =====
-- Roda depois de teste_avisos_sem_codigo.sql, com a 038 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Clientes de mentira (11) 90000-0952 a 0959 e (11) 90000-0540 a 0542.
-- Dias usados: sábado 12/12, segunda 14/12 e terça 15/12/2026 (comandas); 07 a 09/06/2027 (horários futuros).
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table asr(k text primary key, v jsonb);
create temp table asn0 as select (select count(*) from ag_notificacoes) n, (select count(*) from ag_wa_saida) wt,
                                 (select count(*) from ag_wa_saida where tipo not in ('lembrete_dia', 'lembrete_vespera')) w,
                                 (select count(*) from ag_app_fila) a, (select count(*) from ag_push_fila) p;
create or replace function asb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function asv(p text) returns jsonb language sql as $$ select v from asr where k = p $$;
create or replace function ascn(k text, g text, campo text) returns int language sql as $$ select coalesce((asv(k)->g->>campo)::int, 0) $$;
create or replace function asbarb(n text) returns uuid language sql as $$ select id from ag_barbeiros where nome = n and barbearia_id = asb() $$;
create or replace function astel(n int) returns text language sql as $$ select '(11) 90000-' || lpad(n::text, 4, '0') $$;
create or replace function asch(n int) returns text language sql as $$ select ag_chave(astel(n)) $$;
-- nada saiu: nenhum aviso no painel, nada no app, nenhuma mensagem no WhatsApp (o lembrete do horário futuro segue a chave do painel, como na 036)
create or replace function asquieto() returns boolean language sql as $$
  select n0.n = (select count(*) from ag_notificacoes) and n0.a = (select count(*) from ag_app_fila) and n0.p = (select count(*) from ag_push_fila)
     and n0.w = (select count(*) from ag_wa_saida where tipo not in ('lembrete_dia', 'lembrete_vespera'))
     and not exists(select 1 from ag_wa_saida w join ag_agendamentos a on a.id = w.ref_id where a.as_imp_em is not null)
    from asn0 n0 $$;
create or replace function asl0() returns uuid language sql as $$ select '00000000-0000-4000-8000-0000000a5001'::uuid $$;   -- lote antigo de horários
create or replace function asla() returns uuid language sql as $$ select '00000000-0000-4000-8000-0000000a5002'::uuid $$;   -- lista antiga do clube (033)
create or replace function asm0() returns uuid language sql as $$ select '00000000-0000-4000-8000-0000000a5003'::uuid $$;   -- mês do Histórico
create or replace function aslote() returns uuid language sql as $$ select (asv('lote')->>'lote')::uuid $$;
create or replace function ascl() returns uuid language sql as $$ select ag_uuid(resumo->>'clube_lote') from ag_fut_lotes where id = aslote() $$;
create or replace function asag(p_asid text) returns ag_agendamentos language sql as
$$ select * from ag_agendamentos where barbearia_id = asb() and as_id = p_asid order by criado_em desc limit 1 $$;
create or replace function asas(n int) returns ag_assinantes language sql as
$$ select * from ag_assinantes where barbearia_id = asb() and telefone_chave = asch(n) $$;
create or replace function ascob(n int, p_comp date) returns ag_cobrancas language sql as
$$ select * from ag_cobrancas where barbearia_id = asb() and assinante_chave = asch(n) and tipo = 'mensalidade' and competencia = p_comp $$;
-- uma comanda do arquivo
create or replace function ascmd(p_id text, p_dia text, p_hora text, p_ate text, p_prof text, n int, p_serv jsonb, p_prod jsonb, p_pag jsonb,
                                 p_extra jsonb default '{}') returns jsonb language sql as
$$ select jsonb_build_object('id', p_id, 'dia', p_dia, 'hora', p_hora, 'ate', p_ate, 'profissional', p_prof,
     'cliente', case when n is null then 'Sem Telefone Comanda' else 'Cliente Comanda ' || n end,
     'telefone', case when n is null then '' else astel(n) end, 'lida', true,
     'servicos', p_serv, 'produtos', p_prod, 'pagamentos', p_pag, 'sinal', 0, 'obs', '') || p_extra $$;
-- o arquivo: 22 comandas
create or replace function ascarq() returns jsonb language sql as $$
  select jsonb_build_object('parte', 'comandas', 'arquivo', 'teste-completo.json', 'de', '2026-12-12', 'ate', '2027-06-08',
    'comandas', jsonb_build_array(
      ascmd('K1',  '2026-12-14', '09:00', '09:45', 'Saulo', 952, '[{"nome":"CORTE DE CABELO","valor":40}]', '[]', '[{"forma":"Pix","valor":40}]'),
      ascmd('K2',  '2026-12-14', '09:45', '10:45', 'Saulo', 953, '[{"nome":"CABELO + BARBA CLUBE","valor":0}]', '[]', '[]'),
      ascmd('K3',  '2026-12-14', '10:45', '11:45', 'Saulo', 954, '[{"nome":"CORTE DE CABELO","valor":40},{"nome":"SOBRANCELHA","valor":10}]',
            '[{"nome":"pomada","qtd":2,"valor":30}]', '[{"forma":"Cartão Crédito","valor":70},{"forma":"Dinheiro","valor":40}]'),
      ascmd('K4',  '2026-12-14', '14:00', null,    'RANGEL', 955, '[{"nome":"Barba","valor":38}]', '[]', '[{"forma":"Pix","valor":30}]'),
      ascmd('K5',  '2026-12-14', '15:00', '15:20', 'RANGEL', 952, '[{"nome":"Barba","valor":38}]', '[]', '[{"forma":"Dinheiro","valor":45}]'),
      ascmd('K6',  '2026-12-14', '16:00', null,    'Saulo', 953, '[]', '[]', '[]', '{"lida":false}'),
      ascmd('K7',  '2026-12-14', '17:00', '17:45', 'Fulano Novo', 954, '[{"nome":"Barba","valor":38}]', '[]', '[{"forma":"Pix","valor":38}]'),
      ascmd('K8',  '2026-12-16', '09:00', null,    'Saulo', 952, '[{"nome":"Barba","valor":38}]', '[]', '[{"forma":"Pix","valor":38}]'),
      ascmd('K9',  '2026-12-14', '11:45', '12:30', 'Saulo', 955, '[{"nome":"Servico Estranho","valor":25}]',
            '[{"nome":"Cera Desconhecida","qtd":1,"valor":20}]', '[{"forma":"Permuta","valor":45}]'),
      ascmd('K10', '2026-12-14', '13:00', '13:45', 'Saulo', null, '[{"nome":"Barba","valor":38}]', '[]', '[{"forma":"Pix","valor":38}]'),
      ascmd('K1',  '2026-12-14', '09:00', '09:45', 'Saulo', 952, '[{"nome":"CORTE DE CABELO","valor":40}]', '[]', '[{"forma":"Pix","valor":40}]'),
      ascmd('K12', '2026-12-15', '09:00', '09:45', 'Saulo', 953, '[{"nome":"Barba","valor":38}]', '[]', '[{"forma":"Pix","valor":38}]'),
      ascmd('K13', '2026-12-15', '11:00', '11:45', 'Saulo', 954, '[{"nome":"Barba","valor":38}]', '[]', '[{"forma":"Pix","valor":38}]'),
      ascmd('K14', '2026-12-14', '18:00', null,    'Saulo', 955, '[]', '[]', '[{"forma":"Pix","valor":10}]'),
      ascmd('K15', '2026-12-14', '08:00', '08:45', 'RANGEL', 953, '[{"nome":"CORTE DE CABELO","valor":40}]', '[]', '[{"forma":"Dinheiro","valor":20}]', '{"sinal":20}'),
      ascmd('K16', '2026-12-14', '09:00', '09:45', 'RANGEL', 954, '[{"nome":"CORTE DE CABELO","valor":40}]', '[]', '[]'),
      ascmd('K17', '2026-12-14', '10:00', '10:45', 'RANGEL', 955, '[{"nome":"CORTE DE CABELO","valor":40,"desconto":10},{"nome":"SOBRANCELHA","valor":10,"desconto":0}]',
            '[]', '[{"forma":"Pix","valor":40}]'),
      ascmd('K30', '2026-12-14', '16:30', '17:15', 'Saulo', 955, '[{"nome":"CORTE DE CABELO","valor":40}]', '[]', '[{"forma":"Pix","valor":40}]'),
      ascmd('K31', '2026-12-14', '17:15', '18:00', 'Saulo', 952, '[{"nome":"CORTE DE CABELO","valor":40}]', '[]', '[{"forma":"Pix","valor":40}]'),
      ascmd('K32', '2026-12-14', '18:15', '19:00', 'Saulo', 953, '[{"nome":"CORTE DE CABELO","valor":40}]', '[]', '[{"forma":"Pix","valor":40}]'),
      ascmd('K33', '2026-12-14', '19:00', '19:45', 'Saulo', 954, '[{"nome":"CORTE DE CABELO","valor":40}]', '[]', '[{"forma":"Pix","valor":40}]'),
      ascmd('K40', '2026-12-12', '09:00', '09:45', 'Saulo', 952, '[{"nome":"CORTE DE CABELO","valor":40}]', '[]', '[{"forma":"Pix","valor":40}]'))) $$;
create or replace function asmapa() returns jsonb language sql as $$
  select jsonb_build_object('mapa_prof', jsonb_build_object('Fulano Novo', asbarb('Rangel'))) $$;
-- os horários futuros (lote antigo) e o que o arquivo novo diz deles
create or replace function asfut(p_id text, p_dia text, p_hora text, p_prof text, n int) returns jsonb language sql as
$$ select jsonb_build_object('id', p_id, 'dia', p_dia, 'hora', p_hora, 'ate', null, 'profissional', p_prof,
     'cliente', 'Cliente Comanda ' || n, 'telefone', astel(n), 'servicos', jsonb_build_array('Barba')) $$;
create or replace function assum() returns jsonb language sql as $$
  select jsonb_build_object('parte', 'sumidos', 'dias', '["2027-06-07","2027-06-08"]'::jsonb, 'profissionais', '["Saulo","RANGEL"]'::jsonb,
    'presentes', '{"F1":["2027-06-07","09:00","Saulo"],"F3":["2027-06-08","09:30","RANGEL"],"F5":["2027-06-08","10:00","RANGEL"],"K1":["2026-12-14","09:00","Saulo"]}'::jsonb) $$;
-- o clube do arquivo: 11 pessoas
create or replace function asclube() returns jsonb language sql as $$
  select jsonb_build_object('parte', 'clube', 'arquivo', 'teste-completo.json', 'pessoas', jsonb_build_array(
    jsonb_build_object('telefone', astel(956), 'nome', 'Assinante 956', 'plano', 'Cabelo (ILIMITADO)', 'ativo', true, 'desde', '2026-03-10', 'cobrancas', jsonb_build_array(
      '{"id":"Q1","vencimento":"2026-12-10","dia":10,"valor":79.9,"pago":true,"pago_em":"2026-12-11","pix":true,"online":true}'::jsonb,
      '{"id":"Q7","vencimento":"2026-12-20","dia":10,"valor":79.9,"pago":true,"pago_em":null,"pix":false,"online":false}'::jsonb)),
    jsonb_build_object('telefone', astel(540), 'nome', 'Filho do 957', 'plano', 'Cabelo (ILIMITADO)', 'ativo', true, 'cobrancas', jsonb_build_array(
      '{"id":"Q2","vencimento":"2026-12-12","dia":12,"valor":70,"pago":true,"pago_em":"2026-12-12","pix":false,"online":true}'::jsonb)),
    jsonb_build_object('telefone', astel(958), 'nome', 'Assinante 958', 'plano', 'Cabelo (ILIMITADO)', 'ativo', true, 'cobrancas', jsonb_build_array(
      '{"id":"Q3","vencimento":"2026-12-05","dia":5,"valor":79.9,"pago":true,"pago_em":"2026-12-05","pix":true,"online":true}'::jsonb,
      '{"id":"Q4","vencimento":"2027-01-05","dia":5,"valor":79.9,"pago":false}'::jsonb,
      '{"id":"Q8","vencimento":"2026-12-28","dia":5,"valor":79.9,"pago":false,"recusada":true}'::jsonb)),
    jsonb_build_object('telefone', astel(959), 'nome', 'Assinante 959', 'plano', 'Cabelo (ILIMITADO)', 'ativo', false, 'cobrancas', '[]'::jsonb),
    jsonb_build_object('telefone', astel(952), 'nome', 'Cliente Comanda 952', 'plano', 'Cabelo+Barba (ILIMITADO)', 'ativo', true, 'desde', '2026-08-03', 'cartao', true,
      'cobrancas', jsonb_build_array(
      '{"id":"Q5","vencimento":"2026-12-05","dia":5,"valor":129.9,"pago":true,"pago_em":"2026-12-05","pix":true,"online":true}'::jsonb,
      '{"id":"Q6","vencimento":"2027-01-05","dia":5,"valor":129.9,"pago":false}'::jsonb)),
    jsonb_build_object('telefone', astel(953), 'nome', 'Cliente Comanda 953', 'plano', 'Plano Marciano', 'ativo', true, 'cobrancas', '[]'::jsonb),
    jsonb_build_object('telefone', astel(954), 'nome', 'Cliente Comanda 954', 'plano', 'Cabelo (ILIMITADO)', 'ativo', false, 'cobrancas', '[]'::jsonb),
    jsonb_build_object('telefone', astel(955), 'nome', 'Assinante 955', 'plano', 'Cabelo (ILIMITADO)', 'ativo', true, 'cobrancas', '[]'::jsonb),
    jsonb_build_object('telefone', '', 'nome', 'Sem Telefone Clube', 'plano', 'Cabelo (ILIMITADO)', 'ativo', true, 'cobrancas', '[]'::jsonb),
    jsonb_build_object('telefone', astel(541), 'nome', 'Assinante 541', 'plano', 'Cabelo (ILIMITADO)', 'ativo', false, 'cobrancas', '[]'::jsonb),
    jsonb_build_object('telefone', astel(956), 'nome', 'Assinante 956 de novo', 'plano', 'Cabelo (ILIMITADO)', 'ativo', true, 'cobrancas', '[]'::jsonb))) $$;
create or replace function asprod() returns jsonb language sql as $$
  select jsonb_build_object('parte', 'produtos', 'arquivo', 'teste-completo.json', 'produtos', '[
    {"nome":"POMADA","preco":35,"custo":12,"controla_estoque":true,"estoque":4,"comissao":10,"ativo":true,"ordem":1},
    {"nome":"Óleo de Barba 038","preco":45,"custo":20,"controla_estoque":false,"estoque":0,"comissao":0,"ativo":true,"ordem":2},
    {"nome":"oleo  de  barba 038","preco":45,"custo":20,"controla_estoque":false,"estoque":0,"comissao":0,"ativo":true,"ordem":3},
    {"nome":"","preco":10},
    {"nome":"Pomada VC","preco":50,"custo":0,"controla_estoque":false,"estoque":0,"comissao":10,"ativo":true,"ordem":4}]'::jsonb) $$;
create temp table as_ch as select asch(n) ch from unnest(array[952,953,954,955,956,957,958,959,540,541,542]) n;

-- ---------------------------------------------------------------- 0. o que já estava no painel
do $$
declare t0 timestamptz := '2026-12-10 12:00:00+00'; v uuid; pl uuid; pn text;
begin
  perform set_config('ag.fut', 'on', true);
  insert into ag_fut_lotes(id, barbearia_id, arquivo, de, ate, criado_em) values (asl0(), asb(), 'lote-antigo.json', '2026-12-14', '2026-12-20', t0);
  -- K30: veio de lá em aberto e ninguém mexeu; K31: mexido; K32: desmarcado no painel
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              origem, fut_lote, as_id, criado_em, atualizado_em)
  values (asb(), asbarb('Saulo'), 'Cliente Comanda 955', astel(955), asch(955), '2026-12-14', '16:30', '17:15', 45, 'agenda_servico', asl0(), 'K30', t0, t0)
  returning id into v;
  insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo)
  select v, s.id, s.nome, 45, 40, 'principal' from ag_servicos s where s.barbearia_id = asb() and s.nome = 'Corte de cabelo';
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              origem, fut_lote, as_id, criado_em, atualizado_em)
  values (asb(), asbarb('Saulo'), 'Cliente Comanda 952', astel(952), asch(952), '2026-12-14', '17:15', '18:00', 45, 'agenda_servico', asl0(), 'K31', t0, t0 + interval '1 hour');
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              origem, fut_lote, as_id, criado_em, atualizado_em, status)
  values (asb(), asbarb('Saulo'), 'Cliente Comanda 953', astel(953), asch(953), '2026-12-14', '18:15', '19:00', 45, 'agenda_servico', asl0(), 'K32', t0, t0, 'cancelado');
  -- K33: a mesma comanda já finalizada no painel (sem número de lá)
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              origem, criado_em, atualizado_em, status, total, obs)
  values (asb(), asbarb('Saulo'), 'Cliente Comanda 954', astel(954), asch(954), '2026-12-14', '19:00', '19:45', 45, 'painel', t0, t0, 'concluido', 40, 'as038-nativa');
  -- sábado 12/12 já veio pelo relatório do mês
  insert into ag_imp_meses(id, barbearia_id, origem, mes, inicio, fim, na_agenda) values (asm0(), asb(), 'agenda_servico', '2026-12-01', '2026-12-01', '2026-12-12', true);
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              origem, criado_em, atualizado_em, status, total, imp_mes_id)
  values (asb(), asbarb('Saulo'), 'Cliente do Historico', '', 'as:cliente do historico', '2026-12-12', '10:00', '10:45', 45, 'agenda_servico', t0, t0, 'concluido', 40, asm0());

  -- o clube: quem veio da lista antiga (033) e um contrato feito no painel
  insert into ag_imp_assin_lotes(id, barbearia_id, arquivo, posicao, fim_em, criado_em) values (asla(), asb(), 'planilha-antiga.xlsx', '2026-12-10', t0, t0);
  select p.id, p.nome into pl, pn from ag_planos p where p.id = ag_plano_match(asb(), 'Cabelo (ILIMITADO)');
  insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, plano, plano_id, valor, dia_vencimento, desde, status, cobranca, importado, imp_lote, atualizado_em, imp_em)
  values (asb(), 'Assinante 956', astel(956), asch(956), pn, pl, 79.90, 10, '2026-11-10', 'ativo', 'manual', true, asla(), t0, t0),
         (asb(), 'Assinante 957', astel(957), asch(957), pn, pl, 70.00, 12, '2026-11-12', 'ativo', 'manual', true, asla(), t0, t0),
         (asb(), 'Assinante 958', astel(958), asch(958), pn, pl, 79.90, 5,  '2026-11-05', 'ativo', 'manual', true, asla(), t0, t0),
         (asb(), 'Assinante 959', astel(959), asch(959), pn, pl, 79.90, 8,  '2026-11-08', 'ativo', 'manual', true, asla(), t0, t0),
         (asb(), 'Assinante 541', astel(541), asch(541), pn, pl, 79.90, 8,  '2026-11-08', 'ativo', 'manual', false, null, t0, null);
  insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, plano, plano_id, valor, dia_vencimento, desde, status, cancelado_em, cobranca, importado, imp_lote, atualizado_em, imp_em)
  values (asb(), 'Assinante 955', astel(955), asch(955), pn, pl, 79.90, 8, '2026-10-08', 'cancelado', '2026-12-01', 'manual', true, asla(), t0, t0);
  insert into ag_assinante_fones(barbearia_id, assinante_id, nome, telefone, telefone_chave)
  select asb(), s.id, 'Filho', astel(540), asch(540) from ag_assinantes s where s.barbearia_id = asb() and s.telefone_chave = asch(957);
  -- 957: dezembro em aberto no painel; 958: dezembro já pago no painel
  insert into ag_cobrancas(barbearia_id, assinante_chave, tipo, competencia, vencimento, valor, status, editada, imp_lote)
  values (asb(), asch(957), 'mensalidade', '2026-12-01', '2026-12-12', 70, 'aberta', true, asla());
  insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao, imp_lote)
  values (asb(), '2026-12-05', 79.90, asch(958), 'Pix', 'Mensalidade 12/2026', asla()) returning id into v;
  insert into ag_cobrancas(barbearia_id, assinante_chave, tipo, competencia, vencimento, valor, status, pago_em, forma_nome, receb_id, editada, imp_lote)
  values (asb(), asch(958), 'mensalidade', '2026-12-01', '2026-12-05', 79.90, 'paga', '2026-12-05', 'Pix', v, false, asla());
end $$;
create temp table as_base as select
  (select count(*) from ag_agendamentos where barbearia_id = asb()) ag,
  (select count(*) from ag_pagamentos where barbearia_id = asb()) pg,
  (select count(*) from ag_vendas_produtos where barbearia_id = asb()) vp,
  (select count(*) from ag_clientes where barbearia_id = asb()) cl,
  (select count(*) from ag_fut_lotes) lt,
  (select count(*) from ag_imp_assin_lotes) al,
  (select count(*) from ag_assinantes where barbearia_id = asb()) ass,
  (select count(*) from ag_cobrancas where barbearia_id = asb()) cob,
  (select count(*) from ag_clube_receb where barbearia_id = asb()) rc,
  (select count(*) from ag_produtos where barbearia_id = asb()) pr,
  (select estoque from ag_produtos where barbearia_id = asb() and nome = 'Pomada') est;

-- ---------------------------------------------------------------- 1. comandas: prévia
insert into asr select 'p1', ag_x_as_previa(asb(), ascarq());
select chk('038 prévia das comandas: 22 no arquivo, 13 entram, 1 sem profissional',
  (asv('p1')->>'ok')::boolean and (asv('p1')->>'previa')::boolean and ascn('p1', 'cmd', 'total') = 22
  and ascn('p1', 'cmd', 'entram') = 13 and ascn('p1', 'cmd', 'sem_profissional') = 1, asv('p1')->'cmd');
select chk('038 prévia: o que não entra, com o motivo de cada um',
  ascn('p1', 'cmd', 'invalidos') = 1 and ascn('p1', 'cmd', 'nao_lidas') = 1 and ascn('p1', 'cmd', 'ja_no_historico') = 1
  and ascn('p1', 'cmd', 'repetidas') = 1 and ascn('p1', 'cmd', 'desmarcado_no_painel') = 1 and ascn('p1', 'cmd', 'aberto_mexido') = 1
  and ascn('p1', 'cmd', 'ja_existe') = 1 and ascn('p1', 'cmd', 'sem_servico') = 1 and ascn('p1', 'cmd', 'ja_importados') = 0, asv('p1')->'cmd');
select chk('038 prévia: ajustadas, sem pagamento, sem telefone, clube, fora do cadastro e valor',
  ascn('p1', 'cmd', 'ajustadas') = 3 and ascn('p1', 'cmd', 'sem_pagamento') = 1 and ascn('p1', 'cmd', 'sem_telefone') = 1
  and ascn('p1', 'cmd', 'clube') = 1 and ascn('p1', 'cmd', 'fora_do_cadastro') = 1 and ascn('p1', 'cmd', 'produtos') = 2
  and ascn('p1', 'cmd', 'substituidos') = 1 and ascn('p1', 'cmd', 'valor_centavos') = 54400, asv('p1')->'cmd');
select chk('038 prévia: lista o profissional sem par e o serviço fora do cadastro',
  asv('p1')->'profissionais'->'Fulano Novo'->>'id' is null and (asv('p1')->'profissionais'->'Fulano Novo'->>'n')::int = 1
  and asv('p1')->'profissionais'->'RANGEL'->>'id' = asbarb('Rangel')::text
  and asv('p1')->'servicos'->'Servico Estranho'->>'id' is null
  and asv('p1')->'servicos'->'CORTE DE CABELO'->>'id' = (select id::text from ag_servicos where barbearia_id = asb() and nome = 'Corte de cabelo'),
  jsonb_build_object('p', asv('p1')->'profissionais', 's', asv('p1')->'servicos'));
select chk('038 prévia: lista quem ficou de fora (não lida, inválida, desmarcada, mexida, sem serviço)',
  (select count(*) from jsonb_array_elements(asv('p1')->'fora') x where x->>'t' in ('nao_lida', 'invalido', 'desmarcado_no_painel', 'aberto_mexido', 'sem_servico')) = 5
  and not (asv('p1') ? 'lote'), asv('p1')->'fora');
select chk('038 prévia não grava nada (nem lote, nem comanda, nem ficha; o horário em aberto continua)',
  (select b0.ag = (select count(*) from ag_agendamentos where barbearia_id = asb())
      and b0.pg = (select count(*) from ag_pagamentos where barbearia_id = asb())
      and b0.vp = (select count(*) from ag_vendas_produtos where barbearia_id = asb())
      and b0.cl = (select count(*) from ag_clientes where barbearia_id = asb())
      and b0.lt = (select count(*) from ag_fut_lotes) from as_base b0)
  and (asag('K30')).status = 'confirmado');

-- ---------------------------------------------------------------- 2. comandas: importar
insert into asr select 'lote', ag_x_as_importar(asb(), jsonb_build_object('parte', 'lote', 'arquivo', 'teste-completo.json', 'de', '2026-12-12', 'ate', '2027-06-08'));
select chk('038 importar: abre o lote do arquivo; sem lote as partes não entram',
  (asv('lote')->>'ok')::boolean and aslote() is not null
  and exists(select 1 from ag_fut_lotes where id = aslote() and arquivo = 'teste-completo.json' and de = '2026-12-12' and desfeito_em is null)
  and ag_x_as_importar(asb(), ascarq())->>'motivo' = 'lote'
  and ag_x_as_importar(asb(), ascarq() || jsonb_build_object('lote', gen_random_uuid()))->>'motivo' = 'lote'
  and ag_x_as_importar(asb(), jsonb_build_object('parte', 'xx', 'lote', aslote()))->>'motivo' = 'parte');
insert into asr select 'i1', ag_x_as_importar(asb(), ascarq() || asmapa() || jsonb_build_object('lote', aslote()));
select chk('038 importar com o profissional escolhido: 14 entram, R$ 582,00',
  (asv('i1')->>'ok')::boolean and ascn('i1', 'cmd', 'entram') = 14 and ascn('i1', 'cmd', 'sem_profissional') = 0
  and ascn('i1', 'cmd', 'valor_centavos') = 58200 and ascn('i1', 'cmd', 'substituidos') = 1
  and (select count(*) = 14 and sum(total) = 582 from ag_agendamentos where fut_lote = aslote() and as_imp_em is not null and status = 'concluido'),
  asv('i1')->'cmd');
select chk('038 K1: finalizada no dia e hora de lá, ligada ao cliente pelo telefone, Pix R$ 40 e comissão 50%',
  (select a.status = 'concluido' and a.origem = 'agenda_servico' and a.data = '2026-12-14' and a.inicio = '09:00' and a.fim = '09:45'
      and a.barbeiro_id = asbarb('Saulo') and a.cliente_chave = asch(952) and a.total = 40 and a.desconto = 0 and not a.is_clube
      and a.criado_em = '2026-12-14 09:00'::timestamp at time zone 'America/Sao_Paulo'
      and a.concluido_em = '2026-12-14 09:45'::timestamp at time zone 'America/Sao_Paulo' and a.atualizado_em = a.as_imp_em
      and (select count(*) = 1 and bool_and(i.nome = 'Corte de cabelo' and i.servico_id is not null and i.tipo = 'principal' and i.preco = 40
              and i.valor_final = 40 and i.comissao_pct = 50 and i.comissao_valor = 20 and i.duracao_min = 45) from ag_agendamento_servicos i where i.agendamento_id = a.id)
      and (select count(*) = 1 and bool_and(p.forma_nome = 'Pix' and p.forma_id is not null and p.valor = 40 and p.taxa_valor = 0 and p.data = '2026-12-14')
             from ag_pagamentos p where p.agendamento_id = a.id)
     from ag_agendamentos a where a.id = (asag('K1')).id));
select chk('038 K2: comanda do clube (R$ 0, sem pagamento, 60 min de clube, comissão zero)',
  (select a.is_clube and a.total = 0 and a.fim = '10:45'
      and (select count(*) = 1 and bool_and(i.is_clube and i.duracao_min = 60 and i.valor_final = 0 and i.comissao_pct = 0 and i.comissao_valor = 0)
             from ag_agendamento_servicos i where i.agendamento_id = a.id)
      and not exists(select 1 from ag_pagamentos p where p.agendamento_id = a.id)
     from ag_agendamentos a where a.id = (asag('K2')).id));
select chk('038 K3: dois serviços, produto pelo preço da unidade (2 x 30), duas formas, taxa do cartão e comissões',
  (select a.total = 110 and a.desconto = 0
      and (select count(*) = 2 and sum(i.valor_final) = 50 and sum(i.comissao_valor) = 24.51
              and count(*) filter (where i.tipo = 'principal' and i.nome = 'Corte de cabelo' and i.comissao_valor = 19.61) = 1
              and count(*) filter (where i.tipo = 'adicional' and i.nome = 'Sobrancelha' and i.comissao_valor = 4.90) = 1
             from ag_agendamento_servicos i where i.agendamento_id = a.id)
      and (select count(*) = 1 and bool_and(v.nome = 'Pomada' and v.produto_id is not null and v.qtd = 2 and v.preco_unit = 30 and v.total = 60
              and v.valor_final = 60 and v.comissao_pct = 20 and v.comissao_valor = 11.76 and v.barbeiro_id = asbarb('Saulo') and v.data = '2026-12-14')
             from ag_vendas_produtos v where v.agendamento_id = a.id)
      and (select count(*) = 2 and sum(p.valor) = 110 and sum(p.taxa_valor) = 2.17
              and count(*) filter (where p.forma_nome = 'Cartão Crédito' and p.valor = 70 and p.taxa_pct = 3.10) = 1 from ag_pagamentos p where p.agendamento_id = a.id)
     from ag_agendamentos a where a.id = (asag('K3')).id)
  and (select estoque = (select est from as_base) from ag_produtos where barbearia_id = asb() and nome = 'Pomada'));
select chk('038 K4 (pago a menos = desconto) e K17 (desconto de cada linha): o total é o que foi pago',
  (select a.total = 30 and a.desconto = 8 and a.fim = '14:45'
      and (select bool_and(i.preco = 38 and i.valor_final = 30 and i.comissao_valor = 15) from ag_agendamento_servicos i where i.agendamento_id = a.id)
     from ag_agendamentos a where a.id = (asag('K4')).id)
  and (select a.total = 40 and a.desconto = 10
      and (select count(*) filter (where i.nome = 'Corte de cabelo' and i.preco = 40 and i.valor_final = 30) = 1
              and count(*) filter (where i.nome = 'Sobrancelha' and i.valor_final = 10) = 1 from ag_agendamento_servicos i where i.agendamento_id = a.id)
     from ag_agendamentos a where a.id = (asag('K17')).id));
select chk('038 K5 (pago a mais): entra uma linha "Diferença" sem comissão, e o bloco vai até a próxima linha de lá',
  (select a.total = 45 and a.desconto = 0 and a.fim = '15:20' and a.duracao_min = 20
      and (select count(*) = 2 and sum(i.valor_final) = 45
              and count(*) filter (where i.nome = 'Diferença (Agenda Serviço)' and i.valor_final = 7 and i.comissao_valor = 0 and i.servico_id is null) = 1
             from ag_agendamento_servicos i where i.agendamento_id = a.id)
      and (select sum(p.valor) = 45 from ag_pagamentos p where p.agendamento_id = a.id)
     from ag_agendamentos a where a.id = (asag('K5')).id));
select chk('038 K7 (profissional escolhido), K9 (serviço, produto e forma fora do cadastro) e K10 (sem telefone)',
  (asag('K7')).barbeiro_id = asbarb('Rangel')
  and (select a.total = 45
      and (select bool_and(i.servico_id is null and i.nome = 'Servico Estranho' and i.valor_final = 25 and i.comissao_pct = 50) from ag_agendamento_servicos i where i.agendamento_id = a.id)
      and (select bool_and(v.produto_id is null and v.nome = 'Cera Desconhecida' and v.total = 20) from ag_vendas_produtos v where v.agendamento_id = a.id)
      and (select bool_and(p.forma_id is null and p.forma_nome = 'Permuta' and p.valor = 45 and p.taxa_valor = 0) from ag_pagamentos p where p.agendamento_id = a.id)
     from ag_agendamentos a where a.id = (asag('K9')).id)
  and (asag('K10')).cliente_chave = 'as:sem telefone comanda' and (asag('K10')).cliente_telefone = '');
select chk('038 K13 (finalizada antes da hora, hoje), K15 (sinal online) e K16 (sem pagamento = "Não informada")',
  (select a.status = 'concluido' and a.data = '2026-12-15' and a.inicio = '11:00' and a.criado_em <= a.as_imp_em and a.concluido_em <= a.as_imp_em
     from ag_agendamentos a where a.id = (asag('K13')).id)
  and (select a.total = 40 and (select count(*) = 2 and sum(p.valor) = 40 and count(*) filter (where p.forma_nome = 'Sinal online' and p.valor = 20) = 1
                                  from ag_pagamentos p where p.agendamento_id = a.id)
     from ag_agendamentos a where a.id = (asag('K15')).id)
  and (select a.total = 40 and (select count(*) = 1 and bool_and(p.forma_nome = 'Não informada' and p.valor = 40) from ag_pagamentos p where p.agendamento_id = a.id)
     from ag_agendamentos a where a.id = (asag('K16')).id));
select chk('038 K30: o horário em aberto que veio de lá deu lugar à comanda; K31 (mexido) e K32 (desmarcado) ficam como estavam',
  (select count(*) = 1 and bool_and(a.status = 'concluido' and a.fut_lote = aslote() and a.total = 40) from ag_agendamentos a where a.barbearia_id = asb() and a.as_id = 'K30')
  and (select count(*) = 1 and bool_and(a.status = 'confirmado' and a.fut_lote = asl0()) from ag_agendamentos a where a.barbearia_id = asb() and a.as_id = 'K31')
  and (select count(*) = 1 and bool_and(a.status = 'cancelado') from ag_agendamentos a where a.barbearia_id = asb() and a.as_id = 'K32')
  and (select count(*) = 1 from ag_agendamentos a where a.barbearia_id = asb() and a.barbeiro_id = asbarb('Saulo') and a.data = '2026-12-14' and a.inicio = '19:00')
  and not exists(select 1 from ag_agendamentos a where a.barbearia_id = asb() and a.as_id in ('K6', 'K8', 'K14', 'K40')));
select chk('038 os pagamentos de cada comanda somam o total dela, e as linhas também',
  not exists(select 1 from ag_agendamentos a where a.fut_lote = aslote() and a.as_imp_em is not null
     and (a.total <> coalesce((select sum(p.valor) from ag_pagamentos p where p.agendamento_id = a.id), 0)
       or a.total <> coalesce((select sum(i.valor_final) from ag_agendamento_servicos i where i.agendamento_id = a.id), 0)
                   + coalesce((select sum(v.valor_final) from ag_vendas_produtos v where v.agendamento_id = a.id), 0))));
select chk('038 fichas dos clientes com telefone criadas; nenhuma mensagem, aviso ou notificação saiu',
  (select count(*) = 4 from ag_clientes where barbearia_id = asb() and chave in (asch(952), asch(953), asch(954), asch(955)))
  and asquieto());
select chk('038 o Relatório do dia 14/12 soma as comandas que vieram (serviços, produtos e taxas)',
  (select (r->>'ok')::boolean from ag_x_relatorio(asb(), '{"de":"2026-12-14","ate":"2026-12-14"}') r)
  and (select coalesce(sum(i.valor_final), 0) = 426 from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
        where g.fut_lote = aslote() and g.as_imp_em is not null and g.data = '2026-12-14' and not i.is_clube)
  and (select coalesce(sum(v.valor_final), 0) = 80 from ag_vendas_produtos v join ag_agendamentos g on g.id = v.agendamento_id where g.fut_lote = aslote()));
insert into asr select 'i2', ag_x_as_importar(asb(), ascarq() || asmapa() || jsonb_build_object('lote', aslote()));
select chk('038 importar o mesmo arquivo de novo não duplica (14 já importadas, nenhuma entra)',
  (asv('i2')->>'ok')::boolean and ascn('i2', 'cmd', 'entram') = 0 and ascn('i2', 'cmd', 'ja_importados') = 14
  and (select count(*) = 14 from ag_agendamentos where fut_lote = aslote() and as_imp_em is not null)
  and (select (resumo->'cmd'->>'entram')::int = 14 and (resumo->'cmd'->>'valor_centavos')::int = 58200 from ag_fut_lotes where id = aslote()), asv('i2')->'cmd');
select chk('038 pedaço grande demais e arquivo torto são recusados',
  ag_x_as_previa(asb(), jsonb_build_object('parte', 'comandas', 'comandas', (select jsonb_agg(ascmd('Z' || g, '2026-12-14', '09:00', null, 'Saulo', 952, '[]', '[]', '[]')) from generate_series(1, 301) g)))->>'motivo' = 'pedaco_grande'
  and ag_x_as_previa(asb(), '{"parte":"comandas","comandas":{"a":1}}')->>'motivo' = 'arquivo'
  and ag_x_as_previa(asb(), '{"parte":"nada"}')->>'motivo' = 'parte');
select chk('038 só o dono: a equipe não chama as ações; o painel chega nelas; quem está de fora não executa as funções',
  not ag_adm_permite_extra(asb(), '{"papel":"equipe","perms":{"config":true,"agendar":true,"relatorios":true,"caixa":true,"clube":true}}', 'as_previa', '{}')
  and not ag_adm_permite_extra(asb(), '{"papel":"equipe","perms":{"config":true}}', 'as_importar', '{}')
  and ag_adm_exec_extra(asb(), 'as_previa', '{"parte":"nada"}')->>'motivo' = 'parte'
  and ag_adm_exec_extra(asb(), 'as_importar', '{"parte":"comandas"}')->>'motivo' = 'lote'
  and not has_function_privilege('anon', 'ag_as_comandas(uuid, jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_x_as_importar(uuid, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'ag_as_clube(uuid, jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_as_tirar(uuid, uuid[])', 'execute'));

-- ---------------------------------------------------------------- 3. o que sumiu de lá
insert into asr select 'f0', ag_x_fut_importar(asb(), jsonb_build_object('arquivo', 'lote-futuro-antigo.json', 'de', '2027-06-07', 'ate', '2027-06-09',
  'agendamentos', jsonb_build_array(
    asfut('F1', '2027-06-07', '09:00', 'Saulo', 956), asfut('F2', '2027-06-07', '10:00', 'Saulo', 957), asfut('F3', '2027-06-08', '09:00', 'RANGEL', 958),
    asfut('F4', '2027-06-07', '11:00', 'Saulo', 959), asfut('F5', '2027-06-08', '10:00', 'Saulo', 952), asfut('F6', '2027-06-09', '09:00', 'Saulo', 953),
    asfut('F7', '2027-06-07', '09:00', 'Gustavo', 954)), 'bloqueios', '[]'::jsonb));
do $$ begin
  perform set_config('ag.fut', 'on', true);
  update ag_agendamentos set obs = 'mexido no painel', atualizado_em = criado_em + interval '1 hour' where barbearia_id = asb() and as_id = 'F4';
end $$;
insert into asr select 's0', ag_x_as_previa(asb(), assum());
select chk('038 o que sumiu de lá, prévia: 1 sumiu, 2 mudaram, 1 mexido fica; nada sai',
  ascn('f0', 'ag', 'entram') = 7 and (asv('s0')->>'ok')::boolean and (asv('s0')->>'previa')::boolean
  and (asv('s0')->>'sumiram')::int = 1 and (asv('s0')->>'mudaram')::int = 2 and (asv('s0')->>'mexidos')::int = 1
  and (select count(*) = 7 from ag_agendamentos where barbearia_id = asb() and as_id like 'F_' and status = 'confirmado'), asv('s0'));
insert into asr select 's1', ag_x_as_importar(asb(), assum() || jsonb_build_object('lote', aslote()));
select chk('038 o que sumiu de lá: saem o que não existe mais (F2) e os que mudaram de hora (F3) ou de profissional (F5)',
  (asv('s1')->>'ok')::boolean and (asv('s1')->>'tirados')::int = 3 and not (asv('s1')->>'resta')::boolean
  and not exists(select 1 from ag_agendamentos where barbearia_id = asb() and as_id in ('F2', 'F3', 'F5'))
  and (select (resumo->>'sumidos')::int = 3 from ag_fut_lotes where id = aslote())
  and not exists(select 1 from ag_wa_saida w where w.barbearia_id = asb() and w.chave in (asch(957), asch(958), asch(952)) and w.status = 'pendente'
                    and not exists(select 1 from ag_agendamentos a where a.id = w.ref_id)), asv('s1'));
select chk('038 ficam: o que continua igual (F1), o mexido (F4), o dia que o arquivo não leu (F6) e o profissional que não veio (F7)',
  (select count(*) = 4 and bool_and(status = 'confirmado') from ag_agendamentos where barbearia_id = asb() and as_id in ('F1', 'F4', 'F6', 'F7'))
  and (asag('K31')).status = 'confirmado'
  and ag_x_as_importar(asb(), (assum() - 'presentes') || jsonb_build_object('lote', aslote()))->>'motivo' = 'arquivo'
  and ag_x_as_importar(asb(), assum() || jsonb_build_object('lote', gen_random_uuid()))->>'motivo' = 'lote');
insert into asr select 'f1', ag_x_fut_importar(asb(), jsonb_build_object('lote', aslote(),
  'agendamentos', jsonb_build_array(asfut('F1', '2027-06-07', '09:00', 'Saulo', 956), asfut('F3', '2027-06-08', '09:30', 'RANGEL', 958),
                                    asfut('F5', '2027-06-08', '10:00', 'RANGEL', 952)), 'bloqueios', '[]'::jsonb));
select chk('038 os que mudaram entram de novo no lugar certo, no lote novo; nada sai para ninguém',
  ascn('f1', 'ag', 'entram') = 2 and ascn('f1', 'ag', 'ja_importados') = 1
  and (asag('F3')).inicio = '09:30' and (asag('F3')).fut_lote = aslote() and (asag('F5')).barbeiro_id = asbarb('Rangel')
  and asquieto(), asv('f1')->'ag');

-- ---------------------------------------------------------------- 4. clube
insert into asr select 'c0', ag_x_as_previa(asb(), asclube());
select chk('038 clube, prévia: 11 pessoas, 1 contrato novo, 4 baixas (R$ 359,70), 1 já paga',
  (asv('c0')->>'ok')::boolean and ascn('c0', 'clube', 'total') = 11 and ascn('c0', 'clube', 'novos') = 1 and ascn('c0', 'clube', 'baixas') = 4
  and ascn('c0', 'clube', 'segundas') = 1 and ascn('c0', 'clube', 'ja_pagas') = 1 and ascn('c0', 'clube', 'valor_centavos') = 35970
  and ascn('c0', 'clube', 'ja_no_painel') = 5, asv('c0')->'clube');
select chk('038 clube, prévia: sem telefone, repetido, sem plano, inativo, voltou, saiu, em aberto e recusada',
  ascn('c0', 'clube', 'sem_telefone') = 1 and ascn('c0', 'clube', 'repetidos') = 1 and ascn('c0', 'clube', 'sem_plano') = 1
  and ascn('c0', 'clube', 'inativos') = 1 and ascn('c0', 'clube', 'voltaram') = 1 and ascn('c0', 'clube', 'sairam') = 2
  and ascn('c0', 'clube', 'encerrados') = 0 and ascn('c0', 'clube', 'abertas_la') = 2 and ascn('c0', 'clube', 'recusadas') = 1
  and (select count(*) from jsonb_array_elements(asv('c0')->'fora') x where x->>'t' in ('sem_telefone', 'sem_plano', 'voltou', 'saiu')) = 5, asv('c0'));
select chk('038 clube, prévia não grava nada (contratos, cobranças, recebimentos e lista do clube como estavam)',
  (select b0.ass = (select count(*) from ag_assinantes where barbearia_id = asb())
      and b0.cob = (select count(*) from ag_cobrancas where barbearia_id = asb())
      and b0.rc = (select count(*) from ag_clube_receb where barbearia_id = asb())
      and b0.al = (select count(*) from ag_imp_assin_lotes) from as_base b0)
  and ascl() is null and (ascob(957, '2026-12-01')).status = 'aberta');
insert into asr select 'c1', ag_x_as_importar(asb(), asclube() || jsonb_build_object('lote', aslote()));
select chk('038 clube: mensalidade paga lá e sem registro no painel vira cobrança paga (dia e forma de lá)',
  (asv('c1')->>'ok')::boolean and ascn('c1', 'clube', 'baixas') = 4
  and (select c.status = 'paga' and c.pago_em = '2026-12-11' and c.forma_nome = 'Pix' and c.valor = 79.90 and c.vencimento = '2026-12-10'
          and not c.editada and c.imp_lote = ascl()
          and exists(select 1 from ag_clube_receb r where r.id = c.receb_id and r.data = '2026-12-11' and r.valor = 79.90 and r.forma_nome = 'Pix'
                        and r.as_id = 'Q1' and r.imp_lote = ascl() and r.descricao = 'Mensalidade 12/2026')
     from ag_cobrancas c where c.id = (ascob(956, '2026-12-01')).id), asv('c1')->'clube');
select chk('038 clube: segunda cobrança paga no mesmo mês entra como avulsa, no dia de hoje (não veio o dia)',
  (select count(*) = 1 and bool_and(c.status = 'paga' and c.valor = 79.90 and c.pago_em = '2026-12-15' and c.forma_nome = 'Na barbearia' and c.imp_lote = ascl()
              and exists(select 1 from ag_clube_receb r where r.id = c.receb_id and r.as_id = 'Q7' and r.data = '2026-12-15'))
     from ag_cobrancas c where c.barbearia_id = asb() and c.assinante_chave = asch(956) and c.tipo = 'avulsa'));
select chk('038 clube: a que estava em aberto no painel recebe baixa (pelo telefone extra do plano), sem virar outra cobrança',
  (select c.status = 'paga' and c.pago_em = '2026-12-12' and c.forma_nome = 'Cartão' and c.valor = 70 and c.imp_lote = asla()
          and exists(select 1 from ag_clube_receb r where r.id = c.receb_id and r.as_id = 'Q2' and r.valor = 70 and r.assinante_chave = asch(957) and r.imp_lote = ascl())
     from ag_cobrancas c where c.id = (ascob(957, '2026-12-01')).id)
  and (select count(*) = 1 from ag_cobrancas where barbearia_id = asb() and assinante_chave = asch(957))
  and not exists(select 1 from ag_assinantes where barbearia_id = asb() and telefone_chave = asch(540)));
select chk('038 clube: o que já estava pago no painel não muda (958); o cancelado continua cancelado (955)',
  (select c.status = 'paga' and c.imp_lote = asla() and (select r.as_id is null and r.imp_lote = asla() from ag_clube_receb r where r.id = c.receb_id)
     from ag_cobrancas c where c.id = (ascob(958, '2026-12-01')).id)
  and (select count(*) = 1 from ag_clube_receb where barbearia_id = asb() and assinante_chave = asch(958))
  and (select count(*) = 1 from ag_cobrancas where barbearia_id = asb() and assinante_chave = asch(958))
  and (asas(955)).status = 'cancelado');
select chk('038 clube: contrato novo com o plano, valor e dia de lá, começando na primeira cobrança que veio; o site não cobra',
  (select s.status = 'ativo' and s.plano = 'Cabelo + Barba (ilimitado)' and s.valor = 129.90 and s.dia_vencimento = 5 and s.desde = '2026-12-05'
          and s.importado and s.cobranca = 'manual' and s.forma_pagamento = 'cartao' and s.imp_lote = ascl() and s.obs like '%03/08/2026%'
     from ag_assinantes s where s.id = (asas(952)).id)
  and (select c.status = 'paga' and c.pago_em = '2026-12-05' and not c.editada and c.valor = 129.90 from ag_cobrancas c where c.id = (ascob(952, '2026-12-01')).id)
  and (select count(*) = 1 and bool_and(x.status = 'aberta' and x.vencimento = '2027-01-05' and x.valor = 129.90)
         from ag_cob_ciclos(asb(), '2027-01-01', '2027-01-31', asch(952)) x)
  and not ag_pag_clube_on(asb(), asch(952))
  and not exists(select 1 from ag_assinantes where barbearia_id = asb() and telefone_chave in (asch(953), asch(954))));
select chk('038 clube: quem saiu de lá continua ativo no painel enquanto o dono não mandar encerrar',
  ascn('c1', 'clube', 'sairam') = 2 and ascn('c1', 'clube', 'encerrados') = 0
  and (asas(959)).status = 'ativo' and (asas(541)).status = 'ativo'
  and (select count(*) = 2 and count(*) filter (where (x->>'encerra')::boolean) = 0 from jsonb_array_elements(asv('c1')->'fora') x where x->>'t' = 'saiu'));
select chk('038 clube: o lote guarda o resumo e os recebimentos (4, R$ 359,70)',
  (select (resumo->'clube'->>'baixas')::int = 4 and (resumo->'clube'->>'valor_centavos')::int = 35970 and ascl() is not null from ag_fut_lotes where id = aslote())
  and (select count(*) = 4 and sum(valor) = 359.70 from ag_clube_receb where barbearia_id = asb() and imp_lote = ascl())
  and exists(select 1 from ag_imp_assin_lotes where id = ascl() and fim_em is not null and desfeito_em is null));
insert into asr select 'c2', ag_x_as_importar(asb(), asclube() || jsonb_build_object('lote', aslote()));
select chk('038 clube: importar de novo não duplica (5 já pagas, nenhuma baixa, nenhum contrato novo)',
  (asv('c2')->>'ok')::boolean and ascn('c2', 'clube', 'baixas') = 0 and ascn('c2', 'clube', 'ja_pagas') = 5 and ascn('c2', 'clube', 'novos') = 0
  and ascn('c2', 'clube', 'ja_no_painel') = 6
  and (select count(*) = 4 from ag_clube_receb where barbearia_id = asb() and imp_lote = ascl()), asv('c2')->'clube');
insert into asr select 'c3', ag_x_as_importar(asb(), asclube() || jsonb_build_object('lote', aslote(), 'encerrar', true));
select chk('038 clube com "encerrar quem saiu": encerra só quem veio da lista de lá (959); o contrato feito no painel fica (541)',
  ascn('c3', 'clube', 'sairam') = 2 and ascn('c3', 'clube', 'encerrados') = 1
  and (asas(959)).status = 'cancelado' and (asas(959)).cancelado_em = '2026-12-15' and (asas(541)).status = 'ativo'
  and (select jsonb_array_length(resumo->'clube_encerrados') = 1 and resumo->>'clube_encerrados_em' = '2026-12-15' from ag_fut_lotes where id = aslote()), asv('c3'));
select chk('038 clube: pedaço grande demais e arquivo torto são recusados',
  ag_x_as_previa(asb(), jsonb_build_object('parte', 'clube', 'pessoas', (select jsonb_agg(jsonb_build_object('telefone', '', 'ativo', false)) from generate_series(1, 151))))->>'motivo' = 'pedaco_grande'
  and ag_x_as_previa(asb(), '{"parte":"clube"}')->>'motivo' = 'arquivo');

-- ---------------------------------------------------------------- 5. produtos
insert into asr select 'd0', ag_x_as_previa(asb(), asprod());
select chk('038 produtos, prévia: 1 novo, 1 diferente (lista o preço daqui e o de lá), 2 iguais, 1 inválido; nada grava',
  (asv('d0')->>'ok')::boolean and ascn('d0', 'prod', 'total') = 5 and ascn('d0', 'prod', 'novos') = 1 and ascn('d0', 'prod', 'diferentes') = 1
  and ascn('d0', 'prod', 'iguais') = 2 and ascn('d0', 'prod', 'invalidos') = 1
  and (asv('d0')->'diferentes'->0->>'nome') = 'Pomada' and (asv('d0')->'diferentes'->0->>'preco_la')::numeric = 35
  and (select b0.pr = (select count(*) from ag_produtos where barbearia_id = asb()) from as_base b0), asv('d0'));
insert into asr select 'd1', ag_x_as_importar(asb(), asprod() || jsonb_build_object('lote', aslote()));
select chk('038 produtos: o que não existe é criado (preço, custo, comissão); o que já existe não muda',
  ascn('d1', 'prod', 'novos') = 1 and ascn('d1', 'prod', 'diferentes') = 1
  and (select count(*) = 1 and bool_and(p.preco = 45 and p.custo = 20 and p.estoque is null and p.comissao_pct = 0 and p.ativo and p.fut_lote = aslote())
         from ag_produtos p where p.barbearia_id = asb() and p.nome = 'Óleo de Barba 038')
  and (select p.preco = 30 and p.custo is null and p.estoque = (select est from as_base) from ag_produtos p where p.barbearia_id = asb() and p.nome = 'Pomada'), asv('d1'));
insert into asr select 'd2', ag_x_as_importar(asb(), asprod() || jsonb_build_object('lote', aslote(), 'atualizar', true));
select chk('038 produtos com "atualizar": preço, custo e estoque passam a ser os de lá; nada duplica',
  ascn('d2', 'prod', 'novos') = 0 and ascn('d2', 'prod', 'atualizados') = 1 and ascn('d2', 'prod', 'iguais') = 3
  and (select p.preco = 35 and p.custo = 12 and p.estoque = 4 and p.fut_lote is null from ag_produtos p where p.barbearia_id = asb() and p.nome = 'Pomada')
  and (select count(*) = 1 from ag_produtos p where p.barbearia_id = asb() and ag_imp_k(p.nome) = ag_imp_k('Óleo de Barba 038')), asv('d2'));

-- ---------------------------------------------------------------- 6. lotes e desfazer
insert into asr select 'l1', (select x from jsonb_array_elements(ag_x_fut_lotes(asb(), '{}')->'lotes') x where x->>'id' = aslote()::text);
select chk('038 a lista de importações mostra o lote com cada parte (comandas, clube, produtos e horários)',
  (asv('l1')->>'comandas')::int = 14 and (asv('l1')->>'comandas_valor')::numeric = 582 and (asv('l1')->>'agendamentos')::int = 2
  and (asv('l1')->>'atendidos')::int = 0 and (asv('l1')->>'clube_recebimentos')::int = 4 and (asv('l1')->>'clube_valor')::numeric = 359.70
  and (asv('l1')->>'clube_contratos')::int = 1 and (asv('l1')->>'produtos')::int = 1
  and not (asv('l1')->'resumo' ? 'clube_lote') and not (asv('l1')->'resumo' ? 'clube_encerrados'), asv('l1'));
do $$ begin
  perform set_config('ag.fut', 'on', true);
  update ag_agendamentos set obs = 'mexida no painel', atualizado_em = clock_timestamp() + interval '1 second' where barbearia_id = asb() and as_id = 'K12';
end $$;
insert into asr select 'u1', ag_x_fut_desfazer(asb(), jsonb_build_object('lote', aslote(), 'limite', 10));
insert into asr select 'u2', ag_x_fut_desfazer(asb(), jsonb_build_object('lote', aslote(), 'limite', 10));
select chk('038 desfazer em partes: tira as comandas em que ninguém mexeu (13) e os horários (2); a mexida fica',
  (asv('u1')->>'resta')::boolean and (asv('u1')->>'tirados')::int = 10 and (asv('u2')->>'ok')::boolean and not coalesce((asv('u2')->>'resta')::boolean, false)
  and (asv('u2')->>'tirados')::int = 15 and (asv('u2')->>'ficaram')::int = 1
  and (select count(*) = 1 and bool_and(as_id = 'K12' and status = 'concluido') from ag_agendamentos where fut_lote = aslote())
  and (select count(*) = 1 from ag_pagamentos p join ag_agendamentos a on a.id = p.agendamento_id where a.barbearia_id = asb() and a.as_id like 'K%' and a.as_imp_em is not null)
  and not exists(select 1 from ag_vendas_produtos v where v.barbearia_id = asb() and v.nome in ('Pomada', 'Cera Desconhecida') and v.data = '2026-12-14' and v.barbeiro_id = asbarb('Saulo'))
  and exists(select 1 from ag_fut_lotes where id = aslote() and desfeito_em is not null), jsonb_build_object('u1', asv('u1'), 'u2', asv('u2')));
select chk('038 desfazer: o clube volta (a criada some, a que recebeu baixa volta a ficar em aberto, o que já era do painel não muda)',
  (asv('u2')->>'clube')::int = 4 and (asv('u2')->>'contratos')::int = 1 and (asv('u2')->>'contratos_ficaram')::int = 0 and (asv('u2')->>'contratos_voltaram')::int = 1
  and (ascob(956, '2026-12-01')).id is null
  and not exists(select 1 from ag_cobrancas where barbearia_id = asb() and assinante_chave = asch(956))
  and (select c.status = 'aberta' and c.pago_em is null and c.receb_id is null and c.forma_nome is null and c.valor = 70 and c.imp_lote = asla()
         from ag_cobrancas c where c.id = (ascob(957, '2026-12-01')).id)
  and (ascob(958, '2026-12-01')).status = 'paga'
  and (select count(*) = 1 from ag_clube_receb where barbearia_id = asb() and assinante_chave in (select ch from as_ch))
  and (asas(952)).id is null and (asas(959)).status = 'ativo' and (asas(959)).cancelado_em is null and (asas(541)).status = 'ativo'
  and (select count(*) = 6 from ag_assinantes where barbearia_id = asb() and telefone_chave in (select ch from as_ch))
  and exists(select 1 from ag_imp_assin_lotes l where l.desfeito_em is not null and l.arquivo = 'Leitura completa do Agenda Serviço')
  and exists(select 1 from ag_imp_assin_lotes l where l.id = asla() and l.desfeito_em is null), asv('u2'));
select chk('038 desfazer: o produto criado sai; o que foi atualizado e o que saiu por ter sumido de lá não voltam; o lote antigo não muda',
  (asv('u2')->>'produtos')::int = 1
  and not exists(select 1 from ag_produtos where barbearia_id = asb() and nome = 'Óleo de Barba 038')
  and (select preco = 35 from ag_produtos where barbearia_id = asb() and nome = 'Pomada')
  and not exists(select 1 from ag_agendamentos where barbearia_id = asb() and as_id in ('F2', 'F3', 'F5', 'K30'))
  and (select count(*) = 4 from ag_agendamentos where barbearia_id = asb() and as_id in ('F1', 'F4', 'F6', 'F7') and status = 'confirmado')
  and (asag('K31')).status = 'confirmado' and (asag('K32')).status = 'cancelado'
  and asquieto()
  and not exists(select 1 from ag_wa_saida w where w.barbearia_id = asb() and w.chave in (select ch from as_ch) and w.status = 'pendente'
                    and not exists(select 1 from ag_agendamentos a where a.id = w.ref_id)));
select chk('038 lote desfeito não recebe mais nada',
  ag_x_as_importar(asb(), ascarq() || jsonb_build_object('lote', aslote()))->>'motivo' = 'lote'
  and ag_x_as_importar(asb(), asclube() || jsonb_build_object('lote', aslote()))->>'motivo' = 'lote'
  and ag_x_as_importar(asb(), asprod() || jsonb_build_object('lote', aslote()))->>'motivo' = 'lote');

-- ---------------------------------------------------------------- 6b. o que a revisão independente apontou
insert into as_ch select asch(n) from unnest(array[545,546,547,548,549]) n;
create or replace function asrpes(n int, p_ativo boolean, p_cob jsonb) returns jsonb language sql as
$$ select jsonb_build_object('telefone', astel(n), 'nome', 'Assinante ' || n, 'plano', 'Cabelo (ILIMITADO)', 'ativo', p_ativo,
                             'desde', '2026-11-05', 'cobrancas', p_cob) $$;
create or replace function asrcob(p_id text, p_venc text, p_pg text) returns jsonb language sql as
$$ select jsonb_build_object('id', p_id, 'vencimento', p_venc, 'valor', 79.9, 'pago', true, 'pago_em', p_pg, 'pix', true) $$;
-- arquivo mais antigo que outro já trazido para os mesmos dias
insert into asr values ('rl1', ag_x_as_importar(asb(), '{"parte":"lote","arquivo":"rev1.json","de":"2026-12-10","ate":"2026-12-15","gerado_em":"2026-12-15T12:00:00Z"}'));
select chk('038 revisão: arquivo mais antigo que outro já trazido para os mesmos dias é recusado (prévia e importar)',
  (asv('rl1')->>'ok')::boolean
  and ag_x_as_previa(asb(), '{"parte":"idade","de":"2026-12-14","ate":"2026-12-20","gerado_em":"2026-12-15T09:00:00Z"}')->>'motivo' = 'arquivo_antigo'
  and ag_x_as_importar(asb(), '{"parte":"lote","arquivo":"velho.json","de":"2026-12-14","ate":"2026-12-20","gerado_em":"2026-12-15T09:00:00Z"}')->>'motivo' = 'arquivo_antigo'
  and (ag_x_as_previa(asb(), '{"parte":"idade","de":"2026-12-14","ate":"2026-12-20","gerado_em":"2026-12-15T13:00:00Z"}')->>'ok')::boolean
  and (ag_x_as_previa(asb(), '{"parte":"idade","de":"2026-12-16","ate":"2026-12-20","gerado_em":"2026-12-15T09:00:00Z"}')->>'ok')::boolean
  and (ag_x_as_previa(asb(), '{"parte":"idade","de":"2026-12-14","ate":"2026-12-20"}')->>'ok')::boolean
  and (select count(*) = 1 from ag_fut_lotes where arquivo in ('rev1.json', 'velho.json')), asv('rl1'));
-- o mesmo horário em aberto aqui, sem ter vindo de lá
do $$ begin
  perform set_config('ag.fut', 'on', true);
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min,
                              origem, criado_em, atualizado_em, status, obs)
  values (asb(), asbarb('Saulo'), 'Cliente Comanda 545', astel(545), asch(545), '2026-12-14', '20:00', '20:45', 45, 'painel', now(), now(), 'confirmado', 'as038-nativa');
end $$;
insert into asr values ('rc', ag_x_as_importar(asb(), jsonb_build_object('parte', 'comandas', 'lote', asv('rl1')->>'lote', 'arquivo', 'rev1.json',
  'de', '2026-12-10', 'ate', '2026-12-15', 'comandas', jsonb_build_array(
    ascmd('RV1', '2026-12-14', '20:00', '20:45', 'Saulo', 545, '[{"nome":"CORTE DE CABELO","valor":40}]', '[]', '[{"forma":"Pix","valor":40}]'),
    ascmd('RV2', '2026-12-11', '09:00', '09:45', 'Saulo', 545, '[{"nome":"CORTE DE CABELO","valor":40}]', '[]', '[{"forma":"Pix","valor":40}]')))));
select chk('038 revisão: comanda de horário que está em aberto aqui (sem ter vindo de lá) não entra ao lado; a outra entra',
  (asv('rc')->>'ok')::boolean and ascn('rc', 'cmd', 'aberto_aqui') = 1 and ascn('rc', 'cmd', 'entram') = 1
  and (asag('RV1')).id is null and (asag('RV2')).status = 'concluido'
  and exists(select 1 from jsonb_array_elements(asv('rc')->'fora') f where f->>'t' = 'aberto_aqui'), asv('rc')->'cmd');
select chk('038 revisão: levar o mês do Histórico por cima de dias que a extensão já trouxe é recusado',
  ag_x_imp_agenda(asb(), '{"mes":"2026-12"}')->>'motivo' = 'as_comandas', ag_x_imp_agenda(asb(), '{"mes":"2026-12"}'));
-- clube: quem já saiu de lá, segunda cobrança em arquivo posterior e desfazer de quem foi encerrado
insert into asr values ('rk1', ag_x_as_importar(asb(), jsonb_build_object('parte', 'clube', 'lote', asv('rl1')->>'lote', 'arquivo', 'rev1.json',
  'pessoas', jsonb_build_array(asrpes(546, true, jsonb_build_array(asrcob('RV-C1', '2026-12-05', '2026-12-05'))),
                               asrpes(547, false, jsonb_build_array(asrcob('RV-C3', '2026-12-03', '2026-12-03'))),
                               asrpes(548, true, '[]'::jsonb)))));
select chk('038 revisão: quem já saiu de lá e não tem contrato aqui: só o pagamento entra no clube (sem contrato e sem cobrança)',
  (asv('rk1')->>'ok')::boolean and ascn('rk1', 'clube', 'inativos') = 1 and ascn('rk1', 'clube', 'baixas_sairam') = 1
  and ascn('rk1', 'clube', 'baixas') = 2 and ascn('rk1', 'clube', 'valor_centavos') = 15980
  and (select count(*) = 1 and bool_and(assinante_chave is null and valor = 79.9 and forma_nome = 'Pix') from ag_clube_receb where as_id = 'RV-C3')
  and (asas(547)).id is null and not exists(select 1 from ag_cobrancas where assinante_chave = asch(547)), asv('rk1')->'clube');
update ag_assinantes set status = 'pausado', pausado_desde = '2026-12-10' where barbearia_id = asb() and telefone_chave = asch(548);
insert into asr values ('rl2', ag_x_as_importar(asb(), '{"parte":"lote","arquivo":"rev2.json","de":"2026-12-10","ate":"2026-12-15","gerado_em":"2026-12-15T12:30:00Z"}'));
insert into asr values ('rk2', ag_x_as_importar(asb(), jsonb_build_object('parte', 'clube', 'lote', asv('rl2')->>'lote', 'arquivo', 'rev2.json', 'encerrar', true,
  'pessoas', jsonb_build_array(asrpes(546, true, jsonb_build_array(asrcob('RV-C1', '2026-12-05', '2026-12-05'), asrcob('RV-C2', '2026-12-20', '2026-12-14'))),
                               asrpes(547, false, jsonb_build_array(asrcob('RV-C3', '2026-12-03', '2026-12-03'))),
                               asrpes(548, false, '[]'::jsonb)))));
select chk('038 revisão: segunda cobrança paga no mês, vinda num arquivo posterior, entra como avulsa; o que já veio não repete',
  (asv('rk2')->>'ok')::boolean and ascn('rk2', 'clube', 'segundas') = 1 and ascn('rk2', 'clube', 'ja_pagas') = 1
  and ascn('rk2', 'clube', 'baixas_sairam') = 0 and ascn('rk2', 'clube', 'baixas') = 1
  and (select count(*) = 2 from ag_clube_receb where assinante_chave = asch(546))
  and (select count(*) = 1 from ag_clube_receb where as_id = 'RV-C3'), asv('rk2')->'clube');
select chk('038 revisão: quem saiu de lá é encerrado aqui quando o dono pede (estava pausado)',
  ascn('rk2', 'clube', 'encerrados') = 1 and (asas(548)).status = 'cancelado' and (asas(548)).pausado_desde is null, asv('rk2')->'clube');
insert into asr values ('ru2', ag_x_fut_desfazer(asb(), jsonb_build_object('lote', asv('rl2')->>'lote', 'limite', 500)));
select chk('038 revisão: desfazer devolve o contrato encerrado como estava (pausado, com a data) e tira só o que este arquivo trouxe',
  (asv('ru2')->>'ok')::boolean and (asas(548)).status = 'pausado' and (asas(548)).pausado_desde = '2026-12-10'
  and (select count(*) = 1 from ag_clube_receb where assinante_chave = asch(546))
  and (select count(*) = 1 from ag_clube_receb where as_id = 'RV-C3'), asv('ru2'));
-- produtos: custo zerado lá é "não informado"
update ag_produtos set custo = 12, preco = 30 where barbearia_id = asb() and nome = 'Pomada';
insert into asr values ('rp', ag_x_as_importar(asb(), jsonb_build_object('parte', 'produtos', 'lote', asv('rl1')->>'lote', 'arquivo', 'rev1.json', 'atualizar', true,
  'produtos', jsonb_build_array(jsonb_build_object('nome', 'Pomada', 'preco', 30, 'custo', 0, 'controla_estoque', false, 'comissao', 10, 'ativo', true, 'ordem', 1)))));
select chk('038 revisão: custo zerado lá não apaga o custo daqui',
  (asv('rp')->>'ok')::boolean and (select custo = 12 and preco = 30 from ag_produtos where barbearia_id = asb() and nome = 'Pomada')
  and ascn('rp', 'prod', 'atualizados') = 0 and ascn('rp', 'prod', 'diferentes') = 0, asv('rp')->'prod');
insert into asr values ('ru1', ag_x_fut_desfazer(asb(), jsonb_build_object('lote', asv('rl1')->>'lote', 'limite', 500)));
select chk('038 revisão: desfazer o primeiro arquivo tira o pagamento de quem tinha saído e a comanda; nada foi avisado',
  (asv('ru1')->>'ok')::boolean and not exists(select 1 from ag_clube_receb where as_id like 'RV-%')
  and (asag('RV2')).id is null and asquieto(), asv('ru1'));

-- ---------------------------------------------------------------- 7. limpeza
do $$ begin
  perform set_config('ag.fut', 'on', true);
  perform set_config('ag.imp', 'on', true);
  delete from ag_agendamentos where barbearia_id = asb()
     and (as_id is not null or fut_lote is not null or imp_mes_id = asm0() or obs = 'as038-nativa' or cliente_chave in (select ch from as_ch));
  delete from ag_imp_meses where id = asm0();
  delete from ag_cobrancas where barbearia_id = asb() and assinante_chave in (select ch from as_ch);
  delete from ag_clube_receb where barbearia_id = asb() and assinante_chave in (select ch from as_ch);
  delete from ag_assinantes where barbearia_id = asb() and telefone_chave in (select ch from as_ch);
  delete from ag_clientes where barbearia_id = asb() and chave in (select ch from as_ch);
  delete from ag_imp_assin_lotes where id = asla() or arquivo = 'Leitura completa do Agenda Serviço';
  delete from ag_fut_lotes;
  delete from ag_wa_saida where barbearia_id = asb() and chave in (select ch from as_ch);
  update ag_produtos set preco = 30, custo = null, estoque = (select est from as_base) where barbearia_id = asb() and nome = 'Pomada';
end $$;
select chk('038 limpeza: nada do teste sobrou',
  not exists(select 1 from ag_agendamentos where barbearia_id = asb() and (as_id is not null or fut_lote is not null or as_imp_em is not null
                 or cliente_chave in (select ch from as_ch) or data between '2027-06-07' and '2027-06-09'))
  and not exists(select 1 from ag_fut_lotes) and not exists(select 1 from ag_imp_assin_lotes) and not exists(select 1 from ag_imp_meses)
  and not exists(select 1 from ag_assinantes where barbearia_id = asb() and telefone_chave in (select ch from as_ch))
  and not exists(select 1 from ag_clube_receb where as_id is not null)
  and not exists(select 1 from ag_produtos where fut_lote is not null)
  and (select b0.pr = (select count(*) from ag_produtos where barbearia_id = asb()) from as_base b0)
  and (select n0.n = (select count(*) from ag_notificacoes) and n0.wt = (select count(*) from ag_wa_saida)
          and n0.a = (select count(*) from ag_app_fila) and n0.p = (select count(*) from ag_push_fila) from asn0 n0));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
