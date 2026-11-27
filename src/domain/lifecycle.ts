import {
  Actor,
  Approval,
  ApprovalRole,
  DomainError,
  ensure,
  Permit,
  Status,
  terminalStatuses,
  timedStatuses,
} from "./model";
import { typeDefinitions, validateAtmosphere } from "./permit-types";

export const actions = [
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
  "amend",
] as const;
export type Action = (typeof actions)[number];
export interface Context {
  now: Date;
  approvals: Approval[];
  openEntrants?: number;
  hasPendingExtension?: boolean;
  extensionHours?: number;
  latestGasTest?: Record<string, string | number>;
}
export function effectiveStatus(p: Permit, now: Date): Status {
  return timedStatuses.includes(p.status) &&
    !!p.plannedEnd &&
    Date.parse(p.plannedEnd) <= now.getTime()
    ? "EXPIRED"
    : p.status;
}
export function approvalRole(action: Action): ApprovalRole {
  return action === "approve_area" ? "AREA_OWNER" : "SAFETY_OFFICER";
}
export function canApproveSlot(
  p: Permit,
  actor: Actor,
  slot: ApprovalRole,
  approvals: Approval[],
): boolean {
  if (!actor.active || actor.id === p.requesterId) return false;
  const current = approvals.filter(
    (a) => a.contentRevision === p.contentRevision && a.decision === "APPROVED",
  );
  if (current.some((a) => a.role === slot || a.actorId === actor.id))
    return false;
  if (actor.role === "ADMIN") return true;
  if (actor.role !== slot) return false;
  return (
    slot !== "AREA_OWNER" || (!!p.areaId && actor.areaIds.includes(p.areaId))
  );
}
export function allApproved(p: Permit, approvals: Approval[]): boolean {
  const current = approvals.filter(
    (a) =>
      a.contentRevision === p.contentRevision &&
      a.decision === "APPROVED" &&
      a.actorId !== p.requesterId,
  );
  const area = current.find((a) => a.role === "AREA_OWNER");
  const safety = current.find((a) => a.role === "SAFETY_OFFICER");
  return !!area && !!safety && area.actorId !== safety.actorId;
}
export interface ReadinessCheck {
  key: "window" | "approvals" | "atmosphere";
  label: string;
  passed: boolean;
  message: string;
  error?: { code: string; status: number };
}
// These are the very same preconditions asserted by activate, resume and entry.
// Readiness alone is never a state transition or permission to perform work.
export function workReadiness(p: Permit, c: Context): ReadinessCheck[] {
  const check = (
    key: ReadinessCheck["key"],
    label: string,
    evaluate: () => void,
    success: string,
  ): ReadinessCheck => {
    try {
      evaluate();
      return { key, label, passed: true, message: success };
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      return {
        key,
        label,
        passed: false,
        message: error.message,
        error: { code: error.code, status: error.status },
      };
    }
  };
  const checks = [
    check(
      "window",
      "Validity window",
      () => {
        ensure(
          !!p.plannedStart && !!p.plannedEnd,
          "INVALID_WINDOW",
          "A complete validity window is required",
        );
        ensure(
          Date.parse(p.plannedStart) <= c.now.getTime(),
          "TOO_EARLY",
          "Work cannot start before the planned start time",
        );
        ensure(
          c.now.getTime() < Date.parse(p.plannedEnd),
          "PERMIT_EXPIRED",
          "This permit has expired. Raise a new permit.",
        );
      },
      "Current time is inside the planned window",
    ),
    check(
      "approvals",
      "Independent approvals",
      () => {
        ensure(
          allApproved(p, c.approvals),
          "MISSING_APPROVALS",
          "Both the area owner and safety officer must approve this revision",
        );
      },
      "Area owner and safety signed this revision independently",
    ),
  ];
  if (typeDefinitions[p.type].gasTestRequired)
    checks.push(
      check(
        "atmosphere",
        "Atmospheric test",
        () => {
          const atmosphere = c.latestGasTest
            ? { ...p, typeData: { ...p.typeData, ...c.latestGasTest } }
            : p;
          validateAtmosphere(atmosphere, true, c.now);
        },
        "Latest gas readings meet site limits and are within 60 minutes",
      ),
    );
  return checks;
}
export function transition(
  p: Permit,
  actor: Actor,
  action: Action,
  c: Context,
): Status {
  ensure(actor.active, "ACCOUNT_DISABLED", "Your account is disabled", 403);
  const state = effectiveStatus(p, c.now);
  const own = actor.id === p.requesterId;
  const admin = actor.role === "ADMIN";
  const requester = admin || (own && actor.role === "REQUESTER");
  const safety = admin || actor.role === "SAFETY_OFFICER";
  const allowed = (condition: boolean) =>
    ensure(
      condition,
      "FORBIDDEN",
      "You do not have permission to perform this action on this permit",
      403,
    );
  const inState = (...states: Status[]) =>
    ensure(
      states.includes(state),
      state === "EXPIRED" ? "PERMIT_EXPIRED" : "ILLEGAL_TRANSITION",
      state === "EXPIRED"
        ? "This permit has expired. Stop work and raise a new permit."
        : `Cannot ${action.replaceAll("_", " ")} a permit in ${state.replaceAll("_", " ")}`,
    );
  const validWindow = (checkAtmosphere = false) => {
    const failed = workReadiness(p, c).find(
      (check) =>
        !check.passed && (checkAtmosphere || check.key !== "atmosphere"),
    );
    if (failed)
      throw new DomainError(
        failed.error!.code,
        failed.message,
        failed.error!.status,
      );
  };
  switch (action) {
    case "submit":
      allowed(requester);
      inState("DRAFT");
      return "PENDING_APPROVAL";
    case "approve_area":
    case "approve_safety": {
      ensure(
        !own,
        "SELF_APPROVAL",
        "You can never approve your own permit",
        403,
      );
      inState("PENDING_APPROVAL");
      allowed(canApproveSlot(p, actor, approvalRole(action), c.approvals));
      return "PENDING_APPROVAL"; // Service includes this decision before computing allApproved.
    }
    case "reject":
      ensure(
        !own,
        "SELF_APPROVAL",
        "You cannot make an approval decision on your own permit",
        403,
      );
      inState("PENDING_APPROVAL");
      allowed(
        canApproveSlot(p, actor, "AREA_OWNER", c.approvals) ||
          canApproveSlot(p, actor, "SAFETY_OFFICER", c.approvals),
      );
      return "REJECTED";
    case "activate":
      allowed(requester);
      inState("APPROVED");
      validWindow(true);
      return "ACTIVE";
    case "suspend":
      allowed(safety);
      inState("ACTIVE");
      return "SUSPENDED";
    case "resume":
      allowed(safety);
      inState("SUSPENDED");
      validWindow(true);
      return "ACTIVE";
    case "record_gas_test":
      allowed(safety);
      ensure(
        !own,
        "SELF_RETEST",
        "An independent safety reviewer must record this retest",
        403,
      );
      inState("SUSPENDED");
      ensure(
        typeDefinitions[p.type].gasTestRequired,
        "WRONG_TYPE",
        "This permit does not require atmospheric testing",
        422,
      );
      return state;
    case "close":
      allowed(requester);
      inState("ACTIVE");
      ensure(
        !c.openEntrants,
        "ENTRANTS_INSIDE",
        "Record every confined-space exit before closing",
      );
      return "CLOSED";
    case "verify":
      allowed(safety && !own);
      inState("CLOSED");
      ensure(
        !c.openEntrants,
        "ENTRANTS_INSIDE",
        "People are still recorded inside the confined space",
      );
      return "CLOSED_VERIFIED";
    case "cancel":
      allowed(requester);
      ensure(
        !terminalStatuses.includes(state),
        "TERMINAL_STATE",
        "A terminal permit cannot be cancelled",
      );
      return "CANCELLED";
    case "log_work":
      allowed(requester);
      inState("ACTIVE");
      validWindow();
      return state;
    case "enter":
      allowed(requester);
      inState("ACTIVE");
      ensure(
        p.type === "CONFINED_SPACE",
        "WRONG_TYPE",
        "Entry logging is only for confined-space permits",
      );
      validWindow(true);
      return state;
    case "exit":
      allowed(requester || safety);
      inState("ACTIVE", "SUSPENDED", "EXPIRED", "CANCELLED");
      ensure(
        p.type === "CONFINED_SPACE",
        "WRONG_TYPE",
        "Exit logging is only for confined-space permits",
      );
      ensure(
        !!c.openEntrants,
        "NO_ENTRANTS",
        "No one is currently recorded inside",
      );
      return state; // An evacuation exit is safety accounting, never an authorization to work.
    case "request_extension":
      allowed(requester);
      inState("APPROVED", "ACTIVE", "SUSPENDED");
      ensure(
        !c.hasPendingExtension,
        "EXTENSION_PENDING",
        "An extension is already awaiting safety review",
      );
      ensure(
        p.extendedHours < 4,
        "EXTENSION_CAP",
        "The four-hour cumulative extension limit has been reached",
      );
      return state;
    case "approve_extension":
    case "reject_extension":
      allowed(safety && !own);
      inState("APPROVED", "ACTIVE", "SUSPENDED");
      ensure(
        !!c.hasPendingExtension,
        "NO_EXTENSION",
        "No extension is awaiting a decision",
      );
      if (action === "approve_extension")
        ensure(
          p.extendedHours + (c.extensionHours ?? 0) <= 4,
          "EXTENSION_CAP",
          "Extensions cannot exceed four cumulative hours",
        );
      return state;
    case "amend":
      allowed(requester || (actor.role === "SAFETY_OFFICER" && !own));
      inState("DRAFT", "PENDING_APPROVAL", "APPROVED");
      return state === "DRAFT" ? "DRAFT" : "PENDING_APPROVAL";
    default:
      throw new DomainError("UNKNOWN_ACTION", "Unknown permit action", 422);
  }
}
export function availableActions(
  p: Permit,
  actor: Actor,
  c: Context,
): Action[] {
  return actions.filter((action) => {
    try {
      transition(p, actor, action, c);
      return true;
    } catch {
      return false;
    }
  });
}
