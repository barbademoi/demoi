\set QUIET on
-- ===== Plano de cortesia: assinante com valor zero (040) =====
-- Roda depois de teste_brinde_horario.sql, com a 040 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Assinantes de mentira 35999990550 a 35999990559. Nada sai daqui (nenhum aviso é esperado).
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table ctr(k text primary key, v jsonb);
create or replace function ctb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function ctv(p text) returns jsonb language sql as $$ select v from ctr where k = p $$;
create or replace function ctok(k text) returns boolean language sql as $$ select coalesce((ctv(k)->>'ok')::boolean, false) $$;
create or replace function cttel(n int) returns text language sql as $$ select '3599999055' || n::text $$;
create or replace function ctch(n int) returns text language sql as $$ select ag_chave(cttel(n)) $$;
create or replace function ctpl() returns uuid language sql as
$$ select id from ag_planos where barbearia_id = ctb() and ativo and preco > 0 order by preco, nome limit 1 $$;
create or replace function ctpreco() returns numeric language sql as $$ select preco from ag_planos where id = ctpl() $$;
create or replace function cta(n int) returns ag_assinantes language sql as
$$ select * from ag_assinantes where barbearia_id = ctb() and telefone_chave = ctch(n) $$;
-- cobranças do assinante n por situação, de 400 dias atrás até 62 dias à frente: {"vencida": 3, "aberta": 2}
create or replace function ctc(n int) returns jsonb language sql as
$$ select coalesce(jsonb_object_agg(q.status, q.n), '{}'::jsonb)
     from (select c.status, count(*) n from ag_cob_ciclos(ctb(), ag_hoje() - 400, ag_hoje() + 62, ctch(n)) c group by c.status) q $$;
create or replace function ctn(n int, st text) returns int language sql as $$ select coalesce((ctc(n)->>st)::int, 0) $$;
create or replace function ctpulada(n int) returns int language sql as
$$ select count(*)::int from ag_cobrancas c where c.barbearia_id = ctb() and c.assinante_chave = ctch(n)
     and c.status = 'cancelada' and c.descricao = 'Cortesia' $$;
-- cadastra (ou edita) o assinante n
create or replace function ctsalva(n int, p_valor text, p_desde text default null, p_cob text default 'manual', p_novo boolean default false) returns jsonb language sql as
$$ select tt('assinante_salvar', jsonb_strip_nulls(jsonb_build_object('novo', case when p_novo then true end,
     'chave', case when not p_novo then ctch(n) end, 'nome', 'Cortesia Teste ' || n, 'telefone', cttel(n), 'plano_id', ctpl(),
     'valor', p_valor, 'cobranca', p_cob, 'desde', p_desde, 'recorrencia', 'mensal', 'status', 'ativo'))) $$;
-- o assinante n na lista do painel
create or replace function ctitem(n int, p_status text default null) returns jsonb language sql as
$$ select x from jsonb_array_elements(tt('assinantes', jsonb_strip_nulls(jsonb_build_object('status', p_status)))->'itens') x
    where x->>'chave' = ctch(n) $$;

create temp table ctcfg0 as select atraso_carencia from ag_config where barbearia_id = ctb();
update ag_config set atraso_carencia = 0 where barbearia_id = ctb();

-- ---------------------------------------------------------------- 0. como a migração deixa
select chk('a 040 criou a coluna cortesia_desde e ninguém nasce de cortesia',
  exists(select 1 from information_schema.columns where table_name = 'ag_assinantes' and column_name = 'cortesia_desde')
  and not exists(select 1 from ag_assinantes where cortesia_desde is not null) and ctpl() is not null and ctpreco() > 0);

-- ---------------------------------------------------------------- 1. contrato normal vira cortesia
insert into ctr values ('a0', ctsalva(0, null, '2026-10-10', 'manual', true));
select chk('antes: contrato manual desde 10/10 tem 3 mensalidades vencidas, com o preço do plano, e está em atraso',
  ctok('a0') and ctn(0, 'vencida') = 3 and ctn(0, 'aberta') = 2 and ag_atraso(ctb(), ctch(0)) is not null
  and (ctitem(0)->>'cortesia') = 'false' and (ctitem(0)->>'vencidas')::int = 3 and (ctitem(0)->>'atrasado')::boolean
  and (cta(0)).cortesia_desde is null, jsonb_build_object('c', ctc(0), 'i', ctitem(0), 'r', ctv('a0')));

