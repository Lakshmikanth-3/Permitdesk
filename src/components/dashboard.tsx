"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { effectiveStatus } from "@/domain/lifecycle";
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
    total: number;
    summary: {
      all: number;
      requests: number;
      approvals: number;
      active: number;
      suspended: number;
      expiring: number;
    };
    nextExpiry: Row | null;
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
  const [expiringOnly, setExpiringOnly] = useState(false);
  const [page, setPage] = useState({ key: "", offset: 0 });
  const [settledKey, setSettledKey] = useState("");
  const generation = useRef(0);
  const now = useServerClock(data?.serverTime);
  const filterKey = useMemo(() => {
    const params = new URLSearchParams({
      limit: "25",
      scope: tab === "mine" ? "requests" : tab,
    });
    if (status) params.set("status", status);
    if (type) params.set("type", type);
    if (area) params.set("area", area);
    if (query.trim()) params.set("q", query.trim());
    if (from)
      params.set("from", new Date(`${from}T00:00:00+05:30`).toISOString());
    if (to)
      params.set("to", new Date(`${to}T23:59:59.999+05:30`).toISOString());
    if (expiringOnly && status === "ACTIVE") params.set("expiring", "true");
    return params.toString();
  }, [tab, status, type, area, query, from, to, expiringOnly]);
  const offset = page.key === filterKey ? page.offset : 0;
  const requestKey = `${filterKey}&offset=${offset}`;
  const load = useCallback(async () => {
    const version = ++generation.current;
    setRefreshing(true);
    try {
      const [result, cat] = await Promise.all([
        api<NonNullable<typeof data>>(`/api/permits?${requestKey}`),
        api<{ areas: Area[]; plants: Plant[] }>("/api/catalog"),
      ]);
      if (version !== generation.current) return;
      if (result.total > 0 && offset >= result.total) {
        setPage({
          key: filterKey,
          offset: Math.floor((result.total - 1) / 25) * 25,
        });
        return;
      }
      setData(result);
      setCatalog(cat);
      setSettledKey(requestKey);
      setError("");
    } catch (e) {
      if (version === generation.current) setError((e as Error).message);
    } finally {
      if (version === generation.current) setRefreshing(false);
    }
  }, [requestKey, filterKey, offset]);
  useEffect(() => {
    const debounce = setTimeout(() => void load(), 200);
    const timer = setInterval(() => void load(), 30000);
    const focus = () => void load();
    window.addEventListener("focus", focus);
    return () => {
      generation.current++;
      clearTimeout(debounce);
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
  const filtered = settledKey === requestKey ? all : [];
  const counts = data?.summary ?? {
    all: 0,
    requests: 0,
    approvals: 0,
    active: 0,
    suspended: 0,
    expiring: 0,
  };
  const expiring = data?.nextExpiry ? [data.nextExpiry] : [];
  if (!data && !error) return <Loading label="Loading permit register…" />;
  const clear = () => {
    setExpiringOnly(false);
    setStatus("");
    setType("");
    setArea("");
    setQuery("");
    setFrom("");
    setTo("");
  };
  const hasFilters = !!(
    status ||
    type ||
    area ||
    query ||
    from ||
    to ||
    expiringOnly
  );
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
              setExpiringOnly(false);
              setStatus(status === "ACTIVE" ? "" : "ACTIVE");
              setTab("all");
            }}
          >
            <span className="metric-label">
              Active now <FileCheck2 size={18} />
            </span>
            <strong>{counts.active.toString().padStart(2, "0")}</strong>
            <span className="metric-note">
              <span className="mini-dot green" />
              Work currently authorized
            </span>
          </button>
          <button
            className="metric-card metric-warning"
            onClick={() => {
              setExpiringOnly(true);
              setStatus("ACTIVE");
              setTab("all");
            }}
          >
            <span className="metric-label">
              Expiring in 2 hours <AlarmClock size={18} />
            </span>
            <strong>{counts.expiring.toString().padStart(2, "0")}</strong>
            <span className="metric-note">Check the remaining work window</span>
          </button>
          <button
            className="metric-card"
            onClick={() => {
              setExpiringOnly(false);
              setTab("approvals");
              setStatus("");
            }}
          >
            <span className="metric-label">
              Awaiting my approval <CheckCheck size={18} />
            </span>
            <strong>{counts.approvals.toString().padStart(2, "0")}</strong>
            <span className="metric-note">Ready for your review</span>
          </button>
          <button
            className={`metric-card ${status === "SUSPENDED" ? "metric-selected" : ""}`}
            onClick={() => {
              setExpiringOnly(false);
              setStatus(status === "SUSPENDED" ? "" : "SUSPENDED");
              setTab("all");
            }}
          >
            <span className="metric-label">
              Work suspended <ShieldAlert size={18} />
            </span>
            <strong>{counts.suspended.toString().padStart(2, "0")}</strong>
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
              {counts.expiring === 1
                ? "One permit is nearing expiry"
                : `${counts.expiring} permits are nearing expiry`}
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
              onClick={() => {
                setExpiringOnly(false);
                setTab(key);
              }}
            >
              {label}
              <span>
                {key === "all"
                  ? counts.all
                  : key === "mine"
                    ? counts.requests
                    : counts.approvals}
              </span>
            </button>
          ))}
        </div>
        <div className="filter-bar">
          <div className="search-input">
            <Search size={18} />
            <input
              aria-label="Search permits"
              maxLength={100}
              placeholder="Search permit, equipment or team"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => {
              setExpiringOnly(false);
              setStatus(e.target.value);
            }}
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
            {data?.total ?? 0} {data?.total === 1 ? "permit" : "permits"}
            {hasFilters ? " matching filters" : ""}
          </span>
          {hasFilters && <button onClick={clear}>Clear filters</button>}
          <span className="register-live">
            <Clock3 size={14} />
            Refreshes every 30 seconds
          </span>
        </div>
        {settledKey !== requestKey && !error ? (
          <Loading label="Updating permit register…" />
        ) : !filtered.length ? (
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
        {!!data?.total && settledKey === requestKey && (
          <nav aria-label="Permit pages" className="register-count">
            <button
              className="button secondary"
              disabled={refreshing || offset === 0}
              onClick={() =>
                setPage({ key: filterKey, offset: Math.max(0, offset - 25) })
              }
            >
              Previous page
            </button>
            <span aria-live="polite">
              {offset + 1}–{offset + filtered.length} of {data.total}
            </span>
            <button
              className="button secondary"
              disabled={refreshing || offset + 25 >= data.total}
              onClick={() => setPage({ key: filterKey, offset: offset + 25 })}
            >
              Next page
            </button>
          </nav>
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
