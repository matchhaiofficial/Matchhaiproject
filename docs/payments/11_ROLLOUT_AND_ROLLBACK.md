# Production readiness, rollout and rollback

## Current release gate status — December 6, 2026

Matchhai is already live. The PayFast work is a controlled migration of the existing application and retained financial data, not a clean launch. This checkout has no PayFast source adapter, no provider transaction, no connected deployment verification, and no production authorization. The following gates remain open:

| Gate | Current status | Evidence required to close |
| --- | --- | --- |
| Complete source-supported provider contracts | BLOCKED | Versioned method-specific API contract, request/response schemas, status semantics and authorized environment URLs. |
| Merchant-specific Direct API/Raast entitlement | BLOCKED | Written Matchhai account enablement and key/sandbox scope confirmation for each method. |
| Matchhai financial-model approval | BLOCKED | Written approval for internal wallet top-ups, gaming services, commission, internal refunds and Matchhai-managed venue settlements. |
| Secure environment configuration | NOT_STARTED | Approved secret handling/configuration and environment isolation evidence; no values in docs/client. |
| Provider authenticity and financial binding | NOT_STARTED | Official signature vectors, callback/inquiry rules and proof binding merchant, environment, intent/order, amount, currency, provider transaction ID and final state. |
| Financial application integration | NOT_STARTED | Source implementation and regression evidence for exactly-once receipt application and domain fulfillment. Current payment receipt is synthetic-only. |
| Automated regression | IN_PROGRESS | Focused December 5 synthetic suites are recorded; full required regression and current-source acceptance remain. |
| Authorized sandbox transactions | BLOCKED | Complete contracts/entitlements, approved cases/Test Order ID and explicit transaction authorization. |
| Refund/reversal verification | BLOCKED | Per-method external refund/reversal eligibility, limits, idempotency/status evidence and authorized sandbox verification. |
| Provider reconciliation/settlement | BLOCKED | Official statement/report fields, fee/tax/refund rules and independently matched sandbox records. |
| Android manual acceptance | NOT_STARTED | Approved current disposable environment, physical-device test records and founder acceptance. |
| Native iOS acceptance | NOT_STARTED | Applicable custom native build and documented device acceptance, separately authorized. |
| Security/specialist acceptance | NOT_STARTED | Independent review of current financial boundaries and callback/authenticity path. |
| Legal/commercial review | BLOCKED | Complete current terms and review of payment, cancellation/refund, support, no-show and retention disclosures. |
| Existing data/client compatibility | NOT_STARTED | Authorized deployed schema, historical record and supported-client compatibility evidence; no rewrite/reset. |
| Easypaisa obligation drain | NOT_STARTED | Verified inventory and resolution/compatibility for attempts, refunds, disputes, late callbacks and old clients. |
| Independent encrypted backup | BLOCKED | Authorized independent destination, encrypted full-source/history/uncommitted/untracked backup and verified recovery. Current documented folder is not a source backup. |
| Migration/rollback rehearsal | NOT_STARTED | Additive live-data-compatible rehearsal, old/new client checks, in-flight payment recovery and no-duplicate financial reconciliation. |
| Founder release authorization | NOT_STARTED | Explicit approval after all evidence gates; production activation remains separate. |

No gate is closed by a public marketing claim, source-level test alone, provider account Active status, or documentation. Do not execute production commands or enable/retire a payment provider from this document alone.

Venue liability visibility (DEC-040): retain matchrooms.by_zoneOwnerUid_status_resultVerificationStatus_venuePayoutStatus and original owner/status index for compatible callers. Verify actual index creation and historical absent/pending/paid markers under separate deployment authority. More than200 resolved unpaid candidates now requires full review instead of silently understating pending amounts; provide operational review before acceptance. Do not remove liabilities, rewrite markers or weaken payout/clearing policy to clear this gate. Lifetime ledger/branch-history reads remain open. No connected operation performed.


Complete-history compatibility (DEC-039): retain walletTransactions.by_userId_and_reference and paymentTransactions.by_userId_and_provider_and_orderRefNum, original history indexes/endpoints and existing ledger/payment rows. New clients use listCompleteHistoryPage and its versioned owner/filter cursor; never feed these cursors to legacy offset paging. Verify actual indexes, deployed byte/read usage, old/new clients and device pagination under separate authorization. No connected deployment/codegen, data rewrite or financial reset performed.


