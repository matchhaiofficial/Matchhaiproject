# Founder QA Defect Register — Cycle 01

## Founder QA Cycle 03 initial investigation (2026-11-30)

Baseline: branch `feature/payfast-gateway-migration`, HEAD `12e8a5d`. The working tree already contained uncommitted payment, auth, Expo/runtime, dependency and documentation changes (recorded in the Cycle 03 handover); these were preserved. Local Convex responded on port 3210. Metro/Auth listeners existed on 8081/3211, but remote Tailscale reachability and Expo Go session compatibility were not verified. No database reset, reseed, cloud deployment or provider action was performed.

### QA-015 — Simulation history rows appear blank

- **Status:** Implemented; focused automated verification pending; founder device acceptance pending.
- **Finding:** `payments.listMyHistory` returned only payment intent quote fields. The client rendered each as a ghost button with an amount and `toLocaleDateString()`, with no status, safe reference or payment application state. The two screenshot outlines therefore correspond to history row controls whose content was insufficient to identify state. The history query is owner-scoped and paginated (10 items in the UI).
- **Change:** The bounded query now returns quote amount, intent timestamp, current attempt status, synthetic verification/application state and the safe simulator order reference. The UI formats timestamps with the Asia/Karachi helper, shows an explicit empty state when the page is empty, and renders readable selectable rows. No wallet ledger or simulator behavior changed.
- **Verification:** Focused NativePaymentPanel suite passed, 18/18 tests. `npm run typecheck` passed. Runtime/device verification pending.

### QA-001 — Wallet text-render runtime exception

- **Status:** Investigating; not reproduced; no root-cause fix claimed.
- **Finding:** Current source inspection did not identify a numeric/string JSX child outside `<Text>` in Wallet or `NativePaymentPanel`. Screenshot stack evidence is insufficient to identify the originating child. QA-015's blank history rows are a distinct presentation defect and are not treated as proof of the redbox cause.
- **Next evidence needed:** Reopen Wallet Overview, Transactions (empty and populated), filters and simulation history in Expo Go; capture the expanded component stack and immediately preceding action if the error recurs. Do not suppress LogBox or console errors.

### QA-AUTO-001 runtime update — 2026-12-02

- **QA-001 status:** Still unresolved. The physical Wallet Overview and Transactions screens were previously captured on persistent spinners. Source review found no unsafe primitive child in the inspected Wallet JSX. The spinner is a separate loading behavior and does not explain the historical native text exception.
- **Safety finding:** Wallet focus invokes `repairRejectedRefundsForCaptain`, a mutation that can refund a qualifying rejected team challenge and patch its payment flag. Its earlier result was not captured. The founder is unsure whether a balance/refund change was noticed. Available current logs start after the Wallet screenshot; a later read-only record snapshot does not establish before/after causality. Keep the shared Wallet route closed until isolated or otherwise bounded investigation is available.
- **Isolated verification:** 20 `teamRefundBoundary` Convex tests passed in in-memory `convex-test`, including exactly-once/idempotency and invalid-evidence boundaries. The initial default-timeout Wallet UI batch had one `WalletCompleteHistory` overview timeout; a focused rerun passed and the full three-suite rerun passed 26/26 with a 15-second per-test timeout. No primitive-child exception was thrown. This neither resolves QA-001 nor proves Wallet loading is fixed.
- **Next evidence:** Preserve the original error status. Reproduce only with an isolated fixture or a reviewed read-only setup that does not invoke refund recovery, capture the native component stack and preceding action, and leave QA-013 financial policy unapproved.

### QA-AUTO-001 disposable continuation — 2026-12-03

- **Wallet backend regression:** Five focused suites passed 72/72 in the disposable source copy with a 60-second per-test timeout, including complete traversal of 1,010 tied-timestamp rows. No Wallet source behavior changed. The earlier 5-second timeout/cursor failures did not recur.
- **Physical retest boundary:** The authorized Galaxy A32 reconnected and showed the disposable environment marker, but remained at Super Admin 02's required password-change gate. The password was not changed. Wallet Overview/Transactions and refund-repair before/after behavior were not exercised on the device.
- **Status:** QA-001 remains unresolved; this backend-only rerun does not diagnose the historical spinner or primitive-child exception. QA-013 remains unapproved.

### QA-013 — Current leave and refund behavior audit

- **Verified source behavior:** `convex/matchrooms.ts:isLeaveLocked` (around lines 1154–1159) blocks leaving for cancelled/expired rooms, once venue/zone confirmation exists, or once the computed 24-hour `lockAt` has elapsed. A full roster alone does not block leaving. `convex/matchrooms.ts:leave` (around lines 5191–5262) removes the leaver from players/UIDs, opens matching seats, recalculates live skill stats, synchronizes members, and for that user's linked intent releases funds only when `heldStatus === "held"`; it marks that intent released through `releaseBookingIntentHold(..., "left_before_lock")`. Captured intents are not refunded by this voluntary-leave path. Releasing the hold prevents the scheduled capture path from charging that intent.
- **Verified UI correction:** The confirmation text now says leaving is limited by venue approval and the 24-hour lock, held booking funds return to the MatchHai Wallet, and captured payments are not automatically refunded. The prior blanket “NO REFUND” claim was inaccurate for a held seat.
- **Policy boundary:** No wallet accounting, capture, refund, commission or cancellation entitlement was changed. Host cancellation/deletion, venue rejection/cancellation, expiry/no-show, completion, venue earnings and exception/dispute paths still require a complete trace before a definitive global policy statement. Existing tests cover leave lock conditions in `__tests__/unit/matchroomLifecycle.test.ts`; no direct mutation-level wallet/roster leave regression was found in the reviewed test set.

| Scenario | Current source evidence | Proposed policy | Decision |
|---|---|---|---|
| Voluntary leave before venue approval and before 24-hour lock; held booking intent | Permitted; player/seat removed and held funds released to wallet | Full eligible release/refund | Aligned for held funds; captured-fund case needs review |
| Voluntary leave after venue approval or at/after 24-hour lock | Rejected by leave lock | Restrict after lock | Aligned |
| Full room before lock; player leaves | Fullness does not itself block leave; roster seat opens; held funds release | Full eligible release/refund before lock | Aligned for held funds |
| Captured payment followed by voluntary leave | Leave path does not invoke captured-intent refund | Full eligible refund before lock (proposed) | Unverified reachability/entitlement; founder approval and lifecycle audit required |
| Venue/platform rejection or cancellation | Several lifecycle paths release held intents; captured-refund paths exist separately | Full eligible release/refund | Trigger-by-trigger audit pending |
| Expiry / no-show / completed match | Not consolidated or verified in this pass | Refund only for eligible expiry; no ordinary refund for no-show/completion | Policy decision pending; do not implement |
| Host leaves/cancels; venue earnings/commission; disputes | Not fully traced | As listed in proposal | Founder decision and source audit pending |

The proposal remains **not approved**. No policy change was inferred from this table.

### QA-003 — Discover action does not expose direct-join eligibility

- **Status:** Implemented in Discover presentation; automated checks passed; founder/runtime verification pending.
- **Root cause:** The join mutation already shared the approved `isAutoJoinEligible` rule and directly joins eligible non-walk-in players (paid rooms still use the existing booking intent/payment flow). `MatchroomCard` rendered the literal label “Request” for every available room, so its action copy did not reflect the server's join decision.
- **Change:** Discover now attaches a batched per-room presentation hint using the authenticated viewer profile, cached live lobby average and the same shared eligibility policy function. It does no per-card database reads. Known direct eligibility displays “Join”; ineligible or unknown eligibility displays “Request.” Walk-in behavior remains direct. The server mutation still rechecks identity, KYC, room state, capacity, schedule, skill, payment and conflicts before acting. Shared skill-profile extraction is now used by the join mutation and Discover hint.
- **Verification:** MatchroomCard and matchmaking eligibility suites passed, 16/16; TypeScript passed. Existing boundary coverage includes rating difference 10 inclusive, >10, tier adjacency, unknown tier and lobby-average tier boundary. The actual founder player/room record was not queried, so its current eligibility result and device behavior remain unverified.
- **Retest:** On an eligible free room verify Join joins immediately; on an eligible paid room verify Join leads to the existing payment confirmation; on out-of-range/unknown skill verify Request; verify Requested, Joined, Full, Locked, and owner states continue to win as appropriate. Retest rating 10/10.01 and tier boundaries with approved fixtures.

