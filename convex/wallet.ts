import { query, mutation, internalMutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { stream, mergedStream } from "convex-helpers/server/stream";
import schema from "./schema";
import { Doc, Id } from "./_generated/dataModel";
import { notifySuperAdminsWithdrawalReviewNeeded, notifyZoneAdminWithdrawalRequested } from "./withdrawalNotifications";
import { requireCurrentUser, requireSelf } from "./authz";
import { assertKycFullyVerified, KYC_VERIFICATION_REQUIRED_FOR_WITHDRAWAL } from "./kycGate";
import { checkedMinorUnits, walletSum } from "./walletMoney";
import { recordMatchhaiRevenueEvent } from "./revenueAccounting";

const WALLET_HISTORY_SCAN_LIMIT = 500;

async function getWalletUserRecord(
  ctx: MutationCtx,
  userId?: Id<"users">,
  options?: { allowInternalUserId?: boolean },
) {
  // Internal financial effects name their recipient explicitly. Inherited actor
  // identity must never redirect a provider credit or venue payout to the caller.
  if (userId && options?.allowInternalUserId) {
    const user = await ctx.db.get(userId);
    if (user) return validateWalletBalances(user);
    throw new Error("Wallet user not found.");
  }
  const actor = userId ? await requireSelf(ctx, userId) : await requireCurrentUser(ctx);
  return validateWalletBalances(actor.user);
}

function validateWalletBalances(user: Doc<"users">) {
  checkedMinorUnits(user.walletBalance ?? 0, true);
  checkedMinorUnits(user.walletHeldBalance ?? 0, true);
  return user;
}

const FINANCIAL_IDENTITY_FIELDS = [
  "source", "flow", "provider", "environment", "transactionId", "receiptId", "orderRefNum", "orderRef",
  "intentId", "matchroomId", "challengeId", "side", "zoneId", "branchId",
  "bookingIntentId", "paymentIntentId", "paymentReceiptId", "merchantConfigVersion", "paymentPurpose",
  "originalHoldReference", "originalCaptureReference", "originalReference", "originalTransactionId",
] as const;

function operationIdentity(metadata: unknown, type: Doc<"walletTransactions">["type"], reference: string): string {
  const value = metadata && typeof metadata === "object" && !Array.isArray(metadata)
    ? metadata as Record<string, unknown> : {};
  // A room charge purchases the domain object once, irrespective of which
  // genuine top-up funded the wallet. Every provider deposit still retains its
  // own strict attempt identity. A second real receipt is a separate credit.
  const isRoomCharge = type === "withdrawal" && typeof value.matchroomId === "string"
    && reference === `matchroom_create:${value.matchroomId}`;
  const fields = FINANCIAL_IDENTITY_FIELDS.filter((key) => !isRoomCharge
    || !["provider", "transactionId", "orderRefNum", "orderRef", "receiptId", "paymentReceiptId"].includes(key));
  return JSON.stringify([value.currency ?? "PKR", ...fields.map((key) => value[key] ?? null)]);
}

async function findMatchingWalletOperation(
  ctx: MutationCtx, userId: Id<"users">, type: Doc<"walletTransactions">["type"],
  amount: number, reference: string, metadata: unknown,
) {
  if (!reference.trim()) throw new Error("Wallet operation requires a deterministic reference.");
  if (metadata && typeof metadata === "object" && "currency" in metadata
    && metadata.currency !== undefined && metadata.currency !== "PKR") {
    throw new Error("Wallet operations require PKR currency.");
  }
  const rows = await ctx.db.query("walletTransactions")
    .withIndex("by_reference", (q) => q.eq("reference", reference)).take(2);
  if (!rows.length) return null;
  const existing = rows[0];
  if (rows.length !== 1 || existing.userId !== userId || existing.type !== type
    || existing.status !== "completed" || existing.amount !== amount
    || operationIdentity(existing.metadata, type, reference) !== operationIdentity(metadata, type, reference)) {
    throw new Error("Wallet operation reference conflicts with an existing financial identity.");
  }
  return existing;
}

async function assertHoldRemainder(ctx: MutationCtx, userId: Id<"users">, reference: string, amount: number) {
  const holds = await ctx.db.query("walletTransactions")
    .withIndex("by_reference", (q) => q.eq("reference", reference)).take(2);
  const hold = holds[0];
  if (holds.length !== 1 || hold.userId !== userId || hold.type !== "hold" || hold.status !== "completed") {
    throw new Error("Original wallet hold is missing or does not belong to this user.");
  }
  let remaining = checkedMinorUnits(hold.amount);
  // The nested-field index also covers historical rows, without a financial backfill.
  const resolutions = await ctx.db.query("walletTransactions")
    .withIndex("by_metadata_originalHoldReference", (q) => q.eq("metadata.originalHoldReference", reference))
    .take(513);
  if (resolutions.length > 512) throw new Error("Wallet hold resolution history requires financial review.");
  for (const row of resolutions) {
    if (row.type !== "hold_capture" && row.type !== "hold_release") continue;
    if (row.userId !== userId || row.status !== "completed") throw new Error("Inconsistent wallet hold history.");
    remaining -= checkedMinorUnits(row.amount);
  }
  if (remaining < checkedMinorUnits(amount)) throw new Error("Amount exceeds the original wallet hold remainder.");
}

async function assertRefundRemainder(ctx: MutationCtx, userId: Id<"users">, amount: number, metadata: any): Promise<Id<"walletTransactions">> {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    throw new Error("Refund requires original payment evidence.");
  }
  let original: Doc<"walletTransactions"> | null = null;
  if (metadata.originalTransactionId != null) {
    const id = typeof metadata.originalTransactionId === "string"
      ? ctx.db.normalizeId("walletTransactions", metadata.originalTransactionId) : null;
    if (!id) throw new Error("Invalid original payment identifier.");
    original = await ctx.db.get(id);
    if (!original) throw new Error("Original payment is missing.");
  }
  for (const reference of [metadata.originalReference, metadata.originalCaptureReference]) {
    if (reference == null) continue;
    if (typeof reference !== "string" || !reference.trim()) throw new Error("Invalid original payment reference.");
    const matches = await ctx.db.query("walletTransactions")
      .withIndex("by_reference", (q) => q.eq("reference", reference)).take(2);
    if (matches.length !== 1 || (original && matches[0]._id !== original._id)) {
      throw new Error("Original payment reference is missing, ambiguous or conflicting.");
    }
    original = matches[0];
  }
  if (!original || original.userId !== userId || original.status !== "completed"
    || !["withdrawal", "booking_payment", "hold_capture"].includes(original.type)
    || (original.metadata?.currency != null && original.metadata.currency !== "PKR")) {
    throw new Error("Refund requires this user's completed PKR payment.");
  }
  if (metadata.originalCaptureReference != null && original.type !== "hold_capture") {
    throw new Error("Original payment is not a hold capture.");
  }
  if (metadata.originalHoldReference != null
    && metadata.originalHoldReference !== original.metadata?.originalHoldReference) {
    throw new Error("Refund original hold does not match the capture.");
  }
  let remaining = checkedMinorUnits(original.amount);
  const histories: Doc<"walletTransactions">[][] = [await ctx.db.query("walletTransactions")
    .withIndex("by_metadata_originalTransactionId", (q) => q.eq("metadata.originalTransactionId", String(original._id))).take(513)];
  if (original.reference) {
    histories.push(await ctx.db.query("walletTransactions")
      .withIndex("by_metadata_originalReference", (q) => q.eq("metadata.originalReference", original.reference)).take(513));
    histories.push(await ctx.db.query("walletTransactions")
      .withIndex("by_metadata_originalCaptureReference", (q) => q.eq("metadata.originalCaptureReference", original.reference)).take(513));
  }
  const rows = new Map(histories.flat().map((row) => [row._id, row]));
  if (histories.some((history) => history.length > 512) || rows.size > 512) {
    throw new Error("Refund history requires financial review.");
  }
  for (const row of rows.values()) {
    if (row.type !== "refund" || row.status === "failed") continue;
    const link = row.metadata;
    if (row.userId !== userId || row.status !== "completed"
      || (link?.currency != null && link.currency !== "PKR")
      || (link?.originalTransactionId != null && link.originalTransactionId !== String(original._id))
      || (link?.originalReference != null && link.originalReference !== original.reference)
      || (link?.originalCaptureReference != null && link.originalCaptureReference !== original.reference)) {
      throw new Error("Inconsistent original payment refund history.");
    }
    remaining -= checkedMinorUnits(row.amount);
    if (remaining < 0) throw new Error("Original payment was already over-refunded; financial review required.");
  }
  const externalRefunds = await ctx.db.query("paymentRefunds")
    .withIndex("by_originalWalletTransactionId", (q) => q.eq("originalWalletTransactionId", original._id)).take(513);
  if (externalRefunds.length > 512) throw new Error("Provider refund history requires financial review.");
  for (const refund of externalRefunds) {
    if (refund.kind !== "provider_original_instrument" || refund.status === "failed") continue;
    if (refund.userId !== userId || refund.originalWalletTransactionId !== original._id
      || !Number.isSafeInteger(refund.amountMinor) || refund.amountMinor <= 0) {
      throw new Error("Provider refund accounting requires financial review.");
    }
    remaining -= refund.amountMinor;
    if (remaining < 0) throw new Error("Provider and wallet refunds exceed the original payment; financial review required.");
  }
  if (remaining < checkedMinorUnits(amount)) throw new Error("Amount exceeds the original payment refund remainder.");
  return original._id;
}

