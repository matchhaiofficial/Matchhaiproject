# PayFast migration current state

## Authoritative current state -- December 10, 2026

At the start of this continuation, branch `feature/payfast-gateway-migration` was at `b250cc2ed10b758d87c8d88165d19921ed24ac11`, 204 commits ahead of the locally available tracking reference `db036d6be3769a0367901f7ce28b7a13df24d908`. No fetch or push was performed. The approved baseline and migration-document ancestry remain intact. Pre-existing modified and untracked QA, generated API, package/app and provider-material work was preserved; migration files were staged separately.

Implementation commit: `dc1e72f672e145ccf6541662156c82be6e4a778f`; the local branch is now 205 commits ahead of its available tracking reference. This commit and these docs are local; no push occurred.

### Current PayFast implementation state

- `src/features/payments/payfastHostedCheckout.ts` builds a safely escaped hosted form. `convex/payfastHostedToken.ts` contains a server-side token transport primitive with mocked tests. Neither is wired to a Convex action or app UI; no token/provider request was made.
- Internal-only `payments.createPayFastSandboxIntent` and `payments.beginPayFastSandboxAttempt` persist an owner/KYC-bound sandbox top-up quote and one idempotent PayFast attempt behind an isolated test/dev feature gate. Provider/environment are not client-selectable; the Basket ID/reference is server-derived. No public invocation, token, IPN, receipt, wallet write or booking fulfillment exists.
- Synthetic receipt/application and public status/history remain synthetic-only. Direct Easypaisa remains active for compatibility. Provider callback amount binding, method entitlements, written business-model approval, refunds/reconciliation and production contracts remain unresolved.
- Verification: PayFast preparation 8/8; adjacent payment intent foundation 131/131; lifecycle 41/41; token transport 16/16; hosted form 12/12; TypeScript passes. Initial fixture/contention failures and serial reruns are recorded in `07_TEST_INVENTORY.md`; no timeout was increased.

### Milestones and acceptance

All 212 requirement statuses remain unchanged: 135 `NOT_STARTED`, 64 `BLOCKED`, and 13 `VERIFIED`. M00 is `VERIFIED`; M01/M02/M03/M05/M06/M07/M08 are `IN_PROGRESS`; M04/M09 remain `BLOCKED`. PAY task counts and OPEN-010/OPEN-011 gates remain unchanged. No provider transaction, UAT, production configuration, deployment, push or customer activation occurred.
## Historical authoritative snapshot - December 6, 2026 (superseded)

This section supersedes the chronological snapshots below. Current checkout: branch `feature/payfast-gateway-migration`; HEAD `8021a3cbe9c732476d30d5fe7415f17361000ab8`; local tracking reference `origin/feature/payfast-gateway-migration`; 200 ahead / 0 behind at inspection. The local tracking reference was not refreshed from GitHub. No fetch, push, merge, deployment, or production operation was performed.

The working tree was already dirty. Modified tracked files: `.maestro/README.md`, `convex/_generated/api.d.ts`, `convex/devTeamSeed.ts`, `docs/PAGE_COVERAGE.md`, `package-lock.json`, `package.json`, and `src/services/convex/matchService.ts`. Untracked items: `docs/payfast-documentation/`, `docs/additional-provider-documents/`, and eleven `qa/mobile/stateful-flows/` YAML files. These changes are preserved. The provider files remain private/untracked and are not committed.

### Implementation

