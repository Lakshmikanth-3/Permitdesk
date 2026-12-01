# PermitDesk Loom guide

Use the [simple speaking script](LOOM_SCRIPT.md) for practice. Record with your camera on. Aim for seven minutes. Use your own words and demonstrate a workflow you can explain; do not claim pending deployment checks have passed.

Current app: https://permitdesk-theta.vercel.app. The old `shiftpermit.vercel.app` address is historical. Use the restored deployment for this recording.

## Before recording

- Have the actual GitHub repository and public deployment open.
- Confirm login for all four roles on the deployed app.
- Prepare separate requester, area-owner and safety browser profiles/windows, or explicitly sign out before switching roles.
- Use a new working-at-height permit with a start a few minutes in the past and an end about 90 minutes ahead. Complete its precautions so no gas-test freshness issue distracts from the main workflow.
- Open `src/domain/permit-types.ts`, `src/domain/lifecycle.ts`, `src/server/permits.ts` and the test results.
- Inspect the actual final code before recording. The function names below are a guide, not a substitute for understanding it.

## Seven-minute outline

| Time      | Screen                  | What to explain                                                                                                                                                                                                      |
| --------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00-0:30 | Register                | Introduce yourself: “I'm Lakshmikanth. PermitDesk controls permission for hazardous maintenance work against plant equipment.” Point out active, expiring and suspended work.                                        |
| 0:30-1:20 | New permit              | Show the shared fields and switch permit type to reveal different site checks. Explain why equipment and a validity window matter. Save a draft, then finish and submit the prepared height permit.                  |
| 1:20-2:15 | Area owner, then safety | Review location, precautions and measurements. Approve with named comments. Point out that the requester sees no approval button. Explain that the two roles must be independent.                                    |
| 2:15-3:10 | Requester and safety    | Activate only after both approvals. Suspend as safety with one click; show STOP WORK and missing work actions. Resume after a reinspection comment. Explain that the clock keeps running.                            |
| 3:10-3:55 | Work and handback       | Complete the work with notes, then verify the clean area and safe handback as safety. Show that completion and verification are separate records.                                                                    |
| 3:55-4:35 | Audit and extras        | Open the readable audit timeline. Briefly show an extension request, overlap warning or mobile QR field view. Explain that an expired permit needs a new request; it is never silently revived.                      |
| 4:35-5:45 | Code you are proud of   | Show the type registry, then the locked permit transaction. Explain how shared fields and one state engine avoid four copied forms. Show why expiry must commit even when an action is rejected.                     |
| 5:45-6:25 | Tests                   | Show tests for self-approval (including admin), wrong-area approval, exact expiry and concurrent decisions. Explain that the integration tests use real PostgreSQL rather than only mocked UI state.                 |
| 6:25-7:10 | What you would rewrite  | Discuss the simple two-role routing or 30-second polling. State the tradeoff, then describe one concrete improvement. Mention an actual remaining limitation honestly. End on the repository and running deployment. |

## Questions you should be ready to answer

For the feature demonstration, briefly select Excavation: explain that it was added through the registry and one constraint migration, with no new form or lifecycle route. Show its utility clearance and ground protection fields. On a suspended hot-work permit, show **Before work starts** changing from an unsafe gas-test blocker to passing checks after a safe retest. Explain that safety must still resume the permit. Keep this inside the existing seven-minute outline by choosing it instead of another extra.

**Why JSONB for the type-specific fields?**

The core permit and operational history are relational. The four required variants plus Excavation have different measurements and checks, so a validated JSONB payload avoids copying common columns into separate tables. The registry controls expected keys, types, units and required fields. Excavation demonstrates adding a discriminator and deliberate constraint migration without a new form or lifecycle route.

**Why both a revision and a content revision?**

The revision protects against stale competing mutations. The content revision identifies the particular job definition that people approved. Work/extension actions can update the operational record without pretending an older approval covers newly edited scope.

**Why a row lock?**

Two requests can pass a browser check at the same time. A PostgreSQL row lock serializes changes on the same permit, after which the server rechecks current state, time and revision. One competing request can then receive a clear stale-revision error and safely refresh.

**What happens when the browser is closed?**

Production has a five-minute GitHub Actions workflow calling an authenticated expiry endpoint. Show [the successful manual execution on the restored deployment](https://github.com/Lakshmikanth-3/ShiftPermit/actions/runs/46704858658), which returned zero due permits. Explain that this confirms endpoint access and scheduler credentials, not a new observed automatic execution or an expired-record example. Historical automatic run 46105216470 belongs to the previous deployment. API time-window enforcement remains immediate even if a runner is delayed.

**Could someone approve their own request as admin?**

No. Self-approval is checked before role privileges, and PostgreSQL has an approval guard too. Admin access does not remove the independence rule.

**How immutable is the audit?**

The application exposes no update/delete route. Database triggers reject update, delete and truncate of history tables. A privileged database owner can still change the schema; external immutable archival would be a stronger next step.

**Why permit evacuation exits after expiry?**

An exit accounts for a person leaving danger. Blocking that record would not make the work safer. New entry and work logging still require an active permit.

**What would you improve next?**

Choose one real limitation you understand. For example: replace the two-slot routing with a small policy service for substitutes and delegated areas, retaining revision-bound decisions and self-approval checks. Or wire the register controls to paginated server queries across the full permit history. Gas retests already exist; do not present them as missing.

The register now uses server-side filtering and pagination, so do not describe the old 300-record search limitation as current. A concrete rewrite to discuss is the two-slot approval routing: introduce plant-specific policy and substitute approvers while retaining independent actors, revision-bound decisions and self-approval checks.

## Final check

The video must show your face, the deployed module and real code. Keep it within 6-8 minutes. Watch it once, check that the link is accessible to the reviewer, and add the actual URL to the submission draft.
