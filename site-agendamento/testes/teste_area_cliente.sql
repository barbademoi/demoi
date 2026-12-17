\set QUIET on
-- ===== Área do cliente no site: "Meus horários" (020) =====
-- Roda depois de teste_pagamentos.sql, com a 020 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Telefones 1190000038x (nenhum outro teste do banco usa). Quarta 13/01/2027 e quinta 14/01/2027.
-- O WhatsApp é de mentira: o código "enviado" é lido de net.pedidos (pg_net de mentira).
-- Saulo e Gustavo trabalham 08:30-12:00 e 13:30-19:00, de 15 em 15 minutos.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table cr(k text primary key, v jsonb);
create temp table ctk(k text primary key, t text);
create or replace function cv(p text) returns jsonb language sql as $$ select v from cr where k = p $$;
create or replace function cok(k text) returns boolean language sql as $$ select coalesce((cv(k)->>'ok')::boolean, false) $$;
create or replace function cmot(k text) returns text language sql as $$ select cv(k)->>'motivo' $$;
create or replace function ct(p text) returns text language sql as $$ select t from ctk where k = p $$;
create or replace function cb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function cdia(k int default 0) returns date language sql as $$ select ag_hoje() + 29 + k $$;
create or replace function cbarb(n text) returns uuid language sql as $$ select id from ag_barbeiros where nome = n $$;
create or replace function cserv(n text) returns uuid language sql as $$ select id from ag_servicos where nome = n $$;
create or replace function cagid(k text) returns uuid language sql as $$ select (cv(k)->>'id')::uuid $$;
create or replace function cag(k text) returns ag_agendamentos language sql as $$ select * from ag_agendamentos where id = cagid(k) $$;
create or replace function cwa() returns ag_wa_config language sql as $$ select * from ag_wa_config where barbearia_id = cb() $$;
create or replace function cdados(p_tok text) returns jsonb language sql as $$ select ag_cli_dados(cb(), p_tok)::jsonb $$;
create or replace function citem(p_dados jsonb, p_id uuid) returns jsonb language sql as
$$ select x from jsonb_array_elements(p_dados->'proximos') x where x->>'id' = p_id::text $$;
-- o código que "chegou" no WhatsApp desse número (o último) e quantos chegaram
create or replace function ccod(p_tel text) returns text language sql as
$$ select substring(body->>'message' from ': ([0-9]{6})') from net.pedidos
    where body->>'phone' = '55' || p_tel and body->>'message' like 'Seu código da %' order by id desc limit 1 $$;
create or replace function cped(p_tel text) returns int language sql as
$$ select count(*)::int from net.pedidos where body->>'phone' = '55' || p_tel and body->>'message' like 'Seu código da %' $$;
-- um código diferente de todos os que ainda valem para o número (para errar de propósito)
create or replace function cerrado(p_tel text) returns text language sql as
$$ select lpad(n::text, 6, '0') from generate_series(0, 999999) n
    where not exists(select 1 from ag_cli_codigos x where x.barbearia_id = cb() and x.chave = ag_chave(p_tel)
                       and x.usado_em is null and x.hash = ag_cli_cod_hash(cb(), x.chave, lpad(n::text, 6, '0')))
    limit 1 $$;
-- token de link feito na mão, com a validade escolhida
create or replace function clink(p_id uuid, p_ate date) returns text language sql as
$$ select ag_cli_b64(decode(replace(a.id::text, '-', ''), 'hex')
                     || decode(lpad(to_hex((p_ate - date '2020-01-01')::int), 4, '0'), 'hex')
                     || ag_cli_link_mac(s.segredo, a.id, (p_ate - date '2020-01-01')::int, a.cliente_chave))
     from ag_agendamentos a, ag_cli_segredo s where a.id = p_id and s.barbearia_id = a.barbearia_id $$;
-- primeiro horário livre para remarcar o horário k com esse profissional nesse dia
create or replace function clivre(k text, p_barb text, p_data date) returns time language sql as
$$ select h::time from ag_cli_livres(cb(), cbarb(p_barb), p_data, ag_cli_dur(cagid(k), cbarb(p_barb)), cagid(k)) h limit 1 $$;
create or replace function cnot(p_ref uuid, p_titulo text) returns int language sql as
$$ select count(*)::int from ag_notificacoes where ref_id = p_ref and titulo = p_titulo $$;
create or replace function cses(p_tok text) returns ag_cli_sessoes language sql as
$$ select * from ag_cli_sessoes where hash = ag_cli_hash(p_tok) $$;

-- ---------------------------------------------------------------- 0) preparação
insert into ag_wa_config(barbearia_id) values (cb()) on conflict (barbearia_id) do nothing;
update ag_wa_config set provedor = 'omni', instancia = 'canal-area', token = 'tokenarea123', client_token = 'pk_area',
       status_conexao = 'conectado', ligado = true, modo_teste = false, teste_telefones = '{11900000385}',
       site_url = 'https://agendar.test/', textos = '{}'::jsonb
 where barbearia_id = cb();
update ag_config set dias_a_frente = 60, antecedencia_min = 0, cancelar_antecedencia_min = 0, remarcar_antecedencia_min = 0,
       clube_limite = 1, clube_janela_dias = 7
 where barbearia_id = cb();
-- o Rael não faz corte (para ver quem aparece na troca de profissional)
insert into ag_barbeiro_servico(barbeiro_id, servico_id, faz) values (cbarb('Rael'), cserv('Corte de cabelo'), false)
on conflict (barbeiro_id, servico_id) do update set faz = false;
insert into cr values ('a1', ag_agendar(cb(), cbarb('Saulo'), cdia(), '09:00', 'Ana Cliente', '(11) 90000-0382', cserv('Corte de cabelo'), null)::jsonb);
insert into cr values ('a2', ag_agendar(cb(), cbarb('Gustavo'), cdia(1), '14:00', 'Ana Cliente', '11900000382', cserv('Barba'), null)::jsonb);
insert into cr values ('b1', ag_agendar(cb(), cbarb('Saulo'), cdia(), '10:00', 'Bruno Cliente', '11900000383', cserv('Corte de cabelo'), null)::jsonb);
insert into cr values ('d1', ag_agendar(cb(), cbarb('Gustavo'), cdia(), '15:00', 'Dani Teste', '11900000385', cserv('Corte de cabelo'), null)::jsonb);
select chk('preparo: Ana, Bruno e Dani marcados pelo site', cok('a1') and cok('a2') and cok('b1') and cok('d1'),
  jsonb_build_object('a1', cv('a1'), 'a2', cv('a2'), 'b1', cv('b1'), 'd1', cv('d1')));
