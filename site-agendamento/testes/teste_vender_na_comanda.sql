\set QUIET on
-- ===== 058: vender assinatura pela comanda =====
-- Clientes de mentira 35 99999-0886 a 0889. Valores inventados. Nada sai daqui.
truncate res;
create temp table zvcr(k text primary key, v jsonb);
create or replace function zvcb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create temp table zvcp as select row_number() over (order by ordem, nome) n, id from ag_barbeiros where barbearia_id = zvcb() and ativo order by ordem, nome limit 2;
create or replace function zvcid(p int) returns uuid language sql as $$ select id from zvcp where n = p $$;
create or replace function zvcs(p text) returns uuid language sql as $$ select id from ag_servicos where barbearia_id = zvcb() and nome = 'Teste Vc ' || p $$;
create or replace function zvcpl(p text) returns uuid language sql as $$ select id from ag_planos where barbearia_id = zvcb() and nome = 'Teste Vc Plano ' || p $$;
create or replace function zvcf() returns uuid language sql as $$ select id from ag_formas_pagamento where barbearia_id = zvcb() and nome = 'Teste Vc Cartao' $$;
create or replace function zvcv(p text) returns jsonb language sql as $$ select v from zvcr where k = p $$;
create temp table zvc0 as select (select count(*) from ag_agendamentos) ag, (select count(*) from ag_assinantes) ass, (select count(*) from ag_clube_receb) rc,
  (select count(*) from ag_cobrancas) cb, (select count(*) from ag_wa_saida) wa, (select count(*) from ag_plano_vendas) pv, (select count(*) from ag_clientes) cl;
insert into ag_servicos(barbearia_id, nome, preco, duracao_min, is_clube, is_adicional, ativo, desconto_clube) values
  (zvcb(), 'Teste Vc Corte', 40, 30, false, false, true, 0), (zvcb(), 'Teste Vc Pezinho', 20, 10, false, true, true, 10),
  (zvcb(), 'Teste Vc Clube Cabelo', 0, 30, true, false, true, 0), (zvcb(), 'Teste Vc Clube Barba', 0, 60, true, false, true, 0);
insert into ag_planos(barbearia_id, nome, preco, servicos, visivel, ativo, ordem) values
  (zvcb(), 'Teste Vc Plano C', 70, array[zvcs('Clube Cabelo')], 'site', true, 990), (zvcb(), 'Teste Vc Plano B', 90, array[zvcs('Clube Barba')], 'site', true, 991),
  (zvcb(), 'Teste Vc Plano Velho', 50, array[zvcs('Clube Cabelo')], 'site', false, 992);
insert into ag_formas_pagamento(barbearia_id, nome, taxa_pct, ativo, ordem) values (zvcb(), 'Teste Vc Cartao', 2.00, true, 990);
-- comanda de mentira daqui a 40 dias (longe de qualquer outra)
create or replace function zvcag(p_nome text, p_tel text, p_h time, p_status text, p_srv text[]) returns uuid language plpgsql as $$
declare a uuid; s ag_servicos; x text; m int := 0;
begin
  select sum(duracao_min) into m from ag_servicos where id in (select zvcs(y) from unnest(p_srv) y);
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, status, origem)
  values (zvcb(), zvcid(1), p_nome, p_tel, case when p_tel = '' then 'sem:' || gen_random_uuid() else ag_chave(p_tel) end, ag_hoje() + 40, p_h, p_h + make_interval(mins => m), m, p_status, 'painel') returning id into a;
  foreach x in array p_srv loop
    select * into s from ag_servicos where id = zvcs(x);
    insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube)
    values (a, s.id, s.nome, s.duracao_min, s.preco, case when s.is_adicional then 'adicional' else 'principal' end, s.is_clube);
  end loop;
  return a;
end $$;
create temp table zvca as select 'um' k, zvcag('Vc Um', '35999990886', '10:00', 'confirmado', array['Corte', 'Pezinho']) id
  union all select 'dois', zvcag('Vc Dois', '', '11:00', 'confirmado', array['Corte'])
  union all select 'depois', zvcag('Vc Depois', '35999990889', '12:00', 'confirmado', array['Corte'])
  union all select 'tres', zvcag('Vc Tres', '35999990888', '11:30', 'concluido', array['Corte']);
