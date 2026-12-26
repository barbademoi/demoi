-- ============================================================================
-- 039: O BRINDE DO APP JÁ ENTRA NO HORÁRIO
--
-- Até aqui o brinde do app (035) ficava guardado e só entrava na comanda na hora
-- de finalizar (caixa "Usar o brinde do app"). Agora, quando o brinde é um
-- SERVIÇO, ele já entra no horário do cliente como uma linha de graça,
-- "Sobrancelha (brinde do app)":
--   * quem já tem o brinde e marca um horário (site, painel ou horário trazido
--     do Agenda Serviço): entra nesse horário;
--   * quem ganha o brinde e já tem horário marcado: entra no próximo horário
--     (o de hoje, se o cliente está na barbearia).
-- O barbeiro vê a linha na agenda e na comanda; o cliente vê em "Meus horários".
--
-- Regras:
--   * A linha não ocupa tempo na agenda (duração 0), como já era ao finalizar.
--   * Se o cliente já marcou o mesmo serviço, é a linha dele que sai de graça
--     (não entra outra). Horário com pagamento online já aberto: não mexe no
--     preço; o brinde continua guardado para o caixa.
--   * Só dentro da validade: o dia do horário não passa do "vale até".
--   * Horário cancelado, falta ou apagado: o brinde volta a ficar guardado.
--     Horário que volta a ficar em aberto: o brinde guardado entra de novo.
--   * Ao finalizar: se a linha de graça continua na comanda, o brinde conta
--     como usado; se a equipe tirou a linha, o brinde volta a ficar guardado.
--   * Brinde em dinheiro (desconto) não muda: continua entrando ao finalizar.
--   * Chave do dono: ag_app_config.brinde_no_agendamento (começa ligada), no
--     painel em App do cliente › Brinde.
--
-- ag_agendar e as funções da agenda não mudam: é tudo por gatilho, e um erro no
-- brinde nunca impede um horário de ser marcado.
-- Só mexe nas tabelas/funções ag_* do sistema novo. Pode rodar de novo.
-- ============================================================================

alter table ag_app_config add column if not exists brinde_no_agendamento boolean not null default true;

alter table ag_app_brindes drop constraint if exists ag_app_brindes_ck;
alter table ag_app_brindes add constraint ag_app_brindes_ck check (
  status in ('disponivel', 'reservado', 'usado') and tipo in ('servico', 'valor'));
-- reservado: agendamento_id = o horário, item_id = a linha de graça,
-- item_da_comanda = a linha era do cliente (usado_valor guarda o preço dela, para devolver).

-- ---------------------------------------------------------------- a linha de graça
-- Ao finalizar, a comanda é regravada e a linha perde o "(brinde do app)" do nome: por isso
-- a linha é achada pelo serviço e pelo preço zero, nunca pelo nome nem pelo número antigo.
create or replace function ag_app_brinde_linha(p_ag uuid, p_serv uuid) returns uuid
language sql stable set search_path = public as $$
  select i.id from ag_agendamento_servicos i
   where i.agendamento_id = p_ag and i.servico_id = p_serv and i.preco = 0 and not coalesce(i.is_clube, false)
   order by (i.nome like '%(brinde do app)') desc, i.id limit 1 $$;

create or replace function ag_app_brinde_nome(p text) returns text
language sql immutable set search_path = public as $$
  select left(regexp_replace(coalesce(p, ''), ' \(brinde do app\)$', ''), 80) || ' (brinde do app)' $$;

