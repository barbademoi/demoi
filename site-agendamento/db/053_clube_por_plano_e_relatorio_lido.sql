-- ============================================================================
-- 053: DIVISÃO DO CLUBE POR PLANO + RELATÓRIO LIDO NO AGENDA SERVIÇO
--
-- 1) No Agenda Serviço cada plano do clube tem o próprio bolo e o próprio valor-hora: o que entrou das
--    mensalidades de um plano é dividido pelas horas dos atendimentos de quem é daquele plano. Aqui era um bolo
--    só. Agora a divisão é por plano, com a opção de voltar ao bolo único em Configurações › Clube.
--      - o plano de cada mensalidade fica gravado no recebimento (ag_clube_receb.plano_id);
--      - o plano de cada atendimento é o do contrato do cliente (pelo telefone; sem telefone, pelo nome). Cliente
--        sem contrato aqui conta no plano mais simples que tem aquele serviço;
--      - serviço que não faz parte do plano do cliente não entra na divisão, como lá (o Relatório mostra quantos);
--      - dinheiro sem plano (valor digitado a mais, mês do relatório antigo, plano sem nenhum atendimento) é
--        dividido por todas as horas, como antes.
--    O valor do clube, as horas e o valor-hora médio não mudam: só a parte de cada profissional.
-- 2) Cada plano pode não pagar comissão (ag_planos.paga_comissao, ligado por padrão): a parte dele aparece na
--    fatia do profissional, mas não entra na comissão.
-- 3) A extensão lê a tela Relatório do Agenda Serviço (abas Total, Produtos e Assinaturas; sem nenhum cliente).
--    O painel guarda essa leitura em ag_rel_as: no Relatório desse mesmo período, a parte e a comissão do clube
--    de cada profissional são as de lá, enquanto o valor do clube for o mesmo. As vendas de produto que só
--    existem lá (feitas fora de comanda) podem ser lançadas aqui; tirar a leitura tira essas vendas.
--
-- Só mexe em ag_*. Pode rodar de novo. Nenhuma mensagem é enviada.
-- ============================================================================

-- ---------------------------------------------------------------- 1. colunas e tabela
alter table ag_config add column if not exists clube_divisao text not null default 'plano';
do $$ begin
  if not exists(select 1 from pg_constraint where conname = 'ag_config_clube_divisao') then
    alter table ag_config add constraint ag_config_clube_divisao check (clube_divisao in ('plano', 'unico'));
  end if;
end $$;
alter table ag_planos add column if not exists paga_comissao boolean not null default true;
alter table ag_clube_receb add column if not exists plano_id uuid references ag_planos(id) on delete set null;

create table if not exists ag_rel_as (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  inicio date not null,
  fim date not null,
  lido_em timestamptz not null default now(),
  arquivo text,
  partes jsonb not null default '[]'::jsonb,      -- [{nome, valor, comissao}]: a aba Assinaturas, por profissional
  planos jsonb not null default '[]'::jsonb,      -- [{nome, qtd, minutos}]
  criado_em timestamptz not null default now(),
  constraint ag_rel_as_periodo check (fim >= inicio),
  constraint ag_rel_as_unica unique (barbearia_id, inicio, fim)
);
alter table ag_rel_as enable row level security;
revoke all on ag_rel_as from public, anon, authenticated;

alter table ag_vendas_produtos add column if not exists rel_as uuid references ag_rel_as(id) on delete set null;
create index if not exists ag_vendas_produtos_rel_as on ag_vendas_produtos(rel_as) where rel_as is not null;

-- ---------------------------------------------------------------- 2. o plano de cada mensalidade
-- o contrato desse telefone; com mais de um, o de valor mais perto do que foi pago
create or replace function ag_clube_plano_de(b uuid, p_chave text, p_valor numeric) returns uuid
language sql stable set search_path = public as $$
  select a.plano_id
    from ag_assinantes a join ag_planos p on p.id = a.plano_id
   where a.barbearia_id = b and p_chave is not null
     and (a.telefone_chave = p_chave
          or exists(select 1 from ag_assinante_fones f where f.assinante_id = a.id and f.telefone_chave = p_chave))
   order by abs(coalesce(a.valor, p.preco, 0) - coalesce(p_valor, 0)), a.excluido, (a.status = 'cancelado'),
            (a.telefone_chave = p_chave) desc, a.desde desc nulls last, a.id
   limit 1
$$;
create or replace function ag_clube_receb_plano() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.plano_id is null and new.assinante_chave is not null then
    new.plano_id := ag_clube_plano_de(new.barbearia_id, new.assinante_chave, new.valor);
  end if;
  return new;
end; $$;
drop trigger if exists ag_clube_receb_plano on ag_clube_receb;
create trigger ag_clube_receb_plano before insert on ag_clube_receb
  for each row execute function ag_clube_receb_plano();
update ag_clube_receb r set plano_id = ag_clube_plano_de(r.barbearia_id, r.assinante_chave, r.valor)
 where r.plano_id is null and r.assinante_chave is not null
   and ag_clube_plano_de(r.barbearia_id, r.assinante_chave, r.valor) is not null;

-- ---------------------------------------------------------------- 3. o plano de cada atendimento do clube
-- uma linha por serviço do clube atendido no período (as mesmas regras de sempre do Relatório).
-- fora = o serviço não faz parte do plano do cliente: não entra na divisão, como no Agenda Serviço
create or replace function ag_clube_usos(b uuid, p_de date, p_ate date)
returns table(agendamento_id uuid, barbeiro_id uuid, data date, minutos numeric, plano_id uuid, fora boolean)
language sql stable set search_path = public as $$
  with cfg as (select ag_clube_horas_padrao(b) pad, ag_agora() agora),
  u as materialized (
    select g.id, g.barbeiro_id, g.data, g.cliente_chave k, ag_imp_norm(g.cliente_nome) n, i.servico_id sid,
           coalesce(ag_clube_min(cfg.pad, i.duracao_min, sv.duracao_min), 0)::numeric mn
      from cfg, ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
      left join ag_servicos sv on sv.id = i.servico_id
     where g.barbearia_id = b and g.data between p_de and p_ate and i.is_clube
       and not (cfg.pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))
       and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= cfg.agora))
  ), ct as materialized (
    select z.k, z.n, a.plano_id, coalesce(p.servicos, '{}') servicos, (not a.excluido and a.status <> 'cancelado') vivo, a.desde, a.id
      from ag_assinantes a join ag_planos p on p.id = a.plano_id
      cross join lateral (select a.telefone_chave k, ag_imp_norm(a.nome) n
                          union all
                          select f.telefone_chave, ag_imp_norm(f.nome) from ag_assinante_fones f where f.assinante_id = a.id) z
     where a.barbearia_id = b
  ), q as (
    select distinct u.k, u.n, u.sid from u
  ), m as materialized (
    select q.k, q.n, q.sid, x.plano_id, x.servicos
      from q left join lateral (
        select c.plano_id, c.servicos from ct c
         where c.k = q.k or (c.n = q.n and length(q.n) > 3)
         order by coalesce(c.k = q.k, false) desc, coalesce(c.n = q.n, false) desc,
                  (q.sid is null or q.sid = any(c.servicos) or cardinality(c.servicos) = 0) desc, c.vivo desc, c.desde desc nulls last, c.id
         limit 1) x on true
  ), sv as materialized (      -- o plano mais simples que tem cada serviço (cliente sem contrato aqui)
    select s.sid, (select p.id from ag_planos p where p.barbearia_id = b and (s.sid = any(p.servicos) or cardinality(p.servicos) = 0)   -- vazio = todos os serviços do clube
                    order by (cardinality(p.servicos) = 0), cardinality(p.servicos), p.ativo desc,
                             (select count(*) from ag_assinantes a where a.plano_id = p.id and not a.excluido) desc, p.ordem, p.nome, p.id
                    limit 1) pid
      from (select distinct q.sid from q where q.sid is not null) s
  )
  select u.id, u.barbeiro_id, u.data, u.mn,
         case when m.plano_id is null then sv.pid
              when u.sid is null or u.sid = any(m.servicos) or cardinality(m.servicos) = 0 or sv.pid is null then m.plano_id end,
         (m.plano_id is not null and u.sid is not null and not (u.sid = any(m.servicos)) and cardinality(m.servicos) > 0 and sv.pid is not null)
    from u join m on m.k is not distinct from u.k and m.n is not distinct from u.n and m.sid is not distinct from u.sid
    left join sv on sv.sid = u.sid
