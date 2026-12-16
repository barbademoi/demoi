-- ============================================================================
-- 015: lembretes do WhatsApp como no "Avisar Clientes" do Agenda Serviço.
--
--  * Lembrete: o dono escolhe quanto tempo antes ele sai, de 10 minutos a
--    7 dias (antes eram horas inteiras, de 1 a 12). Quem tinha "2 horas"
--    fica com 120 minutos.
--  * Lembrete extra: um segundo lembrete, com tempo e texto próprios (por
--    exemplo, 3 horas antes, pedindo para confirmar). Começa desligado.
--  * Os lembretes não saem juntos: o que cairia a menos de 30 minutos de outro
--    não sai (vale primeiro o "Lembrete", depois o da véspera, depois o extra).
--    Quem marca em cima da hora recebe só a confirmação: o lembrete só sai se
--    for pelo menos 1 hora depois de marcar (antes eram 2 horas).
--  * Variáveis novas nos textos dos horários: {valor} (soma dos serviços do
--    horário, como R$ 45,00; serviço do clube conta R$ 0,00) e {saudacao}
--    (Bom dia, Boa tarde ou Boa noite, pela hora em que a mensagem sai).
--  * O painel recebe quantos horários e clientes vão receber os lembretes, para
--    o dono ver antes de liberar o envio para os clientes, e o total enviado.
--
-- Só mexe nas tabelas e funções ag_wa_* e ag_x_wa* do sistema novo.
-- Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- colunas novas
do $$
begin
  if not exists(select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'ag_wa_config' and column_name = 'lembrete_min') then
    alter table ag_wa_config add column lembrete_min int not null default 120;  -- minutos antes (0 = não manda)
    update ag_wa_config set lembrete_min = lembrete_horas * 60;                -- quem tinha 2 horas fica com 120
  end if;
end $$;
alter table ag_wa_config add column if not exists lembrete_extra_min int not null default 0;  -- 0 = desligado

-- ---------------------------------------------------------------- ajudantes
-- quanto custa o horário: soma dos serviços marcados (o do clube conta 0)
create or replace function ag_wa_valor(p_ag uuid) returns numeric
language sql stable set search_path = public as $$
  select coalesce(sum(i.preco), 0) from ag_agendamento_servicos i where i.agendamento_id = p_ag $$;

-- "Bom dia", "Boa tarde" ou "Boa noite", pela hora de Brasília em que a mensagem sai
create or replace function ag_wa_saudacao() returns text
language sql stable set search_path = public as $$
  select case when extract(hour from ag_agora()) < 12 then 'Bom dia'
              when extract(hour from ag_agora()) < 18 then 'Boa tarde' else 'Boa noite' end $$;

-- ---------------------------------------------------------------- confirmação e lembretes de um horário
-- (a confirmação só quando p_confirmacao)
create or replace function ag_wa_agendar_msgs(p_ag uuid, p_confirmacao boolean) returns void
language plpgsql security definer set search_path = public as $$
declare a ag_agendamentos; c ag_wa_config; v_ini timestamptz; v_t timestamptz; v_ref text;
        v_lm timestamptz; v_lv timestamptz;     -- quando saem o lembrete e o da véspera (null = não saem)
begin
  select * into a from ag_agendamentos where id = p_ag;
  if a.id is null or a.status <> 'confirmado' then return; end if;
  select * into c from ag_wa_config where barbearia_id = a.barbearia_id;
  if c.barbearia_id is null or not c.ligado then return; end if;
  v_ini := ag_wa_inicio(a);
  if v_ini <= now() then return; end if;
  v_ref := ag_wa_ref(a);
  -- confirmação: série que repete toda semana ganha uma só (a da primeira data)
  if p_confirmacao and c.confirmacao and v_ini > now() + interval '30 minutes'
     and not exists(select 1 from ag_agendamentos x
                     where a.recorrencia_id is not null and x.recorrencia_id = a.recorrencia_id and x.id <> a.id
                       and x.status = 'confirmado' and (x.data, x.inicio) < (a.data, a.inicio)) then
    perform ag_wa_por(a.barbearia_id, 'confirmacao', a.id, v_ref, 'conf:' || a.id, a.cliente_telefone, a.cliente_nome,
                      null, now() + interval '1 minute', v_ini - interval '30 minutes');
  end if;
  -- lembrete: X minutos antes. Só se sair pelo menos 1 hora depois de agora
  -- (quem marca em cima da hora acabou de receber a confirmação).
  if c.lembrete_min > 0 then
    v_t := v_ini - make_interval(mins => c.lembrete_min);
    if v_t >= now() + interval '1 hour' then
      perform ag_wa_por(a.barbearia_id, 'lembrete_dia', a.id, v_ref, 'ld:' || a.id || ':' || v_ref,
                        a.cliente_telefone, a.cliente_nome, null, v_t,
                        v_ini - make_interval(mins => least(20, c.lembrete_min / 2)));
      v_lm := v_t;
    end if;
  end if;
  -- lembrete na véspera, na hora escolhida (pelo menos 2 h depois de agora; não sai junto com o lembrete)
  if c.lembrete_vespera then
    v_t := ((a.data - 1) + c.vespera_hora) at time zone 'America/Sao_Paulo';
    if v_t >= now() + interval '2 hours' and (v_lm is null or abs(extract(epoch from v_t - v_lm)) >= 1800) then
      perform ag_wa_por(a.barbearia_id, 'lembrete_vespera', a.id, v_ref, 'lv:' || a.id || ':' || v_ref,
                        a.cliente_telefone, a.cliente_nome, null, v_t, v_ini - interval '3 hours');
      v_lv := v_t;
    end if;
  end if;
  -- lembrete extra, com texto próprio: Y minutos antes; não sai junto com os outros dois
  if c.lembrete_extra_min > 0 then
    v_t := v_ini - make_interval(mins => c.lembrete_extra_min);
    if v_t >= now() + interval '1 hour'
       and (v_lm is null or abs(extract(epoch from v_t - v_lm)) >= 1800)
       and (v_lv is null or abs(extract(epoch from v_t - v_lv)) >= 1800) then
      perform ag_wa_por(a.barbearia_id, 'lembrete_extra', a.id, v_ref, 'lx:' || a.id || ':' || v_ref,
                        a.cliente_telefone, a.cliente_nome, null, v_t,
                        v_ini - make_interval(mins => least(20, c.lembrete_extra_min / 2)));
    end if;
  end if;
