# Verification record

Last updated: 27 November 2026. This records observed results, not intended future work.

## Verified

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

- Confirm a connected hosted PostgreSQL account, create the dedicated project and run the schema/seed there.
- Publish the app at a public URL with the actual hosted database configured.
- Enable and observe a successful production expiry scheduler run; verify persisted expiry and its audit event without depending on API reads or a browser timer.
- Exercise the deployed auth and permit workflow, including direct API denial cases.
- Finish broader UI checks for the other three creation variants, register filters, draft return, administration, QR and extension dialogs.
- Record and review Lakshmikanth's camera-on 6-8 minute Loom, then attach its accessible URL.
- Replace the pending links in the submission draft and confirm the actual deadline.

## Limits of the evidence

Local and CI checks do not prove a working public deployment. The browser scenario covers one complete height-permit lifecycle; it does not prove every dialog or every permit variant was individually clicked. The local expiry process exists and its database function is tested, but production cron is not yet configured or verified. No Loom has been recorded and no email has been sent.
