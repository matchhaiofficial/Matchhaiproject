import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "./_generated/server";
import { recordMatchhaiRevenueEvent } from "./revenueAccounting";
import { checkedMinorUnits } from "./walletMoney";

const MAX_RECONCILIATION_BATCH = 50;

type Candidate = {
  status: "eligible" | "already_recorded" | "review_required";
  payoutReference: string;
  walletTransactionId?: Id<"walletTransactions">;
  matchroomId?: Id<"matchrooms">;
  commissionMinor?: number;
  payoutCreatedAt?: number;
  reason?: string;
};

async function inspectPayout(ctx: QueryCtx | MutationCtx, payoutReference: string): Promise<Candidate> {
  const rows = await ctx.db.query("walletTransactions")
    .withIndex("by_reference", (q: any) => q.eq("reference", payoutReference)).take(2);
  const review = (reason: string, walletTransactionId?: Id<"walletTransactions">): Candidate => ({
    status: "review_required", payoutReference, walletTransactionId, reason,
  });
  if (!payoutReference.trim()) return review("Payout reference is empty.");
  if (rows.length !== 1) return review(rows.length ? "Payout reference matches multiple wallet transactions." : "No original wallet transaction matches this payout reference.");
  const payout = rows[0];
  const metadata = payout.metadata && typeof payout.metadata === "object" ? payout.metadata as Record<string, unknown> : {};
  if (payout.type !== "deposit" || payout.status !== "completed" || metadata.source !== "matchroom_completion_payout") {
    return review("The original transaction is not a completed Matchhai venue payout.", payout._id);
  }
  const roomId = ctx.db.normalizeId("matchrooms", String(metadata.matchroomId || ""));
  if (!roomId) return review("The original payout has no valid matchroom reference.", payout._id);
  const room = await ctx.db.get(roomId);
  const grossAmount = Number(metadata.grossAmount);
  const commissionAmount = Number(metadata.platformShareAmount);
  const payoutAmount = Number(payout.amount);
  try {
    const grossMinor = checkedMinorUnits(grossAmount);
    const commissionMinor = checkedMinorUnits(commissionAmount, true);
    const payoutMinor = checkedMinorUnits(payoutAmount);
    if (!room || room.status !== "completed" || room.venuePayoutStatus !== "paid"
      || room.venuePayoutReference !== payoutReference || Number(room.venuePayoutAmount) !== payoutAmount
      || String(room.zoneOwnerUid || "") !== String(payout.userId) || room.pricing?.currency !== "PKR"
      || metadata.payoutRate !== payoutAmount / grossAmount || payoutMinor + commissionMinor !== grossMinor
      || grossMinor <= 0 || payoutMinor <= 0 || commissionMinor > grossMinor
      || !Number.isFinite(payout.createdAt) || payout.createdAt <= 0) {
      return review("Matchroom, venue owner, original gross, commission, payout amount, rate, or currency does not reconcile exactly.", payout._id);
    }
    const idempotencyKey = `commission_recognized:${payoutReference}`;
    const recorded = await ctx.db.query("matchhaiRevenueEvents")
      .withIndex("by_idempotencyKey", (q: any) => q.eq("idempotencyKey", idempotencyKey)).take(2);
    if (recorded.length > 1 || (recorded.length === 1 && (recorded[0].eventType !== "commission_recognized" || recorded[0].amountMinor !== commissionMinor || recorded[0].sourceReference !== payoutReference))) {
      return review("An existing revenue event conflicts with the original payout evidence.", payout._id);
    }
    return {
      status: recorded.length ? "already_recorded" : "eligible", payoutReference,
      walletTransactionId: payout._id, matchroomId: roomId, commissionMinor, payoutCreatedAt: payout.createdAt,
    };
  } catch {
    return review("Original payout amounts do not use valid integer-paisa PKR precision.", payout._id);
  }
}

