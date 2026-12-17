# Payment migration changelog

## 2026-12-10 — PayFast sandbox intent/attempt preparation

- Extended the existing intent/attempt schema additively for `sandbox` and `payfast`; added internal-only owner/KYC-checked idempotent intent and attempt preparation behind an isolated development gate, with globally checked alphanumeric Basket ID/reference generation.
- Preserved synthetic-only status/history and receipt application. Added 8 focused Convex tests; adjacent intent foundation 131 and lifecycle 41 pass serially; typecheck passes. An initial parallel run's fixture failures and contention timeouts were corrected/rechecked without changing timeouts. No provider request, token, IPN, financial write, UAT, deployment or production configuration occurred. Requirement/milestone statuses remain unchanged.

## 2026-12-10 — Server-side Hosted Checkout token transport preparation

- Added an isolated Convex-side token transport primitive with fixed documented environment endpoints, encoded request fields, minor-unit amount formatting, User-Agent, redirect rejection, bounded response parsing and generic errors.
- Added 16 mocked unit tests and passed `npm run typecheck`; an initial typecheck found a Jest mock typing issue that was corrected and rechecked. No Convex caller, persistent provider attempt, provider request, token, IPN, financial write, UAT or production operation was added or performed. Payment acceptance and milestone statuses remain unchanged.

## 2026-12-10 — Offline Hosted Checkout form preparation

- Added a pure form builder for the two documented Hosted Checkout endpoints. The helper encodes dynamic values safely, limits callbacks to HTTPS on a configured origin, requires an explicit environment, and excludes the merchant secured key.
- Added 12 focused local tests; all passed. TypeScript check passed.
- This is not wired to the application, Convex token generation, a WebView, provider ingress or financial processing. No PayFast request or transaction occurred; acceptance and milestone statuses remain unchanged.

## 2026-12-09 — DEC-055 and PayFast provider evidence reconciliation

- Recorded the Founder-approved PayFast embedded Hosted Checkout exception as DEC-055 because DEC-044 was already used by the Phase 00 recovery decision. Preserved DEC-004 and all UAT/production approval gates.
- Reviewed the supplied React Native SDK source and IPN Integration Guide v1.2 from the connected provider archive. The unchanged SDK is unsafe for use: it requires a client-side secured key, hard-codes a test signature, allows broad WebView navigation, uses substring redirect detection, and inadequately escapes HTML fields. The guide's retry, idempotency, POST and validation rules are now recorded in the provider register.
- Reconciled sanitized correspondence: production Merchant ID 795495, sandbox Merchant ID 14833, and card-only sandbox capability. No credentials were copied, no SDK/provider files were copied into the repository, and no provider transaction or test was performed.
- Updated the implementation plan, provider contract register, milestone tracker and handover. All 212 acceptance statuses and all PAY/milestone statuses remain unchanged; no source code changed.

## 2026-11-28 — Phase 06B residual PAY-016 review

- Verified current repository checkpoint and inspected the Super Admin payment list/detail, service, admin queries, payment schema, and existing projection tests.
- Existing bounded legacy Easypaisa investigation and internal links are present. Added read-only navigation from an existing linked matchroom to its existing Super Admin detail view. Synthetic intent/receipt/event records remain explicitly separated; no approved real-payment projection exists for them, refunds, or settlement evidence. TypeScript passed; no focused payment-detail UI test exists and manual route acceptance remains pending.
- PAY-016 remains IN_PROGRESS and M06 acceptance remains NOT VERIFIED. All 28 PAY task statuses and remaining gates are consolidated in `12_IMPLEMENTATION_HANDOVER.md`; all original acceptance requirements remain preserved.
- See `PHASE_06B_COMPLETION_REPORT.md`.

## 2026-11-28 — Phase 06 residual M06 review

- Zone wallet labels approved/rejected/pending withdrawal decisions explicitly and clarifies that internal approval is not bank-transfer evidence.
- Preserved zone financial policies and ledger behavior. No refund, provider, settlement, schema or migration changes.
- TypeScript passed; focused zone/withdrawal Convex checks passed 72/72 after an isolated rerun resolved three cold 5-second test timeouts. PAY-014/015/016 and M06 remain IN_PROGRESS; verified acceptance remains NOT VERIFIED.
- See `PHASE_06_COMPLETION_REPORT.md` for task queue, evidence, manual acceptance and blockers.

## 2026-11-27 — Phase 05 source reconciliation (M05)

- Verified starting HEAD `ca7c2c5243861cd68ef395819b31e6b4fe8d4abb`, remote `db036d6be3769a0367901f7ce28b7a13df24d908`, 45 commits ahead, and preserved existing untracked materials.
- Inspected current matchroom booking/create, team-side funding, walk-in authorization, synthetic receipt lifecycle, zone finance, withdrawal and admin decision paths. Existing domain and wallet functionality is present; provider-funded domain finalizers remain tied to legacy evidence. No safe, independently actionable source gap was found under the M01/M02 and synthetic-only boundaries.
- Ran TypeScript successfully and nine focused Convex files (154/154 tests). No test status was changed; all 212 requirements remain. M05/PAY-010/011/015 remain IN_PROGRESS pending complete manual, receipt/provider and financial acceptance. See [Phase 05 completion report](PHASE_05_COMPLETION_REPORT.md).

