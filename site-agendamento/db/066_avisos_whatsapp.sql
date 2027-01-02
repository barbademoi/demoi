-- 066: Avisos pelo WhatsApp (link novo, feriado, novidade), aos poucos.
--  * O dono escreve o aviso, escolhe o público (clube, avulsos, todos ou só os números de teste) e inicia quando quiser.
--  * Não enche a fila: o relógio do WhatsApp coloca UM aviso por vez em ag_wa_saida, e só quando não há confirmação,
--    lembrete ou cobrança esperando. As travas do envio continuam valendo (SAIR, modo de teste, limite do dia, conexão).
--  * Os envios do dia são espalhados entre a hora de começar e a de parar, com intervalo irregular.
--  * Cada número recebe uma vez por aviso. Pausar tira da fila o que ainda não saiu. Muitas falhas seguidas pausam sozinhas.
-- Só cria tabelas ag_* e troca ag_wa_tick e ag_wa_nome_tipo (uma linha em cada). Nasce sem nenhum aviso. Pode rodar de novo.

create table if not exists ag_wa_avisos(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  titulo text not null,
  texto text not null,
  publico text not null default 'clube',          -- clube|avulsos|todos|teste
  dias int not null default 120,                  -- avulsos e todos: quem teve horário nos últimos N dias (0 = qualquer data)
  por_dia int not null default 60,
  hora_ini time not null default '09:00',
  hora_fim time not null default '19:00',
  domingo boolean not null default false,
  rodape_sair boolean not null default true,
  pular_recentes boolean not null default true,   -- quem recebeu outro aviso nos últimos 7 dias fica de fora
  status text not null default 'rascunho',        -- rascunho|enviando|pausado|concluido|encerrado
  motivo text,
  proximo_em timestamptz,
  criado_em timestamptz not null default now(),
  iniciado_em timestamptz,
  fim_em timestamptz,
  atualizado_em timestamptz not null default now()
);
create index if not exists ag_wa_avisos_b on ag_wa_avisos(barbearia_id, criado_em desc);
create unique index if not exists ag_wa_avisos_um on ag_wa_avisos(barbearia_id) where status = 'enviando';   -- um por vez
create table if not exists ag_wa_aviso_para(
  aviso_id uuid not null references ag_wa_avisos(id) on delete cascade,
  chave text not null,
  telefone text not null,
  nome text,
  ordem int not null,
  saida_id bigint,
  primary key (aviso_id, chave)
);
create index if not exists ag_wa_aviso_para_f on ag_wa_aviso_para(aviso_id, ordem) where saida_id is null;
create index if not exists ag_wa_aviso_para_s on ag_wa_aviso_para(saida_id) where saida_id is not null;
alter table ag_wa_avisos enable row level security;
alter table ag_wa_aviso_para enable row level security;
revoke all on ag_wa_avisos, ag_wa_aviso_para from public, anon, authenticated;

create or replace function ag_wa_nome_tipo(p text) returns text
language sql immutable set search_path = public as $$
  select case p
    when 'confirmacao' then 'Confirmação' when 'lembrete_vespera' then 'Lembrete na véspera'
    when 'lembrete_dia' then 'Lembrete' when 'lembrete_extra' then 'Lembrete extra' when 'remarcado' then 'Horário mudou'
    when 'cancelado' then 'Horário desmarcado' when 'cancelado_serie' then 'Horários fixos desmarcados'
    when 'cobranca_antes' then 'Clube: lembrete de vencimento' when 'cobranca_dia' then 'Clube: cobrança no dia'
    when 'cobranca_atraso' then 'Clube: cobrança depois do vencimento' when 'clube_recusa' then 'Clube: cartão recusado'
    when 'resp_confirmou' then 'Resposta ao 1 (confirmou)' when 'resp_remarcar' then 'Resposta ao 2 (remarcar)'
    when 'resp_cancelou' then 'Resposta ao 3 (desmarcado sozinho)' when 'resp_cancelar' then 'Resposta ao 3 (equipe avisada)'
    when 'resp_sair' then 'Resposta ao SAIR' when 'resp_voltar' then 'Resposta ao VOLTAR'
    when 'resposta' then 'Resposta automática' when 'teste' then 'Teste'
    when 'codigo' then 'Código de acesso (Meus horários)'
    when 'cobranca_comanda' then 'Cobrança de comanda' when 'aviso' then 'Aviso' else p end $$;

