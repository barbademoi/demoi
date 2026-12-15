\set QUIET on
-- ===== comanda do clube: mensalidade em aberto aparece na agenda (migração 010) =====
-- Roda numa barbearia de TESTE separada (só no banco local). Datas relativas a hoje.
truncate res;
create or replace function t4(acao text, d jsonb default '{}') returns jsonb language sql as
$$ select ag_adm('c1abe000-0000-4000-8000-000000000010'::uuid, 'TROQUE-ESTA-SENHA', acao, d) $$;
-- um agendamento, como a agenda do painel recebe
create or replace function cdia(p_data date, p_id uuid) returns jsonb language sql as
$$ select e from jsonb_array_elements(t4('dia', jsonb_build_object('data', p_data))->'agendamentos') e where (e->>'id')::uuid = p_id $$;
-- marca um horário com encaixe (não depende do horário de trabalho do profissional de teste)
-- e com atraso_ok: aqui o assunto é a comanda, não o aviso "marcar mesmo assim?" (011)
create or replace function cag(p_dia date, p_hora text, p_tel text, p_clube boolean) returns uuid language sql as
$$ select (t4('agendar', jsonb_build_object('barbeiro_id',(select id from ag_barbeiros where barbearia_id = 'c1abe000-0000-4000-8000-000000000010'),
     'data',p_dia,'inicio',p_hora,'cliente_nome','Cliente Comanda','cliente_telefone',p_tel,'encaixe',true,'atraso_ok',true,
     'servicos',jsonb_build_array((select id from ag_servicos where barbearia_id = 'c1abe000-0000-4000-8000-000000000010' and is_clube = p_clube))))
     ->'criados'->0->>'id')::uuid $$;

insert into ag_admin(barbearia_id, pin_hash)
values ('c1abe000-0000-4000-8000-000000000010', extensions.crypt('TROQUE-ESTA-SENHA', extensions.gen_salt('bf')))
on conflict (barbearia_id) do nothing;
insert into ag_config(barbearia_id) values ('c1abe000-0000-4000-8000-000000000010') on conflict do nothing;
insert into ag_barbeiros(barbearia_id, nome, ordem) values ('c1abe000-0000-4000-8000-000000000010', 'Barbeiro Comanda', 1);
insert into ag_servicos(barbearia_id, nome, duracao_min, preco, is_clube) values
  ('c1abe000-0000-4000-8000-000000000010', 'Cabelo Clube C', 45, 0, true),
  ('c1abe000-0000-4000-8000-000000000010', 'Corte C', 30, 40, false);
insert into ag_planos(barbearia_id, nome, preco, servicos, ordem)
values ('c1abe000-0000-4000-8000-000000000010', 'Clube C', 100,
        array[(select id from ag_servicos where barbearia_id = 'c1abe000-0000-4000-8000-000000000010' and is_clube)], 1);

do $$
declare
  B uuid := 'c1abe000-0000-4000-8000-000000000010';
  h date := ag_hoje(); dd int := extract(day from ag_hoje())::int;
  m2 date := (ag_mes(ag_hoje()) - interval '2 months')::date;
  m1 date := (ag_mes(ag_hoje()) - interval '1 month')::date;
  m0 date := ag_mes(ag_hoje());
  pl uuid; r jsonb; x jsonb; a1 uuid; a1b uuid; a1c uuid; a1p uuid; a2 uuid; a3 uuid; a4a uuid; a4b uuid; a5 uuid;
  v_m1 date;
