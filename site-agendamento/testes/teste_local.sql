\set QUIET on
create or replace function tt(acao text, d jsonb default '{}') returns jsonb language sql as
$$ select ag_adm('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid, 'TROQUE-ESTA-SENHA', acao, d) $$;
create temp table res(n serial, ok boolean, label text, info text);
create or replace function chk(label text, cond boolean, info jsonb default null) returns void language sql as
$$ insert into res(ok,label,info) values (coalesce(cond,false), label, left(info::text, 400)) $$;
alter function chk(text,boolean,jsonb) security definer;
grant execute on function chk(text,boolean,jsonb) to anon;

do $$
declare
  B uuid := '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
  caique uuid; davi uuid; corte uuid; sobr uuid; barba uuid; cabclube uuid; barbaclube uuid; cbclube uuid; combo uuid;
  pix uuid; cred uuid; din uuid;
  r jsonb; a1 uuid; a2 uuid; aclube uuid; rec_id uuid; prod uuid; novo uuid; bloq uuid; fila uuid; ref uuid;
  d1 date := '2026-12-16'; d2 date := '2026-12-17'; d3 date := '2026-12-18';
  n int; x numeric;
begin
  select id into caique from ag_barbeiros where nome='Caique';
  select id into davi from ag_barbeiros where nome='Davi';
  select id into corte from ag_servicos where nome='Corte de cabelo';
  select id into sobr from ag_servicos where nome='Sobrancelha';
  select id into barba from ag_servicos where nome='Barba';
  select id into combo from ag_servicos where nome='Cabelo + Barba';
  select id into cabclube from ag_servicos where nome='Cabelo Clube';
  select id into barbaclube from ag_servicos where nome='Barba Clube';
  select id into cbclube from ag_servicos where nome='Cabelo + Barba Clube';
  select id into pix from ag_formas_pagamento where nome='Pix';
  select id into cred from ag_formas_pagamento where nome='Cartão Crédito';
  select id into din from ag_formas_pagamento where nome='Dinheiro';

  -- senha
  r := ag_adm(B,'errada','dados','{}'); perform chk('senha errada', r->>'motivo'='senha', r);
  r := tt('xyz'); perform chk('acao desconhecida', r->>'motivo'='acao', r);
  -- dados
  r := tt('dados');
  perform chk('dados', (r->>'ok')::boolean and jsonb_array_length(r->'barbeiros')=8 and jsonb_array_length(r->'servicos')=10
     and jsonb_array_length(r->'formas')=4 and jsonb_array_length(r->'planos')=4 and jsonb_array_length(r->'templates')=6,
     jsonb_build_object('b',jsonb_array_length(r->'barbeiros'),'s',jsonb_array_length(r->'servicos'),'hor',r->'barbeiros'->0->'horarios'->0));
  r := tt('metrics'); perform chk('metrics', (r->>'ok')::boolean, r);

  -- agendar simples (corte+sobrancelha = 55min)
  r := tt('agendar', jsonb_build_object('barbeiro_id',caique,'data',d1,'inicio','09:00','servicos',jsonb_build_array(corte,sobr),
          'cliente_nome','Teste Um','cliente_telefone','(35) 99999-0001'));
  a1 := (r->'criados'->0->>'id')::uuid;
  perform chk('agendar simples', (r->>'ok')::boolean and a1 is not null, r);
  perform chk('agendar fim 09:55', (select fim from ag_agendamentos where id=a1)='09:55', null);
  perform chk('agendar cliente criado', exists(select 1 from ag_clientes where chave=ag_chave('35999990001')), null);
  r := tt('agendar', jsonb_build_object('barbeiro_id',caique,'data',d1,'inicio','09:30','servicos',jsonb_build_array(corte),
          'cliente_nome','Teste Dois','cliente_telefone','35999990002'));
  perform chk('choque -> ocupado', r->>'motivo'='ocupado' and not (r->>'ok')::boolean, r);
  r := tt('agendar', jsonb_build_object('barbeiro_id',caique,'data',d1,'inicio','09:00','servicos',jsonb_build_array(corte),
          'cliente_nome','Teste Dois','cliente_telefone','35999990002','encaixe',true));
  perform chk('encaixe mesmo inicio -> ocupado (indice)', r->>'motivo'='ocupado', r);
  r := tt('agendar', jsonb_build_object('barbeiro_id',caique,'data',d1,'inicio','09:30','servicos',jsonb_build_array(corte),
          'cliente_nome','Teste Dois','cliente_telefone','35999990002','encaixe',true));
  a2 := (r->'criados'->0->>'id')::uuid;
  perform chk('encaixe 09:30 ok', (r->>'ok')::boolean, r);
  r := tt('agendar', jsonb_build_object('barbeiro_id',caique,'data',d1,'inicio','12:15','servicos',jsonb_build_array(corte),
          'cliente_nome','Teste Dois','cliente_telefone','35999990002'));
  perform chk('almoço -> fora_horario', r->>'motivo'='fora_horario', r);
  r := tt('agendar', jsonb_build_object('barbeiro_id',caique,'data',d1,'inicio','18:30','servicos',jsonb_build_array(corte),
          'cliente_nome','Teste Dois','cliente_telefone','35999990002'));
  perform chk('passa das 19h -> fora_expediente', r->>'motivo'='fora_expediente', r);
  r := tt('agendar', jsonb_build_object('barbeiro_id',caique,'data',d1,'inicio','10:00','servicos','[]'::jsonb,
          'cliente_nome','Teste Dois','cliente_telefone','35999990002'));
  perform chk('sem servico', r->>'motivo'='servico', r);
  r := tt('agendar', jsonb_build_object('barbeiro_id',caique,'data',d1,'inicio','10:00','servicos',jsonb_build_array(corte),
          'cliente_nome','Teste Dois','cliente_telefone','3599'));
  perform chk('telefone invalido', r->>'motivo'='telefone_invalido', r);

  -- clube
  r := tt('agendar', jsonb_build_object('barbeiro_id',davi,'data',d1,'inicio','10:00','servicos',jsonb_build_array(cabclube),
          'cliente_nome','Avulso','cliente_telefone','35999990003'));
  perform chk('clube sem plano', r->>'motivo'='sem_plano', r);
  r := tt('agendar', jsonb_build_object('barbeiro_id',davi,'data',d1,'inicio','10:00','servicos',jsonb_build_array(barbaclube),
          'cliente_nome','','cliente_telefone','35900000002'));
  perform chk('clube fora do plano', r->>'motivo'='plano', r);
  r := tt('agendar', jsonb_build_object('barbeiro_id',davi,'data',d1,'inicio','10:00','servicos',jsonb_build_array(cbclube, sobr),
          'cliente_nome','','cliente_telefone','35900000001'));
  aclube := (r->'criados'->0->>'id')::uuid;
  perform chk('clube ok (usa nome do assinante)', (r->>'ok')::boolean and (select cliente_nome from ag_agendamentos where id=aclube)='Cliente Teste 1', r);
  perform chk('clube item is_clube preço 0', (select bool_and(is_clube) and sum(preco)=0 from ag_agendamento_servicos where agendamento_id=aclube and servico_id=cbclube), null);
  r := tt('agendar', jsonb_build_object('barbeiro_id',davi,'data',d2,'inicio','10:00','servicos',jsonb_build_array(cabclube),
          'cliente_telefone','35900000001'));
  perform chk('clube 2o ok', (r->>'ok')::boolean, r);
  r := tt('agendar', jsonb_build_object('barbeiro_id',davi,'data',d3,'inicio','10:00','servicos',jsonb_build_array(cabclube),
          'cliente_telefone','35900000001'));
  perform chk('clube 3o -> limite', r->>'motivo'='limite_clube', r);
  r := tt('agendar', jsonb_build_object('barbeiro_id',davi,'data',d3,'inicio','10:00','servicos',jsonb_build_array(cabclube),
          'cliente_telefone','35900000001','forcar',true));
  perform chk('clube 3o forçado ok', (r->>'ok')::boolean, r);

  -- recorrência
  r := tt('agendar', jsonb_build_object('barbeiro_id',caique,'data',d2,'inicio','15:00','servicos',jsonb_build_array(barba),
          'cliente_nome','Recorrente','cliente_telefone','35999990004','repetir_semanas',1,'repetir_vezes',3));
  perform chk('recorrente 3x', (r->>'ok')::boolean and jsonb_array_length(r->'criados')=3, r);
  rec_id := (r->'criados'->1->>'id')::uuid;
  r := tt('status', jsonb_build_object('id',rec_id,'status','cancelado','serie',true));
  perform chk('cancelar série a partir do 2o', (r->>'alterados')::int=2, r);

  -- dia
  r := tt('dia', jsonb_build_object('data',d1));
  perform chk('dia', (r->>'ok')::boolean and jsonb_array_length(r->'agendamentos')=3, jsonb_build_object('n',jsonb_array_length(r->'agendamentos'),'resumo',r->'resumo','a0',r->'agendamentos'->0));

  -- bloqueios
  r := tt('bloquear', jsonb_build_object('data',d1,'inicio','11:00','fim','12:00','motivo','Reunião'));
  perform chk('bloquear todos', (r->>'criados')::int=1, r);
  r := tt('bloquear', jsonb_build_object('barbeiro_id',caique,'data',d1,'data_fim',d1+13,'inicio','09:00','fim','09:30','dias_semana',jsonb_build_array(3)));
  perform chk('bloquear quartas 2 semanas (1 conflito)', (r->>'criados')::int=2 and (r->>'conflitos')::int=1, r);
  r := tt('remarcar', jsonb_build_object('id',a1,'inicio','11:00'));
  perform chk('remarcar p/ bloqueio -> bloqueado', r->>'motivo'='bloqueado', r);
  r := tt('remarcar', jsonb_build_object('id',a1,'inicio','11:15'));
  perform chk('remarcar passa do almoço -> fora_horario', r->>'motivo'='fora_horario', r);
  r := tt('remarcar', jsonb_build_object('id',a1,'inicio','13:30'));
  perform chk('remarcar 13:30 ok', (r->>'ok')::boolean and (select fim from ag_agendamentos where id=a1)='14:25', r);
  r := tt('remarcar', jsonb_build_object('id',a1,'barbeiro_id',davi,'data',d2,'inicio','10:00'));
  perform chk('remarcar p/ horário ocupado de outro -> ocupado', r->>'motivo'='ocupado', r);
  r := tt('bloqueios', jsonb_build_object('de',d1,'ate',d1+30));
  perform chk('listar bloqueios', jsonb_array_length(r->'itens')=3, r);
  bloq := (r->'itens'->0->>'id')::uuid;
  r := tt('desbloquear', jsonb_build_object('id',bloq)); perform chk('desbloquear', (r->>'ok')::boolean, r);

  -- produto
  r := tt('produto_salvar', jsonb_build_object('nome','Pomada','preco',30,'estoque',10));
  prod := (r->>'id')::uuid; perform chk('produto novo', prod is not null, r);

  -- finalizar com pagamento errado -> nada muda
  r := tt('finalizar', jsonb_build_object('id',a1,'servicos',jsonb_build_array(jsonb_build_object('servico_id',corte),jsonb_build_object('servico_id',sobr)),
          'produtos',jsonb_build_array(jsonb_build_object('produto_id',prod,'qtd',1)),'desconto',5,
          'pagamentos',jsonb_build_array(jsonb_build_object('forma_id',pix,'valor',30))));
  perform chk('finalizar pagamento diferente', r->>'motivo'='pagamento_diferente', r);
  perform chk('rollback: estoque 10 e status confirmado', (select estoque from ag_produtos where id=prod)=10
          and (select status from ag_agendamentos where id=a1)='confirmado'
          and not exists(select 1 from ag_pagamentos where agendamento_id=a1), null);
  -- finalizar certo: 40+10+30-5 = 75
  r := tt('finalizar', jsonb_build_object('id',a1,'servicos',jsonb_build_array(jsonb_build_object('servico_id',corte),jsonb_build_object('servico_id',sobr)),
          'produtos',jsonb_build_array(jsonb_build_object('produto_id',prod,'qtd',1)),'desconto',5,
          'pagamentos',jsonb_build_array(jsonb_build_object('forma_id',pix,'valor',30),jsonb_build_object('forma_id',cred,'valor',45))));
  perform chk('finalizar ok total 75', (r->>'ok')::boolean and (r->>'total')::numeric=75, r);
  perform chk('comissão corte 18.75', (select comissao_valor from ag_agendamento_servicos where agendamento_id=a1 and servico_id=corte)=18.75,
          (select jsonb_agg(jsonb_build_object('n',nome,'vf',valor_final,'c',comissao_valor)) from ag_agendamento_servicos where agendamento_id=a1));
  perform chk('comissão produto 5.63 e estoque 9', (select comissao_valor from ag_vendas_produtos where agendamento_id=a1)=5.63
          and (select estoque from ag_produtos where id=prod)=9, (select jsonb_agg(to_jsonb(v)) from ag_vendas_produtos v where agendamento_id=a1));
  perform chk('taxa crédito 1.13', (select sum(taxa_valor) from ag_pagamentos where agendamento_id=a1)=1.13, null);
  r := tt('status', jsonb_build_object('id',a1,'status','cancelado'));
  perform chk('não cancela concluído', r->>'motivo'='concluido', r);
  r := tt('desfazer', jsonb_build_object('id',a1));
  perform chk('desfazer', (r->>'ok')::boolean and (select status from ag_agendamentos where id=a1)='confirmado'
          and (select estoque from ag_produtos where id=prod)=10 and not exists(select 1 from ag_pagamentos where agendamento_id=a1), r);
  -- finaliza de novo só o corte, dinheiro
  r := tt('finalizar', jsonb_build_object('id',a1,'servicos',jsonb_build_array(jsonb_build_object('servico_id',corte)),
          'pagamentos',jsonb_build_array(jsonb_build_object('forma_id',din,'valor',40))));
  perform chk('finalizar 2 (dinheiro 40)', (r->>'ok')::boolean, r);
  -- clube concluído (pra horas de clube)
  r := tt('finalizar', jsonb_build_object('id',aclube,'pagamentos','[]'::jsonb));
  perform chk('finalizar clube sem pagamento (adicional cobra 10!)', r->>'motivo'='pagamento_diferente', r);
  r := tt('finalizar', jsonb_build_object('id',aclube,'pagamentos',jsonb_build_array(jsonb_build_object('forma_id',pix,'valor',10))));
  perform chk('finalizar clube + adicional pix 10', (r->>'ok')::boolean, r);

  -- status faltou / reativar
  r := tt('status', jsonb_build_object('id',a2,'status','nao_compareceu')); perform chk('faltou', (r->>'ok')::boolean, r);
  r := tt('status', jsonb_build_object('id',a2,'status','confirmado')); perform chk('reativar encaixe', (r->>'ok')::boolean, r);

  -- funcionamento
  r := tt('horarios_salvar', jsonb_build_object('barbeiro_id',davi,'horarios',jsonb_build_array(
          jsonb_build_object('dow',1,'inicio','09:00','fim','12:00'),jsonb_build_object('dow',1,'inicio','11:00','fim','18:00'))));
  perform chk('horario sobreposto', r->>'motivo'='horario_sobreposto', r);
  r := tt('horarios_salvar', jsonb_build_object('barbeiro_id',davi,'replicar',jsonb_build_array(caique),'horarios',jsonb_build_array(
          jsonb_build_object('dow',1,'inicio','09:00','fim','12:00'),jsonb_build_object('dow',1,'inicio','13:00','fim','18:00'),
          jsonb_build_object('dow',3,'inicio','08:30','fim','19:00'),jsonb_build_object('dow',4,'inicio','08:30','fim','19:00'),
          jsonb_build_object('dow',5,'inicio','08:30','fim','19:00'))));
  perform chk('horarios + replicar', (r->>'barbeiros')::int=2 and (select count(*) from ag_horarios where barbeiro_id=caique)=5, r);

  -- profissional novo + overrides
  r := tt('barbeiro_salvar', jsonb_build_object('nome','Carlos Dono','apelido','Carlos','comissao_servico',100,'comissao_produto',100,'comissao_clube',100,'site',false));
  novo := (r->>'id')::uuid;
  perform chk('barbeiro novo copia horario', novo is not null and (select count(*) from ag_horarios where barbeiro_id=novo)>0, r);
  r := tt('barbeiro_salvar', jsonb_build_object('id',novo,'nome','Carlos Dono','servicos',jsonb_build_array(
          jsonb_build_object('servico_id',barba,'faz',false),jsonb_build_object('servico_id',corte,'faz',true,'duracao_min',30,'preco',50))));
  perform chk('overrides', ag_dur(novo,corte)=30 and ag_preco(novo,corte)=50 and not ag_faz(novo,barba), r);
  r := tt('barbeiro_salvar', jsonb_build_object('id',novo,'nome','Carlos Dono','servicos',jsonb_build_array(jsonb_build_object('servico_id',corte,'faz',true))));
  perform chk('override removido volta ao padrão', ag_dur(novo,corte)=45, r);

  -- serviços / formas / templates / planos / config
  r := tt('servico_salvar', jsonb_build_object('nome','Teste Tipo','is_clube',true,'is_adicional',true)); perform chk('tipo inválido', r->>'motivo'='tipo', r);
  r := tt('servico_salvar', jsonb_build_object('nome','Selagem','duracao_min',45,'preco',70,'comissao_pct',40)); perform chk('serviço novo', (r->>'ok')::boolean, r);
  r := tt('forma_salvar', jsonb_build_object('id',cred,'nome','Cartão Crédito','taxa_pct',3.1)); perform chk('forma taxa', (select taxa_pct from ag_formas_pagamento where id=cred)=3.1, r);
  r := tt('template_salvar', jsonb_build_object('nome','Aniversário','texto','Feliz aniversário {primeiro_nome}!')); perform chk('template novo', (r->>'ok')::boolean, r);
  r := tt('plano_salvar', jsonb_build_object('id',(select id from ag_planos where nome='Cabelo (ilimitado)'),'nome','Cabelo Ilimitado','preco',89.9,'servicos',jsonb_build_array(cabclube,corte)));
  perform chk('plano salvo (só serviços do clube) + sync nome', (select cardinality(servicos) from ag_planos where nome='Cabelo Ilimitado')=1
          and (select plano from ag_assinantes where telefone_chave=ag_chave('35900000002'))='Cabelo Ilimitado', r);
  r := tt('config_salvar', jsonb_build_object('dias_a_frente',30,'comissao_desconta_taxa',true,'fila_limite_dia',2,'clube_limite',2));
  perform chk('config', (select dias_a_frente from ag_config)=30, r);

  -- fila
  r := to_jsonb(ag_entrar_fila(B, null, d1, 'Fila Um', '35999990005', corte)::text); perform chk('fila pública', r::text like '%ok%', r);
  r := tt('fila_add', jsonb_build_object('cliente_nome','Fila Dois','cliente_telefone','35999990006','data',d2,'servico_id',combo,'horario','manha'));
  perform chk('fila_add', (r->>'ok')::boolean, r);
  r := tt('fila_add', jsonb_build_object('cliente_nome','Fila Tres','cliente_telefone','35999990007','horario','meia-noite'));
  perform chk('fila_add recusa horário inválido', r->>'motivo'='horario', r);
  r := tt('fila'); fila := (r->'itens'->0->>'id')::uuid; perform chk('fila lista 2', jsonb_array_length(r->'itens')=2, r);
  perform chk('fila lista mostra o horário desejado', exists(select 1 from jsonb_array_elements(r->'itens') e
     where e->>'cliente_nome'='Fila Dois' and e->>'horario' like 'Manhã%' and e->>'hora_ate'='12:00' and e->>'hora_de' is null), r);
  r := tt('fila_status', jsonb_build_object('id',fila,'status','resolvido')); perform chk('fila resolvido', (r->>'ok')::boolean, r);
  r := tt('fila'); perform chk('fila 1 aberta', jsonb_array_length(r->'itens')=1, r);
  r := tt('fila', '{"todos":true}'); perform chk('fila todos 2', jsonb_array_length(r->'itens')=2, r);

  -- clientes
  r := tt('clientes', '{"busca":"teste"}'); perform chk('busca nome', jsonb_array_length(r->'itens')>=2, r);
  r := tt('clientes', '{"busca":"99990001"}'); perform chk('busca telefone', jsonb_array_length(r->'itens')=1, r);
  r := tt('cliente', jsonb_build_object('chave',ag_chave('35999990001'))); perform chk('cliente detalhe', (r->>'ok')::boolean and jsonb_array_length(r->'historico')=1 and (r->>'gasto')::numeric=40, r);
  r := tt('cliente_salvar', jsonb_build_object('chave',ag_chave('35999990001'),'nome','Teste Um Editado','telefone','(35) 98888-0001'));
  perform chk('cliente troca telefone leva histórico', (r->>'ok')::boolean and (select cliente_chave from ag_agendamentos where id=a1)=ag_chave('35988880001'), r);

  -- assinantes
  r := tt('assinante_salvar', jsonb_build_object('nome','Novo Assinante','telefone','35977770001','plano_id',(select id from ag_planos where nome like 'Barba%'),'dia_vencimento',10));
  perform chk('assinante novo', (r->>'ok')::boolean, r);
  r := tt('assinantes'); perform chk('assinantes lista 3', jsonb_array_length(r->'itens')=3 and (r->'resumo'->>'ativos')::int=3, r->'resumo');
  r := tt('assinante_remover', jsonb_build_object('chave',ag_chave('35977770001'))); perform chk('remover', (r->>'ok')::boolean, r);
  r := tt('assinantes_importar', jsonb_build_object('desativar_ausentes',true,'linhas',jsonb_build_array(
         jsonb_build_object('nome','Cliente Teste 1','telefone','35900000001','plano','CABELO + BARBA CLUBE'),
         jsonb_build_object('nome','Importado','telefone','(35) 96666-0001','plano','BARBA CLUBE','valor',84.9),
         jsonb_build_object('nome','Ruim','telefone','123'))));
  perform chk('importar', (r->>'inseridos')::int=1 and (r->>'atualizados')::int=1 and jsonb_array_length(r->'invalidos')=1 and (r->>'desativados')::int=1, r);
  perform chk('importado com plano barba', (select p.nome from ag_assinantes a join ag_planos p on p.id=a.plano_id where a.telefone_chave=ag_chave('35966660001')) like 'Barba%', null);

  -- clube recebido + relatório
  r := tt('clube_receb_salvar', jsonb_build_object('data',d1,'valor',1000,'descricao','Total do mês')); perform chk('clube receb', (r->>'ok')::boolean, r);
  r := tt('clube_receb', jsonb_build_object('de','2026-12-01','ate','2026-12-31')); perform chk('clube receb lista', (r->>'total')::numeric=1000, r);

  -- caixa
  r := tt('caixa_mov', jsonb_build_object('data',d1,'tipo','abertura','valor',100)); perform chk('abertura', (r->>'ok')::boolean, r);
  r := tt('caixa_mov', jsonb_build_object('data',d1,'tipo','saida','valor',20,'descricao','Café')); perform chk('saida', (r->>'ok')::boolean, r);
  r := tt('venda', jsonb_build_object('data',d1,'barbeiro_id',caique,'produtos',jsonb_build_array(jsonb_build_object('produto_id',prod,'qtd',2)),
          'pagamentos',jsonb_build_array(jsonb_build_object('forma_id',din,'valor',60))));
  ref := (r->>'venda_ref')::uuid; perform chk('venda balcão', (r->>'ok')::boolean and (select estoque from ag_produtos where id=prod)=8, r);
  r := tt('caixa', jsonb_build_object('data',d1));
  perform chk('caixa dinheiro esperado 180', (r->>'dinheiro_esperado')::numeric=180, jsonb_build_object('esp',r->'dinheiro_esperado','pf',r->'por_forma','pg',jsonb_array_length(r->'pagamentos')));
  r := tt('caixa_fechar', jsonb_build_object('data',d1,'contado',175)); perform chk('fechar caixa dif -5', (r->>'diferenca')::numeric=-5, r);
  r := tt('venda_desfazer', jsonb_build_object('venda_ref',ref)); perform chk('venda desfeita', (r->>'ok')::boolean and (select estoque from ag_produtos where id=prod)=10, r);
  r := tt('venda', jsonb_build_object('data',d1,'barbeiro_id',caique,'produtos',jsonb_build_array(jsonb_build_object('produto_id',prod,'qtd',1)),
          'pagamentos',jsonb_build_array(jsonb_build_object('forma_id',cred,'valor',30))));
  perform chk('venda 2 (crédito)', (r->>'ok')::boolean, r);

  r := tt('relatorio', jsonb_build_object('de','2026-12-01','ate','2026-12-31'));
  perform chk('relatorio ok', (r->>'ok')::boolean, jsonb_build_object('bruto',r->'bruto','serv',r->'servicos','prod',r->'produtos','clube',r->'clube','taxas',r->'taxas','com',r->'comissoes','casa',r->'casa'));
  perform chk('relatorio barbeiros', jsonb_array_length(r->'barbeiros')>=8, r->'barbeiros'->0);
  perform chk('relatorio formas/top/contagem', r ? 'formas' and r ? 'top_servicos' and r ? 'contagem', jsonb_build_object('f',r->'formas','c',r->'contagem'));
  raise notice 'RELATORIO %', jsonb_build_object('bruto',r->'bruto','serv',r->'servicos','prod',r->'produtos','clube',r->'clube','taxas',r->'taxas','com',r->'comissoes','casa',r->'casa',
     'barbs',(select jsonb_agg(jsonb_build_object('n',e->'nome','cs',e->'comissao_servicos','cp',e->'comissao_produtos','h',e->'horas_clube','cc',e->'comissao_clube','t',e->'total_comissao')) from jsonb_array_elements(r->'barbeiros') e where (e->>'total_comissao')::numeric>0));
  r := tt('relatorio', jsonb_build_object('de','2026-12-01','ate','2026-12-31','clube_recebido',2000));
  perform chk('relatorio override clube', (r->'clube'->>'usado')::numeric=2000, r->'clube');
end $$;

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
