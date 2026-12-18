\set QUIET on
-- ===== Ordem dos serviços e várias vagas a mais de uma vez (027) =====
-- Roda depois de teste_um_clube.sql, com a 027 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Usa tt e chk (teste_local.sql) e te/te_entrar (teste_equipe.sql), que continuam valendo nesta sessão.
-- A Lu Equipe (11900000520, senha tesoura5, sem Configurações) vem de teste_vagas_credito.sql.
-- Quintas e sextas daqui a 14 semanas ou mais, que nenhum outro teste usa para vagas.
-- O Gustavo atende de segunda a sábado, 08:30-12:00 e 13:30-19:00.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table ov_r(k text primary key, v jsonb);
create or replace function ovr(p text) returns jsonb language sql as $$ select v from ov_r where k = p $$;
create or replace function ovok(k text) returns boolean language sql as $$ select coalesce((ovr(k)->>'ok')::boolean, false) $$;
create or replace function ovmot(k text) returns text language sql as $$ select ovr(k)->>'motivo' $$;
create or replace function ovb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function ovbarb(n text) returns uuid language sql as
$$ select id from ag_barbeiros where barbearia_id = ovb() and nome = n $$;
create or replace function ovserv(n text) returns uuid language sql as
$$ select id from ag_servicos where barbearia_id = ovb() and nome = n $$;
-- quinta-feira daqui a 14 semanas (+k dias)
create or replace function ovdia(k int default 0) returns date language sql as
$$ select ag_hoje() + 98 + ((4 - extract(dow from ag_hoje() + 98)::int + 7) % 7) + k $$;
-- a ordem dos serviços como o painel mostra: "Cabelo Clube | Barba Clube | ..."
create or replace function ovordem() returns text language sql as
$$ select string_agg(nome, ' | ' order by ordem, nome) from ag_servicos where barbearia_id = ovb() $$;
-- os números da ordem são 1, 2, 3... sem buraco (outros testes criam serviços a mais, que vão para o fim)
create or replace function ovnums_ok() returns boolean language sql as
$$ select coalesce(array_agg(ordem order by ordem), '{}') =
          array(select generate_series(1, (select count(*)::int from ag_servicos where barbearia_id = ovb())))
     from ag_servicos where barbearia_id = ovb() $$;
create or replace function ovids(p text[]) returns jsonb language sql as
$$ select jsonb_agg(ovserv(n) order by o) from unnest(p) with ordinality u(n, o) $$;
create or replace function ovord(p text[]) returns jsonb language sql as
$$ select tt('servicos_ordem', jsonb_build_object('ids', ovids(p))) $$;
-- vagas de um profissional num dia: "07:30-08:15 | 12:00-12:45"
create or replace function ovvagas(p_barb text, p_dia date) returns text language sql as
$$ select string_agg(left(inicio::text, 5) || '-' || left(fim::text, 5), ' | ' order by inicio)
     from ag_vagas where barbearia_id = ovb() and barbeiro_id = ovbarb(p_barb) and data = p_dia $$;
create or replace function ovnvagas(p_barb text, p_dia date) returns int language sql as
$$ select count(*)::int from ag_vagas where barbearia_id = ovb() and barbeiro_id = ovbarb(p_barb) and data = p_dia $$;
-- lista "horarios" a partir de textos "HH:MM-HH:MM"
create or replace function ovh(variadic p text[]) returns jsonb language sql as
$$ select jsonb_agg(jsonb_build_object('inicio', split_part(x, '-', 1), 'fim', split_part(x, '-', 2)) order by o)
     from unnest(p) with ordinality u(x, o) $$;
-- n horários colados de m minutos a partir de uma hora
create or replace function ovseq(p_ini time, n int, m int) returns jsonb language sql as
$$ select jsonb_agg(jsonb_build_object('inicio', left((p_ini + make_interval(mins => m * g))::text, 5),
                                       'fim', left((p_ini + make_interval(mins => m * (g + 1)))::text, 5)) order by g)
     from generate_series(0, n - 1) g $$;