-- ---------------------------------------------------------------- pôr o brinde num horário
create or replace function ag_app_brinde_reservar(p_brinde bigint, p_ag uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare bd ag_app_brindes; ag ag_agendamentos; c ag_app_config; sv ag_servicos;
        v_item uuid; v_p numeric; v_da boolean := false;
begin
  select * into bd from ag_app_brindes where id = p_brinde for update;
  if bd.id is null or bd.status <> 'disponivel' or bd.tipo <> 'servico' then return false; end if;
  select * into c from ag_app_config where barbearia_id = bd.barbearia_id;
  if not coalesce(c.brinde_no_agendamento, true) then return false; end if;
  select * into ag from ag_agendamentos where id = p_ag and barbearia_id = bd.barbearia_id;
  if ag.id is null or ag.status <> 'confirmado' or ag.cliente_chave is distinct from bd.chave
     or ag.imp_mes_id is not null or ag.data < ag_hoje() or ag.data > bd.expira_em then return false; end if;
  select * into sv from ag_servicos where id = bd.servico_id and barbearia_id = bd.barbearia_id;
  if sv.id is null or coalesce(sv.is_clube, false) then return false; end if;

  -- o cliente já marcou este serviço: a linha dele sai de graça
  select i.id, i.preco into v_item, v_p from ag_agendamento_servicos i
   where i.agendamento_id = ag.id and i.servico_id = bd.servico_id and i.preco > 0 and not coalesce(i.is_clube, false)
   order by i.preco desc, i.id limit 1;
  if v_item is not null then
    -- pagamento online já aberto ou pago: o preço não muda mais por aqui
    if exists(select 1 from ag_checkouts k where k.agendamento_id = ag.id and k.status in ('criando', 'aberto', 'pago', 'pago_menor'))
       or exists(select 1 from ag_pagamentos p where p.agendamento_id = ag.id) then return false; end if;
    v_da := true;
    update ag_agendamento_servicos set preco = 0, nome = ag_app_brinde_nome(nome) where id = v_item;
  else
    v_p := null;
    v_item := ag_app_brinde_linha(ag.id, bd.servico_id);
    if v_item is null then
      insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube)
      values (ag.id, bd.servico_id, ag_app_brinde_nome(bd.nome), 0, 0, 'adicional', false)
      returning id into v_item;
    else
      update ag_agendamento_servicos set nome = ag_app_brinde_nome(nome) where id = v_item;
    end if;
  end if;
  update ag_app_brindes set status = 'reservado', agendamento_id = ag.id, item_id = v_item,
         item_da_comanda = v_da, usado_valor = v_p, usado_em = null
   where id = bd.id;
  return true;
end; $$;

-- ---------------------------------------------------------------- tirar o brinde de um horário
create or replace function ag_app_brinde_soltar(p_ag uuid) returns int
language plpgsql security definer set search_path = public as $$
declare x ag_app_brindes; v_item uuid; n int := 0;
begin
  for x in select * from ag_app_brindes where agendamento_id = p_ag and status = 'reservado' for update loop
    v_item := ag_app_brinde_linha(p_ag, x.servico_id);
    if v_item is not null then
      if x.item_da_comanda then
        update ag_agendamento_servicos
           set preco = coalesce(x.usado_valor, preco), nome = regexp_replace(nome, ' \(brinde do app\)$', '')
         where id = v_item;
      else
        delete from ag_agendamento_servicos where id = v_item;
      end if;
    end if;
    update ag_app_brindes set status = 'disponivel', agendamento_id = null, item_id = null, item_da_comanda = false,
           usado_em = null, usado_valor = null
     where id = x.id;
    n := n + 1;
  end loop;
  return n;
end; $$;

-- o próximo horário do cliente em que o brinde cabe (o de hoje ainda em aberto conta)
create or replace function ag_app_brinde_proximo(p ag_app_brindes) returns uuid
language sql stable set search_path = public as $$
  select a.id from ag_agendamentos a
   where a.barbearia_id = p.barbearia_id and a.cliente_chave = p.chave and a.status = 'confirmado'
     and a.imp_mes_id is null and a.data >= ag_hoje() and a.data <= p.expira_em
   order by (a.data = ag_hoje() and a.fim < ag_agora()::time), a.data, a.inicio limit 1 $$;

