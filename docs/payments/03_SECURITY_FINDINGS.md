# Financial security findings and threat model

Baseline: `ed173e603ed6a9cca9a7a9b934411821bc78f589`. Original findings are source observations, not live exploit execution or proven production loss. Implementation-chat local verification is recorded below; deployed state remains unknown. Prioritize Milestone 01 before PayFast activation. Full caller map: [02_DEPENDENCY_INVENTORY.md](02_DEPENDENCY_INVENTORY.md). Target controls: [05_ARCHITECTURE.md](05_ARCHITECTURE.md). Test IDs: [07_TEST_INVENTORY.md](07_TEST_INVENTORY.md).

## Local execution evidence — 2026-11-26

Join-request follow-up final verification: TypeScript, full serial Convex26/521 (21 notification cases) and security Jest19/97 passes/17 existing TODOs pass. Actual-source reviewer confirmed bounded legacy parity and the narrow required-recipient guard; no reviewer tests. Original eight bounds failures, two authorization failures and one fixture error remain recorded below. Last full app Jest83/451/43TODO passed at native commit `18a4cfd`. No timeout/TODO changes, actual provider/connected/native-build operation or push. Third creation scan and broader SF-11 remain open.

Join-request notification/authority follow-up (DEC-036, SF-11/SF-15): native simulation committed locally as `18a4cfd` with TypeScript, full Convex26/506 and Jest83/451/43TODO passing. Two room-wide notification collections in captain response and paid seat cleanup now use requester/type/status indexes, including valid missing-fromUid legacy data, with an aggregate resource limit of 512 and explicit review on overflow. Pending-only cleanup preserves terminal history; approval reads retain accepted co-captain evidence. Eight bound regressions failed /six old controls before fix. Expanded history/budget controls first had one missing-username fixture error /17 passes; corrected fixture and18 passed. During this review, existing all-captain response allowed A to act on B's notification. Two additional regressions reproduced unauthorized accept/reject (accept reported all captains approved) /18 controls. Required approval now binds authenticated actor to notification recipient before writes, preserving ordinary captain flow and all-captain policy. All 21 focused cases pass, including genuine two-captain approvals. Independent actual-source reviewer confirmed bound semantics and separately validated the existing authorization path; final guard follow-up pending. TypeScript/full checks pending. Third join-request creation room-wide collection and broader SF-11 work remain open. No provider/connected/native-build action or push.

2026-11-27 native retention/reset follow-up: the new synthetic intent/event tables were omitted by bounded reset definitions; old unbounded reset could also orphan payment-bearing rows. Five in-memory regressions and one later fault-injection failure reproduced omissions/continuation. Definitions now include native children, old reset refuses any standalone payment row, and financial deletion failure stops before users. Reset opt-in also disables native quote/attempt writes (one reproduced capability-gate failure). Twenty-one reset plus67 foundation cases pass; broader final verification pending. This is synthetic reset compatibility, not a production exploit or an authorized actual reset. Quiesce/drain remains mandatory; multibatch actions are not atomic.

2026-11-27 mixed-provider compatibility risk (M02, SF-01/SF-04/SF-11): widening the formerly single-provider attempt table introduced a local risk, not a claim that mock rows existed in production. Five behavioral failures showed old paths accepting new mock records (including legacy wallet credit); a separate bounded admin query lost a real row behind mock volume. Runtime provider/hosted-field narrowing, provider-scoped selection before bounded reads and callback/scheduler/bookkeeping refusal now pass 53 focused cases. Cross-provider duplicate order identity fails closed; unsupported callbacks preserve money, attempt fields, pointers and jobs. No mock writer/receipt/application API is exposed. Final broad verification pending; existing real provider/receipt provenance and actual deployment gates remain open.

