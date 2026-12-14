-- ============================================================================
-- PAINEL INTERNO (admin) da Demôi
-- Acesso por uma SENHA verificada no servidor (bcrypt via pgcrypto).
-- O navegador NUNCA guarda chave de administrador do banco; só a senha do dono,
-- que é conferida aqui dentro. Tudo continua isolado em tabelas ag_*.
-- ============================================================================

create table if not exists ag_admin(
  barbearia_id  uuid primary key,
  pin_hash      text not null,
  atualizado_em timestamptz not null default now()
);
alter table ag_admin enable row level security;   -- sem policy = sem acesso público

-- senha inicial da Demôi. bcrypt. A senha real NÃO fica neste arquivo:
-- ela foi definida direto no banco e o dono troca no painel (ag_adm_trocar_senha).
-- Troque o placeholder abaixo antes de rodar esta migração num banco novo.
insert into ag_admin(barbearia_id, pin_hash)
values ('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7',
        extensions.crypt('TROQUE-ESTA-SENHA', extensions.gen_salt('bf')))
on conflict (barbearia_id) do nothing;

-- confere a senha (uso interno das RPCs)
create or replace function ag_adm_ok(p_barbearia uuid, p_pin text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(
    select 1 from ag_admin
     where barbearia_id = p_barbearia
       and pin_hash = extensions.crypt(coalesce(p_pin,''), pin_hash));
$$;

-- login (o painel usa pra validar a senha e lembrar no aparelho)
create or replace function ag_adm_login(p_barbearia uuid, p_pin text)
returns json language sql security definer set search_path = public as $$
  select json_build_object('ok', ag_adm_ok(p_barbearia, p_pin));
$$;

-- troca a senha
create or replace function ag_adm_trocar_senha(p_barbearia uuid, p_pin text, p_nova text)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not ag_adm_ok(p_barbearia, p_pin) then return json_build_object('ok',false,'motivo','senha'); end if;
  if p_nova is null or length(btrim(p_nova)) < 4 then return json_build_object('ok',false,'motivo','curta'); end if;
  update ag_admin set pin_hash = extensions.crypt(btrim(p_nova), extensions.gen_salt('bf')),
                      atualizado_em = now()
   where barbearia_id = p_barbearia;
  return json_build_object('ok',true);
end; $$;

-- números do topo do painel
create or replace function ag_adm_metrics(p_barbearia uuid, p_pin text)
returns json language plpgsql security definer set search_path = public as $$
declare v json;
begin
  if not ag_adm_ok(p_barbearia,p_pin) then return json_build_object('ok',false,'motivo','senha'); end if;
  select json_build_object(
    'ok', true,
    'hoje',   (select count(*) from ag_agendamentos where barbearia_id=p_barbearia and data=current_date and status='confirmado'),
    'prox7',  (select count(*) from ag_agendamentos where barbearia_id=p_barbearia and status='confirmado' and data>=current_date and data<current_date+7),
    'fila',   (select count(*) from ag_fila_espera where barbearia_id=p_barbearia and coalesce(status,'aberta')<>'atendida'),
    'assinantes', (select count(*) from ag_assinantes where barbearia_id=p_barbearia and status='ativo' and excluido=false)
  ) into v;
  return v;
end; $$;

-- agenda de um dia (todos os barbeiros)
create or replace function ag_adm_agenda(p_barbearia uuid, p_pin text, p_data date)
returns json language plpgsql security definer set search_path = public as $$
declare v json;
begin
  if not ag_adm_ok(p_barbearia,p_pin) then return json_build_object('ok',false,'motivo','senha'); end if;
  select coalesce(json_agg(x order by x.barbeiro, x.inicio), '[]'::json) into v from (
    select a.id,
           coalesce(b.apelido,b.nome,'—') as barbeiro,
           to_char(a.inicio,'HH24:MI') as inicio,
           to_char(a.fim,'HH24:MI') as fim,
           a.cliente_nome, a.cliente_telefone, a.is_clube, a.status, a.origem,
           (select string_agg(s.nome,' + ' order by s.tipo desc)
              from ag_agendamento_servicos s where s.agendamento_id=a.id) as servicos
      from ag_agendamentos a
      left join ag_barbeiros b on b.id=a.barbeiro_id
     where a.barbearia_id=p_barbearia and a.data=p_data
  ) x;
  return json_build_object('ok',true,'itens',v);
end; $$;

-- cancela um agendamento (pra o dono tirar os testes)
create or replace function ag_adm_cancelar(p_barbearia uuid, p_pin text, p_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not ag_adm_ok(p_barbearia,p_pin) then return json_build_object('ok',false,'motivo','senha'); end if;
  update ag_agendamentos set status='cancelado'
   where id=p_id and barbearia_id=p_barbearia and status='confirmado';
  get diagnostics n = row_count;
  return json_build_object('ok', n>0);
end; $$;

-- fila de espera (abertas)
create or replace function ag_adm_fila(p_barbearia uuid, p_pin text)
returns json language plpgsql security definer set search_path = public as $$
declare v json;
begin
  if not ag_adm_ok(p_barbearia,p_pin) then return json_build_object('ok',false,'motivo','senha'); end if;
  select coalesce(json_agg(x order by x.criado_em), '[]'::json) into v from (
    select f.id, f.data, coalesce(b.apelido,b.nome,'—') as barbeiro,
           f.cliente_nome, f.cliente_telefone, f.servico_nome, f.criado_em
      from ag_fila_espera f
      left join ag_barbeiros b on b.id=f.barbeiro_id
     where f.barbearia_id=p_barbearia and coalesce(f.status,'aberta')<>'atendida'
  ) x;
  return json_build_object('ok',true,'itens',v);
end; $$;

-- marca item da fila como atendido (some da lista)
create or replace function ag_adm_fila_atendido(p_barbearia uuid, p_pin text, p_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not ag_adm_ok(p_barbearia,p_pin) then return json_build_object('ok',false,'motivo','senha'); end if;
  update ag_fila_espera set status='atendida' where id=p_id and barbearia_id=p_barbearia;
  get diagnostics n = row_count;
  return json_build_object('ok', n>0);
end; $$;

-- configurações
create or replace function ag_adm_config(p_barbearia uuid, p_pin text)
returns json language plpgsql security definer set search_path = public as $$
declare v json;
begin
  if not ag_adm_ok(p_barbearia,p_pin) then return json_build_object('ok',false,'motivo','senha'); end if;
  select json_build_object('ok',true,'config', to_jsonb(c)) into v
    from ag_config c where c.barbearia_id=p_barbearia;
  return coalesce(v, json_build_object('ok',true,'config',null));
end; $$;

create or replace function ag_adm_config_salvar(p_barbearia uuid, p_pin text, p_patch jsonb)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not ag_adm_ok(p_barbearia,p_pin) then return json_build_object('ok',false,'motivo','senha'); end if;
  update ag_config set
    fechamento                = coalesce((p_patch->>'fechamento')::time, fechamento),
    passo_min                 = greatest(5, coalesce((p_patch->>'passo_min')::int, passo_min)),
    clube_limite              = greatest(0, coalesce((p_patch->>'clube_limite')::int, clube_limite)),
    clube_janela_dias         = greatest(1, coalesce((p_patch->>'clube_janela_dias')::int, clube_janela_dias)),
    antecedencia_min          = greatest(0, coalesce((p_patch->>'antecedencia_min')::int, antecedencia_min)),
    cancelar_antecedencia_min = greatest(0, coalesce((p_patch->>'cancelar_antecedencia_min')::int, cancelar_antecedencia_min)),
    remarcar_antecedencia_min = greatest(0, coalesce((p_patch->>'remarcar_antecedencia_min')::int, remarcar_antecedencia_min)),
    fila_ativa                = coalesce((p_patch->>'fila_ativa')::boolean, fila_ativa),
    atualizado_em             = now()
   where barbearia_id=p_barbearia;
  return json_build_object('ok',true);
end; $$;

-- assinantes do clube (listar / buscar)
create or replace function ag_adm_assinantes(p_barbearia uuid, p_pin text, p_busca text)
returns json language plpgsql security definer set search_path = public as $$
declare v json; q text := nullif(btrim(coalesce(p_busca,'')),''); d text;
begin
  if not ag_adm_ok(p_barbearia,p_pin) then return json_build_object('ok',false,'motivo','senha'); end if;
  d := regexp_replace(coalesce(q,''),'\D','','g');
  select coalesce(json_agg(x order by x.nome), '[]'::json) into v from (
    select a.nome, a.telefone, a.telefone_chave, a.plano, a.status
      from ag_assinantes a
     where a.barbearia_id=p_barbearia and a.excluido=false
       and (q is null
            or a.nome ilike '%'||q||'%'
            or (length(d)>=4 and a.telefone_chave like '%'||right(d,8)))
     order by a.nome limit 300
  ) x;
  return json_build_object('ok',true,'itens',v);
end; $$;

-- adiciona / atualiza assinante (chave = DDD + 8 últimos)
create or replace function ag_adm_assinante_salvar(p_barbearia uuid, p_pin text, p_nome text, p_telefone text, p_plano text, p_status text)
returns json language plpgsql security definer set search_path = public as $$
declare v_chave text := ag_chave(p_telefone);
begin
  if not ag_adm_ok(p_barbearia,p_pin) then return json_build_object('ok',false,'motivo','senha'); end if;
  if length(coalesce(v_chave,'')) < 8 then return json_build_object('ok',false,'motivo','telefone'); end if;
  insert into ag_assinantes(barbearia_id,nome,telefone,telefone_chave,plano,status,excluido)
  values(p_barbearia, btrim(coalesce(p_nome,'')), p_telefone, v_chave,
         coalesce(nullif(btrim(p_plano),''),'Clube'), coalesce(nullif(p_status,''),'ativo'), false)
  on conflict (barbearia_id, telefone_chave) do update
    set nome=excluded.nome, telefone=excluded.telefone, plano=excluded.plano,
        status=excluded.status, excluido=false, atualizado_em=now();
  return json_build_object('ok',true,'chave',v_chave);
end; $$;

-- remove assinante (soft delete)
create or replace function ag_adm_assinante_remover(p_barbearia uuid, p_pin text, p_chave text)
returns json language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not ag_adm_ok(p_barbearia,p_pin) then return json_build_object('ok',false,'motivo','senha'); end if;
  update ag_assinantes set excluido=true, status='cancelado', cancelado_em=current_date, atualizado_em=now()
   where barbearia_id=p_barbearia and telefone_chave=p_chave;
  get diagnostics n = row_count;
  return json_build_object('ok', n>0);
end; $$;

-- o painel chama tudo pela chave anon; cada função confere a senha do dono
grant execute on function
  ag_adm_login(uuid,text), ag_adm_trocar_senha(uuid,text,text),
  ag_adm_metrics(uuid,text), ag_adm_agenda(uuid,text,date), ag_adm_cancelar(uuid,text,uuid),
  ag_adm_fila(uuid,text), ag_adm_fila_atendido(uuid,text,uuid),
  ag_adm_config(uuid,text), ag_adm_config_salvar(uuid,text,jsonb),
  ag_adm_assinantes(uuid,text,text), ag_adm_assinante_salvar(uuid,text,text,text,text,text),
  ag_adm_assinante_remover(uuid,text,text)
to anon, authenticated;
