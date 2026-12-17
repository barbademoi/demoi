-- ============================================================================
-- 025: vagas a mais, bloqueio que se repete, mais de um telefone por plano do clube,
-- crédito do cliente quando um horário pago é cancelado, comissão de produto de quem
-- ofereceu e cancelar mensagem do WhatsApp na comanda.
--
--   · Vagas a mais (ag_vagas): cada profissional cadastra horários a mais, antes ou
--     depois do expediente, no almoço ou dentro do dia normal. "Só no painel": o site
--     não mostra (dentro do expediente, o horário fica reservado para marcar pelo
--     painel, pelo WhatsApp). "Site para avulsos": o site mostra só para quem marca
--     serviço avulso e não é do clube. No painel, marcar numa vaga não precisa de
--     encaixe. Pode repetir (toda semana, a cada 2 semanas, todo dia de trabalho).
--   · Bloqueio que se repete: o mesmo bloqueio em vários dias ganha uma série
--     (recorrencia_id). Apagar: só este dia, ou este e os próximos.
--   · Telefones a mais no plano (ag_assinante_fones): pai e filho no mesmo plano, cada
--     um com o próprio celular e nome. O telefone a mais é reconhecido como do clube
--     no site e no painel, com os serviços, o atraso e o desconto do plano. O horário
--     fica no nome e no telefone de quem vai ser atendido. Limite de horários do clube:
--     por pessoa (padrão) ou pelo plano todo (Configurações).
--   · Crédito do cliente (ag_creditos): cancelou um horário que já estava pago (pelo
--     painel, pelo site ou pelo WhatsApp), o valor vira crédito por 7 dias
--     (Configurações). Marcou outro horário nesse prazo, o crédito é usado sozinho
--     (ag_agendamentos.credito_usado; não entra no caixa de novo: o dinheiro já entrou
--     no dia em que foi pago). Reembolsar (com saída no caixa, se quiser) ou anular
--     pelo painel. No site, horário pago agora pode ser desmarcado (vira crédito).
--   · Produto na comanda: a comissão é de quem ofereceu (o profissional da comanda,
--     outro profissional) ou da barbearia (sem comissão).
--   · Comanda: o "x" numa mensagem do WhatsApp que ainda está na fila cancela o envio.
--
-- Só mexe nas tabelas e funções ag_* do sistema novo. Só acrescenta colunas e tabelas.
-- Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- colunas novas
alter table ag_config add column if not exists credito_ativo boolean not null default true;
alter table ag_config add column if not exists credito_dias int not null default 7;
alter table ag_config add column if not exists clube_limite_por text not null default 'pessoa';
alter table ag_bloqueios add column if not exists recorrencia_id uuid;
create index if not exists ag_bloq_rec on ag_bloqueios(recorrencia_id) where recorrencia_id is not null;
alter table ag_agendamentos add column if not exists credito_usado numeric(10,2) not null default 0;

-- ---------------------------------------------------------------- telefones a mais de um plano do clube
create table if not exists ag_assinante_fones(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  assinante_id uuid not null references ag_assinantes(id) on delete cascade,
  nome text not null,
  telefone text not null,
  telefone_chave text not null,
  criado_em timestamptz not null default now(),
  unique (barbearia_id, telefone_chave)
);
create index if not exists ag_assin_fones_assin on ag_assinante_fones(assinante_id);
alter table ag_assinante_fones enable row level security;
revoke all on table ag_assinante_fones from public, anon, authenticated;

-- ---------------------------------------------------------------- vagas a mais
create table if not exists ag_vagas(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  barbeiro_id uuid not null references ag_barbeiros(id) on delete cascade,
  data date not null,
  inicio time not null,
  fim time not null,
  visivel text not null default 'painel' check (visivel in ('painel', 'avulso')),   -- só no painel | site para avulsos
  obs text,
  recorrencia_id uuid,
  criado_em timestamptz not null default now(),
  check (fim > inicio)
);
create index if not exists ag_vagas_dia on ag_vagas(barbearia_id, data, barbeiro_id);
create index if not exists ag_vagas_rec on ag_vagas(recorrencia_id) where recorrencia_id is not null;
alter table ag_vagas enable row level security;
revoke all on table ag_vagas from public, anon, authenticated;

-- ---------------------------------------------------------------- crédito do cliente
create table if not exists ag_creditos(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  cliente_chave text not null,
  cliente_nome text,
  cliente_telefone text,
  origem_agendamento_id uuid references ag_agendamentos(id) on delete set null,
  -- cancelamento: o que foi pago no horário cancelado; devolucao: crédito usado num horário que
  -- depois foi cancelado, quando o crédito de onde ele saiu já tinha sido fechado
  origem text not null default 'cancelamento' check (origem in ('cancelamento', 'devolucao')),
  valor numeric(10,2) not null check (valor > 0),
  saldo numeric(10,2) not null check (saldo >= 0),
  expira_em date not null,
  status text not null default 'aberto' check (status in ('aberto', 'usado', 'reembolsado', 'anulado')),
  obs text,
  reembolso_forma text,
  reembolsado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists ag_cred_cli on ag_creditos(barbearia_id, cliente_chave, status);
create index if not exists ag_cred_origem on ag_creditos(origem_agendamento_id);
alter table ag_creditos enable row level security;
revoke all on table ag_creditos from public, anon, authenticated;

create table if not exists ag_credito_usos(
  id bigint generated always as identity primary key,
  barbearia_id uuid not null,
  credito_id uuid not null references ag_creditos(id) on delete cascade,
  agendamento_id uuid not null references ag_agendamentos(id) on delete cascade,
  valor numeric(10,2) not null check (valor > 0),
  criado_em timestamptz not null default now()
);
create index if not exists ag_cred_uso_ag on ag_credito_usos(agendamento_id);
create index if not exists ag_cred_uso_cred on ag_credito_usos(credito_id);
alter table ag_credito_usos enable row level security;
revoke all on table ag_credito_usos from public, anon, authenticated;

-- ---------------------------------------------------------------- comandas a receber
-- o cliente foi atendido e paga depois (Pix em casa, filho que veio sem os pais): a comanda fecha com o
-- que falta em a_receber. Pago pelo link (baixa sozinha) ou "Recebi" no painel (baixa à mão).
alter table ag_agendamentos add column if not exists a_receber numeric(10,2) not null default 0;
create index if not exists ag_ag_receber on ag_agendamentos(barbearia_id, data) where a_receber > 0;
-- Pix copia e cola da mensagem de cobrança (a chave é a mesma que o cliente já usa para pagar)
alter table ag_config add column if not exists receber_pix_tipo text;
alter table ag_config add column if not exists receber_pix_chave text;
alter table ag_config add column if not exists receber_pix_nome text;
alter table ag_config add column if not exists receber_pix_cidade text;
alter table ag_config add column if not exists receber_texto text;              -- vazio: texto padrão
alter table ag_config add column if not exists receber_mandar text not null default 'link';  -- link | pix | os_dois
-- ---------------------------------------------------------------- ajudantes: telefones a mais do plano
-- de quem é o plano: um telefone a mais (filho, esposa) responde com o telefone do titular;
-- qualquer outro número responde ele mesmo
create or replace function ag_titular(p_b uuid, p_chave text) returns text
language sql stable set search_path = public as $$
  select coalesce((select a.telefone_chave
                     from ag_assinante_fones f join ag_assinantes a on a.id = f.assinante_id
                    where f.barbearia_id = p_b and f.telefone_chave = p_chave and not a.excluido
                      and a.telefone_chave <> p_chave
                      and not exists(select 1 from ag_assinantes x where x.barbearia_id = p_b
                                        and x.telefone_chave = p_chave and not x.excluido)
                    limit 1), p_chave) $$;

-- todos os telefones do plano (titular e os a mais)
create or replace function ag_chaves_plano(p_b uuid, p_chave text) returns text[]
language sql stable set search_path = public as $$
  select array(select ag_titular(p_b, p_chave)
               union
               select f.telefone_chave from ag_assinante_fones f join ag_assinantes a on a.id = f.assinante_id
                where a.barbearia_id = p_b and a.telefone_chave = ag_titular(p_b, p_chave) and not a.excluido) $$;

-- telefones que entram na conta do limite de horários do clube: por pessoa (padrão) ou pelo plano todo
create or replace function ag_chaves_limite(p_b uuid, p_chave text) returns text[]
language sql stable set search_path = public as $$
  select case when coalesce((select clube_limite_por from ag_config where barbearia_id = p_b), 'pessoa') = 'plano'
              then ag_chaves_plano(p_b, p_chave) else array[p_chave] end $$;

-- nome de quem usa o telefone: o do telefone a mais, ou o do titular
create or replace function ag_assin_nome(p_b uuid, p_chave text) returns text
language sql stable set search_path = public as $$
  select case when ag_titular(p_b, p_chave) <> p_chave
              then (select f.nome from ag_assinante_fones f where f.barbearia_id = p_b and f.telefone_chave = p_chave)
              else (select a.nome from ag_assinantes a where a.barbearia_id = p_b and a.telefone_chave = p_chave) end $$;

-- titular excluído: os telefones a mais saem junto
create or replace function ag_assin_fones_limpa() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.excluido and not old.excluido then
    delete from ag_assinante_fones where assinante_id = new.id;
  end if;
  return null;
end; $$;
drop trigger if exists ag_assin_fones_limpa on ag_assinantes;
create trigger ag_assin_fones_limpa after update of excluido on ag_assinantes
  for each row execute function ag_assin_fones_limpa();

-- ---------------------------------------------------------------- ajudantes: horários com as vagas a mais
-- janelas em que o profissional atende no dia, em minutos do dia [ini, fim):
--   painel: expediente (até o fechamento) + todas as vagas a mais (podem passar do fechamento)
--   site:   expediente sem as vagas a mais (elas são marcadas pelo painel)
--   avulso: expediente sem as vagas "só no painel" + as vagas "site para avulsos"
create or replace function ag_janelas(p_b uuid, p_barb uuid, p_data date, p_modo text)
returns table(ini int, fim int) language sql stable set search_path = public as $$
  with c as (select coalesce((select ag_t2m(x.fechamento) from ag_config x where x.barbearia_id = p_b), 1440) as fech),
  trab as (select ag_t2m(h.inicio) as i, least(ag_t2m(h.fim), (select fech from c)) as f
             from ag_horarios h where h.barbeiro_id = p_barb and h.dow = extract(dow from p_data)::int),
  vg as (select ag_t2m(v.inicio) as i, ag_t2m(v.fim) as f, v.visivel
           from ag_vagas v where v.barbearia_id = p_b and v.barbeiro_id = p_barb and v.data = p_data),
  m as (select g.m from generate_series(0, 1439) g(m)
         where case p_modo
           when 'painel' then exists(select 1 from trab t where g.m >= t.i and g.m < t.f)
                           or exists(select 1 from vg where g.m >= vg.i and g.m < vg.f)
           when 'avulso' then (exists(select 1 from trab t where g.m >= t.i and g.m < t.f)
                               and not exists(select 1 from vg where vg.visivel = 'painel' and g.m >= vg.i and g.m < vg.f))
                           or exists(select 1 from vg where vg.visivel = 'avulso' and g.m >= vg.i and g.m < vg.f)
           else exists(select 1 from trab t where g.m >= t.i and g.m < t.f)
                and not exists(select 1 from vg where g.m >= vg.i and g.m < vg.f)
         end),
  ilhas as (select m.m, m.m - row_number() over (order by m.m) as grp from m)
  select min(ilhas.m)::int, (max(ilhas.m) + 1)::int from ilhas group by grp order by 1 $$;

-- o horário [p_ini, p_fim) (minutos) cabe numa janela? null = cabe; senão o motivo de sempre
create or replace function ag_fora(p_b uuid, p_barb uuid, p_data date, p_ini int, p_fim int, p_modo text)
returns text language sql stable set search_path = public as $$
  select case
    when exists(select 1 from ag_janelas(p_b, p_barb, p_data, p_modo) j where j.ini <= p_ini and j.fim >= p_fim) then null
    when p_fim > coalesce((select ag_t2m(x.fechamento) from ag_config x where x.barbearia_id = p_b), 1440) then 'fora_expediente'
    else 'fora_horario' end $$;

-- datas de uma repetição: de .. até (no máximo 1 ano), só nos dias da semana escolhidos, a cada N semanas
create or replace function ag_datas_serie(p_de date, p_ate date, p_dias int[], p_a_cada int)
returns setof date language sql immutable set search_path = public as $$
  select g::date from generate_series(p_de::timestamp, greatest(p_de, least(coalesce(p_ate, p_de), p_de + 366))::timestamp,
                                      interval '1 day') g
   where (p_dias is null or cardinality(p_dias) = 0 or extract(dow from g)::int = any(p_dias))
     and ((g::date - p_de) / 7) % greatest(coalesce(p_a_cada, 1), 1) = 0 $$;

-- ---------------------------------------------------------------- ajudantes: crédito do cliente
-- crédito aberto do cliente (null se não tem)
create or replace function ag_cred_info(p_b uuid, p_chave text) returns jsonb
language sql stable set search_path = public as $$
  select case when coalesce(sum(k.saldo), 0) >= 0.01
              then jsonb_build_object('saldo', sum(k.saldo), 'expira_em', min(k.expira_em)) end
    from ag_creditos k
   where k.barbearia_id = p_b and k.cliente_chave = p_chave and k.status = 'aberto' and k.saldo > 0
     and k.expira_em >= ag_hoje() $$;

-- horário cancelado com pagamento: o que foi pago e ainda não virou crédito vira crédito
create or replace function ag_cred_gerar(p_ag uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare a ag_agendamentos; c ag_config; v_pago numeric; v_ja numeric; v_id uuid;
begin
  select * into a from ag_agendamentos where id = p_ag;
  if a.id is null or a.status <> 'cancelado' then return null; end if;
  select * into c from ag_config where barbearia_id = a.barbearia_id;
  if not coalesce(c.credito_ativo, true) then return null; end if;
  select coalesce(sum(p.valor), 0) into v_pago from ag_pagamentos p where p.agendamento_id = a.id;
  select coalesce(sum(k.valor), 0) into v_ja from ag_creditos k
   where k.origem_agendamento_id = a.id and k.origem = 'cancelamento' and k.status <> 'anulado';
  if v_pago - v_ja < 0.01 then return null; end if;
  insert into ag_creditos(barbearia_id, cliente_chave, cliente_nome, cliente_telefone, origem_agendamento_id,
                          origem, valor, saldo, expira_em)
  values (a.barbearia_id, a.cliente_chave, a.cliente_nome, a.cliente_telefone, a.id, 'cancelamento',
          round(v_pago - v_ja, 2), round(v_pago - v_ja, 2), ag_hoje() + least(greatest(coalesce(c.credito_dias, 7), 1), 365))
  returning id into v_id;
  return v_id;
end; $$;

-- usa o crédito aberto do cliente no horário, até p_max; devolve quanto usou
create or replace function ag_cred_aplicar(p_b uuid, p_ag uuid, p_max numeric) returns numeric
language plpgsql security definer set search_path = public as $$
declare a ag_agendamentos; v_falta numeric := round(coalesce(p_max, 0), 2); v_usado numeric := 0; k ag_creditos; v_q numeric;
begin
  if v_falta < 0.01 then return 0; end if;
  if not coalesce((select x.credito_ativo from ag_config x where x.barbearia_id = p_b), true) then return 0; end if;
  select * into a from ag_agendamentos where id = p_ag and barbearia_id = p_b;
  if a.id is null then return 0; end if;
  for k in select * from ag_creditos x
            where x.barbearia_id = p_b and x.cliente_chave = a.cliente_chave and x.status = 'aberto'
              and x.saldo > 0 and x.expira_em >= ag_hoje()
            order by x.expira_em, x.criado_em for update loop
    exit when v_falta < 0.01;
    v_q := least(k.saldo, v_falta);
    update ag_creditos set saldo = saldo - v_q, status = case when saldo - v_q < 0.01 then 'usado' else 'aberto' end,
           atualizado_em = now() where id = k.id;
    insert into ag_credito_usos(barbearia_id, credito_id, agendamento_id, valor) values (p_b, k.id, a.id, v_q);
    v_usado := v_usado + v_q; v_falta := v_falta - v_q;
  end loop;
  if v_usado > 0 then
    update ag_agendamentos set credito_usado = credito_usado + v_usado where id = a.id;
  end if;
  return v_usado;
end; $$;

-- horário marcado: usa o crédito no que falta pagar dos serviços
create or replace function ag_cred_usar(p_b uuid, p_ag uuid) returns numeric
language plpgsql security definer set search_path = public as $$
declare a ag_agendamentos; v_falta numeric;
begin
  select * into a from ag_agendamentos where id = p_ag and barbearia_id = p_b;
  if a.id is null or a.status <> 'confirmado' then return 0; end if;
  v_falta := coalesce((select sum(i.preco) from ag_agendamento_servicos i where i.agendamento_id = a.id), 0)
             - coalesce((select sum(p.valor) from ag_pagamentos p where p.agendamento_id = a.id), 0)
             - a.credito_usado;
  return ag_cred_aplicar(p_b, p_ag, v_falta);
end; $$;

-- devolve o crédito usado no horário (tudo, ou só p_valor) para o crédito de onde saiu; se esse crédito
-- já foi reembolsado ou anulado, vira um crédito novo com o mesmo prazo. Não mexe no horário.
create or replace function ag_cred_voltar(p_ag uuid, p_valor numeric default null) returns numeric
language plpgsql security definer set search_path = public as $$
declare u ag_credito_usos; k ag_creditos; v_resta numeric := p_valor; v_q numeric; v_tot numeric := 0;
begin
  for u in select * from ag_credito_usos where agendamento_id = p_ag order by id desc for update loop
    exit when v_resta is not null and v_resta < 0.01;
    v_q := case when v_resta is null then u.valor else least(u.valor, v_resta) end;
    select * into k from ag_creditos where id = u.credito_id for update;
    if k.status in ('aberto', 'usado') then
      update ag_creditos set saldo = saldo + v_q, status = 'aberto', atualizado_em = now() where id = k.id;
    else
      insert into ag_creditos(barbearia_id, cliente_chave, cliente_nome, cliente_telefone, origem_agendamento_id,
                              origem, valor, saldo, expira_em)
      values (k.barbearia_id, k.cliente_chave, k.cliente_nome, k.cliente_telefone, p_ag, 'devolucao', v_q, v_q,
              greatest(k.expira_em, ag_hoje()));
    end if;
    if v_q >= u.valor - 0.001 then delete from ag_credito_usos where id = u.id;
    else update ag_credito_usos set valor = valor - v_q where id = u.id; end if;
    v_tot := v_tot + v_q;
    if v_resta is not null then v_resta := v_resta - v_q; end if;
  end loop;
  return v_tot;
end; $$;

-- horário cancelado: devolve o crédito que ele usava. Horário que volta (estava cancelado): o crédito que
-- o cancelamento gerou é anulado (o pagamento volta a valer para o horário); se já foi usado, não deixa.
create or replace function ag_cred_ag_antes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelado' and old.status <> 'cancelado' then
    if old.credito_usado > 0 then
      perform ag_cred_voltar(new.id, null);
      new.credito_usado := 0;
    end if;
  elsif old.status = 'cancelado' and new.status <> 'cancelado' then
    if exists(select 1 from ag_creditos k where k.origem_agendamento_id = new.id and k.origem = 'cancelamento'
                 and k.status <> 'anulado' and (k.status <> 'aberto' or k.saldo < k.valor - 0.009)) then
      raise exception 'motivo:credito_usado';
    end if;
    update ag_creditos set status = 'anulado', saldo = 0, atualizado_em = now(),
           obs = left(coalesce(obs || ' · ', '') || 'horário voltou', 300)
     where origem_agendamento_id = new.id and origem = 'cancelamento' and status = 'aberto';
  end if;
  return new;
end; $$;
drop trigger if exists ag_cred_ag_antes on ag_agendamentos;
create trigger ag_cred_ag_antes before update of status on ag_agendamentos
  for each row execute function ag_cred_ag_antes();

create or replace function ag_cred_ag_depois() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelado' and old.status <> 'cancelado' then perform ag_cred_gerar(new.id); end if;
  return null;
end; $$;
drop trigger if exists ag_cred_ag_depois on ag_agendamentos;
create trigger ag_cred_ag_depois after update of status on ag_agendamentos
  for each row execute function ag_cred_ag_depois();

-- pagamento que chega para um horário já cancelado (link pago depois): vira crédito
create or replace function ag_cred_pag() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.agendamento_id is not null then perform ag_cred_gerar(new.agendamento_id); end if;
  return null;
end; $$;
drop trigger if exists ag_cred_pag on ag_pagamentos;
create trigger ag_cred_pag after insert on ag_pagamentos
  for each row execute function ag_cred_pag();
-- ---------------------------------------------------------------- clube: telefone a mais = plano do titular
-- atraso do plano: o telefone a mais responde pelo titular (base: 011_atraso_encaixe.sql)
create or replace function ag_atraso(b uuid, p_chave text) returns jsonb
language sql stable set search_path = public as $$
  with s as (
    select s.status, s.recorrencia from ag_assinantes s
     where s.barbearia_id = b and s.telefone_chave = ag_titular(b, p_chave) and not s.excluido
     order by (s.status = 'inadimplente') desc, (s.status = 'ativo') desc
     limit 1
  ), v as (
    select count(*)::int qtd, coalesce(sum(x.valor), 0)::numeric(10,2) valor, min(x.vencimento) venc
      from ag_cob_ciclos(b, ag_hoje() - 400, ag_hoje() - 1, ag_titular(b, p_chave)) x
     where x.status = 'vencida'
  )
  select case when s.status = 'inadimplente' or v.qtd > 0 then
           jsonb_build_object('contrato', s.status, 'qtd', v.qtd, 'valor', v.valor,
                              'vencimento', v.venc, 'dias', ag_hoje() - v.venc,
                              'recorrencia', coalesce(s.recorrencia, 'mensal')) end
    from s cross join v $$;

-- serviços do plano: o telefone a mais usa o plano do titular (base: 011_atraso_encaixe.sql)
create or replace function ag_plano_servicos(p_barbearia uuid, p_chave text) returns uuid[]
language sql stable set search_path = public as $$
  select p.servicos
    from ag_assinantes a
    join ag_planos p on p.barbearia_id = a.barbearia_id and p.ativo
                    and (p.id = a.plano_id or (a.plano_id is null and lower(btrim(p.nome)) = lower(btrim(a.plano))))
   where a.barbearia_id = p_barbearia and a.telefone_chave = ag_titular(p_barbearia, p_chave)
     and a.status in ('ativo','inadimplente') and not a.excluido
   order by (a.status = 'ativo') desc
   limit 1 $$;

-- mensalidade pelo site: o telefone a mais usa o plano do titular (base: 019_pagamentos.sql)
create or replace function ag_pag_clube_on(b uuid, p_chave text) returns boolean
language sql stable set search_path = public as $$
  select ag_pag_on(b)
     and coalesce((select c.atraso_online from ag_pag_config c where c.barbearia_id = b), false)
     and exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = ag_titular(b, p_chave)
                  and not s.excluido and s.cobranca = 'manual') $$;

-- link fixo do plano: o telefone a mais usa o plano do titular (base: 019_pagamentos.sql)
create or replace function ag_link_estatico(b uuid, p_chave text) returns text
language sql stable set search_path = public as $$
  select coalesce(
    (select ag_link_ok(p.link_pagamento)
       from ag_assinantes a
       join ag_planos p on p.barbearia_id = a.barbearia_id
                       and (p.id = a.plano_id or (a.plano_id is null and lower(btrim(p.nome)) = lower(btrim(a.plano))))
      where a.barbearia_id = b and a.telefone_chave = ag_titular(b, p_chave) and not a.excluido
        and ag_link_ok(p.link_pagamento) is not null
      order by (a.status = 'ativo') desc
      limit 1),
    (select ag_link_ok(c.clube_link_pagamento) from ag_config c where c.barbearia_id = b)) $$;

-- desconto de membro: vale para os telefones a mais do plano (base: 024_profissionais.sql)
create or replace function ag_membro_desc(b uuid, p_chave text) returns boolean
language sql stable set search_path = public as $$
  select coalesce(length(p_chave) >= 10, false)
     and exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = ag_titular(b, p_chave)
                  and s.status in ('ativo', 'inadimplente') and not s.excluido)
     and (coalesce((select c.desconto_clube_atraso from ag_config c where c.barbearia_id = b), false)
          or ag_atraso(b, p_chave) is null) $$;

