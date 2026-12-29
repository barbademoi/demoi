\set QUIET on
-- ===== 061: "Deixar igual" no arquivo de horários futuros =====
-- Clientes de mentira 35 99999-0940 a 0959. Datas relativas a hoje.
truncate res;
create temp table ifr(k text primary key, v jsonb);
create or replace function ifb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function ifv(k0 text, campo text) returns jsonb language sql as $$ select v->campo from ifr where k = k0 $$;
create or replace function ifn(k0 text, campo text) returns int language sql as $$ select coalesce((v->'ag'->>campo)::int, 0) from ifr where k = k0 $$;
create or replace function ifcli(p text) returns ag_agendamentos language sql as $$ select * from ag_agendamentos where barbearia_id = ifb() and cliente_nome = p order by criado_em desc limit 1 $$;
create or replace function ifnovo(p_nome text, p_n int, p_dia int, p_ini time, p_origem text default 'painel', p_as text default null, p_criado timestamptz default now() - interval '3 hours') returns uuid language plpgsql as $$
declare v uuid; t text := '35999990' || p_n;
begin
  perform set_config('ag.fut', 'on', true);
  insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, origem, criado_em, atualizado_em, as_id)
  select ifb(), b.id, p_nome, t, ag_chave(t), ag_hoje() + p_dia, p_ini, p_ini + interval '30 minutes', 30, p_origem, p_criado, p_criado, p_as from ag_barbeiros b where b.nome = 'Saulo' and b.barbearia_id = ifb() returning id into v;
  insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
  select v, s.id, s.nome, 30, s.preco, 'principal', s.is_clube, s.preco from ag_servicos s where s.barbearia_id = ifb() and s.nome = 'Barba';
  return v;
end $$;
create or replace function ifag(p_id text, p_dia int, p_hora text, p_nome text, p_n int) returns jsonb language sql as
$$ select jsonb_build_object('id', p_id, 'dia', ag_hoje() + p_dia, 'hora', p_hora, 'profissional', 'Saulo', 'cliente', p_nome, 'telefone', '35999990' || p_n, 'servicos', '["Barba"]'::jsonb) $$;
create or replace function ifbase() returns jsonb language sql as $$ select jsonb_build_object('arquivo', 'futuros-061.json', 'de', ag_hoje(), 'ate', ag_hoje() + 5, 'espelho', true, 'gerado_em', now() - interval '30 minutes') $$;
create temp table if0 as select jsonb_build_array(
  ifag('IF1', 5, '09:00', 'Fut La Um', 940),       -- aqui: outro, marcado pelo site
  ifag('IF2', 5, '10:00', 'Fut La Dois', 941),     -- aqui: outro, à mão
  ifag('IF3', 5, '11:00', 'Fut Mudou', 942),       -- veio de lá às 15:00 e mudou para 11:00, onde há outro
  ifag('IF4', 5, '12:00', 'Fut La Quatro', 943),   -- aqui: outro que veio de lá e não está mais lá
  ifag('IF5', 5, '13:00', 'Fut La Cinco', 944),    -- aqui: outro com valor a receber: não sai
  ifag('IF6', 5, '14:00', 'Fut La Seis', 945),     -- aqui: outro marcado depois da leitura: não sai
  ifag('IF7', 5, '16:00', 'Fut Site Igual', 946),  -- aqui: o mesmo cliente, pelo site: fica ligado
  ifag('IF8', 5, '17:00', 'Fut Mudou Preso', 947)) a;   -- veio de lá às 18:00, foi para 17:00, onde há um que não sai
create or replace function ifsum() returns jsonb language sql as $$
  select ifbase() || jsonb_build_object('parte', 'sumidos', 'so_futuros', true, 'dias', (select jsonb_agg(ag_hoje() + n) from generate_series(0, 5) n), 'profissionais', '["Saulo"]'::jsonb,
    'presentes', (select jsonb_object_agg(x->>'id', jsonb_build_array(x->>'dia', x->>'hora', 'Saulo')) from if0, jsonb_array_elements(a) x),
    'horarios', (select jsonb_agg(jsonb_build_array(x->>'dia', x->>'hora', 'Saulo', x->>'cliente')) from if0, jsonb_array_elements(a) x)) $$;
