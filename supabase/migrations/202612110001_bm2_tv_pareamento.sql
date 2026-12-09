-- ════════════════════════════════════════════════════════════════════════════
-- BARBERMETA 2.0 · CONECTAR A TV POR CÓDIGO
--
-- Digitar o link inteiro no controle da TV é ruim. Agora a TV abre
-- barbermeta.com.br/tv, aparece um código curto, e o dono digita esse código
-- no celular (Mais → Modo TV → Conectar uma TV). A TV então abre sozinha o
-- link da barbearia.
--
-- A TV guarda uma chave que só ela conhece (aqui fica só o hash). Sem a chave,
-- saber o código não entrega o link. Códigos valem 10 minutos.
-- Só o servidor lê e escreve (sem política de RLS).
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists public.bm2_tv_pareamento (
  codigo        text primary key,
  chave_hash    text not null,
  barbearia_id  uuid references public.barbearias(id) on delete cascade,
  criado_em     timestamptz not null default now(),
  conectado_em  timestamptz
);

create index if not exists bm2_tv_pareamento_criado
  on public.bm2_tv_pareamento (criado_em);

alter table public.bm2_tv_pareamento enable row level security;

comment on table public.bm2_tv_pareamento is
  'BarberMeta 2.0: códigos de 10 minutos para conectar uma TV ao Modo TV sem digitar o link.';