-- mensalidades a pagar: as do titular (base: 019_pagamentos.sql)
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
                                                          where w.barbearia_id = b), 0)), ag_titular(b, p_chave)) x
   where x.valor > 0 and x.status in ('vencida', 'aberta') $$;

-- ---------------------------------------------------------------- área do cliente
-- área do cliente: telefone para mandar o código; também o telefone a mais do clube (base: 020_area_cliente.sql)
create or replace function ag_cli_fone(p_b uuid, p_chave text, p_digitado text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select s.telefone from ag_wa_saida s where s.barbearia_id = p_b and s.chave = p_chave
        and s.status in ('enviado', 'entregue', 'lido') order by s.id desc limit 1),
    (select ag_wa_fone(a.cliente_telefone) from ag_agendamentos a where a.barbearia_id = p_b and a.cliente_chave = p_chave
        and ag_wa_fone(a.cliente_telefone) is not null order by a.criado_em desc limit 1),
    (select ag_wa_fone(k.telefone) from ag_clientes k where k.barbearia_id = p_b and k.chave = p_chave),
    (select ag_wa_fone(x.telefone) from ag_assinantes x where x.barbearia_id = p_b and x.telefone_chave = p_chave
        and not x.excluido and ag_wa_fone(x.telefone) is not null order by (x.status = 'ativo') desc limit 1),
    (select ag_wa_fone(f.telefone) from ag_assinante_fones f where f.barbearia_id = p_b and f.telefone_chave = p_chave),
    ag_wa_fone(p_digitado)) $$;

-- área do cliente: pedir código. O telefone a mais do clube também é conhecido (base: 020_area_cliente.sql)
create or replace function ag_cli_pedir_codigo(p_barbearia uuid, p_telefone text) returns json
language plpgsql security definer set search_path = public as $$
declare c ag_config; v_ch text := ag_chave(p_telefone); v_cod text; v_id bigint; v_saida bigint;
        v_conhecido boolean; v_nome text; v_txt text; v_ip text := ag_cli_hash(ag_cli_ip());
begin
  if ag_cli_ip() is null then v_ip := null; end if;
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or not c.cliente_area then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  if length(v_ch) <> 10 then return json_build_object('ok', false, 'motivo', 'telefone_invalido'); end if;
  perform pg_advisory_xact_lock(hashtext('ag_cli_cod' || p_barbearia::text || v_ch));
  -- limpa o que já venceu há tempo
  delete from ag_cli_codigos where barbearia_id = p_barbearia and criado_em < now() - interval '3 days';
  delete from ag_cli_sessoes where barbearia_id = p_barbearia
     and (expira_em < now() - interval '30 days' or revogado_em < now() - interval '30 days');
  -- protege o número do WhatsApp contra quem tenta disparar códigos:
  -- por número: 3 a cada 15 minutos e 8 por dia; por aparelho (IP): 10 por hora;
  -- no total (os que saem de verdade): 60 por hora e 300 por dia
  if (select count(*) from ag_cli_codigos where barbearia_id = p_barbearia and chave = v_ch
        and criado_em > now() - interval '15 minutes') >= 3
     or (select count(*) from ag_cli_codigos where barbearia_id = p_barbearia and chave = v_ch
           and criado_em > now() - interval '1 day') >= 8
     or (v_ip is not null and (select count(*) from ag_cli_codigos where ip_hash = v_ip
           and criado_em > now() - interval '1 hour') >= 10)
     or (select count(*) from ag_cli_codigos where barbearia_id = p_barbearia and enviado
           and criado_em > now() - interval '1 hour') >= 60
     or (select count(*) from ag_cli_codigos where barbearia_id = p_barbearia and enviado
           and criado_em > now() - interval '1 day') >= 300 then
    return json_build_object('ok', false, 'motivo', 'limite');
  end if;
  if not ag_cli_wa_ok(p_barbearia, v_ch) then return json_build_object('ok', false, 'motivo', 'whatsapp_off'); end if;
  v_conhecido := exists(select 1 from ag_clientes where barbearia_id = p_barbearia and chave = v_ch)
              or exists(select 1 from ag_assinantes where barbearia_id = p_barbearia and telefone_chave = v_ch and not excluido)
              or exists(select 1 from ag_assinante_fones where barbearia_id = p_barbearia and telefone_chave = v_ch);
  perform ag_cli_seg(p_barbearia);
  v_cod := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
  insert into ag_cli_codigos(barbearia_id, chave, hash, expira_em, enviado, ip_hash)
  values (p_barbearia, v_ch, ag_cli_cod_hash(p_barbearia, v_ch, v_cod), now() + interval '10 minutes', v_conhecido, v_ip)
  returning id into v_id;
  if v_conhecido then
    v_nome := coalesce(nullif(btrim(c.barbearia_nome), ''), 'barbearia');
    v_txt := 'Seu código da ' || v_nome || ': ' || '%s' || E'\n\n'
          || 'Use para entrar em "Meus horários" no site. Vale por 10 minutos. Não passe este código para ninguém.';
    v_saida := ag_wa_enviar_ja(p_barbearia, 'codigo', ag_cli_fone(p_barbearia, v_ch, p_telefone),
                               (select k.nome from ag_clientes k where k.barbearia_id = p_barbearia and k.chave = v_ch),
                               replace(v_txt, '%s', v_cod), replace(v_txt, '%s', '••••••'));
    update ag_cli_codigos set saida_id = v_saida, enviado = (v_saida is not null) where id = v_id;
  end if;
  -- a resposta é a mesma para quem é e para quem não é cliente
  return json_build_object('ok', true, 'telefone', ag_wa_mascara(p_telefone), 'minutos', 10);
end; $$;

-- área do cliente: com o crédito ligado, horário pago pode ser desmarcado (o valor vira crédito) (base: 020_area_cliente.sql)
create or replace function ag_cli_pode(a ag_agendamentos, c ag_config, p_acao text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when a.status <> 'confirmado' then 'status'
    when (a.data + a.inicio) <= ag_agora() then 'passou'
    when p_acao = 'cancelar' and not c.cliente_cancelar then 'desligado'
    when p_acao = 'remarcar' and not c.cliente_remarcar then 'desligado'
    when p_acao = 'cancelar' and (a.data + a.inicio) < ag_agora() + make_interval(mins => greatest(c.cancelar_antecedencia_min, 0)) then 'prazo'
    when p_acao = 'remarcar' and (a.data + a.inicio) < ag_agora() + make_interval(mins => greatest(c.remarcar_antecedencia_min, 0)) then 'prazo'
    when p_acao = 'cancelar' and not coalesce(c.credito_ativo, true)
         and exists(select 1 from ag_pagamentos p where p.agendamento_id = a.id) then 'pago'
    when p_acao = 'remarcar' and coalesce(a.remarcacoes_site, 0) >= greatest(c.cliente_remarcar_max, 1) then 'limite'
  end $$;

-- área do cliente: desmarcar. Se estava pago, diz o crédito que ficou (base: 020_area_cliente.sql)
create or replace function ag_cli_cancelar(p_barbearia uuid, p_token text, p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
declare c ag_config; s ag_cli_sessoes; a ag_agendamentos; v_mot text; r jsonb;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or not c.cliente_area then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  s := ag_cli_sessao(p_barbearia, p_token);
  if s.id is null then return json_build_object('ok', false, 'motivo', 'sessao'); end if;
  select * into a from ag_agendamentos where id = p_id and barbearia_id = p_barbearia and cliente_chave = s.chave for update;
  if a.id is null then return json_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  v_mot := ag_cli_pode(a, c, 'cancelar');
  if v_mot is not null then return json_build_object('ok', false, 'motivo', v_mot); end if;
  r := ag_x_status(p_barbearia, jsonb_build_object('id', a.id, 'status', 'cancelado', 'por', 'cliente'));
  if not coalesce((r->>'ok')::boolean, false) then return r::json; end if;
  return json_build_object('ok', true, 'credito',
    (select jsonb_build_object('valor', k.valor, 'expira_em', k.expira_em) from ag_creditos k
      where k.origem_agendamento_id = a.id and k.origem = 'cancelamento' and k.status = 'aberto'
      order by k.criado_em desc limit 1));
end; $$;

-- área do cliente: dados. Mais o nome do telefone a mais do clube, o crédito, o crédito usado
-- em cada horário e as comandas em aberto (a receber), com "pagar agora" se o pagamento online estiver ligado (base: 020_area_cliente.sql)
create or replace function ag_cli_dados(p_barbearia uuid, p_token text) returns json
language plpgsql security definer set search_path = public as $$
declare c ag_config; s ag_cli_sessoes; v_agora timestamp := ag_agora(); v_tel text; v_nome text;
        v_rec json; v_prox jsonb; v_hist jsonb;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or not c.cliente_area then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  s := ag_cli_sessao(p_barbearia, p_token);
  if s.id is null then return json_build_object('ok', false, 'motivo', 'sessao'); end if;

  select k.telefone, nullif(btrim(k.nome), '') into v_tel, v_nome
    from ag_clientes k where k.barbearia_id = p_barbearia and k.chave = s.chave;
  if v_nome is null or v_tel is null then
    select coalesce(v_tel, a.cliente_telefone), coalesce(v_nome, nullif(btrim(a.cliente_nome), ''))
      into v_tel, v_nome
      from ag_agendamentos a where a.barbearia_id = p_barbearia and a.cliente_chave = s.chave
     order by a.criado_em desc limit 1;
  end if;
  if v_nome is null or v_tel is null then
    select coalesce(v_tel, x.telefone), coalesce(v_nome, nullif(btrim(x.nome), '')) into v_tel, v_nome
      from ag_assinantes x where x.barbearia_id = p_barbearia and x.telefone_chave = s.chave and not x.excluido
     order by (x.status = 'ativo') desc limit 1;
  end if;
  if v_nome is null or v_tel is null then
    select coalesce(v_tel, f.telefone), coalesce(v_nome, nullif(btrim(f.nome), '')) into v_tel, v_nome
      from ag_assinante_fones f where f.barbearia_id = p_barbearia and f.telefone_chave = s.chave;
  end if;
  v_tel := coalesce(regexp_replace(coalesce(v_tel, ''), '\D', '', 'g'), '');
  if length(v_tel) in (12, 13) and left(v_tel, 2) = '55' then v_tel := substr(v_tel, 3); end if;
  if length(v_tel) not in (10, 11) then v_tel := s.chave; end if;
  v_rec := ag_reconhecer(p_barbearia, v_tel);

  select coalesce(jsonb_agg(x.j order by x.data, x.inicio), '[]'::jsonb) into v_prox from (
    select a.data, a.inicio, jsonb_build_object(
      'id', a.id, 'data', a.data, 'inicio', to_char(a.inicio, 'HH24:MI'), 'fim', to_char(a.fim, 'HH24:MI'),
      'duracao', a.duracao_min,
      'barbeiro_id', a.barbeiro_id, 'barbeiro', coalesce(ag_n_barb(a.barbeiro_id), ''),
      'servicos', coalesce(ag_n_servicos(a.id), ''),
      'clube', a.is_clube,
      'valor', (select coalesce(sum(i.preco), 0) from ag_agendamento_servicos i where i.agendamento_id = a.id and not i.is_clube),
      'pago', (select coalesce(sum(p.valor), 0) from ag_pagamentos p where p.agendamento_id = a.id),
      'credito_usado', a.credito_usado,
      'cancelar', ag_cli_pode(a, c, 'cancelar'),
      'remarcar', ag_cli_pode(a, c, 'remarcar'),
      'pode_com', ag_cli_barbs(a)) as j
      from ag_agendamentos a
     where a.barbearia_id = p_barbearia and a.cliente_chave = s.chave and a.status = 'confirmado'
       and (a.data + a.fim) > v_agora
     order by a.data, a.inicio limit 20) x;

  select coalesce(jsonb_agg(x.j order by x.data desc, x.inicio desc), '[]'::jsonb) into v_hist from (
    select a.data, a.inicio, jsonb_build_object(
      'data', a.data, 'inicio', to_char(a.inicio, 'HH24:MI'),
      'barbeiro', coalesce(ag_n_barb(a.barbeiro_id), ''), 'servicos', coalesce(ag_n_servicos(a.id), '')) as j
      from ag_agendamentos a
     where a.barbearia_id = p_barbearia and a.cliente_chave = s.chave
       and (a.status = 'concluido' or (a.status = 'confirmado' and (a.data + a.fim) <= v_agora))
     order by a.data desc, a.inicio desc limit 6) x;

  return json_build_object('ok', true,
    'nome', coalesce(v_nome, ''),
    'telefone', v_tel,
    'regras', json_build_object(
      'cancelar', c.cliente_cancelar, 'remarcar', c.cliente_remarcar,
      'cancelar_min', c.cancelar_antecedencia_min, 'remarcar_min', c.remarcar_antecedencia_min,
      'remarcar_max', greatest(c.cliente_remarcar_max, 1)),
    'proximos', v_prox,
    'historico', v_hist,
    'credito', ag_cred_info(p_barbearia, s.chave),
    'a_receber', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', a.id, 'data', a.data, 'servicos', coalesce(ag_n_servicos(a.id), ''),
        'barbeiro', coalesce(ag_n_barb(a.barbeiro_id), ''), 'valor', a.a_receber) order by a.data), '[]'::jsonb)
        from ag_agendamentos a where a.barbearia_id = p_barbearia and a.cliente_chave = s.chave
         and a.status = 'concluido' and a.a_receber > 0),
    'pagar_online', ag_pag_on(p_barbearia),
    'clube', case when coalesce((v_rec->>'assinante')::boolean, false) then json_build_object(
        'plano', v_rec->'plano', 'atraso', v_rec->'atraso', 'cobranca', v_rec->'cobranca') end);
