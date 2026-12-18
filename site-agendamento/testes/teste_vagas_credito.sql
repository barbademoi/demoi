\set QUIET on
-- ===== Vagas a mais, bloqueio que se repete, telefones a mais do clube, crédito do cliente, comissão de produto
--       de quem ofereceu, mensagem da comanda e comandas a receber (025) =====
-- Roda depois de teste_profissionais.sql, com a 025 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Usa tt e chk (teste_local.sql) e te/te_entrar (teste_equipe.sql), que continuam valendo nesta sessão.
-- Telefones 1190000050x e 1190000051x (nenhum outro teste usa). Quarta-feira daqui a 12 semanas.
-- O Gustavo atende de segunda a sábado, 08:30-12:00 e 13:30-19:00; a barbearia fecha às 19h.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table vc_r(k text primary key, v jsonb);
create temp table vc_tok(k text primary key, t text);
create or replace function vr(p text) returns jsonb language sql as $$ select v from vc_r where k = p $$;
create or replace function vok(k text) returns boolean language sql as $$ select coalesce((vr(k)->>'ok')::boolean, false) $$;
create or replace function vmot(k text) returns text language sql as $$ select vr(k)->>'motivo' $$;
create or replace function vtk(p text) returns text language sql as $$ select t from vc_tok where k = p $$;
create or replace function vb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function vbarb(n text) returns uuid language sql as
$$ select id from ag_barbeiros where barbearia_id = vb() and nome = n $$;
create or replace function vserv(n text) returns uuid language sql as
$$ select id from ag_servicos where barbearia_id = vb() and nome = n $$;
create or replace function vforma(n text) returns uuid language sql as
$$ select id from ag_formas_pagamento where barbearia_id = vb() and nome = n order by ativo desc limit 1 $$;
create or replace function vdia(k int default 0) returns date language sql as
$$ select ag_hoje() + 84 + ((3 - extract(dow from ag_hoje() + 84)::int + 7) % 7) + k $$;
create or replace function vag(k text) returns uuid language sql as
$$ select coalesce((vr(k)->'criados'->0->>'id')::uuid, (vr(k)->>'id')::uuid) $$;
create or replace function vrow(k text) returns ag_agendamentos language sql as $$ select * from ag_agendamentos where id = vag(k) $$;
-- marca pelo painel (dono) e pelo site
create or replace function vmarca(p_barb text, p_data date, p_ini text, p_serv text, p_nome text, p_tel text,
                                  p_extra jsonb default '{}') returns jsonb language sql as
$$ select tt('agendar', jsonb_build_object('barbeiro_id', vbarb(p_barb), 'data', p_data, 'inicio', p_ini,
     'servicos', jsonb_build_array(vserv(p_serv)),
     'cliente_nome', p_nome, 'cliente_telefone', p_tel, 'atraso_ok', true) || p_extra) $$;
create or replace function vsite(p_barb text, p_data date, p_ini text, p_serv text, p_nome text, p_tel text) returns jsonb
language sql as $$ select ag_agendar(vb(), vbarb(p_barb), p_data, p_ini::time, p_nome, p_tel, vserv(p_serv), null)::jsonb $$;
-- horários livres do site (p_avulso: o cliente marca serviço avulso) e do painel
create or replace function vlivres(p_barb text, p_data date, p_avulso boolean, p_dur int default 45) returns text[] language sql as
$$ select coalesce(array_agg(h), '{}') from ag_horarios_site(vb(), vbarb(p_barb), p_data, p_dur, p_avulso) h $$;
create or replace function vjan(p_barb text, p_data date, p_modo text) returns text language sql as
$$ select string_agg(to_char(ag_m2t(ini), 'HH24:MI') || '-' || to_char(ag_m2t(fim), 'HH24:MI'), ' ' order by ini)
      from ag_janelas(vb(), vbarb(p_barb), p_data, p_modo) $$;
create or replace function vlivre(p_barb text, p_data date, p_serv text) returns text language sql as
$$ select h from ag_horarios_site(vb(), vbarb(p_barb), p_data, ag_dur(vbarb(p_barb), vserv(p_serv)), false) h limit 1 $$;
-- fechar a comanda e pagar em dinheiro
create or replace function vfecha(k text, p_extra jsonb default '{}') returns jsonb language sql as
$$ select tt('finalizar', jsonb_build_object('id', vag(k)) || p_extra) $$;
create or replace function vtotal(k text) returns numeric language sql as
$$ select coalesce(sum(preco), 0) from ag_agendamento_servicos where agendamento_id = vag(k) $$;
create or replace function vdin(p_valor numeric) returns jsonb language sql as
$$ select jsonb_build_object('pagamentos', jsonb_build_array(jsonb_build_object('forma_id', vforma('Dinheiro'), 'valor', p_valor))) $$;
-- crédito de um telefone
create or replace function vsaldo(p_tel text) returns numeric language sql as
$$ select coalesce(sum(saldo), 0) from ag_creditos where barbearia_id = vb() and cliente_chave = ag_chave(p_tel)
      and status = 'aberto' and expira_em >= ag_hoje() $$;
create or replace function vcred(p_ag uuid) returns ag_creditos language sql as
$$ select * from ag_creditos where origem_agendamento_id = p_ag and origem = 'cancelamento' order by criado_em desc limit 1 $$;
-- pagamento online de um horário: o painel (dono) ou o site prepara, a InfinitePay "manda" o link e confirma
create or replace function vlink(p_ag uuid, p_site boolean default false) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  r := ag_pag_preparar(vb(), case when p_site then '' else 'TROQUE-ESTA-SENHA' end,
         jsonb_build_object('tipo', 'agendamento', 'agendamento_id', p_ag,
                            'telefone', (select cliente_telefone from ag_agendamentos where id = p_ag)));
  if coalesce((r->>'ok')::boolean, false) then
    perform ag_pag_link_salvar((r->>'id')::uuid, 'https://checkout.infinitepay.io/demoi_barbearia/' || left(r->>'id', 8), null);
  end if;
  return r;
end $$;
create or replace function vpago(p_ck uuid, p_centavos int, p_tx text) returns jsonb language sql as
$$ select ag_pag_confirmar(p_ck, jsonb_build_object('pago', true, 'valor_centavos', p_centavos, 'pago_centavos', p_centavos,
     'metodo', 'pix', 'parcelas', 1, 'transaction_nsu', p_tx, 'slug', 'slug-' || p_tx,
     'recibo_url', 'https://recibo.infinitepay.io/' || p_tx)) $$;
-- sessão da área do cliente (como se tivesse entrado pelo código)
create or replace function vsessao(p_tel text) returns text language plpgsql as $$
declare t text := 'C1.' || left(md5('vc' || p_tel) || md5('vc2' || p_tel), 48);
begin
  insert into ag_cli_sessoes(barbearia_id, chave, hash, origem, expira_em)
  values (vb(), ag_chave(p_tel), ag_cli_hash(t), 'codigo', now() + interval '1 day');
  return t;
end $$;
-- agenda do dia como o painel recebe
create or replace function vdia_ag(p_data date, p_ag uuid) returns jsonb language sql as
$$ select e from jsonb_array_elements(tt('dia', jsonb_build_object('data', p_data))->'agendamentos') e where e->>'id' = p_ag::text $$;

-- ---------------------------------------------------------------- 0) preparo
update ag_config set clube_limite = 2, clube_janela_dias = 7, dias_a_frente = 120, antecedencia_min = 0,
       cancelar_antecedencia_min = 0, remarcar_antecedencia_min = 0, cliente_area = true,
       credito_ativo = true, credito_dias = 7, clube_limite_por = 'pessoa', desconto_clube_atraso = false
 where barbearia_id = vb();
update ag_barbeiros set site = true, ativo = true where barbearia_id = vb() and nome in ('Gustavo', 'Rael');
delete from ag_bloqueios where barbearia_id = vb() and barbeiro_id in (vbarb('Gustavo'), vbarb('Rael')) and data >= vdia(-2);
insert into vc_r values ('pc', tt('pag_config_salvar', '{"infinitetag":"demoi_barbearia","ativo":true,"site_url":"https://agendar.test/"}'));
insert into ag_wa_config(barbearia_id) values (vb()) on conflict (barbearia_id) do nothing;
update ag_wa_config set provedor = 'omni', instancia = 'canal-vc', token = 'tokenvc123', client_token = 'pk_vc',
       status_conexao = 'conectado', ligado = true, modo_teste = false, site_url = 'https://agendar.test/'
 where barbearia_id = vb();
select chk('preparo: pagamento online ligado', vok('pc'), vr('pc'));