create or replace function ovvaga(p_barb text, p_dia date, p_hs jsonb, p_extra jsonb default '{}') returns jsonb language sql as
$$ select tt('vaga_salvar', jsonb_build_object('barbeiro_id', ovbarb(p_barb), 'data', p_dia, 'horarios', p_hs) || p_extra) $$;

-- ---------------------------------------------------------------- 1) ordem dos serviços
insert into ov_r values ('o0', jsonb_build_object('ordem', ovordem(),
  'ids', (select jsonb_agg(id order by ordem, nome) from ag_servicos where barbearia_id = ovb())));
insert into ov_r values ('o1', ovord(array['Barba Clube', 'Cabelo Clube', 'Cabelo + Barba Clube', 'Barba', 'Corte de cabelo',
  'Cabelo + Barba', 'Corte infantil (0 a 5 anos)', 'Depilação nasal', 'Sobrancelha', 'Pezinho / acabamento']));
select chk('ordem: grava a lista nova como 1, 2, 3...',
  ovok('o1') and (ovr('o1')->>'servicos')::int = 10
  and ovordem() like 'Barba Clube | Cabelo Clube | Cabelo + Barba Clube | Barba | Corte de cabelo | Cabelo + Barba | '
                     'Corte infantil (0 a 5 anos) | Depilação nasal | Sobrancelha | Pezinho / acabamento%'
  and ovnums_ok(), jsonb_build_object('r', ovr('o1'), 'ordem', ovordem()));
select chk('ordem: o painel recebe os serviços na ordem nova',
  (select string_agg(e->>'nome', ' | ' order by o) from jsonb_array_elements(tt('dados')->'servicos') with ordinality t(e, o))
  = ovordem());

-- só alguns na lista (um serviço criado agora em outro aparelho, por exemplo): esses primeiro, os outros depois
insert into ov_r values ('o2', ovord(array['Corte de cabelo', 'Barba']));
select chk('ordem: lista com só alguns põe esses primeiro e os outros depois, na ordem de antes',
  ovok('o2') and ovordem() like 'Corte de cabelo | Barba | Barba Clube | Cabelo Clube | Cabelo + Barba Clube | Cabelo + Barba | '
                                'Corte infantil (0 a 5 anos) | Depilação nasal | Sobrancelha | Pezinho / acabamento%'
  and ovnums_ok(), jsonb_build_object('r', ovr('o2'), 'ordem', ovordem()));

-- listas erradas não mudam nada
insert into ov_r values ('o2b', to_jsonb(ovordem()));
insert into ag_servicos(barbearia_id, nome, ordem) values ('00000000-0000-4000-8000-0000000000aa', 'Corte de outra barbearia', 1);
insert into ov_r values ('o3', ovord(array['Barba', 'Barba']));
insert into ov_r values ('o4', tt('servicos_ordem', jsonb_build_object('ids', jsonb_build_array(ovserv('Barba'), gen_random_uuid()))));
insert into ov_r values ('o5', tt('servicos_ordem', jsonb_build_object('ids', jsonb_build_array(ovserv('Barba'), 'abc'))));
insert into ov_r values ('o6', tt('servicos_ordem', jsonb_build_object('ids', jsonb_build_array(5))));
insert into ov_r values ('o7', tt('servicos_ordem', jsonb_build_object('ids', '[]'::jsonb)));
insert into ov_r values ('o8', tt('servicos_ordem', jsonb_build_object('ids', 'x')));
insert into ov_r values ('o9', tt('servicos_ordem'));
insert into ov_r values ('o10', tt('servicos_ordem', jsonb_build_object('ids', jsonb_build_array(ovserv('Barba'),
  (select id from ag_servicos where barbearia_id = '00000000-0000-4000-8000-0000000000aa')))));
