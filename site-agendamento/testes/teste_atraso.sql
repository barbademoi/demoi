\set QUIET on
-- ===== 011: mensalidade em atraso (painel e site) e encaixe só quando precisou =====
-- Roda numa barbearia de TESTE separada (só no banco local). Datas relativas a hoje.
-- Antes deste arquivo: teste_atraso_antes.sql e a 011 aplicada de novo.
truncate res;
create or replace function t5(acao text, d jsonb default '{}') returns jsonb language sql as
$$ select ag_adm('c1abe000-0000-4000-8000-000000000011'::uuid, 'TROQUE-ESTA-SENHA', acao, d) $$;
-- site: as duas versões de ag_agendar
create or replace function s9(p_dia date, p_hora text, p_tel text, p_nome text, p_clube boolean, p_pag text) returns json language sql as
$$ select ag_agendar('c1abe000-0000-4000-8000-000000000011'::uuid,
     (select id from ag_barbeiros where barbearia_id = 'c1abe000-0000-4000-8000-000000000011'), p_dia, p_hora::time, p_nome, p_tel,
     (select id from ag_servicos where barbearia_id = 'c1abe000-0000-4000-8000-000000000011' and is_clube = p_clube), null::uuid, p_pag) $$;
create or replace function s8(p_dia date, p_hora text, p_tel text, p_nome text, p_clube boolean) returns json language sql as
$$ select ag_agendar('c1abe000-0000-4000-8000-000000000011'::uuid,
     (select id from ag_barbeiros where barbearia_id = 'c1abe000-0000-4000-8000-000000000011'), p_dia, p_hora::time, p_nome, p_tel,
     (select id from ag_servicos where barbearia_id = 'c1abe000-0000-4000-8000-000000000011' and is_clube = p_clube), null::uuid) $$;
-- painel: agendar (com ou sem "marcar mesmo assim" e "Encaixe")
create or replace function pag(p_dia date, p_hora text, p_tel text, p_clube boolean, p_ok boolean, p_enc boolean default false,
                               p_sem int default 0, p_vezes int default 1) returns jsonb language sql as
$$ select t5('agendar', jsonb_build_object('barbeiro_id',(select id from ag_barbeiros where barbearia_id = 'c1abe000-0000-4000-8000-000000000011'),
     'data',p_dia,'inicio',p_hora,'cliente_nome','Cliente '||right(p_tel,3),'cliente_telefone',p_tel,'atraso_ok',p_ok,'encaixe',p_enc,
     'repetir_semanas',p_sem,'repetir_vezes',p_vezes,
     'servicos',jsonb_build_array((select id from ag_servicos where barbearia_id = 'c1abe000-0000-4000-8000-000000000011' and is_clube = p_clube)))) $$;
create or replace function enc(p_nome text) returns boolean language sql as
$$ select encaixe from ag_agendamentos where barbearia_id = 'c1abe000-0000-4000-8000-000000000011' and cliente_nome = p_nome $$;
create or replace function enc_id(p_id text) returns boolean language sql as
$$ select encaixe from ag_agendamentos where id = p_id::uuid $$;

-- 1) limpeza dos encaixes antigos (a 011 rodou de novo depois do teste_atraso_antes.sql)
select chk('encaixe antigo: horário normal perde a etiqueta', enc('Encaixe Normal') = false);
select chk('encaixe antigo: normal e já atendido perde também', enc('Encaixe Concluido') = false);
select chk('encaixe antigo: antes do expediente continua', enc('Encaixe Cedo'));
select chk('encaixe antigo: passa do fechamento continua', enc('Encaixe Tarde'));
select chk('encaixe antigo: um em cima do outro continuam', enc('Encaixe Choque A') and enc('Encaixe Choque B'));
select chk('encaixe antigo: em cima de bloqueio continua', enc('Encaixe Bloqueio'));
select chk('encaixe antigo: cancelado não é mexido', enc('Encaixe Cancelado'));
select chk('encaixe antigo: a limpeza não cria aviso nem muda a data de alteração',
  (select count(*) from ag_notificacoes where barbearia_id = 'c1abe000-0000-4000-8000-000000000011') = (select n_avisos from atr_ref)
  and (select max(atualizado_em) from ag_agendamentos where barbearia_id = 'c1abe000-0000-4000-8000-000000000011') = (select atualizado from atr_ref));

