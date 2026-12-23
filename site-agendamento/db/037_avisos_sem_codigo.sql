-- ============================================================================
-- 037: AVISOS SEM CÓDIGO
--
-- Até aqui, para ligar os avisos no celular o cliente precisava entrar em Meus horários (o código
-- chega pelo WhatsApp). Com o WhatsApp da barbearia fora do ar ninguém conseguia ligar. Agora o botão
-- "Ativar avisos" fica na tela inicial do app e liga só com o número do cliente.
--
-- 1) ag_app_config.sem_codigo (ligado por padrão): o dono escolhe no painel. Desligado, volta a
--    valer só o caminho de Meus horários, e os celulares que ativaram sem código param de receber.
-- 2) ag_app_situacao: o que o site precisa saber sem login (pode ativar? este celular já recebe? de
--    qual número?). ag_app_inscrever_direto: liga os avisos deste celular para um número.
--    ag_app_brinde_direto: o brinde do app para o número deste celular (um brinde por celular).
-- 3) Ver, remarcar e desmarcar (Meus horários) continuam pedindo o código: nada muda ali.
-- 4) Limites de quem ativa sem código: por número, 5 celulares novos por hora e 10 por dia; por
--    endereço de internet, 20 por hora; no máximo 3 celulares sem código por número (os mais antigos
--    saem) e 5 ao todo. Quem entrou com o código nunca sai para dar lugar a um sem código: com 5
--    celulares com código no número, o sem código é recusado (motivo 'cheio').
--    O login de Meus horários (ag_app_inscrever, da 034) passa a seguir a mesma ordem: entre os 5, quem
--    entrou com o código fica antes de quem ativou sem código.
-- 5) ag_app_inscricoes.sem_codigo marca o celular que ligou sem o código. Quando o cliente entra em
--    Meus horários naquele celular, a marca sai sozinha (gatilho).
-- Só mexe em tabelas e funções ag_* do sistema novo. Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- colunas
alter table ag_app_config add column if not exists sem_codigo boolean not null default true;
alter table ag_app_inscricoes add column if not exists sem_codigo boolean not null default false;
alter table ag_app_novos add column if not exists ip_hash text;
alter table ag_app_novos add column if not exists direto boolean not null default false;
create index if not exists ag_app_novos_ip on ag_app_novos(ip_hash, em) where ip_hash is not null;
create index if not exists ag_app_insc_sem_codigo on ag_app_inscricoes(barbearia_id, chave) where ativo and sem_codigo;

-- o login de Meus horários ficou ligado a este celular: deixa de ser "sem código"
create or replace function ag_app_insc_codigo_tg() returns trigger
language plpgsql set search_path = public as $$
begin
  new.sem_codigo := false;
  return new;
end; $$;
drop trigger if exists ag_app_insc_codigo on ag_app_inscricoes;
create trigger ag_app_insc_codigo before insert or update on ag_app_inscricoes
  for each row when (new.sessao_id is not null and new.sem_codigo) execute function ag_app_insc_codigo_tg();

-- ---------------------------------------------------------------- site: situação sem login
-- p_telefone: o número lembrado neste celular (ou o que o cliente digitou); pode vir vazio.
-- p_endpoint: o endereço de avisos deste navegador, se já existir.
create or replace function ag_app_situacao(p_barbearia uuid, p_telefone text default null, p_endpoint text default null)
returns json language plpgsql security definer set search_path = public as $$
declare c ag_app_config; g ag_config; i ag_app_inscricoes; v_pub text; v_pode boolean := false;
        v_ep text := btrim(coalesce(p_endpoint, '')); v_dig text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
        v_ch text; v_ref text; v_direto boolean; v_todos boolean; v_outro boolean := false;
