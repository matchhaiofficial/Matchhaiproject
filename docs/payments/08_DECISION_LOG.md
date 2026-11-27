# Decisions, assumptions and approval boundaries

Prepared November 26, 2026. This register replaces dependence on chat history. [README authority](00_README.md), [provider gaps](04_PROVIDER_CONTRACTS.md) and [handover](12_IMPLEMENTATION_HANDOVER.md) apply. No implementation started.

## Approved founder requirements

| ID | Decision | Evidence / consequence |
| --- | --- | --- |
| DEC-001 | Native Matchhai-owned payment interfaces and direct documented PayFast APIs | Founder approved architectural direction in principle; required issuer authentication may occur externally |
| DEC-002 | Convex remains backend; lightweight neutral payment service and adapter | Reuse correct financial engine; do not introduce unnecessary server/database/queue |
| DEC-003 | Raast RTP/QR, Easypaisa/JazzCash/banks conditional on official API availability and entitlement | Commercial method scope is not permission for every product |
| DEC-004 | No automatic hosted checkout fallback or disguised WebView | Any hosted/component exception returns to founder |
| DEC-005 | No v1 cards or recurring/stored payment instruments | Future activation is not guaranteed and requires new approval |
| DEC-006 | Preserve balances, history and actual provider identities | Never relabel Easypaisa as PayFast or delete financial records |
| DEC-007 | Preserve booking, challenge, cancellation/refund eligibility, commission, pilot, earnings and withdrawal policies | Enforcement defect fixes must not simplify/change commercial rules |
| DEC-008 | Security hardening before activation; additive migration | Close actual write-boundary defects; no destructive reset/backfill |
| DEC-009 | Incremental tables and wallet-first vertical slice | M02 core data; M03 mocked top-up; M04 real sandbox top-up; M05 remaining purposes; M06 refund/settlement tables |
| DEC-010 | Continuous testing, explicit mock/provider separation and pending-test tracking | Implementation alone is not completion |
| DEC-011 | Only migration branch/workspace; separate implementation chat | Current authorization covers clone/document/commit/push only; leave other workspaces untouched |
| DEC-012 | Final direct Easypaisa retirement in M08; production deployment in separately authorized M09 | Financial obligations and deployed clients constrain removal |
| DEC-013 | Routine safe implementation should continue across milestones once authorized in the new chat | Do not seek approval for every minor task; isolate external/policy/security/production blockers |

## Engineering defaults to implement within approved scope

| ID | Recommendation / rationale | Gate or limit |
| --- | --- | --- |
| REC-001 | Use existing `paymentTransactions` for provider attempts; separate intent/verified receipt/event lifecycle | Add only at needed milestone; not all tables up front |
| REC-002 | Preserve existing numeric ledger while new provider comparisons use checked minor units | No silent historical balance rounding; separate approval for actual corrections/full conversion |
| REC-003 | Durable receipt verification followed by atomic credit + eligible purpose application | Expected unavailability gives wallet-credit-only; system errors roll back/recover |
| REC-004 | Shared inquiry claim/cooldown/job identity and reactive UI | Exact provider timing awaits official contract |
| REC-005 | Separate initiation kill switch from reconciliation | Global old flag currently affects both; obligations must remain serviceable |
| REC-006 | Native new UI uses existing Montserrat/Inter tokens | Do not globally replace actual Martel body token |
| REC-007 | Safe legacy DTOs/routes until deployed-client review proves retirement safe | Do not silently dispatch old gateway requests to PayFast |
| REC-008 | Keep current zone clearing/rates/withdrawals; show bank settlement independently | Assess liquidity, never impose new settlement restriction automatically |
| REC-009 | Evidence-linked manual refund/reconciliation when automation unavailable | No arbitrary mark-paid/manual credit controls |

## Founder/provider decisions still required