-- ---------------------------------------------------------------- 1) vagas a mais
-- quarta: vaga depois do horário, só para o painel; quinta: vaga depois do horário que o site mostra para avulsos;
-- sexta: vaga no meio do dia, só pelo painel (sai do site); sábado: vaga no almoço para avulsos
insert into vc_r values ('v1', tt('vaga_salvar', jsonb_build_object('barbeiro_id', vbarb('Gustavo'), 'data', vdia(),
  'inicio', '19:00', 'fim', '20:00', 'visivel', 'painel', 'obs', 'Fica até mais tarde')));
insert into vc_r values ('v2', tt('vaga_salvar', jsonb_build_object('barbeiro_id', vbarb('Gustavo'), 'data', vdia(1),
  'inicio', '19:00', 'fim', '20:00', 'visivel', 'avulso')));
insert into vc_r values ('v3', tt('vaga_salvar', jsonb_build_object('barbeiro_id', vbarb('Gustavo'), 'data', vdia(2),
  'inicio', '10:00', 'fim', '11:00', 'visivel', 'painel')));
insert into vc_r values ('v4', tt('vaga_salvar', jsonb_build_object('barbeiro_id', vbarb('Gustavo'), 'data', vdia(3),
  'inicio', '12:00', 'fim', '13:30', 'visivel', 'avulso')));
select chk('vagas: cria vaga depois do horário, no meio do dia e no almoço, só do painel ou para avulsos no site',
  vok('v1') and vok('v2') and vok('v3') and vok('v4') and (vr('v1')->>'criadas')::int = 1
  and (select count(*) from ag_vagas where barbearia_id = vb() and barbeiro_id = vbarb('Gustavo') and data between vdia() and vdia(3)) = 4,
  jsonb_build_array(vr('v1'), vr('v2'), vr('v3'), vr('v4')));
select chk('vagas: o painel enxerga o expediente mais as vagas; o site, o expediente sem as vagas',
  vjan('Gustavo', vdia(), 'painel') = '08:30-12:00 13:30-20:00'
  and vjan('Gustavo', vdia(), 'site') = '08:30-12:00 13:30-19:00'
  and vjan('Gustavo', vdia(), 'avulso') = '08:30-12:00 13:30-19:00'
  and vjan('Gustavo', vdia(1), 'avulso') = '08:30-12:00 13:30-20:00'
  and vjan('Gustavo', vdia(1), 'site') = '08:30-12:00 13:30-19:00'
  and vjan('Gustavo', vdia(2), 'site') = '08:30-10:00 11:00-12:00 13:30-19:00'
  and vjan('Gustavo', vdia(2), 'avulso') = '08:30-10:00 11:00-12:00 13:30-19:00'
  and vjan('Gustavo', vdia(2), 'painel') = '08:30-12:00 13:30-19:00'
  and vjan('Gustavo', vdia(3), 'avulso') = '08:30-19:00'
  and vjan('Gustavo', vdia(3), 'site') = '08:30-12:00 13:30-19:00',
  jsonb_build_object('qua', vjan('Gustavo', vdia(), 'painel'), 'qui_av', vjan('Gustavo', vdia(1), 'avulso'),
                     'sex', vjan('Gustavo', vdia(2), 'site'), 'sab', vjan('Gustavo', vdia(3), 'avulso')));
select chk('vagas: o site não mostra a vaga do painel; a vaga para avulsos aparece só para quem marca serviço avulso',
  not ('19:00' = any(vlivres('Gustavo', vdia(), true))) and not ('18:30' = any(vlivres('Gustavo', vdia(), true)))
  and '18:15' = any(vlivres('Gustavo', vdia(), true))
  and '19:00' = any(vlivres('Gustavo', vdia(1), true)) and '18:30' = any(vlivres('Gustavo', vdia(1), true))
  and not ('19:00' = any(vlivres('Gustavo', vdia(1), false))) and not ('18:30' = any(vlivres('Gustavo', vdia(1), false)))
  and not ('10:00' = any(vlivres('Gustavo', vdia(2), true))) and not ('09:30' = any(vlivres('Gustavo', vdia(2), true)))
  and '11:00' = any(vlivres('Gustavo', vdia(2), true))
  and '12:00' = any(vlivres('Gustavo', vdia(3), true)) and not ('12:00' = any(vlivres('Gustavo', vdia(3), false))),
  jsonb_build_object('qua', vlivres('Gustavo', vdia(), true), 'qui', vlivres('Gustavo', vdia(1), true)));
select chk('vagas: o horário antigo do site (ag_horarios_livres) é o do clube, sem nenhuma vaga',
  (select array_agg(h) from ag_horarios_livres(vb(), vbarb('Gustavo'), vdia(1), 45) h) = vlivres('Gustavo', vdia(1), false));
-- o painel marca na vaga (depois do fechamento); o site não marca na vaga do painel; o avulso marca na vaga dele
insert into vc_r values ('a1', vmarca('Gustavo', vdia(), '19:00', 'Corte de cabelo', 'Vaga Painel', '11900000500'));
insert into vc_r values ('a2', vsite('Gustavo', vdia(), '19:00', 'Corte de cabelo', 'Vaga Site', '11900000501'));
insert into vc_r values ('a3', vsite('Gustavo', vdia(1), '19:00', 'Corte de cabelo', 'Vaga Avulso', '11900000502'));
insert into vc_r values ('a5', vsite('Gustavo', vdia(2), '10:00', 'Corte de cabelo', 'Meio Dia', '11900000503'));
insert into vc_r values ('a6', vmarca('Gustavo', vdia(2), '10:00', 'Corte de cabelo', 'Meio Dia', '11900000503'));
insert into vc_r values ('a7', vmarca('Gustavo', vdia(), '19:30', 'Corte de cabelo', 'Passou Vaga', '11900000504'));
select chk('vagas: o painel marca na vaga depois das 19h; o site não; o avulso marca na vaga dele',
  vok('a1') and (vrow('a1')).inicio = '19:00' and not vok('a2') and vok('a3')
  and not vok('a5') and vmot('a5') = 'fora_horario' and vok('a6') and not vok('a7') and vmot('a7') = 'fora_expediente',
  jsonb_build_array(vr('a1'), vr('a2'), vr('a3'), vr('a5'), vr('a6'), vr('a7')));
-- sobreposta, no passado, sem profissional, visível errado
insert into vc_r values ('v5', tt('vaga_salvar', jsonb_build_object('barbeiro_id', vbarb('Gustavo'), 'data', vdia(),
  'inicio', '19:30', 'fim', '20:30', 'visivel', 'painel')));
insert into vc_r values ('v6', tt('vaga_salvar', jsonb_build_object('barbeiro_id', vbarb('Gustavo'), 'data', ag_hoje() - 1,
  'inicio', '19:00', 'fim', '20:00')));
insert into vc_r values ('v7', tt('vaga_salvar', jsonb_build_object('data', vdia(), 'inicio', '20:00', 'fim', '21:00')));
insert into vc_r values ('v8', tt('vaga_salvar', jsonb_build_object('barbeiro_id', vbarb('Gustavo'), 'data', vdia(),
  'inicio', '20:00', 'fim', '21:00', 'visivel', 'todos')));
insert into vc_r values ('v9', tt('vaga_salvar', jsonb_build_object('barbeiro_id', vbarb('Gustavo'), 'data', vdia(),
  'inicio', '21:00', 'fim', '20:00')));
select chk('vagas: recusa vaga sobreposta, no passado, sem profissional, com visibilidade errada ou fim antes do início',
  vmot('v5') = 'vaga_sobreposta' and vmot('v6') = 'passado' and vmot('v7') = 'barbeiro' and vmot('v8') = 'visivel'
  and vmot('v9') = 'periodo', jsonb_build_array(vr('v5'), vr('v6'), vr('v7'), vr('v8'), vr('v9')));
-- repetindo: toda quarta por 4 semanas, a partir da semana seguinte
insert into vc_r values ('vr1', tt('vaga_salvar', jsonb_build_object('barbeiro_id', vbarb('Gustavo'), 'data', vdia(7),
  'data_fim', vdia(28), 'dias_semana', jsonb_build_array(3), 'inicio', '19:00', 'fim', '19:45')));
insert into vc_r values ('vl', tt('vagas', jsonb_build_object('de', vdia(7), 'ate', vdia(28), 'barbeiro_id', vbarb('Gustavo'))));
select chk('vagas: repete toda semana (uma série, com o fim da série na lista)',
  vok('vr1') and (vr('vr1')->>'criadas')::int = 4 and vr('vr1')->>'recorrencia_id' is not null
  and jsonb_array_length(vr('vl')->'itens') = 4
  and (select bool_and((e->>'recorrente')::boolean and e->>'serie_fim' = vdia(28)::text and e->>'visivel' = 'painel')
         from jsonb_array_elements(vr('vl')->'itens') e), vr('vl'));