begin
  select * into g from ag_config where barbearia_id = p_barbearia;
  if g.barbearia_id is null then return json_build_object('ok', false, 'motivo', 'barbearia'); end if;
  select * into c from ag_app_config where barbearia_id = p_barbearia;
  v_todos := coalesce(c.modo, 'desligado') = 'todos';
  v_direto := coalesce(c.sem_codigo, false) and coalesce(c.modo, 'desligado') <> 'desligado';
  if length(v_dig) between 10 and 13 and ag_chave(v_dig) ~ '^[1-9]\d{9}$' then v_ch := ag_chave(v_dig); end if;
  if ag_push_endpoint_ok(v_ep) then
    select * into i from ag_app_inscricoes where endpoint = v_ep and barbearia_id = p_barbearia and ativo;
    if i.id is not null and i.visto_em < now() - interval '1 hour' then
      update ag_app_inscricoes set visto_em = now() where id = i.id;
    end if;
  end if;
  -- os avisos deste celular são de outro número: para o número da tela, ainda não está ligado
  v_outro := i.id is not null and v_ch is not null and i.chave <> v_ch;
  -- de quem estamos falando: o número da tela ou, sem ele, o número dos avisos deste celular
  v_ref := coalesce(v_ch, i.chave);
  v_pode := v_direto and case when v_ref is not null then ag_app_libera(p_barbearia, v_ref) else v_todos end;
  if v_pode then select vapid_publica into v_pub from ag_push_sistema where id = 1; end if;
  return json_build_object('ok', true,
    'direto', v_direto,
    'instalar', coalesce(c.convite_instalar, true),
    'ligado', v_todos or v_pode,
    'pode', v_pode and v_pub is not null,
    'publica', v_pub,
    'inscrito', i.id is not null and not v_outro,
    'outro', v_outro,
    -- os 4 últimos números de quem recebe os avisos neste celular (o endereço só este celular conhece)
    'final', case when i.id is not null then right(i.chave, 4) end,
    'avisos', coalesce(i.avisos, true),
    'promo', coalesce(i.promo, false),
    'oferta', case when (v_todos or v_pode)
                        and not exists(select 1 from ag_app_brindes x
                                        where x.barbearia_id = p_barbearia and x.chave = v_ref)
                   then ag_app_oferta(p_barbearia)->>'texto' end,
    'brinde', i.id is not null and not v_outro and exists(select 1 from ag_app_brindes x
                 where x.barbearia_id = p_barbearia and x.chave = i.chave and x.status = 'disponivel'
                   and x.expira_em >= ag_hoje()),
    'grande', coalesce(c.convite_grande, true));
end; $$;

-- ---------------------------------------------------------------- site: ligar os avisos só com o número
-- O mesmo de ag_app_inscrever (034), sem o login de Meus horários. p_promo vazio = o site refazendo sozinho
-- (o navegador trocou o endereço): não manda o aviso de boas-vindas.
create or replace function ag_app_inscrever_direto(p_barbearia uuid, p_telefone text, p_endpoint text, p_p256dh text,
                                                   p_auth text, p_aparelho text default null, p_promo boolean default null)
returns json language plpgsql security definer set search_path = public as $$
declare g ag_config; c ag_app_config; v_ep text := btrim(coalesce(p_endpoint, ''));
        v_dig text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g'); v_ch text;
        v_p text := ag_push_b64u(p_p256dh); v_a text := ag_push_b64u(p_auth);
        v_nome text := left(nullif(btrim(coalesce(p_aparelho, '')), ''), 60);
        v_ant ag_app_inscricoes; v_id bigint; v_novo boolean := false; v_promo boolean; i ag_app_inscricoes;
        v_silencioso boolean := p_promo is null; v_mesmo boolean := false; v_fica boolean := false;
        v_av boolean; v_pem timestamptz; v_ip text := ag_cli_hash(ag_cli_ip());
