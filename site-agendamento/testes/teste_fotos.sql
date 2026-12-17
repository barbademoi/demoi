\set QUIET on
-- ===== Foto de cada serviço e adicional (030) =====
-- Roda depois de teste_promocoes.sql, com a 030 aplicada logo antes.
-- Usa tt e chk (teste_local.sql) e te/te_entrar (teste_equipe.sql), que continuam valendo nesta sessão.
-- A Lu Equipe (11900000520, senha tesoura5, sem Configurações) vem de teste_vagas_credito.sql.
-- As fotos de mentira são montadas aqui mesmo, a partir dos primeiros bytes de cada formato.
-- O que muda o banco fica numa instrução e a conferência na seguinte.
truncate res;
create temp table ft_r(k text primary key, v jsonb);
create or replace function ftr(p text) returns jsonb language sql as $$ select v from ft_r where k = p $$;
create or replace function ftok(k text) returns boolean language sql as $$ select coalesce((ftr(k)->>'ok')::boolean, false) $$;
create or replace function ftmot(k text) returns text language sql as $$ select ftr(k)->>'motivo' $$;
create or replace function ftb() returns uuid language sql as $$ select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'::uuid $$;
-- base64 a partir de bytes em hexadecimal (sem quebra de linha)
create or replace function ft64(p_hex text) returns text language sql as
$$ select translate(encode(decode(p_hex, 'hex'), 'base64'), E'\n', '') $$;
-- os primeiros bytes de cada formato e mais um pouco de enchimento
create or replace function ftpng() returns text language sql as
$$ select 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' $$;
create or replace function ftjpg() returns text language sql as
$$ select ft64('ffd8ffe000104a46494600010100000100010000' || repeat('11', 40) || 'ffd9') $$;
create or replace function ftwebp() returns text language sql as
$$ select ft64('52494646' || '24000000' || '57454250' || '56503820' || repeat('22', 32)) $$;
create or replace function ftsalvar(p_id uuid, p_dados text) returns jsonb language sql as
$$ select tt('servico_foto_salvar', jsonb_build_object('id', p_id, 'dados', p_dados)) $$;

-- um adicional do site (ativo e no site) para as fotos, e um serviço só deste teste para apagar no fim
select id as ft_add from ag_servicos where barbearia_id = ftb() and is_adicional and ativo and site
 order by ordem, nome limit 1 \gset
insert into ft_r values ('novo', tt('servico_salvar', jsonb_build_object('nome', 'Serviço Foto Teste', 'duracao_min', 30,
  'preco', 25, 'is_clube', false, 'is_adicional', false, 'site', false, 'ativo', true)));
select (ftr('novo')->>'id') as ft_novo \gset
-- serviço de outra barbearia (o painel da Demôi não pode mexer)
insert into ag_servicos(barbearia_id, nome) values ('00000000-0000-4000-8000-000000000030', 'Serviço de outra barbearia')
returning id as ft_outro \gset
select chk('preparo: o adicional do site existe e começa sem foto; o serviço novo foi salvo',
  :'ft_add' is not null and (select foto_v from ag_servicos where id = :'ft_add') is null and ftok('novo'),
  ftr('novo'));

-- ---------------------------------------------------------------- 1) salvar
insert into ft_r values ('png', ftsalvar(:'ft_add', ftpng()));
select chk('salvar PNG: ok, tipo pelo conteúdo, versão marcada no serviço e tamanho certo',
  ftok('png') and ftr('png')->>'mime' = 'image/png' and (ftr('png')->>'tamanho')::int = 70
  and length(ftr('png')->>'foto_v') = 12
  and (select foto_v from ag_servicos where id = :'ft_add') = ftr('png')->>'foto_v'
  and (select versao from ag_servico_fotos where servico_id = :'ft_add') = ftr('png')->>'foto_v'
  and (select barbearia_id from ag_servico_fotos where servico_id = :'ft_add') = ftb(),
  ftr('png'));
insert into ft_r values ('jpg', ftsalvar(:'ft_add', ftjpg()));
select chk('trocar por JPEG: a versão muda e fica uma foto só por serviço',
  ftok('jpg') and ftr('jpg')->>'mime' = 'image/jpeg' and ftr('jpg')->>'foto_v' <> ftr('png')->>'foto_v'
  and (select count(*) from ag_servico_fotos where servico_id = :'ft_add') = 1
  and (select mime from ag_servico_fotos where servico_id = :'ft_add') = 'image/jpeg'
  and (select foto_v from ag_servicos where id = :'ft_add') = ftr('jpg')->>'foto_v',
  ftr('jpg'));
