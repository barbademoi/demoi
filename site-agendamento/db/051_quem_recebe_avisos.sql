-- ============================================================================
-- 051: QUEM RECEBE OS AVISOS DO HORÁRIO NO WHATSAPP
--
-- Ao ligar o WhatsApp, o painel programava o lembrete de todos os horários que já estavam na agenda:
-- os que vieram do Agenda Serviço (que já recebem as mensagens de lá) e os que foram marcados à mão antes.
--
-- Duas escolhas novas em WhatsApp › Ajustes › Avisar clientes (as duas nascem ligadas):
--   1. "Só avisar quem marcar a partir de" (data e hora): horário marcado antes não recebe.
--      Sem data escolhida, vale o momento em que o envio começou a chegar aos clientes de verdade
--      (ligou o envio fora do modo de teste, ou saiu do modo de teste com o envio ligado). Esse momento
--      é gravado de novo cada vez que isso acontece.
--   2. "Horário que veio do Agenda Serviço não recebe": vale também para o que for trazido de lá depois.
--
-- O horário que fica de fora não recebe nenhuma mensagem automática do horário: confirmação, lembretes,
-- "mudou" e "desmarcado". Respostas, mensagens do clube e cobrança de comanda não mudam.
-- Só mexe em ag_*. Pode rodar de novo. Nenhuma mensagem é enviada.
-- ============================================================================

-- ---------------------------------------------------------------- 1. as escolhas
alter table ag_wa_config add column if not exists so_novos boolean not null default true;
-- data escolhida pelo dono (em branco = automática)
alter table ag_wa_config add column if not exists avisar_desde timestamptz;
-- automática: quando o envio começou a chegar aos clientes de verdade pela última vez
alter table ag_wa_config add column if not exists avisar_auto_em timestamptz;
alter table ag_wa_config add column if not exists pular_agenda_servico boolean not null default true;

-- ---------------------------------------------------------------- 2. este horário fica de fora?
create or replace function ag_wa_pular(c ag_wa_config, a ag_agendamentos) returns boolean
language sql stable set search_path = public as $$
  select coalesce(c.pular_agenda_servico and a.origem = 'agenda_servico', false)
      or coalesce(c.so_novos and a.criado_em < coalesce(c.avisar_desde, c.avisar_auto_em), false)
$$;

