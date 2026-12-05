# Matchhai Manual Application Testing Checklist

**Version:** 1.0
**Generated:** 2026-12-06 (Asia/Karachi)
**Source checkpoint:** `8021a3cbe9c732476d30d5fe7415f17361000ab8` at generation; see final repository commit for this document.
> **Current applicability:** The December 5 source checkpoint was rechecked against this checkout. The later committed revenue-reconciliation closeout changes no founder-facing payment flow; the existing manual cases remain applicable and unchecked. The working tree also contains an uncommitted `src/services/convex/matchService.ts` financial-cancellation error-handling change; it is not manual acceptance evidence and needs a focused UI review after that source change is finalized.
**Environment:** Approved local disposable QA only; never production.
**Tester:** ____________________    **Test date:** ____________________
**Overall status:** ☐ Not started  ☐ In progress  ☐ Accepted  ☐ Not accepted

<!--PAGEBREAK-->
## How to use this checklist

This checklist is for the founder and authorized Matchhai partners. It covers manual app acceptance that source tests cannot replace. Begin with PREP-001. Use the exact test accounts and synthetic fixtures described below. Leave every result unchecked until a person performs that test.

The canonical payment inventory remains the source of truth for all 212 original payment requirements and their current statuses: [`docs/payments/07_TEST_INVENTORY.md`](../payments/07_TEST_INVENTORY.md). This checklist does not change those statuses. The traceability appendix lists all 212 requirement IDs and their status as found when this file was generated.

### Safe test environment

- The approved stateful disposable root is `%LOCALAPPDATA%\Matchhai\qa-stateful-e2e\qa-stateful-disposable`. Its documented marker is `matchhai-stateful-e2e-2026-12-02`; expected local ports are Convex 3220, Better Auth 3221, and Metro 8082. These are reference values. Verify live process paths, database path, marker, and ports with `qa/mobile/verify-stateful-environment.ps1` before every stateful run.
- The persistent checkout database is `D:\matchhai_payfast\.convex\local\default`. Do not run financial, refund, evidence deletion, migration, or state-changing acceptance against it.
- Never use production, a cloud deployment, a real payment account, a real venue booking, or real customer evidence.
- If the verifier fails, the device is not authorized, the account is at an unexpected password gate, or the fixture is missing, mark the test Blocked and stop. Do not repair or reseed either database as part of this checklist.
- State-changing cases require disposable fixtures prepared by the QA owner. No real wallet balance or provider transaction may be used.
- Physical-only tests require an authorized Android device and a successful isolation check. If no device is available, leave them Blocked; comprehensive E2E is not implied by this checklist.

### Accounts

| Alias | Role | Notes |
| --- | --- | --- |
| Player 01 | Player | Original synthetic player; captain-capable fixture where assigned |
| Player 02 | Player | Separate opposing player/captain fixture |
| Player 03 | Unverified player | Keep unverified; do not submit real identity information |
| Zone Admin 01 | Zone Admin | Use only its assigned synthetic venue and branches |
| Zone Admin 02 | Zone Admin | Separate venue/branch access check |
| Super Admin 01 | Super Admin | Authorized moderation and support actions |
| Super Admin 02 | Super Admin | Preserve its mandatory password-change gate |

Passwords are not printed here. Use the ACL-restricted credential handover at `%USERPROFILE%\.codex\private\matchhai-stateful-e2e\credentials.json`. Do not paste credentials into notes, screenshots, issues, Git, or chat. Use separate disposable actors for state-changing financial scenarios.

### Progress summary

| Section | Manual tests | Not started | Passed | Failed | Blocked | N/A |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A. Application startup and general navigation | 2 | 2 | 0 | 0 | 0 | 0 |
| B. Original QA accounts and role access | 4 | 4 | 0 | 0 | 0 | 0 |
| C. Player profile and verification | 1 | 1 | 0 | 0 | 0 | 0 |
| D. Wallet | 3 | 3 | 0 | 0 | 0 | 0 |
| E. Discover and player visibility | 2 | 2 | 0 | 0 | 0 | 0 |
| F. Matchroom creation | 2 | 2 | 0 | 0 | 0 | 0 |
| G. Matchroom joining | 1 | 1 | 0 | 0 | 0 | 0 |
| H. Captain functionality | 2 | 2 | 0 | 0 | 0 | 0 |
| I. Selected Venue booking lifecycle | 2 | 2 | 0 | 0 | 0 | 0 |
| J. Broadcast Venue lifecycle | 3 | 3 | 0 | 0 | 0 | 0 |
| K. Cancellation and refund lifecycle | 6 | 6 | 0 | 0 | 0 | 0 |
| L. Team Challenge | 1 | 1 | 0 | 0 | 0 | 0 |
| M. Zone Admin | 3 | 3 | 0 | 0 | 0 | 0 |
| N. Reporting and player blocking | 1 | 1 | 0 | 0 | 0 | 0 |
| O. Unified Report an Issue | 1 | 1 | 0 | 0 | 0 | 0 |
| P. Booking Support player workflow | 2 | 2 | 0 | 0 | 0 | 0 |
| Q. Evidence handling | 3 | 3 | 0 | 0 | 0 | 0 |
| R. Super Admin moderation | 1 | 1 | 0 | 0 | 0 | 0 |
| S. Super Admin Support Tickets | 4 | 4 | 0 | 0 | 0 | 0 |
| T. Revenue accounting and financial administration | 2 | 2 | 0 | 0 | 0 | 0 |
| U. Booking Status and receipts | 1 | 1 | 0 | 0 | 0 | 0 |
| V. Notifications | 1 | 1 | 0 | 0 | 0 | 0 |
| W. Additional existing manual acceptance scenarios | 5 | 5 | 0 | 0 | 0 | 0 |
| **Total app acceptance cases** | **53** | **53** | **0** | **0** | **0** | **0** |
| Pre-test safety gate | 1 | 1 | 0 | 0 | 0 | 0 |

**Critical-priority cases:** 23.  **Canonical provider-dependent cases currently blocked:** 62 (`METHOD-*` and `UAT-*`).

## Test order

1. Complete PREP-001 and confirm test account access.
2. Run read-only startup, role, profile, Discover, Wallet, receipt, and notification checks.
3. Prepare disposable fixtures and run matchroom, captain, venue, Team Challenge, and walk-in flows.
4. Run cancellation and refund tests only with isolated synthetic money and exact original references.
5. Run reporting, Booking Support, evidence, and Super Admin workflows.
6. Recheck Wallet/revenue, capture sanitized evidence, and complete sign-off.
7. Keep provider tests in the blocked appendix until the required provider evidence and authorization exist.

## A. Application startup and general navigation

### Test ID: PREP-001

**Test:** Confirm the test environment before signing in
**Priority:** Critical
**Test account:** Tester; no account needed
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** The stateful disposable verifier is available. No fixture or account has been changed.

**Steps:**

1. Open the current disposable QA source root described in `qa/mobile/README.md`.
2. Run `qa/mobile/verify-stateful-environment.ps1` from the disposable source root.
3. Check the reported source root, Convex data directory, deployment marker, Better Auth and Metro ports. Confirm the marker is `matchhai-stateful-e2e-2026-12-02`.
4. Continue only if the verifier passes and identifies the disposable instance. Stop if any value is missing or different.

**Expected results:**

- [ ] The source and database paths belong to the dedicated disposable environment.
- [ ] The deployment marker and local ports match the approved QA setup.
- [ ] No production or cloud endpoint is in use.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** ENV-003; DOC-001

### Test ID: APP-001

**Test:** Open Matchhai and check the first screen
**Priority:** High
**Test account:** Player 01
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** PREP-001 passed; approved local QA build is installed.

**Steps:**

1. Open the app from Expo Go using the verified disposable Metro URL.
2. Wait for the first screen to finish loading.
3. Use Home, Discover, Profile, and Back once each.

**Expected results:**

- [ ] The app opens without a red error screen.
- [ ] The expected screen appears after loading.
- [ ] Back navigation returns to the prior screen without closing the app.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** UI-001–UI-012; REG-001

