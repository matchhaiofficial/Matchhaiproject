import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { query } from "./_generated/server";
import { getOwnedZoneForCurrentUser } from "./authz";
import { checkedMinorUnits, sumMoney } from "./walletMoney";

const KARACHI_OFFSET_MS = 5 * 60 * 60 * 1000;
const PENDING_VENUE_PAYOUT_REVIEW_LIMIT = 200;

function getKarachiPeriodStarts(now = Date.now()) {
  const local = new Date(now + KARACHI_OFFSET_MS);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  const date = local.getUTCDate();
  const startOfToday = Date.UTC(year, month, date) - KARACHI_OFFSET_MS;
  const day = local.getUTCDay();
  const mondayOffset = day === 0 ? 6 : day - 1;
  const startOfWeek = startOfToday - mondayOffset * 24 * 60 * 60 * 1000;
  const startOfMonth = Date.UTC(year, month, 1) - KARACHI_OFFSET_MS;
  return { startOfToday, startOfWeek, startOfMonth };
}

function branchIdFromBranch(branch: any, index: number) {
  return String(branch?.id || branch?.branchId || `branch_${index + 1}`).trim();
}

function branchNameFromBranch(branch: any, fallback: string) {
  return String(
    branch?.branchDisplayName ||
    branch?.name ||
    branch?.areaLabel ||
    fallback,
  ).trim();
}

function buildBranchMaps(zone: any) {
  const branchIds = new Set<string>();
  const branchNameById = new Map<string, string>();
  const branches = Array.isArray(zone?.branches) ? zone.branches : [];
  branches.forEach((branch: any, index: number) => {
    const id = branchIdFromBranch(branch, index);
    if (!id) return;
    branchIds.add(id);
    branchNameById.set(id, branchNameFromBranch(branch, `Branch ${index + 1}`));
  });
  return { branchIds, branchNameById };
}

function normalizeRequestedBranchId(branchId?: string) {
  const normalized = String(branchId || "").trim();
  return normalized || null;
}

function getMetadataBranch(metadata: any) {
  const branchId = String(metadata?.branchId || "").trim();
  if (!branchId) return null;
  const branchName = String(metadata?.branchName || "").trim() || null;
  return { branchId, branchName };
}

async function resolveTransactionBranchContext(
  ctx: any,
  tx: any,
  branchNameById: Map<string, string>,
) {
  const metadata = tx.metadata || {};
  const metadataBranch = getMetadataBranch(metadata);
  if (metadataBranch) {
    return {
      branchId: metadataBranch.branchId,
      branchName: metadataBranch.branchName || branchNameById.get(metadataBranch.branchId) || null,
    };
  }

  const matchroomId = String(metadata?.matchroomId || "").trim();
  if (!matchroomId) return { branchId: null, branchName: null };

  let room: any = null;
  try {
    room = await ctx.db.get(matchroomId as Id<"matchrooms">);
  } catch {
    room = null;
  }

  const roomBranchId = String(room?.branchId || room?.confirmedBranchId || "").trim();
  if (roomBranchId) {
    return {
      branchId: roomBranchId,
      branchName: branchNameById.get(roomBranchId) || String(room?.branchName || "").trim() || null,
    };
  }

  let requests: any[] = [];
  try {
    requests = await ctx.db
      .query("bookingRequests")
      .withIndex("by_matchroomId", (q: any) => q.eq("matchroomId", matchroomId as Id<"matchrooms">))
      .take(1);
  } catch {
    requests = [];
  }

  const requestBranchId = String(requests[0]?.allocatedBranchId || "").trim();
  if (requestBranchId) {
    return {
      branchId: requestBranchId,
      branchName: branchNameById.get(requestBranchId) || null,
    };
  }

  return { branchId: null, branchName: null };
}

function isPayoutTransaction(tx: any) {
  return tx.type === "deposit" &&
    (tx.metadata as any)?.source === "matchroom_completion_payout" &&
    tx.status === "completed";
}

function isZoneWithdrawalTransaction(tx: any) {
  return tx.type === "withdrawal" &&
    (tx.metadata as any)?.source === "zone_admin_withdrawal_request";
}

function getVenuePayoutEligibleAt(room: any) {
  return Number(room.venuePayoutEligibleAt || (Number(room.resultVerification?.resolvedAt || 0) + 24 * 60 * 60 * 1000));
}

