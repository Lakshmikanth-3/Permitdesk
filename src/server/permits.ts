import { z } from "zod";
import { PoolClient } from "pg";
import {
  Actor,
  Approval,
  AuditEvent,
  DomainError,
  ensure,
  Extension,
  GasTest,
  Permit,
  PermitContent,
  timedStatuses,
  permitTypes,
} from "../domain/model";
import {
  Action,
  allApproved,
  approvalRole,
  availableActions,
  canApproveSlot,
  effectiveStatus,
  transition,
} from "../domain/lifecycle";
import {
  gasFieldsFor,
  validateContent,
  validateGasRetest,
} from "../domain/permit-types";
import { loadActor } from "./auth";
import {
  databaseNow,
  expireDue,
  one,
  pool,
  rows,
  setActor,
  transaction,
} from "./db";

const idSchema = z.uuid();
const contentColumns = {
  type: "type",
  equipmentId: "equipment_id",
  title: "title",
  team: "team",
  description: "description",
  exactLocation: "exact_location",
  plannedStart: "planned_start",
  plannedEnd: "planned_end",
  hazards: "hazards",
  ppe: "ppe",
  precautions: "precautions",
  additionalPrecautions: "additional_precautions",
  workOrderRef: "work_order_ref",
  referenceUrl: "reference_url",
  typeData: "type_data",
} as const;
const contentKeys = Object.keys(
  contentColumns,
) as (keyof typeof contentColumns)[];
const sqlValue = (key: keyof PermitContent, value: unknown) =>
  ["hazards", "ppe", "precautions", "typeData"].includes(key)
    ? JSON.stringify(value)
    : value;
