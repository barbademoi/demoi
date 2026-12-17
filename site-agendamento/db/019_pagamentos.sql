-- ============================================================================
-- 019: pagamentos online pela InfinitePay (checkout integrado: Pix e cartão).
--
-- Quem paga online:
--   · cliente que marcou e quer deixar pago: link na comanda do painel ou, se
--     ligado, "Quer deixar pago?" no site logo depois de marcar;
--   · assinante do clube com cobrança manual: mensalidade vencida ou vencendo
--     em até 7 dias (link na cobrança do painel, no site depois de digitar o
--     WhatsApp e no link das mensagens de cobrança do WhatsApp);
--   · quem assina o clube pelo site (se ligado): vira assinante quando paga.
-- A função ag-pagamento (Supabase) fala com a InfinitePay: cria o link e confere
-- cada pagamento no /payment_check antes de valer (o aviso da InfinitePay não é
-- assinado). O valor sai sempre do banco, nunca do site ou do painel.
-- Pagamento conferido: pagamento lançado na comanda (forma "InfinitePay Pix" ou
-- "InfinitePay Cartão", criada na primeira vez), baixa nas cobranças do clube ou
-- assinante novo com a 1ª mensalidade paga; e um aviso no painel.
-- O dinheiro cai na conta da InfiniteTag que o dono digitar no painel.
--
-- Ações novas do painel (pag_*) ficam em ag_adm_exec_extra / ag_adm_permite_extra;
-- daqui pra frente, ação nova entra nessas duas (não precisa recriar as grandes).
--
-- Só mexe nas tabelas e funções ag_* do sistema novo. Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- configuração
create table if not exists ag_pag_config(
  barbearia_id  uuid primary key,
  infinitetag   text,                                    -- sem o $; o dinheiro cai na conta dessa tag
  ativo         boolean not null default false,
  ao_marcar     boolean not null default false,          -- site: "Quer deixar pago?" depois de marcar
  atraso_online boolean not null default true,           -- assinante (cobrança manual) paga a mensalidade pelo site
  venda_site    boolean not null default false,          -- site: vender assinatura do clube
  site_url      text not null default 'https://demoi-agendamento.vercel.app/',  -- para onde o cliente volta depois de pagar
  testado_em    timestamptz,
  teste_ok      boolean,
  teste_erro    text,
  atualizado_em timestamptz not null default now()
);
alter table ag_pag_config enable row level security;
revoke all on table ag_pag_config from public, anon, authenticated;

-- ---------------------------------------------------------------- cada link de pagamento
create table if not exists ag_checkouts(
  id               uuid primary key default gen_random_uuid(),   -- vai para a InfinitePay como order_nsu
  barbearia_id     uuid not null,
  tipo             text not null,                -- agendamento | cobranca | assinatura | teste
  handle           text not null,                -- InfiniteTag usada (a conferência usa a mesma)
  agendamento_id   uuid references ag_agendamentos(id) on delete set null,
  cliente_chave    text,                         -- DDD + 8 últimos dígitos
  cliente_nome     text,
  cliente_telefone text,
  itens            jsonb not null default '[]'::jsonb,   -- cobranca: mensalidades/cobranças pagas juntas
  plano_id         uuid,                         -- assinatura
  descricao        text not null,
  valor            numeric(10,2) not null,
  status           text not null default 'criando',      -- criando | aberto | pago | pago_menor | erro | cancelado
  link_url         text,
  slug             text,
  transaction_nsu  text,
  metodo           text,
  parcelas         int,
  pago_valor       numeric(10,2),
  recibo_url       text,
  pago_em          timestamptz,
  origem           text not null default 'painel',       -- painel | site
  criado_por       text,
  erro             text,
  efeito           jsonb,                        -- o que foi feito quando o pagamento foi conferido
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  constraint ag_chk_tipo   check (tipo in ('agendamento','cobranca','assinatura','teste')),
  constraint ag_chk_status check (status in ('criando','aberto','pago','pago_menor','erro','cancelado')),
  constraint ag_chk_valor  check (valor >= 1)
);
create index if not exists ag_chk_b  on ag_checkouts(barbearia_id, criado_em desc);
create index if not exists ag_chk_ag on ag_checkouts(agendamento_id) where agendamento_id is not null;
create index if not exists ag_chk_cli on ag_checkouts(barbearia_id, cliente_chave, criado_em desc);
create unique index if not exists ag_chk_tnsu on ag_checkouts(transaction_nsu) where transaction_nsu is not null;
alter table ag_checkouts enable row level security;
revoke all on table ag_checkouts from public, anon, authenticated;

-- pagamento online lançado na comanda (continua lá quando a comanda é desfeita)
alter table ag_pagamentos add column if not exists checkout_id uuid;
create index if not exists ag_pag_chk on ag_pagamentos(checkout_id) where checkout_id is not null;

-- ---------------------------------------------------------------- ajudantes
create or replace function ag_uuid(t text) returns uuid
language plpgsql immutable set search_path = public as $$
begin
  if t is null or t !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return null; end if;
  return t::uuid;
end; $$;

create or replace function ag_int(t text) returns int
language sql immutable set search_path = public as $$
  select case when t ~ '^-?[0-9]{1,9}$' then t::int end $$;

-- InfiniteTag sem o $ e sem espaços (letras, números, ponto, _ e -)
create or replace function ag_pag_tag(v text) returns text
language sql immutable set search_path = public as $$
  select case when x ~ '^[a-z0-9][a-z0-9._-]{1,59}$' then x end
    from (select lower(regexp_replace(btrim(coalesce(v, '')), '^[$]', '')) x) t $$;

-- "pix" -> Pix · "credit_card" com 3 parcelas -> Cartão 3x
create or replace function ag_pag_metodo(m text, p int) returns text
language sql immutable set search_path = public as $$
  select case when coalesce(m, '') = '' then 'InfinitePay'
              when m = 'pix' then 'Pix'
              when m ~* 'card|cartao|credit' then
                case when coalesce(p, 1) > 1 then 'Cartão ' || p || 'x' else 'Cartão' end
              else left(m, 30) end $$;

-- pagamento online ligado e com InfiniteTag?
create or replace function ag_pag_on(b uuid) returns boolean
language sql stable set search_path = public as $$
  select coalesce((select c.ativo and ag_pag_tag(c.infinitetag) is not null
                     from ag_pag_config c where c.barbearia_id = b), false) $$;

-- o assinante paga a mensalidade online? (ligado, opção ligada e cobrança manual, não pelo Agenda Serviço)
create or replace function ag_pag_clube_on(b uuid, p_chave text) returns boolean
language sql stable set search_path = public as $$
  select ag_pag_on(b)
     and coalesce((select c.atraso_online from ag_pag_config c where c.barbearia_id = b), false)
     and exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = p_chave
                  and not s.excluido and s.cobranca = 'manual') $$;

-- cobranças do assinante que dá para pagar online agora: as vencidas e as que vencem nos próximos
-- 7 dias (ou nos dias do aviso de cobrança do WhatsApp, se for mais)
create or replace function ag_pag_itens(b uuid, p_chave text) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'competencia', x.competencia, 'vencimento', x.vencimento, 'valor', x.valor,
           'descricao', coalesce(x.descricao, case when x.tipo = 'mensalidade'
                                                   then 'Mensalidade ' || to_char(x.competencia, 'MM/YYYY')
                                                   else 'Cobrança avulsa' end))
           order by x.vencimento, x.competencia), '[]'::jsonb)
    from ag_cob_ciclos(b, ag_hoje() - 400,
                       ag_hoje() + greatest(7, coalesce((select w.cobranca_antes from ag_wa_config w
                                                          where w.barbearia_id = b), 0)), p_chave) x
   where x.valor > 0 and x.status in ('vencida', 'aberta') $$;

-- forma de pagamento "InfinitePay Pix" / "InfinitePay Cartão" (criada na 1ª vez; o dono ajusta a taxa)
create or replace function ag_pag_forma(b uuid, p_metodo text) returns ag_formas_pagamento
language plpgsql set search_path = public as $$
declare v_nome text := case when p_metodo = 'pix' then 'InfinitePay Pix' else 'InfinitePay Cartão' end;
        f ag_formas_pagamento;
begin
  perform pg_advisory_xact_lock(hashtext('ag_pag_forma' || b::text));
  select * into f from ag_formas_pagamento
   where barbearia_id = b and lower(btrim(nome)) = lower(v_nome)
   order by ativo desc limit 1;
  if f.id is null then
    insert into ag_formas_pagamento(barbearia_id, nome, taxa_pct, ativo, ordem)
    values (b, v_nome, 0, true, 90) returning * into f;
  end if;
  return f;
end; $$;