insert into ctr values ('a1', ctsalva(0, '0'));
select chk('valor zero: vira cortesia hoje, some toda mensalidade e o atraso',
  ctok('a1') and (cta(0)).valor = 0 and (cta(0)).cortesia_desde = ag_hoje() and ctc(0) = '{}'::jsonb
  and ag_atraso(ctb(), ctch(0)) is null, jsonb_build_object('c', ctc(0), 'a', to_jsonb(cta(0)), 'r', ctv('a1')));
select chk('lista do painel: marca cortesia, sem vencidas, e conta como ativo',
  (ctitem(0)->>'cortesia')::boolean and (ctitem(0)->>'vencidas')::int = 0 and not (ctitem(0)->>'atrasado')::boolean
  and (ctitem(0)->>'valor_mensal')::numeric = 0 and ctitem(0, 'ativo') is not null and ctitem(0, 'inadimplente') is null
  and ctitem(0, 'cortesia') is not null, ctitem(0));
select chk('filtro Cortesias: só traz quem é cortesia e o resumo conta',
  (select bool_and((x->>'cortesia')::boolean) and count(*) >= 1 from jsonb_array_elements(tt('assinantes', '{"status":"cortesia"}')->'itens') x)
  and (tt('assinantes', '{}')->'resumo'->>'cortesias')::int =
      (select count(*) from ag_assinantes s left join ag_planos p on p.id = s.plano_id
        where s.barbearia_id = ctb() and not s.excluido and s.status in ('ativo','inadimplente') and coalesce(s.valor, p.preco, 0) = 0),
  tt('assinantes', '{}')->'resumo');
select chk('ficha: cortesia desde hoje, sem cobranças, sem atraso',
  (tt('assinante', jsonb_build_object('chave', ctch(0)))->'assinante'->>'cortesia')::boolean
  and (tt('assinante', jsonb_build_object('chave', ctch(0)))->'assinante'->>'cortesia_desde')::date = ag_hoje()
  and not (tt('assinante', jsonb_build_object('chave', ctch(0)))->'assinante'->>'atrasado')::boolean
  and jsonb_array_length(tt('assinante', jsonb_build_object('chave', ctch(0)))->'cobrancas') = 0,
  tt('assinante', jsonb_build_object('chave', ctch(0)))->'assinante');
select chk('o resumo do clube continua abrindo', (tt('clube_resumo', '{}')->>'ok')::boolean);

-- ---------------------------------------------------------------- 2. marcou por engano e desmarcou no mesmo dia
insert into ctr values ('a2', ctsalva(0, '60'));
select chk('tirou a cortesia no mesmo dia: nada é perdoado, as 3 vencidas voltam (com o valor novo)',
  ctok('a2') and (cta(0)).cortesia_desde is null and ctn(0, 'vencida') = 3 and ctpulada(0) = 0
  and ag_atraso(ctb(), ctch(0)) is not null and (ag_atraso(ctb(), ctch(0))->>'valor')::numeric = 180,
  jsonb_build_object('c', ctc(0), 'at', ag_atraso(ctb(), ctch(0))));

-- ---------------------------------------------------------------- 3. ficou um tempo de cortesia e voltou a pagar
insert into ctr values ('a3', ctsalva(0, '0'));
update ag_assinantes set cortesia_desde = '2026-11-01' where barbearia_id = ctb() and telefone_chave = ctch(0);
insert into ctr values ('a4', ctsalva(0, '0'));
select chk('salvar de novo quem já é cortesia não mexe no dia em que a cortesia começou',
  ctok('a3') and ctok('a4') and (cta(0)).cortesia_desde = '2026-11-01' and ctc(0) = '{}'::jsonb, to_jsonb(cta(0)));
