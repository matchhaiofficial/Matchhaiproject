# Matchhai local Android QA

## Stateful continuation update (2026-12-03)

Current strict-run results supersede earlier account/password-gate status: all
seven representative synthetic roles passed identity, role-route, and normal
UI logout checks; the authorized disposable Super Admin 02 password change is
complete. The loopback deployment verifier passes. Physical Wallet
Overview/history/filter states load in the disposable environment, and focused
receipt/Wallet tests plus typecheck pass. See
[`stateful-e2e-results.md`](stateful-e2e-results.md). Matchroom/booking
scenarios and an actual booking-generated receipt with native save/share remain
open.

This is the reusable, local-network setup for running Matchhai in Expo Go on
the founder's Android phone. Maestro CLI is the runner, ADB is the device and
diagnostics bridge, and scrcpy is optional local screen mirroring. All tools are
installed per user under `%LOCALAPPDATA%\Matchhai-QA-Tools`; the existing
Android SDK Platform Tools are reused from `%LOCALAPPDATA%\Android\Sdk`.

## Current stateful setup (2026-12-03)

- The disposable source/backend root is
  `%LOCALAPPDATA%\Matchhai\qa-stateful-e2e\qa-stateful-disposable`. It has a
  separate Convex identity, SQLite database, auth records, and ports 3220/3221.
  The persistent checkout's `.convex/local/default` and `.env.local` were not
  changed for fixture provisioning or stateful tests.
- The disposable app uses local-only URLs, an explicit deployment marker, and
  OTP/KYC bypass flags set to `0`. The environment guard checks the actual
  backend process/database paths and server marker. Run it before any stateful
  provisioning or physical flow.
- Eighteen synthetic credentials are protected outside the repository at
  `%USERPROFILE%\.codex\private\matchhai-stateful-e2e\credentials.json`.
  One player, one Zone Admin, and both Super Admin roles were verified through
  the app. Super Admin 02 remains on the mandatory password-change screen.
- Stateful Metro runs in localhost mode on port 8082. Only authenticated ADB
  reverse routes to ports 3220, 3221, and 8082 are needed. The phone's wireless
  endpoint changes and is discovered at runtime; no endpoint or pairing code is
  recorded here.
- Current execution results and remaining readiness work are in
  [`stateful-e2e-results.md`](stateful-e2e-results.md). The setup notes below
  are historical and describe the persistent read-only runner.
- The 2026-12-03 focused Convex Wallet regression run passed 72/72 across five
  suites with a 60-second test timeout. It does not replace the still-pending
  physical Wallet check. The app is currently at Super Admin 02's required
  password-change gate; do not reset or change that account as part of routine
  QA.

To resume a stateful Maestro flow, run `qa/mobile/run-stateful-flow.ps1` from
the disposable source copy, passing a protected account alias and flow filename.
The runner verifies the disposable deployment, discovers the currently
authorized Galaxy A32 endpoint, configures only the three local ADB reverse
routes, and injects credentials into the Maestro process environment. Its
debug output is kept under the user's private Codex directory. Never run this
stateful runner from the persistent checkout.

## Current setup status (2026-12-02)

- Windows 10 Pro x64; Node.js 24.22.2 and npm 11.19.1.
- Temurin JDK 17.0.21.1+2, Maestro CLI 2.13.0, scrcpy 5.0.1, and ADB 36.0.0
  are installed. Downloads were checked against the official Temurin package
  checksum, Maestro release checksum file, and scrcpy Windows SHA-256.
- Maestro MCP is configured as a local stdio server in `%USERPROFILE%\.codex\config.toml`.
  It is not loaded in the current Codex session; restart Codex to load it.
  Maestro MCP is optional; the CLI remains the runner.
- Historical laptop Wi-Fi IPv4 was `192.168.1.2`. The phone could reach Metro at
  `exp://192.168.1.2:8081`. Windows' Wi-Fi profile is Public and direct phone
  access to local ports 3210/3211 timed out. To preserve firewall settings,
  authenticated ADB reverse routes forward device loopback ports 3210/3211 to
  the existing host services. Local-only `.env.local` points Convex and its
  site/auth endpoint to `http://127.0.0.1:3210` and `http://127.0.0.1:3211`.
  The previous remote and LAN variants were backed up outside the repo at
  `%LOCALAPPDATA%\Matchhai-QA-Tools\backups`.
