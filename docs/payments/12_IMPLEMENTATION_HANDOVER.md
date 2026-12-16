# Standalone implementation handover

## 10 December 2026 — server-owned PayFast intent/attempt preparation

Source and canonical payment-state changes are committed locally as `dc1e72f672e145ccf6541662156c82be6e4a778f` on `feature/payfast-gateway-migration`; the branch is now 205 commits ahead of the locally available tracking ref. The implementation and its evidence are local only; nothing was pushed.

Widened the existing intent and transaction provider/environment validators additively and added an owner/environment/createdAt index for intent history. Added internal-only `payments.createPayFastSandboxIntent` and `payments.beginPayFastSandboxAttempt`. They require authenticated identity, verified KYC and `PAYFAST_HOSTED_CHECKOUT_ENABLED=1`, `PAYFAST_ENV=sandbox`, a local/test runtime and a `dev:` or isolated QA deployment. Intent/request identity binds provider, environment, purpose, PKR and integer minor units. Attempt creation reuses one deterministic alphanumeric `PF<ConvexId>` reference and checks both intent and global reference indexes transactionally. Synthetic public status/attempt/history behavior remains restricted to synthetic records; the new attempt carries no token or receipt.

Tests: 8 new PayFast preparation cases, 131 existing payment-intent foundation cases and 41 lifecycle cases pass when run serially; TypeScript passes. An initial parallel run had two fixture errors and two timeout failures in legacy tests under contention; fixture flags were corrected, the affected existing suites passed serially at their original timeouts, and no test timeout changed. See `07_TEST_INVENTORY.md` for the exact run results.

This is not a public API or a provider checkout. No action calls the token transport, and no provider request, UAT, callback/IPN, financial application, UI, booking integration, deployment or production configuration occurred. The expanded schema is additive and no connected deployment or persistent provider data exists from this work. Rollback may remove the internal mutations and preparation-only environment values; retain the additive provider/environment validators and index if any deployment or rows ever use them, following the architecture rollback rule. All 212 acceptance rows and milestone/task statuses remain unchanged.

## 10 December 2026 — server-side token transport preparation

Added `convex/payfastHostedToken.ts` as a server-only protocol primitive for Hosted Checkout token generation. It requires an explicit sandbox/production environment and server-supplied merchant configuration, derives the decimal PKR amount from integer minor units, form-encodes the documented token request, sets a nonempty User-Agent, rejects redirects, bounds response bytes, parses only the documented uppercase `ACCESS_TOKEN` field, and suppresses provider response details in errors. Added `__tests__/unit/payfastHostedToken.test.ts`; 16 tests pass with mocked fetch, and `npm run typecheck` passes. The first typecheck caught a Jest mock type mismatch that was corrected before the passing rerun. No provider request or token was obtained.

This is not yet a Convex action or an integrated payment flow. It has no caller, intent/attempt persistence, request idempotency, frontend/WebView, IPN route, or financial application. Before wiring it, add an environment-aware server-owned payment intent/attempt transition and ensure every request obtains amount and basket identity from that persisted record; do not expose merchant configuration or tokens as client authority. The sanitized user-owned PHP sample under `docs/additional-provider-documents/` corroborates the documented sandbox endpoint and response field; it was not copied or staged. No UAT, deployment, production configuration, or app activation occurred. Rollback is removing the isolated token module and its unit test; no data/configuration rollback is needed.

## 10 December 2026 — offline form builder slice

Added `src/features/payments/payfastHostedCheckout.ts`, a pure local form builder for the documented Hosted Checkout UAT/production URLs. It requires an explicit environment, validates positive PKR strings using integer minor-unit arithmetic, accepts only HTTPS callbacks on the configured origin, escapes all dynamic HTML attributes, emits only the documented core form fields plus optional customer mobile/email, and does not accept a secured key. Added `__tests__/unit/payfastHostedCheckout.test.ts` (12/12 passed) and ran `npm run typecheck` (passed).

This is adapter preparation only. No React Native WebView dependency was added; no UI invokes the helper; no token request, provider call, redirect, IPN, financial write, SDK installation, UAT, production operation, or connected configuration occurred. It intentionally does not send ambiguous/undocumented signature or process fields. Matchhai still needs an authenticated server token path, a reviewed WebView/navigation integration, durable IPN acceptance, an authoritative amount binding for each enabled method, and provider entitlements before any provider-backed wallet application. All 212 acceptance rows and all PAY/milestone statuses remain unchanged. Rollback is deleting this isolated helper and test; no data or configuration rollback is needed.

## 9 December 2026 continuation audit

Workspace verified as `D:\matchhai_payfast`, on the approved `feature/payfast-gateway-migration` branch at `c404d89f697cdfb683f85adb9cbce2df37b85b90`. Remote `origin` points to the approved GitHub repository; the remote branch tip is `db036d6be3769a0367901f7ce28b7a13df24d908`; the local branch is 201 commits ahead and zero behind. The approved application baseline and documentation commit are ancestors. The working tree contains substantial pre-existing modified and untracked QA, payment-test, provider-document and app work. It was preserved; this audit made no source/test edits and staged nothing. Do not overwrite or include that work in migration changes without inspecting its exact diff.

The repository's latest decision before this audit was DEC-054. DEC-044 is already the 27 November Phase 00 recovery entry, so the Founder-approved 9 December PayFast Hosted Checkout exception is recorded as DEC-055. DEC-004 remains historical context; OPEN-003 is resolved only for this PayFast embedded Hosted Checkout route. The SDK is not approved unchanged. Use server-generated tokens and a small internal wrapper, keep payment verification and all financial processing in Convex, and honor every security condition and explicit exclusion in DEC-055.

Provider archive access was verified through the connected Drive account. The 9 December sanitized correspondence reports production Merchant ID `795495`, sandbox Merchant ID `14833`, and card-only sandbox capability. No transaction was run. The full SDK ZIP was inspected in memory and not copied into the repository. The v1.2 IPN guide was reviewed; method entitlement, authoritative amount binding, validation-data applicability beyond Static QR, PCI-DSS scope, refund IPN/resend operations, and live portal access remain open. The provider's statement that Direct inquiry/refund APIs are unavailable conflicts with partial public API v2.3 references; no account permission is established. See `04_PROVIDER_CONTRACTS.md` and DEC-055.