do $$
declare
  B uuid := 'c1abe000-0000-4000-8000-000000000011';
  h date := ag_hoje(); dd int := extract(day from ag_hoje())::int;
  m2 date := (ag_mes(ag_hoje()) - interval '2 months')::date;
  pl uuid; cc uuid; r jsonb; j json; x jsonb; id1 text; id2 text; id3 text; n int;
begin
  select id into pl from ag_planos where barbearia_id = B;
  select id into cc from ag_servicos where barbearia_id = B and is_clube;

  -- A1 manual há 2 meses sem pagar · A2 paga no Agenda Serviço · A3 contrato marcado inadimplente
  -- A4 manual que começou hoje (vence hoje, ainda não atrasou) · A5 encerrado com mensalidade velha sem pagar
  r := t5('assinante_salvar', jsonb_build_object('novo',true,'nome','Ana Atraso','telefone','11900000201','plano_id',pl,
        'cobranca','manual','forma_pagamento','pix','dia_vencimento',dd,'desde',m2));
  perform chk('atraso: assinante manual sem pagar', (r->>'ok')::boolean, r);
  r := t5('assinante_salvar', jsonb_build_object('novo',true,'nome','Bia Agenda','telefone','11900000202','plano_id',pl,'dia_vencimento',dd,'desde',m2));
  perform chk('atraso: assinante do Agenda Serviço', (r->>'ok')::boolean, r);
  r := t5('assinante_salvar', jsonb_build_object('novo',true,'nome','Caio Inadimplente','telefone','11900000203','plano_id',pl,
        'dia_vencimento',dd,'desde',m2,'status','inadimplente'));
  perform chk('atraso: contrato marcado inadimplente', (r->>'ok')::boolean, r);
  r := t5('assinante_salvar', jsonb_build_object('novo',true,'nome','Duda Nova','telefone','11900000204','plano_id',pl,
        'cobranca','manual','dia_vencimento',dd,'desde',h));
  perform chk('atraso: assinante manual que começou hoje', (r->>'ok')::boolean, r);
  r := t5('assinante_salvar', jsonb_build_object('novo',true,'nome','Edu Saiu','telefone','11900000205','plano_id',pl,
        'cobranca','manual','dia_vencimento',dd,'desde',m2,'status','cancelado'));
  perform chk('atraso: contrato encerrado com mensalidade velha', (r->>'ok')::boolean, r);

  -- 2) quem está em atraso
  x := ag_atraso(B, ag_chave('11900000201'));
  perform chk('atraso: manual sem pagar = 2 vencidas, R$ 200, desde o início', (x->>'qtd')::int = 2 and (x->>'valor')::numeric = 200
        and (x->>'vencimento')::date = m2 and (x->>'dias')::int = h - m2 and x->>'contrato' = 'ativo' and x->>'recorrencia' = 'mensal', x);
  perform chk('atraso: Agenda Serviço nunca fica em atraso aqui', ag_atraso(B, ag_chave('11900000202')) is null);
  x := ag_atraso(B, ag_chave('11900000203'));
  perform chk('atraso: contrato inadimplente fica em atraso mesmo sem data', x->>'contrato' = 'inadimplente' and (x->>'qtd')::int = 0
        and x->>'vencimento' is null and x->>'dias' is null, x);
  perform chk('atraso: a que vence hoje ainda não é atraso', ag_atraso(B, ag_chave('11900000204')) is null);
  perform chk('atraso: encerrado com mensalidade sem pagar continua devendo', (ag_atraso(B, ag_chave('11900000205'))->>'qtd')::int = 2);
  perform chk('atraso: quem não é assinante, nada', ag_atraso(B, ag_chave('11900000299')) is null);

  -- 3) site: reconhecer o telefone
  j := ag_reconhecer(B, '(11) 90000-0201');
  perform chk('site: assinante em atraso é reconhecido com o aviso', (j->>'assinante')::boolean and j->>'nome' = 'Ana' and j->>'plano' = 'Clube A'
        and (j->'atraso'->>'vencimento')::date = m2 and (j->'atraso'->>'mensal')::boolean and (j->'atraso'->>'pode_agendar')::boolean
        and json_typeof(j->'atraso'->'link') = 'null', j::jsonb);
  perform chk('site: o valor não vai para o site', not ((j->'atraso')::jsonb ? 'valor') and not ((j->'atraso')::jsonb ? 'qtd'), j::jsonb);
  j := ag_reconhecer(B, '11900000202');
  perform chk('site: assinante em dia não recebe aviso', (j->>'assinante')::boolean and json_typeof(j->'atraso') = 'null', j::jsonb);
  j := ag_reconhecer(B, '11900000203');
  perform chk('site: contrato inadimplente agora é reconhecido (aviso sem data)', (j->>'assinante')::boolean
        and j->'atraso'->>'vencimento' is null and (j->'atraso'->>'pode_agendar')::boolean
        and (j->'servicos'->>0)::uuid = cc, j::jsonb);
  perform chk('site: encerrado não é reconhecido como assinante', not (ag_reconhecer(B, '11900000205')->>'assinante')::boolean);
  perform chk('site: quem não é assinante continua igual', (ag_reconhecer(B, '11900000299')::jsonb) = '{"assinante": false}'::jsonb);

  -- 4) link de pagamento: geral, depois o do plano
  r := t5('config_salvar', jsonb_build_object('clube_link_pagamento','https://pagar.exemplo.com/clube?ref=demoi&x=1'));
  perform chk('config: salva o link geral', (r->>'ok')::boolean
        and (select clube_link_pagamento from ag_config where barbearia_id = B) = 'https://pagar.exemplo.com/clube?ref=demoi&x=1', r);
  perform chk('site: usa o link geral', ag_reconhecer(B, '11900000201')->'atraso'->>'link' = 'https://pagar.exemplo.com/clube?ref=demoi&x=1');
  r := t5('plano_salvar', jsonb_build_object('id',pl,'nome','Clube A','preco',100,'servicos',jsonb_build_array(cc),
        'link_pagamento','  https://pagar.exemplo.com/plano-a  '));
  perform chk('plano: salva o link do plano (sem os espaços)', (r->>'ok')::boolean
        and (select link_pagamento from ag_planos where id = pl) = 'https://pagar.exemplo.com/plano-a', r);
  perform chk('site: o link do plano vale antes do geral', ag_reconhecer(B, '11900000201')->'atraso'->>'link' = 'https://pagar.exemplo.com/plano-a');
  perform chk('plano: o resto do plano continua igual', (select servicos = array[cc] and preco = 100 and ativo from ag_planos where id = pl));
  r := t5('plano_salvar', jsonb_build_object('id',pl,'nome','Clube A','preco',100,'servicos',jsonb_build_array(cc),'link_pagamento','javascript:alert(1)'));
  perform chk('plano: link que não é https é recusado', r->>'motivo' = 'link'
        and (select link_pagamento from ag_planos where id = pl) = 'https://pagar.exemplo.com/plano-a', r);
  r := t5('plano_salvar', jsonb_build_object('id',pl,'nome','Clube A','preco',100,'servicos',jsonb_build_array(cc)));
  perform chk('plano: salvar sem mandar o link não apaga', (r->>'ok')::boolean
        and (select link_pagamento from ag_planos where id = pl) = 'https://pagar.exemplo.com/plano-a', r);
  r := t5('plano_salvar', jsonb_build_object('id',pl,'nome','Clube A','preco',100,'servicos',jsonb_build_array(cc),'link_pagamento',''));
  perform chk('plano: link vazio volta a usar o geral', (r->>'ok')::boolean and (select link_pagamento from ag_planos where id = pl) is null
        and ag_reconhecer(B, '11900000201')->'atraso'->>'link' = 'https://pagar.exemplo.com/clube?ref=demoi&x=1', r);
  r := t5('plano_salvar', jsonb_build_object('nome','Plano Novo','preco',50,'link_pagamento','http://inseguro.exemplo.com'));
  perform chk('plano: plano novo com link http não é criado', r->>'motivo' = 'link'
        and not exists(select 1 from ag_planos where barbearia_id = B and nome = 'Plano Novo'), r);

  -- 5) configurações: link e regras do site
  r := t5('config_salvar', jsonb_build_object('clube_link_pagamento','http://pagar.exemplo.com'));
  perform chk('config: link http é recusado', r->>'motivo' = 'link', r);
  r := t5('config_salvar', jsonb_build_object('clube_link_pagamento','https://pagar.exemplo.com/a b'));
  perform chk('config: link com espaço é recusado', r->>'motivo' = 'link', r);
  r := t5('config_salvar', jsonb_build_object('clube_link_pagamento','https://pagar.exemplo.com/"><script>'));
  perform chk('config: link com aspas ou < > é recusado', r->>'motivo' = 'link', r);
  perform chk('config: link recusado não troca o que estava salvo',
        (select clube_link_pagamento from ag_config where barbearia_id = B) = 'https://pagar.exemplo.com/clube?ref=demoi&x=1');
  r := t5('config_salvar', jsonb_build_object('fila_ativa',true));
  perform chk('config: salvar outra coisa não apaga o link', (r->>'ok')::boolean
        and (select clube_link_pagamento from ag_config where barbearia_id = B) is not null, r);
  r := t5('config_salvar', jsonb_build_object('atraso_dias_max',-5));
  perform chk('config: dias de atraso não fica negativo', (select atraso_dias_max from ag_config where barbearia_id = B) = 0, r);
  r := t5('config_salvar', jsonb_build_object('atraso_dias_max',999));
  perform chk('config: dias de atraso no máximo 365', (select atraso_dias_max from ag_config where barbearia_id = B) = 365, r);
  r := t5('dados');
  perform chk('config: o painel recebe as regras novas', r->'config' ? 'clube_link_pagamento' and (r->'config'->>'atraso_site')::boolean
        and (r->'config'->>'atraso_dias_max')::int = 365 and r->'planos'->0 ? 'link_pagamento', r->'config');

  -- 6) site: agendar com mensalidade em atraso
  j := s9(h + 1, '09:00', '11900000201', 'Ana', true, 'barbearia');
  perform chk('site: em atraso marca e escolhe pagar na barbearia', (j->>'ok')::boolean
        and (select obs = 'Mensalidade em atraso: vai pagar na barbearia' and origem = 'site' and is_clube and cliente_nome = 'Ana Atraso'
               from ag_agendamentos where id = (j->>'id')::uuid), j::jsonb);
  j := s9(h + 1, '10:00', '11900000201', 'Ana', true, 'agora');
  perform chk('site: em atraso marca e escolhe pagar pelo link', (j->>'ok')::boolean
        and (select obs from ag_agendamentos where id = (j->>'id')::uuid) = 'Mensalidade em atraso: escolheu pagar pelo link', j::jsonb);
  j := s8(h + 1, '11:00', '11900000201', 'Ana', true);
  perform chk('site: a versão antiga do site também marca (sem escolha)', (j->>'ok')::boolean
        and (select obs from ag_agendamentos where id = (j->>'id')::uuid) = 'Mensalidade em atraso', j::jsonb);
  j := s9(h + 1, '12:00', '11900000203', 'Caio', true, 'barbearia');
  perform chk('site: contrato inadimplente marca serviço do clube', (j->>'ok')::boolean
        and (select is_clube from ag_agendamentos where id = (j->>'id')::uuid), j::jsonb);
  j := s9(h + 1, '13:00', '11900000202', 'Bia', true, null);
  perform chk('site: assinante em dia marca sem observação', (j->>'ok')::boolean
        and (select obs from ag_agendamentos where id = (j->>'id')::uuid) is null, j::jsonb);
  j := s9(h + 1, '14:00', '11900000299', 'Zeca Avulso', false, null);
  perform chk('site: cliente avulso marca sem observação', (j->>'ok')::boolean
        and (select obs from ag_agendamentos where id = (j->>'id')::uuid) is null, j::jsonb);
  j := s9(h + 1, '15:00', '11900000205', 'Edu', true, 'barbearia');
  perform chk('site: encerrado não marca serviço do clube', j->>'motivo' = 'sem_plano', j::jsonb);
  j := s9(h + 1, '15:00', '11900000205', 'Edu Saiu', false, null);
  perform chk('site: encerrado marca avulso sem aviso (o site não o trata como assinante)', (j->>'ok')::boolean
        and (select obs from ag_agendamentos where id = (j->>'id')::uuid) is null, j::jsonb);

  -- 7) site: as travas que o Carlos configura
  r := t5('config_salvar', jsonb_build_object('atraso_site',false,'atraso_dias_max',0));
  perform chk('site: com a trava ligada, o aviso diz que não pode marcar', not (ag_reconhecer(B, '11900000201')->'atraso'->>'pode_agendar')::boolean
        and not (ag_reconhecer(B, '11900000203')->'atraso'->>'pode_agendar')::boolean, r);
  j := s9(h + 3, '09:00', '11900000201', 'Ana', true, 'barbearia');
  perform chk('site: com a trava ligada, não marca', j->>'motivo' = 'inadimplente', j::jsonb);
  j := s8(h + 3, '09:00', '11900000201', 'Ana', true);
  perform chk('site: com a trava ligada, a versão antiga também não marca', j->>'motivo' = 'inadimplente', j::jsonb);
  j := s9(h + 3, '09:00', '11900000202', 'Bia', true, null);
  perform chk('site: com a trava ligada, quem está em dia marca normal', (j->>'ok')::boolean, j::jsonb);
  r := t5('config_salvar', jsonb_build_object('atraso_site',true,'atraso_dias_max',1));
  perform chk('site: limite de dias: atrasado há mais tempo não marca', not (ag_reconhecer(B, '11900000201')->'atraso'->>'pode_agendar')::boolean
        and s9(h + 3, '10:00', '11900000201', 'Ana', true, 'barbearia')->>'motivo' = 'inadimplente');
  j := s9(h + 3, '11:00', '11900000203', 'Caio', true, 'barbearia');
  perform chk('site: limite de dias: inadimplente sem data continua marcando', (ag_reconhecer(B, '11900000203')->'atraso'->>'pode_agendar')::boolean
        and (j->>'ok')::boolean, j::jsonb);
  r := t5('config_salvar', jsonb_build_object('atraso_dias_max',(h - m2) + 1));
  perform chk('site: limite de dias maior que o atraso: marca', (s9(h + 3, '12:00', '11900000201', 'Ana', true, 'agora')->>'ok')::boolean);
  r := t5('config_salvar', jsonb_build_object('atraso_dias_max',0));

  -- 8) painel: "Cliente inadimplente, marcar mesmo assim?"
  n := (select count(*) from ag_agendamentos where barbearia_id = B);
  r := pag(h + 4, '09:00', '11900000201', false, false);
  perform chk('painel: em atraso, avisa antes de marcar', not (r->>'ok')::boolean and r->>'motivo' = 'inadimplente'
        and (r->'atraso'->>'qtd')::int = 2 and (r->'atraso'->>'valor')::numeric = 200 and (r->'atraso'->>'vencimento')::date = m2
        and (select count(*) from ag_agendamentos where barbearia_id = B) = n, r);
  r := pag(h + 4, '09:00', '11900000201', false, true);
  perform chk('painel: "marcar mesmo assim" marca', (r->>'ok')::boolean and jsonb_array_length(r->'criados') = 1, r);
  r := pag(h + 4, '10:00', '11900000203', true, false);
  perform chk('painel: contrato inadimplente avisa (antes não deixava marcar)', r->>'motivo' = 'inadimplente'
        and r->'atraso'->>'contrato' = 'inadimplente', r);
  r := pag(h + 4, '10:00', '11900000203', true, true);
  perform chk('painel: contrato inadimplente marca o clube depois de confirmar', (r->>'ok')::boolean
        and (select is_clube from ag_agendamentos where id = (r->'criados'->0->>'id')::uuid), r);
  r := pag(h + 4, '11:00', '11900000202', true, false);
  perform chk('painel: assinante em dia marca direto', (r->>'ok')::boolean, r);
  r := pag(h + 4, '12:00', '11900000299', false, false);
  perform chk('painel: cliente avulso marca direto', (r->>'ok')::boolean, r);
  r := pag(h + 4, '13:00', '11900000204', true, false);
  perform chk('painel: mensalidade que vence hoje não avisa', (r->>'ok')::boolean, r);
  r := pag(h + 4, '14:00', '11900000205', false, false);
  perform chk('painel: encerrado que deve mensalidade também avisa', r->>'motivo' = 'inadimplente', r);
  r := pag(h + 4, '14:00', '11900000205', true, true);
  perform chk('painel: encerrado continua sem poder marcar o clube', r->>'motivo' = 'sem_plano', r);
  r := t5('clientes', jsonb_build_object('busca','(11) 90000-0201'));
  perform chk('painel: buscar pelo telefone já mostra o atraso', (r->'itens'->0->'atraso'->>'qtd')::int = 2, r->'itens'->0);
  r := t5('clientes', jsonb_build_object('busca','Ana Atraso'));
  perform chk('painel: lista de clientes por nome não calcula atraso', jsonb_typeof(r->'itens'->0->'atraso') = 'null', r->'itens'->0);

  -- 9) encaixe só quando precisou
  r := pag(h + 5, '09:00', '11900000280', false, false, true);
  perform chk('encaixe: ligado em horário normal não marca encaixe', (r->>'ok')::boolean and enc_id(r->'criados'->0->>'id') = false, r);
  r := pag(h + 5, '07:00', '11900000281', false, false, true);
  perform chk('encaixe: antes do expediente fica marcado', (r->>'ok')::boolean and enc_id(r->'criados'->0->>'id'), r);
  id1 := r->'criados'->0->>'id';
  r := pag(h + 5, '09:15', '11900000282', false, false, true);
  perform chk('encaixe: em cima de outro horário fica marcado', (r->>'ok')::boolean and enc_id(r->'criados'->0->>'id'), r);
  r := pag(h + 5, '18:45', '11900000283', false, false, true);
  perform chk('encaixe: passando do fechamento fica marcado', (r->>'ok')::boolean and enc_id(r->'criados'->0->>'id'), r);
  r := pag(h + 5, '07:30', '11900000284', false, false, false);
  perform chk('encaixe: sem "Encaixe", fora do expediente continua recusado', r->>'motivo' = 'fora_horario', r);
  r := pag(h + 5, '09:10', '11900000284', false, false, false);
  perform chk('encaixe: sem "Encaixe", em cima de outro continua recusado', r->>'motivo' = 'ocupado', r);
  r := pag(h + 12, '13:15', '11900000285', false, false, false);  -- 13:15: começa junto não dá nem com encaixe
  perform chk('encaixe: horário da semana que vem ocupado', (r->>'ok')::boolean, r);
  r := pag(h + 5, '13:00', '11900000286', false, false, true, 1, 2);
  perform chk('encaixe: repetir toda semana confere cada dia', (r->>'ok')::boolean and jsonb_array_length(r->'criados') = 2
        and enc_id(r->'criados'->0->>'id') = false and enc_id(r->'criados'->1->>'id'), r);

  -- remarcar e arrastar
  r := t5('remarcar', jsonb_build_object('id',id1,'data',h + 5,'inicio','15:00'));
  perform chk('remarcar: encaixe levado para horário normal perde a etiqueta', (r->>'ok')::boolean and enc_id(id1) = false, r);
  id2 := (select id::text from ag_agendamentos where barbearia_id = B and cliente_nome = 'Cliente 280');
  r := t5('remarcar', jsonb_build_object('id',id2,'data',h + 5,'inicio','15:15'));
  perform chk('remarcar: sem "Encaixe", em cima de outro é recusado', r->>'motivo' = 'ocupado' and enc_id(id2) = false, r);
  r := t5('remarcar', jsonb_build_object('id',id2,'data',h + 5,'inicio','15:15','encaixe',true));
  perform chk('remarcar: com "Encaixe", em cima de outro fica marcado', (r->>'ok')::boolean and enc_id(id2), r);
  r := t5('remarcar', jsonb_build_object('id',id2,'data',h + 5,'inicio','16:30','encaixe',true));
  perform chk('remarcar: com "Encaixe" ligado, horário livre não marca encaixe', (r->>'ok')::boolean and enc_id(id2) = false, r);
  id3 := (select id::text from ag_agendamentos where barbearia_id = B and cliente_nome = 'Cliente 283');
  r := t5('remarcar', jsonb_build_object('id',id3,'data',h + 5,'inicio','17:30'));
  perform chk('remarcar: arrastar o encaixe do fim do dia para horário normal tira a etiqueta', (r->>'ok')::boolean and enc_id(id3) = false, r);
