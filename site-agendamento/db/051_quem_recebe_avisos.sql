-- ============================================================================
-- 051: QUEM RECEBE OS AVISOS DO HORÁRIO NO WHATSAPP
--
-- Ao ligar o WhatsApp, o painel programava o lembrete de todos os horários que já estavam na agenda:
-- os que vieram do Agenda Serviço (que já recebem as mensagens de lá) e os que foram marcados à mão antes.
--
-- Duas escolhas novas em WhatsApp › Ajustes › Avisar clientes (as duas nascem ligadas):
--   1. "Só avisar quem marcar a partir de" (data e hora): horário marcado antes não recebe. Sem data, ela é
--      gravada sozinha no momento em que o envio for ligado.
--   2. "Horário que veio do Agenda Serviço não recebe": vale também para o que for trazido de lá depois.
--
-- O horário que fica de fora não recebe nenhuma mensagem automática do horário: confirmação, lembretes,
-- "mudou" e "desmarcado". Respostas, mensagens do clube e cobrança de comanda não mudam.
-- Só mexe em ag_*. Pode rodar de novo. Nenhuma mensagem é enviada.
-- ============================================================================

-- ---------------------------------------------------------------- 1. as escolhas
alter table ag_wa_config add column if not exists so_novos boolean not null default true;
alter table ag_wa_config add column if not exists avisar_desde timestamptz;
alter table ag_wa_config add column if not exists pular_agenda_servico boolean not null default true;

-- ---------------------------------------------------------------- 2. este horário fica de fora?
create or replace function ag_wa_pular(c ag_wa_config, a ag_agendamentos) returns boolean
language sql stable set search_path = public as $$
  select coalesce(c.pular_agenda_servico and a.origem = 'agenda_servico', false)
      or coalesce(c.so_novos and c.avisar_desde is not null and a.criado_em < c.avisar_desde, false)
$$;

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
  -- 051: desligado e sem data, a conta mostra o que acontece se ligar agora
  v_desde := case when c.so_novos then case when c.ligado then c.avisar_desde else coalesce(c.avisar_desde, now()) end end;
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
  -- ligado e sem data: vale a partir de agora (quem já estava na agenda não recebe)
  if n.ligado and n.so_novos and n.avisar_desde is null then n.avisar_desde := now(); end if;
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
    so_novos = n.so_novos, avisar_desde = n.avisar_desde, pular_agenda_servico = n.pular_agenda_servico,   -- 051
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
  if n.ligado and (n.so_novos, n.avisar_desde, n.pular_agenda_servico)
                  is distinct from (c.so_novos, c.avisar_desde, c.pular_agenda_servico) then
    update ag_wa_saida s set status = 'cancelado', motivo = 'horário não recebe avisos', atualizado_em = now()
     where s.barbearia_id = b and s.status = 'pendente'
       and s.tipo in ('confirmacao','lembrete_vespera','lembrete_dia','lembrete_extra','remarcado','cancelado')
       and exists(select 1 from ag_agendamentos a where a.id = s.ref_id and ag_wa_pular(n, a));
  end if;
  -- ligou, mudou a hora dos lembretes ou mudou quem recebe: refaz os lembretes dos próximos horários
  if n.ligado and (not c.ligado or (n.lembrete_vespera, n.vespera_hora, n.lembrete_min, n.lembrete_extra_min)
                                   is distinct from (c.lembrete_vespera, c.vespera_hora, c.lembrete_min, c.lembrete_extra_min)
                   or (n.so_novos, n.avisar_desde, n.pular_agenda_servico)
                      is distinct from (c.so_novos, c.avisar_desde, c.pular_agenda_servico)) then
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
-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
revoke all on function ag_wa_pular(ag_wa_config, ag_agendamentos) from public, anon, authenticated;
