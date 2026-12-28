\set QUIET on
-- ===== 055: "Deixar igual ao Agenda Serviço" (espelho) =====
-- Marcado à mão aqui, alterado aqui, desmarcado aqui e finalizado aqui × o que está lá; o que nunca muda sozinho; e o "Desfazer".
-- Datas relativas a hoje. Clientes de mentira 35 99999-0920 a 0929 e 0960 a 0999.
truncate res;
create temp table ilr(k text primary key, v jsonb);
create or replace function ilb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function ilbarb(n text) returns uuid language sql as $$ select id from ag_barbeiros where nome = n and barbearia_id = ilb() $$;
create or replace function ild(n int) returns date language sql as $$ select ag_hoje() + n $$;
create or replace function iln(k0 text, bloco text, campo text) returns int language sql as $$ select coalesce((v->bloco->>campo)::int, 0) from ilr where k = k0 $$;
create or replace function ilv(k0 text, campo text) returns jsonb language sql as $$ select v->campo from ilr where k = k0 $$;
create or replace function ilas(p text) returns ag_agendamentos language sql as $$ select * from ag_agendamentos where barbearia_id = ilb() and as_id = p order by (status = 'confirmado') desc limit 1 $$;
create or replace function ilcli(p text) returns ag_agendamentos language sql as $$ select * from ag_agendamentos where barbearia_id = ilb() and cliente_nome = p order by criado_em desc limit 1 $$;
create or replace function ilsv(p uuid) returns text language sql as $$ select string_agg(i.nome, '+' order by i.nome) from ag_agendamento_servicos i where i.agendamento_id = p $$;
-- cria um horário no painel: quando foi criado, de onde veio e com quais serviços
create or replace function ilnovo(p_nome text, p_tel text, p_barb text, p_dia date, p_ini time, p_serv text[], p_status text default 'confirmado', p_origem text default 'painel',
  p_as text default null, p_criado timestamptz default now() - interval '3 hours', p_mexido timestamptz default null, p_total numeric default 0, p_lote uuid default null) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform set_config('ag.fut', 'on', true);
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, origem, criado_em, atualizado_em, status, total, as_id, fut_lote,
                              concluido_em, cancelado_em)
  values (ilb(), ilbarb(p_barb), p_nome, p_tel, case when p_tel = '' then 'sem:' || ag_imp_norm(p_nome) else ag_chave(p_tel) end, p_dia, p_ini, p_ini + interval '30 minutes', 30, p_origem,
          p_criado, coalesce(p_mexido, p_criado), p_status, p_total, p_as, p_lote, case when p_status = 'concluido' then coalesce(p_mexido, p_criado) end, case when p_status = 'cancelado' then coalesce(p_mexido, p_criado) end)
  returning id into v;
  insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
  select v, s.id, s.nome, 30, s.preco, case when s.is_adicional then 'adicional' else 'principal' end, s.is_clube, s.preco from ag_servicos s where s.barbearia_id = ilb() and s.nome = any(p_serv);
  if p_status = 'concluido' and p_total > 0 then
    insert into ag_pagamentos(barbearia_id, agendamento_id, data, forma_nome, valor, taxa_pct, taxa_valor) values (ilb(), v, p_dia, 'Dinheiro', p_total, 0, 0);
  end if;
  return v;
end $$;
create or replace function ilag(p_id text, p_n int, p_hora text, p_prof text, p_nome text, p_tel text, p_serv jsonb, p_txt text default '') returns jsonb language sql as
$$ select jsonb_build_object('id', p_id, 'dia', ild(p_n), 'hora', p_hora, 'ate', null, 'profissional', p_prof, 'cliente', p_nome, 'telefone', p_tel, 'servicos', p_serv, 'servico_texto', p_txt) $$;
create or replace function ilcm(p_id text, p_n int, p_hora text, p_prof text, p_nome text, p_tel text, p_serv text, p_valor numeric, p_forma text default 'Pix') returns jsonb language sql as
$$ select jsonb_build_object('id', p_id, 'dia', ild(p_n), 'hora', p_hora, 'ate', null, 'profissional', p_prof, 'cliente', p_nome, 'telefone', p_tel, 'lida', true,
     'servicos', jsonb_build_array(jsonb_build_object('nome', p_serv, 'valor', p_valor)), 'produtos', '[]'::jsonb,
     'pagamentos', case when p_valor > 0 then jsonb_build_array(jsonb_build_object('forma', p_forma, 'valor', p_valor)) else '[]'::jsonb end, 'sinal', 0, 'assinaturas', 0, 'obs', '') $$;

