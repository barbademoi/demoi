\set QUIET on
-- ===== Assinantes do Agenda Serviço por lote, valor do clube sem contar em dobro e carência do atraso (033) =====
-- Roda depois de teste_comandas_importadas.sql, com a 033 aplicada logo antes. Relógio: hoje = terça 15/12/2026.
-- Usa tt e chk (teste_local.sql) e imb() (teste_importado.sql).
-- Tudo aqui é de mentira: "Assinante Teste 033 ...", telefones (11) 90000-0720 a 0799, planos "Plano Teste 033 ...",
-- um mês de novembro "levado para a agenda" sem comandas. Limpa tudo no fim.
truncate res;
create temp table ai_r(k text primary key, v jsonb);
create or replace function air(p text) returns jsonb language sql as $$ select v from ai_r where k = p $$;
create or replace function aiok(k text) returns boolean language sql as $$ select coalesce((air(k)->>'ok')::boolean, false) $$;
create or replace function aimot(k text) returns text language sql as $$ select air(k)->>'motivo' $$;
create or replace function aich(p_suf text) returns text language sql as $$ select ag_chave('(11) 90000-' || p_suf) $$;
create or replace function ain(k text, campo text) returns numeric language sql as $$ select (air(k)->>campo)::numeric $$;
-- o que a importação NÃO pode criar: WhatsApp na fila e aviso no painel
create or replace function ai_fora() returns jsonb language sql as $$
  select jsonb_build_object('whatsapp', (select count(*) from ag_wa_saida), 'avisos', (select count(*) from ag_notificacoes)) $$;
-- roda um comando e desfaz sempre: devolve 'ai:passou' se o banco aceitou, ou a mensagem do erro
create or replace function ai_tenta(p_sql text) returns text language plpgsql as $$
begin
  begin
    execute p_sql;
    raise exception 'ai:passou';
  exception when others then
    return sqlerrm;
  end;
end $$;
-- uma pessoa da planilha, como o carregador manda
create or replace function ai_ps(p_suf text, p_nome text, p_plano text, p_valor text, p_dia int, p_desde text, p_imp boolean,
  p_cob text, p_forma text, p_obs text, p_cobs jsonb default '[]') returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('telefone', '(11) 90000-' || p_suf, 'nome', p_nome, 'plano', p_plano,
           'valor', p_valor, 'dia', p_dia::text, 'desde', p_desde, 'importado', p_imp, 'cobranca', p_cob,
           'forma_pagamento', p_forma, 'obs', p_obs)) || jsonb_build_object('cobrancas', p_cobs) $$;
create or replace function ai_cb(p_venc text, p_valor text, p_st text, p_pg text default null, p_fn text default null)
returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('vencimento', p_venc, 'valor', p_valor, 'status', p_st, 'pago_em', p_pg, 'forma_nome', p_fn)) $$;
create or replace function ai_ok(p_suf text) returns jsonb language sql as $$
  select ai_ps(p_suf, 'Assinante Teste 033 ' || p_suf, 'Plano Teste 033 Cabelo', '80.00', 10, '2026-12-01', true, 'manual', 'pix', null,
               jsonb_build_array(ai_cb('2026-12-10', '80.00', 'aberta'))) $$;
create or replace function ai_na(p_status text, p_suf text) returns jsonb language sql as $$
  select i from jsonb_array_elements(ag_x_assinantes(imb(), jsonb_build_object('status', p_status))->'itens') i
   where i->>'chave' = aich(p_suf) $$;

-- ---------------------------------------------------------------- 0) o que já existe antes
insert into ai_r values ('res_ini', ag_x_assinantes(imb(), '{}')->'resumo');
insert into ag_planos(barbearia_id, nome, preco, servicos, visivel, ativo, ordem)
values (imb(), 'Plano Teste 033 Cabelo', 80.00, '{}', 'link', true, 901),
       (imb(), 'Plano Teste 033 Barba', 85.00, '{}', 'link', true, 902);
-- um contrato que já está no painel (com um telefone extra de outro membro da família) e uma ficha de cliente antiga
insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, plano, plano_id, valor, dia_vencimento, desde,
                          status, excluido, recorrencia, cobranca)
select imb(), 'Assinante Teste 033 Antigo', '(11) 90000-0720', aich('0720'), p.nome, p.id, 80, 20, '2026-12-15',
       'ativo', false, 'mensal', 'manual'
  from ag_planos p where p.barbearia_id = imb() and p.nome = 'Plano Teste 033 Cabelo';
insert into ag_assinante_fones(barbearia_id, assinante_id, nome, telefone, telefone_chave)
select imb(), s.id, 'Filho Teste 033', '(11) 90000-0721', aich('0721')
  from ag_assinantes s where s.barbearia_id = imb() and s.telefone_chave = aich('0720');
insert into ag_clientes(barbearia_id, nome, telefone, chave) values (imb(), 'Cliente Teste 033 Antigo', '(11) 90000-0722', aich('0722'));
-- novembro "levado para a agenda" (sem comandas): recebimento lançado nesses dias já está no valor do clube de lá
insert into ag_imp_meses(barbearia_id, origem, mes, inicio, fim, arquivo, total, na_agenda, agenda_em, agenda_resumo)
values (imb(), 'agenda_servico', '2026-11-01', '2026-11-01', '2026-11-30', 'Teste 033', '{}', true, now(),
        '{"clube_pool": 0, "clube_min": 0}');
-- um recebimento lançado antes da importação para um número que a planilha traz: o "desfazer" nunca apaga
insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao)
values (imb(), '2026-12-14', 50, aich('0733'), 'Pix', 'Teste 033 antes do lote');
insert into ai_r values ('fora0', ai_fora());
insert into ai_r values ('res0', ag_x_assinantes(imb(), '{}')->'resumo');
insert into ai_r values ('car0', to_jsonb((select atraso_carencia from ag_config where barbearia_id = imb())));
insert into ai_r values ('pool0', ag_clube_pool(imb(), '2026-11-20', '2026-12-15'));
insert into ai_r values ('rel0', ag_x_relatorio(imb(), '{"de":"2026-11-20","ate":"2026-12-15"}')->'clube');
insert into ai_r values ('uso0', ag_x_clube_resumo(imb(), '{"de":"2026-11-20","ate":"2026-12-15"}')->'uso');
select chk('antes: a carência começa em 0 (como era) e o contrato que já estava no painel não tem atraso',
  air('car0') = '0'::jsonb and (select atraso_carencia from ag_config where barbearia_id = imb()) = 0
  and ag_atraso(imb(), aich('0720')) is null);

-- ---------------------------------------------------------------- 1) chave de uso único e lote
-- chave de mentira (64 letras); o banco só guarda o sha256 da chave
select repeat('cd34', 16) as ai_k, encode(sha256(convert_to(repeat('cd34', 16), 'UTF8')), 'hex') as ai_h \gset
insert into ai_r values ('k0', ag_imp_chave_nova(imb(), :'ai_h', 30));
set role anon;
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', left(:'ai_k', 31), 'assin_lote', '{"posicao":"2026-12-15"}')::text as ai_l0,
       ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_lote', '{"posicao":"2026-12-16","arquivo":"Planilha teste 033"}')::text as ai_l1,
       ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_lote', '{"posicao":"2026-10-15","arquivo":"Planilha teste 033"}')::text as ai_l2,
       ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_lote', '{"posicao":"15/12/2026","arquivo":"Planilha teste 033"}')::text as ai_l3 \gset
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_lote', '{"posicao":"2026-12-15","arquivo":"Planilha teste 033"}')::text as ai_l4 \gset
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_lote', '{"posicao":"2026-12-15","arquivo":"Planilha teste 033"}')::text as ai_l5,
       ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_lote', '{"posicao":"2026-12-15","arquivo":"Outra planilha"}')::text as ai_l6,
       ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_desfazer', '{}')::text as ai_l7 \gset
reset role;
insert into ai_r values ('l0', :'ai_l0'), ('l1', :'ai_l1'), ('l2', :'ai_l2'), ('l3', :'ai_l3'), ('l4', :'ai_l4'),
                        ('l5', :'ai_l5'), ('l6', :'ai_l6'), ('l7', :'ai_l7');
select air('l4')->>'lote' as ai_lote \gset
select chk('lote: chave curta não entra; posição no futuro, com mais de 60 dias ou fora do formato é recusada',
  aiok('k0') and aimot('l0') = 'chave' and aimot('l1') = 'posicao' and aimot('l2') = 'posicao' and aimot('l3') = 'posicao',
  jsonb_build_array(air('k0'), air('l0'), air('l1'), air('l2'), air('l3')));
select chk('lote: abre um lote novo e, com a mesma planilha, retoma o mesmo lote',
  aiok('l4') and not (air('l4')->>'retomado')::boolean and aiok('l5') and (air('l5')->>'retomado')::boolean
  and air('l5')->>'lote' = air('l4')->>'lote', jsonb_build_array(air('l4'), air('l5')));
select chk('lote: com um lote aberto, outra planilha é recusada (dizendo o lote, a data e quando abriu); desfazer não existe pela internet',
  aimot('l6') = 'lote_aberto' and air('l6')->>'lote' = air('l4')->>'lote' and air('l6')->>'posicao' = '2026-12-15'
  and air('l6') ? 'criado_em' and aimot('l7') = 'acao', jsonb_build_array(air('l6'), air('l7')));

-- ---------------------------------------------------------------- 2) parte com erro: nada entra
create temp table ai_v(k text primary key, pessoas jsonb, esperado text);
insert into ai_v values
 ('v_vazia', '[]', 'pessoas'),
 ('v_201', (select jsonb_agg(ai_ok('0790')) from generate_series(1, 201)), 'pessoas'),
 ('v_pessoa', '["texto"]', 'pessoa (posição 0)'),
 ('v_tel', jsonb_build_array(ai_ok('0790') || '{"telefone":"(11) 9000"}'), 'telefone (posição 0)'),
 ('v_plano', jsonb_build_array(ai_ok('0790') || '{"plano":"Plano que não existe"}'), 'plano (posição 0)'),
 ('v_valor0', jsonb_build_array(ai_ok('0790') || '{"valor":"0"}'), 'valor (posição 0)'),
 ('v_valor_virgula', jsonb_build_array(ai_ok('0790') || '{"valor":"80,00"}'), 'valor (posição 0)'),
 ('v_dia', jsonb_build_array(ai_ok('0790') || '{"dia":"32"}'), 'dia (posição 0)'),
 ('v_desde', jsonb_build_array(ai_ok('0790') || '{"desde":"2026-12-16"}'), 'desde (posição 0)'),
 ('v_desde_antigo', jsonb_build_array(ai_ok('0790') || '{"desde":"2016-12-01"}'), 'desde (posição 0)'),
 ('v_importado', jsonb_build_array(ai_ok('0790') || '{"importado":"sim"}'), 'importado (posição 0)'),
 ('v_cobranca', jsonb_build_array(ai_ok('0790') || '{"cobranca":"boleto"}'), 'cobranca (posição 0)'),
 ('v_forma', jsonb_build_array(ai_ok('0790') || '{"forma_pagamento":"cheque"}'), 'forma_pagamento (posição 0)'),
 ('v_externa', jsonb_build_array(ai_ok('0790') || '{"cobranca":"agenda_servico"}'), 'cobranca_externa (posição 0)'),
 ('v_cobs_obj', jsonb_build_array(ai_ok('0790') || '{"cobrancas":{"x":1}}'), 'cobrancas (posição 0)'),
 ('v_cobs_25', jsonb_build_array(ai_ok('0790') || jsonb_build_object('cobrancas',
     (select jsonb_agg(ai_cb(to_char(date '2025-12-10' + make_interval(months => g), 'YYYY-MM-DD'), '80.00', 'aberta'))
        from generate_series(0, 24) g))), 'cobrancas (posição 0)'),
 ('v_venc', jsonb_build_array(ai_ok('0790') || jsonb_build_object('cobrancas', jsonb_build_array(ai_cb('2027-03-01', '80.00', 'aberta')))),
     'vencimento (posição 0)'),
 ('v_cvalor', jsonb_build_array(ai_ok('0790') || jsonb_build_object('cobrancas', jsonb_build_array(ai_cb('2026-12-10', '-1', 'aberta')))),
     'valor (posição 0)'),
 ('v_status', jsonb_build_array(ai_ok('0790') || jsonb_build_object('cobrancas', jsonb_build_array(ai_cb('2026-12-10', '80.00', 'vencida')))),
     'status (posição 0)'),
 ('v_repetida', jsonb_build_array(ai_ok('0790') || jsonb_build_object('cobrancas', jsonb_build_array(
     ai_cb('2026-12-10', '80.00', 'aberta'), ai_cb('2026-12-20', '80.00', 'aberta')))), 'competencia_repetida (posição 0)'),
 ('v_pago_em', jsonb_build_array(ai_ok('0790') || jsonb_build_object('cobrancas', jsonb_build_array(
     ai_cb('2026-12-10', '80.00', 'paga', '2026-12-16', 'Pix')))), 'pago_em (posição 0)'),
 ('v_antes', jsonb_build_array(ai_ok('0790') || jsonb_build_object('cobrancas', jsonb_build_array(
     ai_cb('2026-11-10', '80.00', 'paga', '2026-11-10', 'Pix')))), 'antes_do_inicio (posição 0)'),
 ('v_meio', jsonb_build_array(ai_ok('0790'), ai_ok('0791') || '{"dia":"0"}'), 'dia (posição 1)');
