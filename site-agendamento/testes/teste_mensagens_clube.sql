\set QUIET on
-- ===== Mensagens do clube (028) =====
-- Roda depois de teste_ordem_vagas.sql, com a 028 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Usa tt e chk (teste_local.sql) e te/te_entrar (teste_equipe.sql), que continuam valendo nesta sessão.
-- A Lu Equipe (11900000520, senha tesoura5, sem clube e sem Configurações) vem de teste_vagas_credito.sql.
-- Telefones de mentira (11) 90000-07xx. O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table mc_r(k text primary key, v jsonb);
create or replace function mcr(p text) returns jsonb language sql as $$ select v from mc_r where k = p $$;
create or replace function mcok(k text) returns boolean language sql as $$ select coalesce((mcr(k)->>'ok')::boolean, false) $$;
create or replace function mcmot(k text) returns text language sql as $$ select mcr(k)->>'motivo' $$;
create or replace function mcb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function mcw() returns ag_wa_config language sql as $$ select * from ag_wa_config where barbearia_id = mcb() $$;
-- mensagens de um tipo para um telefone de mentira
create or replace function mcsaida(p_tel text, p_tipo text) returns setof ag_wa_saida language sql as
$$ select * from ag_wa_saida where barbearia_id = mcb() and chave = ag_chave(p_tel) and tipo = p_tipo order by id $$;
create or replace function mcn(p_tel text, p_tipo text) returns int language sql as
$$ select count(*)::int from mcsaida(p_tel, p_tipo) $$;
create or replace function mcpl() returns uuid language sql as
$$ select id from ag_planos where barbearia_id = mcb() and nome = 'Plano Mensagens' $$;

-- ---------------------------------------------------------------- preparo
-- o WhatsApp como estava (volta no fim)
create temp table mc_wa as select * from ag_wa_config where barbearia_id = mcb();
insert into ag_wa_config(barbearia_id) values (mcb()) on conflict (barbearia_id) do nothing;
update ag_wa_config set provedor = 'omni', instancia = 'canal-mc', token = 'tokenmc123', client_token = 'pk_mc',
       status_conexao = 'conectado', ligado = true, modo_teste = false, teste_telefones = '{}',
       janela_ini = '08:00', janela_fim = '20:00', cobranca_antes = 3, cobranca_no_dia = true, cobranca_depois = 3,
       cobranca_hora = '10:00', site_url = 'https://agendar.test/',
       textos = coalesce(textos, '{}'::jsonb) - 'cobranca_antes' - 'cobranca_dia' - 'cobranca_atraso' - 'clube_recusa'
                || '{"confirmacao": "Texto de confirmação do teste 028"}'::jsonb
 where barbearia_id = mcb();
insert into ag_planos(barbearia_id, nome, preco, ativo) values (mcb(), 'Plano Mensagens', 99.90, true);
-- Rita, Davi e Gil pagam pelo Agenda Serviço; Beto (vence dia 20), Edu (dia 8) e Fábio (dia 15) têm cobrança manual
insert into mc_r values ('a1', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Rita Cartão', 'telefone', '11900000701',
  'plano_id', mcpl(), 'cobranca', 'agenda_servico', 'forma_pagamento', 'cartao', 'dia_vencimento', 13, 'desde', '2026-10-13')));
insert into mc_r values ('a2', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Beto Manual', 'telefone', '11900000702',
  'plano_id', mcpl(), 'valor', 80, 'cobranca', 'manual', 'forma_pagamento', 'pix', 'dia_vencimento', 20, 'desde', '2026-11-20')));
insert into mc_r values ('a3', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Edu Atraso', 'telefone', '11900000703',
  'plano_id', mcpl(), 'cobranca', 'manual', 'forma_pagamento', 'pix', 'dia_vencimento', 8, 'desde', '2026-11-08')));
insert into mc_r values ('a4', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Fábio Hoje', 'telefone', '11900000704',
  'plano_id', mcpl(), 'cobranca', 'manual', 'forma_pagamento', 'pix', 'dia_vencimento', 15, 'desde', '2026-11-15')));