insert into vc_r values ('vd1', tt('vaga_apagar', jsonb_build_object('id', vr('vl')->'itens'->1->>'id', 'serie', 'proximos')));
insert into vc_r values ('vd2', tt('vaga_apagar', jsonb_build_object('id', vr('vl')->'itens'->0->>'id')));
insert into vc_r values ('vd3', tt('vaga_apagar', jsonb_build_object('id', vr('vl')->'itens'->0->>'id')));
select chk('vagas: apagar "esta e as próximas" leva 3; depois a primeira; apagar de novo diz que não achou',
  vok('vd1') and (vr('vd1')->>'apagadas')::int = 3 and vok('vd2') and (vr('vd2')->>'apagadas')::int = 1
  and vmot('vd3') = 'nao_encontrado'
  and not exists(select 1 from ag_vagas where recorrencia_id = (vr('vr1')->>'recorrencia_id')::uuid),
  jsonb_build_array(vr('vd1'), vr('vd2'), vr('vd3')));
insert into vc_r values ('ve', tt('vaga_salvar', jsonb_build_object('id', vr('v1')->>'id', 'inicio', '19:00', 'fim', '20:15',
  'visivel', 'avulso', 'obs', 'Até 20h15')));
select chk('vagas: mudar uma vaga (horário, quem vê, observação)',
  vok('ve') and (select fim = '20:15' and visivel = 'avulso' and obs = 'Até 20h15' from ag_vagas
                  where barbearia_id = vb() and barbeiro_id = vbarb('Gustavo') and data = vdia() and inicio = '19:00'), vr('ve'));
select chk('vagas: a agenda do dia traz as vagas (com quem vê e se repete)',
  (select count(*) from jsonb_array_elements(tt('dia', jsonb_build_object('data', vdia()))->'vagas') e
    where e->>'barbeiro_id' = vbarb('Gustavo')::text and e->>'inicio' = '19:00' and e->>'fim' = '20:15'
      and e->>'visivel' = 'avulso' and not (e->>'recorrente')::boolean) = 1);

-- ---------------------------------------------------------------- 2) bloqueio que se repete
insert into vc_r values ('b1', tt('bloquear', jsonb_build_object('barbeiro_id', vbarb('Rael'), 'data', vdia(), 'data_fim', vdia(21),
  'dias_semana', jsonb_build_array(3), 'inicio', '12:00', 'fim', '13:00', 'motivo', 'Curso')));
insert into vc_r values ('b2', tt('bloquear', jsonb_build_object('barbeiro_id', vbarb('Rael'), 'data', vdia(1), 'data_fim', vdia(29),
  'dias_semana', jsonb_build_array(4), 'a_cada_semanas', 2, 'inicio', '15:00', 'fim', '15:30', 'motivo', 'Quinzenal')));
insert into vc_r values ('b3', tt('bloquear', jsonb_build_object('barbeiro_id', vbarb('Rael'), 'data', vdia(-3), 'data_fim', vdia(3),
  'so_dias_trabalho', true, 'inicio', '16:00', 'fim', '16:15', 'motivo', 'Todo dia de trabalho')));
insert into vc_r values ('b4', tt('bloquear', jsonb_build_object('barbeiro_id', vbarb('Rael'), 'data', vdia(), 'inicio', '17:00',
  'fim', '17:15', 'motivo', 'Um só')));
select chk('bloqueio: toda semana (4), a cada 2 semanas (3), só nos dias de trabalho (6 de 7) e um só (sem série)',
  vok('b1') and (vr('b1')->>'criados')::int = 4 and vr('b1')->>'recorrencia_id' is not null
  and vok('b2') and (vr('b2')->>'criados')::int = 3
  and (select array_agg(data order by data) from ag_bloqueios where recorrencia_id = (vr('b2')->>'recorrencia_id')::uuid)
      = array[vdia(1), vdia(15), vdia(29)]
  and vok('b3') and (vr('b3')->>'criados')::int = 6
  and not exists(select 1 from ag_bloqueios where recorrencia_id = (vr('b3')->>'recorrencia_id')::uuid
                  and extract(dow from data) = 0)
  and vok('b4') and (vr('b4')->>'criados')::int = 1 and vr('b4')->>'recorrencia_id' is null,
  jsonb_build_array(vr('b1'), vr('b2'), vr('b3'), vr('b4')));
insert into vc_r values ('bl', tt('bloqueios', jsonb_build_object('de', vdia(), 'ate', vdia(21))));
select chk('bloqueio: a lista diz se repete e até quando',
  (select count(*) from jsonb_array_elements(vr('bl')->'itens') e
    where e->>'motivo' = 'Curso' and (e->>'recorrente')::boolean and e->>'serie_fim' = vdia(21)::text) = 4
  and (select count(*) from jsonb_array_elements(vr('bl')->'itens') e
    where e->>'motivo' = 'Um só' and not (e->>'recorrente')::boolean and e->'serie_fim' = 'null'::jsonb) = 1
  and (select count(*) from jsonb_array_elements(tt('dia', jsonb_build_object('data', vdia()))->'bloqueios') e
    where e->>'motivo' = 'Curso' and (e->>'recorrente')::boolean) = 1);
insert into vc_r values ('bd1', tt('desbloquear', jsonb_build_object('serie', 'proximos', 'id',
  (select id from ag_bloqueios where recorrencia_id = (vr('b1')->>'recorrencia_id')::uuid and data = vdia(7)))));
insert into vc_r values ('bd2', tt('desbloquear', jsonb_build_object('id',
  (select id from ag_bloqueios where recorrencia_id = (vr('b2')->>'recorrencia_id')::uuid and data = vdia(15)))));
insert into vc_r values ('bd3', tt('desbloquear', jsonb_build_object('serie', 'proximos', 'id',
  (select id from ag_bloqueios where barbearia_id = vb() and motivo = 'Um só' and data = vdia()))));
select chk('bloqueio: apagar "este e os próximos" (3, fica o primeiro), só este dia (1) e de um bloqueio sozinho (1)',
  vok('bd1') and (vr('bd1')->>'apagados')::int = 3
  and (select array_agg(data) from ag_bloqueios where recorrencia_id = (vr('b1')->>'recorrencia_id')::uuid) = array[vdia()]
  and vok('bd2') and (vr('bd2')->>'apagados')::int = 1
  and (select array_agg(data order by data) from ag_bloqueios where recorrencia_id = (vr('b2')->>'recorrencia_id')::uuid)
      = array[vdia(1), vdia(29)]
  and vok('bd3') and (vr('bd3')->>'apagados')::int = 1,
  jsonb_build_array(vr('bd1'), vr('bd2'), vr('bd3')));
insert into vc_r values ('b5', tt('bloquear', jsonb_build_object('barbeiro_id', vbarb('Rael'), 'data', vdia(), 'data_fim', vdia(400),
  'inicio', '18:00', 'fim', '18:15')));
insert into vc_r values ('b6', tt('bloquear', jsonb_build_object('barbeiro_id', vbarb('Rael'), 'data', vdia(), 'data_fim', vdia(3),
  'dias_semana', jsonb_build_array(0), 'inicio', '18:00', 'fim', '18:15')));
select chk('bloqueio: mais de um ano de uma vez ou nenhum dia no período: recusa',
  not vok('b5') and vmot('b5') = 'periodo' and not vok('b6') and vmot('b6') = 'periodo', jsonb_build_array(vr('b5'), vr('b6')));

-- ---------------------------------------------------------------- 3) telefones a mais do plano
insert into vc_r values ('pl', tt('plano_salvar', jsonb_build_object('nome', 'Plano Família VC', 'preco', 90,
  'servicos', jsonb_build_array(vserv('Cabelo Clube')))));
insert into vc_r values ('m1', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Paulo Pai',
  'telefone', '11900000505', 'plano_id', vr('pl')->>'id')));
insert into vc_r values ('m2', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Vera Vizinha',
  'telefone', '11900000506', 'plano_id', vr('pl')->>'id')));
select chk('telefones: preparo (plano e dois assinantes)', vok('pl') and vok('m1') and vok('m2'),
  jsonb_build_array(vr('pl'), vr('m1'), vr('m2')));
insert into vc_r values ('f1', tt('assinante_fones_salvar', jsonb_build_object('chave', ag_chave('11900000505'),
  'fones', jsonb_build_array(jsonb_build_object('nome', 'Pedro Filho', 'telefone', '(11) 90000-0507'),
                             jsonb_build_object('nome', 'Lia Filha', 'telefone', '11900000508')))));