select chk('ordem: repetido, id que não existe, id de outra barbearia, texto, número e lista vazia são recusados, sem mudar nada',
  ovmot('o3') = 'servico' and ovmot('o4') = 'servico' and ovmot('o5') = 'servico' and ovmot('o6') = 'servico'
  and ovmot('o7') = 'servico' and ovmot('o8') = 'servico' and ovmot('o9') = 'servico' and ovmot('o10') = 'servico'
  and ovordem() = ovr('o2b') #>> '{}'
  and (select ordem from ag_servicos where barbearia_id = '00000000-0000-4000-8000-0000000000aa') = 1,
  jsonb_build_array(ovr('o3'), ovr('o4'), ovr('o5'), ovr('o6'), ovr('o7'), ovr('o8'), ovr('o9'), ovr('o10')));
delete from ag_servicos where barbearia_id = '00000000-0000-4000-8000-0000000000aa';

-- ---------------------------------------------------------------- 2) várias vagas no mesmo dia
insert into ov_r values ('v1', ovvaga('Gustavo', ovdia(), ovh('19:00-19:45', '07:30-08:15', '12:00-12:45'),
  jsonb_build_object('obs', 'Encaixes')));
select chk('vagas: cria três vagas no mesmo dia em horários diferentes (fora de ordem também vale)',
  ovok('v1') and (ovr('v1')->>'criadas')::int = 3 and (ovr('v1')->>'horarios')::int = 3
  and (ovr('v1')->>'sobrepostas')::int = 0 and ovr('v1')->>'recorrencia_id' is null and ovr('v1')->>'id' is null
  and ovvagas('Gustavo', ovdia()) = '07:30-08:15 | 12:00-12:45 | 19:00-19:45'
  and (select bool_and(recorrencia_id is null and visivel = 'painel' and obs = 'Encaixes') from ag_vagas
        where barbearia_id = ovb() and barbeiro_id = ovbarb('Gustavo') and data = ovdia()), ovr('v1'));

insert into ov_r values ('v2', ovvaga('Gustavo', ovdia(), ovh('10:00-11:00', '10:30-11:30')));
insert into ov_r values ('v3', ovvaga('Gustavo', ovdia(), ovh('10:00-11:00', '13:00-12:30')));
insert into ov_r values ('v4', ovvaga('Gustavo', ovdia(), jsonb_build_array(jsonb_build_object('inicio', '10:00', 'fim', '11:00'),
  jsonb_build_object('inicio', '25:00', 'fim', '26:00'))));
insert into ov_r values ('v5', ovvaga('Gustavo', ovdia(), jsonb_build_array(jsonb_build_object('inicio', '7h'))));
insert into ov_r values ('v6', ovvaga('Gustavo', ovdia(), ovseq('13:00', 13, 15)));
select chk('vagas: horários que se cruzam, fim antes do início, hora que não existe e mais de 12 de uma vez são recusados, sem criar nada',
  ovmot('v2') = 'vaga_horarios_cruzam' and ovr('v2')->'horarios' = '[1, 2]'::jsonb
  and ovmot('v3') = 'periodo' and (ovr('v3')->>'horario')::int = 2
  and ovmot('v4') = 'periodo' and (ovr('v4')->>'horario')::int = 2
  and ovmot('v5') = 'periodo' and (ovr('v5')->>'horario')::int = 1
  and ovmot('v6') = 'vaga_muitas'
  and ovvagas('Gustavo', ovdia()) = '07:30-08:15 | 12:00-12:45 | 19:00-19:45',
  jsonb_build_array(ovr('v2'), ovr('v3'), ovr('v4'), ovr('v5'), ovr('v6')));

insert into ov_r values ('v7', ovvaga('Gustavo', ovdia(1), ovseq('13:00', 12, 20)));
select chk('vagas: 12 de uma vez pode, e horários colados (um termina quando o outro começa) também',
  ovok('v7') and (ovr('v7')->>'criadas')::int = 12 and ovnvagas('Gustavo', ovdia(1)) = 12
  and ovvagas('Gustavo', ovdia(1)) like '13:00-13:20 | 13:20-13:40 | %| 16:40-17:00', ovr('v7'));

