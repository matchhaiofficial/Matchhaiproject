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
2. Before enabling production PayFast initiation, resolve and configure the additional required Hosted Checkout values `PAYFAST_PRODUCTION_MERCHANT_NAME`, `PAYFAST_PRODUCTION_PROCESS_CODE`, `PAYFAST_PRODUCTION_SIGNATURE`, `PAYFAST_PRODUCTION_VERSION`, and `PAYFAST_PRODUCTION_TXNDESC`. The exact formats, code references, documentation status, and provider/Founder actions are recorded in the continuation findings below. The four provisioned merchant credential/endpoint values remain present and were not replaced.
3. After a genuine, fully verified production Zone account exists, provision the clearly labeled acceptance-testing venues from the approved resource inventory using the dedicated production-only audited/idempotent fixture operation. Do not create a synthetic owner. The Founder has rejected extra pilot payer/venue allowlists, payment amount ceilings, cumulative budget caps, and attempt-count caps; none should be configured or reintroduced. Normal authorization, verification, immutable quote, duplicate-prevention, provider, fraud, global kill-switch, and operational kill-switch controls remain required.

## Post-deployment verification update

- Production deployment completed to `graceful-ant-859`; the App Links package correction was also deployed after review and dry-run typechecking.
- `/.well-known/assetlinks.json` returns HTTP 200 and names `com.ovaisto.matchhai.founderqa` with one SHA-256 signing fingerprint. The package is restricted to the existing QA and Founder QA identifiers; malformed fingerprints and unknown packages are rejected.
- Better Auth `GET /api/auth/get-session` returns HTTP 200. Didit webhook `POST /kyc/didit/webhook` with an unsigned empty JSON body returns HTTP 401, confirming invalid signatures are rejected.
- Production schema exposes 57 application tables and the function spec lists 755 functions. The `users`, `walletTransactions`, and `paymentReceipts` tables have no documents. No synthetic or customer data was seeded.
- All eight PayFast production initiation gates were checked by name and remain `0`, including OPEN-010, OPEN-011, production, pilot, token, hosted checkout, IPN, and withdrawals.
- The four provisioned production merchant credential/endpoint variables remain present and unchanged. The implementation also requires the five Hosted Checkout fields listed above; they are currently absent. Production has no registered users. Founder-rejected payer/venue allowlists and payment caps are not required. Missing checkout values and outstanding financial/provider checks prevent a complete Founder payment path, so all production initiation gates remain closed.
- The standalone internal APK completed under `founder-production-qa`; EAS build ID `65570bf0-44af-45a3-be28-d741238a27d2`, package `com.ovaisto.matchhai.founderqa`, version `1.0.1` / version code `1`. Local artifact: `deliverables/Matchhai-Founder-QA-Production-2026-12-17.apk` (137,861,654 bytes; SHA-256 `9E8765A0B49CB8D41C4C816F0B08F3563A59EDEA11DFAD39B5D92D7C9C3C9DD5`).
- APK badging and the embedded JS bundle were inspected: the application name and package match the isolated QA profile; the bundle contains the exact `graceful-ant-859.convex.cloud` and `.convex.site` URLs; the manifest includes the production site App Link host.
- EAS reports the signing certificate SHA-256 as `81:68:9C:EB:8D:59:6E:AD:52:53:C3:75:7C:CE:AB:5B:E3:A8:5E:9D:8E:CD:56:49:10:20:CD:07:8B:DC:AD:4F`. The live production Asset Links document returns HTTP 200 for `com.ovaisto.matchhai.founderqa` with the same fingerprint. The public store application identifiers and public EAS production profile were not changed.
- The release candidate was committed on `feature/task10-final-delivery` at `c4b80069cc41d4ff208558d88e7e2f09cb1c4ae8`; EAS build metadata records base commit `addead0a6f3629e5984b9040922bdf8262889a1f`, with the candidate worktree snapshot uploaded for the build.
- VeevoTech returned `LOW_BALANCE` on the single authorized OTP attempt. The Founder will arrange recharge; no retry was sent. A genuine production account and verified venue owner therefore do not yet exist. The production PayFast initiation gates remain closed. No payment was initiated.

## Founder continuation findings — 2026-12-17

### Production configuration confirmation

The current `graceful-ant-859` deployment was read without printing secrets. The exact non-secret values are:

