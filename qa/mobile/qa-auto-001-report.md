# QA-AUTO-001 physical Android setup and smoke report

Date: 2026-12-02 (local workstation time)

## Stateful continuation (2026-12-03)

This report's original smoke findings below are historical. A later controlled
run used the isolated disposable deployment described in
[`stateful-e2e-results.md`](stateful-e2e-results.md). It verified the app's
environment banner, one verified player's login/Home/logout, one Zone Admin's
dashboard/logout, Super Admin 01's dashboard/logout, and Super Admin 02's
mandatory password-change gate. Wallet P0 and the remaining lifecycle scenarios
are still incomplete; QA-001 is not closed and no founder acceptance is implied.

The disposable deployment and device flow outcomes are authoritative for the
continued run. The previous seven-account assertions and persistent-database
Wallet failure were not repeated against the disposable deployment.

On 2026-12-03 the authorized Galaxy A32 reconnected over its existing Wireless
ADB pairing. The disposable deployment marker was present in the app's
accessibility hierarchy and Super Admin 02's forced password-change screen was
visible. No password was changed. A focused rerun of five backend wallet suites
passed 72/72 with a 60-second per-test timeout. The failed 5-second traversal
run is superseded for this backend check, but no physical Wallet route was
tested and the historical spinner remains unexplained. The disposable identity
verifier retry did not return before interruption, and a fresh Maestro retry
had no trustworthy result; neither is counted as a pass. See
[`stateful-e2e-results.md`](stateful-e2e-results.md).

## Result

The local Android automation toolchain is installed and configured. An
authenticated Android Wireless debugging session connected to the founder's
Samsung Galaxy A32, and read-only Maestro flows exercised the physical phone.
The founder authenticated one existing approved synthetic player account
directly on the phone. QA-AUTO-001 is not fully complete: Wallet Overview and
Transactions stayed in a loading state, password logins and role-specific
navigation remain unverified, and some automation gates remain untested. No
founder acceptance is implied.

This report now includes a read-only seven-account profile audit. All seven
expected local profiles were found, but no password login was independently
verified because the protected credential handover is absent. Super Admin 02
has a forced password-change flag and is not marked as a seeded demo account;
that account was not used. After the founder unlocked the Galaxy, the physical
`expo-go-project-launch.yaml` smoke passed again in
`evidence/runs/20261202-174437-843`.

## Environment and connection

- Workspace: `D:\matchhai_payfast`; branch:
  `feature/payfast-gateway-migration`; initial HEAD:
  `92b33e5613ab485203acb041a0b47aea28dde7de`.
- Windows 10 Pro x64; Node.js 24.22.2; npm 11.19.1.
- ADB 36.0.0-13206524 at `%LOCALAPPDATA%\Android\Sdk\platform-tools`.
- Temurin JDK 17.0.21.1+2 at
  `%LOCALAPPDATA%\Matchhai-QA-Tools\jdk-17\jdk-17.0.21.1+2`.
- Maestro CLI 2.13.0 at `%LOCALAPPDATA%\Matchhai-QA-Tools\maestro`.
- scrcpy 5.0.1 at `%LOCALAPPDATA%\Matchhai-QA-Tools\scrcpy`.
- Maestro MCP is configured as a local stdio server with the HTTP viewer
  disabled. It is not exposed in the current Codex tool list; restart Codex to
  load the changed configuration. CLI testing works without MCP.
- Device: Samsung Galaxy A32 (`SM-A325F`, Android 13/API 33), Expo Go
  `host.exp.exponent` 54.0.8. The current ADB endpoint was
  wireless ADB endpoint; it changes after Wireless debugging restarts and is
  discovered at runtime rather than retained in this report.
  Screen resolution is 1080x2400 at 420 dpi.
  Follow-up revalidation on 2026-12-02 02:40 UTC listed this endpoint as
  `device` using the installed ADB executable.
  A later run on 2026-12-02 at 17:44 PKT again listed the authorized device,
  passed the runner's keyguard preflight, and verified the local Expo Go
  project launch after the founder unlocked the phone.
  ADB reverse routes for 3210 and 3211 were restored by the local runner and
  confirmed present after its latest successful flow.
  Revalidated on 2026-12-02 10:28 PKT: ADB 36.0.0 listed the authorized phone
  as `device`; `getprop` confirmed `SM-A325F` / Android 13; scrcpy 5.0.1
  completed a three-second no-window bridge check without recording or
  displaying the phone. Convex, Better Auth, and Metro each returned HTTP 200
  from local host endpoints. No application route was opened during this
  revalidation.