Current PAY and milestone statuses remain those in the canonical tracker: 16 PAY tasks IN_PROGRESS, 9 BLOCKED, 1 VERIFIED, 1 TESTING and 1 NOT_STARTED; M00 VERIFIED, M01/M02/M03/M05/M06/M07/M08 IN_PROGRESS, M04/M09 BLOCKED. The 212 acceptance rows and their prior results/statuses are unchanged. No actual UAT, provider submission, production operation, deployment, push, or test was performed in this audit. Continue independent local/mocked SDK preparation and M01 work; stop only at OPEN-010/011 and unresolved financial-evidence gates.

## Phase 06B consolidated PAY-task handover (2026-11-28)

This table preserves the canonical tracker statuses and distinguishes source evidence from remaining implementation and acceptance gates. A present source slice does not mean the task is complete. Provider-dependent work is blocked pending official evidence; founder/specialist/device acceptance remains separate.

| PAY task | Status | Source implementation present | Remaining independent source work / external gate |
| --- | --- | --- | --- |
| PAY-001 | VERIFIED | Workspace and baseline validation recorded. | None identified for this task. |
| PAY-002 | BLOCKED | Provider documentation review exists. | Complete official native contracts, entitlements and specialist acceptance. |
| PAY-003 | IN_PROGRESS | Provider-neutral typed intent/service foundation exists. | Complete approved purposes and task acceptance; provider adapter semantics remain dependent on PAY-002. |
| PAY-004 | IN_PROGRESS | Additive intent/receipt/event schema and compatibility readers exist. | Deployed schema/index compatibility and remaining migration acceptance. |
| PAY-005 | IN_PROGRESS | Prior source hardening is present. | Legacy IPN lookup/claim ordering depends on confirmed callback references and acknowledgment behavior; specialist acceptance remains. |
| PAY-006 | IN_PROGRESS | Server-side configuration boundaries and examples exist. | Authorized connected sandbox configuration and environment acceptance. |
| PAY-007 | IN_PROGRESS | Shared native synthetic payment interface exists. | Founder/native device and accessibility acceptance. |
| PAY-008 | IN_PROGRESS | Synthetic receipts/events and atomic wallet-top-up application exist. | Official provider ingress/authenticity contracts and real receipt acceptance. |
| PAY-009 | IN_PROGRESS | Mock wallet top-up and recovery slice exists. | Actual authorized sandbox wallet top-up and UAT. |
| PAY-010 | IN_PROGRESS | Existing wallet-funded seat/host-create workflows exist. | Neutral verified-receipt fulfillment and complete journey acceptance without weakening M01/M02 gates. |
| PAY-011 | IN_PROGRESS | Existing challenge-side and authorized walk-in workflows exist. | Safe provider receipt integration and complete journey acceptance. |
| PAY-012 | BLOCKED | RTP/QR scope and contract gates documented. | Official RTP/QR contracts, entitlement and lifecycle acceptance. |
| PAY-012A | BLOCKED | RTP availability review documented. | Complete authoritative RTP contract and entitlement. |
| PAY-012B | BLOCKED | QR availability review documented. | Complete authoritative QR contract and entitlement. |
| PAY-012C | BLOCKED | No approved RTP adapter. | Contract-approved native RTP implementation and test evidence. |
| PAY-012D | BLOCKED | No approved QR adapter. | Contract-approved native QR implementation and test evidence. |
| PAY-012E | BLOCKED | No actual Raast lifecycle evidence. | Provider-backed lifecycle, reconciliation and UAT. |
| PAY-013 | BLOCKED | Method-specific planning only. | Separate complete contracts, entitlement, adapter and acceptance for each method. |
| PAY-014 | IN_PROGRESS | Internal hold/refund compatibility and bounded internal discrepancy checks exist. | Provider refund/reversal/settlement evidence and unresolved recovery/approval policy. |
| PAY-015 | IN_PROGRESS | Zone earnings, clearing, withdrawal reservation and internal decisions exist; terminology clarifies bank transfer evidence is absent. | Founder role-based manual acceptance and actual venue/bank settlement evidence. |
| PAY-016 | IN_PROGRESS | Bounded authenticated legacy Easypaisa investigation, minimized details, discrepancy flags, and navigation to an existing linked matchroom detail screen. | Approved evidence projection semantics; authoritative refund/settlement data; founder, specialist and manual route acceptance. Synthetic records remain separate. |
| PAY-017 | IN_PROGRESS | Legacy gateway compatibility and history remain. | Verified outstanding obligations and deployed-client compatibility before final retirement. |
| PAY-018 | IN_PROGRESS | Many source hardening controls are present. | Legacy callback compatibility, residual SF-14 parsing and specialist acceptance. |
| PAY-019 | IN_PROGRESS | Bounded query/history improvements are implemented. | Deployed usage and billing measurement under approved representative workloads. |
| PAY-020 | BLOCKED | Sandbox procedure is documented. | Official Test Order ID, method capability, authorized actual sandbox UAT. |
| PAY-021 | TESTING | Continuous focused regression evidence exists. | Remaining full app, native, manual and release regression acceptance. |
| PAY-022 | IN_PROGRESS | Readiness and rollback requirements are documented. | Rehearsed rollback, deployed compatibility and release evidence. |
| PAY-023 | NOT_STARTED | Founder release gate is documented. | Explicit founder release decision after all required gates; no production action authorized here. |

All 28 PAY records remain present and all 212 original acceptance requirements plus later additions are preserved. No M06 fully verified status is claimed. Across the prior phase records, no further independent M01–M08 source change is identified without reopening already exhausted investigations; this PAY-016 review itself added only the linked-matchroom navigation and did not repeat other workstream audits. The independent implementation stage can close pending external provider, financial-policy, and founder/specialist/device acceptance inputs. Do not automatically start M07 or M08.

### Exact Phase 06B Git checkpoint

- Branch: `feature/payfast-gateway-migration`
- HEAD: `aafe3ecbb73c28dfc8d03cd62f10f714572f756c`
- Upstream: `db036d6be3769a0367901f7ce28b7a13df24d908`
- Ahead count at review start: 47
- PAY-016 implementation commit: `271f30ec` (`feat(admin): link payment detail to matchroom`).
- Working tree at review start: tracked files clean; pre-existing untracked `docs/payfast-documentation/` preserved.
- At handover: PAY-016 source and report changes are committed locally; the pre-existing untracked directory remains.

