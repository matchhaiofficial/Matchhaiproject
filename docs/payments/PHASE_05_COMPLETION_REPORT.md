# Phase 05 — M05 residual implementation review

**Date:** 2026-11-27 (Asia/Karachi)
**Workspace:** `D:\matchhai_payfast`
**Branch:** `feature/payfast-gateway-migration`
**Starting HEAD:** `ca7c2c5243861cd68ef395819b31e6b4fe8d4abb`
**Remote HEAD at start:** `db036d6be3769a0367901f7ce28b7a13df24d908`
**Ahead at start:** 45 commits

## Result

The existing source already implements the provider-independent wallet and domain journeys needed for M05. The remaining payment-provider bridge is not independently actionable: domain finalizers still require legacy Easypaisa funding evidence, while the shared payment-intent/receipt service supports only a synthetic wallet top-up. A domain receipt bridge needs server-derived purchase purposes and fulfillment semantics, and cannot use synthetic evidence to satisfy M01/M02 or provider acceptance. No application source gap could be safely implemented without crossing those gates or inventing behavior. No source file was changed.

This phase rechecked existing behavior. It did not complete M05 acceptance. PAY-010, PAY-011, PAY-015 and M05 remain `IN_PROGRESS`; provider, manual and full financial acceptance remain open. No PayFast transport/method was activated.

## Bounded residual task queue

