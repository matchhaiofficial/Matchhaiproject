# TASK-10 continuation delivery report Ã¢â‚¬â€ 15 December 2026

**Acceptance: PARTIAL / NOT COMPLETE.** Source work, the development deployment, and the standalone QA APK are being delivered. Production payment readiness and live fixture application remain blocked. The original acceptance register remains **13 VERIFIED / 64 BLOCKED / 135 NOT_STARTED**; no genuine production evidence was added.

## 16 December 2026 continuation

- Production isolation audit was read-only. `graceful-ant-859` returned no database tables, no environment variables, and no app components at the expected `betterAuth` and `migrations` paths. No production code, data, environment, provider account, or payment was changed. This is evidence about the Convex deployment surface only; it is not a production activation approval.
- The production-pilot reservation guard is implemented in `convex/payfastPilot.ts`: allowlisted account/venue IDs, new zero-balance payer checks, five-attempt / PKR 500 cumulative durable budget, PKR 100 per-attempt cap, idempotent request keys, fail-closed initiation gates, and callback-state recording that survives the initiation kill switch. It is an internal component only: no production checkout caller, durable production IPN ingest, receipt/ledger application, booking fulfillment, or Merchant Portal reconciliation UI is wired to it. Production remains NOT READY.
- PayFast contact confirmation is recorded as: no Status API will be provided; IPN and Merchant Portal are the available operational path. Transaction inquiry is removed as a prerequisite. IPN verification still cannot establish amount/currency/transaction identity from the common hash alone, so unresolved callbacks require review and Merchant Portal reconciliation.
- The revised backend source deployed only to `dev:hip-newt-300`; post-deploy direct Easypaisa capability remains unavailable and PayFast remains unconfigured. No provider request or financial write occurred.
- Development fixture audit found two demo zones, three fixture-owned resources, and six fixture-owned players, of which only one currently has `playsCs2=true`. Existing inventory, branch hours, and player eligibility do not meet the requested fixture. The seed is not applied and no identity or financial state was changed. The seed gate lacks `DEMO_SEED_KEY`; Dashboard-only steps and the exact mutation contract are in the Founder testing guide.
- Latest verification: TypeScript passed; PayFast hosted-token unit tests passed 48/48; production pilot Convex tests passed 5/5; focused payment/resource regressions passed 140/140; each of the four previously timing-out tests passed separately with a 20-second timeout. ADB reports no connected devices, so the existing final APK remains uninstalled/unlaunched and its screenshot archive is prior-build evidence only.
- No genuine production charge, refund, settlement, or bank receipt was performed. **TASK-10 remains PARTIALLY COMPLETE.**

## Implemented and deployed

- Server-side direct Easypaisa `startCheckout` now rejects unconditionally. The player wallet no longer renders the Easypaisa amount controls or phone-confirmation dialog, and its UI no longer calls direct initiation. Legacy status recovery, callback handling, transaction history, receipts, reconciliation, and admin projections remain for historical liabilities.
- Wallet top-up is labeled as PayFast Hosted Checkout and explicitly disabled in the development QA build. Booking and Team Challenge use the PayFast hosted checkout components under their gated flow. The QA release build keeps PayFast checkout and KYC/phone bypass flags off.
- Expanded the permanent development fixture source for two synthetic venues: Zone Admin 01 has 15 Regular PCs, 12 Premium PCs, 6 PS5 stations; Zone Admin 02 has 20 Regular PCs, 15 Premium PCs, 8 PS5 stations. Rates are PKR 3/hour Regular PC and PS5 1v1, PKR 5/hour Premium PC and PS5 2v2. Hours are 12:00Ã¢â‚¬â€œ23:30 Asia/Karachi, seven days a week. Each venue has one designated Regular PC maintenance station. Existing held/booked resources are preserved; the seed refuses to deactivate any referenced surplus resource.
- The guarded fixture seed now grants `playsCs2=true` only to its six seed-owned synthetic player profiles. It does not fabricate KYC, phone, Steam, or FACEIT verification and does not change wallets, ledger rows, or memberships.
- The reviewed Convex source deployed to **`dev:hip-newt-300`** in project `ovais-mukati/matchhai-1fde0`; CLI reported Ã¢â‚¬Å“Convex functions ready.Ã¢â‚¬Â The production deployment and legacy staging were not modified.
- Post-deployment read-only capability query on `hip-newt-300` returned `available=false`, `environment=unconfigured`, and `hostedFallbackEnabled=false`; direct Easypaisa is retired and PayFast is not enabled there. No provider request or financial write occurred.

## Fixture and identity state

The fixture changes above are **source configuration**, not an assertion about live database rows. The seed was not run. The supported secure Convex environment write (`npx convex env set --from-file`) had previously been rejected by execution policy; no alternate route was attempted. No new temporary seed key was provisioned, no seed gate was enabled, and there is no new protected credential handover. Existing dev venue inventory and player CS2 eligibility therefore remain unverified and unchanged by this continuation. The earlier captain roster attempt remains blocked by actual player eligibility; no eligibility bypass or synthetic verification was added.

No dedicated genuine-payment identity was created. The proposed isolated pilot identities must be genuine, Founder-authorized, zero-balance accounts with no synthetic financial history and cannot be provisioned before the production pilot boundary and identity controls are approved.

## Verification