-- o que está lá
create temp table ilag0(n int, a jsonb);
insert into ilag0 values
 (1, ilag('IL1', 3, '09:00', 'Saulo', 'Teste Igual', '35999990920', '["Barba"]')),                            -- à mão aqui, igual: liga
 (2, ilag('IL2', 3, '10:00', 'Saulo', 'Teste Dois Serv', '35999990921', '["Barba","Sobrancelha"]')),          -- à mão aqui só com Barba: troca
 (3, ilag('IL3', 3, '11:00', 'Saulo', 'Cliente De La', '35999990922', '["Barba"]')),                          -- à mão aqui outro cliente: troca
 (4, ilag('IL4', 3, '12:00', 'Saulo', 'Teste Servico', '35999990923', '["Corte de cabelo"]')),                -- já veio com outro serviço: troca
 (5, ilag('IL5', 3, '13:00', 'Saulo', 'Teste Mudou Hora', '35999990924', '["Barba"]')),                       -- já veio e aqui foi mudado para 13:30: volta
 (6, ilag('IL6', 3, '14:00', 'Saulo', 'Teste Desmarcado', '35999990925', '["Barba"]')),                       -- desmarcado aqui: só avisa
 (7, ilag('IL7', 3, '15:00', 'Saulo', 'Teste Nao Lido', '35999990926', '[]', '2 serviços')),                  -- à mão aqui e lá sem ler: liga
 (8, ilag('IL8', 3, '16:00', 'Saulo', 'Teste Site La', '35999990927', '["Barba"]')),                          -- aqui um cliente do site: ocupado
 (9, ilag('IL9', 0, '00:05', 'Saulo', 'Teste Hoje Passou', '35999990928', '["Barba"]')),                      -- hoje, já passou e em aberto lá: entra
 (10, ilag('IL10', 0, '00:35', 'Saulo', 'Teste Hoje Feito', '35999990929', '["Barba"]')),                     -- hoje, finalizado à mão aqui: não entra ao lado
 (11, ilag('IL11', 3, '17:00', 'Saulo', 'Teste Depois', '35999990960', '["Corte de cabelo"]')),               -- à mão aqui DEPOIS da leitura: fica
 (12, ilag('IL12', 3, '18:00', 'Saulo', 'Teste Ficou', '35999990961', '["Barba"]'));                          -- já veio, igual, com observação daqui: fica
create temp table ilcm0(n int, c jsonb);
insert into ilcm0 values
 (1, ilcm('IC1x', -2, '09:00', 'Rangel', 'Teste Aberto Mexido', '35999990962', 'Barba', 38)),      -- veio em aberto e foi alterado aqui
 (2, ilcm('IC2x', -2, '10:00', 'Rangel', 'Teste Desm Feito', '35999990963', 'Barba', 38)),         -- desmarcado aqui, atendido lá
 (3, ilcm('IC3x', -2, '11:00', 'Rangel', 'Teste Mao Dif', '35999990964', 'Barba', 38)),            -- finalizada à mão aqui por 40
 (4, ilcm('IC4x', -2, '12:00', 'Rangel', 'Teste Mao Igual', '35999990965', 'Barba', 38, 'Dinheiro')),   -- finalizada à mão aqui, igual
 (5, ilcm('IC5x', -2, '13:00', 'Rangel', 'Teste Mao Aberta', '35999990966', 'Barba', 38)),         -- à mão e em aberto aqui às 13:15
 (6, ilcm('IC6x', -2, '14:00', 'Rangel', 'Teste Receber', '35999990967', 'Barba', 38)),            -- finalizada aqui "a receber": não muda
 (7, ilcm('IC7x', -2, '15:00', 'Rangel', 'Teste Feita Dif', '35999990968', 'Corte de cabelo', 40));     -- veio em aberto, finalizada aqui como Barba 38
