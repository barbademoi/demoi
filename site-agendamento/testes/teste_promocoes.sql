\set QUIET on
-- ===== Promoção de segunda a quarta (029) =====
-- Roda depois de teste_mensagens_clube.sql, com a 029 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Usa tt e chk (teste_local.sql) e te/te_entrar (teste_equipe.sql), que continuam valendo nesta sessão.
-- A Lu Equipe (11900000520, senha tesoura5, sem Configurações) vem de teste_vagas_credito.sql.
-- Telefones de mentira 11900000810 a 11900000819 (nenhum outro teste usa).
-- Painel: semana que começa na segunda daqui a 22 semanas ou mais (nenhum outro teste usa), com o Ryan.
-- Site: segunda 28/12 e quinta 31/12 (dentro dos dias que o site abre), com o Zé Lucas às 17:45.
-- O Saulo fica fora da promoção (o Davi e o Rangel têm preço próprio no corte; o Rael não faz corte).
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table pm_r(k text primary key, v jsonb);
create or replace function pmr(p text) returns jsonb language sql as $$ select v from pm_r where k = p $$;
create or replace function pmok(k text) returns boolean language sql as $$ select coalesce((pmr(k)->>'ok')::boolean, false) $$;
create or replace function pmmot(k text) returns text language sql as $$ select pmr(k)->>'motivo' $$;
create or replace function pmb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function pmbarb(n text) returns uuid language sql as
$$ select id from ag_barbeiros where barbearia_id = pmb() and nome = n $$;
create or replace function pmserv(n text) returns uuid language sql as
$$ select id from ag_servicos where barbearia_id = pmb() and nome = n $$;
-- segunda-feira daqui a 22 semanas ou mais (+k dias: 1 = terça, 2 = quarta, 3 = quinta)
create or replace function pmseg(k int default 0) returns date language sql as
$$ select ag_hoje() + 154 + ((1 - extract(dow from ag_hoje() + 154)::int + 7) % 7) + k $$;
-- os preços da promoção pelo nome do serviço: {"Corte de cabelo": 30}
create or replace function pmprecos(p jsonb) returns jsonb language sql as
$$ select jsonb_object_agg(pmserv(e.key), e.value) from jsonb_each(p) e $$;
-- o maior preço normal de um serviço (o da tabela ou o de algum profissional)
create or replace function pmmax(n text) returns numeric language sql as
$$ select greatest(s.preco, coalesce((select max(bs.preco) from ag_barbeiro_servico bs where bs.servico_id = s.id), 0))
     from ag_servicos s where s.id = pmserv(n) $$;
create or replace function pmsalvar(p jsonb) returns jsonb language sql as $$ select tt('promo_salvar', p) $$;
create or replace function pmid() returns uuid language sql as $$ select (pmr('a')->'promo'->>'id')::uuid $$;
create or replace function pmpreco(p_barb text, p_serv text, p_dia date, p_ini text) returns numeric language sql as
$$ select ag_promo_preco(pmb(), pmbarb(p_barb), pmserv(p_serv), p_dia, p_ini::time) $$;
-- marca pelo painel (dono) para o Ryan e devolve a resposta
create or replace function pmag(p_tel text, p_dia date, p_ini text, p_servs text[]) returns jsonb language sql as
$$ select tt('agendar', jsonb_build_object('barbeiro_id', pmbarb('Ryan'), 'data', p_dia, 'inicio', p_ini,
     'servicos', (select jsonb_agg(pmserv(x) order by o) from unnest(p_servs) with ordinality u(x, o)),
     'cliente_nome', 'Cliente Promo', 'cliente_telefone', p_tel, 'atraso_ok', true)) $$;
create or replace function pmagid(k text) returns uuid language sql as
$$ select coalesce((pmr(k)->'criados'->0->>'id')::uuid, (pmr(k)->>'id')::uuid) $$;
-- os serviços de um agendamento com o preço: "Corte de cabelo 30.00 + Sobrancelha 5.00"
create or replace function pmitens(p_id uuid) returns text language sql as
$$ select string_agg(nome || ' ' || preco::text, ' + ' order by nome) from ag_agendamento_servicos where agendamento_id = p_id $$;
create or replace function pmrem(k text, p_barb text, p_dia date, p_ini text) returns jsonb language sql as
$$ select tt('remarcar', jsonb_build_object('id', pmagid(k), 'barbeiro_id', pmbarb(p_barb), 'data', p_dia, 'inicio', p_ini)) $$;
create temp table pm_ch as select ag_chave('119000008' || lpad(g::text, 2, '0')) as ch from generate_series(10, 19) g;
create temp table pm_cfg as select * from ag_config where barbearia_id = pmb();