- `convex/payments.ts`, `convex/paymentModel.ts`, and `paymentReceipts` support a synthetic/mock top-up and recovery path only. Schema receipts require `provider: "mock"`, `environment: "synthetic"`; this is not PayFast evidence. No `convex/payfast*` adapter exists.
- Direct Easypaisa transport, callbacks, inquiry/reconciliation, legacy readers, and provider-funded domain compatibility remain in source. PAY-017 retirement is incomplete; preserve all balances, references, obligations, and old-client readers.
- Recent source work adds a PKR integer-paisa revenue event subledger, bounded exact-reference historical commission reconciliation, cumulative Booking Support refund allocation and venue recovery, audited preservation holds, case/history paging, and evidence lifecycle controls. See `FINANCIAL_INTEGRITY_CLOSEOUT_2026-12-05.md`, DEC-051â€“054, `convex/revenueAccounting.ts`, `convex/revenueReconciliation.ts`, `convex/bookingSupportEvidence.ts`, `convex/bookingSupportRetention.ts`, `convex/support.ts`, and `convex/admin.ts`.
- Confirmed unresolved defect: a storage object can be created before its ID is durably registered; no safe ownership correlation exists for global enumeration. Unknown-ID bytes are marked unresolved and cannot safely be deleted. Complete orphan recovery is not implemented.
- The dirty `src/services/convex/matchService.ts` change now surfaces an unsuccessful financial cancellation result instead of reporting success. It is uncommitted and has no manual acceptance evidence; preserve it and review the UI behavior separately.

### Verification and acceptance

The December 5 closeout records focused synthetic source tests and TypeScript/diff checks. No provider transaction, production data operation, persistent QA/production revenue reconciliation, cloud deployment, or release acceptance is claimed. No comprehensive physical-device test was run in this documentation reconciliation.

The current 212 requirement statuses are 135 `NOT_STARTED`, 64 `BLOCKED`, and 13 `VERIFIED`. Provider-blocked items are all 50 `METHOD-*` and 12 `UAT-*`; `AUTH-010` and `VER-009` are the other blocked items. Milestones: M00 `VERIFIED`; M01/M02/M03/M05/M06/M07/M08 `IN_PROGRESS`; M04/M09 `BLOCKED`. PAY task counts: 16 `IN_PROGRESS`, 9 `BLOCKED`, one `VERIFIED`, one `TESTING`, and one `NOT_STARTED`. No acceptance statuses changed.

The official PayFast public developer page now documents API v2.3 direct REST endpoints, inquiry and refund request references. It does not establish Matchhai Direct API entitlement, exact approved base URLs, complete signing test vectors, Raast RTP/Dynamic QR contracts, merchant method enablement, or written approval of Matchhai's financial model. Founder-reported December 5 portal status and complaint submissions are not independently verified here; complaint IDs and provider replies were not supplied.

The manual checklist contains 53 app cases and one safety gate; all results remain unchecked. It maps the 212 requirements and 80 prior founder manual cards according to its generator/closeout record. It was refreshed against HEAD 8021a3c; the dirty matchService behavior remains outside manual acceptance. Word companion regenerated.

### Backup and release restrictions

The documented `%LOCALAPPDATA%\Matchhai-QA-Tools\backups` directory contains two `.env.local` snapshots only, not an independent source backup. No encrypted source backup was found or created. Founder action: authorize an independent destination and encrypted mechanism covering full Git history, all local commits, source, uncommitted and relevant untracked files, documentation, recovery steps, and only separately authorized QA state. Protect secrets and database contents separately.

This migration is not production-ready. Do not change production configuration, run migrations/resets/builds, enable PayFast, remove Easypaisa, execute external payments, deploy, or push. Require every gate in `11_ROLLOUT_AND_ROLLBACK.md` and separate founder production authorization.

## Historical checkpoint log (not current state)
## Local-first founder QA setup (2026-11-28)

Created an isolated anonymous Convex local deployment for branch `feature/payfast-gateway-migration` at source checkpoint `7db55ee87f2de0a0d73a710b464f7b43a9cec8d9` (51 commits ahead at setup); QA changes are being committed locally. Local backend/site and Expo Metro use `192.168.1.5` ports 3210/3211/8081. Seven linked accounts are available. Player 01/02 and Zone Admin 01/02 have `synthetic_local_qa` markers and no Didit identity rows; Super Admin 01/02 have expected roles and no KYC state; Player 03 is a separate unverified player with `not_started`, zero wallet balance and no Didit row. Current observed Player 01/02 balances are PKR 19,398 and PKR 9,398. The KYC fixture actions changed no wallet fields. No real provider credentials, provider calls, production data, deployment or push were used. Payment reconciliation cron and external push delivery are disabled; global KYC bypass flags remain off.