- The existing `npx convex dev` process is serving the persistent local
  deployment `anonymous:anonymous-agent`; it uses the repository's
  `.convex/local/default` data directory. Convex `/version` and Better Auth
  `/api/auth/get-session` each returned HTTP 200 over `192.168.1.2`. If the
  current CLI asks whether to link this anonymous deployment to an account,
  answer **No** to keep it local; it then starts the existing local deployment
  without linking an account.
- Metro was restarted with `npx expo start --go --lan --clear` after changing
  `.env.local`; `/status` returned HTTP 200 on `192.168.1.2:8081`. The LAN URL
  for Expo Go is `exp://192.168.1.2:8081`. The Metro process is active.
- USB data enumeration did not succeed; Windows showed no Samsung (`VID_04E8`)
  or Android/ADB PnP entry. Wireless debugging was then enabled by the user and
  the phone was paired through Android's authenticated pairing-code flow. ADB
  listed the authorized Galaxy A32 over a temporary wireless endpoint; it is a Samsung Galaxy
  A32 (`SM-A325F`, Android 13/API 33). The temporary pairing code is not stored.
- Expo Go is installed as `host.exp.exponent`, version 54.0.8. Maestro also
  lists an Android 13 `pixel_6` virtual device; this setup does not use it.
  Maestro `list-devices` did not enumerate the wireless Galaxy, so use its
  current ADB serial explicitly with `maestro test --device <serial> <flow>`.
- No `.env.test`, `.maestro/.env.e2e`, `.maestro/.env`, or `qa/.env` credential
  file or protected credential handover was present. `.env.test.example` and
  `.maestro/.env.e2e.example` are templates only. The founder authenticated an
  existing approved synthetic player account directly on the phone for
  read-only checks; no credentials or account
  alias were captured or saved.

## Connect and check the phone

For the current session, connect with Android's Wireless debugging. Open
**Pair device with pairing code** and pair using the current one-time endpoint
and code shown on the phone, then connect to the current main debugging
endpoint. The endpoints can change when Wireless debugging is restarted. In
PowerShell:

```powershell
adb pair <pairing-ip>:<pairing-port>
# Enter the one-time pairing code at the prompt; do not put it in shell history.
adb connect <phone-debug-ip>:<phone-debug-port>
adb -s <phone-debug-ip>:<phone-debug-port> reverse tcp:3210 tcp:3210
adb -s <phone-debug-ip>:<phone-debug-port> reverse tcp:3211 tcp:3211
adb devices -l
```

Proceed only when exactly the intended phone is listed as `device`. Use
`adb -s <serial> ...` for every command if another device is present. Android
Wireless debugging pairing is authenticated; do not use `adb tcpip`, public
listeners, tunnels, or unauthenticated ADB. `scrcpy` has no phone-side install
requirement. A safe connectivity check is
`scrcpy --serial=<serial> --no-audio --no-window --time-limit=3`; it verifies
the device bridge without displaying or recording the phone screen. Disable
Wireless debugging on the phone after the QA session if it is no longer needed.

If ADB shows `unauthorized`, unlock the phone and approve its RSA prompt. If
there is no device, reconnect the USB cable and select a data-capable USB mode.
Do not bypass Android authorization or change other security settings.

## Start local services and open Expo Go

First verify the already-used local Convex deployment and data directory. Do not
reset or reseed it. Start/restart only the existing local Convex and Better Auth
services, after verifying the local deployment target. Confirm ports 3210 and
3211 listen on the LAN interface and that the existing deployment responds.
Never substitute a production, cloud, Tailscale, tunnel, or public endpoint.
The current CLI can show an account-link prompt for the anonymous local
deployment; answer **No**. It will report a local deployment and reuse the
existing `.convex/local/default` state. Do not accept account linking for this
local QA setup.