-- o brinde guardado de um cliente entra no próximo horário dele (se houver e a chave estiver ligada)
create or replace function ag_app_brinde_passar(b uuid, p_chave text) returns boolean
language plpgsql security definer set search_path = public as $$
declare x ag_app_brindes; v_ag uuid;
begin
  select * into x from ag_app_brindes
   where barbearia_id = b and chave = p_chave and status = 'disponivel' and tipo = 'servico' and expira_em >= ag_hoje();
  if x.id is null then return false; end if;
  v_ag := ag_app_brinde_proximo(x);
  if v_ag is null then return false; end if;
  return ag_app_brinde_reservar(x.id, v_ag);
end; $$;

-- todos os brindes guardados que cabem em algum horário já marcado (na instalação e quando o dono liga a chave)
create or replace function ag_app_brinde_encaixar(b uuid) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select chave from ag_app_brindes
            where barbearia_id = b and status = 'disponivel' and tipo = 'servico' and expira_em >= ag_hoje()
            order by id loop
    if ag_app_brinde_passar(b, r.chave) then n := n + 1; end if;
  end loop;
  return n;
end; $$;

-- ---------------------------------------------------------------- gatilhos
-- 1. horário novo: o brinde guardado do cliente entra nele. No fim da transação, quando as
--    linhas do horário já existem. O nome começa com "ag_a_" para rodar antes dos avisos
--    (WhatsApp, painel, app), que assim já saem com a linha do brinde.
create or replace function ag_app_brinde_tg_ag() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  select x.id into v_id from ag_app_brindes x
   where x.barbearia_id = new.barbearia_id and x.chave = new.cliente_chave
     and x.status = 'disponivel' and x.tipo = 'servico';
  if v_id is not null then
    begin
      perform ag_app_brinde_reservar(v_id, new.id);
    exception when others then
      raise warning 'brinde do app (horário novo): %', sqlerrm;
    end;
  end if;
  return null;
end; $$;
drop trigger if exists ag_a_brinde_novo on ag_agendamentos;
create constraint trigger ag_a_brinde_novo after insert on ag_agendamentos
  deferrable initially deferred for each row
  when (new.status = 'confirmado' and new.cliente_chave is not null and new.imp_mes_id is null)
  execute function ag_app_brinde_tg_ag();

-- 2. brinde novo: entra no próximo horário já marcado
create or replace function ag_app_brinde_tg_novo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    perform ag_app_brinde_passar(new.barbearia_id, new.chave);
  exception when others then
    raise warning 'brinde do app (brinde novo): %', sqlerrm;
  end;
  return null;
end; $$;
drop trigger if exists ag_app_brinde_ganhou on ag_app_brindes;
create trigger ag_app_brinde_ganhou after insert on ag_app_brindes
  for each row when (new.status = 'disponivel' and new.tipo = 'servico')
  execute function ag_app_brinde_tg_novo();

-- 3. o horário mudou de situação. Roda depois de ag_app_brinde_volta (035), pela ordem do nome.
create or replace function ag_app_brinde_tg_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare x ag_app_brindes; v_item uuid; v_id bigint; v_solto boolean := false;
begin
  if old.status = 'confirmado' and new.status = 'concluido' then
    -- finalizado: a linha de graça ficou na comanda → usado; a equipe tirou → volta a ficar guardado
    for x in select * from ag_app_brindes where agendamento_id = new.id and status = 'reservado' for update loop
      v_item := ag_app_brinde_linha(new.id, x.servico_id);
      if v_item is not null then
        update ag_agendamento_servicos set nome = ag_app_brinde_nome(nome) where id = v_item;
        update ag_app_brindes set status = 'usado', item_id = v_item, usado_em = now(),
               usado_valor = coalesce(x.usado_valor, round(coalesce(ag_preco(new.barbeiro_id, x.servico_id), 0), 2))
         where id = x.id;
      else
        update ag_app_brindes set status = 'disponivel', agendamento_id = null, item_id = null, item_da_comanda = false,
               usado_em = null, usado_valor = null
         where id = x.id;
        v_solto := true;
      end if;
    end loop;
  elsif old.status = 'confirmado' then
    -- cancelado ou falta
    v_solto := ag_app_brinde_soltar(new.id) > 0;
  elsif new.status = 'confirmado' and new.cliente_chave is not null and new.imp_mes_id is null then
    -- voltou a ficar em aberto (desfez o cancelamento ou reabriu a comanda)
    select y.id into v_id from ag_app_brindes y
     where y.barbearia_id = new.barbearia_id and y.chave = new.cliente_chave
       and y.status = 'disponivel' and y.tipo = 'servico';
    if v_id is not null then
      begin
        perform ag_app_brinde_reservar(v_id, new.id);
      exception when others then
        raise warning 'brinde do app (horário reaberto): %', sqlerrm;
      end;
    end if;
  end if;
  -- o brinde que saiu deste horário passa para o próximo horário do cliente, se houver
  if v_solto and new.cliente_chave is not null then
    begin
      perform ag_app_brinde_passar(new.barbearia_id, new.cliente_chave);
    exception when others then
      raise warning 'brinde do app (próximo horário): %', sqlerrm;
    end;
  end if;
  return null;