Captain refund recovery (DEC-038): retain by_captainAUid_status_teamAPaymentStatus and additive hasMore compatibility. New clients expose explicit remaining checks; old clients preserve arguments/results and progress on another focus/retry because completed markers leave the paid queue. Verify actual index creation, client versions and historical rows under separate deployment authorization. Each command remains atomic; invalid evidence requires review, without skipping or erasing liabilities. Source row bounds do not prove total bytes/billing limits. No actual operation performed.

Creation retry index (DEC-037): retain bookingIntents.by_creator_room_payment_status_createdAt with the earlier scope indexes on rollback. Verify actual creation and historical compatibility under separate deployment authorization; no connected codegen/index push performed. Nonfinite selected timestamp requires review without rewriting old history. Source-bounded document counts are not deployed byte/billing measurements.

Join-request scope indexes (DEC-036): retain new notifications room/type/fromUid/status and room/type/fromUid/data.requesterUid/status indexes on rollback. Verify actual compatible index creation/legacy rows under separately authorized deployment; no connected push performed. Overflow refuses work for review without committing partial approvals/holds. New recipient binding enforces the existing all-captain rule; do not roll it back to an any-captain proxy decision.

Synthetic native configuration (DEC-035): example flags remain zero and MATCHHAI_PAYMENT_MOCK_SCENARIO empty. Only an explicitly isolated synthetic dev binding may later configure an enumerated scenario under separate connected-operation authorization. Never enable against historical/live financial data. Scenario selects new mock attempts server-side; existing attempts preserve stored scenario after config removal/change. Disabling synthetic flags also blocks scheduled mock application until reenabled; pending receipts remain retained/readable and require explicit recovery. Native status/history remain available after disable. Do not roll back to schemas/readers that reject mock records or drop receipt/ledger/event evidence; no actual configuration/deployment/build is performed here.

Synthetic reset definition refinement (DEC-030): new event/intent tables participate in bounded cleanup and old unbounded reset refuses payment-bearing datasets. Financial deletion failure stops development cleanup; synthetic quote/attempt writes are disabled whenever reset opt-in is active. These definitions do not authorize a reset. Before a separately authorized isolated reset, verify exact synthetic binding, disable all relevant writers and drain scheduled/in-flight work; multibatch actions cannot roll back previously committed batches. Preserve actual financial data and current production history. No connected operation performed.

Milestone 08 establishes readiness and final legacy retirement; **Milestone 09 requires separate production authorization**. No production action is authorized by these documents. [Retirement obligations](09_EASYPAISA_RETIREMENT.md) constrain every rollout/rollback. [Decision log](08_DECISION_LOG.md) controls policy exceptions.

## Production release blockers

Attempt compatibility (DEC-028): preserve widened provider/optional-field schema and three provider-scoped indexes on rollback; an old required-hosted-field schema rejects native mock rows. Verify real legacy rows and actual index creation under a separately authorized deployment before enabling this code. No new mock writer or receipt/application API exists yet. Future mock insertion must atomically enforce global order-reference uniqueness, strict synthetic binding and new-obligation retention; mock receipts must never enter live gateway processing. No fake hosted fields or historical verification backfill is permitted.

Synthetic intent foundation (DEC-027) is not enabled by this change: both example flags default zero; creation additionally requires known development `MATCHHAI_ENV` and `dev:` deployment. No actual configuration changed. Preserve new `paymentIntents/paymentEvents` and their schema/indexes on rollback. Safe owned quote reads can continue after disable. No receipt/application/attempt or bank success is available yet; extend retention/account-deletion/new-obligation safeguards and verify real component/deployment codegen before future mock finances. Offline API declaration generation does not establish connected deployment compatibility.

Legacy optional IPN URL lookup (DEC-026): confirm authorized hostname/path, no-redirect/default-HTTPS-port compatibility and response sizes against complete official legacy contracts before rollout. Current local 64 KiB decoded-byte budget is a defensive resource bound, not provider documentation. Failed statuses no longer read provider bodies; callback acknowledgement/retry compatibility remains unverified. Pre-lookup URL request amplification and callback authenticity are still release blockers. Do not treat local mocked tests as provider acceptance.