-- o texto pronto de um cliente
create or replace function ag_wa_aviso_texto(a ag_wa_avisos, p_nome text) returns text
language sql stable set search_path = public as $$
  select ag_wa_preencher(a.texto, jsonb_build_object('saudacao', ag_wa_saudacao(), 'primeiro_nome', ag_wa_pnome(p_nome),
      'nome', btrim(coalesce(p_nome, '')),
      'barbearia', coalesce((select g.barbearia_nome from ag_config g where g.barbearia_id = a.barbearia_id), ''),
      'link', coalesce((select w.site_url from ag_wa_config w where w.barbearia_id = a.barbearia_id), '')))
    || case when a.rodape_sair then E'\n\nSe não quiser mais receber mensagens automáticas, responda SAIR.' else '' end $$;

-- quem entra no público; fora: null (recebe) | 'sair' | 'recente'
create or replace function ag_wa_aviso_publico(b uuid, p_publico text, p_dias int, p_pular boolean)
returns table(chave text, telefone text, nome text, clube boolean, ultimo date, fora text)
language sql stable set search_path = public as $$
  with cb as (select distinct on (s.telefone_chave) s.telefone_chave ch, s.telefone tel, s.nome nm from ag_assinantes s
               where s.barbearia_id = b and not coalesce(s.excluido, false) and s.status in ('ativo', 'inadimplente')
               order by s.telefone_chave, s.atualizado_em desc),
  ag as (select g.cliente_chave ch, max(g.data) d from ag_agendamentos g
          where g.barbearia_id = b and g.status in ('concluido', 'confirmado') and length(g.cliente_chave) = 10 group by 1),
  tt as (select distinct on (ag_chave(x)) ag_chave(x) ch, x tel from ag_wa_config w, unnest(w.teste_telefones) x where w.barbearia_id = b),
  u as (
    select cb.ch, cb.tel, cb.nm, true clube, ag.d ult from cb left join ag on ag.ch = cb.ch where p_publico in ('clube', 'todos')
    union all
    select k.chave, k.telefone, k.nome, false, greatest(ag.d, k.ultimo_as) from ag_clientes k left join ag on ag.ch = k.chave
     where k.barbearia_id = b and p_publico in ('avulsos', 'todos') and not exists(select 1 from cb where cb.ch = k.chave)
       and (coalesce(p_dias, 0) = 0 or greatest(ag.d, k.ultimo_as) >= ag_hoje() - p_dias)
    union all
    select tt.ch, tt.tel, (select k.nome from ag_clientes k where k.barbearia_id = b and k.chave = tt.ch limit 1), false, null
      from tt where p_publico = 'teste')
  select u.ch, ag_wa_fone(u.tel), u.nm, u.clube, u.ult,
         case when exists(select 1 from ag_wa_contatos c where c.barbearia_id = b and c.chave = u.ch and c.sair) then 'sair'
              when p_pular and p_publico <> 'teste' and exists(select 1 from ag_wa_saida s where s.barbearia_id = b and s.chave = u.ch and s.tipo = 'aviso'
                     and s.enviado_em > now() - interval '7 days' and s.status in ('enviando', 'enviado', 'entregue', 'lido')) then 'recente' end
    from u
   -- só celular de verdade: DDD + 8 dígitos que começam com 6 a 9 e não são todos iguais
   where u.ch ~ '^[1-9][1-9][6-9]\d{7}$' and u.ch !~ '^..(\d)\1{7}$' and ag_wa_fone(u.tel) is not null $$;

