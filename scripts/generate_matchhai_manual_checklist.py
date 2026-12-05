from __future__ import annotations

import datetime as dt
import re
import subprocess
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "qa"
MD_PATH = OUT / "Matchhai Manual Application Testing Checklist.md"
DOCX_PATH = OUT / "Matchhai Manual Application Testing Checklist.docx"
INVENTORY = ROOT / "docs" / "payments" / "07_TEST_INVENTORY.md"
FOUNDER_GUIDE = ROOT / "docs" / "payments" / "FOUNDER_ACCEPTANCE_TESTING_GUIDE.md"

CATEGORIES = [
    ("A", "Application startup and general navigation"),
    ("B", "Original QA accounts and role access"),
    ("C", "Player profile and verification"),
    ("D", "Wallet"),
    ("E", "Discover and player visibility"),
    ("F", "Matchroom creation"),
    ("G", "Matchroom joining"),
    ("H", "Captain functionality"),
    ("I", "Selected Venue booking lifecycle"),
    ("J", "Broadcast Venue lifecycle"),
    ("K", "Cancellation and refund lifecycle"),
    ("L", "Team Challenge"),
    ("M", "Zone Admin"),
    ("N", "Reporting and player blocking"),
    ("O", "Unified Report an Issue"),
    ("P", "Booking Support player workflow"),
    ("Q", "Evidence handling"),
    ("R", "Super Admin moderation"),
    ("S", "Super Admin Support Tickets"),
    ("T", "Revenue accounting and financial administration"),
    ("U", "Booking Status and receipts"),
    ("V", "Notifications"),
    ("W", "Additional existing manual acceptance scenarios"),
]


def case(test_id, category, title, priority, account, start, steps, expected, refs, mode="State changing"):
    return {
        "id": test_id, "category": category, "title": title, "priority": priority,
        "account": account, "start": start, "steps": steps, "expected": expected,
        "refs": refs, "mode": mode,
    }