insert into cr values ('pl', tt('plano_salvar', jsonb_build_object('nome', 'Clube Área', 'preco', 89.90,
  'servicos', jsonb_build_array(cserv('Cabelo Clube')))));
insert into cr values ('s1', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Clara Assinante',
  'telefone', '11900000384', 'plano_id', cv('pl')->>'id', 'cobranca', 'manual', 'forma_pagamento', 'pix',
  'dia_vencimento', 20, 'desde', '2026-12-20')));
-- Clara: um horário do clube em janeiro e depois um nesta semana (o limite é 1 por semana)
insert into cr values ('c2', ag_agendar(cb(), cbarb('Gustavo'), cdia(), '09:00', 'Clara Assinante', '11900000384', cserv('Cabelo Clube'), null)::jsonb);
insert into cr values ('c1', ag_agendar(cb(), cbarb('Gustavo'), ag_hoje() + 2,
  (select h::time from ag_horarios_livres(cb(), cbarb('Gustavo'), ag_hoje() + 2, ag_dur(cbarb('Gustavo'), cserv('Cabelo Clube'))) h limit 1),
  'Clara Assinante', '11900000384', cserv('Cabelo Clube'), null)::jsonb);
select chk('preparo: Clara (clube) com um horário nesta semana e outro em janeiro',
  cok('pl') and cok('s1') and cok('c1') and cok('c2') and (cag('c1')).is_clube and (cag('c2')).is_clube,
  jsonb_build_object('pl', cv('pl'), 's1', cv('s1'), 'c1', cv('c1'), 'c2', cv('c2')));

-- ---------------------------------------------------------------- 1) o que o site vê ligado
insert into cr values ('i1', ag_cli_info(cb())::jsonb);
select chk('info: área ligada; o código chega (WhatsApp ligado e conectado); pode desmarcar e remarcar',
  (cv('i1')->>'area')::boolean and (cv('i1')->>'entrar')::boolean and (cv('i1')->>'cancelar')::boolean
  and (cv('i1')->>'remarcar')::boolean, cv('i1'));
select chk('info: as configurações novas começam ligadas, com 2 remarcações por horário',
  (select cliente_area and cliente_cancelar and cliente_remarcar and cliente_remarcar_max = 2 from ag_config where barbearia_id = cb()));
select chk('info: cada barbearia tem sua chave secreta (32 bytes) para links e códigos',
  (select length(segredo) = 32 from ag_cli_segredo where barbearia_id = cb()));

-- ---------------------------------------------------------------- 2) pedir o código
insert into cr values ('p1', ag_cli_pedir_codigo(cb(), '123')::jsonb);
select chk('código: número incompleto é recusado', cmot('p1') = 'telefone_invalido', cv('p1'));
insert into cr values ('p2', ag_cli_pedir_codigo(cb(), '(11) 90000-0382')::jsonb);
insert into ctk values ('cod1', ccod('11900000382'));
select chk('código: cliente recebe 6 números no WhatsApp dele, na hora (fora da fila)',
  cok('p2') and (cv('p2')->>'minutos')::int = 10 and cv('p2')->>'telefone' like '%0382' and cv('p2')->>'telefone' not like '%90000-0382%'
  and ct('cod1') ~ '^[0-9]{6}$' and cped('11900000382') = 1, jsonb_build_object('r', cv('p2'), 'cod', ct('cod1')));
select chk('código: a mensagem vai pelo canal configurado, com o nome da barbearia',
  (select url like '%/send-text' from net.pedidos
    where body->>'phone' = '5511900000382' order by id desc limit 1)
  and (select body->>'message' like 'Seu código da ' || (select barbearia_nome from ag_config where barbearia_id = cb()) || ': %'
         from net.pedidos where body->>'phone' = '5511900000382' order by id desc limit 1),
  (select to_jsonb(p) from net.pedidos p where body->>'phone' = '5511900000382' order by id desc limit 1));
select chk('código: no histórico do WhatsApp o código aparece escondido e não sai de novo pela fila',
  (select texto like '%••••••%' and texto !~ '[0-9]{6}' and status = 'enviando' and validade <= now() and ignora_sair
     from ag_wa_saida where barbearia_id = cb() and chave = ag_chave('11900000382') and tipo = 'codigo' order by id desc limit 1),
  (select to_jsonb(s) - 'texto' from ag_wa_saida s where barbearia_id = cb() and tipo = 'codigo' order by id desc limit 1));
select chk('código: o banco guarda só a assinatura do código, nunca o código',
  (select hash <> ct('cod1') and length(hash) = 64 and enviado and saida_id is not null and expira_em > now() + interval '9 minutes'
     from ag_cli_codigos where barbearia_id = cb() and chave = ag_chave('11900000382') order by id desc limit 1));
insert into cr values ('p3', ag_cli_pedir_codigo(cb(), '(11) 90000-0387')::jsonb);
select chk('código: número que nunca marcou recebe a mesma resposta, mas nada sai (não dá para descobrir quem é cliente)',
  cok('p3') and (cv('p3') - 'telefone') = (cv('p2') - 'telefone') and cped('11900000387') = 0
  and (select not enviado and saida_id is null from ag_cli_codigos where chave = ag_chave('11900000387') order by id desc limit 1), cv('p3'));

-- ---------------------------------------------------------------- 3) entrar com o código
insert into cr values ('e1', ag_cli_entrar(cb(), '11900000382', cerrado('11900000382'))::jsonb);
select chk('entrar: código errado não entra (e conta a tentativa)', cmot('e1') = 'codigo'
  and (select tentativas = 1 from ag_cli_codigos where chave = ag_chave('11900000382') order by id desc limit 1), cv('e1'));
insert into cr values ('e2', ag_cli_entrar(cb(), '11900000382', 'abc')::jsonb);
select chk('entrar: código que não tem 6 números é recusado sem contar tentativa', cmot('e2') = 'codigo'
  and (select tentativas = 1 from ag_cli_codigos where chave = ag_chave('11900000382') order by id desc limit 1), cv('e2'));
