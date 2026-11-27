"use client";
import { useEffect, useState } from "react";
import {
  AlertCircle,
  Flame,
  HardHat,
  KeyRound,
  Shovel,
  Wind,
  X,
} from "lucide-react";
import { PermitType, Status } from "@/domain/model";
import { typeDefinitions } from "@/domain/permit-types";
export const roleLabel: Record<string, string> = {
  REQUESTER: "Requester",
  AREA_OWNER: "Area owner",
  SAFETY_OFFICER: "Safety officer",
  ADMIN: "Administrator",
};
export function statusLabel(status: Status) {
  return {
    DRAFT: "Draft",
    PENDING_APPROVAL: "Pending approval",
    APPROVED: "Approved",
    ACTIVE: "Active",
    SUSPENDED: "Suspended",
    REJECTED: "Rejected",
    EXPIRED: "Expired",
    CLOSED: "Awaiting verification",
    CLOSED_VERIFIED: "Verified closed",
    CANCELLED: "Cancelled",
  }[status];
}
export function Badge({ status }: { status: Status }) {
  return (
    <span className={`badge status-${status.toLowerCase()}`}>
      <span className="status-dot" />
      {statusLabel(status)}
    </span>
  );
}
export function TypeIcon({
  type,
  size = 18,
}: {
  type: PermitType;
  size?: number;
}) {
  const Icon = {
    HOT_WORK: Flame,
    CONFINED_SPACE: Wind,
    WORKING_AT_HEIGHT: HardHat,
    ELECTRICAL_LOTO: KeyRound,
    EXCAVATION: Shovel,
  }[type];
  return <Icon size={size} strokeWidth={1.8} />;
}
export function TypeLabel({ type }: { type: PermitType }) {
  return (
    <span className={`type-label type-${type.toLowerCase()}`}>
      <TypeIcon type={type} />
      {typeDefinitions[type].shortLabel}
    </span>
  );
}
export function formatDate(
  value: string | null,
  options: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  },
) {
  return value
    ? new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        ...options,
      }).format(new Date(value))
    : "Not set";
}
export function useServerClock(serverTime?: string) {
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (serverTime) setOffset(Date.parse(serverTime) - Date.now());
  }, [serverTime]);
  useEffect(() => {
    setNow(Date.now() + offset);
    const timer = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(timer);
  }, [offset]);
  return now;
}
export function countdown(end: string | null, now: number) {
  if (!end) return "Window not set";
  const remaining = Date.parse(end) - now;
  if (remaining <= 0) return "Expired";
  const minutes = Math.ceil(remaining / 60000);
  return minutes >= 60
    ? `${Math.floor(minutes / 60)}h ${minutes % 60}m remaining`
    : `${minutes}m remaining`;
}
export function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="error-banner" role="alert">
      <AlertCircle size={19} />
      <span>{message}</span>
    </div>
  );
}
export function Loading({ label = "Loading workspace…" }: { label?: string }) {
  return (
    <div className="loading-state" role="status">
      <span className="spinner" />
      {label}
    </div>
  );
}
export function Empty({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <HardHat size={26} />
      </div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab") {
        const list = Array.from(
          document.querySelectorAll<HTMLElement>(
            ".modal [href],.modal button:not(:disabled),.modal input,.modal textarea,.modal select",
          ),
        ).filter((e) => e.offsetParent !== null);
        const first = list[0],
          last = list.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    const timer = setTimeout(
      () =>
        document
          .querySelector<HTMLElement>(
            ".modal textarea,.modal input,.modal button",
          )
          ?.focus(),
      0,
    );
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", key);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [onClose]);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header>
          <h2>{title}</h2>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={20} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
export function Mark() {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M20 5H5v22h22V15" stroke="currentColor" strokeWidth="3" />
      <path
        d="m12 15 5 5L29 7"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinejoin="miter"
      />
    </svg>
  );
}
