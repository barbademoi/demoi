-- ============================================================================
-- 033: ASSINANTES DO AGENDA SERVIÇO E VALOR DO CLUBE SEM CONTAR EM DOBRO
--
-- 1) Importação da lista de assinantes do Agenda Serviço (planilha "Relatório de Assinantes"), por
--    lote, pela mesma chave de uso único da 031 (ag_imp_carga). Cada contrato entra com o valor e o
--    dia de cada assinante e com cobrança MANUAL (o dono dá baixa no painel), junto com as cobranças
--    da planilha: as pagas (com o recebimento do clube) e as em aberto (as de vencimento passado
--    aparecem como vencidas, e o painel avisa ao marcar). Quem está ativo sem cobrança no Agenda
--    Serviço entra como "Pelo Agenda Serviço", com a observação "Conferir". Valor muito longe do
--    preço do plano ganha "Conferir valor". Número que já está no painel fica de fora (e é contado).
--    Tudo o que a importação cria leva o id do lote (imp_lote); ag_imp_assin_desfazer apaga o lote.
-- 2) Valor do clube: recebimento lançado num dia que veio do Agenda Serviço (mês levado para a
--    agenda) já está no valor do clube do relatório de lá: não soma de novo no relatório nem no
--    valor-hora da tela do Clube. O valor-hora do Clube passa a ser a mesma conta do relatório.
-- 3) Contratos: quem está com cobrança manual vencida aparece em "Inadimplentes".
-- 4) Carência do atraso (Configurações › Clube): quantos dias depois do vencimento o sistema passa
--    a tratar a mensalidade como atraso (aviso no site com "Pagar agora", aviso ao marcar no painel
--    e "Inadimplentes"). Serve para dar tempo de dar a baixa do que o Agenda Serviço cobrou no
--    cartão. A cobrança continua "vencida" desde o dia seguinte ao vencimento. 0 = como antes.
-- Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- 1) lotes
create table if not exists ag_imp_assin_lotes(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  arquivo text,
  posicao date not null,
  criado_em timestamptz not null default now(),
  fim_em timestamptz,
  desfeito_em timestamptz,
  resumo jsonb
);
create index if not exists ag_imp_assin_lotes_b on ag_imp_assin_lotes(barbearia_id, criado_em desc);
alter table ag_imp_assin_lotes enable row level security;
revoke all on ag_imp_assin_lotes from public, anon, authenticated;

alter table ag_assinantes  add column if not exists imp_lote uuid references ag_imp_assin_lotes(id) on delete set null;
alter table ag_cobrancas   add column if not exists imp_lote uuid references ag_imp_assin_lotes(id) on delete set null;
alter table ag_clube_receb add column if not exists imp_lote uuid references ag_imp_assin_lotes(id) on delete set null;
alter table ag_clientes    add column if not exists imp_lote uuid references ag_imp_assin_lotes(id) on delete set null;
create index if not exists ag_assinantes_imp_lote  on ag_assinantes(imp_lote)  where imp_lote is not null;
create index if not exists ag_cobrancas_imp_lote   on ag_cobrancas(imp_lote)   where imp_lote is not null;
create index if not exists ag_clube_receb_imp_lote on ag_clube_receb(imp_lote) where imp_lote is not null;
create index if not exists ag_clientes_imp_lote    on ag_clientes(imp_lote)    where imp_lote is not null;