end; $$;

-- área do cliente: horários livres para remarcar, nas janelas do dia (vagas a mais: quem não é
-- do clube, remarcando serviço avulso, vê as vagas "site para avulsos"; as "só no painel" não aparecem) (base: 020_area_cliente.sql)
create or replace function ag_cli_livres(p_b uuid, p_barb uuid, p_data date, p_dur int, p_ignorar uuid)
returns setof text language plpgsql stable security definer set search_path = public as $$
declare c ag_config; v_agora timestamp := ag_agora(); v_lim timestamp; r record;
        m int; v_fimb int; v_dur int := greatest(coalesce(p_dur, 0), 5); v_passo int; v_modo text;
begin
  select * into c from ag_config where barbearia_id = p_b;
  if c.barbearia_id is null or p_data is null then return; end if;
  if p_data < v_agora::date or p_data > v_agora::date + c.dias_a_frente then return; end if;
  if not exists(select 1 from ag_barbeiros where id = p_barb and barbearia_id = p_b and ativo and site) then return; end if;
  v_passo := greatest(coalesce(c.passo_min, 15), 5);
  v_lim := v_agora + make_interval(mins => coalesce(c.antecedencia_min, 0));
  select case when a.is_clube or exists(select 1 from ag_assinantes s where s.barbearia_id = p_b
                    and s.telefone_chave = ag_titular(p_b, a.cliente_chave)
                    and s.status in ('ativo', 'inadimplente') and not s.excluido) then 'site' else 'avulso' end
    into v_modo from ag_agendamentos a where a.id = p_ignorar;
  for r in select j.ini, j.fim from ag_janelas(p_b, p_barb, p_data, coalesce(v_modo, 'site')) j order by j.ini loop
    m := r.ini;
    v_fimb := r.fim;
    while m + v_dur <= v_fimb loop
      if (p_data + ag_m2t(m)) >= v_lim
         and ag_conflito(p_b, p_barb, p_data, ag_m2t(m), ag_m2t(m + v_dur), p_ignorar) is null then
        return next to_char(ag_m2t(m), 'HH24:MI');
      end if;
      m := m + v_passo;
    end loop;
  end loop;
end; $$;

-- área do cliente: remarcar. Limite do clube por pessoa ou pelo plano (Configurações) (base: 020_area_cliente.sql)
create or replace function ag_cli_remarcar(p_barbearia uuid, p_token text, p_id uuid, p_barbeiro uuid, p_data date, p_inicio time)
returns json language plpgsql security definer set search_path = public as $$
declare c ag_config; s ag_cli_sessoes; a ag_agendamentos; v_mot text; v_dur int; v_hoje date := ag_hoje();
        v_cnt int; r jsonb; n ag_agendamentos;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or not c.cliente_area then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  s := ag_cli_sessao(p_barbearia, p_token);
  if s.id is null then return json_build_object('ok', false, 'motivo', 'sessao'); end if;
  if p_data is null or p_inicio is null then return json_build_object('ok', false, 'motivo', 'data'); end if;
  select * into a from ag_agendamentos where id = p_id and barbearia_id = p_barbearia and cliente_chave = s.chave for update;
  if a.id is null then return json_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  v_mot := ag_cli_pode(a, c, 'remarcar');
  if v_mot is not null then return json_build_object('ok', false, 'motivo', v_mot); end if;
  if (p_barbeiro, p_data, p_inicio) = (a.barbeiro_id, a.data, a.inicio) then
    return json_build_object('ok', false, 'motivo', 'igual'); end if;
  if not (ag_cli_barbs(a) ? coalesce(p_barbeiro::text, '')) then return json_build_object('ok', false, 'motivo', 'barbeiro'); end if;
  if p_data < v_hoje or p_data > v_hoje + c.dias_a_frente then return json_build_object('ok', false, 'motivo', 'data'); end if;
  if (p_data + p_inicio) < ag_agora() + make_interval(mins => coalesce(c.antecedencia_min, 0)) then
    return json_build_object('ok', false, 'motivo', 'passado'); end if;
  v_dur := ag_cli_dur(a.id, p_barbeiro);
  perform pg_advisory_xact_lock(hashtext(p_barbeiro::text || p_data::text));
  if not exists(select 1 from ag_cli_livres(p_barbearia, p_barbeiro, p_data, v_dur, a.id) h
                 where h = to_char(p_inicio, 'HH24:MI')) then
    return json_build_object('ok', false, 'motivo', coalesce(
      ag_conflito(p_barbearia, p_barbeiro, p_data, p_inicio, ag_m2t(least(ag_t2m(p_inicio) + v_dur, 1439)), a.id), 'indisponivel'));
  end if;
  -- clube: trazer o horário para dentro do período não pode passar do limite
  if a.is_clube and p_data < v_hoje + c.clube_janela_dias
     and not (a.data >= v_hoje and a.data < v_hoje + c.clube_janela_dias) then
    perform pg_advisory_xact_lock(hashtext(p_barbearia::text || ag_titular(p_barbearia, a.cliente_chave)));
    select count(*) into v_cnt from ag_agendamentos
     where barbearia_id = p_barbearia and cliente_chave = any(ag_chaves_limite(p_barbearia, a.cliente_chave))
       and is_clube and status = 'confirmado'
       and id <> a.id and data >= v_hoje and data < v_hoje + c.clube_janela_dias;
    if v_cnt >= c.clube_limite then
      return json_build_object('ok', false, 'motivo', 'limite_clube', 'limite', c.clube_limite); end if;
  end if;
  r := ag_x_remarcar(p_barbearia, jsonb_build_object('id', a.id, 'barbeiro_id', p_barbeiro, 'data', p_data,
                                                     'inicio', to_char(p_inicio, 'HH24:MI')));
  if not coalesce((r->>'ok')::boolean, false) then return r::json; end if;
  update ag_agendamentos set remarcacoes_site = coalesce(remarcacoes_site, 0) + 1 where id = a.id
  returning * into n;
  return json_build_object('ok', true, 'id', n.id, 'data', n.data, 'inicio', to_char(n.inicio, 'HH24:MI'),
                           'fim', to_char(n.fim, 'HH24:MI'), 'barbeiro', coalesce(ag_n_barb(n.barbeiro_id), ''));
end; $$;

-- ---------------------------------------------------------------- site: reconhecer, horários e agendar
-- site: reconhece o assinante. Igual à 024; o telefone a mais do plano também é reconhecido (com o
-- nome dele), o limite conta por pessoa ou pelo plano, e diz o crédito do cliente (assinante ou não) (base: 024_profissionais.sql)
create or replace function ag_reconhecer(p_barbearia uuid, p_telefone text)
returns json language plpgsql security definer set search_path = public as $$
declare v_ch text := ag_chave(p_telefone); a ag_assinantes; p ag_planos; v_atr jsonb;
        v_on boolean; v_itens jsonb := '[]'::jsonb; c ag_config; v_cnt int;
begin
  select * into a from ag_assinantes
   where barbearia_id = p_barbearia and telefone_chave = ag_titular(p_barbearia, v_ch)
     and status in ('ativo','inadimplente') and not excluido
   order by (status = 'ativo') desc
   limit 1;
  if a.id is null then return json_build_object('assinante', false, 'credito', ag_cred_info(p_barbearia, v_ch)); end if;
  select * into p from ag_planos
   where barbearia_id = p_barbearia and ativo
     and (id = a.plano_id or (a.plano_id is null and lower(btrim(nome)) = lower(btrim(a.plano))))
   limit 1;
  v_atr := ag_atraso(p_barbearia, v_ch);
  v_on := ag_pag_clube_on(p_barbearia, v_ch);
  select * into c from ag_config where barbearia_id = p_barbearia;
  -- a mesma conta do ag_agendar (horários do clube confirmados na janela)
  select count(*) into v_cnt from ag_agendamentos
   where barbearia_id = p_barbearia and cliente_chave = any(ag_chaves_limite(p_barbearia, v_ch))
     and is_clube and status = 'confirmado'
     and data >= ag_hoje() and data < ag_hoje() + coalesce(c.clube_janela_dias, 7);
  if v_on then v_itens := ag_pag_itens(p_barbearia, v_ch); end if;
  return json_build_object('assinante', true,
    'nome', split_part(btrim(coalesce(ag_assin_nome(p_barbearia, v_ch), a.nome, '')), ' ', 1),
    'plano', coalesce(p.nome, a.plano),
    'servicos', case when p.id is not null and cardinality(p.servicos) > 0 then to_json(p.servicos) end,
    'desconto', ag_membro_desc(p_barbearia, v_ch),
    'limite', coalesce(c.clube_limite, 2),
    'no_limite', v_cnt >= coalesce(c.clube_limite, 2),
    'credito', ag_cred_info(p_barbearia, v_ch),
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

-- site: agendar. Igual à 024, mais: vagas a mais (quem não é do clube marcando serviço avulso pode
-- marcar nas vagas "site para avulsos"; as "só no painel" ficam de fora); telefone a mais do plano; limite por
-- pessoa ou pelo plano; crédito do cliente usado sozinho (base: 024_profissionais.sql)
create or replace function ag_agendar(
  p_barbearia uuid, p_barbeiro uuid, p_data date, p_inicio time,
  p_cliente_nome text, p_cliente_telefone text,
  p_servico_id uuid, p_adicional_id uuid, p_pagamento text)
returns json language plpgsql security definer set search_path = public as $$
declare
  c ag_config; v_chave text := ag_chave(p_cliente_telefone);
  v_sp ag_servicos; v_sa ag_servicos; v_ass ag_assinantes;
  v_dur int; v_fimm int; v_fim time; v_ag uuid; v_cnt int; v_conf text; v_plano uuid[]; v_cred numeric := 0;
  v_nome text := btrim(coalesce(p_cliente_nome,''));
  v_agora timestamp := ag_agora(); v_hoje date := ag_agora()::date;
  v_atr jsonb; v_obs text; v_membro boolean;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null then return json_build_object('ok',false,'motivo','servico'); end if;
  if length(v_chave) < 10 then return json_build_object('ok',false,'motivo','telefone_invalido'); end if;
  if p_data is null or p_inicio is null then return json_build_object('ok',false,'motivo','data'); end if;
  if not exists(select 1 from ag_barbeiros where id = p_barbeiro and barbearia_id = p_barbearia and ativo and site) then
    return json_build_object('ok',false,'motivo','barbeiro'); end if;

  select * into v_sp from ag_servicos
   where id = p_servico_id and barbearia_id = p_barbearia and ativo and site and not is_adicional;
  if v_sp.id is null then return json_build_object('ok',false,'motivo','servico'); end if;
  if not ag_faz(p_barbeiro, v_sp.id) then return json_build_object('ok',false,'motivo','barbeiro_servico'); end if;
  v_dur := ag_dur(p_barbeiro, v_sp.id);
  if p_adicional_id is not null then
    select * into v_sa from ag_servicos
     where id = p_adicional_id and barbearia_id = p_barbearia and ativo and site and is_adicional;
    if v_sa.id is null then return json_build_object('ok',false,'motivo','servico'); end if;
    if not ag_faz(p_barbeiro, v_sa.id) then return json_build_object('ok',false,'motivo','barbeiro_servico'); end if;
    v_dur := v_dur + ag_dur(p_barbeiro, v_sa.id);
  end if;

  if p_data < v_hoje or p_data > v_hoje + c.dias_a_frente then return json_build_object('ok',false,'motivo','data'); end if;
  if (p_data + p_inicio) < v_agora + make_interval(mins => c.antecedencia_min) then
    return json_build_object('ok',false,'motivo','passado'); end if;
  v_fimm := ag_t2m(p_inicio) + v_dur;
  -- o horário de trabalho (com as vagas a mais) é conferido depois de saber se é do clube
  if v_fimm > 1440 then return json_build_object('ok',false,'motivo','fora_expediente'); end if;
  v_fim := ag_m2t(v_fimm);

  -- assinante (em dia ou com a mensalidade atrasada)
  select * into v_ass from ag_assinantes
   where barbearia_id = p_barbearia and telefone_chave = ag_titular(p_barbearia, v_chave)
     and status in ('ativo','inadimplente') and not excluido
   order by (status = 'ativo') desc
   limit 1;
  if v_ass.id is not null then
    v_atr := ag_atraso(p_barbearia, v_chave);
    if v_atr is not null then
      if not ag_atraso_site(p_barbearia, v_atr) then
        return json_build_object('ok',false,'motivo','inadimplente'); end if;
      v_obs := 'Mensalidade em atraso' || case p_pagamento when 'agora' then ': escolheu pagar pelo link'
                                                         when 'barbearia' then ': vai pagar na barbearia'
                                                         else '' end;
    end if;
  end if;
  if v_sp.is_clube then
    if v_ass.id is null then return json_build_object('ok',false,'motivo','sem_plano'); end if;
    v_plano := ag_plano_servicos(p_barbearia, v_chave);
    if v_plano is not null and cardinality(v_plano) > 0 and not (v_sp.id = any(v_plano)) then
      return json_build_object('ok',false,'motivo','plano'); end if;
    if length(btrim(coalesce(ag_assin_nome(p_barbearia, v_chave), ''))) >= 2 then v_nome := btrim(ag_assin_nome(p_barbearia, v_chave));
    elsif length(btrim(coalesce(v_ass.nome,''))) >= 2 then v_nome := btrim(v_ass.nome); end if;
  end if;
  if length(v_nome) < 2 then return json_build_object('ok',false,'motivo','nome'); end if;
  v_membro := ag_membro_desc(p_barbearia, v_chave);
  v_conf := ag_fora(p_barbearia, p_barbeiro, p_data, ag_t2m(p_inicio), v_fimm,
                    case when v_sp.is_clube or v_ass.id is not null then 'site' else 'avulso' end);
  if v_conf is not null then return json_build_object('ok',false,'motivo',v_conf); end if;

  -- serializa reservas do mesmo barbeiro/dia (e do mesmo cliente do clube)
  perform pg_advisory_xact_lock(hashtext(p_barbeiro::text || p_data::text));
  if v_sp.is_clube then
    perform pg_advisory_xact_lock(hashtext(p_barbearia::text || ag_titular(p_barbearia, v_chave)));
    select count(*) into v_cnt from ag_agendamentos
     where barbearia_id = p_barbearia and cliente_chave = any(ag_chaves_limite(p_barbearia, v_chave))
       and is_clube and status = 'confirmado'
       and data >= v_hoje and data < v_hoje + c.clube_janela_dias;
    if v_cnt >= c.clube_limite then
      return json_build_object('ok',false,'motivo','limite_clube','limite',c.clube_limite); end if;
  end if;
  v_conf := ag_conflito(p_barbearia, p_barbeiro, p_data, p_inicio, v_fim, null);
  if v_conf is not null then return json_build_object('ok',false,'motivo',v_conf); end if;

  begin
    insert into ag_agendamentos(barbearia_id,barbeiro_id,cliente_nome,cliente_telefone,cliente_chave,data,inicio,fim,duracao_min,is_clube,origem,obs)
    values(p_barbearia,p_barbeiro,v_nome,p_cliente_telefone,v_chave,p_data,p_inicio,v_fim,v_dur,v_sp.is_clube,'site',v_obs)
    returning id into v_ag;
  exception when unique_violation then
    return json_build_object('ok',false,'motivo','ocupado');
  end;
  insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo,is_clube)
  values(v_ag, v_sp.id, v_sp.nome, ag_dur(p_barbeiro, v_sp.id),
         ag_preco_m(p_barbeiro, v_sp.id, v_membro), 'principal', v_sp.is_clube);
  if v_sa.id is not null then
    insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo,is_clube)
    values(v_ag, v_sa.id, v_sa.nome, ag_dur(p_barbeiro, v_sa.id), ag_preco_m(p_barbeiro, v_sa.id, v_membro), 'adicional', false);
  end if;
  perform ag_cliente_upsert(p_barbearia, v_nome, p_cliente_telefone);
  v_cred := ag_cred_usar(p_barbearia, v_ag);
  return json_build_object('ok', true, 'id', v_ag,
    'inicio', to_char(p_inicio,'HH24:MI'), 'fim', to_char(v_fim,'HH24:MI'), 'duracao', v_dur,
    'credito_usado', v_cred);
