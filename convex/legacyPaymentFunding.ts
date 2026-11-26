import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { hasInvalidLegacyCheckoutPurpose } from "./easypaisaCheckoutPurpose";

// Legacy linkage only: these records do not establish a PayFast verification
// contract or manufacture missing historical provider evidence.
export async function readLegacyFundedPayment(
  ctx: MutationCtx, orderRefNum: string, userId: Id<"users">, kind: "wallet_topup" | "booking_intent",
) {
  const payments = await ctx.db.query("paymentTransactions")
    .withIndex("by_orderRefNum", (q) => q.eq("orderRefNum", orderRefNum)).take(2);
  const payment = payments[0];
  const credits = await ctx.db.query("walletTransactions")
    .withIndex("by_reference", (q) => q.eq("reference", `easypaisa:${orderRefNum}`)).take(2);
  const credit = credits[0];
  if (payments.length !== 1 || credits.length !== 1 || payment.provider !== "easypaisa"
    || payment.kind !== kind || payment.userId !== userId || payment.currency !== "PKR"
    || !Number.isFinite(payment.amount) || payment.amount <= 0
    || !Number.isSafeInteger(Math.round(payment.amount * 100)) || payment.amount !== Math.round(payment.amount * 100) / 100
    || credit.userId !== userId || credit.type !== "deposit" || credit.status !== "completed"
    || credit.amount !== payment.amount || credit.metadata?.provider !== "easypaisa"
    || credit.metadata?.transactionId !== String(payment._id) || credit.metadata?.orderRefNum !== orderRefNum
    || (credit.metadata?.currency != null && credit.metadata.currency !== "PKR")
    || hasInvalidLegacyCheckoutPurpose({ ...payment.providerPayload?.checkoutContext, kind: payment.kind, bookingIntentId: payment.bookingIntentId,
      reviewRequired: payment.providerPayload?.fulfillmentReview?.reason === "checkout_purpose_requires_review" })) {
    return null;
  }
  return payment;
}
