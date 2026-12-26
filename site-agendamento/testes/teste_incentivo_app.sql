\set QUIET on
-- ===== Incentivos do app (035): brinde de boas-vindas, instalações por profissional e marca "tem o app" =====
-- Roda depois de teste_app_cliente.sql, com a 035 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Clientes de mentira (11) 90000-0910 a 0929. Endereços de push de mentira: nada sai daqui.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table inr(k text primary key, v jsonb);
create temp table intk(k text primary key, t text);
create temp table incfg0 as select * from ag_app_config;
-- Este arquivo confere o brinde que fica guardado e entra ao finalizar (035). Com a 039 instalada, isso é o
-- que acontece com a chave "brinde já entra no horário" desligada; teste_brinde_horario.sql confere a chave ligada.
do $$ begin
  if exists(select 1 from information_schema.columns where table_name = 'ag_app_config' and column_name = 'brinde_no_agendamento') then
    execute 'update ag_app_config set brinde_no_agendamento = false';
  end if;
end $$;
create temp table incli0 as select barbearia_id, cliente_area from ag_config;
create or replace function inv(p text) returns jsonb language sql as $$ select v from inr where k = p $$;
create or replace function inok(k text) returns boolean language sql as $$ select coalesce((inv(k)->>'ok')::boolean, false) $$;
create or replace function inmot(k text) returns text language sql as $$ select inv(k)->>'motivo' $$;
create or replace function inb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function inbarb(n text) returns uuid language sql as $$ select id from ag_barbeiros where nome = n and barbearia_id = inb() $$;
create or replace function inserv(n text) returns uuid language sql as $$ select id from ag_servicos where nome = n and barbearia_id = inb() $$;
create or replace function informa(n text) returns uuid language sql as $$ select id from ag_formas_pagamento where nome = n and barbearia_id = inb() $$;
create or replace function intel(n int) returns text language sql as $$ select '119000009' || lpad(n::text, 2, '0') $$;
create or replace function inch(n int) returns text language sql as $$ select ag_chave(intel(n)) $$;
create or replace function intok(n int) returns text language sql as $$ select t from intk where k = n::text $$;
create or replace function inep(k text) returns text language sql as $$ select 'https://fcm.googleapis.com/fcm/send/teste-inc-' || k || '-' || md5(k) $$;
-- liga os avisos de um número num celular e confere o brinde (p_inst: abriu como app instalado)
create or replace function inliga(n int, p_ep text) returns jsonb language sql as
$$ select ag_app_inscrever(inb(), intok(n), inep(p_ep), 'B' || left(repeat(md5('k' || p_ep), 3), 86), left(md5('auth' || p_ep), 22),
                           'iPhone · Safari (app)', false)::jsonb $$;
create or replace function inbr(n int, p_ep text, p_inst boolean) returns jsonb language sql as
$$ select ag_app_brinde(inb(), intok(n), case when p_ep is null then null else inep(p_ep) end, p_inst)::jsonb $$;
create or replace function inbd(n int) returns ag_app_brindes language sql as
$$ select * from ag_app_brindes where barbearia_id = inb() and chave = inch(n) $$;
create or replace function inlivre(p_barb text, p_data date, k int default 0) returns text language sql as
$$ select h from ag_horarios_site(inb(), inbarb(p_barb), p_data, 60, false) h offset k limit 1 $$;
create or replace function inmarca(p_barb text, p_data date, p_ini text, n int, p_serv text default 'Corte de cabelo') returns jsonb language sql as
$$ select tt('agendar', jsonb_build_object('barbeiro_id', inbarb(p_barb), 'data', p_data, 'inicio', p_ini,
     'servicos', jsonb_build_array(inserv(p_serv)), 'cliente_nome', 'Cliente Brinde ' || n, 'cliente_telefone', intel(n),
     'atraso_ok', true)) $$;
create or replace function inag(k text) returns uuid language sql as
$$ select coalesce((inv(k)->'criados'->0->>'id')::uuid, (inv(k)->>'id')::uuid) $$;
create or replace function indin(p_valor numeric) returns jsonb language sql as
$$ select jsonb_build_object('pagamentos', jsonb_build_array(jsonb_build_object('forma_id', informa('Dinheiro'), 'valor', p_valor))) $$;
-- as marcas vistas por alguém da equipe (o painel guarda quem é em ag.eu)
create or replace function inmarcas_eq(p_u jsonb, d jsonb) returns jsonb language plpgsql as $$
begin
  perform set_config('ag.eu', p_u::text, true);
  return ag_x_app_marcas(inb(), d);
end; $$;

update ag_config set cliente_area = true where barbearia_id = inb();
insert into intk select n::text, ag_cli_sessao_nova(inb(), inch(n), 'codigo') from generate_series(10, 24) n;

-- ---------------------------------------------------------------- 0. como a migração deixa
select chk('035: o brinde começa desligado, o convite grande e a etiqueta começam ligados',
  (select not brinde_ativo and brinde_tipo = 'servico' and brinde_servico_id is null and brinde_valor = 0
          and brinde_validade_dias = 30 and convite_grande and etiqueta_comanda
     from ag_app_config where barbearia_id = inb())
  and ag_app_oferta(inb()) is null);
insert into inr values ('e0', to_jsonb(ag_app_estado(inb())));
select chk('site: sem brinde ligado não há oferta; o convite grande vem ligado',
  inok('e0') and inv('e0')->>'oferta' is null and (inv('e0')->>'grande')::boolean and inv('e0') ? 'instalar', inv('e0'));
select chk('tabelas novas fechadas (RLS ligado, sem política)',
  (select bool_and(c.relrowsecurity) and count(*) = 2 from pg_class c where c.relname in ('ag_app_brindes', 'ag_app_instalacoes'))
  and not exists(select 1 from pg_policies where tablename in ('ag_app_brindes', 'ag_app_instalacoes'))
  and not exists(select 1 from unnest(array['ag_app_brindes', 'ag_app_instalacoes']) tb, unnest(array['anon', 'authenticated']) rl,
                 unnest(array['select', 'insert', 'update', 'delete']) pv where has_table_privilege(rl, tb, pv)));