function getPendingVenuePayoutAmount(room: any, zone: any, now = Date.now()) {
  if (!room || room.status !== "completed" || room.resultVerification?.status !== "resolved") return 0;
  if (room.venuePayoutStatus === "paid") return 0;
  const eligibleAt = getVenuePayoutEligibleAt(room);
  // Keep showing an overdue-but-not-yet-credited payout until the one-shot
  // settlement callback commits it. This prevents a misleading zero during
  // scheduler latency or a transient callback retry.
  if (!Number.isFinite(eligibleAt) || eligibleAt <= 0) return 0;
  const storedAmount = Number(room.venuePayoutAmount || 0);
  if (Number.isFinite(storedAmount) && storedAmount > 0) return storedAmount;
  const merchantSettlementAmount = Number(room.merchantSettlementAmount || 0);
  const hostPaymentAmount = Number(room.paymentAmount || 0);
  const expectedGross = Math.max(0, Number(room.pricing?.perPlayer || 0) * Math.max(1, Number(room.maxPlayers || room.currentPlayers || 1)));
  const grossAmount = Math.max(merchantSettlementAmount, hostPaymentAmount, expectedGross);
  if (!Number.isFinite(grossAmount) || grossAmount <= 0) return 0;
  const normalRate = Number.isFinite(Number(zone?.normalPayoutRate)) ? Number(zone.normalPayoutRate) : 0.9;
  const pilotRate = Number.isFinite(Number(zone?.pilotPayoutRate)) ? Number(zone.pilotPayoutRate) : 1;
  const pilotApplied = zone?.pilotStatus === "active" && typeof zone?.pilotEndsAt === "number" && now <= zone.pilotEndsAt;
  const rate = Math.min(1, Math.max(0, pilotApplied ? pilotRate : normalRate));
  return Math.round(grossAmount * rate * 100) / 100;
}

function serializeTransaction(
  tx: any,
  branchContext: { branchId: string | null; branchName: string | null },
) {
  const metadata = tx.metadata || {};
  return {
    _id: tx._id,
    type: tx.type,
    amount: tx.amount,
    status: tx.status,
    reference: tx.reference ?? null,
    createdAt: tx.createdAt,
    source: metadata?.source ?? null,
    matchroomId: metadata?.matchroomId ?? null,
    branchId: branchContext.branchId,
    branchName: branchContext.branchName,
    grossAmount: metadata?.grossAmount ?? null,
    payoutRate: metadata?.payoutRate ?? null,
    pilotApplied: metadata?.pilotApplied ?? null,
    adminDecision: metadata?.adminDecision ?? null,
    rejectionReason: metadata?.rejectionReasonSafe ?? null,
  };
}