### Test ID: APP-002

**Test:** Check text, dates, keyboard, and empty states
**Priority:** Standard
**Test account:** Player 01
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** Signed in to the verified disposable app.

**Steps:**

1. Open one existing search field and type a harmless query that matches no record.
2. Dismiss the keyboard and clear the query.
3. Open a date/time label and a PKR amount on an existing synthetic record.

**Expected results:**

- [ ] Text is readable at the device's current text size.
- [ ] The empty state is clear and clearing search restores the list.
- [ ] Date/time and money use the app's current Karachi-time and PKR presentation.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** REG-004; REG-005; NATIVE-012

## B. Original QA accounts and role access

### Test ID: ACC-001

**Test:** Sign in as both original player accounts
**Priority:** High
**Test account:** Player 01, then Player 02
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** Use only the existing protected synthetic credential handover; do not reset either account.

**Steps:**

1. Sign in as Player 01 and confirm the player identity and player navigation.
2. Sign out through the app.
3. Sign in as Player 02 and confirm the separate player identity and player navigation.
4. Sign out.

**Expected results:**

- [ ] Each account opens its own player profile and wallet.
- [ ] Signing out ends the prior session before the next account is used.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** ENV-003; REG-001; AUTH-001

### Test ID: ACC-002

**Test:** Check the unverified player account
**Priority:** High
**Test account:** Player 03 (unverified)
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** Use the original protected Player 03 account; do not change KYC or add funds.

**Steps:**

1. Sign in as Player 03.
2. Open Profile and the existing verification entry point.
3. Try only the read-only navigation to a feature that requires verification; do not submit identity data.

**Expected results:**

- [ ] The account remains unverified and displays the expected restriction.
- [ ] No real identity-verification provider opens and no wallet balance changes.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** ENV-003; REG-002; REG-003

### Test ID: ACC-003

**Test:** Check both Zone Admin roles and venue boundaries
**Priority:** High
**Test account:** Zone Admin 01, then Zone Admin 02
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** Use original role accounts and their existing venue assignments.

**Steps:**

1. Sign in as Zone Admin 01 and open the Zone Admin dashboard and branch list.
2. Sign out; sign in as Zone Admin 02 and open the same areas.
3. Try to open a venue or branch assigned only to the other account.

**Expected results:**

- [ ] Each account sees its own authorized dashboard and branch data.
- [ ] Cross-zone or unassigned branch details are denied.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** ENV-003; PRIV-001-D

### Test ID: ACC-004

**Test:** Check both Super Admin accounts and the password gate
**Priority:** Critical
**Test account:** Super Admin 01, then Super Admin 02
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Use the protected Super Admin credentials. Do not reset credentials.

**Steps:**

1. Sign in as Super Admin 01 and confirm Super Admin navigation.
2. Sign out and sign in as Super Admin 02.
3. If the required password-change screen appears, complete it only through the approved disposable account procedure, then sign out and sign in again.

**Expected results:**

- [ ] Both accounts are recognized as Super Admins.
- [ ] Super Admin 02 cannot skip its required password-change gate.
- [ ] No other user's password or session is changed.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** ENV-003; AUTH-003

## C. Player profile and verification

### Test ID: PROFILE-001

**Test:** Check verified and unverified player profiles
**Priority:** High
**Test account:** Player 01 and Player 03
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** Use original synthetic accounts; do not invoke a real KYC provider.

**Steps:**

1. Sign in as Player 01 and open My Profile, then return without saving.
2. Sign out; sign in as Player 03 and open the same profile and verification area.
3. Compare only the actions each account is allowed to use.

**Expected results:**

- [ ] Profile information loads and authorized profile navigation works.
- [ ] Player 03 remains unverified and cannot use verified-only actions.
- [ ] No provider request or profile mutation is made.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** ENV-003; REG-002; REG-003

## D. Wallet

### Test ID: WAL-001

**Test:** Open Wallet Overview and check the loading ceiling
**Priority:** Critical
**Test account:** Player 01
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** Use the latest primary source copied into the verified disposable build; record the starting displayed balance.

**Steps:**

1. Open Wallet Overview.
2. Wait for the balance and summary to load or show the unavailable state.
3. If a retry appears, tap Retry once and then leave Wallet.

**Expected results:**

- [ ] The screen does not remain on a spinner indefinitely.
- [ ] Balance or a clear unavailable message is shown.
- [ ] No native text-rendering error or red screen appears.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** QA-001; UI-001; UI-002

### Test ID: WAL-002

**Test:** Open Wallet Transactions and use its filters
**Priority:** High
**Test account:** Player 01
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** Use a synthetic account with known test history; do not create a payment for this check.

**Steps:**

1. Open Wallet Transactions.
2. Switch through the available transaction filters.
3. Use Reset or the equivalent control, then reopen Wallet.

**Expected results:**

- [ ] History loads, or a clear retry/error state is shown.
- [ ] An empty filter state is understandable.
- [ ] The same synthetic rows remain after reopening; no new ledger entry appears.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** QA-001; UI-007–UI-011

### Test ID: WAL-003

**Test:** Check Wallet loading recovery without network
**Priority:** High
**Test account:** Player 01
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** Only run against disposable QA after its operator has provided an approved way to simulate a temporary network failure.

**Steps:**

1. Open Wallet and wait for the initial data.
2. Use the approved local network-failure fixture; do not change device system time.
3. Wait for the retry or unavailable message, restore the fixture, and tap Retry.

**Expected results:**

- [ ] Wallet remains usable while a read is unavailable.
- [ ] Retry restores the balance/history.
- [ ] No credit, debit, refund, or repair is applied by a read-only retry.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** QA-001; UI-003; REG-011

## E. Discover and player visibility

### Test ID: DISC-001

**Test:** Search existing Discover lists
**Priority:** Standard
**Test account:** Player 01
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** Use the disposable app and existing synthetic listings.

**Steps:**

1. Open Discover and check Matchrooms, Players, Teams, and Venues.
2. Use an existing search or filter, then clear it.
3. Open a public profile or team detail only if the item is a synthetic fixture.

**Expected results:**

- [ ] Lists and filters respond and clearing restores results.
- [ ] Public details open without exposing private account data.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** REG-004; REG-005; UI-005

### Test ID: DISC-002

**Test:** Check blocked-player visibility
**Priority:** High
**Test account:** Two disposable player accounts
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** An approved synthetic blocked-pair fixture exists. Do not block a persistent QA account.

**Steps:**

1. Sign in as Player A and confirm the fixture identifies Player B as blocked.
2. Check the existing Discover and join entry points for Player B.
3. Sign in as Player B and check the reciprocal restriction where the approved policy applies.

**Expected results:**

- [ ] The blocked relationship limits the approved discovery/admission actions.
- [ ] No paid or confirmed participant is automatically evicted.
- [ ] No report is created just by blocking.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** PRIV-001-A–E; SEC-004; REG-005

## F. Matchroom creation

### Test ID: ROOM-001

**Test:** Create a Selected Venue matchroom
**Priority:** Critical
**Test account:** Player 01; Player 02 joins if needed
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Use a disposable fixture with an available venue, branch, resource, price, and start time at least 72 hours ahead.

**Steps:**

1. Record the displayed quote and Player 01's available and held balances.
2. Create the selected-venue matchroom once using the fixture.
3. Open its details and booking status; do not retry unless the first result is clearly absent.

**Expected results:**

- [ ] The room uses the selected resource, schedule, and quote.
- [ ] The booking/hold is created once and the available/held amounts match the fixture.
- [ ] A duplicate tap does not create a second room or payment.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** BOOK-001; BOOK-007; REG-005; LIFE-001

### Test ID: ROOM-002

**Test:** Check scheduling and resource validation
**Priority:** High
**Test account:** Player 01
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Use disposable fixtures for one valid and one invalid time/resource combination.

**Steps:**

1. Try a start time less than 72 hours ahead and cancel before confirmation.
2. Try a valid available time at least 72 hours ahead.
3. Where prepared, try a resource that became unavailable before final confirmation.

**Expected results:**

