# Autonomous QA Execution Log

## 2026-12-17 — production continuation

| Check | Result |
|---|---|
| Production Convex data inspection | graceful-ant-859 had no tables/documents before deployment. |
| Production env audit | Development bypasses and payment mock values disabled per source parsers; obsolete seed/QA-only production settings removed. |
| Better Auth secret | Fresh 384-bit value provisioned; verified present and newline-free without recording its value. Previous value was replaced after an accidental terminal-output disclosure. |
| Founder admin email | Corrected from demo QA identity to documented production email ovais@matchhai.com. |
| Production deploy dry-run | Exact deployment selected; schema validation and dry-run completed; no production mutation. |
| Convex regression | 63 files, 818 passed. |
| Jest unit | 70 suites, 498 passed. |
| Jest UI | 20 suites, 99 passed. |
| Jest security | 19 suites, 97 passed, 17 todo. |
| Didit callback schemes | 7 tests passed for default callback, QA callback, malformed scheme rejection, and legacy path normalization. |
| Operating-hours issue | Helper, fixture seed, and editor coverage passed; production DB has no branch to run a live retest against. |
| VeevoTech OTP | One authorized request returned sanitized LOW_BALANCE; no SMS delivered; no retry. |
| PayFast | Production credentials/endpoints verified by prior redacted audit; all production gates remain closed; no transaction initiated. |
| APK | Dedicated production QA profile added and Expo config resolves to unique QA package/scheme; final build pending deployment verification. |

## Evidence handling

The screenshots supplied in the Founder’s request remain the source evidence for the reported registration and Matchroom operating-hours defects. Automated regressions were recorded above. No new physical-device screenshot was captured during this run.

## 2026-12-17 production QA continuation

- After Founder recharge confirmation, one VeevoTech production OTP was sent on the Mobilink route; Founder supplied the received code and production verification succeeded for the masked phone. No second SMS, signup session, or full registration UI pass is claimed.
- Founder-authorized provisional PayFast production fields are configured and source-format validated: merchant name `Matchhai`, process code `00`, generated random secret signature (length/charset checked without display), version `MATCHHAI-1.0.1`, transaction description `Matchhai Gaming and Esports Payment`. Ali/provider convention confirmation remains outstanding.
- Exact non-secret application URL, app-scheme, trusted-origin and Didit callback/webhook values are recorded in `qa/PRODUCTION_QA_CONTINUATION_2026-12-17.md`; secrets remain omitted. All eight production payment gates remain off.
- Full TypeScript passed; full Jest passed (112 suites, 705 passed, 43 existing TODO); full Convex passed (64 files, 820 passed). npm production dependency audit is pending.
- No Android device was available. No device journey or screenshot acceptance is claimed. No new APK was built. Existing Founder QA APK remains the candidate artifact.
- Production acceptance zones were not provisioned because no real verified Zone owner exists. The deployment-safe audited idempotent provisioner remains ready and no production reset/synthetic financial data was used.
- Steam/FACEIT read-only lookups passed previously; Didit and Resend endpoint GETs returned 200 previously. PSN profile lookup, Antideo phone request, push delivery, PostHog event and Sentry runtime remain unverified; see handover for exact scope.

- Production dependency audit exited 0 at the requested critical threshold; detailed audit still reports 10 high and 49 moderate findings (59 total). Several fixes require major Expo/React Native or other dependency changes; no unverified package rewrite was applied. Security remediation and native validation remain open.

Production provenance addendum (2026-12-17): committed source revision `8d3017bb2a1f4ba00c7683606c535bb3064a05f2` and deployed it to explicitly selected `prod:graceful-ant-859`; Convex typecheck and schema validation passed, and the deployment finalized. Re-read all eight production initiation/authorization flags: `0`. Existing APK build `65570bf0-44af-45a3-be28-d741238a27d2` was retained; local APK SHA-256 matches `9E8765A0B49CB8D41C4C816F0B08F3563A59EDEA11DFAD39B5D92D7C9C3C9DD5`. No device/runtime check or new EAS build occurred.

