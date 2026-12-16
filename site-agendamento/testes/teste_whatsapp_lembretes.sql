\set QUIET on
-- ===== WhatsApp: lembretes como no "Avisar Clientes" do Agenda Serviço (015) =====
-- Roda depois de teste_whatsapp_omni.sql. Antes dele, teste_lembretes_antes.sql deixou a
-- configuração como era antes da 015 (lembrete de 3 horas, sem as colunas novas) e a 015
-- rodou duas vezes (no meio, teste_lembretes_meio.sql mexeu nos lembretes).
-- Hoje = terça 15/12/2026, perto das 10h (relógio fixo). Telefones: 1190000032x (nenhum outro teste usa);
-- 11900000321 e 11900000322 são números de teste, 11900000329 não.
-- O que muda o banco (salvar, remarcar, enviar) fica numa instrução e a conferência na seguinte:
-- dentro da mesma instrução, uma consulta direta não enxerga o que a função acabou de mudar.
truncate res;
-- terça-feira daqui a 5 semanas (longe das datas dos outros testes); k soma dias
create or replace function tl_dia(k int default 0) returns date language sql as
$$ select ag_hoje() + 35 + ((2 - extract(dow from ag_hoje() + 35)::int + 7) % 7) + k $$;
-- "DD/MM HH:MM" de tl_dia(k)
create or replace function tl_h(k int, p_hm text) returns text language sql as $$ select to_char(tl_dia(k), 'DD/MM') || ' ' || p_hm $$;
create or replace function tl_ag(p_nome text, p_tel text, p_barb text, p_data date, p_ini text,
                                 p_serv text[] default array['Corte de cabelo']) returns uuid language sql as
$$ select (tt('agendar', jsonb_build_object('barbeiro_id', bid(p_barb), 'data', p_data, 'inicio', p_ini,
     'servicos', (select jsonb_agg(sid(x)) from unnest(p_serv) x), 'cliente_nome', p_nome,
     'cliente_telefone', p_tel))->'criados'->0->>'id')::uuid $$;