-- ---------------------------------------------------------------- 0) preparação
update ag_config set dias_a_frente = 30, antecedencia_min = 0 where barbearia_id = pmb();
update ag_barbeiros set ativo = true, site = true where barbearia_id = pmb() and nome in ('Ryan', 'Zé Lucas', 'Saulo');
insert into pm_r values ('lista0', tt('promos'));
select chk('promoções: a lista começa vazia', pmok('lista0') and jsonb_array_length(pmr('lista0')->'promos') = 0, pmr('lista0'));

-- ---------------------------------------------------------------- 1) o que não pode
insert into pm_r values ('v_sem_serv', pmsalvar('{"nome":"Promo","ativo":true}'));
insert into pm_r values ('v_nome', pmsalvar(jsonb_build_object('nome', '  ', 'precos', pmprecos('{"Corte de cabelo":30}'))));
insert into pm_r values ('v_nome_longo', pmsalvar(jsonb_build_object('nome', repeat('x', 61), 'precos', pmprecos('{"Corte de cabelo":30}'))));
insert into pm_r values ('v_dias', pmsalvar(jsonb_build_object('dias', '[]'::jsonb, 'precos', pmprecos('{"Corte de cabelo":30}'))));
insert into pm_r values ('v_dias7', pmsalvar(jsonb_build_object('dias', '[1,7]'::jsonb, 'precos', pmprecos('{"Corte de cabelo":30}'))));
insert into pm_r values ('v_hora1', pmsalvar(jsonb_build_object('hora_ini', '09:00', 'precos', pmprecos('{"Corte de cabelo":30}'))));
insert into pm_r values ('v_hora2', pmsalvar(jsonb_build_object('hora_ini', '12:00', 'hora_fim', '09:00',
  'precos', pmprecos('{"Corte de cabelo":30}'))));
insert into pm_r values ('v_data', pmsalvar(jsonb_build_object('data_ini', '2027-02-10', 'data_fim', '2027-02-01',
  'precos', pmprecos('{"Corte de cabelo":30}'))));
insert into pm_r values ('v_data2', pmsalvar(jsonb_build_object('data_ini', '2027-02-30', 'precos', pmprecos('{"Corte de cabelo":30}'))));
insert into pm_r values ('v_barb', pmsalvar(jsonb_build_object('barbeiros', '["nao-e-id"]'::jsonb,
  'precos', pmprecos('{"Corte de cabelo":30}'))));
insert into pm_r values ('v_barb2', pmsalvar(jsonb_build_object('barbeiros', jsonb_build_array(gen_random_uuid()),
  'precos', pmprecos('{"Corte de cabelo":30}'))));
insert into pm_r values ('v_clube', pmsalvar(jsonb_build_object('precos', pmprecos('{"Cabelo Clube":10}'))));
insert into pm_r values ('v_preco', pmsalvar(jsonb_build_object('precos', pmprecos('{"Corte de cabelo":"abc"}'))));
insert into pm_r values ('v_preco_neg', pmsalvar(jsonb_build_object('precos', pmprecos('{"Corte de cabelo":-5}'))));
insert into pm_r values ('v_maior', pmsalvar(jsonb_build_object('precos',
  jsonb_build_object(pmserv('Corte de cabelo')::text, pmmax('Corte de cabelo')))));