insert into ai_r select k, ag_imp_carga(imb(), :'ai_k', 'assin_parte', jsonb_build_object('lote', :'ai_lote', 'pessoas', pessoas)) from ai_v;
insert into ai_r values ('v_lote', ag_imp_carga(imb(), :'ai_k', 'assin_parte',
  jsonb_build_object('lote', '00000000-0000-4000-8000-000000000033', 'pessoas', jsonb_build_array(ai_ok('0790')))));
insert into ai_r values ('v_lote_txt', ag_imp_carga(imb(), :'ai_k', 'assin_parte',
  jsonb_build_object('lote', 'não é um id', 'pessoas', jsonb_build_array(ai_ok('0790')))));
select chk('parte com erro: cada campo errado é recusado com o motivo e a posição (nunca o nome)',
  not exists(select 1 from ai_v v where coalesce(aimot(v.k), '') <> v.esperado or aiok(v.k))
  and aimot('v_lote') = 'lote' and aimot('v_lote_txt') = 'lote',
  (select jsonb_object_agg(v.k, air(v.k)) from ai_v v where coalesce(aimot(v.k), '') <> v.esperado or aiok(v.k)));
select chk('parte com erro: a parte inteira volta atrás (o assinante certo antes do errado não ficou)',
  not exists(select 1 from ag_assinantes where barbearia_id = imb() and telefone_chave in (aich('0790'), aich('0791')))
  and not exists(select 1 from ag_cobrancas where barbearia_id = imb() and assinante_chave in (aich('0790'), aich('0791')))
  and not exists(select 1 from ag_clientes where barbearia_id = imb() and chave in (aich('0790'), aich('0791')))
  and not exists(select 1 from ag_assinantes where imp_lote = :'ai_lote'::uuid));

-- ---------------------------------------------------------------- 3) parte certa (pelo site, como o carregador)
select jsonb_build_object('lote', :'ai_lote', 'pessoas', jsonb_build_array(
  -- 0: plano escrito com outra caixa e espaços; paga em dezembro
  ai_ps('0730', 'Assinante Teste 033 Um', 'plano teste 033  CABELO', '80.00', 10, '2026-12-01', true, 'manual', 'cartao', null,
        jsonb_build_array(ai_cb('2026-12-10', '80.00', 'paga', '2026-12-10', 'AS Pay - Cartão'))),
  -- 1: em aberto desde 05/12 (vencida)
  ai_ps('0731', 'Assinante Teste 033 Dois', 'Plano Teste 033 Cabelo', '80.00', 5, '2026-12-01', true, 'manual', 'pix', null,
        jsonb_build_array(ai_cb('2026-12-05', '80.00', 'aberta'))),
  -- 2: valor muito acima do plano (conferir) e em aberto para 20/12
  ai_ps('0732', 'Assinante Teste 033 Tres', 'Plano Teste 033 Barba', '200.00', 20, '2026-12-01', true, 'manual', null, null,
        jsonb_build_array(ai_cb('2026-12-20', '200.00', 'aberta'))),
  -- 3: ativo sem cobrança no Agenda Serviço
  ai_ps('0733', 'Assinante Teste 033 Quatro', 'Plano Teste 033 Cabelo', '80.00', 1, '2026-12-01', true, 'agenda_servico', 'cartao_pix',
        'Conferir: ativo sem cobrança no Agenda Serviço.'),
  -- 4: já está no painel; 5: é telefone extra do plano de outro
  ai_ok('0720'), ai_ok('0721'),
  -- 6: cliente novo do clube (já tinha ficha de cliente)
  ai_ps('0722', 'Assinante Teste 033 Cinco', 'Plano Teste 033 Cabelo', '80.00', 12, '2026-12-03', false, 'manual', 'pix', null,
        jsonb_build_array(ai_cb('2026-12-03', '80.00', 'paga', '2026-12-03', 'Pix'))),
  -- 7: novembro com outro valor e outro dia, e dezembro pago um dia depois (o contrato começa em novembro, como o carregador manda)
  ai_ps('0734', 'Assinante Teste 033 Seis', 'Plano Teste 033 Cabelo', '80.00', 10, '2026-11-01', true, 'manual', 'dinheiro', null,
        jsonb_build_array(ai_cb('2026-11-25', '75.00', 'paga', '2026-11-25', 'Dinheiro'), ai_cb('2026-12-10', '80.00', 'paga', '2026-12-11', 'Dinheiro'))),
  -- 8: mensalidade de R$ 0,00 paga (cortesia): conta como paga, sem recebimento
  ai_ps('0735', 'Assinante Teste 033 Sete', 'Plano Teste 033 Barba', '85.00', 15, '2026-12-01', true, 'manual', null, null,
        jsonb_build_array(ai_cb('2026-12-15', '0.00', 'paga', '2026-12-15', 'Cortesia')))
))::text as ai_parte \gset
set role anon;
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_parte', :'ai_parte'::jsonb)::text as ai_p1 \gset
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_parte', :'ai_parte'::jsonb)::text as ai_p2 \gset
reset role;
insert into ai_r values ('p1', :'ai_p1'), ('p2', :'ai_p2'), ('fora1', ai_fora());
select chk('parte certa: cria 7 contratos e 6 fichas; 5 pagas (R$ 315), 2 em aberto (R$ 280), 4 recebimentos (R$ 315)',
  aiok('p1') and ain('p1', 'criados') = 7 and ain('p1', 'clientes_novos') = 6 and ain('p1', 'pagas') = 5 and ain('p1', 'valor_pagas') = 315
  and ain('p1', 'abertas') = 2 and ain('p1', 'valor_abertas') = 280 and ain('p1', 'recebimentos') = 4 and ain('p1', 'valor_recebimentos') = 315,
  air('p1'));
select chk('parte certa: quem já está no painel e o telefone extra de outro plano ficam de fora, só com a posição e o motivo',
  air('p1')->'pulados' = '[{"i": 4, "motivo": "ja_no_painel"}, {"i": 5, "motivo": "outro_plano"}]'::jsonb
  and not exists(select 1 from jsonb_array_elements(air('p1')->'pulados') x where x ? 'nome' or x ? 'telefone'),
  air('p1')->'pulados');
select chk('mandar a mesma parte de novo (resposta perdida) não duplica nada: os 7 voltam como "ja_importado"',
  aiok('p2') and ain('p2', 'criados') = 0 and ain('p2', 'pagas') = 0 and jsonb_array_length(air('p2')->'pulados') = 9
  and (select count(*) from jsonb_array_elements(air('p2')->'pulados') x where x->>'motivo' = 'ja_importado') = 7
  and (select count(*) from ag_assinantes where imp_lote = :'ai_lote'::uuid) = 7
  and (select count(*) from ag_cobrancas where imp_lote = :'ai_lote'::uuid) = 7, air('p2'));
select chk('contratos: ativos, mensais, com o valor e o dia de cada um, o nome do plano cadastrado e o telefone como veio',
  (select count(*) from ag_assinantes s join ag_planos p on p.id = s.plano_id
    where s.imp_lote = :'ai_lote'::uuid and s.status = 'ativo' and s.recorrencia = 'mensal' and not s.excluido
      and s.plano = p.nome and p.nome like 'Plano Teste 033 %' and s.telefone like '(11) 90000-07%') = 7
  and (select s.plano = 'Plano Teste 033 Cabelo' and s.valor = 80 and s.dia_vencimento = 10 and s.importado and s.desde = '2026-12-01'
         and s.forma_pagamento = 'cartao' and s.cobranca = 'manual' from ag_assinantes s where s.telefone_chave = aich('0730'))
  and (select not s.importado and s.desde = '2026-12-03' from ag_assinantes s where s.telefone_chave = aich('0722'))
  and (select s.cobranca = 'agenda_servico' and s.obs = 'Conferir: ativo sem cobrança no Agenda Serviço.'
         from ag_assinantes s where s.telefone_chave = aich('0733')));
select chk('contratos: valor muito longe do preço do plano ganha "Conferir valor" (só ele)',
  (select s.obs = 'Conferir valor (plano: R$ 85,00).' from ag_assinantes s where s.telefone_chave = aich('0732'))
  and (select count(*) from ag_assinantes s where s.imp_lote = :'ai_lote'::uuid and s.obs like '%Conferir valor%') = 1);
select chk('fichas de cliente: a que já existia ficou com o nome dela e sem o lote; as novas têm o lote',
  (select x.nome = 'Cliente Teste 033 Antigo' and x.imp_lote is null from ag_clientes x where x.barbearia_id = imb() and x.chave = aich('0722'))
  and (select count(*) from ag_clientes x where x.imp_lote = :'ai_lote'::uuid) = 6
  and (select x.nome = 'Assinante Teste 033 Um' from ag_clientes x where x.barbearia_id = imb() and x.chave = aich('0730')));
select chk('cobranças: igual ao que o contrato calcularia fica "não editada"; outro valor ou outro dia fica gravada',
  (select string_agg(right(c.assinante_chave, 2) || to_char(c.competencia, 'MM') || case when c.editada then 'E' else '-' end, ' '
                     order by c.assinante_chave, c.competencia)
     from ag_cobrancas c where c.imp_lote = :'ai_lote'::uuid) = '2212- 3012- 3112- 3212- 3411E 3412- 3512E',
  to_jsonb((select string_agg(right(c.assinante_chave, 2) || to_char(c.competencia, 'MM') || case when c.editada then 'E' else '-' end, ' '
                     order by c.assinante_chave, c.competencia) from ag_cobrancas c where c.imp_lote = :'ai_lote'::uuid)));
select chk('recebimentos: um por mensalidade paga com valor, ligado à cobrança, com a data e a forma da planilha',
  (select count(*) from ag_cobrancas c join ag_clube_receb r on r.id = c.receb_id
    where c.imp_lote = :'ai_lote'::uuid and r.imp_lote = :'ai_lote'::uuid and c.status = 'paga' and r.data = c.pago_em
      and r.valor = c.valor and r.forma_nome = c.forma_nome and r.descricao = 'Mensalidade ' || to_char(c.competencia, 'MM/YYYY')) = 4
  and (select c.receb_id is null and c.status = 'paga' and c.valor = 0 from ag_cobrancas c where c.assinante_chave = aich('0735'))
  and (select count(*) from ag_clube_receb r where r.imp_lote = :'ai_lote'::uuid) = 4);