// Zone admin wallet summary: actor-scoped, branch-validated, and account-level
// available balance. Time windows use Asia/Karachi business-day boundaries.
export const getSummary = query({
  args: { branchId: v.optional(v.string()) },
  returns: v.union(v.null(), v.object({
    availableBalance: v.number(), pendingBalance: v.number(), pendingEarnings: v.number(),
    pendingEarningCount: v.number(), nextPayoutEligibleAt: v.union(v.number(), v.null()),
    totalEarned: v.number(), totalWithdrawn: v.number(), todayEarned: v.number(), weekEarned: v.number(), monthEarned: v.number(),
    pendingWithdrawals: v.number(), transactionCount: v.number(), zoneId: v.string(), zoneName: v.string(),
    selectedBranchId: v.union(v.string(), v.null()), selectedBranchName: v.union(v.string(), v.null()),
    branchFilteringAvailable: v.literal(true), timezone: v.literal("Asia/Karachi"),
  })),
  handler: async (ctx, args) => {
    const actor = await getOwnedZoneForCurrentUser(ctx);
    if (!actor.zone) return null;

    checkedMinorUnits(actor.user.walletBalance ?? 0, true);
    const { branchIds, branchNameById } = buildBranchMaps(actor.zone);
    const requestedBranchId = normalizeRequestedBranchId(args.branchId);
    if (requestedBranchId && !branchIds.has(requestedBranchId)) {
      throw new Error("Branch not found.");
    }

    const { startOfToday, startOfWeek, startOfMonth } = getKarachiPeriodStarts();
    const txns = await ctx.db
      .query("walletTransactions")
      .withIndex("by_userId_and_createdAt", (q) => q.eq("userId", actor.user._id))
      .order("desc")
      .collect();

    // Paid and unresolved historical rooms must not crowd an older liability
    // out of a recent-completed window. Include absent legacy payout markers;
    // both exact ranges share one resource cap and refuse partial totals.
    const completedRooms: Doc<"matchrooms">[] = [];
    for (const payoutStatus of [undefined, "pending"] as const) {
      const candidates = await ctx.db.query("matchrooms")
        .withIndex("by_zoneOwnerUid_status_resultVerificationStatus_venuePayoutStatus", q =>
          q.eq("zoneOwnerUid", String(actor.user._id)).eq("status", "completed")
            .eq("resultVerification.status", "resolved").eq("venuePayoutStatus", payoutStatus))
        .order("desc").take(PENDING_VENUE_PAYOUT_REVIEW_LIMIT + 1 - completedRooms.length);
      completedRooms.push(...candidates);
      if (completedRooms.length > PENDING_VENUE_PAYOUT_REVIEW_LIMIT) {
        throw new Error("Pending venue payout history exceeds the review limit. A complete liability review is required.");
      }
    }
    const pendingPayoutNow = Date.now();
    const pendingVenuePayouts: any[] = [];
    for (const room of completedRooms) {
      const roomBranchId = String(room.branchId || room.confirmedBranchId || "").trim() || null;
      if ((!requestedBranchId || roomBranchId === requestedBranchId) &&
        getPendingVenuePayoutAmount(room, actor.zone, pendingPayoutNow) > 0) {
        pendingVenuePayouts.push(room);
      }
    }
    const pendingEarnings = sumMoney(pendingVenuePayouts.map(room => getPendingVenuePayoutAmount(room, actor.zone, pendingPayoutNow)));
    const nextPayoutEligibleAt = pendingVenuePayouts.reduce<number | null>((earliest, room) => {
      const eligibleAt = getVenuePayoutEligibleAt(room);
      if (!Number.isFinite(eligibleAt) || eligibleAt <= 0) return earliest;
      return earliest === null || eligibleAt < earliest ? eligibleAt : earliest;
    }, null);

    const scopedTxns: any[] = [];
    for (const tx of txns) {
      if (!requestedBranchId) {
        scopedTxns.push(tx);
        continue;
      }
      if (!isPayoutTransaction(tx) && !isZoneWithdrawalTransaction(tx)) continue;
      const branchContext = await resolveTransactionBranchContext(ctx, tx, branchNameById);
      if (branchContext.branchId === requestedBranchId) scopedTxns.push(tx);
    }

    const payoutTxns = scopedTxns.filter(isPayoutTransaction);
    const withdrawalTxns = scopedTxns.filter(isZoneWithdrawalTransaction);
    const completedWithdrawals = withdrawalTxns.filter((tx) => tx.status === "completed");
    const pendingWithdrawalTxns = withdrawalTxns.filter((tx) => tx.status === "pending");

    const totalEarned = sumMoney(payoutTxns.map(tx => tx.amount));
    const totalWithdrawn = sumMoney(completedWithdrawals.map(tx => tx.amount));
    const pendingWithdrawalAmount = sumMoney(pendingWithdrawalTxns.map(tx => tx.amount));
    const todayEarned = sumMoney(payoutTxns.filter(tx => tx.createdAt >= startOfToday).map(tx => tx.amount));
    const weekEarned = sumMoney(payoutTxns.filter(tx => tx.createdAt >= startOfWeek).map(tx => tx.amount));
    const monthEarned = sumMoney(payoutTxns.filter(tx => tx.createdAt >= startOfMonth).map(tx => tx.amount));

    return {
      availableBalance: actor.user.walletBalance ?? 0,
      pendingBalance: pendingWithdrawalAmount,
      pendingEarnings,
      pendingEarningCount: pendingVenuePayouts.length,
      nextPayoutEligibleAt,
      totalEarned,
      totalWithdrawn,
      todayEarned,
      weekEarned,
      monthEarned,
      pendingWithdrawals: pendingWithdrawalTxns.length,
      transactionCount: scopedTxns.length,
      zoneId: String(actor.zone._id),
      zoneName: (actor.zone as any).venueBrandName || "Zone",
      selectedBranchId: requestedBranchId,
      selectedBranchName: requestedBranchId ? branchNameById.get(requestedBranchId) || null : null,
      branchFilteringAvailable: true as const,
      timezone: "Asia/Karachi" as const,
    };
  },
});