2026-11-27 IPN URL follow-up (SF-10): seven local failures / two controls reproduced. HTTPS exact allowlist now also rejects credential/nonstandard-port URLs; fetch disables redirects and refuses already-redirected response. Non-success response body is cancelled without reading. Successful response has a 64 KiB declared/actual decoded-byte budget, counted while streaming before parsing. Thirteen focused cases passed before two error controls; broad verification pending. This is partial network hardening only: URL lookup still precedes row lookup/shared inquiry claim, and callback authenticity, approved URL/path/redirect/payload-size compatibility and amplification remain unresolved. No claimed provider contract, deployed exploit or actual network test.

2026-11-27 administrative follow-up (SF-07/SF-12; PAY-005/PAY-015/PAY-018): real local admin-session tests reproduced 15 arithmetic/evidence failures / 3 controls. Pending approval/rejection now share checked cents and validate amount, currency, balance and reservation state before writes. Expanded 27 decision tests passed before final six compatibility controls; broader verification pending. Missing owners and contradictory history require review. Preserves existing unmarked-request semantics pending actual historical writer inventory; no assertion about deployed data. Actual bank-transfer evidence and payout meaning remain unresolved SF-12 obligations.

Team refund caller refinement (SF-06/SF-07/SF-11, PAY-005/PAY-014/PAY-018): removed direct paid-marker balance credit, ambiguous nearby-reference selection and historical amount ceiling. Uses indexed owned challenge history (512-row limit with explicit overflow review) and shared original-payment refund enforcement. Twelve local behavioral cases pass; missing/conflicting/partial evidence requires review, with no invented historical record or remaining-amount policy. Bulk rejected-challenge scan remains unbounded and open. Follow-up audit confirms broadcast refund helper is currently uncalled; its unsafe body alone does not establish an active execution path. Administrative reservation release remains under investigation. No claim about deployed source or actual loss.

Keep this evidence local under DEC-015 (public repository). SF-02 reservation guard and seven behavioral tests are committed at `1214ae0c7741282d94973788aff7d9cf03f4daba`. Current wallet slice adds operation identity, checked amounts, original-hold remainders and explicit internal recipients; 17 wallet tests pass. Neighboring recovery preserved two genuine payments and one room charge after correcting charge-versus-deposit identity. Broad latest run: Jest 82 suites / 435 passes / 43 todo; Convex 10 files / 39 passes. No production exploit/test/deployment performed. Refund remainder and other unaddressed findings remain open; these local results do not close M01 or authorize activation.

### SF-15 — Internal recipient could be overridden by inherited actor identity

- Priority P0; PAY-005 / PAY-018. Current source originally resolved authenticated user before explicit internal `userId` in `getWalletUserRecord`. A local regression calling internal credit with a different recipient under an inherited actor reproduced credit to the actor instead of the target.
- Internal-only explicit recipient now resolves first; missing target fails closed. Public mutations still use authenticated canonical actor checks. `walletIntegrity.test.ts` verifies both users' balances and actual ledger owner; no historical records relabeled or adjusted.
- State: VERIFIED for local primitive behavior; deployed relevance unknown. Include in production hotfix assessment with SF-01/02/03; deployment requires separate authorization.

## SF-01 — Caller-selected ledger reference and incomplete idempotency identity

- **Priority:** P0. **State:** VERIFIED (local primitives). **Tasks:** PAY-005, PAY-018.
- **Evidence:** `convex/wallet.ts:843–917`: public `deductFunds` accepts arbitrary reference/source/metadata and calls `deductWalletFunds`. At 869–875 a global `by_reference` hit returns success without matching owner/amount/type. `addFunds:555–611`, `holdFunds:614–668`, `releaseHeldFunds:670–730`, `captureHeldFunds:732–789`, `refundFunds:791–841` similarly use reference-only dedupe.
- **Path/impact:** an authenticated funded actor can write a caller-chosen reference through a public debit. A later legitimate operation with that reference can be suppressed as already applied, despite different user/type/value. Ownership of the debit does not secure the global idempotency namespace. Exact reachable exploit outcomes need behavioral validation; this is not a claim of observed loss.
- **Existing defense:** public debit resolves authenticated user; internal credit is internal-only; balances are checked. These do not establish complete idempotency identity.
- **Remediation:** use purpose-specific public commands and server-issued domain references; internal helpers compare full immutable operation identity; reference collision fails/quarantines; preserve old trusted references. Trace old clients before removing public API; retain a safe compatibility wrapper where necessary.
- **Acceptance:** cross-user/type/amount collision cannot suppress a deposit/hold/refund; exact retry is a no-op; concurrent callbacks produce one correct entry. Tests FIN-001–006, SEC-001–003.

