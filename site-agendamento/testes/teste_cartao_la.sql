\set QUIET on
-- ===== 068: quem tem cartão cadastrado no Agenda Serviço não recebe aviso de vencimento. Tudo inventado. Usa tt e chk. =====
truncate res;
create or replace function clb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create temp table clr(k text primary key, v jsonb);
create or replace function cl(p text) returns jsonb language sql as $$ select v from clr where k = p $$;
insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, plano, valor, dia_vencimento, desde, status, recorrencia, cobranca)
select clb(), n, t, ag_chave(t), 'Cl Plano', 80, extract(day from ag_hoje() + 3)::int, (ag_hoje() + 3 - interval '1 month')::date, 'ativo', 'mensal', 'manual'
  from (values ('Cl Cartão', '11970690001'), ('Cl Pix', '11970690002')) x(n, t);
select chk('068 ninguém começa marcado', (select count(*) = 0 from ag_assinantes where cartao_la));
-- devolve quem receberia hoje, no WhatsApp e no app, e desfaz tudo
create or replace function clver(p_pula boolean) returns jsonb language plpgsql as $$
declare v jsonb; x jsonb;
begin
  begin
    insert into ag_wa_config(barbearia_id) values (clb()) on conflict (barbearia_id) do nothing;
    update ag_wa_config set ligado = true, modo_teste = false, cobranca_antes = 3, cobranca_no_dia = true, cobranca_depois = 3, cobranca_hora = '00:00',
      cobranca_rodou = null, janela_ini = '08:00', janela_fim = '20:00', cobranca_pula_cartao = p_pula where barbearia_id = clb();
    update ag_app_config set modo = 'todos', avisar_mensalidade = true, mens_antes = 3, mens_no_dia = true, mens_depois = 3, mens_hora = '00:00', mens_rodou = null where barbearia_id = clb();
    insert into ag_app_inscricoes(barbearia_id, chave, endpoint, p256dh, auth) select clb(), ag_chave(t), 'https://exemplo.test/' || t, 'x', 'x' from unnest(array['11970690001', '11970690002']) t;
    perform ag_wa_cobrancas(clb()); x := ag_app_tick();
    v := jsonb_build_object('wa', (select coalesce(jsonb_agg(distinct nome order by nome), '[]') from ag_wa_saida where tipo = 'cobranca_antes' and nome like 'Cl %'),
      'app', (select coalesce(jsonb_agg(distinct right(f.chave, 4) order by right(f.chave, 4)), '[]') from ag_app_fila f where f.tipo = 'mens_antes' and f.chave in (ag_chave('11970690001'), ag_chave('11970690002'))));
    raise exception 'cl_r:%', v::text;
  exception when raise_exception then
    if sqlerrm like 'cl\_r:%' then return substr(sqlerrm, 6)::jsonb; end if; raise;
  end;
end $$;
insert into clr select 'antes', clver(true);
select chk('068 sem a marca, os dois recebem o lembrete (WhatsApp e app)', cl('antes') = '{"wa":["Cl Cartão","Cl Pix"],"app":["0001","0002"]}', cl('antes'));
insert into clr select 'm', tt('assinante_cartao', '{"chave":"1170690001","tem":true}');
insert into clr select 'mx', tt('assinante_cartao', '{"chave":"1170690001","tem":"sim"}');
insert into clr select 'mn', tt('assinante_cartao', '{"chave":"1199999999","tem":true}');
select chk('068 marcar na ficha; dado errado ou quem não existe é recusado', (cl('m')->>'ok')::boolean and (cl('m')->>'tem')::boolean and cl('mx')->>'motivo' = 'dados' and cl('mn')->>'motivo' = 'assinante', jsonb_build_array(cl('m'), cl('mx'), cl('mn')));
insert into clr select 'com', clver(true);
insert into clr select 'off', clver(false);
select chk('068 quem tem cartão não recebe; o outro continua recebendo', cl('com') = '{"wa":["Cl Pix"],"app":["0002"]}', cl('com'));
select chk('068 com a regra desligada, volta a receber', cl('off') = cl('antes'), cl('off'));
select chk('068 a ficha, a lista e o filtro mostram a marca', (tt('assinante', '{"chave":"1170690001"}')->'assinante'->>'cartao_la')::boolean
  and (tt('assinantes', '{"status":"cartao_la"}')->'resumo'->>'cartao_la')::int = 1 and jsonb_array_length(tt('assinantes', '{"status":"cartao_la"}')->'itens') = 1
  and not (tt('assinantes', '{"busca":"Cl Pix"}')->'itens'->0->>'cartao_la')::boolean, tt('assinantes', '{"status":"cartao_la"}')->'resumo');
