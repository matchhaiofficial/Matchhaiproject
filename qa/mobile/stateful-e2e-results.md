# Stateful Matchhai QA results

## Handover checkpoint — 2026-12-03 (comprehensive E2E deferred)

The founder stopped further application-wide/state-changing E2E execution for
this handover. No new scenario was started. The last known physical scenario
was Player 03's Discover-to-room attempt, which failed before any join,
reservation, booking, or wallet mutation. No in-flight Maestro scenario was
reported at handover. Do not treat comprehensive stateful E2E as complete.

### Preserved environments and credentials

- Persistent QA data remains at
  `D:\matchhai_payfast\.convex\local\default`; its database file exists.
  Persistent service ports 3210/3211 were not listening at the read-only
  handover check. No reset, reseed, deletion, or persistent database write was
  performed.
- The existing disposable deployment was preserved at
  `%LOCALAPPDATA%\Matchhai\qa-stateful-e2e\qa-stateful-disposable`, deployment
  `anonymous:anonymous-qa-stateful-disposable`, marker
  `matchhai-stateful-e2e-2026-12-02`, database
  `.convex\local\default\convex_local_backend.sqlite3`. The database was not
  reset, reseeded, deleted, or recreated. At handover, the local backend owned
  loopback listeners 3220/3221 and Metro owned 8082; this is a process/port
  observation, not a fresh full identity-verifier run.
- The prior full isolation verifier passed with backend/database roots, Metro
  root, local-only endpoints, health checks, device reverse routes, deployment
  marker, and fixture marker verified. Persistent ports were not routed to the
  device. Do not run state-changing flows until that verifier is run again.
- Protected synthetic credentials and the updated disposable Super Admin 02
  credential remain outside Git at
  `C:\Users\pds\.codex\private\matchhai-stateful-e2e\credentials.json`.
  The authorized password-change workflow, fresh authentication, role route,
  and normal logout passed. The credential contents are not recorded here.
- Maestro, Wireless ADB, scrcpy, automation scripts, and environment isolation
  safeguards remain installed/preserved. The founder reported that the Galaxy
  A32 was charging. Its connection/charge state was not freshly queried for
  this handover.

### Completed infrastructure and actual verification

Committed QA infrastructure includes the fail-closed disposable verifier,
bounded ADB timeouts, strict Maestro terminal-summary parsing, explicit
test identifiers, role and wallet flow definitions, read-only/stateful runner
scripts, and sanitized QA documentation. The relevant runner and verifier
files are identical between the primary checkout and disposable source root.
No confirmed product correction was made by this QA work. Source changes in the
disposable snapshot that are not part of those synchronized QA files remain
unpromoted; the disposable tree has no Git metadata, so its full source delta
cannot be attributed safely. At the 2026-12-03 handover, a read-only hash comparison found identical
`run-stateful-flow.ps1`, `verify-stateful-environment.ps1`, Wallet screen,
`convex/zoneWallet.ts`, `convex/runtimeEnv.ts`, `convex/paymentModel.ts`, and
`.maestro/README.md`. The disposable copy differs from primary in the fixture
provisioner, the two Super Admin 02 password-flow YAML files, and QA docs
(those docs were updated in primary for this handover). No source-root patch was
copied during handover. The disposable tree also contains environment-specific
loopback/password orchestration and booking flow files; they remain local and
were not committed or promoted. Its zero-byte `{clearTimeout(t)` top-level
file is a temporary artifact and was left untouched. The disposable `.env.local`
and protected evidence remain local and were not read or committed.

Actual recorded results: disposable isolation verifier passed; the seven
representative role accounts passed identity/role navigation and normal
logout, including the authorized disposable Super Admin 02 password change;
physical disposable Wallet overview/history/filters/reopen passed; focused
typecheck passed; primary focused Jest passed 26/26 and focused Convex passed
109/109; 71 YAML files parsed; four strict runner-summary cases passed. Earlier
checks and their exact commands remain in the sections below. These results
are not a claim that all nine original completion gates passed.

