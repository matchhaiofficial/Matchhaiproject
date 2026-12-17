# Autonomous QA Coverage Matrix

**Updated:** 2026-12-17. Automated checks passed; production deployment and physical-device acceptance remain pending.

| Area | Automated evidence | Runtime status |
|---|---|---|
| Registration / phone normalization | Registration auth and phone utility tests; one provider request | UI contract passes; OTP delivery blocked by VeevoTech low balance. |
| Matchroom operating hours | Branch-hours unit tests, seed regression, editor UI test | Source fix passes; no production venue branch exists for live retest. |
| Booking / Matchroom / Team Challenge | Convex booking, matchroom funding, team challenge, notification, and settlement boundaries | Automated regression passes; production journeys await deployment and real accounts. |
| Wallet / payments | Intent preparation, receipts, refunds, reconciliation, wallet history, PayFast safety tests | Automated checks pass; no real payment initiated. |
| Super Admin / moderation / support | Admin access, report/block, support intake, and review boundary tests | Automated regression passes; production auth smoke check pending. |
| Production authentication | Better Auth secret, canonical URL, and trusted origins configured | Function deploy and HTTP smoke check pending. |
| Didit | Callback scheme allowlist tests; production endpoint/webhook configuration audit | No live KYC session or webhook delivery attempted. |
| Resend / gaming APIs / Antideo | Production configuration names present | Provider credentials not live-verified in this run. |
| Push / PostHog | Delivery disabled; no event emitted | No external delivery attempted. |
| Android QA APK | Expo config selects unique production QA package/scheme and production Convex URL | Build/signature/backend bundle inspection pending. |

## Regression counts

- Convex: 818 passed across 63 test files.
- Jest unit: 498 passed across 70 suites.
- Jest UI: 99 passed across 20 suites.
- Jest security: 97 passed across 19 suites; 17 are explicitly todo.
- Didit callback scheme: 7 passed.

## Manual / device evidence

The Founder-provided registration and Matchroom screenshots are retained as the reported defect evidence. No handset or emulator retest was available during this continuation. The prior candidate handover records the Android virtual device as unauthorized and no connected physical device; recheck availability when the APK is ready.

## 2026-12-17 production verification update

| Area | Automated / configuration evidence | Runtime status |
|---|---|---|
| Registration / SMS OTP | One production VeevoTech send accepted; received OTP verified on `graceful-ant-859`. | Backend OTP verified; signup UI/account creation still untested because no Android device is available. |
| PayFast Hosted Checkout | All five formerly missing fields configured with Founder-authorized provisional values and source format validated; all eight production initiation gates remain `0`. | No live transaction. Ali convention, method entitlement and financial evidence remain unresolved. |
| PayFast financial integrity | Full Convex suite passed 64 files / 820 tests, including quote binding, reconciliation, duplicate and one-time application coverage. | Simulated evidence only; genuine payment remains disabled. |
| Production zones | Dedicated audited/idempotent provisioning mutation deployed; tests cover real-owner verification gate and idempotent inventory. | Not executed; no real verified Zone owner exists. No reset or synthetic production data. |
| Steam / FACEIT | Prior read-only profile lookups passed. | No authenticated account ownership or gameplay flow verified. |
| PlayStation Network | Credential names configured. | No account-specific profile lookup. |
| Didit / Resend | Prior workflow/domain endpoint GET checks returned 200. | No Didit verification session/webhook or email send. |
| Antideo | Credential configured. | No phone reputation request. |
| Push / PostHog / Sentry | Push remains disabled; PostHog project token absent; Sentry adapter stub/DSN absent. | No push/event/monitoring delivery. |
| APK | Existing production-targeted Founder QA APK retained; no rebuild. | No device available; no installation or end-to-end UI verification. |
| Regression | TypeScript passed; Jest 112 suites / 705 pass / 43 existing TODO; Convex 64 files / 820 pass. | `npm audit --omit=dev --audit-level=critical` pending. |

| Dependency security | `npm audit --omit=dev --audit-level=critical` returned no critical findings, but reports 10 high and 49 moderate advisories (59 total). | No bulk update applied: fixes include major native/runtime/toolchain upgrades and no-fix entries. Resolve and validate before broad release readiness; payment gates remain off. |

- Committed production continuation revision `8d3017bb2a1f4ba00c7683606c535bb3064a05f2`; explicit deployment to `graceful-ant-859` passed Convex typecheck/schema validation and finalized. All eight payment gates were re-read as disabled.
- Existing Founder production QA APK retained: EAS build `65570bf0-44af-45a3-be28-d741238a27d2`, package `com.ovaisto.matchhai.founderqa`, version 1.0.1 (code 1); local SHA-256 matches the published build artifact. Device acceptance is unavailable.
