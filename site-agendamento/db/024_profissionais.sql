-- ============================================================================
-- 024: profissionais com tudo numa tela, entrar com o WhatsApp, adicional que não
-- ocupa tempo, desconto de membro do clube, sugestão de clientes ao agendar e, no
-- site, o aviso de limite do clube e quem tem horário no dia (popup da fila).
--
--   · Profissionais: a ficha de cada um salva dados, serviços, horário de trabalho e
--     o acesso ao painel de uma vez (ação profissional_salvar). O usuário de quem tem
--     acesso é o WhatsApp do cadastro (guardado como DDD + 8 últimos: entra com ou sem
--     o 9). Trocou o número no cadastro, o usuário troca junto. A senha continua sendo
--     criada pelo dono e passada para a pessoa. Recepção e gerente (sem coluna na
--     agenda) também entram com o WhatsApp (usuario_salvar com "whatsapp").
--   · Adicional "não ocupa tempo": não soma minutos no horário (ag_dur = 0), no site,
--     no painel, na comanda e na área do cliente.
--   · Desconto de membro: % em cada serviço e produto. Vale para quem tem plano ativo e
--     está com a mensalidade em dia (ou também em atraso, se ligado em Configurações).
--     Entra sozinho no preço ao marcar (site e painel), ao acrescentar serviço na
--     comanda e ao trocar de profissional; no checkout o painel já mostra o preço com
--     desconto. Serviço do clube continua sem cobrança.
--   · Sugestão de clientes (cli_sugerir): ao digitar nome ou número no agendamento,
--     até 8 clientes, quem é do clube, o plano e os serviços do plano.
--   · Site: ag_reconhecer diz se o assinante já está no limite de horários do clube
--     (só sim ou não: quais são os horários, só na área do cliente, com o código) e se
--     tem desconto; ag_livres_dia diz quantos horários livres cada profissional tem no
--     dia (o popup da fila oferece outro profissional).
--
-- Só mexe nas tabelas e funções ag_* do sistema novo. Só acrescenta colunas.
-- Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- colunas novas
alter table ag_servicos add column if not exists sem_tempo             boolean      not null default false;
alter table ag_servicos add column if not exists desconto_clube        numeric(5,2) not null default 0;
alter table ag_produtos add column if not exists desconto_clube        numeric(5,2) not null default 0;
alter table ag_config   add column if not exists desconto_clube_atraso boolean      not null default false;
alter table ag_usuarios add column if not exists telefone              text;
do $$ begin
  if not exists(select 1 from pg_constraint where conname = 'ag_servicos_desc_ok') then
    alter table ag_servicos add constraint ag_servicos_desc_ok check (desconto_clube between 0 and 100);
  end if;
  if not exists(select 1 from pg_constraint where conname = 'ag_produtos_desc_ok') then
    alter table ag_produtos add constraint ag_produtos_desc_ok check (desconto_clube between 0 and 100);
  end if;
end $$;
-- o site lê só estas duas colunas novas do serviço (o resto continua como estava)
grant select (sem_tempo, desconto_clube) on ag_servicos to anon, authenticated;
-- duração do serviço com o profissional: adicional "não ocupa tempo" conta 0 minutos (base: 004b_regras.sql)
create or replace function ag_dur(p_barbeiro uuid, p_servico uuid) returns int
language sql stable set search_path = public as $$
  select case when exists(select 1 from ag_servicos s where s.id = p_servico and s.is_adicional and s.sem_tempo) then 0 else
         coalesce((select bs.duracao_min from ag_barbeiro_servico bs where bs.barbeiro_id = p_barbeiro and bs.servico_id = p_servico),
                  (select s.duracao_min from ag_servicos s where s.id = p_servico), 0) end $$;

-- ---------------------------------------------------------------- ajudantes
-- porcentagem de 0 a 100 (aceita vírgula); inválida = null
create or replace function ag_pct_ok(p text) returns numeric
language plpgsql immutable set search_path = public as $$
declare v numeric;
begin
  begin
    v := replace(btrim(coalesce(p, '')), ',', '.')::numeric;
  exception when others then
    return null;
  end;
  if v is null or v < 0 or v > 100 then return null; end if;   -- NaN e infinito caem aqui
  return round(v, 2);
end; $$;

-- o texto digitado no "usuário" parece um telefone (só números e sinais, de 10 a 13 dígitos)
create or replace function ag_parece_fone(p text) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(btrim(p), '') ~ '^[0-9 ()+.-]+$'
     and length(regexp_replace(coalesce(p, ''), '\D', '', 'g')) between 10 and 13 $$;

-- minúsculas e sem acento (busca de nome: "joao" acha "João")
create or replace function ag_sem_acento(p text) returns text
language sql immutable set search_path = public as $$
  select translate(lower(coalesce(p, '')), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn') $$;

-- tem desconto de membro: plano ativo (ou inadimplente) e mensalidade em dia;
-- com "desconto_clube_atraso" ligado em Configurações, mesmo em atraso
create or replace function ag_membro_desc(b uuid, p_chave text) returns boolean
language sql stable set search_path = public as $$
  select coalesce(length(p_chave) >= 10, false)
     and exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = p_chave
                  and s.status in ('ativo', 'inadimplente') and not s.excluido)
     and (coalesce((select c.desconto_clube_atraso from ag_config c where c.barbearia_id = b), false)
          or ag_atraso(b, p_chave) is null) $$;

-- preço do serviço com o profissional; membro com desconto paga menos; clube não cobra
create or replace function ag_preco_m(p_barbeiro uuid, p_servico uuid, p_membro boolean) returns numeric
language sql stable set search_path = public as $$
  select case when s.is_clube then 0
              when coalesce(p_membro, false) and s.desconto_clube > 0
                then round(ag_preco(p_barbeiro, s.id) * (100 - least(s.desconto_clube, 100)) / 100, 2)
              else ag_preco(p_barbeiro, s.id) end
    from ag_servicos s where s.id = p_servico $$;

-- preço do produto; membro com desconto paga menos
create or replace function ag_preco_prod_m(p_produto uuid, p_membro boolean) returns numeric
language sql stable set search_path = public as $$
  select case when coalesce(p_membro, false) and p.desconto_clube > 0
                then round(p.preco * (100 - least(p.desconto_clube, 100)) / 100, 2)
              else p.preco end
    from ag_produtos p where p.id = p_produto $$;
-- site: reconhece o assinante; agora também diz se ele tem desconto de membro e se já está
-- no limite de horários do clube (só sim ou não: os horários em si só na área do cliente, com o código) (base: 019_pagamentos.sql)
create or replace function ag_reconhecer(p_barbearia uuid, p_telefone text)
returns json language plpgsql security definer set search_path = public as $$
declare v_ch text := ag_chave(p_telefone); a ag_assinantes; p ag_planos; v_atr jsonb;
        v_on boolean; v_itens jsonb := '[]'::jsonb; c ag_config; v_cnt int;