The phone reaches Metro over local Wi-Fi. Android's authenticated ADB reverse
routes carry Convex and Better Auth traffic to laptop loopback, avoiding any
firewall changes. Verify the host health endpoints and `adb reverse --list`
before launching the app. Start Metro from the repository:

```powershell
npx expo start --go --lan --clear
```

The expected development URL is `exp://192.168.1.2:8081` while the laptop keeps
that address. The clear option clears Metro's bundle cache, not Expo Go app
data. Confirm Metro on 8081, Convex on 3210, and Better Auth/site on 3211 before
opening the app. Run read-only flows through the local wrapper. It checks the
explicit ADB serial and local backend ports, adds ADB reverse routes, restricts
inputs to `qa/mobile/flows/`, writes run metadata under ignored evidence, and
clears the unfiltered device logcat, Maestro CLI log, and raw UI hierarchy
after execution:

```powershell
.\qa\mobile\run-readonly-flow.ps1 `
  -Serial <current-device-serial> `
  -Flow .\qa\mobile\flows\expo-go-project-launch.yaml
```

Expo Go runs the project inside `host.exp.exponent`; do not call `launchApp`
with Matchhai's standalone ID. The flow uses `openLink` for the local Expo URL
and does not clear application state. Maestro selectors should use visible
semantic text until stable `testID` values are confirmed in source and on the
phone. Add only the identifiers a verified flow needs.

The read-only search flow demonstrates text input and clearing a throwaway
query without submitting it or opening a result:

```powershell
.\qa\mobile\run-readonly-flow.ps1 `
  -Serial <serial> `
  -Flow .\qa\mobile\flows\player-discover-search-input-readonly.yaml
```

The venue search flow checks a synthetic no-match query and clears it without
opening a venue:

```powershell
.\qa\mobile\run-readonly-flow.ps1 `
  -Serial <serial> `
  -Flow .\qa\mobile\flows\player-venue-search-readonly.yaml
```

The team-filter flow switches to Browse, applies the Recruiting Now filter,
checks that the active count changes, resets it, and returns Home. The filter
refresh is a read-only Convex query:

```powershell
.\qa\mobile\run-readonly-flow.ps1 `
  -Serial <serial> `
  -Flow .\qa\mobile\flows\player-discover-team-filter-readonly.yaml
```

The Rooms filter flow selects FC26, verifies the active-filter count, restores
All, and returns Home using the same read-only runner:

```powershell
.\qa\mobile\run-readonly-flow.ps1 `
  -Serial <serial> `
  -Flow .\qa\mobile\flows\player-discover-matchroom-filter-readonly.yaml
```

The Players and Venues filter flows also change a query filter, verify its
active count, restore the default selection, and return Home:

```powershell
.\qa\mobile\run-readonly-flow.ps1 `
  -Serial <serial> `
  -Flow .\qa\mobile\flows\player-discover-player-filter-readonly.yaml

.\qa\mobile\run-readonly-flow.ps1 `
  -Serial <serial> `
  -Flow .\qa\mobile\flows\player-discover-venue-filter-readonly.yaml
```

The public-profile flow opens a result by tapping the card identity area away
from Add, verifies generic profile sections, and returns without using friend,
report, or block actions:

```powershell
.\qa\mobile\run-readonly-flow.ps1 `
  -Serial <serial> `
  -Flow .\qa\mobile\flows\player-discover-public-profile-readonly.yaml
```

The public-team detail flow opens a team through its captain text, verifies the
generic details, stats, and lineup headings, then returns without requesting
membership or using team controls:

```powershell
.\qa\mobile\run-readonly-flow.ps1 `
  -Serial <serial> `
  -Flow .\qa\mobile\flows\player-discover-public-team-detail-readonly.yaml
```

The Players and Teams list flow verifies search/list states without opening
individual records. Run it with the same wrapper and explicit ADB serial:

```powershell
.\qa\mobile\run-readonly-flow.ps1 `
  -Serial <serial> `
  -Flow .\qa\mobile\flows\player-discover-player-team-lists-readonly.yaml
```

