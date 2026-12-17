# Independent Remediation and Integration Preparation Ã¢â‚¬â€ 2026-12-17

## Scope and safeguards

Work continued on `feature/task10-final-delivery` from the current checkout. The production backend, PayFast configuration and payment gates were not changed. No production records, zone fixtures, notifications, analytics events, email, SMS, or provider transactions were created. The existing Founder QA APK and both public store applications were left untouched; no EAS build was started.

The production acceptance-zone provisioner remains available. It has not been run: execution still requires the Founder to confirm a genuine, verified Zone Admin account and the approved venue/branch details. The Founder is performing registration and identity verification manually. No new Founder or partner bug report was present in this request, so there was no new reported product defect to triage.

## Dependency audit and changes

`npm audit --omit=dev` reproduced the recorded baseline of **10 high and 49 moderate** findings. A broad `npm audit fix` plan proposed major Expo, React Native, Jest, and PostHog version changes, so it was not applied.

Instead, compatible targeted overrides were added to `package.json` and the lockfile for the affected packages: `@xmldom/xmldom` (0.8 and 0.9 branches), `brace-expansion` (1, 2, and 5 branches), `compression`, `fast-uri`, `js-yaml` 3.x, `node-forge`, `postcss-selector-parser`, `protobufjs` 7.x, `terser` 5.x, `undici` 6.x, `ws` 6/7, and `tar` 7.x. These changes reduce the current audit to **3 high and 45 moderate** findings.

The remaining high findings are limited to the Expo 54 toolchain graph:

| Package | Current path / applicability | Reason left open |
|---|---|---|
| `@expo/cli` | Expo command-line and build tooling; not bundled into the installed Android app. | npmÃ¢â‚¬â„¢s suggested remediation changes the Expo SDK major, outside this focused patch. |
| `image-size` | MetroÃ¢â‚¬â„¢s `^1.0.2` dependency; used when bundling local assets during development/build, not in app runtime. | The patched version crosses the declared dependency major. Forcing it without Metro image asset compatibility checks would be unsafe. |
| `tar` | Expo CLI archive extraction during development/build, not app runtime. | Expo 54 declares `tar ^7.5.2`; targeted same-major update to 7.5.24 did not clear all advisories. The remaining fixes require tar 8; forcing that major without validating Expo archive flows would be unsafe. |

Of the **45 moderate** findings, many are in Expo/React Native/Jest tooling. Some are in active app dependencies, including Expo Router, React Native, Reanimated/Worklets, PostHog, Lucide, and the QR/SVG stack. npm proposes major framework/package changes for several of these; no safe in-range fix was found for the remaining direct runtime packages. They therefore remain applicable to the app or its build pipeline and require a separately scoped SDK/native regression build. This audit is not a claim that the tooling is free of risk: the remaining archive/image parsing issues apply when those build tools process untrusted inputs. No change was made to the deployed backend or APK as part of the lockfile update.

`npm run typecheck` passed. Automated tests and a native build were not run; the changes avoid native source/configuration and no new APK was requested.

## Independently fixed integration issue

`convex/externalApis.ts` previously retried a rejected request with the API key in the URL query string. AntideoÃ¢â‚¬â„¢s documentation directs clients to send the key in a request header and documents 401 for an invalid key, but does not identify the exact header name. The code keeps its existing header compatibility candidates and no longer places the key in a URL or repeats a phone lookup after 401. The configured production Antideo key was not displayed or changed. No runtime validation call was made because it requires a real personÃ¢â‚¬â„¢s phone number and may consume provider quota; the exact header convention remains runtime-unverified.

Support AI now uses a fail-closed client opt-in: `EXPO_PUBLIC_SUPPORT_AI_ENABLED=1` is required even when an endpoint is configured. Example environment files set it to `0`. This does not enable AI in the existing APK; using the feature requires a subsequent build containing the approved endpoint and enable flag.

## Integration configuration and exact outstanding inputs

Set secret values only in the indicated production control plane. The variables below are exact names; no secret values are recorded here.

