import test from "node:test";
import assert from "node:assert/strict";
import {
  Actor,
  Approval,
  DomainError,
  Permit,
  statuses,
} from "../src/domain/model";
import {
  availableActions,
  effectiveStatus,
  transition,
  workReadiness,
} from "../src/domain/lifecycle";
import {
  emptyContent,
  precautionsFor,
  typeDefinitions,
  validateContent,
  validateGasRetest,
} from "../src/domain/permit-types";

const now = new Date("2026-11-26T08:00:00Z");
const requester: Actor = {
  id: "requester",
  name: "Requester",
  email: "r@example.test",
  role: "REQUESTER",
  areaIds: [],
  active: true,
};
const owner: Actor = {
  ...requester,
  id: "owner",
  role: "AREA_OWNER",
  areaIds: ["area-a"],
};
const safety: Actor = { ...requester, id: "safety", role: "SAFETY_OFFICER" };
const admin: Actor = { ...requester, id: "admin", role: "ADMIN" };
const permit: Permit = {
  ...emptyContent("WORKING_AT_HEIGHT"),
  id: "permit",
  number: "PTW-1",
  status: "DRAFT",
  requesterId: requester.id,
  areaId: "area-a",
  revision: 1,
  contentRevision: 1,
  originalEnd: "2026-11-26T10:00:00Z",
  plannedStart: "2026-11-26T07:00:00Z",
  plannedEnd: "2026-11-26T10:00:00Z",
  extendedHours: 0,
  completionNotes: null,
  verificationNotes: null,
  createdAt: now.toISOString(),
  updatedAt: now.toISOString(),
};
const approvals: Approval[] = [owner, safety].map((actor, i) => ({
  id: `a${i}`,
  permitId: permit.id,
  contentRevision: 1,
  role: actor.role as Approval["role"],
  actorId: actor.id,
  decision: "APPROVED",
  comment: "Checked",
  signature: null,
  createdAt: now.toISOString(),
}));
const context = { now, approvals };
function fails(fn: () => unknown, code: string) {
  assert.throws(
    fn,
    (e: unknown) => e instanceof DomainError && e.code === code,
  );
}