-- lembretes esperando para sair de um horário: tipo -> "sai DD/MM HH:MM até DD/MM HH:MM" (hora de Brasília)
create or replace function tl_pend(p_ag uuid) returns jsonb language sql as
$$ select coalesce(jsonb_object_agg(tipo, to_char(enviar_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') || ' até '
            || to_char(validade at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI')), '{}'::jsonb)
     from ag_wa_saida where ref_id = p_ag and status = 'pendente' and tipo in ('lembrete_dia','lembrete_vespera','lembrete_extra') $$;
create or replace function tl_salvar(d jsonb) returns boolean language sql as $$ select (tt('wa_salvar', d)->>'ok')::boolean $$;
create temp table tl_n(k text primary key, v jsonb);

-- ---------------------------------------------------------------- 0) instalação sobre a configuração antiga
select chk('lemb: quem tinha o lembrete de 3 horas ficou com 180 minutos (rodar a 015 de novo não converte outra vez)',
  (c).lembrete_min = 180 and (c).lembrete_horas = 5, to_jsonb(c)) from (select tw_c() c) x;
select chk('lemb: rodar a 015 de novo não apaga o lembrete extra', (tw_c()).lembrete_extra_min = 90);
select chk('lemb: quem tinha o lembrete desligado continua desligado',
  (select lembrete_min = 0 and lembrete_extra_min = 0 from ag_wa_config where barbearia_id = '0e000000-0000-4000-8000-000000000015'));
insert into ag_wa_config(barbearia_id) values ('0e000000-0000-4000-8000-000000000016');
select chk('lemb: instalação nova: lembrete 2 horas antes (120 minutos) e lembrete extra desligado',
  (select lembrete_min = 120 and lembrete_extra_min = 0 from ag_wa_config where barbearia_id = '0e000000-0000-4000-8000-000000000016'));

-- ---------------------------------------------------------------- 1) conectar e ligar, em modo de teste
select chk('lemb: conectar (Z-API), ligar em modo de teste, lembrete 2 horas antes', tl_salvar(jsonb_build_object(
  'provedor', 'zapi', 'instancia', 'INST123', 'token', 'TOKLEMB1', 'client_token', 'CTLEMB1',
  'teste_telefones', jsonb_build_array('11900000321', '11900000322'), 'janela_ini', '00:00', 'janela_fim', '23:59:59',
  'ligado', true, 'modo_teste', true, 'confirmacao', true, 'lembrete_vespera', false,
  'lembrete_min', 120, 'lembrete_extra_min', 0)), to_jsonb(tw_c()));
update ag_wa_config set cobranca_rodou = ag_hoje() where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
insert into net._http_response(id, status_code, content)
  select (tw_c()).status_req, 200, '{"connected":true,"error":null,"smartphoneConnected":true}';
select chk('lemb: conectado', r->>'status_conexao' = 'conectado', r) from (select tt('wa_conexao') r) x;

-- ---------------------------------------------------------------- 2) o painel lê os lembretes em minutos
select chk('lemb: o painel recebe o lembrete e o lembrete extra em minutos',
  (r->'config'->>'lembrete_min')::int = 120 and (r->'config'->>'lembrete_extra_min')::int = 0
  and (r->'config'->>'lembrete_horas')::int = 2, r->'config') from (select tt('wa') r) x;
select chk('lemb: textos: "Lembrete" e "Lembrete extra" (logo depois), com o texto padrão do extra',
  (select string_agg(t->>'tipo', ',' order by o) from jsonb_array_elements(r->'textos') with ordinality u(t, o))
    like 'confirmacao,lembrete_vespera,lembrete_dia,lembrete_extra,remarcado,%'
  and exists(select 1 from jsonb_array_elements(r->'textos') t where t->>'tipo' = 'lembrete_dia' and t->>'nome' = 'Lembrete')
  and exists(select 1 from jsonb_array_elements(r->'textos') t
              where t->>'tipo' = 'lembrete_extra' and t->>'nome' = 'Lembrete extra' and not (t->>'mudou')::boolean
                and t->>'texto' = ag_wa_padrao('lembrete_extra')
                and t->>'texto' like 'Oi, {primeiro_nome}! Posso confirmar seu horário {quando}, às {hora}, com {barbeiro} na {barbearia}?%'),
  (select jsonb_agg(t) from jsonb_array_elements(r->'textos') t where t->>'tipo' like 'lembrete%')) from (select tt('wa') r) x;
select chk('lemb: o painel recebe quantos vão receber (alcance) e o total enviado',
  (r->'alcance') ?& array['horarios','clientes','fora_teste'] and (r->'total') ?& array['enviadas','lembretes'],
  jsonb_build_object('alcance', r->'alcance', 'total', r->'total')) from (select tt('wa') r) x;

-- ---------------------------------------------------------------- 3) salvar o tempo dos lembretes
select chk('lemb: salvar lembrete 30 minutos antes e lembrete extra 3 horas antes', tl_salvar('{"lembrete_min":30,"lembrete_extra_min":180}'));
select chk('lemb: ... gravado em minutos (as horas antigas acompanham)', (c).lembrete_min = 30 and (c).lembrete_extra_min = 180
  and (c).lembrete_horas = 0, to_jsonb(c)) from (select tw_c() c) x;
select chk('lemb: o painel antigo salvando outra coisa (com as horas de sempre)', tl_salvar('{"lembrete_horas":0,"confirmacao":true}'));
select chk('lemb: ... não mexe nos minutos', (tw_c()).lembrete_min = 30, to_jsonb(tw_c()));
select chk('lemb: o painel antigo mudando as horas', tl_salvar('{"lembrete_horas":3}'));
select chk('lemb: ... ainda funciona (3 horas = 180 minutos)', (c).lembrete_min = 180 and (c).lembrete_horas = 3, to_jsonb(c))
  from (select tw_c() c) x;
