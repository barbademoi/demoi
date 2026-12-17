-- ============================================================================
-- 023: quem paga a taxa do cartão em cada tipo de cobrança online (InfinitePay).
--
-- O ajuste "repassar taxas" do app da InfinitePay (Configurações do Checkout ›
-- Parcelamento e taxas) vale para a conta inteira. O checkout integrado aceita,
-- em cada link, "assured_installments" (0 a 12): até quantas parcelas o lojista
-- paga a taxa; acima disso, quem paga é o cliente (0 = o cliente paga em todas).
-- Isso só vale com a chave de API do checkout (cabeçalho X-Api-Key, só no servidor).
--
-- Aqui:
--   · a chave fica numa tabela fechada (ag_pag_chave): o painel do dono grava ou
--     apaga, mas só recebe se existe e os 4 últimos caracteres; quem lê a chave
--     inteira é só a função ag-pagamento (chave de serviço), para um link que
--     acabou de ser preparado com regra de taxa (ag_pag_chave_api);
--   · cada tipo de cobrança tem o seu número: clube (mensalidades e cobranças),
--     assinatura vendida no site e serviço pago ao marcar ou na comanda;
--     null = segue o ajuste do app (o link sai como antes, sem a chave). Sem a
--     chave guardada, tudo segue o ajuste do app;
--   · cada link guarda a regra que foi mandada (parcelas_assumidas) e um link
--     aberto só é reaproveitado se a regra for a mesma.
-- No Pix não tem taxa para ninguém.
--
-- Só mexe nas tabelas e funções ag_* do sistema novo. Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- chave de API do checkout (fechada)
create table if not exists ag_pag_chave(
  barbearia_id  uuid primary key,
  api_chave     text not null,
  atualizado_em timestamptz not null default now()
);
alter table ag_pag_chave enable row level security;
revoke all on table ag_pag_chave from public, anon, authenticated;

-- ---------------------------------------------------------------- quem paga a taxa, por tipo
-- até quantas parcelas a barbearia paga a taxa do cartão (assured_installments); null = segue o app
alter table ag_pag_config add column if not exists taxa_clube      int default 1;
alter table ag_pag_config add column if not exists taxa_assinatura int default 1;
alter table ag_pag_config add column if not exists taxa_servico    int;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ag_pag_taxas_ok') then
    alter table ag_pag_config add constraint ag_pag_taxas_ok check (
      (taxa_clube is null or taxa_clube between 0 and 12)
      and (taxa_assinatura is null or taxa_assinatura between 0 and 12)
      and (taxa_servico is null or taxa_servico between 0 and 12));
  end if;
end $$;

-- a regra mandada em cada link (null = seguiu o ajuste do app)
alter table ag_checkouts add column if not exists parcelas_assumidas int;