TESTS = [
    case("PREP-001", "A", "Confirm the test environment before signing in", "Critical", "Tester; no account needed",
         "The stateful disposable verifier is available. No fixture or account has been changed.",
         ["Open the current disposable QA source root described in `qa/mobile/README.md`.", "Run `qa/mobile/verify-stateful-environment.ps1` from the disposable source root.", "Check the reported source root, Convex data directory, deployment marker, Better Auth and Metro ports. Confirm the marker is `matchhai-stateful-e2e-2026-12-02`.", "Continue only if the verifier passes and identifies the disposable instance. Stop if any value is missing or different."],
         ["The source and database paths belong to the dedicated disposable environment.", "The deployment marker and local ports match the approved QA setup.", "No production or cloud endpoint is in use."], "ENV-003; DOC-001", "Read only"),
    case("APP-001", "A", "Open Matchhai and check the first screen", "High", "Player 01",
         "PREP-001 passed; approved local QA build is installed.",
         ["Open the app from Expo Go using the verified disposable Metro URL.", "Wait for the first screen to finish loading.", "Use Home, Discover, Profile, and Back once each."],
         ["The app opens without a red error screen.", "The expected screen appears after loading.", "Back navigation returns to the prior screen without closing the app."], "UI-001–UI-012; REG-001", "Read only"),
    case("APP-002", "A", "Check text, dates, keyboard, and empty states", "Standard", "Player 01",
         "Signed in to the verified disposable app.",
         ["Open one existing search field and type a harmless query that matches no record.", "Dismiss the keyboard and clear the query.", "Open a date/time label and a PKR amount on an existing synthetic record."],
         ["Text is readable at the device's current text size.", "The empty state is clear and clearing search restores the list.", "Date/time and money use the app's current Karachi-time and PKR presentation."], "REG-004; REG-005; NATIVE-012", "Read only"),
    case("ACC-001", "B", "Sign in as both original player accounts", "High", "Player 01, then Player 02",
         "Use only the existing protected synthetic credential handover; do not reset either account.",
         ["Sign in as Player 01 and confirm the player identity and player navigation.", "Sign out through the app.", "Sign in as Player 02 and confirm the separate player identity and player navigation.", "Sign out."],
         ["Each account opens its own player profile and wallet.", "Signing out ends the prior session before the next account is used."], "ENV-003; REG-001; AUTH-001", "Read only"),
    case("ACC-002", "B", "Check the unverified player account", "High", "Player 03 (unverified)",
         "Use the original protected Player 03 account; do not change KYC or add funds.",
         ["Sign in as Player 03.", "Open Profile and the existing verification entry point.", "Try only the read-only navigation to a feature that requires verification; do not submit identity data."],
         ["The account remains unverified and displays the expected restriction.", "No real identity-verification provider opens and no wallet balance changes."], "ENV-003; REG-002; REG-003", "Read only"),
    case("ACC-003", "B", "Check both Zone Admin roles and venue boundaries", "High", "Zone Admin 01, then Zone Admin 02",
         "Use original role accounts and their existing venue assignments.",
         ["Sign in as Zone Admin 01 and open the Zone Admin dashboard and branch list.", "Sign out; sign in as Zone Admin 02 and open the same areas.", "Try to open a venue or branch assigned only to the other account."],
         ["Each account sees its own authorized dashboard and branch data.", "Cross-zone or unassigned branch details are denied."], "ENV-003; PRIV-001-D", "Read only"),
    case("ACC-004", "B", "Check both Super Admin accounts and the password gate", "Critical", "Super Admin 01, then Super Admin 02",
         "Use the protected Super Admin credentials. Do not reset credentials.",
         ["Sign in as Super Admin 01 and confirm Super Admin navigation.", "Sign out and sign in as Super Admin 02.", "If the required password-change screen appears, complete it only through the approved disposable account procedure, then sign out and sign in again."],
         ["Both accounts are recognized as Super Admins.", "Super Admin 02 cannot skip its required password-change gate.", "No other user's password or session is changed."], "ENV-003; AUTH-003", "State changing"),
    case("PROFILE-001", "C", "Check verified and unverified player profiles", "High", "Player 01 and Player 03",
         "Use original synthetic accounts; do not invoke a real KYC provider.",
         ["Sign in as Player 01 and open My Profile, then return without saving.", "Sign out; sign in as Player 03 and open the same profile and verification area.", "Compare only the actions each account is allowed to use."],
         ["Profile information loads and authorized profile navigation works.", "Player 03 remains unverified and cannot use verified-only actions.", "No provider request or profile mutation is made."], "ENV-003; REG-002; REG-003", "Read only"),
    case("WAL-001", "D", "Open Wallet Overview and check the loading ceiling", "Critical", "Player 01",
         "Use the latest primary source copied into the verified disposable build; record the starting displayed balance.",
         ["Open Wallet Overview.", "Wait for the balance and summary to load or show the unavailable state.", "If a retry appears, tap Retry once and then leave Wallet."],
         ["The screen does not remain on a spinner indefinitely.", "Balance or a clear unavailable message is shown.", "No native text-rendering error or red screen appears."], "QA-001; UI-001; UI-002", "Read only"),
    case("WAL-002", "D", "Open Wallet Transactions and use its filters", "High", "Player 01",
         "Use a synthetic account with known test history; do not create a payment for this check.",
         ["Open Wallet Transactions.", "Switch through the available transaction filters.", "Use Reset or the equivalent control, then reopen Wallet."],
         ["History loads, or a clear retry/error state is shown.", "An empty filter state is understandable.", "The same synthetic rows remain after reopening; no new ledger entry appears."], "QA-001; UI-007–UI-011", "Read only"),
    case("WAL-003", "D", "Check Wallet loading recovery without network", "High", "Player 01",
         "Only run against disposable QA after its operator has provided an approved way to simulate a temporary network failure.",
         ["Open Wallet and wait for the initial data.", "Use the approved local network-failure fixture; do not change device system time.", "Wait for the retry or unavailable message, restore the fixture, and tap Retry."],
         ["Wallet remains usable while a read is unavailable.", "Retry restores the balance/history.", "No credit, debit, refund, or repair is applied by a read-only retry."], "QA-001; UI-003; REG-011", "Read only"),
    case("DISC-001", "E", "Search existing Discover lists", "Standard", "Player 01",
         "Use the disposable app and existing synthetic listings.",
         ["Open Discover and check Matchrooms, Players, Teams, and Venues.", "Use an existing search or filter, then clear it.", "Open a public profile or team detail only if the item is a synthetic fixture."],
         ["Lists and filters respond and clearing restores results.", "Public details open without exposing private account data."], "REG-004; REG-005; UI-005", "Read only"),
    case("DISC-002", "E", "Check blocked-player visibility", "High", "Two disposable player accounts",
         "An approved synthetic blocked-pair fixture exists. Do not block a persistent QA account.",
         ["Sign in as Player A and confirm the fixture identifies Player B as blocked.", "Check the existing Discover and join entry points for Player B.", "Sign in as Player B and check the reciprocal restriction where the approved policy applies."],
         ["The blocked relationship limits the approved discovery/admission actions.", "No paid or confirmed participant is automatically evicted.", "No report is created just by blocking."], "PRIV-001-A–E; SEC-004; REG-005", "State changing"),
    case("ROOM-001", "F", "Create a Selected Venue matchroom", "Critical", "Player 01; Player 02 joins if needed",
         "Use a disposable fixture with an available venue, branch, resource, price, and start time at least 72 hours ahead.",
         ["Record the displayed quote and Player 01's available and held balances.", "Create the selected-venue matchroom once using the fixture.", "Open its details and booking status; do not retry unless the first result is clearly absent."],
         ["The room uses the selected resource, schedule, and quote.", "The booking/hold is created once and the available/held amounts match the fixture.", "A duplicate tap does not create a second room or payment."], "BOOK-001; BOOK-007; REG-005; LIFE-001", "State changing"),
    case("ROOM-002", "F", "Check scheduling and resource validation", "High", "Player 01",
         "Use disposable fixtures for one valid and one invalid time/resource combination.",
         ["Try a start time less than 72 hours ahead and cancel before confirmation.", "Try a valid available time at least 72 hours ahead.", "Where prepared, try a resource that became unavailable before final confirmation."],
         ["Invalid or stale availability is rejected before a booking or charge.", "The valid quote and resource are shown accurately.", "No stale price or duplicate reservation is accepted."], "BOOK-005; BOOK-006; LIFE-001", "State changing"),
    case("JOIN-001", "G", "Join a room and check approval and capacity", "High", "Player 02; Player 01 captain",
         "A disposable room has one available synthetic seat and a known admission mode.",
         ["As Player 02, request or join the room through its existing path.", "Switch to Player 01 if captain approval is required and approve once.", "Retry a second join only if the fixture provides a separate capacity check."],
         ["Only an eligible player is admitted.", "Captain approval is required only where the room requires it.", "Capacity and booking conflicts are checked; no duplicate seat or charge is created."], "BOOK-002; CHAL-002; REG-005; PRIV-001-A", "State changing"),
    case("CAP-001", "H", "Check captain succession", "High", "Disposable matchroom captain and teammate",
         "Create a disposable, unconfirmed room with two eligible players on the same side.",
         ["Record the current captain and same-side join order.", "Have the eligible current captain leave through the approved fixture.", "Reopen room details as the earliest eligible same-side teammate."],
         ["The earliest eligible same-side teammate becomes captain.", "The former captain cannot use captain-only actions after leaving.", "Historical host ownership and payment attribution remain unchanged."], "LIFE-006; PRIV-001-B; QA-013", "State changing"),
    case("CAP-002", "H", "Check a captainless side and host leave restriction", "Critical", "Disposable host and team members",
         "Prepare both a no-successor fixture and a separate original-host/current-captain/last-on-side fixture.",
         ["In the first fixture, have the captain leave when no eligible same-side successor exists.", "Confirm the room remains active and the side remains captainless.", "In the second fixture, attempt leave only for the original host who is also current captain and last on that side.", "Try the same special case with a non-host captain or a host who is not current captain."],
         ["No participant is inferred as captain on the captainless side.", "Only the original-host AND current-captain AND last-on-side conjunction triggers that restriction.", "Rejected leave causes no roster, wallet, or revenue change."], "LIFE-006; QA-013; DEF-05", "State changing"),
    case("SEL-001", "I", "Accept or reject a Selected Venue request", "Critical", "Player 01; assigned Zone Admin",
         "A disposable Selected Venue request exists for the assigned venue and resource.",
         ["As the Zone Admin, open the booking request and verify its room, schedule, branch, and quote.", "Accept once in one fixture; use a separate prepared fixture to reject.", "As Player 01, reopen Booking Status and the related room."],
         ["Acceptance confirms the correct venue and resource.", "Sole rejection cancels the room and releases eligible holds/resources once.", "Late acceptance cannot revive a terminal room."], "BOOK-001–BOOK-008; LIFE-002; LIFE-003", "State changing"),
    case("SEL-002", "I", "Check the Selected Venue 24-hour acceptance boundary", "Critical", "Zone Admin and Player 01",
         "Use a time-controlled disposable fixture; do not wait 24 hours or change the device clock.",
         ["Open the prepared fixture just before kickoff minus 24 hours and verify acceptance remains available.", "Use the exact-boundary fixture and confirm the pending room expires.", "Attempt late acceptance on the expired room."],
         ["Acceptance closes at the approved 24-hour boundary.", "Expiry closes the request and releases eligible resources/holds.", "Late acceptance is rejected."], "LIFE-002; BOOK-003; BOOK-004", "State changing"),
    case("BROAD-001", "J", "Check Broadcast Venue request recipients and response time", "High", "Player 01; assigned Zone Admins",
         "A disposable broadcast booking targets at least two eligible gaming zones; dispatch time is available in the fixture.",
         ["Create or open the prepared broadcast request.", "As each assigned Zone Admin, confirm whether the request arrived.", "Compare the response deadline with the actual dispatch time."],
         ["Every eligible selected-area zone receives a request.", "The response window is no more than 12 hours from dispatch.", "The final 24-hour acceptance boundary remains visible and cannot be restarted."], "BOOK-001–BOOK-008; LIFE-004", "State changing"),
    case("BROAD-002", "J", "Check first eligible acceptance and alternatives", "Critical", "Two Zone Admins and Player 01",
         "A broadcast room has two eligible open venue offers in a disposable fixture.",
         ["Accept the first venue offer once.", "Try accepting the competing offer after the first acceptance.", "In a separate fixture, reject one venue while another remains available; then close all remaining offers."],
         ["The first eligible standard acceptance wins and closes competing requests.", "One rejection leaves the other valid alternative open.", "When every offer fails or expires, the room cancels and resources/funds settle once."], "BOOK-001–BOOK-008; LIFE-004", "State changing"),
    case("BROAD-003", "J", "Check counter-offer consent and expiry", "High", "Both required captains; assigned Zone Admin",
         "A counter-offer fixture names every captain whose consent is required.",
         ["As the venue, submit a counter-offer using the prepared schedule/price.", "As only one captain, accept; check that it remains pending.", "As each remaining captain, accept or reject in separate fixtures."],
         ["Confirmation waits for every required captain.", "A rejection or expiry closes the offer safely.", "The original deadline does not restart."], "CHAL-004; LIFE-004", "State changing"),
    case("LEAVE-001", "K", "Check the voluntary-leave charge and wallet return", "Critical", "Player 01; Zone Admin for venue check",
         "Use a disposable held contribution before venue confirmation and outside the final 24 hours. Record the exact starting amounts.",
         ["Open Leave and read the displayed contribution, charge, and return.", "Cancel the first confirmation dialog and compare the wallet/room again.", "Reopen Leave and confirm once; inspect player and venue Wallet history."],
         ["Charge = eligible contribution × 10%; player return = eligible contribution × 90%.", "The venue receives PKR 0 of this cancellation charge.", "Canceling the dialog makes no change; confirming/retrying settles once."], "LIFE-005; QA-013; PRIV-001-A", "State changing"),
    case("CANCEL-001", "K", "Check pending-approval cancellation and involuntary release", "Critical", "Player 01; Zone Admin",
         "Use a time-controlled disposable pending-venue fixture with a held payment and reserved resource.",
         ["Open the prepared kickoff boundary case where approval is still pending.", "Check the room, booking request, wallet hold, and resource after the scheduled transition.", "Use a second fixture for sole venue rejection."],
         ["An unapproved room does not capture a payment at kickoff.", "Cancellation releases eligible holds and venue resources once.", "No voluntary-leave charge is applied to involuntary cancellation."], "LIFE-002; LIFE-003; QA-013", "State changing"),
    case("REF-001", "K", "Check a full pre-payout Booking Support refund", "Critical", "Player complainant; Super Admin",
         "A disposable confirmed booking has an individually attributed captured contribution and no venue payout.",
         ["As the eligible player, submit a Booking Support case for the prepared booking.", "As Super Admin, review the case and approve the exact prepared full amount.", "Execute the approved refund once, then reopen the case and both Wallet histories."],
         ["Approval and execution are separate actions.", "Only the complainant's attributed contribution is credited.", "The case completes, the intent remainder is updated, and no room cancellation or unrelated participant refund occurs."], "REF-001–REF-007; DEF-03; QA-013", "State changing"),
    case("REF-002", "K", "Check partial refunds and cumulative rounding", "Critical", "Player complainant; Super Admin",
         "Use the approved synthetic fixture: gross PKR 500, venue allocation PKR 450, commission PKR 50, and a PKR 50 individual contribution.",
         ["Approve and execute a PKR 10 post-payout refund.", "Check the venue recovery and commission reversal.", "Approve and execute PKR 0.05 in a second case; then use the fixture's remaining amount to finish the refund."],
         ["PKR 10 splits into PKR 9 venue recovery and PKR 1 commission reversal.", "After another PKR 0.05, cumulative commission reversal is PKR 1.01; the incremental split is PKR 0.01 commission and PKR 0.04 venue.", "Final cumulative values reconcile to the original contribution using integer paisa; no over-refund occurs."], "REF-002–REF-007; DEF-03; DEF-04", "State changing"),
    case("REF-003", "K", "Check one-step full post-payout refund from zero prior refunds", "Critical", "Player complainant; Super Admin",
         "Use the dedicated synthetic fixture with a captured PKR 50 contribution, PKR 500 original room gross, PKR 450 venue payout, PKR 50 original commission, and no earlier refunds.",
         ["Confirm the fixture starts with zero support refunds.", "Approve and execute one PKR 50 refund.", "Check case status, player and venue balances, original payout record, refund/recovery references, and the room status."],
         ["Player wallet is credited PKR 50 once.", "Venue recovery is PKR 45 and platform commission reversal is PKR 5.", "Original payout metadata is preserved; unrelated participants receive no refund; the room remains open and is not cancelled."], "REF-003–REF-007; DEF-03; QA-013", "State changing"),
    case("REF-004", "K", "Check financial review when payout recovery is unsafe", "Critical", "Player complainant; Super Admin",
         "Use separate disposable fixtures for insufficient venue funds and missing/ambiguous payout evidence.",
         ["Approve the prepared refund amount.", "Attempt execution once.", "Compare both balances, ledger references, room status, and case status before and after."],
         ["The case enters financial review.", "Player and venue balances do not change.", "No negative venue balance, debt, future earnings deduction, room cancellation, or fabricated payout allocation appears."], "REF-004–REF-007; DEF-03; DEF-04", "State changing"),
    case("TEAM-001", "L", "Check Team Challenge roles, funding, and blocking", "High", "Assigned team captains and roster members",
         "Use the seeded disposable teams and a separate disposable challenge; confirm exact roster before starting.",
         ["As the assigned captain, open the challenge and verify the lineup.", "Complete the prepared accept/funding/venue step once.", "Use a separate approved block-pair fixture to check the admission restriction."],
         ["Only authorized captains and eligible roster members can act.", "Funding and lineup match the fixture.", "A known block prevents the specified admission without silently moving existing funds."], "CHAL-001–CHAL-006; PRIV-001-B; REG-006", "State changing"),
    case("ZONE-001", "M", "Check Zone Admin booking and branch access", "High", "Zone Admin 01 and Zone Admin 02",
         "Prepared booking requests are assigned to each account's own synthetic venue.",
         ["As each Zone Admin, open requests, booking history, branch/resource details, and earnings.", "Try to open the other Zone Admin's branch or request.", "Use one prepared accept/reject fixture only if the operator authorizes the state change."],
         ["Each Zone Admin sees its own venue/branch operations.", "Cross-zone details are denied.", "Acceptance/rejection changes only the assigned synthetic request."], "PRIV-001-C; PRIV-001-D; WALK-001–WALK-004", "State changing"),
    case("ZONE-002", "M", "Check authorized and unauthorized walk-ins", "Critical", "Zone Admin; Player 01",
         "A disposable venue, branch, resource, price, and payer-mode fixture is prepared.",
         ["As an ordinary player, open the existing walk-in route and confirm no create action is available.", "As the assigned Zone Admin, create only the prepared walk-in once.", "Check its payer mode, venue ownership, and resulting history."],
         ["Only the authorized Zone Admin can create a walk-in.", "The branch/resource and price are validated.", "Any synthetic charge is recorded once against the correct payer."], "WALK-001–WALK-004; PRIV-001-C", "State changing"),
    case("ZONE-003", "M", "Check earnings, withdrawal requests, and statements", "High", "Zone Admin; Super Admin",
         "Use synthetic earnings/withdrawal fixtures. Do not request a bank transfer or real payout.",
         ["As Zone Admin, open earnings, clearing/pending views, and any existing statement area.", "As Super Admin, review a prepared synthetic withdrawal request.", "Return to Zone Admin and verify the displayed decision/history."],
         ["Gross, refunds, fees, and net amounts match the fixture.", "An in-app request is not shown as a completed bank transfer.", "No real withdrawal or provider action occurs."], "WD-001–WD-004; SET-001–SET-006; FIN-001–FIN-011", "State changing"),
    case("PRIV-001", "N", "Confirm reports and blocking remain independent", "Critical", "Two disposable players",
         "Use a synthetic report fixture and a separate disposable block pair.",
         ["Submit an ordinary Report Matchroom or Report Player in the report fixture.", "Check Blocked Players and the room/wallet; do not take a block action in this first case.", "In the separate pair, block and then unblock the player through the existing controls."],
         ["Reporting alone does not block, refund, cancel, or evict.", "Blocking alone does not submit a report.", "Unblocking removes only the selected relationship and leaves reports and financial history intact."], "PRIV-001-A–E; SEC-004; REG-010", "State changing"),
    case("ISSUE-001", "O", "Check the single Report an Issue entry point", "High", "Confirmed booking participant",
         "Use prepared fixtures before kickoff, at kickoff, and at scheduled end plus 48 hours; do not wait in real time.",
         ["Open Matchroom Details before kickoff and inspect Report an Issue.", "Open it at kickoff and confirm the eligible Booking Support option.", "Use an exact-boundary fixture to check new-case closure, then open Booking Status."],
         ["Ordinary reporting stays independent of the Booking Support window.", "Booking Support appears only for an eligible confirmed participant from kickoff until the exclusive end+48h boundary.", "Existing cases remain accessible and Booking Status has no extra support submission button."], "DEF-05; QA-013; REG-010", "Read only"),
    case("SUP-001", "P", "Submit a Booking Support case and open its history", "High", "Player 01; Super Admin for review",
         "Use a disposable confirmed booking during its eligible time window.",
         ["As Player 01, open Report an Issue and submit one case with a clear description and no image.", "Record the case reference.", "Open the case from its existing route and use Load More if more history is prepared.", "Try a duplicate submission for the same active booking."],
         ["The case uses the correct booking and complainant.", "The owner can see case history and public updates; an active case is not duplicated.", "No refund is promised just because a case is submitted."], "DEF-05; QA-013; REG-010", "State changing"),
    case("SUP-002", "P", "Check the exact case deadline and later replies", "High", "Player 01; Super Admin",
         "Prepare a case immediately before and at the scheduled-end+48h boundary using synthetic time controls.",
         ["Submit a new case just before the boundary.", "Confirm a new case is refused at the exact boundary.", "Open the earlier case and add information while it remains open."],
         ["New intake closes at the exclusive boundary.", "The earlier case and allowed additional information remain available.", "Ordinary reporting is not blocked by the Booking Support cutoff."], "DEF-05; QA-013", "State changing"),
    case("EVID-001", "Q", "Attach optional supported images and check rejection", "High", "Player 01",
         "Use disposable case; prepare one JPEG, PNG, and WebP under current limits plus invalid/oversized files.",
         ["Attach one valid photo or screenshot.", "Try the prepared invalid type and oversized file.", "If an upload is interrupted, retry the same approved fixture and reopen the case."],
         ["Valid JPEG, PNG, and WebP are optional and display after server validation.", "Invalid files are rejected with a clear message.", "The upload retry does not create duplicate attached evidence."], "DEF-01; DEF-02; REG-010", "State changing"),
    case("EVID-002", "Q", "Check who can view private case evidence", "Critical", "Complainant, other player, Zone Admin, Super Admin",
         "A case has one synthetic evidence image attached.",
         ["Open the image as its complainant.", "Sign in as another player and try the same case/file route.", "Repeat as the assigned Zone Admin, then as Super Admin."],
         ["The complainant and authorized Super Admin can view the evidence.", "Another player and Zone Admin cannot retrieve it.", "Ordinary file access and AI help do not expose the private image."], "DEF-01; DEF-02; PRIV-001-D", "Read only"),
    case("EVID-003", "Q", "Check evidence preservation and retention fixtures", "Critical", "Super Admin",
         "Use approved time-controlled disposable fixtures only; do not wait 24 or 90 days and do not change device time.",
         ["Place a preservation hold on the prepared case and enter a reason.", "Resolve the case and run the approved synthetic retention fixture.", "Release the hold with a reason and run the fixture again."],
         ["Hold placement and release show in case history with actor, time, and reason.", "A held file survives cleanup.", "Release restores the original resolution+90-day deadline; only eligible bytes are removed, while case metadata remains."], "DEF-01; DEF-02; QA-013", "State changing"),
    case("MOD-001", "R", "Review a report without financial actions", "High", "Super Admin",
         "A synthetic ordinary report exists in the reports queue.",
         ["Open the Reports queue and the prepared report.", "Add an internal note and use only the approved moderation action for this test.", "Check the reporter view and the separate Booking Support queue."],
         ["Moderation is recorded in Reports.", "Internal notes are not player-visible.", "Ordinary report moderation does not trigger a refund, booking cancellation, or block."], "PRIV-001-E; REG-010", "State changing"),
    case("TICKET-001", "S", "Filter and page Support Tickets", "High", "Super Admin",
         "Queue contains ordinary and Booking Support synthetic tickets across several statuses.",
         ["Open Super Admin Support Tickets.", "Filter by ticket type, Booking Support status, and financial review.", "Use Load More, then open an existing case."],
         ["Ordinary support remains in the same support system.", "Booking-specific filters return the matching cases.", "Pagination does not duplicate or lose tickets."], "DEF-05; QA-013", "Read only"),
    case("TICKET-002", "S", "Record a case update without refunding", "High", "Super Admin",
         "An open Booking Support case exists with a disposable venue response fixture.",
         ["Open the case and add an internal note.", "Record a manual venue response or request more information using the existing action.", "As the player, reopen the case and check the public history."],
         ["Internal notes remain private.", "Only intended public updates appear to the player.", "The case stays in the correct state and no money moves."], "DEF-02; QA-013", "State changing"),
    case("TICKET-003", "S", "Resolve or reject a complaint without a refund", "High", "Super Admin",
         "Separate open synthetic cases are prepared for resolution without refund and rejection.",
         ["Use the approved reason to resolve the first case without refund.", "Reject the second case with its required reason.", "Check case status, timeline, notifications, and Wallet histories."],
         ["Each decision has an audit reason and correct terminal status.", "No player or venue balance changes.", "The two decisions remain distinguishable in the case history."], "DEF-02; QA-013", "State changing"),
    case("TICKET-004", "S", "Approve and execute a refund as separate actions", "Critical", "Super Admin",
         "Use a disposable case whose exact original contribution and payout evidence are known.",
         ["Approve only the amount authorized by the fixture.", "Confirm approval alone has not moved money.", "Execute once and verify the player/venue ledger and case timeline."],
         ["Approval and execution are separate audited actions.", "Only the attributed contribution is refunded.", "Execution, balances, venue recovery, and commission reversal reconcile or move to financial review without money."], "DEF-03; DEF-04; QA-013", "State changing"),
    case("REV-001", "T", "Read Booking Volume and recorded Platform Revenue", "High", "Super Admin",
         "Use a synthetic account with known revenue events and a displayed reporting window.",
         ["Open the Super Admin dashboard.", "Read Booking Volume and Platform Revenue separately.", "Open the revenue coverage explanation and note the reporting dates."],
         ["Booking Volume is not labeled as platform revenue.", "Platform Revenue is based on recorded events and is not described as fully reconstructed history.", "The displayed date window is clear."], "DEF-04; QA-013; FIN-001–FIN-011", "Read only"),
    case("REV-002", "T", "Check cancellation revenue and commission reversal", "Critical", "Super Admin; Zone Admin for the synthetic ledger",
         "Use the same disposable booking fixture before and after the approved cancellation/refund scenario.",
         ["Record the original gross, payout, commission, and starting venue/player amounts.", "Complete the prepared voluntary cancellation or post-payout refund.", "Reopen revenue and both wallet histories."],
         ["Cancellation fee is recognized once and paid to Matchhai, not the venue.", "Post-payout refunds reverse the original commission allocation using cumulative integer-paisa rounding.", "The subledger and wallet transactions use the same source references."], "DEF-03; DEF-04; FIN-001–FIN-011; SET-001–SET-006", "State changing"),
    case("STATUS-001", "U", "Check Booking Status and a synthetic receipt", "High", "Player 01",
         "A disposable booking has a known held, captured, or refunded amount and receipt fixture.",
         ["Open Booking Status and compare its amount with the fixture.", "Open or generate the existing receipt.", "Try native save/share only where available in the current build."],
         ["Status distinguishes held, captured, refunded, and remaining amounts correctly.", "Receipt uses the correct booking reference and amount.", "Terminal bookings do not show an active code where policy says it must be removed."], "BOOK-001; REF-001–REF-007; UI-004; NATIVE-001", "Read only"),
    case("NOTIF-001", "V", "Open existing booking and case notifications", "Standard", "Player 01; Zone Admin",
         "Use notifications generated by a prepared synthetic booking/case; do not send external messages.",
         ["Open the in-app notification list.", "Open one booking update and one Booking Support update.", "Return to the list and inspect read/unread state."],
         ["Each notification opens the authorized related screen.", "Duplicate updates are not shown as duplicate financial actions.", "Notifications contain no private evidence, internal note, or unnecessary financial details."], "REG-009; QA-013", "Read only"),
    case("NATIVE-001", "W", "Check safe app resume and interrupted reads", "High", "Player 01 on an approved Android device",
         "Run only after environment verification and with a disposable read-only account session.",
         ["Open Wallet or a read-only case screen.", "Background the app briefly and return.", "If a read is pending, wait for the normal retry/unavailable handling."],
         ["The authenticated app returns without claiming a payment succeeded.", "The screen recovers or shows a clear retry state.", "No new payment or refund is created by resuming the app."], "NATIVE-003–NATIVE-006; QA-001", "Read only"),
    case("NATIVE-002", "W", "Recheck native Wallet rendering and accessibility", "Critical", "Player 01 on the approved Android device",
         "This is the outstanding physical QA-001 retest on the current reviewed disposable source.",
         ["Open Wallet Overview and Transactions from a cold app start.", "Scroll and change one history filter.", "Repeat after a normal app resume and with the device's supported text-size setting."],
         ["No primitive-child Text exception, red screen, or indefinite spinner occurs.", "Loading/error/empty states remain readable and controls can be reached.", "Record exact screen and build if the historical native issue reappears."], "QA-001; UI-001–UI-012; NATIVE-012", "Read only"),
    case("PAYLOCAL-001", "W", "Check a local synthetic payment label without real payment", "Critical", "Player 01",
         "The environment operator has confirmed synthetic mode and no provider credentials are active.",
         ["Open the approved local mock/synthetic payment screen.", "Read the test-funds label and scenario before continuing.", "Stop before entering any card, bank, Easypaisa, or PayFast details."],
         ["Synthetic funds are clearly labeled as test funds.", "No real provider checkout or payment method is invoked.", "No new provider transaction is reported as verified."], "UI-003; PAY-007; PAY-009", "Read only"),
    case("MIG-001", "W", "Check historical payment and booking records read only", "High", "Player 01; Super Admin if authorized",
         "A reviewed synthetic legacy-shaped record is prepared in the disposable database; never use a real historical record for a write.",
         ["Open the existing history/receipt view for the prepared legacy record.", "Compare its original amount, status, and references with the fixture notes.", "Do not trigger a migration, refund, or reconciliation operation from the app."],
         ["Historical data remains readable and is not rewritten by viewing it.", "Missing or ambiguous amounts are not guessed.", "Record any discrepancy for engineering review."], "MIG-001–MIG-007; DEF-04", "Read only"),
    case("PROVIDER-001", "W", "Provider sandbox acceptance (blocked appendix)", "Critical", "No account until formally authorized",
         "Blocked until official provider contract, merchant capability evidence, isolated sandbox, credentials, and separate founder authorization exist.",
         ["Do not open a provider checkout.", "Record the dependency owner and the approved test order procedure when supplied.", "Resume only under the provider's authorized sandbox plan."],
         ["This test remains Blocked — external dependency.", "No live or sandbox provider request is made by this checklist."], "METHOD-*; UAT-001–UAT-012; AUTH-010; VER-009", "Blocked"),
]


