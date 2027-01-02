-- 069: site de agendamento: mais dias para quem não é do clube e "primeiro o dia, depois o profissional".
--  * ag_config.dias_avulso: quantos dias à frente quem não é do clube vê no site (0 = igual ao clube, dias_a_frente). Nunca diminui.
--  * ag_config.site_ordem: 'dia' (o cliente escolhe o dia e vê quem tem vaga nele) ou 'profissional' (como era antes).
--  * ag_livres_dia devolve também "atende": falso quando o profissional não trabalha nesse dia (folga não é "esgotado").
-- Pode rodar de novo. Não muda agendamento nenhum.
alter table ag_config add column if not exists dias_avulso integer not null default 0;
alter table ag_config add column if not exists site_ordem text not null default 'dia';
grant select (dias_avulso, site_ordem) on ag_config to anon, authenticated;
select ag_opcao_nova('dias_avulso', 'numero', 0, 120, p_nota => '069: dias liberados no site para quem não é do clube (0 = igual ao clube)');
select ag_opcao_nova('site_ordem', 'escolha', p_escolhas => '{dia,profissional}', p_nota => '069: o que o cliente escolhe primeiro no site');

-- até quantos dias à frente este cliente (ou, sem telefone, um avulso) pode marcar no site
create or replace function ag_dias_site(b uuid, p_chave text) returns int
language sql stable security definer set search_path = public as $$
  select case when p_chave is not null and exists(select 1 from ag_assinantes s where s.barbearia_id = b
                     and s.telefone_chave = ag_titular(b, p_chave) and s.status in ('ativo', 'inadimplente') and not s.excluido)
              then c.dias_a_frente else greatest(c.dias_a_frente, c.dias_avulso) end
    from ag_config c where c.barbearia_id = b $$;

create or replace function ag_horarios_site(p_barbearia uuid, p_barbeiro uuid, p_data date, p_duracao int,
                                            p_avulso boolean default false)
returns setof text language plpgsql security definer set search_path = public as $$
declare
  c ag_config; v_agora timestamp := ag_agora(); v_lim timestamp; r record;
  m int; v_fimb int; v_dur int := greatest(coalesce(p_duracao,0), 5); v_passo int;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or p_data is null then return; end if;
  if p_data < v_agora::date or p_data > v_agora::date + (case when coalesce(p_avulso, false) then ag_dias_site(p_barbearia, null) else c.dias_a_frente end) then   -- 069
    return; end if;
  if not exists(select 1 from ag_barbeiros where id = p_barbeiro and barbearia_id = p_barbearia and ativo) then return; end if;
  v_passo := greatest(coalesce(c.passo_min,15), 5);
  v_lim := v_agora + make_interval(mins => coalesce(c.antecedencia_min,0));
  for r in select j.ini, j.fim from ag_janelas(p_barbearia, p_barbeiro, p_data,
                                               case when coalesce(p_avulso, false) then 'avulso' else 'site' end) j
            order by j.ini loop
    m := r.ini;
    v_fimb := r.fim;
    while m + v_dur <= v_fimb loop
      if (p_data + ag_m2t(m)) >= v_lim
         and ag_conflito(p_barbearia, p_barbeiro, p_data, ag_m2t(m), ag_m2t(m + v_dur), null) is null then
        return next to_char(ag_m2t(m), 'HH24:MI');
      end if;
      m := m + v_passo;
    end loop;
  end loop;
end; $$;

create or replace function ag_cli_livres(p_b uuid, p_barb uuid, p_data date, p_dur int, p_ignorar uuid)
returns setof text language plpgsql stable security definer set search_path = public as $$
declare c ag_config; v_agora timestamp := ag_agora(); v_lim timestamp; r record;
        m int; v_fimb int; v_dur int := greatest(coalesce(p_dur, 0), 5); v_passo int; v_modo text;
