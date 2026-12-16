export type ZoneWithdrawalAdminDecision = "approved" | "rejected" | null | undefined;

/** Describes Matchhai's internal withdrawal workflow, not an external bank transfer. */
export function getZoneWithdrawalDisplayStatus(
  status: string | null | undefined,
  adminDecision: ZoneWithdrawalAdminDecision,
): string {
  if (status === "pending") return adminDecision ? "Status conflict; admin review required" : "Awaiting admin review";
  if (status === "completed") return adminDecision === "approved"
    ? "Approved internally"
    : "Processed; bank status unknown";
  if (status === "failed" && adminDecision === "rejected") return "Rejected internally";
  return status || "Status unavailable";
}

export function getVenueWalletCreditDisplayStatus(
  status: string | null | undefined,
  pendingLabel = "Status unavailable",
): string {
  if (status === "paid") return "Credited to venue wallet";
  return status ? status : pendingLabel;
}

export const ZONE_FINANCE_EVIDENCE_NOTE =
  "Earnings are credits posted to zone wallets after matchroom completion. Wallet debit totals reflect approved withdrawal requests; this screen does not record or confirm bank transfers.";

export const ZONE_WITHDRAWAL_APPROVAL_NOTICE =
  "This approval debits the zone wallet once and records the internal decision. It does not record or confirm a bank transfer.";

export const ZONE_WITHDRAWAL_BANK_DETAILS_NOTE =
  "Bank account details are on file for this request; no bank transfer confirmation is recorded here.";

export const MANUAL_REFUND_AFTER_VENUE_CREDIT_NOTE =
  "After an internal venue wallet credit, execution requires exact wallet-credit and commission evidence and sufficient venue funds; venue recovery and player credit are atomic.";
