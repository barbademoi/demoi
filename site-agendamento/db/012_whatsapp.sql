-- ============================================================================
-- 012: WhatsApp automático pelo número da barbearia (conexão por QR code num
-- gateway; hoje a Z-API). Manda a confirmação, os lembretes, o aviso de horário
-- mudado/desmarcado e o lembrete de cobrança do clube, e lê as respostas do
-- cliente: 1 confirma, 2 quer remarcar, 3 quer desmarcar, SAIR para de receber.
--
-- Vem DESLIGADO e em MODO DE TESTE. Nada sai até o dono ligar no painel.
-- Em modo de teste só os números de teste recebem; o resto fica no histórico
-- como "não enviada (modo de teste)", para conferir textos e horários sem
-- mandar nada para cliente.
--
-- Os dados da conexão (instância, token, Client-Token) ficam numa tabela
-- trancada: o painel nunca recebe o token de volta, só o final dele.
--
-- Envio: o pg_cron chama ag_wa_tick() a cada 30 s (o agendamento do cron só
-- existe enquanto houver conexão cadastrada). Sai no máximo uma mensagem por
-- vez, pelo pg_net, respeitando o horário de envio, o intervalo, o limite do
-- dia e quem pediu SAIR. Os avisos do gateway (resposta do cliente, entregue,
-- lida, desconectou) chegam pela função ag-wa-webhook, que chama ag_wa_receber.
--
-- Só cria tabelas e funções ag_wa_* novas, acrescenta uma coluna em ag_config
-- e gatilhos novos em ag_agendamentos (que nunca travam o agendamento).
-- Pode rodar de novo sem erro.
-- ============================================================================

-- ---------------------------------------------------------------- configuração (trancada)
create table if not exists ag_wa_config(
  barbearia_id      uuid primary key,
  ligado            boolean not null default false,
  modo_teste        boolean not null default true,
  teste_telefones   text[]  not null default '{}',      -- só dígitos
  provedor          text    not null default 'zapi',
  instancia         text,
  token             text,
  client_token      text,
  webhook_chave     text    not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  site_url          text,
  janela_ini        time    not null default '08:00',
  janela_fim        time    not null default '20:00',
  intervalo_seg     int     not null default 40,
  limite_dia        int     not null default 300,
  confirmacao       boolean not null default true,
  lembrete_vespera  boolean not null default true,
  vespera_hora      time    not null default '18:00',
  lembrete_horas    int     not null default 2,          -- horas antes, no dia (0 = não manda)
  avisar_remarcado  boolean not null default true,
  avisar_cancelado  boolean not null default true,
  cobranca_antes    int     not null default 3,          -- dias antes do vencimento (0 = não manda)
  cobranca_no_dia   boolean not null default true,
  cobranca_depois   int     not null default 3,          -- dias depois do vencimento (0 = não manda)
  cobranca_hora     time    not null default '10:00',
  cobranca_rodou    date,
  respostas         boolean not null default true,       -- responde 1, 2, 3, SAIR e VOLTAR sozinho
  cancelar_resposta boolean not null default false,      -- "3" desmarca sozinho (senão só avisa a equipe)
  textos            jsonb   not null default '{}'::jsonb, -- só os textos que o dono mudou
  proximo_envio_em  timestamptz,
  ultimo_envio_em   timestamptz,
  status_conexao    text    not null default 'desconhecido',  -- desconhecido|conectado|desconectado|erro
  status_em         timestamptz,
  status_req        bigint,
  status_pedido_em  timestamptz,
  status_detalhe    text,
  ultimo_erro       text,
  ultimo_erro_em    timestamptz,
  atualizado_em     timestamptz not null default now()
);

-- ---------------------------------------------------------------- fila de saída
create table if not exists ag_wa_saida(
  id            bigint generated always as identity primary key,
  barbearia_id  uuid not null,
  tipo          text not null,      -- confirmacao|lembrete_vespera|lembrete_dia|remarcado|cancelado|cobranca_antes|cobranca_dia|cobranca_atraso|resposta|teste
  ref_id        uuid,               -- agendamento
  ref_txt       text,               -- horário avisado ("aaaa-mm-dd hh:mi") ou cobrança (chave|vencimento|competência)
  unico         text,               -- não manda a mesma coisa duas vezes
  telefone      text not null,      -- só dígitos, com 55
  chave         text not null,      -- DDD + 8 últimos dígitos
  nome          text,
  texto         text,               -- montado na hora do envio (resposta e teste já vêm prontos)
  enviar_em     timestamptz not null default now(),
  validade      timestamptz,        -- passou disso sem sair: expira
  status        text not null default 'pendente',  -- pendente|enviando|enviado|entregue|lido|falhou|cancelado|expirado|pulado
  motivo        text,
  ignora_sair   boolean not null default false,    -- a resposta ao SAIR ainda sai
  tentativas    int not null default 0,
  req_id        bigint,
  msg_id        text,
  erro          text,
  criado_em     timestamptz not null default now(),
  enviado_em    timestamptz,
  atualizado_em timestamptz not null default now()
);
create index if not exists ag_wa_s_fila  on ag_wa_saida(barbearia_id, enviar_em) where status = 'pendente';
create index if not exists ag_wa_s_env   on ag_wa_saida(id) where status = 'enviando';
create index if not exists ag_wa_s_hist  on ag_wa_saida(barbearia_id, id desc);
create index if not exists ag_wa_s_ref   on ag_wa_saida(ref_id) where ref_id is not null;
create index if not exists ag_wa_s_msg   on ag_wa_saida(barbearia_id, msg_id) where msg_id is not null;
create index if not exists ag_wa_s_chave on ag_wa_saida(barbearia_id, chave, enviado_em desc);
create unique index if not exists ag_wa_s_unico on ag_wa_saida(barbearia_id, unico)
  where unico is not null and status in ('pendente','enviando','enviado','entregue','lido');

-- ---------------------------------------------------------------- contatos (SAIR e o "LID" do WhatsApp)
create table if not exists ag_wa_contatos(
  barbearia_id  uuid not null,
  chave         text not null,
  telefone      text,
  lid           text,
  sair          boolean not null default false,
  sair_em       timestamptz,
  atualizado_em timestamptz not null default now(),
  primary key (barbearia_id, chave)
);
create index if not exists ag_wa_c_lid on ag_wa_contatos(barbearia_id, lid) where lid is not null;

-- ---------------------------------------------------------------- respostas recebidas
-- Só guarda os comandos (1, 2, 3, SAIR, VOLTAR). Conversa normal não é gravada.
create table if not exists ag_wa_entrada(
  id             bigint generated always as identity primary key,
  barbearia_id   uuid not null,
  recebido_em    timestamptz not null default now(),
  telefone       text,
  chave          text,
  nome           text,
  texto          text,
  comando        text,        -- confirmar|remarcar|cancelar|sair|voltar
  msg_id         text,
  agendamento_id uuid,
  resultado      text,        -- confirmado|avisado|cancelado|sair|voltar|sem_dono
  visto          boolean not null default false
);
create index if not exists ag_wa_e_b  on ag_wa_entrada(barbearia_id, id desc);
create index if not exists ag_wa_e_ag on ag_wa_entrada(agendamento_id) where agendamento_id is not null;
create unique index if not exists ag_wa_e_msg on ag_wa_entrada(barbearia_id, msg_id) where msg_id is not null;

-- ---------------------------------------------------------------- segurança: nada disso é público
alter table ag_wa_config   enable row level security;
alter table ag_wa_saida    enable row level security;
alter table ag_wa_contatos enable row level security;
alter table ag_wa_entrada  enable row level security;
revoke all on ag_wa_config, ag_wa_saida, ag_wa_contatos, ag_wa_entrada from public, anon, authenticated;

-- o site só precisa saber se mostra o aviso "você vai receber pelo WhatsApp"
alter table ag_config add column if not exists wa_aviso_site boolean not null default false;
grant select (wa_aviso_site) on ag_config to anon, authenticated;

-- configuração da Demôi (desligada, em modo de teste)
insert into ag_wa_config(barbearia_id, site_url)
select c.barbearia_id,
       case when c.barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7' then 'https://demoi-agendamento.vercel.app' end
  from ag_config c
on conflict (barbearia_id) do nothing;

-- ---------------------------------------------------------------- ajudantes
-- telefone para o gateway: só dígitos, com 55
create or replace function ag_wa_fone(p text) returns text
language sql immutable set search_path = public as $$
  select case when length(x) in (10, 11) then '55' || x
              when length(x) in (12, 13) and left(x, 2) = '55' then x end
    from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') x) d $$;

