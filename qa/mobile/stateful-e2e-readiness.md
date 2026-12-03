# Stateful E2E readiness handover

## Authoritative status — 2026-12-03 continuation

### Current bounded recheck — 2026-12-04

The dedicated disposable verifier confirmed the disposable source root, Convex
database/storage paths, loopback backend ports 3220/3221, and Metro 8082 process
ownership. It stopped at the required Galaxy A32 authorization check because
no authorized device was attached. The read-only deployment identity and
fixture-status queries were then run directly from that verified disposable
root and returned the expected deployment marker plus 18 accounts, 2 zones,
4 branches, 48 resources, 2 teams and the synthetic PKR 240,000 fixture total.
No Maestro flow or mutation ran. Physical/stateful verification remains gated
on the device and a full successful verifier pass.

Use [`stateful-e2e-results.md`](stateful-e2e-results.md) as the current record.
The disposable verifier now completes bounded backend/deployment/fixture checks.
All seven requested representative physical account flows passed, including
the authorized Super Admin 02 password change and subsequent login. Disposable
Wallet screens loaded, empty/populated history and filters were exercised, and
typecheck plus focused receipt/Wallet tests passed. Historical sections below
contain checkpoint statuses that are superseded where the results file records
later execution. Matchroom lifecycle, moderation actions, wallet-funded booking,
actual booking receipt, and native save/share remain unexecuted; the goal remains
open. Those seven physical flows used disposable QA identities and do not verify
the seven original persistent QA accounts in ENV-003; their read-only account
matrix and historical sign-in evidence are recorded in the founder tracker.

Date: 2026-12-02
Workspace: `D:\matchhai_payfast`
Branch: `feature/payfast-gateway-migration`
Baseline HEAD: `a57ff45b1810e0461ee68241e8b1505a90529919`

This file is the original readiness handover and contains historical notes from
before the isolated stateful run. The later run provisioned a separate local
deployment and synthetic fixture roster. Current isolation, results, remaining
coverage, and the retained privacy-sensitive artifact are recorded in
[`stateful-e2e-results.md`](stateful-e2e-results.md). Treat the historical
seven-account roster and “not run” statements below as superseded where that
results file reports a newer status. The persistent checkout database was not
used for fixture writes or state-changing tests.

## Current continuation status — 2026-12-03

The previously paired Galaxy A32 reconnected over authenticated Wireless ADB.
The local Expo Go app displayed the disposable deployment marker and Super
Admin 02's mandatory password-change screen. The credential gate remains
unchanged. Five focused wallet backend suites passed 72/72 with a 60-second
per-test timeout, including full traversal of 1,010 tied-timestamp records.
This does not verify the physical Wallet screens or explain the prior spinner.
QA-001 remains unresolved; QA-013 remains unapproved. See the current results
file for the exact run status and limitations.

## 1. Protected account handover

The private handover exists at the requested path and at the current Windows
user-profile-derived path (the paths resolve to the same file). Its JSON has
seven records, each with an email and non-empty password. No credential values
are reproduced here or in the repository.

| QA alias | Protected credential present | Prior profile/auth linkage evidence | Login and role navigation |
|---|---|---|---|
| Player 01 | Yes | Profile found; `authId` present | Not verified |
| Player 02 | Yes | Profile found; `authId` present | Not verified |
| Player 03 (unverified) | Yes | Profile found; `authId` present; KYC remains `not_started` | Not verified; preserve unverified state |
| Zone Admin 01 | Yes | Profile found; `authId` present | Not verified |
| Zone Admin 02 | Yes | Profile found; `authId` present | Not verified |
| Super Admin 01 | Yes | Profile found; `authId` present | Not verified |
| Super Admin 02 | Yes | Profile found; `authId` present; `mustChangePassword=true` | Not verified; preserve the required password-change gate |