| Variable | Current production value |
|---|---|
| `APP_BASE_URL` | `https://matchhai.com` |
| `EXPO_PUBLIC_APP_SCHEME` | `matchhai` |
| `EXPO_PUBLIC_APP_WEB_URL` | `https://matchhai.com` |
| `TRUSTED_ORIGINS` | `matchhai://,matchhai-qa://,https://matchhai.com,https://graceful-ant-859.convex.site` |
| `EXPO_PUBLIC_SUPER_ADMIN_EMAIL` | `ovais@matchhai.com` |
| `DIDIT_CALLBACK_URL` | `matchhai://` |
| `DIDIT_WEBHOOK_URL` | `https://graceful-ant-859.convex.site/kyc/didit/webhook` |

The active production Better Auth secret is the fresh 48-byte OS-random replacement (64 Base64URL characters). It differs from the available local environment values. The prior exposed value was rotated and is no longer active. The current development deployment has no comparable Better Auth secret configured. No secret value or fingerprint is recorded here.

### Hosted Checkout fields still missing

All five are absent from production. Source validation requires a nonempty, already-trimmed value, rejects control characters, and applies the maximum lengths below. The original PayFast PDFs/email attachments are not present in this release-candidate checkout; the existing provider review and contract register were reviewed. They do not provide the exact production values.

| Configuration name | Required value/format and purpose | Source reference | Present in supplied PayFast documentation? | Intervention |
|---|---|---|---|---|
| `PAYFAST_PRODUCTION_MERCHANT_NAME` | PayFast-confirmed merchant display name; 1–128 characters. Sent as `MERCHANT_NAME`. | `convex/payfastTokenAction.ts:340,370` | No exact production value. | Founder must enter the merchant name confirmed on the activated account; ask PayFast only if the console/activation record does not show it. |
| `PAYFAST_PRODUCTION_PROCESS_CODE` | Exactly `00` or `000` (maximum 3 characters). Sent as `PROCCODE`. | `convex/payfastTokenAction.ts:338-339,371` | The guide contains conflicting success-code descriptions (`000` versus `000 OR 00`), not the account-specific selection. | PayFast confirmation is required before choosing the production value. |
| `PAYFAST_PRODUCTION_SIGNATURE` | 1–128 trimmed, control-free characters. Sent as `SIGNATURE`; the guide describes it as a random string distinct from the callback validation hash. | `convex/payfastTokenAction.ts:341,373` | The random-string description is present; no production value or generation/rotation convention is supplied. | Founder can generate and store it after PayFast confirms the expected convention; no account-specific value is currently available. |
| `PAYFAST_PRODUCTION_VERSION` | 1–128 trimmed, control-free characters. Sent as `VERSION`. | `convex/payfastTokenAction.ts:342,373` | No exact version or supported format/value is identified. | PayFast must confirm the supported production version. |
| `PAYFAST_PRODUCTION_TXNDESC` | 1–256 trimmed, control-free characters. Human-readable transaction description sent as `TXNDESC`. | `convex/payfastTokenAction.ts:343,374` | No approved Matchhai description/value is supplied. | Founder can select the business-facing description; PayFast confirmation is not otherwise required by the reviewed material. |

The four existing merchant credential/endpoint settings remain present: merchant ID `795495`, token endpoint `https://ipg1.apps.net.pk/Ecommerce/api/Transaction/GetAccessToken`, hosted form endpoint `https://ipg1.apps.net.pk/Ecommerce/api/Transaction/PostTransaction`, and secured key (presence confirmed without showing its value). They were not rewritten.

### Pilot safeguards reconciled

The source previously enforced two ID allowlists, a zero-balance/dedicated payer with no earlier wallet/payment history, PKR 100 per transaction, PKR 500 cumulative gross, and five total attempts. Those Founder-rejected pilot-only limits were removed from the production reservation path. Informational reservation totals remain for audit and are not ceilings. Normal authenticated ownership, full KYC, active non-demo player/account status, active venue, server-owned quote/amount consistency, provider-attempt uniqueness, request-key idempotency, immutable financial records, explicit production deployment checks, all global gate flags, and the independent operations kill switch remain. The code was incrementally deployed to `graceful-ant-859` and completed successfully. The eight production initiation gates remain closed; no payment was initiated or enabled. Focused PayFast and acceptance-provisioner tests passed (11/11), and TypeScript typecheck passed.

### Production gaming-zone fixture