-- o que o site mostra de um pagamento (sem telefone)
create or replace function ag_pag_resumo(k ag_checkouts) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'id', k.id, 'tipo', k.tipo, 'status', k.status, 'descricao', k.descricao, 'valor', k.valor,
    'pago_valor', k.pago_valor,
    'metodo', case when k.metodo is not null then ag_pag_metodo(k.metodo, k.parcelas) end,
    'primeiro_nome', nullif(split_part(btrim(coalesce(k.cliente_nome, '')), ' ', 1), ''),
    'plano', (select p.nome from ag_planos p where p.id = k.plano_id),
    'agendamento', (select jsonb_build_object('data', a.data, 'inicio', to_char(a.inicio, 'HH24:MI'),
                                              'barbeiro', ag_n_barb(a.barbeiro_id))
                      from ag_agendamentos a where a.id = k.agendamento_id)) $$;

-- o que o painel mostra de um pagamento
create or replace function ag_pag_item(k ag_checkouts) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'id', k.id, 'tipo', k.tipo, 'status', k.status, 'origem', k.origem, 'criado_por', k.criado_por,
    'descricao', k.descricao, 'valor', k.valor, 'pago_valor', k.pago_valor,
    'metodo', case when k.metodo is not null then ag_pag_metodo(k.metodo, k.parcelas) end,
    'cliente_nome', k.cliente_nome, 'cliente_telefone', k.cliente_telefone,
    'agendamento_id', k.agendamento_id, 'cliente_chave', k.cliente_chave,
    'link_url', case when k.status = 'aberto' then k.link_url end,
    'recibo_url', k.recibo_url, 'erro', k.erro, 'efeito', k.efeito,
    'criado_em', to_char(k.criado_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI'),
    'pago_em', to_char(k.pago_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI')) $$;

-- ---------------------------------------------------------------- 1) preparar o link (só a função ag-pagamento chama)
-- p_pin vazio = site (regras do site); senão a senha do painel ou o acesso da equipe.
-- Devolve o link aberto igual (últimas 12 horas) ou grava um pedido novo para a função
-- pedir o link à InfinitePay.
create or replace function ag_pag_preparar(p_barbearia uuid, p_pin text, p_dados jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c ag_pag_config; v_tag text; u jsonb; v_site boolean := coalesce(p_pin, '') = '';
  d jsonb := coalesce(p_dados, '{}'::jsonb); v_tipo text := coalesce(p_dados->>'tipo', '');
  ag ag_agendamentos; s ag_assinantes; p ag_planos;
  v_valor numeric(10,2); v_desc text; v_nome text; v_tel text; v_chave text;
  v_itens jsonb := '[]'::jsonb; v_ag uuid; v_plano uuid; r ag_checkouts; v_n int; v_id uuid; v_quem text;
  v_x jsonb; v_pl text;
begin
  if p_barbearia is null then return jsonb_build_object('ok', false, 'motivo', 'dados'); end if;
  select * into c from ag_pag_config where barbearia_id = p_barbearia;
  v_tag := ag_pag_tag(c.infinitetag);
  if v_tag is null or (not coalesce(c.ativo, false) and v_tipo <> 'teste') then
    return jsonb_build_object('ok', false, 'motivo', 'pag_off'); end if;
  if not v_site then
    u := ag_eu(p_barbearia, p_pin);
    if u is null then return jsonb_build_object('ok', false, 'motivo', 'senha'); end if;
    v_quem := left(u->>'nome', 60);
  end if;

  if v_tipo = 'teste' then
    if v_site or not ag_pode(u, 'config') then return jsonb_build_object('ok', false, 'motivo', 'permissao'); end if;
    v_valor := 1.00; v_desc := 'Teste de pagamento online';

  elsif v_tipo = 'agendamento' then
    select * into ag from ag_agendamentos
     where barbearia_id = p_barbearia and id = ag_uuid(d->>'agendamento_id');
    if ag.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
    if v_site then
      if not coalesce(c.ao_marcar, false) then return jsonb_build_object('ok', false, 'motivo', 'pag_off'); end if;
      if ag.cliente_chave is distinct from ag_chave(d->>'telefone') then
        return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
      if ag.data < ag_hoje() then return jsonb_build_object('ok', false, 'motivo', 'status'); end if;
    else
      if not (ag_pode(u, 'agendar') or ag_pode(u, 'finalizar'))
         or not (ag_pode(u, 'agenda_todos') or ag.barbeiro_id = ag_uuid(u->>'barbeiro_id')) then
        return jsonb_build_object('ok', false, 'motivo', 'permissao'); end if;
    end if;
    if ag.status <> 'confirmado' then return jsonb_build_object('ok', false, 'motivo', 'status'); end if;
    select coalesce(sum(i.preco), 0) into v_valor from ag_agendamento_servicos i
     where i.agendamento_id = ag.id and not i.is_clube;
    v_valor := v_valor - coalesce((select sum(x.valor) from ag_pagamentos x
                                    where x.agendamento_id = ag.id and x.checkout_id is not null), 0);
    v_desc := left(coalesce(ag_n_servicos(ag.id), 'Atendimento'), 110) || ' · '
              || to_char(ag.data, 'DD/MM') || ' às ' || to_char(ag.inicio, 'HH24:MI');
    v_nome := ag.cliente_nome; v_tel := ag.cliente_telefone; v_chave := ag.cliente_chave; v_ag := ag.id;

  elsif v_tipo = 'cobranca' then
    v_chave := case when v_site then ag_chave(d->>'telefone')
                    else coalesce(nullif(d->>'chave', ''),
                                  (select x.assinante_chave from ag_cobrancas x
                                    where x.barbearia_id = p_barbearia and x.id = ag_uuid(d->>'id')),
                                  ag_chave(d->>'telefone')) end;
    select * into s from ag_assinantes
     where barbearia_id = p_barbearia and telefone_chave = v_chave and not excluido;
    if s.id is null then return jsonb_build_object('ok', false, 'motivo', 'assinante'); end if;
    if v_site then
      if not coalesce(c.atraso_online, false) then return jsonb_build_object('ok', false, 'motivo', 'pag_off'); end if;
      if s.cobranca <> 'manual' then return jsonb_build_object('ok', false, 'motivo', 'cobranca_externa'); end if;
      v_itens := ag_pag_itens(p_barbearia, v_chave);
    else
      if not ag_pode(u, 'clube') then return jsonb_build_object('ok', false, 'motivo', 'permissao'); end if;
      -- uma cobrança: pelo id (gravada) ou pelo mês (calculada pelo contrato)
      select jsonb_build_object('id', x.id, 'competencia', x.competencia, 'vencimento', x.vencimento, 'valor', x.valor,
               'descricao', coalesce(x.descricao, case when x.tipo = 'mensalidade'
                                                       then 'Mensalidade ' || to_char(x.competencia, 'MM/YYYY')
                                                       else 'Cobrança avulsa' end),
               'status', x.status)
        into v_x
        from ag_cob_ciclos(p_barbearia, ag_hoje() - 800, ag_hoje() + 400, v_chave) x
       where (ag_uuid(d->>'id') is not null and x.id = ag_uuid(d->>'id'))
          or (ag_uuid(d->>'id') is null and x.tipo = 'mensalidade'
              and x.competencia = ag_mes(ag_cob_data(d->>'competencia')))
       order by x.id nulls last
       limit 1;
      if v_x is null then return jsonb_build_object('ok', false, 'motivo', 'cobranca'); end if;
      if v_x->>'status' = 'externa' then return jsonb_build_object('ok', false, 'motivo', 'cobranca_externa'); end if;
      if v_x->>'status' = 'paga' then return jsonb_build_object('ok', false, 'motivo', 'ja_paga'); end if;
      if v_x->>'status' not in ('aberta', 'vencida') then
        return jsonb_build_object('ok', false, 'motivo', 'cobranca_cancelada'); end if;
      v_itens := jsonb_build_array(v_x - 'status');
    end if;
    if jsonb_array_length(v_itens) = 0 then return jsonb_build_object('ok', false, 'motivo', 'sem_cobranca'); end if;
    select sum((e->>'valor')::numeric) into v_valor from jsonb_array_elements(v_itens) e;
    v_pl := coalesce((select pl.nome from ag_planos pl where pl.id = s.plano_id), s.plano, 'Clube');
    v_desc := case when jsonb_array_length(v_itens) = 1 then v_itens->0->>'descricao'
                   else jsonb_array_length(v_itens) || ' mensalidades' end || ' · ' || left(v_pl, 60);
    v_nome := s.nome; v_tel := s.telefone;

  elsif v_tipo = 'assinatura' then
    if v_site and not coalesce(c.venda_site, false) then return jsonb_build_object('ok', false, 'motivo', 'pag_off'); end if;
    if not v_site and not ag_pode(u, 'clube') then return jsonb_build_object('ok', false, 'motivo', 'permissao'); end if;
    select * into p from ag_planos where barbearia_id = p_barbearia and id = ag_uuid(d->>'plano_id') and ativo;
    if p.id is null or (v_site and p.visivel <> 'todos') then return jsonb_build_object('ok', false, 'motivo', 'plano'); end if;
    v_nome := left(btrim(regexp_replace(coalesce(d->>'nome', ''), '\s+', ' ', 'g')), 80);
    if length(v_nome) < 2 then return jsonb_build_object('ok', false, 'motivo', 'nome'); end if;
    v_tel := left(btrim(coalesce(d->>'telefone', '')), 30); v_chave := ag_chave(v_tel);
    if length(v_chave) < 10 then return jsonb_build_object('ok', false, 'motivo', 'telefone_invalido'); end if;
    if exists(select 1 from ag_assinantes where barbearia_id = p_barbearia and telefone_chave = v_chave
               and not excluido and status in ('ativo', 'inadimplente', 'pausado')) then
      return jsonb_build_object('ok', false, 'motivo', 'ja_assinante'); end if;
    v_valor := p.preco; v_desc := 'Assinatura ' || left(p.nome, 80) || ' · 1º mês'; v_plano := p.id;

  else
    return jsonb_build_object('ok', false, 'motivo', 'dados');
  end if;

  if v_valor is null or v_valor < 1 then return jsonb_build_object('ok', false, 'motivo', 'valor'); end if;

  -- link aberto igual, das últimas 12 horas: usa o mesmo
  if v_tipo <> 'teste' then
    select * into r from ag_checkouts k
     where k.barbearia_id = p_barbearia and k.tipo = v_tipo and k.status = 'aberto' and k.link_url is not null
       and k.criado_em > now() - interval '12 hours' and k.valor = v_valor and k.handle = v_tag
       and k.agendamento_id is not distinct from v_ag and k.plano_id is not distinct from v_plano
       and k.cliente_chave is not distinct from v_chave and k.itens = v_itens
     order by k.criado_em desc limit 1;
    if r.id is not null then
      if v_tipo = 'assinatura' and r.cliente_nome is distinct from v_nome then
        update ag_checkouts set cliente_nome = v_nome, cliente_telefone = v_tel, atualizado_em = now() where id = r.id;
      end if;
      return jsonb_build_object('ok', true, 'id', r.id, 'url', r.link_url, 'reuso', true,
                                'valor', r.valor, 'descricao', r.descricao);
    end if;
  end if;

  -- limites (cada link novo é um pedido à InfinitePay)
  select count(*) into v_n from ag_checkouts
   where barbearia_id = p_barbearia and origem = case when v_site then 'site' else 'painel' end
     and criado_em > now() - interval '1 hour';
  if v_n >= (case when v_site then 40 else 120 end) then return jsonb_build_object('ok', false, 'motivo', 'limite'); end if;
  if v_site then
    select count(*) into v_n from ag_checkouts
     where barbearia_id = p_barbearia and origem = 'site' and cliente_chave = v_chave
       and criado_em > now() - interval '1 hour';
    if v_n >= 6 then return jsonb_build_object('ok', false, 'motivo', 'limite'); end if;
  end if;

  insert into ag_checkouts(barbearia_id, tipo, handle, agendamento_id, cliente_chave, cliente_nome, cliente_telefone,
                           itens, plano_id, descricao, valor, status, origem, criado_por)
  values (p_barbearia, v_tipo, v_tag, v_ag, v_chave, left(v_nome, 80), left(v_tel, 30),
          v_itens, v_plano, left(v_desc, 140), v_valor, 'criando', case when v_site then 'site' else 'painel' end, v_quem)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'novo', true, 'id', v_id, 'handle', v_tag,
    'valor', v_valor, 'valor_centavos', round(v_valor * 100)::int, 'descricao', left(v_desc, 140),
    'cliente', jsonb_build_object('nome', left(v_nome, 80), 'telefone', left(v_tel, 30)),
    'redirect_url', coalesce(c.site_url, 'https://demoi-agendamento.vercel.app/'));
end; $$;

-- ---------------------------------------------------------------- 2) guardar o link (ou o erro) que a InfinitePay devolveu
create or replace function ag_pag_link_salvar(p_id uuid, p_url text, p_erro text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k ag_checkouts; v_url text := ag_link_ok(p_url);
begin
  select * into k from ag_checkouts where id = p_id for update;
  if k.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  if k.status <> 'criando' then return jsonb_build_object('ok', k.status = 'aberto', 'status', k.status); end if;
  if v_url is not null then
    update ag_checkouts set status = 'aberto', link_url = v_url, erro = null, atualizado_em = now() where id = k.id;
  else
    update ag_checkouts set status = 'erro', atualizado_em = now(),
           erro = left(coalesce(nullif(btrim(coalesce(p_erro, '')), ''), 'A InfinitePay não devolveu o link.'), 300)
     where id = k.id;
  end if;
  if k.tipo = 'teste' then
    update ag_pag_config set testado_em = now(), teste_ok = v_url is not null,
           teste_erro = case when v_url is null then left(coalesce(p_erro, ''), 300) end
     where barbearia_id = k.barbearia_id;
  end if;
  return jsonb_build_object('ok', v_url is not null, 'status', case when v_url is not null then 'aberto' else 'erro' end);
end; $$;

-- ---------------------------------------------------------------- 3) dados para conferir um pagamento
create or replace function ag_pag_dados(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('ok', true, 'id', k.id, 'handle', k.handle, 'status', k.status,
                                             'tipo', k.tipo, 'resumo', ag_pag_resumo(k))
                     from ag_checkouts k where k.id = p_id),
                  jsonb_build_object('ok', false, 'motivo', 'nao_encontrado')) $$;

