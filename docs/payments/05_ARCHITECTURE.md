# Payment architecture and financial invariants

## 10 December 2026 — Hosted Checkout sandbox preparation boundary

The existing `paymentIntents` and `paymentTransactions` tables now admit additive `sandbox` and `payfast` values while retaining legacy Easypaisa and synthetic rows. Internal-only `createPayFastSandboxIntent` and `beginPayFastSandboxAttempt` derive user ownership from the authenticated Convex identity, require KYC, use a server gate limited to an isolated test/dev deployment and `PAYFAST_ENV=sandbox`, bind idempotency to the immutable PKR minor-unit quote, reserve one globally unique alphanumeric `PF<ConvexId>` reference, and append sanitized audit events. No client API exposes these mutations. No provider call, token, checkout submission, receipt, IPN, wallet application or booking fulfillment exists in this slice. The existing synthetic history reader explicitly filters to synthetic intents, and synthetic attempt validation refuses sandbox intents.

This is only a persistent preparation boundary for the approved Hosted Checkout route. The Basket ID character/length contract, callback verification and method entitlements remain unverified. Keep the environment gate disabled outside isolated tests; do not treat sandbox attempt creation as provider acceptance or financial evidence.

## Phase 03 provider boundary note (2026-11-27)

The supplied PayFast Merchant Integration Guide v2.3 documents hosted web checkout and its hosted notification shape. It does not establish an approved native direct method adapter, nor complete financial receipt binding. Keep the provider-neutral intent/attempt/receipt/application core and the synthetic M03 flow unchanged. A future PayFast adapter must use separate method contracts and account entitlements; it must not reuse the hosted hash as proof of amount/currency/provider-transaction identity or import PayFast behavior into the direct Easypaisa legacy callback.

## Phase 02 source status (2026-11-27)

The current bounded M02 implementation is a synthetic wallet-top-up slice. `convex/paymentModel.ts` defines runtime purpose, quote, status, synthetic-state and environment validators; `convex/payments.ts` owns quote creation, synthetic attempt reservation/lifecycle, receipt recording, atomic wallet application, owner-scoped status/history and capability projection. Synthetic proof is explicitly distinguished from provider verification. `convex/schema.ts` adds only intent/receipt/event records and optional attempt links while retaining the legacy Easypaisa provider and historical optional fields. These records do not claim a generic PayFast adapter, real verification, reconciliation, refund or settlement behavior.

No additional provider adapter, transport/configuration, provider verification evidence, generic fulfillment/reconciliation state machine or speculative financial table was added. Those boundaries need official contracts or belong to later milestones. Existing focused implementation evidence is recorded in [Phase 02 completion report](PHASE_02_COMPLETION_REPORT.md); deployed schema/index, old-client and resource-cost acceptance remain outstanding. M01's unresolved Easypaisa callback ordering and acknowledgment dependency remains a separate open gate.

Complete owner-history refinement (DEC-039): owner/provider-filtered indexed streams merge on createdAt, implicit creation time and ID; cross-page lookup deduplication and safe enrichment preserve provider identity. Six consumed source rows plus one prefetch and at most six lookup documents bound each page, with1MiB source budget. Cursor binds owner/filters; native explicitly continues short/empty pages and shows loaded counts. Compatibility endpoints remain. This local implementation does not prove deployed performance or remaining SF-11 paths.


**R:** target design; not implemented. Baseline evidence lives in [02_DEPENDENCY_INVENTORY.md](02_DEPENDENCY_INVENTORY.md); P0 fixes in [03_SECURITY_FINDINGS.md](03_SECURITY_FINDINGS.md); provider constraints in [04_PROVIDER_CONTRACTS.md](04_PROVIDER_CONTRACTS.md).

Local implementation boundary: M01 now has legacy funding/purpose/evidence guards, safe projections, original hold/refund limits and shared legacy inquiry claims/scheduling. These harden existing behavior; they do not implement the provider-independent intent/attempt/receipt/event architecture below or establish an official PayFast contract. New core tables, native mock flow, method adapters and connected acceptance remain separately tracked. Legacy timing is isolated under DEC-022 and must not be reused as PayFast policy.

## 1. Layers and trust

