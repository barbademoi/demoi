-- BarberMeta 2.0 · o gerente no app.
--
-- Cada mensagem que o gerente manda (resumo da manhã do dono, pontos e missão
-- do barbeiro, semana, placar, dia 10, plano do mês) fica guardada aqui. A
-- tela do dono (/v2/gerente) e a do barbeiro (/b2/[codigo]/mensagens) leem
-- desta tabela, e o aviso no celular leva até ela. Quando o WhatsApp entrar,
-- ele manda estas mesmas mensagens: nada aqui depende do canal.
--
-- Só o servidor (chave de serviço) lê e escreve: o RLS fica ligado e sem
-- política nenhuma. O dono é conferido pelo login; o barbeiro, pelo link.

create table if not exists public.bm2_mensagens (
  id            uuid primary key default gen_random_uuid(),
  barbearia_id  uuid not null references public.barbearias(id) on delete cascade,
  -- null = mensagem para o dono
  barbeiro_id   uuid references public.barbeiros(id) on delete cascade,
  destino       text generated always as (coalesce(barbeiro_id::text, 'dono')) stored,
  tipo          text not null,
  -- o mesmo marco nunca entra duas vezes para o mesmo destino
  marco         text not null,
  titulo        text not null,
  corpo         text not null default '',
  blocos        jsonb not null default '[]'::jsonb,
  acoes         jsonb not null default '[]'::jsonb,
  dados         jsonb,
  criada_em     timestamptz not null default now(),
  lida_em       timestamptz,
  resolvida_em  timestamptz,
  resultado     text,
  constraint bm2_mensagens_marco_unico unique (barbearia_id, destino, marco)
);

create index if not exists bm2_mensagens_feed
  on public.bm2_mensagens (barbearia_id, destino, criada_em desc);

alter table public.bm2_mensagens enable row level security;

comment on table public.bm2_mensagens is
  'BarberMeta 2.0: mensagens do gerente (dono e barbeiros). Lidas e escritas só pelo servidor.';
