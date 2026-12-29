with
f as (
  select 'F '||p.proname||'('||pg_get_function_identity_arguments(p.oid)||') '||md5(pg_get_functiondef(p.oid)) as l
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname like 'ag\_%' and p.prokind in ('f','p')
),
c as (
  select 'C '||c.table_name||'.'||c.column_name||' '||c.data_type||' '||coalesce(c.column_default,'')||' '||c.is_nullable as l
  from information_schema.columns c
  where c.table_schema='public' and c.table_name like 'ag\_%'
),
k as (
  select 'K '||cl.relname||' '||co.conname||' '||pg_get_constraintdef(co.oid) as l
  from pg_constraint co join pg_class cl on cl.oid=co.conrelid join pg_namespace n on n.oid=cl.relnamespace
  where n.nspname='public' and cl.relname like 'ag\_%'
),
i as (
  select 'I '||indexname||' '||indexdef as l from pg_indexes where schemaname='public' and tablename like 'ag\_%'
),
t as (
  select 'T '||tg.tgname||' '||pg_get_triggerdef(tg.oid) as l
  from pg_trigger tg join pg_class cl on cl.oid=tg.tgrelid join pg_namespace n on n.oid=cl.relnamespace
  where n.nspname='public' and cl.relname like 'ag\_%' and not tg.tgisinternal
),
r as (
  select 'R '||cl.relname||' '||cl.relrowsecurity::text||' '||cl.relforcerowsecurity::text as l
  from pg_class cl join pg_namespace n on n.oid=cl.relnamespace
  where n.nspname='public' and cl.relname like 'ag\_%' and cl.relkind in ('r','p')
),
pol as (
  select 'P '||tablename||' '||policyname||' '||cmd||' '||coalesce(qual,'')||' '||coalesce(with_check,'') as l
  from pg_policies where schemaname='public' and tablename like 'ag\_%'
),
pf as (
  select 'X '||p.proname||'('||pg_get_function_identity_arguments(p.oid)||') '
         ||has_function_privilege('anon',p.oid,'EXECUTE')::text||' '||has_function_privilege('authenticated',p.oid,'EXECUTE')::text as l
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname like 'ag\_%' and p.prokind in ('f','p')
),
todas as (select l from f union all select l from c union all select l from k union all select l from i
          union all select l from t union all select l from r union all select l from pol)
select (select count(*) from todas) as n_obj,
       md5((select string_agg(l, E'\n' order by l) from todas)) as fp_codigo,
       (select count(*) from pf where l like '% true %' or l like '% true') as n_exec_publico,
       md5((select string_agg(l, E'\n' order by l) from pf)) as fp_permissoes;