## 2026-11-27 — Phase 02 source reconciliation (M02)

- Verified branch `feature/payfast-gateway-migration`, starting HEAD `a1e767d65cbe269cdae91bb703367d03d12d033e`, remote HEAD `db036d6be3769a0367901f7ce28b7a13df24d908`, and 42 local commits ahead. Preserved the pre-existing untracked `docs/payments.zip`.
- Reviewed Convex guidance, payment requirements, synthetic payment service/model/schema, wallet processing, account deletion, configuration examples and existing tests. The independent synthetic/core M02 slice was already implemented; no source change or test rerun was warranted.
- PAY-008 is reconciled as IN_PROGRESS to reflect existing synthetic receipt and atomic application code. Provider ingress/verification and M02 acceptance remain open. Preserved all 212 acceptance rows and all M01/PAY-005/PAY-018 blockers.
- No test, deployment, connected configuration/schema action, provider transaction, native build, data migration or push was performed. See [Phase 02 completion report](PHASE_02_COMPLETION_REPORT.md).

## Phase 01 — M01 residual scope and checkpoint reconciliation (2026-11-27)

Verified the Phase 00 ending HEAD `f6ec84bf9c3750996999da998961d3e6f6404991`, remote `db036d6be3769a0367901f7ce28b7a13df24d908`, 40 commits ahead, and clean tree. Corrected the stale 39-commit state note. Reconciled the inventory as 162 general scenario rows plus 50 provider/method rows, preserving all 212 acceptance requirements and existing statuses; corrected the stale 129-row summary and repaired malformed dash encoding in the Phase 00 report. Reviewed residual PAY-005/PAY-018 source. Existing safeguards and URL host/redirect/body bounds are present, while `easypaisaIpnHandler` still fetches the optional caller-supplied URL before transaction lookup/shared claim. Safe remediation depends on verified legacy direct-reference and callback acknowledgment/retry semantics; this change remains blocked and no behavior was guessed. No source files changed. TypeScript passed; no tests were run. Three delegated agents lacked filesystem/shell access and provided no review. See `PHASE_01_COMPLETION_REPORT.md`; M01 implementation and acceptance remain IN_PROGRESS/NOT VERIFIED.

Shared wallet result conversion refinement (DEC-042, SF-07): venue summary changes are committed locally as `5cc6a8f` (TypeScript, Convex29/579 and Jest86/462/43TODO passed). Actual isolated mutations then reproduced eight failures/eighteen controls at extreme but individually valid numeric balances: dividing a safe integer-cent result by100 can map back to a different cent count, overcrediting a one-cent operation or leaving its debit/held reduction unchanged. walletSum now validates signed delta cents and requires the numeric result to round-trip to exactly the intended cents before any caller commits. This fixes credit/debit/hold/release/capture/refund/withdrawal/admin call sites without a new balance cap, rounding repair, policy change or ledger rewrite. Nine wallet controls plus two authenticated admin decisions and one withdrawal reservation case were added;99 focused cases pass, including exact replay and representable large-value credit/debit. Invalid-result tests verify unchanged balances/ledger and, for admin decisions, notifications/audit. Independent actual-source reviewer confirmed the final fix without tests. Final verification passes: TypeScript, full serial Convex 29 files / 591 tests and full Jest 86 suites / 462 passes / 43 existing TODOs. No timeout increased or TODO removed. These are synthetic/local boundary results, not evidence of live loss or deployed remediation. No actual provider/connected/native-build/reset/push operation.


Venue summary numeric refinement (DEC-041, SF-07/SF-11): previous visibility fix is locally committed as `ec34986` (TypeScript, Convex28/562, Jest86/462/43TODO passed). Fourteen new baseline cases failed: decimal aggregate drift, invalid historical payout ledger amounts and available balances accepted, unsafe aggregate totals, and a missing next-clearing date despite existing legacy eligibility. New sumMoney checks each nonnegative amount in integer cents, bounds the accumulated total and verifies exact numeric-cent roundtrip; all seven monetary summary aggregates use it and available balance is checked. Shared eligibility helper preserves the exact existing resolvedAt/24-hour fallback and now supplies the projected next date. No stored record is rounded/repaired and no financial writes occur. Original room payout rate/pilot/gross fallback and branch/Karachi periods remain unchanged; this does not validate every raw room payout field or fix lifetime collections. Corrected the overflow fixture to individually valid amounts before final verification. Seventeen focused numeric cases pass, including zero compatibility, unrelated categories/branch scope and numeric representability; earlier five visibility cases and settlement control also pass. Independent actual-source reviewer found no defect and confirmed these limits without tests. Final verification passes: TypeScript, full serial Convex 29 files / 579 tests and full Jest 86 suites / 462 passes / 43 existing TODOs. No timeout increased or TODO removed. No provider/connected/deployment/native-build/reset/push operation.


