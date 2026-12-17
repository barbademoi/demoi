\set QUIET on
-- ===== Profissionais numa tela, WhatsApp como usuário, adicional sem tempo, desconto de membro,
--       sugestão de clientes e o que o site pergunta para os popups (024) =====
-- Roda depois de teste_pag_taxas.sql, com a 024 aplicada logo antes. Hoje = terça 15/12/2026 ~10h.
-- Usa as funções de apoio dos testes anteriores (pb, bid, sid, te, te_entrar), que continuam valendo nesta sessão.
-- Telefones 1190000040x e 1190000041x (nenhum outro teste usa). Quarta-feira daqui a 10 semanas.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table pf_r(k text primary key, v jsonb);
create temp table pf_tok(k text primary key, t text);
create or replace function pfr(p text) returns jsonb language sql as $$ select v from pf_r where k = p $$;
create or replace function pf_ok(k text) returns boolean language sql as $$ select coalesce((pfr(k)->>'ok')::boolean, false) $$;
create or replace function pf_mot(k text) returns text language sql as $$ select pfr(k)->>'motivo' $$;
-- serviço da Demôi pelo nome (outro teste criou um "Cabelo Clube" em outra barbearia)
create or replace function pf_s(n text) returns uuid language sql as
$$ select id from ag_servicos where barbearia_id = pb() and nome = n $$;
create or replace function pf_ok_j(j jsonb) returns boolean language sql as $$ select coalesce((j->>'ok')::boolean, false) $$;
create or replace function pf_id(k text) returns uuid language sql as $$ select (pfr(k)->>'id')::uuid $$;
create or replace function pf_ag(k text) returns uuid language sql as $$ select (pfr(k)->'criados'->0->>'id')::uuid $$;
create or replace function pft(p text) returns text language sql as $$ select t from pf_tok where k = p $$;
create or replace function pf_dia(k int default 0) returns date language sql as
$$ select ag_hoje() + 70 + ((3 - extract(dow from ag_hoje() + 70)::int + 7) % 7) + k $$;
create or replace function pf_livre(p_barb text, p_data date, p_dur int) returns time language sql as
$$ select h::time from ag_horarios_livres(pb(), bid(p_barb), p_data, p_dur) h limit 1 $$;
-- o painel manda o serviço inteiro; aqui, o que está guardado com o que muda
create or replace function pf_serv(n text, mud jsonb) returns jsonb language sql as
$$ select tt('servico_salvar', (select to_jsonb(s) from ag_servicos s where s.barbearia_id = pb() and s.nome = n) || mud) $$;
-- preço guardado de um serviço de um horário
create or replace function pf_preco(p_ag uuid, p_serv text) returns numeric language sql as
$$ select preco from ag_agendamento_servicos where agendamento_id = p_ag and servico_id = pf_s(p_serv) $$;
create or replace function pf_dur(p_ag uuid, p_serv text) returns int language sql as
$$ select duracao_min from ag_agendamento_servicos where agendamento_id = p_ag and servico_id = pf_s(p_serv) $$;
-- horário do dia como o painel recebe
create or replace function pf_dia_ag(p_data date, p_ag uuid) returns jsonb language sql as
$$ select e from jsonb_array_elements(tt('dia', jsonb_build_object('data', p_data))->'agendamentos') e where e->>'id' = p_ag::text $$;
create or replace function pf_sug(p_busca text) returns jsonb language sql as
$$ select tt('cli_sugerir', jsonb_build_object('busca', p_busca)) $$;
create or replace function pf_sug_nomes(p_busca text) returns text[] language sql as
$$ select coalesce(array_agg(e->>'nome' order by o), '{}') from jsonb_array_elements(pf_sug(p_busca)->'itens') with ordinality t(e, o) $$;
-- profissional: dados do jeito que o painel manda
create or replace function pf_prof(p_nome text, p_tel text, p_extra jsonb default '{}') returns jsonb language sql as
$$ select jsonb_build_object('nome', p_nome, 'apelido', p_nome, 'telefone', p_tel, 'ativo', true, 'site', false) || p_extra $$;
create or replace function pf_barb(p_nome text) returns ag_barbeiros language sql as
$$ select * from ag_barbeiros where barbearia_id = pb() and nome = p_nome $$;
create or replace function pf_usu(p_nome text) returns ag_usuarios language sql as
$$ select u.* from ag_usuarios u join ag_barbeiros x on x.id = u.barbeiro_id where x.nome = p_nome $$;

-- ---------------------------------------------------------------- 0) preparo
update ag_config set clube_limite = 2, clube_janela_dias = 7, dias_a_frente = 90, desconto_clube_atraso = false
 where barbearia_id = pb();
insert into pf_r values ('pl', tt('plano_salvar', jsonb_build_object('nome', 'Plano Prof Cabelo', 'preco', 60,
  'servicos', jsonb_build_array(pf_s('Cabelo Clube')))));
insert into pf_r values ('m1', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Mário Membro',
  'telefone', '11900000401', 'plano_id', pfr('pl')->>'id')));
insert into pf_r values ('m2', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Nina Atrasada',
  'telefone', '11900000402', 'plano_id', pfr('pl')->>'id')));
insert into pf_r values ('m3', tt('assinante_salvar', jsonb_build_object('novo', true, 'nome', 'Otávio Só Clube',
  'telefone', '11900000404', 'plano_id', pfr('pl')->>'id')));