| Category / PAY task | Present functionality | Exact remaining work | Dependencies and source paths | Proceed now / verification / deliverable |
| --- | --- | --- | --- | --- |
| A — PAY-010 | Wallet seat booking uses server-stored booking intent pricing, actor ownership, expiry/capacity/conflict rechecks, a held wallet balance and lifecycle capture/release. Paid host-create validates and persists server pricing, binds retries, and charges once. | Replace legacy provider funding finalizers with typed receipt-to-domain fulfillment; verify purchase-purpose identity, late/cancelled receipt handling and wallet-credit-only fallback. | `convex/matchrooms.ts` (`create`, `chargeCreatedMatchroom`, `payMatchroomSeatIntent`, `finalizePaidCreateFromProvider`, `confirmPaidMatchroomSeatIntentFromProvider`, hold lifecycle); `convex/paymentModel.ts`; `convex/payments.ts`; `app/matchrooms/book/pay/[intentId].tsx`; `app/matchrooms/create/index.tsx`. Requires M01/M02 receipt acceptance; actual provider acceptance also requires M04. | No new source edit is safe now. Focused current tests passed; BOOK-* and manual end-to-end acceptance remain. Deliverable this phase: evidence and retest steps only. |
| A — PAY-011: team side | Captain-only wallet payments, Team A/Team B ordering, lineup checks, holds, release/capture and existing cancellation/refund compatibility are present. Provider-held team funds are checked against stored legacy funding purpose and current KYC. | Typed neutral team-side receipt/purpose integration and full lifecycle acceptance. | `convex/teamChallenges.ts` (`payTeamChallengeSideFromWallet`, hold/release/capture, `holdSideFromProvider`, venue and challenge transitions); team challenge app screens/services. Requires M01/M02 receipt gates; M04 for actual provider methods. | No new source edit is safe now. Sixteen focused team funding tests passed; full CHAL-* and manual acceptance remain. |
| A — PAY-011: walk-in | Zone ownership, branch/resource checks, server-side validation, supported `venue_pay`/`guest_pay`/`matchhai_pay` classes, idempotency and wallet debit exist. Public provider references are refused; the internal legacy finalizer checks stored funding purpose. | Typed neutral receipt integration; full authorization, classification and repeat/availability acceptance. | `convex/zoneAdminBooking.ts` (`createWalkInMatchroomFromValidatedArgs`, `createWalkInMatchroom`, `finalizePaidWalkInCreateFromProvider`); `convex/matchrooms.ts`; Zone Admin walk-in screens/services. Requires M01/M02 receipt gates; M04 for actual provider methods. | No new source edit is safe now. Seven walk-in boundary tests passed; WALK-002/003 and manual acceptance remain. |
| A — PAY-015 | Venue earnings, existing commission/pilot rates, 24-hour clearing eligibility, pending liability visibility, branch-aware history, withdrawal reservation and administrative approval/rejection are present. Admin approval remains an internal decision and is not bank-transfer evidence. | Finish settlement/transfer evidence views and complete SET/WD/regression acceptance without changing payout policy. | `convex/matchrooms.ts` (earning/clearing), `convex/zoneWallet.ts`, `convex/zoneWithdrawals.ts`, `convex/wallet.ts`, `convex/admin.ts`, Zone Admin wallet and admin withdrawal screens. Provider settlement evidence requires M04 contracts; operational matching is M06. | Existing compatibility code is independent and present. Focused zone/withdrawal tests passed; full SET/WD and manual acceptance remain. |
| B — Synthetic-only and ordinary preparation | `convex/payments.ts` has a gated synthetic lifecycle for wallet top-up only; its receipt application credits the wallet and exposes explicit synthetic status/history. Existing domain wallet flows are not selected by client success. | There is no approved domain-purchase mock contract describing typed purpose, authoritative quote and fulfillment presentation. Adding one would be a new domain integration, not a safe wiring-only change. | `convex/paymentModel.ts`, `convex/payments.ts`, `convex/schema.ts`, existing `convex-test/*FundingBoundary.test.ts`. Synthetic isolation requires the existing test/dev deployment and environment gates. | Keep existing simulator isolated and unchanged. Ordinary focused checks and practical manual steps are provided below. Do not show mock wallet credit as PayFast or as a completed domain purchase. |
| C — Provider-dependent | Legacy Easypaisa finalizers remain present for historical/current compatibility. No PayFast adapter is active. | Implement per-method native receipt creation, verification, inquiry, failure/replay/recovery and fulfillment only from complete official contracts and entitlements. | `docs/payments/04_PROVIDER_CONTRACTS.md`; payment adapter/receipt boundaries in `convex/payments.ts`; M04 method/native paths. | Blocked by complete method-specific API/verification contracts, account entitlements, approved sandbox scenarios and M01/M02 receipt acceptance. No provider behavior was added. |
| D — Mandatory security/financial acceptance | Existing M01 guards and M02 synthetic core are preserved. | Close the unresolved legacy callback ordering/acknowledgment issue and verify production-safe receipt/financial authority before dependent actual-money integration. | PAY-005/PAY-018 legacy callback boundary; PAY-008 provider ingress/receipt verification; PAY-009 complete mock acceptance. | Blocked until the required authoritative compatibility evidence and acceptance are available. Do not modify legacy callback behavior or claim M01/M02 complete. |

### Existing implementation by task

- **PAY-010:** Wallet seat holds and the host-create server-price/debit/retry path already exist. Hold capture/release, expiry, cancellation and historical provider finalizers are implemented. The missing piece is neutral verified-receipt binding, not a new booking engine.
- **PAY-011:** Team-side wallet holds and lifecycle plus walk-in ownership/resource/funding safeguards already exist. Team and walk-in legacy provider funding still depends on stored Easypaisa-specific payment evidence.
- **PAY-015:** Zone earnings, pilot/commission rules, clearing visibility, branch attribution, withdrawal reservation and admin decision workflows already exist. Settlement with a bank and venue payout are separate evidence and remain unimplemented/gated.

## Verification performed

At the starting HEAD:

- `npm run typecheck` — passed, exit code 0.
- `npm run test:convex -- --run convex-test/matchroomFundingBoundary.test.ts convex-test/teamFundingBoundary.test.ts convex-test/walkInFundingBoundary.test.ts convex-test/zoneWalletSettlement.test.ts convex-test/zoneWalletMoneyBoundary.test.ts convex-test/zoneWalletHistoryBoundary.test.ts convex-test/zonePendingPayoutVisibility.test.ts convex-test/withdrawalBoundary.test.ts convex-test/withdrawalDecisionBoundary.test.ts` — passed, 9 files / 154 tests.