-- abre (ou retoma) o lote: d = {posicao: 'AAAA-MM-DD' (data da planilha), arquivo}
create or replace function ag_imp_assin_lote(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_pos date := ag_cob_data(d->>'posicao');
  v_arq text := left(nullif(btrim(coalesce(d->>'arquivo','')),''), 120);
  l ag_imp_assin_lotes;
begin
  if v_pos is null or v_pos > ag_hoje() or v_pos < ag_hoje() - 60 then
    return jsonb_build_object('ok', false, 'motivo', 'posicao'); end if;
  select * into l from ag_imp_assin_lotes
   where barbearia_id = b and fim_em is null and desfeito_em is null
   order by criado_em desc limit 1 for update;
  if l.id is not null then
    -- um lote que parou no meio só continua com a mesma planilha
    if l.posicao <> v_pos or l.arquivo is distinct from v_arq then
      return jsonb_build_object('ok', false, 'motivo', 'lote_aberto'); end if;
    return jsonb_build_object('ok', true, 'lote', l.id, 'retomado', true);
  end if;
  insert into ag_imp_assin_lotes(barbearia_id, arquivo, posicao) values (b, v_arq, v_pos) returning * into l;
  return jsonb_build_object('ok', true, 'lote', l.id, 'retomado', false);
end; $$;

-- uma parte do lote (até 200 assinantes). Erro em qualquer assinante desfaz a parte inteira.
-- d = {lote, pessoas: [{telefone, nome, plano, valor, dia, desde, importado, cobranca, forma_pagamento, obs,
--      cobrancas: [{vencimento, valor, status: paga|aberta, pago_em, forma_nome}]}]}
-- Devolve as contagens e, para quem ficou de fora, só a posição na parte e o motivo (nada de nome ou telefone).
create or replace function ag_imp_assin_parte(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  l ag_imp_assin_lotes; p jsonb; c jsonb; i int := -1; v_lote uuid;
  v_tel text; v_ch text; v_nome text; v_pl uuid; v_pn text; v_preco numeric; v_val numeric; v_dia int;
  v_desde date; v_imp boolean; v_cob text; v_fp text; v_obs text;
  v_venc date; v_cv numeric; v_st text; v_pg date; v_fn text; v_comp date; v_rid uuid; v_k int; v_comps date[];
  n_cri int := 0; n_cli int := 0; n_pg int := 0; n_ab int := 0; n_rc int := 0;
  s_pg numeric := 0; s_ab numeric := 0; s_rc numeric := 0;
  v_pul jsonb := '[]'::jsonb;
begin
  begin
    v_lote := (d->>'lote')::uuid;
  exception when others then v_lote := null;
  end;
  select * into l from ag_imp_assin_lotes where id = v_lote and barbearia_id = b for update;
  if l.id is null or l.fim_em is not null or l.desfeito_em is not null then
    return jsonb_build_object('ok', false, 'motivo', 'lote'); end if;
  if jsonb_typeof(d->'pessoas') is distinct from 'array' or jsonb_array_length(d->'pessoas') not between 1 and 200 then
    return jsonb_build_object('ok', false, 'motivo', 'pessoas'); end if;

  for p in select x from jsonb_array_elements(d->'pessoas') x loop
    i := i + 1;
    if jsonb_typeof(p) is distinct from 'object' then raise exception 'motivo:pessoa (posição %)', i; end if;
    v_tel := left(btrim(coalesce(p->>'telefone','')), 30);
    v_ch := ag_chave(v_tel);
    if length(v_ch) < 10 then raise exception 'motivo:telefone (posição %)', i; end if;
    -- número que já está no painel (contrato ativo, encerrado ou excluído) ou num plano de outro assinante: fica de fora
    if exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = v_ch) then
      v_pul := v_pul || jsonb_build_array(jsonb_build_object('i', i, 'motivo',
        case when exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = v_ch and s.imp_lote = l.id)
             then 'ja_importado' else 'ja_no_painel' end));
      continue;
    end if;
    if exists(select 1 from ag_assinante_fones f where f.barbearia_id = b and f.telefone_chave = v_ch) then
      v_pul := v_pul || jsonb_build_array(jsonb_build_object('i', i, 'motivo', 'outro_plano'));
      continue;
    end if;

    v_nome := nullif(left(regexp_replace(btrim(coalesce(p->>'nome','')), '\s+', ' ', 'g'), 120), '');
    v_pl := null; v_pn := null; v_preco := null;
    select x.id, x.nome, x.preco into v_pl, v_pn, v_preco from ag_planos x
     where x.barbearia_id = b
       and lower(regexp_replace(x.nome, '\s+', '', 'g')) = lower(regexp_replace(coalesce(p->>'plano',''), '\s+', '', 'g'))
     order by x.ativo desc, x.ordem, x.nome limit 1;
    if v_pl is null then raise exception 'motivo:plano (posição %)', i; end if;
    if coalesce(p->>'valor','') !~ '^\d{1,6}(\.\d{1,2})?$' then raise exception 'motivo:valor (posição %)', i; end if;
    v_val := round((p->>'valor')::numeric, 2);
    if v_val <= 0 then raise exception 'motivo:valor (posição %)', i; end if;
    if coalesce(p->>'dia','') !~ '^\d{1,2}$' or (p->>'dia')::int not between 1 and 31 then
      raise exception 'motivo:dia (posição %)', i; end if;
    v_dia := (p->>'dia')::int;
    v_desde := ag_cob_data(p->>'desde');
    if v_desde is null or v_desde > l.posicao or v_desde < l.posicao - 3660 then raise exception 'motivo:desde (posição %)', i; end if;
    v_imp := case p->>'importado' when 'true' then true when 'false' then false end;
    if v_imp is null then raise exception 'motivo:importado (posição %)', i; end if;
    v_cob := p->>'cobranca';
    if v_cob is null or v_cob not in ('manual','agenda_servico') then raise exception 'motivo:cobranca (posição %)', i; end if;
    v_fp := nullif(p->>'forma_pagamento','');
    if v_fp is not null and v_fp not in ('cartao_pix','pix','cartao','dinheiro','boleto') then
      raise exception 'motivo:forma_pagamento (posição %)', i; end if;
    v_obs := nullif(left(btrim(coalesce(p->>'obs','')), 200), '');
    if v_preco > 0 and (v_val >= v_preco * 1.5 or v_val <= v_preco * 0.5) then
      v_obs := concat_ws(' ', v_obs, 'Conferir valor (plano: R$ ' || replace(to_char(v_preco, 'FM999990.00'), '.', ',') || ').');
    end if;
    if p ? 'cobrancas' and jsonb_typeof(p->'cobrancas') is distinct from 'array' then
      raise exception 'motivo:cobrancas (posição %)', i; end if;
    if jsonb_array_length(coalesce(p->'cobrancas', '[]'::jsonb)) > 24 then raise exception 'motivo:cobrancas (posição %)', i; end if;
    if v_cob <> 'manual' and jsonb_array_length(coalesce(p->'cobrancas', '[]'::jsonb)) > 0 then
      raise exception 'motivo:cobranca_externa (posição %)', i; end if;

    insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, plano, plano_id, valor, dia_vencimento, desde,
                              status, obs, excluido, recorrencia, cobranca, forma_pagamento, qtd_cobrancas, importado, imp_lote)
    values (b, v_nome, v_tel, v_ch, v_pn, v_pl, v_val, v_dia, v_desde,
            'ativo', v_obs, false, 'mensal', v_cob, v_fp, null, v_imp, l.id);
    n_cri := n_cri + 1;
    -- ficha de cliente: só cria quando não existe (a que já existe fica como está)
    if not exists(select 1 from ag_clientes x where x.barbearia_id = b and x.chave = v_ch) then
      insert into ag_clientes(barbearia_id, nome, telefone, chave, imp_lote) values (b, v_nome, v_tel, v_ch, l.id);
      n_cli := n_cli + 1;
    end if;

    v_comps := '{}';
    for c in select x from jsonb_array_elements(coalesce(p->'cobrancas', '[]'::jsonb)) x loop
      v_venc := ag_cob_data(c->>'vencimento');
      if v_venc is null or v_venc < l.posicao - 400 or v_venc > l.posicao + 62 then
        raise exception 'motivo:vencimento (posição %)', i; end if;
      if coalesce(c->>'valor','') !~ '^\d{1,6}(\.\d{1,2})?$' then raise exception 'motivo:valor (posição %)', i; end if;
      v_cv := round((c->>'valor')::numeric, 2);
      v_st := c->>'status';
      if v_st is null or v_st not in ('paga','aberta') then raise exception 'motivo:status (posição %)', i; end if;
      v_comp := ag_mes(v_venc);
      if v_comp = any(v_comps) then raise exception 'motivo:competencia_repetida (posição %)', i; end if;
      v_comps := v_comps || v_comp;
      v_pg := null; v_fn := null; v_rid := null;
      if v_st = 'paga' then
        v_pg := ag_cob_data(c->>'pago_em');
        if v_pg is null or v_pg > l.posicao or v_pg < l.posicao - 400 then raise exception 'motivo:pago_em (posição %)', i; end if;
        v_fn := nullif(left(btrim(coalesce(c->>'forma_nome','')), 60), '');
        if v_cv > 0 then
          insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao, imp_lote)
          values (b, v_pg, v_cv, v_ch, v_fn, 'Mensalidade ' || to_char(v_comp, 'MM/YYYY'), l.id)
          returning id into v_rid;
          n_rc := n_rc + 1; s_rc := s_rc + v_cv;
        end if;
        n_pg := n_pg + 1; s_pg := s_pg + v_cv;
      else
        n_ab := n_ab + 1; s_ab := s_ab + v_cv;
      end if;
      -- igual ao que o contrato calcularia? então "desfazer" o pagamento volta para o cálculo do contrato;
      -- se não for (outro valor, outro dia, mês antes do contrato), a cobrança fica gravada como veio
      v_k := ag_midx(v_comp) - ag_midx(v_desde);
      insert into ag_cobrancas(barbearia_id, assinante_chave, tipo, competencia, vencimento, valor, status,
                               pago_em, forma_nome, receb_id, editada, imp_lote)
      values (b, v_ch, 'mensalidade', v_comp, v_venc, v_cv, v_st, v_pg, v_fn, v_rid,
              not (v_k >= 0 and v_cv = v_val and v_venc = ag_cob_venc(v_desde, v_dia, 1, v_k, v_imp)), l.id);
    end loop;
  end loop;

  return jsonb_build_object('ok', true, 'criados', n_cri, 'clientes_novos', n_cli,
    'pagas', n_pg, 'valor_pagas', s_pg, 'abertas', n_ab, 'valor_abertas', s_ab,
    'recebimentos', n_rc, 'valor_recebimentos', s_rc, 'pulados', v_pul);
end; $$;