update ag_assinantes set status = 'inadimplente' where barbearia_id = pb() and telefone_chave = ag_chave('11900000402');
-- o Rael não faz corte (para ver quem some da lista de horários do dia)
insert into ag_barbeiro_servico(barbeiro_id, servico_id, faz) values (bid('Rael'), pf_s('Corte de cabelo'), false)
on conflict (barbeiro_id, servico_id) do update set faz = false;
-- o Rangel cobra mais caro o corte (o desconto sai do preço dele)
insert into ag_barbeiro_servico(barbeiro_id, servico_id, faz, preco) values (bid('Rangel'), pf_s('Corte de cabelo'), true, 50)
on conflict (barbeiro_id, servico_id) do update set faz = true, preco = 50, duracao_min = null;
select chk('preparo: plano e três assinantes (Mário em dia, Nina em atraso, Otávio sem horário)',
  pf_ok('pl') and pf_ok('m1') and pf_ok('m2') and pf_ok('m3')
  and ag_atraso(pb(), ag_chave('11900000401')) is null and ag_atraso(pb(), ag_chave('11900000402')) is not null,
  jsonb_build_object('pl', pfr('pl'), 'm1', pfr('m1'), 'm2', pfr('m2'), 'm3', pfr('m3')));

-- ---------------------------------------------------------------- 1) serviço e produto no painel
insert into pf_r values ('s1', pf_serv('Corte de cabelo', '{"desconto_clube":"10"}'));
insert into pf_r values ('s2', pf_serv('Barba', '{"desconto_clube":12.5}'));
insert into pf_r values ('s3', pf_serv('Sobrancelha', '{"sem_tempo":true,"desconto_clube":"50,0"}'));
select chk('serviço: guarda o desconto de membro (texto, número e com vírgula) e o "não ocupa tempo" do adicional',
  pf_ok('s1') and pf_ok('s2') and pf_ok('s3')
  and (select desconto_clube from ag_servicos where id = pf_s('Corte de cabelo')) = 10
  and (select desconto_clube from ag_servicos where id = pf_s('Barba')) = 12.5
  and (select desconto_clube = 50 and sem_tempo from ag_servicos where id = pf_s('Sobrancelha')),
  jsonb_build_array(pfr('s1'), pfr('s2'), pfr('s3')));
insert into pf_r values ('s4', pf_serv('Cabelo Clube', '{"sem_tempo":true,"desconto_clube":30}'));
select chk('serviço: serviço do clube não fica "sem tempo" nem com desconto (já é sem cobrança)',
  pf_ok('s4') and (select not sem_tempo and desconto_clube = 0 from ag_servicos where id = pf_s('Cabelo Clube')), pfr('s4'));
insert into pf_r values ('s5', pf_serv('Corte infantil (0 a 5 anos)', '{"desconto_clube":101}'));
insert into pf_r values ('s6', pf_serv('Corte infantil (0 a 5 anos)', '{"desconto_clube":"abc"}'));
insert into pf_r values ('s6b', pf_serv('Corte infantil (0 a 5 anos)', '{"desconto_clube":"NaN"}'));
select chk('serviço: desconto fora de 0 a 100 ou que não é número é recusado, e nada muda',
  pf_mot('s5') = 'desconto' and pf_mot('s6') = 'desconto' and pf_mot('s6b') = 'desconto'
  and (select desconto_clube from ag_servicos where id = pf_s('Corte infantil (0 a 5 anos)')) = 0,
  jsonb_build_array(pfr('s5'), pfr('s6'), pfr('s6b')));
insert into pf_r values ('s7', pf_serv('Corte infantil (0 a 5 anos)', '{"sem_tempo":true}'));
select chk('serviço: serviço que não é adicional não fica "sem tempo"',
  pf_ok('s7') and (select not sem_tempo from ag_servicos where id = pf_s('Corte infantil (0 a 5 anos)')), pfr('s7'));
insert into pf_r values ('s8', tt('servico_salvar', (select to_jsonb(s) - 'desconto_clube' - 'sem_tempo' from ag_servicos s
  where s.barbearia_id = pb() and s.nome = 'Sobrancelha')));
select chk('serviço: painel antigo (sem os campos novos) não apaga o desconto nem o "não ocupa tempo"',
  pf_ok('s8') and (select desconto_clube = 50 and sem_tempo from ag_servicos where id = pf_s('Sobrancelha')), pfr('s8'));
insert into pf_r values ('p1', tt('produto_salvar', jsonb_build_object('nome', 'Pomada Prof', 'preco', 50, 'desconto_clube', 20)));
insert into pf_r values ('p2', tt('produto_salvar', jsonb_build_object('nome', 'Pomada Prof 2', 'preco', 50, 'desconto_clube', -1)));
select chk('produto: guarda o desconto de membro; negativo é recusado e não cria nada',
  pf_ok('p1') and (select desconto_clube from ag_produtos where id = pf_id('p1')) = 20
  and pf_mot('p2') = 'desconto' and not exists(select 1 from ag_produtos where nome = 'Pomada Prof 2'),
  jsonb_build_array(pfr('p1'), pfr('p2')));
select chk('produto: preço de membro sai com o desconto; sem desconto, o preço cheio',
  ag_preco_prod_m(pf_id('p1'), true) = 40 and ag_preco_prod_m(pf_id('p1'), false) = 50);
insert into pf_r values ('d1', tt('dados'));
select chk('painel: os dados trazem o desconto e o "não ocupa tempo" de cada serviço e produto',
  (select (e->>'desconto_clube')::numeric = 50 and (e->>'sem_tempo')::boolean
     from jsonb_array_elements(pfr('d1')->'servicos') e where e->>'nome' = 'Sobrancelha')
  and (select (e->>'desconto_clube')::numeric = 20 from jsonb_array_elements(pfr('d1')->'produtos') e where e->>'nome' = 'Pomada Prof'));