def canonical_rows():
    rows = []
    for line in INVENTORY.read_text(encoding="utf-8").splitlines():
        if not line.startswith("|"):
            continue
        parts = [part.strip() for part in line.strip().strip("|").split("|")]
        if not parts or not re.fullmatch(r"[A-Z]+(?:-[A-Z]+)*-\d{3}", parts[0]):
            continue
        test_id = parts[0]
        if test_id.startswith("METHOD-"):
            status = parts[3] if len(parts) > 3 else "UNKNOWN"
        else:
            status = parts[2] if len(parts) > 2 else "UNKNOWN"
        rows.append((test_id, status))
    if len(rows) != 212:
        raise RuntimeError(f"Expected 212 canonical payment requirements; found {len(rows)}")
    return rows


def candidate_manual_ids():
    ids = []
    for line in FOUNDER_GUIDE.read_text(encoding="utf-8").splitlines():
        if not line.startswith("| "):
            continue
        value = line.split("|", 2)[1].strip()
        if re.fullmatch(r"[A-Z]+-\d{3}", value):
            ids.append(value)
    if len(ids) != 80 or len(set(ids)) != 80:
        raise RuntimeError(f"Expected 80 unique existing founder manual case cards; found {len(ids)}")
    return ids


def map_requirement(test_id: str) -> str:
    if test_id.startswith(("UAT-", "METHOD-")):
        return "PROVIDER-001 (blocked)"
    if test_id.startswith("BOOK-"):
        return "ROOM-001; ROOM-002; SEL-001; SEL-002; BROAD-001–003; JOIN-001; LEAVE-001; CANCEL-001; REF-001–004; STATUS-001"
    if test_id.startswith("CHAL-"):
        return "TEAM-001; JOIN-001; CAP-001–002"
    if test_id.startswith("WALK-"):
        return "ZONE-001–002"
    if test_id.startswith("REF-"):
        return "REF-001–004; TICKET-004; REV-002"
    if test_id.startswith("WD-"):
        return "ZONE-003; TICKET-004"
    if test_id.startswith("SET-"):
        return "ZONE-003; REV-001–002"
    if test_id.startswith("MIG-"):
        return "MIG-001; provider requirements remain in PROVIDER-001"
    if test_id.startswith("UI-"):
        return "APP-001–002; WAL-001–003; STATUS-001; PAYLOCAL-001"
    if test_id.startswith("NATIVE-"):
        return "NATIVE-001–002; STATUS-001"
    if test_id.startswith("REG-"):
        return "APP-001–002; ACC-001–004; PROFILE-001; DISC-001–002; ROOM-001; TEAM-001; ZONE-001–002; PRIV-001; ISSUE-001; SUP-001–002; NOTIF-001"
    if test_id.startswith("AUTH-"):
        return "Automated/security or provider evidence in the canonical inventory; no UI pass substitutes"
    if test_id.startswith(("SEC-", "FIN-", "VER-", "CB-", "LIFE-", "PERF-")):
        return "Automated/specialist/deployed evidence in the canonical inventory; no UI pass substitutes"
    return "See the original canonical acceptance row; do not infer a manual pass"