insert into cr values ('e3', ag_cli_entrar(cb(), '(11) 90000-0382', ct('cod1'))::jsonb);
insert into ctk values ('tA', cv('e3')->>'token');
select chk('entrar: código certo entra e o aparelho fica conectado (60 dias)',
  cok('e3') and ct('tA') ~ '^C1\.[0-9a-f]{48}$'
  and (select origem = 'codigo' and chave = ag_chave('11900000382') and expira_em > now() + interval '59 days'
         and revogado_em is null from ag_cli_sessoes where hash = ag_cli_hash(ct('tA'))), cv('e3'));
select chk('entrar: o aparelho é guardado só pela assinatura', not exists(select 1 from ag_cli_sessoes where hash = ct('tA')));
insert into cr values ('e4', ag_cli_entrar(cb(), '11900000382', ct('cod1'))::jsonb);
select chk('entrar: o mesmo código não serve duas vezes', cmot('e4') = 'expirado', cv('e4'));
-- Bruno: 5 erros e o código deixa de valer
insert into cr values ('pb', ag_cli_pedir_codigo(cb(), '11900000383')::jsonb);
insert into ctk values ('codB', ccod('11900000383'));
do $$ begin
  for i in 1..5 loop
    insert into cr values ('bw' || i, ag_cli_entrar(cb(), '11900000383', cerrado('11900000383'))::jsonb);
  end loop;
end $$;
insert into cr values ('bw6', ag_cli_entrar(cb(), '11900000383', ct('codB'))::jsonb);
select chk('entrar: depois de 5 erros o código não vale mais, nem o certo',
  cok('pb') and cmot('bw5') = 'codigo' and cmot('bw6') = 'expirado', jsonb_build_object('pb', cv('pb'), 'bw5', cv('bw5'), 'bw6', cv('bw6')));
-- Ana: no máximo 3 códigos a cada 15 minutos
insert into cr values ('p4', ag_cli_pedir_codigo(cb(), '11900000382')::jsonb);
insert into cr values ('p5', ag_cli_pedir_codigo(cb(), '11900000382')::jsonb);
insert into ctk values ('cod3', ccod('11900000382'));
insert into cr values ('p6', ag_cli_pedir_codigo(cb(), '11900000382')::jsonb);
select chk('código: o 4º pedido em 15 minutos espera (e nada sai)',
  cok('p4') and cok('p5') and cmot('p6') = 'limite' and cped('11900000382') = 3
  and (select count(*) = 3 from ag_cli_codigos where chave = ag_chave('11900000382')), cv('p6'));
-- Ana: 10 erros na hora e para de aceitar, mesmo com código bom
do $$ begin
  for i in 1..5 loop
    insert into cr values ('aw' || i, ag_cli_entrar(cb(), '11900000382', cerrado('11900000382'))::jsonb);
  end loop;
end $$;
insert into cr values ('aw6', ag_cli_entrar(cb(), '11900000382', ct('cod3'))::jsonb);
select chk('entrar: depois de 10 erros na mesma hora, espera', cmot('aw5') = 'codigo' and cmot('aw6') = 'limite', cv('aw6'));
-- no total: até 60 códigos por hora e 300 por dia (protege o número do WhatsApp)
insert into ag_cli_codigos(barbearia_id, chave, hash, expira_em, enviado)
select cb(), '1190001' || lpad(g::text, 3, '0'), 'lote', now() + interval '10 minutes', true from generate_series(1, 60) g;
insert into cr values ('pt', ag_cli_pedir_codigo(cb(), '11900000386')::jsonb);
select chk('código: passou de 60 códigos na hora, espera', cmot('pt') = 'limite' and cped('11900000386') = 0, cv('pt'));
delete from ag_cli_codigos where hash = 'lote';
insert into ag_cli_codigos(barbearia_id, chave, hash, criado_em, expira_em, enviado)
select cb(), '1190001' || lpad(g::text, 3, '0'), 'lote', now() - interval '2 hours', now(), true from generate_series(1, 300) g;
insert into cr values ('pt2', ag_cli_pedir_codigo(cb(), '11900000386')::jsonb);
select chk('código: passou de 300 códigos no dia, espera', cmot('pt2') = 'limite' and cped('11900000386') = 0, cv('pt2'));
delete from ag_cli_codigos where hash = 'lote';
-- por aparelho (IP que o Supabase repassa): até 10 por hora, mesmo trocando de número
do $$ begin perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.9","x-forwarded-for":"203.0.113.9"}', false); end $$;
do $$ begin
  for i in 1..11 loop
    insert into cr values ('ip' || i, ag_cli_pedir_codigo(cb(), '1190002' || lpad(i::text, 4, '0'))::jsonb);
  end loop;
end $$;
do $$ begin perform set_config('request.headers', '{"cf-connecting-ip":"198.51.100.7"}', false); end $$;
insert into cr values ('ip12', ag_cli_pedir_codigo(cb(), '11900020012')::jsonb);
do $$ begin perform set_config('request.headers', '', false); end $$;
select chk('código: o mesmo aparelho pede no máximo 10 por hora (outro aparelho continua pedindo)',
  cok('ip10') and cmot('ip11') = 'limite' and cok('ip12')
  and (select count(distinct ip_hash) = 2 and bool_and(ip_hash ~ '^[0-9a-f]{64}$') from ag_cli_codigos where chave like '110002%')
  and not exists(select 1 from ag_cli_codigos where ip_hash like '%203.0.113%'), cv('ip11'));

-- ---------------------------------------------------------------- 4) WhatsApp em teste ou desconectado
update ag_wa_config set modo_teste = true where barbearia_id = cb();
insert into cr values ('i2', ag_cli_info(cb())::jsonb);
insert into cr values ('m1', ag_cli_pedir_codigo(cb(), '11900000383')::jsonb);
insert into cr values ('m2', ag_cli_pedir_codigo(cb(), '11900000385')::jsonb);
insert into ctk values ('codD', ccod('11900000385'));
select chk('modo de teste: o site esconde "Meus horários" (o botão)', (cv('i2')->>'area')::boolean and not (cv('i2')->>'entrar')::boolean, cv('i2'));
select chk('modo de teste: o código não sai para quem não é número de teste', cmot('m1') = 'whatsapp_off', cv('m1'));
select chk('modo de teste: o número de teste recebe o código', cok('m2') and cped('11900000385') = 1 and ct('codD') ~ '^[0-9]{6}$', cv('m2'));
update ag_wa_config set modo_teste = false, status_conexao = 'desconectado' where barbearia_id = cb();
insert into cr values ('i3', ag_cli_info(cb())::jsonb);
insert into cr values ('m3', ag_cli_pedir_codigo(cb(), '11900000385')::jsonb);
select chk('desconectado: o botão some e o código não sai', not (cv('i3')->>'entrar')::boolean and cmot('m3') = 'whatsapp_off'
  and cped('11900000385') = 1, cv('m3'));