- [ ] Invalid or stale availability is rejected before a booking or charge.
- [ ] The valid quote and resource are shown accurately.
- [ ] No stale price or duplicate reservation is accepted.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** BOOK-005; BOOK-006; LIFE-001

## G. Matchroom joining

### Test ID: JOIN-001

**Test:** Join a room and check approval and capacity
**Priority:** High
**Test account:** Player 02; Player 01 captain
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** A disposable room has one available synthetic seat and a known admission mode.

**Steps:**

1. As Player 02, request or join the room through its existing path.
2. Switch to Player 01 if captain approval is required and approve once.
3. Retry a second join only if the fixture provides a separate capacity check.

**Expected results:**

- [ ] Only an eligible player is admitted.
- [ ] Captain approval is required only where the room requires it.
- [ ] Capacity and booking conflicts are checked; no duplicate seat or charge is created.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** BOOK-002; CHAL-002; REG-005; PRIV-001-A

## H. Captain functionality

### Test ID: CAP-001

**Test:** Check captain succession
**Priority:** High
**Test account:** Disposable matchroom captain and teammate
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Create a disposable, unconfirmed room with two eligible players on the same side.

**Steps:**

1. Record the current captain and same-side join order.
2. Have the eligible current captain leave through the approved fixture.
3. Reopen room details as the earliest eligible same-side teammate.

**Expected results:**

- [ ] The earliest eligible same-side teammate becomes captain.
- [ ] The former captain cannot use captain-only actions after leaving.
- [ ] Historical host ownership and payment attribution remain unchanged.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** LIFE-006; PRIV-001-B; QA-013

### Test ID: CAP-002

**Test:** Check a captainless side and host leave restriction
**Priority:** Critical
**Test account:** Disposable host and team members
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Prepare both a no-successor fixture and a separate original-host/current-captain/last-on-side fixture.

**Steps:**

1. In the first fixture, have the captain leave when no eligible same-side successor exists.
2. Confirm the room remains active and the side remains captainless.
3. In the second fixture, attempt leave only for the original host who is also current captain and last on that side.
4. Try the same special case with a non-host captain or a host who is not current captain.

**Expected results:**

- [ ] No participant is inferred as captain on the captainless side.
- [ ] Only the original-host AND current-captain AND last-on-side conjunction triggers that restriction.
- [ ] Rejected leave causes no roster, wallet, or revenue change.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** LIFE-006; QA-013; DEF-05

## I. Selected Venue booking lifecycle

### Test ID: SEL-001

**Test:** Accept or reject a Selected Venue request
**Priority:** Critical
**Test account:** Player 01; assigned Zone Admin
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** A disposable Selected Venue request exists for the assigned venue and resource.

**Steps:**

1. As the Zone Admin, open the booking request and verify its room, schedule, branch, and quote.
2. Accept once in one fixture; use a separate prepared fixture to reject.
3. As Player 01, reopen Booking Status and the related room.

**Expected results:**

- [ ] Acceptance confirms the correct venue and resource.
- [ ] Sole rejection cancels the room and releases eligible holds/resources once.
- [ ] Late acceptance cannot revive a terminal room.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** BOOK-001–BOOK-008; LIFE-002; LIFE-003

### Test ID: SEL-002

**Test:** Check the Selected Venue 24-hour acceptance boundary
**Priority:** Critical
**Test account:** Zone Admin and Player 01
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Use a time-controlled disposable fixture; do not wait 24 hours or change the device clock.

**Steps:**

1. Open the prepared fixture just before kickoff minus 24 hours and verify acceptance remains available.
2. Use the exact-boundary fixture and confirm the pending room expires.
3. Attempt late acceptance on the expired room.

**Expected results:**

- [ ] Acceptance closes at the approved 24-hour boundary.
- [ ] Expiry closes the request and releases eligible resources/holds.
- [ ] Late acceptance is rejected.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** LIFE-002; BOOK-003; BOOK-004

## J. Broadcast Venue lifecycle

### Test ID: BROAD-001

**Test:** Check Broadcast Venue request recipients and response time
**Priority:** High
**Test account:** Player 01; assigned Zone Admins
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** A disposable broadcast booking targets at least two eligible gaming zones; dispatch time is available in the fixture.

**Steps:**

1. Create or open the prepared broadcast request.
2. As each assigned Zone Admin, confirm whether the request arrived.
3. Compare the response deadline with the actual dispatch time.

**Expected results:**

- [ ] Every eligible selected-area zone receives a request.
- [ ] The response window is no more than 12 hours from dispatch.
- [ ] The final 24-hour acceptance boundary remains visible and cannot be restarted.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** BOOK-001–BOOK-008; LIFE-004

### Test ID: BROAD-002

**Test:** Check first eligible acceptance and alternatives
**Priority:** Critical
**Test account:** Two Zone Admins and Player 01
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** A broadcast room has two eligible open venue offers in a disposable fixture.

**Steps:**

1. Accept the first venue offer once.
2. Try accepting the competing offer after the first acceptance.
3. In a separate fixture, reject one venue while another remains available; then close all remaining offers.

**Expected results:**

- [ ] The first eligible standard acceptance wins and closes competing requests.
- [ ] One rejection leaves the other valid alternative open.
- [ ] When every offer fails or expires, the room cancels and resources/funds settle once.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** BOOK-001–BOOK-008; LIFE-004

### Test ID: BROAD-003

**Test:** Check counter-offer consent and expiry
**Priority:** High
**Test account:** Both required captains; assigned Zone Admin
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** A counter-offer fixture names every captain whose consent is required.

**Steps:**

1. As the venue, submit a counter-offer using the prepared schedule/price.
2. As only one captain, accept; check that it remains pending.
3. As each remaining captain, accept or reject in separate fixtures.

**Expected results:**

- [ ] Confirmation waits for every required captain.
- [ ] A rejection or expiry closes the offer safely.
- [ ] The original deadline does not restart.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** CHAL-004; LIFE-004

## K. Cancellation and refund lifecycle

### Test ID: LEAVE-001

**Test:** Check the voluntary-leave charge and wallet return
**Priority:** Critical
**Test account:** Player 01; Zone Admin for venue check
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Use a disposable held contribution before venue confirmation and outside the final 24 hours. Record the exact starting amounts.

**Steps:**

1. Open Leave and read the displayed contribution, charge, and return.
2. Cancel the first confirmation dialog and compare the wallet/room again.
3. Reopen Leave and confirm once; inspect player and venue Wallet history.

**Expected results:**

- [ ] Charge = eligible contribution × 10%; player return = eligible contribution × 90%.
- [ ] The venue receives PKR 0 of this cancellation charge.
- [ ] Canceling the dialog makes no change; confirming/retrying settles once.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** LIFE-005; QA-013; PRIV-001-A

### Test ID: CANCEL-001

**Test:** Check pending-approval cancellation and involuntary release
**Priority:** Critical
**Test account:** Player 01; Zone Admin
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Use a time-controlled disposable pending-venue fixture with a held payment and reserved resource.

**Steps:**

1. Open the prepared kickoff boundary case where approval is still pending.
2. Check the room, booking request, wallet hold, and resource after the scheduled transition.
3. Use a second fixture for sole venue rejection.

**Expected results:**

- [ ] An unapproved room does not capture a payment at kickoff.
- [ ] Cancellation releases eligible holds and venue resources once.
- [ ] No voluntary-leave charge is applied to involuntary cancellation.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** LIFE-002; LIFE-003; QA-013

### Test ID: REF-001

**Test:** Check a full pre-payout Booking Support refund
**Priority:** Critical
**Test account:** Player complainant; Super Admin
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** A disposable confirmed booking has an individually attributed captured contribution and no venue payout.

**Steps:**

1. As the eligible player, submit a Booking Support case for the prepared booking.
2. As Super Admin, review the case and approve the exact prepared full amount.
3. Execute the approved refund once, then reopen the case and both Wallet histories.

**Expected results:**

- [ ] Approval and execution are separate actions.
- [ ] Only the complainant's attributed contribution is credited.
- [ ] The case completes, the intent remainder is updated, and no room cancellation or unrelated participant refund occurs.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** REF-001–REF-007; DEF-03; QA-013

