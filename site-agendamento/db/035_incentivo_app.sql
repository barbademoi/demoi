-- ============================================================================
-- 035: INCENTIVOS PARA O CLIENTE INSTALAR O APP
--
-- 1) Brinde de boas-vindas: quem instala o app e liga os avisos ganha um brinde, uma vez por número.
--    O dono escolhe no painel: um serviço adicional de graça ou um desconto em reais, e por quantos
--    dias vale. Começa DESLIGADO. O brinde fica guardado no número do cliente (ag_app_brindes) e entra
--    na comanda na hora de finalizar (ag_x_finalizar_brinde): se o serviço do brinde já está na comanda,
--    essa linha sai de graça; se não está, entra como um item de graça. Desfazer ou cancelar a comanda
--    devolve o brinde (e o preço da linha). O brinde não gera comissão.
-- 2) Instalações (ag_app_instalacoes): uma por número, na primeira vez que o cliente abre o app
--    instalado com os avisos ligados. Conta para o profissional que tem horário com o cliente no dia
--    (é quem costuma oferecer); sem horário no dia, fica sem profissional (site, Instagram, cartaz).
-- 3) Marca "Tem o app" na agenda, na comanda e na fila de espera (ag_x_app_marcas): o barbeiro sabe a
--    quem oferecer. Quem tem o app é avisado sozinho quando abre vaga (isso já vem da 034).
-- 4) O site recebe a oferta em ag_app_estado (chaves novas: oferta e grande) e confere o brinde do
--    cliente em ag_app_brinde (precisa do login de Meus horários).
-- Só mexe em tabelas e funções ag_* do sistema novo. Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- ajustes
alter table ag_app_config add column if not exists brinde_ativo         boolean not null default false;
alter table ag_app_config add column if not exists brinde_tipo          text    not null default 'servico';  -- servico | valor
alter table ag_app_config add column if not exists brinde_servico_id    uuid;
alter table ag_app_config add column if not exists brinde_valor         numeric(10,2) not null default 0;
alter table ag_app_config add column if not exists brinde_validade_dias int     not null default 30;
alter table ag_app_config add column if not exists convite_grande       boolean not null default true;       -- convite grande depois de marcar
alter table ag_app_config add column if not exists etiqueta_comanda     boolean not null default true;       -- "Tem o app" na agenda e na comanda
do $$
begin
  if not exists(select 1 from pg_constraint where conname = 'ag_app_config_brinde_ck') then
    alter table ag_app_config add constraint ag_app_config_brinde_ck check (
      brinde_tipo in ('servico', 'valor') and brinde_valor between 0 and 500 and brinde_validade_dias between 7 and 365);
  end if;
end $$;

-- ---------------------------------------------------------------- tabelas
create table if not exists ag_app_instalacoes(
  id            bigint generated always as identity primary key,
  barbearia_id  uuid not null,
  chave         text not null,                                 -- DDD + 8 últimos (do login)
  inscricao_id  bigint references ag_app_inscricoes(id) on delete set null,
  aparelho      text,
  barbeiro_id   uuid references ag_barbeiros(id) on delete set null,   -- quem atendia o cliente no dia
  criado_em     timestamptz not null default now(),
  unique (barbearia_id, chave)
);
create index if not exists ag_app_instalacoes_quando on ag_app_instalacoes(barbearia_id, criado_em);

create table if not exists ag_app_brindes(
  id             bigint generated always as identity primary key,
  barbearia_id   uuid not null,
  chave          text not null,
  status         text not null default 'disponivel',          -- disponivel | usado
  tipo           text not null,                                -- servico | valor
  servico_id     uuid,
  nome           text not null,                                -- nome do serviço, ou "Desconto"
  valor          numeric(10,2) not null default 0,             -- tipo valor: quanto desconta
  texto          text not null,                                -- como o cliente lê: "Sobrancelha grátis"
  ganho_em       timestamptz not null default now(),
  expira_em      date not null,
  agendamento_id uuid references ag_agendamentos(id) on delete set null,
  item_id        uuid,                                         -- o item de graça (ou a linha da comanda que saiu de graça)
  item_da_comanda boolean not null default false,              -- true: a linha já estava na comanda (desfazer devolve o preço)
  usado_em       timestamptz,
  usado_valor    numeric(10,2),
  unique (barbearia_id, chave)
);
do $$
begin
  if not exists(select 1 from pg_constraint where conname = 'ag_app_brindes_ck') then
    alter table ag_app_brindes add constraint ag_app_brindes_ck check (
      status in ('disponivel', 'usado') and tipo in ('servico', 'valor'));
  end if;