insert into ctr values ('a5', ctsalva(0, '60'));
select chk('voltou a pagar: novembro e dezembro (tempo de cortesia) ficam como Cortesia; outubro, de antes, volta vencida',
  ctok('a5') and (cta(0)).cortesia_desde is null and ctn(0, 'vencida') = 1 and ctn(0, 'cancelada') = 2 and ctpulada(0) = 2
  and ctn(0, 'aberta') = 2
  and (select min(c.vencimento) from ag_cob_ciclos(ctb(), ag_hoje() - 400, ag_hoje() - 1, ctch(0)) c where c.status = 'vencida') = '2026-10-10',
  jsonb_build_object('c', ctc(0)));

-- ---------------------------------------------------------------- 4. mensalidade guardada (editada) e mensalidade paga
insert into ctr values ('b0', ctsalva(1, '50', '2026-11-05', 'manual', true));
insert into ctr values ('b1', tt('cobranca_pagar', jsonb_build_object('chave', ctch(1), 'competencia', '2026-11-01', 'forma_nome', 'Pix')));
insert into ctr values ('b2', tt('cobranca_salvar', jsonb_build_object('chave', ctch(1), 'competencia', '2026-12-01', 'valor', 45, 'vencimento', '2026-12-05')));
select chk('antes: novembro paga e dezembro (editada para R$ 45) vencida',
  ctok('b0') and ctok('b1') and ctok('b2') and ctn(1, 'paga') = 1 and ctn(1, 'vencida') = 1, jsonb_build_object('c', ctc(1), 'b1', ctv('b1'), 'b2', ctv('b2')));
insert into ctr values ('b3', ctsalva(1, '0'));
select chk('cortesia: a mensalidade em aberto some, a paga continua no histórico e o recebimento fica',
  ctok('b3') and ctc(1) = '{"paga": 1}'::jsonb and ag_atraso(ctb(), ctch(1)) is null
  and (select count(*) from ag_clube_receb r where r.barbearia_id = ctb() and r.assinante_chave = ctch(1) and r.valor = 50) = 1
  and (select count(*) from ag_cobrancas c where c.barbearia_id = ctb() and c.assinante_chave = ctch(1) and c.status = 'aberta') = 1,
  jsonb_build_object('c', ctc(1)));
update ag_assinantes set cortesia_desde = '2026-12-01' where barbearia_id = ctb() and telefone_chave = ctch(1);
insert into ctr values ('b4', ctsalva(1, '50'));
select chk('voltou a pagar: a de dezembro, que venceu na cortesia, fica como Cortesia e a próxima vem aberta',
  ctok('b4') and ctn(1, 'paga') = 1 and ctn(1, 'vencida') = 0 and ctn(1, 'cancelada') = 1 and ctpulada(1) = 1
  and ctn(1, 'aberta') = 2 and ag_atraso(ctb(), ctch(1)) is null, jsonb_build_object('c', ctc(1)));

-- ---------------------------------------------------------------- 5. já nasce de cortesia, com data antiga
insert into ctr values ('c0', ctsalva(2, '0', '2026-08-01', 'manual', true));
select chk('contrato novo de cortesia: começa no primeiro dia do contrato e não tem cobrança',
  ctok('c0') and (cta(2)).cortesia_desde = '2026-08-01' and ctc(2) = '{}'::jsonb and ag_atraso(ctb(), ctch(2)) is null, to_jsonb(cta(2)));
insert into ctr values ('c1', ctsalva(2, '80'));
select chk('passou a pagar: os 5 meses de cortesia não viram dívida e a de janeiro vem aberta com R$ 80',
  ctok('c1') and ctpulada(2) = 5 and ctn(2, 'vencida') = 0 and ctn(2, 'aberta') = 2 and ag_atraso(ctb(), ctch(2)) is null
  and (select bool_and(c.valor = 80) from ag_cob_ciclos(ctb(), ag_hoje(), ag_hoje() + 62, ctch(2)) c where c.status = 'aberta'),
  jsonb_build_object('c', ctc(2)));

-- ---------------------------------------------------------------- 6. cobrado pelo Agenda Serviço e de cortesia
insert into ctr values ('d0', ctsalva(3, '0', '2026-09-01', 'agenda_servico', true));
select chk('cortesia com cobrança pelo Agenda Serviço: também não mostra mensalidade',
  ctok('d0') and ctc(3) = '{}'::jsonb and (ctitem(3)->>'cortesia')::boolean, jsonb_build_object('c', ctc(3)));