- USB connection was not enumerated by Windows, so no Samsung USB driver was
  installed. The user enabled Wireless debugging and approved authenticated
  pairing. No pairing code was recorded in this repository.
- Laptop Wi-Fi IPv4: `192.168.1.2`. Metro runs at
  `exp://192.168.1.2:8081`. Windows Wi-Fi is marked Public and direct phone
  access to laptop ports 3210/3211 timed out. No firewall/security settings
  were changed. Authenticated ADB reverse routes map device ports 3210/3211 to
  the existing host loopback services. `.env.local` uses loopback URLs for
  those two services. Previous local config variants are backed up outside the
  repository under `%LOCALAPPDATA%\Matchhai-QA-Tools\backups`.
- The existing local Convex deployment and data directory were reused; no
  reset, reseed, cloud deployment, or production service was used. Host
  Convex `/version` and Better Auth `/api/auth/get-session` returned HTTP 200.
  During a later runner preflight, ports 3210 and 3211 were stopped while the
  existing CLI was waiting at an account-link prompt. The prompt was declined;
  Convex confirmed a local deployment with no account, then reused
  `.convex/local/default`. Convex, Better Auth, and Metro health endpoints
  returned HTTP 200 after recovery. No account was linked.
  ADB reverse listing confirmed both routes, and the device reached Convex
  `/version` over the reverse path. After a forced cold reload, the sampled
  app log had no new matching auth/network warning or fatal exception. Earlier
  session refresh warnings were observed before that reload, so authenticated
  backend behavior is not considered verified.

## Read-only QA account roster audit

The local Convex user profiles were looked up by the seven expected aliases.
Only QA state is included below; names, e-mail addresses, and document IDs are
omitted. A populated `authId` does not prove that password-based Better Auth
login is usable. No credentials were available through a protected handover,
and no login, password reset, or profile mutation was attempted.

| Alias | Profile / fixture state | `users.authId` / Better Auth | Verification | Access gate |
|---|---|---|---|---|
| Player 01 | Player profile; demo and founder-local-QA markers; synthetic-local KYC marker | `authId` present; Better Auth component record/password login not independently verified | Marked verified; no identity-verification rows | Not suspended; no forced password change |
| Player 02 | Same seeded synthetic player markers | `authId` present; Better Auth component record/password login not independently verified | Marked verified; no identity-verification rows | Not suspended; no forced password change |
| Player 03 | Founder-local unverified marker; balances zero | `authId` present; Better Auth component record/password login not independently verified | KYC `not_started`, marked unverified; no identity-verification rows | Not suspended; preserve intentionally unverified state |
| Zone Admin 01 | Zone account; founder-local-QA and synthetic-local KYC markers; one owned zone | `authId` present; Better Auth component record/password login not independently verified | Marked verified; no identity-verification rows | Not suspended |
| Zone Admin 02 | Same zone fixture markers; one owned zone | `authId` present; Better Auth component record/password login not independently verified | Marked verified; no identity-verification rows | Not suspended |
| Super Admin 01 | System super-admin; demo and founder-local-QA markers | `authId` present; Better Auth component record/password login not independently verified | KYC unset; no identity-verification rows | Active |
| Super Admin 02 | System super-admin; not marked demo; no founder-local-QA seed marker | `authId` present; Better Auth component record/password login not independently verified | KYC unset; no identity-verification rows | Active with `mustChangePassword=true` and no password-change timestamp; not used |

These profile checks establish that the seven local records exist, not that
all seven credentials, Better Auth identities, or role-specific navigation
work. Role login and physical navigation remain pending protected credential
handover; Super Admin 02 additionally requires an owner-approved password
change before a future test.

## Physical-device results