insert into pf_r values ('c1', tt('config_salvar', '{"desconto_clube_atraso":true}'));
select chk('config: liga o desconto para quem está em atraso',
  pf_ok('c1') and (select desconto_clube_atraso from ag_config where barbearia_id = pb()), pfr('c1'));
insert into pf_r values ('c2', tt('config_salvar', '{"barbearia_nome":"Demôi"}'));
select chk('config: salvar outra coisa não mexe no desconto em atraso',
  pf_ok('c2') and (select desconto_clube_atraso from ag_config where barbearia_id = pb()), pfr('c2'));
update ag_config set desconto_clube_atraso = false where barbearia_id = pb();

-- ---------------------------------------------------------------- 2) adicional que não ocupa tempo
insert into ag_barbeiro_servico(barbeiro_id, servico_id, faz, duracao_min) values (bid('Gustavo'), pf_s('Sobrancelha'), true, 20)
on conflict (barbeiro_id, servico_id) do update set faz = true, duracao_min = 20;
select chk('duração: adicional "não ocupa tempo" conta 0 minuto (mesmo com tempo próprio do profissional); o resto igual',
  ag_dur(bid('Saulo'), pf_s('Sobrancelha')) = 0 and ag_dur(bid('Gustavo'), pf_s('Sobrancelha')) = 0
  and ag_dur(bid('Saulo'), pf_s('Pezinho / acabamento')) = 15 and ag_dur(bid('Saulo'), pf_s('Corte de cabelo')) = 45);
insert into pf_r values ('a1', ag_agendar(pb(), bid('Saulo'), pf_dia(), '18:15', 'Ana Avulsa', '11900000403',
  pf_s('Corte de cabelo'), pf_s('Sobrancelha'))::jsonb);
insert into pf_r values ('a2', ag_agendar(pb(), bid('Gustavo'), pf_dia(), '18:15', 'Ana Avulsa', '11900000403',
  pf_s('Corte de cabelo'), pf_s('Pezinho / acabamento'))::jsonb);
select chk('site: corte + adicional sem tempo cabe nos últimos 45 minutos; com adicional de 15 minutos, não',
  pf_ok('a1') and (select fim = '19:00' from ag_agendamentos where id = pf_id('a1'))
  and pf_dur(pf_id('a1'), 'Sobrancelha') = 0 and not pf_ok('a2'), jsonb_build_array(pfr('a1'), pfr('a2')));
select chk('site: quem não é do clube paga o preço cheio (corte 40, sobrancelha 10)',
  pf_preco(pf_id('a1'), 'Corte de cabelo') = 40 and pf_preco(pf_id('a1'), 'Sobrancelha') = 10);
select chk('site: o horário logo antes do almoço aparece livre para corte + adicional sem tempo',
  exists(select 1 from ag_horarios_livres(pb(), bid('Saulo'), pf_dia(), ag_dur(bid('Saulo'), pf_s('Corte de cabelo'))
           + ag_dur(bid('Saulo'), pf_s('Sobrancelha'))) h where h = '11:15'));

-- ---------------------------------------------------------------- 3) desconto de membro
select chk('membro: em dia tem desconto; em atraso não; quem não é do clube não',
  ag_membro_desc(pb(), ag_chave('11900000401')) and not ag_membro_desc(pb(), ag_chave('11900000402'))
  and not ag_membro_desc(pb(), ag_chave('11900000403')) and not ag_membro_desc(pb(), null) and not ag_membro_desc(pb(), ''));
update ag_config set desconto_clube_atraso = true where barbearia_id = pb();
select chk('membro: com "desconto também em atraso" ligado, o atrasado ganha; cancelado ou excluído nunca',
  ag_membro_desc(pb(), ag_chave('11900000402'))
  and not exists(select 1 from ag_assinantes s where s.barbearia_id = pb() and (s.excluido or s.status not in ('ativo', 'inadimplente'))
                   and ag_membro_desc(pb(), s.telefone_chave)
                   and not exists(select 1 from ag_assinantes s2 where s2.barbearia_id = pb() and s2.telefone_chave = s.telefone_chave
                                    and not s2.excluido and s2.status in ('ativo', 'inadimplente'))));
update ag_config set desconto_clube_atraso = false where barbearia_id = pb();
insert into pf_r values ('b1', ag_agendar(pb(), bid('Saulo'), pf_dia(), '09:00', 'Mário Membro', '(11) 90000-0401',
  pf_s('Corte de cabelo'), pf_s('Sobrancelha'))::jsonb);
select chk('site: membro em dia marca corte (40 - 10% = 36) e adicional (10 - 50% = 5)',
  pf_ok('b1') and pf_preco(pf_id('b1'), 'Corte de cabelo') = 36 and pf_preco(pf_id('b1'), 'Sobrancelha') = 5, pfr('b1'));
insert into pf_r values ('b2', tt('agendar', jsonb_build_object('barbeiro_id', bid('Rangel'), 'data', pf_dia(), 'inicio', '09:00',
  'servicos', jsonb_build_array(pf_s('Corte de cabelo'), pf_s('Barba')), 'cliente_nome', 'Mário Membro', 'cliente_telefone', '11900000401')));
select chk('painel: membro em dia com o Rangel: corte do preço dele (50 - 10% = 45) e barba (38 - 12,5% = 33,25)',
  pf_ok('b2') and pf_preco(pf_ag('b2'), 'Corte de cabelo') = 45 and pf_preco(pf_ag('b2'), 'Barba') = 33.25, pfr('b2'));