### Test ID: REF-002

**Test:** Check partial refunds and cumulative rounding
**Priority:** Critical
**Test account:** Player complainant; Super Admin
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Use the approved synthetic fixture: gross PKR 500, venue allocation PKR 450, commission PKR 50, and a PKR 50 individual contribution.

**Steps:**

1. Approve and execute a PKR 10 post-payout refund.
2. Check the venue recovery and commission reversal.
3. Approve and execute PKR 0.05 in a second case; then use the fixture's remaining amount to finish the refund.

**Expected results:**

- [ ] PKR 10 splits into PKR 9 venue recovery and PKR 1 commission reversal.
- [ ] After another PKR 0.05, cumulative commission reversal is PKR 1.01; the incremental split is PKR 0.01 commission and PKR 0.04 venue.
- [ ] Final cumulative values reconcile to the original contribution using integer paisa; no over-refund occurs.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** REF-002–REF-007; DEF-03; DEF-04

### Test ID: REF-003

**Test:** Check one-step full post-payout refund from zero prior refunds
**Priority:** Critical
**Test account:** Player complainant; Super Admin
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Use the dedicated synthetic fixture with a captured PKR 50 contribution, PKR 500 original room gross, PKR 450 venue payout, PKR 50 original commission, and no earlier refunds.

**Steps:**

1. Confirm the fixture starts with zero support refunds.
2. Approve and execute one PKR 50 refund.
3. Check case status, player and venue balances, original payout record, refund/recovery references, and the room status.

**Expected results:**

- [ ] Player wallet is credited PKR 50 once.
- [ ] Venue recovery is PKR 45 and platform commission reversal is PKR 5.
- [ ] Original payout metadata is preserved; unrelated participants receive no refund; the room remains open and is not cancelled.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** REF-003–REF-007; DEF-03; QA-013

### Test ID: REF-004

**Test:** Check financial review when payout recovery is unsafe
**Priority:** Critical
**Test account:** Player complainant; Super Admin
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Use separate disposable fixtures for insufficient venue funds and missing/ambiguous payout evidence.

**Steps:**

1. Approve the prepared refund amount.
2. Attempt execution once.
3. Compare both balances, ledger references, room status, and case status before and after.

**Expected results:**

- [ ] The case enters financial review.
- [ ] Player and venue balances do not change.
- [ ] No negative venue balance, debt, future earnings deduction, room cancellation, or fabricated payout allocation appears.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** REF-004–REF-007; DEF-03; DEF-04

## L. Team Challenge

### Test ID: TEAM-001

**Test:** Check Team Challenge roles, funding, and blocking
**Priority:** High
**Test account:** Assigned team captains and roster members
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Use the seeded disposable teams and a separate disposable challenge; confirm exact roster before starting.

**Steps:**

1. As the assigned captain, open the challenge and verify the lineup.
2. Complete the prepared accept/funding/venue step once.
3. Use a separate approved block-pair fixture to check the admission restriction.

**Expected results:**

- [ ] Only authorized captains and eligible roster members can act.
- [ ] Funding and lineup match the fixture.
- [ ] A known block prevents the specified admission without silently moving existing funds.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** CHAL-001–CHAL-006; PRIV-001-B; REG-006

## M. Zone Admin

### Test ID: ZONE-001

**Test:** Check Zone Admin booking and branch access
**Priority:** High
**Test account:** Zone Admin 01 and Zone Admin 02
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Prepared booking requests are assigned to each account's own synthetic venue.

**Steps:**

1. As each Zone Admin, open requests, booking history, branch/resource details, and earnings.
2. Try to open the other Zone Admin's branch or request.
3. Use one prepared accept/reject fixture only if the operator authorizes the state change.

**Expected results:**

- [ ] Each Zone Admin sees its own venue/branch operations.
- [ ] Cross-zone details are denied.
- [ ] Acceptance/rejection changes only the assigned synthetic request.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** PRIV-001-C; PRIV-001-D; WALK-001–WALK-004

### Test ID: ZONE-002

**Test:** Check authorized and unauthorized walk-ins
**Priority:** Critical
**Test account:** Zone Admin; Player 01
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** A disposable venue, branch, resource, price, and payer-mode fixture is prepared.

**Steps:**

1. As an ordinary player, open the existing walk-in route and confirm no create action is available.
2. As the assigned Zone Admin, create only the prepared walk-in once.
3. Check its payer mode, venue ownership, and resulting history.

**Expected results:**

- [ ] Only the authorized Zone Admin can create a walk-in.
- [ ] The branch/resource and price are validated.
- [ ] Any synthetic charge is recorded once against the correct payer.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** WALK-001–WALK-004; PRIV-001-C

### Test ID: ZONE-003

**Test:** Check earnings, withdrawal requests, and statements
**Priority:** High
**Test account:** Zone Admin; Super Admin
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Use synthetic earnings/withdrawal fixtures. Do not request a bank transfer or real payout.

**Steps:**

1. As Zone Admin, open earnings, clearing/pending views, and any existing statement area.
2. As Super Admin, review a prepared synthetic withdrawal request.
3. Return to Zone Admin and verify the displayed decision/history.

**Expected results:**

- [ ] Gross, refunds, fees, and net amounts match the fixture.
- [ ] An in-app request is not shown as a completed bank transfer.
- [ ] No real withdrawal or provider action occurs.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** WD-001–WD-004; SET-001–SET-006; FIN-001–FIN-011

## N. Reporting and player blocking

### Test ID: PRIV-001

**Test:** Confirm reports and blocking remain independent
**Priority:** Critical
**Test account:** Two disposable players
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Use a synthetic report fixture and a separate disposable block pair.

**Steps:**

1. Submit an ordinary Report Matchroom or Report Player in the report fixture.
2. Check Blocked Players and the room/wallet; do not take a block action in this first case.
3. In the separate pair, block and then unblock the player through the existing controls.

**Expected results:**

- [ ] Reporting alone does not block, refund, cancel, or evict.
- [ ] Blocking alone does not submit a report.
- [ ] Unblocking removes only the selected relationship and leaves reports and financial history intact.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** PRIV-001-A–E; SEC-004; REG-010

## O. Unified Report an Issue

### Test ID: ISSUE-001

**Test:** Check the single Report an Issue entry point
**Priority:** High
**Test account:** Confirmed booking participant
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** Use prepared fixtures before kickoff, at kickoff, and at scheduled end plus 48 hours; do not wait in real time.

**Steps:**

1. Open Matchroom Details before kickoff and inspect Report an Issue.
2. Open it at kickoff and confirm the eligible Booking Support option.
3. Use an exact-boundary fixture to check new-case closure, then open Booking Status.

**Expected results:**

- [ ] Ordinary reporting stays independent of the Booking Support window.
- [ ] Booking Support appears only for an eligible confirmed participant from kickoff until the exclusive end+48h boundary.
- [ ] Existing cases remain accessible and Booking Status has no extra support submission button.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** DEF-05; QA-013; REG-010

## P. Booking Support player workflow

### Test ID: SUP-001

**Test:** Submit a Booking Support case and open its history
**Priority:** High
**Test account:** Player 01; Super Admin for review
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Use a disposable confirmed booking during its eligible time window.

**Steps:**

1. As Player 01, open Report an Issue and submit one case with a clear description and no image.
2. Record the case reference.
3. Open the case from its existing route and use Load More if more history is prepared.
4. Try a duplicate submission for the same active booking.

**Expected results:**

- [ ] The case uses the correct booking and complainant.
- [ ] The owner can see case history and public updates; an active case is not duplicated.
- [ ] No refund is promised just because a case is submitted.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** DEF-05; QA-013; REG-010

### Test ID: SUP-002

**Test:** Check the exact case deadline and later replies
**Priority:** High
**Test account:** Player 01; Super Admin
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Prepare a case immediately before and at the scheduled-end+48h boundary using synthetic time controls.

**Steps:**