begin
  select * into a from ag_assinantes
   where barbearia_id = p_barbearia and telefone_chave = v_ch
     and status in ('ativo','inadimplente') and not excluido
   order by (status = 'ativo') desc
   limit 1;
  if a.id is null then return json_build_object('assinante', false); end if;
  select * into p from ag_planos
   where barbearia_id = p_barbearia and ativo
     and (id = a.plano_id or (a.plano_id is null and lower(btrim(nome)) = lower(btrim(a.plano))))
   limit 1;
  v_atr := ag_atraso(p_barbearia, v_ch);
  v_on := ag_pag_clube_on(p_barbearia, v_ch);
  select * into c from ag_config where barbearia_id = p_barbearia;
  -- a mesma conta do ag_agendar (horários do clube confirmados na janela)
  select count(*) into v_cnt from ag_agendamentos
   where barbearia_id = p_barbearia and cliente_chave = v_ch and is_clube and status = 'confirmado'
     and data >= ag_hoje() and data < ag_hoje() + coalesce(c.clube_janela_dias, 7);
  if v_on then v_itens := ag_pag_itens(p_barbearia, v_ch); end if;
  return json_build_object('assinante', true,
    'nome', split_part(btrim(coalesce(a.nome,'')), ' ', 1),
    'plano', coalesce(p.nome, a.plano),
    'servicos', case when p.id is not null and cardinality(p.servicos) > 0 then to_json(p.servicos) end,
    'desconto', ag_membro_desc(p_barbearia, v_ch),
    'limite', coalesce(c.clube_limite, 2),
    'no_limite', v_cnt >= coalesce(c.clube_limite, 2),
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

-- site: agendar. Igual à 011; o preço do serviço avulso e do adicional sai com o desconto de membro (base: 011_atraso_encaixe.sql)
create or replace function ag_agendar(
  p_barbearia uuid, p_barbeiro uuid, p_data date, p_inicio time,
  p_cliente_nome text, p_cliente_telefone text,
  p_servico_id uuid, p_adicional_id uuid, p_pagamento text)
returns json language plpgsql security definer set search_path = public as $$
declare
  c ag_config; v_chave text := ag_chave(p_cliente_telefone);
  v_sp ag_servicos; v_sa ag_servicos; v_ass ag_assinantes;
  v_dur int; v_fimm int; v_fim time; v_ag uuid; v_cnt int; v_conf text; v_plano uuid[];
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
  if v_fimm > ag_t2m(c.fechamento) then return json_build_object('ok',false,'motivo','fora_expediente'); end if;
  v_fim := ag_m2t(v_fimm);
  if not exists(select 1 from ag_horarios where barbeiro_id = p_barbeiro and dow = extract(dow from p_data)::int
                 and inicio <= p_inicio and fim >= v_fim) then
    return json_build_object('ok',false,'motivo','fora_horario'); end if;

  -- assinante (em dia ou com a mensalidade atrasada)
  select * into v_ass from ag_assinantes
   where barbearia_id = p_barbearia and telefone_chave = v_chave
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
    if length(btrim(coalesce(v_ass.nome,''))) >= 2 then v_nome := btrim(v_ass.nome); end if;
  end if;
  if length(v_nome) < 2 then return json_build_object('ok',false,'motivo','nome'); end if;
  v_membro := ag_membro_desc(p_barbearia, v_chave);

  -- serializa reservas do mesmo barbeiro/dia (e do mesmo cliente do clube)
  perform pg_advisory_xact_lock(hashtext(p_barbeiro::text || p_data::text));
  if v_sp.is_clube then
    perform pg_advisory_xact_lock(hashtext(p_barbearia::text || v_chave));
    select count(*) into v_cnt from ag_agendamentos
     where barbearia_id = p_barbearia and cliente_chave = v_chave and is_clube and status = 'confirmado'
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
         ag_preco_m(p_barbeiro, v_sp.id, v_membro), 'principal', v_sp.is_clube);
  if v_sa.id is not null then
    insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo,is_clube)
    values(v_ag, v_sa.id, v_sa.nome, ag_dur(p_barbeiro, v_sa.id), ag_preco_m(p_barbeiro, v_sa.id, v_membro), 'adicional', false);
  end if;
  perform ag_cliente_upsert(p_barbearia, v_nome, p_cliente_telefone);
  return json_build_object('ok', true, 'id', v_ag,
    'inicio', to_char(p_inicio,'HH24:MI'), 'fim', to_char(v_fim,'HH24:MI'), 'duracao', v_dur);
end; $$;

-- painel: agendar. Igual à 011; preço com o desconto de membro (base: 011_atraso_encaixe.sql)
create or replace function ag_x_agendar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  c ag_config;
  v_barb uuid := nullif(d->>'barbeiro_id','')::uuid;
  v_data0 date := nullif(d->>'data','')::date;
  v_ini time := nullif(d->>'inicio','')::time;
  v_tel text := btrim(coalesce(d->>'cliente_telefone',''));
  v_chave text := ag_chave(d->>'cliente_telefone');
  v_nome text := btrim(coalesce(d->>'cliente_nome',''));
  v_obs text := nullif(btrim(coalesce(d->>'obs','')),'');
  v_enc boolean := coalesce((d->>'encaixe')::boolean, false);
  v_forcar boolean := coalesce((d->>'forcar')::boolean, false);
  v_atraso_ok boolean := coalesce((d->>'atraso_ok')::boolean, false);
  v_sem int := greatest(coalesce(nullif(d->>'repetir_semanas','')::int, 0), 0);
  v_vezes int := least(greatest(coalesce(nullif(d->>'repetir_vezes','')::int, 1), 1), 52);
  v_servs uuid[]; v_sid uuid; sv ag_servicos; v_ass ag_assinantes; v_plano uuid[];
  v_dur int := 0; v_clube boolean := false; v_fimm int; v_fim time;
  v_rec uuid; v_dia date; k int; v_ag uuid; v_cnt int; v_mot text; v_enc_k boolean; v_atr jsonb;
  v_criados jsonb := '[]'::jsonb; v_falhas jsonb := '[]'::jsonb; v_membro boolean;
begin
  select * into c from ag_config where barbearia_id = b;
  if v_barb is null or not exists(select 1 from ag_barbeiros where id = v_barb and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','barbeiro'); end if;
  if v_data0 is null or v_ini is null then return jsonb_build_object('ok',false,'motivo','data'); end if;
  if length(v_chave) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
  select array_agg(x::uuid) into v_servs from jsonb_array_elements_text(coalesce(d->'servicos','[]'::jsonb)) x;
  if v_servs is null or cardinality(v_servs) = 0 then return jsonb_build_object('ok',false,'motivo','servico'); end if;
  foreach v_sid in array v_servs loop
    select * into sv from ag_servicos where id = v_sid and barbearia_id = b;
    if sv.id is null then return jsonb_build_object('ok',false,'motivo','servico'); end if;
    v_dur := v_dur + ag_dur(v_barb, v_sid);
    if sv.is_clube then v_clube := true; end if;
  end loop;
  if v_dur <= 0 then v_dur := c.passo_min; end if;
  v_fimm := ag_t2m(v_ini) + v_dur;
  if v_fimm > 1439 then return jsonb_build_object('ok',false,'motivo','fora_expediente'); end if;
  v_fim := ag_m2t(v_fimm);

  if v_clube then
    select * into v_ass from ag_assinantes
     where barbearia_id = b and telefone_chave = v_chave and status in ('ativo','inadimplente') and not excluido
     order by (status = 'ativo') desc
     limit 1;
    if v_ass.id is null then return jsonb_build_object('ok',false,'motivo','sem_plano'); end if;
    if not v_forcar then
      v_plano := ag_plano_servicos(b, v_chave);
      if v_plano is not null and cardinality(v_plano) > 0 then
        foreach v_sid in array v_servs loop
          if (select s2.is_clube from ag_servicos s2 where s2.id = v_sid) and not (v_sid = any(v_plano)) then
            return jsonb_build_object('ok',false,'motivo','plano'); end if;
        end loop;
      end if;
    end if;
    if length(v_nome) < 2 then v_nome := btrim(coalesce(v_ass.nome,'')); end if;
  end if;
  if length(v_nome) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;

  -- mensalidade em atraso: o painel avisa e só marca depois do "marcar mesmo assim"
  if not v_atraso_ok then
    v_atr := ag_atraso(b, v_chave);
    if v_atr is not null then
      return jsonb_build_object('ok',false,'motivo','inadimplente','atraso',v_atr); end if;
  end if;

  v_membro := ag_membro_desc(b, v_chave);
  if v_sem > 0 and v_vezes > 1 then v_rec := gen_random_uuid(); else v_vezes := 1; end if;

  for k in 0 .. v_vezes - 1 loop
    v_dia := v_data0 + (k * v_sem * 7);
    v_mot := null; v_enc_k := false;
    perform pg_advisory_xact_lock(hashtext(v_barb::text || v_dia::text));
    -- confere sempre; com "Encaixe" o problema de horário é aceito e só então fica marcado como encaixe
    if v_fimm > ag_t2m(c.fechamento) then v_mot := 'fora_expediente';
    elsif not exists(select 1 from ag_horarios where barbeiro_id = v_barb and dow = extract(dow from v_dia)::int
                       and inicio <= v_ini and fim >= v_fim) then v_mot := 'fora_horario';
    else v_mot := ag_conflito(b, v_barb, v_dia, v_ini, v_fim, null);
    end if;
    if v_mot is not null and v_enc then v_enc_k := true; v_mot := null; end if;
    if v_mot is null and v_clube and not v_forcar then
      perform pg_advisory_xact_lock(hashtext(b::text || v_chave));
      select count(*) into v_cnt from ag_agendamentos
       where barbearia_id = b and cliente_chave = v_chave and is_clube and status = 'confirmado'
         and data >= ag_hoje() and data < ag_hoje() + c.clube_janela_dias;
      if v_cnt >= c.clube_limite then v_mot := 'limite_clube'; end if;
    end if;
    if v_mot is null then
      begin
        insert into ag_agendamentos(barbearia_id,barbeiro_id,cliente_nome,cliente_telefone,cliente_chave,data,inicio,fim,
                                    duracao_min,is_clube,origem,obs,encaixe,recorrencia_id)
        values(b,v_barb,v_nome,v_tel,v_chave,v_dia,v_ini,v_fim,v_dur,v_clube,'painel',v_obs,v_enc_k,v_rec)
        returning id into v_ag;
        insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo,is_clube)
        select v_ag, s2.id, s2.nome, ag_dur(v_barb, s2.id),
               ag_preco_m(v_barb, s2.id, v_membro),
               case when s2.is_adicional then 'adicional' else 'principal' end, s2.is_clube
          from unnest(v_servs) with ordinality u(sid, ord) join ag_servicos s2 on s2.id = u.sid
         order by u.ord;
        v_criados := v_criados || jsonb_build_object('data', v_dia, 'id', v_ag);
      exception when unique_violation then
        v_mot := 'ocupado';
      end;
    end if;
    if v_mot is not null then v_falhas := v_falhas || jsonb_build_object('data', v_dia, 'motivo', v_mot); end if;
  end loop;
  if jsonb_array_length(v_criados) > 0 then perform ag_cliente_upsert(b, v_nome, v_tel); end if;
  return jsonb_build_object('ok', jsonb_array_length(v_criados) > 0, 'criados', v_criados, 'falhas', v_falhas,
                            'motivo', case when jsonb_array_length(v_criados) = 0 then v_falhas->0->>'motivo' end);