insert into pm_r values ('v_serv', pmsalvar(jsonb_build_object('precos', jsonb_build_object(gen_random_uuid()::text, 10))));
insert into pm_r values ('v_id', pmsalvar(jsonb_build_object('id', gen_random_uuid(), 'nome', 'Outra')));
insert into pm_r values ('v_ativo', pmsalvar(jsonb_build_object('ativo', 'sim', 'precos', pmprecos('{"Corte de cabelo":30}'))));
select chk('validação: sem serviço, nome, dias, horário, período, profissional, clube, preço e id',
  pmmot('v_sem_serv') = 'promo_servicos' and pmmot('v_nome') = 'promo_nome' and pmmot('v_nome_longo') = 'promo_nome'
  and pmmot('v_dias') = 'promo_dias' and pmmot('v_dias7') = 'promo_dias'
  and pmmot('v_hora1') = 'promo_hora' and pmmot('v_hora2') = 'promo_hora'
  and pmmot('v_data') = 'promo_data' and pmmot('v_data2') = 'promo_data'
  and pmmot('v_barb') = 'barbeiro' and pmmot('v_barb2') = 'barbeiro'
  and pmmot('v_clube') = 'promo_clube' and pmr('v_clube')->>'servico' = 'Cabelo Clube'
  and pmmot('v_preco') = 'promo_preco' and pmmot('v_preco_neg') = 'promo_preco'
  and pmmot('v_maior') = 'promo_preco_maior' and (pmr('v_maior')->>'preco_normal')::numeric = pmmax('Corte de cabelo')
  and pmmot('v_serv') = 'promo_servicos' and pmmot('v_id') = 'nao_encontrado' and pmmot('v_ativo') = 'promo_ativo'
  and not exists(select 1 from ag_promocoes where barbearia_id = pmb()),
  (select jsonb_object_agg(k, v->>'motivo') from pm_r where k like 'v\_%'));

-- ---------------------------------------------------------------- 2) cria a promoção
insert into pm_r values ('a', pmsalvar(jsonb_build_object('nome', 'Promoção de segunda a quarta', 'ativo', true,
  'dias', '[3, 1, 2, 2]'::jsonb, 'barbeiros', jsonb_build_array(pmbarb('Ryan'), pmbarb('Zé Lucas')),
  'precos', pmprecos('{"Corte de cabelo": 30, "Sobrancelha": "5"}'))));
insert into pm_r values ('lista1', tt('promos'));
select chk('cria: grava nome, dias em ordem sem repetir, profissionais e preços',
  pmok('a') and pmr('a')->'promo'->>'nome' = 'Promoção de segunda a quarta' and (pmr('a')->'promo'->>'ativo')::boolean
  and pmr('a')->'promo'->'dias' = '[1, 2, 3]'::jsonb and jsonb_array_length(pmr('a')->'promo'->'barbeiros') = 2
  and (pmr('a')->'promo'->'precos'->>pmserv('Corte de cabelo')::text)::numeric = 30
  and (pmr('a')->'promo'->'precos'->>pmserv('Sobrancelha')::text)::numeric = 5
  and pmr('a')->'promo'->>'hora_ini' is null and pmr('a')->'promo'->>'data_fim' is null
  and not (pmr('a')->'promo'->>'vencida')::boolean
  and jsonb_array_length(pmr('lista1')->'promos') = 1 and pmr('lista1')->'promos'->0->>'id' = pmid()::text, pmr('a'));

select chk('preço da promoção: segunda, terça e quarta com Ryan e Zé Lucas; quinta, Saulo e Barba sem promoção',
  pmpreco('Ryan', 'Corte de cabelo', pmseg(0), '09:00') = 30 and pmpreco('Ryan', 'Corte de cabelo', pmseg(1), '18:00') = 30
  and pmpreco('Zé Lucas', 'Corte de cabelo', pmseg(2), '10:00') = 30 and pmpreco('Ryan', 'Sobrancelha', pmseg(0), '09:00') = 5
  and pmpreco('Ryan', 'Corte de cabelo', pmseg(3), '09:00') is null
  and pmpreco('Saulo', 'Corte de cabelo', pmseg(0), '09:00') is null
  and pmpreco('Ryan', 'Barba', pmseg(0), '09:00') is null,
  jsonb_build_object('seg', pmpreco('Ryan', 'Corte de cabelo', pmseg(0), '09:00'), 'qui', pmpreco('Ryan', 'Corte de cabelo', pmseg(3), '09:00')));

select chk('membro paga o menor entre o desconto de membro e a promoção; clube continua zero',
  ag_preco_p(pmb(), pmbarb('Ryan'), pmserv('Corte de cabelo'), true, pmseg(0), '09:00') = 30
  and ag_preco_p(pmb(), pmbarb('Ryan'), pmserv('Corte de cabelo'), false, pmseg(3), '09:00') = 40
  and ag_preco_p(pmb(), pmbarb('Ryan'), pmserv('Cabelo Clube'), false, pmseg(0), '09:00') = 0);
