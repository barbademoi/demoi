\set QUIET on
-- ===== 056: o painel atualiza o BarberMeta sozinho =====
-- Tabelas do BarberMeta de mentira (stub_barbermeta.sql). Clientes de mentira 35 99999-0850 a 0869. Nada sai daqui.
truncate res;
create or replace function bmb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function bmx() returns uuid language sql as $$ select '00000000-0000-4000-8000-0000000000b2'::uuid $$;   -- a outra barbearia
create or replace function bmh(p int default 0) returns date language sql as $$ select ag_hoje() + p $$;
create temp table bmr(k text primary key, v jsonb);
create temp table bmp as select row_number() over (order by a.ordem, a.nome) n, a.id, a.barbeiro_ref ref, coalesce(nullif(a.apelido, ''), a.nome) nome from ag_barbeiros a where a.barbearia_id = bmb() and a.ativo order by a.ordem, a.nome;
create or replace function bmid(p int) returns uuid language sql as $$ select id from bmp where n = p $$;
create or replace function bmref(p int) returns uuid language sql as $$ select ref from bmp where n = p $$;
create or replace function bmmes() returns int language sql as $$ select extract(month from ag_hoje())::int $$;
create or replace function bmano() returns int language sql as $$ select extract(year from ag_hoje())::int $$;
-- foto de tudo o que é do BarberMeta de uma barbearia (e das metas, que nunca mudam)
create or replace function bmfoto(b uuid) returns text language sql as $$
  select md5(concat_ws('#', (select string_agg(to_jsonb(l)::text, ',' order by id) from lancamentos l where barbearia_id = b), (select string_agg(to_jsonb(l)::text, ',' order by id) from lancamentos_diarios l where barbearia_id = b),
   (select string_agg(to_jsonb(l)::text, ',' order by id) from metas l where barbearia_id = b), (select string_agg(to_jsonb(l)::text, ',' order by mes) from bm2_faturamento_partes l where barbearia_id = b),
   (select string_agg(to_jsonb(l)::text, ',' order by id) from bm2_visitas l where barbearia_id = b), (select string_agg(to_jsonb(l)::text, ',' order by id) from bm2_clube l where barbearia_id = b),
   (select string_agg(to_jsonb(l)::text, ',' order by l.id) from controle_diario l join barbeiros y on y.id = l.barbeiro_id where y.barbearia_id = b),
   (select string_agg(to_jsonb(l)::text, ',' order by l.id) from metas_individuais l join metas m on m.id = l.meta_id where m.barbearia_id = b), (select string_agg(to_jsonb(l)::text, ',' order by id) from campanha l where barbearia_id = b),
   (select string_agg(to_jsonb(l)::text, ',' order by id) from meses_fechados l where barbearia_id = b), (select count(*)::text from dias_sem_pontuacao where barbearia_id = b))) $$;
create or replace function bmmetas() returns text language sql as $$ select md5(concat_ws('#', (select string_agg((to_jsonb(m) - 'faturamento_acumulado' - 'numero_atendimentos')::text, ',' order by id) from metas m where barbearia_id = bmb()),
   (select string_agg(to_jsonb(i)::text, ',' order by i.id) from metas_individuais i), (select string_agg(to_jsonb(c)::text, ',' order by id) from campanha c), (select string_agg(to_jsonb(s)::text, ',' order by id) from campanha_servicos s))) $$;
create or replace function bmrel(p_ate date default ag_hoje()) returns jsonb language sql as $$ select ag_x_relatorio(bmb(), jsonb_build_object('de', date_trunc('month', p_ate)::date, 'ate', p_ate)) $$;
-- os números de lá iguais aos do Relatório daqui, um por um
create or replace function bmigual() returns boolean language sql as $$
  select not exists(select 1 from jsonb_array_elements(bmrel()->'barbeiros') e join bmp on bmp.id = (e->>'barbeiro_id')::uuid
      left join lancamentos l on l.barbeiro_id = bmp.ref and l.mes = bmmes() and l.ano = bmano()
     where ((e->>'total_comissao')::numeric > 0 or (e->>'atendimentos')::int > 0)
       and (l.valor_comissao, l.comissao_acumulada, l.valor_faturamento, l.numero_atendimentos) is distinct from ((e->>'total_comissao')::numeric, (e->>'total_comissao')::numeric,
             round((e->>'servicos')::numeric + (e->>'produtos')::numeric + (e->>'fatia_clube')::numeric, 2), (e->>'atendimentos')::int))
     and exists(select 1 from metas m, bmrel() r where m.barbearia_id = bmb() and m.mes = bmmes() and m.ano = bmano() and m.faturamento_acumulado = round((r->>'bruto')::numeric, 2)
           and m.numero_atendimentos = (select sum((e->>'atendimentos')::int) from jsonb_array_elements(r->'barbeiros') e)) $$;
