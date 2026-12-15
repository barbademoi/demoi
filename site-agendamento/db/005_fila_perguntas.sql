-- ============================================================================
-- 005 — FILA DE ESPERA COM PERGUNTAS
--  O cliente que entra na fila responde:
--    • Qual horário gostaria?  (qualquer, manhã, tarde, fim da tarde ou um horário certo)
--    • Qual serviço?
--    • Profissional de preferência?  (ou "sem preferência")
--  Só acrescenta colunas na tabela da fila (ag_fila_espera, que é do sistema
--  novo). Nenhuma tabela do BarberMeta é tocada. Pode rodar de novo sem estragar.
-- ============================================================================

alter table ag_fila_espera
  add column if not exists horario_desejado text,  -- o que o cliente escolheu, do jeito que aparece no painel
  add column if not exists hora_de  time,           -- faixa desejada; vazio = sem limite desse lado
  add column if not exists hora_ate time;

-- traduz a resposta de "Qual horário gostaria?".
-- Recebe: qualquer | manha | tarde | fim | HH:MM.  Resposta inválida volta sem rótulo.
create or replace function ag_fila_horario(p text, out rotulo text, out de time, out ate time)
language plpgsql immutable set search_path = public as $$
declare c text := lower(btrim(coalesce(p, '')));
begin
  if c = '' then return; end if;
  case c
    when 'qualquer' then rotulo := 'Qualquer horário';
    when 'manha'    then rotulo := 'Manhã (até 12h)';                               ate := '12:00';
    when 'tarde'    then rotulo := 'Tarde (12h às 17h)';             de := '12:00'; ate := '17:00';
    when 'fim'      then rotulo := 'Fim da tarde (depois das 17h)';  de := '17:00';
    else
      if c ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then rotulo := c; de := c::time; ate := c::time; end if;
  end case;
end; $$;

-- a função pública ganha a resposta do horário (p_horario). O site antigo, que
-- não manda esse campo, continua funcionando: ele fica vazio.
drop function if exists ag_entrar_fila(uuid, uuid, date, text, text, uuid);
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

-- painel: a lista da fila mostra o horário desejado
create or replace function ag_x_fila(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true, 'itens', coalesce(jsonb_agg(jsonb_build_object(
     'id',f.id,'data',f.data,'barbeiro_id',f.barbeiro_id,'barbeiro',coalesce(br.apelido,br.nome),
     'cliente_nome',f.cliente_nome,'cliente_telefone',f.cliente_telefone,'cliente_chave',f.cliente_chave,
     'servico_id',f.servico_id,'servico_nome',f.servico_nome,'status',f.status,'obs',f.obs,'criado_em',f.criado_em,
     'horario',f.horario_desejado,'hora_de',to_char(f.hora_de,'HH24:MI'),'hora_ate',to_char(f.hora_ate,'HH24:MI'),
     'assinante', exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = f.cliente_chave
                           and s.status = 'ativo' and not s.excluido))
     order by f.data nulls last, f.criado_em), '[]'::jsonb))
    from ag_fila_espera f left join ag_barbeiros br on br.id = f.barbeiro_id
   where f.barbearia_id = b
     and case when coalesce((d->>'todos')::boolean, false) then f.criado_em > now() - interval '30 days'
              else f.status in ('aguardando','chamado') end $$;

-- painel: "Adicionar à fila" também guarda o horário desejado
create or replace function ag_x_fila_add(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid; v_ch text := ag_chave(d->>'cliente_telefone'); v_snome text; v_sid uuid; v_barb uuid;
        v_hr text; v_de time; v_ate time;
begin
  if length(v_ch) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
  if length(btrim(coalesce(d->>'cliente_nome',''))) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;
  select h.rotulo, h.de, h.ate into v_hr, v_de, v_ate from ag_fila_horario(d->>'horario') h;
  if btrim(coalesce(d->>'horario','')) <> '' and v_hr is null then
    return jsonb_build_object('ok',false,'motivo','horario'); end if;
  select id, nome into v_sid, v_snome from ag_servicos where id = nullif(d->>'servico_id','')::uuid and barbearia_id = b;
  select id into v_barb from ag_barbeiros where id = nullif(d->>'barbeiro_id','')::uuid and barbearia_id = b;
  insert into ag_fila_espera(barbearia_id,barbeiro_id,data,cliente_nome,cliente_telefone,cliente_chave,servico_id,servico_nome,obs,status,
                             horario_desejado,hora_de,hora_ate)
  values(b, v_barb, nullif(d->>'data','')::date, btrim(d->>'cliente_nome'), d->>'cliente_telefone', v_ch,
         v_sid, v_snome, nullif(btrim(coalesce(d->>'obs','')),''), 'aguardando', v_hr, v_de, v_ate)
  returning id into v_id;
  perform ag_cliente_upsert(b, d->>'cliente_nome', d->>'cliente_telefone');
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

-- permissões: o site chama só ag_entrar_fila; o tradutor e as funções do painel
-- não ficam expostos (o Supabase dá permissão automática a toda função nova)
revoke execute on function ag_fila_horario(text) from public, anon, authenticated;
revoke execute on function ag_x_fila(uuid, jsonb), ag_x_fila_add(uuid, jsonb) from public, anon, authenticated;
revoke execute on function ag_entrar_fila(uuid, uuid, date, text, text, uuid, text) from public;
grant  execute on function ag_entrar_fila(uuid, uuid, date, text, text, uuid, text) to anon, authenticated;
