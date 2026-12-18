-- ============================================================================
-- 032: comandas do Agenda Serviço na agenda, e a lista de comandas no Histórico.
--
--   · Histórico › Comandas: as comandas de cada dia de um mês importado, por
--     profissional, como o Agenda Serviço lançou (cliente, serviços, produtos,
--     forma de pagamento e total). Só leitura; quem tem "Relatórios".
--   · Levar para a agenda (só o dono, um mês por vez): cada comanda vira um
--     atendimento finalizado na agenda do sistema novo (origem 'agenda_servico'),
--     com os serviços, os produtos, o pagamento e as comissões pelas regras do
--     sistema novo, e entra no Caixa e no Relatório. Não manda mensagem, não
--     avisa ninguém, não gera crédito, não mexe no estoque e não cria cliente
--     (o relatório não traz telefone: a comanda fica ligada só ao nome).
--     Comanda = mesmo dia, hora, profissional e cliente. Só dias que já passaram
--     e profissionais que existem no cadastro (pelo nome ou apelido).
--   · Só leitura: essas comandas não podem ser editadas, desfeitas, canceladas
--     nem receber pagamento (motivo 'importado'). Para tirar, o dono usa o
--     Histórico ("Tirar da agenda"); apagar ou trocar o mês também tira.
--     Quem cuida do banco e precisar mexer numa delas por fora do painel liga,
--     na mesma transação, select set_config('ag.imp', 'on', true).
--   · Relatório: nos meses levados para a agenda, o dinheiro do clube daquele
--     mês (as assinaturas da página 1) entra no valor da hora do clube,
--     proporcional às horas de clube de cada período.
--   · Clube › Resumo continua só com o que é do sistema novo.
--
-- Só mexe no que é do sistema novo (ag_*). Pode rodar de novo.
-- ============================================================================

alter table ag_imp_meses add column if not exists na_agenda boolean not null default false;
alter table ag_imp_meses add column if not exists agenda_em timestamptz;
alter table ag_imp_meses add column if not exists agenda_resumo jsonb;

-- de qual mês importado a linha veio (null = do sistema novo). Apagar o mês apaga as linhas dele.
alter table ag_agendamentos add column if not exists imp_mes_id uuid references ag_imp_meses(id) on delete cascade;
alter table ag_pagamentos add column if not exists imp_mes_id uuid references ag_imp_meses(id) on delete cascade;
alter table ag_vendas_produtos add column if not exists imp_mes_id uuid references ag_imp_meses(id) on delete cascade;
create index if not exists ag_ag_imp on ag_agendamentos(imp_mes_id) where imp_mes_id is not null;
create index if not exists ag_pag_imp on ag_pagamentos(imp_mes_id) where imp_mes_id is not null;
create index if not exists ag_vp_imp on ag_vendas_produtos(imp_mes_id) where imp_mes_id is not null;
-- os serviços de cada comanda (a agenda do dia, o relatório e o caixa procuram por aqui)
create index if not exists ag_as_ag on ag_agendamento_servicos(agendamento_id);
create index if not exists ag_vp_ref on ag_vendas_produtos(venda_ref) where venda_ref is not null;

-- ---------------------------------------------------------------------------- comparar nomes
-- para achar o serviço ou o produto do cadastro: sem acento, sem pontuação e sem espaço
-- ("-CORTE DE CABELO" = "Corte de Cabelo."; "BARBA+CARECA" = "Barba + Careca")
create or replace function ag_imp_k(p text) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(ag_imp_norm(p), '[^a-z0-9]', '', 'g')
$$;
-- ... ou as mesmas palavras em outra ordem, sem o "s" do plural ("ACABAMENTO (PEZINHO)" = "Pezinho / acabamento")
create or replace function ag_imp_kw(p text) returns text
language sql immutable set search_path = public as $$
  select coalesce(string_agg(z.w, ' ' order by z.w), '')
    from (select distinct regexp_replace(x.w, 's$', '') w
            from regexp_split_to_table(regexp_replace(ag_imp_norm(p), '[^a-z0-9]+', ' ', 'g'), ' ') x(w)
           where x.w <> '') z
$$;

-- ---------------------------------------------------------------------------- só leitura
-- Comanda, pagamento ou venda que veio do Agenda Serviço não muda nem sai, a não ser pelas funções
-- desta migração (que ligam 'ag.imp' só durante o trabalho delas). Chave estrangeira que vira nula
-- (ex.: produto apagado do cadastro) passa, porque não mexe no que a comanda foi.
create or replace function ag_imp_guarda() returns trigger
language plpgsql set search_path = public as $$
declare v_o jsonb; v_n jsonb; k text;
begin
  if coalesce(current_setting('ag.imp', true), '') = 'on' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    v_o := to_jsonb(old); v_n := to_jsonb(new);
    foreach k in array array['barbeiro_id', 'produto_id', 'servico_id', 'forma_id', 'checkout_id'] loop
      if v_n ? k and jsonb_typeof(v_n->k) = 'null' then v_o := v_o - k; v_n := v_n - k; end if;
    end loop;
    if v_o = v_n then return new; end if;
  end if;
  raise exception 'motivo:importado';
end; $$;

-- serviço, pagamento, venda, crédito ou link de pagamento novo numa comanda que veio do Agenda Serviço
create or replace function ag_imp_guarda_filho() returns trigger
language plpgsql set search_path = public as $$
begin
  if coalesce(current_setting('ag.imp', true), '') = 'on' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if old.agendamento_id is not null
       and exists(select 1 from ag_agendamentos a where a.id = old.agendamento_id and a.imp_mes_id is not null) then
      raise exception 'motivo:importado'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    if old.agendamento_id is not null
       and exists(select 1 from ag_agendamentos a where a.id = old.agendamento_id and a.imp_mes_id is not null) then
      raise exception 'motivo:importado'; end if;
    if new.agendamento_id is not distinct from old.agendamento_id then return new; end if;
  end if;
  if new.agendamento_id is not null
     and exists(select 1 from ag_agendamentos a where a.id = new.agendamento_id and a.imp_mes_id is not null) then
    raise exception 'motivo:importado'; end if;
  return new;
end; $$;

-- "aa" no nome: roda antes das outras regras de antes (elas rodam em ordem alfabética)
drop trigger if exists ag_aa_imp_guarda on ag_agendamentos;
create trigger ag_aa_imp_guarda before update or delete on ag_agendamentos
  for each row when (old.imp_mes_id is not null) execute function ag_imp_guarda();
drop trigger if exists ag_aa_imp_guarda on ag_pagamentos;
create trigger ag_aa_imp_guarda before update or delete on ag_pagamentos
  for each row when (old.imp_mes_id is not null) execute function ag_imp_guarda();
drop trigger if exists ag_aa_imp_guarda on ag_vendas_produtos;
create trigger ag_aa_imp_guarda before update or delete on ag_vendas_produtos
  for each row when (old.imp_mes_id is not null) execute function ag_imp_guarda();
drop trigger if exists ag_aa_imp_filho on ag_agendamento_servicos;
create trigger ag_aa_imp_filho before insert or update or delete on ag_agendamento_servicos
  for each row execute function ag_imp_guarda_filho();
drop trigger if exists ag_aa_imp_filho on ag_pagamentos;
create trigger ag_aa_imp_filho before insert or update of agendamento_id on ag_pagamentos
  for each row when (new.agendamento_id is not null) execute function ag_imp_guarda_filho();
drop trigger if exists ag_aa_imp_filho on ag_vendas_produtos;
create trigger ag_aa_imp_filho before insert or update of agendamento_id on ag_vendas_produtos
  for each row when (new.agendamento_id is not null) execute function ag_imp_guarda_filho();
drop trigger if exists ag_aa_imp_filho on ag_credito_usos;
create trigger ag_aa_imp_filho before insert or update of agendamento_id on ag_credito_usos
  for each row when (new.agendamento_id is not null) execute function ag_imp_guarda_filho();
drop trigger if exists ag_aa_imp_filho on ag_checkouts;
create trigger ag_aa_imp_filho before insert or update of agendamento_id on ag_checkouts
  for each row when (new.agendamento_id is not null) execute function ag_imp_guarda_filho();

