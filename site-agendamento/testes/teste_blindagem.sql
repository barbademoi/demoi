\set QUIET on
-- ===== 065: blindagem (sessões, travas por aparelho, limites do site, painel principal) =====
-- Tudo inventado. Usa tt e chk (teste_local.sql). Telefones 1190000650x.
truncate res;
create or replace function blb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
create or replace function blip(p text) returns void language sql as $$ select set_config('request.headers', case when p is null then '' else json_build_object('cf-connecting-ip', p)::text end, false) $$;
create temp table blr(k text primary key, v jsonb);
create or replace function bl(p text) returns jsonb language sql as $$ select v from blr where k = p $$;
delete from ag_admin_falhas;

insert into blr select 'usu', tt('usuario_salvar', '{"nome":"Bl Equipe","login":"blequipe","senha":"abc12345","perms":{}}');
insert into blr select 'eq', ag_painel_entrar(blb(), 'blequipe', 'abc12345', 'x');
insert into blr select 'eqre', ag_adm_login(blb(), bl('eq')->>'token')::jsonb;
select chk('065 equipe: recarregar o painel continua dentro e não conta erro contra o dono',
  (bl('eqre')->>'ok')::boolean and (select count(*) = 0 from ag_admin_falhas), bl('eqre'));
insert into blr select 'eqruim', ag_adm_login(blb(), 'S1.inventado')::jsonb;
select chk('065 sessão inventada não entra nem conta como senha do dono', not (bl('eqruim')->>'ok')::boolean and (select count(*) = 0 from ag_admin_falhas));

insert into blr select 'd', ag_dono_entrar(blb(), 'TROQUE-ESTA-SENHA', 'ap1')::jsonb;
insert into blr select 'dd', ag_adm(blb(), bl('d')->>'token', 'dados', '{}');
select chk('065 dono: entra com sessão, sem guardar a senha nem o código em aberto', (bl('dd')->>'ok')::boolean and bl('d')->>'token' like 'D1.%'
  and not exists(select 1 from ag_dono_sessoes where token_hash = bl('d')->>'token') and ag_eu(blb(), bl('d')->>'token')->>'papel' = 'dono');
select chk('065 dono: sessão de outra barbearia ou inventada não vale', ag_eu(gen_random_uuid(), bl('d')->>'token') is null and ag_eu(blb(), 'D1.x') is null);
select chk('065 dono: a sessão não serve de senha para abrir outra', ag_dono_entrar(blb(), bl('d')->>'token')->>'motivo' = 'senha');
select chk('065 senha nova: sessão inventada ou da equipe não cria', ag_adm_trocar_senha(blb(), 'D1.inventado', 'novasenha99')->>'motivo' = 'senha'
  and ag_adm_trocar_senha(blb(), bl('eq')->>'token', 'novasenha99')->>'motivo' = 'permissao');

-- outra pessoa errando a senha
select blip('203.0.113.7');
do $$ begin for i in 1..12 loop perform ag_dono_entrar(blb(), 'errada' || i); end loop; end $$;
insert into blr select 'atq', ag_dono_entrar(blb(), 'TROQUE-ESTA-SENHA')::jsonb;
select chk('065 trava: quem errou 10 vezes fica bloqueado', bl('atq')->>'motivo' = 'bloqueado' and (select count(*) = 10 from ag_admin_falhas), bl('atq'));
select blip('203.0.113.8');
insert into blr select 'outro', ag_dono_entrar(blb(), 'TROQUE-ESTA-SENHA')::jsonb;
select chk('065 trava: o dono, em outro aparelho, entra normalmente', (bl('outro')->>'ok')::boolean, bl('outro'));
insert into ag_admin_falhas(barbearia_id, ip_hash) select blb(), 'robo' || i from generate_series(1, 120) i;
insert into blr select 'geral', ag_dono_entrar(blb(), 'TROQUE-ESTA-SENHA')::jsonb;
insert into blr select 'dentro', ag_adm(blb(), bl('d')->>'token', 'dados', '{}');
select chk('065 trava geral: ninguém entra com senha, mas quem já está dentro continua', bl('geral')->>'motivo' = 'bloqueado' and (bl('dentro')->>'ok')::boolean);
delete from ag_admin_falhas;

insert into blr select 'sai', ag_dono_sair(blb(), bl('outro')->>'token')::jsonb;
select chk('065 sair: aquela sessão para de valer e as outras não', ag_eu(blb(), bl('outro')->>'token') is null and ag_eu(blb(), bl('d')->>'token') is not null);
insert into blr select 'troca', ag_adm_trocar_senha(blb(), 'TROQUE-ESTA-SENHA', 'outra-senha-1')::jsonb;
select chk('065 trocar a senha tira todos os aparelhos do dono', (bl('troca')->>'ok')::boolean and ag_eu(blb(), bl('d')->>'token') is null);
insert into blr select 'd2', ag_dono_entrar(blb(), 'outra-senha-1')::jsonb;
insert into blr select 'volta', ag_adm_trocar_senha(blb(), bl('d2')->>'token', 'TROQUE-ESTA-SENHA')::jsonb;
select chk('065 dono que já está dentro cria senha nova sem a antiga, e entra com ela', (bl('volta')->>'ok')::boolean
  and ag_eu(blb(), bl('d2')->>'token') is null and (ag_dono_entrar(blb(), 'TROQUE-ESTA-SENHA')->>'ok')::boolean and ag_dono_entrar(blb(), 'outra-senha-1')->>'motivo' = 'senha');

