\set QUIET on
-- ===== App do cliente (034): celulares dos clientes, avisos automáticos e aviso do dono =====
-- Roda depois de teste_assinantes_importados.sql, com a 034 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Clientes de mentira (11) 90000-0901 a 0907. Endereços de push de mentira (fcm.googleapis.com/fcm/send/teste-cli-...):
-- nada sai daqui; o "acordar a função" fica em net.pedidos (pg_net de mentira).
-- Horários marcados pelo painel daqui a uns 40 dias (com o Ryan); lembretes com horário de hoje e de amanhã.
-- O que muda o banco fica numa instrução e a conferência na seguinte (os gatilhos rodam no fim da operação).
truncate res;
create temp table appr(k text primary key, v jsonb);
create temp table apptk(k text primary key, t text);
create temp table appid(k text primary key, id uuid);
create temp table appcfg0 as select * from ag_app_config;
create temp table appsis0 as select vapid_publica from ag_push_sistema where id = 1;
create temp table appcli0 as select barbearia_id, cliente_area from ag_config;
create or replace function appv(p text) returns jsonb language sql as $$ select v from appr where k = p $$;
create or replace function appok(k text) returns boolean language sql as $$ select coalesce((appv(k)->>'ok')::boolean, false) $$;
create or replace function appmot(k text) returns text language sql as $$ select appv(k)->>'motivo' $$;
create or replace function appnum(k text) returns int language sql as $$ select (appv(k)#>>'{}')::int $$;
create or replace function appb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function appbarb(n text) returns uuid language sql as $$ select id from ag_barbeiros where nome = n and barbearia_id = appb() $$;
create or replace function appserv(n text) returns uuid language sql as $$ select id from ag_servicos where nome = n and barbearia_id = appb() $$;
create or replace function apptel(n int) returns text language sql as $$ select '119000009' || lpad(n::text, 2, '0') $$;
create or replace function appch(n int) returns text language sql as $$ select ag_chave(apptel(n)) $$;
create or replace function apptok(p text) returns text language sql as $$ select t from apptk where k = p $$;
create or replace function appag(p text) returns uuid language sql as $$ select id from appid where k = p $$;
-- k-ésimo dia de trabalho (segunda a sábado) daqui a uns 40 dias
create or replace function appdia(k int default 0) returns date language sql as
$$ select d::date from generate_series(ag_hoje() + 40, ag_hoje() + 70, interval '1 day') d
    where extract(dow from d) <> 0 order by d offset k limit 1 $$;
-- endereço de push de mentira (Chrome) e as chaves do navegador no formato certo
create or replace function appep(k text) returns text language sql as $$ select 'https://fcm.googleapis.com/fcm/send/teste-cli-' || k || '-' || md5(k) $$;
create or replace function appkey(k text) returns text language sql as $$ select 'B' || left(repeat(md5('k' || k), 3), 86) $$;
create or replace function appauth(k text) returns text language sql as $$ select left(md5('auth' || k), 22) $$;
create or replace function appinsc(p_tok text, p_ep text, p_promo boolean default null) returns json language sql as
$$ select ag_app_inscrever(appb(), apptok(p_tok), appep(p_ep), appkey(p_ep), appauth(p_ep), 'Chrome no Android', p_promo) $$;
create or replace function appi(p_ep text) returns ag_app_inscricoes language sql as
$$ select * from ag_app_inscricoes where endpoint = appep(p_ep) $$;
-- quantos avisos de um tipo para um celular (com status, se pedir)
create or replace function appn(p_ep text, p_tipo text, p_status text default null) returns int language sql as
$$ select count(*)::int from ag_app_fila f join ag_app_inscricoes i on i.id = f.inscricao_id
    where i.endpoint = appep(p_ep) and f.tipo = p_tipo and (p_status is null or f.status = p_status) $$;
-- o último aviso de um tipo para um celular (e o de um horário)
create or replace function appf(p_ep text, p_tipo text) returns ag_app_fila language sql as
$$ select f.* from ag_app_fila f join ag_app_inscricoes i on i.id = f.inscricao_id
    where i.endpoint = appep(p_ep) and f.tipo = p_tipo order by f.id desc limit 1 $$;
create or replace function appfr(p_ep text, p_tipo text, p_ref uuid) returns ag_app_fila language sql as
$$ select f.* from ag_app_fila f join ag_app_inscricoes i on i.id = f.inscricao_id
    where i.endpoint = appep(p_ep) and f.tipo = p_tipo and f.ref_id = p_ref order by f.id desc limit 1 $$;
create or replace function appchave() returns text language sql as $$ select chave_acordar from ag_push_sistema where id = 1 $$;
create or replace function appacordou() returns int language sql as
$$ select count(*)::int from net.pedidos where url like '%/functions/v1/ag-push' and headers->>'x-ag-push' = appchave() $$;
-- marca pelo painel, com o Ryan (devolve a resposta do painel)
create or replace function appmarca(p_tel int, p_dia date, p_ini text, p_extra jsonb default '{}') returns jsonb language sql as
$$ select tt('agendar', jsonb_build_object('barbeiro_id', appbarb('Ryan'), 'data', p_dia, 'inicio', p_ini,
     'cliente_nome', 'Cliente App ' || p_tel, 'cliente_telefone', apptel(p_tel),
     'servicos', jsonb_build_array(appserv('Corte de cabelo'))) || p_extra) $$;
create or replace function appcriado(k text, i int default 0) returns uuid language sql as
$$ select ((appv(k)->'criados')->i->>'id')::uuid $$;
-- horário direto no banco (como o site: não passa pelo painel), com a hora em que foi marcado
create or replace function appdireto(p_tel int, p_ini timestamp, p_criado timestamptz) returns uuid language sql as
$$ insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim,
                                duracao_min, criado_em)
   values (appb(), appbarb('Ryan'), 'Cliente App ' || p_tel, apptel(p_tel), appch(p_tel), p_ini::date, p_ini::time,
           (p_ini + interval '45 minutes')::time, 45, p_criado) returning id $$;
update ag_config set cliente_area = true where barbearia_id = appb();