select chk('telefones: o plano do Paulo ganha os celulares do Pedro e da Lia, cada um com o nome',
  vok('f1') and (vr('f1')->>'fones')::int = 2
  and (select array_agg(f.nome order by f.nome) from ag_assinante_fones f join ag_assinantes a on a.id = f.assinante_id
        where a.telefone_chave = ag_chave('11900000505')) = array['Lia Filha', 'Pedro Filho']
  and ag_titular(vb(), ag_chave('11900000507')) = ag_chave('11900000505')
  and ag_titular(vb(), ag_chave('11900000505')) = ag_chave('11900000505')
  and ag_titular(vb(), ag_chave('11900000599')) = ag_chave('11900000599'), vr('f1'));
insert into vc_r values ('r1', ag_reconhecer(vb(), '(11) 90000-0507')::jsonb);
insert into vc_r values ('r2', ag_reconhecer(vb(), '11900000505')::jsonb);
select chk('telefones: o site reconhece o filho como do clube, com o nome dele e o plano do pai',
  (vr('r1')->>'assinante')::boolean and vr('r1')->>'nome' = 'Pedro' and vr('r1')->>'plano' = 'Plano Família VC'
  and vr('r1')->'servicos' = to_jsonb(array[vserv('Cabelo Clube')])
  and (vr('r2')->>'assinante')::boolean and vr('r2')->>'nome' = 'Paulo', jsonb_build_array(vr('r1'), vr('r2')));
insert into vc_r values ('c0', vsite('Gustavo', vdia(1), '19:15', 'Cabelo Clube', 'Paulo', '11900000505'));
select chk('vagas: o assinante não marca na vaga que o site mostra só para avulsos',
  not vok('c0') and vmot('c0') = 'fora_expediente', vr('c0'));
insert into vc_r values ('c1', vsite('Gustavo', ag_hoje() + 1, vlivre('Gustavo', ag_hoje() + 1, 'Cabelo Clube'), 'Cabelo Clube', 'Pedro', '11900000507'));
insert into vc_r values ('c2', vsite('Gustavo', ag_hoje() + 2, vlivre('Gustavo', ag_hoje() + 2, 'Cabelo Clube'), 'Cabelo Clube', 'Pedro', '11900000507'));
insert into vc_r values ('c3', vsite('Gustavo', ag_hoje() + 3, vlivre('Gustavo', ag_hoje() + 3, 'Cabelo Clube'), 'Cabelo Clube', 'Pedro', '11900000507'));
insert into vc_r values ('c4', vsite('Gustavo', ag_hoje() + 3, vlivre('Gustavo', ag_hoje() + 3, 'Cabelo Clube'), 'Cabelo Clube', 'Lia', '11900000508'));
select chk('telefones: cada pessoa do plano tem o próprio limite (o Pedro marca 2; o 3º não; a Lia ainda marca)',
  vok('c1') and vok('c2') and (vrow('c1')).is_clube and (vrow('c1')).cliente_nome = 'Pedro Filho'
  and not vok('c3') and vmot('c3') = 'limite_clube' and vok('c4'),
  jsonb_build_array(vr('c1'), vr('c2'), vr('c3'), vr('c4')));
insert into vc_r values ('cfg1', tt('config_salvar', '{"clube_limite_por":"plano"}'));
insert into vc_r values ('c5', vsite('Gustavo', ag_hoje() + 4, vlivre('Gustavo', ag_hoje() + 4, 'Cabelo Clube'), 'Cabelo Clube', 'Paulo', '11900000505'));
insert into vc_r values ('r3', ag_reconhecer(vb(), '11900000505')::jsonb);
insert into vc_r values ('cfg2', tt('config_salvar', '{"clube_limite_por":"todos"}'));
select chk('telefones: com o limite por plano, o plano inteiro conta junto (3 marcados: o Paulo não marca e já vê o limite)',
  vok('cfg1') and (select clube_limite_por from ag_config where barbearia_id = vb()) = 'plano'
  and not vok('c5') and vmot('c5') = 'limite_clube' and (vr('r3')->>'no_limite')::boolean
  and vmot('cfg2') = 'clube_limite_por', jsonb_build_array(vr('cfg1'), vr('c5'), vr('r3'), vr('cfg2')));
insert into vc_r values ('cfg3', tt('config_salvar', '{"clube_limite_por":"pessoa"}'));
-- erros
insert into vc_r values ('f2', tt('assinante_fones_salvar', jsonb_build_object('chave', ag_chave('11900000505'),
  'fones', jsonb_build_array(jsonb_build_object('nome', 'Pedro', 'telefone', '11900000507'),
                             jsonb_build_object('nome', 'Pedro de novo', 'telefone', '(11) 90000-0507')))));
insert into vc_r values ('f3', tt('assinante_fones_salvar', jsonb_build_object('chave', ag_chave('11900000505'),
  'fones', jsonb_build_array(jsonb_build_object('nome', 'O próprio', 'telefone', '11900000505')))));
insert into vc_r values ('f4', tt('assinante_fones_salvar', jsonb_build_object('chave', ag_chave('11900000505'),
  'fones', jsonb_build_array(jsonb_build_object('nome', 'Vera', 'telefone', '11900000506')))));
insert into vc_r values ('f5', tt('assinante_fones_salvar', jsonb_build_object('chave', ag_chave('11900000506'),
  'fones', jsonb_build_array(jsonb_build_object('nome', 'Pedro', 'telefone', '11900000507')))));
insert into vc_r values ('f6', tt('assinante_fones_salvar', jsonb_build_object('chave', ag_chave('11900000505'),
  'fones', jsonb_build_array(jsonb_build_object('nome', 'Curto', 'telefone', '1234')))));
insert into vc_r values ('f7', tt('assinante_fones_salvar', jsonb_build_object('chave', ag_chave('11900000505'),
  'fones', jsonb_build_array(jsonb_build_object('nome', 'P', 'telefone', '11900000509')))));
insert into vc_r values ('f8', tt('assinante_fones_salvar', jsonb_build_object('chave', ag_chave('11900000505'),
  'fones', (select jsonb_agg(jsonb_build_object('nome', 'Pessoa ' || n, 'telefone', '119000005' || lpad((10 + n)::text, 2, '0')))
              from generate_series(1, 11) n))));
insert into vc_r values ('f9', tt('assinante_fones_salvar', jsonb_build_object('chave', ag_chave('11900000599'),
  'fones', '[]'::jsonb)));
insert into vc_r values ('f10', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Pedro Sozinho',
  'telefone', '11900000507', 'plano_id', vr('pl')->>'id')));
select chk('telefones: recusa repetido, o do próprio titular, o de outro assinante, o de outro plano, inválido, nome curto, mais de 10',
  vmot('f2') = 'telefone_repetido' and vmot('f3') = 'telefone_repetido' and vmot('f4') = 'telefone_assinante'
  and vmot('f5') = 'telefone_outro_plano' and vmot('f6') = 'telefone_invalido' and vmot('f7') = 'nome'
  and vmot('f8') = 'muitos' and vmot('f9') = 'assinante' and vmot('f10') = 'telefone_outro_plano'
  and (select count(*) from ag_assinante_fones f join ag_assinantes a on a.id = f.assinante_id
        where a.telefone_chave = ag_chave('11900000505')) = 2,
  jsonb_build_array(vr('f2'), vr('f3'), vr('f4'), vr('f5'), vr('f6'), vr('f7'), vr('f8'), vr('f9'), vr('f10')));
insert into vc_r values ('fa', tt('assinante', jsonb_build_object('chave', ag_chave('11900000505'))));
insert into vc_r values ('fl', tt('assinantes', '{"busca":"Lia Filha"}'));
select chk('telefones: a ficha mostra os telefones a mais e os horários deles; a busca acha o plano pelo nome do filho',
  vok('fa') and jsonb_array_length(vr('fa')->'fones') = 2
  and (select bool_or(e->>'cliente' = 'Pedro Filho') from jsonb_array_elements(vr('fa')->'atendimentos') e)
  and (select bool_or(e->>'chave' = ag_chave('11900000505') and (e->>'fones')::int = 2)
         from jsonb_array_elements(vr('fl')->'itens') e), jsonb_build_array(vr('fa'), vr('fl')));
-- a lista nova troca a antiga; o telefone que saiu volta a ser um cliente comum
insert into vc_r values ('f11', tt('assinante_fones_salvar', jsonb_build_object('chave', ag_chave('11900000505'),
  'fones', jsonb_build_array(jsonb_build_object('nome', 'Lia Filha', 'telefone', '11900000508')))));