The Wallet spinner was not reproduced on the disposable phone. No rejected
refund fixture was eligible, so refund repair made no observed mutation; this
does not establish the historical spinner's cause. The source trace found no
spinner dependency on the asynchronous refund-repair mutation. A service query
without a client timeout is a possible indefinite-loading dependency only if
it never settles; that cause was not observed or confirmed. QA-001 remains
unresolved and QA-013 remains unapproved.

### Incomplete operations and remaining scenarios

Player 03 authenticated successfully. Discover navigation failed before join
submission, and the failure screenshot showed the Android launcher. No join,
approval, block/unblock, report, booking/payment, or receipt state change from
that attempt is known to have occurred. Comprehensive matchroom creation/join
and approval, explicit block/unblock, report submission, wallet-funded and
Zone Admin booking context, booking acceptance, actual booking-generated PDF,
QR payload decode, and native PDF save/share remain unrun. The previous
synthetic Expo Print sample is not an actual booking receipt. Two-device
concurrency was not performed.

Disposable fixtures remain present (latest read-only query recorded 18
synthetic accounts, 2 zones, 4 branches, 48 resources, 2 teams, and PKR 240,000
opening credits). That is the opening-credit fixture total, not current wallet
balances. Do not reset or duplicate credits. No fixture cleanup was performed.

### Git and continuation handoff

Primary branch `feature/payfast-gateway-migration` is at
`47c596117a063654572c23af6ec9b506e16c8f1e` before the handover documentation
checkpoint. Earlier QA commits are `24e6379`, `48e39c2`, `9b60762`, and
`47c5961`; no push was made. The unrelated dirty worktree and untracked files
listed by `git status` at handover were preserved and are not included in the
QA checkpoint. The disposable source root is an independent snapshot without a
Git repository; the QA runner/verifier changes are synchronized, while its
other source changes were not promoted. No credentials, database contents,
private environment configuration, or raw sensitive evidence were committed.

Subsequent Codex chats can reuse the existing deployments, tools, verifier,
scripts, protected credentials, and sanitized results in `qa/mobile/README.md`,
`qa/mobile/stateful-e2e-readiness.md`, `qa/mobile/coverage.md`, and this file.
Verify isolation and current device state before any scenario. Preserve the
founder's dedicated development workstreams: PRIV-001-A through PRIV-001-E,
ENV-003, QA-001, QA-013, and DOC-001. Full implementation is deferred to the
existing dedicated development chat. Comprehensive stateful E2E is deferred,
not complete.

## Authoritative continuation update â€” 2026-12-03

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

### Follow-up execution checkpoint â€” 2026-12-03

The isolation verifier was rerun from the disposable project and exited 0. It
verified loopback listeners 3220/3221, disposable backend process and SQLite
paths, Metro 8082 ownership, authorized Galaxy A32 identity, reverse routes
3220/3221/8082 with no 3210/3211 routes, HTTP 200 health checks, and matching
server and fixture markers. A read-only fixture query returned 18 synthetic
accounts, two zones, four branches, 48 resources, two teams, and PKR 240,000 in
opening credits. No reseed or persistent database write occurred.

Player03 authenticated through the strict `login-player.yaml` flow and reached
Home with the disposable marker. A follow-up room-join flow failed at its
navigation step: after returning to Home, Maestro could not find the Discover
control; its failure screenshot showed the Android launcher. No join request,
reservation, or wallet mutation was submitted. The phone was authorized and
connected, but battery was 8% and discharging at the last check, so further
physical actions await charging and reconnection. This attempt does not count
as room lifecycle coverage.

Disposable verification in this continuation: `npm run typecheck` exited 0;
all 60 YAML files under `qa/mobile` parsed with `js-yaml.loadAll`; runner
completion-summary checks passed four cases (complete, incomplete, failed, and
interrupted); and seven focused Jest suites passed 26/26 tests across Wallet,
refund recovery, booking receipt, and zone booking state. `git diff --check`
reported no whitespace errors. A first YAML validation used a single-document
parser and failed on Maestro's two-document format; the corrected multi-document
parse passed. The strict runner and added test identifiers are synchronized
between the primary repository and disposable source snapshot.