select chk('a importação não manda WhatsApp nem aviso no painel', air('fora1') = air('fora0'), jsonb_build_array(air('fora0'), air('fora1')));
select chk('o lote guarda o que as partes gravaram e cada contrato, quando foi criado (para o "desfazer" ver o que mudou depois)',
  (select parcial from ag_imp_assin_lotes where id = :'ai_lote'::uuid) = '{"assinantes": 7, "pagas": 5, "abertas": 2, "recebimentos": 4}'::jsonb
  and not exists(select 1 from ag_assinantes where imp_lote = :'ai_lote'::uuid and (imp_em is null or atualizado_em <> imp_em)),
  (select parcial from ag_imp_assin_lotes where id = :'ai_lote'::uuid));

-- ---------------------------------------------------------------- 4) fim do lote
-- o que a planilha diz (o carregador manda): o lote só fecha se o banco bater com isso
select '{"assinantes": 7, "manual": 6, "agenda_servico": 1, "valor_mensal": "685.00", "pagas": 5, "valor_pagas": "315.00",
         "abertas": 2, "valor_abertas": "280.00", "recebimentos": 4, "valor_recebimentos": "315.00"}' as ai_esp \gset
set role anon;
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_fim', jsonb_build_object('lote', :'ai_lote'))::text as ai_f0,
       ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_fim',
         jsonb_build_object('lote', :'ai_lote', 'esperado', :'ai_esp'::jsonb || '{"pagas": 4}'))::text as ai_f0b \gset
reset role;
insert into ai_r values ('f0', :'ai_f0'), ('f0b', :'ai_f0b'),
  ('f0_aberto', to_jsonb((select fim_em is null from ag_imp_assin_lotes where id = :'ai_lote'::uuid)));
set role anon;
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_fim', jsonb_build_object('lote', :'ai_lote', 'esperado', :'ai_esp'::jsonb))::text as ai_f1 \gset
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_fim', jsonb_build_object('lote', :'ai_lote'))::text as ai_f2,
       ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_parte', :'ai_parte'::jsonb)::text as ai_f3,
       ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_lote', '{"posicao":"2026-12-15","arquivo":"Planilha teste 033"}')::text as ai_f6 \gset
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'fim', '{}')::text as ai_f4 \gset
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_fim', jsonb_build_object('lote', :'ai_lote'))::text as ai_f5 \gset
reset role;
insert into ai_r values ('f1', :'ai_f1'), ('f2', :'ai_f2'), ('f3', :'ai_f3'), ('f4', :'ai_f4'), ('f5', :'ai_f5'), ('f6', :'ai_f6');
select chk('fim: sem o que a planilha diz, ou com algo diferente, não fecha: diz o que não bateu e o lote continua aberto',
  aimot('f0') = 'esperado' and aimot('f0b') = 'nao_bateu' and air('f0b')->'diferente' = '["pagas"]'::jsonb
  and air('f0b')->>'lote' = :'ai_lote' and (air('f0b')->'resumo'->>'pagas')::int = 5 and air('f0_aberto') = 'true'::jsonb,
  jsonb_build_array(air('f0'), air('f0b'), air('f0_aberto')));
select chk('fim: guarda o resumo do lote (contratos, valores, vencidas e recebimentos)',
  aiok('f1') and air('f1')->'resumo' = air('f1')->'resumo_gravado'
  and (air('f1')->'resumo') @> '{"assinantes": 7, "manual": 6, "agenda_servico": 1, "conferir_valor": 1, "clientes_novos": 6,
                                 "pagas": 5, "abertas": 2, "vencidas": 1, "canceladas": 0, "recebimentos": 4}'::jsonb
  and (air('f1')->'resumo'->>'valor_mensal')::numeric = 685 and (air('f1')->'resumo'->>'valor_pagas')::numeric = 315
  and (air('f1')->'resumo'->>'valor_abertas')::numeric = 280 and (air('f1')->'resumo'->>'valor_recebimentos')::numeric = 315,
  air('f1'));
select chk('fim: chamar de novo só devolve o resumo; lote fechado não aceita parte; a mesma planilha não abre outro lote; "fim" apaga a chave',
  aiok('f2') and air('f2')->'resumo_gravado' = air('f1')->'resumo' and aimot('f3') = 'lote' and aiok('f4') and aimot('f5') = 'chave'
  and aimot('f6') = 'ja_importado' and air('f6')->>'lote' = :'ai_lote' and air('f6') ? 'fim_em'
  and not exists(select 1 from ag_imp_chave where barbearia_id = imb())
  and (select l.fim_em is not null and l.desfeito_em is null and l.posicao = '2026-12-15' and l.arquivo = 'Planilha teste 033'
         from ag_imp_assin_lotes l where l.id = :'ai_lote'::uuid),
  jsonb_build_array(air('f2'), air('f3'), air('f4'), air('f5'), air('f6')));

-- ---------------------------------------------------------------- 5) painel: contratos, ficha e atraso
insert into ai_r values ('res1', ag_x_assinantes(imb(), '{}')->'resumo');
select chk('contratos: quem está com mensalidade vencida conta em "Inadimplentes" (os outros 6 em "Ativos")',
  ain('res1', 'ativos') = ain('res0', 'ativos') + 6 and ain('res1', 'inadimplentes') = ain('res0', 'inadimplentes') + 1,
  jsonb_build_array(air('res0'), air('res1')));
select chk('contratos: o filtro "Inadimplentes" traz o contrato em atraso marcado como atrasado; "Ativos" não traz',
  (ai_na('inadimplente', '0731')->>'atrasado')::boolean and (ai_na('inadimplente', '0731')->>'vencidas')::int = 1
  and ai_na('ativo', '0731') is null and not (ai_na('ativo', '0730')->>'atrasado')::boolean and ai_na('inadimplente', '0730') is null,
  jsonb_build_array(ai_na('inadimplente', '0731'), ai_na('ativo', '0730')));
select chk('ficha: diz se o contrato está em atraso',
  (ag_x_assinante(imb(), jsonb_build_object('chave', aich('0731')))->'assinante'->>'atrasado')::boolean
  and not (ag_x_assinante(imb(), jsonb_build_object('chave', aich('0730')))->'assinante'->>'atrasado')::boolean);
select chk('atraso (site e painel): só o contrato com mensalidade vencida; nenhum vencido "inventado" pelo cálculo do contrato',
  ag_atraso(imb(), aich('0731')) @> '{"qtd": 1, "vencimento": "2026-12-05", "dias": 10}'::jsonb
  and (ag_atraso(imb(), aich('0731'))->>'valor')::numeric = 80
  and not exists(select 1 from unnest(array['0730','0732','0733','0722','0734','0735']) x where ag_atraso(imb(), aich(x)) is not null)
  and (select count(*) from ag_cob_ciclos(imb(), date '2026-12-15' - 400, date '2026-12-14') c
        where c.chave in (select telefone_chave from ag_assinantes where imp_lote = :'ai_lote'::uuid) and c.status = 'vencida') = 1,
  ag_atraso(imb(), aich('0731')));
select chk('cálculo do contrato: "Pelo Agenda Serviço" fica como externa; janeiro aparece em aberto no dia de cada um',
  exists(select 1 from ag_cob_ciclos(imb(), '2026-12-01', '2026-12-31', aich('0733')) c where c.status = 'externa' and c.vencimento = '2026-12-01')
  and exists(select 1 from ag_cob_ciclos(imb(), '2027-01-01', '2027-01-31', aich('0730')) c where c.status = 'aberta' and c.vencimento = '2027-01-10')
  and exists(select 1 from ag_cob_ciclos(imb(), '2027-01-01', '2027-01-31', aich('0722')) c where c.status = 'aberta' and c.vencimento = '2027-01-12'));

-- ---------------------------------------------------------------- 6) carência do atraso (Configurações)
insert into ai_r values ('c10', tt('config_salvar', '{"atraso_carencia":"10"}'));
insert into ai_r values ('c10_res', ag_x_assinantes(imb(), '{}')->'resumo');
select chk('carência 10 dias: vencida em 05/12 ainda não é atraso (no site, ao marcar e na lista), mas continua "vencida"',
  aiok('c10') and (select atraso_carencia from ag_config where barbearia_id = imb()) = 10
  and ag_atraso(imb(), aich('0731')) is null and ai_na('inadimplente', '0731') is null
  and not (ai_na('ativo', '0731')->>'atrasado')::boolean and (ai_na('ativo', '0731')->>'vencidas')::int = 1
  and ain('c10_res', 'inadimplentes') = ain('res0', 'inadimplentes')
  and not (ag_x_assinante(imb(), jsonb_build_object('chave', aich('0731')))->'assinante'->>'atrasado')::boolean,
  jsonb_build_array(air('c10'), air('c10_res'), ai_na('ativo', '0731')));
insert into ai_r values ('c9', tt('config_salvar', '{"atraso_carencia":"9"}'));
select chk('carência 9 dias: no 10º dia vira atraso (contando os dias desde o vencimento)',
  aiok('c9') and ag_atraso(imb(), aich('0731')) @> '{"qtd": 1, "dias": 10}'::jsonb
  and (ai_na('inadimplente', '0731')->>'atrasado')::boolean, ag_atraso(imb(), aich('0731')));
insert into ai_r values ('c99', tt('config_salvar', '{"atraso_carencia":"99"}'));
insert into ai_r values ('c99v', to_jsonb((select atraso_carencia from ag_config where barbearia_id = imb())));
insert into ai_r values ('cneg', tt('config_salvar', '{"atraso_carencia":"-3"}'));
insert into ai_r values ('cnegv', to_jsonb((select atraso_carencia from ag_config where barbearia_id = imb())));
insert into ai_r values ('cvazio', tt('config_salvar', '{"atraso_carencia":"","fila_ativa":true}'));
insert into ai_r values ('cvaziov', to_jsonb((select atraso_carencia from ag_config where barbearia_id = imb())));
select chk('carência: fica entre 0 e 30 dias; vazio mantém o que estava; o banco não aceita fora disso',
  aiok('c99') and air('c99v') = '30' and aiok('cneg') and air('cnegv') = '0' and aiok('cvazio') and air('cvaziov') = '0'
  and ai_tenta('update ag_config set atraso_carencia = 31 where barbearia_id = ''60cd4fbd-dc1b-45ba-97d1-052cb6c191c7''') like '%atraso_carencia%'
  and (select to_jsonb(c) ? 'atraso_carencia' from ag_config c where c.barbearia_id = imb()),
  jsonb_build_array(air('c99v'), air('cnegv'), air('cvaziov')));
select chk('Contratos: "R$ por mês nos contratos ativos" soma os mesmos contratos da aba Ativos (sem os em atraso)',
  ain('res1', 'mensal') - ain('res0', 'mensal') = 605 and ain('c10_res', 'mensal') - ain('res0', 'mensal') = 685,
  jsonb_build_array(air('res0'), air('res1'), air('c10_res')));
-- comanda e agenda: "Inadimplente no clube" só passada a carência (um horário de mentira hoje, desfeito no fim)
create or replace function ai_dia_cob() returns jsonb language plpgsql as $$
declare v_id uuid; v0 jsonb; v10 jsonb;
begin
  begin
    insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, is_clube)
    values (imb(), (select id from ag_barbeiros where barbearia_id = imb() order by id limit 1), 'Assinante Teste 033 Dois',
            '(11) 90000-0731', aich('0731'), ag_hoje(), '05:00', '05:45', 45, true)
    returning id into v_id;
    update ag_config set atraso_carencia = 0 where barbearia_id = imb();
    select e->'clube_cob' into v0 from jsonb_array_elements(ag_x_dia(imb(), jsonb_build_object('data', ag_hoje()))->'agendamentos') e
     where (e->>'id')::uuid = v_id;
    update ag_config set atraso_carencia = 10 where barbearia_id = imb();
    select e->'clube_cob' into v10 from jsonb_array_elements(ag_x_dia(imb(), jsonb_build_object('data', ag_hoje()))->'agendamentos') e
     where (e->>'id')::uuid = v_id;
    raise exception 'ai_r:%', jsonb_build_object('car0', v0, 'car10', v10)::text;
  exception when raise_exception then
    if sqlerrm like 'ai\_r:%' then return substr(sqlerrm, 6)::jsonb; end if;
    raise;
  end;
