\set QUIET on
-- ===== Encerrar o plano tira o contrato da lista (044) =====
-- Roda depois de teste_vendas_historico.sql, com a 044 aplicada logo antes.
-- Assinantes de mentira 35999990587 a 35999990599. As datas são contadas a partir de hoje, então o teste vale
-- em qualquer dia. Nada sai daqui (nenhum aviso é esperado).
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table eer(k text primary key, v jsonb);
create or replace function eeb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function eev(p text) returns jsonb language sql as $$ select v from eer where k = p $$;
create or replace function eeok(k text) returns boolean language sql as $$ select coalesce((eev(k)->>'ok')::boolean, false) $$;
create or replace function eetel(n int) returns text language sql as $$ select '359999905' || (87 + n)::text $$;
create or replace function eech(n int) returns text language sql as $$ select ag_chave(eetel(n)) $$;
create or replace function eepl() returns uuid language sql as
$$ select id from ag_planos where barbearia_id = eeb() and ativo and preco > 0 order by preco, nome limit 1 $$;
create or replace function eea(n int) returns ag_assinantes language sql as
$$ select * from ag_assinantes where barbearia_id = eeb() and telefone_chave = eech(n) $$;
-- cobranças do assinante n por situação, de 400 dias atrás até 62 dias à frente: {"vencida": 3, "aberta": 2}
create or replace function eec(n int) returns jsonb language sql as
$$ select coalesce(jsonb_object_agg(q.status, q.n), '{}'::jsonb)
     from (select c.status, count(*) n from ag_cob_ciclos(eeb(), ag_hoje() - 400, ag_hoje() + 62, eech(n)) c group by c.status) q $$;
create or replace function een(n int, st text) returns int language sql as $$ select coalesce((eec(n)->>st)::int, 0) $$;
-- cadastra (novo) ou salva o assinante n; p_st = situação
create or replace function eesalva(n int, p_desde date, p_st text default 'ativo', p_novo boolean default false) returns jsonb language sql as
$$ select tt('assinante_salvar', jsonb_strip_nulls(jsonb_build_object('novo', case when p_novo then true end,
     'chave', case when not p_novo then eech(n) end, 'nome', 'Encerrar Teste ' || n, 'telefone', eetel(n), 'plano_id', eepl(),
     'cobranca', 'manual', 'desde', p_desde, 'recorrencia', 'mensal', 'status', p_st))) $$;
-- o assinante n na lista do painel
create or replace function eeitem(n int, p_status text default null) returns jsonb language sql as
$$ select x from jsonb_array_elements(tt('assinantes', jsonb_strip_nulls(jsonb_build_object('status', p_status)))->'itens') x
    where x->>'chave' = eech(n) $$;
-- paga a mensalidade do assinante n do mês de p_dia
create or replace function eepaga(n int, p_dia date) returns jsonb language sql as
$$ select tt('cobranca_pagar', jsonb_build_object('chave', eech(n), 'competencia', ag_mes(p_dia)::text, 'data', ag_hoje()::text, 'forma_nome', 'Pix')) $$;
-- panorama do clube no mês de hoje e no mês passado
create or replace function eepan(p_mes date) returns jsonb language sql as
$$ select x from jsonb_array_elements(tt('clube_resumo', '{}')->'panorama') x where (x->>'mes')::date = ag_mes(p_mes) $$;
-- cobranças recebidas (quantidade) com vencimento entre 400 dias atrás e hoje, e o total dos recebimentos
create or replace function eereceb() returns jsonb language sql as
$$ select jsonb_build_object(
     'cob', (tt('clube_resumo', jsonb_build_object('de', (ag_hoje() - 400)::text, 'ate', ag_hoje()::text))->'cobrancas'->'recebidos'),
     'rec', (tt('clube_receb', jsonb_build_object('de', (ag_hoje() - 400)::text, 'ate', ag_hoje()::text))->'total'),
     'pool', ag_clube_pool(eeb(), ag_hoje() - 400, ag_hoje())->'registrado') $$;
