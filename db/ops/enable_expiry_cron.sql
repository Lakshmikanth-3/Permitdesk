-- Run only on the dedicated hosted PermitDesk database, after migrations.
-- Supabase supports pg_cron; ordinary local PostgreSQL uses npm run worker.
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- A named schedule is idempotent: the same name updates the existing job.
SELECT cron.schedule(
  'permitdesk-expiry',
  '* * * * *',
  'SELECT public.expire_due_permits();'
);

-- Confirm the actual deployed job and inspect a subsequent successful run.
SELECT jobid, jobname, schedule, active
FROM cron.job
WHERE jobname = 'permitdesk-expiry';

SELECT status, start_time, end_time, return_message
FROM cron.job_run_details
WHERE jobid = (SELECT jobid FROM cron.job WHERE jobname = 'permitdesk-expiry')
ORDER BY start_time DESC
LIMIT 5;