end; $$;

-- painel: comanda em aberto. Igual à 016; serviço acrescentado sai com o desconto de membro (base: 016_comanda.sql)
create or replace function ag_x_comanda_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  ag ag_agendamentos; a2 ag_agendamentos; c ag_config; w ag_wa_config; sv ag_servicos;
  v_enc boolean := coalesce((d->>'encaixe')::boolean, false);
  v_forcar boolean := coalesce((d->>'forcar')::boolean, false);
  v_ids uuid[];
  v_nome text; v_tel text; v_chave text; v_fone text; v_obs text; v_ch text;
  m_nome boolean := false; m_tel boolean := false; m_srv boolean := false; m_obs boolean := false;
  v_chave_mudou boolean := false; v_fone_mudou boolean := false; v_clube_add boolean := false;
  v_servs uuid[]; v_old uuid[]; v_sid uuid; v_n int; v_tem int;
  v_dur int; v_fimm int; v_fim time; v_conf text; v_clube boolean; v_plano uuid[]; v_cnt int;
  v_msgs int := 0; v_nova bigint; v_ini timestamptz; v_membro boolean;
begin
  select * into c from ag_config where barbearia_id = b;
  select * into ag from ag_agendamentos where id = nullif(d->>'id','')::uuid and barbearia_id = b for update;
  if ag.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  v_ids := array[ag.id];
  -- serviços que o horário tem agora
  select array_agg(i.servico_id order by i.servico_id) into v_old
    from ag_agendamento_servicos i where i.agendamento_id = ag.id and i.servico_id is not null;

  -- ------------------------------------------------ o que mudou
  if d ? 'obs' then
    v_obs := nullif(left(btrim(coalesce(d->>'obs','')), 500), '');
    m_obs := v_obs is distinct from ag.obs;
  end if;
  if d ? 'cliente_nome' then
    v_nome := left(btrim(regexp_replace(coalesce(d->>'cliente_nome',''), '\s+', ' ', 'g')), 120);
    if length(v_nome) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;
    m_nome := v_nome is distinct from ag.cliente_nome;
  end if;
  if d ? 'cliente_telefone' then
    v_tel := left(btrim(coalesce(d->>'cliente_telefone','')), 30);
    v_chave := ag_chave(v_tel);
    if length(coalesce(v_chave,'')) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
    m_tel := v_tel is distinct from ag.cliente_telefone;
    v_chave_mudou := v_chave is distinct from ag.cliente_chave;
    v_fone := ag_wa_fone(v_tel);
    v_fone_mudou := v_fone is distinct from ag_wa_fone(ag.cliente_telefone);
  end if;
  if d ? 'servicos' then
    if jsonb_typeof(d->'servicos') is distinct from 'array' then
      return jsonb_build_object('ok',false,'motivo','servico'); end if;
    if exists(select 1 from jsonb_array_elements_text(d->'servicos') x
               where x !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
      return jsonb_build_object('ok',false,'motivo','servico'); end if;
    select array_agg(x::uuid order by x::uuid) into v_servs from jsonb_array_elements_text(d->'servicos') x;
    if v_servs is null or cardinality(v_servs) > 30 then return jsonb_build_object('ok',false,'motivo','servico'); end if;
    m_srv := v_servs is distinct from v_old;
  end if;

  if not (m_nome or m_tel or m_srv or m_obs) then return jsonb_build_object('ok', true, 'mudou', false); end if;
  -- nome, telefone e serviços só na comanda em aberto
  if (m_nome or m_tel or m_srv) and ag.status <> 'confirmado' then
    return jsonb_build_object('ok',false,'motivo','status'); end if;

  -- recorrente: nome e telefone também nos próximos horários da série
  if coalesce((d->>'serie')::boolean, false) and ag.recorrencia_id is not null and (m_nome or m_tel) then
    select array_agg(x.id order by x.data, x.inicio) into v_ids from ag_agendamentos x
     where x.barbearia_id = b and x.recorrencia_id = ag.recorrencia_id and x.status = 'confirmado'
       and (x.data, x.inicio) >= (ag.data, ag.inicio);
    perform 1 from ag_agendamentos x where x.id = any(v_ids) order by x.id for update;
  end if;

  -- ------------------------------------------------ serviços
  if m_srv then
    -- confere só os acrescentados (os que já estavam ficam como estão)
    for v_sid, v_n in select u, count(*)::int from unnest(v_servs) u group by u loop
      select count(*)::int into v_tem from ag_agendamento_servicos i where i.agendamento_id = ag.id and i.servico_id = v_sid;
      continue when v_n <= v_tem;
      select * into sv from ag_servicos where id = v_sid and barbearia_id = b;
      if sv.id is null then return jsonb_build_object('ok',false,'motivo','servico'); end if;
      if not (v_enc or v_forcar) and not ag_faz(ag.barbeiro_id, v_sid) then
        return jsonb_build_object('ok',false,'motivo','nao_faz'); end if;
      if sv.is_clube then v_clube_add := true; end if;
    end loop;
  end if;

  -- ------------------------------------------------ clube: telefone novo ou serviço do clube acrescentado
  -- (antes de mexer em qualquer coisa; serviços do clube da lista final pelo cadastro do serviço)
  v_ch := case when m_tel then v_chave else ag.cliente_chave end;
  v_clube := case when m_srv then v_clube_add or exists(select 1 from ag_agendamento_servicos i
                                   where i.agendamento_id = ag.id and i.is_clube and i.servico_id = any(v_servs))
                  else ag.is_clube end;
  if v_clube and (v_chave_mudou or v_clube_add) then
    if not exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = v_ch
                    and s.status in ('ativo','inadimplente') and not s.excluido) then
      return jsonb_build_object('ok',false,'motivo','sem_plano'); end if;
    if not v_forcar then
      -- o plano cobre os serviços do clube (só os acrescentados, se o telefone é o mesmo)
      v_plano := ag_plano_servicos(b, v_ch);
      if v_plano is not null and cardinality(v_plano) > 0 and exists(
           select 1 from unnest(case when m_srv then v_servs else v_old end) u
             join ag_servicos s2 on s2.id = u and s2.is_clube
            where not (u = any(v_plano)) and (v_chave_mudou or not (u = any(coalesce(v_old, '{}'::uuid[]))))) then
        return jsonb_build_object('ok',false,'motivo','plano'); end if;
      -- limite do clube: conta como horário novo do clube para esse telefone
      if v_chave_mudou or not ag.is_clube then
        perform pg_advisory_xact_lock(hashtext(b::text || v_ch));
        select count(*) into v_cnt from ag_agendamentos x
         where x.barbearia_id = b and x.cliente_chave = v_ch and x.is_clube and x.status = 'confirmado'
           and x.data >= ag_hoje() and x.data < ag_hoje() + c.clube_janela_dias and not (x.id = any(v_ids));
        if v_cnt >= c.clube_limite then return jsonb_build_object('ok',false,'motivo','limite_clube'); end if;
      end if;
    end if;
  end if;

  if m_srv then
    v_membro := ag_membro_desc(b, v_ch);
    -- daqui em diante, um problema desfaz tudo (raise 'motivo:...': o ag_adm desfaz e devolve o motivo)
    delete from ag_agendamento_servicos x
     using (select i.id, i.servico_id, row_number() over (partition by i.servico_id order by i.id) rn
              from ag_agendamento_servicos i where i.agendamento_id = ag.id and i.servico_id is not null) k
     where x.id = k.id and k.rn > (select count(*) from unnest(v_servs) u where u = k.servico_id);
    insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube)
    select ag.id, s.id, s.nome, ag_dur(ag.barbeiro_id, s.id),
           ag_preco_m(ag.barbeiro_id, s.id, v_membro),
           case when s.is_adicional then 'adicional' else 'principal' end, s.is_clube
      from (select u, count(*)::int n from unnest(v_servs) u group by u) q
      join ag_servicos s on s.id = q.u and s.barbearia_id = b
      cross join lateral generate_series(1, q.n - (select count(*)::int from ag_agendamento_servicos i
                                                    where i.agendamento_id = ag.id and i.servico_id = q.u)) g;

    select coalesce(sum(i.duracao_min), 0)::int, coalesce(bool_or(i.is_clube), false)
      into v_dur, v_clube from ag_agendamento_servicos i where i.agendamento_id = ag.id;
    if v_dur <= 0 then v_dur := c.passo_min; end if;
    v_fimm := ag_t2m(ag.inicio) + v_dur;
    if v_fimm > 1439 then raise exception 'motivo:fora_expediente'; end if;
    v_fim := ag_m2t(v_fimm);
    -- só o tempo a mais é conferido (o que já estava marcado continua valendo)
    if v_fim > ag.fim then
      perform pg_advisory_xact_lock(hashtext(ag.barbeiro_id::text || ag.data::text));
      if v_fimm > ag_t2m(c.fechamento) then v_conf := 'fora_expediente';
      elsif not exists(select 1 from ag_horarios h where h.barbeiro_id = ag.barbeiro_id
                         and h.dow = extract(dow from ag.data)::int and h.inicio <= ag.fim and h.fim >= v_fim) then
        v_conf := 'fora_horario';
      else v_conf := ag_conflito(b, ag.barbeiro_id, ag.data, ag.fim, v_fim, ag.id);
      end if;
      if v_conf is not null and not v_enc then raise exception 'motivo:%', v_conf; end if;
    end if;
    update ag_agendamentos set fim = v_fim, duracao_min = v_dur, is_clube = v_clube,
           encaixe = ag.encaixe or v_conf is not null, atualizado_em = now()
     where id = ag.id;
  end if;

  -- ------------------------------------------------ nome e telefone
  if m_nome or m_tel then
    update ag_agendamentos set
       cliente_nome     = case when m_nome then v_nome else cliente_nome end,
       cliente_telefone = case when m_tel then v_tel else cliente_telefone end,
       cliente_chave    = case when m_tel then v_chave else cliente_chave end,
       atualizado_em    = now()
     where id = any(v_ids);
    if m_tel then perform ag_cliente_upsert(b, coalesce(v_nome, ag.cliente_nome), v_tel); end if;

    -- mensagens automáticas que ainda vão sair: nome novo e número novo
    if v_fone_mudou and v_fone is null then
      update ag_wa_saida set status = 'cancelado', motivo = 'telefone alterado', atualizado_em = now()
       where barbearia_id = b and ref_id = any(v_ids) and status = 'pendente';
    else
      update ag_wa_saida set
         nome     = case when m_nome then left(v_nome, 120) else nome end,
         telefone = case when v_fone_mudou then v_fone else telefone end,
         chave    = case when v_fone_mudou then ag_chave(v_fone) else chave end,
         atualizado_em = now()
       where barbearia_id = b and ref_id = any(v_ids) and status = 'pendente';
    end if;
    get diagnostics v_msgs = row_count;

    -- a confirmação já tinha saído para o número antigo: o número novo recebe uma
    if v_fone_mudou and v_fone is not null then
      select * into w from ag_wa_config where barbearia_id = b;
      select * into a2 from ag_agendamentos where id = ag.id;
      v_ini := ag_wa_inicio(a2);
      if w.barbearia_id is not null and w.ligado and w.confirmacao and v_ini > now() + interval '30 minutes'
         and not exists(select 1 from ag_wa_saida s where s.ref_id = a2.id and s.status = 'pendente'
                          and s.tipo in ('confirmacao','remarcado'))
         and exists(select 1 from ag_wa_saida s where s.ref_id = a2.id and s.tipo in ('confirmacao','remarcado')
                      and s.status in ('enviando','enviado','entregue','lido') and s.telefone is distinct from v_fone) then
        v_nova := ag_wa_por(b, 'confirmacao', a2.id, ag_wa_ref(a2), 'conf:' || a2.id || ':' || v_fone,
                            a2.cliente_telefone, a2.cliente_nome, null, now() + interval '1 minute',
                            v_ini - interval '30 minutes');
      end if;
    end if;
  end if;

  -- ------------------------------------------------ observação
  if m_obs then update ag_agendamentos set obs = v_obs, atualizado_em = now() where id = ag.id; end if;

  return jsonb_build_object('ok', true, 'mudou', true, 'alterados', cardinality(v_ids),
    'mensagens', v_msgs, 'confirmacao', v_nova is not null,
    'fim', case when m_srv then to_char(v_fim, 'HH24:MI') end,
    'encaixe', case when m_srv then ag.encaixe or v_conf is not null end);