$$;

-- ---------------------------------------------------------------- 4. a divisão por plano
-- p_valor = o que há para dividir; p_auto = o mesmo valor sem o que o dono digitou (proporção);
-- p_ini/p_fim = pedaços do período que já têm a parte pronta (relatório de lá) e ficam fora da conta.
-- → null quando não há atendimento do clube para dividir
create or replace function ag_clube_divisao(b uuid, p_de date, p_ate date, p_valor numeric, p_auto numeric, p_ini date[], p_fim date[])
returns jsonb language sql stable set search_path = public as $$
  with u as materialized (
    select x.* from ag_clube_usos(b, p_de, p_ate) x
     where not exists(select 1 from unnest(p_ini, p_fim) r(i, f) where x.data between r.i and r.f)
  ), h as (select u.plano_id pid, sum(u.minutos) m from u where u.plano_id is not null and not u.fora group by 1 having sum(u.minutos) > 0)
  , ht as (select coalesce(sum(u.minutos), 0) m, count(*) filter (where u.fora) fora from u)
  , rc as (
    select c.plano_id pid, sum(r.valor) v
      from ag_clube_receb_ref(b, p_de, p_ate) r join ag_clube_receb c on c.id = r.id
     where not r.coberto and c.plano_id is not null
       and not exists(select 1 from unnest(p_ini, p_fim) z(i, f) where r.ref between z.i and z.f)
     group by 1
  ), s as (select coalesce(sum(rc.v), 0) v from rc join h on h.pid = rc.pid)
  , f as (      -- quanto de cada real dos planos vai para a divisão (1, ou a proporção do valor digitado)
    select case when s.v <= 0 then 0
                when p_auto > 0 and abs(p_auto - p_valor) > 0.004 then least(p_valor / p_auto, p_valor / s.v)
                else least(1, p_valor / s.v) end x, s.v from s
  ), pl as (
    select h.pid, h.m, coalesce(rc.v, 0) * f.x v, p.nome, p.paga_comissao paga, p.ordem
      from h cross join f left join rc on rc.pid = h.pid join ag_planos p on p.id = h.pid
  ), re as (select p_valor - coalesce((select sum(pl.v) from pl), 0) v)
  , pt as (
    select u.barbeiro_id bid,
           sum(case when pl.pid is not null and not u.fora then pl.v * u.minutos / pl.m else 0 end)
             + (select re.v from re) * sum(u.minutos) / (select ht.m from ht) v,
           sum(case when pl.pid is not null and not u.fora and not pl.paga then pl.v * u.minutos / pl.m else 0 end) s
      from u left join pl on pl.pid = u.plano_id
     group by u.barbeiro_id
  )
  select case when ht.m > 0 then jsonb_build_object(
      'partes', coalesce((select jsonb_object_agg(pt.bid::text, jsonb_build_object('v', pt.v, 's', pt.s)) from pt where pt.bid is not null), '{}'::jsonb),
      'planos', coalesce((select jsonb_agg(jsonb_build_object('nome', pl.nome, 'valor', round(pl.v, 2), 'horas', round(pl.m / 60.0, 2),
                            'valor_hora', round(pl.v / (pl.m / 60.0), 2), 'paga_comissao', pl.paga) order by pl.v desc, pl.ordem) from pl), '[]'::jsonb),
      'resto', round((select re.v from re), 2), 'fora', ht.fora) end
    from ht
$$;

-- ---------------------------------------------------------------- 5. o relatório lido no Agenda Serviço
create or replace function ag_rel_as_partes(b uuid, p_id uuid) returns table(barbeiro_id uuid, valor numeric, comissao numeric)
language sql stable set search_path = public as $$
  select z.bid, sum(z.v), sum(z.c)
    from (select ag_imp_barbeiro(b, x->>'nome') bid, coalesce(ag_as_num(x->>'valor'), 0) v, coalesce(ag_as_num(x->>'comissao'), 0) c
            from ag_rel_as r, jsonb_array_elements(r.partes) x where r.id = p_id and r.barbearia_id = b) z
   where z.bid is not null
   group by z.bid
$$;

-- As leituras que valem para o período: inteiras dentro dele, com o valor do clube igual ao daqui (até 5 centavos
-- de arredondamento) e que são o próprio período, meses inteiros, ou tudo o que houve de clube no período.
create or replace function ag_rel_as_usadas(b uuid, p_de date, p_ate date) returns uuid[]
language plpgsql stable set search_path = public as $$
declare r ag_rel_as; v uuid[] := '{}'; v_i date[] := '{}'; v_f date[] := '{}'; v_pool numeric; v_soma numeric;
begin
  if coalesce((select c.clube_partes_por from ag_config c where c.barbearia_id = b), 'relatorio') <> 'relatorio' then return v; end if;
  for r in select * from ag_rel_as x where x.barbearia_id = b and x.inicio >= p_de and x.fim <= p_ate
            and jsonb_array_length(x.partes) > 0 order by (x.fim - x.inicio) desc, x.lido_em desc loop
    if exists(select 1 from unnest(v_i, v_f) z(i, f) where z.i <= r.fim and z.f >= r.inicio) then continue; end if;
    v_pool := (ag_clube_pool(b, r.inicio, r.fim)->>'valor')::numeric;
    select coalesce(sum(p.valor), 0) into v_soma from ag_rel_as_partes(b, r.id) p;
    if v_soma <= 0 or abs(v_soma - v_pool) > 0.05 then continue; end if;
    if not ((r.inicio = p_de and r.fim = p_ate)
            or (r.inicio = date_trunc('month', r.inicio)::date and r.fim = (date_trunc('month', r.fim) + interval '1 month - 1 day')::date)
            or (abs((ag_clube_pool(b, p_de, p_ate)->>'valor')::numeric - v_pool) < 0.005
                and not exists(select 1 from ag_clube_usos(b, p_de, p_ate) u where u.data not between r.inicio and r.fim))) then
      continue;
    end if;
    v := v || r.id; v_i := v_i || r.inicio; v_f := v_f || r.fim;
  end loop;
  return v;
end; $$;

