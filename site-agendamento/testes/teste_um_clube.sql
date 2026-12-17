\set QUIET on
-- ===== Assinante marca um serviço do clube por horário (026) =====
-- Roda depois de teste_vagas_credito.sql, com a 026 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Usa tt e chk (teste_local.sql), que continuam valendo nesta sessão.
-- Telefone 11900000601 (nenhum outro teste usa). Quarta-feira daqui a 13 semanas, que nenhum outro teste usa.
-- O Gustavo atende de segunda a sábado, 08:30-12:00 e 13:30-19:00.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table uc_r(k text primary key, v jsonb);
create or replace function ur(p text) returns jsonb language sql as $$ select v from uc_r where k = p $$;
create or replace function uok(k text) returns boolean language sql as $$ select coalesce((ur(k)->>'ok')::boolean, false) $$;
create or replace function umot(k text) returns text language sql as $$ select ur(k)->>'motivo' $$;
create or replace function ub() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function ubarb(n text) returns uuid language sql as
$$ select id from ag_barbeiros where barbearia_id = ub() and nome = n $$;
create or replace function userv(n text) returns uuid language sql as
$$ select id from ag_servicos where barbearia_id = ub() and nome = n $$;
create or replace function udia(k int default 0) returns date language sql as
$$ select ag_hoje() + 91 + ((3 - extract(dow from ag_hoje() + 91)::int + 7) % 7) + k $$;
create or replace function uag(k text) returns uuid language sql as
$$ select coalesce((ur(k)->'criados'->0->>'id')::uuid, (ur(k)->>'id')::uuid) $$;
create or replace function ulista(p_servs text[]) returns jsonb language sql as
$$ select jsonb_agg(userv(n) order by o) from unnest(p_servs) with ordinality u(n, o) $$;
-- marca pelo painel (dono) com uma lista de serviços, para o assinante de teste
create or replace function umarca(p_ini text, p_servs text[], p_dia int default 0) returns jsonb language sql as
$$ select tt('agendar', jsonb_build_object('barbeiro_id', ubarb('Gustavo'), 'data', udia(p_dia), 'inicio', p_ini,
     'servicos', ulista(p_servs), 'cliente_nome', 'Ulisses Clube', 'cliente_telefone', '11900000601', 'atraso_ok', true)) $$;
-- troca os serviços da comanda em aberto
create or replace function utroca(k text, p_servs text[]) returns jsonb language sql as
$$ select tt('comanda_salvar', jsonb_build_object('id', uag(k), 'servicos', ulista(p_servs))) $$;
create or replace function unomes(k text) returns text language sql as
$$ select string_agg(nome, ' + ' order by nome) from ag_agendamento_servicos where agendamento_id = uag(k) $$;
create or replace function ufim(k text) returns time language sql as $$ select fim from ag_agendamentos where id = uag(k) $$;
create or replace function uopcao() returns boolean language sql as
$$ select clube_um_servico from ag_config where barbearia_id = ub() $$;

update ag_config set dias_a_frente = 120, antecedencia_min = 0, clube_limite = 2, clube_janela_dias = 7 where barbearia_id = ub();

-- ---------------------------------------------------------------- preparo: plano Cabelo + Barba e um assinante
insert into uc_r values ('pl', tt('plano_salvar', jsonb_build_object('nome', 'Plano UC Cabelo e Barba', 'preco', 120,
  'servicos', ulista(array['Cabelo Clube', 'Barba Clube', 'Cabelo + Barba Clube']))));
insert into uc_r values ('m1', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Ulisses Clube',
  'telefone', '11900000601', 'plano_id', ur('pl')->>'id')));
select chk('um do clube: preparo (plano com os 3 serviços do clube e um assinante)', uok('pl') and uok('m1'), ur('m1'));
select chk('um do clube: a opção vem ligada', uopcao() is true);
select chk('um do clube: o painel recebe a opção junto com as Configurações',
  (tt('dados')->'config'->>'clube_um_servico')::boolean is true);

-- ---------------------------------------------------------------- 1) painel: dois ou três do clube no mesmo horário
insert into uc_r values ('a2', umarca('09:00', array['Cabelo Clube', 'Barba Clube']));
insert into uc_r values ('a3', umarca('09:00', array['Cabelo Clube', 'Barba Clube', 'Cabelo + Barba Clube']));
insert into uc_r values ('a3b', umarca('09:00', array['Cabelo Clube', 'Cabelo Clube']));
select chk('um do clube: Cabelo e Barba separados no mesmo horário são recusados',
  not uok('a2') and umot('a2') = 'clube_um_servico', ur('a2'));
select chk('um do clube: os três juntos são recusados', not uok('a3') and umot('a3') = 'clube_um_servico', ur('a3'));
select chk('um do clube: o mesmo serviço do clube duas vezes é recusado', not uok('a3b') and umot('a3b') = 'clube_um_servico', ur('a3b'));
select chk('um do clube: nada foi gravado nesse dia',
  not exists(select 1 from ag_agendamentos where barbearia_id = ub() and cliente_chave = ag_chave('11900000601') and data = udia()));

-- ---------------------------------------------------------------- 2) um do clube mais adicionais pode
insert into uc_r values ('a4', umarca('09:00', array['Cabelo + Barba Clube', 'Sobrancelha', 'Pezinho / acabamento']));
select chk('um do clube: um serviço do clube com dois adicionais marca normal', uok('a4')
  and unomes('a4') = 'Cabelo + Barba Clube + Pezinho / acabamento + Sobrancelha'
  and (select is_clube from ag_agendamentos where id = uag('a4')), ur('a4'));