-- comanda finalizada de mentira: itens = {nome, valor, clube}
create or replace function bmcmd(p int, p_nome text, p_tel text, p_dia date, p_h time, p_itens jsonb, p_prod text default null, p_vp numeric default 0) returns uuid language plpgsql as $$
declare a uuid; i jsonb;
begin
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, is_clube, status, origem, concluido_em)
  values (bmb(), bmid(p), p_nome, p_tel, ag_chave(p_tel), p_dia, p_h, p_h + interval '30 min', 30, exists(select 1 from jsonb_array_elements(p_itens) z where (z->>'clube')::boolean), 'concluido', 'painel', now()) returning id into a;
  for i in select * from jsonb_array_elements(p_itens) loop
    insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube, valor_final, comissao_pct, comissao_valor)
    values (a, null, i->>'nome', 30, (i->>'valor')::numeric, 'principal', coalesce((i->>'clube')::boolean, false), (i->>'valor')::numeric, 50, (i->>'valor')::numeric / 2);
  end loop;
  if p_prod is not null then insert into ag_vendas_produtos(barbearia_id, agendamento_id, barbeiro_id, data, nome, qtd, preco_unit, total, valor_final, comissao_pct, comissao_valor)
    values (bmb(), a, bmid(p), p_dia, p_prod, 1, p_vp, p_vp, p_vp, 20, p_vp / 5); end if;
  return a;
end $$;
create or replace function bmpt(p int, p_dia date, p_serv text) returns text language sql as $$ select c.quantidade || ' ' || c.lancado_por from controle_diario c join campanha_servicos s on s.id = c.servico_id
  where c.barbeiro_id = bmref(p) and c.data = p_dia and s.nome = p_serv $$;
create or replace function bmtick() returns int language plpgsql as $$ begin update ag_bm_config set ultimo_em = ultimo_em - interval '10 minutes'; return ag_bm_tick(); end $$;

-- ---------------------------------------------------------------- cenário no BarberMeta
do $$
declare m uuid; m2 uuid; c uuid; c2 uuid; y uuid; e uuid := gen_random_uuid(); x uuid;
begin
  insert into barbearias(id, nome) values (bmx(), 'Outra barbearia de teste');
  insert into barbeiros(barbearia_id, nome) values (bmx(), 'Caique') returning id into y;
  insert into metas(barbearia_id, mes, ano, meta_coletiva, meta_coletiva_bronze, meta_coletiva_prata, premio_coletivo, faturamento_acumulado, numero_atendimentos)
  values (bmb(), bmmes(), bmano(), 9000000, 5000000, 7000000, 'viagem', 10, 1) returning id into m;
  insert into metas(barbearia_id, mes, ano, meta_coletiva, faturamento_acumulado, numero_atendimentos) values (bmx(), bmmes(), bmano(), 500, 77, 7) returning id into m2;
  -- profissional 1: já passou do Bronze antes de ligar; 2: vai chegar no Bronze depois; 3: o BarberMeta já avisou
  insert into metas_individuais(meta_id, barbeiro_id, bronze_comm, prata_comm, ouro_comm, ouro_premio)
  select m, bmref(n::int), z.br, z.pr, z.ou, 'premio' from (values (1, 10, 1000000, 2000000), (2, 100000, 900000, 0), (3, 100000, 0, 0)) z(n, br, pr, ou);
  insert into metas_individuais(meta_id, barbeiro_id, ouro_comm) values (m2, y, 50);
  insert into lancamentos(barbearia_id, barbeiro_id, mes, ano, comissao_acumulada, valor_comissao, valor_faturamento, numero_atendimentos) values
    (bmb(), bmref(1), bmmes(), bmano(), 999999, 999999, 999999, 999), (bmx(), y, bmmes(), bmano(), 123, 123, 456, 5);
  insert into lancamentos_diarios(barbearia_id, barbeiro_id, data, valor) values (bmb(), bmref(1), bmh(-5), 111), (bmx(), y, bmh(), 123);
  insert into campanha(barbearia_id, mes, ano) values (bmb(), bmmes(), bmano()) returning id into c;
  insert into campanha(barbearia_id, mes, ano) values (bmx(), bmmes(), bmano()) returning id into c2;
  insert into campanha_servicos(campanha_id, nome, pontos, conta_como_assinatura) select k, n, 10, n = 'Assinatura vendida' from unnest(array[c, c2]) k, unnest(array['Produto vendido','Depi. Nasal','Lanbéna Nariz','Marketing','Assinatura vendida']) n;
  insert into controle_diario(barbeiro_id, campanha_id, data, servico_id, quantidade) select y, c2, bmh(), s.id, 3 from campanha_servicos s where s.campanha_id = c2;
  -- lançado à mão pelo barbeiro: 2 produtos do profissional 1 e 1 depilação do 2
  insert into controle_diario(barbeiro_id, campanha_id, data, servico_id, quantidade) select bmref(1), c, bmh(), s.id, 2 from campanha_servicos s where s.campanha_id = c and s.nome = 'Produto vendido';
  insert into controle_diario(barbeiro_id, campanha_id, data, servico_id, quantidade) select bmref(2), c, bmh(), s.id, 1 from campanha_servicos s where s.campanha_id = c and s.nome = 'Depi. Nasal';
  insert into dias_sem_pontuacao(barbearia_id, barbeiro_id, data) values (bmb(), bmref(3), bmh()), (bmx(), y, bmh());
  insert into bm2_vendas_ligacao(barbearia_id, empresa_id) values (bmb(), e);
  insert into tarefix.extrafix_catalogo(empresa_id, nome, natureza, preco, ordem) values (e, 'Depilação Nasal', 'servico', 15, 1), (e, 'Lanbena só nariz', 'servico', 10, 2), (e, 'Marketing', 'servico', null, 3), (e, 'Produto vendido', 'produto', null, 4), (e, 'Pomada Teste', 'produto', 30, 5);
  insert into bm2_vendas_mapa(barbearia_id, catalogo_id, servico_chave) select bmb(), k.id, case when k.natureza = 'produto' then 'produto vendido' when k.nome like 'Dep%' then 'depi nasal' when k.nome like 'Lan%' then 'lanbena nariz' else 'marketing' end from tarefix.extrafix_catalogo k;
  insert into bm2_visitas(barbearia_id, data, hora, cliente, cliente_chave, barbeiro_id, barbeiro_nome, valor) values
    (bmb(), bmh(-3), '09:00', 'Visita Antiga', 'visita antiga', bmref(1), 'Nome De Lá', 50), (bmx(), bmh(), '09:00', 'Outro', 'outro', y, 'Caique', 9);
  insert into bm2_clube(barbearia_id, nome, plano, valor) values (bmx(), 'Outro Cliente', 'Plano', 10);
  insert into push_enviadas(barbearia_id, destino, tipo, marco) values (bmb(), 'barbeiro:' || bmref(3), 'bm2-faixa', 'bm2-faixa:' || bmano() || '-' || lpad(bmmes()::text, 2, '0') || ':bronze');