1. Submit a new case just before the boundary.
2. Confirm a new case is refused at the exact boundary.
3. Open the earlier case and add information while it remains open.

**Expected results:**

- [ ] New intake closes at the exclusive boundary.
- [ ] The earlier case and allowed additional information remain available.
- [ ] Ordinary reporting is not blocked by the Booking Support cutoff.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** DEF-05; QA-013

## Q. Evidence handling

### Test ID: EVID-001

**Test:** Attach optional supported images and check rejection
**Priority:** High
**Test account:** Player 01
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Use disposable case; prepare one JPEG, PNG, and WebP under current limits plus invalid/oversized files.

**Steps:**

1. Attach one valid photo or screenshot.
2. Try the prepared invalid type and oversized file.
3. If an upload is interrupted, retry the same approved fixture and reopen the case.

**Expected results:**

- [ ] Valid JPEG, PNG, and WebP are optional and display after server validation.
- [ ] Invalid files are rejected with a clear message.
- [ ] The upload retry does not create duplicate attached evidence.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** DEF-01; DEF-02; REG-010

### Test ID: EVID-002

**Test:** Check who can view private case evidence
**Priority:** Critical
**Test account:** Complainant, other player, Zone Admin, Super Admin
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** A case has one synthetic evidence image attached.

**Steps:**

1. Open the image as its complainant.
2. Sign in as another player and try the same case/file route.
3. Repeat as the assigned Zone Admin, then as Super Admin.

**Expected results:**

- [ ] The complainant and authorized Super Admin can view the evidence.
- [ ] Another player and Zone Admin cannot retrieve it.
- [ ] Ordinary file access and AI help do not expose the private image.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** DEF-01; DEF-02; PRIV-001-D

### Test ID: EVID-003

**Test:** Check evidence preservation and retention fixtures
**Priority:** Critical
**Test account:** Super Admin
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Use approved time-controlled disposable fixtures only; do not wait 24 or 90 days and do not change device time.

**Steps:**

1. Place a preservation hold on the prepared case and enter a reason.
2. Resolve the case and run the approved synthetic retention fixture.
3. Release the hold with a reason and run the fixture again.

**Expected results:**

- [ ] Hold placement and release show in case history with actor, time, and reason.
- [ ] A held file survives cleanup.
- [ ] Release restores the original resolution+90-day deadline; only eligible bytes are removed, while case metadata remains.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** DEF-01; DEF-02; QA-013

## R. Super Admin moderation

### Test ID: MOD-001

**Test:** Review a report without financial actions
**Priority:** High
**Test account:** Super Admin
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** A synthetic ordinary report exists in the reports queue.

**Steps:**

1. Open the Reports queue and the prepared report.
2. Add an internal note and use only the approved moderation action for this test.
3. Check the reporter view and the separate Booking Support queue.

**Expected results:**

- [ ] Moderation is recorded in Reports.
- [ ] Internal notes are not player-visible.
- [ ] Ordinary report moderation does not trigger a refund, booking cancellation, or block.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** PRIV-001-E; REG-010

## S. Super Admin Support Tickets

### Test ID: TICKET-001

**Test:** Filter and page Support Tickets
**Priority:** High
**Test account:** Super Admin
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** Queue contains ordinary and Booking Support synthetic tickets across several statuses.

**Steps:**

1. Open Super Admin Support Tickets.
2. Filter by ticket type, Booking Support status, and financial review.
3. Use Load More, then open an existing case.

**Expected results:**

- [ ] Ordinary support remains in the same support system.
- [ ] Booking-specific filters return the matching cases.
- [ ] Pagination does not duplicate or lose tickets.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** DEF-05; QA-013

### Test ID: TICKET-002

**Test:** Record a case update without refunding
**Priority:** High
**Test account:** Super Admin
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** An open Booking Support case exists with a disposable venue response fixture.

**Steps:**

1. Open the case and add an internal note.
2. Record a manual venue response or request more information using the existing action.
3. As the player, reopen the case and check the public history.

**Expected results:**

- [ ] Internal notes remain private.
- [ ] Only intended public updates appear to the player.
- [ ] The case stays in the correct state and no money moves.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** DEF-02; QA-013

### Test ID: TICKET-003

**Test:** Resolve or reject a complaint without a refund
**Priority:** High
**Test account:** Super Admin
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Separate open synthetic cases are prepared for resolution without refund and rejection.

**Steps:**

1. Use the approved reason to resolve the first case without refund.
2. Reject the second case with its required reason.
3. Check case status, timeline, notifications, and Wallet histories.

**Expected results:**

- [ ] Each decision has an audit reason and correct terminal status.
- [ ] No player or venue balance changes.
- [ ] The two decisions remain distinguishable in the case history.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** DEF-02; QA-013

### Test ID: TICKET-004

**Test:** Approve and execute a refund as separate actions
**Priority:** Critical
**Test account:** Super Admin
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Use a disposable case whose exact original contribution and payout evidence are known.

**Steps:**

1. Approve only the amount authorized by the fixture.
2. Confirm approval alone has not moved money.
3. Execute once and verify the player/venue ledger and case timeline.

**Expected results:**

- [ ] Approval and execution are separate audited actions.
- [ ] Only the attributed contribution is refunded.
- [ ] Execution, balances, venue recovery, and commission reversal reconcile or move to financial review without money.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** DEF-03; DEF-04; QA-013

## T. Revenue accounting and financial administration

### Test ID: REV-001

**Test:** Read Booking Volume and recorded Platform Revenue
**Priority:** High
**Test account:** Super Admin
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** Use a synthetic account with known revenue events and a displayed reporting window.

**Steps:**

1. Open the Super Admin dashboard.
2. Read Booking Volume and Platform Revenue separately.
3. Open the revenue coverage explanation and note the reporting dates.

**Expected results:**

- [ ] Booking Volume is not labeled as platform revenue.
- [ ] Platform Revenue is based on recorded events and is not described as fully reconstructed history.
- [ ] The displayed date window is clear.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** DEF-04; QA-013; FIN-001–FIN-011

### Test ID: REV-002

**Test:** Check cancellation revenue and commission reversal
**Priority:** Critical
**Test account:** Super Admin; Zone Admin for the synthetic ledger
**Test type:** State changing
**Environment:** Approved local disposable QA only.
**Starting condition:** Use the same disposable booking fixture before and after the approved cancellation/refund scenario.

**Steps:**

1. Record the original gross, payout, commission, and starting venue/player amounts.
2. Complete the prepared voluntary cancellation or post-payout refund.
3. Reopen revenue and both wallet histories.

**Expected results:**

- [ ] Cancellation fee is recognized once and paid to Matchhai, not the venue.
- [ ] Post-payout refunds reverse the original commission allocation using cumulative integer-paisa rounding.
- [ ] The subledger and wallet transactions use the same source references.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** DEF-03; DEF-04; FIN-001–FIN-011; SET-001–SET-006

## U. Booking Status and receipts

### Test ID: STATUS-001

**Test:** Check Booking Status and a synthetic receipt
**Priority:** High
**Test account:** Player 01
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** A disposable booking has a known held, captured, or refunded amount and receipt fixture.

**Steps:**

1. Open Booking Status and compare its amount with the fixture.
2. Open or generate the existing receipt.
3. Try native save/share only where available in the current build.

**Expected results:**

- [ ] Status distinguishes held, captured, refunded, and remaining amounts correctly.
- [ ] Receipt uses the correct booking reference and amount.
- [ ] Terminal bookings do not show an active code where policy says it must be removed.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** BOOK-001; REF-001–REF-007; UI-004; NATIVE-001

## V. Notifications

### Test ID: NOTIF-001

**Test:** Open existing booking and case notifications
**Priority:** Standard
**Test account:** Player 01; Zone Admin
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** Use notifications generated by a prepared synthetic booking/case; do not send external messages.

**Steps:**

1. Open the in-app notification list.
2. Open one booking update and one Booking Support update.
3. Return to the list and inspect read/unread state.

**Expected results:**