create or replace function eeperm(p_perms jsonb, p_acao text) returns boolean language sql as
$$ select coalesce(ag_adm_permite(eeb(), jsonb_build_object('papel', 'equipe', 'perms', p_perms), p_acao, '{}'::jsonb), false) $$;
-- o site reconhece o número como do clube?
create or replace function eeclube(n int) returns boolean language sql as
$$ select coalesce((ag_reconhecer(eeb(), eetel(n))::jsonb->>'assinante')::boolean, false) $$;

create temp table eecfg0 as select atraso_carencia, clube_encerrar_exclui from ag_config where barbearia_id = eeb();
update ag_config set atraso_carencia = 0 where barbearia_id = eeb();
create temp table eeenc0 as select count(*) n from ag_assinantes where barbearia_id = eeb() and not excluido and status = 'cancelado';

-- ---------------------------------------------------------------- 0. como a migração deixa
select chk('a 044 criou a opção (ligada) e a marca de quem saiu; ninguém saiu sozinho',
  (select clube_encerrar_exclui from eecfg0)
  and exists(select 1 from information_schema.columns where table_name = 'ag_assinantes' and column_name = 'saiu_em')
  and not exists(select 1 from ag_assinantes where saiu_em is not null) and eepl() is not null
  and (tt('dados')->'config'->>'clube_encerrar_exclui')::boolean, tt('dados')->'config'->'clube_encerrar_exclui');

-- ---------------------------------------------------------------- 1. encerrar tira da lista; o que foi pago continua
insert into eer values ('a0', eesalva(0, ag_hoje() - 70, 'ativo', true));
insert into eer values ('a0p', eepaga(0, ag_hoje() - 70));
insert into ag_assinante_fones(barbearia_id, assinante_id, nome, telefone, telefone_chave)
  values (eeb(), (eea(0)).id, 'Filho Teste', eetel(12), eech(12));
insert into eer values ('a0r', eereceb()), ('a0m', eepan(ag_hoje())), ('a0m1', eepan((ag_mes(ag_hoje()) - 1)));
select chk('antes: contrato de 70 dias com a 1ª paga, o resto vencido, em atraso, na lista e reconhecido no site',
  eeok('a0') and eeok('a0p') and een(0, 'paga') = 1 and een(0, 'vencida') >= 1 and ag_atraso(eeb(), eech(0)) is not null
  and eeitem(0) is not null and eeclube(0) and eeclube(12), jsonb_build_object('c', eec(0), 'r', eev('a0'), 'p', eev('a0p')));

insert into eer values ('a1', eesalva(0, null, 'cancelado'));
select chk('encerrar: responde que saiu; o contrato fica excluído, encerrado hoje e marcado como saída de hoje',
  eeok('a1') and (eev('a1')->>'saiu')::boolean and (eea(0)).excluido and (eea(0)).status = 'cancelado'
  and (eea(0)).cancelado_em = ag_hoje() and (eea(0)).saiu_em = ag_hoje(), jsonb_build_object('r', eev('a1'), 'a', to_jsonb(eea(0)) - 'nome' - 'telefone'));
select chk('some da lista (em todos os filtros), da ficha e não entra na conta de encerrados da lista',
  eeitem(0) is null and eeitem(0, 'cancelado') is null and eeitem(0, 'ativo') is null
  and not coalesce((tt('assinante', jsonb_build_object('chave', eech(0)))->>'ok')::boolean, false)
  and (tt('assinantes', '{}')->'resumo'->>'cancelados')::int = (select n from eeenc0), tt('assinantes', '{}')->'resumo');