select chk('lemb: salvar mais de 7 dias e um número negativo', tl_salvar('{"lembrete_min":20000,"lembrete_extra_min":-5}'));
select chk('lemb: ... mais de 7 dias fica em 7 dias; negativo desliga', (c).lembrete_min = 10080 and (c).lembrete_extra_min = 0
  and (c).lembrete_horas = 12, to_jsonb(c)) from (select tw_c() c) x;
select chk('lemb: salvar "Não enviar" (0)', tl_salvar('{"lembrete_min":0}'));
select chk('lemb: ... desliga o lembrete', (tw_c()).lembrete_min = 0);
select chk('lemb: volta para 2 horas, sem extra e sem véspera',
  tl_salvar('{"lembrete_min":120,"lembrete_extra_min":0,"lembrete_vespera":false}'));

-- ---------------------------------------------------------------- 4) quando cada lembrete sai
insert into wv select 'lm1', tl_ag('Lemb Um', '11900000321', 'Ryan', tl_dia(0), '16:00');
select chk('lemb: horário das 16:00 com lembrete 2 horas antes: sai 14:00, vale até 15:40',
  tw('lm1') is not null and tl_pend(tw('lm1')) = jsonb_build_object('lembrete_dia', tl_h(0, '14:00') || ' até ' || tl_h(0, '15:40'))
  and (tw_msg(tw('lm1'), 'lembrete_dia')).unico = 'ld:' || tw('lm1') || ':' || tl_dia(0)::text || ' 16:00'
  and (tw_msg(tw('lm1'), 'confirmacao')).status = 'pendente', tl_pend(tw('lm1')));
select chk('lemb: mudar para 30 minutos', tl_salvar('{"lembrete_min":30}'));
select chk('lemb: ... refaz o lembrete: sai 15:30, vale até 15:45 (o das 14:00 não sai mais)',
  tl_pend(tw('lm1')) = jsonb_build_object('lembrete_dia', tl_h(0, '15:30') || ' até ' || tl_h(0, '15:45'))
  and exists(select 1 from ag_wa_saida where ref_id = tw('lm1') and tipo = 'lembrete_dia' and status = 'cancelado'
                and motivo = 'hora do lembrete mudou'), tl_pend(tw('lm1')));
select chk('lemb: mudar para 10 minutos', tl_salvar('{"lembrete_min":10}'));
select chk('lemb: ... sai 15:50, vale até 15:55', tl_pend(tw('lm1')) = jsonb_build_object('lembrete_dia', tl_h(0, '15:50') || ' até ' || tl_h(0, '15:55')), tl_pend(tw('lm1')));
select chk('lemb: lembrete 30 min + véspera 18:00 + extra 3 horas',
  tl_salvar('{"lembrete_min":30,"lembrete_extra_min":180,"lembrete_vespera":true,"vespera_hora":"18:00"}'));
select chk('lemb: ... os três, cada um na sua hora', tl_pend(tw('lm1')) = jsonb_build_object('lembrete_dia', tl_h(0, '15:30') || ' até ' || tl_h(0, '15:45'),
                                              'lembrete_vespera', tl_h(-1, '18:00') || ' até ' || tl_h(0, '13:00'),
                                              'lembrete_extra', tl_h(0, '13:00') || ' até ' || tl_h(0, '15:40'))
  and (tw_msg(tw('lm1'), 'lembrete_extra')).unico = 'lx:' || tw('lm1') || ':' || tl_dia(0)::text || ' 16:00', tl_pend(tw('lm1')));
select chk('lemb: texto padrão do lembrete extra',
  ag_wa_montar(tw_msg(tw('lm1'), 'lembrete_extra')) = 'Oi, Lemb! Posso confirmar seu horário ' || ag_wa_quando(tl_dia(0))
    || ', às 16:00, com Ryan na Demôi Barbearia?' || E'\n\n' || 'Responda 1 para confirmar, 2 para remarcar ou 3 para desmarcar.',
  to_jsonb(ag_wa_montar(tw_msg(tw('lm1'), 'lembrete_extra'))));