create or replace function iffut() returns jsonb language sql as $$ select ifbase() || jsonb_build_object('agendamentos', a, 'bloqueios', '[]'::jsonb) from if0 $$;
do $$ declare v uuid; begin
  perform ifnovo('Fut Daqui Site', 950, 5, '09:00', 'site');
  perform ifnovo('Fut Daqui Mao', 951, 5, '10:00');
  perform ifnovo('Fut Mudou', 942, 5, '15:00', 'agenda_servico', 'IF3'); perform ifnovo('Fut Na Frente', 952, 5, '11:00');
  perform ifnovo('Fut Velho', 953, 5, '12:00', 'agenda_servico', 'IFVELHO');
  v := ifnovo('Fut Receber', 954, 5, '13:00'); update ag_agendamentos set a_receber = 38, atualizado_em = criado_em where id = v;
  perform ifnovo('Fut Novo', 955, 5, '14:00', p_criado => now() - interval '5 minutes');
  perform ifnovo('Fut Site Igual', 946, 5, '16:00', 'site');
  perform ifnovo('Fut Mudou Preso', 947, 5, '18:00', 'agenda_servico', 'IF8'); perform ifnovo('Fut Preso', 956, 5, '17:00', p_criado => now() - interval '5 minutes');
  perform ifnovo('Fut Site So Aqui', 957, 5, '19:00', 'site');
  -- hoje: o que já passou ou começa logo não está neste arquivo, então não pode sair; o do fim do dia é conferido
  perform ifnovo('Fut Hoje Passou', 958, 0, '00:10', 'agenda_servico', 'IFH1');
  perform ifnovo('Fut Hoje Mao', 959, 0, '00:40');
  perform ifnovo('Fut Hoje Tarde', 948, 0, '23:50', 'agenda_servico', 'IFH2');
end $$;
-- relógio perto da meia-noite: o do fim do dia ainda é conferido?
select (now() - interval '30 minutes') at time zone 'America/Sao_Paulo' + interval '1 hour' < ag_hoje() + time '23:50' as cedo \gset
create temp table iffoto as select id, to_jsonb(a) - 'as_id' a from ag_agendamentos a where barbearia_id = ifb();
create temp table ifq as select (select count(*) from ag_wa_saida where tipo not like 'lembrete%') w, (select count(*) from ag_notificacoes) n, (select count(*) from ag_app_fila) p;

-- só a parte dos horários (como quando nem todos os dias foram lidos): nada some, mas quem está no arquivo entra no lugar certo
insert into ifr select 'f1', ag_x_fut_previa(ifb(), iffut());
select chk('061 sem conferir os sumidos: 3 dão lugar, 1 muda de lugar, 1 do site fica ligado, 3 não entram', ifn('f1','entram') = 4 and ifn('f1','ocupado') = 3 and ifn('f1','ja_existe') = 1 and ifn('f1','trocados') = 0, v) from ifr where k = 'f1';
select chk('061 a troca do cliente do site vem marcada', ifv('f1','trocas') @> '[{"cliente":"Fut La Um","t":"cliente","aqui":"Fut Daqui Site","site":true},{"cliente":"Fut La Dois","aqui":"Fut Daqui Mao","site":false}]'::jsonb, ifv('f1','trocas'));
select chk('061 quem não entra diz quem está aqui e por quê', ifv('f1','fora') @> '[{"cliente":"Fut La Cinco","aqui":"Fut Receber","pq":"dinheiro"},{"cliente":"Fut La Seis","aqui":"Fut Novo","pq":"novo"},{"cliente":"Fut Mudou Preso","aqui":"Fut Preso","pq":"novo"}]'::jsonb, ifv('f1','fora'));
insert into ifr select 'l1', ag_x_as_importar(ifb(), ifbase() || '{"parte":"lote"}');
insert into ifr select 'i1', ag_x_fut_importar(ifb(), iffut() || jsonb_build_object('lote', ifv('l1','lote')));
select chk('061 importou igual à prévia', ifv('i1','ag') = ifv('f1','ag'), ifv('i1','ag'));
select chk('061 mudou de lugar: um só, na hora nova, no lugar de quem estava', (ifcli('Fut Mudou')).inicio = '11:00' and (ifcli('Fut Na Frente')).id is null and (select count(*) from ag_agendamentos where as_id = 'IF3') = 1, '{}');
select chk('061 mudou lá para um lugar preso aqui: continua onde estava, não se perde', (ifcli('Fut Mudou Preso')).inicio = '18:00' and (ifcli('Fut Preso')).status = 'confirmado', '{}');
select chk('061 veio de lá e não está mais: dá lugar', (ifcli('Fut Velho')).id is null and (ifcli('Fut La Quatro')).inicio = '12:00', '{}');
select chk('061 o mesmo cliente pelo site fica, ligado ao número de lá', (ifcli('Fut Site Igual')).origem = 'site' and (ifcli('Fut Site Igual')).as_id = 'IF7', '{}');
insert into ifr select 'd1', ag_x_fut_desfazer(ifb(), jsonb_build_object('lote', ifv('l1','lote')));
select chk('061 desfazer devolve tudo', (ifv('d1','voltaram'))::int = 5 and not exists(select 1 from iffoto f left join ag_agendamentos a on a.id = f.id where to_jsonb(a) - 'as_id' is distinct from f.a)
  and (select count(*) from iffoto) = (select count(*) from ag_agendamentos where barbearia_id = ifb()), ifr.v) from ifr where k = 'd1';