Current native simulation refinement (DEC-035): public initiation/cancellation accept owned intent identity only, new attempts require explicit server scenario configuration and all synthetic gates, existing attempts recover immutable scenarios. Player wallet mounts a shared native panel with owned reactive status, ten-item cursor history and exact quote review; explicit test-funds labels and no optimistic success. Defaults remain disabled. First UI16 and focused backend162 pass, TypeScript passes; broader verification pending. Real adapters, deployed/device and final retirement gates remain open.

Current lifecycle refinement (DEC-034): internal owner commands schedule deterministic synthetic completion/one expiry and at most two explicit recoveries against an unchanged deadline. Generation/phase and exact scheduled function/arguments isolate attempts. Receipt recording commits before separately scheduled atomic wallet application; application failure retains pending funds. Cancellation refuses received funds. Public initiation remains unavailable. TypeScript and full Convex26/486 pass, including19 lifecycle cases; independent source review confirmed the scheduler pointer fix. No provider contract/timing or actual connected action is inferred.

Current owned status refinement (DEC-033): additive getStatus payment dimensions distinguish paid synthetic receipt from pending/applied wallet effect. Shared readonly proof checks gate customer success on exact applied ledger evidence; query cannot write or use marker-only success. Explicit simulation and field allowlist remain, including after write disable. Quote/history views stay compatible; public initiation/native flow remains later work. Focused131 passes; final broader checks pending.

Current application refinement (DEC-032): internal-only `applyMockReceipt` commits checked synthetic credit, strict receipt-linked ledger identity, application markers and audit in one mutation. Uses existing wallet credit/deletion interruption, not a second balance implementation. Replay validates original ledger proof and leaves current spent balance unchanged. Wallet history explicitly labels simulated funds; no public initiation/native success or actual PayFast verification. Focused checks pass before final deletion-job expansion; broader verification pending. Earlier no-application checkpoints below are retained chronology only.

Current receipt refinement (DEC-031) adds internal-only explicit synthetic receipts and system audit events, bound to validated stored quote/attempt and independent scoped receipt identity. Paid attempt status is separate from receipt application pending; no wallet credit, public initiation/success or real provider proof. Pending receipt blocks deletion and participates in synthetic reset definitions. Focused116 passes; broad verification pending. This supersedes only the earlier no-receipt checkpoint; full financial/native/provider acceptance remains open.

Current M02 refinement: internal-only `payments.beginMockAttempt` writes one synthetic quote-bound attempt in the existing table, reserves its global reference transactionally, and inserts one typed attempt-created event. Hosted fields remain absent, capabilities remain initiation-unavailable, and no transport/receipt/wallet effect exists. Thirty focused feature cases pass; final broader checks pending. This supersedes the earlier no-writer checkpoint below only. Reset retention integration and the full receipt/native lifecycle remain pending.

Native attempt compatibility preparation now widens the existing attempt table to explicit `mock`, with optional intent/environment/minor-unit links and optional hosted-only fields. Legacy gateway runtime guards and provider-scoped bounded queries isolate mock rows from legacy credit, token, scheduling and customer status flows. No attempt writer/receipt/application API exists yet. Current neutral history remains quote-only; real and simulated receipt application still requires separate typed authority, uniqueness, retention and native presentation work.

Owned synthetic quote history now uses `payments.listMyHistory`: owner-indexed descending cursor pages, integer page sizes 1..50 and the same safe quote projection. It remains readable after creation is disabled. This is quote recovery only; merged historical wallet/payment pagination and receipt/payment success remain separate obligations.

2026-11-27 M02 implementation starts with a limited synthetic intent foundation: `payments.createIntent/getStatus/getCapabilities`, typed wallet-topup purpose and immutable integer-minor-unit quote, additive `paymentIntents/paymentEvents`, owner/environment/request identity and transactional creation audit. Both explicit synthetic flags, a known development environment and `dev:` deployment are required for writes. Initiation remains explicitly unavailable; no attempt, receipt, financial application, native interface or PayFast method is represented as implemented. Legacy attempt/ledger schemas, balances and provider identity remain unchanged. Receipt/application, history/cancellation, retention/obligation guards and method-specific contracts remain later work. This supersedes only the unimplemented intent-creation portion of the original target-design statement.