-- ---------------------------------------------------------------------------- levar para a agenda
-- Leva as comandas de um mês importado para a agenda (pode rodar de novo: o que o mês já tinha
-- levado sai antes, e o resultado é o mesmo). Devolve o resumo, que também fica guardado no mês.
-- Sem nada para levar, não mexe em nada (o que já estava na agenda continua lá).
-- jit desligado: as tabelas de trabalho são temporárias e sem estatística, e o Postgres gastaria
-- mais tempo compilando a consulta do que rodando.
create or replace function ag_imp_agenda(b uuid, p_mes date) returns jsonb
language plpgsql set search_path = public set client_min_messages = warning set jit = off as $$
declare m ag_imp_meses; v_cfg ag_config; v_hoje date := ag_hoje(); v_dt boolean;
        v_nc int := 0; v_ns int := 0; v_np int := 0; v_npg int := 0; v_nv int := 0; v_info jsonb; v_res jsonb;
begin
  select * into m from ag_imp_meses
   where barbearia_id = b and origem = 'agenda_servico' and mes = p_mes for update;
  if m.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  select * into v_cfg from ag_config where barbearia_id = b;
  v_dt := coalesce(v_cfg.comissao_desconta_taxa, false);

  -- profissional do relatório -> profissional do cadastro de hoje (nome ou apelido, sem acento)
  drop table if exists _imp_b;
  create temp table _imp_b on commit drop as
    select x.profissional, ag_imp_barbeiro(b, x.profissional) barbeiro_id
      from (select s.profissional from ag_imp_servicos s where s.mes_id = m.id
            union select p.profissional from ag_imp_produtos p where p.mes_id = m.id) x;

  -- serviço do relatório -> serviço do cadastro (o mesmo nome sem pontuação, ou as mesmas palavras)
  drop table if exists _imp_sm;
  create temp table _imp_sm on commit drop as
    select x.servico, k.id servico_id, k.nome, coalesce(k.is_adicional, false) adicional,
           coalesce(k.sem_tempo, false) sem_tempo, k.duracao_min, k.comissao_pct
      from (select distinct s.servico from ag_imp_servicos s where s.mes_id = m.id) x
      left join lateral (
        select s.id, s.nome, s.is_adicional, s.sem_tempo, s.duracao_min, s.comissao_pct
          from ag_servicos s
         where s.barbearia_id = b and ag_imp_k(x.servico) <> ''
           and (ag_imp_k(s.nome) = ag_imp_k(x.servico) or ag_imp_kw(s.nome) = ag_imp_kw(x.servico))
         order by (ag_imp_k(s.nome) = ag_imp_k(x.servico)) desc, s.ativo desc, s.ordem nulls last, s.nome
         limit 1) k on true;

  -- produto do relatório -> produto do cadastro
  drop table if exists _imp_pm;
  create temp table _imp_pm on commit drop as
    select x.produto, k.id produto_id, k.nome, k.comissao_pct
      from (select distinct p.produto from ag_imp_produtos p where p.mes_id = m.id) x
      left join lateral (
        select pr.id, pr.nome, pr.comissao_pct from ag_produtos pr
         where pr.barbearia_id = b and ag_imp_k(x.produto) <> ''
           and (ag_imp_k(pr.nome) = ag_imp_k(x.produto) or ag_imp_kw(pr.nome) = ag_imp_kw(x.produto))
         order by (ag_imp_k(pr.nome) = ag_imp_k(x.produto)) desc, pr.ativo desc, pr.ordem nulls last, pr.nome
         limit 1) k on true;

  -- forma de pagamento: a do cadastro com o mesmo nome; a taxa é a do Agenda Serviço naquele mês
  -- (página 1), ou a do cadastro, ou zero
  drop table if exists _imp_fm;
  create temp table _imp_fm on commit drop as
    select x.forma,
           (select f.id from ag_formas_pagamento f
             where f.barbearia_id = b and ag_imp_norm(f.nome) = ag_imp_norm(x.forma)
             order by f.ativo desc limit 1) forma_id,
           coalesce((select a.taxa_pct from ag_imp_formas a
                      where a.mes_id = m.id and ag_imp_norm(a.forma) = ag_imp_norm(x.forma) limit 1),
                    (select f.taxa_pct from ag_formas_pagamento f
                      where f.barbearia_id = b and ag_imp_norm(f.nome) = ag_imp_norm(x.forma)
                      order by f.ativo desc limit 1), 0) taxa_pct
      from (select distinct nullif(nullif(btrim(s.forma), ''), '-') forma from ag_imp_servicos s where s.mes_id = m.id) x
     where x.forma is not null;

  -- as linhas de serviço, com a duração do cadastro (a do profissional, se tiver). Serviço que não está
  -- no cadastro: 30 minutos se for do clube (conta nas horas do clube), senão não soma tempo.
  drop table if exists _imp_l;
  create temp table _imp_l on commit drop as
    select s.id lid, s.data, s.hora, s.profissional, bb.barbeiro_id, ag_imp_norm(s.cliente) cn, s.cliente,
           s.servico, s.valor, s.clube, nullif(nullif(btrim(s.forma), ''), '-') forma,
           sm.servico_id, sm.nome cat_nome, coalesce(sm.adicional, false) adicional, sm.comissao_pct,
           case when sm.servico_id is null then case when s.clube then 30 else 0 end
                when sm.adicional and sm.sem_tempo then 0
                else coalesce(bs.duracao_min, sm.duracao_min, 0) end dur,
           null::uuid cmd_id
      from ag_imp_servicos s
      join _imp_b bb on bb.profissional = s.profissional
      left join _imp_sm sm on sm.servico = s.servico
      left join ag_barbeiro_servico bs on bs.barbeiro_id = bb.barbeiro_id and bs.servico_id = sm.servico_id
     where s.mes_id = m.id;

  -- as comandas: mesmo dia, hora, profissional e cliente. O bloco na agenda vai até o próximo horário
  -- (diferente) do profissional, se ele começou antes de acabar o tempo do cadastro; 15 min no mínimo
  -- (também a última do dia); duas comandas no mesmo horário vão as duas até o próximo. Começo depois
  -- de 23:44 fica em 23:44 e nada passa das 23:59.
  drop table if exists _imp_c;
  create temp table _imp_c on commit drop as
    with g as (
      select l.data, l.hora, l.profissional, l.barbeiro_id, l.cn, min(l.cliente) cliente,
             bool_or(l.clube) clube, sum(l.valor) servicos, sum(l.dur)::int dur
        from _imp_l l
       where l.barbeiro_id is not null and l.hora is not null and l.data < v_hoje
       group by l.data, l.hora, l.profissional, l.barbeiro_id, l.cn
    ), h as (
      select x.barbeiro_id, x.data, x.hora, lead(x.hora) over (partition by x.barbeiro_id, x.data order by x.hora) prox
        from (select distinct g.barbeiro_id, g.data, g.hora from g) x
    ), w as (
      select g.*, h.prox, least(ag_t2m(g.hora), 1424) ini, case when g.dur > 0 then g.dur else 30 end bloco
        from g join h on h.barbeiro_id = g.barbeiro_id and h.data = g.data and h.hora = g.hora
    )
    select gen_random_uuid() id, w.data, w.hora, ag_m2t(w.ini) ini, w.profissional, w.barbeiro_id, w.cn, w.cliente,
           w.clube, w.servicos,
           ag_m2t(least(w.ini + greatest(case when w.prox is not null
                                              then least(w.bloco, ag_t2m(w.prox) - ag_t2m(w.hora))
                                              else w.bloco end, 15), 1439)) fim
      from w;
  update _imp_l l set cmd_id = c.id from _imp_c c
   where c.data = l.data and c.hora = l.hora and c.profissional = l.profissional and c.cn = l.cn;

  -- produtos: na primeira comanda do mesmo dia, profissional e cliente; se não tiver, venda avulsa
  -- (de quem vendeu, ou da barbearia quando o profissional não está no cadastro)
  drop table if exists _imp_c1;
  create temp table _imp_c1 on commit drop as
    select distinct on (c.data, c.profissional, c.cn) c.data, c.profissional, c.cn, c.id
      from _imp_c c where c.cn <> ''
     order by c.data, c.profissional, c.cn, c.hora, c.id;
  drop table if exists _imp_p;
  create temp table _imp_p on commit drop as
    select p.id lid, p.data, p.profissional, bb.barbeiro_id, p.cn, p.produto, p.qtd, p.valor,
           c1.id cmd_id, pm.produto_id, pm.nome cat_nome, pm.comissao_pct, p.valor valor_final
      from (select pp.id, pp.data, pp.profissional, ag_imp_norm(pp.cliente) cn, pp.produto, pp.qtd, pp.valor
              from ag_imp_produtos pp where pp.mes_id = m.id and pp.data < v_hoje) p
      join _imp_b bb on bb.profissional = p.profissional
      left join _imp_pm pm on pm.produto = p.produto
      left join _imp_c1 c1 on c1.data = p.data and c1.profissional = p.profissional and c1.cn = p.cn;
  -- o relatório traz o preço de tabela; a página 1 de cada profissional já vem com os descontos
  update _imp_p x set valor_final = round(x.valor * f.fator, 2)
    from (select p.profissional,
                 case when sum(p.valor) > 0 and r.produtos is not null then least(r.produtos / sum(p.valor), 1) else 1 end fator
            from ag_imp_produtos p
            left join ag_imp_resumo r on r.mes_id = m.id and r.profissional = p.profissional
           where p.mes_id = m.id
           group by p.profissional, r.produtos) f
   where f.profissional = x.profissional;
  -- os centavos do arredondamento: um centavo por item, dos maiores para os menores, até a soma de cada
  -- profissional bater com a página 1 (nenhum item passa do preço de tabela nem fica abaixo de zero)
  with t as (
    select x.profissional, r.produtos alvo, sum(x.valor_final) soma, count(*) n,
           (select count(*) from ag_imp_produtos y where y.mes_id = m.id and y.profissional = x.profissional) n_mes
      from _imp_p x join ag_imp_resumo r on r.mes_id = m.id and r.profissional = x.profissional
     group by x.profissional, r.produtos
  ), d as (
    select t.profissional, sign(t.alvo - t.soma) sinal, round(abs(t.alvo - t.soma) * 100)::int k
      from t where t.n = t.n_mes and abs(t.alvo - t.soma) between 0.005 and 0.5
  ), a as (
    select x.lid, d.sinal, d.k,
           row_number() over (partition by x.profissional order by x.valor_final desc, x.data, x.lid) ordem
      from _imp_p x join d on d.profissional = x.profissional
     where x.valor_final + d.sinal * 0.01 between 0 and x.valor
  )
  update _imp_p x set valor_final = x.valor_final + a.sinal * 0.01
    from a where x.lid = a.lid and a.ordem <= a.k;

  -- vendas avulsas: uma por dia, profissional e cliente
  drop table if exists _imp_v;
  create temp table _imp_v on commit drop as
    select gen_random_uuid() ref, x.data, x.profissional, x.cn, sum(x.valor_final) total
      from _imp_p x where x.cmd_id is null
     group by x.data, x.profissional, x.cn;

  -- quanto cada forma de pagamento pagou em cada comanda (pelas linhas de serviço)
  drop table if exists _imp_cf;
  create temp table _imp_cf on commit drop as
    select l.cmd_id, l.forma, sum(l.valor) valor
      from _imp_l l where l.cmd_id is not null and l.forma is not null
     group by l.cmd_id, l.forma;

  -- o valor de cada comanda: serviços + produtos dela (com o desconto); a forma principal é a que pagou mais
  drop table if exists _imp_t;
  create temp table _imp_t on commit drop as
    select c.id, c.servicos + coalesce(p.vf, 0) total, coalesce(p.lista, 0) - coalesce(p.vf, 0) desconto,
           coalesce(fp.forma, 'Não informada') forma_principal, 0::numeric taxa
      from _imp_c c
      left join (select x.cmd_id, sum(x.valor) lista, sum(x.valor_final) vf from _imp_p x
                  where x.cmd_id is not null group by x.cmd_id) p on p.cmd_id = c.id
      left join (select distinct on (cf.cmd_id) cf.cmd_id, cf.forma from _imp_cf cf
                  order by cf.cmd_id, cf.valor desc, cf.forma) fp on fp.cmd_id = c.id;

  -- os pagamentos: um por forma. O que veio sem forma, os produtos e uma forma que somou zero ou menos
  -- (um desconto lançado numa forma) ficam na forma principal (comanda sem forma nenhuma: "Não informada"),
  -- então os pagamentos somam o total da comanda. A taxa é a de cada forma.
  drop table if exists _imp_pg;
  create temp table _imp_pg on commit drop as
    with o as (
      select cf.cmd_id, cf.forma, cf.valor
        from _imp_cf cf join _imp_t t on t.id = cf.cmd_id
       where cf.forma <> t.forma_principal and cf.valor > 0
    )
    select y.cmd_id, y.forma_nome, fm.forma_id, coalesce(fm.taxa_pct, 0) taxa_pct, y.valor,
           round(y.valor * coalesce(fm.taxa_pct, 0) / 100, 2) taxa_valor
      from (select t.id cmd_id, t.forma_principal forma_nome, t.total - coalesce(s.outras, 0) valor
              from _imp_t t
              left join (select o.cmd_id, sum(o.valor) outras from o group by o.cmd_id) s on s.cmd_id = t.id
            union all
            select o.cmd_id, o.forma, o.valor from o) y
      left join _imp_fm fm on fm.forma = y.forma_nome
     where y.valor > 0;
  update _imp_t t set taxa = s.taxa
    from (select pg.cmd_id, sum(pg.taxa_valor) taxa from _imp_pg pg group by pg.cmd_id) s
   where s.cmd_id = t.id;

  -- o que ficou de fora e os avisos (vale também quando não há nada para levar)
  v_info := jsonb_build_object(
    -- para o valor da hora do clube no relatório: as assinaturas da página 1 de quem veio para a agenda,
    -- e os minutos de clube que vieram
    'clube_pool', (select coalesce(sum(r.assinaturas), 0) from ag_imp_resumo r
                    where r.mes_id = m.id and ag_imp_barbeiro(b, r.profissional) is not null),
    'clube_min', (select coalesce(sum(l.dur), 0) from _imp_l l where l.cmd_id is not null and l.clube),
    'pulados', (select coalesce(jsonb_agg(jsonb_build_object('profissional', z.profissional, 'comandas', z.n, 'valor', z.v)
                                          order by z.v desc, z.profissional), '[]'::jsonb)
                  from (select y.profissional, count(*) n, sum(y.v) v
                          from (select l.profissional, sum(l.valor) v from _imp_l l where l.barbeiro_id is null
                                 group by l.profissional, l.data, l.hora, l.cn) y
                         group by y.profissional) z),
    'sem_horario', (select count(*) from _imp_l where barbeiro_id is not null and hora is null),
    'de_hoje', (select count(*) from _imp_l where barbeiro_id is not null and hora is not null and data >= v_hoje),
    'fora_do_cadastro', (select count(*) from _imp_l where cmd_id is not null and servico_id is null),
    -- comandas do sistema novo nos mesmos dias (para avisar se o mês já tinha começado a ser usado aqui)
    'ja_no_sistema', (select count(*) from ag_agendamentos a
                       where a.barbearia_id = b and a.imp_mes_id is null and a.data between m.inicio and m.fim
                         and a.status in ('concluido', 'confirmado')));

  -- nada para levar (nenhuma comanda, mesmo que o mês tenha produtos): não mexe em nada,
  -- e o que já estava na agenda continua lá
  if not exists(select 1 from _imp_c) then
    return jsonb_build_object('ok', false, 'motivo', 'nada_para_agenda', 'mes', m.mes, 'na_agenda', m.na_agenda,
             'comandas', 0, 'clube', 0, 'servicos', 0, 'produtos', 0, 'vendas_avulsas', 0, 'pagamentos', 0, 'valor', 0) || v_info;
  end if;

  perform set_config('ag.imp', 'on', true);
  -- o que esse mês já tinha levado sai antes (os serviços, pagamentos e produtos das comandas saem junto)
  delete from ag_agendamentos where imp_mes_id = m.id;
  delete from ag_vendas_produtos where imp_mes_id = m.id;
  delete from ag_pagamentos where imp_mes_id = m.id;

  insert into ag_agendamentos(id, barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave,
         data, inicio, fim, duracao_min, is_clube, status, origem, criado_em, concluido_em, atualizado_em,
         desconto, total, imp_mes_id)
  select c.id, b, c.barbeiro_id, left(coalesce(nullif(btrim(c.cliente), ''), 'Cliente sem nome'), 120), '',
         'as:' || coalesce(nullif(c.cn, ''), c.id::text),
         c.data, c.ini, c.fim, ag_t2m(c.fim) - ag_t2m(c.ini), c.clube, 'concluido', 'agenda_servico',
         (c.data + c.hora) at time zone 'America/Sao_Paulo', (c.data + c.fim) at time zone 'America/Sao_Paulo', now(),
         t.desconto, t.total, m.id
    from _imp_c c join _imp_t t on t.id = c.id;
  get diagnostics v_nc = row_count;

  -- serviços: preço e valor final = o do relatório; comissão pelas regras do sistema novo (clube: pelas
  -- horas, no relatório). Com "a comissão desconta a taxa", sai o que as taxas da comanda levaram.
  insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube,
         valor_final, comissao_pct, comissao_valor)
  select l.cmd_id, l.servico_id,
         left(coalesce(l.cat_nome, nullif(btrim(l.servico, ' -'), ''),
                       case when l.clube then 'Serviço do clube' else 'Serviço sem nome' end), 120),
         l.dur, l.valor,
         case when l.adicional then 'adicional'
              when row_number() over (partition by l.cmd_id order by l.adicional, l.clube desc, l.valor desc, l.lid) = 1
                then 'principal'
              else 'adicional' end,
         l.clube, l.valor, q.pct, round(l.valor * (1 - q.ratio) * q.pct / 100, 2)
    from _imp_l l
    join _imp_t t on t.id = l.cmd_id
    join ag_barbeiros br on br.id = l.barbeiro_id
    cross join lateral (select case when l.clube then 0 else coalesce(l.comissao_pct, br.comissao_servico, 0) end pct,
                               case when v_dt and t.total > 0 then t.taxa / t.total else 0 end ratio) q;
  get diagnostics v_ns = row_count;

  insert into ag_pagamentos(barbearia_id, agendamento_id, data, forma_id, forma_nome, valor, taxa_pct, taxa_valor,
         criado_em, imp_mes_id)
  select b, pg.cmd_id, c.data, pg.forma_id, pg.forma_nome, pg.valor, pg.taxa_pct, pg.taxa_valor,
         (c.data + c.fim) at time zone 'America/Sao_Paulo', m.id
    from _imp_pg pg join _imp_c c on c.id = pg.cmd_id;
  get diagnostics v_npg = row_count;

  -- produtos (sem mexer no estoque): comissão de quem vendeu, pelas regras do sistema novo
  insert into ag_vendas_produtos(barbearia_id, agendamento_id, venda_ref, barbeiro_id, data, produto_id, nome, qtd,
         preco_unit, total, valor_final, comissao_pct, comissao_valor, criado_em, imp_mes_id)
  select b, x.cmd_id, v.ref, x.barbeiro_id, x.data, x.produto_id,
         left(coalesce(x.cat_nome, nullif(btrim(x.produto, ' -'), ''), 'Produto'), 120), x.qtd,
         round(x.valor / x.qtd, 2), x.valor, x.valor_final, q.pct, round(x.valor_final * (1 - q.ratio) * q.pct / 100, 2),
         coalesce((c.data + c.fim) at time zone 'America/Sao_Paulo', (x.data + time '12:00') at time zone 'America/Sao_Paulo'),
         m.id
    from _imp_p x
    left join _imp_v v on x.cmd_id is null and v.data = x.data and v.profissional = x.profissional and v.cn = x.cn
    left join _imp_c c on c.id = x.cmd_id
    left join _imp_t t on t.id = x.cmd_id
    left join ag_barbeiros br on br.id = x.barbeiro_id
    cross join lateral (select case when x.barbeiro_id is null then 0 else coalesce(x.comissao_pct, br.comissao_produto, 0) end pct,
                               case when v_dt and coalesce(t.total, 0) > 0 then t.taxa / t.total else 0 end ratio) q;
  get diagnostics v_np = row_count;

  -- o pagamento das vendas avulsas (o relatório não diz a forma)
  insert into ag_pagamentos(barbearia_id, venda_ref, data, forma_nome, valor, taxa_pct, taxa_valor, criado_em, imp_mes_id)
  select b, v.ref, v.data, 'Não informada', v.total, 0, 0, (v.data + time '12:00') at time zone 'America/Sao_Paulo', m.id
    from _imp_v v where v.total > 0;
  get diagnostics v_nv = row_count;
  v_npg := v_npg + v_nv;

  v_res := jsonb_build_object(
    'comandas', v_nc, 'clube', (select count(*) from _imp_c where clube), 'servicos', v_ns,
    'produtos', v_np, 'vendas_avulsas', (select count(*) from _imp_v), 'pagamentos', v_npg,
    'valor', (select coalesce(sum(total), 0) from _imp_t) + (select coalesce(sum(total), 0) from _imp_v)) || v_info;
  update ag_imp_meses set na_agenda = true, agenda_em = now(), agenda_resumo = v_res where id = m.id;
  perform set_config('ag.imp', '', true);
  return jsonb_build_object('ok', true, 'mes', m.mes) || v_res;
