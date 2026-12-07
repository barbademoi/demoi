-- ════════════════════════════════════════════════════════════════════════════
-- UNIDADES DO BARBERMETA · várias barbearias num login só
--
-- ── O MODELO ────────────────────────────────────────────────────────────────
-- A unidade ABERTA continua sendo `usuarios.barbearia_id`. Trocar de unidade
-- é mudar essa coluna (pelo servidor, depois de conferir que a barbearia é do
-- dono). Assim as 17 policies de `get_barbearia_id()` e as dezenas de leituras
-- do app seguem funcionando sem mudar uma linha: cada uma enxerga a unidade
-- aberta, como sempre enxergou a barbearia única.
--
-- Esta tabela só guarda QUAIS barbearias são do dono:
--   - a principal (a barbearia com que a conta nasceu): segue o acesso da
--     conta, sem prazo próprio (`ate` null);
--   - as unidades extras: compradas (R$ 67/ano, `ate` = validade), vinculadas
--     pelo admin (outra conta que a pessoa já tinha) ou dadas pelo admin.
--
-- A linha da principal só é criada quando entra a primeira unidade extra:
-- conta sem unidade nenhuma não tem linha aqui e nada muda pra ela.
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists public.barbearia_unidades (
  barbearia_id uuid primary key references public.barbearias(id) on delete cascade,
  usuario_id   uuid not null references public.usuarios(id) on delete cascade,
  principal    boolean not null default false,
  -- validade da unidade extra (fuso São Paulo). null = sem prazo próprio: a
  -- principal (segue a conta) e a unidade vinculada de uma conta vitalícia.
  ate          date,
  origem       text not null default 'compra'
                 check (origem in ('principal', 'compra', 'vinculo', 'admin')),
  venda_id     uuid,
  criado_em    timestamptz not null default now()
);

create index if not exists barbearia_unidades_usuario on public.barbearia_unidades (usuario_id);
-- uma principal por conta
create unique index if not exists barbearia_unidades_uma_principal
  on public.barbearia_unidades (usuario_id) where principal;

alter table public.barbearia_unidades enable row level security;

-- O dono lê as próprias unidades. Escrita só pelo servidor (service role):
-- trocar, comprar e vincular passam por conferências que o navegador não faz.
drop policy if exists "dono_le_unidades" on public.barbearia_unidades;
create policy "dono_le_unidades" on public.barbearia_unidades
  for select to authenticated
  using (usuario_id = auth.uid());

comment on table public.barbearia_unidades is
  'Barbearias de cada conta do BarberMeta (unidades). A aberta é usuarios.barbearia_id.';

-- ── Régua da unidade: dentro da validade + 3 dias de carência ─────────────
create or replace function public.unidade_em_dia(p_ate date)
returns boolean
language sql
stable
as $$
  select p_ate is null
      or p_ate >= ((now() at time zone 'America/Sao_Paulo')::date - 3);
$$;

-- ── As perguntas sobre a BARBEARIA passam a enxergar as unidades ──────────
-- (caminho público da Brindoleta, sem usuário logado). Antes: "algum dono com
-- barbearia_id = p está em dia". Agora o dono também conta pela linha da
-- unidade (em dia), e a barbearia aberta que for unidade VENCIDA deixa de
-- contar: é a mesma régua que tranca o painel dela.
create or replace function public.assinatura_ativa_barbearia(p_barbearia_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.usuarios u
    left join public.barbearia_unidades bu
      on bu.barbearia_id = p_barbearia_id and bu.usuario_id = u.id
    where (u.barbearia_id = p_barbearia_id or bu.barbearia_id is not null)
      and (bu.barbearia_id is null or public.unidade_em_dia(bu.ate))
      and public.assinatura_ativa_conta(u.tipo_acesso, u.status_assinatura, u.valido_ate)
  );
$$;

create or replace function public.plus_manual_barbearia(p_barbearia_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.usuarios u
    left join public.barbearia_unidades bu
      on bu.barbearia_id = p_barbearia_id and bu.usuario_id = u.id
    where (u.barbearia_id = p_barbearia_id or bu.barbearia_id is not null)
      and (bu.barbearia_id is null or public.unidade_em_dia(bu.ate))
      and public.plus_manual_conta(u.plus_manual, u.plus_manual_ate)
  );
$$;

-- ── Conferência ───────────────────────────────────────────────────────────
do $$
begin
  if not public.unidade_em_dia(null) then
    raise exception 'unidade sem prazo deveria estar em dia';
  end if;
  if not public.unidade_em_dia(((now() at time zone 'America/Sao_Paulo')::date - 3)) then
    raise exception 'a carência de 3 dias sumiu';
  end if;
  if public.unidade_em_dia(((now() at time zone 'America/Sao_Paulo')::date - 4)) then
    raise exception 'unidade vencida há 4 dias deveria estar fora';
  end if;
end $$;