end $$;

-- 10) segurança
select chk('segurança: público não lê o link nem as regras de atraso',
  not has_column_privilege('anon','ag_config','clube_link_pagamento','select')
  and not has_column_privilege('anon','ag_config','atraso_site','select')
  and not has_column_privilege('anon','ag_config','atraso_dias_max','select')
  and not has_column_privilege('authenticated','ag_config','clube_link_pagamento','select')
  and has_column_privilege('anon','ag_config','barbearia_nome','select'));
select chk('segurança: funções de apoio não ficam na API',
  not has_function_privilege('anon','ag_atraso(uuid,text)','execute')
  and not has_function_privilege('anon','ag_atraso_site(uuid,jsonb)','execute')
  and not has_function_privilege('anon','ag_link_pagamento(uuid,text)','execute')
  and not has_function_privilege('anon','ag_link_ok(text)','execute')
  and not has_function_privilege('anon','ag_plano_servicos(uuid,text)','execute')
  and not has_function_privilege('authenticated','ag_atraso(uuid,text)','execute'));
select chk('segurança: o site chama reconhecer e as duas versões de agendar',
  has_function_privilege('anon','ag_reconhecer(uuid,text)','execute')
  and has_function_privilege('anon','ag_agendar(uuid,uuid,date,time,text,text,uuid,uuid,text)','execute')
  and has_function_privilege('anon','ag_agendar(uuid,uuid,date,time,text,text,uuid,uuid)','execute'));