end; $$;

-- tira da agenda as comandas de um mês importado (o histórico do mês continua)
create or replace function ag_imp_agenda_tirar(b uuid, p_mes date) returns jsonb
language plpgsql set search_path = public as $$
declare m ag_imp_meses; v_n int;
begin
  select * into m from ag_imp_meses
   where barbearia_id = b and origem = 'agenda_servico' and mes = p_mes for update;
  if m.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  perform set_config('ag.imp', 'on', true);
  delete from ag_agendamentos where imp_mes_id = m.id;
  get diagnostics v_n = row_count;
  delete from ag_vendas_produtos where imp_mes_id = m.id;
  delete from ag_pagamentos where imp_mes_id = m.id;
  update ag_imp_meses set na_agenda = false, agenda_em = null, agenda_resumo = null where id = m.id;
  perform set_config('ag.imp', '', true);
  return jsonb_build_object('ok', true, 'mes', m.mes, 'comandas', v_n);
end; $$;

-- a parte do clube que veio do Agenda Serviço num período: em cada mês levado para a agenda, as
-- assinaturas da página 1 × (minutos de clube do período ÷ minutos de clube do mês)
create or replace function ag_imp_clube_periodo(b uuid, p_de date, p_ate date) returns numeric
language sql stable set search_path = public as $$
  select coalesce(round(sum(case when (m.agenda_resumo->>'clube_min')::numeric > 0
              then (m.agenda_resumo->>'clube_pool')::numeric * x.mins / (m.agenda_resumo->>'clube_min')::numeric
              else 0 end), 2), 0)
    from ag_imp_meses m
    cross join lateral (select coalesce(sum(i.duracao_min), 0) mins
                          from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
                         where g.imp_mes_id = m.id and g.data between p_de and p_ate and i.is_clube) x
   where m.barbearia_id = b and m.na_agenda and m.inicio <= p_ate and m.fim >= p_de
