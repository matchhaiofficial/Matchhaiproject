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
