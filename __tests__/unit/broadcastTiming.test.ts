import {
  BROADCAST_COUNTER_RESPONSE_WINDOW_MS as backendCounterWindow,
  BROADCAST_OFFER_RESPONSE_WINDOW_MS as backendOfferWindow,
  BROADCAST_ZONE_RESPONSE_WINDOW_MS as backendZoneWindow,
  HOUR_MS,
  validateMatchroomScheduleWindow,
  MINUTE_MS,
} from "../../convex/timing";
import {
  BROADCAST_COUNTER_RESPONSE_WINDOW_MS as clientCounterWindow,
  BROADCAST_OFFER_RESPONSE_WINDOW_MS as clientOfferWindow,
  BROADCAST_ZONE_RESPONSE_WINDOW_MS as clientZoneWindow,
} from "../../src/constants/timing";

describe("broadcast timing contracts", () => {
  it("keeps backend and UI discovery/offer windows aligned", () => {
    expect(backendZoneWindow).toBe(12 * HOUR_MS);
    expect(backendOfferWindow).toBe(30 * MINUTE_MS);
    expect(backendCounterWindow).toBe(30 * MINUTE_MS);
    expect(clientZoneWindow).toBe(backendZoneWindow);
    expect(clientOfferWindow).toBe(backendOfferWindow);
    expect(clientCounterWindow).toBe(backendCounterWindow);
  });

  it("preserves the exact 72-hour schedule floor and enforces the 12-hour broadcast dispatch deadline", () => {
    const now = 1_000_000;
    expect(validateMatchroomScheduleWindow(now + 3 * 24 * HOUR_MS, now).ok).toBe(true);
    expect(validateMatchroomScheduleWindow(now + 24 * HOUR_MS, now).ok).toBe(false);
    expect(backendZoneWindow).toBe(12 * HOUR_MS);
  });
});
