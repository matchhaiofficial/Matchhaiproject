# Persistent test inventory

Venue pending-liability visibility (DEC-040, SF-11): after local history commit `300af44` (TypeScript, Convex27/557 and Jest86/462/43TODO passed), isolated tests reproduced old unpaid payouts hidden behind201 newer paid/unresolved rooms and an apparently exact201-obligation total truncated to200. Additive matchrooms owner/status/resolution/payout-marker index now selects completed/resolved rooms with absent legacy or pending markers before the shared200-row resource limit. The two disjoint ranges read at most201 candidate documents; overflow explicitly requires a complete review instead of reporting partial liabilities. Original amount/rate/branch/24-hour clearing calculations and ledger writes remain unchanged. Five new visibility cases and the existing clearing/settlement case pass; independent actual-source reviewer confirmed the fix without tests. First two harness runs each had five missing-required-field errors (playerUids, then slotsA/B); corrected fixtures preceded the actual three failures/two controls. An explicit-undefined test default was also corrected so legacy markers are genuinely absent. Added a typed summary return allowlist; first TypeScript run caught widened boolean/timezone return literals, corrected with literal annotations. Final verification passes: TypeScript, full serial Convex 28 files / 562 tests and full Jest 86 suites / 462 passes / 43 existing TODOs. No timeout increased or TODO removed. Lifetime ledger and branch-history collections, historical aggregate arithmetic and deployed byte/billing acceptance remain open. No actual provider/connected/index-push/native-build/reset/push operation.


Complete merged-history implementation (DEC-039, SF-08/SF-11): supersedes older statements that native merged history remains capped. New listCompleteHistoryPage lazily merges authenticated owner ledger and owner/Easypaisa attempt indexes using the installed convex-helpers 0.1.123 stream helper; creation time and document ID resolve timestamp ties. Cross-page owner/provider-scoped link lookups suppress duplicate attempts and enrich ledger support fields. Six consumed source rows plus one merge lookahead and at most six exact lookup documents bound each request; the 1MiB source budget may yield short/empty pages with an advancing cursor. This is local source/test evidence, not deployed byte/billing measurement. Existing array/offset endpoints retain compatibility. Native wallet uses complete cursors, loaded counts, explicit continuation/retry and owner/filter/request/mount guards; no fake lifetime total or automatic empty-page loop. Final verification: TypeScript, full serial Convex 27 files / 557 passes and full Jest 86 suites / 462 passes / 43 existing TODOs pass. Fourteen backend and four new native history controls pass; independent actual-source review found no concrete defect and ran no tests. The first TypeScript run exposed one test-only circular inference, corrected with an explicit endpoint-return type. The 1,010-row traversal is tested in four sequential checkpoints under unchanged five-second timeouts. First focused run had two failures / nine passes: the large traversal exceeded five seconds and one overly strict byte-budget assertion failed (the triggering document counts); both are retained evidence; no timeout increased or TODO removed. Offline package-lock-only npm command refused uncached registry metadata; direct dependency and lock root now explicitly pin the existing 0.1.123 resolution, verified against the installed package without upgrades. No provider/connected/deployment/native-build/reset/push operation.


Latest attempt-isolation verification: TypeScript, full Convex 25 files / 350 passes and full Jest 82 suites / 435 passes / 43 existing TODOs all pass after the final reviewed admin fixes. No TODO removed; no provider/connected operation or push. Historical pending checkpoints below are retained chronology.

The original documentation commit contains source-inspection evidence only. Actual implementation-chat execution begins below; no historical audit pass is adopted as current verification. Individual pending cases remain open until their own acceptance is observed.

## Status and execution rules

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

### Native attempt compatibility and legacy isolation — 2026-11-27

Post-review verification: TypeScript and serial full Convex 25 files / 350 tests pass (41 refresh/compatibility and 17 admin). Full Jest final rerun is in progress. Actual source review confirmed the two additional admin fixes; original failures remain recorded below.

Source review with actual filesystem/tool access identified two further isolation gaps before any mock writer exists: both V2 admin lists filtered provider after bounded global reads, and dashboard revenue counted paid mock bookings. Five new regressions failed (four hidden-row windows and revenue 123 instead of 100), then all 58 focused cases passed after provider predicates moved into index ranges. Reviewer confirmed fixes from source; it ran no tests. Final TypeScript passes; full Convex rerun is in progress. Full Jest 82 suites / 435 passes / 43 existing TODOs passed before these last admin query changes; rerun remains pending. No real provider/deployment/push operation.

Final backend run passes: TypeScript and full serial Convex 25 files / 345 tests. All 41 refresh/compatibility and 12 admin cases included; original five mixed-provider failures and admin-volume failure corrected. Full Jest compatibility rerun pending. No real transport or connected schema validation claimed.

Expanded `paymentRefreshAuthority.test.ts` from 30 to 41 cases and `adminPaymentProjection.test.ts` from 11 to 12. Schema acceptance is explicitly tested without fake hosted fields. First schema typecheck produced 15 optional-return-field errors, corrected with validated typed legacy guards (no casts/default fake values); interim TypeScript passed, final rerun pending. Valid reproduction: five isolation failures / 31 controls; separate bounded admin visibility failure / 11 controls. Final focused result 53/53 passes, including no-op bookkeeping, forced retry preserving mock row, new mock volume not hiding active legacy attempt, HTTP callbacks preserving balances/pointers/jobs, and cross-provider duplicate order identity refusal. No actual provider I/O; existing global network-denial assertion remains. No initiation/receipt/application or actual new schema deployment acceptance claimed. Broad checks pending.

### Owned quote history — 2026-11-27

Final verification supersedes pending run below: TypeScript passes; serial full Convex 25 files / 333 tests, including all 36 intent/history cases; security Jest 97 passes / 17 existing TODOs. Foreign-cursor isolation passed. Previous two timeout failures are retained and resolved by running without overlapping heavy checks, not increasing timeout. No financial processing or measured deployed usage claim.

Added nine history cases to intent suite: complete three-row cursor paging across seven own records, foreign owner isolation, no request key/fingerprint projection, six unsafe page sizes, anonymous/disabled-history controls and cross-owner cursor reuse. Initial 35-case suite passed before final cursor control; TypeScript reported two test-only inferred cursor/result errors, fixed with explicit generated return type. Expanded 36-case run overlapped heavy checks and hit two 5-second cold-load timeouts / 34 passes; history/cursor controls passed. Serial full verification pending; no timeout changes or disabled assertions. Actual deployed byte/billing/cursor acceptance remains pending; this endpoint pages synthetic quote records, not a completed merged wallet/payment ledger.

### Synthetic intent foundation — 2026-11-27

Full compatibility rerun passes: Jest 82 suites / 435 cases / 43 existing TODOs, in addition to TypeScript/full Convex 25 files / 324 cases and security Jest. No TODO removed or failure suppressed.

`convex-test/paymentIntentFoundation.test.ts`: 27/27 first implementation cases pass; no pre-existing defect reproduction attributed to this new feature. Full Convex 25 files / 324 passes, TypeScript and security Jest 97 passes / 17 existing TODOs pass. Covers immutable exact-cent quote/event, eight concurrent retries, changed-input collision, duplicate stored identity review, owner separation, anonymous/foreign status denial, KYC/suspension, money/key validation, production/unknown/non-synthetic fail-closed gates, disabled-history recovery and runtime unsupported purpose/currency denial. Explicit global network-denial assertion and unchanged user balances/holds/legacy rows prove no transport or financial application in this slice. Review assessed supplied excerpt only; parent executed tests. Attempt/receipt/application/native/provider/end-to-end acceptance remains pending.