select chk('só o site chama ag_app_brinde; as funções de dentro não ficam abertas',
  has_function_privilege('anon', 'ag_app_brinde(uuid, text, text, boolean)', 'execute')
  and has_function_privilege('anon', 'ag_app_estado(uuid, text, text)', 'execute')
  and not has_function_privilege('anon', 'ag_x_finalizar_brinde(uuid, jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_x_app_marcas(uuid, jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_x_app_brinde_salvar(uuid, jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_app_oferta(uuid)', 'execute')
  and not has_function_privilege('anon', 'ag_app_instalado(uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'ag_x_app_brinde(uuid, jsonb)', 'execute'));

-- ---------------------------------------------------------------- 1. o dono escolhe o brinde
insert into inr values ('s1', tt('app_brinde_salvar', '{"brinde_ativo":true}'));
select chk('ajustes: ligar sem escolher o serviço não salva', inmot('s1') = 'brinde_servico'
  and (select not brinde_ativo from ag_app_config where barbearia_id = inb()), inv('s1'));
insert into inr values ('s2', tt('app_brinde_salvar', jsonb_build_object('brinde_ativo', true, 'brinde_servico_id', inserv('Cabelo Clube'))));
select chk('ajustes: serviço do clube não pode ser brinde', inmot('s2') = 'brinde_servico', inv('s2'));
insert into inr values ('s3', tt('app_brinde_salvar', '{"brinde_ativo":true,"brinde_tipo":"valor","brinde_valor":"0"}'));
select chk('ajustes: desconto de R$ 0 não liga', inmot('s3') = 'brinde_valor', inv('s3'));
insert into inr values ('s4', tt('app_brinde_salvar', '{"brinde_validade_dias":"3"}'));
insert into inr values ('s5', tt('app_brinde_salvar', '{"brinde_valor":"999"}'));
insert into inr values ('s6', tt('app_brinde_salvar', '{"brinde_tipo":"pix"}'));
insert into inr values ('s7', tt('app_brinde_salvar', '{"brinde_ativo":"talvez"}'));
insert into inr values ('s8', tt('app_brinde_salvar', jsonb_build_object('brinde_servico_id', gen_random_uuid())));
select chk('ajustes: validade, valor, tipo e serviço fora do combinado não salvam',
  inmot('s4') = 'dados' and inmot('s5') = 'dados' and inmot('s6') = 'dados' and inmot('s7') = 'dados'
  and inmot('s8') = 'brinde_servico'
  and (select not brinde_ativo and brinde_valor = 0 and brinde_validade_dias = 30 and brinde_servico_id is null
         from ag_app_config where barbearia_id = inb()),
  jsonb_build_array(inv('s4'), inv('s5'), inv('s6'), inv('s7'), inv('s8')));
insert into inr values ('s9', tt('app_brinde_salvar', jsonb_build_object('brinde_ativo', true, 'brinde_tipo', 'servico',
  'brinde_servico_id', inserv('Sobrancelha'), 'brinde_validade_dias', 30)));
select chk('ajustes: Sobrancelha grátis por 30 dias', inok('s9') and inv('s9')->>'oferta' = 'Sobrancelha grátis'
  and (inv('s9')#>>'{config,brinde_ativo}')::boolean and inv('s9')#>>'{config,brinde_servico_id}' = inserv('Sobrancelha')::text
  and (inv('s9')#>>'{brindes,ganhos}')::int = 0 and (inv('s9')#>>'{instalacoes,total}')::int = 0, inv('s9'));
insert into inr values ('s10', tt('app_brinde_salvar', '{"convite_grande":false,"etiqueta_comanda":false}'));
select chk('ajustes: muda só o que foi mandado', inok('s10')
  and (select brinde_ativo and not convite_grande and not etiqueta_comanda and brinde_servico_id = inserv('Sobrancelha')
         from ag_app_config where barbearia_id = inb()), inv('s10'));
update ag_app_config set convite_grande = true, etiqueta_comanda = true where barbearia_id = inb();
select chk('equipe: brinde e cartaz com Configurações; marcas para todos; finalizar com brinde só com Finalizar',
  ag_adm_permite_extra(inb(), '{"papel":"equipe","perms":{"config":true}}', 'app_brinde', '{}')
  and ag_adm_permite_extra(inb(), '{"papel":"equipe","perms":{"config":true}}', 'app_brinde_salvar', '{}')
  and not ag_adm_permite_extra(inb(), '{"papel":"equipe","perms":{"agendar":true}}', 'app_brinde', '{}')
  and not ag_adm_permite_extra(inb(), '{"papel":"equipe","perms":{"agendar":true}}', 'app_brinde_salvar', '{}')
  and ag_adm_permite_extra(inb(), '{"papel":"equipe","perms":{}}', 'app_marcas', '{}')
  and not ag_adm_permite_extra(inb(), '{"papel":"equipe","perms":{"agendar":true}}', 'finalizar_brinde', '{}')
  and ag_adm_permite_extra(inb(), '{"papel":"equipe","perms":{"finalizar":true}}', 'finalizar_brinde', '{}'));

-- o adicional do brinde foi desativado depois: a oferta some, e as outras chaves continuam salvando
update ag_servicos set ativo = false where id = inserv('Sobrancelha');
insert into inr values ('sd1', tt('app_brinde_salvar', '{"convite_grande":false}'));
insert into inr values ('sd2', tt('app_brinde_salvar', '{"brinde_ativo":true}'));
insert into inr values ('sd3', to_jsonb(ag_app_estado(inb())));
select chk('adicional do brinde desativado: a oferta some, o convite grande ainda salva e religar o brinde avisa',
  inok('sd1') and inv('sd1')->>'oferta' is null and (inv('sd1')#>>'{config,brinde_ativo}')::boolean
  and not (inv('sd1')#>>'{config,convite_grande}')::boolean
  and inmot('sd2') = 'brinde_servico' and inv('sd3')->>'oferta' is null and not (inv('sd3')->>'grande')::boolean,
  jsonb_build_array(inv('sd1'), inv('sd2'), inv('sd3')));
update ag_servicos set ativo = true where id = inserv('Sobrancelha');
insert into inr values ('sd4', tt('app_brinde_salvar', '{"convite_grande":true}'));
select chk('adicional reativado: a oferta volta sozinha', inok('sd4') and inv('sd4')->>'oferta' = 'Sobrancelha grátis'
  and (inv('sd4')#>>'{config,convite_grande}')::boolean, inv('sd4'));

-- ---------------------------------------------------------------- 2. só quem pode usar o app vê a oferta
insert into inr values ('m0', to_jsonb(ag_app_estado(inb(), intok(10))));
insert into inr values ('m0b', inbr(10, null, true));
select chk('app desligado: ninguém vê a oferta nem ganha brinde',
  inv('m0')->>'oferta' is null and inok('m0b') and inv('m0b')->>'oferta' is null and inv('m0b')->'brinde' = 'null'::jsonb
  and not exists(select 1 from ag_app_brindes) and not exists(select 1 from ag_app_instalacoes), inv('m0b'));
update ag_app_config set modo = 'teste', teste_telefones = array[intel(10)] where barbearia_id = inb();
insert into inr values ('m1', to_jsonb(ag_app_estado(inb())));
insert into inr values ('m2', to_jsonb(ag_app_estado(inb(), intok(10))));
insert into inr values ('m3', to_jsonb(ag_app_estado(inb(), intok(11))));
insert into inr values ('m4', inbr(11, null, true));
select chk('só teste: a oferta aparece para o número de teste logado, e só para ele',
  inv('m1')->>'oferta' is null and inv('m2')->>'oferta' = 'Sobrancelha grátis' and inv('m3')->>'oferta' is null
  and inok('m4') and inv('m4')->>'oferta' is null and inv('m4')->>'falta' is null,
  jsonb_build_array(inv('m1'), inv('m2'), inv('m3'), inv('m4')));
update ag_app_config set modo = 'todos' where barbearia_id = inb();
insert into inr values ('m5', to_jsonb(ag_app_estado(inb())));
select chk('todos os clientes: a oferta aparece até para quem ainda não entrou', inv('m5')->>'oferta' = 'Sobrancelha grátis', inv('m5'));

-- ---------------------------------------------------------------- 3. o cliente ganha o brinde (uma vez)
insert into inr values ('g1', inbr(10, null, false));
insert into inr values ('g2', inbr(10, null, true));
select chk('site: sem instalar falta "instalar"; instalado sem os avisos falta "avisos"; nada é gravado',
  inok('g1') and inv('g1')->>'falta' = 'instalar' and inv('g1')->>'oferta' = 'Sobrancelha grátis' and (inv('g1')->>'dias')::int = 30
  and inv('g2')->>'falta' = 'avisos' and inv('g2')->'brinde' = 'null'::jsonb
  and not exists(select 1 from ag_app_brindes) and not exists(select 1 from ag_app_instalacoes),
  jsonb_build_array(inv('g1'), inv('g2')));
insert into inr values ('g3a', inliga(10, 'c10'));
insert into inr values ('g3', inbr(10, 'c10', false));
select chk('site: avisos ligados no navegador (sem instalar) ainda não dá o brinde', inok('g3a')
  and inv('g3')->>'falta' = 'instalar' and not (inv('g3')->>'novo')::boolean
  and not exists(select 1 from ag_app_brindes) and not exists(select 1 from ag_app_instalacoes), inv('g3'));
insert into inr values ('g4', inbr(10, 'c10', true));
select chk('site: instalou e ligou os avisos: ganha o brinde, vale 30 dias, e a instalação é contada',
  inok('g4') and (inv('g4')->>'novo')::boolean and inv('g4')->>'falta' is null and inv('g4')->>'oferta' is null
  and inv('g4')#>>'{brinde,status}' = 'disponivel' and inv('g4')#>>'{brinde,texto}' = 'Sobrancelha grátis'
  and (inv('g4')#>>'{brinde,expira_em}')::date = ag_hoje() + 30
  and (select status = 'disponivel' and tipo = 'servico' and servico_id = inserv('Sobrancelha') and nome = 'Sobrancelha'
              and agendamento_id is null from inbd(10))
  and (select count(*) = 1 and bool_and(barbeiro_id is null and aparelho = 'iPhone · Safari (app)')
         from ag_app_instalacoes where barbearia_id = inb() and chave = inch(10)), inv('g4'));
insert into inr values ('g5', inbr(10, 'c10', true));
insert into inr values ('g5e', to_jsonb(ag_app_estado(inb(), intok(10), inep('c10'))));
select chk('site: de novo não ganha outro; quem já ganhou não vê mais a oferta',
  inok('g5') and not (inv('g5')->>'novo')::boolean and inv('g5')#>>'{brinde,status}' = 'disponivel'
  and (select count(*) = 1 from ag_app_brindes where barbearia_id = inb())
  and (select count(*) = 1 from ag_app_instalacoes where barbearia_id = inb())
  and inv('g5e')->>'oferta' is null and (inv('g5e')->>'inscrito')::boolean and (inv('g5e')->>'brinde')::boolean
  and not (inv('m3')->>'brinde')::boolean and not (inv('e0')->>'brinde')::boolean, jsonb_build_array(inv('g5'), inv('g5e')));
insert into inr values ('g6', inbr(12, 'c10', true));
select chk('site: o celular de outro número não vale para este', inok('g6') and inv('g6')->>'falta' = 'avisos'
  and (select id is null from inbd(12)) and not exists(select 1 from ag_app_instalacoes where chave = inch(12)), inv('g6'));
insert into inr values ('g7a', inliga(13, 'c13'));
insert into inr values ('g7b', ag_app_preferencias(inb(), inep('c13'), false, null)::jsonb);
insert into inr values ('g7', inbr(13, 'c13', true));
select chk('site: com os avisos desligados neste celular não ganha', inok('g7a') and inok('g7b')
  and inv('g7')->>'falta' = 'avisos' and (select id is null from inbd(13))
  and not exists(select 1 from ag_app_instalacoes where chave = inch(13)), inv('g7'));
insert into inr values ('g8', ag_app_brinde(inb(), 'C1.' || repeat('0', 48), inep('c10'), true)::jsonb);
insert into inr values ('g9', ag_app_brinde(inb(), null, inep('c10'), true)::jsonb);
select chk('site: sem login de Meus horários não responde', inmot('g8') = 'sessao' and inmot('g9') = 'sessao',
  jsonb_build_array(inv('g8'), inv('g9')));
update ag_config set cliente_area = false where barbearia_id = inb();
insert into inr values ('g10', inbr(10, 'c10', true));
update ag_config set cliente_area = true where barbearia_id = inb();
select chk('site: com Meus horários desligado, nada', inmot('g10') = 'desligado', inv('g10'));

-- ---------------------------------------------------------------- 4. a instalação conta para quem atende o cliente no dia
insert into inr values ('a14', inmarca('Ryan', ag_hoje(), inlivre('Ryan', ag_hoje()), 14));
insert into inr values ('a15', inmarca('Saulo', ag_hoje() + 1, inlivre('Saulo', ag_hoje() + 1), 15));
insert into inr values ('a16', inmarca('Ryan', ag_hoje(), inlivre('Ryan', ag_hoje()), 16));
insert into inr values ('a17', inmarca('Saulo', ag_hoje(), inlivre('Saulo', ag_hoje()), 17));
insert into inr values ('l14', inliga(14, 'c14'));
insert into inr values ('l15', inliga(15, 'c15'));
insert into inr values ('l17', inliga(17, 'c17'));
insert into inr values ('b14', inbr(14, 'c14', true));
insert into inr values ('b15', inbr(15, 'c15', true));
insert into inr values ('b17', inbr(17, 'c17', true));
select chk('instalação: conta para o profissional que tem horário com o cliente hoje; sem horário hoje, para ninguém',
  inok('a14') and inok('a15') and inok('a16') and inok('a17') and (inv('b14')->>'novo')::boolean and (inv('b15')->>'novo')::boolean
  and (select barbeiro_id = inbarb('Ryan') from ag_app_instalacoes where chave = inch(14))
  and (select barbeiro_id is null from ag_app_instalacoes where chave = inch(15))
  and (select barbeiro_id = inbarb('Saulo') from ag_app_instalacoes where chave = inch(17)),
  jsonb_build_array(inv('a14'), inv('a15'), inv('b14'), inv('b15')));

-- ---------------------------------------------------------------- 5. as marcas na agenda e na fila
insert into inr values ('k1', tt('app_marcas', jsonb_build_object('data', ag_hoje())));
select chk('agenda: quem tem o app e o brinde guardado aparece; quem não tem aparece como sem app',
  inok('k1') and (inv('k1')#>>array['chaves', inch(14), 'app'])::boolean
  and inv('k1')#>>array['chaves', inch(14), 'brinde', 'texto'] = 'Sobrancelha grátis'
  and inv('k1')#>>array['chaves', inch(14), 'brinde', 'servico_id'] = inserv('Sobrancelha')::text
  and not (inv('k1')#>>array['chaves', inch(16), 'app'])::boolean
  and inv('k1')#>array['chaves', inch(16), 'brinde'] is null
  and inv('k1')#>array['chaves', inch(15)] is null          -- o horário dele é amanhã
  and inv('k1')->'usados' = '{}'::jsonb, inv('k1'));
insert into inr values ('k2', inmarcas_eq(jsonb_build_object('papel', 'equipe', 'barbeiro_id', inbarb('Ryan'), 'perms', '{}'::jsonb),
  jsonb_build_object('data', ag_hoje())));
insert into inr values ('k3', inmarcas_eq(jsonb_build_object('papel', 'equipe', 'barbeiro_id', inbarb('Ryan'),
  'perms', '{"agenda_todos":true}'::jsonb), jsonb_build_object('data', ag_hoje())));
select chk('agenda: quem não vê a agenda inteira recebe só os clientes dos próprios horários',
  inv('k2')#>array['chaves', inch(14)] is not null and inv('k2')#>array['chaves', inch(16)] is not null
  and inv('k2')#>array['chaves', inch(17)] is null
  and inv('k3')#>array['chaves', inch(17)] is not null, jsonb_build_array(inv('k2'), inv('k3')));
update ag_app_config set etiqueta_comanda = false where barbearia_id = inb();
insert into inr values ('k4', tt('app_marcas', jsonb_build_object('data', ag_hoje())));
update ag_app_config set etiqueta_comanda = true, modo = 'teste', teste_telefones = array[intel(16)] where barbearia_id = inb();
insert into inr values ('k5', tt('app_marcas', jsonb_build_object('data', ag_hoje())));
update ag_app_config set modo = 'todos' where barbearia_id = inb();
select chk('agenda: etiqueta desligada some, mas o brinde guardado continua aparecendo; no modo teste, só os números de teste',
  inv('k4')#>array['chaves', inch(14), 'app'] is null and inv('k4')#>>array['chaves', inch(14), 'brinde', 'texto'] = 'Sobrancelha grátis'
  and inv('k4')#>array['chaves', inch(16)] is null
  and inv('k5')#>array['chaves', inch(14), 'app'] is null and inv('k5')#>array['chaves', inch(14), 'brinde'] is not null
  and not (inv('k5')#>>array['chaves', inch(16), 'app'])::boolean, jsonb_build_array(inv('k4'), inv('k5')));
insert into inr values ('f1', tt('fila_add', jsonb_build_object('cliente_nome', 'Cliente Brinde 14', 'cliente_telefone', intel(14), 'horario', 'manha')));
insert into inr values ('f2', tt('fila_add', jsonb_build_object('cliente_nome', 'Cliente Brinde 18', 'cliente_telefone', intel(18), 'horario', 'manha')));
insert into inr values ('k6', tt('app_marcas', '{"fila":true}'));
insert into inr values ('k7', inmarcas_eq('{"papel":"equipe","perms":{}}', '{"fila":true}'));
insert into inr values ('k8', inmarcas_eq('{"papel":"equipe","perms":{"fila":true}}', '{"fila":true}'));
select chk('fila de espera: mostra quem tem o app (é avisado na hora) e quem não tem; só para quem cuida da fila',
  inok('f1') and inok('f2') and (inv('k6')#>>array['chaves', inch(14), 'app'])::boolean
  and not (inv('k6')#>>array['chaves', inch(18), 'app'])::boolean
  and inv('k7')->'chaves' = '{}'::jsonb and (inv('k8')#>>array['chaves', inch(14), 'app'])::boolean,
  jsonb_build_array(inv('k6'), inv('k7'), inv('k8')));
-- desligou os avisos: deixa de contar como "tem o app" (a instalação continua contada)
insert into inr values ('k9a', ag_app_preferencias(inb(), inep('c17'), false, null)::jsonb);
insert into inr values ('k9', tt('app_marcas', jsonb_build_object('data', ag_hoje())));
select chk('agenda: quem desligou os avisos volta a aparecer como sem app', inok('k9a')
  and not (inv('k9')#>>array['chaves', inch(17), 'app'])::boolean
  and exists(select 1 from ag_app_instalacoes where chave = inch(17)), inv('k9'));

-- ---------------------------------------------------------------- 6. usar o brinde ao finalizar
select chk('permissão: quem só vê a própria agenda não finaliza com brinde a comanda de um colega',
  ag_adm_permite_extra(inb(), jsonb_build_object('papel', 'equipe', 'barbeiro_id', inbarb('Ryan'), 'perms', '{"finalizar":true}'::jsonb),
                       'finalizar_brinde', jsonb_build_object('id', inag('a14')))
  and not ag_adm_permite_extra(inb(), jsonb_build_object('papel', 'equipe', 'barbeiro_id', inbarb('Ryan'), 'perms', '{"finalizar":true}'::jsonb),
                       'finalizar_brinde', jsonb_build_object('id', inag('a17')))
  and ag_adm_permite_extra(inb(), jsonb_build_object('papel', 'equipe', 'barbeiro_id', inbarb('Ryan'),
                       'perms', '{"finalizar":true,"agenda_todos":true}'::jsonb), 'finalizar_brinde', jsonb_build_object('id', inag('a17'))));
-- 6a. serviço que não está na comanda: entra como item de graça, sem comissão
-- (o valor do brinde é o preço da Sobrancelha com o profissional da comanda, que outro teste pode ter mudado)
insert into inr values ('u1x', tt('finalizar_brinde', jsonb_build_object('id', inag('a14')) || indin(30)));
select chk('finalizar com brinde: pagamento que não fecha não grava nada (nem o brinde)',
  inmot('u1x') = 'pagamento_diferente'
  and (select status = 'confirmado' from ag_agendamentos where id = inag('a14'))
  and (select status = 'disponivel' and agendamento_id is null from inbd(14))
  and (select count(*) = 1 from ag_agendamento_servicos where agendamento_id = inag('a14')), inv('u1x'));
insert into inr values ('u1', tt('finalizar_brinde', jsonb_build_object('id', inag('a14')) || indin(40)));
select chk('finalizar com brinde: a Sobrancelha entra de graça, o total não muda e o brinde fica usado',
  inok('u1') and (inv('u1')->>'brinde')::boolean and (inv('u1')->>'total')::numeric = 40
  and (inv('u1')->>'brinde_valor')::numeric = ag_preco(inbarb('Ryan'), inserv('Sobrancelha'))
  and inv('u1')->>'brinde_texto' = 'Sobrancelha grátis'
  and (select status = 'concluido' and total = 40 and desconto = 0 from ag_agendamentos where id = inag('a14'))
  and (select count(*) = 2 from ag_agendamento_servicos where agendamento_id = inag('a14'))
  and (select i.nome = 'Sobrancelha (brinde do app)' and i.preco = 0 and i.valor_final = 0 and i.comissao_valor = 0
              and i.tipo = 'adicional' and i.servico_id = inserv('Sobrancelha') and i.duracao_min = 0
         from ag_agendamento_servicos i where i.id = (select item_id from inbd(14)))
  and (select status = 'usado' and agendamento_id = inag('a14') and usado_em is not null
              and usado_valor = ag_preco(inbarb('Ryan'), inserv('Sobrancelha')) from inbd(14)),
  inv('u1'));
insert into inr values ('u1k', tt('app_marcas', jsonb_build_object('data', ag_hoje())));
insert into inr values ('u1b', inbr(14, 'c14', true));
select chk('depois de usado: a comanda mostra o brinde usado, o cliente vê "usado" e não ganha outro',
  inv('u1k')#>>array['usados', inag('a14')::text, 'texto'] = 'Sobrancelha grátis'
  and (inv('u1k')#>>array['usados', inag('a14')::text, 'item'])::boolean
  and inv('u1k')#>array['chaves', inch(14), 'brinde'] is null
  and inv('u1b')#>>'{brinde,status}' = 'usado' and not (inv('u1b')->>'novo')::boolean and inv('u1b')->>'oferta' is null,
  jsonb_build_array(inv('u1k'), inv('u1b')));
-- 6b. desfazer devolve o brinde e tira o item de graça
insert into inr values ('u2', tt('desfazer', jsonb_build_object('id', inag('a14'))));
select chk('desfazer: o brinde volta para o cliente e o item de graça sai da comanda',
  inok('u2') and (select status = 'confirmado' from ag_agendamentos where id = inag('a14'))
  and (select count(*) = 1 and bool_and(nome = 'Corte de cabelo') from ag_agendamento_servicos where agendamento_id = inag('a14'))
  and (select status = 'disponivel' and agendamento_id is null and item_id is null and usado_em is null and usado_valor is null
         from inbd(14)), inv('u2'));
-- 6c. o serviço do brinde já está na comanda: essa linha sai de graça (preço 0, sem comissão); o corte não muda
insert into inr values ('u3', tt('finalizar_brinde', jsonb_build_object('id', inag('a14'),
  'servicos', jsonb_build_array(jsonb_build_object('servico_id', inserv('Corte de cabelo'), 'nome', 'Corte de cabelo', 'preco', 40),
                                jsonb_build_object('servico_id', inserv('Sobrancelha'), 'nome', 'Sobrancelha', 'preco', 10))) || indin(40)));
select chk('finalizar com brinde: a Sobrancelha que já estava na comanda sai de graça e o corte não muda',
  inok('u3') and (inv('u3')->>'brinde')::boolean and (inv('u3')->>'total')::numeric = 40 and (inv('u3')->>'brinde_valor')::numeric = 10
  and (select total = 40 and desconto = 0 from ag_agendamentos where id = inag('a14'))
  and (select count(*) = 2 and sum(valor_final) = 40 from ag_agendamento_servicos where agendamento_id = inag('a14'))
  and (select i.preco = 40 and i.valor_final = 40 and i.comissao_valor = round(40 * i.comissao_pct / 100, 2)
         from ag_agendamento_servicos i where i.agendamento_id = inag('a14') and i.nome = 'Corte de cabelo')
  and (select i.nome = 'Sobrancelha (brinde do app)' and i.preco = 0 and i.valor_final = 0 and coalesce(i.comissao_valor, 0) = 0
              and i.servico_id = inserv('Sobrancelha')
         from ag_agendamento_servicos i where i.id = (select item_id from inbd(14)))
  and (select status = 'usado' and item_id is not null and item_da_comanda and usado_valor = 10 from inbd(14)), inv('u3'));
insert into inr values ('u3d', tt('desfazer', jsonb_build_object('id', inag('a14'))));
select chk('desfazer: a linha da comanda volta ao preço e ao nome de antes, e o brinde volta',
  inok('u3d')
  and (select count(*) = 2 and sum(preco) = 50 and bool_or(nome = 'Sobrancelha' and preco = 10)
              and not bool_or(nome like '%(brinde do app)')
         from ag_agendamento_servicos where agendamento_id = inag('a14'))
  and (select status = 'disponivel' and agendamento_id is null and item_id is null and not item_da_comanda and usado_valor is null
         from inbd(14)), inv('u3d'));
-- sem mandar a lista de serviços (vale o que está na comanda): pagamento que não fecha não deixa a linha zerada
insert into inr values ('u3x', tt('finalizar_brinde', jsonb_build_object('id', inag('a14')) || indin(30)));
select chk('finalizar com brinde: pagamento que não fecha não mexe na linha da comanda',
  inmot('u3x') = 'pagamento_diferente'
  and (select status = 'confirmado' from ag_agendamentos where id = inag('a14'))
  and (select count(*) = 2 and sum(preco) = 50 and bool_or(nome = 'Sobrancelha' and preco = 10)
         from ag_agendamento_servicos where agendamento_id = inag('a14'))
  and (select status = 'disponivel' and item_id is null from inbd(14)), inv('u3x'));
-- com um produto na comanda: a comissão do produto e a do corte não mudam por causa do brinde
insert into ag_produtos(barbearia_id, nome, preco, comissao_pct) values (inb(), 'Pomada Teste Brinde', 50, 10);
insert into inr values ('u3e', tt('finalizar_brinde', jsonb_build_object('id', inag('a14'),
  'produtos', jsonb_build_array(jsonb_build_object('produto_id', (select id from ag_produtos where nome = 'Pomada Teste Brinde'),
                                                    'qtd', 1, 'preco_unit', 50))) || indin(90)));
select chk('finalizar com brinde e produto: só a linha do brinde sai de graça; corte e produto com valor e comissão cheios',
  inok('u3e') and (inv('u3e')->>'brinde')::boolean and (inv('u3e')->>'total')::numeric = 90 and (inv('u3e')->>'brinde_valor')::numeric = 10
  and (select total = 90 and desconto = 0 from ag_agendamentos where id = inag('a14'))
  and (select i.valor_final = 40 and i.comissao_valor = round(40 * i.comissao_pct / 100, 2)
         from ag_agendamento_servicos i where i.agendamento_id = inag('a14') and i.nome = 'Corte de cabelo')
  and (select i.nome = 'Sobrancelha (brinde do app)' and i.preco = 0 and i.valor_final = 0 and coalesce(i.comissao_valor, 0) = 0
         from ag_agendamento_servicos i where i.id = (select item_id from inbd(14)))
  and (select v.valor_final = 50 and v.comissao_pct = 10 and v.comissao_valor = 5 from ag_vendas_produtos v where v.agendamento_id = inag('a14'))
  and (select status = 'usado' and item_da_comanda and usado_valor = 10 from inbd(14)), inv('u3e'));
-- 6d. só vale uma vez
insert into inr values ('a14b', inmarca('Ryan', ag_hoje() + 1, inlivre('Ryan', ag_hoje() + 1), 14));
insert into inr values ('u4', tt('finalizar_brinde', jsonb_build_object('id', inag('a14b')) || indin(40)));
insert into inr values ('u4b', tt('finalizar_brinde', jsonb_build_object('id', inag('a16')) || indin(40)));
insert into inr values ('u4c', tt('finalizar_brinde', jsonb_build_object('id', gen_random_uuid())));
select chk('finalizar com brinde: brinde já usado, cliente sem brinde e horário que não existe não passam',
  inok('a14b') and inmot('u4') = 'brinde_indisponivel' and inmot('u4b') = 'brinde_indisponivel' and inmot('u4c') = 'nao_encontrado'
  and (select status = 'confirmado' from ag_agendamentos where id = inag('a14b'))
  and (select status = 'confirmado' from ag_agendamentos where id = inag('a16')),
  jsonb_build_array(inv('u4'), inv('u4b'), inv('u4c')));
-- 6e. a comanda finalizada com o brinde é apagada: o brinde volta
delete from ag_agendamentos where id = inag('a14');
select chk('apagar a comanda devolve o brinde', (select status = 'disponivel' and agendamento_id is null from inbd(14)));
-- 6f. brinde vencido
update ag_app_brindes set expira_em = ag_hoje() - 1 where barbearia_id = inb() and chave = inch(14);
insert into inr values ('u5', tt('finalizar_brinde', jsonb_build_object('id', inag('a14b')) || indin(40)));
insert into inr values ('u5k', tt('app_marcas', jsonb_build_object('data', ag_hoje() + 1)));
insert into inr values ('u5b', inbr(14, 'c14', true));
select chk('brinde vencido: não entra na comanda, some das marcas e o cliente vê "vencido"',
  inmot('u5') = 'brinde_indisponivel' and inv('u5k')#>array['chaves', inch(14), 'brinde'] is null
  and (inv('u5k')#>>array['chaves', inch(14), 'app'])::boolean
  and inv('u5b')#>>'{brinde,status}' = 'vencido' and not (inv('u5b')->>'novo')::boolean, jsonb_build_array(inv('u5'), inv('u5k'), inv('u5b')));

-- ---------------------------------------------------------------- 7. brinde em reais
insert into inr values ('v0', tt('app_brinde_salvar', '{"brinde_tipo":"valor","brinde_valor":"15","brinde_validade_dias":"60"}'));
insert into inr values ('v0e', to_jsonb(ag_app_estado(inb())));
select chk('ajustes: R$ 15,00 de desconto por 60 dias; quem já tinha ganho continua com o brinde antigo',
  inok('v0') and inv('v0')->>'oferta' = 'R$ 15,00 de desconto' and inv('v0e')->>'oferta' = 'R$ 15,00 de desconto'
  and (select texto = 'Sobrancelha grátis' and tipo = 'servico' from inbd(10)), inv('v0'));
insert into inr values ('a19', inmarca('Saulo', ag_hoje(), inlivre('Saulo', ag_hoje()), 19));
insert into inr values ('a20', inmarca('Saulo', ag_hoje(), inlivre('Saulo', ag_hoje()), 20));
insert into inr values ('l19', inliga(19, 'c19'));
insert into inr values ('l20', inliga(20, 'c20'));
insert into inr values ('b19', inbr(19, 'c19', true));
insert into inr values ('b20', inbr(20, 'c20', true));
select chk('site: brinde em reais ganho (vale 60 dias)', inok('a19') and inok('a20')
  and (inv('b19')->>'novo')::boolean and inv('b19')#>>'{brinde,texto}' = 'R$ 15,00 de desconto'
  and (inv('b19')#>>'{brinde,expira_em}')::date = ag_hoje() + 60
  and (select tipo = 'valor' and valor = 15 and servico_id is null from inbd(19)), inv('b19'));
-- comanda já paga online (R$ 40): com o brinde o total ficaria menor que o pago; o banco recusa e nada muda
insert into ag_pagamentos(barbearia_id, agendamento_id, data, forma_nome, valor, checkout_id)
values (inb(), inag('a19'), ag_hoje(), 'Pix online', 40, gen_random_uuid());
insert into inr values ('v1o', tt('finalizar_brinde', jsonb_build_object('id', inag('a19'))));
select chk('comanda paga online: usar o brinde em reais é recusado e o brinde continua guardado',
  inmot('v1o') = 'pago_online_maior'
  and (select status = 'confirmado' from ag_agendamentos where id = inag('a19'))
  and (select status = 'disponivel' and agendamento_id is null from inbd(19)), inv('v1o'));
delete from ag_pagamentos where agendamento_id = inag('a19') and checkout_id is not null;
insert into inr values ('v1', tt('finalizar_brinde', jsonb_build_object('id', inag('a19'), 'desconto', 5) || indin(20)));
select chk('finalizar com brinde em reais: soma ao desconto dado na mão (40 − 5 − 15 = 20)',
  inok('v1') and (inv('v1')->>'brinde')::boolean and (inv('v1')->>'total')::numeric = 20 and (inv('v1')->>'brinde_valor')::numeric = 15
  and (select total = 20 and desconto = 20 from ag_agendamentos where id = inag('a19'))
  and (select count(*) = 1 from ag_agendamento_servicos where agendamento_id = inag('a19'))
  and (select status = 'usado' and usado_valor = 15 and item_id is null from inbd(19)), inv('v1'));
-- comanda de R$ 0: finaliza, mas o brinde continua guardado
insert into inr values ('v2', tt('finalizar_brinde', jsonb_build_object('id', inag('a20'),
  'servicos', jsonb_build_array(jsonb_build_object('nome', 'Cortesia', 'preco', 0)))));
select chk('finalizar com brinde em reais numa comanda de R$ 0: finaliza e o brinde continua guardado',
  inok('v2') and not (inv('v2')->>'brinde')::boolean and (inv('v2')->>'total')::numeric = 0
  and (select status = 'concluido' from ag_agendamentos where id = inag('a20'))
  and (select status = 'disponivel' and agendamento_id is null from inbd(20)), inv('v2'));

-- ---------------------------------------------------------------- 8. os números do painel e desligar o brinde
insert into inr values ('p1', tt('app_brinde'));
select chk('painel: brindes ganhos e usados, instalações do mês e por profissional',
  inok('p1') and (inv('p1')#>>'{brindes,ganhos}')::int = 6 and (inv('p1')#>>'{brindes,usados}')::int = 1
  and (inv('p1')#>>'{brindes,vencidos}')::int = 1 and (inv('p1')#>>'{brindes,disponiveis}')::int = 4
  and (inv('p1')#>>'{brindes,valor_usado}')::numeric = 15
  and (inv('p1')#>>'{instalacoes,total}')::int = 6 and (inv('p1')#>>'{instalacoes,mes}')::int = 6
  and (inv('p1')#>>'{instalacoes,mes_passado}')::int = 0
  and (select (e->>'mes')::int = 1 and (e->>'total')::int = 1 from jsonb_array_elements(inv('p1')->'por_profissional') e
        where e->>'barbeiro_id' = inbarb('Ryan')::text)
  and (select (e->>'mes')::int = 3 from jsonb_array_elements(inv('p1')->'por_profissional') e
        where e->>'barbeiro_id' = inbarb('Saulo')::text)
  and (select (e->>'mes')::int = 2 and e->>'nome' is null from jsonb_array_elements(inv('p1')->'por_profissional') e
        where e->>'barbeiro_id' is null)
  and jsonb_array_length(inv('p1')->'ultimos') = 6
  and exists(select 1 from jsonb_array_elements(inv('p1')->'ultimos') e
              where e->>'cliente' = 'Cliente Brinde 19' and e->>'status' = 'usado' and (e->>'usado_valor')::numeric = 15)
  and exists(select 1 from jsonb_array_elements(inv('p1')->'ultimos') e where e->>'status' = 'vencido'), inv('p1'));
insert into inr values ('d1', tt('app_brinde_salvar', '{"brinde_ativo":false}'));
insert into inr values ('d2', to_jsonb(ag_app_estado(inb())));
insert into inr values ('l21', inliga(21, 'c21'));
insert into inr values ('d3', inbr(21, 'c21', true));
insert into inr values ('d4', inbr(10, 'c10', true));
select chk('brinde desligado: ninguém novo ganha (a instalação continua contando) e quem já ganhou continua com o brinde',
  inok('d1') and inv('d1')->>'oferta' is null and inv('d2')->>'oferta' is null
  and inok('d3') and not (inv('d3')->>'novo')::boolean and inv('d3')->'brinde' = 'null'::jsonb and inv('d3')->>'falta' is null
  and (select id is null from inbd(21)) and exists(select 1 from ag_app_instalacoes where chave = inch(21))
  and inv('d4')#>>'{brinde,status}' = 'disponivel', jsonb_build_array(inv('d1'), inv('d3'), inv('d4')));
update ag_app_config set modo = 'desligado' where barbearia_id = inb();
insert into inr values ('d5', inbr(10, 'c10', true));
insert into inr values ('d5e', to_jsonb(ag_app_estado(inb(), intok(10))));
insert into inr values ('d5v', to_jsonb(ag_app_estado(inb(), intok(14))));   -- o brinde dele venceu
insert into inr values ('a10', inmarca('Saulo', ag_hoje() + 2, inlivre('Saulo', ag_hoje() + 2), 10));
insert into inr values ('d6', tt('finalizar_brinde', jsonb_build_object('id', inag('a10')) || indin(40)));
select chk('app desligado: o brinde que o cliente já ganhou ainda aparece para ele e ainda vale na comanda',
  inok('d5') and inv('d5')#>>'{brinde,status}' = 'disponivel' and inok('a10') and (inv('d5e')->>'brinde')::boolean
  and not (inv('d5e')->>'ligado')::boolean and not (inv('d5v')->>'brinde')::boolean
  and inok('d6') and (inv('d6')->>'brinde')::boolean and (select status = 'usado' from inbd(10)), jsonb_build_array(inv('d5'), inv('d6')));

-- ---------------------------------------------------------------- 9. rodar a 035 de novo não muda nada (conferido pelo rodar.sh) e limpeza
create temp table in_ch as select inch(n) ch from generate_series(10, 29) n;
delete from ag_app_brindes where barbearia_id = inb() and chave in (select ch from in_ch);
delete from ag_app_instalacoes where barbearia_id = inb() and chave in (select ch from in_ch);
delete from ag_app_fila where barbearia_id = inb() and chave in (select ch from in_ch);
delete from ag_app_inscricoes where barbearia_id = inb() and chave in (select ch from in_ch);
delete from ag_app_novos where barbearia_id = inb() and chave in (select ch from in_ch);
delete from ag_cli_sessoes where barbearia_id = inb() and chave in (select ch from in_ch);
delete from ag_fila_espera where barbearia_id = inb() and cliente_chave in (select ch from in_ch);
delete from ag_wa_saida where barbearia_id = inb() and ag_chave(telefone) in (select ch from in_ch);
delete from ag_pagamentos where agendamento_id in
  (select id from ag_agendamentos where barbearia_id = inb() and cliente_chave in (select ch from in_ch));
delete from ag_notificacoes where barbearia_id = inb() and ref_id in
  (select id from ag_agendamentos where barbearia_id = inb() and cliente_chave in (select ch from in_ch));
delete from ag_notificacoes where barbearia_id = inb() and tipo = 'fila' and criado_em > now() - interval '1 hour';
delete from ag_vendas_produtos where agendamento_id in
  (select id from ag_agendamentos where barbearia_id = inb() and cliente_chave in (select ch from in_ch));
delete from ag_produtos where barbearia_id = inb() and nome = 'Pomada Teste Brinde';
delete from ag_agendamento_servicos where agendamento_id in
  (select id from ag_agendamentos where barbearia_id = inb() and cliente_chave in (select ch from in_ch));
delete from ag_agendamentos where barbearia_id = inb() and cliente_chave in (select ch from in_ch);
delete from ag_clientes where barbearia_id = inb() and chave in (select ch from in_ch);
delete from ag_app_config;
insert into ag_app_config select * from incfg0;
update ag_config c set cliente_area = o.cliente_area from incli0 o where c.barbearia_id = o.barbearia_id;
select chk('limpeza: nada dos clientes de mentira ficou e os ajustes voltaram como estavam',
  not exists(select 1 from ag_app_brindes) and not exists(select 1 from ag_app_instalacoes)
  and not exists(select 1 from ag_app_inscricoes) and not exists(select 1 from ag_app_fila)
  and not exists(select 1 from ag_produtos where nome = 'Pomada Teste Brinde')
  and not exists(select 1 from ag_agendamentos where barbearia_id = inb() and cliente_chave in (select ch from in_ch))
  and not exists(select 1 from ag_cli_sessoes where barbearia_id = inb() and chave in (select ch from in_ch))
  and not exists(select 1 from ag_fila_espera where barbearia_id = inb() and cliente_chave in (select ch from in_ch))
  and (select modo = 'desligado' and not brinde_ativo from ag_app_config where barbearia_id = inb()));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
