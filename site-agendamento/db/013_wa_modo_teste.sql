-- ============================================================================
-- 013: WhatsApp em modo de teste só lê as respostas dos números de teste.
--
-- Para testar, o dono pode conectar o próprio celular na Z-API. Aí as conversas
-- pessoais dele também chegam ao sistema. Antes, um contato pessoal que
-- mandasse só "sair" ou "pare" ficava gravado (nome e número) e marcado como
-- "não quer receber". Agora, em modo de teste, de quem não é número de teste
-- nada é lido nem gravado.
-- Exceção: quem recebeu de verdade uma mensagem automática nos últimos 7 dias
-- continua podendo responder (caso o modo de teste seja ligado de novo depois
-- de valer para todos), para o "3" de um cliente não se perder.
-- Fora do modo de teste nada muda.
--
-- Só troca a função ag_wa_rec_msg (da 012). Pode rodar de novo.
-- ============================================================================

-- resposta do cliente
create or replace function ag_wa_rec_msg(c ag_wa_config, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_txt text; v_cmd text; v_fone text; v_lid text; v_chave text; v_nome text; v_msg text; v_ref text; v_x text;
        v_ag uuid; a ag_agendamentos; v_ini timestamptz; v_eid bigint; v_res text; v_resp text; v_canc int;
        v_cli text; v_citou boolean := false; v_futuros int;
begin
  if coalesce((p->>'fromMe')::boolean, false) or coalesce((p->>'isGroup')::boolean, false)
     or coalesce((p->>'isNewsletter')::boolean, false) or coalesce((p->>'broadcast')::boolean, false)
     or coalesce((p->>'isStatusReply')::boolean, false) then return; end if;
  v_txt := coalesce(p#>>'{text,message}', p#>>'{buttonsResponseMessage,message}', p#>>'{listResponseMessage,title}', '');
  v_cmd := ag_wa_comando(v_txt);
  if v_cmd is null then return; end if;            -- conversa normal: nada é gravado
  v_msg := nullif(left(coalesce(p->>'messageId', ''), 120), '');
  v_nome := left(nullif(btrim(coalesce(p->>'senderName', p->>'chatName', '')), ''), 80);
  -- quem mandou: o número, ou o "LID" que o WhatsApp às vezes manda no lugar dele
  foreach v_x in array array[p->>'phone', p->>'senderPhone', p->>'participantPhone'] loop
    if v_x ~ '^\d{10,13}$' then v_fone := ag_wa_fone(v_x); end if;
    exit when v_fone is not null;
  end loop;
  v_lid := nullif(left(coalesce(p->>'senderLid', p->>'chatLid',
                                case when p->>'phone' like '%@lid' then p->>'phone' end, ''), 80), '');
  if v_fone is not null then
    v_chave := ag_chave(v_fone);
  elsif v_lid is not null then
    select k.chave, k.telefone into v_chave, v_fone from ag_wa_contatos k
     where k.barbearia_id = c.barbearia_id and k.lid = v_lid limit 1;
  end if;
  -- modo de teste: só contam os números de teste e quem recebeu de verdade uma mensagem
  -- automática nos últimos 7 dias (se o modo de teste foi ligado de novo depois de valer
  -- para todos). De qualquer outro número nada é lido nem gravado: com um celular
  -- pessoal conectado, as conversas pessoais ficam de fora.
  if c.modo_teste and not (v_chave is not null and (
       v_chave = any(array(select ag_chave(x) from unnest(c.teste_telefones) x))
       or exists(select 1 from ag_wa_saida s
                  where s.barbearia_id = c.barbearia_id and s.chave = v_chave and s.tipo <> 'resposta'
                    and s.status in ('enviado','entregue','lido') and s.enviado_em > now() - interval '7 days'))) then
    return;
  end if;
  if v_chave is null then
    -- não sabemos quem é: só fica registrado o que pede alguém da equipe olhar
    if v_cmd in ('sair','remarcar','cancelar') then
      insert into ag_wa_entrada(barbearia_id, nome, texto, comando, msg_id, resultado)
      values (c.barbearia_id, v_nome, left(v_txt, 200), v_cmd, v_msg, 'sem_dono')
      on conflict (barbearia_id, msg_id) where msg_id is not null do nothing;
    end if;
    return;
  end if;
  select coalesce(nullif(btrim(k.nome), ''), v_nome) into v_cli from ag_clientes k
   where k.barbearia_id = c.barbearia_id and k.chave = v_chave limit 1;
  v_cli := coalesce(v_cli, v_nome);

  -- SAIR / VOLTAR: vale sempre
  if v_cmd in ('sair','voltar') then
    insert into ag_wa_entrada(barbearia_id, telefone, chave, nome, texto, comando, msg_id, resultado, visto)
    values (c.barbearia_id, v_fone, v_chave, v_cli, left(v_txt, 200), v_cmd, v_msg, v_cmd, true)
    on conflict (barbearia_id, msg_id) where msg_id is not null do nothing
    returning id into v_eid;
    if v_eid is null then return; end if;          -- aviso repetido
    insert into ag_wa_contatos(barbearia_id, chave, telefone, lid, sair, sair_em)
    values (c.barbearia_id, v_chave, v_fone, v_lid, v_cmd = 'sair', case when v_cmd = 'sair' then now() end)
    on conflict (barbearia_id, chave) do update
       set telefone = coalesce(excluded.telefone, ag_wa_contatos.telefone), lid = coalesce(excluded.lid, ag_wa_contatos.lid),
           sair = excluded.sair, sair_em = excluded.sair_em, atualizado_em = now();
    if v_cmd = 'sair' then
      update ag_wa_saida set status = 'pulado', motivo = 'pediu SAIR', atualizado_em = now()
       where barbearia_id = c.barbearia_id and chave = v_chave and status = 'pendente' and not ignora_sair;
    else
      perform ag_wa_relembrar(c.barbearia_id, v_chave);
    end if;
    if c.respostas and v_fone is not null then
      perform ag_wa_por(c.barbearia_id, 'resposta', null, v_cmd, 'resp:' || coalesce(v_msg, v_eid::text), v_fone, v_cli,
        ag_wa_preencher(ag_wa_texto(c, 'resp_' || v_cmd), jsonb_build_object('primeiro_nome', ag_wa_pnome(v_cli),
          'barbearia', coalesce((select g.barbearia_nome from ag_config g where g.barbearia_id = c.barbearia_id), ''),
          'link', coalesce(c.site_url, ''))),
        now(), now() + interval '30 minutes', true);
    end if;
    return;
  end if;

  -- 1, 2 ou 3: de qual horário? O da mensagem citada. Sem citar, o da última
  -- mensagem automática das últimas 48 h (de um horário que ainda vale).
  v_ref := nullif(coalesce(p->>'referenceMessageId', p#>>'{quotedMessage,messageId}'), '');
  if v_ref is not null then
    select s.ref_id into v_ag from ag_wa_saida s
     where s.barbearia_id = c.barbearia_id and s.msg_id = v_ref and s.chave = v_chave and s.ref_id is not null
       and s.tipo in ('confirmacao','lembrete_vespera','lembrete_dia','remarcado') limit 1;
    v_citou := v_ag is not null;
  end if;
  if not v_citou then
    select s.ref_id into v_ag from ag_wa_saida s join ag_agendamentos x on x.id = s.ref_id
     where s.barbearia_id = c.barbearia_id and s.chave = v_chave
       and s.tipo in ('confirmacao','lembrete_vespera','lembrete_dia','remarcado')
       and s.status in ('enviado','entregue','lido') and s.enviado_em > now() - interval '48 hours'
       and x.status = 'confirmado' and ag_wa_inicio(x) > now()
     order by s.enviado_em desc limit 1;
  end if;
  if v_ag is not null then
    select * into a from ag_agendamentos where id = v_ag and barbearia_id = c.barbearia_id;
    -- citou um horário que já foi desmarcado ou já passou: não vale para outro
    if a.id is null or a.status <> 'confirmado' or ag_wa_inicio(a) <= now() then v_ag := null; end if;
  end if;
  if v_ag is null then
    -- só fica registrado se mandamos mensagem automática para esse número nos últimos 7 dias
    if exists(select 1 from ag_wa_saida s where s.barbearia_id = c.barbearia_id and s.chave = v_chave and s.tipo <> 'resposta'
                 and s.status in ('enviado','entregue','lido') and s.enviado_em > now() - interval '7 days') then
      perform ag_wa_guardar_contato(c.barbearia_id, v_chave, v_fone, v_lid);
      insert into ag_wa_entrada(barbearia_id, telefone, chave, nome, texto, comando, msg_id, resultado)
      values (c.barbearia_id, v_fone, v_chave, v_cli, left(v_txt, 200), v_cmd, v_msg, 'sem_dono')
      on conflict (barbearia_id, msg_id) where msg_id is not null do nothing;
    end if;
    return;
  end if;

  insert into ag_wa_entrada(barbearia_id, telefone, chave, nome, texto, comando, msg_id, agendamento_id, resultado)
  values (c.barbearia_id, v_fone, v_chave, a.cliente_nome, left(v_txt, 200), v_cmd, v_msg, a.id, 'recebido')
  on conflict (barbearia_id, msg_id) where msg_id is not null do nothing
  returning id into v_eid;
  if v_eid is null then return; end if;            -- aviso repetido
  perform ag_wa_guardar_contato(c.barbearia_id, v_chave, v_fone, v_lid);
  v_ini := ag_wa_inicio(a);

  if v_cmd = 'confirmar' then
    v_res := 'confirmado'; v_resp := 'resp_confirmou';
  elsif v_cmd = 'remarcar' then
    v_res := 'avisado'; v_resp := 'resp_remarcar';
    perform ag_n_add(c.barbearia_id, 'whatsapp', 'Cliente quer remarcar', null,
      a.cliente_nome || ' · ' || coalesce(ag_n_barb(a.barbeiro_id), '') || ' · ' || ag_n_dia(a.data) || ' às '
        || to_char(a.inicio, 'HH24:MI') || ' · respondeu 2 no WhatsApp',
      null, a.barbeiro_id, a.data, a.id);
  else
    select coalesce(g.cancelar_antecedencia_min, 0) into v_canc from ag_config g where g.barbearia_id = c.barbearia_id;
    -- sem citar a mensagem e com mais de um horário marcado não dá para ter certeza de qual: só avisa
    select count(*) into v_futuros from ag_agendamentos x
     where x.barbearia_id = c.barbearia_id and x.cliente_chave = v_chave and x.status = 'confirmado'
       and x.data >= ag_hoje() and ag_wa_inicio(x) > now();
    if c.cancelar_resposta and v_ini - now() >= make_interval(mins => coalesce(v_canc, 0))
       and (v_citou or v_futuros <= 1) then
      perform set_config('ag.wa_silencio', 'on', true);
      update ag_agendamentos set status = 'cancelado', cancelado_por = 'cliente', atualizado_em = now()
       where id = a.id and status = 'confirmado';
      perform set_config('ag.wa_silencio', '', true);
      v_res := 'cancelado'; v_resp := 'resp_cancelou';
    else
      v_res := 'avisado'; v_resp := 'resp_cancelar';
      perform ag_n_add(c.barbearia_id, 'whatsapp', 'Cliente pediu para desmarcar', null,
        a.cliente_nome || ' · ' || coalesce(ag_n_barb(a.barbeiro_id), '') || ' · ' || ag_n_dia(a.data) || ' às '
          || to_char(a.inicio, 'HH24:MI') || ' · respondeu 3 no WhatsApp',
        null, a.barbeiro_id, a.data, a.id);
    end if;
  end if;
  update ag_wa_entrada set resultado = v_res, visto = (v_res in ('confirmado','cancelado')) where id = v_eid;
  if c.respostas then
    perform ag_wa_por(c.barbearia_id, 'resposta', a.id, v_cmd, 'resp:' || coalesce(v_msg, v_eid::text),
                      coalesce(v_fone, a.cliente_telefone), a.cliente_nome,
                      ag_wa_preencher(ag_wa_texto(c, v_resp), ag_wa_vars_ag(a, c)),
                      now(), now() + interval '30 minutes', false);
  end if;
end; $$;

-- continua interna: só a ag_wa_receber (pela função ag-wa-webhook) chama
revoke all on function ag_wa_rec_msg(ag_wa_config, jsonb) from public, anon, authenticated;