### IPN lookup network bounds — 2026-11-27

Final full Convex: 24 files / 297 passes, including all 15 lookup cases and read/cancellation error controls. TypeScript and security Jest 97 passes / 17 existing TODOs pass. No request went to a real provider; mock lookup and inquiry implementations are explicit. Remaining connected compatibility/authenticity/amplification acceptance is unchanged.

`convex-test/ipnLookupBoundary.test.ts`: initial seven failures / two controls. After correction, 13 focused passes plus 30 inquiry cases. Covers credential/non443 rejection before mocked fetch, HTTPS/exact-host controls, redirect option and redirected/3xx refusal, declared/actual oversize, false small Content-Length with cancellation, exact byte-limit acceptance, split UTF-8 and early non-success rejection. Two read/cancellation failure controls added from excerpt review; final TypeScript/full Convex pending. Security Jest 97 passes / 17 existing TODOs. Review was excerpt-only without source/test access. Actual provider/request acknowledgement compatibility, pre-claim amplification and read-cost measurements remain open; no real network or credential use.

### Seat notification read boundary — 2026-11-27

Final six-case suite passes in full Convex 23 files / 282 cases; TypeScript and security Jest 97 passes / 17 existing TODOs pass. Second-type overflow explicitly proves first-type, hold/roster/intent and schedule rollback. Current source writers supply string Convex IDs (`intentId` or `String(intentId)`); deployed historical shape inventory is still pending.

`convex-test/seatNotificationBoundary.test.ts`: two pre-change local bound-assertion failures / two controls; after indexed bounded cleanup all five expanded focused cases passed, plus 38 adjacent funding cases. Controls preserve foreign payer, unrelated intent/type, terminal records, actual one hold/retry, 600 unrelated notifications and complete 512-row matching batch. A sixth second-type overflow case was added from excerpt review; snapshots include financial schedules to verify atomic rollback, final full Convex pending. TypeScript and security Jest 97 passes / 17 existing TODOs pass. These are local behavioral bounds, not measured deployed read/byte/billing acceptance; separate room notification scan remains open. Canonical current writers use Convex string IDs; malformed historical coercions are not silently canonicalized.

### Withdrawal decision execution — 2026-11-27

Final verification supersedes pending results below: all 33 decision cases pass within full Convex 22 files / 276 passes; final TypeScript passes; full Jest 82 suites / 435 passes / 43 existing TODOs. No tests or timeouts were disabled/increased. Existing bank-proof and historical deployed-data acceptance remains pending.

`convex-test/withdrawalDecisionBoundary.test.ts`: initial coarse four-case run had three failures / one control; expanded independent anomaly cases reproduced 15 failures / 3 controls. Corrected decimal addition, invalid amount/currency/balance acceptance and contradictory pending reservation evidence. Expanded 27 cases pass, including concurrent opposite decisions, approval once/retry, legacy unreserved behavior, malformed timestamp, safe-result overflow and actual invalid admin session. Six historical currency, orphan and timestamp/status contradiction controls added; final TypeScript/full Convex pending. Adjacent wallet/reservation run: 55 passes before expansion. Security Jest: 19 suites / 97 passes / 17 existing TODOs. Reviewer assessed supplied excerpts only and could not inspect files or run tests; historical missing-marker semantics remain an explicit inventory gate, not assumed real-world evidence.

### Baseline execution started — 2026-11-26

Team original-payment refunds: `convex-test/teamRefundBoundary.test.ts` 12/12 passes. Initial reproduction: seven failures / one valid control; later exact cumulative cents summary failed once and was corrected using integer minor units. Cases cover paid marker without source, amount conflict, ambiguous original, partial prior refund, foreign retry, unlinked time/reference fallback, exact historical cents, valid once/retry, historical completed retry and side-B/incomplete controls. TypeScript initially reported two fixture literal-widening errors; corrected without production casts, rerun passes. Security Jest 19 suites / 97 passes / 17 existing TODOs. Final full Convex 21 files / 243 passes. Reviewer assessed supplied excerpts only (no filesystem/test access); requested side-B/incomplete controls were added. Unbounded bulk challenge repair and operational historical exception recovery remain pending.

Inquiry final compatibility rerun passed: Jest 82 suites / 435 cases / 43 existing TODOs; TypeScript and Convex 20 files / 231 cases also passed. All final 30 inquiry cases included; pending URL/provider/device/usage acceptance is retained.

Final inquiry backend checks passed: TypeScript and all Convex 20 files / 231 tests; security Jest 19 suites / 97 passes / 17 existing TODOs. Full Jest compatibility rerun running. Includes final 30-case expiry/paid-proof/job-race expansion; no timeouts changed. Earlier 216-test pass remains pre-review evidence.

Inquiry review expansion: pre-expansion TypeScript passed and full Convex 20 files / 216 passed. Excerpt reviewer raised oversized timeouts and stale generation result; overlapping old pending response reproduced paid receipt/raw-evidence overwrite (1 failure / 15 controls) despite unchanged balance, corrected by preserving applied records on nonpaid hints. Seven invalid timeout inputs now produce no writes/calls under local 120000ms maximum. Separate early-worker/new-foreground-due regression reproduced missing continuation (1 failure / 23 controls); corrected atomic future-job reservation/rearm. Final focused 30/30 passes, including duplicate eight-worker -> one inquiry/one continuation and five invalid retry budgets. Security Jest 97 passes / 17 existing TODOs; final broad checks pending. No provider timing SLA inferred.

Inquiry ownership/claim slice after `3ecb793`: original refresh 4 failures / 2 owner controls; adding amplification tests reproduced 3 failures / 6 controls (8 concurrent -> 8 calls, immediate repeat -> 2, paid -> 1). New ownership + shared claim passes. Two later scheduled recovery cases exposed no pending continuation and false exhaustion; fixed using existing chain budget/timing. Final focused `paymentRefreshAuthority` 15/15: denied callers cause zero inquiry/writes, owner hints/no hints work, 8 concurrent/HTTP callback/return coalesce to one, paid makes zero, stale generation cannot release newer lease, configured timeout determines expiry, transport failure preserves state/releases lease/cooldown, and old expired complete evidence credits once. Mocked Node handler prevents real provider transport import; global fetch denial and disabled analytics assert no network. Security Jest 97 passes / 17 existing TODOs. Final TypeScript/full Convex pending; provider-URL lookup amplification remains open.

Team slice final checks passed: TypeScript, Convex 19 files / 201 cases, security Jest 19 suites / 97 passes / 17 existing TODOs. Final 16 team cases include conflicting resolution correction. New separate public refresh authority tests are prepared after this run and are not counted in those results.

Team review expansion: first full Convex 19 files / 200 cases passed (15 team cases). Independent excerpt-only reviewer identified captured hold with conflicting alternate resolution; added test reproduced 1 failure / 15 controls. Captured replay now requires exactly the one canonical capture across original-hold resolution index; extra/duplicate/conflicting rows require review. Final focused team 16/16 passes; final TypeScript/full rerun pending. Reviewer could not inspect files/run tests; all execution parent-local.