-- o que existe hoje no banco com o id do lote (contagens e somas)
create or replace function ag_imp_assin_totais(b uuid, p_lote uuid) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'assinantes', (select count(*) from ag_assinantes s where s.barbearia_id = b and s.imp_lote = p_lote),
    'manual', (select count(*) from ag_assinantes s where s.barbearia_id = b and s.imp_lote = p_lote and s.cobranca = 'manual'),
    'agenda_servico', (select count(*) from ag_assinantes s where s.barbearia_id = b and s.imp_lote = p_lote and s.cobranca = 'agenda_servico'),
    'conferir_valor', (select count(*) from ag_assinantes s where s.barbearia_id = b and s.imp_lote = p_lote and s.obs like '%Conferir valor%'),
    'valor_mensal', (select coalesce(sum(s.valor), 0) from ag_assinantes s where s.barbearia_id = b and s.imp_lote = p_lote),
    'clientes_novos', (select count(*) from ag_clientes x where x.barbearia_id = b and x.imp_lote = p_lote),
    'pagas', (select count(*) from ag_cobrancas c where c.barbearia_id = b and c.imp_lote = p_lote and c.status = 'paga'),
    'valor_pagas', (select coalesce(sum(c.valor), 0) from ag_cobrancas c where c.barbearia_id = b and c.imp_lote = p_lote and c.status = 'paga'),
    'abertas', (select count(*) from ag_cobrancas c where c.barbearia_id = b and c.imp_lote = p_lote and c.status = 'aberta'),
    'valor_abertas', (select coalesce(sum(c.valor), 0) from ag_cobrancas c where c.barbearia_id = b and c.imp_lote = p_lote and c.status = 'aberta'),
    'vencidas', (select count(*) from ag_cobrancas c where c.barbearia_id = b and c.imp_lote = p_lote and c.status = 'aberta'
                    and c.vencimento < ag_hoje()),
    'canceladas', (select count(*) from ag_cobrancas c where c.barbearia_id = b and c.imp_lote = p_lote and c.status = 'cancelada'),
    'recebimentos', (select count(*) from ag_clube_receb r where r.barbearia_id = b and r.imp_lote = p_lote),
    'valor_recebimentos', (select coalesce(sum(r.valor), 0) from ag_clube_receb r where r.barbearia_id = b and r.imp_lote = p_lote)) $$;

-- fecha o lote e guarda o resumo (chamar de novo só devolve o resumo guardado e o de agora)
create or replace function ag_imp_assin_fim(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare l ag_imp_assin_lotes; v_lote uuid; v jsonb;
begin
  begin
    v_lote := (d->>'lote')::uuid;
  exception when others then v_lote := null;
  end;
  select * into l from ag_imp_assin_lotes where id = v_lote and barbearia_id = b for update;
  if l.id is null or l.desfeito_em is not null then return jsonb_build_object('ok', false, 'motivo', 'lote'); end if;
  v := ag_imp_assin_totais(b, l.id);
  if l.fim_em is null then
    update ag_imp_assin_lotes set fim_em = now(), resumo = v where id = l.id;
  end if;
  return jsonb_build_object('ok', true, 'lote', l.id, 'resumo', v, 'resumo_gravado', coalesce(l.resumo, v));
end; $$;

-- desfaz um lote inteiro (só quem cuida do banco: não é chamada pelo painel nem pela internet).
-- Se o painel já mexeu nesses contratos (baixa, cobrança nova, telefone extra, edição, cobrança cancelada,
-- horário do clube marcado depois), recusa e diz quantas coisas; p_forcar = true apaga mesmo assim.
create or replace function ag_imp_assin_desfazer(b uuid, p_lote uuid, p_forcar boolean default false) returns jsonb
language plpgsql set search_path = public as $$
declare l ag_imp_assin_lotes; v_chs text[]; v_mex int := 0; v_agora jsonb; n_a int; n_c int; n_r int; n_cl int;
begin
  select * into l from ag_imp_assin_lotes where id = p_lote and barbearia_id = b for update;
  if l.id is null then return jsonb_build_object('ok', false, 'motivo', 'lote'); end if;
  if l.desfeito_em is not null then return jsonb_build_object('ok', false, 'motivo', 'ja_desfeito'); end if;
  select coalesce(array_agg(s.telefone_chave), '{}') into v_chs from ag_assinantes s where s.barbearia_id = b and s.imp_lote = p_lote;
  v_agora := ag_imp_assin_totais(b, p_lote);
  v_mex := (select count(*) from ag_cobrancas c where c.barbearia_id = b and c.assinante_chave = any(v_chs) and c.imp_lote is distinct from p_lote)
         + (select count(*) from ag_clube_receb r where r.barbearia_id = b and r.assinante_chave = any(v_chs) and r.imp_lote is distinct from p_lote)
         + (select count(*) from ag_assinante_fones f join ag_assinantes s on s.id = f.assinante_id
             where s.barbearia_id = b and s.imp_lote = p_lote)
         + (v_agora->>'canceladas')::int
         + (select count(*) from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = any(v_chs)
             and g.is_clube and g.criado_em > l.criado_em)
         + case when l.fim_em is null then 0 else
             (select count(*) from ag_assinantes s where s.barbearia_id = b and s.imp_lote = p_lote and s.atualizado_em > l.fim_em)
             + abs((l.resumo->>'pagas')::int - (v_agora->>'pagas')::int)
             + abs((l.resumo->>'abertas')::int - (v_agora->>'abertas')::int)
             + abs((l.resumo->>'recebimentos')::int - (v_agora->>'recebimentos')::int) end;
  if v_mex > 0 and not p_forcar then
    return jsonb_build_object('ok', false, 'motivo', 'mexido', 'qtd', v_mex);
  end if;
  delete from ag_cobrancas c where c.barbearia_id = b and (c.imp_lote = p_lote or (p_forcar and c.assinante_chave = any(v_chs)));
  get diagnostics n_c = row_count;
  delete from ag_clube_receb r where r.barbearia_id = b and (r.imp_lote = p_lote or (p_forcar and r.assinante_chave = any(v_chs)));
  get diagnostics n_r = row_count;
  delete from ag_assinantes s where s.barbearia_id = b and s.imp_lote = p_lote;   -- os telefones extras saem junto
  get diagnostics n_a = row_count;
  -- ficha de cliente criada pela importação: sai, a não ser que o cliente já tenha horário ou a ficha tenha mudado
  delete from ag_clientes x where x.barbearia_id = b and x.imp_lote = p_lote
     and not exists(select 1 from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = x.chave)
     and (l.fim_em is null or x.atualizado_em <= l.fim_em);
  get diagnostics n_cl = row_count;
  update ag_clientes set imp_lote = null where barbearia_id = b and imp_lote = p_lote;
  update ag_imp_assin_lotes set desfeito_em = now() where id = p_lote;
  return jsonb_build_object('ok', true, 'assinantes', n_a, 'cobrancas', n_c, 'recebimentos', n_r, 'clientes', n_cl,
                            'mexido', v_mex);
end; $$;

-- ---------------------------------------------------------------- 2) valor do clube
-- registrado = recebimentos lançados no período; coberto = os lançados em dias que vieram do Agenda Serviço
-- (mês levado para a agenda), que já estão no valor do clube de lá; valor = o que entra no valor-hora.
create or replace function ag_clube_pool(b uuid, p_de date, p_ate date) returns jsonb
language sql stable set search_path = public as $$
  with r as (
    select coalesce(sum(x.valor), 0) reg,
           coalesce(sum(x.valor) filter (where exists(select 1 from ag_imp_meses m
                                                       where m.barbearia_id = b and m.na_agenda
                                                         and x.data between m.inicio and m.fim)), 0) cob
      from ag_clube_receb x where x.barbearia_id = b and x.data between p_de and p_ate
  ), a as (select ag_imp_clube_periodo(b, p_de, p_ate) v)
  select jsonb_build_object('registrado', r.reg, 'coberto', r.cob, 'fora', r.reg - r.cob,
                            'agenda_servico', a.v, 'valor', r.reg - r.cob + a.v)
    from r cross join a $$;

