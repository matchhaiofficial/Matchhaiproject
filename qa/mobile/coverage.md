# Mobile end-to-end coverage inventory

## Stateful continuation status — 2026-12-03

The latest verified execution is documented in
[`stateful-e2e-results.md`](stateful-e2e-results.md) and supersedes stale
“Not run” entries below for representative account authentication, disposable
Wallet loading/history/filter behavior, typecheck, and focused receipt/Wallet
tests. Matchroom lifecycle, moderation state changes, booking payment, an actual
booking-generated receipt, and native save/share still have no physical pass.

This inventory maps implemented app routes to proposed physical-device
scenarios. `Not run` means no execution evidence exists. A route or flow
definition alone is not coverage. The 2026-12-02 physical smoke session used an
authorized Samsung Galaxy A32 over authenticated Wireless debugging, Metro on
the laptop LAN, and ADB reverse for local backend ports. Account and fixture
access remain separate gates for scenarios that require them.

The later disposable stateful run and verified role flows are summarized in
[`stateful-e2e-results.md`](stateful-e2e-results.md). Its results supersede
earlier account/login statuses in this inventory; wallet, booking, matchroom,
challenge, unverified-player, and remaining-account scenarios are still not
covered by that run.

## Classification

- **RO**: read-only navigation or presentation check.
- **REV**: reversible synthetic interaction; fixture and cleanup must be known.
- **FIN**: financially state-changing, even when a mock provider is used.
- **MOD**: moderation or destructive action.
- **SEQ**: sequential multi-account test on one phone.
- **2DEV**: requires simultaneous accounts on two devices.
- **BE**: backend-only behavior, to be covered by existing Jest/Convex tests.
- **NATIVE**: native-build dependent; Expo Go capability must be established first.
- **PROVIDER**: external provider/sandbox dependent.

## Authentication and account

| ID | Scenario | Class | Route/evidence | Status |
|---|---|---|---|---|
| AUTH-01 | Open local Expo Go project; verify login or existing home screen | RO | `app/index.tsx`, `app/auth/login.tsx`; `evidence/matchhai-login-20261202.png` | Passed: physical Galaxy A32 opened local project and displayed login; no credentials entered |
| AUTH-02 | Synthetic player login and role-specific landing | RO, SEQ | `app/auth/login.tsx`, `app/(player)/(tabs)/index.tsx`; `stateful-e2e-results.md` | Partial: disposable `player-01` authenticated through the UI and reached Home, then logged out. The other 11 verified and both unverified synthetic players were not individually logged in |
| AUTH-03 | Logout and session restoration after relaunch | RO, SEQ | auth context and role layouts; `flows/player-session-restore-readonly.yaml` | Partial: Expo Go was stopped without clearing app data and the authenticated player tabs returned after relaunch; logout was not run |
| AUTH-04 | Zone Admin and Super Admin role routing | RO, SEQ | `app/zone/`, `app/super-admin/`; `stateful-e2e-results.md` | Partial: `zone-admin-01` reached Dashboard/Branches and logged out; `super-admin-01` reached Super Admin dashboard and logged out; `super-admin-02` reached the mandatory password-change gate. `zone-admin-02` was not tested |
| AUTH-05 | Registration, verification, forgot/reset/change-password boundaries | RO/REV, NATIVE | `app/auth/*`; `evidence/matchhai-register-step1-20261202.png` | Partial: password recovery route and empty registration Step 1 opened; no fields entered or submitted; verification/reset/change-password not run |
| AUTH-06 | Disposable unverified-player KYC presentation and gate | RO, SEQ | auth and player discovery; `stateful-e2e-results.md` | Not run; two unverified synthetic accounts are provisioned and remain unverified |

## Player discovery, profile, and communication