end; $$;

-- ---------------------------------------------------------------- textos padrão (com o do lembrete extra)
create or replace function ag_wa_padrao(p_tipo text) returns text
language sql immutable set search_path = public as $$
  select case p_tipo
    when 'confirmacao' then
      'Olá, {primeiro_nome}! Seu horário na {barbearia} está confirmado: {dia_semana}, {data}, às {hora}, com {barbeiro} ({servicos}).'
      || E'\n\n' || 'Se precisar mudar, responda 2. Para não receber estas mensagens, responda SAIR.'
    when 'lembrete_vespera' then
      'Oi, {primeiro_nome}! Passando para lembrar do seu horário {quando}, às {hora}, com {barbeiro} na {barbearia}.'
      || E'\n\n' || 'Responda 1 para confirmar, 2 para remarcar ou 3 para desmarcar.'
    when 'lembrete_dia' then
      'Oi, {primeiro_nome}! Seu horário é {quando}, às {hora}, com {barbeiro}. Te esperamos na {barbearia}!'
      || E'\n\n' || 'Responda 1 para confirmar, 2 para remarcar ou 3 para desmarcar.'
    when 'lembrete_extra' then
      'Oi, {primeiro_nome}! Posso confirmar seu horário {quando}, às {hora}, com {barbeiro} na {barbearia}?'
      || E'\n\n' || 'Responda 1 para confirmar, 2 para remarcar ou 3 para desmarcar.'
    when 'remarcado' then
      'Oi, {primeiro_nome}! Seu horário na {barbearia} mudou para {dia_semana}, {data}, às {hora}, com {barbeiro}. Qualquer dúvida, é só responder aqui.'
    when 'cancelado' then
      'Oi, {primeiro_nome}. Seu horário de {dia_semana}, {data}, às {hora}, com {barbeiro}, foi desmarcado. Para marcar de novo: {link}'
    when 'cancelado_serie' then
      'Oi, {primeiro_nome}. Seus horários fixos de {dia_semana}, às {hora}, com {barbeiro}, a partir de {data}, foram desmarcados. Para marcar de novo: {link}'
    when 'cobranca_antes' then
      'Oi, {primeiro_nome}! A mensalidade do seu plano {plano}, de {valor}, vence {vencimento}. {pagamento}'
    when 'cobranca_dia' then
      'Oi, {primeiro_nome}! A mensalidade do seu plano {plano}, de {valor}, vence hoje. {pagamento}'
    when 'cobranca_atraso' then
      'Oi, {primeiro_nome}! Ainda não encontramos o pagamento da mensalidade do seu plano {plano}, de {valor}, que venceu {vencimento}. {pagamento} Se já pagou, pode desconsiderar.'
    when 'resp_confirmou' then 'Obrigado, {primeiro_nome}! Te esperamos {quando}, às {hora}.'
    when 'resp_remarcar'  then 'Combinado, {primeiro_nome}! Já avisamos a equipe, que vai te chamar aqui para combinar o novo horário.'
    when 'resp_cancelou'  then 'Pronto, {primeiro_nome}: desmarcamos seu horário de {quando}, às {hora}. Quando quiser marcar de novo: {link}'
    when 'resp_cancelar'  then 'Recebemos, {primeiro_nome}! Já avisamos a equipe para desmarcar seu horário de {quando}, às {hora}.'
    when 'resp_sair'      then 'Pronto! Você não vai mais receber nossas mensagens automáticas. Se mudar de ideia, responda VOLTAR.'
    when 'resp_voltar'    then 'Pronto, {primeiro_nome}! Você volta a receber a confirmação e os lembretes dos seus horários.'
    when 'teste'          then 'Teste do WhatsApp automático da {barbearia}. Se esta mensagem chegou, está funcionando!'
  end $$;

-- ---------------------------------------------------------------- tipos de mensagem
create or replace function ag_wa_tipos() returns text[]
language sql immutable set search_path = public as $$
  select array['confirmacao','lembrete_vespera','lembrete_dia','lembrete_extra','remarcado','cancelado','cancelado_serie',
               'cobranca_antes','cobranca_dia','cobranca_atraso',
               'resp_confirmou','resp_remarcar','resp_cancelou','resp_cancelar','resp_sair','resp_voltar','teste'] $$;

