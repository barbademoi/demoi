\set QUIET on
-- ===== 067: mais horários do clube para um assinante (pai e filhos no mesmo número). Tudo inventado. Usa tt e chk. =====
truncate res;
create or replace function mhb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function mhdavi() returns uuid language sql as $$ select id from ag_barbeiros where barbearia_id = mhb() and nome = 'Davi' and ativo order by ordem, id limit 1 $$;
create or replace function mhserv(p text) returns uuid language sql as $$ select id from ag_servicos where barbearia_id = mhb() and nome = p and ativo order by ordem, id limit 1 $$;
create temp table mhr(k text primary key, v jsonb);
create or replace function mh(p text) returns jsonb language sql as $$ select v from mhr where k = p $$;
create temp table mhc as select * from ag_config where barbearia_id = mhb();
create temp table mhd as select min(g)::date d from generate_series(ag_hoje() + 1, ag_hoje() + 6, interval '1 day') g, ag_barbeiros b
  where b.id = mhdavi() and exists(select 1 from ag_horarios h where h.barbeiro_id = b.id and h.dow = extract(dow from g)::int);
update ag_config set clube_limite = 2, clube_janela_dias = 7, site_max_por_telefone = 5, clube_limite_por = 'pessoa', site_protecao = false where barbearia_id = mhb();
delete from ag_agendamentos where data = (select d from mhd); delete from ag_bloqueios where data = (select d from mhd);
insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, status) values (mhb(), 'Mh Pai Silva', '11970670001', ag_chave('11970670001'), 'ativo'), (mhb(), 'Mh Comum', '11970670002', ag_chave('11970670002'), 'ativo');
create or replace function mhm(p_hora time, p_nome text, p_tel text, p_serv text default 'Cabelo Clube') returns jsonb language sql as $$
  select ag_agendar(mhb(), mhdavi(), (select d from mhd), p_hora, p_nome, p_tel, mhserv(p_serv), null, null)::jsonb $$;
create or replace function mhn(p jsonb) returns text language sql as $$ select cliente_nome from ag_agendamentos where id = (p->>'id')::uuid $$;

select chk('067 sem liberar, tudo igual: limite 2 e sem perguntar para quem', (ag_reconhecer(mhb(), '11970670001')::jsonb->>'limite')::int = 2 and not (ag_reconhecer(mhb(), '11970670001')::jsonb->>'varios')::boolean);
insert into mhr select 'c1', mhm('09:00', 'Outro Nome', '11970670002');
select chk('067 quem não tem limite próprio continua marcando só no nome do titular', mhn(mh('c1')) = 'Mh Comum', mh('c1'));
insert into mhr select 'l0', tt('assinante_limite', '{"chave":"1170670001","limite":"0"}');
insert into mhr select 'l31', tt('assinante_limite', '{"chave":"1170670001","limite":"31"}');
insert into mhr select 'lx', tt('assinante_limite', '{"chave":"1170670001","limite":"abc"}');
insert into mhr select 'ln', tt('assinante_limite', '{"chave":"1199999999","limite":"6"}');
select chk('067 limite: fora de 1 a 30, texto ou quem não existe é recusado', mh('l0')->>'motivo' = 'assin_limite' and mh('l31')->>'motivo' = 'assin_limite' and mh('lx')->>'motivo' = 'assin_limite' and mh('ln')->>'motivo' = 'assinante', jsonb_build_array(mh('l0'), mh('ln')));
insert into mhr select 'l6', tt('assinante_limite', '{"chave":"1170670001","limite":"6"}');
insert into mhr select 'rec', ag_reconhecer(mhb(), '11970670001')::jsonb;
select chk('067 liberar 6: o site reconhece e pergunta para quem é', (mh('l6')->>'ok')::boolean and (mh('rec')->>'limite')::int = 6 and (mh('rec')->>'varios')::boolean and not (mh('rec')->>'no_limite')::boolean, mh('rec'));
select chk('067 ficha do assinante mostra o limite', (tt('assinante', '{"chave":"1170670001"}')->'assinante'->>'limite_clube')::int = 6);

insert into mhr select 'a1', mhm('10:00', 'Mh', '11970670001');
insert into mhr select 'a2', mhm('11:00', 'Pedro <b>1', '11970670001');
insert into mhr select 'a3', mhm('14:00', 'João Paulo', '11970670001');
insert into mhr select 'a4', mhm('15:00', 'Cliente Clube', '11970670001');
insert into mhr select 'a5', mhm('16:00', 'mh pai silva', '11970670001');
insert into mhr select 'a6', mhm('17:00', 'Pedro', '11970670001');
insert into mhr select 'a7', mhm('18:00', 'Pedro', '11970670001');
select chk('067 titular e filhos: o nome de quem vem vai para a agenda, com o do titular junto', mhn(mh('a1')) = 'Mh Pai Silva' and mhn(mh('a2')) = 'Pedro b (Mh)' and mhn(mh('a3')) = 'João Paulo (Mh)'
  and mhn(mh('a4')) = 'Mh Pai Silva' and mhn(mh('a5')) = 'Mh Pai Silva', jsonb_build_array(mh('a1'), mhn(mh('a2')), mhn(mh('a3')), mhn(mh('a4')), mhn(mh('a5'))));
