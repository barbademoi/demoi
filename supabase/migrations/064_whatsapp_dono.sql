-- 064_whatsapp_dono.sql
-- O WHATSAPP DO DONO: onde guardar, e o que dá pra recuperar sem pedir.
--
-- Hoje o sistema não guarda o WhatsApp de ninguém. Não existe coluna pra isso
-- em `usuarios` nem em `barbearias` — as únicas colunas de WhatsApp no banco
-- são do Tarefix e o contato do cliente final no Feedback Premiado. São 650
-- donos cadastrados e zero números.
--
-- ── POR QUE NO BANCO, E NÃO NUM COOKIE ──────────────────────────────────────
-- Já existe um mecanismo de "obrigatório" no sistema: o onboarding, que marca
-- um cookie e o middleware redireciona. Pra WhatsApp isso não serve. Cookie
-- some ao limpar o navegador e não acompanha quem troca de celular — a pessoa
-- pularia a tela sem querer e a conta ficaria pra sempre sem número. Com a
-- coluna aqui, a cobrança é por CONTA e vale em qualquer aparelho.
--
-- ── O BACKFILL ──────────────────────────────────────────────────────────────
-- Os webhooks da Hotmart trazem `checkout_phone` do comprador, e há 213 deles
-- guardados desde 08/08. Cruzando por e-mail, ~57 donos (8,8%) são preenchidos
-- aqui mesmo, sem incomodar ninguém. O resto informa na tela, no próximo login.
--
-- Idempotente: pode rodar de novo. O backfill só escreve onde está vazio, e
-- nunca sobrescreve número que o dono informou.

-- ── 1. Onde guardar ────────────────────────────────────────────────────────
alter table public.usuarios add column if not exists whatsapp     text;
alter table public.usuarios add column if not exists whatsapp_em  timestamptz;

comment on column public.usuarios.whatsapp is
  'Celular do dono, só dígitos, com DDD e sem o 55 (ex.: 11988887777). '
  'Formato garantido por public.whatsapp_normalizado() e por lib/whatsapp.ts.';
comment on column public.usuarios.whatsapp_em is
  'Quando o número entrou. Nulo junto com whatsapp.';

-- Busca por número no admin ("quem é o dono desse WhatsApp?"). Parcial porque
-- a maioria das linhas começa nula e índice de nulo não serve pra nada.
create index if not exists usuarios_whatsapp_idx
  on public.usuarios (whatsapp) where whatsapp is not null;

-- ── 2. A régua, em SQL ─────────────────────────────────────────────────────
-- Espelha lib/whatsapp.ts. Existe por causa do backfill: o histórico da
-- Hotmart é limpo aqui dentro, e seria pior trazer 213 payloads pra fora só
-- pra formatar telefone. Quem valida o que a PESSOA digita continua sendo o
-- TypeScript — esta função não é chamada pelo app.
--
-- `immutable` é verdade: depende só do argumento, não lê tabela nem relógio.
create or replace function public.whatsapp_normalizado(bruto text)
returns text
language plpgsql
immutable
as $$
declare
  n   text;
  ddd int;
begin
  n := regexp_replace(coalesce(bruto, ''), '\D', '', 'g');
  if n = '' then return null; end if;

  -- Tira o código do país só quando sobra conta certa: número que começa com
  -- 55 pode ser do DDD 55 (Santa Maria/RS), e cortar ali apagaria o DDD.
  if length(n) > 11 and left(n, 2) = '55' then n := substr(n, 3); end if;
  if length(n) = 12 and left(n, 1) = '0'  then n := substr(n, 2); end if;

  if length(n) <> 11 then return null; end if;

  ddd := substr(n, 1, 2)::int;
  if ddd not in (
    11,12,13,14,15,16,17,18,19,
    21,22,24,27,28,
    31,32,33,34,35,37,38,
    41,42,43,44,45,46,47,48,49,
    51,53,54,55,
    61,62,63,64,65,66,67,68,69,
    71,73,74,75,77,79,
    81,82,83,84,85,86,87,88,89,
    91,92,93,94,95,96,97,98,99
  ) then return null; end if;

  -- Celular tem 9 dígitos e começa com 9; fixo tem 8 e não recebe WhatsApp.
  if substr(n, 3, 1) <> '9' then return null; end if;

  -- 11999999999 e 11911111111 passam em tudo acima e não existem. Olha os 8
  -- dígitos DEPOIS do nono dígito: o primeiro é sempre 9, então olhar a partir
  -- do DDD deixaria o 11911111111 escapar.
  if substr(n, 4) ~ '^(.)\1+$' then return null; end if;

  return n;
