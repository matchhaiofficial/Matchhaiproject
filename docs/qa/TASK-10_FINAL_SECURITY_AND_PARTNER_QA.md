# TASK-10 — Final Security and Partner QA Handover

Date: 2026-12-16  
Candidate branch: `feature/task10-final-delivery`  
Latest reviewed candidate commit: `c35fa6fc34ceff000a1ab3d97b0fc42978896bb7`  
Candidate code commit deployed: `5e7e1f99c7eece93b29951f3bc248509ce830970`  
Public recovery endpoint removal commit: `33d329980cc2f7be28b88ce3c7d5165ddade69b6`  
Development deployment: `hip-newt-300` (Convex reported functions ready at 2026-12-16 12:28:43 PKT)  
Production deployment: unchanged; no production writes or deployment.

## Security correction

- Removed unused public mutation `adminPasswordRecovery:restorePrimaryFromBootstrapPassword`. The function had no call sites and could replace the primary Super Admin credential. Better Auth email password reset remains configured through Resend.
- Regenerated Convex API types. The deployed function listing confirms the public recovery mutation is absent.
- Remaining bootstrap and TASK-09 QA provisioning handlers are internal mutations/queries and remain pinned to `ardent-lynx-28` with separate server-side authorization gates; the associated enablement variables are unset on `hip-newt-300`. No administrative bootstrap was enabled.
- Added an exact KYC exception for only marked synthetic Player and Zone Admin profiles with seed source `permanent_dev_manual_qa_2026`, when QA verification is enabled for `hip-newt-300`. The live fixture has nine marked profiles; Super Admin is not eligible.
- The exception does not apply to strict KYC checks used for payments, withdrawals, and external provider paths. Easypaisa checkout now uses the strict gate. Real users cannot set the marker.
- Global KYC and phone OTP skip values are off. Email reset remains the Better Auth flow; no reset email was sent during this checkpoint.

## Configuration

- Convex/app target: `hip-newt-300`; EAS QA app id: `com.ovaisto.matchhai.qa`; deep link scheme: `matchhai-qa`.
- Corrected Didit session webhook to `https://hip-newt-300.convex.site/kyc/didit/webhook` and app callback to `matchhai-qa://`; the prior values referenced `ardent-lynx-28` and `matchhai://`.
- Better Auth secret, Resend sender/key, VeevoTech URL/hash/sender, Didit base/workflow/key/webhook secret, Antideo, Steam, FACEIT, and PSN configuration are present. Values were not exposed. No live provider delivery or authentication was attempted.
- The dynamic Expo QA config emits the intended package, scheme, and Convex site intent-filter host.
- Enabled only provider-independent synthetic payment simulation in development: mock on, synthetic-data gate on, scenario `success`, synthetic reset off. No mock payment was started.
- PayFast sandbox/hosted checkout and provider requests, Easypaisa enablement, production initiation, external refunds, withdrawals/payouts, and settlement gates remain disabled.

## Development data verification

Read-only Convex inspection of `hip-newt-300` returned:

- Two synthetic gaming zones and two branches, each configured for all seven weekdays.
- 96 total gaming resources: 76 exact current fixture keys (35 Regular PC, 27 Premium PC, 14 PS5) plus 20 preserved existing resources.
- Four fixture pricing rules, at PKR 3 and PKR 5 per hour.
- Six fixture CS2-eligible players.
- Existing records: one fixture booking request, two teams with six team members, three Matchrooms, one Team Challenge, and four existing wallet transactions.
- No seed was repeated. No wallet balance, wallet transaction, payment, refund, withdrawal, or settlement data was written in this checkpoint.

## Validation

- TypeScript: pass.
- Registration/auth/KYC focused Jest: 23 tests passed.
- Payment/security boundary focused Jest: 98 passed, 17 todo.
- The full security suite has existing source-contract assertion failures across three suites; see `artifacts/partner-qa/Matchhai-QA-Known-Issues.md`.
- Focused Convex payment lifecycle run: 142 passed, 9 failed in two suites due an unavailable isolated sandbox guard and one stale payment-history response assertion.
- Focused Easypaisa/legacy tests: 21 passed, 1 existing wallet-balance assertion failed.
- `npx convex dev --once --typecheck enable --codegen disable` deployed successfully to `hip-newt-300`; deployed function listing confirms the obsolete recovery mutation is absent.

## APK status

The existing APK was preserved before any artifact change. Its SHA-256 is `FD3AE51EB55203D1576C6E7DF6BADF8689530FB713DE7703932A4614A948FE86`, size 137,852,594 bytes, package `com.ovaisto.matchhai.qa`, and on-disk timestamp 2026-12-15 18:50:53 UTC. The deployment App Links fingerprint matches the previously recorded QA signing fingerprint. Current local `apksigner` could not run because Java is unavailable; the prior APK’s certificate was not freshly verified.

The embedded bundle still references `happy-otter-123.convex.cloud`; this APK is not the final partner distribution artifact. EAS access is confirmed for `@matchhai/matchhai` project `cc63aac8-7e68-4dbc-9e95-c59e145fb7b4` ([dashboard](https://expo.dev/accounts/matchhai/projects/matchhai)). The resolved QA profile uses package `com.ovaisto.matchhai.qa`, development backend `hip-newt-300`, isolated EAS Update channel `qa`, and `developmentClient: false`. EAS reports no Android credentials for the QA package. Local SDK tools are present, but bounded searches found only debug keystores and no established QA signing key. No replacement key was generated and no build was started, as required. No emulator or physical device was attached. Distribution remains on hold until the established QA signing key is recovered or the Founder explicitly decides to authorize a new QA signing identity.