Seat payment notification cleanup adds `notifications.by_toUid_and_data_intentId_and_type_and_status`. Historical writer IDs and index behavior require compatible deployment verification before enabling this code; no connected schema push was run. Preserve expanded index/schema on rollback; actual total read bytes/billing and separate room join-request scan remain unresolved SF-11 gates.

Administrative withdrawal compatibility (DEC-024): verify actual historical writers and deployed pending rows before rollout. Existing source interprets missing `fundsReservedAt` as unreserved; local compatibility preserves this behavior but cannot prove an unknown historical writer never deducted funds. Contradictory reservation timestamp/status, malformed money/currency and orphan owners stop for review. Do not backfill a reservation marker from assumptions or treat internal approval/completion as bank-transfer confirmation. No connected inventory or backfill has been run.

1. Written merchant operational approval and explicit direct-method entitlements, not commercial disclosure alone.
2. Complete official versioned contract, approved endpoints/auth/signing and authoritative financial verification.
3. P0 security findings fixed and behaviorally verified; no unresolved financial integrity regressions.
4. Selected-method sandbox/UAT/native/concurrency evidence, provider acceptance and pending-test review.
5. Existing published Android/iOS and backend compatibility inventory; old public calls have safe retained behavior.
6. New optional schema/index migrations verified against historical rows; unchanged balances/records and no fake verification backfill.
7. Outstanding Easypaisa payments/refunds/disputes/late callbacks resolved or explicitly serviced; final retirement gates met before removal.
8. Refund/dispute/reconciliation operators and evidence handling, including spent/allocated-fund recovery decisions.
9. Signed commercial settlement/fee/tax terms and working-capital assessment; no unapproved payout/surcharge changes.
10. Provider/legal/store classification of physical services versus digital/entry-fee/prize/wallet categories and website coordination.
11. Environment-bound callbacks and credential rotation/incident procedure; no QA-to-live confusion.
12. Usage baseline, alert thresholds, kill switches, rollback rehearsal and owner sign-off.
13. Explicit founder approval for production configuration, deployment and restricted real-money smoke cases.

Missing method-specific documentation blocks that method, not safe core work. Failed integrity tests block progression that depends on the broken invariant. Exclusions cannot silently waive P0 financial/security gates.

## Compatibility and deployment order

1. Recheck branch, reviewed SHA, clean tree and approved diff. Inventory actual deployed backend/app versions and financial obligations through separately authorized safe operations; do not assume source HEAD equals production.
2. Approved backup/snapshot and recovery rehearsal with preserved IDs; no destructive import/reset. Capture schema/config versions and safe financial totals.
3. Deploy additive schema/indexes and dual-format readers with PayFast disabled; legacy callers still work safely.
4. Deploy financial enforcement fixes and independent legacy initiation/reconciliation controls. Verify accepted financial work is not cut off by a global disabled flag.
5. Run approved bounded/resumable backfills, audit counts/amounts/links; leave unknown evidence unknown. No required-field tightening before compatibility proof.
6. Deploy neutral service/approved adapters, disabled. Register official callback URLs/allowlisting and securely configure production secrets under separate authorization.
7. Release compatible Android/iOS clients in approved sequence; preserve auth sessions, identifiers/signing/EAS ownership. No Android-only assumption.
8. Confirm merchant/method/provider UAT acceptance and release decision. Unsupported methods remain hidden and unavailable server-side.
9. Execute separately approved restricted production smoke cases, with explicit amount/account/operator/recovery/evidence scope. No general live testing permission is inferred.
10. Activate one approved method/cohort behind server control. Reconcile each early receipt, internal application and bank settlement before expansion.
11. Monitor errors/latency/mismatches, financial deltas, scheduler/backlog, request rate and resource use; expand only on reviewed evidence.
12. Complete final Easypaisa removal only at Milestone 08 acceptance boundary, preserving historical readers/obligations. If obligations remain, report retirement BLOCKED rather than claim complete.

