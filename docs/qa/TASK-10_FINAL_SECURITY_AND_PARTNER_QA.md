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