-- ---------------------------------------------------------------- 0. começa desligado; Ajustes no painel
select chk('ajustes: a barbearia começa com o app do cliente desligado (lembrete 2 h, convite para instalar ligado)',
  (select modo = 'desligado' and lembrete_min = 120 and convite_instalar and aviso_limite_dia = 2 and not vespera
          and avisar_marcado and avisar_fila and avisar_mensalidade
     from ag_app_config where barbearia_id = appb()));
insert into appr values ('cfg0', tt('app'));
select chk('ajustes: o painel lê o app do cliente (desligado, nenhum celular, nenhum aviso hoje)',
  appok('cfg0') and appv('cfg0')#>>'{config,modo}' = 'desligado' and (appv('cfg0')#>>'{contagem,aparelhos}')::int = 0
  and (appv('cfg0')->>'avisos_hoje')::int = 0 and jsonb_typeof(appv('cfg0')->'historico') = 'array', appv('cfg0'));
insert into appr values ('s1', tt('app_salvar', '{"modo":"teste"}'));
insert into appr values ('s2', tt('app_salvar', '{"modo":"teste","teste_telefones":["12345"]}'));
insert into appr values ('s3', tt('app_salvar', '{"lembrete_min":"duas"}'));
insert into appr values ('s4', tt('app_salvar', '{"mens_hora":"23:00"}'));
insert into appr values ('s5', tt('app_salvar', '{"vespera_hora":"25:00"}'));
insert into appr values ('s6', tt('app_salvar', '{"modo":"tudo"}'));
insert into appr values ('s6b', tt('app_salvar', '{"aviso_limite_dia":0}'));
select chk('ajustes: recusa "só números de teste" sem número, número curto, minutos e horas inválidos, hora fora das 8h-21h, modo errado',
  appmot('s1') = 'teste_vazio' and appmot('s2') = 'telefone' and appmot('s3') = 'dados' and appmot('s4') = 'app_hora'
  and appmot('s5') = 'dados' and appmot('s6') = 'dados' and appmot('s6b') = 'dados',
  jsonb_build_object('s1', appv('s1'), 's2', appv('s2'), 's3', appv('s3'), 's4', appv('s4'), 's5', appv('s5'), 's6', appv('s6'), 's6b', appv('s6b')));
select chk('ajustes: nada mudou com os pedidos recusados',
  (select modo = 'desligado' and cardinality(teste_telefones) = 0 and lembrete_min = 120 and mens_hora = '10:00'
     from ag_app_config where barbearia_id = appb()));
insert into appr values ('s7', tt('app_salvar', jsonb_build_object('modo', 'teste',
  'teste_telefones', jsonb_build_array('(11) 90000-0901', apptel(1), '(11) 90000-0902', '11 90000-0904', ''))));
select chk('ajustes: "só números de teste" com 3 números (o repetido entra uma vez, o vazio é ignorado)',
  appok('s7') and appv('s7')#>>'{config,modo}' = 'teste'
  and (select teste_telefones = array[apptel(1), apptel(2), apptel(4)] from ag_app_config where barbearia_id = appb()), appv('s7'));
insert into appr values ('s8', tt('app_salvar',
  '{"lembrete_min":90,"vespera":true,"vespera_hora":"19:30","mens_antes":2,"avisar_fila":false,"convite_instalar":false}'));
select chk('ajustes: muda só o que foi mandado (o resto fica como estava)', appok('s8')
  and (select lembrete_min = 90 and vespera and vespera_hora = '19:30' and mens_antes = 2 and not avisar_fila and avisar_marcado
              and not convite_instalar and modo = 'teste' and cardinality(teste_telefones) = 3
         from ag_app_config where barbearia_id = appb()), appv('s8'));
update ag_app_config set lembrete_min = 120, vespera = false, vespera_hora = '19:00', mens_antes = 3, avisar_fila = true,
       convite_instalar = true where barbearia_id = appb();

-- ---------------------------------------------------------------- 1. o cliente liga as notificações (precisa do login de Meus horários)
insert into apptk values
  ('c1', ag_cli_sessao_nova(appb(), appch(1), 'codigo')), ('c2', ag_cli_sessao_nova(appb(), appch(2), 'codigo')),
  ('c3', ag_cli_sessao_nova(appb(), appch(3), 'codigo')), ('c4', ag_cli_sessao_nova(appb(), appch(4), 'link'));
update ag_push_sistema set vapid_publica = 'B' || left(repeat(md5('vapid-app'), 3), 86) where id = 1;
insert into appr values ('e0', to_jsonb(ag_app_estado(appb())));
insert into appr values ('e1', to_jsonb(ag_app_estado(appb(), apptok('c1'))));
insert into appr values ('e3', to_jsonb(ag_app_estado(appb(), apptok('c3'))));
select chk('site: sem login não dá para ligar; número de teste com login pode (e recebe a chave pública); fora da lista não',
  appok('e0') and not (appv('e0')->>'pode')::boolean and appv('e0')->>'publica' is null and (appv('e0')->>'instalar')::boolean
  and (appv('e1')->>'pode')::boolean and (appv('e1')->>'ligado')::boolean and appv('e1')->>'publica' like 'B%'
  and not (appv('e1')->>'inscrito')::boolean
  and not (appv('e3')->>'pode')::boolean and appv('e3')->>'publica' is null,
  jsonb_build_object('e0', appv('e0'), 'e1', appv('e1'), 'e3', appv('e3')));
insert into appr values ('i_ses', to_jsonb(ag_app_inscrever(appb(), 'C1.' || repeat('0', 48), appep('x1'), appkey('x1'), appauth('x1'))));
insert into appr values ('i_lista', to_jsonb(appinsc('c3', 'x3')));
insert into appr values ('i_ep', to_jsonb(ag_app_inscrever(appb(), apptok('c1'), 'https://evil.example/push/1', appkey('x1'), appauth('x1'))));
insert into appr values ('i_ch', to_jsonb(ag_app_inscrever(appb(), apptok('c1'), appep('x1'), 'curta', appauth('x1'))));
select chk('site: recusa login inválido, número fora da lista de teste, endereço de push estranho e chaves erradas',
  appmot('i_ses') = 'sessao' and appmot('i_lista') = 'desligado' and appmot('i_ep') = 'push_endpoint' and appmot('i_ch') = 'push_chaves'
  and not exists(select 1 from ag_app_inscricoes where barbearia_id = appb()),
  jsonb_build_object('ses', appv('i_ses'), 'lista', appv('i_lista'), 'ep', appv('i_ep'), 'ch', appv('i_ch')));