insert into ft_r values ('webp', ftsalvar(:'ft_add', 'data:image/webp;base64,' || ftwebp()));
select chk('WebP com "data:image/webp;base64," na frente também vale',
  ftok('webp') and ftr('webp')->>'mime' = 'image/webp'
  and (select dados from ag_servico_fotos where servico_id = :'ft_add') = decode(ftwebp(), 'base64'),
  ftr('webp'));
insert into ft_r values ('igual', ftsalvar(:'ft_add', ftwebp()));
select chk('a mesma foto de novo dá a mesma versão (o endereço da foto não muda à toa)',
  ftok('igual') and ftr('igual')->>'foto_v' = ftr('webp')->>'foto_v', ftr('igual'));

-- ---------------------------------------------------------------- 2) o que o banco recusa
insert into ft_r values ('gif', ftsalvar(:'ft_add', ft64('474946383961' || repeat('00', 30))));
insert into ft_r values ('txt', ftsalvar(:'ft_add', ft64(encode(convert_to('isto nao e uma foto, so texto', 'UTF8'), 'hex'))));
insert into ft_r values ('lixo', ftsalvar(:'ft_add', '@@@ ###'));
insert into ft_r values ('curto', ftsalvar(:'ft_add', ft64('ffd8ff00')));
insert into ft_r values ('vazio', tt('servico_foto_salvar', jsonb_build_object('id', :'ft_add')));
insert into ft_r values ('grande', ftsalvar(:'ft_add', ft64('ffd8ffe0' || repeat('00', 409700))));
insert into ft_r values ('enorme', ftsalvar(:'ft_add', repeat('A', 560004)));
select chk('recusa GIF e texto (foto_tipo), base64 quebrado, curto ou sem foto (foto_invalida) e acima de 400 KB (foto_grande)',
  ftmot('gif') = 'foto_tipo' and ftmot('txt') = 'foto_tipo' and ftmot('lixo') = 'foto_invalida'
  and ftmot('curto') = 'foto_invalida' and ftmot('vazio') = 'foto_invalida'
  and ftmot('grande') = 'foto_grande' and ftmot('enorme') = 'foto_grande',
  jsonb_build_object('gif', ftr('gif'), 'txt', ftr('txt'), 'lixo', ftr('lixo'), 'curto', ftr('curto'),
                     'vazio', ftr('vazio'), 'grande', ftr('grande'), 'enorme', ftr('enorme')));
select chk('depois das recusas, a foto e a versão de antes continuam',
  (select foto_v from ag_servicos where id = :'ft_add') = ftr('webp')->>'foto_v'
  and (select mime from ag_servico_fotos where servico_id = :'ft_add') = 'image/webp');
insert into ft_r values ('sem_id', ftsalvar(null, ftpng()));
insert into ft_r values ('inexiste', ftsalvar('00000000-0000-4000-8000-000000000031', ftpng()));
insert into ft_r values ('outro', ftsalvar(:'ft_outro', ftpng()));
insert into ft_r values ('outro_ap', tt('servico_foto_apagar', jsonb_build_object('id', :'ft_outro')));
select chk('serviço que não existe ou de outra barbearia: nao_encontrado (e nada foi gravado nele)',
  ftmot('sem_id') = 'nao_encontrado' and ftmot('inexiste') = 'nao_encontrado'
  and ftmot('outro') = 'nao_encontrado' and ftmot('outro_ap') = 'nao_encontrado'
  and not exists(select 1 from ag_servico_fotos where servico_id = :'ft_outro')
  and (select foto_v from ag_servicos where id = :'ft_outro') is null,
  jsonb_build_object('sem_id', ftr('sem_id'), 'outro', ftr('outro')));

-- ---------------------------------------------------------------- 3) quem lê
insert into ft_r values ('le', ag_foto_servico(:'ft_add'));
select chk('ag_foto_servico (da função ag-foto) devolve tipo, versão e os bytes em base64 numa linha só',
  ftr('le')->>'mime' = 'image/webp' and ftr('le')->>'versao' = ftr('webp')->>'foto_v'
  and decode(ftr('le')->>'dados', 'base64') = decode(ftwebp(), 'base64')
  and position(E'\n' in ftr('le')->>'dados') = 0
  and ag_foto_servico('00000000-0000-4000-8000-000000000031') is null,
  ftr('le') - 'dados');