end $$;
-- hoje: 1 = pomada + corte; 2 = duas depilações; 3 = clube; e um cliente de 2 dias atrás
select bmcmd(1, 'Teste Bm Áureo', '35999990850', bmh(), '08:00', '[{"nome":"Corte de Cabelo.","valor":40}]', 'Pomada Teste', 30) as a1 \gset
select bmcmd(2, 'Teste Bm Bia', '35999990851', bmh(), '08:00', '[{"nome":"Depilação nasal","valor":15},{"nome":"Corte de Cabelo.","valor":40}]') as a2 \gset
select bmcmd(2, 'Teste Bm Caio', '35999990852', bmh(), '08:30', '[{"nome":"Depilação de Orelha","valor":15}]') as a3 \gset
select bmcmd(3, 'Teste Bm Duda', '35999990853', bmh(), '08:00', '[{"nome":"Cabelo Clube","valor":0,"clube":true},{"nome":"Lanbéna Nariz.","valor":0}]', 'Coisa sem catálogo', 20) as a4 \gset
select bmcmd(1, 'Teste Bm Eva', '35999990854', bmh(-2), '08:00', '[{"nome":"Barba","valor":38}]') as a5 \gset
select tt('assinante_salvar', '{"novo":true,"nome":"Teste Bm Sócio","telefone":"35999990855","valor":5,"cobranca":"manual","status":"ativo"}'::jsonb || jsonb_build_object('plano_id', (select id from ag_planos where barbearia_id = bmb() and preco > 0 order by preco limit 1))) is not null as x \gset
select tt('assinante_vendedor', jsonb_build_object('chave', ag_chave('35999990855'), 'barbeiro_id', bmid(4))) is not null as x \gset
create temp table bm0 as select bmfoto(bmb()) nossa, bmfoto(bmx()) outra, bmmetas() metas, (select count(*) from ag_notificacoes) nt, (select count(*) from ag_wa_saida) wa, (select count(*) from ag_app_fila) app;

-- ---------------------------------------------------------------- desligado
select ag_bm_tick() as tk \gset
select chk('056 nasce desligada: a rotina não faz nada', :tk = 0 and (select nossa from bm0) = bmfoto(bmb()) and not exists(select 1 from ag_bm_config), '{}');
insert into bmr select 'info0', tt('bm_info');
select chk('056 informações antes de ligar', (v->>'ok')::boolean and not (v->'config'->>'ligado')::boolean and (v->>'tem_meta')::boolean and (v->>'tem_campanha')::boolean and (v->>'tem_turbo')::boolean
  and (v->'config'->>'visitas_desde')::date = bmh(-2) and jsonb_array_length(v->'ligados') = (select count(*) from bmp), v) from bmr where k = 'info0';
insert into bmr select 'p1', tt('bm_previa'); insert into bmr select 'p2', tt('bm_previa', '{"parte":"resto"}');
select chk('056 a prévia mostra e não grava nada', (select v->>'ok' from bmr where k = 'p1') = 'true' and (select nossa from bm0) = bmfoto(bmb()) and not exists(select 1 from ag_bm_visitas) and not exists(select 1 from ag_bm_clube)
  and not exists(select 1 from ag_bm_pontos) and not exists(select 1 from ag_bm_config) and not exists(select 1 from ag_bm_log), (select v from bmr where k = 'p1'));