select chk('061 nenhuma mensagem nem aviso', (select w from ifq) = (select count(*) from ag_wa_saida where tipo not like 'lembrete%') and (select n from ifq) = (select count(*) from ag_notificacoes) and (select p from ifq) = (select count(*) from ag_app_fila), '{}');

-- com os sumidos
insert into ifr select 's2', ag_x_as_previa(ifb(), ifsum());
select chk('061 hoje: o que passou (de lá ou à mão) não sai; o do fim do dia que sumiu de lá sai', not (ifv('s2','ids') ? (ifcli('Fut Hoje Passou')).id::text) and not (ifv('s2','ids') ? (ifcli('Fut Hoje Mao')).id::text)
  and (ifv('s2','ids') ? (ifcli('Fut Hoje Tarde')).id::text) = :'cedo'::boolean, ifr.v) from ifr where k = 's2';
select chk('061 do site sem nada lá nessa hora: fica, só aparece', ifv('s2','saem') @> '[{"cliente":"Fut Site So Aqui","t":"site"}]'::jsonb and not (ifv('s2','ids') ? (ifcli('Fut Site So Aqui')).id::text), ifv('s2','saem'));
select chk('061 não lista comanda finalizada (o arquivo não traz)', ifv('s2','so_aqui') = '[]'::jsonb, ifv('s2','so_aqui'));
insert into ifr select 's3', ag_x_as_previa(ifb(), ifsum() - 'so_futuros');
select chk('061 no arquivo completo a conferência de hoje continua inteira', ifv('s3','ids') ? (ifcli('Fut Hoje Passou')).id::text, ifv('s3','ids'));
insert into ifr select 'l2', ag_x_as_importar(ifb(), ifbase() || '{"parte":"lote"}');
insert into ifr select 's4', ag_x_as_importar(ifb(), ifsum() || jsonb_build_object('lote', ifv('l2','lote')));
insert into ifr select 'i2', ag_x_fut_importar(ifb(), iffut() || jsonb_build_object('lote', ifv('l2','lote')));
select chk('061 tudo junto: cada hora fica com o cliente de lá', (select string_agg(cliente_nome, ',' order by inicio) from ag_agendamentos where barbearia_id = ifb() and data = ag_hoje() + 5 and as_id in ('IF1','IF2','IF3','IF4','IF7') and status = 'confirmado')
  = 'Fut La Um,Fut La Dois,Fut Mudou,Fut La Quatro,Fut Site Igual', ifv('i2','ag'));
select chk('061 sem a opção: como antes', (select (ag_x_fut_previa(ifb(), iffut() - 'espelho')->'fora') @> '[{"cliente":"Fut La Cinco"}]'::jsonb and not (ag_x_fut_previa(ifb(), iffut() - 'espelho')->'fora') @> '[{"pq":"dinheiro"}]'::jsonb), '{}');
select chk('061 nada aberto ao site', not exists(select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('ag_as_livre','ag_as_sumidos','ag_fut_processar')
  and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))), '{}');
delete from ag_agendamentos where barbearia_id = ifb() and cliente_chave in (select ag_chave('35999990' || n) from generate_series(940, 959) n);
delete from ag_clientes where barbearia_id = ifb() and chave in (select ag_chave('35999990' || n) from generate_series(940, 959) n);
delete from ag_fut_lotes where barbearia_id = ifb() and arquivo = 'futuros-061.json';
select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
