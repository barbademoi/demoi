-- 070: luz do WhatsApp na Agenda (conectado, desconectado) e aviso repetido enquanto ele estiver fora do ar.
--  * ação wa_luz: todos do painel veem só a situação, nunca a conexão nem as chaves.
--  * ag_config.wa_avisar_min: de quantos em quantos minutos repetir o aviso (0 = só na hora em que cai). Das 7h às 22h.
-- Pode rodar de novo. Não manda mensagem a cliente.
alter table ag_config add column if not exists wa_avisar_min integer not null default 60;
alter table ag_wa_config add column if not exists caiu_em timestamptz;
alter table ag_wa_config add column if not exists caiu_avisado_em timestamptz;
select ag_opcao_nova('wa_avisar_min', 'numero', 0, 1440, p_nota => '070: repetir o aviso de WhatsApp desconectado (minutos; 0 = só uma vez)');

create or replace function ag_x_wa_luz(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare c ag_wa_config; v text;
begin
  select * into c from ag_wa_config where barbearia_id = b;
  v := case when c.barbearia_id is null or c.instancia is null or c.token is null then 'sem'
            when c.status_conexao in ('desconectado', 'erro') then c.status_conexao
            when not c.ligado then 'desligado'
            -- a conexão é conferida a cada 5 minutos: sem resposta há 20, não dá para dizer que está conectado
            when c.status_conexao = 'conectado' and c.status_em > now() - interval '20 minutes' then 'conectado'
            else 'conferindo' end;
  return jsonb_build_object('ok', true, 'estado', v, 'teste', coalesce(c.modo_teste, false), 'ligado', coalesce(c.ligado, false),
    'desde', case when v in ('desconectado', 'erro') then to_char(coalesce(c.caiu_em, c.status_em) at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS') end,
    'conferido', to_char(c.status_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'),
    'paradas', case when v in ('desconectado', 'erro') and c.ligado then (select count(*) from ag_wa_saida s where s.barbearia_id = b and s.status = 'pendente' and s.enviar_em <= now()) else 0 end);
end; $$;
select ag_acao_nova('wa_luz', 'todos', p_nota => '070 situação do WhatsApp na Agenda');

-- guarda quando caiu e repete o aviso (sino e notificação do celular) enquanto não voltar
create or replace function ag_wa_lembrar_queda(p_b uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare c ag_wa_config; v_min int; v_txt text;
begin
  select * into c from ag_wa_config where barbearia_id = p_b;
  if c.barbearia_id is null then return false; end if;
  if c.status_conexao not in ('desconectado', 'erro') then
    if c.caiu_em is not null and c.status_conexao = 'conectado' then
      update ag_wa_config set caiu_em = null, caiu_avisado_em = null where barbearia_id = p_b; end if;
    return false;
  end if;
  if c.caiu_em is null then   -- o primeiro aviso já saiu em ag_wa_conexao_mudou
    update ag_wa_config set caiu_em = now(), caiu_avisado_em = now() where barbearia_id = p_b;
    return false;
  end if;
  select wa_avisar_min into v_min from ag_config where barbearia_id = p_b;
  if not c.ligado or coalesce(v_min, 0) <= 0 or c.caiu_avisado_em > now() - make_interval(mins => v_min)
     or ag_agora()::time < time '07:00' or ag_agora()::time >= time '22:00' then return false; end if;
  update ag_wa_config set caiu_avisado_em = now() where barbearia_id = p_b;
  v_txt := to_char(c.caiu_em at time zone 'America/Sao_Paulo', case when (c.caiu_em at time zone 'America/Sao_Paulo')::date = ag_hoje() then 'HH24:MI' else 'DD/MM, HH24:MI' end);
  perform ag_n_add(p_b, 'whatsapp', 'WhatsApp continua desconectado', null,
    'Fora do ar desde ' || v_txt || '. Confirmações e lembretes não estão saindo. Abra o painel > WhatsApp.', null, null, null, null);
  return true;
end; $$;

create or replace function ag_wa_tick() returns void
language plpgsql security definer set search_path = public as $$
declare v_b uuid;
begin
  if not pg_try_advisory_xact_lock(4207, hashtext('ag_wa_tick')) then return; end if;
  begin
    perform ag_wa_conferir();
  exception when others then null;
  end;
  update ag_wa_saida set status = 'expirado', motivo = coalesce(motivo, 'passou da hora'), atualizado_em = now()
   where status = 'pendente' and validade is not null and validade < now();
  for v_b in select barbearia_id from ag_wa_config where ligado or (instancia is not null and token is not null) loop
    begin
      perform ag_wa_avisos_passo(v_b);   -- 066: um erro aqui nunca segura as outras mensagens
    exception when others then null;
    end;
    begin
      perform ag_wa_lembrar_queda(v_b);   -- 070
    exception when others then null;
    end;
    begin
      perform ag_wa_status_pedir(v_b, false);
      perform ag_wa_cobrancas(v_b);
      perform ag_wa_enviar(v_b);
    exception when others then
      update ag_wa_config set ultimo_erro = left('Erro interno: ' || sqlerrm, 300), ultimo_erro_em = now() where barbearia_id = v_b;
    end;
  end loop;
  if to_char(ag_agora(), 'HH24:MI') between '03:00' and '03:01' then
    begin
      perform ag_wa_limpar();
    exception when others then null;
    end;
  end if;
end; $$;
revoke all on function ag_wa_lembrar_queda(uuid), ag_wa_tick(), ag_x_wa_luz(uuid, jsonb) from public, anon, authenticated;
