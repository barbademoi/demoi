-- ============================================================================
-- Seed da Demôi (barbearia_id 60cd4fbd-dc1b-45ba-97d1-052cb6c191c7).
-- Aplicado no banco via migração ag_seed_demoi. Idempotente.
-- Obs.: os telefones de assinante aqui são PLACEHOLDERS. Os números de teste
-- reais do Carlos foram semeados direto no banco (não vão pro Git).
-- A lista real de assinantes virá da importação do Agenda Serviço.
-- ============================================================================
\set bar '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'

-- config
insert into ag_config(barbearia_id) values (:'bar')
on conflict (barbearia_id) do nothing;

-- barbeiros ativos copiados de barbeiros (vínculo em barbeiro_ref)
insert into ag_barbeiros(barbearia_id, barbeiro_ref, nome, apelido, foto_url, ordem, ativo)
select b.barbearia_id, b.id, b.nome, split_part(b.nome,' ',1), b.foto_url,
       (row_number() over(order by b.nome))::int, true
from barbeiros b
where b.barbearia_id = :'bar' and b.ativo and b.tipo='barbeiro'
  and not exists(select 1 from ag_barbeiros a where a.barbeiro_ref = b.id);

-- serviços (clube, avulsos, adicionais) — preços/durações de referência
insert into ag_servicos(barbearia_id,nome,duracao_min,preco,is_clube,is_adicional,categoria,ordem)
select :'bar', x.nome, x.dur, x.preco, x.clube, x.adic, x.cat, x.ord
from (values
 ('Cabelo Clube',45,0::numeric,true,false,'clube',1),
 ('Barba Clube',45,0,true,false,'clube',2),
 ('Cabelo + Barba Clube',60,0,true,false,'clube',3),
 ('Corte de cabelo',45,40,false,false,'corte',4),
 ('Barba',45,38,false,false,'barba',5),
 ('Cabelo + Barba',60,70,false,false,'combo',6),
 ('Corte infantil (0 a 5 anos)',45,38,false,false,'corte',7),
 ('Sobrancelha',10,10,false,true,'adicional',8),
 ('Pezinho / acabamento',15,15,false,true,'adicional',9),
 ('Depilação nasal',10,15,false,true,'adicional',10)
) as x(nome,dur,preco,clube,adic,cat,ord)
where not exists(select 1 from ag_servicos s where s.barbearia_id = :'bar' and s.nome = x.nome);

-- horários: seg-sáb, 08:30-12:00 e 13:30-19:00 (almoço no vão) p/ cada barbeiro ativo
insert into ag_horarios(barbeiro_id,dow,inicio,fim)
select a.id, d.dow, i.inicio, i.fim
from ag_barbeiros a
cross join (values (1),(2),(3),(4),(5),(6)) as d(dow)
cross join (values (time '08:30', time '12:00'), (time '13:30', time '19:00')) as i(inicio,fim)
where a.barbearia_id = :'bar' and a.ativo
  and not exists(select 1 from ag_horarios h where h.barbeiro_id=a.id and h.dow=d.dow and h.inicio=i.inicio);

-- assinantes de TESTE (placeholders — troque pelos números reais de teste)
insert into ag_assinantes(barbearia_id,nome,telefone,telefone_chave,plano,status)
select :'bar', x.nome, x.tel, ag_chave(x.tel), x.plano, 'ativo'
from (values
 ('Cliente Teste 1','35900000001','Cabelo + Barba Clube'),
 ('Cliente Teste 2','35900000002','Cabelo Clube')
) as x(nome,tel,plano)
on conflict (barbearia_id, telefone_chave) do nothing;