select chk('some o que estava em aberto ou vencido e o atraso; o outro telefone do plano sai junto; o site não reconhece mais',
  een(0, 'vencida') = 0 and een(0, 'aberta') = 0 and ag_atraso(eeb(), eech(0)) is null
  and not exists(select 1 from ag_assinante_fones where barbearia_id = eeb() and telefone_chave = eech(12))
  and not eeclube(0) and not eeclube(12), eec(0));
select chk('o que ele pagou continua: cobrança recebida, recebimento e valor do clube iguais a antes',
  een(0, 'paga') = 1 and eereceb() = eev('a0r')
  and exists(select 1 from jsonb_array_elements(tt('cobrancas', jsonb_build_object('de', (ag_hoje() - 400)::text, 'ate', ag_hoje()::text))->'itens') x
              where x->>'chave' = eech(0) and x->>'status' = 'paga'),
  jsonb_build_object('antes', eev('a0r'), 'depois', eereceb()));
select chk('panorama: conta como encerrado no mês de hoje e continua ativo no mês passado',
  (eepan(ag_hoje())->>'encerrados')::int = (eev('a0m')->>'encerrados')::int + 1
  and (eepan((ag_mes(ag_hoje()) - 1))->>'ativos') is not distinct from (eev('a0m1')->>'ativos'),
  jsonb_build_object('antes', eev('a0m'), 'depois', eepan(ag_hoje()), 'm1a', eev('a0m1'), 'm1d', eepan((ag_mes(ag_hoje()) - 1))));

-- ---------------------------------------------------------------- 2. voltou: contrato novo, do zero
insert into eer values ('b0', eesalva(0, null, 'ativo', true));
select chk('cadastrar de novo o mesmo número: contrato novo, de hoje, sem marca de saída e sem herdar atraso',
  eeok('b0') and not (eea(0)).excluido and (eea(0)).status = 'ativo' and (eea(0)).saiu_em is null
  and (eea(0)).cancelado_em is null and (eea(0)).desde = ag_hoje() and not (eea(0)).importado
  and een(0, 'vencida') = 0 and ag_atraso(eeb(), eech(0)) is null and eeitem(0, 'ativo') is not null and eeclube(0),
  jsonb_build_object('r', eev('b0'), 'c', eec(0), 'a', to_jsonb(eea(0)) - 'nome' - 'telefone'));
select chk('a 1ª mensalidade do contrato novo vence hoje e a paga do contrato antigo continua no histórico',
  exists(select 1 from ag_cob_ciclos(eeb(), ag_hoje(), ag_hoje(), eech(0)) c
          where c.tipo = 'mensalidade' and c.status = 'aberta' and c.competencia = ag_mes(ag_hoje()))
  and een(0, 'paga') = 1, eec(0));

-- ---------------------------------------------------------------- 3. saiu e voltou no mesmo mês em que já tinha pago
insert into eer values ('c0', eesalva(1, ag_hoje(), 'ativo', true));
insert into eer values ('c0p', eepaga(1, ag_hoje()));
insert into eer values ('c1', eesalva(1, null, 'cancelado'));
insert into eer values ('c2', eesalva(1, null, 'ativo', true));
select chk('voltou no mês que já tinha pago: a paga antiga vira recebimento avulso e o contrato novo tem a sua 1ª mensalidade',
  eeok('c0') and eeok('c0p') and (eev('c1')->>'saiu')::boolean and eeok('c2')
  and (select count(*) from ag_cobrancas c where c.barbearia_id = eeb() and c.assinante_chave = eech(1)
        and c.status = 'paga' and c.tipo = 'avulsa' and c.descricao like '%contrato anterior%') = 1
  and exists(select 1 from ag_cob_ciclos(eeb(), ag_hoje(), ag_hoje(), eech(1)) c
              where c.tipo = 'mensalidade' and c.status = 'aberta' and c.competencia = ag_mes(ag_hoje()) and c.id is null),
  jsonb_build_object('c', eec(1), 'r', eev('c2')));