insert into mc_r values ('a5', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Caio Encerrado', 'telefone', '11900000705',
  'plano_id', mcpl(), 'dia_vencimento', 10, 'desde', '2026-10-10')));
insert into mc_r values ('a6', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Davi Teste', 'telefone', '11900000706',
  'plano_id', mcpl(), 'dia_vencimento', 10, 'desde', '2026-10-10')));
insert into mc_r values ('a7', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Gil Sair', 'telefone', '11900000707',
  'plano_id', mcpl(), 'dia_vencimento', 10, 'desde', '2026-10-10')));
update ag_assinantes set status = 'cancelado', cancelado_em = ag_hoje() - 5
 where barbearia_id = mcb() and telefone_chave = ag_chave('11900000705');
-- um cadastro antigo com telefone quebrado
insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, plano_id, status, cobranca, desde, dia_vencimento)
values (mcb(), 'Telefone Ruim', '1234', 'mc1234', mcpl(), 'ativo', 'manual', '2026-11-01', 1);
select chk('preparo: 7 assinantes de mentira', mcok('a1') and mcok('a2') and mcok('a3') and mcok('a4') and mcok('a5') and mcok('a6') and mcok('a7'),
  jsonb_build_array(mcr('a1'), mcr('a2'), mcr('a3'), mcr('a4'), mcr('a5'), mcr('a6'), mcr('a7')));

-- ---------------------------------------------------------------- 1) Clube › Mensagens: ler
insert into mc_r values ('l1', tt('clube_msgs'));
select chk('ler: dias, horário, os 4 textos do clube (com o cartão recusado), o WhatsApp e quem recebe',
  mcok('l1') and mcr('l1')->'config' = '{"cobranca_antes":3,"cobranca_no_dia":true,"cobranca_depois":3,"cobranca_hora":"10:00"}'::jsonb
  and (select string_agg(e->>'tipo', ',' order by o) from jsonb_array_elements(mcr('l1')->'textos') with ordinality t(e, o))
      = 'cobranca_antes,cobranca_dia,cobranca_atraso,clube_recusa'
  and mcr('l1')->'textos'->3->>'nome' = 'Clube: cartão recusado'
  and mcr('l1')->'textos'->3->>'texto' like 'Oi, {primeiro_nome}! Tentamos cobrar a mensalidade do seu plano {plano}, de {valor}, no cartão%'
  and mcr('l1')->'textos'->3->>'texto' = mcr('l1')->'textos'->3->>'padrao'
  and not (mcr('l1')->'textos'->3->>'mudou')::boolean
  and (mcr('l1')->'whatsapp'->>'ligado')::boolean and (mcr('l1')->'whatsapp'->>'conectado')::boolean
  and not (mcr('l1')->'whatsapp'->>'modo_teste')::boolean and mcr('l1')->'whatsapp'->>'janela_fim' = '20:00'
  and (mcr('l1')->'assinantes'->>'manual')::int >= 4 and (mcr('l1')->'assinantes'->>'agenda_servico')::int >= 3,
  mcr('l1'));
select chk('tela do WhatsApp: o cartão recusado entra nos textos e as mensagens do clube ganham os nomes novos',
  (select count(*) from jsonb_array_elements(tt('wa')->'textos') e where e->>'tipo' = 'clube_recusa') = 1
  and 'clube_recusa' = any(ag_wa_tipos())
  and ag_wa_nome_tipo('cobranca_antes') = 'Clube: lembrete de vencimento' and ag_wa_nome_tipo('cobranca_dia') = 'Clube: cobrança no dia'
  and ag_wa_nome_tipo('cobranca_atraso') = 'Clube: cobrança depois do vencimento'
  and ag_wa_nome_tipo('lembrete_vespera') = 'Lembrete na véspera' and ag_wa_padrao('confirmacao') like 'Olá, {primeiro_nome}!%');

-- ---------------------------------------------------------------- 2) salvar
insert into mc_r values ('s1', tt('clube_msgs_salvar', jsonb_build_object('cobranca_antes', 5, 'cobranca_no_dia', false,
  'cobranca_depois', 7, 'cobranca_hora', '09:30', 'textos', jsonb_build_object(
    'cobranca_dia', 'Oi {primeiro_nome}, vence hoje: {valor}.',
    'clube_recusa', 'Oi {primeiro_nome}, o cartão não passou ({valor}, {vencimento}). {pagamento}',
    'confirmacao', 'não deveria mudar por aqui'))));