export async function interruptAccountDeletionForIncomingFunds(ctx: any, user: any, reason: string) {
  const deletionStatus = String(user.accountDeletionStatus || "");
  if (!["queued", "running", "completed"].includes(deletionStatus)) return {};
  const job = user.accountDeletionJobId ? await ctx.db.get(user.accountDeletionJobId) : null;
  const wasCompleted = deletionStatus === "completed";
  const inPreflight = !wasCompleted && String(job?.stage || "").startsWith("preflight_");
  const nextStatus = inPreflight || wasCompleted ? "blocked" : "failed";
  const nextStage = wasCompleted ? "preflight_final" : String(job?.stage || user.accountDeletionStage || "preflight_basics");
  const message = `Account deletion stopped because ${reason}. Settle the balance, then retry deletion.`;
  if (job) {
    await ctx.db.patch(job._id, {
      status: nextStatus,
      stage: nextStage,
      error: message,
      updatedAt: Date.now(),
    });
  }
  return {
    ...(inPreflight && job ? {
      accountStatus: job.priorAccountStatus,
      suspendedAt: job.priorSuspendedAt,
      suspendedUntil: job.priorSuspendedUntil,
      suspensionReason: job.priorSuspensionReason,
      suspendedByAdminUserId: job.priorSuspendedByAdminUserId,
    } : {
      accountStatus: "suspended",
      suspendedUntil: null,
      suspensionReason: "account_deletion_requires_review",
    }),
    accountDeletionStatus: nextStatus,
    accountDeletionStage: nextStage,
    accountDeletionError: message,
    accountDeletionUpdatedAt: Date.now(),
  };
}

// ============================================
// WALLET QUERIES
// ============================================

// Get wallet balance for a user
export const getBalance = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const { user } = await requireCurrentUser(ctx);
    return user?.walletBalance ?? 0;
  },
});

export const getSummary = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const { user } = await requireCurrentUser(ctx);
    return {
      balance: user?.walletBalance ?? 0,
      heldBalance: user?.walletHeldBalance ?? 0,
    };
  },
});

// List wallet transactions for a user
const customerWalletMetadataValidator = v.object({
  source: v.optional(v.string()), matchroomId: v.optional(v.string()), intentId: v.optional(v.string()),
  bookingIntentId: v.optional(v.string()), zoneId: v.optional(v.string()), branchId: v.optional(v.string()),
  bankName: v.optional(v.string()), accountNumberMasked: v.optional(v.string()),
  provider: v.optional(v.string()), orderRefNum: v.optional(v.string()), providerReference: v.optional(v.string()), paymentMethod: v.optional(v.string()),
  environment: v.optional(v.literal("synthetic")), verification: v.optional(v.literal("synthetic")),
});

function knownPaymentMethod(value: unknown): string | null {
  return typeof value === "string" && ["MA", "OTC", "easypaisa", "wallet", "free"].includes(value) ? value : null;
}

function knownProvider(value: unknown): string | null {
  return typeof value === "string" && ["easypaisa", "matchhai_wallet", "mock", "payfast"].includes(value) ? value : null;
}

function safeMaskedNumber(value: unknown): string | null {
  return typeof value === "string" && /^(?:\d{2})?\*{2,15}(?:\d{2,4})?$/.test(value) ? value : null;
}

function knownPhoneSource(value: unknown): string | null {
  return typeof value === "string" && ["profile", "checkout_override"].includes(value) ? value : null;
}

function customerWalletMetadata(metadata: any) {
  const result: Record<string, string> = {};
  for (const key of ["source", "matchroomId", "intentId", "bookingIntentId", "zoneId", "branchId", "bankName", "orderRefNum", "providerReference"]) {
    if (typeof metadata?.[key] === "string" && metadata[key].length <= 256) result[key] = metadata[key];
  }
  const masked = safeMaskedNumber(metadata?.accountNumberMasked);
  if (masked) result.accountNumberMasked = masked;
  const provider = knownProvider(metadata?.provider);
  if (provider) result.provider = provider;
  if (provider === "mock" && metadata?.environment === "synthetic") result.environment = "synthetic";
  if (provider === "mock" && metadata?.verification === "synthetic") result.verification = "synthetic";
  const method = knownPaymentMethod(metadata?.paymentMethod);
  if (method) result.paymentMethod = method;
  return result;
}

const nullableHistoryString = v.union(v.string(), v.null());
const walletHistoryRowValidator = v.object({
  id: v.string(), source: v.string(), title: v.string(), kind: v.string(), status: v.string(),
  amount: v.number(), reference: nullableHistoryString, createdAt: v.number(),
  provider: nullableHistoryString, subtitle: nullableHistoryString,
  support: v.object({
    walletTransactionId: nullableHistoryString, paymentTransactionId: nullableHistoryString,
    orderRefNum: nullableHistoryString, providerReference: nullableHistoryString, callbackCount: v.number(),
    paymentStatus: nullableHistoryString, paymentKind: nullableHistoryString, paymentMethod: nullableHistoryString,
    lastError: nullableHistoryString, processedAt: v.union(v.number(), v.null()),
    checkoutPhoneMasked: nullableHistoryString, phoneSource: nullableHistoryString,
  }),
});

export const listTransactions = query({
  args: { userId: v.id("users") },
  returns: v.array(v.object({
    _id: v.id("walletTransactions"), _creationTime: v.number(), userId: v.id("users"), type: v.string(),
    amount: v.number(), status: v.string(), reference: v.optional(v.string()), metadata: customerWalletMetadataValidator, createdAt: v.number(),
  })),
  handler: async (ctx, args) => {
    const { user } = await requireCurrentUser(ctx);
    const rows = await ctx.db
      .query("walletTransactions")
      .withIndex("by_userId", (q) => q.eq("userId", user._id))
      .order("desc")
      .take(200);
    return rows.map((row) => ({
      _id: row._id, _creationTime: row._creationTime, userId: row.userId, type: row.type,
      amount: row.amount, status: row.status, reference: row.reference, createdAt: row.createdAt,
      metadata: customerWalletMetadata(row.metadata),
    }));
  },
});