end $$;
create index if not exists ag_app_brindes_ag on ag_app_brindes(agendamento_id) where agendamento_id is not null;

alter table ag_app_brindes add column if not exists item_da_comanda boolean not null default false;

alter table ag_app_instalacoes enable row level security;
alter table ag_app_brindes enable row level security;
revoke all on ag_app_instalacoes, ag_app_brindes from public, anon, authenticated;

-- ---------------------------------------------------------------- oferta e marca
-- a oferta que está valendo (nada se o brinde está desligado ou mal preenchido)
create or replace function ag_app_oferta(p_b uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when not c.brinde_ativo then null
    when c.brinde_tipo = 'servico' then
      (select jsonb_build_object('tipo', 'servico', 'servico_id', s.id, 'nome', s.nome, 'valor', 0,
                                 'texto', s.nome || ' grátis', 'dias', c.brinde_validade_dias)
         from ag_servicos s
        where s.id = c.brinde_servico_id and s.barbearia_id = p_b and s.ativo and not s.is_clube)
    when c.brinde_valor >= 1 then
      jsonb_build_object('tipo', 'valor', 'servico_id', null, 'nome', 'Desconto', 'valor', c.brinde_valor,
                         'texto', ag_wa_brl(c.brinde_valor) || ' de desconto', 'dias', c.brinde_validade_dias)
    end
    from ag_app_config c where c.barbearia_id = p_b $$;

-- "tem o app": abriu o app instalado e está com os avisos ligados em algum celular
create or replace function ag_app_instalado(p_b uuid, p_chave text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from ag_app_instalacoes x where x.barbearia_id = p_b and x.chave = p_chave)
     and ag_app_tem(p_b, p_chave) $$;

create or replace function ag_app_brinde_json(p ag_app_brindes) returns jsonb
language sql stable set search_path = public as $$
  select case when p.id is null then null else jsonb_build_object(
    'status', case when p.status = 'disponivel' and p.expira_em < ag_hoje() then 'vencido' else p.status end,
    'texto', p.texto, 'tipo', p.tipo, 'expira_em', p.expira_em, 'usado_em', p.usado_em) end $$;

-- ---------------------------------------------------------------- site (o cliente)
-- O cliente logado em Meus horários: conta a instalação, entrega o brinde (uma vez) e diz o que falta.
-- p_instalado: o site abriu como app instalado (tela de início). O número vem sempre do login.
create or replace function ag_app_brinde(p_barbearia uuid, p_token text, p_endpoint text default null,
                                         p_instalado boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare g ag_config; s ag_cli_sessoes; i ag_app_inscricoes; bd ag_app_brindes; o jsonb;
        v_ep text := btrim(coalesce(p_endpoint, '')); v_inst boolean := coalesce(p_instalado, false);
        v_novo boolean := false; v_falta text; v_barb uuid; v_k int;
begin
  select * into g from ag_config where barbearia_id = p_barbearia;
  if g.barbearia_id is null then return json_build_object('ok', false, 'motivo', 'barbearia'); end if;
  if not coalesce(g.cliente_area, false) then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  s := ag_cli_sessao(p_barbearia, p_token);
  if s.id is null then return json_build_object('ok', false, 'motivo', 'sessao'); end if;
  select * into bd from ag_app_brindes where barbearia_id = p_barbearia and chave = s.chave;
  -- app desligado para este número: nada novo, mas o brinde que ele já ganhou continua valendo
  if not ag_app_libera(p_barbearia, s.chave) then
    return json_build_object('ok', true, 'oferta', null, 'dias', null, 'falta', null, 'novo', false,
                             'brinde', ag_app_brinde_json(bd));
  end if;
  if ag_push_endpoint_ok(v_ep) then
    select * into i from ag_app_inscricoes
     where endpoint = v_ep and barbearia_id = p_barbearia and chave = s.chave and ativo and avisos;
  end if;
  -- abriu como app e os avisos deste celular são deste número: conta a instalação (uma por número)
  if v_inst and i.id is not null
     and not exists(select 1 from ag_app_instalacoes where barbearia_id = p_barbearia and chave = s.chave) then
    select a.barbeiro_id into v_barb from ag_agendamentos a
     where a.barbearia_id = p_barbearia and a.cliente_chave = s.chave and a.data = ag_hoje()
       and a.status in ('confirmado', 'concluido') and a.imp_mes_id is null
     order by a.inicio limit 1;
    insert into ag_app_instalacoes(barbearia_id, chave, inscricao_id, aparelho, barbeiro_id)
    values (p_barbearia, s.chave, i.id, i.aparelho, v_barb)
    on conflict (barbearia_id, chave) do nothing;
  end if;
  o := ag_app_oferta(p_barbearia);
  if bd.id is null and o is not null then
    if v_inst and i.id is not null then
      insert into ag_app_brindes(barbearia_id, chave, tipo, servico_id, nome, valor, texto, expira_em)
      values (p_barbearia, s.chave, o->>'tipo', ag_uuid(o->>'servico_id'), left(o->>'nome', 80),
              coalesce((o->>'valor')::numeric, 0), left(o->>'texto', 120), ag_hoje() + (o->>'dias')::int)
      on conflict (barbearia_id, chave) do nothing;
      get diagnostics v_k = row_count;
      v_novo := v_k > 0;
      select * into bd from ag_app_brindes where barbearia_id = p_barbearia and chave = s.chave;
    else
      v_falta := case when not v_inst then 'instalar' else 'avisos' end;
    end if;
  end if;
  return json_build_object('ok', true,
    'oferta', case when bd.id is null then o->>'texto' end,
    'dias', case when bd.id is null then (o->>'dias')::int end,
    'falta', v_falta, 'novo', v_novo, 'brinde', ag_app_brinde_json(bd));
end; $$;

-- ---------------------------------------------------------------- painel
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
      'etiqueta_comanda', c.etiqueta_comanda),
    'oferta', ag_app_oferta(b)->>'texto',
    'brindes', (select jsonb_build_object(
        'ganhos', count(*),
        'usados', count(*) filter (where x.status = 'usado'),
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
        'ganho_em', q.ganho_em, 'expira_em', q.expira_em, 'usado_em', q.usado_em, 'usado_valor', q.usado_valor)
        order by q.ganho_em desc, q.id desc)
      from (select x.*, k.nome as cliente from ag_app_brindes x
              left join ag_clientes k on k.barbearia_id = b and k.chave = x.chave
             where x.barbearia_id = b order by x.ganho_em desc, x.id desc limit 30) q), '[]'::jsonb));
