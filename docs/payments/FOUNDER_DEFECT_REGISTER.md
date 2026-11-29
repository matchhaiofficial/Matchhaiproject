# Founder QA Defect Register — Cycle 01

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