-- ---------------------------------------------------------------- 4) carência do atraso
alter table ag_config add column if not exists atraso_carencia int not null default 0
  check (atraso_carencia between 0 and 30);

-- ============================================================================
-- Funções que já existiam, com a mudança da 033
-- ============================================================================

-- a chave de uso único também carrega a lista de assinantes (lote, partes e fim) (base: 031_importado.sql)
create or replace function ag_imp_carga(p_barbearia uuid, p_chave text, p_acao text, d jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k ag_imp_chave;
begin
  select * into k from ag_imp_chave where barbearia_id = p_barbearia;
  if k.barbearia_id is null or k.expira_em <= now() or coalesce(length(p_chave), 0) < 32
     or k.chave_hash <> encode(sha256(convert_to(p_chave, 'UTF8')), 'hex') then
    return jsonb_build_object('ok', false, 'motivo', 'chave');
  end if;
  case p_acao
    when 'mes'    then return ag_imp_mes_criar(p_barbearia, coalesce(d, '{}'::jsonb));
    when 'linhas' then return ag_imp_linhas(p_barbearia, coalesce(d, '{}'::jsonb));
    when 'assin_lote'  then return ag_imp_assin_lote(p_barbearia, coalesce(d, '{}'::jsonb));
    when 'assin_parte' then
      begin
        return ag_imp_assin_parte(p_barbearia, coalesce(d, '{}'::jsonb));
      exception when others then   -- a parte inteira volta atrás; o motivo diz a posição, nunca o nome
        return jsonb_build_object('ok', false, 'motivo',
          case when sqlerrm like 'motivo:%' then substr(sqlerrm, 8) else 'erro ' || sqlstate end);
      end;
    when 'assin_fim'   then return ag_imp_assin_fim(p_barbearia, coalesce(d, '{}'::jsonb));
    when 'fim'    then
      delete from ag_imp_chave where barbearia_id = p_barbearia;
      return jsonb_build_object('ok', true);
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

-- recebimento do clube lançado em dia que veio do Agenda Serviço não soma de novo (base: 032_comandas_importadas.sql)
create or replace function ag_x_relatorio(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  v_de date := coalesce(nullif(d->>'de','')::date, date_trunc('month', ag_hoje())::date);
  v_ate date := coalesce(nullif(d->>'ate','')::date, ag_hoje());
  v_agora timestamp := ag_agora();
  v_reg numeric; v_as numeric; v_pool numeric; v_horas numeric; v_vh numeric; v_cp jsonb;
  v_serv numeric; v_prod numeric; v_taxas numeric; v_com numeric;
  v_barbs jsonb; v_formas jsonb; v_top jsonb; v_cont jsonb;
begin
  if v_ate < v_de then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  -- 032: as horas de clube das comandas do Agenda Serviço contam; o dinheiro do clube daquele mês
  -- (página 1 do relatório de lá) entra junto, proporcional às horas de clube do período.
  -- 033: recebimento lançado num dia que veio do Agenda Serviço já está nesse valor: não soma de novo
  v_cp := ag_clube_pool(b, v_de, v_ate);
  v_reg := (v_cp->>'registrado')::numeric;
  v_as := (v_cp->>'agenda_servico')::numeric;
  v_pool := coalesce(nullif(d->>'clube_recebido','')::numeric, (v_cp->>'valor')::numeric);

  select coalesce(sum(i.duracao_min),0) / 60.0 into v_horas
    from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
   where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube
     and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora));
  v_vh := case when v_horas > 0 then v_pool / v_horas else 0 end;

  select coalesce(sum(i.valor_final),0) into v_serv
    from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
   where g.barbearia_id = b and g.data between v_de and v_ate and g.status = 'concluido' and not i.is_clube;
  select coalesce(sum(valor_final),0) into v_prod from ag_vendas_produtos where barbearia_id = b and data between v_de and v_ate;
  select coalesce(sum(taxa_valor),0) into v_taxas from ag_pagamentos where barbearia_id = b and data between v_de and v_ate;

  select coalesce(jsonb_agg(jsonb_build_object(
      'barbeiro_id', x.id, 'nome', coalesce(x.apelido, x.nome), 'ativo', x.ativo,
      'atendimentos', x.atend, 'servicos', x.serv, 'comissao_servicos', x.com_serv,
      'produtos', x.prod, 'comissao_produtos', x.com_prod,
      'horas_clube', round(x.horas, 2), 'fatia_clube', round(x.horas * v_vh, 2), 'pct_clube', x.pct_clube,
      'comissao_clube', round(x.horas * v_vh * x.pct_clube / 100, 2),
      'total_comissao', round(x.com_serv + x.com_prod + x.horas * v_vh * x.pct_clube / 100, 2))
      order by (x.serv + x.prod + x.horas * v_vh) desc, x.ordem), '[]'::jsonb) into v_barbs
  from (
    select br.id, br.nome, br.apelido, br.ativo, br.ordem, br.comissao_clube pct_clube,
      (select count(*) from ag_agendamentos g where g.barbeiro_id = br.id and g.data between v_de and v_ate
          and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))) atend,
      (select coalesce(sum(i.valor_final),0) from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and g.status = 'concluido' and not i.is_clube) serv,
      (select coalesce(sum(i.comissao_valor),0) from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and g.status = 'concluido' and not i.is_clube) com_serv,
      (select coalesce(sum(v.valor_final),0) from ag_vendas_produtos v where v.barbeiro_id = br.id and v.data between v_de and v_ate) prod,
      (select coalesce(sum(v.comissao_valor),0) from ag_vendas_produtos v where v.barbeiro_id = br.id and v.data between v_de and v_ate) com_prod,
      (select coalesce(sum(i.duracao_min),0) / 60.0 from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and i.is_clube
            and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))) horas
      from ag_barbeiros br where br.barbearia_id = b
  ) x
  where x.ativo or x.atend > 0 or x.serv > 0 or x.prod > 0 or x.horas > 0;
  select coalesce(sum((e->>'total_comissao')::numeric),0) into v_com from jsonb_array_elements(v_barbs) e;

  select coalesce(jsonb_agg(jsonb_build_object('forma',z.forma_nome,'valor',z.v,'taxa',z.t,'liquido',z.v - z.t,'qtd',z.n)
         order by z.v desc), '[]'::jsonb) into v_formas
    from (select forma_nome, sum(valor) v, sum(taxa_valor) t, count(*) n from ag_pagamentos
           where barbearia_id = b and data between v_de and v_ate group by forma_nome) z;

  select coalesce(jsonb_agg(jsonb_build_object('nome',z.nome,'qtd',z.n,'valor',z.v,'clube',z.cl) order by z.n desc, z.v desc), '[]'::jsonb)
    into v_top
    from (select i.nome, count(*) n, coalesce(sum(i.valor_final),0) v, bool_or(i.is_clube) cl
            from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
           where g.barbearia_id = b and g.data between v_de and v_ate
             and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
           group by i.nome order by count(*) desc limit 15) z;

  select jsonb_build_object(
     'total', count(*),
     'concluidos', count(*) filter (where g.status = 'concluido'),
     'confirmados', count(*) filter (where g.status = 'confirmado'),
     'cancelados', count(*) filter (where g.status = 'cancelado'),
     'faltas', count(*) filter (where g.status = 'nao_compareceu'),
     'pelo_site', count(*) filter (where g.origem = 'site'),
     'pelo_painel', count(*) filter (where g.origem = 'painel'),
     'do_agenda_servico', count(*) filter (where g.origem = 'agenda_servico'),
     'clube', count(*) filter (where g.is_clube and g.status in ('confirmado','concluido')),
     'fila', (select count(*) from ag_fila_espera f where f.barbearia_id = b
                and (f.criado_em at time zone 'America/Sao_Paulo')::date between v_de and v_ate),
     'novos_clientes', (select count(*) from ag_clientes cl where cl.barbearia_id = b
                and (cl.criado_em at time zone 'America/Sao_Paulo')::date between v_de and v_ate))
    into v_cont from ag_agendamentos g where g.barbearia_id = b and g.data between v_de and v_ate;

  return jsonb_build_object('ok', true, 'de', v_de, 'ate', v_ate,
    'bruto', v_serv + v_prod + v_pool, 'servicos', v_serv, 'produtos', v_prod,
    'clube', jsonb_build_object('registrado', v_reg, 'coberto', (v_cp->>'coberto')::numeric, 'agenda_servico', v_as, 'usado', v_pool, 'horas', round(v_horas, 2), 'valor_hora', round(v_vh, 2)),
    'taxas', v_taxas, 'comissoes', v_com, 'casa', v_serv + v_prod + v_pool - v_com - v_taxas,
    'barbeiros', v_barbs, 'formas', v_formas, 'top_servicos', v_top, 'contagem', v_cont,
    'desconta_taxa', (select comissao_desconta_taxa from ag_config where barbearia_id = b));