Venue pending-liability visibility (DEC-040, SF-11): after local history commit `300af44` (TypeScript, Convex27/557 and Jest86/462/43TODO passed), isolated tests reproduced old unpaid payouts hidden behind201 newer paid/unresolved rooms and an apparently exact201-obligation total truncated to200. Additive matchrooms owner/status/resolution/payout-marker index now selects completed/resolved rooms with absent legacy or pending markers before the shared200-row resource limit. The two disjoint ranges read at most201 candidate documents; overflow explicitly requires a complete review instead of reporting partial liabilities. Original amount/rate/branch/24-hour clearing calculations and ledger writes remain unchanged. Five new visibility cases and the existing clearing/settlement case pass; independent actual-source reviewer confirmed the fix without tests. First two harness runs each had five missing-required-field errors (playerUids, then slotsA/B); corrected fixtures preceded the actual three failures/two controls. An explicit-undefined test default was also corrected so legacy markers are genuinely absent. Added a typed summary return allowlist; first TypeScript run caught widened boolean/timezone return literals, corrected with literal annotations. Final verification passes: TypeScript, full serial Convex 28 files / 562 tests and full Jest 86 suites / 462 passes / 43 existing TODOs. No timeout increased or TODO removed. Lifetime ledger and branch-history collections, historical aggregate arithmetic and deployed byte/billing acceptance remain open. No actual provider/connected/index-push/native-build/reset/push operation.


Complete merged-history implementation (DEC-039, SF-08/SF-11): supersedes older statements that native merged history remains capped. New listCompleteHistoryPage lazily merges authenticated owner ledger and owner/Easypaisa attempt indexes using the installed convex-helpers 0.1.123 stream helper; creation time and document ID resolve timestamp ties. Cross-page owner/provider-scoped link lookups suppress duplicate attempts and enrich ledger support fields. Six consumed source rows plus one merge lookahead and at most six exact lookup documents bound each request; the 1MiB source budget may yield short/empty pages with an advancing cursor. This is local source/test evidence, not deployed byte/billing measurement. Existing array/offset endpoints retain compatibility. Native wallet uses complete cursors, loaded counts, explicit continuation/retry and owner/filter/request/mount guards; no fake lifetime total or automatic empty-page loop. Final verification: TypeScript, full serial Convex 27 files / 557 passes and full Jest 86 suites / 462 passes / 43 existing TODOs pass. Fourteen backend and four new native history controls pass; independent actual-source review found no concrete defect and ran no tests. The first TypeScript run exposed one test-only circular inference, corrected with an explicit endpoint-return type. The 1,010-row traversal is tested in four sequential checkpoints under unchanged five-second timeouts. First focused run had two failures / nine passes: the large traversal exceeded five seconds and one overly strict byte-budget assertion failed (the triggering document counts); both are retained evidence; no timeout increased or TODO removed. Offline package-lock-only npm command refused uncached registry metadata; direct dependency and lock root now explicitly pin the existing 0.1.123 resolution, verified against the installed package without upgrades. No provider/connected/deployment/native-build/reset/push operation.


Latest attempt-isolation verification: TypeScript, full Convex 25 files / 350 passes and full Jest 82 suites / 435 passes / 43 existing TODOs all pass after the final reviewed admin fixes. No TODO removed; no provider/connected operation or push. Historical pending checkpoints below are retained chronology.

## 2026-11-26 — Documentation establishment

- Cloned the dedicated migration branch into the previously empty `D:\matchhai_payfast` under explicit documentation-only authorization.
- Verified starting HEAD `ed173e603ed6a9cca9a7a9b934411821bc78f589`, origin and initially clean working tree; approved remote baseline/migration branches matched.
- Established the numbered standalone assessment, source inventory, security findings, provider contracts, architecture, milestone/test trackers, decision log, retirement, UAT, rollout and handover package.
- Mapped original PAY-001–023 and PAY-012A–E to revised milestones 00–09; continuous tests, incremental tables and wallet-first slices are explicit.
- Planning/source inspection is completed evidence only. All application implementation tasks and baseline tests remain NOT_STARTED or explicitly BLOCKED. No application source/schema/dependency/lockfile/config changes, credentials, transactions, builds, migrations or deployments.
- Documentation checks cover file/link/source-anchor/task/test consistency, safe content and documentation-only Git scope. Commit/push/remote SHA are reported after the commit exists; no implementation evidence is attributed to this documentation commit.
- Known gaps are provider contracts/entitlements, actual deployment/client/financial inventory, final settlement/fee/model approval, legal/store classification and future runtime/device/UAT/usage evidence. They are recorded gates, not omissions to guess around.
- Documentation-only validation checked all 14 requested files, 527 Markdown links including 451 immutable baseline source anchors, 28 PAY records, 10 milestone records, 14 security findings and 212 explicit test cases. Every task record has the required tracking fields; no application task is marked implemented/completed. Credential-pattern checks found no secret literals or personal/test banking identifiers. Exact baseline wallet/payment/booking-intent schemas are preserved as reference text, not changed application schema.

## Update discipline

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

## 2026-11-27 — Native attempt format and legacy isolation (PAY-003 / PAY-004 / PAY-005 / PAY-018 / PAY-019)

