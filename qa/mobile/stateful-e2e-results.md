# Stateful Matchhai QA results

## Authoritative continuation update — 2026-12-03

This section supersedes contradictory account, device, verifier, and Wallet
statements in the historical sections below. Work resumed from the existing
disposable database without reseeding. The bounded isolation verifier completed
all stages and exited 0 immediately before device work: loopback Convex listeners
3220/3221 were owned by `convex-local-backend.exe` with the disposable root and
SQLite path; Metro 8082 belonged to the disposable source root; the authorized
Galaxy A32 had only reverse routes 3220/3221/8082; HTTP health checks returned
200; server identity and fixture manifest matched
`matchhai-stateful-e2e-2026-12-02`. Persistent ports 3210/3211 had no device
routes. No persistent database write was made.

### Physical authentication coverage

The strict runner now requires a named Maestro flow, a terminal `COMPLETED`
summary, and no `FAILED` summary; Maestro's process exit code alone is not
accepted. All listed flows below passed this criterion, asserted the disposable
banner, expected account display name and role-specific route, then completed
normal UI logout. Unverified Player 01 additionally showed the existing
verification restriction and available Start Verification action; no KYC action
was selected. Super Admin 02 completed the explicitly authorized mandatory
password change through the normal app flow, then authenticated with the
protected updated disposable credential, verified Super Admin navigation, and
logged out. No credential is recorded here.

| Account | Result | Evidence |
|---|---|---|
| Verified Player 01 | Passed | `verify-player-role.yaml`; Home and profile identity; UI logout |
| Verified Player 02 | Passed | `verify-player-role.yaml`; Home and profile identity; UI logout |
| Unverified Player 01 | Passed | `verify-unverified-player-role.yaml`; KYC restriction, identity, UI logout |
| Zone Admin 01 | Passed | `verify-zone-admin-role.yaml`; Dashboard/Branches, identity, UI logout |
| Zone Admin 02 | Passed | `verify-zone-admin-role.yaml`; Dashboard/Branches, identity, UI logout |
| Super Admin 01 | Passed | `verify-super-admin-role.yaml`; Super Admin screen, identity, UI logout |
| Super Admin 02 | Passed | Authorized password change, fresh login, Super Admin screen, UI logout |

### Wallet and verification

On the disposable device, Wallet Overview and Transactions rendered without a
spinner. Overview displayed PKR 20,000 and no simulation history. Transactions
showed one completed synthetic opening-credit row of PKR 20,000. Refund and
Failed filters each produced an empty state; the filter bar remained available
and Reset restored the opening-credit row. Reopening Wallet reproduced the same
loaded state. The refund-repair focus effect had no eligible rejected-refund
fixture, so it caused no repair mutation, toast, balance change, or transaction
change; this does not establish the root cause of the historical spinner.
Filtered Android logs contained no Wallet/auth/request errors, no matching
primitive-child exception, and the reopened screens had no progress indicator.

`npm run typecheck` passed in the disposable tree (exit 0). Focused receipt and
Wallet UI tests passed 14/14 across three suites. The five focused Convex wallet
suites previously passed 72/72. All 20 Maestro YAML files parsed without YAML
errors. The actual booking-generated receipt, native save/share, matchroom
lifecycle, moderation actions, and booking/payment workflow remain outstanding;
the historical desktop/PDF sample review is not a substitute for an actual
booking receipt. The goal is not complete.

Run date: 2026-12-02
Workspace: `D:\matchhai_payfast`
Branch: `feature/payfast-gateway-migration`

## Continuation — 2026-12-03

The Galaxy A32 reconnected over its already authorized Wireless ADB pairing.
The endpoint was discovered at runtime and is intentionally omitted here. The
device was `SM_A325F` / Android 13. After reopening the local Expo Go project
through USB reverse routes limited to 3220, 3221, and 8082, a structured
accessibility hierarchy check confirmed the disposable deployment marker and
the visible **Change your password** gate. Super Admin 02's required password
change remains untouched. No phone-side security setting, account state, or
financial data was changed.

Five focused Convex wallet suites were rerun in the disposable source copy with
Vitest's per-test timeout raised to 60 seconds: 72/72 tests passed. The full
history traversal passed through 1,010 records with timestamp ties. The prior
four timeout/cursor failures did not recur with the longer timeout; the cause
of the earlier cursor assertions was not separately established. No Wallet
source behavior changed. This is backend regression evidence only and does not
establish physical Wallet rendering or explain the historical Wallet spinner.
The device remains at the forced password-change
screen, so physical Wallet navigation and refund-repair before/after evidence
were not run. QA-001 remains unresolved and QA-013 remains unapproved.