end; $$;

-- site: horários livres de um profissional no dia, nas janelas do site. p_avulso: serviço avulso de quem
-- não é do clube (vê também as vagas a mais "site para avulsos"; as "só no painel" nunca aparecem)
create or replace function ag_horarios_site(p_barbearia uuid, p_barbeiro uuid, p_data date, p_duracao int,
                                            p_avulso boolean default false)
returns setof text language plpgsql security definer set search_path = public as $$
declare
  c ag_config; v_agora timestamp := ag_agora(); v_lim timestamp; r record;
  m int; v_fimb int; v_dur int := greatest(coalesce(p_duracao,0), 5); v_passo int;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or p_data is null then return; end if;
  if p_data < v_agora::date or p_data > v_agora::date + c.dias_a_frente then return; end if;
  if not exists(select 1 from ag_barbeiros where id = p_barbeiro and barbearia_id = p_barbearia and ativo) then return; end if;
  v_passo := greatest(coalesce(c.passo_min,15), 5);
  v_lim := v_agora + make_interval(mins => coalesce(c.antecedencia_min,0));
  for r in select j.ini, j.fim from ag_janelas(p_barbearia, p_barbeiro, p_data,
                                               case when coalesce(p_avulso, false) then 'avulso' else 'site' end) j
            order by j.ini loop
    m := r.ini;
    v_fimb := r.fim;
    while m + v_dur <= v_fimb loop
      if (p_data + ag_m2t(m)) >= v_lim
         and ag_conflito(p_barbearia, p_barbeiro, p_data, ag_m2t(m), ag_m2t(m + v_dur), null) is null then
        return next to_char(ag_m2t(m), 'HH24:MI');
      end if;
      m := m + v_passo;
    end loop;
  end loop;
end; $$;

-- site: horários livres (como antes): agora nas janelas do site, sem as vagas a mais
create or replace function ag_horarios_livres(p_barbearia uuid, p_barbeiro uuid, p_data date, p_duracao int)
returns setof text language sql security definer set search_path = public as $$
  select h from ag_horarios_site(p_barbearia, p_barbeiro, p_data, p_duracao, false) h $$;
-- site: quem tem horário no dia. Igual à 024; serviço avulso também conta as vagas "site para avulsos" (base: 024_profissionais.sql)
create or replace function ag_livres_dia(p_barbearia uuid, p_data date, p_servico uuid, p_adicional uuid default null)
returns json language plpgsql security definer set search_path = public as $$
declare r record; v_dur int; v_n int; v_pri text; v_out jsonb := '[]'::jsonb; v_avulso boolean;
begin
  if p_barbearia is null or p_data is null or p_servico is null then return '[]'::json; end if;
  if not exists(select 1 from ag_servicos where id = p_servico and barbearia_id = p_barbearia
                  and ativo and site and not is_adicional) then
    return '[]'::json; end if;
  if p_adicional is not null and not exists(select 1 from ag_servicos where id = p_adicional and barbearia_id = p_barbearia
                                               and ativo and site and is_adicional) then
    return '[]'::json; end if;
  v_avulso := not exists(select 1 from ag_servicos where id = p_servico and is_clube);
  for r in select x.id from ag_barbeiros x
            where x.barbearia_id = p_barbearia and x.ativo and x.site order by x.ordem, x.nome loop
    continue when not ag_faz(r.id, p_servico) or (p_adicional is not null and not ag_faz(r.id, p_adicional));
    v_dur := ag_dur(r.id, p_servico) + case when p_adicional is not null then ag_dur(r.id, p_adicional) else 0 end;
    select count(*)::int, min(h) into v_n, v_pri from ag_horarios_site(p_barbearia, r.id, p_data, v_dur, v_avulso) h;
    v_out := v_out || jsonb_build_object('barbeiro_id', r.id, 'livres', v_n, 'primeiro', v_pri);
  end loop;
  return v_out::json;
end; $$;

-- ---------------------------------------------------------------- painel: agendar, remarcar e comanda
-- painel: agendar. Igual à 024, mais: vaga a mais conta como horário de trabalho (não precisa de
-- encaixe); telefone a mais do plano; limite por pessoa ou pelo plano; crédito do cliente usado sozinho
-- (usar_credito = false para não usar) (base: 024_profissionais.sql)
create or replace function ag_x_agendar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  c ag_config;
  v_barb uuid := nullif(d->>'barbeiro_id','')::uuid;
  v_data0 date := nullif(d->>'data','')::date;
  v_ini time := nullif(d->>'inicio','')::time;
  v_tel text := btrim(coalesce(d->>'cliente_telefone',''));
  v_chave text := ag_chave(d->>'cliente_telefone');
  v_nome text := btrim(coalesce(d->>'cliente_nome',''));
  v_obs text := nullif(btrim(coalesce(d->>'obs','')),'');
  v_enc boolean := coalesce((d->>'encaixe')::boolean, false);
  v_forcar boolean := coalesce((d->>'forcar')::boolean, false);
  v_atraso_ok boolean := coalesce((d->>'atraso_ok')::boolean, false);
  v_sem int := greatest(coalesce(nullif(d->>'repetir_semanas','')::int, 0), 0);
  v_vezes int := least(greatest(coalesce(nullif(d->>'repetir_vezes','')::int, 1), 1), 52);
  v_servs uuid[]; v_sid uuid; sv ag_servicos; v_ass ag_assinantes; v_plano uuid[];
  v_dur int := 0; v_clube boolean := false; v_fimm int; v_fim time;
  v_rec uuid; v_dia date; k int; v_ag uuid; v_cnt int; v_mot text; v_enc_k boolean; v_atr jsonb;
  v_criados jsonb := '[]'::jsonb; v_falhas jsonb := '[]'::jsonb; v_membro boolean;
  v_cred numeric := 0; v_usar_cred boolean := coalesce((d->>'usar_credito')::boolean, true);
begin
  select * into c from ag_config where barbearia_id = b;
  if v_barb is null or not exists(select 1 from ag_barbeiros where id = v_barb and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','barbeiro'); end if;
  if v_data0 is null or v_ini is null then return jsonb_build_object('ok',false,'motivo','data'); end if;
  if length(v_chave) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
  select array_agg(x::uuid) into v_servs from jsonb_array_elements_text(coalesce(d->'servicos','[]'::jsonb)) x;
  if v_servs is null or cardinality(v_servs) = 0 then return jsonb_build_object('ok',false,'motivo','servico'); end if;
  foreach v_sid in array v_servs loop
    select * into sv from ag_servicos where id = v_sid and barbearia_id = b;
    if sv.id is null then return jsonb_build_object('ok',false,'motivo','servico'); end if;
    v_dur := v_dur + ag_dur(v_barb, v_sid);
    if sv.is_clube then v_clube := true; end if;
  end loop;
  if v_dur <= 0 then v_dur := c.passo_min; end if;
  v_fimm := ag_t2m(v_ini) + v_dur;
  if v_fimm > 1439 then return jsonb_build_object('ok',false,'motivo','fora_expediente'); end if;
  v_fim := ag_m2t(v_fimm);

  if v_clube then
    select * into v_ass from ag_assinantes
     where barbearia_id = b and telefone_chave = ag_titular(b, v_chave) and status in ('ativo','inadimplente') and not excluido
     order by (status = 'ativo') desc
     limit 1;
    if v_ass.id is null then return jsonb_build_object('ok',false,'motivo','sem_plano'); end if;
    if not v_forcar then
      v_plano := ag_plano_servicos(b, v_chave);
      if v_plano is not null and cardinality(v_plano) > 0 then
        foreach v_sid in array v_servs loop
          if (select s2.is_clube from ag_servicos s2 where s2.id = v_sid) and not (v_sid = any(v_plano)) then
            return jsonb_build_object('ok',false,'motivo','plano'); end if;
        end loop;
      end if;
    end if;
    if length(v_nome) < 2 then v_nome := btrim(coalesce(ag_assin_nome(b, v_chave), v_ass.nome, '')); end if;
  end if;
  if length(v_nome) < 2 then return jsonb_build_object('ok',false,'motivo','nome'); end if;

  -- mensalidade em atraso: o painel avisa e só marca depois do "marcar mesmo assim"
  if not v_atraso_ok then
    v_atr := ag_atraso(b, v_chave);
    if v_atr is not null then
      return jsonb_build_object('ok',false,'motivo','inadimplente','atraso',v_atr); end if;
  end if;

  v_membro := ag_membro_desc(b, v_chave);
  if v_sem > 0 and v_vezes > 1 then v_rec := gen_random_uuid(); else v_vezes := 1; end if;

  for k in 0 .. v_vezes - 1 loop
    v_dia := v_data0 + (k * v_sem * 7);
    v_mot := null; v_enc_k := false;
    perform pg_advisory_xact_lock(hashtext(v_barb::text || v_dia::text));
    -- confere sempre; com "Encaixe" o problema de horário é aceito e só então fica marcado como encaixe
    -- vagas a mais contam como horário de trabalho no painel
    v_mot := coalesce(ag_fora(b, v_barb, v_dia, ag_t2m(v_ini), v_fimm, 'painel'),
                      ag_conflito(b, v_barb, v_dia, v_ini, v_fim, null));
    if v_mot is not null and v_enc then v_enc_k := true; v_mot := null; end if;
    if v_mot is null and v_clube and not v_forcar then
      perform pg_advisory_xact_lock(hashtext(b::text || ag_titular(b, v_chave)));
      select count(*) into v_cnt from ag_agendamentos
       where barbearia_id = b and cliente_chave = any(ag_chaves_limite(b, v_chave)) and is_clube and status = 'confirmado'
         and data >= ag_hoje() and data < ag_hoje() + c.clube_janela_dias;
      if v_cnt >= c.clube_limite then v_mot := 'limite_clube'; end if;
    end if;
    if v_mot is null then
      begin
        insert into ag_agendamentos(barbearia_id,barbeiro_id,cliente_nome,cliente_telefone,cliente_chave,data,inicio,fim,
                                    duracao_min,is_clube,origem,obs,encaixe,recorrencia_id)
        values(b,v_barb,v_nome,v_tel,v_chave,v_dia,v_ini,v_fim,v_dur,v_clube,'painel',v_obs,v_enc_k,v_rec)
        returning id into v_ag;
        insert into ag_agendamento_servicos(agendamento_id,servico_id,nome,duracao_min,preco,tipo,is_clube)
        select v_ag, s2.id, s2.nome, ag_dur(v_barb, s2.id),
               ag_preco_m(v_barb, s2.id, v_membro),
               case when s2.is_adicional then 'adicional' else 'principal' end, s2.is_clube
          from unnest(v_servs) with ordinality u(sid, ord) join ag_servicos s2 on s2.id = u.sid
         order by u.ord;
        if v_usar_cred then v_cred := v_cred + ag_cred_usar(b, v_ag); end if;
        v_criados := v_criados || jsonb_build_object('data', v_dia, 'id', v_ag);
      exception when unique_violation then
        v_mot := 'ocupado';
      end;
    end if;
    if v_mot is not null then v_falhas := v_falhas || jsonb_build_object('data', v_dia, 'motivo', v_mot); end if;
  end loop;
  if jsonb_array_length(v_criados) > 0 then perform ag_cliente_upsert(b, v_nome, v_tel); end if;
  return jsonb_build_object('ok', jsonb_array_length(v_criados) > 0, 'criados', v_criados, 'falhas', v_falhas,
                            'credito_usado', v_cred,
                            'motivo', case when jsonb_array_length(v_criados) = 0 then v_falhas->0->>'motivo' end);
end; $$;

-- painel: remarcar e arrastar. Igual à 024; vaga a mais conta como horário de trabalho (base: 024_profissionais.sql)
create or replace function ag_x_remarcar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare ag ag_agendamentos; c ag_config;
  v_barb uuid; v_dia date; v_ini time; v_dur int; v_fimm int; v_fim time; v_conf text;
  v_enc boolean := coalesce((d->>'encaixe')::boolean, false);
  v_forcar boolean := coalesce((d->>'forcar')::boolean, false);
begin
  select * into c from ag_config where barbearia_id = b;
  select * into ag from ag_agendamentos where id = nullif(d->>'id','')::uuid and barbearia_id = b for update;
  if ag.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  if ag.status <> 'confirmado' then return jsonb_build_object('ok',false,'motivo','status'); end if;
  v_barb := coalesce(nullif(d->>'barbeiro_id','')::uuid, ag.barbeiro_id);
  v_dia  := coalesce(nullif(d->>'data','')::date, ag.data);
  v_ini  := coalesce(nullif(d->>'inicio','')::time, ag.inicio);
  if not exists(select 1 from ag_barbeiros where id = v_barb and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','barbeiro'); end if;
  -- outro profissional: ele precisa fazer os serviços do agendamento (forcar/encaixe passa por cima)
  if v_barb <> ag.barbeiro_id and not (v_enc or v_forcar) and exists(
       select 1 from ag_agendamento_servicos i
        where i.agendamento_id = ag.id and i.servico_id is not null and not ag_faz(v_barb, i.servico_id)) then
    return jsonb_build_object('ok',false,'motivo','nao_faz'); end if;
  select coalesce(sum(case when i.servico_id is not null then ag_dur(v_barb, i.servico_id) else i.duracao_min end),0)::int
    into v_dur from ag_agendamento_servicos i where i.agendamento_id = ag.id;
  if v_dur <= 0 then v_dur := ag.duracao_min; end if;
  v_fimm := ag_t2m(v_ini) + v_dur;
  if v_fimm > 1439 then return jsonb_build_object('ok',false,'motivo','fora_expediente'); end if;
  v_fim := ag_m2t(v_fimm);
  perform pg_advisory_xact_lock(hashtext(v_barb::text || v_dia::text));
  -- confere sempre; com "Encaixe" o problema de horário é aceito e só então fica marcado como encaixe
  v_conf := coalesce(ag_fora(b, v_barb, v_dia, ag_t2m(v_ini), v_fimm, 'painel'),
                     ag_conflito(b, v_barb, v_dia, v_ini, v_fim, ag.id));
  if v_conf is not null and not v_enc then return jsonb_build_object('ok',false,'motivo',v_conf); end if;
  update ag_agendamentos set barbeiro_id = v_barb, data = v_dia, inicio = v_ini, fim = v_fim, duracao_min = v_dur,
         encaixe = (v_conf is not null), atualizado_em = now()
   where id = ag.id;
  -- trocou de profissional: tempo e preço passam a ser os dele (clube continua sem cobrança)
  update ag_agendamento_servicos
     set duracao_min = ag_dur(v_barb, servico_id),
         preco = case when v_barb <> ag.barbeiro_id and not is_clube
                      then ag_preco_m(v_barb, servico_id, ag_membro_desc(b, ag.cliente_chave)) else preco end
   where agendamento_id = ag.id and servico_id is not null;
  return jsonb_build_object('ok', true);
end; $$;

-- painel: comanda em aberto. Igual à 024; vaga a mais conta como horário de trabalho;
-- telefone a mais do plano; limite por pessoa ou pelo plano (base: 024_profissionais.sql)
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
    v_chave := ag_chave(v_tel);
    if length(coalesce(v_chave,'')) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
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

  if not (m_nome or m_tel or m_srv or m_obs) then return jsonb_build_object('ok', true, 'mudou', false); end if;
  -- nome, telefone e serviços só na comanda em aberto
  if (m_nome or m_tel or m_srv) and ag.status <> 'confirmado' then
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

  -- ------------------------------------------------ clube: telefone novo ou serviço do clube acrescentado
  -- (antes de mexer em qualquer coisa; serviços do clube da lista final pelo cadastro do serviço)
  v_ch := case when m_tel then v_chave else ag.cliente_chave end;
  v_clube := case when m_srv then v_clube_add or exists(select 1 from ag_agendamento_servicos i
                                   where i.agendamento_id = ag.id and i.is_clube and i.servico_id = any(v_servs))
                  else ag.is_clube end;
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

  if m_srv then
    v_membro := ag_membro_desc(b, v_ch);
    -- daqui em diante, um problema desfaz tudo (raise 'motivo:...': o ag_adm desfaz e devolve o motivo)
    delete from ag_agendamento_servicos x
     using (select i.id, i.servico_id, row_number() over (partition by i.servico_id order by i.id) rn
              from ag_agendamento_servicos i where i.agendamento_id = ag.id and i.servico_id is not null) k
     where x.id = k.id and k.rn > (select count(*) from unnest(v_servs) u where u = k.servico_id);
    insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube)
    select ag.id, s.id, s.nome, ag_dur(ag.barbeiro_id, s.id),
           ag_preco_m(ag.barbeiro_id, s.id, v_membro),
           case when s.is_adicional then 'adicional' else 'principal' end, s.is_clube
      from (select u, count(*)::int n from unnest(v_servs) u group by u) q
      join ag_servicos s on s.id = q.u and s.barbearia_id = b
      cross join lateral generate_series(1, q.n - (select count(*)::int from ag_agendamento_servicos i
                                                    where i.agendamento_id = ag.id and i.servico_id = q.u)) g;

    select coalesce(sum(i.duracao_min), 0)::int, coalesce(bool_or(i.is_clube), false)
      into v_dur, v_clube from ag_agendamento_servicos i where i.agendamento_id = ag.id;
    if v_dur <= 0 then v_dur := c.passo_min; end if;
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
    update ag_agendamentos set fim = v_fim, duracao_min = v_dur, is_clube = v_clube,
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
    'fim', case when m_srv then to_char(v_fim, 'HH24:MI') end,
    'encaixe', case when m_srv then ag.encaixe or v_conf is not null end);