-- Mudou quem recebe: põe na fila os lembretes de quem passou a receber, sem mexer nos que já estão esperando
-- (a fila não repete o mesmo lembrete do mesmo horário).
create or replace function ag_wa_completar(p_b uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_id uuid; n int := 0;
begin
  for v_id in select a.id from ag_agendamentos a
               where a.barbearia_id = p_b and a.status = 'confirmado' and a.data >= ag_hoje() loop
    perform ag_wa_agendar_msgs(v_id, false);
    n := n + 1;
  end loop;
  return n;
end; $$;

-- ---------------------------------------------------------------- 3. confirmação e lembretes
create or replace function ag_wa_agendar_msgs(p_ag uuid, p_confirmacao boolean) returns void
language plpgsql security definer set search_path = public as $$
declare a ag_agendamentos; c ag_wa_config; v_ini timestamptz; v_t timestamptz; v_ref text;
        v_lm timestamptz; v_lv timestamptz;     -- quando saem o lembrete e o da véspera (null = não saem)
begin
  select * into a from ag_agendamentos where id = p_ag;
  if a.id is null or a.status <> 'confirmado' then return; end if;
  select * into c from ag_wa_config where barbearia_id = a.barbearia_id;
  if c.barbearia_id is null or not c.ligado then return; end if;
  if ag_wa_pular(c, a) then return; end if;   -- 051: horário que não recebe avisos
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

-- ---------------------------------------------------------------- 4. "mudou" e "desmarcado"
create or replace function ag_wa_tg_upd() returns trigger
language plpgsql security definer set search_path = public as $$
declare c ag_wa_config; v_ini timestamptz; v_ref text; v_mudou boolean; v_unico text;
        v_pular boolean;   -- 051: horário que não recebe avisos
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
    v_pular := ag_wa_pular(c, new);

    if new.status = 'cancelado' and old.status = 'confirmado' then
      -- avisa que desmarcou (2 min de folga para o "Desfazer"); a resposta "3" já responde sozinha
      if c.avisar_cancelado and not v_pular and v_ini > now() and coalesce(current_setting('ag.wa_silencio', true), '') <> 'on'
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
      if v_ini > now() + interval '30 minutes' and not v_pular then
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

-- ---------------------------------------------------------------- 5. o painel lê as escolhas e quantos ficam de fora
create or replace function ag_x_wa(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_wa_config; v_hoje0 timestamptz := ag_hoje()::timestamp at time zone 'America/Sao_Paulo'; v_teste text[];
        v_desde timestamptz;   -- 051: horário marcado antes disso não recebe
begin
  insert into ag_wa_config(barbearia_id) values (b) on conflict (barbearia_id) do nothing;
  perform ag_wa_conferir_status(b);
  perform ag_wa_aviso_ler(b);
  select * into c from ag_wa_config where barbearia_id = b;
  v_teste := array(select ag_chave(x) from unnest(c.teste_telefones) x);
  -- 051: sem data escolhida vale o momento em que o envio começou a chegar aos clientes; enquanto isso
  -- não aconteceu (desligado ou em modo de teste), a conta mostra o que acontece se liberar agora
  v_desde := case when c.so_novos then coalesce(c.avisar_desde,
               case when c.ligado and not c.modo_teste then c.avisar_auto_em else now() end) end;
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
      'so_novos', c.so_novos, 'pular_agenda_servico', c.pular_agenda_servico,   -- 051
      'avisar_desde', to_char(c.avisar_desde at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI'),
      'avisar_auto', case when c.ligado and not c.modo_teste
                          then to_char(c.avisar_auto_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI') end,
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
    -- 051: sem_aviso = horários que ficam de fora (vieram do Agenda Serviço ou foram marcados antes da data)
    'alcance', (select jsonb_build_object(
        'horarios', count(*) filter (where not x.p), 'clientes', count(distinct a.cliente_chave) filter (where not x.p),
        'fora_teste', count(distinct a.cliente_chave) filter (where not x.p and not (a.cliente_chave = any(v_teste))),
        'sem_aviso', count(*) filter (where x.p),
        'sem_aviso_as', count(*) filter (where c.pular_agenda_servico and a.origem = 'agenda_servico'))
      from ag_agendamentos a
      cross join lateral (select coalesce(c.pular_agenda_servico and a.origem = 'agenda_servico', false)
                              or coalesce(v_desde is not null and a.criado_em < v_desde, false) p) x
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

-- ---------------------------------------------------------------- 6. o painel grava as escolhas
create or replace function ag_x_wa_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_wa_config; n ag_wa_config; v text; v_tels text[]; k text; v_txt jsonb; v_conexao_mudou boolean := false;
        rx constant text := '^[A-Za-z0-9_-]{6,128}$';
        v_limpar boolean := coalesce((d->>'limpar_conexao')::boolean, false);
        v_canal_mudou boolean; v_aviso boolean := false; v_res text;
        v_quem boolean;   -- 051: mudou quem recebe os avisos do horário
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
  -- 051: quem recebe os avisos do horário
  n.pular_agenda_servico := coalesce((d->>'pular_agenda_servico')::boolean, c.pular_agenda_servico);
  n.so_novos := coalesce((d->>'so_novos')::boolean, c.so_novos);
  if d ? 'avisar_desde' then
    v := replace(nullif(btrim(coalesce(d->>'avisar_desde', '')), ''), ' ', 'T');
    if v is null then
      n.avisar_desde := null;
    elsif v !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$' then
      return jsonb_build_object('ok', false, 'motivo', 'avisar_desde');
    elsif c.avisar_desde is not null
          and left(v, 16) = to_char(c.avisar_desde at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI') then
      n.avisar_desde := c.avisar_desde;     -- não mudou (o painel mostra só até o minuto)
    else
      begin
        n.avisar_desde := replace(v, 'T', ' ')::timestamp at time zone 'America/Sao_Paulo';
      exception when others then
        return jsonb_build_object('ok', false, 'motivo', 'avisar_desde');
      end;
    end if;
  end if;
  -- o envio começa a chegar aos clientes de verdade agora (ligou fora do modo de teste, ou saiu do modo de
  -- teste): sem data escolhida, só recebe quem marcar daqui para frente
  if n.ligado and not n.modo_teste and (n.avisar_auto_em is null or not (c.ligado and not c.modo_teste)) then
    n.avisar_auto_em := now();
  end if;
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
    so_novos = n.so_novos, avisar_desde = n.avisar_desde, avisar_auto_em = n.avisar_auto_em,   -- 051
    pular_agenda_servico = n.pular_agenda_servico,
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
  -- 051: mudou quem recebe: o que estava esperando para um horário que ficou de fora não sai mais
  v_quem := n.ligado and (n.so_novos, coalesce(n.avisar_desde, n.avisar_auto_em), n.pular_agenda_servico)
                         is distinct from (c.so_novos, coalesce(c.avisar_desde, c.avisar_auto_em), c.pular_agenda_servico);
  if v_quem then
    update ag_wa_saida s set status = 'cancelado', motivo = 'horário não recebe avisos', atualizado_em = now()
     where s.barbearia_id = b and s.status = 'pendente'
       and s.tipo in ('confirmacao','lembrete_vespera','lembrete_dia','lembrete_extra','remarcado','cancelado')
       and exists(select 1 from ag_agendamentos a where a.id = s.ref_id and ag_wa_pular(n, a));
  end if;
  -- ligou, ou mudou a hora dos lembretes: refaz os lembretes dos próximos horários
  if n.ligado and (not c.ligado or (n.lembrete_vespera, n.vespera_hora, n.lembrete_min, n.lembrete_extra_min)
                                   is distinct from (c.lembrete_vespera, c.vespera_hora, c.lembrete_min, c.lembrete_extra_min)) then
    perform ag_wa_reprogramar(b);
  elsif v_quem then
    -- só mudou quem recebe: quem passou a receber ganha os lembretes; os que já estavam esperando ficam como estão
    perform ag_wa_completar(b);
  end if;
  update ag_config set wa_aviso_site = (n.ligado and not n.modo_teste
                                        and (n.confirmacao or n.lembrete_vespera or n.lembrete_min > 0 or n.lembrete_extra_min > 0))
   where barbearia_id = b;
  if v_conexao_mudou then perform ag_wa_status_pedir(b, true); end if;
  if v_aviso then v_res := ag_wa_aviso_criar(b); end if;
  perform ag_wa_cron();
  return jsonb_build_object('ok', true) || case when v_aviso then jsonb_build_object('aviso', v_res) else '{}'::jsonb end;
end; $$;

-- ---------------------------------------------------------------- 7. comanda: trocar o telefone de um horário de fora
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
  m_tempo boolean := false; v_tm int; v_soma0 int; v_soma int; v_auto int; v_man boolean;   -- 041: tempo na agenda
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
    if regexp_replace(v_tel, '\D', '', 'g') = '' then
      -- 042: campo vazio = cliente sem telefone. A chave dele não é telefone e é só deste horário (ou da série).
      if ag.cliente_telefone <> '' and not coalesce(c.agendar_sem_telefone, true) then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
      v_tel := '';
      v_chave := case when ag.cliente_telefone = '' then ag.cliente_chave else 'sem:' || gen_random_uuid() end;
    else
      v_chave := ag_chave(v_tel);
      if length(coalesce(v_chave,'')) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
    end if;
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
  -- 041: tempo que o horário ocupa na agenda, em minutos. Vazio = voltar ao tempo dos serviços.
  if d ? 'tempo_min' then
    if jsonb_typeof(d->'tempo_min') = 'null' or btrim(coalesce(d->>'tempo_min','')) = '' then
      m_tempo := ag.tempo_manual;
    else
      if d->>'tempo_min' !~ '^\d{1,3}$' then return jsonb_build_object('ok',false,'motivo','tempo'); end if;
      v_tm := (d->>'tempo_min')::int;
      if v_tm < 5 or v_tm > 720 or v_tm % 5 <> 0 then return jsonb_build_object('ok',false,'motivo','tempo'); end if;
      m_tempo := v_tm is distinct from ag.duracao_min;
    end if;
  end if;

  if not (m_nome or m_tel or m_srv or m_obs or m_tempo) then return jsonb_build_object('ok', true, 'mudou', false); end if;
  -- nome, telefone, serviços e tempo só na comanda em aberto
  if (m_nome or m_tel or m_srv or m_tempo) and ag.status <> 'confirmado' then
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

  -- assinante: um serviço do clube por horário. Só barra quando um serviço do clube é acrescentado
  -- (num horário antigo com dois, ainda dá para tirar serviço e trocar nome, telefone ou observação)
  if m_srv and v_clube_add and coalesce(c.clube_um_servico, true)
     and (select count(*) from unnest(v_servs) u join ag_servicos s2 on s2.id = u and s2.is_clube) > 1 then
    return jsonb_build_object('ok',false,'motivo','clube_um_servico'); end if;

  -- ------------------------------------------------ clube: telefone novo ou serviço do clube acrescentado
  -- (antes de mexer em qualquer coisa; serviços do clube da lista final pelo cadastro do serviço)
  v_ch := case when m_tel then v_chave else ag.cliente_chave end;
  v_clube := case when m_srv then v_clube_add or exists(select 1 from ag_agendamento_servicos i
                                   where i.agendamento_id = ag.id and i.is_clube and i.servico_id = any(v_servs))
                  else ag.is_clube end;
  -- 042: serviço do clube precisa do telefone do assinante
  if v_clube and (v_chave_mudou or v_clube_add) and left(v_ch, 4) = 'sem:' then
    return jsonb_build_object('ok',false,'motivo','clube_telefone'); end if;
  if v_clube and (v_chave_mudou or v_clube_add) then
    if not exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = ag_titular(b, v_ch)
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
        perform pg_advisory_xact_lock(hashtext(b::text || ag_titular(b, v_ch)));
        select count(*) into v_cnt from ag_agendamentos x
         where x.barbearia_id = b and x.cliente_chave = any(ag_chaves_limite(b, v_ch)) and x.is_clube and x.status = 'confirmado'
           and x.data >= ag_hoje() and x.data < ag_hoje() + c.clube_janela_dias and not (x.id = any(v_ids));
        if v_cnt >= c.clube_limite then return jsonb_build_object('ok',false,'motivo','limite_clube'); end if;
      end if;
    end if;
  end if;

  -- 041: tempo dos serviços antes da troca (o ajuste feito à mão acompanha o que entrar ou sair)
  select coalesce(sum(i.duracao_min), 0)::int into v_soma0 from ag_agendamento_servicos i where i.agendamento_id = ag.id;
  if m_srv then
    v_membro := ag_membro_desc(b, v_ch);
    -- daqui em diante, um problema desfaz tudo (raise 'motivo:...': o ag_adm desfaz e devolve o motivo)
    delete from ag_agendamento_servicos x
     using (select i.id, i.servico_id, row_number() over (partition by i.servico_id order by i.id) rn
              from ag_agendamento_servicos i where i.agendamento_id = ag.id and i.servico_id is not null) k
     where x.id = k.id and k.rn > (select count(*) from unnest(v_servs) u where u = k.servico_id);
    insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube)
    select ag.id, s.id, s.nome, ag_dur(ag.barbeiro_id, s.id),
           ag_preco_p(b, ag.barbeiro_id, s.id, v_membro, ag.data, ag.inicio),
           case when s.is_adicional then 'adicional' else 'principal' end, s.is_clube
      from (select u, count(*)::int n from unnest(v_servs) u group by u) q
      join ag_servicos s on s.id = q.u and s.barbearia_id = b
      cross join lateral generate_series(1, q.n - (select count(*)::int from ag_agendamento_servicos i
                                                    where i.agendamento_id = ag.id and i.servico_id = q.u)) g;
  end if;

  -- ------------------------------------------------ tempo na agenda (serviços trocados ou tempo ajustado à mão)
  if m_srv or m_tempo then
    select coalesce(sum(i.duracao_min), 0)::int, coalesce(bool_or(i.is_clube), false)
      into v_soma, v_clube from ag_agendamento_servicos i where i.agendamento_id = ag.id;
    v_auto := case when v_soma <= 0 then c.passo_min else v_soma end;   -- o tempo dos serviços
    v_dur := case when m_tempo and v_tm is not null then v_tm                                   -- 041: digitado agora
                  when not m_tempo and ag.tempo_manual then ag.duracao_min + (v_soma - v_soma0)  -- 041: já ajustado, acompanha a troca
                  else v_auto end;
    if v_dur <= 0 then v_dur := c.passo_min; end if;
    v_man := v_dur <> v_auto;
    v_fimm := ag_t2m(ag.inicio) + v_dur;
    if v_fimm > 1439 then raise exception 'motivo:fora_expediente'; end if;
    v_fim := ag_m2t(v_fimm);
    -- só o tempo a mais é conferido (o que já estava marcado continua valendo)
    if v_fim > ag.fim then
      perform pg_advisory_xact_lock(hashtext(ag.barbeiro_id::text || ag.data::text));
      v_conf := coalesce(ag_fora(b, ag.barbeiro_id, ag.data, ag_t2m(ag.fim), v_fimm, 'painel'),
                         ag_conflito(b, ag.barbeiro_id, ag.data, ag.fim, v_fim, ag.id));
      if v_conf is not null and not v_enc then raise exception 'motivo:%', v_conf; end if;
    end if;
    update ag_agendamentos set fim = v_fim, duracao_min = v_dur, tempo_manual = v_man,
           is_clube = case when m_srv then v_clube else is_clube end,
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
         and not ag_wa_pular(w, a2)   -- 051: horário que não recebe avisos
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
    'fim', case when m_srv or m_tempo then to_char(v_fim, 'HH24:MI') end,
    'encaixe', case when m_srv or m_tempo then ag.encaixe or v_conf is not null end,
    'tempo_min', case when m_srv or m_tempo then v_dur end,
    'tempo_manual', case when m_srv or m_tempo then v_man end);
end; $$;

-- ---------------------------------------------------------------- permissões
-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
revoke all on function ag_wa_pular(ag_wa_config, ag_agendamentos), ag_wa_completar(uuid) from public, anon, authenticated;