Milestone 08 may prepare the above sequence and verify isolated rehearsals; production commands belong exclusively to separately authorized Milestone 09. Any required production compatibility preparation before final retirement is a restricted release action requiring authorization, not a reason to bypass milestone gates. Keep readiness and actual activation evidence separate.

## Activation controls

Global PayFast initiation, environment/merchant configuration version and per-method capability controls are server-authoritative. Mock transport can never be production-enabled or selected by client input. An unavailable method fails safely before provider initiation and does not automatically redirect to hosted checkout or old Easypaisa. Existing wallet remains available where its domain eligibility allows.

Old clients must not receive incompatible mandatory fields or newly mixed responses they cannot render safely. Legacy status/history endpoints project safe compatible data, scoped to proper provider/owner. If old external-pay flow is retired, show a safe unavailable/update-required response; do not translate the call into another gateway silently.

## Rollback classes and triggers

| Class | Action |
| --- | --- |
| A | Revert compatible UI/additive code; retain financial records |
| B | Disable new behavior; keep expanded schema/readers and evidence |
| C | Stop new provider initiation; continue callbacks/inquiry/refund/reconciliation obligations |
| D | Correct finances through separately authorized audited compensating operations; never delete/reverse valid history by code rollback |

Immediate stop-initiation triggers: duplicate application, wrong amount/currency/merchant/environment, unexplained balance change, unauthorized financial mutation, secret exposure, unbounded provider calls/jobs or verification incompatibility. Isolate one method only if control separation is proven; otherwise stop PayFast initiation globally.

Circuit breaker also limits provider-outage amplification. It must not destroy already accepted requests or receipts. Existing legacy reconciliation flags remain separate.

## Rollback procedure

Local legacy hardening compatibility gate (not deployed): validate `EASYPAISA_REQUEST_TIMEOUT_MS` as an integer 1..120000 before any authorized release; default remains25000. The same value controls Node transport and inquiry lease. Four optional payment fields (`inquiryClaimGeneration`, `inquiryClaimExpiresAt`, `nextInquiryAt`, `reconcileScheduledAt`) support shared backpressure and one future recovery job; old records without them remain readable. Rollback must accept these fields and expected-due scheduled arguments, preserve paid evidence and maintain pending obligations. Do not deploy the original unauthenticated refresh or duplicate inquiry behavior as a recovery shortcut. Actual provider URL callback contracts, entitlement and deployed-client checks remain prerequisites.

1. Preserve safe incident evidence and select the smallest trustworthy initiation kill switch.
2. Keep receipt intake, existing accepted-attempt recovery and refund/dispute operations active where safe.
3. Record impacted intents/attempts/receipts by immutable references; no blind resend after timeout.
4. Roll back client/adapter only to a revision able to read all already-written formats. Never restore a restrictive old schema over new rows.
5. Reconcile independently verified funds and domain outcomes before compensating actions. No automatic duplicate refund or deletion of valid deposit.
6. Do not automatically reactivate direct Easypaisa. Reintroduction, if ever needed, is a separate approved operational decision with credentials/compatibility review.
7. Fix/test/review in isolation; reopen only after integrity gates and authorized release decision.

## Monitoring and incident response

On-call responsibilities must be assigned before release: fintech owner handles receipt/ledger discrepancy; DevOps handles endpoint/credential/usage incident; operations handles provider/bank evidence and customer support; founder approves policy/financial exceptions. Alert immediately on duplicate receipt application, mismatch, unauthorized command or environment confusion. Backlog/expiry thresholds follow signed provider policy; cost tripwires follow measured baseline and traffic forecast. Do not invent provider SLA.

Credential compromise: disable affected initiation, restrict exposure, rotate through approved server configuration, preserve needed old callback verification/obligations, assess affected receipts and notify provider as applicable. Never publish secret values in incident evidence.

Rollback rehearsal uses synthetic data/isolated environments and demonstrates old/new readers, in-flight receipt recovery, no duplicate credit/refund, schema compatibility, job termination and historical retention. Application rollback is not financial recovery.

DEC-043 compatibility: deploy the additive page endpoint before its native caller only under separate release authorization; retain the old numeric branch endpoint and owner/createdAt index. Measure complete source/identity/join reads and test split/empty branch pages on devices. Source limits do not prove deployed billing bounds. No deployment or index operation was performed.