The My Teams flow opens only the list/search state; it does not select a team:

```powershell
./qa/mobile/run-readonly-flow.ps1 `
  -Serial <serial> `
  -Flow ./qa/mobile/flows/player-my-teams-list-readonly.yaml
```

The Home and Profile flows use relative points inside the Galaxy A32's verified
tab bounds because the accessibility labels have zero bounds. Recheck the tab
positions before reusing these flows on a different device. The Profile route
checkpoint visually confirmed Profile, My Games, and Connected Platforms; its
retained screenshot is sanitized to hide account and platform identifiers. A
read-only Edit Profile route check also confirmed the Edit Profile and Basic
Info headings without saving changes. My Matchrooms was opened from Profile's
Recent Matches section; the search and Hosted/Joined tabs rendered, and tab
switching returned cleanly. No matchroom card was opened. Its flow uses the
second indexed `View All` occurrence because Profile also has a My Teams link
with the same label. Team detail was checked read-only from My Teams; Team Stats
and Lineup rendered, and no team actions were used. Schedule was opened from
the Home menu; Upcoming, Waiting, and History tabs switched. A synthetic
no-match query showed the schedule empty state, then cleared; no schedule item
was opened because lobby detail can run lifecycle sync and booking status can
poll an active Easypaisa attempt. My Reports was also opened; Pending, Reviewed,
and Resolved tabs switched. A conditional read-only flow opened an existing
own-report detail, checked the generic detail/timeline headings, and returned
without retaining report text or a screenshot. My Friends search accepted a
synthetic no-match query, showed the empty-result message, cleared it, and
switched to Offline; no profile or chat was opened. The Blocked Players list
rendered its populated state, but no Unblock control was selected and no names
were retained. My Challenges opened with
Active/History tabs, then a conditional read-only flow opened an existing
workspace, checked its generic heading, and returned. The list/detail repair
helpers are no-ops in this branch; no payment, accept/reject, venue, lineup,
chat, or share control was used.

**My Games boundary:** source review of `app/(player)/profile/game-details.tsx`
shows that initial profile loading is a read-only `getById` query. An effect
then automatically calls `refreshUserStats` when the selected game is active
and the profile has a matching Steam, FACEIT, or PSN identifier. The Convex
action can contact the external provider, then write returned platform stats,
sync timestamps, and recalibrated skill scores through `updatePlatformLinks`.
Save and assessment controls also mutate profile preferences. A read-only
aggregate of founder-local QA marked profiles found two Steam/FACEIT-linked
profiles with an active matching game, but did not safely map those rows to an
alias. Since the handset's signed-in alias is unknown, do not open My Games
details on the shared phone. Test rendering with a mocked refresh service;
test provider behavior only in an isolated local fixture with mocked provider
responses and disposable profile state. Do not refresh real provider accounts.

The session-restore flow stops Expo Go without clearing state, reopens the
local project, and checks that the player tabs return:

```powershell
./qa/mobile/run-readonly-flow.ps1 `
  -Serial <serial> `
  -Flow ./qa/mobile/flows/player-session-restore-readonly.yaml
```

`qa/mobile/evidence/` is ignored by Git. Save reviewed screenshots, sanitized
app-scoped logs, Maestro command metadata, and JSON run records there. Never
save credentials, unfiltered device logs, raw UI hierarchies, or personal phone
data in evidence. The local wrapper clears raw device logcat, Maestro CLI logs,
and UI hierarchies after every run. It also snapshots Maestro's default
`%USERPROFILE%\.maestro\tests` output root and scrubs artifacts created by each
wrapped run. On failures, nonempty default-output screenshots are copied into
ignored evidence for review; passing-run duplicates are removed. Inspect
screenshots before using them as evidence; redact account/private content or
clear unrelated captures. Direct Maestro CLI runs outside this wrapper still
require a manual artifact audit.

The 2026-12-02 evidence hygiene audits zeroed 34 legacy evidence logs
(8,477,387 bytes) and six raw hierarchy dumps, then 74 legacy default-output
files (4,486,962 bytes); no nonempty default-output logs, hierarchies, or
screenshots remained at audit time. The wrapper's default-output cleanup was
verified on a physical-device run.