update ag_wa_config set status_conexao = 'conectado' where barbearia_id = cb();
insert into cr values ('m4', ag_cli_entrar(cb(), '11900000385', ct('codD'))::jsonb);
insert into ctk values ('tD', cv('m4')->>'token');
select chk('modo de teste: com o código, o número de teste entra', cok('m4'), cv('m4'));

-- ---------------------------------------------------------------- 5) meus horários
insert into cr values ('d1x', cdados(ct('tA')));
select chk('meus horários: nome, telefone e os próximos horários só da Ana',
  cok('d1x') and cv('d1x')->>'nome' = 'Ana Cliente' and cv('d1x')->>'telefone' = '11900000382'
  and jsonb_array_length(cv('d1x')->'proximos') = 2 and citem(cv('d1x'), cagid('a1')) is not null
  and citem(cv('d1x'), cagid('a2')) is not null and citem(cv('d1x'), cagid('b1')) is null
  and cv('d1x')->'clube' = 'null'::jsonb, cv('d1x'));
select chk('meus horários: cada horário diz se pode desmarcar e remarcar, o valor e o profissional',
  citem(cv('d1x'), cagid('a1'))->'cancelar' = 'null'::jsonb and citem(cv('d1x'), cagid('a1'))->'remarcar' = 'null'::jsonb
  and (citem(cv('d1x'), cagid('a1'))->>'valor')::numeric = (select preco from ag_agendamento_servicos where agendamento_id = cagid('a1'))
  and (citem(cv('d1x'), cagid('a1'))->>'pago')::numeric = 0 and citem(cv('d1x'), cagid('a1'))->>'barbeiro' = 'Saulo'
  and citem(cv('d1x'), cagid('a1'))->>'inicio' = '09:00' and citem(cv('d1x'), cagid('a1'))->>'servicos' like '%Corte de cabelo%'
  and not (citem(cv('d1x'), cagid('a1'))->>'clube')::boolean, citem(cv('d1x'), cagid('a1')));
select chk('meus horários: para trocar de profissional só aparecem os que fazem o serviço',
  citem(cv('d1x'), cagid('a1'))->'pode_com' ? cbarb('Saulo')::text and citem(cv('d1x'), cagid('a1'))->'pode_com' ? cbarb('Gustavo')::text
  and not (citem(cv('d1x'), cagid('a1'))->'pode_com' ? cbarb('Rael')::text)
  and citem(cv('d1x'), cagid('a2'))->'pode_com' ? cbarb('Rael')::text, citem(cv('d1x'), cagid('a1'))->'pode_com');
select chk('meus horários: regras para o site mostrar (sem prazo, até 2 remarcações)',
  (cv('d1x')->'regras'->>'cancelar')::boolean and (cv('d1x')->'regras'->>'remarcar')::boolean
  and (cv('d1x')->'regras'->>'remarcar_max')::int = 2 and (cv('d1x')->'regras'->>'cancelar_min')::int = 0, cv('d1x')->'regras');
insert into cr values ('d2x', cdados('C1.' || repeat('0', 48)));
insert into cr values ('d3x', cdados('qualquer coisa'));
insert into cr values ('d4x', cdados(null));
select chk('meus horários: sem aparelho conectado não mostra nada', cmot('d2x') = 'sessao' and cmot('d3x') = 'sessao'
  and cmot('d4x') = 'sessao' and not (cv('d2x') ? 'proximos'), cv('d2x'));
insert into cr values ('d5x', ag_cli_dados('0e000000-0000-4000-8000-0000000000ff', ct('tA'))::jsonb);
select chk('meus horários: o aparelho de uma barbearia não serve em outra', not cok('d5x'), cv('d5x'));
-- renova: 60 dias a cada uso (no máximo 180 desde que entrou)
update ag_cli_sessoes set usado_em = now() - interval '2 days', expira_em = now() + interval '1 day' where hash = ag_cli_hash(ct('tA'));
insert into cr values ('d6x', cdados(ct('tA')));
select chk('aparelho: usou de novo, renova por mais 60 dias',
  cok('d6x') and ((cses(ct('tA'))).expira_em > now() + interval '59 days') and ((cses(ct('tA'))).usado_em > now() - interval '1 minute'));
update ag_cli_sessoes set criado_em = now() - interval '175 days', usado_em = now() - interval '2 days' where hash = ag_cli_hash(ct('tA'));
insert into cr values ('d7x', cdados(ct('tA')));
select chk('aparelho: depois de 180 dias precisa entrar de novo (não renova para sempre)',
  cok('d7x') and (cses(ct('tA'))).expira_em < now() + interval '6 days');
update ag_cli_sessoes set criado_em = now(), usado_em = now(), expira_em = now() + interval '60 days' where hash = ag_cli_hash(ct('tA'));

-- ---------------------------------------------------------------- 6) horários para remarcar
insert into cr values ('h1', ag_cli_horarios(cb(), ct('tA'), cagid('a1'), cbarb('Saulo'), cdia())::jsonb);
select chk('horários: lista os livres do dia sem o horário atual e sem encostar no Bruno',
  cok('h1') and (cv('h1')->>'duracao')::int = (cag('a1')).duracao_min
  and cv('h1')->'horarios' ? '08:30' and cv('h1')->'horarios' ? '09:15' and not (cv('h1')->'horarios' ? '09:00')
  and not (cv('h1')->'horarios' ? '09:30') and not (cv('h1')->'horarios' ? '10:00') and cv('h1')->'horarios' ? '11:00', cv('h1'));