update ag_servicos set desconto_clube = 50 where id = pmserv('Corte de cabelo');
select chk('membro com 50% de desconto paga 20 (menor que os 30 da promoção); quem não é membro paga 30',
  ag_preco_p(pmb(), pmbarb('Ryan'), pmserv('Corte de cabelo'), true, pmseg(0), '09:00') = 20
  and ag_preco_p(pmb(), pmbarb('Ryan'), pmserv('Corte de cabelo'), false, pmseg(0), '09:00') = 30);
update ag_servicos set desconto_clube = 0 where id = pmserv('Corte de cabelo');

-- ---------------------------------------------------------------- 3) agendar pelo painel e pelo site
insert into pm_r values ('p_seg', pmag('11900000811', pmseg(0), '09:00', array['Corte de cabelo']));
insert into pm_r values ('p_qui', pmag('11900000812', pmseg(3), '09:00', array['Corte de cabelo']));
insert into pm_r values ('p_ter', pmag('11900000815', pmseg(1), '14:00', array['Corte de cabelo', 'Sobrancelha']));
select chk('painel: segunda e terça com o preço da promoção, quinta com o normal',
  pmok('p_seg') and pmok('p_qui') and pmok('p_ter')
  and pmitens(pmagid('p_seg')) = 'Corte de cabelo 30.00' and pmitens(pmagid('p_qui')) = 'Corte de cabelo 40.00'
  and pmitens(pmagid('p_ter')) = 'Corte de cabelo 30.00 + Sobrancelha 5.00',
  jsonb_build_object('seg', pmr('p_seg'), 'qui', pmr('p_qui'), 'ter', pmitens(pmagid('p_ter'))));

insert into pm_r values ('s_seg', ag_agendar(pmb(), pmbarb('Zé Lucas'), date '2026-12-28', '17:45', 'Paula Promo', '11900000813',
  pmserv('Corte de cabelo'), pmserv('Sobrancelha'), null::text)::jsonb);
insert into pm_r values ('s_qui', ag_agendar(pmb(), pmbarb('Zé Lucas'), date '2026-12-31', '17:45', 'Pedro Promo', '11900000814',
  pmserv('Corte de cabelo'), null::uuid, null::text)::jsonb);
select chk('site: segunda com a promoção (corte e adicional), quinta com o preço normal',
  pmok('s_seg') and pmok('s_qui')
  and pmitens(pmagid('s_seg')) = 'Corte de cabelo 30.00 + Sobrancelha 5.00'
  and pmitens(pmagid('s_qui')) = 'Corte de cabelo 40.00',
  jsonb_build_object('seg', pmr('s_seg'), 'qui', pmr('s_qui')));

-- ---------------------------------------------------------------- 4) comanda em aberto: serviço novo entra com a promoção
insert into pm_r values ('c1', tt('comanda_salvar', jsonb_build_object('id', pmagid('p_seg'),
  'servicos', jsonb_build_array(pmserv('Corte de cabelo'), pmserv('Sobrancelha'), pmserv('Pezinho / acabamento')))));
select chk('comanda: na segunda, a sobrancelha entra por 5 (promoção) e o pezinho pelo normal',
  pmok('c1') and pmitens(pmagid('p_seg')) = 'Corte de cabelo 30.00 + Pezinho / acabamento 15.00 + Sobrancelha 5.00',
  jsonb_build_object('r', pmr('c1'), 'itens', pmitens(pmagid('p_seg'))));

-- ---------------------------------------------------------------- 5) remarcar
insert into pm_r values ('r1', pmrem('p_qui', 'Ryan', pmseg(0), '10:00'));
select chk('remarcar de quinta para segunda: o corte cai de 40 para 30 e a resposta mostra antes e depois',
  pmok('r1') and pmitens(pmagid('p_qui')) = 'Corte de cabelo 30.00'
  and (pmr('r1')->>'preco_antes')::numeric = 40 and (pmr('r1')->>'preco')::numeric = 30, pmr('r1'));
update ag_agendamento_servicos set preco = 25 where agendamento_id = pmagid('p_qui');
insert into pm_r values ('r2', pmrem('p_qui', 'Ryan', pmseg(1), '10:00'));
select chk('remarcar de segunda para terça (mesma promoção): o preço combinado não muda',
  pmok('r2') and pmitens(pmagid('p_qui')) = 'Corte de cabelo 25.00'
  and (pmr('r2')->>'preco_antes')::numeric = 25 and (pmr('r2')->>'preco')::numeric = 25, pmr('r2'));
