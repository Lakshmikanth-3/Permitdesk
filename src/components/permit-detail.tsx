"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckCheck,
  ChevronLeft,
  Clock3,
  FileCheck2,
  History,
  MapPin,
  Pause,
  Play,
  Plus,
  Printer,
  QrCode,
  ShieldCheck,
  SquarePen,
  Users,
} from "lucide-react";
import {
  Approval,
  AuditEvent,
  Extension,
  GasTest,
  Permit,
  Status,
} from "@/domain/model";
import { Action, effectiveStatus } from "@/domain/lifecycle";
import { precautionsFor, typeDefinitions } from "@/domain/permit-types";
import { api, send } from "./api-client";
import { useAuth } from "./providers";
import {
  Badge,
  countdown,
  Empty,
  ErrorBanner,
  formatDate,
  Loading,
  Modal,
  roleLabel,
  statusLabel,
  TypeLabel,
  useServerClock,
} from "./ui";
import { PermitFields } from "./permit-fields";
import { Signature } from "./signature";
import { WorkReadiness } from "./work-readiness";
import {
  GasReadings,
  GasRetestButton,
  GasRetestHistory,
} from "./gas-monitoring";
interface Entry {
  id: string;
  name: string;
  company: string;
  enteredAt: string;
  exitedAt: string | null;
}
interface WorkLog {
  id: string;
  actorName: string;
  minutes: number;
  note: string;
  createdAt: string;
}
interface Detail {
  permit: Permit;
  approvals: Approval[];
  audit: AuditEvent[];
  workLogs: WorkLog[];
  entries: Entry[];
  extensions: (Extension & { decisionName?: string })[];
  gasTests: GasTest[];
  warnings: Permit[];
  actions: Action[];
  serverTime: string;
}
const actionLabels: Partial<Record<Action, string>> = {
  submit: "Submit for approval",
  approve_area: "Approve as area owner",
  approve_safety: "Approve as safety officer",
  reject: "Reject permit",
  activate: "Activate permit",
  resume: "Resume work",
  close: "Complete work",
  verify: "Verify handback",
  cancel: "Cancel permit",
  log_work: "Log work",
  enter: "Record entry",
  request_extension: "Request extension",
  approve_extension: "Approve extension",
  reject_extension: "Reject extension",
};
export function PermitDetail({
  id,
  fieldMode = false,
}: {
  id: string;
  fieldMode?: boolean;
}) {
  const { user } = useAuth();
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [refreshError, setRefreshError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [confirmedAt, setConfirmedAt] = useState(0);
  const generation = useRef(0);
  const [tab, setTab] = useState("overview");
  const [modal, setModal] = useState<Action | "qr" | null>(null);
  const [busy, setBusy] = useState(false);
  const [comment, setComment] = useState("");
  const [signature, setSignature] = useState<string | undefined>();
  const [minutes, setMinutes] = useState("");
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [hours, setHours] = useState("1");
  const [areaClean, setAreaClean] = useState(false);
  const [equipmentSafe, setEquipmentSafe] = useState(false);
  const [qr, setQr] = useState("");
  const now = useServerClock(data?.serverTime);
  const load = useCallback(async () => {
    const current = ++generation.current;
    setRefreshing(true);
    try {
      const result = await api<Detail>(`/api/permits/${id}`);
      if (current !== generation.current) return;
      setData(result);
      setConfirmedAt(Date.now());
      setRefreshError("");
    } catch (e) {
      if (current === generation.current) setRefreshError((e as Error).message);
    } finally {
      if (current === generation.current) setRefreshing(false);
    }
  }, [id]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 30000);
    const focus = () => void load();
    window.addEventListener("focus", focus);
    return () => {
      generation.current++;
      clearInterval(timer);
      window.removeEventListener("focus", focus);
    };
  }, [load]);
  useEffect(() => {
    if (modal === "qr")
      void QRCode.toDataURL(`${window.location.origin}/field/${id}`, {
        width: 280,
        margin: 2,
        errorCorrectionLevel: "M",
      }).then(setQr);
  }, [modal, id]);
  const closeModal = useCallback(() => {
    if (!busy) setModal(null);
  }, [busy]);
  if (!data || data.permit.id !== id)
    return refreshError ? (
      <>
        <ErrorBanner message={refreshError} />
        <button className="button secondary" disabled={refreshing} onClick={() => void load()}>
          Retry permit status
        </button>
      </>
    ) : (
      <Loading label="Loading permit and audit trail…" />
    );
  const stale = !!refreshError || Date.now() - confirmedAt > 60000;
  const p = {
    ...data.permit,
    status: effectiveStatus(data.permit, new Date(now)),
  };
  const available =
    p.status === "EXPIRED"
      ? data.actions.filter((a) => a === "exit")
      : data.actions;
  const allowed = (a: Action) =>
    available.includes(a) && (!stale || a === "suspend" || a === "exit");
  const currentApprovals = data.approvals.filter(
    (a) => a.contentRevision === p.contentRevision,
  );
  const pendingExtension = data.extensions.find((e) => e.status === "PENDING");
  const openEntries = data.entries.filter((e) => !e.exitedAt);
  const stopped = ["SUSPENDED", "EXPIRED", "CANCELLED", "REJECTED"].includes(
    p.status,
  );
  const startFuture = p.plannedStart && Date.parse(p.plannedStart) > now;
  function open(action: Action) {
    setComment("");
    setSignature(undefined);
    setMinutes("");
    setName("");
    setCompany(p.team);
    setHours("1");
    setAreaClean(false);
    setEquipmentSafe(false);
    setError("");
    setModal(action);
  }
  async function perform(action: Action, extra: Record<string, unknown> = {}) {
    if (!allowed(action)) {
      setError("Refresh the permit status before continuing.");
      return;
    }
    // Reads started before this mutation cannot restore its previous state.
    generation.current++;
    setBusy(true);
    setError("");
    try {
      await send(`/api/permits/${id}/actions`, {
        action,
        expectedRevision: p.revision,
        comment,
        ...extra,
      });
      setModal(null);
      setToast(
        action === "suspend"
          ? "Work suspended. The permit is no longer authorization to proceed."
          : "Permit updated",
      );
      await load();
    } catch (e) {
      setError((e as Error).message);
      await load();
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    if (!modal || modal === "qr") return;
    const extra: Record<string, unknown> = {};
    if (signature) extra.signature = signature;
    if (modal === "log_work") extra.minutes = Number(minutes);
    if (modal === "enter") {
      extra.name = name;
      extra.company = company;
    }
    if (modal === "request_extension") extra.hours = Number(hours);
    if (modal === "verify") {
      extra.areaClean = areaClean;
      extra.equipmentSafe = equipmentSafe;
    }
    await perform(modal, extra);
  }
  const modalNeedsComment =
    modal && !["qr", "submit", "activate", "enter"].includes(modal);
  const modalInvalid =
    (!!modalNeedsComment && !comment.trim()) ||
    (modal === "log_work" && (!minutes || Number(minutes) < 1)) ||
    (modal === "enter" && (!name.trim() || !company.trim())) ||
    (modal === "verify" && (!areaClean || !equipmentSafe));
  return (
    <>
      <Link className="back-link no-print" href="/">
        <ChevronLeft size={17} />
        {fieldMode ? "Permit register" : "All permits"}
      </Link>
      {fieldMode && (
        <Link className="button secondary no-print" href={`/permits/${id}`}>
          Full permit & work log
        </Link>
      )}
      <div className="page-heading detail-heading">
        <div>
          <div className="permit-detail-kicker">
            <span className="mono">{p.number}</span>
            <span>Revision {p.contentRevision}</span>
            <TypeLabel type={p.type} />
          </div>
          <h1>{p.title || "Untitled draft"}</h1>
          <p className="location-line">
            <MapPin size={16} />
            {p.plantName ?? "Plant not set"} <span>/</span>{" "}
            {p.areaName ?? "Area not set"} <span>/</span>{" "}
            <strong>{p.equipmentTag ?? "Equipment not set"}</strong>
          </p>
        </div>
        <div className="heading-actions no-print">
          <button
            className="button secondary permit-refresh-button"
            disabled={refreshing || busy}
            onClick={() => void load()}
          >
            {refreshing ? "Checking status…" : "Refresh permit status"}
          </button>
          <button
            className="button secondary"
            onClick={() => {
              setError("");
              setModal("qr");
            }}
          >
            <QrCode size={18} />
            <span>Field view / QR</span>
          </button>
          <button
            className="icon-button print-button"
            onClick={() => window.print()}
            aria-label="Print permit"
          >
            <Printer size={20} />
          </button>
          {allowed("amend") && (
            <Link className="button secondary" href={`/permits/${id}/edit`}>
              <SquarePen size={17} />
              Edit
            </Link>
          )}
        </div>
      </div>
      {error && !modal && <ErrorBanner message={error} />}{" "}
      {stale && (
        <div className="error-banner status-refresh-warning" role="alert">
          <AlertTriangle size={20} />
          <div>
            <strong>Current permit status is not confirmed.</strong>
            <p>Do not start or continue work from this screen. Last confirmed {formatDate(data.serverTime)} IST.</p>
            {refreshError && <p>{refreshError}</p>}
          </div>
        </div>
      )}
      {toast && !stale && (
        <div className="success-banner no-print" role="status">
          <Check size={18} />
          {toast}
        </div>
      )}
      <div
        className={`authorization-banner ${stale || stopped ? "work-stopped" : p.status === "ACTIVE" ? "authorized" : ""}`}
      >
        <span className="authorization-icon">
          {stale ? (
            <AlertTriangle size={29} />
          ) : p.status === "ACTIVE" ? (
            <ShieldCheck size={29} />
          ) : stopped ? (
            <AlertOctagon size={29} />
          ) : (
            <Clock3 size={29} />
          )}
        </span>
        <div>
          <strong>
            {stale
              ? "STATUS NOT CONFIRMED"
              : p.status === "ACTIVE"
              ? "WORK AUTHORIZED"
              : stopped
                ? "STOP WORK"
                : p.status === "CLOSED" || p.status === "CLOSED_VERIFIED"
                  ? "WORK COMPLETE"
                  : "WORK NOT YET AUTHORIZED"}
          </strong>
          <span>
            {stale
              ? "Refresh the permit status before work continues."
              : p.status === "ACTIVE"
              ? "Only the approved scope, equipment and time window."
              : p.status === "SUSPENDED"
                ? "Conditions must be reassessed before safety can resume the permit."
                : p.status === "EXPIRED"
                  ? "The validity window has ended. Raise a new permit to continue."
                  : p.status === "CLOSED"
                    ? "Awaiting safety inspection and handback verification."
                    : p.status === "CLOSED_VERIFIED"
                      ? "Safety inspection complete. The area has been handed back."
                      : p.status === "APPROVED" && startFuture
                        ? `Approved to start ${formatDate(p.plannedStart)} IST. Activation is required.`
                        : "Review the permit status before approaching the job."}
          </span>
        </div>
        <div className="authorization-time">
          {stale && <span>Last known status</span>}
          <Badge status={p.status} />
          {!stale && ["ACTIVE", "SUSPENDED", "APPROVED"].includes(p.status) && (
            <strong className="mono">{countdown(p.plannedEnd, now)}</strong>
          )}
        </div>
      </div>
      {!!data.warnings.length && (
        <div className="conflict-warning">
          <AlertTriangle size={22} />
          <div>
            <strong>Simultaneous work in this area</strong>
            <p>
              {p.type === "HOT_WORK" ? "Confined-space entry" : "Hot work"}{" "}
              overlaps this work window. Coordinate with the area owner before
              work starts.
            </p>
            <div>
              {data.warnings.map((w) => (
                <Link key={w.id} href={`/permits/${w.id}`}>
                  {w.number} · {w.equipmentTag} · {w.title}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
      <div className="detail-layout">
        <div className="detail-main">
          <div
            className="detail-tabs no-print"
            role="tablist"
            aria-label="Permit sections"
          >
            {[
              ["overview", "Permit details"],
              [
                "approvals",
                `Approvals (${currentApprovals.filter((a) => a.decision === "APPROVED").length}/2)`,
              ],
              ["work", "Work & handback"],
              ["audit", `Audit trail (${data.audit.length})`],
            ].map(([key, label]) => (
              <button
                role="tab"
                aria-selected={tab === key}
                className={tab === key ? "active" : ""}
                key={key}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            ))}
          </div>
          {(tab === "overview" || fieldMode) && (
            <div className="detail-sections">
              <section className="panel">
                <h2>Work scope</h2>
                <p className="work-description">
                  {p.description || "No description recorded."}
                </p>
                <dl className="field-grid">
                  <div>
                    <dt>Requester</dt>
                    <dd>{p.requesterName}</dd>
                  </div>
                  <div>
                    <dt>Contractor / team</dt>
                    <dd>{p.team || "Not recorded"}</dd>
                  </div>
                  <div className="field-wide">
                    <dt>Exact work location</dt>
                    <dd>{p.exactLocation || "Not recorded"}</dd>
                  </div>
                  <div>
                    <dt>Equipment</dt>
                    <dd>
                      {p.equipmentTag} · {p.equipmentName}
                    </dd>
                  </div>
                  <div>
                    <dt>Work order</dt>
                    <dd>{p.workOrderRef || "Not linked"}</dd>
                  </div>
                  {p.referenceUrl && (
                    <div className="field-wide">
                      <dt>Reference</dt>
                      <dd>
                        <a
                          href={p.referenceUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open job reference
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>
              </section>
              <section className="panel">
                <div className="section-heading">
                  <h2>{typeDefinitions[p.type].label} checks</h2>
                  <TypeLabel type={p.type} />
                </div>
                <PermitFields permit={p} />
              </section>
              <GasRetestHistory type={p.type} tests={data.gasTests} />
              <Controls permit={p} />
            </div>
          )}
          {tab === "approvals" && !fieldMode && (
            <div className="detail-sections">
              <section className="panel">
                <div className="section-heading">
                  <div>
                    <h2>Approval review</h2>
                    <p>
                      Both reviewers authorize revision {p.contentRevision}{" "}
                      independently.
                    </p>
                  </div>
                  <ShieldCheck size={24} />
                </div>
                <div className="approval-check-prompt">
                  <strong>Before you approve</strong>
                  <p>
                    Confirm the exact location and window, inspect the controls
                    below, and check the site-specific measurements.
                  </p>
                </div>
                <PermitFields permit={p} />
              </section>
              <Controls permit={p} />
              <section className="panel">
                <h2>Approval trail</h2>
                {!data.approvals.length ? (
                  <Empty title="No decisions recorded">
                    The area owner and safety officer have not yet signed this
                    permit.
                  </Empty>
                ) : (
                  data.approvals.map((a) => (
                    <div
                      className={`approval-record ${a.contentRevision !== p.contentRevision ? "archived" : ""}`}
                      key={a.id}
                    >
                      <div className="approval-record-icon">
                        {a.decision === "APPROVED" ? (
                          <CheckCheck size={20} />
                        ) : (
                          <AlertOctagon size={20} />
                        )}
                      </div>
                      <div>
                        <div className="approval-record-title">
                          <strong>{a.actorName}</strong>
                          <span>
                            {roleLabel[a.role]} · Revision {a.contentRevision}
                            {a.contentRevision !== p.contentRevision
                              ? " · superseded"
                              : ""}
                          </span>
                        </div>
                        <p>{a.comment}</p>
                        {a.signature && (
                          <img
                            className="approval-signature"
                            src={a.signature}
                            alt={`Signature of ${a.actorName}`}
                          />
                        )}
                        <small>
                          {a.decision === "APPROVED" ? "Approved" : "Rejected"}{" "}
                          · {formatDate(a.createdAt)} IST
                        </small>
                      </div>
                    </div>
                  ))
                )}
              </section>
            </div>
          )}
          {tab === "work" && !fieldMode && (
            <div className="detail-sections">
              {p.type === "CONFINED_SPACE" && (
                <section className="panel">
                  <div className="section-heading">
                    <div>
                      <h2>Entry / exit register</h2>
                      <p>
                        {openEntries.length}{" "}
                        {openEntries.length === 1 ? "person" : "people"}{" "}
                        recorded inside
                      </p>
                    </div>
                    {allowed("enter") && (
                      <button
                        className="button secondary"
                        onClick={() => open("enter")}
                      >
                        <Plus size={17} />
                        Record entry
                      </button>
                    )}
                  </div>
                  {!data.entries.length ? (
                    <Empty title="No entries recorded">
                      Only an active permit permits entry.
                    </Empty>
                  ) : (
                    <div className="entry-list">
                      {data.entries.map((e) => (
                        <div className="entry-row" key={e.id}>
                          <span
                            className={`entry-avatar ${e.exitedAt ? "out" : "inside"}`}
                          >
                            <Users size={18} />
                          </span>
                          <div>
                            <strong>{e.name}</strong>
                            <span>{e.company}</span>
                            <small>
                              In {formatDate(e.enteredAt)}
                              {e.exitedAt
                                ? ` · Out ${formatDate(e.exitedAt)}`
                                : " · INSIDE"}
                            </small>
                          </div>
                          {!e.exitedAt && allowed("exit") && (
                            <button
                              className="button secondary"
                              disabled={busy}
                              onClick={() =>
                                void perform("exit", {
                                  entryId: e.id,
                                  comment: "Exit / evacuation accounted for",
                                })
                              }
                            >
                              Record exit
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}
              <section className="panel">
                <div className="section-heading">
                  <div>
                    <h2>Work log</h2>
                    <p>Record work only while the permit is active.</p>
                  </div>
                  {allowed("log_work") && (
                    <button
                      className="button secondary"
                      onClick={() => open("log_work")}
                    >
                      <Plus size={17} />
                      Log work
                    </button>
                  )}
                </div>
                {!data.workLogs.length ? (
                  <Empty title="No work logged yet">
                    Completed minutes and work notes will appear here.
                  </Empty>
                ) : (
                  data.workLogs.map((w) => (
                    <div className="work-log" key={w.id}>
                      <span className="work-minutes mono">
                        {w.minutes}
                        <small>min</small>
                      </span>
                      <div>
                        <strong>{w.actorName}</strong>
                        <p>{w.note}</p>
                        <small>{formatDate(w.createdAt)} IST</small>
                      </div>
                    </div>
                  ))
                )}
              </section>
              <section className="panel">
                <div className="section-heading">
                  <div>
                    <h2>Validity extensions</h2>
                    <p>{p.extendedHours} of 4 additional hours used</p>
                  </div>
                  {allowed("request_extension") && (
                    <button
                      className="button secondary"
                      onClick={() => open("request_extension")}
                    >
                      Request extension
                    </button>
                  )}
                </div>
                {!data.extensions.length ? (
                  <p className="muted">
                    No extension requested. The current end time remains
                    authoritative.
                  </p>
                ) : (
                  data.extensions.map((e) => (
                    <div className="extension-record" key={e.id}>
                      <div>
                        <strong>
                          +{e.hours} {e.hours === 1 ? "hour" : "hours"}
                        </strong>
                        <span className={`small-tag ${e.status.toLowerCase()}`}>
                          {e.status}
                        </span>
                      </div>
                      <p>{e.reason}</p>
                      {e.decisionComment && (
                        <p className="muted">
                          {e.decisionName ?? "System"}: {e.decisionComment}
                        </p>
                      )}
                      <small>Requested {formatDate(e.createdAt)} IST</small>
                    </div>
                  ))
                )}
              </section>
              <section className="panel">
                <h2>Completion & handback</h2>
                <dl className="field-grid">
                  <div className="field-wide">
                    <dt>Completion notes</dt>
                    <dd>
                      {p.completionNotes ||
                        "Work has not been marked complete."}
                    </dd>
                  </div>
                  <div className="field-wide">
                    <dt>Safety verification</dt>
                    <dd>
                      {p.verificationNotes || "Handback has not been verified."}
                    </dd>
                  </div>
                </dl>
              </section>
            </div>
          )}
          {tab === "audit" && !fieldMode && (
            <section className="panel">
              <div className="section-heading">
                <div>
                  <h2>Audit trail</h2>
                  <p>
                    Permanent record of decisions, state changes and field
                    edits.
                  </p>
                </div>
                <History size={22} />
              </div>
              <ol className="audit-timeline">
                {data.audit.map((event) => (
                  <AuditItem key={event.id} event={event} permit={p} />
                ))}
              </ol>
            </section>
          )}
        </div>
        <aside className="detail-sidebar">
          <section className="panel validity-panel">
            <div className="sidebar-section-title">
              <Clock3 size={18} />
              <h2>Authorization window</h2>
            </div>
            <div className="window-point">
              <span className="window-point-dot" />
              <div>
                <span>Planned start</span>
                <strong>{formatDate(p.plannedStart)}</strong>
              </div>
            </div>
            <div className="window-point end-point">
              <span className="window-point-dot" />
              <div>
                <span>Valid until</span>
                <strong>{formatDate(p.plannedEnd)}</strong>
              </div>
            </div>
            <p className="window-zone">India Standard Time · UTC+05:30</p>
            {p.extendedHours > 0 && (
              <p className="extension-caption">
                Includes {p.extendedHours} approved extension hours
              </p>
            )}
          </section>
          <section className="panel approval-summary">
            <div className="sidebar-section-title">
              <ShieldCheck size={19} />
              <h2>Required approvals</h2>
            </div>
            {(["AREA_OWNER", "SAFETY_OFFICER"] as const).map((role) => {
              const a = currentApprovals.find((a) => a.role === role);
              return (
                <div className="approver-line" key={role}>
                  <span
                    className={`approver-icon ${a?.decision === "APPROVED" ? "signed" : ""}`}
                  >
                    {a?.decision === "APPROVED" ? (
                      <Check size={15} />
                    ) : (
                      <Clock3 size={15} />
                    )}
                  </span>
                  <div>
                    <strong>{roleLabel[role]}</strong>
                    <span>{a ? a.actorName : "Awaiting decision"}</span>
                  </div>
                  <span className="approval-line-status">
                    {a?.decision === "APPROVED"
                      ? "Signed"
                      : a?.decision === "REJECTED"
                        ? "Rejected"
                        : "Pending"}
                  </span>
                </div>
              );
            })}
            <p className="muted small">
              Approval applies to revision {p.contentRevision}.
            </p>
          </section>
          {!stale && (
            <WorkReadiness
              permit={p}
              approvals={data.approvals}
              gasTests={data.gasTests}
              now={now}
            />
          )}
          <section className="panel action-panel no-print">
            <h2>Permit actions</h2>
            {allowed("record_gas_test") && (
              <GasRetestButton permit={p} onUpdated={load} />
            )}
            {!available.filter(
              (a) => allowed(a) && !["amend", "exit", "enter", "log_work"].includes(a),
            ).length && (
              <p className="muted">
                {stale
                  ? "Refresh the permit status to continue."
                  : stopped
                  ? "This permit does not authorize work."
                  : p.status === "APPROVED" && startFuture
                    ? "Activation becomes available at the planned start time."
                    : "No actions are available to your role in this state."}
              </p>
            )}
            {(
              [
                "approve_area",
                "approve_safety",
                "activate",
                "submit",
                "resume",
                "close",
                "verify",
              ] as const
            )
              .filter(allowed)
              .map((action) => (
                <button
                  key={action}
                  className="button primary"
                  disabled={busy}
                  onClick={() => open(action)}
                >
                  {["activate", "resume"].includes(action) ? (
                    <Play size={17} />
                  ) : ["close", "verify"].includes(action) ? (
                    <FileCheck2 size={18} />
                  ) : (
                    <CheckCheck size={18} />
                  )}{" "}
                  {actionLabels[action]}
                </button>
              ))}
            {allowed("suspend") && (
              <button
                className="button danger"
                disabled={busy}
                onClick={() =>
                  void perform("suspend", {
                    comment:
                      "Immediate safety stop. Site conditions require reassessment before work resumes.",
                  })
                }
              >
                <Pause size={18} />
                {busy ? "Stopping work…" : "Suspend now"}
              </button>
            )}
            {allowed("reject") && (
              <button
                className="button danger-outline"
                onClick={() => open("reject")}
                disabled={busy}
              >
                Reject permit
              </button>
            )}
            {allowed("request_extension") && (
              <button
                className="button secondary"
                onClick={() => open("request_extension")}
                disabled={busy}
              >
                Request extension
              </button>
            )}
            {pendingExtension && (
              <div className="extension-review">
                <strong>+{pendingExtension.hours}h extension requested</strong>
                <p>{pendingExtension.reason}</p>
                {allowed("approve_extension") && (
                  <button
                    className="button primary"
                    onClick={() => open("approve_extension")}
                  >
                    Approve extension
                  </button>
                )}
                {allowed("reject_extension") && (
                  <button
                    className="button secondary"
                    onClick={() => open("reject_extension")}
                  >
                    Reject extension
                  </button>
                )}
              </div>
            )}
            {allowed("cancel") && (
              <button
                className="text-danger"
                onClick={() => open("cancel")}
                disabled={busy}
              >
                Cancel permit
              </button>
            )}
          </section>
          {!!openEntries.length && (
            <div className="occupancy-warning">
              <Users size={20} />
              <strong>{openEntries.length} recorded inside</strong>
              <span>Account for every entrant before handback.</span>
            </div>
          )}
          <div className="detail-small-note">
            <ShieldCheck size={17} />
            <p>
              Changes and decisions are permanently recorded with your name and
              time.
            </p>
          </div>
        </aside>
      </div>
      {modal && (
        <Modal
          title={
            modal === "qr"
              ? "Field view / permit QR"
              : (actionLabels[modal] ?? "Permit action")
          }
          onClose={closeModal}
        >
          {modal === "qr" ? (
            <div className="qr-content">
              {qr ? (
                <img
                  src={qr}
                  width={280}
                  height={280}
                  alt={`QR code for ${p.number} field view`}
                />
              ) : (
                <Loading />
              )}
              <strong className="mono">{p.number}</strong>
              <p>
                Scan to see the current authorization status.
                <br />
                Sign-in is required to view the permit.
              </p>
              <Link
                className="button primary"
                href={`/field/${id}`}
                onClick={() => setModal(null)}
              >
                Open field view
              </Link>
              <button
                className="button secondary"
                onClick={() => window.print()}
              >
                <Printer size={17} />
                Print permit
              </button>
            </div>
          ) : (
            <div className="action-form">
              {error && <ErrorBanner message={error} />}
              <div className="action-permit-summary">
                <strong>{p.number}</strong>
                <span>{p.title}</span>
              </div>
              {modal === "activate" && (
                <div className="info-note">
                  Confirm the team is briefed and all site conditions still
                  match this permit before starting.
                </div>
              )}
              {modal === "submit" && (
                <div className="info-note">
                  Submitting requests an area owner and safety review. It does
                  not authorize work.
                </div>
              )}
              {modal === "request_extension" && (
                <>
                  <label>
                    Additional hours
                    <select
                      value={hours}
                      onChange={(e) => setHours(e.target.value)}
                    >
                      {[1, 2]
                        .filter((n) => p.extendedHours + n <= 4)
                        .map((n) => (
                          <option key={n} value={n}>
                            {n} {n === 1 ? "hour" : "hours"}
                          </option>
                        ))}
                    </select>
                  </label>
                  <p className="input-hint">
                    Safety must approve before the existing permit expires.
                  </p>
                </>
              )}
              {modal === "log_work" && (
                <label>
                  Minutes worked
                  <input
                    type="number"
                    min="1"
                    max="480"
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value)}
                  />
                  <small>
                    Only elapsed, unlogged minutes in the current active period
                    can be recorded.
                  </small>
                </label>
              )}
              {modal === "enter" && (
                <>
                  <label>
                    Entrant name
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={150}
                    />
                  </label>
                  <label>
                    Company / team
                    <input
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      maxLength={150}
                    />
                  </label>
                </>
              )}
              {modal === "verify" && (
                <div className="verification-checks">
                  <label className="check-option">
                    <input
                      type="checkbox"
                      checked={areaClean}
                      onChange={(e) => setAreaClean(e.target.checked)}
                    />
                    <span>
                      Area inspected clean; tools and temporary materials
                      removed
                    </span>
                  </label>
                  <label className="check-option">
                    <input
                      type="checkbox"
                      checked={equipmentSafe}
                      onChange={(e) => setEquipmentSafe(e.target.checked)}
                    />
                    <span>Equipment safely handed back to the area owner</span>
                  </label>
                </div>
              )}
              {modalNeedsComment && (
                <label>
                  {modal === "reject" || modal === "reject_extension"
                    ? "Reason for rejection"
                    : modal === "close"
                      ? "Completion notes"
                      : modal === "verify"
                        ? "Verification notes"
                        : modal === "request_extension"
                          ? "Reason for extension"
                          : modal === "log_work"
                            ? "Work completed"
                            : "Comment / reason"}
                  <textarea
                    rows={4}
                    value={comment}
                    maxLength={4000}
                    onChange={(e) => setComment(e.target.value)}
                    required
                  />
                </label>
              )}
              {["approve_area", "approve_safety"].includes(modal) && (
                <Signature onChange={setSignature} />
              )}
              <div className="action-signer">
                <ShieldCheck size={17} />
                <span>
                  Recorded as <strong>{user?.name}</strong> ·{" "}
                  {roleLabel[user?.role ?? ""]}
                </span>
              </div>
              <div className="modal-actions">
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={closeModal}
                >
                  Back
                </button>
                <button
                  className={`button ${["reject", "cancel", "reject_extension"].includes(modal) ? "danger" : "primary"}`}
                  disabled={busy || modalInvalid || !allowed(modal)}
                  onClick={() => void confirm()}
                >
                  {busy ? "Recording…" : (actionLabels[modal] ?? "Confirm")}
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
function Controls({ permit: p }: { permit: Permit }) {
  return (
    <section className="panel">
      <h2>Hazards & controls</h2>
      <div className="control-tag-group">
        <h3>Hazards identified</h3>
        <div className="tags">
          {p.hazards.length ? (
            p.hazards.map((v) => (
              <span className="hazard-tag" key={v}>
                {v}
              </span>
            ))
          ) : (
            <span className="muted">Not recorded</span>
          )}
        </div>
      </div>
      <div className="control-tag-group">
        <h3>PPE required</h3>
        <div className="tags">
          {p.ppe.length ? (
            p.ppe.map((v) => (
              <span className="ppe-tag" key={v}>
                {v}
              </span>
            ))
          ) : (
            <span className="muted">Not recorded</span>
          )}
        </div>
      </div>
      <h3>Precautions checklist</h3>
      <ul className="precaution-list">
        {precautionsFor(p.type).map((item) => (
          <li
            key={item.key}
            className={p.precautions.includes(item.key) ? "checked" : ""}
          >
            <span>
              {p.precautions.includes(item.key) ? <Check size={15} /> : null}
            </span>
            {item.label}
          </li>
        ))}
      </ul>
      {p.additionalPrecautions && (
        <div className="additional-precautions">
          <h3>Additional precautions</h3>
          <p>{p.additionalPrecautions}</p>
        </div>
      )}
    </section>
  );
}
const fieldLabels: Record<string, string> = {
  title: "Work title",
  team: "Work team",
  description: "Work description",
  exact_location: "Exact location",
  planned_start: "Planned start",
  planned_end: "Valid until",
  original_end: "Original end time",
  type_data: "Site checks",
  equipment_id: "Equipment",
  area_id: "Area",
  type: "Permit type",
  hazards: "Hazards",
  ppe: "PPE",
  precautions: "Precautions",
  additional_precautions: "Additional precautions",
  completion_notes: "Completion notes",
  verification_notes: "Verification notes",
  extended_hours: "Approved extension hours",
  work_order_ref: "Work order reference",
  reference_url: "Reference URL",
};
function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not set";
  if (Array.isArray(value)) return value.map(displayValue).join(", ");
  if (typeof value === "boolean") return value ? "Confirmed" : "Not confirmed";
  if (typeof value === "object")
    return Object.entries(value as Record<string, unknown>)
      .map(([key, v]) => `${key.replaceAll("_", " ")}: ${displayValue(v)}`)
      .join("; ");
  if (typeof value === "string" && /^\d{4}-\d\d-\d\dT/.test(value))
    return `${formatDate(value)} IST`;
  return String(value);
}
function AuditItem({
  event: e,
  permit,
}: {
  event: AuditEvent;
  permit: Permit;
}) {
  const before = e.fromValue as Record<string, unknown> | null;
  const after = e.toValue as Record<string, unknown> | null;
  let title: string =
    {
      CREATED: "Draft created",
      STATE_CHANGED: "Permit status changed",
      EXPIRED: "Permit expired",
      APPROVED: "Approval recorded",
      REJECTED: "Permit rejected",
      APPROVALS_RESET: "Approvals invalidated by amendment",
      WORK_LOGGED: "Work logged",
      ENTRY_RECORDED: "Entrant signed in",
      EXIT_RECORDED: "Entrant exit recorded",
      EXTENSION_REQUESTED: "Extension requested",
      EXTENSION_APPROVED: "Extension approved",
      EXTENSION_REJECTED: "Extension rejected",
      GAS_TEST_RECORDED: "Gas retest recorded",
    }[e.action] ?? "Permit updated";
  if (e.action === "FIELD_EDITED")
    title = `${fieldLabels[String(after?.field)] ?? String(after?.field).replaceAll("_", " ")} edited`;
  const changedTypeFields =
    e.action === "FIELD_EDITED" && after?.field === "type_data"
      ? typeDefinitions[permit.type].fields.filter(
          (f) =>
            JSON.stringify(
              (before?.value as Record<string, unknown>)?.[f.key],
            ) !==
            JSON.stringify((after.value as Record<string, unknown>)?.[f.key]),
        )
      : [];
  return (
    <li>
      <span
        className={`audit-dot ${e.action === "EXPIRED" || e.action === "REJECTED" ? "alert" : ""}`}
      >
        {["APPROVED", "EXTENSION_APPROVED"].includes(e.action) ? (
          <Check size={13} />
        ) : (
          <span />
        )}
      </span>
      <div className="audit-header">
        <strong>{title}</strong>
        <time>{formatDate(e.createdAt)} IST</time>
      </div>
      <span className="audit-actor">
        {e.actorName} <span>· Event #{e.id}</span>
      </span>
      {e.action === "STATE_CHANGED" && (
        <div className="audit-state-change">
          {statusLabel(e.fromValue as Status)}
          <span>to</span>
          {statusLabel(e.toValue as Status)}
        </div>
      )}
      {e.action === "FIELD_EDITED" && (
        <div className="audit-diff">
          {changedTypeFields.length ? (
            changedTypeFields.map((f) => (
              <div key={f.key}>
                <strong>{f.label}</strong>
                <span>
                  <del>
                    {displayValue(
                      (before?.value as Record<string, unknown>)?.[f.key],
                    )}
                  </del>
                  <span>to</span>
                  <ins>
                    {displayValue(
                      (after?.value as Record<string, unknown>)?.[f.key],
                    )}
                  </ins>
                </span>
              </div>
            ))
          ) : (
            <div>
              <del>{displayValue(before?.value)}</del>
              <span>to</span>
              <ins>{displayValue(after?.value)}</ins>
            </div>
          )}
        </div>
      )}
      {e.action === "APPROVED" && (
        <span className="audit-detail">
          {roleLabel[String(after?.role)]} · Revision{" "}
          {String(after?.contentRevision)}
        </span>
      )}
      {e.action === "GAS_TEST_RECORDED" && (
        <div className="audit-diff">
          <h3>Previous test</h3>
          <GasReadings type={permit.type} data={before ?? {}} />
          <h3>New test</h3>
          <GasReadings type={permit.type} data={after ?? {}} />
        </div>
      )}
      {[
        "EXTENSION_REQUESTED",
        "EXTENSION_APPROVED",
        "EXTENSION_REJECTED",
      ].includes(e.action) && (
        <span className="audit-detail">+{String(after?.hours)} hours</span>
      )}
      {e.action === "WORK_LOGGED" && (
        <span className="audit-detail">{String(after?.minutes)} minutes</span>
      )}
      {["ENTRY_RECORDED", "EXIT_RECORDED"].includes(e.action) && (
        <span className="audit-detail">{String(after?.name)}</span>
      )}
      {e.comment && <p className="audit-comment">{e.comment}</p>}
    </li>
  );
}