select chk('056 prévia dos números: o que está lá e o que vai ficar', (e->>'muda')::boolean and e->'la' = '[999999.00, 999999.00, 999]' and e->'aqui' = (select jsonb_build_array(round((x->>'servicos')::numeric + (x->>'produtos')::numeric + (x->>'fatia_clube')::numeric, 2), (x->>'total_comissao')::numeric, (x->>'atendimentos')::int)
     from jsonb_array_elements(bmrel()->'barbeiros') x where x->>'barbeiro_id' = bmid(1)::text), e) from bmr, jsonb_array_elements(v->'meses'->0->'numeros'->'lista') e where k = 'p1' and e->>'nome' = (select nome from bmp where n = 1);
select chk('056 prévia do resto: visitas, assinantes e pontos', (v->'clientes'->>'entram')::int >= 5 and (v->'clube'->>'entram')::int >= 1 and jsonb_array_length(v->'pontos') >= 3 and v::text not like '%Teste Bm%', v) from bmr where k = 'p2';
select chk('056 atualizar agora com a ligação desligada: recusa', tt('bm_agora')->>'motivo' = 'bm_desligado', '{}');

-- ---------------------------------------------------------------- ligar
insert into bmr select 'lig', tt('bm_salvar', '{"ligado":true}');
select chk('056 ligar deixa a atualização pedida', (select (v->>'ligou')::boolean from bmr where k = 'lig') and (select ligado and pedido_em is not null and desde = bmh() and visitas_desde = bmh(-2) from ag_bm_config), (select to_jsonb(c) from ag_bm_config c));
select ag_bm_tick() as tk \gset
select chk('056 a rotina roda', :tk = 1 and (select ultimo_ok and pedido_em is null and semeado from ag_bm_config), (select to_jsonb(c) from ag_bm_config c));
select chk('056 números de lá iguais aos do Relatório daqui (o maior lançado à mão deu lugar)', bmigual(), (select jsonb_agg(to_jsonb(l)) from lancamentos l where barbearia_id = bmb()));
select chk('056 metas, prêmios e campanha não mudam', (select metas from bm0) = bmmetas(), '{}');
select chk('056 a foto de hoje é a do painel; a de antes da ligação fica', (select valor from lancamentos_diarios where barbeiro_id = bmref(1) and data = bmh()) = (select comissao_acumulada from lancamentos where barbeiro_id = bmref(1) and mes = bmmes() and ano = bmano())
  and (select valor from lancamentos_diarios where barbeiro_id = bmref(1) and data = bmh(-5)) = 111 and (select count(*) from lancamentos_diarios where barbearia_id = bmb() and data between bmh(-4) and bmh(-1)) = 0, '{}');
select chk('056 a outra barbearia fica igual', (select outra from bm0) = bmfoto(bmx()), '{}');
select chk('056 quem já tinha passado do Bronze não gera aviso ao ligar', (select nt from bm0) = (select count(*) from ag_notificacoes) and exists(select 1 from ag_bm_faixas where quem = bmref(1)::text and faixa = 'bronze' and not avisado), '{}');
select chk('056 detalhe: as partes somam o faturamento de cada um e o total da casa', not exists(select 1 from bm2_faturamento_partes p, jsonb_array_elements(p.dados->'barbeiros') e join lancamentos l on l.barbeiro_id = (e->>'barbeiro_id')::uuid and l.mes = bmmes() and l.ano = bmano()
    where p.barbearia_id = bmb() and abs((select sum(z.v::numeric) from jsonb_each_text(e->'partes') z(k, v)) - l.valor_faturamento) > 0.02)
  and (select dados->>'fim' from bm2_faturamento_partes where barbearia_id = bmb()) = bmh()::text and (select (dados->>'quadro')::boolean and (dados->>'extras')::boolean from bm2_faturamento_partes where barbearia_id = bmb()), (select dados from bm2_faturamento_partes where barbearia_id = bmb()));
select chk('056 detalhe: depilação é extra, corte é avulso', (e->'partes'->>'extras')::numeric >= 30 and (e->'partes'->>'avulso')::numeric >= 40, e) from bm2_faturamento_partes p, jsonb_array_elements(p.dados->'barbeiros') e where p.barbearia_id = bmb() and (e->>'barbeiro_id')::uuid = bmref(2);
select chk('056 visitas: entram a partir do dia seguinte ao último de lá, com o nome do profissional de lá', (select count(*) from bm2_visitas where barbearia_id = bmb() and cliente like 'Teste Bm%') = 5
  and (select barbeiro_nome = 'Nome De Lá' and cliente_chave = 'teste bm aureo' and valor = 70 and hora = '08:00' and servicos = '[{"n":"Corte de Cabelo.","v":40}]' and produtos = '[{"n":"Pomada Teste","v":30}]' and not assinatura from bm2_visitas where cliente = 'Teste Bm Áureo')
  and (select assinatura from bm2_visitas where cliente = 'Teste Bm Duda') and not exists(select 1 from bm2_visitas v where v.data < bmh(-2) and v.cliente like 'Teste%'), (select jsonb_agg(to_jsonb(v)) from bm2_visitas v where cliente like 'Teste Bm%'));