insert into ag_push_inscricoes(barbearia_id, endpoint, p256dh, auth, aparelho)
values (appb(), appep('equipe'), appkey('equipe'), appauth('equipe'), 'PC da recepção');
insert into appr values ('i_eq', to_jsonb(appinsc('c1', 'equipe')));
select chk('site: o celular da equipe não vira celular de cliente', appmot('i_eq') = 'push_endpoint', appv('i_eq'));
delete from ag_push_inscricoes where endpoint = appep('equipe');
insert into appr values ('ac0', to_jsonb(appacordou()));
insert into appr values ('i1', to_jsonb(appinsc('c1', 'a1')));
select chk('site: liga as notificações do número do login (avisos sim, promoções não) e manda o "Notificações ligadas" na hora',
  appok('i1') and (appv('i1')->>'avisos')::boolean and not (appv('i1')->>'promo')::boolean
  and (appi('a1')).chave = appch(1) and (appi('a1')).ativo and (appi('a1')).aparelho = 'Chrome no Android'
  and (appi('a1')).sessao_id = (select id from ag_cli_sessoes where hash = ag_cli_hash(apptok('c1')))
  and appn('a1', 'boas_vindas', 'pendente') = 1 and (appf('a1', 'boas_vindas')).titulo = 'Notificações ligadas ✓'
  and appacordou() = appnum('ac0') + 1, appv('i1'));
insert into appr values ('i1b', to_jsonb(appinsc('c1', 'a1')));
select chk('site: ligar de novo no mesmo celular não duplica nem manda outro "ligadas"',
  appok('i1b') and (select count(*) from ag_app_inscricoes where endpoint = appep('a1')) = 1 and appn('a1', 'boas_vindas') = 1);
insert into appr values ('i1p', to_jsonb(appinsc('c1', 'a1', true)));
select chk('site: aceitar promoções grava quando aceitou', appok('i1p') and (appi('a1')).promo and (appi('a1')).promo_em is not null);
insert into appr values ('p1', to_jsonb(ag_app_preferencias(appb(), appep('a1'), false, false)));
select chk('site: desligar avisos e promoções neste celular (a data do aceite some)', appok('p1')
  and not (appi('a1')).avisos and not (appi('a1')).promo and (appi('a1')).promo_em is null);
insert into appr values ('p2', to_jsonb(ag_app_preferencias(appb(), appep('a1'), true)));
insert into appr values ('p3', to_jsonb(ag_app_preferencias(appb(), appep('naoexiste'), true)));
select chk('site: liga de novo só os avisos; celular que não existe responde "não encontrado"',
  appok('p2') and (appi('a1')).avisos and not (appi('a1')).promo and appmot('p3') = 'nao_encontrado');
insert into appr values ('e1b', to_jsonb(ag_app_estado(appb(), apptok('c1'), appep('a1'))));
insert into appr values ('e2b', to_jsonb(ag_app_estado(appb(), apptok('c2'), appep('a1'))));
select chk('site: o celular aparece ligado para o mesmo número; para outro número que entrou nele, ainda não',
  (appv('e1b')->>'inscrito')::boolean and (appv('e1b')->>'avisos')::boolean and not (appv('e2b')->>'inscrito')::boolean,
  jsonb_build_object('e1b', appv('e1b'), 'e2b', appv('e2b')));
insert into appr values ('iz1', to_jsonb(appinsc('c1', 'z1')));
insert into appr values ('iz2', to_jsonb(appinsc('c2', 'z1')));
select chk('site: outro número que entra no mesmo celular fica com as notificações para ele',
  appok('iz1') and appok('iz2') and (appi('z1')).chave = appch(2)
  and (select count(*) from ag_app_inscricoes where endpoint = appep('z1')) = 1);
insert into appr values ('rz', to_jsonb(ag_app_remover(appb(), appep('z1'))));
select chk('site: desligar e esquecer este celular', appok('rz') and (appi('z1')).id is null);
insert into appr values ('ib1', to_jsonb(appinsc('c2', 'b1')));
insert into appr values ('ia2', to_jsonb(appinsc('c1', 'a2')));
select chk('site: cada número com o seu celular (e um cliente com dois)', appok('ib1') and appok('ia2')
  and (select count(*) from ag_app_inscricoes where chave = appch(1) and ativo) = 2);
do $$ begin for k in 1..6 loop perform appinsc('c4', 'd' || k); end loop; end $$;
select chk('site: até 5 celulares por número (o mais antigo sai)',
  (select count(*) from ag_app_inscricoes where chave = appch(4) and ativo) = 5 and not (appi('d1')).ativo and (appi('d6')).ativo);
do $$ begin for k in 7..10 loop perform appinsc('c4', 'd' || k); end loop; end $$;
insert into appr values ('i11', to_jsonb(appinsc('c4', 'd11')));
select chk('site: no máximo 10 celulares novos por hora para o mesmo número',
  appmot('i11') = 'limite' and (appi('d11')).id is null
  and (select count(*) from ag_app_inscricoes where chave = appch(4) and ativo) = 5, appv('i11'));

-- ---------------------------------------------------------------- 2. horário marcado, desmarcado e remarcado pela barbearia
insert into appr values ('m1', appmarca(1, appdia(0), '15:00'));
insert into appid values ('h1', appcriado('m1'));
select chk('painel marcou: o cliente recebe "Horário marcado" nos dois celulares (com o dia e o profissional)',
  appok('m1') and appn('a1', 'marcado', 'pendente') = 1 and appn('a2', 'marcado', 'pendente') = 1
  and (appf('a1', 'marcado')).ref_id = appag('h1') and (appf('a1', 'marcado')).titulo = 'Horário marcado ✓'
  and (appf('a1', 'marcado')).texto = ag_app_quando(appdia(0), '15:00') || ' com Ryan.'
  and (appf('a1', 'marcado')).url = '/?horarios=1' and appn('b1', 'marcado') = 0, appv('m1'));