-- ---------------------------------------------------------------- 6. o Relatório
create or replace function ag_x_relatorio(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  v_de date := coalesce(nullif(d->>'de','')::date, date_trunc('month', ag_hoje())::date);
  v_ate date := coalesce(nullif(d->>'ate','')::date, ag_hoje());
  v_agora timestamp := ag_agora();
  v_reg numeric; v_as numeric; v_pool numeric; v_horas numeric; v_vh numeric; v_cp jsonb;
  v_serv numeric; v_prod numeric; v_taxas numeric; v_com numeric;
  v_tx_cl numeric; v_formas_cl jsonb;   -- 046: taxa das mensalidades do clube
  v_pad boolean := ag_clube_horas_padrao(b);   -- 048: horas do clube pelo tempo padrão do serviço
  -- 050: meses fechados do relatório de lá, inteiros no período: a parte de cada profissional é a do relatório
  v_meses uuid[] := '{}'; v_partes jsonb := '{}'; v_ex numeric := 0; v_horas_r numeric; v_vh_r numeric; v_tot boolean := false;
  -- 053: leituras da tela Relatório de lá que valem no período, e a divisão por plano
  v_rels uuid[] := '{}'; v_ini date[] := '{}'; v_fim date[] := '{}'; v_pr jsonb := '{}'; v_dv jsonb; v_exr numeric := 0;
  v_por_plano boolean := coalesce((select g.clube_divisao from ag_config g where g.barbearia_id = b), 'plano') = 'plano';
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

  -- 048: cada serviço do clube conta o tempo padrão do serviço (ou o do item, conforme a escolha)
  select coalesce(sum(ag_clube_min(v_pad, i.duracao_min, sv.duracao_min)),0) / 60.0 into v_horas
    from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
    left join ag_servicos sv on sv.id = i.servico_id
   where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube
     and not (v_pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))   -- 048
     and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora));
  v_vh := case when v_horas > 0 then v_pool / v_horas else 0 end;

  -- 050: nos meses fechados que vieram do relatório do Agenda Serviço e estão inteiros no período, a parte de
  -- cada profissional é a do relatório de lá; o resto do valor do clube é dividido pelas horas de fora desses meses
  v_horas_r := v_horas; v_vh_r := v_vh;
  if nullif(d->>'clube_recebido','') is null then
    v_meses := ag_imp_partes_meses(b, v_de, v_ate);
    -- 053: a leitura da tela Relatório de lá vale no lugar do mês do PDF (ela traz também a comissão)
    v_rels := ag_rel_as_usadas(b, v_de, v_ate);
    if cardinality(v_rels) > 0 and cardinality(v_meses) > 0 then
      select coalesce(array_agg(m.id order by m.mes), '{}') into v_meses from ag_imp_meses m
       where m.id = any(v_meses) and not exists(select 1 from ag_rel_as x where x.id = any(v_rels) and x.inicio <= m.fim and x.fim >= m.inicio);
    end if;
  end if;
  if cardinality(v_meses) > 0 or cardinality(v_rels) > 0 then
    select coalesce(jsonb_object_agg(x.barbeiro_id::text, x.valor), '{}'::jsonb), coalesce(sum(x.valor), 0)
      into v_partes, v_ex from ag_imp_partes(b, v_meses) x;
    select coalesce(jsonb_object_agg(z.bid::text, jsonb_build_object('v', z.v, 'c', z.c)), '{}'::jsonb) into v_pr
      from (select x.barbeiro_id bid, sum(x.valor) v, sum(x.comissao) c from unnest(v_rels) q(id), ag_rel_as_partes(b, q.id) x group by 1) z;
    -- o valor da leitura é o do clube daqui no período dela (a soma das partes pode ter centavos de arredondamento)
    select coalesce(sum((ag_clube_pool(b, x.inicio, x.fim)->>'valor')::numeric), 0) into v_exr from ag_rel_as x where x.id = any(v_rels);
    v_ex := v_ex + v_exr;
    if v_pool - v_ex < -0.005 then   -- não fecha com o valor do período: fica tudo pelas horas
      v_meses := '{}'; v_partes := '{}'; v_ex := 0; v_rels := '{}'; v_pr := '{}'; v_exr := 0;
    else
      select coalesce(array_agg(z.i order by z.i), '{}'), coalesce(array_agg(z.f order by z.i), '{}') into v_ini, v_fim
        from (select m.inicio i, m.fim f from ag_imp_meses m where m.id = any(v_meses)
              union all select x.inicio, x.fim from ag_rel_as x where x.id = any(v_rels)) z;
      select coalesce(sum(ag_clube_min(v_pad, i.duracao_min, sv.duracao_min)),0) / 60.0 into v_horas_r
        from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
        left join ag_servicos sv on sv.id = i.servico_id
       where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube
         and not (v_pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))
         and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
         and not exists(select 1 from unnest(v_ini, v_fim) m(i, f) where g.data between m.i and m.f);
      -- sem horas fora desses meses, o que sobrar (pagamento online lançado aqui) vai pelas horas do período todo
      v_tot := v_horas_r <= 0;
      v_vh_r := case when v_horas_r > 0 then (v_pool - v_ex) / v_horas_r
                     when v_horas > 0 then (v_pool - v_ex) / v_horas else 0 end;
    end if;
  end if;
  -- 053: cada plano divide o próprio dinheiro pelas próprias horas (sem atendimento fora das leituras, fica como acima)
  if v_por_plano then v_dv := ag_clube_divisao(b, v_de, v_ate, v_pool - v_ex, (v_cp->>'valor')::numeric - v_ex, v_ini, v_fim); end if;

  select coalesce(sum(i.valor_final),0) into v_serv
    from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
   where g.barbearia_id = b and g.data between v_de and v_ate and g.status = 'concluido' and not i.is_clube;
  select coalesce(sum(valor_final),0) into v_prod from ag_vendas_produtos where barbearia_id = b and data between v_de and v_ate;
  select coalesce(sum(taxa_valor),0) into v_taxas from ag_pagamentos where barbearia_id = b and data between v_de and v_ate;
  -- 047: a taxa das mensalidades conta na mesma data do valor do clube (vencimento ou pagamento)
  select coalesce(sum(x.taxa_valor),0) into v_tx_cl from ag_clube_receb_ref(b, v_de, v_ate) x;

  select coalesce(jsonb_agg(jsonb_build_object(
      'barbeiro_id', x.id, 'nome', coalesce(x.apelido, x.nome), 'ativo', x.ativo,
      'atendimentos', x.atend, 'servicos', x.serv, 'comissao_servicos', x.com_serv,
      'produtos', x.prod, 'comissao_produtos', x.com_prod,
      'horas_clube', round(x.horas, 2), 'fatia_clube', round(x.fatia, 2), 'pct_clube', x.pct_clube,
      -- 053: na leitura de lá vale a comissão de lá; plano que não paga comissão fica de fora
      'comissao_clube', round((x.fatia - x.exr - x.sem) * x.pct_clube / 100 + x.comr, 2),
      'total_comissao', round(x.com_serv + x.com_prod + (x.fatia - x.exr - x.sem) * x.pct_clube / 100 + x.comr, 2))
      order by (x.serv + x.prod + x.fatia) desc, x.ordem), '[]'::jsonb) into v_barbs
  from (select y.*, y.ex + y.exr + case when v_dv is not null then coalesce((v_dv->'partes'->(y.id::text)->>'v')::numeric, 0)   -- 053
                              else (case when v_tot then y.horas else y.horas - y.horas_m end) * v_vh_r end fatia,
               coalesce((v_dv->'partes'->(y.id::text)->>'s')::numeric, 0) sem from (   -- 050
    select br.id, br.nome, br.apelido, br.ativo, br.ordem, br.comissao_clube pct_clube,
      (select count(*) from ag_agendamentos g where g.barbeiro_id = br.id and g.data between v_de and v_ate
          and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))) atend,
      (select coalesce(sum(i.valor_final),0) from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and g.status = 'concluido' and not i.is_clube) serv,
      (select coalesce(sum(i.comissao_valor),0) from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and g.status = 'concluido' and not i.is_clube) com_serv,
      (select coalesce(sum(v.valor_final),0) from ag_vendas_produtos v where v.barbeiro_id = br.id and v.data between v_de and v_ate) prod,
      (select coalesce(sum(v.comissao_valor),0) from ag_vendas_produtos v where v.barbeiro_id = br.id and v.data between v_de and v_ate) com_prod,
      (select coalesce(sum(ag_clube_min(v_pad, i.duracao_min, sv.duracao_min)),0) / 60.0
         from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
         left join ag_servicos sv on sv.id = i.servico_id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and i.is_clube
            and not (v_pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))
            and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))) horas,
      -- 050: a parte que vem do relatório de lá e as horas de clube dentro desses meses
      coalesce((v_partes->>br.id::text)::numeric, 0) ex,
      coalesce((v_pr->(br.id::text)->>'v')::numeric, 0) exr, coalesce((v_pr->(br.id::text)->>'c')::numeric, 0) comr,   -- 053
      case when cardinality(v_ini) > 0 then
        (select coalesce(sum(ag_clube_min(v_pad, i.duracao_min, sv.duracao_min)),0) / 60.0
           from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
           left join ag_servicos sv on sv.id = i.servico_id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and i.is_clube
            and not (v_pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))
            and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
            and exists(select 1 from unnest(v_ini, v_fim) m(i, f) where g.data between m.i and m.f))
      else 0 end horas_m
      from ag_barbeiros br where br.barbearia_id = b
  ) y) x
  where x.ativo or x.atend > 0 or x.serv > 0 or x.prod > 0 or x.horas > 0 or x.ex > 0 or x.exr > 0;
  select coalesce(sum((e->>'total_comissao')::numeric),0) into v_com from jsonb_array_elements(v_barbs) e;

  select coalesce(jsonb_agg(jsonb_build_object('forma',z.forma_nome,'valor',z.v,'taxa',z.t,'liquido',z.v - z.t,'qtd',z.n)
         order by z.v desc), '[]'::jsonb) into v_formas
    from (select forma_nome, sum(valor) v, sum(taxa_valor) t, count(*) n from ag_pagamentos
           where barbearia_id = b and data between v_de and v_ate group by forma_nome) z;
  -- 046: mensalidades e outros recebimentos do clube do período, por forma de pagamento (047: mesma data do valor)
  select coalesce(jsonb_agg(jsonb_build_object('forma',z.forma,'valor',z.v,'taxa',z.t,'liquido',z.v - z.t,'qtd',z.n)
         order by z.v desc, z.forma), '[]'::jsonb) into v_formas_cl
    from (select coalesce(nullif(btrim(forma_nome), ''), 'Sem forma') forma, sum(valor) v, sum(taxa_valor) t, count(*) n
            from ag_clube_receb_ref(b, v_de, v_ate) group by 1) z;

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
                and cl.lista_id is null   -- 045: quem veio da lista do Agenda Serviço não é cliente novo
                and (cl.criado_em at time zone 'America/Sao_Paulo')::date between v_de and v_ate))
    into v_cont from ag_agendamentos g where g.barbearia_id = b and g.data between v_de and v_ate;

  return jsonb_build_object('ok', true, 'de', v_de, 'ate', v_ate,
    'bruto', v_serv + v_prod + v_pool, 'servicos', v_serv, 'produtos', v_prod,
    'clube', jsonb_build_object('registrado', v_reg, 'coberto', (v_cp->>'coberto')::numeric, 'agenda_servico', v_as, 'usado', v_pool, 'horas', round(v_horas, 2), 'valor_hora', round(v_vh, 2),
                                 'partes_relatorio', cardinality(v_meses), 'partes_valor', v_ex - v_exr,   -- 050
                                 -- 053
                                 'divisao', case when v_por_plano then 'plano' else 'unico' end, 'planos', coalesce(v_dv->'planos', '[]'::jsonb),
                                 'sem_plano', coalesce((v_dv->>'resto')::numeric, 0), 'fora_do_plano', coalesce((v_dv->>'fora')::int, 0),
                                 'leituras', cardinality(v_rels), 'leitura_valor', v_exr,
                                 'leitura_em', (select max(x.lido_em) from ag_rel_as x where x.id = any(v_rels)),
                                 'leitura_velha', cardinality(v_rels) = 0 and nullif(d->>'clube_recebido','') is null
                                   and exists(select 1 from ag_rel_as x where x.barbearia_id = b and x.inicio = v_de and x.fim = v_ate and jsonb_array_length(x.partes) > 0)
                                   and coalesce((select g.clube_partes_por from ag_config g where g.barbearia_id = b), 'relatorio') = 'relatorio',
                                 'leitura_inteira', cardinality(v_rels) > 0 and abs(v_pool - v_ex) < 0.005 and cardinality(v_meses) = 0),
    'taxas', v_taxas + v_tx_cl, 'taxas_comandas', v_taxas, 'taxas_clube', v_tx_cl,
    'comissoes', v_com, 'casa', v_serv + v_prod + v_pool - v_com - v_taxas - v_tx_cl,
    'barbeiros', v_barbs, 'formas', v_formas, 'formas_clube', v_formas_cl, 'top_servicos', v_top, 'contagem', v_cont,
    'desconta_taxa', (select comissao_desconta_taxa from ag_config where barbearia_id = b),
    'clube_valor_por', (select clube_valor_por from ag_config where barbearia_id = b),   -- 047
    'clube_horas_por', case when v_pad then 'padrao' else 'barbeiro' end);   -- 048