All founder acceptance cases remain unexecuted and canonical statuses in `07_TEST_INVENTORY.md` are unchanged. The supplied screenshots confirm a physical phone reached the app; a prior Metro log reported Expo Go SDK 58 against app SDK 54, so confirm SDK compatibility on the next reload. The production Firebase native config in `app.json` is not changed or evaluated by the local Expo Go path; any future custom native build needs a separate local-safe Firebase decision. See [`FOUNDER_ACCEPTANCE_TESTING_GUIDE.md`](FOUNDER_ACCEPTANCE_TESTING_GUIDE.md), [`FOUNDER_TEST_EXECUTION_TRACKER.md`](FOUNDER_TEST_EXECUTION_TRACKER.md), and [`FOUNDER_DEFECT_REGISTER.md`](FOUNDER_DEFECT_REGISTER.md) for exact remaining gates. Passwords are stored only in the ACL-restricted private handover file, never in repository documentation.

### Founder QA defect cycle 01 (2026-11-28)

Corrections were made for shared typography, Booking Status presentation, the approved matchmaking eligibility rule, local synthetic KYC preparation, and bounded matchroom availability discovery. QA-002 offers selectable nearby slots at the selected venue and same-time alternatives from the loaded active venue list, subject to bounded server search; device retest is pending. Wallet source was inspected and an empty-ID render guard added; Wallet/payment UI checks passed, but the precise runtime source shown in screenshot 1 has not been reproduced. Player 03 is now a separate zero-balance unverified fixture. Matchmaking boundaries passed 3/3; critical journey and seat/approval Convex regressions passed 40/40; Wallet/payment UI passed 22/22. Final focused checks passed: typecheck, 54 unit suites (312 tests), 14 UI suites (61 tests), and three Convex suites (75 tests), including availability discovery (2 tests). Screenshots show the phone reached and explored app flows, but no canonical founder acceptance is claimed; confirm Expo Go/app SDK compatibility (prior Metro reported 58/54). QA-001 remains open. No provider transaction, cloud deployment, or push is claimed.

### Cloud usage review and future QA protections

Source review found no remaining unbounded scan in the named maintenance paths: `matchrooms.runLifecycleSweep` uses its status/due-time index, caps each run at 50 records, and is scheduled every 30 minutes; zone pilot, booking-expiry, and team-challenge jobs are also indexed and batch bounded. Easypaisa stale-transaction selection is indexed and bounded; `easypaisa.reconcileStalePayments` can initiate provider inquiries and is separately gated. Its cron and Easypaisa are disabled locally. The index-length incompatibility encountered during local schema deployment was fixed without changing indexed fields or ordering. Current source alone does not explain the reported staging I/O total or execution count; investigate cloud function logs and measured rows/bytes before resuming that paused deployment.

For any future cloud QA, keep it isolated from production, baseline per-function invocation count and database bytes, alert before budget exhaustion, and inspect indexed rows returned per lifecycle invocation. Tune schedules from measured due-work/backlog while retaining required lifecycle behavior and bounded batches. Do not resume the paused staging deployment as part of this local setup.

### Expo Go local QA compatibility (2026-11-28)

The project remains on Expo SDK 54 / React Native 0.81.5. Expo Go compatibility changes are local-mode-only: Firebase messaging is never evaluated in local mode or Expo Go; push registration is skipped; PostHog is lazy-loaded only when configured outside local QA; Sentry stays logger-only in local mode. Notification code now imports the public `expo-notifications` API. Local notifications remain usable; Android remote push is not available in Expo Go from SDK 53 onward. Production app config, Firebase native plugins, and production analytics behavior remain intact. Expo Go on the Android phone must match SDK 54.

Ordinary local screens and authenticated/backend workflows can be manually exercised. Native push, app-specific provider deep links/callbacks, and other custom native behavior still require a custom development build; they are outside this phase. Metro's direct LAN URL is `exp://192.168.1.5:8081`, with local backend/auth at ports 3210/3211. Founder screenshots show a connected phone session and exploratory app use; the prior SDK 58/54 mismatch still needs confirmation after reload. No canonical acceptance test is claimed.