insert into pm_r values ('r3', pmrem('p_qui', 'Ryan', pmseg(3), '10:00'));
select chk('remarcar de terça para quinta: volta ao preço normal',
  pmok('r3') and pmitens(pmagid('p_qui')) = 'Corte de cabelo 40.00' and (pmr('r3')->>'preco')::numeric = 40, pmr('r3'));
insert into pm_r values ('r4', pmrem('p_qui', 'Saulo', pmseg(0), '10:00'));
select chk('remarcar para segunda com quem não está na promoção: preço normal',
  pmok('r4') and pmitens(pmagid('p_qui')) = 'Corte de cabelo 40.00', jsonb_build_object('r', pmr('r4'), 'itens', pmitens(pmagid('p_qui'))));
insert into pm_r values ('r5', pmrem('p_qui', 'Ryan', pmseg(0), '10:00'));
select chk('trocar de profissional para quem está na promoção: preço da promoção',
  pmok('r5') and pmitens(pmagid('p_qui')) = 'Corte de cabelo 30.00', pmr('r5'));

-- Meus horários (site): o cliente remarca e o site recebe o valor antes e depois
update ag_config set cliente_area = true, cliente_remarcar = true, remarcar_antecedencia_min = 0 where barbearia_id = pmb();
insert into ag_cli_sessoes(barbearia_id, chave, hash, origem, expira_em)
values (pmb(), ag_chave('11900000814'), ag_cli_hash('C1.' || repeat('a1', 24)), 'codigo', now() + interval '1 day');
insert into pm_r values ('cr1', ag_cli_remarcar(pmb(), 'C1.' || repeat('a1', 24), pmagid('s_qui'), pmbarb('Zé Lucas'), date '2026-12-28',
  (select h::time from ag_cli_livres(pmb(), pmbarb('Zé Lucas'), date '2026-12-28',
                                      ag_cli_dur(pmagid('s_qui'), pmbarb('Zé Lucas')), pmagid('s_qui')) h limit 1))::jsonb);
select chk('Meus horários: remarcar de quinta para segunda cai de 40 para 30 e o site recebe o valor antes e depois',
  pmok('cr1') and pmitens(pmagid('s_qui')) = 'Corte de cabelo 30.00'
  and (pmr('cr1')->>'preco_antes')::numeric = 40 and (pmr('cr1')->>'preco')::numeric = 30, pmr('cr1'));

-- ---------------------------------------------------------------- 6) horário, período, desligar
insert into pm_r values ('h', pmsalvar(jsonb_build_object('id', pmid(), 'hora_ini', '08:30', 'hora_fim', '12:00')));
select chk('horário: só vale para quem começa das 08:30 às 12:00 (12:00 já não vale); o resto fica como estava',
  pmok('h') and pmr('h')->'promo'->>'hora_ini' = '08:30' and pmr('h')->'promo'->>'hora_fim' = '12:00'
  and pmr('h')->'promo'->'dias' = '[1, 2, 3]'::jsonb and jsonb_array_length(pmr('h')->'promo'->'barbeiros') = 2
  and pmpreco('Ryan', 'Corte de cabelo', pmseg(0), '09:00') = 30 and pmpreco('Ryan', 'Corte de cabelo', pmseg(0), '11:45') = 30
  and pmpreco('Ryan', 'Corte de cabelo', pmseg(0), '12:00') is null and pmpreco('Ryan', 'Corte de cabelo', pmseg(0), '14:00') is null,
  pmr('h'));
insert into pm_r values ('h2', pmsalvar(jsonb_build_object('id', pmid(), 'hora_ini', '', 'hora_fim', '')));
select chk('horário apagado: vale o dia todo de novo',
  pmok('h2') and pmr('h2')->'promo'->>'hora_ini' is null and pmpreco('Ryan', 'Corte de cabelo', pmseg(0), '14:00') = 30, pmr('h2'));

insert into pm_r values ('site1', ag_promos_site(pmb())::jsonb);
select chk('site: mostra a promoção ligada com os 2 serviços e os 2 profissionais',
  jsonb_array_length(pmr('site1')) = 1 and pmr('site1')->0->>'nome' = 'Promoção de segunda a quarta'
  and not (pmr('site1')->0->>'todos')::boolean and jsonb_array_length(pmr('site1')->0->'barbeiros') = 2
  and (pmr('site1')->0->'precos'->>pmserv('Corte de cabelo')::text)::numeric = 30
  and (select count(*) from jsonb_object_keys(pmr('site1')->0->'precos')) = 2
  and pmr('site1')->0->'dias' = '[1, 2, 3]'::jsonb, pmr('site1'));