### QA-008 — Duplicate weekday punctuation and remaining locale clocks

- **Status:** Shared root correction implemented; formatter tests passed; application-wide audit and device retest remain open.
- **Root cause:** `formatVenueDate` reformatted the weekday/date with `Intl.DateTimeFormat`, then manually inserted a comma. Runtimes whose `en-GB` output already includes weekday punctuation produced `Sun,, 6 Dec`; the Node test runtime omitted that punctuation and concealed the bug.
- **Change:** The shared formatter now composes date labels from `formatToParts` values and inserts punctuation exactly once. Remaining inspected display consumers in Wallet, My Matchrooms, Super Admin zone/request details, Player/Zone profile, Zone Admin Insights, pricing and branch operating hours now use shared Asia/Karachi formatting. Storage and schedule calculations remain unchanged.
- **Verification:** `matchroomTime` and `SegmentedTabs` focused tests passed, 13/13; typecheck was running when this note was started. Formatter cases assert exact `Sun, 6 Dec`, `Wed, 2 Dec · 4:00 PM`, midnight/noon and date rollover. Some remaining `toLocale*` calls are explicit `en-US` share output, machine-time conversion, month heading, or debug screen; review schedule-affecting consumers separately.
- **Retest:** On phone, inspect evaluated-date strip, matchroom details/results, Zone Admin Insights/pricing/wallet, and Super Admin request/zone screens. Confirm weekdays have one comma, date/time uses Asia/Karachi, and all user-facing clock strings have uppercase AM/PM.

### Other Cycle 03 defects

QA-004 and QA-007 remain open/investigating pending source audit and verification. QA-008's shared punctuation root was corrected; the broad consumer audit and device retest remain open. QA-011 received a partial UI correction: the two actions now have icons and concise “Other times / Same venue” and “Other venues / Same time” labels; evaluated date counts say “suggested times,” avoiding a false inventory total. The explorer is still inline and lacks the requested explicit confirmation/bottom-sheet treatment; this defect remains open. QA-014 received a shared tab viewport fix: the border is fixed outside horizontal scroll content and the selected tab scrolls into view. Focused SegmentedTabs tests passed 3/3 and typecheck passed. Large vertical gaps and screen positioning remain unverified/open. Screenshots supplied in Cycle 03 were reviewed as visual references; no new device screenshots were generated. See the Cycle 03 execution tracker entry for accurate verification state.

## Founder QA Cycle 03 residual implementation (2026-11-30)

### QA-007 — Notification event-specific content

- **Root cause:** `convex/matchrooms.ts:maybeNotifyZoneAdminMatchroomFull` emits `zone.matchroom_full` when a zone-linked room fills. This is a genuine full-room / venue-confirmation event, not a `booking.request_submitted` event. Its old payload only included the room title and ID; Zone Admin UI then rendered a generic context action and had no authoritative game, venue, branch, or schedule fields to show. New venue requests are separately emitted as `booking.request_submitted` from `convex/bookings.ts` and `convex/matchroomBroadcast.ts`.
- **Change:** The full-room producer now includes available game, format, venue, branch, and scheduled date/time. The Zone Admin notification card renders event-specific information and “Review Matchroom”, avoids `--` placeholders and duplicate title lines, and keeps the event as `zone.matchroom_full`. The existing navigation opens the Matchrooms segment with its matchroom ID. Historical events have a safe title/body fallback and are not rewritten.
- **Verification:** Route contract coverage exists in `__tests__/unit/notificationRoutes.test.ts`; new versus historical notification card rendering and device navigation still require focused tests and Android retest.

### QA-004 — Booking Status and PDF receipt

- **Change:** Booking Status now consolidates booking/payment/venue data in a receipt-style card, uses intent `heldStatus` to distinguish reserved, captured, released, and refunded funds, and offers a PDF generated by Expo Print with the device share/save sheet. It relies on `bookings.getIntentById`'s existing owner/authorized-participant gate; receipt generation also checks the current user against the intent creator. The PDF includes only booking fields, safe intent/order references and no provider metadata. Expo SDK 54 compatible `expo-print` and `expo-sharing` dependencies were added.
- **Verification/limits:** Typecheck and focused booking-status/PDF tests are pending. Native file generation, share/save and Expo Go compatibility have not been exercised on a device. Payment method is shown as MatchHai Wallet because the booking hold is wallet-funded; an Easypaisa order reference is only an upstream checkout reference.

### QA-011 — Availability exploration overlay

- **Change:** Same-venue times and same-time venues now open supported modal overlays. Date and time options are staged, and only a suggestion still present in the bounded query result can be confirmed. Alternative venues are staged and must be explicitly confirmed; unavailable venues remain visible but disabled. The UI labels the checked date window as evaluated and explicitly calls other dates unchecked, displays category, duration and available pricing detail, and leaves server-side booking validation in place.
- **Verification/limits:** Typecheck and focused selection tests are pending. The bounded backend query currently returns only its configured evaluated date/time set; no claim of additional inventory is made. Device retest remains pending.

### QA-014 — List content positioning

- **Change:** Shared Wallet, Notifications, Bookings/Matchrooms, Resources and Zone Wallet list content containers now explicitly grow to the viewport and align children at the top with stretch alignment. This reinforces natural top flow and places empty states in the content region; no per-screen offsets or negative margins were added. The earlier segmented-tab border/selected-tab fix remains.
- **Verification/limits:** Automated style/source checks and Android layout review are pending. The screenshots cannot prove the previous runtime positioning root from source alone, so this is a shared layout correction that still requires device verification, not a visually accepted root-cause claim.

### QA-001 and QA-015 — Wallet state inspection

Wallet Overview, Transactions and `NativePaymentPanel` were re-inspected across loading, empty, populated, selected simulation, action/error, filters and pagination branches. No unwrapped primitive JSX child was identified in the reviewed Wallet render paths; the history empty state is not treated as the redbox cause. Actual native reproduction remains unavailable. If the error recurs, capture the full expanded component stack and the exact preceding action while testing Overview, empty/populated Transactions, filters, simulation history, and top-up review/return. The panel's error boundary handles panel failures without suppressing React Native warnings.

### QA-008 — Remaining visible date/time consumers

The shared venue formatter is now used for remaining inspected Zone Wallet payout eligibility, Zone Admin booking timestamps, Player/Super Admin report timestamps, and Player creation minimum-notice copy. Explicit `en-US` share-content date rendering, month-name headings, numeric amounts, durations and debug-only clocks remain locale formatted by design. A full device sweep of every peripheral date consumer remains pending.

### QA-013 — Current source audit matrix (not a policy change)