select chk('segurança: funções do painel continuam fechadas',
  not has_function_privilege('anon','ag_x_agendar(uuid,jsonb)','execute')
  and not has_function_privilege('anon','ag_x_remarcar(uuid,jsonb)','execute')
  and not has_function_privilege('anon','ag_x_clientes(uuid,jsonb)','execute')
  and not has_function_privilege('anon','ag_x_config_salvar(uuid,jsonb)','execute')
  and not has_function_privilege('anon','ag_x_plano_salvar(uuid,jsonb)','execute'));
select chk('segurança: agendar pelo painel continua pedindo a senha',
  ag_adm('c1abe000-0000-4000-8000-000000000011','errada','agendar','{}')->>'motivo' = 'senha');
select chk('segurança: link só https, sem aspas, espaço ou < >',
  ag_link_ok('https://ok.exemplo.com/p?a=1&b=2#x') = 'https://ok.exemplo.com/p?a=1&b=2#x'
  and ag_link_ok('http://x.com') is null and ag_link_ok('javascript:alert(1)') is null
  and ag_link_ok('https://x.com/a''b') is null and ag_link_ok('https://x.com/<b>') is null
  and ag_link_ok('https://x.com/a b') is null and ag_link_ok('https://') is null and ag_link_ok(null) is null);

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