Team provider finalization after `f653512`: reproduced 7 failures / 1 valid control (missing funding; wrong side/plain/mixed purpose; USD; current KYC; fractional amount). Shared reader/domain checks then passed expanded 11 cases, including missing deposit and complete synthetic inquiry credit/hold once with revoked-KYC wallet retention. Added false-held-marker regression first failed (1 failure / 11 passes), then 12/12 and adjacent critical 5/5 passed. Shared room/seat/walk-in/checkout subset 78 passed before final hold-history expansion. TypeScript and security Jest 97 passes / 17 existing TODOs passed; three new release/missing-capture/valid-capture replay controls and full Convex currently running. CHAL-* remains IN_PROGRESS for full domain architecture/concurrency/provider acceptance.

Checkout isolation full compatibility rerun passed: Jest 82 suites / 435 tests / 43 existing TODOs, TypeScript, full Convex 18 files / 185 cases. No new broad failure remains for this slice. Provider/team linkage and other pending cases remain open.

Checkout isolation final backend checks passed: TypeScript and all Convex 18 files / 185 cases. Security Jest 19 suites / 97 passes / 17 existing TODOs; full Jest compatibility rerun underway. No timeout alterations or live/provider/native tests.

Checkout purpose isolation after local `ea17955`: first historical fixture lacked skill setup (retained invalid failure); corrected before valid 9-failure / 5-control reproduction. Mixed purposes, primitive/array/false values and authenticated query accepted; ambiguous paid and pending history automatically purchased a room. New guards/review recovery pass 20 cases: no writes/jobs on rejected attempts, booking coupling, ordinary booking/single/absent/null purpose compatibility, complete-evidence wallet retention once, missing-evidence refusal, paid replay, direct finalizer denial, sticky review across payload edits and preservation of already fulfilled room/debit. Three expansion fixture failures (missing required slot arrays) and one TypeScript literal widening error corrected; not counted as product failures. Adjacent 61 cases and security Jest 97 passes / 17 existing TODOs passed before final sticky expansion. Final TypeScript/full Convex pending. No provider transaction.

Final create-slice rerun: TypeScript exit 0; Convex 17/17 files, 165/165 tests; security Jest 19/19 suites, 97 passes / 17 existing TODOs. No timeout modifications. All review additions are included; broader server quotes and provider/device acceptance remain open.

Create replay review follow-up: independent excerpt review (no reviewer filesystem/tools) identified legacy identity comparison/default gaps. Eight added cases initially had six failures; persisted field comparisons and free-zero normalization corrected them. Parent execution verifies exact legacy paid/free retries without backfill and refusal of ambiguous capped history. Exact-balance 10/quote 15/server 10 control passes. Final self-review additionally reproduced omitted new-room team mode (1 failure / 37 passes), then bound it. Full Convex now 17 files / 165 passes. Resumed TypeScript found four test ID typing errors; normalized database IDs corrected them and TypeScript passed before the final team-mode field addition. Final TypeScript/security rerun underway. Earlier 27-case and 154-test checkpoints remain historical evidence, not the final count.

Create-total follow-up after `22f4b5e`: 12 assertions failed initially (11 accepted inconsistent create inputs; Infinity returned a safe failure already), preserving three legitimate free/rounding/captain controls. After consistency checks, two priced-zone cases reproduced cap replay conflict and overcharge. Final expanded matchroom suite 27/27 + recovery 2/2 pass. Confirms same request after venue repricing charges original server total, excess real top-up remains wallet credit, changed seats under same total/key reject, and nested create/debit failure rolls room writes back while preserving prior funding/spend. Full typed quote/domain coverage remains pending; final TypeScript/security checks running.

Legacy verification final broad result: TypeScript passed; full Convex 17 files / 135 passes on separate run. Earlier concurrent full run had 134 passes / one first-admin cold-transform timeout; no timeout changed. Security Jest 97 passes / 17 existing TODOs. Distinct self-review of all transport/update callers completed. Official provider/environment/merchant verification and real/device tests remain blocked or pending.

Legacy evidence subset after `135acb6`: `legacyVerificationBoundary` initially 12 failures / 1 control; after fact gate 13/13 passed. Two added receipt reuse/identity cases failed before collision guard. Final expanded 20/20 passes: missing response amount/currency/order/receipt/final status; nested request/callback substitution; wrong fields/precision/status/HTTP; complete replay; receipt reuse/overwrite; initiate/IPN/finalize hints; cross-owner concurrency; paid-history preservation. Neighbor recovery/walk-in fixtures now carry complete explicitly synthetic inquiry response facts, not local expected-value proof; adjacent 24-case run passed before final expansion. Security Jest 97 passes / 17 existing TODOs. VER cases remain IN_PROGRESS for actual provider provenance, merchant/environment/scoped uniqueness and official field contracts; no sandbox/real transactions exercised.

Admin projection subset after `1b69cee`: actual locally registered Better Auth component verifies authorized sessions and denial, with no auth mocks. Initial page export typo corrected before valid baseline (5 failures / 3 denial controls passed). Expanded `adminPaymentProjection` 11/11 passes; customer suite 11/11; TypeScript passes and 20 adjacent Jest suites / 98 passes / 17 existing TODOs. Covers five read surfaces, role/expiry/identity denial, safe amount-mismatch evidence, support references and duplicate-reference review. No live account/session inspected. Provider verification, broader logs and full runtime/UI/device acceptance remain open.

Owner wallet DTO slice after `fc42e02`: new projection cases initially 2 failed / 7 passed; expanded linked/unlinked history, masked-phone and oversized-ledger cases finish 11/11. Neighboring withdrawal 20/20, TypeScript pass, security Jest 19/19 suites / 97 passes / 17 existing TODOs. Earlier two source-string contract failures retained and corrected to assert current allowlist/bounded legacy behavior; execution checks verify data omission and valid display compatibility. Admin projections and complete historical pagination remain pending.

Matchroom authority final verification: TypeScript passed with runtime seat result validators; focused Convex 4 files / 32 passes, adjacent security Jest 5 suites / 42 passes. Distinct source/caller self-review completed; independent tool-enabled review still unavailable. Broader domain acceptance remains open.

Matchroom authority subset after `033865e`: initial fixture omitted `playsCs2`; corrected before valid baseline (4 failed / 1 wallet control passed). Final expanded `matchroomFundingBoundary` 8/8 passes; adjacent recovery 2/2 passes with explicit successful-user KYC. Covers forbidden public source labels, exact wallet create, unsupported internal creation, stored context authority, valid funded seat once, missing deposit, mismatched amount and current KYC rejection preserving credited wallet. Provider authenticity and full BOOK/SEC-009 receipt architecture remain pending; no connected provider operation.

Refund final checks: TypeScript exit 0 after explicit shared context typing; Jest 82/82 suites, 435 passes / 43 existing TODOs. Full Convex 14/14 files / 91 passes recorded above. Local original-operation acceptance does not close pending gateway-refund cases.

Refund local subset after reset commit `7b726c7`: `refundIntegrity.test.ts` original 9/9 failed, then 9/9 passed after source/remainder checks. Two additional domain cases exposed historical recent-window omission and unclear missing-evidence handling; corrected indexed lookup and explicit financial-review refusal. Final expanded 17/17 passes; full Convex 14 files / 91 passes. Includes concurrent different keys, cumulative partials, exact replay/collisions, historical capture and identifier-only refunds, pending/foreign/conflicting history, legitimate failed retry, old room purchase and no fabricated paid-marker credit. REF-002/003/004 are IN_PROGRESS: local wallet-credit subset verified; new receipt/gateway reservation/confirmation behavior remains unimplemented. No gateway refund exercised.