| Scenario / trigger | Current source behavior | Wallet / roster / resources / venue share | Coverage and open point | Proposed comparison (unapproved) |
|---|---|---|---|
| Pending join-request cancellation (`cancelUserPendingMatchroomRequests`) | Expires the actor's pending join-request notifications; it does not cancel a booking intent or join request document through this function. | No hold or roster mutation here. | No focused mutation test found; distinguish request notification from booking-intent cancellation. | Proposed cancellation-before-lock release/refund applies only if an actual booking is cancelled; notification expiry alone has no financial effect. |
| Voluntary player/captain departure (`isLeaveLocked`, `leave`) | Allowed until venue/zone confirmation or 24-hour lock; full roster alone does not block. Removes player, opens matching seat and syncs membership. Captain assignment is not transferred by this path. | Linked held intent released to wallet; captured intent is not refunded by leave. Allocated resource release semantics for the departing player's seat were not fully traced. | `matchroomLifecycle` covers lock rules; no mutation-level leave/hold/roster test found. Confirm captain continuity behavior. | Proposed policy: allow release/refund of eligible booking funds before lock; restrict departure after lock. Captain succession and seat resource behavior need decision/verification. |
| Host deletion (`remove` → `performAdminCancel`) | Host may delete only before zone approval and below game-specific player threshold; otherwise delete rejects. Cancellation path marks room terminal and releases allocated resources. | Releases held booking intents, refunds captured intents and qualifying direct room-create payment; releases team-challenge holds. | No end-to-end wallet/resource test found. | Proposed policy calls for full eligible release/refund on voluntary cancellation before lock; current host eligibility threshold and post-lock restrictions need approval. |
| Zone rejects standard venue request (`rejectBookingRequest`) | Request is cancelled and the internal return-payments helper is called when a matchroom ID exists. The helper does not itself patch matchroom status. | Attempts direct-create refund, held-intent release, captured-intent refund and challenge release; per-stage errors are returned. Resource outcome is not conclusively traced from the rejection path. | No scenario-level financial integration test found. Room/request lifecycle consistency needs review. | Proposed policy: full release/refund for venue rejection. Current helper appears aligned for payment legs but room status/resource effects need verification. |
| Zone rejects broadcast venue offer | Closes that fanout request/offer; when all offers fail, `finalizeBroadcastFailure` expires/fails the search and releases held broadcast resources. | The inspected finalizer does not invoke booking-intent release/refund helpers. | Whether another path returns matchroom funds for broadcast failure remains unresolved; do not claim full refund. | Proposed policy: full release/refund on venue rejection. Current financial path is unverified and may not meet it. |
| Platform/admin cancellation (`performAdminCancel`) | Cancels and locks room; releases allocated resources and expires requests/notifications. | Releases held intents, refunds captured intents and qualifying direct-create payments, and releases team-challenge holds. No commission reversal is visible in the reviewed helper. | Admin authorization is enforced by callers; no end-to-end settlement test found. | Proposed policy: full eligible release/refund for platform cancellation. Commission reversal/venue earnings treatment remains unspecified. |
| Invalid-lifecycle expiry (`expireMatchroomForInvalidLifecycle`) | Expires room, releases allocated resources, expires intents/notifications. | Releases held intents, refunds captured intents, releases team-challenge holds. | Applies to invalid roster/lifecycle paths, not a general no-show entitlement. Lifecycle tests do not establish every financial outcome. | Proposed policy: full eligible release/refund for an expired booking; exact scope of this invalid-lifecycle expiry is narrower and needs comparison with booking expiry. |
| Captured before venue approval/lock | `startMatch` and completion paths capture held booking intents. Voluntary leave is locked by venue approval or 24-hour lock, but completion/start chronology and exceptional capture timing require record-specific audit. | Captured money is refunded only on explicit cancellation/expiry helper paths inspected above, not voluntary leave. | Reachability before venue approval/lock not established from static code alone. | Proposed policy allows eligible cancellation refunds before lock; capture reachability and refund handling in that interval must be established before implementation. |
| No-show | No dedicated no-show mutation/state was found in the searched matchroom lifecycle implementation. | No no-show-specific refund or commission rule established. | Product policy and implementation path unknown. | Proposed policy: no ordinary refund after a completed match/no-show; no-show classification and exceptional review remain undefined. |
| Completed match (`completeMatchroomForResultVerification`) | Requires completion validation; releases allocated resources and captures held booking intents. Venue payout is separately gated by result verification/settlement code. | Team challenge funds are captured. Venue payout calculation splits gross by configured payout rate/platform share; payout creation is idempotent. | No no-show test or full payout/commission lifecycle test reviewed. A completed match does not itself imply final payout in the completion function. | Proposed policy: no ordinary refund after completion; current result-verification and payout gates remain separate, with commission policy unapproved. |
| Exceptional dispute | Result-verification/admin-review paths exist, but no general financial dispute refund path was established in this audit. | Do not infer refund, retained funds, venue earnings or commission treatment. | Authorized dispute process and test coverage require founder/product decision. | Proposed policy routes disputes to authorized review; authority, evidence, ledger action and venue/commission outcome need approval. |

The proposed cancellation policy remains **not approved**. No wallet ledger, cancellation entitlement, lock rule, or commission behavior was changed in this residual pass. Existing payment-migration acceptance requirements remain authoritative and were not edited.

## Core defect resolution continuation — 2026-12-03

The implementation status and focused evidence for PRIV-001-A through PRIV-001-E are recorded in the latest execution tracker entry and the corresponding local commits. Physical-device acceptance remains pending. QA-001 remains unresolved: the current source trace identifies the Wallet spinner dependencies but does not establish the historical cause, and the historical native text exception remains unreproduced. ENV-003's seven-account profile, auth-link, credential-hash, role, KYC/fixture, venue-ownership and password-gate matrix is recorded in the tracker; no fresh session was created because persistent listeners were stopped. The separate disposable credential set is not equivalent. QA-013 policy remains unapproved. The 212 canonical payment-migration criteria remain unchanged. DOC-001 reconciliation remains partial because QA-001, QA-013 policy approval and physical acceptance are open.

Reviewed against the six founder screenshots and current source on 2026-11-29. The screenshots remain the evidence references (screenshots 1–6, in the order supplied). A code correction is not founder acceptance; each item below retains its device retest state. No provider, production, or cloud operation was used.

## Manual testing cycle 02 — QA-007 to QA-011 (2026-11-29)

Cycle 02 started at `608a394e61942e50b4e886c4ab794652dbef955b`. The working tree already contained unrelated payment, Expo/runtime and package edits; those were preserved. This pass implemented QA-007 notification content/navigation refinements and QA-010 partial-response messaging. QA-008, QA-009 and QA-011 remain open for implementation; all five require founder device retest. No acceptance is inferred.

| ID | Severity | Screenshot | Status |
|---|---|---|---|
| QA-007 | P0 | 1–2 | Implemented in part: booking request card and request-specific context; retest pending |
| QA-008 | P1 | 3–4 | Open: application-wide 12-hour formatting audit not completed |
| QA-009 | P1 | 4 | Open: counter-offer card redesign not completed |
| QA-010 | P0 | 3–5 | Implemented: pending individual acceptance no longer claims approval; retest pending |
| QA-011 | P1 | 6 | Open: availability experience refinement not completed; QA-002 behavior preserved |

### QA-007 — Zone Admin booking request notification

- **Observed / root cause:** Actual `booking.request_submitted` notices already had a request ID and a Requests route, but the card displayed generic producer copy and “Open Context.” The screenshot's “Matchroom is ready” is emitted separately by `maybeNotifyZoneAdminMatchroomFull` for a full matchroom; it is not the booking-request event and remains correctly named.
- **Implementation:** `convex/bookings.ts` adds available request date, time, format and duration to the canonical event metadata. `app/zone/modules/notifications.tsx` identifies booking-request event types, uses a structured “New Booking Request” card, shows available title/game/format/venue/date/time without placeholders, labels the primary action “Review Request,” and retains “Mark Seen.” Existing request IDs route to Requests and focus the exact request; full-matchroom events continue to route to Matchrooms.
- **Verification/limits:** TypeScript check passed after the implementation. Request metadata is sourced from the authoritative request and zone; branch-specific label and end time are not available in this event, so they are not fabricated. Current request state is not dynamically re-resolved for historic notifications. Zone ownership remains enforced by the existing booking queue query. Device retest pending.
- **Retest:** As Zone Admin, create a direct booking request and confirm New Booking Request, real match/date/time, Review Request and Mark Seen. Tap Review Request and verify Requests opens with that exact request focused. Separately verify a full matchroom notice still says “Matchroom is ready” and opens its matchroom context.

