type CheckoutPurposeInput = {
  kind: "wallet_topup" | "booking_intent";
  bookingIntentId?: unknown;
  matchroomCreateArgs?: unknown;
  zoneWalkInCreateArgs?: unknown;
  teamChallengeHold?: unknown;
  reviewRequired?: boolean;
};

// Structural isolation only. Domain finalizers still validate the selected
// purpose, ownership, pricing and current eligibility before fulfillment.
export function hasInvalidLegacyCheckoutPurpose(input: CheckoutPurposeInput): boolean {
  if (input.reviewRequired) return true;
  const purposes = [input.matchroomCreateArgs, input.zoneWalkInCreateArgs, input.teamChallengeHold]
    .filter((value) => value !== undefined && value !== null);
  if (purposes.some((value) => typeof value !== "object" || Array.isArray(value))) return true;
  if (input.kind === "booking_intent") return !input.bookingIntentId || purposes.length !== 0;
  return input.bookingIntentId != null || purposes.length > 1;
}

export function assertLegacyCheckoutPurpose(input: CheckoutPurposeInput): void {
  if (hasInvalidLegacyCheckoutPurpose(input)) {
    throw new Error("Checkout purpose is invalid or ambiguous; use one purchase purpose per payment.");
  }
}
