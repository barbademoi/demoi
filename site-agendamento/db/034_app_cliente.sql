-- ============================================================================
-- 034: APP DO CLIENTE (NOTIFICAÇÕES NO CELULAR DO CLIENTE E AVISOS DO DONO)
--
-- O site vira um app que o cliente instala na tela do celular (manifest e service worker no site) e,
-- se quiser, liga as notificações. Isto aqui é a parte do banco:
-- 1) ag_app_config: o dono liga e desliga (Desligado / Só números de teste / Todos os clientes) e
--    escolhe quais avisos saem: lembrete antes do horário (o mesmo tempo do WhatsApp), lembrete na
--    véspera, horário marcado/remarcado/desmarcado pela barbearia, vaga que abriu (fila de espera) e
--    mensalidade do clube. Começa DESLIGADO: nada sai até o dono ligar no painel.
-- 2) ag_app_inscricoes: os celulares dos clientes. Só liga quem provou que o número é dele (entrou em
--    "Meus horários" com o código do WhatsApp ou pelo link): o número vem do login, nunca do que foi
--    digitado. Promoções só para quem aceitou (separado dos avisos do horário), com a data do aceite.
-- 3) ag_app_fila: o que vai sair. Cada aviso é conferido de novo na hora de sair (horário ainda é o
--    mesmo, ainda está desmarcado, o site ainda oferece a vaga, a mensalidade ainda está em aberto) e o que
--    o dono ou o cliente desligou depois (o app, um tipo de aviso, um número de teste) não sai mais.
--    A função ag-push manda (ag_app_lote / ag_app_resultado, com a mesma chave das notificações da
--    equipe). Tudo separado das notificações da equipe: nada da equipe chega no cliente.
-- 4) ag_app_avisos: aviso que o dono manda para os clientes (Aviso: todos com notificações;
--    Promoção: só quem aceitou), para todos, só clube ou só avulsos, das 8h às 21h, com limite por dia.
-- 5) Relógio 'ag-app-tick' (1 por minuto): lembretes e mensalidade, e acorda a função quando há fila.
-- 6) "Sair deste aparelho" (Meus horários) também desliga as notificações que esse login ligou.
-- Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- tabelas
create table if not exists ag_app_config(
  barbearia_id       uuid primary key,
  modo               text    not null default 'desligado',   -- desligado | teste | todos
  teste_telefones    text[]  not null default '{}',          -- só dígitos
  convite_instalar   boolean not null default true,          -- o site convida a instalar o app
  lembrete_min       int     not null default 120,           -- minutos antes do horário (0 = não manda)
  vespera            boolean not null default false,
  vespera_hora       time    not null default '19:00',
  avisar_marcado     boolean not null default true,          -- marcado pela barbearia
  avisar_remarcado   boolean not null default true,
  avisar_cancelado   boolean not null default true,
  avisar_fila        boolean not null default true,          -- abriu vaga para quem está na fila
  avisar_mensalidade boolean not null default true,
  mens_antes         int     not null default 3,             -- dias antes do vencimento (0 = não)
  mens_no_dia        boolean not null default true,
  mens_depois        int     not null default 3,             -- dias depois do vencimento (0 = não)
  mens_hora          time    not null default '10:00',
  mens_rodou         date,
  aviso_limite_dia   int     not null default 2,             -- avisos do dono por dia
  atualizado_em      timestamptz not null default now()
);
do $$
begin
  if not exists(select 1 from pg_constraint where conname = 'ag_app_config_modo_ck') then
    alter table ag_app_config add constraint ag_app_config_modo_ck check (modo in ('desligado','teste','todos'));
  end if;
  if not exists(select 1 from pg_constraint where conname = 'ag_app_config_num_ck') then
    alter table ag_app_config add constraint ag_app_config_num_ck check (
      lembrete_min between 0 and 10080 and mens_antes between 0 and 10 and mens_depois between 0 and 30
      and aviso_limite_dia between 1 and 10);
  end if;
end $$;
insert into ag_app_config(barbearia_id) select barbearia_id from ag_config on conflict (barbearia_id) do nothing;

create table if not exists ag_app_inscricoes(
  id            bigint generated always as identity primary key,
  barbearia_id  uuid not null,
  chave         text not null,                                -- DDD + 8 últimos (do login, nunca digitado)
  sessao_id     bigint references ag_cli_sessoes(id) on delete set null,
  endpoint      text not null,
  p256dh        text not null,
  auth          text not null,
  aparelho      text,
  avisos        boolean not null default true,                -- lembretes e mudanças do horário
  promo         boolean not null default false,               -- promoções e novidades (aceite)
  promo_em      timestamptz,                                  -- quando aceitou
  ativo         boolean not null default true,
  falhas        int not null default 0,
  ultimo_ok     timestamptz,
  ultimo_erro   text,
  visto_em      timestamptz not null default now(),           -- última vez que o site abriu nesse celular
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists ag_app_insc_endpoint on ag_app_inscricoes(endpoint);
create index if not exists ag_app_insc_chave on ag_app_inscricoes(barbearia_id, chave) where ativo;
create index if not exists ag_app_insc_sessao on ag_app_inscricoes(sessao_id) where sessao_id is not null;

create table if not exists ag_app_avisos(
  id           bigint generated always as identity primary key,
  barbearia_id uuid not null,
  tipo         text not null,                 -- aviso | promo
  publico      text not null,                 -- todos | clube | avulsos
  so_teste     boolean not null default false,
  titulo       text not null,
  texto        text not null,
  url          text not null default '/',
  aparelhos    int not null default 0,
  clientes     int not null default 0,
  enviados     int not null default 0,      -- quantos chegaram (fica mesmo depois que a fila é limpa)
  falhas       int not null default 0,      -- quantos não chegaram
  criado_por   text,
  criado_em    timestamptz not null default now()
);
alter table ag_app_avisos add column if not exists enviados int not null default 0;
alter table ag_app_avisos add column if not exists falhas int not null default 0;
create index if not exists ag_app_avisos_b on ag_app_avisos(barbearia_id, criado_em desc);

create table if not exists ag_app_fila(
  id            bigint generated always as identity primary key,
  barbearia_id  uuid not null,
  inscricao_id  bigint not null references ag_app_inscricoes(id) on delete cascade,
  chave         text not null,   -- o cliente para quem o aviso foi feito (o celular pode passar para outro número)
  tipo          text not null,   -- lembrete | vespera | marcado | remarcado | cancelado | reativado | fila
                                 -- | mens_antes | mens_dia | mens_atraso | aviso | promo | boas_vindas
  ref_id        uuid,            -- agendamento ou pedido da fila
  ref_txt       text,            -- o que o aviso diz (conferido de novo na hora de sair)
  antes         text,            -- horário mudou: o horário que o cliente conhece (como ag_app_ref)
  unico         text,            -- o mesmo aviso não sai duas vezes no mesmo celular
  aviso_id      bigint references ag_app_avisos(id) on delete set null,
  titulo        text not null,
  texto         text not null,
  url           text not null default '/',
  tag           text,
  status        text not null default 'pendente',   -- pendente | enviando | enviado | falhou | expirado | anulado
  tentativas    int not null default 0,
  enviar_em     timestamptz not null default now(),
  validade      timestamptz,
  pego_em       timestamptz,
  http          int,
  erro          text,
  criado_em     timestamptz not null default now(),
  enviado_em    timestamptz
);
alter table ag_app_fila add column if not exists antes text;
alter table ag_app_fila add column if not exists chave text;
create unique index if not exists ag_app_fila_unico on ag_app_fila(inscricao_id, unico) where unico is not null;
create index if not exists ag_app_fila_pend  on ag_app_fila(enviar_em) where status = 'pendente';
create index if not exists ag_app_fila_ref   on ag_app_fila(ref_id) where ref_id is not null;
create index if not exists ag_app_fila_aviso on ag_app_fila(aviso_id) where aviso_id is not null;
create index if not exists ag_app_fila_criado on ag_app_fila(criado_em);

-- celular novo para um número (um endereço novo, ou um celular que era de outro número): o limite de celulares
-- novos por número e por hora conta aqui. A troca de número no mesmo celular não muda nem leva junto o que já contou.
create table if not exists ag_app_novos(
  id           bigint generated always as identity primary key,
  barbearia_id uuid not null,
  chave        text not null,
  em           timestamptz not null default now()
);
create index if not exists ag_app_novos_chave on ag_app_novos(barbearia_id, chave, em);

alter table ag_app_config enable row level security;
alter table ag_app_inscricoes enable row level security;
alter table ag_app_novos enable row level security;
alter table ag_app_avisos enable row level security;
alter table ag_app_fila enable row level security;
revoke all on ag_app_config, ag_app_inscricoes, ag_app_avisos, ag_app_fila, ag_app_novos from public, anon, authenticated;

-- ---------------------------------------------------------------- ajudantes
create or replace function ag_app_casa(p_b uuid) returns text
language sql stable set search_path = public as $$
  select coalesce((select nullif(btrim(barbearia_nome), '') from ag_config where barbearia_id = p_b), 'barbearia') $$;

-- "sex, 20/12 às 14:30" (com p_rel: "hoje às 14:30", "amanhã às 08:30")
create or replace function ag_app_quando(p_d date, p_t time, p_rel boolean default false) returns text
language sql stable set search_path = public as $$
  select case when p_rel and p_d = ag_hoje() then 'hoje'
              when p_rel and p_d = ag_hoje() + 1 then 'amanhã'
              else (array['dom','seg','ter','qua','qui','sex','sáb'])[extract(dow from p_d)::int + 1] || ', ' || to_char(p_d, 'DD/MM') end
         || ' às ' || to_char(p_t, 'HH24:MI') $$;

create or replace function ag_app_semana(p_d date) returns text
language sql immutable set search_path = public as $$
  select (array['domingo','segunda','terça','quarta','quinta','sexta','sábado'])[extract(dow from p_d)::int + 1] $$;

-- o horário como o aviso diz (para conferir na hora de sair)
create or replace function ag_app_ref(a ag_agendamentos) returns text
language sql immutable set search_path = public as $$
  select a.data::text || ' ' || to_char(a.inicio, 'HH24:MI') || ' ' || coalesce(a.barbeiro_id::text, '') $$;

-- horário (de Brasília) em que dá para mandar aviso que não é do horário marcado: das 8h às 21h
create or replace function ag_app_janela(p timestamptz) returns timestamptz
language sql stable set search_path = public as $$
  select case
    when (p at time zone 'America/Sao_Paulo')::time < time '08:00'
      then ((p at time zone 'America/Sao_Paulo')::date + time '08:00') at time zone 'America/Sao_Paulo'
    when (p at time zone 'America/Sao_Paulo')::time >= time '21:00'
      then (((p at time zone 'America/Sao_Paulo')::date + 1) + time '08:00') at time zone 'America/Sao_Paulo'
    else p end $$;

-- esse número recebe agora? (Todos, ou Só números de teste com o número na lista)
create or replace function ag_app_libera(p_b uuid, p_chave text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select case c.modo
                            when 'todos' then true
                            when 'teste' then exists(select 1 from unnest(c.teste_telefones) t where ag_chave(t) = p_chave)
                            else false end
                     from ag_app_config c where c.barbearia_id = p_b), false) $$;