### QA-008 — 12-hour time presentation

- **Observed / expected:** Screenshots 3–4 contain 24-hour times; all customer/admin clock times should use uppercase AM/PM and venue-local Pakistan time.
- **Root cause/status:** Shared and screen-local formatters exist across the app; a comprehensive formatter audit and correction was not completed in this pass. No global formatter was introduced.
- **Verification/retest:** No automated coverage or founder retest performed for QA-008. Pending.

### QA-009 — Counter-offer notification card

- **Observed / expected:** Screenshot 4 shows a long, crowded card with poorly wrapped proposed time and oversized action. Compact structured match, original/proposed schedule, deadline and responsive actions are expected.
- **Root cause/status:** `app-shared/(player)/components/InboxNotificationCard.tsx` owns the current card, but its redesign was not completed. Existing option selection and response actions remain unchanged.
- **Verification/retest:** No focused visual test or device retest performed. Pending.

### QA-010 — Counter-offer aggregate acceptance messaging

- **Observed / root cause:** `convex/zoneAdminBooking.ts:respondToCounterOffer` already records each invited recipient's response and only commits an accepted schedule after the required responses agree. The frontend in `app-shared/(player)/hooks/useInboxActions.ts` treated any accepted tap as aggregate acceptance and always showed “Time Accepted.”
- **Implementation:** The server response now includes accepted/required counts in pending and final outcomes. The client handles `pending` separately, records the individual notification response, and shows “Response recorded” with the required-captain progress rather than the completed schedule dialog. Final accepted outcomes continue to use the existing aggregate/locked messaging. No booking, allocation, hold, capture or refund rules changed.
- **Verification/limits:** TypeScript check passed. No focused Convex behavior test was added or run in this pass. When all recipients accept different options, the existing backend leaves the offer pending and returns its mismatch message; the founder must decide how that conflict should be resolved before the UI can prescribe a next action. Physical device retest pending.
- **Retest:** Use a two-captain counter-offer. Accept from the first captain and verify “Response recorded” plus progress, with no “venue can proceed” claim. Accept the same option from the second and verify only the aggregate outcome claims approval. Also test rejection, expiry, single-recipient flow and different options; report the latter for policy decision.

### QA-011 — Create Matchroom availability experience

- **Observed / expected:** Screenshot 6 shows a text-heavy form despite QA-002's useful search actions. The founder requested progressive disclosure and a compact availability section while retaining venue/time ordering, suggestions, pricing and server validation.
- **Root cause/status:** The existing screen in `app/matchrooms/create/index.tsx` has the dense explanatory/actions layout. No visual restructuring was completed in this pass; QA-002's bounded availability behavior remains intact.
- **Verification/retest:** No UI test or device retest performed. Pending.

| ID | Severity | Screenshot | Status |
|---|---|---|---|
| QA-001 | High | 1 (Wallet console overlay) | Open: exact runtime source not reproduced |
| QA-002 | High | 2–3 (matchroom creation/resource rejection) | Implemented for exploratory retest; formal device retest pending |
| QA-003 | Medium | 4 (join request) | Approved policy implemented; automated boundaries added; device retest pending |
| QA-004 | Medium | 5 (Booking Status) | Presentation changes implemented; device/text-scale retest pending |
| QA-005 | High | 6 (Zone Admin verification lock) | Local-only fixture action applied to both Zone Admin fixtures; founder device retest pending |
| QA-006 | Medium | 2–6 (serif body/labels) | Shared semantic font tokens corrected; device retest pending |

## QA-001 — Wallet text rendering runtime error

- **Observed / expected:** Screenshot 1 shows “Text strings must be rendered within a `<Text>` component.” The founder expected Wallet to render without a React Native runtime error.
- **Root cause:** Not conclusively identified. The screenshot stack points at the root console-error handler, not the offending child. Wallet, `NativePaymentPanel`, `ChallengeRefundRecovery`, `AppPrimitives`, modal primitives, `AppHeader`, and `SegmentedTabs` were inspected. Static inspection found no unwrapped Wallet text node. The Wallet’s optional user-ID render guards were made explicit ternaries so an empty-string ID cannot itself become a native text child. This is a defensive correction, not proof that it caused screenshot 1.
- **Implementation/files:** `app/(player)/wallet.tsx`; focused render coverage in `__tests__/ui/WalletCompleteHistory.test.tsx` and `__tests__/ui/NativePaymentPanel.test.tsx`.
- **Verification:** Static JSX-child inspection; Wallet/payment UI suites passed (22 tests). These verify render paths but did not reproduce the original console error or establish that the guard fixed it. Physical reproduction is required to identify any remaining source.
- **Retest:** Open Wallet Overview, Transactions (empty and non-empty), Filters, and Payment Simulation on the phone. Confirm no redbox/LogBox text error. If it recurs, capture the expanded component stack and route/action immediately preceding it.

## QA-002 — Availability-first matchroom selection

- **Observed / expected:** Screenshot 2 shows zero of one required resources only after completing time and venue choices. Screenshot 3 shows a PS5 option without an availability state. The founder expects either selection order, clear disabled unavailable resources, and directly selectable nearby times or alternative venues.
- **Existing behavior/root:** `convex/matchrooms.ts:checkRateOptionsAvailability` already checks the selected active venue, selected branch operating hours, continuous duration, required option context and inventory availability. `useMatchroomCreatePricing` subscribes only after date, time, venue, and priced resource options exist. The authoritative final booking checks remain server-side. The flow currently reveals a conflict late; the list of active venues is not availability-filtered.
- **Implementation/files:** `app/matchrooms/create/index.tsx` adds time-first/venue-first ordering using the same venue picker and query, disables unavailable rate options, shows the server explanation, and renders directly selectable available nearby times. `convex/matchrooms.ts:suggestNearbyRateTimes` retains its bounded nearby-time lookup. New on-demand `findAlternativeRateLocations` searches only the already displayed candidate venue IDs, validates same-city active game-compatible venues, and checks at most 12 branch/category combinations. New `findAvailableRateSlots` checks five dates and at most five nearby times per date. Both reuse existing operating-hours and indexed inventory checks, and validate duration between 15 minutes and 12 hours. Selecting a suggestion updates the ordinary form fields and reuses the existing scoped availability and authoritative booking checks. Results are suggestions; booking creation remains authoritative.
- **Fixture verification:** Read-only inspection confirmed Johar Esports Lounge Main Branch has one PS5 resource; its FC26 room is locked for 120 minutes starting 2026-12-02 16:00 PKT, with a confirmed booking intent holding PKR 602. A matching open 120-minute console/PS5 request exists at that time. This confirms the one-resource collision and that `0 of 1` is the correct availability result.
- **Retest state:** Code and focused backend coverage are implemented. Founder exploratory/device retest remains pending; no acceptance is inferred from screenshots of the earlier build.
- **Retest:** Repeat Player 01's PS5 4–6 PM reservation and Player 02's overlapping attempt; confirm the option is disabled with `0 of 1` and final creation is rejected. Exercise both on-demand actions; verify a same-time alternative venue and a later slot can be selected, with date/time/game/series/format preserved and price/availability recalculated. Then verify a genuinely free branch/category succeeds.

## QA-003 — Rating and skill joining rule