select chk('056 assinantes: preço do plano (não o que ele paga) e nenhum telefone', (select valor = (select min(preco) from ag_planos where barbearia_id = bmb() and preco > 0) and telefone is null and status = 'ativo' from bm2_clube where nome = 'Teste Bm Sócio')
  and not exists(select 1 from bm2_clube where barbearia_id = bmb() and telefone is not null) and (select count(*) from bm2_clube where barbearia_id = bmb()) = (select count(*) from ag_assinantes where barbearia_id = bmb() and not excluido and status <> 'cancelado' and length(btrim(coalesce(nome, ''))) >= 2), '{}');
select chk('056 pontos: brinde não conta; o que já estava lançado à mão e é maior fica; o menor sobe; o que faltava entra', bmpt(1, bmh(), 'Produto vendido') = '2 barbeiro' and bmpt(2, bmh(), 'Depi. Nasal') = '2 vendas' and bmpt(3, bmh(), 'Produto vendido') = '1 vendas' and bmpt(3, bmh(), 'Lanbéna Nariz') is null
  and bmpt(4, bmh(), 'Assinatura vendida') = '1 vendas' and not exists(select 1 from controle_diario c join campanha_servicos s on s.id = c.servico_id where s.nome = 'Marketing' and c.barbeiro_id in (select ref from bmp)),
  (select jsonb_agg(to_jsonb(c)) from controle_diario c where c.barbeiro_id in (select ref from bmp)));
select chk('056 pontos: só dos dias da ligação para cá, e o "dia sem ponto" sai', not exists(select 1 from controle_diario where data < bmh() and barbeiro_id in (select ref from bmp)) and not exists(select 1 from dias_sem_pontuacao where barbearia_id = bmb()) and exists(select 1 from dias_sem_pontuacao where barbearia_id = bmx()), '{}');

-- ---------------------------------------------------------------- repetir e corrigir
create temp table bm1 as select bmfoto(bmb()) f, (select count(*) from ag_bm_log) lg;
select ag_bm_tick() as tk0 \gset
select bmtick() as tk \gset
select chk('056 rodar de novo sem novidade não muda nada nem enche o histórico', :tk0 = 0 and :tk = 1 and (select f from bm1) = bmfoto(bmb()) and (select lg from bm1) = (select count(*) from ag_bm_log), (select resumo from ag_bm_log order by id desc limit 1));
update lancamentos set comissao_acumulada = 5000, valor_comissao = 5000 where barbeiro_id = bmref(2);
select bmtick() as tk \gset
select chk('056 lançou à mão no BarberMeta: volta o número do painel e o anterior fica no histórico', :tk = 1 and bmigual() and (select resumo->'meses'->0->'lista'->0->'la'->1 from ag_bm_log order by id desc limit 1) = '5000.00', (select resumo from ag_bm_log order by id desc limit 1));
select chk('056 o histórico não guarda nome de cliente', not exists(select 1 from ag_bm_log where resumo::text like '%Teste Bm%') and tt('bm_info')::text not like '%Teste Bm%', '{}');

-- ---------------------------------------------------------------- metas
select bmcmd(2, 'Teste Bm Fabio', '35999990856', bmh(), '09:00', '[{"nome":"Corte de Cabelo.","valor":300000}]') as a6 \gset
select bmcmd(3, 'Teste Bm Gil', '35999990857', bmh(), '09:00', '[{"nome":"Corte de Cabelo.","valor":300000}]') as a7 \gset
select bmtick() as x \gset
select chk('056 chegou no Bronze: um aviso, para o profissional, com quanto falta', (select count(*) from ag_notificacoes where tipo = 'meta') = 1 and (select barbeiro_id = bmid(2) and titulo like '% chegou no Bronze de %!' and texto like 'Faltam R$ %,__ para o Prata.' from ag_notificacoes where tipo = 'meta'), (select jsonb_agg(to_jsonb(n)) from ag_notificacoes n where tipo = 'meta'));
select chk('056 o que o BarberMeta já avisou não repete', exists(select 1 from ag_bm_faixas where quem = bmref(3)::text and faixa = 'bronze' and not avisado), '{}');
update ag_agendamentos set status = 'cancelado' where id = :'a6'; select bmtick() as x \gset
select chk('056 comanda cancelada: o número cai igual ao do painel', bmigual(), '{}');
update ag_agendamentos set status = 'concluido' where id = :'a6'; select bmtick() as x \gset
select chk('056 subiu de novo: não avisa duas vezes', (select count(*) from ag_notificacoes where tipo = 'meta') = 1 and bmigual(), '{}');
select bmcmd(1, 'Teste Bm Hugo', '35999990858', bmh(), '09:00', '[{"nome":"Corte de Cabelo.","valor":5000000}]') as a8 \gset
select bmtick() as x \gset
select chk('056 a casa e o profissional que pulou direto para o Ouro: um aviso cada', (select count(*) from ag_notificacoes where tipo = 'meta') = 3 and exists(select 1 from ag_notificacoes where tipo = 'meta' and barbeiro_id is null and titulo like 'A barbearia chegou no Bronze de %!' and texto = 'Agora é buscar o Prata.')
  and exists(select 1 from ag_notificacoes where tipo = 'meta' and barbeiro_id = bmid(1) and titulo like '% chegou no Ouro de %!' and texto = 'Meta máxima batida.'), (select jsonb_agg(to_jsonb(n)) from ag_notificacoes n where tipo = 'meta'));