Before starting Maestro, the read-only runner checks Android keyguard state with `adb shell dumpsys window`. If the phone is locked, it stops before adding ADB reverse routes or creating evidence directories. Unlock the phone before running flows; the runner does not bypass the lock screen.

## Credentials and fixture safety

The existing `.maestro` flows are a state-changing synthetic suite; several
clear app state, and flows create matchrooms, requests, booking intents,
payments, or result decisions. Do not run them against Expo Go or shared local
fixtures until every fixture, expected mutation, financial/resource effect,
and cleanup path has been verified and explicitly authorized. A test login may
use an existing approved QA account only through an existing protected local
handover. Never put passwords in YAML, command arguments, screenshots, reports,
or commits. Do not seed data, change roles/KYC, rotate credentials, spend shared
balances, or remove existing records as part of setup.

The current repository contains no `.maestro/.env.e2e` file. The older
`.maestro/README.md` documents command-line `-e` credential injection; avoid
that form because secrets can appear in process arguments. Load authorized
credentials only from a protected local store into the runner's environment.
The current audit also found no QA credential variable names in the process or
`.env.local`, no expected test credential files, and no Matchhai/QA-named
Windows Credential Manager target. `docs/TEST_DATA.md` lists code fixtures and
example staging identities, not a protected login handover. If no protected
handover is available, other-account login is blocked until the founder
provides access through that mechanism.

### Read-only roster check (2026-12-02)

The local Convex `users` table was queried by the expected aliases and returned
seven profile matches. Only aliases and QA-relevant state are recorded here;
names, email addresses, and document IDs were omitted. `authId` being present
does not prove Better Auth password login is available.

| Alias | Profile state | `users.authId` / Better Auth | Synthetic / verification state | Login or role gate |
|---|---|---|---|---|
| Player 01 | Player profile found | `authId` present; Better Auth component record/password login not independently verified | Demo and founder-local-QA markers; synthetic-local KYC marker; marked verified; no identity-verification rows | Not suspended; password change not required |
| Player 02 | Player profile found | `authId` present; Better Auth component record/password login not independently verified | Same synthetic and verified markers as Player 01; no identity-verification rows | Not suspended; password change not required |
| Player 03 | Player profile found | `authId` present; Better Auth component record/password login not independently verified | Founder-local unverified marker; KYC `not_started`; marked unverified; no identity-verification rows | Zero wallet/held balance; not suspended; preserve this KYC state |
| Zone Admin 01 | Zone account found | `authId` present; Better Auth component record/password login not independently verified | Founder-local-QA and synthetic-local KYC markers; marked verified; one owned zone | Not suspended; password change not required |
| Zone Admin 02 | Zone account found | `authId` present; Better Auth component record/password login not independently verified | Same synthetic and verified markers; one owned zone | Not suspended; password change not required |
| Super Admin 01 | System super-admin profile found | `authId` present; Better Auth component record/password login not independently verified | Demo and founder-local-QA markers; KYC unset | Active; password change not required |
| Super Admin 02 | System super-admin profile found | `authId` present; Better Auth component record/password login not independently verified | Not marked demo and no founder-local-QA seed marker; KYC unset | Active but `mustChangePassword=true`, with no password-change timestamp; do not attempt login or reset |

No role/KYC/password changes were made. Protected credentials were unavailable,
so only profile-state existence was verified; this does not satisfy persona
login or physical role-navigation coverage.

### Stateful end-to-end fixture proposal (not provisioned)

Run stateful scenarios only in a disposable local Convex deployment or an
explicitly isolated test namespace with generated synthetic users, synthetic
wallet funds, and resettable fixture IDs. The fixture harness should create a
known initial state, capture the allowed mutations, assert the final state,
and delete only records it created through a scoped cleanup function. A run
must stop if any fixture ID belongs to the persistent shared database. Never
use whole-database reset as cleanup.