end; $$;

-- ---------------------------------------------------------------- painel: dia, status, comanda e caixa
-- painel: dia da agenda. Igual à 024, mais: vagas a mais do dia; bloqueio que se repete; crédito usado,
-- crédito do cliente e valor a receber em cada horário; quem vendeu cada produto; telefone a mais do plano (base: 024_profissionais.sql)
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
             where a.barbearia_id = b and a.data = v_data and a.status in ('confirmado','concluido')) g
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
        'credito_usado',a.credito_usado,'a_receber',a.a_receber,
        'credito_disp', case when a.status = 'confirmado' then (ag_cred_info(b, a.cliente_chave)->>'saldo')::numeric end,
        'assinante', exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = ag_titular(b, a.cliente_chave)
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

-- painel: cancelar, falta, reativar. Igual à 009, mais o crédito do cliente: cancelou horário pago,
-- o valor vira crédito (diz quanto); reativou, o crédito que o cancelamento gerou volta para o horário (base: 009_historico_cliente.sql)
create or replace function ag_x_status(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_st text := d->>'status'; ag ag_agendamentos; n int := 0; v_conf text; v_ids uuid[]; r record;
        v_por text := case when d->>'por' in ('cliente','barbearia') then d->>'por' end;
begin
  if v_st is null or v_st not in ('cancelado','nao_compareceu','confirmado') then
    return jsonb_build_object('ok',false,'motivo','status'); end if;
  select * into ag from ag_agendamentos where id = nullif(d->>'id','')::uuid and barbearia_id = b for update;
  if ag.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  if ag.status = 'concluido' then
    -- comanda já fechada: só "cancelar e virar crédito" (o que foi pago fica como crédito do cliente)
    if v_st <> 'cancelado' or not coalesce((d->>'credito')::boolean, false) then
      return jsonb_build_object('ok',false,'motivo','concluido'); end if;
    for r in select produto_id, qtd from ag_vendas_produtos where agendamento_id = ag.id loop
      update ag_produtos set estoque = estoque + r.qtd where id = r.produto_id and estoque is not null;
    end loop;
    delete from ag_vendas_produtos where agendamento_id = ag.id;
    update ag_agendamento_servicos set valor_final = null, comissao_pct = null, comissao_valor = null
     where agendamento_id = ag.id;
    update ag_agendamentos set status = 'cancelado', cancelado_por = coalesce(v_por, cancelado_por), total = null,
           desconto = 0, concluido_em = null, a_receber = 0, atualizado_em = now()
     where id = ag.id;
    return jsonb_build_object('ok', true, 'alterados', 1, 'ids', jsonb_build_array(ag.id),
      'credito', (select jsonb_agg(jsonb_build_object('valor', k.valor, 'expira_em', k.expira_em, 'cliente', k.cliente_nome))
                    from ag_creditos k where k.origem_agendamento_id = ag.id
                     and k.origem = 'cancelamento' and k.criado_em = now()));
  end if;
  if v_st = 'confirmado' and ag.status <> 'confirmado' and not ag.encaixe then
    perform pg_advisory_xact_lock(hashtext(ag.barbeiro_id::text || ag.data::text));
    v_conf := ag_conflito(b, ag.barbeiro_id, ag.data, ag.inicio, ag.fim, ag.id);
    if v_conf is not null then return jsonb_build_object('ok',false,'motivo',v_conf); end if;
  end if;
  if v_st <> 'cancelado' and ag.status = 'cancelado' and exists(select 1 from ag_creditos k
       where k.origem_agendamento_id = ag.id and k.origem = 'cancelamento' and k.status <> 'anulado'
         and (k.status <> 'aberto' or k.saldo < k.valor - 0.009)) then
    return jsonb_build_object('ok',false,'motivo','credito_usado'); end if;
  if v_st = 'cancelado' and coalesce((d->>'serie')::boolean, false) and ag.recorrencia_id is not null then
    with u as (
      update ag_agendamentos set status = 'cancelado', cancelado_por = coalesce(v_por, cancelado_por), atualizado_em = now()
       where barbearia_id = b and recorrencia_id = ag.recorrencia_id and data >= ag.data and status = 'confirmado'
      returning id)
    select array_agg(id) into v_ids from u;
    n := coalesce(cardinality(v_ids), 0);
  else
    update ag_agendamentos set status = v_st,
           cancelado_por = case when v_st = 'cancelado' then coalesce(v_por, cancelado_por) else cancelado_por end,
           atualizado_em = now()
     where id = ag.id;
    n := 1; v_ids := array[ag.id];
  end if;
  if v_st = 'confirmado' and ag.status <> 'confirmado' then perform ag_cred_usar(b, ag.id); end if;
  return jsonb_build_object('ok', true, 'alterados', n, 'ids', to_jsonb(coalesce(v_ids, '{}'::uuid[])),
    'credito', (select jsonb_agg(jsonb_build_object('valor', k.valor, 'expira_em', k.expira_em, 'cliente', k.cliente_nome))
                  from ag_creditos k where k.origem_agendamento_id = any(coalesce(v_ids, '{}'::uuid[]))
                   and k.origem = 'cancelamento' and k.criado_em = now()));
end; $$;

-- painel: fechar a comanda. Igual à 019, mais: produto com a comissão de quem ofereceu (vendedor:
-- "profissional" + vendedor_id, padrão o da comanda; "barbearia" = sem comissão); crédito do cliente (o já usado no
-- horário e, com usar_credito, o que ainda tiver aberto); "a_receber": o que não foi pago fica a receber (base: 019_pagamentos.sql)
create or replace function ag_x_finalizar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  ag ag_agendamentos; c ag_config; br ag_barbeiros;
  e jsonb; sv ag_servicos; pr ag_produtos; fp ag_formas_pagamento;
  v_sub numeric := 0; v_desc numeric; v_total numeric; v_pago numeric := 0; v_taxa numeric := 0;
  v_online numeric := 0;
  v_fator numeric; v_ratio numeric; v_preco numeric; v_qtd int; v_val numeric;
  v_cred numeric := 0; v_pend numeric := 0; v_receber boolean := coalesce((d->>'a_receber')::boolean, false);
  v_vend text; vb ag_barbeiros;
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
    -- a comissão é de quem ofereceu: o profissional da comanda, outro profissional ou a barbearia (sem comissão)
    v_vend := coalesce(nullif(e->>'vendedor', ''), 'profissional');
    vb := null;
    if v_vend <> 'barbearia' then
      select * into vb from ag_barbeiros where id = coalesce(ag_uuid(e->>'vendedor_id'), ag.barbeiro_id) and barbearia_id = b;
      if vb.id is null then vb := br; end if;
    end if;
    insert into ag_vendas_produtos(barbearia_id,agendamento_id,barbeiro_id,data,produto_id,nome,qtd,preco_unit,total,comissao_pct)
    values(b, ag.id, vb.id, ag.data, pr.id, pr.nome, v_qtd, v_preco, round(v_qtd * v_preco, 2),
           case when vb.id is null then 0 else coalesce(pr.comissao_pct, vb.comissao_produto, 0) end);
    if pr.estoque is not null then update ag_produtos set estoque = estoque - v_qtd where id = pr.id; end if;
    v_sub := v_sub + round(v_qtd * v_preco, 2);
  end loop;

  v_desc := least(greatest(coalesce(nullif(d->>'desconto','')::numeric, 0), 0), v_sub);
  v_total := v_sub - v_desc;

  -- pago online antes (InfinitePay): já conta; os pagamentos da comanda trazem só o resto
  select coalesce(sum(valor), 0), coalesce(sum(taxa_valor), 0) into v_online, v_taxa
    from ag_pagamentos where agendamento_id = ag.id and checkout_id is not null;
  if v_online > v_total + 0.009 then raise exception 'motivo:pago_online_maior'; end if;
  -- crédito do cliente já usado no horário: vale até o que falta; o que sobrar volta para o crédito
  v_cred := least(ag.credito_usado, greatest(v_total - v_online, 0));
  if ag.credito_usado - v_cred > 0.009 then perform ag_cred_voltar(ag.id, ag.credito_usado - v_cred); end if;
  if coalesce((d->>'usar_credito')::boolean, true) and v_total - v_online - v_cred >= 0.01 then
    v_cred := v_cred + ag_cred_aplicar(b, ag.id, v_total - v_online - v_cred);
  end if;
  v_pago := v_online + v_cred;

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
  -- "a receber": o cliente paga depois (Pix em casa, filho que veio sem os pais)
  v_pend := round(v_total - v_pago, 2);
  if v_pend < -0.009 or (v_pend > 0.009 and not v_receber) then raise exception 'motivo:pagamento_diferente'; end if;
  if v_pend < 0.01 then v_pend := 0; end if;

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

  update ag_agendamentos set status = 'concluido', desconto = v_desc, total = v_total, concluido_em = now(), credito_usado = v_cred, a_receber = v_pend,
         atualizado_em = now(), obs = coalesce(nullif(btrim(coalesce(d->>'obs','')),''), obs)
   where id = ag.id;
  return jsonb_build_object('ok', true, 'total', v_total, 'taxas', v_taxa, 'pago_online', v_online,
                            'credito', v_cred, 'a_receber', v_pend);
end; $$;

-- painel: reabrir a comanda. Igual à anterior; o "a receber" zera (volta a valer o que for pago ao fechar) (base: 019_pagamentos.sql)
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
  update ag_agendamentos set status = 'confirmado', total = null, desconto = 0, concluido_em = null, a_receber = 0,
         atualizado_em = now()
   where id = ag.id;
  return jsonb_build_object('ok', true);
end; $$;

-- painel: caixa do dia. Igual à anterior, mais o total a receber e o crédito aberto dos clientes (base: 004c_painel.sql)
create or replace function ag_x_caixa(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_dia date := coalesce(nullif(d->>'data','')::date, ag_hoje());
begin
  return jsonb_build_object('ok', true, 'data', v_dia,
    'pagamentos', coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'forma_nome',p.forma_nome,'valor',p.valor,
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

-- ---------------------------------------------------------------- pagamentos online
-- pagamento online: preparar o link. Igual à 023, mais: comanda a receber (o valor exato que
-- falta, também pelo site); desconta o crédito usado; mensalidade e assinatura pelo telefone do titular (base: 023_pag_taxas.sql)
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
      if not coalesce(c.ao_marcar, false) and not (ag.status = 'concluido' and ag.a_receber > 0) then
        return jsonb_build_object('ok', false, 'motivo', 'pag_off'); end if;
      if ag.cliente_chave is distinct from ag_chave(d->>'telefone') then
        return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
      if ag.data < ag_hoje() and not (ag.status = 'concluido' and ag.a_receber > 0) then
        return jsonb_build_object('ok', false, 'motivo', 'status'); end if;
    else
      if not (ag_pode(u, 'agendar') or ag_pode(u, 'finalizar'))
         or not (ag_pode(u, 'agenda_todos') or ag.barbeiro_id = ag_uuid(u->>'barbeiro_id')) then
        return jsonb_build_object('ok', false, 'motivo', 'permissao'); end if;
    end if;
    if ag.status = 'concluido' and ag.a_receber > 0 then
      v_valor := ag.a_receber;                       -- comanda a receber: o valor exato que falta
    else
      if ag.status <> 'confirmado' then return jsonb_build_object('ok', false, 'motivo', 'status'); end if;
      select coalesce(sum(i.preco), 0) into v_valor from ag_agendamento_servicos i
       where i.agendamento_id = ag.id and not i.is_clube;
      v_valor := v_valor - coalesce((select sum(x.valor) from ag_pagamentos x
                                      where x.agendamento_id = ag.id and x.checkout_id is not null), 0)
                         - ag.credito_usado;
    end if;
    v_desc := left(coalesce(ag_n_servicos(ag.id), 'Atendimento'), 110) || ' · '
              || to_char(ag.data, 'DD/MM') || ' às ' || to_char(ag.inicio, 'HH24:MI');
    v_nome := ag.cliente_nome; v_tel := ag.cliente_telefone; v_chave := ag.cliente_chave; v_ag := ag.id;

  elsif v_tipo = 'cobranca' then
    v_chave := case when v_site then ag_chave(d->>'telefone')
                    else coalesce(nullif(d->>'chave', ''),
                                  (select x.assinante_chave from ag_cobrancas x
                                    where x.barbearia_id = p_barbearia and x.id = ag_uuid(d->>'id')),
                                  ag_chave(d->>'telefone')) end;
    v_chave := ag_titular(p_barbearia, v_chave);   -- telefone a mais: a mensalidade é a do titular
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
    if exists(select 1 from ag_assinantes where barbearia_id = p_barbearia and telefone_chave = ag_titular(p_barbearia, v_chave)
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

-- pagamento online conferido. Igual à 019, mais: comanda a receber paga pelo link dá baixa sozinha
-- (entra no caixa do dia em que foi paga); pago depois de o horário ser desmarcado vira crédito do cliente (base: 019_pagamentos.sql)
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
    elsif ag.status = 'concluido' and ag.a_receber > 0 then
      f := ag_pag_forma(k.barbearia_id, v_met);
      insert into ag_pagamentos(barbearia_id, agendamento_id, data, forma_id, forma_nome, valor, taxa_pct, taxa_valor, checkout_id)
      values (k.barbearia_id, ag.id, ag_hoje(), f.id, f.nome, k.valor, f.taxa_pct,
              round(k.valor * f.taxa_pct / 100, 2), k.id);
      update ag_agendamentos set a_receber = greatest(round(a_receber - k.valor, 2), 0), atualizado_em = now()
       where id = ag.id returning * into ag;
      v_ef := jsonb_build_object('agendamento_id', ag.id, 'forma', f.nome, 'a_receber', true, 'resta', ag.a_receber);
    elsif ag.status = 'cancelado'
          and coalesce((select x.credito_ativo from ag_config x where x.barbearia_id = k.barbearia_id), true) then
      f := ag_pag_forma(k.barbearia_id, v_met);
      insert into ag_pagamentos(barbearia_id, agendamento_id, data, forma_id, forma_nome, valor, taxa_pct, taxa_valor, checkout_id)
      values (k.barbearia_id, ag.id, ag_hoje(), f.id, f.nome, k.valor, f.taxa_pct,
              round(k.valor * f.taxa_pct / 100, 2), k.id);
      v_ef := jsonb_build_object('agendamento_id', ag.id, 'forma', f.nome, 'credito', true);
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
    v_tit := case when v_ef ? 'aviso' then 'Pagamento online para conferir'
                  when v_ef ? 'a_receber' then 'Comanda a receber paga'
                  when v_ef ? 'credito' then 'Horário desmarcado pago: virou crédito'
                  else 'Pagamento online recebido' end;
    v_txt := v_quem || ' · ' || ag_wa_brl(k.valor) || ' (' || v_rot || ')'
             || case when ag.id is not null then ' · horário de ' || ag_n_dia(ag.data) || ' às '
                       || to_char(ag.inicio, 'HH24:MI') || ' com ' || coalesce(ag_n_barb(ag.barbeiro_id), '') else '' end
             || case v_ef->>'aviso' when 'agendamento_cancelado' then ' · o horário estava cancelado'
                                    when 'agendamento_concluido' then ' · a comanda já estava finalizada'
                                    when 'agendamento_nao_compareceu' then ' · o horário estava como falta'
                                    when 'agendamento_apagado' then ' · o horário não existe mais'
                                    else '' end
             || case when coalesce((v_ef->>'resta')::numeric, 0) > 0
                     then ' · ainda falta ' || ag_wa_brl((v_ef->>'resta')::numeric) else '' end;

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

-- ---------------------------------------------------------------- clientes e clube
-- painel: sugestão de clientes. Igual à 024, mais os telefones a mais do clube (com o plano do
-- titular), o crédito e o valor a receber de cada cliente (base: 024_profissionais.sql)
create or replace function ag_x_cli_sugerir(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare q  text := left(btrim(regexp_replace(coalesce(d->>'busca', ''), '\s+', ' ', 'g')), 60);
        qa text; dg text; v_ch text; v jsonb;
begin
  dg := regexp_replace(q, '\D', '', 'g');
  qa := ag_sem_acento(q);
  if length(dg) >= 10 then v_ch := ag_chave(dg); end if;
  if not (length(dg) >= 4 or (length(dg) = 0 and length(q) >= 2)) then
    return jsonb_build_object('ok', true, 'itens', '[]'::jsonb); end if;

  with base as (
    select cl.chave, cl.nome, cl.telefone from ag_clientes cl where cl.barbearia_id = b
    union all
    select s.telefone_chave, s.nome, s.telefone from ag_assinantes s
     where s.barbearia_id = b and not s.excluido
       and not exists(select 1 from ag_clientes c2 where c2.barbearia_id = b and c2.chave = s.telefone_chave)
    union all
    select f.telefone_chave, f.nome, f.telefone from ag_assinante_fones f join ag_assinantes a2 on a2.id = f.assinante_id
     where f.barbearia_id = b and not a2.excluido
       and not exists(select 1 from ag_clientes c2 where c2.barbearia_id = b and c2.chave = f.telefone_chave)
  ), achados as (
    select distinct on (x.chave) x.chave, x.nome, x.telefone,
           case when v_ch is not null and x.chave = v_ch then 0
                when length(dg) = 0 and ag_sem_acento(x.nome) like qa || '%' then 1
                else 2 end as rel
      from base x
     where case
             when length(dg) >= 10 then x.chave = v_ch
             when length(dg) >= 4 then x.chave like '%' || dg || '%'
                                    or (length(dg) >= 8 and right(x.chave, 8) = right(dg, 8))
                                    or (substr(dg, 3, 1) = '9' and x.chave like left(dg, 2) || substr(dg, 4) || '%')
             else not exists(select 1 from regexp_split_to_table(qa, ' ') w
                              where w <> '' and ag_sem_acento(x.nome) not like '%' || w || '%')
           end
     order by x.chave, (x.nome is null), x.nome
  ), top as (
    select a.* from achados a order by a.rel, ag_sem_acento(a.nome) limit 200
  )
  select coalesce(jsonb_agg(z.j order by z.ord), '[]'::jsonb) into v from (
    select row_number() over (order by t.rel, (s.id is not null) desc, ag_sem_acento(t.nome)) as ord,
           jsonb_build_object('chave', t.chave, 'nome', t.nome, 'telefone', t.telefone,
             'assinante', s.id is not null, 'status', s.status,
             'plano', coalesce(pl.nome, s.plano),
             'plano_servicos', case when pl.id is not null and cardinality(pl.servicos) > 0 then to_jsonb(pl.servicos) end,
             'atraso', case when s.id is not null then ag_atraso(b, t.chave) is not null else false end,
             'desconto', case when s.id is not null then ag_membro_desc(b, t.chave) else false end,
             'titular', case when s.id is not null and ag_titular(b, t.chave) <> t.chave then
                          (select a3.nome from ag_assinantes a3 where a3.barbearia_id = b and a3.telefone_chave = ag_titular(b, t.chave)) end,
             'credito', (ag_cred_info(b, t.chave)->>'saldo')::numeric,
             'a_receber', (select nullif(sum(x.a_receber), 0) from ag_agendamentos x where x.barbearia_id = b
                             and x.cliente_chave = t.chave and x.status = 'concluido' and x.a_receber > 0)) as j
      from top t
      left join lateral (select s1.id, s1.status, s1.plano, s1.plano_id from ag_assinantes s1
                          where s1.barbearia_id = b and s1.telefone_chave = ag_titular(b, t.chave) and not s1.excluido
                            and s1.status in ('ativo', 'inadimplente')
                          order by (s1.status = 'ativo') desc limit 1) s on true
      left join lateral (select p1.id, p1.nome, p1.servicos from ag_planos p1
                          where s.id is not null and p1.barbearia_id = b and p1.ativo
                            and (p1.id = s.plano_id or (s.plano_id is null and lower(btrim(p1.nome)) = lower(btrim(s.plano))))
                          limit 1) pl on true
     order by ord limit 8) z;
  return jsonb_build_object('ok', true, 'itens', v);
end; $$;

-- painel: ficha do cliente. Igual à anterior, mais: plano do titular para o telefone a mais;
-- crédito (aberto e a lista); comandas a receber (base: 009_historico_cliente.sql)
create or replace function ag_x_cliente(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_ch text := d->>'chave'; cl ag_clientes; v_lim int;
begin
  select * into cl from ag_clientes where barbearia_id = b and chave = v_ch;
  if cl.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  select c.cancel_em_cima_min into v_lim from ag_config c where c.barbearia_id = b;
  v_lim := coalesce(v_lim, 120);
  return jsonb_build_object('ok', true, 'cliente', to_jsonb(cl),
    'assinante', (select to_jsonb(s) || jsonb_build_object('plano_nome', pl.nome)
                    from ag_assinantes s left join ag_planos pl on pl.id = s.plano_id
                   where s.barbearia_id = b and s.telefone_chave = ag_titular(b, v_ch) and not s.excluido limit 1),
    'historico', coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'data',g.data,'inicio',to_char(g.inicio,'HH24:MI'),
          'status',g.status,'barbeiro',coalesce(br.apelido,br.nome),'total',g.total,'is_clube',g.is_clube,
          'cancelado_por',g.cancelado_por,'cancelado_em',g.cancelado_em,'remarcacoes',g.remarcacoes,
          'em_cima',(g.status = 'cancelado' and g.cancelado_por is distinct from 'barbearia'
                     and ag_cli_em_cima(g.data, g.inicio, g.cancelado_em, v_lim)),
          'servicos',(select string_agg(i.nome, ' + ' order by i.tipo desc) from ag_agendamento_servicos i where i.agendamento_id = g.id))
          order by g.data desc, g.inicio desc)
        from (select * from ag_agendamentos a2 where a2.barbearia_id = b and a2.cliente_chave = v_ch
               order by a2.data desc, a2.inicio desc limit 60) g
        left join ag_barbeiros br on br.id = g.barbeiro_id), '[]'::jsonb),
    'contagem', (select jsonb_build_object(
          'atendimentos', count(*) filter (where g.status = 'concluido' or (g.status = 'confirmado' and g.data < ag_hoje())),
          'agendados',    count(*) filter (where g.status = 'confirmado' and g.data >= ag_hoje()),
          'faltas',       count(*) filter (where g.status = 'nao_compareceu'),
          'cancelamentos', count(distinct ag_cli_ref(g.recorrencia_id, g.id, g.cancelado_em))
                             filter (where g.status = 'cancelado' and g.cancelado_por is distinct from 'barbearia'),
          'em_cima_da_hora', count(distinct ag_cli_ref(g.recorrencia_id, g.id, g.cancelado_em))
                             filter (where g.status = 'cancelado' and g.cancelado_por is distinct from 'barbearia'
                                       and ag_cli_em_cima(g.data, g.inicio, g.cancelado_em, v_lim)),
          'cancelados_barbearia', count(distinct ag_cli_ref(g.recorrencia_id, g.id, g.cancelado_em))
                             filter (where g.status = 'cancelado' and g.cancelado_por = 'barbearia'),
          'remarcacoes',  coalesce(sum(g.remarcacoes), 0),
          'ultima_falta', max(g.data) filter (where g.status = 'nao_compareceu'),
          'ultimo_cancelamento', max(g.data) filter (where g.status = 'cancelado' and g.cancelado_por is distinct from 'barbearia'),
          'em_cima_min',  v_lim)
        from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = v_ch),
    'gasto', (select coalesce(sum(p.valor),0) from ag_pagamentos p join ag_agendamentos g3 on g3.id = p.agendamento_id
               where g3.barbearia_id = b and g3.cliente_chave = v_ch),
    'titular', case when ag_titular(b, v_ch) <> v_ch then
                 (select x.nome from ag_assinantes x where x.barbearia_id = b and x.telefone_chave = ag_titular(b, v_ch)) end,
    'credito', ag_cred_info(b, v_ch),
    'creditos', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'valor', k.valor, 'saldo', k.saldo,
        'expira_em', k.expira_em, 'origem', k.origem, 'criado_em', k.criado_em, 'obs', k.obs,
        'reembolso_forma', k.reembolso_forma, 'reembolsado_em', k.reembolsado_em,
        'status', case when k.status = 'aberto' and k.expira_em < ag_hoje() then 'vencido' else k.status end)
        order by k.criado_em desc)
      from ag_creditos k where k.barbearia_id = b and k.cliente_chave = v_ch), '[]'::jsonb),
    'a_receber', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'data', g.data, 'valor', g.a_receber,
        'servicos', coalesce(ag_n_servicos(g.id), '')) order by g.data)
      from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = v_ch
       and g.status = 'concluido' and g.a_receber > 0), '[]'::jsonb));