insert into eer values ('c3', eepaga(1, ag_hoje()));
select chk('a 1ª mensalidade do contrato novo recebe baixa: ficam dois recebimentos dele',
  eeok('c3') and (select count(*) from ag_clube_receb r where r.barbearia_id = eeb() and r.assinante_chave = eech(1)) = 2
  and een(1, 'paga') = 2, jsonb_build_object('r', eev('c3'), 'c', eec(1)));

-- ---------------------------------------------------------------- 4. cancelar a cobrança e encerrar o plano
insert into eer values ('d0', eesalva(2, ag_hoje() - 40, 'ativo', true));
insert into eer values ('d1', tt('cobranca_cancelar', jsonb_build_object('chave', eech(2), 'competencia', ag_mes(ag_hoje() - 40)::text, 'encerrar', true)));
select chk('cancelar a cobrança e encerrar: encerra, tira da lista e não sobra nada em aberto',
  eeok('d0') and eeok('d1') and (eev('d1')->>'encerrado')::boolean and (eev('d1')->>'saiu')::boolean
  and (eea(2)).excluido and (eea(2)).saiu_em = ag_hoje() and eeitem(2) is null and eec(2) = '{}'::jsonb,
  jsonb_build_object('r', eev('d1'), 'c', eec(2)));
insert into eer values ('d2', eesalva(2, ag_hoje() - 40, 'ativo', true));
select chk('voltou com contrato novo começando na mesma data: a cobrança cancelada do antigo não trava a do novo',
  eeok('d2') and not (eea(2)).excluido and (eea(2)).desde = ag_hoje() - 40 and een(2, 'cancelada') = 0
  and exists(select 1 from ag_cob_ciclos(eeb(), ag_hoje() - 40, ag_hoje() - 40, eech(2)) c
              where c.tipo = 'mensalidade' and c.competencia = ag_mes(ag_hoje() - 40) and c.status = 'vencida'),
  jsonb_build_object('c', eec(2), 'r', eev('d2')));

-- ---------------------------------------------------------------- 5. opção desligada: como era antes; e tirar os encerrados de uma vez
insert into eer values ('e0', tt('config_salvar', jsonb_build_object('clube_encerrar_exclui', false)));
insert into eer values ('e1', eesalva(3, ag_hoje() - 40, 'ativo', true));
insert into eer values ('e2', eesalva(3, null, 'cancelado'));
select chk('desligada: encerrar deixa o contrato na lista como Encerrado, sem marca de saída',
  eeok('e0') and not (select clube_encerrar_exclui from ag_config where barbearia_id = eeb())
  and eeok('e2') and not coalesce((eev('e2')->>'saiu')::boolean, false) and not (eea(3)).excluido
  and (eea(3)).status = 'cancelado' and (eea(3)).saiu_em is null and eeitem(3, 'cancelado') is not null,
  jsonb_build_object('r', eev('e2'), 'i', eeitem(3)));
insert into eer values ('e3', eesalva(3, null, 'ativo'));
select chk('desligada: reativar continua igual (o tempo encerrado não vira dívida)',
  eeok('e3') and (eea(3)).status = 'ativo' and (eea(3)).cancelado_em is null and eeitem(3) is not null, eec(3));
insert into eer values ('e4', eesalva(3, null, 'cancelado'));
insert into eer values ('e5', tt('cobranca_cancelar', jsonb_build_object('chave', eech(2), 'competencia', ag_mes(ag_hoje() - 40)::text, 'encerrar', true)));
select chk('desligada: cancelar a cobrança e encerrar também deixa na lista',
  eeok('e5') and (eev('e5')->>'encerrado')::boolean and not coalesce((eev('e5')->>'saiu')::boolean, false)
  and not (eea(2)).excluido and (eea(2)).status = 'cancelado', eev('e5'));
