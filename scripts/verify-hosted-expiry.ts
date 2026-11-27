import { Client } from "pg";
import { loadActor } from "../src/server/auth";
import { databaseNow, one } from "../src/server/db";
import { createPermit, actOnPermit } from "../src/server/permits";
import { emptyContent, precautionsFor } from "../src/domain/permit-types";
import { demoIds, sampleTypeData } from "./seed";
import { expiryJobName, schedulerConnection } from "./hosted-cron";

// An explicit deployment check: create a real unapproved permit, then only SELECT.
// No browser/API reads or manual expiry function call can cause its expiration.
export async function verifyHostedExpiry(connection: string) {
  const actor = await loadActor(demoIds.requester);
  if (!actor)
    throw new Error(
      "Seed the dedicated demo database before expiry verification",
    );
  const now = await databaseNow();
  const permit = await createPermit(actor, {
    ...emptyContent("WORKING_AT_HEIGHT"),
    equipmentId: "40000000-0000-4000-8000-000000000001",
    title: "Access inspection — scheduled expiry verification",
    team: "Demo maintenance team",
    description:
      "Deployment verification only. No physical work or approval is requested.",
    exactLocation: "Marked north access platform at PR-101",
    plannedStart: new Date(now.getTime() - 60000).toISOString(),
    plannedEnd: new Date(now.getTime() + 30000).toISOString(),
    hazards: ["Falls"],
    ppe: ["Safety helmet"],
    precautions: precautionsFor("WORKING_AT_HEIGHT").map((item) => item.key),
    typeData: sampleTypeData("WORKING_AT_HEIGHT", now),
  });
  await actOnPermit(permit.id, actor, {
    action: "submit",
    expectedRevision: permit.revision,
  });
  console.log(
    JSON.stringify({
      expiryVerificationPermit: permit.number,
      validUntil: permit.plannedEnd,
    }),
  );
  const scheduler = new Client({
    connectionString: schedulerConnection(connection),
    connectionTimeoutMillis: 20000,
  });
  await scheduler.connect();
  try {
    const deadline = Date.now() + 105000;
    while (Date.now() < deadline) {
      const audit = await one<{ createdAt: string }>(
        "SELECT created_at::text AS created_at FROM audit_events WHERE permit_id=$1 AND action='EXPIRED' AND actor_id IS NULL ORDER BY id DESC LIMIT 1",
        [permit.id],
      );
      if (audit) {
        const run = await scheduler.query(
          "SELECT r.status,r.start_time,r.end_time FROM cron.job_run_details r JOIN cron.job j USING(jobid) WHERE j.jobname=$1 AND r.status='succeeded' AND r.start_time<=$2::timestamptz AND r.end_time>=$2::timestamptz ORDER BY r.start_time DESC LIMIT 1",
          [expiryJobName, audit.createdAt],
        );
        if (run.rowCount) {
          console.log(
            JSON.stringify({
              verified: "unattended-production-expiry",
              permit: permit.number,
              expiredAt: audit.createdAt,
              cronRun: run.rows[0],
            }),
          );
          return;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
    const recent = await scheduler.query(
      "SELECT r.status,r.return_message,r.start_time FROM cron.job_run_details r JOIN cron.job j USING(jobid) WHERE j.jobname=$1 ORDER BY r.start_time DESC LIMIT 3",
      [expiryJobName],
    );
    console.log(JSON.stringify({ recentCronRuns: recent.rows }));
    throw new Error(
      "No successful unattended expiry could be proven within the verification window",
    );
  } finally {
    await scheduler.end();
  }
}