insert into appid values ('h2', appdireto(1, appdia(1) + time '15:00', now()));
select chk('site marcou: não manda "Horário marcado" (o cliente acabou de ver a confirmação)',
  appag('h2') is not null and appn('a1', 'marcado') = 1);
insert into appr values ('x1', tt('status', jsonb_build_object('id', appag('h1'), 'status', 'cancelado')));
select chk('painel desmarcou: o cliente recebe "Horário desmarcado" daqui a 2 minutos (dá tempo de desfazer)',
  appok('x1') and appn('a1', 'cancelado', 'pendente') = 1 and appn('a2', 'cancelado', 'pendente') = 1
  and (appf('a1', 'cancelado')).enviar_em > now() + interval '90 seconds'
  and (appf('a1', 'cancelado')).texto = 'Seu horário de ' || ag_app_quando(appdia(0), '15:00')
                                      || ' com Ryan foi desmarcado. Toque para marcar outro.',
  jsonb_build_object('r', appv('x1'), 'f', to_jsonb(appf('a1', 'cancelado'))));
insert into appr values ('x2', tt('status', jsonb_build_object('id', appag('h1'), 'status', 'confirmado')));
select chk('painel desfez: o aviso de desmarcado que ainda não saiu não sai mais (e não manda outro)',
  appok('x2') and appn('a1', 'cancelado', 'anulado') = 1 and appn('a1', 'cancelado', 'pendente') = 0
  and appn('a1', 'reativado') = 0, appv('x2'));
insert into appr values ('x3', tt('status', jsonb_build_object('id', appag('h1'), 'status', 'cancelado')));
select chk('painel desmarcou de novo: o mesmo aviso volta para a fila',
  appok('x3') and appn('a1', 'cancelado', 'pendente') = 1 and appn('a1', 'cancelado') = 1);
update ag_app_fila set status = 'enviado', enviado_em = now() where tipo = 'cancelado' and ref_id = appag('h1');
insert into appr values ('x4', tt('status', jsonb_build_object('id', appag('h1'), 'status', 'confirmado')));
select chk('painel desfez depois que o aviso saiu: o cliente recebe "Horário confirmado de novo"',
  appok('x4') and appn('a1', 'reativado', 'pendente') = 1 and (appf('a1', 'reativado')).titulo = 'Horário confirmado de novo', appv('x4'));
insert into appr values ('r1', tt('remarcar', jsonb_build_object('id', appag('h1'), 'barbeiro_id', appbarb('Ryan'),
  'data', appdia(0), 'inicio', '16:00')));
select chk('painel remarcou: o cliente recebe "Seu horário mudou" com o novo e o antigo (sai em 1 minuto)',
  appok('r1') and appn('a1', 'remarcado', 'pendente') = 1 and (appf('a1', 'remarcado')).titulo = 'Seu horário mudou'
  and (appf('a1', 'remarcado')).texto = 'Agora é ' || ag_app_quando(appdia(0), '16:00') || ' com Ryan. Antes era 15:00.'
  and (appf('a1', 'remarcado')).enviar_em > now() + interval '30 seconds',
  jsonb_build_object('r', appv('r1'), 'f', to_jsonb(appf('a1', 'remarcado'))));
insert into appr values ('cc', to_jsonb(ag_cli_cancelar(appb(), apptok('c1'), appag('h2'))));
select chk('cliente desmarcou pelo site: não recebe aviso (foi ele que desmarcou)',
  appok('cc') and appn('a1', 'cancelado') = 1 and appfr('a1', 'cancelado', appag('h2')) is null, appv('cc'));
insert into appr values ('ms', appmarca(1, appdia(2), '14:00', '{"repetir_semanas":1,"repetir_vezes":3}'));
select chk('painel marcou toda semana: um aviso só ("Repete toda semana")',
  appok('ms') and jsonb_array_length(appv('ms')->'criados') = 3
  and (select count(*) from ag_app_fila f join ag_app_inscricoes i on i.id = f.inscricao_id
        where i.endpoint = appep('a1') and f.tipo = 'marcado' and f.texto like '%Repete toda semana.') = 1, appv('ms'));
insert into appr values ('xs', tt('status', jsonb_build_object('id', appcriado('ms'), 'status', 'cancelado', 'serie', true)));
select chk('painel desmarcou a série: um aviso só ("Seus 3 horários de ...")',
  appok('xs') and (appv('xs')->>'alterados')::int = 3
  and (select count(*) from ag_app_fila f join ag_app_inscricoes i on i.id = f.inscricao_id
        where i.endpoint = appep('a1') and f.tipo = 'cancelado' and f.texto like 'Seus 3 horários de %às 14:00 com Ryan foram desmarcados.%') = 1,
  appv('xs'));

-- ---------------------------------------------------------------- 3. abriu uma vaga: avisa quem está na fila de espera
insert into ag_fila_espera(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, servico_nome)
values (appb(), appbarb('Ryan'), 'Cliente App 2', apptel(2), appch(2), appdia(3), 'Corte de cabelo');
insert into appid select 'f2', id from ag_fila_espera where barbearia_id = appb() and cliente_chave = appch(2);
insert into appr values ('m5', appmarca(5, appdia(3), '17:00'));
insert into appid values ('h5', appcriado('m5'));
insert into appr values ('x5', tt('status', jsonb_build_object('id', appag('h5'), 'status', 'cancelado')));
select chk('vaga: desmarcou com o Ryan no dia que o cliente da fila quer: ele recebe "Abriu um horário!" (sai em 2 minutos)',
  appok('m5') and appok('x5') and appn('b1', 'fila', 'pendente') = 1 and (appf('b1', 'fila')).ref_id = appag('f2')
  and (appf('b1', 'fila')).titulo = 'Abriu um horário!'
  and (appf('b1', 'fila')).url = '/?vaga=' || appdia(3) || '&prof=' || appbarb('Ryan')
  and (appf('b1', 'fila')).enviar_em > now() + interval '90 seconds'
  and (appf('b1', 'fila')).validade = ((appdia(3) + time '17:00')
        - make_interval(mins => (select antecedencia_min from ag_config where barbearia_id = appb()))) at time zone 'America/Sao_Paulo',
  jsonb_build_object('m5', appv('m5'), 'x5', appv('x5'), 'f', to_jsonb(appf('b1', 'fila'))));
