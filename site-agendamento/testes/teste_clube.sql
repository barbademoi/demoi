\set QUIET on
-- ===== clube: cobranças, resumo, ficha do assinante (migração 008) =====
-- Roda numa barbearia de TESTE separada (só no banco local), pra não depender dos outros testes.
-- As datas são relativas a hoje, então o teste vale em qualquer dia.
truncate res;
create or replace function t2(acao text, d jsonb default '{}') returns jsonb language sql as
$$ select ag_adm('c1abe000-0000-4000-8000-000000000001'::uuid, 'TROQUE-ESTA-SENHA', acao, d) $$;

insert into ag_admin(barbearia_id, pin_hash)
values ('c1abe000-0000-4000-8000-000000000001', extensions.crypt('TROQUE-ESTA-SENHA', extensions.gen_salt('bf')))
on conflict (barbearia_id) do nothing;
insert into ag_config(barbearia_id) values ('c1abe000-0000-4000-8000-000000000001') on conflict do nothing;
insert into ag_barbeiros(barbearia_id, nome, ordem) values ('c1abe000-0000-4000-8000-000000000001', 'Barbeiro Clube', 1);
insert into ag_servicos(barbearia_id, nome, duracao_min, preco, is_clube)
values ('c1abe000-0000-4000-8000-000000000001', 'Cabelo Clube', 45, 0, true);
insert into ag_planos(barbearia_id, nome, preco, servicos, ordem)
values ('c1abe000-0000-4000-8000-000000000001', 'Clube Teste', 100,
        array[(select id from ag_servicos where barbearia_id = 'c1abe000-0000-4000-8000-000000000001' and nome = 'Cabelo Clube')], 1);

do $$
declare
  B uuid := 'c1abe000-0000-4000-8000-000000000001';
  h date := ag_hoje(); dd int := extract(day from ag_hoje())::int;
  m0 date := (ag_mes(ag_hoje()) - interval '3 months')::date;
  m1 date := (ag_mes(ag_hoje()) - interval '2 months')::date;
  m2 date := (ag_mes(ag_hoje()) - interval '1 month')::date;
  fm date := (ag_mes(ag_hoje()) + interval '1 month' - interval '1 day')::date;
  pl uuid; br uuid; sv uuid; r jsonb; x jsonb; cid uuid; rid uuid; av uuid; g1 uuid; g2 uuid; n int; v numeric;
  KM text := ag_chave('11900000091'); KE text := ag_chave('11900000092'); KN text := ag_chave('11900000093');
  KP text := ag_chave('11900000097');
  per jsonb;
