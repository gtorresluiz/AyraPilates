-- Daily extension of recurring series (ADR-0007). The work runs in the app
-- (the domain generates occurrences in local time), so pg_cron calls
-- POST /api/internal/jobs/extend-series through pg_net. The URL and the
-- secret live in Supabase Vault, per environment (docs/operations.md):
--   select vault.create_secret('<https://site>', 'app_url');
--   select vault.create_secret('<JOB_SECRET>', 'job_secret');
-- Nothing is scheduled where pg_cron or pg_net is missing (embedded tests).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
    perform cron.unschedule(jobid) from cron.job where jobname = 'extend-series';
    -- 04:41 UTC, 01:41 in Sao Paulo: after the purge, before the clinic opens.
    perform cron.schedule('extend-series', '41 4 * * *', $job$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'app_url')
               || '/api/internal/jobs/extend-series',
        headers := jsonb_build_object(
          'authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'job_secret'),
          'content-type', 'application/json'),
        body := '{}'::jsonb,
        timeout_milliseconds := 60000)
    $job$);
  else
    raise notice 'pg_cron or pg_net not available: extend-series not scheduled';
  end if;
end
$$;