// Paginated zone wallet transaction history: "All" uses Convex pagination;
// branch views use an offset cursor after actor-scoped branch filtering.
export const listTransactionsPage = query({
  args: {
    paginationOpts: paginationOptsValidator,
    branchId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await getOwnedZoneForCurrentUser(ctx);
    if (!actor.zone) {
      return { page: [], isDone: true, continueCursor: "" };
    }

    const { branchIds, branchNameById } = buildBranchMaps(actor.zone);
    const requestedBranchId = normalizeRequestedBranchId(args.branchId);
    if (requestedBranchId && !branchIds.has(requestedBranchId)) {
      throw new Error("Branch not found.");
    }

    if (requestedBranchId) {
      const offset = Math.max(0, Number(args.paginationOpts.cursor || 0) || 0);
      const limit = Math.max(1, Math.min(50, Math.floor(Number(args.paginationOpts.numItems || 20))));
      const txns = await ctx.db
        .query("walletTransactions")
        .withIndex("by_userId_and_createdAt", (q) => q.eq("userId", actor.user._id))
        .order("desc")
        .collect();

      const branchRows = [];
      for (const tx of txns) {
        if (!isPayoutTransaction(tx) && !isZoneWithdrawalTransaction(tx)) continue;
        const branchContext = await resolveTransactionBranchContext(ctx, tx, branchNameById);
        if (branchContext.branchId === requestedBranchId) {
          branchRows.push(serializeTransaction(tx, branchContext));
        }
      }

      const page = branchRows.slice(offset, offset + limit);
      const nextOffset = offset + page.length;
      const isDone = nextOffset >= branchRows.length;
      return {
        page,
        isDone,
        continueCursor: isDone ? "" : String(nextOffset),
      };
    }

    const result = await ctx.db
      .query("walletTransactions")
      .withIndex("by_userId_and_createdAt", (q) => q.eq("userId", actor.user._id))
      .order("desc")
      .paginate(args.paginationOpts);

    return {
      ...result,
      page: await Promise.all(result.page.map(async (tx) => {
        const branchContext = await resolveTransactionBranchContext(ctx, tx, branchNameById);
        return serializeTransaction(tx, branchContext);
      })),
    };
  },
});


const zoneHistoryRow = v.object({
  _id: v.id("walletTransactions"), type: v.string(), amount: v.number(), status: v.string(),
  reference: v.union(v.string(), v.null()), createdAt: v.number(), source: v.union(v.string(), v.null()),
  matchroomId: v.union(v.string(), v.null()), branchId: v.union(v.string(), v.null()), branchName: v.union(v.string(), v.null()),
  grossAmount: v.union(v.number(), v.null()), payoutRate: v.union(v.number(), v.null()), pilotApplied: v.union(v.boolean(), v.null()),
  adminDecision: v.union(v.string(), v.null()), rejectionReason: v.union(v.string(), v.null()),
});

// A separate endpoint preserves old numeric branch cursors. Native pagination
// pins and splits source ranges; branch filtering must retain its cursor and
// split metadata even when a page has no matching rows.
export const listCompleteTransactionsPage = query({
  args: { paginationOpts: paginationOptsValidator, branchId: v.optional(v.string()) },
  returns: v.object({ page: v.array(zoneHistoryRow), isDone: v.boolean(), continueCursor: v.string(),
    splitCursor: v.optional(v.union(v.string(), v.null())),
    pageStatus: v.optional(v.union(v.literal("SplitRecommended"), v.literal("SplitRequired"), v.null())) }),
  handler: async (ctx, args) => {
    const actor = await getOwnedZoneForCurrentUser(ctx);
    if (!actor.zone) return { page: [], isDone: true, continueCursor: "" };
    if (!Number.isSafeInteger(args.paginationOpts.numItems) || args.paginationOpts.numItems < 1 || args.paginationOpts.numItems > 50) {
      throw new Error("Invalid venue history page size.");
    }
    const { branchIds, branchNameById } = buildBranchMaps(actor.zone);
    const requestedBranchId = normalizeRequestedBranchId(args.branchId);
    if (requestedBranchId && !branchIds.has(requestedBranchId)) throw new Error("Branch not found.");
    const result = await ctx.db.query("walletTransactions")
      .withIndex("by_userId_and_createdAt", q => q.eq("userId", actor.user._id)).order("desc")
      .paginate({ ...args.paginationOpts, maximumRowsRead: 4, maximumBytesRead: 2 * 1024 * 1024 });
    const page = [];
    for (const tx of result.page) {
      if (requestedBranchId && !isPayoutTransaction(tx) && !isZoneWithdrawalTransaction(tx)) continue;
      // Each source row can resolve at most one room plus one legacy request.
      // The four-row cap bounds these joins as well as source pagination.
      const branch = await resolveTransactionBranchContext(ctx, tx, branchNameById);
      if (requestedBranchId && branch.branchId !== requestedBranchId) continue;
      checkedMinorUnits(tx.amount, true);
      if (!Number.isFinite(tx.createdAt)) throw new Error("Wallet transaction timestamp requires review.");
      page.push(serializeTransaction(tx, branch));
    }
    return { ...result, page };
  },
});