-- ---------------------------------------------------------------- o relógio: no máximo um aviso por vez
create or replace function ag_wa_avisos_passo(b uuid) returns bigint
language plpgsql security definer set search_path = public as $$
declare a ag_wa_avisos; c ag_wa_config; p ag_wa_aviso_para; v_agora timestamp := ag_agora(); v_hoje0 timestamptz; v_fim timestamptz; v_id bigint; n int;
begin
  select * into a from ag_wa_avisos where barbearia_id = b and status = 'enviando' for update skip locked;
  if a.id is null then return null; end if;
  select * into c from ag_wa_config where barbearia_id = b;
  -- não saiu a tempo (celular desconectado, fim do dia): volta para a vez dele
  update ag_wa_aviso_para x set saida_id = null from ag_wa_saida s
   where x.aviso_id = a.id and s.id = x.saida_id and s.status = 'expirado';
  if exists(select 1 from ag_wa_saida s where s.barbearia_id = b and s.tipo = 'aviso' and s.status in ('pendente', 'enviando')) then return null; end if;
  -- as 5 últimas falharam: para e avisa, em vez de insistir
  select count(*) filter (where q.status = 'falhou') into n from (select s.status from ag_wa_aviso_para x join ag_wa_saida s on s.id = x.saida_id
     where x.aviso_id = a.id and s.status <> 'pulado' and s.enviado_em > a.iniciado_em order by s.id desc limit 5) q;
  if n = 5 then
    update ag_wa_avisos set status = 'pausado', motivo = 'As 5 últimas mensagens falharam. Confira a conexão antes de continuar.', atualizado_em = now() where id = a.id;
    return null; end if;
  select * into p from ag_wa_aviso_para where aviso_id = a.id and saida_id is null order by ordem limit 1;
  if p.chave is null then
    update ag_wa_avisos set status = 'concluido', motivo = null, fim_em = now(), atualizado_em = now() where id = a.id;
    return null; end if;
  if c.barbearia_id is null or not c.ligado or (c.modo_teste and a.publico <> 'teste') or c.instancia is null or c.token is null
     or coalesce(c.status_conexao, '') in ('desconectado', 'erro') then return null; end if;
  if a.proximo_em > now() then return null; end if;
  if a.publico <> 'teste' then
    if v_agora::time < a.hora_ini or v_agora::time >= a.hora_fim or (extract(dow from v_agora) = 0 and not a.domingo) then return null; end if;
    v_hoje0 := ag_hoje()::timestamp at time zone 'America/Sao_Paulo';
    select count(*) into n from ag_wa_saida s where s.barbearia_id = b and s.tipo = 'aviso' and s.enviado_em >= v_hoje0;
    if n >= a.por_dia then return null; end if;
  end if;
  -- confirmação, lembrete e cobrança passam na frente
  if exists(select 1 from ag_wa_saida s where s.barbearia_id = b and s.status = 'pendente' and s.enviar_em <= now()) then return null; end if;
  v_fim := case when a.publico = 'teste' then now() + interval '30 minutes' else (ag_hoje() + a.hora_fim) at time zone 'America/Sao_Paulo' end;
  v_id := ag_wa_por(b, 'aviso', null, a.id::text, 'av:' || a.id || ':' || p.chave, p.telefone, p.nome, ag_wa_aviso_texto(a, p.nome), now(), v_fim);
  update ag_wa_aviso_para set saida_id = coalesce(v_id, -1) where aviso_id = a.id and chave = p.chave;   -- -1: não deu para pôr na fila
  update ag_wa_avisos set atualizado_em = now(), proximo_em = now() + case when publico = 'teste' then interval '20 seconds'
     else make_interval(secs => greatest(60, extract(epoch from hora_fim - hora_ini) / por_dia) * (0.6 + random() * 0.7)) end where id = a.id;
  return v_id;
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

