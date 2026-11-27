"use client";
import { CircleCheck, CircleAlert, ShieldCheck } from "lucide-react";
import { Approval, GasTest, Permit } from "@/domain/model";
import { workReadiness } from "@/domain/lifecycle";

export function WorkReadiness({
  permit,
  approvals,
  gasTests,
  now,
}: {
  permit: Permit;
  approvals: Approval[];
  gasTests: GasTest[];
  now: number;
}) {
  if (
    !["DRAFT", "PENDING_APPROVAL", "APPROVED", "SUSPENDED"].includes(
      permit.status,
    )
  )
    return null;
  const checks = workReadiness(permit, {
    now: new Date(now),
    approvals,
    latestGasTest: gasTests[0]?.data,
  });
  const blockers = checks.filter((check) => !check.passed).length;
  const summary =
    permit.status === "DRAFT"
      ? "Complete and submit this draft for review."
      : blockers
        ? `${blockers} ${blockers === 1 ? "check needs" : "checks need"} attention before work can start.`
        : permit.status === "SUSPENDED"
          ? "Checks pass. Safety must resume the permit before work restarts."
          : "Checks pass. The requester must activate the permit before work starts.";
  return (
    <section className="panel readiness-panel" aria-label="Start readiness">
      <div className="sidebar-section-title">
        <ShieldCheck size={19} />
        <h2>Before work starts</h2>
      </div>
      <p className="readiness-summary">{summary}</p>
      <ul className="readiness-checks">
        {checks.map((check) => (
          <li key={check.key} className={check.passed ? "ready" : "blocked"}>
            {check.passed ? (
              <CircleCheck size={18} aria-hidden />
            ) : (
              <CircleAlert size={18} aria-hidden />
            )}
            <div>
              <strong>
                {check.label}{" "}
                <span>{check.passed ? "Passed" : "Needs attention"}</span>
              </strong>
              <p>{check.message}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