-- membro do clube (o mesmo que o site reconhece: ativo ou inadimplente, pelo titular do plano)
create or replace function ag_app_membro(p_b uuid, p_chave text) returns boolean
language sql stable set search_path = public as $$
  select exists(select 1 from ag_assinantes s
                 where s.barbearia_id = p_b and s.telefone_chave = ag_titular(p_b, p_chave)
                   and s.status in ('ativo','inadimplente') and not s.excluido) $$;

-- este celular ainda recebe este tipo de aviso? (o dono não desligou o app nem esse aviso, o número ainda
-- está liberado e o cliente não desligou esse tipo neste celular). Conferido de novo na hora de sair.
create or replace function ag_app_quer(c ag_app_config, i ag_app_inscricoes, p_tipo text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    c.barbearia_id is not null and i.id is not null and i.ativo and i.barbearia_id = c.barbearia_id
    and case c.modo when 'todos' then true
                    when 'teste' then exists(select 1 from unnest(c.teste_telefones) t where ag_chave(t) = i.chave)
                    else false end
    and case when p_tipo = 'promo' then i.promo
             when p_tipo = 'boas_vindas' then true
             else i.avisos end
    and case p_tipo
          when 'marcado'     then c.avisar_marcado
          when 'remarcado'   then c.avisar_remarcado
          when 'cancelado'   then c.avisar_cancelado
          when 'reativado'   then c.avisar_cancelado
          when 'fila'        then c.avisar_fila
          when 'lembrete'    then c.lembrete_min > 0
          when 'vespera'     then c.vespera
          when 'mens_antes'  then c.avisar_mensalidade and c.mens_antes > 0
          when 'mens_dia'    then c.avisar_mensalidade and c.mens_no_dia
          when 'mens_atraso' then c.avisar_mensalidade and c.mens_depois > 0
          else true end, false) $$;

-- o que está na fila e não deve mais sair: anula na hora (o painel e o celular mudaram, ou o celular passou para
-- outro número: o aviso do número de antes não sai para o novo, nem numa nova tentativa). Devolve quantos.
create or replace function ag_app_anular_desligados(p_b uuid default null, p_insc bigint default null) returns int
language plpgsql security definer set search_path = public as $$
declare k int;
begin
  -- celular que saiu do ar (ou foi trocado por um mais novo) fica para o lote: lá vira "expirado" e conta como falha
  update ag_app_fila f set status = 'anulado',
         erro = case when f.chave is distinct from i.chave then 'outro número' else 'desligado' end
    from ag_app_inscricoes i left join ag_app_config c on c.barbearia_id = i.barbearia_id
   where i.id = f.inscricao_id and f.status = 'pendente' and i.ativo
     and (p_b is null or f.barbearia_id = p_b) and (p_insc is null or f.inscricao_id = p_insc)
     and (i.barbearia_id <> f.barbearia_id or f.chave is distinct from i.chave or not ag_app_quer(c, i, f.tipo));
  get diagnostics k = row_count;
  return k;
end; $$;

-- a hora do lembrete antes do horário (de Brasília, sem fuso). Não sai de madrugada: se cair entre 21h e
-- 8h, sai às 8h (se ainda faltar pelo menos 30 minutos para o horário) ou, se não der, às 20h da véspera.
create or replace function ag_app_hora_lembrete(p_ini timestamp, p_min int) returns timestamp
language sql immutable set search_path = public as $$
  select case
    when p_ini is null or coalesce(p_min, 0) <= 0 then null
    when (p_ini - make_interval(mins => p_min))::time >= time '08:00'
         and (p_ini - make_interval(mins => p_min))::time < time '21:00' then p_ini - make_interval(mins => p_min)
    when p_ini - (((p_ini - make_interval(mins => p_min))::date
                   + case when (p_ini - make_interval(mins => p_min))::time < time '08:00' then 0 else 1 end)
                  + time '08:00') >= interval '30 minutes'
      then ((p_ini - make_interval(mins => p_min))::date
            + case when (p_ini - make_interval(mins => p_min))::time < time '08:00' then 0 else 1 end) + time '08:00'
    else ((p_ini - make_interval(mins => p_min))::date
          + case when (p_ini - make_interval(mins => p_min))::time < time '08:00' then -1 else 0 end) + time '20:00'
  end $$;

-- põe um aviso na fila de cada celular do cliente (que recebe esse tipo); devolve quantos.
-- O mesmo "unico" não entra duas vezes no mesmo celular (volta para a fila só se tinha sido anulado).
-- (a versão sem p_antes, de um rascunho desta migração, sai para não ficarem duas)
drop function if exists ag_app_por(uuid, text, text, uuid, text, text, text, text, text, text, timestamptz, timestamptz, boolean, bigint);
create or replace function ag_app_por(p_b uuid, p_chave text, p_tipo text, p_ref uuid, p_ref_txt text, p_unico text,
                                      p_titulo text, p_texto text, p_url text, p_tag text,
                                      p_enviar_em timestamptz, p_validade timestamptz,
                                      p_promo boolean default false, p_aviso bigint default null,
                                      p_antes text default null) returns int
language plpgsql security definer set search_path = public as $$
declare k int;
begin
  if p_chave is null or not ag_app_libera(p_b, p_chave) then return 0; end if;
  if p_validade is not null and p_validade <= now() then return 0; end if;
  insert into ag_app_fila(barbearia_id, inscricao_id, chave, tipo, ref_id, ref_txt, antes, unico, aviso_id, titulo, texto,
                          url, tag, enviar_em, validade)
  select p_b, i.id, i.chave, p_tipo, p_ref, p_ref_txt, p_antes, p_unico, p_aviso, left(p_titulo, 120), left(p_texto, 600),
         left(coalesce(nullif(p_url, ''), '/'), 300), left(p_tag, 64), coalesce(p_enviar_em, now()), p_validade
    from ag_app_inscricoes i
   where i.barbearia_id = p_b and i.chave = p_chave and i.ativo
     and case when p_promo then i.promo else i.avisos end
  on conflict (inscricao_id, unico) where unico is not null
  do update set status = 'pendente', chave = excluded.chave, ref_txt = excluded.ref_txt, antes = excluded.antes,
                titulo = excluded.titulo,
                texto = excluded.texto, url = excluded.url, tag = excluded.tag, enviar_em = excluded.enviar_em,
                validade = excluded.validade,
                tentativas = 0, http = null, erro = null, pego_em = null, enviado_em = null, criado_em = now()
     where ag_app_fila.status = 'anulado';
  get diagnostics k = row_count;
  if k > 0 and coalesce(p_enviar_em, now()) <= now() + interval '30 seconds' then perform ag_push_acordar(); end if;
  return k;
end; $$;

-- tem celular desse cliente recebendo os avisos do horário?
create or replace function ag_app_tem(p_b uuid, p_chave text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from ag_app_inscricoes i
                 where i.barbearia_id = p_b and i.chave = p_chave and i.ativo and i.avisos) $$;

-- ---------------------------------------------------------------- vaga que abriu: avisa quem está na fila
-- (vale para horário desmarcado, remarcado para outro horário e bloqueio apagado). Só avisa se o horário dá
-- mesmo para marcar pelo site: profissional que aparece no site, o primeiro horário que o site oferece dentro da
-- vaga, com o serviço que o cliente pediu (a duração desse profissional; sem serviço, ou com um serviço que o site
-- não mostra mais, a do menor serviço que dá para marcar com ele pelo site) e a agenda que ele vê (avulso ou
-- clube). Sai 2 minutos depois (dá para desfazer), só das 8h às 21h e só até a hora em que ainda dá para marcar
-- pelo site; na hora de sair, confere se o site ainda oferece esse horário. No máximo 3 avisos de vaga por pedido
-- da fila por dia. Pedido para "qualquer dia" vale só pelo tempo em que dá para marcar pelo site.
create or replace function ag_app_vaga(p_b uuid, p_barb uuid, p_data date, p_ini time, p_fim time) returns int
language plpgsql security definer set search_path = public as $$
declare c ag_app_config; g ag_config; e record; v_val timestamptz; v_quando timestamptz; n int := 0; v_barb text;
        v_dur int; v_av boolean; v_hora text; v_menor int; v_serv uuid;