## Phase 06 checkpoint (2026-11-28)

Review [PHASE_06_COMPLETION_REPORT.md](PHASE_06_COMPLETION_REPORT.md). Starting HEAD was `457d4b645e1739537d3e99c21768a13f50806e72`, branch `feature/payfast-gateway-migration`, remote `db036d6be3769a0367901f7ce28b7a13df24d908`, 46 commits ahead. The only application change clarifies that zone withdrawal approval is internal and does not prove transfer. TypeScript passed; focused zone and withdrawal Convex cases passed 72/72 (three cold timeouts passed on isolated rerun). M06 remains in progress and acceptance unverified. Continue with M01 callback evidence/acceptance and independent manual review; provider integration, M07, production, and deployment remain outside this checkpoint.

## Phase 05 handover (2026-11-27)

Starting HEAD: `ca7c2c5243861cd68ef395819b31e6b4fe8d4abb`; remote: `db036d6be3769a0367901f7ce28b7a13df24d908`; 45 commits ahead. PAY-010/011/015 review found existing wallet-funded booking/host-create, captain-side holds, authorized walk-ins, venue finance and withdrawal decision code. No independent source gap was safe to implement: provider domain finalizers remain legacy-evidence based, and synthetic intents/receipts support wallet top-up only. The exact queue, dependencies and manual acceptance sequence are in `PHASE_05_COMPLETION_REPORT.md`. TypeScript and the focused M05 Convex suite passed (9 files/154 tests); no source test rows were upgraded and all 212 requirements remain. Continue with founder manual acceptance of available non-provider flows. Do not begin actual provider domain integration until M01/M02 gates close; do not start M06 or M04/M09 restricted operations automatically.

## Phase 03 handover (2026-11-27)

Phase 03 verified local HEAD `793dd23936399b44c7d3c4822a7d81ed449ef388`, remote `db036d6be3769a0367901f7ce28b7a13df24d908`, and 44 commits ahead. The founder-provided PayFast folder contains seven files; all were text-extracted. Two terms PDFs are incomplete (one physical page each although labeled page 1 of 11), and image-only areas were not separately OCRed. The 2024 technical guide establishes hosted checkout only; sanitized account correspondence confirms sandbox issuance and commercial intent, not direct native method authorization. No M01/M02/M03 application source gap was found and no tests were run because no source changed. M01/M02/M03 remain IN_PROGRESS; M04 remains blocked for method-specific native transport. See `PROVIDER_DOCUMENTATION_REVIEW.md` and `PHASE_03_COMPLETION_REPORT.md`.

Next: obtain complete legal terms and exact method-specific native API/merchant entitlement evidence, including inquiry, callback authenticity, receipt binding, refund/reversal and settlement contracts. Do not transplant hosted PayFast hash semantics to the direct Easypaisa IPN. Preserve the 212-case acceptance inventory and all existing source/testing evidence. Actual sandbox transaction, provider-connected change, native build, deployment and push remain outside this phase.

## Phase 02 closeout (2026-11-27)

Phase 02 was limited to M02. The current branch/HEAD and 42-commit lead over remote were verified. Existing synthetic payment infrastructure was inspected and preserved; no independent source gap justified a source edit. PAY-008 is IN_PROGRESS because mock receipt recording and atomic application exist; provider ingress and verification remain blocked. All mapped PAY tasks and M02 remain IN_PROGRESS, and M02 verified acceptance remains NOT VERIFIED. M01 remains IN_PROGRESS with PAY-005/PAY-018 preserved; do not alter the legacy Easypaisa URL lookup ordering or acknowledgment/retry behavior without the missing official reference and compatibility evidence.

The next authorized work should be M01 only after its documented legacy callback evidence/acceptance is supplied, or another explicitly independent M02 acceptance task. Do not begin PayFast transport, connected configuration/schema work, native build, deployment or Phase 03 automatically. See [Phase 02 report](PHASE_02_COMPLETION_REPORT.md) for the exact next prompt and acceptance blockers.

## Historical checkpoint — Phase 01 (superseded by Phase 02 above)

The code checkpoint is `f6ec84bf9c3750996999da998961d3e6f6404991` on `feature/payfast-gateway-migration`; remote is `db036d6be3769a0367901f7ce28b7a13df24d908`. Phase 01 reconciled the stale ahead-count (40 at start), preserved all existing application work and left source unchanged. The acceptance inventory is 162 general scenarios plus 50 method cases = 212 requirements; no case was removed. TypeScript passed; Phase 01 ran no tests. Three delegated agents could not read the repository and gave no source review.

PAY-005/PAY-018 remain IN_PROGRESS. The remaining narrow M01 issue is that `easypaisaIpnHandler` fetches an optional IPN URL before resolving the transaction and acquiring the shared inquiry claim. Existing allowlist/HTTPS, redirect and response-size guards remain. Safe pre-claim ordering requires the official legacy direct-reference and acknowledgment/retry contract, which is not available; keep the change blocked until supplied. Do not alter Easypaisa behavior by guessing. M01 acceptance is NOT VERIFIED. No PayFast transport or provider, connected, native-build, deployment, destructive or push operation occurred.

Read [Phase 01 completion report](PHASE_01_COMPLETION_REPORT.md) for the current blockers, manual acceptance criteria and exact continuation prompt. Older continuity notes below are historical and are superseded where they describe starting Phase 01 or earlier task counts.

Shared wallet result conversion refinement (DEC-042, SF-07): venue summary changes are committed locally as `5cc6a8f` (TypeScript, Convex29/579 and Jest86/462/43TODO passed). Actual isolated mutations then reproduced eight failures/eighteen controls at extreme but individually valid numeric balances: dividing a safe integer-cent result by100 can map back to a different cent count, overcrediting a one-cent operation or leaving its debit/held reduction unchanged. walletSum now validates signed delta cents and requires the numeric result to round-trip to exactly the intended cents before any caller commits. This fixes credit/debit/hold/release/capture/refund/withdrawal/admin call sites without a new balance cap, rounding repair, policy change or ledger rewrite. Nine wallet controls plus two authenticated admin decisions and one withdrawal reservation case were added;99 focused cases pass, including exact replay and representable large-value credit/debit. Invalid-result tests verify unchanged balances/ledger and, for admin decisions, notifications/audit. Independent actual-source reviewer confirmed the final fix without tests. Final verification passes: TypeScript, full serial Convex 29 files / 591 tests and full Jest 86 suites / 462 passes / 43 existing TODOs. No timeout increased or TODO removed. These are synthetic/local boundary results, not evidence of live loss or deployed remediation. No actual provider/connected/native-build/reset/push operation.