test("full legal lifecycle requires independent approvals and handback", () => {
  let p = { ...permit };
  p.status = transition(p, requester, "submit", context);
  assert.equal(p.status, "PENDING_APPROVAL");
  assert.equal(
    transition(p, owner, "approve_area", { now, approvals: [] }),
    "PENDING_APPROVAL",
  );
  p.status = "APPROVED";
  p.status = transition(p, requester, "activate", context);
  assert.equal(p.status, "ACTIVE");
  p.status = transition(p, safety, "suspend", context);
  assert.equal(p.status, "SUSPENDED");
  p.status = transition(p, safety, "resume", context);
  assert.equal(p.status, "ACTIVE");
  p.status = transition(p, requester, "close", context);
  assert.equal(p.status, "CLOSED");
  p.status = transition(p, safety, "verify", context);
  assert.equal(p.status, "CLOSED_VERIFIED");
});
test("every role including admin is forbidden from self-approval", () => {
  for (const actor of [requester, owner, safety, admin])
    for (const action of [
      "approve_area",
      "approve_safety",
      "reject",
    ] as const) {
      fails(
        () =>
          transition(
            { ...permit, status: "PENDING_APPROVAL", requesterId: actor.id },
            actor,
            action,
            { now, approvals: [] },
          ),
        "SELF_APPROVAL",
      );
    }
});
test("requesters and owners from another area cannot approve", () => {
  const p = { ...permit, status: "PENDING_APPROVAL" as const };
  fails(
    () =>
      transition(p, { ...requester, id: "someone-else" }, "approve_area", {
        now,
        approvals: [],
      }),
    "FORBIDDEN",
  );
  fails(
    () =>
      transition(p, { ...owner, areaIds: ["area-b"] }, "approve_area", {
        now,
        approvals: [],
      }),
    "FORBIDDEN",
  );
  fails(
    () => transition(p, owner, "approve_safety", { now, approvals: [] }),
    "FORBIDDEN",
  );
});
test("approval of an old revision or a single person is insufficient", () => {
  const p = { ...permit, status: "APPROVED" as const };
  for (const list of [
    [],
    approvals.slice(0, 1),
    approvals.map((a) => ({ ...a, contentRevision: 0 })),
    approvals.map((a) => ({ ...a, actorId: "admin" })),
    approvals.map((a) => ({ ...a, actorId: requester.id })),
  ]) {
    fails(
      () => transition(p, requester, "activate", { now, approvals: list }),
      "MISSING_APPROVALS",
    );
  }
});
test("start is inclusive, end exclusive, and suspension never pauses expiry", () => {
  const p = { ...permit, status: "APPROVED" as const };
  fails(
    () =>
      transition(p, requester, "activate", {
        ...context,
        now: new Date("2026-11-26T06:59:59Z"),
      }),
    "TOO_EARLY",
  );
  assert.equal(
    transition(p, requester, "activate", {
      ...context,
      now: new Date(p.plannedStart!),
    }),
    "ACTIVE",
  );
  for (const status of ["APPROVED", "ACTIVE", "SUSPENDED"] as const) {
    const expired = { ...p, status };
    assert.equal(effectiveStatus(expired, new Date(p.plannedEnd!)), "EXPIRED");
    fails(
      () =>
        transition(expired, safety, "resume", {
          ...context,
          now: new Date(p.plannedEnd!),
        }),
      "PERMIT_EXPIRED",
    );
  }
});
test("work cannot be logged in any state except ACTIVE", () => {
  for (const status of statuses) {
    if (status === "ACTIVE")
      assert.equal(
        transition({ ...permit, status }, requester, "log_work", context),
        "ACTIVE",
      );
    else
      assert.throws(
        () => transition({ ...permit, status }, requester, "log_work", context),
        DomainError,
      );
  }
});
test("requester cannot suspend, resume or verify and cannot close someone else work", () => {
  fails(
    () =>
      transition(
        { ...permit, status: "ACTIVE" },
        requester,
        "suspend",
        context,
      ),
    "FORBIDDEN",
  );
  fails(
    () =>
      transition(
        { ...permit, status: "SUSPENDED" },
        requester,
        "resume",
        context,
      ),
    "FORBIDDEN",
  );
  fails(
    () =>
      transition({ ...permit, status: "CLOSED" }, requester, "verify", context),
    "FORBIDDEN",
  );
  fails(
    () =>
      transition(
        { ...permit, status: "ACTIVE" },
        { ...requester, id: "other" },
        "close",
        context,
      ),
    "FORBIDDEN",
  );
});
test("duplicate slot and using one admin for both slots are refused", () => {
  const p = { ...permit, status: "PENDING_APPROVAL" as const };
  fails(() => transition(p, owner, "approve_area", context), "FORBIDDEN");
  fails(
    () =>
      transition(p, admin, "approve_safety", {
        now,
        approvals: [{ ...approvals[0], actorId: admin.id }],
      }),
    "FORBIDDEN",
  );
});
test("only non-terminal permits can be cancelled", () => {
  for (const status of statuses) {
    if (
      ["REJECTED", "EXPIRED", "CANCELLED", "CLOSED_VERIFIED"].includes(status)
    )
      assert.throws(() =>
        transition({ ...permit, status }, requester, "cancel", context),
      );
    else
      assert.equal(
        transition({ ...permit, status }, requester, "cancel", context),
        "CANCELLED",
      );
  }
});
test("extensions are independent safety decisions with cumulative cap", () => {
  const p = { ...permit, status: "ACTIVE" as const };
  assert.equal(
    transition(p, requester, "request_extension", context),
    "ACTIVE",
  );
  fails(
    () =>
      transition(p, requester, "approve_extension", {
        ...context,
        hasPendingExtension: true,
      }),
    "FORBIDDEN",
  );
  fails(
    () =>
      transition(p, requester, "request_extension", {
        ...context,
        hasPendingExtension: true,
      }),
    "EXTENSION_PENDING",
  );
  fails(
    () =>
      transition({ ...p, extendedHours: 3 }, safety, "approve_extension", {
        ...context,
        hasPendingExtension: true,
        extensionHours: 2,
      }),
    "EXTENSION_CAP",
  );
});
test("evacuation exits remain recordable after suspension or expiry", () => {
  const p = {
    ...permit,
    type: "CONFINED_SPACE" as const,
    status: "SUSPENDED" as const,
  };
  assert.equal(
    transition(p, safety, "exit", { ...context, openEntrants: 1 }),
    "SUSPENDED",
  );
  assert.equal(
    transition({ ...p, status: "EXPIRED" }, safety, "exit", {
      ...context,
      openEntrants: 1,
    }),
    "EXPIRED",
  );
  fails(
    () =>
      transition({ ...p, status: "ACTIVE" }, requester, "close", {
        ...context,
        openEntrants: 1,
      }),
    "ENTRANTS_INSIDE",
  );
});
test("UI available actions uses the same policy as the backend", () => {
  const p = { ...permit, status: "ACTIVE" as const };
  assert(!availableActions(p, requester, context).includes("approve_area"));
  assert(availableActions(p, safety, context).includes("suspend"));
  assert(!availableActions(p, { ...safety, active: false }, context).length);
});
test("readiness explains every blocker and activation enforces the same first failure", () => {
  const p: Permit = {
    ...permit,
    type: "HOT_WORK",
    status: "APPROVED",
    plannedStart: new Date(now.getTime() + 60000).toISOString(),
    typeData: { oxygen: 18, lel: 2, testTime: "2026-11-26T06:00:00Z" },
  };
  const blocked = workReadiness(p, { now, approvals: [] });
  assert.deepEqual(
    blocked.map((check) => check.passed),
    [false, false, false],
  );
  assert.equal(blocked[0].error?.code, "TOO_EARLY");
  assert.equal(blocked[1].error?.code, "MISSING_APPROVALS");
  assert.equal(blocked[2].error?.code, "UNSAFE_ATMOSPHERE");
  fails(
    () => transition(p, requester, "activate", { now, approvals: [] }),
    "TOO_EARLY",
  );
  const ready = {
    ...p,
    plannedStart: permit.plannedStart,
    typeData: { oxygen: 20.9, lel: 0, testTime: now.toISOString() },
  };
  assert(workReadiness(ready, context).every((check) => check.passed));
  assert.equal(transition(ready, requester, "activate", context), "ACTIVE");
});

