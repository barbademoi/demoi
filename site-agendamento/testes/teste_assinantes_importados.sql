\set QUIET on
-- ===== Assinantes do Agenda Serviço por lote, valor do clube sem contar em dobro e carência do atraso (033) =====
-- Roda depois de teste_comandas_importadas.sql, com a 033 aplicada logo antes. Relógio: hoje = terça 15/12/2026.
-- Usa tt e chk (teste_local.sql) e imb() (teste_importado.sql).
-- Tudo aqui é de mentira: "Assinante Teste 033 ...", telefones (11) 90000-0720 a 0791, planos "Plano Teste 033 ...",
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
select chk('lote: com um lote aberto, outra planilha é recusada; desfazer não existe pela internet',
  aimot('l6') = 'lote_aberto' and aimot('l7') = 'acao', jsonb_build_array(air('l6'), air('l7')));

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
  -- 7: novembro com outro valor (antes do contrato) e dezembro pago um dia depois
  ai_ps('0734', 'Assinante Teste 033 Seis', 'Plano Teste 033 Cabelo', '80.00', 10, '2026-12-01', true, 'manual', 'dinheiro', null,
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
select chk('cobranças: igual ao que o contrato calcularia fica "não editada"; outro valor ou mês antes do contrato fica gravada',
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

-- ---------------------------------------------------------------- 4) fim do lote
set role anon;
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_fim', jsonb_build_object('lote', :'ai_lote'))::text as ai_f1 \gset
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_fim', jsonb_build_object('lote', :'ai_lote'))::text as ai_f2,
       ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_parte', :'ai_parte'::jsonb)::text as ai_f3 \gset
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'fim', '{}')::text as ai_f4 \gset
select ag_imp_carga('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', :'ai_k', 'assin_fim', jsonb_build_object('lote', :'ai_lote'))::text as ai_f5 \gset
reset role;
insert into ai_r values ('f1', :'ai_f1'), ('f2', :'ai_f2'), ('f3', :'ai_f3'), ('f4', :'ai_f4'), ('f5', :'ai_f5');
select chk('fim: guarda o resumo do lote (contratos, valores, vencidas e recebimentos)',
  aiok('f1') and air('f1')->'resumo' = air('f1')->'resumo_gravado'
  and (air('f1')->'resumo') @> '{"assinantes": 7, "manual": 6, "agenda_servico": 1, "conferir_valor": 1, "clientes_novos": 6,
                                 "pagas": 5, "abertas": 2, "vencidas": 1, "canceladas": 0, "recebimentos": 4}'::jsonb
  and (air('f1')->'resumo'->>'valor_mensal')::numeric = 685 and (air('f1')->'resumo'->>'valor_pagas')::numeric = 315
  and (air('f1')->'resumo'->>'valor_abertas')::numeric = 280 and (air('f1')->'resumo'->>'valor_recebimentos')::numeric = 315,
  air('f1'));
select chk('fim: chamar de novo só devolve o resumo; lote fechado não aceita parte; "fim" apaga a chave e ela não serve mais',
  aiok('f2') and air('f2')->'resumo_gravado' = air('f1')->'resumo' and aimot('f3') = 'lote' and aiok('f4') and aimot('f5') = 'chave'
  and not exists(select 1 from ag_imp_chave where barbearia_id = imb())
  and (select l.fim_em is not null and l.desfeito_em is null and l.posicao = '2026-12-15' and l.arquivo = 'Planilha teste 033'
         from ag_imp_assin_lotes l where l.id = :'ai_lote'::uuid),
  jsonb_build_array(air('f2'), air('f3'), air('f4'), air('f5')));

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
update ag_config set atraso_carencia = 0 where barbearia_id = imb();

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

-- ---------------------------------------------------------------- 8) desfazer o lote (só quem cuida do banco)
-- o painel mexeu: um recebimento lançado à mão, uma cobrança importada cancelada e uma ficha de cliente editada
insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao)
values (imb(), '2026-12-15', 10, aich('0732'), 'Pix', 'Teste 033 lançado no painel');
insert into ai_r values ('d1', ag_imp_assin_desfazer(imb(), :'ai_lote'::uuid));
update ag_cobrancas set status = 'cancelada' where imp_lote = :'ai_lote'::uuid and assinante_chave = aich('0732');
update ag_clientes set nome = 'Cliente Teste 033 Mudou', atualizado_em = clock_timestamp() where barbearia_id = imb() and chave = aich('0734');
insert into ai_r values ('d2', ag_imp_assin_desfazer(imb(), :'ai_lote'::uuid));
insert into ai_r values ('d0', ag_imp_assin_desfazer(imb(), '00000000-0000-4000-8000-000000000033'));
select chk('desfazer: se o painel já mexeu, recusa e diz quanto (recebimento lançado, cobrança cancelada e diferença do resumo)',
  aimot('d1') = 'mexido' and ain('d1', 'qtd') = 1 and aimot('d2') = 'mexido' and ain('d2', 'qtd') = 3 and aimot('d0') = 'lote'
  and (select count(*) from ag_assinantes where imp_lote = :'ai_lote'::uuid) = 7,
  jsonb_build_array(air('d1'), air('d2'), air('d0')));
insert into ai_r values ('d3', ag_imp_assin_desfazer(imb(), :'ai_lote'::uuid, true));
insert into ai_r values ('d4', ag_imp_assin_desfazer(imb(), :'ai_lote'::uuid, true));
select chk('desfazer forçado: apaga contratos, cobranças e recebimentos desses números (até o lançado à mão)',
  aiok('d3') and ain('d3', 'assinantes') = 7 and ain('d3', 'cobrancas') = 7 and ain('d3', 'recebimentos') = 5 and ain('d3', 'mexido') = 3
  and not exists(select 1 from ag_assinantes where barbearia_id = imb()
                  and telefone_chave in (select aich(x) from unnest(array['0730','0731','0732','0733','0722','0734','0735']) x))
  and not exists(select 1 from ag_cobrancas where barbearia_id = imb()
                  and assinante_chave in (select aich(x) from unnest(array['0730','0731','0732','0733','0722','0734','0735']) x))
  and not exists(select 1 from ag_clube_receb where barbearia_id = imb()
                  and assinante_chave in (select aich(x) from unnest(array['0730','0731','0732','0733','0722','0734','0735']) x))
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
insert into ai_r values ('n2', ag_imp_carga(imb(), :'ai_k', 'assin_fim', jsonb_build_object('lote', air('n1')->>'lote')));
insert into ai_r values ('n3', ag_imp_assin_desfazer(imb(), (air('n1')->>'lote')::uuid));
select chk('depois de desfeito, abre um lote novo; lote sem ninguém fecha com tudo zero e desfaz sem recusar',
  aiok('n1') and not (air('n1')->>'retomado')::boolean and air('n1')->>'lote' <> :'ai_lote'
  and aiok('n2') and (air('n2')->'resumo') @> '{"assinantes": 0, "pagas": 0, "recebimentos": 0}'::jsonb
  and aiok('n3') and ain('n3', 'mexido') = 0,
  jsonb_build_array(air('n1'), air('n2'), air('n3')));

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