function buildWalletHistoryRows(walletRows: any[], paymentRows: any[]) {
  const paymentByReference = new Map<string, any>();
  for (const row of paymentRows) {
    paymentByReference.set(`easypaisa:${row.orderRefNum}`, row);
  }

  const consumedPaymentIds = new Set<string>();

  const historyFromWallet = walletRows.map((row) => {
    const metadata = (row.metadata || {}) as Record<string, any>;
    const linkedPayment = row.reference ? paymentByReference.get(row.reference) : null;
    if (linkedPayment?._id) {
      consumedPaymentIds.add(String(linkedPayment._id));
    }

    let title = "Wallet transaction";
    if (row.type === "deposit") title = "Wallet top-up";
    if (metadata.source === "matchroom_completion_payout") title = "Venue payout";
    if (row.type === "withdrawal") title = "Wallet payment";
    if (row.type === "booking_payment") title = "Booking payment";
    if (row.type === "refund") title = "Wallet refund";
    if (row.type === "hold") title = "Reserved for booking";
    if (row.type === "hold_release") title = "Booking reservation released";
    if (row.type === "hold_capture") title = "Booking payment captured";
    if (metadata.source === "booking_cancellation_charge") {
      title = metadata.flow === "booking_cancellation_charge"
        ? "Matchhai cancellation charge"
        : "Booking contribution returned";
    }
    if (metadata.provider === "mock") title = row.type === "deposit" ? "Simulated wallet top-up" : "Simulated wallet transaction";

    return {
      id: `wallet:${String(row._id)}`,
      source: "wallet",
      title,
      kind: row.type,
      status: row.status,
      amount: row.amount,
      reference: row.reference || null,
      createdAt: row.createdAt,
      provider: knownProvider(linkedPayment?.provider || metadata.provider),
      subtitle: metadata.source === "booking_cancellation_charge"
        ? metadata.flow === "booking_cancellation_charge"
          ? "10% voluntary cancellation charge retained by Matchhai; venue receives PKR 0."
          : "90% of the held booking contribution returned to your wallet."
        : metadata.provider === "mock" ? "Test funds" : knownPaymentMethod(metadata.paymentMethod),
      support: {
        walletTransactionId: String(row._id),
        paymentTransactionId: linkedPayment ? String(linkedPayment._id) : metadata.transactionId || null,
        orderRefNum: linkedPayment?.orderRefNum || metadata.orderRefNum || null,
        providerReference: linkedPayment?.providerReference || metadata.providerReference || null,
        callbackCount: linkedPayment?.callbackCount || 0,
        paymentStatus: linkedPayment?.status || null,
        paymentKind: linkedPayment?.kind || null,
        paymentMethod: knownPaymentMethod(linkedPayment?.paymentMethod || metadata.paymentMethod),
        lastError: linkedPayment?.lastError ? "payment_sync_issue" : null,
        processedAt: linkedPayment?.processedAt || null,
        checkoutPhoneMasked: safeMaskedNumber(linkedPayment?.providerPayload?.checkoutContext?.checkoutPhoneMasked),
        phoneSource: knownPhoneSource(linkedPayment?.providerPayload?.checkoutContext?.phoneSource),
      },
    };
  });

  const historyFromPayments = paymentRows
    .filter((row) => !consumedPaymentIds.has(String(row._id)))
    .map((row) => ({
      id: `payment:${String(row._id)}`,
      source: "payment",
      title: row.kind === "wallet_topup" ? "Wallet top-up" : "Booking payment",
      kind: row.kind,
      status: row.status,
      amount: row.amount,
      reference: row.orderRefNum,
      createdAt: row.createdAt,
      provider: knownProvider(row.provider),
      subtitle: knownPaymentMethod(row.paymentMethod),
      support: {
        walletTransactionId: null,
        paymentTransactionId: String(row._id),
        orderRefNum: row.orderRefNum,
        providerReference: row.providerReference || null,
        callbackCount: row.callbackCount || 0,
        paymentStatus: row.status,
        paymentKind: row.kind,
        paymentMethod: knownPaymentMethod(row.paymentMethod),
        lastError: row.lastError ? "payment_sync_issue" : null,
        processedAt: row.processedAt || null,
        checkoutPhoneMasked: safeMaskedNumber(row.providerPayload?.checkoutContext?.checkoutPhoneMasked),
        phoneSource: knownPhoneSource(row.providerPayload?.checkoutContext?.phoneSource),
      },
    }));

  return [...historyFromWallet, ...historyFromPayments].sort(
    (a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0),
  );
}

function matchesWalletHistoryFilters(row: any, filters?: any) {
  if (!filters) return true;
  const type = String(filters.type || "all");
  if (type !== "all") {
    const kind = String(row.kind || "");
    const source = String(row.source || "");
    const mappedType =
      source === "payment" && kind === "wallet_topup" ? "topup"
      : kind === "deposit" ? "topup"
      : kind === "booking_payment" ? "booking_payment"
      : kind === "hold" ? "hold"
      : ["refund"].includes(kind) ? "refund"
      : ["hold_release", "hold_capture"].includes(kind) ? "release_capture"
      : kind === "withdrawal" ? "withdrawal"
      : kind;
    if (mappedType !== type) return false;
  }
  const status = String(filters.status || "all");
  if (status !== "all") {
    const rawStatus = String(row.status || "");
    const mappedStatus =
      rawStatus === "paid" || rawStatus === "completed" ? "successful"
      : rawStatus === "created" || rawStatus === "redirected" || rawStatus === "token_received" ? "pending"
      : rawStatus;
    if (mappedStatus !== status) return false;
  }

  const createdAt = Number(row.createdAt || 0);
  const dateRange = String(filters.dateRange || "all");
  if (dateRange !== "all") {
    const now = Date.now();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStart = today.getTime();
    if (dateRange === "today" && createdAt < todayStart) return false;
    if (dateRange === "last_7_days" && createdAt < now - 7 * 24 * 60 * 60 * 1000) return false;
    if (dateRange === "last_30_days" && createdAt < now - 30 * 24 * 60 * 60 * 1000) return false;
  }

  const amount = Math.abs(Number(row.amount || 0));
  const amountRange = String(filters.amountRange || "all");
  if (amountRange === "under_500" && !(amount < 500)) return false;
  if (amountRange === "500_2000" && !(amount >= 500 && amount <= 2000)) return false;
  if (amountRange === "2000_5000" && !(amount > 2000 && amount <= 5000)) return false;
  if (amountRange === "above_5000" && !(amount > 5000)) return false;
  return true;
}

export const listHistory = query({
  args: { userId: v.id("users") },
  returns: v.array(walletHistoryRowValidator),
  handler: async (ctx, args) => {
    const { user } = await requireCurrentUser(ctx);
    const [walletRows, paymentRows] = await Promise.all([
      ctx.db
        .query("walletTransactions")
        .withIndex("by_userId", (q) => q.eq("userId", user._id))
        .order("desc")
        .take(WALLET_HISTORY_SCAN_LIMIT + 1),
      ctx.db
        .query("paymentTransactions")
        .withIndex("by_userId_and_provider_and_createdAt", (q) => q.eq("userId", user._id).eq("provider", "easypaisa"))
        .order("desc")
        .take(WALLET_HISTORY_SCAN_LIMIT + 1),
    ]);

    if (walletRows.length > WALLET_HISTORY_SCAN_LIMIT || paymentRows.length > WALLET_HISTORY_SCAN_LIMIT) {
      throw new Error("Wallet history exceeds the legacy array limit. Use the paged history endpoint.");
    }
    return buildWalletHistoryRows(walletRows, paymentRows);
  },
});