select chk('lemb: extra 45 minutos antes', tl_salvar('{"lembrete_extra_min":45}'));
select chk('lemb: ... a 15 minutos do lembrete, não sai (os dois não saem juntos)', tl_pend(tw('lm1')) = jsonb_build_object('lembrete_dia', tl_h(0, '15:30') || ' até ' || tl_h(0, '15:45'),
                                              'lembrete_vespera', tl_h(-1, '18:00') || ' até ' || tl_h(0, '13:00')), tl_pend(tw('lm1')));
select chk('lemb: extra 1 hora antes', tl_salvar('{"lembrete_extra_min":60}'));
select chk('lemb: ... a 30 minutos do lembrete, sai', tl_pend(tw('lm1'))->>'lembrete_extra' = tl_h(0, '15:00') || ' até ' || tl_h(0, '15:40'), tl_pend(tw('lm1')));
select chk('lemb: lembrete 24 horas antes e véspera às 16:00',
  tl_salvar('{"lembrete_min":1440,"vespera_hora":"16:00","lembrete_extra_min":180}'));
select chk('lemb: ... véspera na mesma hora do lembrete: fica só o lembrete (e o extra)', tl_pend(tw('lm1')) = jsonb_build_object('lembrete_dia', tl_h(-1, '16:00') || ' até ' || tl_h(0, '15:40'),
                                              'lembrete_extra', tl_h(0, '13:00') || ' até ' || tl_h(0, '15:40')), tl_pend(tw('lm1')));
select chk('lemb: véspera às 16:15 e extra 24 horas antes',
  tl_salvar('{"lembrete_min":30,"vespera_hora":"16:15","lembrete_extra_min":1440}'));
select chk('lemb: ... extra a 15 minutos da véspera não sai', tl_pend(tw('lm1')) = jsonb_build_object('lembrete_dia', tl_h(0, '15:30') || ' até ' || tl_h(0, '15:45'),
                                              'lembrete_vespera', tl_h(-1, '16:15') || ' até ' || tl_h(0, '13:00')), tl_pend(tw('lm1')));

-- o lembrete só sai se for pelo menos 1 hora depois de agora (perto das 10h)
select chk('lemb: lembrete 7 dias antes, sem extra e sem véspera',
  tl_salvar('{"lembrete_min":10080,"lembrete_extra_min":0,"lembrete_vespera":false}'));
insert into wv select 'lm4', tl_ag('Lemb Dois', '11900000322', 'Ryan', ag_hoje() + 7, '10:30');
insert into wv select 'lm5', tl_ag('Lemb Dois', '11900000322', 'Ryan', ag_hoje() + 7, '13:30');
select chk('lemb: lembrete que cairia a menos de 1 hora de agora não sai (só a confirmação)',
  tw('lm4') is not null and tl_pend(tw('lm4')) = '{}' and (tw_msg(tw('lm4'), 'confirmacao')).status = 'pendente', tl_pend(tw('lm4')));
select chk('lemb: ... e o que cai mais de 1 hora depois sai (hoje 13:30, para o horário da semana que vem)',
  tw('lm5') is not null and tl_pend(tw('lm5')) = jsonb_build_object('lembrete_dia',
    to_char(ag_hoje(), 'DD/MM') || ' 13:30 até ' || to_char(ag_hoje() + 7, 'DD/MM') || ' 13:10'), tl_pend(tw('lm5')));
select chk('lemb: só o lembrete extra, 7 dias antes', tl_salvar('{"lembrete_min":0,"lembrete_extra_min":10080}'));
select chk('lemb: ... vale a mesma regra de 1 hora', tl_pend(tw('lm4')) = '{}'
  and tl_pend(tw('lm5')) = jsonb_build_object('lembrete_extra',
    to_char(ag_hoje(), 'DD/MM') || ' 13:30 até ' || to_char(ag_hoje() + 7, 'DD/MM') || ' 13:10'), tl_pend(tw('lm5')));
select chk('lemb: lembrete 30 minutos antes, sem extra', tl_salvar('{"lembrete_min":30,"lembrete_extra_min":0}'));
insert into wv select 'lm11', tl_ag('Lemb Dois', '11900000322', 'Ryan', ag_hoje(), '11:00');
select chk('lemb: quem marca em cima da hora recebe só a confirmação', tw('lm11') is not null and tl_pend(tw('lm11')) = '{}',
  tl_pend(tw('lm11')));

