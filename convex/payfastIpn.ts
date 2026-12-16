import { makeFunctionReference, type FunctionReference } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { httpAction, internalMutation, internalQuery, type ActionCtx, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { assertPayFastSandboxIpnEnabled } from "./paymentModel";
import { configuredPayFastSandboxMerchantId, payFastSandboxAttemptMerchantId } from "./payfastSandboxMerchant";
import { isPayFastPilotProductionDeployment } from "./payfastPilot";
import {
  verifyPayFastIpnValidationHash,
  verifyPayFastStaticQrValidationData,
} from "./payfastIpnVerifier";

const MAX_IPN_BODY_BYTES = 32 * 1024;
const MAX_IPN_FIELDS = 64;
// The provider may retry an unacknowledged notification ten times after the
// initial delivery. Saturating at 11 preserves that full sequence and makes
// further exact callback replays stop causing writes.
const MAX_TRACKED_IPN_DELIVERIES = 11;
const MAX_TRACKED_IPN_CONFLICTS = 10;
const AUTHORIZED_PAYFAST_DEMO_TRANSACTION_ID = "14e8a564-44ed-641d-d1be-ed61b0a9718b";

type PayFastIpnArgs = {
  basketId: string;
  transactionId: string;
  requestId: string;
  bodyRequestId: string;
  errorCode: string;
  currency: string;
  amount: string;
  transactionAmount?: string;
  merchantReference?: string;
  paymentName?: string;
  qrType?: string;
  transactionStatus?: string;
  validationHash: string;
  validationData?: string;
  reprocessExistingEvidence?: boolean;
};

type IngestArgs = PayFastIpnArgs;
type IngestResult = { outcome: "recorded" | "duplicate" | "conflict"; inboxId: Id<"payfastIpnInbox"> };

function providerOutcome(code: string): "success" | "failed" | "pending" | "unknown" {
  if (code === "000" || code === "00") return "success";
  if (["002", "803", "804", "805"].includes(code)) return "pending";
  if (["97", "106", "03", "104", "55", "54", "806", "880", "881", "882", "883"].includes(code)) return "failed";
  return "unknown";
}

async function markPayFastReceiptForReview(ctx: MutationCtx, attemptId: Id<"paymentTransactions">) {
  const receipts = await ctx.db.query("paymentReceipts").withIndex("by_attemptId", (q) => q.eq("attemptId", attemptId)).take(2);
  for (const receipt of receipts) if (receipt.provider === "payfast" && receipt.applicationState === "pending") {
    await ctx.db.patch(receipt._id, { applicationState: "review" });
  }
}

async function recordVerifiedPayFastReceipt(ctx: MutationCtx, args: {
  attempt: Doc<"paymentTransactions">;
  intent: Doc<"paymentIntents">;
  inboxId: Id<"payfastIpnInbox">;
  tokenIssueEventId: Id<"paymentEvents">;
  merchantId: "102" | "14833";
  transactionId: string;
  amountMinor: number;
  errorCode: string;
  amountVerificationBasis: "provider_written_token_amount_binding_assurance" | "static_qr_validation_data";
  now: number;
}) {
  const receipts = await ctx.db.query("paymentReceipts").withIndex("by_attemptId", (q) => q.eq("attemptId", args.attempt._id)).take(2);
  if (receipts.length > 1) throw new Error("PayFast receipt identity requires review.");
  const receipt = receipts[0];
  let receiptId: Id<"paymentReceipts">;
  if (receipt) {
    if (receipt.provider !== "payfast" || receipt.environment !== "sandbox" || receipt.attemptId !== args.attempt._id
      || receipt.intentId !== args.intent._id || receipt.userId !== args.attempt.userId
      || receipt.verificationEvidenceId !== args.inboxId || receipt.providerTransactionId !== args.transactionId
      || receipt.amountMinor !== args.amountMinor || receipt.currency !== "PKR") {
      throw new Error("PayFast receipt conflicts with verified evidence.");
    }
    receiptId = receipt._id;
  } else {
    receiptId = await ctx.db.insert("paymentReceipts", {
      intentId: args.intent._id, attemptId: args.attempt._id, userId: args.attempt.userId, provider: "payfast",
      environment: "sandbox", scope: "payfast_ipn_sandbox_v1", reference: args.attempt.orderRefNum,
      verification: "payfast_ipn", outcome: "paid", merchantId: args.merchantId, basketId: args.attempt.orderRefNum,
      providerTransactionId: args.transactionId,
      transactionIdProvenance: "ipn_field_not_common_hash_authenticated",
      amountVerificationBasis: args.amountVerificationBasis, currency: "PKR", amountMinor: args.amountMinor,
      verificationEvidenceId: args.inboxId, tokenIssueEventId: args.tokenIssueEventId,
      applicationState: "pending", createdAt: args.now, verifiedAt: args.now,
    });
  }
  await ctx.db.patch(args.attempt._id, { status: "paid", receiptId,
    providerReference: args.transactionId, providerStatus: args.errorCode, updatedAt: args.now });
  const events = await ctx.db.query("paymentEvents").withIndex("by_attemptId_and_kind", (q) =>
    q.eq("attemptId", args.attempt._id).eq("kind", "payfast_ipn_verified")).take(2);
  if (events.length > 1 || (events.length === 1 && events[0].receiptId !== receiptId)) {
    throw new Error("PayFast verification event identity requires review.");
  }
  if (events.length === 0) await ctx.db.insert("paymentEvents", { intentId: args.intent._id, attemptId: args.attempt._id,
    receiptId, kind: "payfast_ipn_verified", environment: "sandbox", createdAt: args.now });
  await maybeScheduleAuthorizedPayFastReceiptApplication(ctx, receiptId);
  return receiptId;
}

async function maybeScheduleAuthorizedPayFastReceiptApplication(ctx: MutationCtx, receiptId: Id<"paymentReceipts">) {
  const receipt = await ctx.db.get(receiptId);
  if (receipt?.provider !== "payfast" || receipt.environment !== "sandbox" || receipt.merchantId !== "102"
    || receipt.providerTransactionId !== AUTHORIZED_PAYFAST_DEMO_TRANSACTION_ID || receipt.applicationState !== "pending") return;
  await ctx.scheduler.runAfter(0, internal.payments.applyPayFastSandboxReceipt, { receiptId });
}

const ingestReference = makeFunctionReference<"mutation", IngestArgs, IngestResult>(
  "payfastIpn:ingestPayFastSandboxIpn",
) as unknown as FunctionReference<"mutation", "internal", IngestArgs, IngestResult>;
const merchantForBasketReference = makeFunctionReference<"query", { basketId: string }, string | null>(
  "payfastIpn:getSandboxAttemptMerchantId",
) as unknown as FunctionReference<"query", "internal", { basketId: string }, string | null>;

const productionIpnIngestReference = makeFunctionReference<"mutation", IngestArgs, IngestResult>(
  "payfastIpn:ingestPayFastProductionIpn",
) as unknown as FunctionReference<"mutation", "internal", IngestArgs, IngestResult>;

function assertProductionIpnEnabled(env: Record<string, string | undefined>): { merchantId: "795495"; securedKey: string } {
  const merchantId = String(env.PAYFAST_PRODUCTION_MERCHANT_ID || "");
  const securedKey = String(env.PAYFAST_PRODUCTION_SECURED_KEY || "");
  if (!isPayFastPilotProductionDeployment(env) || env.PAYFAST_PRODUCTION_IPN_ENABLED !== "1"
    || merchantId !== "795495" || !securedKey || securedKey.length > 1024
    || securedKey !== securedKey.trim() || /[\u0000-\u001f\u007f]/.test(securedKey)
    || securedKey === String(env.PAYFAST_SANDBOX_SECURED_KEY || "")) {
    throw new Error("PayFast production IPN intake is not configured for the permanent production deployment.");
  }
  return { merchantId: "795495", securedKey };
}

/** Production callbacks are stored for review; the common hash is not financial authorization. */
export const ingestPayFastProductionIpn = internalMutation({
  args: {
    basketId: v.string(), transactionId: v.string(), requestId: v.string(), bodyRequestId: v.string(),
    errorCode: v.string(), currency: v.string(), amount: v.string(), transactionAmount: v.optional(v.string()),
    merchantReference: v.optional(v.string()), paymentName: v.optional(v.string()), qrType: v.optional(v.string()),
    transactionStatus: v.optional(v.string()), validationHash: v.string(), validationData: v.optional(v.string()),
  },
  returns: v.object({ outcome: v.union(v.literal("recorded"), v.literal("duplicate"), v.literal("conflict")),
    inboxId: v.id("payfastIpnInbox") }),
  handler: async (ctx, args): Promise<IngestResult> => {
    const { merchantId, securedKey } = assertProductionIpnEnabled(process.env);
    validateInternalArgs(args);
    if (!await verifyPayFastIpnValidationHash({ basketId: args.basketId, merchantSecretKey: securedKey,
      merchantId, errorCode: args.errorCode, validationHash: args.validationHash })) {
      throw new Error("PayFast production IPN validation failed.");
    }
    const isStaticQr = args.qrType?.trim().toUpperCase() === "STATIC";
    if (isStaticQr && (!args.transactionAmount || !args.validationData
      || !await verifyPayFastStaticQrValidationData({ basketId: args.basketId, merchantSecretKey: securedKey,
        merchantId, errorCode: args.errorCode, validationHash: args.validationHash,
        transactionId: args.transactionId, transactionAmount: args.transactionAmount, validationData: args.validationData }))) {
      throw new Error("PayFast production Static QR validation failed.");
    }
    const pilots = await ctx.db.query("payfastPilotAttempts")
      .withIndex("by_providerAttemptId", (q) => q.eq("providerAttemptId", args.basketId)).take(2);
    const pilot = pilots.length === 1 ? pilots[0] : null;
    const linkedAttempts = await ctx.db.query("paymentTransactions")
      .withIndex("by_orderRefNum", (q) => q.eq("orderRefNum", args.basketId)).take(2);
    const linkedAttempt = linkedAttempts.length === 1 && linkedAttempts[0].provider === "payfast"
      && linkedAttempts[0].environment === "production" && linkedAttempts[0].payfastMerchantId === merchantId
      ? linkedAttempts[0] : null;
    const linkedIntent = linkedAttempt?.paymentIntentId ? await ctx.db.get(linkedAttempt.paymentIntentId) : null;
    const financialAttempt = linkedAttempt ?? pilot;
    const expectedAmountMinor = linkedAttempt?.amountMinor ?? pilot?.amountMinor;
    const amountMinorReported = args.currency === "PKR" ? amountMinor(args.amount) : null;
    const amountMatches = Boolean(expectedAmountMinor && amountMinorReported === expectedAmountMinor
      && (!args.transactionAmount || amountMinor(args.transactionAmount) === expectedAmountMinor));
    const merchantReferenceMatches = !args.merchantReference || args.merchantReference === args.basketId;
    const fingerprint = JSON.stringify([args.basketId, args.transactionId, args.errorCode, args.currency, args.amount,
      args.transactionAmount ?? null, args.merchantReference ?? null, args.paymentName ?? null, args.qrType ?? null,
      args.transactionStatus ?? null, args.validationHash.toLowerCase(), args.validationData ?? null]);
    const rows = await ctx.db.query("payfastIpnInbox")
      .withIndex("by_basketId_and_transactionId", (q) => q.eq("basketId", args.basketId).eq("transactionId", args.transactionId)).take(2);
    if (rows.length > 1) throw new Error("PayFast production IPN identity requires review.");
    const existing = rows[0];
    const now = Date.now();
    if (existing) {
      if (existing.environment !== "production" || existing.fingerprint !== fingerprint) {
        await ctx.db.patch(existing._id, { state: "conflict", conflictCount: Math.min(MAX_TRACKED_IPN_CONFLICTS,
          existing.conflictCount + (existing.state === "conflict" ? 0 : 1)), conflictingFingerprint: fingerprint,
          issueCodes: [...new Set([...existing.issueCodes, "CONFLICTING_PRODUCTION_CALLBACK"])],
          deliveryCount: Math.min(MAX_TRACKED_IPN_DELIVERIES, existing.deliveryCount + 1), lastReceivedAt: now,
          lastRequestId: args.requestId });
        if (pilot) await ctx.db.patch(pilot._id, { state: "needs_review", updatedAt: now });
        if (linkedAttempt) await ctx.db.patch(linkedAttempt._id, { status: "pending", updatedAt: now });
        return { outcome: "conflict", inboxId: existing._id };
      }
      await ctx.db.patch(existing._id, { deliveryCount: Math.min(MAX_TRACKED_IPN_DELIVERIES, existing.deliveryCount + 1),
        lastReceivedAt: now, lastRequestId: args.requestId });
      return { outcome: "duplicate", inboxId: existing._id };
    }

    const sameTransaction = await ctx.db.query("payfastIpnInbox")
      .withIndex("by_transactionId", (q) => q.eq("transactionId", args.transactionId)).take(2);
    const crossBasketRows = sameTransaction.filter((row) => row.basketId !== args.basketId);
    const transactionCollision = crossBasketRows.length > 0;
    for (const row of crossBasketRows) {
      if (row.state !== "conflict") await ctx.db.patch(row._id, { state: "conflict",
        conflictCount: Math.min(MAX_TRACKED_IPN_CONFLICTS, row.conflictCount + 1),
        conflictingFingerprint: fingerprint, issueCodes: [...new Set([...row.issueCodes, "TRANSACTION_ID_REUSED_ACROSS_BASKETS"])],
        lastReceivedAt: now, lastRequestId: args.requestId });
      if (row.pilotAttemptId) await ctx.db.patch(row.pilotAttemptId, { state: "needs_review", updatedAt: now });
      if (row.attemptId) await ctx.db.patch(row.attemptId, { status: "pending", updatedAt: now });
    }
    const issues: string[] = [];
    if (!linkedAttempt && pilots.length !== 1) issues.push(pilots.length ? "PILOT_BASKET_AMBIGUOUS" : "PAYMENT_ATTEMPT_NOT_FOUND");
    if (linkedAttempt && (!linkedIntent || linkedIntent.environment !== "production"
      || linkedIntent.userId !== linkedAttempt.userId || linkedIntent.quote.amountMinor !== linkedAttempt.amountMinor
      || linkedIntent.quote.currency !== "PKR")) issues.push("PAYMENT_INTENT_QUOTE_MISMATCH");
    if (!amountMatches) issues.push("AMOUNT_NOT_AUTHENTICATED_OR_MISMATCHED");
    if (args.currency !== "PKR") issues.push("CURRENCY_MISMATCH");
    if (!merchantReferenceMatches) issues.push("MERCHANT_REFERENCE_MISMATCH");
    if (!isStaticQr) issues.push("COMMON_HASH_OMITS_AMOUNT_AND_TRANSACTION_ID");
    if (transactionCollision) issues.push("TRANSACTION_ID_REUSED_ACROSS_BASKETS");
    if (providerOutcome(args.errorCode) !== "success") issues.push("PROVIDER_REPORTED_NON_SUCCESS");
    else issues.push("PRODUCTION_FINANCIAL_AUTHORITY_REQUIRES_RECONCILIATION");
    // Even successful callbacks are review-only. The provider's common hash does not bind
    // amount/currency/transaction ID; production needs independent reconciliation evidence.
    const state = transactionCollision || (!linkedAttempt && pilots.length !== 1)
      || (linkedAttempt !== null && (!linkedIntent || linkedIntent.environment !== "production")) ? "conflict"
      : providerOutcome(args.errorCode) === "failed" && amountMatches && merchantReferenceMatches ? "failed"
        : providerOutcome(args.errorCode) === "pending" && amountMatches && merchantReferenceMatches ? "pending" : "needs_review";
    const inboxId = await ctx.db.insert("payfastIpnInbox", {
      ...(pilot ? { pilotAttemptId: pilot._id } : {}),
      ...(linkedAttempt ? { attemptId: linkedAttempt._id, intentId: linkedIntent?._id, userId: linkedAttempt.userId } : {}),
      basketId: args.basketId, environment: "production", state,
      merchantId,
      transactionId: args.transactionId, requestId: args.requestId, lastRequestId: args.requestId,
      ...(args.merchantReference ? { merchantReference: args.merchantReference } : {}), errorCode: args.errorCode,
      currency: args.currency, reportedAmount: args.amount, ...(args.transactionAmount ? { transactionAmount: args.transactionAmount } : {}),
      ...(args.paymentName ? { paymentName: args.paymentName } : {}), ...(args.qrType ? { qrType: args.qrType } : {}),
      ...(args.transactionStatus ? { transactionStatus: args.transactionStatus } : {}), validationHash: args.validationHash.toLowerCase(),
      ...(args.validationData ? { validationData: args.validationData.toLowerCase() } : {}),
      amountBinding: isStaticQr ? "static_qr" : "common_hash_only", amountMatchesQuote: expectedAmountMinor ? amountMatches : null,
      issueCodes: issues, fingerprint, ...(transactionCollision ? { conflictingTransactionId: args.transactionId,
        conflictingFingerprint: fingerprint } : {}), deliveryCount: 1, conflictCount: transactionCollision ? 1 : 0,
      firstReceivedAt: now, lastReceivedAt: now,
    });
    if (pilot) {
      const nextState = state === "failed" ? "failed" : state === "pending" ? "pending"
        : state === "conflict" ? "needs_review" : "needs_review";
      const allowed = pilot.state === nextState || ["reserved", "submitted", "unknown", "pending"].includes(pilot.state);
      const transactionIdentityConflict = pilot.providerTransactionId !== undefined
        && pilot.providerTransactionId !== args.transactionId;
      await ctx.db.patch(pilot._id, { state: allowed && !transactionIdentityConflict ? nextState : "needs_review",
        ...(!pilot.providerTransactionId ? { providerTransactionId: args.transactionId } : {}), updatedAt: now });
    }
    if (linkedAttempt) {
      const nextStatus = state === "failed" ? "failed" as const : "pending" as const;
      if (linkedAttempt.status === "created" || linkedAttempt.status === "redirected" || linkedAttempt.status === "token_received"
        || linkedAttempt.status === "pending") {
        await ctx.db.patch(linkedAttempt._id, { status: nextStatus, providerReference: args.transactionId,
          callbackCount: Math.min(MAX_TRACKED_IPN_DELIVERIES, (linkedAttempt.callbackCount || 0) + 1),
          lastCallbackAt: now, updatedAt: now });
      } else if (linkedAttempt.status === "failed" && nextStatus === "pending") {
        await ctx.db.patch(linkedAttempt._id, { status: "pending", updatedAt: now });
      }
    }
    return { outcome: transactionCollision ? "conflict" : "recorded", inboxId };
  },
});

export const getSandboxAttemptMerchantId = internalQuery({
  args: { basketId: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { basketId }) => {
    if (!bounded(basketId, 128)) return null;
    const attempts = await ctx.db.query("paymentTransactions")
      .withIndex("by_orderRefNum", (q) => q.eq("orderRefNum", basketId)).take(2);
    if (attempts.length === 0) return configuredPayFastSandboxMerchantId(process.env);
    if (attempts.length !== 1 || attempts[0].provider !== "payfast" || attempts[0].environment !== "sandbox") return null;
    return payFastSandboxAttemptMerchantId(attempts[0].payfastMerchantId);
  },
});

function bounded(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= maxLength
    && !/[\u0000-\u001f\u007f]/.test(value);
}

function decodeFormComponent(value: string): string {
  return decodeURIComponent(value.replace(/\+/g, " "));
}

/** Strict form parser: rejects malformed escapes and duplicate keys instead of choosing an ambiguous value. */
export function parsePayFastIpnForm(body: string): Map<string, string> {
  if (new TextEncoder().encode(body).byteLength > MAX_IPN_BODY_BYTES) throw new Error("IPN body is too large.");
  const pairs = body.split("&");
  if (pairs.length > MAX_IPN_FIELDS) throw new Error("IPN contains too many fields.");
  const fields = new Map<string, string>();
  for (const pair of pairs) {
    if (!pair) continue;
    const separator = pair.indexOf("=");
    const key = decodeFormComponent(separator < 0 ? pair : pair.slice(0, separator));
    const value = decodeFormComponent(separator < 0 ? "" : pair.slice(separator + 1));
    if (!bounded(key, 128) || value.length > 4096 || fields.has(key)) throw new Error("IPN contains an invalid or duplicate field.");
    fields.set(key, value);
  }
  return fields;
}

async function readBoundedBody(request: Request): Promise<string> {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && /^\d+$/.test(declaredLength) && Number(declaredLength) > MAX_IPN_BODY_BYTES) {
    throw new Error("IPN body is too large.");
  }
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_IPN_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new Error("IPN body is too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

function optionalField(fields: Map<string, string>, name: string, maxLength: number): string | undefined {
  const value = fields.get(name);
  if (value === undefined || value === "") return undefined;
  if (!bounded(value, maxLength)) throw new Error("IPN contains an invalid field.");
  return value;
}

function requiredField(fields: Map<string, string>, name: string, maxLength: number): string {
  const value = fields.get(name);
  if (!bounded(value, maxLength)) throw new Error("IPN is missing a required field.");
  return value;
}

function amountMinor(value: string): number | null {
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const result = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  return result <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(result) : null;
}

function immutablePurposeIdentity(purpose: Doc<"paymentIntents">["purpose"]): string {
  if (purpose.kind === "wallet_topup") return "wallet_topup";
  if (purpose.kind === "booking_intent") return JSON.stringify(["booking_intent", String(purpose.bookingIntentId)]);
  return JSON.stringify(["team_challenge_hold", String(purpose.challengeId), purpose.side]);
}

function sameFingerprint(args: PayFastIpnArgs): string {
  const isStaticQr = args.qrType?.trim().toUpperCase() === "STATIC";
  return JSON.stringify([
    args.basketId, args.transactionId, args.errorCode, args.currency, args.amount,
    args.transactionAmount ?? null, args.merchantReference ?? null, args.paymentName ?? null, args.qrType ?? null,
    args.transactionStatus ?? null, args.validationHash.toLowerCase(),
    args.validationData === undefined ? null : isStaticQr ? args.validationData.toLowerCase() : args.validationData,
  ]);
}

function validateInternalArgs(args: IngestArgs): void {
  if (!bounded(args.basketId, 128) || !bounded(args.transactionId, 128) || !bounded(args.requestId, 128)
    || !bounded(args.bodyRequestId, 128) || args.requestId !== args.bodyRequestId
    || !bounded(args.errorCode, 32) || !bounded(args.currency, 16) || !bounded(args.amount, 64)
    || (args.transactionAmount !== undefined && !bounded(args.transactionAmount, 64))
    || (args.merchantReference !== undefined && !bounded(args.merchantReference, 128))
    || (args.paymentName !== undefined && !bounded(args.paymentName, 128))
    || (args.qrType !== undefined && !bounded(args.qrType, 32))
    || (args.validationData !== undefined && !bounded(args.validationData, 64))
    || (args.transactionStatus !== undefined && !bounded(args.transactionStatus, 32))) {
    throw new Error("PayFast IPN fields are invalid.");
  }
  if (args.reprocessExistingEvidence && (args.basketId !== "PFrd71vhnv1r7jen2eyjjnk0a1t18kzadr"
    || args.transactionId !== "14e8a564-44ed-641d-d1be-ed61b0a9718b")) {
    throw new Error("Authorized PayFast sandbox evidence reprocessing is restricted to the recorded MID 102 transaction.");
  }
}

export const ingestPayFastSandboxIpn = internalMutation({
  args: {
    basketId: v.string(), transactionId: v.string(), requestId: v.string(), bodyRequestId: v.string(),
    errorCode: v.string(), currency: v.string(), amount: v.string(), transactionAmount: v.optional(v.string()),
    merchantReference: v.optional(v.string()), paymentName: v.optional(v.string()), qrType: v.optional(v.string()),
    transactionStatus: v.optional(v.string()), validationHash: v.string(), validationData: v.optional(v.string()),
    reprocessExistingEvidence: v.optional(v.boolean()),
  },
  returns: v.object({ outcome: v.union(v.literal("recorded"), v.literal("duplicate"), v.literal("conflict")),
    inboxId: v.id("payfastIpnInbox") }),
  handler: async (ctx, args): Promise<IngestResult> => {
    assertPayFastSandboxIpnEnabled(process.env);
    validateInternalArgs(args);
    const attempts = await ctx.db.query("paymentTransactions")
      .withIndex("by_orderRefNum", (q) => q.eq("orderRefNum", args.basketId)).take(2);
    if (attempts.length > 1 || (attempts.length === 1
      && (attempts[0].provider !== "payfast" || attempts[0].environment !== "sandbox"))) {
      throw new Error("PayFast IPN attempt identity requires review.");
    }
    const merchantId = attempts.length === 0
      ? configuredPayFastSandboxMerchantId(process.env)
      : payFastSandboxAttemptMerchantId(attempts[0].payfastMerchantId);
    if (!merchantId || merchantId !== configuredPayFastSandboxMerchantId(process.env)) {
      throw new Error("PayFast IPN merchant configuration does not match this attempt.");
    }
    const securedKey = process.env.PAYFAST_SANDBOX_SECURED_KEY || "";
    const commonValid = await verifyPayFastIpnValidationHash({ basketId: args.basketId,
      merchantSecretKey: securedKey, merchantId, errorCode: args.errorCode,
      validationHash: args.validationHash });
    if (!commonValid) throw new Error("PayFast IPN validation failed.");

    const isStaticQr = args.qrType?.trim().toUpperCase() === "STATIC";
    if (isStaticQr) {
      if (!args.transactionAmount || !args.validationData) throw new Error("Static QR IPN validation failed.");
      const staticValid = await verifyPayFastStaticQrValidationData({ basketId: args.basketId,
        merchantSecretKey: securedKey, merchantId, errorCode: args.errorCode,
        validationHash: args.validationHash, transactionId: args.transactionId,
        transactionAmount: args.transactionAmount, validationData: args.validationData });
      if (!staticValid) throw new Error("Static QR IPN validation failed.");
    }

    let attempt = attempts.length === 1 ? attempts[0] : undefined;
    let intent = attempt?.paymentIntentId ? await ctx.db.get(attempt.paymentIntentId) : null;
    let unlinkedReason: string | undefined;
    if (attempts.length !== 1) unlinkedReason = attempts.length > 1 ? "BASKET_REFERENCE_AMBIGUOUS" : "STORED_ATTEMPT_NOT_FOUND";
    else if (!attempt || attempt.provider !== "payfast" || attempt.environment !== "sandbox" || !attempt.paymentIntentId
      || !["wallet_topup", "booking_intent"].includes(String(attempt.kind)) || attempt.currency !== "PKR") unlinkedReason = "BASKET_ATTEMPT_NOT_PAYFAST_SANDBOX_PAYMENT";
    else if (!intent || intent.environment !== "sandbox" || intent.userId !== attempt.userId
      || intent.quote.currency !== "PKR"
      || !Number.isSafeInteger(intent.quote.amountMinor) || intent.quote.amountMinor <= 0
      || attempt.amountMinor !== intent.quote.amountMinor || attempt.amount !== intent.quote.amountMinor / 100) {
      unlinkedReason = "STORED_ATTEMPT_IDENTITY_REQUIRES_REVIEW";
    } else if (args.basketId !== `PF${intent._id}`
      || attempt.kind !== (intent.purpose.kind === "booking_intent" ? "booking_intent" : "wallet_topup")
      || (intent.purpose.kind === "wallet_topup" && (intent.quote.source !== "customer_topup"
        || intent.requestIdentity !== JSON.stringify([1, "payfast", "sandbox", "wallet_topup", intent.quote.amountMinor, "PKR"])))
      || (intent.purpose.kind === "booking_intent" && (intent.quote.source !== "booking_intent"
        || intent.quote.bookingIntentId !== intent.purpose.bookingIntentId))
      || (intent.purpose.kind === "team_challenge_hold" && (intent.quote.source !== "team_challenge"
        || intent.quote.challengeId !== intent.purpose.challengeId || intent.quote.side !== intent.purpose.side))
      || intent.requestIdentity !== JSON.stringify([1, "payfast", "sandbox", immutablePurposeIdentity(intent.purpose), intent.quote.amountMinor, "PKR"])
      || payFastSandboxAttemptMerchantId(attempt.payfastMerchantId) !== merchantId) {
      unlinkedReason = "ORIGINAL_PAYMENT_IDENTITY_REQUIRES_REVIEW";
    }
    if (unlinkedReason) { attempt = undefined; intent = null; }
    const hasLinkageConflict = unlinkedReason !== undefined && unlinkedReason !== "STORED_ATTEMPT_NOT_FOUND";

    const now = Date.now();
    const fingerprint = sameFingerprint(args);
    const byBasketAndTransaction = await ctx.db.query("payfastIpnInbox")
      .withIndex("by_basketId_and_transactionId", (q) => q.eq("basketId", args.basketId).eq("transactionId", args.transactionId)).take(2);
    if (byBasketAndTransaction.length > 1) throw new Error("PayFast IPN basket transaction identity requires review.");
    let existing = byBasketAndTransaction[0] ?? null;
    const sameBasketTransactions = await ctx.db.query("payfastIpnInbox")
      .withIndex("by_basketId_and_transactionId", (q) => q.eq("basketId", args.basketId)).take(2);
    // The common validation hash does not bind transaction_id. Aggregate distinct
    // common-hash IDs into one conflict row per basket instead of allowing an
    // authenticated-looking callback variant to grow the review table without bound.
    // Static QR validation_data binds its transaction ID, so preserve its legitimate
    // multiple-transaction behavior and retain one row for each verified QR event.
    if (!existing && !isStaticQr) existing = sameBasketTransactions[0] ?? null;
    if (!existing && attempt) {
      const legacyMatch = await ctx.db.query("payfastIpnInbox")
        .withIndex("by_attemptId_and_transactionId", (q) => q.eq("attemptId", attempt!._id).eq("transactionId", args.transactionId)).take(2);
      if (legacyMatch.length > 1) throw new Error("PayFast IPN transaction identity requires review.");
      existing = legacyMatch[0] ?? null;
    }

    const sameTransaction = await ctx.db.query("payfastIpnInbox")
      .withIndex("by_transactionId", (q) => q.eq("transactionId", args.transactionId)).take(2);
    const crossBasketRows = sameTransaction.filter((row) => row._id !== existing?._id
      && (row.basketId !== args.basketId || (attempt && row.attemptId !== undefined && row.attemptId !== attempt._id)));
    const hasCrossAttemptCollision = crossBasketRows.length > 0;
    for (const row of crossBasketRows) {
      if (row.state !== "conflict") await ctx.db.patch(row._id, { state: "conflict",
        conflictCount: Math.min(MAX_TRACKED_IPN_CONFLICTS, row.conflictCount + 1),
        conflictingFingerprint: fingerprint,
        issueCodes: [...new Set([...row.issueCodes, "TRANSACTION_ID_REUSED_ACROSS_ATTEMPTS"])],
        lastReceivedAt: now, lastRequestId: args.requestId });
      if (row.attemptId) {
        await markPayFastReceiptForReview(ctx, row.attemptId);
        const priorAttempt = await ctx.db.get(row.attemptId);
        if (priorAttempt?.status === "paid" && priorAttempt.processedAt === undefined) {
          await ctx.db.patch(row.attemptId, { status: "pending", updatedAt: now });
        }
      }
    }

    const parsedMinor = args.currency === "PKR" ? amountMinor(args.amount) : null;
    const amountMatchesQuote = intent
      ? parsedMinor === intent.quote.amountMinor && (!isStaticQr || amountMinor(args.transactionAmount ?? "") === intent.quote.amountMinor)
      : null;
    const priorAttemptTransactions = attempt
      ? await ctx.db.query("payfastIpnInbox").withIndex("by_attemptId", (q) => q.eq("attemptId", attempt!._id)).take(2)
      : [];
    const hasPriorTransactionForAttempt = priorAttemptTransactions.some((row) => row.transactionId !== args.transactionId);
    const hasPriorTransactionForBasket = sameBasketTransactions.some((row) => row.transactionId !== args.transactionId);
    const issueCodes = [isStaticQr ? "STATIC_QR_AMOUNT_AND_TRANSACTION_BOUND" : "COMMON_HASH_OMITS_AMOUNT_AND_TRANSACTION_ID"];
    if (unlinkedReason) issueCodes.push(unlinkedReason);
    if (!isStaticQr && args.validationData) issueCodes.push("VALIDATION_DATA_UNVERIFIED_FOR_INSTRUMENT");
    if (hasPriorTransactionForAttempt) issueCodes.push("MULTIPLE_TRANSACTIONS_FOR_ATTEMPT");
    else if (hasPriorTransactionForBasket) issueCodes.push("MULTIPLE_TRANSACTIONS_FOR_BASKET");
    if (args.errorCode !== "000") issueCodes.push("PROVIDER_REPORTED_NON_SUCCESS");
    if (args.currency !== "PKR") issueCodes.push("CURRENCY_MISMATCH");
    if (intent && !amountMatchesQuote) issueCodes.push("AMOUNT_MISMATCH");
    if (args.merchantReference && args.merchantReference !== args.basketId) issueCodes.push("MERCHANT_REFERENCE_MISMATCH");
    if (hasCrossAttemptCollision) issueCodes.push("TRANSACTION_ID_REUSED_ACROSS_ATTEMPTS");

    if (existing) {
      if (existing.fingerprint !== fingerprint) {
        if (existing.state === "conflict"
          && (existing.conflictingFingerprint === fingerprint || existing.conflictCount >= MAX_TRACKED_IPN_CONFLICTS)) {
          return { outcome: "conflict", inboxId: existing._id };
        }
        await ctx.db.patch(existing._id, { state: "conflict",
          conflictCount: Math.min(MAX_TRACKED_IPN_CONFLICTS, existing.conflictCount + 1),
          issueCodes: [...new Set([...existing.issueCodes, ...issueCodes])],
          conflictingTransactionId: args.transactionId, conflictingFingerprint: fingerprint,
          lastReceivedAt: now, lastRequestId: args.requestId });
        if (existing.attemptId) {
          await markPayFastReceiptForReview(ctx, existing.attemptId);
          const priorAttempt = await ctx.db.get(existing.attemptId);
          if (priorAttempt?.status === "paid" && priorAttempt.processedAt === undefined) {
            await ctx.db.patch(existing.attemptId, { status: "pending", updatedAt: now });
          }
        }
        return { outcome: "conflict", inboxId: existing._id };
      }
      if (args.reprocessExistingEvidence) {
        if (existing.state !== "verified" || existing.requestId !== args.requestId || existing.fingerprint !== fingerprint) {
          throw new Error("Recorded MID 102 evidence no longer matches the approved reprocessing identity.");
        }
        // The internal verification replay is not a provider delivery. Retain the
        // genuine callback's original single-delivery timestamp and request ID.
        await ctx.db.patch(existing._id, { deliveryCount: 1, lastReceivedAt: existing.firstReceivedAt,
          lastRequestId: existing.requestId });
        if (existing.state === "verified" && attempt) {
          const receipts = await ctx.db.query("paymentReceipts").withIndex("by_attemptId", (q) => q.eq("attemptId", attempt._id)).take(2);
          if (receipts.length === 1) await maybeScheduleAuthorizedPayFastReceiptApplication(ctx, receipts[0]._id);
        }
        return { outcome: "duplicate", inboxId: existing._id };
      }
      if (existing.state === "needs_review" && providerOutcome(args.errorCode) === "success" && attempt && intent
        && (attempt.status === "created" || attempt.status === "pending") && amountMatchesQuote
        && args.currency === "PKR" && (!args.merchantReference || args.merchantReference === args.basketId)
        && !hasCrossAttemptCollision && !hasLinkageConflict) {
        const [tokenEvents, createdEvents, attemptRows] = await Promise.all([
          ctx.db.query("paymentEvents").withIndex("by_attemptId_and_kind", (q) =>
            q.eq("attemptId", attempt!._id).eq("kind", "payfast_token_issued")).take(2),
          ctx.db.query("paymentEvents").withIndex("by_attemptId_and_kind", (q) =>
            q.eq("attemptId", attempt!._id).eq("kind", "attempt_created")).take(2),
          ctx.db.query("payfastIpnInbox").withIndex("by_attemptId", (q) => q.eq("attemptId", attempt!._id)).take(3),
        ]);
        const tokenIssueEvent = tokenEvents.length === 1 ? tokenEvents[0] : undefined;
        const backendCreated = createdEvents.length === 1 && createdEvents[0].intentId === intent._id
          && createdEvents[0].environment === "sandbox";
        const amountFieldMatches = args.qrType?.trim().toUpperCase() === "STATIC" || (args.paymentName || "").toUpperCase().includes("RAAST")
          ? amountMinor(args.transactionAmount ?? "") === intent.quote.amountMinor : true;
        const noPriorIdentityConflict = attemptRows.every((row) => row._id === existing!._id || row.transactionId === args.transactionId)
          && sameBasketTransactions.every((row) => row._id === existing!._id || row.transactionId === args.transactionId);
        const usableTokenEvent = Boolean(tokenIssueEvent && tokenIssueEvent.intentId === intent._id
          && tokenIssueEvent.environment === "sandbox" && createdEvents.length === 1
          && createdEvents[0].createdAt <= tokenIssueEvent.createdAt);
        if (attempt.payfastTokenRequestState === "issued" && backendCreated && usableTokenEvent
          && amountFieldMatches && noPriorIdentityConflict) {
          const now = Date.now();
          await ctx.db.patch(existing._id, { ...(attempt && !existing.attemptId ? {
            attemptId: attempt._id, intentId: intent._id, userId: attempt.userId,
          } : {}), state: "verified", basketId: args.basketId, amountMatchesQuote,
          issueCodes: [...new Set([...existing.issueCodes, "COMMON_HASH_OMITS_AMOUNT_AND_TRANSACTION_ID"])],
          deliveryCount: Math.min(MAX_TRACKED_IPN_DELIVERIES, existing.deliveryCount + 1),
          lastReceivedAt: now, lastRequestId: args.requestId });
          await recordVerifiedPayFastReceipt(ctx, { attempt, intent, inboxId: existing._id,
            tokenIssueEventId: tokenIssueEvent!._id, merchantId, transactionId: args.transactionId,
            amountMinor: intent.quote.amountMinor, errorCode: args.errorCode,
            amountVerificationBasis: args.qrType?.trim().toUpperCase() === "STATIC"
              ? "static_qr_validation_data" : "provider_written_token_amount_binding_assurance", now });
          return { outcome: "duplicate", inboxId: existing._id };
        }
      }
      const canBackfillLinkage = Boolean(attempt && intent && !existing.attemptId);
      const nextIssueCodes = unlinkedReason
        ? [...new Set([...existing.issueCodes, unlinkedReason])]
        : issueCodes;
      const issueCodesChanged = nextIssueCodes.length !== existing.issueCodes.length
        || nextIssueCodes.some((issueCode) => !existing!.issueCodes.includes(issueCode));
      const newlyConflicted = (hasCrossAttemptCollision || hasLinkageConflict) && existing.state !== "conflict";
      if (existing.deliveryCount >= MAX_TRACKED_IPN_DELIVERIES && !canBackfillLinkage
        && !issueCodesChanged && !newlyConflicted) {
        return { outcome: existing.state === "conflict" ? "conflict" : "duplicate", inboxId: existing._id };
      }
      await ctx.db.patch(existing._id, { ...(attempt && !existing.attemptId ? {
        attemptId: attempt._id, intentId: intent!._id, userId: attempt.userId,
      } : {}), basketId: args.basketId, amountMatchesQuote,
        issueCodes: nextIssueCodes,
        ...(hasCrossAttemptCollision || hasLinkageConflict ? { state: "conflict" as const,
          issueCodes: hasCrossAttemptCollision ? [...new Set([...issueCodes, "TRANSACTION_ID_REUSED_ACROSS_ATTEMPTS"])] : issueCodes,
          conflictCount: Math.min(MAX_TRACKED_IPN_CONFLICTS,
            existing.conflictCount + (existing.state === "conflict" ? 0 : 1)),
          ...(hasCrossAttemptCollision ? { conflictingTransactionId: args.transactionId, conflictingFingerprint: fingerprint } : {}) } : {}),
        deliveryCount: Math.min(MAX_TRACKED_IPN_DELIVERIES, existing.deliveryCount + 1),
        lastReceivedAt: now, lastRequestId: args.requestId });
      if (existing.state === "verified" && attempt) {
        const receipts = await ctx.db.query("paymentReceipts").withIndex("by_attemptId", (q) => q.eq("attemptId", attempt._id)).take(2);
        if (receipts.length === 1) await maybeScheduleAuthorizedPayFastReceiptApplication(ctx, receipts[0]._id);
      }
      return { outcome: hasCrossAttemptCollision || hasLinkageConflict || existing.state === "conflict" ? "conflict" : "duplicate", inboxId: existing._id };
    }

    const tokenEvents = attempt ? await ctx.db.query("paymentEvents")
      .withIndex("by_attemptId_and_kind", (q) => q.eq("attemptId", attempt!._id).eq("kind", "payfast_token_issued")).take(2) : [];
    const createdEvents = attempt ? await ctx.db.query("paymentEvents")
      .withIndex("by_attemptId_and_kind", (q) => q.eq("attemptId", attempt!._id).eq("kind", "attempt_created")).take(2) : [];
    const tokenIssueEvent = tokenEvents.length === 1 && tokenEvents[0].intentId === intent?._id
      && tokenEvents[0].environment === "sandbox" && createdEvents.length === 1
      && createdEvents[0].createdAt <= tokenEvents[0].createdAt ? tokenEvents[0] : undefined;
    const backendCreated = createdEvents.length === 1 && createdEvents[0].intentId === intent?._id
      && createdEvents[0].environment === "sandbox";
    const paymentOutcome = providerOutcome(args.errorCode);
    const isRaast = (args.paymentName || "").toUpperCase().includes("RAAST");
    const transactionAmountMatches = !isStaticQr && !isRaast
      ? true
      : amountMinor(args.transactionAmount ?? "") === intent?.quote.amountMinor;
    const evidenceIssues = [...issueCodes];
    if (paymentOutcome === "unknown") evidenceIssues.push("PROVIDER_STATUS_UNMAPPED");
    if (intent && !transactionAmountMatches) evidenceIssues.push("TRANSACTION_AMOUNT_MISMATCH");
    if (attempt && !backendCreated) evidenceIssues.push("BACKEND_ATTEMPT_CREATION_NOT_EVIDENCED");
    if (attempt && (attempt.payfastTokenRequestState !== "issued" || !tokenIssueEvent)) evidenceIssues.push("TOKEN_ISSUANCE_NOT_EVIDENCED");
    const hasVerificationDefect = !attempt || !intent || unlinkedReason !== undefined || !backendCreated
      || attempt.payfastTokenRequestState !== "issued" || !tokenIssueEvent || !amountMatchesQuote
      || !transactionAmountMatches || args.currency !== "PKR" || Boolean(args.merchantReference && args.merchantReference !== args.basketId)
      || hasCrossAttemptCollision || hasLinkageConflict || hasPriorTransactionForAttempt || hasPriorTransactionForBasket;
    const inboxState = hasCrossAttemptCollision || hasLinkageConflict ? "conflict" as const
      : paymentOutcome === "success" && !hasVerificationDefect ? "verified" as const
        : paymentOutcome === "failed" && !hasVerificationDefect ? "failed" as const
          : paymentOutcome === "pending" && !hasVerificationDefect ? "pending" as const : "needs_review" as const;
    const inboxId = await ctx.db.insert("payfastIpnInbox", {
      ...(attempt && intent ? { attemptId: attempt._id, intentId: intent._id, userId: attempt.userId } : {}),
      basketId: args.basketId, environment: "sandbox",
      state: inboxState, transactionId: args.transactionId,
      requestId: args.requestId, lastRequestId: args.requestId,
      ...(args.merchantReference ? { merchantReference: args.merchantReference } : {}), errorCode: args.errorCode,
      currency: args.currency, reportedAmount: args.amount,
      ...(args.transactionAmount ? { transactionAmount: args.transactionAmount } : {}),
      ...(args.paymentName ? { paymentName: args.paymentName } : {}), ...(args.qrType ? { qrType: args.qrType } : {}),
      ...(args.transactionStatus ? { transactionStatus: args.transactionStatus } : {}),
      validationHash: args.validationHash.toLowerCase(),
      ...(args.validationData ? { validationData: isStaticQr ? args.validationData.toLowerCase() : args.validationData } : {}),
      amountBinding: isStaticQr ? "static_qr" : "common_hash_only", amountMatchesQuote, issueCodes: evidenceIssues,
      fingerprint, ...(hasCrossAttemptCollision ? { conflictingTransactionId: args.transactionId, conflictingFingerprint: fingerprint } : {}),
      deliveryCount: 1, conflictCount: hasCrossAttemptCollision || hasLinkageConflict ? 1 : 0, firstReceivedAt: now, lastReceivedAt: now,
    });
    if (inboxState === "verified" && attempt && intent && tokenIssueEvent) {
      const receiptId = await ctx.db.insert("paymentReceipts", {
        intentId: intent._id, attemptId: attempt._id, userId: attempt.userId, provider: "payfast",
        environment: "sandbox", scope: "payfast_ipn_sandbox_v1", reference: args.basketId,
        verification: "payfast_ipn", outcome: "paid", merchantId, basketId: args.basketId,
        providerTransactionId: args.transactionId,
        transactionIdProvenance: "ipn_field_not_common_hash_authenticated",
        amountVerificationBasis: isStaticQr ? "static_qr_validation_data" : "provider_written_token_amount_binding_assurance",
        currency: "PKR",
        amountMinor: intent.quote.amountMinor, verificationEvidenceId: inboxId, tokenIssueEventId: tokenIssueEvent._id,
        applicationState: "pending", createdAt: now, verifiedAt: now,
      });
      await ctx.db.patch(attempt._id, { status: "paid", receiptId, providerReference: args.transactionId,
        providerStatus: args.errorCode, updatedAt: now });
      await ctx.db.insert("paymentEvents", { intentId: intent._id, attemptId: attempt._id, receiptId,
        kind: "payfast_ipn_verified", environment: "sandbox", createdAt: now });
      await maybeScheduleAuthorizedPayFastReceiptApplication(ctx, receiptId);
    } else if ((inboxState === "failed" || inboxState === "pending") && attempt) {
      await ctx.db.patch(attempt._id, { status: inboxState, providerStatus: args.errorCode, updatedAt: now });
    }
    return { outcome: hasCrossAttemptCollision || hasLinkageConflict ? "conflict" : "recorded", inboxId };
  },
});

function jsonResponse(status: number, body: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}

const productionIpnHandler = async (ctx: ActionCtx, request: Request): Promise<Response> => {
  try { assertProductionIpnEnabled(process.env); }
  catch { return jsonResponse(503, { error: "IPN intake unavailable" }); }
  if (request.method !== "POST") return jsonResponse(405, { error: "Method not allowed" });
  const contentType = (request.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/x-www-form-urlencoded") return jsonResponse(415, { error: "Unsupported content type" });

  let fields: Map<string, string>;
  try { fields = parsePayFastIpnForm(await readBoundedBody(request)); }
  catch { return jsonResponse(400, { error: "Invalid IPN request" }); }
  const headerRequestId = request.headers.get("x-request-id") || "";
  const bodyRequestId = fields.get("x_request_id") || "";
  if (!bounded(headerRequestId, 128) || !bounded(bodyRequestId, 128) || headerRequestId !== bodyRequestId) {
    return jsonResponse(400, { error: "Invalid IPN request" });
  }

  let args: PayFastIpnArgs;
  try {
    args = { basketId: requiredField(fields, "basket_id", 128), transactionId: requiredField(fields, "transaction_id", 128),
      requestId: headerRequestId, bodyRequestId, errorCode: requiredField(fields, "err_code", 32),
      currency: requiredField(fields, "transaction_currency", 16), amount: requiredField(fields, "amount", 64),
      validationHash: requiredField(fields, "validation_hash", 64),
      ...(optionalField(fields, "transaction_amount", 64) ? { transactionAmount: optionalField(fields, "transaction_amount", 64) } : {}),
      ...(optionalField(fields, "merchant_reference_id", 128) ? { merchantReference: optionalField(fields, "merchant_reference_id", 128) } : {}),
      ...(optionalField(fields, "PaymentName", 128) ? { paymentName: optionalField(fields, "PaymentName", 128) } : {}),
      ...(optionalField(fields, "qr_type", 32) ? { qrType: optionalField(fields, "qr_type", 32) } : {}),
      ...(optionalField(fields, "transaction_status", 32) ? { transactionStatus: optionalField(fields, "transaction_status", 32) } : {}),
      ...(optionalField(fields, "validation_data", 64) ? { validationData: optionalField(fields, "validation_data", 64) } : {}) };
    validateInternalArgs(args);
  } catch { return jsonResponse(400, { error: "Invalid IPN request" }); }

  const { merchantId, securedKey } = assertProductionIpnEnabled(process.env);
  const commonValid = await verifyPayFastIpnValidationHash({ basketId: args.basketId, merchantSecretKey: securedKey,
    merchantId, errorCode: args.errorCode, validationHash: args.validationHash });
  if (!commonValid) return jsonResponse(400, { error: "Invalid IPN request" });
  if (args.qrType?.trim().toUpperCase() === "STATIC" && (!args.transactionAmount || !args.validationData
    || !await verifyPayFastStaticQrValidationData({ basketId: args.basketId, merchantSecretKey: securedKey,
      merchantId, errorCode: args.errorCode, validationHash: args.validationHash, transactionId: args.transactionId,
      transactionAmount: args.transactionAmount, validationData: args.validationData }))) {
    return jsonResponse(400, { error: "Invalid IPN request" });
  }
  try { await ctx.runMutation(productionIpnIngestReference, args); }
  catch { return jsonResponse(503, { error: "IPN intake temporarily unavailable" }); }
  // v1.2 requires an HTTP 200 and this echo body for accepted deliveries. The
  // successful result remains review-only until independently bound evidence exists.
  return jsonResponse(200, { timestamp: new Date().toISOString(), "x-request-id": args.requestId,
    merchant_id: merchantId, basket_id: args.basketId });
};

export const payFastProductionIpnHandler = httpAction(productionIpnHandler);

export const payFastSandboxIpnHandler = httpAction(async (ctx, request) => {
  if (process.env.PAYFAST_ENV === "production") return productionIpnHandler(ctx, request);
  try {
    assertPayFastSandboxIpnEnabled(process.env);
  } catch {
    return jsonResponse(503, { error: "IPN intake unavailable" });
  }
  const contentType = (request.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/x-www-form-urlencoded") return jsonResponse(415, { error: "Unsupported content type" });

  let fields: Map<string, string>;
  try {
    fields = parsePayFastIpnForm(await readBoundedBody(request));
  } catch {
    return jsonResponse(400, { error: "Invalid IPN request" });
  }

  const headerRequestId = request.headers.get("x-request-id") || "";
  const bodyRequestId = fields.get("x_request_id") || "";
  if (!bounded(headerRequestId, 128) || !bounded(bodyRequestId, 128) || headerRequestId !== bodyRequestId) {
    return jsonResponse(400, { error: "Invalid IPN request" });
  }

  let args: PayFastIpnArgs;
  try {
    args = {
      basketId: requiredField(fields, "basket_id", 128),
      transactionId: requiredField(fields, "transaction_id", 128),
      requestId: headerRequestId,
      bodyRequestId,
      errorCode: requiredField(fields, "err_code", 32),
      currency: requiredField(fields, "transaction_currency", 16),
      amount: requiredField(fields, "amount", 64),
      validationHash: requiredField(fields, "validation_hash", 64),
      ...(optionalField(fields, "transaction_amount", 64) ? { transactionAmount: optionalField(fields, "transaction_amount", 64) } : {}),
      ...(optionalField(fields, "merchant_reference_id", 128) ? { merchantReference: optionalField(fields, "merchant_reference_id", 128) } : {}),
      ...(optionalField(fields, "PaymentName", 128) ? { paymentName: optionalField(fields, "PaymentName", 128) } : {}),
      ...(optionalField(fields, "qr_type", 32) ? { qrType: optionalField(fields, "qr_type", 32) } : {}),
      ...(optionalField(fields, "transaction_status", 32) ? { transactionStatus: optionalField(fields, "transaction_status", 32) } : {}),
      ...(optionalField(fields, "validation_data", 64) ? { validationData: optionalField(fields, "validation_data", 64) } : {}),
    };
  } catch {
    return jsonResponse(400, { error: "Invalid IPN request" });
  }

  let merchantId: string | null = null;
  try { merchantId = await ctx.runQuery(merchantForBasketReference, { basketId: args.basketId }); } catch {}
  if (!merchantId || merchantId !== configuredPayFastSandboxMerchantId(process.env)) {
    return jsonResponse(400, { error: "Invalid IPN request" });
  }
  const securedKey = process.env.PAYFAST_SANDBOX_SECURED_KEY || "";
  const commonValid = await verifyPayFastIpnValidationHash({ basketId: args.basketId, merchantSecretKey: securedKey,
    merchantId, errorCode: args.errorCode, validationHash: args.validationHash });
  if (!commonValid) return jsonResponse(400, { error: "Invalid IPN request" });
  if (args.qrType?.trim().toUpperCase() === "STATIC") {
    if (!args.transactionAmount || !args.validationData || !await verifyPayFastStaticQrValidationData({
      basketId: args.basketId, merchantSecretKey: securedKey, merchantId, errorCode: args.errorCode,
      validationHash: args.validationHash, transactionId: args.transactionId,
      transactionAmount: args.transactionAmount, validationData: args.validationData,
    })) return jsonResponse(400, { error: "Invalid IPN request" });
  }

  let result: IngestResult;
  try {
    result = await ctx.runMutation(ingestReference, args);
  } catch {
    // A transient Convex failure must remain retryable; do not acknowledge unpersisted IPN data.
    return jsonResponse(503, { error: "IPN intake temporarily unavailable" });
  }
  return jsonResponse(200, { timestamp: new Date().toISOString(), "x-request-id": args.requestId,
    merchant_id: merchantId, basket_id: args.basketId });
});