-- ---------------------------------------------------------------- ajudantes
-- número de parcelas vindo do painel: null/"" = segue o app; 0 a 12; -1 = inválido
create or replace function ag_pag_taxa_ler(v jsonb) returns int
language sql immutable set search_path = public as $$
  select case when v is null or jsonb_typeof(v) = 'null'
                   or (jsonb_typeof(v) = 'string' and btrim(v #>> '{}') = '') then null
              when jsonb_typeof(v) in ('number', 'string')
                   and btrim(v #>> '{}') = any (array['0','1','2','3','4','5','6','7','8','9','10','11','12'])
                   then btrim(v #>> '{}')::int
              else -1 end $$;

-- regra de taxa de um tipo de cobrança; sem chave guardada, null (segue o app)
create or replace function ag_pag_assumir(b uuid, p_tipo text) returns int
language sql stable set search_path = public as $$
  select case when k.barbearia_id is null then null
              when p_tipo = 'cobranca'    then c.taxa_clube
              when p_tipo = 'assinatura'  then c.taxa_assinatura
              when p_tipo = 'agendamento' then c.taxa_servico
              when p_tipo = 'teste'       then coalesce(c.taxa_clube, c.taxa_assinatura, c.taxa_servico)
         end
    from (select 1) x
    left join ag_pag_config c on c.barbearia_id = b
    left join ag_pag_chave k on k.barbearia_id = b $$;

-- ---------------------------------------------------------------- 1) preparar o link (igual à 019 + regra de taxa)
create or replace function ag_pag_preparar(p_barbearia uuid, p_pin text, p_dados jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c ag_pag_config; v_tag text; u jsonb; v_site boolean := coalesce(p_pin, '') = '';
  d jsonb := coalesce(p_dados, '{}'::jsonb); v_tipo text := coalesce(p_dados->>'tipo', '');
  ag ag_agendamentos; s ag_assinantes; p ag_planos;
  v_valor numeric(10,2); v_desc text; v_nome text; v_tel text; v_chave text;
  v_itens jsonb := '[]'::jsonb; v_ag uuid; v_plano uuid; r ag_checkouts; v_n int; v_id uuid; v_quem text;
  v_x jsonb; v_pl text; v_assumir int;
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

  -- quem paga a taxa do cartão neste tipo (null = segue o ajuste do app da InfinitePay)
  v_assumir := ag_pag_assumir(p_barbearia, v_tipo);

  -- link aberto igual, das últimas 12 horas e com a mesma regra de taxa: usa o mesmo
  if v_tipo <> 'teste' then
    select * into r from ag_checkouts k
     where k.barbearia_id = p_barbearia and k.tipo = v_tipo and k.status = 'aberto' and k.link_url is not null
       and k.criado_em > now() - interval '12 hours' and k.valor = v_valor and k.handle = v_tag
       and k.agendamento_id is not distinct from v_ag and k.plano_id is not distinct from v_plano
       and k.cliente_chave is not distinct from v_chave and k.itens = v_itens
       and k.parcelas_assumidas is not distinct from v_assumir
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
                           itens, plano_id, descricao, valor, status, origem, criado_por, parcelas_assumidas)
  values (p_barbearia, v_tipo, v_tag, v_ag, v_chave, left(v_nome, 80), left(v_tel, 30),
          v_itens, v_plano, left(v_desc, 140), v_valor, 'criando', case when v_site then 'site' else 'painel' end, v_quem, v_assumir)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'novo', true, 'id', v_id, 'handle', v_tag,
    'valor', v_valor, 'valor_centavos', round(v_valor * 100)::int, 'descricao', left(v_desc, 140),
    'cliente', jsonb_build_object('nome', left(v_nome, 80), 'telefone', left(v_tel, 30)),
    'redirect_url', coalesce(c.site_url, 'https://demoi-agendamento.vercel.app/'), 'assumir', v_assumir);
end; $$;

-- ---------------------------------------------------------------- chave para o link que acabou de ser preparado
-- Só a função ag-pagamento (chave de serviço) chama. Só devolve para link "criando" com regra de taxa.
create or replace function ag_pag_chave_api(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('ok', true, 'chave', c.api_chave)
                     from ag_checkouts k join ag_pag_chave c on c.barbearia_id = k.barbearia_id
                    where k.id = p_id and k.status = 'criando' and k.parcelas_assumidas is not null),
                  jsonb_build_object('ok', false)) $$;

-- ---------------------------------------------------------------- painel: ler e salvar (igual à 019 + taxa e chave)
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
                            and s.cobranca = 'manual' and s.status in ('ativo', 'inadimplente')),
    -- quem paga a taxa do cartão (023): null = segue o app; 0 a 12 = até quantas parcelas a barbearia paga
    'taxa_clube', case when c.barbearia_id is null then 1 else c.taxa_clube end,
    'taxa_assinatura', case when c.barbearia_id is null then 1 else c.taxa_assinatura end,
    'taxa_servico', c.taxa_servico,
    -- da chave de API só sai se existe e os 4 últimos caracteres
    'tem_chave', k.barbearia_id is not null,
    'chave_fim', case when k.barbearia_id is not null then right(k.api_chave, 4) end)
  from (select 1) x left join ag_pag_config c on c.barbearia_id = b
  left join ag_pag_chave k on k.barbearia_id = b $$;