begin
  if ag_cli_ip() is null then v_ip := null; end if;
  select * into g from ag_config where barbearia_id = p_barbearia;
  if g.barbearia_id is null then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  -- "for share": se o dono está desligando a chave agora, espera ele terminar (e ele espera quem já está ativando)
  select * into c from ag_app_config where barbearia_id = p_barbearia for share;
  if coalesce(c.modo, 'desligado') = 'desligado' then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  -- o dono pede o código: só por Meus horários
  if not coalesce(c.sem_codigo, false) then return json_build_object('ok', false, 'motivo', 'codigo'); end if;
  if length(v_dig) not between 10 and 13 or ag_chave(v_dig) !~ '^[1-9]\d{9}$' then
    return json_build_object('ok', false, 'motivo', 'telefone'); end if;
  v_ch := ag_chave(v_dig);
  if not ag_app_libera(p_barbearia, v_ch) then return json_build_object('ok', false, 'motivo', 'desligado'); end if;
  if not ag_push_endpoint_ok(v_ep) then return json_build_object('ok', false, 'motivo', 'push_endpoint'); end if;
  if v_p !~ '^[A-Za-z0-9_-]{87}$' or v_a !~ '^[A-Za-z0-9_-]{22}$' then
    return json_build_object('ok', false, 'motivo', 'push_chaves'); end if;
  -- endereço de um celular da equipe: não vira de cliente
  if exists(select 1 from ag_push_inscricoes where endpoint = v_ep) then
    return json_build_object('ok', false, 'motivo', 'push_endpoint'); end if;
  perform pg_advisory_xact_lock(hashtext('ag_app|' || p_barbearia || '|' || v_ch));
  select * into v_ant from ag_app_inscricoes where endpoint = v_ep for update;
  v_mesmo := v_ant.id is not null and v_ant.chave = v_ch and v_ant.barbearia_id = p_barbearia;
  -- o celular já recebia os avisos deste número: continua como estava (com ou sem código)
  v_fica := v_mesmo and v_ant.ativo;
  -- o número já tem 5 celulares que entraram com o código: um sem código não tira o lugar de nenhum deles
  if not v_fica and (select count(*) from ag_app_inscricoes
                      where barbearia_id = p_barbearia and chave = v_ch and ativo and not sem_codigo
                        and id is distinct from v_ant.id) >= 5 then
    return json_build_object('ok', false, 'motivo', 'cheio'); end if;
  -- celular que não estava recebendo os avisos deste número (novo ou religando): os limites de quem ativa
  -- sem código (mais apertados que os do login)
  if not v_fica then
    if (select count(*) from ag_app_novos
         where barbearia_id = p_barbearia and chave = v_ch and em > now() - interval '1 hour') >= 10
       or (select count(*) from ag_app_novos
            where barbearia_id = p_barbearia and chave = v_ch and direto and em > now() - interval '1 hour') >= 5
       or (select count(*) from ag_app_novos
            where barbearia_id = p_barbearia and chave = v_ch and direto and em > now() - interval '1 day') >= 10
       or (v_ip is not null and (select count(*) from ag_app_novos
            where ip_hash = v_ip and direto and em > now() - interval '1 hour') >= 20) then
      return json_build_object('ok', false, 'motivo', 'limite'); end if;
    insert into ag_app_novos(barbearia_id, chave, ip_hash, direto) values (p_barbearia, v_ch, v_ip, true);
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
    v_av := true; v_promo := false; v_pem := null;
  end if;
  if v_ant.id is not null then
    update ag_app_inscricoes set barbearia_id = p_barbearia, chave = v_ch,
           sessao_id = case when v_fica then sessao_id end,
           sem_codigo = case when v_fica then sem_codigo else true end,
           p256dh = v_p, auth = v_a,
           aparelho = coalesce(v_nome, aparelho), ativo = true, falhas = 0, ultimo_erro = null,
           visto_em = now(), atualizado_em = now(), avisos = v_av, promo = v_promo, promo_em = v_pem
     where id = v_ant.id returning id into v_id;
  else
    insert into ag_app_inscricoes(barbearia_id, chave, sem_codigo, endpoint, p256dh, auth, aparelho, avisos, promo, promo_em)
    values (p_barbearia, v_ch, true, v_ep, v_p, v_a, v_nome, v_av, v_promo, v_pem)
    returning id into v_id;
  end if;
  -- até 3 celulares sem código por número (os mais antigos saem; este fica)
  update ag_app_inscricoes set ativo = false, atualizado_em = now()
   where id in (select id from ag_app_inscricoes
                 where barbearia_id = p_barbearia and chave = v_ch and ativo and sem_codigo
                 order by (id = v_id) desc, visto_em desc, id desc offset 3);
  -- até 5 celulares por número ao todo: este fica, depois os que entraram com o código, depois os mais recentes
  update ag_app_inscricoes set ativo = false, atualizado_em = now()
   where id in (select id from ag_app_inscricoes
                 where barbearia_id = p_barbearia and chave = v_ch and ativo
                 order by (id = v_id) desc, (not sem_codigo) desc, visto_em desc, id desc offset 5);
  -- confirma que chega (só quando o cliente tocou em Ativar; no máximo 3 por número por hora)
  if v_novo and not v_silencioso
     and not exists(select 1 from ag_app_fila where inscricao_id = v_id and tipo = 'boas_vindas'
                                                and criado_em > now() - interval '10 minutes')
     and (select count(*) from ag_app_fila q
           where q.barbearia_id = p_barbearia and q.chave = v_ch and q.tipo = 'boas_vindas'
             and q.criado_em > now() - interval '1 hour') < 3 then
    insert into ag_app_fila(barbearia_id, inscricao_id, chave, tipo, titulo, texto, url, tag, validade)
    values (p_barbearia, v_id, v_ch, 'boas_vindas', 'Notificações ligadas ✓',
            'Pronto! Os avisos da ' || ag_app_casa(p_barbearia) || ' vão chegar neste celular.', '/', 'app',
            now() + interval '1 hour');
    perform ag_push_acordar();
  end if;
  select * into i from ag_app_inscricoes where id = v_id;
  return json_build_object('ok', true, 'avisos', i.avisos, 'promo', i.promo);