end $$;
insert into ai_r values ('dia_cob', ai_dia_cob());
select chk('comanda: mensalidade vencida há 10 dias é atraso com carência 0; com carência 10 aparece em aberto, sem "Inadimplente"',
  air('dia_cob')->'car0' @> '{"qtd": 1, "vencimento": "2026-12-05", "atrasado": true}'::jsonb
  and air('dia_cob')->'car10' @> '{"qtd": 1, "vencimento": "2026-12-05", "atrasado": false}'::jsonb
  and not exists(select 1 from ag_agendamentos where barbearia_id = imb() and cliente_chave = aich('0731')),
  air('dia_cob'));
-- a carência decide SE há atraso; a quantidade e o valor contam todas as vencidas; o bloqueio do site conta depois da carência
create or replace function ai_carencia_ver() returns jsonb language plpgsql as $$
declare v jsonb;
begin
  begin
    update ag_assinantes set desde = '2026-11-01' where barbearia_id = imb() and telefone_chave = aich('0731');
    update ag_config set atraso_carencia = 30, atraso_site = true, atraso_dias_max = 15 where barbearia_id = imb();
    v := jsonb_build_object('atraso', ag_atraso(imb(), aich('0731')));
    v := v || jsonb_build_object('site15', ag_atraso_site(imb(), v->'atraso'));
    update ag_config set atraso_dias_max = 5 where barbearia_id = imb();
    v := v || jsonb_build_object('site5', ag_atraso_site(imb(), v->'atraso'));
    raise exception 'ai_r:%', v::text;
  exception when raise_exception then
    if sqlerrm like 'ai\_r:%' then return substr(sqlerrm, 6)::jsonb; end if;
    raise;
  end;
end $$;
insert into ai_r values ('car_qtd', ai_carencia_ver());
select chk('carência 30: novembro (40 dias) é atraso e o aviso conta as 2 vencidas (R$ 160), não só a mais antiga',
  air('car_qtd')->'atraso' @> '{"qtd": 2, "vencimento": "2026-11-05", "dias": 40}'::jsonb
  and (air('car_qtd')->'atraso'->>'valor')::numeric = 160
  and (select s.desde = '2026-12-01' from ag_assinantes s where s.barbearia_id = imb() and s.telefone_chave = aich('0731')),
  air('car_qtd'));
select chk('bloqueio do site conta depois da carência: 40 dias com carência 30 = 10 de atraso (bloqueia com 5, não com 15)',
  air('car_qtd')->'site15' = 'true'::jsonb and air('car_qtd')->'site5' = 'false'::jsonb, air('car_qtd'));
update ag_config set atraso_carencia = 0 where barbearia_id = imb();

-- ---------------------------------------------------------------- 6b) contrato importado editado no painel (testado e desfeito)
-- salva no painel, lê as cobranças e desfaz tudo (devolve o que viu)
create or replace function ai_salvar_ver(p_suf text, p_d jsonb, p_de date, p_ate date) returns jsonb language plpgsql as $$
declare v_r jsonb; v_c text; v_a jsonb; v_v int; v_s jsonb;
begin
  begin
    v_r := ag_x_assinante_salvar(imb(), p_d);
    select string_agg(concat_ws(' ', to_char(c.vencimento, 'DD/MM'), c.status, case when c.status = 'cancelada' then c.descricao end),
                      '; ' order by c.vencimento)
      into v_c from ag_cob_ciclos(imb(), p_de, p_ate, aich(p_suf)) c;
    v_a := ag_atraso(imb(), aich(p_suf));
    select count(*) into v_v from ag_cob_ciclos(imb(), date '2026-12-15' - 400, date '2026-12-14', aich(p_suf)) c where c.status = 'vencida';
    select jsonb_build_object('importado', s.importado, 'desde', s.desde, 'cobranca', s.cobranca) into v_s
      from ag_assinantes s where s.barbearia_id = imb() and s.telefone_chave = aich(p_suf);
    raise exception 'ai_r:%', jsonb_build_object('salvar', v_r, 'ciclos', v_c, 'atraso', v_a, 'vencidas', v_v, 'contrato', v_s)::text;
  exception when raise_exception then
    if sqlerrm like 'ai\_r:%' then return substr(sqlerrm, 6)::jsonb; end if;
    raise;
  end;
end $$;
insert into ai_r values ('e1', ai_salvar_ver('0733', jsonb_build_object('chave', aich('0733'), 'telefone', '(11) 90000-0733',
  'nome', 'Assinante Teste 033 Quatro', 'plano_id', (select id from ag_planos where barbearia_id = imb() and nome = 'Plano Teste 033 Cabelo'),
  'valor', '80', 'dia_vencimento', '1', 'status', 'ativo', 'recorrencia', 'mensal', 'cobranca', 'manual', 'forma_pagamento', 'cartao_pix'),
  '2026-12-01', '2027-01-31'));
insert into ai_r values ('e2', ai_salvar_ver('0730', jsonb_build_object('chave', aich('0730'), 'telefone', '(11) 90000-0730',
  'nome', 'Assinante Teste 033 Um', 'plano_id', (select id from ag_planos where barbearia_id = imb() and nome = 'Plano Teste 033 Cabelo'),
  'valor', '80', 'dia_vencimento', '10', 'status', 'ativo', 'recorrencia', 'mensal', 'cobranca', 'manual', 'forma_pagamento', 'cartao',
  'desde', '2026-09-05'), '2026-09-01', '2026-12-31'));
select chk('painel: passar o contrato de "Pelo Agenda Serviço" para Manual deixa o que venceu até ontem como cobrado por lá (não vencido)',
  (air('e1')->'salvar'->>'ok')::boolean and air('e1')->'contrato'->>'cobranca' = 'manual'
  and air('e1')->>'ciclos' = '01/12 cancelada Cobrada pelo Agenda Serviço; 01/01 aberta'
  and air('e1')->'atraso' = 'null'::jsonb and (air('e1')->>'vencidas')::int = 0, air('e1'));
select chk('painel: colocar a data real de início num contrato importado não cria vencidas nos meses antes da importação',
  (air('e2')->'salvar'->>'ok')::boolean and air('e2')->'contrato' @> '{"importado": false, "desde": "2026-09-05"}'::jsonb
  and air('e2')->>'ciclos' = '05/09 cancelada Antes da importação; 10/10 cancelada Antes da importação; 10/11 cancelada Antes da importação; 10/12 paga'
  and air('e2')->'atraso' = 'null'::jsonb and (air('e2')->>'vencidas')::int = 0, air('e2'));
select chk('painel: o teste acima foi desfeito (contratos e cobranças como estavam)',
  (select s.cobranca = 'agenda_servico' and s.importado from ag_assinantes s where s.barbearia_id = imb() and s.telefone_chave = aich('0733'))
  and (select s.desde = '2026-12-01' and s.importado from ag_assinantes s where s.barbearia_id = imb() and s.telefone_chave = aich('0730'))
  and (select count(*) from ag_cobrancas c where c.barbearia_id = imb() and c.assinante_chave in (aich('0733'), aich('0730'))) = 1);

-- ---------------------------------------------------------------- 7) valor do clube: o lançado nos dias do Agenda Serviço não soma de novo
insert into ai_r values ('pool1', ag_clube_pool(imb(), '2026-11-20', '2026-12-15'));
insert into ai_r values ('rel1', ag_x_relatorio(imb(), '{"de":"2026-11-20","ate":"2026-12-15"}')->'clube');
insert into ai_r values ('uso1', ag_x_clube_resumo(imb(), '{"de":"2026-11-20","ate":"2026-12-15"}')->'uso');
select chk('valor do clube: R$ 315 lançados, R$ 75 em dia que veio do Agenda Serviço (novembro); só R$ 240 somam',
  ain('pool1', 'registrado') - ain('pool0', 'registrado') = 315 and ain('pool1', 'coberto') - ain('pool0', 'coberto') = 75
  and ain('pool1', 'fora') - ain('pool0', 'fora') = 240 and ain('pool1', 'valor') - ain('pool0', 'valor') = 240
  and ain('pool1', 'agenda_servico') = ain('pool0', 'agenda_servico')
  and ain('pool1', 'valor') = ain('pool1', 'fora') + ain('pool1', 'agenda_servico'),
  jsonb_build_array(air('pool0'), air('pool1')));
select chk('Relatório e tela do Clube usam a mesma conta (registrado, coberto e valor do clube)',
  ain('rel1', 'registrado') - ain('rel0', 'registrado') = 315 and ain('rel1', 'coberto') - ain('rel0', 'coberto') = 75
  and ain('rel1', 'usado') - ain('rel0', 'usado') = 240
  and ain('uso1', 'recebido') - ain('uso0', 'recebido') = 315 and ain('uso1', 'coberto') - ain('uso0', 'coberto') = 75
  and ain('uso1', 'valor_clube') - ain('uso0', 'valor_clube') = 240 and ain('uso1', 'valor_clube') = ain('rel1', 'usado')
  and air('uso1') ? 'minutos_total' and air('uso1') ? 'atendimentos_total',
  jsonb_build_array(air('rel1'), air('uso1')));
select chk('valor digitado no Relatório continua valendo por cima da conta',
  (ag_x_relatorio(imb(), '{"de":"2026-11-20","ate":"2026-12-15","clube_recebido":"1234.50"}')->'clube'->>'usado')::numeric = 1234.50);
-- pagamento online (InfinitePay) o Agenda Serviço não viu: soma sempre, mesmo num dia que veio de lá
insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao)
values (imb(), '2026-11-28', 20, aich('0740'), 'InfinitePay Pix', 'Teste 033 pago online');
insert into ai_r values ('pool2', ag_clube_pool(imb(), '2026-11-20', '2026-12-15'));
select chk('valor do clube: pagamento online (InfinitePay) num dia do Agenda Serviço soma (não fica como "já contado")',
  ain('pool2', 'registrado') - ain('pool1', 'registrado') = 20 and ain('pool2', 'coberto') = ain('pool1', 'coberto')
  and ain('pool2', 'fora') - ain('pool1', 'fora') = 20 and ain('pool2', 'valor') - ain('pool1', 'valor') = 20,
  jsonb_build_array(air('pool1'), air('pool2')));
delete from ag_clube_receb where barbearia_id = imb() and assinante_chave = aich('0740');
-- recebimento que veio da planilha é do Agenda Serviço, qualquer que seja o nome da forma: fica como já contado
insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao, imp_lote)
values (imb(), '2026-11-28', 30, aich('0741'), 'InfinitePay Cartão', 'Teste 033 veio da planilha', :'ai_lote');
insert into ai_r values ('pool3', ag_clube_pool(imb(), '2026-11-20', '2026-12-15'));
select chk('valor do clube: recebimento que veio da planilha num dia do Agenda Serviço fica como já contado, mesmo com forma "InfinitePay"',
  ain('pool3', 'registrado') - ain('pool1', 'registrado') = 30 and ain('pool3', 'coberto') - ain('pool1', 'coberto') = 30
  and ain('pool3', 'fora') = ain('pool1', 'fora') and ain('pool3', 'valor') = ain('pool1', 'valor'),
  jsonb_build_array(air('pool1'), air('pool3')));
delete from ag_clube_receb where barbearia_id = imb() and assinante_chave = aich('0741');
insert into ai_r values ('cr_dono', ag_x_clube_resumo(imb(), '{"de":"2026-11-20","ate":"2026-12-15"}')->'uso');
insert into ai_r values ('cr_staff', ag_adm_filtrar(imb(), '{"papel":"barbeiro","perms":{"clube":true}}', 'clube_resumo', '{}',
  ag_x_clube_resumo(imb(), '{"de":"2026-11-20","ate":"2026-12-15"}'))->'uso');
insert into ai_r values ('cr_rel', ag_adm_filtrar(imb(), '{"papel":"barbeiro","perms":{"clube":true,"relatorios":true}}', 'clube_resumo', '{}',
  ag_x_clube_resumo(imb(), '{"de":"2026-11-20","ate":"2026-12-15"}'))->'uso');