Reset final checkpoint: 9/9 reset cases, 6/6 customer projection cases, full Convex 13 files / 74 passes; TypeScript passed; full Jest 82 suites / 435 passes / 43 existing TODOs. Earlier concurrent cold-transform timeout and stale source-contract failures are retained as failed attempts, superseded by separate full passing runs without timeout changes. This is local synthetic acceptance only.

SEC-010 reset subset: `financialResetBoundary.test.ts` reproduced 7 failures / 1 valid synthetic control, then 8/8 passed. Covers every deletion batch, production target even with matching reset tokens, conflicting production markers, missing/unknown environment, disabled opt-in and dev orchestrator bypass. Asserts untouched synthetic owner/ledger on refusal; actual connected deletion never run. Account anonymization/new receipt obligation checks remain separate pending work. Current source after `5b683d120ea36d7ecee797fd59742ec22ab5aa4b`; typecheck pending.

Customer projection tests: `paymentProjection.test.ts` reproduced 2 failures / 2 controls, then 4/4 passed; with neighboring Easypaisa recovery 6/6 passed. Asserts exact history response keys, absence of synthetic private markers, access denial and preserved approved legacy instructions. SEC-005 IN_PROGRESS: customer list/status portion verified locally; other wallet/admin projections still pending. Runtime return validators added; no actual credentials used.

Walk-in typecheck exit 0 after fixture literal typing correction. No runtime expectation weakened; focused 14 Convex / 34 Jest acceptance remains passing. Full integrated M01 regression will run after remaining boundary slices.

Walk-in slice working tree after `15973bdd15aee8635fdab6256b8237d8a498de86`: valid reproduction 2 failures / 5 controls after correcting missing `zoneOwnerUid` fixture; final `walkInFundingBoundary` 7/7 plus neighboring recovery/critical journeys = 14/14; adjacent Jest 4 suites / 34 passes. WALK-001/004 locally verified for forbidden public source and preserved wallet/free/venue-pay/guest-pay behavior; WALK-002/003 remain TESTING for broader mismatched receipt/capacity/concurrency coverage. New internal check binds legacy stored purpose and matching completed deposit; it does not prove official PayFast verification or sandbox success. Typecheck pending.

Withdrawal follow-up at wallet commit `85be8b071fd760610cb26d48e1d640ee16834891` plus working changes: original added cases reproduced 3 failures / 15 passes. Historical destination-evidence case separately reproduced failure. Final focused `npm run test:convex -- convex-test/withdrawalBoundary.test.ts convex-test/walletIntegrity.test.ts`: 20 withdrawal + 17 wallet = 37 passes. Includes actual verified nonowner, full-balance and keyless exact retry, full account identity, missing historical evidence rejection, concurrent reservation, and invalid precision. WD-002 local exact-request concurrency VERIFIED; full admin approval/rejection and bank-transfer evidence remain pending.

Latest wallet-slice broad result (20:44 PKT): TypeScript passed; all 82 Jest suites (435 pass, 43 todo); all 10 Convex files (39 pass), including 17 wallet primitive cases. Self-review distinct from implementation; independent agent unavailable. Native/provider/connected measurement cases remain unexecuted. Refund remainder is not covered by this wallet pass and remains pending.

Implementation commit `1214ae0c7741282d94973788aff7d9cf03f4daba` contains withdrawal KYC and baseline portability. Current wallet slice regression `walletIntegrity.test.ts`: 9 failed / 3 passed before changes, then 12/12 passed; neighboring recovery initially failed on two genuine payments sharing one purchase, corrected by separating credit attempt identity from purchase identity; recovery+wallet 14/14 passed. Added concurrent exact credit, competing resolution, legacy source links, precision preservation and foreign-source/currency cases: 17/17 passed. Full current-tree verification pending. New hold history bound fails closed for review above 512 linked rows; never computes remainder from a truncated subset. No database rows migrated or adjusted.

Broad verification after KYC/portability fixes (2026-11-26 20:38 PKT): TypeScript passed; Jest 82 suites / 435 passing tests / 43 todo; Convex 9 files / 22 passing tests. Current working tree, implementation SHA pending. Next-slice wallet regression added afterward: 9 failures / 3 passes on original wallet primitives; SEC-001–003 / FIN-002–005,009–011 remain TESTING pending implementation. The broad pass above does not include that new suite. Numeric/source-target/hold/retry failures are isolated local synthetic evidence only.

Observed baseline: TypeScript exit 0; Jest 431 passed / 4 failed / 43 todo across 82 suites; Convex 13 passed / 2 failed across 8 suites. Three source-reader newline fixes passed 27/27 focused Jest checks; corrected relative-date fixture passed 5/5 critical journeys, including the earlier cold-start timeout with unchanged timeout. Dependency audit exit 1, totals 52 (4 critical). These are baseline evidence, not comprehensive REG-* journey acceptance. No provider/device/connected usage test executed.

SEC-004 / WD-001 local mutation coverage: new withdrawal suite reproduced four boundary failures after correcting an invalid test account-type fixture; original legitimate controls 3 passed. Added existing KYC guard at reservation mutation, then 7/7 passed. Verified checks: unverified states, action/mutation rejection parity, suspension, missing actor/invalid branch, verified reservation and exact retry; actual ledger/balance/notification snapshots asserted. Broader WD ownership/concurrency/admin decision coverage remains pending. Current working tree; immutable implementation SHA not yet available.

PAY-001 / PAY-021: IN_PROGRESS on branch `feature/payfast-gateway-migration`, application source at `db036d6be3769a0367901f7ce28b7a13df24d908`. Dependencies initially absent; locked install is running with lifecycle scripts disabled. TypeScript, Jest, local Convex integration and dependency audit results remain pending. No individual scenario is verified by repository orientation. Provider, native-build/device and connected usage cases retain their existing prerequisites and the execution directive's restrictions.

Allowed status values: `NOT_STARTED`, `IN_PROGRESS`, `BLOCKED`, `IMPLEMENTED`, `TESTING`, `VERIFIED`, `COMPLETED`. For tests, NOT_STARTED = not run; BLOCKED = explicit prerequisite absent; VERIFIED = executed passing evidence at recorded SHA/environment; COMPLETED = required review/evidence closed. IMPLEMENTED may describe a written test only and is not a pass. IN_PROGRESS/TESTING indicate actual active work. Failed execution is recorded in result/evidence with status TESTING (or BLOCKED when dependent work must stop); never mark VERIFIED while failing.

Every row has owner, environment, milestone, expected result, blocker, evidence and associated commit. On execution replace placeholders with exact branch/SHA, command/tool, execution time, actual result, artifact and reviewer. Keep failure history and retest condition. No silently removed pending tests when provider/backend/device is unavailable. No production load tests. P0 financial/security failures block dependent milestones.

[Security findings](03_SECURITY_FINDINGS.md), [architecture](05_ARCHITECTURE.md), [UAT](10_UAT_RUNBOOK.md) and [rollout](11_ROLLOUT_AND_ROLLBACK.md) define acceptance. Individual method tests additionally require complete official contracts; generic mock tests do not prove PayFast.

## Continuous milestone application

M00 safe baseline; M01 regression tests alongside boundary fixes; M02 schema/state/financial invariants; M03 complete mocked top-up UI; M04 approved direct sandbox slice; M05 every domain/concurrency journey; M06 refunds/admin/statements; M07 consolidate existing execution evidence/native/UAT/usage gaps; M08 legacy/client/rollback regression; M09 only separately authorized restricted production verification. No application baseline testing occurred during documentation.