| ID | Scenario | Class | Route/evidence | Status |
|---|---|---|---|---|
| PLAY-01 | Home and primary tab navigation | RO | `app/(player)/(tabs)/`; `flows/player-home-tab-readonly.yaml` | Partial: authenticated Player dashboard and Home/Discover tab navigation verified; other top-level destinations remain only partly covered |
| PLAY-02 | Discover Matchrooms, search, filters, and detail | RO | `discover.tsx`, `matchrooms/[id].tsx`; `flows/player-discover-search-input-readonly.yaml`, `flows/player-discover-team-filter-readonly.yaml`, `flows/player-discover-matchroom-filter-readonly.yaml` | Partial: a synthetic no-result query was entered and cleared; Teams/Browse Recruiting Now changed the active count 0→1 and Reset restored 0; Rooms FC26 changed the count 0→1 and selecting All restored 0. Both returned Home. Matchroom results and matchroom detail remain unexplored |
| PLAY-03 | Discover players, teams, and venues | RO | discover, team, venue routes; `flows/player-discover-player-team-lists-readonly.yaml`, `flows/player-discover-player-filter-readonly.yaml`, `flows/player-discover-public-profile-readonly.yaml`, `flows/player-discover-public-team-detail-readonly.yaml`, `flows/player-discover-venue-filter-readonly.yaml`, `flows/player-venue-search-readonly.yaml`, `flows/player-venue-detail-readonly.yaml` | Partial: Players and Teams list/search states opened; a public player profile rendered generic Trust and Recent Activity sections, then returned without friend, report, or block actions or retained profile content; one public team detail rendered Team Details, Team Stats, and Lineup, then returned without membership or team actions; Players FC26 and Venues Gaming Zones filters each raised the active count 0→1 and restored defaults 1→0; venue search was entered/cleared and one venue detail rendered Games & Resources. Team membership and venue actions remain unexplored |
| PLAY-04 | Own/public profile, settings, and profile presentation | RO | profile routes, `blocked-players.tsx`; `flows/player-profile-route-readonly.yaml`, `flows/player-profile-settings-route-readonly.yaml`; source audit of `profile/game-details.tsx` | Partial: Profile sections and Edit Profile/Basic Info headings rendered. The My Games detail route remains closed: mounting can call `refreshUserStats` for an active game with linked identifiers, contacting Steam/FACEIT/PSN and writing returned stats/sync time/skill calibration. Two founder-QA-marked profiles have active Steam/FACEIT links; their aliases were not safely mapped to the current handset session. Save/assessment controls also mutate the profile. Test with mocked refresh and isolated disposable data only |
| PLAY-05 | Notifications, inbox, and chat navigation | RO | `notifications.tsx`, `inbox.tsx`, chat routes | Not run: opening Inbox auto-marks notifications read; friend/chat route entry can mark messages read or create a DM. Avoided to preserve existing state |
| PLAY-06 | Team membership, invitations, management, and challenges | RO/REV, SEQ | `my-teams.tsx`, `teams/*`; `flows/player-my-teams-list-readonly.yaml`, `flows/player-team-detail-readonly.yaml` | Partial: My Teams list/search rendered; one team detail showed Team Stats and Lineup and returned. No invite, membership, challenge, rename, report, or delete action was used; mutations need fixture review |
| PLAY-07 | Report/block/unblock flows | MOD, REV, SEQ | `app/(player)/profile/[uid].tsx`, `app/(player)/blocked-players.tsx`; `src/services/convex/reportService.ts`; `flows/player-blocked-players-list-readonly.yaml` | Partial: Blocked Players opened and the populated-list state rendered; no names were retained and no Unblock control was selected. Report submission calls a report mutation, and block/unblock controls mutate friendship state; those actions remain untested without an approved moderation fixture |
| PLAY-08 | Chat message send/read and simultaneous conversation | REV, 2DEV | chat routes | Not run; one phone only |
| PLAY-09 | My Reports list, status tabs, and own-report detail | RO | `app/(player)/reports.tsx`, `app/(player)/report/[id].tsx`; `flows/player-reports-list-readonly.yaml`, `flows/player-report-detail-readonly.yaml` | Partial: Pending, Reviewed, and Resolved tabs rendered and switched; an existing Pending report detail showed Report Detail and Report Timeline, then returned. The flow retained no report content or screenshot; moderation remains untested |
| PLAY-10 | My Friends list, local search, and online-status filter | RO | `app/(player)/friends.tsx`; `flows/player-friends-list-readonly.yaml` | Partial: synthetic no-match text produced the empty-result message; clearing restored the placeholder, then Offline filter switched and returned. All/Online/Offline controls rendered; no friend profile or chat opened |
| PLAY-11 | My Challenges list, tabs, and workspace presentation | RO | `app/teams/challenges.tsx`, `app/teams/challenge.tsx`; `flows/player-challenges-list-readonly.yaml`, `flows/player-challenge-detail-readonly.yaml` | Partial: Active/History tabs rendered and switched; an existing challenge workspace opened and its generic Team Challenge heading rendered before returning. Repair is a no-op in this branch; no payment, accept/reject, venue, lineup, chat, or share action was used |

## Matchrooms and bookings