| Check | Result | Evidence |
|---|---|---|
| ADB device communication and UI hierarchy | Passed | Device listed as `device`; temporary hierarchy dump read and removed |
| Expo Go local project launch | Passed on warm/retry launch; the initial cold capture saw the splash before JS loaded | `evidence/matchhai-login-20261202.png` |
| Login presentation | Passed, no credentials entered | `evidence/matchhai-login-20261202.png` |
| Password recovery route | Passed; reset screen shown; no address entered or submitted | Maestro run `unauth-password-recovery-20261202` |
| Registration route | Passed; empty Step 1 form shown; no data entered or submitted | `evidence/matchhai-register-step1-20261202.png` |
| Reusable Maestro launch flow | Passed on the physical Galaxy using the current ADB serial discovered at execution time; it accepts the login or player landing screen | `qa/mobile/flows/expo-go-project-launch.yaml` |
| Local read-only flow runner | Passed; validates the authorized serial and local service ports, refuses to run while Android keyguard is showing before ADB reverse setup or evidence creation, restricts flow paths, saves run metadata in ignored evidence, and clears raw device logs and UI hierarchies in task evidence and Maestro's default output. Lock-screen preflight was verified with no flow run and no evidence directory created | `qa/mobile/run-readonly-flow.ps1`; `evidence/runs/20261202-111220-396/runner-summary.json`; `devicePreflightAudit` in the run summary |
| Approved player session | Passed; Player dashboard displayed after founder authenticated on the phone; no account alias or credential captured | Filtered UI hierarchy |
| Player Home tab | Passed; the tab was tapped at its verified in-app bounds, then Discover and Profile tabs were visible; no app data changed | `qa/mobile/flows/player-home-tab-readonly.yaml`; `evidence/runs/20261202-092000-077/runner-summary.json` |
| Player session restoration | Passed; Expo Go was stopped without clearing data, then the local project reopened to the authenticated player tabs without a login screen; logout was not run | `qa/mobile/flows/player-session-restore-readonly.yaml`; `evidence/runs/20261202-092830-247/runner-summary.json` |
| Discover category navigation | Passed; Discover and its Players, Teams, and Venues tabs opened; no loading/error text observed; individual records were not inspected | Filtered UI hierarchy |
| Discover Players and Teams lists | Passed; Players and Teams list/search states rendered on the phone; no individual record was opened | `qa/mobile/flows/player-discover-player-team-lists-readonly.yaml`; `evidence/runs/20261202-090243-024/runner-summary.json` |
| My Teams list and detail | Passed; My Teams list/search rendered, then an existing team detail showed Team Stats and Lineup after scrolling; returned without membership or administrative actions | `qa/mobile/flows/player-my-teams-list-readonly.yaml`; `qa/mobile/flows/player-team-detail-readonly.yaml`; `evidence/runs/20261202-091528-191/runner-summary.json`; `evidence/runs/20261202-100211-721/runner-summary.json` |
| Discover search text input | Passed; typed a synthetic no-result query, confirmed it appeared, erased it, and restored the placeholder; no result was opened and no mutation was run. A repeated run exposed that Expo link opening preserves an existing venue-detail route; the flow now backs out conditionally and the rerun passed. | `qa/mobile/flows/player-discover-search-input-readonly.yaml`; `evidence/runs/20261202-085950-013/runner-summary.json` |
| Discover team filter | Passed; switched to Teams/Browse, selected Recruiting Now, confirmed the active filter count changed from 0 to 1, reset to 0, and returned Home. This changed local filter state and refreshed a query; it did not mutate team records | `qa/mobile/flows/player-discover-team-filter-readonly.yaml`; `evidence/runs/20261202-113150-909/runner-summary.json` |
| Discover matchroom filter | Passed; selected FC26, confirmed the active filter count changed from 0 to 1, restored All to return the count to 0, and returned Home. The flow refreshed only the matchroom discovery query | `qa/mobile/flows/player-discover-matchroom-filter-readonly.yaml`; `evidence/runs/20261202-113554-694/runner-summary.json` |
| Discover player filter | Passed; selected FC26, confirmed the active filter count changed 0 to 1, restored All to 0, and returned Home. The flow refreshed a discovery query only | `qa/mobile/flows/player-discover-player-filter-readonly.yaml`; `evidence/runs/20261202-113858-896/runner-summary.json` |
| Discover public player profile | Passed; opened the first visible player card by tapping its identity area, verified generic Trust and Recent Activity sections, returned to Players, and then Home. Source review confirmed entry uses queries; no Add, Report, Block, or Sync action was used, and no profile fields or screenshot were retained | `qa/mobile/flows/player-discover-public-profile-readonly.yaml`; `evidence/runs/20261202-114605-451/runner-summary.json` |
| Discover public team detail | Passed; opened a public team by tapping its captain-text area, verified Team Details, Team Stats, and Lineup, then returned to Browse and Home. Team data and membership were not changed; no join or administrative action was used | `qa/mobile/flows/player-discover-public-team-detail-readonly.yaml`; `evidence/runs/20261202-115836-356/runner-summary.json` |
| Discover venue filter | Passed; selected Gaming Zones, confirmed the active filter count changed 0 to 1, restored All Venues to 0, and returned Home. The flow refreshed a discovery query only | `qa/mobile/flows/player-discover-venue-filter-readonly.yaml`; `evidence/runs/20261202-114056-516/runner-summary.json` |
| Discover venue search | Passed; entered a synthetic no-match query, confirmed the list responded, cleared it, and restored the placeholder without opening a venue | `qa/mobile/flows/player-venue-search-readonly.yaml`; `evidence/runs/20261202-093123-915/runner-summary.json` |
| Discover venue detail | Passed; opened a visible venue card, rendered Venue Details and Games & Resources, then scrolled down to Games & Resources and back to Operating hours; the unavailable state did not appear and no venue actions were used | `qa/mobile/flows/player-venue-detail-readonly.yaml`; `evidence/runs/20261202-093755-590/runner-summary.json` |
| Profile route presentation | Partial; Profile, My Games, and Connected Platforms sections were visually confirmed; account/platform identifiers in the retained screenshot are redacted. Source review and read-only aggregate audit found that the My Games detail route can auto-refresh external stats for active linked games; two founder-QA-marked profiles have active Steam/FACEIT links. Their aliases were not safely mapped to the current handset login, so the detail route remains closed. Save/assessment handlers also mutate profile data. | `qa/mobile/flows/player-profile-route-readonly.yaml`; `evidence/runs/20261202-094152-228/runner-summary.json`; source review of `app/(player)/profile/game-details.tsx`; sanitized local profile-link aggregate |
| Player Profile Settings route | Passed; Edit Profile and Basic Info rendered, then system back returned without editing or saving profile data | `qa/mobile/flows/player-profile-settings-route-readonly.yaml`; `evidence/runs/20261202-094702-721/runner-summary.json` |
| My Reports list and own-report detail | Passed; Pending, Reviewed, and Resolved tabs rendered; an existing Pending report opened its generic Report Detail and Report Timeline headings, then returned to the list and Home. No report content or screenshot was retained and no moderation action was used | `qa/mobile/flows/player-reports-list-readonly.yaml`; `qa/mobile/flows/player-report-detail-readonly.yaml`; `evidence/runs/20261202-101207-038/runner-summary.json`; `evidence/runs/20261202-103337-019/runner-summary.json` |
| Blocked Players list | Passed; the populated list state exposed its generic Unblock control. No control was selected and no player name or screenshot was retained | `qa/mobile/flows/player-blocked-players-list-readonly.yaml`; `evidence/runs/20261202-110146-321/runner-summary.json` |
| My Friends list and search | Passed; opened from the Home menu; entered a synthetic no-match query, verified the empty-result message, cleared it to restore the placeholder, switched Offline, and returned Home. No friend profile or chat was opened | `qa/mobile/flows/player-friends-list-readonly.yaml`; `evidence/runs/20261202-105254-758/runner-summary.json` |
| My Challenges list and workspace | Passed; Active and History tabs rendered; an existing challenge workspace displayed its Team Challenge heading and returned to the list/Home. The detail repair helper is a no-op in this branch; no payment, accept/reject, venue, lineup, chat, or share action was used | `qa/mobile/flows/player-challenges-list-readonly.yaml`; `qa/mobile/flows/player-challenge-detail-readonly.yaml`; `evidence/runs/20261202-102129-449/runner-summary.json`; `evidence/runs/20261202-103838-757/runner-summary.json` |
| My Matchrooms list | Passed; the indexed second View All action opened My Matchrooms; search field input and clear, Hosted/Joined tabs, tab switching, and Back succeeded; no room was opened. The first ambiguous selector had opened adjacent My Teams; its screenshot, hierarchy, and Maestro log were cleared before correcting the selector | `qa/mobile/flows/player-matchrooms-list-readonly.yaml`; `evidence/runs/20261202-095827-785/runner-summary.json`; initial selector failure summary `evidence/runs/20261202-095244-325/runner-summary.json` |
| Schedule list and search | Passed; opened Schedule from Home, verified Upcoming/Waiting/History tabs, entered a synthetic no-match query and saw the empty state, cleared it, switched tabs, and returned Home. No record was opened: lobby detail invokes `matchrooms.syncLifecycleIfDue` while fetching, and booking status may sync an active Easypaisa attempt | `qa/mobile/flows/player-schedule-list-readonly.yaml`; `qa/mobile/flows/player-schedule-search-readonly.yaml`; `evidence/runs/20261202-100519-355/runner-summary.json`; `evidence/runs/20261202-105542-513/runner-summary.json`; source review of `src/services/convex/matchService.ts`, `convex/matchrooms.ts`, and `app/matchrooms/book/status/[intentId].tsx` |
| Wallet Overview | Failed; remained on spinner for 10 seconds; no balance, empty state, or visible error rendered | `evidence/matchhai-wallet-20261202.png` |
| Wallet Transactions | Failed; `Transactions (0+)` remained on spinner after more than 20 seconds; no history, empty state, or visible error rendered | `evidence/matchhai-wallet-20261202.png` |
| scrcpy bridge | Passed using `--no-audio --no-window --time-limit=3`; device connection was verified without screen playback or recording | CLI output reported Galaxy A32/Android 13 and time limit reached |
| QA Cycle 04 synthetic receipt PDFs | Partial; four clearly labeled synthetic PDFs each render as one A4-like page. Reservation/payment match codes `SYNTHETIC-C04-01` and `SYNTHETIC-C04-02` match decoded QR payloads for `SYNTHETIC-C04-ROOM-01` and `SYNTHETIC-C04-ROOM-02`. Release/refund have no active QR. Physical Expo Print generation and camera scan remain unverified | `docs/payments/samples/*QA-SYNTHETIC.pdf`; software decode with pypdfium2 5.15.2 and zxing-cpp 3.2.0.post1 |
| QA Cycle 04 landscape rotation | Blocked; `app.json` requests portrait, Android kept display rotation at 0 after a temporary landscape request, and the original user-rotation setting was restored. The app orientation request was not overridden | `app.json`; `evidence/rotation-audit-20261202.json` |
| Account switching, other roles, Wallet history filters | Not run | No protected local credentials were available for other roles/accounts |