## SF-02 — Withdrawal KYC check is above the enforcement point

- **Priority:** P0. **State:** VERIFIED (local reservation boundary). **Tasks:** PAY-005, PAY-015, PAY-018.
- **Evidence:** `convex/zoneWithdrawals.ts:60–119` action calls `requireKycVerified` and `assertKycFullyVerified`; public `convex/wallet.ts:349–547` mutation uses `requireSelf`, zone ownership/branch and balance checks but lacks equivalent full KYC enforcement.
- **Impact:** direct mutation invocation can bypass the action's stricter KYC policy. Preserve existing policy, do not invent a new eligibility rule.
- **Remediation:** enforce full applicable KYC/suspension/ownership checks at reservation mutation; use authenticated canonical actor and shared policy. Do not rely on UI/service wrappers.
- **Acceptance:** unverified/suspended/nonowner requests fail through both entrypoints with zero reservation/write; verified owner behavior and rejection return unchanged. Tests SEC-004, WD-001–004.

## SF-03 — Public walk-in source reference acts as funding authority

- **Priority:** P0. **State:** IN_PROGRESS (public rejection and legacy linkage locally verified; broader receipt/domain cases pending). **Tasks:** PAY-005, PAY-011, PAY-018.
- **Evidence:** public walk-in validator includes `sourcePaymentOrderRefNum` at `convex/zoneAdminBooking.ts:3412`; helper at 3434 accepts it; lines 3574–3589 skip paid Matchhai wallet debit when the reference is nonempty; public `createWalkInMatchroom:3624` uses that validator. Internal `finalizePaidWalkInCreateFromProvider:3635` legitimately needs trusted funding context.
- **Impact:** an authorized zone owner can assert provider-funded context without a verified receipt. Ownership/KYC does not prove payment. Potential unpaid creation/downstream earnings require focused behavioral validation; no real transaction was run.
- **Remediation:** remove/reject privileged funding fields from public input, or ignore them and require ordinary wallet funding. Internal provider finalization receives a verified receipt, validates owner/purpose/amount and records once-only linkage. Distinguish free, venue-pay and guest-pay modes under existing rules.
- **Acceptance:** forged/reused/unrelated source refs cannot bypass a charge; legitimate internally verified walk-in creates/debits once; free/venue-pay unaffected. Tests WALK-001–004.

## SF-04 — Expected financial fields substituted for provider evidence

- **Priority:** P0 verification. **State:** IN_PROGRESS (local expected-value substitution blocked; actual provider contracts pending). **Tasks:** PAY-008, PAY-018.
- **Implementation evidence:** after `135acb6`, local regression reproduced 12 failures / 1 valid control. New legacy boundary reads only direct facts in successful server inquiry response: final status, exact amount, PKR, order reference and independent transaction identity. Expected snapshot/request/callback fields cannot fill gaps; finalize/IPN expected amount/reference assignments removed. Initiate/callback status hints cannot alone credit. Missing/inconsistent facts record review without credit, paid-state fabrication or rewriting existing financial history. Synthetic complete evidence preserves late payment/replay. Response/merchant/environment/official field guarantees remain unconfirmed; unknown shapes stay unresolved under DEC-018.
- **Evidence:** Easypaisa finalize `convex/easypaisa.ts:3437–3438` and IPN `3611–3612` populate snapshot order/amount from local session/row. `getProviderAmount:947` prioritizes explicit snapshot amount. `applyProviderUpdate:2549–2551` compares only supplied values.
- **Existing defense:** both handlers inquire server-to-server rather than accepting inbound success. This is valuable and must remain.
- **Risk:** assigning expected values cannot independently verify the provider's amount/reference; equality can be tautological. New PayFast implementation must not reproduce it.
- **Remediation:** parse official authoritative response facts only, preserve provenance, and require complete receipt binding. Missing facts stay pending/manual review; do not fill from requests.
- **Acceptance:** missing or incorrect provider financial facts never produce irreversible credit; expected amount is visibly separate from evidence. Tests VER-001–006.