- **Observed / expected:** Screenshot 4 shows a Casual rating-45 player requesting to join a lobby average of 35, with captain approval. Founder approved the policy: tier distance at most one adjacent tier AND rating distance at most 10 inclusive for automatic joining; otherwise use existing captain/host approval.
- **Existing behavior/root:** The join mutation previously routed the request through captain approval regardless of both values; the wider rating threshold only controlled whether one or all available captains needed to approve. Lobby comparison uses the live lobby average, not host-only rating. The visible request flow does not expose a per-room “approval required” setting; no override was found in this path. Existing preconditions for identity, KYC, room state, capacity, slot, conflicts, ownership, and payment remain before or inside the join path.
- **Implementation/files:** `convex/matchmakingEligibility.ts`, `convex/matchrooms.ts`, `__tests__/unit/matchmakingEligibility.test.ts`. Eligible paid join creates/reuses the existing seat booking intent and waits for the payment lifecycle before roster update; free eligible join keeps the existing capacity/conflict checks and roster/chat update. Ineligible players keep the existing captain request path.
- **Boundary evidence:** Matchmaking unit suite passed (3 tests) covering rating difference 10 (accept), 10.01 (reject), one adjacent tier, two tiers apart, unknown tier, and live-average tier boundary. Critical matchroom journey and seat/approval Convex regression suites passed (40 tests).
- **Retest:** Join an average-35 lobby with Casual/45 (direct eligible path; a paid room still requires payment), then test difference 10.01 and a two-tier gap (captain approval). Confirm all existing account and slot protections.

## QA-004 — Booking Status presentation

- **Observed / expected:** Screenshot 5 shows Venue Pending and countdown visually separated, cramped timeline labels, and long right-aligned settlement descriptions. Expected a centered status/countdown group, readable timeline and stacked settlement details while preserving the existing lifecycle and Return to Lobby action.
- **Root cause:** Presentation styles used a split status layout and right-aligned label/value rows that wrap poorly on a narrow phone; some labels inherited the inconsistent body font token.
- **Implementation/files:** `app/matchrooms/book/status/[intentId].tsx`, `app-shared/matchrooms/book/status/status.styles.ts`. Status and timer are grouped/centered; timeline labels get bounded width and line-height; settlement labels and descriptions stack, wrap, and use medium/regular semantic typography. Financial copy and lifecycle conditions were not changed.
- **Verification:** Source/style review only. Narrow-device, accessibility text-scale and lifecycle screenshot checks remain pending.
- **Retest:** Open a Venue Pending reservation on the narrow Android phone, increase system font size, verify all timeline and payment details wrap without clipping, then use Return to Lobby.

## QA-005 — Zone Admin synthetic KYC readiness

- **Observed / expected:** Screenshot 6 shows identity verification lock and Didit-not-configured error for a local Zone Admin. Expected both seeded Zone Admin accounts to use their local workflows without real Didit or a global bypass, while keeping an unverified player case.
- **Root cause:** Local seed preparation marked Player 01/02 but did not prepare the two Zone Admin fixture records. The local Didit service is intentionally unconfigured.
- **Implementation/files:** `convex/schema.ts`, `convex/founderLocalQaSeed.ts`, `src/hooks/useEffectiveKycStatus.ts`, `src/hooks/useDiditKyc.ts`, `app/zone/(tabs)/profile.tsx`. Key-guarded local actions mark named existing Player 01/02 and Zone Admin 01/02 accounts with `synthetic_local_qa`, after checking verified player state/no identity records or verified zone role/linked auth/active owned venue. Player wallet balances are only read and returned; the KYC marker action changes no wallet field. The Zone Admin profile notice says Didit was not contacted and this is not real verification. Local KYC start returns a friendly unavailable result without a provider call.
- **Verification/state:** The two marker actions ran on the existing anonymous local deployment. Read-only follow-up confirmed Player 01/02 and Zone Admin 01/02 carry `synthetic_local_qa` and have zero Didit identity rows. Player balances remain PKR 19,398 and PKR 9,398. Super Admin 01/02 have correct roles and no KYC status or identity rows. A separate seventh unverified player, Player 03, was provisioned through a guarded local-only fixture action: linked auth, `not_started`, `isVerified:false`, no synthetic marker, wallet balance zero, and no Didit row. Its temporary password is stored only in the ACL-restricted private handover file. Do not treat synthetic Admin/Player markers as real KYC verification.
- **Retest:** Sign in separately as Zone Admin 01 and 02; verify dashboard and authorized venue workflows open, synthetic notice is visible, and no Didit request is made. Sign in as Player 01/02 and verify their local role flows. The unverified-player restriction remains untested until a wallet-preserving, separate player fixture is available.

## QA-006 — Shared typography

- **Observed / expected:** Screenshots 2–6 show body and section copy rendered in serif while interface headings/actions are sans-serif. Expected the shared Matchhai sans system across semantic body/subheading roles.
- **Root cause:** Root font loading registered Montserrat, Inter, Lora, and Martel, while `FONTS.subheading` and `FONTS.body` selected the serif Lora/Martel faces. This was a shared token mapping issue rather than missing Expo font registration.
- **Implementation/files:** `src/theme.ts` maps semantic subheading to Montserrat Medium and body to Inter Regular. Existing Lora/Martel registrations remain available for explicitly intentional display text; no new font or production config change.
- **Verification:** Source mapping checked; runtime phone rendering and fallback verification pending.
- **Retest:** Review the same screens on Expo Go after reload. Verify labels/body are sans-serif, deliberate display serif remains intentional, and larger accessibility text wraps.

## Cycle 02 residual implementation update (2026-11-29)

The residual code now addresses QA-007 state-aware exact-record routing and scrollable tabs, QA-008 shared Asia/Karachi date/time presentation in inspected booking and administrative screens, QA-009 structured selectable counter-offer schedules, and QA-011 a compact evaluated-date/time explorer. QA-010 aggregate acceptance behavior remains authoritative and distinct from an individual response. All five defects remain pending founder device retest; this is an implementation update, not founder acceptance.

| ID | Current state | Limits / retest |
|---|---|---|
| QA-007 | Current authorized booking state determines Requests, Pending, Matchrooms, or History destination; unavailable records show controlled context; exact IDs are forwarded and history can focus the record. Tabs scroll horizontally. | Android device retest remains. |
| QA-008 | Shared venue timezone helpers cover inspected matchroom, booking, inbox/chat, Zone Admin and Super Admin screens. | Focused tests cover midnight/noon, AM/PM, ranges, date rollover. Some remaining peripheral local formatters require continued audit. |
| QA-009 | Card presents context, original/proposed schedules, selectable options, deadline and one accept action; reject semantics remain. | Narrow-screen/accessibility and device retest remain. |
| QA-010 | Individual response messaging and backend aggregate decision are preserved; mismatched captain choices remain pending under existing backend semantics. | Focused client regressions run; full multi-captain backend/device scenarios remain. |
| QA-011 | Visual ordering controls, evaluated date chips, 12-hour slot chips and compact status card use existing bounded availability and server final checks. | No live booking/device test; additional exploration beyond current evaluated window remains limited. |

No payment acceptance requirement or status changed. Metro, Convex and auth TCP probes returned true on ports 8081, 3210 and 3211; listening-port checks do not establish app compatibility or sign-in.

## Founder QA Cycle 04 — implementation update (2026-12-01)

Baseline verified before edits: branch `feature/payfast-gateway-migration`, HEAD `17568ef046fb7a6ae857317b65ba6327c340fb8f`. The branch was 62 commits ahead of origin. The pre-existing modified/untracked auth, payment, Expo/runtime, dependency, analytics, and documentation paths were recorded and left intact.

### QA-016 — Availability warning after successful creation (P0)

