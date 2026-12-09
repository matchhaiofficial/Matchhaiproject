# Milestone and PAY task tracker

## 10 December 2026 — owner-bound PayFast sandbox intent/attempt preparation

The existing intent/attempt architecture now supports an internal-only sandbox preparation path: immutable owner/KYC-checked PKR wallet-top-up intent, request-key idempotency, one `payfast` attempt with a server-derived alphanumeric reference, and an audit event. A strict feature/environment/deployment gate limits creation to isolated test/dev deployments. Synthetic history and attempt flows remain separated. No public caller, token/provider request, receipt/IPN, wallet application, booking flow, UAT or production action was added. `payfastIntentPreparation.test.ts` passes 8/8; adjacent synthetic intent foundation passes 131/131; adjacent lifecycle passes 41/41; typecheck passes. A first combined run had two new fixture failures (missing synthetic env flags) and two existing 5-second status-test timeouts under concurrent load; after correcting the fixture, affected suites passed individually without increasing timeouts. No acceptance or task status changed; M04 remains BLOCKED.

## 10 December 2026 — server-side Hosted Checkout token transport preparation

Added `convex/payfastHostedToken.ts`, an unreferenced server-side transport primitive for the documented Hosted Checkout access-token request. It uses explicit environment URLs, form encoding, PKR minor-unit formatting, a nonempty User-Agent, redirect rejection, a bounded response and generic errors; it returns only a validated `ACCESS_TOKEN`. The module has no Convex action/caller, persisted intent/attempt integration, public route or financial effect. Its fetch is mocked in 16 focused unit tests; no PayFast request or UAT occurred. The focused suite and `npm run typecheck` pass. M04 and all acceptance statuses remain unchanged.

## 10 December 2026 — Offline Hosted Checkout preparation

Added `src/features/payments/payfastHostedCheckout.ts` and a focused Jest suite. The helper builds (without network access) the documented UAT or production form, HTML-escapes all dynamic fields, rejects non-HTTPS or cross-origin callbacks and invalid PKR amount strings, and never accepts a secured key. It is not connected to a payment intent, token action, WebView, IPN route or wallet mutation. Focused Jest passed 12/12; `npm run typecheck` passed. No test result for provider/UAT/device acceptance changed. M04 remains BLOCKED; PAY-007/M03 and PAY-021 remain open.

## 9 December 2026 continuation audit and decision update

Current checkout is `c404d89f697cdfb683f85adb9cbce2df37b85b90` on `feature/payfast-gateway-migration`, 201 commits ahead of the verified remote tip `db036d6be3769a0367901f7ce28b7a13df24d908`. The baseline and original migration documentation commit are ancestors. A substantial dirty working tree was preserved; no acceptance result or task status was inferred from those uncommitted changes.

DEC-055 records the Founder-approved narrow PayFast embedded Hosted Checkout exception to DEC-004. It resolves OPEN-003 only for this route. The reviewed SDK requires a secure internal wrapper/server token flow; method-level account entitlement, amount binding and actual-provider verification remain open. The new evidence does not unblock M04, actual UAT (OPEN-010), or production (OPEN-011). Production Merchant ID 795495 and sandbox Merchant ID 14833 are source-observed from sanitized correspondence; the sandbox was described as card-only and no transaction was run. All 212 canonical acceptance statuses and all PAY/milestone statuses below remain unchanged.

## Authoritative status snapshot — December 6, 2026

Current source reviewed: `8021a3cbe9c732476d30d5fe7415f17361000ab8` on `feature/payfast-gateway-migration` (200 ahead / 0 behind the locally available tracking ref). No canonical requirement status changed in this reconciliation.

| Milestone | Status | Current evidence / remaining gate |
| --- | --- | --- |
| M00 | VERIFIED | Baseline/workspace audit recorded; broad app and device regression remains under PAY-021. |
| M01 | IN_PROGRESS | Financial hardening source work exists; legacy callback ordering/ack compatibility, remaining security acceptance and specialist review remain open. |
| M02 | IN_PROGRESS | Synthetic/provider-neutral intent, receipt and application foundation exists; completeness, deployed compatibility, secure configuration, usage and acceptance remain open. |
| M03 | IN_PROGRESS | Native synthetic wallet interface exists; founder/device/accessibility acceptance remains pending. |
| M04 | BLOCKED | Public Direct API v2.3 now supplies more endpoint reference evidence, but merchant entitlement, exact approved bases, signing vectors and Raast/method contracts remain open. |
| M05 | IN_PROGRESS | Wallet-funded domain flows exist; actual verified-provider receipt integration and complete journey acceptance remain unimplemented. |
| M06 | IN_PROGRESS | Internal Booking Support refunds, revenue ledger and bounded reconciliation are source-hardened; external refunds/settlements, admin acceptance, provider reconciliation and open defects remain. |
| M07 | IN_PROGRESS | Focused synthetic verification exists; full regression, device acceptance, usage evidence, method UAT and provider acceptance are incomplete. |
| M08 | IN_PROGRESS | Easypaisa compatibility remains active; open obligations and deployed-client compatibility have not been verified/drained. |
| M09 | BLOCKED | Production deployment requires all gates and separate authorization. |

| PAY status | Count | PAY IDs |
| --- | ---: | --- |
| VERIFIED | 1 | PAY-001 |
| IN_PROGRESS | 16 | PAY-003, PAY-004, PAY-005, PAY-006, PAY-007, PAY-008, PAY-009, PAY-010, PAY-011, PAY-014, PAY-015, PAY-016, PAY-017, PAY-018, PAY-019, PAY-022 |
| BLOCKED | 9 | PAY-002, PAY-012, PAY-012A, PAY-012B, PAY-012C, PAY-012D, PAY-012E, PAY-013, PAY-020 |
| TESTING | 1 | PAY-021 |
| NOT_STARTED | 1 | PAY-023 |

PAY-014 includes internal refund/revenue/source functionality completed in the December 5 closeout; it remains `IN_PROGRESS` because provider refund/reversal/settlement evidence and complete operational acceptance are outstanding. PAY-016 likewise remains `IN_PROGRESS`; its source now includes newer Booking Support/revenue functionality but not complete external settlement evidence or acceptance. Do not infer a task completion from passing focused tests.

Canonical payment acceptance inventory: 212 requirements, 162 general plus 50 payment-method-specific. Current statuses are 135 `NOT_STARTED`, 64 `BLOCKED`, and 13 `VERIFIED`. The 62 provider-blocked cases are all 50 `METHOD-*` requirements plus `UAT-001`–`UAT-012`; `AUTH-010` and `VER-009` are two other blocked cases. There are no `IN_PROGRESS`, `IMPLEMENTED`, `TESTING`, or `COMPLETED` requirement rows in the canonical 212-row status field. The 13 `VERIFIED` statuses are local/source-level acceptance and do not imply provider, physical-device or production acceptance.

The nine development task IDs remain `PRIV-001-A` through `PRIV-001-E`, `ENV-003`, `QA-001`, `QA-013`, and `DOC-001`. Their implementation, automation, physical acceptance, and current remaining actions are tracked in the December 5 financial closeout, founder execution tracker, and defect register; none is upgraded by this summary. Keep DEF-01 open for unknown storage-ID orphan bytes.

## Historical phase reports (dated snapshots; not current status)

## Phase 05 reconciliation (2026-11-27)

At starting HEAD `ca7c2c5243861cd68ef395819b31e6b4fe8d4abb` (45 commits ahead of remote), current source review found M05 wallet/domain and zone finance functions already present. Provider-funded domain integrations still depend on legacy Easypaisa funding evidence, while `payments.ts` supports synthetic top-up only. A new typed domain purpose/finalizer cannot be safely added without crossing the unresolved receipt and M01 security gates. No source gap was independently actionable; no source was changed. TypeScript passed and the focused M05 Convex set passed 154/154. M05/PAY-010/011/015 are IN_PROGRESS, not verified complete. Details and manual steps: [Phase 05 report](PHASE_05_COMPLETION_REPORT.md).

## Phase 02 reconciliation (2026-11-27)

Live-source review at `a1e767d65cbe269cdae91bb703367d03d12d033e` found the bounded synthetic/core M02 implementation already present. No new source code was warranted. M02 and its mapped PAY tasks remain IN_PROGRESS because implementation evidence is not full provider, historical/deployed, manual, specialist or usage acceptance. See [PHASE_02_COMPLETION_REPORT.md](PHASE_02_COMPLETION_REPORT.md).

Founder authorization is recorded for independent M02 work while M01 remains open. This does not complete M01. Preserve the unresolved PAY-005/PAY-018 legacy Easypaisa callback URL lookup ordering and acknowledgment/retry contract; do not change that behavior or enable dependent functionality. PAY-008's existing synthetic receipt/application foundation is implementation-in-progress; real ingress/verifier remains contract-blocked.

Shared wallet result conversion refinement (DEC-042, SF-07): venue summary changes are committed locally as `5cc6a8f` (TypeScript, Convex29/579 and Jest86/462/43TODO passed). Actual isolated mutations then reproduced eight failures/eighteen controls at extreme but individually valid numeric balances: dividing a safe integer-cent result by100 can map back to a different cent count, overcrediting a one-cent operation or leaving its debit/held reduction unchanged. walletSum now validates signed delta cents and requires the numeric result to round-trip to exactly the intended cents before any caller commits. This fixes credit/debit/hold/release/capture/refund/withdrawal/admin call sites without a new balance cap, rounding repair, policy change or ledger rewrite. Nine wallet controls plus two authenticated admin decisions and one withdrawal reservation case were added;99 focused cases pass, including exact replay and representable large-value credit/debit. Invalid-result tests verify unchanged balances/ledger and, for admin decisions, notifications/audit. Independent actual-source reviewer confirmed the final fix without tests. Final verification passes: TypeScript, full serial Convex 29 files / 591 tests and full Jest 86 suites / 462 passes / 43 existing TODOs. No timeout increased or TODO removed. These are synthetic/local boundary results, not evidence of live loss or deployed remediation. No actual provider/connected/native-build/reset/push operation.


Venue summary numeric refinement (DEC-041, SF-07/SF-11): previous visibility fix is locally committed as `ec34986` (TypeScript, Convex28/562, Jest86/462/43TODO passed). Fourteen new baseline cases failed: decimal aggregate drift, invalid historical payout ledger amounts and available balances accepted, unsafe aggregate totals, and a missing next-clearing date despite existing legacy eligibility. New sumMoney checks each nonnegative amount in integer cents, bounds the accumulated total and verifies exact numeric-cent roundtrip; all seven monetary summary aggregates use it and available balance is checked. Shared eligibility helper preserves the exact existing resolvedAt/24-hour fallback and now supplies the projected next date. No stored record is rounded/repaired and no financial writes occur. Original room payout rate/pilot/gross fallback and branch/Karachi periods remain unchanged; this does not validate every raw room payout field or fix lifetime collections. Corrected the overflow fixture to individually valid amounts before final verification. Seventeen focused numeric cases pass, including zero compatibility, unrelated categories/branch scope and numeric representability; earlier five visibility cases and settlement control also pass. Independent actual-source reviewer found no defect and confirmed these limits without tests. Final verification passes: TypeScript, full serial Convex 29 files / 579 tests and full Jest 86 suites / 462 passes / 43 existing TODOs. No timeout increased or TODO removed. No provider/connected/deployment/native-build/reset/push operation.


Venue pending-liability visibility (DEC-040, SF-11): after local history commit `300af44` (TypeScript, Convex27/557 and Jest86/462/43TODO passed), isolated tests reproduced old unpaid payouts hidden behind201 newer paid/unresolved rooms and an apparently exact201-obligation total truncated to200. Additive matchrooms owner/status/resolution/payout-marker index now selects completed/resolved rooms with absent legacy or pending markers before the shared200-row resource limit. The two disjoint ranges read at most201 candidate documents; overflow explicitly requires a complete review instead of reporting partial liabilities. Original amount/rate/branch/24-hour clearing calculations and ledger writes remain unchanged. Five new visibility cases and the existing clearing/settlement case pass; independent actual-source reviewer confirmed the fix without tests. First two harness runs each had five missing-required-field errors (playerUids, then slotsA/B); corrected fixtures preceded the actual three failures/two controls. An explicit-undefined test default was also corrected so legacy markers are genuinely absent. Added a typed summary return allowlist; first TypeScript run caught widened boolean/timezone return literals, corrected with literal annotations. Final verification passes: TypeScript, full serial Convex 28 files / 562 tests and full Jest 86 suites / 462 passes / 43 existing TODOs. No timeout increased or TODO removed. Lifetime ledger and branch-history collections, historical aggregate arithmetic and deployed byte/billing acceptance remain open. No actual provider/connected/index-push/native-build/reset/push operation.


Complete merged-history implementation (DEC-039, SF-08/SF-11): supersedes older statements that native merged history remains capped. New listCompleteHistoryPage lazily merges authenticated owner ledger and owner/Easypaisa attempt indexes using the installed convex-helpers 0.1.123 stream helper; creation time and document ID resolve timestamp ties. Cross-page owner/provider-scoped link lookups suppress duplicate attempts and enrich ledger support fields. Six consumed source rows plus one merge lookahead and at most six exact lookup documents bound each request; the 1MiB source budget may yield short/empty pages with an advancing cursor. This is local source/test evidence, not deployed byte/billing measurement. Existing array/offset endpoints retain compatibility. Native wallet uses complete cursors, loaded counts, explicit continuation/retry and owner/filter/request/mount guards; no fake lifetime total or automatic empty-page loop. Final verification: TypeScript, full serial Convex 27 files / 557 passes and full Jest 86 suites / 462 passes / 43 existing TODOs pass. Fourteen backend and four new native history controls pass; independent actual-source review found no concrete defect and ran no tests. The first TypeScript run exposed one test-only circular inference, corrected with an explicit endpoint-return type. The 1,010-row traversal is tested in four sequential checkpoints under unchanged five-second timeouts. First focused run had two failures / nine passes: the large traversal exceeded five seconds and one overly strict byte-budget assertion failed (the triggering document counts); both are retained evidence; no timeout increased or TODO removed. Offline package-lock-only npm command refused uncached registry metadata; direct dependency and lock root now explicitly pin the existing 0.1.123 resolution, verified against the installed package without upgrades. No provider/connected/deployment/native-build/reset/push operation.


Latest attempt-isolation verification: TypeScript, full Convex 25 files / 350 passes and full Jest 82 suites / 435 passes / 43 existing TODOs all pass after the final reviewed admin fixes. No TODO removed; no provider/connected operation or push. Historical pending checkpoints below are retained chronology.

Original planning snapshot: November 26, 2026, documentation-only commit `db036d6be3769a0367901f7ce28b7a13df24d908`. Implementation is now authorized and in progress; current execution evidence below supersedes original unstarted fields as each record is updated. Planning evidence remains distinct from executed tests.

## Rules, effort and evidence

### Execution checkpoint — 2026-11-27 (Asia/Karachi)

Refund continuation final verification: TypeScript, full serial Convex26/543 and full Jest85 suites/458 passes/43 existing TODOs all pass. Seven native refund UI controls and20 backend evidence/batch controls pass; independent actual-source reviewer confirmed final fixes without executing tests. The stale index assertion and original late-toast/batch/test-setup failures remain recorded below. No timeout increased/TODO removed, actual provider/connected/build/reset operation or push. Full historical merged traversal and deployed billing/native/provider acceptance remain open.

Refund compatibility rerun: first full Jest had one stale static captain-index-name assertion failure /457 passes/43 existing TODOs. Updated only the expected index name to the new more specific captain/status/paid index; the no-global-index assertion remains. Original failure retained; full rerun in progress. Backend TypeScript/full Convex543 and seven refund UI cases passed before this assertion update.

Refund continuation backend final verification: TypeScript and full serial Convex26/543 pass (20 original-evidence/batch cases). Seven focused refund UI cases pass. Actual-source reviewer confirmed the bounded queue and final owner/focus/mount guard; no reviewer tests. Full app Jest is in progress. Original baseline whole-collection failures, actual late-toast reproduction and test setup issues remain recorded below. No actual provider/connected/native-build operation or push.