## SF-05 — Missing fields, currency and provider receipt uniqueness

- **Priority:** P0. **State:** IN_PROGRESS (local complete-fact/reuse boundary hardened; official receipt scope pending). **Tasks:** PAY-004, PAY-008, PAY-018.
- **Implementation evidence:** two additional cases reproduced receipt reuse across orders and overwrite of a paid receipt identity. An additive provider/reference index now conservatively quarantines collisions and changing applied identities atomically; 20 expanded verification cases pass, including concurrent cross-owner claims and unchanged historical paid balance/state on missing later evidence. This is conservative legacy duplicate prevention, not proof of provider uniqueness across merchant/environment scopes. Official scoped receipt model and immutable merchant configuration remain M02/M04 gates; no fake historical receipt/backfill.
- **Evidence:** `convex/easypaisa.ts:905–954` recursive amount/reference extraction and tolerance; `applyProviderUpdate:2549` rejects mismatches only when fields exist. That enforcement block does not require authenticated currency or globally unique provider receipt identity. Historical fallback may use local order reference.
- **Remediation:** explicit versioned parsers; require merchant/environment/Basket ID/receipt ID/amount/currency/final status; unique receipt application scoped to actual provider uniqueness contract. Preserve historical unknowns, never backfill fake verification.
- **Acceptance:** unsigned amount/currency/identity cannot become verified; receipt reuse across attempts fails; distinct genuine payments remain separate liabilities. Tests VER-001–009, FIN-006.

## SF-06 — Hold and refund primitives lack original-operation validation

- **Priority:** P0. **State:** IN_PROGRESS (local hold and wallet-refund remainder verified; gateway refund workflow pending). **Tasks:** PAY-005, PAY-014, PAY-018.
- **Implementation evidence:** `refundIntegrity.test.ts` initially reproduced 9 failing refund boundaries; primitive checks then passed. Two added room tests exposed the recent-250 lookup and required a clear review error for missing evidence. Indexed source linkage now covers historical original-reference, capture-reference and transaction-ID metadata without rewriting records. Seventeen cases pass, including cross-owner/missing/wrong type/currency/state, cumulative and concurrent limits, historical capture/ID-only records, pending/conflicting history, replay identity and old room payments. Full local Convex run: 14 files / 91 passes. Room paid flags and legacy fallback options cannot fabricate credit. Missing/ambiguous historical evidence is a financial-review gate; actual live recovery and gateway refund reservations remain unverified.
- **Evidence:** `wallet.ts:670–789` checks aggregate held balance and records `originalHoldReference` but does not independently validate source hold ownership/value/remainder there. Refund helpers use reference-only dedupe. Domain guards mitigate some normal flows but are not a reusable financial invariant.
- **Remediation:** validate source hold and remaining capture/release, operation identity, ownership and amount atomically; enforce refundable remainder including concurrent pending refunds. Distinguish release from refund.
- **Acceptance:** no overcapture/overrelease, cross-user source or double return; holds cannot consume unrelated held funds. Tests FIN-003–008, REF-001–007.

## SF-07 — Incomplete numeric validation

Create follow-up after `22f4b5e`: 12 new assertions failed (11 accepted inconsistent create inputs; Infinity already returned an insufficient-balance failure with no write). Added exact consistency with existing `ceil(unit price * paid seats)` formula, finite/range/PKR/seat-count checks, preserving free and fractional unit pricing and captain coverage. Separate priced-zone tests reproduced capped-quote retry failure and provider overcharge (15 charged versus stored server price 10). Persisted optional original financial request identity now binds retries; both direct/provider creation charge the stored server total. Internal provider room create and debit share a nested mutation; redundant gateway-side room debits removed. Twenty-seven domain cases plus two recovery controls pass; final typecheck/security checks pending. Full typed server quote coverage remains M02/M05 work.