- **Root cause:** The synthetic room shown by the founder is also present in the live availability view after creation. Its own successful booking/resource state can make the same slot unavailable while the success alert is displayed over the still-mounted creation form. The authoritative server-side check is still required before create; the post-create form warning is obsolete for that completed attempt.
- **Integrity evidence:** Local Convex record trace matched the receipt screenshot. Booking intent suffix `7fsm` is `confirmed`, `paymentStatus=paid`, `heldStatus=held`, amount PKR 301. Exactly one wallet `hold` transaction (suffix `62vg`) exists for that intent and no linked payment transaction was found. Booking request suffix `jta` is `accepted` and points to the same matchroom suffix `cbk`; one PS5 resource suffix `3kwf` is booked to that request and same room. No duplicate room, wallet hold, or resource allocation was found. This is a reserved wallet amount, not a captured payment.
- **Change:** The submit flow exposes the completed room ID only after successful mutation completion. The creation form stops showing stale availability/configuration warnings for that completed attempt. Pre-booking validation and server concurrency checks are unchanged; failed/conflicting attempts still surface their errors. The success action still routes to the returned matchroom ID.
- **Status:** Code implemented; focused automated checks and device verification pending. No second booking/debit was created during inspection.

### QA-017 — Zone Admin request linkage (P0)

- **Finding:** The screenshot's synthetic request and matchroom have a real exact relationship: request suffix `jta` contains matchroom suffix `cbk`; zone resource allocation points to both. Queue normalization carries the booking request's own ID as `item.id`/`requestId`. `booking.request_submitted` requests and `zone.matchroom_full` room events remain distinct. The room event carries a room ID and may legitimately have no linked request.
- **Root cause:** A stale matchroom deep-link context could continue resolving/showing its “no request linked” notice after an administrator switched to Requests or selected a request card. The card also exposed a redundant upper Accept shortcut in addition to the exact-record action row.
- **Change:** Manual segment/request selection dismisses the stale room-link lookup context; request matching compares normalized string IDs. The Requests card now selects its own queue record and leaves Accept/Alternative/Reject to the dedicated action row. No request IDs are fabricated and no requests are duplicated. Authorization and action mutations remain server checked.
- **Status:** Code implemented; exact-record, stale-context, historical-event and device verification pending.

### QA-018 — Missing report reason/description (P1)

- **Finding:** The matching local report stores `reason="Impersonation"` and has no `description`. Player report UI, create mutation, schema and Super Admin `getById` already accept/persist/return an optional description. Evidence indicates this report was submitted without additional text; it was not dropped by the admin query. Historical records remain unchanged.
- **Change:** Report Detail always presents an “Original report description” section and explicitly identifies reports with no additional description. This stays separate from moderation action reasons, warning text, review notes and internal notes.
- **Status:** Code implemented; creation/retrieval and device checks pending.

### QA-019 — Super Admin Report Detail (P1)

- **Change:** Moderation actions are now behind a compact selector; only the chosen action's form is shown. Report overview, original description, target context and moderation timeline remain grouped separately. Existing warn, temporary/permanent suspension, internal note, reviewed, resolve and reopen behavior retains its current authorization, reason, confirmation and audit paths. Destructive styling is limited to destructive actions.
- **Status:** Code implemented; authorization/action regression and device checks pending.

### QA-020 — Moderation keyboard handling (P1)

- **Finding/change:** The screen used a non-scrolling `Screen` around its own nested `ScrollView`, so `Screen`'s focused-input visibility logic was disabled. The page now uses the shared keyboard-aware scrolling `Screen` as its single scroll container, with handled keyboard taps and drag dismissal. Android's existing `softwareKeyboardLayoutMode: resize` remains unchanged.
- **Status:** Code implemented; Android device keyboard acceptance pending.

### QA-006 — Typography regression (P1)

- **Root cause:** Report detail and the shared report timeline/input used the decorative Martel serif family for body copy.
- **Change:** The affected report screen, moderation inputs, and timeline body copy now use the loaded Inter Regular mapping; existing Montserrat heading and subheading mappings remain.
- **Status:** Code implemented; font-load/text-scale and device checks pending.

### QA-011 — Availability modal refinement (P2)

- **Change:** The two overlay footers now separate actions by 12 dp and render Cancel as a ghost action. The same-venue header uses the visible category label, selected session shows start and end time, and date guidance says checked dates contain suggestions while other dates remain unchecked. The existing bounded results, staged selection and server revalidation remain.
- **Status:** Code implemented; responsive/device checks pending.

### QA-004 — Professional PDF receipt (P1)

- **Root cause:** Booking Status queried only the intent and rendered `Venue not provided`; the intent query did not join its authorized matchroom, venue and branch display details. The matching local room does have a zone and branch.
- **Change:** The owner/authorized-participant intent query now adds display-only matchroom, venue, branch, schedule, duration, seat-count and test-document context. Receipt HTML now uses the real MatchHai logo, dark/blue header, state-specific title, issue date, prominent amount/status, booking details, itemized summary, total, disclosure, and brand footer. Reservations remain clearly distinguished from captured payments; released/refunded states have distinct document titles and disclosures. Filenames identify document state and stable intent reference. Existing Expo Print/Sharing flow and owner guard remain.
- **Sample/limits:** The HTML builder supports explicit synthetic-test labeling. A locally rendered PDF sample and actual Expo Go share/save layout check are pending. No handset acceptance is claimed.

QA-001 remains open pending founder Wallet retest. QA-013 policy remains unapproved and unchanged. The 212 canonical payment-migration acceptance requirements remain authoritative and unchanged. Code implementation, automated verification, device verification and founder acceptance remain separate states.

### Cycle 04 final refinements (2026-12-01)

This update supersedes the earlier Cycle 04 pending test notes where it reports newer automated evidence. It does not close founder/device acceptance.

| Defect | Implementation and current evidence | Automated verification | Physical acceptance |
|---|---|---|---|
| QA-004 | Receipt now uses the cropped actual Matchhai logo, approved header/footer wording, embedded Montserrat and Inter fonts with sans-serif fallback, two-decimal PKR display, separate game/format/resource and venue/branch/status rows, state-specific amount/total labels, itemized summary, HTML/PDF title, stable descriptive filename, and an access section. QR payload is shared with the Lobby Details helper and only emitted for an authorized, nonterminal viewer projection with an available authoritative match code. Closed rooms retain a historical reference and no active QR/code. Four synthetic state PDFs are included; active samples have distinct synthetic room IDs/codes and terminal samples show unavailable historical access. | Receipt unit tests: 5 passed. Local independent QR decoder read the reservation and captured samples as their exact `matchhai://matchrooms/SYNTHETIC-C04-ROOM-01/02` payloads. Four desktop-rendered PDFs are one A4 page each; visual review found no clipping. | Pending Expo Print save/share and second-phone/printed QR scan. Expo Go custom URI limitation is recorded in the guide. |
| QA-006 | Shared report detail, timeline, and input body styles use Inter; headings use Montserrat. Receipt web fonts are embedded from the bundled font assets. | Typecheck passed; receipt/UI content tests passed. | Font rendering, fallback and accessibility text scaling on phone remain pending. |
| QA-011 | Availability explorer improvements and action spacing remain implemented. | Receipt and other focused tests passed; no new explorer-specific test added in this refinement pass. | Narrow-screen/safe-area acceptance remains pending. |
| QA-016 | **Confirmed root cause is a stale/reactive availability warning after success.** The active create form remains mounted while its own completed room/resource state updates the availability subscription; that query then correctly reports no remaining capacity for the consumed slot. This is distinct from a failed resource allocation: the authoritative create completed and the read-only trace shows one held PKR 301 wallet transaction, one accepted request linked to the matchroom, and one booked PS5 resource. No duplicate allocation or second hold was present. Server checks remain authoritative for a genuinely competing request. | New isolated test runs two concurrent identical create submissions and confirms one matchroom and one wallet debit. Existing resource capacity and create idempotency tests remain in the suite. | Repeat using an isolated fixture and inspect a distinct competing request; shared QA booking remains untouched. |
| QA-017 | Exact request/room linking and safe admin queue context remain implemented; request card actions remain Alternative, Accept and Reject with server authorization. | Prior request action/expiry tests passed; no new card-device flow test added in this refinement pass. | Retest exact request linkage, all supported actions and role denial on device. |
| QA-018 | Original report description is persisted and shown separately from moderation reasons/notes. Reporter-facing detail/list queries now strip internal moderation notes and reviewer-only text; Super Admin detail remains authorized. Historical absent description keeps its empty state. | Isolated Convex tests cover submission, persistence, reporter and Super Admin retrieval, missing descriptions, role denial, internal note privacy, and a Super Admin UI rendering test. | Founder/device report submission and detail review remain pending. |
| QA-019 | Existing actions and policy are unchanged. | Isolated fixtures cover Warn User, 7-day/permanent suspension, internal note, Mark Reviewed and Resolve, required-text validation, authorization denials and audit effects. UI test verifies empty suspension reason blocks and destructive suspension requires confirmation. | Device confirmation and moderation notification/audit review remain pending. |
| QA-020 | Report detail uses one keyboard-aware scroll surface with drag dismissal. | Typecheck passed; no handset keyboard behavior is inferred. | Android multiline keyboard/layout acceptance remains pending. |

