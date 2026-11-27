# Architecture decisions

Status: implemented, tested and deployed on Vercel with Neon PostgreSQL. External expiry execution is verified; the first timer-triggered run remains unobserved. See VERIFICATION.md for evidence.

## Product boundary

PermitDesk authorizes hazardous maintenance work against a real equipment hierarchy. It is a CMMS module, not a replacement CMMS. A work-order reference is optional text, not a second work-order application. The initial UI opens into permits and current authorizations rather than a marketing page.

Frontend and API: Next.js App Router, React and TypeScript. Database: PostgreSQL. Use parameterized SQL, explicit migrations and small service functions; keep lifecycle decisions independent of HTTP and React. PostgreSQL transactions are part of the domain design, not an infrastructure afterthought.

## Shared entity, type registry

A permit stores common fields once. Relational keys connect requester, equipment, area and plant. Type-specific data is a versioned JSONB payload validated by a server-side registry. The registry provides field labels, units, options, validation and precaution definitions to the adaptive form and detail renderer. Excavation is the implemented fifth-type proof: registry, discriminator, icon, additive constraint migration and test/seed data, with no copied form, route, state transition or permit table.

`workReadiness` evaluates window, independent approval and atmosphere conditions once for both the explanatory pre-start panel and the backend's activation/resumption checks. Every blocker has the same error code/message used to reject a direct API action. Readiness never changes state or grants role permission. The display is limited to draft, pending, approved and suspended permits; gas freshness is a start/resume/entry policy, not a new restriction silently added to active work logs.

Relational records: users, user-area assignments, sessions, plants, areas, equipment, permits, required approval slots and decisions, audit events, work logs, confined-space movements, extension requests and migration versions. Never put approvals, audit or work history into a mutable JSON field. Keep an index on status/end time and equipment/area time windows.

The database stores UTC timestamptz. UI displays the plant timezone explicitly (Asia/Kolkata for the seeded plants) and form values are converted consistently. End time is exclusive: valid when start <= database_now < end.

## Approval policy

Each submission requires an area-owner approval and a safety approval. They must be supplied by different people and neither person may be the requester. The admin exemption never bypasses self-approval. Area owners must currently be assigned to the permit's equipment area. A single area owner cannot approve a second plant by altering a request payload.

Submitted content has a revision. Edits before activation create a new revision, archive the previous decisions, return to pending approval, and record before/after field values. Active or suspended job scope is immutable: changing equipment, time, job scope or hazards requires a new permit. A narrowly defined extension changes validity only after separate safety approval.

Requesters edit their own draft or unactivated submission. Safety officers may amend precautions and measurements before activation, with the same approval reset. Administrators have operational access except self-approval. The server returns available actions; the UI displays that result and never guesses permission from role alone.

## Lifecycle decisions where the brief is silent

- Rejected, expired, cancelled and closed-verified are terminal. Rejected requests are cloned into a new draft rather than silently reopened.
- Closed awaits verification and is non-terminal for cancellation under the supplied rule, but does not auto-expire because work has ended and handback must remain available.
- Time-bound submitted, approved, active and suspended permits expire. Drafts remain editable after their proposed window, but cannot be submitted until corrected.
- Requester/admin activates or closes the requester's work. Safety/admin suspends and resumes. Resume requires a reason and a valid approved window. Suspension records the reason and never pauses the clock.
- Completion notes and a separate verification note are required. Closure verification includes explicit area-clean and equipment-safe confirmation. Open confined-space occupants prevent normal handback.
- Work logs require ACTIVE, positive duration and a note. Recorded work must fit the authorization window; the API cannot backdate work into a suspended period.
- The initial window is at most eight hours. Extensions are requested before expiry, in whole hours, at most two hours per request and four cumulative hours. Approval after expiry fails. An extension request never changes the effective end time until accepted.
- Conflicting hot-work and confined-space windows in the same area produce an advisory warning at review and activation. The warning identifies permits, equipment and overlap; it is not an unexplained hard block.
- A public QR identifies a route, not authorization. Full records remain behind authentication; scanning never exposes a session token.

## Atomic changes and concurrency

For electrical isolation, the typed equipment tag must match the selected equipment's tag at submission and on submitted amendments. Drafts may remain incomplete. This prevents approving contradictory asset identities; failed edits leave the original permit and its revisions unchanged.

Atmospheric retests are append-only `gas_tests` records, not edits to the approved scope. An independent safety officer/admin may record them while a gas-dependent permit is suspended and valid. Physical numeric bounds are validated, but unsafe observations are accepted so the record remains truthful. Resume and confined-space entry evaluate the newest test against site limits and freshness. Tests must follow the latest suspension and cannot precede another observation. Database triggers protect these rules and prohibit updates/deletes; each reading also creates a readable before/after audit entry. Recording a test does not resume work, extend validity or invalidate existing approvals. The form initializes its timestamp from a fresh server response after suspension, rather than a rounded client countdown.

Lock the permit row before an action, recheck time, revision, state, role and area access, then write the state/decision and audit event in the same transaction. Use expected revision from clients to reject stale updates. Unique constraints prevent duplicate current decisions and multiple pending extensions. Read fresh database time after waiting for the lock so a queued request cannot activate using stale time.

Expiry must persist even when the attempted user action fails. Do not throw an exception that rolls back an EXPIRED update. A transaction may return a domain error to be raised after commit. Integration tests must cover this case and two simultaneous approvals or edits.

## Expiry without an open browser

Enforcement and housekeeping are separate. Every list/detail/action derives or reconciles expiry from database time, and every protected action rejects an elapsed window. An unattended job persists EXPIRED events at a short interval. Prefer database pg_cron when the selected hosted PostgreSQL service supports it; otherwise a separately deployed worker or scheduled authenticated endpoint is required and must be proven live. A browser interval alone is insufficient. Local development runs the same expiry function through a worker process.

The UI countdown uses server-time offset and periodically refreshes. On expiry it removes work actions immediately and shows STOP WORK, while the server remains authoritative even if the client clock or code is altered.

## Audit integrity

An append-only audit table records event sequence, permit, revision, actor, action, timestamp, before/after values and comment. Database triggers reject updates and deletes, with no such API endpoints. Approval, rejection, suspension, extension and field edits use the same transaction as their event. Render audit entries with names, field labels and formatted values, not a JSON dump. Database owners can administratively change schema; this demo does not claim resistance to a hostile database owner or implement external WORM storage.

## Authentication and deployment

Email/password sessions; password hashing with per-user salts; random opaque session tokens stored only as hashes. Cookies are HttpOnly, SameSite=Lax and Secure in production. Session expiry, account deactivation and role changes are checked against the database. Mutating browser endpoints check same-origin requests. API errors do not reveal secrets or SQL.

Production target: a public Next.js deployment plus hosted PostgreSQL. No embedded database in production. Local Docker and a portable local PostgreSQL option should share migrations. Credential configuration must be explicit; never substitute a mock database when DATABASE_URL is absent.

## Review and demonstration

Tests prioritize bypassing UI protections: illegal transitions, self-approval, wrong-area decisions, too-early activation, exact expiry, denied work logs, stale revisions, immutable history, extension caps and concurrency. A second layer sends actual HTTP requests using four sessions. Browser QA covers the full job lifecycle and mobile widths.

The Loom should explain the type registry and transactional lifecycle, then honestly identify one tradeoff (for example the simple role-based approval routing or the lack of external immutable audit storage). Lakshmikanth must record the camera-on video and explain the final code personally.