begin
  select * into c from ag_config where barbearia_id = p_b;
  if c.barbearia_id is null or p_data is null then return; end if;
  if p_data < v_agora::date or p_data > v_agora::date + ag_dias_site(p_b, (select a.cliente_chave from ag_agendamentos a where a.id = p_ignorar)) then   -- 069
    return; end if;
  if not exists(select 1 from ag_barbeiros where id = p_barb and barbearia_id = p_b and ativo and site) then return; end if;
  v_passo := greatest(coalesce(c.passo_min, 15), 5);
  v_lim := v_agora + make_interval(mins => coalesce(c.antecedencia_min, 0));
  select case when a.is_clube or exists(select 1 from ag_assinantes s where s.barbearia_id = p_b
                    and s.telefone_chave = ag_titular(p_b, a.cliente_chave)
                    and s.status in ('ativo', 'inadimplente') and not s.excluido) then 'site' else 'avulso' end
    into v_modo from ag_agendamentos a where a.id = p_ignorar;
  for r in select j.ini, j.fim from ag_janelas(p_b, p_barb, p_data, coalesce(v_modo, 'site')) j order by j.ini loop
    m := r.ini;
    v_fimb := r.fim;
    while m + v_dur <= v_fimb loop
      if (p_data + ag_m2t(m)) >= v_lim
         and ag_conflito(p_b, p_barb, p_data, ag_m2t(m), ag_m2t(m + v_dur), p_ignorar) is null then
        return next to_char(ag_m2t(m), 'HH24:MI');
      end if;
      m := m + v_passo;
    end loop;
  end loop;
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
  v_lim int; v_lp int; v_max int; v_tit text; v_para text;   -- 067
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

  if p_data < v_hoje or p_data > v_hoje + ag_dias_site(p_barbearia, v_chave) then   -- 069
    return json_build_object('ok',false,'motivo','data'); end if;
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
  -- 067: contrato com limite próprio (pai e filhos no mesmo número): o horário leva o nome de quem vem, "Pedro (Jean)"
  v_tit := v_nome;
  if v_ass.id is not null then
    v_lim := ag_clube_lim(p_barbearia, v_chave); v_lp := ag_clube_lim_proprio(p_barbearia, v_chave);
    if v_lp is not null then
      v_tit := coalesce(nullif(btrim(coalesce(ag_assin_nome(p_barbearia, v_chave), v_ass.nome, '')), ''), v_nome);
      v_para := btrim(left(regexp_replace(regexp_replace(coalesce(p_cliente_nome, ''), '[^[:alpha:] .''-]', '', 'g'), '\s+', ' ', 'g'), 40));
      if length(v_para) >= 2 and lower(v_para) not in (lower(v_tit), lower(split_part(v_tit, ' ', 1)), 'cliente clube') then
        v_nome := v_para || ' (' || split_part(v_tit, ' ', 1) || ')';
      else v_nome := v_tit; end if;
    end if;
  end if;
  if length(v_nome) < 2 then return json_build_object('ok',false,'motivo','nome'); end if;
  -- 065: um telefone (ou um aparelho) não enche a agenda sozinho
  if c.site_max_por_telefone > 0 then
    perform pg_advisory_xact_lock(hashtext('ag_site_fone|' || p_barbearia::text || v_chave));
    select count(*) into v_cnt from ag_agendamentos
     where barbearia_id = p_barbearia and cliente_chave = v_chave and origem = 'site' and status = 'confirmado'
       and (data + fim) > v_agora;
    -- 067: quem tem limite próprio ganha espaço na mesma proporção
    v_max := greatest(c.site_max_por_telefone, ceil(c.site_max_por_telefone * coalesce(v_lp, 0)::numeric / greatest(c.clube_limite, 1))::int);
    if v_cnt >= v_max then
      return json_build_object('ok',false,'motivo','limite_telefone','limite',v_max); end if;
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
    if v_cnt >= v_lim then   -- 067
      return json_build_object('ok',false,'motivo','limite_clube','limite',v_lim); end if;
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
  perform ag_cliente_upsert(p_barbearia, v_tit, p_cliente_telefone);   -- 067: o cadastro fica no nome do titular
  v_cred := ag_cred_usar(p_barbearia, v_ag);
  if c.site_protecao then perform ag_uso_ok(p_barbearia, 'marcar', 30, true); end if;   -- 065: só conta o que foi marcado
  return json_build_object('ok', true, 'id', v_ag,
    'inicio', to_char(p_inicio,'HH24:MI'), 'fim', to_char(v_fim,'HH24:MI'), 'duracao', v_dur,
    'credito_usado', v_cred);
end; $$;