| Scenario family | Minimum isolated roles/data | Change and cleanup boundary |
|---|---|---|
| Rooms, join requests, captain approval, teams and invitations | Two player identities; one synthetic team and room | Create room/team membership and invite records; remove only those run-owned records |
| Blocks and reports | Reporter, subject, and moderator identities | Create one synthetic block/report; resolve/delete only the generated report and relationship |
| Venue booking and counter-offers | Player plus Zone Admin; synthetic venue, branch, and resource | Create an isolated resource and booking request; close request and remove the generated resource only after assertions |
| Wallet simulation, reservation, receipt and refund | Player with a bounded synthetic wallet ledger; booking context when required | Use test-only simulated entries and stable idempotency keys; assert ledger and receipt; discard the isolated deployment after run |
| Moderation | Reporter, subject, Super Admin | Exercise one seeded report in isolation; preserve internal-note visibility rules; cleanup only fixture report and user documents |
| Multi-account and multi-device flows | Role accounts above; second physical Android device only for simultaneous sessions | Sequential role tests may use one phone; two-device concurrency remains unverified until a second device is available |

Before any shared-environment scenario, the founder must approve the exact
fixture, expected records and financial effects, and cleanup procedure. No
fixture or seed data was created for this proposal.

**First approval proposal:** create a temporary local Convex deployment in a
separate directory (never `.convex/local/default`) with two synthetic players,
one synthetic Zone Admin, one test team, one room, one venue/resource, and a
bounded synthetic wallet ledger for a burner player. The pilot should cover
room creation, a second-player join request, captain approval, one booking
request/counter-offer, a test-only wallet reservation and receipt, then one
report reviewed by a seeded test moderator. All expected records and ledger
entries stay inside that deployment; no provider is contacted. Capture only
sanitized assertions, then stop its process and delete that temporary
deployment directory. This disposable-local pilot requires approval of its
scenario values and cleanup before implementation; it does not use or copy the
seven persistent shared QA accounts.

## Commands and limitations

```powershell
$qaToolsRoot = Join-Path $env:LOCALAPPDATA 'Matchhai-QA-Tools'
$env:JAVA_HOME = Join-Path $qaToolsRoot 'jdk-17\jdk-17.0.21.1+2'
$env:Path = "$($env:JAVA_HOME)\bin;$(Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools');$(Join-Path $qaToolsRoot 'maestro\maestro\bin');$env:Path"
java -version
adb version
adb devices -l
maestro --version
maestro list-devices
maestro hierarchy
```

Use `adb -s <serial> exec-out screencap -p > qa/mobile/evidence/checkpoint.png`
for an authorized screenshot, and inspect it before reporting a visual result.
Use `adb -s <serial> logcat` only with a narrow Matchhai/React Native filter;
redact secrets and personal data before saving. `maestro hierarchy` is
preferred for structured screen inspection. Never collect a full personal
device dump.

The verified setup uses authenticated Wireless debugging for ADB, laptop LAN
for Metro, and ADB reverse for local Convex/Better Auth. Maestro MCP is an
optional local stdio server configured with its HTTP viewer disabled; restart
Codex to load its updated configuration. Physical-device launch, password
recovery presentation, registration presentation, read-only search text input,
Home tab navigation, player session restoration, venue search, Players/Teams
and My Teams list presentation, venue detail navigation, screenshot,
hierarchy, and scrcpy bridge checks have run. The app showed a
session-refresh network warning
before a forced cold reload; the latest reload had no matching network/auth or
fatal-exception warning in the sampled app logs. This does not establish
authenticated backend behavior. After the founder authenticated the approved
synthetic player account on the phone, the Wallet Overview and Transactions
surfaces remained on a spinner for more than 20 seconds; no balance, history,
empty state, or visible error appeared. See the sanitized wallet screenshot in
ignored local evidence and the coverage inventory.