-- ---------------------------------------------------------------- 4) pagamento conferido no /payment_check
-- p_dados: {pago, valor_centavos, pago_centavos, parcelas, metodo, transaction_nsu, slug, recibo_url}
-- Faz o efeito uma vez só. Pago a menos: não libera nada e avisa o dono.
create or replace function ag_pag_confirmar(p_id uuid, p_dados jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  k ag_checkouts; d jsonb := coalesce(p_dados, '{}'::jsonb);
  v_pago numeric(10,2); v_met text := left(nullif(btrim(coalesce(d->>'metodo', '')), ''), 30);
  v_parc int := ag_int(d->>'parcelas');
  v_tnsu text := left(nullif(btrim(coalesce(d->>'transaction_nsu', '')), ''), 100);
  v_slug text := left(nullif(btrim(coalesce(d->>'slug', '')), ''), 100);
  v_rec text := ag_link_ok(d->>'recibo_url');
  v_rot text; v_forma text; f ag_formas_pagamento; ag ag_agendamentos; s ag_assinantes;
  e jsonb; v_ef jsonb := '{}'::jsonb; v_ok int := 0; v_falhas jsonb := '[]'::jsonb; v_r jsonb; v_ch text;
  v_tit text; v_txt text; v_barb uuid; v_data date := ag_hoje(); v_quem text;
begin
  select * into k from ag_checkouts where id = p_id for update;
  if k.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  if k.status in ('pago', 'pago_menor') then
    return jsonb_build_object('ok', true, 'pago', true, 'ja', true, 'status', k.status, 'resumo', ag_pag_resumo(k));
  end if;
  if jsonb_typeof(d->'pago') is distinct from 'boolean' or not (d->>'pago')::boolean then
    return jsonb_build_object('ok', true, 'pago', false, 'status', k.status, 'resumo', ag_pag_resumo(k));
  end if;
  if v_tnsu is not null and exists(select 1 from ag_checkouts x where x.transaction_nsu = v_tnsu and x.id <> k.id) then
    return jsonb_build_object('ok', false, 'motivo', 'transacao');
  end if;
  v_pago := round(coalesce(ag_int(d->>'pago_centavos'), ag_int(d->>'valor_centavos'), 0)::numeric / 100, 2);
  v_rot := ag_pag_metodo(v_met, v_parc);
  v_forma := case when v_met = 'pix' then 'InfinitePay Pix' else 'InfinitePay Cartão' end;
  v_quem := coalesce(nullif(btrim(coalesce(k.cliente_nome, '')), ''), 'Cliente');

  if v_pago + 0.009 < k.valor then
    update ag_checkouts set status = 'pago_menor', pago_em = now(), pago_valor = v_pago, metodo = v_met,
           parcelas = v_parc, transaction_nsu = v_tnsu, slug = v_slug, recibo_url = v_rec, atualizado_em = now(),
           efeito = jsonb_build_object('aviso', 'valor_menor')
     where id = k.id returning * into k;
    perform ag_n_add(k.barbearia_id, 'pagamento', 'Pagamento online com valor menor', null,
      v_quem || ' · pagou ' || ag_wa_brl(v_pago) || ' de ' || ag_wa_brl(k.valor) || ' · ' || k.descricao
      || ' · confira na InfinitePay', null, null, ag_hoje(), k.id);
    return jsonb_build_object('ok', true, 'pago', true, 'status', 'pago_menor', 'resumo', ag_pag_resumo(k));
  end if;

  update ag_checkouts set status = 'pago', pago_em = now(), pago_valor = v_pago, metodo = v_met, parcelas = v_parc,
         transaction_nsu = v_tnsu, slug = v_slug, recibo_url = v_rec, atualizado_em = now()
   where id = k.id returning * into k;

  if k.tipo = 'agendamento' then
    select * into ag from ag_agendamentos where id = k.agendamento_id for update;
    if ag.id is null then
      v_ef := jsonb_build_object('aviso', 'agendamento_apagado');
    elsif ag.status <> 'confirmado' then
      v_ef := jsonb_build_object('aviso', 'agendamento_' || ag.status, 'agendamento_id', ag.id);
    else
      f := ag_pag_forma(k.barbearia_id, v_met);
      insert into ag_pagamentos(barbearia_id, agendamento_id, data, forma_id, forma_nome, valor, taxa_pct, taxa_valor, checkout_id)
      values (k.barbearia_id, ag.id, ag.data, f.id, f.nome, k.valor, f.taxa_pct,
              round(k.valor * f.taxa_pct / 100, 2), k.id);
      v_ef := jsonb_build_object('agendamento_id', ag.id, 'forma', f.nome);
    end if;
    if ag.id is not null then v_barb := ag.barbeiro_id; v_data := ag.data; end if;
    v_tit := case when v_ef ? 'aviso' then 'Pagamento online para conferir' else 'Pagamento online recebido' end;
    v_txt := v_quem || ' · ' || ag_wa_brl(k.valor) || ' (' || v_rot || ')'
             || case when ag.id is not null then ' · horário de ' || ag_n_dia(ag.data) || ' às '
                       || to_char(ag.inicio, 'HH24:MI') || ' com ' || coalesce(ag_n_barb(ag.barbeiro_id), '') else '' end
             || case v_ef->>'aviso' when 'agendamento_cancelado' then ' · o horário estava cancelado'
                                    when 'agendamento_concluido' then ' · a comanda já estava finalizada'
                                    when 'agendamento_nao_compareceu' then ' · o horário estava como falta'
                                    when 'agendamento_apagado' then ' · o horário não existe mais'
                                    else '' end;

  elsif k.tipo = 'cobranca' then
    for e in select value from jsonb_array_elements(k.itens) loop
      begin
        if ag_uuid(e->>'id') is not null then
          v_r := ag_x_cobranca_pagar(k.barbearia_id, jsonb_build_object('id', e->>'id', 'data', ag_hoje(), 'forma_nome', v_forma));
        else
          v_r := ag_x_cobranca_pagar(k.barbearia_id, jsonb_build_object('chave', k.cliente_chave, 'competencia', e->>'competencia',
                                                                         'data', ag_hoje(), 'forma_nome', v_forma));
        end if;
        if coalesce((v_r->>'ok')::boolean, false) then v_ok := v_ok + 1;
        else v_falhas := v_falhas || jsonb_build_object('descricao', e->>'descricao', 'motivo', v_r->>'motivo'); end if;
      exception when others then
        v_falhas := v_falhas || jsonb_build_object('descricao', e->>'descricao',
                      'motivo', case when sqlerrm like 'motivo:%' then substr(sqlerrm, 8) else 'erro' end);
      end;
    end loop;
    -- contrato marcado inadimplente e nada mais vencido: volta a ativo
    if not exists(select 1 from ag_cob_ciclos(k.barbearia_id, ag_hoje() - 400, ag_hoje() - 1, k.cliente_chave) x
                   where x.status = 'vencida') then
      update ag_assinantes set status = 'ativo', atualizado_em = now()
       where barbearia_id = k.barbearia_id and telefone_chave = k.cliente_chave and not excluido and status = 'inadimplente';
      if found then v_ef := jsonb_build_object('reativado', true); end if;
    end if;
    v_ef := v_ef || jsonb_build_object('pagas', v_ok, 'falhas', v_falhas);
    v_tit := case when jsonb_array_length(v_falhas) > 0 then 'Pagamento online para conferir' else 'Mensalidade paga online' end;
    v_txt := v_quem || ' · ' || ag_wa_brl(k.valor) || ' (' || v_rot || ') · ' || k.descricao
             || case when jsonb_array_length(v_falhas) > 0
                     then ' · ' || jsonb_array_length(v_falhas) || ' cobrança(s) já estavam pagas ou canceladas' else '' end;

  elsif k.tipo = 'assinatura' then
    select * into s from ag_assinantes where barbearia_id = k.barbearia_id and telefone_chave = k.cliente_chave
       and not excluido and status in ('ativo', 'inadimplente', 'pausado');
    if s.id is not null then
      v_ef := jsonb_build_object('aviso', 'ja_assinante');
    else
      begin
        v_r := ag_x_assinante_salvar(k.barbearia_id, jsonb_build_object(
                 'telefone', k.cliente_telefone, 'nome', k.cliente_nome, 'plano_id', k.plano_id, 'status', 'ativo',
                 'recorrencia', 'mensal', 'cobranca', 'manual',
                 'forma_pagamento', case when v_met = 'pix' then 'pix' else 'cartao' end,
                 'desde', ag_hoje()::text, 'dia_vencimento', extract(day from ag_hoje())::int));
        if coalesce((v_r->>'ok')::boolean, false) then
          v_ch := v_r->>'chave';
          v_r := ag_x_cobranca_pagar(k.barbearia_id, jsonb_build_object('chave', v_ch, 'competencia', ag_mes(ag_hoje())::text,
                                                                         'data', ag_hoje(), 'forma_nome', v_forma));
          v_ef := jsonb_build_object('assinante', v_ch, 'primeira_paga', coalesce((v_r->>'ok')::boolean, false));
        else
          v_ef := jsonb_build_object('aviso', 'assinante_erro', 'motivo', v_r->>'motivo');
        end if;
      exception when others then
        v_ef := jsonb_build_object('aviso', 'assinante_erro',
                  'motivo', case when sqlerrm like 'motivo:%' then substr(sqlerrm, 8) else 'erro' end);
      end;
    end if;
    v_tit := case when v_ef ? 'aviso' then 'Pagamento online para conferir'
                  when k.origem = 'painel' then 'Nova assinatura pelo link' else 'Nova assinatura pelo site' end;
    v_txt := v_quem || ' · ' || coalesce((select pl.nome from ag_planos pl where pl.id = k.plano_id), 'Clube')
             || ' · ' || ag_wa_brl(k.valor) || ' (' || v_rot || ')'
             || case when v_ef->>'aviso' = 'ja_assinante' then ' · esse número já era assinante'
                     when v_ef ? 'aviso' then ' · não consegui cadastrar o assinante: cadastre à mão' else '' end;

  else  -- teste
    update ag_pag_config set teste_ok = true, testado_em = now(), teste_erro = null where barbearia_id = k.barbearia_id;
    v_ef := jsonb_build_object('teste', true);
    v_tit := 'Pagamento de teste recebido'; v_txt := ag_wa_brl(k.valor) || ' (' || v_rot || ')';
  end if;

  update ag_checkouts set efeito = v_ef where id = k.id returning * into k;
  perform ag_n_add(k.barbearia_id, 'pagamento', v_tit, null, v_txt, null, v_barb, v_data, k.id);
  return jsonb_build_object('ok', true, 'pago', true, 'status', 'pago', 'resumo', ag_pag_resumo(k));
end; $$;

-- ---------------------------------------------------------------- site: o que está ligado e os planos à venda
create or replace function ag_pag_site(p_barbearia uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'ativo', v.on_,
    'ao_marcar', v.on_ and coalesce(c.ao_marcar, false),
    'atraso_online', v.on_ and coalesce(c.atraso_online, false),
    'venda_site', v.on_ and coalesce(c.venda_site, false),
    'planos', case when v.on_ and coalesce(c.venda_site, false) then coalesce((
        select json_agg(json_build_object('id', p.id, 'nome', p.nome, 'preco', p.preco, 'descricao', p.descricao,
                 'servicos', (select coalesce(json_agg(sv.nome order by sv.ordem, sv.nome), '[]'::json)
                                from ag_servicos sv where sv.barbearia_id = p_barbearia and sv.id = any(p.servicos)))
                 order by p.ordem, p.preco, p.nome)
          from ag_planos p
         where p.barbearia_id = p_barbearia and p.ativo and p.visivel = 'todos' and p.preco >= 1), '[]'::json)
      else '[]'::json end)
  from (select ag_pag_on(p_barbearia) on_) v
  left join ag_pag_config c on c.barbearia_id = p_barbearia $$;

-- ---------------------------------------------------------------- link de pagamento do assinante
-- o fixo (o do plano, senão o geral): o ag_link_pagamento da 011 com outro nome
create or replace function ag_link_estatico(b uuid, p_chave text) returns text
language sql stable set search_path = public as $$
  select coalesce(
    (select ag_link_ok(p.link_pagamento)
       from ag_assinantes a
       join ag_planos p on p.barbearia_id = a.barbearia_id
                       and (p.id = a.plano_id or (a.plano_id is null and lower(btrim(p.nome)) = lower(btrim(a.plano))))
      where a.barbearia_id = b and a.telefone_chave = p_chave and not a.excluido
        and ag_link_ok(p.link_pagamento) is not null
      order by (a.status = 'ativo') desc
      limit 1),
    (select ag_link_ok(c.clube_link_pagamento) from ag_config c where c.barbearia_id = b)) $$;

-- usado nas mensagens de cobrança do WhatsApp: com o pagamento online ligado, o assinante de
-- cobrança manual recebe o link do site (?pagar=1), que abre o pagamento da mensalidade
create or replace function ag_link_pagamento(b uuid, p_chave text) returns text
language sql stable set search_path = public as $$
  select coalesce(
    case when ag_pag_clube_on(b, p_chave) then
      (select ag_link_ok(c.site_url || case when position('?' in c.site_url) > 0 then '&' else '?' end || 'pagar=1')
         from ag_pag_config c where c.barbearia_id = b) end,
    ag_link_estatico(b, p_chave)) $$;

-- ---------------------------------------------------------------- site: reconhece o número (com o pagamento online da mensalidade)
create or replace function ag_reconhecer(p_barbearia uuid, p_telefone text)
returns json language plpgsql security definer set search_path = public as $$
declare v_ch text := ag_chave(p_telefone); a ag_assinantes; p ag_planos; v_atr jsonb;
        v_on boolean; v_itens jsonb := '[]'::jsonb;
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
  if v_on then v_itens := ag_pag_itens(p_barbearia, v_ch); end if;
  return json_build_object('assinante', true,
    'nome', split_part(btrim(coalesce(a.nome,'')), ' ', 1),
    'plano', coalesce(p.nome, a.plano),
    'servicos', case when p.id is not null and cardinality(p.servicos) > 0 then to_json(p.servicos) end,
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

-- ---------------------------------------------------------------- comanda: finalizar (conta o que foi pago online)
create or replace function ag_x_finalizar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  ag ag_agendamentos; c ag_config; br ag_barbeiros;
  e jsonb; sv ag_servicos; pr ag_produtos; fp ag_formas_pagamento;
  v_sub numeric := 0; v_desc numeric; v_total numeric; v_pago numeric := 0; v_taxa numeric := 0;
  v_online numeric := 0;
  v_fator numeric; v_ratio numeric; v_preco numeric; v_qtd int; v_val numeric;
begin
  select * into c from ag_config where barbearia_id = b;
  select * into ag from ag_agendamentos where id = nullif(d->>'id','')::uuid and barbearia_id = b for update;
  if ag.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  if ag.status <> 'confirmado' then return jsonb_build_object('ok',false,'motivo','status'); end if;
  select * into br from ag_barbeiros where id = ag.barbeiro_id;

  if jsonb_typeof(d->'servicos') = 'array' then
    delete from ag_agendamento_servicos where agendamento_id = ag.id;
    for e in select value from jsonb_array_elements(d->'servicos') loop
      sv := null;
      if nullif(e->>'servico_id','') is not null then
        select * into sv from ag_servicos where id = (e->>'servico_id')::uuid and barbearia_id = b;
      end if;
      if sv.id is null and length(btrim(coalesce(e->>'nome',''))) < 2 then continue; end if;
      v_preco := case when coalesce(sv.is_clube, false) then 0
                      else greatest(coalesce(nullif(e->>'preco','')::numeric,
                                             case when sv.id is not null then ag_preco(ag.barbeiro_id, sv.id) end, 0), 0) end;
      insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo,is_clube)
      values(ag.id, sv.id, coalesce(sv.nome, btrim(e->>'nome')),
             coalesce(case when sv.id is not null then ag_dur(ag.barbeiro_id, sv.id) end, 0),
             round(v_preco, 2), case when coalesce(sv.is_adicional, false) then 'adicional' else 'principal' end,
             coalesce(sv.is_clube, false));
    end loop;
  end if;
  select coalesce(sum(preco),0) into v_sub from ag_agendamento_servicos where agendamento_id = ag.id;

  for e in select value from jsonb_array_elements(coalesce(d->'produtos','[]'::jsonb)) loop
    select * into pr from ag_produtos where id = nullif(e->>'produto_id','')::uuid and barbearia_id = b;
    if pr.id is null then continue; end if;
    v_qtd := greatest(coalesce(nullif(e->>'qtd','')::int, 1), 1);
    v_preco := greatest(coalesce(nullif(e->>'preco_unit','')::numeric, pr.preco), 0);
    insert into ag_vendas_produtos(barbearia_id,agendamento_id,barbeiro_id,data,produto_id,nome,qtd,preco_unit,total,comissao_pct)
    values(b, ag.id, ag.barbeiro_id, ag.data, pr.id, pr.nome, v_qtd, v_preco, round(v_qtd * v_preco, 2),
           coalesce(pr.comissao_pct, br.comissao_produto, 0));
    if pr.estoque is not null then update ag_produtos set estoque = estoque - v_qtd where id = pr.id; end if;
    v_sub := v_sub + round(v_qtd * v_preco, 2);
  end loop;

  v_desc := least(greatest(coalesce(nullif(d->>'desconto','')::numeric, 0), 0), v_sub);
  v_total := v_sub - v_desc;

  -- pago online antes (InfinitePay): já conta; os pagamentos da comanda trazem só o resto
  select coalesce(sum(valor), 0), coalesce(sum(taxa_valor), 0) into v_online, v_taxa
    from ag_pagamentos where agendamento_id = ag.id and checkout_id is not null;
  if v_online > v_total + 0.009 then raise exception 'motivo:pago_online_maior'; end if;
  v_pago := v_online;

  for e in select value from jsonb_array_elements(coalesce(d->'pagamentos','[]'::jsonb)) loop
    v_val := round(coalesce(nullif(e->>'valor','')::numeric, 0), 2);
    if v_val <= 0 then continue; end if;
    select * into fp from ag_formas_pagamento where id = nullif(e->>'forma_id','')::uuid and barbearia_id = b;
    if fp.id is null then raise exception 'motivo:forma'; end if;
    insert into ag_pagamentos(barbearia_id,agendamento_id,data,forma_id,forma_nome,valor,taxa_pct,taxa_valor)
    values(b, ag.id, ag.data, fp.id, fp.nome, v_val, fp.taxa_pct, round(v_val * fp.taxa_pct / 100, 2));
    v_pago := v_pago + v_val;
    v_taxa := v_taxa + round(v_val * fp.taxa_pct / 100, 2);
  end loop;
  if abs(v_pago - v_total) > 0.009 then raise exception 'motivo:pagamento_diferente'; end if;

  v_fator := case when v_sub > 0 then v_total / v_sub else 1 end;
  v_ratio := case when c.comissao_desconta_taxa and v_total > 0 then v_taxa / v_total else 0 end;
  update ag_agendamento_servicos i set
     valor_final = round(i.preco * v_fator, 2),
     comissao_pct = case when i.is_clube then 0
                         else coalesce((select s2.comissao_pct from ag_servicos s2 where s2.id = i.servico_id), br.comissao_servico, 0) end
   where i.agendamento_id = ag.id;
  update ag_agendamento_servicos i set comissao_valor = round(i.valor_final * (1 - v_ratio) * i.comissao_pct / 100, 2)
   where i.agendamento_id = ag.id;
  update ag_vendas_produtos v set
     valor_final = round(v.total * v_fator, 2),
     comissao_valor = round(round(v.total * v_fator, 2) * (1 - v_ratio) * v.comissao_pct / 100, 2)
   where v.agendamento_id = ag.id;

  update ag_agendamentos set status = 'concluido', desconto = v_desc, total = v_total, concluido_em = now(),
         atualizado_em = now(), obs = coalesce(nullif(btrim(coalesce(d->>'obs','')),''), obs)
   where id = ag.id;
  return jsonb_build_object('ok', true, 'total', v_total, 'taxas', v_taxa, 'pago_online', v_online);
end; $$;

-- ---------------------------------------------------------------- comanda: desfazer (o pagamento online continua na comanda)
create or replace function ag_x_desfazer(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare ag ag_agendamentos; r record;
begin
  select * into ag from ag_agendamentos where id = nullif(d->>'id','')::uuid and barbearia_id = b for update;
  if ag.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  if ag.status <> 'concluido' then return jsonb_build_object('ok',false,'motivo','status'); end if;
  for r in select produto_id, qtd from ag_vendas_produtos where agendamento_id = ag.id loop
    update ag_produtos set estoque = estoque + r.qtd where id = r.produto_id and estoque is not null;
  end loop;
  delete from ag_vendas_produtos where agendamento_id = ag.id;
  delete from ag_pagamentos where agendamento_id = ag.id and checkout_id is null;   -- o pago online fica
  update ag_agendamento_servicos set valor_final = null, comissao_pct = null, comissao_valor = null where agendamento_id = ag.id;
  update ag_agendamentos set status = 'confirmado', total = null, desconto = 0, concluido_em = null, atualizado_em = now()
   where id = ag.id;
  return jsonb_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- agenda do dia (pagamentos dizem se foram online)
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

-- ---------------------------------------------------------------- painel
create or replace function ag_x_pag_status(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true, 'ativo', v.on_,
    'ao_marcar', v.on_ and coalesce(c.ao_marcar, false),
    'atraso_online', v.on_ and coalesce(c.atraso_online, false),
    'venda_site', v.on_ and coalesce(c.venda_site, false))
  from (select ag_pag_on(b) on_) v left join ag_pag_config c on c.barbearia_id = b $$;

create or replace function ag_x_pag_config(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true,
    'infinitetag', c.infinitetag, 'ativo', coalesce(c.ativo, false), 'ao_marcar', coalesce(c.ao_marcar, false),
    'atraso_online', coalesce(c.atraso_online, true), 'venda_site', coalesce(c.venda_site, false),
    'site_url', coalesce(c.site_url, 'https://demoi-agendamento.vercel.app/'),
    'testado_em', to_char(c.testado_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI'),
    'teste_ok', c.teste_ok, 'teste_erro', c.teste_erro,
    'pronto', ag_pag_tag(c.infinitetag) is not null,
    'planos_site', (select count(*) from ag_planos p
                     where p.barbearia_id = b and p.ativo and p.visivel = 'todos' and p.preco >= 1),
    'assinantes_manual', (select count(*) from ag_assinantes s where s.barbearia_id = b and not s.excluido
                            and s.cobranca = 'manual' and s.status in ('ativo', 'inadimplente')))
  from (select 1) x left join ag_pag_config c on c.barbearia_id = b $$;

create or replace function ag_x_pag_config_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_pag_config; v_tag text; v_tag_txt text := nullif(btrim(coalesce(d->>'infinitetag', '')), '');
        v_site text := nullif(btrim(coalesce(d->>'site_url', '')), '');
        v_ativo boolean; v_ao boolean; v_atr boolean; v_venda boolean;
begin
  select * into c from ag_pag_config where barbearia_id = b;
  if d ? 'infinitetag' then
    v_tag := ag_pag_tag(v_tag_txt);
    if v_tag_txt is not null and v_tag is null then return jsonb_build_object('ok', false, 'motivo', 'tag'); end if;
  else
    v_tag := ag_pag_tag(c.infinitetag);
  end if;
  v_ativo := case when jsonb_typeof(d->'ativo') = 'boolean' then (d->>'ativo')::boolean else coalesce(c.ativo, false) end;
  v_ao    := case when jsonb_typeof(d->'ao_marcar') = 'boolean' then (d->>'ao_marcar')::boolean else coalesce(c.ao_marcar, false) end;
  v_atr   := case when jsonb_typeof(d->'atraso_online') = 'boolean' then (d->>'atraso_online')::boolean else coalesce(c.atraso_online, true) end;
  v_venda := case when jsonb_typeof(d->'venda_site') = 'boolean' then (d->>'venda_site')::boolean else coalesce(c.venda_site, false) end;
  if v_ativo and v_tag is null then return jsonb_build_object('ok', false, 'motivo', 'tag'); end if;
  if d ? 'site_url' then
    if v_site is null or length(v_site) > 200
       or v_site !~ '^https://[A-Za-z0-9.-]+(:[0-9]{2,5})?(/[A-Za-z0-9._~%/-]*)?$' then
      return jsonb_build_object('ok', false, 'motivo', 'site_url'); end if;
  else
    v_site := coalesce(c.site_url, 'https://demoi-agendamento.vercel.app/');
  end if;
  insert into ag_pag_config(barbearia_id, infinitetag, ativo, ao_marcar, atraso_online, venda_site, site_url, atualizado_em)
  values (b, v_tag, v_ativo, v_ao, v_atr, v_venda, v_site, now())
  on conflict (barbearia_id) do update set
    infinitetag = excluded.infinitetag, ativo = excluded.ativo, ao_marcar = excluded.ao_marcar,
    atraso_online = excluded.atraso_online, venda_site = excluded.venda_site, site_url = excluded.site_url,
    testado_em = case when ag_pag_config.infinitetag is distinct from excluded.infinitetag then null else ag_pag_config.testado_em end,
    teste_ok   = case when ag_pag_config.infinitetag is distinct from excluded.infinitetag then null else ag_pag_config.teste_ok end,
    teste_erro = case when ag_pag_config.infinitetag is distinct from excluded.infinitetag then null else ag_pag_config.teste_erro end,
    atualizado_em = now();
  return ag_x_pag_config(b, '{}'::jsonb);
end; $$;

create or replace function ag_x_pagamentos(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_de date := coalesce(ag_cob_data(d->>'de'), ag_hoje() - 30); v_ate date := coalesce(ag_cob_data(d->>'ate'), ag_hoje());
        v_st text := nullif(d->>'status', ''); v_ag uuid := ag_uuid(d->>'agendamento_id');
begin
  if v_ate < v_de then v_ate := v_de; end if;
  if v_ate - v_de > 400 then v_de := v_ate - 400; end if;
  return jsonb_build_object('ok', true, 'de', v_de, 'ate', v_ate,
    'itens', coalesce((select jsonb_agg(ag_pag_item(k) order by k.criado_em desc) from ag_checkouts k
       where k.id in (select x.id from ag_checkouts x
                       where x.barbearia_id = b
                         and (case when v_ag is not null then x.agendamento_id = v_ag
                                   else (x.criado_em at time zone 'America/Sao_Paulo')::date between v_de and v_ate end)
                         and (v_st is null or x.status = v_st or (v_st = 'pago' and x.status = 'pago_menor'))
                       order by x.criado_em desc limit 300)), '[]'::jsonb),
    'resumo', (select jsonb_build_object(
        'pagos', count(*) filter (where k.status = 'pago'),
        'recebido', coalesce(sum(k.valor) filter (where k.status = 'pago'), 0),
        'abertos', count(*) filter (where k.status = 'aberto'),
        'problemas', count(*) filter (where k.status in ('erro', 'pago_menor')))
      from ag_checkouts k
     where k.barbearia_id = b and (k.criado_em at time zone 'America/Sao_Paulo')::date between v_de and v_ate));
end; $$;

create or replace function ag_x_pag_cancelar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare k ag_checkouts;
begin
  select * into k from ag_checkouts where barbearia_id = b and id = ag_uuid(d->>'id') for update;
  if k.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  if k.status not in ('criando', 'aberto', 'erro') then return jsonb_build_object('ok', false, 'motivo', 'status'); end if;
  update ag_checkouts set status = 'cancelado', atualizado_em = now() where id = k.id;
  return jsonb_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- ações novas do painel (019 em diante)
create or replace function ag_adm_exec_extra(b uuid, p_acao text, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
begin
  case p_acao
    when 'pag_status'        then return ag_x_pag_status(b, d);
    when 'pag_config'        then return ag_x_pag_config(b, d);
    when 'pag_config_salvar' then return ag_x_pag_config_salvar(b, d);
    when 'pagamentos'        then return ag_x_pagamentos(b, d);
    when 'pag_cancelar'      then return ag_x_pag_cancelar(b, d);
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

create or replace function ag_adm_permite_extra(b uuid, u jsonb, p_acao text, d jsonb) returns boolean
language plpgsql stable set search_path = public as $$
begin
  if p_acao = 'pag_status' then return true; end if;
  if p_acao in ('pag_config', 'pag_config_salvar') then return ag_pode(u, 'config'); end if;
  if p_acao in ('pagamentos', 'pag_cancelar') then
    return ag_pode(u, 'caixa') or ag_pode(u, 'relatorios') or ag_pode(u, 'clube'); end if;
  return false;
end; $$;

-- ---------------------------------------------------------------- permissões da equipe (as ações novas ficam em ag_adm_permite_extra)
create or replace function ag_adm_permite(b uuid, u jsonb, p_acao text, d jsonb) returns boolean
language plpgsql stable set search_path = public as $$
declare v_barb uuid := nullif(u->>'barbeiro_id', '')::uuid;
        v_todos boolean := ag_pode(u, 'agenda_todos');
        v_alvo uuid; v_achou boolean := false; v_novo uuid;
begin
  -- leitura básica: cada uma é filtrada depois (ag_adm_filtrar)
  if p_acao in ('dados', 'metrics', 'dia', 'notificacoes', 'wa_dia', 'cliente') then return true; end if;

  if p_acao = 'agendar' then
    return ag_pode(u, 'agendar') and (v_todos or nullif(d->>'barbeiro_id', '')::uuid = v_barb);
  end if;

  if p_acao in ('status', 'remarcar', 'comanda_salvar', 'finalizar', 'desfazer', 'wa_ag')
     or (p_acao = 'wa_resposta_vista' and d ? 'agendamento_id') then
    if p_acao in ('status', 'remarcar') and not ag_pode(u, 'remarcar') then return false; end if;
    if p_acao = 'comanda_salvar' and not (ag_pode(u, 'agendar') or ag_pode(u, 'finalizar')) then return false; end if;
    if p_acao in ('finalizar', 'desfazer') and not ag_pode(u, 'finalizar') then return false; end if;
    select a.barbeiro_id, true into v_alvo, v_achou from ag_agendamentos a
     where a.barbearia_id = b
       and a.id = nullif(case when p_acao = 'wa_resposta_vista' then d->>'agendamento_id' else d->>'id' end, '')::uuid;
    if not v_achou then return true; end if;            -- a própria ação responde "não encontrado"
    if not (v_todos or v_alvo = v_barb) then return false; end if;
    if p_acao = 'remarcar' then
      v_novo := nullif(d->>'barbeiro_id', '')::uuid;
      if v_novo is not null and not v_todos and v_novo <> v_barb then return false; end if;
    end if;
    return true;
  end if;

  if p_acao = 'bloquear' then
    -- "todos os profissionais" (barbeiro vazio) só com Configurações
    if nullif(d->>'barbeiro_id', '') is null then return ag_pode(u, 'config'); end if;
    return ag_pode(u, 'bloquear') and (v_todos or nullif(d->>'barbeiro_id', '')::uuid = v_barb);
  end if;
  if p_acao = 'desbloquear' then
    if not ag_pode(u, 'bloquear') then return false; end if;
    select x.barbeiro_id, true into v_alvo, v_achou from ag_bloqueios x
     where x.barbearia_id = b and x.id = nullif(d->>'id', '')::uuid;
    if not v_achou then return true; end if;
    if v_alvo is null then return ag_pode(u, 'config'); end if;
    return v_todos or v_alvo = v_barb;
  end if;
  if p_acao = 'bloqueios' then return ag_pode(u, 'bloquear') or v_todos; end if;

  if p_acao in ('horarios_salvar', 'barbeiro_salvar', 'servico_salvar', 'produto_salvar', 'forma_salvar',
                'template_salvar', 'plano_salvar', 'config_salvar', 'wa', 'wa_salvar', 'wa_teste',
                'wa_conexao', 'wa_msg_cancelar', 'wa_resposta_vista') then
    return ag_pode(u, 'config');
  end if;
  if p_acao in ('fila', 'fila_status', 'fila_add') then return ag_pode(u, 'fila'); end if;
  if p_acao in ('clientes', 'cliente_salvar', 'wa_contato') then return ag_pode(u, 'clientes'); end if;
  if p_acao in ('assinantes', 'assinante', 'assinante_salvar', 'assinante_remover', 'assinantes_importar',
                'clube_resumo', 'cobrancas', 'cobranca_pagar', 'cobranca_desfazer', 'cobranca_salvar',
                'cobranca_cancelar', 'clube_receb', 'clube_receb_salvar', 'clube_receb_remover') then
    return ag_pode(u, 'clube');
  end if;
  if p_acao in ('caixa', 'caixa_mov', 'caixa_mov_remover', 'caixa_fechar', 'venda', 'venda_desfazer') then
    return ag_pode(u, 'caixa');
  end if;
  if p_acao = 'relatorio' then return ag_pode(u, 'relatorios') or ag_pode(u, 'faturamento'); end if;
  -- equipe e acessos: só o dono
  if p_acao in ('equipe', 'usuario_salvar', 'usuario_remover', 'usuario_desconectar') then return false; end if;
  -- ações novas (019 em diante)
  return ag_adm_permite_extra(b, u, p_acao, d);
end; $$;

-- ---------------------------------------------------------------- o que cada um da equipe vê (pagamentos do clube só para clube ou caixa)
create or replace function ag_adm_filtrar(b uuid, u jsonb, p_acao text, d jsonb, r jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_barb uuid := nullif(u->>'barbeiro_id', '')::uuid;
        v_todos boolean := ag_pode(u, 'agenda_todos');
        v_casa boolean := ag_pode(u, 'relatorios') or ag_pode(u, 'caixa');
        v_fat boolean := ag_pode(u, 'faturamento');
        v_data date; x jsonb;
begin
  if r is null or jsonb_typeof(r) <> 'object' or r->'ok' = 'false'::jsonb then return r; end if;
  if p_acao = 'dados' then
    r := r || jsonb_build_object('eu', jsonb_build_object('papel', u->>'papel', 'nome', u->>'nome',
              'barbeiro_id', u->'barbeiro_id', 'perms', u->'perms'));
  end if;
  if u->>'papel' = 'dono' then return r; end if;

  if p_acao = 'dados' then
    -- comissão e telefone dos colegas ficam só com o dono
    r := jsonb_set(r, '{barbeiros}', coalesce((
           select jsonb_agg(case when e->>'id' = v_barb::text then e
                                 else e - 'comissao_servico' - 'comissao_produto' - 'comissao_clube' - 'telefone' end
                            order by o)
             from jsonb_array_elements(r->'barbeiros') with ordinality t(e, o)), '[]'::jsonb));

  elsif p_acao = 'metrics' then
    if not v_todos then
      r := r || jsonb_build_object(
        'hoje',  (select count(*) from ag_agendamentos where barbearia_id = b and barbeiro_id = v_barb
                    and data = ag_hoje() and status in ('confirmado', 'concluido')),
        'prox7', (select count(*) from ag_agendamentos where barbearia_id = b and barbeiro_id = v_barb
                    and status = 'confirmado' and data >= ag_hoje() and data < ag_hoje() + 7));
    end if;
    if not (v_casa and v_todos) then
      r := r - 'faturado_hoje';
      if v_fat and v_barb is not null then
        r := r || jsonb_build_object('faturado_hoje', ag_eq_faturado(b, v_barb, ag_hoje(), ag_hoje()), 'faturado_proprio', true);
      end if;
    end if;
    if not ag_pode(u, 'clube') then r := r - 'assinantes'; end if;
    if not ag_pode(u, 'fila') then r := r - 'fila'; end if;

  elsif p_acao = 'dia' then
    v_data := (r->>'data')::date;
    if not v_todos then
      r := jsonb_set(r, '{agendamentos}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'agendamentos') with ordinality t(e, o)
              where e->>'barbeiro_id' = v_barb::text), '[]'::jsonb));
      r := jsonb_set(r, '{bloqueios}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'bloqueios') with ordinality t(e, o)
              where e->>'barbeiro_id' is null or e->>'barbeiro_id' = v_barb::text), '[]'::jsonb));
      select jsonb_build_object(
               'agendados',  count(*) filter (where e->>'status' = 'confirmado'),
               'concluidos', count(*) filter (where e->>'status' = 'concluido'),
               'cancelados', count(*) filter (where e->>'status' = 'cancelado'),
               'faltas',     count(*) filter (where e->>'status' = 'nao_compareceu'))
        into x from jsonb_array_elements(r->'agendamentos') e;
      r := jsonb_set(r, '{resumo}', x || jsonb_build_object('faturado', null));
    end if;
    if not (v_casa and v_todos) then
      r := jsonb_set(r, '{resumo,faturado}',
             case when v_fat and v_barb is not null then to_jsonb(ag_eq_faturado(b, v_barb, v_data, v_data)) else 'null'::jsonb end);
      r := jsonb_set(r, '{resumo,faturado_proprio}', 'true'::jsonb);
    end if;

  elsif p_acao = 'notificacoes' then
    if not v_todos then
      r := jsonb_set(r, '{itens}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'itens') with ordinality t(e, o)
              where e->>'barbeiro_id' = v_barb::text
                 or (e->>'barbeiro_id' is null and e->>'tipo' in ('bloqueio', 'desbloqueio'))
                 or (e->>'tipo' = 'fila' and ag_pode(u, 'fila') and e->>'barbeiro_id' is null)
                 or (e->>'tipo' = 'pagamento' and e->>'barbeiro_id' is null
                     and (ag_pode(u, 'clube') or ag_pode(u, 'caixa')))), '[]'::jsonb));
    elsif not (ag_pode(u, 'clube') or ag_pode(u, 'caixa')) then
      -- pagamento do clube (sem profissional): só quem cuida do clube ou do caixa
      r := jsonb_set(r, '{itens}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'itens') with ordinality t(e, o)
              where not (e->>'tipo' = 'pagamento' and e->>'barbeiro_id' is null)), '[]'::jsonb));
    end if;

  elsif p_acao = 'wa_dia' then
    if not v_todos then
      r := jsonb_set(r, '{itens}', coalesce((
             select jsonb_object_agg(k, v) from jsonb_each(r->'itens') t(k, v)
              join ag_agendamentos a on a.id::text = k and a.barbearia_id = b
             where a.barbeiro_id = v_barb), '{}'::jsonb));
    end if;

  elsif p_acao = 'bloqueios' then
    if not v_todos then
      r := jsonb_set(r, '{itens}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'itens') with ordinality t(e, o)
              where e->>'barbeiro_id' is null or e->>'barbeiro_id' = v_barb::text), '[]'::jsonb));
    end if;

  elsif p_acao = 'cliente' then
    -- sem "Clientes": a comanda mostra só as contagens (faltas, cancelamentos)
    if not ag_pode(u, 'clientes') then
      r := jsonb_build_object('ok', true, 'contagem', r->'contagem');
    end if;

  elsif p_acao = 'relatorio' then
    if not ag_pode(u, 'relatorios') then
      r := jsonb_build_object('ok', true, 'de', r->'de', 'ate', r->'ate', 'proprio', true,
             'barbeiros', coalesce((select jsonb_agg(e) from jsonb_array_elements(r->'barbeiros') e
                                     where e->>'barbeiro_id' = v_barb::text), '[]'::jsonb));
    end if;
  end if;
  return r;