begin
  select * into c from ag_app_config where barbearia_id = p_b;
  if c.barbearia_id is null or c.modo = 'desligado' or not c.avisar_fila then return 0; end if;
  if p_barb is null or p_data is null or p_ini is null or p_fim is null or p_data < ag_hoje() then return 0; end if;
  -- profissional que o site não mostra: o cliente não acharia ele para marcar
  if not exists(select 1 from ag_barbeiros where id = p_barb and barbearia_id = p_b and ativo and site) then return 0; end if;
  -- o menor serviço que dá para marcar com ele pelo site (sem os adicionais): a duração para quem não pediu serviço
  select min(x.d) into v_menor from (select ag_dur(p_barb, s.id) as d from ag_servicos s
                                      where s.barbearia_id = p_b and s.ativo and s.site and not s.is_adicional
                                        and coalesce(ag_faz(p_barb, s.id), true)) x
   where x.d > 0;
  if v_menor is null then return 0; end if;
  select * into g from ag_config where barbearia_id = p_b;
  v_quando := ag_app_janela(now() + interval '2 minutes');
  v_barb := ag_n_barb(p_barb);
  for e in select f.id, f.cliente_chave, f.servico_id, f.hora_de, f.hora_ate, s.is_clube,
                  coalesce(s.ativo and s.site and not s.is_adicional, false) as serv_ativo
             from ag_fila_espera f left join ag_servicos s on s.id = f.servico_id and s.barbearia_id = f.barbearia_id
            where f.barbearia_id = p_b and f.status = 'aguardando' and f.cliente_chave is not null
              and (f.data = p_data
                   or (f.data is null and f.criado_em > now() - make_interval(days => greatest(coalesce(g.dias_a_frente, 30), 1))))
              and (f.barbeiro_id is null or f.barbeiro_id = p_barb)
              and (f.hora_de is null or p_fim > f.hora_de)
              and (f.hora_ate is null or p_ini <= f.hora_ate)
              and ag_app_tem(p_b, f.cliente_chave)
              and (select count(distinct q.unico) from ag_app_fila q
                    where q.tipo = 'fila' and q.ref_id = f.id and q.status <> 'anulado'
                      and q.criado_em > now() - interval '1 day') < 3
  loop
    -- o serviço que ele pediu (se o site ainda mostra e este profissional faz); a agenda do site que ele vê
    if e.servico_id is not null and e.serv_ativo then
      continue when not coalesce(ag_faz(p_barb, e.servico_id), true);
      v_serv := e.servico_id;
      v_dur := greatest(coalesce(nullif(ag_dur(p_barb, e.servico_id), 0), v_menor), 5);
      v_av := not coalesce(e.is_clube, false);
    else
      v_serv := null;
      v_dur := greatest(v_menor, 5);
      v_av := not ag_app_membro(p_b, e.cliente_chave);
    end if;
    select min(h) into v_hora from ag_horarios_site(p_b, p_barb, p_data, v_dur, v_av) h
     where h::time >= p_ini and h::time < p_fim
       and (e.hora_de is null or h::time >= e.hora_de) and (e.hora_ate is null or h::time <= e.hora_ate);
    continue when v_hora is null;
    v_val := ((p_data + v_hora::time) - make_interval(mins => coalesce(g.antecedencia_min, 0))) at time zone 'America/Sao_Paulo';
    continue when v_val <= v_quando + interval '5 minutes';
    -- ref_txt: profissional|data|hora|duração|agenda avulsa|serviço (conferido de novo na hora de sair)
    n := n + ag_app_por(p_b, e.cliente_chave, 'fila', e.id,
      p_barb::text || '|' || p_data || '|' || v_hora || '|' || v_dur || '|' || v_av || '|' || coalesce(v_serv::text, ''),
      'fila:' || e.id || ':' || p_data || ':' || p_barb || ':' || v_hora,
      'Abriu um horário!',
      ag_app_quando(p_data, v_hora::time) || coalesce(' com ' || v_barb, '') || '. Toque para agendar antes que alguém pegue.',
      '/?vaga=' || p_data || '&prof=' || p_barb || '&hora=' || v_hora || coalesce('&serv=' || v_serv, ''),
      'fila', v_quando, v_val);
  end loop;
  return n;
end; $$;

-- ---------------------------------------------------------------- gatilhos do horário
-- "Seu horário mudou": Agora é <horário atual>. Antes era <o horário que o cliente conhece> (p_conh, como ag_app_ref).
-- Sai 1 minuto depois (dá para mudar de novo) e o unico leva a transação (cada mudança é um aviso).
create or replace function ag_app_por_mudanca(a ag_agendamentos, p_conh text) returns int
language plpgsql security definer set search_path = public as $$
declare v_kd date := split_part(p_conh, ' ', 1)::date; v_kh time := split_part(p_conh, ' ', 2)::time;
        v_kb uuid := nullif(split_part(p_conh, ' ', 3), '')::uuid; v_antes text;
begin
  v_antes := case
    when v_kd = a.data and v_kb is not distinct from a.barbeiro_id then to_char(v_kh, 'HH24:MI')
    when v_kd = a.data then to_char(v_kh, 'HH24:MI') || coalesce(' com ' || ag_n_barb(v_kb), '')
    else ag_app_quando(v_kd, v_kh)
         || case when v_kb is distinct from a.barbeiro_id then coalesce(' com ' || ag_n_barb(v_kb), '') else '' end end;
  return ag_app_por(a.barbearia_id, a.cliente_chave, 'remarcado', a.id, ag_app_ref(a),
    'remarcado:' || a.id || ':' || txid_current(),
    'Seu horário mudou',
    'Agora é ' || ag_app_quando(a.data, a.inicio) || coalesce(' com ' || ag_n_barb(a.barbeiro_id), '')
      || '. Antes era ' || v_antes || '.',
    '/?horarios=1', 'ag-' || a.id, now() + interval '1 minute',
    (a.data + a.inicio) at time zone 'America/Sao_Paulo', false, null, p_conh);
end; $$;

-- marcado pela barbearia (pelo painel): avisa o cliente. Roda no fim da operação.
create or replace function ag_app_tg_novo() returns trigger
language plpgsql security definer set search_path = public as $$
declare a ag_agendamentos; c ag_app_config; v_dias int; v_sem int;
begin
  begin
    if ag_n_origem() <> 'painel' then return null; end if;          -- quem marcou pelo site já sabe
    select * into c from ag_app_config where barbearia_id = new.barbearia_id;
    if c.barbearia_id is null or c.modo = 'desligado' or not c.avisar_marcado then return null; end if;
    select * into a from ag_agendamentos where id = new.id;
    if a.id is null or a.status <> 'confirmado' or a.imp_mes_id is not null then return null; end if;
    if (a.data + a.inicio) <= ag_agora() + interval '30 minutes' then return null; end if;
    if not ag_app_tem(a.barbearia_id, a.cliente_chave) then return null; end if;
    -- horário que repete: de quantas em quantas semanas (o menor intervalo entre as datas da série)
    if a.recorrencia_id is not null then
      select min(d) into v_dias from (
        select x.data - lag(x.data) over (order by x.data) as d from ag_agendamentos x
         where x.barbearia_id = a.barbearia_id and x.recorrencia_id = a.recorrencia_id and x.status = 'confirmado') s;
      v_sem := case when v_dias > 0 then greatest(round(v_dias / 7.0)::int, 1) end;
    end if;
    perform ag_app_por(a.barbearia_id, a.cliente_chave, 'marcado', a.id, ag_app_ref(a),
      'marcado:' || coalesce(a.recorrencia_id::text, a.id::text),
      'Horário marcado ✓',
      ag_app_quando(a.data, a.inicio) || coalesce(' com ' || ag_n_barb(a.barbeiro_id), '')
        || case when v_sem = 1 then '. Repete toda semana.'
                when v_sem > 1 then '. Repete a cada ' || v_sem || ' semanas.'
                else '.' end,
      '/?horarios=1', 'ag-' || a.id, now(), (a.data + a.inicio) at time zone 'America/Sao_Paulo');
  exception when others then null;    -- o celular do cliente nunca atrapalha a operação
  end;
  return null;
end; $$;

-- desmarcado, voltou (desfazer) ou mudou de dia/hora/profissional. Roda no fim da operação.
-- Cada mudança é um aviso novo (a mesma mudança feita de novo também avisa). O cliente fica sempre com o
-- horário que ele conhece: um aviso de mudança que ainda não saiu é trocado pelo novo, com o "Antes era" do
-- horário que ele conhecia; se o horário voltou para esse, não sai nada.
create or replace function ag_app_tg_upd() returns trigger
language plpgsql security definer set search_path = public as $$
declare a ag_agendamentos; c ag_app_config; v_painel boolean := ag_n_origem() = 'painel'; v_n int := 1;
        v_barb text; v_val timestamptz; v_conh text; v_kd date; v_kh time; v_kb uuid; v_ult text;