begin
  select id into pl from ag_planos where barbearia_id = B and nome = 'Clube Teste';
  select id into br from ag_barbeiros where barbearia_id = B;
  select id into sv from ag_servicos where barbearia_id = B;
  per := jsonb_build_object('de', m0, 'ate', fm);

  -- 1) contratos
  r := t2('assinante_salvar', jsonb_build_object('novo',true,'nome','Manual Teste','telefone','(11) 90000-0091','plano_id',pl,
        'cobranca','manual','forma_pagamento','pix','dia_vencimento',dd,'desde',m0,'recorrencia','mensal'));
  perform chk('clube: novo assinante manual', (r->>'ok')::boolean, r);
  r := t2('assinante_salvar', jsonb_build_object('novo',true,'nome','Externo Teste','telefone','11900000092','plano_id',pl,
        'dia_vencimento',dd,'desde',ag_mes(h)));
  perform chk('clube: novo assinante (cobra no Agenda Serviço por padrão)', (r->>'ok')::boolean
        and (select cobranca from ag_assinantes where barbearia_id = B and telefone_chave = KE) = 'agenda_servico', r);
  r := t2('assinante_salvar', jsonb_build_object('novo',true,'nome','Repetido','telefone','11900000092','plano_id',pl));
  perform chk('clube: mesmo telefone de novo é recusado', r->>'motivo' = 'telefone_existe', r);
  r := t2('assinante_salvar', jsonb_build_object('nome','X','telefone','11900000095','recorrencia','quinzenal'));
  perform chk('clube: recorrência inválida', r->>'motivo' = 'recorrencia', r);
  r := t2('assinante_salvar', jsonb_build_object('nome','X','telefone','11900000095','cobranca','asaas'));
  perform chk('clube: forma de cobrança inválida', r->>'motivo' = 'forma_cobranca', r);
  r := t2('assinante_salvar', jsonb_build_object('nome','X','telefone','11900000095','dia_vencimento',32));
  perform chk('clube: dia de vencimento inválido', r->>'motivo' = 'dia_vencimento', r);
  r := t2('assinante_salvar', jsonb_build_object('nome','X','telefone','11900000095','qtd_cobrancas',0));
  perform chk('clube: quantidade de cobranças inválida', r->>'motivo' = 'qtd_cobrancas', r);
  r := t2('assinante_salvar', jsonb_build_object('nome','X','telefone','11900000095','desde','2026-02-30'));
  perform chk('clube: data de início inválida', r->>'motivo' = 'desde', r);
  perform chk('clube: nada gravado nos recusados', not exists(select 1 from ag_assinantes where barbearia_id = B and telefone_chave = ag_chave('11900000095')));

  -- 2) cobranças calculadas pelo contrato
  r := t2('cobrancas', per || jsonb_build_object('busca','90000-0091'));
  perform chk('cobranças: 4 do manual (3 vencidas + a de hoje)', jsonb_array_length(r->'itens') = 4
        and (r->'contagem'->>'vencidas')::int = 3 and (r->'contagem'->>'a_receber')::int = 1, r->'contagem');
  perform chk('cobranças: a 1ª é no dia da assinatura e conta como "novo"',
        (select count(*) from jsonb_array_elements(r->'itens') e where (e->>'primeira')::boolean and e->>'vencimento' = m0::text) = 1, r);
  perform chk('cobranças: as outras caem no dia de vencimento', (select bool_and(extract(day from (e->>'vencimento')::date)::int = least(dd,
        extract(day from (ag_mes((e->>'vencimento')::date) + interval '1 month' - interval '1 day'))::int))
        from jsonb_array_elements(r->'itens') e where not (e->>'primeira')::boolean), r);
  perform chk('cobranças: a de hoje está "a receber"', (select e->>'status' from jsonb_array_elements(r->'itens') e where e->>'vencimento' = h::text) = 'aberta', r);
  r := t2('cobrancas', per || jsonb_build_object('busca','Externo'));
  perform chk('cobranças: quem paga no Agenda Serviço aparece como "externa"', jsonb_array_length(r->'itens') = 1
        and r->'itens'->0->>'status' = 'externa' and (r->'itens'->0->>'primeira')::boolean, r);
  r := t2('cobrancas', per || jsonb_build_object('filtro','vencidas'));
  perform chk('cobranças: filtro de vencidas', jsonb_array_length(r->'itens') = 3
        and (select bool_and(e->>'status' = 'vencida') from jsonb_array_elements(r->'itens') e), r->'contagem');
  r := t2('clube_resumo', per);
  perform chk('resumo: totais do período', (r->'cobrancas'->'total'->>'qtd')::int = 5 and (r->'cobrancas'->'total'->>'valor')::numeric = 500
        and (r->'cobrancas'->'vencidos'->>'qtd')::int = 3 and (r->'cobrancas'->'vencidos'->>'valor')::numeric = 300
        and (r->'cobrancas'->'a_receber'->>'qtd')::int = 1 and (r->'cobrancas'->'externas'->>'qtd')::int = 1
        and (r->'cobrancas'->'novos'->>'qtd')::int = 2 and (r->'cobrancas'->'recebidos'->>'qtd')::int = 0, r->'cobrancas');
  perform chk('resumo: aviso de vencidas', (r->>'vencidas')::int = 3, r);
  perform chk('resumo: panorama de 12 meses', jsonb_array_length(r->'panorama') = 12 and r->'panorama'->11->>'mes' = ag_mes(h)::text
        and (r->'panorama'->11->>'ativos')::int = 2 and (r->'panorama'->11->>'novos')::int = 1
        and (r->'panorama'->8->>'novos')::int = 1, r->'panorama');
  perform chk('resumo: contratos', (r->'contratos'->>'ativos')::int = 2 and (r->'contratos'->>'manual')::int = 1
        and (r->'contratos'->>'agenda_servico')::int = 1, r->'contratos');
  r := t2('assinantes');
  perform chk('lista: o manual mostra 3 vencidas, o externo nenhuma',
        (select (e->>'vencidas')::int from jsonb_array_elements(r->'itens') e where e->>'chave' = KM) = 3
        and (select (e->>'vencidas')::int from jsonb_array_elements(r->'itens') e where e->>'chave' = KE) = 0
        and (select e->>'cobranca' from jsonb_array_elements(r->'itens') e where e->>'chave' = KM) = 'manual', r);

  -- 3) marcar recebido / desfazer
  r := t2('cobranca_pagar', jsonb_build_object('chave',KM,'competencia',m1,'forma_nome','Pix','data',h));
  perform chk('pagar: grava a cobrança e o recebimento', (r->>'ok')::boolean and r->>'receb_id' is not null, r);
  cid := (r->>'id')::uuid; rid := (r->>'receb_id')::uuid;
  perform chk('pagar: recebimento entra no valor-hora (ag_clube_receb)', (select valor = 100 and assinante_chave = KM and forma_nome = 'Pix'
        and descricao = 'Mensalidade ' || to_char(m1, 'MM/YYYY') from ag_clube_receb where id = rid), null);
  r := t2('cobranca_pagar', jsonb_build_object('chave',KM,'competencia',m1,'forma_nome','Pix'));
  perform chk('pagar de novo é recusado', r->>'motivo' = 'ja_paga', r);
  r := t2('cobranca_pagar', jsonb_build_object('chave',KM,'competencia',m2,'data',h + 1));
  perform chk('pagar com data futura é recusado', r->>'motivo' = 'data_futura', r);
  r := t2('cobranca_pagar', jsonb_build_object('chave',KM,'competencia',(m0 - interval '1 month')::date));
  perform chk('pagar mês antes da assinatura é recusado (e não grava nada)', r->>'motivo' = 'cobranca'
        and (select count(*) from ag_cobrancas where barbearia_id = B) = 1, r);
  r := t2('cobranca_pagar', jsonb_build_object('chave',KM,'competencia',(ag_mes(h) + interval '1 month')::date,'forma_nome','Pix'));
  perform chk('pagar adiantado (próximo mês) é permitido', (r->>'ok')::boolean, r);
  r := t2('cobranca_desfazer', jsonb_build_object('id',(r->>'id')::uuid));
  perform chk('desfazer o adiantado', (r->>'ok')::boolean and (select count(*) from ag_cobrancas where barbearia_id = B) = 1, r);
  r := t2('clube_resumo', per);
  perform chk('resumo: 1 recebido, 2 vencidos', (r->'cobrancas'->'recebidos'->>'qtd')::int = 1 and (r->'cobrancas'->'recebidos'->>'valor')::numeric = 100
        and (r->'cobrancas'->'vencidos'->>'qtd')::int = 2 and (r->'uso'->>'recebido')::numeric = 100, r->'cobrancas');
  r := t2('clube_receb_remover', jsonb_build_object('id',rid));
  perform chk('recebimento de uma cobrança não sai pela lista', r->>'motivo' = 'vinculado', r);
  r := t2('clube_receb', jsonb_build_object('de',m0,'ate',h));
  perform chk('lista de recebimentos marca o que veio de cobrança', (select (e->>'cobranca')::boolean from jsonb_array_elements(r->'itens') e where e->>'id' = rid::text), r);
  r := t2('cobranca_desfazer', jsonb_build_object('id',cid));
  perform chk('desfazer: apaga o recebimento e volta a ser calculada', (r->>'ok')::boolean
        and not exists(select 1 from ag_clube_receb where id = rid) and not exists(select 1 from ag_cobrancas where id = cid), r);
  r := t2('cobrancas', per || jsonb_build_object('busca','Manual'));
  perform chk('desfazer: volta a ficar vencida', (select e->>'status' from jsonb_array_elements(r->'itens') e where e->>'competencia' = m1::text) = 'vencida', r);

  -- 4) editar valor/vencimento, cancelar e reabrir
  r := t2('cobranca_salvar', jsonb_build_object('chave',KM,'competencia',m2,'valor',80,'vencimento',m2 + 2,'descricao','Desconto'));
  perform chk('editar: valor e vencimento no mesmo mês', (r->>'ok')::boolean
        and (select valor = 80 and vencimento = m2 + 2 and editada from ag_cobrancas where id = (r->>'id')::uuid), r);
  cid := (r->>'id')::uuid;
  r := t2('cobranca_salvar', jsonb_build_object('id',cid,'valor',80,'vencimento',(m2 + interval '1 month')::date));
  perform chk('editar: vencimento em outro mês é recusado', r->>'motivo' = 'mesmo_mes', r);
  r := t2('cobranca_salvar', jsonb_build_object('id',cid,'valor',0,'vencimento',m2 + 2));
  perform chk('editar: valor zero é recusado', r->>'motivo' = 'valor', r);
  r := t2('cobranca_pagar', jsonb_build_object('id',cid,'forma_nome','Dinheiro'));
  perform chk('pagar a editada usa o valor novo', (r->>'ok')::boolean and (select valor from ag_clube_receb where id = (r->>'receb_id')::uuid) = 80, r);
  rid := (r->>'receb_id')::uuid;
  r := t2('cobranca_salvar', jsonb_build_object('id',cid,'valor',90,'vencimento',m2 + 2));
  perform chk('editar uma paga é recusado', r->>'motivo' = 'ja_paga', r);
  r := t2('cobranca_desfazer', jsonb_build_object('id',cid));
  perform chk('desfazer a editada: continua gravada com o valor novo', (r->>'ok')::boolean and not exists(select 1 from ag_clube_receb where id = rid)
        and (select status = 'aberta' and valor = 80 from ag_cobrancas where id = cid), r);
  r := t2('cobranca_desfazer', jsonb_build_object('id',cid));
  perform chk('desfazer uma aberta é recusado', r->>'motivo' = 'cobranca_aberta', r);
  r := t2('cobranca_cancelar', jsonb_build_object('chave',KM,'competencia',m0));
  perform chk('cancelar a cobrança', (r->>'ok')::boolean, r);
  cid := (r->>'id')::uuid;
  r := t2('clube_resumo', per);
  perform chk('resumo: cancelada sai do total', (r->'cobrancas'->'canceladas'->>'qtd')::int = 1 and (r->'cobrancas'->'total'->>'qtd')::int = 4
        and (r->'cobrancas'->'novos'->>'qtd')::int = 1, r->'cobrancas');
  r := t2('cobranca_pagar', jsonb_build_object('id',cid));
  perform chk('pagar uma cancelada é recusado', r->>'motivo' = 'cobranca_cancelada', r);
  r := t2('cobranca_desfazer', jsonb_build_object('id',cid));
  perform chk('reabrir a cancelada', (r->>'ok')::boolean and not exists(select 1 from ag_cobrancas where id = cid), r);

  -- 5) cobrança avulsa
  r := t2('cobranca_salvar', jsonb_build_object('tipo','avulsa','chave',KM,'valor',25,'vencimento',h,'descricao','Pomada'));
  perform chk('avulsa: criada', (r->>'ok')::boolean, r);
  av := (r->>'id')::uuid;
  r := t2('cobranca_salvar', jsonb_build_object('tipo','avulsa','chave',KE,'valor',30,'vencimento',h - 1));
  perform chk('avulsa de quem paga no Agenda Serviço é manual (vence aqui)', (r->>'ok')::boolean, r);
  r := t2('cobrancas', jsonb_build_object('de',h - 1,'ate',h,'busca','Externo'));
  perform chk('avulsa vencida aparece como vencida', (select e->>'status' from jsonb_array_elements(r->'itens') e where e->>'tipo' = 'avulsa') = 'vencida', r);
  r := t2('cobranca_salvar', jsonb_build_object('tipo','avulsa','chave','1199999999','valor',25,'vencimento',h));
  perform chk('avulsa sem assinante é recusada', r->>'motivo' = 'assinante', r);
  r := t2('cobranca_pagar', jsonb_build_object('id',av,'forma_nome','Pix'));
  perform chk('avulsa paga: recebimento com a descrição', (r->>'ok')::boolean
        and (select descricao from ag_clube_receb where id = (r->>'receb_id')::uuid) = 'Pomada', r);

  -- 6) pausa: cobranças do tempo pausado ficam "puladas", não vencidas
  x := jsonb_build_object('chave',KM,'nome','Manual Teste','telefone','11900000091','plano_id',pl,'cobranca','manual',
        'dia_vencimento',dd,'desde',m0,'recorrencia','mensal');
  r := t2('assinante_salvar', x || jsonb_build_object('status','pausado'));
  perform chk('pausar', (r->>'ok')::boolean and (select pausado_desde from ag_assinantes where barbearia_id = B and telefone_chave = KM) = h, r);
  r := t2('cobrancas', per || jsonb_build_object('busca','Manual'));
  perform chk('pausado: a mensalidade de hoje não é gerada', not exists(select 1 from jsonb_array_elements(r->'itens') e
        where e->>'tipo' = 'mensalidade' and e->>'competencia' = ag_mes(h)::text), r);
  update ag_assinantes set pausado_desde = m1 where barbearia_id = B and telefone_chave = KM;   -- simula pausa desde 2 meses atrás
  r := t2('cobrancas', per || jsonb_build_object('busca','Manual'));
  perform chk('pausado: as do tempo pausado somem (inclusive a editada)', (r->'contagem'->>'vencidas')::int = 1, r->'contagem');
  r := t2('assinante_salvar', x || jsonb_build_object('status','ativo'));
  perform chk('retomar', (r->>'ok')::boolean and (select pausado_desde from ag_assinantes where barbearia_id = B and telefone_chave = KM) is null, r);
  perform chk('retomar: o tempo pausado vira "pulado"', (select count(*) from ag_cobrancas where barbearia_id = B and assinante_chave = KM
        and tipo = 'mensalidade' and status = 'cancelada' and vencimento >= m1 and vencimento < h) = 2, null);
  r := t2('cobrancas', per || jsonb_build_object('busca','Manual'));
  perform chk('retomar: sobra 1 vencida e a de hoje volta', (r->'contagem'->>'vencidas')::int = 1 and (r->'contagem'->>'a_receber')::int = 1
        and (r->'contagem'->>'canceladas')::int = 2, r->'contagem');

  -- 7) encerrar e reativar
  r := t2('assinante_salvar', x || jsonb_build_object('status','cancelado'));
  perform chk('encerrar', (r->>'ok')::boolean and (select cancelado_em from ag_assinantes where barbearia_id = B and telefone_chave = KM) = h, r);
  r := t2('cobrancas', per || jsonb_build_object('busca','Manual'));
  perform chk('encerrado: não gera mais mensalidade', not exists(select 1 from jsonb_array_elements(r->'itens') e
        where e->>'tipo' = 'mensalidade' and e->>'competencia' = ag_mes(h)::text), r);
  r := t2('clube_resumo', per);
  perform chk('panorama: encerrado no mês', (r->'panorama'->11->>'encerrados')::int = 1 and (r->'panorama'->11->>'ativos')::int = 1, r->'panorama'->11);
  r := t2('assinante_salvar', x || jsonb_build_object('status','ativo'));
  perform chk('reativar: a mensalidade de hoje volta', (r->>'ok')::boolean and (select count(*) from ag_cob_ciclos(B, h, h, KM) c where c.tipo = 'mensalidade') = 1, r);

  -- 8) quantidade e recorrência
  r := t2('assinante_salvar', x || jsonb_build_object('status','ativo','qtd_cobrancas',2));
  perform chk('2 cobranças: não gera a de hoje', (r->>'ok')::boolean and (select count(*) from ag_cob_ciclos(B, h, h, KM)) = 1
        and (select tipo from ag_cob_ciclos(B, h, h, KM)) = 'avulsa', r);
  r := t2('assinante_salvar', x || jsonb_build_object('status','ativo','recorrencia','trimestral'));
  perform chk('trimestral: só o mês da assinatura e 3 meses depois', (select count(*) from ag_cob_ciclos(B, m0, fm, KM) c
        where c.tipo = 'mensalidade' and c.id is null) = 2
        and (select string_agg(c.competencia::text, ',' order by c.competencia) from ag_cob_ciclos(B, m0, fm, KM) c
        where c.tipo = 'mensalidade' and c.id is null) = m0::text || ',' || ag_mes(h)::text, null);
  r := t2('assinante_salvar', x || jsonb_build_object('status','ativo'));

  -- 9) troca de telefone leva cobranças e recebimentos junto
  n := (select count(*) from ag_cobrancas where barbearia_id = B and assinante_chave = KM);
  r := t2('assinante_salvar', x || jsonb_build_object('telefone','11900000093','status','ativo'));
  perform chk('trocar telefone', (r->>'ok')::boolean and r->>'chave' = KN, r);
  perform chk('trocar telefone: cobranças e recebimentos vão junto', n > 0
        and (select count(*) from ag_cobrancas where barbearia_id = B and assinante_chave = KN) = n
        and not exists(select 1 from ag_cobrancas where barbearia_id = B and assinante_chave = KM)
        and exists(select 1 from ag_clube_receb where barbearia_id = B and assinante_chave = KN)
        and not exists(select 1 from ag_clube_receb where barbearia_id = B and assinante_chave = KM), null);

  -- 10) lista importada: início desconhecido não conta como "novo"
  r := t2('assinantes_importar', jsonb_build_object('linhas', jsonb_build_array(
        jsonb_build_object('nome','Importado Um','telefone','11900000094','plano','Clube Teste','dia_vencimento',dd),
        jsonb_build_object('nome','Importado Dois','telefone','11900000096','plano','Clube Teste','desde','2020-05-10'))));
  perform chk('importar', (r->>'ok')::boolean and (r->>'inseridos')::int = 2, r);
  perform chk('importar: sem início fica "importado"', (select importado and desde = h from ag_assinantes where barbearia_id = B and telefone_chave = ag_chave('11900000094'))
        and (select not importado and desde = '2020-05-10' from ag_assinantes where barbearia_id = B and telefone_chave = ag_chave('11900000096')), null);
  r := t2('cobrancas', jsonb_build_object('de',ag_mes(h),'ate',fm,'busca','Importado Um'));
  perform chk('importado: cobra no dia de vencimento e não é "novo"', jsonb_array_length(r->'itens') = 1
        and not (r->'itens'->0->>'primeira')::boolean and r->'itens'->0->>'vencimento' = h::text and r->'itens'->0->>'status' = 'externa', r);
  r := t2('clube_resumo', per);
  perform chk('panorama: importados não contam como novos e os meses antes da lista ficam sem total',
        (r->'panorama'->11->>'novos')::int = 1 and (r->'panorama'->11->>'ativos')::int = 4
        and r->'panorama'->10->'ativos' = 'null'::jsonb, r->'panorama');

  -- 10b) voltar pela lista depois de pausado, e cadastrar de novo depois de excluído: nada antigo vira "vencida"
  x := jsonb_build_object('nome','Pausado Teste','telefone','11900000097','plano_id',pl,'cobranca','manual',
        'dia_vencimento',dd,'desde',m0,'recorrencia','mensal');
  r := t2('assinante_salvar', x || jsonb_build_object('novo',true,'status','pausado'));
  update ag_assinantes set pausado_desde = m1 where barbearia_id = B and telefone_chave = KP;   -- simula pausa desde 2 meses atrás
  r := t2('assinantes_importar', jsonb_build_object('linhas', jsonb_build_array(
        jsonb_build_object('nome','Pausado Teste','telefone','11900000097','plano','Clube Teste'))));
  perform chk('lista reativa quem estava pausado', (r->>'ok')::boolean and (r->>'atualizados')::int = 1
        and (select status = 'ativo' and pausado_desde is null from ag_assinantes where barbearia_id = B and telefone_chave = KP), r);
  r := t2('cobrancas', per || jsonb_build_object('busca','Pausado Teste'));
  perform chk('lista: o tempo pausado vira "pulado", não vencido', (r->'contagem'->>'vencidas')::int = 1
        and (r->'contagem'->>'canceladas')::int = 2 and (r->'contagem'->>'a_receber')::int = 1, r->'contagem');
  r := t2('cobranca_salvar', jsonb_build_object('chave',KP,'competencia',m0,'valor',90,'vencimento',m0));
  perform chk('edita a cobrança antiga (fica gravada em aberto)', (r->>'ok')::boolean, r);
  r := t2('assinante_remover', jsonb_build_object('chave',KP));
  r := t2('assinante_salvar', x || jsonb_build_object('novo',true,'status','ativo','desde',h));
  perform chk('excluído pode ser cadastrado de novo', (r->>'ok')::boolean
        and (select desde = h and not importado and not excluido from ag_assinantes where barbearia_id = B and telefone_chave = KP), r);
  r := t2('cobrancas', per || jsonb_build_object('busca','Pausado Teste'));
  perform chk('cadastro novo: a cobrança aberta do contrato antigo não aparece', (r->'contagem'->>'vencidas')::int = 0
        and (r->'contagem'->>'novos')::int = 1 and (r->'contagem'->>'a_receber')::int = 1, r->'contagem');

  -- 11) uso do clube e ficha do assinante
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, is_clube, status, origem)
  values (B, br, 'Externo Teste', '11900000092', KE, h - 10, '09:00', '09:45', 45, true, 'concluido', 'painel') returning id into g1;
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, is_clube, status, origem)
  values (B, br, 'Externo Teste', '11900000092', KE, h - 3, '10:00', '10:45', 45, true, 'confirmado', 'site') returning id into g2;
  insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, is_clube)
  values (g1, sv, 'Cabelo Clube', 45, 0, true), (g2, sv, 'Cabelo Clube', 45, 0, true);
  insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome) values (B, h - 1, 150, KE, 'Pix');
  select coalesce(sum(valor), 0) into v from ag_clube_receb where barbearia_id = B and data between h - 20 and h;
  r := t2('clube_resumo', jsonb_build_object('de',h - 20,'ate',h));
  perform chk('uso: horas, atendimentos, clientes e retorno', (r->'uso'->>'minutos')::int = 90 and (r->'uso'->>'atendimentos')::int = 2
        and (r->'uso'->>'clientes')::int = 1 and (r->'uso'->>'retorno_dias')::numeric = 7 and (r->'uso'->>'frequencia')::numeric = 2, r->'uso');
  perform chk('uso: valor-hora = recebido ÷ horas', (r->'uso'->>'recebido')::numeric = v and (r->'uso'->>'valor_hora')::numeric = round(v / 1.5, 2), r->'uso');
  perform chk('uso: serviços do clube usados', r->'servicos'->0->>'nome' = 'Cabelo Clube' and (r->'servicos'->0->>'qtd')::int = 2, r->'servicos');
  r := t2('assinante', jsonb_build_object('chave',KE,'de',h - 20,'ate',h));
  perform chk('ficha: contrato e uso do período', (r->>'ok')::boolean and r->'assinante'->>'cobranca' = 'agenda_servico'
        and (r->'uso'->>'atendimentos')::int = 2 and (r->'uso'->>'minutos')::int = 90 and (r->'uso'->>'recebido')::numeric = 150
        and (r->'uso'->>'valor_hora')::numeric = 100 and (r->'uso'->>'retorno_dias')::numeric = 7, r->'uso');
  perform chk('ficha: atendimentos e cobranças', jsonb_array_length(r->'atendimentos') = 2 and r->'atendimentos'->0->>'servicos' = 'Cabelo Clube'
        and jsonb_array_length(r->'cobrancas') >= 2 and (r->'assinante'->>'cobrancas_feitas')::int >= 1, r);
  r := t2('assinante', jsonb_build_object('chave','1100000000'));
  perform chk('ficha: assinante que não existe', r->>'motivo' = 'assinante', r);

  -- 12) regras gerais
  r := t2('clube_resumo', jsonb_build_object('de',h,'ate',h - 1));
  perform chk('período invertido é recusado', r->>'motivo' = 'periodo', r);
  r := ag_adm(B, 'errada', 'clube_resumo', '{}');
  perform chk('resumo pede a senha', r->>'motivo' = 'senha', r);
  r := ag_adm(B, 'errada', 'cobranca_pagar', jsonb_build_object('chave',KN,'competencia',m0));
  perform chk('pagar pede a senha (e não grava)', r->>'motivo' = 'senha'
        and not exists(select 1 from ag_cobrancas where barbearia_id = B and assinante_chave = KN and competencia = m0 and status = 'paga'), r);
  perform chk('Demôi não vê as cobranças da outra barbearia', not exists(select 1 from ag_cob_ciclos('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', m0, fm) c
        where c.chave in (KE, KN)), null);