insert into cr values ('h2', ag_cli_horarios(cb(), ct('tA'), cagid('a1'), cbarb('Rael'), cdia())::jsonb);
insert into cr values ('h3', ag_cli_horarios(cb(), ct('tA'), cagid('a1'), gen_random_uuid(), cdia())::jsonb);
select chk('horários: profissional que não faz o serviço (ou que não existe) é recusado',
  cmot('h2') = 'barbeiro' and cmot('h3') = 'barbeiro', jsonb_build_object('h2', cv('h2'), 'h3', cv('h3')));
insert into cr values ('h4', ag_cli_horarios(cb(), ct('tA'), cagid('b1'), cbarb('Saulo'), cdia())::jsonb);
select chk('horários: horário de outra pessoa não aparece', cmot('h4') = 'nao_encontrado', cv('h4'));
insert into cr values ('h5', ag_cli_horarios(cb(), ct('tA'), cagid('a1'), cbarb('Saulo'), ag_hoje() + 61)::jsonb);
insert into cr values ('h6', ag_cli_horarios(cb(), ct('tA'), cagid('a1'), cbarb('Saulo'), ag_hoje() - 1)::jsonb);
select chk('horários: depois do limite de dias ou no passado, nada',
  cok('h5') and jsonb_array_length(cv('h5')->'horarios') = 0 and cok('h6') and jsonb_array_length(cv('h6')->'horarios') = 0,
  jsonb_build_object('h5', cv('h5'), 'h6', cv('h6')));

-- ---------------------------------------------------------------- 7) remarcar
insert into cr values ('r1', ag_cli_remarcar(cb(), ct('tA'), cagid('a1'), cbarb('Saulo'), cdia(), '10:00')::jsonb);
select chk('remarcar: horário ocupado é recusado', cmot('r1') = 'ocupado', cv('r1'));
insert into cr values ('r2', ag_cli_remarcar(cb(), ct('tA'), cagid('a1'), cbarb('Saulo'), cdia(), '09:00')::jsonb);
select chk('remarcar: o mesmo horário não conta', cmot('r2') = 'igual', cv('r2'));
insert into cr values ('r2b', ag_cli_remarcar(cb(), ct('tA'), cagid('a1'), cbarb('Saulo'), cdia(), '09:07')::jsonb);
insert into cr values ('r2c', ag_cli_remarcar(cb(), ct('tA'), cagid('a1'), cbarb('Saulo'), cdia(), '12:30')::jsonb);
select chk('remarcar: fora da grade ou no almoço não dá', cmot('r2b') = 'indisponivel' and cmot('r2c') = 'indisponivel',
  jsonb_build_object('r2b', cv('r2b'), 'r2c', cv('r2c')));
insert into cr values ('r2d', ag_cli_remarcar(cb(), ct('tA'), cagid('a1'), cbarb('Saulo'), ag_hoje(), '08:30')::jsonb);
insert into cr values ('r2e', ag_cli_remarcar(cb(), ct('tA'), cagid('a1'), cbarb('Saulo'), ag_hoje() + 61, '09:00')::jsonb);
insert into cr values ('r2f', ag_cli_remarcar(cb(), ct('tA'), cagid('a1'), cbarb('Rael'), cdia(), '11:00')::jsonb);
select chk('remarcar: hora que já passou, dia depois do limite e profissional que não faz o serviço são recusados',
  cmot('r2d') = 'passado' and cmot('r2e') = 'data' and cmot('r2f') = 'barbeiro',
  jsonb_build_object('r2d', cv('r2d'), 'r2e', cv('r2e'), 'r2f', cv('r2f')));
insert into cr values ('r3', ag_cli_remarcar(cb(), ct('tA'), cagid('a1'), cbarb('Saulo'), cdia(), '11:00')::jsonb);
select chk('remarcar: horário livre muda na hora e conta 1 remarcação pelo site',
  cok('r3') and cv('r3')->>'inicio' = '11:00' and cv('r3')->>'barbeiro' = 'Saulo'
  and (cag('a1')).inicio = '11:00' and (cag('a1')).remarcacoes_site = 1 and (cag('a1')).status = 'confirmado'
  and not (cag('a1')).encaixe, cv('r3'));
select chk('remarcar: o painel recebe o aviso "Cliente remarcou"', cnot(cagid('a1'), 'Cliente remarcou') = 1
  and cnot(cagid('a1'), 'Agendamento remarcado') = 0);
select chk('remarcar: a mensagem do horário antigo não sai; a confirmação vai com o horário novo',
  exists(select 1 from ag_wa_saida where ref_id = cagid('a1') and tipo in ('confirmacao', 'remarcado') and status = 'pendente'
           and ref_txt = to_char(cdia(), 'YYYY-MM-DD') || ' 11:00')
  and not exists(select 1 from ag_wa_saida where ref_id = cagid('a1') and status = 'pendente'
                   and ref_txt = to_char(cdia(), 'YYYY-MM-DD') || ' 09:00'));
insert into cr values ('r4', ag_cli_remarcar(cb(), ct('tA'), cagid('a1'), cbarb('Gustavo'), cdia(), '10:00')::jsonb);
select chk('remarcar: pode trocar de profissional (o preço passa a ser o dele)',
  cok('r4') and (cag('a1')).barbeiro_id = cbarb('Gustavo') and (cag('a1')).remarcacoes_site = 2
  and (select preco = ag_preco(cbarb('Gustavo'), cserv('Corte de cabelo')) from ag_agendamento_servicos where agendamento_id = cagid('a1')), cv('r4'));
insert into cr values ('r5', ag_cli_remarcar(cb(), ct('tA'), cagid('a1'), cbarb('Gustavo'), cdia(), '11:00')::jsonb);
insert into cr values ('r5d', cdados(ct('tA')));
select chk('remarcar: a 3ª remarcação do mesmo horário não passa (limite 2)', cmot('r5') = 'limite'
  and citem(cv('r5d'), cagid('a1'))->>'remarcar' = 'limite' and (cag('a1')).inicio = '10:00', cv('r5'));
insert into cr values ('r6', ag_cli_remarcar(cb(), ct('tA'), cagid('b1'), cbarb('Saulo'), cdia(), '11:00')::jsonb);
select chk('remarcar: não mexe no horário de outra pessoa', cmot('r6') = 'nao_encontrado'
  and (cag('b1')).inicio = '10:00', cv('r6'));