select chk('056 o aviso de meta chega no celular só de quem deve', ag_push_categoria('meta') = 'meta' and 'meta' = any(ag_push_tipos_de('{"papel":"dono"}')) and 'meta' = any(ag_push_tipos_de('{"papel":"equipe","perms":{}}'))
  and ag_push_ve(jsonb_populate_record(null::ag_usuarios, jsonb_build_object('barbeiro_id', bmid(2), 'perms', '{"agenda_todos":false}'::jsonb)), n) and not ag_push_ve(jsonb_populate_record(null::ag_usuarios, jsonb_build_object('barbeiro_id', bmid(3), 'perms', '{"agenda_todos":true,"relatorios":false}'::jsonb)), n), '{}')
  from ag_notificacoes n where n.tipo = 'meta' and n.barbeiro_id = bmid(2);
select chk('056 nos avisos do painel, a meta de um colega não aparece para quem não vê os relatórios', (select count(*) from jsonb_array_elements(ag_adm_filtrar(bmb(), jsonb_build_object('papel', 'equipe', 'barbeiro_id', bmid(3), 'perms', '{"agenda_todos":true,"relatorios":false}'::jsonb), 'notificacoes', '{}', tt('notificacoes'))->'itens') e where e->>'tipo' = 'meta') = 1
  and (select count(*) from jsonb_array_elements(ag_adm_filtrar(bmb(), jsonb_build_object('papel', 'equipe', 'barbeiro_id', bmid(2), 'perms', '{"agenda_todos":false,"relatorios":false}'::jsonb), 'notificacoes', '{}', tt('notificacoes'))->'itens') e where e->>'tipo' = 'meta') = 2, '{}');

-- ---------------------------------------------------------------- venda cancelada, visita mudada, contrato encerrado
update ag_agendamentos set status = 'cancelado' where id in (:'a3', :'a4'); delete from ag_vendas_produtos where agendamento_id = :'a4';
update ag_agendamentos set cliente_nome = 'Teste Bm Áureo Silva' where id = :'a1';
update ag_agendamento_servicos set valor_final = 35 where agendamento_id = :'a5';
select tt('assinante_salvar', (select to_jsonb(s) || jsonb_build_object('chave', s.telefone_chave, 'status', 'cancelado') from ag_assinantes s where s.telefone_chave = ag_chave('35999990855') and s.barbearia_id = bmb())) is not null as x \gset
select bmtick() as x \gset
select chk('056 venda cancelada aqui: o ponto volta ao que era antes, e some se não existia', bmpt(2, bmh(), 'Depi. Nasal') like '1 %' and bmpt(3, bmh(), 'Produto vendido') is null, '{}');
select chk('056 visitas: a cancelada sai, a que mudou acompanha', not exists(select 1 from bm2_visitas where cliente in ('Teste Bm Caio', 'Teste Bm Duda', 'Teste Bm Áureo')) and exists(select 1 from bm2_visitas where cliente_chave = 'teste bm aureo silva') and (select valor from bm2_visitas where cliente = 'Teste Bm Eva') = 35
  and exists(select 1 from bm2_visitas where cliente = 'Visita Antiga'), (select jsonb_agg(cliente) from bm2_visitas where barbearia_id = bmb()));
select chk('056 contrato encerrado: sai do clube de lá, e o ponto da venda continua', (select status = 'cancelado' and cancelado_em = bmh() from bm2_clube where nome = 'Teste Bm Sócio') and bmpt(4, bmh(), 'Assinatura vendida') = '1 vendas', '{}');
delete from bm2_visitas where cliente = 'Teste Bm Bia'; update controle_diario c set quantidade = 4, lancado_por = 'barbeiro' from campanha_servicos s where s.id = c.servico_id and s.nome = 'Depi. Nasal' and c.barbeiro_id = bmref(2);
insert into bm2_visitas(barbearia_id, data, hora, cliente, cliente_chave, barbeiro_id, barbeiro_nome, valor) values (bmb(), bmh(), '10:00', 'teste bm iara', 'teste bm iara', bmref(1), 'Nome De Lá', 1);
select bmcmd(1, 'Teste Bm Iara', '35999990859', bmh(), '10:00', '[{"nome":"Barba","valor":38}]') as a9 \gset
select bmtick() as x \gset
select chk('056 visita apagada lá não volta; a que um relatório já levou não dobra nem muda', not exists(select 1 from bm2_visitas where cliente_chave = 'teste bm bia') and (select count(*) = 1 and min(valor) = 1 from bm2_visitas where cliente_chave = 'teste bm iara'), '{}');
select chk('056 o barbeiro marcou mais no celular: fica o dele', bmpt(2, bmh(), 'Depi. Nasal') = '4 barbeiro', to_jsonb(bmpt(2, bmh(), 'Depi. Nasal')));
select tt('assinante_salvar', '{"novo":true,"nome":"Teste Bm Engano","telefone":"35999990860","valor":80,"cobranca":"manual","status":"ativo"}') is not null as x \gset
select tt('assinante_vendedor', jsonb_build_object('chave', ag_chave('35999990860'), 'barbeiro_id', bmid(5))) is not null as x \gset
select bmtick() as x \gset
select chk('056 quem vendeu o plano fica anotado', bmpt(5, bmh(), 'Assinatura vendida') = '1 vendas' and tt('assinante_vendedor', jsonb_build_object('chave', ag_chave('35999990860')))->>'barbeiro_id' = bmid(5)::text, '{}');
select tt('assinante_remover', jsonb_build_object('chave', ag_chave('35999990860'))) is not null as x \gset
select bmtick() as x \gset
select chk('056 contrato excluído por engano: o ponto sai', bmpt(5, bmh(), 'Assinatura vendida') is null and (select status from bm2_clube where nome = 'Teste Bm Engano') = 'cancelado', '{}');