- TypeScript: passed after the final source changes.
- Focused Jest after the wallet retirement change: 2 suites / 12 tests passed, including the wallet no-initiation state and Easypaisa retirement. The complete Jest suite passed earlier in this continuation: 118 suites, 714 passed, 43 existing TODO; only the wallet screen was changed afterward and its focused regression passed.
- Focused Convex/Vitest payment/resource regression: 8 files / 261 tests passed.
- Full Convex/Vitest: 61 files passed, 937 tests passed, 4 existing 5-second timeouts (matchroom host deletion, owned payment status, payment simulation initiation, withdrawal KYC boundary). The task-focused eight-file run passed after that timeout-limited full run.
- Android: universal standalone release build, package `com.ovaisto.matchhai.qa`, version `1.0.1`, signed with the existing QA signing certificate (same SHA-256 signer as candidate-v10). Final artifact SHA-256 and signer are recorded in the release notes and manifest. The final build has not been installed or launched: ADB found no attached/discoverable device. The screenshot library is unchanged; this APK has no physical smoke evidence yet.

## Production deployment and credential status

The permanent project has an existing production deployment, **`prod:graceful-ant-859`**. A names-only environment read showed no configured variables. The deploymentÃ¢â‚¬â„¢s database content was not audited, so customer-data isolation is unverified; do not use it for a pilot until an owner-approved read-only audit proves it contains no customer records, production identities, or financial ledger. `hip-newt-300` remains development-only. No new project or deployment was created.

The sanitized onboarding documentation records PayFast production MID **795495**. It does not prove current merchant activation, hosted-checkout entitlement, or enabled payment methods. The production secured key and verified production endpoint values are unavailable. Standard IPN validation does not authenticate amount, currency, or transaction ID; unresolved evidence remains review-only.

The exact proposed settings, concrete PKR 100 per-transaction limit, PKR 500 cumulative test budget, five-attempt cap, account/venue allowlists, authentication boundary, callback destinations, kill switch, rollback, withdrawal restriction, and variable-by-variable checklist are in [the pilot configuration proposal](TASK-10_PILOT_CONFIG_PROPOSAL_2026-12-15.md). That proposal is not activated configuration.

## Remaining blockers and Founder-controlled steps

- Production merchant activation and methods, exact live token/Hosted Checkout destinations, callback delivery/ack/retry rules, authoritative amount/currency/transaction binding, refund behavior, settlement evidence, and account-specific entitlement need written provider confirmation.
- The supported secret write is blocked by execution policy; the authorized owner must arrange the approved secret-manager action. Do not send merchant secrets or seed keys in ordinary chat.
- Confirm whether `graceful-ant-859` is customer-free before considering it for a pilot. Approve or reject the exact proposed production deployment and controls before any production deployment/configuration mutation.
- Implement and test production intent/attempt preparation, allowlists, transaction/cumulative caps, durable callback persistence and recovery, amount/currency verification, receipt application, booking and Team Challenge fulfillment, reconciliation, refund accounting, and callback-safe kill switch before enabling production gates.
- Provision the approved real test identities and venue only after isolation and identity requirements are approved. Do not use synthetic wallet balances or enable withdrawals/payouts.
- Apply the development fixture only after the supported secure seed gate is authorized; then verify actual inventory, pricing, branch hours, player eligibility, and captain roster behavior against live dev rows.
- Install and launch the final QA APK on the Galaxy A32 when it is again reachable through ADB; inspect the disabled wallet state without entering credentials, initiating payment, or mutating business data, then add a screenshot and refresh the library/archive.

No genuine production charge, refund, settlement, or bank receipt was performed. This APK is a standalone development QA build, not a genuine-payment pilot build or public production release. **TASK-10 remains open.**

## Source-only follow-up â€” 16 December 2026

- Removed direct Easypaisa payment controls and initiation from booking review and Team Challenge funding; Matchroom creation's payment choice is now wallet-only. Shared PayFast panels remain available only behind the existing development checkout gates. Direct Easypaisa `startCheckout` remains an unconditional backend rejection. Hosted Checkout landing, token, and finalize HTTP handlers now return 410; the legacy IPN receiver and historical recovery/reconciliation remain available for existing records.
- Legacy provider errors no longer instruct users to retry direct Easypaisa. Bank payout instrument labels and historical Easypaisa records are retained.
- Verification after these source edits: TypeScript passed; Latest focused re-run: 4 Jest suites / 58 tests passed; 5 Convex/Vitest files / 76 tests passed. An earlier 70-test Jest run included the IPN-verifier suite. These automated results are not current-build visual, device, or provider evidence.
- The production Pilot guard is still not wired to production intent/token/checkout/IPN receipt application/fulfillment/reconciliation. Production remains not ready. No production write, provider call, live charge, refund, or genuine transaction occurred.
- The development fixture seed was not run. Existing dashboard procedure and JSON contract are in `FOUNDER_ACCEPTANCE_TESTING_GUIDE.md`; `DEMO_SEED_KEY` must be configured and removed through the approved Dashboard action. No database reset or financial fixture was performed.
- The source follow-up is deployed to Development `hip-newt-300`. Expo SDK 54 Metro is running in LAN/dev-client mode at `exp+matchhai://expo-development-client/?url=http%3A%2F%2F192.168.1.25%3A8081`; `/status` returned `packager-status:running` over Wi-Fi and the Android app entry compiled (5,235 modules). No handset was available for current-build screen verification or screenshot capture. Original acceptance counts remain 13 VERIFIED / 64 BLOCKED / 135 NOT_STARTED.- Final source verification after all code edits: `npm run typecheck` passed; 4 focused Jest suites / 58 tests and 5 focused Convex/Vitest files / 76 tests passed. The directly related server capability query on `hip-newt-300` reports `available=false`, `environment=unconfigured`, `hostedFallbackEnabled=false`, with direct Easypaisa retired. The existing debug APK at `android/app/build/outputs/apk/debug/app-debug.apk` contains Expo DevLauncher; no device is attached, so installation/signature coexistence and screen acceptance could not be verified. No APK was created.
## 16 December 2026 â€” production callback implementation continuation