update ag_barbeiros set site = false where id = pmbarb('Ryan');
insert into pm_r values ('site2', ag_promos_site(pmb())::jsonb);
update ag_barbeiros set site = true where id = pmbarb('Ryan');
update ag_servicos set site = false where id = pmserv('Sobrancelha');
insert into pm_r values ('site3', ag_promos_site(pmb())::jsonb);
update ag_servicos set site = true where id = pmserv('Sobrancelha');
select chk('site: profissional ou serviço fora do site não aparece na promoção',
  jsonb_array_length(pmr('site2')->0->'barbeiros') = 1 and pmr('site2')->0->'barbeiros'->>0 = pmbarb('Zé Lucas')::text
  and (select count(*) from jsonb_object_keys(pmr('site3')->0->'precos')) = 1
  and pmr('site3')->0->'precos' ? pmserv('Corte de cabelo')::text,
  jsonb_build_object('site2', pmr('site2'), 'site3', pmr('site3')));

insert into pm_r values ('venc', pmsalvar(jsonb_build_object('id', pmid(), 'data_ini', '2026-11-01', 'data_fim', '2026-12-14')));
insert into pm_r values ('venc_lista', tt('promos'));
insert into pm_r values ('venc_site', ag_promos_site(pmb())::jsonb);
select chk('período vencido: o painel mostra "vencida", o site esconde e o preço volta ao normal',
  pmok('venc') and (pmr('venc_lista')->'promos'->0->>'vencida')::boolean and jsonb_array_length(pmr('venc_site')) = 0
  and pmpreco('Ryan', 'Corte de cabelo', pmseg(0), '09:00') is null
  and ag_promo_preco(pmb(), pmbarb('Ryan'), pmserv('Corte de cabelo'), date '2026-12-14', '09:00') = 30,
  jsonb_build_object('lista', pmr('venc_lista'), 'site', pmr('venc_site')));
insert into pm_r values ('venc2', pmsalvar(jsonb_build_object('id', pmid(), 'data_ini', '', 'data_fim', '')));
insert into pm_r values ('off', pmsalvar(jsonb_build_object('id', pmid(), 'ativo', false)));
insert into pm_r values ('off_site', ag_promos_site(pmb())::jsonb);
select chk('desligar: só o botão (id e ativo) desliga, o site esconde e o preço volta ao normal',
  pmok('venc2') and pmok('off') and not (pmr('off')->'promo'->>'ativo')::boolean
  and (pmr('off')->'promo'->'precos'->>pmserv('Corte de cabelo')::text)::numeric = 30
  and jsonb_array_length(pmr('off_site')) = 0 and pmpreco('Ryan', 'Corte de cabelo', pmseg(0), '09:00') is null,
  pmr('off'));
insert into pm_r values ('on', pmsalvar(jsonb_build_object('id', pmid(), 'ativo', true, 'barbeiros', '[]'::jsonb)));
select chk('sem profissional marcado: vale para todos (o Saulo também)',
  pmok('on') and pmpreco('Saulo', 'Corte de cabelo', pmseg(0), '09:00') = 30
  and (ag_promos_site(pmb())::jsonb->0->>'todos')::boolean, pmr('on'));

-- ---------------------------------------------------------------- 7) quem pode
insert into pm_r values ('tk', jsonb_build_object('t', te_entrar('11900000520', 'tesoura5')->>'token'));
insert into pm_r values ('e_lista', te(pmr('tk')->>'t', 'promos'));
insert into pm_r values ('e_salvar', te(pmr('tk')->>'t', 'promo_salvar', jsonb_build_object('id', pmid(), 'ativo', false)));
insert into pm_r values ('e_apagar', te(pmr('tk')->>'t', 'promo_apagar', jsonb_build_object('id', pmid())));
select chk('equipe sem Configurações: vê as promoções, mas não muda nem apaga',
  pmok('e_lista') and jsonb_array_length(pmr('e_lista')->'promos') = 1
  and pmmot('e_salvar') = 'permissao' and pmmot('e_apagar') = 'permissao'
  and (select ativo from ag_promocoes where id = pmid()),
  jsonb_build_object('lista', pmr('e_lista')->'ok', 'salvar', pmr('e_salvar'), 'apagar', pmr('e_apagar')));