end; $$;

-- painel: lista de clientes. Igual à anterior; o telefone a mais aparece com o plano do titular (base: 011_atraso_encaixe.sql)
create or replace function ag_x_clientes(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare q text := nullif(btrim(coalesce(d->>'busca','')),''); dg text; v jsonb;
begin
  dg := regexp_replace(coalesce(q,''), '\D', '', 'g');
  select coalesce(jsonb_agg(z.j order by z.rn), '[]'::jsonb) into v from (
    select row_number() over (order by case when q is null then st.ultima end desc nulls last, cl.nome) rn,
      jsonb_build_object('chave',cl.chave,'nome',cl.nome,'telefone',cl.telefone,'nascimento',cl.nascimento,'obs',cl.obs,
        'visitas',st.visitas,'ultima',st.ultima,'proxima',st.proxima,'gasto',coalesce(pg.gasto,0),
        'faltas',st.faltas,'cancelamentos',st.cancelamentos,
        'assinante',(asg.id is not null),'plano',asg.plano,
        'atraso',case when length(dg) >= 10 then ag_atraso(b, cl.chave) end) j
      from ag_clientes cl
      left join lateral (select count(*) filter (where g.status = 'concluido' or (g.status = 'confirmado' and g.data < ag_hoje())) visitas,
                                max(g.data) filter (where g.status in ('concluido','confirmado') and g.data <= ag_hoje()) ultima,
                                min(g.data) filter (where g.status = 'confirmado' and g.data >= ag_hoje()) proxima,
                                count(*) filter (where g.status = 'nao_compareceu') faltas,
                                count(distinct ag_cli_ref(g.recorrencia_id, g.id, g.cancelado_em))
                                  filter (where g.status = 'cancelado' and g.cancelado_por is distinct from 'barbearia') cancelamentos
                           from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = cl.chave) st on true
      left join lateral (select sum(p.valor) gasto from ag_pagamentos p join ag_agendamentos g2 on g2.id = p.agendamento_id
                          where g2.barbearia_id = b and g2.cliente_chave = cl.chave) pg on true
      left join lateral (select s.id, coalesce(pl.nome, s.plano) plano from ag_assinantes s
                           left join ag_planos pl on pl.id = s.plano_id
                          where s.barbearia_id = b and s.telefone_chave = ag_titular(b, cl.chave) and s.status = 'ativo' and not s.excluido
                          limit 1) asg on true
     where cl.barbearia_id = b
       and (q is null or cl.nome ilike '%' || q || '%'
            or (length(dg) >= 8 and right(cl.chave, 8) = right(dg, 8))
            or (length(dg) between 4 and 7 and cl.chave like '%' || dg || '%'))
     order by rn limit 200) z;
  return jsonb_build_object('ok', true, 'itens', v, 'total', (select count(*) from ag_clientes where barbearia_id = b));
end; $$;

-- painel: fila de espera. Igual à anterior; o telefone a mais conta como do clube (base: 005_fila_perguntas.sql)
create or replace function ag_x_fila(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true, 'itens', coalesce(jsonb_agg(jsonb_build_object(
     'id',f.id,'data',f.data,'barbeiro_id',f.barbeiro_id,'barbeiro',coalesce(br.apelido,br.nome),
     'cliente_nome',f.cliente_nome,'cliente_telefone',f.cliente_telefone,'cliente_chave',f.cliente_chave,
     'servico_id',f.servico_id,'servico_nome',f.servico_nome,'status',f.status,'obs',f.obs,'criado_em',f.criado_em,
     'horario',f.horario_desejado,'hora_de',to_char(f.hora_de,'HH24:MI'),'hora_ate',to_char(f.hora_ate,'HH24:MI'),
     'assinante', exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = ag_titular(b, f.cliente_chave)
                           and s.status = 'ativo' and not s.excluido))
     order by f.data nulls last, f.criado_em), '[]'::jsonb))
    from ag_fila_espera f left join ag_barbeiros br on br.id = f.barbeiro_id
   where f.barbearia_id = b
     and case when coalesce((d->>'todos')::boolean, false) then f.criado_em > now() - interval '30 days'
              else f.status in ('aguardando','chamado') end $$;

-- clube: ficha do assinante. Igual à 008, mais os telefones a mais do plano: o uso, os atendimentos
-- (com o nome de quem foi atendido) e os horários da semana contam todos os telefones do plano (base: 008_clube_cobrancas.sql)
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
       'desde', a.desde, 'status', a.status, 'obs', a.obs, 'recorrencia', a.recorrencia, 'cobranca', a.cobranca,
       'forma_pagamento', a.forma_pagamento, 'qtd_cobrancas', a.qtd_cobrancas, 'pausado_desde', a.pausado_desde,
       'cancelado_em', a.cancelado_em, 'importado', a.importado, 'cobrancas_feitas', v_feitas,
       'clube_7d', (select count(*) from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = any(v_chs)
                     and g.is_clube and g.status = 'confirmado' and g.data >= v_hoje and g.data < v_hoje + 7)),
    'uso', v_uso, 'servicos', v_serv, 'cobrancas', v_cob, 'atendimentos', v_at,
    'fones', (select coalesce(jsonb_agg(jsonb_build_object('nome', f.nome, 'telefone', f.telefone,
                'chave', f.telefone_chave) order by f.criado_em), '[]'::jsonb)
                from ag_assinante_fones f where f.assinante_id = a.id));
end; $$;

-- clube: lista. Igual à anterior; a busca acha também o nome e o telefone a mais, e cada
-- assinante diz quantos telefones a mais tem (base: 008_clube_cobrancas.sql)
create or replace function ag_x_assinantes(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare q text := nullif(btrim(coalesce(d->>'busca','')),''); dg text; v_st text := nullif(d->>'status',''); v jsonb;
begin
  dg := regexp_replace(coalesce(q,''), '\D', '', 'g');
  select coalesce(jsonb_agg(z.j order by z.nm), '[]'::jsonb) into v from (
    select lower(coalesce(a.nome,'')) nm, jsonb_build_object('chave',a.telefone_chave,'nome',a.nome,'telefone',a.telefone,
      'fones',(select count(*) from ag_assinante_fones f where f.assinante_id = a.id),
      'plano_id',a.plano_id,'plano',coalesce(p.nome,a.plano),'valor',a.valor,'valor_mensal',coalesce(a.valor,p.preco),
      'dia_vencimento',a.dia_vencimento,'desde',a.desde,'status',a.status,'obs',a.obs,
      'recorrencia',a.recorrencia,'cobranca',a.cobranca,'forma_pagamento',a.forma_pagamento,'qtd_cobrancas',a.qtd_cobrancas,
      'pausado_desde',a.pausado_desde,'cancelado_em',a.cancelado_em,'importado',a.importado,
      'vencidas', coalesce(vc.n, 0),
      'clube_7d', (select count(*) from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = any(ag_chaves_plano(b, a.telefone_chave))
                     and g.is_clube and g.status = 'confirmado' and g.data >= ag_hoje() and g.data < ag_hoje() + 7),
      'ultimo_receb', (select max(r.data) from ag_clube_receb r where r.barbearia_id = b and r.assinante_chave = a.telefone_chave)) j
      from ag_assinantes a left join ag_planos p on p.id = a.plano_id
      left join (select c.chave, count(*) n from ag_cob_ciclos(b, ag_hoje() - 400, ag_hoje() - 1) c
                  where c.status = 'vencida' group by c.chave) vc on vc.chave = a.telefone_chave
     where a.barbearia_id = b and not a.excluido
       and (v_st is null or a.status = v_st)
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
        'ativos', count(*) filter (where a2.status = 'ativo'),
        'inadimplentes', count(*) filter (where a2.status = 'inadimplente'),
        'pausados', count(*) filter (where a2.status = 'pausado'),
        'cancelados', count(*) filter (where a2.status = 'cancelado'),
        'mensal', coalesce(sum(coalesce(a2.valor, p2.preco)) filter (where a2.status = 'ativo'), 0))
      from ag_assinantes a2 left join ag_planos p2 on p2.id = a2.plano_id
     where a2.barbearia_id = b and not a2.excluido));