create or replace function ilbase() returns jsonb language sql as $$
  select jsonb_build_object('arquivo', 'igual.json', 'de', ild(-2), 'ate', ild(3), 'espelho', true, 'gerado_em', to_char(now() - interval '1 hour', 'YYYY-MM-DD"T"HH24:MI:SSOF')) $$;
create or replace function ildsum() returns jsonb language sql as $$
  select ilbase() || jsonb_build_object('parte', 'sumidos', 'dias', (select jsonb_agg(ild(n)) from generate_series(-2, 3) n), 'profissionais', '["Saulo","Rangel"]'::jsonb,
    'presentes', (select jsonb_object_agg(x->>'id', jsonb_build_array(x->>'dia', x->>'hora', x->>'profissional')) from (select a x from ilag0 union all select c from ilcm0) q),
    'horarios', (select jsonb_agg(jsonb_build_array(x->>'dia', x->>'hora', x->>'profissional', x->>'cliente')) from (select a x from ilag0 union all select c from ilcm0) q)) $$;
create or replace function ildfut() returns jsonb language sql as $$ select ilbase() || jsonb_build_object('com_bloqueios', false, 'bloqueios', '[]'::jsonb, 'agendamentos', (select jsonb_agg(a order by n) from ilag0)) $$;
create or replace function ildcmd() returns jsonb language sql as $$ select ilbase() || jsonb_build_object('parte', 'comandas', 'comandas', (select jsonb_agg(c order by n) from ilcm0)) $$;