Bounded captain-refund continuation (DEC-038, SF-06/SF-08/SF-11): prior creation/retry slice committed locally as `defcdb8` (TypeScript, Convex26/535, security97/17TODO passed). Existing bulk repair now reads at most11 rejected/paid challenge rows for the authenticated captain and processes10 with unchanged original-payment/refund proof; processed rows leave the paid-only queue, and additive hasMore exposes remaining work. No cursor starvation from nonpaid history. Old arguments/count/amount fields remain; no refund eligibility, amount, entitlement or commercial timing period changes. Native wallet keeps its one focus command and offers explicit further checks, without loops. Two baseline11/25 whole-collection cases failed /12 proof controls before bounds; now20 backend cases pass, including8 concurrent commands/25 refunds,1200 nonpaid rows, identity isolation and rollback of earlier credit when later evidence fails. Four child UI cases pass after one RNTL12 root-key test-harness failure was corrected with a stable host wrapper. Actual-source reviewer found a late focus refund toast could disclose the old account amount after unmount; actual WalletScreen test reproduced it. Focus cleanup now suppresses late success/log callbacks, in addition to owner/keyed-child checks. Seven total UI controls pass (4 child,3 wallet), including no optimistic credit, safe error/retry, unmount/account change and exactly one call per continuation. Initial wallet harness lacked safe-area context and loaded booking data; those setup errors were corrected before the actual leak reproduction. Reviewer confirmed backend and final lifecycle fixes without tests. Final TypeScript/full checks pending. One invalid proof still rolls back its whole bounded command for review; no skipping or fabricated refunds. No actual provider/connected/native-build operation or push.

Creation/retry final verification: TypeScript and full serial Convex26/535 pass, including35 notification/creation controls. Independent actual-source reviewer confirmed exact predicate, ownership, earliest-notification and stable intent ties. Security Jest19/97 passes/17 existing TODOs also pass; last full app Jest83/451/43TODO passed at native commit `18a4cfd`. Original four regressions are retained below; no actual provider/connected/build or index deployment.

Join-request creation/retry bounds (DEC-037, SF-11/PAY-019): previous bound/recipient slice committed locally as `e112ede` (TypeScript, Convex26/521, security97/17TODO passed). Creation now reuses scoped pending-request reads, retaining the original earliest database-creation choice across direct/legacy formats. Its adjacent creator/room intent scan becomes at most ten indexed document reads: latest explicit timestamp and earliest tie per each of five existing eligible statuses, then the original global choice. Unpaid confirmed/rejected compatibility remains deliberately unchanged; terminal/paid/foreign history cannot obscure the selected candidate. Four original creation regressions failed /23 controls; now35 focused cases pass, including900 terminal rows, earliest cross-format notification, within/across-status timestamp ties, all five original statuses, foreign/paid exclusion and three nonfinite timestamp refusal controls. Independent actual-source reviewer confirmed semantics, ownership, bounds and ties, ran no tests. New nonfinite history requires review instead of manufacturing a quote/intent. TypeScript/full checks pending. Bulk captain refund repair and broader usage/deployed-byte acceptance remain open. No provider/connected/build operation or push.

Join-request follow-up final verification: TypeScript, full serial Convex26/521 (21 notification cases) and security Jest19/97 passes/17 existing TODOs pass. Actual-source reviewer confirmed bounded legacy parity and the narrow required-recipient guard; no reviewer tests. Original eight bounds failures, two authorization failures and one fixture error remain recorded below. Last full app Jest83/451/43TODO passed at native commit `18a4cfd`. No timeout/TODO changes, actual provider/connected/native-build operation or push. Third creation scan and broader SF-11 remain open.

Join-request notification/authority follow-up (DEC-036, SF-11/SF-15): native simulation committed locally as `18a4cfd` with TypeScript, full Convex26/506 and Jest83/451/43TODO passing. Two room-wide notification collections in captain response and paid seat cleanup now use requester/type/status indexes, including valid missing-fromUid legacy data, with an aggregate resource limit of 512 and explicit review on overflow. Pending-only cleanup preserves terminal history; approval reads retain accepted co-captain evidence. Eight bound regressions failed /six old controls before fix. Expanded history/budget controls first had one missing-username fixture error /17 passes; corrected fixture and18 passed. During this review, existing all-captain response allowed A to act on B's notification. Two additional regressions reproduced unauthorized accept/reject (accept reported all captains approved) /18 controls. Required approval now binds authenticated actor to notification recipient before writes, preserving ordinary captain flow and all-captain policy. All 21 focused cases pass, including genuine two-captain approvals. Independent actual-source reviewer confirmed bound semantics and separately validated the existing authorization path; final guard follow-up pending. TypeScript/full checks pending. Third join-request creation room-wide collection and broader SF-11 work remain open. No provider/connected/native-build action or push.

Native simulation final verification: TypeScript, full serial Convex26/506 and full Jest83 suites/451 passes/43 existing TODOs all pass. Sixteen native UI cases cover exact cents, lost-response retry, server-only initiation, receipt-vs-application, cancel, explicit terminal states, disabled history, distinct selection loading and bounded pagination. Actual-source review found no concrete authority/privacy/false-success defect; parent ran all checks. No existing TODO removed or timeout changed. Real method/device/build/deployment/usage and retirement gates remain open; no provider/connected action or push.

Native backend final check: TypeScript and full serial Convex26/506 pass, including39 lifecycle/public-command cases and131 quote/receipt/application/status cases. Expanded native UI16 passed; final full Jest compatibility run is in progress. Defaults remain disabled, existing legacy behavior retained, no actual provider/connected/native-build action.

Native simulation slice in progress (DEC-035): previous bounded internal lifecycle committed locally as `e143a60` (TypeScript, Convex26/486, Jest82/435/43TODO passed). New public initiate/cancel accept only owned intent ID and reuse internal guards; no caller scenario/provider/amount/success. New initiation requires explicitly configured server synthetic scenario plus all existing synthetic environment/data/reset gates. Existing attempts retain their stored scenario after config changes; recovery is not tied to new-scenario availability. Example flags remain zero and scenario empty; no actual configuration changed. Native shared panel mounts in player wallet with existing components/fonts, quote confirmation, exact-cent input, stable lost-response identity, owned reactive status, cancellation/recovery and ten-item cursor history. Test funds labeled throughout; mutation responses cannot become optimistic success. Local boundary isolates query errors and resets state on owner changes. Original legacy UI/history retained until retirement gates. First162 focused backend and expanded16 UI cases pass; TypeScript passes. Independent actual-source reviewer found no concrete authority/privacy/false-success defect; added distinct-selection loading control from review. Full broader checks in progress. RNTL skill targets13/14, installed12.9 API was inspected and retained without upgrades; tests use its supported screen/userEvent/matchers. No native build/device/provider/connected action or push.

Lifecycle final verification: TypeScript, serial full Convex26 files/486 passes and full Jest82 suites/435 passes/43 existing TODOs all pass after the scheduler identity fix. Independent actual-source reviewer confirmed the fix without running tests. Two original pointer regressions and resumed cold timeouts are retained below; no TODO removed or timeout changed. Public initiation remains unavailable. No real provider, native build, connected operation, reset or push.

Bounded lifecycle checkpoint (DEC-034): previous owned-status slice committed locally as `1ae474c`. Added internal synthetic start/recovery/cancel and scheduled complete/expire/application stages. Nineteen focused cases pass, including concurrent start coalescing, exact credit, failure/expiry, one pending expiry, cancellation, conflicting requests/ownership, disabled recovery/deadline, stale worker, two-recovery cap, failed application retaining receipt and recovery after deadline, and KYC controls. Actual source reviewer identified a mislinked job-pointer gap; two regressions failed /17 controls before exact scheduled function/argument identity checks fixed it. Reviewer confirmed the final source fix, ran no tests. Initial resumed foundation run had two cold timeouts /175 passes; serial rerun passed144 (131 foundation/13 initial lifecycle) without timeout changes. Final TypeScript passes; full checks in progress. New lifecycle tests are feature evidence, not pre-existing vulnerability reproduction except the two explicit pointer regressions. Public initiation remains unavailable; no native flow, actual provider/connected operation or push.

Owned status final verification: TypeScript, full serial Convex25/467 (131 foundation) and security Jest97 passes/17 existing TODOs pass. Three initial optional-field inference errors corrected by explicit validator-derived return type; original additive DTO expectation failure retained below. Source review found no concrete parity/privacy/ownership/false-success defect. Last full Jest82/435/43TODO passed at application commit `8cd5228`. No provider/connected operation or push.

Status typecheck first reported three optional-payment inferred-union client errors. Corrected with an explicit return type derived from the runtime status validator (no casts/fake values); final rerun pending. Shared runtime proof checks are unchanged.

Owned payment-state projection (PAY-003/PAY-004/PAY-018/PAY-019): atomic application committed locally as `8cd5228`. `getStatus` adds optional safe payment dimensions only when an attempt exists: explicit mock/simulation, created/paid, not-verified/synthetic verification, not-started/pending/applied finances, not-applicable fulfillment, and success only after exact applied ledger proof. Read-only shared evidence helper preserves receipt/application checks, avoiding weaker query-only proof. Quote creation/history DTOs stay unchanged; no-attempt owned status remains compatible. Ten new status controls pass within131 foundation cases. Original quote-only receipt status expectation failed once /120 controls, then updated for the intentional additive DTO; no old financial check removed. Actual source reviewer confirmed parity/ownership/privacy/false-success behavior, ran no tests. TypeScript/full verification pending. Disabled writes do not hide owned evidence. No public initiation, native payment flow, actual method or connected operation.

Atomic synthetic application final verification: TypeScript, full Convex25/457 and full Jest82 suites/435 passes/43 existing TODOs pass. No TODO removed, timeout increased or actual provider/connected operation performed. Source review confirmed no concrete defect; all execution parent-local.

Atomic application final backend checks pass: TypeScript and serial full Convex25/457, including121 foundation,14 customer projections and23 reset controls. All original legacy compatibility suites passed. Full Jest rerun is in progress. Parent ran checks; source reviewer confirmed no concrete defect and same-transaction semantics. No public initiation or actual provider/connected action.

Final application TypeScript passes after all test controls. Full serial Convex is running; all121 focused foundation cases passed before it. No source-review defect or unchecked financial side effect is being waived.

Application expansion passes: foundation121 cases (28 application additions), projection14 and reset23 local controls pass. Added matching-but-unapplied ledger refusal (not just foreign reference), unsafe held balance and two running deletion stages. Source TypeScript passed before final two test additions; final rerun pending. Complete broad checks remain pending. Source reviewer found no concrete defect, and parent supplied the suggested deletion-job evidence.

Internal atomic synthetic application (PAY-003/PAY-004/PAY-005/PAY-006/PAY-018): receipt foundation committed locally as `5af212d`. New private `applyMockReceipt` revalidates stored receipt/attempt/quote identity within the same mutation, refuses an occupied unapplied ledger reference, calls existing internal wallet credit with explicit stored owner/strict receipt metadata, and atomically commits one credit, receipt application pointer/timestamp, attempt processed marker and system event. Applied replay requires exact one matching completed deposit and original receipt metadata/timestamp proof; spent balances never trigger another credit. Current KYC revocation/suspension retains synthetic funds without domain fulfillment. Projection prep reproduced three mock-label failures / eleven controls; transaction metadata now explicitly marks mock/synthetic and current history rendering shows Simulated wallet top-up/Test funds. First24 new application cases and14 projection cases pass; expanded stale deletion-job controls from actual source review pending execution. TypeScript passed before final two test additions. Source reviewer found no concrete defect, confirmed installed SDK same-transaction nested semantics, ran no tests. No public initiation, actual money, real provider or connected operation; broad final checks pending.

Receipt foundation final verification: TypeScript, full serial Convex25/426 (93 foundation,23 reset) and security Jest97 passes/17 existing TODOs pass. One initial implicit-any TypeScript error was corrected by typing the existing deletion helper; final rerun passes. Actual source review found no concrete defect; parent ran tests. Last full Jest82/435/43TODO passed at reset commit `be7d287`. No real provider, connected operation, wallet credit or push.

Receipt source TypeScript passes after correcting one implicit-any error by typing the existing deletion preflight as MutationCtx. No cast/default bypass added. Full serial Convex verification is running. New feature cases are first-implementation evidence; no actual provider proof/financial application claimed.

Internal synthetic receipt foundation (PAY-003/PAY-004/PAY-006/PAY-018): reset compatibility committed locally as `be7d287`. Additive `paymentReceipts` records explicit mock/synthetic/synthetic_v1 identity, exact stored quote cents, paid outcome and pending application. Private trusted adapter entrypoint accepts only stored attempt ID; no public caller/authenticated client success claim or actual PayFast verification. Owner/quote/attempt/global order/receipt identity are checked; receipt/event/paid marker commit atomically, retries return the same receipt. No wallet credit, scheduler, native success or real transport. System audit actor is explicit, rather than falsely attributing completion to the customer. Pending receipt blocks account deletion at both preflights; foreign-owner control proceeds. All reset paths include receipts and financial-error refusal. First feature pass90, expanded focused116 pass (93 foundation and23 reset); no pre-existing defect reproduction claimed for new receipt feature. Actual source reviewer found no concrete issue, without tests. TypeScript/full checks pending; public initiation stays unavailable.

Synthetic reset slice final verification: TypeScript, full Convex25/398 and full Jest82 suites/435 passes/43 existing TODOs pass. Source review confirmed fixes; parent ran checks. No TODO removed or test timeout changed. No actual reset, provider request, connected configuration/deployment or push.

Synthetic reset final backend checks pass: TypeScript and serial full Convex25/398, including all21 reset and67 foundation cases. Actual source reviewer confirmed the final write/reset exclusion; no independent test execution. Full Jest compatibility rerun is in progress. Earlier failure evidence and multibatch limitations remain below.

Synthetic reset compatibility (PAY-004/PAY-005/PAY-006/PAY-018): global reference fix committed locally as `98752e0`. Three bounded reset definitions now include events before attempts and intents after attempts; old unbounded reset refuses any standalone intent/event/attempt before writes. Cleanup rethrows financial-table failure instead of proceeding to user deletion. Synthetic quote/attempt writes are unavailable while reset opt-in is active; owned status stays readable. Reproduced five initial failures / ten controls, then one fault-injection failure / fifteen controls and one reset-capability failure / 66 controls. Current focused 88 passes (21 reset, 67 intent/history/attempt). Source reviewer confirmed initial reset fixes, final gate follow-up pending; final TypeScript/full checks pending. Only in-memory synthetic execution: no actual database reset, connected configuration, deployment or push. Multibatch cleanup is not atomic; quiesce writers/drain work before any separately authorized reset.

Global reservation final checks: TypeScript, serial full Convex 25 files / 385 tests (46 refresh) and security Jest 97 passes / 17 existing TODOs pass. Independent source reviewer confirmed exactly two production insertion sites and both transactional guards, no tests run by reviewer. No real transport/connected operation/push.

Global order-reference reservation follow-up (PAY-003/PAY-004/PAY-005/PAY-018): internal synthetic constructor committed locally as `5e2b379`. Source audit found exactly two production attempt insertion sites; the legacy constructor lacked the global indexed reservation. Two local regressions reproduced duplicate insertion for occupied Easypaisa/mock references. Added indexed existence guard before insert, after legitimate active reuse. Five expanded cases pass in 46 refresh tests: both providers, competing legacy owners, mock-vs-legacy concurrency and rollback of stale retirement/pointers/jobs when replacement conflicts. Adjacent 111 tests passed before final three controls. Actual source reviewer confirmed both writers and guard atomicity, without tests/edits/network. Final TypeScript/full verification pending. No order-prefix assumption, provider I/O or connected changes.

Internal constructor final verification: TypeScript, serial full Convex 25 files / 380 tests (66 intent/history/attempt cases) and security Jest 19 suites / 97 passes / 17 existing TODOs pass. Source review confirmed no concrete constructor defect; parent ran checks. Full Jest 82 suites / 435 passes / 43 TODOs last passed at preceding isolation commit. No network, connected changes or push. Constructor reserves its reference atomically; audit every other attempt writer for the same global constraint before public lifecycle exposure. Reset definition gap remains next safe work.