insert into pf_r values ('b3', tt('agendar', jsonb_build_object('barbeiro_id', bid('Gustavo'), 'data', pf_dia(), 'inicio', '09:00',
  'servicos', jsonb_build_array(pf_s('Corte de cabelo'), pf_s('Barba')), 'cliente_nome', 'Nina Atrasada', 'cliente_telefone', '11900000402',
  'atraso_ok', true)));
select chk('painel: membro em atraso paga o preço cheio (40 e 38)',
  pf_ok('b3') and pf_preco(pf_ag('b3'), 'Corte de cabelo') = 40 and pf_preco(pf_ag('b3'), 'Barba') = 38, pfr('b3'));
update ag_config set desconto_clube_atraso = true where barbearia_id = pb();
insert into pf_r values ('b4', tt('agendar', jsonb_build_object('barbeiro_id', bid('Gustavo'), 'data', pf_dia(), 'inicio', '10:30',
  'servicos', jsonb_build_array(pf_s('Corte de cabelo')), 'cliente_nome', 'Nina Atrasada', 'cliente_telefone', '11900000402',
  'atraso_ok', true)));
select chk('painel: com o desconto também em atraso ligado, a Nina paga 36',
  pf_ok('b4') and pf_preco(pf_ag('b4'), 'Corte de cabelo') = 36, pfr('b4'));
update ag_config set desconto_clube_atraso = false where barbearia_id = pb();
insert into pf_r values ('b5', tt('comanda_salvar', jsonb_build_object('id', pf_ag('b2'),
  'servicos', jsonb_build_array(pf_s('Corte de cabelo'), pf_s('Barba'), pf_s('Sobrancelha')))));
select chk('comanda: serviço acrescentado na comanda do membro sai com desconto (sobrancelha 5); os outros ficam como estavam',
  pf_ok('b5') and pf_preco(pf_ag('b2'), 'Sobrancelha') = 5 and pf_preco(pf_ag('b2'), 'Corte de cabelo') = 45
  and pf_preco(pf_ag('b2'), 'Barba') = 33.25, pfr('b5'));
insert into pf_r values ('b6', tt('remarcar', jsonb_build_object('id', pf_id('b1'), 'barbeiro_id', bid('Rangel'),
  'data', pf_dia(), 'inicio', '10:30')));
select chk('remarcar: membro trocado para o Rangel paga o preço dele com desconto (45); o adicional continua 5',
  pf_ok('b6') and pf_preco(pf_id('b1'), 'Corte de cabelo') = 45 and pf_preco(pf_id('b1'), 'Sobrancelha') = 5, pfr('b6'));
insert into pf_r values ('b7', tt('remarcar', jsonb_build_object('id', pf_id('a1'), 'barbeiro_id', bid('Rangel'),
  'data', pf_dia(), 'inicio', '18:15')));
select chk('remarcar: quem não é do clube trocado para o Rangel paga o preço cheio dele (50)',
  pf_ok('b7') and pf_preco(pf_id('a1'), 'Corte de cabelo') = 50, pfr('b7'));
select chk('dia: o painel sabe quem tem desconto de membro (Mário sim; Nina em atraso e Ana avulsa não)',
  (pf_dia_ag(pf_dia(), pf_id('b1'))->>'desc_membro')::boolean and (pf_dia_ag(pf_dia(), pf_ag('b2'))->>'desc_membro')::boolean
  and not (pf_dia_ag(pf_dia(), pf_ag('b3'))->>'desc_membro')::boolean and not (pf_dia_ag(pf_dia(), pf_id('a1'))->>'desc_membro')::boolean,
  jsonb_build_array(pf_dia_ag(pf_dia(), pf_id('b1')), pf_dia_ag(pf_dia(), pf_ag('b3'))));

-- ---------------------------------------------------------------- 4) o site reconhece: desconto e limite do clube
insert into pf_r values ('r1', ag_reconhecer(pb(), '(11) 90000-0401')::jsonb);
insert into pf_r values ('r2', ag_reconhecer(pb(), '11900000402')::jsonb);
insert into pf_r values ('r3', ag_reconhecer(pb(), '11900000403')::jsonb);
select chk('reconhecer: Mário tem desconto, limite 2 e ainda não chegou no limite; Nina sem desconto; Ana não é do clube',
  (pfr('r1')->>'desconto')::boolean and (pfr('r1')->>'limite')::int = 2 and not (pfr('r1')->>'no_limite')::boolean
  and not (pfr('r2')->>'desconto')::boolean and not (pfr('r3')->>'assinante')::boolean and not (pfr('r3') ? 'no_limite'),
  jsonb_build_array(pfr('r1'), pfr('r2'), pfr('r3')));
insert into pf_r values ('k1', ag_agendar(pb(), bid('Saulo'), ag_hoje() + 1, pf_livre('Saulo', ag_hoje() + 1, 45),
  'Mário Membro', '11900000401', pf_s('Cabelo Clube'), null)::jsonb);
insert into pf_r values ('k2', ag_agendar(pb(), bid('Gustavo'), ag_hoje() + 2, pf_livre('Gustavo', ag_hoje() + 2, 45),
  'Mário Membro', '11900000401', pf_s('Cabelo Clube'), null)::jsonb);
insert into pf_r values ('r4', ag_reconhecer(pb(), '11900000401')::jsonb);
select chk('reconhecer: com 2 horários do clube nos próximos 7 dias, o site já sabe que está no limite',
  pf_ok('k1') and pf_ok('k2') and (pfr('r4')->>'no_limite')::boolean, jsonb_build_array(pfr('k1'), pfr('k2'), pfr('r4')));