export const listHistoryPage = query({
  args: {
    userId: v.id("users"),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
    filters: v.optional(v.object({
      type: v.optional(v.string()),
      status: v.optional(v.string()),
      dateRange: v.optional(v.string()),
      amountRange: v.optional(v.string()),
    })),
  },
  returns: v.object({ page: v.array(walletHistoryRowValidator), isDone: v.boolean(), continueCursor: nullableHistoryString, total: v.number(), truncated: v.boolean(), limitation: v.string() }),
  handler: async (ctx, args) => {
    const { user } = await requireCurrentUser(ctx);
    const limit = Math.max(1, Math.min(50, Math.floor(Number(args.limit || 20))));
    const offset = Math.max(0, Number(args.cursor || 0) || 0);
    const [walletRows, paymentRows] = await Promise.all([
      ctx.db
        .query("walletTransactions")
        .withIndex("by_userId_and_createdAt", (q) => q.eq("userId", user._id))
        .order("desc")
        .take(WALLET_HISTORY_SCAN_LIMIT + 1),
      ctx.db
        .query("paymentTransactions")
        .withIndex("by_userId_and_provider_and_createdAt", (q) => q.eq("userId", user._id).eq("provider", "easypaisa"))
        .order("desc")
        .take(WALLET_HISTORY_SCAN_LIMIT + 1),
    ]);
    const truncated = walletRows.length > WALLET_HISTORY_SCAN_LIMIT || paymentRows.length > WALLET_HISTORY_SCAN_LIMIT;
    const rows = buildWalletHistoryRows(
      walletRows.slice(0, WALLET_HISTORY_SCAN_LIMIT),
      paymentRows.slice(0, WALLET_HISTORY_SCAN_LIMIT),
    )
      .filter((row) => matchesWalletHistoryFilters(row, args.filters));
    const page = rows.slice(offset, offset + limit);
    const nextOffset = offset + page.length;
    return {
      page,
      isDone: nextOffset >= rows.length,
      continueCursor: nextOffset >= rows.length ? null : String(nextOffset),
      total: rows.length,
      truncated,
      limitation: truncated
        ? `History is limited to the most recent ${WALLET_HISTORY_SCAN_LIMIT} records per source.`
        : "walletTransactions and paymentTransactions are merged after user-scoped reads to preserve existing transaction semantics.",
    };
  },
});

// Complete traversal uses index keys (including the implicit creation time and
// document ID), never a numeric offset into a moving, truncated collection.
const completeHistoryFilters = v.object({
  type: v.optional(v.string()), status: v.optional(v.string()),
  dateRange: v.optional(v.string()), amountRange: v.optional(v.string()),
});
type HistorySource = { source: "wallet"; row: Doc<"walletTransactions"> }
  | { source: "payment"; row: Doc<"paymentTransactions"> };

export const listCompleteHistoryPage = query({
  args: { userId: v.id("users"), limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())), filters: v.optional(completeHistoryFilters) },
  returns: v.object({ page: v.array(walletHistoryRowValidator), isDone: v.boolean(), continueCursor: nullableHistoryString }),
  handler: async (ctx, args) => {
    const { user } = await requireSelf(ctx, args.userId);
    const limit = args.limit ?? 20;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new Error("Invalid history page size.");
    const filters = { type: args.filters?.type || "all", status: args.filters?.status || "all",
      dateRange: args.filters?.dateRange || "all", amountRange: args.filters?.amountRange || "all" };
    const filterKey = JSON.stringify(filters);
    let cursor: string | null = null;
    if (args.cursor != null) {
      try {
        if (args.cursor.length > 2048) throw new Error();
        const saved = JSON.parse(args.cursor);
        const key = JSON.parse(saved.key);
        if (saved.version !== 1 || saved.owner !== user._id || saved.filters !== filterKey
          || !Array.isArray(key) || key.length !== 3
          || !Number.isFinite(key[0]) || !Number.isFinite(key[1]) || typeof key[2] !== "string"
          || !(ctx.db.normalizeId("walletTransactions", key[2]) || ctx.db.normalizeId("paymentTransactions", key[2]))) throw new Error();
        cursor = saved.key;
      } catch { throw new Error("Invalid history cursor. Refresh history."); }
    }
    const wallet = stream(ctx.db, schema).query("walletTransactions")
      .withIndex("by_userId_and_createdAt", q => q.eq("userId", user._id)).order("desc")
      .map<HistorySource>(async row => ({ source: "wallet", row }));
    const payments = stream(ctx.db, schema).query("paymentTransactions")
      .withIndex("by_userId_and_provider_and_createdAt", q => q.eq("userId", user._id).eq("provider", "easypaisa"))
      .order("desc").map<HistorySource>(async row => ({ source: "payment", row }));
    const rows = mergedStream([wallet, payments], ["createdAt", "_creationTime", "_id"])
      .map(async item => {
        if (item.source === "payment") {
          // Suppress linked attempts even when the ledger row is on another page.
          const linked = await ctx.db.query("walletTransactions")
            .withIndex("by_userId_and_reference", q => q.eq("userId", user._id).eq("reference", `easypaisa:${item.row.orderRefNum}`)).first();
          if (linked) return null;
        }
        const row = item.source === "wallet" ? buildWalletHistoryRows([item.row], [])[0] : buildWalletHistoryRows([], [item.row])[0];
        return matchesWalletHistoryFilters(row, filters) ? { item, row } : null;
      });
    // At most six consumed source rows + one merge lookahead. Lookups happen
    // after merging, and only once per consumed row (dedup OR enrichment).
    // The byte budget counts source documents; the row cap also bounds large
    // legacy metadata/payload lookups. Short/empty pages still have a cursor.
    const result = await rows.paginate({ numItems: limit, cursor, maximumRowsRead: 6, maximumBytesRead: 1024 * 1024 });
    const page = await Promise.all(result.page.map(async ({ item, row }) => {
      if (item.source !== "wallet" || !item.row.reference?.startsWith("easypaisa:")) return row;
      const orderRefNum = item.row.reference.slice("easypaisa:".length);
      const payment = await ctx.db.query("paymentTransactions")
        .withIndex("by_userId_and_provider_and_orderRefNum", q => q.eq("userId", user._id).eq("provider", "easypaisa")
          .eq("orderRefNum", orderRefNum)).first();
      return buildWalletHistoryRows([item.row], payment ? [payment] : [])[0];
    }));
    return { page, isDone: result.isDone, continueCursor: result.isDone ? null
      : JSON.stringify({ version: 1, owner: user._id, filters: filterKey, key: result.continueCursor }) };
  },
});