test("readiness uses the approved revision, latest retest and exact expiry boundary", () => {
  const p: Permit = {
    ...permit,
    type: "HOT_WORK",
    status: "SUSPENDED",
    contentRevision: 2,
    typeData: { oxygen: 18, lel: 0, testTime: "2026-11-26T06:00:00Z" },
  };
  const latestGasTest = { oxygen: 20.9, lel: 0, testTime: now.toISOString() };
  const checks = workReadiness(p, { ...context, latestGasTest });
  assert.equal(
    checks.find((check) => check.key === "approvals")?.passed,
    false,
  );
  assert.equal(
    checks.find((check) => check.key === "atmosphere")?.passed,
    true,
  );
  assert.equal(p.typeData.oxygen, 18);
  const approved = approvals.map((approval) => ({
    ...approval,
    contentRevision: 2,
  }));
  assert(
    workReadiness(p, { now, approvals: approved, latestGasTest }).every(
      (check) => check.passed,
    ),
  );
  assert.equal(
    transition(p, safety, "resume", {
      now,
      approvals: approved,
      latestGasTest,
    }),
    "ACTIVE",
  );
  const expired = workReadiness(p, {
    now: new Date(p.plannedEnd!),
    approvals: approved,
    latestGasTest,
  });
  assert.equal(expired[0].error?.code, "PERMIT_EXPIRED");
});

test("start-time gas freshness does not silently change the active work-log policy", () => {
  const p: Permit = {
    ...permit,
    type: "HOT_WORK",
    status: "ACTIVE",
    typeData: { oxygen: 20.9, lel: 0, testTime: "2026-11-26T06:00:00Z" },
  };
  assert.equal(transition(p, requester, "log_work", context), "ACTIVE");
});