select chk('reconhecer: só diz sim ou não (não mostra os dias nem as horas dos horários)',
  position(to_char(ag_hoje() + 1, 'YYYY-MM-DD') in pfr('r4')::text) = 0
  and position(to_char(ag_hoje() + 2, 'YYYY-MM-DD') in pfr('r4')::text) = 0
  and position(to_char(ag_hoje() + 1, 'DD/MM') in pfr('r4')::text) = 0, pfr('r4'));
insert into pf_r values ('k3', ag_agendar(pb(), bid('Saulo'), ag_hoje() + 3, pf_livre('Saulo', ag_hoje() + 3, 45),
  'Mário Membro', '11900000401', pf_s('Cabelo Clube'), null)::jsonb);
select chk('limite: o terceiro horário do clube continua recusado (mesma conta do site)', pf_mot('k3') = 'limite_clube', pfr('k3'));
update ag_agendamentos set status = 'cancelado' where id = pf_id('k2');
insert into pf_r values ('r5', ag_reconhecer(pb(), '11900000401')::jsonb);
select chk('reconhecer: desmarcou um, sai do limite', not (pfr('r5')->>'no_limite')::boolean, pfr('r5'));

-- ---------------------------------------------------------------- 5) quem tem horário no dia (popup da fila)
insert into pf_r values ('l1', ag_livres_dia(pb(), pf_dia(), pf_s('Corte de cabelo'))::jsonb);
select chk('livres: cada profissional do site que faz o serviço, com quantos horários livres tem e o primeiro',
  jsonb_array_length(pfr('l1')) > 0
  and exists(select 1 from jsonb_array_elements(pfr('l1')) e where e->>'barbeiro_id' = bid('Saulo')::text
               and (e->>'livres')::int > 0 and e->>'primeiro' ~ '^\d\d:\d\d$')
  and not exists(select 1 from jsonb_array_elements(pfr('l1')) e
                   join ag_barbeiros x on x.id::text = e->>'barbeiro_id' where not x.site or not x.ativo), pfr('l1'));
select chk('livres: quem não faz o serviço não aparece (o Rael não faz corte)',
  not exists(select 1 from jsonb_array_elements(pfr('l1')) e where e->>'barbeiro_id' = bid('Rael')::text), pfr('l1'));
select chk('livres: a conta bate com os horários livres de cada um',
  (select (e->>'livres')::int from jsonb_array_elements(pfr('l1')) e where e->>'barbeiro_id' = bid('Saulo')::text)
  = (select count(*) from ag_horarios_livres(pb(), bid('Saulo'), pf_dia(), 45)));
select chk('livres: com o adicional, soma o tempo dele (sem tempo não muda nada)',
  ag_livres_dia(pb(), pf_dia(), pf_s('Corte de cabelo'), pf_s('Sobrancelha'))::jsonb = pfr('l1')
  and (select sum((e->>'livres')::int) from jsonb_array_elements(ag_livres_dia(pb(), pf_dia(), pf_s('Corte de cabelo'),
         pf_s('Pezinho / acabamento'))::jsonb) e) < (select sum((e->>'livres')::int) from jsonb_array_elements(pfr('l1')) e));
select chk('livres: domingo e dia que já passou vêm com zero horários',
  (select coalesce(sum((e->>'livres')::int), 0) from jsonb_array_elements(ag_livres_dia(pb(), pf_dia(4), pf_s('Corte de cabelo'))::jsonb) e) = 0
  and (select coalesce(sum((e->>'livres')::int), 0) from jsonb_array_elements(ag_livres_dia(pb(), ag_hoje() - 1, pf_s('Corte de cabelo'))::jsonb) e) = 0);
select chk('livres: adicional no lugar do serviço, serviço no lugar do adicional ou vazio: lista vazia',
  ag_livres_dia(pb(), pf_dia(), pf_s('Sobrancelha'))::jsonb = '[]'::jsonb
  and ag_livres_dia(pb(), pf_dia(), pf_s('Corte de cabelo'), pf_s('Barba'))::jsonb = '[]'::jsonb
  and ag_livres_dia(pb(), pf_dia(), null)::jsonb = '[]'::jsonb
  and ag_livres_dia(gen_random_uuid(), pf_dia(), pf_s('Corte de cabelo'))::jsonb = '[]'::jsonb);

-- ---------------------------------------------------------------- 6) profissionais numa tela
insert into pf_r values ('f1', tt('profissional_salvar', jsonb_build_object(
  'barbeiro', pf_prof('Teo Prof', '(11) 90000-0410', jsonb_build_object('comissao_servico', 40,
     'servicos', jsonb_build_array(jsonb_build_object('servico_id', pf_s('Barba'), 'faz', false)))),
  'horarios', (select jsonb_agg(jsonb_build_object('dow', d, 'inicio', '09:00', 'fim', '18:00')) from generate_series(1, 6) d),
  'acesso', jsonb_build_object('ligado', true, 'senha', 'navalha1', 'perms', jsonb_build_object('agendar', true, 'config', false)))));
select chk('profissional: cria com dados, serviços, horário e acesso de uma vez; o usuário é o WhatsApp (DDD + 8 últimos)',
  pf_ok('f1') and (pf_barb('Teo Prof')).telefone = '(11) 90000-0410' and (pf_barb('Teo Prof')).comissao_servico = 40
  and not ag_faz((pf_barb('Teo Prof')).id, pf_s('Barba'))
  and (select count(*) from ag_horarios where barbeiro_id = (pf_barb('Teo Prof')).id and inicio = '09:00' and fim = '18:00') = 6
  and (pf_usu('Teo Prof')).login = '1100000410' and (pf_usu('Teo Prof')).ativo and (pf_usu('Teo Prof')).nome = 'Teo Prof'
  and ((pf_usu('Teo Prof')).perms->>'agendar')::boolean and not ((pf_usu('Teo Prof')).perms->>'config')::boolean, pfr('f1'));