export const createZoneWithdrawalTransaction = mutation({
  args: {
    userId: v.id("users"),
    zoneId: v.optional(v.string()),
    branchId: v.string(),
    branchName: v.string(),
    amount: v.number(),
    bankName: v.string(),
    accountNumberMasked: v.string(),
    accountNumberLast4: v.string(),
    // Full payout account number. Persisted so the Super Admin who executes the
    // bank transfer can read it on the review screen (Super-Admin-only surfaces).
    // Never returned on zone/player-facing queries.
    accountNumberFull: v.optional(v.string()),
    ownerName: v.optional(v.string()),
    ownerEmail: v.optional(v.string()),
    venueName: v.optional(v.string()),
    requestKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.amount <= 0) {
      throw new Error("Withdrawal amount must be positive.");
    }
    checkedMinorUnits(args.amount);

    const actor = await requireSelf(ctx, args.userId);
    const user = actor.user;
    assertKycFullyVerified(user, KYC_VERIFICATION_REQUIRED_FOR_WITHDRAWAL);
    validateWalletBalances(user);
    const zone = args.zoneId
      ? await ctx.db.get(args.zoneId as Id<"zones">)
      : await ctx.db
          .query("zones")
          .withIndex("by_ownerUid", (q: any) => q.eq("ownerUid", user._id))
          .unique();
    if (!zone || String(zone.ownerUid || "") !== String(user._id)) {
      throw new Error("Not authorized.");
    }
    const branch = Array.isArray((zone as any).branches)
      ? (zone as any).branches.find((candidate: any, index: number) => {
          const id = String(candidate?.id || candidate?.branchId || `branch_${index + 1}`).trim();
          return id === String(args.branchId || "").trim();
        })
      : null;
    if (!branch) {
      throw new Error("Branch not found.");
    }
    const safeBranchName = String(
      branch.branchDisplayName ||
      branch.name ||
      branch.areaLabel ||
      args.branchName ||
      "Branch",
    ).trim();
    const walletBalance = Number(user.walletBalance || 0);
    const amount = args.amount;
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("Withdrawal amount must be positive.");
    }
    const accountNumberFull = String(args.accountNumberFull || "").trim().replace(/[^0-9 -]/g, "");
    const compactAccountNumber = accountNumberFull.replace(/[\s-]/g, "");
    if (compactAccountNumber.length < 6 || compactAccountNumber.length > 34) {
      throw new Error("Please enter a valid account number.");
    }
    const accountNumberLast4 = compactAccountNumber.slice(-4);
    const accountNumberMasked = `${"*".repeat(Math.max(2, compactAccountNumber.length - 4))}${accountNumberLast4}`;

    const now = Date.now();
    const suppliedRequestKey = String(args.requestKey || "").trim();
    if (suppliedRequestKey && !/^[A-Za-z0-9:_-]{16,160}$/.test(suppliedRequestKey)) {
      throw new Error("Withdrawal request identifier is invalid. Please reopen the form and try again.");
    }
    if (!suppliedRequestKey) {
      const recentWithdrawals = await ctx.db
        .query("walletTransactions")
        .withIndex("by_userId_and_createdAt", (q) => q.eq("userId", user._id).gte("createdAt", now - 10 * 60 * 1000))
        .order("desc")
        .take(101);
      if (recentWithdrawals.length > 100) {
        throw new Error("Please reopen the withdrawal form to obtain a request identifier.");
      }
      const recentDuplicate = recentWithdrawals.find((transaction: any) => {
        const metadata = transaction.metadata || {};
        const matchesLegacyIdentity = transaction.type === "withdrawal"
          && transaction.status === "pending"
          && Number(transaction.createdAt || 0) >= now - 10 * 60 * 1000
          && Number(transaction.amount) === amount
          && String(metadata.zoneId || "") === String(zone._id)
          && String(metadata.branchId || "") === String(args.branchId)
          && String(metadata.bankName || "") === String(args.bankName || "").trim().slice(0, 80)
          && String(metadata.accountNumberLast4 || "") === accountNumberLast4;
        if (matchesLegacyIdentity && !metadata.accountNumberFull) {
          throw new Error("An existing withdrawal requires destination review before retrying.");
        }
        return matchesLegacyIdentity
          && String(metadata.accountNumberFull || "").replace(/[\s-]/g, "") === compactAccountNumber;
      });
      if (recentDuplicate) {
        const metadata: any = recentDuplicate.metadata || {};
        return {
          reference: String(recentDuplicate.reference),
          createdAt: recentDuplicate.createdAt,
          walletBalance,
          amount,
          bankName: String(metadata.bankName || ""),
          accountNumberMasked: String(metadata.accountNumberMasked || accountNumberMasked),
          branchId: String(metadata.branchId || args.branchId),
          branchName: String(metadata.branchName || safeBranchName),
          ownerName: metadata.ownerName || user.fullName || user.username || null,
          ownerEmail: metadata.ownerEmail || user.email || null,
          venueName: metadata.venueName || zone.venueBrandName || zone.name || null,
          zoneId: String(zone._id),
        };
      }
    }
    const legacyFingerprint = [
      String(zone._id),
      String(args.branchId),
      String(amount),
      String(args.bankName || "").trim().slice(0, 80),
      compactAccountNumber,
    ].join("|");
    let legacyHash = 2166136261;
    for (let index = 0; index < legacyFingerprint.length; index += 1) {
      legacyHash ^= legacyFingerprint.charCodeAt(index);
      legacyHash = Math.imul(legacyHash, 16777619);
    }
    const requestKey = suppliedRequestKey
      || `legacy_${Math.floor(now / (10 * 60 * 1000))}_${(legacyHash >>> 0).toString(36)}`;
    const reference = `zone_withdrawal:${String(user._id)}:${requestKey}`;
    const existingRows = await ctx.db
      .query("walletTransactions")
      .withIndex("by_reference", (q) => q.eq("reference", reference))
      .take(2);
    const existing = existingRows[0];
    if (existing) {
      const metadata: any = existing.metadata || {};
      const matchesRequest =
        existingRows.length === 1
        && existing.type === "withdrawal"
        && metadata.source === "zone_admin_withdrawal_request"
        && String(existing.userId) === String(user._id)
        && Number(existing.amount) === amount
        && String(metadata.zoneId || "") === String(zone._id)
        && String(metadata.branchId || "") === String(args.branchId)
        && String(metadata.bankName || "") === String(args.bankName || "").trim().slice(0, 80)
        && String(metadata.accountNumberLast4 || "") === accountNumberLast4
        && String(metadata.accountNumberFull || "").replace(/[\s-]/g, "") === compactAccountNumber;
      if (!matchesRequest) {
        throw new Error("This withdrawal request identifier was already used with different details.");
      }
      return {
        reference,
        createdAt: existing.createdAt,
        walletBalance,
        amount,
        bankName: String(metadata.bankName || ""),
        accountNumberMasked: String(metadata.accountNumberMasked || accountNumberMasked),
        branchId: String(metadata.branchId || args.branchId),
        branchName: String(metadata.branchName || safeBranchName),
        ownerName: metadata.ownerName || user.fullName || user.username || null,
        ownerEmail: metadata.ownerEmail || user.email || null,
        venueName: metadata.venueName || zone.venueBrandName || zone.name || null,
        zoneId: String(zone._id),
      };
    }
    if (walletBalance < amount) {
      throw new Error("Withdrawal amount cannot exceed wallet balance.");
    }
    const newBalance = walletSum(walletBalance, -amount);
    await ctx.db.patch(user._id, {
      walletBalance: newBalance,
      updatedAt: now,
    });
    const withdrawalId = await ctx.db.insert("walletTransactions", {
      userId: user._id,
      type: "withdrawal",
      amount,
      status: "pending",
      reference,
      metadata: {
        source: "zone_admin_withdrawal_request",
        zoneId: String(zone._id),
        branchId: args.branchId,
        branchName: safeBranchName,
        bankName: String(args.bankName || "").trim().slice(0, 80),
        accountNumberMasked,
        accountNumberLast4,
        accountNumberFull,
        ownerName: user.fullName || user.username || null,
        ownerEmail: user.email || null,
        venueName: zone.venueBrandName || zone.name || null,
        fundsReservedAt: now,
      },
      createdAt: now,
    });

    await notifySuperAdminsWithdrawalReviewNeeded(ctx, { withdrawalId });
    await notifyZoneAdminWithdrawalRequested(ctx, { withdrawalId, zoneAdminUserId: user._id });

    return {
      reference,
      createdAt: now,
      walletBalance: newBalance,
      amount,
      bankName: String(args.bankName || "").trim().slice(0, 80),
      accountNumberMasked,
      branchId: args.branchId,
      branchName: safeBranchName,
      ownerName: user.fullName || user.username || null,
      ownerEmail: user.email || null,
      venueName: zone.venueBrandName || zone.name || null,
      zoneId: String(zone._id),
    };
  },
});


// ============================================
// WALLET MUTATIONS
// ============================================

type AddFundsArgs = { amount: number; userId?: Id<"users">; reference: string; metadata?: any };