- **Priority:** P0. **State:** IN_PROGRESS (wallet primitives and withdrawal inputs locally verified; other monetary boundaries pending). **Tasks:** PAY-005, PAY-004, PAY-018.
- **Evidence:** monetary functions accept `v.number()` with several `amount <= 0` checks; that is not a complete finite/precision/range policy. `amountsMatch:953` uses float difference, while create/challenge paths have existing whole-rupee rounding.
- **Remediation:** checked finite positive safe minor-unit comparison for new payments; preserve approved domain rounding and historical numeric records. Audit/flag incompatible historic precision, never silently adjust balances.
- **Acceptance:** NaN/infinities/negative/zero/unsafe range/unsupported decimals fail at writes; valid rounding stays unchanged. Tests FIN-009–011, MIG-001–005.

## SF-08 — Raw or overly broad public projections

2026-11-27 native display follow-up: independent source review found the old automatic refund callback could show its financial amount after wallet unmount/account change. Actual-wallet regression reproduced the late global toast; focus cleanup now suppresses stale success/error handling, with owner and keyed-child lifecycle guards. Seven refund UI controls pass before final broad verification. No production disclosure claim; retain local evidence under DEC-015.

Admin follow-up after `1b69cee`: installed Better Auth component test registration enables real local session/role checks, without stubbing authorization. Corrected an initial page-export fixture name before valid reproduction: five projection failures / three access controls passed. Shared display-only allowlists now protect legacy list, V2 list/page, detail and identity-gated debug. Runtime validators constrain each response; raw IPN/hosted bodies no longer project. Duplicate payment/wallet references require review. Eleven admin + eleven customer projection tests pass, TypeScript passes, adjacent 20 Jest suites / 98 passes / 17 existing TODOs pass. Safe status/error codes, amount-mismatch reconciliation, support IDs and session/role denial are observed. This does not verify provider authenticity or all repository diagnostics; broader privacy/log review remains open.

Owner wallet follow-up after `fc42e02`: two leaks reproduced in expanded projection tests (arbitrary wallet metadata and raw history error/display context). Explicit runtime-validated transaction metadata/row allowlists replace spreading; both history endpoints use known provider/method/source values, validated masked numbers and fixed `payment_sync_issue` diagnostics. Eleven projection cases plus 20 withdrawal cases pass; TypeScript and 19 security Jest suites (97 passes / 17 existing TODOs) pass. Two obsolete source contracts first failed (old delete-only redaction and legacy collect) and were updated alongside behavioral coverage. Legacy array history refuses >500 rows per source instead of silently returning a partial ledger; current page endpoint retains its explicit truncation marker. Full historical pagination and admin/diagnostic surfaces remain pending; SF-08 is not closed.

- **Priority:** P0 for tokens/payloads; P1 legacy cleanup. **State:** IN_PROGRESS (customer history/status locally verified; admin and neighboring surfaces pending). **Tasks:** PAY-003, PAY-016, PAY-018.
- **Evidence:** `easypaisa.listMyTransactions:2350` returns full rows, including optional internal fields. `getCheckoutStatus:2363` is safer but returns provider description/reference. Legacy `admin.listEasypaisaTransactions:1323` remains privileged but broad. Owner authentication does not justify exposing internal tokens.
- **Remediation:** explicit safe DTOs; redact raw payload/auth/access/instrument secrets; preserve useful customer/support references. Keep privileged diagnostic evidence access audited and minimized.
- **Acceptance:** owner/admin history responses satisfy allowlists; no secrets in bundles/errors/logs/analytics/support. Tests SEC-005–008.

## SF-09 — Gateway/domain context and public external reference coupling