### Implemented

- Added a production branch to the existing PayFast IPN endpoint and widened `payfastIpnInbox.environment` to retain production evidence. Production rows store the merchant identity, pilot attempt link, request/transaction fingerprint, hash binding type, normalized review issues, and bounded delivery/conflict counts.
- Production callback authorization is independent from new payment initiation. It requires production environment labels and exact permanent production cloud/site origins, production MID `795495`, a valid server-only secured key different from the sandbox key, and `PAYFAST_PRODUCTION_IPN_ENABLED=1`.
- The HTTPS handler implements the current v1.2 form POST, verifies the matching header/body request ID and validation hashes, returns HTTP 200 only after durable ingest, and routes through the existing production site endpoint. Exact retries are idempotent; mismatched replays and reused transaction IDs across baskets move evidence and linked pilot attempts to review.
- Production success callbacks remain review-only. The common hash does not authenticate amount, currency, or transaction ID. No production receipt, wallet ledger entry, booking/challenge fulfillment, settlement, or payment status `paid` is created by production IPN. Matching authenticated failure/pending evidence can update the bounded pilot attempt state without financial application.
- Direct Easypaisa initiation remains removed from wallet, booking and Team Challenge flows; the backend direct initiation endpoint remains retired. Historical Easypaisa callbacks, receipts, status recovery and reconciliation are preserved.

### Verification and deployment state

- Convex/Vitest: `payfastProductionIpn`, `payfastPilot`, and `payfastIpn` passed 48/48 after the type corrections. Jest hosted-token, IPN verifier and checkout-configuration suites passed 73/73. The provider regression vector BAS-01 is present in the verifier suite.
- Full TypeScript validation (`npm run typecheck`) passed after the last metadata assertion. No production provider call or real-money action occurred.
- No development or production deployment, provider request, Expo handoff, device check or screenshot is claimed in this continuation. Production `graceful-ant-859` was read by names-only environment listing and has no configured environment variables; no production mutation was made. The working tree already contains extensive pre-existing changes, which were preserved.
- Acceptance inventory remains 13 VERIFIED / 64 BLOCKED / 135 NOT_STARTED. The local callback implementation does not satisfy provider-backed acceptance, production financial application, end-to-end booking/challenge fulfillment, or production release authorization.

### Remaining lifecycle work

- The pilot reservation table is still not connected to a production payment intent/attempt creator, provider token action, hosted launch-grant route, verified receipt/application flow, booking/challenge fulfillment, or an end-to-end administrative reconciliation and settlement UI.
- A successful production callback requires independently adequate amount/currency/transaction binding or a reviewed Merchant Portal evidence workflow before a receipt and financial application can be authorized. No Status API is expected or required.
- Current Expo/Metro and device runtime were not exercised. Connect the Expo QA development client only to the existing `hip-newt-300` development backend; do not use production URLs or production payment configuration in QA. The environment-file URLs resolve to `hip-newt-300`; ADB reports no connected devices. From the repository root, use the existing Metro QR/tunnel or start `npx expo start --dev-client --tunnel` if Metro is unavailable, then verify the development URL before testing. No runtime return/status flow or screenshot is claimed.

### Production activation checklist

1. Confirm the production deployment and customer-data isolation with an owner-approved read-only audit; configure a dedicated production auth secret and exact trusted origins using the protected secret workflow.
2. Obtain PayFast confirmation of active MID 795495, enabled merchant methods, callback delivery/ack/retry behavior, and authoritative amount/currency/transaction evidence for each instrument. Do not rely on a Status API.
3. Complete production intent/attempt creation, token request and browser handoff, launch-grant redemption, callback recovery, admin evidence review, receipt application, wallet and domain fulfillment, reconciliation, refund accounting and settlement evidence; keep uncertain callbacks on review.
4. Provision one genuine eligible payer and one isolated test venue; bind stable account/venue IDs in explicit allowlists and verify no synthetic or historical financial state.
5. Independently review and approve the exact production deployment, endpoint/secret configuration, callback route, pilot purposes, account/resource allowlists, initiation gates, limits (5 submissions, PKR 100 each, PKR 500 cumulative), no-retry rule, withdrawal/payout disablement and bounded live-testing window.
6. Keep new initiation disabled until the separately approved window. During that window only, enable required gates; then stop initiation and reconcile all in-flight callbacks, receipts, ledger entries, refunds and settlement evidence. Never delete or rewrite history.

### Consolidated Founder actions

1. Arrange the protected production secret-manager workflow and confirm the canonical production app/site origins.
2. Obtain written PayFast confirmation of active production entitlement/methods and instrument-specific verification/reconciliation evidence; separately authorize a bounded live-testing window only after end-to-end engineering and deployment review.
3. Approve and provision isolated genuine pilot identities/resource IDs after production data-isolation verification.
4. When available, reconnect the Galaxy A32 or partner Expo development client and provide a safe window for device return/handoff checks; no credential submission or charge is part of that smoke check.

No genuine charges, refunds, settlement transfers, withdrawals or payouts were performed. **TASK-10 remains PARTIALLY COMPLETE â€” SPECIFIC REMAINING BLOCKERS.**