-- ---------------------------------------------------------------- dia que já passou mudou aqui (arquivo trazido depois)
update ag_bm_config set desde = bmh(-2); select bmtick() as x \gset
create temp table bm2 as select data, valor from lancamentos_diarios where barbeiro_id = bmref(1) and data between bmh(-2) and bmh(-1);
select chk('056 os dias da ligação ganham a foto do acumulado de cada um', (select count(*) from bm2) = 2 and (select valor from bm2 where data = bmh(-2)) = (select (e->>'total_comissao')::numeric from jsonb_array_elements(bmrel(bmh(-2))->'barbeiros') e where e->>'barbeiro_id' = bmid(1)::text), (select jsonb_agg(to_jsonb(q)) from bm2 q));
select bmcmd(1, 'Teste Bm Joca', '35999990861', bmh(-2), '09:00', '[{"nome":"Barba","valor":100}]') as a10 \gset
select bmtick() as x \gset
select chk('056 comanda trazida de um dia que passou: a foto desse dia e dos seguintes sobe', not exists(select 1 from bm2 q join lancamentos_diarios l on l.barbeiro_id = bmref(1) and l.data = q.data where l.valor < q.valor + 50) and bmigual()
  and (select valor from lancamentos_diarios where barbeiro_id = bmref(1) and data = bmh(-5)) = 111, '{}');

-- ---------------------------------------------------------------- mês fechado, desligar, erros e permissões
insert into meses_fechados(barbearia_id, mes, ano) values (bmb(), bmmes(), bmano());
select bmcmd(1, 'Teste Bm Kim', '35999990862', bmh(), '11:00', '[{"nome":"Lanbéna Nariz.","valor":10}]', 'Pomada Teste', 30) as a11 \gset
create temp table bm3 as select (select md5(string_agg(to_jsonb(l)::text, ',' order by id)) from lancamentos l) fl, (select md5(string_agg(to_jsonb(l)::text, ',' order by id)) from metas l) fm, (select md5(string_agg(to_jsonb(l)::text, ',' order by barbearia_id)) from bm2_faturamento_partes l) fp, (select md5(string_agg(to_jsonb(l)::text, ',' order by id)) from controle_diario l) fc, (select md5(string_agg(to_jsonb(l)::text, ',' order by id)) from lancamentos_diarios l) fd;
select bmtick() as tk \gset
select chk('056 mês fechado no BarberMeta não muda (números, detalhe, pontos e gráfico)', :tk = 1 and (select ultimo_ok from ag_bm_config) and (tt('bm_info')->>'fechado')::boolean, '{}');
select chk('056 mês fechado: conferência', bm3.fl = (select md5(string_agg(to_jsonb(l)::text, ',' order by id)) from lancamentos l) and bm3.fm = (select md5(string_agg(to_jsonb(l)::text, ',' order by id)) from metas l) and bm3.fp = (select md5(string_agg(to_jsonb(l)::text, ',' order by barbearia_id)) from bm2_faturamento_partes l)
  and bm3.fc = (select md5(string_agg(to_jsonb(l)::text, ',' order by id)) from controle_diario l) and bm3.fd = (select md5(string_agg(to_jsonb(l)::text, ',' order by id)) from lancamentos_diarios l), '{}') from bm3;
