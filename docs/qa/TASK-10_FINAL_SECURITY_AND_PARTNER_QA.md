# TASK-10 — Final Security and Partner QA Handover

> **Continuation on 2026-12-17:** This handover records the 2026-12-16 checkpoint. Its deployment, OTP, callback, and environment statements are historical. The current configuration and campaign outcomes are recorded in [Production QA Continuation](PRODUCTION_QA_CONTINUATION_2026-12-17.md), [Execution Log](AUTONOMOUS_QA_EXECUTION_LOG.md), [Coverage Matrix](AUTONOMOUS_QA_COVERAGE_MATRIX.md), and [Defect Register](AUTONOMOUS_QA_DEFECT_REGISTER.md).

Date: 2026-12-16  
Candidate branch: `feature/task10-final-delivery`  
Build source commit submitted to EAS: `addead0a6f3629e5984b9040922bdf8262889a1f`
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

The prior APK was archived before replacement with SHA-256 `FD3AE51EB55203D1576C6E7DF6BADF8689530FB713DE7703932A4614A948FE86` and size 137,852,594 bytes. EAS build `967987cb-764c-4e91-9ef8-cbd5d94f2474` finished for exact source commit `addead0a6f3629e5984b9040922bdf8262889a1f`; its internal APK is at `D:\matchhai_payfast\artifacts\partner-qa\Matchhai-QA-Android.apk` (137,860,478 bytes, SHA-256 `B26F6B89683E3439B44F23C239DBADAAE77FD7D1E5BFB5D3B340FA790363CF44`). Android SDK `aapt` verified label `Matchhai QA`, package `com.ovaisto.matchhai.qa`, version `1.0.1`; `zipalign` verification passed. Its signing-block certificate SHA-256 is `96729a2cc9c9f933af508e4a7079c7074505d579a6024776f42ec5b7c0f4ddd1`, matching the new EAS-managed QA key. `apksigner verify` could not run because Java is unavailable.

Static inspection found the configured backend URLs `https://hip-newt-300.convex.cloud` and `https://hip-newt-300.convex.site`. The obsolete host text appears once only in Convex SDK diagnostic example text, not as an endpoint or fallback. The APK has a bundled React Native JS bundle, uses no development client, and is configured for isolated update channel `qa`. QA package `com.ovaisto.matchhai.qa` differs from public package `com.ovaisto.matchhai`. `hip-newt-300` serves the new fingerprint for the QA package in Digital Asset Links (HTTP 200); production association configuration was not changed. The AVD remained ADB-unauthorized and no physical device was connected, so installation, startup, and runtime routing could not be tested. See the [release notes](../../artifacts/partner-qa/Matchhai-QA-Release-Notes.md) and [known issues](../../artifacts/partner-qa/Matchhai-QA-Known-Issues.md).

The EAS-managed keystore is the system of record. An authorized `@matchhai` maintainer can recover it using `eas credentials --platform android`, selecting profile `qa` → Keystore → Download existing keystore, then storing any export in the organization's encrypted secrets vault. Never commit or leave exported credentials in the repository. Expo documents that automatically managed credentials are stored on its servers and re-used for subsequent builds ([managed credentials](https://docs.expo.dev/app-signing/managed-credentials/)).

