export type PayFastIpnReviewState = "needs_review" | "conflict";

export function getPayFastIpnReviewEmptyDescription(state: PayFastIpnReviewState): string {
  return state === "conflict"
    ? "Callbacks with conflicting evidence will appear here."
    : "Durably stored callback evidence awaiting review will appear here.";
}