select chk('Clube para quem não vê Relatórios: sem o valor do Agenda Serviço; recebido e valor-hora só com o lançado fora dos dias de lá',
  not (air('cr_staff') ?| array['agenda_servico', 'coberto', 'valor_clube', 'minutos_total', 'atendimentos_total'])
  and ain('cr_dono', 'coberto') > 0
  and ain('cr_staff', 'recebido') = ain('cr_dono', 'recebido') - ain('cr_dono', 'coberto')
  and ain('cr_staff', 'valor_hora') = case when ain('cr_staff', 'minutos') > 0
        then round(ain('cr_staff', 'recebido') / (ain('cr_staff', 'minutos') / 60.0), 2) else 0 end
  and ain('cr_staff', 'valor_hora_previsto') = 0
  and air('cr_rel') ? 'valor_clube' and air('cr_rel') ? 'agenda_servico' and ain('cr_rel', 'recebido') = ain('cr_dono', 'recebido')
  -- período com dias do Agenda Serviço: o painel diz que é só a parte deste sistema
  and air('cr_staff')->'parcial' = 'true'::jsonb and not (air('cr_rel') ? 'parcial'),
  jsonb_build_array(air('cr_dono'), air('cr_staff'), air('cr_rel')));
-- a conta do filtro com números conhecidos (2 horas de clube neste sistema)
insert into ai_r values ('cr_f1', ag_adm_filtrar(imb(), '{"papel":"barbeiro","perms":{"clube":true}}', 'clube_resumo', '{}',
  '{"ok":true,"uso":{"recebido":315,"coberto":75,"agenda_servico":100,"valor_clube":340,"minutos":120,"minutos_total":600,"atendimentos_total":9,"previsto":500,"valor_hora":34,"valor_hora_previsto":50}}')->'uso');
insert into ai_r values ('cr_f2', ag_adm_filtrar(imb(), '{"papel":"barbeiro","perms":{"clube":true}}', 'clube_resumo', '{}',
  '{"ok":true,"uso":{"recebido":315,"coberto":0,"agenda_servico":0,"valor_clube":315,"minutos":120,"minutos_total":120,"atendimentos_total":3,"previsto":500,"valor_hora":157.5,"valor_hora_previsto":250}}')->'uso');
insert into ai_r values ('cr_f3', ag_adm_filtrar(imb(), '{"papel":"barbeiro","perms":{"clube":true}}', 'clube_resumo', '{}',
  '{"ok":true,"uso":{"recebido":200,"coberto":0,"agenda_servico":100,"valor_clube":300,"minutos":60,"minutos_total":180,"atendimentos_total":4,"previsto":300,"valor_hora":100,"valor_hora_previsto":100}}')->'uso');
select chk('Clube para quem não vê Relatórios: R$ 75 lançados em dia do Agenda Serviço saem do recebido (R$ 240 ÷ 2 h = R$ 120); previsto ÷ horas só sem dias de lá',
  ain('cr_f1', 'recebido') = 240 and ain('cr_f1', 'valor_hora') = 120 and ain('cr_f1', 'valor_hora_previsto') = 0
  and ain('cr_f2', 'recebido') = 315 and ain('cr_f2', 'valor_hora') = 157.5 and ain('cr_f2', 'valor_hora_previsto') = 250
  and ain('cr_f3', 'recebido') = 200 and ain('cr_f3', 'valor_hora') = 200 and ain('cr_f3', 'valor_hora_previsto') = 0
  and air('cr_f1')->'parcial' = 'true'::jsonb and air('cr_f2')->'parcial' = 'false'::jsonb and air('cr_f3')->'parcial' = 'true'::jsonb
  and not (air('cr_f1') ?| array['agenda_servico', 'coberto', 'valor_clube', 'minutos_total', 'atendimentos_total']),
  jsonb_build_array(air('cr_f1'), air('cr_f2'), air('cr_f3')));

-- ---------------------------------------------------------------- 7b) pagamento online de quem veio do Agenda Serviço (testado e desfeito)
-- com o pagamento online ligado, devolve o que o site veria com "Inclusive os assinantes que vieram do Agenda Serviço"
-- desligado (p_imp false) ou ligado (true); desfaz tudo no fim
create or replace function ai_pag_ver(p_imp boolean) returns jsonb language plpgsql as $$
declare v jsonb; v_p jsonb;
begin
  begin
    insert into ag_pag_config(barbearia_id, infinitetag, ativo, atraso_online, importados_online)
    values (imb(), 'demoi_barbearia', true, true, p_imp)
    on conflict (barbearia_id) do update set infinitetag = excluded.infinitetag, ativo = true, atraso_online = true,
                                             importados_online = excluded.importados_online;
    begin
      v_p := ag_pag_preparar(imb(), '', '{"tipo":"cobranca","telefone":"(11) 90000-0732"}');
    exception when others then
      v_p := jsonb_build_object('erro', sqlerrm);
    end;
    v := jsonb_build_object(
      'on_0732', ag_pag_clube_on(imb(), aich('0732')),
      'on_0720', ag_pag_clube_on(imb(), aich('0720')),
      'cob_0732', ag_reconhecer(imb(), '(11) 90000-0732')::jsonb->'cobranca',
      'online_0731', ag_reconhecer(imb(), '(11) 90000-0731')::jsonb->'atraso'->'online',
      'prep_0732', v_p,
      'config', ag_x_pag_config(imb(), '{}') - 'api_final');
    raise exception 'ai_r:%', v::text;
  exception when raise_exception then
    if sqlerrm like 'ai\_r:%' then return substr(sqlerrm, 6)::jsonb; end if;
    raise;
  end;
end $$;
-- salva pelo painel (Configurações › Pagamentos online) e desfaz
create or replace function ai_pag_salvar_ver() returns jsonb language plpgsql as $$
declare v jsonb := '{}';
begin
  begin
    v := v || jsonb_build_object('s1', tt('pag_config_salvar', '{"infinitetag":"demoi_barbearia","importados_online":true}'));
    v := v || jsonb_build_object('v1', (select importados_online from ag_pag_config where barbearia_id = imb()));
    v := v || jsonb_build_object('s2', tt('pag_config_salvar', '{"taxa_clube":1}'));
    v := v || jsonb_build_object('v2', (select importados_online from ag_pag_config where barbearia_id = imb()));
    v := v || jsonb_build_object('s3', tt('pag_config_salvar', '{"importados_online":false}'));
    v := v || jsonb_build_object('v3', (select importados_online from ag_pag_config where barbearia_id = imb()));
    raise exception 'ai_r:%', v::text;
  exception when raise_exception then
    if sqlerrm like 'ai\_r:%' then return substr(sqlerrm, 6)::jsonb; end if;
    raise;
  end;
end $$;
insert into ai_r values ('pg_antes', coalesce((select to_jsonb(c) from ag_pag_config c where c.barbearia_id = imb()), 'null'::jsonb));
insert into ai_r values ('pg_off', ai_pag_ver(false));
insert into ai_r values ('pg_on', ai_pag_ver(true));
insert into ai_r values ('pg_salvar', ai_pag_salvar_ver());
insert into ai_r values ('pg_depois', coalesce((select to_jsonb(c) from ag_pag_config c where c.barbearia_id = imb()), 'null'::jsonb));
select chk('pagamento online: quem veio da lista não vê "Pagar" no site enquanto a opção estiver desligada (o Agenda Serviço ainda cobra)',
  air('pg_off')->'on_0732' = 'false'::jsonb and jsonb_typeof(air('pg_off')->'cob_0732') = 'null'
  and air('pg_off')->'online_0731' = 'false'::jsonb and air('pg_off')->'prep_0732'->>'motivo' = 'cobranca_externa',
  air('pg_off'));
select chk('pagamento online: contrato criado no painel continua pagando pelo site com a opção desligada',
  air('pg_off')->'on_0720' = 'true'::jsonb, air('pg_off'));
select chk('Pagamentos online mostra a opção (desligada) e quantos vieram do Agenda Serviço com cobrança manual',
  air('pg_off')->'config'->'importados_online' = 'false'::jsonb
  and (air('pg_off')->'config'->>'assinantes_importados')::int = 6
  and (air('pg_off')->'config'->>'assinantes_importados')::int
      = (select count(*) from ag_assinantes s where s.barbearia_id = imb() and s.imp_lote is not null and not s.excluido
           and s.cobranca = 'manual' and s.status in ('ativo', 'inadimplente')),
  air('pg_off')->'config');
select chk('pagamento online: com a opção ligada, quem veio da lista paga pelo site (aviso, botão no atraso e link)',
  air('pg_on')->'on_0732' = 'true'::jsonb
  and air('pg_on')->'cob_0732' @> '{"qtd": 1, "vencimento": "2026-12-20", "vencida": false}'::jsonb
  and (air('pg_on')->'cob_0732'->>'valor')::numeric = 200
  and air('pg_on')->'online_0731' = 'true'::jsonb and air('pg_on')->'config'->'importados_online' = 'true'::jsonb
  and coalesce(air('pg_on')->'prep_0732'->>'motivo', '') <> 'cobranca_externa' and not (air('pg_on')->'prep_0732' ? 'erro'),
  air('pg_on'));
select chk('Pagamentos online: o painel grava a opção; salvar outra coisa não mexe nela',
  (air('pg_salvar')->'s1'->>'ok')::boolean and air('pg_salvar')->'v1' = 'true'::jsonb
  and (air('pg_salvar')->'s2'->>'ok')::boolean and air('pg_salvar')->'v2' = 'true'::jsonb
  and (air('pg_salvar')->'s3'->>'ok')::boolean and air('pg_salvar')->'v3' = 'false'::jsonb,
  air('pg_salvar'));
select chk('pagamento online: os testes acima foram desfeitos (configuração como estava)', air('pg_depois') = air('pg_antes'),
  jsonb_build_array(air('pg_antes'), air('pg_depois')));

-- ---------------------------------------------------------------- 7c) link fixo de pagamento (do plano ou do clube) também travado (testado e desfeito)
create or replace function ai_link_ver(p_imp boolean) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  begin
    update ag_config set clube_link_pagamento = 'https://exemplo.com.br/clube-033' where barbearia_id = imb();
    update ag_planos set link_pagamento = 'https://exemplo.com.br/plano-033' where barbearia_id = imb() and nome = 'Plano Teste 033 Cabelo';
    -- pagamento online desligado: é aqui que o link fixo vale
    insert into ag_pag_config(barbearia_id, infinitetag, ativo, atraso_online, importados_online)
    values (imb(), 'demoi_barbearia', false, false, p_imp)
    on conflict (barbearia_id) do update set ativo = false, atraso_online = false, importados_online = excluded.importados_online;
    v := jsonb_build_object(
      'atraso_0731', ag_reconhecer(imb(), '(11) 90000-0731')::jsonb->'atraso',
      'lp_0731', ag_link_pagamento(imb(), aich('0731')),
      'lp_0733', ag_link_pagamento(imb(), aich('0733')),
      'lp_0720', ag_link_pagamento(imb(), aich('0720')),
      'pag_0731', ag_clube_aviso_vars(imb(), aich('0731'))->>'pagamento',
      'pag_0720', ag_clube_aviso_vars(imb(), aich('0720'))->>'pagamento');
    raise exception 'ai_r:%', v::text;
  exception when raise_exception then
    if sqlerrm like 'ai\_r:%' then return substr(sqlerrm, 6)::jsonb; end if;
    raise;
  end;
end $$;
insert into ai_r values ('lk_antes', jsonb_build_object(
  'config', (select c.clube_link_pagamento from ag_config c where c.barbearia_id = imb()),
  'planos', (select jsonb_agg(p.link_pagamento order by p.nome) from ag_planos p where p.barbearia_id = imb()),
  'pag', coalesce((select to_jsonb(c) from ag_pag_config c where c.barbearia_id = imb()), 'null'::jsonb)));