const joinedPermit = `SELECT p.*,u.name AS requester_name,e.name AS equipment_name,e.tag AS equipment_tag,a.name AS area_name,pl.name AS plant_name FROM permits p JOIN users u ON u.id=p.requester_id LEFT JOIN equipment e ON e.id=p.equipment_id LEFT JOIN areas a ON a.id=p.area_id LEFT JOIN plants pl ON pl.id=a.plant_id`;
export async function approvalRows(id: string, client?: PoolClient) {
  return rows<Approval>(
    "SELECT a.*,u.name AS actor_name FROM approvals a JOIN users u ON u.id=a.actor_id WHERE permit_id=$1 ORDER BY a.created_at,a.id",
    [id],
    client,
  );
}
async function equipmentArea(
  equipmentId: string | null,
  client: PoolClient,
  expectedTag?: unknown,
) {
  if (!equipmentId) return null;
  const equipment = await one<{ areaId: string; tag: string }>(
    "SELECT e.area_id,e.tag FROM equipment e JOIN areas a ON a.id=e.area_id WHERE e.id=$1 AND e.active AND a.active",
    [equipmentId],
    client,
  );
  ensure(
    equipment,
    "INVALID_EQUIPMENT",
    "Choose active equipment in an active area",
    422,
  );
  if (expectedTag !== undefined)
    ensure(
      String(expectedTag).trim() === equipment.tag,
      "EQUIPMENT_TAG_MISMATCH",
      `The isolation equipment tag must match the selected equipment (${equipment.tag})`,
      422,
    );
  return equipment.areaId;
}
export async function catalog() {
  const [plants, areas, equipment] = await Promise.all([
    rows("SELECT * FROM plants ORDER BY name"),
    rows("SELECT * FROM areas WHERE active ORDER BY name"),
    rows(
      "SELECT e.* FROM equipment e JOIN areas a ON a.id=e.area_id WHERE e.active AND a.active ORDER BY e.tag",
    ),
  ]);
  return { plants, areas, equipment };
}
async function currentContext(p: Permit, client: PoolClient) {
  const approvals = await approvalRows(p.id, client);
  const count = await one<{ count: string }>(
    "SELECT count(*) FROM entries WHERE permit_id=$1 AND exited_at IS NULL",
    [p.id],
    client,
  );
  const extension = await one<Extension>(
    "SELECT * FROM extension_requests WHERE permit_id=$1 AND status='PENDING'",
    [p.id],
    client,
  );
  const latestTest = await one<GasTest>(
    "SELECT * FROM gas_tests WHERE permit_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1",
    [p.id],
    client,
  );
  return {
    now: await databaseNow(client),
    approvals,
    openEntrants: Number(count?.count),
    hasPendingExtension: !!extension,
    extensionHours: extension?.hours,
    extension,
    latestGasTest: latestTest?.data,
  };
}
export async function conflicts(
  p: Pick<Permit, "id" | "type" | "areaId" | "plannedStart" | "plannedEnd">,
  client?: PoolClient,
) {
  if (
    !["HOT_WORK", "CONFINED_SPACE"].includes(p.type) ||
    !p.areaId ||
    !p.plannedStart ||
    !p.plannedEnd
  )
    return [];
  const otherType = p.type === "HOT_WORK" ? "CONFINED_SPACE" : "HOT_WORK";
  return rows<Permit>(
    `${joinedPermit} WHERE p.id<>$1 AND p.area_id=$2 AND p.type=$3 AND p.status IN ('PENDING_APPROVAL','APPROVED','ACTIVE','SUSPENDED') AND p.planned_end>clock_timestamp() AND p.planned_start<$5 AND p.planned_end>$4 ORDER BY p.planned_start`,
    [p.id, p.areaId, otherType, p.plannedStart, p.plannedEnd],
    client,
  );
}
export async function createPermit(actor: Actor, raw: unknown) {
  ensure(
    actor.role === "REQUESTER" || actor.role === "ADMIN",
    "FORBIDDEN",
    "Only a requester or administrator can create permits",
    403,
  );
  return transaction(async (client) => {
    const content = validateContent(raw, false, await databaseNow(client));
    const freshActor = await loadActor(actor.id, client);
    ensure(
      freshActor?.active && ["REQUESTER", "ADMIN"].includes(freshActor.role),
      "FORBIDDEN",
      "Your account cannot create permits",
      403,
    );
    await setActor(client, actor.id, "Draft created");
    const areaId = await equipmentArea(content.equipmentId, client);
    const columns = contentKeys.map((k) => contentColumns[k]);
    const values = contentKeys.map((k) => sqlValue(k, content[k]));
    return (await one<Permit>(
      `INSERT INTO permits(${columns.join(",")},requester_id,area_id) VALUES(${values.map((_, i) => `$${i + 1}`).join(",")},$${values.length + 1},$${values.length + 2}) RETURNING *`,
      [...values, actor.id, areaId],
      client,
    ))!;
  });
}
const actionSchema = z
  .object({
    action: z.enum([
      "submit",
      "approve_area",
      "approve_safety",
      "reject",
      "activate",
      "suspend",
      "resume",
      "record_gas_test",
      "close",
      "verify",
      "cancel",
      "log_work",
      "enter",
      "exit",
      "request_extension",
      "approve_extension",
      "reject_extension",
    ]),
    expectedRevision: z.number().int().positive(),
    comment: z.string().trim().max(4000).default(""),
    signature: z
      .string()
      .max(24000)
      .regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/)
      .optional(),
    minutes: z.number().int().min(1).max(480).optional(),
    name: z.string().trim().min(1).max(150).optional(),
    company: z.string().trim().min(1).max(150).optional(),
    entryId: z.uuid().optional(),
    hours: z.number().int().min(1).max(2).optional(),
    areaClean: z.boolean().optional(),
    equipmentSafe: z.boolean().optional(),
    gasTest: z.unknown().optional(),
  })
  .strict();