// Shared transaction-local wallet credit primitive. Receipt application calls
// this directly so the balance, ledger, receipt, attempt, and payment event all
// commit or roll back in the same Convex mutation.
export async function addFundsInTransaction(ctx: MutationCtx, args: AddFundsArgs): Promise<{ newBalance: number }> {
  checkedMinorUnits(args.amount);
  const reference = String(args.reference || "").trim();
  if (!reference) throw new Error("addFunds requires a non-empty deterministic reference for idempotency.");
  const user = await getWalletUserRecord(ctx, args.userId, { allowInternalUserId: true });
  const existing = await findMatchingWalletOperation(ctx, user._id, "deposit", args.amount, reference, args.metadata);
  if (existing) return { newBalance: user.walletBalance ?? 0 };

  const currentBalance = user.walletBalance ?? 0;
  const newBalance = walletSum(currentBalance, args.amount);
  const now = Date.now();
  const deletionPatch = await interruptAccountDeletionForIncomingFunds(ctx, user, "new wallet funds arrived");
  await ctx.db.patch(user._id, { walletBalance: newBalance, ...deletionPatch, updatedAt: now });
  const walletTransactionId = await ctx.db.insert("walletTransactions", { userId: user._id, type: "deposit",
    amount: args.amount, status: "completed", reference, metadata: args.metadata, createdAt: now });
  if (args.metadata?.source === "matchroom_completion_payout") {
    const grossMinor = checkedMinorUnits(Number(args.metadata.grossAmount));
    const commissionMinor = checkedMinorUnits(Number(args.metadata.platformShareAmount), true);
    const matchroomId = ctx.db.normalizeId("matchrooms", String(args.metadata.matchroomId || ""));
    if (!matchroomId) throw new Error("Payout revenue event is missing a valid matchroom reference.");
    if (commissionMinor > grossMinor) throw new Error("Payout commission exceeds the verified gross amount.");
    await recordMatchhaiRevenueEvent(ctx, { idempotencyKey: `commission_recognized:${reference}`,
      eventType: "commission_recognized", amountMinor: commissionMinor, matchroomId,
      sourceReference: reference, walletTransactionId, originalPayoutReference: reference, createdAt: now });
  }
  return { newBalance };
}

// Add funds to wallet (manual top-up)
export const addFunds = internalMutation({
  args: {
    amount: v.number(),
    userId: v.optional(v.id("users")),
    // P1: reference is now REQUIRED for every money-moving credit. addFunds is
    // only idempotent when a deterministic reference is supplied (dedupe via the
    // walletTransactions.by_reference index). A missing reference previously fell
    // back to "manual_topup", which is NOT unique and could double-credit on
    // retry. Callers must pass a stable, deterministic reference
    // (e.g. easypaisa:<orderRef>, venue_payout:<matchroomId>).
    reference: v.string(),
    metadata: v.optional(v.any()),
  },
  returns: v.object({ newBalance: v.number() }),
  handler: addFundsInTransaction,
});

export const holdFunds = internalMutation({
  args: {
    amount: v.number(),
    userId: v.optional(v.id("users")),
    reference: v.string(),
    metadata: v.optional(v.any()),
  },
  returns: v.object({ newBalance: v.number(), heldBalance: v.number(), alreadyApplied: v.boolean() }),
  handler: async (ctx, args) => {
    checkedMinorUnits(args.amount);

    const user = await getWalletUserRecord(ctx, args.userId, { allowInternalUserId: true });
    const existing = await findMatchingWalletOperation(ctx, user._id, "hold", args.amount, args.reference, args.metadata);
    if (existing) {
      return {
        newBalance: Number(user.walletBalance || 0),
        heldBalance: Number(user.walletHeldBalance || 0),
        alreadyApplied: true,
      };
    }

    const currentBalance = Number(user.walletBalance || 0);
    const currentHeldBalance = Number(user.walletHeldBalance || 0);
    if (!Number.isFinite(currentBalance) || currentBalance < args.amount) {
      throw new Error("Insufficient wallet balance. Please add funds from Wallet.");
    }
    const newBalance = walletSum(currentBalance, -args.amount);
    const heldBalance = walletSum(currentHeldBalance, args.amount);

    const now = Date.now();
    await ctx.db.patch(user._id, {
      walletBalance: newBalance,
      walletHeldBalance: heldBalance,
      updatedAt: now,
    });

    await ctx.db.insert("walletTransactions", {
      userId: user._id,
      type: "hold",
      amount: args.amount,
      status: "completed",
      reference: args.reference,
      metadata: args.metadata,
      createdAt: now,
    });
    return {
      newBalance,
      heldBalance,
      alreadyApplied: false,
    };
  },
});

// A verified PayFast booking receipt funds this hold directly. It must not be
// represented as a customer wallet deposit: the provider funds the booking
// reservation, while the receipt remains the source of payment evidence.
export async function holdPayFastBookingReceiptFundsInTransaction(
  ctx: MutationCtx,
  args: { receiptId: Id<"paymentReceipts">; userId: Id<"users">; intentId: Id<"bookingIntents">;
    amount: number; reference: string; metadata?: Record<string, unknown> },
) {
    checkedMinorUnits(args.amount);
    const receipt = await ctx.db.get("paymentReceipts", args.receiptId);
    const intent = await ctx.db.get("bookingIntents", args.intentId);
    if (!receipt || receipt.provider !== "payfast") throw new Error("PayFast booking hold requires a provider receipt.");
    const paymentIntent = await ctx.db.get("paymentIntents", receipt.intentId);
    const attempt = await ctx.db.get("paymentTransactions", receipt.attemptId);
    const ipnEvidence = await ctx.db.get("payfastIpnInbox", receipt.verificationEvidenceId);
    const tokenEvent = receipt.environment === "sandbox" ? await ctx.db.get("paymentEvents", receipt.tokenIssueEventId) : null;
    const financialReview = receipt.environment === "production"
      ? await ctx.db.get("payfastFinancialReviews", receipt.reconciliationEvidenceId)
      : null;
    const sandboxEvidenceValid = receipt.environment !== "sandbox"
      || Boolean(tokenEvent && tokenEvent.kind === "payfast_token_issued" && tokenEvent.attemptId === attempt?._id);
    const productionEvidenceValid = receipt.environment !== "production"
      || Boolean(financialReview && financialReview.attemptId === attempt?._id
        && financialReview.intentId === paymentIntent?._id && financialReview.inboxId === ipnEvidence?._id
        && financialReview.transactionId === receipt.providerTransactionId
        && financialReview.amountMinor === receipt.amountMinor && financialReview.currency === "PKR"
        && financialReview.merchantId === "795495" && receipt.merchantId === "795495");
    if (!receipt || receipt.provider !== "payfast" || !["sandbox", "production"].includes(receipt.environment)
      || receipt.verification !== "payfast_ipn" || receipt.outcome !== "paid"
      || receipt.applicationState !== "pending" || receipt.fulfillmentState !== "pending"
      || receipt.userId !== args.userId || receipt.amountMinor !== Math.round(args.amount * 100)
      || !intent || intent.createdByUid !== args.userId || !paymentIntent || !attempt || !ipnEvidence
      || paymentIntent.userId !== args.userId || paymentIntent.purpose.kind !== "booking_intent"
      || paymentIntent.purpose.bookingIntentId !== intent._id || paymentIntent.quote.source !== "booking_intent"
      || paymentIntent.quote.bookingIntentId !== intent._id || paymentIntent.quote.matchroomId !== intent.matchroomId
      || paymentIntent.quote.amountMinor !== receipt.amountMinor || paymentIntent.quote.currency !== "PKR"
      || attempt.paymentIntentId !== paymentIntent._id || attempt.userId !== args.userId
      || attempt.status !== "paid" || attempt.receiptId !== receipt._id || attempt.amountMinor !== receipt.amountMinor
      || attempt.environment !== receipt.environment || attempt.currency !== "PKR"
      || ipnEvidence.environment !== receipt.environment || ipnEvidence.state !== "verified" || ipnEvidence.attemptId !== attempt._id
      || ipnEvidence.transactionId !== receipt.providerTransactionId || !sandboxEvidenceValid || !productionEvidenceValid) {
      throw new Error("PayFast booking hold requires verified matching receipt evidence.");
    }

    const rows = await ctx.db.query("walletTransactions").withIndex("by_reference", (q) => q.eq("reference", args.reference)).take(2);
    if (rows.length > 1) throw new Error("PayFast booking hold identity requires review.");
    const existing = rows[0];
    if (existing) {
      if (existing.userId !== args.userId || existing.type !== "hold" || existing.status !== "completed"
        || existing.amount !== args.amount || existing.metadata?.paymentReceiptId !== String(receipt._id)
        || existing.metadata?.intentId !== String(intent._id)) throw new Error("PayFast booking hold conflicts with existing ledger history.");
      const [user, resolutions] = await Promise.all([
        ctx.db.get("users", args.userId),
        ctx.db.query("walletTransactions").withIndex("by_metadata_originalHoldReference",
          (q) => q.eq("metadata.originalHoldReference", args.reference)).take(2),
      ]);
      if (!user || checkedMinorUnits(Number(user.walletHeldBalance || 0), true) < checkedMinorUnits(args.amount)
        || resolutions.length) throw new Error("PayFast booking hold history requires review.");
      return { walletTransactionId: existing._id, alreadyApplied: true };
    }
    const user = await ctx.db.get("users", args.userId);
    if (!user) throw new Error("Booking payer profile not found.");
    const heldBalance = Number(user.walletHeldBalance || 0);
    if (!Number.isFinite(heldBalance) || heldBalance < 0) throw new Error("Wallet held balance requires review.");
    await ctx.db.patch(user._id, { walletHeldBalance: walletSum(heldBalance, args.amount), updatedAt: Date.now() });
    const walletTransactionId = await ctx.db.insert("walletTransactions", {
      userId: user._id, type: "hold", amount: args.amount, status: "completed", reference: args.reference,
      metadata: { ...(args.metadata || {}), source: "booking_intent_payfast_receipt_hold", provider: "payfast",
        paymentReceiptId: String(receipt._id), intentId: String(intent._id) }, createdAt: Date.now(),
    });
    return { walletTransactionId, alreadyApplied: false };
}