insert into pf_tok values ('t1', te_entrar('(11) 90000-0410', 'navalha1')->>'token');
insert into pf_tok values ('t2', te_entrar('11900000410', 'navalha1')->>'token');
insert into pf_tok values ('t3', te_entrar('+55 11 90000-0410', 'navalha1')->>'token');
insert into pf_tok values ('t4', te_entrar('1100000410', 'navalha1')->>'token');
select chk('entrar: o profissional entra com o WhatsApp de qualquer jeito (com ou sem 9, +55, espaço, traço)',
  pft('t1') like 'S1.%' and pft('t2') like 'S1.%' and pft('t3') like 'S1.%' and pft('t4') like 'S1.%');
insert into pf_r values ('e1', te_entrar('(11) 90000-0410', 'errada99'));
select chk('entrar: senha errada não entra; a tentativa conta pelo número (não pelo jeito que foi digitado)',
  pf_mot('e1') = 'senha' and (select count(*) from ag_usuarios_falhas where barbearia_id = pb() and login = '1100000410') = 1, pfr('e1'));
insert into pf_r values ('e2', te_entrar('11900000499', 'navalha1'));
select chk('entrar: número que não tem acesso não entra', pf_mot('e2') = 'senha', pfr('e2'));
insert into pf_r values ('f2', tt('profissional_salvar', jsonb_build_object('barbeiro', pf_prof('Sem Zap', ''),
  'acesso', jsonb_build_object('ligado', true, 'senha', 'navalha1'))));
insert into pf_r values ('f3', tt('profissional_salvar', jsonb_build_object('barbeiro', pf_prof('Zap Curto', '123'))));
insert into pf_r values ('f4', tt('profissional_salvar', jsonb_build_object('barbeiro', pf_prof('Senha Curta', '11900000413'),
  'acesso', jsonb_build_object('ligado', true, 'senha', '12345'))));
insert into pf_r values ('f5', tt('profissional_salvar', jsonb_build_object('barbeiro', pf_prof('Zap Repetido', '11 90000-0410'),
  'acesso', jsonb_build_object('ligado', true, 'senha', 'navalha2'))));
select chk('profissional: acesso sem WhatsApp, WhatsApp incompleto, senha curta e WhatsApp de outro acesso são recusados',
  pf_mot('f2') = 'whatsapp_acesso' and pf_mot('f3') = 'whatsapp_prof' and pf_mot('f4') = 'senha_curta' and pf_mot('f5') = 'whatsapp_usado',
  jsonb_build_array(pfr('f2'), pfr('f3'), pfr('f4'), pfr('f5')));
select chk('profissional: recusado não cria nada (nem o profissional)',
  not exists(select 1 from ag_barbeiros where barbearia_id = pb() and nome in ('Sem Zap', 'Zap Curto', 'Senha Curta', 'Zap Repetido')));
insert into pf_r values ('f6', tt('profissional_salvar', jsonb_build_object(
  'barbeiro', pf_prof('Teo Renomeado', '(11) 90000-0410', jsonb_build_object('id', (pf_barb('Teo Prof')).id)),
  'horarios', jsonb_build_array(jsonb_build_object('dow', 1, 'inicio', '18:00', 'fim', '09:00')))));
select chk('profissional: horário errado desfaz tudo (o nome não muda)',
  pf_mot('f6') = 'horario_invalido' and (pf_barb('Teo Prof')).id is not null and (pf_barb('Teo Renomeado')).id is null, pfr('f6'));
insert into pf_r values ('f7', tt('profissional_salvar', jsonb_build_object(
  'barbeiro', pf_prof('Teo Prof', '(11) 90000-0414', jsonb_build_object('id', (pf_barb('Teo Prof')).id, 'comissao_servico', 40)))));
insert into pf_r values ('e3', te_entrar('11900000410', 'navalha1'));
insert into pf_r values ('e4', te_entrar('11 90000-0414', 'navalha1'));
select chk('profissional: trocou o WhatsApp, o usuário troca junto (o número antigo não entra mais, o novo entra)',
  pf_ok('f7') and (pf_usu('Teo Prof')).login = '1100000414' and pf_mot('e3') = 'senha' and pf_ok('e4'),
  jsonb_build_array(pfr('f7'), pfr('e3'), pfr('e4')));
insert into pf_r values ('f8', tt('profissional_salvar', jsonb_build_object(
  'barbeiro', pf_prof('Teo Prof', '', jsonb_build_object('id', (pf_barb('Teo Prof')).id)))));
select chk('profissional: quem tem acesso não fica sem WhatsApp', pf_mot('f8') = 'whatsapp_acesso'
  and (pf_barb('Teo Prof')).telefone = '(11) 90000-0414', pfr('f8'));
insert into pf_r values ('f9', tt('profissional_salvar', jsonb_build_object(
  'barbeiro', pf_prof('Teo Prof', '(11) 90000-0414', jsonb_build_object('id', (pf_barb('Teo Prof')).id)),
  'acesso', jsonb_build_object('ligado', false))));
insert into pf_r values ('e5', te_entrar('11900000414', 'navalha1'));
select chk('acesso: desligado, os aparelhos saem e não entra mais (as permissões ficam guardadas)',
  pf_ok('f9') and not (pf_usu('Teo Prof')).ativo and pf_mot('e5') = 'senha'
  and not exists(select 1 from ag_sessoes where usuario_id = (pf_usu('Teo Prof')).id)
  and ((pf_usu('Teo Prof')).perms->>'agendar')::boolean, jsonb_build_array(pfr('f9'), pfr('e5')));