| ID | Scenario | Class | Route/evidence | Status |
|---|---|---|---|---|
| ROOM-01 | Matchroom list, detail, code/QR, and lifecycle presentation | RO | `matchrooms/my.tsx`, `matchrooms/[id].tsx`; `flows/player-matchrooms-list-readonly.yaml` | Partial: My Matchrooms search field input/clear, Hosted/Joined tabs, tab switching, and back passed; no room record, code/QR, or lifecycle detail opened |
| ROOM-02 | Create room and inspect availability explorer | REV | `matchrooms/create/`, venue routes | Not run; disposable fixture/cleanup not approved |
| ROOM-03 | Direct join and captain approval/rejection | REV, SEQ | `matchrooms/[id].tsx` | Not run; shared room mutation not approved |
| ROOM-04 | Join request, captain action, notification, and membership | REV, SEQ | `matchrooms/[id].tsx` | Not run |
| ROOM-05 | Booking intent, status, receipt, and match code | FIN, RO | `matchrooms/book/`, `booking/[id].tsx` | Not run; existing financial data preserved |
| ROOM-06 | Availability/resource conflict behavior | BE, REV | booking and Convex tests | Physical run not started |
| ROOM-07 | Match result submission/vote lifecycle | REV, SEQ | `matchrooms/result.tsx`, `vote.tsx` | Not run; fixture mutation not approved |
| ROOM-08 | Concurrent participants/captains on distinct devices | 2DEV, BE | matchroom lifecycle | Blocked: one physical device |
| ROOM-09 | Player schedule search, tabs, and booking status navigation | RO | `app/(player)/schedule.tsx`; `flows/player-schedule-list-readonly.yaml`, `flows/player-schedule-search-readonly.yaml` | Partial: synthetic no-match search showed the empty state, clearing restored the placeholder, and Upcoming/Waiting/History tabs switched. No record was opened: lobby detail calls `matchrooms.syncLifecycleIfDue` on fetch, and booking status can automatically poll/sync an active Easypaisa attempt. A safe disposable fixture is needed for those detail routes |

## Wallet and payments

| ID | Scenario | Class | Route/evidence | Status |
|---|---|---|---|---|
| WAL-01 | Disposable Wallet overview and financial wording | FIN | `app/(player)/wallet.tsx`; `stateful-e2e-results.md` | Partial, earlier source snapshot: the disposable Galaxy Wallet Overview loaded with PKR 20,000 and no simulation history; reopen had no spinner or matching native text exception. A current source comparison found the disposable copy predates primary Wallet, auth-bootstrap, and refund-recovery UI changes, so this physical pass does not verify the bounded loading fixes now in primary. The historical persistent-screen spinner remains unresolved; the reviewed primary UI/auth fixes are now synced to the disposable source and typecheck passes, but no device is attached for a current retest; refund recovery had no eligible fixture |
| WAL-02 | Disposable transactions and history filters | FIN | `app/(player)/wallet.tsx`; `stateful-e2e-results.md` | Partial, earlier source snapshot: disposable Transactions rendered one synthetic opening-credit row; Refund and Failed filters showed empty states, Reset restored the row, and Wallet reopen loaded. Primary now has a 15-second history timeout and retry state absent from that disposable snapshot, so physical timeout recovery remains unverified. Five focused backend wallet suites passed 72/72 with a 60-second per-test timeout, including full traversal of 1,010 tied-timestamp records. Reviewed primary Wallet/auth/recovery UI source is now synced to disposable; its typecheck passed, while physical retest remains pending |
| WAL-03 | Simulation history and loading/account-switch states | RO, SEQ | wallet screens | Not run; QA-001 unresolved |
| WAL-04 | Wallet reservation and booking receipt/PDF presentation | RO, NATIVE | booking/wallet routes | Not run; receipt data access pending |
| WAL-05 | Booking/payment simulation | FIN, PROVIDER | `matchrooms/book/pay/`, `.maestro/08-mock-payment.yaml` | Not run; no financial mutation approved |
| WAL-06 | Cancellation/refund boundaries | FIN, BE | existing booking/payment logic | Not run; no cancellation/refund authorized |
| WAL-07 | Provider-backed payment | FIN, PROVIDER, NATIVE | existing payment screens | Out of physical smoke scope; no real gateway activation |

## Zone Admin