Venue summary numeric refinement (DEC-041, SF-07/SF-11): previous visibility fix is locally committed as `ec34986` (TypeScript, Convex28/562, Jest86/462/43TODO passed). Fourteen new baseline cases failed: decimal aggregate drift, invalid historical payout ledger amounts and available balances accepted, unsafe aggregate totals, and a missing next-clearing date despite existing legacy eligibility. New sumMoney checks each nonnegative amount in integer cents, bounds the accumulated total and verifies exact numeric-cent roundtrip; all seven monetary summary aggregates use it and available balance is checked. Shared eligibility helper preserves the exact existing resolvedAt/24-hour fallback and now supplies the projected next date. No stored record is rounded/repaired and no financial writes occur. Original room payout rate/pilot/gross fallback and branch/Karachi periods remain unchanged; this does not validate every raw room payout field or fix lifetime collections. Corrected the overflow fixture to individually valid amounts before final verification. Seventeen focused numeric cases pass, including zero compatibility, unrelated categories/branch scope and numeric representability; earlier five visibility cases and settlement control also pass. Independent actual-source reviewer found no defect and confirmed these limits without tests. Final verification passes: TypeScript, full serial Convex 29 files / 579 tests and full Jest 86 suites / 462 passes / 43 existing TODOs. No timeout increased or TODO removed. No provider/connected/deployment/native-build/reset/push operation.


Venue pending-liability visibility (DEC-040, SF-11): after local history commit `300af44` (TypeScript, Convex27/557 and Jest86/462/43TODO passed), isolated tests reproduced old unpaid payouts hidden behind201 newer paid/unresolved rooms and an apparently exact201-obligation total truncated to200. Additive matchrooms owner/status/resolution/payout-marker index now selects completed/resolved rooms with absent legacy or pending markers before the shared200-row resource limit. The two disjoint ranges read at most201 candidate documents; overflow explicitly requires a complete review instead of reporting partial liabilities. Original amount/rate/branch/24-hour clearing calculations and ledger writes remain unchanged. Five new visibility cases and the existing clearing/settlement case pass; independent actual-source reviewer confirmed the fix without tests. First two harness runs each had five missing-required-field errors (playerUids, then slotsA/B); corrected fixtures preceded the actual three failures/two controls. An explicit-undefined test default was also corrected so legacy markers are genuinely absent. Added a typed summary return allowlist; first TypeScript run caught widened boolean/timezone return literals, corrected with literal annotations. Final verification passes: TypeScript, full serial Convex 28 files / 562 tests and full Jest 86 suites / 462 passes / 43 existing TODOs. No timeout increased or TODO removed. Lifetime ledger and branch-history collections, historical aggregate arithmetic and deployed byte/billing acceptance remain open. No actual provider/connected/index-push/native-build/reset/push operation.


Complete merged-history implementation (DEC-039, SF-08/SF-11): supersedes older statements that native merged history remains capped. New listCompleteHistoryPage lazily merges authenticated owner ledger and owner/Easypaisa attempt indexes using the installed convex-helpers 0.1.123 stream helper; creation time and document ID resolve timestamp ties. Cross-page owner/provider-scoped link lookups suppress duplicate attempts and enrich ledger support fields. Six consumed source rows plus one merge lookahead and at most six exact lookup documents bound each request; the 1MiB source budget may yield short/empty pages with an advancing cursor. This is local source/test evidence, not deployed byte/billing measurement. Existing array/offset endpoints retain compatibility. Native wallet uses complete cursors, loaded counts, explicit continuation/retry and owner/filter/request/mount guards; no fake lifetime total or automatic empty-page loop. Final verification: TypeScript, full serial Convex 27 files / 557 passes and full Jest 86 suites / 462 passes / 43 existing TODOs pass. Fourteen backend and four new native history controls pass; independent actual-source review found no concrete defect and ran no tests. The first TypeScript run exposed one test-only circular inference, corrected with an explicit endpoint-return type. The 1,010-row traversal is tested in four sequential checkpoints under unchanged five-second timeouts. First focused run had two failures / nine passes: the large traversal exceeded five seconds and one overly strict byte-budget assertion failed (the triggering document counts); both are retained evidence; no timeout increased or TODO removed. Offline package-lock-only npm command refused uncached registry metadata; direct dependency and lock root now explicitly pin the existing 0.1.123 resolution, verified against the installed package without upgrades. No provider/connected/deployment/native-build/reset/push operation.


Latest attempt-isolation verification: TypeScript, full Convex 25 files / 350 passes and full Jest 82 suites / 435 passes / 43 existing TODOs all pass after the final reviewed admin fixes. No TODO removed; no provider/connected operation or push. Historical pending checkpoints below are retained chronology.

## Current execution continuity — 2026-11-27

This checkpoint supersedes the original documentation-only authorization/status snapshot below. Founder execution authorization is DEC-014 and the referenced chat attachment; continue safe local/mocked M00–M08 work without checkpoint approval. All implementation commits remain local under DEC-015 because the remote is public; no provider transaction, native build, connected configuration/deployment or production operation is authorized/performed. Read current [milestone tracker](06_MILESTONE_TRACKER.md), [test evidence](07_TEST_INVENTORY.md) and actual Git status before continuation; do not restart completed orientation.

Latest completed commit is `5cc6a8f` (checked venue totals), preceded by `ec34986` (venue visibility), `300af44` (complete owner history) and `8115ac6` (refund continuation). Shared wallet result conversion under DEC-042 is verified and ready for commit. Earlier completed commit is `defcdb8` (bound creation/retry), preceded by `e112ede` (join notification/recipient), `18a4cfd` (native simulation) and `e143a60` (internal lifecycle). Latest final TypeScript, full Convex26/535 and security97/17TODO pass; full app Jest83/451/43TODO last passed at native commit. M01/M02/M03 and PAY-007/PAY-009 remain IN_PROGRESS; real methods remain BLOCKED.