begin
  begin
    select * into c from ag_app_config where barbearia_id = new.barbearia_id;
    if c.barbearia_id is null or c.modo = 'desligado' then return null; end if;
    select * into a from ag_agendamentos where id = new.id;
    if a.id is null or a.imp_mes_id is not null then return null; end if;
    v_barb := ag_n_barb(a.barbeiro_id);
    v_val := (a.data + a.inicio) at time zone 'America/Sao_Paulo';
    -- aviso de mudança que ainda não saiu: o cliente ainda conhece o horário de antes dele
    select q.antes into v_conh from ag_app_fila q
     where q.ref_id = a.id and q.tipo = 'remarcado' and q.status = 'pendente' and q.antes is not null
     order by q.id desc limit 1;

    if old.status = 'confirmado' and new.status = 'cancelado' and a.status = 'cancelado' then
      -- a vaga abriu (desmarcado por quem for)
      perform ag_app_vaga(a.barbearia_id, old.barbeiro_id, old.data, old.inicio, old.fim);
      -- o que ainda não saiu deste horário não sai mais
      update ag_app_fila set status = 'anulado', erro = 'desmarcado'
       where ref_id = a.id and tipo in ('remarcado', 'reativado') and status = 'pendente';
      -- o cliente: só quando foi a barbearia (pelo painel); sai 2 minutos depois (dá para desfazer)
      if v_painel and c.avisar_cancelado and (old.data + old.inicio) > ag_agora()
         and ag_app_tem(a.barbearia_id, a.cliente_chave) then
        if a.recorrencia_id is not null and a.cancelado_em is not null then
          select count(*) into v_n from ag_agendamentos x
           where x.barbearia_id = a.barbearia_id and x.recorrencia_id = a.recorrencia_id
             and x.status = 'cancelado' and x.cancelado_em = a.cancelado_em;
        end if;
        if v_n > 1 then
          perform ag_app_por(a.barbearia_id, a.cliente_chave, 'cancelado', a.id, ag_app_ref(a),
            'cancelado:s:' || a.recorrencia_id || ':' || txid_current(),
            'Horários desmarcados',
            'Seus ' || v_n || ' horários de ' || ag_app_semana(a.data) || ' às ' || to_char(a.inicio, 'HH24:MI')
              || coalesce(' com ' || v_barb, '') || ' foram desmarcados. Toque para marcar outro.',
            '/', 'ag-s' || a.recorrencia_id, now() + interval '2 minutes', null);
        else
          v_conh := coalesce(v_conh, ag_app_ref(old));
          v_kd := split_part(v_conh, ' ', 1)::date;
          v_kh := split_part(v_conh, ' ', 2)::time;
          v_kb := nullif(split_part(v_conh, ' ', 3), '')::uuid;
          perform ag_app_por(a.barbearia_id, a.cliente_chave, 'cancelado', a.id, ag_app_ref(a),
            'cancelado:' || a.id || ':' || txid_current(),
            'Horário desmarcado',
            'Seu horário de ' || ag_app_quando(v_kd, v_kh) || coalesce(' com ' || ag_n_barb(v_kb), '')
              || ' foi desmarcado. Toque para marcar outro.',
            '/', 'ag-' || a.id, now() + interval '2 minutes',
            greatest(v_val, (v_kd + v_kh) at time zone 'America/Sao_Paulo'));
        end if;
      end if;

    elsif old.status = 'cancelado' and new.status = 'confirmado' and a.status = 'confirmado' then
      -- desfez: o aviso de desmarcado que ainda não saiu não sai mais
      update ag_app_fila set status = 'anulado', erro = 'desfeito'
       where ref_id = a.id and tipo = 'cancelado' and status = 'pendente';
      -- o último aviso deste horário que chegou (ou está saindo): se foi "desmarcado", avisa que voltou
      select q.tipo into v_ult from ag_app_fila q
       where q.ref_id = a.id and q.tipo in ('cancelado', 'reativado') and q.status in ('enviado', 'enviando', 'pendente')
         and q.criado_em > now() - interval '2 days'
       order by q.id desc limit 1;
      if v_painel and c.avisar_cancelado and (a.data + a.inicio) > ag_agora() and v_ult = 'cancelado' then
        perform ag_app_por(a.barbearia_id, a.cliente_chave, 'reativado', a.id, ag_app_ref(a),
          'reativado:' || a.id || ':' || txid_current(),
          'Horário confirmado de novo',
          'Seu horário de ' || ag_app_quando(a.data, a.inicio) || coalesce(' com ' || v_barb, '') || ' está marcado de novo.',
          '/?horarios=1', 'ag-' || a.id, now(), v_val);
      elsif v_ult is distinct from 'cancelado' then
        -- o horário mudou e foi desmarcado antes do "Seu horário mudou" sair (ele foi anulado): o cliente ainda
        -- conhece o horário de antes da mudança. Se não é o de agora, avisa a mudança de novo.
        select q.antes into v_conh from ag_app_fila q
         where q.ref_id = a.id and q.tipo = 'remarcado' and q.status = 'anulado' and q.erro = 'desmarcado'
           and q.antes is not null and q.criado_em > now() - interval '2 days'
           and q.id > coalesce((select max(z.id) from ag_app_fila z
                                 where z.ref_id = a.id and z.status in ('enviado', 'enviando')
                                   and z.tipo in ('marcado', 'remarcado', 'reativado', 'cancelado')), 0)
         order by q.id desc limit 1;
        if v_conh is not null and v_conh is distinct from ag_app_ref(a)
           and v_painel and c.avisar_remarcado and (a.data + a.inicio) > ag_agora() + interval '10 minutes'
           and ag_app_tem(a.barbearia_id, a.cliente_chave) then
          perform ag_app_por_mudanca(a, v_conh);
        end if;
      end if;

    elsif old.status = 'confirmado' and new.status = 'confirmado' and a.status = 'confirmado'
          and (new.data, new.inicio, new.barbeiro_id) is distinct from (old.data, old.inicio, old.barbeiro_id) then
      -- a vaga antiga abriu
      perform ag_app_vaga(a.barbearia_id, old.barbeiro_id, old.data, old.inicio, old.fim);
      if (a.data, a.inicio, a.barbeiro_id) is not distinct from (new.data, new.inicio, new.barbeiro_id) then
        -- o aviso de mudança que ainda não saiu é trocado por este
        update ag_app_fila set status = 'anulado', erro = 'mudou de novo'
         where ref_id = a.id and tipo = 'remarcado' and status = 'pendente';
        v_conh := coalesce(v_conh, ag_app_ref(old));
        if v_painel and c.avisar_remarcado and (a.data + a.inicio) > ag_agora() + interval '10 minutes'
           and v_conh is distinct from ag_app_ref(a)
           and ag_app_tem(a.barbearia_id, a.cliente_chave) then
          perform ag_app_por_mudanca(a, v_conh);
        end if;
      end if;
    end if;
  exception when others then null;
  end;
  return null;
end; $$;

-- bloqueio apagado: a vaga abriu (só bloqueio de um profissional)
create or replace function ag_app_tg_bloq() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    if old.barbeiro_id is not null then
      perform ag_app_vaga(old.barbearia_id, old.barbeiro_id, old.data, old.inicio, old.fim);
    end if;
  exception when others then null;
  end;
  return null;
end; $$;

drop trigger if exists ag_app_ag_novo on ag_agendamentos;
create constraint trigger ag_app_ag_novo after insert on ag_agendamentos
  deferrable initially deferred for each row execute function ag_app_tg_novo();
drop trigger if exists ag_app_ag_upd on ag_agendamentos;
create constraint trigger ag_app_ag_upd after update of status, data, inicio, barbeiro_id on ag_agendamentos
  deferrable initially deferred for each row execute function ag_app_tg_upd();
drop trigger if exists ag_app_bloq on ag_bloqueios;
create constraint trigger ag_app_bloq after delete on ag_bloqueios
  deferrable initially deferred for each row execute function ag_app_tg_bloq();

-- ---------------------------------------------------------------- na hora de sair: ainda vale?
create or replace function ag_app_vale(f ag_app_fila) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare a ag_agendamentos; v_ch text; v_venc date; v_comp date; v_barb uuid; v_serv uuid;
begin
  if f.tipo in ('lembrete', 'vespera', 'marcado', 'remarcado', 'reativado') then
    select * into a from ag_agendamentos where id = f.ref_id;
    return a.id is not null and a.status = 'confirmado' and ag_app_ref(a) = f.ref_txt and (a.data + a.inicio) > ag_agora();
  elsif f.tipo = 'cancelado' then
    return exists(select 1 from ag_agendamentos where id = f.ref_id and status = 'cancelado');
  elsif f.tipo = 'fila' then
    -- o pedido ainda espera, o profissional (e o serviço do aviso, se tinha) ainda aparece no site e o site ainda
    -- oferece o horário do aviso (profissional|data|hora|duração|avulso|serviço)
    v_barb := split_part(f.ref_txt, '|', 1)::uuid;
    v_serv := nullif(split_part(f.ref_txt, '|', 6), '')::uuid;
    return exists(select 1 from ag_fila_espera e where e.id = f.ref_id and e.status = 'aguardando')
       and exists(select 1 from ag_barbeiros b where b.id = v_barb and b.barbearia_id = f.barbearia_id and b.ativo and b.site)
       and (v_serv is null
            or exists(select 1 from ag_servicos s where s.id = v_serv and s.barbearia_id = f.barbearia_id
                         and s.ativo and s.site and not s.is_adicional and coalesce(ag_faz(v_barb, v_serv), true)))
       and exists(select 1 from ag_horarios_site(f.barbearia_id, v_barb,
                                                 split_part(f.ref_txt, '|', 2)::date, split_part(f.ref_txt, '|', 4)::int,
                                                 split_part(f.ref_txt, '|', 5)::boolean) h
                   where h = split_part(f.ref_txt, '|', 3));
  elsif f.tipo in ('mens_antes', 'mens_dia', 'mens_atraso') then
    v_ch := split_part(f.ref_txt, '|', 1);
    v_venc := split_part(f.ref_txt, '|', 2)::date;
    v_comp := nullif(split_part(f.ref_txt, '|', 3), '')::date;
    return exists(select 1 from ag_cob_ciclos(f.barbearia_id, v_venc, v_venc, v_ch) x
                   where x.tipo = 'mensalidade' and x.vencimento = v_venc and x.cobranca = 'manual'
                     and x.status in ('aberta', 'vencida') and x.competencia is not distinct from v_comp);
  end if;
  return true;
exception when others then return false;
end; $$;

-- ---------------------------------------------------------------- relógio (pg_cron, 1 por minuto)
create or replace function ag_app_tick() returns jsonb
language plpgsql security definer set search_path = public as $$
declare c ag_app_config; a ag_agendamentos; r record; v_agora timestamp := ag_agora(); v_hoje date := ag_hoje();
        n_l int := 0; n_v int := 0; n_m int := 0; v_tipo text; v_tit text; v_txt text; v_casa text;
        v_lem timestamp; v_acordou boolean := false;