The isolation verifier was rerun with sentinel process values for all four
Convex environment variables; it passed and restored every original process
value after the identity and fixture queries. Its stage output again reached
the fixture identity check and returned a passing JSON result.

ADB device discovery and reverse-route inspection are now bounded to 10
seconds with explicit timeout and exit-code errors. A synthetic sleeping-process
probe verified the timeout path in 10.2 seconds; the normal verifier passed
with the actual authorized phone. The correction is present in both the primary
repository and disposable source snapshot.

The focused Convex regression command was rerun against seven existing suites
in the disposable source tree and passed 109/109 tests:
`npx vitest run --testTimeout=60000 convex-test/walletIntegrity.test.ts convex-test/walletCompleteHistory.test.ts convex-test/teamRefundBoundary.test.ts convex-test/refundIntegrity.test.ts convex-test/zoneWalletSettlement.test.ts convex-test/zoneWalletMoneyBoundary.test.ts convex-test/zoneWalletHistoryBoundary.test.ts`.

The primary worktree independently passed `npm run typecheck` (exit 0), the
same seven focused Jest suites (26/26), and the same seven Convex suites
(109/109). `js-yaml.loadAll` parsed all 71 YAML files across `qa/mobile` and
`.maestro`. These checks include the current primary working-tree sources;
unrelated changes remain uncommitted.

The actual populated booking receipt, matchroom join/approval, receipt QR
decoding, and native save/share remain unverified. Gate 1 is currently passed;
Gates 2â€“4 retain the earlier documented results; Gate 5 is partial; Gate 6 is
not run; Gate 7 passed the checks listed above. Gates 8â€“9 now have a scoped
local QA commit containing the primary-source automation changes and
sanitized documentation. Unrelated worktree changes remain uncommitted.

### Wallet spinner dependency trace

The pre-change source trace in this record was inaccurate about history: the
screen fetched its first page on mount and filter/user changes. Current source
defers that read until Transactions is selected; both first-page history and
booking-request/offer count reads now have 15-second deadlines with visible
retry UI. The deadline bounds the client loading state but does not cancel the
underlying read. The rejected-refund repair mutation still runs on focus and is
not awaited by the loading gate; its financial behavior is unchanged. Auth
bootstrap and wallet-summary subscription remain possible unbounded loading
gates. These defensive UI changes do not establish the cause
of the historical device spinner, and the native text exception remains
unreproduced. Disposable-device retest is pending.

Run date: 2026-12-02
Workspace: `D:\matchhai_payfast`
Branch: `feature/payfast-gateway-migration`

## Continuation â€” 2026-12-03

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
| `zone-admin-01` app login and role route | Role route observed on device: Dashboard, Branches, Profile and the disposable banner. The first assertion expected â€œZone Dashboardâ€ while the implemented title is â€œDashboardâ€; that assertion was corrected. UI logout passed |
| `super-admin-01` app login and Super Admin dashboard | Passed |
| `super-admin-01` UI logout | Passed |
| `super-admin-02` mandatory password-change gate | Passed; no password input or change submitted |

The verified-player profile-navigation probe asserted an unavailable â€œUsernameâ€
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

### Core defect development continuation — 2026-12-03

After the QA-AUTO handover checkpoint, the primary branch received Wallet
loading hardening (`75c1dc0`) and isolated matchroom-leave settlement evidence
(`c864cda`). The Wallet overview no longer starts a history read; history and
booking-request/offer count reads have 15-second client deadlines and visible
retry states. An unbounded booking-intent subscription used for totals no
longer blocks balance/history rendering, and derived totals stay hidden until
that query resolves. The original physical spinner and native text exception
remain unresolved; the Wallet UI suite passed 9/9 and TypeScript passed. The leave
mutation suite passed 2/2 and verified concurrent once-only release, wallet
credit notification deduplication, room roster/seat changes, room-level venue
resource retention, and unchanged captured-fund behavior. No financial policy
was changed.