end; $$;

-- valor-hora do Clube = a mesma conta do relatório (valor do clube ÷ horas de clube, inclusive as do Agenda Serviço) (base: 032_comandas_importadas.sql)
create or replace function ag_x_clube_resumo(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  v_hoje date := ag_hoje(); v_agora timestamp := ag_agora();
  v_de date := coalesce(ag_cob_data(d->>'de'), ag_mes(ag_hoje()));
  v_ate date := coalesce(ag_cob_data(d->>'ate'), (ag_mes(ag_hoje()) + interval '1 month' - interval '1 day')::date);
  v_cob jsonb; v_uso jsonb; v_serv jsonb; v_pan jsonb; v_cont jsonb;
  v_receb numeric; v_prev numeric; v_min numeric; v_venc int; v_fim date; v_ini date; v_base date;
  v_cp jsonb; v_mint numeric; v_att int;
begin
  if v_ate < v_de or v_ate - v_de > 731 then return jsonb_build_object('ok',false,'motivo','periodo'); end if;

  -- 1) cobranças com vencimento no período
  select jsonb_build_object(
      'total',      jsonb_build_object('qtd', count(*) filter (where c.status <> 'cancelada'), 'valor', coalesce(sum(c.valor) filter (where c.status <> 'cancelada'), 0)),
      'recebidos',  jsonb_build_object('qtd', count(*) filter (where c.status = 'paga'),      'valor', coalesce(sum(c.valor) filter (where c.status = 'paga'), 0)),
      'a_receber',  jsonb_build_object('qtd', count(*) filter (where c.status = 'aberta'),    'valor', coalesce(sum(c.valor) filter (where c.status = 'aberta'), 0)),
      'vencidos',   jsonb_build_object('qtd', count(*) filter (where c.status = 'vencida'),   'valor', coalesce(sum(c.valor) filter (where c.status = 'vencida'), 0)),
      'externas',   jsonb_build_object('qtd', count(*) filter (where c.status = 'externa'),   'valor', coalesce(sum(c.valor) filter (where c.status = 'externa'), 0)),
      'novos',      jsonb_build_object('qtd', count(*) filter (where c.primeira and c.status <> 'cancelada'),
                                       'valor', coalesce(sum(c.valor) filter (where c.primeira and c.status <> 'cancelada'), 0)),
      'canceladas', jsonb_build_object('qtd', count(*) filter (where c.status = 'cancelada'), 'valor', coalesce(sum(c.valor) filter (where c.status = 'cancelada'), 0)))
    into v_cob from ag_cob_ciclos(b, v_de, v_ate) c;
  v_prev := (v_cob->'total'->>'valor')::numeric;

  -- 2) uso do clube: horas atendidas (mesma regra do relatório), atendimentos, clientes, retorno médio
  with g as (
    select g.id, g.cliente_chave ch, g.data, sum(i.duracao_min) mins
      from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
     where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube and g.imp_mes_id is null
       and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
     group by g.id, g.cliente_chave, g.data
  ), gap as (
    select x.data - lag(x.data) over (partition by x.ch order by x.data) dias from (select distinct ch, data from g) x
  )
  select jsonb_build_object('minutos', coalesce(sum(g.mins), 0), 'atendimentos', count(*), 'clientes', count(distinct g.ch),
           'retorno_dias', (select round(avg(gap.dias)::numeric, 1) from gap where gap.dias is not null))
    into v_uso from g;
  v_min := (v_uso->>'minutos')::numeric;
  -- 033: o valor-hora é o do relatório: valor do clube (sem contar em dobro o que veio do Agenda Serviço)
  -- ÷ horas de clube de todas as comandas do período, inclusive as levadas do Agenda Serviço
  v_cp := ag_clube_pool(b, v_de, v_ate);
  v_receb := (v_cp->>'registrado')::numeric;
  select coalesce(sum(i.duracao_min), 0), count(distinct g.id) into v_mint, v_att
    from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
   where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube
     and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora));
  v_uso := v_uso || jsonb_build_object(
    'recebido', v_receb, 'previsto', v_prev,
    'coberto', (v_cp->>'coberto')::numeric, 'agenda_servico', (v_cp->>'agenda_servico')::numeric,
    'valor_clube', (v_cp->>'valor')::numeric, 'minutos_total', v_mint, 'atendimentos_total', v_att,
    'valor_hora', case when v_mint > 0 then round((v_cp->>'valor')::numeric / (v_mint / 60.0), 2) else 0 end,
    'valor_hora_previsto', case when v_mint > 0 then round(v_prev / (v_mint / 60.0), 2) else 0 end,
    'frequencia', case when (v_uso->>'clientes')::int > 0 then round((v_uso->>'atendimentos')::numeric / (v_uso->>'clientes')::int, 1) else 0 end,
    'marcados', (select count(distinct g.id) from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
                  where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube and g.imp_mes_id is null
                    and g.status = 'confirmado' and (g.data + g.fim) > v_agora));

  -- 3) serviços do clube usados no período
  select coalesce(jsonb_agg(jsonb_build_object('nome', z.nome, 'qtd', z.n, 'minutos', z.m) order by z.n desc, z.nome), '[]'::jsonb)
    into v_serv
    from (select i.nome, count(*) n, sum(i.duracao_min) m
            from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
           where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube and g.imp_mes_id is null
             and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
           group by i.nome) z;

  -- 4) panorama dos 12 meses até o fim do período (no máximo até este mês)
  v_fim := least(ag_mes(v_ate), ag_mes(v_hoje));
  v_ini := (v_fim - interval '11 months')::date;
  -- antes da 1ª importação da lista, o sistema não sabia de todos os assinantes: esses meses ficam sem total
  select coalesce(min(coalesce(s.desde, v_hoje)) filter (where s.importado), min(coalesce(s.desde, v_hoje))) into v_base
    from ag_assinantes s where s.barbearia_id = b and not s.excluido;
  with m as (
    select gs::date ini, least((gs + interval '1 month' - interval '1 day')::date, v_hoje) fim
      from generate_series(v_ini::timestamp, v_fim::timestamp, interval '1 month') gs
  ), s as (
    select s.telefone_chave ch, coalesce(s.desde, v_hoje) desde, s.cancelado_em ce, s.status st, s.importado imp
      from ag_assinantes s where s.barbearia_id = b and not s.excluido
  ), cb as (
    select c.chave, c.vencimento, c.status, c.pago_em
      from ag_cob_ciclos(b, (v_ini - interval '2 months')::date, v_hoje) c
     where c.status <> 'cancelada' and (c.cobranca = 'manual' or c.tipo = 'avulsa')
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'mes', m.ini,
      'ativos', case when v_base is null or m.fim < v_base then null
                     else (select count(*) from s where s.desde <= m.fim and (s.ce is null or s.ce > m.fim)) end,
      'novos', (select count(*) from s where not s.imp and s.desde between m.ini and m.fim),
      'encerrados', (select count(*) from s where s.st = 'cancelado' and s.ce between m.ini and m.fim),
      'inadimplentes', (select count(distinct cb.chave) from cb where cb.vencimento < m.fim
                          and (cb.status <> 'paga' or cb.pago_em > m.fim))) order by m.ini), '[]'::jsonb)
    into v_pan from m;

  -- aviso: cobranças manuais vencidas (até 400 dias)
  select count(*) into v_venc from ag_cob_ciclos(b, v_hoje - 400, v_hoje - 1) c where c.status = 'vencida';

  select jsonb_build_object(
      'ativos', count(*) filter (where s.status = 'ativo'),
      'inadimplentes', count(*) filter (where s.status = 'inadimplente'),
      'pausados', count(*) filter (where s.status = 'pausado'),
      'cancelados', count(*) filter (where s.status = 'cancelado'),
      'manual', count(*) filter (where s.status <> 'cancelado' and s.cobranca = 'manual'),
      'agenda_servico', count(*) filter (where s.status <> 'cancelado' and s.cobranca = 'agenda_servico'),
      'mensal', coalesce(sum(coalesce(s.valor, p.preco)) filter (where s.status = 'ativo' and s.recorrencia = 'mensal'), 0))
    into v_cont from ag_assinantes s left join ag_planos p on p.id = s.plano_id where s.barbearia_id = b and not s.excluido;

  return jsonb_build_object('ok', true, 'de', v_de, 'ate', v_ate, 'hoje', v_hoje,
    'cobrancas', v_cob, 'uso', v_uso, 'servicos', v_serv, 'panorama', v_pan, 'vencidas', v_venc, 'contratos', v_cont);