end; $$;

-- clube: salvar assinante. Igual à 008; o telefone não pode ser telefone a mais de outro plano
-- (do próprio plano, passa a ser o do titular) (base: 008_clube_cobrancas.sql)
create or replace function ag_x_assinante_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_old text := nullif(d->>'chave',''); v_new text := ag_chave(d->>'telefone');
  v_pl uuid := nullif(d->>'plano_id','')::uuid; v_pn text; v_st text := coalesce(nullif(d->>'status',''), 'ativo');
  v_nome text := nullif(btrim(coalesce(d->>'nome','')),'');
  v_rec text := coalesce(nullif(d->>'recorrencia',''), 'mensal');
  v_cob text := coalesce(nullif(d->>'cobranca',''), 'agenda_servico');
  v_fp text := nullif(d->>'forma_pagamento','');
  v_qtd int := nullif(d->>'qtd_cobrancas','')::int;
  v_dia int := nullif(d->>'dia_vencimento','')::int;
  v_desde date := ag_cob_data(d->>'desde');
  a ag_assinantes;
begin
  if length(v_new) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
  if v_st not in ('ativo','inadimplente','pausado','cancelado') then return jsonb_build_object('ok',false,'motivo','status'); end if;
  if v_rec not in ('mensal','trimestral','semestral','anual') then return jsonb_build_object('ok',false,'motivo','recorrencia'); end if;
  if v_cob not in ('agenda_servico','manual') then return jsonb_build_object('ok',false,'motivo','forma_cobranca'); end if;
  if v_fp is not null and v_fp not in ('cartao_pix','pix','cartao','dinheiro','boleto') then return jsonb_build_object('ok',false,'motivo','forma_cobranca'); end if;
  if v_qtd is not null and (v_qtd < 1 or v_qtd > 120) then return jsonb_build_object('ok',false,'motivo','qtd_cobrancas'); end if;
  if v_dia is not null and (v_dia < 1 or v_dia > 31) then return jsonb_build_object('ok',false,'motivo','dia_vencimento'); end if;
  if nullif(d->>'desde','') is not null and (v_desde is null or v_desde > ag_hoje() + 366) then
    return jsonb_build_object('ok',false,'motivo','desde'); end if;
  if v_pl is not null then
    select nome into v_pn from ag_planos where id = v_pl and barbearia_id = b;
    if v_pn is null then return jsonb_build_object('ok',false,'motivo','plano'); end if;
  end if;
  select * into a from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = coalesce(v_old, v_new);
  if coalesce((d->>'novo')::boolean, false) and found and not a.excluido then
    return jsonb_build_object('ok',false,'motivo','telefone_existe'); end if;
  if exists(select 1 from ag_assinante_fones f join ag_assinantes x on x.id = f.assinante_id
             where f.barbearia_id = b and f.telefone_chave = v_new and not x.excluido
               and x.telefone_chave <> coalesce(v_old, v_new)) then
    return jsonb_build_object('ok',false,'motivo','telefone_outro_plano'); end if;
  delete from ag_assinante_fones where barbearia_id = b and telefone_chave = v_new;
  if v_old is not null and v_old <> v_new then
    if exists(select 1 from ag_assinantes where barbearia_id = b and telefone_chave = v_new and not excluido) then
      return jsonb_build_object('ok',false,'motivo','telefone_existe'); end if;
    if exists(select 1 from ag_assinantes where barbearia_id = b and telefone_chave = v_new and excluido) then
      delete from ag_cobrancas where barbearia_id = b and assinante_chave = v_new;   -- restos de um assinante excluído com esse número
      delete from ag_assinantes where barbearia_id = b and telefone_chave = v_new and excluido;
    end if;
    update ag_assinantes set telefone_chave = v_new where barbearia_id = b and telefone_chave = v_old;
    update ag_cobrancas set assinante_chave = v_new where barbearia_id = b and assinante_chave = v_old;
    update ag_clube_receb set assinante_chave = v_new where barbearia_id = b and assinante_chave = v_old;
  end if;
  insert into ag_assinantes(barbearia_id,nome,telefone,telefone_chave,plano,plano_id,valor,dia_vencimento,desde,status,obs,excluido,
                            cancelado_em,pausado_desde,recorrencia,cobranca,forma_pagamento,qtd_cobrancas,importado)
  values(b, v_nome, d->>'telefone', v_new, coalesce(v_pn, 'Clube'), v_pl, nullif(d->>'valor','')::numeric,
         v_dia, coalesce(v_desde, ag_hoje()), v_st, nullif(btrim(coalesce(d->>'obs','')),''), false,
         case when v_st = 'cancelado' then ag_hoje() end, case when v_st = 'pausado' then ag_hoje() end,
         v_rec, v_cob, v_fp, v_qtd, false)
  on conflict (barbearia_id, telefone_chave) do update set
    nome = excluded.nome, telefone = excluded.telefone, plano = excluded.plano, plano_id = excluded.plano_id,
    valor = excluded.valor, dia_vencimento = excluded.dia_vencimento,
    desde = case when ag_assinantes.excluido then coalesce(v_desde, ag_hoje())   -- excluído e cadastrado de novo: contrato novo
                 else coalesce(v_desde, ag_assinantes.desde, excluded.desde) end,
    importado = case when v_desde is not null and v_desde is distinct from ag_assinantes.desde then false
                     when ag_assinantes.excluido then false else ag_assinantes.importado end,
    status = excluded.status, obs = excluded.obs, excluido = false,
    cancelado_em = case when excluded.status = 'cancelado' then coalesce(ag_assinantes.cancelado_em, ag_hoje()) end,
    pausado_desde = case when excluded.status = 'pausado' then coalesce(ag_assinantes.pausado_desde, ag_hoje()) end,
    recorrencia = excluded.recorrencia, cobranca = excluded.cobranca, forma_pagamento = excluded.forma_pagamento,
    qtd_cobrancas = excluded.qtd_cobrancas, atualizado_em = now();
  -- saiu da pausa ou voltou de um contrato encerrado: as cobranças desse tempo ficam "puladas", não vencidas
  if a.status = 'pausado' and v_st <> 'pausado' then
    perform ag_cob_pular(b, v_new, a.pausado_desde, ag_hoje() - 1, 'Contrato pausado'); end if;
  if a.status = 'cancelado' and v_st <> 'cancelado' then
    perform ag_cob_pular(b, v_new, a.cancelado_em, ag_hoje() - 1, 'Contrato encerrado'); end if;
  perform ag_cliente_upsert(b, v_nome, d->>'telefone');
  return jsonb_build_object('ok', true, 'chave', v_new);
end; $$;

-- ================================================================ ações novas do painel
-- ---------------------------------------------------------------- bloqueio que se repete
-- painel: bloquear. Igual à 004c, mais: a cada N semanas (a_cada_semanas), só nos dias em que o profissional
-- trabalha (so_dias_trabalho) e a série (recorrencia_id) quando é mais de um dia
create or replace function ag_x_bloquear(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_barb uuid := nullif(d->>'barbeiro_id','')::uuid;
  v_de date := nullif(d->>'data','')::date;
  v_ate date := coalesce(nullif(d->>'data_fim','')::date, nullif(d->>'data','')::date);
  v_ini time := nullif(d->>'inicio','')::time; v_fim time := nullif(d->>'fim','')::time;
  v_mot text := nullif(btrim(coalesce(d->>'motivo','')),'');
  v_cada int := least(greatest(coalesce(ag_int(d->>'a_cada_semanas'), 1), 1), 8);
  v_trab boolean := coalesce((d->>'so_dias_trabalho')::boolean, false);
  v_dias int[]; v_datas date[]; dt date; n int := 0; nc int := 0; k int; v_rec uuid := gen_random_uuid();
begin
  if v_de is null or v_ini is null or v_fim is null or v_fim <= v_ini then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  if v_ate < v_de or v_ate - v_de > 366 then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  if v_barb is not null and not exists(select 1 from ag_barbeiros where id = v_barb and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','barbeiro'); end if;
  if jsonb_typeof(d->'dias_semana') = 'array' and jsonb_array_length(d->'dias_semana') > 0 then
    select array_agg(x::int) into v_dias from jsonb_array_elements_text(d->'dias_semana') x;
  end if;
  select array_agg(g order by g) into v_datas from ag_datas_serie(v_de, v_ate, v_dias, v_cada) g
   where not v_trab or v_barb is null
      or exists(select 1 from ag_horarios h where h.barbeiro_id = v_barb and h.dow = extract(dow from g)::int);
  if v_datas is null then
    return jsonb_build_object('ok', false, 'criados', 0, 'conflitos', 0, 'motivo', 'periodo'); end if;
  if cardinality(v_datas) = 1 then v_rec := null; end if;
  foreach dt in array v_datas loop
    insert into ag_bloqueios(barbearia_id,barbeiro_id,data,inicio,fim,motivo,recorrencia_id)
    values(b, v_barb, dt, v_ini, v_fim, v_mot, v_rec);
    n := n + 1;
    select count(*) into k from ag_agendamentos a
     where a.barbearia_id = b and a.data = dt and a.status = 'confirmado'
       and (v_barb is null or a.barbeiro_id = v_barb) and a.inicio < v_fim and a.fim > v_ini;
    nc := nc + k;
  end loop;
  return jsonb_build_object('ok', n > 0, 'criados', n, 'conflitos', nc, 'recorrencia_id', v_rec);
end; $$;

-- painel: desbloquear. serie = 'proximos': este dia e os próximos da mesma série
create or replace function ag_x_desbloquear(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare x ag_bloqueios; n int;
begin
  select * into x from ag_bloqueios where barbearia_id = b and id = ag_uuid(d->>'id');
  if x.id is null then return jsonb_build_object('ok', false); end if;
  if coalesce(d->>'serie', '') = 'proximos' and x.recorrencia_id is not null then
    delete from ag_bloqueios where barbearia_id = b and recorrencia_id = x.recorrencia_id and data >= x.data;
  else
    delete from ag_bloqueios where id = x.id;
  end if;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0, 'apagados', n);
end; $$;

-- ---------------------------------------------------------------- comanda: cancelar mensagem na fila
create or replace function ag_x_wa_ag_cancelar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare n int;
begin
  update ag_wa_saida set status = 'cancelado', motivo = 'cancelada na comanda', atualizado_em = now()
   where barbearia_id = b and status = 'pendente'
     and id = case when coalesce(d->>'id', '') ~ '^\d{1,18}$' then (d->>'id')::bigint end
     and ref_id = ag_uuid(d->>'agendamento_id');
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0, 'motivo', case when n = 0 then 'ja_saiu' end);
end; $$;

-- ---------------------------------------------------------------- clube: telefones a mais do plano
-- fones: a lista inteira (nome e telefone de cada um, até 10). Troca a lista toda.
create or replace function ag_x_assinante_fones_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare a ag_assinantes; e jsonb; v_nome text; v_tel text; v_ch text; v_chs text[] := '{}'; n int := 0;
begin
  select * into a from ag_assinantes where barbearia_id = b and telefone_chave = nullif(d->>'chave','') and not excluido;
  if a.id is null then return jsonb_build_object('ok',false,'motivo','assinante'); end if;
  if jsonb_typeof(d->'fones') is distinct from 'array' then return jsonb_build_object('ok',false,'motivo','dados'); end if;
  if jsonb_array_length(d->'fones') > 10 then return jsonb_build_object('ok',false,'motivo','muitos'); end if;
  for e in select value from jsonb_array_elements(d->'fones') loop
    v_nome := left(btrim(coalesce(e->>'nome', '')), 80);
    v_tel := left(btrim(coalesce(e->>'telefone', '')), 30);
    v_ch := ag_chave(v_tel);
    if length(v_nome) < 2 then return jsonb_build_object('ok',false,'motivo','nome','telefone',v_tel); end if;
    if length(coalesce(v_ch, '')) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido','telefone',v_tel); end if;
    if v_ch = a.telefone_chave or v_ch = any(v_chs) then
      return jsonb_build_object('ok',false,'motivo','telefone_repetido','telefone',v_tel); end if;
    if exists(select 1 from ag_assinantes x where x.barbearia_id = b and x.telefone_chave = v_ch and not x.excluido) then
      return jsonb_build_object('ok',false,'motivo','telefone_assinante','telefone',v_tel); end if;
    if exists(select 1 from ag_assinante_fones f join ag_assinantes x on x.id = f.assinante_id
               where f.barbearia_id = b and f.telefone_chave = v_ch and f.assinante_id <> a.id and not x.excluido) then
      return jsonb_build_object('ok',false,'motivo','telefone_outro_plano','telefone',v_tel); end if;
    v_chs := v_chs || v_ch;
  end loop;
  delete from ag_assinante_fones where assinante_id = a.id;
  delete from ag_assinante_fones where barbearia_id = b and telefone_chave = any(v_chs);
  for e in select value from jsonb_array_elements(d->'fones') loop
    v_nome := left(btrim(e->>'nome'), 80);
    v_tel := left(btrim(e->>'telefone'), 30);
    insert into ag_assinante_fones(barbearia_id, assinante_id, nome, telefone, telefone_chave)
    values (b, a.id, v_nome, v_tel, ag_chave(v_tel));
    perform ag_cliente_upsert(b, v_nome, v_tel);
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'fones', n);
end; $$;

-- ---------------------------------------------------------------- vagas a mais
create or replace function ag_x_vagas(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true, 'itens', coalesce(jsonb_agg(jsonb_build_object(
     'id', v.id, 'barbeiro_id', v.barbeiro_id, 'barbeiro', coalesce(br.apelido, br.nome), 'data', v.data,
     'inicio', to_char(v.inicio, 'HH24:MI'), 'fim', to_char(v.fim, 'HH24:MI'), 'visivel', v.visivel, 'obs', v.obs,
     'recorrente', v.recorrencia_id is not null,
     'serie_fim', case when v.recorrencia_id is not null then
                    (select max(y.data) from ag_vagas y where y.recorrencia_id = v.recorrencia_id) end)
     order by v.data, v.inicio), '[]'::jsonb))
    from ag_vagas v join ag_barbeiros br on br.id = v.barbeiro_id
   where v.barbearia_id = b
     and v.data >= coalesce(nullif(d->>'de','')::date, ag_hoje())
     and v.data <= coalesce(nullif(d->>'ate','')::date, ag_hoje() + 90)
     and (ag_uuid(d->>'barbeiro_id') is null or v.barbeiro_id = ag_uuid(d->>'barbeiro_id')) $$;

-- criar (um dia ou repetindo) ou, com id, mudar uma vaga
create or replace function ag_x_vaga_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v ag_vagas; v_barb uuid := ag_uuid(d->>'barbeiro_id');
  v_de date := nullif(d->>'data','')::date;
  v_ate date := coalesce(nullif(d->>'data_fim','')::date, nullif(d->>'data','')::date);
  v_ini time := nullif(d->>'inicio','')::time; v_fim time := nullif(d->>'fim','')::time;
  v_vis text := coalesce(nullif(d->>'visivel',''), 'painel');
  v_obs text := left(nullif(btrim(coalesce(d->>'obs','')),''), 200);
  v_cada int := least(greatest(coalesce(ag_int(d->>'a_cada_semanas'), 1), 1), 8);
  v_trab boolean := coalesce((d->>'so_dias_trabalho')::boolean, false);
  v_dias int[]; v_datas date[]; dt date; v_rec uuid := gen_random_uuid(); n int := 0; v_sob int := 0; v_id uuid;
begin
  if v_vis not in ('painel', 'avulso') then return jsonb_build_object('ok',false,'motivo','visivel'); end if;
  if v_ini is null or v_fim is null or v_fim <= v_ini then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  if ag_uuid(d->>'id') is not null then
    select * into v from ag_vagas where barbearia_id = b and id = ag_uuid(d->>'id');
    if v.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
    if exists(select 1 from ag_vagas x where x.barbearia_id = b and x.barbeiro_id = v.barbeiro_id and x.data = v.data
               and x.id <> v.id and x.inicio < v_fim and x.fim > v_ini) then
      return jsonb_build_object('ok',false,'motivo','vaga_sobreposta'); end if;
    update ag_vagas set inicio = v_ini, fim = v_fim, visivel = v_vis, obs = v_obs where id = v.id;
    return jsonb_build_object('ok', true, 'criadas', 0, 'alteradas', 1);
  end if;
  if v_barb is null or not exists(select 1 from ag_barbeiros where id = v_barb and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','barbeiro'); end if;
  if v_de is null or v_ate < v_de or v_ate - v_de > 366 then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  if v_de < ag_hoje() then return jsonb_build_object('ok',false,'motivo','passado'); end if;
  if jsonb_typeof(d->'dias_semana') = 'array' and jsonb_array_length(d->'dias_semana') > 0 then
    select array_agg(x::int) into v_dias from jsonb_array_elements_text(d->'dias_semana') x;
  end if;
  select array_agg(g order by g) into v_datas from ag_datas_serie(v_de, v_ate, v_dias, v_cada) g
   where not v_trab or exists(select 1 from ag_horarios h where h.barbeiro_id = v_barb and h.dow = extract(dow from g)::int);
  if v_datas is null then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  if cardinality(v_datas) = 1 then v_rec := null; end if;
  foreach dt in array v_datas loop
    if exists(select 1 from ag_vagas x where x.barbearia_id = b and x.barbeiro_id = v_barb and x.data = dt
               and x.inicio < v_fim and x.fim > v_ini) then
      v_sob := v_sob + 1; continue; end if;
    insert into ag_vagas(barbearia_id, barbeiro_id, data, inicio, fim, visivel, obs, recorrencia_id)
    values (b, v_barb, dt, v_ini, v_fim, v_vis, v_obs, v_rec) returning id into v_id;
    n := n + 1;
  end loop;
  if n = 0 then return jsonb_build_object('ok',false,'motivo','vaga_sobreposta','sobrepostas',v_sob); end if;
  return jsonb_build_object('ok', true, 'criadas', n, 'sobrepostas', v_sob, 'recorrencia_id', v_rec,
                            'id', case when n = 1 then v_id end);
end; $$;

-- apagar uma vaga; serie = 'proximos': esta e as próximas da mesma série
create or replace function ag_x_vaga_apagar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v ag_vagas; n int;
begin
  select * into v from ag_vagas where barbearia_id = b and id = ag_uuid(d->>'id');
  if v.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  if coalesce(d->>'serie', '') = 'proximos' and v.recorrencia_id is not null then
    delete from ag_vagas where barbearia_id = b and recorrencia_id = v.recorrencia_id and data >= v.data;
  else
    delete from ag_vagas where id = v.id;
  end if;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0, 'apagadas', n);