select chk('068 a mensalidade continua na lista, com o mesmo vencimento', (select count(*) = 1 from ag_cob_ciclos(clb(), ag_hoje() + 3, ag_hoje() + 3, ag_chave('11970690001')) c where c.status = 'aberta'));
-- vencendo hoje: só o outro; vencida há 3 dias: os dois recebem a cobrança de atraso
create or replace function clvenc(p_dias int) returns jsonb language plpgsql as $$
declare v jsonb; x jsonb;
begin
  begin
    insert into ag_cobrancas(barbearia_id, assinante_chave, tipo, competencia, vencimento, valor, status)
    select clb(), c, 'mensalidade', ag_mes(ag_hoje() + 3), ag_hoje() + p_dias, 80, 'aberta' from unnest(array[ag_chave('11970690001'), ag_chave('11970690002')]) c;
    insert into ag_wa_config(barbearia_id) values (clb()) on conflict (barbearia_id) do nothing;
    update ag_wa_config set ligado = true, modo_teste = false, cobranca_antes = 3, cobranca_no_dia = true, cobranca_depois = 3, cobranca_hora = '00:00',
      cobranca_rodou = null, janela_ini = '08:00', janela_fim = '20:00', cobranca_pula_cartao = true where barbearia_id = clb();
    update ag_app_config set modo = 'todos', avisar_mensalidade = true, mens_antes = 3, mens_no_dia = true, mens_depois = 3, mens_hora = '00:00', mens_rodou = null where barbearia_id = clb();
    insert into ag_app_inscricoes(barbearia_id, chave, endpoint, p256dh, auth) select clb(), ag_chave(t), 'https://exemplo.test/' || t, 'x', 'x' from unnest(array['11970690001', '11970690002']) t;
    perform ag_wa_cobrancas(clb()); x := ag_app_tick();
    v := jsonb_build_object('wa', (select coalesce(jsonb_agg(tipo || ' ' || nome order by nome), '[]') from ag_wa_saida where tipo like 'cobranca%' and nome like 'Cl %'),
      'app', (select coalesce(jsonb_agg(f.tipo || ' ' || right(f.chave, 4) order by f.chave), '[]') from ag_app_fila f where f.tipo like 'mens%' and f.chave in (ag_chave('11970690001'), ag_chave('11970690002'))));
    raise exception 'cl_r:%', v::text;
  exception when raise_exception then
    if sqlerrm like 'cl\_r:%' then return substr(sqlerrm, 6)::jsonb; end if; raise;
  end;