def build_markdown():
    date = dt.date(2026, 12, 6).isoformat()
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    rows = canonical_rows()
    candidate_ids = candidate_manual_ids()
    category_counts = {key: sum(test["category"] == key for test in TESTS if test["id"] != "PREP-001") for key, _ in CATEGORIES}
    critical_count = sum(test["priority"] == "Critical" for test in TESTS)
    blocked_provider = sum(test_id.startswith(("METHOD-", "UAT-")) for test_id, _ in rows)
    lines = [
        "# Matchhai Manual Application Testing Checklist", "",
        "**Version:** 1.0", f"**Generated:** {date} (Asia/Karachi)",
        f"**Source checkpoint:** `{head}` at generation; see final repository commit for this document.",
        "> **Current applicability:** The December 5 source checkpoint was rechecked against this checkout. The later committed revenue-reconciliation closeout changes no founder-facing payment flow; the existing manual cases remain applicable and unchecked. The working tree also contains an uncommitted `src/services/convex/matchService.ts` financial-cancellation error-handling change; it is not manual acceptance evidence and needs a focused UI review after that source change is finalized.",
        "**Environment:** Approved local disposable QA only; never production.",
        "**Tester:** ____________________    **Test date:** ____________________",
        "**Overall status:** ☐ Not started  ☐ In progress  ☐ Accepted  ☐ Not accepted", "",
        "<!--PAGEBREAK-->", "## How to use this checklist", "",
        "This checklist is for the founder and authorized Matchhai partners. It covers manual app acceptance that source tests cannot replace. Begin with PREP-001. Use the exact test accounts and synthetic fixtures described below. Leave every result unchecked until a person performs that test.", "",
        "The canonical payment inventory remains the source of truth for all 212 original payment requirements and their current statuses: [`docs/payments/07_TEST_INVENTORY.md`](../payments/07_TEST_INVENTORY.md). This checklist does not change those statuses. The traceability appendix lists all 212 requirement IDs and their status as found when this file was generated.", "",
        "### Safe test environment", "",
        "- The approved stateful disposable root is `%LOCALAPPDATA%\\Matchhai\\qa-stateful-e2e\\qa-stateful-disposable`. Its documented marker is `matchhai-stateful-e2e-2026-12-02`; expected local ports are Convex 3220, Better Auth 3221, and Metro 8082. These are reference values. Verify live process paths, database path, marker, and ports with `qa/mobile/verify-stateful-environment.ps1` before every stateful run.",
        "- The persistent checkout database is `D:\\matchhai_payfast\\.convex\\local\\default`. Do not run financial, refund, evidence deletion, migration, or state-changing acceptance against it.",
        "- Never use production, a cloud deployment, a real payment account, a real venue booking, or real customer evidence.",
        "- If the verifier fails, the device is not authorized, the account is at an unexpected password gate, or the fixture is missing, mark the test Blocked and stop. Do not repair or reseed either database as part of this checklist.",
        "- State-changing cases require disposable fixtures prepared by the QA owner. No real wallet balance or provider transaction may be used.",
        "- Physical-only tests require an authorized Android device and a successful isolation check. If no device is available, leave them Blocked; comprehensive E2E is not implied by this checklist.", "",
        "### Accounts", "",
        "| Alias | Role | Notes |", "| --- | --- | --- |",
        "| Player 01 | Player | Original synthetic player; captain-capable fixture where assigned |",
        "| Player 02 | Player | Separate opposing player/captain fixture |",
        "| Player 03 | Unverified player | Keep unverified; do not submit real identity information |",
        "| Zone Admin 01 | Zone Admin | Use only its assigned synthetic venue and branches |",
        "| Zone Admin 02 | Zone Admin | Separate venue/branch access check |",
        "| Super Admin 01 | Super Admin | Authorized moderation and support actions |",
        "| Super Admin 02 | Super Admin | Preserve its mandatory password-change gate |", "",
        "Passwords are not printed here. Use the ACL-restricted credential handover at `%USERPROFILE%\\.codex\\private\\matchhai-stateful-e2e\\credentials.json`. Do not paste credentials into notes, screenshots, issues, Git, or chat. Use separate disposable actors for state-changing financial scenarios.", "",
        "### Progress summary", "",
        "| Section | Manual tests | Not started | Passed | Failed | Blocked | N/A |", "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for key, title in CATEGORIES:
        count = category_counts[key]
        lines.append(f"| {key}. {title} | {count} | {count} | 0 | 0 | 0 | 0 |")
    lines += [f"| **Total app acceptance cases** | **{len(TESTS)-1}** | **{len(TESTS)-1}** | **0** | **0** | **0** | **0** |", "| Pre-test safety gate | 1 | 1 | 0 | 0 | 0 | 0 |", "", f"**Critical-priority cases:** {critical_count}.  **Canonical provider-dependent cases currently blocked:** {blocked_provider} (`METHOD-*` and `UAT-*`).", "", "## Test order", ""]
    lines += ["1. Complete PREP-001 and confirm test account access.", "2. Run read-only startup, role, profile, Discover, Wallet, receipt, and notification checks.", "3. Prepare disposable fixtures and run matchroom, captain, venue, Team Challenge, and walk-in flows.", "4. Run cancellation and refund tests only with isolated synthetic money and exact original references.", "5. Run reporting, Booking Support, evidence, and Super Admin workflows.", "6. Recheck Wallet/revenue, capture sanitized evidence, and complete sign-off.", "7. Keep provider tests in the blocked appendix until the required provider evidence and authorization exist.", ""]

    for key, title in CATEGORIES:
        section_tests = [test for test in TESTS if test["category"] == key]
        if not section_tests:
            continue
        lines += [f"## {key}. {title}", ""]
        for item in section_tests:
            lines += [
                f"### Test ID: {item['id']}", "", f"**Test:** {item['title']}",
                f"**Priority:** {item['priority']}", f"**Test account:** {item['account']}",
                f"**Test type:** {item['mode']}", "**Environment:** Approved local disposable QA only.",
                f"**Starting condition:** {item['start']}", "", "**Steps:**", "",
            ]
            lines.extend(f"{index}. {step}" for index, step in enumerate(item["steps"], 1))
            lines += ["", "**Expected results:**", ""]
            lines.extend(f"- [ ] {expected}" for expected in item["expected"])
            lines += ["", "**Result:** ☐ Pass  ☐ Fail  ☐ Blocked  ☐ Not applicable", "", "**Actual result / issue:**", "", "____________________________________________________________", "", "**Screenshot or evidence reference:**", "", "____________________________________________________________", "", "**Tester and date:** __________________________________________", f"**Related requirements:** {item['refs']}", ""]

    lines += ["## Provider-dependent tests — blocked", "", "Do not run real or sandbox payment-provider flows from this checklist. The 50 `METHOD-*` cases and 12 `UAT-*` cases remain blocked pending official provider contracts, documented merchant capability, an authorized isolated sandbox, protected test credentials, and separate founder authorization. `AUTH-010` and `VER-009` also remain blocked as recorded in the canonical inventory. Easypaisa retirement and PayFast activation are not part of this manual run.", "", "The single grouped checklist reference is **PROVIDER-001**. It is not included in the immediately executable manual test total. All provider acceptance statuses remain controlled by `07_TEST_INVENTORY.md`.", "", "## Prepared fixture requirements", "", "Before any state-changing case, the QA owner must confirm the disposable environment and prepare only the required synthetic fixtures:", "", "- Two independent players and, where needed, captains with a known team roster.", "- A confirmed Selected Venue booking and one Broadcast Venue booking with eligible zones, exact dispatch time, and response deadlines.", "- Individually attributed captured contributions, exact venue payout records, and the original commission metadata for refund cases.", "- Separate cases for no prior refunds, repeated partial refunds, insufficient venue funds, and missing/ambiguous payout evidence.", "- Synthetic reporting/block pairs and open/closed Booking Support cases at exact deadline boundaries.", "- Valid JPEG, PNG, and WebP evidence plus invalid/oversized files; prepared time-controlled retention cases for 24-hour and 90-day rules.", "- Zone Admin branches/resources and withdrawal/statement fixtures; do not initiate bank transfer.", "", "If a fixture is unavailable, record the test as Blocked with the missing fixture. Never improvise a price, venue share, player contribution, provider response, or historical amount.", "", "## Financial examples", "", "Use actual prepared fixture values. Record available balance, held balance, captured amount, and refunded amount separately.", "", "For the approved 10% voluntary-leave policy, calculate the charge from the eligible participant contribution and return the remaining 90%; the venue receives zero of the charge. If the fixture contribution is PKR 500, the expected charge is PKR 50 and the expected wallet return is PKR 450, assuming the original PKR 500 was already held.", "", "For the synthetic payout fixture used by REF-002/003: original room gross PKR 500, venue payout PKR 450, platform commission PKR 50, player contribution PKR 50. A one-step full post-payout refund of that participant's PKR 50 should credit the player PKR 50, recover PKR 45 from the venue, reverse PKR 5 commission, and leave the original payout record unchanged.", "", "For partial refunds against that room-level payout, compare cumulative totals in integer paisa. The cumulative commission reversal is calculated from total refunded room gross and only the incremental difference is posted; do not multiply each small refund independently and round each one without cumulative reconciliation.", "", "## Issue report", "", "Issue ID: ____________________", "", "Related test ID: ____________________", "", "Account role: ____________________", "", "Screen: ____________________", "", "What I was trying to do: ____________________", "", "What happened: ____________________", "", "What I expected: ____________________", "", "Can I reproduce it? ☐ Yes  ☐ No", "", "Screenshot or screen recording reference: ____________________", "", "Priority: ☐ Critical  ☐ High  ☐ Standard", "", "Additional notes: ____________________", "", "## Traceability appendix — canonical payment requirements", "", "The original 212 payment requirement IDs and statuses are listed below. Statuses are copied from `docs/payments/07_TEST_INVENTORY.md`; that inventory remains authoritative. A manual reference means the person should run that case only when its fixture and environment are ready. Requirements assigned to automated, specialist, deployed-usage, or provider evidence cannot be passed by a UI walkthrough.", ""]
    for test_id, status in rows:
        lines.append(f"- `{test_id}` — `{status}` — {map_requirement(test_id)}")
    lines += ["", "## Final acceptance and sign-off", "", f"**Total manual app cases:** {len(TESTS)-1}", f"**Critical-priority cases:** {critical_count}", f"**Provider cases blocked:** {blocked_provider} canonical `METHOD-*` / `UAT-*` requirements, grouped under PROVIDER-001", "", "Passed: ______    Failed: ______    Blocked: ______    Not applicable: ______", "", "Outstanding critical defects: __________________________________________", "", "Outstanding high-priority defects: _____________________________________", "", "Retest required: ☐ Yes  ☐ No", "", "Founder acceptance: ☐ Accepted  ☐ Not accepted  ☐ Pending", "", "Tester name: ____________________    Date: ____________________", "", "Founder / authorized partner: ____________________    Date: ____________________", "", "Generating this checklist does not mean the app has passed manual acceptance. Physical device flows, founder acceptance, provider acceptance, and commercial/legal review remain separate records.", ""]
    # Every founder manual inventory card must be represented in the 212-row traceability section.
    canonical_ids = {test_id for test_id, _ in rows}
    missing = sorted(set(candidate_ids) - canonical_ids)
    if missing:
        raise RuntimeError(f"Founder manual cards missing from canonical traceability: {missing}")
    return "\n".join(lines), head


NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships"
CT = "http://schemas.openxmlformats.org/package/2006/content-types"
ET.register_namespace("w", NS)
ET.register_namespace("r", REL)


def q(name):
    return f"{{{NS}}}{name}"


def run(text, bold=False, italic=False, size=None, color=None, font="Inter"):
    r = ET.Element(q("r"))
    props = ET.SubElement(r, q("rPr"))
    fonts = ET.SubElement(props, q("rFonts"), {q("ascii"): font, q("hAnsi"): font, q("cs"): font})
    if bold:
        ET.SubElement(props, q("b"))
    if italic:
        ET.SubElement(props, q("i"))
    if size:
        ET.SubElement(props, q("sz"), {q("val"): str(size)})
    if color:
        ET.SubElement(props, q("color"), {q("val"): color})
    t = ET.SubElement(r, q("t"))
    if text.startswith(" ") or text.endswith(" "):
        t.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
    t.text = text
    return r


def paragraph(parent, text="", style=None, bold=False, align=None, size=None, color=None, page_break=False):
    p = ET.SubElement(parent, q("p"))
    ppr = ET.SubElement(p, q("pPr"))
    if style:
        ET.SubElement(ppr, q("pStyle"), {q("val"): style})
    spacing = ET.SubElement(ppr, q("spacing"), {q("after"): "100", q("line"): "260", q("lineRule"): "auto"})
    if align:
        ET.SubElement(ppr, q("jc"), {q("val"): align})
    if page_break:
        r = ET.SubElement(p, q("r"))
        ET.SubElement(r, q("br"), {q("type"): "page"})
    if text:
        p.append(run(text, bold=bold, size=size, color=color))
    return p


def markdown_docx(md_text):
    document = ET.Element(q("document"))
    body = ET.SubElement(document, q("body"))
    in_cover = True
    table_buffer = []
    for raw in md_text.splitlines():
        line = raw.rstrip()
        if line == "<!--PAGEBREAK-->":
            paragraph(body, page_break=True)
            in_cover = False
            continue
        if line.startswith("|"):
            table_buffer.append(line)
            continue
        if table_buffer:
            rows = [[cell.strip() for cell in row.strip().strip("|").split("|")] for row in table_buffer]
            table_buffer = []
            rows = [row for row in rows if not all(re.fullmatch(r":?-{3,}:?", cell) for cell in row)]
            tbl = ET.SubElement(body, q("tbl"))
            tblpr = ET.SubElement(tbl, q("tblPr"))
            ET.SubElement(tblpr, q("tblStyle"), {q("val"): "TableGrid"})
            width = ET.SubElement(tblpr, q("tblW"), {q("w"): "0", q("type"): "auto"})
            for row_index, cells in enumerate(rows):
                tr = ET.SubElement(tbl, q("tr"))
                for cell_text in cells:
                    tc = ET.SubElement(tr, q("tc"))
                    tcp = ET.SubElement(tc, q("tcPr"))
                    if row_index == 0:
                        ET.SubElement(tcp, q("shd"), {q("fill"): "EAF3FA"})
                    paragraph(tc, cell_text, bold=row_index == 0, size=16, color="174A70" if row_index == 0 else "202B35")
            continue
        if not line.strip() or line == "---":
            continue
        if line.startswith("# "):
            title = line[2:].strip()
            paragraph(body, title, style="Title" if in_cover else "Heading1", bold=True, align="center" if in_cover else None, size=32 if in_cover else 26, color="174A70")
        elif line.startswith("## "):
            paragraph(body, line[3:].strip(), style="Heading1", bold=True, size=24, color="174A70")
        elif line.startswith("### "):
            paragraph(body, line[4:].strip(), style="Heading2", bold=True, size=21, color="245F8F")
        elif line.startswith("- [ ] "):
            paragraph(body, "☐  " + line[6:].strip(), size=18, color="202B35")
        elif line.startswith("- "):
            paragraph(body, "•  " + line[2:].strip(), size=18, color="202B35")
        elif re.match(r"^\d+\. ", line):
            paragraph(body, line, size=18, color="202B35")
        elif line.startswith("**") and "**:" in line:
            label, value = line.split("**:", 1)
            p = paragraph(body)
            p.append(run(label.strip("* ") + ": ", bold=True, size=18, color="174A70"))
            p.append(run(value.strip(), size=18, color="202B35"))
        else:
            plain = re.sub(r"`([^`]*)`", r"\1", line)
            plain = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", plain)
            paragraph(body, plain, size=18 if in_cover else 18, color="202B35")

    sect = ET.SubElement(body, q("sectPr"))
    ET.SubElement(sect, q("pgSz"), {q("w"): "12240", q("h"): "15840"})
    ET.SubElement(sect, q("pgMar"), {q("top"): "1080", q("right"): "1080", q("bottom"): "1080", q("left"): "1080", q("header"): "450", q("footer"): "450", q("gutter"): "0"})
    ET.SubElement(sect, q("cols"), {q("space"): "720"})
    ET.SubElement(sect, q("titlePg"))
    ET.SubElement(sect, q("footerReference"), {q("type"): "default", f"{{{REL}}}id": "rId2"})
    return document


def write_docx(md_text):
    doc = markdown_docx(md_text)
    styles = ET.Element(q("styles"))
    for style_id, name, size, color, font in [
        ("Normal", "Normal", "18", "202B35", "Inter"),
        ("Title", "Title", "32", "174A70", "Montserrat"),
        ("Heading1", "heading 1", "26", "174A70", "Montserrat"),
        ("Heading2", "heading 2", "21", "245F8F", "Montserrat"),
    ]:
        s = ET.SubElement(styles, q("style"), {q("type"): "paragraph", q("styleId"): style_id})
        ET.SubElement(s, q("name"), {q("val"): name})
        ppr = ET.SubElement(s, q("pPr"))
        ET.SubElement(ppr, q("keepNext"))
        rpr = ET.SubElement(s, q("rPr"))
        ET.SubElement(rpr, q("rFonts"), {q("ascii"): font, q("hAnsi"): font})
        ET.SubElement(rpr, q("b"))
        ET.SubElement(rpr, q("color"), {q("val"): color})
        ET.SubElement(rpr, q("sz"), {q("val"): size})
    footer = ET.Element(q("ftr"))
    p = ET.SubElement(footer, q("p"))
    ppr = ET.SubElement(p, q("pPr"))
    ET.SubElement(ppr, q("jc"), {q("val"): "center"})
    p.append(run("MATCHHAI  •  INTERNAL QA  •  Version 1.0  •  Page ", size=16, color="5C7181"))
    r = ET.SubElement(p, q("r"))
    fld = ET.SubElement(r, q("fldChar"), {q("fldCharType"): "begin"})
    r = ET.SubElement(p, q("r")); instr = ET.SubElement(r, q("instrText")); instr.text = " PAGE "
    r = ET.SubElement(p, q("r")); ET.SubElement(r, q("fldChar"), {q("fldCharType"): "end"})
    rels = ET.Element(f"{{{PKG_REL}}}Relationships")
    ET.SubElement(rels, f"{{{PKG_REL}}}Relationship", {"Id": "rId1", "Type": "http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles", "Target": "styles.xml"})
    ET.SubElement(rels, f"{{{PKG_REL}}}Relationship", {"Id": "rId2", "Type": "http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer", "Target": "footer1.xml"})
    root_rels = ET.Element(f"{{{PKG_REL}}}Relationships")
    ET.SubElement(root_rels, f"{{{PKG_REL}}}Relationship", {"Id": "rId1", "Type": "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument", "Target": "word/document.xml"})
    types = ET.Element(f"{{{CT}}}Types")
    ET.SubElement(types, f"{{{CT}}}Default", {"Extension": "rels", "ContentType": "application/vnd.openxmlformats-package.relationships+xml"})
    ET.SubElement(types, f"{{{CT}}}Default", {"Extension": "xml", "ContentType": "application/xml"})
    ET.SubElement(types, f"{{{CT}}}Override", {"PartName": "/word/document.xml", "ContentType": "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"})
    ET.SubElement(types, f"{{{CT}}}Override", {"PartName": "/word/styles.xml", "ContentType": "application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"})
    ET.SubElement(types, f"{{{CT}}}Override", {"PartName": "/word/footer1.xml", "ContentType": "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"})
    ET.SubElement(types, f"{{{CT}}}Override", {"PartName": "/docProps/core.xml", "ContentType": "application/vnd.openxmlformats-package.core-properties+xml"})
    core = ET.Element("{http://schemas.openxmlformats.org/package/2006/metadata/core-properties}coreProperties")
    ET.SubElement(core, "{http://purl.org/dc/elements/1.1/}title").text = "Matchhai Manual Application Testing Checklist"
    ET.SubElement(core, "{http://purl.org/dc/elements/1.1/}creator").text = "Matchhai QA"
    ET.SubElement(core, "{http://purl.org/dc/terms/}created", {"{http://www.w3.org/2001/XMLSchema-instance}type": "dcterms:W3CDTF"}).text = dt.datetime.now(dt.timezone.utc).isoformat()
    with zipfile.ZipFile(DOCX_PATH, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", ET.tostring(types, encoding="utf-8", xml_declaration=True))
        archive.writestr("_rels/.rels", ET.tostring(root_rels, encoding="utf-8", xml_declaration=True))
        archive.writestr("word/document.xml", ET.tostring(doc, encoding="utf-8", xml_declaration=True))
        archive.writestr("word/styles.xml", ET.tostring(styles, encoding="utf-8", xml_declaration=True))
        archive.writestr("word/_rels/document.xml.rels", ET.tostring(rels, encoding="utf-8", xml_declaration=True))
        archive.writestr("word/footer1.xml", ET.tostring(footer, encoding="utf-8", xml_declaration=True))
        archive.writestr("docProps/core.xml", ET.tostring(core, encoding="utf-8", xml_declaration=True))


def verify(md_text):
    rows = canonical_rows()
    if len({test["id"] for test in TESTS}) != len(TESTS):
        raise RuntimeError("Manual test IDs are not unique")
    if "☑" in md_text or "[x]" in md_text.lower():
        raise RuntimeError("A manual result checkbox was pre-selected")
    if md_text.count("- [ ] ") < 100:
        raise RuntimeError("The checklist is missing expected unchecked result boxes")
    with zipfile.ZipFile(DOCX_PATH) as archive:
        bad = archive.testzip()
        if bad:
            raise RuntimeError(f"DOCX ZIP failed integrity check: {bad}")
        for name in archive.namelist():
            if name.endswith(".xml") or name.endswith(".rels"):
                ET.fromstring(archive.read(name))
        xml = archive.read("word/document.xml").decode("utf-8")
        if xml.count("Test ID:") != len(TESTS):
            raise RuntimeError("DOCX test count does not match Markdown source")
        if xml.count("☐") < 100:
            raise RuntimeError("DOCX checkboxes are missing")
        if sum(1 for row in rows if row[0].startswith("METHOD-")) != 50:
            raise RuntimeError("Canonical method requirement count changed")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    md_text, _ = build_markdown()
    MD_PATH.write_text(md_text, encoding="utf-8", newline="\n")
    write_docx(md_text)
    verify(md_text)
    print(f"Markdown: {MD_PATH}")
    print(f"Word: {DOCX_PATH}")
    print(f"Manual app tests: {len(TESTS)-1}; pre-test gate: 1; critical: {sum(t['priority']=='Critical' for t in TESTS)}")
    print(f"Canonical requirements traced: {len(canonical_rows())}; provider blocked: {sum(row[0].startswith(('METHOD-', 'UAT-')) for row in canonical_rows())}")
    print("DOCX package, XML parts, test count, and checkbox presence verified.")


if __name__ == "__main__":
    main()