end; $$;

-- ---------------------------------------------------------------- site: o brinde sem login
-- O mesmo de ag_app_brinde (035), para o número dos avisos deste celular. Um brinde por celular: o celular
-- que já contou como instalação de um número não ganha de novo com outro.
create or replace function ag_app_brinde_direto(p_barbearia uuid, p_endpoint text, p_instalado boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare g ag_config; c ag_app_config; i ag_app_inscricoes; bd ag_app_brindes; o jsonb;
        v_ep text := btrim(coalesce(p_endpoint, '')); v_inst boolean := coalesce(p_instalado, false);
        v_novo boolean := false; v_falta text; v_barb uuid; v_k int; v_ja boolean := false;
begin
  select * into g from ag_config where barbearia_id = p_barbearia;
  if g.barbearia_id is null then return json_build_object('ok', false, 'motivo', 'barbearia'); end if;
  select * into c from ag_app_config where barbearia_id = p_barbearia;
  if not coalesce(c.sem_codigo, false) then return json_build_object('ok', false, 'motivo', 'codigo'); end if;
  if ag_push_endpoint_ok(v_ep) then
    select * into i from ag_app_inscricoes where endpoint = v_ep and barbearia_id = p_barbearia and ativo;
  end if;
  o := ag_app_oferta(p_barbearia);
  -- este celular ainda não recebe avisos: só diz o que falta (e só oferece se o app está aberto para todos)
  if i.id is null then
    if coalesce(c.modo, 'desligado') <> 'todos' then o := null; end if;
    return json_build_object('ok', true, 'oferta', o->>'texto', 'dias', (o->>'dias')::int,
      'falta', case when o is null then null when not v_inst then 'instalar' else 'avisos' end,
      'novo', false, 'brinde', null);
  end if;
  select * into bd from ag_app_brindes where barbearia_id = p_barbearia and chave = i.chave;
  -- app desligado para este número: nada novo, mas o brinde que ele já ganhou continua valendo
  if not ag_app_libera(p_barbearia, i.chave) then
    return json_build_object('ok', true, 'oferta', null, 'dias', null, 'falta', null, 'novo', false,
                             'brinde', ag_app_brinde_json(bd));
  end if;
  -- este celular já contou para outro número: não conta nem ganha de novo
  v_ja := exists(select 1 from ag_app_instalacoes
                  where barbearia_id = p_barbearia and inscricao_id = i.id and chave <> i.chave);
  -- abriu como app com os avisos ligados: conta a instalação (uma por número)
  if v_inst and i.avisos and not v_ja
     and not exists(select 1 from ag_app_instalacoes where barbearia_id = p_barbearia and chave = i.chave) then
    select a.barbeiro_id into v_barb from ag_agendamentos a
     where a.barbearia_id = p_barbearia and a.cliente_chave = i.chave and a.data = ag_hoje()
       and a.status in ('confirmado', 'concluido') and a.imp_mes_id is null
     order by a.inicio limit 1;
    insert into ag_app_instalacoes(barbearia_id, chave, inscricao_id, aparelho, barbeiro_id)
    values (p_barbearia, i.chave, i.id, i.aparelho, v_barb)
    on conflict (barbearia_id, chave) do nothing;
  end if;
  if bd.id is null and v_ja then o := null; end if;
  if bd.id is null and o is not null then
    if v_inst and i.avisos then
      insert into ag_app_brindes(barbearia_id, chave, tipo, servico_id, nome, valor, texto, expira_em)
      values (p_barbearia, i.chave, o->>'tipo', ag_uuid(o->>'servico_id'), left(o->>'nome', 80),
              coalesce((o->>'valor')::numeric, 0), left(o->>'texto', 120), ag_hoje() + (o->>'dias')::int)
      on conflict (barbearia_id, chave) do nothing;
      get diagnostics v_k = row_count;
      v_novo := v_k > 0;
      select * into bd from ag_app_brindes where barbearia_id = p_barbearia and chave = i.chave;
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
-- Ligar os avisos pelo login de Meus horários (034). 037: entre os 5 celulares do número, este fica,
-- depois os que entraram com o código e só então os que ativaram sem código (antes era só o mais recente) (base: 034_app_cliente.sql)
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
                 order by (id = v_id) desc, (not sem_codigo) desc, visto_em desc, id desc offset 5);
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