-- ---------------------------------------------------------------- 7. cobrança avulsa continua valendo
insert into ctr values ('e0', ctsalva(4, '0', '2026-12-01', 'manual', true));
insert into ctr values ('e1', tt('cobranca_salvar', jsonb_build_object('tipo', 'avulsa', 'chave', ctch(4), 'valor', 30, 'vencimento', '2026-12-10', 'descricao', 'Produto')));
select chk('cobrança avulsa de quem é cortesia aparece e, vencida, conta como atraso',
  ctok('e0') and ctok('e1') and ctc(4) = '{"vencida": 1}'::jsonb and (ag_atraso(ctb(), ctch(4))->>'valor')::numeric = 30,
  jsonb_build_object('c', ctc(4), 'at', ag_atraso(ctb(), ctch(4))));
insert into ctr values ('e2', tt('cobranca_cancelar', jsonb_build_object('id', ctv('e1')->>'id')));
select chk('cancelada a avulsa, a cortesia volta a ficar sem nada a pagar',
  ctok('e2') and ctn(4, 'vencida') = 0 and ag_atraso(ctb(), ctch(4)) is null, jsonb_build_object('c', ctc(4)));
select chk('mensalidade de quem é cortesia não pode ser lançada nem paga (não existe)',
  (tt('cobranca_pagar', jsonb_build_object('chave', ctch(4), 'competencia', '2026-12-01', 'forma_nome', 'Pix'))->>'motivo') = 'cobranca',
  tt('cobranca_pagar', jsonb_build_object('chave', ctch(4), 'competencia', '2026-12-01', 'forma_nome', 'Pix')));

-- ---------------------------------------------------------------- 8. valor inválido
select chk('valor negativo ou com letras é recusado e nada é cadastrado',
  (ctsalva(5, '-5', null, 'manual', true)->>'motivo') = 'valor_contrato'
  and (ctsalva(5, 'abc', null, 'manual', true)->>'motivo') = 'valor_contrato'
  and (cta(5)).id is null, ctsalva(5, '-5', null, 'manual', true));
insert into ctr values ('f0', ctsalva(5, '0.00', null, 'manual', true));
select chk('"0.00" também é cortesia; sem valor, vale o preço do plano',
  ctok('f0') and (cta(5)).cortesia_desde = ag_hoje() and (ctitem(5)->>'cortesia')::boolean, to_jsonb(cta(5)));
insert into ctr values ('f1', ctsalva(5, null));
select chk('apagou o valor: volta ao preço do plano e deixa de ser cortesia',
  ctok('f1') and (cta(5)).valor is null and (cta(5)).cortesia_desde is null and (ctitem(5)->>'cortesia') = 'false'
  and (ctitem(5)->>'valor_mensal')::numeric = ctpreco(), ctitem(5));

-- ---------------------------------------------------------------- limpeza
create temp table ct_ch as select ctch(n) ch from generate_series(0, 9) n;
delete from ag_cobrancas where barbearia_id = ctb() and assinante_chave in (select ch from ct_ch);
delete from ag_clube_receb where barbearia_id = ctb() and assinante_chave in (select ch from ct_ch);
delete from ag_assinantes where barbearia_id = ctb() and telefone_chave in (select ch from ct_ch);
delete from ag_clientes where barbearia_id = ctb() and chave in (select ch from ct_ch);
update ag_config set atraso_carencia = (select atraso_carencia from ctcfg0) where barbearia_id = ctb();
select chk('limpeza: nada dos assinantes de mentira ficou e a carência voltou como estava',
  not exists(select 1 from ag_assinantes where barbearia_id = ctb() and telefone_chave in (select ch from ct_ch))
  and not exists(select 1 from ag_cobrancas where barbearia_id = ctb() and assinante_chave in (select ch from ct_ch))
  and not exists(select 1 from ag_clube_receb where barbearia_id = ctb() and assinante_chave in (select ch from ct_ch))
  and (select atraso_carencia from ag_config where barbearia_id = ctb()) = (select atraso_carencia from ctcfg0));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