create or replace function zvcq(p text) returns uuid language sql as $$ select id from zvca where k = p $$;
create or replace function zvcvende(p text, p_d jsonb) returns jsonb language sql as $$ select tt('comanda_vender_plano', jsonb_build_object('id', zvcq(p)) || p_d) $$;
create or replace function zvcfoto() returns text language sql as $$ select md5(concat_ws('#', (select string_agg(to_jsonb(a)::text, ',' order by a.id) from ag_agendamentos a where a.id in (select id from zvca)),
  (select string_agg(to_jsonb(i)::text, ',' order by i.id) from ag_agendamento_servicos i where i.agendamento_id in (select id from zvca)),
  (select count(*) from ag_assinantes), (select count(*) from ag_clube_receb), (select count(*) from ag_cobrancas), (select count(*) from ag_plano_vendas))) $$;

create temp table zvcw as select count(*) n from ag_wa_saida;   -- as confirmações dos horários criados acima (se o WhatsApp de mentira estiver ligado)
-- ---------------------------------------------------------------- recusas: nada fica pela metade
insert into zvcr select 'foto', to_jsonb(zvcfoto());
insert into zvcr values
  ('semplano', zvcvende('um', '{}')),
  ('velho', zvcvende('um', jsonb_build_object('plano_id', zvcpl('Velho')))),
  ('zero', zvcvende('um', jsonb_build_object('plano_id', zvcpl('C'), 'valor', '0'))),
  ('valor', zvcvende('um', jsonb_build_object('plano_id', zvcpl('C'), 'valor', '7x'))),
  ('forma', zvcvende('um', jsonb_build_object('plano_id', zvcpl('C'), 'recebeu', true))),
  ('semfone', zvcvende('dois', jsonb_build_object('plano_id', zvcpl('C')))),
  ('fone', zvcvende('dois', jsonb_build_object('plano_id', zvcpl('C'), 'telefone', '99999'))),
  ('vendedor', zvcvende('um', jsonb_build_object('plano_id', zvcpl('C'), 'vendedor_id', gen_random_uuid()))),
  ('fin', zvcvende('tres', jsonb_build_object('plano_id', zvcpl('C'), 'servicos', jsonb_build_array(zvcs('Clube Cabelo'))))),
  ('nada', tt('comanda_vender_plano', jsonb_build_object('id', gen_random_uuid(), 'plano_id', zvcpl('C'))));
select chk('058 recusas: plano, valor, forma, telefone, vendedor, comanda finalizada e comanda que não existe',
  (select string_agg(k || '=' || (v->>'motivo'), ' ' order by k) from zvcr where k <> 'foto')
    = 'fin=status fone=telefone_invalido forma=forma nada=nao_encontrado semfone=telefone_invalido semplano=venda_plano valor=valor_contrato velho=venda_plano vendedor=barbeiro zero=venda_valor',
  (select jsonb_object_agg(k, v) from zvcr where k <> 'foto'));
-- serviço de outro plano: a recusa vem depois do contrato criado, e desfaz tudo
insert into zvcr values ('outro', zvcvende('um', jsonb_build_object('plano_id', zvcpl('C'), 'recebeu', true, 'forma_id', zvcf(), 'vendedor_id', zvcid(2), 'servicos', jsonb_build_array(zvcs('Clube Barba')))));
-- a barba do clube leva 60 min e passa por cima do horário das 12:00, que é de outro cliente
insert into zvcr values ('choca', zvcvende('dois', jsonb_build_object('plano_id', zvcpl('B'), 'telefone', '(35) 99999-0887', 'servicos', jsonb_build_array(zvcs('Clube Barba'), zvcs('Corte')))));
select chk('058 problema no meio (serviço fora do plano, horário ocupado): não sobra contrato, recebimento nem mudança na comanda',
  zvcv('outro')->>'motivo' = 'plano' and zvcv('choca')->>'motivo' in ('ocupado', 'fora_horario') and to_jsonb(zvcfoto()) = zvcv('foto'), jsonb_build_object('outro', zvcv('outro'), 'choca', zvcv('choca'), 'igual', to_jsonb(zvcfoto()) = zvcv('foto')));