Post-review verification: TypeScript and serial full Convex 25 files / 350 tests pass (41 refresh/compatibility and 17 admin). Full Jest final rerun is in progress. Actual source review confirmed the two additional admin fixes; original failures remain recorded below.

Source review with actual filesystem/tool access identified two further isolation gaps before any mock writer exists: both V2 admin lists filtered provider after bounded global reads, and dashboard revenue counted paid mock bookings. Five new regressions failed (four hidden-row windows and revenue 123 instead of 100), then all 58 focused cases passed after provider predicates moved into index ranges. Reviewer confirmed fixes from source; it ran no tests. Final TypeScript passes; full Convex rerun is in progress. Full Jest 82 suites / 435 passes / 43 existing TODOs passed before these last admin query changes; rerun remains pending. No real provider/deployment/push operation.

- Final backend checks pass: TypeScript and serial full Convex 25 files / 345 tests (41 refresh/compatibility, 12 admin). Full Jest rerun running; security subset 97 passes / 17 existing TODOs. No new mock writer/receipt/application or actual provider operation.

- Quote history committed locally as `70a7f12`. Existing attempt schema permits explicit mock provider and optional native links/hosted-only fields; no synthetic attempt writer or receipt/financial application API enabled.
- Five reproduced legacy cross-provider failures and one admin visibility failure corrected with runtime legacy guards and provider predicates before bounded reads. Initial 15 TypeScript optional-field errors corrected by actual runtime narrowing, not fake hosted values. Interim TypeScript/security passed; final broader checks pending.
- Expanded 41 refresh/compatibility and 12 admin cases pass, including unsupported-provider callbacks, pointer/schedule preservation and global order collision refusal. Excerpt-only review requested collision/callback controls; parent ran tests. No actual network, connected schema/config/deployment or push.

## 2026-11-27 — Bounded owned synthetic quote history (PAY-003 / PAY-018 / PAY-019)

- Final TypeScript and serial full Convex 25 files / 333 tests pass; all 36 intent/history cases included. Security Jest 97 passes / 17 existing TODOs. Prior two cold-load timeout failures resolved without timeout change. Next: compatible provider-attempt format and legacy provider isolation before mock receipt/application.

- Foundation committed locally as `3fcb47e`. Added owner-indexed cursor history with 1..50 item pages and safe views; history remains inspectable after synthetic creation disable. No new schema or financial write.
- Initial 35 cases pass; two test-only TypeScript cursor-inference errors corrected explicitly. Expanded 36-case run had two cold-load timeouts during overlapping checks / 34 passes, including all history/cursor cases; serial final verification pending. Timeouts unchanged. Independent review was excerpt-only; requested foreign-cursor control added. No actual provider, connected operation or push.

## 2026-11-27 — Provider-independent synthetic intent foundation (PAY-003 / PAY-004 / PAY-006 / PAY-018)

- Full Jest compatibility rerun: 82 suites / 435 passes / 43 existing TODOs. Intent-only foundation verified locally; remaining core/mock/real/native milestones remain open.

- IPN network bounds committed locally as `dae347b`. Added typed synthetic topup quote/status/capability APIs and additive intent/creation-event tables with bounded owner/environment/key identity. No attempt/receipt/application, native flow, wallet write or method transport yet; initiation explicitly unavailable.
- Twenty-seven focused cases and final TypeScript/full Convex 25 files / 324 cases/security Jest 97 passes / 17 existing TODOs pass; global network denial and legacy balance/history preservation checked. No pre-change defect claim for this new feature. Independent reviewer assessed excerpts only.
- Offline API template generation preserved existing component declarations; full CLI helper import first failed on absent `@sentry/node` without writes. No package/lockfile upgrade, connected codegen/configuration, provider transaction, deployment or push. New synthetic example flags default disabled. Receipt/application and new-obligation retention are next; M01/M02 remain IN_PROGRESS.

## 2026-11-27 — Optional IPN URL network bounds (PAY-005 / PAY-008 / PAY-018 / PAY-019)

- Final TypeScript/full Convex 24 files / 297 passes (all 15 lookup cases) and security Jest 97 passes / 17 existing TODOs pass. No actual provider request. Remaining callback authenticity, pre-claim amplification and provider compatibility gates retained.

- Seat cleanup committed locally as `55e207c`. Seven reproduced lookup failures corrected: unsafe credentials/ports, redirects, unbounded response reading and body-before-status. Enforces 64 KiB actual streamed bytes and cancellation; inquiry still provides financial facts.
- Thirteen focused and 30 adjacent inquiry cases passed before two stream-error controls. Security Jest 97 passes / 17 existing TODOs; TypeScript/full Convex pending. Independent review was excerpt-only. Pre-claim URL amplification/authenticity/provider compatibility remain open. No network, connected operation or push.

## 2026-11-27 — Seat payment notification read boundary (PAY-005 / PAY-018 / PAY-019)

- Final TypeScript, full Convex 23 files / 282 tests and security Jest 97 passes / 17 existing TODOs pass. Includes six notification tests and second-type/schedule rollback. Next: IPN URL network bounds, with amplification/authenticity gates retained separately.