end; $$;

-- ---------------------------------------------------------------- ações do painel (as novas ficam em ag_adm_exec_extra)
create or replace function ag_adm_exec(b uuid, p_acao text, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
begin
    case p_acao
      when 'dados'                  then return ag_x_dados(b, d);
      when 'metrics'                then return ag_x_metrics(b, d);
      when 'dia'                    then return ag_x_dia(b, d);
      when 'agendar'                then return ag_x_agendar(b, d);
      when 'status'                 then return ag_x_status(b, d);
      when 'remarcar'               then return ag_x_remarcar(b, d);
      when 'comanda_salvar'         then return ag_x_comanda_salvar(b, d);
      when 'finalizar'              then return ag_x_finalizar(b, d);
      when 'desfazer'               then return ag_x_desfazer(b, d);
      when 'bloquear'               then return ag_x_bloquear(b, d);
      when 'desbloquear'            then return ag_x_desbloquear(b, d);
      when 'bloqueios'              then return ag_x_bloqueios(b, d);
      when 'horarios_salvar'        then return ag_x_horarios_salvar(b, d);
      when 'barbeiro_salvar'        then return ag_x_barbeiro_salvar(b, d);
      when 'servico_salvar'         then return ag_x_servico_salvar(b, d);
      when 'produto_salvar'         then return ag_x_produto_salvar(b, d);
      when 'forma_salvar'           then return ag_x_forma_salvar(b, d);
      when 'template_salvar'        then return ag_x_template_salvar(b, d);
      when 'plano_salvar'           then return ag_x_plano_salvar(b, d);
      when 'config_salvar'          then return ag_x_config_salvar(b, d);
      when 'fila'                   then return ag_x_fila(b, d);
      when 'fila_status'            then return ag_x_fila_status(b, d);
      when 'fila_add'               then return ag_x_fila_add(b, d);
      when 'clientes'               then return ag_x_clientes(b, d);
      when 'cliente'                then return ag_x_cliente(b, d);
      when 'cliente_salvar'         then return ag_x_cliente_salvar(b, d);
      when 'assinantes'             then return ag_x_assinantes(b, d);
      when 'assinante'              then return ag_x_assinante(b, d);
      when 'assinante_salvar'       then return ag_x_assinante_salvar(b, d);
      when 'assinante_remover'      then return ag_x_assinante_remover(b, d);
      when 'assinantes_importar'    then return ag_x_assinantes_importar(b, d);
      when 'clube_resumo'           then return ag_x_clube_resumo(b, d);
      when 'cobrancas'              then return ag_x_cobrancas(b, d);
      when 'cobranca_pagar'         then return ag_x_cobranca_pagar(b, d);
      when 'cobranca_desfazer'      then return ag_x_cobranca_desfazer(b, d);
      when 'cobranca_salvar'        then return ag_x_cobranca_salvar(b, d);
      when 'cobranca_cancelar'      then return ag_x_cobranca_cancelar(b, d);
      when 'clube_receb'            then return ag_x_clube_receb(b, d);
      when 'clube_receb_salvar'     then return ag_x_clube_receb_salvar(b, d);
      when 'clube_receb_remover'    then return ag_x_clube_receb_remover(b, d);
      when 'caixa'                  then return ag_x_caixa(b, d);
      when 'caixa_mov'              then return ag_x_caixa_mov(b, d);
      when 'caixa_mov_remover'      then return ag_x_caixa_mov_remover(b, d);
      when 'caixa_fechar'           then return ag_x_caixa_fechar(b, d);
      when 'venda'                  then return ag_x_venda(b, d);
      when 'venda_desfazer'         then return ag_x_venda_desfazer(b, d);
      when 'relatorio'              then return ag_x_relatorio(b, d);
      when 'notificacoes'           then return ag_x_notificacoes(b, d);
      when 'wa'                     then return ag_x_wa(b, d);
      when 'wa_salvar'              then return ag_x_wa_salvar(b, d);
      when 'wa_teste'               then return ag_x_wa_teste(b, d);
      when 'wa_conexao'             then return ag_x_wa_conexao(b, d);
      when 'wa_dia'                 then return ag_x_wa_dia(b, d);
      when 'wa_ag'                  then return ag_x_wa_ag(b, d);
      when 'wa_msg_cancelar'        then return ag_x_wa_msg_cancelar(b, d);
      when 'wa_resposta_vista'      then return ag_x_wa_resposta_vista(b, d);
      when 'wa_contato'             then return ag_x_wa_contato(b, d);
      when 'equipe'                 then return ag_x_equipe(b, d);
      when 'usuario_salvar'         then return ag_x_usuario_salvar(b, d);
      when 'usuario_remover'        then return ag_x_usuario_remover(b, d);
      when 'usuario_desconectar'    then return ag_x_usuario_desconectar(b, d);
      else return ag_adm_exec_extra(b, p_acao, d);   -- ações novas (019 em diante)
    end case;
end; $$;

-- ---------------------------------------------------------------- permissões
-- internas: só o painel (pelo ag_adm) e a função ag-pagamento chegam nelas
revoke all on function
  ag_uuid(text), ag_int(text), ag_pag_tag(text), ag_pag_metodo(text, int), ag_pag_on(uuid), ag_pag_clube_on(uuid, text),
  ag_pag_itens(uuid, text), ag_pag_forma(uuid, text), ag_pag_resumo(ag_checkouts), ag_pag_item(ag_checkouts),
  ag_pag_preparar(uuid, text, jsonb), ag_pag_link_salvar(uuid, text, text), ag_pag_dados(uuid),
  ag_pag_confirmar(uuid, jsonb), ag_link_estatico(uuid, text), ag_link_pagamento(uuid, text),
  ag_x_pag_status(uuid, jsonb), ag_x_pag_config(uuid, jsonb), ag_x_pag_config_salvar(uuid, jsonb),
  ag_x_pagamentos(uuid, jsonb), ag_x_pag_cancelar(uuid, jsonb),
  ag_adm_exec_extra(uuid, text, jsonb), ag_adm_permite_extra(uuid, jsonb, text, jsonb),
  ag_x_finalizar(uuid, jsonb), ag_x_desfazer(uuid, jsonb), ag_x_dia(uuid, jsonb),
  ag_adm_permite(uuid, jsonb, text, jsonb), ag_adm_filtrar(uuid, jsonb, text, jsonb, jsonb), ag_adm_exec(uuid, text, jsonb)
  from public, anon, authenticated;
-- só a função ag-pagamento (com a chave de serviço) chama estas
grant execute on function ag_pag_preparar(uuid, text, jsonb), ag_pag_link_salvar(uuid, text, text),
  ag_pag_dados(uuid), ag_pag_confirmar(uuid, jsonb) to service_role;
-- o site lê o que está ligado e os planos à venda (a InfiniteTag não sai daqui)
revoke all on function ag_pag_site(uuid) from public;
grant execute on function ag_pag_site(uuid) to anon, authenticated;