Team follow-up after `f653512`: seven original provider-hold failures and one false-held-marker failure reproduced. Team finalization now shares exact legacy funding/deposit/purpose links with room/seat/walk-in, checks current KYC and stored challenge side, and requires original hold/capture evidence for idempotent success. Complete synthetic inquiry retains newly verified funds as wallet credit when fulfillment is denied. Twelve focused cases and adjacent compatibility controls pass; final expanded/full verification pending. This does not establish actual provider authenticity or complete new receipt architecture.

Checkout isolation follow-up after local `ea17955`: reproduced nine failures with five controls (after correcting historical fixture skill setup). Multiple embedded purposes/invalid shapes were accepted; ambiguous history could automatically fulfill a room. Shared structural purpose checks now guard authenticated query, attempt mutation and stored domain finalizers; wallet-top-up cannot also name a booking intent. Complete verified ambiguous funds stay wallet credit; paid ledger/fulfilled history remains intact, and sticky review prevents automatic fulfillment after payload edits. Twenty local cases pass; final broad verification pending. This is purpose isolation, not fully typed intents/quotes or team-hold funding proof, which remain open.

- **Priority:** P0 migration. **State:** IN_PROGRESS (public funding authority and legacy linkage locally hardened; typed intents/quotes pending). **Tasks:** PAY-003, PAY-005, PAY-010, PAY-011.
- **Implementation evidence:** `matchroomFundingBoundary.test.ts` first lacked an enabled-game fixture; corrected before valid reproduction (4 failures / 1 wallet control passed). Public create and seat endpoints reject supplied provider references. Internal creation requires unique stored top-up/deposit linkage, uses persisted purpose, checks exact amount/PKR/current KYC and existing source ownership. Internal seat confirmation requires matching booking purpose, deposit and current KYC. Eight focused cases pass; two late-payment recovery cases pass after making its normal successful player's KYC explicit. Provider authenticity SF-04/05 remains unresolved; no genuine payment or new PayFast contract exercised. Broader quote, roster/capacity and immutable-request coverage remains pending.
- **Evidence:** `easypaisa.ts:1051–1053,1385–1387,1541–1546,1748–1750` carries broad create/hold context in `providerPayload`. `matchrooms.payMatchroomSeatIntent:6597` publicly accepts an external reference; hold still checks wallet balance, so this alone is not proof of free funds, but provider labeling is client-influenced.
- **Remediation:** typed domain intents, server quote and internal verified receipt linkage; remove public provider authority. `matchroom_create` wallet callback in shared hook is passed to another submit function; trace that consumer before labeling it active or deleting it. Main public create already charges atomically at `matchrooms.ts:4323`.
- **Acceptance:** no client metadata can mark paid/choose provider authority or alter immutable purpose. Tests SEC-009, BOOK-001–008, CHAL-001–006.

## SF-10 — Inquiry amplification and scheduler policy

Local follow-up after `3ecb793`: public refresh lacked authenticated ownership (4 reproduced failures). Shared claim regression measured 8 concurrent requests -> 8 inquiries, immediate repeat -> 2 and paid retry -> 1. Owner-only refresh and shared generation lease/cooldown now coalesce mock calls; all direct inquiry entrypoints use one helper. Two scheduled pending continuation/exhaustion failures corrected within existing six-retry chain/timing. Fifteen mocked behavioral cases pass, including HTTP callback/return coalescing and late expired verified funds. Optional provider-URL lookup fetch, legacy callback authenticity/ack contracts and broader performance/device measurements remain open; no PayFast timing inferred.

- **Priority:** P0 resource safety. **State:** IN_PROGRESS (owner refresh/shared inquiry locally tested; callback URL lookup and broader acceptance pending). **Tasks:** PAY-019, PAY-008, PAY-018.
- **Evidence:** wallet `743` and booking status `96` inquire every five seconds; shared creation hook `1180` and challenge `502` use two seconds. Public `syncTransactionStatus:2124` inquires without scheduled worker's shared claim. Scheduled worker has a six-retry cap; due-time constants are ten minutes/30 minutes/seven days, and cron is optional every 15 minutes.
- **Remediation:** shared server throttle/claim across all entrypoints, focused reactive state, bounded jobs and explicit exhaustion. Do not transplant Easypaisa timings to PayFast.
- **Acceptance:** duplicate refreshes/callbacks cannot amplify provider calls; no idle traffic; terminal retries stop. Tests PERF-001–007, LIFE-001–012.