insert into appr values ('m6', appmarca(6, appdia(3), '17:00'));
select chk('vaga: alguém pegou o horário antes do aviso sair: na hora de sair, ele não vale mais',
  appok('m6') and not ag_app_vale(appf('b1', 'fila')), appv('m6'));
insert into appr values ('bq', tt('bloquear', jsonb_build_object('barbeiro_id', appbarb('Ryan'), 'data', appdia(3),
  'inicio', '18:00', 'fim', '18:30', 'motivo', 'Teste app')));
insert into appid select 'bq', id from ag_bloqueios
 where barbearia_id = appb() and barbeiro_id = appbarb('Ryan') and data = appdia(3) and inicio = '18:00';
insert into appr values ('dq', tt('desbloquear', jsonb_build_object('id', appag('bq'))));
select chk('vaga: apagar um bloqueio também avisa a fila',
  appok('bq') and appok('dq') and appn('b1', 'fila') = 2
  and exists(select 1 from ag_app_fila where tipo = 'fila' and ref_txt like '%|18:00|18:30'),
  jsonb_build_object('bq', appv('bq'), 'dq', appv('dq')));
insert into appr values ('v3', to_jsonb(ag_app_vaga(appb(), appbarb('Ryan'), appdia(3), '10:00', '10:45')));
insert into appr values ('v4', to_jsonb(ag_app_vaga(appb(), appbarb('Ryan'), appdia(3), '11:00', '11:45')));
insert into appr values ('v5', to_jsonb(ag_app_vaga(appb(), appbarb('Ryan'), appdia(4), '10:00', '10:45')));
select chk('vaga: no máximo 3 avisos de vaga por pedido da fila por dia; outro dia que o cliente não pediu não avisa',
  appnum('v3') = 1 and appnum('v4') = 0 and appnum('v5') = 0 and appn('b1', 'fila') = 3,
  jsonb_build_object('v3', appv('v3'), 'v4', appv('v4'), 'v5', appv('v5')));
update ag_app_config set avisar_fila = false where barbearia_id = appb();
insert into appr values ('v6', to_jsonb(ag_app_vaga(appb(), appbarb('Ryan'), appdia(3), '15:00', '15:45')));
update ag_app_config set avisar_fila = true where barbearia_id = appb();
select chk('vaga: com "vaga que abriu" desligado nos Ajustes, não avisa', appnum('v6') = 0);

-- ---------------------------------------------------------------- 4. relógio: lembrete, véspera e mensalidade
insert into appid values ('l1', appdireto(1, date_trunc('minute', ag_agora()) + interval '110 minutes', now() - interval '1 day'));
insert into appid values ('l2', appdireto(2, date_trunc('minute', ag_agora()) + interval '115 minutes', now() - interval '20 minutes'));
insert into appr values ('t1', ag_app_tick());
select chk('relógio: lembrete 2 h antes nos celulares de quem marcou antes (quem marcou há pouco não recebe)',
  (appv('t1')->>'lembretes')::int = 2 and appn('a1', 'lembrete', 'pendente') = 1 and appn('a2', 'lembrete', 'pendente') = 1
  and appn('b1', 'lembrete') = 0 and (appf('a1', 'lembrete')).ref_id = appag('l1')
  and (appf('a1', 'lembrete')).titulo = 'Seu horário é hoje às '
        || to_char((select inicio from ag_agendamentos where id = appag('l1')), 'HH24:MI')
  and (appf('a1', 'lembrete')).texto like 'Com Ryan na %. Toque para ver ou remarcar.',
  jsonb_build_object('t1', appv('t1'), 'f', to_jsonb(appf('a1', 'lembrete'))));
insert into appr values ('t2', ag_app_tick());
select chk('relógio: rodar de novo não repete o lembrete', (appv('t2')->>'lembretes')::int = 0 and appn('a1', 'lembrete') = 1, appv('t2'));
update ag_app_config set vespera = true, vespera_hora = date_trunc('minute', ag_agora())::time where barbearia_id = appb();
insert into appid values ('v1', appdireto(1, (ag_hoje() + 1) + time '15:00', now() - interval '1 day'));
insert into appr values ('t3', ag_app_tick());
select chk('relógio: lembrete na véspera, na hora escolhida',
  (appv('t3')->>'vespera')::int = 2 and (appf('a1', 'vespera')).titulo = 'Lembrete: amanhã às 15:00'
  and (appf('a1', 'vespera')).ref_id = appag('v1'), jsonb_build_object('t3', appv('t3'), 'f', to_jsonb(appf('a1', 'vespera'))));
update ag_app_config set vespera = false, vespera_hora = '19:00' where barbearia_id = appb();
-- assinante desde o mês passado (a primeira mensalidade, paga no dia em que entrou); a deste mês vence daqui a 3 dias
insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, plano, status, desde, dia_vencimento, valor, cobranca)
values (appb(), 'Cliente App 1', apptel(1), appch(1), 'Cabelo', 'ativo', (ag_hoje() + 3 - interval '1 month')::date,
        extract(day from ag_hoje() + 3)::int, 79.90, 'manual');
insert into ag_cobrancas(barbearia_id, assinante_chave, tipo, competencia, vencimento, valor, status, pago_em)
values (appb(), appch(1), 'mensalidade', date_trunc('month', ag_hoje() + 3 - interval '1 month')::date,
        (ag_hoje() + 3 - interval '1 month')::date, 79.90, 'paga', (ag_hoje() + 3 - interval '1 month')::date);
update ag_app_config set mens_hora = '08:00', mens_rodou = null where barbearia_id = appb();
insert into appr values ('t4', ag_app_tick());
select chk('relógio: mensalidade do clube 3 dias antes de vencer, com o valor e o link para pagar',
  (appv('t4')->>'mensalidade')::int = 2 and appn('a1', 'mens_antes', 'pendente') = 1
  and (appf('a1', 'mens_antes')).titulo = 'Sua mensalidade vence em 3 dias'
  and (appf('a1', 'mens_antes')).texto like 'Plano Cabelo · R$ 79,90 · vence dia ' || to_char(ag_hoje() + 3, 'DD/MM') || '.%'
  and (appf('a1', 'mens_antes')).url = '/?pagar=1' and ag_app_vale(appf('a1', 'mens_antes'))
  and (select mens_rodou = ag_hoje() from ag_app_config where barbearia_id = appb()),
  jsonb_build_object('t4', appv('t4'), 'f', to_jsonb(appf('a1', 'mens_antes'))));