## 2026-12-18 Didit synthetic-delivery and recovery check

- Founder screenshot shows Didit Live `Matchhai Production Graceful` v3 `status.updated` synthetic test delivery received HTTP 200 in 712 ms. The sample has `metadata.test_webhook: true`, a test vendor value, and a workflow different from the configured live KYC workflow; Didit states test events do not change a real session.
- Didit webhook-list API still shows the preserved legacy destination enabled/healthy with 3 deliveries and 0 failures. Graceful remains enabled with the expected URL/version/event and matching redacted secret suffix, but its delivery counter remains 0. Thus the screenshot is delivery UI evidence; provider metrics have not recorded a Graceful delivery.
- Read-only Convex query on `graceful-ant-859` found zero durable receipt rows for the sample session, zero verification rows for that sample session, and zero verification rows for the sample vendor value. This is the expected isolation behavior because the event is outside the configured workflow and returns 200 without a durable user-event receipt. Given the screenshot's signature header and 200 response, signature validation is consistent with the deployed handler path (invalid signatures return 401); no production request log was available for independent HMAC confirmation.
- Read-only production query for Didit session #68 found one linked verification row and an associated user row, both `in_progress`. No identity or KYC data was written. This establishes a stored session/profile link, not that the associated profile is Mubeen's authenticated Better Auth account; perform that check only after his normal sign-in/OTP flow.
- The existing Expo public status endpoint returned HTTP 200 (`packager-status:running`); Metro/tunnel were not restarted.
- Reran `npx vitest run convex-test/registrationOptionalGamingLinks.test.ts`: 1 file / 4 tests passed for neither Steam nor FACEIT, Steam only, FACEIT only, and both. This remains automated regression evidence only; `adb` is not installed here, so real phone OTP, partial-account retry, and dashboard acceptance were not performed.
- Remaining runtime gates: genuine Didit event and replay/deduplication; authenticated Mubeen account match/status refresh/dashboard; four phone-level optional Steam/FACEIT registration paths; FCM recipient delivery; authenticated Support AI chat/retrieval; and app-originated Sentry/PostHog QA events. No APK or store/OTA release was created.

## 2026-12-18 Expo production-startup recovery

- Corrected the candidate's ignored local `.env.local` to match the non-secret values in EAS `founder-production-qa`: production deployment class/environment, `graceful-ant-859` Convex cloud/site, production allowlist, Founder QA variant/scheme, and closed OTP/KYC and PayFast gates. Effective touch-debug flag was set to `0` for Metro because the parent environment had exported `1`.
- Expo config resolved to `Matchhai Founder QA`, scheme `matchhai-qa`, and package `com.ovaisto.matchhai.founderqa`. Android bundle compilation completed. Metro remains running from `D:\matchhai_payfast-task10-candidate`; public tunnel `exp://klhcewy-ovaisto-8081.exp.direct` was unchanged and its `/status` endpoint returned HTTP 200.
- User confirmed Expo Go renders the login/home screen. This is app startup evidence from the user's device; it does not confirm login, Mubeen's dashboard, all 79 prior logs, or device-side logs. No ADB device was attached to this host for logcat capture.
- No security guard, production record, APK, store release, or OTA release was modified or created. The existing Metro process was retained after correction.

## 2026-12-18 Expo Go sign-in origin correction

