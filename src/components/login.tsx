"use client";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { Actor } from "@/domain/model";
import { send } from "./api-client";
import { useAuth } from "./providers";
import { ErrorBanner, Mark } from "./ui";
const accounts = [
  {
    role: "Requester",
    name: "Arun Kumar",
    email: "requester@permitdesk.test",
    description: "Raise and complete work",
  },
  {
    role: "Area owner",
    name: "Meera Iyer",
    email: "area@permitdesk.test",
    description: "Review work in your areas",
  },
  {
    role: "Safety officer",
    name: "Kavitha Rao",
    email: "safety@permitdesk.test",
    description: "Check, suspend and verify",
  },
  {
    role: "Administrator",
    name: "Lakshmikanth",
    email: "admin@permitdesk.test",
    description: "Manage the workspace",
  },
];
export function Login() {
  const [email, setEmail] = useState(accounts[0].email);
  const [password, setPassword] = useState("PermitDesk!2026");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { setUser } = useAuth();
  const router = useRouter();
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await send<{ user: Actor }>("/api/auth/login", {
        email,
        password,
      });
      setUser(result.user);
      const next = new URLSearchParams(window.location.search).get("next");
      router.push(next?.startsWith("/") && !next.startsWith("//") ? next : "/");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login-page">
      <aside className="login-story">
        <div className="brand">
          <span className="brand-mark">
            <Mark />
          </span>
          <span>PermitDesk</span>
        </div>
        <div className="login-message">
          <div className="login-kicker">PERMIT TO WORK</div>
          <h1>
            Clear to work.
            <br />
            Safe to return.
          </h1>
          <p>
            One record for the job, the precautions, the people who authorize
            it, and the moment work must stop.
          </p>
          <div className="login-flow">
            <span>
              <Check size={16} />
              Request
            </span>
            <span>
              <Check size={16} />
              Authorize
            </span>
            <span>
              <Check size={16} />
              Hand back
            </span>
          </div>
        </div>
        <div className="login-safety">
          <ShieldCheck size={25} />
          <p>
            Built around the shift.
            <br />
            <strong>Every approval leaves a record.</strong>
          </p>
        </div>
        <div className="login-grid" aria-hidden="true" />
      </aside>
      <main className="login-form-panel">
        <div className="login-form-wrap">
          <div className="eyebrow">PLANT WORKSPACE</div>
          <h2>Sign in to PermitDesk</h2>
          <p className="muted">
            Use your account or explore one of the four demo roles.
          </p>
          {error && <ErrorBanner message={error} />}
          <form onSubmit={submit}>
            <label>
              Email address
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                required
              />
            </label>
            <label>
              Password
              <div className="password-field">
                <input
                  type={show ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setShow(!show)}
                  aria-label={show ? "Hide password" : "Show password"}
                >
                  {show ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </label>
            <button className="button primary login-submit" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>
          <div className="demo-heading">
            <span>DEMO ACCOUNTS</span>
            <span>
              Shared password: <code>PermitDesk!2026</code>
            </span>
          </div>
          <div className="demo-accounts">
            {accounts.map((account) => (
              <button
                key={account.role}
                className={`demo-account ${email === account.email ? "chosen" : ""}`}
                onClick={() => {
                  setEmail(account.email);
                  setPassword("PermitDesk!2026");
                  setError("");
                }}
              >
                <span className="demo-radio">
                  {email === account.email && <span />}
                </span>
                <span>
                  <strong>{account.role}</strong>
                  <small>{account.description}</small>
                </span>
                {email === account.email && <Check size={17} />}
              </button>
            ))}
          </div>
          <p className="demo-footnote">
            Demo records and accounts are shared. Use sample information only.
          </p>
        </div>
      </main>
    </div>
  );
}