insert into appr values ('t5', ag_app_tick());
select chk('relógio: no mesmo dia a mensalidade não sai de novo',
  (appv('t5')->>'mensalidade')::int = 0 and appn('a1', 'mens_antes') = 1, appv('t5'));
insert into ag_cobrancas(barbearia_id, assinante_chave, tipo, competencia, vencimento, valor, status, pago_em)
select appb(), appch(1), 'mensalidade', x.competencia, x.vencimento, 79.90, 'paga', ag_hoje()
  from ag_cob_ciclos(appb(), ag_hoje() + 3, ag_hoje() + 3, appch(1)) x where x.tipo = 'mensalidade';
select chk('relógio: pagou antes do aviso sair: ele não vale mais', not ag_app_vale(appf('a1', 'mens_antes')));

-- ---------------------------------------------------------------- 5. a função ag-push pega o lote e devolve o resultado
insert into appr values ('lx', ag_app_lote('errada'));
select chk('lote: sem a chave certa não entrega nada', appmot('lx') = 'chave', appv('lx'));
update ag_app_fila set enviar_em = now() where status = 'pendente';   -- os de 2 minutos também, para o teste
insert into appr values ('lt', ag_app_lote(appchave(), 500));
select chk('lote: entrega o que ainda vale (endereço, chaves, título, validade em segundos e urgência)',
  appok('lt') and jsonb_array_length(appv('lt')->'itens') > 0
  and not exists(select 1 from jsonb_array_elements(appv('lt')->'itens') x
                  where x->>'endpoint' not like 'https://fcm.googleapis.com/fcm/send/teste-cli-%' or length(x->>'p256dh') <> 87
                     or length(x->>'auth') <> 22 or coalesce(x->>'titulo', '') = '' or (x->>'ttl')::int not between 60 and 43200
                     or x->>'urgencia' not in ('high', 'normal'))
  and (select count(*) from ag_app_fila where status = 'enviando') = jsonb_array_length(appv('lt')->'itens')
  and exists(select 1 from jsonb_array_elements(appv('lt')->'itens') x
              where (x->>'id')::bigint = (appf('a1', 'lembrete')).id and x->>'urgencia' = 'high'
                and (x->>'ttl')::int between 60 and 7000),
  appv('lt'));
select chk('lote: o que não vale mais sai da fila (horário mudou, vaga já pega, mensalidade paga, celular desligado)',
  (appfr('a1', 'marcado', appag('h1'))).status = 'anulado' and (appfr('a1', 'reativado', appag('h1'))).status = 'anulado'
  and (select status from ag_app_fila where tipo = 'fila' and ref_txt like '%|17:00|17:45') = 'anulado'
  and (appf('a1', 'mens_antes')).status = 'anulado' and (appf('d1', 'boas_vindas')).status = 'expirado'
  and (appf('a1', 'remarcado')).status = 'enviando' and (appf('a1', 'lembrete')).status = 'enviando'
  and (appf('a1', 'vespera')).status = 'enviando'
  and (select status from ag_app_fila where tipo = 'fila' and ref_txt like '%|18:00|18:30') = 'enviando',
  (select jsonb_object_agg(f.tipo || ':' || f.id, f.status) from ag_app_fila f));
insert into appr values ('rs', ag_app_resultado(appchave(), jsonb_build_array(
  jsonb_build_object('id', (appf('a1', 'lembrete')).id, 'http', 201),
  jsonb_build_object('id', (appf('a2', 'lembrete')).id, 'http', 410, 'erro', 'Gone'),
  jsonb_build_object('id', (appf('b1', 'boas_vindas')).id, 'http', 503, 'erro', 'Service Unavailable'),
  jsonb_build_object('id', -1, 'http', 201))));
select chk('resultado: 201 vira enviado; 410 desliga o celular; 503 volta para a fila mais tarde',
  appok('rs') and (appv('rs')->>'n')::int = 3
  and (appf('a1', 'lembrete')).status = 'enviado' and (appi('a1')).ultimo_ok is not null
  and (appf('a2', 'lembrete')).status = 'expirado' and not (appi('a2')).ativo
  and (appf('b1', 'boas_vindas')).status = 'pendente' and (appf('b1', 'boas_vindas')).enviar_em > now(),
  appv('rs'));
update ag_app_fila set status = 'enviando', tentativas = 3, pego_em = now() where id = (appf('b1', 'boas_vindas')).id;
insert into appr values ('rs2', ag_app_resultado(appchave(),
  jsonb_build_array(jsonb_build_object('id', (appf('b1', 'boas_vindas')).id, 'http', 503))));
select chk('resultado: depois de 3 tentativas, falhou (e conta a falha do celular)',
  (appf('b1', 'boas_vindas')).status = 'falhou' and (appi('b1')).falhas = 1 and (appi('b1')).ativo, appv('rs2'));
update ag_app_fila set pego_em = now() - interval '5 minutes' where id = (appf('a1', 'remarcado')).id;
insert into appr values ('lt2', ag_app_lote(appchave(), 1));
select chk('lote: o que ficou preso (a função caiu no meio) volta e sai de novo',
  appok('lt2') and jsonb_array_length(appv('lt2')->'itens') = 1
  and (appv('lt2')->'itens'->0->>'id')::bigint = (appf('a1', 'remarcado')).id
  and (appf('a1', 'remarcado')).tentativas = 2 and (appf('a1', 'remarcado')).status = 'enviando', appv('lt2'));

-- ---------------------------------------------------------------- 6. aviso do dono para os clientes
insert into appr values ('pv', tt('app_previa', '{"tipo":"aviso","publico":"todos"}'));
select chk('aviso do dono: a prévia conta os celulares e os clientes que recebem',
  appok('pv') and (appv('pv')->>'aparelhos')::int
                  = (select count(*) from ag_app_inscricoes where barbearia_id = appb() and ativo and avisos)
  and (appv('pv')->>'clientes')::int = 3, appv('pv'));