-- ---------------------------------------------------------------- venda completa: recebeu agora e usa o plano já
insert into zvcr values ('um', zvcvende('um', jsonb_build_object('plano_id', zvcpl('C'), 'nome', 'Vc Um Completo', 'recebeu', true, 'forma_id', zvcf(), 'vendedor_id', zvcid(2),
  'cobranca', 'manual', 'dia_vencimento', '5', 'servicos', jsonb_build_array(zvcs('Clube Cabelo'), zvcs('Pezinho')))));
select chk('058 venda: contrato ativo no plano, com o preço dele, a cobrança e o dia escolhidos',
  (zvcv('um')->>'ok')::boolean and (zvcv('um')->>'recebido')::numeric = 70 and (zvcv('um')->>'taxa_valor')::numeric = 1.40
  and exists(select 1 from ag_assinantes s where s.telefone_chave = ag_chave('35999990886') and s.status = 'ativo' and not s.excluido and s.plano_id = zvcpl('C')
    and s.valor = 70 and s.cobranca = 'manual' and s.dia_vencimento = 5 and s.desde = ag_hoje() and s.nome = 'Vc Um Completo'), zvcv('um'));
select chk('058 venda: a primeira mensalidade entra como recebida, com a taxa da forma, e quem vendeu fica anotado',
  exists(select 1 from ag_clube_receb r where r.assinante_chave = ag_chave('35999990886') and r.data = ag_hoje() and r.valor = 70 and r.forma_nome = 'Teste Vc Cartao' and r.taxa_valor = 1.40)
  and exists(select 1 from ag_cobrancas c where c.assinante_chave = ag_chave('35999990886') and c.status = 'paga' and c.competencia = ag_mes(ag_hoje()))
  and (select count(*) from ag_plano_vendas v join ag_assinantes s on s.id = v.assinante_id where s.telefone_chave = ag_chave('35999990886') and v.barbeiro_id = zvcid(2) and v.data = ag_hoje()) = 1);
select chk('058 venda: a comanda passa para o plano, o adicional continua com o desconto de membro e o nome da comanda não muda',
  (select a.is_clube and a.cliente_nome = 'Vc Um' and a.duracao_min = 40 from ag_agendamentos a where a.id = zvcq('um'))
  and (select string_agg(i.nome || ' ' || i.preco::numeric(10,2), ', ' order by i.nome) from ag_agendamento_servicos i where i.agendamento_id = zvcq('um')) = 'Teste Vc Clube Cabelo 0.00, Teste Vc Pezinho 18.00'
  and (zvcv('um')->>'com_desconto')::int = 1 and (zvcv('um')->>'total')::numeric = 18,
  (select jsonb_agg(to_jsonb(i)) from ag_agendamento_servicos i where i.agendamento_id = zvcq('um')));
insert into zvcr values ('denovo', zvcvende('um', jsonb_build_object('plano_id', zvcpl('C')))), ('cli', tt('cliente', jsonb_build_object('chave', ag_chave('35999990886'))));
select chk('058 tocar duas vezes não vende duas vezes, e a comanda já mostra a próxima mensalidade do mês que vem',
  zvcv('denovo')->>'motivo' = 'telefone_existe' and (select count(*) from ag_clube_receb r where r.assinante_chave = ag_chave('35999990886')) = 1
  and zvcv('cli')->'plano'->>'nome' = 'Teste Vc Plano C' and (zvcv('cli')->'plano'->'proxima'->>'vencimento')::date = (ag_mes(ag_hoje()) + interval '1 month 4 days')::date, zvcv('cli')->'plano');

-- ---------------------------------------------------------------- comanda sem telefone, paga depois
insert into zvcr values ('dois', zvcvende('dois', jsonb_build_object('plano_id', zvcpl('C'), 'telefone', '(35) 99999-0887', 'valor', '65.50')));
select chk('058 sem telefone na comanda: o número digitado vai para o contrato e para a comanda; sem receber, a mensalidade fica em aberto',
  (zvcv('dois')->>'ok')::boolean and zvcv('dois')->'recebido' is null
  and (select a.cliente_chave = ag_chave('35999990887') and not a.is_clube from ag_agendamentos a where a.id = zvcq('dois'))
  and (select s.valor = 65.5 and s.cobranca = 'agenda_servico' from ag_assinantes s where s.telefone_chave = ag_chave('35999990887'))
  and not exists(select 1 from ag_clube_receb r where r.assinante_chave = ag_chave('35999990887'))
  and (select count(*) from ag_plano_vendas v join ag_assinantes s on s.id = v.assinante_id where s.telefone_chave = ag_chave('35999990887')) = 0, zvcv('dois'));

