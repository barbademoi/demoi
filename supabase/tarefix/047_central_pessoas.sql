-- Demôi Fire: aba Acessos.
-- 1) central_pessoas: marca de mentorado e anotação do admin, por e-mail (vale para os 3 apps).
-- 2) o registro de concessões passa a guardar também o que a Central faz (apps, validade, tirar acesso).

create table if not exists tarefix.central_pessoas (
  email text primary key check (email = lower(email)),
  mentorado boolean not null default false,
  nota text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

alter table tarefix.central_pessoas enable row level security;
revoke all on tarefix.central_pessoas from anon, authenticated;
grant all on tarefix.central_pessoas to service_role;

alter table public.admin_concessoes_log drop constraint if exists admin_concessoes_log_acao_check;
alter table public.admin_concessoes_log add constraint admin_concessoes_log_acao_check
  check (acao = any (array['conceder_acesso', 'conceder_plus', 'revogar_plus', 'central_app', 'central_mentorado']));

-- 3) contas para a aba Acessos numa consulta só: quando criou, último login e
--    último uso (a sessão renovada conta: quem fica logado no celular não faz login de novo).
create or replace function tarefix.central_contas()
returns table (id uuid, email text, nome text, criado_em timestamptz, ultimo_login timestamptz, ultimo_uso timestamptz, tarefix_only boolean)
language sql stable security definer
set search_path = ''
as $$
  select u.id, lower(u.email), nullif(u.raw_user_meta_data->>'nome', ''), u.created_at, u.last_sign_in_at,
         greatest(u.last_sign_in_at, s.ultimo), coalesce((u.raw_app_meta_data->>'tarefix_only')::boolean, false)
    from auth.users u
    left join (select user_id, max(coalesce(refreshed_at, updated_at)) as ultimo from auth.sessions group by user_id) s on s.user_id = u.id
   where u.email is not null and u.deleted_at is null
$$;
revoke all on function tarefix.central_contas() from public, anon, authenticated;
grant execute on function tarefix.central_contas() to service_role;

notify pgrst, 'reload schema';