Internal synthetic attempt constructor (PAY-003/PAY-004/PAY-006/PAY-018): previous isolation slice committed locally as `2f3a29d`. `internal.payments.beginMockAttempt` persists one stored-quote-bound mock attempt and event with owner/current KYC/environment checks, global order reservation, exact retry and fail-closed corruption handling. No caller amount, transport, financial application, scheduling or public initiation. Thirty new feature cases pass within 66 intent/history/attempt cases; no pre-existing defect reproduction claimed. Tests cover eight concurrent retries, competing keys, cross-provider reference occupation, invalid stored quotes, attempt corruption, access gates and zero money/job effects. Actual source reviewer found no concrete constructor defect; it ran no tests. TypeScript/full broader verification pending. Adjacent reset allowlists omit intent/events; fix definitions and local regressions before lifecycle exposure, with no actual reset execution. Account deletion already reads all providers' active attempt statuses; broader receipt/retention acceptance remains open.

Post-review verification: TypeScript and serial full Convex 25 files / 350 tests pass (41 refresh/compatibility and 17 admin). Full Jest final rerun is in progress. Actual source review confirmed the two additional admin fixes; original failures remain recorded below.

Source review with actual filesystem/tool access identified two further isolation gaps before any mock writer exists: both V2 admin lists filtered provider after bounded global reads, and dashboard revenue counted paid mock bookings. Five new regressions failed (four hidden-row windows and revenue 123 instead of 100), then all 58 focused cases passed after provider predicates moved into index ranges. Reviewer confirmed fixes from source; it ran no tests. Final TypeScript passes; full Convex rerun is in progress. Full Jest 82 suites / 435 passes / 43 existing TODOs passed before these last admin query changes; rerun remains pending. No real provider/deployment/push operation.

Attempt compatibility final backend checks pass: TypeScript; serial full Convex 25 files / 345 tests, including 41 refresh/compatibility and 12 admin cases. Full Jest compatibility rerun running; latest security subset 97 passes / 17 existing TODOs. No mock writer/receipt/application enabled. Preserve globally unique order identity in the next constructor; do not activate native/mock finances before retention and explicit synthetic presentation.

Attempt format final source typecheck passes after legacy runtime narrowing; security Jest last run 97 passes / 17 existing TODOs. Full serial Convex running after final retry/debug guard refinements. Focused 53 cases include global order collision and callback schedule/pointer preservation. Legacy active/debug readers now require actual stored hosted fields; no fabricated native values. No mock constructor/receipt/application exists yet. Preserve this boundary until the next separately tested synthetic writer slice.

Attempt compatibility/isolation slice (PAY-003/PAY-004/PAY-005/PAY-018/PAY-019): quote history committed locally as `70a7f12`. Existing attempt table now permits distinct `mock` provider, optional native intent/environment/minor-unit links and optional hosted-only token/return fields; no mock writer/receipt/application API enabled. Initial optional-field TypeScript run exposed 15 legacy return-field errors. Five behavioral failures / 31 controls reproduced legacy interpretation of mock rows; typed runtime provider/hosted guards address financial application, lookup, tokens, inquiry/scheduling and bookkeeping. Provider-scoped indexes filter before bounded active/history reads. A separate admin list mock-volume case reproduced one failure / 11 controls, fixed with the existing provider/status/time index. Current 53 focused passes cover native absent-hosted fields, callbacks with unchanged money/pointers/jobs, forced-retry pointer isolation, active legacy visibility and cross-provider order collision fail-closed. TypeScript passed before final small changes; final broad verification pending. Shared order references remain globally ambiguous-on-duplicate; future mock writer must reserve a unique reference before insert. Receipt/obligation/native work remains pending.

Quote history final serial verification passes: TypeScript, full Convex 25 files / 333 tests (36 intent/history cases), security Jest 97 passes / 17 existing TODOs. Prior two cold-load timeouts resolved with serial execution, without increasing timeouts. Foreign cursor reuse exposes no foreign quote. Next: compatible provider-attempt format before mock receipt/application; retain hosted legacy readers and explicit mock/real separation. No provider operation or full migration completion.

Bounded owned quote-history slice (PAY-003/PAY-018/PAY-019): intent foundation committed locally as `3fcb47e`. New `payments.listMyHistory` uses owner index, descending cursor pagination, explicit integer page size 1..50 and safe quote views; disable does not hide owned history. Initial 35-case focused suite passed. TypeScript then caught two test cursor inference errors; explicit generated `FunctionReturnType` annotation added. A later 36-case run overlapped TypeScript/Jest and had two cold first-load timeouts / 34 passes (all history/cross-owner cursor cases passed); retain failure and rerun full Convex alone after checks drain, without changing timeouts. Final verification pending. No financial application or transport added.

Synthetic foundation full compatibility rerun: Jest 82 suites / 435 passes / 43 existing TODOs. Together with TypeScript and Convex 25 files / 324 passes, intent-only slice is locally verified. No transport/receipt/application/native acceptance is implied. Next bounded owned intent history can proceed independently while attempt/receipt compatibility and retention are prepared.

Synthetic intent foundation final verification: TypeScript, full Convex 25 files / 324 cases, security Jest 97 passes / 17 existing TODOs. All 27 new intent cases included; balances/holds/legacy records unchanged and network denied. M02/PAY-003/PAY-004/PAY-006 are IN_PROGRESS for this limited foundation, not complete. M01 remains IN_PROGRESS independently; real providers, receipt/application, native flow, obligation retention and connected/device acceptance remain pending.

M02 synthetic intent foundation (PAY-003/PAY-004/PAY-006/PAY-018): IPN slice committed locally as `dae347b`. New typed wallet-topup quote persists safe integer PKR cents, authenticated/KYC owner and immutable request identity; concurrent exact retry creates one intent and one creation audit event. Creation requires two explicit synthetic flags, a known development environment and `dev:` binding. Safe owned status remains readable after disable. Capabilities explicitly report initiation unavailable: no attempt/receipt, wallet credit, native mock flow or provider method yet. Twenty-seven focused cases and TypeScript pass; security Jest 97 passes / 17 existing TODOs; full Convex running. API declaration generated offline using installed template and existing module set plus two new modules, preserving component declarations. Initial CLI-helper import failed on missing `@sentry/node` before writes; no dependency change or connected codegen. Retention/obligation integration must precede receipt application. Next: synthetic receipt/attempt/application vertical slice, preserving all M01/provider/device gates.

IPN URL slice final verification: TypeScript passes; full Convex 24 files / 297 tests, including all 15 lookup cases; security Jest 97 passes / 17 existing TODOs. Read/cancellation errors stop before inquiry or financial writes. URL authenticity, pre-claim amplification and actual provider compatibility remain open. Next: independent synthetic intent/immutable quote foundation; no real provider activation or transaction.

IPN URL network-bound slice (PAY-005/PAY-008/PAY-018/PAY-019, SF-10): seat cleanup committed locally as `55e207c`. Reproduced seven callback lookup failures / two controls; now refuses credential-bearing/nonstandard-port URLs, redirects and oversized declared/streamed bodies, checks status before reading and cancels/refuses beyond 64 KiB actual decoded response bytes. Thirteen focused plus 30 neighboring inquiry cases passed before adding read/cancellation-error controls from excerpt review. TypeScript/full Convex pending; security Jest 97 passes / 17 existing TODOs. No actual network request: HTTP fetch and Node inquiry both mocked. Pre-lookup amplification, authenticated callback/path/allowlist contract, provider compatibility with refusal and actual usage remain OPEN; local limit is not provider SLA. Next safe independent work: provider-independent synthetic intent foundation; real method transport remains disabled/gated.

Seat notification slice final local verification: TypeScript, full Convex 23 files / 282 tests (all six notification cases), security Jest 97 passes / 17 existing TODOs. Second-type overflow preserves first-type notifications and financial schedules unchanged. Next: optional IPN URL redirect/body boundaries; this is separate from its unresolved pre-lookup request amplification/authenticity contract. No connected testing or deployment.

Seat payment notification read slice (PAY-005/PAY-018/PAY-019, SF-11): administrative decisions committed locally as `8363115`. Replaced all-payer-history cleanup with an additive owner/intent/type/status index, exact canonical string identity and 512-row per-type bounded cleanup; overflow explicitly requires review and atomically rolls back hold/roster/intent/notification/scheduled changes. Two initial local bound assertions failed before implementation (not a measured production read-limit failure). Five focused cases and 38 adjacent funding cases passed before adding second-type rollback control; full Convex rerun pending. TypeScript and security Jest 97 passes / 17 existing TODOs pass. Distinct excerpt review had no tools; requested second-type rollback control added. Separate room join-request scan remains unbounded; total transaction bytes/billing and historical nested-index rollout remain open. No full SF-11 or M01 closure.

Withdrawal decision slice final local verification: TypeScript passes; full Convex 22 files / 276 cases; full Jest 82 suites / 435 passes / 43 existing TODOs; security Jest 97 passes / 17 existing TODOs. All 33 decision cases included. No further failures remain in this slice; M01/domain read bounds and provider-independent architecture remain open. Historical writer inventory and actual bank evidence are unchanged release gates.

Team refund slice committed locally as `64bb6b9`. Administrative withdrawal decisions (PAY-005/PAY-015/PAY-018) reproduced 15 failures / 3 controls before correction. Both decisions now check exact safe positive PKR amount, valid available balance and compatible reservation timestamp/status; rejection returns actual cents once, unreserved approval subtracts exact cents, reserved approval does not debit again. Shared wallet arithmetic extracted unchanged to `convex/walletMoney.ts`. Initial expanded 27 decision cases pass; six historical currency/orphan/contradictory-marker controls added, final broad verification pending. Security Jest 97 passes / 17 existing TODOs. Existing unmarked legacy semantics are retained, not proof that all historical records were never deducted; historical writer/deployed data inventory remains a release gate. Approval still records the existing internal withdrawal decision, not bank-transfer evidence. Next: bounded notification reads in financial confirmation. No connected operation or push.

### Execution checkpoint — 2026-11-26 (Asia/Karachi)

Legacy team refund slice (PAY-005/PAY-014/PAY-018): 12 focused behavioral cases, TypeScript and security Jest 97 passes / 17 existing TODOs pass; full Convex 21 files / 243 passes. Seven original refund failures and one later cents-summary failure were reproduced and corrected. Exact owned completed original payment is mandatory; shared refund primitive enforces currency, precision, remainder and immutable retry identity. Missing/ambiguous/partially refunded history requires financial review. Bulk rejected-challenge repair still has an unbounded challenge scan (SF-11 open). Inquiry work committed locally as `0cc0d6d`. Follow-up tracing found the broadcast refund helper has no callers; do not describe it as an active refund exploit. Next active boundary: administrative withdrawal reservation release. No push, deployment or provider operation.

Inquiry final compatibility result: Jest 82/82 suites / 435 passes / 43 existing TODOs. Together with TypeScript and Convex 20 files / 231 passes, current local inquiry slice is verified; SF-10/M01 remain IN_PROGRESS for specified remaining boundaries. Next: original-payment integrity in direct legacy team refund helper, then financial read bounds. No push/deployment/provider transaction.

Inquiry slice final backend verification passed: TypeScript; full Convex 20 files / 231 cases; security Jest 19 suites / 97 passes / 17 existing TODOs. Full Jest compatibility rerun running. Thirty inquiry cases include all review/race additions; no timeout/test budget relaxation. Optional provider-URL fetch and actual provider/device acceptance remain open. Next actionable investigation: legacy team refund still writes balance/ledger directly rather than using the original-payment refund guard; reproduce before correction, then remaining bounded financial reads. No production relevance/deployed version assumed.

Inquiry final review expansion: first broad run TypeScript and Convex 20 files / 216 passes before added race controls. Independent excerpt reviewer identified timeout bounds and overlapping generation response risk; added pending-after-paid test reproduced loss of stored paid receipt/evidence (1 failure / 15 controls), now preserves the entire paid record on nonpaid hints. Local timeout budget is explicitly 1..120000ms (default25000), lease margin10000, with safe derived expiry; invalid bounds cause zero writes/calls. Self-review separately reproduced early-job lost continuation after foreground due-time change (1 failure / 23 controls); optional `reconcileScheduledAt` and expected-due scheduling reserve one future job and rearm early workers without another inquiry. Expanded 30 cases pass, including eight scheduled workers -> one inquiry/one future job, invalid attempts and late evidence preservation. Security Jest 97 passes / 17 existing TODOs. Final TypeScript/full Convex pending. Existing first failure/pass histories above retained; no full SF-10/M01 closure.

Latest local team commit `3ecb793`. Inquiry ownership/claims IN_PROGRESS (PAY-005/PAY-008/PAY-018/PAY-019): mocked transport reproduced four unauthenticated/cross-owner refresh failures, then three amplification/paid-retry failures (8 concurrent requests made 8 inquiries; repeat made 2; paid made 1). Public refresh now requires authenticated owner resolution; callbacks retain internal-only lookup. All inquiry entrypoints share an atomic generation lease/cooldown and one response parser; paid/processed rows do not call provider. Additive optional claim fields preserve old rows. Legacy five-second post-inquiry backpressure is separate from unchanged scheduled 10min/30min/7day policy and future PayFast method policy. Timeout lease follows actual configured transport timeout plus local margin; stale cleanup cannot release a newer generation. Further tests reproduced missing pending-job continuation/exhaustion (2 failures); bounded continuation now retains six-retry chain. Expanded 15 cases pass with a mocked Node transport and global network-denial assertion, including HTTP callback/return, late expired credit and failure cleanup. Security Jest 97 passes / 17 existing TODOs; TypeScript/full Convex pending. Optional provider-URL IPN lookup fetch remains separate amplification/redirect review; no complete SF-10 closure claimed.

Team slice final verification: TypeScript passed; full Convex 19/19 files / 201/201 tests passed after conflicting-resolution correction. Security Jest 19 suites / 97 passes / 17 existing TODOs passed. Independent review scope was excerpts only. Next inquiry investigation found public sync lacked owner authentication (not yet reproduced/fixed); a separate mocked transport regression is prepared. No change to provider/runtime/financial authorization boundaries outside local source.

Team review checkpoint: full Convex 19 files / 200 passes before final review expansion. Independent excerpt-only reviewer raised extra/conflicting resolution alongside canonical capture; reproduced 1 failure / 15 controls, then corrected indexed exact-one capture proof. Final focused team 16/16 passes. Final TypeScript/full Convex pending. Existing history is never rewritten to manufacture proof; ambiguous history remains review-only. Next after commit: shared inquiry claim amplification and remaining M01 boundaries.

Latest local purpose commit `f653512`. Team provider hold slice IN_PROGRESS (PAY-005/PAY-010/PAY-018): valid regression 7 failures / 1 control; bare provider label, wrong/mixed/unrelated purpose, USD, revoked KYC and rounded 14.99 accepted. Shared indexed legacy funding reader replaces duplicate room/seat/walk-in checks and enforces the same unique owned completed deposit/PKR/precision/purpose links for team finalization. Team checks current KYC and exact stored challenge/side/amount, returning safe non-held results while incoming credit remains available. Follow-up reproduced fake held-marker acceptance (1 failure / 11 controls); actual original hold and resolution evidence now required on replay. Twelve focused cases and 78 adjacent cases passed before final three resolution controls; TypeScript/security Jest 97 passes / 17 existing TODOs passed. Final full Convex and expanded verification running; no actual provider proof/transaction/deployment or policy change claimed.

Checkout isolation final compatibility rerun: Jest 82/82 suites, 435 passed / 43 existing TODOs. Combined with final TypeScript and Convex 18 files / 185 passes above, local slice is verified. Next: team provider hold funding linkage/current KYC and shared inquiry claims. Migration remains IN_PROGRESS; provider contracts and restricted acceptance remain gates.

Checkout isolation final backend checks: TypeScript passed; full Convex 18 files / 185 tests passed. Sticky review/preserved prior fulfillment included. Security Jest 19 suites / 97 passes / 17 existing TODOs. Full Jest compatibility rerun underway. No published sensitive changes, connected operations or change to refund/payout policy.