select chk('salvar: dias, horário e textos do clube; o texto de outra mensagem não muda por aqui',
  mcok('s1') and (mcw()).cobranca_antes = 5 and not (mcw()).cobranca_no_dia and (mcw()).cobranca_depois = 7
  and (mcw()).cobranca_hora = '09:30' and (mcw()).textos->>'cobranca_dia' = 'Oi {primeiro_nome}, vence hoje: {valor}.'
  and (mcw()).textos->>'clube_recusa' = 'Oi {primeiro_nome}, o cartão não passou ({valor}, {vencimento}). {pagamento}'
  and (mcw()).textos->>'confirmacao' = 'Texto de confirmação do teste 028' and not ((mcw()).textos ? 'cobranca_antes')
  and mcr('s1')->>'cobranca_hora' = '09:30',
  mcr('s1'));
insert into mc_r values ('l2', tt('clube_msgs'));
select chk('ler de novo: mostra o que foi salvo e marca os textos mudados',
  mcr('l2')->'config' = '{"cobranca_antes":5,"cobranca_no_dia":false,"cobranca_depois":7,"cobranca_hora":"09:30"}'::jsonb
  and (mcr('l2')->'textos'->1->>'mudou')::boolean and (mcr('l2')->'textos'->3->>'mudou')::boolean
  and not (mcr('l2')->'textos'->0->>'mudou')::boolean and mcr('l2')->'textos'->1->>'texto' = 'Oi {primeiro_nome}, vence hoje: {valor}.',
  mcr('l2'));

insert into mc_r values ('v1', tt('clube_msgs_salvar', '{"cobranca_antes": 16}'));
insert into mc_r values ('v2', tt('clube_msgs_salvar', '{"cobranca_antes": -1}'));
insert into mc_r values ('v3', tt('clube_msgs_salvar', '{"cobranca_antes": "x"}'));
insert into mc_r values ('v4', tt('clube_msgs_salvar', '{"cobranca_depois": 31}'));
insert into mc_r values ('v5', tt('clube_msgs_salvar', '{"cobranca_hora": "25:00"}'));
insert into mc_r values ('v6', tt('clube_msgs_salvar', '{"cobranca_hora": "20:00"}'));
insert into mc_r values ('v7', tt('clube_msgs_salvar', '{"cobranca_hora": "07:59"}'));
insert into mc_r values ('v8', tt('clube_msgs_salvar', '{"cobranca_no_dia": "sim"}'));
insert into mc_r values ('v9', tt('clube_msgs_salvar', jsonb_build_object('textos', jsonb_build_object('clube_recusa', repeat('a', 1001)))));
insert into mc_r values ('v10', tt('clube_msgs_salvar', '{"textos": "oi"}'));
insert into mc_r values ('v11', tt('clube_msgs_salvar', '{"textos": {"clube_recusa": 5}}'));
select chk('salvar: recusa dias fora de 0-15 e 0-30, horário inválido ou fora do horário de envio, "no dia" que não é sim/não e texto errado; nada muda',
  mcmot('v1') = 'cobranca_antes' and mcmot('v2') = 'cobranca_antes' and mcmot('v3') = 'cobranca_antes'
  and mcmot('v4') = 'cobranca_depois' and mcmot('v5') = 'cobranca_hora'
  and mcmot('v6') = 'cobranca_hora_janela' and mcr('v6')->>'janela_ini' = '08:00' and mcr('v6')->>'janela_fim' = '20:00'
  and mcmot('v7') = 'cobranca_hora_janela' and mcmot('v8') = 'cobranca_no_dia'
  and mcmot('v9') = 'texto_longo' and mcmot('v10') = 'texto' and mcmot('v11') = 'texto'
  and (mcw()).cobranca_antes = 5 and (mcw()).cobranca_depois = 7 and (mcw()).cobranca_hora = '09:30' and not (mcw()).cobranca_no_dia
  and length((mcw()).textos->>'clube_recusa') < 100,
  jsonb_build_array(mcr('v1'), mcr('v2'), mcr('v3'), mcr('v4'), mcr('v5'), mcr('v6'), mcr('v7'), mcr('v8'), mcr('v9'), mcr('v10'), mcr('v11')));
