# Verification record

Last updated: 1 December 2026 (IST). This records observed results, not intended future work.

## Deployment restoration and refresh recovery — 1 December 2026

- Current production: https://permitdesk-theta.vercel.app, project `permitdesk` under `slakshmikanthpsl123-4019s-projects`. The existing dedicated Neon database is retained. Credentials remain ignored and were supplied privately to Vercel.
- Public `/api/health` returned HTTP 200 with `database: postgresql`; anonymous `/api/session` returned 401.
- All seven original production Chrome scenarios passed across the initial six-pass run and a focused rerun after a test-side GET connection reset. This is not recorded as a clean first run.
- The expiry workflow now points to the new URL. [Manual execution 46704858658](https://github.com/Lakshmikanth-3/ShiftPermit/actions/runs/46704858658) succeeded at `2026-12-01T17:35:16Z` and returned `expired: 0`. This verifies the restored endpoint and scheduler credentials; a fresh automatic scheduled execution on the new URL remains unobserved. Earlier scheduled-run evidence belongs to the previous deployment.
- Permit detail now ignores responses from superseded reads and reads started before a mutation. A failed refresh or more than 60 seconds without a confirmed result replaces authorization with `STATUS NOT CONFIRMED`, retains a labelled last-known state, and blocks ordinary actions until refresh succeeds. Safety suspension and evacuation exits remain available subject to server checks. Initial read failures have a retry button.
- Local checks on the corrected build passed: 24 unit tests, TypeScript and production compilation, plus all ten sequential Chrome scenarios. Three new scenarios cover failed field refresh/recovery, a delayed active response after suspension, and emergency suspension during a read failure. The recovery scenario also checks a 390-pixel phone viewport and captures `.local/qa/status-unconfirmed-mobile.png`.
- The first local browser run caught mobile overflow from the added header control. The control now wraps, and mobile field view keeps refresh visible. The final complete run passed after this correction.
- The 21 PostgreSQL/API tests passed earlier in this session before the UI-only correction; backend rules and schema were not changed by this fix.
- Camera-on Loom, its accessible URL, and the actual assignment receipt date are still required. The email remains a draft. Historical research-duration claims remain unverified.

## Historical deployment incident — 30 November 2026

The public application and `/api/health` currently return HTTP **402**, with `Payment required` and `DEPLOYMENT_DISABLED`. Earlier successful checks below are historical evidence, not current availability. The user subsequently supplied the owning Vercel dashboard screenshot: Fluid Active CPU was **4h 4m / 4h**, with a pause countdown shown. This confirms that the account CPU allowance was exceeded. CLI inspection under the other logged-in account could not inspect the original project.

Scheduled expiry runs 46385117466, 46328562790 and 46293883523 failed at the endpoint step. At the hosting incident check, successful source CI was [46138360670](https://github.com/Lakshmikanth-3/ShiftPermit/actions/runs/46138360670), for `f38fe7e6c2b48c999455bad04a972bd82d357f71`. Passing CI does not restore the disabled deployment.

Recovery requires resolving the owning account quota through Vercel, waiting for its allowance reset, or choosing a different hosting provider within its normal terms. No paid plan, billing change or workaround account has been created. After restoration, recheck public health, four role logins and a successful expiry job before submitting. Vercel's [deployment-disabled guidance](https://vercel.com/docs/errors/deployment_disabled) lists usage and plan checks; the CPU-quota cause here is now confirmed by the supplied dashboard screenshot.

The 7:11 screen-only practice MP4 remains available locally. User narration/camera footage and a submission-ready Loom link are still missing. No email has been sent.

## Complete-history register follow-up — 30 November 2026

- The register now requests 25-record server-filtered pages. Search includes permit number, work title, equipment tag and team. Status, type, area, IST date overlap, own requests and pending approvals apply before pagination. A dedicated expiring-soon filter matches the metric shortcut.
- Counts and the next-expiry banner query the full database rather than the current page. Stable ordering includes permit ID. Filter changes reset the page; older in-flight register responses cannot replace newer query results.
- Local verification passed: 24 unit tests, 21 PostgreSQL/API integration tests, TypeScript checks, production build and all seven sequential Chrome scenarios against the local production build (including pagination and filter-reset controls).
- New database evidence includes 305 matching history records, disjoint page boundaries, a final partial page, empty out-of-range pages, team search, invalid parameter rejection, and pending-approval equivalence with the domain policy for all four roles.
- The initial development-server browser run was not clean: development effect replay affected the session-failure interception, and overlapping browser commands caused a trace-file collision. A new test initially filtered drafts although its fixture submits permits; that test assumption was corrected. The final production-browser suite ran sequentially and passed.
- This follow-up is verified locally. Vercel remains disabled; these results do not claim the new feature is live. The silent practice video predates pagination, and its outdated rewrite discussion must be re-recorded for submission.

## Connection recovery follow-up

- Commit `69650eb4f94deb63d2bbc43acf507e44aa9308e2` passed [CI run 46075105544](https://github.com/Lakshmikanth-3/ShiftPermit/actions/runs/46075105544): 24 unit tests (20 domain, four client-request tests), 19 PostgreSQL/API integration tests, type checking and production compilation.
- The Vercel production deployment was Ready at `shiftpermit-7qbs0zq0l-lakshmikanth27csb-1279s-projects.vercel.app` and served through the public alias.
- A fresh full Chrome run against `https://shiftpermit.vercel.app` passed all six scenarios in 3.2 minutes. This includes the new intercepted session-failure/retry scenario, the full permit lifecycle, five adaptive forms, gas/extension/conflict flows, administration and elapsed work logging. No focused rerun was needed for this run.
- Read requests now have an eight-second deadline per attempt and one network-failure retry. Mutations have a 30-second request deadline and are never automatically retried. Failed session confirmation shows an explicit recovery screen rather than leaving work controls available.
- The expiry schedule is staggered to minutes 3, 8, 13 and so on. This is a scheduling adjustment, not evidence of an automatic execution.

## Verified public deployment

- Live application: https://shiftpermit.vercel.app on Vercel, backed by the dedicated `shiftpermit-db` Neon Free PostgreSQL resource. Runtime functions are configured in Singapore. Three migrations and demo data were applied in the cloud; first-time seeding is an explicit build-only opt-in.
- Public `/api/health` returned 200 with `database: postgresql` without Vercel authentication or a bypass token.
- All four demo logins and Secure/HttpOnly session cookies passed. Direct live HTTP checks rejected anonymous permit/cron access, requester admin access, area-owner permit creation, forged status fields, cross-origin writes, draft activation/work logging, and admin self-approval in both slots.
- All five Chrome scenarios passed on production across runs: three in the initial full run and both affected cases in a successful focused rerun. Initial failures were stalled page requests; this is not represented as a clean first run. Coverage includes five adaptive drafts, filters, QR, administration, gas retests, extensions, rejection, elapsed work, mobile views and the full approval-to-verified-handback lifecycle.
- [Production expiry execution 46063478607](https://github.com/Lakshmikanth-3/ShiftPermit/actions/runs/46063478607) succeeded and returned `expired: 1`. Its request ran from `2026-11-27T20:25:09.217Z` to `20:25:10.797Z`. The untouched, unapproved PTW-01030 received its System EXPIRED audit at `20:25:10.672Z`, inside that execution window. The first subsequent detail read was at `20:31:01.056Z`, 350,384 ms after expiry was persisted.
- The first automatic [scheduled expiry run 46105216470](https://github.com/Lakshmikanth-3/ShiftPermit/actions/runs/46105216470) completed successfully with event `schedule`. Its endpoint request ran from `2026-11-28T03:56:46.189Z` to `03:56:48.171Z` and returned `expired: 1`. This verifies unattended production scheduling as well as the earlier manual execution. A successful run does not guarantee exact five-minute delivery; shared-runner delays and idle-repository suspension remain documented in the README.
- [Implementation CI run 46056251782](https://github.com/Lakshmikanth-3/ShiftPermit/actions/runs/46056251782) passed for `e3a738cd81ae6f271439a3c193cf9a9e7abd314f`: 20 domain tests, 19 PostgreSQL/API tests, type checking and production build. The new integration case verifies actual seed expiry and idempotent reruns.


## Current local verification

The primary repository is now [Lakshmikanth-3/ShiftPermit](https://github.com/Lakshmikanth-3/ShiftPermit). The existing 28 development commits were preserved when moving the source, with subsequent changes committed individually. Earlier CI links below point to the original repository and prove only their named commits; they are retained as historical evidence. No commit count is presented as evidence of quality or elapsed development time.

[ShiftPermit CI run 46043990785](https://github.com/Lakshmikanth-3/ShiftPermit/actions/runs/46043990785) passed for `a2b0b17edac218be8cb8df34e132e87d2cb3d72b`. The new repository is public and its main branch matched the local commit when verified.

The latest domain suite passed 20 tests and the PostgreSQL/API suite passed 19. Coverage includes append-only gas retests, preserved approvals and scope, unsafe-result resume rejection, contradictory LOTO equipment-tag rejection, readiness/back-end rule consistency, the fifth Excavation type's complete lifecycle, and an actual expiry-worker timer that persists expiry and a System audit without browser or API reads. All three migrations were applied locally. The idempotent seed added the eleventh scenario, a pending excavation.

The latest full Chrome run passed all five scenarios in 1.5 minutes on the Excavation/readiness build. Coverage includes all five adaptive drafts, reload/persistence, register filters, authenticated QR view, administration, the full height-permit lifecycle, conflict warnings, extension approval, mandatory rejection reasons, gas retest history, readiness messages and elapsed work logging. The work-log test waits a real authorized minute; it does not rewrite timestamps. Production compilation passed. Captured excavation-form and mobile-readiness screens were visually inspected, and the mobile readiness view passed its horizontal-overflow check.

The Excavation/readiness implementation at `5d7fdf58856c9d1ada2ad511d83c7d345ba113df` passed [Linux/PostgreSQL CI run 46043089539](https://github.com/Lakshmikanth-3/permitdesk/actions/runs/46043089539), including 20 domain tests, 18 integration tests, type checking and production compilation. The earlier CI result below applies to its named commit. Earlier suite counts are retained as historical evidence.

## Earlier verified checks

| Check                     | Evidence / result                                                                                                                                                                                                                                                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public repository         | https://github.com/Lakshmikanth-3/permitdesk ; published `main` with incremental history.                                                                                                                                                                                                                                                               |
| Clean checkout on Linux   | [GitHub Actions run 45877382380](https://github.com/Lakshmikanth-3/permitdesk/actions/runs/45877382380) completed successfully for commit `0ec57d9c8c1502fed4d01fd1034743159dcf0823`. Its workflow installs from the lockfile, generates/checks types, runs domain and PostgreSQL tests, and builds Next.js.                                            |
| Domain suite              | `npm test`: 14 passed. Covers legal lifecycle, illegal transitions, self-approval for every role, wrong-area approval, stale approvals, independent actors, exact clock boundaries, work-state restrictions, cancellations, extensions and evacuation exits.                                                                                            |
| API / real database suite | `npm run test:integration`: 13 passed using a separate PostgreSQL database and disposable schema. Covers direct request bypass attempts, sessions/origins, role/area rules, concurrent approval decisions, persisted expiry on denied actions, submitted edits, handback, extension caps, entry/exit, immutable database records and conflict warnings. |
| TypeScript                | `npm run typecheck`: passed, including clean-checkout route type generation.                                                                                                                                                                                                                                                                            |
| Production compilation    | `npm run build`: passed on the current local implementation.                                                                                                                                                                                                                                                                                            |
| Full browser lifecycle    | `npx playwright test`: one end-to-end scenario passed in Google Chrome. Separate requester, area-owner and safety sessions created and submitted a height permit, independently approved it, activated, suspended, resumed, completed and verified handback.                                                                                            |
| Mobile layout             | The same browser run checked the loaded register and active field view at 390 x 844, with no document horizontal overflow. Captured screens were visually reviewed locally.                                                                                                                                                                             |
| Local bootstrap           | Real PostgreSQL initialized, migration applied, four users/two plants/four areas/six equipment items/ten status scenarios seeded. The local worker process starts without requiring an open browser.                                                                                                                                                    |
| Credential exclusion      | Tracked environment files contain only `.env.example`. Local database credentials, `.env.local`, browser traces, database files and deployment state are ignored.                                                                                                                                                                                       |

## Still required before final submission

- Record and review Lakshmikanth's camera-on 6-8 minute Loom, then attach its accessible URL.
- Replace the pending links in the submission draft and confirm the actual deadline.

## Limits of the evidence

Production claims are limited to the observed checks above. Browser scenarios create persistent QA records in the dedicated demo. The external job has proven persisted expiry by manual dispatch and a successful automatic scheduled execution. No submission-ready camera-on Loom has been recorded and no email has been sent.