end; $$;
drop trigger if exists ag_app_brinde_zstatus on ag_agendamentos;
create trigger ag_app_brinde_zstatus after update of status on ag_agendamentos
  for each row when (old.status is distinct from new.status)
  execute function ag_app_brinde_tg_status();

-- 4. horário apagado: o brinde que estava nele volta a ficar guardado
create or replace function ag_app_brinde_tg_apaga2() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update ag_app_brindes set status = 'disponivel', agendamento_id = null, item_id = null, item_da_comanda = false,
         usado_em = null, usado_valor = null
   where agendamento_id = old.id and status = 'reservado';
  return old;
end; $$;
drop trigger if exists ag_app_brinde_zapaga on ag_agendamentos;
create trigger ag_app_brinde_zapaga before delete on ag_agendamentos
  for each row execute function ag_app_brinde_tg_apaga2();

-- ---------------------------------------------------------------- o que o site recebe
-- status "reservado" + o dia e a hora do horário em que o brinde está; no_horario diz ao site
-- se o brinde guardado vai entrar sozinho no próximo horário que o cliente marcar.
create or replace function ag_app_brinde_json(p ag_app_brindes) returns jsonb
language sql stable set search_path = public as $$
  -- lê a linha de novo: quem chama pode estar com ela de antes de o brinde entrar no horário
  select case when p.id is null then null else (
    select jsonb_build_object(
      'status', case when x.status = 'disponivel' and x.expira_em < ag_hoje() then 'vencido' else x.status end,
      'texto', x.texto, 'tipo', x.tipo, 'expira_em', x.expira_em, 'usado_em', x.usado_em,
      'no_horario', x.tipo = 'servico' and coalesce((select c.brinde_no_agendamento from ag_app_config c
                                                     where c.barbearia_id = x.barbearia_id), true),
      'horario', case when x.status = 'reservado' then
                   (select jsonb_build_object('data', a.data, 'inicio', to_char(a.inicio, 'HH24:MI'))
                      from ag_agendamentos a where a.id = x.agendamento_id) end)
      from (select (coalesce((select q from ag_app_brindes q where q.id = p.id), p)).*) x) end $$;