insert into mc_r values ('p1', tt('clube_msgs_salvar', jsonb_build_object('textos', jsonb_build_object('cobranca_dia', '',
  'cobranca_atraso', ag_wa_padrao('cobranca_atraso')))));
select chk('salvar: texto vazio ou igual ao padrão volta ao padrão',
  mcok('p1') and not ((mcw()).textos ? 'cobranca_dia') and not ((mcw()).textos ? 'cobranca_atraso') and (mcw()).textos ? 'clube_recusa',
  mcr('p1'));

-- ---------------------------------------------------------------- 3) cartão recusado: prévia e envio
insert into mc_r values ('r1', tt('clube_aviso', jsonb_build_object('chave', ag_chave('11900000701'))));
select chk('cartão recusado: a prévia traz o texto com os dados da Rita (mensalidade de 13/12) e nada impede de mandar',
  mcok('r1') and mcr('r1')->>'bloqueio' is null and mcr('r1')->>'texto' like 'Oi Rita, o cartão não passou (R$ 99,90, 13/12).%'
  and mcr('r1')->>'vencimento' = '13/12' and mcr('r1')->>'valor' = 'R$ 99,90' and mcr('r1')->>'cob_status' = 'externa'
  and mcr('r1')->>'nome' = 'Rita Cartão' and mcr('r1')->'ultima' = 'null'::jsonb and not (mcr('r1')->>'fora_janela')::boolean
  and mcn('11900000701', 'clube_recusa') = 0,
  mcr('r1'));
insert into mc_r values ('r2', tt('clube_aviso', jsonb_build_object('chave', ag_chave('11900000701'), 'enviar', true)));
select chk('cartão recusado: vai para a fila do WhatsApp com o texto da prévia, para o telefone da Rita',
  mcok('r2') and mcn('11900000701', 'clube_recusa') = 1
  and (select s.texto = mcr('r1')->>'texto' and s.status = 'pendente' and s.telefone = '5511900000701'
              and s.ref_txt = ag_chave('11900000701') and s.ref_id is null and s.nome = 'Rita Cartão'
              and s.validade between now() + interval '23 hours' and now() + interval '25 hours'
              and ag_wa_montar(s) = s.texto and s.id = (mcr('r2')->>'id')::bigint
         from mcsaida('11900000701', 'clube_recusa') s),
  mcr('r2'));
insert into mc_r values ('r3', tt('clube_aviso', jsonb_build_object('chave', ag_chave('11900000701'), 'enviar', true)));
insert into mc_r values ('r4', tt('clube_aviso', jsonb_build_object('chave', ag_chave('11900000701'))));
select chk('cartão recusado: no máximo uma por dia; a prévia avisa e mostra a última',
  mcmot('r3') = 'ja_enviada_hoje' and mcr('r4')->>'bloqueio' = 'ja_enviada_hoje' and mcr('r4')->'ultima'->>'status' = 'pendente'
  and mcr('r4')->'ultima'->>'em' like '2026-12-15T%' and mcn('11900000701', 'clube_recusa') = 1,
  jsonb_build_array(mcr('r3'), mcr('r4')));
update ag_wa_saida set status = 'falhou' where barbearia_id = mcb() and chave = ag_chave('11900000701') and tipo = 'clube_recusa';
insert into mc_r values ('r5', tt('clube_aviso', jsonb_build_object('chave', ag_chave('11900000701'), 'enviar', true)));
select chk('cartão recusado: se a de hoje falhou, dá para mandar de novo', mcok('r5') and mcn('11900000701', 'clube_recusa') = 2, mcr('r5'));

insert into mc_r values ('t1', tt('clube_aviso', jsonb_build_object('chave', ag_chave('11900000702'), 'enviar', true,
  'texto', '  Oi Beto, o cartão não passou. Me chama aqui.  ')));