do $$
declare l uuid; v uuid;
begin
  insert into ag_fut_lotes(barbearia_id, arquivo, de, ate) values (ilb(), 'antes-055.json', ild(-2), ild(3)) returning id into l;
  -- horários em aberto
  perform ilnovo('Teste Igual', '35999990920', 'Saulo', ild(3), '09:00', '{Barba}');
  v := ilnovo('Teste Dois Serv', '35999990921', 'Saulo', ild(3), '10:00', '{Barba}'); update ag_agendamentos set obs = 'gosta de café' where id = v;
  perform ilnovo('Cliente Daqui', '35999990969', 'Saulo', ild(3), '11:00', '{Barba}');
  perform ilnovo('Teste Servico', '35999990923', 'Saulo', ild(3), '12:00', '{Barba}', p_origem => 'agenda_servico', p_as => 'IL4', p_lote => l);
  perform ilnovo('Teste Mudou Hora', '35999990924', 'Saulo', ild(3), '13:30', '{Barba}', p_origem => 'agenda_servico', p_as => 'IL5', p_lote => l, p_mexido => now() - interval '2 hours');
  perform ilnovo('Teste Desmarcado', '35999990925', 'Saulo', ild(3), '14:00', '{Barba}', 'cancelado', 'agenda_servico', 'IL6', p_lote => l, p_mexido => now() - interval '2 hours');
  perform ilnovo('Teste Nao Lido', '35999990926', 'Saulo', ild(3), '15:00', '{Barba,Sobrancelha}');
  perform ilnovo('Teste Do Site', '35999990970', 'Saulo', ild(3), '16:00', '{Barba}', p_origem => 'site');
  perform ilnovo('Teste Hoje Feito', '35999990929', 'Saulo', ild(0), '00:35', '{Barba}', 'concluido', p_total => 38);
  perform ilnovo('Teste Depois', '35999990960', 'Saulo', ild(3), '17:00', '{Barba}', p_criado => now() - interval '10 minutes');
  v := ilnovo('Teste Ficou', '35999990961', 'Saulo', ild(3), '18:00', '{Barba}', p_origem => 'agenda_servico', p_as => 'IL12', p_lote => l, p_mexido => now() - interval '2 hours'); update ag_agendamentos set obs = 'cadeira 2' where id = v;
  -- só existem aqui
  perform ilnovo('So Painel Mao', '35999990971', 'Saulo', ild(3), '19:00', '{Barba}');
  perform ilnovo('So Painel Site', '35999990972', 'Saulo', ild(3), '19:30', '{Barba}', p_origem => 'site');
  perform ilnovo('So Painel Novo', '35999990973', 'Saulo', ild(3), '20:00', '{Barba}', p_criado => now() - interval '5 minutes');
  v := ilnovo('So Painel Venda', '35999990974', 'Saulo', ild(3), '20:30', '{Barba}');
  insert into ag_vendas_produtos(barbearia_id, agendamento_id, barbeiro_id, data, nome, qtd, preco_unit, total) values (ilb(), v, ilbarb('Saulo'), ild(3), 'Pomada Teste 055', 1, 30, 30);
  perform ilnovo('So Painel Davi', '35999990975', 'Davi', ild(3), '19:00', '{Barba}');       -- profissional que não está no arquivo
  perform ilnovo('Sumiu Mexido', '35999990976', 'Saulo', ild(3), '21:00', '{Barba}', p_origem => 'agenda_servico', p_as => 'ILX', p_lote => l, p_mexido => now() - interval '2 hours');
  -- comandas
  perform ilnovo('Teste Aberto Mexido', '35999990962', 'Rangel', ild(-2), '09:00', '{Barba}', p_origem => 'agenda_servico', p_as => 'IC1x', p_lote => l, p_mexido => now() - interval '2 hours');
  perform ilnovo('Teste Desm Feito', '35999990963', 'Rangel', ild(-2), '10:00', '{Barba}', 'cancelado', 'agenda_servico', 'IC2x', p_lote => l, p_mexido => now() - interval '2 hours');
  perform ilnovo('Teste Mao Dif', '35999990964', 'Rangel', ild(-2), '11:00', '{Barba}', 'concluido', p_total => 40);
  v := ilnovo('Teste Mao Igual', '35999990965', 'Rangel', ild(-2), '12:00', '{Barba}', 'concluido', p_total => 38);
  perform ilnovo('Teste Mao Aberta', '35999990966', 'Rangel', ild(-2), '13:15', '{Barba}');
  v := ilnovo('Teste Receber', '35999990967', 'Rangel', ild(-2), '14:00', '{Barba}', 'concluido', p_total => 45); update ag_agendamentos set a_receber = 45 where id = v;
  perform ilnovo('Teste Feita Dif', '35999990968', 'Rangel', ild(-2), '15:00', '{Barba}', 'concluido', 'agenda_servico', 'IC7x', p_lote => l, p_mexido => now() - interval '2 hours', p_total => 38);
  perform ilnovo('So Aqui Feita', '35999990977', 'Rangel', ild(-2), '17:00', '{Barba}', 'concluido', p_total => 38);
  update ag_agendamento_servicos i set preco = 38, valor_final = 38 from ag_agendamentos a where a.id = i.agendamento_id and a.barbearia_id = ilb() and a.cliente_nome = 'Teste Mao Igual';
end $$;
create temp table ilq as select (select count(*) from ag_wa_saida) w, (select count(*) from ag_wa_saida where status = 'pendente') wp,
  (select count(*) from ag_wa_saida where tipo not like 'lembrete%') wo, (select count(*) from ag_notificacoes) n, (select count(*) from ag_app_fila) a, (select count(*) from ag_agendamentos) g;
create temp table ilfoto as select a.id, to_jsonb(a) a, (select jsonb_agg(to_jsonb(i) order by i.id) from ag_agendamento_servicos i where i.agendamento_id = a.id) s,
  (select jsonb_agg(to_jsonb(p) order by p.id) from ag_pagamentos p where p.agendamento_id = a.id) p from ag_agendamentos a where a.barbearia_id = ilb();