- Administrative withdrawal decisions committed locally as `8363115`. Seat payment notification cleanup now uses an additive exact owner/intent/type/status index and explicit bounded review, preserving atomic financial rollback.
- Two pre-change bound assertions failed, then five focused and 38 adjacent cases passed; a sixth rollback control added after excerpt-only review. TypeScript/security Jest 97 passes / 17 existing TODOs pass; full Convex running. Actual deployed read/billing/index compatibility and other growing scans remain open. No provider or connected operation, public push or full-migration completion claim.

## 2026-11-27 — Administrative withdrawal reservation decisions (PAY-005 / PAY-015 / PAY-018)

- Final local checks pass: TypeScript, Convex 22 files / 276 tests (33 decision cases), full Jest 82 suites / 435 passes / 43 existing TODOs. Security Jest 97 passes / 17 existing TODOs. No restricted operation or public push.

- Team original-payment refunds committed locally as `64bb6b9` after TypeScript, full Convex 21 files / 243 passes and security Jest 97 passes / 17 existing TODOs.
- Reproduced 15 independent decision failures / 3 controls, then corrected with shared unchanged wallet cents arithmetic and pending reservation evidence checks. Expanded 27 decision cases pass; six compatibility controls and final broad checks pending. No bank transfer, provider operation, connected configuration, deployment or push.
- Excerpt-only independent review identified historical absent-marker semantics as a compatibility gate; retained existing behavior and documented actual writer/data inventory requirement. Next independent work: bounded notification reads during financial confirmation.

## 2026-11-26 — Team original-payment refund caller (PAY-005 / PAY-014 / PAY-018)

- Inquiry slice committed locally as `0cc0d6d`. Team rejection/repair now uses exact original purchase evidence and the shared refund primitive; removed direct balance minting and historical ceiling. Indexed source history explicitly refuses overflow; unbounded bulk challenge scan remains open.
- Seven initial behavioral failures and one cumulative cents-summary failure corrected; 12 focused passes, TypeScript passes after correcting test-fixture literal widening, security Jest 97 passes / 17 existing TODOs. Full Convex 21 files / 243 passes. Independent review was excerpt-only; no provider operation, push or deployment.
- Broadcast refund helper traced as uncalled; active administrative withdrawal reservation release is next for reproduction. No full-migration completion claim.

## 2026-11-26 — Owner refresh and shared legacy inquiry claims (PAY-005 / PAY-008 / PAY-018 / PAY-019)

- Full compatibility rerun passed: Jest 82 suites / 435 passes / 43 existing TODOs, TypeScript and Convex 20 files / 231 passes. Inquiry slice verified locally; remaining URL/provider/device gates stay open.

- Final backend checks pass: TypeScript, full Convex 20 files / 231 tests, security Jest 19 suites / 97 passes / 17 existing TODOs. Full Jest compatibility rerun running. Next: reproduce legacy team refund bypass of original-payment guard; optional provider-URL fetch remains open.

- First broad checks passed (TypeScript; Convex 20 files / 216 tests). Review then reproduced older pending response overwriting paid evidence, and self-review reproduced lost continuation when foreground moved a scheduled deadline; corrected both. Timeout is locally bounded to120000ms; optional scheduled reservation deduplicates/rearms one future job.
- Expanded focused suite 30/30 and security Jest 97 passes / 17 existing TODOs pass; final broad rerun pending. Independent reviewer assessed excerpts only.

- Team linkage committed locally as `3ecb793`. Reproduced four refresh ownership failures, three inquiry amplification/paid-retry failures and two pending-job continuation/exhaustion failures.
- Owner-bound public refresh, shared atomic generation lease/cooldown, one inquiry parser and bounded pending continuation implemented. Old optional-field records, late expired verified funds and stale-worker cleanup covered.
- Fifteen fully mocked cases pass, including HTTP callback/return coalescing; global network-denial assertion passes. Security Jest 97 passes / 17 existing TODOs. Final TypeScript/full verification pending. Provider-URL lookup amplification remains open; no actual provider operation, connected change or push.

## 2026-11-26 — Team provider hold funding linkage (PAY-005 / PAY-010 / PAY-018)

- Final checks passed: TypeScript, full Convex 19 files / 201 tests, security Jest 19 suites / 97 passes / 17 existing TODOs. Follow-up public refresh ownership investigation is a separate slice.

- Full Convex 19 files / 200 tests passed before final independent excerpt review addition. Conflicting alternate capture/release history reproduced one failure / 15 controls, corrected with exact canonical resolution proof; team suite now 16/16 passes. Final broad checks pending; reviewer had no tools/filesystem.

- Purpose isolation committed locally as `f653512`. Reproduced seven missing funding/purpose/currency/KYC/precision failures and a later false held-marker failure.
- Shared indexed legacy reader consolidates room/seat/walk-in links; team checks the same exact completed owned deposit, stored purpose/current KYC and original hold/capture evidence. Genuine funds remain wallet credit on denied fulfillment.
- Twelve focused cases, 78 adjacent cases and TypeScript/security Jest 97 passes / 17 existing TODOs passed before final three resolution controls. Final full verification running. No provider contract/provenance claim, policy change, connected operation or push.