## 16 December 2026 — production lifecycle continuation

This section supersedes the earlier 16 December notes above where they described production intent, token, handoff, or reconciliation wiring as absent. This continuation did not activate production or perform a provider request.

### Implemented in source

- Production booking preparation now derives an immutable PKR quote from the approved booking, creates a production intent and attempt, and reserves the bounded pilot slot in the same mutation. It requires owner authentication, KYC, allowlisted payer and venue IDs, a dedicated zero-balance payer, exact merchant `795495`, and all initiation gates.
- Production token acquisition uses the confirmed fixed endpoint, server-only credentials, no automatic retry after uncertain submission, and a one-time first-party browser grant. Production checkout form fields stay server generated. The production UI path is opt-in and remains off by default.
- Production IPN correlates to the production basket, quote, attempt, and pilot reservation; duplicate or conflicting callbacks remain review evidence. A successful callback never creates a receipt by itself.
- Super-admin Merchant Portal reconciliation now requires an authenticated reviewer, exact MID/basket/transaction/callback/quote amount/currency matches, a current evidence reference, and the linked pilot reservation. It records immutable review and audit rows, creates one verified receipt, marks the attempt and pilot outcome paid, and schedules the existing financial application path.
- Production wallet receipts use the existing exactly-once ledger helper. Booking and Team Challenge receipt application reuse the existing domain finalizers. Owner status now exposes production attempts and review/application provenance. Production initiation and callback processing use separate gates so callbacks can still be handled after initiation is stopped.
- Confirmed production token and hosted checkout endpoint defaults were added with strict URL validation. Tests were corrected to the documented production MID and endpoint. Production flags and credentials remain unset in development configuration.
- The permanent development seed resource allocator now tracks each newly inserted resource, preventing later inventory entries from overwriting an earlier inserted resource. Its protected local test verifies two venues, 35 Regular PCs, 27 Premium PCs, 14 PS5 stations, target pricing/hours, six CS2-eligible fixtures, and booking/matchroom/challenge records without wallet history.

### Verification

- The production wallet reconciliation test verifies rejected transaction/amount mismatches, rejects an unauthenticated reviewer, creates a single Portal-reviewed receipt, applies one wallet ledger credit, and confirms a replay cannot duplicate it.
- Production booking preparation, budget reservation, mocked token request, token secrecy, one-time browser grant consumption, production IPN evidence, and the disabled-by-default initiation state are covered in focused tests. Existing domain receipt tests separately cover booking and Team Challenge sandbox finalizers.
- Focused Convex/Vitest regressions: 9 files / 139 tests passed with a 20-second timeout, including production IPN, reconciliation, booking preparation/token/browser handoff, domain application, pilot budget, payment simulation, protected fixture seed, and Easypaisa recovery.
- Focused PayFast Jest regressions: 4 suites / 102 tests passed. `npm run typecheck` and `git diff --check` passed after the final edits; Git emitted only existing LF-to-CRLF normalization warnings.
- The integrated production booking test was completed later in this continuation; it verifies quote, reservation, token/browser handoff, IPN, Portal review, receipt application, direct booking hold/confirmation, and replay idempotency. It is synthetic. Cancellation/expiry/unavailable and recovery outcomes are supported by adjacent regressions, not the same integrated scenario.
- No APK was built. No real token request, charge, refund, payout, or settlement transfer occurred. Development fixture execution was not attempted because the protected seed gate is disabled; no database reset or financial-history change was made.

### Delivery and remaining engineering

- **Development deployment incident:** I ran `npx convex codegen --typecheck enable` under the mistaken assumption it was local-only. Inspection of the installed CLI shows `codegen` calls `startComponentsPushAndCodegen`, which reaches `startPush` and the `/api/deploy2/start_push` endpoint. The command printed “Uploading functions to Convex,” so it likely pushed the then-current Convex functions/schema to Development `hip-newt-300`. I did not independently retrieve the exact deployed source snapshot; because this was a mixed working tree, unrelated QA backend edits may have been included. No production target was selected, and this work did not mutate database records or enable seed/production gates. I stopped further pushes; do not treat the deployment as a reviewed candidate or attempt a rollback from this tree.
- The current checkout still contains extensive unrelated application-QA edits, including edits inside shared Convex modules required by this payment work. A path-only patch would therefore include unrelated backend changes, so there is no safely isolated, reviewed deployment bundle to push to `hip-newt-300` yet. The strict latest fixture allocator safeguard was added after the codegen invocation and was not part of that push. Build a clean, reviewed candidate before any further deployment action.
- A deployment-scope inventory is in [TASK-10_DEPLOYMENT_CANDIDATE_2026-12-16.md](TASK-10_DEPLOYMENT_CANDIDATE_2026-12-16.md). It records payment modules, shared-module overlap, transitive schema/API dependencies, and validation commands for producing a clean candidate. The inventory is not itself a deployable patch.
- Remaining engineering defects: add production wallet top-up initiation; add production Team Challenge initiation and its escrow acceptance coverage; complete production refund accounting and settlement evidence workflows; prepare and review a clean isolated deployment candidate, verify the current Development deployment contents, then deploy the candidate to `hip-newt-300`.
- Remaining genuine acceptance: verify production account isolation, merchant entitlement and payment methods, protected credentials/origins, Portal evidence practice, approved genuine payer/venue, and a separately authorized bounded live window. Keep all production initiation gates off until those reviews are complete.