Maestro's `list-devices` output did not enumerate the wireless Galaxy, but
`maestro test --device <current-device-serial> ...` targeted it successfully. A run
with `--no-reinstall-driver` timed out; default driver installation then
started successfully and the launch and search-input flows passed.
An initial text-only Home selector invoked Android system Home instead of an
in-app tab. The unrelated launcher screenshot and hierarchy were cleared, and
the app was reopened through the local Expo URL. A follow-up flow tapped within
the verified in-app Home-tab bounds and passed; no other app was opened or
changed.

The current physical smoke ledger contains 33 passed, 2 failed, 1 partial,
1 unresolved, and 1 blocked check; the coverage inventory also contains scenarios not run or
blocked by unavailable accounts, fixture approvals, or device-count limits.
Evidence-hygiene audits cleared 34 legacy evidence logs (8,477,387 bytes) and
six raw UI hierarchy dumps, plus 74 legacy files (4,486,962 bytes) in Maestro's
default output. No nonempty default-output logs, hierarchies, or screenshots
remained at audit time. The wrapper's cleanup of a new default-output run was
verified in `evidence/runs/20261202-111220-396/runner-summary.json`.

Sanitized screenshots and the JSON run summary are kept in ignored
`qa/mobile/evidence/`. The wrapper stores run metadata there and scrubs raw
device logs, Maestro logs, UI hierarchies, and screenshots from each newly
created default-output run directory. Direct CLI runs outside the wrapper still
need a manual artifact audit. No credentials were collected.

