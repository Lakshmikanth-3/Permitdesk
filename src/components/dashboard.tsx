"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlarmClock,
  CheckCheck,
  ChevronRight,
  Clock3,
  FileCheck2,
  Filter,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";
import { Approval, Permit, statuses, Status, PermitType } from "@/domain/model";
import { canApproveSlot, effectiveStatus } from "@/domain/lifecycle";
import { typeDefinitions } from "@/domain/permit-types";
import { api } from "./api-client";
import { useAuth } from "./providers";
import {
  Badge,
  countdown,
  Empty,
  ErrorBanner,
  formatDate,
  Loading,
  statusLabel,
  TypeLabel,
  useServerClock,
} from "./ui";
type Row = Permit & { approvals: Approval[] };
type Area = { id: string; name: string; plantId: string };
type Plant = { id: string; name: string };
export function Dashboard({
  approvalMode = false,
}: {
  approvalMode?: boolean;
}) {
  const { user } = useAuth();
  const [data, setData] = useState<{
    permits: Row[];
    serverTime: string;
  } | null>(null);
  const [catalog, setCatalog] = useState<{ areas: Area[]; plants: Plant[] }>({
    areas: [],
    plants: [],
  });
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState(approvalMode ? "approvals" : "all");
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [area, setArea] = useState("");
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [showDates, setShowDates] = useState(false);
  const now = useServerClock(data?.serverTime);
  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [result, cat] = await Promise.all([
        api<{ permits: Row[]; serverTime: string }>("/api/permits"),
        api<{ areas: Area[]; plants: Plant[] }>("/api/catalog"),
      ]);
      setData(result);
      setCatalog(cat);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 30000);
    const focus = () => void load();
    window.addEventListener("focus", focus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", focus);
    };
  }, [load]);
  const all = useMemo(
    () =>
      data?.permits.map((p) => ({
        ...p,
        status: effectiveStatus(p, new Date(now)),
      })) ?? [],
    [data, now],
  );
  const needsMe = (p: Row) =>
    !!user &&
    p.status === "PENDING_APPROVAL" &&
    (canApproveSlot(p, user, "AREA_OWNER", p.approvals) ||
      canApproveSlot(p, user, "SAFETY_OFFICER", p.approvals));
  const expiring = all.filter(
    (p) =>
      p.status === "ACTIVE" &&
      p.plannedEnd &&
      Date.parse(p.plannedEnd) - now <= 7200000,
  );
  const filtered = all.filter((p) => {
    if (tab === "mine" && p.requesterId !== user?.id) return false;
    if (tab === "approvals" && !needsMe(p)) return false;
    if (status && p.status !== status) return false;
    if (type && p.type !== type) return false;
    if (area && p.areaId !== area) return false;
    if (
      query &&
      !`${p.number} ${p.title} ${p.equipmentTag} ${p.team}`
        .toLowerCase()
        .includes(query.toLowerCase())
    )
      return false;
    if (
      from &&
      (!p.plannedEnd ||
        Date.parse(p.plannedEnd) < Date.parse(`${from}T00:00:00+05:30`))
    )
      return false;
    if (
      to &&
      (!p.plannedStart ||
        Date.parse(p.plannedStart) > Date.parse(`${to}T23:59:59+05:30`))
    )
      return false;
    return true;
  });
  if (!data && !error) return <Loading label="Loading permit register…" />;
  const clear = () => {
    setStatus("");
    setType("");
    setArea("");
    setQuery("");
    setFrom("");
    setTo("");
  };
  const hasFilters = !!(status || type || area || query || from || to);
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">WORK CONTROL</div>
          <h1>{approvalMode ? "My approvals" : "Permit register"}</h1>
          <p>
            {approvalMode
              ? "Review the site conditions before you authorize work."
              : "A clear view of hazardous work across your plants."}
          </p>
        </div>
        <div className="heading-actions">
          <button
            className="button secondary refresh-button"
            onClick={() => void load()}
            disabled={refreshing}
          >
            <RefreshCw size={17} className={refreshing ? "spinning" : ""} />
            <span>Refresh</span>
          </button>
          {user && ["REQUESTER", "ADMIN"].includes(user.role) && (
            <Link className="button primary" href="/permits/new">
              <Plus size={19} />
              New permit
            </Link>
          )}
        </div>
      </div>
      {error && <ErrorBanner message={error} />}
      {!approvalMode && (
        <div className="metrics-grid">
          <button
            className={`metric-card ${status === "ACTIVE" ? "metric-selected" : ""}`}
            onClick={() => {
              setStatus(status === "ACTIVE" ? "" : "ACTIVE");
              setTab("all");
            }}
          >
            <span className="metric-label">
              Active now <FileCheck2 size={18} />
            </span>
            <strong>
              {all
                .filter((p) => p.status === "ACTIVE")
                .length.toString()
                .padStart(2, "0")}
            </strong>
            <span className="metric-note">
              <span className="mini-dot green" />
              Work currently authorized
            </span>
          </button>
          <button
            className="metric-card metric-warning"
            onClick={() => {
              setStatus("ACTIVE");
              setTab("all");
            }}
          >
            <span className="metric-label">
              Expiring in 2 hours <AlarmClock size={18} />
            </span>
            <strong>{expiring.length.toString().padStart(2, "0")}</strong>
            <span className="metric-note">Check the remaining work window</span>
          </button>
          <button
            className="metric-card"
            onClick={() => {
              setTab("approvals");
              setStatus("");
            }}
          >
            <span className="metric-label">
              Awaiting my approval <CheckCheck size={18} />
            </span>
            <strong>
              {all.filter(needsMe).length.toString().padStart(2, "0")}
            </strong>
            <span className="metric-note">Ready for your review</span>
          </button>
          <button
            className={`metric-card ${status === "SUSPENDED" ? "metric-selected" : ""}`}
            onClick={() => {
              setStatus(status === "SUSPENDED" ? "" : "SUSPENDED");
              setTab("all");
            }}
          >
            <span className="metric-label">
              Work suspended <ShieldAlert size={18} />
            </span>
            <strong>
              {all
                .filter((p) => p.status === "SUSPENDED")
                .length.toString()
                .padStart(2, "0")}
            </strong>
            <span className="metric-note">Reinspection before restart</span>
          </button>
        </div>
      )}
      {!!expiring.length && !approvalMode && (
        <div className="expiry-strip">
          <span className="expiry-strip-icon">
            <AlarmClock size={21} />
          </span>
          <div>
            <strong>
              {expiring.length === 1
                ? "One permit is nearing expiry"
                : `${expiring.length} permits are nearing expiry`}
            </strong>
            <span>Work must stop at the end of the approved window.</span>
          </div>
          <Link href={`/permits/${expiring[0].id}`}>
            <span className="mono">{expiring[0].number}</span>
            <span>{countdown(expiring[0].plannedEnd, now)}</span>
            <ChevronRight size={18} />
          </Link>
        </div>
      )}
      <section className="register-panel">
        <div className="register-tabs" role="tablist" aria-label="Permit scope">
          {(approvalMode
            ? [
                ["approvals", "Awaiting my approval"],
                ["all", "All permits"],
              ]
            : [
                ["all", "All permits"],
                ["mine", "My requests"],
                ["approvals", "My approvals"],
              ]
          ).map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              className={tab === key ? "active" : ""}
              onClick={() => setTab(key)}
            >
              {label}
              <span>
                {key === "all"
                  ? all.length
                  : key === "mine"
                    ? all.filter((p) => p.requesterId === user?.id).length
                    : all.filter(needsMe).length}
              </span>
            </button>
          ))}
        </div>
        <div className="filter-bar">
          <div className="search-input">
            <Search size={18} />
            <input
              aria-label="Search permits"
              placeholder="Search permit, equipment or team"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All statuses</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {statusLabel(s)}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by permit type"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="">All permit types</option>
            {Object.entries(typeDefinitions).map(([key, v]) => (
              <option key={key} value={key}>
                {v.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by area"
            value={area}
            onChange={(e) => setArea(e.target.value)}
          >
            <option value="">All areas</option>
            {catalog.areas.map((a) => (
              <option key={a.id} value={a.id}>
                {catalog.plants.find((p) => p.id === a.plantId)?.name} ·{" "}
                {a.name}
              </option>
            ))}
          </select>
          <button
            className={`button filter-toggle ${showDates ? "toggled" : ""}`}
            onClick={() => setShowDates(!showDates)}
            aria-expanded={showDates}
          >
            <Filter size={17} />
            <span>Dates</span>
          </button>
        </div>
        {showDates && (
          <div className="date-filters">
            <label>
              From
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label>
              To
              <input
                type="date"
                min={from}
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
            <span className="muted">Permits overlapping these dates · IST</span>
          </div>
        )}
        <div className="register-count">
          <span>
            {filtered.length} {filtered.length === 1 ? "permit" : "permits"}
            {hasFilters ? " matching filters" : ""}
          </span>
          {hasFilters && <button onClick={clear}>Clear filters</button>}
          <span className="register-live">
            <Clock3 size={14} />
            Refreshes every 30 seconds
          </span>
        </div>
        {!filtered.length ? (
          <Empty
            title={
              tab === "approvals"
                ? "No approvals waiting for you"
                : "No permits found"
            }
          >
            {hasFilters
              ? "Try changing the filters."
              : "Your next work request will appear here."}
          </Empty>
        ) : (
          <div className="permit-table-wrap">
            <table className="permit-table">
              <thead>
                <tr>
                  <th>Permit / work description</th>
                  <th>Type</th>
                  <th>Location</th>
                  <th>Validity window · IST</th>
                  <th>Status</th>
                  <th aria-label="Open permit" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => {
                  const current = p.approvals.filter(
                    (a) =>
                      a.contentRevision === p.contentRevision &&
                      a.decision === "APPROVED",
                  );
                  const soon =
                    p.status === "ACTIVE" &&
                    p.plannedEnd &&
                    Date.parse(p.plannedEnd) - now <= 7200000;
                  return (
                    <tr key={p.id} className={soon ? "row-expiring" : ""}>
                      <td>
                        <Link
                          className="permit-title-link"
                          href={`/permits/${p.id}`}
                        >
                          <span className="permit-number">
                            {p.number}
                            <span className="revision-label">
                              R{p.contentRevision}
                            </span>
                          </span>
                          <strong>{p.title || "Untitled draft"}</strong>
                          <span className="cell-secondary">
                            {p.team || p.requesterName}
                          </span>
                        </Link>
                      </td>
                      <td>
                        <TypeLabel type={p.type} />
                      </td>
                      <td>
                        <strong className="cell-equipment">
                          {p.equipmentTag ?? "Unassigned"}
                        </strong>
                        <span className="cell-secondary">
                          {p.plantName ?? "Location not set"}
                          {p.areaName && ` · ${p.areaName}`}
                        </span>
                      </td>
                      <td>
                        <span className="window-dates">
                          {formatDate(p.plannedStart)}
                        </span>
                        <span
                          className={`cell-secondary ${soon ? "expiry-text" : ""}`}
                        >
                          {["ACTIVE", "SUSPENDED", "APPROVED"].includes(
                            p.status,
                          )
                            ? countdown(p.plannedEnd, now)
                            : `To ${formatDate(p.plannedEnd)}`}
                        </span>
                      </td>
                      <td>
                        <Badge status={p.status} />
                        {p.status === "PENDING_APPROVAL" && (
                          <span className="approval-progress">
                            <span
                              style={{ width: `${current.length * 50}%` }}
                            />
                            <small>{current.length}/2 approved</small>
                          </span>
                        )}
                      </td>
                      <td>
                        <Link
                          className="row-open"
                          href={`/permits/${p.id}`}
                          aria-label={`Open ${p.number}`}
                        >
                          <ChevronRight size={20} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <div className="register-bottom">
        <ShieldAlert size={16} />
        <span>
          Suspended or expired? Stop work. A permit is permission for one
          defined job and window.
        </span>
      </div>
    </>
  );
}