## Existing suites to preserve

Jest/unit/security/UI and Vitest/convex-test from package scripts; existing `convex-test/easypaisaRecovery.test.ts`, `criticalJourneys.test.ts`, `zoneWalletSettlement.test.ts`; security `paymentAuthBoundary`, `criticalStateMachines`, `urgentBoundaries.regression-1`, `usageSafetyContracts`, `authzMatrix`, `journeyWiringContracts`; unit Easypaisa capability/recovery/user errors; `.maestro/03-create-matchroom.yaml`, `08-mock-payment.yaml`. Existing `it.todo` or source-string checks are not passing behavior coverage.

Future commands after environment/scope review: `npm run typecheck`, focused Jest, `npm test -- --runInBand`, `npm run test:convex`, required `npm audit --omit=dev --audit-level=critical`. Inspect scripts first; do not turn typecheck/codegen into an unapproved Convex deploy. Native builds, provider transactions and production commands need separate appropriate authorization.

## Detailed cases

### AUTH ? M00/01/02

Responsible: Security / Convex. Environment/layer: Local isolated integration. Expected invariant for every case: Authenticated identity; no unauthorized side effect.

| Test ID | Scenario | Status | Blocker / retest condition | Completion evidence / actual result | Associated commit SHA |
| --- | --- | --- | --- | --- | --- |
| AUTH-001 | Unauthenticated initiation/status/history denied | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| AUTH-002 | Cross-user intent/attempt/receipt access denied | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| AUTH-003 | Suspended actor cannot mutate finances | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| AUTH-004 | Missing merchant credentials fail closed | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| AUTH-005 | Invalid merchant credentials produce safe failure | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| AUTH-006 | Invalid or omitted environment fails closed | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| AUTH-007 | Disabled provider cannot initiate | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| AUTH-008 | Unsupported/unentitled method rejected server-side | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| AUTH-009 | Wrong endpoint/redirect/cross-environment configuration rejected | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| AUTH-010 | Token expiry/reuse/refresh follows approved contract without leakage | BLOCKED | Official contract/entitlement and approved sandbox session; rerun when established | None; no test executed | ? |

### SEC ? M01/02/04

Responsible: Security. Environment/layer: Mock / local integration. Expected invariant for every case: Protected boundary rejects request and preserves balances/records.

| Test ID | Scenario | Status | Blocker / retest condition | Completion evidence / actual result | Associated commit SHA |
| --- | --- | --- | --- | --- | --- |
| SEC-001 | Public arbitrary ledger reference cannot poison internal namespace | VERIFIED | Local primitive acceptance; rerun after dependent changes; provider/device acceptance remains separate | Local walletIntegrity 17/17 and broad Convex 39/39; exact ledger/balance snapshots; earlier failures retained above | 85be8b071fd760610cb26d48e1d640ee16834891 |
| SEC-002 | Cross-user same reference cannot suppress deposit | VERIFIED | Local primitive acceptance; rerun after dependent changes; provider/device acceptance remains separate | Local walletIntegrity 17/17 and broad Convex 39/39; exact ledger/balance snapshots; earlier failures retained above | 85be8b071fd760610cb26d48e1d640ee16834891 |
| SEC-003 | Cross-type/amount same reference fails instead of no-op | VERIFIED | Local primitive acceptance; rerun after dependent changes; provider/device acceptance remains separate | Local walletIntegrity 17/17 and broad Convex 39/39; exact ledger/balance snapshots; earlier failures retained above | 85be8b071fd760610cb26d48e1d640ee16834891 |
| SEC-004 | Direct withdrawal mutation enforces full KYC/suspension/ownership | VERIFIED | Local primitive acceptance; rerun after dependent changes; provider/device acceptance remains separate | Local withdrawalBoundary 20/20; target/currency/precision and exact/concurrent retry snapshots; failure history above | 15973bdd15aee8635fdab6256b8237d8a498de86 |
| SEC-005 | Public transaction/status/history DTO excludes internal tokens/payloads | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| SEC-006 | No merchant secrets or auth values in bundle/client config | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| SEC-007 | Logs/errors/analytics/support redact sensitive fields | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| SEC-008 | Privileged diagnostic/account reveal is role protected and audited | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| SEC-009 | Client metadata/external reference cannot assert verified funding | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| SEC-010 | Production reset/deletion cannot destroy retained financial evidence | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |

### FIN ? M01/02/03/05

Responsible: Fintech / Convex. Environment/layer: Local convex-test / mock. Expected invariant for every case: Exact ledger/balance/held deltas and atomicity; invariant failure blocks dependent work.

| Test ID | Scenario | Status | Blocker / retest condition | Completion evidence / actual result | Associated commit SHA |
| --- | --- | --- | --- | --- | --- |
| FIN-001 | Exactly-once wallet credit under repeated receipt | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| FIN-002 | Exact retry succeeds idempotently; changed identity fails | VERIFIED | Local primitive acceptance; rerun after dependent changes; provider/device acceptance remains separate | Local walletIntegrity 17/17 and broad Convex 39/39; exact ledger/balance snapshots; earlier failures retained above | 85be8b071fd760610cb26d48e1d640ee16834891 |
| FIN-003 | Hold requires funded balance and complete operation identity | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| FIN-004 | Capture validates original hold and remaining value | VERIFIED | Local primitive acceptance; rerun after dependent changes; provider/device acceptance remains separate | Local walletIntegrity 17/17 and broad Convex 39/39; exact ledger/balance snapshots; earlier failures retained above | 85be8b071fd760610cb26d48e1d640ee16834891 |
| FIN-005 | Release validates original hold and cannot consume unrelated funds | VERIFIED | Local primitive acceptance; rerun after dependent changes; provider/device acceptance remains separate | Local walletIntegrity 17/17 and broad Convex 39/39; exact ledger/balance snapshots; earlier failures retained above | 85be8b071fd760610cb26d48e1d640ee16834891 |
| FIN-006 | Distinct real second receipt recorded; one purpose fulfilled once | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| FIN-007 | Unexpected application error rolls back all financial effects | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| FIN-008 | Expected fulfillment failure credits wallet once without booking | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| FIN-009 | Reject NaN/infinity/negative/zero/unsafe amount | VERIFIED | Local primitive acceptance; rerun after dependent changes; provider/device acceptance remains separate | Local walletIntegrity 17/17 and broad Convex 39/39; exact ledger/balance snapshots; earlier failures retained above | 85be8b071fd760610cb26d48e1d640ee16834891 |
| FIN-010 | Minor-unit comparison rejects invalid precision and wrong currency | VERIFIED | Local primitive acceptance; rerun after dependent changes; provider/device acceptance remains separate | Local walletIntegrity 17/17 and broad Convex 39/39; exact ledger/balance snapshots; earlier failures retained above | 85be8b071fd760610cb26d48e1d640ee16834891 |
| FIN-011 | Preserve existing approved rounding and legacy valid numeric balances | VERIFIED | Local primitive acceptance; rerun after dependent changes; provider/device acceptance remains separate | Local walletIntegrity 17/17 and broad Convex 39/39; exact ledger/balance snapshots; earlier failures retained above | 85be8b071fd760610cb26d48e1d640ee16834891 |

### VER ? M02/04

Responsible: Fintech / Security. Environment/layer: Mock contracts then authorized sandbox. Expected invariant for every case: No irreversible application without independent complete receipt evidence.

