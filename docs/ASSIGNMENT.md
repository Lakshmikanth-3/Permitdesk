# PermitDesk assignment and acceptance checklist

Confirmed name: PermitDesk. Workspace: C:\HACK\jude.

A permit-to-work module for maintenance teams to authorize, monitor, and safely close hazardous jobs.

Source: https://www.cloutgency.com/web-development-intern plus the detailed assignment supplied in the conversation on 26 November 2026. The supplied brief is authoritative where the public listing differs. Deadline: seven days from the actual receipt date (confirm before submission).

## Deliverables

- [ ] Incremental Git history; GitHub repository public or private with tanzeel@opmaint.com invited.
- [ ] Publicly reachable deployment with a real database and populated seed.
- [ ] README: reproducible setup, four role logins, assumptions, next work, known limitations, AI usage.
- [ ] Camera-on Loom, 6-8 minutes: working demo, one code decision to defend, one weakness to rewrite.
- [ ] Submission email draft to tanzeel@opmaint.com, subject Web Dev Intern Assignment - <Your Name>.

## Before implementation

- [ ] Review Opmaint product, industry, pricing and blog pages for 30 minutes; record sources and applied findings.
- [ ] Review 2-3 real PTW forms for 20 minutes; record differences and applied findings.
- [x] Confirm product name.

## Shared permit and extensibility (30% evaluation focus)

- [ ] One shared permit entity: requester, performing team/contractor, description, plant > area > equipment, exact location, start/end, hazards, PPE, precautions, approvals, status.
- [ ] Type registry owns type-specific fields, validation and form rendering. A fifth type does not require copied forms or a new lifecycle implementation.
- [ ] Hot work: welding/grinding/cutting/soldering, fire watch, extinguisher, combustible clearance radius, LEL and O2 readings and test timestamp.
- [ ] Confined space: space ID, entry point, O2/LEL/H2S/CO with timestamp, attendant, rescue plan, ventilation and entry/exit log.
- [ ] Height: metres, scaffold/ladder/MEWP/rope, fall arrest equipment, anchor check, barricading below.
- [ ] Electrical/LOTO: equipment tag, voltage, isolation points, lock and tag numbers, earthing, tested dead by.
- [ ] Real PostgreSQL schema, checked-in migrations and idempotent seed: four roles, two plants, about six assets and ten permits across statuses.

## Lifecycle and permission acceptance

- [ ] DRAFT -> submit -> PENDING_APPROVAL -> every required approval -> APPROVED -> activate -> ACTIVE.
- [ ] Rejection requires a reason and enters REJECTED.
- [ ] ACTIVE -> suspend -> SUSPENDED; resume -> ACTIVE only while valid and fully approved.
- [ ] Validity expiry -> EXPIRED for time-bound open permits; never reactivate an expired permit.
- [ ] ACTIVE -> close with completion notes -> CLOSED -> safety verification -> CLOSED_VERIFIED.
- [ ] Any non-terminal state -> CANCELLED with an audit record.
- [ ] Server rejects illegal actions with readable errors, including direct HTTP requests.
- [ ] No activation before planned start; end is exclusive; server time is authoritative.
- [ ] Work and entry logging only while ACTIVE, with transactions preventing expiry races.
- [ ] Requester creates/submits and closes own permits, approves none.
- [ ] Area owner approves only assigned areas.
- [ ] Safety officer approves, suspends immediately, verifies closure.
- [ ] Admin manages users, areas and assets, with full operational access.
- [ ] No one, including admin, approves their own permit.
- [ ] Tests cover each transition, role restriction, area scope, self-approval, clock boundaries and concurrent decisions.

## Required UI

- [ ] Dashboard/list filters: status, type, area, date interval, my pending approvals.
- [ ] Active permits and next-two-hour expiry are obvious, with countdowns.
- [ ] Adaptive multistep creation; partial drafts save; return and edit drafts.
- [ ] Detail: complete form, approval trail, readable audit timeline, role/state-aware actions.
- [ ] Approval review: precautions and measurements, approval comment, required rejection reason.
- [ ] Completion and separate safety handback verification.
- [ ] Admin: user role/area assignments, area and equipment management.
- [ ] Mobile layout, readable status and large touch controls.

## Audit

- [ ] Append-only records: actor, action, server timestamp, before, after, comment.
- [ ] Every state change, decision, suspension and submitted-field edit is recorded atomically.
- [ ] Database protection against application-role audit update/delete.
- [ ] No audit update/delete endpoint; records rendered as meaningful timeline events.

## Extras, in priority order

- [ ] Unattended expiry worker plus read/action-time expiry checks; no browser dependency.
- [ ] Extension request before expiry: safety reapproval, bounded duration, immutable audit.
- [ ] Warn of overlapping hot-work/confined-space jobs in the same area.
- [ ] Mobile field view with STOP WORK state and clear authorization window.
- [ ] Per-permit QR linking to authenticated current status.
- [ ] Approval signature capture if core is fully complete.

## Explicit exclusions

No offline sync, websockets, actual notifications, uploads, multi-tenancy, billing, onboarding or marketing landing page. A notification log stub and URL references are allowed.

## Completion evidence

Each checked requirement must be supported by code, a verified test, a browser check, a migration/seed run or an actual external artifact. A local build is not proof of deployment. A demo script is not proof of a recorded Loom. Never invent working URLs, credentials, commits or submission status.