select chk('telefones: salvar a lista troca a anterior (o Pedro sai do plano)',
  vok('f11') and not (ag_reconhecer(vb(), '11900000507')::jsonb->>'assinante')::boolean
  and (ag_reconhecer(vb(), '11900000508')::jsonb->>'assinante')::boolean, vr('f11'));
insert into vc_r values ('rm', tt('assinante_remover', jsonb_build_object('chave', ag_chave('11900000505'))));
select chk('telefones: tirar o titular do clube tira os telefones a mais junto',
  vok('rm') and not exists(select 1 from ag_assinante_fones f join ag_assinantes a on a.id = f.assinante_id
                            where a.telefone_chave = ag_chave('11900000505'))
  and not (ag_reconhecer(vb(), '11900000508')::jsonb->>'assinante')::boolean, vr('rm'));

-- ---------------------------------------------------------------- 4) crédito do cliente
-- Ana: comanda paga em dinheiro, depois cancelada com crédito
insert into vc_r values ('k1', vmarca('Gustavo', vdia(2), '08:30', 'Corte de cabelo', 'Ana Crédito', '11900000510'));
insert into vc_r values ('k1f', vfecha('k1', vdin(vtotal('k1'))));
insert into vc_r values ('k1x', tt('status', jsonb_build_object('id', vag('k1'), 'status', 'cancelado')));
insert into vc_r values ('k1c', tt('status', jsonb_build_object('id', vag('k1'), 'status', 'cancelado', 'credito', true)));
select chk('crédito: comanda paga só cancela pedindo crédito; o valor pago vira crédito de 7 dias',
  vok('k1') and vok('k1f') and vmot('k1x') = 'concluido' and vok('k1c')
  and (vrow('k1')).status = 'cancelado' and (vrow('k1')).total is null and (vrow('k1')).a_receber = 0
  and (vcred(vag('k1'))).valor = vtotal('k1') and (vcred(vag('k1'))).saldo = vtotal('k1')
  and (vcred(vag('k1'))).expira_em = ag_hoje() + 7 and (vcred(vag('k1'))).status = 'aberto'
  and (vr('k1c')->'credito'->0->>'valor')::numeric = vtotal('k1')
  and vsaldo('11900000510') = vtotal('k1'),
  jsonb_build_array(vr('k1'), vr('k1f'), vr('k1x'), vr('k1c'), to_jsonb(vcred(vag('k1')))));
-- o próximo horário da Ana usa o crédito sozinho; a comanda fecha sem pagar nada
insert into vc_r values ('k2', vmarca('Gustavo', vdia(2), '11:00', 'Corte de cabelo', 'Ana Crédito', '(11) 90000-0510'));
insert into vc_r values ('k2d', vdia_ag(vdia(2), vag('k2')));
insert into vc_r values ('k2f', vfecha('k2'));
select chk('crédito: o novo horário usa o crédito e a comanda fecha sem pagamento',
  vok('k2') and (vr('k2')->>'credito_usado')::numeric = vtotal('k2') and (vr('k2d')->>'credito_usado')::numeric = vtotal('k2')
  and vok('k2f') and (vr('k2f')->>'credito')::numeric = vtotal('k2') and (vr('k2f')->>'a_receber')::numeric = 0
  and (vcred(vag('k1'))).status = 'usado' and (vcred(vag('k1'))).saldo = 0 and vsaldo('11900000510') = 0,
  jsonb_build_array(vr('k2'), vr('k2f'), to_jsonb(vcred(vag('k1')))));
insert into vc_r values ('k1r', tt('status', jsonb_build_object('id', vag('k1'), 'status', 'confirmado')));
select chk('crédito: o horário cancelado não volta depois que o crédito dele foi usado',
  vmot('k1r') = 'credito_usado' and (vrow('k1')).status = 'cancelado', vr('k1r'));
-- Bia: pagou online pelo link e desmarcou pelo site
insert into vc_r values ('k3', vmarca('Gustavo', vdia(2), '13:30', 'Corte de cabelo', 'Bia Online', '11900000511'));
insert into vc_r values ('k3l', vlink(vag('k3')));
insert into vc_r values ('k3p', vpago((vr('k3l')->>'id')::uuid, (vtotal('k3') * 100)::int, 'tx-vc-k3'));
insert into vc_tok values ('bia', vsessao('11900000511'));
insert into vc_r values ('k3c', ag_cli_cancelar(vb(), vtk('bia'), vag('k3'))::jsonb);
insert into vc_r values ('k3d', ag_cli_dados(vb(), vtk('bia'))::jsonb);
select chk('crédito: pagou pelo link e desmarcou pelo site: o valor vira crédito e a área do cliente mostra',
  vok('k3') and vok('k3l') and vok('k3p') and vok('k3c')
  and (vr('k3c')->'credito'->>'valor')::numeric = vtotal('k3') and vr('k3c')->'credito'->>'expira_em' = (ag_hoje() + 7)::text
  and (vrow('k3')).status = 'cancelado' and (vrow('k3')).cancelado_por = 'cliente'
  and (vr('k3d')->'credito'->>'saldo')::numeric = vtotal('k3'),
  jsonb_build_array(vr('k3l'), vr('k3p'), vr('k3c'), vr('k3d')->'credito'));
insert into vc_r values ('k3r', ag_reconhecer(vb(), '11900000511')::jsonb);
insert into vc_r values ('k4', vsite('Gustavo', vdia(2), '14:15', 'Barba', 'Bia Online', '11900000511'));
select chk('crédito: o site mostra o crédito ao reconhecer o número e usa no novo horário (barba é mais barata: sobra crédito)',
  (vr('k3r')->'credito'->>'saldo')::numeric = vtotal('k3') and vok('k4')
  and (vr('k4')->>'credito_usado')::numeric = least(vtotal('k3'), vtotal('k4'))
  and vsaldo('11900000511') = vtotal('k3') - least(vtotal('k3'), vtotal('k4')),
  jsonb_build_array(vr('k3r'), vr('k4')));
-- desmarcou o horário que usou crédito: o crédito volta inteiro
insert into vc_r values ('k4c', tt('status', jsonb_build_object('id', vag('k4'), 'status', 'cancelado')));
select chk('crédito: cancelar um horário que usou crédito devolve o crédito (e não cria crédito novo)',
  vok('k4c') and vsaldo('11900000511') = vtotal('k3') and (vrow('k4')).credito_usado = 0
  and not exists(select 1 from ag_creditos where origem_agendamento_id = vag('k4')), vr('k4c'));
-- sem crédito ligado, horário pago não desmarca pelo site
insert into vc_r values ('k5', vmarca('Gustavo', vdia(2), '15:00', 'Corte de cabelo', 'Caio Pago', '11900000512',
  '{"usar_credito":false}'));
insert into vc_r values ('k5l', vlink(vag('k5')));
insert into vc_r values ('k5p', vpago((vr('k5l')->>'id')::uuid, (vtotal('k5') * 100)::int, 'tx-vc-k5'));
insert into vc_tok values ('caio', vsessao('11900000512'));
update ag_config set credito_ativo = false where barbearia_id = vb();
insert into vc_r values ('k5c', ag_cli_cancelar(vb(), vtk('caio'), vag('k5'))::jsonb);
update ag_config set credito_ativo = true where barbearia_id = vb();
select chk('crédito: com o crédito desligado, quem pagou não desmarca pelo site (fala com a barbearia)',
  vok('k5p') and vmot('k5c') = 'pago' and (vrow('k5')).status = 'confirmado', jsonb_build_array(vr('k5p'), vr('k5c')));
-- crédito vencido não vale; reembolso e anulação
update ag_creditos set expira_em = ag_hoje() - 1 where origem_agendamento_id = vag('k3');
insert into vc_r values ('k6', vmarca('Gustavo', vdia(2), '16:00', 'Barba', 'Bia Online', '11900000511'));
insert into vc_r values ('kl', tt('creditos', '{"todos":true}'));
select chk('crédito: vencido não é usado e a lista mostra "vencido"',
  vok('k6') and (vr('k6')->>'credito_usado')::numeric = 0
  and (select e->>'status' from jsonb_array_elements(vr('kl')->'itens') e
        where e->>'cliente_chave' = ag_chave('11900000511') and e->>'origem' = 'cancelamento') = 'vencido',
  jsonb_build_array(vr('k6'), vr('kl')));