-- ---------------------------------------------------------------- nomes dos tipos
create or replace function ag_wa_nome_tipo(p text) returns text
language sql immutable set search_path = public as $$
  select case p
    when 'confirmacao' then 'Confirmação' when 'lembrete_vespera' then 'Lembrete na véspera'
    when 'lembrete_dia' then 'Lembrete' when 'lembrete_extra' then 'Lembrete extra' when 'remarcado' then 'Horário mudou'
    when 'cancelado' then 'Horário desmarcado' when 'cancelado_serie' then 'Horários fixos desmarcados'
    when 'cobranca_antes' then 'Cobrança: antes de vencer' when 'cobranca_dia' then 'Cobrança: no dia'
    when 'cobranca_atraso' then 'Cobrança: atrasada'
    when 'resp_confirmou' then 'Resposta ao 1 (confirmou)' when 'resp_remarcar' then 'Resposta ao 2 (remarcar)'
    when 'resp_cancelou' then 'Resposta ao 3 (desmarcado sozinho)' when 'resp_cancelar' then 'Resposta ao 3 (equipe avisada)'
    when 'resp_sair' then 'Resposta ao SAIR' when 'resp_voltar' then 'Resposta ao VOLTAR'
    when 'resposta' then 'Resposta automática' when 'teste' then 'Teste' else p end $$;

-- ---------------------------------------------------------------- variáveis de um horário (com {valor} e {saudacao})
create or replace function ag_wa_vars_ag(a ag_agendamentos, c ag_wa_config) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'primeiro_nome', ag_wa_pnome(a.cliente_nome),
    'nome',          btrim(coalesce(a.cliente_nome, '')),
    'dia_semana',    ag_wa_semana(a.data),
    'data',          to_char(a.data, 'DD/MM'),
    'hora',          to_char(a.inicio, 'HH24:MI'),
    'quando',        ag_wa_quando(a.data),
    'barbeiro',      coalesce(ag_n_barb(a.barbeiro_id), ''),
    'servicos',      coalesce(ag_n_servicos(a.id), ''),
    'barbearia',     coalesce((select g.barbearia_nome from ag_config g where g.barbearia_id = a.barbearia_id), ''),
    'link',          coalesce(c.site_url, ''),
    'valor',         ag_wa_brl(ag_wa_valor(a.id)),
    'saudacao',      ag_wa_saudacao()) $$;

-- ---------------------------------------------------------------- algum aviso sobre esse horário já saiu?
create or replace function ag_wa_avisado(p_ag uuid) returns boolean
language sql stable set search_path = public as $$
  select exists(select 1 from ag_wa_saida s where s.ref_id = p_ag
                   and s.tipo in ('confirmacao','lembrete_vespera','lembrete_dia','lembrete_extra','remarcado')
                   and s.status in ('enviando','enviado','entregue','lido')) $$;