## SF-11 — Growing reads and incomplete pagination

Current local refinement (DEC-036/037/038): all three traced join-request notification scans and creation retry intent selection are bounded/indexed. Captain bulk repair now processes ten proven paid records per command with explicit hasMore/continuation, leaving remaining liabilities discoverable. Historical checkpoints below describe earlier states. Full merged history, other paths and actual byte/billing/deployment acceptance remain open.

2026-11-27 partial local hardening: seat payment cleanup now uses an exact payer/intent/type/pending index with a 512-per-type bound, explicit overflow review and atomic rollback. It no longer reads all payer notifications for that cleanup. Six-case final run pending after five focused passes; TypeScript/security pass. Existing room join-request scan, bulk challenge repair, other history paths and actual deployment byte/billing evidence remain open. At most 1,024 notifications can be accepted by the two cleanup queries; this is a document-count bound, not a total transaction-cost guarantee. No deployed index change performed.

- **Priority:** P0 where financial completion can fail; P1 reporting. **State:** IN_PROGRESS. **Tasks:** PAY-019, PAY-016.
- **Evidence:** `admin.ts:854–856` growing financial collections; `zoneWallet.ts:192` lifetime ledger collect; `matchrooms.ts:6541` user notification collect during confirmation; legacy challenge refund `teamChallenges.ts:383`; wallet page `300` merges fixed recent windows; admin page `1715` rescans offset windows capped at 1000 and filters Easypaisa.
- **Remediation:** appropriate indexed cursor traversal/bounded joins/aggregates. Maintain exact financial totals and full traversable history; truncation is not correctness. Existing conflict helpers are bounded too; do not interpret a truncated set as proof of no reservation conflict.
- **Acceptance:** large histories remain complete/pageable; financial operations fit limits; cost follows page/unresolved work. Tests PERF-004–008.

## SF-12 — Settlement/payout labels exceed evidence

- **Priority:** P0 financial interpretation. **State:** NOT_STARTED. **Tasks:** PAY-014–016.
- **Evidence:** `matchrooms.ts:1565` sets internal merchant capture; `1595` credits venue wallet after service/result/clearing. `admin.approveZoneWithdrawal:2690` marks wallet withdrawal completed without bank-transfer confirmation in that command.
- **Remediation:** separate internal allocation, bank settlement and actual payout evidence; preserve legacy meanings and commercial eligibility. Do not automatically restrict withdrawals to settled funds without founder approval.
- **Acceptance:** screens/reports never claim provider bank settlement or bank payout from internal markers alone. Tests SET-001–006, WD-004.

## SF-13 — Financial retention and destructive tools

- **Priority:** P0. **State:** IN_PROGRESS (reset boundaries locally verified; new-obligation deletion/retention pending M02). **Tasks:** PAY-004, PAY-018, PAY-022.
- **Evidence:** financial tables in `devReset.ts:20`, `devCleanup.ts:36`, `fullDataReset.ts:45`, `protectedDataReset.ts:59`; protected reset `376` supports explicit prod target behind flags/token. Existing account deletion `167` blocks financial work and anonymizes identity rather than deleting ledger records.
- **Remediation:** production financial history/obligations must not be erased by reset authorization; isolated synthetic QA only. Extend account deletion for new pending/refund/dispute states and required retention. Actual identity retention/legal scope needs review.
- **Acceptance:** production financial table reset is refused; new unresolved obligations block unsafe deletion; historical balances/records preserved. Tests MIG-005–007, SEC-010.

## SF-14 — Callback parsing, return trust and fetch boundary