insert into appr values ('pvc', tt('app_previa', '{"tipo":"aviso","publico":"clube"}'));
insert into appr values ('pva', tt('app_previa', '{"tipo":"aviso","publico":"avulsos"}'));
insert into appr values ('pvp', tt('app_previa', '{"tipo":"promo","publico":"todos"}'));
select chk('aviso do dono: só clube (o assinante), só avulsos (os outros) e promoção (só quem aceitou: ninguém)',
  (appv('pvc')->>'clientes')::int = 1 and (appv('pva')->>'clientes')::int = 2 and (appv('pvp')->>'aparelhos')::int = 0,
  jsonb_build_object('c', appv('pvc'), 'a', appv('pva'), 'p', appv('pvp')));
insert into appr values ('ev1', tt('app_enviar', '{"tipo":"aviso","titulo":" ","texto":"Oi"}'));
insert into appr values ('ev2', tt('app_enviar', jsonb_build_object('tipo', 'aviso', 'titulo', repeat('a', 66), 'texto', 'Oi')));
insert into appr values ('ev3', tt('app_enviar', jsonb_build_object('tipo', 'aviso', 'titulo', 'Oi', 'texto', repeat('b', 241))));
insert into appr values ('ev4', tt('app_enviar', '{"tipo":"spam","titulo":"Oi","texto":"Oi"}'));
insert into appr values ('ev5', tt('app_enviar', '{"tipo":"promo","titulo":"Promoção","texto":"Corte com desconto"}'));
select chk('aviso do dono: recusa título vazio ou longo, texto longo, tipo errado e promoção sem ninguém que aceitou',
  appmot('ev1') = 'app_titulo' and appmot('ev2') = 'app_titulo_longo' and appmot('ev3') = 'app_texto_longo'
  and appmot('ev4') = 'dados' and appmot('ev5') = 'app_ninguem' and not exists(select 1 from ag_app_avisos),
  jsonb_build_object('1', appv('ev1'), '2', appv('ev2'), '3', appv('ev3'), '4', appv('ev4'), '5', appv('ev5')));
insert into appr values ('ac1', to_jsonb(appacordou()));
insert into appr values ('ev6', tt('app_enviar', '{"tipo":"aviso","publico":"todos","titulo":"Natal na Demôi","texto":"Dia 24 fechamos às 17h."}'));
select chk('aviso do dono: vai para todos os celulares com avisos ligados (na hora, e acorda a função)',
  appok('ev6') and (appv('ev6')->>'aparelhos')::int = (appv('pv')->>'aparelhos')::int and (appv('ev6')->>'clientes')::int = 3
  and (select count(*) from ag_app_fila where aviso_id = (appv('ev6')->>'id')::bigint and status = 'pendente'
          and titulo = 'Natal na Demôi' and texto = 'Dia 24 fechamos às 17h.' and validade > now() + interval '11 hours')
      = (appv('ev6')->>'aparelhos')::int
  and (select criado_por = 'Dono' and not so_teste and aparelhos = (appv('ev6')->>'aparelhos')::int
         from ag_app_avisos where id = (appv('ev6')->>'id')::bigint)
  and appacordou() = appnum('ac1') + 1, appv('ev6'));
insert into appr values ('ev7', tt('app_enviar', '{"tipo":"aviso","titulo":"Segundo","texto":"Outro aviso"}'));
insert into appr values ('ev8', tt('app_enviar', '{"tipo":"aviso","titulo":"Terceiro","texto":"Mais um"}'));
select chk('aviso do dono: no máximo 2 por dia (o terceiro é recusado)',
  appok('ev7') and appmot('ev8') = 'app_limite' and (appv('ev8')->>'limite')::int = 2,
  jsonb_build_object('7', appv('ev7'), '8', appv('ev8')));
insert into appr values ('ev9', tt('app_enviar', '{"tipo":"aviso","titulo":"Teste","texto":"Só para os números de teste","so_teste":true}'));
select chk('aviso do dono: "só para os números de teste" não conta no limite do dia',
  appok('ev9') and (select so_teste from ag_app_avisos where id = (appv('ev9')->>'id')::bigint), appv('ev9'));