-- ---------------------------------------------------------------- refaz os lembretes dos próximos horários
create or replace function ag_wa_reprogramar(p_b uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_id uuid; n int := 0;
begin
  update ag_wa_saida set status = 'cancelado', motivo = 'hora do lembrete mudou', atualizado_em = now()
   where barbearia_id = p_b and status = 'pendente' and tipo in ('lembrete_vespera','lembrete_dia','lembrete_extra');
  for v_id in select a.id from ag_agendamentos a
               where a.barbearia_id = p_b and a.status = 'confirmado' and a.data >= ag_hoje() loop
    perform ag_wa_agendar_msgs(v_id, false);
    n := n + 1;
  end loop;
  return n;
end; $$;

-- ---------------------------------------------------------------- gatilho: cancelou, faltou, concluiu, voltou ou mudou de horário
create or replace function ag_wa_tg_upd() returns trigger
language plpgsql security definer set search_path = public as $$
declare c ag_wa_config; v_ini timestamptz; v_ref text; v_mudou boolean; v_unico text;
begin
  begin
    select * into c from ag_wa_config where barbearia_id = new.barbearia_id;
    if c.barbearia_id is null then return null; end if;
    v_mudou := (new.data, new.inicio, new.barbeiro_id) is distinct from (old.data, old.inicio, old.barbeiro_id);
    -- o que estava esperando para sair não vale mais
    if (old.status = 'confirmado' and new.status <> 'confirmado') or (v_mudou and new.status = 'confirmado') then
      update ag_wa_saida
         set status = 'cancelado', atualizado_em = now(),
             motivo = case when new.status = 'confirmado' then 'horário mudou'
                           when new.status = 'cancelado' then 'horário desmarcado'
                           when new.status = 'nao_compareceu' then 'cliente faltou'
                           else 'atendimento concluído' end
       where ref_id = new.id and status = 'pendente'
         and tipo in ('confirmacao','lembrete_vespera','lembrete_dia','lembrete_extra','remarcado');
    end if;
    if not c.ligado then return null; end if;
    v_ini := ag_wa_inicio(new);
    v_ref := ag_wa_ref(new);

    if new.status = 'cancelado' and old.status = 'confirmado' then
      -- avisa que desmarcou (2 min de folga para o "Desfazer"); a resposta "3" já responde sozinha
      if c.avisar_cancelado and v_ini > now() and coalesce(current_setting('ag.wa_silencio', true), '') <> 'on'
         and (ag_wa_avisado(new.id) or new.criado_em < now() - interval '10 minutes') then
        v_unico := case when new.recorrencia_id is not null
                        then 'can:serie:' || new.recorrencia_id || ':' || txid_current()
                        else 'can:' || new.id || ':' || txid_current() end;
        perform ag_wa_por(new.barbearia_id, 'cancelado', new.id, v_ref, v_unico, new.cliente_telefone, new.cliente_nome,
                          null, now() + interval '2 minutes', v_ini);
      end if;

    elsif new.status = 'confirmado' and old.status <> 'confirmado' then
      -- voltou (desfazer): o aviso de cancelamento que ainda não saiu fica sem efeito
      update ag_wa_saida set status = 'cancelado', motivo = 'o horário voltou', atualizado_em = now()
       where ref_id = new.id and status = 'pendente' and tipo = 'cancelado';
      -- se o cliente já tinha recebido "desmarcado", confirma de novo
      if c.confirmacao and v_ini > now() + interval '30 minutes'
         and exists(select 1 from ag_wa_saida s where s.ref_id = new.id and s.tipo = 'cancelado'
                       and s.status in ('enviando','enviado','entregue','lido')) then
        perform ag_wa_por(new.barbearia_id, 'confirmacao', new.id, v_ref, 'conf:' || new.id || ':' || txid_current(),
                          new.cliente_telefone, new.cliente_nome, null, now() + interval '1 minute', v_ini - interval '30 minutes');
      end if;
      perform ag_wa_agendar_msgs(new.id, false);

    elsif v_mudou and new.status = 'confirmado' then
      if v_ini > now() + interval '30 minutes' then
        if ag_wa_avisado(new.id) then
          -- o cliente já sabia do horário antigo: avisa a mudança
          if c.avisar_remarcado then
            perform ag_wa_por(new.barbearia_id, 'remarcado', new.id, v_ref,
                              'rem:' || new.id || ':' || v_ref || ':' || new.barbeiro_id,
                              new.cliente_telefone, new.cliente_nome, null, now() + interval '2 minutes',
                              v_ini - interval '30 minutes');
          end if;
        elsif c.confirmacao then
          -- ainda não tinha saído nada: manda a confirmação já com o horário novo
          perform ag_wa_por(new.barbearia_id, 'confirmacao', new.id, v_ref, 'conf:' || new.id || ':' || v_ref,
                            new.cliente_telefone, new.cliente_nome, null, now() + interval '1 minute',
                            v_ini - interval '30 minutes');
        end if;
      end if;
      perform ag_wa_agendar_msgs(new.id, false);
    end if;
  exception when others then null;      -- nunca trava a operação do painel
  end;
  return null;
end; $$;

-- ---------------------------------------------------------------- monta o texto na hora de enviar
create or replace function ag_wa_montar(s ag_wa_saida) returns text
language plpgsql stable security definer set search_path = public as $$
declare a ag_agendamentos; c ag_wa_config; v jsonb; v_tipo text := s.tipo; n int; v_de date;
        r record; v_chave text; v_venc date; v_comp date; v_link text;
begin
  if s.texto is not null then return s.texto; end if;
  select * into c from ag_wa_config where barbearia_id = s.barbearia_id;
  if s.tipo in ('confirmacao','lembrete_vespera','lembrete_dia','lembrete_extra','remarcado','cancelado') then
    select * into a from ag_agendamentos where id = s.ref_id;
    if a.id is null then return null; end if;
    if s.tipo = 'cancelado' then
      if a.status <> 'cancelado' then return null; end if;
      v := ag_wa_vars_ag(a, c);
      -- vários horários da mesma série desmarcados juntos: um aviso só
      if a.recorrencia_id is not null then
        select count(*), min(x.data) into n, v_de from ag_agendamentos x
         where x.recorrencia_id = a.recorrencia_id and x.status = 'cancelado' and x.cancelado_em = a.cancelado_em;
        if n > 1 then
          v_tipo := 'cancelado_serie';
          v := v || jsonb_build_object('data', to_char(v_de, 'DD/MM'), 'dia_semana', ag_wa_semana(v_de));
        end if;
      end if;
    else
      if a.status <> 'confirmado' or ag_wa_inicio(a) <= now() or s.ref_txt is distinct from ag_wa_ref(a) then
        return null; end if;
      v := ag_wa_vars_ag(a, c);
    end if;
  elsif s.tipo in ('cobranca_antes','cobranca_dia','cobranca_atraso') then
    v_chave := split_part(s.ref_txt, '|', 1);
    begin
      v_venc := split_part(s.ref_txt, '|', 2)::date;
      v_comp := nullif(split_part(s.ref_txt, '|', 3), '')::date;
    exception when others then return null;
    end;
    select x.* into r from ag_cob_ciclos(s.barbearia_id, v_venc, v_venc, v_chave) x
     where x.tipo = 'mensalidade' and x.vencimento = v_venc and x.cobranca = 'manual'
       and x.status in ('aberta','vencida') and x.competencia is not distinct from v_comp
     limit 1;
    if r.chave is null then return null; end if;
    v_link := ag_link_pagamento(s.barbearia_id, v_chave);
    v := jsonb_build_object(
      'primeiro_nome', ag_wa_pnome(r.nome), 'nome', btrim(coalesce(r.nome, '')),
      'plano', coalesce(r.plano, 'do clube'), 'valor', ag_wa_brl(r.valor), 'vencimento', to_char(r.vencimento, 'DD/MM'),
      'link_pagamento', coalesce(v_link, ''),
      'pagamento', case when v_link is not null then 'Para pagar: ' || v_link else 'Você pode pagar na barbearia.' end,
      'barbearia', coalesce((select g.barbearia_nome from ag_config g where g.barbearia_id = s.barbearia_id), ''),
      'link', coalesce(c.site_url, ''));
  else
    return null;
  end if;
  return ag_wa_preencher(ag_wa_texto(c, v_tipo), v);
end; $$;

-- ---------------------------------------------------------------- resposta do cliente (1, 2 ou 3 também vale para o lembrete extra)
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
       and s.tipo in ('confirmacao','lembrete_vespera','lembrete_dia','lembrete_extra','remarcado') limit 1;
    v_citou := v_ag is not null;
  end if;
  if not v_citou then
    select s.ref_id into v_ag from ag_wa_saida s join ag_agendamentos x on x.id = s.ref_id
     where s.barbearia_id = c.barbearia_id and s.chave = v_chave
       and s.tipo in ('confirmacao','lembrete_vespera','lembrete_dia','lembrete_extra','remarcado')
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

-- ---------------------------------------------------------------- painel: ler a configuração (com os lembretes em minutos e quem vai receber)
create or replace function ag_x_wa(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_wa_config; v_hoje0 timestamptz := ag_hoje()::timestamp at time zone 'America/Sao_Paulo'; v_teste text[];
begin
  insert into ag_wa_config(barbearia_id) values (b) on conflict (barbearia_id) do nothing;
  perform ag_wa_conferir_status(b);
  perform ag_wa_aviso_ler(b);
  select * into c from ag_wa_config where barbearia_id = b;
  v_teste := array(select ag_chave(x) from unnest(c.teste_telefones) x);
  return jsonb_build_object('ok', true,
    'config', jsonb_build_object(
      'ligado', c.ligado, 'modo_teste', c.modo_teste, 'teste_telefones', to_jsonb(c.teste_telefones),
      'provedor', c.provedor, 'instancia', c.instancia,
      'tem_token', c.token is not null, 'token_fim', right(c.token, 4),
      'tem_client_token', c.client_token is not null, 'client_token_fim', right(c.client_token, 4),
      'webhook_chave', c.webhook_chave, 'site_url', c.site_url,
      'janela_ini', to_char(c.janela_ini, 'HH24:MI'), 'janela_fim', to_char(c.janela_fim, 'HH24:MI'),
      'intervalo_seg', c.intervalo_seg, 'limite_dia', c.limite_dia,
      'confirmacao', c.confirmacao, 'lembrete_vespera', c.lembrete_vespera, 'vespera_hora', to_char(c.vespera_hora, 'HH24:MI'),
      'lembrete_horas', c.lembrete_horas, 'avisar_remarcado', c.avisar_remarcado, 'avisar_cancelado', c.avisar_cancelado,
      'cobranca_antes', c.cobranca_antes, 'cobranca_no_dia', c.cobranca_no_dia, 'cobranca_depois', c.cobranca_depois,
      'cobranca_hora', to_char(c.cobranca_hora, 'HH24:MI'),
      'respostas', c.respostas, 'cancelar_resposta', c.cancelar_resposta,
      'status_conexao', c.status_conexao, 'status_detalhe', c.status_detalhe,
      'status_em', to_char(c.status_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'),
      'conferindo', c.status_req is not null,
      'ultimo_erro', c.ultimo_erro,
      'ultimo_erro_em', to_char(c.ultimo_erro_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'),
      'ultimo_envio_em', to_char(c.ultimo_envio_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'))
      || jsonb_build_object(
      'lembrete_min', c.lembrete_min, 'lembrete_extra_min', c.lembrete_extra_min,
      'webhook_base', c.webhook_base, 'tem_webhook', c.webhook_id is not null,
      'webhook_status', c.webhook_status, 'webhook_detalhe', c.webhook_detalhe,
      'configurando_aviso', c.webhook_req is not null,
      'webhook_em', to_char(c.webhook_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS')),
    'textos', (select jsonb_agg(jsonb_build_object('tipo', t, 'nome', ag_wa_nome_tipo(t), 'texto', ag_wa_texto(c, t),
                                                    'padrao', ag_wa_padrao(t), 'mudou', coalesce(btrim(c.textos->>t), '') <> '')
                                order by o)
                 from unnest(ag_wa_tipos()) with ordinality u(t, o)),
    'hoje', (select jsonb_build_object(
        'enviadas', count(*) filter (where s.status in ('enviando','enviado','entregue','lido')),
        'entregues', count(*) filter (where s.status in ('entregue','lido')),
        'lidas', count(*) filter (where s.status = 'lido'),
        'falhas', count(*) filter (where s.status = 'falhou'))
      from ag_wa_saida s where s.barbearia_id = b and s.enviado_em >= v_hoje0),
    'pendentes', (select count(*) from ag_wa_saida s where s.barbearia_id = b and s.status = 'pendente'),
    -- quem tem horário marcado daqui para frente (recebe os lembretes); fora_teste = clientes que não são números de teste
    'alcance', (select jsonb_build_object('horarios', count(*), 'clientes', count(distinct a.cliente_chave),
        'fora_teste', count(distinct a.cliente_chave) filter (where not (a.cliente_chave = any(v_teste))))
      from ag_agendamentos a
     where a.barbearia_id = b and a.status = 'confirmado' and a.data >= ag_hoje() and ag_wa_inicio(a) > now()),
    -- desde o começo (o histórico guarda 180 dias)
    'total', (select jsonb_build_object(
        'enviadas', count(*) filter (where s.status in ('enviado','entregue','lido')),
        'lembretes', count(*) filter (where s.status in ('enviado','entregue','lido')
                                        and s.tipo in ('lembrete_vespera','lembrete_dia','lembrete_extra')))
      from ag_wa_saida s where s.barbearia_id = b),
    'saida', coalesce((select jsonb_agg(q.j order by q.id desc) from (
        select s.id, jsonb_build_object(
          'id', s.id, 'tipo', s.tipo, 'nome_tipo', ag_wa_nome_tipo(s.tipo), 'nome', s.nome, 'telefone', ag_wa_mascara(s.telefone),
          'status', s.status, 'motivo', s.motivo, 'erro', s.erro, 'ref_id', s.ref_id,
          'texto', case when s.texto is null and s.status = 'pendente' then ag_wa_montar(s) else s.texto end,
          'enviar_em', to_char(s.enviar_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'),
          'enviado_em', to_char(s.enviado_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS')) j
          from ag_wa_saida s
         where s.barbearia_id = b
           and (coalesce(d->>'filtro', '') = '' or (d->>'filtro' = 'pendentes' and s.status = 'pendente')
                or (d->>'filtro' = 'problemas' and s.status in ('falhou','expirado')))
         order by s.id desc limit 120) q), '[]'::jsonb),
    'entrada', coalesce((select jsonb_agg(jsonb_build_object(
        'id', e.id, 'nome', e.nome, 'telefone', ag_wa_mascara(e.telefone), 'texto', e.texto, 'comando', e.comando,
        'resultado', e.resultado, 'visto', e.visto, 'agendamento_id', e.agendamento_id,
        'recebido_em', to_char(e.recebido_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS')) order by e.id desc)
      from (select * from ag_wa_entrada x where x.barbearia_id = b order by x.id desc limit 60) e), '[]'::jsonb),
    'sair', coalesce((select jsonb_agg(jsonb_build_object('chave', k.chave, 'telefone', ag_wa_mascara(k.telefone),
        'nome', (select cl.nome from ag_clientes cl where cl.barbearia_id = b and cl.chave = k.chave limit 1),
        'sair_em', to_char(k.sair_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS')) order by k.sair_em desc)
      from ag_wa_contatos k where k.barbearia_id = b and k.sair), '[]'::jsonb));
end; $$;

-- ---------------------------------------------------------------- painel: salvar a configuração
create or replace function ag_x_wa_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_wa_config; n ag_wa_config; v text; v_tels text[]; k text; v_txt jsonb; v_conexao_mudou boolean := false;
        rx constant text := '^[A-Za-z0-9_-]{6,128}$';
        v_limpar boolean := coalesce((d->>'limpar_conexao')::boolean, false);
        v_canal_mudou boolean; v_aviso boolean := false; v_res text;
begin
  insert into ag_wa_config(barbearia_id) values (b) on conflict (barbearia_id) do nothing;
  select * into c from ag_wa_config where barbearia_id = b for update;
  n := c;
  -- conexão (o token só muda se vier um novo; vazio mantém o atual)
  if v_limpar then
    n.instancia := null; n.token := null; n.client_token := null; n.ligado := false; v_conexao_mudou := true;
  else
    -- provedor: Z-API normal ou Z-API Omni; os dados de um não servem no outro
    v := nullif(btrim(coalesce(d->>'provedor', '')), '');
    if v is not null and v is distinct from c.provedor then
      if v not in ('zapi', 'omni') then return jsonb_build_object('ok', false, 'motivo', 'provedor'); end if;
      n.provedor := v; n.instancia := null; n.token := null; n.client_token := null; v_conexao_mudou := true;
    end if;
    v := nullif(btrim(coalesce(d->>'instancia', '')), '');
    if v is not null and v is distinct from n.instancia then
      if v !~ rx then return jsonb_build_object('ok', false, 'motivo', 'instancia'); end if;
      n.instancia := v; v_conexao_mudou := true;
    end if;
    v := nullif(btrim(coalesce(d->>'token', '')), '');
    if v is not null then
      if v !~ rx then return jsonb_build_object('ok', false, 'motivo', 'token'); end if;
      if v is distinct from n.token then n.token := v; v_conexao_mudou := true; end if;
    end if;
    v := nullif(btrim(coalesce(d->>'client_token', '')), '');
    if v is not null then
      if n.provedor = 'omni' then
        -- a Chave de API (Secret Key) da Omni só tem minúsculas, números e _; a Public Key começa com pk_
        if v like 'pk\_%' then return jsonb_build_object('ok', false, 'motivo', 'public_key'); end if;
        if v !~ '^[a-z0-9_]{16,200}$' then return jsonb_build_object('ok', false, 'motivo', 'chave_api'); end if;
      elsif v !~ rx then return jsonb_build_object('ok', false, 'motivo', 'client_token');
      end if;
      if v is distinct from n.client_token then n.client_token := v; v_conexao_mudou := true; end if;
    end if;
    -- na Omni, sem a Chave de API nada funciona
    if n.provedor = 'omni' and (n.instancia is not null or n.token is not null) and n.client_token is null then
      return jsonb_build_object('ok', false, 'motivo', 'falta_chave'); end if;
  end if;
  if d ? 'teste_telefones' then
    v_tels := array(select distinct regexp_replace(x, '\D', '', 'g')
                      from jsonb_array_elements_text(case when jsonb_typeof(d->'teste_telefones') = 'array'
                                                          then d->'teste_telefones' else '[]'::jsonb end) x
                     where btrim(x) <> '');
    if exists(select 1 from unnest(v_tels) t where ag_wa_fone(t) is null) then
      return jsonb_build_object('ok', false, 'motivo', 'telefone_teste'); end if;
    if cardinality(v_tels) > 10 then return jsonb_build_object('ok', false, 'motivo', 'telefone_teste'); end if;
    n.teste_telefones := v_tels;
  end if;
  if d ? 'site_url' then
    v := nullif(btrim(coalesce(d->>'site_url', '')), '');
    if v is not null and ag_link_ok(v) is null then return jsonb_build_object('ok', false, 'motivo', 'link'); end if;
    n.site_url := v;
  end if;
  -- endereço da função que recebe os avisos (o painel manda; só a ag-wa-webhook de um projeto Supabase)
  if d ? 'webhook_base' then
    v := nullif(btrim(coalesce(d->>'webhook_base', '')), '');
    if v is not null and v !~ '^https://[a-z0-9]{20}\.supabase\.co/functions/v1/ag-wa-webhook$' then
      return jsonb_build_object('ok', false, 'motivo', 'webhook_base'); end if;
    n.webhook_base := coalesce(v, n.webhook_base);
  end if;
  n.janela_ini := coalesce(nullif(d->>'janela_ini', '')::time, c.janela_ini);
  n.janela_fim := coalesce(nullif(d->>'janela_fim', '')::time, c.janela_fim);
  if n.janela_fim <= n.janela_ini then return jsonb_build_object('ok', false, 'motivo', 'janela'); end if;
  n.intervalo_seg := least(greatest(coalesce(nullif(d->>'intervalo_seg', '')::int, c.intervalo_seg), 15), 600);
  n.limite_dia := least(greatest(coalesce(nullif(d->>'limite_dia', '')::int, c.limite_dia), 1), 2000);
  n.modo_teste := coalesce((d->>'modo_teste')::boolean, c.modo_teste);
  n.ligado := case when coalesce((d->>'limpar_conexao')::boolean, false) then false
                   else coalesce((d->>'ligado')::boolean, c.ligado) end;
  n.confirmacao := coalesce((d->>'confirmacao')::boolean, c.confirmacao);
  n.lembrete_vespera := coalesce((d->>'lembrete_vespera')::boolean, c.lembrete_vespera);
  n.vespera_hora := coalesce(nullif(d->>'vespera_hora', '')::time, c.vespera_hora);
  -- lembrete e lembrete extra: quantos minutos antes (0 = não manda; até 7 dias).
  -- O painel antigo mandava o lembrete em horas: só vale se o dono mudou as horas
  -- (o painel antigo manda as horas sempre; sem mudança, os minutos ficam como estão).
  n.lembrete_min := least(greatest(coalesce(nullif(d->>'lembrete_min', '')::int,
                                            case when nullif(d->>'lembrete_horas', '')::int is distinct from c.lembrete_horas
                                                 then nullif(d->>'lembrete_horas', '')::int * 60 end,
                                            c.lembrete_min), 0), 10080);
  n.lembrete_extra_min := least(greatest(coalesce(nullif(d->>'lembrete_extra_min', '')::int, c.lembrete_extra_min), 0), 10080);
  n.lembrete_horas := least(n.lembrete_min / 60, 12);
  n.avisar_remarcado := coalesce((d->>'avisar_remarcado')::boolean, c.avisar_remarcado);
  n.avisar_cancelado := coalesce((d->>'avisar_cancelado')::boolean, c.avisar_cancelado);
  n.cobranca_antes := least(greatest(coalesce(nullif(d->>'cobranca_antes', '')::int, c.cobranca_antes), 0), 15);
  n.cobranca_no_dia := coalesce((d->>'cobranca_no_dia')::boolean, c.cobranca_no_dia);
  n.cobranca_depois := least(greatest(coalesce(nullif(d->>'cobranca_depois', '')::int, c.cobranca_depois), 0), 30);
  n.cobranca_hora := coalesce(nullif(d->>'cobranca_hora', '')::time, c.cobranca_hora);
  n.respostas := coalesce((d->>'respostas')::boolean, c.respostas);
  n.cancelar_resposta := coalesce((d->>'cancelar_resposta')::boolean, c.cancelar_resposta);
  -- textos: vazio ou igual ao padrão volta ao padrão
  if jsonb_typeof(d->'textos') = 'object' then
    v_txt := c.textos;
    for k in select jsonb_object_keys(d->'textos') loop
      if not (k = any(ag_wa_tipos())) then continue; end if;
      v := btrim(coalesce(d->'textos'->>k, ''));
      if length(v) > 1000 then return jsonb_build_object('ok', false, 'motivo', 'texto_longo'); end if;
      if v = '' or v = ag_wa_padrao(k) then v_txt := v_txt - k; else v_txt := v_txt || jsonb_build_object(k, v); end if;
    end loop;
    n.textos := v_txt;
  end if;
  if coalesce((d->>'nova_chave')::boolean, false) then
    n.webhook_chave := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  end if;
  if n.ligado and (n.instancia is null or n.token is null) then
    return jsonb_build_object('ok', false, 'motivo', 'sem_conexao'); end if;
  -- aviso (webhook) na Omni: pedido pelo painel, ou refeito sozinho quando muda a chave do endereço ou o canal
  v_canal_mudou := v_limpar or n.provedor is distinct from c.provedor or n.instancia is distinct from c.instancia;
  if coalesce((d->>'configurar_aviso')::boolean, false) then
    if n.provedor <> 'omni' then return jsonb_build_object('ok', false, 'motivo', 'provedor'); end if;
    if n.instancia is null or n.token is null or n.client_token is null then
      return jsonb_build_object('ok', false, 'motivo', 'sem_conexao'); end if;
    if n.webhook_base is null then return jsonb_build_object('ok', false, 'motivo', 'webhook_base'); end if;
    if c.webhook_req is not null and c.webhook_pedido_em > now() - interval '2 minutes' then
      return jsonb_build_object('ok', false, 'motivo', 'aguarde'); end if;
    v_aviso := true;
  elsif c.webhook_id is not null and not v_limpar and n.provedor = 'omni' and n.webhook_base is not null
        and n.instancia is not null and n.token is not null and n.client_token is not null
        and (n.webhook_chave is distinct from c.webhook_chave or v_canal_mudou) then
    v_aviso := true;
  end if;
  -- daqui para baixo nada mais é recusado
  -- o aviso do canal antigo é apagado na Omni com os dados antigos
  if v_canal_mudou and c.webhook_id is not null then
    perform ag_wa_aviso_apagar(c);
    n.webhook_id := null; n.webhook_req := null; n.webhook_status := null; n.webhook_detalhe := null;
  end if;

  update ag_wa_config set
    provedor = n.provedor, webhook_base = n.webhook_base, webhook_id = n.webhook_id, webhook_req = n.webhook_req,
    webhook_status = n.webhook_status, webhook_detalhe = n.webhook_detalhe,
    ligado = n.ligado, modo_teste = n.modo_teste, teste_telefones = n.teste_telefones,
    instancia = n.instancia, token = n.token, client_token = n.client_token, webhook_chave = n.webhook_chave,
    site_url = n.site_url, janela_ini = n.janela_ini, janela_fim = n.janela_fim, intervalo_seg = n.intervalo_seg,
    limite_dia = n.limite_dia, confirmacao = n.confirmacao, lembrete_vespera = n.lembrete_vespera,
    vespera_hora = n.vespera_hora, lembrete_horas = n.lembrete_horas, lembrete_min = n.lembrete_min,
    lembrete_extra_min = n.lembrete_extra_min, avisar_remarcado = n.avisar_remarcado,
    avisar_cancelado = n.avisar_cancelado, cobranca_antes = n.cobranca_antes, cobranca_no_dia = n.cobranca_no_dia,
    cobranca_depois = n.cobranca_depois, cobranca_hora = n.cobranca_hora, respostas = n.respostas,
    cancelar_resposta = n.cancelar_resposta, textos = n.textos, atualizado_em = now(),
    status_conexao = case when v_conexao_mudou then 'desconhecido' else status_conexao end,
    status_detalhe = case when v_conexao_mudou then null else status_detalhe end,
    status_req = case when v_conexao_mudou then null else status_req end,
    status_pedido_em = case when v_conexao_mudou then null else status_pedido_em end,
    ultimo_erro = case when v_conexao_mudou then null else ultimo_erro end
  where barbearia_id = b;

  -- desligou: o que estava esperando não sai mais
  if c.ligado and not n.ligado then
    update ag_wa_saida set status = 'cancelado', motivo = 'WhatsApp desligado', atualizado_em = now()
     where barbearia_id = b and status = 'pendente';
  end if;
  -- ligou, ou mudou a hora dos lembretes: refaz os lembretes dos próximos horários
  if n.ligado and (not c.ligado or (n.lembrete_vespera, n.vespera_hora, n.lembrete_min, n.lembrete_extra_min)
                                   is distinct from (c.lembrete_vespera, c.vespera_hora, c.lembrete_min, c.lembrete_extra_min)) then
    perform ag_wa_reprogramar(b);
  end if;
  update ag_config set wa_aviso_site = (n.ligado and not n.modo_teste
                                        and (n.confirmacao or n.lembrete_vespera or n.lembrete_min > 0 or n.lembrete_extra_min > 0))
   where barbearia_id = b;
  if v_conexao_mudou then perform ag_wa_status_pedir(b, true); end if;
  if v_aviso then v_res := ag_wa_aviso_criar(b); end if;
  perform ag_wa_cron();
  return jsonb_build_object('ok', true) || case when v_aviso then jsonb_build_object('aviso', v_res) else '{}'::jsonb end;
end; $$;

-- ---------------------------------------------------------------- permissões
-- tudo do WhatsApp continua interno: só o painel (pelo ag_adm), o cron e a função ag-wa-webhook (service_role)
do $$ declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'ag\_wa\_%' or p.proname like 'ag\_x\_wa%')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
grant execute on function ag_wa_receber(uuid, text, jsonb) to service_role;