insert into mc_r values ('t2', tt('clube_aviso', jsonb_build_object('chave', ag_chave('11900000703'), 'enviar', true, 'texto', 'Oi')));
insert into mc_r values ('t3', tt('clube_aviso', jsonb_build_object('chave', ag_chave('11900000703'), 'enviar', true, 'texto', repeat('b', 1001))));
select chk('cartão recusado: sai o texto editado na hora; texto curto ou longo demais não sai',
  mcok('t1') and (select texto from mcsaida('11900000702', 'clube_recusa')) = 'Oi Beto, o cartão não passou. Me chama aqui.'
  and mcmot('t2') = 'texto' and mcmot('t3') = 'texto_longo' and mcn('11900000703', 'clube_recusa') = 0,
  jsonb_build_array(mcr('t1'), mcr('t2'), mcr('t3')));

-- o que impede de sair
update ag_wa_config set ligado = false where barbearia_id = mcb();
insert into mc_r values ('b1', tt('clube_aviso', jsonb_build_object('chave', ag_chave('11900000703'))));
insert into mc_r values ('b2', tt('clube_aviso', jsonb_build_object('chave', ag_chave('11900000703'), 'enviar', true)));
update ag_wa_config set ligado = true, modo_teste = true, teste_telefones = array['11900000706'] where barbearia_id = mcb();
insert into mc_r values ('b3', tt('clube_aviso', jsonb_build_object('chave', ag_chave('11900000703'), 'enviar', true)));
insert into mc_r values ('b4', tt('clube_aviso', jsonb_build_object('chave', ag_chave('11900000706'), 'enviar', true)));
update ag_wa_config set modo_teste = false, teste_telefones = '{}' where barbearia_id = mcb();
insert into ag_wa_contatos(barbearia_id, chave, telefone, sair, sair_em) values (mcb(), ag_chave('11900000707'), '5511900000707', true, now());
insert into mc_r values ('b5', tt('clube_aviso', jsonb_build_object('chave', ag_chave('11900000707'), 'enviar', true)));
insert into mc_r values ('b6', tt('clube_aviso', jsonb_build_object('chave', ag_chave('11900000705'), 'enviar', true)));
insert into mc_r values ('b7', tt('clube_aviso', jsonb_build_object('chave', 'mc1234', 'enviar', true)));
insert into mc_r values ('b8', tt('clube_aviso', jsonb_build_object('chave', ag_chave('11900000799'), 'enviar', true)));
insert into mc_r values ('b9', tt('clube_aviso', jsonb_build_object('chave', ag_chave('11900000703'), 'tipo', 'cobranca_dia', 'enviar', true)));
select chk('cartão recusado: não sai com o WhatsApp desligado, no modo de teste (fora da lista), para quem pediu SAIR, contrato encerrado, telefone quebrado, assinante que não existe ou outro tipo',
  mcr('b1')->>'bloqueio' = 'whatsapp_off' and mcok('b1') and mcmot('b2') = 'whatsapp_off' and mcmot('b3') = 'wa_modo_teste' and mcok('b4')
  and mcmot('b5') = 'wa_pediu_sair' and mcmot('b6') = 'assinante_inativo' and mcmot('b7') = 'telefone_invalido'
  and mcmot('b8') = 'assinante' and mcmot('b9') = 'tipo'
  and mcn('11900000703', 'clube_recusa') = 0 and mcn('11900000706', 'clube_recusa') = 1 and mcn('11900000707', 'clube_recusa') = 0
  and mcn('11900000705', 'clube_recusa') = 0,
  jsonb_build_array(mcr('b1'), mcr('b2'), mcr('b3'), mcr('b4'), mcr('b5'), mcr('b6'), mcr('b7'), mcr('b8'), mcr('b9')));
update ag_wa_config set janela_ini = '23:00', janela_fim = '23:30' where barbearia_id = mcb();
insert into mc_r values ('j1', tt('clube_aviso', jsonb_build_object('chave', ag_chave('11900000703'))));
update ag_wa_config set janela_ini = '08:00', janela_fim = '20:00' where barbearia_id = mcb();
select chk('cartão recusado: fora do horário de envio a prévia avisa quando sai',
  (mcr('j1')->>'fora_janela')::boolean and mcr('j1')->>'janela_ini' = '23:00' and mcr('j1')->>'bloqueio' is null, mcr('j1'));

