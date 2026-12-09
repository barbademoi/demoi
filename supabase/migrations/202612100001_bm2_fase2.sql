-- ════════════════════════════════════════════════════════════════════════════
-- BARBERMETA 2.0 · FASE 2
--
-- 1. Modo TV: um link público por barbearia (/tv/[token]) para deixar o
--    ranking numa TV da barbearia. O token é o segredo, como no link do
--    barbeiro. Por padrão a TV mostra só % e faixa; o R$ aparece se o dono
--    ligar `tv_mostrar_valores`.
-- 2. Uso da IA (lançar por voz ou foto e o Pergunte): uma linha por chamada,
--    para o limite diário por barbearia e para saber quanto custa. Só o
--    servidor lê e escreve.
-- 3. Avisos do 2.0: `push_inscricoes.origem` marca o aparelho que ativou os
--    avisos por uma tela do 2.0. Os avisos novos (comemoração, ritmo da manhã,
--    alerta de ritmo) só vão para esses aparelhos: quem continua no 1.0 não
--    recebe nada de diferente.
-- 4. Agendador do 2.0: o pg_cron chama /api/cron/bm2 às 12h05 UTC (9h05 em
--    Brasília), com o mesmo segredo dos outros agendadores.
--
-- Nada aqui apaga ou muda dado que já existe.
-- ════════════════════════════════════════════════════════════════════════════

alter table public.bm2_barbearias
  add column if not exists tv_token text,
  add column if not exists tv_mostrar_valores boolean not null default false;

create unique index if not exists bm2_barbearias_tv_token_key
  on public.bm2_barbearias (tv_token) where tv_token is not null;

create table if not exists public.bm2_ia_uso (
  id             bigserial primary key,
  barbearia_id   uuid not null references public.barbearias(id) on delete cascade,
  usuario_id     uuid references auth.users(id) on delete set null,
  tipo           text not null check (tipo in ('ler_texto', 'ler_foto', 'pergunta')),
  modelo         text,
  tokens_entrada integer,
  tokens_saida   integer,
  ok             boolean not null default true,
  criado_em      timestamptz not null default now()
);

create index if not exists bm2_ia_uso_barbearia_dia
  on public.bm2_ia_uso (barbearia_id, criado_em desc);

alter table public.bm2_ia_uso enable row level security;
-- Sem política: só o cliente de serviço (servidor) acessa.

comment on table public.bm2_ia_uso is
  'BarberMeta 2.0: uma linha por chamada de IA (lançar por voz/foto, Pergunte). Limite diário e custo.';

alter table public.push_inscricoes
  add column if not exists origem text;

comment on column public.push_inscricoes.origem is
  'De onde o aparelho ativou os avisos. ''bm2'' = por uma tela do BarberMeta 2.0 (recebe também os avisos do 2.0).';

select cron.schedule(
  'barbermeta-bm2',
  '5 12 * * *',
  $$
    select net.http_get(
      url := 'https://www.barbermeta.com.br/api/cron/bm2',
      headers := jsonb_build_object(
        'x-barbermeta-cron', (select segredo_cron from public.push_config where id = 1)
      ),
      timeout_milliseconds := 55000
    );
  $$
);