| ID | Question / recommended default | Affected workstream |
| --- | --- | --- |
| OPEN-001 | Authorize application implementation in the separate chat; current direction approval alone is not execution | M00 onward |
| OPEN-002 | Per-method direct entitlements/complete contracts; enable only individually documented/tested methods | M04 / release |
| OPEN-003 | If only hosted/component support is available, present options and security/effort; no automatic fallback | Affected method only |
| OPEN-004 | OTP inside Matchhai only if official account-specific model permits; prefer issuer-managed authorization | Method-specific authorization |
| OPEN-005 | Maker/approver separation for manual financial correction/refund | Recommended safeguard; founder confirms roles/policy before active operations |
| OPEN-006 | Refund recovery when wallet funds spent, venue allocated or payout completed | No silent negative balances or zone clawback; obtain policy |
| OPEN-007 | Any settlement-based withdrawal restriction, liquidity reserve or payout timing change | Preserve existing rule absent approval |
| OPEN-008 | Final fees/taxes/surcharge/zone allocation | No hardcoded unverified charge or automatic customer/venue deduction |
| OPEN-009 | Hosted onboarding-only sandbox transaction if provider requires | Separate narrow approval; no architecture change |
| OPEN-010 | Actual sandbox transaction session authorization and provider UAT submission | Prepare safely; don't initiate/submit by assumption |
| OPEN-011 | Production configuration/deployment/restricted real-money tests | Separate M09 approval with concrete reviewed scope |
| OPEN-012 | Legal/provider/store classification and identity retention | No invented legal conclusion; website coordination |

## Assumptions and unresolved live state

The pinned source is the approved code baseline, not proof of deployed state. Production/QA environment values, active transactions, unresolved refunds/disputes, customer versions, actual fee schedule and merchant operational acceptance are unknown. No actual credentials were inspected or stored. Supplied sanitized correspondence records disclosure of wallets/venues/withdrawals; disclosure is not full product-model approval.

Historical audit documents contain previous test/deploy claims; preserve them as history without adopting them as tests executed in this migration. At documentation publication, all application tests remain unexecuted and implementation tasks unstarted/blocked as tracked.

## Change control

### DEC-042 � Preserve exact cents when wallet results become numeric balances (2026-11-27)

Within DEC-014, strengthen shared walletSum: validate exact signed delta cents, retain safe/nonnegative integer checks, and reject a numeric result that converts back to different cents. Eight isolated mutation regressions/eighteen controls reproduced the defect at extreme valid balances before this fix; no actual live loss is inferred. Twelve additional caller controls cover all wallet effect classes, withdrawal reservation, real local admin-session decisions, atomic rollback and representable large-value compatibility/replay. Preserve numeric storage, existing balance/rate/entitlement/clearing policies and historical rows; an unrepresentable operation requires review rather than silently rounding money. Final focused99 pass and independent source review confirmed the change. No actual financial/provider/deployment operation.

### DEC-041 � Checked venue summary totals and consistent legacy clearing date (2026-11-27)

Within DEC-014, compute summary monetary aggregates through validated nonnegative integer cents with safe accumulated range and exact numeric-cent roundtrip. Reject incompatible historical ledger values/available balances for review; never silently round or write repairs. Use the original eligibility expression for both the pending calculator and the next-clearing display, retaining its existing24-hour/resolvedAt fallback. Preserve raw room payout fallback/rates/pilot, branch filters, Karachi periods, clearing and entitlements. Fourteen baseline failures and corrected overflow-fixture detail remain test evidence; seventeen final numeric controls cover decimal drift, invalid values, overflow/representability, no writes and compatibility. This is local summary correctness, not full historical aggregate architecture, validation of every room source field, or deployed financial acceptance. No actual financial/provider/deployment operation.

### DEC-040 � Preserve visibility of older unpaid venue payouts (2026-11-27)