export const holdPayFastBookingReceiptFunds = internalMutation({
  args: { receiptId: v.id("paymentReceipts"), userId: v.id("users"), intentId: v.id("bookingIntents"),
    amount: v.number(), reference: v.string(), metadata: v.optional(v.any()) },
  returns: v.object({ walletTransactionId: v.id("walletTransactions"), alreadyApplied: v.boolean() }),
  handler: holdPayFastBookingReceiptFundsInTransaction,
});

export const releaseHeldFunds = internalMutation({
  args: {
    amount: v.number(),
    userId: v.optional(v.id("users")),
    reference: v.string(),
    originalHoldReference: v.string(),
    metadata: v.optional(v.any()),
  },
  returns: v.object({ newBalance: v.number(), heldBalance: v.number(), alreadyApplied: v.boolean() }),
  handler: async (ctx, args) => {
    checkedMinorUnits(args.amount);

    const user = await getWalletUserRecord(ctx, args.userId, { allowInternalUserId: true });
    const metadata = { ...(args.metadata || {}), originalHoldReference: args.originalHoldReference };
    const existing = await findMatchingWalletOperation(ctx, user._id, "hold_release", args.amount, args.reference, metadata);
    if (existing) {
      return {
        newBalance: Number(user.walletBalance || 0),
        heldBalance: Number(user.walletHeldBalance || 0),
        alreadyApplied: true,
      };
    }

    await assertHoldRemainder(ctx, user._id, args.originalHoldReference, args.amount);
    const currentBalance = Number(user.walletBalance || 0);
    const currentHeldBalance = Number(user.walletHeldBalance || 0);
    if (!Number.isFinite(currentHeldBalance) || currentHeldBalance < args.amount) {
      throw new Error("Insufficient held wallet balance.");
    }
    const newBalance = walletSum(currentBalance, args.amount);
    const heldBalance = walletSum(currentHeldBalance, -args.amount);

    const now = Date.now();
    const deletionPatch = await interruptAccountDeletionForIncomingFunds(ctx, user, "held funds were released");
    await ctx.db.patch(user._id, {
      walletBalance: newBalance,
      walletHeldBalance: heldBalance,
      ...deletionPatch,
      updatedAt: now,
    });

    await ctx.db.insert("walletTransactions", {
      userId: user._id,
      type: "hold_release",
      amount: args.amount,
      status: "completed",
      reference: args.reference,
      metadata,
      createdAt: now,
    });

    return {
      newBalance,
      heldBalance,
      alreadyApplied: false,
    };
  },
});

export const settleBookingCancellationCharge = internalMutation({
  args: {
    amount: v.number(),
    charge: v.number(),
    userId: v.id("users"),
    reference: v.string(),
    originalHoldReference: v.string(),
    matchroomId: v.id("matchrooms"),
    intentId: v.id("bookingIntents"),
  },
  returns: v.object({ returnedAmount: v.number(), charge: v.number(), alreadyApplied: v.boolean() }),
  handler: async (ctx, args) => {
    checkedMinorUnits(args.amount);
    checkedMinorUnits(args.charge);
    if (args.amount <= 0 || args.charge <= 0 || args.charge >= args.amount) {
      throw new Error("Cancellation settlement amounts are invalid.");
    }
    const user = await getWalletUserRecord(ctx, args.userId, { allowInternalUserId: true });
    const returnedAmount = args.amount - args.charge;
    const common = {
      source: "booking_cancellation_charge",
      currency: "PKR",
      matchroomId: String(args.matchroomId),
      intentId: String(args.intentId),
      originalHoldReference: args.originalHoldReference,
      originalContribution: args.amount,
      cancellationRatePercent: 10,
      cancellationCharge: args.charge,
      returnedAmount,
      revenueClassification: "matchhai_cancellation_revenue",
      venueAllocation: 0,
    };
    const releaseReference = `${args.reference}:return`;
    const chargeReference = `${args.reference}:charge`;
    const releaseMetadata = { ...common, flow: "booking_cancellation_return" };
    const chargeMetadata = { ...common, flow: "booking_cancellation_charge" };
    const existingRelease = await findMatchingWalletOperation(
      ctx, user._id, "hold_release", returnedAmount, releaseReference, releaseMetadata,
    );
    const existingCharge = await findMatchingWalletOperation(
      ctx, user._id, "hold_capture", args.charge, chargeReference, chargeMetadata,
    );
    if (existingRelease || existingCharge) {
      if (!existingRelease || !existingCharge) {
        throw new Error("Cancellation settlement history is inconsistent and requires financial review.");
      }
      return { returnedAmount, charge: args.charge, alreadyApplied: true };
    }

    await assertHoldRemainder(ctx, user._id, args.originalHoldReference, args.amount);
    const heldBalance = Number(user.walletHeldBalance || 0);
    if (!Number.isFinite(heldBalance) || heldBalance < args.amount) {
      throw new Error("Insufficient held wallet balance for cancellation settlement.");
    }
    const balance = walletSum(Number(user.walletBalance || 0), returnedAmount);
    const nextHeldBalance = walletSum(heldBalance, -args.amount);
    const now = Date.now();
    const deletionPatch = await interruptAccountDeletionForIncomingFunds(ctx, user, "booking funds were returned");
    await ctx.db.patch(user._id, {
      walletBalance: balance,
      walletHeldBalance: nextHeldBalance,
      ...deletionPatch,
      updatedAt: now,
    });
    await ctx.db.insert("walletTransactions", {
      userId: user._id,
      type: "hold_release",
      amount: returnedAmount,
      status: "completed",
      reference: releaseReference,
      metadata: releaseMetadata,
      createdAt: now,
    });
    await ctx.db.insert("walletTransactions", {
      userId: user._id,
      type: "hold_capture",
      amount: args.charge,
      status: "completed",
      reference: chargeReference,
      metadata: chargeMetadata,
      createdAt: now,
    });
    const cancellationEventKey = `cancellation_fee_recognized:${chargeReference}`;
    {
      const matchroomId = ctx.db.normalizeId("matchrooms", String(args.matchroomId));
      if (!matchroomId) throw new Error("Cancellation revenue event is missing its matchroom reference.");
      const chargeRows = await ctx.db.query("walletTransactions").withIndex("by_reference", (q) => q.eq("reference", chargeReference)).take(1);
      await recordMatchhaiRevenueEvent(ctx, {
        idempotencyKey: cancellationEventKey, eventType: "cancellation_fee_recognized",
        amountMinor: checkedMinorUnits(args.charge), matchroomId,
        sourceReference: chargeReference, walletTransactionId: chargeRows[0]?._id, createdAt: now,
      });
    }
    return { returnedAmount, charge: args.charge, alreadyApplied: false };
  },
});