### QA-004 QR boundaries and sample evidence

- Production receipt QR uses the existing lobby URL `matchhai://matchrooms/<authoritative-matchroom-id>`; no network QR service or credentials are embedded. The same payload helper feeds Lobby Details and receipt generation. Match code comes from the existing viewer-scoped `matchrooms.getById` projection; code stays unavailable to outsiders and terminal rooms.
- A QR opens the existing app route only. Normal sign-in, membership, role, privacy and booking checks still decide access; scanning does not authorize joining, check-in or financial/admin actions.
- In Expo Go, `matchhai://` may not be registered to the Expo Go host app. For development navigation use Expo Go's `exp://<host>:8081/--/matchrooms/<id>` route. That development URL is deliberately never embedded in a receipt. The custom `matchhai` scheme is configured for installed app builds; physical scan/navigation remains unaccepted until tested on a handset.
- Samples and their local generator are under `docs/payments/samples/` and `scripts/generateSyntheticBookingReceipts.mjs`. `SYNTHETIC-C04-*` matchroom IDs and codes are test-only and must never be used for a real booking.

QA-001 remains open; QA-013's cancellation/refund policy remains unapproved. All 212 canonical payment-migration acceptance requirements are preserved.

## PRIV-001 — Player blocking and report separation (2026-12-02)

**Confirmed cause (QA-021 / QA-022):** `convex/reports.ts` `insertReport()` called `ensureUserBlock()` whenever a report targeted another player. The shared helper in `convex/userBlockPolicy.ts` enforces reciprocal co-participation restrictions, so reporting Player 02 silently created a personal block and made Player 01's matchroom reject Player 02. Report submission itself did not store a block reference elsewhere. The offending call is removed; existing reports and moderation records are unchanged.

**Changes:** Explicit block/unblock mutations now derive the acting account from Convex auth; outgoing blocked-player reads are private and bounded to 200 entries. New blocks are marked `source: "user_action"`; legacy rows without a source remain unknown. Reciprocal block filtering is applied in Discover players, host-owned Discover rooms, direct public-profile lookup, social friend requests, direct chat and matchroom admission. The room check includes the host even when the host is not in the player roster. Existing join requests, accepted seat invitations and final paid-seat fulfillment recheck the rule before a roster mutation/financial hold. No participant eviction, cancellation, refund or payment policy was added.

Expected join rejection uses `BLOCKED_MATCHROOM_PARTICIPANT` and the controlled toast “Unable to join matchroom” / “You cannot join this matchroom because of a blocked user in this matchroom.” The profile action confirms before blocking; Profile menu includes Blocked Players with bounded loading, empty, retry and unblock states.

**Legacy QA records:** Existing `userBlocks` rows predate the provenance field, and the deployed/local QA data was not queried in this source-only pass. A report row alone does not prove that a matching block row was auto-generated, because the same pair may also have explicitly blocked one another. No records were deleted or migrated. If the affected QA player still cannot join after the code update, sign in as the account that reported the other player, open **My Profile → Blocked Players**, verify the exact player and any existing booking obligations with the founder, then choose **Unblock** only if the block was not intended. Repeat from the other account only if it separately shows the player in its own list. This removes only that account's directional block; it does not alter reports, bookings, or the other account's block.

**Retest matrix:** (1) report a player and verify the target is absent from neither player's Discover list and no new entry appears in Blocked Players; (2) explicitly block A→B and verify reciprocal player/profile privacy and both users' hosted rooms disappear for the other; (3) with C hosting and A blocking B, verify C's room remains visible to B, but either admission order rejects the second blocked player with the controlled toast; (4) create the block after a pending join request/invitation and verify approval/acceptance/final payment fulfillment rechecks it before admission; (5) inspect existing confirmed bookings and wallet history unchanged. Shared local QA identity data and handset acceptance remain pending; QA-013 remains unapproved.

### PRIV-001 authoritative residual closeout (2026-12-02)

This section supersedes earlier PRIV-001 notes that describe a 200-row hard cap or say the behavioral suite was not added. The prior limit was a bounded first-page retrieval, not a block-count limit. `convex/social.ts:listBlocked` now uses the owner index and Convex cursor pagination; `app/(player)/blocked-players.tsx` loads 25 at a time and supports continuing until exhausted. Deleted targets remain listed as unavailable and can still be unblocked. Legacy rows without `source` remain valid and unchanged.

| Requirement | Implementation path / boundary | Current evidence |
|---|---|---|
| Report independent from block | `convex/reports.ts:createUserReport` / `insertReport`; `convex/userBlockPolicy.ts` | Isolated test proves report description persists, no `userBlocks` row is written, and reporter still directly joins an otherwise eligible room. Existing report detail and moderation suites pass. |
| Authenticated directional block | `convex/social.ts:blockUser`, `unblockUser`, `isBlocked`, `listBlocked`; `convex/userBlockPolicy.ts:ensureUserBlock` | Isolated lifecycle tests cover self/unauthenticated denial, idempotence, independent reverse block, own-side unblock, private list, explicit provenance, and unavailable targets. |
| Player discovery and direct profile | `convex/discover.ts:listDiscoverPlayers`; `convex/users.ts:getPublicById` | Isolated reciprocal discovery/search and profile privacy case passes. |
| Hosted-room privacy | `convex/discover.ts:listDiscoverMatchrooms`; authorized viewer projection in `convex/matchrooms.ts` | Player blocked-host lookup is hidden; isolated role tests now confirm owning Zone Admin and Super Admin retain full authorized access and cross-zone access remains denied. Physical acceptance remains pending. |
| New matchroom admission | `convex/matchrooms.ts:assertUserCanJoinRoom`, `requestToJoinMatchroom`, `buildMatchroomRosterPatch`, `respondToMatchroomJoinRequest`, `respondToMatchroomInvite`, paid-seat fulfillment; `convex/userBlockPolicy.ts:assertUsersCanShareMatchroom` | Direct blocked paid admission has unchanged balance, intents, notifications and roster. Concurrent attempts admit at most one blocked pair. Pending captain approval and existing invite acceptance revalidate. |
| Challenge and walk-in paths | `convex/matchrooms.ts:createTeamChallengeMatchroom`, walk-in branches in `requestToJoinMatchroom`, roster patch | Team challenge creation checks the full lineup pairwise before room insertion. Walk-in request and roster patch both check before allocation. These specialized paths are source-audited, not covered by the new behavioral fixture. |
| Block/Report UI | Player profile (`app/(player)/profile/[uid].tsx`); matchroom roster (`app-shared/matchrooms/components/MatchroomTeamSection.tsx`, `MatchroomFallbackRoster.tsx`); matchroom chat (`app/matchrooms/chat/[id].tsx`); friend chat (`app/(player)/friend-chat/[friendId].tsx`); challenge chat (`app/teams/challenge-chat.tsx`) | Each applicable player report action now has a separate explicit Block action/confirmation. Profile shortcut in `app/(player)/(tabs)/index.tsx` opens Blocked Players. Team/venue entity reports are not converted to person blocks. Physical UI acceptance remains pending. |
| Controlled join feedback | `src/services/convex/matchService.ts`; `src/hooks/useMatchroomJoinFlow.tsx` | Expected block code maps to the approved title/message; raw Convex text is not the intended user-facing copy. Handset overlay/log inspection remains pending. |

