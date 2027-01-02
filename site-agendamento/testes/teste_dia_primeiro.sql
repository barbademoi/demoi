\set QUIET on
-- ===== 069: mais dias no site para quem não é do clube; "atende" no dia. Tudo inventado. Usa tt e chk. =====
truncate res;
create or replace function dpb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function dps(p text) returns uuid language sql as $$ select id from ag_servicos where nome = p and barbearia_id = dpb() $$;
create or replace function dpd(p text) returns uuid language sql as $$ select id from ag_barbeiros where nome = p and barbearia_id = dpb() $$;
create temp table dpc as select dias_a_frente, dias_avulso, site_ordem, site_protecao, site_max_por_telefone, antecedencia_min, fila_limite_dia from ag_config where barbearia_id = dpb();
select chk('069 começa: avulso igual ao clube e dia primeiro', (select dias_avulso = 0 and site_ordem = 'dia' from ag_config where barbearia_id = dpb()));
update ag_config set dias_a_frente = 8, site_protecao = false, site_max_por_telefone = 0, antecedencia_min = 0, fila_limite_dia = 9 where barbearia_id = dpb();
insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, status) values (dpb(), 'Dp Clube', '11970690091', ag_chave('11970690091'), 'ativo');
-- uma terça a mais de 20 dias, sem nada marcado para o Davi
insert into ag_barbeiros(barbearia_id, nome, ativo, site) values (dpb(), 'Dp Barbeiro', true, true);
insert into ag_horarios(barbeiro_id, dow, inicio, fim) select dpd('Dp Barbeiro'), 2, '09:00', '18:00';
create temp table dpx as select min(d)::date d from generate_series(ag_hoje() + 20, ag_hoje() + 80, interval '1 day') d
  where extract(dow from d) = 2 and not exists(select 1 from ag_bloqueios k where k.data = d::date);
create or replace function dpa(p_fone text, p_serv text, p_h time) returns jsonb language sql as $$
  select ag_agendar(dpb(), dpd('Dp Barbeiro'), (select d from dpx), p_h, 'Dp Cliente', p_fone, dps(p_serv), null, null)::jsonb $$;
create or replace function dph(p_av boolean) returns int language sql as $$ select count(*)::int from ag_horarios_site(dpb(), dpd('Dp Barbeiro'), (select d from dpx), 30, p_av) $$;
select chk('069 com 0, ninguém passa dos 8 dias', dph(true) = 0 and dph(false) = 0 and dpa('11970690092', 'Corte de cabelo', '10:00')->>'motivo' = 'data');
create temp table dpg as select tt('config_salvar', '{"dias_avulso":90,"site_ordem":"profissional"}') v;
select chk('069 o painel grava as opções', (select (v->>'ok')::boolean from dpg)
  and (select dias_avulso = 90 and site_ordem = 'profissional' and dias_a_frente = 8 from ag_config where barbearia_id = dpb()));
select chk('069 valor errado não grava', tt('config_salvar', '{"dias_avulso":500}')->>'motivo' = 'dias_avulso' and tt('config_salvar', '{"site_ordem":"x"}')->>'motivo' = 'site_ordem');
select chk('069 com 90, só o avulso vê os horários de longe', dph(true) > 0 and dph(false) = 0);
select chk('069 avulso marca longe; assinante não, nem com serviço avulso', (dpa('11970690092', 'Corte de cabelo', '10:00')->>'ok')::boolean
  and dpa('11970690091', 'Corte de cabelo', '11:00')->>'motivo' = 'data' and dpa('11970690091', 'Cabelo Clube', '11:00')->>'motivo' = 'data', dpa('11970690092', 'Corte de cabelo', '15:00'));
-- (em outro comando: cada um enxerga o que o anterior gravou)
select chk('069 remarcar segue o mesmo limite', (select count(*) > 0 from ag_agendamentos a, ag_cli_livres(dpb(), dpd('Dp Barbeiro'), (select d from dpx), 30, a.id) h where a.cliente_chave = ag_chave('11970690092') and a.inicio = '10:00')
  and ag_dias_site(dpb(), ag_chave('11970690092')) = 90 and ag_dias_site(dpb(), ag_chave('11970690091')) = 8);
select chk('069 fila: avulso entra para o dia de longe, assinante não',
  (ag_entrar_fila(dpb(), dpd('Dp Barbeiro'), (select d from dpx), 'Dp Cliente', '11970690092', dps('Corte de cabelo'), 'manha')->>'ok')::boolean
  and ag_entrar_fila(dpb(), dpd('Dp Barbeiro'), (select d from dpx), 'Dp Clube', '11970690091', dps('Corte de cabelo'), 'manha')->>'motivo' = 'data');
update ag_config set dias_avulso = 3 where barbearia_id = dpb();
select chk('069 nunca fica com menos dias que o clube', ag_dias_site(dpb(), null) = 8);
update ag_config set dias_avulso = 90 where barbearia_id = dpb();
create or replace function dpl() returns jsonb language sql as $$
  select e from jsonb_array_elements(ag_livres_dia(dpb(), (select d from dpx), dps('Corte de cabelo'))::jsonb) e where e->>'barbeiro_id' = dpd('Dp Barbeiro')::text $$;
select chk('069 com vaga: atende', (dpl()->>'atende')::boolean and (dpl()->>'livres')::int > 0, dpl());
insert into ag_bloqueios(barbearia_id, barbeiro_id, data, inicio, fim, motivo) select dpb(), dpd('Dp Barbeiro'), d, x.a::time, x.z::time, 'dpteste' from dpx, (values ('00:00', '12:00'), ('12:00', '23:59')) x(a, z);
select chk('069 lotado em partes: atende e sem vaga (esgotado)', (dpl()->>'atende')::boolean and (dpl()->>'livres')::int = 0, dpl());
delete from ag_bloqueios where motivo = 'dpteste';
insert into ag_bloqueios(barbearia_id, barbeiro_id, data, inicio, fim, motivo) select dpb(), null, d, '00:00', '23:59', 'dpteste' from dpx;
select chk('069 folga o dia todo: não atende', not (dpl()->>'atende')::boolean and (dpl()->>'livres')::int = 0, dpl());
select chk('069 o site lê as opções, mas não chama a função de dentro', has_column_privilege('anon', 'ag_config', 'dias_avulso', 'select') and has_column_privilege('anon', 'ag_config', 'site_ordem', 'select')
  and not has_function_privilege('anon', 'ag_dias_site(uuid,text)', 'execute') and has_function_privilege('anon', 'ag_horarios_site(uuid,uuid,date,int,boolean)', 'execute'));
delete from ag_bloqueios where motivo = 'dpteste';
delete from ag_fila_espera where cliente_chave = ag_chave('11970690092');
delete from ag_agendamentos where cliente_chave = ag_chave('11970690092');
delete from ag_assinantes where nome = 'Dp Clube';
delete from ag_horarios where barbeiro_id = dpd('Dp Barbeiro'); delete from ag_barbeiros where nome = 'Dp Barbeiro';
update ag_config c set dias_a_frente = o.dias_a_frente, dias_avulso = o.dias_avulso, site_ordem = o.site_ordem, site_protecao = o.site_protecao,
  site_max_por_telefone = o.site_max_por_telefone, antecedencia_min = o.antecedencia_min, fila_limite_dia = o.fila_limite_dia from dpc o where c.barbearia_id = dpb();
select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