insert into ov_r values ('v8', ovvaga('Gustavo', ovdia(), ovh('12:30-13:00', '13:00-13:30')));
insert into ov_r values ('v9', ovvaga('Gustavo', ovdia(), ovh('07:45-08:00', '19:15-19:30')));
insert into ov_r values ('vl', tt('vagas', jsonb_build_object('de', ovdia(), 'ate', ovdia(), 'barbeiro_id', ovbarb('Gustavo'))));
select chk('vagas: o horário que cai em cima de uma vaga que já existe fica de fora e é contado; se todos caem, avisa',
  ovok('v8') and (ovr('v8')->>'criadas')::int = 1 and (ovr('v8')->>'sobrepostas')::int = 1
  and ovmot('v9') = 'vaga_sobreposta' and (ovr('v9')->>'sobrepostas')::int = 2
  and ovvagas('Gustavo', ovdia()) = '07:30-08:15 | 12:00-12:45 | 13:00-13:30 | 19:00-19:45'
  and jsonb_array_length(ovr('vl')->'itens') = 4, jsonb_build_array(ovr('v8'), ovr('v9'), ovr('vl')));

-- ---------------------------------------------------------------- 3) repetindo: cada horário é uma série
insert into ov_r values ('vr', ovvaga('Gustavo', ovdia(7), ovh('07:30-08:00', '19:00-19:30'),
  jsonb_build_object('data_fim', ovdia(21), 'dias_semana', jsonb_build_array(4), 'visivel', 'avulso')));
select chk('vagas: repetindo toda quinta, cada horário vira uma série própria (no site, só para avulsos)',
  ovok('vr') and (ovr('vr')->>'criadas')::int = 6 and (ovr('vr')->>'horarios')::int = 2 and ovr('vr')->>'recorrencia_id' is null
  and (select count(distinct recorrencia_id) from ag_vagas where barbearia_id = ovb() and barbeiro_id = ovbarb('Gustavo')
         and data in (ovdia(7), ovdia(14), ovdia(21))) = 2
  and (select bool_and(recorrencia_id is not null and visivel = 'avulso') from ag_vagas where barbearia_id = ovb()
         and barbeiro_id = ovbarb('Gustavo') and data in (ovdia(7), ovdia(14), ovdia(21)))
  and ovvagas('Gustavo', ovdia(14)) = '07:30-08:00 | 19:00-19:30', ovr('vr'));
insert into ov_r values ('vrd', tt('vaga_apagar', jsonb_build_object('serie', 'proximos', 'id',
  (select id from ag_vagas where barbearia_id = ovb() and barbeiro_id = ovbarb('Gustavo') and data = ovdia(14) and inicio = '19:00'))));
select chk('vagas: apagar "esta e as próximas" num horário não mexe no outro horário',
  ovok('vrd') and (ovr('vrd')->>'apagadas')::int = 2
  and ovvagas('Gustavo', ovdia(7)) = '07:30-08:00 | 19:00-19:30'
  and ovvagas('Gustavo', ovdia(14)) = '07:30-08:00' and ovvagas('Gustavo', ovdia(21)) = '07:30-08:00', ovr('vrd'));

-- ---------------------------------------------------------------- 4) um horário só e editar continuam como antes
insert into ov_r values ('vs1', tt('vaga_salvar', jsonb_build_object('barbeiro_id', ovbarb('Gustavo'), 'data', ovdia(1),
  'inicio', '19:00', 'fim', '19:30')));
insert into ov_r values ('vs2', tt('vaga_salvar', jsonb_build_object('barbeiro_id', ovbarb('Gustavo'), 'data', ovdia(28),
  'data_fim', ovdia(35), 'dias_semana', jsonb_build_array(4), 'inicio', '19:00', 'fim', '19:30', 'horarios', '[]'::jsonb)));
select chk('vagas: um horário só continua como antes (volta o id; repetindo, volta a série)',
  ovok('vs1') and (ovr('vs1')->>'criadas')::int = 1 and ovr('vs1')->>'id' is not null and (ovr('vs1')->>'horarios')::int = 1
  and ovok('vs2') and (ovr('vs2')->>'criadas')::int = 2 and ovr('vs2')->>'recorrencia_id' is not null
  and (select count(*) from ag_vagas where recorrencia_id = (ovr('vs2')->>'recorrencia_id')::uuid) = 2,
  jsonb_build_array(ovr('vs1'), ovr('vs2')));