### Synthetic receipt PDF sample audit

The four files under `docs/payments/samples/` are explicitly marked TEST DOCUMENT and synthetic QA data. Each is one A4-like page (594.96 x 841.92 pt) and presents its reservation, captured payment, release, or completed refund wording without implying a real transaction. Rendered PDF decoding found QR payloads `matchhai://matchrooms/SYNTHETIC-C04-ROOM-01` and `...ROOM-02` on the reservation and payment samples. Their visible match codes are `SYNTHETIC-C04-01` and `SYNTHETIC-C04-02`; the release/refund samples are historical and have no active QR. This is a desktop sample audit only, not evidence of Expo Print output or physical camera scanning.

A handset Expo Print smoke route using the app receipt HTML builder and QR generator passed on the unlocked Samsung Galaxy A32 (Android 13) through authenticated Wireless ADB. Maestro run `evidence/runs/20261202-170242-012` deep-linked into the synthetic-only screen, generated and locally collected an 81,187-byte PDF, confirmed the success state, and completed with exit code 0. Local PDF inspection found one 612 x 792 pt page, TEST DOCUMENT / TEST ONLY wording, and QR payload `matchhai://matchrooms/SYNTHETIC-CYCLE4-HANDSET`; SHA-256 `d16b0bd66ec1ea656e00b1695a9c833585ea22393d614ce11446d6ba853453b5`. The captured PDF was deleted after inspection; the app-cache copy was deleted by the route. The retained proof screenshot and runner summary are under `qa/mobile/evidence/runs/20261202-170242-012/`. Earlier retries are retained as troubleshooting runs: the first surfaced a collector acknowledgment error after capture, while two later screenshots showed PASS but the Maestro full-text match timed out. Those local synthetic PDFs were audited and deleted; raw logs and UI hierarchies were cleared. The final stable status assertion passed. The collector bound only to 127.0.0.1:3212 and was reachable through authenticated ADB reverse. The route used synthetic values, did not open Wallet, and did not contact the backend. Physical camera scanning remains unverified. The earlier locked-screen attempt was a valid preflight block and made no print call.