### Consolidated Founder actions

1. Review the unintended Development codegen push and determine the appropriate reviewed superseding deployment; then use the established protected development-only procedure to enable the seed gate and apply the fixture without resetting data.
2. Arrange the protected production secret workflow and confirm canonical trusted origins; confirm MID 795495 activation and enabled methods with PayFast.
3. Complete an owner-approved production data-isolation audit and provision genuine isolated pilot payer/venue identities after the deployment review.
4. Review the clean deployment candidate and authorize its development deployment; separately authorize any production pilot window only after the remaining engineering and provider evidence are accepted.

**Acceptance remains PARTIAL / NOT COMPLETE.** Production gates remain disabled.

## Superseding recovery and closure checkpoint — 16 December 2026

This section supersedes the stale continuation statements above that said production top-up and Team Challenge initiation were absent. It does not change the historical deployment or fixture evidence recorded earlier in the report.

### Deployment integrity

- Repository: branch `feature/payfast-gateway-migration`, HEAD `a37fd751f118c14b9b22e396883829270c93ed7c`; the shared working tree has 294 changed/untracked paths. The backend files overlap unrelated QA changes (`convex/admin.ts`, `payments.ts`, `schema.ts`, `matchrooms.ts`, and `teamChallenges.ts`), so this checkout is not a reviewed deployment source.
- The earlier `npx convex codegen --typecheck enable` command reached the CLI push path and reported uploading functions. It likely uploaded the then-current mixed-tree functions/schema to Development `hip-newt-300`. The installed CLI offers no deployment revision/history record sufficient to identify that exact source snapshot; current function metadata is not a source revision. The strict seed-preservation allocator was edited afterward and cannot be assumed deployed.
- Read-only function metadata listed 747 callable functions on Development and no exact deployed revision identifier. Read-only `--prod` metadata mapped to `graceful-ant-859` and returned zero functions and no environment-variable names. This task did not target Production or write to it. The available read-only interface does not establish historical deployment history, so “untouched” is evidenced by this task's target selection and present metadata, not by a complete historical audit.
- No isolated candidate branch or commit was produced. The deployment-scope inventory is a review plan only. No push, rollback, seed, database mutation, or production operation was run in this continuation.

### PayFast engineering and verification

- Added authenticated production wallet top-up and Team Challenge attempt preparation, owner-scoped production status, and purpose-aware production checkout profile support. Both use the existing pilot budget, immutable quote, token action, callback, receipt and exactly-once domain application paths. New integrated tests use mocked provider responses only; no provider request or money movement occurred.
- Integrated regression: `npx vitest run convex-test/payfastProductionNonBookingInitiation.test.ts convex-test/payfastProductionReconciliation.test.ts convex-test/payfastDomainApplication.test.ts --testTimeout=20000` — 3 files / 16 tests passed. This includes wallet top-up, Team Challenge funding, and shared booking reconciliation regression.
- Seed-preservation regression: `npx vitest run convex-test/permanentDevSeed.test.ts --testTimeout=20000` — 1 file / 1 test passed. `npm run typecheck` passed. `git diff --check` passed; Git emitted only line-ending conversion warnings.
- Refund boundary: internal wallet refunds atomically create a wallet ledger row and `paymentRefunds` register row, with an idempotency key and original-transaction linkage. There is no complete production PayFast original-instrument refund evidence workflow. No provider refund API was added.
- Settlement boundary: existing per-matchroom settlement fields are not a complete PayFast merchant-batch evidence and reconciliation workflow. No settlement evidence record or end-to-end reconciliation was added; no settlement transfer was initiated.

### Fixture and app delivery

- Founder scope confirmed: add 76 fixture-owned resources, preserve all 20 existing rows, expect 96 total. The previously read baseline remains 20 existing resources; current fixture counts and rates are not re-verified after deployment because no candidate was deployed and the seed was not executed. The seed gate remains disabled; the seed key's presence was read without exposing its value.
- `.env.local` configures `https://hip-newt-300.convex.cloud`. The only observed Expo process is a separate disposable QA project running Expo Go on port 8082; no current Matchhai development-client session or connected device was available. No fresh fixture-backed UI access was verified and no APK was built.
- Production initiation and genuine provider submissions remain disabled. The production deployment metadata read returned no environment-variable names. No live charge, refund, withdrawal, payout or settlement transfer occurred.

**Status: TASK-10 PARTIALLY COMPLETE — SPECIFIC REMAINING DEFECTS.** Remaining: produce and review an isolated candidate; deploy it to `hip-newt-300`; verify its functions/configuration; execute and verify the protected fixture while preserving the baseline; verify the app in an existing development client; implement PayFast original-instrument refund accounting and merchant settlement evidence review; complete remaining production recovery/acceptance coverage. Candidate branch/commit: none. No Founder action is needed to make the source candidate safe; deployment and fixture execution remain gated on that engineering.

## TASK-10 final closure continuation — 16 December 2026

### Development deployment and fixture audit