begin
  delete from ag_app_fila where criado_em < now() - interval '15 days';
  delete from ag_app_inscricoes where not ativo and atualizado_em < now() - interval '60 days';
  delete from ag_app_novos where em < now() - interval '1 day';
  for c in select * from ag_app_config where modo <> 'desligado' loop
    v_casa := ag_app_casa(c.barbearia_id);
    -- cada parte por conta própria: um erro numa não para as outras (nem os próximos minutos)
    -- lembrete antes do horário: na hora (até 30 minutos de atraso), nunca de madrugada (ag_app_hora_lembrete).
    -- Como no WhatsApp, só para quem marcou pelo menos 1 hora antes da hora do lembrete (quem marcou em cima da
    -- hora acabou de ver a confirmação).
    begin
    if c.lembrete_min > 0 then
      for a in select x.* from ag_agendamentos x
                cross join lateral (select ag_app_hora_lembrete(x.data + x.inicio, c.lembrete_min) as t) h
                where x.barbearia_id = c.barbearia_id and x.status = 'confirmado' and x.imp_mes_id is null
                  and x.data between v_hoje and v_hoje + 8
                  and h.t <= v_agora
                  and h.t > v_agora - interval '30 minutes'
                  and (x.data + x.inicio) > v_agora + interval '10 minutes'
                  and x.criado_em + interval '1 hour' <= h.t at time zone 'America/Sao_Paulo'
                  and ag_app_tem(x.barbearia_id, x.cliente_chave)
      loop
        n_l := n_l + ag_app_por(a.barbearia_id, a.cliente_chave, 'lembrete', a.id, ag_app_ref(a),
          'lembrete:' || a.id || ':' || ag_app_ref(a),
          'Seu horário é ' || ag_app_quando(a.data, a.inicio, true),
          coalesce('Com ' || ag_n_barb(a.barbeiro_id) || ' na ', 'Na ') || v_casa || '. Toque para ver ou remarcar.',
          '/?horarios=1', 'ag-' || a.id, now(), (a.data + a.inicio) at time zone 'America/Sao_Paulo');
      end loop;
    end if;
    exception when others then raise warning 'ag_app_tick lembrete: %', sqlerrm;
    end;
    -- lembrete na véspera, na hora escolhida (como no WhatsApp: para quem marcou pelo menos 2 horas antes,
    -- e não sai se o lembrete do dia cair a menos de 30 minutos dele)
    begin
    if c.vespera and v_agora::time >= c.vespera_hora and v_agora::time < c.vespera_hora + interval '30 minutes' then
      for a in select x.* from ag_agendamentos x
                where x.barbearia_id = c.barbearia_id and x.status = 'confirmado' and x.imp_mes_id is null
                  and x.data = v_hoje + 1
                  and x.criado_em + interval '2 hours' <= (v_hoje + c.vespera_hora) at time zone 'America/Sao_Paulo'
                  and (c.lembrete_min = 0
                       or abs(extract(epoch from ag_app_hora_lembrete(x.data + x.inicio, c.lembrete_min)
                                                 - (v_hoje + c.vespera_hora))) >= 1800)
                  and ag_app_tem(x.barbearia_id, x.cliente_chave)
      loop
        n_v := n_v + ag_app_por(a.barbearia_id, a.cliente_chave, 'vespera', a.id, ag_app_ref(a),
          'vespera:' || a.id || ':' || ag_app_ref(a),
          'Lembrete: amanhã às ' || to_char(a.inicio, 'HH24:MI'),
          coalesce('Com ' || ag_n_barb(a.barbeiro_id) || ' na ', 'Na ') || v_casa || '. Toque para ver ou remarcar.',
          '/?horarios=1', 'ag-' || a.id, now(), (a.data + a.inicio) at time zone 'America/Sao_Paulo');
      end loop;
    end if;
    exception when others then raise warning 'ag_app_tick vespera: %', sqlerrm;
    end;
    -- mensalidade do clube (uma vez por dia, na hora escolhida, e só até as 21h): as mesmas regras do WhatsApp
    begin
    if c.avisar_mensalidade and c.mens_rodou is distinct from v_hoje and v_agora::time >= c.mens_hora
       and v_agora::time < time '21:00' then
      update ag_app_config set mens_rodou = v_hoje where barbearia_id = c.barbearia_id;
      for r in select x.* from ag_cob_ciclos(c.barbearia_id, v_hoje - greatest(c.mens_depois, 0), v_hoje + greatest(c.mens_antes, 0)) x
                where x.tipo = 'mensalidade' and x.cobranca = 'manual' and x.status in ('aberta', 'vencida')
                  and x.assinante_status in ('ativo', 'inadimplente')
                  -- quem veio da lista do Agenda Serviço não recebe cobrança enquanto ele ainda cobra (como no WhatsApp)
                  and (coalesce((select g.importados_online from ag_pag_config g where g.barbearia_id = c.barbearia_id), false)
                       or not exists(select 1 from ag_assinantes s where s.barbearia_id = c.barbearia_id
                                      and s.telefone_chave = x.chave and not s.excluido and s.imp_lote is not null))
                  and ag_app_tem(c.barbearia_id, x.chave)
      loop
        v_tipo := case when c.mens_antes > 0 and r.vencimento = v_hoje + c.mens_antes then 'mens_antes'
                       when c.mens_no_dia and r.vencimento = v_hoje then 'mens_dia'
                       when c.mens_depois > 0 and r.vencimento = v_hoje - c.mens_depois then 'mens_atraso' end;
        continue when v_tipo is null;
        v_tit := case v_tipo
                   when 'mens_antes' then case when c.mens_antes = 1 then 'Sua mensalidade vence amanhã'
                                               else 'Sua mensalidade vence em ' || c.mens_antes || ' dias' end
                   when 'mens_dia' then 'Sua mensalidade vence hoje'
                   else 'Mensalidade em aberto' end;
        v_txt := case when v_tipo = 'mens_atraso'
                        then 'Sua mensalidade de ' || ag_wa_brl(r.valor) || ' venceu dia ' || to_char(r.vencimento, 'DD/MM') || '.'
                        else 'Plano ' || coalesce(r.plano, 'do clube') || ' · ' || ag_wa_brl(r.valor)
                             || ' · vence dia ' || to_char(r.vencimento, 'DD/MM') || '.' end
              || case when ag_pag_clube_on(c.barbearia_id, r.chave) then ' Toque para pagar.'
                      else ' Você pode pagar na barbearia.' end;
        n_m := n_m + ag_app_por(c.barbearia_id, r.chave, v_tipo, null,
          r.chave || '|' || r.vencimento || '|' || coalesce(r.competencia::text, ''),
          'mens:' || v_tipo || ':' || r.chave || ':' || r.vencimento,
          v_tit, v_txt, '/?pagar=1', 'mens', now(),
          (v_hoje + time '21:00') at time zone 'America/Sao_Paulo');
      end loop;
    end if;
    exception when others then raise warning 'ag_app_tick mensalidade: %', sqlerrm;
    end;
  end loop;
  -- o que o painel ou o cliente desligou não sai (nem acorda a função)
  perform ag_app_anular_desligados();
  -- acorda a função quando há aviso para sair (ou um que ficou preso)
  if exists(select 1 from ag_app_fila where status = 'pendente' and enviar_em <= now())
     or exists(select 1 from ag_app_fila where status = 'enviando' and pego_em < now() - interval '2 minutes') then
    perform ag_push_acordar(); v_acordou := true;
  end if;
  return jsonb_build_object('lembretes', n_l, 'vespera', n_v, 'mensalidade', n_m, 'acordou', v_acordou);
end; $$;

do $$
begin
  if exists(select 1 from pg_extension where extname = 'pg_cron') then
    if not exists(select 1 from cron.job where jobname = 'ag-app-tick') then
      perform cron.schedule('ag-app-tick', '* * * * *', 'select public.ag_app_tick()');
    end if;
  end if;
end $$;

-- ---------------------------------------------------------------- a função ag-push chama (chave de serviço)
create or replace function ag_app_lote(p_chave text, p_max int default 50) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ids bigint[];
begin
  if not exists(select 1 from ag_push_sistema where id = 1 and chave_acordar = p_chave) then
    return jsonb_build_object('ok', false, 'motivo', 'chave'); end if;
  -- a função caiu no meio: volta para a fila (até 3 tentativas); o aviso do dono conta o que não chegou
  with x as (update ag_app_fila set status = case when tentativas >= 3 then 'falhou' else 'pendente' end,
                    erro = coalesce(erro, 'sem resposta'), pego_em = null
              where status = 'enviando' and pego_em < now() - interval '2 minutes'
             returning aviso_id, status)
  update ag_app_avisos v set falhas = v.falhas + k.n
    from (select aviso_id, count(*) n from x where aviso_id is not null and status = 'falhou' group by aviso_id) k
   where v.id = k.aviso_id;
  -- passou da hora, ou o celular saiu: não sai mais
  with x as (update ag_app_fila set status = 'expirado', erro = 'venceu na fila'
              where status = 'pendente' and ((validade is not null and validade <= now()) or criado_em < now() - interval '2 days')
             returning aviso_id)
  update ag_app_avisos v set falhas = v.falhas + k.n
    from (select aviso_id, count(*) n from x where aviso_id is not null group by aviso_id) k
   where v.id = k.aviso_id;
  with x as (update ag_app_fila f set status = 'expirado', erro = 'aparelho desligado'
               from ag_app_inscricoes i where i.id = f.inscricao_id and f.status = 'pendente' and not i.ativo
             returning f.aviso_id)
  update ag_app_avisos v set falhas = v.falhas + k.n
    from (select aviso_id, count(*) n from x where aviso_id is not null group by aviso_id) k
   where v.id = k.aviso_id;
  -- o dono desligou o app ou aquele aviso, o número saiu da lista de teste, o cliente desligou aquele tipo
  perform ag_app_anular_desligados();
  -- o horário mudou, foi desfeito, a vaga já foi pega, a mensalidade já foi paga...
  update ag_app_fila f set status = 'anulado', erro = 'não vale mais'
   where f.status = 'pendente' and f.enviar_em <= now() and not ag_app_vale(f);
  with x as (
    select f.id from ag_app_fila f
     where f.status = 'pendente' and f.enviar_em <= now()
       and exists(select 1 from ag_app_inscricoes i where i.id = f.inscricao_id and i.ativo and i.chave = f.chave)
     order by f.id limit least(greatest(coalesce(p_max, 50), 1), 200)
     for update of f skip locked),
  y as (update ag_app_fila f set status = 'enviando', tentativas = f.tentativas + 1, pego_em = now()
          from x where f.id = x.id returning f.id)
  select array_agg(id) into v_ids from y;
  return jsonb_build_object('ok', true, 'itens', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', f.id, 'endpoint', i.endpoint, 'p256dh', i.p256dh, 'auth', i.auth,
      'titulo', f.titulo, 'texto', f.texto, 'url', f.url, 'tag', coalesce(f.tag, ''), 'aviso', null,
      'ttl', greatest(60, least(43200, coalesce(floor(extract(epoch from f.validade - now()))::int, 43200))),
      'urgencia', case when f.tipo in ('aviso', 'promo', 'mens_antes') then 'normal' else 'high' end) order by f.id)
      from ag_app_fila f join ag_app_inscricoes i on i.id = f.inscricao_id
     where f.id = any(v_ids)), '[]'::jsonb));
end; $$;