## Phase 06B checkpoint (2026-11-28)

Verified workspace `D:\matchhai_payfast`, branch `feature/payfast-gateway-migration`, HEAD `aafe3ecbb73c28dfc8d03cd62f10f714572f756c`, upstream `db036d6be3769a0367901f7ce28b7a13df24d908`, 47 commits ahead at review start. Existing untracked `docs/payfast-documentation/` was preserved. PAY-016 source review found bounded, role-protected legacy Easypaisa history/detail, reconciliation flags and safe wallet/booking links. Added a read-only navigation action from an already-linked matchroom to its existing Super Admin detail route. Synthetic intent/receipt/event records remain separate; no approved real-evidence projection is established for them, refunds, or settlement. TypeScript passes; UI/device manual acceptance remains pending. PAY-016 remains IN_PROGRESS; M06 is not verified. See [Phase 06B report](PHASE_06B_COMPLETION_REPORT.md) and consolidated [implementation handover](12_IMPLEMENTATION_HANDOVER.md).

## Phase 06 checkpoint (2026-11-28)

Starting HEAD `457d4b645e1739537d3e99c21768a13f50806e72`; remote `db036d6be3769a0367901f7ce28b7a13df24d908`; 46 local commits ahead. The Zone Admin wallet now labels withdrawal approval as an internal decision and explicitly says bank-transfer evidence is not shown. Existing earnings, withdrawal reservation, and decision behavior are unchanged. PAY-014/015/016 and M06 remain IN_PROGRESS; provider, policy, and founder acceptance gates remain open. TypeScript passed; focused zone/withdrawal checks passed after three transient timeouts passed on isolated rerun (72 tests total). See [Phase 06 report](PHASE_06_COMPLETION_REPORT.md).

## Phase 05 checkpoint (2026-11-27)

Starting HEAD `ca7c2c5243861cd68ef395819b31e6b4fe8d4abb`; remote `db036d6be3769a0367901f7ce28b7a13df24d908`; 45 local commits ahead at start. M05 source review found existing wallet-funded seat/host-create, team-side holds, authorized walk-ins, venue earnings and withdrawal workflows. Provider-funded domain finalizers still consume legacy Easypaisa evidence; the shared synthetic receipt lifecycle supports wallet top-up only. No safe domain-purpose/receipt change was justified while M01/M02 acceptance gates remain open. PAY-010/011/015 and M05 remain IN_PROGRESS; verified acceptance remains open. TypeScript passed and nine focused Convex files passed 154/154 tests at the starting HEAD. No application source changed. See [Phase 05 report](PHASE_05_COMPLETION_REPORT.md).

## Phase 03 checkpoint (2026-11-27)

Local source checkpoint: `793dd23936399b44c7d3c4822a7d81ed449ef388`; remote: `db036d6be3769a0367901f7ce28b7a13df24d908`; 44 local commits ahead at start. Phase 03 reviewed seven supplied PayFast files, found no safe M01/M02/M03 source gap, and made documentation-only changes. PayFast's supplied guide is a hosted checkout reference; initial methods are commercially discussed and sandbox onboarding exists, but native method API contracts and entitlements remain incomplete. The separate direct Easypaisa callback dependency remains unresolved. M00 VERIFIED; M01/M02/M03/M05/M06/M07/M08 IN_PROGRESS; M04/M09 BLOCKED. No provider transaction, connected configuration, native build, deployment, push, or test run occurred. See [provider review](PROVIDER_DOCUMENTATION_REVIEW.md) and [Phase 03 report](PHASE_03_COMPLETION_REPORT.md).

## Phase 02 implementation checkpoint (2026-11-27)