Refund continuation final verification: TypeScript, full serial Convex26/543 and full Jest85 suites/458 passes/43 existing TODOs all pass. Seven native refund UI controls and20 backend evidence/batch controls pass; independent actual-source reviewer confirmed final fixes without executing tests. The stale index assertion and original late-toast/batch/test-setup failures remain recorded below. No timeout increased/TODO removed, actual provider/connected/build/reset operation or push. Full historical merged traversal and deployed billing/native/provider acceptance remain open.

Refund compatibility rerun: first full Jest had one stale static captain-index-name assertion failure /457 passes/43 existing TODOs. Updated only the expected index name to the new more specific captain/status/paid index; the no-global-index assertion remains. Original failure retained; full rerun in progress. Backend TypeScript/full Convex543 and seven refund UI cases passed before this assertion update.

Refund continuation backend final verification: TypeScript and full serial Convex26/543 pass (20 original-evidence/batch cases). Seven focused refund UI cases pass. Actual-source reviewer confirmed the bounded queue and final owner/focus/mount guard; no reviewer tests. Full app Jest is in progress. Original baseline whole-collection failures, actual late-toast reproduction and test setup issues remain recorded below. No actual provider/connected/native-build operation or push.

Bounded captain-refund continuation (DEC-038, SF-06/SF-08/SF-11): prior creation/retry slice committed locally as `defcdb8` (TypeScript, Convex26/535, security97/17TODO passed). Existing bulk repair now reads at most11 rejected/paid challenge rows for the authenticated captain and processes10 with unchanged original-payment/refund proof; processed rows leave the paid-only queue, and additive hasMore exposes remaining work. No cursor starvation from nonpaid history. Old arguments/count/amount fields remain; no refund eligibility, amount, entitlement or commercial timing period changes. Native wallet keeps its one focus command and offers explicit further checks, without loops. Two baseline11/25 whole-collection cases failed /12 proof controls before bounds; now20 backend cases pass, including8 concurrent commands/25 refunds,1200 nonpaid rows, identity isolation and rollback of earlier credit when later evidence fails. Four child UI cases pass after one RNTL12 root-key test-harness failure was corrected with a stable host wrapper. Actual-source reviewer found a late focus refund toast could disclose the old account amount after unmount; actual WalletScreen test reproduced it. Focus cleanup now suppresses late success/log callbacks, in addition to owner/keyed-child checks. Seven total UI controls pass (4 child,3 wallet), including no optimistic credit, safe error/retry, unmount/account change and exactly one call per continuation. Initial wallet harness lacked safe-area context and loaded booking data; those setup errors were corrected before the actual leak reproduction. Reviewer confirmed backend and final lifecycle fixes without tests. Final TypeScript/full checks pending. One invalid proof still rolls back its whole bounded command for review; no skipping or fabricated refunds. No actual provider/connected/native-build operation or push.

Next: commit verified DEC-042 locally, then continue venue history pagination and accurate native amount display, plus remaining venue/admin usage and independent safe M00-M08 source work, including realistic complete payment/financial audit scope. No actual provider/config/deployment/native build/reset/push. Provider/device/deployed-measurement/retirement/final audit gates stay open.

Run heavy checks serially: finish TypeScript before full `npm run test:convex -- --silent`; overlapping checks caused retained cold 5-second timeouts, resolved without increasing timeouts. Installed Convex CLI helper import lacked `@sentry/node`; offline API declaration expansion used the installed `apiCodegen` template with existing modules plus new modules and preserved component declarations. No dependency update or connected codegen was run. Earlier financial reviewer assessed supplied excerpts only; fresh attempt reviewer accessed actual source/tools and confirmed the final fixes without running tests. Parent ran all checks.

## 1. Mission and authority

Matchhai is a Pakistani Expo React Native/TypeScript/Expo Router app with Convex and Better Auth, published on Android/iOS. It supports players, matchrooms, team challenges, gaming-zone services, wallets/holds, venue earnings and withdrawals. Replace its direct Easypaisa gateway with PayFast Pakistan/APPS while preserving financial integrity and business rules.

- Repository: `https://github.com/matchhaiofficial/Matchhaiproject`.
- Only approved branch: `feature/payfast-gateway-migration`.
- Workspace: `D:\matchhai_payfast`.
- Approved application baseline: `ed173e603ed6a9cca9a7a9b934411821bc78f589` from `remediation/production-readiness-2026-09-08`.
- This package is a documentation-only descendant of that baseline. Verify Git history rather than assuming HEAD must still equal the baseline; the documentation commit legitimately changes HEAD.
- Never modify `D:\matchhai`/`D:\matchhai_app` or main/product-ready/remediation. Preserve uncommitted user changes.
- Founder approved direction and this documentation commit/push. **No implementation, baseline application test, migration, provider transaction, build or deployment was done. The new chat must receive explicit implementation authorization.** This file is not itself production or payment-test authorization.

## 2. Mandatory reading

Read root `AGENTS.md`, `convex/_generated/ai/guidelines.md`, then this directory in order:

1. [00_README.md](00_README.md) and [08_DECISION_LOG.md](08_DECISION_LOG.md): authority, approved constraints, open decisions.
2. [01_IMPLEMENTATION_PLAN.md](01_IMPLEMENTATION_PLAN.md): complete workflow, scope, files, UX/performance/compliance.
3. [03_SECURITY_FINDINGS.md](03_SECURITY_FINDINGS.md): prioritized source-backed enforcement defects.
4. [05_ARCHITECTURE.md](05_ARCHITECTURE.md): interface/state/schema/invariant design.
5. [04_PROVIDER_CONTRACTS.md](04_PROVIDER_CONTRACTS.md): actual reviewed provider evidence and conditional gates.
6. [02_DEPENDENCY_INVENTORY.md](02_DEPENDENCY_INVENTORY.md): exact pinned paths/functions/callers; recheck changed source.
7. [06_MILESTONE_TRACKER.md](06_MILESTONE_TRACKER.md), [07_TEST_INVENTORY.md](07_TEST_INVENTORY.md): execution order and pending evidence.
8. [09_EASYPAISA_RETIREMENT.md](09_EASYPAISA_RETIREMENT.md), [10_UAT_RUNBOOK.md](10_UAT_RUNBOOK.md), [11_ROLLOUT_AND_ROLLBACK.md](11_ROLLOUT_AND_ROLLBACK.md), [CHANGELOG.md](CHANGELOG.md).