Latest local create commit `ea17955`. Checkout purpose isolation IN_PROGRESS (PAY-005/PAY-008/PAY-018): valid reproduction 9 failures / 5 controls after correcting missing skill setup in historical fixture. Query and attempt mutation now reject mixed/malformed purposes and booking/top-up coupling before writes. Stored room/walk-in/seat finalizers also refuse ambiguity. Complete verified new funds remain wallet credit; existing paid financial history is preserved without new credit or fulfillment. Review is sticky across payload edits, never an automatic purchase selector. Expanded 20 cases pass; adjacent create/walk-in/recovery 61 passed before final expansion; security Jest 97 passes / 17 existing TODOs. One fixture literal type error corrected; final TypeScript/full Convex pending. Independent excerpt review had no filesystem/tools; source inspection confirms processedAt writes only paid handling, with no fabricated historical proof. Separate team-hold linkage and shared inquiry claims remain pending.

Create slice final verification: TypeScript passed; full Convex 17 files / 165 passes; security Jest 19 suites / 97 passes / 17 existing TODOs. Expanded 38 domain cases cover independent excerpt review findings (legacy fields/free defaults: six original failures), exact-balance capped quote and a final self-review team-mode omission (one original failure). All corrected, with no historical backfill. Four resumed test fixture type errors were corrected using validated IDs before the final passing TypeScript run. Reviewer could assess supplied excerpts only; parent ran tests. M01 remains IN_PROGRESS. Next actionable: checkout purpose isolation and inquiry claims; no push under DEC-015.

Latest legacy evidence commit `22f4b5e` (local only). Create totals/quote replay slice IN_PROGRESS: 12 assertions initially failed (11 inconsistent inputs accepted; Infinity already safely rejected as insufficient balance), then two independent priced-zone cases reproduced capped-quote replay conflict/provider overcharge. Existing whole-PKR rounding formula and pricing-cap policy preserved. New optional request financial identity records original inputs only for new rooms; retries bind original context and charge persisted server total. Internal provider creation/debit now atomic; genuine excess remains wallet credit. Expanded 27 domain + 2 recovery cases pass, including changed live venue price on retry and rollback after prior funding was spent. Typecheck/security checks running. No historical backfill or provider operation.

Legacy evidence final checks: TypeScript passed; full Convex rerun alone passed 17 files / 135 tests; security Jest 19 suites / 97 passes / 17 existing TODOs. Prior full run alongside TypeScript: 134 passes / one first-admin cold-transform timeout; retained as failed, no timeout change. Distinct self-review traced every provider-update caller, removed expected-value substitutions, checked direct-response provenance, exact amounts, alias consistency, independent receipt identity, indexed atomic reuse checks and paid-history preservation. This remains a local conservative refusal boundary; actual contracts and deployed applicability unverified. Next: inquiry claim amplification, safe diagnostics/logging, remaining M01 numeric/domain constraints, then independent payment core.

Latest admin diagnostic commit `135acb6` (local only). Legacy verification slice IN_PROGRESS: original 12 failures / 1 control; two receipt identity regressions separately reproduced. Added conservative direct server-inquiry evidence gate, exact amount/PKR/order/final status/independent transaction ID, successful HTTP requirement and atomic provider/reference collision quarantine. Expected snapshot/request/inbound values cannot supply financial proof; finalize/IPN substitutions removed. Twenty expanded cases pass; neighboring late-payment/walk-in recovery passed with explicit complete synthetic facts. Security Jest 19 suites / 97 passes / 17 existing TODOs passed. Full regression/typecheck pending after final changes. Actual field/merchant/environment/receipt contracts remain blocked, unknown responses require review (DEC-018). No provider transaction/deployment/history rewrite.

Latest owner wallet commit `1b69cee` (local only). Admin diagnostic slice locally verified: Better Auth local component harness exercises actual session/role gates; page export typo corrected before valid 5-failure / 3-control baseline. Five payment surfaces now use shared display-only diagnostics and runtime response validators; raw callback bodies/text excluded. Safe codes/reconciliation IDs remain; duplicate detail references explicitly require review. Expanded 11 admin + 11 customer = 22 Convex passes; TypeScript passes; adjacent Jest 20 suites / 98 passes / 17 existing TODOs. Distinct self-review traced active admin consumers, confirmed selected business identity/amount evidence remains, and checked no auth/financial writes changed. Next: provider verification/callback authority and bounded inquiry scheduling; full migration remains IN_PROGRESS.

Latest matchroom authority commit `fc42e02` (local only). Owner wallet projection slice verified locally: original 2 failures / 7 controls; final expanded 11 projection + 20 withdrawal = 31 Convex passes. TypeScript passed; security Jest 19 suites / 97 passes / 17 existing TODOs after replacing two obsolete source-string contracts, retaining their failed run. Metadata is allowlisted, diagnostics use fixed codes, masked phone/source/method validated. Legacy history is bounded and explicitly refuses oversize; page truncation remains visible, full history pagination pending. Distinct self-review traced native wallet fields, kept support identifiers/masked phone and verified no financial writes. Admin DTOs and broader M01/domain requirements remain open.

Matchroom authority final checks: TypeScript passed after runtime seat return validators; focused Convex 4 files / 32 passes and five adjacent security Jest suites / 42 passes. Distinct self-review traced public and internal create/seat callers, checked stored-purpose authority, inherited actor isolation, exact funded amount, current KYC, bounded unique ledger links and preservation of late genuine credits. No gateway removed or provider authenticity claim made. Next: remaining owner/admin payment projections and broader monetary/domain constraints.

Latest refund commit `033865e` (local only). Matchroom authority slice IN_PROGRESS: fixed missing enabled-game test fixture before valid reproduction (4 failures / 1 legitimate wallet control). Public create/seat provider references rejected; internal create reads stored funded purpose, validates owner/amount/PKR/KYC and source collisions. Internal seat checks booking funding linkage and KYC. Expanded 8/8 local cases pass, plus neighboring recovery 2/2 with explicit verified-player fixture. This is legacy linkage only, not provider authenticity; typed intents/quotes and other domains remain pending. Typecheck running; return validators added to seat endpoints.

Refund final verification: TypeScript passed after typing the shared context; Jest 82/82 suites, 435 passed / 43 existing TODOs; full Convex 14/14 files, 91/91 tests. Distinct self-review traced both refund callers, historical metadata variants, exact replay before remaining-balance checks, anomaly/pending refusal, owner/currency/type checks and indexed bounded history. No existing record rewritten or provider workflow claimed verified. Next: public matchroom source authority, legacy finalizer linkage and remaining DTO boundaries.

Latest reset commit `7b726c7` (local only). Refund slice IN_PROGRESS: 9 original failures reproduced, then fixed original payment identity/remainder atomically; 17 expanded cases pass and full Convex 14 files / 91 tests pass. Historical room-specific index replaces recent-250 search. Missing or ambiguous source evidence requires financial review; paid flags/fallback arguments never create financial evidence. Three refund-link indexes and one owner/room index are additive; no historical writes or connected schema push. TypeScript passed before final context typing; final typecheck and Jest running. Gateway refunds and other M01 findings remain open.

Reset slice verification: TypeScript passed; full Convex run alone passed 13 files / 74 tests; full Jest run passed 82 suites / 435 tests, with 43 existing TODOs. Nine reset tests include protected resource-state retention; six customer projection cases preserve both allowed team hold outcomes. Earlier parallel run recorded a cold-transform timeout and two stale source-string contracts; separate full reruns passed without timeout changes after aligning those contracts with the hardened behavior. Distinct self-review checked guard coverage at each destructive entry and helper, with production refusal before writes. No connected reset or deployment occurred. M01 remains IN_PROGRESS; refund limits and other boundaries remain open.

Latest committed customer DTO slice `5b683d120ea36d7ecee797fd59742ec22ab5aa4b`: typecheck passed and 25 adjacent Jest checks passed. Reset slice IN_PROGRESS: in-memory regression 7 failed / 1 control passed before guard; shared `assertSyntheticDataResetAllowed` now protects dev/full/protected orchestration and destructive batch/resource helpers. Production target/environment/deployment always refused; unknown binding or missing explicit synthetic opt-in refused. Test/local/dev environment plus dev binding and opt-in required; existing confirmations/tokens remain. All 8 reset cases pass, including synthetic-only deletion control; no connected reset executed. Placeholder flag defaults off. Typecheck running after explicit return validators. Next: original refund remainder and outstanding privacy/domain constraints.

Customer DTO typecheck passed, including existing native consumers. Self-review traced all `getCheckoutStatus` callers and verified that legacy instructions/recovery fields remain while token/raw payload/text fields are excluded from history/status. Money writes unchanged. Remaining admin/raw diagnostic surfaces explicitly retained as unfinished SF-08 work.

Latest commit `845144a7ea22a4ad29e29f2ab3294ab60dbac4fc`: walk-in authority, local only. Customer projection slice reproduced 2 failures / 2 controls passed: raw payment history and arbitrary provider text/instructions. History now has an explicit runtime-validated field allowlist; status exposes only known instruction/state values, omits raw provider description, normalizes finalized room IDs and retains safe recovery fields. Focused projection/recovery 6/6 pass; projection rerun after return-validator addition 4/4 pass. Typecheck pending. SF-08 remains IN_PROGRESS for admin/diagnostic/history-neighbor surfaces; no broad privacy closure claimed. Next actionable: production reset safeguards and remaining refunds/projections.

Walk-in slice typecheck passed after retaining the literal inquiry source in its fixture. Distinct self-review checked public rejection before any create write, internal stored-context authority, owner/KYC, deposit identity and historical source idempotency; 14 focused Convex and 34 adjacent Jest checks pass. No provider authenticity gap was silently treated as solved.

Latest commit `15973bdd15aee8635fdab6256b8237d8a498de86`: withdrawal identity/retry, local only; typecheck and 37 focused cases passed. Walk-in slice current-tree: initial fixture omitted required `zoneOwnerUid`; corrected before valid reproduction (2 failures / 5 controls passed). Public source input now rejected; legacy internal finalizer requires a unique matching stored Easypaisa top-up and completed linked ledger deposit, uses persisted walk-in context, checks owner/KYC and source-purchase collisions. This is legacy linkage hardening, not a new verified PayFast receipt contract. Focused walk-in/recovery/critical journeys 14/14 passed; 34 adjacent Jest checks passed. Typecheck pending. No active gateway removed; provider verification gaps SF-04/05 remain open. Next actionable: refund original-operation/remainder and reset/projection boundaries.

Latest committed wallet slice: `85be8b071fd760610cb26d48e1d640ee16834891` (local only). Withdrawal follow-up: reproduced 3 failures / 15 passes (whole-balance retry, same-suffix different destination, precision rounding). Enforced exact monetary inputs and full destination identity, moved balance sufficiency after exact-retry lookup, preserved atomic reservation and keyless compatibility. A new historical missing-destination test first failed, then was corrected to refuse ambiguous retry without another reservation. Keyless lookup reads a time-indexed recent window, fails closed above 100 rows, and never uses a truncated set as proof of no duplicate. Focused withdrawal+wallet result: 37/37 pass; typecheck pending. No eligibility, clearing, payout timing or fee policy changed. Next: walk-in funding authority and refund remainder.

Wallet slice verification at 20:44 PKT: TypeScript exit 0; Jest 82/82 suites, 435 passes, 43 todo; Convex 10/10 files, 39/39 passes. Distinct self-review traced all financial primitive callers, target precedence, historical resolution metadata, duplicate references, bounded remainder rejection and multiple genuine payments against one purchase. No actual provider/connected operations. Next actionable work: extend withdrawal immutable-request/whole-balance retry tests, then walk-in authority, refund remainder, safe projections and production reset safeguards. M01 remains IN_PROGRESS; no full migration completion claim.

Current implementation commit: `1214ae0c7741282d94973788aff7d9cf03f4daba` (baseline portability and withdrawal KYC). Local only under DEC-015; no push/deployment. Next wallet slice IN_PROGRESS: operation identity, explicit internal target, finite checked PKR amounts, exact cent arithmetic, original hold remainder and safe generic-debit compatibility rejection. One additive nested metadata index preserves old hold links without rewriting rows. Original regression 9 failed / 3 passed; first neighboring run exposed separate real payments sharing one room charge. Corrected charge identity to domain purchase while retaining strict deposit attempt identity; 14/14 recovery/wallet tests then passed. Expanded adversarial suite 17/17 passed (concurrency, historical source, anomaly preservation). Full checks running; refund remainder, walk-in, projections, reset protections and other M01 acceptance still pending.

2026-11-26 20:38 PKT verification: TypeScript passed after explicitly handling nullable test date conversion; Jest 82/82 suites, 435 passed, 43 todo; Convex 9/9 files, 22/22 tests. These runs include KYC hardening and baseline test portability. M00 baseline validation VERIFIED (dependency audit failed and retained, rather than waived); M01 remains IN_PROGRESS. New next-slice wallet regression `walletIntegrity.test.ts` independently reproduced 9 failures / 3 passes before wallet invariant changes; it was added after the 22-test broad run and is not represented by that pass. No downstream financial work proceeds on these failing primitives.

Baseline results at application source `db036d6be3769a0367901f7ce28b7a13df24d908`: locked install completed (1,254 packages, 11 minutes; manifest/lockfile unchanged), TypeScript passed. Jest initial run: 79 suites passed / 3 failed; 431 passed / 4 failed / 43 todo. Three source-reading helpers assumed LF checkout; normalizing CRLF fixes all 27 focused tests without changing assertions or application code. Convex initial run: 13 passed / 2 failed (cold-transform 5-second timeout; stale fixed October 1 schedule). Relative Karachi date four days ahead fixes stale fixture; focused critical journeys then passed 5/5 including original timeout case without changing timeout. Initial dependency audit exited 1: 52 advisories (4 critical, 24 high, 22 moderate, 2 low); no dependency upgrade performed. Audit remains a release gate requiring scoped investigation. M00 baseline evidence established; broad verification after portability fixes pending.

M01 / PAY-005 / PAY-018: IN_PROGRESS. Withdrawal boundary regression first had a fixture error (`zone_admin` instead of schema `zone`), corrected before drawing conclusions. Valid reproduction: 4 failed / 3 passed against original boundary. Existing KYC guard added at reservation mutation; focused result 7/7 passing, including rejection with unchanged user/ledger/notification state and verified-owner exact retry. New suite `convex-test/withdrawalBoundary.test.ts`; application change `convex/wallet.ts`. Typecheck and broader review pending; no security finding marked fully closed. Potential production relevance is unverified; no deployment authorized or performed.

M00 / PAY-001 / PAY-021: IN_PROGRESS. Founder implementation authorization is recorded in DEC-014. Current branch `feature/payfast-gateway-migration`; initial local and remote HEAD `db036d6be3769a0367901f7ce28b7a13df24d908`; `git merge-base --is-ancestor ed173e603ed6a9cca9a7a9b934411821bc78f589 HEAD` exited 0. Workspace `D:\matchhai_payfast`, expected origin, initially clean tree, root AGENTS.md only. Canonical documentation and Convex guidelines reviewed. Node `v24.22.2`, npm `11.19.1`; dependencies initially absent. `npm ci --ignore-scripts --no-audit --no-fund` started using the unchanged lockfile; lifecycle scripts disabled. Baseline checks pending install completion. No application code, connected configuration, provider transaction, native build or deployment changed.

Confidentiality: repository visibility verified PUBLIC; new sensitive findings/evidence must remain local under DEC-015. No push performed. Independent reviewer session lacked filesystem tools and supplied no review evidence; use a distinct self-review pass until tool-enabled independent review is available. Next: finish install, run safe local baseline checks, then reproduce and address M01 financial boundaries. All provider/device/retirement gates remain open.

Allowed status values: `NOT_STARTED`, `IN_PROGRESS`, `BLOCKED`, `IMPLEMENTED`, `TESTING`, `VERIFIED`, `COMPLETED`. Start IN_PROGRESS when real work starts; code written is IMPLEMENTED, executing checks TESTING, passing recorded acceptance VERIFIED, reviewed obligations closed COMPLETED. A failed integrity check remains TESTING or BLOCKED with the actual result; never VERIFIED. A parent cannot complete while required children/evidence are blocked.

