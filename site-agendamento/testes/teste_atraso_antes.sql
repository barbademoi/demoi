\set QUIET on
-- ===== 011, parte 1: dados "de antes" para conferir a limpeza dos encaixes =====
-- Roda numa barbearia de TESTE separada (só no banco local). Depois deste arquivo o
-- rodar.sh aplica a 011 de novo (ela pode rodar de novo) e o teste_atraso.sql confere.
insert into ag_admin(barbearia_id, pin_hash)
values ('c1abe000-0000-4000-8000-000000000011', extensions.crypt('TROQUE-ESTA-SENHA', extensions.gen_salt('bf')))
on conflict (barbearia_id) do nothing;
insert into ag_config(barbearia_id, clube_limite) values ('c1abe000-0000-4000-8000-000000000011', 20) on conflict do nothing;
insert into ag_barbeiros(barbearia_id, nome, ordem) values ('c1abe000-0000-4000-8000-000000000011', 'Barbeiro Atraso', 1);
insert into ag_horarios(barbeiro_id, dow, inicio, fim)
select b.id, g, '08:00', '19:00' from ag_barbeiros b, generate_series(0, 6) g
 where b.barbearia_id = 'c1abe000-0000-4000-8000-000000000011';
insert into ag_servicos(barbearia_id, nome, duracao_min, preco, is_clube) values
  ('c1abe000-0000-4000-8000-000000000011', 'Cabelo Clube A', 45, 0, true),
  ('c1abe000-0000-4000-8000-000000000011', 'Corte A', 30, 40, false);
insert into ag_planos(barbearia_id, nome, preco, servicos, ordem)
values ('c1abe000-0000-4000-8000-000000000011', 'Clube A', 100,
        array[(select id from ag_servicos where barbearia_id = 'c1abe000-0000-4000-8000-000000000011' and is_clube)], 1);
insert into ag_bloqueios(barbearia_id, barbeiro_id, data, inicio, fim, motivo)
select 'c1abe000-0000-4000-8000-000000000011', b.id, ag_hoje() + 2, '12:00', '13:00', 'Almoço'
  from ag_barbeiros b where b.barbearia_id = 'c1abe000-0000-4000-8000-000000000011';

-- antes da 011, todo agendamento feito com "Encaixe" ficava marcado, mesmo em horário normal
insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim,
                            duracao_min, is_clube, origem, encaixe, status)
select 'c1abe000-0000-4000-8000-000000000011', b.id, x.nome, x.tel, ag_chave(x.tel), ag_hoje() + 2,
       x.ini::time, x.fim::time, 30, false, 'painel', true, x.st
  from ag_barbeiros b, (values
    ('Encaixe Normal',    '11900000290', '09:00', '09:30', 'confirmado'),  -- horário normal: perde a etiqueta
    ('Encaixe Concluido', '11900000296', '16:00', '16:30', 'concluido'),   -- normal e já atendido: perde também
    ('Encaixe Cedo',      '11900000291', '07:00', '07:30', 'confirmado'),  -- antes do expediente: continua
    ('Encaixe Tarde',     '11900000292', '18:45', '19:15', 'confirmado'),  -- passa do fechamento: continua
    ('Encaixe Choque A',  '11900000293', '10:00', '10:30', 'confirmado'),  -- um em cima do outro: continuam
    ('Encaixe Choque B',  '11900000294', '10:15', '10:45', 'confirmado'),
    ('Encaixe Bloqueio',  '11900000297', '12:00', '12:30', 'confirmado'),  -- em cima do almoço: continua
    ('Encaixe Cancelado', '11900000295', '14:00', '14:30', 'cancelado')    -- fora da agenda: não mexe
  ) x(nome, tel, ini, fim, st)
 where b.barbearia_id = 'c1abe000-0000-4000-8000-000000000011';

-- avisos do painel antes de rodar a 011 de novo (a limpeza não pode criar aviso)
create temp table atr_ref as
select (select count(*) from ag_notificacoes where barbearia_id = 'c1abe000-0000-4000-8000-000000000011') n_avisos,
       (select max(atualizado_em) from ag_agendamentos where barbearia_id = 'c1abe000-0000-4000-8000-000000000011') atualizado;