create or replace function ag_cli_remarcar(p_barbearia uuid, p_token text, p_id uuid, p_barbeiro uuid, p_data date, p_inicio time)
returns json language plpgsql security definer set search_path = public as $$
declare c ag_config; s ag_cli_sessoes; a ag_agendamentos; v_mot text; v_dur int; v_hoje date := ag_hoje();
        v_cnt int; r jsonb; n ag_agendamentos;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or not c.cliente_area then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  s := ag_cli_sessao(p_barbearia, p_token);
  if s.id is null then return json_build_object('ok', false, 'motivo', 'sessao'); end if;
  if p_data is null or p_inicio is null then return json_build_object('ok', false, 'motivo', 'data'); end if;
  select * into a from ag_agendamentos where id = p_id and barbearia_id = p_barbearia and cliente_chave = s.chave for update;
  if a.id is null then return json_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  v_mot := ag_cli_pode(a, c, 'remarcar');
  if v_mot is not null then return json_build_object('ok', false, 'motivo', v_mot); end if;
  if (p_barbeiro, p_data, p_inicio) = (a.barbeiro_id, a.data, a.inicio) then
    return json_build_object('ok', false, 'motivo', 'igual'); end if;
  if not (ag_cli_barbs(a) ? coalesce(p_barbeiro::text, '')) then return json_build_object('ok', false, 'motivo', 'barbeiro'); end if;
  if p_data < v_hoje or p_data > v_hoje + ag_dias_site(p_barbearia, a.cliente_chave) then   -- 069
    return json_build_object('ok', false, 'motivo', 'data'); end if;
  if (p_data + p_inicio) < ag_agora() + make_interval(mins => coalesce(c.antecedencia_min, 0)) then
    return json_build_object('ok', false, 'motivo', 'passado'); end if;
  v_dur := ag_cli_dur(a.id, p_barbeiro);
  perform pg_advisory_xact_lock(hashtext(p_barbeiro::text || p_data::text));
  if not exists(select 1 from ag_cli_livres(p_barbearia, p_barbeiro, p_data, v_dur, a.id) h
                 where h = to_char(p_inicio, 'HH24:MI')) then
    return json_build_object('ok', false, 'motivo', coalesce(
      ag_conflito(p_barbearia, p_barbeiro, p_data, p_inicio, ag_m2t(least(ag_t2m(p_inicio) + v_dur, 1439)), a.id), 'indisponivel'));
  end if;
  -- clube: trazer o horário para dentro do período não pode passar do limite
  if a.is_clube and p_data < v_hoje + c.clube_janela_dias
     and not (a.data >= v_hoje and a.data < v_hoje + c.clube_janela_dias) then
    perform pg_advisory_xact_lock(hashtext(p_barbearia::text || ag_titular(p_barbearia, a.cliente_chave)));
    select count(*) into v_cnt from ag_agendamentos
     where barbearia_id = p_barbearia and cliente_chave = any(ag_chaves_limite(p_barbearia, a.cliente_chave))
       and is_clube and status = 'confirmado'
       and id <> a.id and data >= v_hoje and data < v_hoje + c.clube_janela_dias;
    if v_cnt >= ag_clube_lim(p_barbearia, a.cliente_chave) then   -- 067
      return json_build_object('ok', false, 'motivo', 'limite_clube', 'limite', ag_clube_lim(p_barbearia, a.cliente_chave)); end if;
  end if;
  r := ag_x_remarcar(p_barbearia, jsonb_build_object('id', a.id, 'barbeiro_id', p_barbeiro, 'data', p_data,
                                                     'inicio', to_char(p_inicio, 'HH24:MI')));
  if not coalesce((r->>'ok')::boolean, false) then return r::json; end if;
  update ag_agendamentos set remarcacoes_site = coalesce(remarcacoes_site, 0) + 1 where id = a.id
  returning * into n;
  return json_build_object('ok', true, 'id', n.id, 'data', n.data, 'inicio', to_char(n.inicio, 'HH24:MI'),
                           'fim', to_char(n.fim, 'HH24:MI'), 'barbeiro', coalesce(ag_n_barb(n.barbeiro_id), ''),
                           'preco_antes', r->'preco_antes', 'preco', r->'preco');
end; $$;

create or replace function ag_entrar_fila(p_barbearia uuid, p_barbeiro uuid, p_data date, p_cliente_nome text,
                                          p_cliente_telefone text, p_servico_id uuid, p_horario text default null)