begin
  select id into pl from ag_planos where barbearia_id = B;

  -- contratos: manual há 2 meses sem pagar (S1), Agenda Serviço (S2), Agenda Serviço que vai virar inadimplente (S3),
  -- manual que começa daqui a 5 dias (S4). K5 não é assinante.
  r := t4('assinante_salvar', jsonb_build_object('novo',true,'nome','S1 Manual','telefone','11900000101','plano_id',pl,
        'cobranca','manual','forma_pagamento','pix','dia_vencimento',dd,'desde',m2));
  perform chk('comanda: assinante manual', (r->>'ok')::boolean, r);
  r := t4('assinante_salvar', jsonb_build_object('novo',true,'nome','S2 Agenda','telefone','11900000102','plano_id',pl,'dia_vencimento',dd,'desde',m2));
  perform chk('comanda: assinante do Agenda Serviço', (r->>'ok')::boolean, r);
  r := t4('assinante_salvar', jsonb_build_object('novo',true,'nome','S3 Agenda','telefone','11900000103','plano_id',pl,'dia_vencimento',dd,'desde',m0));
  perform chk('comanda: assinante que vai ficar inadimplente', (r->>'ok')::boolean, r);
  r := t4('assinante_salvar', jsonb_build_object('novo',true,'nome','S4 Novo','telefone','11900000104','plano_id',pl,
        'cobranca','manual','desde',h + 5));
  perform chk('comanda: assinante manual que começa daqui a 5 dias', (r->>'ok')::boolean, r);

  a1  := cag(h,      '09:00', '11900000101', true);
  a1b := cag(h + 10, '09:00', '11900000101', true);
  a1c := cag(h,      '10:00', '11900000101', false);
  a1p := cag(h - 1,  '09:00', '11900000101', true);
  a2  := cag(h,      '11:00', '11900000102', true);
  a3  := cag(h,      '12:00', '11900000103', true);
  a4a := cag(h + 5,  '09:00', '11900000104', true);
  a4b := cag(h + 3,  '10:00', '11900000104', true);
  a5  := cag(h,      '13:00', '11900000105', false);
  perform chk('comanda: 9 horários marcados', a1 is not null and a1b is not null and a1c is not null and a1p is not null and a2 is not null
        and a3 is not null and a4a is not null and a4b is not null and a5 is not null);

  -- 1) manual sem pagar: 3 mensalidades em aberto até hoje (início, mês passado e a de hoje)
  x := cdia(h, a1);
  perform chk('comanda: manual com 3 mensalidades em aberto', (x->'clube_cob'->>'qtd')::int = 3 and (x->'clube_cob'->>'valor')::numeric = 300
        and (x->'clube_cob'->>'vencimento')::date = m2 and x->'clube_cob'->>'contrato' = 'ativo' and (x->>'assinante')::boolean, x->'clube_cob');
  perform chk('comanda: o resto da agenda continua igual', x->>'cliente_nome' = 'Cliente Comanda' and jsonb_array_length(x->'servicos') = 1
        and (t4('dia', jsonb_build_object('data', h))->'resumo'->>'agendados')::int = 5);
  perform chk('comanda: daqui a 10 dias ainda são 3 (a próxima vence depois)', (cdia(h + 10, a1b)->'clube_cob'->>'qtd')::int = 3, cdia(h + 10, a1b));
  perform chk('comanda: ontem eram 2 (a de hoje ainda não tinha vencido)', (cdia(h - 1, a1p)->'clube_cob'->>'qtd')::int = 2, cdia(h - 1, a1p));
  x := cdia(h, a1c);
  perform chk('comanda: horário avulso do assinante também mostra', (x->'clube_cob'->>'qtd')::int = 3 and not (x->>'is_clube')::boolean, x);

  -- 2) quem não deve nada não aparece
  perform chk('comanda: Agenda Serviço nunca aparece (o painel não sabe se pagou)', jsonb_typeof(cdia(h, a2)->'clube_cob') = 'null', cdia(h, a2));
  perform chk('comanda: quem não é assinante não aparece', jsonb_typeof(cdia(h, a5)->'clube_cob') = 'null', cdia(h, a5));
  perform chk('comanda: começa daqui a 5 dias: no dia 3 não deve nada', jsonb_typeof(cdia(h + 3, a4b)->'clube_cob') = 'null', cdia(h + 3, a4b));
  x := cdia(h + 5, a4a);
  perform chk('comanda: ... e no dia 5 a primeira vence', (x->'clube_cob'->>'qtd')::int = 1 and (x->'clube_cob'->>'vencimento')::date = h + 5, x->'clube_cob');

  -- 3) contrato marcado como inadimplente à mão (vale também para quem paga no Agenda Serviço)
  r := t4('assinante_salvar', jsonb_build_object('chave',ag_chave('11900000103'),'nome','S3 Agenda','telefone','11900000103','plano_id',pl,
        'dia_vencimento',dd,'desde',m0,'status','inadimplente'));
  perform chk('comanda: contrato marcado como inadimplente', (r->>'ok')::boolean, r);
  x := cdia(h, a3);
  perform chk('comanda: inadimplente aparece mesmo sem cobrança manual', x->'clube_cob'->>'contrato' = 'inadimplente'
        and (x->'clube_cob'->>'qtd')::int = 0 and not (x->>'assinante')::boolean, x);

  -- 4) horário cancelado não leva a informação
  r := t4('status', jsonb_build_object('id', a1c, 'status', 'cancelado', 'por', 'cliente'));
  perform chk('comanda: cancelado não leva a informação', (r->>'ok')::boolean and jsonb_typeof(cdia(h, a1c)->'clube_cob') = 'null', cdia(h, a1c));

  -- 5) editar o valor e cancelar uma cobrança mudam o que a comanda mostra
  r := t4('cobranca_salvar', jsonb_build_object('chave',ag_chave('11900000101'),'competencia',m0,'valor',80,'vencimento',h));
  perform chk('comanda: editar o valor da mensalidade de hoje', (r->>'ok')::boolean, r);
  x := cdia(h, a1);
  perform chk('comanda: ... soma com o valor novo', (x->'clube_cob'->>'qtd')::int = 3 and (x->'clube_cob'->>'valor')::numeric = 280, x->'clube_cob');
  r := t4('cobranca_cancelar', jsonb_build_object('chave',ag_chave('11900000101'),'competencia',m1));
  perform chk('comanda: cancelar a do mês passado', (r->>'ok')::boolean, r);
  x := cdia(h, a1);
  perform chk('comanda: ... sai da conta', (x->'clube_cob'->>'qtd')::int = 2 and (x->'clube_cob'->>'valor')::numeric = 180, x->'clube_cob');

  -- 6) recebidas: a comanda volta ao normal
  r := t4('cobranca_pagar', jsonb_build_object('chave',ag_chave('11900000101'),'competencia',m2));
  perform chk('comanda: receber a primeira', (r->>'ok')::boolean, r);
  r := t4('cobranca_pagar', jsonb_build_object('chave',ag_chave('11900000101'),'competencia',m0));
  perform chk('comanda: receber a de hoje', (r->>'ok')::boolean, r);
  perform chk('comanda: tudo pago, nada aparece (hoje, ontem e daqui a 10 dias)', jsonb_typeof(cdia(h, a1)->'clube_cob') = 'null'
        and jsonb_typeof(cdia(h - 1, a1p)->'clube_cob') = 'null' and jsonb_typeof(cdia(h + 10, a1b)->'clube_cob') = 'null');
  r := t4('cobranca_desfazer', jsonb_build_object('id',(select id from ag_cobrancas where barbearia_id = B and assinante_chave = ag_chave('11900000101') and competencia = m0)));
  perform chk('comanda: desfazer o recebimento volta a aparecer', (r->>'ok')::boolean and (cdia(h, a1)->'clube_cob'->>'qtd')::int = 1
        and (cdia(h, a1)->'clube_cob'->>'valor')::numeric = 80, cdia(h, a1));
end $$;

-- 7) segurança
select chk('comanda: público não chama a agenda do painel', not has_function_privilege('anon','ag_x_dia(uuid,jsonb)','execute')
  and not has_function_privilege('authenticated','ag_x_dia(uuid,jsonb)','execute'));
select chk('comanda: agenda continua pedindo a senha', ag_adm('c1abe000-0000-4000-8000-000000000010','errada','dia','{}')->>'motivo' = 'senha');

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