export const captureHeldFunds = internalMutation({
  args: {
    amount: v.number(),
    userId: v.optional(v.id("users")),
    reference: v.string(),
    originalHoldReference: v.string(),
    metadata: v.optional(v.any()),
  },
  returns: v.object({ newBalance: v.number(), heldBalance: v.number(), alreadyApplied: v.boolean() }),
  handler: async (ctx, args) => {
    checkedMinorUnits(args.amount);

    const user = await getWalletUserRecord(ctx, args.userId, { allowInternalUserId: true });
    const metadata = { ...(args.metadata || {}), originalHoldReference: args.originalHoldReference };
    const existing = await findMatchingWalletOperation(ctx, user._id, "hold_capture", args.amount, args.reference, metadata);
    if (existing) {
      return {
        newBalance: Number(user.walletBalance || 0),
        heldBalance: Number(user.walletHeldBalance || 0),
        alreadyApplied: true,
      };
    }

    await assertHoldRemainder(ctx, user._id, args.originalHoldReference, args.amount);
    const currentBalance = Number(user.walletBalance || 0);
    const currentHeldBalance = Number(user.walletHeldBalance || 0);
    if (!Number.isFinite(currentHeldBalance) || currentHeldBalance < args.amount) {
      throw new Error("Insufficient held wallet balance.");
    }
    checkedMinorUnits(currentBalance, true);
    const heldBalance = walletSum(currentHeldBalance, -args.amount);

    const now = Date.now();
    await ctx.db.patch(user._id, {
      walletHeldBalance: heldBalance,
      updatedAt: now,
    });

    await ctx.db.insert("walletTransactions", {
      userId: user._id,
      type: "hold_capture",
      amount: args.amount,
      status: "completed",
      reference: args.reference,
      metadata,
      createdAt: now,
    });

    return {
      newBalance: currentBalance,
      heldBalance,
      alreadyApplied: false,
    };
  },
});

export async function refundFundsInTransaction(ctx: MutationCtx, args: {
  amount: number;
  userId?: Id<"users">;
  reference: string;
  metadata?: any;
}) {
    checkedMinorUnits(args.amount);

    const user = await getWalletUserRecord(ctx, args.userId, { allowInternalUserId: true });
    const existing = await findMatchingWalletOperation(ctx, user._id, "refund", args.amount, args.reference, args.metadata);
    if (existing) {
      return {
        newBalance: Number(user.walletBalance || 0),
        heldBalance: Number(user.walletHeldBalance || 0),
        alreadyApplied: true,
      };
    }

    const originalWalletTransactionId = await assertRefundRemainder(ctx, user._id, args.amount, args.metadata);
    const refundKey = args.reference.trim();
    if (!refundKey) throw new Error("Refund reference is required.");
    const priorRefundRecords = await ctx.db.query("paymentRefunds")
      .withIndex("by_refundKey", (q) => q.eq("refundKey", refundKey)).take(2);
    if (priorRefundRecords.length > 0) throw new Error("Refund register identity conflicts with the wallet ledger.");
    const currentBalance = Number(user.walletBalance || 0);
    const newBalance = walletSum(currentBalance, args.amount);
    const now = Date.now();
    const deletionPatch = await interruptAccountDeletionForIncomingFunds(ctx, user, "a refund arrived");
    await ctx.db.patch(user._id, {
      walletBalance: newBalance,
      ...deletionPatch,
      updatedAt: now,
    });

    const refundWalletTransactionId = await ctx.db.insert("walletTransactions", {
      userId: user._id,
      type: "refund",
      amount: args.amount,
      status: "completed",
      reference: args.reference,
      metadata: args.metadata,
      createdAt: now,
    });
    const amountMinor = checkedMinorUnits(args.amount);
    await ctx.db.insert("paymentRefunds", {
      refundKey,
      kind: "internal_wallet",
      status: "completed",
      userId: user._id,
      currency: "PKR",
      amountMinor,
      originalWalletTransactionId,
      refundWalletTransactionId,
      reason: typeof args.metadata?.reason === "string" ? args.metadata.reason.slice(0, 500) : undefined,
      createdAt: now,
      updatedAt: now,
      completedAt: now,
    });

    return {
      newBalance,
      heldBalance: Number(user.walletHeldBalance || 0),
      alreadyApplied: false,
    };
}

export const refundFunds = internalMutation({
  args: {
    amount: v.number(),
    userId: v.optional(v.id("users")),
    reference: v.string(),
    metadata: v.optional(v.any()),
  },
  returns: v.object({ newBalance: v.number(), heldBalance: v.number(), alreadyApplied: v.boolean() }),
  handler: async (ctx, args) => refundFundsInTransaction(ctx, args),
});

const deductFundsArgs = {
    amount: v.number(),
    metadata: v.optional(v.any()),
    reference: v.optional(v.string()),
    source: v.optional(v.string()),
    userId: v.optional(v.id("users")),
};

export async function deductWalletFunds(
  ctx: MutationCtx,
  args: {
    amount: number;
    metadata?: any;
    reference?: string;
    source?: string;
    userId?: Id<"users">;
  },
  options?: { allowInternalUserId?: boolean },
) {
  checkedMinorUnits(args.amount);

  const user = await getWalletUserRecord(ctx, args.userId, options);
  const reference = args.reference || "";
  const existing = await findMatchingWalletOperation(ctx, user._id, "withdrawal", args.amount, reference, args.metadata);
  if (existing) return { newBalance: user.walletBalance ?? 0 };

  const currentBalance = user.walletBalance ?? 0;
  if (!Number.isFinite(currentBalance) || currentBalance < args.amount) {
    throw new Error("Insufficient wallet balance. Please add funds from Wallet.");
  }
  const newBalance = walletSum(currentBalance, -args.amount);

  const now = Date.now();

  // Update user wallet balance
  await ctx.db.patch(user._id, {
    walletBalance: newBalance,
    updatedAt: now,
  });

  // Create wallet transaction record
  await ctx.db.insert("walletTransactions", {
    userId: user._id,
    type: "withdrawal",
    amount: args.amount,
    status: "completed",
    reference,
    metadata: args.metadata,
    createdAt: now,
  });

  return { newBalance };
}

// Deduct funds from wallet (for payments)
export const deductFunds = mutation({
  args: deductFundsArgs,
  returns: v.object({ newBalance: v.number() }),
  handler: async (ctx, args): Promise<{ newBalance: number }> => {
    if (args.userId) await requireSelf(ctx, args.userId);
    else await requireCurrentUser(ctx);
    throw new Error("Please update MatchHai and complete payment through the booking or matchroom command.");
  },
});

export const deductFundsInternal = internalMutation({
  args: deductFundsArgs,
  returns: v.object({ newBalance: v.number() }),
  handler: async (ctx, args) => {
    return await deductWalletFunds(ctx, args, { allowInternalUserId: true });
  },
});