**Automated evidence:** `convex-test/playerBlocking.test.ts` passed 7/7; related reports/moderation, funding-boundary, wallet-integrity/history, and availability-search suites passed in the seven-file run (95/95 Convex tests). Focused Jest matchmaking/UI regressions passed 10/10. Typecheck and `git diff --check` passed at the verification checkpoint; repeat typecheck after final UI/document edits. Full command/count detail is in `FOUNDER_TEST_EXECUTION_TRACKER.md`.

**Policy and acceptance:** no automatic eviction, cancellation, refund or financial recovery entitlement was added. A pending funded intent that becomes incompatible after a newly created block has no new PRIV-001 refund behavior; use the existing approved lifecycle and take a founder decision if it cannot resolve safely. QA-001 and QA-013 remain unresolved; all 212 canonical payment criteria and statuses are unchanged. Founder and Mubeen must perform the manual checklist in `FOUNDER_ACCEPTANCE_TESTING_GUIDE.md`. Do not mark PRIV-001 accepted until physical-device evidence is recorded.

### PRIV-001-A funded intent compatibility check (2026-12-03)

**Confirmed technical defect and correction:** final paid-seat fulfillment calls `buildMatchroomRosterPatch`, which resolves the payer and rechecks reciprocal blocking against the room's current roster and host before the wallet hold, roster write, seat synchronization, or paid intent update. Easypaisa reconciliation credits a verified provider payment before this final admission. Its recovery branch previously recognized a full/unavailable/expired/locked seat but not the structured blocked-participant code, so it could leave the payment pending and repeatedly retry a known incompatible admission. The branch now recognizes `BLOCKED_MATCHROOM_PARTICIPANT` and applies the existing funded-booking fallback: the provider transaction is recorded as paid with `bookingFundsMode: "wallet_hold"`, the verified amount remains available as wallet credit, the unpaid intent/roster remain unchanged, no hold is created, and the player/admin receive the existing outcome and attention notifications. No refund, eviction, or new financial entitlement was added.

**Focused evidence added:** `convex-test/matchroomFundingBoundary.test.ts` covers both block directions after isolated funding and before final seat fulfillment, plus actual provider reconciliation through the block rejection and an identical provider replay. Wallet credit and ledger are applied once, the provider payment settles to paid/wallet-credit-only, and the unpaid intent, room roster, and held balance remain unchanged. `npx vitest run convex-test/matchroomFundingBoundary.test.ts --testTimeout=30000` passed 42/42.

**Status and limits:** the funded provider booking failure path now resolves idempotently into the established wallet-credit fallback, and final admission remains guarded. This does not establish every lifecycle timing, concurrent block/admission interleaving, or live provider behavior. Pending-intent UX and any separate cancellation/refund entitlement remain subject to existing lifecycle behavior and founder decision; QA-013 remains unapproved. This evidence does not constitute founder acceptance of PRIV-001.

### PRIV-001-B team challenge lineup admission check (2026-12-03)

`createTeamChallengeMatchroom` constructs the complete opposing lineups and calls the shared pairwise block policy before resource checks, matchroom insertion, member synchronization, lifecycle scheduling, or challenge linking. Added `convex-test/teamChallengeBlocking.test.ts`, which sets up held captain funds and a block between two non-captain lineup members; the server rejects with `BLOCKED_MATCHROOM_PARTICIPANT` and preserves the challenge, held balances/ledger, roster, rooms, and notifications. `npx vitest run convex-test/teamChallengeBlocking.test.ts --testTimeout=30000` passed 1/1.

No block-direction-specific guard or financial behavior was duplicated or changed. A block created after both captains' holds but before challenge-room creation leaves those existing holds attached to the still-unlinked challenge; the existing stale-challenge lifecycle releases holds when that challenge expires. Founder decision remains open on whether this scenario should make the challenge immediately terminal and release the holds, or remain retryable through lineup correction/normal expiry. No immediate release or cancellation entitlement was inferred. Captain-to-captain, captain-to-lineup-member permutations, concurrent lineup/block updates, and physical acceptance remain unverified.

### PRIV-001-C walk-in player admission check (2026-12-03)

The walk-in branch in `requestToJoinMatchroom` checks the shared reciprocal block policy before either direct venue-pay/free roster admission or guest-pay intent creation. The final paid-seat fulfillment reuses `buildMatchroomRosterPatch`, which performs the same current-state recheck. Added `convex-test/walkInBlocking.test.ts`: both block directions are covered for paid guest-pay, venue-pay, and free admission (6 cases), and an additional provider-funded guest-pay case creates the request first, adds a block, then verifies reconciliation settles to wallet credit without a seat/roster change or hold. The suite passed 7/7. No walk-in-specific duplicate rule was added and authorized venue workflows were not changed. Venue-created participant assignments/resource booking, provider-live behavior, and physical-device acceptance remain unverified.

### PRIV-001-D administrative visibility check (2026-12-03)

`convex-test/adminBlockingVisibility.test.ts` passed 2/2. With a blocked host-viewer relationship, the blocked player receives no room detail, while the owning Zone Admin and Super Admin retain the full room view. The authorized zone list includes the room, and a different zone owner is denied. Report review also preserves the existing boundary: Zone Admin sees the operational description without reporter identity, reported-user identity, or internal moderation notes; Super Admin retains authorized moderation detail. These outcomes rely on existing owner and role authorization and add no broad admin privilege or block-relationship disclosure. No source change was needed. Multiple-zone/branch pagination, financial detail authorization, role-specific legacy receipt history, and physical UI acceptance remain to be verified.

### PRIV-001-E block action feedback check (2026-12-03)

Added `src/hooks/usePlayerBlockAction.ts` and reused it from player profile, matchroom detail, matchroom chat, friend chat, and team-challenge chat. The shared native confirmation keeps Report separate, explains reciprocal discovery/room/admission effects, and states that confirmed bookings and financial obligations are not automatically cancelled. Cancel closes without mutation. A synchronous confirmation/working phase guard prevents duplicate dialogs and duplicate mutation callbacks. A persistent progress toast stays visible until the mutation completes, then becomes success or failure feedback; profile data is cleared only after success. Blocked Players keeps its paginated loading, empty, unavailable/deleted-user, error-boundary retry, confirmation, duplicate-tap guard, mutation loading, and unblock success/failure behavior.

`__tests__/ui/PlayerBlockAction.test.tsx` covers confirmation wording, cancel, progress/success, failure, and duplicate confirmation/mutation behavior. `npx jest __tests__/ui/PlayerBlockAction.test.tsx __tests__/unit/reportedUiRegressions.test.ts --runInBand` passed 6/6 across two suites. `npm run typecheck` and `git diff --check` passed. Physical-device confirmation/loading/error presentation, network failure on device, and refresh/navigation acceptance remain pending; do not mark founder acceptance complete.

### Cycle 04 verification status update (2026-12-01)

Shared target checks now pass: `npm run typecheck` (exit 0) and the focused booking receipt, zone booking accept-state, booking request expiry and resource-capacity Jest run (4 suites, 12 tests). `git diff --check` passes. The PDF HTML was rendered as a synthetic one-page reservation sample, explicitly marked TEST DOCUMENT. These checks do not establish Expo Go/native file sharing, visual/keyboard device acceptance, report-specific action authorization, or founder acceptance. QA-001 remains open; QA-013 policy remains unapproved.