| Test ID | Scenario | Status | Blocker / retest condition | Completion evidence / actual result | Associated commit SHA |
| --- | --- | --- | --- | --- | --- |
| VER-001 | Missing provider amount cannot be substituted from request | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| VER-002 | Incorrect amount quarantined | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| VER-003 | Missing/incorrect currency quarantined | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| VER-004 | Wrong Basket/order reference rejected | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| VER-005 | Wrong merchant/environment rejected | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| VER-006 | Local expected fields never count as provider evidence | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| VER-007 | Provider receipt identity cannot apply across attempts | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| VER-008 | Unknown status/code remains unverified; no invented success mapping | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| VER-009 | Signed official vectors and authoritative inquiry bind full financial facts | BLOCKED | Official contract/entitlement and approved sandbox session; rerun when established | None; no test executed | ? |

### CB ? M02/04/06

Responsible: Security / Integration. Environment/layer: Mock ingress then authorized sandbox. Expected invariant for every case: No forged/replayed event changes finances; valid event is recoverable.

| Test ID | Scenario | Status | Blocker / retest condition | Completion evidence / actual result | Associated commit SHA |
| --- | --- | --- | --- | --- | --- |
| CB-001 | Valid documented callback accepted and independently verified | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| CB-002 | Invalid signature/hash rejected safely | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| CB-003 | Malformed or oversized payload bounded | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| CB-004 | Unknown transaction reference does not credit | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| CB-005 | Duplicate callback deduplicated | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| CB-006 | Replay after terminal state does not duplicate money | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| CB-007 | Out-of-order callback cannot regress verified paid | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| CB-008 | Unsigned amount/currency/receipt tampering cannot credit | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| CB-009 | Unapproved callback URL/redirect cannot trigger unsafe fetch | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| CB-010 | Provider outage/ack retry preserves durable event and bounded recovery | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |

### LIFE ? M02/03/04/05

Responsible: Convex / QA. Environment/layer: Mock then authorized sandbox. Expected invariant for every case: Conservative state and no duplicate provider debit/ledger effect.

| Test ID | Scenario | Status | Blocker / retest condition | Completion evidence / actual result | Associated commit SHA |
| --- | --- | --- | --- | --- | --- |
| LIFE-001 | Successful attempt verifies/applies/fulfills | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| LIFE-002 | Failure does not credit or lose reference | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| LIFE-003 | Pending attempt remains recoverable | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| LIFE-004 | Expiry ends prompt but preserves late liability | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| LIFE-005 | Cancellation requested distinguished from confirmed cancellation | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| LIFE-006 | Customer rejection follows approved method semantics | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| LIFE-007 | Duplicate initiation shares immutable request identity | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| LIFE-008 | Concurrent initiation does not create duplicate debit | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| LIFE-009 | Initiation timeout after possible acceptance stays unknown | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| LIFE-010 | Late success after replacement credits once without corrupting active pointer | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| LIFE-011 | Callback/client refresh/admin/scheduler race uses shared claim | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| LIFE-012 | Retry exhaustion terminates scheduling and opens review | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |

### BOOK ? M05

Responsible: Domain / Fintech. Environment/layer: Local integration and mock. Expected invariant for every case: Preserved booking rules and exactly-once financial/domain application.

| Test ID | Scenario | Status | Blocker / retest condition | Completion evidence / actual result | Associated commit SHA |
| --- | --- | --- | --- | --- | --- |
| BOOK-001 | Wallet seat payment creates hold and confirms once | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| BOOK-002 | Provider-funded seat uses verified receipt and server price | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| BOOK-003 | Late success after booking expiry retains wallet funds | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| BOOK-004 | Success after cancellation does not resurrect booking | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| BOOK-005 | Two customers competing for final resource cannot overbook | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| BOOK-006 | Price/resource/eligibility change is revalidated | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| BOOK-007 | Host create/debit retry is atomic and once-only | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| BOOK-008 | Create fulfillment failure reports wallet credit separately | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |

### CHAL ? M01/05

Responsible: Domain / Fintech. Environment/layer: Local multi-user integration. Expected invariant for every case: Captain-side funds and lifecycle remain correct.

| Test ID | Scenario | Status | Blocker / retest condition | Completion evidence / actual result | Associated commit SHA |
| --- | --- | --- | --- | --- | --- |
| CHAL-001 | Noncaptain/wrong-side payment denied | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| CHAL-002 | Lineup size/membership/captain presence validated | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| CHAL-003 | Team B acceptance and Team A funding prerequisites preserved | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| CHAL-004 | Venue/counter-offer changes revalidate funding/availability | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| CHAL-005 | Cancel/reject/expiry releases each hold once | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| CHAL-006 | Completion captures once; old challenger-refund compatibility preserved | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |

### WALK ? M01/05

Responsible: Domain / Security. Environment/layer: Local integration and mock. Expected invariant for every case: Authorized walk-ins only; no forged payment authority.

| Test ID | Scenario | Status | Blocker / retest condition | Completion evidence / actual result | Associated commit SHA |
| --- | --- | --- | --- | --- | --- |
| WALK-001 | Public source reference cannot bypass wallet debit | VERIFIED | Local primitive acceptance; rerun after dependent changes; provider/device acceptance remains separate | Local walkInFundingBoundary 7/7 plus recovery/critical 14/14; source rejection and free/venue/guest controls | 845144a7ea22a4ad29e29f2ab3294ab60dbac4fc |
| WALK-002 | Reused/unrelated provider receipt cannot fund create | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| WALK-003 | Verified owner/KYC/quote/capacity creates and charges once | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| WALK-004 | Free/venue-pay/guest-pay legitimate behavior preserved | VERIFIED | Local primitive acceptance; rerun after dependent changes; provider/device acceptance remains separate | Local walkInFundingBoundary 7/7 plus recovery/critical 14/14; source rejection and free/venue/guest controls | 845144a7ea22a4ad29e29f2ab3294ab60dbac4fc |

### REF ? M01/06

Responsible: Fintech / Operations. Environment/layer: Local integration; provider tests conditional. Expected invariant for every case: No double return; provider confirmation required for instrument refund.

| Test ID | Scenario | Status | Blocker / retest condition | Completion evidence / actual result | Associated commit SHA |
| --- | --- | --- | --- | --- | --- |
| REF-001 | Internal refund/hold release distinct from gateway refund | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REF-002 | Original receipt/ownership and remaining amount validated | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REF-003 | Concurrent partial refund requests reserve remainder | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REF-004 | Duplicate submission/confirmation cannot double refund | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REF-005 | Timeout stays unknown until provider evidence | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REF-006 | Spent/allocated funds open review without negative balance/clawback | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REF-007 | Full/partial/reversal/chargeback evidence updates linked records once | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |

### WD ? M01/05/06

Responsible: Convex / QA. Environment/layer: Local integration. Expected invariant for every case: Existing reservation and eligibility preserved with explicit payout evidence.

| Test ID | Scenario | Status | Blocker / retest condition | Completion evidence / actual result | Associated commit SHA |
| --- | --- | --- | --- | --- | --- |
| WD-001 | KYC/nonowner/branch rejection through action and mutation | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| WD-002 | Concurrent duplicate request reserves funds once | VERIFIED | Local primitive acceptance; rerun after dependent changes; provider/device acceptance remains separate | Local withdrawalBoundary 20/20; target/currency/precision and exact/concurrent retry snapshots; failure history above | 15973bdd15aee8635fdab6256b8237d8a498de86 |
| WD-003 | Approval/rejection race cannot consume or return twice | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| WD-004 | Approval marker does not claim confirmed bank transfer; evidence access audited | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |

