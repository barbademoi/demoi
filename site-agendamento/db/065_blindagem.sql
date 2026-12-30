-- 065: blindagem para o painel virar o sistema principal.
--  1) A equipe não cai mais ao recarregar o painel (a sessão dela era conferida como se fosse a senha do dono, e cada
--     vez contava como senha errada contra ele).
--  2) O dono também entra com uma sessão: a senha não fica mais guardada no aparelho, e senhas erradas digitadas por
--     outra pessoa não derrubam quem já está dentro. As tentativas erradas contam por aparelho.
--  3) Site: limite de horários futuros por telefone e de marcações e consultas por aparelho (opções em Configurações).
--  4) "Este painel é o principal": trava a importação de horários do Agenda Serviço, que trocaria os daqui.
--  5) Fecha as funções do primeiro painel (003), que ninguém usa mais.
-- Pode rodar de novo.

alter table ag_config add column if not exists painel_principal boolean not null default false;
alter table ag_config add column if not exists site_protecao boolean not null default true;
alter table ag_config add column if not exists site_max_por_telefone integer not null default 5;
select ag_opcao_nova('painel_principal', 'sim_nao', p_nota => '065: trava a importação de horários do Agenda Serviço');
select ag_opcao_nova('site_protecao', 'sim_nao', p_nota => '065: limites por aparelho no site');
select ag_opcao_nova('site_max_por_telefone', 'numero', 0, 50, p_nota => '065: horários futuros por telefone no site (0 = sem limite)');

create table if not exists ag_dono_sessoes (
  id bigint generated always as identity primary key,
  barbearia_id uuid not null,
  token_hash text not null unique,
  disp text,
  criado_em timestamptz not null default now(),
  usado_em timestamptz not null default now(),
  expira_em timestamptz not null
);
create table if not exists ag_uso (
  id bigint generated always as identity primary key,
  barbearia_id uuid not null,
  tipo text not null,
  ip_hash text not null,
  em timestamptz not null default now()
);
create index if not exists ag_uso_busca on ag_uso(barbearia_id, tipo, ip_hash, em);
alter table ag_dono_sessoes enable row level security;
alter table ag_uso enable row level security;
revoke all on ag_dono_sessoes, ag_uso from public, anon, authenticated;
alter table ag_admin_falhas add column if not exists ip_hash text;

create or replace function ag_ip_hash() returns text
language sql stable set search_path = public as $$
  select case when ag_cli_ip() is not null then ag_cli_hash(ag_cli_ip()) end $$;