| Integration | Missing input / current status | Configuration procedure and runtime notes |
|---|---|---|
| Firebase push | No production FCM service-account credential is configured; `MATCHHAI_ENABLE_PUSH_DELIVERY=0`. Supply either `FCM_SERVICE_ACCOUNT_JSON`, or all of `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY`. | Add these as production Convex secrets using `npx convex env set --prod <NAME>` (repeat for each variable). Keep delivery at `0` until a Firebase-enabled native app registers a real device and a Founder-approved push smoke check is ready. The current Founder QA variant strips Firebase native plugins, so push requires a future native build before runtime delivery can be verified. |
| PostHog | No valid project token exists in the production Convex environment or current Founder APK. | Obtain the projectÃ¢â‚¬â„¢s public ingestion token. Set `EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN` and, if non-US, `EXPO_PUBLIC_POSTHOG_HOST` in EASÃ¢â‚¬â„¢s `production` environment (`eas env:set --environment production --name <NAME> --value <VALUE>`). Set `POSTHOG_PROJECT_TOKEN` and `POSTHOG_HOST` as production Convex environment values for server capture. Client analytics requires a new APK; no event has been emitted. Existing privacy controls keep session replay and touch autocapture off. |
| Sentry | No DSN in the existing Founder APK; `@sentry/react-native` and its Expo config plugin are not installed. | Create an approved production Sentry project and DSN. Set `EXPO_PUBLIC_SENTRY_DSN` and `EXPO_PUBLIC_ENV=production` in EAS production variables. Native capture also requires adding the compatible SDK/config plugin and making an EAS native build, so the current APK cannot verify it. |
| Antideo | `ANTIDEO_API_KEY` is already configured in production; runtime check remains pending. | No credential request is needed. A runtime phone check should use a consenting test number and the existing Convex action after the Founder approves the quota-consuming call. |
| Support AI | Production worker endpoint, `SUPPORT_AI_SHARED_SECRET`, `SUPPORT_EMBEDDING_ACCOUNT_ID`, and `SUPPORT_EMBEDDING_API_TOKEN` are not evidenced as configured. | Deploy the approved worker, set `EXPO_PUBLIC_SUPPORT_AI_ENDPOINT` and `EXPO_PUBLIC_SUPPORT_AI_ENABLED=1` in the EAS production environment, and set `SUPPORT_AI_SHARED_SECRET`, `SUPPORT_EMBEDDING_ACCOUNT_ID`, and `SUPPORT_EMBEDDING_API_TOKEN` as production Convex secrets. `SUPPORT_EMBEDDING_MODEL` is optional and defaults to `@cf/baai/bge-small-en-v1.5`. Confirm privacy/retention terms before enabling. An app rebuild is required to embed the endpoint/flag. |

### Setup command patterns

```powershell
# Public build-time values. The project token is an ingestion key, not a secret credential.
eas env:set --environment production --name EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN --value <project-token>
eas env:set --environment production --name EXPO_PUBLIC_POSTHOG_HOST --value https://us.i.posthog.com
eas env:set --environment production --name EXPO_PUBLIC_SUPPORT_AI_ENDPOINT --value <approved-worker-url>
eas env:set --environment production --name EXPO_PUBLIC_SUPPORT_AI_ENABLED --value 0
eas env:set --environment production --name EXPO_PUBLIC_SENTRY_DSN --value <production-dsn>

# For each server-side variable, use the protected production Convex deployment.
npx convex env set --prod <VARIABLE_NAME> <VALUE>
```

Do not enable push delivery or Support AI merely by applying these setup commands; retain the stated gates until native/runtime verification and Founder approval.

## Existing checks and deferred founder-dependent work

The handover report records successful read-only production checks for Steam, FACEIT, Didit, Resend, and Better Auth. PSN has a configured `PSN_NPSSO`, but no Founder-linked profile exists to verify. Antideo has a configured key but no phone-number request was made. VeevoTech SMS delivered and its OTP verified in the prior accepted run; there is no reason to retry. Firebase push, PostHog capture, and Sentry reporting remain unverified as above. No payment provider review was repeated.

The exact outstanding Founder input for production gaming zones remains: (1) a genuine account verified for phone and identity and approved as Zone Admin, and (2) confirmation of the preapproved venue/branch details. Upon that confirmation the existing audited idempotent provisioner can run once. No database reset or synthetic wallet, payment, verification, or session data is permitted.

The current PayFast configuration was preserved and genuine payment initiation remains disabled pending readiness checks and AliÃ¢â‚¬â„¢s response. No Founder or partner bug report was included in this turn. The existing APK remains the requested client for manual signup and identity verification, and no rebuild was initiated.

## Execution continuation - 2026-12-17

This continuation supersedes earlier statements above where they describe integration state or verification as still pending. It records the state observed during this session; no credentials or token values are included.

### Registration and Antideo removal from source

Removed the Antideo phone lookup action and its URL/header fallback logic from `convex/externalApis.ts`. Player and Zone registration now normalize supported Pakistani mobile formats locally and reject invalid or out-of-country numbers before any external request. The existing phone OTP ownership gate and duplicate-registration checks remain in place. Added focused formatting and Convex boundary regression coverage. Removed Antideo from the application and Convex environment examples. Legacy schema/history references remain for compatibility and audit history.

At the time this report section was first written, the deployed environments still contained `ANTIDEO_API_KEY`. A follow-up update below records the reviewed deployments and removal of this variable from both live environments.

### Production integration configuration observed

The audit used variable names and gate values only; secret values were not printed or added to this report.