select chk('funções novas: só a lista do site pode ser chamada de fora',
  has_function_privilege('anon', 'ag_promos_site(uuid)', 'execute')
  and not has_function_privilege('anon', 'ag_x_promos(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_x_promo_salvar(uuid,jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'ag_x_promo_apagar(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_promo_preco(uuid,uuid,uuid,date,time)', 'execute')
  and not has_function_privilege('anon', 'ag_preco_p(uuid,uuid,uuid,boolean,date,time)', 'execute')
  and not has_function_privilege('anon', 'ag_promo_json(ag_promocoes)', 'execute')
  and not has_table_privilege('anon', 'ag_promocoes', 'select'));

-- ---------------------------------------------------------------- 8) limite e apagar
insert into ag_promocoes(barbearia_id, nome, precos)
select pmb(), 'Extra ' || g, jsonb_build_object(pmserv('Barba')::text, 30) from generate_series(1, 19) g;
insert into pm_r values ('muitas', pmsalvar(jsonb_build_object('nome', 'A vigésima primeira', 'precos', pmprecos('{"Barba":30}'))));
delete from ag_promocoes where barbearia_id = pmb() and nome like 'Extra %';
select chk('no máximo 20 promoções', pmmot('muitas') = 'promo_muitas', pmr('muitas'));
insert into pm_r values ('ap0', tt('promo_apagar', jsonb_build_object('id', gen_random_uuid())));
insert into pm_r values ('ap1', tt('promo_apagar', jsonb_build_object('id', 'nao-e-id')));
insert into pm_r values ('ap2', tt('promo_apagar', jsonb_build_object('id', pmid())));
select chk('apagar: id que não existe responde nao_encontrado; o certo apaga e o preço volta ao normal',
  pmmot('ap0') = 'nao_encontrado' and pmmot('ap1') = 'nao_encontrado' and pmok('ap2')
  and not exists(select 1 from ag_promocoes where barbearia_id = pmb())
  and pmpreco('Ryan', 'Corte de cabelo', pmseg(0), '09:00') is null,
  jsonb_build_object('ap0', pmr('ap0'), 'ap2', pmr('ap2')));

-- ---------------------------------------------------------------- limpeza
delete from ag_wa_saida where barbearia_id = pmb() and chave in (select ch from pm_ch);
delete from ag_cli_sessoes where barbearia_id = pmb() and chave in (select ch from pm_ch);
delete from ag_notificacoes where barbearia_id = pmb() and ref_id in
  (select id from ag_agendamentos where barbearia_id = pmb() and cliente_chave in (select ch from pm_ch));
delete from ag_agendamento_servicos where agendamento_id in
  (select id from ag_agendamentos where barbearia_id = pmb() and cliente_chave in (select ch from pm_ch));
delete from ag_agendamentos where barbearia_id = pmb() and cliente_chave in (select ch from pm_ch);
delete from ag_clientes where barbearia_id = pmb() and chave in (select ch from pm_ch);
update ag_config c set dias_a_frente = o.dias_a_frente, antecedencia_min = o.antecedencia_min,
       cliente_area = o.cliente_area, cliente_remarcar = o.cliente_remarcar, remarcar_antecedencia_min = o.remarcar_antecedencia_min
  from pm_cfg o where c.barbearia_id = o.barbearia_id;
select chk('limpeza: nada dos clientes de mentira ficou, nem promoção, e as configurações voltaram',
  not exists(select 1 from ag_agendamentos where barbearia_id = pmb() and cliente_chave in (select ch from pm_ch))
  and not exists(select 1 from ag_clientes where barbearia_id = pmb() and chave in (select ch from pm_ch))
  and not exists(select 1 from ag_promocoes where barbearia_id = pmb())
  and not exists(select 1 from ag_cli_sessoes where barbearia_id = pmb() and chave in (select ch from pm_ch))
  and (select row(cliente_area, cliente_remarcar, remarcar_antecedencia_min) from ag_config where barbearia_id = pmb())
      is not distinct from (select row(cliente_area, cliente_remarcar, remarcar_antecedencia_min) from pm_cfg)
  and (select dias_a_frente from ag_config where barbearia_id = pmb()) = (select dias_a_frente from pm_cfg));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
