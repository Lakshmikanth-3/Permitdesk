# PermitDesk assignment and acceptance checklist

Confirmed name: PermitDesk. Workspace: C:\HACK\jude.

A permit-to-work module for maintenance teams to authorize, monitor, and safely close hazardous jobs.

Source: https://www.cloutgency.com/web-development-intern plus the detailed assignment supplied in the conversation on 26 November 2026. The supplied brief is authoritative where the public listing differs. Deadline: seven days from the actual receipt date (confirm before submission).

## Deliverables

Audit: the current ShiftPermit source is implemented and locally tested. [CI run 46044302039](https://github.com/Lakshmikanth-3/ShiftPermit/actions/runs/46044302039) passed for `85a36f932e3f78c3ef181a8c3a489c1722a9d7bf`: 20 domain tests, 18 PostgreSQL/API tests, type checking and production build. Five Chrome scenarios passed on the same application code. Checked implementation items do not claim a verified public deployment.

- [x] Incremental Git history; GitHub repository public or private with tanzeel@opmaint.com invited.
- [x] Publicly reachable deployment with a real database and populated seed: https://shiftpermit.vercel.app. Public health, four-role login and direct API denials verified.
- [x] README: reproducible setup, four role logins, assumptions, next work, known limitations, AI usage.
- [ ] Camera-on Loom, 6-8 minutes: working demo, one code decision to defend, one weakness to rewrite.
- [x] Submission email draft to tanzeel@opmaint.com, subject Web Dev Intern Assignment - <Your Name>.

## Before implementation

Product research and three real PTW form references are documented in RESEARCH.md. The exact 30-minute and 20-minute research durations were not independently recorded, so those time-qualified items remain unverified.

- [ ] Review Opmaint product, industry, pricing and blog pages for 30 minutes; record sources and applied findings.
- [ ] Review 2-3 real PTW forms for 20 minutes; record differences and applied findings.
- [x] Confirm product name.

## Shared permit and extensibility (30% evaluation focus)

- [x] One shared permit entity: requester, performing team/contractor, description, plant > area > equipment, exact location, start/end, hazards, PPE, precautions, approvals, status.
- [x] Type registry owns type-specific fields, validation and form rendering. A fifth type does not require copied forms or a new lifecycle implementation.
- [x] Hot work: welding/grinding/cutting/soldering, fire watch, extinguisher, combustible clearance radius, LEL and O2 readings and test timestamp.
- [x] Confined space: space ID, entry point, O2/LEL/H2S/CO with timestamp, attendant, rescue plan, ventilation and entry/exit log.
- [x] Height: metres, scaffold/ladder/MEWP/rope, fall arrest equipment, anchor check, barricading below.
- [x] Electrical/LOTO: equipment tag, voltage, isolation points, lock and tag numbers, earthing, tested dead by.
- [x] Real PostgreSQL schema, checked-in migrations and idempotent seed: four roles, two plants, about six assets and ten permits across statuses.

## Lifecycle and permission acceptance

- [x] DRAFT -> submit -> PENDING_APPROVAL -> every required approval -> APPROVED -> activate -> ACTIVE.
- [x] Rejection requires a reason and enters REJECTED.
- [x] ACTIVE -> suspend -> SUSPENDED; resume -> ACTIVE only while valid and fully approved.
- [x] Validity expiry -> EXPIRED for time-bound open permits; never reactivate an expired permit.
- [x] ACTIVE -> close with completion notes -> CLOSED -> safety verification -> CLOSED_VERIFIED.
- [x] Any non-terminal state -> CANCELLED with an audit record.
- [x] Server rejects illegal actions with readable errors, including direct HTTP requests.
- [x] No activation before planned start; end is exclusive; server time is authoritative.
- [x] Work and entry logging only while ACTIVE, with transactions preventing expiry races.
- [x] Requester creates/submits and closes own permits, approves none.
- [x] Area owner approves only assigned areas.
- [x] Safety officer approves, suspends immediately, verifies closure.
- [x] Admin manages users, areas and assets, with full operational access.
- [x] No one, including admin, approves their own permit.
- [x] Tests cover each transition, role restriction, area scope, self-approval, clock boundaries and concurrent decisions.

## Required UI

- [x] Dashboard/list filters: status, type, area, date interval, my pending approvals.
- [x] Active permits and next-two-hour expiry are obvious, with countdowns.
- [x] Adaptive multistep creation; partial drafts save; return and edit drafts.
- [x] Detail: complete form, approval trail, readable audit timeline, role/state-aware actions.
- [x] Approval review: precautions and measurements, approval comment, required rejection reason.
- [x] Completion and separate safety handback verification.
- [x] Admin: user role/area assignments, area and equipment management.
- [x] Mobile layout, readable status and large touch controls.

## Audit

- [x] Append-only records: actor, action, server timestamp, before, after, comment.
- [x] Every state change, decision, suspension and submitted-field edit is recorded atomically.
- [x] Database protection against application-role audit update/delete.
- [x] No audit update/delete endpoint; records rendered as meaningful timeline events.

## Extras, in priority order

These extras are implemented and verified locally. Production has an enabled external expiry workflow; execution evidence and any remaining timing-verification limits are recorded in VERIFICATION.md. Excavation and the shared work-readiness explanation are also implemented and tested.

- [x] Unattended expiry worker plus read/action-time expiry checks; no browser dependency.
- [x] Extension request before expiry: safety reapproval, bounded duration, immutable audit.
- [x] Warn of overlapping hot-work/confined-space jobs in the same area.
- [x] Mobile field view with STOP WORK state and clear authorization window.
- [x] Per-permit QR linking to authenticated current status.
- [x] Approval signature capture if core is fully complete.

## Explicit exclusions

No offline sync, websockets, actual notifications, uploads, multi-tenancy, billing, onboarding or marketing landing page. A notification log stub and URL references are allowed.

## Completion evidence

Each checked requirement must be supported by code, a verified test, a browser check, a migration/seed run or an actual external artifact. A local build is not proof of deployment. A demo script is not proof of a recorded Loom. Never invent working URLs, credentials, commits or submission status.

## Job-listing requirements outside the PTW implementation

- The repository demonstrates HTML/CSS/JavaScript, React/TypeScript, responsive screens, Git, debugging and testing. Personal proficiency and ability to explain the code require Lakshmikanth's own demonstration/interview.
- No Webflow, WordPress or Shopify work is demonstrated by this repository. Existing no-code projects or skill evidence must be assessed separately.
- Current student/recent-graduate eligibility and Chennai onsite availability for the three-month internship require user confirmation.
- No Figma reference was supplied, so pixel-close implementation against a source design is not verified.
- Confirm the actual assignment receipt date and seven-day deadline before submission. The submission email has not been sent.
- The assignment requires reasonable incremental history, not 100+ commits. Artificial commit-count targets are not an acceptance criterion.