end $$;

-- 13) segurança
select chk('público não lê a tabela de cobranças', not has_table_privilege('anon','ag_cobrancas','select')
  and not has_table_privilege('authenticated','ag_cobrancas','select'));
select chk('RLS ligado na tabela de cobranças', (select relrowsecurity from pg_class where relname = 'ag_cobrancas'));
select chk('público não chama as funções internas do clube', not has_function_privilege('anon','ag_x_clube_resumo(uuid,jsonb)','execute')
  and not has_function_privilege('anon','ag_x_cobranca_pagar(uuid,jsonb)','execute')
  and not has_function_privilege('authenticated','ag_cob_ciclos(uuid,date,date,text)','execute')
  and not has_function_privilege('anon','ag_cob_achar(uuid,jsonb)','execute')
  and not has_function_privilege('anon','ag_x_assinante(uuid,jsonb)','execute'));
select chk('nenhuma função interna ag_x_ liberada para o público', not exists(
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and (p.proname like 'ag\_x\_%' or p.proname like 'ag\_cob\_%')
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))));
select chk('público continua chamando o site e o painel', has_function_privilege('anon','ag_adm(uuid,text,text,jsonb)','execute')
  and has_function_privilege('anon','ag_agendar(uuid,uuid,date,time,text,text,uuid,uuid)','execute'));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