Small = localized change/review; Medium = several functions or one flow; Large = cross-layer accounting/concurrency/regression; Conditional = missing provider/operational details prevent responsible estimation. These are relative engineering estimates, not numerical delivery promises. Engineering-day estimates need complete contracts and measured team velocity; external wait time excluded.

Rollback classes: A compatible code/UI revert; B disable new behavior while retaining expanded schema/readers/evidence; C stop initiation while preserving accepted-payment recovery; D separately authorized audited compensating recovery, never deletion/reversal of valid history.

Every record below carries the requested fields. Exact source paths/functions and proposed additions are in [inventory](02_DEPENDENCY_INVENTORY.md) and [plan](01_IMPLEMENTATION_PLAN.md); full requirements/tests are incorporated through [architecture](05_ARCHITECTURE.md), [security](03_SECURITY_FINDINGS.md) and [test inventory](07_TEST_INVENTORY.md). Associated SHA means an actual future implementation commit, not this documentation commit; record it in a subsequent update to avoid self-reference.

## PAY mapping

| Task ID | Primary milestone | Description | Current status |
| --- | --- | --- | --- |
| PAY-001 | M00 | Repository audit and implementation baseline validation | VERIFIED |
| PAY-002 | M04 | Provider capability and official contract closure | BLOCKED |
| PAY-003 | M02 | Provider-independent service and typed contracts | IN_PROGRESS |
| PAY-004 | M02 | Incremental additive schema and compatibility | IN_PROGRESS |
| PAY-005 | M01 | Financial hardening and processing extraction | IN_PROGRESS |
| PAY-006 | M02 | Secure configuration and isolated migration QA | IN_PROGRESS |
| PAY-007 | M03 | Native shared interface and mock integration | IN_PROGRESS |
| PAY-008 | M02 | Verification, callback intake and atomic application | IN_PROGRESS |
| PAY-009 | M03 | Wallet top-up vertical slice first | IN_PROGRESS |
| PAY-010 | M05 | Matchroom seat and host-create payments | IN_PROGRESS |
| PAY-011 | M05 | Team-side and authorized walk-in journeys | IN_PROGRESS |
| PAY-012 | M04 | Raast RTP and QR umbrella | BLOCKED |
| PAY-012A | M04 | Verify RTP contract and availability | BLOCKED |
| PAY-012B | M04 | Verify QR contract and availability | BLOCKED |
| PAY-012C | M04 | Implement approved native RTP | BLOCKED |
| PAY-012D | M04 | Implement approved native QR | BLOCKED |
| PAY-012E | M07 | Validate Raast lifecycle and reconciliation | BLOCKED |
| PAY-013 | M04 | Native PayFast Easypaisa, JazzCash and bank methods | BLOCKED |
| PAY-014 | M06 | Refund, reversal, reconciliation and settlement operations | IN_PROGRESS |
| PAY-015 | M05 | Zone finance and withdrawal compatibility | IN_PROGRESS |
| PAY-016 | M06 | Super Admin financial investigation | IN_PROGRESS |
| PAY-017 | M08 | Final complete direct Easypaisa retirement | IN_PROGRESS |
| PAY-018 | M01 | Continuous security and financial integrity validation | IN_PROGRESS |
| PAY-019 | M02 | Convex usage controls and measurement | IN_PROGRESS |
| PAY-020 | M07 | Actual sandbox UAT and Test Order ID | BLOCKED |
| PAY-021 | M00 | Continuous app regression validation | TESTING |
| PAY-022 | M08 | Production migration and rollback readiness | IN_PROGRESS |
| PAY-023 | M08 | Founder approval and release readiness | NOT_STARTED |

Cross-cutting PAY-018 starts M01, PAY-019 M02 and PAY-021 M00; each continues every changed milestone, consolidating M07. PAY-009 spans mock M03 and real sandbox M04. Method adapters depend on the completed mock slice, not an already-working real method: the first approved adapter plus PAY-009 jointly establishes real sandbox top-up, avoiding a dependency cycle. PAY-004 introduces later purpose/refund/settlement structures only when M05/M06 need them. PAY-015 starts compatibility M05 and operational evidence M06. PAY-017 replaces/disables earlier but finally retires in M08. PAY-022/023 prepare M08 and execute production only under M09 authorization. PAY-012 is an umbrella with five required child records. PAY-013 separately gates each method via method-specific tests.

## Milestone records

### M00 — Workspace setup and baseline validation

- Task ID: `M00` (milestone); mapped PAY tasks: PAY-001, PAY-021.
- Milestone: 00. Description: Workspace setup and baseline validation. Priority: P0.
- Dependencies: Explicit implementation-chat authorization.
- Required inputs: Pinned branch/source, guidance, safe test environment.
- Responsible role: Architect / QA.
- Estimated engineering effort: Medium.
- Affected files: AGENTS.md; package.json; .github/workflows/ci.yml; dependency/test inventory; full mapped task paths below.
- Implementation requirements: Revalidate branch/ancestry/status and safe baseline tests; administrative clone already done, not application baseline testing.
- Acceptance criteria: Actual baseline results recorded without provider/deployment side effects.
- Required tests: MIG-001; REG-*; PERF-001; exact scenarios in test inventory.
- Security considerations: No other workspace changes, secret dumps or implicit Convex deploy.
- Rollback strategy: A as defined above and in rollout runbook.
- Current status: `VERIFIED`.
- Blockers: Local baseline established; dependency audit has 52 advisories including 4 critical and remains a release blocker. Connected usage/device/provider validation remains separately gated.
- Completion evidence: Initial failures and successful local reruns recorded in execution checkpoints; TypeScript, 82 Jest suites and 9 Convex suites passed after baseline portability/KYC slice.
- Associated commit SHA: `1214ae0c7741282d94973788aff7d9cf03f4daba`.

### M01 — Existing financial security hardening

- Task ID: `M01` (milestone); mapped PAY tasks: PAY-005, PAY-018.
- Milestone: 01. Description: Existing financial security hardening. Priority: P0.
- Dependencies: M00.
- Required inputs: SF-01–09 and SF-13, valid current flows.
- Responsible role: Fintech / security / Convex.
- Estimated engineering effort: Large.
- Affected files: convex/wallet.ts; convex/zoneWithdrawals.ts; convex/zoneAdminBooking.ts; convex/matchrooms.ts; gateway/reset modules and tests; full mapped task paths below.
- Implementation requirements: Prioritize reference poisoning, direct KYC and walk-in source authority; numeric/original-operation/DTO defenses.
- Acceptance criteria: P0 write-boundary cases verified without business-policy drift.
- Required tests: SEC-*; FIN-*; WD-*; WALK-*; exact scenarios in test inventory.
- Security considerations: Failed integrity stops dependent work.
- Rollback strategy: B/D as defined above and in rollout runbook.
- Current status: `IN_PROGRESS`.
- Blockers: Optional pre-lookup IPN URL amplification, remaining domain/numeric acceptance and official provider contracts/provenance remain open. New-obligation retention extends with M02. No deployed-state verification or release approval.
- Completion evidence: Local wallet/KYC, withdrawal, walk-in, refund, reset, customer/admin DTO and conservative legacy evidence tests/commits recorded in current checkpoints; M01 is not complete.
- Associated commit SHA: `1214ae0`, `85be8b0`, `15973bd`, `845144a`, `5b683d1`, `7b726c7`, `033865e`, `fc42e02`, `1b69cee`, `135acb6`, `22f4b5e`, `ea17955`, `f653512`, `3ecb793`, `0cc0d6d`, `64bb6b9`, `8363115`, `55e207c`, `dae347b` (all local).

### M02 — Provider-independent payment infrastructure

- Task ID: `M02` (milestone); mapped PAY tasks: PAY-003, PAY-004, PAY-006, PAY-008, PAY-019.
- Milestone: 02. Description: Provider-independent payment infrastructure. Priority: P0.
- Dependencies: M01 foundations.
- Required inputs: Typed intents/receipts/invariants, isolated mock configuration.
- Responsible role: Architect / database / Convex / DevOps.
- Estimated engineering effort: Large.
- Affected files: convex/payments.ts; convex/paymentModel.ts; convex/paymentFinancials.ts; convex/paymentReconciliation.ts; convex/schema.ts; convex/payfastConfig.ts; full mapped task paths below.
- Implementation requirements: Core intent/receipt/event tables only, optional compatible attempt fields, safe mock/receipt application.
- Acceptance criteria: Atomic mock finances, old rows valid, bounded processing.
- Required tests: AUTH-*; FIN-*; VER-*; MIG-*; PERF-*; exact scenarios in test inventory.
- Security considerations: No undocumented provider transport.
- Rollback strategy: B as defined above and in rollout runbook.
- Current status: `IN_PROGRESS`.
- Blockers: PAY-005/PAY-018 M01 acceptance remains open; provider contracts/ingress, deployed compatibility and usage measurement remain pending. No M01-dependent behavior is changed.
- Completion evidence: Live source review confirms typed synthetic quote/intent, attempt reservation and lifecycle, receipt recording, atomic wallet application, owned status/history, pending-receipt deletion protection, reset compatibility and bounded/indexed access. Prior focused/full checks remain historical evidence only; this review ran no code test suite.
- Associated source history: local implementation through `a1e767d`; detailed attribution and exact limitations are in the Phase 02 report.

### M03 — Native payment interfaces and mock integration