-- ---------------------------------------------------------------- 5) {valor} e {saudacao}
select chk('lemb: texto do extra com {saudacao} e {valor}', tl_salvar(jsonb_build_object('lembrete_min', 30, 'lembrete_extra_min', 180,
  'textos', jsonb_build_object('lembrete_extra', '{saudacao}, {primeiro_nome}! Seu horário {quando}, às {hora}, com {barbeiro}: {servicos}, {valor}.'))));
insert into wv select 'lm6', tl_ag('Lemb Um', '11900000321', 'Ryan', tl_dia(1), '09:00', array['Corte de cabelo', 'Sobrancelha']);
select chk('lemb: {valor} soma os serviços do horário (R$ 40 + R$ 10) e {saudacao} pela hora do envio',
  ag_wa_montar(tw_msg(tw('lm6'), 'lembrete_extra')) = 'Bom dia, Lemb! Seu horário ' || ag_wa_quando(tl_dia(1))
    || ', às 09:00, com Ryan: ' || ag_n_servicos(tw('lm6')) || ', R$ 50,00.',
  to_jsonb(ag_wa_montar(tw_msg(tw('lm6'), 'lembrete_extra'))));
select chk('lemb: o painel mostra o texto pronto da mensagem que vai sair',
  exists(select 1 from jsonb_array_elements(r->'saida') s where (s->>'ref_id')::uuid = tw('lm6') and s->>'tipo' = 'lembrete_extra'
            and s->>'nome_tipo' = 'Lembrete extra' and s->>'texto' like 'Bom dia, Lemb! % R$ 50,00.'))
  from (select tt('wa') r) x;
select chk('lemb: as variáveis do horário têm valor e saudacao',
  ag_wa_vars_ag(a, tw_c()) ?& array['valor', 'saudacao'] and ag_wa_vars_ag(a, tw_c())->>'valor' = 'R$ 50,00'
  and ag_wa_vars_ag(a, tw_c())->>'saudacao' in ('Bom dia', 'Boa tarde', 'Boa noite'), ag_wa_vars_ag(a, tw_c()))
  from ag_agendamentos a where a.id = tw('lm6');
insert into tl_n select 't0', tt('wa')->'total';
select chk('lemb: o lembrete extra sai pela Z-API', tw_sai((tw_msg(tw('lm6'), 'lembrete_extra')).id, 'MSG-LX6') = 'enviado');
select chk('lemb: ... para o telefone do cliente, com o texto pronto', (p).body->>'phone' = '5511900000321'
  and (p).body->>'message' like 'Bom dia, Lemb! % R$ 50,00.', to_jsonb(p)) from (select tw_post() p) x;
select chk('lemb: total enviado e total de lembretes contam o extra',
  (r->>'enviadas')::int = (t->>'enviadas')::int + 1 and (r->>'lembretes')::int = (t->>'lembretes')::int + 1,
  jsonb_build_object('antes', t, 'depois', r)) from (select tt('wa')->'total' r, (select v from tl_n where k = 't0') t) x;

-- ---------------------------------------------------------------- 6) o cliente responde ao lembrete extra
select tw_in('5511900000321', '1', 'IN-LX6', 'MSG-LX6');
select chk('lemb: responder 1 citando o lembrete extra confirma aquele horário',
  (e).agendamento_id = tw('lm6') and (e).comando = 'confirmar' and (e).resultado = 'confirmado', to_jsonb(e))
  from (select tw_ent('IN-LX6') e) x;
insert into wv select 'lm7', tl_ag('Lemb Dois', '11900000322', 'Ryan', tl_dia(2), '09:00');
select chk('lemb: extra de outro cliente sai', tw_sai((tw_msg(tw('lm7'), 'lembrete_extra')).id, 'MSG-LX7') = 'enviado');
select tw_in('5511900000322', '1', 'IN-LX7');
select chk('lemb: responder 1 sem citar vale para o horário do último lembrete extra',
  (e).agendamento_id = tw('lm7') and (e).resultado = 'confirmado', to_jsonb(e)) from (select tw_ent('IN-LX7') e) x;