| ID | Scenario | Class | Route/evidence | Status |
|---|---|---|---|---|
| ZONE-01 | Dashboard and authorized venue/branch visibility | RO | `zone/(tabs)/index.tsx`, `branches.tsx` | Not run |
| ZONE-02 | Resource and pricing presentation | RO | zone module routes | Not run |
| ZONE-03 | Booking requests, alternatives, history, and matchroom context | RO | `zone/modules/bookings.tsx` | Not run |
| ZONE-04 | Accept/reject/proposal operational action | REV, FIN | zone bookings route | Not run; no operational mutation approved |
| ZONE-05 | Notifications, wallet, and earnings presentation | RO | zone modules, `zone/wallet.tsx` | Not run |
| ZONE-06 | Support/audit/settings modules | RO | zone module routes | Not run |

## Super Admin

| ID | Scenario | Class | Route/evidence | Status |
|---|---|---|---|---|
| ADMIN-01 | Dashboard and user/venue visibility | RO | super-admin tabs, users, zones | Not run |
| ADMIN-02 | Report list/detail and original description | RO | `super-admin/(tabs)/reports.tsx`, `report/[id].tsx` | Not run |
| ADMIN-03 | Moderation action UI, internal notes, and privacy | RO, MOD | report detail routes | Not run; no moderation change authorized |
| ADMIN-04 | Keyboard avoidance and multiline internal note rendering | RO | report detail routes | Not run |
| ADMIN-05 | Support tickets, payment/withdrawal/identity screens | RO | super-admin routes | Not run |
| ADMIN-06 | User suspension, deletion, financial/admin mutations | MOD, FIN | admin routes | Not run; explicitly out of initial run |

## QA Cycle 04 and device capabilities

| ID | Scenario | Class | Route/evidence | Status |
|---|---|---|---|---|
| CYCLE4-01 | Receipt layout, PDF pages, generated QR payload, match code | RO, NATIVE | booking receipt implementation; `docs/payments/samples/*QA-SYNTHETIC.pdf`; `evidence/runs/20261202-170242-012/runner-summary.json` | Partial: four synthetic desktop PDFs were audited; handset Expo Print passed on the Galaxy A32 and generated a locally audited one-page 612 x 792 pt synthetic receipt with the expected QR payload. Captured PDF deleted after hash/text/QR audit. Physical camera scanning and a real booking receipt remain unverified |
| CYCLE4-02 | Android keyboard, scrolling, spacing, rotation, back behavior | RO, NATIVE | Discover search and venue-detail flows; `evidence/rotation-audit-20261202.json`; `app.json` | Partial: text input, keyboard show/hide, down/up scrolling within venue detail, and system back were exercised. Landscape is not applicable to the supported portrait-only configuration (`app.json` sets `orientation` to `portrait`). Multiline keyboard avoidance and broader responsive spacing remain untested |
| CYCLE4-03 | Error/loading/empty-state handling | RO | Wallet, bookings, admin routes; `evidence/matchhai-wallet-20261202.png`; focused Wallet UI suites | Partial: physical Wallet Overview and Transactions previously remained on spinners; component tests did not reproduce the historical primitive-child exception. Five focused backend wallet suites passed 72/72 with 60-second per-test timeout, but the disposable physical Wallet route was not run because the signed-in account is at a mandatory password-change gate. No refund-repair effect was observed |
| CYCLE4-04 | Expo Go native-module limitations | NATIVE | runtime observation | Not run |

## Existing automation boundaries

`.maestro/01-login.yaml` calls `launchApp` with `clearState: true`; subsequent
flows alter profile games, create rooms, join/approve/reject requests, create
booking intents, simulate a payment, and submit result/votes. These are not
read-only smoke tests. Do not run them against shared local data until their
exact fixtures, expected mutations, and cleanup are reviewed. No existing
stateful `.maestro/` flow has been run in this workstream. Separate read-only flows under `qa/mobile/flows/`
were run against the physical device for Expo Go launch, password-recovery
navigation, registration-route navigation, Discover search input, and venue
detail navigation, and Players/Teams list presentation. Existing Convex Vitest/Jest
suites remain the backend and component behavior layer; they do not establish
physical-device acceptance or password/role access for the full QA account roster.

The read-only local profile audit did verify that all seven named QA profile
records exist and recorded their synthetic/KYC/access markers in
`qa-auto-001-report.md` and `evidence/run-summary-20261202.json`. It did not
verify passwords, Better Auth login, or role-specific screens. The physical
launch flow was rerun after the founder unlocked the Galaxy and passed in
`evidence/runs/20261202-174437-843`.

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