- Read-only Convex access confirmed the selected deployment reference `ovais-mukati:matchhai-1fde0:dev/permanent-development` resolves to Development `hip-newt-300`. `MATCHHAI_ENV=development`, `MATCHHAI_PERMANENT_DEV_SEED_TARGET=hip-newt-300`, and `DEMO_SEED_ENABLED=false`. The `DEMO_SEED_KEY` variable is present; its value was not read into output or recorded.
- The deployed database currently has 2 tagged demo zones, 6 tagged players and only 1 CS2-eligible player. It has 3 resources tagged to the current fixture (0 regular, 2 premium and 1 PS5), 0 current Manual QA pricing rules, 2 named teams, 1 fixture booking, 1 matchroom and 1 challenge. The requested 76-resource fixture has not been applied.
- A wider read-only inventory found 20 existing resources in the two fixture-owned zones. Seventeen are active, untagged manual-QA resources on the existing Zone Admin 02 branch `manual_qa_branch_2`; none has a booking, matchroom, held or booked reference. The current seed source targets a separate branch ID, `manual-qa-branch-2`, and previously replaced the zone's branch list, which would detach the existing branch. The source was corrected to preserve other branches and to refuse any non-fixture resource selected by its allocator. Tests verify these protections. The strict latest allocator edit was made after the `codegen` invocation; it is not known to be in the deployed snapshot.
- No seed gate was enabled and no database write was made. Running the currently deployed seed before the corrected, reviewed source is installed could overwrite or detach existing manual-QA data. The user confirmed that 76 means fixture-owned records and all 20 existing records must be preserved; acceptance therefore expects 96 total resource rows across those two zones after seeding.

### Integrated production booking verification

- Added a single mocked Convex regression that exercises a server-priced booking quote, production intent and pilot reservation, mocked token request, one-time browser grant, production IPN, authenticated Merchant Portal evidence review, receipt application, and booking confirmation with a direct hold. Replaying application does not add another ledger row.
- The integrated flow exposed that direct booking holds accepted sandbox receipts only. The shared hold helper now accepts production receipts only with matching verified callback, immutable quote, attempt, Merchant Portal review, transaction, amount, currency and MID. The integrated test passes.
- This is synthetic automated evidence only. Failed/cancelled/expired/unavailable outcomes, callback replay and booking recovery are covered by adjacent payment/domain regressions, but are not all exercised through this same production integration test.

### Remaining scope and current verification

- Production wallet top-up initiation is not implemented; the production preparation API remains booking-only. Production Team Challenge payment initiation and its complete escrow workflow are not implemented. Existing receipt application helpers are not evidence that either complete journey is available.
- Refund history and internal wallet accounting components exist, but production refund evidence and settlement-evidence review are not complete end-to-end. No provider refund API or genuine refund/settlement was used.
- The requested clean hunk-reviewed deployment candidate was not produced. The checkout still has extensive shared QA edits and overlapping backend modules. The codegen command likely pushed the then-current mixed-tree Convex functions/schema to Development `hip-newt-300`; its exact deployed snapshot was not verified. The strict latest fixture allocator edit was made afterward and is not known to be deployed. No production deployment occurred.
- Current focused verification: Convex/Vitest 9 files / 139 passed; focused PayFast Jest 4 suites / 102 passed; Convex code generation with TypeScript validation passed. Git diff validation is recorded with the final handover update. Acceptance remains **13 VERIFIED / 64 BLOCKED / 135 NOT_STARTED**; automated evidence did not change manual/provider acceptance statuses.
- Development configuration readback: production token and Hosted Checkout gates are `0`; production IPN, OPEN-010 and OPEN-011 gates are `0`. No production deployment, provider request or real-money transaction occurred.
- Expo Metro reports `packager-status:running` on this host's Wi-Fi address `192.168.100.4:8081`; `.env.local` points to `https://hip-newt-300.convex.cloud` and `https://hip-newt-300.convex.site`. No handset was available for current-build UI or browser-return acceptance. No APK was built.

**Status: TASK-10 PARTIALLY COMPLETE — SPECIFIC REMAINING DEFECTS.** The development fixtures are not seeded and the current production lifecycle is not complete. See [`TASK-10_DEPLOYMENT_CANDIDATE_2026-12-16.md`](TASK-10_DEPLOYMENT_CANDIDATE_2026-12-16.md) for the isolated-deployment boundary.

## 16 December 2026 — Founder configuration recheck and screenshot defects

### Matchroom invalid operating hours

- Root cause confirmed in `convex/permanentDevSeed.ts`: seeded branches stored seven weekday-keyed `{ open, close }` entries, but the booking evaluator validates the newer `{ timezone, weekly[] }` shape. A fully configured fixture therefore returned `invalid_operating_hours`.
- The shared evaluator now normalizes complete legacy weekday schedules, using the branch timezone and defaulting legacy Pakistan records to `Asia/Karachi`. Malformed schedules still fail closed. The permanent seed now writes canonical seven-day `Asia/Karachi` hours.
- Regression: `npm test -- --runInBand __tests__/unit/branchOperatingHours.test.ts` — 8/8 passed; `npx vitest run convex-test/permanentDevSeed.test.ts --testTimeout=20000` — 1/1 passed; `npm run typecheck` passed. The live fixture was not re-seeded and no device retest or new screenshot was captured.

### SMS OTP configuration