$$;

-- ---------------------------------------------------------------------------- painel
-- as comandas de um dia do mês importado, por profissional, como o Agenda Serviço lançou. d = {mes, data}
-- (sem data, ou data sem lançamento: o último dia com lançamento). Produtos: na primeira comanda do
-- mesmo dia, profissional e cliente, pelo preço de tabela; sem comanda, ficam em "avulsos".
create or replace function ag_x_imp_comandas(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare m ag_imp_meses; v_data date; v_dias jsonb; v_prof jsonb; v_tot jsonb;
begin
  select * into m from ag_imp_meses
   where barbearia_id = b and origem = 'agenda_servico' and mes = ag_imp_mes_de(d->>'mes');
  if m.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  begin
    v_data := nullif(d->>'data', '')::date;
  exception when others then v_data := null;
  end;

  select coalesce(jsonb_agg(jsonb_build_object('data', dd.data, 'comandas', coalesce(cc.n, 0),
           'valor', coalesce(cc.v, 0) + coalesce(pp.v, 0)) order by dd.data), '[]'::jsonb)
    into v_dias
    from (select s.data from ag_imp_servicos s where s.mes_id = m.id
          union select p.data from ag_imp_produtos p where p.mes_id = m.id) dd
    left join (select x.data, count(*) n, sum(x.v) v
                 from (select s.data, sum(s.valor) v from ag_imp_servicos s where s.mes_id = m.id
                        group by s.data, s.hora, s.profissional, ag_imp_norm(s.cliente)) x
                group by x.data) cc on cc.data = dd.data
    left join (select p.data, sum(p.valor) v from ag_imp_produtos p where p.mes_id = m.id group by p.data) pp
           on pp.data = dd.data;

  if v_data is null or not exists(select 1 from jsonb_array_elements(v_dias) e where (e->>'data')::date = v_data) then
    select max((e->>'data')::date) into v_data from jsonb_array_elements(v_dias) e;
  end if;

  with l as (
    select s.*, ag_imp_norm(s.cliente) cn from ag_imp_servicos s where s.mes_id = m.id and s.data = v_data
  ), c as (
    select l.profissional, l.hora, l.cn, min(l.cliente) cliente, bool_or(l.clube) clube,
           string_agg(distinct nullif(nullif(btrim(l.forma), ''), '-'), ' + '
                      order by nullif(nullif(btrim(l.forma), ''), '-')) forma, sum(l.valor) servicos,
           jsonb_agg(jsonb_build_object(
             'nome', coalesce(nullif(btrim(l.servico, ' -'), ''), case when l.clube then 'Serviço do clube' else 'Serviço sem nome' end),
             'valor', l.valor, 'clube', l.clube) order by l.valor desc, l.servico) itens
      from l group by l.profissional, l.hora, l.cn
  ), p as (
    select pp.produto, pp.qtd, pp.valor, pp.cliente, pp.profissional, ag_imp_norm(pp.cliente) cn,
           (select c2.hora from c c2 where c2.profissional = pp.profissional and c2.cn = ag_imp_norm(pp.cliente)
              and ag_imp_norm(pp.cliente) <> '' and c2.hora is not null order by c2.hora limit 1) hora_c
      from ag_imp_produtos pp where pp.mes_id = m.id and pp.data = v_data
  ), pf as (
    select x.profissional, coalesce(min(r.ordem), 999) ordem
      from (select c.profissional from c union select p.profissional from p) x
      left join ag_imp_resumo r on r.mes_id = m.id and r.profissional = x.profissional
     group by x.profissional
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'profissional', pf.profissional, 'cadastro', ag_imp_barbeiro(b, pf.profissional) is not null,
      'qtd', (select count(*) from c where c.profissional = pf.profissional),
      'total', coalesce((select sum(c.servicos) from c where c.profissional = pf.profissional), 0)
             + coalesce((select sum(p.valor) from p where p.profissional = pf.profissional), 0),
      'comandas', coalesce((select jsonb_agg(jsonb_build_object(
                      'hora', to_char(c.hora, 'HH24:MI'), 'cliente', c.cliente, 'clube', c.clube, 'forma', c.forma,
                      'servicos', c.itens,
                      'produtos', coalesce((select jsonb_agg(jsonb_build_object('nome', p.produto, 'qtd', p.qtd, 'valor', p.valor)
                                                             order by p.produto)
                                              from p where p.profissional = c.profissional and p.cn = c.cn and p.hora_c = c.hora), '[]'::jsonb),
                      'total', c.servicos + coalesce((select sum(p.valor) from p
                                                       where p.profissional = c.profissional and p.cn = c.cn and p.hora_c = c.hora), 0))
                      order by c.hora nulls last, c.cliente)
                     from c where c.profissional = pf.profissional), '[]'::jsonb),
      'avulsos', coalesce((select jsonb_agg(jsonb_build_object('nome', p.produto, 'qtd', p.qtd, 'valor', p.valor, 'cliente', p.cliente)
                                            order by p.produto)
                             from p where p.profissional = pf.profissional and p.hora_c is null), '[]'::jsonb))
      order by pf.ordem, pf.profissional), '[]'::jsonb),
    jsonb_build_object('comandas', (select count(*) from c),
                       'servicos', (select coalesce(sum(c.servicos), 0) from c),
                       'produtos', (select coalesce(sum(p.valor), 0) from p),
                       'clube', (select count(*) from c where c.clube))
    into v_prof, v_tot
    from pf;

  return jsonb_build_object('ok', true, 'mes', m.mes, 'data', v_data, 'dias', v_dias,
    'profissionais', coalesce(v_prof, '[]'::jsonb),
    'totais', coalesce(v_tot, jsonb_build_object('comandas', 0, 'servicos', 0, 'produtos', 0, 'clube', 0)),
    'na_agenda', m.na_agenda);
