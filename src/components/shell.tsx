"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import {
  BookOpen,
  ClipboardCheck,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings2,
  ShieldCheck,
  X,
} from "lucide-react";
import { useAuth } from "./providers";
import { ErrorBanner, Loading, Mark, roleLabel } from "./ui";
import { send } from "./api-client";
export function Shell({ children }: { children: React.ReactNode }) {
  const { user, loading, setUser, sessionError, retrySession } = useAuth();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(false);
  }, [path]);
  useEffect(() => {
    if (!loading && !user && !sessionError && path !== "/login")
      router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [loading, user, sessionError, path, router]);
  if (path === "/login") return children;
  if (!loading && sessionError)
    return (
      <main className="session-recovery" aria-label="Connection problem">
        <h1>Connection interrupted</h1>
        <ErrorBanner message={sessionError} />
        <p>Your session must be confirmed before work controls are shown.</p>
        <button className="button primary" onClick={retrySession}>
          Retry connection
        </button>
      </main>
    );
  if (loading || !user) return <Loading />;
  const field = path.startsWith("/field/");
  const nav = [
    { href: "/", label: "Permit register", icon: LayoutDashboard },
    { href: "/approvals", label: "My approvals", icon: ClipboardCheck },
    ...(user.role === "ADMIN"
      ? [{ href: "/admin", label: "Administration", icon: Settings2 }]
      : []),
  ];
  return (
    <div className={`app-shell ${field ? "field-shell" : ""}`}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <button
        className="mobile-menu icon-button"
        onClick={() => setOpen(!open)}
        aria-label="Toggle navigation"
      >
        {open ? <X /> : <Menu />}
      </button>
      {open && (
        <button
          className="sidebar-scrim"
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
        />
      )}
      <aside className={`sidebar ${open ? "is-open" : ""}`}>
        <Link className="brand" href="/">
          <span className="brand-mark">
            <Mark />
          </span>
          <span>
            PermitDesk
            <span className="brand-subtitle">MAINTENANCE OPERATIONS</span>
          </span>
        </Link>
        <div className="workspace-chip">
          <span className="plant-symbol">
            <ShieldCheck size={18} />
          </span>
          <div>
            <strong>Plant workspace</strong>
            <span>Chennai & Hosur</span>
          </div>
          <span className="workspace-label">DEMO</span>
        </div>
        <p className="nav-eyebrow">WORK CONTROL</p>
        <nav aria-label="Main navigation">
          {nav.map((item) => (
            <Link
              key={item.href}
              className={`nav-link ${(item.href === "/" ? path === "/" || path.startsWith("/permits") : path.startsWith(item.href)) ? "selected" : ""}`}
              href={item.href}
            >
              <item.icon size={19} />
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-note">
          <ShieldCheck size={22} />
          <strong>Authorization before action.</strong>
          <p>A permit is valid only for its approved work and time window.</p>
        </div>
        <div className="sidebar-bottom">
          <a className="quiet-link" href="/guide">
            <BookOpen size={17} />
            Permit guide
          </a>
          <div className="user-chip">
            <span className="avatar">
              {user.name
                .split(" ")
                .map((n) => n[0])
                .slice(0, 2)
                .join("")}
            </span>
            <div>
              <strong>{user.name}</strong>
              <span>{roleLabel[user.role]}</span>
            </div>
            <button
              className="icon-button logout"
              title="Sign out"
              aria-label="Sign out"
              onClick={async () => {
                await send("/api/auth/logout", {});
                setUser(null);
                router.replace("/login");
              }}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span>
            Operations <span className="breadcrumb-divider">/</span>{" "}
            <strong>Permit to work</strong>
          </span>
          <span className="topbar-right">
            <span className="timezone-label">IST · UTC+05:30</span>
            <span className="environment-tag">DEMO WORKSPACE</span>
          </span>
        </header>
        <main id="main-content" className="main-content">
          {children}
        </main>
        <footer className="app-footer">
          <span>PermitDesk</span>
          <span>All permit times shown in IST</span>
        </footer>
      </div>
    </div>
  );
}