A fresh read-only availability check after these changes found no attached ADB
device and no listeners on Metro 8081/8082 or local QA service ports
3210/3211/3220/3221. No app route or live local database was accessed. All
physical Wallet retest remains pending. No persistent/disposable fixture write,
database reset, provider call, cloud deployment, or push occurred. Unrelated
primary worktree changes remain preserved. This source continuation does not
restart or claim completion of the deferred comprehensive E2E campaign.

### Read-only environment recheck — 2026-12-04

The current workspace has no attached Android device (adb devices -l returned
an empty device list). The persistent service ports 3210/3211 and Metro 8081
were not listening. Loopback listeners were present on 3220/3221 and Metro 8082,
matching the documented disposable-service ports, but this check did not
revalidate their process roots, deployment marker, database identity, or app
bundle. No device route, database, account, or financial state was accessed.
Do not use these listeners for a state-changing flow until the full disposable
isolation verifier is rerun. This is a read-only availability update, not a
resumption of the deferred comprehensive E2E campaign.

### Disposable verifier and identity recheck - 2026-12-04

The current primary-checkout verifier was run from the dedicated disposable
source root. It verified the disposable source root, local Convex database and
storage paths, loopback listener ownership for backend ports 3220/3221, and
Metro 8082 ownership. It stopped at `authorized-phone-and-adb-reverse` because
no authorized Galaxy A32 was attached; consequently the full verifier did not
pass and no Maestro flow ran.

The verifier's two server operations are read-only `query` functions. Their
implementations were inspected, then both were invoked from the verified
disposable root with inherited Convex deployment-selection variables cleared.
The deployment query returned marker `matchhai-stateful-e2e-2026-12-02`,
`disposable-local`, site port 3221. The fixture query returned seeded version 1,
18 accounts, 2 zones, 4 branches, 48 resources, 2 teams and synthetic wallet
credit total PKR 240,000. These queries did not mutate the disposable database.
Physical flows remain gated on an attached authorized device, required reverse
routes, and a full successful verifier run. The persistent ports 3210/3211 and
Metro 8081 were not listening. Separately, only the persistent SQLite schema
and internal table-summary metadata were inspected offline in read-only mode
while assessing ENV-003; no profile, auth, wallet, booking, or other application
records and no credentials were read.

### QA-001 source-parity correction - 2026-12-04

A fresh read-only comparison against the current primary branch found that the 2026-12-03 disposable Wallet screen parity had since become stale. Current primary `app/(player)/wallet.tsx`, `src/context/AuthContext.tsx`, and `src/features/payments/ChallengeRefundRecovery.tsx` differ from the disposable source. The disposable copies do not include the primary 15-second Wallet read/summary/auth deadlines or visible retry/unavailable UI for those failures. The prior physical disposable Wallet pass is retained as historical route evidence only and does not verify those primary fixes. Current `convex/wallet.ts`, `src/services/convex/bookingRequestService.ts`, and `src/components/AppErrorBoundary.tsx` match; the `repairRejectedRefundsForCaptain` mutation body inspected in `convex/teamChallenges.ts` matches. No files were synchronized because there is no connected Android device for a targeted retest. Before that retest, sync the three reviewed primary UI/auth files, confirm Metro/backend roots remain disposable, and rerun the bounded isolation verifier. QA-001 remains open; the persistent spinner and historical primitive-child error are not resolved by the earlier disposable pass.

### QA-001 reviewed source synchronized to disposable - 2026-12-04

After discovering the earlier handset run used stale UI/auth source, copied only the reviewed primary `app/(player)/wallet.tsx`, `src/context/AuthContext.tsx`, and `src/features/payments/ChallengeRefundRecovery.tsx` into the verified disposable source root. All three SHA-256 hashes now match primary. `npm run typecheck` passed in the disposable checkout. A post-sync process check confirmed backend ports 3220/3221 and Metro 8082 still belong to the disposable source root; Metro `/status` returned HTTP 200. Direct SDK `adb devices -l` remained empty, so no physical Wallet route or stateful flow ran. No credentials, database, wallet, or fixture data were accessed or changed. The historical disposable Wallet pass remains stale-source evidence; current primary loading behavior still needs targeted device retest.