end; $$;

create or replace function ag_x_imp_agenda(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_mes date := ag_imp_mes_de(d->>'mes');
begin
  if v_mes is null then return jsonb_build_object('ok', false, 'motivo', 'mes'); end if;
  return ag_imp_agenda(b, v_mes);
end; $$;

create or replace function ag_x_imp_agenda_tirar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_mes date := ag_imp_mes_de(d->>'mes');
begin
  if v_mes is null then return jsonb_build_object('ok', false, 'motivo', 'mes'); end if;
  return ag_imp_agenda_tirar(b, v_mes);
end; $$;

-- ---------------------------------------------------------------------------- funções que já existiam
-- (cópia da última versão de cada uma, com o que a 032 muda)

-- trocar um mês importado tira da agenda as comandas que ele tinha levado (o painel avisa) (base: 031_importado.sql)
create or replace function ag_imp_mes_criar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_mes date := ag_imp_mes_de(d->>'mes');
        v_ini date; v_fim date; v_id uuid; v_old uuid; v_estava boolean;
begin
  if b is null or not exists(select 1 from ag_config c where c.barbearia_id = b) then
    return jsonb_build_object('ok', false, 'motivo', 'barbearia'); end if;
  if v_mes is null then return jsonb_build_object('ok', false, 'motivo', 'mes'); end if;
  begin
    v_ini := (d->>'inicio')::date; v_fim := (d->>'fim')::date;
  exception when others then return jsonb_build_object('ok', false, 'motivo', 'periodo'); end;
  if v_ini is null or v_fim is null or v_ini > v_fim or v_ini < v_mes
     or v_fim > (v_mes + interval '1 month' - interval '1 day')::date then
    return jsonb_build_object('ok', false, 'motivo', 'periodo'); end if;
  if jsonb_typeof(d->'resumo') is distinct from 'array' or jsonb_array_length(d->'resumo') = 0 then
    return jsonb_build_object('ok', false, 'motivo', 'resumo'); end if;
  select id, na_agenda into v_old, v_estava from ag_imp_meses
   where barbearia_id = b and origem = 'agenda_servico' and mes = v_mes;
  if v_old is not null then
    if not coalesce((d->>'substituir')::boolean, false) then
      return jsonb_build_object('ok', false, 'motivo', 'ja_importado', 'mes', v_mes); end if;
    perform set_config('ag.imp', 'on', true);
    delete from ag_imp_meses where id = v_old;
    perform set_config('ag.imp', '', true);
  end if;
  insert into ag_imp_meses(barbearia_id, mes, inicio, fim, arquivo, total)
  values (b, v_mes, v_ini, v_fim, left(nullif(btrim(d->>'arquivo'), ''), 120),
          case when jsonb_typeof(d->'total') = 'object' then jsonb_build_object(
            'servicos', coalesce((d->'total'->>'servicos')::numeric, 0),
            'produtos', coalesce((d->'total'->>'produtos')::numeric, 0),
            'assinaturas', coalesce((d->'total'->>'assinaturas')::numeric, 0),
            'bruto', coalesce((d->'total'->>'bruto')::numeric, 0),
            'comissoes', coalesce((d->'total'->>'comissoes')::numeric, 0),
            'liquido', coalesce((d->'total'->>'liquido')::numeric, 0)) end)
  returning id into v_id;
  insert into ag_imp_resumo(mes_id, ordem, profissional, barbeiro_id, servicos, produtos, assinaturas, bruto, comissoes, liquido)
  select v_id, o, btrim(r->>'profissional'), ag_imp_barbeiro(b, r->>'profissional'),
         coalesce((r->>'servicos')::numeric, 0), coalesce((r->>'produtos')::numeric, 0),
         coalesce((r->>'assinaturas')::numeric, 0), coalesce((r->>'bruto')::numeric, 0),
         coalesce((r->>'comissoes')::numeric, 0), coalesce((r->>'liquido')::numeric, 0)
    from jsonb_array_elements(d->'resumo') with ordinality x(r, o)
   where coalesce(btrim(r->>'profissional'), '') <> '';
  insert into ag_imp_formas(mes_id, ordem, forma, bruto, taxa_pct, liquido)
  select v_id, o, btrim(f->>'forma'), coalesce((f->>'bruto')::numeric, 0),
         coalesce((f->>'taxa_pct')::numeric, 0), coalesce((f->>'liquido')::numeric, 0)
    from jsonb_array_elements(case when jsonb_typeof(d->'formas') = 'array' then d->'formas' else '[]'::jsonb end)
         with ordinality x(f, o)
   where coalesce(btrim(f->>'forma'), '') <> '';
  return jsonb_build_object('ok', true, 'mes_id', v_id, 'mes', v_mes,
    'profissionais', (select count(*) from ag_imp_resumo where mes_id = v_id),
    'sem_cadastro', (select coalesce(jsonb_agg(profissional order by ordem), '[]'::jsonb)
                       from ag_imp_resumo where mes_id = v_id and barbeiro_id is null),
    'estava_na_agenda', coalesce(v_estava, false));
end; $$;

-- apagar o mês tira da agenda as comandas que ele levou (base: 031_importado.sql)
create or replace function ag_x_imp_apagar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_mes date := ag_imp_mes_de(d->>'mes'); v_id uuid; v_s int; v_p int; v_a int;
begin
  select id into v_id from ag_imp_meses where barbearia_id = b and origem = 'agenda_servico' and mes = v_mes;
  if v_id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  select count(*) into v_s from ag_imp_servicos where mes_id = v_id;
  select count(*) into v_p from ag_imp_produtos where mes_id = v_id;
  select count(*) into v_a from ag_agendamentos where imp_mes_id = v_id;
  perform set_config('ag.imp', 'on', true);
  delete from ag_imp_meses where id = v_id;
  perform set_config('ag.imp', '', true);
  return jsonb_build_object('ok', true, 'mes', v_mes, 'servicos', v_s, 'produtos', v_p, 'comandas_agenda', v_a);
end; $$;

-- a lista de meses diz quais estão na agenda (base: 031_importado.sql)
create or replace function ag_x_imp_meses(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true, 'meses', coalesce(jsonb_agg(x.j order by x.mes desc), '[]'::jsonb))
  from (
    select m.mes, jsonb_build_object(
      'mes', m.mes, 'inicio', m.inicio, 'fim', m.fim, 'origem', m.origem,
      'na_agenda', m.na_agenda, 'agenda_em', m.agenda_em,
      'comandas_agenda', coalesce((m.agenda_resumo->>'comandas')::int, 0),
      'servicos', coalesce((m.total->>'servicos')::numeric, sum(r.servicos), 0),
      'produtos', coalesce((m.total->>'produtos')::numeric, sum(r.produtos), 0),
      'assinaturas', coalesce((m.total->>'assinaturas')::numeric, sum(r.assinaturas), 0),
      'bruto', coalesce((m.total->>'bruto')::numeric, sum(r.bruto), 0),
      'comissoes', coalesce((m.total->>'comissoes')::numeric, sum(r.comissoes), 0),
      'liquido', coalesce((m.total->>'liquido')::numeric, sum(r.liquido), 0),
      'atendimentos', (select count(distinct s.data::text || ' ' || coalesce(s.hora::text, '') || ' ' || s.profissional
                                       || ' ' || ag_imp_norm(s.cliente))
                         from ag_imp_servicos s where s.mes_id = m.id),
      'profissionais', (select coalesce(jsonb_agg(jsonb_build_object(
            'profissional', q.profissional, 'barbeiro_id', q.barbeiro_id,
            'servicos', q.servicos, 'produtos', q.produtos, 'assinaturas', q.assinaturas,
            'bruto', q.bruto, 'comissoes', q.comissoes, 'liquido', q.liquido,
            'atendimentos', (select count(distinct s.data::text || ' ' || coalesce(s.hora::text, '') || ' '
                                             || ag_imp_norm(s.cliente))
                               from ag_imp_servicos s where s.mes_id = m.id and s.profissional = q.profissional))
            order by q.ordem), '[]'::jsonb)
          from ag_imp_resumo q where q.mes_id = m.id)) j
    from ag_imp_meses m left join ag_imp_resumo r on r.mes_id = m.id
    where m.barbearia_id = b
    group by m.id
  ) x
$$;

-- o mês diz se está na agenda e o resumo do que foi levado (base: 031_importado.sql)
create or replace function ag_x_imp_mes(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare m ag_imp_meses;
        v_prof jsonb; v_tot jsonb; v_formas jsonb; v_cont jsonb; v_top jsonb; v_topp jsonb; v_dias jsonb;
        v_taxas numeric; v_tab numeric;
begin
  select * into m from ag_imp_meses
   where barbearia_id = b and origem = 'agenda_servico' and mes = ag_imp_mes_de(d->>'mes');
  if m.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'profissional', r.profissional, 'barbeiro_id', r.barbeiro_id,
      'servicos', r.servicos, 'produtos', r.produtos, 'assinaturas', r.assinaturas,
      'bruto', r.bruto, 'comissoes', r.comissoes, 'liquido', r.liquido,
      'produtos_tabela', coalesce((select sum(p.valor) from ag_imp_produtos p
                                    where p.mes_id = m.id and p.profissional = r.profissional), 0),
      'atendimentos', coalesce(v.n, 0), 'clube', coalesce(v.cl, 0), 'avulso', coalesce(v.n, 0) - coalesce(v.cl, 0))
      order by r.ordem), '[]'::jsonb)
    into v_prof
    from ag_imp_resumo r
    left join (select x.profissional, count(*) n, count(*) filter (where x.clube) cl
                 from (select s.profissional, bool_or(s.clube) clube from ag_imp_servicos s where s.mes_id = m.id
                        group by s.profissional, s.data, s.hora, ag_imp_norm(s.cliente)) x
                group by x.profissional) v on v.profissional = r.profissional
   where r.mes_id = m.id;

  select coalesce(jsonb_agg(jsonb_build_object('forma', f.forma, 'bruto', f.bruto, 'taxa_pct', f.taxa_pct,
           'taxa', f.bruto - f.liquido, 'liquido', f.liquido) order by f.ordem), '[]'::jsonb),
         coalesce(sum(f.bruto - f.liquido), 0)
    into v_formas, v_taxas
    from ag_imp_formas f where f.mes_id = m.id;

  select coalesce(sum(p.valor), 0) into v_tab from ag_imp_produtos p where p.mes_id = m.id;
  select jsonb_build_object(
      'servicos', coalesce((m.total->>'servicos')::numeric, sum(r.servicos), 0),
      'produtos', coalesce((m.total->>'produtos')::numeric, sum(r.produtos), 0),
      'assinaturas', coalesce((m.total->>'assinaturas')::numeric, sum(r.assinaturas), 0),
      'bruto', coalesce((m.total->>'bruto')::numeric, sum(r.bruto), 0),
      'comissoes', coalesce((m.total->>'comissoes')::numeric, sum(r.comissoes), 0),
      'liquido', coalesce((m.total->>'liquido')::numeric, sum(r.liquido), 0),
      'taxas', v_taxas,
      'casa', coalesce((m.total->>'liquido')::numeric, sum(r.liquido), 0) - v_taxas,
      'produtos_tabela', v_tab)
    into v_tot from ag_imp_resumo r where r.mes_id = m.id;

  select jsonb_build_object(
      'linhas', (select count(*) from ag_imp_servicos s where s.mes_id = m.id),
      'atendimentos', count(*), 'clube', count(*) filter (where x.clube),
      'avulso', count(*) filter (where not x.clube),
      'sem_nome', (select count(*) from ag_imp_servicos s where s.mes_id = m.id and s.servico = ''),
      'produtos_linhas', (select count(*) from ag_imp_produtos p where p.mes_id = m.id),
      'produtos_qtd', (select coalesce(sum(p.qtd), 0) from ag_imp_produtos p where p.mes_id = m.id),
      'dias_trabalhados', count(distinct x.data))
    into v_cont
    from (select s.data, bool_or(s.clube) clube from ag_imp_servicos s where s.mes_id = m.id
           group by s.profissional, s.data, s.hora, ag_imp_norm(s.cliente)) x;

  -- clube: a maioria das linhas daquele serviço é do clube
  select coalesce(jsonb_agg(jsonb_build_object('nome', z.nome, 'qtd', z.n, 'valor', z.v, 'clube', z.cl)
           order by z.n desc, z.v desc, z.nome), '[]'::jsonb)
    into v_top
    from (select min(s.servico) nome, count(*) n, coalesce(sum(s.valor), 0) v, count(*) filter (where s.clube) * 2 > count(*) cl
            from ag_imp_servicos s where s.mes_id = m.id
           group by ag_imp_norm(s.servico)
           order by count(*) desc, coalesce(sum(s.valor), 0) desc limit 15) z;

  select coalesce(jsonb_agg(jsonb_build_object('nome', z.nome, 'qtd', z.n, 'valor', z.v)
           order by z.n desc, z.v desc, z.nome), '[]'::jsonb)
    into v_topp
    from (select min(p.produto) nome, sum(p.qtd) n, coalesce(sum(p.valor), 0) v
            from ag_imp_produtos p where p.mes_id = m.id
           group by ag_imp_norm(p.produto)
           order by sum(p.qtd) desc, coalesce(sum(p.valor), 0) desc limit 15) z;

  -- dia da semana: 1 = segunda ... 7 = domingo; datas = quantos dias daquele dia da semana tiveram atendimento
  select coalesce(jsonb_agg(jsonb_build_object('dia', z.dia, 'atendimentos', z.n, 'clube', z.cl, 'datas', z.dt) order by z.dia), '[]'::jsonb)
    into v_dias
    from (select extract(isodow from x.data)::int dia, count(*) n, count(*) filter (where x.clube) cl, count(distinct x.data) dt
            from (select s.data, bool_or(s.clube) clube from ag_imp_servicos s where s.mes_id = m.id
                   group by s.profissional, s.data, s.hora, ag_imp_norm(s.cliente)) x
           group by 1) z;

  return jsonb_build_object('ok', true, 'mes', m.mes, 'inicio', m.inicio, 'fim', m.fim, 'origem', m.origem,
    'arquivo', m.arquivo, 'importado_em', m.criado_em,
    'totais', v_tot, 'profissionais', v_prof, 'formas', v_formas, 'contagem', v_cont,
    'top_servicos', v_top, 'top_produtos', v_topp, 'dias', v_dias,
    'agenda', jsonb_build_object('na_agenda', m.na_agenda, 'em', m.agenda_em, 'resumo', m.agenda_resumo));
