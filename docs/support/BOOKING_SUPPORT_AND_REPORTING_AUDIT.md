# Unified reporting and Booking Support audit

Updated 2026-12-05 on `feature/payfast-gateway-migration`.

This is a supplemental implementation record. It does not alter, renumber, or claim completion of the 212 canonical payment requirements.

## Architecture comparison

| Candidate | Existing capability | Fit for venue complaints and personal refunds | Decision |
|---|---|---|---|
| `reports` moderation workflow | Reporter/target/matchroom, duplicate suppression, moderation status and actions, reporter history, report notifications, optional AI ticket link. | Its resolution actions can affect users or rooms. Adding financial decisions and private evidence here would couple moderation to refunds and broaden access to complaint material. | Keep separate for `Report Matchroom`; it must not trigger booking moderation, refunds, or blocking. |
| `supportTickets` help workflow | Existing bounded Super Admin queue/detail, assignment, internal notes, user replies, notifications, and support history. AI/help conversation fields. | Reuses the established service and admin surfaces. Ticket status alone cannot represent a financial decision or execution; AI/chat must not receive case evidence. | Reuse as the case parent with a typed `booking_support` discriminator, separate decision/execution state and append-only case events/evidence. Guard generic ticket actions from overriding financial case state. |
| New dispute/case system | Could model every state independently. | Duplicates queue, history, assignment and notification behavior, creating two support systems. | Do not create a parallel case queue. Add only focused child records where the existing parent cannot safely store private evidence or an audit timeline. |

## Cross-workflow impact

| Workflow | Required behavior | Boundary / dependency |
|---|---|---|
| Matchroom Details | One `Report an Issue` entry routes to ordinary report or Booking Support; active Booking Support becomes `View Support Case`. | Existing report eligibility remains independent. |
| Ordinary reports | Preserve current participant/time authorization and moderation path. | No refund, room cancellation, block, or Booking Support decision from a report. |
| Booking Status | No new support entry. | Existing booking/status presentation stays intact. |
| Booking case history | Case owner can view their case and public updates; can add information after intake closes. | No other participant's finances or private evidence. |
| Help/AI support | Existing general help remains available. | Booking Support evidence and complaint content are excluded from AI processing. |
| Super Admin reports | Moderation queue and actions remain intact. | No financial action from the report queue. |
| Super Admin support | Extend the existing bounded queue/detail for booking cases and explicit financial controls. | Decision and wallet execution are separately audited; generic resolve/reply cannot silently settle a booking case. |
| Zone Admin | May continue existing venue/room duties. | No access to private case evidence or refund authority. |
| Wallet and booking contributions | Refund only the complainant's server-attributed contribution, in original currency and within the remaining refundable amount. | Booking-intent captures provide individual attribution. Creator payments covering reserved seats and post-payout allocations need exact source evidence; ambiguous amounts go to financial review. |
| Venue payout/recovery | Preserve original payout metadata and existing recovery rules. | No assumed universal venue/platform split and no whole-room cancellation for one person's complaint. Insufficient exact allocation/funds means no financial write and `financial_review`. |
| Notifications | Reuse safe existing notification delivery. | Deep links resolve case access server-side; notification text omits sensitive evidence and financial data. |
| Captain succession | Preserve room and roster; deterministic same-side earliest-joined successor. | No successor leaves the room active and captainless. Original host/captain as last side participant cannot voluntarily leave. |

## Implementation and acceptance status

| ID | Source implementation | Automated verification | Physical verification | Founder acceptance |
|---|---|---|---|---|
| `PRIV-001-A` | Funded intent block/admission compatibility preserved. Booking Support enforces case owner and exact participant attribution. | Prior funded booking/block regression evidence remains in the tracker; current case ownership/refund tests pass. | Pending. | Pending. |
| `PRIV-001-B` | Team Challenge funding, captain/lineup, and admission checks preserved. Captainless sides do not gain inferred captain authority. | Prior team challenge/block tests remain in the tracker; current captainless result test passes. | Pending. | Pending. |
| `PRIV-001-C` | Walk-in admission and venue ownership authorization preserved. | Existing walk-in funding/block tests remain in the tracker. | Pending. | Pending. |
| `PRIV-001-D` | Role/ownership visibility boundaries preserved; support evidence is visible only to case owner and Super Admin. | Existing admin visibility tests plus current evidence access tests pass. | Pending. | Pending. |
| `PRIV-001-E` | Block action feedback remains independent from reports; ordinary reports do not block, refund, or cancel. | Existing block UI tests remain in the tracker; current report access/moderation suites pass. | Pending. | Pending. |
| `ENV-003` | Original seven-account linkage/profile record remains in the existing tracker. | Read-only inventory evidence is historical; no new account session was created. | Pending; recheck device identity and environment before stateful use (`adb` was unavailable in prior shell inventory). | Pending. |
| `QA-001` | Wallet/Auth loading and retry behavior remains as previously implemented. This reporting work does not resolve native rendering. | Prior focused Wallet/Auth tests remain in the tracker; current booking/report tests are not QA-001 evidence. | Pending; native Wallet rendering/loading still needs handset verification. | Pending. |
| `QA-013` | Booking lifecycle, case intake, manual no-show investigation, and fail-closed refunds/recovery are implemented in source. | Current focused 37-test run passes across 7 suites, including settlement, captainless authorization, evidence, boundary, refunds, and moderation. | Pending. | Pending; no-show verification and financial policy acceptance remain manual/product-owned. |
| `DOC-001` | Comparison, impacts, decision, tracker, defect, guide, and lifecycle records reconciled. The 212 canonical requirements remain unchanged. | Doc/status consistency reviewed; automated checks pass. | Pending where docs describe physical acceptance. | Pending for legal/commercial wording and final product approval. |