end; $$;

-- contrato ativo com mensalidade em atraso (passada a carência) aparece (e é contado) em "Inadimplentes" (base: 025_vagas_credito.sql)
create or replace function ag_x_assinantes(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare q text := nullif(btrim(coalesce(d->>'busca','')),''); dg text; v_st text := nullif(d->>'status',''); v jsonb;
  v_vm jsonb;   -- vencidas por contrato (chave -> quantidade), calculado uma vez só
  v_at jsonb;   -- só as vencidas há mais dias que a carência: é o que conta como atraso
  v_car int := coalesce((select g.atraso_carencia from ag_config g where g.barbearia_id = b), 0);
begin
  dg := regexp_replace(coalesce(q,''), '\D', '', 'g');
  select coalesce(jsonb_object_agg(z.chave, z.n), '{}'::jsonb),
         coalesce(jsonb_object_agg(z.chave, z.na) filter (where z.na > 0), '{}'::jsonb)
    into v_vm, v_at
    from (select c.chave, count(*) n, count(*) filter (where c.vencimento < ag_hoje() - v_car) na
            from ag_cob_ciclos(b, ag_hoje() - 400, ag_hoje() - 1) c
           where c.status = 'vencida' group by c.chave) z;
  select coalesce(jsonb_agg(z.j order by z.nm), '[]'::jsonb) into v from (
    select lower(coalesce(a.nome,'')) nm, jsonb_build_object('chave',a.telefone_chave,'nome',a.nome,'telefone',a.telefone,
      'fones',(select count(*) from ag_assinante_fones f where f.assinante_id = a.id),
      'plano_id',a.plano_id,'plano',coalesce(p.nome,a.plano),'valor',a.valor,'valor_mensal',coalesce(a.valor,p.preco),
      'dia_vencimento',a.dia_vencimento,'desde',a.desde,'status',a.status,'obs',a.obs,
      'recorrencia',a.recorrencia,'cobranca',a.cobranca,'forma_pagamento',a.forma_pagamento,'qtd_cobrancas',a.qtd_cobrancas,
      'pausado_desde',a.pausado_desde,'cancelado_em',a.cancelado_em,'importado',a.importado,
      'vencidas', coalesce((v_vm->>a.telefone_chave)::int, 0), 'atrasado', v_at ? a.telefone_chave,
      'clube_7d', (select count(*) from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = any(ag_chaves_plano(b, a.telefone_chave))
                     and g.is_clube and g.status = 'confirmado' and g.data >= ag_hoje() and g.data < ag_hoje() + 7),
      'ultimo_receb', (select max(r.data) from ag_clube_receb r where r.barbearia_id = b and r.assinante_chave = a.telefone_chave)) j
      from ag_assinantes a left join ag_planos p on p.id = a.plano_id
     where a.barbearia_id = b and not a.excluido
       and (v_st is null
            or (v_st = 'inadimplente' and (a.status = 'inadimplente' or (a.status = 'ativo' and v_at ? a.telefone_chave)))
            or (v_st = 'ativo' and a.status = 'ativo' and not v_at ? a.telefone_chave)
            or (v_st not in ('ativo','inadimplente') and a.status = v_st))
       and (q is null or a.nome ilike '%' || q || '%'
            or (length(dg) >= 8 and right(a.telefone_chave, 8) = right(dg, 8))
            or (length(dg) between 4 and 7 and a.telefone_chave like '%' || dg || '%')
            or exists(select 1 from ag_assinante_fones f where f.assinante_id = a.id
                         and (f.nome ilike '%' || q || '%'
                              or (length(dg) >= 8 and right(f.telefone_chave, 8) = right(dg, 8))
                              or (length(dg) between 4 and 7 and f.telefone_chave like '%' || dg || '%'))))
     order by lower(coalesce(a.nome,'')) limit 1500) z;
  return jsonb_build_object('ok', true, 'itens', v,
    'resumo', (select jsonb_build_object(
        'ativos', count(*) filter (where a2.status = 'ativo' and not v_at ? a2.telefone_chave),
        'inadimplentes', count(*) filter (where a2.status = 'inadimplente' or (a2.status = 'ativo' and v_at ? a2.telefone_chave)),
        'pausados', count(*) filter (where a2.status = 'pausado'),
        'cancelados', count(*) filter (where a2.status = 'cancelado'),
        'mensal', coalesce(sum(coalesce(a2.valor, p2.preco)) filter (where a2.status = 'ativo'), 0))
      from ag_assinantes a2 left join ag_planos p2 on p2.id = a2.plano_id
     where a2.barbearia_id = b and not a2.excluido));
end; $$;

-- a ficha diz se o contrato está em atraso (passada a carência) (base: 025_vagas_credito.sql)
create or replace function ag_x_assinante(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_ch text := nullif(d->>'chave',''); a record; v_chs text[]; v_hoje date := ag_hoje(); v_agora timestamp := ag_agora();
  v_de date := coalesce(ag_cob_data(d->>'de'), ag_mes(ag_hoje()));
  v_ate date := coalesce(ag_cob_data(d->>'ate'), (ag_mes(ag_hoje()) + interval '1 month' - interval '1 day')::date);
  v_uso jsonb; v_serv jsonb; v_cob jsonb; v_at jsonb; v_receb numeric; v_prev numeric; v_min numeric; v_feitas int;
begin
  if v_ate < v_de or v_ate - v_de > 731 then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  select s.*, coalesce(p.nome, s.plano) plano_nome, p.preco plano_preco into a
    from ag_assinantes s left join ag_planos p on p.id = s.plano_id
   where s.barbearia_id = b and s.telefone_chave = v_ch and not s.excluido;
  if not found then return jsonb_build_object('ok',false,'motivo','assinante'); end if;
  v_chs := ag_chaves_plano(b, v_ch);

  with g as (
    select g.id, g.data, sum(i.duracao_min) mins
      from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
     where g.barbearia_id = b and g.cliente_chave = any(v_chs) and g.data between v_de and v_ate and i.is_clube
       and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
     group by g.id, g.data
  ), gap as (
    select x.data - lag(x.data) over (order by x.data) dias from (select distinct data from g) x
  )
  select jsonb_build_object('minutos', coalesce(sum(g.mins), 0), 'atendimentos', count(*),
           'retorno_dias', (select round(avg(gap.dias)::numeric, 1) from gap where gap.dias is not null))
    into v_uso from g;
  v_min := (v_uso->>'minutos')::numeric;
  select coalesce(sum(r.valor), 0) into v_receb from ag_clube_receb r
   where r.barbearia_id = b and r.assinante_chave = v_ch and r.data between v_de and v_ate;
  select coalesce(sum(c.valor), 0) into v_prev from ag_cob_ciclos(b, v_de, v_ate, v_ch) c where c.status <> 'cancelada';
  v_uso := v_uso || jsonb_build_object('recebido', v_receb, 'previsto', v_prev,
    'valor_hora', case when v_min > 0 then round(v_receb / (v_min / 60.0), 2) else 0 end,
    'valor_hora_previsto', case when v_min > 0 then round(v_prev / (v_min / 60.0), 2) else 0 end,
    'semanas', greatest(1, round((v_ate - v_de + 1) / 7.0, 1)));

  select coalesce(jsonb_agg(jsonb_build_object('nome', z.nome, 'qtd', z.n) order by z.n desc, z.nome), '[]'::jsonb) into v_serv
    from (select i.nome, count(*) n from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
           where g.barbearia_id = b and g.cliente_chave = any(v_chs) and g.data between v_de and v_ate and i.is_clube
             and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
           group by i.nome) z;

  -- cobranças: até 2 anos para trás e os próximos 2 meses
  select coalesce(jsonb_agg(to_jsonb(z) order by z.vencimento desc), '[]'::jsonb) into v_cob
    from (select * from ag_cob_ciclos(b, greatest(coalesce(a.desde, v_hoje), v_hoje - 730), v_hoje + 62, v_ch) c
           order by c.vencimento desc limit 40) z;
  select count(*) into v_feitas from ag_cob_ciclos(b, coalesce(a.desde, v_hoje), v_hoje, v_ch) c where c.tipo = 'mensalidade';

  select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'data', z.data, 'inicio', to_char(z.inicio, 'HH24:MI'),
           'fim', to_char(z.fim, 'HH24:MI'), 'status', z.status, 'is_clube', z.is_clube, 'barbeiro', z.barbeiro, 'servicos', z.servicos, 'cliente', z.cliente)
           order by z.data desc, z.inicio desc), '[]'::jsonb) into v_at
    from (select g.id, g.data, g.inicio, g.fim, g.status, g.is_clube, coalesce(br.apelido, br.nome) barbeiro,
                 g.cliente_nome cliente,
                 (select string_agg(i.nome, ' + ' order by i.tipo desc, i.nome) from ag_agendamento_servicos i where i.agendamento_id = g.id) servicos
            from ag_agendamentos g join ag_barbeiros br on br.id = g.barbeiro_id
           where g.barbearia_id = b and g.cliente_chave = any(v_chs)
           order by g.data desc, g.inicio desc limit 40) z;

  return jsonb_build_object('ok', true, 'de', v_de, 'ate', v_ate, 'hoje', v_hoje,
    'assinante', jsonb_build_object('chave', a.telefone_chave, 'nome', a.nome, 'telefone', a.telefone, 'plano_id', a.plano_id,
       'plano', a.plano_nome, 'valor', a.valor, 'valor_mensal', coalesce(a.valor, a.plano_preco), 'dia_vencimento', a.dia_vencimento,
       'desde', a.desde, 'status', a.status, 'atrasado', (ag_atraso(b, a.telefone_chave) is not null), 'obs', a.obs, 'recorrencia', a.recorrencia, 'cobranca', a.cobranca,
       'forma_pagamento', a.forma_pagamento, 'qtd_cobrancas', a.qtd_cobrancas, 'pausado_desde', a.pausado_desde,
       'cancelado_em', a.cancelado_em, 'importado', a.importado, 'cobrancas_feitas', v_feitas,
       'clube_7d', (select count(*) from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = any(v_chs)
                     and g.is_clube and g.status = 'confirmado' and g.data >= v_hoje and g.data < v_hoje + 7)),
    'uso', v_uso, 'servicos', v_serv, 'cobrancas', v_cob, 'atendimentos', v_at,
    'fones', (select coalesce(jsonb_agg(jsonb_build_object('nome', f.nome, 'telefone', f.telefone,
                'chave', f.telefone_chave) order by f.criado_em), '[]'::jsonb)
                from ag_assinante_fones f where f.assinante_id = a.id));