update ag_creditos set expira_em = ag_hoje() + 3 where origem_agendamento_id = vag('k3');
insert into vc_r values ('kr', tt('credito_reembolsar', jsonb_build_object('id', (vcred(vag('k3'))).id, 'forma_nome', 'Pix')));
insert into vc_r values ('kr2', tt('credito_reembolsar', jsonb_build_object('id', (vcred(vag('k3'))).id)));
select chk('crédito: reembolsar zera o crédito e lança a saída no caixa de hoje; não reembolsa duas vezes',
  vok('kr') and (vr('kr')->>'valor')::numeric = vtotal('k3') and (vcred(vag('k3'))).status = 'reembolsado'
  and (vcred(vag('k3'))).saldo = 0 and (vcred(vag('k3'))).reembolso_forma = 'Pix'
  and exists(select 1 from ag_caixa_mov where barbearia_id = vb() and data = ag_hoje() and tipo = 'saida'
              and valor = vtotal('k3') and descricao = 'Reembolso de crédito · Bia Online')
  and vmot('kr2') = 'status', jsonb_build_array(vr('kr'), vr('kr2')));
insert into vc_r values ('k7', vmarca('Gustavo', vdia(2), '16:45', 'Corte de cabelo', 'Davi Anula', '11900000513'));
insert into vc_r values ('k7f', vfecha('k7', vdin(vtotal('k7'))));
insert into vc_r values ('k7c', tt('status', jsonb_build_object('id', vag('k7'), 'status', 'cancelado', 'credito', true)));
insert into vc_r values ('ka', tt('credito_anular', jsonb_build_object('id', (vcred(vag('k7'))).id, 'obs', 'pediu para doar')));
insert into vc_r values ('k7r', tt('status', jsonb_build_object('id', vag('k7'), 'status', 'confirmado')));
select chk('crédito: anular zera; o horário ainda volta (o crédito não foi usado) e fica como estava',
  vok('k7c') and vok('ka') and (vcred(vag('k7'))).status = 'anulado' and (vcred(vag('k7'))).saldo = 0
  and (vcred(vag('k7'))).obs = 'pediu para doar' and vok('k7r') and (vrow('k7')).status = 'confirmado',
  jsonb_build_array(vr('k7c'), vr('ka'), vr('k7r')));
-- reativar um cancelado cujo crédito está aberto: anula o crédito e o horário fica pago como antes
insert into vc_r values ('k8', vmarca('Gustavo', vdia(2), '17:30', 'Corte de cabelo', 'Eva Volta', '11900000514', '{"usar_credito":false}'));
insert into vc_r values ('k8l', vlink(vag('k8')));
insert into vc_r values ('k8p', vpago((vr('k8l')->>'id')::uuid, (vtotal('k8') * 100)::int, 'tx-vc-k8'));
insert into vc_r values ('k8c', tt('status', jsonb_build_object('id', vag('k8'), 'status', 'cancelado')));
insert into vc_r values ('k8r', tt('status', jsonb_build_object('id', vag('k8'), 'status', 'confirmado')));
select chk('crédito: horário pago que volta: o crédito dele é anulado (o pagamento continua no horário)',
  vok('k8c') and (vr('k8c')->'credito'->0->>'valor')::numeric = vtotal('k8') and vok('k8r')
  and (vcred(vag('k8'))).status = 'anulado' and vsaldo('11900000514') = 0
  and (select sum(valor) from ag_pagamentos where agendamento_id = vag('k8')) = vtotal('k8'),
  jsonb_build_array(vr('k8c'), vr('k8r'), to_jsonb(vcred(vag('k8')))));
insert into vc_r values ('kcfg', tt('config_salvar', '{"credito_dias":0}'));
select chk('crédito: os dias do crédito vão de 1 a 365', vmot('kcfg') = 'credito_dias', vr('kcfg'));

-- ---------------------------------------------------------------- 5) produto: comissão de quem ofereceu
insert into vc_r values ('p0', tt('produto_salvar', jsonb_build_object('nome', 'Pomada VC', 'preco', 50, 'comissao_pct', 10)));
insert into vc_r values ('p1', vmarca('Gustavo', vdia(5), '08:30', 'Corte de cabelo', 'Fabio Produto', '11900000515'));
insert into vc_r values ('p1f', vfecha('p1', vdin(vtotal('p1') + 150) || jsonb_build_object('produtos', jsonb_build_array(
  jsonb_build_object('produto_id', (select id from ag_produtos where barbearia_id = vb() and nome = 'Pomada VC'), 'qtd', 1, 'vendedor', 'barbearia'),
  jsonb_build_object('produto_id', (select id from ag_produtos where barbearia_id = vb() and nome = 'Pomada VC'), 'qtd', 1,
                     'vendedor', 'profissional', 'vendedor_id', vbarb('Rael')),
  jsonb_build_object('produto_id', (select id from ag_produtos where barbearia_id = vb() and nome = 'Pomada VC'), 'qtd', 1)))));
select chk('produto: na comanda, a comissão é de quem ofereceu (barbearia sem comissão, outro profissional ou o da comanda)',
  vok('p0') and vok('p1f')
  and (select count(*) from ag_vendas_produtos where agendamento_id = vag('p1') and barbeiro_id is null and comissao_valor = 0) = 1
  and (select count(*) from ag_vendas_produtos where agendamento_id = vag('p1') and barbeiro_id = vbarb('Rael')
         and comissao_pct = 10 and comissao_valor > 0) = 1
  and (select count(*) from ag_vendas_produtos where agendamento_id = vag('p1') and barbeiro_id = vbarb('Gustavo')
         and comissao_pct = 10 and comissao_valor > 0) = 1,
  jsonb_build_array(vr('p1f'), (select jsonb_agg(to_jsonb(v)) from ag_vendas_produtos v where agendamento_id = vag('p1'))));