The founder is not sure whether they noticed any Wallet balance or rejected-refund change. The Wallet route remains closed. A later read-only local snapshot was reviewed for Player 01 and Player 02, as described below; no further financial action was performed. The refund-repair invocation outcome remains inconclusive.

### Wallet loading finding

`MQA-001` (untriaged, functional/loading): after the founder signed in to an
approved synthetic player, open the Wallet card from the Player dashboard and
select Overview or Transactions. Overview still showed a centered progress
indicator after 10 seconds. Transactions showed `0+` and still showed the
indicator after more than 20 seconds. Neither tab rendered a balance, history,
empty-state message, or visible error. The screenshot records the Wallet
Overview loading state. No top-up, transaction, payment, or balance action was
intentionally taken.
The observed behavior confirms QA-001 is unresolved; this run does not identify
whether the cause is the UI query state or the local backend response. Source
review shows one shared `loading` gate for both tabs (`app/(player)/wallet.tsx`
around lines 668-673), including pending wallet summary, booking-intent,
service-data, and first-page history state; the route renders the centered
spinner while that gate is true (around line 994). The first history request
uses `api.wallet.listCompleteHistoryPage`; its `finally` clears the history
flag only after the request settles, and there is no timeout. `serviceLoading`
also waits for both service calls in a `Promise.all` with no timeout. The
`usePerfLoadingDeps` instrumentation omits `walletHistoryLoading`, so runtime
telemetry cannot identify that part of the shared gate. This code can keep both
tabs on the spinner when one request remains pending, but the captured runtime
evidence does not identify which dependency stayed unresolved.

### Unintended side effect

`MQA-002` (state-change outcome unknown): source review found that focusing the
Wallet route automatically invokes `repairRejectedRefundsForCaptain`
(`convex/teamChallenges.ts:770`). It looks up up to ten rejected challenges
whose captain payment is still marked paid, attempts the refund helper, then
resets `teamAPaymentStatus` for repaired challenges. Wallet was opened once
before this behavior was discovered, so the mutation was triggered once. Its
result was not captured; whether it changed any record or balance is unknown. No further
Wallet navigation or mutation was attempted.
The founder later said they were not sure whether they noticed a Wallet balance
or refund change; this does not resolve the outcome.