end; $$;

-- ---------------------------------------------------------------- 7. conferir, usar e tirar uma leitura
-- d: {de, ate, lido_em, arquivo, partes:[{nome,valor,comissao}], planos:[{nome,qtd,minutos}],
--     produtos:[{nome,produto,qtd,valor}], total:[{nome,servicos,produtos,clube,comissoes}], tem:{assinaturas,produtos,total}}
create or replace function ag_rel_as_valido(d jsonb) returns text
language plpgsql stable set search_path = public as $$
declare v_de date := ag_fut_dia(d->>'de'); v_ate date := ag_fut_dia(d->>'ate'); k text;
begin
  if v_de is null or v_ate is null or v_ate < v_de or v_ate - v_de > 366 or v_de > ag_hoje() then return 'periodo'; end if;
  foreach k in array array['partes', 'planos', 'produtos', 'total'] loop
    if d ? k and jsonb_typeof(d->k) is distinct from 'array' then return 'arquivo'; end if;
    if d ? k and jsonb_array_length(d->k) > 3000 then return 'arquivo'; end if;
  end loop;
  if coalesce(jsonb_array_length(d->'partes'), 0) + coalesce(jsonb_array_length(d->'produtos'), 0)
     + coalesce(jsonb_array_length(d->'total'), 0) = 0 then return 'arquivo'; end if;
  return null;