Approved inventory reference: two gaming zones/branches, 35 Regular PC, 27 Premium PC, and 14 PS5 resources, with the established PKR 3/PKR 5 hourly fixture prices. The production-only, audited, idempotent provisioning mutation is deployed but has not been executed. Production currently has no users, and the schema requires `zones.ownerUid` to reference a real user. The Founder’s forthcoming Player registration cannot safely be repurposed as a Zone owner. No synthetic owner/session, fake KYC/OTP status, wallet balance, or receipt was created. A genuine, fully phone- and identity-verified Zone owner and the exact preapproved zone/branch metadata are prerequisites for the provisioning run. No database reset or import was performed.

### Integration runtime checks

| Integration | Actual result |
|---|---|
| Steam | Production action completed a read-only public profile lookup successfully; returned profile data was suppressed. |
| FACEIT | Production action completed a read-only CS2 public profile lookup successfully; returned profile data was suppressed. |
| PlayStation Network | `PSN_NPSSO` is configured. No account-auth exchange/profile lookup was run because it would use the Founder’s private PSN credential and the production user/profile to verify against does not exist yet. Runtime verification remains pending. |
| Didit | Authenticated read-only `GET /v3/workflows/` returned HTTP 200; the configured workflow ID matched a `published` workflow. No verification session was created. The production webhook rejected an unsigned empty request with HTTP 401. |
| Resend | Read-only `GET /domains` returned HTTP 200; one configured domain was returned and verified. No email was sent. |
| Antideo | API key is configured. No phone-number request was made because the endpoint requires a user number and may incur usage; runtime validation remains pending. |
| SMS / VeevoTech | The one previous send returned `LOW_BALANCE`. No retry pending Founder recharge confirmation. |
| Push / Firebase | `MATCHHAI_ENABLE_PUSH_DELIVERY=0`; no FCM service-account credential is configured and no production push device/session was available. No push was sent; delivery remains unverified. |
| PostHog | No valid project token is present in the production Convex environment or built Founder APK, so client/server event capture is disabled. No event was emitted. |
| Sentry | The repository adapter is a stub and the production Founder APK contains no DSN; no Sentry runtime reporting is active. |
| Better Auth | Production session endpoint returned HTTP 200. |
| Easypaisa | Retired and disabled in production; no request was sent. |

### Founder APK and runtime limit

The existing build is EAS build `65570bf0-44af-45a3-be28-d741238a27d2`, profile `founder-production-qa`, Android internal, package `com.ovaisto.matchhai.founderqa`, version `1.0.1` / code `1`. Direct APK download: https://expo.dev/artifacts/eas/eZIdIwo5qPOcZjDRC7qxe64y5zn3DKu-pWW-vXV_XZ0.apk. Local artifact SHA-256 remains `9E8765A0B49CB8D41C4C816F0B08F3563A59EDEA11DFAD39B5D92D7C9C3C9DD5`. The package, App Link host, and embedded production Convex URLs were inspected. ADB found only `emulator-5554`, which is unauthorized; no physical device is connected. Therefore standalone startup and registration, zone discovery, Matchroom, booking, and Team Challenge flows could not be exercised at runtime. Production also has no genuine user or zone fixture. No new EAS build was started, and the public store applications remain untouched.

### Remaining production acceptance state

- **Payment initiation: BLOCKED and disabled.** PayFast checkout values, provider/financial contract checks, and genuine Founder verification remain outstanding. All production gates are off.
- **Zone discovery and booking: BLOCKED.** Requires the real, verified production Zone owner and the dedicated audited provisioner; no fake owner or user will be created.
- **OTP: BLOCKED.** Founder must recharge VeevoTech and confirm before any retry.
- **APK runtime acceptance: BLOCKED.** Requires an authorized Android device/emulator plus the real registered/verified account and zones.
- **Provider integration status: PARTIAL.** Steam, FACEIT, Didit, Resend, and Better Auth passed the stated read-only/runtime checks; PSN, Antideo, SMS delivery, Push, PostHog, and Sentry remain as described above.

## 2026-12-17 continuation — production OTP, checkout configuration, and final regression

This entry supersedes the earlier OTP and missing Hosted Checkout field status below. Target remains `graceful-ant-859`; source workspace is `D:\matchhai_payfast-task10-candidate`, branch `feature/task10-final-delivery`.

### VeevoTech OTP

After the Founder confirmed the recharge, one production SMS request was sent to the Founder-provided number using the selected Jazz/Mobilink route. The provider accepted the request; the Founder supplied the received six-digit code and the production `phoneOtp:verifyPhoneOtp` action returned verified for the masked number. The code and full number are not recorded. No second send occurred. This verifies SMS delivery and backend OTP confirmation, but does not create a registration account or verify the full signup UI. The Founder reports no Android device is available, so registration UI and Didit journeys remain untested.