-- telefone escondido para listas: (35) •••••-1234
create or replace function ag_wa_mascara(p text) returns text
language sql immutable set search_path = public as $$
  select case when length(n) >= 10 then '(' || left(n, 2) || ') •••••-' || right(n, 4) else '•••' end
    from (select case when length(x) in (12, 13) and left(x, 2) = '55' then substr(x, 3) else x end n
            from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') x) d) e $$;

create or replace function ag_wa_semana(p date) returns text
language sql immutable set search_path = public as $$
  select (array['domingo','segunda-feira','terça-feira','quarta-feira','quinta-feira','sexta-feira','sábado'])[extract(dow from p)::int + 1] $$;

-- "hoje", "amanhã" ou "quarta-feira, 16/12"
create or replace function ag_wa_quando(p date) returns text
language sql stable set search_path = public as $$
  select case when p = ag_hoje() then 'hoje' when p = ag_hoje() + 1 then 'amanhã'
              else ag_wa_semana(p) || ', ' || to_char(p, 'DD/MM') end $$;

create or replace function ag_wa_brl(v numeric) returns text
language sql immutable set search_path = public as $$
  select 'R$ ' || replace(to_char(coalesce(v, 0), 'FM999999990.00'), '.', ',') $$;

create or replace function ag_wa_pnome(p text) returns text
language sql immutable set search_path = public as $$
  select initcap(split_part(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')), ' ', 1)) $$;

-- texto do cliente sem acento, pontuação e emoji, em minúsculas
create or replace function ag_wa_norm(p text) returns text
language sql immutable set search_path = public as $$
  select btrim(regexp_replace(regexp_replace(
           translate(lower(coalesce(p, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'),
           '[^a-z0-9 ]', ' ', 'g'), '\s+', ' ', 'g')) $$;

-- resposta do cliente vira comando (ou nada, se for conversa normal).
-- O "3" (desmarcar) só vale sozinho ou por extenso: "3 pessoas" não desmarca nada.
create or replace function ag_wa_comando(p text) returns text
language sql immutable set search_path = public as $$
  select case
    when t in ('1','sim','confirmo','confirmado','confirmar','confirma','ok','okay','sim confirmo','confirmo sim','pode confirmar')
      or (t ~ '^1 [a-z ]+$' and length(t) <= 20) then 'confirmar'
    when t in ('2','remarcar','reagendar','remarca','reagenda','quero remarcar','preciso remarcar','trocar horario','mudar horario',
               'trocar o horario','mudar o horario')
      or (t ~ '^2 [a-z ]+$' and length(t) <= 20) then 'remarcar'
    when t in ('3','cancelar','desmarcar','cancela','desmarca','quero cancelar','quero desmarcar','pode cancelar','pode desmarcar')
      then 'cancelar'
    when t in ('sair','parar','pare','stop','descadastrar','nao quero receber','nao quero mais receber','sair da lista') then 'sair'
    when t in ('voltar','voltar a receber','quero receber') then 'voltar'
  end from (select ag_wa_norm(p) t) x $$;

-- troca {variavel} pelo valor; variável que não existe some; arruma espaço antes de pontuação
create or replace function ag_wa_preencher(t text, v jsonb) returns text
language plpgsql immutable set search_path = public as $$
declare k text; r text := coalesce(t, '');
begin
  for k in select jsonb_object_keys(coalesce(v, '{}'::jsonb)) loop
    r := replace(r, '{' || k || '}', coalesce(v->>k, ''));
  end loop;
  r := regexp_replace(r, '\{[a-z_]+\}', '', 'g');
  r := regexp_replace(r, '[ \t]+([,.!?])', '\1', 'g');
  r := regexp_replace(r, ',([!?.])', '\1', 'g');
  r := regexp_replace(r, '[ \t]{2,}', ' ', 'g');
  return btrim(r);
end; $$;

-- textos padrão (o dono muda no painel; o que ele mudou fica em ag_wa_config.textos)
create or replace function ag_wa_padrao(p_tipo text) returns text
language sql immutable set search_path = public as $$
  select case p_tipo
    when 'confirmacao' then
      'Olá, {primeiro_nome}! Seu horário na {barbearia} está confirmado: {dia_semana}, {data}, às {hora}, com {barbeiro} ({servicos}).'
      || E'\n\n' || 'Se precisar mudar, responda 2. Para não receber estas mensagens, responda SAIR.'
    when 'lembrete_vespera' then
      'Oi, {primeiro_nome}! Passando para lembrar do seu horário {quando}, às {hora}, com {barbeiro} na {barbearia}.'
      || E'\n\n' || 'Responda 1 para confirmar, 2 para remarcar ou 3 para desmarcar.'
    when 'lembrete_dia' then
      'Oi, {primeiro_nome}! Seu horário é {quando}, às {hora}, com {barbeiro}. Te esperamos na {barbearia}!'
      || E'\n\n' || 'Responda 1 para confirmar, 2 para remarcar ou 3 para desmarcar.'
    when 'remarcado' then
      'Oi, {primeiro_nome}! Seu horário na {barbearia} mudou para {dia_semana}, {data}, às {hora}, com {barbeiro}. Qualquer dúvida, é só responder aqui.'
    when 'cancelado' then
      'Oi, {primeiro_nome}. Seu horário de {dia_semana}, {data}, às {hora}, com {barbeiro}, foi desmarcado. Para marcar de novo: {link}'
    when 'cancelado_serie' then
      'Oi, {primeiro_nome}. Seus horários fixos de {dia_semana}, às {hora}, com {barbeiro}, a partir de {data}, foram desmarcados. Para marcar de novo: {link}'
    when 'cobranca_antes' then
      'Oi, {primeiro_nome}! A mensalidade do seu plano {plano}, de {valor}, vence {vencimento}. {pagamento}'
    when 'cobranca_dia' then
      'Oi, {primeiro_nome}! A mensalidade do seu plano {plano}, de {valor}, vence hoje. {pagamento}'
    when 'cobranca_atraso' then
      'Oi, {primeiro_nome}! Ainda não encontramos o pagamento da mensalidade do seu plano {plano}, de {valor}, que venceu {vencimento}. {pagamento} Se já pagou, pode desconsiderar.'
    when 'resp_confirmou' then 'Obrigado, {primeiro_nome}! Te esperamos {quando}, às {hora}.'
    when 'resp_remarcar'  then 'Combinado, {primeiro_nome}! Já avisamos a equipe, que vai te chamar aqui para combinar o novo horário.'
    when 'resp_cancelou'  then 'Pronto, {primeiro_nome}: desmarcamos seu horário de {quando}, às {hora}. Quando quiser marcar de novo: {link}'
    when 'resp_cancelar'  then 'Recebemos, {primeiro_nome}! Já avisamos a equipe para desmarcar seu horário de {quando}, às {hora}.'
    when 'resp_sair'      then 'Pronto! Você não vai mais receber nossas mensagens automáticas. Se mudar de ideia, responda VOLTAR.'
    when 'resp_voltar'    then 'Pronto, {primeiro_nome}! Você volta a receber a confirmação e os lembretes dos seus horários.'
    when 'teste'          then 'Teste do WhatsApp automático da {barbearia}. Se esta mensagem chegou, está funcionando!'
  end $$;

create or replace function ag_wa_tipos() returns text[]
language sql immutable set search_path = public as $$
  select array['confirmacao','lembrete_vespera','lembrete_dia','remarcado','cancelado','cancelado_serie',
               'cobranca_antes','cobranca_dia','cobranca_atraso',
               'resp_confirmou','resp_remarcar','resp_cancelou','resp_cancelar','resp_sair','resp_voltar','teste'] $$;

create or replace function ag_wa_texto(c ag_wa_config, p_tipo text) returns text
language sql stable set search_path = public as $$
  select coalesce(nullif(btrim(c.textos->>p_tipo), ''), ag_wa_padrao(p_tipo)) $$;

create or replace function ag_wa_rank(p text) returns int
language sql immutable set search_path = public as $$
  select case p when 'pendente' then 0 when 'enviando' then 1 when 'enviado' then 2
                when 'entregue' then 3 when 'lido' then 4 else 9 end $$;

-- endereço da Z-API (instância e token só têm letras, números, _ e -: conferido ao salvar)
create or replace function ag_wa_url(c ag_wa_config, p_acao text) returns text
language sql stable set search_path = public as $$
  select 'https://api.z-api.io/instances/' || c.instancia || '/token/' || c.token || '/' || p_acao $$;

create or replace function ag_wa_headers(c ag_wa_config) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('Content-Type', 'application/json')
         || case when coalesce(c.client_token, '') <> '' then jsonb_build_object('Client-Token', c.client_token) else '{}'::jsonb end $$;

create or replace function ag_wa_inicio(a ag_agendamentos) returns timestamptz
language sql stable set search_path = public as $$
  select (a.data + a.inicio) at time zone 'America/Sao_Paulo' $$;

create or replace function ag_wa_ref(a ag_agendamentos) returns text
language sql stable set search_path = public as $$
  select a.data::text || ' ' || to_char(a.inicio, 'HH24:MI') $$;

-- variáveis de um horário
create or replace function ag_wa_vars_ag(a ag_agendamentos, c ag_wa_config) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'primeiro_nome', ag_wa_pnome(a.cliente_nome),
    'nome',          btrim(coalesce(a.cliente_nome, '')),
    'dia_semana',    ag_wa_semana(a.data),
    'data',          to_char(a.data, 'DD/MM'),
    'hora',          to_char(a.inicio, 'HH24:MI'),
    'quando',        ag_wa_quando(a.data),
    'barbeiro',      coalesce(ag_n_barb(a.barbeiro_id), ''),
    'servicos',      coalesce(ag_n_servicos(a.id), ''),
    'barbearia',     coalesce((select g.barbearia_nome from ag_config g where g.barbearia_id = a.barbearia_id), ''),
    'link',          coalesce(c.site_url, '')) $$;

-- ---------------------------------------------------------------- pôr na fila
create or replace function ag_wa_por(p_b uuid, p_tipo text, p_ref uuid, p_ref_txt text, p_unico text,
                                     p_tel text, p_nome text, p_texto text, p_quando timestamptz,
                                     p_validade timestamptz, p_ignora_sair boolean default false)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_tel text := ag_wa_fone(p_tel); v_id bigint;
begin
  if v_tel is null then return null; end if;
  insert into ag_wa_saida(barbearia_id, tipo, ref_id, ref_txt, unico, telefone, chave, nome, texto,
                          enviar_em, validade, ignora_sair)
  values (p_b, p_tipo, p_ref, p_ref_txt, p_unico, v_tel, ag_chave(v_tel), left(p_nome, 120), p_texto,
          coalesce(p_quando, now()), p_validade, coalesce(p_ignora_sair, false))
  on conflict (barbearia_id, unico) where unico is not null and status in ('pendente','enviando','enviado','entregue','lido')
  do nothing
  returning id into v_id;
  return v_id;
end; $$;

-- algum aviso sobre esse horário já saiu?
create or replace function ag_wa_avisado(p_ag uuid) returns boolean
language sql stable set search_path = public as $$
  select exists(select 1 from ag_wa_saida s where s.ref_id = p_ag
                   and s.tipo in ('confirmacao','lembrete_vespera','lembrete_dia','remarcado')
                   and s.status in ('enviando','enviado','entregue','lido')) $$;

-- confirmação e lembretes de um horário (a confirmação só quando p_confirmacao)
create or replace function ag_wa_agendar_msgs(p_ag uuid, p_confirmacao boolean) returns void
language plpgsql security definer set search_path = public as $$
declare a ag_agendamentos; c ag_wa_config; v_ini timestamptz; v_t timestamptz; v_ref text;
begin
  select * into a from ag_agendamentos where id = p_ag;
  if a.id is null or a.status <> 'confirmado' then return; end if;
  select * into c from ag_wa_config where barbearia_id = a.barbearia_id;
  if c.barbearia_id is null or not c.ligado then return; end if;
  v_ini := ag_wa_inicio(a);
  if v_ini <= now() then return; end if;
  v_ref := ag_wa_ref(a);
  -- confirmação: série que repete toda semana ganha uma só (a da primeira data)
  if p_confirmacao and c.confirmacao and v_ini > now() + interval '30 minutes'
     and not exists(select 1 from ag_agendamentos x
                     where a.recorrencia_id is not null and x.recorrencia_id = a.recorrencia_id and x.id <> a.id
                       and x.status = 'confirmado' and (x.data, x.inicio) < (a.data, a.inicio)) then
    perform ag_wa_por(a.barbearia_id, 'confirmacao', a.id, v_ref, 'conf:' || a.id, a.cliente_telefone, a.cliente_nome,
                      null, now() + interval '1 minute', v_ini - interval '30 minutes');
  end if;
  -- lembrete na véspera (só se cair pelo menos 2 h depois de agora: não emenda com a confirmação)
  if c.lembrete_vespera then
    v_t := ((a.data - 1) + c.vespera_hora) at time zone 'America/Sao_Paulo';
    if v_t >= now() + interval '2 hours' then
      perform ag_wa_por(a.barbearia_id, 'lembrete_vespera', a.id, v_ref, 'lv:' || a.id || ':' || v_ref,
                        a.cliente_telefone, a.cliente_nome, null, v_t, v_ini - interval '3 hours');
    end if;
  end if;
  -- lembrete no dia, X horas antes
  if c.lembrete_horas > 0 then
    v_t := v_ini - make_interval(hours => c.lembrete_horas);
    if v_t >= now() + interval '2 hours' then
      perform ag_wa_por(a.barbearia_id, 'lembrete_dia', a.id, v_ref, 'ld:' || a.id || ':' || v_ref,
                        a.cliente_telefone, a.cliente_nome, null, v_t, v_ini - interval '20 minutes');
    end if;
  end if;
end; $$;

-- lembretes de novo para os próximos horários (ao ligar ou ao mudar a hora do lembrete)
create or replace function ag_wa_reprogramar(p_b uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_id uuid; n int := 0;
begin
  update ag_wa_saida set status = 'cancelado', motivo = 'hora do lembrete mudou', atualizado_em = now()
   where barbearia_id = p_b and status = 'pendente' and tipo in ('lembrete_vespera','lembrete_dia');
  for v_id in select a.id from ag_agendamentos a
               where a.barbearia_id = p_b and a.status = 'confirmado' and a.data >= ag_hoje() loop
    perform ag_wa_agendar_msgs(v_id, false);
    n := n + 1;
  end loop;
  return n;
end; $$;

-- cliente voltou a receber: lembretes dos próximos horários dele de novo
create or replace function ag_wa_relembrar(p_b uuid, p_chave text) returns int
language plpgsql security definer set search_path = public as $$
declare v_id uuid; n int := 0;
begin
  for v_id in select a.id from ag_agendamentos a
               where a.barbearia_id = p_b and a.cliente_chave = p_chave and a.status = 'confirmado' and a.data >= ag_hoje() loop
    perform ag_wa_agendar_msgs(v_id, false);
    n := n + 1;
  end loop;
  return n;
end; $$;

-- ---------------------------------------------------------------- gatilhos nos agendamentos
-- agendamento novo: roda no fim da operação (os serviços já foram gravados)
create or replace function ag_wa_tg_novo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    perform ag_wa_agendar_msgs(new.id, true);
  exception when others then null;      -- o WhatsApp nunca trava o agendamento
  end;
  return null;
end; $$;

-- cancelou, faltou, concluiu, voltou (desfazer) ou mudou de horário
create or replace function ag_wa_tg_upd() returns trigger
language plpgsql security definer set search_path = public as $$
declare c ag_wa_config; v_ini timestamptz; v_ref text; v_mudou boolean; v_unico text;
begin
  begin
    select * into c from ag_wa_config where barbearia_id = new.barbearia_id;
    if c.barbearia_id is null then return null; end if;
    v_mudou := (new.data, new.inicio, new.barbeiro_id) is distinct from (old.data, old.inicio, old.barbeiro_id);
    -- o que estava esperando para sair não vale mais
    if (old.status = 'confirmado' and new.status <> 'confirmado') or (v_mudou and new.status = 'confirmado') then
      update ag_wa_saida
         set status = 'cancelado', atualizado_em = now(),
             motivo = case when new.status = 'confirmado' then 'horário mudou'
                           when new.status = 'cancelado' then 'horário desmarcado'
                           when new.status = 'nao_compareceu' then 'cliente faltou'
                           else 'atendimento concluído' end
       where ref_id = new.id and status = 'pendente'
         and tipo in ('confirmacao','lembrete_vespera','lembrete_dia','remarcado');
    end if;
    if not c.ligado then return null; end if;
    v_ini := ag_wa_inicio(new);
    v_ref := ag_wa_ref(new);

    if new.status = 'cancelado' and old.status = 'confirmado' then
      -- avisa que desmarcou (2 min de folga para o "Desfazer"); a resposta "3" já responde sozinha
      if c.avisar_cancelado and v_ini > now() and coalesce(current_setting('ag.wa_silencio', true), '') <> 'on'
         and (ag_wa_avisado(new.id) or new.criado_em < now() - interval '10 minutes') then
        v_unico := case when new.recorrencia_id is not null
                        then 'can:serie:' || new.recorrencia_id || ':' || txid_current()
                        else 'can:' || new.id || ':' || txid_current() end;
        perform ag_wa_por(new.barbearia_id, 'cancelado', new.id, v_ref, v_unico, new.cliente_telefone, new.cliente_nome,
                          null, now() + interval '2 minutes', v_ini);
      end if;

    elsif new.status = 'confirmado' and old.status <> 'confirmado' then
      -- voltou (desfazer): o aviso de cancelamento que ainda não saiu fica sem efeito
      update ag_wa_saida set status = 'cancelado', motivo = 'o horário voltou', atualizado_em = now()
       where ref_id = new.id and status = 'pendente' and tipo = 'cancelado';
      -- se o cliente já tinha recebido "desmarcado", confirma de novo
      if c.confirmacao and v_ini > now() + interval '30 minutes'
         and exists(select 1 from ag_wa_saida s where s.ref_id = new.id and s.tipo = 'cancelado'
                       and s.status in ('enviando','enviado','entregue','lido')) then
        perform ag_wa_por(new.barbearia_id, 'confirmacao', new.id, v_ref, 'conf:' || new.id || ':' || txid_current(),
                          new.cliente_telefone, new.cliente_nome, null, now() + interval '1 minute', v_ini - interval '30 minutes');
      end if;
      perform ag_wa_agendar_msgs(new.id, false);

    elsif v_mudou and new.status = 'confirmado' then
      if v_ini > now() + interval '30 minutes' then
        if ag_wa_avisado(new.id) then
          -- o cliente já sabia do horário antigo: avisa a mudança
          if c.avisar_remarcado then
            perform ag_wa_por(new.barbearia_id, 'remarcado', new.id, v_ref,
                              'rem:' || new.id || ':' || v_ref || ':' || new.barbeiro_id,
                              new.cliente_telefone, new.cliente_nome, null, now() + interval '2 minutes',
                              v_ini - interval '30 minutes');
          end if;
        elsif c.confirmacao then
          -- ainda não tinha saído nada: manda a confirmação já com o horário novo
          perform ag_wa_por(new.barbearia_id, 'confirmacao', new.id, v_ref, 'conf:' || new.id || ':' || v_ref,
                            new.cliente_telefone, new.cliente_nome, null, now() + interval '1 minute',
                            v_ini - interval '30 minutes');
        end if;
      end if;
      perform ag_wa_agendar_msgs(new.id, false);
    end if;
  exception when others then null;      -- nunca trava a operação do painel
  end;
  return null;
end; $$;

drop trigger if exists ag_wa_ag_novo on ag_agendamentos;
create constraint trigger ag_wa_ag_novo after insert on ag_agendamentos
  deferrable initially deferred for each row execute function ag_wa_tg_novo();
drop trigger if exists ag_wa_ag_upd on ag_agendamentos;
create trigger ag_wa_ag_upd after update of status, data, inicio, barbeiro_id on ag_agendamentos
  for each row execute function ag_wa_tg_upd();

-- ---------------------------------------------------------------- cobrança do clube (uma vez por dia)
-- Só para quem paga direto à barbearia (cobrança "manual"); quem paga no Agenda Serviço recebe de lá.
create or replace function ag_wa_cobrancas(p_b uuid) returns int
language plpgsql security definer set search_path = public as $$
declare c ag_wa_config; r record; v_tipo text; v_hoje date := ag_hoje(); n int := 0;
begin
  select * into c from ag_wa_config where barbearia_id = p_b;
  if c.barbearia_id is null or not c.ligado or c.cobranca_rodou is not distinct from v_hoje
     or ag_agora()::time < c.cobranca_hora then return 0; end if;
  update ag_wa_config set cobranca_rodou = v_hoje where barbearia_id = p_b;
  for r in select x.* from ag_cob_ciclos(p_b, v_hoje - greatest(c.cobranca_depois, 0), v_hoje + greatest(c.cobranca_antes, 0)) x
            where x.tipo = 'mensalidade' and x.cobranca = 'manual' and x.status in ('aberta','vencida')
              and x.assinante_status in ('ativo','inadimplente') loop
    v_tipo := case when c.cobranca_antes > 0 and r.vencimento = v_hoje + c.cobranca_antes then 'cobranca_antes'
                   when c.cobranca_no_dia and r.vencimento = v_hoje then 'cobranca_dia'
                   when c.cobranca_depois > 0 and r.vencimento = v_hoje - c.cobranca_depois then 'cobranca_atraso' end;
    continue when v_tipo is null;
    if ag_wa_por(p_b, v_tipo, null, r.chave || '|' || r.vencimento || '|' || coalesce(r.competencia::text, ''),
                 'cob:' || v_tipo || ':' || r.chave || ':' || r.vencimento, r.telefone, r.nome, null, now(),
                 (v_hoje + c.janela_fim) at time zone 'America/Sao_Paulo') is not null then
      n := n + 1;
    end if;
  end loop;
  return n;
end; $$;

-- ---------------------------------------------------------------- texto na hora do envio
-- null = a mensagem não vale mais (horário mudou, foi desmarcado, a cobrança foi paga...)
create or replace function ag_wa_montar(s ag_wa_saida) returns text
language plpgsql stable security definer set search_path = public as $$
declare a ag_agendamentos; c ag_wa_config; v jsonb; v_tipo text := s.tipo; n int; v_de date;
        r record; v_chave text; v_venc date; v_comp date; v_link text;
begin
  if s.texto is not null then return s.texto; end if;
  select * into c from ag_wa_config where barbearia_id = s.barbearia_id;
  if s.tipo in ('confirmacao','lembrete_vespera','lembrete_dia','remarcado','cancelado') then
    select * into a from ag_agendamentos where id = s.ref_id;
    if a.id is null then return null; end if;
    if s.tipo = 'cancelado' then
      if a.status <> 'cancelado' then return null; end if;
      v := ag_wa_vars_ag(a, c);
      -- vários horários da mesma série desmarcados juntos: um aviso só
      if a.recorrencia_id is not null then
        select count(*), min(x.data) into n, v_de from ag_agendamentos x
         where x.recorrencia_id = a.recorrencia_id and x.status = 'cancelado' and x.cancelado_em = a.cancelado_em;
        if n > 1 then
          v_tipo := 'cancelado_serie';
          v := v || jsonb_build_object('data', to_char(v_de, 'DD/MM'), 'dia_semana', ag_wa_semana(v_de));
        end if;
      end if;
    else
      if a.status <> 'confirmado' or ag_wa_inicio(a) <= now() or s.ref_txt is distinct from ag_wa_ref(a) then
        return null; end if;
      v := ag_wa_vars_ag(a, c);
    end if;
  elsif s.tipo in ('cobranca_antes','cobranca_dia','cobranca_atraso') then
    v_chave := split_part(s.ref_txt, '|', 1);
    begin
      v_venc := split_part(s.ref_txt, '|', 2)::date;
      v_comp := nullif(split_part(s.ref_txt, '|', 3), '')::date;
    exception when others then return null;
    end;
    select x.* into r from ag_cob_ciclos(s.barbearia_id, v_venc, v_venc, v_chave) x
     where x.tipo = 'mensalidade' and x.vencimento = v_venc and x.cobranca = 'manual'
       and x.status in ('aberta','vencida') and x.competencia is not distinct from v_comp
     limit 1;
    if r.chave is null then return null; end if;
    v_link := ag_link_pagamento(s.barbearia_id, v_chave);
    v := jsonb_build_object(
      'primeiro_nome', ag_wa_pnome(r.nome), 'nome', btrim(coalesce(r.nome, '')),
      'plano', coalesce(r.plano, 'do clube'), 'valor', ag_wa_brl(r.valor), 'vencimento', to_char(r.vencimento, 'DD/MM'),
      'link_pagamento', coalesce(v_link, ''),
      'pagamento', case when v_link is not null then 'Para pagar: ' || v_link else 'Você pode pagar na barbearia.' end,
      'barbearia', coalesce((select g.barbearia_nome from ag_config g where g.barbearia_id = s.barbearia_id), ''),
      'link', coalesce(c.site_url, ''));
  else
    return null;
  end if;
  return ag_wa_preencher(ag_wa_texto(c, v_tipo), v);
end; $$;

-- ---------------------------------------------------------------- conexão (status da Z-API)
create or replace function ag_wa_status_pedir(p_b uuid, p_forcar boolean default false) returns boolean
language plpgsql security definer set search_path = public as $$
declare c ag_wa_config; v_req bigint;
begin
  select * into c from ag_wa_config where barbearia_id = p_b;
  if c.barbearia_id is null or c.instancia is null or c.token is null then return false; end if;
  if not p_forcar and c.status_pedido_em is not null and c.status_pedido_em > now() - interval '5 minutes' then
    return false; end if;
  v_req := net.http_get(url := ag_wa_url(c, 'status'), headers := ag_wa_headers(c), timeout_milliseconds := 15000);
  update ag_wa_config set status_req = v_req, status_pedido_em = now() where barbearia_id = p_b;
  return true;
end; $$;

-- muda o estado da conexão; avisa no painel quando cai (só se estiver ligado)
create or replace function ag_wa_conexao_mudou(p_b uuid, p_status text, p_detalhe text) returns void
language plpgsql security definer set search_path = public as $$
declare c ag_wa_config;
begin
  select * into c from ag_wa_config where barbearia_id = p_b for update;
  if c.barbearia_id is null then return; end if;
  update ag_wa_config set status_conexao = p_status, status_em = now(), status_detalhe = left(p_detalhe, 300)
   where barbearia_id = p_b;
  if c.ligado and p_status in ('desconectado','erro') and c.status_conexao is distinct from p_status then
    perform ag_n_add(p_b, 'whatsapp',
      case when p_status = 'erro' then 'WhatsApp: confira a conexão' else 'WhatsApp desconectado' end, null,
      case when p_status = 'erro' then 'A Z-API recusou os dados da conexão. Abra o painel > WhatsApp.'
           else 'As mensagens automáticas estão paradas. Leia o QR code de novo na Z-API.' end,
      null, null, null, null);
  end if;
end; $$;

create or replace function ag_wa_conferir_status(p_b uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c ag_wa_config; r record; j jsonb;
begin
  select * into c from ag_wa_config where barbearia_id = p_b;
  if c.status_req is null then return; end if;
  select * into r from net._http_response where id = c.status_req;
  if r.id is null then
    if c.status_pedido_em < now() - interval '2 minutes' then
      update ag_wa_config set status_req = null, ultimo_erro = 'A Z-API não respondeu ao conferir a conexão.', ultimo_erro_em = now()
       where barbearia_id = p_b;
    end if;
    return;
  end if;
  update ag_wa_config set status_req = null where barbearia_id = p_b;
  begin j := r.content::jsonb; exception when others then j := null; end;
  if r.status_code between 200 and 299 and j is not null and j ? 'connected' then
    if coalesce((j->>'connected')::boolean, false) then
      perform ag_wa_conexao_mudou(p_b, 'conectado', null);
    else
      perform ag_wa_conexao_mudou(p_b, 'desconectado', j->>'error');
    end if;
  elsif r.status_code in (400, 401, 403, 404) then
    perform ag_wa_conexao_mudou(p_b, 'erro', coalesce(j->>'error', j->>'message', 'código ' || r.status_code));
  else
    update ag_wa_config set ultimo_erro = left('Falha ao conferir a conexão: ' || coalesce(r.error_msg, j->>'error', 'código ' || r.status_code::text, 'sem resposta'), 300),
                            ultimo_erro_em = now()
     where barbearia_id = p_b;
  end if;
end; $$;

-- ---------------------------------------------------------------- resposta dos envios
create or replace function ag_wa_conferir() returns int
language plpgsql security definer set search_path = public as $$
declare s ag_wa_saida; r record; j jsonb; v_msg text; n int := 0; v_b uuid;
begin
  for s in select * from ag_wa_saida where status = 'enviando' order by id limit 300 loop
    select * into r from net._http_response where id = s.req_id;
    if r.id is null then
      if s.enviado_em < now() - interval '10 minutes' then
        update ag_wa_saida set status = 'falhou', motivo = 'a Z-API não respondeu', atualizado_em = now() where id = s.id;
      end if;
      continue;
    end if;
    n := n + 1;
    begin j := r.content::jsonb; exception when others then j := null; end;
    v_msg := coalesce(j->>'messageId', j->>'id');
    if r.status_code between 200 and 299 and v_msg is not null then
      update ag_wa_saida set status = 'enviado', msg_id = v_msg, erro = null, atualizado_em = now() where id = s.id;
    elsif (r.status_code in (429, 500, 502, 503, 504) or (r.status_code is null and not coalesce(r.timed_out, false)))
          and s.tentativas < 3 then
      update ag_wa_saida set status = 'pendente', enviar_em = now() + make_interval(mins => power(2, s.tentativas)::int),
                             erro = left(coalesce(r.error_msg, j->>'error', 'código ' || r.status_code::text, 'falha'), 300),
                             atualizado_em = now()
       where id = s.id;
    else
      update ag_wa_saida
         set status = 'falhou', atualizado_em = now(),
             motivo = case when coalesce(r.timed_out, false) then 'sem resposta (pode ter chegado)' end,
             erro = left(coalesce(j->>'error', j->>'message', r.error_msg, r.content, 'código ' || r.status_code::text), 300)
       where id = s.id;
      if r.status_code in (401, 403) then
        perform ag_wa_conexao_mudou(s.barbearia_id, 'erro', coalesce(j->>'error', 'código ' || r.status_code));
      end if;
    end if;
  end loop;
  for v_b in select barbearia_id from ag_wa_config where status_req is not null loop
    perform ag_wa_conferir_status(v_b);
  end loop;
  return n;
end; $$;

-- ---------------------------------------------------------------- envio (no máximo uma por vez)
create or replace function ag_wa_enviar(p_b uuid) returns int
language plpgsql security definer set search_path = public as $$
declare c ag_wa_config; s ag_wa_saida; v_txt text; v_req bigint; v_local timestamp := ag_agora();
        v_hoje0 timestamptz; v_janela boolean; v_teste text[]; i int;
begin
  select * into c from ag_wa_config where barbearia_id = p_b;
  if c.barbearia_id is null or c.instancia is null or c.token is null then return 0; end if;
  if c.status_conexao in ('desconectado','erro') then return 0; end if;
  v_janela := v_local::time >= c.janela_ini and v_local::time < c.janela_fim;
  v_hoje0 := ag_hoje()::timestamp at time zone 'America/Sao_Paulo';
  v_teste := array(select ag_chave(x) from unnest(c.teste_telefones) x);
  for i in 1..60 loop
    select * into s from ag_wa_saida
     where barbearia_id = p_b and status = 'pendente' and enviar_em <= now()
       and (c.ligado or tipo = 'teste')
       and (v_janela or tipo in ('resposta','teste'))
     order by coalesce(validade, enviar_em + interval '1 day'), enviar_em, id
     limit 1 for update skip locked;
    if s.id is null then return 0; end if;
    -- não sai, sem gastar o intervalo
    if c.modo_teste and not (s.chave = any(v_teste)) then
      update ag_wa_saida set status = 'pulado', motivo = 'modo de teste', atualizado_em = now() where id = s.id;
      continue;
    end if;
    if not s.ignora_sair and exists(select 1 from ag_wa_contatos k where k.barbearia_id = p_b and k.chave = s.chave and k.sair) then
      update ag_wa_saida set status = 'pulado', motivo = 'pediu SAIR', atualizado_em = now() where id = s.id;
      continue;
    end if;
    v_txt := ag_wa_montar(s);
    if v_txt is null or btrim(v_txt) = '' then
      update ag_wa_saida set status = 'cancelado', motivo = 'não vale mais', atualizado_em = now() where id = s.id;
      continue;
    end if;
    if s.tipo <> 'teste' and (select count(*) from ag_wa_saida x
                                where x.barbearia_id = p_b and x.chave = s.chave and x.enviado_em >= v_hoje0
                                  and x.status in ('enviando','enviado','entregue','lido','falhou')) >= 8 then
      update ag_wa_saida set status = 'pulado', motivo = 'limite de 8 mensagens por cliente no dia', atualizado_em = now() where id = s.id;
      continue;
    end if;
    -- daqui para baixo sai de verdade: respeita o intervalo e o limite do dia
    if c.proximo_envio_em is not null and c.proximo_envio_em > now() then return 0; end if;
    if (select count(*) from ag_wa_saida x where x.barbearia_id = p_b and x.enviado_em >= v_hoje0
          and x.status in ('enviando','enviado','entregue','lido','falhou')) >= c.limite_dia then
      update ag_wa_config set ultimo_erro = 'Chegou no limite de ' || c.limite_dia || ' mensagens do dia. O resto sai amanhã (se ainda valer).',
                              ultimo_erro_em = now()
       where barbearia_id = p_b and (ultimo_erro_em is null or ultimo_erro_em < v_hoje0 or ultimo_erro not like 'Chegou no limite%');
      return 0;
    end if;
    v_req := net.http_post(url := ag_wa_url(c, 'send-text'),
                           body := jsonb_build_object('phone', s.telefone, 'message', v_txt,
                                                      'delayTyping', 1 + floor(random() * 4)::int),
                           headers := ag_wa_headers(c), timeout_milliseconds := 20000);
    update ag_wa_saida set status = 'enviando', texto = v_txt, req_id = v_req, tentativas = tentativas + 1,
                           enviado_em = now(), erro = null, atualizado_em = now()
     where id = s.id;
    update ag_wa_config
       set proximo_envio_em = now() + make_interval(secs => greatest(c.intervalo_seg, 15) * (0.7 + random() * 0.8)),
           ultimo_envio_em = now()
     where barbearia_id = p_b;
    return 1;
  end loop;
  return 0;
end; $$;

-- ---------------------------------------------------------------- limpeza (uma vez por dia, de madrugada)
create or replace function ag_wa_limpar() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from ag_wa_saida where criado_em < now() - interval '180 days' and status <> 'pendente';
  delete from ag_wa_entrada where recebido_em < now() - interval '180 days';
  -- registro das rodadas do cron: só as do próprio ag-wa-tick
  if exists(select 1 from pg_extension where extname = 'pg_cron') then
    execute $q$delete from cron.job_run_details
                where jobid in (select jobid from cron.job where jobname = 'ag-wa-tick')
                  and end_time < now() - interval '1 day'$q$;
  end if;
end; $$;

-- ---------------------------------------------------------------- a rodada (pg_cron, a cada 30 s)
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

-- liga o cron só enquanto houver conexão cadastrada ou WhatsApp ligado
create or replace function ag_wa_cron() returns text
language plpgsql security definer set search_path = public as $$
declare v_precisa boolean; v_tem boolean;
begin
  if not exists(select 1 from pg_extension where extname = 'pg_cron') then return 'sem_cron'; end if;
  v_precisa := exists(select 1 from ag_wa_config where ligado or (instancia is not null and token is not null));
  execute $q$select exists(select 1 from cron.job where jobname = 'ag-wa-tick')$q$ into v_tem;
  if v_precisa and not v_tem then
    execute $q$select cron.schedule('ag-wa-tick', '30 seconds', 'select public.ag_wa_tick()')$q$;
    return 'ligado';
  elsif not v_precisa and v_tem then
    execute $q$select cron.unschedule('ag-wa-tick')$q$;
    return 'desligado';
  end if;
  return case when v_tem then 'ligado' else 'desligado' end;
end; $$;

-- ---------------------------------------------------------------- avisos que chegam do gateway
create or replace function ag_wa_rec_status(c ag_wa_config, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_novo text; v_ids text[];
begin
  v_novo := case upper(coalesce(p->>'status', ''))
              when 'SENT' then 'enviado' when 'RECEIVED' then 'entregue' when 'DELIVERED' then 'entregue'
              when 'READ' then 'lido' when 'PLAYED' then 'lido' end;
  if v_novo is null then return; end if;
  v_ids := array(select jsonb_array_elements_text(case when jsonb_typeof(p->'ids') = 'array' then p->'ids' else '[]'::jsonb end));
  if p->>'messageId' is not null then v_ids := v_ids || (p->>'messageId'); end if;
  if p->>'id' is not null then v_ids := v_ids || (p->>'id'); end if;
  if cardinality(v_ids) = 0 then return; end if;
  update ag_wa_saida set status = v_novo, atualizado_em = now()
   where barbearia_id = c.barbearia_id and msg_id = any(v_ids) and ag_wa_rank(status) < ag_wa_rank(v_novo);
end; $$;

-- guarda o número e o LID de quem respondeu (para reconhecer quando vier só o LID)
create or replace function ag_wa_guardar_contato(p_b uuid, p_chave text, p_fone text, p_lid text) returns void
language sql security definer set search_path = public as $$
  insert into ag_wa_contatos(barbearia_id, chave, telefone, lid) values (p_b, p_chave, p_fone, p_lid)
  on conflict (barbearia_id, chave) do update
     set telefone = coalesce(excluded.telefone, ag_wa_contatos.telefone),
         lid = coalesce(excluded.lid, ag_wa_contatos.lid), atualizado_em = now() $$;

-- resposta do cliente
create or replace function ag_wa_rec_msg(c ag_wa_config, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_txt text; v_cmd text; v_fone text; v_lid text; v_chave text; v_nome text; v_msg text; v_ref text; v_x text;
        v_ag uuid; a ag_agendamentos; v_ini timestamptz; v_eid bigint; v_res text; v_resp text; v_canc int;
        v_cli text; v_citou boolean := false; v_futuros int;
begin
  if coalesce((p->>'fromMe')::boolean, false) or coalesce((p->>'isGroup')::boolean, false)
     or coalesce((p->>'isNewsletter')::boolean, false) or coalesce((p->>'broadcast')::boolean, false)
     or coalesce((p->>'isStatusReply')::boolean, false) then return; end if;
  v_txt := coalesce(p#>>'{text,message}', p#>>'{buttonsResponseMessage,message}', p#>>'{listResponseMessage,title}', '');
  v_cmd := ag_wa_comando(v_txt);
  if v_cmd is null then return; end if;            -- conversa normal: nada é gravado
  v_msg := nullif(left(coalesce(p->>'messageId', ''), 120), '');
  v_nome := left(nullif(btrim(coalesce(p->>'senderName', p->>'chatName', '')), ''), 80);
  -- quem mandou: o número, ou o "LID" que o WhatsApp às vezes manda no lugar dele
  foreach v_x in array array[p->>'phone', p->>'senderPhone', p->>'participantPhone'] loop
    if v_x ~ '^\d{10,13}$' then v_fone := ag_wa_fone(v_x); end if;
    exit when v_fone is not null;
  end loop;
  v_lid := nullif(left(coalesce(p->>'senderLid', p->>'chatLid',
                                case when p->>'phone' like '%@lid' then p->>'phone' end, ''), 80), '');
  if v_fone is not null then
    v_chave := ag_chave(v_fone);
  elsif v_lid is not null then
    select k.chave, k.telefone into v_chave, v_fone from ag_wa_contatos k
     where k.barbearia_id = c.barbearia_id and k.lid = v_lid limit 1;
  end if;
  if v_chave is null then
    -- não sabemos quem é: só fica registrado o que pede alguém da equipe olhar
    if v_cmd in ('sair','remarcar','cancelar') then
      insert into ag_wa_entrada(barbearia_id, nome, texto, comando, msg_id, resultado)
      values (c.barbearia_id, v_nome, left(v_txt, 200), v_cmd, v_msg, 'sem_dono')
      on conflict (barbearia_id, msg_id) where msg_id is not null do nothing;
    end if;
    return;
  end if;
  select coalesce(nullif(btrim(k.nome), ''), v_nome) into v_cli from ag_clientes k
   where k.barbearia_id = c.barbearia_id and k.chave = v_chave limit 1;
  v_cli := coalesce(v_cli, v_nome);

  -- SAIR / VOLTAR: vale sempre
  if v_cmd in ('sair','voltar') then
    insert into ag_wa_entrada(barbearia_id, telefone, chave, nome, texto, comando, msg_id, resultado, visto)
    values (c.barbearia_id, v_fone, v_chave, v_cli, left(v_txt, 200), v_cmd, v_msg, v_cmd, true)
    on conflict (barbearia_id, msg_id) where msg_id is not null do nothing
    returning id into v_eid;
    if v_eid is null then return; end if;          -- aviso repetido
    insert into ag_wa_contatos(barbearia_id, chave, telefone, lid, sair, sair_em)
    values (c.barbearia_id, v_chave, v_fone, v_lid, v_cmd = 'sair', case when v_cmd = 'sair' then now() end)
    on conflict (barbearia_id, chave) do update
       set telefone = coalesce(excluded.telefone, ag_wa_contatos.telefone), lid = coalesce(excluded.lid, ag_wa_contatos.lid),
           sair = excluded.sair, sair_em = excluded.sair_em, atualizado_em = now();
    if v_cmd = 'sair' then
      update ag_wa_saida set status = 'pulado', motivo = 'pediu SAIR', atualizado_em = now()
       where barbearia_id = c.barbearia_id and chave = v_chave and status = 'pendente' and not ignora_sair;
    else
      perform ag_wa_relembrar(c.barbearia_id, v_chave);
    end if;
    if c.respostas and v_fone is not null then
      perform ag_wa_por(c.barbearia_id, 'resposta', null, v_cmd, 'resp:' || coalesce(v_msg, v_eid::text), v_fone, v_cli,
        ag_wa_preencher(ag_wa_texto(c, 'resp_' || v_cmd), jsonb_build_object('primeiro_nome', ag_wa_pnome(v_cli),
          'barbearia', coalesce((select g.barbearia_nome from ag_config g where g.barbearia_id = c.barbearia_id), ''),
          'link', coalesce(c.site_url, ''))),
        now(), now() + interval '30 minutes', true);
    end if;
    return;
  end if;

  -- 1, 2 ou 3: de qual horário? O da mensagem citada. Sem citar, o da última
  -- mensagem automática das últimas 48 h (de um horário que ainda vale).
  v_ref := nullif(coalesce(p->>'referenceMessageId', p#>>'{quotedMessage,messageId}'), '');
  if v_ref is not null then
    select s.ref_id into v_ag from ag_wa_saida s
     where s.barbearia_id = c.barbearia_id and s.msg_id = v_ref and s.chave = v_chave and s.ref_id is not null
       and s.tipo in ('confirmacao','lembrete_vespera','lembrete_dia','remarcado') limit 1;
    v_citou := v_ag is not null;
  end if;
  if not v_citou then
    select s.ref_id into v_ag from ag_wa_saida s join ag_agendamentos x on x.id = s.ref_id
     where s.barbearia_id = c.barbearia_id and s.chave = v_chave
       and s.tipo in ('confirmacao','lembrete_vespera','lembrete_dia','remarcado')
       and s.status in ('enviado','entregue','lido') and s.enviado_em > now() - interval '48 hours'
       and x.status = 'confirmado' and ag_wa_inicio(x) > now()
     order by s.enviado_em desc limit 1;
  end if;
  if v_ag is not null then
    select * into a from ag_agendamentos where id = v_ag and barbearia_id = c.barbearia_id;
    -- citou um horário que já foi desmarcado ou já passou: não vale para outro
    if a.id is null or a.status <> 'confirmado' or ag_wa_inicio(a) <= now() then v_ag := null; end if;
  end if;
  if v_ag is null then
    -- só fica registrado se mandamos mensagem automática para esse número nos últimos 7 dias
    if exists(select 1 from ag_wa_saida s where s.barbearia_id = c.barbearia_id and s.chave = v_chave and s.tipo <> 'resposta'
                 and s.status in ('enviado','entregue','lido') and s.enviado_em > now() - interval '7 days') then
      perform ag_wa_guardar_contato(c.barbearia_id, v_chave, v_fone, v_lid);
      insert into ag_wa_entrada(barbearia_id, telefone, chave, nome, texto, comando, msg_id, resultado)
      values (c.barbearia_id, v_fone, v_chave, v_cli, left(v_txt, 200), v_cmd, v_msg, 'sem_dono')
      on conflict (barbearia_id, msg_id) where msg_id is not null do nothing;
    end if;
    return;
  end if;

  insert into ag_wa_entrada(barbearia_id, telefone, chave, nome, texto, comando, msg_id, agendamento_id, resultado)
  values (c.barbearia_id, v_fone, v_chave, a.cliente_nome, left(v_txt, 200), v_cmd, v_msg, a.id, 'recebido')
  on conflict (barbearia_id, msg_id) where msg_id is not null do nothing
  returning id into v_eid;
  if v_eid is null then return; end if;            -- aviso repetido
  perform ag_wa_guardar_contato(c.barbearia_id, v_chave, v_fone, v_lid);
  v_ini := ag_wa_inicio(a);

  if v_cmd = 'confirmar' then
    v_res := 'confirmado'; v_resp := 'resp_confirmou';
  elsif v_cmd = 'remarcar' then
    v_res := 'avisado'; v_resp := 'resp_remarcar';
    perform ag_n_add(c.barbearia_id, 'whatsapp', 'Cliente quer remarcar', null,
      a.cliente_nome || ' · ' || coalesce(ag_n_barb(a.barbeiro_id), '') || ' · ' || ag_n_dia(a.data) || ' às '
        || to_char(a.inicio, 'HH24:MI') || ' · respondeu 2 no WhatsApp',
      null, a.barbeiro_id, a.data, a.id);
  else
    select coalesce(g.cancelar_antecedencia_min, 0) into v_canc from ag_config g where g.barbearia_id = c.barbearia_id;
    -- sem citar a mensagem e com mais de um horário marcado não dá para ter certeza de qual: só avisa
    select count(*) into v_futuros from ag_agendamentos x
     where x.barbearia_id = c.barbearia_id and x.cliente_chave = v_chave and x.status = 'confirmado'
       and x.data >= ag_hoje() and ag_wa_inicio(x) > now();
    if c.cancelar_resposta and v_ini - now() >= make_interval(mins => coalesce(v_canc, 0))
       and (v_citou or v_futuros <= 1) then
      perform set_config('ag.wa_silencio', 'on', true);
      update ag_agendamentos set status = 'cancelado', cancelado_por = 'cliente', atualizado_em = now()
       where id = a.id and status = 'confirmado';
      perform set_config('ag.wa_silencio', '', true);
      v_res := 'cancelado'; v_resp := 'resp_cancelou';
    else
      v_res := 'avisado'; v_resp := 'resp_cancelar';
      perform ag_n_add(c.barbearia_id, 'whatsapp', 'Cliente pediu para desmarcar', null,
        a.cliente_nome || ' · ' || coalesce(ag_n_barb(a.barbeiro_id), '') || ' · ' || ag_n_dia(a.data) || ' às '
          || to_char(a.inicio, 'HH24:MI') || ' · respondeu 3 no WhatsApp',
        null, a.barbeiro_id, a.data, a.id);
    end if;
  end if;
  update ag_wa_entrada set resultado = v_res, visto = (v_res in ('confirmado','cancelado')) where id = v_eid;
  if c.respostas then
    perform ag_wa_por(c.barbearia_id, 'resposta', a.id, v_cmd, 'resp:' || coalesce(v_msg, v_eid::text),
                      coalesce(v_fone, a.cliente_telefone), a.cliente_nome,
                      ag_wa_preencher(ag_wa_texto(c, v_resp), ag_wa_vars_ag(a, c)),
                      now(), now() + interval '30 minutes', false);
  end if;
end; $$;

-- porta de entrada (a função ag-wa-webhook chama com a chave da URL). Nunca pública.
create or replace function ag_wa_receber(p_barbearia uuid, p_chave text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c ag_wa_config; p jsonb; t text; n int := 0;
begin
  select * into c from ag_wa_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or coalesce(p_chave, '') = '' or c.webhook_chave is distinct from p_chave then
    return jsonb_build_object('ok', false); end if;
  for p in select x.value from jsonb_array_elements(case when jsonb_typeof(p_payload) = 'array' then p_payload
                                                         else jsonb_build_array(p_payload) end) as x loop
    begin
      if jsonb_typeof(p) <> 'object' then continue; end if;
      -- aviso de outra instância (conexão antiga): ignora
      if c.instancia is not null and p ? 'instanceId' and upper(p->>'instanceId') is distinct from upper(c.instancia) then
        continue; end if;
      t := coalesce(p->>'type', '');
      if t = 'MessageStatusCallback' then perform ag_wa_rec_status(c, p);
      elsif t = 'ReceivedCallback' then perform ag_wa_rec_msg(c, p);
      elsif t = 'DisconnectedCallback' then perform ag_wa_conexao_mudou(c.barbearia_id, 'desconectado', p->>'error');
      elsif t = 'ConnectedCallback' then perform ag_wa_conexao_mudou(c.barbearia_id, 'conectado', null);
      end if;
      n := n + 1;
    exception when others then
      update ag_wa_config set ultimo_erro = left('Erro ao ler um aviso do WhatsApp: ' || sqlerrm, 300), ultimo_erro_em = now()
       where barbearia_id = c.barbearia_id;
    end;
  end loop;
  return jsonb_build_object('ok', true, 'lidos', n);
end; $$;

-- ---------------------------------------------------------------- painel
create or replace function ag_wa_nome_tipo(p text) returns text
language sql immutable set search_path = public as $$
  select case p
    when 'confirmacao' then 'Confirmação' when 'lembrete_vespera' then 'Lembrete na véspera'
    when 'lembrete_dia' then 'Lembrete no dia' when 'remarcado' then 'Horário mudou'
    when 'cancelado' then 'Horário desmarcado' when 'cancelado_serie' then 'Horários fixos desmarcados'
    when 'cobranca_antes' then 'Cobrança: antes de vencer' when 'cobranca_dia' then 'Cobrança: no dia'
    when 'cobranca_atraso' then 'Cobrança: atrasada'
    when 'resp_confirmou' then 'Resposta ao 1 (confirmou)' when 'resp_remarcar' then 'Resposta ao 2 (remarcar)'
    when 'resp_cancelou' then 'Resposta ao 3 (desmarcado sozinho)' when 'resp_cancelar' then 'Resposta ao 3 (equipe avisada)'
    when 'resp_sair' then 'Resposta ao SAIR' when 'resp_voltar' then 'Resposta ao VOLTAR'
    when 'resposta' then 'Resposta automática' when 'teste' then 'Teste' else p end $$;

create or replace function ag_x_wa(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_wa_config; v_hoje0 timestamptz := ag_hoje()::timestamp at time zone 'America/Sao_Paulo';
begin
  insert into ag_wa_config(barbearia_id) values (b) on conflict (barbearia_id) do nothing;
  perform ag_wa_conferir_status(b);
  select * into c from ag_wa_config where barbearia_id = b;
  return jsonb_build_object('ok', true,
    'config', jsonb_build_object(
      'ligado', c.ligado, 'modo_teste', c.modo_teste, 'teste_telefones', to_jsonb(c.teste_telefones),
      'provedor', c.provedor, 'instancia', c.instancia,
      'tem_token', c.token is not null, 'token_fim', right(c.token, 4),
      'tem_client_token', c.client_token is not null, 'client_token_fim', right(c.client_token, 4),
      'webhook_chave', c.webhook_chave, 'site_url', c.site_url,
      'janela_ini', to_char(c.janela_ini, 'HH24:MI'), 'janela_fim', to_char(c.janela_fim, 'HH24:MI'),
      'intervalo_seg', c.intervalo_seg, 'limite_dia', c.limite_dia,
      'confirmacao', c.confirmacao, 'lembrete_vespera', c.lembrete_vespera, 'vespera_hora', to_char(c.vespera_hora, 'HH24:MI'),
      'lembrete_horas', c.lembrete_horas, 'avisar_remarcado', c.avisar_remarcado, 'avisar_cancelado', c.avisar_cancelado,
      'cobranca_antes', c.cobranca_antes, 'cobranca_no_dia', c.cobranca_no_dia, 'cobranca_depois', c.cobranca_depois,
      'cobranca_hora', to_char(c.cobranca_hora, 'HH24:MI'),
      'respostas', c.respostas, 'cancelar_resposta', c.cancelar_resposta,
      'status_conexao', c.status_conexao, 'status_detalhe', c.status_detalhe,
      'status_em', to_char(c.status_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'),
      'conferindo', c.status_req is not null,
      'ultimo_erro', c.ultimo_erro,
      'ultimo_erro_em', to_char(c.ultimo_erro_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'),
      'ultimo_envio_em', to_char(c.ultimo_envio_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS')),
    'textos', (select jsonb_agg(jsonb_build_object('tipo', t, 'nome', ag_wa_nome_tipo(t), 'texto', ag_wa_texto(c, t),
                                                    'padrao', ag_wa_padrao(t), 'mudou', coalesce(btrim(c.textos->>t), '') <> '')
                                order by o)
                 from unnest(ag_wa_tipos()) with ordinality u(t, o)),
    'hoje', (select jsonb_build_object(
        'enviadas', count(*) filter (where s.status in ('enviando','enviado','entregue','lido')),
        'entregues', count(*) filter (where s.status in ('entregue','lido')),
        'lidas', count(*) filter (where s.status = 'lido'),
        'falhas', count(*) filter (where s.status = 'falhou'))
      from ag_wa_saida s where s.barbearia_id = b and s.enviado_em >= v_hoje0),
    'pendentes', (select count(*) from ag_wa_saida s where s.barbearia_id = b and s.status = 'pendente'),
    'saida', coalesce((select jsonb_agg(q.j order by q.id desc) from (
        select s.id, jsonb_build_object(
          'id', s.id, 'tipo', s.tipo, 'nome_tipo', ag_wa_nome_tipo(s.tipo), 'nome', s.nome, 'telefone', ag_wa_mascara(s.telefone),
          'status', s.status, 'motivo', s.motivo, 'erro', s.erro, 'ref_id', s.ref_id,
          'texto', case when s.texto is null and s.status = 'pendente' then ag_wa_montar(s) else s.texto end,
          'enviar_em', to_char(s.enviar_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'),
          'enviado_em', to_char(s.enviado_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS')) j
          from ag_wa_saida s
         where s.barbearia_id = b
           and (coalesce(d->>'filtro', '') = '' or (d->>'filtro' = 'pendentes' and s.status = 'pendente')
                or (d->>'filtro' = 'problemas' and s.status in ('falhou','expirado')))
         order by s.id desc limit 120) q), '[]'::jsonb),
    'entrada', coalesce((select jsonb_agg(jsonb_build_object(
        'id', e.id, 'nome', e.nome, 'telefone', ag_wa_mascara(e.telefone), 'texto', e.texto, 'comando', e.comando,
        'resultado', e.resultado, 'visto', e.visto, 'agendamento_id', e.agendamento_id,
        'recebido_em', to_char(e.recebido_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS')) order by e.id desc)
      from (select * from ag_wa_entrada x where x.barbearia_id = b order by x.id desc limit 60) e), '[]'::jsonb),
    'sair', coalesce((select jsonb_agg(jsonb_build_object('chave', k.chave, 'telefone', ag_wa_mascara(k.telefone),
        'nome', (select cl.nome from ag_clientes cl where cl.barbearia_id = b and cl.chave = k.chave limit 1),
        'sair_em', to_char(k.sair_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS')) order by k.sair_em desc)
      from ag_wa_contatos k where k.barbearia_id = b and k.sair), '[]'::jsonb));
end; $$;

create or replace function ag_x_wa_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_wa_config; n ag_wa_config; v text; v_tels text[]; k text; v_txt jsonb; v_conexao_mudou boolean := false;
        rx constant text := '^[A-Za-z0-9_-]{6,128}$';
begin
  insert into ag_wa_config(barbearia_id) values (b) on conflict (barbearia_id) do nothing;
  select * into c from ag_wa_config where barbearia_id = b for update;
  n := c;
  -- conexão (o token só muda se vier um novo; vazio mantém o atual)
  if coalesce((d->>'limpar_conexao')::boolean, false) then
    n.instancia := null; n.token := null; n.client_token := null; n.ligado := false; v_conexao_mudou := true;
  else
    v := nullif(btrim(coalesce(d->>'instancia', '')), '');
    if v is not null and v is distinct from c.instancia then
      if v !~ rx then return jsonb_build_object('ok', false, 'motivo', 'instancia'); end if;
      n.instancia := v; v_conexao_mudou := true;
    end if;
    v := nullif(btrim(coalesce(d->>'token', '')), '');
    if v is not null then
      if v !~ rx then return jsonb_build_object('ok', false, 'motivo', 'token'); end if;
      if v is distinct from c.token then n.token := v; v_conexao_mudou := true; end if;
    end if;
    v := nullif(btrim(coalesce(d->>'client_token', '')), '');
    if v is not null then
      if v !~ rx then return jsonb_build_object('ok', false, 'motivo', 'client_token'); end if;
      if v is distinct from c.client_token then n.client_token := v; v_conexao_mudou := true; end if;
    end if;
  end if;
  if d ? 'teste_telefones' then
    v_tels := array(select distinct regexp_replace(x, '\D', '', 'g')
                      from jsonb_array_elements_text(case when jsonb_typeof(d->'teste_telefones') = 'array'
                                                          then d->'teste_telefones' else '[]'::jsonb end) x
                     where btrim(x) <> '');
    if exists(select 1 from unnest(v_tels) t where ag_wa_fone(t) is null) then
      return jsonb_build_object('ok', false, 'motivo', 'telefone_teste'); end if;
    if cardinality(v_tels) > 10 then return jsonb_build_object('ok', false, 'motivo', 'telefone_teste'); end if;
    n.teste_telefones := v_tels;
  end if;
  if d ? 'site_url' then
    v := nullif(btrim(coalesce(d->>'site_url', '')), '');
    if v is not null and ag_link_ok(v) is null then return jsonb_build_object('ok', false, 'motivo', 'link'); end if;
    n.site_url := v;
  end if;
  n.janela_ini := coalesce(nullif(d->>'janela_ini', '')::time, c.janela_ini);
  n.janela_fim := coalesce(nullif(d->>'janela_fim', '')::time, c.janela_fim);
  if n.janela_fim <= n.janela_ini then return jsonb_build_object('ok', false, 'motivo', 'janela'); end if;
  n.intervalo_seg := least(greatest(coalesce(nullif(d->>'intervalo_seg', '')::int, c.intervalo_seg), 15), 600);
  n.limite_dia := least(greatest(coalesce(nullif(d->>'limite_dia', '')::int, c.limite_dia), 1), 2000);
  n.modo_teste := coalesce((d->>'modo_teste')::boolean, c.modo_teste);
  n.ligado := case when coalesce((d->>'limpar_conexao')::boolean, false) then false
                   else coalesce((d->>'ligado')::boolean, c.ligado) end;
  n.confirmacao := coalesce((d->>'confirmacao')::boolean, c.confirmacao);
  n.lembrete_vespera := coalesce((d->>'lembrete_vespera')::boolean, c.lembrete_vespera);
  n.vespera_hora := coalesce(nullif(d->>'vespera_hora', '')::time, c.vespera_hora);
  n.lembrete_horas := least(greatest(coalesce(nullif(d->>'lembrete_horas', '')::int, c.lembrete_horas), 0), 12);
  n.avisar_remarcado := coalesce((d->>'avisar_remarcado')::boolean, c.avisar_remarcado);
  n.avisar_cancelado := coalesce((d->>'avisar_cancelado')::boolean, c.avisar_cancelado);
  n.cobranca_antes := least(greatest(coalesce(nullif(d->>'cobranca_antes', '')::int, c.cobranca_antes), 0), 15);
  n.cobranca_no_dia := coalesce((d->>'cobranca_no_dia')::boolean, c.cobranca_no_dia);
  n.cobranca_depois := least(greatest(coalesce(nullif(d->>'cobranca_depois', '')::int, c.cobranca_depois), 0), 30);
  n.cobranca_hora := coalesce(nullif(d->>'cobranca_hora', '')::time, c.cobranca_hora);
  n.respostas := coalesce((d->>'respostas')::boolean, c.respostas);
  n.cancelar_resposta := coalesce((d->>'cancelar_resposta')::boolean, c.cancelar_resposta);
  -- textos: vazio ou igual ao padrão volta ao padrão
  if jsonb_typeof(d->'textos') = 'object' then
    v_txt := c.textos;
    for k in select jsonb_object_keys(d->'textos') loop
      if not (k = any(ag_wa_tipos())) then continue; end if;
      v := btrim(coalesce(d->'textos'->>k, ''));
      if length(v) > 1000 then return jsonb_build_object('ok', false, 'motivo', 'texto_longo'); end if;
      if v = '' or v = ag_wa_padrao(k) then v_txt := v_txt - k; else v_txt := v_txt || jsonb_build_object(k, v); end if;
    end loop;
    n.textos := v_txt;
  end if;
  if coalesce((d->>'nova_chave')::boolean, false) then
    n.webhook_chave := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  end if;
  if n.ligado and (n.instancia is null or n.token is null) then
    return jsonb_build_object('ok', false, 'motivo', 'sem_conexao'); end if;

  update ag_wa_config set
    ligado = n.ligado, modo_teste = n.modo_teste, teste_telefones = n.teste_telefones,
    instancia = n.instancia, token = n.token, client_token = n.client_token, webhook_chave = n.webhook_chave,
    site_url = n.site_url, janela_ini = n.janela_ini, janela_fim = n.janela_fim, intervalo_seg = n.intervalo_seg,
    limite_dia = n.limite_dia, confirmacao = n.confirmacao, lembrete_vespera = n.lembrete_vespera,
    vespera_hora = n.vespera_hora, lembrete_horas = n.lembrete_horas, avisar_remarcado = n.avisar_remarcado,
    avisar_cancelado = n.avisar_cancelado, cobranca_antes = n.cobranca_antes, cobranca_no_dia = n.cobranca_no_dia,
    cobranca_depois = n.cobranca_depois, cobranca_hora = n.cobranca_hora, respostas = n.respostas,
    cancelar_resposta = n.cancelar_resposta, textos = n.textos, atualizado_em = now(),
    status_conexao = case when v_conexao_mudou then 'desconhecido' else status_conexao end,
    status_detalhe = case when v_conexao_mudou then null else status_detalhe end,
    status_req = case when v_conexao_mudou then null else status_req end,
    status_pedido_em = case when v_conexao_mudou then null else status_pedido_em end,
    ultimo_erro = case when v_conexao_mudou then null else ultimo_erro end
  where barbearia_id = b;

  -- desligou: o que estava esperando não sai mais
  if c.ligado and not n.ligado then
    update ag_wa_saida set status = 'cancelado', motivo = 'WhatsApp desligado', atualizado_em = now()
     where barbearia_id = b and status = 'pendente';
  end if;
  -- ligou, ou mudou a hora dos lembretes: refaz os lembretes dos próximos horários
  if n.ligado and (not c.ligado or (n.lembrete_vespera, n.vespera_hora, n.lembrete_horas)
                                   is distinct from (c.lembrete_vespera, c.vespera_hora, c.lembrete_horas)) then
    perform ag_wa_reprogramar(b);
  end if;
  update ag_config set wa_aviso_site = (n.ligado and not n.modo_teste
                                        and (n.confirmacao or n.lembrete_vespera or n.lembrete_horas > 0))
   where barbearia_id = b;
  if v_conexao_mudou then perform ag_wa_status_pedir(b, true); end if;
  perform ag_wa_cron();
  return jsonb_build_object('ok', true);
end; $$;

-- mensagem de teste (só para número de teste; sai mesmo com o WhatsApp desligado)
create or replace function ag_x_wa_teste(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_wa_config; v_tel text := ag_wa_fone(d->>'telefone'); v_id bigint;
begin
  select * into c from ag_wa_config where barbearia_id = b;
  if c.barbearia_id is null or c.instancia is null or c.token is null then
    return jsonb_build_object('ok', false, 'motivo', 'sem_conexao'); end if;
  if v_tel is null or not (ag_chave(v_tel) = any(array(select ag_chave(x) from unnest(c.teste_telefones) x))) then
    return jsonb_build_object('ok', false, 'motivo', 'nao_teste'); end if;
  v_id := ag_wa_por(b, 'teste', null, null, null, v_tel, null,
    ag_wa_preencher(ag_wa_texto(c, 'teste'), jsonb_build_object('barbearia',
      coalesce((select g.barbearia_nome from ag_config g where g.barbearia_id = b), ''))),
    now(), now() + interval '10 minutes', true);
  perform ag_wa_cron();
  perform ag_wa_enviar(b);
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

-- conferir a conexão agora (pedir = manda perguntar à Z-API; sem pedir = lê a resposta)
create or replace function ag_x_wa_conexao(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_wa_config;
begin
  if coalesce((d->>'pedir')::boolean, false) then
    if not ag_wa_status_pedir(b, true) then return jsonb_build_object('ok', false, 'motivo', 'sem_conexao'); end if;
  end if;
  perform ag_wa_conferir_status(b);
  select * into c from ag_wa_config where barbearia_id = b;
  return jsonb_build_object('ok', true, 'status_conexao', c.status_conexao, 'status_detalhe', c.status_detalhe,
    'conferindo', c.status_req is not null, 'ultimo_erro', c.ultimo_erro,
    'status_em', to_char(c.status_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'));
end; $$;

-- agenda do dia: quem confirmou e quem pediu para remarcar/desmarcar pelo WhatsApp
create or replace function ag_x_wa_dia(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_data date := coalesce(nullif(d->>'data', '')::date, ag_hoje());
begin
  return jsonb_build_object('ok', true, 'itens', coalesce((select jsonb_object_agg(a.id, jsonb_build_object(
      'confirmou', exists(select 1 from ag_wa_entrada e where e.agendamento_id = a.id and e.resultado = 'confirmado'),
      'pedido', (select e.comando from ag_wa_entrada e where e.agendamento_id = a.id and e.resultado = 'avisado'
                  and not e.visto order by e.id desc limit 1),
      'enviadas', (select count(*) from ag_wa_saida s where s.ref_id = a.id and s.status in ('enviado','entregue','lido'))))
    from ag_agendamentos a
   where a.barbearia_id = b and a.data = v_data and a.status in ('confirmado','concluido')
     and (exists(select 1 from ag_wa_saida s where s.ref_id = a.id)
          or exists(select 1 from ag_wa_entrada e where e.agendamento_id = a.id))), '{}'::jsonb));
end; $$;

-- mensagens e respostas de um agendamento
create or replace function ag_x_wa_ag(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_id uuid := nullif(d->>'id', '')::uuid;
begin
  if not exists(select 1 from ag_agendamentos a where a.id = v_id and a.barbearia_id = b) then
    return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  return jsonb_build_object('ok', true,
    'saida', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'tipo', s.tipo, 'nome_tipo', ag_wa_nome_tipo(s.tipo),
        'status', s.status, 'motivo', s.motivo,
        'enviar_em', to_char(s.enviar_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'),
        'enviado_em', to_char(s.enviado_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS')) order by s.id)
      from ag_wa_saida s where s.barbearia_id = b and s.ref_id = v_id), '[]'::jsonb),
    'entrada', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'comando', e.comando, 'resultado', e.resultado,
        'visto', e.visto, 'recebido_em', to_char(e.recebido_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS')) order by e.id)
      from ag_wa_entrada e where e.barbearia_id = b and e.agendamento_id = v_id), '[]'::jsonb));
end; $$;

create or replace function ag_x_wa_msg_cancelar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare n int;
begin
  update ag_wa_saida set status = 'cancelado', motivo = 'cancelada no painel', atualizado_em = now()
   where barbearia_id = b and id = nullif(d->>'id', '')::bigint and status = 'pendente';
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  return jsonb_build_object('ok', true);
end; $$;

create or replace function ag_x_wa_resposta_vista(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
begin
  update ag_wa_entrada set visto = true
   where barbearia_id = b and not visto
     and (coalesce((d->>'todas')::boolean, false) or id = nullif(d->>'id', '')::bigint
          or agendamento_id = nullif(d->>'agendamento_id', '')::uuid);
  return jsonb_build_object('ok', true);
end; $$;

-- cliente recebe ou não as mensagens automáticas (o painel pode mudar)
create or replace function ag_x_wa_contato(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_chave text := coalesce(nullif(d->>'chave', ''), ag_chave(d->>'telefone')); k ag_wa_contatos;
begin
  if coalesce(v_chave, '') !~ '^\d{10}$' then return jsonb_build_object('ok', false, 'motivo', 'telefone'); end if;
  if d ? 'sair' then
    insert into ag_wa_contatos(barbearia_id, chave, telefone, sair, sair_em)
    values (b, v_chave, ag_wa_fone(d->>'telefone'), coalesce((d->>'sair')::boolean, false),
            case when coalesce((d->>'sair')::boolean, false) then now() end)
    on conflict (barbearia_id, chave) do update
       set sair = excluded.sair, sair_em = excluded.sair_em, atualizado_em = now();
    if coalesce((d->>'sair')::boolean, false) then
      update ag_wa_saida set status = 'pulado', motivo = 'não recebe mensagens (painel)', atualizado_em = now()
       where barbearia_id = b and chave = v_chave and status = 'pendente' and not ignora_sair;
    else
      perform ag_wa_relembrar(b, v_chave);
    end if;
  end if;
  select * into k from ag_wa_contatos where barbearia_id = b and chave = v_chave;
  return jsonb_build_object('ok', true, 'sair', coalesce(k.sair, false),
    'sair_em', to_char(k.sair_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS'));
end; $$;

-- ---------------------------------------------------------------- ag_adm: ações do WhatsApp
create or replace function ag_adm(p_barbearia uuid, p_pin text, p_acao text, p_dados jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb := coalesce(p_dados, '{}'::jsonb);
begin
  if not ag_adm_ok(p_barbearia, p_pin) then
    return jsonb_build_object('ok', false, 'motivo', 'senha'); end if;
  -- os avisos sabem que veio do painel e de qual aparelho (pra não avisar quem fez)
  perform set_config('ag.origem', 'painel', true);
  perform set_config('ag.disp', coalesce(left(d->>'_disp', 64), ''), true);
  begin
    case p_acao
      when 'dados'               then return ag_x_dados(p_barbearia, d);
      when 'metrics'             then return ag_x_metrics(p_barbearia, d);
      when 'dia'                 then return ag_x_dia(p_barbearia, d);
      when 'agendar'             then return ag_x_agendar(p_barbearia, d);
      when 'status'              then return ag_x_status(p_barbearia, d);
      when 'remarcar'            then return ag_x_remarcar(p_barbearia, d);
      when 'finalizar'           then return ag_x_finalizar(p_barbearia, d);
      when 'desfazer'            then return ag_x_desfazer(p_barbearia, d);
      when 'bloquear'            then return ag_x_bloquear(p_barbearia, d);
      when 'desbloquear'         then return ag_x_desbloquear(p_barbearia, d);
      when 'bloqueios'           then return ag_x_bloqueios(p_barbearia, d);
      when 'horarios_salvar'     then return ag_x_horarios_salvar(p_barbearia, d);
      when 'barbeiro_salvar'     then return ag_x_barbeiro_salvar(p_barbearia, d);
      when 'servico_salvar'      then return ag_x_servico_salvar(p_barbearia, d);
      when 'produto_salvar'      then return ag_x_produto_salvar(p_barbearia, d);
      when 'forma_salvar'        then return ag_x_forma_salvar(p_barbearia, d);
      when 'template_salvar'     then return ag_x_template_salvar(p_barbearia, d);
      when 'plano_salvar'        then return ag_x_plano_salvar(p_barbearia, d);
      when 'config_salvar'       then return ag_x_config_salvar(p_barbearia, d);
      when 'fila'                then return ag_x_fila(p_barbearia, d);
      when 'fila_status'         then return ag_x_fila_status(p_barbearia, d);
      when 'fila_add'            then return ag_x_fila_add(p_barbearia, d);
      when 'clientes'            then return ag_x_clientes(p_barbearia, d);
      when 'cliente'             then return ag_x_cliente(p_barbearia, d);
      when 'cliente_salvar'      then return ag_x_cliente_salvar(p_barbearia, d);
      when 'assinantes'          then return ag_x_assinantes(p_barbearia, d);
      when 'assinante'           then return ag_x_assinante(p_barbearia, d);
      when 'assinante_salvar'    then return ag_x_assinante_salvar(p_barbearia, d);
      when 'assinante_remover'   then return ag_x_assinante_remover(p_barbearia, d);
      when 'assinantes_importar' then return ag_x_assinantes_importar(p_barbearia, d);
      when 'clube_resumo'        then return ag_x_clube_resumo(p_barbearia, d);
      when 'cobrancas'           then return ag_x_cobrancas(p_barbearia, d);
      when 'cobranca_pagar'      then return ag_x_cobranca_pagar(p_barbearia, d);
      when 'cobranca_desfazer'   then return ag_x_cobranca_desfazer(p_barbearia, d);
      when 'cobranca_salvar'     then return ag_x_cobranca_salvar(p_barbearia, d);
      when 'cobranca_cancelar'   then return ag_x_cobranca_cancelar(p_barbearia, d);
      when 'clube_receb'         then return ag_x_clube_receb(p_barbearia, d);
      when 'clube_receb_salvar'  then return ag_x_clube_receb_salvar(p_barbearia, d);
      when 'clube_receb_remover' then return ag_x_clube_receb_remover(p_barbearia, d);
      when 'caixa'               then return ag_x_caixa(p_barbearia, d);
      when 'caixa_mov'           then return ag_x_caixa_mov(p_barbearia, d);
      when 'caixa_mov_remover'   then return ag_x_caixa_mov_remover(p_barbearia, d);
      when 'caixa_fechar'        then return ag_x_caixa_fechar(p_barbearia, d);
      when 'venda'               then return ag_x_venda(p_barbearia, d);
      when 'venda_desfazer'      then return ag_x_venda_desfazer(p_barbearia, d);
      when 'relatorio'           then return ag_x_relatorio(p_barbearia, d);
      when 'notificacoes'        then return ag_x_notificacoes(p_barbearia, d);
      when 'wa'                  then return ag_x_wa(p_barbearia, d);
      when 'wa_salvar'           then return ag_x_wa_salvar(p_barbearia, d);
      when 'wa_teste'            then return ag_x_wa_teste(p_barbearia, d);
      when 'wa_conexao'          then return ag_x_wa_conexao(p_barbearia, d);
      when 'wa_dia'              then return ag_x_wa_dia(p_barbearia, d);
      when 'wa_ag'               then return ag_x_wa_ag(p_barbearia, d);
      when 'wa_msg_cancelar'     then return ag_x_wa_msg_cancelar(p_barbearia, d);
      when 'wa_resposta_vista'   then return ag_x_wa_resposta_vista(p_barbearia, d);
      when 'wa_contato'          then return ag_x_wa_contato(p_barbearia, d);
      else return jsonb_build_object('ok', false, 'motivo', 'acao');
    end case;
  exception
    when unique_violation then
      return jsonb_build_object('ok', false, 'motivo', 'ocupado');
    when others then
      if sqlerrm like 'motivo:%' then return jsonb_build_object('ok', false, 'motivo', substr(sqlerrm, 8)); end if;
      return jsonb_build_object('ok', false, 'motivo', 'erro', 'detalhe', sqlerrm);
  end;
end; $$;

-- ---------------------------------------------------------------- permissões
-- tudo do WhatsApp é interno: só o painel (pelo ag_adm), o cron e a função ag-wa-webhook (service_role)
do $$ declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'ag\_wa\_%' or p.proname like 'ag\_x\_wa%')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
grant execute on function ag_wa_receber(uuid, text, jsonb) to service_role;
revoke all on function ag_adm(uuid, text, text, jsonb) from public;
grant execute on function ag_adm(uuid, text, text, jsonb) to anon, authenticated;

-- o cron só fica ligado se houver conexão cadastrada (na instalação, não há)
select ag_wa_cron();