These are local synthetic/integration regression results at `ca7c2c5243861cd68ef395819b31e6b4fe8d4abb`. They do not verify PayFast or real-money behavior. No test inventory row was upgraded on the basis of this focused rerun. Full Jest/Convex suites, device, manual app, provider, deployed compatibility and usage acceptance were not run in this phase.

## Founder manual acceptance instructions

Use only an available non-production app/client and synthetic accounts with seeded wallet values. Do not use a provider checkout or real payment method. Record app build/environment and account roles, and compare wallet balance, hold ledger, domain state and history after every action.

1. **Seat booking:** book a paid seat from wallet; retry the same action; verify one hold and one participant. Attempt the last seat with two synthetic users; verify one wins. Exercise expiry/cancellation and confirm funds release once without restoring a cancelled booking.
2. **Host create:** create a paid room from wallet; retry with the same request identity and verify one room/charge. Change the venue quote or capacity before a fresh create and verify the server revalidates current pricing and availability.
3. **Team challenge:** test Team A payment, Team B acceptance/payment ordering, captain-only authorization, lineup membership, venue change/counter-offer and cancel/reject. Verify each hold, capture or release occurs once and the existing refund history stays intact.
4. **Walk-in:** try an unauthorized zone/branch and forged source reference and confirm rejection without a financial write. Exercise valid free, venue-pay, guest-pay and wallet-funded cases with an available resource; confirm the stored amount and charge match server rules.
5. **Zone finance:** compare normal and active-pilot earnings using existing fixture policy; inspect pending clearing and branch-filtered history. Request a withdrawal and confirm funds are reserved once. Test admin reject and approve/retry: rejection returns the reserve once; approval is only an internal decision, not evidence of a bank transfer.

Do not enter actual PayFast/Easypaisa provider flows during this acceptance. Native-device acceptance and any provider/UAT scenarios remain separately gated.

## Remaining gates and status

| Task | Implementation already present | New implementation this phase | Pending acceptance / blocker | Status |
| --- | --- | --- | --- | --- |
| PAY-010 | Wallet seat and paid host-create engine; legacy provider finalizers | None | BOOK/financial manual acceptance; neutral verified-receipt bridge; M01/M02 and provider M04 evidence | IN_PROGRESS |
| PAY-011 | Captain-side funding/lifecycle and authorized walk-in flows | None | CHAL/WALK full and manual acceptance; neutral receipt bridge; M01/M02 and provider M04 evidence | IN_PROGRESS |
| PAY-015 | Earnings, clearing, branch, withdrawal and admin decisions | None | Full SET/WD/REG acceptance; provider settlement evidence and M06 operational views; manual role checks | IN_PROGRESS |
| M05 | Source review and focused regression evidence only | No application source changes | Founder manual acceptance and the specific dependencies above | IN_PROGRESS; verified acceptance NOT VERIFIED |

M01 remains open for legacy callback compatibility and security acceptance. M02 remains open for actual provider receipt acceptance, configured-environment compatibility and deployed evidence. M03 native/manual acceptance remains open. M04 remains blocked by missing complete method contracts and entitlements. This phase made no provider/connected-environment changes, native build, migration, deployment, destructive operation, policy change or push.

## Git and changed files

No application files changed. Documentation updates: `CURRENT_STATE.md`, `06_MILESTONE_TRACKER.md`, `07_TEST_INVENTORY.md`, `08_DECISION_LOG.md`, `12_IMPLEMENTATION_HANDOVER.md`, `CHANGELOG.md`, and this report. Existing untracked `docs/payfast-documentation/` and `docs/payments.zip` were preserved and excluded.

Starting HEAD and remote/ahead count are recorded above. Ending HEAD and ahead count are determined by the actual local documentation commit; no push was performed. Continue with founder manual acceptance of the existing non-provider flows. Do not automatically begin M06 or provider implementation.