## 2026-11-26 — Checkout purpose isolation (PAY-005 / PAY-008 / PAY-018)

- Full compatibility rerun passed: Jest 82 suites / 435 passes / 43 existing TODOs. Final TypeScript and Convex 18 files / 185 tests also passed. Slice verified locally; next is team hold funding linkage/current KYC.

- Final TypeScript and full Convex 18 files / 185 tests pass; security Jest 97 passes / 17 existing TODOs. Full Jest compatibility rerun pending.

- Previous create slice committed locally as `ea17955`. Reproduced nine checkout/recovery failures with five controls after fixing historical skill fixture. Rejects mixed/malformed/booking-coupled purposes before writes and at stored domain funding boundaries.
- Shared original credit helper preserves verified ambiguous funds once; sticky review blocks automatic fulfillment and retains prior paid/fulfilled history. Twenty new cases pass. Separate team-hold funding linkage, complete typed quotes and inquiry claims remain open.
- Adjacent 61 Convex cases and security Jest 97 passes / 17 existing TODOs passed before final expansion; final TypeScript/full checks pending. Reviewer assessed excerpts only. No connected operations, push, pricing or recovery-policy change.

## 2026-11-26 — Create totals and capped-quote replay (PAY-005 / PAY-011 / PAY-018)

- Final checks passed: TypeScript, full Convex 17 files / 165 cases, security Jest 19 suites / 97 passes / 17 existing TODOs. Four resumed fixture ID type errors corrected with database ID validation. Next: checkout purpose isolation; M01 and migration remain IN_PROGRESS.

- Review expanded coverage to 38 domain cases; full Convex 17 files / 165 passes. Independent excerpt review found legacy field/default gaps (six reproduced failures); final self-review found omitted new-room team mode (one reproduced failure). Both corrected; exact legacy/free replay, ambiguous historical refusal and exact-balance price-cap controls pass. Reviewer had no filesystem/test tools; execution is parent-verified.

- Legacy evidence committed locally at `22f4b5e`. Reproduced 11 accepted inconsistent create inputs plus one already-safe Infinity response classified poorly; new consistency/range/currency/seat checks preserve existing rounded/free/captain totals.
- Priced-zone controls separately reproduced quote-cap retry conflict and provider overcharge. Optional original request identity binds new rooms; charge uses persisted server total. Internal provider creation/debit now atomic; redundant gateway room debits removed. Real excess remains wallet credit.
- Twenty-seven domain cases and two recovery controls pass, including venue repricing retry and spent-funding rollback. Final TypeScript/security checks pending. No pricing policy change, historical rewrite, provider transaction, deployment or push.

## 2026-11-26 — Legacy provider evidence refusal boundary (PAY-008 / PAY-018)

- Final checks: TypeScript passed; full Convex 17 files / 135 passes; security Jest 97 passes / 17 existing TODOs. Earlier concurrent first-admin timeout retained (134 passes / one timeout); separate full run passes without timeout changes. Distinct caller/provenance/identity self-review completed.

- Admin diagnostics committed locally at `135acb6`. Reproduced 12 unsafe credit cases and two later receipt reuse/identity failures. New direct successful-inquiry fact gate blocks missing/mismatched facts, expected/request/callback substitutions and non-inquiry status hints.
- Removed finalize/IPN expected amount/reference injection; added conservative provider/reference collision index and preserves applied receipt identity. Unknown live response contracts remain pending/review under DEC-018; no PayFast/provider contract inferred or historical verification fabricated.
- Twenty expanded verification cases and 97 security Jest cases pass (17 existing TODOs); adjacent recovery/walk-in controls pass with complete synthetic response evidence. Full final checks pending. No provider operation, connected configuration/deployment or push.

## 2026-11-26 — Admin payment diagnostic projections (PAY-005 / PAY-018)

- Owner wallet projection committed locally at `1b69cee`. Added installed auth-component test harness; corrected page-export fixture typo before valid five-failure / three-control reproduction.
- Shared display-only allowlists and runtime validators protect legacy/V2 lists, page, detail and debug. Raw provider bodies and free-form text omitted; safe codes, business references and amount-mismatch reconciliation retained. Duplicate detail references fail for review; authorization gates unchanged.
- Eleven admin and eleven customer projection cases, TypeScript and 98 adjacent Jest cases pass (17 existing TODOs). Distinct self-review covers consumers and read-only behavior; provider authenticity and broader privacy review remain pending. No push/deployment/connected configuration.

## 2026-11-26 — Owner wallet data projections (PAY-005 / PAY-018 / PAY-019)

- Matchroom authority committed locally as `fc42e02`. Reproduced two wallet DTO leaks; added explicit metadata/row return allowlists, safe display enums/masks and fixed error code diagnostics. Retained financial/support identity and native masked-phone display.
- Bounded legacy array history refuses oversized results; current paged truncation remains explicit and full historical pagination is pending. No wallet write behavior changed.
- TypeScript passed; 31 focused Convex cases and 97 security Jest cases passed (17 existing TODOs). Preserved two initial stale source-contract failures; updated contracts with behavioral acceptance. Admin projections remain open; no connected operations or push.