update ag_config set remarcar_antecedencia_min = 60 * 24 * 40 where barbearia_id = cb();
insert into cr values ('r7', ag_cli_remarcar(cb(), ct('tA'), cagid('a2'), cbarb('Gustavo'), cdia(1), '15:00')::jsonb);
insert into cr values ('r7d', cdados(ct('tA')));
select chk('remarcar: dentro do prazo mínimo ("até X antes") não passa', cmot('r7') = 'prazo'
  and citem(cv('r7d'), cagid('a2'))->>'remarcar' = 'prazo' and citem(cv('r7d'), cagid('a2'))->'cancelar' = 'null'::jsonb, cv('r7'));
update ag_config set remarcar_antecedencia_min = 0, cliente_remarcar = false where barbearia_id = cb();
insert into cr values ('r8', ag_cli_remarcar(cb(), ct('tA'), cagid('a2'), cbarb('Gustavo'), cdia(1), '15:00')::jsonb);
insert into cr values ('r8h', ag_cli_horarios(cb(), ct('tA'), cagid('a2'), cbarb('Gustavo'), cdia(1))::jsonb);
select chk('remarcar: desligado no painel, não remarca', cmot('r8') = 'desligado' and cmot('r8h') = 'desligado', cv('r8'));
update ag_config set cliente_remarcar = true where barbearia_id = cb();
insert into cr values ('r9', ag_cli_remarcar(cb(), 'C1.' || repeat('1', 48), cagid('a2'), cbarb('Gustavo'), cdia(1), '15:00')::jsonb);
select chk('remarcar: sem aparelho conectado não remarca', cmot('r9') = 'sessao', cv('r9'));

-- ---------------------------------------------------------------- 8) clube (Clara entra pelo link da mensagem)
insert into cr values ('lc', ag_cli_link(cb(), ag_cli_link_token(cag('c2')))::jsonb);
insert into ctk values ('tC', cv('lc')->>'token');
insert into cr values ('dc', cdados(ct('tC')));
select chk('clube: pelo link, a Clara entra e vê o plano e os dois horários do clube',
  cok('lc') and (cv('lc')->>'destaque')::uuid = cagid('c2') and cok('dc') and cv('dc')->'clube'->>'plano' = 'Clube Área'
  and jsonb_array_length(cv('dc')->'proximos') = 2 and (citem(cv('dc'), cagid('c2'))->>'clube')::boolean
  and (citem(cv('dc'), cagid('c2'))->>'valor')::numeric = 0 and cv('dc')->>'nome' = 'Clara Assinante', cv('dc'));
insert into cr values ('k1', ag_cli_remarcar(cb(), ct('tC'), cagid('c2'), cbarb('Gustavo'), ag_hoje() + 3,
  clivre('c2', 'Gustavo', ag_hoje() + 3))::jsonb);
select chk('clube: trazer o horário de janeiro para esta semana passaria do limite', cmot('k1') = 'limite_clube'
  and (cag('c2')).data = cdia(), cv('k1'));
insert into cr values ('k2', ag_cli_remarcar(cb(), ct('tC'), cagid('c1'), cbarb('Gustavo'), ag_hoje() + 4,
  clivre('c1', 'Gustavo', ag_hoje() + 4))::jsonb);
select chk('clube: trocar de dia dentro da mesma semana pode', cok('k2') and (cag('c1')).data = ag_hoje() + 4, cv('k2'));

-- ---------------------------------------------------------------- 9) desmarcar
insert into cr values ('x1', ag_cli_cancelar(cb(), ct('tA'), cagid('a2'))::jsonb);
select chk('desmarcar: o horário é desmarcado pelo cliente', cok('x1') and (cag('a2')).status = 'cancelado'
  and (cag('a2')).cancelado_por = 'cliente', cv('x1'));
select chk('desmarcar: o painel recebe "Cliente desmarcou" e os lembretes daquele horário não saem mais',
  cnot(cagid('a2'), 'Cliente desmarcou') = 1 and cnot(cagid('a2'), 'Agendamento cancelado') = 0
  and not exists(select 1 from ag_wa_saida where ref_id = cagid('a2') and status = 'pendente'));
insert into cr values ('x2', ag_cli_cancelar(cb(), ct('tA'), cagid('a2'))::jsonb);
insert into cr values ('x2d', cdados(ct('tA')));
select chk('desmarcar: já desmarcado não desmarca de novo e sai da lista', cmot('x2') = 'status'
  and citem(cv('x2d'), cagid('a2')) is null, cv('x2'));
update ag_config set cancelar_antecedencia_min = 60 * 24 * 40 where barbearia_id = cb();
insert into cr values ('x3', ag_cli_cancelar(cb(), ct('tA'), cagid('a1'))::jsonb);
select chk('desmarcar: dentro do prazo mínimo não desmarca', cmot('x3') = 'prazo' and (cag('a1')).status = 'confirmado', cv('x3'));
update ag_config set cancelar_antecedencia_min = 0, cliente_cancelar = false where barbearia_id = cb();
insert into cr values ('x4', ag_cli_cancelar(cb(), ct('tA'), cagid('a1'))::jsonb);
select chk('desmarcar: desligado no painel, não desmarca', cmot('x4') = 'desligado', cv('x4'));
update ag_config set cliente_cancelar = true where barbearia_id = cb();
-- Bruno pagou online: entra pelo link e não consegue desmarcar
insert into ag_pagamentos(barbearia_id, agendamento_id, data, forma_nome, valor) values (cb(), cagid('b1'), ag_hoje(), 'InfinitePay Pix', 40);
insert into cr values ('lb', ag_cli_link(cb(), ag_cli_link_token(cag('b1')))::jsonb);
insert into ctk values ('tB', cv('lb')->>'token');
insert into cr values ('x5', ag_cli_cancelar(cb(), ct('tB'), cagid('b1'))::jsonb);
insert into cr values ('x5d', cdados(ct('tB')));
select chk('desmarcar: horário já pago não se desmarca pelo site (mas pode remarcar)',
  cmot('x5') = 'pago' and (cag('b1')).status = 'confirmado' and citem(cv('x5d'), cagid('b1'))->>'cancelar' = 'pago'
  and citem(cv('x5d'), cagid('b1'))->'remarcar' = 'null'::jsonb and (citem(cv('x5d'), cagid('b1'))->>'pago')::numeric = 40, cv('x5'));
insert into cr values ('x6', ag_cli_cancelar(cb(), ct('tA'), cagid('b1'))::jsonb);
select chk('desmarcar: não desmarca o horário de outra pessoa', cmot('x6') = 'nao_encontrado', cv('x6'));