create or replace function ag_x_pag_config_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_pag_config; v_tag text; v_tag_txt text := nullif(btrim(coalesce(d->>'infinitetag', '')), '');
        v_site text := nullif(btrim(coalesce(d->>'site_url', '')), '');
        v_ativo boolean; v_ao boolean; v_atr boolean; v_venda boolean;
        v_tc int; v_ta int; v_ts int; v_k text := nullif(btrim(coalesce(d->>'api_chave', '')), '');
        v_apagar boolean := case when jsonb_typeof(d->'apagar_chave') = 'boolean' then (d->>'apagar_chave')::boolean else false end;
        v_k_atual text; v_chave_mudou boolean;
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
  -- quem paga a taxa do cartão: null = segue o app; 0 a 12 = até quantas parcelas a barbearia paga
  v_tc := case when c.barbearia_id is null then 1 else c.taxa_clube end;
  v_ta := case when c.barbearia_id is null then 1 else c.taxa_assinatura end;
  v_ts := c.taxa_servico;
  if d ? 'taxa_clube' then v_tc := ag_pag_taxa_ler(d->'taxa_clube'); end if;
  if d ? 'taxa_assinatura' then v_ta := ag_pag_taxa_ler(d->'taxa_assinatura'); end if;
  if d ? 'taxa_servico' then v_ts := ag_pag_taxa_ler(d->'taxa_servico'); end if;
  if -1 in (coalesce(v_tc, 0), coalesce(v_ta, 0), coalesce(v_ts, 0)) then
    return jsonb_build_object('ok', false, 'motivo', 'taxa'); end if;
  -- chave de API do checkout: só caracteres visíveis, sem espaço (o formato exato não é documentado)
  -- (o Postgres não aceita repetição acima de 255 na expressão regular, então o tamanho é conferido à parte)
  if v_k is not null and (length(v_k) not between 16 and 300 or v_k !~ '^[!-~]+$') then
    return jsonb_build_object('ok', false, 'motivo', 'chave_api'); end if;
  select api_chave into v_k_atual from ag_pag_chave where barbearia_id = b;
  v_chave_mudou := case when v_k is not null then v_k is distinct from v_k_atual
                        else v_apagar and v_k_atual is not null end;
  if d ? 'site_url' then
    if v_site is null or length(v_site) > 200
       or v_site !~ '^https://[A-Za-z0-9.-]+(:[0-9]{2,5})?(/[A-Za-z0-9._~%/-]*)?$' then
      return jsonb_build_object('ok', false, 'motivo', 'site_url'); end if;
  else
    v_site := coalesce(c.site_url, 'https://demoi-agendamento.vercel.app/');
  end if;
  insert into ag_pag_config(barbearia_id, infinitetag, ativo, ao_marcar, atraso_online, venda_site, site_url,
                            taxa_clube, taxa_assinatura, taxa_servico, atualizado_em)
  values (b, v_tag, v_ativo, v_ao, v_atr, v_venda, v_site, v_tc, v_ta, v_ts, now())
  on conflict (barbearia_id) do update set
    infinitetag = excluded.infinitetag, ativo = excluded.ativo, ao_marcar = excluded.ao_marcar,
    atraso_online = excluded.atraso_online, venda_site = excluded.venda_site, site_url = excluded.site_url,
    taxa_clube = excluded.taxa_clube, taxa_assinatura = excluded.taxa_assinatura, taxa_servico = excluded.taxa_servico,
    testado_em = case when ag_pag_config.infinitetag is distinct from excluded.infinitetag or v_chave_mudou then null else ag_pag_config.testado_em end,
    teste_ok   = case when ag_pag_config.infinitetag is distinct from excluded.infinitetag or v_chave_mudou then null else ag_pag_config.teste_ok end,
    teste_erro = case when ag_pag_config.infinitetag is distinct from excluded.infinitetag or v_chave_mudou then null else ag_pag_config.teste_erro end,
    atualizado_em = now();
  -- a chave nova vale na hora; apagar volta tudo para o ajuste do app
  if v_k is not null then
    insert into ag_pag_chave(barbearia_id, api_chave, atualizado_em) values (b, v_k, now())
    on conflict (barbearia_id) do update set api_chave = excluded.api_chave, atualizado_em = now();
  elsif v_apagar then
    delete from ag_pag_chave where barbearia_id = b;
  end if;
  return ag_x_pag_config(b, '{}'::jsonb);
end; $$;

-- ---------------------------------------------------------------- só o dono mexe na chave
-- Igual à versão da 021 (com as ações da 020 e da 021), mais a trava da chave.
create or replace function ag_adm_permite_extra(b uuid, u jsonb, p_acao text, d jsonb) returns boolean
language plpgsql stable set search_path = public as $$
begin
  if p_acao = 'pag_status' then return true; end if;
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
revoke all on function ag_pag_taxa_ler(jsonb), ag_pag_assumir(uuid, text), ag_pag_chave_api(uuid),
  ag_pag_preparar(uuid, text, jsonb), ag_x_pag_config(uuid, jsonb), ag_x_pag_config_salvar(uuid, jsonb),
  ag_adm_permite_extra(uuid, jsonb, text, jsonb)
  from public, anon, authenticated;
grant execute on function ag_pag_preparar(uuid, text, jsonb), ag_pag_chave_api(uuid) to service_role;
