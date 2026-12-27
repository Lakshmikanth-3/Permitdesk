import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { config } from "dotenv";
import { Pool } from "pg";
import { randomBytes } from "node:crypto";
import { dispatch } from "../src/server/api";
import { migrate } from "../scripts/migrate";
import { demoIds, demoPassword, sampleTypeData, seed } from "../scripts/seed";
import { emptyContent, precautionsFor } from "../src/domain/permit-types";
import { Permit, PermitType } from "../src/domain/model";
import { databaseNow, one, pool, rows } from "../src/server/db";
import { canApproveSlot } from "../src/domain/lifecycle";
import { loadActor } from "../src/server/auth";
import { startExpiryWorker } from "../scripts/expiry-worker";

config({ path: ".env.local", quiet: true });
const url = process.env.TEST_DATABASE_URL;
if (!url)
  throw new Error(
    "TEST_DATABASE_URL is required. Run npm run demo -- --db-only first.",
  );
if (url === process.env.DATABASE_URL)
  throw new Error("Integration tests require a separate database");
process.env.DATABASE_URL = url;
const schema = `test_${randomBytes(6).toString("hex")}`;
process.env.PG_SCHEMA = schema;
process.env.ALLOW_DEMO_SEED = "true";
const adminPool = new Pool({ connectionString: url });
const cookies: Record<string, string> = {};
type Result = { status: number; body: any; response: Response };
async function api(
  path: string,
  method = "GET",
  body?: unknown,
  role = "requester",
  origin = true,
): Promise<Result> {
  const headers: Record<string, string> = {};
  if (cookies[role]) headers.cookie = cookies[role];
  if (origin) headers.origin = "http://localhost:3000";
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await dispatch(
    new Request(`http://localhost:3000/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  return { status: response.status, body: await response.json(), response };
}
async function loginAs(role: string, email: string) {
  const r = await api(
    "/auth/login",
    "POST",
    { email, password: demoPassword },
    "none",
  );
  assert.equal(r.status, 200, JSON.stringify(r.body));
  cookies[role] = r.response.headers.get("set-cookie")!.split(";")[0];
  return r;
}
async function create(
  type: PermitType = "WORKING_AT_HEIGHT",
  extra: Record<string, unknown> = {},
  role = "requester",
): Promise<Permit> {
  const now = await databaseNow();
  const content = {
    ...emptyContent(type),
    equipmentId: "40000000-0000-4000-8000-000000000001",
    title: "Integration test work",
    team: "Test maintenance team",
    description: "Controlled integration test job",
    exactLocation: "North platform, bay 2",
    plannedStart: new Date(now.getTime() - 3600000).toISOString(),
    plannedEnd: new Date(now.getTime() + 3600000).toISOString(),
    hazards: ["Stored energy"],
    ppe: ["Safety helmet"],
    precautions: precautionsFor(type).map((p) => p.key),
    typeData: sampleTypeData(type, now),
    ...extra,
  };
  const r = await api("/permits", "POST", content, role);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}
async function action(
  p: Permit,
  action: string,
  role = "requester",
  extra: Record<string, unknown> = {},
) {
  return api(
    `/permits/${p.id}/actions`,
    "POST",
    {
      action,
      expectedRevision: p.revision,
      comment: "Integration test evidence",
      ...extra,
    },
    role,
  );
}
async function fresh(p: Permit) {
  return (await one<Permit>("SELECT * FROM permits WHERE id=$1", [p.id]))!;
}
async function submitted(
  type: PermitType = "WORKING_AT_HEIGHT",
  extra: Record<string, unknown> = {},
  role = "requester",
) {
  let p = await create(type, extra, role);
  const r = await action(p, "submit", role);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return fresh(p);
}
async function approved(type: PermitType = "WORKING_AT_HEIGHT") {
  let p = await submitted(type);
  assert.equal((await action(p, "approve_area", "owner")).status, 200);
  p = await fresh(p);
  assert.equal((await action(p, "approve_safety", "safety")).status, 200);
  p = await fresh(p);
  assert.equal(p.status, "APPROVED");
  return p;
}
async function active(type: PermitType = "WORKING_AT_HEIGHT") {
  let p = await approved(type);
  const r = await action(p, "activate");
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return fresh(p);
}
before(async () => {
  await adminPool.query(`CREATE SCHEMA ${schema}`);
  await migrate();
  await seed();
  for (const [role, email] of [
    ["requester", "requester@permitdesk.test"],
    ["owner", "area@permitdesk.test"],
    ["safety", "safety@permitdesk.test"],
    ["admin", "admin@permitdesk.test"],
  ])
    await loginAs(role, email);
});
after(async () => {
  await pool().end();
  await adminPool.query(`DROP SCHEMA ${schema} CASCADE`);
  await adminPool.end();
});

test("the populated seed expires its example and reruns without reviving or duplicating permits", async () => {
  const example = await one<Permit>(
    "SELECT p.* FROM permits p JOIN demo_seed_records d ON d.permit_id=p.id WHERE d.key='expired-hot'",
  );
  assert(example);
  assert.equal(example.status, "EXPIRED");
  const before = await one<{ count: string }>(
    "SELECT count(*) AS count FROM permits",
  );
  const history = await rows(
    "SELECT * FROM audit_events WHERE permit_id=$1 ORDER BY id",
    [example.id],
  );
  await seed();
  const after = await one<{ count: string }>(
    "SELECT count(*) AS count FROM permits",
  );
  assert.equal(after?.count, before?.count);
  assert.deepEqual(await fresh(example), example);
  assert.deepEqual(
    await rows("SELECT * FROM audit_events WHERE permit_id=$1 ORDER BY id", [
      example.id,
    ]),
    history,
  );
});

test("HTTP auth: sessions, origin checks, role checks and payload allowlist", async () => {
  assert.equal((await api("/permits", "GET", undefined, "none")).status, 401);
  assert.equal(
    (await api("/permits", "POST", {}, "requester", false)).status,
    403,
  );
  assert.equal(
    (await api("/permits", "POST", { ...emptyContent(), status: "ACTIVE" }))
      .status,
    422,
  );
  assert.equal(
    (await api("/permits", "POST", emptyContent(), "owner")).status,
    403,
  );
  assert.equal(
    (await api("/admin", "GET", undefined, "requester")).status,
    403,
  );
  assert.equal((await api("/admin")).status, 403);
  const data = await api("/admin", "GET", undefined, "admin");
  assert.equal(data.status, 200);
  assert.equal(data.body.users.length, 4);
  assert(!JSON.stringify(data.body).includes("passwordHash"));
  assert(!JSON.stringify(data.body).includes("password_hash"));
  const login = await loginAs("requester", "requester@permitdesk.test");
  assert.match(login.response.headers.get("set-cookie")!, /HttpOnly/);
  assert.equal(
    (
      await api(
        "/auth/login",
        "POST",
        { email: "requester@permitdesk.test", password: "wrong" },
        "none",
      )
    ).status,
    401,
  );
});
test("HTTP direct illegal transitions and work logging are rejected", async () => {
  const p = await create();
  assert.equal((await action(p, "activate")).status, 409);
  assert.equal(
    (await action(p, "log_work", "requester", { minutes: 1 })).status,
    409,
  );
  assert.equal((await action(p, "approve_area", "requester")).status, 403);
  assert.equal((await fresh(p)).status, "DRAFT");
});
test("HTTP admin cannot approve its own permit in either slot", async () => {
  const p = await submitted("WORKING_AT_HEIGHT", {}, "admin");
  for (const name of ["approve_area", "approve_safety", "reject"]) {
    const r = await action(p, name, "admin");
    assert.equal(r.status, 403);
    assert.equal(r.body.code, "SELF_APPROVAL");
  }
  assert.equal(
    (await rows("SELECT * FROM approvals WHERE permit_id=$1", [p.id])).length,
    0,
  );
});
test("HTTP and SQL both enforce area ownership", async () => {
  const newUser = await api(
    "/admin/users",
    "POST",
    {
      name: "Other area owner",
      email: "other-owner@permitdesk.test",
      password: demoPassword,
      role: "AREA_OWNER",
      active: true,
      areaIds: [demoIds.otherArea],
    },
    "admin",
  );
  assert.equal(newUser.status, 201, JSON.stringify(newUser.body));
  const p = await submitted("WORKING_AT_HEIGHT", {
    equipmentId: "40000000-0000-4000-8000-000000000006",
  });
  assert.equal((await action(p, "approve_area", "owner")).status, 403);
  await assert.rejects(
    () =>
      pool().query(
        "INSERT INTO approvals(permit_id,content_revision,role,actor_id,decision,comment) VALUES($1,$2,'AREA_OWNER',$3,'APPROVED','Bypass attempt')",
        [p.id, p.contentRevision, demoIds.owner],
      ),
    /Area not assigned/,
  );
  await loginAs("other-owner", "other-owner@permitdesk.test");
  assert.equal((await action(p, "approve_area", "other-owner")).status, 200);
});
test("concurrent approvals serialize, return a stale-revision conflict, and can be retried safely", async () => {
  let p = await submitted();
  const results = await Promise.all([
    action(p, "approve_area", "owner"),
    action(p, "approve_safety", "safety"),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  p = await fresh(p);
  const missing = results[0].status === 409 ? "approve_area" : "approve_safety";
  const role = missing === "approve_area" ? "owner" : "safety";
  assert.equal((await action(p, missing, role)).status, 200);
  p = await fresh(p);
  assert.equal(p.status, "APPROVED");
  const decisions = await rows("SELECT * FROM approvals WHERE permit_id=$1", [
    p.id,
  ]);
  assert.equal(decisions.length, 2);
  assert.equal((await action(p, "activate")).status, 200);
  p = await fresh(p);
  assert.equal((await action(p, "suspend", "requester")).status, 403);
  assert.equal((await action(p, "suspend", "safety")).status, 200);
  p = await fresh(p);
  assert.equal(
    (await action(p, "log_work", "requester", { minutes: 1 })).status,
    409,
  );
  assert.equal((await action(p, "resume", "safety")).status, 200);
});
test("approval cannot authorize a future start time", async () => {
  let p = await submitted("WORKING_AT_HEIGHT", {
    plannedStart: new Date(Date.now() + 1800000).toISOString(),
    plannedEnd: new Date(Date.now() + 3600000).toISOString(),
  });
  assert.equal((await action(p, "approve_area", "owner")).status, 200);
  p = await fresh(p);
  assert.equal((await action(p, "approve_safety", "safety")).status, 200);
  p = await fresh(p);
  const r = await action(p, "activate");
  assert.equal(r.status, 409);
  assert.equal(r.body.code, "TOO_EARLY");
});
test("expiry persists when an action fails, is audited once, and cannot reactivate", async () => {
  const p = await submitted("WORKING_AT_HEIGHT", {
    plannedEnd: new Date(Date.now() + 1800).toISOString(),
  });
  await new Promise((resolve) => setTimeout(resolve, 1900));
  const r = await action(p, "activate");
  assert.equal(r.status, 409);
  assert.equal(r.body.code, "PERMIT_EXPIRED");
  const expired = await fresh(p);
  assert.equal(expired.status, "EXPIRED");
  assert.equal(
    (
      await rows(
        "SELECT * FROM audit_events WHERE permit_id=$1 AND action='EXPIRED'",
        [p.id],
      )
    ).length,
    1,
  );
  assert.equal((await action(expired, "activate")).status, 409);
  assert.equal(
    (await action(expired, "request_extension", "requester", { hours: 1 }))
      .status,
    409,
  );
  await assert.rejects(
    () =>
      pool().query("UPDATE permits SET status='ACTIVE' WHERE id=$1", [p.id]),
    /Illegal activation/,
  );
});
test("the database refuses a permit inserted in any state other than draft", async () => {
  const p = await create();
  for (const status of ["PENDING_APPROVAL", "APPROVED", "ACTIVE", "SUSPENDED"])
    await assert.rejects(
      () =>
        pool().query(
          "INSERT INTO permits(type,requester_id,status,planned_start,planned_end) SELECT type,requester_id,$2,planned_start,planned_end FROM permits WHERE id=$1",
          [p.id, status],
        ),
      /New permits must start as drafts/,
      `${status} was accepted`,
    );
});
test("submitted edits invalidate previous approvals and retain readable before/after evidence", async () => {
  const p = await approved();
  const {
    type,
    equipmentId,
    title,
    team,
    description,
    exactLocation,
    plannedStart,
    plannedEnd,
    hazards,
    ppe,
    precautions,
    additionalPrecautions,
    workOrderRef,
    referenceUrl,
    typeData,
  } = p;
  const content = {
    type,
    equipmentId,
    title: `${title} amended`,
    team,
    description,
    exactLocation,
    plannedStart,
    plannedEnd,
    hazards,
    ppe,
    precautions,
    additionalPrecautions,
    workOrderRef,
    referenceUrl,
    typeData,
  };
  const r = await api(`/permits/${p.id}`, "PATCH", {
    expectedRevision: p.revision,
    comment: "Scope clarified before work",
    content,
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const changed = await fresh(p);
  assert.equal(changed.status, "PENDING_APPROVAL");
  assert.equal(changed.contentRevision, p.contentRevision + 1);
  const detail = await api(`/permits/${p.id}`);
  assert.equal(detail.body.approvals.length, 2);
  assert(detail.body.audit.some((a: any) => a.action === "APPROVALS_RESET"));
  assert(
    detail.body.audit.some(
      (a: any) =>
        a.action === "FIELD_EDITED" &&
        a.toValue.field === "title" &&
        a.fromValue.value === title,
    ),
  );
  assert.equal((await action(p, "cancel")).status, 409);
});
test("closure requires notes, no occupants, and independent safety verification", async () => {
  let p = await active();
  assert.equal(
    (await action(p, "close", "requester", { comment: "" })).status,
    422,
  );
  assert.equal((await action(p, "close")).status, 200);
  p = await fresh(p);
  assert.equal(p.status, "CLOSED");
  assert.equal(
    (
      await action(p, "verify", "requester", {
        areaClean: true,
        equipmentSafe: true,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await action(p, "verify", "safety", {
        areaClean: false,
        equipmentSafe: true,
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await action(p, "verify", "safety", {
        areaClean: true,
        equipmentSafe: true,
      })
    ).status,
    200,
  );
  p = await fresh(p);
  assert.equal(p.status, "CLOSED_VERIFIED");
  assert.equal((await action(p, "cancel")).status, 409);
});
test("extension needs a separate safety decision and cannot exceed the cap", async () => {
  let p = await active();
  const initialEnd = Date.parse(p.plannedEnd!);
  for (let n = 0; n < 2; n++) {
    assert.equal(
      (await action(p, "request_extension", "requester", { hours: 2 })).status,
      200,
    );
    p = await fresh(p);
    assert.equal(Date.parse(p.plannedEnd!), initialEnd + n * 7200000);
    assert.equal(
      (await action(p, "approve_extension", "requester")).status,
      403,
    );
    assert.equal((await action(p, "approve_extension", "safety")).status, 200);
    p = await fresh(p);
  }
  assert.equal(p.extendedHours, 4);
  assert.equal(Date.parse(p.plannedEnd!), initialEnd + 14400000);
  assert.equal(
    (await action(p, "request_extension", "requester", { hours: 1 })).status,
    409,
  );
  assert.equal(
    (
      await rows(
        "SELECT * FROM audit_events WHERE permit_id=$1 AND action='EXTENSION_APPROVED'",
        [p.id],
      )
    ).length,
    2,
  );
});
test("confined-space entry requires ACTIVE; exits remain possible after emergency suspension", async () => {
  let p = await approved("CONFINED_SPACE");
  assert.equal(
    (
      await action(p, "enter", "requester", {
        name: "Contractor A",
        company: "Test team",
      })
    ).status,
    409,
  );
  assert.equal((await action(p, "activate")).status, 200);
  p = await fresh(p);
  assert.equal(
    (
      await action(p, "enter", "requester", {
        name: "Contractor A",
        company: "Test team",
      })
    ).status,
    200,
  );
  p = await fresh(p);
  assert.equal((await action(p, "close")).status, 409);
  assert.equal((await action(p, "suspend", "safety")).status, 200);
  p = await fresh(p);
  const entry = (await one<{ id: string }>(
    "SELECT id FROM entries WHERE permit_id=$1 AND exited_at IS NULL",
    [p.id],
  ))!;
  assert.equal(
    (await action(p, "exit", "requester", { entryId: entry.id })).status,
    200,
  );
  assert(
    (await one<{ exitedAt: string }>(
      "SELECT exited_at FROM entries WHERE id=$1",
      [entry.id],
    ))!.exitedAt,
  );
});
test("audit and approval records reject update, delete and truncate at the database", async () => {
  const p = await approved();
  await assert.rejects(
    () =>
      pool().query(
        "UPDATE audit_events SET comment='tampered' WHERE permit_id=$1",
        [p.id],
      ),
    /immutable/,
  );
  await assert.rejects(
    () => pool().query("DELETE FROM audit_events WHERE permit_id=$1", [p.id]),
    /immutable/,
  );
  await assert.rejects(
    () => pool().query("TRUNCATE audit_events"),
    /immutable/,
  );
  await assert.rejects(
    () => pool().query("DELETE FROM approvals WHERE permit_id=$1", [p.id]),
    /immutable/,
  );
  assert.equal(
    (await rows("SELECT * FROM approvals WHERE permit_id=$1", [p.id])).length,
    2,
  );
});
test("overlapping hot work and confined-space jobs warn across equipment in the same area", async () => {
  const record = await one<{ permitId: string }>(
    "SELECT permit_id FROM demo_seed_records WHERE key='pending-entry'",
  );
  const detail = await api(`/permits/${record!.permitId}`);
  assert.equal(detail.status, 200);
  assert(detail.body.warnings.some((p: Permit) => p.type === "HOT_WORK"));
  const pending = await api("/permits?mine=true", "GET", undefined, "owner");
  assert.equal(pending.status, 200);
  assert(
    pending.body.permits.every((p: Permit) => p.status === "PENDING_APPROVAL"),
  );
});

test("gas retests are immutable observations and unsafe results keep work suspended", async () => {
  let p = await active("HOT_WORK");
  const original = { ...p.typeData };
  assert.equal((await action(p, "suspend", "safety")).status, 200);
  p = await fresh(p);
  const reading = {
    oxygen: 18,
    lel: 0,
    testTime: (await databaseNow()).toISOString(),
    testedBy: "Authorized gas tester",
  };
  assert.equal(
    (await action(p, "record_gas_test", "requester", { gasTest: reading }))
      .status,
    403,
  );
  const old = await action(p, "record_gas_test", "safety", {
    gasTest: {
      ...reading,
      testTime: new Date(Date.now() - 300000).toISOString(),
    },
  });
  assert.equal(old.status, 422);
  assert.equal(old.body.code, "OLD_GAS_TEST");
  const recorded = await action(p, "record_gas_test", "safety", {
    gasTest: reading,
  });
  assert.equal(recorded.status, 200, JSON.stringify(recorded.body));
  p = await fresh(p);
  assert.equal(p.status, "SUSPENDED");
  const denied = await action(p, "resume", "safety");
  assert.equal(denied.status, 422);
  assert.equal(denied.body.code, "UNSAFE_ATMOSPHERE");
  assert.equal(
    (
      await action(p, "record_gas_test", "safety", {
        gasTest: {
          ...reading,
          oxygen: 20.9,
          testTime: (await databaseNow()).toISOString(),
        },
      })
    ).status,
    200,
  );
  p = await fresh(p);
  assert.equal((await action(p, "resume", "safety")).status, 200);
  p = await fresh(p);
  assert.equal(p.status, "ACTIVE");
  assert.deepEqual(p.typeData, original);
  assert.equal(p.contentRevision, 1);
  const detail = await api(`/permits/${p.id}`);
  assert.equal(detail.body.gasTests.length, 2);
  assert.equal(detail.body.approvals.length, 2);
  assert.equal(
    detail.body.audit.filter(
      (event: any) => event.action === "GAS_TEST_RECORDED",
    ).length,
    2,
  );
  await assert.rejects(
    () =>
      pool().query(
        "UPDATE gas_tests SET comment='tampered' WHERE permit_id=$1",
        [p.id],
      ),
    /immutable/,
  );
  await assert.rejects(
    () => pool().query("DELETE FROM gas_tests WHERE permit_id=$1", [p.id]),
    /immutable/,
  );
});
test("confined-space retests require both toxic-gas readings and reject expired permits", async () => {
  let p = await active("CONFINED_SPACE");
  assert.equal((await action(p, "suspend", "safety")).status, 200);
  p = await fresh(p);
  const reading = {
    oxygen: 20.9,
    lel: 0,
    testTime: (await databaseNow()).toISOString(),
    testedBy: "Authorized gas tester",
  };
  assert.equal(
    (await action(p, "record_gas_test", "safety", { gasTest: reading })).status,
    422,
  );
  assert.equal(
    (
      await action(p, "record_gas_test", "safety", {
        gasTest: { ...reading, h2s: 0, co: 0 },
      })
    ).status,
    200,
  );
  p = await fresh(p);
  await pool().query(
    "UPDATE permits SET planned_end=clock_timestamp()-interval '1 second' WHERE id=$1",
    [p.id],
  );
  const expired = await action(p, "record_gas_test", "safety", {
    gasTest: { ...reading, h2s: 0, co: 0 },
  });
  assert.equal(expired.status, 409);
  assert.equal(expired.body.code, "PERMIT_EXPIRED");
});

test("electrical submission and submitted edits reject a contradictory equipment tag", async () => {
  const now = await databaseNow();
  let p = await create("ELECTRICAL_LOTO", {
    equipmentId: "40000000-0000-4000-8000-000000000004",
    typeData: {
      ...sampleTypeData("ELECTRICAL_LOTO", now),
      equipmentTag: "WRONG-99",
    },
  });
  const denied = await action(p, "submit");
  assert.equal(denied.status, 422);
  assert.equal(denied.body.code, "EQUIPMENT_TAG_MISMATCH");
  p = await fresh(p);
  assert.equal(p.status, "DRAFT");
  const content = Object.fromEntries(
    Object.keys(emptyContent()).map((key) => [key, p[key as keyof Permit]]),
  );
  content.typeData = { ...p.typeData, equipmentTag: "MCC-03" };
  const corrected = await api(`/permits/${p.id}`, "PATCH", {
    expectedRevision: p.revision,
    comment: "Corrected the isolation tag to match the selected MCC",
    content,
  });
  assert.equal(corrected.status, 200, JSON.stringify(corrected.body));
  p = await fresh(p);
  assert.equal((await action(p, "submit")).status, 200);
  p = await fresh(p);
  const revised = await api(`/permits/${p.id}`, "PATCH", {
    expectedRevision: p.revision,
    comment: "Attempted contradictory isolation tag",
    content: {
      ...content,
      typeData: { ...p.typeData, equipmentTag: "WRONG-99" },
    },
  });
  assert.equal(revised.status, 422);
  assert.equal(revised.body.code, "EQUIPMENT_TAG_MISMATCH");
  const unchanged = await fresh(p);
  assert.equal(unchanged.revision, p.revision);
  assert.equal(unchanged.contentRevision, p.contentRevision);
  assert.equal(unchanged.status, "PENDING_APPROVAL");
  assert.equal(unchanged.typeData.equipmentTag, "MCC-03");
});

test("excavation uses shared validation, approvals, lifecycle and immutable audit", async () => {
  const now = await databaseNow();
  const incomplete = await create("EXCAVATION", {
    typeData: { ...sampleTypeData("EXCAVATION", now), utilitiesMarked: false },
  });
  const denied = await action(incomplete, "submit");
  assert.equal(denied.status, 422);
  assert.equal(denied.body.code, "INVALID_FIELDS");
  assert.match(denied.body.error, /Underground services located and marked/);
  let p = await active("EXCAVATION");
  assert.equal(p.status, "ACTIVE");
  assert.equal((await action(p, "suspend", "safety")).status, 200);
  p = await fresh(p);
  assert.equal((await action(p, "resume", "safety")).status, 200);
  p = await fresh(p);
  assert.equal((await action(p, "close")).status, 200);
  p = await fresh(p);
  assert.equal(
    (
      await action(p, "verify", "safety", {
        areaClean: true,
        equipmentSafe: true,
      })
    ).status,
    200,
  );
  p = await fresh(p);
  assert.equal(p.status, "CLOSED_VERIFIED");
  const detail = await api(`/permits/${p.id}`);
  assert.equal(detail.body.approvals.length, 2);
  assert.equal(
    detail.body.permit.typeData.utilityClearanceRef,
    sampleTypeData("EXCAVATION", now).utilityClearanceRef,
  );
  assert(
    detail.body.audit.some(
      (event: any) =>
        event.action === "STATE_CHANGED" && event.toValue === "CLOSED_VERIFIED",
    ),
  );
});

test("the expiry timer persists expiry without browser or API reads", async () => {
  const now = await databaseNow();
  const p = await submitted("WORKING_AT_HEIGHT", {
    plannedEnd: new Date(now.getTime() + 2000).toISOString(),
  });
  const stop = startExpiryWorker(50);
  try {
    const deadline = Date.now() + 6000;
    let status = p.status;
    while (Date.now() < deadline) {
      // Direct SELECT only: this does not call the API's expiry reconciliation.
      status = (await fresh(p)).status;
      if (status === "EXPIRED") break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(status, "EXPIRED");
    const events = await rows<{ actorId: string | null }>(
      "SELECT actor_id FROM audit_events WHERE permit_id=$1 AND action='EXPIRED'",
      [p.id],
    );
    assert.equal(events.length, 1);
    assert.equal(events[0].actorId, null);
  } finally {
    stop();
  }
});

test("register searches the complete history, pages without duplicates, and counts all matching records", async () => {
  await pool().query(
    "INSERT INTO permits(type,requester_id,title,team) SELECT 'WORKING_AT_HEIGHT',$1,'History pagination fixture ' || n,'Pagination search crew' FROM generate_series(1,305) n",
    [demoIds.requester],
  );
  const first = await api("/permits?q=History%20pagination%20fixture&limit=25");
  const second = await api(
    "/permits?q=History%20pagination%20fixture&limit=25&offset=25",
  );
  const last = await api(
    "/permits?q=History%20pagination%20fixture&limit=25&offset=300",
  );
  for (const result of [first, second, last]) {
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.total, 305);
  }
  assert.equal(first.body.permits.length, 25);
  assert.equal(last.body.permits.length, 5);
  assert.equal(
    new Set([...first.body.permits, ...second.body.permits].map((p) => p.id))
      .size,
    50,
  );
  const crew = await api(
    "/permits?q=Pagination%20search%20crew&scope=requests&limit=1",
  );
  assert.equal(crew.body.total, 305);
  assert.equal(crew.body.permits.length, 1);
  const beyond = await api(
    "/permits?q=History%20pagination%20fixture&offset=500",
  );
  assert.equal(beyond.body.total, 305);
  assert.equal(beyond.body.permits.length, 0);
  for (const query of [
    "limit=0",
    "limit=301",
    "offset=-1",
    "offset=1.5",
    "scope=other",
    "from=2027-01-02T00:00:00Z&to=2027-01-01T00:00:00Z",
  ])
    assert.equal((await api("/permits?" + query)).status, 422);
});
test("pending approval filtering precedes pagination and agrees with the domain policy for every role", async () => {
  const p = await submitted();
  await action(p, "approve_area", "owner");
  const waiting = await rows<Permit>(
    "SELECT * FROM permits WHERE status='PENDING_APPROVAL'",
  );
  for (const [role, id] of [
    ["requester", demoIds.requester],
    ["owner", demoIds.owner],
    ["safety", demoIds.safety],
    ["admin", demoIds.admin],
  ]) {
    const actor = (await loadActor(id))!;
    const expected: string[] = [];
    for (const permit of waiting) {
      const decisions = await rows<any>(
        "SELECT * FROM approvals WHERE permit_id=$1",
        [permit.id],
      );
      if (
        canApproveSlot(permit, actor, "AREA_OWNER", decisions) ||
        canApproveSlot(permit, actor, "SAFETY_OFFICER", decisions)
      )
        expected.push(permit.id);
    }
    const result = await api(
      "/permits?mine=true&limit=1",
      "GET",
      undefined,
      role,
    );
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.total, expected.length);
    assert.equal(result.body.summary.approvals, expected.length);
    assert.ok(
      result.body.permits.every((permit: Permit) =>
        expected.includes(permit.id),
      ),
    );
  }
});