// This function commits clock-driven expiry before returning a denied action.
// Throwing inside that transaction would accidentally roll back the expiry record.
async function locked<T>(
  id: string,
  actor: Actor,
  expectedRevision: number,
  action: Action,
  fn: (p: Permit, client: PoolClient, freshActor: Actor) => Promise<T>,
): Promise<T> {
  idSchema.parse(id);
  const result = await transaction(async (client) => {
    const p = await one<Permit>(
      "SELECT * FROM permits WHERE id=$1 FOR UPDATE",
      [id],
      client,
    );
    ensure(p, "NOT_FOUND", "Permit not found", 404);
    const current = await loadActor(actor.id, client);
    ensure(
      current?.active,
      "UNAUTHENTICATED",
      "Your session is no longer valid",
      401,
    );
    const now = await databaseNow(client);
    if (effectiveStatus(p, now) === "EXPIRED" && p.status !== "EXPIRED") {
      await setActor(
        client,
        null,
        "Validity window ended. Stop work; a new permit is required.",
      );
      await client.query(
        "UPDATE permits SET status='EXPIRED',revision=revision+1,updated_at=clock_timestamp() WHERE id=$1",
        [id],
      );
      await client.query(
        "UPDATE extension_requests SET status='REJECTED',decision_comment='Permit expired before extension approval',decided_at=clock_timestamp() WHERE permit_id=$1 AND status='PENDING'",
        [id],
      );
      p.status = "EXPIRED";
      p.revision++;
      if (action !== "exit")
        return {
          error: new DomainError(
            "PERMIT_EXPIRED",
            "This permit has expired. Stop work and raise a new permit.",
          ),
        };
    }
    ensure(
      p.revision === expectedRevision ||
        (action === "exit" &&
          p.status === "EXPIRED" &&
          p.revision === expectedRevision + 1),
      "STALE_REVISION",
      "This permit changed. Refresh it before acting.",
    );
    await setActor(client, current.id);
    return { value: await fn(p, client, current) };
  });
  if ("error" in result) throw result.error;
  return result.value;
}
export async function amendPermit(id: string, actor: Actor, raw: unknown) {
  const body = z
    .object({
      expectedRevision: z.number().int().positive(),
      comment: z.string().trim().min(1).max(2000),
      content: z.unknown(),
    })
    .strict()
    .parse(raw);
  return locked(
    id,
    actor,
    body.expectedRevision,
    "amend",
    async (p, client, freshActor) => {
      const c = await currentContext(p, client);
      const next = transition(p, freshActor, "amend", c);
      const content = validateContent(
        body.content,
        p.status !== "DRAFT",
        c.now,
      );
      const areaId = await equipmentArea(
        content.equipmentId,
        client,
        p.status !== "DRAFT" && content.type === "ELECTRICAL_LOTO"
          ? content.typeData.equipmentTag
          : undefined,
      );
      if (freshActor.role === "SAFETY_OFFICER") {
        // Safety can document site precautions/readings; job scope remains with the requester.
        const allowed = ["precautions", "additionalPrecautions", "typeData"];
        ensure(
          contentKeys
            .filter((k) => !allowed.includes(k))
            .every((k) => JSON.stringify(content[k]) === JSON.stringify(p[k])),
          "FORBIDDEN",
          "Safety officers may amend precautions and type-specific site checks only",
          403,
        );
      }
      await setActor(client, freshActor.id, body.comment);
      const values = contentKeys.map((k) => sqlValue(k, content[k]));
      const sets = contentKeys.map((k, i) => `${contentColumns[k]}=$${i + 1}`);
      await client.query(
        `UPDATE permits SET ${sets.join(",")},area_id=$${values.length + 1},status=$${values.length + 2},original_end=$${values.length + 3},revision=revision+1,content_revision=content_revision+1,updated_at=clock_timestamp() WHERE id=$${values.length + 4}`,
        [...values, areaId, next, content.plannedEnd, id],
      );
      if (p.status !== "DRAFT")
        await client.query(
          "SELECT audit_event($1,'APPROVALS_RESET',to_jsonb($2::int),to_jsonb($3::int),$4)",
          [
            id,
            p.contentRevision,
            p.contentRevision + 1,
            "Submitted content changed; both approvals are required again",
          ],
        );
      return { id };
    },
  );
}
export async function actOnPermit(id: string, actor: Actor, raw: unknown) {
  const body = actionSchema.parse(raw);
  return locked(
    id,
    actor,
    body.expectedRevision,
    body.action,
    async (p, client, freshActor) => {
      const c = await currentContext(p, client);
      let next = transition(p, freshActor, body.action, c);
      const needsComment: Action[] = [
        "approve_area",
        "approve_safety",
        "reject",
        "suspend",
        "resume",
        "record_gas_test",
        "close",
        "verify",
        "cancel",
        "log_work",
        "request_extension",
        "approve_extension",
        "reject_extension",
      ];
      if (needsComment.includes(body.action))
        ensure(
          body.comment.length > 0,
          "COMMENT_REQUIRED",
          "Add a comment or reason before continuing",
          422,
        );
      await setActor(client, freshActor.id, body.comment);
      if (body.action === "record_gas_test") {
        const gasTest = validateGasRetest(p.type, body.gasTest, c.now);
        const suspension = await one<{ createdAt: string }>(
          "SELECT created_at FROM audit_events WHERE permit_id=$1 AND action='STATE_CHANGED' AND to_value='\"SUSPENDED\"'::jsonb ORDER BY id DESC LIMIT 1",
          [id],
          client,
        );
        const time = Date.parse(String(gasTest.testTime));
        ensure(
          suspension && time >= Date.parse(suspension.createdAt),
          "OLD_GAS_TEST",
          "The retest must be performed after the latest suspension",
          422,
        );
        ensure(
          !c.latestGasTest ||
            time >= Date.parse(String(c.latestGasTest.testTime)),
          "OLD_GAS_TEST",
          "The retest cannot precede the last recorded test",
          422,
        );
        await client.query(
          "INSERT INTO gas_tests(permit_id,actor_id,test_time,data,comment) VALUES($1,$2,$3,$4,$5)",
          [
            id,
            freshActor.id,
            gasTest.testTime,
            JSON.stringify(gasTest),
            body.comment,
          ],
        );
        const before =
          c.latestGasTest ??
          Object.fromEntries(
            gasFieldsFor(p.type).map((field) => [
              field.key,
              p.typeData[field.key],
            ]),
          );
        await client.query(
          "SELECT audit_event($1,'GAS_TEST_RECORDED',$2::jsonb,$3::jsonb,$4)",
          [id, JSON.stringify(before), JSON.stringify(gasTest), body.comment],
        );
      }
      if (body.action === "submit") {
        validateContent(
          Object.fromEntries(contentKeys.map((k) => [k, p[k]])),
          true,
          c.now,
        );
        await equipmentArea(
          p.equipmentId,
          client,
          p.type === "ELECTRICAL_LOTO" ? p.typeData.equipmentTag : undefined,
        );
        const candidates = await rows<{ role: string }>(
          `SELECT DISTINCT u.role FROM users u LEFT JOIN user_areas ua ON ua.user_id=u.id WHERE u.active AND u.id<>$1 AND (u.role='SAFETY_OFFICER' OR (u.role='AREA_OWNER' AND ua.area_id=$2))`,
          [p.requesterId, p.areaId],
          client,
        );
        ensure(
          candidates.some((u) => u.role === "AREA_OWNER") &&
            candidates.some((u) => u.role === "SAFETY_OFFICER"),
          "MISSING_APPROVERS",
          "Assign an independent area owner and safety officer before submitting",
          422,
        );
      }
      if (
        body.action === "approve_area" ||
        body.action === "approve_safety" ||
        body.action === "reject"
      ) {
        const role =
          body.action === "reject"
            ? canApproveSlot(p, freshActor, "AREA_OWNER", c.approvals)
              ? "AREA_OWNER"
              : "SAFETY_OFFICER"
            : approvalRole(body.action);
        await client.query(
          "INSERT INTO approvals(permit_id,content_revision,role,actor_id,decision,comment,signature) VALUES($1,$2,$3,$4,$5,$6,$7)",
          [
            id,
            p.contentRevision,
            role,
            freshActor.id,
            body.action === "reject" ? "REJECTED" : "APPROVED",
            body.comment,
            body.signature ?? null,
          ],
        );
        if (
          body.action !== "reject" &&
          allApproved(p, await approvalRows(id, client))
        )
          next = "APPROVED";
      }
      if (body.action === "verify")
        ensure(
          body.areaClean && body.equipmentSafe,
          "VERIFICATION_REQUIRED",
          "Confirm the area is clean and equipment has been handed back safely",
          422,
        );
      if (body.action === "log_work") {
        ensure(
          body.minutes,
          "MINUTES_REQUIRED",
          "Enter the number of minutes worked",
          422,
        );
        const activeEvent = await one<{ createdAt: string }>(
          "SELECT created_at FROM audit_events WHERE permit_id=$1 AND action='STATE_CHANGED' AND to_value='\"ACTIVE\"'::jsonb ORDER BY id DESC LIMIT 1",
          [id],
          client,
        );
        const activeSince = Math.max(
          Date.parse(p.plannedStart!),
          Date.parse(activeEvent?.createdAt ?? p.plannedStart!),
        );
        const elapsed = Math.floor((c.now.getTime() - activeSince) / 60000);
        const logged = await one<{ minutes: string }>(
          "SELECT coalesce(sum(minutes),0) AS minutes FROM work_logs WHERE permit_id=$1 AND created_at>=$2",
          [id, new Date(activeSince)],
          client,
        );
        ensure(
          body.minutes + Number(logged?.minutes) <= elapsed,
          "WORK_OUTSIDE_WINDOW",
          "Logged minutes cannot exceed elapsed time in this active work period",
          422,
        );
        await client.query(
          "INSERT INTO work_logs(permit_id,actor_id,minutes,note) VALUES($1,$2,$3,$4)",
          [id, freshActor.id, body.minutes, body.comment],
        );
        await client.query(
          "SELECT audit_event($1,'WORK_LOGGED',NULL,jsonb_build_object('minutes',$2::int),$3)",
          [id, body.minutes, body.comment],
        );
      }
      if (body.action === "enter") {
        ensure(
          body.name && body.company,
          "ENTRANT_REQUIRED",
          "Enter the entrant name and team/company",
          422,
        );
        const entry = await one<{ id: string }>(
          "INSERT INTO entries(permit_id,name,company,recorded_by) VALUES($1,$2,$3,$4) RETURNING id",
          [id, body.name, body.company, freshActor.id],
          client,
        );
        await client.query(
          "SELECT audit_event($1,'ENTRY_RECORDED',NULL,jsonb_build_object('entryId',$2::text,'name',$3::text),$4)",
          [id, entry!.id, body.name, body.comment],
        );
      }
      if (body.action === "exit") {
        ensure(
          body.entryId,
          "ENTRY_REQUIRED",
          "Choose the person exiting",
          422,
        );
        const entry = await one<{ name: string }>(
          "UPDATE entries SET exited_at=clock_timestamp(),exit_recorded_by=$3 WHERE id=$1 AND permit_id=$2 AND exited_at IS NULL RETURNING name",
          [body.entryId, id, freshActor.id],
          client,
        );
        ensure(
          entry,
          "ENTRY_NOT_OPEN",
          "That person is not recorded inside this permit",
          409,
        );
        await client.query(
          "SELECT audit_event($1,'EXIT_RECORDED',jsonb_build_object('name',$2::text,'inside',true),jsonb_build_object('name',$2::text,'inside',false),$3)",
          [id, entry.name, body.comment || "Exit / evacuation accounted for"],
        );
      }
      if (body.action === "request_extension") {
        ensure(
          body.hours,
          "HOURS_REQUIRED",
          "Request one or two whole hours",
          422,
        );
        ensure(
          p.extendedHours + body.hours <= 4,
          "EXTENSION_CAP",
          "Extensions cannot exceed four cumulative hours",
          422,
        );
        await client.query(
          "INSERT INTO extension_requests(permit_id,requester_id,hours,reason) VALUES($1,$2,$3,$4)",
          [id, freshActor.id, body.hours, body.comment],
        );
        await client.query(
          "SELECT audit_event($1,'EXTENSION_REQUESTED',NULL,jsonb_build_object('hours',$2::int),$3)",
          [id, body.hours, body.comment],
        );
      }
      if (
        body.action === "approve_extension" ||
        body.action === "reject_extension"
      ) {
        if (body.action === "approve_extension") {
          const hours = c.extension!.hours;
          await client.query(
            "UPDATE permits SET planned_end=planned_end+($2::int*interval '1 hour'),extended_hours=extended_hours+$2 WHERE id=$1",
            [id, hours],
          );
        }
        await client.query(
          "UPDATE extension_requests SET status=$2,decision_by=$3,decision_comment=$4,decided_at=clock_timestamp() WHERE id=$1",
          [
            c.extension!.id,
            body.action === "approve_extension" ? "APPROVED" : "REJECTED",
            freshActor.id,
            body.comment,
          ],
        );
        await client.query(
          "SELECT audit_event($1,$2,NULL,jsonb_build_object('hours',$3::int),$4)",
          [
            id,
            body.action === "approve_extension"
              ? "EXTENSION_APPROVED"
              : "EXTENSION_REJECTED",
            c.extension!.hours,
            body.comment,
          ],
        );
      }
      await client.query(
        `UPDATE permits SET status=$2,completion_notes=CASE WHEN $3='close' THEN $4 ELSE completion_notes END,verification_notes=CASE WHEN $3='verify' THEN $4 ELSE verification_notes END,revision=revision+1,updated_at=clock_timestamp() WHERE id=$1`,
        [id, next, body.action, body.comment],
      );
      return { id, status: next, warnings: await conflicts(p, client) };
    },
  );
}
export async function getPermit(id: string, actor: Actor) {
  idSchema.parse(id);
  await expireDue();
  return transaction(async (client) => {
    const p = await one<Permit>(`${joinedPermit} WHERE p.id=$1`, [id], client);
    ensure(p, "NOT_FOUND", "Permit not found", 404);
    const c = await currentContext(p, client);
    p.status = effectiveStatus(p, c.now);
    // A transaction owns one connection; execute its queries sequentially.
    const audit = await rows<AuditEvent>(
      "SELECT * FROM audit_events WHERE permit_id=$1 ORDER BY id DESC",
      [id],
      client,
    );
    const workLogs = await rows(
      "SELECT w.*,u.name AS actor_name FROM work_logs w JOIN users u ON u.id=w.actor_id WHERE permit_id=$1 ORDER BY created_at DESC",
      [id],
      client,
    );
    const entries = await rows(
      "SELECT * FROM entries WHERE permit_id=$1 ORDER BY entered_at DESC",
      [id],
      client,
    );
    const extensions = await rows(
      "SELECT x.*,u.name AS requester_name,d.name AS decision_name FROM extension_requests x JOIN users u ON u.id=x.requester_id LEFT JOIN users d ON d.id=x.decision_by WHERE permit_id=$1 ORDER BY x.created_at DESC",
      [id],
      client,
    );
    const warnings = await conflicts(p, client);
    const gasTests = await rows<GasTest>(
      "SELECT g.*,u.name AS actor_name FROM gas_tests g JOIN users u ON u.id=g.actor_id WHERE permit_id=$1 ORDER BY g.created_at DESC,g.id DESC",
      [id],
      client,
    );
    return {
      permit: p,
      approvals: c.approvals,
      audit,
      workLogs,
      entries,
      extensions,
      gasTests,
      warnings,
      actions: availableActions(p, actor, c),
      serverTime: c.now.toISOString(),
    };
  });
}
// SQL equivalent of canApproveSlot, applied before pagination. The integration
// suite compares returned pending work to the domain policy for every demo role.
function pendingFor(actor: Actor, values: unknown[]) {
  values.push(actor.id, actor.role, actor.areaIds);
  const id = `$${values.length - 2}::uuid`;
  const role = `$${values.length - 1}::text`;
  const areas = `$${values.length}::uuid[]`;
  const approved = `a.permit_id=p.id AND a.content_revision=p.content_revision AND a.decision='APPROVED'`;
  const missing = (slot: string) =>
    `NOT EXISTS (SELECT 1 FROM approvals a WHERE ${approved} AND a.role='${slot}')`;
  return `(p.status='PENDING_APPROVAL' AND p.requester_id<>${id}
    AND NOT EXISTS (SELECT 1 FROM approvals a WHERE ${approved} AND a.actor_id=${id})
    AND ((${role}='ADMIN' AND (${missing("AREA_OWNER")} OR ${missing("SAFETY_OFFICER")}))
      OR (${role}='AREA_OWNER' AND p.area_id=ANY(${areas}) AND ${missing("AREA_OWNER")})
      OR (${role}='SAFETY_OFFICER' AND ${missing("SAFETY_OFFICER")})))`;
}
export async function listPermits(actor: Actor, params: URLSearchParams) {
  await expireDue();
  const filters = z
    .object({
      status: z
        .enum([
          "DRAFT",
          "PENDING_APPROVAL",
          "APPROVED",
          "ACTIVE",
          "SUSPENDED",
          "REJECTED",
          "EXPIRED",
          "CLOSED",
          "CLOSED_VERIFIED",
          "CANCELLED",
        ])
        .optional(),
      type: z.enum(permitTypes).optional(),
      area: z.uuid().optional(),
      from: z.iso.datetime({ offset: true }).optional(),
      to: z.iso.datetime({ offset: true }).optional(),
      q: z.string().max(100).optional(),
      mine: z.enum(["true"]).optional(),
      scope: z.enum(["all", "requests", "approvals"]).default("all"),
      limit: z.coerce.number().int().min(1).max(300).default(300),
      offset: z.coerce.number().int().min(0).max(1000000).default(0),
      expiring: z.enum(["true"]).optional(),
    })
    .strict()
    .refine((f) => !f.from || !f.to || Date.parse(f.from) <= Date.parse(f.to), {
      message: "Start date must precede end date",
    })
    .parse(Object.fromEntries(params));
  const conditions: string[] = [],
    values: unknown[] = [];
  const add = (sql: string, value: unknown) => {
    values.push(value);
    conditions.push(sql.replace("?", `$${values.length}`));
  };
  if (filters.status) add("p.status=?", filters.status);
  if (filters.type) add("p.type=?", filters.type);
  if (filters.area) add("p.area_id=?", filters.area);
  if (filters.from) add("p.planned_end>=?", filters.from);
  if (filters.to) add("p.planned_start<=?", filters.to);
  if (filters.q)
    add(
      "(p.number || ' ' || p.title || ' ' || coalesce(e.tag,'') || ' ' || p.team) ILIKE ?",
      `%${filters.q}%`,
    );
  if (filters.scope === "requests") add("p.requester_id=?", actor.id);
  if (filters.mine || filters.scope === "approvals")
    conditions.push(pendingFor(actor, values));
  if (filters.expiring)
    conditions.push(
      "p.status='ACTIVE' AND p.planned_end<=clock_timestamp()+interval '2 hours'",
    );
  const where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
  const count = await one<{ total: number }>(
    `SELECT count(*)::int AS total FROM (${joinedPermit}${where}) matches`,
    values,
  );
  const permits = await rows<Permit>(
    `${joinedPermit}${where} ORDER BY CASE p.status WHEN 'ACTIVE' THEN 0 WHEN 'SUSPENDED' THEN 1 WHEN 'PENDING_APPROVAL' THEN 2 WHEN 'APPROVED' THEN 3 ELSE 4 END,p.planned_end ASC NULLS LAST,p.created_at DESC,p.id LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, filters.limit, filters.offset],
  );
  const approvals = permits.length
    ? await rows<Approval>(
        "SELECT a.*,u.name AS actor_name FROM approvals a JOIN users u ON u.id=a.actor_id WHERE permit_id=ANY($1::uuid[])",
        [permits.map((p) => p.id)],
      )
    : [];
  const summaryValues: unknown[] = [];
  const pending = pendingFor(actor, summaryValues);
  const summary = await one<{
    all: number;
    requests: number;
    approvals: number;
    active: number;
    suspended: number;
    expiring: number;
  }>(
    `SELECT count(*)::int AS all,
    count(*) FILTER (WHERE p.requester_id=$1::uuid)::int AS requests,
    count(*) FILTER (WHERE ${pending})::int AS approvals,
    count(*) FILTER (WHERE p.status='ACTIVE')::int AS active,
    count(*) FILTER (WHERE p.status='SUSPENDED')::int AS suspended,
    count(*) FILTER (WHERE p.status='ACTIVE' AND p.planned_end<=clock_timestamp()+interval '2 hours')::int AS expiring FROM permits p`,
    summaryValues,
  );
  const nextExpiry = await one<Permit>(
    `${joinedPermit} WHERE p.status='ACTIVE' AND p.planned_end<=clock_timestamp()+interval '2 hours' ORDER BY p.planned_end,p.id LIMIT 1`,
  );
  const now = await databaseNow();
  return {
    permits: permits.map((p) => ({
      ...p,
      status: effectiveStatus(p, now),
      approvals: approvals.filter((a) => a.permitId === p.id),
    })),
    total: count!.total,
    limit: filters.limit,
    offset: filters.offset,
    summary: summary!,
    nextExpiry: nextExpiry ?? null,
    serverTime: now.toISOString(),
  };
}