end; $$;

-- as vendas de produto do relatório de lá comparadas com as daqui, por profissional e produto
create or replace function ag_rel_as_produtos(b uuid, d jsonb)
returns table(chave text, barbeiro_id uuid, produto text, qtd_la int, valor_la numeric, qtd_aqui int, valor_aqui numeric, falta boolean, ok boolean)
language sql stable set search_path = public as $$
  with la as (
    select ag_imp_barbeiro(b, x->>'nome') bid, ag_imp_norm(x->>'produto') n, max(left(btrim(x->>'produto'), 120)) nome,
           sum(greatest(coalesce(ag_int(x->>'qtd'), 0), 0))::int q, sum(ag_as_num(x->>'valor')) v
      from jsonb_array_elements(coalesce(d->'produtos', '[]'::jsonb)) x
     where ag_imp_norm(x->>'produto') <> ''
     group by 1, 2
  ), aq as (
    select v.barbeiro_id bid, ag_imp_norm(v.nome) n, max(v.nome) nome, sum(v.qtd)::int q, sum(v.valor_final) v
      from ag_vendas_produtos v
     where v.barbearia_id = b and v.barbeiro_id is not null and v.data between ag_fut_dia(d->>'de') and ag_fut_dia(d->>'ate')
     group by 1, 2
  ), j as (
    select coalesce(la.bid, aq.bid) bid, coalesce(la.n, aq.n) n, coalesce(la.nome, aq.nome) nome,
           coalesce(la.q, 0) ql, coalesce(la.v, 0) vl, coalesce(aq.q, 0) qa, coalesce(aq.v, 0) va
      from (select * from la where la.bid is not null) la full join aq on aq.bid = la.bid and aq.n = la.n
  ), k as (
    select j.*, (j.ql > j.qa and j.vl - j.va > 0.004) falta from j where j.ql <> j.qa or abs(j.vl - j.va) > 0.004
  )
  -- só vem marcada para lançar quando nada desse profissional está a mais aqui (nome de produto trocado, por exemplo)
  select k.bid::text || '|' || k.n, k.bid, k.nome, k.ql, k.vl, k.qa, k.va, k.falta,
         k.falta and not exists(select 1 from k k2 where k2.bid = k.bid and not k2.falta)
    from k
   where jsonb_typeof(d->'produtos') = 'array' and (jsonb_array_length(d->'produtos') > 0 or coalesce((d->'tem'->>'produtos')::boolean, false))
$$;

create or replace function ag_rel_as_conferencia(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_de date := ag_fut_dia(d->>'de'); v_ate date := ag_fut_dia(d->>'ate'); r jsonb; v_l jsonb; v_sem jsonb; v_la numeric; v_pool numeric; v_id uuid;
        v_tot boolean := coalesce(jsonb_array_length(d->'total'), 0) > 0;
begin
  r := ag_x_relatorio(b, jsonb_build_object('de', v_de, 'ate', v_ate));
  with t as (
    select ag_imp_barbeiro(b, x->>'nome') bid, x->>'nome' nome, ag_as_num(x->>'servicos') s, ag_as_num(x->>'produtos') p,
           ag_as_num(x->>'clube') c, ag_as_num(x->>'comissoes') m
      from jsonb_array_elements(coalesce(d->'total', '[]'::jsonb)) x
  ), a as (
    select ag_imp_barbeiro(b, x->>'nome') bid, x->>'nome' nome, ag_as_num(x->>'valor') c, ag_as_num(x->>'comissao') m
      from jsonb_array_elements(coalesce(d->'partes', '[]'::jsonb)) x
  ), pr as (
    select ag_imp_barbeiro(b, x->>'nome') bid, x->>'nome' nome, sum(ag_as_num(x->>'valor')) p
      from jsonb_array_elements(coalesce(d->'produtos', '[]'::jsonb)) x group by 1, 2
  ), br as (select e->>'barbeiro_id' id, e from jsonb_array_elements(r->'barbeiros') e)
  , ids as (select bid from t union select bid from a union select bid from pr union select ag_uuid(br.id) from br)
  , z as (
    select ids.bid, br.e, (select x.ordem from ag_barbeiros x where x.id = ids.bid) ordem,
           (select coalesce(nullif(btrim(x.apelido), ''), x.nome) from ag_barbeiros x where x.id = ids.bid) nome,
           (select sum(t.s) from t where t.bid = ids.bid) sl,
           case when v_tot then coalesce((select sum(t.p) from t where t.bid = ids.bid), 0) else (select sum(pr.p) from pr where pr.bid = ids.bid) end pl,
           case when jsonb_array_length(coalesce(d->'partes', '[]'::jsonb)) > 0 then coalesce((select sum(a.c) from a where a.bid = ids.bid), 0)
                else (select sum(t.c) from t where t.bid = ids.bid) end cl,
           (select sum(t.m) from t where t.bid = ids.bid) ml
      from ids left join br on br.id = ids.bid::text where ids.bid is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object('barbeiro_id', z.bid, 'nome', z.nome,
           'servicos_la', case when v_tot then coalesce(z.sl, 0) end, 'servicos', coalesce((z.e->>'servicos')::numeric, 0),
           'produtos_la', z.pl, 'produtos', coalesce((z.e->>'produtos')::numeric, 0),
           'clube_la', z.cl, 'clube', coalesce((z.e->>'fatia_clube')::numeric, 0),
           'comissao_la', case when v_tot then coalesce(z.ml, 0) end, 'comissao', coalesce((z.e->>'total_comissao')::numeric, 0))
           order by z.ordem nulls last, z.nome)
           filter (where coalesce(z.sl, 0) + coalesce(z.pl, 0) + coalesce(z.cl, 0) + coalesce(z.ml, 0) > 0
                      or coalesce((z.e->>'servicos')::numeric, 0) + coalesce((z.e->>'produtos')::numeric, 0) + coalesce((z.e->>'fatia_clube')::numeric, 0) > 0), '[]'::jsonb)
    into v_l from z;
  -- profissional de lá que não está no cadastro daqui, com algum valor
  select coalesce(jsonb_agg(distinct q.n), '[]'::jsonb) into v_sem from (
    select x->>'nome' n from jsonb_array_elements(coalesce(d->'partes', '[]'::jsonb)) x where ag_as_num(x->>'valor') > 0
    union select x->>'nome' from jsonb_array_elements(coalesce(d->'produtos', '[]'::jsonb)) x where ag_as_num(x->>'valor') > 0
    union select x->>'nome' from jsonb_array_elements(coalesce(d->'total', '[]'::jsonb)) x
           where ag_as_num(x->>'servicos') + ag_as_num(x->>'produtos') + ag_as_num(x->>'clube') > 0) q
   where ag_imp_barbeiro(b, q.n) is null;
  select sum(ag_as_num(x->>'valor')) into v_la from jsonb_array_elements(coalesce(d->'partes', '[]'::jsonb)) x;
  v_pool := (ag_clube_pool(b, v_de, v_ate)->>'valor')::numeric;
  select x.id into v_id from ag_rel_as x where x.barbearia_id = b and x.inicio = v_de and x.fim = v_ate;
  return jsonb_build_object('linhas', v_l, 'sem_cadastro', v_sem,
    'clube', jsonb_build_object('la', v_la, 'aqui', v_pool, 'bate', v_la is not null and abs(v_la - v_pool) <= 0.05),
    'usada', v_id is not null and v_id = any(ag_rel_as_usadas(b, v_de, v_ate)),
    'produtos', coalesce((select jsonb_agg(jsonb_build_object('chave', p.chave, 'barbeiro', (select coalesce(nullif(btrim(x.apelido), ''), x.nome) from ag_barbeiros x where x.id = p.barbeiro_id),
                  'produto', p.produto, 'qtd_la', p.qtd_la, 'valor_la', p.valor_la, 'qtd', p.qtd_aqui, 'valor', p.valor_aqui, 'falta', p.falta, 'ok', p.ok)
                  order by p.falta desc, p.barbeiro_id, p.produto) from ag_rel_as_produtos(b, d) p), '[]'::jsonb));