end; $$;

-- atraso só depois da carência (Configurações › Clube); 0 = no dia seguinte ao vencimento, como antes (base: 025_vagas_credito.sql)
create or replace function ag_atraso(b uuid, p_chave text) returns jsonb
language sql stable set search_path = public as $$
  with s as (
    select s.status, s.recorrencia from ag_assinantes s
     where s.barbearia_id = b and s.telefone_chave = ag_titular(b, p_chave) and not s.excluido
     order by (s.status = 'inadimplente') desc, (s.status = 'ativo') desc
     limit 1
  ), v as (
    select count(*)::int qtd, coalesce(sum(x.valor), 0)::numeric(10,2) valor, min(x.vencimento) venc
      from ag_cob_ciclos(b, ag_hoje() - 400,
                         ag_hoje() - 1 - coalesce((select g.atraso_carencia from ag_config g where g.barbearia_id = b), 0),
                         ag_titular(b, p_chave)) x
     where x.status = 'vencida'
  )
  select case when s.status = 'inadimplente' or v.qtd > 0 then
           jsonb_build_object('contrato', s.status, 'qtd', v.qtd, 'valor', v.valor,
                              'vencimento', v.venc, 'dias', ag_hoje() - v.venc,
                              'recorrencia', coalesce(s.recorrencia, 'mensal')) end
    from s cross join v $$;