-- ---------------------------------------------------------------- 10) link das mensagens
insert into ctk values ('la', ag_wa_vars_ag(cag('a1'), cwa())->>'link_horarios');
select chk('link: {link_horarios} abre o site já no "Meus horários" (link assinado)',
  ct('la') ~ '^https://agendar\.test/\?h=[A-Za-z0-9_-]{43}$', to_jsonb(ct('la')));
insert into cr values ('l1', ag_cli_link(cb(), substring(ct('la') from '\?h=(.*)$'))::jsonb);
select chk('link: entra e destaca o horário da mensagem', cok('l1') and (cv('l1')->>'destaque')::uuid = cagid('a1')
  and (cses(cv('l1')->>'token')).origem = 'link', cv('l1'));
insert into ctk values ('lt', substring(ct('la') from '\?h=(.*)$'));
insert into cr values ('l2', ag_cli_link(cb(), overlay(ct('lt') placing case when substr(ct('lt'), 30, 1) = 'A' then 'B' else 'A' end from 30 for 1))::jsonb);
insert into cr values ('l3', ag_cli_link(cb(), 'abc')::jsonb);
insert into cr values ('l3b', ag_cli_link(cb(), null)::jsonb);
select chk('link: alterado ou inventado não entra', cmot('l2') = 'link' and cmot('l3') = 'link' and cmot('l3b') = 'link',
  jsonb_build_object('l2', cv('l2'), 'l3', cv('l3')));
insert into cr values ('l4', ag_cli_link(cb(), clink(cagid('a1'), ag_hoje() - 1))::jsonb);
insert into cr values ('l5', ag_cli_link(cb(), clink(cagid('a1'), ag_hoje()))::jsonb);
select chk('link: vale até 30 dias depois do horário; vencido não entra', cmot('l4') = 'link' and cok('l5'),
  jsonb_build_object('l4', cv('l4'), 'l5', cv('l5')));
insert into ctk values ('ld', ag_cli_link_token(cag('d1')));
update ag_agendamentos set cliente_telefone = '11900000386', cliente_chave = ag_chave('11900000386') where id = cagid('d1');
insert into cr values ('l6', ag_cli_link(cb(), ct('ld'))::jsonb);
select chk('link: se o número do horário mudar, o link antigo deixa de valer', cmot('l6') = 'link', cv('l6'));
insert into cr values ('l7', ag_cli_link('0e000000-0000-4000-8000-0000000000ff', ct('lt'))::jsonb);
select chk('link: o link de uma barbearia não abre outra', not cok('l7'), cv('l7'));
update ag_wa_config set site_url = 'https://agendar.test/?origem=wa' where barbearia_id = cb();
select chk('link: endereço do site com "?" ganha "&h="',
  ag_wa_vars_ag(cag('a1'), cwa())->>'link_horarios' ~ '^https://agendar\.test/\?origem=wa&h=[A-Za-z0-9_-]{43}$');
update ag_wa_config set site_url = 'https://agendar.test/' where barbearia_id = cb();
select chk('textos: a confirmação padrão já leva o link para ver, remarcar ou desmarcar',
  ag_wa_preencher(ag_wa_padrao('confirmacao'), ag_wa_vars_ag(cag('a1'), cwa())) like '%Para ver, remarcar ou desmarcar: https://agendar.test/?h=%');
select chk('textos: a resposta ao 2 leva o link para o cliente escolher o novo horário',
  ag_wa_padrao('resp_remarcar') like '%{link_horarios}%' and ag_wa_padrao('lembrete_dia') like '%Responda 1%');
select chk('textos: o código aparece com nome no histórico', ag_wa_nome_tipo('codigo') = 'Código de acesso (Meus horários)'
  and ag_wa_nome_tipo('confirmacao') = 'Confirmação');

-- ---------------------------------------------------------------- 11) aparelhos: sair e limite de 10
insert into cr values ('z1', ag_cli_sair(cb(), ct('tD'))::jsonb);
insert into cr values ('z1d', cdados(ct('tD')));
select chk('sair: o aparelho desconecta e não vê mais nada', cok('z1') and cmot('z1d') = 'sessao', cv('z1d'));
insert into cr values ('z2', ag_cli_sair(cb(), 'lixo')::jsonb);
select chk('sair: código estranho só responde ok', cok('z2'));
do $$ begin
  for i in 1..11 loop
    insert into ctk values ('n' || i, ag_cli_sessao_nova(cb(), ag_chave('11900000383'), 'codigo'));
  end loop;
end $$;
select chk('aparelhos: até 10 por número; os mais antigos saem',
  (select count(*) = 10 from ag_cli_sessoes where chave = ag_chave('11900000383') and revogado_em is null)
  and (cdados(ct('n1'))->>'motivo') = 'sessao' and (cdados(ct('tB'))->>'motivo') = 'sessao'
  and (cdados(ct('n11'))->>'ok')::boolean);
update ag_cli_sessoes set expira_em = now() - interval '1 minute' where hash = ag_cli_hash(ct('n11'));
select chk('aparelhos: vencido precisa entrar de novo', (cdados(ct('n11'))->>'motivo') = 'sessao');

-- ---------------------------------------------------------------- 12) área desligada no painel
update ag_config set cliente_area = false where barbearia_id = cb();
insert into cr values ('o1', ag_cli_info(cb())::jsonb);
insert into cr values ('o2', ag_cli_pedir_codigo(cb(), '11900000384')::jsonb);
insert into cr values ('o3', cdados(ct('tA')));
insert into cr values ('o4', ag_cli_link(cb(), ct('lt'))::jsonb);
insert into cr values ('o5', ag_cli_entrar(cb(), '11900000384', '123456')::jsonb);
insert into cr values ('o6', ag_cli_cancelar(cb(), ct('tA'), cagid('a1'))::jsonb);
select chk('desligado: o site não mostra "Meus horários" e nada funciona',
  not (cv('o1')->>'area')::boolean and not (cv('o1')->>'entrar')::boolean and cmot('o2') = 'desligado' and cmot('o3') = 'desligado'
  and cmot('o4') = 'desligado' and cmot('o5') = 'desligado' and cmot('o6') = 'desligado' and (cag('a1')).status = 'confirmado', cv('o1'));