-- ---------------------------------------------------------------- sem a opção: tudo como antes
insert into ilr select 's0', ag_x_as_previa(ilb(), ildsum() - 'espelho');
insert into ilr select 'f0', ag_x_fut_previa(ilb(), ildfut() - 'espelho');
insert into ilr select 'c0', ag_x_as_previa(ilb(), ildcmd() - 'espelho');
select chk('055 sem a opção: nada marcado à mão sai, e o alterado aqui fica', (ilv('s0','sumiram'))::int = 0 and (ilv('s0','mudaram'))::int = 0 and (ilv('s0','mexidos'))::int = 2 and ilv('s0','saem') is null, ilv('s0','lista'));
select chk('055 sem a opção: horários como na 036 e comandas como na 052', iln('f0','ag','passados') = 2 and iln('f0','ag','ja_existe') = 3 and iln('f0','ag','sem_servico') = 1 and iln('f0','ag','ocupado') = 2 and iln('f0','ag','ja_importados') = 4
  and ilv('f0','trocas') is null and iln('c0','cmd','aberto_mexido') = 1 and iln('c0','cmd','desmarcado_no_painel') = 1 and iln('c0','cmd','ja_existe') = 3 and iln('c0','cmd','ja_importados') = 1 and iln('c0','cmd','entram') = 1,
  jsonb_build_object('f', ilv('f0','ag'), 'c', ilv('c0','cmd')));

-- ---------------------------------------------------------------- prévia com a opção
insert into ilr select 'sp', ag_x_as_previa(ilb(), ildsum());
insert into ilr select 'fp', ag_x_fut_previa(ilb(), ildfut() || jsonb_build_object('vao_sair', ilv('sp','ids')));
insert into ilr select 'cp', ag_x_as_previa(ilb(), ildcmd() || jsonb_build_object('vao_sair', ilv('sp','ids')));
select chk('055 prévia não deixa nada', (select g from ilq) = (select count(*) from ag_agendamentos) and not exists(select 1 from ag_as_tirados), '{}');
select chk('055 prévia: só existem no painel = 2 (um deles é de quem foi atendido em outra hora lá); 1 sumiu e 1 mudou, mesmo alterados aqui', (ilv('sp','so_painel'))::int = 2 and (ilv('sp','sumiram'))::int = 1
  and (ilv('sp','mudaram'))::int = 1 and jsonb_array_length(ilv('sp','ids')) = 4, ilr.v - 'ids') from ilr where k = 'sp';
select chk('055 prévia: a lista diz quem sai e quem fica (site, marcado depois da leitura, com venda de produto)',
  (select jsonb_object_agg(x->>'cliente', x->>'t') from jsonb_array_elements(ilv('sp','saem')) x where x->>'cliente' ~ '^(So Painel|Teste) ') =
  '{"So Painel Mao":"sai","Teste Mao Aberta":"sai","So Painel Site":"site","So Painel Novo":"novo","So Painel Venda":"dinheiro"}'::jsonb, ilv('sp','saem'));
select chk('055 prévia: comanda finalizada que só existe aqui é mostrada', (select jsonb_agg(x->>'cliente') from jsonb_array_elements(ilv('sp','so_aqui')) x) = '["So Aqui Feita"]'::jsonb, ilv('sp','so_aqui'));
select chk('055 prévia: horários (entra o do outro cliente, o que mudou de hora e o de hoje; 2 trocam de serviço; 1 ocupado pelo site)',
  iln('fp','ag','entram') = 3 and iln('fp','ag','trocados') = 2 and iln('fp','ag','ocupado') = 1 and iln('fp','ag','ja_existe') = 4 and iln('fp','ag','ja_importados') = 2 and iln('fp','ag','desmarcados_aqui') = 1
  and iln('fp','ag','passados') = 0, ilv('fp','ag') || jsonb_build_object('fora', ilv('fp','fora')));
select chk('055 prévia: as trocas dizem o que está aqui e o que está lá', jsonb_array_length(ilv('fp','trocas')) = 4
  and ilv('fp','trocas') @> '[{"cliente":"Cliente De La","t":"cliente","aqui":"Cliente Daqui"},{"cliente":"Teste Dois Serv","t":"servico","aqui":"Barba","la":"Barba + Sobrancelha"},{"cliente":"Teste Servico","t":"servico","aqui":"Barba","la":"Corte de cabelo"},{"cliente":"Teste Desmarcado","t":"desmarcado_aqui"}]', ilv('fp','trocas'));