end $$;
insert into clr select 'hoje', clvenc(0);
insert into clr select 'atr', clvenc(-3);
select chk('068 no dia do vencimento, quem tem cartão também não recebe', cl('hoje') = '{"wa":["cobranca_dia Cl Pix"],"app":["mens_dia 0002"]}', cl('hoje'));
select chk('068 atrasou: quem tem cartão recebe a cobrança como os outros', cl('atr') = '{"wa":["cobranca_atraso Cl Cartão","cobranca_atraso Cl Pix"],"app":["mens_atraso 0001","mens_atraso 0002"]}', cl('atr'));
-- Clube › Mensagens
create temp table clw as select * from ag_wa_config where barbearia_id = clb();
insert into clr select 'c0', tt('clube_msgs', '{}');
insert into clr select 'e1', tt('clube_msgs_salvar', '{"cobranca_pula_cartao":"x"}');
insert into clr select 'e2', tt('clube_msgs_salvar', '{"cobranca_pula_cartao":false,"cobranca_hora":"99:00"}');
insert into clr select 'c1', tt('clube_msgs', '{}');
insert into clr select 's1', tt('clube_msgs_salvar', '{"cobranca_pula_cartao":false}');
insert into clr select 'c2', tt('clube_msgs', '{}');
insert into clr select 's2', tt('clube_msgs_salvar', jsonb_build_object('cobranca_antes', (cl('c0')->'config'->>'cobranca_antes')::int));
insert into clr select 'c3', tt('clube_msgs', '{}');
select chk('068 opção em Mensagens: ligada de fábrica, conta os marcados, valor errado não grava nada',
  (cl('c0')->'config'->>'cobranca_pula_cartao')::boolean and (cl('c0')->'assinantes'->>'cartao_la')::int = 1 and cl('e1')->>'motivo' = 'cobranca_pula_cartao' and not (cl('e2')->>'ok')::boolean
  and cl('c1')->'config' = cl('c0')->'config', jsonb_build_array(cl('c0')->'config', cl('e1'), cl('e2')));
select chk('068 opção em Mensagens: desliga sozinha, sem mexer no resto, e fica como está quando não vem',
  (cl('s1')->>'ok')::boolean and cl('c2')->'config' = (cl('c0')->'config') || '{"cobranca_pula_cartao":false}' and cl('c3')->'config' = cl('c2')->'config', jsonb_build_array(cl('c2')->'config', cl('c3')->'config'));
update ag_wa_config c set cobranca_pula_cartao = true, textos = w.textos, atualizado_em = w.atualizado_em from clw w where c.barbearia_id = w.barbearia_id;
-- editar o contrato não perde a marca; sair e voltar começa sem ela
insert into clr select 'ed', tt('assinante_salvar', '{"chave":"1170690001","nome":"Cl Cartão","telefone":"11970690001","valor":"80","cobranca":"manual","status":"ativo"}');
select chk('068 editar o contrato mantém a marca', (cl('ed')->>'ok')::boolean and (select cartao_la from ag_assinantes where nome = 'Cl Cartão'), cl('ed'));
update ag_assinantes set excluido = true where nome = 'Cl Cartão'; update ag_assinantes set excluido = false where nome = 'Cl Cartão';
select chk('068 quem sai e volta começa sem a marca', (select not cartao_la from ag_assinantes where nome = 'Cl Cartão'));
select tt('usuario_salvar', '{"nome":"Cl Equipe","login":"clequipe","senha":"abc12345","perms":{"agenda_todos":true}}') \g /dev/null
select chk('068 quem não cuida do clube não marca; de fora ninguém chama', ag_adm(clb(), ag_painel_entrar(clb(), 'clequipe', 'abc12345', 'x')->>'token', 'assinante_cartao', '{"chave":"1170690001","tem":true}')->>'motivo' = 'permissao'
  and not has_function_privilege('anon', 'ag_x_assinante_cartao(uuid, jsonb)', 'execute') and not has_function_privilege('anon', 'ag_cob_pula_cartao(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'ag_wa_cobrancas(uuid)', 'execute') and not has_function_privilege('anon', 'ag_app_tick()', 'execute'));
delete from ag_cobrancas where assinante_chave in (ag_chave('11970690001'), ag_chave('11970690002'));
delete from ag_clientes where chave in (ag_chave('11970690001'), ag_chave('11970690002'));
delete from ag_assinantes where nome like 'Cl %'; delete from ag_usuarios where login = 'clequipe';
select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