select chk('desligado: {link_horarios} vira o link do site', ag_wa_vars_ag(cag('a1'), cwa())->>'link_horarios' = 'https://agendar.test/');
update ag_wa_config set site_url = null where barbearia_id = cb();
select chk('sem endereço do site: {link_horarios} fica vazio', ag_wa_vars_ag(cag('a1'), cwa())->>'link_horarios' = '');
update ag_wa_config set site_url = 'https://agendar.test/' where barbearia_id = cb();
update ag_config set cliente_area = true where barbearia_id = cb();

-- ---------------------------------------------------------------- 13) painel: Configurações › Área do cliente
insert into cr values ('g1', tt('cli_config_salvar', '{"cliente_remarcar_max":50,"cliente_cancelar":false}'));
select chk('painel: salva a área do cliente (remarcações vão até 10)', cok('g1')
  and (select cliente_remarcar_max = 10 and not cliente_cancelar and cliente_remarcar and cliente_area from ag_config where barbearia_id = cb()), cv('g1'));
insert into cr values ('g2', tt('cli_config_salvar', '{"cliente_remarcar_max":0,"cliente_cancelar":true}'));
select chk('painel: no mínimo 1 remarcação', cok('g2')
  and (select cliente_remarcar_max = 1 and cliente_cancelar from ag_config where barbearia_id = cb()), cv('g2'));
insert into cr values ('g3', tt('cli_config_salvar', '{"cliente_remarcar_max":"abc","cliente_area":false}'));
select chk('painel: número estranho não muda o máximo', cok('g3')
  and (select cliente_remarcar_max = 1 and not cliente_area from ag_config where barbearia_id = cb()), cv('g3'));
insert into cr values ('g4', tt('cli_config_salvar', '{"cliente_remarcar_max":2,"cliente_area":true}'));
select chk('painel: os dados do painel trazem as opções novas', cok('g4')
  and (tt('dados')->'config'->>'cliente_remarcar_max')::int = 2 and (tt('dados')->'config'->>'cliente_area')::boolean
  and tt('dados')->'config' ? 'cliente_cancelar' and tt('dados')->'config' ? 'cliente_remarcar');
insert into cr values ('u1', tt('usuario_salvar', jsonb_build_object('nome', 'Ryan', 'login', 'ryan_area', 'senha', 'tesoura12',
  'barbeiro_id', cbarb('Ryan'), 'perms', '{}'::jsonb)));
insert into cr values ('u1l', ag_painel_entrar(cb(), 'ryan_area', 'tesoura12', 'aparelho-area')::jsonb);
insert into cr values ('u1c', ag_adm(cb(), cv('u1l')->>'token', 'cli_config_salvar', '{"cliente_area":false}')::jsonb);
select chk('painel: barbeiro sem a permissão Configurações não muda a área do cliente',
  cok('u1') and cok('u1l') and cmot('u1c') = 'permissao' and (select cliente_area from ag_config where barbearia_id = cb()),
  jsonb_build_object('u1', cv('u1'), 'u1l', cv('u1l') - 'token', 'u1c', cv('u1c')));

-- ---------------------------------------------------------------- 14) segurança
select chk('segurança: tabelas novas fechadas para o público',
  not has_table_privilege('anon', 'ag_cli_codigos', 'select') and not has_table_privilege('anon', 'ag_cli_sessoes', 'select')
  and not has_table_privilege('anon', 'ag_cli_segredo', 'select') and not has_table_privilege('authenticated', 'ag_cli_segredo', 'select')
  and (select bool_and(relrowsecurity) from pg_class where relname in ('ag_cli_codigos', 'ag_cli_sessoes', 'ag_cli_segredo')));
select chk('segurança: o público só chama as 9 funções do site',
  (select count(*) = 9 from pg_proc p where p.proname like 'ag\_cli\_%' and has_function_privilege('anon', p.oid, 'execute'))
  and not has_function_privilege('anon', 'ag_wa_enviar_ja(uuid,text,text,text,text,text)', 'execute')
  and not has_function_privilege('anon', 'ag_wa_link_horarios(ag_agendamentos,ag_wa_config)', 'execute')
  and not has_function_privilege('anon', 'ag_x_cli_config_salvar(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_wa_vars_ag(ag_agendamentos,ag_wa_config)', 'execute'));
set role anon;
do $$ begin
  perform chk('segurança: o site pergunta o que está ligado', (ag_cli_info('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7')->>'area')::boolean);
exception when others then perform chk('segurança: o site pergunta o que está ligado', false, to_jsonb(sqlerrm)); end $$;
do $$ begin
  perform chk('segurança: sem aparelho conectado o site não vê horários de ninguém',
    ag_cli_dados('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', 'C1.' || repeat('0', 48))->>'motivo' = 'sessao');
exception when others then perform chk('segurança: sem aparelho conectado o site não vê horários de ninguém', false, to_jsonb(sqlerrm)); end $$;
do $$ begin
  perform count(*) from ag_cli_codigos;
  perform chk('segurança: o público não lê os códigos', false);
exception when insufficient_privilege then perform chk('segurança: o público não lê os códigos', true); end $$;
do $$ begin
  perform count(*) from ag_cli_segredo;
  perform chk('segurança: o público não lê a chave secreta', false);
exception when insufficient_privilege then perform chk('segurança: o público não lê a chave secreta', true); end $$;
do $$ begin
  perform ag_cli_sessao_nova('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', '1190000038', 'codigo');
  perform chk('segurança: o público não cria aparelho conectado sem código', false);
exception when insufficient_privilege then perform chk('segurança: o público não cria aparelho conectado sem código', true); end $$;
do $$ begin
  perform ag_wa_enviar_ja('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', 'codigo', '11900000382', 'x', 'golpe', null);
  perform chk('segurança: o público não manda WhatsApp pelo número da barbearia', false);
exception when insufficient_privilege then perform chk('segurança: o público não manda WhatsApp pelo número da barbearia', true); end $$;
do $$ begin
  perform ag_x_cli_config_salvar('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', '{"cliente_area":false}');
  perform chk('segurança: o público não muda a configuração', false);
exception when insufficient_privilege then perform chk('segurança: o público não muda a configuração', true); end $$;
reset role;
delete from ag_barbeiro_servico where barbeiro_id = cbarb('Rael') and servico_id = cserv('Corte de cabelo') and faz = false;

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