-- resposta de cada envio: [{id, http, erro}]
create or replace function ag_app_resultado(p_chave text, p_res jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record; f ag_app_fila; v_n int := 0;
begin
  if not exists(select 1 from ag_push_sistema where id = 1 and chave_acordar = p_chave) then
    return jsonb_build_object('ok', false, 'motivo', 'chave'); end if;
  if jsonb_typeof(p_res) is distinct from 'array' then return jsonb_build_object('ok', false, 'motivo', 'dados'); end if;
  for r in select * from jsonb_to_recordset(p_res) as x(id bigint, http int, erro text) loop
    select * into f from ag_app_fila where id = r.id and status = 'enviando';
    if f.id is null then continue; end if;
    v_n := v_n + 1;
    if r.http between 200 and 299 then
      update ag_app_fila set status = 'enviado', http = r.http, erro = null, enviado_em = now(), pego_em = null where id = f.id;
      update ag_app_inscricoes set falhas = 0, ultimo_ok = now(), ultimo_erro = null where id = f.inscricao_id;
      if f.aviso_id is not null then update ag_app_avisos set enviados = enviados + 1 where id = f.aviso_id; end if;
    elsif r.http in (404, 410) then
      -- o navegador tirou a permissão ou trocou a inscrição: o celular sai
      update ag_app_fila set status = 'expirado', http = r.http, erro = left(r.erro, 300), pego_em = null where id = f.id;
      update ag_app_inscricoes set ativo = false, ultimo_erro = 'o celular saiu das notificações (' || r.http || ')',
             atualizado_em = now() where id = f.inscricao_id;
      if f.aviso_id is not null then update ag_app_avisos set falhas = falhas + 1 where id = f.aviso_id; end if;
    elsif (r.http is null or r.http = 0 or r.http = 429 or r.http >= 500) and f.tentativas < 3 then
      update ag_app_fila set status = 'pendente', http = r.http, erro = left(r.erro, 300), pego_em = null,
             enviar_em = now() + make_interval(secs => 30 * f.tentativas * f.tentativas) where id = f.id;
    else
      update ag_app_fila set status = 'falhou', http = r.http, erro = left(r.erro, 300), pego_em = null where id = f.id;
      update ag_app_inscricoes set falhas = falhas + 1,
             ultimo_erro = left(coalesce(r.http::text, 'rede') || ': ' || coalesce(r.erro, ''), 300),
             ativo = case when falhas + 1 >= 10 then false else ativo end
       where id = f.inscricao_id;
      if f.aviso_id is not null then update ag_app_avisos set falhas = falhas + 1 where id = f.aviso_id; end if;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'n', v_n);
end; $$;

-- ---------------------------------------------------------------- site (o cliente)
-- o que o site precisa saber: dá para ligar as notificações neste celular? já está ligado?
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
    'promo', coalesce(i.promo, false));
end; $$;

-- liga as notificações neste celular (precisa do login de Meus horários: o número vem dele).
-- p_promo vazio = o site refazendo sozinho a inscrição (o navegador trocou o endereço ou o celular tinha saído):
-- as escolhas do cliente continuam (as deste celular ou, num endereço novo, as do mesmo login) e não sai o
-- "Notificações ligadas" de novo. Com p_promo (o cliente tocou em Ativar), liga os avisos e as promoções como ele marcou.
create or replace function ag_app_inscrever(p_barbearia uuid, p_token text, p_endpoint text, p_p256dh text, p_auth text,
                                            p_aparelho text default null, p_promo boolean default null)
returns json language plpgsql security definer set search_path = public as $$
declare g ag_config; s ag_cli_sessoes; v_ep text := btrim(coalesce(p_endpoint, ''));
        v_p text := ag_push_b64u(p_p256dh); v_a text := ag_push_b64u(p_auth);
        v_nome text := left(nullif(btrim(coalesce(p_aparelho, '')), ''), 60);
        v_ant ag_app_inscricoes; v_id bigint; v_novo boolean := false; v_promo boolean; i ag_app_inscricoes;
        v_silencioso boolean := p_promo is null; v_mesmo boolean := false; v_ref ag_app_inscricoes;
        v_av boolean; v_pem timestamptz;
begin
  select * into g from ag_config where barbearia_id = p_barbearia;
  if g.barbearia_id is null or not coalesce(g.cliente_area, false) then
    return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  s := ag_cli_sessao(p_barbearia, p_token);
  if s.id is null then return json_build_object('ok', false, 'motivo', 'sessao'); end if;
  if not ag_app_libera(p_barbearia, s.chave) then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  if not ag_push_endpoint_ok(v_ep) then return json_build_object('ok', false, 'motivo', 'push_endpoint'); end if;
  if v_p !~ '^[A-Za-z0-9_-]{87}$' or v_a !~ '^[A-Za-z0-9_-]{22}$' then
    return json_build_object('ok', false, 'motivo', 'push_chaves'); end if;
  -- endereço de um celular da equipe: não vira de cliente
  if exists(select 1 from ag_push_inscricoes where endpoint = v_ep) then
    return json_build_object('ok', false, 'motivo', 'push_endpoint'); end if;
  perform pg_advisory_xact_lock(hashtext('ag_app|' || p_barbearia || '|' || s.chave));
  select * into v_ant from ag_app_inscricoes where endpoint = v_ep for update;
  v_mesmo := v_ant.id is not null and v_ant.chave = s.chave and v_ant.barbearia_id = p_barbearia;
  -- celular novo para este número (um endereço novo, ou um celular que era de outro número): no máximo 10 por número
  -- por hora. Conta em ag_app_novos: desligar, apagar ou passar o celular para outro número não desconta.
  if not v_mesmo then
    if (select count(*) from ag_app_novos
         where barbearia_id = p_barbearia and chave = s.chave and em > now() - interval '1 hour') >= 10 then
      return json_build_object('ok', false, 'motivo', 'limite'); end if;
    insert into ag_app_novos(barbearia_id, chave) values (p_barbearia, s.chave);
  end if;
  -- outro número (ou outra barbearia) neste celular: o que ia sair para o número de antes não sai mais
  if v_ant.id is not null and not v_mesmo then
    update ag_app_fila set status = 'anulado', erro = 'outro número' where inscricao_id = v_ant.id and status = 'pendente';
  end if;
  v_novo := v_ant.id is null or not v_ant.ativo or not v_mesmo;
  -- as escolhas: tocou em Ativar = avisos ligados e as promoções como marcou; refazendo sozinho = as que ele tinha
  if not v_silencioso then
    v_av := case when v_novo then true else v_ant.avisos end;
    v_promo := p_promo;
    v_pem := case when not v_promo then null when not v_novo and v_ant.promo then v_ant.promo_em else now() end;
  elsif v_mesmo then
    v_av := v_ant.avisos; v_promo := v_ant.promo; v_pem := v_ant.promo_em;
  else
    select * into v_ref from ag_app_inscricoes
     where barbearia_id = p_barbearia and chave = s.chave and sessao_id = s.id and endpoint <> v_ep
     order by atualizado_em desc, id desc limit 1;
    v_av := coalesce(v_ref.avisos, true); v_promo := coalesce(v_ref.promo, false);
    v_pem := case when v_promo then coalesce(v_ref.promo_em, now()) end;
  end if;
  if v_ant.id is not null then
    update ag_app_inscricoes set barbearia_id = p_barbearia, chave = s.chave, sessao_id = s.id, p256dh = v_p, auth = v_a,
           aparelho = coalesce(v_nome, aparelho), ativo = true, falhas = 0, ultimo_erro = null,
           visto_em = now(), atualizado_em = now(), avisos = v_av, promo = v_promo, promo_em = v_pem
     where id = v_ant.id returning id into v_id;
  else
    insert into ag_app_inscricoes(barbearia_id, chave, sessao_id, endpoint, p256dh, auth, aparelho, avisos, promo, promo_em)
    values (p_barbearia, s.chave, s.id, v_ep, v_p, v_a, v_nome, v_av, v_promo, v_pem)
    returning id into v_id;
  end if;
  -- o mesmo login num endereço novo: o endereço antigo deste navegador sai (não chega aviso duas vezes)
  update ag_app_inscricoes set ativo = false, atualizado_em = now()
   where barbearia_id = p_barbearia and chave = s.chave and sessao_id = s.id and id <> v_id and ativo;
  -- até 5 celulares por número (os mais antigos saem)
  update ag_app_inscricoes set ativo = false, atualizado_em = now()
   where id in (select id from ag_app_inscricoes
                 where barbearia_id = p_barbearia and chave = s.chave and ativo
                 order by visto_em desc, id desc offset 5);
  -- confirma que chega (só quando o cliente tocou em Ativar; no máximo 3 por número por hora, contados pelo número
  -- que pediu: o celular passar para outro número não desconta)
  if v_novo and not v_silencioso
     and not exists(select 1 from ag_app_fila where inscricao_id = v_id and tipo = 'boas_vindas'
                                                and criado_em > now() - interval '10 minutes')
     and (select count(*) from ag_app_fila q
           where q.barbearia_id = p_barbearia and q.chave = s.chave and q.tipo = 'boas_vindas'
             and q.criado_em > now() - interval '1 hour') < 3 then
    insert into ag_app_fila(barbearia_id, inscricao_id, chave, tipo, titulo, texto, url, tag, validade)
    values (p_barbearia, v_id, s.chave, 'boas_vindas', 'Notificações ligadas ✓',
            'Pronto! Os avisos da ' || ag_app_casa(p_barbearia) || ' vão chegar neste celular.', '/', 'app',
            now() + interval '1 hour');
    perform ag_push_acordar();
  end if;
  select * into i from ag_app_inscricoes where id = v_id;
  return json_build_object('ok', true, 'avisos', i.avisos, 'promo', i.promo);
end; $$;

-- o que este celular recebe (avisos do horário e/ou promoções)
create or replace function ag_app_preferencias(p_barbearia uuid, p_endpoint text, p_avisos boolean default null,
                                               p_promo boolean default null)
