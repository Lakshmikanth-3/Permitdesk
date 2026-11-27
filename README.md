# PermitDesk

A permit-to-work module for maintenance teams to authorize, monitor, and safely close hazardous jobs.

Built by **Lakshmikanth** for the Opmaint Web Development Intern assignment. React + TypeScript, Next.js and PostgreSQL.

**Repository:** [Lakshmikanth-3/ShiftPermit](https://github.com/Lakshmikanth-3/ShiftPermit). The application is named PermitDesk. Existing development commits are preserved in this repository; the repository move does not create new development history. [Earlier clean-checkout CI](https://github.com/Lakshmikanth-3/permitdesk/actions/runs/46043089539) passed with PostgreSQL 17, including Excavation and readiness checks. Current repository verification is recorded below.

**Submission status:** the public deployment, hosted expiry verification and recorded Loom are pending. Do not treat the local preview as a deployed submission. See the [verification record](docs/VERIFICATION.md).

## Run the populated app

Requires Node.js 22.12+ and npm. No Docker or separately installed PostgreSQL is needed for the first option. The development-only `embedded-postgres` dependency starts a real PostgreSQL process and persists its data under ignored `.local/postgres/`.

```sh
npm ci
npm run demo
```

Open **http://127.0.0.1:3107**. The command creates local database credentials, writes ignored `.env.local`, applies migrations, seeds the workspace, starts a 15-second expiry worker and starts Next.js. Leave the terminal running; Ctrl+C stops the processes it owns. An existing `.env.local` pointing to another database is preserved and causes the demo command to stop rather than silently replace it.

The first dependency install downloads platform-specific PostgreSQL binaries. The seed itself takes a few seconds. Seeded permit windows are relative to seed time and expire normally; rerunning the idempotent seed does not revive old permits or alter their audit trails.

### Demo accounts

Shared password: **`PermitDesk!2026`**

| Role           | Email                       | Person       |
| -------------- | --------------------------- | ------------ |
| Requester      | `requester@permitdesk.test` | Arun Kumar   |
| Area owner     | `area@permitdesk.test`      | Meera Iyer   |
| Safety officer | `safety@permitdesk.test`    | Kavitha Rao  |
| Administrator  | `admin@permitdesk.test`     | Lakshmikanth |

The seed creates two plants, four areas, six equipment items and eleven permits covering all lifecycle states, including an excavation awaiting review. Meera owns the two Chennai areas and cannot approve work in Hosur. The login screen can fill each demo account without granting access until password authentication succeeds.

### Existing PostgreSQL / Docker

```sh
docker compose up -d
```

Copy `.env.example` to `.env.local`. Set `DATABASE_URL`, `APP_URL=http://127.0.0.1:3107` and `ALLOW_DEMO_SEED=true`. With the supplied Compose defaults, the database URL in the example is already correct. Create a separate test database if running integration tests:

```sh
docker compose exec postgres createdb -U permitdesk permitdesk_test
npm run db:migrate
npm run db:seed
```

Run these in separate terminals:

```sh
npm run worker
```

```sh
npm run dev -- --port 3107
```

Use a dedicated database for this application. Do not point the demo seed or integration tests at a production plant database.

## Module behavior

- One shared permit with a registry of fields, units, options, validation and precautions for hot work, confined space, working at height and electrical/LOTO.
- Five-step creation with partial draft saves, cascading equipment selection and a review step.
- Register filters for status, type, area, dates, text and approvals pending for the signed-in person; active and near-expiry work are highlighted.
- Two independent approval roles. Requesters approve nothing, area owners are restricted to assigned areas, and nobody—including an admin—can approve their own permit.
- Activation only after both approvals and inside the validity window. Safety can suspend immediately; work APIs reject suspended or expired permits.
- Completion notes, separate safety handback verification, confined-space entry/exit accounting, work logs and a human-readable audit timeline.
- Safety-approved extensions, overlapping hot-work/confined-space warnings, mobile field view, QR codes and optional drawn approval signatures.
- Administrator management of users, role/area assignments, areas and equipment. Retirement preserves referenced records.

## Architecture

```mermaid
flowchart LR
  UI[React screens] --> API[Next.js route adapter]
  API --> Auth[Database sessions and role checks]
  Auth --> Service[Permit service]
  Registry[Type registry and validation] --> UI
  Registry --> Service
  Policy[Lifecycle and permission policy] --> Service
  Service --> TX[PostgreSQL transaction and permit row lock]
  TX --> Records[Permits, approvals, entries, work and extensions]
  TX --> Audit[Append-only audit events]
  Worker[Unattended expiry worker or database cron] --> TX
```

`src/domain/permit-types.ts` describes the four required permit variants plus Excavation once. `src/domain/lifecycle.ts` is the common state machine and permission policy. `src/server/permits.ts` loads current state and database time under a row lock before applying that policy. The UI receives available actions computed by the same policy, but the server checks each mutation again.

The shared entity is relational: requester and equipment are foreign keys; equipment belongs to an area and plant. Type-specific measurements live in validated, versioned JSONB. Decisions, extensions, work, entry records and audit events are separate records with constraints. This avoids copying the shared permit fields into four near-identical tables or forms.

Excavation demonstrates extension of the model: a central discriminator, registry definition, icon, sample data and forward SQL constraint migration add the fifth type. There is no new form, API route, lifecycle branch or permit table. Its fields cover depth, digging method, utility clearance, underground services, ground protection, access, water/weather controls and competent-person inspection. Required utility marking and barricading are validated server-side. Protection plans are documented and reviewed by people; the demo does not calculate a safe shoring design or certify compliance.

The **Before work starts** panel explains time, independent-approval and atmospheric blockers. It calls the same `workReadiness` policy used by activation/resumption; it does not duplicate those rules in UI code. It updates using the server-adjusted clock and newest recorded gas test. Passing checks does not activate or resume a permit, and the panel is hidden once work is active or the permit is terminal.

### Lifecycle

```mermaid
stateDiagram-v2
  DRAFT --> PENDING_APPROVAL: submit
  PENDING_APPROVAL --> APPROVED: both independent approvals
  PENDING_APPROVAL --> REJECTED: reject with reason
  APPROVED --> ACTIVE: activate inside window
  ACTIVE --> SUSPENDED: safety stop
  SUSPENDED --> ACTIVE: safety reinspection and resume
  ACTIVE --> CLOSED: requester completion
  CLOSED --> CLOSED_VERIFIED: safety handback
  PENDING_APPROVAL --> EXPIRED: window ends
  APPROVED --> EXPIRED: window ends
  ACTIVE --> EXPIRED: window ends
  SUSPENDED --> EXPIRED: window ends
```

Any non-terminal state can also be cancelled by the requester who owns it or an admin. Rejected, expired, cancelled and verified-closed permits are terminal. Closed permits await verification and do not expire, because handback still needs to be completed.

### Concurrency and audit

Every mutation carries the expected revision. A transaction locks the permit, refreshes the actor and database time, checks permissions and state, and writes the result and audit together. Competing stale actions return a readable 409 rather than overwriting a decision. Approval uniqueness and distinct-actor constraints protect the two required roles.

PostgreSQL triggers reject audit/approval updates, deletes and truncation, prohibit self/wrong-area approvals, and guard activation and work logging. Submitted field changes create before/after events and a new content revision; old approval records remain visible and cannot authorize the changed revision.

An elapsed permit is persisted as expired before returning a denied action. This is intentional: throwing an error inside that transaction would roll back the expiry record. The integration suite tests that failure mode.

## Expiry when no browser is open

The browser countdown is informational. API reads reconcile expiry and every protected action checks database time. The local worker calls `expire_due_permits()` every 15 seconds. A hosted deployment also needs a proven unattended scheduler: database `pg_cron` where supported, or a separately running worker. The authenticated `/api/cron/expire` endpoint is provided for an external scheduler.

A production scheduler is **not yet verified**. Deployment instructions and final verification must establish it before the submission claims unattended expiry. A Vercel deployment alone does not run a persistent Node timer.

## Decisions where the brief was silent

| Decision           | Behavior                                                                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Time               | UTC in PostgreSQL; display/input in IST. Start is inclusive; end is exclusive. Database time wins over the client clock.                                                              |
| Shift length       | Initial window at most eight hours. Suspension does not stop the clock.                                                                                                               |
| Approvers          | One area-owner slot and one safety slot, signed by different people. Admin substitution still cannot bypass independence or self-approval.                                            |
| Submitted edits    | Requester/admin can amend before activation; safety may amend site checks and precautions. Both approvals are invalidated. Active job scope cannot be edited.                         |
| Atmospheric checks | Demonstration site limits: O2 19.5-23.5%, LEL 0%, H2S below 10 ppm, CO below 25 ppm. A gas test must be within 60 minutes at activation/resume and confined-space entry.              |
| Hot-work controls  | At least 10 m combustible clearance and a confirmed post-work fire watch of at least 60 minutes. These are explicit demo site policies.                                               |
| LOTO               | One isolation point, lock number and tag number per line; the counts must match. Earthing and tested-dead attribution must be confirmed.                                              |
| Extensions         | One pending request at a time, one or two whole hours per request, four cumulative hours maximum. Safety approval must occur before existing expiry. A request alone changes nothing. |
| Conflicts          | Advisory warning for overlapping hot work and confined-space work in the same area, including different equipment. No claim of spatial GIS coverage.                                  |
| Emergency exits    | New entries require ACTIVE. Recording someone leaving is allowed after suspension, cancellation or expiry; this is evacuation accounting, not work authorization.                     |
| Work log           | Positive minutes must fit elapsed, unlogged time in the current active period. No arbitrary backdating across suspension.                                                             |
| QR                 | Links to an authenticated current-status field view; never embeds session credentials.                                                                                                |
| Safety stop        | One click suspends immediately with an explicit safety-stop audit comment. Resume requires a written reinspection comment.                                                            |
| Master data        | No deletion UI. Areas cannot move between plants; equipment with permit history cannot move areas.                                                                                    |

Full design rationale: [architecture](docs/ARCHITECTURE.md). Product and original form sources: [research](docs/RESEARCH.md).

## Verification

```sh
npm test
npm run test:integration
npm run typecheck
npm run build
```

Integration tests require `TEST_DATABASE_URL` pointing to a separate database. They create a randomly named disposable schema, run the real migrations and seed, exercise the request adapter against PostgreSQL, then remove that test schema. They do not truncate the application's audit table.

Browser verification uses an existing Google Chrome installation and a running app at port 3107:

```sh
npx playwright test
```

Set `BROWSER_BASE_URL` to use another deployment. Browser checks use separate role sessions and create persistent QA records in the configured demo database. They cover the full height-permit lifecycle, five adaptive drafts, register filters, authenticated QR view, administration, gas retests, readiness blockers, conflict warnings, extensions, rejection and elapsed work logging. Results and remaining production checks are recorded in [verification](docs/VERIFICATION.md).

## Known limits and next work

- Public deployment, production scheduler proof and camera-on Loom are pending.
- This is a shared demo with public role credentials. It models authorization rules but is not a certified safety system. Site policy requires plant-specific review before real operational use.
- Other users' screens refresh every 30 seconds and on focus; server mutations enforce a suspension immediately. Websockets and notifications are intentionally excluded by the assignment.
- The register returns up to 300 permits. A larger plant needs server-backed pagination and filtering across its full history.
- Atmospheric readings are recorded manually; continuous gas-monitor integration and periodic monitoring records would be next safety work.
- Gas retests are separate immutable observations during suspension, recorded by an independent safety officer/admin. Unsafe results are retained and prevent resumption. Original approved job data and approvals remain intact; resuming still requires a separate safety decision within the validity window.
- Database triggers protect against application-level mutation, not a hostile database owner who can alter the schema. External immutable archival/signing is not implemented.
- Approval routing is deliberately small: two required roles, no delegation, escalation matrix or substitute roster.
- Optional signatures are a drawn acknowledgement tied to the authenticated actor; they are not a legally certified e-signature service.
- No offline sync, email/SMS/push delivery, attachments, billing, multi-tenancy or marketing landing page. These are intentional exclusions.

## AI usage

AI assisted with domain research, the shared type registry, lifecycle/API implementation, responsive interface, seed data, test cases and documentation. The important decisions are documented rather than hidden. Lakshmikanth should personally review the code, run the demo and explain the transaction/expiry behavior and its limitations in the Loom and interview.

## Submission preparation

Use the [Loom walkthrough guide](docs/LOOM_GUIDE.md) to record a 6-8 minute, camera-on video. The [submission draft](docs/SUBMISSION.md) is prepared for the actual repository, deployment and video URLs after they are verified. No email has been sent.