-- ---------------------------------------------------------------- o painel (só o dono)
create or replace function ag_wa_aviso_json(a ag_wa_avisos) returns jsonb
language sql stable set search_path = public as $$
  select to_jsonb(a) - 'barbearia_id' || jsonb_build_object(
    'hora_ini', to_char(a.hora_ini, 'HH24:MI'), 'hora_fim', to_char(a.hora_fim, 'HH24:MI'),
    'criado_em', to_char(a.criado_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI'),
    'fim_em', to_char(a.fim_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI'),
    'proximo_em', to_char(a.proximo_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI'),
    'total', q.t, 'sairam', q.s, 'chegaram', q.c, 'lidas', q.l, 'falhas', q.f, 'puladas', q.p, 'faltam', q.r, 'hoje', q.h)
   from (select count(*) t, count(*) filter (where s.status in ('enviando', 'enviado', 'entregue', 'lido')) s,
                count(*) filter (where s.status in ('entregue', 'lido')) c, count(*) filter (where s.status = 'lido') l,
                count(*) filter (where s.status = 'falhou' or x.saida_id = -1) f, count(*) filter (where s.status in ('pulado', 'cancelado')) p,
                count(*) filter (where x.saida_id is null or s.status in ('pendente', 'expirado')) r,
                count(*) filter (where s.enviado_em >= ag_hoje()::timestamp at time zone 'America/Sao_Paulo') h
           from ag_wa_aviso_para x left join ag_wa_saida s on s.id = x.saida_id where x.aviso_id = a.id) q $$;

create or replace function ag_x_wa_avisos(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
begin
  return jsonb_build_object('ok', true, 'avisos', coalesce((select jsonb_agg(ag_wa_aviso_json(a) order by a.criado_em desc)
     from (select * from ag_wa_avisos where barbearia_id = b order by criado_em desc limit 40) a), '[]'::jsonb));
end; $$;

-- quantos recebem: d = {publico, dias, pular_recentes}
create or replace function ag_x_wa_aviso_publico(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true, 'recebem', count(*) filter (where fora is null), 'sair', count(*) filter (where fora = 'sair'),
         'recentes', count(*) filter (where fora = 'recente'))
    from ag_wa_aviso_publico(b, coalesce(d->>'publico', 'clube'), case when d->>'dias' ~ '^\d{1,4}$' then (d->>'dias')::int else 120 end,
                             coalesce(d->>'pular_recentes', 'true') = 'true') $$;

create or replace function ag_x_wa_aviso_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare a ag_wa_avisos; v_id uuid := ag_uuid(d->>'id'); v_novo boolean;
begin
  if v_id is not null then
    select * into a from ag_wa_avisos where barbearia_id = b and id = v_id for update;
    if a.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
    if a.status not in ('rascunho', 'pausado') then return jsonb_build_object('ok', false, 'motivo', 'aviso_andando'); end if;
  end if;
  v_novo := a.id is null or a.status = 'rascunho';
  a.titulo := left(btrim(coalesce(d->>'titulo', a.titulo, '')), 60);
  a.texto := btrim(coalesce(d->>'texto', a.texto, ''));
  if a.titulo = '' then return jsonb_build_object('ok', false, 'motivo', 'aviso_titulo'); end if;
  if a.texto = '' then return jsonb_build_object('ok', false, 'motivo', 'aviso_texto'); end if;
  if length(a.texto) > 1000 then return jsonb_build_object('ok', false, 'motivo', 'texto_longo'); end if;
  if position('{link}' in a.texto) > 0 and coalesce((select site_url from ag_wa_config where barbearia_id = b), '') = '' then
    return jsonb_build_object('ok', false, 'motivo', 'aviso_link'); end if;
  if v_novo then   -- o público não muda depois de iniciado: a lista já foi montada
    a.publico := coalesce(d->>'publico', a.publico, 'clube');
    a.dias := case when d->>'dias' ~ '^\d{1,4}$' then (d->>'dias')::int else coalesce(a.dias, 120) end;
    a.pular_recentes := coalesce((d->>'pular_recentes')::boolean, a.pular_recentes, true);
    if a.publico not in ('clube', 'avulsos', 'todos', 'teste') then return jsonb_build_object('ok', false, 'motivo', 'aviso_publico'); end if;
  end if;
  a.por_dia := case when d->>'por_dia' ~ '^\d{1,4}$' then (d->>'por_dia')::int else coalesce(a.por_dia, 60) end;
  if a.por_dia not between 1 and 300 then return jsonb_build_object('ok', false, 'motivo', 'aviso_por_dia'); end if;
  begin
    a.hora_ini := coalesce(nullif(d->>'hora_ini', '')::time, a.hora_ini, '09:00'); a.hora_fim := coalesce(nullif(d->>'hora_fim', '')::time, a.hora_fim, '19:00');
  exception when others then return jsonb_build_object('ok', false, 'motivo', 'aviso_hora');
  end;
  if a.hora_ini < '07:00' or a.hora_fim > '22:00' or a.hora_fim < a.hora_ini + interval '1 hour' then return jsonb_build_object('ok', false, 'motivo', 'aviso_hora'); end if;
  a.domingo := coalesce((d->>'domingo')::boolean, a.domingo, false);
  a.rodape_sair := coalesce((d->>'rodape_sair')::boolean, a.rodape_sair, true);
  if a.id is null then
    insert into ag_wa_avisos(barbearia_id, titulo, texto, publico, dias, por_dia, hora_ini, hora_fim, domingo, rodape_sair, pular_recentes)
    values (b, a.titulo, a.texto, a.publico, a.dias, a.por_dia, a.hora_ini, a.hora_fim, a.domingo, a.rodape_sair, a.pular_recentes) returning * into a;
  else
    update ag_wa_avisos set titulo = a.titulo, texto = a.texto, publico = a.publico, dias = a.dias, por_dia = a.por_dia, hora_ini = a.hora_ini,
      hora_fim = a.hora_fim, domingo = a.domingo, rodape_sair = a.rodape_sair, pular_recentes = a.pular_recentes, atualizado_em = now() where id = a.id;
  end if;
  return jsonb_build_object('ok', true, 'id', a.id);
end; $$;

-- manda já o texto para um número de teste: d = {id, telefone}. Não conta como envio do aviso.
create or replace function ag_x_wa_aviso_teste(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare a ag_wa_avisos; c ag_wa_config; v_tel text := ag_wa_fone(d->>'telefone');
begin
  select * into a from ag_wa_avisos where barbearia_id = b and id = ag_uuid(d->>'id');
  if a.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  select * into c from ag_wa_config where barbearia_id = b;
  if c.barbearia_id is null or c.instancia is null or c.token is null or (c.provedor = 'omni' and coalesce(c.client_token, '') = '') then
    return jsonb_build_object('ok', false, 'motivo', 'sem_conexao'); end if;
  if v_tel is null or not (ag_chave(v_tel) = any(array(select ag_chave(x) from unnest(c.teste_telefones) x))) then
    return jsonb_build_object('ok', false, 'motivo', 'nao_teste'); end if;
  perform ag_wa_por(b, 'teste', null, null, null, v_tel, null,
    ag_wa_aviso_texto(a, (select k.nome from ag_clientes k where k.barbearia_id = b and k.chave = ag_chave(v_tel) limit 1)), now(), now() + interval '10 minutes', true);
  perform ag_wa_cron();
  perform ag_wa_enviar(b);
  return jsonb_build_object('ok', true);
end; $$;

-- d = {id, fazer: iniciar|pausar|continuar|encerrar|apagar}
create or replace function ag_x_wa_aviso_acao(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare a ag_wa_avisos; c ag_wa_config; v_f text := d->>'fazer'; n int;
begin
  perform pg_advisory_xact_lock(hashtext('ag_wa_aviso' || b::text));
  select * into a from ag_wa_avisos where barbearia_id = b and id = ag_uuid(d->>'id') for update;
  if a.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  if (v_f, a.status) not in (('iniciar', 'rascunho'), ('pausar', 'enviando'), ('continuar', 'pausado'), ('encerrar', 'enviando'), ('encerrar', 'pausado'), ('apagar', 'rascunho')) then
    return jsonb_build_object('ok', false, 'motivo', 'aviso_mudou'); end if;
  if v_f = 'apagar' then
    delete from ag_wa_avisos where id = a.id;
    return jsonb_build_object('ok', true); end if;
  if v_f in ('iniciar', 'continuar') then
    select * into c from ag_wa_config where barbearia_id = b;
    if c.barbearia_id is null or c.instancia is null or c.token is null then return jsonb_build_object('ok', false, 'motivo', 'sem_conexao'); end if;
    if not c.ligado then return jsonb_build_object('ok', false, 'motivo', 'aviso_desligado'); end if;
    if c.modo_teste and a.publico <> 'teste' then return jsonb_build_object('ok', false, 'motivo', 'aviso_modo_teste'); end if;
    if exists(select 1 from ag_wa_avisos x where x.barbearia_id = b and x.status = 'enviando') then return jsonb_build_object('ok', false, 'motivo', 'aviso_outro'); end if;
    if v_f = 'iniciar' then
      insert into ag_wa_aviso_para(aviso_id, chave, telefone, nome, ordem)
      select a.id, p.chave, p.telefone, p.nome, row_number() over (order by p.clube desc, p.ultimo desc nulls last, p.chave)
        from ag_wa_aviso_publico(b, a.publico, a.dias, a.pular_recentes) p where p.fora is null on conflict do nothing;
      get diagnostics n = row_count;
      if n = 0 then return jsonb_build_object('ok', false, 'motivo', 'aviso_ninguem'); end if;
    end if;
    update ag_wa_avisos set status = 'enviando', motivo = null, proximo_em = null, iniciado_em = now(), atualizado_em = now() where id = a.id;
    perform ag_wa_cron();
  else
    -- o que está na fila e não saiu volta para a vez dele (pausar) ou não sai mais (encerrar)
    update ag_wa_saida s set status = 'cancelado', motivo = case v_f when 'pausar' then 'aviso pausado' else 'aviso encerrado' end, atualizado_em = now()
      from ag_wa_aviso_para x where x.aviso_id = a.id and s.id = x.saida_id and s.status = 'pendente';
    update ag_wa_aviso_para x set saida_id = null from ag_wa_saida s
     where x.aviso_id = a.id and s.id = x.saida_id and s.status = 'cancelado' and s.motivo = 'aviso pausado';
    update ag_wa_avisos set status = case v_f when 'pausar' then 'pausado' else 'encerrado' end, motivo = null,
      fim_em = case when v_f = 'encerrar' then now() end, atualizado_em = now() where id = a.id;
  end if;
  return jsonb_build_object('ok', true);
end; $$;

-- quem está na lista de um aviso e como ficou
create or replace function ag_x_wa_aviso_lista(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true, 'lista', coalesce(jsonb_agg(jsonb_build_object('nome', x.nome, 'telefone', x.telefone,
           'status', case when x.saida_id = -1 then 'falhou' when x.saida_id is null or s.status in ('pendente', 'expirado') then 'espera' else coalesce(s.status, 'enviado') end,
           'motivo', coalesce(s.motivo, s.erro), 'em', to_char(s.enviado_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI')) order by x.ordem), '[]'::jsonb))
    from ag_wa_aviso_para x join ag_wa_avisos a on a.id = x.aviso_id and a.barbearia_id = b left join ag_wa_saida s on s.id = x.saida_id
   where a.id = ag_uuid(d->>'id') $$;

select ag_acao_nova('wa_avisos', 'dono', p_nota => '066 avisos pelo WhatsApp');
select ag_acao_nova('wa_aviso_publico', 'dono', p_nota => '066 quantos recebem');
select ag_acao_nova('wa_aviso_salvar', 'dono', p_nota => '066');
select ag_acao_nova('wa_aviso_teste', 'dono', p_nota => '066');
select ag_acao_nova('wa_aviso_acao', 'dono', p_nota => '066');
select ag_acao_nova('wa_aviso_lista', 'dono', p_nota => '066');
revoke all on function ag_wa_tick(), ag_wa_avisos_passo(uuid), ag_wa_nome_tipo(text), ag_wa_aviso_texto(ag_wa_avisos, text),
  ag_wa_aviso_publico(uuid, text, int, boolean), ag_wa_aviso_json(ag_wa_avisos) from public, anon, authenticated;