insert into appr values ('cfg1', tt('app'));
select chk('painel: mostra clientes e celulares, os avisos de hoje e o histórico (com enviados e pendentes)',
  appok('cfg1') and (appv('cfg1')#>>'{contagem,clientes}')::int = 3 and (appv('cfg1')#>>'{contagem,clube}')::int = 1
  and (appv('cfg1')#>>'{contagem,avulsos}')::int = 2 and (appv('cfg1')->>'avisos_hoje')::int = 2
  and jsonb_array_length(appv('cfg1')->'historico') = 3 and (appv('cfg1')->'historico'->0->>'pendentes')::int > 0
  and (appv('cfg1')#>>'{semana,enviados}')::int >= 1 and (appv('cfg1')->>'pronto')::boolean, appv('cfg1'));
select chk('permissões: quem tem Configurações vê e muda o app do cliente; mandar aviso para os clientes é só do dono',
  ag_adm_permite_extra(appb(), '{"papel":"equipe","perms":{"config":true}}', 'app', '{}')
  and ag_adm_permite_extra(appb(), '{"papel":"equipe","perms":{"config":true}}', 'app_salvar', '{}')
  and not ag_adm_permite_extra(appb(), '{"papel":"equipe","perms":{"config":true}}', 'app_enviar', '{}')
  and not ag_adm_permite_extra(appb(), '{"papel":"equipe","perms":{"config":true}}', 'app_previa', '{}')
  and not ag_adm_permite_extra(appb(), '{"papel":"equipe","perms":{"agendar":true}}', 'app', '{}'));

-- ---------------------------------------------------------------- 7. desligado não manda nada; "todos" libera qualquer número
insert into appr values ('off', tt('app_salvar', '{"modo":"desligado"}'));
insert into appr values ('m7', appmarca(1, appdia(5), '15:00'));
select chk('desligado: horário marcado pelo painel não gera aviso, o site não oferece e não deixa ligar, o dono não manda',
  appok('off') and appok('m7') and not exists(select 1 from ag_app_fila where ref_id = appcriado('m7'))
  and not (to_jsonb(ag_app_estado(appb(), apptok('c1')))->>'pode')::boolean
  and to_jsonb(appinsc('c1', 'a9'))->>'motivo' = 'desligado'
  and tt('app_enviar', '{"tipo":"aviso","titulo":"Aviso","texto":"Tudo certo","so_teste":true}')->>'motivo' = 'app_desligado'
  and (ag_app_tick()->>'lembretes')::int = 0, appv('m7'));
update ag_app_config set modo = 'todos' where barbearia_id = appb();
select chk('todos os clientes: qualquer número com login pode ligar',
  ag_app_libera(appb(), appch(3)) and (to_jsonb(ag_app_estado(appb(), apptok('c3')))->>'pode')::boolean);
update ag_app_config set modo = 'teste' where barbearia_id = appb();

-- ---------------------------------------------------------------- 8. "Sair deste aparelho" desliga as notificações desse login
insert into appr values ('sair', to_jsonb(ag_cli_sair(appb(), apptok('c1'))));
select chk('sair: o login de Meus horários acaba e as notificações que ele ligou param (as de outro login ficam)',
  appok('sair') and (appi('a1')).id is null and (appi('a2')).id is null and (appi('b1')).id is not null
  and (select revogado_em is not null from ag_cli_sessoes where hash = ag_cli_hash(apptok('c1'))), appv('sair'));

-- ---------------------------------------------------------------- 9. segurança
set role anon;
do $$ begin
  perform 1 from ag_app_inscricoes limit 1;
  perform chk('segurança: o site não lê os celulares dos clientes', false);
exception when insufficient_privilege then perform chk('segurança: o site não lê os celulares dos clientes', true); end $$;
do $$ begin
  perform 1 from ag_app_fila limit 1;
  perform chk('segurança: o site não lê a fila de avisos', false);
exception when insufficient_privilege then perform chk('segurança: o site não lê a fila de avisos', true); end $$;
do $$ begin
  perform 1 from ag_app_config limit 1;
  perform chk('segurança: o site não lê os ajustes do app (números de teste)', false);
exception when insufficient_privilege then perform chk('segurança: o site não lê os ajustes do app (números de teste)', true); end $$;
do $$ begin
  perform ag_app_lote('x');
  perform chk('segurança: o site não pega o lote da função', false);
exception when insufficient_privilege then perform chk('segurança: o site não pega o lote da função', true); end $$;
do $$ begin
  perform ag_app_tick();
  perform chk('segurança: o site não roda o relógio', false);
exception when insufficient_privilege then perform chk('segurança: o site não roda o relógio', true); end $$;
do $$ begin
  perform ag_x_app_enviar('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', '{}');
  perform chk('segurança: o site não manda aviso do dono', false);
exception when insufficient_privilege then perform chk('segurança: o site não manda aviso do dono', true); end $$;
do $$ begin
  perform chk('segurança: o site consulta o estado das notificações',
    (ag_app_estado('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7')->>'ok')::boolean);
exception when others then perform chk('segurança: o site consulta o estado das notificações', false, to_jsonb(sqlerrm)); end $$;
reset role;
set role service_role;
do $$ begin
  perform chk('segurança: a função ag-push (chave de serviço) chama o lote, mas precisa da chave que acorda',
    ag_app_lote('x')->>'motivo' = 'chave' and ag_app_resultado('x', '[]')->>'motivo' = 'chave');
exception when others then
  perform chk('segurança: a função ag-push (chave de serviço) chama o lote, mas precisa da chave que acorda', false, to_jsonb(sqlerrm)); end $$;
reset role;
select chk('segurança: o site só chama as 4 funções do app do cliente (e o "Sair" continua aberto)',
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'ag\_app\_%' and has_function_privilege('anon', p.oid, 'execute')) = 4
  and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'ag\_x\_app%' and has_function_privilege('anon', p.oid, 'execute')) = 0
  and has_function_privilege('anon', 'ag_cli_sair(uuid,text)', 'execute'));

-- ---------------------------------------------------------------- limpeza
create temp table app_ch as select appch(k) ch from generate_series(1, 7) k;
delete from ag_app_fila where barbearia_id = appb();
delete from ag_app_avisos where barbearia_id = appb();
delete from ag_app_inscricoes where barbearia_id = appb();
delete from ag_cobrancas where barbearia_id = appb() and assinante_chave in (select ch from app_ch);
delete from ag_assinantes where barbearia_id = appb() and telefone_chave in (select ch from app_ch);
delete from ag_fila_espera where barbearia_id = appb() and cliente_chave in (select ch from app_ch);
delete from ag_wa_saida where barbearia_id = appb() and chave in (select ch from app_ch);
delete from ag_cli_sessoes where barbearia_id = appb() and chave in (select ch from app_ch);
delete from ag_notificacoes where barbearia_id = appb() and ref_id in
  (select id from ag_agendamentos where barbearia_id = appb() and cliente_chave in (select ch from app_ch));
delete from ag_agendamento_servicos where agendamento_id in
  (select id from ag_agendamentos where barbearia_id = appb() and cliente_chave in (select ch from app_ch));
delete from ag_agendamentos where barbearia_id = appb() and cliente_chave in (select ch from app_ch);
delete from ag_clientes where barbearia_id = appb() and chave in (select ch from app_ch);
delete from ag_bloqueios where barbearia_id = appb() and motivo = 'Teste app';
delete from ag_app_config;
insert into ag_app_config select * from appcfg0;
update ag_push_sistema set vapid_publica = (select vapid_publica from appsis0) where id = 1;
update ag_config c set cliente_area = o.cliente_area from appcli0 o where c.barbearia_id = o.barbearia_id;
select chk('limpeza: nada dos clientes de mentira ficou e o app do cliente voltou como estava',
  not exists(select 1 from ag_app_inscricoes) and not exists(select 1 from ag_app_fila) and not exists(select 1 from ag_app_avisos)
  and not exists(select 1 from ag_agendamentos where barbearia_id = appb() and cliente_chave in (select ch from app_ch))
  and not exists(select 1 from ag_assinantes where barbearia_id = appb() and telefone_chave in (select ch from app_ch))
  and not exists(select 1 from ag_cli_sessoes where barbearia_id = appb() and chave in (select ch from app_ch))
  and (select modo = 'desligado' from ag_app_config where barbearia_id = appb()));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