end; $$;

-- d.lancar: chaves das vendas a lançar (sem a lista: as que vêm marcadas); d.dia: o dia em que elas ficam (padrão: o último do período)
create or replace function ag_rel_as_gravar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_de date := ag_fut_dia(d->>'de'); v_ate date := ag_fut_dia(d->>'ate'); v_id uuid; v_dia date; p record; br ag_barbeiros; pr ag_produtos;
        v_ref uuid; v_q int; v_v numeric; v_pct numeric; n int := 0; v_tot numeric := 0;
begin
  insert into ag_rel_as(barbearia_id, inicio, fim, lido_em, arquivo, partes, planos)
  values (b, v_de, v_ate, least(coalesce(ag_rel_as_quando(d->>'lido_em'), now()), now()), left(d->>'arquivo', 120),
          coalesce(d->'partes', '[]'::jsonb), coalesce(d->'planos', '[]'::jsonb))
  on conflict (barbearia_id, inicio, fim) do update
     set lido_em = excluded.lido_em, arquivo = excluded.arquivo,
         partes = case when jsonb_array_length(excluded.partes) > 0 then excluded.partes else ag_rel_as.partes end,
         planos = case when jsonb_array_length(excluded.planos) > 0 then excluded.planos else ag_rel_as.planos end
  returning id into v_id;
  v_dia := coalesce(ag_fut_dia(d->>'dia'), v_ate);
  v_dia := greatest(least(v_dia, v_ate, ag_hoje()), v_de);
  for p in select * from ag_rel_as_produtos(b, d) x
            where x.falta and case when jsonb_typeof(d->'lancar') = 'array' then d->'lancar' ? x.chave else x.ok end loop
    select * into br from ag_barbeiros where id = p.barbeiro_id and barbearia_id = b;
    pr := null;
    select * into pr from ag_produtos x where x.barbearia_id = b and ag_imp_norm(x.nome) = ag_imp_norm(p.produto) order by x.ativo desc, x.id limit 1;
    v_ref := gen_random_uuid(); v_q := p.qtd_la - p.qtd_aqui; v_v := p.valor_la - p.valor_aqui;
    v_pct := coalesce(pr.comissao_pct, br.comissao_produto, 0);
    insert into ag_vendas_produtos(barbearia_id, venda_ref, barbeiro_id, data, produto_id, nome, qtd, preco_unit, total, valor_final, comissao_pct, comissao_valor, rel_as)
    values (b, v_ref, br.id, v_dia, pr.id, coalesce(pr.nome, p.produto), v_q, round(v_v / v_q, 2), v_v, v_v, v_pct, round(v_v * v_pct / 100, 2), v_id);
    insert into ag_pagamentos(barbearia_id, venda_ref, data, forma_id, forma_nome, valor, taxa_pct, taxa_valor)
    values (b, v_ref, v_dia, null, 'Agenda Serviço (sem a forma)', v_v, 0, 0);
    n := n + 1; v_tot := v_tot + v_v;
  end loop;
  return jsonb_build_object('id', v_id, 'vendas', n, 'vendas_valor', v_tot, 'dia', v_dia);
end; $$;

create or replace function ag_rel_as_quando(p text) returns timestamptz
language plpgsql stable set search_path = public as $$
begin
  if p is null or p !~ '^\d{4}-\d{2}-\d{2}T' then return null; end if;
  return p::timestamptz;
exception when others then return null;
end; $$;

-- a prévia é a gravação de verdade, desfeita no fim: "depois" é como o Relatório fica
create or replace function ag_x_rel_as_previa(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_mot text := ag_rel_as_valido(d); v_antes jsonb; v_depois jsonb; v_g jsonb;
begin
  if v_mot is not null then return jsonb_build_object('ok', false, 'motivo', v_mot); end if;
  v_antes := ag_rel_as_conferencia(b, d);
  begin
    v_g := ag_rel_as_gravar(b, d);
    v_depois := ag_rel_as_conferencia(b, d);
    raise exception 'previa' using errcode = 'P0053';
  exception when sqlstate 'P0053' then null;
  end;
  return jsonb_build_object('ok', true, 'de', d->>'de', 'ate', d->>'ate', 'antes', v_antes, 'depois', v_depois, 'grava', v_g - 'id',
    'ja', (select jsonb_build_object('id', x.id, 'lido_em', x.lido_em, 'vendas', (select count(*) from ag_vendas_produtos v where v.rel_as = x.id))
             from ag_rel_as x where x.barbearia_id = b and x.inicio = ag_fut_dia(d->>'de') and x.fim = ag_fut_dia(d->>'ate')));
end; $$;

create or replace function ag_x_rel_as_usar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_mot text := ag_rel_as_valido(d); v_g jsonb;
begin
  if v_mot is not null then return jsonb_build_object('ok', false, 'motivo', v_mot); end if;
  perform pg_advisory_xact_lock(hashtextextended('ag_rel_as' || b::text, 0));   -- dois toques seguidos não lançam a venda duas vezes
  v_g := ag_rel_as_gravar(b, d);
  return jsonb_build_object('ok', true, 'de', d->>'de', 'ate', d->>'ate', 'depois', ag_rel_as_conferencia(b, d)) || v_g;
end; $$;

create or replace function ag_x_rel_as_lista(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true, 'itens', coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'de', x.inicio, 'ate', x.fim, 'lido_em', x.lido_em,
           'usada', x.id = any(ag_rel_as_usadas(b, x.inicio, x.fim)), 'tem_partes', jsonb_array_length(x.partes) > 0,
           'vendas', (select count(*) from ag_vendas_produtos v where v.rel_as = x.id),
           'vendas_valor', (select coalesce(sum(v.valor_final), 0) from ag_vendas_produtos v where v.rel_as = x.id)) order by x.fim desc, x.inicio desc), '[]'::jsonb))
    from ag_rel_as x where x.barbearia_id = b
$$;