insert into ai_r values ('lk_off', ai_link_ver(false));
insert into ai_r values ('lk_on', ai_link_ver(true));
insert into ai_r values ('lk_depois', jsonb_build_object(
  'config', (select c.clube_link_pagamento from ag_config c where c.barbearia_id = imb()),
  'planos', (select jsonb_agg(p.link_pagamento order by p.nome) from ag_planos p where p.barbearia_id = imb()),
  'pag', coalesce((select to_jsonb(c) from ag_pag_config c where c.barbearia_id = imb()), 'null'::jsonb)));
select chk('link fixo: quem veio da lista não recebe o link do plano nem o do clube (aviso de atraso do site e mensagens) com a opção desligada',
  jsonb_typeof(air('lk_off')->'atraso_0731') = 'object' and coalesce(air('lk_off')->'atraso_0731'->>'link', '') = ''
  and jsonb_typeof(air('lk_off')->'lp_0731') = 'null' and jsonb_typeof(air('lk_off')->'lp_0733') = 'null'
  and air('lk_off')->>'pag_0731' = 'Você pode pagar na barbearia.',
  air('lk_off'));
select chk('link fixo: contrato criado no painel continua recebendo o link com a opção desligada',
  air('lk_off')->>'lp_0720' like 'https://exemplo.com.br/%' and air('lk_off')->>'pag_0720' like 'Para pagar: https://exemplo.com.br/%',
  air('lk_off'));
select chk('link fixo: com a opção ligada, quem veio da lista volta a receber o link (site e mensagens)',
  air('lk_on')->'atraso_0731'->>'link' = 'https://exemplo.com.br/plano-033' and air('lk_on')->>'lp_0731' = 'https://exemplo.com.br/plano-033'
  and air('lk_on')->>'lp_0733' = 'https://exemplo.com.br/plano-033' and air('lk_on')->>'pag_0731' = 'Para pagar: https://exemplo.com.br/plano-033',
  air('lk_on'));
select chk('link fixo: os testes acima foram desfeitos (links e configuração como estavam)', air('lk_depois') = air('lk_antes'),
  jsonb_build_array(air('lk_antes'), air('lk_depois')));

-- ---------------------------------------------------------------- 7d) contrato da lista continua da lista (testado e desfeito)
-- enquanto o Agenda Serviço ainda cobra (opção desligada), o contrato da lista excluído e cadastrado de novo, encerrado e
-- reativado (com a mesma data ou com a data real de início) ou com a data corrigida continua da lista: sem pagamento
-- online, sem link fixo e sem venda do plano pelo sistema (site e painel). Ligada a opção, tudo volta.
-- venda do plano para um número: pelo site (senha vazia) ou pelo painel (senha do dono)
create or replace function ai_venda(p_pin text, p_suf text) returns jsonb language plpgsql as $$
begin
  return ag_pag_preparar(imb(), p_pin, jsonb_build_object('tipo', 'assinatura',
           'plano_id', (select id from ag_planos where barbearia_id = imb() and nome = 'Plano Teste 033 Cabelo'),
           'nome', 'Assinante Teste 033 ' || p_suf, 'telefone', '(11) 90000-' || p_suf));
exception when others then
  return jsonb_build_object('erro', sqlerrm);
end $$;
create or replace function ai_recriar_ver(p_lote uuid) returns jsonb language plpgsql as $$
declare v jsonb := '{}'; v_pl uuid;
begin
  begin
    insert into ag_pag_config(barbearia_id, infinitetag, ativo, atraso_online, importados_online, venda_site)
    values (imb(), 'demoi_barbearia', true, true, false, true)
    on conflict (barbearia_id) do update set infinitetag = excluded.infinitetag, ativo = true, atraso_online = true,
                                             importados_online = false, venda_site = true;
    -- o plano Cabelo aparece no site e tem link fixo de pagamento (para ver que o link também fica travado)
    update ag_planos set visivel = 'todos', link_pagamento = 'https://exemplo.com.br/plano-033'
     where barbearia_id = imb() and nome = 'Plano Teste 033 Cabelo';
    -- a) painel: excluir o contrato que veio da lista e cadastrar o mesmo número de novo
    select plano_id into v_pl from ag_assinantes where barbearia_id = imb() and telefone_chave = aich('0730');
    v := v || jsonb_build_object('rem', tt('assinante_remover', jsonb_build_object('chave', aich('0730'))));
    v := v || jsonb_build_object('venda_exc_site', ai_venda('', '0730'), 'venda_exc_painel', ai_venda('TROQUE-ESTA-SENHA', '0730'));
    v := v || jsonb_build_object('novo', tt('assinante_salvar', jsonb_build_object('novo', true, 'telefone', '(11) 90000-0730',
            'nome', 'Assinante Teste 033 Um', 'plano_id', v_pl, 'status', 'ativo', 'cobranca', 'manual', 'valor', '80.00',
            'dia_vencimento', '10')));
    v := v || jsonb_build_object(
            'prep_0730', ag_pag_preparar(imb(), '', '{"tipo":"cobranca","telefone":"(11) 90000-0730"}'),
            'link_0730', ag_link_estatico(imb(), aich('0730')),
            'cob_0730', ag_reconhecer(imb(), '(11) 90000-0730')::jsonb->'cobranca');
    -- b) contrato da lista encerrado: a venda do plano recusa no site ("pagamento desligado") e no painel (diz o motivo)
    update ag_assinantes set status = 'cancelado', cancelado_em = '2026-12-14' where barbearia_id = imb() and telefone_chave = aich('0732');
    v := v || jsonb_build_object('venda_site', ai_venda('', '0732'), 'venda_painel', ai_venda('TROQUE-ESTA-SENHA', '0732'),
            'venda_nova', ai_venda('', '0750'));
    -- c) painel: contrato da lista encerrado e reativado com a mesma data de início
    update ag_assinantes set status = 'cancelado', cancelado_em = '2026-12-14' where barbearia_id = imb() and telefone_chave = aich('0735');
    select plano_id into v_pl from ag_assinantes where barbearia_id = imb() and telefone_chave = aich('0735');
    v := v || jsonb_build_object('reativar', tt('assinante_salvar', jsonb_build_object('chave', aich('0735'), 'telefone', '(11) 90000-0735',
            'nome', 'Assinante Teste 033 Sete', 'plano_id', v_pl, 'status', 'ativo', 'cobranca', 'manual', 'valor', '85.00',
            'dia_vencimento', '15', 'desde', '2026-12-01')));
    -- d) painel: data real de início num contrato ativo da lista
    select plano_id into v_pl from ag_assinantes where barbearia_id = imb() and telefone_chave = aich('0734');
    v := v || jsonb_build_object('inicio', tt('assinante_salvar', jsonb_build_object('chave', aich('0734'), 'telefone', '(11) 90000-0734',
            'nome', 'Assinante Teste 033 Seis', 'plano_id', v_pl, 'status', 'ativo', 'cobranca', 'manual', 'valor', '80.00',
            'dia_vencimento', '10', 'desde', '2025-06-01')));
    -- e) painel: contrato da lista encerrado e reativado com a data real (mais antiga) de início
    update ag_assinantes set status = 'cancelado', cancelado_em = '2026-12-14' where barbearia_id = imb() and telefone_chave = aich('0731');
    select plano_id into v_pl from ag_assinantes where barbearia_id = imb() and telefone_chave = aich('0731');
    v := v || jsonb_build_object('reativar_real', tt('assinante_salvar', jsonb_build_object('chave', aich('0731'), 'telefone', '(11) 90000-0731',
            'nome', 'Assinante Teste 033 Dois', 'plano_id', v_pl, 'status', 'ativo', 'cobranca', 'manual', 'valor', '80.00',
            'dia_vencimento', '5', 'desde', '2025-03-01')));
    -- f) painel: data corrigida num contrato da lista encerrado (continua encerrado)
    update ag_assinantes set status = 'cancelado', cancelado_em = '2026-12-14' where barbearia_id = imb() and telefone_chave = aich('0722');
    select plano_id into v_pl from ag_assinantes where barbearia_id = imb() and telefone_chave = aich('0722');
    v := v || jsonb_build_object('corrigir', tt('assinante_salvar', jsonb_build_object('chave', aich('0722'), 'telefone', '(11) 90000-0722',
            'nome', 'Assinante Teste 033 Cinco', 'plano_id', v_pl, 'status', 'cancelado', 'cobranca', 'manual', 'valor', '80.00',
            'dia_vencimento', '12', 'desde', '2026-11-03')));
    v := v || jsonb_build_object('marca', (select jsonb_object_agg(right(s.telefone_chave, 4), jsonb_build_object(
              'lote', s.imp_lote is not null, 'em', s.imp_em is not null, 'exc', s.excluido, 'st', s.status))
            from ag_assinantes s where s.barbearia_id = imb()
             and s.telefone_chave in (aich('0730'), aich('0731'), aich('0732'), aich('0734'), aich('0735'), aich('0722'))));
    v := v || jsonb_build_object('on', (select jsonb_object_agg(x, ag_pag_clube_on(imb(), aich(x)))
                                          from unnest(array['0730','0731','0734','0735']) x),
            'link_0735', ag_link_estatico(imb(), aich('0735')),
            'qtd', ag_x_pag_config(imb(), '{}')->'assinantes_importados');
    -- ligando a opção (o Agenda Serviço parou de cobrar): paga pelo site, recebe o link e compra o plano de novo
    update ag_pag_config set importados_online = true where barbearia_id = imb();
    v := v || jsonb_build_object('on_lig', (select jsonb_object_agg(x, ag_pag_clube_on(imb(), aich(x)))
                                              from unnest(array['0730','0731','0734','0735']) x),
            'link_lig', ag_link_estatico(imb(), aich('0730')),
            'venda_site_lig', ai_venda('', '0732'), 'venda_painel_lig', ai_venda('TROQUE-ESTA-SENHA', '0732'),
            -- com a opção ligada a lista passou a ser deste sistema: o desfazer recusa
            'desf_lig', ag_imp_assin_desfazer(imb(), p_lote, true));
    update ag_pag_config set importados_online = false where barbearia_id = imb();
    -- desfazer: recusa (o painel mexeu); forçado, apaga todos os contratos da lista, inclusive o cadastrado de novo
    v := v || jsonb_build_object('desf', ag_imp_assin_desfazer(imb(), p_lote, false));
    v := v || jsonb_build_object('desf_f', ag_imp_assin_desfazer(imb(), p_lote, true));
    v := v || jsonb_build_object(
            'sobrou', (select count(*) from ag_assinantes s where s.barbearia_id = imb()
                        and s.telefone_chave in (select aich(x) from unnest(array['0730','0731','0732','0733','0722','0734','0735']) x)),
            'cob_sobrou', (select count(*) from ag_cobrancas c where c.barbearia_id = imb()
                        and c.assinante_chave in (select aich(x) from unnest(array['0730','0731','0732','0733','0722','0734','0735']) x)),
            'receb_sobrou', (select count(*) from ag_clube_receb r where r.barbearia_id = imb()
                        and r.assinante_chave in (select aich(x) from unnest(array['0730','0731','0732','0733','0722','0734','0735']) x)));
    raise exception 'ai_r:%', v::text;
  exception when raise_exception then
    if sqlerrm like 'ai\_r:%' then return substr(sqlerrm, 6)::jsonb; end if;
    raise;
  end;
end $$;
insert into ai_r values ('rc_antes', jsonb_build_object(
  'a', (select jsonb_agg(to_jsonb(s) - 'atualizado_em' order by s.telefone_chave) from ag_assinantes s where s.barbearia_id = imb()),
  'c', (select jsonb_agg(to_jsonb(c) order by c.id) from ag_cobrancas c where c.barbearia_id = imb()),
  'p', (select jsonb_agg(to_jsonb(p) order by p.id) from ag_planos p where p.barbearia_id = imb()),
  'k', (select count(*) from ag_checkouts k where k.barbearia_id = imb()),
  'g', coalesce((select to_jsonb(g) from ag_pag_config g where g.barbearia_id = imb()), 'null'::jsonb)));