end; $$;

-- painel: remarcar e arrastar. Igual à 011; trocou de profissional: o preço dele, com o desconto de membro (base: 011_atraso_encaixe.sql)
create or replace function ag_x_remarcar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare ag ag_agendamentos; c ag_config;
  v_barb uuid; v_dia date; v_ini time; v_dur int; v_fimm int; v_fim time; v_conf text;
  v_enc boolean := coalesce((d->>'encaixe')::boolean, false);
  v_forcar boolean := coalesce((d->>'forcar')::boolean, false);
begin
  select * into c from ag_config where barbearia_id = b;
  select * into ag from ag_agendamentos where id = nullif(d->>'id','')::uuid and barbearia_id = b for update;
  if ag.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  if ag.status <> 'confirmado' then return jsonb_build_object('ok',false,'motivo','status'); end if;
  v_barb := coalesce(nullif(d->>'barbeiro_id','')::uuid, ag.barbeiro_id);
  v_dia  := coalesce(nullif(d->>'data','')::date, ag.data);
  v_ini  := coalesce(nullif(d->>'inicio','')::time, ag.inicio);
  if not exists(select 1 from ag_barbeiros where id = v_barb and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','barbeiro'); end if;
  -- outro profissional: ele precisa fazer os serviços do agendamento (forcar/encaixe passa por cima)
  if v_barb <> ag.barbeiro_id and not (v_enc or v_forcar) and exists(
       select 1 from ag_agendamento_servicos i
        where i.agendamento_id = ag.id and i.servico_id is not null and not ag_faz(v_barb, i.servico_id)) then
    return jsonb_build_object('ok',false,'motivo','nao_faz'); end if;
  select coalesce(sum(case when i.servico_id is not null then ag_dur(v_barb, i.servico_id) else i.duracao_min end),0)::int
    into v_dur from ag_agendamento_servicos i where i.agendamento_id = ag.id;
  if v_dur <= 0 then v_dur := ag.duracao_min; end if;
  v_fimm := ag_t2m(v_ini) + v_dur;
  if v_fimm > 1439 then return jsonb_build_object('ok',false,'motivo','fora_expediente'); end if;
  v_fim := ag_m2t(v_fimm);
  perform pg_advisory_xact_lock(hashtext(v_barb::text || v_dia::text));
  -- confere sempre; com "Encaixe" o problema de horário é aceito e só então fica marcado como encaixe
  if v_fimm > ag_t2m(c.fechamento) then v_conf := 'fora_expediente';
  elsif not exists(select 1 from ag_horarios where barbeiro_id = v_barb and dow = extract(dow from v_dia)::int
                     and inicio <= v_ini and fim >= v_fim) then v_conf := 'fora_horario';
  else v_conf := ag_conflito(b, v_barb, v_dia, v_ini, v_fim, ag.id);
  end if;
  if v_conf is not null and not v_enc then return jsonb_build_object('ok',false,'motivo',v_conf); end if;
  update ag_agendamentos set barbeiro_id = v_barb, data = v_dia, inicio = v_ini, fim = v_fim, duracao_min = v_dur,
         encaixe = (v_conf is not null), atualizado_em = now()
   where id = ag.id;
  -- trocou de profissional: tempo e preço passam a ser os dele (clube continua sem cobrança)
  update ag_agendamento_servicos
     set duracao_min = ag_dur(v_barb, servico_id),
         preco = case when v_barb <> ag.barbeiro_id and not is_clube
                      then ag_preco_m(v_barb, servico_id, ag_membro_desc(b, ag.cliente_chave)) else preco end
   where agendamento_id = ag.id and servico_id is not null;
  return jsonb_build_object('ok', true);
end; $$;

-- painel: dia da agenda. Igual à 019, mais "desc_membro" em cada horário (o checkout usa) (base: 019_pagamentos.sql)
create or replace function ag_x_dia(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_data date := coalesce(nullif(d->>'data','')::date, ag_hoje()); v_cob jsonb;
begin
  -- assinantes com horário no dia que têm mensalidade em aberto até o dia, ou contrato inadimplente
  select coalesce(jsonb_object_agg(x.ch, x.j), '{}'::jsonb) into v_cob from (
    select s.telefone_chave ch,
           jsonb_build_object('contrato', s.status, 'qtd', coalesce(p.qtd, 0), 'valor', coalesce(p.valor, 0),
                              'vencimento', p.venc) j
      from (select distinct a.cliente_chave ch from ag_agendamentos a
             where a.barbearia_id = b and a.data = v_data and a.status in ('confirmado','concluido')) g
      join ag_assinantes s on s.barbearia_id = b and s.telefone_chave = g.ch and not s.excluido
      left join lateral (select count(*) qtd, sum(c.valor) valor, min(c.vencimento) venc
                           from ag_cob_ciclos(b, v_data - 400, v_data, g.ch) c
                          where c.status in ('aberta','vencida')) p on true
     where s.status = 'inadimplente' or p.qtd > 0
  ) x;

  return jsonb_build_object('ok', true, 'data', v_data, 'dow', extract(dow from v_data)::int,
    'agendamentos', coalesce((select jsonb_agg(jsonb_build_object(
        'id',a.id,'barbeiro_id',a.barbeiro_id,'inicio',to_char(a.inicio,'HH24:MI'),'fim',to_char(a.fim,'HH24:MI'),
        'duracao_min',a.duracao_min,'cliente_nome',a.cliente_nome,'cliente_telefone',a.cliente_telefone,
        'cliente_chave',a.cliente_chave,'is_clube',a.is_clube,'status',a.status,'origem',a.origem,'obs',a.obs,
        'encaixe',a.encaixe,'recorrente',a.recorrencia_id is not null,'desconto',a.desconto,'total',a.total,
        'assinante', exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = a.cliente_chave
                              and s.status = 'ativo' and not s.excluido),
        'clube_cob', case when a.status in ('confirmado','concluido') then v_cob -> a.cliente_chave end,
        'desc_membro', a.status = 'confirmado' and exists(select 1 from ag_assinantes s where s.barbearia_id = b
                         and s.telefone_chave = a.cliente_chave and s.status in ('ativo','inadimplente') and not s.excluido)
                       and ag_membro_desc(b, a.cliente_chave),
        'servicos', coalesce((select jsonb_agg(jsonb_build_object('servico_id',i.servico_id,'nome',i.nome,'preco',i.preco,
                                     'duracao_min',i.duracao_min,'tipo',i.tipo,'is_clube',i.is_clube,'valor_final',i.valor_final)
                                     order by i.tipo desc, i.nome)
                                from ag_agendamento_servicos i where i.agendamento_id = a.id),'[]'::jsonb),
        'produtos', coalesce((select jsonb_agg(jsonb_build_object('nome',v.nome,'qtd',v.qtd,'total',v.total))
                                from ag_vendas_produtos v where v.agendamento_id = a.id),'[]'::jsonb),
        'pagamentos', coalesce((select jsonb_agg(jsonb_build_object('forma_nome',p.forma_nome,'valor',p.valor,'online',p.checkout_id is not null))
                                from ag_pagamentos p where p.agendamento_id = a.id),'[]'::jsonb)
      ) order by a.inicio) from ag_agendamentos a where a.barbearia_id = b and a.data = v_data),'[]'::jsonb),
    'bloqueios', coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'barbeiro_id',x.barbeiro_id,
        'inicio',to_char(x.inicio,'HH24:MI'),'fim',to_char(x.fim,'HH24:MI'),'motivo',x.motivo) order by x.inicio)
      from ag_bloqueios x where x.barbearia_id = b and x.data = v_data),'[]'::jsonb),
    'resumo', (select jsonb_build_object(
        'agendados',  count(*) filter (where g.status = 'confirmado'),
        'concluidos', count(*) filter (where g.status = 'concluido'),
        'cancelados', count(*) filter (where g.status = 'cancelado'),
        'faltas',     count(*) filter (where g.status = 'nao_compareceu'),
        'faturado', (select coalesce(sum(p.valor),0) from ag_pagamentos p where p.barbearia_id = b and p.data = v_data))
      from ag_agendamentos g where g.barbearia_id = b and g.data = v_data)
  );