create or replace function ag_x_rel_as_tirar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid := ag_uuid(d->>'id'); n int;
begin
  if not exists(select 1 from ag_rel_as x where x.id = v_id and x.barbearia_id = b) then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  delete from ag_pagamentos p using ag_vendas_produtos v where v.rel_as = v_id and v.barbearia_id = b and p.barbearia_id = b and p.venda_ref = v.venda_ref;
  delete from ag_vendas_produtos v where v.rel_as = v_id and v.barbearia_id = b;
  get diagnostics n = row_count;
  delete from ag_rel_as where id = v_id;
  return jsonb_build_object('ok', true, 'vendas', n);
end; $$;

-- ---------------------------------------------------------------- 8. a escolha, o plano, a venda e as ações do painel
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
  -- 047: valor do clube de cada período: pelo vencimento (igual ao Agenda Serviço) ou pelo pagamento
  if d ? 'clube_valor_por' and coalesce(d->>'clube_valor_por', '') not in ('vencimento', 'pagamento') then
    return jsonb_build_object('ok',false,'motivo','clube_valor_por'); end if;
  -- 048: horas do clube: pelo tempo padrão do serviço (igual ao Agenda Serviço) ou pelo tempo de cada item
  if d ? 'clube_horas_por' and coalesce(d->>'clube_horas_por', '') not in ('padrao', 'barbeiro') then
    return jsonb_build_object('ok',false,'motivo','clube_horas_por'); end if;
  -- 050: a parte de cada profissional nos meses fechados do relatório: a do relatório de lá ou pelas horas
  if d ? 'clube_partes_por' and coalesce(d->>'clube_partes_por', '') not in ('relatorio', 'horas') then
    return jsonb_build_object('ok',false,'motivo','clube_partes_por'); end if;
  -- 053
  if d ? 'clube_divisao' and coalesce(d->>'clube_divisao', '') not in ('plano', 'unico') then
    return jsonb_build_object('ok',false,'motivo','clube_divisao'); end if;
  if d ? 'receber_mandar' and coalesce(d->>'receber_mandar', '') not in ('link', 'pix', 'os_dois') then
    return jsonb_build_object('ok',false,'motivo','receber_mandar'); end if;
  -- 042: desconto geral dos membros do clube nos produtos (0 a 100)
  if d ? 'clube_desc_produtos' and ag_pct_ok(d->>'clube_desc_produtos') is null then
    return jsonb_build_object('ok',false,'motivo','desconto'); end if;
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
    agendar_sem_telefone = coalesce((d->>'agendar_sem_telefone')::boolean, agendar_sem_telefone),
    clube_encerrar_exclui = coalesce((d->>'clube_encerrar_exclui')::boolean, clube_encerrar_exclui),
    clube_valor_por = coalesce(nullif(d->>'clube_valor_por', ''), clube_valor_por),
    clube_horas_por = coalesce(nullif(d->>'clube_horas_por', ''), clube_horas_por),
    clube_partes_por = coalesce(nullif(d->>'clube_partes_por', ''), clube_partes_por),
    clube_divisao = coalesce(nullif(d->>'clube_divisao', ''), clube_divisao),   -- 053
    clube_desc_produtos = case when d ? 'clube_desc_produtos' then ag_pct_ok(d->>'clube_desc_produtos') else clube_desc_produtos end,
    atualizado_em = now()
  where barbearia_id = b;
  return jsonb_build_object('ok', true);
end; $$;

create or replace function ag_x_plano_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid := nullif(d->>'id','')::uuid; v_nome text := btrim(coalesce(d->>'nome','')); v_serv uuid[];
  v_link text := nullif(btrim(coalesce(d->>'link_pagamento','')),'');