- Task ID: `M03` (milestone); mapped PAY tasks: PAY-007, PAY-009 mock slice.
- Milestone: 03. Description: Native payment interfaces and mock integration. Priority: P0.
- Dependencies: M02.
- Required inputs: Theme tokens and safe mock core.
- Responsible role: React Native / UX / Convex / QA.
- Estimated engineering effort: Large.
- Affected files: app/payments/[paymentIntentId].tsx; src/features/payments/*; app/(player)/wallet.tsx; full mapped task paths below.
- Implementation requirements: Complete mock top-up, status/history/reopen before full domain expansion.
- Acceptance criteria: Honest accessible native states, once-only mock deposit, no production mock.
- Required tests: UI-*; FIN-001–002; NATIVE recovery cases; exact scenarios in test inventory.
- Security considerations: No cards, hosted fallback or client paid authority.
- Rollback strategy: A/B as defined above and in rollout runbook.
- Current status: `IN_PROGRESS`.
- Blockers: Build/device execution separately scoped.
- Completion evidence: Native shared simulation panel/public commands implemented locally;16 UI cases and focused backend162 pass, TypeScript passes. Full TypeScript, Convex26/506 and Jest83/451/43TODO pass. Actual device/build and real provider acceptance pending.
- Associated commit SHA: Internal lifecycle `e143a60`; current public/native slice uncommitted until final checks.

### M04 — Verified PayFast direct API implementation

- Task ID: `M04` (milestone); mapped PAY tasks: PAY-002, PAY-009 sandbox slice, PAY-012/A/B/C/D, PAY-013.
- Milestone: 04. Description: Verified PayFast direct API implementation. Priority: P0.
- Dependencies: M03; official contract and entitlement.
- Required inputs: Bases/signing/fields/inquiry/callbacks and official test scenarios.
- Responsible role: Integration / mobile / security / QA.
- Estimated engineering effort: Conditional.
- Affected files: convex/payfast.ts; convex/payfastContracts.ts; convex/payfastHttp.ts; convex/http.ts; native method components; full mapped task paths below.
- Implementation requirements: One real approved sandbox top-up first; per-method independent implementation gates.
- Acceptance criteria: Official receipt-bound sandbox slice; unsupported methods disabled.
- Required tests: METHOD-*; VER-*; CB-*; UAT-*; exact scenarios in test inventory.
- Security considerations: No live tests or credential artifacts.
- Rollback strategy: C as defined above and in rollout runbook.
- Current status: `BLOCKED`.
- Blockers: Incomplete account-specific contracts/permissions and transaction authorization.
- Completion evidence: None for implementation; planning/source inspection only. No application tests executed.
- Associated commit SHA: — (no implementation commit).

### M05 — Complete financial journey integration

- Task ID: `M05` (milestone); mapped PAY tasks: PAY-010, PAY-011, PAY-015.
- Milestone: 05. Description: Complete financial journey integration. Priority: P0.
- Dependencies: Core/mock wallet slice; M04 for connected evidence.
- Required inputs: Current booking/challenge/walk-in/pilot/commission rules.
- Responsible role: Domain / fintech / mobile / QA.
- Estimated engineering effort: Large.
- Affected files: convex/matchrooms.ts; convex/teamChallenges.ts; convex/zoneAdminBooking.ts; convex/zoneWallet.ts; native domain screens/services; full mapped task paths below.
- Implementation requirements: Purpose-by-purpose verified integration; existing holds/earnings/rules; incremental purpose structures.
- Acceptance criteria: No duplicate hold/create/fulfillment, no overbooking or policy drift.
- Required tests: BOOK-*; CHAL-*; WALK-*; SET-*; WD-*; REG-*; exact scenarios in test inventory.
- Security considerations: Independent mock tests safe while real methods blocked.
- Rollback strategy: B/D as defined above and in rollout runbook.
- Current status: `IN_PROGRESS`.
- Blockers: Neutral receipt integration awaits M01/M02 acceptance; actual provider acceptance additionally depends on M04 contracts, entitlement and scenarios.
- Completion evidence: Current wallet-funded booking/host-create logic, existing hold lifecycle, legacy provider finalizer and bounded financial guards were inspected. Provider-neutral purchase-purpose/receipt binding remains absent and depends on M01/M02 acceptance. See Phase 05 report; focused local checks ran at `ca7c2c5`, but full acceptance is not verified.
- Associated commit SHA: — (no implementation commit).

### M06 — Refunds, reconciliation and administrative operations

- Task ID: `M06` (milestone); mapped PAY tasks: PAY-014, PAY-016; PAY-015 evidence views.
- Milestone: 06. Description: Refunds, reconciliation and administrative operations. Priority: P0.
- Dependencies: Receipt core and relevant M05 purposes.
- Required inputs: Approved refund recovery/roles and provider statement/automation contracts.
- Responsible role: Fintech / operations / admin / security.
- Estimated engineering effort: Large.
- Affected files: convex/paymentRefunds.ts; convex/paymentSettlements.ts; convex/schema.ts; convex/admin.ts; admin payment/withdrawal views; full mapped task paths below.
- Implementation requirements: Add refund/settlement tables when used; manual evidence workflow and bank matching.
- Acceptance criteria: No overrefund/fabricated settlement; role-limited audited operations.
- Required tests: REF-*; SET-*; WD-*; SEC-*; PERF-*; exact scenarios in test inventory.
- Security considerations: No unapproved clawback/payout timing/fee changes.
- Rollback strategy: C/D as defined above and in rollout runbook.
- Current status: `IN_PROGRESS`.
- Blockers: Automated contracts/formats and spent-fund/manual approval policies unresolved.
- Completion evidence: Phase 06 at `457d4b6` clarified Zone Admin withdrawal wording to distinguish internal decision from bank-transfer evidence. TypeScript passed and focused zone/withdrawal Convex checks passed 72/72 after an isolated rerun resolved three cold timeouts. Existing refund/hold integrity and Super Admin read-only payment diagnostics were inspected. Provider settlement/refund and unified receipt/event evidence remain gated; M06 acceptance is NOT VERIFIED. See `PHASE_06_COMPLETION_REPORT.md`.
- Associated commit SHA: — (no implementation commit).

### M07 — Comprehensive testing, UAT and Convex usage verification

- Task ID: `M07` (milestone); mapped PAY tasks: PAY-012E, PAY-018/019/020/021 consolidation.
- Milestone: 07. Description: Comprehensive testing, UAT and Convex usage verification. Priority: P0.
- Dependencies: Required changed slices; approved sandbox/devices.
- Required inputs: Continuous prior results and provider UAT criteria.
- Responsible role: QA / security / mobile / integration / DevOps.
- Estimated engineering effort: Large; UAT Conditional.
- Affected files: Behavioral/native suites; scripts/convex-qa-usage-snapshot.mjs; test inventory/UAT runbook; full mapped task paths below.
- Implementation requirements: Consolidate rather than postpone testing; compare matched usage and backlog.
- Acceptance criteria: Required CI/native/method/UAT evidence, bounded usage, explicit gaps.
- Required tests: All required inventory cases; exact scenarios in test inventory.
- Security considerations: No production load or mock-as-sandbox claims.
- Rollback strategy: B/C as defined above and in rollout runbook.
- Current status: `NOT_STARTED`.
- Blockers: Actual provider, device and build prerequisites not satisfied.
- Completion evidence: None for implementation; planning/source inspection only. No application tests executed.
- Associated commit SHA: — (no implementation commit).

### M08 — Complete direct Easypaisa retirement and production readiness

- Task ID: `M08` (milestone); mapped PAY tasks: PAY-017, PAY-022, PAY-023.
- Milestone: 08. Description: Complete direct Easypaisa retirement and production readiness. Priority: P0.
- Dependencies: Required M01–07 gates and actual legacy/client evidence.
- Required inputs: Late/refund windows, obligation inventory, deployed versions and release decisions.
- Responsible role: Integration / operations / DevOps / founder.
- Estimated engineering effort: Large.
- Affected files: All direct dependency/retirement paths; rollout and evidence docs; full mapped task paths below.
- Implementation requirements: Final drain/remove active gateway, retain historical compatibility; isolated readiness/rollback rehearsal.
- Acceptance criteria: No remaining gateway-dependent liability/active transport/credentials/jobs; client compatibility proven.
- Required tests: MIG-*; LIFE-*; PERF-*; old/new-client regression/rehearsal; exact scenarios in test inventory.
- Security considerations: Never erase obligations or perform unapproved production operations.
- Rollback strategy: C/D as defined above and in rollout runbook.
- Current status: `NOT_STARTED`.
- Blockers: Final retirement conditional on actual obligations and deployed clients.
- Completion evidence: None for implementation; planning/source inspection only. No application tests executed.
- Associated commit SHA: — (no implementation commit).

### M09 — Separately authorized production deployment

- Task ID: `M09` (milestone); mapped PAY tasks: PAY-022/023 production execution gate.
- Milestone: 09. Description: Separately authorized production deployment. Priority: P0.
- Dependencies: M08 readiness and explicit production authorization.
- Required inputs: Final reviewed SHA, merchant approval, actual callback/config and smoke scope.
- Responsible role: Founder / release lead / DevOps / fintech.
- Estimated engineering effort: Conditional.
- Affected files: Only reviewed production release/configuration/migration/app artifacts; full mapped task paths below.
- Implementation requirements: Authorized additive rollout, restricted smoke, method/cohort monitoring.
- Acceptance criteria: Reconciled production evidence with no financial anomalies.
- Required tests: Separately authorized production smoke; no load tests; exact scenarios in test inventory.
- Security considerations: No production authorization granted by this package.
- Rollback strategy: B/C/D as defined above and in rollout runbook.
- Current status: `BLOCKED`.
- Blockers: Production configuration/deployment/real-money approval absent.
- Completion evidence: None for implementation; planning/source inspection only. No application tests executed.
- Associated commit SHA: — (no implementation commit).

## Detailed PAY records

### PAY-001 — Repository audit and implementation baseline validation

- Task ID: `PAY-001`.
- Milestone: M00; cross-milestone obligations described above.
- Description: Repository audit and implementation baseline validation.
- Priority: P0.
- Dependencies: New-chat authorization.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: Architect / QA / security.
- Estimated engineering effort: Medium.
- Affected files: AGENTS.md; package.json; docs/payments/02_DEPENDENCY_INVENTORY.md.
- Implementation requirements: Recheck branch/ancestry/status/current callers; establish safe application baseline in new chat.
- Acceptance criteria: Recorded current diff and actual safe baseline results; planning distinguished from execution.
- Required tests: MIG-001; REG-*; PERF-001; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: No other workspace/secret access or implicit deploy.
- Rollback strategy: A as defined above; retain records and no duplicate financial recovery.
- Current status: `VERIFIED`.
- Blockers: None for safe local baseline; dependency audit and connected verification gates are retained separately.
- Completion evidence: Repository orientation, installed locked dependencies, initial test failures, portability remediation and successful local reruns recorded above.
- Associated commit SHA: `1214ae0c7741282d94973788aff7d9cf03f4daba`.

### PAY-002 — Provider capability and official contract closure

- Task ID: `PAY-002`.
- Milestone: M04; cross-milestone obligations described above.
- Description: Provider capability and official contract closure.
- Priority: P0.
- Dependencies: PAY-001; provider access.
- Required inputs: current pinned/current source and approved scope; complete official per-method contract, account entitlement and approved sandbox scenarios. See listed blockers.
- Responsible role: Integration lead / founder liaison.
- Estimated engineering effort: Conditional.
- Affected files: docs/payments/04_PROVIDER_CONTRACTS.md; convex/payfastContracts.ts (future).
- Implementation requirements: Obtain full versioned contracts/bases/signing/evidence/permissions/scenarios per method.
- Acceptance criteria: Official vectors, entitlement and sandbox matrix; no commercial-to-API inference.
- Required tests: AUTH-004–010; VER-009; METHOD-*; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: Never persist actual credentials or send correspondence without authorization.
- Rollback strategy: B as defined above; retain records and no duplicate financial recovery.
- Current status: `BLOCKED`.
- Blockers: Missing account-specific specifications, entitlements and scenarios.
- Completion evidence: Existing internal wallet refund and hold-release paths preserve original-payment linkage, remainder accounting, idempotency and historical records. No provider refund/reversal, settlement schema or manual intervention was added because provider contracts and financial policies remain unresolved. M06 review at `457d4b6` found no independently safe refund/reconciliation write gap; focused refund evidence remains in preceding tracker entries. Provider and full acceptance remain open.
- Associated commit SHA: — (no implementation commit).

### PAY-003 — Provider-independent service and typed contracts

- Task ID: `PAY-003`.
- Milestone: M02; cross-milestone obligations described above.
- Description: Provider-independent service and typed contracts.
- Priority: P0.
- Dependencies: PAY-001; PAY-005.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: Architect / Convex.
- Estimated engineering effort: Medium.
- Affected files: convex/payments.ts; convex/paymentModel.ts; src/services/convex/paymentService.ts; src/features/payments/types.ts.
- Implementation requirements: Owned intent, quote, attempt, capabilities/status/cancel/history and adapter contract.
- Acceptance criteria: Safe DTOs and compatible legacy calls; no client funding authority.
- Required tests: AUTH-*; SEC-005–009; LIFE-*; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: Centralized actor/KYC and explicit environment.
- Rollback strategy: A/B as defined above; retain records and no duplicate financial recovery.
- Current status: `IN_PROGRESS`.
- Blockers: A provider adapter contract and provider-neutral real verification are not implemented; real provider capability remains gated. Cross-purpose/domain journeys remain assigned to later milestones.
- Completion evidence: Current source exposes typed synthetic wallet-top-up intent/quote, attempt, capability, status, cancellation and bounded owner history. Receipt/application are explicitly synthetic. Prior focused checks are historical; Phase 02 did not rerun tests.
- Associated commit SHA: Local history through `8cd5228`; exact slice evidence above.

### PAY-004 — Incremental additive schema and compatibility

- Task ID: `PAY-004`.
- Milestone: M02; cross-milestone obligations described above.
- Description: Incremental additive schema and compatibility.
- Priority: P0.
- Dependencies: PAY-003; PAY-005.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: Database / Convex.
- Estimated engineering effort: Large.
- Affected files: convex/schema.ts; convex/paymentMigrations.ts; convex/accountDeletion.ts; convex/wallet.ts.
- Implementation requirements: Only core intent/receipt/event tables now; optional fields/indexes; domain/refund/settlement structures later.
- Acceptance criteria: Old rows valid; resumable derivable-only backfill; unchanged balances and history.
- Required tests: MIG-*; FIN-009–011; PERF-004; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: Retention; no destructive import or false evidence backfill.
- Rollback strategy: B as defined above; retain records and no duplicate financial recovery.
- Current status: `IN_PROGRESS`.
- Blockers: Historical runtime/client inventory, deployed index/schema behavior, backfill/migration planning and acceptance remain pending. No connected migration or data rewrite was authorized.
- Completion evidence: Additive synthetic intent/event/receipt schema, optional attempt links/application fields and legacy compatibility tests; pending receipts block deletion and all reset definitions cover native records. Attempt schema widened compatibly in `2f3a29d`, with optional native/hosted fields and provider isolation; no existing row rewritten or connected migration executed.
- Associated commit SHA: Local history through `8cd5228`; exact slice evidence above.

### PAY-005 — Financial hardening and processing extraction

- Task ID: `PAY-005`.
- Milestone: M01; cross-milestone obligations described above.
- Description: Financial hardening and processing extraction.
- Priority: P0.
- Dependencies: PAY-001.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: Fintech / security / Convex.
- Estimated engineering effort: Large.
- Affected files: convex/wallet.ts; convex/zoneWithdrawals.ts; convex/zoneAdminBooking.ts; convex/matchrooms.ts; convex/easypaisa.ts; reset modules.
- Implementation requirements: First fix reference poisoning, direct mutation KYC and walk-in source authority; numeric/hold/DTO invariants; later neutral reuse.
- Acceptance criteria: Forged authority/collisions rejected; exact retry valid; existing policy and legitimate flows preserved.
- Required tests: SEC-*; FIN-*; WD-*; WALK-*; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: Actual money-write enforcement; preserve historical operation identities.
- Rollback strategy: B/D as defined above; retain records and no duplicate financial recovery.
- Current status: `IN_PROGRESS`.
- Blockers: No independent blocker to remaining M01 work. Local wallet/KYC, walk-in authority, original-payment refunds, projections, reset environment gates, inquiry claims and provider isolation are verified in their recorded slices. Remaining domain-wide coverage, historical inventory, callback authenticity/amplification, bank proof and scalability gates remain open.
- Completion evidence: Current checkpoint and canonical test inventory retain reproduced failures, fixes and local verification for the partial M01 controls. No full M01 or actual provider acceptance claimed.
- Associated commit SHA: Local history through `5e2b379`; exact slice evidence above.

### PAY-006 — Secure configuration and isolated migration QA

- Task ID: `PAY-006`.
- Milestone: M02; cross-milestone obligations described above.
- Description: Secure configuration and isolated migration QA.
- Priority: P0.
- Dependencies: PAY-001; PAY-003; actual transport PAY-002.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: DevOps / security / Convex.
- Estimated engineering effort: Medium.
- Affected files: convex/payfastConfig.ts; env/convex.env.example; env/app.env.example; scripts/convex-qa-usage-snapshot.mjs.
- Implementation requirements: Mock default, environment/merchant version, capabilities, allowlists/redaction; actual secrets only under authorized scope.
- Acceptance criteria: Wrong env/host/disabled method fails closed; no live credentials in migration QA.
- Required tests: AUTH-004–010; SEC-005–008; PERF-001; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: No EXPO_PUBLIC secrets or silent reuse of historic live-enabled QA.
- Rollback strategy: B/C as defined above; retain records and no duplicate financial recovery.
- Current status: `IN_PROGRESS`.
- Blockers: Actual environment/credentials configuration requires explicit nonproduction scope; PayFast method/merchant configuration remains unimplemented.
- Completion evidence: Synthetic writes require two server-side flags, a recognized development environment and `dev:` binding; configuration examples disable mocks and leave the outcome unset. Real provider configuration remains intentionally absent. No connected configuration changed.
- Associated commit SHA: Local history through `8cd5228`; exact slice evidence above.

### PAY-007 — Native shared interface and mock integration

- Task ID: `PAY-007`.
- Milestone: M03; cross-milestone obligations described above.
- Description: Native shared interface and mock integration.
- Priority: P0.
- Dependencies: PAY-003–006.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: React Native / Expo / UX.
- Estimated engineering effort: Large.
- Affected files: app/payments/[paymentIntentId].tsx; src/features/payments/*; existing payment screens/shared styles.
- Implementation requirements: Native methods/instructions/QR/status/recovery; preserve gaming tokens; complete mock top-up first.
- Acceptance criteria: Honest accessible UI and reopen/history; no card/hosted fallback or production mock.
- Required tests: UI-*; NATIVE-*; FIN-001–002; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: No client success authority, secret persistence or mock activation.
- Rollback strategy: A/B as defined above; retain records and no duplicate financial recovery.
- Current status: `IN_PROGRESS`.
- Blockers: Native build/device execution separately scoped; mock/component work independent.
- Completion evidence: Native shared simulation panel/public commands implemented locally;16 UI cases and focused backend162 pass, TypeScript passes. Full TypeScript, Convex26/506 and Jest83/451/43TODO pass; actual device/build and sandbox evidence remain pending.
- Associated commit SHA: Internal lifecycle `e143a60`; current public/native slice uncommitted until final checks.

### PAY-008 — Verification, callback intake and atomic application

- Task ID: `PAY-008`.
- Milestone: M02; cross-milestone obligations described above.
- Description: Verification, callback intake and atomic application.
- Priority: P0.
- Dependencies: PAY-004–006; connected ingress PAY-002.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: Fintech / security / Convex.
- Estimated engineering effort: Large; connected stage Conditional.
- Affected files: convex/paymentFinancials.ts; convex/paymentReconciliation.ts; convex/payfastHttp.ts; convex/http.ts.
- Implementation requirements: Mock-tested durable receipt/application first; approved M04 callback/inquiry; indexed uniqueness/claims.
- Acceptance criteria: No missing/unsigned/substituted financial fact credits; race-safe recovery.
- Required tests: VER-*; CB-*; FIN-*; LIFE-*; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: Complete environment/merchant/amount/currency/receipt binding.
- Rollback strategy: B/C/D as defined above; retain records and no duplicate financial recovery.
- Current status: `IN_PROGRESS`.
- Blockers: Official provider receipt, callback, inquiry and acknowledgment/retry contracts remain unavailable. PAY-005/PAY-018 M01 acceptance is also open; the specific legacy Easypaisa URL lookup ordering is not changed here.
- Completion evidence: Synthetic receipt recording and idempotent atomic wallet application already exist in `convex/payments.ts`, with explicitly synthetic provenance and no public fabricated-success input. Real provider intake/verification and full acceptance are not implemented. See Phase 02 report.
- Associated commit SHA: — (no implementation commit).

### PAY-009 — Wallet top-up vertical slice first

- Task ID: `PAY-009`.
- Milestone: M03; cross-milestone obligations described above.
- Description: Wallet top-up vertical slice first.
- Priority: P0.
- Dependencies: PAY-007; PAY-008; real provider PAY-002/006.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: Convex / fintech / mobile.
- Estimated engineering effort: Medium.
- Affected files: app/(player)/wallet.tsx; convex/payments.ts; convex/paymentFinancials.ts; convex/wallet.ts.
- Implementation requirements: M03 complete mock slice, M04 one complete approved real sandbox slice before domain expansion.
- Acceptance criteria: One correct deposit/delta/history/reopen; replay/races safe; distinct mock/sandbox evidence.
- Required tests: FIN-001–002,006; LIFE-*; UI-001,007,011; UAT-*; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: No unverified success or production mock.
- Rollback strategy: B/C as defined above; retain records and no duplicate financial recovery.
- Current status: `IN_PROGRESS`.
- Blockers: Actual sandbox slice awaits contracts, entitlement and test authorization.
- Completion evidence: Native shared simulation panel/public commands implemented locally;16 UI cases and focused backend162 pass, TypeScript passes. Full TypeScript, Convex26/506 and Jest83/451/43TODO pass; actual device/build and sandbox evidence remain pending.
- Associated commit SHA: Internal lifecycle `e143a60`; current public/native slice uncommitted until final checks.

### PAY-010 — Matchroom seat and host-create payments

- Task ID: `PAY-010`.
- Milestone: M05; cross-milestone obligations described above.
- Description: Matchroom seat and host-create payments.
- Priority: P0.
- Dependencies: PAY-005; PAY-008; PAY-009 complete slice.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: Booking domain / fintech / mobile.
- Estimated engineering effort: Large.
- Affected files: convex/matchrooms.ts; convex/matchroomPricing.ts; convex/bookingConflicts.ts; booking pay/status screens; shared create hook.
- Implementation requirements: Typed purpose/receipt to existing hold/create engine; revalidate price, expiry and capacity.
- Acceptance criteria: Once-only hold/create/debit, no overbooking or resurrected expired booking; wallet-credit-only outcome.
- Required tests: BOOK-*; FIN-003–008; REG-005,013; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: Owner/server price/internal funding authority.
- Rollback strategy: B/D as defined above; retain records and no duplicate financial recovery.
- Current status: `IN_PROGRESS`.
- Blockers: Neutral receipt integration awaits M01/M02 acceptance; actual provider acceptance additionally depends on M04 contracts, entitlement and scenarios.
- Completion evidence: Current seat wallet hold and host-create server-price/debit/retry paths plus legacy provider finalizers were inspected. Typed neutral receipt binding remains absent and awaits M01/M02 acceptance. Focused local checks ran at `ca7c2c5`; full acceptance is not verified.
- Associated commit SHA: — (no implementation commit).

### PAY-011 — Team-side and authorized walk-in journeys

- Task ID: `PAY-011`.
- Milestone: M05; cross-milestone obligations described above.
- Description: Team-side and authorized walk-in journeys.
- Priority: P0.
- Dependencies: PAY-005; PAY-008; PAY-009 complete slice.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: Team/zone domain / fintech / mobile.
- Estimated engineering effort: Large.
- Affected files: convex/teamChallenges.ts; convex/zoneAdminBooking.ts; app/teams/challenge-create.tsx; app/teams/challenge.tsx; team/zone services.
- Implementation requirements: Typed side/captain/walk-in purposes; preserve lineup, Team B, venue/counter-offer and historic refunds.
- Acceptance criteria: Once-only hold/release/capture; forged source rejected; legitimate free/venue-pay behavior unchanged.
- Required tests: CHAL-*; WALK-*; FIN-003–008; REG-007; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: KYC/owner/captain enforced at write.
- Rollback strategy: B/D as defined above; retain records and no duplicate financial recovery.
- Current status: `IN_PROGRESS`.
- Blockers: Neutral receipt integration awaits M01/M02 acceptance; actual provider acceptance additionally depends on M04 contracts, entitlement and scenarios. Existing domain tests are independent.
- Completion evidence: Current captain wallet holds/lifecycle and authorized walk-in validation/finalizers were inspected. External funding remains tied to legacy Easypaisa purpose evidence; typed neutral receipt integration awaits M01/M02 gates. Focused local checks ran at `ca7c2c5`; full acceptance is not verified.
- Associated commit SHA: — (no implementation commit).

### PAY-012 — Raast RTP and QR umbrella

- Task ID: `PAY-012`.
- Milestone: M04; cross-milestone obligations described above.
- Description: Raast RTP and QR umbrella.
- Priority: P0.
- Dependencies: PAY-012A–E; PAY-008.
- Required inputs: current pinned/current source and approved scope; complete official per-method contract, account entitlement and approved sandbox scenarios. See listed blockers.
- Responsible role: Integration / mobile / QA.
- Estimated engineering effort: Conditional.
- Affected files: convex/payfast.ts; convex/payfastContracts.ts; native method components/tests.
- Implementation requirements: Separate each method contract/implementation gate; no hosted substitution.
- Acceptance criteria: All required children independently verified; unavailable method remains disabled.
- Required tests: METHOD-RTP-*; METHOD-QR-*; VER-*; CB-*; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: Commercial method offer is not direct API authority.
- Rollback strategy: C as defined above; retain records and no duplicate financial recovery.
- Current status: `BLOCKED`.
- Blockers: Dedicated Raast contracts/merchant permissions/scenarios missing.
- Completion evidence: None for implementation. Existing planning/source evidence is in this package; no runtime pass claimed.
- Associated commit SHA: — (no implementation commit).

### PAY-012A — Verify RTP contract and availability

- Task ID: `PAY-012A`.
- Milestone: M04; cross-milestone obligations described above.
- Description: Verify RTP contract and availability.
- Priority: P0.
- Dependencies: PAY-002.
- Required inputs: current pinned/current source and approved scope; complete official per-method contract, account entitlement and approved sandbox scenarios. See listed blockers.
- Responsible role: Integration lead.
- Estimated engineering effort: Conditional.
- Affected files: docs/payments/04_PROVIDER_CONTRACTS.md; convex/payfastContracts.ts (future).
- Implementation requirements: Resolve payer identifier/routing/auth/reference/amount/currency/expiry/reject/cancel/callback/inquiry.
- Acceptance criteria: Complete official version and vectors; merchant entitlement recorded.
- Required tests: METHOD-RTP-001; VER-009; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: No inferred phone/Raast ID/IBAN sufficiency.
- Rollback strategy: B as defined above; retain records and no duplicate financial recovery.
- Current status: `BLOCKED`.
- Blockers: Dedicated official RTP contract/entitlement absent.
- Completion evidence: None for implementation. Existing planning/source evidence is in this package; no runtime pass claimed.
- Associated commit SHA: — (no implementation commit).

### PAY-012B — Verify QR contract and availability

- Task ID: `PAY-012B`.
- Milestone: M04; cross-milestone obligations described above.
- Description: Verify QR contract and availability.
- Priority: P0.
- Dependencies: PAY-002.
- Required inputs: current pinned/current source and approved scope; complete official per-method contract, account entitlement and approved sandbox scenarios. See listed blockers.
- Responsible role: Integration / mobile lead.
- Estimated engineering effort: Conditional.
- Affected files: docs/payments/04_PROVIDER_CONTRACTS.md; convex/payfastContracts.ts (future).
- Implementation requirements: Resolve dynamic/static payload/amount/reference/expiry/completion/duplicates and same-device mechanisms.
- Acceptance criteria: Official binding and bank/device support matrix established.
- Required tests: METHOD-QR-001,008; NATIVE-007–008; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: No invented QR format or import capability.
- Rollback strategy: B as defined above; retain records and no duplicate financial recovery.
- Current status: `BLOCKED`.
- Blockers: Dedicated QR API and bank/device support evidence absent.
- Completion evidence: None for implementation. Existing planning/source evidence is in this package; no runtime pass claimed.
- Associated commit SHA: — (no implementation commit).

### PAY-012C — Implement approved native RTP

- Task ID: `PAY-012C`.
- Milestone: M04; cross-milestone obligations described above.
- Description: Implement approved native RTP.
- Priority: P0.
- Dependencies: PAY-012A; PAY-008; PAY-009 completed mock foundation (real method adapter supplies sandbox extension).
- Required inputs: current pinned/current source and approved scope; complete official per-method contract, account entitlement and approved sandbox scenarios. See listed blockers.
- Responsible role: Fintech / mobile.
- Estimated engineering effort: Conditional.
- Affected files: convex/payfast.ts; convex/payfastContracts.ts; src/features/payments/PaymentInstructions.tsx.
- Implementation requirements: Approved request, issuer authorization, instructions and shared verified application.
- Acceptance criteria: Native workflow only when entitled; independent receipt and safe recovery.
- Required tests: METHOD-RTP-*; LIFE-*; CB-*; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: No sensitive payer authorization persistence.
- Rollback strategy: C as defined above; retain records and no duplicate financial recovery.
- Current status: `BLOCKED`.
- Blockers: Depends on RTP contract and actual sandbox authorization.
- Completion evidence: None for implementation. Existing planning/source evidence is in this package; no runtime pass claimed.
- Associated commit SHA: — (no implementation commit).

### PAY-012D — Implement approved native QR

- Task ID: `PAY-012D`.
- Milestone: M04; cross-milestone obligations described above.
- Description: Implement approved native QR.
- Priority: P0.
- Dependencies: PAY-012B; PAY-008; PAY-009 completed mock foundation (real method adapter supplies sandbox extension).
- Required inputs: current pinned/current source and approved scope; complete official per-method contract, account entitlement and approved sandbox scenarios. See listed blockers.
- Responsible role: Fintech / mobile.
- Estimated engineering effort: Conditional.
- Affected files: convex/payfast.ts; convex/payfastContracts.ts; src/features/payments/PaymentInstructions.tsx.
- Implementation requirements: Approved dynamic QR using existing SVG package; incorrect/duplicate amounts explicit.
- Acceptance criteria: Bound QR and verified receipt; supported same-device alternative; no fabricated payload.
- Required tests: METHOD-QR-*; NATIVE-007–008; VER-*; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: Exact supported payload and no client paid authority.
- Rollback strategy: C as defined above; retain records and no duplicate financial recovery.
- Current status: `BLOCKED`.
- Blockers: Depends on QR contract and actual sandbox authorization.
- Completion evidence: None for implementation. Existing planning/source evidence is in this package; no runtime pass claimed.
- Associated commit SHA: — (no implementation commit).

### PAY-012E — Validate Raast lifecycle and reconciliation

- Task ID: `PAY-012E`.
- Milestone: M07; cross-milestone obligations described above.
- Description: Validate Raast lifecycle and reconciliation.
- Priority: P0.
- Dependencies: PAY-012C/D; approved scenarios.
- Required inputs: current pinned/current source and approved scope; complete official per-method contract, account entitlement and approved sandbox scenarios. See listed blockers.
- Responsible role: QA / integration / security.
- Estimated engineering effort: Conditional.
- Affected files: Raast method/device tests; docs/payments/07_TEST_INVENTORY.md; docs/payments/10_UAT_RUNBOOK.md.
- Implementation requirements: Separate official success/failure/expiry/replay/late/recovery/usage cases.
- Acceptance criteria: Sanitized actual provider/device evidence; explicit blocked exclusions.
- Required tests: METHOD-RTP-*; METHOD-QR-*; UAT-*; PERF-*; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: Never represent mocks as sandbox; no real-money tests.
- Rollback strategy: C/D as defined above; retain records and no duplicate financial recovery.
- Current status: `BLOCKED`.
- Blockers: Connected Raast methods/scenarios/test authorization absent.
- Completion evidence: None for implementation. Existing planning/source evidence is in this package; no runtime pass claimed.
- Associated commit SHA: — (no implementation commit).

### PAY-013 — Native PayFast Easypaisa, JazzCash and bank methods

- Task ID: `PAY-013`.
- Milestone: M04; cross-milestone obligations described above.
- Description: Native PayFast Easypaisa, JazzCash and bank methods.
- Priority: P0.
- Dependencies: PAY-002; PAY-008; PAY-009 completed mock slice.
- Required inputs: current pinned/current source and approved scope; complete official per-method contract, account entitlement and approved sandbox scenarios. See listed blockers.
- Responsible role: Integration / mobile / QA.
- Estimated engineering effort: Conditional.
- Affected files: convex/payfast.ts; convex/payfastContracts.ts; convex/payfastConfig.ts; native method components.
- Implementation requirements: Independently confirm discovery/fields/auth/IP/expiry/inquiry/refund and implement each method.
- Acceptance criteria: Each enabled method has its own contract and sandbox/native evidence.
- Required tests: METHOD-EASYPAISA-*; METHOD-JAZZCASH-*; METHOD-BANK-*; NATIVE-*; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: No old credentials or assumed wallet parity; never passwords/PIN/CVV.
- Rollback strategy: C as defined above; retain records and no duplicate financial recovery.
- Current status: `BLOCKED`.
- Blockers: Full account-specific wallet/bank contracts/permissions/evidence/scenarios missing.
- Completion evidence: None for implementation. Existing planning/source evidence is in this package; no runtime pass claimed.
- Associated commit SHA: — (no implementation commit).

### PAY-014 — Refund, reversal, reconciliation and settlement operations

- Task ID: `PAY-014`.
- Milestone: M06; cross-milestone obligations described above.
- Description: Refund, reversal, reconciliation and settlement operations.
- Priority: P0.
- Dependencies: PAY-004/008; recovery/approval policy decisions.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: Fintech / operations / Convex.
- Estimated engineering effort: Large; automation Conditional.
- Affected files: convex/paymentRefunds.ts; convex/paymentSettlements.ts; convex/paymentReconciliation.ts; schema/admin evidence UI.
- Implementation requirements: Add refund/settlement tables now; remainder reservation, confirmation, safe manual cases and bank matching.
- Acceptance criteria: No double return/overrefund or false completion; actual fees/taxes/net/bank evidence.
- Required tests: REF-*; SET-*; VER-*; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: No generic credit/paid override or silent negative balance/clawback.
- Rollback strategy: C/D as defined above; retain records and no duplicate financial recovery.
- Current status: `IN_PROGRESS`.
- Blockers: Automated APIs/statement formats and spent-fund/manual-approval policies unresolved.
- Completion evidence: Existing internal wallet refund/hold-release paths preserve original-payment linkage, exact remainder accounting, operation identity, captured-hold release, and historical refund records (see prior PAY-014 PAY-018 tracker evidence). At `457d4b6`, no provider reversal/refund or external settlement behavior was added: complete provider contracts, settlement evidence, spent-fund recovery and manual approval policies remain unresolved. No independently safe source change to reconciliation writes was found; read-only Super Admin flags exist for the legacy Easypaisa records. Full acceptance remains open.
- Associated commit SHA: — (no implementation commit).

### PAY-015 — Zone finance and withdrawal compatibility

- Task ID: `PAY-015`.
- Milestone: M05; cross-milestone obligations described above.
- Description: Zone finance and withdrawal compatibility.
- Priority: P0 compatibility / P1 reporting.
- Dependencies: PAY-005; PAY-010/011; settlement views PAY-014.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: Convex / mobile / fintech.
- Estimated engineering effort: Medium.
- Affected files: convex/zoneWallet.ts; convex/zoneWithdrawals.ts; convex/wallet.ts; convex/admin.ts; zone wallet/admin withdrawals.
- Implementation requirements: Preserve rates/pilot/clearing/branch/reservation; separate bank settlement/transfer evidence.
- Acceptance criteria: Existing eligibility/rounding unchanged; no false settlement/payout claim.
- Required tests: SET-*; WD-*; REG-010,014; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: No settlement restriction/fee allocation change without founder.
- Rollback strategy: B/D as defined above; retain records and no duplicate financial recovery.
- Current status: `IN_PROGRESS`.
- Blockers: Actual settlement views need provider evidence; compatibility work independent.
- Completion evidence: Existing zone earnings/pilot/clearing, branch-aware history, withdrawal reservation, and admin decision code were inspected. The wallet UI now calls completed requests “Approved internally,” distinguishes rejected and pending admin decisions, labels the summary “Approved withdrawals,” and states that bank-transfer evidence is not shown. Commission, pilot, clearing and withdrawal behavior are unchanged. At `457d4b6`, TypeScript passed and five focused Convex files passed 72/72 cases after an isolated rerun resolved three initial 5-second timeouts. Provider settlement evidence, broader acceptance and manual role checks remain open.
- Associated commit SHA: — (no implementation commit).

### PAY-016 — Super Admin financial investigation

- Task ID: `PAY-016`.
- Milestone: M06; cross-milestone obligations described above.
- Description: Super Admin financial investigation.
- Priority: P0.
- Dependencies: PAY-008; PAY-014/015.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: Admin UI / Convex / security.
- Estimated engineering effort: Large.
- Affected files: convex/admin.ts; src/services/convex/superAdminService.ts; admin Payments/detail screens.
- Implementation requirements: Provider/method/verification filters, safe timeline/links, discrepancy queues and bounded evidence commands.
- Acceptance criteria: Role-protected DTO/audit; no unrestricted mark-paid/manual-credit control.
- Required tests: SEC-*; REF-*; CB-*; PERF-004; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: Privileged evidence access audited and minimized.
- Rollback strategy: A/B as defined above; retain records and no duplicate financial recovery.
- Current status: `IN_PROGRESS`.
- Blockers: No approved real-payment projection semantics exist for synthetic intent/receipt/event records; refund/intervention policy and permissions remain unresolved; authoritative provider settlement evidence is absent.
- Completion evidence: Phase 06B reviewed source at `aafe3ecbb73c28dfc8d03cd62f10f714572f756c` and added a read-only “View linked matchroom” navigation action in `app/super-admin/payment/[orderRefNum].tsx`, using the already projected matchroom ID and existing Super Admin detail route. `admin.ts`, `superAdminService.ts`, and the payment screens already provide authenticated bounded legacy Easypaisa list/detail, kind/status/date/amount filters, minimized provider diagnostics, linked wallet/booking/matchroom/user context, and read-only reconciliation flags. The `paymentIntents`, `paymentReceipts`, and `paymentEvents` schema records are explicitly `synthetic`/`mock`; existing projection safeguards keep them separate from real legacy rows. No authoritative refund-history or settlement-evidence source is available to link. A unified timeline or new evidence projection would therefore be speculative and is not implemented. `npm run typecheck` passed; no focused UI test exists and manual route acceptance remains pending. See `PHASE_06B_COMPLETION_REPORT.md` and `12_IMPLEMENTATION_HANDOVER.md`. Status remains IN_PROGRESS; M06 acceptance is NOT VERIFIED.
- Associated commit SHA: `271f30ec` (`feat(admin): link payment detail to matchroom`; linked-matchroom navigation).

### PAY-017 — Final complete direct Easypaisa retirement

- Task ID: `PAY-017`.
- Milestone: M08; cross-milestone obligations described above.
- Description: Final complete direct Easypaisa retirement.
- Priority: P0.
- Dependencies: PAY-009–016; PAY-018–022; legacy obligation/client evidence.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: Integration / operations / DevOps.
- Estimated engineering effort: Large.
- Affected files: Every exact dependency/variable/route/job in 02_DEPENDENCY_INVENTORY.md and 09_EASYPAISA_RETIREMENT.md.
- Implementation requirements: Disable initiation earlier; final reconcile/drain/remove transport/routes/jobs/credentials/UI; preserve history.
- Acceptance criteria: No active direct gateway after verified obligations and client compatibility; remaining strings classified.
- Required tests: MIG-*; LIFE-010–012; REG-*; PERF-001,005; NATIVE-011; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: Never cut late callbacks/erase obligations to claim completion.
- Rollback strategy: C/D as defined above; retain records and no duplicate financial recovery.
- Current status: `NOT_STARTED`.
- Blockers: Outstanding live financial obligations and deployed-client compatibility not yet inventoried.
- Completion evidence: None for implementation. Existing planning/source evidence is in this package; no runtime pass claimed.
- Associated commit SHA: — (no implementation commit).

### PAY-018 — Continuous security and financial integrity validation

- Task ID: `PAY-018`.
- Milestone: M01; cross-milestone obligations described above.
- Description: Continuous security and financial integrity validation.
- Priority: P0.
- Dependencies: PAY-001 and each changed slice.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: Security / fintech QA.
- Estimated engineering effort: Large.
- Affected files: Behavioral security/Convex suites; docs/payments/03_SECURITY_FINDINGS.md; docs/payments/07_TEST_INVENTORY.md.
- Implementation requirements: Test write/callback/receipt/admin boundaries every milestone; consolidate M07.
- Acceptance criteria: Required P0 checks verified at exact commit; no unresolved integrity regression.
- Required tests: SEC-*; FIN-*; VER-*; CB-*; BOOK-*; CHAL-*; WALK-*; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: Static findings distinct from executed evidence.
- Rollback strategy: B/C/D as defined above; retain records and no duplicate financial recovery.
- Current status: `IN_PROGRESS`.
- Blockers: Continuous local security tests underway; remaining M01 cases pending. Affected integrity failures still stop dependent work.
- Completion evidence: Canonical test inventory records reproduced failures and passing local type/unit/Convex/security checks for each slice; actual source review of isolation and attempt constructor. Integrated final audit remains pending.
- Associated commit SHA: Local history through `8cd5228`; exact slice evidence above.

### PAY-019 — Convex usage controls and measurement

- Task ID: `PAY-019`.
- Milestone: M02; cross-milestone obligations described above.
- Description: Convex usage controls and measurement.
- Priority: P0.
- Dependencies: PAY-001 baseline; evolving flows.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: Convex / DevOps.
- Estimated engineering effort: Medium.
- Affected files: payment reconciliation/crons/wallet/admin/zone modules; native status hooks; usage script.
- Implementation requirements: Shared claim, focused subscription, indexed pages, bounded jobs/payload/retry/circuit breaker; measure M07.
- Acceptance criteria: No idle provider calls, duplicate jobs or terminal churn; complete history and matched usage evidence.
- Required tests: PERF-*; LIFE-007–012; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: No truncated-search correctness or copied PayFast retry assumptions.
- Rollback strategy: B/C as defined above; retain records and no duplicate financial recovery.
- Current status: `IN_PROGRESS`.
- Blockers: Measured baseline and provider policy not yet established.
- Completion evidence: Source contains shared legacy inquiry claims/cooldown, bounded jobs, provider-scoped reads, bounded owned synthetic quote pages and constant-bound attempt/receipt lookups. Deployed usage/billing measurement, full merged-history acceptance and unresolved adjacent growing scans remain open; no performance improvement is claimed from measurement.
- Associated commit SHA: Local history through `8cd5228`; exact slice evidence above.

### PAY-020 — Actual sandbox UAT and Test Order ID

- Task ID: `PAY-020`.
- Milestone: M07; cross-milestone obligations described above.
- Description: Actual sandbox UAT and Test Order ID.
- Priority: P0.
- Dependencies: PAY-002; selected methods; P0 gates; explicit sandbox authorization.
- Required inputs: current pinned/current source and approved scope; complete official per-method contract, account entitlement and approved sandbox scenarios. See listed blockers.
- Responsible role: QA / integration / founder liaison.
- Estimated engineering effort: Conditional.
- Affected files: docs/payments/10_UAT_RUNBOOK.md; docs/payments/07_TEST_INVENTORY.md; method evidence.
- Implementation requirements: Execute official controlled cases, prepare sanitized package; submit only if authorized.
- Acceptance criteria: Receipt-bound once-only native/provider evidence and UAT acceptance; correct Test Order ID.
- Required tests: UAT-*; METHOD-*; NATIVE-*; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: No secrets or mock-as-provider claims.
- Rollback strategy: C/D as defined above; retain records and no duplicate financial recovery.
- Current status: `BLOCKED`.
- Blockers: Full specs/entitlement/scenarios and transaction/submission authorization absent.
- Completion evidence: None for implementation. Existing planning/source evidence is in this package; no runtime pass claimed.
- Associated commit SHA: — (no implementation commit).

### PAY-021 — Continuous app regression validation

- Task ID: `PAY-021`.
- Milestone: M00; cross-milestone obligations described above.
- Description: Continuous app regression validation.
- Priority: P0.
- Dependencies: PAY-001 and every changed slice.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: QA / mobile / domain owners.
- Estimated engineering effort: Large.
- Affected files: Existing Jest/Vitest/convex-test/Maestro; new payment suites; test inventory.
- Implementation requirements: Baseline M00, focused per milestone, broad M07/M08; preserve all critical journeys.
- Acceptance criteria: Recorded executed results/current SHA; device/provider blockers retained; no historic pass substitution.
- Required tests: REG-*; UI-*; NATIVE-*; MIG-*; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: No production data/load or hidden live endpoints.
- Rollback strategy: A/B/C as defined above; retain records and no duplicate financial recovery.
- Current status: `IN_PROGRESS`.
- Blockers: Local Jest/Convex/TypeScript checks executed as recorded above; native builds/device/provider and connected usage evidence require separate prerequisites/authorization.
- Completion evidence: None for implementation. Existing planning/source evidence is in this package; no runtime pass claimed.
- Associated commit SHA: — (no implementation commit).

### PAY-022 — Production migration and rollback readiness

- Task ID: `PAY-022`.
- Milestone: M08; cross-milestone obligations described above.
- Description: Production migration and rollback readiness.
- Priority: P0.
- Dependencies: PAY-004; PAY-017–021; final provider/commercial/classification decisions.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: DevOps / fintech / release lead.
- Estimated engineering effort: Medium.
- Affected files: docs/payments/11_ROLLOUT_AND_ROLLBACK.md; compatibility/config code.
- Implementation requirements: Prepare expand-first sequence, cohort/method kill switches, monitor and isolated rollback rehearsal.
- Acceptance criteria: No schema-breaking rollback, lost in-flight receipt or duplicate refund; explicit release owners/gates.
- Required tests: MIG-*; LIFE-*; PERF-*; old/new-client rehearsal; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: Production operations separately authorized M09.
- Rollback strategy: B/C/D as defined above; retain records and no duplicate financial recovery.
- Current status: `NOT_STARTED`.
- Blockers: Actual deployed versions/obligations, approvals and rehearsal evidence missing.
- Completion evidence: None for implementation. Existing planning/source evidence is in this package; no runtime pass claimed.
- Associated commit SHA: — (no implementation commit).

### PAY-023 — Founder approval and release readiness

- Task ID: `PAY-023`.
- Milestone: M08; cross-milestone obligations described above.
- Description: Founder approval and release readiness.
- Priority: P0.
- Dependencies: Required task evidence and open decisions.
- Required inputs: current pinned/current source and approved scope; applicable architecture/security/domain rules and representative historical/synthetic fixtures. See listed blockers.
- Responsible role: Founder / release owner.
- Estimated engineering effort: Small review; external waiting excluded.
- Affected files: Milestone/test trackers; decision log; rollout runbook.
- Implementation requirements: Record new-chat implementation authorization first; independent production approval later.
- Acceptance criteria: P0 evidence verified, method scope excludes unverified capabilities, separate M09 authorization.
- Required tests: Review all required evidence and exact SHA; cases/evidence in `07_TEST_INVENTORY.md`.
- Security considerations: Direction approval is not transaction/production permission.
- Rollback strategy: B/C as defined above; retain records and no duplicate financial recovery.
- Current status: `NOT_STARTED`.
- Blockers: Implementation and later production scope approvals belong to their separate phases.
- Completion evidence: None for implementation. Existing planning/source evidence is in this package; no runtime pass claimed.
- Associated commit SHA: — (no implementation commit).

## Reporting and completion

Before each phase: problem/current behavior/root cause/proposed solution/expected behavior/files/regressions/required tests. After: actual changes/additions/removals/preserved behavior/reasons/challenges/security/performance, commands/results/not-run reasons, remaining risks/dependencies, branch/full SHA/deployment/next action. Keep test inventory, decision log and changelog current.

Provider nonresponse isolates only dependent work. Failed financial/security checks block dependent changes. Commercial-policy/destructive/real-money/production actions require their own decisions. Documentation or written code alone never completes an implementation task. No application source, baseline test, schema migration, transaction, build or deployment occurred in documentation establishment.

DEC-043 venue history and cent display is now committed at 727ccb0. It adds a bounded owner-indexed venue transaction page, retains pagination split/continue metadata through branch filtering, validates safe row projections, and switches the venue wallet to explicit continuation and cent-preserving display. Recovery checks passed: TypeScript, Convex 14/14, UI 3/3. These are focused slice checks only. Legacy numeric paging, lifetime collections, deployed usage/billing, device and provider acceptance remain open. No provider, connected, build, index-push, reset, deployment or push operation occurred.


## Phase 00 reconciliation - 2026-11-27

This evidence summary supersedes conflicting historical status snapshots; retain execution checkpoints below as chronology. The local branch started at `001eec93732547d85b216ab3b4a8bab2c7f44b96`, 37 commits ahead of remote `db036d6be3769a0367901f7ce28b7a13df24d908`; the approved application baseline is an ancestor. DEC-043 was the interrupted uncommitted slice. It is now committed at `727ccb0`, with TypeScript and focused Convex 14/14 and UI 3/3 passing. No full suites or manual/provider/deployment acceptance were run in recovery.

| PAY task | Current status | Remaining gate |
| --- | --- | --- |
| PAY-001 | VERIFIED | Baseline/workspace evidence recorded. |
| PAY-002 | BLOCKED | Official PayFast contract and account entitlement. |
| PAY-003 | IN_PROGRESS | Complete purposes and acceptance. |
| PAY-004 | IN_PROGRESS | Compatibility/deployed index evidence. |
| PAY-005 | IN_PROGRESS | Remaining security/source review. |
| PAY-006 | IN_PROGRESS | Connected config/operational acceptance. |
| PAY-007 | IN_PROGRESS | Native/manual acceptance. |
| PAY-008 | IN_PROGRESS | Real callback contract remains blocked. |
| PAY-009 | IN_PROGRESS | Actual provider top-up/UAT. |
| PAY-010 | IN_PROGRESS | Complete matchroom journey acceptance. |
| PAY-011 | IN_PROGRESS | Complete team/walk-in acceptance. |
| PAY-012, PAY-012A-E | BLOCKED | RTP/QR contracts, entitlement and UAT. |
| PAY-013 | BLOCKED | PayFast method contracts and acceptance. |
| PAY-014 | IN_PROGRESS | Reconciliation/reversal/settlement. |
| PAY-015 | IN_PROGRESS | Complete zone operations and acceptance. |
| PAY-016 | IN_PROGRESS | Complete admin finance surface. |
| PAY-017 | IN_PROGRESS | Direct Easypaisa references remain. |
| PAY-018 | IN_PROGRESS | Source hardening locally present; optional IPN URL lookup amplification remains blocked on verified legacy reference/ack compatibility; SF-14 parsing and specialist acceptance remain pending. |
| PAY-019 | IN_PROGRESS | Full usage measurement. |
| PAY-020 | BLOCKED | Provider sandbox UAT. |
| PAY-021 | TESTING | Broader regression/manual acceptance. |
| PAY-022 | IN_PROGRESS | Readiness rehearsal and deployed evidence. |
| PAY-023 | NOT_STARTED | Founder release acceptance. |

Status counts: 16 IN_PROGRESS, 9 BLOCKED, 1 VERIFIED, 1 TESTING, 1 NOT_STARTED across 28 records. Milestones: M00 VERIFIED; M01/M02/M03/M05/M06/M07/M08 IN_PROGRESS; M04 BLOCKED; M09 BLOCKED. No M01-M08 milestone is complete. See `PHASE_00_RECOVERY_REPORT.md` for the implementation and verification reconciliation. The next bounded phase is residual M01 financial/security hardening, PAY-005/PAY-018.

### Phase 01 checkpoint (2026-11-27)

Live Git state confirmed Phase 00 ending HEAD `f6ec84bf9c3750996999da998961d3e6f6404991`, remote HEAD `db036d6be3769a0367901f7ce28b7a13df24d908`, 40 commits ahead at phase start, and a clean tree. The discrepancy in `CURRENT_STATE.md` was stale; it said 39. Phase 01 made documentation-only changes, so the application source HEAD is unchanged. Two local documentation commits record this phase; the branch is 42 commits ahead at handover.

PAY-005 and PAY-018 remain IN_PROGRESS. Review confirmed existing safeguards and prior local URL validation/redirect/body bounds, but `easypaisaIpnHandler` still performs a caller-triggered allowlisted URL fetch before transaction lookup and the shared inquiry claim. Safe pre-claim placement depends on which direct reference fields and callback retry/ack behavior legacy Easypaisa sends. The approved contract record does not settle this, so this source compatibility change remains BLOCKED; no provider fields or acknowledgment semantics were invented. SF-14 is partially implemented in source, with direct callback parsing and specialist acceptance still pending. TypeScript passed in Phase 01; no tests were run and no test status changed. See `PHASE_01_COMPLETION_REPORT.md` for boundaries and the next prompt.

### Phase 03 checkpoint (2026-11-27)

Provider-folder review found seven readable files (five PDFs, two sanitized DOCX summaries) and no evidence that resolves the direct Easypaisa M01 callback dependency. No source gap was established for residual independent M02 or M03 work: PAY-003/004/006/008/019 and PAY-007/009 stay IN_PROGRESS pending their recorded verification and acceptance. The hosted PayFast contract is not an approved native adapter. PAY-012/012A-E, PAY-013 and PAY-020 remain BLOCKED for actual method-specific transport/UAT; possession of sandbox credentials does not change those statuses. M04 readiness by capability is in `PROVIDER_DOCUMENTATION_REVIEW.md`. No test inventory status or acceptance case was changed.