### PayFast production Hosted Checkout configuration

All five previously missing fields are now set on `graceful-ant-859`. The Founder explicitly authorized the provisional values pending Ali's response; do not treat the values as provider-confirmed.

| Variable | Current value / format | Purpose and source reference | Existing supplied docs | Provider / Founder action |
|---|---|---|---|---|
| `PAYFAST_PRODUCTION_MERCHANT_NAME` | `Matchhai` (plain text, max 128 chars) | Hosted form `MERCHANT_NAME`; `convex/payfastTokenAction.ts:340,370` | Account-specific material did not establish an exact display-name convention; Founder authorized this provisional value. | Ali confirmation pending; Founder may revise if Ali responds. |
| `PAYFAST_PRODUCTION_PROCESS_CODE` | `00` (source accepts `00` or `000`) | Hosted form `PROCCODE`; `convex/payfastTokenAction.ts:338-339,371` | No account-specific confirmation found in reviewed material. | Ali confirmation pending; value explicitly provisionally authorized by Founder. |
| `PAYFAST_PRODUCTION_SIGNATURE` | Present; 64-character Base64URL CSPRNG value, kept secret | Hosted form `SIGNATURE`; `convex/payfastTokenAction.ts:341,373` | Supplied docs do not establish this checkout-field convention or a test vector. | Ali must confirm whether a merchant-specific value/signing convention is required; current random value is only provisional and must not be treated as provider-validated. |
| `PAYFAST_PRODUCTION_VERSION` | `MATCHHAI-1.0.1` (plain text, max 128 chars) | Hosted form `VERSION`; `convex/payfastTokenAction.ts:342,373` | No account-specific format was identified. | Ali confirmation pending; provisional value authorized. |
| `PAYFAST_PRODUCTION_TXNDESC` | `Matchhai Gaming and Esports Payment` (plain text, max 256 chars) | Hosted form `TXNDESC`; `convex/payfastTokenAction.ts:343,374` | No account-specific description text was identified. | Ali confirmation pending; provisional value authorized. |

All values pass the source's required/non-whitespace/control-character/length checks. The signature was inspected without displaying it. This verifies configuration shape, not PayFast acceptance. Existing merchant ID `795495`, secured key, token endpoint `https://ipg1.apps.net.pk/Ecommerce/api/Transaction/GetAccessToken`, and form endpoint `https://ipg1.apps.net.pk/Ecommerce/api/Transaction/PostTransaction` are present. The production initiation/authorization gates (OPEN-010, OPEN-011, provider, pilot, token, Hosted Checkout, IPN, withdrawals) all remain `0`; no real payment was initiated.

Production non-secret application settings were read from the target: `APP_BASE_URL=https://matchhai.com`; `EXPO_PUBLIC_APP_SCHEME=matchhai`; `EXPO_PUBLIC_APP_WEB_URL=https://matchhai.com`; `TRUSTED_ORIGINS=matchhai://,matchhai-qa://,https://matchhai.com,https://graceful-ant-859.convex.site`; `EXPO_PUBLIC_SUPER_ADMIN_EMAIL=ovais@matchhai.com`; `DIDIT_CALLBACK_URL=matchhai://`; `DIDIT_WEBHOOK_URL=https://graceful-ant-859.convex.site/kyc/didit/webhook`. No secrets were displayed. The production Better Auth secret replacement remains unique to production; the previously exposed secret was replaced and is not active.

### Testing and runtime boundaries

- TypeScript: passed (see current continuation command record).
- Full Jest: 112 suites passed; 705 passed, 43 existing TODO.
- Full Convex/Vitest: 64 files, 820 passed; serial thread pool, 522.18 seconds.
- Focused production zone and PayFast pilot tests: 2 files, 7 passed (also included in the full Convex count).
- Dependency audit: pending result in the current continuation.
- No connected Android device was available. No fresh install, standalone launch, screen capture, end-to-end registration, Didit, booking, Matchroom, or Team Challenge workflow can be claimed as device-verified. Existing production QA APK remains the current artifact; no EAS build was started.
- The idempotent production-zone provisioner is deployed and test-covered, but was not run: production has no real verified Zone owner. It requires a real authenticated, phone-verified and Didit-verified owner. No synthetic user, resource data, wallet balance, receipt, or verification exemption was inserted; production data was not reset.

### Integration evidence carried forward