export const listHistoricalRevenuePayoutPage = internalQuery({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const page = await ctx.db.query("walletTransactions")
      .withIndex("by_type_and_status_and_createdAt", (q) => q.eq("type", "deposit").eq("status", "completed"))
      .order("asc").paginate(args.paginationOpts);
    const candidates = [];
    for (const row of page.page) {
      const metadata = row.metadata && typeof row.metadata === "object" ? row.metadata as Record<string, unknown> : {};
      if (metadata.source === "matchroom_completion_payout" && typeof row.reference === "string") {
        candidates.push(await inspectPayout(ctx, row.reference));
      }
    }
    return { ...page, page: candidates };
  },
});

export const previewHistoricalRevenuePayouts = internalQuery({
  args: { payoutReferences: v.array(v.string()) },
  handler: async (ctx, args) => {
    if (args.payoutReferences.length > MAX_RECONCILIATION_BATCH) throw new Error("Reconciliation preview is limited to 50 payout references.");
    if (new Set(args.payoutReferences).size !== args.payoutReferences.length) throw new Error("Duplicate payout references are not allowed in one reconciliation batch.");
    return await Promise.all(args.payoutReferences.map((reference) => inspectPayout(ctx, reference)));
  },
});

export const listHistoricalRevenueReconciliationReviews = internalQuery({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => await ctx.db.query("matchhaiRevenueReconciliationReviews")
    .withIndex("by_status_and_lastSeenAt", (q) => q.eq("status", "open"))
    .order("asc").paginate(args.paginationOpts),
});

export const reconcileHistoricalRevenuePayouts = internalMutation({
  args: { payoutReferences: v.array(v.string()) },
  handler: async (ctx, args) => {
    if (args.payoutReferences.length > MAX_RECONCILIATION_BATCH) throw new Error("Reconciliation batch is limited to 50 payout references.");
    if (new Set(args.payoutReferences).size !== args.payoutReferences.length) throw new Error("Duplicate payout references are not allowed in one reconciliation batch.");
    const results: Array<Candidate & { recorded?: boolean }> = [];
    for (const reference of args.payoutReferences) {
      const candidate = await inspectPayout(ctx, reference);
      if (candidate.status === "review_required") {
        const previous = await ctx.db.query("matchhaiRevenueReconciliationReviews")
          .withIndex("by_payoutReference", (q) => q.eq("payoutReference", reference)).take(2);
        if (previous.length > 1) throw new Error("Historical payout review records are ambiguous; manual review required.");
        if (previous[0]) await ctx.db.patch(previous[0]._id, { reason: candidate.reason || "Evidence is incomplete.", lastSeenAt: Date.now() });
        else await ctx.db.insert("matchhaiRevenueReconciliationReviews", {
          payoutReference: reference, walletTransactionId: candidate.walletTransactionId,
          reason: candidate.reason || "Evidence is incomplete.", status: "open", firstSeenAt: Date.now(), lastSeenAt: Date.now(),
        });
        results.push(candidate);
        continue;
      }
      if (candidate.status === "eligible" && candidate.walletTransactionId && candidate.matchroomId
        && candidate.commissionMinor !== undefined && candidate.payoutCreatedAt !== undefined) {
        await recordMatchhaiRevenueEvent(ctx, {
          idempotencyKey: `commission_recognized:${reference}`, eventType: "commission_recognized",
          amountMinor: candidate.commissionMinor, matchroomId: candidate.matchroomId,
          sourceReference: reference, walletTransactionId: candidate.walletTransactionId,
          originalPayoutReference: reference, createdAt: candidate.payoutCreatedAt,
        });
      }
      const previous = await ctx.db.query("matchhaiRevenueReconciliationReviews")
        .withIndex("by_payoutReference", (q) => q.eq("payoutReference", reference)).take(2);
      if (previous.length > 1) throw new Error("Historical payout review records are ambiguous; manual review required.");
      if (previous[0]?.status === "open") await ctx.db.patch(previous[0]._id, { status: "resolved", resolvedAt: Date.now(), lastSeenAt: Date.now() });
      results.push({ ...candidate, recorded: candidate.status === "eligible" });
    }
    return results;
  },
});