-- quantas vezes este aparelho (endereço de internet) fez isto na última hora; sem endereço, não limita
create or replace function ag_uso_ok(b uuid, p_tipo text, p_max int, p_contar boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_ip text := ag_ip_hash();
begin
  if v_ip is null then return true; end if;
  if (select count(*) from ag_uso where barbearia_id = b and tipo = p_tipo and ip_hash = v_ip
        and em > now() - interval '1 hour') >= p_max then return false; end if;
  if p_contar then
    insert into ag_uso(barbearia_id, tipo, ip_hash) values (b, p_tipo, v_ip);
    if random() < 0.05 then delete from ag_uso where em < now() - interval '1 day'; end if;
  end if;
  return true;
end; $$;

-- a senha do dono está travada agora? 10 erros do mesmo aparelho, 20 sem endereço ou 100 no total, em 15 minutos
create or replace function ag_dono_travado(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select count(*) >= 100
      or count(*) filter (where ip_hash is null) >= 20
      or count(*) filter (where ip_hash = ag_ip_hash()) >= 10
    from ag_admin_falhas where barbearia_id = b and em > now() - interval '15 minutes' $$;

create or replace function ag_adm_ok(p_barbearia uuid, p_pin text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_ok boolean; s ag_dono_sessoes;
begin
  -- sessão do dono ("D1."): não passa pela trava nem conta como senha errada
  if left(coalesce(p_pin, ''), 3) = 'D1.' then
    if length(p_pin) > 200 then return false; end if;
    select * into s from ag_dono_sessoes
     where token_hash = encode(extensions.digest(p_pin, 'sha256'), 'hex') and barbearia_id = p_barbearia and expira_em > now();
    if s.id is null then return false; end if;
    if s.usado_em < now() - interval '10 minutes' then
      update ag_dono_sessoes set usado_em = now(), expira_em = greatest(expira_em, now() + interval '30 days') where id = s.id;
    end if;
    return true;
  end if;
  if left(coalesce(p_pin, ''), 3) = 'S1.' then return false; end if;   -- sessão da equipe nunca é a senha do dono
  if ag_dono_travado(p_barbearia) then return false; end if;
  select exists(select 1 from ag_admin where barbearia_id = p_barbearia
                  and pin_hash = extensions.crypt(coalesce(p_pin,''), pin_hash)) into v_ok;
  if not v_ok then
    insert into ag_admin_falhas(barbearia_id, ip_hash) values (p_barbearia, ag_ip_hash());
    delete from ag_admin_falhas where em < now() - interval '1 day';
  end if;
  return v_ok;
end; $$;

-- "ainda estou dentro?": vale para a senha do dono, a sessão do dono e a sessão da equipe
create or replace function ag_adm_login(p_barbearia uuid, p_pin text)
returns json language plpgsql security definer set search_path = public as $$
begin
  if left(coalesce(p_pin, ''), 3) in ('S1.', 'D1.') then
    return json_build_object('ok', ag_eu(p_barbearia, p_pin) is not null); end if;
  if ag_dono_travado(p_barbearia) then return json_build_object('ok', false, 'motivo', 'bloqueado'); end if;
  return json_build_object('ok', ag_adm_ok(p_barbearia, p_pin));
end; $$;

create or replace function ag_dono_entrar(p_barbearia uuid, p_senha text, p_disp text default null)
returns json language plpgsql security definer set search_path = public as $$
declare v_tok text;
begin
  if left(coalesce(p_senha, ''), 3) in ('S1.', 'D1.') then return json_build_object('ok', false, 'motivo', 'senha'); end if;
  if ag_dono_travado(p_barbearia) then return json_build_object('ok', false, 'motivo', 'bloqueado'); end if;
  if not ag_adm_ok(p_barbearia, p_senha) then return json_build_object('ok', false, 'motivo', 'senha'); end if;
  v_tok := 'D1.' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into ag_dono_sessoes(barbearia_id, token_hash, disp, expira_em)
  values (p_barbearia, encode(extensions.digest(v_tok, 'sha256'), 'hex'), left(p_disp, 64), now() + interval '30 days');
  delete from ag_dono_sessoes where expira_em < now() or (barbearia_id = p_barbearia and id not in
    (select id from ag_dono_sessoes where barbearia_id = p_barbearia order by usado_em desc, id desc limit 20));
  return json_build_object('ok', true, 'token', v_tok);
end; $$;

create or replace function ag_dono_sair(p_barbearia uuid, p_token text)
returns json language plpgsql security definer set search_path = public as $$
begin
  delete from ag_dono_sessoes where barbearia_id = p_barbearia and token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
  return json_build_object('ok', true);
end; $$;

-- o dono cria outra senha com a atual ou de um aparelho em que já está dentro (para quem não lembra dela);
-- todos os aparelhos do dono saem. A sessão da equipe nunca troca.
create or replace function ag_adm_trocar_senha(p_barbearia uuid, p_pin text, p_nova text)
returns json language plpgsql security definer set search_path = public as $$
begin
  if left(coalesce(p_pin, ''), 3) = 'S1.' then return json_build_object('ok',false,'motivo','permissao'); end if;
  if not ag_adm_ok(p_barbearia, p_pin) then return json_build_object('ok',false,'motivo','senha'); end if;
  if p_nova is null or length(btrim(p_nova)) < 8 then return json_build_object('ok',false,'motivo','curta'); end if;
  if left(btrim(p_nova), 3) in ('S1.', 'D1.') then return json_build_object('ok',false,'motivo','curta'); end if;
  update ag_admin set pin_hash = extensions.crypt(btrim(p_nova), extensions.gen_salt('bf')), atualizado_em = now()
   where barbearia_id = p_barbearia;
  delete from ag_dono_sessoes where barbearia_id = p_barbearia;
  return json_build_object('ok', true);
end; $$;

create or replace function ag_agendar(
  p_barbearia uuid, p_barbeiro uuid, p_data date, p_inicio time,
  p_cliente_nome text, p_cliente_telefone text,
  p_servico_id uuid, p_adicional_id uuid, p_pagamento text)
returns json language plpgsql security definer set search_path = public as $$
declare
  c ag_config; v_chave text := ag_chave(p_cliente_telefone);
  v_sp ag_servicos; v_sa ag_servicos; v_ass ag_assinantes;
  v_dur int; v_fimm int; v_fim time; v_ag uuid; v_cnt int; v_conf text; v_plano uuid[]; v_cred numeric := 0;
  v_nome text := btrim(coalesce(p_cliente_nome,''));
  v_agora timestamp := ag_agora(); v_hoje date := ag_agora()::date;
  v_atr jsonb; v_obs text; v_membro boolean;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null then return json_build_object('ok',false,'motivo','servico'); end if;
  if length(v_chave) < 10 then return json_build_object('ok',false,'motivo','telefone_invalido'); end if;
  if p_data is null or p_inicio is null then return json_build_object('ok',false,'motivo','data'); end if;
  if not exists(select 1 from ag_barbeiros where id = p_barbeiro and barbearia_id = p_barbearia and ativo and site) then
    return json_build_object('ok',false,'motivo','barbeiro'); end if;

  select * into v_sp from ag_servicos
   where id = p_servico_id and barbearia_id = p_barbearia and ativo and site and not is_adicional;
  if v_sp.id is null then return json_build_object('ok',false,'motivo','servico'); end if;
  if not ag_faz(p_barbeiro, v_sp.id) then return json_build_object('ok',false,'motivo','barbeiro_servico'); end if;
  v_dur := ag_dur(p_barbeiro, v_sp.id);
  if p_adicional_id is not null then
    select * into v_sa from ag_servicos
     where id = p_adicional_id and barbearia_id = p_barbearia and ativo and site and is_adicional;
    if v_sa.id is null then return json_build_object('ok',false,'motivo','servico'); end if;
    if not ag_faz(p_barbeiro, v_sa.id) then return json_build_object('ok',false,'motivo','barbeiro_servico'); end if;
    v_dur := v_dur + ag_dur(p_barbeiro, v_sa.id);
  end if;

  if p_data < v_hoje or p_data > v_hoje + c.dias_a_frente then return json_build_object('ok',false,'motivo','data'); end if;
  if (p_data + p_inicio) < v_agora + make_interval(mins => c.antecedencia_min) then
    return json_build_object('ok',false,'motivo','passado'); end if;
  v_fimm := ag_t2m(p_inicio) + v_dur;
  -- o horário de trabalho (com as vagas a mais) é conferido depois de saber se é do clube
  if v_fimm > 1440 then return json_build_object('ok',false,'motivo','fora_expediente'); end if;
  v_fim := ag_m2t(v_fimm);

  -- assinante (em dia ou com a mensalidade atrasada)
  select * into v_ass from ag_assinantes
   where barbearia_id = p_barbearia and telefone_chave = ag_titular(p_barbearia, v_chave)
     and status in ('ativo','inadimplente') and not excluido
   order by (status = 'ativo') desc
   limit 1;
  if v_ass.id is not null then
    v_atr := ag_atraso(p_barbearia, v_chave);
    if v_atr is not null then
      if not ag_atraso_site(p_barbearia, v_atr) then
        return json_build_object('ok',false,'motivo','inadimplente'); end if;
      v_obs := 'Mensalidade em atraso' || case p_pagamento when 'agora' then ': escolheu pagar pelo link'
                                                         when 'barbearia' then ': vai pagar na barbearia'
                                                         else '' end;
    end if;
  end if;
  if v_sp.is_clube then
    if v_ass.id is null then return json_build_object('ok',false,'motivo','sem_plano'); end if;
    v_plano := ag_plano_servicos(p_barbearia, v_chave);
    if v_plano is not null and cardinality(v_plano) > 0 and not (v_sp.id = any(v_plano)) then
      return json_build_object('ok',false,'motivo','plano'); end if;
    if length(btrim(coalesce(ag_assin_nome(p_barbearia, v_chave), ''))) >= 2 then v_nome := btrim(ag_assin_nome(p_barbearia, v_chave));
    elsif length(btrim(coalesce(v_ass.nome,''))) >= 2 then v_nome := btrim(v_ass.nome); end if;
  end if;
  if length(v_nome) < 2 then return json_build_object('ok',false,'motivo','nome'); end if;
  -- 065: um telefone (ou um aparelho) não enche a agenda sozinho
  if c.site_max_por_telefone > 0 then
    perform pg_advisory_xact_lock(hashtext('ag_site_fone|' || p_barbearia::text || v_chave));
    select count(*) into v_cnt from ag_agendamentos
     where barbearia_id = p_barbearia and cliente_chave = v_chave and origem = 'site' and status = 'confirmado'
       and (data + fim) > v_agora;
    if v_cnt >= c.site_max_por_telefone then
      return json_build_object('ok',false,'motivo','limite_telefone','limite',c.site_max_por_telefone); end if;
  end if;
  if c.site_protecao and not ag_uso_ok(p_barbearia, 'marcar', 30, false) then
    return json_build_object('ok',false,'motivo','limite_aparelho'); end if;
  v_membro := ag_membro_desc(p_barbearia, v_chave);
  v_conf := ag_fora(p_barbearia, p_barbeiro, p_data, ag_t2m(p_inicio), v_fimm,
                    case when v_sp.is_clube or v_ass.id is not null then 'site' else 'avulso' end);
  if v_conf is not null then return json_build_object('ok',false,'motivo',v_conf); end if;

  -- serializa reservas do mesmo barbeiro/dia (e do mesmo cliente do clube)
  perform pg_advisory_xact_lock(hashtext(p_barbeiro::text || p_data::text));
  if v_sp.is_clube then
    perform pg_advisory_xact_lock(hashtext(p_barbearia::text || ag_titular(p_barbearia, v_chave)));
    select count(*) into v_cnt from ag_agendamentos
     where barbearia_id = p_barbearia and cliente_chave = any(ag_chaves_limite(p_barbearia, v_chave))
       and is_clube and status = 'confirmado'
       and data >= v_hoje and data < v_hoje + c.clube_janela_dias;
    if v_cnt >= c.clube_limite then
      return json_build_object('ok',false,'motivo','limite_clube','limite',c.clube_limite); end if;
  end if;
  v_conf := ag_conflito(p_barbearia, p_barbeiro, p_data, p_inicio, v_fim, null);
  if v_conf is not null then return json_build_object('ok',false,'motivo',v_conf); end if;

  begin
    insert into ag_agendamentos(barbearia_id,barbeiro_id,cliente_nome,cliente_telefone,cliente_chave,data,inicio,fim,duracao_min,is_clube,origem,obs)
    values(p_barbearia,p_barbeiro,v_nome,p_cliente_telefone,v_chave,p_data,p_inicio,v_fim,v_dur,v_sp.is_clube,'site',v_obs)
    returning id into v_ag;
  exception when unique_violation then
    return json_build_object('ok',false,'motivo','ocupado');
  end;
  insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo,is_clube)
  values(v_ag, v_sp.id, v_sp.nome, ag_dur(p_barbeiro, v_sp.id),
         ag_preco_p(p_barbearia, p_barbeiro, v_sp.id, v_membro, p_data, p_inicio), 'principal', v_sp.is_clube);
  if v_sa.id is not null then
    insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo,is_clube)
    values(v_ag, v_sa.id, v_sa.nome, ag_dur(p_barbeiro, v_sa.id), ag_preco_p(p_barbearia, p_barbeiro, v_sa.id, v_membro, p_data, p_inicio), 'adicional', false);
  end if;
  perform ag_cliente_upsert(p_barbearia, v_nome, p_cliente_telefone);
  v_cred := ag_cred_usar(p_barbearia, v_ag);
  if c.site_protecao then perform ag_uso_ok(p_barbearia, 'marcar', 30, true); end if;   -- 065: só conta o que foi marcado
  return json_build_object('ok', true, 'id', v_ag,
    'inicio', to_char(p_inicio,'HH24:MI'), 'fim', to_char(v_fim,'HH24:MI'), 'duracao', v_dur,
    'credito_usado', v_cred);
end; $$;

create or replace function ag_reconhecer(p_barbearia uuid, p_telefone text)
returns json language plpgsql security definer set search_path = public as $$
declare v_ch text := ag_chave(p_telefone); a ag_assinantes; p ag_planos; v_atr jsonb;
        v_on boolean; v_itens jsonb := '[]'::jsonb; c ag_config; v_cnt int;
begin
  -- 065: um aparelho não fica consultando número por número para descobrir quem é do clube
  if coalesce((select g.site_protecao from ag_config g where g.barbearia_id = p_barbearia), true)
     and not ag_uso_ok(p_barbearia, 'consulta', 120, true) then
    return json_build_object('assinante', false, 'limite', true); end if;
  select * into a from ag_assinantes
   where barbearia_id = p_barbearia and telefone_chave = ag_titular(p_barbearia, v_ch)
     and status in ('ativo','inadimplente') and not excluido
   order by (status = 'ativo') desc
   limit 1;
  if a.id is null then return json_build_object('assinante', false, 'credito', ag_cred_info(p_barbearia, v_ch)); end if;
  select * into p from ag_planos
   where barbearia_id = p_barbearia and ativo
     and (id = a.plano_id or (a.plano_id is null and lower(btrim(nome)) = lower(btrim(a.plano))))
   limit 1;
  v_atr := ag_atraso(p_barbearia, v_ch);
  v_on := ag_pag_clube_on(p_barbearia, v_ch);
  select * into c from ag_config where barbearia_id = p_barbearia;
  -- a mesma conta do ag_agendar (horários do clube confirmados na janela)
  select count(*) into v_cnt from ag_agendamentos
   where barbearia_id = p_barbearia and cliente_chave = any(ag_chaves_limite(p_barbearia, v_ch))
     and is_clube and status = 'confirmado'
     and data >= ag_hoje() and data < ag_hoje() + coalesce(c.clube_janela_dias, 7);
  if v_on then v_itens := ag_pag_itens(p_barbearia, v_ch); end if;
  return json_build_object('assinante', true,
    'nome', split_part(btrim(coalesce(ag_assin_nome(p_barbearia, v_ch), a.nome, '')), ' ', 1),
    'plano', coalesce(p.nome, a.plano),
    'servicos', case when p.id is not null and cardinality(p.servicos) > 0 then to_json(p.servicos) end,
    'desconto', ag_membro_desc(p_barbearia, v_ch),
    'limite', coalesce(c.clube_limite, 2),
    'no_limite', v_cnt >= coalesce(c.clube_limite, 2),
    'credito', ag_cred_info(p_barbearia, v_ch),
    'atraso', case when v_atr is not null then json_build_object(
        'vencimento',   v_atr->>'vencimento',
        'mensal',       v_atr->>'recorrencia' = 'mensal',
        'pode_agendar', ag_atraso_site(p_barbearia, v_atr),
        'link',         ag_link_estatico(p_barbearia, v_ch),
        'online',       v_on and jsonb_array_length(v_itens) > 0) end,
    -- mensalidade que dá para pagar online agora (vencida ou vencendo)
    'cobranca', case when v_on and jsonb_array_length(v_itens) > 0 then json_build_object(
        'qtd',        jsonb_array_length(v_itens),
        'valor',      (select sum((e->>'valor')::numeric) from jsonb_array_elements(v_itens) e),
        'vencimento', v_itens->0->>'vencimento',
        'vencida',    (v_itens->0->>'vencimento')::date < ag_hoje()) end);
end; $$;

-- com "este painel é o principal" ligado, nada que alcance de hoje em diante entra do Agenda Serviço
create or replace function ag_principal_conferir(b uuid, p_ate date) returns void
language plpgsql set search_path = public as $$
begin
  if p_ate >= ag_hoje() and coalesce((select painel_principal from ag_config where barbearia_id = b), false) then
    raise exception 'motivo:painel_principal'; end if;
end; $$;

create or replace function ag_x_fut_importar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
begin
  perform ag_principal_conferir(b, ag_hoje());
  return ag_fut_processar(b, d);
end; $$;

create or replace function ag_x_as_importar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v uuid;
begin
  if d->>'parte' = 'lote' then
    perform ag_principal_conferir(b, coalesce(ag_fut_dia(d->>'ate'), ag_hoje()));
    if ag_as_antigo(b, d) is not null then
      return jsonb_build_object('ok', false, 'motivo', 'arquivo_antigo', 'ultimo', ag_as_antigo(b, d));
    end if;
    v := ag_as_lote(b, d - 'lote');
    return jsonb_build_object('ok', true, 'lote', v);
  end if;
  if ag_uuid(d->>'lote') is null then return jsonb_build_object('ok', false, 'motivo', 'lote'); end if;
  return ag_as_parte(b, d - 'so_contar');
end; $$;

revoke all on function ag_ip_hash(), ag_uso_ok(uuid, text, int, boolean), ag_dono_travado(uuid), ag_principal_conferir(uuid, date),
  ag_x_fut_importar(uuid, jsonb), ag_x_as_importar(uuid, jsonb), ag_adm_ok(uuid, text) from public, anon, authenticated;
revoke all on function ag_dono_entrar(uuid, text, text), ag_dono_sair(uuid, text) from public;
grant execute on function ag_dono_entrar(uuid, text, text), ag_dono_sair(uuid, text) to anon, authenticated;

-- as funções do primeiro painel: o painel de hoje só usa ag_adm, ag_adm_login e ag_adm_trocar_senha
do $$ declare r record; begin
  for r in select p.oid::regprocedure f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('ag_adm_metrics','ag_adm_agenda','ag_adm_cancelar','ag_adm_fila',
              'ag_adm_fila_atendido','ag_adm_config','ag_adm_config_salvar','ag_adm_assinantes','ag_adm_assinante_salvar','ag_adm_assinante_remover') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
  end loop;
end $$;