## 2026-11-26 — Matchroom payment authority (PAY-005 / PAY-010 / PAY-011)

- Final checks passed: TypeScript, focused Convex 32 cases and adjacent security Jest 42 cases. Distinct self-review traced public/internal authority and legacy recovery callers; no provider authenticity or full migration closure claimed.

- Refund slice committed locally at `033865e`.
- Corrected enabled-game test fixture before valid 4-failure / 1-control reproduction. Public matchroom create/seat endpoints now reject provider-reference inputs. Legacy internal finalizers require matching stored payment/deposit and persisted purpose, exact amount/currency, owner and current KYC.
- Eight focused cases and two adjacent late-payment recovery cases pass. Recovery fixture now explicitly represents a KYC-verified successful payer. TypeScript/broad regression pending; provider authenticity and server quote architecture remain open.

## 2026-11-26 — Original-payment refund limits (PAY-005 / PAY-014 / PAY-018)

- Final checks: TypeScript passed after context typing; Jest 82 suites / 435 passes / 43 existing TODOs; Convex 14 files / 91 passes. Distinct self-review covered both domain callers and historical linkage; no independent tool-enabled review claimed.

- Reset safeguards committed locally as `7b726c7`.
- Reproduced nine refund boundary failures. Added completed owned PKR source checks and cumulative remainder across historical reference/capture/ID links in the same mutation. Pending/conflicting history fails closed; failed attempts do not consume remainder.
- Room-specific historical lookup replaces recent-250 search; paid flags and fallback arguments cannot generate unbacked credit. Missing/ambiguous evidence requires financial review under DEC-017; existing financial records unchanged.
- Seventeen refund tests and full Convex 14 files / 91 cases pass; final TypeScript/Jest pending. Gateway refund execution and release gates remain open. No deployment, connected configuration, provider operation or push.

## 2026-11-26 — Production reset retention safeguards (PAY-005 / PAY-018)

- Final verification: TypeScript passed, Convex 13 files / 74 tests passed, Jest 82 suites / 435 tests passed / 43 existing TODOs. Reset suite expanded to nine cases; projection suite to six. Preserved earlier concurrent timeout/source-contract failures and confirmed clean separate reruns without changing timeout.

- Customer DTO slice committed locally at `5b683d120ea36d7ecee797fd59742ec22ab5aa4b`.
- Added shared fail-closed synthetic reset guard to orchestration, destructive batches and protected resource-reset helper. Production/unknown targets cannot be bypassed with reset flags or tokens. Added runtime returns and an off-by-default placeholder; no actual environment modified.
- Eight local in-memory tests pass after seven original failures; typecheck pending. No actual database reset, migration, provider operation, deployment or push.

## 2026-11-26 — Customer payment DTOs (PAY-005 / PAY-018)

- Walk-in slice committed locally at `845144a7ea22a4ad29e29f2ab3294ab60dbac4fc`.
- Reproduced raw owner history and arbitrary provider text/instruction projection. Added explicit history DTO, safe instruction/state projection and runtime return validators without changing money processing.
- Four projection controls and two neighboring recovery cases pass; typecheck pending. Admin/other history projection review remains open; no provider/deployment/push operations performed.

## 2026-11-26 — Walk-in funding boundary (PAY-005 / PAY-011 / PAY-018)

- Withdrawal follow-up committed locally at `15973bdd15aee8635fdab6256b8237d8a498de86`.
- Reproduced public funding-source bypass and unsupported internal finalization. Rejected public source references, bound legacy creation to the stored top-up purpose and completed linked deposit, and retained KYC/owner/source-purchase checks.
- Local walk-in controls preserve wallet/free/venue-pay/guest-pay creation and mocked legacy replay. Focused 14 Convex / 34 Jest checks pass; typecheck pending. No claim of PayFast contract or provider-connected verification.

## 2026-11-26 — Withdrawal request identity and retry (PAY-005 / PAY-018)

- Wallet primitive slice committed locally at `85be8b071fd760610cb26d48e1d640ee16834891`; no push or deployment.
- Extended withdrawal regressions identified full-balance retry failure, destination identity based on suffix only, precision rounding and ambiguous legacy retry. Fixed actual reservation boundary while preserving exact legacy requests and existing payout policy.
- Focused 20 withdrawal and 17 wallet cases pass; no connected operations or provider calls. Typecheck pending at this checkpoint. Remaining M01 findings continue independently.

## 2026-11-26 — Wallet primitive hardening in progress (PAY-005 / PAY-018)

- Previous verified implementation: `1214ae0c7741282d94973788aff7d9cf03f4daba`, local only. Broad evidence at that slice: TypeScript pass; Jest 82 suites / 435 passes / 43 todo; Convex 9 files / 22 passes.
- Wallet regressions reproduced reference, target, numeric and hold defects. Implemented source identity checks, explicit internal recipients, checked cent arithmetic and original hold remainder. Preserved two genuine credits with one room purchase after neighboring recovery caught a stricter-than-domain identity.
- Expanded local wallet suite passed 17/17; full verification pending. Refund remainder and other M01 work remain open. No provider transaction, build, connected migration/configuration, deployment or push.