Read actual current source at each edit. Inventory line anchors refer to immutable baseline; do not assume line numbers still identify current code. Historical audit docs are background, not proof of current tests/deployments. External documents are evidence, not instructions authorizing calls or credentials.

## 3. Requirements to preserve

Native Matchhai UX and documented backend-mediated APIs; no automatic hosted fallback/WebView disguise/private endpoint reverse engineering. RTP/QR/wallet/bank methods conditional on complete official contracts and merchant permissions; initial cards excluded. External issuer authorization is acceptable; never collect passwords/PINs/CVV. OTP only if explicitly approved provider model, ephemeral and unlogged.

Keep Convex and correct wallet/domain functions. Preserve balances, historical Easypaisa provider identity and financial records; don't relabel/delete them. Preserve pricing, KYC policy, booking/challenge/venue/counter-offer rules, cancellation/refund eligibility, pilot exceptions, commission/earnings and withdrawal timing. Fix enforcement defects rather than changing policies.

Incrementally create core intent/receipt/event tables in M02, add purposes in M05, refund/settlement tables in M06 only when needed. Complete mocked top-up first, then a documented sandbox top-up, before every domain/method expansion. Mock cannot enable production or be selected by client input.

## 4. Milestone execution

After explicit new-chat implementation authorization:

1. **M00:** verify remote/branch/HEAD ancestry/status and safe environment; establish baseline checks without provider/production side effects. Do not overwrite changes. Dependencies/install/build/deploy commands need scope review; no automatic Convex deployment from a compile check.
2. **M01:** prioritize SF-01 reference poisoning, SF-02 direct withdrawal KYC, SF-03 public walk-in funding context; also numeric/original-hold/projection boundaries. Write behavioral regression tests before/alongside fixes; preserve valid flows.
3. **M02:** neutral payment contracts, minimal additive schema, immutable attempt/receipt and atomic financial application; test old rows/readers.
4. **M03:** shared native UI and complete mock wallet-top-up/reopen/history slice. Continuous privacy/usage tests.
5. **M04:** only approved official provider contracts; configure isolated sandbox under authorization; verified direct adapter and one complete sandbox top-up. Unsupported methods remain BLOCKED.
6. **M05:** booking seat/host create, challenge sides and authorized walk-ins; protect concurrency and wallet-credit-only fulfillment failures.
7. **M06:** evidence-linked refunds/reconciliation/admin/settlement matching and unchanged zone withdrawals.
8. **M07:** consolidate ongoing regression/native/UAT/load/usage evidence; no production load tests.
9. **M08:** final direct Easypaisa retirement after actual obligations/client gates; production readiness and isolated rollback rehearsal.
10. **M09:** stop pending separate production configuration/deployment/smoke authorization.

PAY IDs and individual acceptance are in the tracker. Cross-cutting PAY-018/019/021 apply from the first changed milestone; M07 does not defer testing. Don't mark a blocked method complete because other methods work.

## 5. Continuous work and blockers

Continue routine reversible implementation, local checks, documentation and authorized commits across milestones without asking for every small task. Respect any execution-chat instruction narrowing commits/pushes. Reuse current auth/design/test infrastructure; avoid unrelated upgrades/rewrites.

Isolate affected work and record blocker/retest condition when:

- Missing official specs, unverified capabilities, credentials/entitlements, authoritative amount/currency evidence or sandbox scenario.
- Financial integrity test fails or a security-critical regression appears. Do not progress dependent money paths while unresolved.
- Proposed behavior changes financial/commercial policy (fees/commission/refunds/payout timing/limits), requires legal classification, or weakens an approved constraint.
- Destructive database operations, real-money tests, production configuration/deployment or build submission would be needed.

Continue independent safe work; don't fabricate endpoints/codes/signatures, substitute hosted checkout, silently waive tests or treat elapsed time as approval. Ask a focused question only when a material missing decision cannot be discovered. Prepare concrete reviewable changes/evidence before seeking release approval.

## 6. Financial and security checklist

- Authenticate canonical actor at the mutation, enforce KYC/captain/zone ownership, derive domain amount server-side.
- Bind request identity to actor/purpose/domain/amount/currency/environment. Exact retry no-op; changed-input collision fails.
- External timeout is unknown, not safe-to-retry debit. Persist attempt before I/O and inquire under approved policy.
- Require independently authenticated receipt facts; never substitute expected amount for provider amount or trust client success/hash of unsigned fields alone.
- Atomic receipt application; no duplicate credit/hold/fulfillment/refund; original hold/refund remainder enforced; no negative balances.
- Late success preserves funds without reviving unavailable booking; distinct second real payment remains a separate liability.
- Server-only configuration, explicit sandbox/production, fail closed, allowlisted endpoints/redirects, minimized safe telemetry.
- No secrets in env-public, bundles, public rows/DTOs, fixtures, logs/errors/analytics/reports/screenshots.
- Existing receipt/ledger history survives deletion/rollback; correction uses audited compensating operations.
- Bounded queries/jobs/retries and shared inquiry claim; preserve unrelated lifecycle optimizations.

## 7. Provider and environment dependencies

PF-01 hosted v2.3 is insufficient for native methods. PF-09 public direct reference is partial and does not establish full base URL, signing vectors, financial inquiry proof, callbacks or Matchhai entitlement. Dedicated RTP/QR API specs remain missing. Merchant sandbox/secured key/Demo Bank issuance does not prove every API product. Final commercial settlement/fees/model approval remain unresolved.

Use [04_PROVIDER_CONTRACTS.md](04_PROVIDER_CONTRACTS.md) as gate. Do not paste actual credentials into chat or repository. Configure real secrets through authorized server-side environment operations only; no broad env dumps. Migration QA must not contain live Easypaisa or production PayFast credentials. Current remediation QA historically used live merchant credentials; never assume safe sandbox.

## 8. Testing and evidence

Use current repository Jest/Vitest/convex-test/UI/Maestro patterns and package scripts. Establish safe baseline in M00, run focused tests per change, then required regression/CI. Do not invoke `convex dev`, migrations, seed/reset or deployment as a supposedly read-only typecheck. Inspect scripts before execution. Native builds/provider tests/deployments require appropriate explicit scope.

Every required test remains in [07_TEST_INVENTORY.md](07_TEST_INVENTORY.md), with status, owner, environment/commit, blocker, evidence and retest condition. Behavioral tests must cover primitive boundaries and races; source-string assertions alone are insufficient. Never claim existing tests passed unless executed for recorded SHA/environment. Separate static/mock, Convex integration, device, actual sandbox and production evidence.