The disposable identity verifier was retried but did not return after roughly
two minutes and was interrupted. Local Convex `/version` returned HTTP 200 and
the phone hierarchy showed the expected deployment marker; record the verifier
retry as inconclusive rather than as a pass. A fresh Maestro CLI invocation
returned exit code zero but also printed a Java-version warning and produced no
recognizable flow pass/fail summary. It is not counted as a pass. Previously
completed physical Maestro login/logout flows remain as listed below.

## Isolation and fixtures

State-changing QA used only the dedicated local Convex deployment at
`%LOCALAPPDATA%\Matchhai\qa-stateful-e2e\qa-stateful-disposable`, deployment
`anonymous:anonymous-qa-stateful-disposable`, cloud/site ports 3220/3221. The
identity verifier checks the deployment ID, local-only app URLs, listener owner,
backend storage/database paths, health endpoints, and the server-side marker.
It rejected execution from the main checkout. The persistent checkout database
at `D:\matchhai_payfast\.convex\local\default` was not used for fixtures or
state-changing tests.

The one-time roster was created through Better Auth's normal local email signup
endpoint and then linked to synthetic profiles by the guarded Convex mutation.
The private credentials and seed key are under
`C:\Users\pds\.codex\private\matchhai-stateful-e2e`; neither is in Git.
OTP and KYC bypass flags are off. No external provider credentials were set.
Maintenance crons and demo seeding are disabled in the disposable deployment.

| Fixture | Count / value |
| --- | ---: |
| Verified synthetic players | 12 |
| Unverified synthetic players | 2 |
| Zone Admins | 2 |
| Super Admins | 2 |
| Zones / branches | 2 / 4 |
| PC and console resources | 48 |
| FC26 teams | 2 |
| Synthetic opening wallet credits | PKR 240,000 |

The resource set has ten PC resources per branch to satisfy the existing CS2 and
Valorant booking availability contract, plus one PS5 and one Xbox resource per
branch. Super Admin 02 has `mustChangePassword=true`; the app's forced change
screen was verified and the password was not changed.

## Device and app

ADB device: authorized Samsung Galaxy A32 (`SM_A325F`). The temporary
Wireless ADB endpoint is intentionally discovered at runtime and is not stored
in repository files.
Expo Go ran a localhost Metro server on port 8082. ADB reverse exposed only
3220, 3221, and 8082 to the phone. Old 3210/3211 reverse tunnels to the
persistent local backend were removed. Wireless ADB used Android pairing
authorization; no public tunnel or unauthenticated connection was used.

## Executed flows

| Flow | Result |
| --- | --- |
| Disposable deployment banner | Passed on the phone before account work and after session transitions |
| `player-01` normal app login and Home route | Passed |
| `player-01` profile screen and UI logout | Passed; confirmation was matched against its dialog text |
| `zone-admin-01` app login and role route | Role route observed on device: Dashboard, Branches, Profile and the disposable banner. The first assertion expected “Zone Dashboard” while the implemented title is “Dashboard”; that assertion was corrected. UI logout passed |
| `super-admin-01` app login and Super Admin dashboard | Passed |
| `super-admin-01` UI logout | Passed |
| `super-admin-02` mandatory password-change gate | Passed; no password input or change submitted |

The verified-player profile-navigation probe asserted an unavailable “Username”
label and failed. It did not mutate app data. Profile route presence was observed
separately, and the subsequent app logout passed. Maestro failure diagnostics
are kept in the protected private QA directory, not repository evidence.

## Not covered in this run

The remaining 15 accounts were provisioned but not individually signed in.
Unverified-player KYC presentation, player Wallet overview/history, matchroom
and team-challenge lifecycle actions, booking/review/receipt, synthetic refund
repair, and multi-device scenarios were not executed. The phone is left signed
in as Super Admin 02 on its mandatory password-change screen. Completing that
account's required change is a security authorization action and was not part of
this QA run.

No financial or moderation action, provider call, real payment, or external
deployment was used. The fixture database remains intact for a continued run;
the seed mutation is deliberately single-use and there is no reset path.

## Historical privacy note

The previously retained ignored screenshot remains local and privacy-sensitive:

`D:\matchhai_payfast\qa\mobile\evidence\runs\20261202-220002-341\2026-12-02_220006\Expo Go opens Matchhai local project (read-only)\screenshots\step-004-assertCondition-Email_or_PhoneDiscover.png`

An earlier automatic review blocked its deletion. It was not inspected,
reproduced, moved, or deleted in this run. Do not attach it to reports.