-- ---------------------------------------------------------------- comanda finalizada: vende sem mexer nela; quem já tinha encerrado volta com contrato novo
select 1 from ag_x_assinante_salvar(zvcb(), jsonb_build_object('nome', 'Vc Tres', 'telefone', '35999990888', 'plano_id', zvcpl('B'), 'valor', '90', 'desde', to_char(ag_hoje() - 90, 'YYYY-MM-DD'), 'dia_vencimento', '1', 'cobranca', 'manual')) \g /dev/null
update ag_assinantes set status = 'cancelado', cancelado_em = ag_hoje() - 20 where telefone_chave = ag_chave('35999990888');
insert into zvcr select 'f3', to_jsonb(a) from ag_agendamentos a where a.id = zvcq('tres');
insert into zvcr values ('tres', zvcvende('tres', jsonb_build_object('plano_id', zvcpl('C'), 'recebeu', true, 'forma_id', zvcf(), 'cobranca', 'manual')));
select chk('058 comanda finalizada: vende, e a comanda fica como estava',
  (zvcv('tres')->>'ok')::boolean and (select to_jsonb(a) from ag_agendamentos a where a.id = zvcq('tres')) = zvcv('f3'), zvcv('tres'));
select chk('058 quem tinha encerrado e ainda estava na lista: contrato novo, sem as mensalidades antigas em aberto',
  (select count(*) from ag_assinantes s where s.telefone_chave = ag_chave('35999990888')) = 1
  and (select s.plano_id = zvcpl('C') and s.desde = ag_hoje() and s.status = 'ativo' and not s.excluido from ag_assinantes s where s.telefone_chave = ag_chave('35999990888'))
  and not exists(select 1 from ag_cob_ciclos(zvcb(), ag_hoje() - 200, ag_hoje(), ag_chave('35999990888')) c where c.status = 'vencida'));

-- ---------------------------------------------------------------- pago online: o atendimento não troca de preço
update ag_agendamentos set credito_usado = 40 where id = zvcq('depois');
insert into zvcr values ('credito', zvcvende('depois', jsonb_build_object('plano_id', zvcpl('C'), 'servicos', jsonb_build_array(zvcs('Clube Cabelo')))));
update ag_agendamentos set credito_usado = 0 where id = zvcq('depois');
insert into ag_pagamentos(barbearia_id, agendamento_id, data, forma_nome, valor, checkout_id) values (zvcb(), zvcq('depois'), ag_hoje(), 'Teste', 40, gen_random_uuid());
insert into zvcr values ('online', zvcvende('depois', jsonb_build_object('plano_id', zvcpl('C'), 'servicos', jsonb_build_array(zvcs('Clube Cabelo')))));
select chk('058 comanda já paga online ou com crédito separado não passa para o plano, e nenhum contrato é criado',
  zvcv('credito')->>'motivo' = 'venda_paga' and zvcv('online')->>'motivo' = 'venda_paga'
  and not exists(select 1 from ag_assinantes s where s.telefone_chave = ag_chave('35999990889')), jsonb_build_object('c', zvcv('credito'), 'o', zvcv('online')));

delete from ag_pagamentos where agendamento_id = zvcq('depois');
insert into zvcr values ('la', zvcvende('depois', jsonb_build_object('plano_id', zvcpl('B'), 'recebeu', true, 'forma_id', zvcf(), 'cobranca', 'agenda_servico')));
select chk('058 cobrada pelo Agenda Serviço e recebida agora: só a primeira entra como paga; as próximas ficam para lá',
  (zvcv('la')->>'ok')::boolean and (select count(*) = 1 and sum(r.valor) = 90 from ag_clube_receb r where r.assinante_chave = ag_chave('35999990889'))
  and (select c.status from ag_cob_ciclos(zvcb(), ag_hoje() + 1, ag_hoje() + 40, ag_chave('35999990889')) c order by c.vencimento limit 1) = 'externa', zvcv('la'));

