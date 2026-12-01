# Seven-minute speaking script

This is a practice script for Lakshmikanth. Read it aloud, understand the code, and change any sentence you cannot explain. The screen-only practice recording has no narration or camera and is not the required submission video.

Record the final Loom with your own microphone and camera on. Check your recording limit first: Loom Starter has a five-minute limit, shorter than this assignment. Use an existing workspace or recording option that supports at least eight minutes; do not start a paid plan just to follow this guide. See [Loom recording limits](https://support.atlassian.com/loom/docs/how-long-can-i-record).

## 0:00–0:35 — The problem

Hi, I am Lakshmikanth. This is PermitDesk, my Permit to Work module for the Opmaint assignment. A maintenance system tracks equipment and maintenance jobs. This module controls whether a dangerous job is allowed to start.

For example, imagine a team repairing a guardrail six metres above the floor. Someone could fall, or a tool could hit a person below. Creating a job is not enough. The area owner and safety officer need to check the location, timing and safety controls first.

The register shows active work, permits expiring soon, and suspended work. The filters help a supervisor find work in an area or find approvals waiting for them.

## 0:35–1:55 — Request a permit

I am signed in as the requester. I choose working at height. All permit types share the requester, team, description, equipment and validity window. The safety fields change with the type.

For hot work, the form asks about fire watch and gas tests. For confined spaces, it asks about atmosphere, rescue and the attendant. I also added Excavation to demonstrate that another type can use the same form engine.

For this example, I select Chennai Works, Utilities, and the north pipe rack. I describe the exact platform and the work. A permit for one piece of equipment should not become general permission to work anywhere in the plant.

Next, I enter the height, scaffold access and fall arrest equipment. I confirm the anchor and barricading below, identify the hazards and select the PPE. The precautions must be complete before submission. A draft can be saved before all these details are ready.

Now I submit. The requester cannot approve the permit. There is no approval button for this user, and the backend also rejects that action.

## 1:55–3:05 — Independent approval and activation

I switch to the area owner. This person checks the production interface and equipment in their assigned area. They cannot approve equipment in another area. I add a comment and approve this revision of the permit.

Now I switch to the safety officer. This is a separate person, with a separate decision. They review the precautions and approve with their comment. Even an admin cannot approve their own request or provide both independent approvals.

Back as the requester, I can activate the permit because both approvals are complete and the planned start has arrived. An approval by itself does not mean work has started. Activation checks the current time, approvals and readiness again on the server.

## 3:05–4:35 — Field use, stop work and handback

The active permit clearly says work is authorized and shows the remaining validity. The QR code opens an authenticated field view. On a phone, the status and stop-work message use large, clear controls.

Work can only be logged while the permit is active. The server also rejects a log claiming more minutes than have actually passed since activation.

As safety, I can suspend work immediately. The permit now says stop work. Suspension does not pause the validity window. Before resuming, safety must inspect again and leave a reason. For gas permits, an unsafe or stale test must be resolved with a recorded retest before resumption is allowed.

When the job is finished, the requester enters completion notes. Safety then separately confirms that the area is clean and the equipment is handed back safely. These are two different steps: finishing the task and verifying the handback.

## 4:35–5:15 — Audit and expiry

This timeline records who made each decision, when, the change and the comment. It is readable on the permit, and the database rejects updates or deletes of history records through its normal tables.

Expiry is enforced by server time, even if someone calls the API directly. A separate authenticated job can persist expiry without a browser being open. On the restored deployment, the manually dispatched expiry job succeeded and returned zero due permits. That verifies its endpoint and credentials. An earlier automatic run on the previous deployment expired one permit; I have not yet observed a fresh automatic run on the new URL. Shared runner delays are still possible, so API enforcement does not depend on the job arriving exactly on time.

An expired permit cannot be resumed. A valid permit can request a capped extension, which needs an independent safety decision.

## 5:15–6:20 — Code I am proud of

The part I am proud of is the shared permit model. In the type registry, each type defines its fields and checks. The common form renders those definitions, while the common permit entity holds the equipment, time window, status and revision. Adding Excavation needed a new definition and a database constraint migration, rather than another copied form and workflow.

The second part is the transaction around a permit action. The server locks the database row, loads the latest revision, checks expiry and permissions, and records the change and audit together. This prevents two simultaneous requests from relying on the same old screen state.

The tests check self-approval, wrong-area approval, missing approvals, exact expiry boundaries and concurrent decisions. Integration tests use real PostgreSQL, so they also exercise database protections.

## 6:20–7:10 — What I would rewrite

One part I would rewrite is approval routing. The current workflow has a fixed area-owner slot and a safety slot. That is easy to understand and fits this assignment, but different plants may need substitutes or additional checks. I would make routing a small policy service while preserving independent approvals and the rule that nobody approves their own work. The register now searches the full history using server-side filters and pagination.

I would also add monitoring for the expiry scheduler before calling this production ready. This is a demonstration of the workflow, not a certified plant safety system.

I used AI to help research, implement and test the module, and documented that in the README. Before submitting, I need to be able to explain the decisions and code myself.

The public repository, live app, setup instructions and demo logins are in the README. Thank you for reviewing my assignment.

Current recording URL: https://permitdesk-theta.vercel.app. Use the actual live deployment and current source.

## Final personal checks

- Practice once and time yourself. Aim for 6–8 minutes, including clicks.
- Record your real voice and face. A silent practice video does not meet the assignment.
- Open the final Loom link while signed out to check reviewer access.
- Add that link to `docs/SUBMISSION.md` before sending the email.
- Find the original assignment message to confirm the seven-day deadline; its receipt date is currently unknown.