returns json language plpgsql security definer set search_path = public as $$
declare i ag_app_inscricoes; v_promo boolean;
begin
  select * into i from ag_app_inscricoes
   where endpoint = btrim(coalesce(p_endpoint, '')) and barbearia_id = p_barbearia and ativo for update;
  if i.id is null then return json_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  v_promo := coalesce(p_promo, i.promo);
  update ag_app_inscricoes set avisos = coalesce(p_avisos, avisos), promo = v_promo,
         promo_em = case when not v_promo then null when i.promo then promo_em else now() end,
         visto_em = now(), atualizado_em = now()
   where id = i.id;
  -- o que ele acabou de desligar e ainda não saiu não sai mais
  perform ag_app_anular_desligados(p_barbearia, i.id);
  return json_build_object('ok', true, 'avisos', coalesce(p_avisos, i.avisos), 'promo', v_promo);
end; $$;

-- desliga e esquece este celular. A linha fica desligada, sem as chaves (o limite de celulares por hora continua
-- valendo) e sai sozinha depois de 60 dias; nada mais sai para ela. Primeiro a linha do celular, depois a fila
-- (a mesma ordem de ag_cli_sair, que o site chama junto em "Sair deste celular").
create or replace function ag_app_remover(p_barbearia uuid, p_endpoint text) returns json
language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  update ag_app_inscricoes set ativo = false, promo = false, promo_em = null, sessao_id = null, p256dh = '', auth = '',
         atualizado_em = now()
   where endpoint = btrim(coalesce(p_endpoint, '')) and barbearia_id = p_barbearia
  returning id into v_id;
  if v_id is not null then
    update ag_app_fila set status = 'anulado', erro = 'desligado' where inscricao_id = v_id and status = 'pendente';
  end if;
  return json_build_object('ok', true);
end; $$;

-- Meus horários › Sair deste aparelho (o mesmo da 020): as notificações que esse login ligou param também
create or replace function ag_cli_sair(p_barbearia uuid, p_token text) returns json
language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_ids bigint[];
begin
  if p_token ~ '^C1\.[0-9a-f]{48}$' then
    update ag_cli_sessoes set revogado_em = now()
     where hash = ag_cli_hash(p_token) and barbearia_id = p_barbearia and revogado_em is null
    returning id into v_id;
    if v_id is not null then
      -- primeiro os celulares, depois a fila: a mesma ordem de ag_app_remover. "Sair deste celular" chama as duas ao
      -- mesmo tempo; em ordem trocada uma travava a outra (deadlock) e o Postgres cancelava uma delas.
      with x as (update ag_app_inscricoes set ativo = false, promo = false, promo_em = null, sessao_id = null,
                        p256dh = '', auth = '', atualizado_em = now()
                  where sessao_id = v_id and barbearia_id = p_barbearia
                 returning id)
      select array_agg(id) into v_ids from x;
      if v_ids is not null then
        update ag_app_fila set status = 'anulado', erro = 'desligado'
         where status = 'pendente' and inscricao_id = any(v_ids);
      end if;
    end if;
  end if;
  return json_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- painel
-- quem recebe um aviso do dono (o mesmo para a prévia e para mandar)
create or replace function ag_app_destinos(p_b uuid, p_tipo text, p_publico text, p_so_teste boolean)
returns table(inscricao_id bigint, chave text)
language sql stable security definer set search_path = public as $$
  select i.id, i.chave from ag_app_inscricoes i
    join ag_app_config c on c.barbearia_id = i.barbearia_id
   where i.barbearia_id = p_b and i.ativo
     and case when p_tipo = 'promo' then i.promo else i.avisos end
     and ag_app_libera(p_b, i.chave)
     and (not coalesce(p_so_teste, false) or exists(select 1 from unnest(c.teste_telefones) t where ag_chave(t) = i.chave))
     and case p_publico when 'clube' then ag_app_membro(p_b, i.chave)
                        when 'avulsos' then not ag_app_membro(p_b, i.chave)
                        else true end $$;