insert into uc_r values ('a4b', umarca('11:00', array['Barba Clube']));
select chk('um do clube: só um serviço do clube marca normal', uok('a4b') and unomes('a4b') = 'Barba Clube', ur('a4b'));

-- ---------------------------------------------------------------- 3) comanda em aberto: acrescentar outro do clube não pode; trocar pode
insert into uc_r values ('a5', umarca('14:00', array['Cabelo Clube']));
insert into uc_r values ('t1', utroca('a5', array['Cabelo Clube', 'Barba Clube']));
select chk('um do clube: na comanda, acrescentar a Barba ao Cabelo é recusado',
  uok('a5') and not uok('t1') and umot('t1') = 'clube_um_servico' and unomes('a5') = 'Cabelo Clube', ur('t1'));
insert into uc_r values ('t2', utroca('a5', array['Cabelo + Barba Clube']));
select chk('um do clube: na comanda, trocar o Cabelo pelo Cabelo + Barba pode',
  uok('t2') and unomes('a5') = 'Cabelo + Barba Clube'
  and ufim('a5') = ag_m2t(ag_t2m('14:00'::time) + ag_dur(ubarb('Gustavo'), userv('Cabelo + Barba Clube'))), ur('t2'));
insert into uc_r values ('t3', utroca('a5', array['Cabelo + Barba Clube', 'Sobrancelha']));
select chk('um do clube: na comanda, acrescentar adicional pode', uok('t3') and unomes('a5') = 'Cabelo + Barba Clube + Sobrancelha', ur('t3'));
insert into uc_r values ('t3b', tt('comanda_salvar', jsonb_build_object('id', uag('a5'), 'obs', 'teste um do clube')));
select chk('um do clube: na comanda, a observação continua normal', uok('t3b')
  and (select obs from ag_agendamentos where id = uag('a5')) = 'teste um do clube', ur('t3b'));

-- ---------------------------------------------------------------- 4) opção desligada: o painel volta a deixar
insert into uc_r values ('c0', tt('config_salvar', jsonb_build_object('clube_um_servico', false)));
select chk('um do clube: desligar a opção nas Configurações', uok('c0') and uopcao() is false, ur('c0'));
insert into uc_r values ('a6', umarca('16:00', array['Cabelo Clube', 'Barba Clube']));
select chk('um do clube: desligada, o painel marca Cabelo e Barba separados', uok('a6') and unomes('a6') = 'Barba Clube + Cabelo Clube', ur('a6'));
insert into uc_r values ('c1', tt('config_salvar', jsonb_build_object('clube_um_servico', true)));
select chk('um do clube: ligar de novo', uok('c1') and uopcao() is true, ur('c1'));
insert into uc_r values ('c2', tt('config_salvar', jsonb_build_object('passo_min', (select passo_min from ag_config where barbearia_id = ub()))));
select chk('um do clube: salvar outras configurações não mexe na opção', uok('c2') and uopcao() is true, ur('c2'));

-- ---------------------------------------------------------------- 5) horário que já tinha dois do clube: mexe normal, sem acrescentar outro do clube
insert into uc_r values ('t4', utroca('a6', array['Cabelo Clube', 'Barba Clube', 'Sobrancelha']));
select chk('um do clube: horário antigo com dois do clube aceita adicional', uok('t4')
  and unomes('a6') = 'Barba Clube + Cabelo Clube + Sobrancelha', ur('t4'));
insert into uc_r values ('t5', utroca('a6', array['Cabelo Clube', 'Barba Clube', 'Sobrancelha', 'Cabelo + Barba Clube']));
select chk('um do clube: no horário antigo, acrescentar outro do clube é recusado',
  not uok('t5') and umot('t5') = 'clube_um_servico' and unomes('a6') = 'Barba Clube + Cabelo Clube + Sobrancelha', ur('t5'));
insert into uc_r values ('t6', utroca('a6', array['Cabelo Clube', 'Sobrancelha']));
select chk('um do clube: no horário antigo, tirar um do clube pode', uok('t6') and unomes('a6') = 'Cabelo Clube + Sobrancelha', ur('t6'));

-- ---------------------------------------------------------------- 6) site: um principal e um extra, e o extra nunca é do clube (já era assim)
insert into uc_r values ('s1', ag_agendar(ub(), ubarb('Gustavo'), udia(1), '09:00'::time, 'Ulisses Clube', '11900000601',
  userv('Cabelo Clube'), userv('Barba Clube'))::jsonb);
select chk('um do clube: no site, serviço do clube não entra como extra', not uok('s1') and umot('s1') = 'servico', ur('s1'));
insert into uc_r values ('s2', ag_agendar(ub(), ubarb('Gustavo'), udia(1), '09:00'::time, 'Ulisses Clube', '11900000601',
  userv('Cabelo Clube'), userv('Sobrancelha'))::jsonb);
select chk('um do clube: no site, um do clube com um extra marca normal', uok('s2'), ur('s2'));
insert into uc_r values ('sv', tt('servico_salvar', jsonb_build_object('id', userv('Barba Clube'), 'is_adicional', true)));
select chk('um do clube: um serviço não pode ser do clube e adicional ao mesmo tempo',
  not uok('sv') and (select not is_adicional from ag_servicos where id = userv('Barba Clube')), ur('sv'));

-- ---------------------------------------------------------------- segurança: nada novo aberto para o site
select chk('segurança: as funções do painel continuam fechadas para o site',
  not has_function_privilege('anon', 'ag_x_agendar(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_x_comanda_salvar(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_x_config_salvar(uuid,jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'ag_x_agendar(uuid,jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'ag_x_comanda_salvar(uuid,jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'ag_x_config_salvar(uuid,jsonb)', 'execute'));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