A later read-only local snapshot found one completed Player 01 refund with
reason `booking_request_rejected`; it has no team-challenge reference and
predates the Wallet screenshot. Player 01 currently has one pending/unpaid
team challenge; no rejected/paid team challenge was found for Player 01 or
Player 02 in the inspected current records. Player 02's `hold_capture` is
timestamped after the screenshot. Current Player 01/02 wallet snapshots differ
from an older founder tracker snapshot. These are not before/after records and
do not establish causality. No balance was changed and no Wallet route was
reopened.

A follow-up audit still cannot establish the outcome. The installed CLI's
`convex logs --deployment local --history 100 --success --jsonl` invocation
returned `InvalidDeploymentName` for the local `anonymous-agent` context and
no parseable JSON events. A retry with `CONVEX_DEPLOYMENT=local` and the explicit
`--deployment local` target produced HTTP 400 `InvalidDeploymentName`
(`Could not parse deployment name anonymous-agent`) and zero events; the
filter did not print or save raw log content. The project environment selects
`anonymous:anonymous-agent`; the local backend has been running since 08:50
with `--tail-logs disable`. A filtered read of 13,208 lines in the phone's
current logcat buffer found no `repairRejectedRefundsForCaptain` or refund
marker. A direct read-only request to the local function-log endpoint returned
1,000 entries from 06:20:35 to 07:36:38 UTC and no repair-function record.
However, the retained Wallet screenshot is timestamped 02:23:19 UTC, before the
current backend process started at 03:50:40 UTC. The current log window therefore
cannot establish the earlier invocation result. The local dashboard `/logs` route
returned HTTP 200 but no server-rendered log marker; no raw log content was
printed or saved.