-- grava a carência do atraso (0 a 30 dias) (base: 026_um_servico_clube.sql)
create or replace function ag_x_config_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_link text := nullif(btrim(coalesce(d->>'clube_link_pagamento','')),'');
  v_ig text := nullif(btrim(coalesce(d->>'instagram','')),'');
  v_wa text := nullif(btrim(coalesce(d->>'whatsapp','')),'');
  v_ptipo text; v_pix text;
begin
  if v_link is not null and ag_link_ok(v_link) is null then
    return jsonb_build_object('ok',false,'motivo','link'); end if;
  if v_ig is not null and ag_instagram_ok(v_ig) is null then
    return jsonb_build_object('ok',false,'motivo','instagram'); end if;
  if v_wa is not null and ag_whatsapp_ok(v_wa) is null then
    return jsonb_build_object('ok',false,'motivo','whatsapp'); end if;
  if d ? 'clube_limite_por' and coalesce(d->>'clube_limite_por', '') not in ('pessoa', 'plano') then
    return jsonb_build_object('ok',false,'motivo','clube_limite_por'); end if;
  if d ? 'receber_mandar' and coalesce(d->>'receber_mandar', '') not in ('link', 'pix', 'os_dois') then
    return jsonb_build_object('ok',false,'motivo','receber_mandar'); end if;
  if d ? 'credito_dias' and coalesce(ag_int(d->>'credito_dias'), 0) not between 1 and 365 then
    return jsonb_build_object('ok',false,'motivo','credito_dias'); end if;
  v_ptipo := case when d ? 'receber_pix_tipo' then nullif(d->>'receber_pix_tipo', '')
                  else (select receber_pix_tipo from ag_config where barbearia_id = b) end;
  if v_ptipo is not null and v_ptipo not in ('cpf', 'cnpj', 'celular', 'email', 'aleatoria') then
    return jsonb_build_object('ok',false,'motivo','pix_tipo'); end if;
  if d ? 'receber_pix_chave' or d ? 'receber_pix_tipo' then
    v_pix := nullif(btrim(coalesce(case when d ? 'receber_pix_chave' then d->>'receber_pix_chave'
               else (select receber_pix_chave from ag_config where barbearia_id = b) end, '')), '');
    if v_pix is not null then
      v_pix := ag_pix_chave_ok(v_ptipo, v_pix);
      if v_pix is null then return jsonb_build_object('ok',false,'motivo','pix_chave'); end if;
    end if;
  end if;
  update ag_config set
    fechamento = coalesce(nullif(d->>'fechamento','')::time, fechamento),
    passo_min = least(greatest(coalesce(nullif(d->>'passo_min','')::int, passo_min), 5), 120),
    clube_limite = greatest(coalesce(nullif(d->>'clube_limite','')::int, clube_limite), 0),
    clube_janela_dias = greatest(coalesce(nullif(d->>'clube_janela_dias','')::int, clube_janela_dias), 1),
    antecedencia_min = greatest(coalesce(nullif(d->>'antecedencia_min','')::int, antecedencia_min), 0),
    cancelar_antecedencia_min = greatest(coalesce(nullif(d->>'cancelar_antecedencia_min','')::int, cancelar_antecedencia_min), 0),
    remarcar_antecedencia_min = greatest(coalesce(nullif(d->>'remarcar_antecedencia_min','')::int, remarcar_antecedencia_min), 0),
    cancel_em_cima_min = least(greatest(coalesce(nullif(d->>'cancel_em_cima_min','')::int, cancel_em_cima_min), 0), 10080),
    fila_ativa = coalesce((d->>'fila_ativa')::boolean, fila_ativa),
    fila_limite_dia = least(greatest(coalesce(nullif(d->>'fila_limite_dia','')::int, fila_limite_dia), 1), 50),
    dias_a_frente = least(greatest(coalesce(nullif(d->>'dias_a_frente','')::int, dias_a_frente), 1), 120),
    comissao_desconta_taxa = coalesce((d->>'comissao_desconta_taxa')::boolean, comissao_desconta_taxa),
    barbearia_nome = coalesce(nullif(btrim(coalesce(d->>'barbearia_nome','')),''), barbearia_nome),
    clube_link_pagamento = case when d ? 'clube_link_pagamento' then ag_link_ok(v_link) else clube_link_pagamento end,
    atraso_site = coalesce((d->>'atraso_site')::boolean, atraso_site),
    atraso_dias_max = least(greatest(coalesce(nullif(d->>'atraso_dias_max','')::int, atraso_dias_max), 0), 365),
    atraso_carencia = least(greatest(coalesce(nullif(d->>'atraso_carencia','')::int, atraso_carencia), 0), 30),
    instagram = case when d ? 'instagram' then ag_instagram_ok(v_ig) else instagram end,
    whatsapp = case when d ? 'whatsapp' then ag_whatsapp_ok(v_wa) else whatsapp end,
    desconto_clube_atraso = coalesce((d->>'desconto_clube_atraso')::boolean, desconto_clube_atraso),
    credito_ativo = coalesce((d->>'credito_ativo')::boolean, credito_ativo),
    credito_dias = coalesce(ag_int(d->>'credito_dias'), credito_dias),
    clube_limite_por = coalesce(nullif(d->>'clube_limite_por', ''), clube_limite_por),
    clube_um_servico = coalesce((d->>'clube_um_servico')::boolean, clube_um_servico),
    receber_pix_tipo = case when d ? 'receber_pix_tipo' then v_ptipo else receber_pix_tipo end,
    receber_pix_chave = case when d ? 'receber_pix_chave' or d ? 'receber_pix_tipo' then v_pix else receber_pix_chave end,
    receber_pix_nome = case when d ? 'receber_pix_nome'
                         then left(nullif(btrim(coalesce(d->>'receber_pix_nome', '')), ''), 25) else receber_pix_nome end,
    receber_pix_cidade = case when d ? 'receber_pix_cidade'
                           then left(nullif(btrim(coalesce(d->>'receber_pix_cidade', '')), ''), 15) else receber_pix_cidade end,
    receber_texto = case when d ? 'receber_texto'
                      then left(nullif(btrim(coalesce(d->>'receber_texto', '')), ''), 1500) else receber_texto end,
    receber_mandar = coalesce(nullif(d->>'receber_mandar', ''), receber_mandar),
    atualizado_em = now()
  where barbearia_id = b;
  return jsonb_build_object('ok', true);
end; $$;

-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
-- Nenhuma destas é pública: o carregador passa pelo ag_imp_carga (chave de uso único); o resto é interno.
revoke all on function ag_imp_assin_lote(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_imp_assin_parte(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_imp_assin_totais(uuid, uuid) from public, anon, authenticated;
revoke all on function ag_imp_assin_fim(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_imp_assin_desfazer(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function ag_clube_pool(uuid, date, date) from public, anon, authenticated;
-- a única porta de fora continua sendo esta (como na 031)
revoke all on function ag_imp_carga(uuid, text, text, jsonb) from public;
grant execute on function ag_imp_carga(uuid, text, text, jsonb) to anon, authenticated;