Steam and FACEIT read-only lookups previously passed. PSN has configured credential names, but no account-specific profile lookup was run. Didit workflow endpoint GET returned 200 in the previous pass; no verification session or webhook was run. Resend domains GET returned 200; no email was sent. Antideo credentials are configured, but no phone check was called. Push delivery stays disabled and has no verified FCM runtime delivery. PostHog has no configured project token and no event was sent. Sentry adapter is a stub without a configured DSN. Support AI/embedding configuration was not runtime-tested. Easypaisa remains retired/disabled. These are configuration/read-only checks, not successful end-to-end user flows.

### Remaining Founder/provider actions

1. Provide a connected Android device when UI acceptance is expected; manually register and complete genuine Didit verification.
2. Supply/confirm a real verified Zone owner and official venue metadata before running the idempotent production acceptance-zone provisioner.
3. Obtain Ali/PayFast confirmation of merchant display name, process code, SIGNATURE convention, VERSION, and description. The five current values are explicitly provisional.
4. Resolve written production method entitlement, amount/receipt binding, refund/reversal and settlement/fee evidence before opening any payment gate. Founder manually authorizes any genuine payment.
5. Request PostHog project token and platform push credentials if those integrations are in scope.

Public Play Store and App Store applications remain untouched.

Security audit addendum (2026-12-17): `npm audit --omit=dev --audit-level=critical` exited 0 because there are no critical findings, but the complete report contains 59 findings: 10 high and 49 moderate. Several proposed remediations require major Expo/React Native/Jest/PostHog changes or have no compatible fix in the current dependency graph. No automatic dependency rewrite was applied. Treat dependency remediation and native regression/build validation as an outstanding release security item; this does not alter the currently closed payment gates.

### Commit and production deployment provenance

- Committed the approved source/tests/docs as `8d3017bb2a1f4ba00c7683606c535bb3064a05f2` on `feature/task10-final-delivery`.
- Deployed that committed Convex source to the explicitly selected `prod:graceful-ant-859` target, with deployment audit message `8d3017b production QA source provenance`. Convex typecheck and schema validation passed; deployment finalized successfully. No indexes were deleted. Production initiation gates were re-read afterward and all eight remain `0`.
- The delivery APK remains build `65570bf0-44af-45a3-be28-d741238a27d2`, profile `founder-production-qa`, package `com.ovaisto.matchhai.founderqa`, version `1.0.1` / code `1`. Direct download: https://expo.dev/artifacts/eas/eZIdIwo5qPOcZjDRC7qxe64y5zn3DKu-pWW-vXV_XZ0.apk. Local copy SHA-256: `9E8765A0B49CB8D41C4C816F0B08F3563A59EDEA11DFAD39B5D92D7C9C3C9DD5` (137,861,654 bytes). No new EAS build was started because no native or frontend fix was required. No Android device was available for runtime verification.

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
### Final Founder QA build and integration correction — 2026-12-18

This update supersedes earlier statements in this report and the tracker that describe the code-1 APK as the final artifact, say the Production FCM variable or Sentry build variables are absent, or say the A32 is awaiting pairing. It records the final build and limited device evidence; it does not change canonical payment acceptance statuses.

#### Build and device evidence

- Candidate branch `feature/task10-final-delivery` source commit: `d67a5cd9e2e422805947b6ab506875f9ed24423e` (pushed to `origin`). EAS build: `810975d0-8d07-4c3e-8bf2-435f900ac45d`, profile `founder-production-qa`, Production environment, version `1.0.1`, versionCode `2`.
- Direct APK: https://expo.dev/artifacts/eas/CSM-RCCOy7NBFngTnAcRU4TNFZgvx8HTDZV4Lvmnguo.apk
- Local copy: `deliverables/founder-production-qa-1.0.1-code2.apk`; 142,371,610 bytes; SHA-256 `34BF40FB7DDC6443FF87AE28A4E57B71FBAB0EC715306EA0C71BD8800D1A120D`.
- Android package/version and embedded bundle verified: `com.ovaisto.matchhai.founderqa`, `1.0.1` / code `2`, `assets/index.android.bundle` present. `zipalign -c 4` passed. Host-side `apksigner` could not run because this host has no Java runtime; Android Package Manager accepted the APK as an in-place update to the already installed Founder QA package, so signer compatibility with that package was accepted by Android.
- Installed with `adb install -r` to Samsung Galaxy A32 `SM-A325F`, Android 13/API 33, over ADB Wireless. No uninstall or app-data reset occurred. Cold launch succeeded; Player and Zone Admin login screens rendered; the role selector switched both ways; process remained alive. Recent device logcat contained no `FATAL EXCEPTION` or unhandled React Native error matches.
- Evidence archive: `artifacts/Matchhai-Founder-QA-Screenshots-2026-12-18-810975d0.zip`, 382,726 bytes; SHA-256 `FCDC42325787BEB538C9353187D2147DADE5EE07EBF0A654DD3CBF5B638E0929`. It contains Player and Zone Admin login captures and notes.
- Runtime scope was startup and role selection only. No credentials were submitted; no signup, OTP, KYC, booking, notification, payment, refund, withdrawal, or other Production mutation was attempted. This does not establish complete role journeys or founder acceptance.

