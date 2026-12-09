-- ════════════════════════════════════════════════════════════════════════════
-- BARBERMETA 2.0 · liga o 2.0 por barbearia
--
-- O 2.0 é uma tela nova por cima dos MESMOS números: lançamentos, metas,
-- campanha e barbeiros continuam nas tabelas de sempre. Nada aqui muda o 1.0.
--
-- Duas chaves, cada uma com um papel:
--   - esta tabela: a BARBEARIA tem o 2.0 ligado. É o que abre o /b2/[codigo]
--     (a tela 2.0 do barbeiro) e o /v2 para os donos dela.
--   - `app_metadata.bm2` no login: AQUELE login abre no 2.0. Fica no token,
--     então o middleware decide para onde mandar sem consultar o banco.
--
-- O primeiro uso é o "admin 2": um segundo login ligado à mesma barbearia do
-- admin, criado pela Central (/admin/vendas/bm2). O login de sempre continua
-- no 1.0, sem mudança nenhuma.
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists public.bm2_barbearias (
  barbearia_id uuid primary key references public.barbearias(id) on delete cascade,
  ativado_em   timestamptz not null default now(),
  ativado_por  uuid references auth.users(id) on delete set null
);

alter table public.bm2_barbearias enable row level security;

-- O dono lê a linha da própria barbearia. Escrita só pelo servidor.
drop policy if exists "dono_le_bm2" on public.bm2_barbearias;
create policy "dono_le_bm2" on public.bm2_barbearias
  for select to authenticated
  using (barbearia_id = public.get_barbearia_id());

comment on table public.bm2_barbearias is
  'Barbearias com o BarberMeta 2.0 ligado (telas /v2 e /b2). Os números continuam nas tabelas do 1.0.';