select chk('067 passa do limite por telefone do site (5) e para no 7º', (mh('a6')->>'ok')::boolean and mh('a7')->>'motivo' = 'limite_clube' and (mh('a7')->>'limite')::int = 6, jsonb_build_array(mh('a6'), mh('a7')));
select chk('067 o cadastro do cliente fica no nome do titular', (select nome from ag_clientes where barbearia_id = mhb() and chave = ag_chave('11970670001')) = 'Mh Pai Silva');
update ag_agendamentos set status = 'cancelado' where id = (mh('a6')->>'id')::uuid;
insert into mhr select 'c2', mhm('18:00', '', '11970670002');
insert into mhr select 'c3', mhm('17:00', '', '11970670002');
select chk('067 os outros assinantes continuam com 2', (mh('c2')->>'ok')::boolean and mh('c3')->>'motivo' = 'limite_clube' and (mh('c3')->>'limite')::int = 2, jsonb_build_array(mh('c2'), mh('c3')));
-- painel
update ag_agendamentos set status = 'cancelado' where id = (mh('c2')->>'id')::uuid;
insert into mhr select 'p1', tt('agendar', jsonb_build_object('barbeiro_id', mhdavi(), 'data', (select d from mhd), 'inicio', '17:00', 'servicos', jsonb_build_array(mhserv('Cabelo Clube')), 'cliente_nome', 'Pedro', 'cliente_telefone', '11970670001'));
insert into mhr select 'p2', tt('agendar', jsonb_build_object('barbeiro_id', mhdavi(), 'data', (select d from mhd), 'inicio', '18:00', 'servicos', jsonb_build_array(mhserv('Cabelo Clube')), 'cliente_nome', 'Pedro', 'cliente_telefone', '11970670001'));
select chk('067 painel usa o mesmo limite', (mh('p1')->>'ok')::boolean and mh('p2')->>'motivo' = 'limite_clube', jsonb_build_array(mh('p1'), mh('p2')));
-- volta ao geral; os outros telefones do plano
insert into ag_assinante_fones(barbearia_id, assinante_id, nome, telefone, telefone_chave) select mhb(), id, 'Mh Filho', '11970670003', ag_chave('11970670003') from ag_assinantes where nome = 'Mh Pai Silva';
select chk('067 filho com telefone próprio fica na regra geral; somado por plano, vale o do plano', ag_clube_lim(mhb(), ag_chave('11970670003')) = 2);
update ag_config set clube_limite_por = 'plano' where barbearia_id = mhb();
select chk('067 limite somado por plano vale para todos os telefones', ag_clube_lim(mhb(), ag_chave('11970670003')) = 6);
insert into mhr select 'lv', tt('assinante_limite', '{"chave":"1170670001","limite":""}');
select chk('067 tirar a liberação volta ao limite geral, sem desmarcar nada', (mh('lv')->>'ok')::boolean and ag_clube_lim(mhb(), ag_chave('11970670001')) = 2
  and (select count(*) = 6 from ag_agendamentos where cliente_chave = ag_chave('11970670001') and status = 'confirmado'));
select tt('usuario_salvar', '{"nome":"Mh Equipe","login":"mhequipe","senha":"abc12345","perms":{"agenda_todos":true}}') \g /dev/null
select chk('067 quem não cuida do clube não libera; de fora ninguém chama', ag_adm(mhb(), ag_painel_entrar(mhb(), 'mhequipe', 'abc12345', 'x')->>'token', 'assinante_limite', '{"chave":"1170670001","limite":"9"}')->>'motivo' = 'permissao'
  and not has_function_privilege('anon', 'ag_x_assinante_limite(uuid, jsonb)', 'execute') and not has_function_privilege('anon', 'ag_clube_lim(uuid, text)', 'execute'));

delete from ag_agendamentos where cliente_chave in (ag_chave('11970670001'), ag_chave('11970670002'));
delete from ag_clientes where chave in (ag_chave('11970670001'), ag_chave('11970670002'));
delete from ag_assinantes where nome like 'Mh %'; delete from ag_usuarios where login = 'mhequipe';
update ag_config c set clube_limite = m.clube_limite, clube_janela_dias = m.clube_janela_dias, site_max_por_telefone = m.site_max_por_telefone, clube_limite_por = m.clube_limite_por, site_protecao = m.site_protecao from mhc m where c.barbearia_id = m.barbearia_id;
select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