#### Current integration and verification status

| Area | Verified | Remaining |
|---|---|---|
| PayFast | Production process code `00` was read back on `graceful-ant-859`. | Checkout, charges, refunds, withdrawals, and settlement remain gated; no transaction was run. |
| Firebase/FCM | `FCM_SERVICE_ACCOUNT_JSON` is present on Production; JSON structure was parsed without printing the value, and its project ID matches `matchhai-official`. | OAuth/token issuance and FCM send permission were not validated. Delivery remains off; no push was sent. The temporary QA Firebase app was not recreated. |
| Expo Notifications | Existing registration fallback code remains present. | No QA-package push token or delivery was verified; delivery remains off. |
| Sentry | Production EAS environment loaded the configured DSN and `SENTRY_AUTH_TOKEN`; the Founder QA profile has native auto-upload enabled and the EAS build finished. | This evidence does not confirm source maps appeared in the Sentry project or that a test event was received; no test exception was sent. |
| PostHog | Project 569505 previously showed one uniquely labeled QA smoke event with non-personal metadata. | No duplicate event was generated in this build. |
| Support AI | Worker source and privacy/redaction changes remain in the repository; Convex callback base targets Production. | Wrangler OAuth timed out before completing reauthentication. Worker deployment, secrets/bindings, and endpoint remain unverified; no endpoint was added to EAS, and no AI request was sent. |
| VeevoTech | Founder previously confirmed a successful recharge OTP flow. | No repeat recharge or financial operation was performed. |
| Didit, Steam, FACEIT, PSN, Resend, BetterAuth | Existing integration source/configuration and regression coverage remain present. | No new provider live handshake was run during APK QA; end-user acceptance remains pending where applicable. |

The Production and development payment gates remain closed. FCM delivery remains disabled. No Convex source deployment, public app update, store submission, or OTA release occurred in this final APK/device pass.

#### Automated regression and security status

- TypeScript typecheck passed.
- Full Jest: 114 suites passed; 723 passed; 43 TODO (766 total).
- Full Vitest: 65 files and 823 tests passed.
- Production dependency audit: 0 critical, 3 high, 45 moderate findings. No forced dependency upgrades were applied because the available remediation path required incompatible major-version changes.
- Source branch remains `feature/task10-final-delivery`; the build is tied to `d67a5cd9e2e422805947b6ab506875f9ed24423e`. QA APK and screenshot evidence are local delivery artifacts and are not committed to the repository.

No payment acceptance state was changed by these build, automated, or device checks.

### Support AI Worker deployment update — 2026-12-18

This update supersedes the preceding statement that Wrangler authentication and Worker deployment remain unverified. Cloudflare OAuth completed for the Matchhai account. A Wrangler dry run compiled 29.90 KiB (8.64 KiB gzip), and Worker `matchhai-support-ai` deployed successfully as version `833db401-75b5-4e9b-b361-31c6f0911add` at `https://matchhai-support-ai.matchhaiofficial.workers.dev`. Its configured callback remains `https://graceful-ant-859.convex.site/support/agentTools`.

Wrangler listed the Worker secret names `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_WORKERS_AI_API_TOKEN`, `DEEPSEEK_API_KEY`, and `SUPPORT_AI_SHARED_SECRET`; no secret values were read or printed. A no-credential POST to the deployed endpoint returned `401 Unauthorized` without invoking a model or Convex action. No valid identity token or support request was used, so matching/effective secret values, DeepSeek credentials, callback authorization, and a complete authenticated request remain unverified.

The EAS Production endpoint variable is still absent from the already built APK environment. Support AI therefore remains unavailable in that APK. The endpoint was intentionally not added and no replacement APK was built because an authenticated QA request and safe live-provider validation have not been completed. No production support data or AI request was sent.