insert into eer values ('e6', tt('config_salvar', jsonb_build_object('clube_encerrar_exclui', true)));
insert into eer values ('e7', tt('assinantes_tirar', '{}'));
select chk('tirar os encerrados de uma vez: saem da lista os que já estavam encerrados, com a data em que foram encerrados',
  eeok('e6') and eeok('e7') and (eev('e7')->>'tirados')::int = 2 + (select n from eeenc0)
  and (eea(3)).excluido and (eea(3)).saiu_em = ag_hoje() and (eea(2)).excluido and (eea(2)).saiu_em = ag_hoje()
  and (tt('assinantes', '{}')->'resumo'->>'cancelados')::int = 0 and (tt('assinantes_tirar', '{}')->>'tirados')::int = 0,
  eev('e7'));

-- ---------------------------------------------------------------- 6. "Excluir" (cadastro por engano) não conta como saída
insert into eer values ('f0', eesalva(4, ag_hoje(), 'ativo', true));
insert into eer values ('f0p', eepaga(4, ag_hoje()));
insert into eer values ('f0m', eepan(ag_hoje()));
insert into eer values ('f1', tt('assinante_remover', jsonb_build_object('chave', eech(4))));
select chk('excluir: some da lista, sem marca de saída, e não soma em Encerrados; o que foi pago continua contando',
  eeok('f0') and eeok('f0p') and eeok('f1') and (eea(4)).excluido and (eea(4)).saiu_em is null and eeitem(4) is null
  and (eepan(ag_hoje())->>'encerrados')::int = (eev('f0m')->>'encerrados')::int and een(4, 'paga') = 1 and een(4, 'aberta') = 0,
  jsonb_build_object('antes', eev('f0m'), 'depois', eepan(ag_hoje()), 'c', eec(4)));

-- ---------------------------------------------------------------- 7. quem pode e outras portas
select chk('tirar os encerrados pede acesso ao Clube',
  eeperm('{"clube":true}', 'assinantes_tirar') and not eeperm('{"caixa":true,"config":true}', 'assinantes_tirar'));
update ag_assinantes set excluido = false where barbearia_id = eeb() and telefone_chave = eech(3);
select chk('contrato que volta à lista por qualquer caminho perde a marca de saída',
  not (eea(3)).excluido and (eea(3)).saiu_em is null);
insert into eer values ('g0', eesalva(5, ag_hoje(), 'cancelado', true));
select chk('cadastrar um contrato já como encerrado não some sozinho (não havia contrato para encerrar)',
  eeok('g0') and not coalesce((eev('g0')->>'saiu')::boolean, false) and not (eea(5)).excluido, eev('g0'));

-- ---------------------------------------------------------------- limpeza
create temp table ee_ch as select eech(n) ch from generate_series(0, 12) n;
delete from ag_cobrancas where barbearia_id = eeb() and assinante_chave in (select ch from ee_ch);
delete from ag_clube_receb where barbearia_id = eeb() and assinante_chave in (select ch from ee_ch);
delete from ag_assinantes where barbearia_id = eeb() and telefone_chave in (select ch from ee_ch);
delete from ag_clientes where barbearia_id = eeb() and chave in (select ch from ee_ch);
update ag_config set atraso_carencia = (select atraso_carencia from eecfg0),
       clube_encerrar_exclui = (select clube_encerrar_exclui from eecfg0) where barbearia_id = eeb();
select chk('limpeza: nada dos assinantes de mentira ficou e as opções voltaram como estavam',
  not exists(select 1 from ag_assinantes where barbearia_id = eeb() and telefone_chave in (select ch from ee_ch))
  and not exists(select 1 from ag_cobrancas where barbearia_id = eeb() and assinante_chave in (select ch from ee_ch))
  and not exists(select 1 from ag_clube_receb where barbearia_id = eeb() and assinante_chave in (select ch from ee_ch))
  and not exists(select 1 from ag_assinante_fones where barbearia_id = eeb() and telefone_chave in (select ch from ee_ch))
  and (select clube_encerrar_exclui from ag_config where barbearia_id = eeb()));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