## Explicit implementation limits

- Booking Support cases, server-derived contribution snapshots, private public/internal timeline entries, owner case history/additional information, Super Admin investigation actions, and pre-payout partial/full refunds for individually captured booking intents are implemented.
- A manual refund requires a positive PKR amount, the complainant's exact captured booking intent, wallet refund remainder validation, and an unpaid venue payout. Approval and execution are separate, idempotent Super Admin operations. The wallet refund, booking intent adjustment, future venue gross adjustment, case state, and audit entry execute in one Convex transaction.
- If venue payout has completed, refund execution requires an exact original payout ledger record and matching venue owner, gross, commission, payout rate, and payout amount. It recovers the venue's share of the approved individual refund at the original recorded payout rate and allocates the remainder to the platform share; the venue debit and player credit are atomic. Missing or inconsistent evidence, invalid allocations, or insufficient venue funds move the case to `financial_review` without money movement.
- Creator direct room payments have no inferred personal share. Cases can be opened by the confirmed room host, but direct multi-seat host payments have a zero attributed contribution and cannot enter the manual refund path.
- Optional image evidence is implemented with actual server-side byte-signature, size, MIME, and image-dimension validation. The client prechecks are convenience only. Private uploads are finalized via an owner-authorized action; invalid blobs are deleted. Only complainant and Super Admin projections issue signed image URLs. Video is rejected. No evidence is sent to AI or exposed to Zone Admin. A durable orphan-cleanup job and explicit retention/deletion policy are not implemented; bounded reservation counts cap abandoned uploads.
- The support deadline is `scheduledStartAt + durationMinutes + 48 hours`, with an exclusive closing boundary: intake is refused at the exact end+48h instant. Records without a verified duration are refused. Existing case history and additional information remain available after intake closes. Manual venue contact/response and attendance disagreement remain human investigation work. No attendance signal, automatic fee, automatic refund, or automatic no-show decision is added.
- `bookingSupportRefundedAmount` is additive and optional for historical booking intents. No historical values are changed, and no migration or retroactive refund is run.

## Financial attribution limits

`bookingIntents` identifies an individual participant contribution and capture reference. A creator's direct room payment is charged to the host under `matchroom_create:<roomId>` for `paymentReservedSlots × perPlayer`; the stored amount and payer identify the aggregate creator transaction, not which reserved seat was personally consumed by the host. Current voluntary-leave settlement refunds only a still-held booking intent. Captured intents are not individually refunded. Source lifecycle review found the apparent captured-and-voluntarily-leavable state unreachable through public flows: capture is scheduled at kickoff, and the leave lock begins 24 hours before kickoff; the captured-leave test manually invokes the internal capture mutation in advance and is synthetic. Do not apportion a multi-seat creator charge or add a fee/refund without a server-recorded per-person allocation. Whole-room cancellation can return the exact original creator payment only with its ledger evidence.

Existing venue payout records include the actual payout rate and share; post-payout individual recovery derives the venue share using that exact rate and requires sufficient venue funds. Where individual allocation or recovery cannot be evidenced without assumptions, the system records a financial review decision without refunding, debiting, cancelling the room, or claiming completion.

Broadcast venue counter-offers record the exact recipient captain IDs and each captain's response. Confirmation requires every recipient to accept; disagreement on selected schedule options remains pending for resolution, while rejection or expiry closes the offer and uses the existing failure settlement. Standard venue offers continue to require an authorized host/captain selection. The focused broadcast failure suite verifies one captain's acceptance leaves the offer pending until the other captain responds.

## Reconciliation notes

- Retain all previous booking lifecycle policy and post-payout recovery constraints.
- Keep existing founder acceptance, environment, privacy, QA, and documentation task statuses evidence-based; this record does not mark device acceptance or `QA-001` complete.
- Product disclosures, support windows, fees, and no-show/manual investigation behavior require matching user-facing policy and commercial/legal review before release.
- No migration, historical fee, automatic refund, external communication, deployment, or push is authorized by this implementation task.