- **Priority:** P0 boundary review. **State:** NOT_STARTED. **Tasks:** PAY-008, PAY-018.
- **Evidence:** hosted finalize/IPN in `easypaisa.ts:3390,3541`; IPN URL validates HTTPS/initial hostname at `753`, then fetches at `3560`. This initial-host check alone does not prove redirect destinations remain allowlisted. Provider messages/payloads can enter diagnostic storage/error responses. Callback auth for PayFast direct methods remains undocumented.
- **Remediation:** bounded body/depth/field validation, official authentication, replay/deduplication, allowlisted fetch destinations/redirect policy, constant-time hash comparison where applicable, safe ack/error mapping. URL/return never drives paid state. Do not invent a PayFast signature or assume IP allowlisting is sufficient proof.
- **Acceptance:** malicious callback/redirect/return cannot change finances or expose secrets; outages remain recoverable. Tests CB-001–010.

## SF-15 — Required captain decision could be submitted by another captain

- **Priority:** P1 authorization/eligibility. **State:** IN_PROGRESS (local source/focused/full verification passed; deployed verification pending). **Tasks:** PAY-005/PAY-010/PAY-018.
- **Evidence:** actual current `convex/matchrooms.ts` join-request writer issues one recipient-specific notification per required captain and returns their IDs. Response verified any available captain but marked the selected notification accepted and counted its recipient, without binding that recipient to the actor. Independent source reviewer confirmed reachability. Two local regressions reproduced captain A accepting/rejecting B's notification; acceptance satisfied all-captain approval without B acting. No production exploit or wallet-loss claim.
- **Remediation:** when approvalRequired is true, require notification.toUid to match the authenticated actor before any write. Ordinary captain response semantics and all-captain requirement stay unchanged. No fabricated approval/backfill.
- **Acceptance:** 21 focused notification cases pass including unauthorized accept/reject refusal with zero writes and actual two captains approving their own notifications; legacy accepted co-captain evidence remains valid. Broad TypeScript/backend/compatibility checks and final review recorded in the execution checkpoint. Actual deployed verification remains pending. Keep this sensitive finding local under DEC-015.

## Threat model

Assets: available/held balances, immutable ledger, verified receipts, booking capacity, captain-side holds, zone earnings/withdrawals, credentials, identity evidence, audit and settlement records. Actors: authenticated or malicious customer, captain, zone owner, Super Admin, unauthenticated callback sender, provider/issuer, operator and scheduled worker.

| Boundary | Threat | Control / evidence needed |
| --- | --- | --- |
| Native client → payment API | Amount/purpose/owner/method tampering | Authenticated actor, quote, capability and typed purpose |
| Public command → ledger | Reference poisoning, arbitrary financial authority | Domain-issued references, full operation identity; SF-01/03 |
| Action → mutation | Wrapper-only KYC/auth | Enforce at actual money write; SF-02 |
| Internet → HTTP handler | Forgery, replay, malformed/oversized body, amplification | Official auth, bounded parsing, rate/claim controls |
| Provider response → verification | Missing/unsigned fields treated as evidence | Complete receipt binding; no expected-value substitution |
| Concurrent jobs/callbacks → application | Double credit/fulfillment/refund/booking | Atomic indexed claims and once-only receipt/operation |
| Admin → correction/refund/payout | Privilege misuse, fabricated paid state | Existing role/session gate, evidence, audit, proposed separate approval |
| Scheduler → provider | Duplicate jobs, infinite retry, terminal churn | Job identity, lease, bounded provider policy, exhaustion queue |
| Deletion/reset → evidence | Loss of liabilities/history | Retention, legal holds, environment guard and immutable finance |
| Logs/support/analytics → external systems | Secrets/OTP/account data leakage | Allowlisted redacted events and safe projections |
| Code/config rollback → database | Old code rejects new rows or replays charges | Expand-compatible deployment, kill switch, no destructive rollback |

Protected controls worth preserving: internal-only wallet credit; centralized authenticated ownership; provider inquiry on legacy callbacks; active-attempt pointers; deterministic references; scheduled retry cap; captain/lineup checks; capacity/participant guards; account-deletion preflight; admin audits; existing maintenance flags. Strengthen their enforcement rather than deleting correct financial logic.