**Wallet safety caveat:** source review found that focusing the Wallet route
automatically invokes `repairRejectedRefundsForCaptain`, a mutation that can
repair rejected team-challenge refunds and patch challenge payment state. This
was triggered once during Wallet navigation in this session before the behavior
was discovered. Its result was not captured, so whether it changed any record
or balance is unknown. Do not revisit Wallet as a read-only route until this
automatic mutation is reviewed or the fixture is confirmed safe.
The current Convex CLI `logs --deployment local` path did not provide local
history: it attempted an `api.convex.dev` deployment metadata request and failed
with `InvalidDeploymentName` before returning logs. Do not use that command as
evidence about this local deployment until a supported local log interface is
confirmed.
Later read-only checks found a completed Player 01 refund with reason
`booking_request_rejected`, which is unrelated to the team-challenge repair and
predates the Wallet screenshot. Player 01 currently has one pending/unpaid
team challenge; Player 02 has no current team-challenge row in the inspected
scope. A Player 02 `hold_capture` is timestamped after the screenshot. The
current Player 01/02 wallet snapshots differ from an older founder tracker
snapshot. None of these observations establishes whether the earlier Wallet
focus mutation changed a record or balance; there is no before/after snapshot
or log window covering the screenshot time. No further Wallet navigation or
financial mutation was performed.
Expo Go cannot exercise custom native modules unavailable in Expo Go; document
those cases as native-build dependent instead of using a production APK/EAS
build. This work did not use an emulator, cloud testing, Tailscale, tunnels, or
a payment gateway. ADB used Android's authenticated Wireless debugging over
the local Wi-Fi network, as authorized by the user.
The app requests portrait orientation in `app.json`. A temporary Android
landscape rotation request did not rotate the display while normal orientation
handling remained enabled; the original portrait rotation setting was restored.
Landscape layout behavior is therefore blocked in the current app build rather
than reported as tested.

## Coverage and status

See [coverage inventory](./coverage.md) and the ignored local evidence under
`qa/mobile/evidence/`. The inventory distinguishes observed unauthenticated
screens from untested authenticated routes; it is not founder acceptance.
QA-001 remains unresolved: the Wallet loading gate is still not attributed to
one pending request, and the historical native text runtime error was not
reproduced. The initial default-timeout batch had one `WalletCompleteHistory`
timeout; its focused rerun passed, and the full three-suite rerun passed 26/26
with a 15-second per-test timeout. The React Native primitive-child exception
did not appear, but this does not establish a fix. Do not reopen the shared Wallet
route until it can be exercised through isolated fixtures or a reviewed
read-only mechanism. No protected credential handover was present. QA-013
financial policy remains unapproved. PRIV-001 remains for the next workstream.
The four desktop QA-SYNTHETIC receipt PDFs were audited for page count, financial labels, match codes, and QR payloads. The handset Expo Print smoke passed on the Galaxy A32: a synthetic one-page PDF was generated and audited locally, then both the captured file and app-cache copy were deleted. The retained proof screenshot and runner summary are under `evidence/runs/20261202-170242-012/`. The later lock-screen attempt was a valid preflight block and did not call Print. On 2026-12-02, after the founder unlocked the phone, `expo-go-project-launch.yaml` passed again in run `evidence/runs/20261202-174437-843`.
The canonical 212 payment-migration criteria and statuses were not changed.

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

## Development continuation — 2026-12-03

The separate core-defect workstream has since committed PRIV-001-A through
PRIV-001-E and completed ENV-003's read-only seven-account verification. Focused
privacy/payment evidence and limitations are recorded in
[`docs/payments/FOUNDER_DEFECT_REGISTER.md`](../../docs/payments/FOUNDER_DEFECT_REGISTER.md)
and [`docs/payments/FOUNDER_TEST_EXECUTION_TRACKER.md`](../../docs/payments/FOUNDER_TEST_EXECUTION_TRACKER.md).
QA-013's no-venue broadcast settlement gap is also corrected and covered by
focused Convex tests; general cancellation/refund policy remains unapproved.
QA-001 remains unresolved: Wallet loading dependencies are traced, but the
historical spinner and native text exception were not reproduced. No broad E2E
or persistent database mutation was performed. These implementation commits do
not change the historical physical-device coverage recorded above, and the 212
canonical payment-migration criteria remain unchanged.