create or replace function ag_app_contagem(p_b uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with i as (select chave, avisos, promo from ag_app_inscricoes where barbearia_id = p_b and ativo),
       k as (select chave, bool_or(avisos) av, bool_or(promo) pr, ag_app_membro(p_b, chave) mb from i group by chave)
  select jsonb_build_object(
    'clientes', (select count(*) from k where av or pr),
    'aparelhos', (select count(*) from i where avisos or promo),
    'promo', (select count(*) from k where pr),
    'clube', (select count(*) from k where (av or pr) and mb),
    'avulsos', (select count(*) from k where (av or pr) and not mb)) $$;

create or replace function ag_x_app(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_app_config; v_hoje date := ag_hoje();
begin
  insert into ag_app_config(barbearia_id) values (b) on conflict (barbearia_id) do nothing;
  select * into c from ag_app_config where barbearia_id = b;
  return jsonb_build_object('ok', true,
    'config', jsonb_build_object(
      'modo', c.modo, 'teste_telefones', to_jsonb(c.teste_telefones), 'convite_instalar', c.convite_instalar,
      'lembrete_min', c.lembrete_min, 'vespera', c.vespera, 'vespera_hora', to_char(c.vespera_hora, 'HH24:MI'),
      'avisar_marcado', c.avisar_marcado, 'avisar_remarcado', c.avisar_remarcado, 'avisar_cancelado', c.avisar_cancelado,
      'avisar_fila', c.avisar_fila, 'avisar_mensalidade', c.avisar_mensalidade,
      'mens_antes', c.mens_antes, 'mens_no_dia', c.mens_no_dia, 'mens_depois', c.mens_depois,
      'mens_hora', to_char(c.mens_hora, 'HH24:MI'), 'aviso_limite_dia', c.aviso_limite_dia),
    'wa_teste_telefones', coalesce((select to_jsonb(w.teste_telefones) from ag_wa_config w where w.barbearia_id = b), '[]'::jsonb),
    'pronto', coalesce((select s.vapid_publica is not null from ag_push_sistema s where s.id = 1), false),
    'contagem', ag_app_contagem(b),
    'avisos_hoje', (select count(*) from ag_app_avisos
                     where barbearia_id = b and not so_teste and (criado_em at time zone 'America/Sao_Paulo')::date = v_hoje),
    'semana', (select jsonb_build_object(
                 'enviados', count(*) filter (where f.status = 'enviado'),
                 'falhas', count(*) filter (where f.status in ('falhou', 'expirado')),
                 'lembretes', count(*) filter (where f.status = 'enviado' and f.tipo in ('lembrete', 'vespera')),
                 'vagas', count(*) filter (where f.status = 'enviado' and f.tipo = 'fila'))
                 from ag_app_fila f where f.barbearia_id = b and f.criado_em > now() - interval '7 days'),
    'historico', coalesce((select jsonb_agg(jsonb_build_object(
        'id', v.id, 'criado_em', v.criado_em, 'tipo', v.tipo, 'publico', v.publico, 'so_teste', v.so_teste,
        'titulo', v.titulo, 'texto', v.texto, 'aparelhos', v.aparelhos, 'clientes', v.clientes, 'criado_por', v.criado_por,
        'enviados', v.enviados, 'falhas', v.falhas, 'pendentes', p.n,
        -- não saiu: anulado antes de sair (o app foi desligado, o número saiu da lista de teste, o cliente desligou
        -- os avisos ou saiu do celular). Pela conta, continua certo depois que a fila é limpa.
        'nao_saiu', greatest(v.aparelhos - v.enviados - v.falhas - p.n, 0))
        order by v.id desc)
      from (select * from ag_app_avisos where barbearia_id = b order by id desc limit 20) v
      cross join lateral (select count(*)::int as n from ag_app_fila f
                           where f.aviso_id = v.id and f.status in ('pendente', 'enviando')) p), '[]'::jsonb));
end; $$;

create or replace function ag_x_app_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_app_config; v_tel text[]; v_t text; v_modo text; v_hhmm text := '^([01]\d|2[0-3]):[0-5]\d$';
begin
  insert into ag_app_config(barbearia_id) values (b) on conflict (barbearia_id) do nothing;
  select * into c from ag_app_config where barbearia_id = b for update;
  v_modo := coalesce(d->>'modo', c.modo);
  if v_modo not in ('desligado', 'teste', 'todos') then return jsonb_build_object('ok', false, 'motivo', 'dados'); end if;
  if d ? 'teste_telefones' then
    if jsonb_typeof(d->'teste_telefones') is distinct from 'array' then
      return jsonb_build_object('ok', false, 'motivo', 'dados'); end if;
    v_tel := '{}';
    for v_t in select jsonb_array_elements_text(d->'teste_telefones') loop
      v_t := regexp_replace(v_t, '\D', '', 'g');
      continue when v_t = '';
      if length(v_t) not between 10 and 13 then return jsonb_build_object('ok', false, 'motivo', 'telefone'); end if;
      if not exists(select 1 from unnest(v_tel) x where ag_chave(x) = ag_chave(v_t)) then v_tel := v_tel || v_t; end if;
    end loop;
    if cardinality(v_tel) > 10 then return jsonb_build_object('ok', false, 'motivo', 'dados'); end if;
  else
    v_tel := c.teste_telefones;
  end if;
  if v_modo = 'teste' and cardinality(v_tel) = 0 then return jsonb_build_object('ok', false, 'motivo', 'teste_vazio'); end if;
  if (d ? 'lembrete_min' and coalesce(d->>'lembrete_min', '') !~ '^\d{1,5}$')
     or (d ? 'mens_antes' and coalesce(d->>'mens_antes', '') !~ '^\d{1,2}$')
     or (d ? 'mens_depois' and coalesce(d->>'mens_depois', '') !~ '^\d{1,2}$')
     or (d ? 'aviso_limite_dia' and coalesce(d->>'aviso_limite_dia', '') !~ '^\d{1,2}$')
     or (d ? 'vespera_hora' and coalesce(d->>'vespera_hora', '') !~ v_hhmm)
     or (d ? 'mens_hora' and coalesce(d->>'mens_hora', '') !~ v_hhmm) then
    return jsonb_build_object('ok', false, 'motivo', 'dados'); end if;
  if (d ? 'lembrete_min' and (d->>'lembrete_min')::int > 10080)
     or (d ? 'mens_antes' and (d->>'mens_antes')::int > 10)
     or (d ? 'mens_depois' and (d->>'mens_depois')::int > 30)
     or (d ? 'aviso_limite_dia' and (d->>'aviso_limite_dia')::int not between 1 and 10) then
    return jsonb_build_object('ok', false, 'motivo', 'dados'); end if;
  -- aviso que não é da hora marcada só das 8h às 21h (a véspera e a mensalidade até 20h30: têm meia hora para sair)
  if (d ? 'vespera_hora' and (d->>'vespera_hora')::time not between time '08:00' and time '20:30')
     or (d ? 'mens_hora' and (d->>'mens_hora')::time not between time '08:00' and time '20:30') then
    return jsonb_build_object('ok', false, 'motivo', 'app_hora'); end if;
  update ag_app_config set
    modo = v_modo, teste_telefones = v_tel,
    convite_instalar = coalesce((d->>'convite_instalar')::boolean, convite_instalar),
    lembrete_min = coalesce((d->>'lembrete_min')::int, lembrete_min),
    vespera = coalesce((d->>'vespera')::boolean, vespera),
    vespera_hora = coalesce((d->>'vespera_hora')::time, vespera_hora),
    avisar_marcado = coalesce((d->>'avisar_marcado')::boolean, avisar_marcado),
    avisar_remarcado = coalesce((d->>'avisar_remarcado')::boolean, avisar_remarcado),
    avisar_cancelado = coalesce((d->>'avisar_cancelado')::boolean, avisar_cancelado),
    avisar_fila = coalesce((d->>'avisar_fila')::boolean, avisar_fila),
    avisar_mensalidade = coalesce((d->>'avisar_mensalidade')::boolean, avisar_mensalidade),
    mens_antes = coalesce((d->>'mens_antes')::int, mens_antes),
    mens_no_dia = coalesce((d->>'mens_no_dia')::boolean, mens_no_dia),
    mens_depois = coalesce((d->>'mens_depois')::int, mens_depois),
    -- mudou a hora da mensalidade: hoje ainda pode rodar na hora nova
    mens_rodou = case when d ? 'mens_hora' and (d->>'mens_hora')::time is distinct from mens_hora then null else mens_rodou end,
    mens_hora = coalesce((d->>'mens_hora')::time, mens_hora),
    aviso_limite_dia = coalesce((d->>'aviso_limite_dia')::int, aviso_limite_dia),
    atualizado_em = now()
   where barbearia_id = b;
  -- o que ficou desligado (o app, um tipo de aviso ou um número de teste) e ainda está na fila não sai mais
  perform ag_app_anular_desligados(b);
  return ag_x_app(b, '{}'::jsonb);
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
  return jsonb_build_object('ok', false, 'motivo', 'dados');
end; $$;

-- confere o aviso do dono (o mesmo para a prévia e para mandar)
create or replace function ag_app_aviso_dados(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_tipo text := coalesce(d->>'tipo', 'aviso'); v_pub text := coalesce(d->>'publico', 'todos');
        v_tit text := btrim(regexp_replace(coalesce(d->>'titulo', ''), '\s+', ' ', 'g'));
        v_txt text := btrim(regexp_replace(coalesce(d->>'texto', ''), '[\r\t]+', ' ', 'g'));
begin
  if v_tipo not in ('aviso', 'promo') or v_pub not in ('todos', 'clube', 'avulsos') then
    return jsonb_build_object('ok', false, 'motivo', 'dados'); end if;
  v_txt := regexp_replace(v_txt, '\n{3,}', E'\n\n', 'g');
  return jsonb_build_object('ok', true, 'tipo', v_tipo, 'publico', v_pub,
    'so_teste', coalesce((d->>'so_teste')::boolean, false), 'titulo', v_tit, 'texto', v_txt);
exception when invalid_text_representation then
  return jsonb_build_object('ok', false, 'motivo', 'dados');
end; $$;

create or replace function ag_x_app_previa(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare x jsonb := ag_app_aviso_dados(b, d); v_teste boolean;
begin
  if not coalesce((x->>'ok')::boolean, false) then return x; end if;
  -- com "Só teste" no Início, todo aviso é de teste
  v_teste := coalesce((x->>'so_teste')::boolean, false)
             or exists(select 1 from ag_app_config where barbearia_id = b and modo = 'teste');
  return jsonb_build_object('ok', true, 'so_teste', v_teste,
    'aparelhos', (select count(*) from ag_app_destinos(b, x->>'tipo', x->>'publico', v_teste)),
    'clientes', (select count(distinct chave) from ag_app_destinos(b, x->>'tipo', x->>'publico', v_teste)));
end; $$;

create or replace function ag_x_app_enviar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare x jsonb := ag_app_aviso_dados(b, d); c ag_app_config; v_id bigint; v_ap int; v_cl int; u jsonb := ag_push_eu();
        v_hora time := (now() at time zone 'America/Sao_Paulo')::time; v_teste boolean;
begin
  if not coalesce((x->>'ok')::boolean, false) then return x; end if;
  if length(x->>'titulo') < 2 then return jsonb_build_object('ok', false, 'motivo', 'app_titulo'); end if;
  if length(x->>'titulo') > 65 then return jsonb_build_object('ok', false, 'motivo', 'app_titulo_longo'); end if;
  if length(x->>'texto') < 2 then return jsonb_build_object('ok', false, 'motivo', 'app_texto'); end if;
  if length(x->>'texto') > 240 then return jsonb_build_object('ok', false, 'motivo', 'app_texto_longo'); end if;
  select * into c from ag_app_config where barbearia_id = b for update;
  if c.barbearia_id is null or c.modo = 'desligado' then return jsonb_build_object('ok', false, 'motivo', 'app_desligado'); end if;
  -- com "Só teste" no Início, o aviso só chega nos números de teste: segue as regras de teste
  v_teste := coalesce((x->>'so_teste')::boolean, false) or c.modo = 'teste';
  if not v_teste then
    if v_hora < time '08:00' or v_hora >= time '21:00' then
      return jsonb_build_object('ok', false, 'motivo', 'app_horario'); end if;
    if (select count(*) from ag_app_avisos where barbearia_id = b and not so_teste
          and (criado_em at time zone 'America/Sao_Paulo')::date = ag_hoje()) >= c.aviso_limite_dia then
      return jsonb_build_object('ok', false, 'motivo', 'app_limite', 'limite', c.aviso_limite_dia); end if;
  elsif (select count(*) from ag_app_avisos where barbearia_id = b and so_teste and criado_em > now() - interval '10 minutes') >= 5 then
    return jsonb_build_object('ok', false, 'motivo', 'app_limite_teste');
  end if;
  select count(*), count(distinct chave) into v_ap, v_cl
    from ag_app_destinos(b, x->>'tipo', x->>'publico', v_teste);
  if v_ap = 0 then return jsonb_build_object('ok', false, 'motivo', 'app_ninguem'); end if;
  insert into ag_app_avisos(barbearia_id, tipo, publico, so_teste, titulo, texto, aparelhos, clientes, criado_por)
  values (b, x->>'tipo', x->>'publico', v_teste, x->>'titulo', x->>'texto', v_ap, v_cl,
          case when u->>'papel' = 'dono' then 'Dono' else left(coalesce(u->>'nome', 'Equipe'), 60) end)
  returning id into v_id;
  insert into ag_app_fila(barbearia_id, inscricao_id, chave, tipo, unico, aviso_id, titulo, texto, url, tag, validade)
  select b, t.inscricao_id, t.chave, x->>'tipo', 'aviso:' || v_id, v_id, x->>'titulo', x->>'texto', '/', 'aviso-' || v_id,
         now() + interval '12 hours'
    from ag_app_destinos(b, x->>'tipo', x->>'publico', v_teste) t
  on conflict do nothing;
  perform ag_push_acordar();
  return jsonb_build_object('ok', true, 'id', v_id, 'aparelhos', v_ap, 'clientes', v_cl);
end; $$;

-- ---------------------------------------------------------------- ações do painel: as da 032 + app do cliente
-- quem pode (base: 032_comandas_importadas.sql)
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
  return false;
end; $$;

-- as ações novas do painel (base: 032_comandas_importadas.sql)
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
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

-- ---------------------------------------------------------------- permissões
-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
revoke all on function
  ag_app_casa(uuid), ag_app_quando(date, time, boolean), ag_app_semana(date), ag_app_ref(ag_agendamentos),
  ag_app_janela(timestamptz), ag_app_libera(uuid, text), ag_app_membro(uuid, text),
  ag_app_quer(ag_app_config, ag_app_inscricoes, text), ag_app_anular_desligados(uuid, bigint),
  ag_app_hora_lembrete(timestamp, int),
  ag_app_por(uuid, text, text, uuid, text, text, text, text, text, text, timestamptz, timestamptz, boolean, bigint, text),
  ag_app_tem(uuid, text), ag_app_vaga(uuid, uuid, date, time, time), ag_app_por_mudanca(ag_agendamentos, text),
  ag_app_tg_novo(), ag_app_tg_upd(), ag_app_tg_bloq(),
  ag_app_vale(ag_app_fila), ag_app_tick(), ag_app_lote(text, int), ag_app_resultado(text, jsonb),
  ag_app_estado(uuid, text, text), ag_app_inscrever(uuid, text, text, text, text, text, boolean),
  ag_app_preferencias(uuid, text, boolean, boolean), ag_app_remover(uuid, text), ag_cli_sair(uuid, text),
  ag_app_destinos(uuid, text, text, boolean), ag_app_contagem(uuid), ag_x_app(uuid, jsonb), ag_x_app_salvar(uuid, jsonb),
  ag_app_aviso_dados(uuid, jsonb), ag_x_app_previa(uuid, jsonb), ag_x_app_enviar(uuid, jsonb),
  ag_adm_exec_extra(uuid, text, jsonb), ag_adm_permite_extra(uuid, jsonb, text, jsonb)
  from public, anon, authenticated;
-- o site chama estas (cada uma confere o login de Meus horários ou só mexe no próprio celular)
grant execute on function
  ag_app_estado(uuid, text, text), ag_app_inscrever(uuid, text, text, text, text, text, boolean),
  ag_app_preferencias(uuid, text, boolean, boolean), ag_app_remover(uuid, text), ag_cli_sair(uuid, text)
  to anon, authenticated;
-- só a função ag-push (chave de serviço)
grant execute on function ag_app_lote(text, int), ag_app_resultado(text, jsonb) to service_role;