begin
  if length(v_nome) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;
  if v_link is not null and ag_link_ok(v_link) is null then
    return jsonb_build_object('ok',false,'motivo','link'); end if;
  select array_agg(x::uuid) into v_serv
    from jsonb_array_elements_text(coalesce(d->'servicos','[]'::jsonb)) x
   where exists(select 1 from ag_servicos s2 where s2.id = x::uuid and s2.barbearia_id = b and s2.is_clube);
  if v_id is null then
    insert into ag_planos(barbearia_id, nome, ordem)
    values(b, v_nome, coalesce((select max(ordem) + 1 from ag_planos where barbearia_id = b), 1)) returning id into v_id;
  elsif not exists(select 1 from ag_planos where id = v_id and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','nao_encontrado');
  end if;
  update ag_planos set
    nome = v_nome,
    preco = greatest(coalesce(nullif(d->>'preco','')::numeric, preco), 0),
    servicos = coalesce(v_serv, '{}'::uuid[]),
    descricao = nullif(btrim(coalesce(d->>'descricao','')),''),
    visivel = case when d->>'visivel' = 'link' then 'link' else 'todos' end,
    ativo = coalesce((d->>'ativo')::boolean, ativo),
    paga_comissao = coalesce((d->>'paga_comissao')::boolean, paga_comissao),   -- 053
    ordem = coalesce(nullif(d->>'ordem','')::int, ordem),
    link_pagamento = case when d ? 'link_pagamento' then ag_link_ok(v_link) else link_pagamento end
  where id = v_id;
  update ag_assinantes set plano = v_nome where barbearia_id = b and plano_id = v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

create or replace function ag_x_venda_desfazer(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_ref uuid := nullif(d->>'venda_ref','')::uuid; r record; n int; v_antes jsonb;
begin
  if v_ref is not null and exists(select 1 from ag_vendas_produtos where barbearia_id = b and venda_ref = v_ref) then
    v_antes := ag_venda_foto(b, v_ref);
  end if;
  for r in select produto_id, qtd from ag_vendas_produtos where barbearia_id = b and venda_ref = v_ref and rel_as is null loop   -- 053
    update ag_produtos set estoque = estoque + r.qtd where id = r.produto_id and estoque is not null;
  end loop;
  delete from ag_vendas_produtos where barbearia_id = b and venda_ref = v_ref;
  get diagnostics n = row_count;
  delete from ag_pagamentos where barbearia_id = b and venda_ref = v_ref;
  if n > 0 and v_antes is not null then
    insert into ag_vendas_log(barbearia_id, venda_ref, acao, data, quem, antes)
    values (b, v_ref, 'cancelada', coalesce((v_antes->>'data')::date, ag_hoje()),
            nullif(btrim(coalesce(ag_push_eu()->>'nome', '')), ''), v_antes);
  end if;
  return jsonb_build_object('ok', n > 0);
end; $$;

create or replace function ag_x_venda_editar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_ref uuid := ag_uuid(d->>'venda_ref'); v_antes jsonb; v_cri timestamptz; v_data date; v_n int; v_fora boolean;
        r record; e jsonb; x jsonb; v_novo uuid; c ag_config; v_ratio numeric;
begin
  if v_ref is null then return jsonb_build_object('ok', false, 'motivo', 'venda'); end if;
  perform 1 from ag_vendas_produtos v where v.barbearia_id = b and v.venda_ref = v_ref for update;
  select min(v.criado_em), min(v.data), count(*), bool_or(v.imp_mes_id is not null or v.agendamento_id is not null)
    into v_cri, v_data, v_n, v_fora
    from ag_vendas_produtos v where v.barbearia_id = b and v.venda_ref = v_ref;
  if v_n = 0 then return jsonb_build_object('ok', false, 'motivo', 'venda'); end if;
  -- venda de comanda ou trazida do Agenda Serviço não muda por aqui
  if v_fora then return jsonb_build_object('ok', false, 'motivo', 'venda_fixa'); end if;
  if jsonb_typeof(d->'produtos') is distinct from 'array' or jsonb_array_length(d->'produtos') = 0 then
    return jsonb_build_object('ok', false, 'motivo', 'vazio'); end if;
  -- todo produto da lista precisa existir (senão a venda nova ficaria sem ele, calada)
  for e in select value from jsonb_array_elements(d->'produtos') loop
    if not exists(select 1 from ag_produtos p where p.id = ag_uuid(e->>'produto_id') and p.barbearia_id = b) then
      return jsonb_build_object('ok', false, 'motivo', 'produto'); end if;
  end loop;

  v_antes := ag_venda_foto(b, v_ref);
  for r in select produto_id, qtd from ag_vendas_produtos where barbearia_id = b and venda_ref = v_ref and rel_as is null loop   -- 053
    update ag_produtos set estoque = estoque + r.qtd where id = r.produto_id and estoque is not null;
  end loop;
  delete from ag_vendas_produtos where barbearia_id = b and venda_ref = v_ref;
  delete from ag_pagamentos where barbearia_id = b and venda_ref = v_ref;

  x := ag_x_venda(b, d || jsonb_build_object('data', coalesce(nullif(d->>'data', ''), v_data::text)));
  -- daqui em diante qualquer recusa desfaz tudo (a venda antiga já saiu)
  if not coalesce((x->>'ok')::boolean, false) then raise exception 'motivo:%', coalesce(x->>'motivo', 'erro'); end if;
  v_novo := (x->>'venda_ref')::uuid;
  update ag_vendas_produtos set venda_ref = v_ref, criado_em = v_cri where barbearia_id = b and venda_ref = v_novo;
  update ag_pagamentos set venda_ref = v_ref, criado_em = v_cri where barbearia_id = b and venda_ref = v_novo;

  -- quem ofereceu continua o mesmo: os produtos que já estavam na venda ficam com a comissão (%) do dia da venda
  if ag_uuid(v_antes->>'barbeiro_id') is not null then
    select * into c from ag_config where barbearia_id = b;
    select case when coalesce(c.comissao_desconta_taxa, false) and coalesce(sum(p.valor), 0) > 0
                then sum(p.taxa_valor) / sum(p.valor) else 0 end into v_ratio
      from ag_pagamentos p where p.barbearia_id = b and p.venda_ref = v_ref;
    update ag_vendas_produtos v set comissao_pct = o.pct,
           comissao_valor = round(v.valor_final * (1 - coalesce(v_ratio, 0)) * o.pct / 100, 2)
      from (select (i->>'produto_id')::uuid as pid, max((i->>'comissao_pct')::numeric) as pct
              from jsonb_array_elements(v_antes->'itens') i where i->>'produto_id' is not null group by 1) o
     where v.barbearia_id = b and v.venda_ref = v_ref and v.produto_id = o.pid
       and v.barbeiro_id = ag_uuid(v_antes->>'barbeiro_id') and v.comissao_pct is distinct from o.pct;
  end if;

  insert into ag_vendas_log(barbearia_id, venda_ref, acao, data, quem, antes, depois)
  values (b, v_ref, 'editada', v_data, nullif(btrim(coalesce(ag_push_eu()->>'nome', '')), ''), v_antes, ag_venda_foto(b, v_ref));
  return jsonb_build_object('ok', true, 'venda_ref', v_ref, 'total', x->'total');
end; $$;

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
    when 'fut_previa'             then return ag_x_fut_previa(b, d);
    when 'fut_importar'           then return ag_x_fut_importar(b, d);
    when 'fut_lotes'              then return ag_x_fut_lotes(b, d);
    when 'fut_desfazer'           then return ag_x_fut_desfazer(b, d);
    when 'as_previa'              then return ag_x_as_previa(b, d);
    when 'as_importar'            then return ag_x_as_importar(b, d);
    when 'vendas'                 then return ag_x_vendas(b, d);
    when 'venda_editar'           then return ag_x_venda_editar(b, d);
    when 'desbloquear_varios'     then return ag_x_desbloquear_varios(b, d);
    when 'assinantes_tirar'       then return ag_x_assinantes_tirar(b, d);
    when 'rel_as_previa'          then return ag_x_rel_as_previa(b, d);
    when 'rel_as_usar'            then return ag_x_rel_as_usar(b, d);
    when 'rel_as_lista'           then return ag_x_rel_as_lista(b, d);
    when 'rel_as_tirar'           then return ag_x_rel_as_tirar(b, d);
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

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
  -- 036: agendamentos futuros do Agenda Serviço (só o dono)
  if p_acao in ('fut_previa', 'fut_importar', 'fut_lotes', 'fut_desfazer') then return false; end if;
  -- 038: ler tudo do Agenda Serviço (só o dono)
  if p_acao in ('as_previa', 'as_importar') then return false; end if;
  -- 053: relatório lido no Agenda Serviço (só o dono)
  if p_acao in ('rel_as_previa', 'rel_as_usar', 'rel_as_lista', 'rel_as_tirar') then return false; end if;
  -- 043: histórico de vendas de produtos (ver: Caixa ou Relatórios; editar: Caixa, como registrar e desfazer a venda)
  if p_acao = 'vendas' then return coalesce(ag_pode(u, 'caixa') or ag_pode(u, 'relatorios'), false); end if;
  if p_acao = 'venda_editar' then return coalesce(ag_pode(u, 'caixa'), false); end if;
  -- 043: apagar vários bloqueios de uma vez: cada um segue a regra de apagar um (o de "todos os profissionais"
  -- pede Configurações; o de um profissional, a agenda de todos ou ser o próprio)
  if p_acao = 'desbloquear_varios' then
    if not coalesce(ag_pode(u, 'bloquear'), false) then return false; end if;
    if jsonb_typeof(d->'ids') is distinct from 'array' then return true; end if;   -- a própria ação responde
    return not exists(
      select 1 from ag_bloqueios x
       where x.barbearia_id = b and x.id in (select ag_uuid(t) from jsonb_array_elements_text(d->'ids') t)
         and not coalesce(case when x.barbeiro_id is null then ag_pode(u, 'config')
                               else v_todos or x.barbeiro_id = v_barb end, false));
  end if;
  -- 044: tirar da lista os contratos encerrados (como encerrar ou excluir um contrato: Clube)
  if p_acao = 'assinantes_tirar' then return coalesce(ag_pode(u, 'clube'), false); end if;
  return false;
end; $$;

-- ---------------------------------------------------------------- permissões
-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
revoke all on function ag_clube_plano_de(uuid, text, numeric), ag_clube_receb_plano(), ag_clube_usos(uuid, date, date),
  ag_clube_divisao(uuid, date, date, numeric, numeric, date[], date[]), ag_rel_as_partes(uuid, uuid), ag_rel_as_usadas(uuid, date, date),
  ag_rel_as_valido(jsonb), ag_rel_as_produtos(uuid, jsonb), ag_rel_as_conferencia(uuid, jsonb), ag_rel_as_gravar(uuid, jsonb),
  ag_rel_as_quando(text), ag_x_rel_as_previa(uuid, jsonb), ag_x_rel_as_usar(uuid, jsonb), ag_x_rel_as_lista(uuid, jsonb),
  ag_x_rel_as_tirar(uuid, jsonb)
  from public, anon, authenticated;