insert into ov_r values ('ve', tt('vaga_salvar', jsonb_build_object('id', ovr('vs1')->>'id', 'inicio', '19:00', 'fim', '20:00',
  'horarios', ovh('06:00-06:30', '06:30-07:00'))));
select chk('vagas: editar uma vaga mexe só nela, mesmo se vier uma lista de horários',
  ovok('ve') and (ovr('ve')->>'alteradas')::int = 1
  and (select left(inicio::text, 5) || '-' || left(fim::text, 5) from ag_vagas where id = (ovr('vs1')->>'id')::uuid) = '19:00-20:00'
  and ovnvagas('Gustavo', ovdia(1)) = 13, ovr('ve'));

-- ---------------------------------------------------------------- 5) equipe
insert into ov_r values ('tk', jsonb_build_object('t', te_entrar('11900000520', 'tesoura5')->>'token'));
insert into ov_r values ('e0', to_jsonb(ovordem()));
insert into ov_r values ('e1', te(ovr('tk')->>'t', 'vaga_salvar', jsonb_build_object('barbeiro_id', ovbarb('Gustavo'),
  'data', ovdia(2), 'horarios', ovh('07:00-07:30', '19:00-19:30'))));
insert into ov_r values ('e2', te(ovr('tk')->>'t', 'vaga_salvar', jsonb_build_object('barbeiro_id', ovbarb('Lu Equipe'),
  'data', ovdia(2), 'horarios', ovh('07:00-07:30', '19:00-19:30'))));
insert into ov_r values ('e3', te(ovr('tk')->>'t', 'servicos_ordem', jsonb_build_object('ids', ovids(array['Barba']))));
select chk('equipe: a Lu cria várias vagas só para ela e não muda a ordem dos serviços',
  ovr('tk')->>'t' is not null and ovmot('e1') = 'permissao' and ovok('e2') and (ovr('e2')->>'criadas')::int = 2
  and ovvagas('Gustavo', ovdia(2)) is null and ovvagas('Lu Equipe', ovdia(2)) = '07:00-07:30 | 19:00-19:30'
  and ovmot('e3') = 'permissao' and ovordem() = ovr('e0') #>> '{}',
  jsonb_build_array(ovr('e1'), ovr('e2'), ovr('e3')));

-- ---------------------------------------------------------------- 6) segurança
select chk('segurança: as funções novas e trocadas não podem ser chamadas direto e têm o search_path fixo',
  not has_function_privilege('anon', 'ag_x_servicos_ordem(uuid,jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'ag_x_servicos_ordem(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_x_vaga_salvar(uuid,jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'ag_x_vaga_salvar(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_adm_exec_extra(uuid,text,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_adm_permite_extra(uuid,jsonb,text,jsonb)', 'execute')
  and has_function_privilege('anon', 'ag_adm(uuid,text,text,jsonb)', 'execute')
  and (select bool_and(coalesce(array_to_string(proconfig, ','), '') like '%search_path=public%') from pg_proc
        where proname in ('ag_x_servicos_ordem', 'ag_x_vaga_salvar', 'ag_adm_exec_extra', 'ag_adm_permite_extra')));

-- ---------------------------------------------------------------- limpeza: ordem de antes e as vagas deste teste
insert into ov_r values ('o11', tt('servicos_ordem', jsonb_build_object('ids', ovr('o0')->'ids')));
select chk('ordem: volta a ordem de antes', ovok('o11') and ovordem() = ovr('o0')->>'ordem', ovr('o11'));
delete from ag_vagas where barbearia_id = ovb() and barbeiro_id in (ovbarb('Gustavo'), ovbarb('Lu Equipe'))
   and data in (ovdia(0), ovdia(1), ovdia(2), ovdia(7), ovdia(14), ovdia(21), ovdia(28), ovdia(35));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
