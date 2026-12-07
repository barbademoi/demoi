-- Demôi Fire: fechamento diário às 8h (resumo de ontem no celular do admin).
-- central_fechamentos: uma linha por dia fechado. É o cadeado (o pg_cron
-- rodando duas vezes não manda dois avisos) e o histórico do que foi enviado.
-- Só o servidor (service role) lê e grava: RLS ligado e nenhuma política.

create table if not exists tarefix.central_fechamentos (
  dia date primary key,
  titulo text not null,
  corpo text not null,
  resumo jsonb,
  enviado_em timestamptz,
  aparelhos int,
  criado_em timestamptz not null default now()
);
alter table tarefix.central_fechamentos enable row level security;
revoke all on tarefix.central_fechamentos from anon, authenticated;
grant all on tarefix.central_fechamentos to service_role;

-- 11h UTC = 8h em Brasília (sem horário de verão). O segredo é lido a cada disparo.
do $fora$
begin
  if to_regclass('cron.job') is null then
    raise notice '049: pg_cron não está instalado; a tabela foi criada, o agendamento não.';
    return;
  end if;
  if exists (select 1 from cron.job where jobname = 'demoi-fire-fechamento') then
    perform cron.unschedule('demoi-fire-fechamento');
  end if;
  perform cron.schedule(
    'demoi-fire-fechamento',
    '0 11 * * *',
    $job$
      select net.http_get(
        url := 'https://www.barbermeta.com.br/api/cron/fechamento',
        headers := jsonb_build_object(
          'x-barbermeta-cron', (select segredo_cron from public.push_config where id = 1)
        ),
        timeout_milliseconds := 55000
      );
    $job$
  );
end
$fora$;

notify pgrst, 'reload schema';