end; $$;

-- relatório: nos meses do Agenda Serviço levados para a agenda, o clube daquele mês entra no valor da hora (base: 004c_painel.sql)
create or replace function ag_x_relatorio(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  v_de date := coalesce(nullif(d->>'de','')::date, date_trunc('month', ag_hoje())::date);
  v_ate date := coalesce(nullif(d->>'ate','')::date, ag_hoje());
  v_agora timestamp := ag_agora();
  v_reg numeric; v_as numeric; v_pool numeric; v_horas numeric; v_vh numeric;
  v_serv numeric; v_prod numeric; v_taxas numeric; v_com numeric;
  v_barbs jsonb; v_formas jsonb; v_top jsonb; v_cont jsonb;
begin
  if v_ate < v_de then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  select coalesce(sum(valor),0) into v_reg from ag_clube_receb where barbearia_id = b and data between v_de and v_ate;
  -- 032: as horas de clube das comandas do Agenda Serviço contam; o dinheiro do clube daquele mês
  -- (página 1 do relatório de lá) entra junto, proporcional às horas de clube do período
  v_as := ag_imp_clube_periodo(b, v_de, v_ate);
  v_pool := coalesce(nullif(d->>'clube_recebido','')::numeric, v_reg + v_as);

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
    'clube', jsonb_build_object('registrado', v_reg, 'agenda_servico', v_as, 'usado', v_pool, 'horas', round(v_horas, 2), 'valor_hora', round(v_vh, 2)),
    'taxas', v_taxas, 'comissoes', v_com, 'casa', v_serv + v_prod + v_pool - v_com - v_taxas,
    'barbeiros', v_barbs, 'formas', v_formas, 'top_servicos', v_top, 'contagem', v_cont,
    'desconta_taxa', (select comissao_desconta_taxa from ag_config where barbearia_id = b));