- [ ] Each notification opens the authorized related screen.
- [ ] Duplicate updates are not shown as duplicate financial actions.
- [ ] Notifications contain no private evidence, internal note, or unnecessary financial details.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** REG-009; QA-013

## W. Additional existing manual acceptance scenarios

### Test ID: NATIVE-001

**Test:** Check safe app resume and interrupted reads
**Priority:** High
**Test account:** Player 01 on an approved Android device
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** Run only after environment verification and with a disposable read-only account session.

**Steps:**

1. Open Wallet or a read-only case screen.
2. Background the app briefly and return.
3. If a read is pending, wait for the normal retry/unavailable handling.

**Expected results:**

- [ ] The authenticated app returns without claiming a payment succeeded.
- [ ] The screen recovers or shows a clear retry state.
- [ ] No new payment or refund is created by resuming the app.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** NATIVE-003–NATIVE-006; QA-001

### Test ID: NATIVE-002

**Test:** Recheck native Wallet rendering and accessibility
**Priority:** Critical
**Test account:** Player 01 on the approved Android device
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** This is the outstanding physical QA-001 retest on the current reviewed disposable source.

**Steps:**

1. Open Wallet Overview and Transactions from a cold app start.
2. Scroll and change one history filter.
3. Repeat after a normal app resume and with the device's supported text-size setting.

**Expected results:**

- [ ] No primitive-child Text exception, red screen, or indefinite spinner occurs.
- [ ] Loading/error/empty states remain readable and controls can be reached.
- [ ] Record exact screen and build if the historical native issue reappears.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** QA-001; UI-001–UI-012; NATIVE-012

### Test ID: PAYLOCAL-001

**Test:** Check a local synthetic payment label without real payment
**Priority:** Critical
**Test account:** Player 01
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** The environment operator has confirmed synthetic mode and no provider credentials are active.

**Steps:**

1. Open the approved local mock/synthetic payment screen.
2. Read the test-funds label and scenario before continuing.
3. Stop before entering any card, bank, Easypaisa, or PayFast details.

**Expected results:**

- [ ] Synthetic funds are clearly labeled as test funds.
- [ ] No real provider checkout or payment method is invoked.
- [ ] No new provider transaction is reported as verified.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** UI-003; PAY-007; PAY-009

### Test ID: MIG-001

**Test:** Check historical payment and booking records read only
**Priority:** High
**Test account:** Player 01; Super Admin if authorized
**Test type:** Read only
**Environment:** Approved local disposable QA only.
**Starting condition:** A reviewed synthetic legacy-shaped record is prepared in the disposable database; never use a real historical record for a write.

**Steps:**

1. Open the existing history/receipt view for the prepared legacy record.
2. Compare its original amount, status, and references with the fixture notes.
3. Do not trigger a migration, refund, or reconciliation operation from the app.

**Expected results:**

- [ ] Historical data remains readable and is not rewritten by viewing it.
- [ ] Missing or ambiguous amounts are not guessed.
- [ ] Record any discrepancy for engineering review.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** MIG-001–MIG-007; DEF-04

### Test ID: PROVIDER-001

**Test:** Provider sandbox acceptance (blocked appendix)
**Priority:** Critical
**Test account:** No account until formally authorized
**Test type:** Blocked
**Environment:** Approved local disposable QA only.
**Starting condition:** Blocked until official provider contract, merchant capability evidence, isolated sandbox, credentials, and separate founder authorization exist.

**Steps:**

1. Do not open a provider checkout.
2. Record the dependency owner and the approved test order procedure when supplied.
3. Resume only under the provider's authorized sandbox plan.

**Expected results:**

- [ ] This test remains Blocked — external dependency.
- [ ] No live or sandbox provider request is made by this checklist.

**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable

**Actual result / issue:**

____________________________________________________________

**Screenshot or evidence reference:**

____________________________________________________________

**Tester and date:** __________________________________________
**Related requirements:** METHOD-*; UAT-001–UAT-012; AUTH-010; VER-009

## Provider-dependent tests — blocked

Do not run real or sandbox payment-provider flows from this checklist. The 50 `METHOD-*` cases and 12 `UAT-*` cases remain blocked pending official provider contracts, documented merchant capability, an authorized isolated sandbox, protected test credentials, and separate founder authorization. `AUTH-010` and `VER-009` also remain blocked as recorded in the canonical inventory. Easypaisa retirement and PayFast activation are not part of this manual run.

The single grouped checklist reference is **PROVIDER-001**. It is not included in the immediately executable manual test total. All provider acceptance statuses remain controlled by `07_TEST_INVENTORY.md`.

## Prepared fixture requirements

Before any state-changing case, the QA owner must confirm the disposable environment and prepare only the required synthetic fixtures:

- Two independent players and, where needed, captains with a known team roster.
- A confirmed Selected Venue booking and one Broadcast Venue booking with eligible zones, exact dispatch time, and response deadlines.
- Individually attributed captured contributions, exact venue payout records, and the original commission metadata for refund cases.
- Separate cases for no prior refunds, repeated partial refunds, insufficient venue funds, and missing/ambiguous payout evidence.
- Synthetic reporting/block pairs and open/closed Booking Support cases at exact deadline boundaries.
- Valid JPEG, PNG, and WebP evidence plus invalid/oversized files; prepared time-controlled retention cases for 24-hour and 90-day rules.
- Zone Admin branches/resources and withdrawal/statement fixtures; do not initiate bank transfer.

If a fixture is unavailable, record the test as Blocked with the missing fixture. Never improvise a price, venue share, player contribution, provider response, or historical amount.

## Financial examples

Use actual prepared fixture values. Record available balance, held balance, captured amount, and refunded amount separately.

For the approved 10% voluntary-leave policy, calculate the charge from the eligible participant contribution and return the remaining 90%; the venue receives zero of the charge. If the fixture contribution is PKR 500, the expected charge is PKR 50 and the expected wallet return is PKR 450, assuming the original PKR 500 was already held.

For the synthetic payout fixture used by REF-002/003: original room gross PKR 500, venue payout PKR 450, platform commission PKR 50, player contribution PKR 50. A one-step full post-payout refund of that participant's PKR 50 should credit the player PKR 50, recover PKR 45 from the venue, reverse PKR 5 commission, and leave the original payout record unchanged.

For partial refunds against that room-level payout, compare cumulative totals in integer paisa. The cumulative commission reversal is calculated from total refunded room gross and only the incremental difference is posted; do not multiply each small refund independently and round each one without cumulative reconciliation.

## Issue report

Issue ID: ____________________

Related test ID: ____________________

Account role: ____________________

Screen: ____________________

What I was trying to do: ____________________

What happened: ____________________

What I expected: ____________________

Can I reproduce it? ☐ Yes  ☐ No

Screenshot or screen recording reference: ____________________

Priority: ☐ Critical  ☐ High  ☐ Standard

Additional notes: ____________________

## Traceability appendix — canonical payment requirements

The original 212 payment requirement IDs and statuses are listed below. Statuses are copied from `docs/payments/07_TEST_INVENTORY.md`; that inventory remains authoritative. A manual reference means the person should run that case only when its fixture and environment are ready. Requirements assigned to automated, specialist, deployed-usage, or provider evidence cannot be passed by a UI walkthrough.