-- site
create temp table blx as select b.id barb, s.id serv, ag_hoje() + 40 dia from ag_barbeiros b, ag_servicos s
 where b.barbearia_id = blb() and b.ativo and b.site and s.barbearia_id = blb() and s.nome = 'Corte de cabelo' order by b.ordem limit 1;
create temp table bla as select dias_a_frente from ag_config where barbearia_id = blb();
insert into blr select 'cfg', tt('config_salvar', '{"site_max_por_telefone":3,"dias_a_frente":60}');
delete from ag_uso;
create or replace function blm(n int, tel text) returns jsonb language plpgsql as $$
declare x blx; d date; h text; r jsonb; begin
  select * into x from blx;
  for i in 0..15 loop d := x.dia + i;
    select min(z) into h from ag_horarios_site(blb(), x.barb, d, ag_dur(x.barb, x.serv), true) z; exit when h is not null; end loop;
  r := ag_agendar(blb(), x.barb, d, h::time, 'Bl Teste ' || n, tel, x.serv, null, null)::jsonb; return r; end $$;
do $$ begin for i in 1..4 loop insert into blr values ('m' || i, blm(i, '11900006501')); end loop; end $$;
select chk('065 site: até o limite marca; o seguinte é recusado com o motivo', (bl('m3')->>'ok')::boolean and bl('m4')->>'motivo' = 'limite_telefone', bl('m1') || bl('m4'));
insert into blr values ('mo', blm(5, '11900006502'));
select chk('065 site: outro telefone continua marcando', (bl('mo')->>'ok')::boolean, bl('mo'));
insert into blr select 'p0', tt('config_salvar', '{"site_max_por_telefone":0}');
insert into blr values ('m5', blm(6, '11900006501'));
select chk('065 site: 0 = sem limite', (bl('m5')->>'ok')::boolean, bl('m5'));
insert into ag_uso(barbearia_id, tipo, ip_hash) select blb(), 'marcar', ag_ip_hash() from generate_series(1, 30);
insert into blr values ('m6', blm(7, '11900006503'));
select blip('203.0.113.9');
insert into blr values ('m7', blm(8, '11900006503'));
select chk('065 site: aparelho que marcou demais para; outro aparelho não', bl('m6')->>'motivo' = 'limite_aparelho' and (bl('m7')->>'ok')::boolean, bl('m6') || bl('m7'));
insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, status, desde) values (blb(), 'Bl Clube', '11900006509', ag_chave('11900006509'), 'ativo', ag_hoje());
select chk('065 consulta: reconhece o assinante', (ag_reconhecer(blb(), '11900006509')->>'assinante')::boolean);
insert into ag_uso(barbearia_id, tipo, ip_hash) select blb(), 'consulta', ag_ip_hash() from generate_series(1, 120);
select chk('065 consulta: quem consulta demais não descobre mais nada', not (ag_reconhecer(blb(), '11900006509')->>'assinante')::boolean);
insert into blr select 'prot', tt('config_salvar', '{"site_protecao":false}');
select chk('065 proteção desligada nas Configurações: volta a consultar', (ag_reconhecer(blb(), '11900006509')->>'assinante')::boolean);
select chk('065 configuração fora da faixa é recusada', tt('config_salvar', '{"site_max_por_telefone":999}')->>'motivo' = 'site_max_por_telefone');

-- painel principal
insert into blr select 'pp', tt('config_salvar', '{"painel_principal":true}');
insert into blr select 'fut', tt('fut_importar', '{"agendamentos":[]}');
insert into blr select 'as', tt('as_importar', jsonb_build_object('parte', 'lote', 'arquivo', 'x', 'de', ag_hoje() - 5, 'ate', ag_hoje() + 5));
select chk('065 principal: horários de lá não entram', bl('fut')->>'motivo' = 'painel_principal' and bl('as')->>'motivo' = 'painel_principal', bl('fut') || bl('as'));
insert into blr select 'as2', tt('as_importar', jsonb_build_object('parte', 'lote', 'arquivo', 'x', 'de', ag_hoje() - 40, 'ate', ag_hoje() - 20));
select chk('065 principal: o que já passou ainda entra', bl('as2')->>'motivo' is distinct from 'painel_principal', bl('as2'));
insert into blr select 'pp2', tt('config_salvar', '{"painel_principal":false}');
insert into blr select 'fut2', tt('fut_importar', '{"agendamentos":[]}');
select chk('065 principal desligado: volta a trazer', bl('fut2')->>'motivo' is distinct from 'painel_principal', bl('fut2'));

select chk('065 funções do primeiro painel fechadas para o público; as que o painel usa, abertas',
  not has_function_privilege('anon', 'ag_adm_cancelar(uuid,text,uuid)', 'execute') and not has_function_privilege('anon', 'ag_uso_ok(uuid,text,int,boolean)', 'execute')
  and has_function_privilege('anon', 'ag_dono_entrar(uuid,text,text)', 'execute') and has_function_privilege('anon', 'ag_adm_login(uuid,text)', 'execute')
  and not has_table_privilege('anon', 'ag_dono_sessoes', 'select'));

-- limpa
select blip(null);
delete from ag_agendamentos where cliente_nome like 'Bl Teste%';
delete from ag_clientes where nome like 'Bl Teste%';
delete from ag_assinantes where nome = 'Bl Clube';
delete from ag_usuarios where login = 'blequipe';
delete from ag_uso; delete from ag_dono_sessoes; delete from ag_admin_falhas;
update ag_config set site_protecao = true, site_max_por_telefone = 5, dias_a_frente = (select dias_a_frente from bla) where barbearia_id = blb();
select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