select chk('055 prévia: comandas', iln('cp','cmd','entram') = 3 and iln('cp','cmd','atualizadas') = 2 and iln('cp','cmd','ja_importados') = 1 and iln('cp','cmd','ja_existe') = 1 and iln('cp','cmd','substituidos') = 2
  and iln('cp','cmd','aberto_mexido') = 0 and iln('cp','cmd','desmarcado_no_painel') = 0 and iln('cp','cmd','aberto_aqui') = 0, ilv('cp','cmd'));

-- ---------------------------------------------------------------- de verdade
insert into ilr select 'l', ag_x_as_importar(ilb(), ilbase() || '{"parte":"lote"}');
insert into ilr select 'si', ag_x_as_importar(ilb(), ildsum() || jsonb_build_object('lote', ilv('l','lote')));
insert into ilr select 'fi', ag_x_fut_importar(ilb(), ildfut() || jsonb_build_object('lote', ilv('l','lote')));
insert into ilr select 'ci', ag_x_as_importar(ilb(), ildcmd() || jsonb_build_object('lote', ilv('l','lote')));
select chk('055 importou igual à prévia', (ilv('si','tirados'))::int = 4 and ilv('si','resta') = 'false'::jsonb and ilv('fi','ag') = ilv('fp','ag') and ilv('ci','cmd') = ilv('cp','cmd'),
  jsonb_build_object('s', ilv('si','tirados'), 'f', ilv('fi','ag'), 'c', ilv('ci','cmd')));
select chk('055 à mão e igual: fica o mesmo horário, ligado ao número de lá', (ilas('IL1')).id = (select id from ilfoto where a->>'cliente_nome' = 'Teste Igual') and (ilas('IL7')).id = (select id from ilfoto where a->>'cliente_nome' = 'Teste Nao Lido')
  and ilsv((ilas('IL7')).id) = 'Barba+Sobrancelha', '{}');
select chk('055 à mão com menos serviços: entra com os de lá e guarda a observação', ilsv((ilas('IL2')).id) = 'Barba+Sobrancelha' and (ilas('IL2')).obs = 'gosta de café'
  and (select count(*) from ag_agendamentos where barbearia_id = ilb() and cliente_nome = 'Teste Dois Serv') = 1, to_jsonb(ilas('IL2')));
select chk('055 à mão com outro cliente: fica o de lá', (ilas('IL3')).cliente_nome = 'Cliente De La' and (ilcli('Cliente Daqui')).id is null, '{}');
select chk('055 serviço mudou lá: fica o de lá', ilsv((ilas('IL4')).id) = 'Corte de cabelo' and (select count(*) from ag_agendamentos where as_id = 'IL4') = 1, '{}');
select chk('055 mudado de hora aqui: volta para a hora de lá', (ilas('IL5')).inicio = '13:00' and (select count(*) from ag_agendamentos where as_id = 'IL5') = 1, to_jsonb(ilas('IL5')));
select chk('055 desmarcado aqui: continua desmarcado', (ilas('IL6')).status = 'cancelado' and (select count(*) from ag_agendamentos where as_id = 'IL6') = 1, '{}');
select chk('055 do site, marcado depois da leitura e o igual com observação: ficam', (ilcli('Teste Do Site')).status = 'confirmado' and (ilcli('Teste Depois')).as_id is null and ilsv((ilcli('Teste Depois')).id) = 'Barba'
  and (ilas('IL12')).obs = 'cadeira 2' and (ilas('IL11')).id is null and (ilas('IL8')).id is null, '{}');
select chk('055 hoje, já passou e em aberto lá: entra em aberto; o finalizado aqui não ganha outro ao lado', (ilas('IL9')).status = 'confirmado' and (ilas('IL10')).id is null
  and (select count(*) from ag_agendamentos where cliente_nome = 'Teste Hoje Feito') = 1, '{}');