- `AUTH-001` — `NOT_STARTED` — Automated/security or provider evidence in the canonical inventory; no UI pass substitutes
- `AUTH-002` — `NOT_STARTED` — Automated/security or provider evidence in the canonical inventory; no UI pass substitutes
- `AUTH-003` — `NOT_STARTED` — Automated/security or provider evidence in the canonical inventory; no UI pass substitutes
- `AUTH-004` — `NOT_STARTED` — Automated/security or provider evidence in the canonical inventory; no UI pass substitutes
- `AUTH-005` — `NOT_STARTED` — Automated/security or provider evidence in the canonical inventory; no UI pass substitutes
- `AUTH-006` — `NOT_STARTED` — Automated/security or provider evidence in the canonical inventory; no UI pass substitutes
- `AUTH-007` — `NOT_STARTED` — Automated/security or provider evidence in the canonical inventory; no UI pass substitutes
- `AUTH-008` — `NOT_STARTED` — Automated/security or provider evidence in the canonical inventory; no UI pass substitutes
- `AUTH-009` — `NOT_STARTED` — Automated/security or provider evidence in the canonical inventory; no UI pass substitutes
- `AUTH-010` — `BLOCKED` — Automated/security or provider evidence in the canonical inventory; no UI pass substitutes
- `SEC-001` — `VERIFIED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `SEC-002` — `VERIFIED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `SEC-003` — `VERIFIED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `SEC-004` — `VERIFIED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `SEC-005` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `SEC-006` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `SEC-007` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `SEC-008` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `SEC-009` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `SEC-010` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `FIN-001` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `FIN-002` — `VERIFIED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `FIN-003` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `FIN-004` — `VERIFIED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `FIN-005` — `VERIFIED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `FIN-006` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `FIN-007` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `FIN-008` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `FIN-009` — `VERIFIED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `FIN-010` — `VERIFIED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `FIN-011` — `VERIFIED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `VER-001` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `VER-002` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `VER-003` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `VER-004` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `VER-005` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `VER-006` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `VER-007` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `VER-008` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `VER-009` — `BLOCKED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `CB-001` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `CB-002` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `CB-003` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `CB-004` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `CB-005` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `CB-006` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `CB-007` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `CB-008` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `CB-009` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `CB-010` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `LIFE-001` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `LIFE-002` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `LIFE-003` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `LIFE-004` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `LIFE-005` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `LIFE-006` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `LIFE-007` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `LIFE-008` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `LIFE-009` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `LIFE-010` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `LIFE-011` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `LIFE-012` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `BOOK-001` — `NOT_STARTED` — ROOM-001; ROOM-002; SEL-001; SEL-002; BROAD-001–003; JOIN-001; LEAVE-001; CANCEL-001; REF-001–004; STATUS-001
- `BOOK-002` — `NOT_STARTED` — ROOM-001; ROOM-002; SEL-001; SEL-002; BROAD-001–003; JOIN-001; LEAVE-001; CANCEL-001; REF-001–004; STATUS-001
- `BOOK-003` — `NOT_STARTED` — ROOM-001; ROOM-002; SEL-001; SEL-002; BROAD-001–003; JOIN-001; LEAVE-001; CANCEL-001; REF-001–004; STATUS-001
- `BOOK-004` — `NOT_STARTED` — ROOM-001; ROOM-002; SEL-001; SEL-002; BROAD-001–003; JOIN-001; LEAVE-001; CANCEL-001; REF-001–004; STATUS-001
- `BOOK-005` — `NOT_STARTED` — ROOM-001; ROOM-002; SEL-001; SEL-002; BROAD-001–003; JOIN-001; LEAVE-001; CANCEL-001; REF-001–004; STATUS-001
- `BOOK-006` — `NOT_STARTED` — ROOM-001; ROOM-002; SEL-001; SEL-002; BROAD-001–003; JOIN-001; LEAVE-001; CANCEL-001; REF-001–004; STATUS-001
- `BOOK-007` — `NOT_STARTED` — ROOM-001; ROOM-002; SEL-001; SEL-002; BROAD-001–003; JOIN-001; LEAVE-001; CANCEL-001; REF-001–004; STATUS-001
- `BOOK-008` — `NOT_STARTED` — ROOM-001; ROOM-002; SEL-001; SEL-002; BROAD-001–003; JOIN-001; LEAVE-001; CANCEL-001; REF-001–004; STATUS-001
- `CHAL-001` — `NOT_STARTED` — TEAM-001; JOIN-001; CAP-001–002
- `CHAL-002` — `NOT_STARTED` — TEAM-001; JOIN-001; CAP-001–002
- `CHAL-003` — `NOT_STARTED` — TEAM-001; JOIN-001; CAP-001–002
- `CHAL-004` — `NOT_STARTED` — TEAM-001; JOIN-001; CAP-001–002
- `CHAL-005` — `NOT_STARTED` — TEAM-001; JOIN-001; CAP-001–002
- `CHAL-006` — `NOT_STARTED` — TEAM-001; JOIN-001; CAP-001–002
- `WALK-001` — `VERIFIED` — ZONE-001–002
- `WALK-002` — `NOT_STARTED` — ZONE-001–002
- `WALK-003` — `NOT_STARTED` — ZONE-001–002
- `WALK-004` — `VERIFIED` — ZONE-001–002
- `REF-001` — `NOT_STARTED` — REF-001–004; TICKET-004; REV-002
- `REF-002` — `NOT_STARTED` — REF-001–004; TICKET-004; REV-002
- `REF-003` — `NOT_STARTED` — REF-001–004; TICKET-004; REV-002
- `REF-004` — `NOT_STARTED` — REF-001–004; TICKET-004; REV-002
- `REF-005` — `NOT_STARTED` — REF-001–004; TICKET-004; REV-002
- `REF-006` — `NOT_STARTED` — REF-001–004; TICKET-004; REV-002
- `REF-007` — `NOT_STARTED` — REF-001–004; TICKET-004; REV-002
- `WD-001` — `NOT_STARTED` — ZONE-003; TICKET-004
- `WD-002` — `VERIFIED` — ZONE-003; TICKET-004
- `WD-003` — `NOT_STARTED` — ZONE-003; TICKET-004
- `WD-004` — `NOT_STARTED` — ZONE-003; TICKET-004
- `SET-001` — `NOT_STARTED` — ZONE-003; REV-001–002
- `SET-002` — `NOT_STARTED` — ZONE-003; REV-001–002
- `SET-003` — `NOT_STARTED` — ZONE-003; REV-001–002
- `SET-004` — `NOT_STARTED` — ZONE-003; REV-001–002
- `SET-005` — `NOT_STARTED` — ZONE-003; REV-001–002
- `SET-006` — `NOT_STARTED` — ZONE-003; REV-001–002
- `MIG-001` — `NOT_STARTED` — MIG-001; provider requirements remain in PROVIDER-001
- `MIG-002` — `NOT_STARTED` — MIG-001; provider requirements remain in PROVIDER-001
- `MIG-003` — `NOT_STARTED` — MIG-001; provider requirements remain in PROVIDER-001
- `MIG-004` — `NOT_STARTED` — MIG-001; provider requirements remain in PROVIDER-001
- `MIG-005` — `NOT_STARTED` — MIG-001; provider requirements remain in PROVIDER-001
- `MIG-006` — `NOT_STARTED` — MIG-001; provider requirements remain in PROVIDER-001
- `MIG-007` — `NOT_STARTED` — MIG-001; provider requirements remain in PROVIDER-001
- `PERF-001` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `PERF-002` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `PERF-003` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `PERF-004` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `PERF-005` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `PERF-006` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `PERF-007` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `PERF-008` — `NOT_STARTED` — Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes
- `UI-001` — `NOT_STARTED` — APP-001–002; WAL-001–003; STATUS-001; PAYLOCAL-001
- `UI-002` — `NOT_STARTED` — APP-001–002; WAL-001–003; STATUS-001; PAYLOCAL-001
- `UI-003` — `NOT_STARTED` — APP-001–002; WAL-001–003; STATUS-001; PAYLOCAL-001
- `UI-004` — `NOT_STARTED` — APP-001–002; WAL-001–003; STATUS-001; PAYLOCAL-001
- `UI-005` — `NOT_STARTED` — APP-001–002; WAL-001–003; STATUS-001; PAYLOCAL-001
- `UI-006` — `NOT_STARTED` — APP-001–002; WAL-001–003; STATUS-001; PAYLOCAL-001
- `UI-007` — `NOT_STARTED` — APP-001–002; WAL-001–003; STATUS-001; PAYLOCAL-001
- `UI-008` — `NOT_STARTED` — APP-001–002; WAL-001–003; STATUS-001; PAYLOCAL-001
- `UI-009` — `NOT_STARTED` — APP-001–002; WAL-001–003; STATUS-001; PAYLOCAL-001
- `UI-010` — `NOT_STARTED` — APP-001–002; WAL-001–003; STATUS-001; PAYLOCAL-001
- `UI-011` — `NOT_STARTED` — APP-001–002; WAL-001–003; STATUS-001; PAYLOCAL-001
- `UI-012` — `NOT_STARTED` — APP-001–002; WAL-001–003; STATUS-001; PAYLOCAL-001
- `NATIVE-001` — `NOT_STARTED` — NATIVE-001–002; STATUS-001
- `NATIVE-002` — `NOT_STARTED` — NATIVE-001–002; STATUS-001
- `NATIVE-003` — `NOT_STARTED` — NATIVE-001–002; STATUS-001
- `NATIVE-004` — `NOT_STARTED` — NATIVE-001–002; STATUS-001
- `NATIVE-005` — `NOT_STARTED` — NATIVE-001–002; STATUS-001
- `NATIVE-006` — `NOT_STARTED` — NATIVE-001–002; STATUS-001
- `NATIVE-007` — `NOT_STARTED` — NATIVE-001–002; STATUS-001
- `NATIVE-008` — `NOT_STARTED` — NATIVE-001–002; STATUS-001
- `NATIVE-009` — `NOT_STARTED` — NATIVE-001–002; STATUS-001
- `NATIVE-010` — `NOT_STARTED` — NATIVE-001–002; STATUS-001
- `NATIVE-011` — `NOT_STARTED` — NATIVE-001–002; STATUS-001
- `NATIVE-012` — `NOT_STARTED` — NATIVE-001–002; STATUS-001
- `REG-001` — `NOT_STARTED` — APP-001–002; ACC-001–004; PROFILE-001; DISC-001–002; ROOM-001; TEAM-001; ZONE-001–002; PRIV-001; ISSUE-001; SUP-001–002; NOTIF-001
- `REG-002` — `NOT_STARTED` — APP-001–002; ACC-001–004; PROFILE-001; DISC-001–002; ROOM-001; TEAM-001; ZONE-001–002; PRIV-001; ISSUE-001; SUP-001–002; NOTIF-001
- `REG-003` — `NOT_STARTED` — APP-001–002; ACC-001–004; PROFILE-001; DISC-001–002; ROOM-001; TEAM-001; ZONE-001–002; PRIV-001; ISSUE-001; SUP-001–002; NOTIF-001
- `REG-004` — `NOT_STARTED` — APP-001–002; ACC-001–004; PROFILE-001; DISC-001–002; ROOM-001; TEAM-001; ZONE-001–002; PRIV-001; ISSUE-001; SUP-001–002; NOTIF-001
- `REG-005` — `NOT_STARTED` — APP-001–002; ACC-001–004; PROFILE-001; DISC-001–002; ROOM-001; TEAM-001; ZONE-001–002; PRIV-001; ISSUE-001; SUP-001–002; NOTIF-001
- `REG-006` — `NOT_STARTED` — APP-001–002; ACC-001–004; PROFILE-001; DISC-001–002; ROOM-001; TEAM-001; ZONE-001–002; PRIV-001; ISSUE-001; SUP-001–002; NOTIF-001
- `REG-007` — `NOT_STARTED` — APP-001–002; ACC-001–004; PROFILE-001; DISC-001–002; ROOM-001; TEAM-001; ZONE-001–002; PRIV-001; ISSUE-001; SUP-001–002; NOTIF-001
- `REG-008` — `NOT_STARTED` — APP-001–002; ACC-001–004; PROFILE-001; DISC-001–002; ROOM-001; TEAM-001; ZONE-001–002; PRIV-001; ISSUE-001; SUP-001–002; NOTIF-001
- `REG-009` — `NOT_STARTED` — APP-001–002; ACC-001–004; PROFILE-001; DISC-001–002; ROOM-001; TEAM-001; ZONE-001–002; PRIV-001; ISSUE-001; SUP-001–002; NOTIF-001
- `REG-010` — `NOT_STARTED` — APP-001–002; ACC-001–004; PROFILE-001; DISC-001–002; ROOM-001; TEAM-001; ZONE-001–002; PRIV-001; ISSUE-001; SUP-001–002; NOTIF-001
- `REG-011` — `NOT_STARTED` — APP-001–002; ACC-001–004; PROFILE-001; DISC-001–002; ROOM-001; TEAM-001; ZONE-001–002; PRIV-001; ISSUE-001; SUP-001–002; NOTIF-001
- `REG-012` — `NOT_STARTED` — APP-001–002; ACC-001–004; PROFILE-001; DISC-001–002; ROOM-001; TEAM-001; ZONE-001–002; PRIV-001; ISSUE-001; SUP-001–002; NOTIF-001
- `REG-013` — `NOT_STARTED` — APP-001–002; ACC-001–004; PROFILE-001; DISC-001–002; ROOM-001; TEAM-001; ZONE-001–002; PRIV-001; ISSUE-001; SUP-001–002; NOTIF-001
- `REG-014` — `NOT_STARTED` — APP-001–002; ACC-001–004; PROFILE-001; DISC-001–002; ROOM-001; TEAM-001; ZONE-001–002; PRIV-001; ISSUE-001; SUP-001–002; NOTIF-001
- `UAT-001` — `BLOCKED` — PROVIDER-001 (blocked)
- `UAT-002` — `BLOCKED` — PROVIDER-001 (blocked)
- `UAT-003` — `BLOCKED` — PROVIDER-001 (blocked)
- `UAT-004` — `BLOCKED` — PROVIDER-001 (blocked)
- `UAT-005` — `BLOCKED` — PROVIDER-001 (blocked)
- `UAT-006` — `BLOCKED` — PROVIDER-001 (blocked)
- `UAT-007` — `BLOCKED` — PROVIDER-001 (blocked)
- `UAT-008` — `BLOCKED` — PROVIDER-001 (blocked)
- `UAT-009` — `BLOCKED` — PROVIDER-001 (blocked)
- `UAT-010` — `BLOCKED` — PROVIDER-001 (blocked)
- `UAT-011` — `BLOCKED` — PROVIDER-001 (blocked)
- `UAT-012` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-RTP-001` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-RTP-002` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-RTP-003` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-RTP-004` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-RTP-005` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-RTP-006` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-RTP-007` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-RTP-008` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-RTP-009` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-RTP-010` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-QR-001` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-QR-002` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-QR-003` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-QR-004` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-QR-005` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-QR-006` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-QR-007` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-QR-008` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-QR-009` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-QR-010` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-EASYPAISA-001` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-EASYPAISA-002` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-EASYPAISA-003` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-EASYPAISA-004` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-EASYPAISA-005` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-EASYPAISA-006` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-EASYPAISA-007` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-EASYPAISA-008` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-EASYPAISA-009` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-EASYPAISA-010` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-JAZZCASH-001` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-JAZZCASH-002` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-JAZZCASH-003` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-JAZZCASH-004` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-JAZZCASH-005` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-JAZZCASH-006` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-JAZZCASH-007` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-JAZZCASH-008` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-JAZZCASH-009` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-JAZZCASH-010` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-BANK-001` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-BANK-002` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-BANK-003` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-BANK-004` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-BANK-005` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-BANK-006` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-BANK-007` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-BANK-008` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-BANK-009` — `BLOCKED` — PROVIDER-001 (blocked)
- `METHOD-BANK-010` — `BLOCKED` — PROVIDER-001 (blocked)

## Final acceptance and sign-off

**Total manual app cases:** 53
**Critical-priority cases:** 23
**Provider cases blocked:** 62 canonical `METHOD-*` / `UAT-*` requirements, grouped under PROVIDER-001

Passed: ______    Failed: ______    Blocked: ______    Not applicable: ______

Outstanding critical defects: __________________________________________

Outstanding high-priority defects: _____________________________________

Retest required: ☐ Yes  ☐ No

Founder acceptance: ☐ Accepted  ☐ Not accepted  ☐ Pending

Tester name: ____________________    Date: ____________________

Founder / authorized partner: ____________________    Date: ____________________

Generating this checklist does not mean the app has passed manual acceptance. Physical device flows, founder acceptance, provider acceptance, and commercial/legal review remain separate records.