end
$$;

comment on function public.whatsapp_normalizado(text) is
  'Devolve o celular em 11 dígitos (DDD + 9 + 8), ou NULL se não for um '
  'celular brasileiro plausível. Usada pelo backfill da 064.';

-- ── 3. Backfill a partir dos webhooks da Hotmart ───────────────────────────
do $fora$
declare
  v_preenchidos int;
begin
  if to_regclass('public.hotmart_webhook_log') is null then
    raise notice '064: hotmart_webhook_log não existe — nada a recuperar.';
    return;
  end if;

  with candidatos as (
    select
      lower(email) as email,
      public.whatsapp_normalizado(coalesce(
        nullif(payload->'data'->'buyer'->>'checkout_phone', ''),
        nullif(payload->'data'->'buyer'->>'phone', '')
      )) as numero,
      recebido_em
    from public.hotmart_webhook_log
    where email is not null and email <> ''
  ),
  -- O mais recente QUE TENHA número. Pegar simplesmente o último webhook do
  -- e-mail perderia o telefone quando o evento mais novo (um cancelamento,
  -- por exemplo) viesse sem o bloco do comprador.
  fonte as (
    select distinct on (email) email, numero
    from candidatos
    where numero is not null
    order by email, recebido_em desc
  )
  update public.usuarios u
     set whatsapp = f.numero,
         whatsapp_em = now()
    from fonte f
   where lower(u.email) = f.email
     and coalesce(u.whatsapp, '') = '';

  get diagnostics v_preenchidos = row_count;
  raise notice '064: % dono(s) preenchido(s) a partir do histórico da Hotmart.', v_preenchidos;
end
$fora$;

-- ── 4. Conferência ─────────────────────────────────────────────────────────
do $fora$
declare
  v_total int;
  v_com   int;
begin
  -- A régua tem de aceitar o que é válido e recusar o que não é. Se ela
  -- estivesse frouxa, o backfill teria enchido a base de lixo.
  if public.whatsapp_normalizado('(11) 98888-7777') is distinct from '11988887777' then
    raise exception '064: a régua recusou um celular válido';
  end if;
  if public.whatsapp_normalizado('+55 21 97777-6666') is distinct from '21977776666' then
    raise exception '064: a régua errou ao tirar o código do país';
  end if;
  if public.whatsapp_normalizado('55999887766') is distinct from '55999887766' then
    raise exception '064: a régua comeu o DDD 55 achando que era código do país';
  end if;
  if public.whatsapp_normalizado('1133334444')  is not null then
    raise exception '064: a régua aceitou telefone fixo';
  end if;
  if public.whatsapp_normalizado('20988887777') is not null then
    raise exception '064: a régua aceitou DDD inexistente';
  end if;
  if public.whatsapp_normalizado('11911111111') is not null then
    raise exception '064: a régua aceitou número repetido';
  end if;
  if public.whatsapp_normalizado('') is not null then
    raise exception '064: a régua aceitou vazio';
  end if;

  select count(*), count(*) filter (where coalesce(whatsapp, '') <> '')
    into v_total, v_com
    from public.usuarios;

  raise notice 'OK: coluna criada e régua conferida. % de % dono(s) já com WhatsApp.', v_com, v_total;
end
$fora$;
