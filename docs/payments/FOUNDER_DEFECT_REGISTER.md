# Founder QA Defect Register — Cycle 01

Reviewed against the six founder screenshots and current source on 2026-11-29. The screenshots remain the evidence references (screenshots 1–6, in the order supplied). A code correction is not founder acceptance; each item below retains its device retest state. No provider, production, or cloud operation was used.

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