returns json language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_snome text; v_chave text := ag_chave(p_cliente_telefone); c ag_config; v_n int; v_barb uuid;
        v_hr text; v_de time; v_ate time;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or not c.fila_ativa then return json_build_object('ok',false,'motivo','fila_off'); end if;
  if length(v_chave) < 10 then return json_build_object('ok',false,'motivo','telefone_invalido'); end if;
  if length(btrim(coalesce(p_cliente_nome,''))) < 2 then return json_build_object('ok',false,'motivo','nome'); end if;
  if p_data is not null and (p_data < ag_hoje() or p_data > ag_hoje() + coalesce(ag_dias_site(p_barbearia, v_chave), 21)) then
    return json_build_object('ok',false,'motivo','data'); end if;
  select h.rotulo, h.de, h.ate into v_hr, v_de, v_ate from ag_fila_horario(p_horario) h;
  if btrim(coalesce(p_horario,'')) <> '' and v_hr is null then
    return json_build_object('ok',false,'motivo','horario'); end if;
  select count(*) into v_n from ag_fila_espera
   where barbearia_id = p_barbearia and cliente_chave = v_chave and criado_em > now() - interval '1 day';
  if v_n >= c.fila_limite_dia then return json_build_object('ok', true, 'id', null, 'repetido', true); end if;
  -- profissional vazio = "sem preferência"
  select id into v_barb from ag_barbeiros where id = p_barbeiro and barbearia_id = p_barbearia;
  select nome into v_snome from ag_servicos where id = p_servico_id and barbearia_id = p_barbearia;
  insert into ag_fila_espera(barbearia_id,barbeiro_id,data,cliente_nome,cliente_telefone,cliente_chave,servico_id,servico_nome,
                             horario_desejado,hora_de,hora_ate)
  values(p_barbearia, v_barb, p_data, btrim(p_cliente_nome), p_cliente_telefone, v_chave,
         case when v_snome is not null then p_servico_id end, v_snome, v_hr, v_de, v_ate)
  returning id into v_id;
  perform ag_cliente_upsert(p_barbearia, p_cliente_nome, p_cliente_telefone);
  return json_build_object('ok', true, 'id', v_id);
end; $$;

create or replace function ag_livres_dia(p_barbearia uuid, p_data date, p_servico uuid, p_adicional uuid default null)
returns json language plpgsql security definer set search_path = public as $$
declare r record; v_dur int; v_n int; v_pri text; v_out jsonb := '[]'::jsonb; v_avulso boolean;
begin
  if p_barbearia is null or p_data is null or p_servico is null then return '[]'::json; end if;
  if not exists(select 1 from ag_servicos where id = p_servico and barbearia_id = p_barbearia
                  and ativo and site and not is_adicional) then
    return '[]'::json; end if;
  if p_adicional is not null and not exists(select 1 from ag_servicos where id = p_adicional and barbearia_id = p_barbearia
                                               and ativo and site and is_adicional) then
    return '[]'::json; end if;
  v_avulso := not exists(select 1 from ag_servicos where id = p_servico and is_clube);
  for r in select x.id from ag_barbeiros x
            where x.barbearia_id = p_barbearia and x.ativo and x.site order by x.ordem, x.nome loop
    continue when not ag_faz(r.id, p_servico) or (p_adicional is not null and not ag_faz(r.id, p_adicional));
    v_dur := ag_dur(r.id, p_servico) + case when p_adicional is not null then ag_dur(r.id, p_adicional) else 0 end;
    select count(*)::int, min(h) into v_n, v_pri from ag_horarios_site(p_barbearia, r.id, p_data, v_dur, v_avulso) h;
    v_out := v_out || jsonb_build_object('barbeiro_id', r.id, 'livres', v_n, 'primeiro', v_pri,
      'atende', v_n > 0 or exists(select 1 from ag_janelas(p_barbearia, r.id, p_data, case when v_avulso then 'avulso' else 'site' end) j   -- 069
         where not exists(select 1 from ag_bloqueios q where q.barbearia_id = p_barbearia and q.data = p_data and (q.barbeiro_id is null or q.barbeiro_id = r.id)
                            and ag_t2m(q.inicio) <= j.ini and ag_t2m(q.fim) >= least(j.fim, 1439))));
  end loop;
  return v_out::json;
end; $$;