-- ---------------------------------------------------------------- 7) mudou ou desmarcou o horário
select chk('lemb: remarcar de 16:00 para 17:00', (tt('remarcar', jsonb_build_object('id', tw('lm1'), 'inicio', '17:00'))->>'ok')::boolean);
select chk('lemb: ... o lembrete extra do horário antigo não sai e o do novo é programado',
  tl_pend(tw('lm1')) = jsonb_build_object('lembrete_dia', tl_h(0, '16:30') || ' até ' || tl_h(0, '16:45'),
                                          'lembrete_extra', tl_h(0, '14:00') || ' até ' || tl_h(0, '16:40'))
  and exists(select 1 from ag_wa_saida where ref_id = tw('lm1') and tipo = 'lembrete_extra' and status = 'cancelado'
                and motivo = 'horário mudou' and unico = 'lx:' || tw('lm1') || ':' || tl_dia(0)::text || ' 16:00')
  and (tw_msg(tw('lm1'), 'lembrete_extra')).unico = 'lx:' || tw('lm1') || ':' || tl_dia(0)::text || ' 17:00', tl_pend(tw('lm1')));
select chk('lemb: remarcar quem já recebeu o lembrete extra', (tt('remarcar', jsonb_build_object('id', tw('lm6'), 'inicio', '10:00'))->>'ok')::boolean);
select chk('lemb: ... o cliente recebe "Horário mudou" (o extra conta como aviso já enviado)',
  (tw_msg(tw('lm6'), 'remarcado')).status = 'pendente'
  and not exists(select 1 from ag_wa_saida where ref_id = tw('lm6') and tipo = 'confirmacao' and status = 'pendente'),
  (select jsonb_agg(jsonb_build_object('t', tipo, 's', status)) from ag_wa_saida where ref_id = tw('lm6')));
select chk('lemb: desmarcar', (tt('status', jsonb_build_object('id', tw('lm7'), 'status', 'cancelado'))->>'ok')::boolean);
select chk('lemb: ... os lembretes que faltavam não saem e o cliente recebe o aviso de desmarcado',
  tl_pend(tw('lm7')) = '{}' and exists(select 1 from ag_wa_saida where ref_id = tw('lm7') and tipo = 'lembrete_dia'
                                          and status = 'cancelado' and motivo = 'horário desmarcado')
  and (tw_msg(tw('lm7'), 'cancelado')).status = 'pendente',
  (select jsonb_agg(jsonb_build_object('t', tipo, 's', status, 'm', motivo)) from ag_wa_saida where ref_id = tw('lm7')));

-- ---------------------------------------------------------------- 8) quem vai receber (alcance)
insert into tl_n select 'a0', tt('wa')->'alcance';
insert into wv select 'lm9', tl_ag('Lemb Fora', '11900000329', 'Ryan', tl_dia(3), '09:00');
insert into tl_n select 'a1', tt('wa')->'alcance';
insert into wv select 'lm10', tl_ag('Lemb Um', '11900000321', 'Ryan', tl_dia(3), '10:00');
insert into tl_n select 'a2', tt('wa')->'alcance';
select chk('lemb: alcance: cliente novo (que não é número de teste) conta um horário, um cliente e um fora do teste',
  (a1->>'horarios')::int = (a0->>'horarios')::int + 1 and (a1->>'clientes')::int = (a0->>'clientes')::int + 1
  and (a1->>'fora_teste')::int = (a0->>'fora_teste')::int + 1, jsonb_build_object('a0', a0, 'a1', a1))
  from (select (select v from tl_n where k = 'a0') a0, (select v from tl_n where k = 'a1') a1) x;