-- ---------------------------------------------------------------- painel (cópia da 035 com a chave nova)
create or replace function ag_x_app_brinde(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_app_config; v_hoje date := ag_hoje(); v_mes date := date_trunc('month', ag_hoje())::date;
begin
  insert into ag_app_config(barbearia_id) values (b) on conflict (barbearia_id) do nothing;
  select * into c from ag_app_config where barbearia_id = b;
  return jsonb_build_object('ok', true,
    'config', jsonb_build_object(
      'modo', c.modo, 'brinde_ativo', c.brinde_ativo, 'brinde_tipo', c.brinde_tipo,
      'brinde_servico_id', c.brinde_servico_id, 'brinde_valor', c.brinde_valor,
      'brinde_validade_dias', c.brinde_validade_dias, 'convite_grande', c.convite_grande,
      'etiqueta_comanda', c.etiqueta_comanda, 'brinde_no_agendamento', c.brinde_no_agendamento),
    'oferta', ag_app_oferta(b)->>'texto',
    'brindes', (select jsonb_build_object(
        'ganhos', count(*),
        'usados', count(*) filter (where x.status = 'usado'),
        'reservados', count(*) filter (where x.status = 'reservado'),
        'disponiveis', count(*) filter (where x.status = 'disponivel' and x.expira_em >= v_hoje),
        'vencidos', count(*) filter (where x.status = 'disponivel' and x.expira_em < v_hoje),
        'valor_usado', coalesce(sum(x.usado_valor) filter (where x.status = 'usado'), 0))
      from ag_app_brindes x where x.barbearia_id = b),
    'instalacoes', (select jsonb_build_object(
        'total', count(*),
        'mes', count(*) filter (where q.dia >= v_mes),
        'mes_passado', count(*) filter (where q.dia >= (v_mes - interval '1 month')::date and q.dia < v_mes))
      from (select (x.criado_em at time zone 'America/Sao_Paulo')::date dia
              from ag_app_instalacoes x where x.barbearia_id = b) q),
    'por_profissional', coalesce((select jsonb_agg(jsonb_build_object(
        'barbeiro_id', t.barbeiro_id, 'nome', t.nome, 'mes', t.mes, 'total', t.total)
        order by (t.barbeiro_id is null), t.mes desc, t.total desc, t.nome)
      from (select x.barbeiro_id, coalesce(nullif(btrim(br.apelido), ''), br.nome) nome,
                   count(*) filter (where (x.criado_em at time zone 'America/Sao_Paulo')::date >= v_mes) mes,
                   count(*) total
              from ag_app_instalacoes x left join ag_barbeiros br on br.id = x.barbeiro_id
             where x.barbearia_id = b group by x.barbeiro_id, br.apelido, br.nome) t), '[]'::jsonb),
    'ultimos', coalesce((select jsonb_agg(jsonb_build_object(
        'cliente', coalesce(q.cliente, 'Cliente'), 'texto', q.texto,
        'status', case when q.status = 'disponivel' and q.expira_em < v_hoje then 'vencido' else q.status end,
        'ganho_em', q.ganho_em, 'expira_em', q.expira_em, 'usado_em', q.usado_em, 'usado_valor', q.usado_valor,
        'horario', q.dia)
        order by q.ganho_em desc, q.id desc)
      from (select x.*, k.nome as cliente,
                   case when x.status = 'reservado' then (select a.data from ag_agendamentos a where a.id = x.agendamento_id) end as dia
              from ag_app_brindes x
              left join ag_clientes k on k.barbearia_id = b and k.chave = x.chave
             where x.barbearia_id = b order by x.ganho_em desc, x.id desc limit 30) q), '[]'::jsonb));
end; $$;

create or replace function ag_x_app_brinde_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_app_config; v_tipo text; v_sv uuid; v_val numeric; v_dias int; v_ativo boolean; v_no boolean;
begin
  insert into ag_app_config(barbearia_id) values (b) on conflict (barbearia_id) do nothing;
  select * into c from ag_app_config where barbearia_id = b for update;
  v_tipo := coalesce(d->>'brinde_tipo', c.brinde_tipo);
  if v_tipo not in ('servico', 'valor') then return jsonb_build_object('ok', false, 'motivo', 'dados'); end if;
  if (d ? 'brinde_valor' and coalesce(d->>'brinde_valor', '') !~ '^\d{1,3}(\.\d{1,2})?$')
     or (d ? 'brinde_validade_dias' and coalesce(d->>'brinde_validade_dias', '') !~ '^\d{1,3}$') then
    return jsonb_build_object('ok', false, 'motivo', 'dados'); end if;
  v_sv := case when d ? 'brinde_servico_id' then ag_uuid(d->>'brinde_servico_id') else c.brinde_servico_id end;
  v_val := coalesce((d->>'brinde_valor')::numeric, c.brinde_valor);
  v_dias := coalesce((d->>'brinde_validade_dias')::int, c.brinde_validade_dias);
  v_ativo := coalesce((d->>'brinde_ativo')::boolean, c.brinde_ativo);
  v_no := coalesce((d->>'brinde_no_agendamento')::boolean, c.brinde_no_agendamento);
  if v_val > 500 or v_dias not between 7 and 365 then return jsonb_build_object('ok', false, 'motivo', 'dados'); end if;
  -- serviço de outra barbearia não entra; ligado, o brinde precisa estar completo. Só confere quando o
  -- pedido mexe no brinde: as outras chaves (convite grande, etiqueta) salvam mesmo se o serviço do brinde
  -- foi desativado depois (aí a oferta some sozinha, ver ag_app_oferta).
  if d ? 'brinde_servico_id' and v_sv is not null
     and not exists(select 1 from ag_servicos s where s.id = v_sv and s.barbearia_id = b) then
    return jsonb_build_object('ok', false, 'motivo', 'brinde_servico'); end if;
  if v_ativo and (d ? 'brinde_ativo' or d ? 'brinde_tipo' or d ? 'brinde_servico_id' or d ? 'brinde_valor') then
    if v_tipo = 'servico' and not exists(select 1 from ag_servicos s
                                          where s.id = v_sv and s.barbearia_id = b and s.ativo and not s.is_clube) then
      return jsonb_build_object('ok', false, 'motivo', 'brinde_servico'); end if;
    if v_tipo = 'valor' and v_val < 1 then return jsonb_build_object('ok', false, 'motivo', 'brinde_valor'); end if;
  end if;
  update ag_app_config set
    brinde_ativo = v_ativo, brinde_tipo = v_tipo, brinde_servico_id = v_sv, brinde_valor = v_val,
    brinde_validade_dias = v_dias, brinde_no_agendamento = v_no,
    convite_grande = coalesce((d->>'convite_grande')::boolean, convite_grande),
    etiqueta_comanda = coalesce((d->>'etiqueta_comanda')::boolean, etiqueta_comanda),
    atualizado_em = now()
   where barbearia_id = b;
  -- ligou a chave: os brindes que já estavam guardados entram nos horários já marcados
  if v_no and not c.brinde_no_agendamento then perform ag_app_brinde_encaixar(b); end if;
  return ag_x_app_brinde(b, '{}'::jsonb);
exception when invalid_text_representation or numeric_value_out_of_range then
  return jsonb_build_object('ok', false, 'motivo', 'dados');
end; $$;

-- ---------------------------------------------------------------- permissões
-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
revoke all on function
  ag_app_brinde_linha(uuid, uuid), ag_app_brinde_nome(text), ag_app_brinde_reservar(bigint, uuid),
  ag_app_brinde_soltar(uuid), ag_app_brinde_proximo(ag_app_brindes), ag_app_brinde_passar(uuid, text),
  ag_app_brinde_encaixar(uuid),
  ag_app_brinde_tg_ag(), ag_app_brinde_tg_novo(), ag_app_brinde_tg_status(), ag_app_brinde_tg_apaga2(),
  ag_app_brinde_json(ag_app_brindes), ag_x_app_brinde(uuid, jsonb), ag_x_app_brinde_salvar(uuid, jsonb)
  from public, anon, authenticated;

-- ---------------------------------------------------------------- quem já tinha brinde guardado
-- Na instalação, os brindes guardados entram no próximo horário já marcado de cada cliente.
do $$
declare r record;
begin
  for r in select distinct barbearia_id from ag_app_brindes
            where status = 'disponivel' and tipo = 'servico' and expira_em >= ag_hoje() loop
    perform ag_app_brinde_encaixar(r.barbearia_id);
  end loop;
end $$;