create or replace function ag_cli_dados(p_barbearia uuid, p_token text) returns json
language plpgsql security definer set search_path = public as $$
declare c ag_config; s ag_cli_sessoes; v_agora timestamp := ag_agora(); v_tel text; v_nome text;
        v_rec json; v_prox jsonb; v_hist jsonb;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or not c.cliente_area then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  s := ag_cli_sessao(p_barbearia, p_token);
  if s.id is null then return json_build_object('ok', false, 'motivo', 'sessao'); end if;

  select k.telefone, nullif(btrim(k.nome), '') into v_tel, v_nome
    from ag_clientes k where k.barbearia_id = p_barbearia and k.chave = s.chave;
  if v_nome is null or v_tel is null then
    select coalesce(v_tel, a.cliente_telefone), coalesce(v_nome, nullif(btrim(a.cliente_nome), ''))
      into v_tel, v_nome
      from ag_agendamentos a where a.barbearia_id = p_barbearia and a.cliente_chave = s.chave
     order by a.criado_em desc limit 1;
  end if;
  if v_nome is null or v_tel is null then
    select coalesce(v_tel, x.telefone), coalesce(v_nome, nullif(btrim(x.nome), '')) into v_tel, v_nome
      from ag_assinantes x where x.barbearia_id = p_barbearia and x.telefone_chave = s.chave and not x.excluido
     order by (x.status = 'ativo') desc limit 1;
  end if;
  if v_nome is null or v_tel is null then
    select coalesce(v_tel, f.telefone), coalesce(v_nome, nullif(btrim(f.nome), '')) into v_tel, v_nome
      from ag_assinante_fones f where f.barbearia_id = p_barbearia and f.telefone_chave = s.chave;
  end if;
  v_tel := coalesce(regexp_replace(coalesce(v_tel, ''), '\D', '', 'g'), '');
  if length(v_tel) in (12, 13) and left(v_tel, 2) = '55' then v_tel := substr(v_tel, 3); end if;
  if length(v_tel) not in (10, 11) then v_tel := s.chave; end if;
  v_rec := ag_reconhecer(p_barbearia, v_tel);

  select coalesce(jsonb_agg(x.j order by x.data, x.inicio), '[]'::jsonb) into v_prox from (
    select a.data, a.inicio, jsonb_build_object(
      'id', a.id, 'data', a.data, 'inicio', to_char(a.inicio, 'HH24:MI'), 'fim', to_char(a.fim, 'HH24:MI'),
      'duracao', a.duracao_min,
      'barbeiro_id', a.barbeiro_id, 'barbeiro', coalesce(ag_n_barb(a.barbeiro_id), ''),
      'servicos', coalesce(ag_n_servicos(a.id), ''),
      'clube', a.is_clube,
      'para', case when ag_clube_lim_proprio(p_barbearia, s.chave) is not null then btrim(regexp_replace(a.cliente_nome, '\s*\([^)]*\)\s*$', '')) end,   -- 067
      'valor', (select coalesce(sum(i.preco), 0) from ag_agendamento_servicos i where i.agendamento_id = a.id and not i.is_clube),
      'pago', (select coalesce(sum(p.valor), 0) from ag_pagamentos p where p.agendamento_id = a.id),
      'credito_usado', a.credito_usado,
      'cancelar', ag_cli_pode(a, c, 'cancelar'),
      'remarcar', ag_cli_pode(a, c, 'remarcar'),
      'pode_com', ag_cli_barbs(a), 'dias', ag_dias_site(p_barbearia, a.cliente_chave)) as j   -- 069
      from ag_agendamentos a
     where a.barbearia_id = p_barbearia and a.cliente_chave = s.chave and a.status = 'confirmado'
       and (a.data + a.fim) > v_agora
     order by a.data, a.inicio limit 20) x;

  select coalesce(jsonb_agg(x.j order by x.data desc, x.inicio desc), '[]'::jsonb) into v_hist from (
    select a.data, a.inicio, jsonb_build_object(
      'data', a.data, 'inicio', to_char(a.inicio, 'HH24:MI'),
      'barbeiro', coalesce(ag_n_barb(a.barbeiro_id), ''), 'servicos', coalesce(ag_n_servicos(a.id), '')) as j
      from ag_agendamentos a
     where a.barbearia_id = p_barbearia and a.cliente_chave = s.chave
       and (a.status = 'concluido' or (a.status = 'confirmado' and (a.data + a.fim) <= v_agora))
     order by a.data desc, a.inicio desc limit 6) x;

  return json_build_object('ok', true,
    'nome', coalesce(v_nome, ''),
    'telefone', v_tel,
    'regras', json_build_object(
      'cancelar', c.cliente_cancelar, 'remarcar', c.cliente_remarcar,
      'cancelar_min', c.cancelar_antecedencia_min, 'remarcar_min', c.remarcar_antecedencia_min,
      'remarcar_max', greatest(c.cliente_remarcar_max, 1)),
    'proximos', v_prox,
    'historico', v_hist,
    'credito', ag_cred_info(p_barbearia, s.chave),
    'a_receber', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', a.id, 'data', a.data, 'servicos', coalesce(ag_n_servicos(a.id), ''),
        'barbeiro', coalesce(ag_n_barb(a.barbeiro_id), ''), 'valor', a.a_receber) order by a.data), '[]'::jsonb)
        from ag_agendamentos a where a.barbearia_id = p_barbearia and a.cliente_chave = s.chave
         and a.status = 'concluido' and a.a_receber > 0),
    'pagar_online', ag_pag_on(p_barbearia),
    'clube', case when coalesce((v_rec->>'assinante')::boolean, false) then json_build_object(
        'plano', v_rec->'plano', 'atraso', v_rec->'atraso', 'cobranca', v_rec->'cobranca') end);
end; $$;

revoke all on function ag_dias_site(uuid, text) from public, anon, authenticated;