- User-side sign-in failed with `Invalid origin`. Graceful production logs identified the failing request origin as `exp://klhcewy-ovaisto-8081.exp.direct`; the QA app scheme alone did not cover Expo Go's tunnel origin.
- Added only that exact active tunnel origin to the existing production `TRUSTED_ORIGINS` allowlist. Existing `matchhai://`, `matchhai-qa://`, Matchhai web, and Graceful origins were retained. OTP, KYC, and payment controls were not changed.
- Set Better Auth's `baseURL` from the existing production Convex site URL. The subsequent production probe using the exact Expo Go `Origin` reached ordinary credential validation (`INVALID_EMAIL_OR_PASSWORD`) rather than an origin rejection. A later auth log showed normal user-not-found handling and no missing-base-URL warning.
- Verification used only a generated nonexistent QA email and random password; no real account, OTP, session, or user record was used. Convex deployment to `prod:graceful-ant-859` completed successfully. Actual Mubeen sign-in and dashboard/KYC status remain pending his retry.

## 2026-12-18 Same-account session refresh dashboard remount fix

- User confirmed the existing account can sign in after the Expo Go trusted-origin fix, but reported the dashboard repeatedly reloading.
- Metro showed repeated `PlayerDashboard` mount/unmount cycles without dashboard-query failures. Mubeen's screenshots then identified the direct trigger: the dashboard's focused KYC status refresh called `refreshUser()`, which raised the blocking profile loader, unmounted the dashboard, then triggered the KYC refresh again when the screen remounted. The prior same-session foreground fix did not cover this explicit profile-refresh path.
- Changed `refreshUser()` to keep an already hydrated profile mounted while re-reading it. It still blocks when no matching profile is loaded or the authenticated identity differs. The existing authenticated KYC refresh continues to fetch provider status only for the current user's own linked verification; OTP, KYC, session validation, and profile authorization are unchanged.
- Mubeen's screenshot confirms the prior behavior: his dashboard profile appeared with KYC pending, followed by the app-wide loader. This does not establish that Didit session #68 belongs to the signed-in Better Auth identity. No KYC record was modified.
- Added focused helper coverage for same identity, changed identity, and initial restoration. After the focused KYC-refresh fix, `npx jest __tests__/ui/AuthContextBootstrap.test.tsx --runInBand --testTimeout=20000`: 4/4 passed; `npm run typecheck` passed. Device confirmation that the dashboard remains stable and an authenticated Didit result are still pending.
- The existing Metro process and tunnel remain active (`exp://klhcewy-ovaisto-8081.exp.direct`). No backend deployment, APK, store release, or OTA release is needed or made for this client-only fix.
- Production startup/tunnel stayed in the existing Metro process (`exp://klhcewy-ovaisto-8081.exp.direct`); no deployment, APK, store release, or OTA release was made for this client-only fix. Dashboard stability on Mubeen's device is not yet confirmed.

## 2026-12-18 Steam URL and production signup failures

- User supplied phone screenshots showing Steam lookup failure for a non-shareable/malformed profile path and signup failing in `users:create` (Convex request ID `7666f2076350f64`) before preferences or optional links were saved.
- Steam handling now passes the full URL to the backend, accepts public Steam `/id/{vanity}` and `/profiles/{17-digit SteamID64}` forms, and gives a specific correction for the private `/my` shortcut. Updated the screen instructions and added parser regression cases for valid vanity/ID and malformed/private URLs.
- `npx vitest run convex-test/steamProfileInput.test.ts convex-test/registrationOptionalGamingLinks.test.ts`: 2 files, 12 tests passed. This verifies local parsing plus all four optional Steam/FACEIT combinations, including existing auth retry/idempotency and OTP enforcement coverage; it does not verify live Steam API access or real-phone signup.
- The screenshot's Convex request ID did not yield historical server detail through the available `convex logs --history` CLI session. The profile mutation source and schema were checked; optional values are stripped by Convex serialization and the focused tests pass. Do not claim the production signup defect is fixed until the exact server exception is identified and a normal phone signup/retry succeeds.
- Deployed the reviewed Steam parser change to production deployment `graceful-ant-859`; deployment typecheck and schema validation completed. No production user data was changed, OTP/KYC safeguards remain enabled, and the existing Expo tunnel remains at `exp://klhcewy-ovaisto-8081.exp.direct`.