### SET ? M05/06/07

Responsible: Fintech / Operations. Environment/layer: Synthetic statements and local integration. Expected invariant for every case: Exact totals/matching and unchanged commercial rules.

| Test ID | Scenario | Status | Blocker / retest condition | Completion evidence / actual result | Associated commit SHA |
| --- | --- | --- | --- | --- | --- |
| SET-001 | Normal configured payout and pilot exemption preserved | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| SET-002 | Result resolution/clearing and once-only venue credit preserved | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| SET-003 | Statement gross/refunds/fees/taxes/adjustments reconcile net | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| SET-004 | Duplicate/missing/unmatched lines and wrong environment flagged | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| SET-005 | Bank credit independently confirms settlement | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| SET-006 | Unsettled exposure visible without unapproved withdrawal restriction | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |

### MIG ? M00/02/06/08

Responsible: Database / QA. Environment/layer: Historical fixtures / isolated migration. Expected invariant for every case: Preserved historical rows, balances, links and rollback compatibility.

| Test ID | Scenario | Status | Blocker / retest condition | Completion evidence / actual result | Associated commit SHA |
| --- | --- | --- | --- | --- | --- |
| MIG-001 | Old payment rows missing all new optional fields remain valid | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| MIG-002 | Old Easypaisa provider/reference/history unchanged | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| MIG-003 | Resumable backfill writes only derivable facts | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| MIG-004 | Counts/sums/balances/holds match before and after | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| MIG-005 | Precision anomaly quarantined without silent adjustment | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| MIG-006 | Account anonymization preserves financial records and required evidence | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| MIG-007 | New pending/refund/dispute obligations prevent unsafe deletion | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |

### PERF ? M00/02/03/07

Responsible: Convex / DevOps. Environment/layer: Isolated QA; no production load. Expected invariant for every case: Bounded reads/jobs/provider calls with measured baseline comparison.

| Test ID | Scenario | Status | Blocker / retest condition | Completion evidence / actual result | Associated commit SHA |
| --- | --- | --- | --- | --- | --- |
| PERF-001 | Idle without unresolved work has zero payment provider calls | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| PERF-002 | Active journey external calls within approved retry budget | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| PERF-003 | Concurrent refreshes/callbacks share one inquiry claim | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| PERF-004 | History cost bounded by page and joins; complete traversal | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| PERF-005 | No duplicate scheduled jobs and terminal cleanup | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| PERF-006 | Provider outage circuit breaker prevents retry storm | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| PERF-007 | Max retry/horizon exhaustion creates review and terminates chain | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| PERF-008 | Large financial summaries/notification processing avoid unbounded collections | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |

### UI ? M03/05/06

Responsible: React Native / UX. Environment/layer: Component/mocked UI. Expected invariant for every case: Honest accessible native states; no unapproved method/secret.

| Test ID | Scenario | Status | Blocker / retest condition | Completion evidence / actual result | Associated commit SHA |
| --- | --- | --- | --- | --- | --- |
| UI-001 | Wallet top-up amount review and method capability selection | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| UI-002 | Loading/empty/unavailable provider states | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| UI-003 | Offline/initiation-network failure safe recovery | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| UI-004 | Native RTP instructions and approve/reject pending state | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| UI-005 | Native dynamic QR/instructions/expiry rendering | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| UI-006 | Wallet/bank fields minimal and method-specific | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| UI-007 | Success gated on verification and financial application | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| UI-008 | Wallet-credit-only versus fulfilled booking displayed separately | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| UI-009 | Cancellation request/expiration not falsely confirmed success | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| UI-010 | Accessible labels/text scale/screen-reader/keyboard behavior | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| UI-011 | Transaction history and refund state persist safe references | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| UI-012 | No cards/hosted fallback/mock production controls exposed | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |

### NATIVE ? M03/04/05/07

Responsible: Mobile QA. Environment/layer: Android and iOS dev/internal build; authorization needed. Expected invariant for every case: App/auth/payment recovery and supported authorization work on each OS.

| Test ID | Scenario | Status | Blocker / retest condition | Completion evidence / actual result | Associated commit SHA |
| --- | --- | --- | --- | --- | --- |
| NATIVE-001 | Bank/wallet app installed and approved switching | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| NATIVE-002 | Required app absent with truthful instructions | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| NATIVE-003 | Foreground/background/resume pending payment | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| NATIVE-004 | Termination and cold-start intent recovery | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| NATIVE-005 | Wrong account/expired auth return denied safely | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| NATIVE-006 | Tampered/duplicate deep links cannot assert paid | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| NATIVE-007 | Same-device QR import/link supported per actual bank | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| NATIVE-008 | Second-device QR supported alternative documented | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| NATIVE-009 | Network lost after provider accepts recovers once | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| NATIVE-010 | Existing Better Auth session remains valid | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| NATIVE-011 | Legacy app routes/notifications remain safe | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| NATIVE-012 | Accessibility/text scale on real devices | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |

### REG ? M00/01/05/07/08

Responsible: QA. Environment/layer: Local suites plus authorized native builds. Expected invariant for every case: Existing functionality and balances unchanged.

| Test ID | Scenario | Status | Blocker / retest condition | Completion evidence / actual result | Associated commit SHA |
| --- | --- | --- | --- | --- | --- |
| REG-001 | Registration and authentication | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REG-002 | Phone and email verification | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REG-003 | KYC lifecycle and permissions | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REG-004 | Discover and zone listings | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REG-005 | Matchrooms and participant conflicts | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REG-006 | Team creation/management | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REG-007 | Challenges/venue/counter-offers | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REG-008 | Chat and membership authorization | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REG-009 | Notifications and reminders | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REG-010 | Zone Admin allocation/booking operations | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REG-011 | Super Admin financial/operational roles | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REG-012 | Account deletion and historical financial retention | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REG-013 | Cancellation/expiry/hold capture/release/refunds | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |
| REG-014 | Existing balances/history/earnings/withdrawals | NOT_STARTED | Not run; execute at implementing milestone in isolated environment | None; no test executed | ? |

### UAT ? M04/07

Responsible: Integration / QA. Environment/layer: Authorized isolated PayFast sandbox. Expected invariant for every case: Actual official sandbox evidence, never mock-labelled success.

| Test ID | Scenario | Status | Blocker / retest condition | Completion evidence / actual result | Associated commit SHA |
| --- | --- | --- | --- | --- | --- |
| UAT-001 | Isolated deployment/credentials/endpoint verification | BLOCKED | Official contract/entitlement and approved sandbox session; rerun when established | None; no test executed | ? |
| UAT-002 | Merchant and method capability/entitlement verification | BLOCKED | Official contract/entitlement and approved sandbox session; rerun when established | None; no test executed | ? |
| UAT-003 | Intent/Basket identity and starting balances recorded | BLOCKED | Official contract/entitlement and approved sandbox session; rerun when established | None; no test executed | ? |
| UAT-004 | One approved provider initiation | BLOCKED | Official contract/entitlement and approved sandbox session; rerun when established | None; no test executed | ? |
| UAT-005 | Provider test customer authorization | BLOCKED | Official contract/entitlement and approved sandbox session; rerun when established | None; no test executed | ? |
| UAT-006 | Callback receipt and authentication | BLOCKED | Official contract/entitlement and approved sandbox session; rerun when established | None; no test executed | ? |
| UAT-007 | Authoritative financial verification | BLOCKED | Official contract/entitlement and approved sandbox session; rerun when established | None; no test executed | ? |
| UAT-008 | Exactly-once ledger/purpose processing | BLOCKED | Official contract/entitlement and approved sandbox session; rerun when established | None; no test executed | ? |
| UAT-009 | History/reopen and duplicate delivery check | BLOCKED | Official contract/entitlement and approved sandbox session; rerun when established | None; no test executed | ? |
| UAT-010 | Provider-call/scheduler usage evidence | BLOCKED | Official contract/entitlement and approved sandbox session; rerun when established | None; no test executed | ? |
| UAT-011 | Sanitized evidence and provider Test Order ID clarification | BLOCKED | Official contract/entitlement and approved sandbox session; rerun when established | None; no test executed | ? |
| UAT-012 | Provider UAT acceptance recorded before release | BLOCKED | Official contract/entitlement and approved sandbox session; rerun when established | None; no test executed | ? |