- Read-only Development env inspection confirms `VEEVOTECH_API_HASH`, `VEEVOTECH_SENDER_ID`, and `VEEVOTECH_SMS_URL` are nonempty. The SMS URL matches `https://api.veevotech.com/v3/sendsms`; optional `VEEVOTECH_MNP_URL` is unset and the code uses its default.
- The official [VeevoTech SMS API documentation](https://www.veevotech.com/api-docs/sms) describes the same JSON send fields, E.164 receiver format, optional network routing, and success response markers used by the implementation. Therefore missing configuration is not the current proven root cause. The prior provider response/account status has not been retrieved, and the local test-credentials file contains no authorized SMS destination. No SMS was sent; delivery, cooldown, expiry, verification, and registration remain unverified.
- OTP/KYC bypass flags remain `0` on Development and Production. Didit provider delivery/configuration was not verified in this continuation.

### PayFast configuration and gate correction

- The Founder recheck initially found the four production PayFast values on both `graceful-ant-859` and `hip-newt-300`. Production MID `795495` and both production URLs matched the supplied values; secured-key presence was checked without displaying its value. The duplicate production-only values were removed from Development. Development now uses `PAYFAST_ENV=sandbox`, and hosted checkout, token requests, IPN, OPEN-010 and OPEN-011 are disabled.
- Production initially had `MATCHHAI_ENV=development`, `APP_ENV=development`, payment simulation enabled, and OPEN-010/OPEN-011 plus production Hosted Checkout/IPN flags enabled. These were corrected: environment labels now read `production`, simulator is `0`, and token, checkout, IPN, OPEN-010 and OPEN-011 gates are all `0`. The four configured PayFast values remain present on Production and were not overwritten.
- `npx convex function-spec --prod` currently returns `functions: []`. Production security/deployment readiness therefore remains incomplete; no payment gate was activated, no provider token request was made, and no genuine transaction was run. Missing pilot enablement/identity allowlists and production lifecycle deployment/review remain blockers.

**Acceptance remains PARTIAL / NOT COMPLETE.** No final APK was built in this continuation. No production functions, callbacks, booking lifecycle, actual SMS delivery, or fresh device evidence were verified.


### Current production integration and full regression update - 2026-12-17

This addendum supersedes earlier entries in this report where integration setup or full test results are described as pending. It does not claim end-user device acceptance while ADB Wireless pairing and installation are in progress.

- Candidate branch is feature/task10-final-delivery at baseline 8c94853d60a8d1b2cb95736f09ce32ba2a6d54d3; the Shakir baseline commit is an ancestor.
- Exact Convex targets reviewed: Production graceful-ant-859, Development hip-newt-300. FCM service-account environment setting is absent on both; production delivery remains disabled. The local original service-account file matches Firebase project matchhai-official; credentials were never printed or committed. A validation-only FCM call with a synthetic invalid token was not evidence of send permission. Provisioning attempt was blocked by automatic review.
- PostHog project 569505 accepted and exposed exactly one unique QA event after ingestion delay. The event contained QA identifiers/timing only, no personal data.
- Sentry native SDK, Expo plugin, early runtime initialization, and privacy redaction were added and focused-tested. Production DSN and upload token are absent, so production reporting and source maps remain unverified.
- Support AI callback host points to graceful-ant-859; worker privacy regression was fixed and tested. No approved Cloudflare endpoint/domain or required worker secrets are configured; client enablement remains 0.
- Founder-approved PayFast process code 00 is read-back verified on Production. Payment initiation and all related production financial gates remain closed; no provider transaction occurred.
- Full Convex/Vitest regression passed 65 files/823 tests without exclusions. Full Jest passed 114 suites/722 tests with 43 TODO. Typecheck and git diff --check passed.
- Production dependency audit reports 3 high, 45 moderate, and 0 critical findings. No automatic dependency upgrades were made.
- EAS is building a fresh internal Founder QA APK with existing QA signing credentials and exact production QA profile. An Android 13 Samsung Galaxy A32 is visible locally; ADB Wireless pairing awaits the temporary code. Installation, launch, package/signature/hash checks, and screenshot archive will be appended after build/device verification.

No canonical payment acceptance status was changed by these source and automated checks.
### Final production integration, APK, and wireless device QA - 2026-12-17

#### Candidate provenance and regression

- Branch: feature/task10-final-delivery
- Final source commit: c71a55d9b7015e5620c7e37de09d8f44b45c262c (pushed to origin; remote ref matches).
- Shakir baseline ed173e603ed6a9cca9a7a9b934411821bc78f589 is an ancestor. No merge to main occurred.
- TypeScript typecheck passed. Full Convex/Vitest regression passed 65 files / 823 tests, with no exclusions. Full Jest regression passed 114 suites / 722 tests; 43 existing TODO.
- Production dependency audit: 3 high, 45 moderate, 0 critical. No automatic dependency upgrades were applied.
- The first EAS attempt, 60e81520-7972-4091-b55c-b1590b981050, failed after Android compilation because the Sentry source-map upload task required the unavailable SENTRY_AUTH_TOKEN. The Founder QA EAS profile now sets SENTRY_DISABLE_AUTO_UPLOAD=true. This skips source-map/native-symbol uploads without disabling the native SDK build; the corrected build succeeded. Reporting remains disabled because no production Sentry DSN is configured.

#### Founder QA APK

- Successful EAS build: dbb6bc9b-03a3-4824-9371-4d7392fd6738; profile founder-production-qa; source commit c71a55d9b7015e5620c7e37de09d8f44b45c262c.
- Direct EAS download: https://expo.dev/artifacts/eas/sQnOh_c2eHswt-g0SX-OKKZPDn7X-RQ_Pf3pQ3xUqmQ.apk
- Local artifact: deliverables/Matchhai-Founder-QA-Production-2026-12-17-build-dbb6bc9b.apk
- Package com.ovaisto.matchhai.founderqa; version 1.0.1 / code 1; label Matchhai Founder QA; target API 36.
- Size: 142,371,538 bytes. SHA-256: 3F7CFAD25C59BA0809A5470E0C38C3B788A8DED54FC0A31EE45FB33B32850B50.
- APK v2 signature verification passed with one signer. Certificate SHA-256 is 81689ceb8d596ead5253c3757cceab5be3a85e9d8ecd56491020cd078bdcad4f, matching the prior Founder QA APK and existing isolated signing key. ZIP alignment passed.
- The APK contains the bundled JavaScript asset and the graceful-ant-859 production Convex host; the hip-newt-300 development host and localhost service endpoints were absent. EAS profile has developmentClient=false. The app launched on-device without Metro.

#### Wireless device QA

- Device: Samsung Galaxy A32 (SM-A325F), Android 13 / API 33, 1080x2400, connected by ADB Wireless.
- Installed as an in-place update to com.ovaisto.matchhai.founderqa, preserving app data. The public package com.ovaisto.matchhai was not installed or changed.
- Cold launch succeeded. Player login and Zone Admin login screens rendered; the role selector was switched and returned to Player. The app process remained alive, with zero FATAL EXCEPTION and zero unhandled React Native error matches.
- No account login, registration, OTP, KYC, notification, payment, refund, or other backend mutation was attempted.
- Screenshot archive: artifacts/Matchhai-Founder-QA-Screenshots-2026-12-17-dbb6bc9b.zip (254,878 bytes; SHA-256 E754B6F6D9E995880BDCA1D8BE85F5E1ABA5550571B5FF3DD40F8197124716D8). It contains startup.png, zone-admin-login.png, and README.txt.

#### Production controls and remaining Founder inputs

- PayFast production process code 00 is verified on graceful-ant-859. Initiation, checkout, refunds, withdrawals, and settlement gates remain closed. No charge or refund occurred.
- FCM service-account configuration is absent on graceful-ant-859 and hip-newt-300; push delivery stays disabled. Automatic review blocked provisioning of the existing matchhai-official key. No notification was sent. Complete secret provisioning through an authorized path, then validate with a real QA device before enabling delivery.
- PostHog project 569505 observed exactly one uniquely labeled QA event without personal data.
- Support AI worker code and redaction are present, but no deployed endpoint/approved domain or required Worker secrets are configured. Client enablement remains 0.
- Founder/provider inputs still needed: authorized FCM secret provisioning; existing Sentry project's DSN and EAS SENTRY_AUTH_TOKEN with org:ci scope if source-map uploads are desired; approved Support AI endpoint and its required bindings; a real verified Zone Admin with approved venue details for production zone acceptance; and separate written acceptance before any real payment flow.

No Convex source deployment occurred in this continuation. Public app identifiers and signing credentials remain unchanged. The prior APK and existing artifacts were preserved; screenshots and the new APK remain local artifacts excluded from the EAS upload and Git commit.
### Final build and device QA correction — 2026-12-18

Supersedes the 2026-12-17 code-1 APK as the latest internal Founder QA artifact. EAS build `810975d0-8d07-4c3e-8bf2-435f900ac45d` used branch commit `d67a5cd9e2e422805947b6ab506875f9ed24423e`, version `1.0.1` / code `2`. APK: `deliverables/founder-production-qa-1.0.1-code2.apk`, 142,371,610 bytes, SHA-256 `34BF40FB7DDC6443FF87AE28A4E57B71FBAB0EC715306EA0C71BD8800D1A120D`; [direct EAS download](https://expo.dev/artifacts/eas/CSM-RCCOy7NBFngTnAcRU4TNFZgvx8HTDZV4Lvmnguo.apk). Package `com.ovaisto.matchhai.founderqa`; bundle present; zipalign passed. Host certificate dump was unavailable because Java is not installed, but Android accepted an in-place `adb install -r` update over the existing Founder QA app.

On Samsung Galaxy A32 `SM-A325F`, Android 13/API 33, cold launch and Player/Zone Admin login screen role switching succeeded; app remained running and sampled logcat had no fatal or unhandled React Native errors. This covers screen startup only, not authenticated journeys. No production mutation or financial/identity action was performed. Screenshots: `artifacts/Matchhai-Founder-QA-Screenshots-2026-12-18-810975d0.zip`, SHA-256 `FCDC42325787BEB538C9353187D2147DADE5EE07EBF0A654DD3CBF5B638E0929`.

Final regression: typecheck passed; Jest 114 suites / 723 passed / 43 TODO; Vitest 65 files / 823 passed. Audit: 0 critical, 3 high, 45 moderate; no forced major upgrades. Production `FCM_SERVICE_ACCOUNT_JSON` is now present and matches `matchhai-official`, but OAuth/send permission remains unverified and delivery stays off. Sentry DSN/auth variables loaded into EAS, but Sentry source-map receipt and event delivery remain unconfirmed. Wrangler OAuth timed out; Support AI Worker/endpoint remain unverified. PayFast `00` remains read-back verified, with all financial gates closed. No store release or OTA occurred.

### Support AI deployment update — 2026-12-18

Cloudflare OAuth is now complete. Wrangler dry run passed; Worker `matchhai-support-ai` deployed as version `833db401-75b5-4e9b-b361-31c6f0911add` at `https://matchhai-support-ai.matchhaiofficial.workers.dev`. Production callback is `https://graceful-ant-859.convex.site/support/agentTools`. Required Worker secret names are configured; secret values were not read. A no-auth POST returned the expected `401 Unauthorized` without invoking DeepSeek or Convex. No valid token/support request was made, so shared-secret agreement and end-to-end AI behavior remain unverified. The Production EAS endpoint is absent from the final APK, so Support AI stays unavailable there; no rebuild or support request was made.