```mermaid
flowchart TD
 A[Native Matchhai UX] --> B[payments API: auth / purpose / quote / capability]
 B --> C[Immutable provider attempt]
 C --> D[PayFast adapter: documented transport only]
 D --> E[Approved bank/wallet authorization]
 E --> F[Callback or bounded inquiry]
 F --> G[Authenticated verification evidence]
 G --> H[Verified receipt]
 H --> I[Atomic application: credit and eligible domain operation]
 I --> J[Existing wallet / booking / hold / challenge engine]
 I --> K[Deduplicated audit and notification schedule]
 G -. Uncertain / mismatch .-> L[Pending or quarantine / operations]
 H --> M[Separate provider settlement matching]
 J --> N[Existing venue earnings and withdrawal rules]
```

Keep Convex as backend. Provider I/O runs in actions; writes run in mutations. A mutation cannot wrap an external debit in its database transaction. Persist an attempt before external I/O, handle uncertain outcomes explicitly and use idempotent application afterward. Reference: [Convex actions](https://docs.convex.dev/functions/actions), [OCC/atomicity](https://docs.convex.dev/database/advanced/occ).

No parallel database/server/queue is justified by default. A fixed-egress/provider constraint must be documented and brought back as a targeted infrastructure decision, not silently worked around.

## 2. Matchhai public contracts

Names below are internal proposals, never PayFast endpoints. Use runtime args/returns validators and generated types. Actor identity comes from existing centralized Better Auth/Convex authorization; public user IDs are not authority. Legacy user-ID fields may remain temporarily but must match authenticated identity.

| Contract | Kind | Input/behavior | Output boundary |
| --- | --- | --- | --- |
| `payments.getCapabilities` | query | Current environment/merchant and purpose eligibility | Enabled methods and stable safe unavailable reasons; no secrets |
| `payments.createIntent` | mutation | Typed purpose + domain identity/draft, customer top-up amount if applicable, stable client request key | Intent ID, immutable quote/version, currency, purpose eligibility/expiry |
| `payments.initiate` | action | Intent ID, enabled method, allowlisted method fields, request identity | Attempt ID and safe next action; no merchant/access/instrument secret |
| `payments.submitAuthorization` | action, conditional | Attempt ID + ephemeral approved authorization | Safe status/next action; never persist raw authorization |
| `payments.getStatus` | query | Owned intent/attempt ID | Separate payment/verification/application/fulfillment states, safe reference and expiry |
| `payments.requestStatusRefresh` | action | Owned attempt ID | Claim or cooldown/recovery result; no force-paid behavior |
| `payments.requestCancellation` | mutation/action | Owned attempt + reason | Cancellation requested versus provider-confirmed cancellation |
| `payments.listMyHistory` | query | Cursor and allowlisted filters | Bounded safe history page |
| Admin payment/refund/review commands | authenticated query/mutation/action | Evidence-linked target and permitted operation | Safe audit result, never unrestricted credit/paid control |

Purpose union: `wallet_topup`, `booking_intent`, `matchroom_create`, `team_challenge_side`, `zone_walkin_create`. Attach exactly one validated purpose. Bind team side/captain/challenge, owner/zone/walk-in, or booking/host context explicitly; do not place arbitrary `v.any()` domain create arguments in provider payloads.

Top-up amounts are customer choices under existing approved limits. All other amounts come from current server domain rules. Reuse `computeAuthoritativeMatchroomPricing`, booking-intent pricing, challenge-side calculation and resource/conflict checks; do not change formulas. Quote is immutable per intent; repricing creates a new version/customer review rather than changing an initiated amount.

Safe `nextAction` variants: `none`, `display_instructions`, `display_qr`, `await_external_authorization`, `submit_provider_authorization`. Implement only variants justified by approved method specifications. Arbitrary HTML/URLs or token blobs are not generic next actions. No card variant in v1.

Native Convex action transport does not automatically establish the end user's network IP. Resolve provider `customer_ip` requirements in contract review. Use an officially approved acquisition mechanism; do not invent a trusted header, substitute backend IP or treat client input as verified. If an authenticated HTTP ingress is needed, document platform provenance and reuse existing auth; gate that adapter until resolved.

## 3. Orthogonal state machines

Legacy `paymentTransactions.status` remains compatible. New dimensions avoid treating provider response, money application, service delivery and bank settlement as the same event.

| Dimension | Proposed internal values/concepts |
| --- | --- |
| Attempt | created; initiating; authorization pending; provider reported paid; failed; expired; cancellation requested; provider cancelled; unknown |
| Verification | unverified; pending; verified; mismatch; manual review |
| Application | unapplied; applied; retry required; quarantined |
| Fulfillment | not applicable; pending; fulfilled; wallet credit only; failed/review |
| Refund | requested; approved; submitted; pending confirmation; completed; failed; unknown |
| Provider settlement | unmatched; expected; reported; bank confirmed; discrepancy |
| Zone withdrawal | existing eligibility/reservation plus explicit bank-transfer evidence |

Registered validators use stable snake_case names matching these concepts when implemented. Provider status/code mapping is isolated and versioned in adapter parsers, not inferred from legacy statuses. Unknown codes cannot mean success.

Allowed lifecycle: create intent → persist/claim attempt → initiate → authorization pending/unknown → authenticated provider outcome → verify receipt → apply finances → fulfill or wallet-credit-only. Failure/expiry/cancel do not destroy a later verifiable money liability. A paid receipt is immutable; authenticated reversal/refund/chargeback is a new linked event, not retroactive deletion.

Customer success requires verified receipt plus committed application. Show received/processing if verification/application remain pending. Separate confirmed booking from successful top-up. A local cancel/closed modal never asserts provider cancellation.

## 4. Required invariants

1. Unique intent identity and stable request fingerprint bind actor, purpose/domain object, amount/currency and environment.
2. One idempotency key reused with different inputs fails. Indexed read-and-insert inside a mutation enforces application uniqueness; Convex indexes alone are not unique constraints.
3. Persist before provider call. Provider idempotency is used only when documented. An accepted-but-timed-out initiation remains unknown; inquire before a new debit-capable attempt.
4. A receipt binds approved merchant/environment, intent/Basket ID, unique provider transaction identity, exact amount, currency and final financial status. Expected local values are comparisons, not provider evidence.
5. Same callback or receipt cannot credit twice, even across refresh/callback/scheduler/admin races. A distinct genuine second receipt is recorded as a separate liability; do not drop real money because purpose was already fulfilled.
6. Ledger idempotency compares owner, type, amount, currency, original operation and source/domain ID. Reference collision with different identity is an anomaly, never a successful no-op.
7. Holds are funded. Capture + release cannot exceed the original hold; refunds cannot exceed confirmed refundable remainder including pending reservations. Negative available or held balances are rejected.
8. Booking/challenge/create fulfillment is exactly once, with current authorization, expiry/capacity/eligibility checks. External reference is accepted only internally with verified receipt linkage.
9. Old attempts clear/expire shared pointers only if they still own them. Attempt expiry cannot cancel a newer successful booking attempt.
10. Provider success, verification, wallet credit, hold, booking confirmation, service delivery, capture, zone earnings, provider bank settlement, withdrawal and refund completion are separate facts.
11. Financial evidence is immutable/audited and historical provider identity preserved. Corrections use linked compensating operations, not deletion or fabricated success.
12. Administrative visibility does not grant unrestricted financial write authority. Every privileged intervention has role, evidence, reason, result and audit.

### Atomic application and recovery

Stage A records authenticated verification evidence and an immutable receipt in a mutation. Stage B applies that receipt in a transactional mutation: check receipt unapplied, operation identity and current domain eligibility; credit wallet and perform eligible hold/create/debit; mark applied and record outcome. Expected domain unavailability is an explicit outcome with wallet credit only. Unexpected system errors roll back financial application; verified evidence remains for bounded recovery. Do not catch arbitrary failures after partial writes and label them successful. Verify actual nested-mutation rollback semantics with behavioral tests rather than relying on comments.

Notifications are scheduled/deduplicated from committed events. Notification delivery failure cannot cause another credit. No provider I/O inside the financial mutation.

| Edge | Behavior |
| --- | --- |
| Success after booking cancellation/expiry | Credit verified funds once; do not revive booking automatically |
| Resource or lineup changed | Revalidate; preserve money as wallet credit if purpose cannot complete |
| Same callback repeated | Deduplicate/audit without another financial application |
| Separate second real payment | Separate receipt/credit or approved correction liability, no repeated fulfillment |
| Out-of-order failure after paid | Preserve paid receipt; require authenticated adjustment event |
| Wrong amount/currency/reference | Quarantine before irreversible application |
| App terminated | Server receipt/application/jobs continue; owner recovers intent on reopen |
| Chargeback after allocation | Evidence-linked discrepancy/recovery case; no automatic negative balance/zone clawback |
| Refund request response lost | Unknown/pending; inquiry/provider operations before resubmission |

## 5. Incremental database design

Do not eagerly create every proposed table. Existing `paymentTransactions` remains the provider-attempt table. Existing `walletTransactions` stays the internal ledger; balances and hold semantics remain current. New tables are justified by distinct lifecycle/retention/read requirements.

| Table / change | First milestone | Minimum responsibility |
| --- | --- | --- |
| Existing wallet/index hardening | 01 | Bound operation identity/authorization; no speculative provider tables |
| `paymentIntents` | 02 | Owner, typed purpose/domain relationship, immutable quote/version, currency, request identity, active attempt and timestamps |
| `paymentReceipts` | 02 | Environment/provider receipt identity, independently verified financial facts/evidence link, once-only application/outcome |
| `paymentEvents` | 02 | Minimal sanitized callback/verification/application audit; append rows rather than unbounded arrays |
| Optional `paymentTransactions` fields | 02, expanded 04/05 | Intent link, provider/environment/method, amount minor units, verification/application/fulfillment and reconciliation state |
| Domain purpose structures | 05 | Booking/create/challenge/walk-in data added when that journey is actually integrated |
| `paymentRefunds` | 06 | Original receipt, approved/requested amount, reserved remainder, submission/confirmation/evidence, actor/reason |
| `providerSettlements` | 06 | Batch/statement, currency, expected/reported/bank-confirmed totals, source evidence |
| `providerSettlementLines` | 06 | Receipt/refund/fee/tax/adjustment matching and discrepancy; no assumed provider API |

All additions to populated tables start optional. Widen provider validation to retain `easypaisa` and add `payfast`. Legacy kinds (`booking_intent`, `wallet_topup`) and statuses remain valid; new purpose records disambiguate historical metadata. Native attempts must not require fake `checkoutToken`, `checkoutUrl` or `appReturnUrl`; make hosted-only requirements conditional/optional compatibly. Missing fields mean legacy/unknown, not verified.

Indexes: actor + idempotency key; intent owner + created time; purpose + domain identity; provider + environment + Basket ID; provider + environment + provider receipt ID; status + next due time; receipt + refund state; settlement line matching key. Include merchant configuration scope where the approved provider uniqueness domain requires it. Every read path has an appropriate index and bounded cursor/page. Do not use unbounded `.collect()` for growing data or silently truncated searches to establish financial correctness.

### Money

New provider comparisons use safe integer PKR minor units; explicit finite/positive/precision/safe-range guards. Preserve approved domain rounding before conversion. No universal float epsilon or `Math.ceil` replacement across historic formulas. Existing numeric ledger/balance records remain. Centralize checked conversion, audit incompatible precision, quarantine discrepancies and seek approval for actual financial correction. Full historic ledger/balance minor-unit conversion is deferred to separately approved migration. Never backfill provider evidence from local amount fields.

### Migration procedure

1. Expand validators/indexes and deploy dual-format readers with provider disabled.
2. Add bounded resumable migration definitions; no destructive import/reset.
3. Backfill only derivable identity/classification fields; record unknowns.
4. Compare counts, sums, references, balances, holds and domain links before/after.
5. Test old records with every new field absent and old clients calling legacy APIs.
6. Enable new writes only after gates; keep old readers/validators for deployed clients.
7. Tighten new-format constraints separately; historical contraction never deletes records.

Rollback leaves expanded schema/records intact and disables new initiation. Code rollback must understand rows already written; never restore an old schema that rejects them. Financial recovery uses audited adjustments.

## 6. Configuration and credentials

Server-only internal proposals: `PAYFAST_ENV`, `PAYFAST_ENABLED`, `PAYFAST_MERCHANT_ID`, `PAYFAST_SECURED_KEY`, `PAYFAST_API_BASE_URL`, `PAYFAST_CALLBACK_BASE_URL`, `PAYFAST_METHOD_CAPABILITIES`. Separate request-signing/webhook keys only when official contract requires them; do not assume merchant secured key is every signing key. Internal signing keys remain distinct.

Fail closed on unknown/missing environment, disabled provider, unsupported method or invalid endpoint. Allowlist approved HTTPS origin/path and redirects; no arbitrary client endpoint. Bind callbacks/receipts/keys to environment and merchant configuration version. Public capabilities expose availability, not credentials. Keep secrets out of `EXPO_PUBLIC`, bundles, DB projections, logs/errors, analytics, screenshots and fixtures. Rotation preserves needed verification for unresolved obligations without silently moving transactions to another merchant.

Migration QA is separate from historically live-enabled remediation QA: synthetic users/balances; no live Easypaisa or PayFast production credentials; mock default; sandbox-only egress policy; environment-bound callbacks; destructive production-target reset disabled; existing KYC/auth bypasses off unless individually documented test necessity. Never run configuration commands against production by assumption.

## 7. Refund, settlement and retention boundaries

Refund intent is not completion. Validate original receipt, confirmed refundable amount, pending reservations, prior wallet returns and spent/allocated funds. Automated API remains conditional; manual evidence-linked workflow uses existing admin authorization with proposed independent approval. Provider confirmation precedes gateway-refund completion. No blanket auto-deduct/clawback policy is approved.

Provider settlements are separate from merchant-capture metadata and venue-wallet earnings. Match actual statements/bank credits and fees/taxes, never infer split settlement or disbursement. Preserve current payout timing; assess liquidity gap before release. A new restriction needs founder approval.

Extend deletion preflight for new pending receipts/refunds/disputes. Retain historical provider identity, payments/ledger/audit and minimum contractual retention (at least two years for supplied Merchant terms), plus legal/dispute holds. Anonymization must preserve required restricted evidence and references; legal scope is unresolved. Production reset tooling must not erase financial history.

## 8. Exact baseline schema compatibility contract

The following is a source snapshot at `ed173e603ed6a9cca9a7a9b934411821bc78f589`, not a schema change or target implementation. It preserves the current status/kind/type enums, required hosted fields, optional payload/evidence/recovery fields and all relevant existing indexes. New writes/readers must accommodate existing rows exactly; proposed additions above are incremental. `walletTransactions` amounts are existing numeric PKR values; no record conversion has been executed. `paymentTransactions` has only Easypaisa as provider and only booking/top-up as kinds; create/challenge/walk-in purposes currently live in metadata.

### `walletTransactions` ? baseline `convex/schema.ts:490`

```typescript
  walletTransactions: defineTable({
    userId: v.id("users"),
    type: v.union(
      v.literal("deposit"),
      v.literal("withdrawal"),
      v.literal("booking_payment"),
      v.literal("refund"),
      v.literal("hold"),
      v.literal("hold_release"),
      v.literal("hold_capture")
    ),
    amount: v.number(),
    status: v.union(
      v.literal("pending"),
      v.literal("completed"),
      v.literal("failed")
    ),
    reference: v.optional(v.string()),
    metadata: v.optional(v.any()),
    createdAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_and_status", ["userId", "status"])
    .index("by_userId_and_createdAt", ["userId", "createdAt"])
    .index("by_userId_and_status_and_createdAt", ["userId", "status", "createdAt"])
    .index("by_type", ["type"])
    .index("by_type_and_status", ["type", "status"])
    .index("by_type_and_status_and_createdAt", ["type", "status", "createdAt"])
    .index("by_reference", ["reference"]),
```

### `paymentTransactions` ? baseline `convex/schema.ts:545`

```typescript
  paymentTransactions: defineTable({
    provider: v.union(v.literal("easypaisa")),
    kind: v.union(v.literal("booking_intent"), v.literal("wallet_topup")),
    status: v.union(
      v.literal("created"),
      v.literal("redirected"),
      v.literal("token_received"),
      v.literal("pending"),
      v.literal("paid"),
      v.literal("failed"),
      v.literal("expired"),
      v.literal("cancelled")
    ),
    userId: v.id("users"),
    bookingIntentId: v.optional(v.id("bookingIntents")),
    amount: v.number(),
    currency: v.string(),
    orderRefNum: v.string(),
    checkoutToken: v.string(),
    checkoutUrl: v.optional(v.string()),
    appReturnUrl: v.string(),
    providerStatus: v.optional(v.string()),
    providerDescription: v.optional(v.string()),
    paymentMethod: v.optional(v.string()),
    authToken: v.optional(v.string()),
    providerReference: v.optional(v.string()),
    providerPayload: v.optional(v.any()),
    callbackCount: v.optional(v.number()),
    lastCallbackAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
    processedAt: v.optional(v.number()),
    expiresAt: v.optional(v.number()),
    nextReconcileAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_and_status", ["userId", "status"])
    .index("by_userId_and_createdAt", ["userId", "createdAt"])
    .index("by_userId_and_status_and_createdAt", ["userId", "status", "createdAt"])
    .index("by_orderRefNum", ["orderRefNum"])
    .index("by_checkoutToken", ["checkoutToken"])
    .index("by_bookingIntentId", ["bookingIntentId"])
    .index("by_status", ["status"])
    .index("by_createdAt", ["createdAt"])
    .index("by_status_and_createdAt", ["status", "createdAt"])
    .index("by_provider_and_createdAt", ["provider", "createdAt"])
    .index("by_provider_and_status_and_createdAt", ["provider", "status", "createdAt"])
    .index("by_provider_and_status_and_nextReconcileAt", ["provider", "status", "nextReconcileAt"])
    .index("by_provider_and_kind_and_createdAt", ["provider", "kind", "createdAt"]),
```

### `bookingIntents` ? baseline `convex/schema.ts:856`

```typescript
  bookingIntents: defineTable({
    matchroomId: v.id("matchrooms"),
    createdByUid: v.id("users"),
    createdByUsername: v.optional(v.string()),
    side: v.union(v.literal("A"), v.literal("B")),
    selectedSlots: v.array(v.number()),
    selectedSlotIds: v.optional(v.array(v.string())),
    role: v.optional(v.string()),
    source: v.optional(
      v.union(
        v.literal("direct_join"),
        v.literal("captain_approved_join"),
        v.literal("captain_invite")
      )
    ),
    sourceNotificationId: v.optional(v.id("notifications")),
    status: v.union(
      v.literal("pending_approvals"),
      v.literal("approved"),
      v.literal("approved_pending_payment"),
      v.literal("confirmed"),
      v.literal("rejected"),
      v.literal("expired"),
      v.literal("cancelled")
    ),

    // Approvals
    captainApproval: v.optional(
      v.object({
        approved: v.boolean(),
        approvedAt: v.optional(v.number()),
      })
    ),
    zoneApproval: v.optional(
      v.object({
        approved: v.boolean(),
        approvedAt: v.optional(v.number()),
      })
    ),

    // Pricing
    pricing: v.optional(
      v.object({
        totalCost: v.number(),
        perPlayerCost: v.number(),
        currency: v.optional(v.string()),
      })
    ),

    // Game reference
    game: v.optional(v.string()),

    // Payment
    paymentStatus: v.union(v.literal("unpaid"), v.literal("paid")),
    heldStatus: v.optional(
      v.union(
        v.literal("none"),
        v.literal("held"),
        v.literal("captured"),
        v.literal("released"),
        v.literal("refunded")
      )
    ),
    heldReference: v.optional(v.string()),
    heldAmount: v.optional(v.number()),
    heldCreatedAt: v.optional(v.number()),
    heldCapturedAt: v.optional(v.number()),
    heldReleasedAt: v.optional(v.number()),
    captureScheduledAt: v.optional(v.number()),
    captureScheduledFnId: v.optional(v.string()),
    expiresAt: v.optional(v.number()),
    activePaymentTransactionId: v.optional(v.id("paymentTransactions")),
    activePaymentOrderRefNum: v.optional(v.string()),
    activePaymentExpiresAt: v.optional(v.number()),

    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_matchroomId", ["matchroomId"])
    .index("by_createdByUid", ["createdByUid"])
    .index("by_createdByUid_matchroomId", ["createdByUid", "matchroomId"])
    .index("by_createdByUid_status_updatedAt", ["createdByUid", "status", "updatedAt"])
    .index("by_status", ["status"])
    .index("by_sourceNotificationId", ["sourceNotificationId"]),
```