## Payment-method acceptance (separate actual sandbox evidence)

Each method below inherits lifecycle, security, concurrency and native cases above but requires its own official issuer/scenario evidence. Owner: Integration lead + QA. Milestones: M04/M07. Environment: isolated authorized PayFast sandbox, Android/iOS supported build. Each current status is BLOCKED by missing complete account-specific method contracts/permissions/scenarios and transaction authorization. No credentials or test account details belong here.

| Test ID | Method / required scenario | Expected result | Status | Blocker / retest condition | Evidence | Commit SHA |
| --- | --- | --- | --- | --- | --- | --- |
| METHOD-RTP-001 | RTP: Official auth/field/signing contract and enabled merchant capability | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-RTP-002 | RTP: Successful authorized sandbox payment with independent financial binding | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-RTP-003 | RTP: Customer rejection/failure and documented expiry | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-RTP-004 | RTP: Pending/unknown initiation with safe inquiry recovery | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-RTP-005 | RTP: Duplicate/replayed/out-of-order callback and client race | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-RTP-006 | RTP: Wrong amount/currency/reference fails without credit | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-RTP-007 | RTP: Late success and app termination/reopen | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-RTP-008 | RTP: Supported same-device/issuer authorization and return | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-RTP-009 | RTP: Once-only wallet top-up then applicable purpose integration | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-RTP-010 | RTP: Refund/partial refund only if officially supported | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-QR-001 | QR: Official auth/field/signing contract and enabled merchant capability | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-QR-002 | QR: Successful authorized sandbox payment with independent financial binding | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-QR-003 | QR: Customer rejection/failure and documented expiry | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-QR-004 | QR: Pending/unknown initiation with safe inquiry recovery | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-QR-005 | QR: Duplicate/replayed/out-of-order callback and client race | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-QR-006 | QR: Wrong amount/currency/reference fails without credit | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-QR-007 | QR: Late success and app termination/reopen | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-QR-008 | QR: Supported same-device/issuer authorization and return | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-QR-009 | QR: Once-only wallet top-up then applicable purpose integration | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-QR-010 | QR: Refund/partial refund only if officially supported | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-EASYPAISA-001 | EASYPAISA: Official auth/field/signing contract and enabled merchant capability | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-EASYPAISA-002 | EASYPAISA: Successful authorized sandbox payment with independent financial binding | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-EASYPAISA-003 | EASYPAISA: Customer rejection/failure and documented expiry | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-EASYPAISA-004 | EASYPAISA: Pending/unknown initiation with safe inquiry recovery | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-EASYPAISA-005 | EASYPAISA: Duplicate/replayed/out-of-order callback and client race | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-EASYPAISA-006 | EASYPAISA: Wrong amount/currency/reference fails without credit | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-EASYPAISA-007 | EASYPAISA: Late success and app termination/reopen | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-EASYPAISA-008 | EASYPAISA: Supported same-device/issuer authorization and return | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-EASYPAISA-009 | EASYPAISA: Once-only wallet top-up then applicable purpose integration | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-EASYPAISA-010 | EASYPAISA: Refund/partial refund only if officially supported | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-JAZZCASH-001 | JAZZCASH: Official auth/field/signing contract and enabled merchant capability | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-JAZZCASH-002 | JAZZCASH: Successful authorized sandbox payment with independent financial binding | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-JAZZCASH-003 | JAZZCASH: Customer rejection/failure and documented expiry | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-JAZZCASH-004 | JAZZCASH: Pending/unknown initiation with safe inquiry recovery | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-JAZZCASH-005 | JAZZCASH: Duplicate/replayed/out-of-order callback and client race | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-JAZZCASH-006 | JAZZCASH: Wrong amount/currency/reference fails without credit | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-JAZZCASH-007 | JAZZCASH: Late success and app termination/reopen | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-JAZZCASH-008 | JAZZCASH: Supported same-device/issuer authorization and return | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-JAZZCASH-009 | JAZZCASH: Once-only wallet top-up then applicable purpose integration | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-JAZZCASH-010 | JAZZCASH: Refund/partial refund only if officially supported | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-BANK-001 | BANK: Official auth/field/signing contract and enabled merchant capability | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-BANK-002 | BANK: Successful authorized sandbox payment with independent financial binding | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-BANK-003 | BANK: Customer rejection/failure and documented expiry | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-BANK-004 | BANK: Pending/unknown initiation with safe inquiry recovery | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-BANK-005 | BANK: Duplicate/replayed/out-of-order callback and client race | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-BANK-006 | BANK: Wrong amount/currency/reference fails without credit | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-BANK-007 | BANK: Late success and app termination/reopen | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-BANK-008 | BANK: Supported same-device/issuer authorization and return | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-BANK-009 | BANK: Once-only wallet top-up then applicable purpose integration | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |
| METHOD-BANK-010 | BANK: Refund/partial refund only if officially supported | Verified receipt/application or conservative non-success; exact provider scenario required | BLOCKED | Obtain method contract/entitlement/scenario and explicit test authorization | None; not run | ? |

## Usage baseline and thresholds

Capture pinned commit/dataset/deployment and before/after: idle payment calls, one journey, concurrent journeys, database I/O, compute, function calls, bytes, external provider requests, scheduler pending/due/duplicate/terminal counts and complete cursor history traversal. Existing `scripts/convex-qa-usage-snapshot.mjs` has a fixed historical QA target and 15,000-call tripwire; don't run/rebind it silently or treat threshold as migration capacity evidence. Establish approved isolated binding, measured baseline and provider-specific SLA first. Any duplicate credit/balance/environment anomaly is immediate critical; backlog thresholds follow confirmed provider expiry/reconciliation policy; no invented numerical performance promises.

## Native and production evidence boundaries

Expo Go can support component work, not complete stable app-link/custom-native SDK proof. Device cases require Android and iOS builds/devices, officially supported bank/wallet mechanisms and no production credentials. Actual sandbox and production results are separate inventories. Production restricted smoke IDs will be added under M09 only after explicit scope approval; this document authorizes none.

## Pending-test record extension

When adding a test, retain stable ID; record related PAY/SF/milestone, layer/environment, owner, prerequisite, expected balance/ledger/domain result, status, actual command/result, commit, sanitized artifact, reviewer, remaining blocker and retest trigger. Unsupported provider scenarios remain BLOCKED or gain a recorded approved scope exclusion; never silently convert missing capability to a passing mock. No task is complete on written code alone.