insert into vc_r values ('p2', tt('venda', jsonb_build_object('produtos', jsonb_build_array(jsonb_build_object(
  'produto_id', (select id from ag_produtos where barbearia_id = vb() and nome = 'Pomada VC'), 'qtd', 1)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma_id', vforma('Dinheiro'), 'valor', 50)))));
select chk('produto: venda no balcão sem profissional fica com a barbearia (sem comissão)',
  vok('p2') and (select barbeiro_id is null and comissao_valor = 0 from ag_vendas_produtos
                  where venda_ref = (vr('p2')->>'venda_ref')::uuid), vr('p2'));

-- ---------------------------------------------------------------- 6) mensagem da comanda e comandas a receber
insert into vc_r values ('q1', vmarca('Gustavo', vdia(5), '09:15', 'Corte de cabelo', 'Gui Depois', '11900000516'));
insert into vc_r values ('q1x', vfecha('q1'));
insert into vc_r values ('q1f', vfecha('q1', '{"a_receber":true}'));
select chk('a receber: sem pagar, a comanda só fecha marcando "pagar depois"; fica o valor que falta',
  vmot('q1x') = 'pagamento_diferente' and vok('q1f') and (vr('q1f')->>'a_receber')::numeric = vtotal('q1')
  and (vrow('q1')).status = 'concluido' and (vrow('q1')).a_receber = vtotal('q1')
  and (vdia_ag(vdia(5), vag('q1'))->>'a_receber')::numeric = vtotal('q1'), jsonb_build_array(vr('q1x'), vr('q1f')));
insert into vc_r values ('q2', vmarca('Gustavo', vdia(5), '10:00', 'Corte de cabelo', 'Hugo Metade', '11900000517'));
insert into vc_r values ('q2f', vfecha('q2', vdin(10) || '{"a_receber":true}'));
insert into vc_r values ('ql', tt('receber_lista'));
insert into vc_r values ('qcx', tt('caixa', jsonb_build_object('data', ag_hoje())));
select chk('a receber: pagou uma parte; a lista mostra as duas com o que falta; o caixa mostra o total',
  vok('q2f') and (vrow('q2')).a_receber = vtotal('q2') - 10
  and (select count(*) from jsonb_array_elements(vr('ql')->'itens') e
        where e->>'id' in (vag('q1')::text, vag('q2')::text)) = 2
  and (select (e->>'a_receber')::numeric from jsonb_array_elements(vr('ql')->'itens') e where e->>'id' = vag('q2')::text)
      = vtotal('q2') - 10
  and (vr('ql')->>'valor')::numeric >= vtotal('q1') + vtotal('q2') - 10
  and (vr('qcx')->'a_receber'->>'valor')::numeric = (vr('ql')->>'valor')::numeric,
  jsonb_build_array(vr('q2f'), vr('ql'), vr('qcx')->'a_receber'));
-- cobrar no WhatsApp e cancelar a mensagem na fila
insert into vc_r values ('qe', tt('receber_enviar', jsonb_build_object('id', vag('q1'),
  'texto', 'Oi Gui! Falta pagar o corte. Pix copia e cola: 000201...')));
insert into vc_r values ('ql2', tt('receber_lista'));
select chk('a receber: a cobrança vai para a fila do WhatsApp com o texto pronto; a lista mostra que foi cobrada',
  vok('qe') and exists(select 1 from ag_wa_saida where id = (vr('qe')->>'id')::bigint and tipo = 'cobranca_comanda'
                         and status = 'pendente' and ref_id = vag('q1') and texto like 'Oi Gui!%' and chave = ag_chave('11900000516'))
  and (select (e->'cobranca'->>'qtd')::int from jsonb_array_elements(vr('ql2')->'itens') e where e->>'id' = vag('q1')::text) = 1
  and ag_wa_nome_tipo('cobranca_comanda') = 'Cobrança de comanda', jsonb_build_array(vr('qe'), vr('ql2')));
insert into vc_r values ('qw1', tt('wa_ag_cancelar', jsonb_build_object('id', (vr('qe')->>'id')::bigint, 'agendamento_id', vag('q2'))));
insert into vc_r values ('qw2', tt('wa_ag_cancelar', jsonb_build_object('id', (vr('qe')->>'id')::bigint, 'agendamento_id', vag('q1'))));
insert into vc_r values ('qw3', tt('wa_ag_cancelar', jsonb_build_object('id', (vr('qe')->>'id')::bigint, 'agendamento_id', vag('q1'))));
insert into vc_r values ('qw4', tt('wa_ag_cancelar', jsonb_build_object('id', 'abc', 'agendamento_id', vag('q1'))));
select chk('comanda: o "x" cancela a mensagem que ainda não saiu (de outro horário ou já cancelada: não)',
  vmot('qw1') = 'ja_saiu' and vok('qw2') and vmot('qw3') = 'ja_saiu' and vmot('qw4') = 'ja_saiu'
  and (select status = 'cancelado' and motivo = 'cancelada na comanda' from ag_wa_saida where id = (vr('qe')->>'id')::bigint),
  jsonb_build_array(vr('qw1'), vr('qw2'), vr('qw3'), vr('qw4')));
update ag_wa_config set ligado = false where barbearia_id = vb();
insert into vc_r values ('qe2', tt('receber_enviar', jsonb_build_object('id', vag('q1'), 'texto', 'Oi Gui!')));
update ag_wa_config set ligado = true where barbearia_id = vb();
insert into vc_r values ('qe3', tt('receber_enviar', jsonb_build_object('id', vag('q1'), 'texto', 'Oi')));
insert into vc_r values ('qe4', tt('receber_enviar', jsonb_build_object('id', vag('k2'), 'texto', 'Oi Ana!')));
insert into vc_r values ('qe5', tt('receber_enviar', jsonb_build_object('id', vag('q1'), 'texto', 'Oi Gui!', 'telefone', '123')));
select chk('a receber: sem WhatsApp ligado, texto curto, comanda sem nada a receber ou telefone errado: não manda',
  vmot('qe2') = 'whatsapp_off' and vmot('qe3') = 'texto' and vmot('qe4') = 'nada_a_receber' and vmot('qe5') = 'telefone_invalido',
  jsonb_build_array(vr('qe2'), vr('qe3'), vr('qe4'), vr('qe5')));
-- "Recebi" em parte e o resto pelo link (baixa sozinha)
insert into vc_r values ('qb1', tt('receber_baixa', jsonb_build_object('id', vag('q1'), 'forma_id', vforma('Dinheiro'), 'valor', 5)));
insert into vc_r values ('qb2', tt('receber_baixa', jsonb_build_object('id', vag('q1'), 'forma_id', vforma('Dinheiro'), 'valor', 999)));
select chk('a receber: "Recebi" em parte entra no caixa de hoje; mais do que falta, não',
  vok('qb1') and (vrow('q1')).a_receber = vtotal('q1') - 5 and vmot('qb2') = 'valor'
  and exists(select 1 from ag_pagamentos where agendamento_id = vag('q1') and data = ag_hoje() and valor = 5 and checkout_id is null),
  jsonb_build_array(vr('qb1'), vr('qb2')));
-- (os testes anteriores já fizeram muitos links pelo site nesta mesma hora: o limite por hora não é o que se testa aqui)
update ag_checkouts set criado_em = criado_em - interval '2 hours' where barbearia_id = vb() and origem = 'site';
insert into vc_r values ('ql3', vlink(vag('q1'), true));
insert into vc_r values ('qp', vpago((vr('ql3')->>'id')::uuid, ((vtotal('q1') - 5) * 100)::int, 'tx-vc-q1'));
select chk('a receber: o link é do valor exato que falta (também pelo site); pago, dá baixa sozinho e avisa o painel',
  vok('ql3') and (vr('ql3')->>'valor')::numeric = vtotal('q1') - 5 and vok('qp') and (vrow('q1')).a_receber = 0
  and (select count(*) from ag_pagamentos where agendamento_id = vag('q1') and checkout_id is not null
         and valor = vtotal('q1') - 5) = 1
  and exists(select 1 from ag_notificacoes where tipo = 'pagamento' and ref_id = (vr('ql3')->>'id')::uuid
              and titulo = 'Comanda a receber paga'),
  jsonb_build_array(vr('ql3'), vr('qp')));
insert into vc_r values ('ql4', vlink(vag('q1'), true));
select chk('a receber: depois de pago, não tem mais link', not vok('ql4'), vr('ql4'));
-- não vai pagar; desfazer zera o a receber
insert into vc_r values ('qb3', tt('receber_baixa', jsonb_build_object('id', vag('q2'), 'perdoar', true)));
select chk('a receber: "não vai pagar" zera e anota na comanda',
  vok('qb3') and (vrow('q2')).a_receber = 0 and (vrow('q2')).obs like '%Não pagou R$ %', vr('qb3'));
insert into vc_r values ('q3', vmarca('Gustavo', vdia(5), '10:45', 'Corte de cabelo', 'Ivo Desfaz', '11900000518'));
insert into vc_r values ('q3f', vfecha('q3', '{"a_receber":true}'));
insert into vc_r values ('q3d', tt('desfazer', jsonb_build_object('id', vag('q3'))));
select chk('a receber: desfazer a comanda volta o horário e tira o a receber',
  vok('q3f') and vok('q3d') and (vrow('q3')).status = 'confirmado' and (vrow('q3')).a_receber = 0, vr('q3d'));
-- a área do cliente mostra o que está em aberto
insert into vc_r values ('q4', vmarca('Gustavo', vdia(5), '13:30', 'Corte de cabelo', 'Juca Aberto', '11900000519'));
insert into vc_r values ('q4f', vfecha('q4', '{"a_receber":true}'));
insert into vc_tok values ('juca', vsessao('11900000519'));
insert into vc_r values ('q4d', ag_cli_dados(vb(), vtk('juca'))::jsonb);
select chk('a receber: a área do cliente mostra a comanda em aberto e se dá para pagar online',
  vok('q4f') and (vr('q4d')->'a_receber'->0->>'id') = vag('q4')::text
  and (vr('q4d')->'a_receber'->0->>'valor')::numeric = vtotal('q4') and (vr('q4d')->>'pagar_online')::boolean,
  vr('q4d'));

-- ---------------------------------------------------------------- 7) Pix das comandas a receber (configurações)
insert into vc_r values ('x1', tt('config_salvar', '{"receber_pix_tipo":"cpf","receber_pix_chave":"123.456.789-09","receber_pix_nome":"Barbearia Teste Nome Bem Comprido","receber_pix_cidade":"Cidade Muito Comprida","receber_mandar":"os_dois","receber_texto":"Oi {nome}"}'));
select chk('pix: guarda a chave só com números, o nome até 25 letras e a cidade até 15',
  vok('x1') and (select receber_pix_chave = '12345678909' and receber_pix_tipo = 'cpf' and length(receber_pix_nome) = 25
                   and length(receber_pix_cidade) = 15 and receber_mandar = 'os_dois' and receber_texto = 'Oi {nome}'
                   from ag_config where barbearia_id = vb()), vr('x1'));
insert into vc_r values ('x2', tt('config_salvar', '{"receber_pix_tipo":"celular","receber_pix_chave":"(35) 99999-0000"}'));
insert into vc_r values ('x2c', to_jsonb((select receber_pix_chave from ag_config where barbearia_id = vb())));
insert into vc_r values ('x3', tt('config_salvar', '{"receber_pix_tipo":"email","receber_pix_chave":" Loja@Exemplo.COM "}'));
insert into vc_r values ('x3c', to_jsonb((select receber_pix_chave from ag_config where barbearia_id = vb())));
insert into vc_r values ('x4', tt('config_salvar', '{"receber_pix_tipo":"aleatoria","receber_pix_chave":"123E4567-E89B-12D3-A456-426614174000"}'));
insert into vc_r values ('x4c', to_jsonb((select receber_pix_chave from ag_config where barbearia_id = vb())));
select chk('pix: celular com +55, e-mail e chave aleatória em minúsculas',
  vok('x2') and vr('x2c') #>> '{}' = '+5535999990000' and vok('x3') and vr('x3c') #>> '{}' = 'loja@exemplo.com'
  and vok('x4') and vr('x4c') #>> '{}' = '123e4567-e89b-12d3-a456-426614174000',
  jsonb_build_array(vr('x2c'), vr('x3c'), vr('x4c')));
insert into vc_r values ('x5', tt('config_salvar', '{"receber_pix_tipo":"cpf","receber_pix_chave":"123"}'));
insert into vc_r values ('x6', tt('config_salvar', '{"receber_pix_tipo":"banco","receber_pix_chave":"123"}'));
insert into vc_r values ('x7', tt('config_salvar', '{"receber_pix_tipo":"cpf"}'));
insert into vc_r values ('x8', tt('config_salvar', '{"receber_mandar":"carta"}'));
insert into vc_r values ('x9', tt('config_salvar', '{"receber_pix_tipo":"email","receber_pix_chave":""}'));
select chk('pix: recusa chave que não bate com o tipo, tipo desconhecido e jeito de mandar errado; chave vazia apaga',
  vmot('x5') = 'pix_chave' and vmot('x6') = 'pix_tipo' and vmot('x7') = 'pix_chave' and vmot('x8') = 'receber_mandar'
  and vok('x9') and (select receber_pix_chave is null and receber_pix_tipo = 'email' from ag_config where barbearia_id = vb()),
  jsonb_build_array(vr('x5'), vr('x6'), vr('x7'), vr('x8'), vr('x9')));

-- ---------------------------------------------------------------- 8) equipe: quem pode o quê
insert into vc_r values ('e0', tt('profissional_salvar', jsonb_build_object(
  'barbeiro', jsonb_build_object('nome', 'Lu Equipe', 'apelido', 'Lu Equipe', 'telefone', '(11) 90000-0520', 'ativo', true, 'site', false),
  'horarios', (select jsonb_agg(jsonb_build_object('dow', d, 'inicio', '09:00', 'fim', '18:00')) from generate_series(1, 6) d),
  'acesso', jsonb_build_object('ligado', true, 'senha', 'tesoura5',
     'perms', jsonb_build_object('agendar', true, 'bloquear', true, 'finalizar', true, 'remarcar', true,
                                 'agenda_todos', false, 'caixa', false, 'clube', false, 'clientes', false, 'config', false)))));
insert into vc_tok values ('lu', te_entrar('11900000520', 'tesoura5')->>'token');
select chk('equipe: preparo (a Lu vê só a própria agenda)', vok('e0') and vtk('lu') is not null, vr('e0'));
insert into vc_r values ('e1', te(vtk('lu'), 'vaga_salvar', jsonb_build_object('barbeiro_id', vbarb('Gustavo'), 'data', vdia(5),
  'inicio', '19:00', 'fim', '20:00')));
insert into vc_r values ('e2', te(vtk('lu'), 'vaga_salvar', jsonb_build_object('barbeiro_id', vbarb('Lu Equipe'), 'data', vdia(5),
  'inicio', '18:00', 'fim', '19:00')));
insert into vc_r values ('e3', te(vtk('lu'), 'vaga_apagar', jsonb_build_object('id', vr('v2')->>'id')));
insert into vc_r values ('e4', te(vtk('lu'), 'vagas', jsonb_build_object('barbeiro_id', vbarb('Gustavo'))));
insert into vc_r values ('e5', te(vtk('lu'), 'vagas', jsonb_build_object('barbeiro_id', vbarb('Lu Equipe'))));
insert into vc_r values ('e6', te(vtk('lu'), 'dia', jsonb_build_object('data', vdia())));
select chk('equipe: a Lu cria e vê só as vagas dela; a agenda do dia não traz as vagas dos colegas',
  vmot('e1') = 'permissao' and vok('e2') and vmot('e3') = 'permissao' and vmot('e4') = 'permissao' and vok('e5')
  and jsonb_array_length(vr('e5')->'itens') = 1 and jsonb_array_length(vr('e6')->'vagas') = 0
  and jsonb_array_length(tt('dia', jsonb_build_object('data', vdia()))->'vagas') >= 1,
  jsonb_build_array(vr('e1'), vr('e2'), vr('e3'), vr('e4'), vr('e5')));
insert into vc_r values ('e7', te(vtk('lu'), 'receber_lista'));
insert into vc_r values ('e8', te(vtk('lu'), 'receber_lista', jsonb_build_object('barbeiro_id', vbarb('Lu Equipe'))));
insert into vc_r values ('e9', te(vtk('lu'), 'receber_baixa', jsonb_build_object('id', vag('q4'), 'perdoar', true)));
insert into vc_r values ('e10', te(vtk('lu'), 'wa_ag_cancelar', jsonb_build_object('id', 1, 'agendamento_id', vag('q4'))));
insert into vc_r values ('e11', te(vtk('lu'), 'creditos'));
insert into vc_r values ('e12', te(vtk('lu'), 'credito_reembolsar', jsonb_build_object('id', (vcred(vag('k7'))).id)));
insert into vc_r values ('e13', te(vtk('lu'), 'assinante_fones_salvar', jsonb_build_object('chave', ag_chave('11900000506'), 'fones', '[]'::jsonb)));
insert into vc_r values ('e14', te(vtk('lu'), 'agendar', jsonb_build_object('data', vdia(5), 'inicio', '09:00',
  'servicos', jsonb_build_array(jsonb_build_object('servico_id', vserv('Corte de cabelo'))),
  'cliente_nome', 'Sem Profissional', 'cliente_telefone', '11900000521')));
select chk('equipe: a Lu não vê o a receber dos colegas, não mexe na comanda de outro, não vê crédito, não reembolsa, não mexe no clube',
  vmot('e7') = 'permissao' and vok('e8') and vmot('e9') = 'permissao' and vmot('e10') = 'permissao'
  and vmot('e11') = 'permissao' and vmot('e12') = 'permissao' and vmot('e13') = 'permissao'
  and (vrow('q4')).a_receber > 0,
  jsonb_build_array(vr('e7'), vr('e8'), vr('e9'), vr('e10'), vr('e11'), vr('e12'), vr('e13')));
select chk('equipe: pedido sem profissional de quem só vê a própria agenda é recusado (permissão nula conta como não)',
  vmot('e14') = 'permissao', vr('e14'));

-- ---------------------------------------------------------------- 9) segurança
select chk('segurança: o site (anon) não chama as ações novas nem as contas por dentro',
  not has_function_privilege('anon', 'ag_x_vaga_salvar(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_x_receber_enviar(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_x_credito_reembolsar(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_x_assinante_fones_salvar(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_x_wa_ag_cancelar(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_cred_gerar(uuid)', 'execute')
  and not has_function_privilege('anon', 'ag_cred_aplicar(uuid,uuid,numeric)', 'execute')
  and not has_function_privilege('anon', 'ag_titular(uuid,text)', 'execute')
  and not has_function_privilege('anon', 'ag_janelas(uuid,uuid,date,text)', 'execute')
  and not has_function_privilege('anon', 'ag_pix_chave_ok(text,text)', 'execute')
  and not has_function_privilege('authenticated', 'ag_x_receber_baixa(uuid,jsonb)', 'execute'));
select chk('segurança: o site chama ag_horarios_site; as tabelas novas ficam fechadas',
  has_function_privilege('anon', 'ag_horarios_site(uuid,uuid,date,integer,boolean)', 'execute')
  and has_function_privilege('anon', 'ag_horarios_livres(uuid,uuid,date,integer)', 'execute')
  and not has_table_privilege('anon', 'ag_vagas', 'select') and not has_table_privilege('anon', 'ag_creditos', 'select')
  and not has_table_privilege('anon', 'ag_assinante_fones', 'select')
  and not has_table_privilege('authenticated', 'ag_credito_usos', 'select'));

-- ---------------------------------------------------------------- limpeza do que este teste mudou na configuração
update ag_config set clube_limite_por = 'pessoa', receber_pix_tipo = null, receber_pix_chave = null, receber_pix_nome = null,
       receber_pix_cidade = null, receber_texto = null, receber_mandar = 'link'
 where barbearia_id = vb();

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