end; $$;

create or replace function ag_x_app_brinde_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_app_config; v_tipo text; v_sv uuid; v_val numeric; v_dias int; v_ativo boolean;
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
    brinde_validade_dias = v_dias,
    convite_grande = coalesce((d->>'convite_grande')::boolean, convite_grande),
    etiqueta_comanda = coalesce((d->>'etiqueta_comanda')::boolean, etiqueta_comanda),
    atualizado_em = now()
   where barbearia_id = b;
  return ag_x_app_brinde(b, '{}'::jsonb);
exception when invalid_text_representation or numeric_value_out_of_range then
  return jsonb_build_object('ok', false, 'motivo', 'dados');
end; $$;

-- As marcas do dia (ou da fila de espera), por número: tem o app? tem brinde guardado? E os brindes
-- usados nas comandas do dia. Quem não vê a agenda inteira recebe só os clientes dos próprios horários.
create or replace function ag_x_app_marcas(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare u jsonb := ag_push_eu(); c ag_app_config; v_hoje date := ag_hoje(); v_data date;
        v_fila boolean := coalesce((d->>'fila')::boolean, false);
        v_dono boolean; v_todos boolean; v_barb uuid; v_ch jsonb; v_us jsonb := '{}'::jsonb; v_ref date;
begin
  select * into c from ag_app_config where barbearia_id = b;
  v_dono := u is null or u->>'papel' = 'dono';
  v_todos := v_dono or coalesce(ag_pode(u, 'agenda_todos'), false);
  v_barb := ag_uuid(u->>'barbeiro_id');
  if v_fila then
    if not (v_dono or coalesce(ag_pode(u, 'fila'), false)) then
      return jsonb_build_object('ok', true, 'chaves', '{}'::jsonb, 'usados', '{}'::jsonb); end if;
    v_ref := v_hoje;
    select coalesce(jsonb_object_agg(q.ch, q.j), '{}'::jsonb) into v_ch from (
      select k.ch, jsonb_strip_nulls(jsonb_build_object(
               'app', case when coalesce(c.etiqueta_comanda, true) and ag_app_libera(b, k.ch)
                           then ag_app_instalado(b, k.ch) end)) j
        from (select distinct f.cliente_chave ch from ag_fila_espera f
               where f.barbearia_id = b and f.status in ('aguardando', 'chamado') and f.cliente_chave is not null) k) q
     where q.j <> '{}'::jsonb;
    return jsonb_build_object('ok', true, 'chaves', v_ch, 'usados', v_us);
  end if;
  v_data := coalesce(nullif(d->>'data', '')::date, v_hoje);
  v_ref := least(v_data, v_hoje);
  select coalesce(jsonb_object_agg(q.ch, q.j), '{}'::jsonb) into v_ch from (
    select k.ch, jsonb_strip_nulls(jsonb_build_object(
             'app', case when coalesce(c.etiqueta_comanda, true) and ag_app_libera(b, k.ch)
                         then ag_app_instalado(b, k.ch) end,
             'brinde', (select jsonb_build_object('id', x.id, 'tipo', x.tipo, 'servico_id', x.servico_id,
                                                  'nome', x.nome, 'valor', x.valor, 'texto', x.texto,
                                                  'expira_em', x.expira_em)
                          from ag_app_brindes x
                         where x.barbearia_id = b and x.chave = k.ch and x.status = 'disponivel'
                           and x.expira_em >= v_ref))) j
      from (select distinct a.cliente_chave ch from ag_agendamentos a
             where a.barbearia_id = b and a.data = v_data and a.status in ('confirmado', 'concluido')
               and a.imp_mes_id is null and a.cliente_chave is not null
               and (v_todos or a.barbeiro_id = v_barb)) k) q
   where q.j <> '{}'::jsonb;
  select coalesce(jsonb_object_agg(a.id::text, jsonb_build_object(
           'texto', x.texto, 'tipo', x.tipo, 'valor', x.usado_valor, 'item', x.item_id is not null)), '{}'::jsonb)
    into v_us
    from ag_app_brindes x join ag_agendamentos a on a.id = x.agendamento_id
   where x.barbearia_id = b and x.status = 'usado' and a.barbearia_id = b and a.data = v_data
     and (v_todos or a.barbeiro_id = v_barb);
  return jsonb_build_object('ok', true, 'chaves', v_ch, 'usados', v_us);
end; $$;

-- Finalizar usando o brinde do cliente. Trava o horário e o brinde, e deixa o resto com ag_x_finalizar.
-- Desconto em reais: entra somado ao desconto digitado. Serviço que já está na comanda: essa linha sai de
-- graça (preço 0, sem comissão), e as outras linhas e os produtos não mudam. Serviço que não está na
-- comanda: entra depois como item de graça. Se finalizar falhar, nada do brinde fica gravado.
create or replace function ag_x_finalizar_brinde(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare ag ag_agendamentos; bd ag_app_brindes; r jsonb; v_d jsonb := d; e jsonb; v_arr jsonb := '[]'::jsonb;
        v_manual numeric; v_bonus numeric := 0; v_desc numeric; v_usado numeric := 0; v_item uuid; v_p numeric;
        v_na_comanda boolean := false; v_mexeu boolean := false; v_clube boolean := false;
begin
  select * into ag from ag_agendamentos where id = ag_uuid(d->>'id') and barbearia_id = b for update;
  if ag.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  if ag.status <> 'confirmado' then return jsonb_build_object('ok', false, 'motivo', 'status'); end if;
  select * into bd from ag_app_brindes where barbearia_id = b and chave = ag.cliente_chave for update;
  if bd.id is null or bd.status <> 'disponivel' or bd.expira_em < least(ag.data, ag_hoje()) then
    return jsonb_build_object('ok', false, 'motivo', 'brinde_indisponivel');
  end if;
  v_manual := greatest(coalesce(nullif(d->>'desconto', '')::numeric, 0), 0);
  if bd.tipo = 'valor' then
    v_bonus := bd.valor;
    if v_bonus > 0 then v_d := d || jsonb_build_object('desconto', v_manual + v_bonus); end if;
  else
    select coalesce(s.is_clube, false) into v_clube from ag_servicos s where s.id = bd.servico_id;
    if coalesce(v_clube, false) then
      null;   -- virou serviço do clube depois: já sai sem cobrança, entra como item de graça
    elsif jsonb_typeof(d->'servicos') = 'array' then
      for e in select value from jsonb_array_elements(d->'servicos') loop
        if not v_na_comanda and ag_uuid(e->>'servico_id') = bd.servico_id then
          v_p := greatest(coalesce(nullif(e->>'preco', '')::numeric, ag_preco(ag.barbeiro_id, bd.servico_id), 0), 0);
          if v_p > 0 then
            v_bonus := round(v_p, 2); v_na_comanda := true;
            e := e || jsonb_build_object('preco', 0);
          end if;
        end if;
        v_arr := v_arr || jsonb_build_array(e);
      end loop;
      if v_na_comanda then v_d := d || jsonb_build_object('servicos', v_arr); end if;
    else
      select i.id, i.preco into v_item, v_p from ag_agendamento_servicos i
       where i.agendamento_id = ag.id and i.servico_id = bd.servico_id and i.preco > 0 and not i.is_clube
       order by i.preco desc, i.id limit 1;
      if v_item is not null then
        v_bonus := v_p; v_na_comanda := true; v_mexeu := true;
        update ag_agendamento_servicos set preco = 0 where id = v_item;
      end if;
    end if;
  end if;

  r := ag_x_finalizar(b, v_d);
  if r->'ok' is distinct from 'true'::jsonb then
    -- a linha da comanda já foi mexida: desfaz tudo (o painel recebe o mesmo motivo)
    if v_mexeu then raise exception 'motivo:%', coalesce(r->>'motivo', 'erro'); end if;
    return r;
  end if;

  if bd.tipo = 'valor' then
    select a.desconto into v_desc from ag_agendamentos a where a.id = ag.id;
    v_usado := round(greatest(coalesce(v_desc, 0) - least(v_manual, coalesce(v_desc, 0)), 0), 2);
    -- não tinha o que descontar (comanda de R$ 0): o brinde continua guardado
    if v_usado < 0.01 then return r || jsonb_build_object('brinde', false); end if;
  elsif v_na_comanda then
    if v_item is null then
      select i.id into v_item from ag_agendamento_servicos i
       where i.agendamento_id = ag.id and i.servico_id = bd.servico_id and i.preco = 0 and not i.is_clube
       order by i.id limit 1;
    end if;
    update ag_agendamento_servicos set nome = left(nome, 80) || ' (brinde do app)' where id = v_item;
    v_usado := v_bonus;
  else
    insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube,
                                        valor_final, comissao_pct, comissao_valor)
    values (ag.id, bd.servico_id, left(bd.nome, 80) || ' (brinde do app)', 0, 0, 'adicional', false, 0, 0, 0)
    returning id into v_item;
    v_usado := round(coalesce(ag_preco(ag.barbeiro_id, bd.servico_id), 0), 2);
  end if;
  update ag_app_brindes set status = 'usado', agendamento_id = ag.id, item_id = v_item,
         item_da_comanda = v_na_comanda and v_item is not null, usado_em = now(), usado_valor = v_usado
   where id = bd.id;
  return r || jsonb_build_object('brinde', true, 'brinde_valor', v_usado, 'brinde_texto', bd.texto);
end; $$;

-- a comanda deixou de estar finalizada (desfazer, cancelar e virar crédito) ou foi apagada: o brinde volta
create or replace function ag_app_brinde_tg() returns trigger
language plpgsql security definer set search_path = public as $$
declare x record;
begin
  for x in select id, item_id, item_da_comanda, usado_valor from ag_app_brindes
            where agendamento_id = old.id and status = 'usado' for update loop
    if tg_op = 'UPDATE' and x.item_id is not null then
      if x.item_da_comanda then
        -- a linha já estava na comanda: volta ao preço e ao nome de antes
        update ag_agendamento_servicos
           set preco = coalesce(x.usado_valor, preco), nome = regexp_replace(nome, ' \(brinde do app\)$', '')
         where id = x.item_id and agendamento_id = old.id;
      else
        delete from ag_agendamento_servicos where id = x.item_id and agendamento_id = old.id;
      end if;
    end if;
    update ag_app_brindes set status = 'disponivel', agendamento_id = null, item_id = null, item_da_comanda = false,
           usado_em = null, usado_valor = null
     where id = x.id;
  end loop;
  if tg_op = 'DELETE' then return old; end if;
  return null;
end; $$;
drop trigger if exists ag_app_brinde_volta on ag_agendamentos;
create trigger ag_app_brinde_volta after update of status on ag_agendamentos
  for each row when (old.status = 'concluido' and new.status is distinct from 'concluido')
  execute function ag_app_brinde_tg();
drop trigger if exists ag_app_brinde_apaga on ag_agendamentos;
create trigger ag_app_brinde_apaga before delete on ag_agendamentos
  for each row when (old.status = 'concluido')
  execute function ag_app_brinde_tg();

-- ---------------------------------------------------------------- funções que já existiam (cópia com o trecho novo)
-- o que o site precisa saber do app. 035: chaves novas "oferta" (o brinde que está valendo, para quem
-- ainda não ganhou) e "grande" (convite grande depois de marcar) (base: 034_app_cliente.sql)
create or replace function ag_app_estado(p_barbearia uuid, p_token text default null, p_endpoint text default null)
returns json language plpgsql security definer set search_path = public as $$
declare c ag_app_config; g ag_config; s ag_cli_sessoes; i ag_app_inscricoes; v_pub text; v_pode boolean := false;
        v_ep text := btrim(coalesce(p_endpoint, '')); v_outro boolean := false;
begin
  select * into g from ag_config where barbearia_id = p_barbearia;
  if g.barbearia_id is null then return json_build_object('ok', false, 'motivo', 'barbearia'); end if;
  select * into c from ag_app_config where barbearia_id = p_barbearia;
  if coalesce(g.cliente_area, false) and p_token is not null then s := ag_cli_sessao(p_barbearia, p_token); end if;
  if s.id is not null then v_pode := ag_app_libera(p_barbearia, s.chave); end if;
  if ag_push_endpoint_ok(v_ep) then
    select * into i from ag_app_inscricoes where endpoint = v_ep and barbearia_id = p_barbearia and ativo;
    if i.id is not null and i.visto_em < now() - interval '1 hour' then
      update ag_app_inscricoes set visto_em = now() where id = i.id;
    end if;
    if i.id is not null and s.id is not null then
      if i.chave <> s.chave then
        -- outro número entrou neste celular: para esta pessoa, ainda não está ligado (os avisos são do outro número)
        v_outro := true; i := null;
      elsif i.sessao_id is distinct from s.id then
        -- o mesmo número com um login novo (o link do WhatsApp abre um): a linha passa para este login. Assim a
        -- reinscrição que o site refaz sozinho guarda as escolhas, e "Sair deste aparelho" desliga este celular.
        update ag_app_inscricoes set sessao_id = s.id where id = i.id;
      end if;
    end if;
  end if;
  if v_pode then select vapid_publica into v_pub from ag_push_sistema where id = 1; end if;
  return json_build_object('ok', true,
    'instalar', coalesce(c.convite_instalar, true),
    'ligado', coalesce(c.modo, 'desligado') = 'todos' or v_pode,
    'pode', v_pode and v_pub is not null,
    'publica', v_pub,
    'inscrito', i.id is not null,
    'outro', v_outro,
    'avisos', coalesce(i.avisos, true),
    'promo', coalesce(i.promo, false),
    -- 035: o brinde de quem instala (só aparece para quem pode usar o app e ainda não ganhou)
    'oferta', case when (coalesce(c.modo, 'desligado') = 'todos' or v_pode)
                        and not exists(select 1 from ag_app_brindes x
                                        where x.barbearia_id = p_barbearia and x.chave = s.chave)
                   then ag_app_oferta(p_barbearia)->>'texto' end,
    -- este número tem um brinde guardado (o site busca os detalhes em ag_app_brinde)
    'brinde', s.id is not null and exists(select 1 from ag_app_brindes x
                 where x.barbearia_id = p_barbearia and x.chave = s.chave and x.status = 'disponivel'
                   and x.expira_em >= ag_hoje()),
    'grande', coalesce(c.convite_grande, true));
end; $$;

-- permissões das ações novas. 035: brinde do app e cartaz (Configurações), marcas da agenda (todos: a
-- função entrega só o que a pessoa vê) e finalizar com o brinde (como finalizar) (base: 034_app_cliente.sql)
create or replace function ag_adm_permite_extra(b uuid, u jsonb, p_acao text, d jsonb) returns boolean
language plpgsql stable set search_path = public as $$
declare v_barb uuid := ag_uuid(u->>'barbeiro_id');
        v_todos boolean := coalesce(ag_pode(u, 'agenda_todos'), false);
        v_alvo uuid; v_achou boolean := false;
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
  -- 025: mensagem na fila da comanda, telefones do plano, vagas a mais, crédito e comandas a receber
  if p_acao = 'wa_ag_cancelar' then
    if not coalesce(ag_pode(u, 'agendar') or ag_pode(u, 'remarcar') or ag_pode(u, 'finalizar') or ag_pode(u, 'config'), false) then
      return false; end if;
    select a.barbeiro_id, true into v_alvo, v_achou from ag_agendamentos a
     where a.barbearia_id = b and a.id = ag_uuid(d->>'agendamento_id');
    if not v_achou then return true; end if;            -- a própria ação responde
    return v_todos or coalesce(v_alvo = v_barb, false);
  end if;
  if p_acao = 'assinante_fones_salvar' then return coalesce(ag_pode(u, 'clube'), false); end if;
  if p_acao = 'vagas' then
    if not coalesce(ag_pode(u, 'bloquear') or ag_pode(u, 'agendar') or v_todos, false) then return false; end if;
    return v_todos or coalesce(ag_uuid(d->>'barbeiro_id') = v_barb, false);
  end if;
  if p_acao in ('vaga_salvar', 'vaga_apagar') then
    if not coalesce(ag_pode(u, 'bloquear'), false) then return false; end if;
    if ag_uuid(d->>'id') is not null then
      select x.barbeiro_id, true into v_alvo, v_achou from ag_vagas x
       where x.barbearia_id = b and x.id = ag_uuid(d->>'id');
      if not v_achou then return true; end if;
    else
      v_alvo := ag_uuid(d->>'barbeiro_id');
    end if;
    return v_todos or coalesce(v_alvo = v_barb, false);
  end if;
  if p_acao = 'creditos' then return coalesce(ag_pode(u, 'caixa') or ag_pode(u, 'clientes'), false); end if;
  -- 027: ordem dos serviços (como editar um serviço: Configurações)
  if p_acao = 'servicos_ordem' then return coalesce(ag_pode(u, 'config'), false); end if;
  -- 030: foto do serviço (como editar um serviço: Configurações)
  if p_acao in ('servico_foto_salvar', 'servico_foto_apagar') then return coalesce(ag_pode(u, 'config'), false); end if;
  -- 028: mensagens do clube (ler: clube ou Configurações; mudar: Configurações; cartão recusado: clube)
  if p_acao = 'clube_msgs' then return coalesce(ag_pode(u, 'clube') or ag_pode(u, 'config'), false); end if;
  if p_acao = 'clube_msgs_salvar' then return coalesce(ag_pode(u, 'config'), false); end if;
  if p_acao = 'clube_aviso' then return coalesce(ag_pode(u, 'clube'), false); end if;
  -- 029: promoções (ler: todos do painel, porque o preço da promoção aparece ao agendar; mudar: Configurações)
  if p_acao = 'promos' then return true; end if;
  if p_acao in ('promo_salvar', 'promo_apagar') then return coalesce(ag_pode(u, 'config'), false); end if;
  if p_acao in ('credito_reembolsar', 'credito_anular') then return coalesce(ag_pode(u, 'caixa'), false); end if;
  if p_acao = 'receber_lista' then
    if not coalesce(ag_pode(u, 'finalizar') or ag_pode(u, 'caixa'), false) then return false; end if;
    return v_todos or coalesce(ag_pode(u, 'caixa'), false) or coalesce(ag_uuid(d->>'barbeiro_id') = v_barb, false);
  end if;
  if p_acao in ('receber_baixa', 'receber_enviar') then
    if not coalesce(ag_pode(u, 'finalizar') or ag_pode(u, 'caixa'), false) then return false; end if;
    select a.barbeiro_id, true into v_alvo, v_achou from ag_agendamentos a
     where a.barbearia_id = b and a.id = ag_uuid(d->>'id');
    if not v_achou then return true; end if;
    return v_todos or coalesce(ag_pode(u, 'caixa'), false) or coalesce(v_alvo = v_barb, false);
  end if;
  -- 031: histórico importado do Agenda Serviço (ler: Relatórios, os números da casa; apagar um mês: só o dono)
  if p_acao in ('imp_meses', 'imp_mes', 'imp_busca') then return coalesce(ag_pode(u, 'relatorios'), false); end if;
  if p_acao = 'imp_apagar' then return false; end if;
  -- 032: as comandas do mês importado (ler: Relatórios; levar para a agenda e tirar: só o dono)
  if p_acao = 'imp_comandas' then return coalesce(ag_pode(u, 'relatorios'), false); end if;
  if p_acao in ('imp_agenda', 'imp_agenda_tirar') then return false; end if;
  -- 034: app do cliente (ver e mudar os ajustes: Configurações; mandar aviso para os clientes: só o dono)
  if p_acao in ('app', 'app_salvar') then return coalesce(ag_pode(u, 'config'), false); end if;
  if p_acao in ('app_previa', 'app_enviar') then return false; end if;
  -- 035: incentivos do app
  if p_acao in ('app_brinde', 'app_brinde_salvar') then return coalesce(ag_pode(u, 'config'), false); end if;
  if p_acao = 'app_marcas' then return true; end if;
  if p_acao = 'finalizar_brinde' then
    if not coalesce(ag_pode(u, 'finalizar'), false) then return false; end if;
    select a.barbeiro_id, true into v_alvo, v_achou from ag_agendamentos a
     where a.barbearia_id = b and a.id = ag_uuid(d->>'id');
    if not coalesce(v_achou, false) then return true; end if;   -- a própria ação responde
    return v_todos or coalesce(v_alvo = v_barb, false);
  end if;
  return false;
end; $$;

-- rotas das ações novas. 035: app_brinde, app_brinde_salvar, app_marcas e finalizar_brinde (base: 034_app_cliente.sql)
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
    when 'wa_ag_cancelar'         then return ag_x_wa_ag_cancelar(b, d);
    when 'assinante_fones_salvar' then return ag_x_assinante_fones_salvar(b, d);
    when 'vagas'                  then return ag_x_vagas(b, d);
    when 'vaga_salvar'            then return ag_x_vaga_salvar(b, d);
    when 'vaga_apagar'            then return ag_x_vaga_apagar(b, d);
    when 'creditos'               then return ag_x_creditos(b, d);
    when 'credito_reembolsar'     then return ag_x_credito_reembolsar(b, d);
    when 'credito_anular'         then return ag_x_credito_anular(b, d);
    when 'receber_lista'          then return ag_x_receber_lista(b, d);
    when 'receber_baixa'          then return ag_x_receber_baixa(b, d);
    when 'receber_enviar'         then return ag_x_receber_enviar(b, d);
    when 'servicos_ordem'         then return ag_x_servicos_ordem(b, d);
    when 'clube_msgs'             then return ag_x_clube_msgs(b, d);
    when 'clube_msgs_salvar'      then return ag_x_clube_msgs_salvar(b, d);
    when 'clube_aviso'            then return ag_x_clube_aviso(b, d);
    when 'promos'                 then return ag_x_promos(b, d);
    when 'promo_salvar'           then return ag_x_promo_salvar(b, d);
    when 'promo_apagar'           then return ag_x_promo_apagar(b, d);
    when 'servico_foto_salvar'    then return ag_x_servico_foto_salvar(b, d);
    when 'servico_foto_apagar'    then return ag_x_servico_foto_apagar(b, d);
    when 'imp_meses'              then return ag_x_imp_meses(b, d);
    when 'imp_mes'                then return ag_x_imp_mes(b, d);
    when 'imp_busca'              then return ag_x_imp_busca(b, d);
    when 'imp_apagar'             then return ag_x_imp_apagar(b, d);
    when 'imp_comandas'           then return ag_x_imp_comandas(b, d);
    when 'imp_agenda'             then return ag_x_imp_agenda(b, d);
    when 'imp_agenda_tirar'       then return ag_x_imp_agenda_tirar(b, d);
    when 'app'                    then return ag_x_app(b, d);
    when 'app_salvar'             then return ag_x_app_salvar(b, d);
    when 'app_previa'             then return ag_x_app_previa(b, d);
    when 'app_enviar'             then return ag_x_app_enviar(b, d);
    when 'app_brinde'             then return ag_x_app_brinde(b, d);
    when 'app_brinde_salvar'      then return ag_x_app_brinde_salvar(b, d);
    when 'app_marcas'             then return ag_x_app_marcas(b, d);
    when 'finalizar_brinde'       then return ag_x_finalizar_brinde(b, d);
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

-- ---------------------------------------------------------------- permissões
-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
revoke all on function
  ag_app_oferta(uuid), ag_app_instalado(uuid, text), ag_app_brinde_json(ag_app_brindes),
  ag_app_brinde(uuid, text, text, boolean), ag_x_app_brinde(uuid, jsonb), ag_x_app_brinde_salvar(uuid, jsonb),
  ag_x_app_marcas(uuid, jsonb), ag_x_finalizar_brinde(uuid, jsonb), ag_app_brinde_tg(),
  ag_app_estado(uuid, text, text), ag_adm_exec_extra(uuid, text, jsonb), ag_adm_permite_extra(uuid, jsonb, text, jsonb)
  from public, anon, authenticated;
-- o site chama estas (a do brinde confere o login de Meus horários)
grant execute on function ag_app_estado(uuid, text, text), ag_app_brinde(uuid, text, text, boolean)
  to anon, authenticated;