insert into ft_r values ('dados', tt('dados'));
select chk('o painel recebe a versão da foto junto com os serviços',
  exists(select 1 from jsonb_array_elements(ftr('dados')->'servicos') s
          where s->>'id' = :'ft_add' and s->>'foto_v' = ftr('webp')->>'foto_v'));
select chk('permissões: o site lê só a coluna foto_v; os bytes ficam trancados; só a função ag-foto lê a foto',
  has_column_privilege('anon', 'ag_servicos', 'foto_v', 'select')
  and has_column_privilege('authenticated', 'ag_servicos', 'foto_v', 'select')
  and not has_table_privilege('anon', 'ag_servico_fotos', 'select')
  and not has_table_privilege('authenticated', 'ag_servico_fotos', 'select')
  and (select relrowsecurity from pg_class where oid = 'ag_servico_fotos'::regclass)
  and has_function_privilege('service_role', 'ag_foto_servico(uuid)', 'execute')
  and not has_function_privilege('anon', 'ag_foto_servico(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'ag_foto_servico(uuid)', 'execute')
  and not has_function_privilege('anon', 'ag_x_servico_foto_salvar(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_x_servico_foto_apagar(uuid,jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'ag_x_servico_foto_salvar(uuid,jsonb)', 'execute')
  and not has_function_privilege('anon', 'ag_foto_tipo(bytea)', 'execute'));
-- como o site (anon): lê a versão pela tabela, como faz a lista de serviços
select ftr('webp')->>'foto_v' as ft_ver \gset
set role anon;
select chk('como o site: a lista de serviços traz a versão da foto do adicional',
  (select foto_v from ag_servicos where id = :'ft_add') = :'ft_ver');
reset role;

-- ---------------------------------------------------------------- 4) quem pode mudar
insert into ft_r values ('tk', jsonb_build_object('t', te_entrar('11900000520', 'tesoura5')->>'token'));
insert into ft_r values ('e_salvar', te(ftr('tk')->>'t', 'servico_foto_salvar', jsonb_build_object('id', :'ft_add', 'dados', ftpng())));
insert into ft_r values ('e_apagar', te(ftr('tk')->>'t', 'servico_foto_apagar', jsonb_build_object('id', :'ft_add')));
select chk('equipe sem Configurações: não troca nem tira a foto',
  ftr('tk')->>'t' is not null and ftmot('e_salvar') = 'permissao' and ftmot('e_apagar') = 'permissao'
  and (select foto_v from ag_servicos where id = :'ft_add') = ftr('webp')->>'foto_v',
  jsonb_build_object('salvar', ftr('e_salvar'), 'apagar', ftr('e_apagar')));

-- ---------------------------------------------------------------- 5) tirar a foto e apagar o serviço
insert into ft_r values ('ap', tt('servico_foto_apagar', jsonb_build_object('id', :'ft_add')));
select chk('tirar a foto: some a foto e a versão',
  ftok('ap') and (select foto_v from ag_servicos where id = :'ft_add') is null
  and not exists(select 1 from ag_servico_fotos where servico_id = :'ft_add')
  and ag_foto_servico(:'ft_add') is null, ftr('ap'));
insert into ft_r values ('ap2', tt('servico_foto_apagar', jsonb_build_object('id', :'ft_add')));
select chk('tirar de novo (já sem foto) também dá certo', ftok('ap2'), ftr('ap2'));
insert into ft_r values ('nv', ftsalvar(:'ft_novo', ftjpg()));
select chk('o serviço novo também recebe foto', ftok('nv') and exists(select 1 from ag_servico_fotos where servico_id = :'ft_novo'), ftr('nv'));
delete from ag_servicos where id = :'ft_novo';
select chk('apagar o serviço leva a foto junto',
  not exists(select 1 from ag_servico_fotos where servico_id = :'ft_novo'));

-- ---------------------------------------------------------------- limpeza
delete from ag_servicos where id = :'ft_outro';
select chk('limpeza: nenhuma foto ficou e nenhum serviço de teste sobrou',
  not exists(select 1 from ag_servico_fotos)
  and not exists(select 1 from ag_servicos where foto_v is not null)
  and not exists(select 1 from ag_servicos where id in (:'ft_novo', :'ft_outro')));

select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