| Integration | Current result |
|---|---|
| Push / FCM | Production has no `FCM_SERVICE_ACCOUNT_JSON` or individual service-account fields. `MATCHHAI_ENABLE_PUSH_DELIVERY=0`. No notification was sent; keep delivery disabled. This conflicts with the supplied task context that the Founder already added the JSON, so the production deployment was treated as authoritative for this audit. |
| PostHog | Existing project 569505 and US host were confirmed. The public project ingestion token is configured in production Convex and the EAS production environment; Support AI is explicitly `0` in EAS. Two synthetic QA capture requests received HTTP 200, but neither event appeared in the project query after the check. Ingestion therefore remains unverified; HTTP 200 alone is not confirmation. Existing APK predates these EAS values and does not contain the client token. |
| Sentry | No production DSN is configured, `@sentry/react-native` is not installed, and `src/lib/monitoring/sentryAdapter.ts` remains a stub. No Sentry runtime verification is possible with the current APK. |
| Support AI | Production Convex support/embedding variables are present by name, but no endpoint is configured in EAS and the explicit EAS client enable flag is `0`. No request was made. |
| PayFast | Production initiation, pilot, token, hosted checkout, IPN, OPEN-010/011, and withdrawal gates remain closed. No provider transaction or production payment setting was changed. |
| Easypaisa | Remains disabled. |

### Verification results

- `npm run typecheck` passed.
- Focused phone and security wiring Jest suites passed: 2 suites, 24 tests.
- Full Jest run passed: 112 suites, 715 passed, 43 TODO (758 total).
- Full Convex/Vitest run: 64 files; 63 passed and 819 tests passed, with one test timing out at the default 5-second limit. The affected `seatNotificationBoundary.test.ts` passed in isolation with a 20-second test timeout (35/35). The new `registrationPhoneBoundary.test.ts` also passed in isolation (3/3). The suite timeout is retained here as a full-run limitation, not hidden by the isolated rerun.
- `git diff --check` passed (Git reported line-ending normalization warnings for generated/lock files).
- `npm audit --omit=dev` currently reports 3 high and 45 moderate findings, 0 critical. Remaining high findings are in the Expo/build toolchain; broader major upgrades were not applied.

### APK and deployment status

The existing Founder QA APK is `deliverables/Matchhai-Founder-QA-Production-2026-12-17.apk`, EAS build `65570bf0-44af-45a3-be28-d741238a27d2`, package `com.ovaisto.matchhai.founderqa`, version `1.0.1` / build 1, SHA-256 `9E8765A0B49CB8D41C4C816F0B08F3563A59EDEA11DFAD39B5D92D7C9C3C9DD5`. It targets the existing production Convex deployment and is a prior build: it does not include the PostHog token added during this continuation. No new EAS build or physical-device run was performed. The reviewed source and documentation changes were committed as described below. An initial codegen attempt failed because the temp directory and checkout were on different filesystems. Subsequent deployments used a project-local `CONVEX_TMPDIR`; successful Development and Production deployments are recorded below.

### Remaining acceptance blockers

1. Supply or restore the existing Firebase service account into Production, verify it without exposing its contents, validate the QA-package native configuration/permissions, then run a Founder-approved delivery check on a compatible authorized device before considering `MATCHHAI_ENABLE_PUSH_DELIVERY=1`.
2. Diagnose why PostHog-accepted synthetic events are not queryable; confirm actual ingestion in project 569505 before claiming analytics verification.
3. Complete the existing Sentry project setup, obtain its production DSN, install/configure the compatible native SDK and Expo plugin, build the internal QA APK, and verify a sanitized test event.
4. Verify production registration behavior through founder/device acceptance; the Antideo source and credential removals are complete.
5. Build and inspect a new internal Founder QA APK only after the integration configuration intended for that artifact is finalized. Preserve the existing APK and public app identifiers/signing credentials.
6. Continue founder/device-dependent registration and identity-verification acceptance and keep all PayFast production gates closed until their documented prerequisites and provider questions are resolved.
### Post-deployment update

- Commit `7e69eaf` (`fix: remove Antideo phone validation dependency`) was deployed to Development `hip-newt-300` with `npx convex dev --once --env-file .env.local --typecheck enable`; Convex reported “functions ready.”
- The same commit was deployed to Production `graceful-ant-859`. Its dry run resolved to `ovais-mukati:matchhai-1fde0:production` and completed schema validation; the subsequent deploy reported “Deployed Convex functions.”
- After both deployments succeeded, `ANTIDEO_API_KEY` was removed from each exact deployment. Names-only environment listings for both deployments confirmed the variable is absent.
- Payment gates and `MATCHHAI_ENABLE_PUSH_DELIVERY=0` were unchanged. No records, messages, notifications, or provider transactions were created.
- A production CLI registration smoke call was attempted but rejected at local argument parsing before reaching Convex; no registration smoke result is claimed. The new server-side boundary tests remain the registration evidence. No EAS build/device run was performed.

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