-- ---------------------------------------------------------------- 4) as automáticas seguem os dias escolhidos
update ag_wa_config set cobranca_rodou = null where barbearia_id = mcb();
insert into mc_r values ('c1', to_jsonb(ag_wa_cobrancas(mcb())));
select chk('automáticas: lembrete 5 dias antes (Beto, vence 20/12) e cobrança 7 dias depois (Edu, venceu 08/12); "no dia" desligado (Fábio): nada; quem paga pelo Agenda Serviço (Rita): nada',
  mcn('11900000702', 'cobranca_antes') = 1 and mcn('11900000703', 'cobranca_atraso') = 1 and mcn('11900000704', 'cobranca_dia') = 0
  and mcn('11900000701', 'cobranca_antes') + mcn('11900000701', 'cobranca_dia') + mcn('11900000701', 'cobranca_atraso') = 0
  and (select ag_wa_montar(s) like 'Oi, Beto! A mensalidade do seu plano Plano Mensagens, de R$ 80,00, vence 20/12.%'
         from mcsaida('11900000702', 'cobranca_antes') s)
  and (select ag_wa_montar(s) like 'Oi, Edu! Ainda não encontramos o pagamento%que venceu 08/12.%'
         from mcsaida('11900000703', 'cobranca_atraso') s),
  mcr('c1'));
insert into mc_r values ('c2', tt('clube_msgs_salvar', '{"cobranca_no_dia": true}'));
update ag_wa_config set cobranca_rodou = null where barbearia_id = mcb();
insert into mc_r values ('c3', to_jsonb(ag_wa_cobrancas(mcb())));
select chk('automáticas: ligando "no dia", o Fábio recebe a cobrança de hoje; quem já recebeu não recebe de novo',
  mcok('c2') and mcn('11900000704', 'cobranca_dia') = 1 and mcn('11900000702', 'cobranca_antes') = 1
  and mcn('11900000703', 'cobranca_atraso') = 1
  and (select ag_wa_montar(s) like 'Oi, Fábio! A mensalidade do seu plano Plano Mensagens, de R$ 99,90, vence hoje.%'
         from mcsaida('11900000704', 'cobranca_dia') s),
  jsonb_build_array(mcr('c2'), mcr('c3')));
insert into mc_r values ('l3', tt('clube_msgs'));
update ag_wa_saida set status = 'enviado', enviado_em = now()
 where barbearia_id = mcb() and chave = ag_chave('11900000702') and tipo = 'cobranca_antes';
insert into mc_r values ('l4', tt('clube_msgs'));
select chk('ler: conta as mensagens do clube que saíram hoje (na fila não conta)',
  (mcr('l4')->>'hoje')::int = (mcr('l3')->>'hoje')::int + 1, jsonb_build_array(mcr('l3')->'hoje', mcr('l4')->'hoje'));

-- ---------------------------------------------------------------- 5) equipe: quem pode o quê
insert into mc_r values ('e0', tt('profissional_salvar', jsonb_build_object(
  'barbeiro', jsonb_build_object('nome', 'Cris Clube', 'apelido', 'Cris Clube', 'telefone', '(11) 90000-0740', 'ativo', true, 'site', false),
  'horarios', (select jsonb_agg(jsonb_build_object('dow', d, 'inicio', '09:00', 'fim', '18:00')) from generate_series(1, 6) d),
  'acesso', jsonb_build_object('ligado', true, 'senha', 'tesoura6',
     'perms', jsonb_build_object('agendar', true, 'bloquear', false, 'finalizar', true, 'remarcar', false,
                                 'agenda_todos', false, 'caixa', false, 'clube', true, 'clientes', false, 'config', false)))));
insert into mc_r values ('tk', jsonb_build_object('cris', te_entrar('11900000740', 'tesoura6')->>'token',
                                                  'lu', te_entrar('11900000520', 'tesoura5')->>'token'));
