import { Client } from "pg";

export const expiryJobName = "permitdesk-expiry";
export function schedulerConnection(applicationConnection: string) {
  const schedulerUrl = new URL(applicationConnection);
  schedulerUrl.pathname = `/${process.env.CRON_DATABASE ?? "postgres"}`;
  return schedulerUrl.toString();
}
export async function installHostedCron(applicationConnection: string) {
  const client = new Client({ connectionString: schedulerConnection(applicationConnection), connectionTimeoutMillis: 20000 });
  await client.connect();
  try {
    // Neon preloads pg_cron in postgres; the application lives in neondb.
    // pg_cron supports targeting the application via schedule_in_database.
    await client.query("CREATE EXTENSION IF NOT EXISTS pg_cron");
    await client.query("SELECT cron.schedule_in_database($1,$2,$3,$4)", [
      expiryJobName,
      "* * * * *",
      "SELECT public.expire_due_permits();",
      decodeURIComponent(new URL(applicationConnection).pathname.slice(1)),
    ]);
    const job = await client.query("SELECT jobid,jobname,schedule,database,active FROM cron.job WHERE jobname=$1", [expiryJobName]);
    console.log(JSON.stringify({ installedExpirySchedule: job.rows }));
  } finally { await client.end(); }
}