-- App do cliente: o que o painel lê. 037: a chave "sem código" e quantos celulares ativaram assim (base: 034_app_cliente.sql)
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
      'mens_hora', to_char(c.mens_hora, 'HH24:MI'), 'aviso_limite_dia', c.aviso_limite_dia,
      'sem_codigo', c.sem_codigo),
    'wa_teste_telefones', coalesce((select to_jsonb(w.teste_telefones) from ag_wa_config w where w.barbearia_id = b), '[]'::jsonb),
    'pronto', coalesce((select s.vapid_publica is not null from ag_push_sistema s where s.id = 1), false),
    'contagem', ag_app_contagem(b),
    'sem_codigo_aparelhos', (select count(*) from ag_app_inscricoes i
                              where i.barbearia_id = b and i.ativo and i.sem_codigo and (i.avisos or i.promo)),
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

-- App do cliente: salvar. 037: a chave "sem código". Desligando, os celulares que ativaram só com o
-- número param de receber (voltam quando o cliente entrar em Meus horários e ativar de novo) (base: 034_app_cliente.sql)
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
    sem_codigo = coalesce((d->>'sem_codigo')::boolean, sem_codigo),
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
  -- 037: desligou "sem código". Primeiro os celulares, depois a fila (a mesma ordem de ag_app_remover)
  if c.sem_codigo and not coalesce((d->>'sem_codigo')::boolean, true) then
    with x as (update ag_app_inscricoes set ativo = false, atualizado_em = now()
                where barbearia_id = b and ativo and sem_codigo returning id)
    update ag_app_fila f set status = 'anulado', erro = 'desligado'
      from x where f.inscricao_id = x.id and f.status = 'pendente';
  end if;
  -- o que ficou desligado (o app, um tipo de aviso ou um número de teste) e ainda está na fila não sai mais
  perform ag_app_anular_desligados(b);
  return ag_x_app(b, '{}'::jsonb);
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
  return jsonb_build_object('ok', false, 'motivo', 'dados');
end; $$;

-- ---------------------------------------------------------------- permissões
-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
revoke all on function
  ag_app_insc_codigo_tg(), ag_app_situacao(uuid, text, text),
  ag_app_inscrever_direto(uuid, text, text, text, text, text, boolean), ag_app_brinde_direto(uuid, text, boolean),
  ag_x_app(uuid, jsonb), ag_x_app_salvar(uuid, jsonb)
  from public, anon, authenticated;
-- o site chama estas (sem login: valem só enquanto o dono deixa "sem código" ligado)
grant execute on function ag_app_situacao(uuid, text, text),
  ag_app_inscrever_direto(uuid, text, text, text, text, text, boolean), ag_app_brinde_direto(uuid, text, boolean)
  to anon, authenticated;
