import { checkedMinorUnits } from "./walletMoney";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

export async function recordMatchhaiRevenueEvent(ctx: MutationCtx, event: {
  idempotencyKey: string;
  eventType: "commission_recognized" | "commission_reversed" | "cancellation_fee_recognized";
  amountMinor: number;
  matchroomId?: Id<"matchrooms">;
  sourceReference: string;
  walletTransactionId?: Id<"walletTransactions">;
  supportTicketId?: Id<"supportTickets">;
  originalPayoutReference?: string;
  createdAt: number;
}) {
  if (!event.idempotencyKey || !event.sourceReference || !Number.isSafeInteger(event.amountMinor)) {
    throw new Error("Revenue event requires a stable identity and integer PKR paisa amount.");
  }
  const existing = await ctx.db.query("matchhaiRevenueEvents")
    .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", event.idempotencyKey)).take(2);
  if (existing.length) {
    const row = existing[0];
    if (existing.length !== 1 || row.eventType !== event.eventType || row.amountMinor !== event.amountMinor || row.sourceReference !== event.sourceReference) {
      throw new Error("Revenue event idempotency key conflicts with an existing accounting entry.");
    }
    return row._id;
  }
  const eventId = await ctx.db.insert("matchhaiRevenueEvents", { ...event, currency: "PKR" });
  const dayStartAt = Math.floor(event.createdAt / 86_400_000) * 86_400_000;
  const dailyRows = await ctx.db.query("matchhaiRevenueDailyTotals")
    .withIndex("by_dayStartAt", (q) => q.eq("dayStartAt", dayStartAt)).take(2);
  const delta = event.eventType === "commission_recognized"
    ? { commissionRecognizedMinor: event.amountMinor }
    : event.eventType === "commission_reversed"
      ? { commissionReversedMinor: event.amountMinor }
      : { cancellationFeeMinor: event.amountMinor };
  if (dailyRows.length > 1) throw new Error("Revenue daily summary is ambiguous; financial review required.");
  if (dailyRows[0]) {
    await ctx.db.patch(dailyRows[0]._id, {
      commissionRecognizedMinor: dailyRows[0].commissionRecognizedMinor + (delta.commissionRecognizedMinor || 0),
      commissionReversedMinor: dailyRows[0].commissionReversedMinor + (delta.commissionReversedMinor || 0),
      cancellationFeeMinor: dailyRows[0].cancellationFeeMinor + (delta.cancellationFeeMinor || 0),
      eventCount: dailyRows[0].eventCount + 1,
    });
  } else {
    await ctx.db.insert("matchhaiRevenueDailyTotals", {
      dayStartAt,
      commissionRecognizedMinor: delta.commissionRecognizedMinor || 0,
      commissionReversedMinor: delta.commissionReversedMinor || 0,
      cancellationFeeMinor: delta.cancellationFeeMinor || 0,
      eventCount: 1,
    });
  }
  return eventId;
}

export function cumulativeCommissionReversal(input: {
  grossAmount: number;
  commissionAmount: number;
  refundedBefore: number;
  refundNow: number;
}) {
  const grossMinor = checkedMinorUnits(input.grossAmount);
  const commissionMinor = checkedMinorUnits(input.commissionAmount, true);
  const refundedBeforeMinor = checkedMinorUnits(input.refundedBefore, true);
  const refundNowMinor = checkedMinorUnits(input.refundNow);
  if (commissionMinor > grossMinor || refundedBeforeMinor + refundNowMinor > grossMinor) {
    throw new Error("Refund allocation exceeds the original room gross.");
  }
  const targetMinor = (refundedMinor: number) => Number(
    (BigInt(refundedMinor) * BigInt(commissionMinor) * 2n + BigInt(grossMinor))
      / (BigInt(grossMinor) * 2n),
  );
  const before = targetMinor(refundedBeforeMinor);
  const after = targetMinor(refundedBeforeMinor + refundNowMinor);
  return {
    priorCommissionReversedMinor: before,
    commissionReversalMinor: after - before,
    venueRecoveryMinor: refundNowMinor - (after - before),
    commissionReversal: (after - before) / 100,
    venueRecovery: (refundNowMinor - (after - before)) / 100,
    cumulativeCommissionReversed: after / 100,
    cumulativeRefunded: (refundedBeforeMinor + refundNowMinor) / 100,
  };
}