`authId` proves the profile-side link only. The prior audit did not independently
verify Better Auth component records or password authentication. The credential
handover now removes the missing-password prerequisite. ADB is now connected to
the authorized Galaxy A32, but an Expo Go relaunch restored an existing signed-in
player session and displayed a match-result sheet. The expected login/Discover
landing assertion therefore failed; this does not verify the identity or role
associated with the restored session. No match result action was taken, and no
credentials were entered. Use the private handover through a process-only
`MAESTRO_*` runtime environment injection; never put
passwords in shell arguments, flow files, logs, screenshots, or evidence.
Maestro documents its environment-variable mechanism in
[Flow control and parameters](https://docs.maestro.dev/maestro-flows/flow-control-and-logic/parameters-and-constants).

## 2. Disposable deployment isolation proposal

### Verified support and boundary

The installed Convex CLI is `1.44.0`. Its help supports `npx convex deployment
create local`; the local reference and deployment create/select features are
supported by this installed version. The CLI's local backend runs as a child of
`npx convex dev`, and Convex documents local backend state under a project
`.convex` directory. Therefore a second environment is isolated only when both
its project root/configuration and its `.convex` storage are separate. A second
`.env` file or a second Metro process alone is not sufficient.

Proposed layout after approval:

1. Create the dedicated disposable worktree/project root at
   `%LOCALAPPDATA%\Matchhai\qa-stateful-e2e\worktree`, from the reviewed
   source snapshot. Do not copy the
   persistent root's `.convex`, `.env.local`, Better Auth records, local database,
   or credential files. Preserve reviewed source changes explicitly rather than
   silently using a stale committed snapshot.
2. Initialize a new **anonymous local** Convex deployment in that root, with its
   own project `.convex` state and generated local deployment identity. The
   existing `D:\matchhai_payfast\.convex` tree, including its
   `.convex/local/default` if present, is out of bounds and remains untouched.
   No cloud project/deployment, cloud URL, deploy key, or cloud function is
   used.
3. Keep the disposable app's environment file and generated Convex URLs inside
   that root and gitignored. Configure local-only auth origin, synthetic seed
   key, `MATCHHAI_ENV=local`, mock payment flags, and all external provider
   integrations disabled. Check unset provider credentials and fail if any
   endpoint resolves outside loopback/local network.
4. Let the new CLI config choose and persist free Convex cloud/site ports,
   verify neither collides with the persistent 3210/3211 services, and pin the
   dedicated Expo Metro server to 8082 after checking it is free. Better Auth's
   site URL follows the disposable Convex site port. Build a separate Expo Go
   URL from the disposable Metro host and backend URL. Bind backend services to
   loopback; only authenticated ADB reverse routes reach them from the phone.
5. Better Auth component records will be created only inside the disposable
   Convex database. Create disposable synthetic QA credentials through the
   approved private handover mechanism; do not clone existing password hashes,
   tokens, or Auth records. Role sessions must be cleared between sequential
   accounts.
6. Before every state-changing Maestro flow, assert the runtime's expected
   deployment marker, loopback Convex URL, local environment marker, and a
   disposable-only fixture marker. Abort before app launch or mutation if any
   check fails or the persistent root/configuration is selected.
7. Stop Metro and `npx convex dev`, confirm both disposable ports are closed,
   archive only sanitized evidence, then remove the dedicated disposable root
   and its `.convex` database after the run is approved for cleanup. Restore the
   persistent app by launching its unchanged root/configuration and confirming
   its existing endpoints; do not select or rewrite its deployment file.

Environment switching is directory-based and explicit: start the persistent
app only from `D:\matchhai_payfast` with its current 8081/3210/3211 URLs; start
stateful QA only from the disposable worktree with its own `.env.local`, Convex
URLs and Metro 8082. Use a fresh Expo Go QR/deep link for each environment,
close the prior project session first, and verify the runtime deployment marker
before login. Returning to persistent QA means stopping the disposable
processes, closing that Expo Go project, then opening the existing 8081 project;
no environment-switch command edits the persistent `.env.local`.

Convex documents that local deployment data is stored in the project `.convex`
directory and that a running `convex dev` process owns the local backend:
[Local Deployments](https://docs.convex.dev/cli/local-deployments). The installed
CLI help and current deployment reference describe `local` creation and
selection: [deployment CLI reference](https://docs.convex.dev/cli/reference/deployment).
The CLI version supports that workflow, but separate-worktree end-to-end
isolation, free-port assignment, and fail-closed app-side identity checks still
need to be implemented and verified in the approved disposable root before any
stateful test is considered safe.

## 3. Proposed synthetic fixtures

Total: **18 synthetic identities** — 12 verified players, 2 unverified players,
2 Zone Admins, and 2 Super Admins. No names, emails, phone numbers, or payment
records from personal or production sources are copied.

| Fixture | Quantity | Initial state |
|---|---:|---|
| Verified synthetic players | 12 | KYC marker `verified_fixture_no_provider_evidence`; PKR 20,000 synthetic opening wallet credit each; total PKR 240,000 |
| Unverified synthetic players | 2 | KYC `not_started`, wallet PKR 0, excluded from paid booking/challenge flows |
| Zone Admins | 2 | Active; one owns each synthetic zone and its two branches |
| Super Admins | 2 | Active synthetic roles; one carries the normal required password-change state to exercise that gate, never bypass it |
| Zones | 2 | Active, entirely synthetic ownership/data |
| Branches | 4 | Two per zone; future operating hours and non-overlapping synthetic slots |
| Team fixtures | 2 | FC26 teams, each with 2 main players and 1 substitute (6 roster placements total); role/roster rules match the app's duel-team limits |
| Resource records | 12 | Three per branch: one PC gaming pool, one PS5 pool, one Xbox pool; game and 1v1/2v2 pricing compatibility set explicitly |
| Booking windows | 8 | Two future windows per branch: available and confirmed/unavailable; one extra overlap attempt verifies conflict rejection |
| Matchroom lifecycle fixtures | 6 | Public 1v1, public 2v2, private invite, join request pending, walk-in, and completed/result-pending synthetic scenarios |
| Team challenge fixtures | 4 | Pending invitation, accepted awaiting venue, rejected/refund-recovery, and completed/closed lifecycle; use synthetic balances only |

The code has roster rules for CS2, CS 1.6, Valorant (five main players and up to
two substitutes) and FC25, FC26, Tekken 8 (two main players and up to one
substitute). The proposed two FC26 teams exercise the supported duel-team
challenge flow with the stated 12 verified accounts and leave six verified
players available for other scenarios. Public matchroom and venue booking
fixtures should cover the app's PC titles plus PS5/Xbox 1v1 and 2v2 selections;
all six game keys above must be represented in zone/branch compatibility data.
This is the minimum candidate inventory; exact schema payloads and booking
invariants must be checked against the disposable schema before the seed is
written. The current founder-local seed only prepares two verified players,
two zone admins, one unverified player, and one super-admin path, so it cannot
alone instantiate the proposed inventory. Existing generic demo seeds are not
approved substitutes for the disposable-only seed.

Money remains local and synthetic. The initial PKR 240,000 total is a bounded
seeded ledger amount, not real payment value. Booking holds, challenge payments,
refunds, and cleanup assertions must reconcile exactly before deleting the
disposable database. Payment provider calls and actual gateway flows remain off.

## 4. Wallet spinner and refund-repair findings

Source review of `app/(player)/wallet.tsx` and
`convex/teamChallenges.ts::repairRejectedRefundsForCaptain` finds **no direct
loading dependency on refund-repair completion**:

- The screen's loading flag is `AuthContext.loading`, service request/offer
  loading, the wallet-summary subscription, the booking-intents subscription,
  and the first wallet-history request.
- The transaction history page is fetched directly through the Convex client;
  a failure sets a separate retryable error state.
- Route focus starts refund repair in parallel. On rejection it logs a warning;
  on success it may show a refund toast. It is not awaited by the loading flag.
- The repair mutation is financially state-changing: it scans up to 10 rejected
  paid challenges for the authenticated captain, credits eligible refunds, and
  marks repaired challenges unpaid. It must remain protected and must not be
  invoked against the persistent database for spinner diagnosis.

This rules out the mutation promise itself as a direct spinner gate, but does
not prove it had no indirect timing effect. A successful refund can update data
read by a wallet subscription. The physical evidence does not include a
correlated query trace, auth state, subscription error, or mutation result, so
the historical spinner cause is **inconclusive**. Separate candidates are a
stuck Better Auth session, Convex auth readiness, local endpoint/device
connectivity, unresolved wallet/booking subscriptions, or service request/offer
loading. Existing focused Wallet UI tests passed 26/26 and the isolated
refund-boundary Convex suite passed 20/20 in the prior run; neither reproduces
physical-device subscription readiness. The disposable run should first
exercise Wallet with a no-op refund fixture, then a separately controlled
rejected-paid challenge fixture, recording redacted auth/query/mutation
timestamps and confirming balances/ledger before and after.

## 5. Executable flow inventory and gates

| Flow | Classification | Current gate / plan |
|---|---|---|
| Seven-account login and role navigation | Read-only navigation; sequential accounts | Credentials now exist; wait for authorized Galaxy reconnection. Do not bypass Player 03 KYC or Super Admin 02 password-change state. |
| Wallet Overview, Transactions, filters/history | Financially sensitive route; focus has repair mutation | Disposable deployment required, even for presentation checks. |
| Profile accessibility and read-only profile presentation | Read-only | Can run against persistent QA only after device reconnection and alias/account confirmation; avoid edit/save actions. |
| Actual booking receipt and match code | Read-only record access plus local PDF generation | Disposable fixture preferred. Synthetic print pass is not an actual booking receipt acceptance. Keep generated PII/financial artifacts out of committed evidence. |
| Native PDF save/share | Native capability | Requires capability check; use standalone native build if Expo Go lacks the required file/share behavior. |
| Matchroom QR/code display | Read-only | Disposable synthetic room; camera scan needs a second device. |
| Report and Block UI; Blocked Players settings | Read-only lists are conditional; create/block/unblock changes moderation state | Disposable deployment for all record mutations; second account/device for reciprocal visibility. |
| Zone Admin dashboard/branch/resource/pricing | Read-only routes plus operational mutations | Read-only navigation may use authorized synthetic accounts; create/update/accept/reject actions require disposable fixtures. |
| Super Admin dashboard/reports/users | Sensitive read-only views plus privileged mutation | Verify normal access only after account login; user/venue/financial/moderation changes require disposable fixtures and separate authorization. |
| Booking, walk-in, team challenge, match result, refund recovery | Stateful and potentially financial | Disposable deployment only; two accounts minimum, two devices for simultaneous approvals/results. |
| Payment-provider checkout | Financial/provider/native flow | Requires separate explicit authorization and provider sandbox credentials; excluded from this phase. No production provider access. |

The supported app orientation is confirmed as portrait in `app.json`. The
landscape-rotation criterion should be recorded as **not applicable to the
supported portrait-only configuration**, not as a product defect. Existing
synthetic handset print evidence remains accepted; actual booking receipt and
physical camera scan remain unverified.

## 6. Current availability and approvals

- The authorized Galaxy A32 (`SM-A325F`) was reported as `device` over
  authenticated Wireless ADB. Its endpoint changes when Wireless debugging
  restarts and is discovered at runtime. Metro `/status`, Convex `/version`, and Better Auth's
  session endpoint returned HTTP 200 locally. Expo Go opened the local project,
  but its existing authenticated state did not match the smoke flow's expected
  unauthenticated-or-Discover text. The failure screenshot is excluded from
  handover because it contains account-specific UI; the run's raw hierarchy and
  logs were cleared by the wrapper.
- The persistent environment remains available but must not be used for Wallet
  or stateful flows.
- `.env.local` has no provider environment, payment mock, or cron-enable flags
  set. This does not establish the effective environment of the already-running
  Convex process or its registered crons; enforce the offline/provider-disable
  checks in the disposable root and inspect safe capability flags before use.
- **Founder approval required before** creating the isolated local deployment
  and seeding this exact fixture inventory. No cloud usage or provider access is
  part of the proposal. Super Admin 02's forced password-change requirement
  must stay intact; any request to clear it would require separate approval.
- No approval or action is requested for PRIV-001 implementation here. Do not
  start that work in this phase.

## Stateful QA follow-up checkpoint (2026-12-03)

The latest disposable isolation verifier passed, and Player03's strict login
flow reached Home. A subsequent Tekken room-join attempt failed before opening
Discover: Maestro could not find that control and captured the Android launcher.
No join, wallet, or booking mutation occurred. The Galaxy A32 was at 8% battery
and discharging at the last check. Resume physical work after charging and
reconfirming the disposable marker and verifier.

Repository checks in this continuation passed: disposable TypeScript check,
60 YAML parses, four strict runner-summary cases, and seven focused Wallet,
refund, receipt, and booking Jest suites (26/26). The actual booking-generated
receipt and native save/share remain outstanding.

Additional focused Convex Wallet/refund/booking regressions passed: 109/109 tests
across seven suites in the disposable source tree. See `stateful-e2e-results.md`
for the exact command.

Primary worktree checks also passed: typecheck, seven focused UI/unit suites
(26/26), seven focused Convex suites (109/109), and parsing of all 71 Maestro
YAML files. The actual booking receipt and physical join lifecycle remain open.

## Founder handover — 2026-12-03

Comprehensive stateful E2E is deferred, not completed. No further application-wide or state-changing scenario was initiated for this handover. The last recorded Player 03 room attempt failed during Discover navigation, before mutation. No in-flight Maestro scenario was known at handover. The founder reported the Galaxy A32 is charging; its device connection was not freshly checked.

Preserved deployment identities: persistent local QA storage remains `D:\matchhai_payfast\.convex\local\default` (database file present; ports 3210/3211 were not listening at the read-only check); the disposable deployment remains `anonymous:anonymous-qa-stateful-disposable` at `%LOCALAPPDATA%\Matchhai\qa-stateful-e2e\qa-stateful-disposable`, marker `matchhai-stateful-e2e-2026-12-02`, database `.convex\local\default\convex_local_backend.sqlite3`, ports 3220/3221 and Metro 8082. The backend and Metro listeners were present at handover. No database reset, reseed, deletion, or recreation occurred. No persistent DB write was recorded.

The protected credential handover, including the successfully updated disposable Super Admin 02 credential, remains outside Git at `C:\Users\pds\.codex\private\matchhai-stateful-e2e\credentials.json`. Contents are intentionally omitted. Seven representative roles passed identity/role navigation and normal logout. The physical disposable Wallet overview, history, filters, and reopen passed; refund repair had no eligible fixture, so no repair mutation was observed. The historical spinner cause is unconfirmed. Actual matchroom lifecycle, explicit block/unblock, report submission, wallet-funded and Zone Admin booking flows, actual booking-generated receipt, QR decode, and native save/share remain unrun.

Infrastructure preserved: Maestro, authenticated Wireless ADB, scrcpy, strict stateful runner, read-only runner, bounded fail-closed disposable verifier, reverse-route checks, environment restoration, and protected credentials. The runner/verifier changes are synchronized in the primary checkout and disposable source snapshot. The disposable source root is not a Git repository; other source deltas are not promoted. No product correction is attributed to this QA automation work. The separate core-defect work has since advanced on the primary branch; current implementation status and evidence are in [`FOUNDER_DEFECT_REGISTER.md`](../../docs/payments/FOUNDER_DEFECT_REGISTER.md) and [`FOUNDER_TEST_EXECUTION_TRACKER.md`](../../docs/payments/FOUNDER_TEST_EXECUTION_TRACKER.md).

The QA automation handover checkpoint was `feature/payfast-gateway-migration` at HEAD `47c596117a063654572c23af6ec9b506e16c8f1e`; this is a historical snapshot, not the current repository HEAD. Core-defect commits `75c1dc0` and `c864cda` were added afterward on the same branch, with unrelated modifications preserved and no push. Use `git` for the live branch/HEAD. See `stateful-e2e-results.md` for QA evidence and outstanding scenarios.