end; $$;

-- ---------------------------------------------------------------- crédito do cliente
create or replace function ag_x_creditos(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true, 'itens', coalesce(jsonb_agg(jsonb_build_object(
     'id', k.id, 'cliente_chave', k.cliente_chave, 'cliente_nome', k.cliente_nome, 'cliente_telefone', k.cliente_telefone,
     'valor', k.valor, 'saldo', k.saldo, 'expira_em', k.expira_em, 'origem', k.origem, 'criado_em', k.criado_em,
     'obs', k.obs, 'reembolso_forma', k.reembolso_forma, 'reembolsado_em', k.reembolsado_em,
     'status', case when k.status = 'aberto' and k.expira_em < ag_hoje() then 'vencido' else k.status end)
     order by k.criado_em desc), '[]'::jsonb))
    from (select * from ag_creditos x where x.barbearia_id = b
            and (coalesce((d->>'todos')::boolean, false) or (x.status = 'aberto' and x.saldo > 0))
          order by x.criado_em desc limit 300) k $$;

-- reembolsar o que sobra do crédito (com saída no caixa de hoje, se caixa não for false)
create or replace function ag_x_credito_reembolsar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare k ag_creditos; v_forma text := left(coalesce(nullif(btrim(coalesce(d->>'forma_nome', '')), ''), 'Pix'), 40); v_val numeric;
begin
  select * into k from ag_creditos where barbearia_id = b and id = ag_uuid(d->>'id') for update;
  if k.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  if k.status <> 'aberto' or k.saldo < 0.01 then return jsonb_build_object('ok',false,'motivo','status'); end if;
  v_val := k.saldo;
  update ag_creditos set status = 'reembolsado', saldo = 0, reembolso_forma = v_forma, reembolsado_em = now(),
         obs = left(nullif(btrim(coalesce(d->>'obs', '')), ''), 300), atualizado_em = now()
   where id = k.id;
  if coalesce((d->>'caixa')::boolean, true) then
    insert into ag_caixa_mov(barbearia_id, data, tipo, forma_nome, valor, descricao)
    values (b, ag_hoje(), 'saida', v_forma, v_val, left('Reembolso de crédito · ' || coalesce(k.cliente_nome, 'Cliente'), 140));
  end if;
  return jsonb_build_object('ok', true, 'valor', v_val);
end; $$;

create or replace function ag_x_credito_anular(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare k ag_creditos;
begin
  select * into k from ag_creditos where barbearia_id = b and id = ag_uuid(d->>'id') for update;
  if k.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  if k.status <> 'aberto' then return jsonb_build_object('ok',false,'motivo','status'); end if;
  update ag_creditos set status = 'anulado', saldo = 0, atualizado_em = now(),
         obs = left(coalesce(nullif(btrim(coalesce(d->>'obs', '')), ''), 'anulado no painel'), 300)
   where id = k.id;
  return jsonb_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- comandas a receber
create or replace function ag_x_receber_lista(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  with base as (
    select a.* from ag_agendamentos a
     where a.barbearia_id = b and a.status = 'concluido' and a.a_receber > 0
       and (ag_uuid(d->>'barbeiro_id') is null or a.barbeiro_id = ag_uuid(d->>'barbeiro_id'))
  )
  select jsonb_build_object('ok', true,
    'qtd', (select count(*) from base), 'valor', (select coalesce(sum(x.a_receber), 0) from base x),
    'itens', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.id, 'data', a.data, 'inicio', to_char(a.inicio, 'HH24:MI'), 'barbeiro_id', a.barbeiro_id,
        'barbeiro', coalesce(ag_n_barb(a.barbeiro_id), ''), 'cliente_nome', a.cliente_nome,
        'cliente_telefone', a.cliente_telefone, 'cliente_chave', a.cliente_chave,
        'servicos', coalesce(ag_n_servicos(a.id), ''), 'total', a.total, 'a_receber', a.a_receber,
        'dias', ag_hoje() - a.data, 'obs', a.obs,
        'cobranca', (select jsonb_build_object('em', s.criado_em, 'status', s.status, 'enviado_em', s.enviado_em,
                              'qtd', (select count(*) from ag_wa_saida s2 where s2.ref_id = a.id and s2.tipo = 'cobranca_comanda'
                                       and s2.texto not like '000201%'))   -- o Pix copia e cola vai junto, não conta como outra cobrança
                       from ag_wa_saida s where s.ref_id = a.id and s.tipo = 'cobranca_comanda' order by s.id desc limit 1))
        order by a.data desc, a.inicio desc)
      from (select * from base order by data desc, inicio desc limit 300) a), '[]'::jsonb)) $$;

-- "Recebi": baixa à mão (entra no caixa de hoje). perdoar = true: o cliente não vai pagar (zera e anota)
create or replace function ag_x_receber_baixa(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare ag ag_agendamentos; fp ag_formas_pagamento; v_val numeric;
begin
  select * into ag from ag_agendamentos where barbearia_id = b and id = ag_uuid(d->>'id') for update;
  if ag.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  if ag.status <> 'concluido' or ag.a_receber <= 0 then return jsonb_build_object('ok',false,'motivo','nada_a_receber'); end if;
  if coalesce((d->>'perdoar')::boolean, false) then
    update ag_agendamentos set a_receber = 0, atualizado_em = now(),
           obs = left(coalesce(obs || ' · ', '') || 'Não pagou ' || ag_wa_brl(ag.a_receber) || ' (baixa sem pagamento)', 1000)
     where id = ag.id;
    return jsonb_build_object('ok', true, 'a_receber', 0);
  end if;
  select * into fp from ag_formas_pagamento where id = ag_uuid(d->>'forma_id') and barbearia_id = b;
  if fp.id is null then return jsonb_build_object('ok',false,'motivo','forma'); end if;
  v_val := round(coalesce(nullif(d->>'valor', '')::numeric, ag.a_receber), 2);
  if v_val <= 0 or v_val > ag.a_receber + 0.009 then return jsonb_build_object('ok',false,'motivo','valor'); end if;
  insert into ag_pagamentos(barbearia_id, agendamento_id, data, forma_id, forma_nome, valor, taxa_pct, taxa_valor)
  values (b, ag.id, ag_hoje(), fp.id, fp.nome, v_val, fp.taxa_pct, round(v_val * fp.taxa_pct / 100, 2));
  update ag_agendamentos set a_receber = greatest(round(a_receber - v_val, 2), 0), atualizado_em = now()
   where id = ag.id returning * into ag;
  return jsonb_build_object('ok', true, 'a_receber', ag.a_receber);
end; $$;

-- cobrar no WhatsApp da barbearia: o texto vem pronto do painel (com o link e/ou o Pix copia e cola)
create or replace function ag_x_receber_enviar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare ag ag_agendamentos; v_txt text := left(btrim(coalesce(d->>'texto', '')), 3000);
  v_tel text := nullif(btrim(coalesce(d->>'telefone', '')), ''); v_id bigint;
begin
  select * into ag from ag_agendamentos where barbearia_id = b and id = ag_uuid(d->>'id');
  if ag.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  if ag.status <> 'concluido' or ag.a_receber <= 0 then return jsonb_build_object('ok',false,'motivo','nada_a_receber'); end if;
  if length(v_txt) < 5 then return jsonb_build_object('ok',false,'motivo','texto'); end if;
  v_tel := coalesce(v_tel, ag.cliente_telefone);
  if ag_wa_fone(v_tel) is null then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
  if not ag_cli_wa_ok(b, ag_chave(v_tel)) then return jsonb_build_object('ok',false,'motivo','whatsapp_off'); end if;
  v_id := ag_wa_por(b, 'cobranca_comanda', ag.id, null, null, v_tel, ag.cliente_nome, v_txt, now(),
                    now() + interval '1 day', false);
  if v_id is null then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;
-- chave Pix do copia e cola das comandas a receber: a chave no formato do Pix, ou null se não vale
create or replace function ag_pix_chave_ok(p_tipo text, p_chave text) returns text
language sql immutable set search_path = public as $$
  with x as (select btrim(coalesce(p_chave, '')) as t, regexp_replace(coalesce(p_chave, ''), '\D', '', 'g') as dg)
  select case p_tipo
    when 'cpf' then case when length(dg) = 11 then dg end
    when 'cnpj' then case when length(dg) = 14 then dg end
    when 'celular' then case when length(dg) in (10, 11) then '+55' || dg
                             when length(dg) in (12, 13) and left(dg, 2) = '55' then '+' || dg end
    when 'email' then case when length(t) <= 77 and lower(t) ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then lower(t) end
    when 'aleatoria' then case when lower(t) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then lower(t) end
  end from x $$;
-- painel: lista de bloqueios. Igual à 004c, mais: se o bloqueio se repete e até quando (base: 004c_painel.sql)
create or replace function ag_x_bloqueios(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true, 'itens', coalesce(jsonb_agg(jsonb_build_object(
     'id',x.id,'barbeiro_id',x.barbeiro_id,'barbeiro',coalesce(br.apelido,br.nome,'Todos'),'data',x.data,
     'inicio',to_char(x.inicio,'HH24:MI'),'fim',to_char(x.fim,'HH24:MI'),'motivo',x.motivo,
     'recorrente', x.recorrencia_id is not null,
     'serie_fim', case when x.recorrencia_id is not null then
                    (select max(y.data) from ag_bloqueios y where y.recorrencia_id = x.recorrencia_id) end)
     order by x.data, x.inicio), '[]'::jsonb))
    from ag_bloqueios x left join ag_barbeiros br on br.id = x.barbeiro_id
   where x.barbearia_id = b
     and x.data >= coalesce(nullif(d->>'de','')::date, ag_hoje())
     and x.data <= coalesce(nullif(d->>'ate','')::date, ag_hoje() + 90) $$;

-- nomes dos tipos de mensagem: mais a cobrança de comanda a receber (base: 020_area_cliente.sql)
create or replace function ag_wa_nome_tipo(p text) returns text
language sql immutable set search_path = public as $$
  select case p
    when 'confirmacao' then 'Confirmação' when 'lembrete_vespera' then 'Lembrete na véspera'
    when 'lembrete_dia' then 'Lembrete' when 'lembrete_extra' then 'Lembrete extra' when 'remarcado' then 'Horário mudou'
    when 'cancelado' then 'Horário desmarcado' when 'cancelado_serie' then 'Horários fixos desmarcados'
    when 'cobranca_antes' then 'Cobrança: antes de vencer' when 'cobranca_dia' then 'Cobrança: no dia'
    when 'cobranca_atraso' then 'Cobrança: atrasada'
    when 'resp_confirmou' then 'Resposta ao 1 (confirmou)' when 'resp_remarcar' then 'Resposta ao 2 (remarcar)'
    when 'resp_cancelou' then 'Resposta ao 3 (desmarcado sozinho)' when 'resp_cancelar' then 'Resposta ao 3 (equipe avisada)'
    when 'resp_sair' then 'Resposta ao SAIR' when 'resp_voltar' then 'Resposta ao VOLTAR'
    when 'resposta' then 'Resposta automática' when 'teste' then 'Teste'
    when 'codigo' then 'Código de acesso (Meus horários)'
    when 'cobranca_comanda' then 'Cobrança de comanda' else p end $$;

-- painel: salvar configurações. Igual à 024, mais: crédito do cliente, limite do clube por pessoa
-- ou por plano e o Pix das comandas a receber (base: 024_profissionais.sql)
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
    instagram = case when d ? 'instagram' then ag_instagram_ok(v_ig) else instagram end,
    whatsapp = case when d ? 'whatsapp' then ag_whatsapp_ok(v_wa) else whatsapp end,
    desconto_clube_atraso = coalesce((d->>'desconto_clube_atraso')::boolean, desconto_clube_atraso),
    credito_ativo = coalesce((d->>'credito_ativo')::boolean, credito_ativo),
    credito_dias = coalesce(ag_int(d->>'credito_dias'), credito_dias),
    clube_limite_por = coalesce(nullif(d->>'clube_limite_por', ''), clube_limite_por),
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

-- painel: ações novas. Igual à 024, mais as da 025 (base: 024_profissionais.sql)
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
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

-- painel: quem pode usar as ações novas. Igual à 024, mais as da 025
-- (cada regra nova responde true ou false, nunca nulo) (base: 024_profissionais.sql)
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
  return false;
end; $$;

-- painel: o que cada pessoa da equipe vê. Igual à 019, mais: na agenda do dia, as vagas a mais
-- só do próprio profissional (para quem não vê a agenda de todos) (base: 019_pagamentos.sql)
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
      r := jsonb_set(r, '{vagas}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'vagas') with ordinality t(e, o)
              where e->>'barbeiro_id' = v_barb::text), '[]'::jsonb));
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

-- painel: entrada. Igual à 021, só que a permissão nula conta como "não pode" (base: 021_push.sql)
create or replace function ag_adm(p_barbearia uuid, p_pin text, p_acao text, p_dados jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb := coalesce(p_dados, '{}'::jsonb); u jsonb;
begin
  u := ag_eu(p_barbearia, p_pin);
  if u is null then return jsonb_build_object('ok', false, 'motivo', 'senha'); end if;
  -- os avisos sabem que veio do painel e de qual aparelho (pra não avisar quem fez)
  perform set_config('ag.origem', 'painel', true);
  perform set_config('ag.disp', coalesce(left(d->>'_disp', 64), ''), true);
  -- quem está usando (as ações que dependem da pessoa, como os aparelhos do celular, leem daqui)
  perform set_config('ag.eu', u::text, true);
  begin
    if p_acao = 'sair' then
      if u->>'papel' = 'equipe' then delete from ag_sessoes where id = (u->>'sessao')::bigint; end if;
      return jsonb_build_object('ok', true);
    elsif p_acao = 'minha_senha' then
      return ag_x_minha_senha(p_barbearia, u, d);
    end if;
    if u->>'papel' <> 'dono' and not coalesce(ag_adm_permite(p_barbearia, u, p_acao, d), false) then
      return jsonb_build_object('ok', false, 'motivo', 'permissao');
    end if;
    -- sem o relatório da casa, o valor do clube digitado não vale (é o dono quem lança)
    if u->>'papel' <> 'dono' and p_acao = 'relatorio' and not ag_pode(u, 'relatorios') then
      d := d - 'clube_recebido';
    end if;
    return ag_adm_filtrar(p_barbearia, u, p_acao, d, ag_adm_exec(p_barbearia, p_acao, d));
  exception
    when unique_violation then
      return jsonb_build_object('ok', false, 'motivo', 'ocupado');
    when others then
      if sqlerrm like 'motivo:%' then return jsonb_build_object('ok', false, 'motivo', substr(sqlerrm, 8)); end if;
      return jsonb_build_object('ok', false, 'motivo', 'erro', 'detalhe', sqlerrm);
  end;
end; $$;

-- ---------------------------------------------------------------- permissões
-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public: tira de todas as novas.
-- Só ag_horarios_site é do site (security definer, como ag_horarios_livres).
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as f
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public'
              and p.proname = any(array[
                'ag_titular', 'ag_chaves_plano', 'ag_chaves_limite', 'ag_assin_nome', 'ag_assin_fones_limpa',
                'ag_janelas', 'ag_fora', 'ag_datas_serie', 'ag_pix_chave_ok',
                'ag_cred_info', 'ag_cred_gerar', 'ag_cred_aplicar', 'ag_cred_usar', 'ag_cred_voltar',
                'ag_cred_ag_antes', 'ag_cred_ag_depois', 'ag_cred_pag',
                'ag_x_wa_ag_cancelar', 'ag_x_assinante_fones_salvar', 'ag_x_vagas', 'ag_x_vaga_salvar',
                'ag_x_vaga_apagar', 'ag_x_creditos', 'ag_x_credito_reembolsar', 'ag_x_credito_anular',
                'ag_x_receber_lista', 'ag_x_receber_baixa', 'ag_x_receber_enviar',
                'ag_horarios_site'])
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
  end loop;
end $$;
grant execute on function ag_horarios_site(uuid, uuid, date, int, boolean) to anon, authenticated;