select chk('055 só no painel: saiu o marcado à mão; ficam site, novo, com venda e o de outro profissional', (ilcli('So Painel Mao')).id is null and (ilcli('So Painel Site')).id is not null and (ilcli('So Painel Novo')).id is not null
  and (ilcli('So Painel Venda')).id is not null and (ilcli('So Painel Davi')).id is not null and (ilcli('Sumiu Mexido')).id is null, '{}');
select chk('055 comandas: alterado, desmarcado e à mão em aberto viram as finalizadas de lá', (ilas('IC1x')).status = 'concluido' and (ilas('IC2x')).status = 'concluido' and (ilas('IC5x')).status = 'concluido' and (ilas('IC5x')).inicio = '13:00'
  and (select count(*) from ag_agendamentos where cliente_nome in ('Teste Aberto Mexido', 'Teste Desm Feito', 'Teste Mao Aberta')) = 3, '{}');
select chk('055 comandas finalizadas aqui: diferente fica a de lá; igual fica a daqui, ligada', (ilas('IC3x')).total = 38 and (ilas('IC7x')).total = 40 and ilsv((ilas('IC7x')).id) = 'Corte de cabelo'
  and (ilas('IC4x')).id = (select id from ilfoto where a->>'cliente_nome' = 'Teste Mao Igual') and (select count(*) from ag_agendamentos where cliente_nome in ('Teste Mao Dif', 'Teste Mao Igual', 'Teste Feita Dif')) = 3, '{}');