select chk('lemb: alcance: mais um horário de um número de teste conta só o horário',
  (a2->>'horarios')::int = (a1->>'horarios')::int + 1 and (a2->>'clientes')::int = (a1->>'clientes')::int
  and (a2->>'fora_teste')::int = (a1->>'fora_teste')::int, jsonb_build_object('a1', a1, 'a2', a2))
  from (select (select v from tl_n where k = 'a1') a1, (select v from tl_n where k = 'a2') a2) x;
select chk('lemb: em modo de teste o lembrete extra de quem não é número de teste não sai',
  tw_so((tw_msg(tw('lm9'), 'lembrete_extra')).id) = 'pulado');
select chk('lemb: ... fica no histórico como "modo de teste", sem pedido à Z-API',
  (tw_msg(tw('lm9'), 'lembrete_extra')).motivo = 'modo de teste'
  and not exists(select 1 from net.pedidos where body->>'phone' = '5511900000329'));

-- ---------------------------------------------------------------- 9) liberar para todos os clientes
select chk('lemb: sair do modo de teste, só com o lembrete extra',
  tl_salvar('{"modo_teste":false,"confirmacao":false,"lembrete_vespera":false,"lembrete_min":0,"lembrete_extra_min":30}'));
select chk('lemb: ... o site avisa que o cliente recebe pelo WhatsApp',
  (select wa_aviso_site from ag_config where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'));
select chk('lemb: desligar o lembrete extra também', tl_salvar('{"lembrete_extra_min":0}'));
select chk('lemb: ... sem nenhuma mensagem de horário, o site não avisa',
  not (select wa_aviso_site from ag_config where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'));
select chk('lemb: voltar para o modo de teste', tl_salvar('{"modo_teste":true,"confirmacao":true,"lembrete_min":120}'));
select chk('lemb: ... em modo de teste o site não avisa', (tw_c()).modo_teste
  and not (select wa_aviso_site from ag_config where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'));

-- ---------------------------------------------------------------- 10) nomes, tipos e textos
select chk('lemb: nomes dos tipos', ag_wa_nome_tipo('lembrete_dia') = 'Lembrete' and ag_wa_nome_tipo('lembrete_extra') = 'Lembrete extra'
  and ag_wa_nome_tipo('lembrete_vespera') = 'Lembrete na véspera' and 'lembrete_extra' = any(ag_wa_tipos()));
select chk('lemb: salvar o texto do extra igual ao padrão', tl_salvar(jsonb_build_object('textos',
  jsonb_build_object('lembrete_extra', ag_wa_padrao('lembrete_extra')))));
select chk('lemb: ... volta ao padrão', not ((tw_c()).textos ? 'lembrete_extra'), to_jsonb((tw_c()).textos));
select chk('lemb: {valor} de um horário sem serviço é R$ 0,00', ag_wa_brl(ag_wa_valor(gen_random_uuid())) = 'R$ 0,00');

-- ---------------------------------------------------------------- 11) permissões
select chk('lemb: o público e quem entra pelo login não chamam as funções novas nem as alteradas',
  not exists(select 1 from unnest(array['ag_wa_valor(uuid)', 'ag_wa_saudacao()', 'ag_wa_agendar_msgs(uuid,boolean)',
      'ag_wa_vars_ag(ag_agendamentos,ag_wa_config)', 'ag_wa_montar(ag_wa_saida)', 'ag_wa_reprogramar(uuid)',
      'ag_x_wa(uuid,jsonb)', 'ag_x_wa_salvar(uuid,jsonb)']) f, unnest(array['anon', 'authenticated']) r
    where has_function_privilege(r, f, 'execute')));
select chk('lemb: nada do WhatsApp fica aberto ao público',
  not exists(select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and (p.proname like 'ag\_wa\_%' or p.proname like 'ag\_x\_wa%')
                and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))));
select chk('lemb: só a função do webhook (service_role) chama ag_wa_receber',
  has_function_privilege('service_role', 'ag_wa_receber(uuid,text,jsonb)', 'execute'));
select chk('lemb: o público não lê a configuração',
  not has_table_privilege('anon', 'ag_wa_config', 'select') and not has_table_privilege('authenticated', 'ag_wa_config', 'select'));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