test("partial drafts save while unknown payload fields are rejected", () => {
  assert.equal(validateContent(emptyContent()).title, "");
  assert.throws(
    () => validateContent({ ...emptyContent(), status: "ACTIVE" }),
    DomainError,
  );
  assert.throws(
    () => validateContent({ ...emptyContent(), typeData: { fakeField: "x" } }),
    DomainError,
  );
  assert.throws(() => validateContent(emptyContent(), true, now), DomainError);
});
test("each type shares registry validation and its distinct required fields", () => {
  for (const type of Object.keys(typeDefinitions) as Permit["type"][]) {
    const fields: Record<string, string | boolean | number> = {};
    for (const f of typeDefinitions[type].fields)
      fields[f.key] =
        f.kind === "checkbox"
          ? true
          : f.kind === "number"
            ? f.key === "oxygen"
              ? 20.9
              : (f.min ?? 0)
            : f.kind === "select"
              ? f.options![0]
              : f.kind === "datetime-local"
                ? now.toISOString()
                : "Verified";
    const content = {
      ...emptyContent(type),
      equipmentId: "11111111-1111-4111-8111-111111111111",
      title: "Inspection",
      team: "Mechanical team",
      description: "Inspect the asset",
      exactLocation: "North access platform",
      plannedStart: permit.plannedStart,
      plannedEnd: permit.plannedEnd,
      hazards: ["Stored energy"],
      ppe: ["Gloves"],
      precautions: precautionsFor(type).map((p) => p.key),
      typeData: fields,
    };
    assert.equal(validateContent(content, true, now).type, type);
    const missing = { ...content, typeData: { ...fields } };
    delete missing.typeData[typeDefinitions[type].fields[0].key];
    assert.throws(() => validateContent(missing, true, now), DomainError);
  }
});

test("a stale suspended gas permit can resume only with acceptable fresh observations", () => {
  const p: Permit = {
    ...permit,
    type: "HOT_WORK",
    status: "SUSPENDED",
    typeData: {
      oxygen: 20.9,
      lel: 0,
      testTime: "2026-11-26T06:00:00Z",
      testedBy: "Tester",
    },
  };
  fails(() => transition(p, safety, "resume", context), "UNSAFE_ATMOSPHERE");
  assert.equal(transition(p, safety, "record_gas_test", context), "SUSPENDED");
  const latestGasTest = {
    oxygen: 18,
    lel: 0,
    testTime: now.toISOString(),
    testedBy: "Tester",
  };
  fails(
    () => transition(p, safety, "resume", { ...context, latestGasTest }),
    "UNSAFE_ATMOSPHERE",
  );
  assert.equal(
    transition(p, safety, "resume", {
      ...context,
      latestGasTest: { ...latestGasTest, oxygen: 20.9 },
    }),
    "ACTIVE",
  );
  assert.equal(p.typeData.testTime, "2026-11-26T06:00:00Z");
});
test("retests preserve unsafe observations while rejecting missing and impossible values", () => {
  const reading = {
    oxygen: 18,
    lel: 5,
    testTime: now.toISOString(),
    testedBy: "Tester",
  };
  assert.equal(validateGasRetest("HOT_WORK", reading, now).oxygen, 18);
  assert.throws(
    () => validateGasRetest("CONFINED_SPACE", reading, now),
    DomainError,
  );
  assert.throws(
    () => validateGasRetest("HOT_WORK", { ...reading, oxygen: 101 }, now),
    DomainError,
  );
  fails(
    () =>
      validateGasRetest(
        "HOT_WORK",
        { ...reading, testTime: "2026-11-26T08:01:00Z" },
        now,
      ),
    "FUTURE_GAS_TEST",
  );
});
test("only independent safety can record a suspended gas-permit retest", () => {
  const p = {
    ...permit,
    type: "HOT_WORK" as const,
    status: "SUSPENDED" as const,
  };
  fails(
    () => transition(p, requester, "record_gas_test", context),
    "FORBIDDEN",
  );
  fails(
    () =>
      transition(
        { ...p, requesterId: admin.id },
        admin,
        "record_gas_test",
        context,
      ),
    "SELF_RETEST",
  );
  fails(
    () =>
      transition(
        { ...p, status: "ACTIVE" },
        safety,
        "record_gas_test",
        context,
      ),
    "ILLEGAL_TRANSITION",
  );
  fails(
    () =>
      transition(
        { ...p, type: "WORKING_AT_HEIGHT" },
        safety,
        "record_gas_test",
        context,
      ),
    "WRONG_TYPE",
  );
});
