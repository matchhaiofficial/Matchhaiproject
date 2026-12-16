# Production QA Continuation — 2026-12-17

## Authoritative target

- Release candidate: feature/task10-final-delivery, based on addead0. It contains the PayFast production implementation, Easypaisa retirement, registration corrections, security changes, and isolated QA profiles.
- Production Convex deployment: graceful-ant-859 (https://graceful-ant-859.convex.cloud; site https://graceful-ant-859.convex.site).
- Before deployment, the production database had no tables or documents. No existing customer backend or data was migrated.
- Production deployment is Founder-authorized. Final deployment and APK build status will be recorded after execution.

## Production environment values

| Variable | Production value | Control / app difference |
|---|---|---|
| APP_BASE_URL | https://matchhai.com | Better Auth canonical web origin; same for public and QA apps. |
| EXPO_PUBLIC_APP_SCHEME | matchhai | Public app scheme. Founder QA APK uses matchhai-qa. |
| EXPO_PUBLIC_APP_WEB_URL | https://matchhai.com | Shared public web URL used in links and sharing. |
| TRUSTED_ORIGINS | matchhai://,matchhai-qa://,https://matchhai.com,https://graceful-ant-859.convex.site | Better Auth allowed origins for public app, QA app, website, and production Convex site. |
| EXPO_PUBLIC_SUPER_ADMIN_EMAIL | ovais@matchhai.com | Client-side routing hint; backend authorization remains authoritative. Founder QA profile embeds this value. |
| SUPER_ADMIN_EMAIL | ovais@matchhai.com | Server-side primary Super Admin allowlist/bootstrap identity. |
| DIDIT_CALLBACK_URL | matchhai:// | Public-app default callback. New sessions may request a callback scheme only from DIDIT_ALLOWED_CALLBACK_SCHEMES. |
| DIDIT_ALLOWED_CALLBACK_SCHEMES | matchhai,matchhai-qa | Exact allowlist for public and standalone QA app return schemes. Arbitrary redirects are rejected. |
| DIDIT_WEBHOOK_URL | https://graceful-ant-859.convex.site/kyc/didit/webhook | Didit server webhook endpoint on the permanent production deployment. |

EXPO_PUBLIC_SUPER_ADMIN_EMAIL was previously set to a demo QA identity. It was corrected on production from the existing production rollout document and application source. The public store build profile was left unchanged.

The Founder production QA EAS profile uses package com.ovaisto.matchhai.founderqa, scheme matchhai-qa, update channel founder-production-qa, EXPO_PUBLIC_ENV=production, and the exact graceful-ant-859 URLs. It is an internal Android APK profile and does not change the public app package, signing identity, store submission, or OTA channel.

## Production safety flags

The following values were verified on graceful-ant-859:

| Variable | Value | Parser behavior |
|---|---:|---|
| DEMO_SEED_ENABLED | false | Seed actions run only when the trimmed value is exactly true; 0 is not used here. |
| MATCHHAI_PAYMENT_MOCK_ENABLED | 0 | Enabled only by exact 1. |
| MATCHHAI_QA_VERIFICATION_ENABLED | 0 | Enabled only by exact 1. |
| MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED | 0 | Enabled only by exact 1. |
| MATCHHAI_SYNTHETIC_PAYMENT_DATA | 0 | Enabled only by exact 1. |
| EXPO_PUBLIC_SKIP_KYC_VERIFICATION | 0 | No active source consumer; remains explicitly off. |
| EXPO_PUBLIC_SKIP_PHONE_OTP | 0 | Client bypass requires __DEV__ and exact 1; production builds are not development builds. |
| SKIP_KYC_VERIFICATION | 0 | Server bypass requires exact 1 and a development runtime. |
| SKIP_PHONE_OTP | 0 | Server bypass requires exact 1 and a development runtime. |
| SUPPORT_DEBUG | 0 | Debug logging requires exact 1. |
| EASYPAISA_ENABLED | 0 | Provider enabled only by exact 1; Easypaisa is retired. |
| EASYPAISA_HOSTED_FALLBACK_ENABLED | 0 | Hosted fallback requires exact 1 and Easypaisa enabled. |

Production MATCHHAI_ENV and APP_ENV are production. PayFast production, pilot, token, hosted-checkout, IPN, OPEN-010, and OPEN-011 gates remain 0. Synthetic payment scenario, seed key/target, obsolete TASK-09 provider-request flags, and stale QA app fingerprint/package entries were removed from production; the correct isolated Founder QA App Links package/fingerprint is now configured. No PayFast transaction was initiated.

The production Better Auth secret was replaced with 48 bytes from the operating system cryptographic RNG (384 bits before Base64URL encoding). It is present, newline-free, and distinct from development. Its value is not recorded here. An earlier filtered audit accidentally included the previous value in terminal output; that value was immediately replaced, and only the replacement is active.

## SMS OTP provider result

One authorized request was sent through the Development deployment using the Founder-provided number privately, normalized by the application to E.164, with the explicit VeevoTech route Mobilink-PK. No second request was sent.

- VeevoTech accepted the endpoint, API authentication, JSON request, normalized phone format, and carrier route far enough to return HTTP 200.
- Sanitized provider response category: LOW_BALANCE; provider text says the account lacks the balance required for this service.
- No message ID or successful status was returned. No SMS was delivered and the OTP could not be entered.
- The provider account is responding but cannot send until its billing balance is replenished. Sender-ID authorization remains unconfirmed because the low-balance response did not reach carrier submission.
- VeevoTech’s documented request fields and response markers match the implementation.
- No further send, OTP bypass, or verification bypass was used.

## Engineering checks

- Convex deployment dry-run selected the exact graceful-ant-859 production target, validated the schema, and completed without changing production.
- Convex regression suite: 63 files, 818 tests passed.
- Jest unit suite: 70 suites, 498 tests passed.
- Jest UI suite: 20 suites, 99 tests passed.
- Jest security suite: 19 suites, 97 tests passed, 17 marked todo.
- Didit callback-scheme tests: 7 passed. Production callback allowlist preserves matchhai:// for the public app and permits matchhai-qa:// only as an explicitly configured scheme.
- Matchroom branch operating-hours helper, seed regression, editor UI, and related checks passed. The provided screenshot issue is fixed at the source/test level.
- No physical-device screenshot retest was possible during this continuation. The production database is empty, so no venue branch exists there to exercise; no demo zone, wallet, receipt, or KYC exemption was copied into production.

## External integration state

| Integration | Result |
|---|---|
| VeevoTech SMS | Live request reached provider; blocked by provider low balance. Sender authorization and delivery remain unverified. |
| Better Auth | Production secret and origins configured; deploy and HTTP authentication smoke check pending. |
| Didit | Production key/workflow/webhook configuration present; webhook host/path matches source. No live verification session was started. |
| Resend | Production key/from configuration present; no email was sent. |
| Steam / FACEIT / PlayStation Network / Antideo | Production variables present by name; no authenticated provider call was made in this pass. |
| Push notifications | Delivery feature flag remains 0; no push was sent. |
| PostHog | No production event was emitted during this pass. |

## Remaining steps

1. The Founder must replenish VeevoTech SMS balance and confirm sender authorization with VeevoTech before another OTP. No retry is included in this work.
2. Before enabling production PayFast initiation, configure the additional required Hosted Checkout values `PAYFAST_PRODUCTION_MERCHANT_NAME`, `PAYFAST_PRODUCTION_PROCESS_CODE`, `PAYFAST_PRODUCTION_SIGNATURE`, `PAYFAST_PRODUCTION_VERSION`, and `PAYFAST_PRODUCTION_TXNDESC`. The four provisioned merchant credential/endpoint values remain present and were not replaced.
3. After a verified Founder production account and venue exist, explicitly set `PAYFAST_PRODUCTION_ACCOUNT_ALLOWLIST` and `PAYFAST_PRODUCTION_VENUE_ALLOWLIST` to those exact records, then release only the required bounded PayFast gates before Founder-controlled genuine transaction testing.

## Post-deployment verification update

- Production deployment completed to `graceful-ant-859`; the App Links package correction was also deployed after review and dry-run typechecking.
- `/.well-known/assetlinks.json` returns HTTP 200 and names `com.ovaisto.matchhai.founderqa` with one SHA-256 signing fingerprint. The package is restricted to the existing QA and Founder QA identifiers; malformed fingerprints and unknown packages are rejected.
- Better Auth `GET /api/auth/get-session` returns HTTP 200. Didit webhook `POST /kyc/didit/webhook` with an unsigned empty JSON body returns HTTP 401, confirming invalid signatures are rejected.
- Production schema exposes 57 application tables and the function spec lists 755 functions. The `users`, `walletTransactions`, and `paymentReceipts` tables have no documents. No synthetic or customer data was seeded.
- All eight PayFast production initiation gates were checked by name and remain `0`, including OPEN-010, OPEN-011, production, pilot, token, hosted checkout, IPN, and withdrawals.
- The four provisioned production merchant credential/endpoint variables remain present and unchanged. The implementation also requires the five Hosted Checkout fields listed above; they are currently absent. Both payer and venue allowlists are absent, and the production user table is empty. These gaps prevent a complete Founder payment path, so the production gates were intentionally kept closed.
- The standalone internal APK completed under `founder-production-qa`; EAS build ID `65570bf0-44af-45a3-be28-d741238a27d2`, package `com.ovaisto.matchhai.founderqa`, version `1.0.1` / version code `1`. Local artifact: `deliverables/Matchhai-Founder-QA-Production-2026-12-17.apk` (137,861,654 bytes; SHA-256 `9E8765A0B49CB8D41C4C816F0B08F3563A59EDEA11DFAD39B5D92D7C9C3C9DD5`).
- APK badging and the embedded JS bundle were inspected: the application name and package match the isolated QA profile; the bundle contains the exact `graceful-ant-859.convex.cloud` and `.convex.site` URLs; the manifest includes the production site App Link host.
- EAS reports the signing certificate SHA-256 as `81:68:9C:EB:8D:59:6E:AD:52:53:C3:75:7C:CE:AB:5B:E3:A8:5E:9D:8E:CD:56:49:10:20:CD:07:8B:DC:AD:4F`. The live production Asset Links document returns HTTP 200 for `com.ovaisto.matchhai.founderqa` with the same fingerprint. The public store application identifiers and public EAS production profile were not changed.
- The release candidate was committed on `feature/task10-final-delivery` at `c4b80069cc41d4ff208558d88e7e2f09cb1c4ae8`; EAS build metadata records base commit `addead0a6f3629e5984b9040922bdf8262889a1f`, with the candidate worktree snapshot uploaded for the build.
- VeevoTech returned `LOW_BALANCE` on the single authorized OTP attempt. A production Founder account and venue allowlist are therefore still unavailable, and the production PayFast initiation gates remain closed. No payment was initiated.