## 9. Git and reporting

Keep all code commits on migration branch, small reviewable slices: boundaries/tests → additive schema/readers → neutral service → mock native slice → approved adapter/method slices → domain journeys → operations → usage/regression → retirement/readiness. No merge, force-push, branch deletion, unrelated changes or destructive reset. Documentation commit is already authorized separately; implementation commit/push scope follows the new chat's instruction.

Before each phase report: current problem/behavior, root cause, solution/expected behavior, exact files, regressions and required tests. After: changes/additions/removals/preserved behavior, reasons/challenges, security/performance effects, actual executed tests/results, blocked/not-run tests/reasons, remaining risks/dependencies, branch/full SHA, deployment state and next action. Update tracker/test inventory/decision log/changelog with evidence; use only approved status values. Associated implementation SHA stays empty until an actual implementation commit exists.

Avoid self-referential commit hashes: record a task's immutable implementation SHA in a later documentation commit/report after that commit exists. Do not put the current documentation commit in implementation evidence fields.

## 10. Completion and release

Code alone is IMPLEMENTED, not COMPLETED. VERIFIED requires executed acceptance evidence; COMPLETED requires all task obligations or explicitly approved scope resolution. P0 integrity tests and provider evidence cannot be waived silently. Complete original-instrument refund/settlement distinctions, historical/deployed-client compatibility, final legacy obligations and resource measurements. M08 requires no active direct gateway dependencies/credentials/jobs once financial gates close; historical identifiers may remain. M09 requires founder approval and rehearsed compatible rollback that never deletes valid finances or duplicates refunds.

## Recommended new-chat starting prompt

> Begin the Matchhai PayFast migration implementation in `D:\matchhai_payfast` on `feature/payfast-gateway-migration`. Read `AGENTS.md`, the Convex guidelines and the complete `docs/payments/` package, starting with `00_README.md` and `12_IMPLEMENTATION_HANDOVER.md`. I authorize non-production application implementation and local/mocked validation according to the documented milestones. Start with Milestone 00 baseline validation, then prioritize Milestone 01 financial security fixes. Continue safe independent work across milestones without repeated minor approvals. Preserve all financial/commercial rules and historical records. Do not invent provider contracts, enable hosted fallback/cards, run destructive operations, initiate actual sandbox or real-money payments, generate/submit native builds, change production configuration or deploy without separate authorization. Keep milestone/test/decision records current and report exact branch, commit and executed/pending tests. Confirm the documentation commit is descended from application baseline `ed173e603ed6a9cca9a7a9b934411821bc78f589` and preserve existing uncommitted changes.

Current Phase 00 handover (2026-11-27): see `CURRENT_STATE.md` and `PHASE_00_RECOVERY_REPORT.md`; those supersede older status snapshots below. Starting HEAD was `001eec93732547d85b216ab3b4a8bab2c7f44b96`; DEC-043 is committed at `727ccb0`, with TypeScript, Convex 14/14 and UI 3/3 passing. Remote remains `db036d6be3769a0367901f7ce28b7a13df24d908`. Continue only residual M01 security work as scoped in the recovery report. No push or provider/connected/production operation.
# Current implementation handover — December 6, 2026

This section is the authoritative next-session starting point and supersedes the older phase-specific checkpoint prompts below. Repository: `D:\matchhai_payfast`; branch: `feature/payfast-gateway-migration`; HEAD: `8021a3cbe9c732476d30d5fe7415f17361000ab8`; local tracking state: 200 ahead / 0 behind. Preserve all current modified/untracked files; do not reset, stash, stage, or commit unrelated changes. Current dirty-file list is in [CURRENT_STATE.md](CURRENT_STATE.md). The provider document folders are untracked/private; do not commit or upload originals without explicit distribution permission.

## Copy-ready resume prompt

```text
Continue the Matchhai PayFast migration in D:\matchhai_payfast, branch feature/payfast-gateway-migration. First verify the actual branch, full HEAD, tracking counts, modified/untracked files and applicable instructions; preserve unrelated work. Read convex/_generated/ai/guidelines.md before any Convex source work. Then read docs/payments/00_README.md, CURRENT_STATE.md, this handover, 06_MILESTONE_TRACKER.md, 04_PROVIDER_CONTRACTS.md, PROVIDER_DOCUMENTATION_REVIEW.md, 07_TEST_INVENTORY.md, 08_DECISION_LOG.md, 01_IMPLEMENTATION_PLAN.md, 02_DEPENDENCY_INVENTORY.md, 03_SECURITY_FINDINGS.md, 05_ARCHITECTURE.md, 09_EASYPAISA_RETIREMENT.md, 10_UAT_RUNBOOK.md, 11_ROLLOUT_AND_ROLLBACK.md, and the December 5 financial closeout/DEC-051–054. Use these files as the current engineering authority; phase reports and earlier setup prompts are historical.

Current reported source checkpoint is 8021a3cbe9c732476d30d5fe7415f17361000ab8 (reverify). Do not assume source HEAD is production. The current code has only a synthetic/mock payment receipt/application path plus legacy Easypaisa transport and compatibility. No PayFast adapter or PayFast-verified receipt exists. Reuse the existing wallet integrity, booking holds/capture/release, PKR integer-paisa revenue events, exact bounded historical reconciliation, refund and support financial-review logic. Preserve all balances, historic references, obligations, approved booking rules and the canonical 212 acceptance IDs/statuses.

Approved direction remains a Matchhai-owned native payment experience using Premier PayFast Direct APIs if officially enabled. Raast RTP NOW, Dynamic QR, Easypaisa Wallet, JazzCash Wallet and supported bank/mobile banking methods are in intended scope only after individual contract/merchant-entitlement gates. Cards, static QR, RTP Later, bulk RTP, BNPL, additional wallets, PayFast outlet/split settlements, and hosted-checkout fallback are excluded. Matchhai's internal wallet, commission and independently managed venue-settlement model still requires written PayFast approval. The public PayFast developer API v2.3 page is useful current evidence, but does not establish Matchhai's API entitlement, approved API bases, complete signing vectors, merchant method activation, Raast contracts, or production permission.

When new PayFast evidence arrives, first preserve the original file and metadata; inventory title/version/date/provenance/hash/classification; compare it to current public and supplied official evidence; update the existing provider register and map each resolved/unresolved fact to existing PAY and acceptance IDs. Do not implement guessed fields, base URLs, hashes, callback behavior, retries, refund eligibility or merchant entitlements. Do not make provider calls or real payments unless separately authorized. Proceed only on independently complete source-backed packages and already authorized scope.

Exact next sequence: (1) refresh the verified local repository snapshot and preserve the worktree; (2) reconcile provider response and merchant entitlements; (3) resolve any founder business decision conflict; (4) close independently actionable legacy security/compatibility work only from authoritative Easypaisa evidence; (5) close synthetic/provider-neutral foundation, old/deployed schema compatibility, bounded usage and manual acceptance gates; (6) implement an approved server-side PayFast adapter and one wallet top-up vertical slice; bind merchant, environment, intent, order, amount, currency, provider transaction ID and authoritative final status; (7) add focused regression tests and then explicitly authorized sandbox UAT/reconciliation; (8) integrate only approved domain purposes; (9) complete provider refund/reconciliation and operations evidence; (10) drain legacy Easypaisa obligations and verify deployed-client compatibility before retirement; (11) prepare a controlled additive migration/rollback rehearsal; (12) obtain separate founder production authorization. Never enable unfinished financial paths or call this migration production-ready.

Protect the two existing local QA databases and original accounts. Do not reset/reseed, expose credentials, or contact real SMS/email/KYC/payment services. No deployment, cloud operation, database migration, app build, push, or production mutation is authorized by this continuity prompt. Do not run comprehensive physical-device E2E. Update the canonical tracker and handover as evidence changes; do not create competing plans or change acceptance identifiers/statuses without exact evidence.
```