-- ---------------------------------------------------------------- quem pode
create or replace function zvcpode(p_perms jsonb, p_d jsonb, p_b int default 1) returns boolean language sql as $$
  select ag_adm_permite(zvcb(), jsonb_build_object('papel', 'equipe', 'barbeiro_id', zvcid(p_b), 'perms', p_perms), 'comanda_vender_plano', jsonb_build_object('id', zvcq('um'), 'plano_id', zvcpl('C')) || p_d) $$;
select chk('058 acesso: nasce desligado; "Vender assinatura" vende na própria comanda, pelo preço do plano e em nome dele',
  not (ag_perms_padrao()->>'vender_plano')::boolean and 'vender_plano' = any(ag_perms_lista())
  and not zvcpode('{"agendar":true,"finalizar":true}', '{}') and zvcpode('{"vender_plano":true}', '{}') and zvcpode('{"vender_plano":true}', '{"valor":"70.00"}')
  and not zvcpode('{"vender_plano":true}', '{"valor":"60"}') and not zvcpode('{"vender_plano":true}', '{"valor":"x"}')
  and zvcpode('{"vender_plano":true}', jsonb_build_object('vendedor_id', zvcid(1))) and not zvcpode('{"vender_plano":true}', jsonb_build_object('vendedor_id', zvcid(2)))
  and not zvcpode('{"vender_plano":true}', '{}', 2) and zvcpode('{"vender_plano":true,"agenda_todos":true}', jsonb_build_object('vendedor_id', zvcid(1)), 2));
select chk('058 acesso: quem cuida do Clube também vende, com outro valor e para qualquer vendedor',
  zvcpode('{"clube":true}', jsonb_build_object('valor', '55', 'vendedor_id', zvcid(2))) and not zvcpode('{"clube":true}', '{}', 2));

select chk('058 vender não manda mensagem nenhuma', (select count(*) from ag_wa_saida) = (select n from zvcw), jsonb_build_object('a_mais', (select count(*) from ag_wa_saida) - (select n from zvcw)));

-- ---------------------------------------------------------------- limpeza
delete from ag_wa_saida where ref_id in (select id from zvca);
delete from ag_plano_vendas v using ag_assinantes s where s.id = v.assinante_id and s.telefone_chave in (ag_chave('35999990886'), ag_chave('35999990887'), ag_chave('35999990888'), ag_chave('35999990889'));
delete from ag_cobrancas where assinante_chave in (ag_chave('35999990886'), ag_chave('35999990887'), ag_chave('35999990888'), ag_chave('35999990889'));
delete from ag_clube_receb where assinante_chave in (ag_chave('35999990886'), ag_chave('35999990887'), ag_chave('35999990888'), ag_chave('35999990889'));
delete from ag_assinantes where telefone_chave in (ag_chave('35999990886'), ag_chave('35999990887'), ag_chave('35999990888'), ag_chave('35999990889'));
delete from ag_agendamentos where id in (select id from zvca);
delete from ag_clientes where chave in (ag_chave('35999990886'), ag_chave('35999990887'), ag_chave('35999990888'), ag_chave('35999990889'));
delete from ag_planos where barbearia_id = zvcb() and nome like 'Teste Vc %';
delete from ag_servicos where barbearia_id = zvcb() and nome like 'Teste Vc %';
delete from ag_formas_pagamento where barbearia_id = zvcb() and nome like 'Teste Vc %';
select chk('058 limpeza: nada sobrou',
  (select count(*) from ag_agendamentos) = (select ag from zvc0) and (select count(*) from ag_assinantes) = (select ass from zvc0) and (select count(*) from ag_clube_receb) = (select rc from zvc0)
  and (select count(*) from ag_cobrancas) = (select cb from zvc0) and (select count(*) from ag_wa_saida) = (select wa from zvc0) and (select count(*) from ag_plano_vendas) = (select pv from zvc0)
  and (select count(*) from ag_clientes) = (select cl from zvc0),
  (select jsonb_build_object('ag', (select count(*) from ag_agendamentos) - z.ag, 'ass', (select count(*) from ag_assinantes) - z.ass, 'rc', (select count(*) from ag_clube_receb) - z.rc, 'cb', (select count(*) from ag_cobrancas) - z.cb,
     'wa', (select count(*) from ag_wa_saida) - z.wa, 'pv', (select count(*) from ag_plano_vendas) - z.pv, 'cl', (select count(*) from ag_clientes) - z.cl) from zvc0 z));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