end; $$;

-- caixa: marca o pagamento que veio do Agenda Serviço (o painel não oferece desfazer) (base: 025_vagas_credito.sql)
create or replace function ag_x_caixa(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_dia date := coalesce(nullif(d->>'data','')::date, ag_hoje());
begin
  return jsonb_build_object('ok', true, 'data', v_dia,
    'pagamentos', coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'forma_nome',p.forma_nome,'valor',p.valor,'imp',p.imp_mes_id is not null,
         'taxa_valor',p.taxa_valor,'agendamento_id',p.agendamento_id,'venda_ref',p.venda_ref,'cliente',g.cliente_nome,
         'inicio',to_char(g.inicio,'HH24:MI'),
         'barbeiro',(select coalesce(br.apelido,br.nome) from ag_barbeiros br where br.id = coalesce(g.barbeiro_id,
                       (select v.barbeiro_id from ag_vendas_produtos v where v.venda_ref = p.venda_ref limit 1))),
         'descricao', case when p.agendamento_id is not null
                           then (select string_agg(i.nome, ' + ') from ag_agendamento_servicos i where i.agendamento_id = p.agendamento_id)
                           else (select string_agg(v.qtd || 'x ' || v.nome, ', ') from ag_vendas_produtos v where v.venda_ref = p.venda_ref) end)
         order by p.criado_em)
       from ag_pagamentos p left join ag_agendamentos g on g.id = p.agendamento_id
      where p.barbearia_id = b and p.data = v_dia), '[]'::jsonb),
    'movimentos', coalesce((select jsonb_agg(to_jsonb(m) order by m.criado_em) from ag_caixa_mov m
                             where m.barbearia_id = b and m.data = v_dia), '[]'::jsonb),
    'por_forma', coalesce((select jsonb_agg(jsonb_build_object('forma',z.forma,'recebido',z.recebido,'taxas',z.taxas,
                     'entradas',z.entradas,'saidas',z.saidas,'saldo',z.recebido + z.entradas - z.saidas) order by z.forma)
       from (select u.forma, sum(u.recebido) recebido, sum(u.taxas) taxas, sum(u.entradas) entradas, sum(u.saidas) saidas
               from (select p.forma_nome forma, p.valor recebido, p.taxa_valor taxas, 0::numeric entradas, 0::numeric saidas
                       from ag_pagamentos p where p.barbearia_id = b and p.data = v_dia
                     union all
                     select m.forma_nome, 0, 0, case when m.tipo in ('entrada','abertura') then m.valor else 0 end,
                            case when m.tipo = 'saida' then m.valor else 0 end
                       from ag_caixa_mov m where m.barbearia_id = b and m.data = v_dia) u
              group by u.forma) z), '[]'::jsonb),
    'dinheiro_esperado', (select coalesce(sum(q.x),0) from (
         select p.valor x from ag_pagamentos p where p.barbearia_id = b and p.data = v_dia and lower(p.forma_nome) = 'dinheiro'
         union all
         select case when m.tipo = 'saida' then -m.valor else m.valor end from ag_caixa_mov m
          where m.barbearia_id = b and m.data = v_dia and lower(m.forma_nome) = 'dinheiro') q),
    'fechamento', (select to_jsonb(f) from ag_caixa_fech f where f.barbearia_id = b and f.data = v_dia),
    'a_receber', (select jsonb_build_object('qtd', count(*), 'valor', coalesce(sum(x.a_receber), 0))
                    from ag_agendamentos x where x.barbearia_id = b and x.status = 'concluido' and x.a_receber > 0),
    'creditos', (select jsonb_build_object('qtd', count(*), 'valor', coalesce(sum(k.saldo), 0))
                   from ag_creditos k where k.barbearia_id = b and k.status = 'aberto' and k.saldo > 0
                    and k.expira_em >= ag_hoje()));