insert into ai_r values ('rc', ai_recriar_ver(:'ai_lote'));
insert into ai_r values ('rc_depois', jsonb_build_object(
  'a', (select jsonb_agg(to_jsonb(s) - 'atualizado_em' order by s.telefone_chave) from ag_assinantes s where s.barbearia_id = imb()),
  'c', (select jsonb_agg(to_jsonb(c) order by c.id) from ag_cobrancas c where c.barbearia_id = imb()),
  'p', (select jsonb_agg(to_jsonb(p) order by p.id) from ag_planos p where p.barbearia_id = imb()),
  'k', (select count(*) from ag_checkouts k where k.barbearia_id = imb()),
  'g', coalesce((select to_jsonb(g) from ag_pag_config g where g.barbearia_id = imb()), 'null'::jsonb)));
select chk('contrato da lista excluído e cadastrado de novo continua da lista: sem "Pagar" no site, sem link fixo e sem aviso de cobrança',
  (air('rc')->'rem'->>'ok')::boolean and (air('rc')->'novo'->>'ok')::boolean
  and air('rc')->'marca'->'0730' @> '{"lote": true, "em": true, "exc": false, "st": "ativo"}'::jsonb
  and air('rc')->'prep_0730'->>'motivo' = 'cobranca_externa' and jsonb_typeof(air('rc')->'link_0730') = 'null'
  and jsonb_typeof(air('rc')->'cob_0730') = 'null' and air('rc')->'on'->'0730' = 'false'::jsonb,
  air('rc'));
select chk('venda do plano para número da lista (excluído ou encerrado): o site diz "pagamento desligado" e o painel diz o motivo',
  air('rc')->'venda_exc_site'->>'motivo' = 'pag_off' and air('rc')->'venda_exc_painel'->>'motivo' = 'importado_externo'
  and air('rc')->'venda_site'->>'motivo' = 'pag_off' and air('rc')->'venda_painel'->>'motivo' = 'importado_externo'
  and (air('rc')->'venda_nova'->>'ok')::boolean,
  air('rc'));
select chk('contrato da lista reativado (mesma data ou data real) ou com a data corrigida continua da lista e travado',
  (air('rc')->'reativar'->>'ok')::boolean and (air('rc')->'inicio'->>'ok')::boolean
  and (air('rc')->'reativar_real'->>'ok')::boolean and (air('rc')->'corrigir'->>'ok')::boolean
  and air('rc')->'marca'->'0735' @> '{"lote": true, "em": true, "st": "ativo"}'::jsonb
  and air('rc')->'marca'->'0734' @> '{"lote": true, "em": true, "st": "ativo"}'::jsonb
  and air('rc')->'marca'->'0731' @> '{"lote": true, "em": true, "st": "ativo"}'::jsonb
  and air('rc')->'marca'->'0722' @> '{"lote": true, "em": true, "st": "cancelado"}'::jsonb
  and air('rc')->'marca'->'0732' @> '{"lote": true, "st": "cancelado"}'::jsonb
  and air('rc')->'on' = '{"0730": false, "0731": false, "0734": false, "0735": false}'::jsonb
  and jsonb_typeof(air('rc')->'link_0735') = 'null' and (air('rc')->>'qtd')::int = 4,
  air('rc'));
select chk('ligando "Inclusive os assinantes que vieram do Agenda Serviço": pagam pelo site, recebem o link e compram o plano de novo',
  air('rc')->'on_lig' = '{"0730": true, "0731": true, "0734": true, "0735": true}'::jsonb
  and air('rc')->>'link_lig' = 'https://exemplo.com.br/plano-033'
  and (air('rc')->'venda_site_lig'->>'ok')::boolean and (air('rc')->'venda_painel_lig'->>'ok')::boolean,
  air('rc'));
select chk('desfazer: com a opção ligada recusa; desligada, recusa (o painel mexeu) e, forçado, apaga todos os contratos da lista sem deixar cobrança ou recebimento solto',
  air('rc')->'desf_lig'->>'motivo' = 'importados_online' and air('rc')->'desf'->>'motivo' = 'mexido'
  and (air('rc')->'desf_f'->>'ok')::boolean and (air('rc')->'desf_f'->>'assinantes')::int = 7
  and (air('rc')->>'sobrou')::int = 0 and (air('rc')->>'cob_sobrou')::int = 0 and (air('rc')->>'receb_sobrou')::int = 1,
  air('rc'));
select chk('contrato da lista: os testes acima foram desfeitos (contratos, cobranças, planos, links de pagamento e configuração como estavam)',
  air('rc_depois') = air('rc_antes'));

-- ---------------------------------------------------------------- 7e) panorama: total de ativos só a partir da data da planilha
-- um contrato antigo marcado "importado" (sem lote, de antes desta lista) não muda a data de onde o total é conhecido
insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, plano, valor, dia_vencimento, desde, status, excluido,
                          recorrencia, cobranca, importado)
values (imb(), 'Assinante Teste 033 Velho', '(11) 90000-0751', aich('0751'), 'Plano Teste 033 Cabelo', 80, 10, '2026-06-01',
        'ativo', false, 'mensal', 'agenda_servico', true);
insert into ai_r values ('pan_r', ag_x_clube_resumo(imb(), '{"de":"2026-12-01","ate":"2026-12-15"}'));
delete from ag_assinantes where barbearia_id = imb() and telefone_chave = aich('0751');
insert into ai_r values ('pan', air('pan_r')->'panorama');
select chk('panorama: antes da data da planilha os meses ficam sem total de ativos, mesmo com contrato da lista começando em novembro',
  exists(select 1 from ag_assinantes s where s.barbearia_id = imb() and s.imp_lote is not null and not s.excluido and s.desde < '2026-12-01')
  and (select bool_and(case when (p->>'mes')::date < '2026-12-01' then jsonb_typeof(p->'ativos') = 'null'
                            else (p->>'ativos')::int >= 7 end) from jsonb_array_elements(air('pan')) p)
  and jsonb_array_length(air('pan')) = 12,
  air('pan'));
select chk('panorama: diz a data da planilha (15/12) e que ela veio da lista, mesmo com um contrato antigo marcado "importado" de junho',
  air('pan_r')->>'panorama_base' = '2026-12-15' and air('pan_r')->'panorama_planilha' = 'true'::jsonb,
  jsonb_build_object('base', air('pan_r')->'panorama_base', 'planilha', air('pan_r')->'panorama_planilha'));

-- ---------------------------------------------------------------- 7f) cobranças automáticas do WhatsApp (testado e desfeito)
-- com o WhatsApp ligado, o lembrete 5 dias antes e a cobrança 10 dias depois saem só para quem não veio da lista
-- enquanto o Agenda Serviço ainda cobra; ligada a opção, saem também para quem veio da lista
create or replace function ai_wa_ver(p_imp boolean) returns jsonb language plpgsql as $$
declare v jsonb; v_n int;
begin
  begin
    insert into ag_pag_config(barbearia_id, infinitetag, ativo, atraso_online, importados_online)
    values (imb(), 'demoi_barbearia', true, true, p_imp)
    on conflict (barbearia_id) do update set importados_online = excluded.importados_online;
    insert into ag_wa_config(barbearia_id) values (imb()) on conflict (barbearia_id) do nothing;
    update ag_wa_config set ligado = true, modo_teste = false, cobranca_antes = 5, cobranca_no_dia = false, cobranca_depois = 10,
           cobranca_hora = '00:00', cobranca_rodou = null, janela_ini = '08:00', janela_fim = '20:00'
     where barbearia_id = imb();
    -- um contrato criado no painel (não veio da lista) com a mensalidade vencendo em 20/12 (daqui a 5 dias)
    insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, plano, valor, dia_vencimento, desde, status, excluido,
                              recorrencia, cobranca)
    values (imb(), 'Assinante Teste 033 Painel', '(11) 90000-0752', aich('0752'), 'Plano Teste 033 Cabelo', 80, 20, '2026-12-01',
            'ativo', false, 'mensal', 'manual');
    insert into ag_cobrancas(barbearia_id, assinante_chave, tipo, competencia, vencimento, valor, status)
    values (imb(), aich('0752'), 'mensalidade', '2026-12-01', '2026-12-20', 80, 'aberta');
    -- num comando separado: a leitura da fila no mesmo comando não veria o que a função acabou de gravar
    v_n := ag_wa_cobrancas(imb());
    v := jsonb_build_object('n', v_n,
      'saida', (select coalesce(jsonb_object_agg(right(s.chave, 4) || ':' || s.tipo, 1), '{}'::jsonb) from ag_wa_saida s
                 where s.barbearia_id = imb() and s.tipo in ('cobranca_antes', 'cobranca_dia', 'cobranca_atraso')
                   and s.chave between aich('0720') and aich('0799')),
      'msgs', ag_x_clube_msgs(imb(), '{}')->'assinantes',
      'lista', (select count(*) from ag_assinantes s where s.barbearia_id = imb() and not s.excluido and s.cobranca = 'manual'
                  and s.imp_lote is not null and s.status in ('ativo', 'inadimplente')));
    raise exception 'ai_r:%', v::text;
  exception when raise_exception then
    if sqlerrm like 'ai\_r:%' then return substr(sqlerrm, 6)::jsonb; end if;
    raise;
  end;
end $$;
insert into ai_r values ('wa_antes', jsonb_build_object(
  'w', coalesce((select to_jsonb(w) from ag_wa_config w where w.barbearia_id = imb()), 'null'::jsonb),
  'g', coalesce((select to_jsonb(g) from ag_pag_config g where g.barbearia_id = imb()), 'null'::jsonb),
  'n', (select count(*) from ag_wa_saida)));
insert into ai_r values ('wa_off', ai_wa_ver(false));
insert into ai_r values ('wa_on', ai_wa_ver(true));
insert into ai_r values ('wa_depois', jsonb_build_object(
  'w', coalesce((select to_jsonb(w) from ag_wa_config w where w.barbearia_id = imb()), 'null'::jsonb),
  'g', coalesce((select to_jsonb(g) from ag_pag_config g where g.barbearia_id = imb()), 'null'::jsonb),
  'n', (select count(*) from ag_wa_saida)));
select chk('cobranças automáticas do WhatsApp: com a opção desligada, só quem não veio da lista recebe (o Agenda Serviço cobra os outros)',
  air('wa_off')->'saida' = '{"0752:cobranca_antes": 1}'::jsonb, air('wa_off'));
select chk('cobranças automáticas do WhatsApp: ligada a opção, quem veio da lista também recebe (lembrete e atraso)',
  air('wa_on')->'saida' = '{"0752:cobranca_antes": 1, "0731:cobranca_atraso": 1, "0732:cobranca_antes": 1}'::jsonb
  and (air('wa_on')->>'n')::int - (air('wa_off')->>'n')::int = 2,
  jsonb_build_array(air('wa_off'), air('wa_on')));
select chk('Mensagens do clube conta quantos da lista ficam de fora das cobranças automáticas (6 com a opção desligada, 0 ligada)',
  (air('wa_off')->'msgs'->>'importados')::int = 6 and (air('wa_off')->>'lista')::int = 6
  and (air('wa_on')->'msgs'->>'importados')::int = 0
  and (air('wa_off')->'msgs'->>'manual')::int = (air('wa_on')->'msgs'->>'manual')::int
  and (air('wa_off')->'msgs'->>'manual')::int >= 7,
  jsonb_build_array(air('wa_off')->'msgs', air('wa_on')->'msgs'));
select chk('cobranças automáticas: os testes acima foram desfeitos (WhatsApp, pagamentos e fila como estavam)',
  air('wa_depois') = air('wa_antes'));