insert into pf_r values ('f10', tt('profissional_salvar', jsonb_build_object(
  'barbeiro', pf_prof('Teo Prof', '(11) 90000-0414', jsonb_build_object('id', (pf_barb('Teo Prof')).id)),
  'acesso', jsonb_build_object('ligado', true))));
insert into pf_tok values ('t5', te_entrar('11900000414', 'navalha1')->>'token');
select chk('acesso: religado sem senha nova, continua a senha de antes', pf_ok('f10') and pft('t5') like 'S1.%', pfr('f10'));
insert into pf_r values ('f11', tt('profissional_salvar', jsonb_build_object(
  'barbeiro', pf_prof('Teo Prof', '(11) 90000-0414', jsonb_build_object('id', (pf_barb('Teo Prof')).id)),
  'acesso', jsonb_build_object('ligado', true, 'senha', 'tesoura2'))));
insert into pf_tok values ('t6', te_entrar('11900000414', 'tesoura2')->>'token');
select chk('acesso: senha nova tira os aparelhos conectados (e a senha nova entra)', pf_ok('f11')
  and te(pft('t5'), 'dados')->>'motivo' = 'senha' and pft('t6') like 'S1.%', pfr('f11'));

-- ---------------------------------------------------------------- 7) o que a equipe pode na ficha
insert into pf_r values ('g1', tt('profissional_salvar', jsonb_build_object(
  'barbeiro', pf_prof('Ugo Prof', '11900000411'),
  'acesso', jsonb_build_object('ligado', true, 'senha', 'pente123', 'perms', jsonb_build_object('config', true, 'agendar', true)))));
insert into pf_tok values ('u1', te_entrar('11900000411', 'pente123')->>'token');
select chk('equipe: Ugo (com Configurações) entra pelo WhatsApp', pf_ok('g1') and pft('u1') like 'S1.%', pfr('g1'));
insert into pf_r values ('g2', te(pft('u1'), 'profissional_salvar', jsonb_build_object(
  'barbeiro', (pf_prof('Teo Prof', 'x', jsonb_build_object('id', (pf_barb('Teo Prof')).id, 'apelido', 'Teozinho'))) - 'telefone')));
select chk('equipe: quem tem Configurações edita o colega; sem o WhatsApp (ele não recebe), o número fica como estava',
  pf_ok('g2') and (pf_barb('Teo Prof')).apelido = 'Teozinho' and (pf_barb('Teo Prof')).telefone = '(11) 90000-0414'
  and (pf_usu('Teo Prof')).login = '1100000414', pfr('g2'));
insert into pf_r values ('g3', te(pft('u1'), 'profissional_salvar', jsonb_build_object(
  'barbeiro', pf_prof('Teo Prof', '11900000415', jsonb_build_object('id', (pf_barb('Teo Prof')).id)))));
select chk('equipe: o WhatsApp de um colega com acesso (é o usuário dele) só o dono troca',
  pf_mot('g3') = 'permissao' and (pf_barb('Teo Prof')).telefone = '(11) 90000-0414', pfr('g3'));
insert into pf_r values ('g4', te(pft('u1'), 'profissional_salvar', jsonb_build_object(
  'barbeiro', pf_prof('Teo Prof', '(11) 90000-0414', jsonb_build_object('id', (pf_barb('Teo Prof')).id)),
  'acesso', jsonb_build_object('ligado', true, 'senha', 'invadir1', 'perms', jsonb_build_object('config', true)))));
select chk('equipe: acesso de outra pessoa (senha e permissões) só o dono mexe',
  pf_mot('g4') = 'permissao' and not ((pf_usu('Teo Prof')).perms->>'config')::boolean, pfr('g4'));
insert into pf_r values ('g5', te(pft('u1'), 'profissional_salvar', jsonb_build_object(
  'barbeiro', pf_prof('Ugo Prof', '(11) 90000-0416', jsonb_build_object('id', (pf_barb('Ugo Prof')).id)))));
insert into pf_r values ('g5b', te(pft('u1'), 'dados'));
select chk('equipe: o próprio WhatsApp a pessoa troca (e continua conectada)',
  pf_ok('g5') and (pf_usu('Ugo Prof')).login = '1100000416' and pf_ok('g5b'), pfr('g5'));
insert into pf_r values ('g6', te(pft('t6'), 'profissional_salvar', jsonb_build_object(
  'barbeiro', pf_prof('Teo Prof', '(11) 90000-0414', jsonb_build_object('id', (pf_barb('Teo Prof')).id)))));
select chk('equipe: sem Configurações não edita ficha nenhuma', pf_mot('g6') = 'permissao', pfr('g6'));
select chk('equipe: a lista de acessos mostra o WhatsApp de cada um',
  (select e->>'telefone' = '(11) 90000-0414' from jsonb_array_elements(tt('equipe')->'itens') e where e->>'nome' = 'Teo Prof'));

-- ---------------------------------------------------------------- 8) recepção e gerente também entram com o WhatsApp
insert into pf_r values ('h1', tt('usuario_salvar', jsonb_build_object('nome', 'Recepção Prof', 'whatsapp', '(11) 90000-0412',
  'senha', 'balcao12', 'perms', jsonb_build_object('agendar', false, 'finalizar', false, 'clientes', false, 'remarcar', false,
  'bloquear', false, 'faturamento', false))));
insert into pf_tok values ('r1', te_entrar('11 90000-0412', 'balcao12')->>'token');
select chk('recepção: o usuário é o WhatsApp; entra com ele',
  pf_ok('h1') and (select login = '1100000412' and telefone = '(11) 90000-0412' from ag_usuarios where id = pf_id('h1'))
  and pft('r1') like 'S1.%', pfr('h1'));