end; $$;

-- agenda do dia: marca a comanda do Agenda Serviço (só leitura) e não procura clube para ela (base: 025_vagas_credito.sql)
create or replace function ag_x_dia(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_data date := coalesce(nullif(d->>'data','')::date, ag_hoje()); v_cob jsonb;
begin
  -- assinantes com horário no dia que têm mensalidade em aberto até o dia, ou contrato inadimplente
  select coalesce(jsonb_object_agg(x.ch, x.j), '{}'::jsonb) into v_cob from (
    select g.ch ch,
           jsonb_build_object('contrato', s.status, 'qtd', coalesce(p.qtd, 0), 'valor', coalesce(p.valor, 0),
                              'vencimento', p.venc) j
      from (select distinct a.cliente_chave ch from ag_agendamentos a
             where a.barbearia_id = b and a.data = v_data and a.status in ('confirmado','concluido')
               and a.imp_mes_id is null) g
      join ag_assinantes s on s.barbearia_id = b and s.telefone_chave = ag_titular(b, g.ch) and not s.excluido
      left join lateral (select count(*) qtd, sum(c.valor) valor, min(c.vencimento) venc
                           from ag_cob_ciclos(b, v_data - 400, v_data, s.telefone_chave) c
                          where c.status in ('aberta','vencida')) p on true
     where s.status = 'inadimplente' or p.qtd > 0
  ) x;

  return jsonb_build_object('ok', true, 'data', v_data, 'dow', extract(dow from v_data)::int,
    'agendamentos', coalesce((select jsonb_agg(jsonb_build_object(
        'id',a.id,'barbeiro_id',a.barbeiro_id,'inicio',to_char(a.inicio,'HH24:MI'),'fim',to_char(a.fim,'HH24:MI'),
        'duracao_min',a.duracao_min,'cliente_nome',a.cliente_nome,'cliente_telefone',a.cliente_telefone,
        'cliente_chave',a.cliente_chave,'is_clube',a.is_clube,'status',a.status,'origem',a.origem,'obs',a.obs,
        'encaixe',a.encaixe,'recorrente',a.recorrencia_id is not null,'desconto',a.desconto,'total',a.total,
        'credito_usado',a.credito_usado,'a_receber',a.a_receber,'imp',a.imp_mes_id is not null,
        'credito_disp', case when a.status = 'confirmado' then (ag_cred_info(b, a.cliente_chave)->>'saldo')::numeric end,
        'assinante', a.imp_mes_id is null and exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = ag_titular(b, a.cliente_chave)
                              and s.status = 'ativo' and not s.excluido),
        'clube_cob', case when a.status in ('confirmado','concluido') then v_cob -> a.cliente_chave end,
        'desc_membro', a.status = 'confirmado' and exists(select 1 from ag_assinantes s where s.barbearia_id = b
                         and s.telefone_chave = ag_titular(b, a.cliente_chave) and s.status in ('ativo','inadimplente') and not s.excluido)
                       and ag_membro_desc(b, a.cliente_chave),
        'servicos', coalesce((select jsonb_agg(jsonb_build_object('servico_id',i.servico_id,'nome',i.nome,'preco',i.preco,
                                     'duracao_min',i.duracao_min,'tipo',i.tipo,'is_clube',i.is_clube,'valor_final',i.valor_final)
                                     order by i.tipo desc, i.nome)
                                from ag_agendamento_servicos i where i.agendamento_id = a.id),'[]'::jsonb),
        'produtos', coalesce((select jsonb_agg(jsonb_build_object('nome',v.nome,'qtd',v.qtd,'total',v.total,
                                     'barbeiro_id',v.barbeiro_id,'barbearia',v.barbeiro_id is null))
                                from ag_vendas_produtos v where v.agendamento_id = a.id),'[]'::jsonb),
        'pagamentos', coalesce((select jsonb_agg(jsonb_build_object('forma_nome',p.forma_nome,'valor',p.valor,'online',p.checkout_id is not null))
                                from ag_pagamentos p where p.agendamento_id = a.id),'[]'::jsonb)
      ) order by a.inicio) from ag_agendamentos a where a.barbearia_id = b and a.data = v_data),'[]'::jsonb),
    'bloqueios', coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'barbeiro_id',x.barbeiro_id,
        'inicio',to_char(x.inicio,'HH24:MI'),'fim',to_char(x.fim,'HH24:MI'),'motivo',x.motivo,
        'recorrente',x.recorrencia_id is not null) order by x.inicio)
      from ag_bloqueios x where x.barbearia_id = b and x.data = v_data),'[]'::jsonb),
    'vagas', coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'barbeiro_id',v.barbeiro_id,
        'inicio',to_char(v.inicio,'HH24:MI'),'fim',to_char(v.fim,'HH24:MI'),'visivel',v.visivel,'obs',v.obs,
        'recorrente',v.recorrencia_id is not null) order by v.inicio)
      from ag_vagas v where v.barbearia_id = b and v.data = v_data),'[]'::jsonb),
    'resumo', (select jsonb_build_object(
        'agendados',  count(*) filter (where g.status = 'confirmado'),
        'concluidos', count(*) filter (where g.status = 'concluido'),
        'cancelados', count(*) filter (where g.status = 'cancelado'),
        'faltas',     count(*) filter (where g.status = 'nao_compareceu'),
        'faturado', (select coalesce(sum(p.valor),0) from ag_pagamentos p where p.barbearia_id = b and p.data = v_data))
      from ag_agendamentos g where g.barbearia_id = b and g.data = v_data)
  );
end; $$;

-- Clube › Resumo continua só com o sistema novo (o dinheiro do clube do Agenda Serviço não está em Recebimentos) (base: 008_clube_cobrancas.sql)
create or replace function ag_x_clube_resumo(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  v_hoje date := ag_hoje(); v_agora timestamp := ag_agora();
  v_de date := coalesce(ag_cob_data(d->>'de'), ag_mes(ag_hoje()));
  v_ate date := coalesce(ag_cob_data(d->>'ate'), (ag_mes(ag_hoje()) + interval '1 month' - interval '1 day')::date);
  v_cob jsonb; v_uso jsonb; v_serv jsonb; v_pan jsonb; v_cont jsonb;
  v_receb numeric; v_prev numeric; v_min numeric; v_venc int; v_fim date; v_ini date; v_base date;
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
  select coalesce(sum(r.valor), 0) into v_receb from ag_clube_receb r where r.barbearia_id = b and r.data between v_de and v_ate;
  v_uso := v_uso || jsonb_build_object(
    'recebido', v_receb, 'previsto', v_prev,
    'valor_hora', case when v_min > 0 then round(v_receb / (v_min / 60.0), 2) else 0 end,
    'valor_hora_previsto', case when v_min > 0 then round(v_prev / (v_min / 60.0), 2) else 0 end,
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

-- quem pode: comandas do mês importado (Relatórios); levar para a agenda e tirar (só o dono) (base: 031_importado.sql)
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
  return false;
end; $$;

-- as ações novas do painel (base: 031_importado.sql)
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
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
-- Nenhuma destas é pública: as do painel passam pelo ag_adm; as outras são internas.
revoke all on function ag_imp_k(text) from public, anon, authenticated;
revoke all on function ag_imp_kw(text) from public, anon, authenticated;
revoke all on function ag_imp_guarda() from public, anon, authenticated;
revoke all on function ag_imp_guarda_filho() from public, anon, authenticated;
revoke all on function ag_imp_agenda(uuid, date) from public, anon, authenticated;
revoke all on function ag_imp_agenda_tirar(uuid, date) from public, anon, authenticated;
revoke all on function ag_imp_clube_periodo(uuid, date, date) from public, anon, authenticated;
revoke all on function ag_x_imp_comandas(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_x_imp_agenda(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_x_imp_agenda_tirar(uuid, jsonb) from public, anon, authenticated;