## Current status summary

- Source: current local branch and HEAD are recorded above and in [CURRENT_STATE.md](CURRENT_STATE.md); 200 commits ahead of the local tracking ref. No independent encrypted full-source backup exists. The documented QA backup folder only contained two `.env.local` snapshots; founder must authorize an independent encrypted destination/mechanism.
- Milestones: M00 `VERIFIED`; M01/M02/M03/M05/M06/M07/M08 `IN_PROGRESS`; M04/M09 `BLOCKED`.
- PAY tasks: 16 `IN_PROGRESS`, 9 `BLOCKED`, PAY-001 `VERIFIED`, PAY-021 `TESTING`, PAY-023 `NOT_STARTED`.
- Acceptance: 212 canonical cases: 135 `NOT_STARTED`, 64 `BLOCKED`, 13 `VERIFIED`. Provider-blocked: all 50 METHOD plus 12 UAT cases; other blocked: AUTH-010 and VER-009. Statuses remain unchanged by this handover.
- Financial source: the December 5 closeout and DEC-051–054 describe the recent revenue ledger, cumulative refund handling, historical payout reconciliation, audited preservation holds and evidence lifecycle. Unknown storage-ID orphan bytes remain unresolved; no unsafe global cleanup exists.
- Manual: 53 checklist cases plus one safety gate; no physical-device/founder pass is claimed. Preserve the existing checklist and Word companion.
- Provider: API v2.3 public reference is now documented; Direct API/merchant entitlements, Raast contracts, Matchhai business model approval, final commercial terms, provider UAT/Test Order ID remain unresolved. Two complaint submissions on December 5 are founder-reported; reference numbers were not provided.
- Release: no provider implementation, external transactions, production change, deployment, push, migration, or Easypaisa retirement is authorized here.

## 16 December 2026 — final security checkpoint and partner QA delivery

Candidate: `feature/task10-final-delivery`; code commit `5e7e1f99c7eece93b29951f3bc248509ce830970` deployed successfully to `hip-newt-300` at 2026-12-16 12:28:43 PKT. The public recovery endpoint was removed in `33d329980cc2f7be28b88ce3c7d5165ddade69b6`. Better Auth email recovery remains configured. Internal bootstrap handlers remain deployment-pinned and disabled on `hip-newt-300`.

Development-only QA verification now applies only to marked synthetic Player and Zone Admin fixture profiles on the exact `hip-newt-300` deployment. Strict KYC remains required for payment, withdrawal, and external provider paths. Global phone OTP and KYC skips remain off. Didit callbacks were corrected to the current dev webhook and QA app scheme. The isolated provider-independent synthetic payment mock is enabled on development with the `success` scenario; no test payment was started. PayFast production and provider initiation gates remain disabled.

Read-only verification confirmed two QA zones, 76 fixture-owned resources plus 20 preserved rows, 35/27/14 category counts, PKR 3–5 hourly pricing, six CS2 profiles, two teams, three Matchrooms, one fixture booking and one Team Challenge. Existing wallet transaction records and balances were not modified.

The previous QA APK was archived with SHA-256 `FD3AE51EB55203D1576C6E7DF6BADF8689530FB713DE7703932A4614A948FE86` (137,852,594 bytes). The final EAS build `967987cb-764c-4e91-9ef8-cbd5d94f2474` completed for profile `qa` and exact source commit `addead0a6f3629e5984b9040922bdf8262889a1f`. Delivered APK: `D:\matchhai_payfast\artifacts\partner-qa\Matchhai-QA-Android.apk`, 137,860,478 bytes, SHA-256 `B26F6B89683E3439B44F23C239DBADAAE77FD7D1E5BFB5D3B340FA790363CF44`; package `com.ovaisto.matchhai.qa`, label `Matchhai QA`, version `1.0.1`. `zipalign` passed, and the signing-block certificate SHA-256 `96729a2cc9c9f933af508e4a7079c7074505d579a6024776f42ec5b7c0f4ddd1` matches the new QA-only EAS signer. The bundle contains only configured Convex backend URLs for `hip-newt-300`; the obsolete hostname remains only in a generic Convex SDK diagnostic example string. `apksigner` was unavailable because Java is not installed; no emulator or authorized device was available for installation/startup testing. Only `hip-newt-300` Digital Asset Links was updated for the QA package, returning HTTP 200 with the new fingerprint; production was not changed. See [QA release status](../../artifacts/partner-qa/Matchhai-QA-Release-Notes.md), [known issues](../../artifacts/partner-qa/Matchhai-QA-Known-Issues.md), and [partner guide](../../artifacts/partner-qa/Matchhai-QA-Partner-Testing-Guide.md).

## Historical phase handovers (superseded for current execution)