Convex documents `local` as a supported `convex logs` target, and also says
local function logs are cleared when `convex dev` restarts. Therefore the
current CLI failure is specific to this local deployment context; I left the
backend running and did not risk clearing its remaining in-memory history.
The [CLI logs reference](https://docs.convex.dev/cli/reference/logs) and
[local deployments guide](https://docs.convex.dev/cli/local-deployments)
describe those supported paths. The mutation outcome remains unknown.

Source and environment review found no scheduled caller of
`repairRejectedRefundsForCaptain`: `convex/crons.ts` schedules other recovery
jobs, each behind `MATCHHAI_ENABLE_MAINTENANCE_CRONS=1` plus a per-job flag.
The global and per-job flags were unset in both `.env.local` and the current
shell. The available read-only interface does not expose the running Convex
process's effective scheduled-job registry, so I cannot claim that every local
cron is disabled. The refund-repair mutation is
called by Wallet's focus effect and by the explicit `ChallengeRefundRecovery`
button component; no other production callsite was found. Wallet's automatic
Easypaisa status sync is a separate path that requires success/pending gateway
route parameters and an order reference. It does not explain the ordinary
dashboard Wallet opening recorded here. No recovery function was retriggered.

### My Games external-refresh boundary

`app/(player)/profile/game-details.tsx` loads the signed-in profile with a
read-only `users.getById` query. A subsequent effect calls
`refreshUserStats(..., { force: false })` when the selected game is active and
the account has a matching Steam, FACEIT, or PSN identifier. The Convex
`users.refreshExternalStats` action checks owner authorization and cooldown,
calls the provider action(s), then invokes `users.updatePlatformLinks` when
results are returned. That write can update linked-platform statistics, last
sync timestamps, and derived skill scores. The effect is automatic on mount;
the explicit Refresh button forces the call. Save and assessment handlers also
write game preferences/skill state. In a read-only alias-safe aggregate, two
founder-QA-marked profiles had active Steam/FACEIT links, but the exact aliases
were not retained in the aggregate. The signed-in handset alias remains
unknown, so My Games detail was not opened. Use a mocked service boundary for
component rendering or an isolated local deployment with mocked provider
responses and disposable profile state for integration coverage. Do not call
external providers with existing QA-linked identifiers.

## Repository verification

- `npm run typecheck`: passed.
- Focused receipt unit suite, `npx jest __tests__/unit/bookingReceipt.test.ts --runInBand`: 1 suite and 5 tests passed. It verifies receipt HTML and QR construction; physical handset Expo Print also passed with synthetic data (see the handset audit above), while physical camera scanning remains unverified.
- Isolated Convex refund-boundary suite, `npx vitest run convex-test/teamRefundBoundary.test.ts --testTimeout=30000`: 20 tests passed in the in-memory `convex-test` environment. This covers the bounded team-refund logic and idempotency without touching the persistent local deployment.
- Focused Wallet UI suites: initial default-timeout run had one `WalletCompleteHistory` overview timeout. The test passed alone with `--testTimeout=15000`, then all three suites passed 26/26 using `--runInBand --testTimeout=15000 --silent`. No React Native primitive-child exception was thrown; this does not reproduce or resolve the historical native error.
- Jest: 89 suites; 484 passed, 43 todo, and 2 failed. The two failures are in
  `security/remediationContracts.test.ts` and
  `security/journeyWiringContracts.test.ts`, both asserting the existing
  `ensureUserBlock` contract in `convex/reports.ts`.
- Convex Vitest, serial run: 34 files; 620 passed and 2 failed. The failures
  were `criticalJourneys.test.ts` (PRIV-001 report/block expectation) and
  `paymentIntentFoundation.test.ts` (history projection shape). The isolated
  `paymentIntentFoundation` rerun reproduced its single failure (130/131 pass).
  These findings were recorded without changing application or test code.

## Safety and scope limits

- No `.env.test`, `.maestro/.env.e2e`, `.maestro/.env`, or `qa/.env` credential
  file or protected credential handover was present; only example templates
  exist, and no QA credential keys are set in `.env.local` or the current
  process environment. A target-name-only check of Windows Credential Manager
  found no Matchhai/QA handover target; no usernames or secrets were read.
  `docs/TEST_DATA.md` contains test-code fixture aliases and sample staging
  identities, not a protected login handover. The alias-scoped local profile
  audit found all seven expected personas; see the roster table above. This is
  profile-state verification only: Better Auth password login and role-specific
  physical navigation are unverified. No names, e-mails, identifiers, or
  credentials are included here. Wallet QA-001 remains unresolved because the
  loading predicate is unknown and the historical text runtime error was not
  reproduced. Do not send account passwords through chat.
- Existing `.maestro/` flows were not run: they clear state or create/change
  rooms, bookings, payments, results, and other shared fixtures.
- No state-changing action was intentionally performed. The Wallet route's
  automatic `repairRejectedRefundsForCaptain` mutation was triggered once; its
  effect on this account is unknown, as detailed under MQA-001. No top-up,
  payment, booking, or other manual mutation was attempted. QA-013 financial
  policy remains unapproved; PRIV-001 remains the next separate workstream.
- Inbox and chat routes were not opened: their focus/entry behavior can mark
  existing notifications/messages read or create a direct conversation.
- No tests or app implementation changes were made to address the suite
  failures. No commits or pushes were made. Existing user modifications were
  preserved.
- Wireless debugging is currently authorized on the phone. Disable it on the
  phone after the QA session if it is no longer needed; pairing codes are
  temporary and should not be reused.

## Reuse

1. Start or confirm the existing local Convex/Better Auth services and Metro
   using the commands in `qa/mobile/README.md`.
2. On the phone, enable Wireless debugging and open **Pair device with pairing
   code**. Pair using the current one-time endpoint/code, then connect to the
   current main debugging endpoint.
3. Add ADB reverse routes for ports 3210 and 3211, then confirm `adb devices -l`
   lists only the intended phone as `device`.
4. Run the read-only flows in `qa/mobile/flows/` and save sanitized results
   under ignored `qa/mobile/evidence/`.
5. For authenticated or state-changing work, first use approved protected QA
   credentials and a reviewed disposable fixture/cleanup plan.

## Git state

Initial HEAD was `92b33e5613ab485203acb041a0b47aea28dde7de`. Reusable QA
documentation and read-only Maestro flows are recorded in a scoped local
commit; no push was made. Pre-existing user changes remain in the worktree.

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