Within DEC-014, replace the newest200-completed-room summary window with two owner-scoped completed/resolved exact index ranges, covering absent legacy and pending payout markers. Paid/unresolved history cannot hide an older liability. A shared200-candidate resource cap plus sentinel rejects overflow for complete review; never present a truncated pending-liability total as exact. Add matchrooms.by_zoneOwnerUid_status_resultVerificationStatus_venuePayoutStatus and a summary return validator. Preserve original payout calculator, rate/pilot/branch/clearing semantics and all financial records. Baseline three behavioral failures/two controls and fixture corrections are retained in test evidence; five new cases plus the existing settlement control pass. Lifetime ledger/branch-history collections and broader byte/billing/aggregate correctness remain separate obligations; this is partial local SF-11 remediation. No deployed index change or financial/provider operation.

### DEC-039 � Complete owner history through bounded indexed streams (2026-11-27)

Within DEC-014, add a complete cursor endpoint while preserving legacy array/offset consumers. Owner/provider-scoped indexes precede lazy merge, filtering and cross-page deduplication; exact link lookups enrich safe DTOs without raw payloads. Reuse installed convex-helpers0.1.123 as an explicit direct pin, with no resolved-version change. Its [official stream guidance](https://stack.convex.dev/merging-streams-of-convex-data) and [pagination guidance](https://stack.convex.dev/pagination), plus installed source/types, establish index-key traversal including implicit creation time/ID; do not assume timestamps unique or issue multiple native paginate calls. Bound each request to six consumed source rows/one lookahead and at most six lookup documents; source byte budget is1MiB and excludes lookup bandwidth. Short/empty pages continue explicitly. Cursors bind owner and filter values; malformed shapes reject. Native displays loaded counts and ignores stale scope/request/unmount responses. Original display/filter/financial semantics and provider identities remain; synthetic attempt history stays in its separate native panel. Actual index/client deployment, bytes/billing/device acceptance and other SF-11 paths remain open. Tests and original failures are recorded in the test inventory; no actual operation is authorized by this decision.

### DEC-038 — Bounded verified challenge-refund recovery with explicit continuation (2026-11-27)

Continues M01 integrity/usage authority. Existing owner/KYC-protected repair processes at most ten rejected paid challenges per command through unchanged original-evidence/refund primitives; it reads one extra row for additive hasMore. Paid markers clear only after valid refund proof and completed/recognized credit, so repeated commands progress through the same indexed queue without historical truncation or duplicate funds. Failure rolls back the command for review, preserving liabilities; no automatic skip. Original fields/arguments remain compatible, and old clients can progress on another focus/retry. New native UI offers explicit remaining checks, no loop, no caller money/reference, and generic errors. Owner and focus/mount lifetime checks prevent late cross-account financial toasts. This is resource-bounded recovery, not a new refund eligibility/amount/fee/waiting-period rule. Actual indexes/client compatibility/byte costs remain separate deployment acceptance; no actual operations authorized.

### DEC-037 — Bound creation retries while preserving existing intent selection (2026-11-27)

Extends DEC-036's scoped notification reader to the third creation-time scan and restores original earliest pending-notification ordering across formats. Creator/room unpaid intent recovery uses an additive compound index and at most ten document reads across the exact existing non-cancelled/non-expired schema statuses, retaining stable explicit-createdAt ties. Existing confirmed/rejected unpaid compatibility is preserved, not redefined as new eligibility. Nonfinite selected history requires review. No new admission/payment/refund policy, historical rewrite, backfill or actual index deployment. Four failed regression cases are retained;35 focused cases and independent source review precede broad checks. Remaining captain refund bulk scan and measured deployed usage remain separate obligations.

### DEC-036 — Bound join-request work and enforce each required captain's own decision (2026-11-27)

Continues existing M01 enforcement/usage authority. Replace captain-response/seat-payment cleanup room-wide notification scans with requester-scoped indexed reads across both join-request names and valid legacy missing-fromUid data; direct fromUid remains authoritative. A limit of 512 related notifications is a defensive resource bound, not player/approval/refund policy; overflow throws for review and rolls back all writes. Approval reads retain all statuses; paid cleanup reads pending only. Existing all-captain rules require each addressed captain's own decision: recipient binding closes a reproduced cross-captain authorization bypass before writes, without changing ordinary captain responses. No historical rewrite, new money, provider entitlement, actual index deployment or policy change. Third creation scan, bulk refund repair and deployed byte/billing measurements remain open.

### DEC-035 — Native synthetic wallet flow behind explicit server configuration (2026-11-27)

Continues DEC-034 under founder local mock execution authority. Public commands accept an owned intent ID only; all scenario/amount/provider/outcome authority stays on the server. Explicit valid MATCHHAI_PAYMENT_MOCK_SCENARIO plus synthetic environment/data gates permits only new mock attempts; existing attempts retain original scenario for recovery. Empty example scenario and zero flags keep defaults disabled. Native panel in the existing player wallet confirms immutable quote, subscribes to one owned status, pages ten quote-history items and uses existing components/fonts. It labels simulations/test funds, never assumes success from a mutation, and retains request identity on lost quote responses. Read history after disable; current internal application/retention/integrity rules continue. Legacy routes/UI stay compatible until separate client/obligation retirement proof. No real PayFast method, native build/device execution, actual configuration/deployment or production readiness follows from mocked checks.

### DEC-034 — Bounded internal synthetic lifecycle (2026-11-27)

Extends DEC-029/031/032/033 under existing local mock authorization. Internal owner commands start/recover/cancel only an explicitly synthetic stored quote; scenario is trusted internal adapter input, never customer-supplied proof. Four deterministic simulator outcomes use a 500ms prompt, original 10s deadline and at most two explicit recoveries; these are test mechanics, not provider timings or business policy. Pending schedules one expiry, with generation/phase guards instead of polling. Completion records a durable synthetic receipt before separately scheduling atomic application, so failed application retains funds owed. Cancellation cannot discard a receipt. Schedule reuse/cancel/worker processing checks exact function and attempt/generation/phase or receipt arguments; inconsistent pointers require review. Defaults/capabilities remain fail closed with public initiation unavailable. No native/provider/connected operation or actual reset is authorized by this change.

### DEC-033 — Owned status requires receipt/application evidence before success (2026-11-27)

Keep quote creation/history shape and root immutable quote fields. Extend owned getStatus with an optional explicit synthetic payment projection: payment, verification, application and fulfillment dimensions, safe support IDs and simulation marker. Reuse the exact read-only evidence checks from internal receipt/application processing, including original ledger proof for applied state. Paid or applied markers alone cannot authorize customer success. Missing/duplicate/conflicting evidence requires review without writes. Owned historic evidence remains readable when write capability is disabled. This introduces no public financial command, native success workflow or actual provider verification.

### DEC-032 — Atomic synthetic receipt application and visible simulation labels (2026-11-27)

Apply only explicit synthetic receipts under the same environment/reset gate, with no caller-provided owner, amount or proof. Validate receipt lineage and original ledger identity; pending state with occupied ledger reference requires review rather than adoption. Reuse existing checked wallet credit and incoming-funds deletion interruption inside the enclosing mutation. One credit, receipt/attempt application markers and system audit event commit atomically. Applied replay validates the linked completed deposit and original monetary identity without restoring spent funds. Synthetic credit remains available for received liability after KYC revocation/suspension; this permits no domain fulfillment or actual provider method. Customer projections clearly mark mock/synthetic test funds. Public initiation and complete native flow remain unavailable pending their full verification. No actual financial transaction, provider I/O, connected configuration/deployment or reset is authorized/performed.

### DEC-031 — Record synthetic paid evidence separately from financial application (2026-11-27)

Internal `recordMockReceipt` is a trusted synthetic adapter test boundary with no public caller. It accepts an attempt ID only; all owner/purpose/currency/amount facts and identities come from validated stored quote/attempt records. Explicit mock provider, synthetic dataset, synthetic_v1 scope and synthetic verification are never actual PayFast evidence. It records one receipt, system audit event and paid attempt atomically, leaving application pending and wallet/ledger/jobs unchanged. Current KYC revocation/suspension does not erase a started attempt's simulated receipt liability; no domain fulfillment is authorized. Pending receipts block both account-deletion preflights, and all synthetic reset definitions include them. Public success/initiation, financial application and actual method contracts remain unimplemented. Retry/state/collision anomalies require review. No provider transaction or connected configuration is authorized/performed.

### DEC-030 — Synthetic reset compatibility and write exclusion (2026-11-27)

Extend only reset definitions/local fixtures under DEC-014/DEC-016. Bounded synthetic tools explicitly clear payment events, attempts and intents before users; old unbounded reset refuses payment-bearing datasets and directs callers to bounded tools. Financial deletion failure stops cleanup before later parent/user deletion. Native synthetic write capability is false while reset opt-in is active. No actual reset or connected configuration is authorized/performed. This does not make multibatch resets atomic or prove live concurrency safety: require all relevant writers disabled and in-flight/scheduled work drained before separately authorized synthetic reset. Existing protected-zone/owner behavior is unchanged, not claimed as a real financial preservation strategy. Real records remain outside reset scope.

### DEC-029 — Internal synthetic attempt construction only (2026-11-27)

Global writer refinement: every attempt writer must reserve order identity across providers. Actual source search finds only the synthetic and legacy constructors; legacy now performs indexed existence check in the insert mutation after active reuse. Rejected replacement rolls back earlier retirement/pointer changes. Five local controls cover pre-existing occupied references and concurrent constructors; no connected race/usage claim.

Under DEC-014, reuse `paymentTransactions` for an internal authenticated constructor, never a public mark-paid API. Derive owner, purpose, PKR amount and immutable quote fingerprint from the stored synthetic intent. Recheck current KYC/suspension and both explicit synthetic flags plus development deployment. One attempt per intent in this stage; changed keys, terminal attempts and conflicting/corrupt records require review rather than silently opening another attempt. Reserve the deterministic order reference with a global indexed read in the same transaction as insert; namespace alone is not uniqueness. Insert one attempt-created audit event atomically. No transport, scheduler, receipt, wallet application or public initiation is enabled. Keep capabilities unavailable until the complete lifecycle, retention and explicit native synthetic presentation are verified. Synthetic reset allowlists currently omit intent/event tables and require a separate correction before exposing that lifecycle; no reset execution authorized.

### DEC-028 — Reuse attempt table while isolating mock from legacy authority (2026-11-27)

Admin isolation includes provider predicates before V2 list windows and actual revenue aggregation; paid mock booking attempts never contribute to legacy provider revenue. Verified by five initially failing regression cases; actual source reviewer confirmed fixes.

Expand existing `paymentTransactions` with explicit `mock` provider and optional native intent/environment/minor-unit links; hosted-only token/return fields become optional without rewriting old records. Legacy Easypaisa runtime paths require actual Easypaisa provider and stored string hosted fields, never fabricated defaults. Provider predicates precede bounded active/history reads so mock volume cannot hide real obligations; keep old lookup/financial references. Unsupported-provider callbacks must leave money, pointers, attempt state and scheduled work unchanged. Shared order-reference lookups still fail on duplicates across providers: future mock initiation must reserve a unique global reference before insert, not assume provider-scoped listings establish uniqueness. This stage enables no mock initiation/receipt/application or PayFast method. New obligations/retention and explicit synthetic native presentation must precede mock finances.

### DEC-027 — Begin provider-independent synthetic intent quotes without funds (2026-11-27)

History refinement: use bounded owner-indexed cursor pages (1..50) and safe quote views; disable creation without hiding owned history. Customer request identity/key stays out of projection. Reusing a foreign cursor must fail or remain owner-scoped; no page-size/truncation heuristic may substitute for the owner predicate. This is not a merged financial ledger or completed payment history.

Incrementally add only typed wallet-topup intents and creation events now. Immutable quote and request identity bind the authenticated owner, synthetic environment, PKR amount in safe integer minor units and version. A bounded duplicate lookup plus mutation atomicity enforces exact retry; no unique-index assumption. Two explicit synthetic flags, a known development environment and `dev:` deployment are required; examples default disabled. Status inspection remains owner-bound when initiation is disabled. Capabilities explicitly report initiation unavailable. No fake hosted fields, provider/attempt relabel, verified receipt, money credit, method entitlement or native success is created. Expand attempt/receipt/application and obligation retention before enabling mock finances. New intent/event tables do not justify rewriting or deleting old financial rows. Offline API generation uses installed Convex template and preserves existing component declarations; actual component/deployment codegen compatibility remains an authorized deployment check.

### DEC-026 — Bound optional legacy IPN network lookup (2026-11-27)

Retain lookup as an untrusted order-location hint, never payment evidence. Enforce existing HTTPS/exact hostname plus no credentials/non443, disable redirects, reject error status before body read and enforce a 64 KiB actual decoded-response-byte budget with cancellation. This is a local resource boundary, not an official provider payload limit/redirect contract; actual compatibility is a release gate. Existing 10-second timeout unchanged. URL lookup still precedes payment lookup/inquiry claim, so callback authenticity and amplification remain open; no invented callback acknowledgement policy or PayFast contract. Independent inquiry remains required for financial facts.

### DEC-025 — Bound seat payment notification cleanup by exact identity (2026-11-27)

Use canonical string intent identity, owner, one of the two existing payment notification types and pending status as indexed predicates. A local safety bound of 512 per type refuses excess history for review without silently dropping completion work; rollback includes finance and schedules. This is a resource guard, not payment/provider timing or commercial policy. Current server writers store string Convex IDs; malformed historical coercible arrays are not new identity authority. Historical schema/index compatibility and actual read-byte/billing measurements remain release gates. Separate room join-request cleanup still requires bounded work; do not claim complete SF-11 resolution or M01 completion.

### DEC-024 — Validate administrative reservation decisions without inventing bank evidence (2026-11-27)

Use the same checked PKR cents arithmetic as wallet operations. Pending reservation release/capture must have a positive safe timestamp when present and no contradictory resolution status; preserve absent optional status for the existing writer. Reject malformed or orphan history for financial review before any financial/status/notification change. Existing finalized decisions remain no-op financial retries. Preserve legacy absent-marker behavior (unreserved approval debits, rejection never credits) for compatibility; confirm actual historical writers and deployed records before rollout, because absence alone cannot establish whether an unknown historical debit occurred. No fabricated reservation backfill, payout proof, eligibility, timing, fee or commercial-policy change. This is internal ledger correctness, not actual bank payout verification (SF-12 remains open).

### DEC-023 — Bind team rejection refunds to exact original payment (2026-11-26)

Applies DEC-017 to the legacy team caller. A paid marker, team reference prefix or timestamp proximity cannot prove a purchase. Require one owned completed side-A challenge debit, exact stored amount when present, and shared original-payment currency/precision/remainder/retry checks. Return actual historical cents without rounding; compute aggregate notification amount in integer cents. Missing/ambiguous/partially refunded evidence stops for financial review; automatic partial completion is not a newly approved policy. Existing valid completed refund identity is retained. Bounded indexed source history refuses overflow; bulk challenge scan remains a separate SF-11 task. No historical backfill, provider refund, commercial-policy change or connected operation.

### DEC-022 — Authenticate refresh and share legacy inquiry backpressure (2026-11-26)

Review refinement: timeout must be an integer 1..120000ms (default25000), an explicit local transport safety budget rather than provider SLA; same resolver is used by transport and claim. Nonpaid late inquiry/initiation hints cannot replace already-applied paid reference, evidence or fulfillment. Reversals require their own verified linked event workflow, still pending. One optional scheduled-time reservation plus expected-due argument deduplicates future recovery jobs and rearms an early worker when foreground inquiry moved the due time; actual inquiries still consume only the existing bounded attempt chain. Optional schema fields do not rewrite historical records, and no schema deployment is performed.

Public refresh must resolve authenticated ownership even without a legacy user hint; callbacks/workers keep internal lookup. Atomic optional per-payment generation/lease fields serialize inquiry entrypoints, with five-second post-completion legacy backpressure matching the existing wallet/status refresh cadence. Lease expiry follows the same configured REST timeout plus a 10-second local processing margin; stale completion cannot unlock a newer generation. These are local resource controls, not provider contract/authorization facts or PayFast timing policy. Paid/processed rows return persisted outcome without another provider inquiry; failed/expired rows can still receive later complete verified funds. Scheduled pending continuation uses existing 30-minute spacing, seven-day eligibility and six-retry chain; no new cron or provider schedule invented. Optional provider-URL callback lookup remains separately open. Real callback acknowledgement/retry contracts and device/provider measurements are still release gates.

### DEC-021 — Match existing team holds to stored funding and ledger evidence (2026-11-26)

Extends the already-approved legacy funding linkage to team finalization; it does not establish provider authenticity. One shared indexed reader enforces unique owner/kind/exact PKR amount/completed deposit and stored purpose for room, seat, walk-in and team paths. Current KYC is checked before a provider-funded team hold; rejected fulfillment preserves genuine incoming wallet credit through the existing wallet-credit-only path. Server challenge rounding stays unchanged; incoming evidence is compared exactly rather than rounded into a match. Existing held/captured markers require the actual owned original ledger hold and unambiguous resolution evidence; ambiguity returns review without modifying history. No new payout, pricing, refund or clawback rule, historical evidence backfill, or connected operation is authorized.

### DEC-020 — Isolate checkout purposes and retain ambiguous funds for review (2026-11-26)

Enforces one purchase purpose per payment, consistent with approved intent architecture. Plain wallet top-up has zero embedded purposes; wallet-funded room/walk-in/team has one object purpose; booking has its stored booking intent only. Null/omitted legacy values remain absent. This does not validate complete domain quotes or grant provider authority. Ambiguous historical records with newly complete inquiry evidence receive the genuine top-up once without choosing fulfillment. Existing paid/processed history is never recredited or reversed. A sticky `fulfillmentReview` reason survives context edits; automatic/domain finalizers remain blocked. No manual bypass or mark-paid API is added. Any later resolution must independently inspect receipt, ledger, domain outcome and prior spend, use the authorized recovery policy, and explicitly resolve review through an audited workflow; this operational workflow remains pending M06. Source processedAt writes are limited to successful paid handling; unknown historical markers are preserved for review, never manufactured into missing receipts.

### DEC-019 — Bind existing create totals and replay the persisted server charge (2026-11-26)

Enforces existing native `ceil(pricePerPlayer * captainSeatsPaid)` calculation and server pricing-cap policy, traced at `app/matchrooms/create/index.tsx` and `convex/matchroomPricing.ts`; no new fee/pricing formula. Public/provider create inputs must be finite, PKR, consistent and within seat capacity. Fractional computed unit prices retain existing whole-PKR total rounding. New rooms store an optional original financial request identity; no historical rewrite/backfill. Exact retry uses stored server charge even if current venue price changes. Provider top-up excess remains wallet credit; room creation/debit are atomic inside the finalizer. Historical ambiguous identities require review. This is financial replay binding, not full typed domain/receipt architecture or proof of unresolved venue pricing; those remain later acceptance.

### DEC-018 — Missing provider facts cannot be replaced with expected values (2026-11-26)

Enforces founder no-fabricated-financial-evidence requirements (SF-04/05, PAY-008/PAY-018). The local legacy transport may credit only with complete matching direct facts from a successful server inquiry response; request/snapshot/inbound hints cannot fill gaps. This is a conservative refusal boundary, not an assertion that any live provider response has these fields or a new official API/receipt contract. Missing/unknown response shapes and possible cross-merchant/environment receipt collisions require review; exact official contracts remain unresolved release gates. Existing paid history/balances stay intact; no fake backfill. A provider/reference index conservatively quarantines reuse and changing applied receipt identity; actual provider uniqueness scope must be modeled separately in the new receipt architecture. Actual response compatibility and entitlement evidence are required before deployment. No settlement, fee, refund entitlement, payout or clearing rule changes.

### DEC-017 — Refund credits require original ledger evidence (2026-11-26)

Implements existing original-operation and no-fabricated-funds requirements (SF-06, PAY-005/PAY-014/PAY-018). A room paid marker or legacy `allowFallback` flag cannot substitute for a completed owned payment. Preserve old evidence via additive nested metadata indexes; never rewrite historical amounts/identity or fabricate a receipt. Missing/ambiguous history fails closed for financial review. Actual historical exception resolution needs separately evidenced operational recovery; no refund policy, entitlement, timing, fee, payout or gateway capability is inferred or changed. Pending refund history also requires review instead of spending a potentially reserved remainder. Legacy repair arguments remain accepted for API compatibility but cannot bypass evidence checks.

### DEC-016 — Reset tools limited to explicit synthetic development (2026-11-26)

Implements the founder directive's production financial retention boundary; no financial/commercial policy change. All reset orchestration and destructive helpers require explicit `MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED=1`, `MATCHHAI_ENV` of test/local/dev/development, and a `dev:` binding in `CONVEX_DEPLOYMENT`. Production target or production marker is rejected regardless of reset token/flags. Unknown identity is refused. Existing confirmations/token checks remain. This is an implementation gate only: no connected configuration is authorized or changed, and historically live-enabled/shared QA must not be opted in. Actual synthetic environment setup remains separately authorized.

### DEC-014 — Implementation execution authorized (2026-11-26)

Founder execution directive supplied in the implementation chat authorizes continuous M00–M08 source changes, safe local/mocked validation, documentation and reviewable commits on the dedicated migration branch. This resolves OPEN-001 and supersedes the documentation-only execution limit in DEC-011; all workspace and branch restrictions remain. Actual provider transactions, native builds, connected configuration/deployments, production operations and financial/commercial policy changes remain excluded. Existing provider and release gates remain open.

### DEC-015 — Public-repository confidentiality boundary (2026-11-26)

`gh repo view matchhaiofficial/Matchhaiproject --json visibility,isPrivate` returned `PUBLIC` / `false`. The founder directive forbids publishing new sensitive vulnerability details when the repository is public. Keep sensitive implementation/regression evidence local; do not push such changes pending an explicit confidentiality resolution. Repository visibility and permissions must not be changed. Safe local work continues.

Append decision ID/date/authority/reason/source/affected tasks/tests and superseded decision. Do not erase an approved constraint or rewrite an unresolved capability as confirmed. Routine code choices within scope need no founder approval; financial/commercial policy, destructive data operations, real-money or production changes do. A failing financial/security gate cannot be waived silently by continuing another dependent milestone.

### DEC-043 - Complete bounded venue branch history and accurate native amounts (2026-11-27)

Within DEC-014, add `listCompleteTransactionsPage` using the existing owner/createdAt index and a native pagination with server-fixed four-source-row/2 MiB budgets. Preserve split/continue metadata through branch filtering; use a safe row projection and bounded legacy branch joins. Empty filtered pages remain traversable. Validate historical display amounts/timestamps without rewriting records. The native venue wallet uses this endpoint, keeps explicit load-more, and displays cents. Preserve old endpoint compatibility and existing business rules. Focused recovery checks passed (TypeScript, Convex 14/14, UI 3/3); broad, device, deployed usage and provider acceptance remain open. No connected/provider/build operation.

### DEC-044 - Phase 00 recovery and next-phase boundary (2026-11-27)

Actual repository evidence supersedes prior status snapshots. Recovery found 37 local commits at start, preserved the interrupted DEC-043 slice and completed it locally. Current task/milestone evidence is reconciled in `06_MILESTONE_TRACKER.md` and `PHASE_00_RECOVERY_REPORT.md`. Next bounded phase is residual M01 security hardening (PAY-005/PAY-018). Keep M04 blocked until official account-specific contracts and permissions exist. No provider transaction, connected change, native build, deployment or push occurred.