Phase 02 reviewed the live M02 source at `a1e767d65cbe269cdae91bb703367d03d12d033e` on `feature/payfast-gateway-migration` (remote `db036d6be3769a0367901f7ce28b7a13df24d908`, 42 local commits ahead at review start). The permitted independent synthetic/core implementation is present; no source changes were justified. See [Phase 02 completion report](PHASE_02_COMPLETION_REPORT.md) for per-task evidence and boundaries. A pre-existing untracked `docs/payments.zip` was preserved.

M02 remains IN_PROGRESS and verified acceptance remains NOT VERIFIED. PAY-003/004/006/008/019 are still IN_PROGRESS because provider-neutral adapter acceptance, historical/deployed compatibility, configured-environment acceptance and usage measurement are incomplete. PAY-008 records existing synthetic receipt/application implementation; official provider ingress and verification remain blocked by missing contracts. M01 remains IN_PROGRESS: the legacy Easypaisa URL callback lookup ordering/acknowledgment dependency remains unresolved. Do not mark M01 complete or enable/release dependent functionality.

**At the Phase 01 checkpoint (2026-11-27, Asia/Karachi):** workspace `D:\matchhai_payfast`, branch `feature/payfast-gateway-migration`. The Phase 01 report recorded its then-current application HEAD and clean working tree; Phase 02's verified checkpoint above supersedes those values. The remote remains `db036d6be3769a0367901f7ce28b7a13df24d908`. Phase 01 added two documentation-only commits and ended 42 commits ahead.

Phase 00 implementation and DEC-043 remain preserved. Phase 01 reconciled the test inventory: 162 general scenarios plus 50 payment-method cases equals all 212 original acceptance requirements; none were removed. The prior 129-row note was stale. PAY-005 and PAY-018 remain IN_PROGRESS because the optional legacy IPN URL lookup still performs an allowlisted fetch before transaction lookup and the shared inquiry claim; moving that fetch safely depends on legacy reference-field/acknowledgment compatibility evidence that is not available. No source fix or provider contract was invented. See [Phase 01 report](PHASE_01_COMPLETION_REPORT.md).

M00 is VERIFIED. M01, M02, M03, M05, M06, M07 and M08 remain IN_PROGRESS; M04 and M09 remain BLOCKED. No provider transaction, native build, connected configuration/deployment, production operation or push occurred. Easypaisa compatibility, historical records, balances and obligations remain in place. Synthetic evidence is not provider acceptance.

### Founder QA defect cycle 02 (2026-11-29)

Started from local HEAD `608a394e61942e50b4e886c4ab794652dbef955b`, with pre-existing unrelated payment, Expo/runtime and package changes preserved. QA-007 enriches actual booking-request notifications with available request metadata, presents “New Booking Request”/“Review Request,” and retains request-specific Requests routing; the separate `zone.matchroom_full` “Matchroom is ready” event remains distinct. QA-010 reports an individual accepted response as pending with accepted/required progress; aggregate acceptance and booking safeguards remain server-authoritative. TypeScript passed. QA-008, QA-009 and QA-011 were not implemented in this pass. All cycle 02 defects remain pending founder retest; no payment acceptance status changed. Metro, local Convex, and auth/site ports responded to TCP readiness probes; Expo/app compatibility and user sign-in were not verified.

### Founder QA Cycle 02 residual implementation (2026-11-29)

Continued from local checkpoint `30834b1ca532f162929528527bd725c10e8f2776`. Implemented state-aware Zone Admin booking notification routing, scrollable tabs, shared venue-local 12-hour presentation in inspected surfaces, structured counter-offer selection, and visual availability evaluation controls. QA-010 aggregate backend semantics remain intact. Focused schedule and response tests are being rerun with the final source; do not count this as founder acceptance. Peripheral local date/time formatters and broader evaluated-date exploration remain limited. Ports 8081/3210/3211 accepted TCP probes only. Existing local accounts/database/fixtures and pre-existing payment/runtime changes were preserved; canonical payment acceptance requirements were untouched.

Verification correction (2026-11-29): final `npm run typecheck` passed and focused Jest passed 3 suites / 13 tests. Founder phone retest remains pending; no UI/device acceptance is claimed.