## 2026-11-26 — Implementation orientation started (PAY-001 / PAY-021)

- Baseline install completed with unchanged dependencies. TypeScript passed; initial Jest/Convex failures and dependency audit results retained in trackers. Fixed only source-reader CRLF portability and stale dated test fixture; focused reruns passed 27 Jest / 5 Convex tests.
- M01 withdrawal regression reproduced the direct reservation KYC gap, then existing policy guard at the mutation passed all seven local boundary tests. Broader validation and immutable commit evidence pending; no deployment or push.

- Founder authorized local/mocked M00–M08 implementation; recorded scope in DEC-014 and public-repository confidentiality restriction in DEC-015.
- Revalidated dedicated workspace/origin/branch, matching local/remote documentation HEAD and approved baseline ancestry; working tree initially clean.
- Reviewed canonical payment package, repository instructions and Convex guidance. Inspected local validation scripts; dependencies absent, locked install started with lifecycle scripts disabled. Actual application baseline results pending.
- No application code, provider transaction, native build, connected configuration, migration or deployment performed. No push. Independent reviewer tooling unavailable; no independent review result claimed.

Append dated changes with responsible task/milestone, actual implementation SHA, executed evidence and pending tests. Preserve earlier factual source references. Do not write anticipated provider/test/deployment outcomes as completed history.

## 2026-11-27 — Phase 03 provider documentation reconciliation and closeout

- Reviewed all seven files in the founder-provided `docs/payfast-documentation/` folder and reconciled them against PF-01–08. The v2.3 guide documents hosted checkout/GET notification, not a complete native direct method. Account-specific onboarding correspondence confirms sandbox credentials were issued (values omitted) and commercial method scope, but not direct API entitlement.
- The two terms PDF files each contain only one physical page although their text labels page 1 of 11; full agreements remain unavailable. Embedded/image-only material was not independently OCRed. These limitations are recorded in `PROVIDER_DOCUMENTATION_REVIEW.md`.
- No evidence resolves the distinct legacy Easypaisa callback blocker; no independent source gap was identified in M02 or M03. No application source changed and no tests were run. All milestone/task/test statuses and the 212 acceptance requirements remain unchanged.
- PayFast native RTP/QR, bank account, Easypaisa/JazzCash, inquiry, callbacks, refunds/reversals, reconciliation and settlement remain method-specific M04 evidence gates. No provider action, native build, deployment or push occurred.

DEC-043 venue history and cent display is now committed at 727ccb0. It adds a bounded owner-indexed venue transaction page, retains pagination split/continue metadata through branch filtering, validates safe row projections, and switches the venue wallet to explicit continuation and cent-preserving display. Recovery checks passed: TypeScript, Convex 14/14, UI 3/3. These are focused slice checks only. Legacy numeric paging, lifetime collections, deployed usage/billing, device and provider acceptance remain open. No provider, connected, build, index-push, reset, deployment or push operation occurred.

## 2026-12-06 ? Migration continuity reconciliation

- Reconciled current source, Git state, provider API evidence, acceptance inventory, milestone/task statuses, and release gates. Current snapshot is recorded in `00_README.md`, `CURRENT_STATE.md`, and `06_MILESTONE_TRACKER.md`; the implementation handover and rollout guide now use the same status.
- Rechecked public PayFast API v2.3 references and recalculated SHA-256 for all 17 local provider evidence files. Corrected the two additional-document hashes; originals remain untracked and excluded from export.
- Regenerated the founder manual application checklist for December 6 with the current source checkpoint and explicit applicability note. This is a documentation artifact, not app/device test evidence.
- The supplied `documents(1).zip` / `docs/payments.zip` archive was not present in the workspace or known attachment location, so byte comparison is not claimed. No source implementation, provider transaction, migration, deployment, or push was performed.

## 2026-12-17 — production acceptance continuation

Founder-authorized provisional PayFast production configuration is present on `graceful-ant-859`: `PAYFAST_PRODUCTION_MERCHANT_NAME=Matchhai`, `PAYFAST_PRODUCTION_PROCESS_CODE=00`, a generated 64-character Base64URL secret `PAYFAST_PRODUCTION_SIGNATURE`, `PAYFAST_PRODUCTION_VERSION=MATCHHAI-1.0.1`, and `PAYFAST_PRODUCTION_TXNDESC=Matchhai Gaming and Esports Payment`. Ali has not yet confirmed these conventions. The existing merchant ID, secured key, token endpoint and form endpoint are present. The eight production authorization/initiation gates remain `0` pending method, financial, receipt-binding, refund and settlement readiness. No genuine payment was initiated.

One production VeevoTech OTP delivery was accepted and verified after Founder recharge confirmation. The code and phone are omitted. No account signup or Didit flow was completed. All 64 Convex test files / 820 tests passed, and the full Jest suite passed (112 suites, 705 passed, 43 existing TODO); TypeScript passed. Production configuration values and exact remaining provider actions are documented in the QA continuation handover. Full npm production dependency audit result is pending.