end; $$;

-- painel: serviço. Igual à 004c, mais "não ocupa tempo" (só adicional) e desconto de membro (%) (base: 004c_painel.sql)
create or replace function ag_x_servico_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid := nullif(d->>'id','')::uuid; v_nome text := btrim(coalesce(d->>'nome',''));
begin
  if length(v_nome) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;
  if coalesce((d->>'is_clube')::boolean, false) and coalesce((d->>'is_adicional')::boolean, false) then
    return jsonb_build_object('ok',false,'motivo','tipo'); end if;
  if nullif(d->>'desconto_clube','') is not null and ag_pct_ok(d->>'desconto_clube') is null then
    return jsonb_build_object('ok',false,'motivo','desconto'); end if;
  if v_id is null then
    insert into ag_servicos(barbearia_id, nome, ordem)
    values(b, v_nome, coalesce((select max(ordem) + 1 from ag_servicos where barbearia_id = b), 1)) returning id into v_id;
  elsif not exists(select 1 from ag_servicos where id = v_id and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','nao_encontrado');
  end if;
  update ag_servicos set
    nome = v_nome,
    duracao_min = least(greatest(coalesce(nullif(d->>'duracao_min','')::int, duracao_min), 5), 600),
    preco = greatest(coalesce(nullif(d->>'preco','')::numeric, preco), 0),
    is_clube = coalesce((d->>'is_clube')::boolean, is_clube),
    is_adicional = coalesce((d->>'is_adicional')::boolean, is_adicional),
    categoria = nullif(btrim(coalesce(d->>'categoria','')),''),
    comissao_pct = case when nullif(d->>'comissao_pct','') is null then null
                        else least(greatest((d->>'comissao_pct')::numeric, 0), 100) end,
    descricao = nullif(btrim(coalesce(d->>'descricao','')),''),
    site  = coalesce((d->>'site')::boolean, site),
    ativo = coalesce((d->>'ativo')::boolean, ativo),
    ordem = coalesce(nullif(d->>'ordem','')::int, ordem),
    sem_tempo = case when d ? 'sem_tempo' then coalesce((d->>'sem_tempo')::boolean, false) else sem_tempo end,
    desconto_clube = case when d ? 'desconto_clube' then coalesce(ag_pct_ok(d->>'desconto_clube'), 0) else desconto_clube end
  where id = v_id;
  -- "não ocupa tempo" só vale para adicional; serviço do clube já é sem cobrança
  update ag_servicos set sem_tempo = sem_tempo and is_adicional,
         desconto_clube = case when is_clube then 0 else desconto_clube end
   where id = v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

-- painel: produto. Igual à 004c, mais desconto de membro (%) (base: 004c_painel.sql)
create or replace function ag_x_produto_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid := nullif(d->>'id','')::uuid; v_nome text := btrim(coalesce(d->>'nome',''));
begin
  if length(v_nome) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;
  if nullif(d->>'desconto_clube','') is not null and ag_pct_ok(d->>'desconto_clube') is null then
    return jsonb_build_object('ok',false,'motivo','desconto'); end if;
  if v_id is null then
    insert into ag_produtos(barbearia_id, nome, ordem)
    values(b, v_nome, coalesce((select max(ordem) + 1 from ag_produtos where barbearia_id = b), 1)) returning id into v_id;
  elsif not exists(select 1 from ag_produtos where id = v_id and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','nao_encontrado');
  end if;
  update ag_produtos set
    nome = v_nome,
    preco = greatest(coalesce(nullif(d->>'preco','')::numeric, preco), 0),
    custo = case when nullif(d->>'custo','') is null then null else greatest((d->>'custo')::numeric, 0) end,
    estoque = nullif(d->>'estoque','')::int,
    comissao_pct = case when nullif(d->>'comissao_pct','') is null then null
                        else least(greatest((d->>'comissao_pct')::numeric, 0), 100) end,
    ativo = coalesce((d->>'ativo')::boolean, ativo),
    ordem = coalesce(nullif(d->>'ordem','')::int, ordem),
    desconto_clube = case when d ? 'desconto_clube' then coalesce(ag_pct_ok(d->>'desconto_clube'), 0) else desconto_clube end
  where id = v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

-- painel: configurações. Igual à 017, mais o desconto de membro para quem está em atraso (base: 017_site_redes.sql)
create or replace function ag_x_config_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_link text := nullif(btrim(coalesce(d->>'clube_link_pagamento','')),'');
  v_ig text := nullif(btrim(coalesce(d->>'instagram','')),'');
  v_wa text := nullif(btrim(coalesce(d->>'whatsapp','')),'');
begin
  if v_link is not null and ag_link_ok(v_link) is null then
    return jsonb_build_object('ok',false,'motivo','link'); end if;
  if v_ig is not null and ag_instagram_ok(v_ig) is null then
    return jsonb_build_object('ok',false,'motivo','instagram'); end if;
  if v_wa is not null and ag_whatsapp_ok(v_wa) is null then
    return jsonb_build_object('ok',false,'motivo','whatsapp'); end if;
  update ag_config set
    fechamento = coalesce(nullif(d->>'fechamento','')::time, fechamento),
    passo_min = least(greatest(coalesce(nullif(d->>'passo_min','')::int, passo_min), 5), 120),
    clube_limite = greatest(coalesce(nullif(d->>'clube_limite','')::int, clube_limite), 0),
    clube_janela_dias = greatest(coalesce(nullif(d->>'clube_janela_dias','')::int, clube_janela_dias), 1),
    antecedencia_min = greatest(coalesce(nullif(d->>'antecedencia_min','')::int, antecedencia_min), 0),
    cancelar_antecedencia_min = greatest(coalesce(nullif(d->>'cancelar_antecedencia_min','')::int, cancelar_antecedencia_min), 0),
    remarcar_antecedencia_min = greatest(coalesce(nullif(d->>'remarcar_antecedencia_min','')::int, remarcar_antecedencia_min), 0),
    cancel_em_cima_min = least(greatest(coalesce(nullif(d->>'cancel_em_cima_min','')::int, cancel_em_cima_min), 0), 10080),
    fila_ativa = coalesce((d->>'fila_ativa')::boolean, fila_ativa),
    fila_limite_dia = least(greatest(coalesce(nullif(d->>'fila_limite_dia','')::int, fila_limite_dia), 1), 50),
    dias_a_frente = least(greatest(coalesce(nullif(d->>'dias_a_frente','')::int, dias_a_frente), 1), 120),
    comissao_desconta_taxa = coalesce((d->>'comissao_desconta_taxa')::boolean, comissao_desconta_taxa),
    barbearia_nome = coalesce(nullif(btrim(coalesce(d->>'barbearia_nome','')),''), barbearia_nome),
    clube_link_pagamento = case when d ? 'clube_link_pagamento' then ag_link_ok(v_link) else clube_link_pagamento end,
    atraso_site = coalesce((d->>'atraso_site')::boolean, atraso_site),
    atraso_dias_max = least(greatest(coalesce(nullif(d->>'atraso_dias_max','')::int, atraso_dias_max), 0), 365),
    instagram = case when d ? 'instagram' then ag_instagram_ok(v_ig) else instagram end,
    whatsapp = case when d ? 'whatsapp' then ag_whatsapp_ok(v_wa) else whatsapp end,
    desconto_clube_atraso = coalesce((d->>'desconto_clube_atraso')::boolean, desconto_clube_atraso),
    atualizado_em = now()
  where barbearia_id = b;
  return jsonb_build_object('ok', true);
end; $$;

-- equipe: entrar. Igual à 018; o usuário pode ser o WhatsApp (de qualquer jeito: com ou sem
-- o 9, com DDD, com +55, com espaço ou traço). Quem tem usuário antigo (texto) continua entrando com ele. (base: 018_equipe.sql)
create or replace function ag_painel_entrar(p_barbearia uuid, p_login text, p_senha text, p_disp text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_login text := lower(btrim(coalesce(p_login, ''))); v_senha text := btrim(coalesce(p_senha, ''));
        v_fone text := case when ag_parece_fone(p_login) then ag_chave(p_login) end;
        u ag_usuarios; v_tok text; v_ok boolean;
begin
  if p_barbearia is null or v_login = '' or v_senha = '' then
    return jsonb_build_object('ok', false, 'motivo', 'senha'); end if;
  -- tentativas erradas contam pelo número, de qualquer jeito que for digitado
  if v_fone is not null then v_login := v_fone; end if;
  if (select count(*) from ag_usuarios_falhas where barbearia_id = p_barbearia and login = left(v_login, 60)
        and em > now() - interval '15 minutes') >= 8
     or (select count(*) from ag_usuarios_falhas where barbearia_id = p_barbearia
        and em > now() - interval '15 minutes') >= 40 then
    return jsonb_build_object('ok', false, 'motivo', 'bloqueado'); end if;
  select * into u from ag_usuarios where barbearia_id = p_barbearia and login = v_login and ativo;
  if u.id is null and v_fone is not null then   -- usuário antigo só de números, digitado igual
    select * into u from ag_usuarios where barbearia_id = p_barbearia and login = lower(btrim(p_login)) and ativo;
  end if;
  if u.id is null then
    perform extensions.crypt(v_senha, extensions.gen_salt('bf'));   -- mesmo tempo de resposta
    v_ok := false;
  else
    v_ok := u.senha_hash = extensions.crypt(v_senha, u.senha_hash);
  end if;
  if not v_ok then
    insert into ag_usuarios_falhas(barbearia_id, login) values (p_barbearia, left(v_login, 60));
    delete from ag_usuarios_falhas where em < now() - interval '1 day';
    return jsonb_build_object('ok', false, 'motivo', 'senha');
  end if;
  v_tok := 'S1.' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into ag_sessoes(barbearia_id, usuario_id, token_hash, disp, expira_em)
  values (p_barbearia, u.id, encode(extensions.digest(v_tok, 'sha256'), 'hex'), left(p_disp, 64), now() + interval '30 days');
  update ag_usuarios set ultimo_acesso = now() where id = u.id;
  -- no máximo 10 aparelhos por pessoa: os mais antigos saem
  delete from ag_sessoes where usuario_id = u.id
     and id not in (select id from ag_sessoes where usuario_id = u.id order by usado_em desc, id desc limit 10);
  delete from ag_sessoes where expira_em < now();
  return jsonb_build_object('ok', true, 'token', v_tok, 'nome', u.nome);
end; $$;

-- equipe: salvar acesso. Igual à 018; com "whatsapp", o usuário passa a ser o WhatsApp (DDD + 8 últimos) (base: 018_equipe.sql)
create or replace function ag_x_usuario_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid := nullif(d->>'id', '')::uuid; u ag_usuarios;
  v_nome  text := btrim(coalesce(d->>'nome', ''));
  v_login text := lower(btrim(coalesce(d->>'login', '')));
  v_senha text := btrim(coalesce(d->>'senha', ''));
  v_barb  uuid := nullif(d->>'barbeiro_id', '')::uuid;
  v_ativo boolean := coalesce(d->'ativo' <> 'false'::jsonb, true);
  v_perms jsonb := ag_perms_limpar(coalesce(d->'perms', '{}'::jsonb));
  v_wa    text := left(nullif(btrim(coalesce(d->>'whatsapp', '')), ''), 30);
begin
  if v_id is not null then
    select * into u from ag_usuarios where id = v_id and barbearia_id = b for update;
    if u.id is null then raise exception 'motivo:nao_encontrado'; end if;
  end if;
  if v_nome = '' then raise exception 'motivo:nome'; end if;
  if d ? 'whatsapp' then
    if v_wa is null or length(ag_chave(v_wa)) < 10 then raise exception 'motivo:whatsapp_acesso'; end if;
    v_login := ag_chave(v_wa);
  end if;
  if v_login !~ '^[a-z0-9._-]{3,30}$' then raise exception 'motivo:login'; end if;
  if exists(select 1 from ag_usuarios where barbearia_id = b and login = v_login and id is distinct from v_id) then
    raise exception 'motivo:%', case when d ? 'whatsapp' then 'whatsapp_usado' else 'login_usado' end; end if;
  if v_barb is not null then
    if not exists(select 1 from ag_barbeiros where id = v_barb and barbearia_id = b) then
      raise exception 'motivo:barbeiro'; end if;
    if exists(select 1 from ag_usuarios where barbearia_id = b and barbeiro_id = v_barb and id is distinct from v_id) then
      raise exception 'motivo:barbeiro_tem_acesso'; end if;
  end if;
  if (v_id is null or v_senha <> '') and length(v_senha) < 6 then raise exception 'motivo:senha_curta'; end if;
  if v_id is null then
    insert into ag_usuarios(barbearia_id, barbeiro_id, nome, login, senha_hash, ativo, perms, telefone)
    values (b, v_barb, left(v_nome, 60), v_login, extensions.crypt(v_senha, extensions.gen_salt('bf')), v_ativo, v_perms, v_wa)
    returning id into v_id;
  else
    update ag_usuarios
       set barbeiro_id = v_barb, nome = left(v_nome, 60), login = v_login, ativo = v_ativo, perms = v_perms,
           telefone = case when d ? 'whatsapp' then v_wa else telefone end,
           senha_hash = case when v_senha <> '' then extensions.crypt(v_senha, extensions.gen_salt('bf')) else senha_hash end,
           atualizado_em = now()
     where id = v_id;
    -- senha nova ou acesso desligado: os aparelhos conectados saem
    if v_senha <> '' or not v_ativo then delete from ag_sessoes where usuario_id = v_id; end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

-- equipe: lista. Igual à 018, mais o WhatsApp de cada acesso (base: 018_equipe.sql)
create or replace function ag_x_equipe(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true, 'perms_lista', to_jsonb(ag_perms_lista()), 'padrao', ag_perms_padrao(),
    'itens', coalesce((select jsonb_agg(jsonb_build_object(
        'id', u.id, 'nome', u.nome, 'login', u.login, 'barbeiro_id', u.barbeiro_id, 'ativo', u.ativo,
        'telefone', coalesce(u.telefone, (select x.telefone from ag_barbeiros x where x.id = u.barbeiro_id)),
        'perms', ag_perms_limpar(u.perms),
        'ultimo_acesso', to_char(u.ultimo_acesso at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI'),
        'aparelhos', (select count(*) from ag_sessoes s where s.usuario_id = u.id and s.expira_em > now()))
      order by u.ativo desc, u.nome) from ag_usuarios u where u.barbearia_id = b), '[]'::jsonb)) $$;

-- ---------------------------------------------------------------- site: quem tem horário no dia
-- Para o popup da fila: o profissional escolhido não tem horário, mas outro tem?
-- Devolve, para cada profissional do site que faz o serviço (e o adicional), quantos
-- horários livres ele tem no dia e o primeiro. A duração é a de cada profissional.
create or replace function ag_livres_dia(p_barbearia uuid, p_data date, p_servico uuid, p_adicional uuid default null)
returns json language plpgsql security definer set search_path = public as $$
declare r record; v_dur int; v_n int; v_pri text; v_out jsonb := '[]'::jsonb;
begin
  if p_barbearia is null or p_data is null or p_servico is null then return '[]'::json; end if;
  if not exists(select 1 from ag_servicos where id = p_servico and barbearia_id = p_barbearia
                  and ativo and site and not is_adicional) then
    return '[]'::json; end if;
  if p_adicional is not null and not exists(select 1 from ag_servicos where id = p_adicional and barbearia_id = p_barbearia
                                               and ativo and site and is_adicional) then
    return '[]'::json; end if;
  for r in select x.id from ag_barbeiros x
            where x.barbearia_id = p_barbearia and x.ativo and x.site order by x.ordem, x.nome loop
    continue when not ag_faz(r.id, p_servico) or (p_adicional is not null and not ag_faz(r.id, p_adicional));
    v_dur := ag_dur(r.id, p_servico) + case when p_adicional is not null then ag_dur(r.id, p_adicional) else 0 end;
    select count(*)::int, min(h) into v_n, v_pri from ag_horarios_livres(p_barbearia, r.id, p_data, v_dur) h;
    v_out := v_out || jsonb_build_object('barbeiro_id', r.id, 'livres', v_n, 'primeiro', v_pri);
  end loop;
  return v_out::json;
end; $$;

-- ---------------------------------------------------------------- painel: sugestão de clientes
-- Ao digitar no agendamento: nome (2 letras ou mais, cada palavra, sem ligar para acento)
-- ou número (4 dígitos ou mais; com 10 ou mais, o número inteiro, com ou sem o 9).
-- Procura nos clientes e nos assinantes. Até 8: o número exato primeiro, depois quem
-- começa com o que foi digitado, e quem é do clube na frente.
create or replace function ag_x_cli_sugerir(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare q  text := left(btrim(regexp_replace(coalesce(d->>'busca', ''), '\s+', ' ', 'g')), 60);
        qa text; dg text; v_ch text; v jsonb;
begin
  dg := regexp_replace(q, '\D', '', 'g');
  qa := ag_sem_acento(q);
  if length(dg) >= 10 then v_ch := ag_chave(dg); end if;
  if not (length(dg) >= 4 or (length(dg) = 0 and length(q) >= 2)) then
    return jsonb_build_object('ok', true, 'itens', '[]'::jsonb); end if;

  with base as (
    select cl.chave, cl.nome, cl.telefone from ag_clientes cl where cl.barbearia_id = b
    union all
    select s.telefone_chave, s.nome, s.telefone from ag_assinantes s
     where s.barbearia_id = b and not s.excluido
       and not exists(select 1 from ag_clientes c2 where c2.barbearia_id = b and c2.chave = s.telefone_chave)
  ), achados as (
    select distinct on (x.chave) x.chave, x.nome, x.telefone,
           case when v_ch is not null and x.chave = v_ch then 0
                when length(dg) = 0 and ag_sem_acento(x.nome) like qa || '%' then 1
                else 2 end as rel
      from base x
     where case
             when length(dg) >= 10 then x.chave = v_ch
             when length(dg) >= 4 then x.chave like '%' || dg || '%'
                                    or (length(dg) >= 8 and right(x.chave, 8) = right(dg, 8))
                                    or (substr(dg, 3, 1) = '9' and x.chave like left(dg, 2) || substr(dg, 4) || '%')
             else not exists(select 1 from regexp_split_to_table(qa, ' ') w
                              where w <> '' and ag_sem_acento(x.nome) not like '%' || w || '%')
           end
     order by x.chave, (x.nome is null), x.nome
  ), top as (
    select a.* from achados a order by a.rel, ag_sem_acento(a.nome) limit 200
  )
  select coalesce(jsonb_agg(z.j order by z.ord), '[]'::jsonb) into v from (
    select row_number() over (order by t.rel, (s.id is not null) desc, ag_sem_acento(t.nome)) as ord,
           jsonb_build_object('chave', t.chave, 'nome', t.nome, 'telefone', t.telefone,
             'assinante', s.id is not null, 'status', s.status,
             'plano', coalesce(pl.nome, s.plano),
             'plano_servicos', case when pl.id is not null and cardinality(pl.servicos) > 0 then to_jsonb(pl.servicos) end,
             'atraso', case when s.id is not null then ag_atraso(b, t.chave) is not null else false end,
             'desconto', case when s.id is not null then ag_membro_desc(b, t.chave) else false end) as j
      from top t
      left join lateral (select s1.id, s1.status, s1.plano, s1.plano_id from ag_assinantes s1
                          where s1.barbearia_id = b and s1.telefone_chave = t.chave and not s1.excluido
                            and s1.status in ('ativo', 'inadimplente')
                          order by (s1.status = 'ativo') desc limit 1) s on true
      left join lateral (select p1.id, p1.nome, p1.servicos from ag_planos p1
                          where s.id is not null and p1.barbearia_id = b and p1.ativo
                            and (p1.id = s.plano_id or (s.plano_id is null and lower(btrim(p1.nome)) = lower(btrim(s.plano))))
                          limit 1) pl on true
     order by ord limit 8) z;
  return jsonb_build_object('ok', true, 'itens', v);
end; $$;

-- ---------------------------------------------------------------- painel: ficha do profissional
-- Salva tudo de uma vez (um problema desfaz tudo):
--   barbeiro: dados, comissões e serviços (como barbeiro_salvar); sem o campo "telefone", fica o
--             WhatsApp que já estava (o painel da equipe não recebe o WhatsApp dos colegas)
--   horarios: horário de trabalho (como horarios_salvar), e "replicar" para outros profissionais
--   acesso:   {ligado, senha, perms} (só o dono manda): o usuário é o WhatsApp do cadastro
-- Quem já tem acesso e trocou o WhatsApp no cadastro passa a entrar com o número novo. O WhatsApp de
-- quem tem acesso só o dono (ou a própria pessoa) troca.
create or replace function ag_x_profissional_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare r jsonb; v_id uuid; br ag_barbeiros; u ag_usuarios; a jsonb := d->'acesso'; bd jsonb := d->'barbeiro';
        v_tel text; v_ch text; v_senha text; v_lig boolean; v_perms jsonb;
        v_eu jsonb := nullif(current_setting('ag.eu', true), '')::jsonb;
        v_dono boolean;
begin
  if jsonb_typeof(bd) is distinct from 'object' then
    return jsonb_build_object('ok', false, 'motivo', 'nome'); end if;
  v_dono := coalesce(v_eu->>'papel', 'dono') = 'dono';
  if jsonb_typeof(a) = 'object' and not v_dono then
    return jsonb_build_object('ok', false, 'motivo', 'permissao'); end if;
  v_id := nullif(bd->>'id', '')::uuid;
  if v_id is not null then
    select * into br from ag_barbeiros where id = v_id and barbearia_id = b;
    if br.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
    select * into u from ag_usuarios where barbearia_id = b and barbeiro_id = v_id for update;
    if not (bd ? 'telefone') then bd := bd || jsonb_build_object('telefone', br.telefone); end if;
  end if;
  v_tel := nullif(btrim(coalesce(bd->>'telefone', '')), '');
  if v_tel is not null and (length(ag_chave(v_tel)) < 10 or length(v_tel) > 30) then
    return jsonb_build_object('ok', false, 'motivo', 'whatsapp_prof'); end if;
  v_ch := ag_chave(v_tel);
  v_lig := case when jsonb_typeof(a) = 'object' then coalesce((a->>'ligado')::boolean, false) end;
  -- quem entra no painel precisa de WhatsApp (é o usuário dele)
  if v_tel is null and (v_lig or (v_lig is null and u.id is not null and u.ativo)) then
    return jsonb_build_object('ok', false, 'motivo', 'whatsapp_acesso'); end if;
  if u.id is not null and ag_chave(br.telefone) is distinct from v_ch and not v_dono
     and u.id::text is distinct from v_eu->>'usuario_id' then
    return jsonb_build_object('ok', false, 'motivo', 'permissao'); end if;
  if length(v_ch) >= 10 and (u.id is not null or v_lig)
     and exists(select 1 from ag_usuarios where barbearia_id = b and login = v_ch and id is distinct from u.id) then
    return jsonb_build_object('ok', false, 'motivo', 'whatsapp_usado'); end if;

  r := ag_x_barbeiro_salvar(b, bd);
  if r->'ok' is distinct from 'true'::jsonb then return r; end if;
  v_id := (r->>'id')::uuid;

  if jsonb_typeof(d->'horarios') = 'array' then
    r := ag_x_horarios_salvar(b, jsonb_build_object('barbeiro_id', v_id, 'horarios', d->'horarios',
                                                    'replicar', coalesce(d->'replicar', '[]'::jsonb)));
    if r->'ok' is distinct from 'true'::jsonb then
      raise exception 'motivo:%', coalesce(r->>'motivo', 'horario_invalido'); end if;
  end if;

  select * into br from ag_barbeiros where id = v_id;
  -- quem já tem acesso entra com o WhatsApp do cadastro (o nome acompanha o cadastro)
  if u.id is not null then
    update ag_usuarios
       set login = case when length(v_ch) >= 10 then v_ch else login end,
           nome = left(br.nome, 60), atualizado_em = now()
     where id = u.id and (login is distinct from case when length(v_ch) >= 10 then v_ch else login end
                          or nome is distinct from left(br.nome, 60));
  end if;

  if v_lig is not null then
    v_senha := btrim(coalesce(a->>'senha', ''));
    v_perms := ag_perms_limpar(case when jsonb_typeof(a->'perms') = 'object' then a->'perms'
                                    when u.id is not null then u.perms else ag_perms_padrao() end);
    if v_lig then
      if (u.id is null or v_senha <> '') and length(v_senha) < 6 then raise exception 'motivo:senha_curta'; end if;
      if u.id is null then
        insert into ag_usuarios(barbearia_id, barbeiro_id, nome, login, senha_hash, ativo, perms)
        values (b, v_id, left(br.nome, 60), v_ch, extensions.crypt(v_senha, extensions.gen_salt('bf')), true, v_perms);
      else
        update ag_usuarios
           set ativo = true, perms = v_perms, atualizado_em = now(),
               senha_hash = case when v_senha <> '' then extensions.crypt(v_senha, extensions.gen_salt('bf')) else senha_hash end
         where id = u.id;
        -- senha nova: os aparelhos conectados saem
        if v_senha <> '' then delete from ag_sessoes where usuario_id = u.id; end if;
      end if;
    elsif u.id is not null then
      -- acesso desligado: guarda as permissões e tira os aparelhos
      update ag_usuarios set ativo = false, perms = v_perms, atualizado_em = now() where id = u.id;
      delete from ag_sessoes where usuario_id = u.id;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;
-- ações novas do painel. Igual à 021, mais cli_sugerir e profissional_salvar (base: 021_push.sql)
create or replace function ag_adm_exec_extra(b uuid, p_acao text, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
begin
  case p_acao
    when 'pag_status'         then return ag_x_pag_status(b, d);
    when 'pag_config'         then return ag_x_pag_config(b, d);
    when 'pag_config_salvar'  then return ag_x_pag_config_salvar(b, d);
    when 'pagamentos'         then return ag_x_pagamentos(b, d);
    when 'pag_cancelar'       then return ag_x_pag_cancelar(b, d);
    when 'cli_config_salvar'  then return ag_x_cli_config_salvar(b, d);
    when 'push_info'          then return ag_x_push_info(b, d);
    when 'push_inscrever'     then return ag_x_push_inscrever(b, d);
    when 'push_preferencias'  then return ag_x_push_preferencias(b, d);
    when 'push_remover'       then return ag_x_push_remover(b, d);
    when 'push_teste'         then return ag_x_push_teste(b, d);
    when 'push_config_salvar' then return ag_x_push_config_salvar(b, d);
    when 'cli_sugerir'        then return ag_x_cli_sugerir(b, d);
    when 'profissional_salvar' then return ag_x_profissional_salvar(b, d);
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

-- quem pode o quê nas ações novas. Igual à 023, mais:
--   cli_sugerir: quem marca ou fecha comanda (mostra nome, telefone e se é do clube; só o necessário para marcar)
--   profissional_salvar: Configurações; o acesso ao painel (senha, permissões, ligar e desligar) só o dono (base: 023_pag_taxas.sql)
create or replace function ag_adm_permite_extra(b uuid, u jsonb, p_acao text, d jsonb) returns boolean
language plpgsql stable set search_path = public as $$
begin
  if p_acao = 'pag_status' then return true; end if;
  if p_acao = 'cli_sugerir' then
    return ag_pode(u, 'agendar') or ag_pode(u, 'finalizar') or ag_pode(u, 'clientes'); end if;
  if p_acao = 'profissional_salvar' then
    if d ? 'acesso' and coalesce(u->>'papel', '') <> 'dono' then return false; end if;
    return ag_pode(u, 'config'); end if;
  -- a chave de API do checkout: só o dono grava ou apaga (023)
  if p_acao = 'pag_config_salvar' and (d ? 'api_chave' or d ? 'apagar_chave')
     and coalesce(u->>'papel', '') <> 'dono' then
    return false; end if;
  if p_acao in ('pag_config', 'pag_config_salvar', 'cli_config_salvar', 'push_config_salvar') then return ag_pode(u, 'config'); end if;
  if p_acao in ('pagamentos', 'pag_cancelar') then
    return ag_pode(u, 'caixa') or ag_pode(u, 'relatorios') or ag_pode(u, 'clube'); end if;
  -- cada um mexe só nos próprios aparelhos (as funções conferem quem é)
  if p_acao in ('push_info', 'push_inscrever', 'push_preferencias', 'push_remover', 'push_teste') then return true; end if;
  return false;
end; $$;

-- ---------------------------------------------------------------- permissões
-- ajudantes e ações novas do painel: só por dentro (ag_adm, com a senha ou a sessão)
revoke all on function ag_pct_ok(text), ag_parece_fone(text), ag_sem_acento(text), ag_membro_desc(uuid, text),
  ag_preco_m(uuid, uuid, boolean), ag_preco_prod_m(uuid, boolean),
  ag_x_cli_sugerir(uuid, jsonb), ag_x_profissional_salvar(uuid, jsonb) from public, anon, authenticated;
-- o site pergunta quem tem horário no dia (só horários livres, como ag_horarios_livres)
revoke all on function ag_livres_dia(uuid, date, uuid, uuid) from public;
grant execute on function ag_livres_dia(uuid, date, uuid, uuid) to anon, authenticated;