insert into pf_r values ('h2', tt('usuario_salvar', jsonb_build_object('nome', 'Outra', 'whatsapp', '11900000414', 'senha', 'balcao12')));
insert into pf_r values ('h3', tt('usuario_salvar', jsonb_build_object('nome', 'Outra', 'whatsapp', '1234', 'senha', 'balcao12')));
select chk('recepção: WhatsApp que já é usuário de alguém ou incompleto é recusado',
  pf_mot('h2') = 'whatsapp_usado' and pf_mot('h3') = 'whatsapp_acesso', jsonb_build_array(pfr('h2'), pfr('h3')));
insert into pf_r values ('h4', tt('profissional_salvar', jsonb_build_object(
  'barbeiro', pf_prof('Teo Prof', '11 90000-0412', jsonb_build_object('id', (pf_barb('Teo Prof')).id)))));
select chk('profissional: o WhatsApp da recepção não vira usuário de outro', pf_mot('h4') = 'whatsapp_usado'
  and (pf_barb('Teo Prof')).telefone = '(11) 90000-0414', pfr('h4'));

-- ---------------------------------------------------------------- 9) sugestão de clientes ao agendar
select chk('sugestão: pelo nome (sem acento, qualquer palavra): Mário, do clube, com o plano e os serviços dele',
  (select (e->>'assinante')::boolean and e->>'plano' = 'Plano Prof Cabelo' and (e->>'desconto')::boolean
          and not (e->>'atraso')::boolean and e->'plano_servicos' = jsonb_build_array(pf_s('Cabelo Clube'))
     from jsonb_array_elements(pf_sug('mario')->'itens') e where e->>'nome' = 'Mário Membro')
  and 'Mário Membro' = any(pf_sug_nomes('membro mar')), pf_sug('mario'));
select chk('sugestão: assinante que nunca marcou também aparece',
  'Otávio Só Clube' = any(pf_sug_nomes('otavio')), pf_sug('otavio'));
select chk('sugestão: em atraso aparece marcado (sem desconto)',
  (select (e->>'atraso')::boolean and not (e->>'desconto')::boolean
     from jsonb_array_elements(pf_sug('nina')->'itens') e where e->>'nome' = 'Nina Atrasada'), pf_sug('nina'));
select chk('sugestão: pelos números (4 ou mais), com ou sem o 9, com DDD ou formatado',
  'Ana Avulsa' = any(pf_sug_nomes('0403')) and (pf_sug_nomes('(11) 90000-0401'))[1] = 'Mário Membro'
  and (pf_sug_nomes('1100000401'))[1] = 'Mário Membro' and (pf_sug_nomes('11 9 0000 0401'))[1] = 'Mário Membro');
select chk('sugestão: quem não é do clube vem sem plano',
  (select not (e->>'assinante')::boolean and jsonb_typeof(e->'plano') = 'null'
     from jsonb_array_elements(pf_sug('0403')->'itens') e where e->>'nome' = 'Ana Avulsa'));
select chk('sugestão: menos de 2 letras ou de 4 números não procura; no máximo 8',
  cardinality(pf_sug_nomes('a')) = 0 and cardinality(pf_sug_nomes('12')) = 0 and cardinality(pf_sug_nomes('')) = 0
  and cardinality(pf_sug_nomes('cliente')) between 1 and 8 and pf_ok_j(pf_sug('a')));
insert into pf_r values ('q1', te(pft('t6'), 'cli_sugerir', '{"busca":"mario"}'));
insert into pf_r values ('q2', te(pft('r1'), 'cli_sugerir', '{"busca":"mario"}'));
select chk('sugestão: quem marca horário vê as sugestões; quem não marca, não fecha comanda e não vê clientes, não',
  pf_ok('q1') and jsonb_array_length(pfr('q1')->'itens') > 0 and pf_mot('q2') = 'permissao', jsonb_build_array(pfr('q1'), pfr('q2')));

-- ---------------------------------------------------------------- 10) segurança
select chk('segurança: o site (anon) não chama a sugestão de clientes, a ficha do profissional nem as contas de desconto',
  not has_function_privilege('anon', 'ag_x_cli_sugerir(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_x_profissional_salvar(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_membro_desc(uuid,text)', 'execute')
  and not has_function_privilege('anon', 'ag_preco_m(uuid,uuid,boolean)', 'execute')
  and not has_function_privilege('anon', 'ag_preco_prod_m(uuid,boolean)', 'execute')
  and not has_function_privilege('authenticated', 'ag_x_profissional_salvar(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_pct_ok(text)', 'execute')
  and not has_function_privilege('anon', 'ag_parece_fone(text)', 'execute'));
select chk('segurança: o site pergunta quem tem horário no dia e lê o desconto e o "sem tempo" dos serviços; o WhatsApp do profissional continua fechado',
  has_function_privilege('anon', 'ag_livres_dia(uuid,date,uuid,uuid)', 'execute')
  and has_column_privilege('anon', 'ag_servicos', 'sem_tempo', 'select')
  and has_column_privilege('anon', 'ag_servicos', 'desconto_clube', 'select')
  and not has_column_privilege('anon', 'ag_barbeiros', 'telefone', 'select')
  and not has_table_privilege('anon', 'ag_usuarios', 'select'));
select chk('segurança: a equipe não recebe o WhatsApp dos colegas nos dados do painel',
  (select bool_and(case when e->>'id' = (pf_barb('Ugo Prof')).id::text then e ? 'telefone' else not (e ? 'telefone') end)
     from jsonb_array_elements(pfr('g5b')->'barbeiros') e));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