-- ---------------------------------------------------------------- 8) desfazer o lote (só quem cuida do banco)
-- o painel mexeu: um recebimento lançado à mão, uma cobrança importada cancelada e uma ficha de cliente editada
insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao)
values (imb(), '2026-12-15', 10, aich('0732'), 'Pix', 'Teste 033 lançado no painel');
insert into ai_r values ('d1', ag_imp_assin_desfazer(imb(), :'ai_lote'::uuid));
update ag_cobrancas set status = 'cancelada' where imp_lote = :'ai_lote'::uuid and assinante_chave = aich('0732');
update ag_clientes set nome = 'Cliente Teste 033 Mudou', atualizado_em = clock_timestamp() where barbearia_id = imb() and chave = aich('0734');
update ag_assinantes set obs = 'Teste 033 editado no painel', atualizado_em = clock_timestamp() where barbearia_id = imb() and telefone_chave = aich('0735');
insert into ai_r values ('d2', ag_imp_assin_desfazer(imb(), :'ai_lote'::uuid));
insert into ai_r values ('d0', ag_imp_assin_desfazer(imb(), '00000000-0000-4000-8000-000000000033'));
select chk('desfazer: se o painel já mexeu, recusa e diz quanto (recebimento lançado, cobrança cancelada, contrato editado e diferença do resumo)',
  aimot('d1') = 'mexido' and ain('d1', 'qtd') = 1 and ain('d1', 'anteriores') = 1
  and aimot('d2') = 'mexido' and ain('d2', 'qtd') = 4 and aimot('d0') = 'lote'
  and (select count(*) from ag_assinantes where imp_lote = :'ai_lote'::uuid) = 7,
  jsonb_build_array(air('d1'), air('d2'), air('d0')));
insert into ai_r values ('d3', ag_imp_assin_desfazer(imb(), :'ai_lote'::uuid, true));
insert into ai_r values ('d4', ag_imp_assin_desfazer(imb(), :'ai_lote'::uuid, true));
select chk('desfazer forçado: apaga contratos, cobranças e recebimentos desses números (até o lançado à mão depois); o de antes do lote fica',
  aiok('d3') and ain('d3', 'assinantes') = 7 and ain('d3', 'cobrancas') = 7 and ain('d3', 'recebimentos') = 5 and ain('d3', 'mexido') = 4
  and ain('d3', 'anteriores') = 1
  and not exists(select 1 from ag_assinantes where barbearia_id = imb()
                  and telefone_chave in (select aich(x) from unnest(array['0730','0731','0732','0733','0722','0734','0735']) x))
  and not exists(select 1 from ag_cobrancas where barbearia_id = imb()
                  and assinante_chave in (select aich(x) from unnest(array['0730','0731','0732','0733','0722','0734','0735']) x))
  and (select count(*) from ag_clube_receb where barbearia_id = imb()
        and assinante_chave in (select aich(x) from unnest(array['0730','0731','0732','0733','0722','0734','0735']) x)) = 1
  and exists(select 1 from ag_clube_receb where barbearia_id = imb() and assinante_chave = aich('0733') and descricao = 'Teste 033 antes do lote')
  and aimot('d4') = 'ja_desfeito',
  jsonb_build_array(air('d3'), air('d4')));
select chk('desfazer forçado: fichas criadas saem, menos a editada depois (fica, sem o lote); a ficha antiga fica',
  ain('d3', 'clientes') = 5
  and (select x.nome = 'Cliente Teste 033 Mudou' and x.imp_lote is null from ag_clientes x where x.barbearia_id = imb() and x.chave = aich('0734'))
  and (select x.nome = 'Cliente Teste 033 Antigo' from ag_clientes x where x.barbearia_id = imb() and x.chave = aich('0722'))
  and not exists(select 1 from ag_clientes x where x.barbearia_id = imb()
                  and x.chave in (select aich(x) from unnest(array['0730','0731','0732','0733','0735']) x))
  and (select l.desfeito_em is not null from ag_imp_assin_lotes l where l.id = :'ai_lote'::uuid)
  and ag_x_assinantes(imb(), '{}')->'resumo' = air('res0'),
  air('d3'));
-- depois de desfeito, um lote novo pode abrir (e um lote vazio fecha e desfaz sem nada)
insert into ai_r values ('k1', ag_imp_chave_nova(imb(), :'ai_h', 30));
insert into ai_r values ('n1', ag_imp_carga(imb(), :'ai_k', 'assin_lote', '{"posicao":"2026-12-14","arquivo":"Planilha teste 033 b"}'));
insert into ai_r values ('n2', ag_imp_carga(imb(), :'ai_k', 'assin_fim', jsonb_build_object('lote', air('n1')->>'lote', 'esperado',
  '{"assinantes": 0, "manual": 0, "agenda_servico": 0, "valor_mensal": "0", "pagas": 0, "valor_pagas": "0",
    "abertas": 0, "valor_abertas": "0", "recebimentos": 0, "valor_recebimentos": "0"}'::jsonb)));
insert into ai_r values ('n3', ag_imp_assin_desfazer(imb(), (air('n1')->>'lote')::uuid));
select chk('depois de desfeito, abre um lote novo; lote sem ninguém fecha com tudo zero e desfaz sem recusar',
  aiok('n1') and not (air('n1')->>'retomado')::boolean and air('n1')->>'lote' <> :'ai_lote'
  and aiok('n2') and (air('n2')->'resumo') @> '{"assinantes": 0, "pagas": 0, "recebimentos": 0}'::jsonb
  and aiok('n3') and ain('n3', 'mexido') = 0,
  jsonb_build_array(air('n1'), air('n2'), air('n3')));
-- um lote que ficou aberto (o carregador parou no meio): o desfazer compara com o que as partes gravaram
insert into ai_r values ('o1', ag_imp_carga(imb(), :'ai_k', 'assin_lote', '{"posicao":"2026-12-14","arquivo":"Planilha teste 033 c"}'));
insert into ai_r values ('o2', ag_imp_carga(imb(), :'ai_k', 'assin_parte', jsonb_build_object('lote', air('o1')->>'lote', 'pessoas', jsonb_build_array(
  ai_ps('0736', 'Assinante Teste 033 Oito', 'Plano Teste 033 Cabelo', '80.00', 10, '2026-12-01', true, 'manual', 'pix', null,
        jsonb_build_array(ai_cb('2026-12-10', '80.00', 'paga', '2026-12-10', 'Pix'))),
  ai_ps('0737', 'Assinante Teste 033 Nove', 'Plano Teste 033 Cabelo', '80.00', 12, '2026-12-01', true, 'manual', 'pix', null,
        jsonb_build_array(ai_cb('2026-12-12', '80.00', 'aberta')))))));
insert into ai_r values ('o2_parcial', (select parcial from ag_imp_assin_lotes where id = (air('o1')->>'lote')::uuid));
delete from ag_clube_receb where barbearia_id = imb() and imp_lote = (air('o1')->>'lote')::uuid;
update ag_clientes set nome = 'Cliente Teste 033 Nove Editado', atualizado_em = clock_timestamp() where barbearia_id = imb() and chave = aich('0737');
insert into ai_r values ('o3', ag_imp_assin_desfazer(imb(), (air('o1')->>'lote')::uuid));
insert into ai_r values ('o4', ag_imp_assin_desfazer(imb(), (air('o1')->>'lote')::uuid, true));
select chk('lote aberto: guarda o que as partes gravaram; o desfazer vê o recebimento apagado depois e recusa',
  aiok('o1') and aiok('o2') and ain('o2', 'criados') = 2
  and air('o2_parcial') = '{"assinantes": 2, "pagas": 1, "abertas": 1, "recebimentos": 1}'::jsonb
  and aimot('o3') = 'mexido' and ain('o3', 'qtd') = 1 and ain('o3', 'anteriores') = 0,
  jsonb_build_array(air('o1'), air('o2'), air('o2_parcial'), air('o3')));
select chk('lote aberto, desfazer forçado: tira os 2 contratos e a ficha criada; a ficha editada depois fica, sem o lote',
  aiok('o4') and ain('o4', 'assinantes') = 2 and ain('o4', 'cobrancas') = 2 and ain('o4', 'recebimentos') = 0
  and ain('o4', 'clientes') = 1 and ain('o4', 'mexido') = 1
  and not exists(select 1 from ag_assinantes where barbearia_id = imb() and telefone_chave in (aich('0736'), aich('0737')))
  and not exists(select 1 from ag_clientes where barbearia_id = imb() and chave = aich('0736'))
  and (select x.nome = 'Cliente Teste 033 Nove Editado' and x.imp_lote is null from ag_clientes x where x.barbearia_id = imb() and x.chave = aich('0737')),
  air('o4'));

-- ---------------------------------------------------------------- 9) segurança
select chk('as funções novas não podem ser chamadas pelo site (anon) nem por authenticated e têm search_path fixo',
  not exists(select 1 from unnest(array['ag_imp_assin_lote(uuid,jsonb)', 'ag_imp_assin_parte(uuid,jsonb)', 'ag_imp_assin_totais(uuid,uuid)',
                   'ag_imp_assin_fim(uuid,jsonb)', 'ag_imp_assin_desfazer(uuid,uuid,boolean)', 'ag_clube_pool(uuid,date,date)']) f,
                   unnest(array['anon', 'authenticated']) r
              where to_regprocedure(f) is null or has_function_privilege(r, to_regprocedure(f)::oid, 'execute'))
  and not exists(select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                  and (p.proname like 'ag_imp_assin_%' or p.proname = 'ag_clube_pool')
                  and not coalesce(p.proconfig::text like '%search_path=public%', false))
  and has_function_privilege('anon', 'ag_imp_carga(uuid,text,text,jsonb)', 'execute'));
select chk('a tabela de lotes tem RLS e ninguém de fora lê ou grava nela',
  (select c.relrowsecurity from pg_class c where c.oid = 'ag_imp_assin_lotes'::regclass)
  and not exists(select 1 from unnest(array['anon', 'authenticated']) r, unnest(array['select', 'insert', 'update', 'delete']) pr
                  where has_table_privilege(r, 'ag_imp_assin_lotes', pr)));

-- ---------------------------------------------------------------- limpeza
delete from ag_imp_chave where barbearia_id = imb();
delete from ag_clube_receb where barbearia_id = imb() and assinante_chave like '1100000%' and assinante_chave between aich('0720') and aich('0799');
delete from ag_cobrancas where barbearia_id = imb() and assinante_chave between aich('0720') and aich('0799');
delete from ag_assinantes where barbearia_id = imb() and telefone_chave between aich('0720') and aich('0799');
delete from ag_clientes where barbearia_id = imb() and chave between aich('0720') and aich('0799');
delete from ag_imp_assin_lotes where barbearia_id = imb();
delete from ag_imp_meses where barbearia_id = imb() and arquivo = 'Teste 033';
delete from ag_planos where barbearia_id = imb() and nome like 'Plano Teste 033 %';
update ag_config set atraso_carencia = coalesce((air('car0'))::text::int, 0) where barbearia_id = imb();
select chk('limpeza: nada do teste ficou (planos, contratos, cobranças, fichas, lotes, chave e o mês de novembro)',
  not exists(select 1 from ag_planos where nome like 'Plano Teste 033 %')
  and not exists(select 1 from ag_assinantes where telefone_chave between aich('0720') and aich('0799'))
  and not exists(select 1 from ag_assinante_fones where telefone_chave between aich('0720') and aich('0799'))
  and not exists(select 1 from ag_cobrancas where assinante_chave between aich('0720') and aich('0799'))
  and not exists(select 1 from ag_clube_receb where assinante_chave between aich('0720') and aich('0799'))
  and not exists(select 1 from ag_clientes where chave between aich('0720') and aich('0799'))
  and not exists(select 1 from ag_imp_assin_lotes) and not exists(select 1 from ag_imp_chave)
  and not exists(select 1 from ag_imp_meses where arquivo = 'Teste 033')
  and ai_fora() = air('fora0') and ag_x_assinantes(imb(), '{}')->'resumo' = air('res_ini')
  and (select atraso_carencia from ag_config where barbearia_id = imb()) = 0,
  jsonb_build_array(ai_fora(), air('fora0'), ag_x_assinantes(imb(), '{}')->'resumo', air('res_ini')));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