delete from meses_fechados where barbearia_id = bmb();
select tt('bm_salvar', '{"ligado":true,"numeros":false,"detalhe":false,"clientes":false,"clube":false}') is not null as x \gset
select bmcmd(4, 'Teste Bm Lia', '35999990863', bmh(), '11:00', '[{"nome":"Barba","valor":38}]') as a12 \gset
select bmtick() as x \gset
select chk('056 cada parte liga e desliga sozinha: só os pontos', bm3.fl = (select md5(string_agg(to_jsonb(l)::text, ',' order by id)) from lancamentos l) and bmpt(1, bmh(), 'Lanbéna Nariz') = '1 vendas' and not exists(select 1 from bm2_visitas where cliente = 'Teste Bm Lia'), '{}') from bm3;
select tt('bm_salvar', '{"ligado":false,"numeros":true,"detalhe":true,"clientes":true,"clube":true}') is not null as x \gset
create temp table bm4 as select bmfoto(bmb()) f;
select bmtick() as tk \gset
select chk('056 desligar para tudo', :tk = 0 and (select f from bm4) = bmfoto(bmb()) and tt('bm_agora')->>'motivo' = 'bm_desligado', '{}');
insert into metas_individuais(meta_id, barbeiro_id, bronze_comm) select id, bmref(4), 5 from metas where barbearia_id = bmb();
create temp table bm5 as select count(*) n, bmmetas() mt from ag_notificacoes where tipo = 'meta';
select tt('bm_salvar', '{"ligado":true}') is not null as x \gset
select bmtick() as x \gset
select chk('056 religar: a faixa batida enquanto estava desligada entra sem aviso', (select n from bm5) = (select count(*) from ag_notificacoes where tipo = 'meta') and exists(select 1 from ag_bm_faixas where quem = bmref(4)::text and not avisado) and (select mt from bm5) = bmmetas(), '{}');
delete from metas_individuais where barbeiro_id = bmref(4); select tt('bm_salvar', '{"ligado":false}') is not null as x \gset
drop table bm4; create temp table bm4 as select bmfoto(bmb()) f;
update barbearias set dia_fechamento = 10 where id = bmb();
insert into bmr select 'fech', tt('bm_salvar', '{"ligado":true}');
select chk('056 mês do BarberMeta que não começa no dia 1: não liga', (select v->>'motivo' from bmr where k = 'fech') = 'bm_fechamento' and not (select ligado from ag_bm_config), '{}');
update barbearias set dia_fechamento = 1 where id = bmb(); select tt('bm_salvar', '{"ligado":true}') is not null as x \gset
update barbearias set dia_fechamento = 10 where id = bmb();
select bmtick() as tk \gset
select chk('056 erro na rotina: fica anotado e nada muda', :tk = 0 and (select not ultimo_ok and ultimo_motivo = 'bm_fechamento' and pedido_em is null from ag_bm_config) and (select f from bm4) = bmfoto(bmb()), (select to_jsonb(c) from ag_bm_config c));
update barbearias set dia_fechamento = 1 where id = bmb();
select bmtick() as tk \gset
select chk('056 depois do erro volta sozinha', :tk = 1 and (select ultimo_ok from ag_bm_config) and bmigual(), '{}');
select chk('056 a outra barbearia continua igual no fim, e as metas também', (select outra from bm0) = bmfoto(bmx()) and (select metas from bm0) = bmmetas(), '{}');
select chk('056 nenhuma mensagem para cliente', (select wa from bm0) = (select count(*) from ag_wa_saida) and (select app from bm0) = (select count(*) from ag_app_fila), '{}');
select chk('056 só o dono mexe na ligação; quem cuida do clube anota a venda', not exists(select 1 from unnest(array['bm_info','bm_previa','bm_salvar','bm_agora']) a where ag_adm_permite(bmb(), '{"papel":"equipe","perms":{"config":true,"relatorios":true,"caixa":true,"clube":true}}', a, '{}'))
  and ag_adm_permite(bmb(), '{"papel":"equipe","perms":{"clube":true}}', 'assinante_vendedor', '{}') and not ag_adm_permite(bmb(), '{"papel":"equipe","perms":{"clube":false}}', 'assinante_vendedor', '{}'), '{}');
select chk('056 nada fica aberto ao site', not exists(select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'ag\_bm\_%' or p.proname like 'ag\_x\_bm\_%' or p.proname = 'ag_x_assinante_vendedor')
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')))
  and not exists(select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and (c.relname like 'ag\_bm\_%' or c.relname = 'ag_plano_vendas') and (not c.relrowsecurity or has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select'))), '{}');

-- ---------------------------------------------------------------- limpeza
delete from ag_agendamentos where barbearia_id = bmb() and cliente_nome like 'Teste Bm%'; delete from ag_vendas_produtos where barbearia_id = bmb() and nome in ('Pomada Teste', 'Coisa sem catálogo');
delete from ag_assinantes where barbearia_id = bmb() and nome like 'Teste Bm%'; delete from ag_clientes where barbearia_id = bmb() and nome like 'Teste Bm%'; delete from ag_plano_vendas; delete from ag_notificacoes where tipo = 'meta';
delete from ag_bm_config; delete from ag_bm_log; delete from ag_bm_visitas; delete from ag_bm_clube; delete from ag_bm_pontos; delete from ag_bm_faixas; delete from ag_bm_dias;
truncate lancamentos, lancamentos_diarios, metas, metas_individuais, meses_fechados, bm2_faturamento_partes, bm2_visitas, bm2_clube, campanha, campanha_servicos, controle_diario, dias_sem_pontuacao, push_enviadas, bm2_vendas_ligacao, bm2_vendas_mapa, tarefix.extrafix_catalogo;
delete from barbeiros where barbearia_id = bmx(); delete from barbearias where id = bmx();

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