select chk('055 "a receber" não muda, e vai para a lista de conferir', (ilcli('Teste Receber')).a_receber = 45 and (ilcli('Teste Receber')).total = 45 and jsonb_array_length(ilv('ci','conferir')) = 1 and (ilcli('So Aqui Feita')).status = 'concluido', ilv('ci','conferir'));
select chk('055 o que saiu ficou guardado: 11', (select count(*) from ag_as_tirados where lote = ag_uuid(ilv('l','lote')#>>'{}')) = 11, to_jsonb((select count(*) from ag_as_tirados)));
select chk('055 nenhuma mensagem, aviso ou notificação', (select w from ilq) = (select count(*) from ag_wa_saida) and (select n from ilq) = (select count(*) from ag_notificacoes) and (select a from ilq) = (select count(*) from ag_app_fila), '{}');

-- ---------------------------------------------------------------- de novo, com o mesmo arquivo: nada muda
create temp table ilg as select count(*) c, sum(total) t, md5(string_agg(id::text || status || inicio, ',' order by id)) h from ag_agendamentos;
insert into ilr select 'l2', ag_x_as_importar(ilb(), ilbase() || '{"parte":"lote"}');
insert into ilr select 's2', ag_x_as_importar(ilb(), ildsum() || jsonb_build_object('lote', ilv('l2','lote')));
insert into ilr select 'f2', ag_x_fut_importar(ilb(), ildfut() || jsonb_build_object('lote', ilv('l2','lote')));
insert into ilr select 'c2', ag_x_as_importar(ilb(), ildcmd() || jsonb_build_object('lote', ilv('l2','lote')));
select chk('055 repetir o arquivo não muda nada', (select h from ilg) = (select md5(string_agg(id::text || status || inicio, ',' order by id)) from ag_agendamentos) and (ilv('s2','tirados'))::int = 0
  and iln('f2','ag','entram') = 0 and iln('f2','ag','trocados') = 0 and iln('c2','cmd','entram') = 0 and iln('c2','cmd','atualizadas') = 0, jsonb_build_object('s', ilv('s2','tirados'), 'f', ilv('f2','ag'), 'c', ilv('c2','cmd')));

-- ---------------------------------------------------------------- desfazer
insert into ilr select 'd', ag_x_fut_desfazer(ilb(), jsonb_build_object('lote', ilv('l','lote')));
select chk('055 desfazer: o que entrou sai e os 11 voltam como eram', (ilv('d','voltaram'))::int = 11 and (ilv('d','nao_voltaram'))::int = 0 and not exists(select 1 from ag_as_tirados), ilr.v) from ilr where k = 'd';
select chk('055 desfazer: cada horário, serviço e pagamento igual ao de antes (só o número de lá continua nos ligados)', not exists(
  select 1 from ilfoto f left join ag_agendamentos a on a.id = f.id
   where a.id is null or to_jsonb(a) - 'as_id' is distinct from f.a - 'as_id'
      or f.s is distinct from (select jsonb_agg(to_jsonb(i) order by i.id) from ag_agendamento_servicos i where i.agendamento_id = a.id)
      or f.p is distinct from (select jsonb_agg(to_jsonb(q) order by q.id) from ag_pagamentos q where q.agendamento_id = a.id))
  and (select count(*) from ag_agendamentos) = (select g from ilq), jsonb_build_object('n', (select count(*) from ag_agendamentos) - (select g from ilq)));
-- o lembrete que estava na fila para quem saiu volta com ele; nenhuma confirmação nem aviso
select chk('055 desfazer: a fila de mensagens fica como era antes, sem aviso novo', (select wp from ilq) = (select count(*) from ag_wa_saida where status = 'pendente')
  and (select wo from ilq) = (select count(*) from ag_wa_saida where tipo not like 'lembrete%') and (select n from ilq) = (select count(*) from ag_notificacoes) and (select a from ilq) = (select count(*) from ag_app_fila),
  jsonb_build_object('wa', (select count(*) from ag_wa_saida) - (select w from ilq), 'app', (select count(*) from ag_app_fila) - (select a from ilq),
    'notif', (select jsonb_agg(z) from (select tipo, to_char(criado_em, 'HH24:MI:SS') h, to_char(now(), 'HH24:MI:SS') agora from ag_notificacoes order by criado_em desc limit 3) z)));

-- ---------------------------------------------------------------- lugar ocupado depois: o desfazer não atropela
insert into ilr select 'l3', ag_x_as_importar(ilb(), ilbase() || '{"parte":"lote"}');
insert into ilr select 's3', ag_x_as_importar(ilb(), ildsum() || jsonb_build_object('lote', ilv('l3','lote')));
select ilnovo('Chegou Depois', '35999990978', 'Saulo', ild(3), '19:00', '{Barba}', p_criado => now()) is not null as x \gset
insert into ilr select 'd3', ag_x_fut_desfazer(ilb(), jsonb_build_object('lote', ilv('l3','lote')));
select chk('055 desfazer com o lugar ocupado: 3 voltam, 1 não, e quem chegou depois fica', (ilv('d3','voltaram'))::int = 3 and (ilv('d3','nao_voltaram'))::int = 1 and (ilcli('Chegou Depois')).status = 'confirmado', ilr.v) from ilr where k = 'd3';
insert into ilr select 'sem', ag_x_as_previa(ilb(), ildsum() - 'gerado_em');
select chk('055 arquivo sem a hora da leitura: a opção não vale', ilv('sem','saem') is null and (ilv('sem','mexidos'))::int = 2, ilr.v) from ilr where k = 'sem';

-- ---------------------------------------------------------------- permissões e limpeza
select chk('055 nada fica aberto ao site', not has_table_privilege('anon', 'ag_as_tirados', 'select') and not has_table_privilege('authenticated', 'ag_as_tirados', 'select')
  and (select relrowsecurity from pg_class where oid = 'ag_as_tirados'::regclass)
  and not exists(select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('ag_as_livre','ag_as_mesmo','ag_as_sids','ag_as_trocar','ag_as_devolver','ag_as_sumidos','ag_as_comandas','ag_fut_processar','ag_x_fut_desfazer','ag_x_fut_previa','ag_x_as_previa')
    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))), '{}');
delete from ag_agendamentos where barbearia_id = ilb() and cliente_chave in (select ag_chave('35999990' || n) from generate_series(920, 999) n);
delete from ag_clientes where barbearia_id = ilb() and chave in (select ag_chave('35999990' || n) from generate_series(920, 999) n);
delete from ag_fut_lotes where barbearia_id = ilb() and arquivo in ('igual.json', 'antes-055.json');

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
