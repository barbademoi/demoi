-- Financeiro no BarberMeta 2.0: o Admin 2 usa o Financeiro do titular.
--
-- O Controle Financeiro guarda tudo num jsonb por user_id (financeiro_state)
-- e libera pelo e-mail do login (financeiro_grants) ou pelo Plus da conta.
-- O Admin 2 é outro login da mesma barbearia: sem isto ele abriria o
-- Financeiro trancado e vazio. Aqui ele passa a ler e gravar o MESMO estado
-- do titular, e a ter o acesso que o titular tiver. O login de sempre não muda.

-- Titular da barbearia para o Financeiro: para o Admin 2, o login de sempre
-- da mesma barbearia (o mais antigo); para todo o resto, o próprio login.
create or replace function public.financeiro_dono()
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(
    (
      select t.id
      from public.usuarios a
      join public.usuarios t
        on t.barbearia_id = a.barbearia_id
       and t.id <> a.id
       and coalesce(t.origem, '') <> 'bm2_admin2'
      where a.id = auth.uid()
        and a.origem = 'bm2_admin2'
      order by t.created_at nulls last
      limit 1
    ),
    auth.uid()
  );
$$;

revoke all on function public.financeiro_dono() from public, anon;
grant execute on function public.financeiro_dono() to authenticated;

-- Acesso: o de antes (e-mail liberado ou Plus do login) ou, para o Admin 2,
-- o do titular da barbearia.
create or replace function public.has_financeiro()
returns boolean
language sql
stable
security definer
set search_path to 'public', 'auth'
as $$
  select
    exists (
      select 1
      from public.financeiro_grants g
      where lower(g.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
        and g.active = true
    )
    or public.plus_ativo()
    or exists (
      select 1
      from public.usuarios t
      join auth.users au on au.id = t.id
      where t.id = public.financeiro_dono()
        and t.id <> auth.uid()
        and (
          exists (
            select 1 from public.financeiro_grants g
            where lower(g.email) = lower(coalesce(au.email, '')) and g.active = true
          )
          or public.assinatura_ativa_conta(t.tipo_acesso, t.status_assinatura, t.valido_ate)
          or public.plus_manual_conta(t.plus_manual, t.plus_manual_ate)
        )
    );
$$;

-- O estado é o do titular (para o login de sempre, financeiro_dono() = ele mesmo).
drop policy if exists financeiro_state_rw on public.financeiro_state;
create policy financeiro_state_rw on public.financeiro_state
  for all
  using (user_id = public.financeiro_dono() and public.has_financeiro())
  with check (user_id = public.financeiro_dono() and public.has_financeiro());
