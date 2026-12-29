-- Periodic maintenance through pg_cron (ADR-0007). pg_cron exists on
-- Supabase (local and hosted) but not on plain PostgreSQL (embedded test
-- database), so the schedule is created only when the extension is available.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    -- Idempotent: replace the job if it exists.
    perform cron.unschedule(jobid) from cron.job where jobname = 'purge-expired';
    perform cron.schedule('purge-expired', '17 3 * * *', 'select app.purge_expired()');
  else
    raise notice 'pg_cron not available: maintenance schedule not created';
  end if;
end
$$;