insert into mc_r values ('e1', te(mcr('tk')->>'cris', 'clube_msgs'));
insert into mc_r values ('e2', te(mcr('tk')->>'cris', 'clube_msgs_salvar', '{"cobranca_antes": 2}'));
insert into mc_r values ('e3', te(mcr('tk')->>'cris', 'clube_aviso', jsonb_build_object('chave', ag_chave('11900000704'))));
insert into mc_r values ('e4', te(mcr('tk')->>'lu', 'clube_msgs'));
insert into mc_r values ('e5', te(mcr('tk')->>'lu', 'clube_aviso', jsonb_build_object('chave', ag_chave('11900000704'))));
insert into mc_r values ('e6', te(mcr('tk')->>'lu', 'clube_msgs_salvar', '{"cobranca_antes": 2}'));
select chk('equipe: quem cuida do clube vê as mensagens e manda o cartão recusado, mas só quem mexe nas Configurações muda; sem clube, nada',
  mcok('e0') and mcr('tk')->>'cris' is not null and mcr('tk')->>'lu' is not null
  and mcok('e1') and mcmot('e2') = 'permissao' and mcok('e3') and (mcw()).cobranca_antes = 5
  and mcmot('e4') = 'permissao' and mcmot('e5') = 'permissao' and mcmot('e6') = 'permissao',
  jsonb_build_array(mcr('e0'), mcr('e1'), mcr('e2'), mcr('e3'), mcr('e4'), mcr('e5'), mcr('e6')));

-- ---------------------------------------------------------------- 6) segurança
select chk('segurança: as funções novas não podem ser chamadas direto e as novas e trocadas têm o search_path fixo',
  not has_function_privilege('anon', 'ag_x_clube_msgs(uuid,jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'ag_x_clube_msgs(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_x_clube_msgs_salvar(uuid,jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'ag_x_clube_msgs_salvar(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_x_clube_aviso(uuid,jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'ag_x_clube_aviso(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_clube_aviso_vars(uuid,text)', 'execute')
  and not has_function_privilege('authenticated', 'ag_clube_aviso_vars(uuid,text)', 'execute')
  and not has_function_privilege('anon', 'ag_adm_exec_extra(uuid,text,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_adm_permite_extra(uuid,jsonb,text,jsonb)', 'execute')
  and has_function_privilege('anon', 'ag_adm(uuid,text,text,jsonb)', 'execute')
  and (select count(*) = 9 and bool_and(coalesce(array_to_string(proconfig, ','), '') like '%search_path=public%') from pg_proc
        where proname in ('ag_x_clube_msgs', 'ag_x_clube_msgs_salvar', 'ag_x_clube_aviso', 'ag_clube_aviso_vars',
                          'ag_wa_tipos', 'ag_wa_padrao', 'ag_wa_nome_tipo', 'ag_adm_exec_extra', 'ag_adm_permite_extra')));

-- ---------------------------------------------------------------- limpeza: assinantes, mensagens e WhatsApp como estavam
create temp table mc_ch as
  select ag_chave(t) ch from unnest(array['11900000701','11900000702','11900000703','11900000704',
                                          '11900000705','11900000706','11900000707']) t
  union all select 'mc1234';
delete from ag_wa_saida where barbearia_id = mcb() and chave in (select ch from mc_ch);
delete from ag_wa_contatos where barbearia_id = mcb() and chave in (select ch from mc_ch);
delete from ag_cobrancas where barbearia_id = mcb() and assinante_chave in (select ch from mc_ch);
delete from ag_assinantes where barbearia_id = mcb() and telefone_chave in (select ch from mc_ch);
delete from ag_planos where barbearia_id = mcb() and nome = 'Plano Mensagens';
delete from ag_wa_config where barbearia_id = mcb();
insert into ag_wa_config select * from mc_wa;
select chk('limpeza: nada dos assinantes de mentira ficou e o WhatsApp voltou como estava',
  not exists(select 1 from ag_assinantes where barbearia_id = mcb() and telefone_chave in (select ch from mc_ch))
  and not exists(select 1 from ag_wa_saida where barbearia_id = mcb() and chave in (select ch from mc_ch))
  and (select count(*) from ag_wa_config where barbearia_id = mcb()) = (select count(*) from mc_wa));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
