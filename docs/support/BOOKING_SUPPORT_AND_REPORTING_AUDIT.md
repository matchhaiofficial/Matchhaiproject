# Unified reporting and Booking Support audit

Updated 2026-12-04 on `feature/payfast-gateway-migration`.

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

| ID | Status | Evidence / remaining acceptance |
|---|---|---|
| `PRIV-001-A` | Partial | Case intake and detail queries enforce the complainant. Super Admin can view case records. Private attachment authorization and evidence storage are not implemented; no Zone Admin access route was added. |
| `PRIV-001-B` | Partial | Case data is excluded from AI support context and generic ticket replies/resolution cannot mutate a case. Evidence retention, private media rendering, and end-to-end enumeration/access checks remain. |
| `PRIV-001-C` | Partial | Server derives booking participant, room, dates and contribution. Host direct multi-seat payment yields no inferred personal refund amount. |
| `PRIV-001-D` | Partial | Public case timeline is owner-only; internal venue responses and notes are Super Admin-only. UI/admin permission acceptance remains. |
| `PRIV-001-E` | Partial | No automated attendance inference, refund on report, or cross-user financial projection. Full evidence privacy acceptance remains pending. |
| `ENV-003` | Pending | No physical device or production-like environment acceptance is claimed. Recheck the disposable-device and environment inventory before any stateful/manual run. |
| `QA-001` | Pending | No founder acceptance sign-off is claimed. Targeted source tests do not complete founder acceptance. |
| `QA-013` | Partial | Added deterministic host-last-side and no-successor tests; case intake/refund targeted tests are being added. Manual no-show investigation and payout-recovery acceptance remain. |
| `DOC-001` | Partial | This comparison and impact record is added. User-facing Terms, Privacy, refund/no-show policy, and commercial/legal wording still need product-owner review before release. |

## Explicit implementation limits

- Booking Support cases, server-derived contribution snapshots, private public/internal timeline entries, owner case history/additional information, Super Admin investigation actions, and pre-payout partial/full refunds for individually captured booking intents are implemented.
- A manual refund requires a positive PKR amount, the complainant's exact captured booking intent, wallet refund remainder validation, and an unpaid venue payout. Approval and execution are separate, idempotent Super Admin operations. The wallet refund, booking intent adjustment, future venue gross adjustment, case state, and audit entry execute in one Convex transaction.
- If venue payout has completed, refund execution requires an exact original payout ledger record and matching venue owner, gross, commission, payout rate, and payout amount. It recovers the venue's share of the approved individual refund at the original recorded payout rate and allocates the remainder to the platform share; the venue debit and player credit are atomic. Missing or inconsistent evidence, invalid allocations, or insufficient venue funds move the case to `financial_review` without money movement.
- Creator direct room payments have no inferred personal share. Cases can be opened by the confirmed room host, but direct multi-seat host payments have a zero attributed contribution and cannot enter the manual refund path.
- Optional image evidence, bounded upload validation, private file access, and orphan cleanup are not implemented. The intake currently accepts text only; do not present attachment upload as supported.
- The support deadline uses `scheduledStartAt + durationMinutes + 48 hours`; records without a verified duration are refused. Manual venue contact/response and attendance disagreement remain human investigation work. No attendance signal, automatic fee, automatic refund, or automatic no-show decision is added.
- `bookingSupportRefundedAmount` is additive and optional for historical booking intents. No historical values are changed, and no migration or retroactive refund is run.

## Financial attribution limits

`bookingIntents` identifies an individual participant contribution and capture reference. A creator's direct room payment can cover multiple reserved slots; the host identity alone does not establish the host's personal share. Existing venue payout records include the actual payout rate and share; post-payout individual recovery derives the venue share using that exact rate and requires sufficient venue funds. Where individual allocation or recovery cannot be evidenced without assumptions, the system records a financial review decision without refunding, debiting, cancelling the room, or claiming completion.

## Reconciliation notes

- Retain all previous booking lifecycle policy and post-payout recovery constraints.
- Keep existing founder acceptance, environment, privacy, QA, and documentation task statuses evidence-based; this record does not mark device acceptance or `QA-001` complete.
- Product disclosures, support windows, fees, and no-show/manual investigation behavior require matching user-facing policy and commercial/legal review before release.
- No migration, historical fee, automatic refund, external communication, deployment, or push is authorized by this implementation task.
