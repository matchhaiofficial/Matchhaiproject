import { v } from "convex/values";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import { action, internalAction, internalMutation, internalQuery, type ActionCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { authComponent } from "./auth";
import { isAccountSuspensionActive } from "./accountStatusPolicy";
import { assertKycFullyVerified } from "./kycGate";
import { isKycVerificationBypassEnabled, isPhoneOtpBypassEnabled } from "./kycGate";
import { assertPayFastSandboxPreparationEnabled } from "./paymentModel";
import { requestPayFastAccessToken } from "./payfastHostedToken";
import { formatPayFastOrderDate } from "./payfastOrderDate";
import { configuredPayFastSandboxMerchantId, payFastSandboxAttemptMerchantId } from "./payfastSandboxMerchant";
import { createPayFastLaunch } from "./payfastBrowser";
import { isPayFastPilotInitiationEnabled } from "./payfastPilot";
import { getPayFastCheckoutConfiguration } from "./payfastCheckoutConfiguration";

const tokenRequestFields = {
  environment: v.literal("sandbox"),
  basketId: v.string(),
  amountMinor: v.number(),
  currency: v.literal("PKR"),
  merchantId: v.union(v.literal("14833"), v.literal("102")),
};

type SandboxTokenRequestArgs = { attemptId: Id<"paymentTransactions"> };
type OwnedSandboxTokenRequestArgs = SandboxTokenRequestArgs & { ownerUserId: Id<"users"> };
type SandboxTokenRequest = {
  environment: "sandbox";
  basketId: string;
  amountMinor: number;
  currency: "PKR";
  merchantId: "14833" | "102";
};

const claimSandboxTokenRequestReference = makeFunctionReference<"mutation", OwnedSandboxTokenRequestArgs & { claimId: string }, SandboxTokenRequest>(
  "payfastTokenAction:claimSandboxTokenRequest",
) as unknown as FunctionReference<"mutation", "internal", OwnedSandboxTokenRequestArgs & { claimId: string }, SandboxTokenRequest>;
const resolveSandboxTokenRequestReference = makeFunctionReference<"mutation", SandboxTokenRequestArgs & { claimId: string; state: "issued" | "unknown" }, boolean>(
  "payfastTokenAction:resolveSandboxTokenRequest",
) as unknown as FunctionReference<"mutation", "internal", SandboxTokenRequestArgs & { claimId: string; state: "issued" | "unknown" }, boolean>;
const authorizeSandboxAttemptReference = makeFunctionReference<"query", { attemptId: Id<"paymentTransactions">; authIds: string[] }, Id<"users"> | null>(
  "payfastTokenAction:authorizeSandboxAttempt",
) as unknown as FunctionReference<"query", "internal", { attemptId: Id<"paymentTransactions">; authIds: string[] }, Id<"users"> | null>;
const requestSandboxAccessTokenReference = makeFunctionReference<"action", { attemptId: Id<"paymentTransactions">; ownerUserId: Id<"users"> }, { accessToken: string }>(
  "payfastTokenAction:requestSandboxAccessToken",
) as unknown as FunctionReference<"action", "internal", { attemptId: Id<"paymentTransactions">; ownerUserId: Id<"users"> }, { accessToken: string }>;

const checkoutProfileReference = makeFunctionReference<"query", { attemptId: Id<"paymentTransactions">; ownerUserId: Id<"users"> }, {
  basketId: string; amount: string; customerEmail: string; customerMobile: string; merchantId: "14833" | "102";
}>("payfastTokenAction:getSandboxCheckoutProfile") as unknown as FunctionReference<"query", "internal",
  { attemptId: Id<"paymentTransactions">; ownerUserId: Id<"users"> },
  { basketId: string; amount: string; customerEmail: string; customerMobile: string; merchantId: "14833" | "102" }>;

/** Resolves an authenticated action identity to the owning Matchhai profile before token delivery. */
export const authorizeSandboxAttempt = internalQuery({
  args: { attemptId: v.id("paymentTransactions"), authIds: v.array(v.string()) },
  returns: v.union(v.id("users"), v.null()),
  handler: async (ctx, args) => {
    if (args.authIds.length > 8 || args.authIds.some((value) => !value || value.length > 512)) return null;
    const attempt = await ctx.db.get(args.attemptId);
    if (!attempt) return null;
    let matchedUserId: Id<"users"> | null = null;
    for (const authId of args.authIds) {
      const user = await ctx.db.query("users").withIndex("by_authId", (q) => q.eq("authId", authId)).unique();
      if (!user) continue;
      if (matchedUserId !== null && matchedUserId !== user._id) return null;
      matchedUserId = user._id;
    }
    return matchedUserId === attempt.userId ? matchedUserId : null;
  },
});

export const getSandboxCheckoutProfile = internalQuery({
  args: { attemptId: v.id("paymentTransactions"), ownerUserId: v.id("users") },
  returns: v.object({ basketId: v.string(), amount: v.string(), customerEmail: v.string(), customerMobile: v.string(), merchantId: v.union(v.literal("14833"), v.literal("102")) }),
  handler: async (ctx, args) => {
    if (isKycVerificationBypassEnabled() || isPhoneOtpBypassEnabled()) {
      throw new Error("PayFast UAT requires KYC and phone OTP bypasses to be disabled.");
    }
    const attempt = await ctx.db.get(args.attemptId);
    const user = await ctx.db.get(args.ownerUserId);
    if (!attempt || attempt.userId !== args.ownerUserId || !user || user.accountType !== "player"
      || user.isDemo !== true || !user.seedSource || user.kycVerificationStatus !== "verified"
      || user.phoneValidated !== true || user.phoneOtpVerified !== true || !user.phoneOtpVerifiedAt
      || !user.email || !/^\S+@\S+\.\S+$/.test(user.email)
      || !user.phone || !/^\+[1-9]\d{7,14}$/.test(user.phone)
      || attempt.provider !== "payfast" || attempt.environment !== "sandbox"
      || attempt.status !== "created" || !Number.isSafeInteger(attempt.amountMinor) || Number(attempt.amountMinor) <= 0 || attempt.currency !== "PKR"
      || !payFastSandboxAttemptMerchantId(attempt.payfastMerchantId)
      || attempt.orderRefNum !== `PF${attempt.paymentIntentId}`) {
      throw new Error("PayFast UAT account or PKR 100 attempt requires review.");
    }
    assertKycFullyVerified(user);
    return { basketId: attempt.orderRefNum, amount: (Number(attempt.amountMinor) / 100).toFixed(2), customerEmail: user.email,
      merchantId: payFastSandboxAttemptMerchantId(attempt.payfastMerchantId)!,
      customerMobile: user.phone };
  },
});

function identityAuthIds(identity: NonNullable<Awaited<ReturnType<ActionCtx["auth"]["getUserIdentity"]>>>, authUser: Record<string, unknown> | null) {
  const values: Array<string | null | undefined> = [
    identity.tokenIdentifier, identity.subject,
    typeof authUser?.userId === "string" ? authUser.userId : null,
    typeof authUser?.id === "string" ? authUser.id : null,
    typeof authUser?._id === "string" ? authUser._id : null,
  ];
  for (const raw of [identity.tokenIdentifier, identity.subject]) {
    if (raw.includes("|")) values.push(raw.split("|").pop());
  }
  return Array.from(new Set(values.map((value) => String(value || "").trim()).filter(Boolean)));
}

/** Public sandbox entry point: the caller can receive a token only for their own stored attempt. */
export const requestMySandboxAccessToken = action({
  args: { attemptId: v.id("paymentTransactions") },
  returns: v.object({ accessToken: v.string() }),
  handler: async (): Promise<{ accessToken: string }> => {
    throw new Error("Direct PayFast token requests are disabled; use the owner-authorized Hosted Checkout launch.");
  },
});

const hostedCheckoutResultValidator = v.object({ launchUrl: v.string(), expiresAt: v.number(), attemptId: v.id("paymentTransactions") });

function requiredCheckoutConfiguration(env: Record<string, string | undefined>) {
  const required = (name: string, max: number) => {
    const value = String(env[name] || "");
    if (!value || value !== value.trim() || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) {
      throw new Error("PayFast UAT checkout configuration is incomplete.");
    }
    return value;
  };
  const siteUrl = env.CONVEX_SITE_URL;
  if (siteUrl !== "https://ardent-lynx-28.convex.site") {
    throw new Error("PayFast UAT callback origin is unavailable for the authorized development deployment.");
  }
  const originsRaw = String(env.PAYFAST_UAT_APPROVED_ISSUER_ORIGINS || "");
  const approvedIssuerOrigins = originsRaw ? originsRaw.split(",").map((origin) => origin.trim()) : [];
  if (approvedIssuerOrigins.length > 8 || approvedIssuerOrigins.some((origin) => {
    try {
      const url = new URL(origin);
      return url.protocol !== "https:" || url.origin !== origin || url.pathname !== "/"
        || url.search !== "" || url.hash !== "" || url.username !== "" || url.password !== "";
    } catch { return true; }
  })) throw new Error("PayFast UAT issuer-origin configuration is invalid.");
  const processCode = required("PAYFAST_UAT_PROCESS_CODE", 3);
  if (processCode !== "00" && processCode !== "000") {
    throw new Error("PayFast UAT checkout configuration is incomplete.");
  }
  const callbackOrigin = siteUrl;
  return {
    callbackOrigin,
    merchantName: required("PAYFAST_UAT_MERCHANT_NAME", 128),
    processCode: processCode as "00" | "000",
    signature: required("PAYFAST_UAT_SIGNATURE", 128),
    version: required("PAYFAST_UAT_VERSION", 128),
    transactionDescription: required("PAYFAST_UAT_TXNDESC", 256),
    approvedIssuerOrigins,
  };
}

/** One explicit, owner-authorized UAT launch. All config is checked before token issuance. */
export const launchMySandboxHostedCheckout = action({
  args: { attemptId: v.id("paymentTransactions") },
  returns: hostedCheckoutResultValidator,
  handler: async (ctx, args) => {
    assertTokenRequestEnabled(process.env);
    if (process.env.PAYFAST_UAT_CHECKOUT_LAUNCH_ENABLED !== "1") {
      throw new Error("PayFast UAT checkout launch is disabled.");
    }
    if (process.env.PAYFAST_IPN_SANDBOX_ENABLED !== "1") {
      throw new Error("PayFast UAT checkout requires the sandbox IPN review endpoint to be enabled.");
    }
    if (process.env.PAYFAST_OPEN_011_PRODUCTION_AUTHORIZED === "1"
      || process.env.PAYFAST_PRODUCTION_TOKEN_REQUEST_ENABLED === "1"
      || process.env.PAYFAST_PRODUCTION_IPN_ENABLED === "1") {
      throw new Error("PayFast UAT checkout is unavailable while a production payment gate is enabled.");
    }
    const checkout = requiredCheckoutConfiguration(process.env);
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Unauthenticated");
    let authUser: Record<string, unknown> | null = null;
    try { authUser = await authComponent.getAuthUser(ctx) as unknown as Record<string, unknown> | null; } catch {}
    const ownerUserId = await ctx.runQuery(authorizeSandboxAttemptReference, {
      attemptId: args.attemptId, authIds: identityAuthIds(identity, authUser),
    });
    if (!ownerUserId || String(ownerUserId) !== process.env.PAYFAST_UAT_OWNER_USER_ID) {
      throw new Error("PayFast UAT checkout is restricted to its explicitly configured owner.");
    }
    const profile = await ctx.runQuery(checkoutProfileReference, { attemptId: args.attemptId, ownerUserId });
    const merchantId = configuredPayFastSandboxMerchantId(process.env);
    if (!merchantId || merchantId !== profile.merchantId
      || !process.env.PAYFAST_SANDBOX_SECURED_KEY) {
      throw new Error("PayFast UAT merchant configuration does not match this attempt.");
    }
    const { accessToken } = await ctx.runAction(requestSandboxAccessTokenReference,
      { attemptId: args.attemptId, ownerUserId });
    const ipnUrl = `${checkout.callbackOrigin}/payments/payfast/ipn`;
    const orderDate = formatPayFastOrderDate(new Date());
    const grant = `${crypto.randomUUID().replaceAll("-", "")}${crypto.randomUUID().replaceAll("-", "")}`;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(grant));
    const grantHash = Array.from(new Uint8Array(digest), (part) => part.toString(16).padStart(2, "0")).join("");
    const formFields = [
      ["TOKEN", accessToken], ["MERCHANT_ID", merchantId], ["MERCHANT_NAME", checkout.merchantName],
      ["PROCCODE", checkout.processCode], ["CURRENCY_CODE", "PKR"], ["TXNAMT", profile.amount],
      ["BASKET_ID", profile.basketId], ["ORDER_DATE", orderDate], ["CUSTOMER_MOBILE_NO", profile.customerMobile],
      ["CUSTOMER_EMAIL_ADDRESS", profile.customerEmail], ["SIGNATURE", checkout.signature], ["VERSION", checkout.version],
      ["TXNDESC", checkout.transactionDescription], ["STORE_ID", ""], ["BILL_NUMBER", ""], ["CUSTOMER_ID", ""],
      ["ADDITIONAL_VALUE", orderDate], ["RECURRING_TXN", ""],
      ["SUCCESS_URL", `${checkout.callbackOrigin}/payments/payfast/success?attemptId=${encodeURIComponent(args.attemptId)}`],
      ["FAILURE_URL", `${checkout.callbackOrigin}/payments/payfast/failure?attemptId=${encodeURIComponent(args.attemptId)}`],
      ["CHECKOUT_URL", ipnUrl], ["TRAN_TYPE", "ECOMM_PURCHASE"],
    ].map(([name, value]) => ({ name, value }));
    const launch = await createPayFastLaunch(ctx, grantHash, args.attemptId, ownerUserId, merchantId, formFields);
    return { launchUrl: `${checkout.callbackOrigin}/payments/payfast/launch?attemptId=${encodeURIComponent(args.attemptId)}#${grant}`,
      expiresAt: launch.expiresAt, attemptId: args.attemptId };
  },
});

const getProductionCheckoutProfileReference = makeFunctionReference<"query", { attemptId: Id<"paymentTransactions">; ownerUserId: Id<"users"> }, {
  basketId: string; amount: string; customerEmail: string; customerMobile: string; merchantId: "795495";
}>("payfastTokenAction:getProductionCheckoutProfile") as unknown as FunctionReference<"query", "internal",
  { attemptId: Id<"paymentTransactions">; ownerUserId: Id<"users"> },
  { basketId: string; amount: string; customerEmail: string; customerMobile: string; merchantId: "795495" }>;
const claimProductionTokenReference = makeFunctionReference<"mutation", { attemptId: Id<"paymentTransactions">; ownerUserId: Id<"users">; claimId: string }, {
  environment: "production"; basketId: string; amountMinor: number; currency: "PKR"; merchantId: "795495";
}>("payfastTokenAction:claimProductionTokenRequest") as unknown as FunctionReference<"mutation", "internal",
  { attemptId: Id<"paymentTransactions">; ownerUserId: Id<"users">; claimId: string },
  { environment: "production"; basketId: string; amountMinor: number; currency: "PKR"; merchantId: "795495" }>;
const resolveProductionTokenReference = makeFunctionReference<"mutation", { attemptId: Id<"paymentTransactions">; claimId: string; state: "issued" | "unknown" }, boolean>(
  "payfastTokenAction:resolveProductionTokenRequest") as unknown as FunctionReference<"mutation", "internal",
  { attemptId: Id<"paymentTransactions">; claimId: string; state: "issued" | "unknown" }, boolean>;

export const getProductionCheckoutProfile = internalQuery({
  args: { attemptId: v.id("paymentTransactions"), ownerUserId: v.id("users") },
  returns: v.object({ basketId: v.string(), amount: v.string(), customerEmail: v.string(), customerMobile: v.string(), merchantId: v.literal("795495") }),
  handler: async (ctx, args) => {
    const attempt = await ctx.db.get(args.attemptId);
    const owner = await ctx.db.get(args.ownerUserId);
    const intent = attempt?.paymentIntentId ? await ctx.db.get(attempt.paymentIntentId) : null;
    const pilots = await ctx.db.query("payfastPilotAttempts").withIndex("by_providerAttemptId", (q) => q.eq("providerAttemptId", attempt?.orderRefNum || "")).take(2);
    const purposeMatches = intent?.purpose.kind === "wallet_topup"
      ? attempt?.kind === "wallet_topup" && intent.quote.source === "customer_topup"
      : intent?.purpose.kind === "booking_intent"
        ? attempt?.kind === "booking_intent" && intent.quote.source === "booking_intent"
          && intent.purpose.bookingIntentId === intent.quote.bookingIntentId
        : intent?.purpose.kind === "team_challenge_hold"
          ? attempt?.kind === "wallet_topup" && intent.quote.source === "team_challenge"
            && intent.purpose.challengeId === intent.quote.challengeId && intent.purpose.side === intent.quote.side
          : false;
    if (!attempt || !owner || !intent || owner.accountType !== "player" || owner.isDemo === true
      || !owner.email || !/^\S+@\S+\.\S+$/.test(owner.email) || !owner.phone || !/^\+[1-9]\d{7,14}$/.test(owner.phone)
      || attempt.userId !== owner._id || attempt.provider !== "payfast" || attempt.environment !== "production"
      || attempt.status !== "created" || attempt.payfastMerchantId !== "795495" || attempt.payfastTokenRequestState !== undefined
      || attempt.paymentIntentId !== intent._id || intent.userId !== owner._id || intent.environment !== "production"
      || intent.state !== "created" || intent.quote.currency !== "PKR" || !Number.isSafeInteger(intent.quote.amountMinor)
      || intent.quote.amountMinor <= 0 || !purposeMatches
      || attempt.amountMinor !== intent.quote.amountMinor || attempt.currency !== "PKR" || attempt.orderRefNum !== `PF${String(intent._id)}`
      || pilots.length !== 1 || pilots[0].paymentAttemptId !== attempt._id || pilots[0].intentId !== intent._id
      || pilots[0].payerUserId !== owner._id || pilots[0].amountMinor !== attempt.amountMinor
      || pilots[0].state !== "reserved") {
      throw new Error("Production attempt does not match its payer, immutable quote or pilot reservation.");
    }
    assertKycFullyVerified(owner);
    return { basketId: attempt.orderRefNum, amount: (attempt.amountMinor! / 100).toFixed(2),
      customerEmail: owner.email, customerMobile: owner.phone, merchantId: "795495" as const };
  },
});

export const claimProductionTokenRequest = internalMutation({
  args: { attemptId: v.id("paymentTransactions"), ownerUserId: v.id("users"), claimId: v.string() },
  returns: v.object({ environment: v.literal("production"), basketId: v.string(), amountMinor: v.number(),
    currency: v.literal("PKR"), merchantId: v.literal("795495") }),
  handler: async (ctx, args) => {
    if (!isPayFastPilotInitiationEnabled(process.env) || process.env.PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED !== "1"
      || !/^[0-9a-f-]{36}$/i.test(args.claimId)) throw new Error("PayFast production token request is disabled.");
    const attempt = await ctx.db.get(args.attemptId);
    if (!attempt || attempt.userId !== args.ownerUserId || attempt.provider !== "payfast" || attempt.environment !== "production"
      || attempt.payfastMerchantId !== "795495" || attempt.status !== "created" || attempt.payfastTokenRequestState !== undefined
      || !attempt.paymentIntentId) throw new Error("Production token request cannot be retried or reassigned.");
    const [pilotRows, callbackRows] = await Promise.all([
      ctx.db.query("payfastPilotAttempts").withIndex("by_providerAttemptId", (q) => q.eq("providerAttemptId", attempt.orderRefNum)).take(2),
      ctx.db.query("payfastIpnInbox").withIndex("by_basketId_and_transactionId", (q) => q.eq("basketId", attempt.orderRefNum)).take(1),
    ]);
    const budget = await ctx.db.query("payfastPilotBudgets").withIndex("by_pilotKey", (q) => q.eq("pilotKey", "founder_controlled_2026_v1")).unique();
    if (pilotRows.length !== 1 || pilotRows[0].paymentAttemptId !== attempt._id || pilotRows[0].state !== "reserved"
      || callbackRows.length || !budget?.initiationEnabled) throw new Error("Production pilot reservation or callback state requires review.");
    const startedAt = Date.now();
    await ctx.db.patch(attempt._id, { payfastTokenRequestState: "requesting", payfastTokenRequestClaimId: args.claimId,
      payfastTokenRequestStartedAt: startedAt });
    await ctx.db.insert("paymentEvents", { intentId: attempt.paymentIntentId, attemptId: attempt._id,
      kind: "payfast_token_request_claimed", environment: "production", createdAt: startedAt });
    return { environment: "production" as const, basketId: attempt.orderRefNum,
      amountMinor: attempt.amountMinor!, currency: "PKR" as const, merchantId: "795495" as const };
  },
});

export const resolveProductionTokenRequest = internalMutation({
  args: { attemptId: v.id("paymentTransactions"), claimId: v.string(), state: v.union(v.literal("issued"), v.literal("unknown")) },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const attempt = await ctx.db.get(args.attemptId);
    if (!attempt || attempt.provider !== "payfast" || attempt.environment !== "production"
      || attempt.payfastTokenRequestState !== "requesting" || attempt.payfastTokenRequestClaimId !== args.claimId
      || !attempt.paymentIntentId) throw new Error("Production token request state requires review.");
    const callbacks = args.state === "issued" ? await ctx.db.query("payfastIpnInbox")
      .withIndex("by_basketId_and_transactionId", (q) => q.eq("basketId", attempt.orderRefNum)).take(2) : [];
    const withheld = args.state === "issued" && callbacks.length > 0;
    const state = withheld ? "unknown" as const : args.state;
    const now = Date.now();
    await ctx.db.patch(attempt._id, { payfastTokenRequestState: state, payfastTokenRequestResolvedAt: now,
      ...(state === "unknown" ? { status: "pending" as const } : {}) });
    await ctx.db.insert("paymentEvents", { intentId: attempt.paymentIntentId, attemptId: attempt._id,
      kind: withheld ? "payfast_token_issued_withheld_for_review" : state === "issued" ? "payfast_token_issued" : "payfast_token_outcome_unknown",
      environment: "production", createdAt: now });
    const pilots = await ctx.db.query("payfastPilotAttempts").withIndex("by_providerAttemptId", (q) => q.eq("providerAttemptId", attempt.orderRefNum)).take(2);
    if (pilots.length === 1) await ctx.db.patch(pilots[0]._id, { state: withheld ? "needs_review" : state === "issued" ? "submitted" : "unknown", updatedAt: now });
    return args.state === "issued" && !withheld;
  },
});

function requiredProductionCheckoutField(name: string, maxLength: number): string {
  const value = String(process.env[name] || "");
  if (!value || value !== value.trim() || value.length > maxLength || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error("PayFast production Hosted Checkout configuration is incomplete.");
  }
  return value;
}

export const launchMyProductionHostedCheckout = action({
  args: { attemptId: v.id("paymentTransactions") },
  returns: hostedCheckoutResultValidator,
  handler: async (ctx, args) => {
    if (!isPayFastPilotInitiationEnabled(process.env) || process.env.PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED !== "1") {
      throw new Error("PayFast production Hosted Checkout is disabled.");
    }
    const checkout = getPayFastCheckoutConfiguration(process.env);
    const processCode = requiredProductionCheckoutField("PAYFAST_PRODUCTION_PROCESS_CODE", 3);
    if (processCode !== "00" && processCode !== "000") throw new Error("PayFast production process code is invalid.");
    const checkoutFields = { merchantName: requiredProductionCheckoutField("PAYFAST_PRODUCTION_MERCHANT_NAME", 128),
      processCode, signature: requiredProductionCheckoutField("PAYFAST_PRODUCTION_SIGNATURE", 128),
      version: requiredProductionCheckoutField("PAYFAST_PRODUCTION_VERSION", 128),
      transactionDescription: requiredProductionCheckoutField("PAYFAST_PRODUCTION_TXNDESC", 256) };
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Unauthenticated");
    let authUser: Record<string, unknown> | null = null;
    try { authUser = await authComponent.getAuthUser(ctx) as unknown as Record<string, unknown> | null; } catch {}
    const ownerUserId = await ctx.runQuery(authorizeSandboxAttemptReference, {
      attemptId: args.attemptId, authIds: identityAuthIds(identity, authUser),
    });
    if (!ownerUserId) throw new Error("Production payment attempt is not owned by the authenticated payer.");
    const profile = await ctx.runQuery(getProductionCheckoutProfileReference, { attemptId: args.attemptId, ownerUserId });
    const claimId = crypto.randomUUID();
    const request = await ctx.runMutation(claimProductionTokenReference, { attemptId: args.attemptId, ownerUserId, claimId });
    let accessToken: string;
    try {
      accessToken = await requestPayFastAccessToken({ ...request, securedKey: String(process.env.PAYFAST_PRODUCTION_SECURED_KEY || "") });
    } catch {
      await ctx.runMutation(resolveProductionTokenReference, { attemptId: args.attemptId, claimId, state: "unknown" });
      throw new Error("PayFast production token outcome is unknown; the pilot reservation remains consumed for review.");
    }
    const canLaunch = await ctx.runMutation(resolveProductionTokenReference, { attemptId: args.attemptId, claimId, state: "issued" });
    if (!canLaunch) throw new Error("Production callback evidence arrived during token issuance; checkout launch was withheld.");
    const ipnUrl = `${checkout.callbackOrigin}/payments/payfast/ipn`;
    const orderDate = formatPayFastOrderDate(new Date());
    const grant = `${crypto.randomUUID().replaceAll("-", "")}${crypto.randomUUID().replaceAll("-", "")}`;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(grant));
    const grantHash = Array.from(new Uint8Array(digest), (part) => part.toString(16).padStart(2, "0")).join("");
    const formFields = [
      ["TOKEN", accessToken], ["MERCHANT_ID", "795495"], ["MERCHANT_NAME", checkoutFields.merchantName],
      ["PROCCODE", checkoutFields.processCode], ["CURRENCY_CODE", "PKR"], ["TXNAMT", profile.amount],
      ["BASKET_ID", profile.basketId], ["ORDER_DATE", orderDate], ["CUSTOMER_MOBILE_NO", profile.customerMobile],
      ["CUSTOMER_EMAIL_ADDRESS", profile.customerEmail], ["SIGNATURE", checkoutFields.signature], ["VERSION", checkoutFields.version],
      ["TXNDESC", checkoutFields.transactionDescription], ["STORE_ID", ""], ["BILL_NUMBER", ""], ["CUSTOMER_ID", ""],
      ["ADDITIONAL_VALUE", orderDate], ["RECURRING_TXN", ""],
      ["SUCCESS_URL", `${checkout.callbackOrigin}/payments/payfast/success?attemptId=${encodeURIComponent(args.attemptId)}`],
      ["FAILURE_URL", `${checkout.callbackOrigin}/payments/payfast/failure?attemptId=${encodeURIComponent(args.attemptId)}`],
      ["CHECKOUT_URL", ipnUrl], ["TRAN_TYPE", "ECOMM_PURCHASE"],
    ].map(([name, value]) => ({ name, value }));
    const launch = await createPayFastLaunch(ctx, grantHash, args.attemptId, ownerUserId, "795495", formFields);
    return { launchUrl: `${checkout.callbackOrigin}/payments/payfast/launch?attemptId=${encodeURIComponent(args.attemptId)}#${grant}`,
      expiresAt: launch.expiresAt, attemptId: args.attemptId };
  },
});

function assertTokenRequestEnabled(env: Record<string, string | undefined>) {
  assertPayFastSandboxPreparationEnabled(env);
  if (env.PAYFAST_TASK09_PROVIDER_REQUESTS_ALLOWED !== "1") {
    throw new Error("PayFast provider requests remain disabled until separate authorization.");
  }
  if (env.PAYFAST_UAT_CREDENTIALS_CONFIRMED_SAFE !== "1") {
    throw new Error("PayFast UAT provider requests require Founder confirmation that sandbox credentials are safe to use.");
  }
  if (isKycVerificationBypassEnabled() || isPhoneOtpBypassEnabled()) {
    throw new Error("PayFast UAT requires KYC and phone OTP bypasses to be disabled.");
  }
  if (env.PAYFAST_OPEN_010_PROVIDER_SUBMISSION_AUTHORIZED !== "1") {
    throw new Error("PayFast provider submission requires separate OPEN-010 Founder authorization.");
  }
  if (env.PAYFAST_TOKEN_REQUEST_ENABLED !== "1") {
    throw new Error("PayFast sandbox token requests are unavailable in this environment.");
  }
}

async function loadSandboxTokenRequest(ctx: QueryCtx | MutationCtx, attemptId: Id<"paymentTransactions">): Promise<SandboxTokenRequest> {
  const attempt = await ctx.db.get(attemptId);
  if (!attempt || attempt.provider !== "payfast" || attempt.environment !== "sandbox"
    || attempt.status !== "created" || !["wallet_topup", "booking_intent"].includes(String(attempt.kind)) || attempt.currency !== "PKR"
    || attempt.checkoutToken !== undefined || attempt.payfastTokenRequestState !== undefined
    || attempt.payfastTokenRequestClaimId !== undefined || attempt.payfastTokenRequestStartedAt !== undefined
    || attempt.payfastTokenRequestResolvedAt !== undefined || attempt.authToken !== undefined || attempt.processedAt !== undefined
    || attempt.receiptId !== undefined || attempt.providerReference !== undefined
    || attempt.checkoutUrl !== undefined || attempt.appReturnUrl !== undefined || attempt.providerStatus !== undefined
    || attempt.providerDescription !== undefined || attempt.providerPayload !== undefined || attempt.paymentMethod !== undefined
    || attempt.callbackCount !== undefined || attempt.lastCallbackAt !== undefined || attempt.lastError !== undefined
    || attempt.expiresAt !== undefined || attempt.nextReconcileAt !== undefined || attempt.inquiryClaimGeneration !== undefined
    || attempt.inquiryClaimExpiresAt !== undefined || attempt.nextInquiryAt !== undefined || attempt.reconcileScheduledAt !== undefined
    || attempt.mockScenario !== undefined || attempt.mockJobId !== undefined || attempt.mockGeneration !== undefined
    || !attempt.paymentIntentId || !attempt.attemptRequestKey || !/^[A-Za-z0-9._:-]{1,128}$/.test(attempt.attemptRequestKey)) {
    throw new Error("PayFast sandbox attempt requires review.");
  }

  const intent = await ctx.db.get(attempt.paymentIntentId);
  const purposeIdentity = intent?.purpose.kind === "wallet_topup" ? "wallet_topup"
    : intent?.purpose.kind === "booking_intent" ? JSON.stringify(["booking_intent", String(intent.purpose.bookingIntentId)])
      : intent?.purpose.kind === "team_challenge_hold" ? JSON.stringify(["team_challenge_hold", String(intent.purpose.challengeId), intent.purpose.side]) : "invalid";
  if (!intent || intent.userId !== attempt.userId || intent.environment !== "sandbox" || intent.state !== "created"
    || intent.quote.version !== 1 || intent.quote.currency !== "PKR"
    || !Number.isSafeInteger(intent.quote.amountMinor) || intent.quote.amountMinor <= 0
    || attempt.kind !== (intent.purpose.kind === "booking_intent" ? "booking_intent" : "wallet_topup")
    || (intent.purpose.kind === "wallet_topup" && (intent.quote.source !== "customer_topup"
      || intent.requestIdentity !== JSON.stringify([1, "payfast", "sandbox", "wallet_topup", intent.quote.amountMinor, "PKR"])))
    || (intent.purpose.kind === "booking_intent" && (intent.quote.source !== "booking_intent"
      || intent.quote.bookingIntentId !== intent.purpose.bookingIntentId))
    || (intent.purpose.kind === "team_challenge_hold" && (intent.quote.source !== "team_challenge"
      || intent.quote.challengeId !== intent.purpose.challengeId || intent.quote.side !== intent.purpose.side))
    || intent.requestIdentity !== JSON.stringify([1, "payfast", "sandbox", purposeIdentity, intent.quote.amountMinor, "PKR"])
    || attempt.amountMinor !== intent.quote.amountMinor
    || attempt.amount !== intent.quote.amountMinor / 100
    || attempt.orderRefNum !== `PF${intent._id}`
    ) {
    throw new Error("PayFast sandbox attempt quote requires review.");
  }

  const user = await ctx.db.get(attempt.userId);
  if (!user || isAccountSuspensionActive(user)) throw new Error("PayFast sandbox account is unavailable.");
  assertKycFullyVerified(user);

  const attempts = await ctx.db.query("paymentTransactions")
    .withIndex("by_paymentIntentId", (q) => q.eq("paymentIntentId", intent._id)).take(2);
  const references = await ctx.db.query("paymentTransactions")
    .withIndex("by_orderRefNum", (q) => q.eq("orderRefNum", attempt.orderRefNum)).take(2);
  if (attempts.length !== 1 || attempts[0]._id !== attempt._id
    || references.length !== 1 || references[0]._id !== attempt._id) {
    throw new Error("PayFast sandbox attempt identity requires review.");
  }

  const merchantId = payFastSandboxAttemptMerchantId(attempt.payfastMerchantId);
  if (!merchantId || configuredPayFastSandboxMerchantId(process.env) !== merchantId) {
    throw new Error("PayFast sandbox merchant configuration does not match this attempt.");
  }
  if (!process.env.PAYFAST_SANDBOX_SECURED_KEY) {
    throw new Error("PayFast sandbox merchant credentials are unavailable.");
  }
  return { environment: "sandbox", basketId: attempt.orderRefNum,
    amountMinor: intent.quote.amountMinor, currency: "PKR", merchantId };
}

/** Atomically gives one action invocation exclusive permission to contact PayFast for this attempt. */
export const claimSandboxTokenRequest = internalMutation({
  args: { attemptId: v.id("paymentTransactions"), ownerUserId: v.id("users"), claimId: v.string() },
  returns: v.object(tokenRequestFields),
  handler: async (ctx, args) => {
    assertTokenRequestEnabled(process.env);
    if (!/^[0-9a-f-]{36}$/i.test(args.claimId)) throw new Error("Invalid PayFast token request claim.");
    const attempt = await ctx.db.get(args.attemptId);
    if (!attempt || attempt.payfastTokenRequestState !== undefined) {
      throw new Error("PayFast token request already attempted; manual review is required.");
    }
    if (attempt.userId !== args.ownerUserId) throw new Error("PayFast sandbox attempt ownership changed; manual review is required.");
    const request = await loadSandboxTokenRequest(ctx, args.attemptId);
    const callbackEvidence = await ctx.db.query("payfastIpnInbox")
      .withIndex("by_basketId_and_transactionId", (q) => q.eq("basketId", request.basketId)).take(1);
    if (callbackEvidence.length > 0) {
      throw new Error("PayFast callback evidence requires manual review before token request.");
    }
    const priorSubmissions = await ctx.db.query("paymentEvents")
      .withIndex("by_kind_and_createdAt", (q) => q.eq("kind", "payfast_token_request_claimed"))
      .order("desc").take(5);
    if (priorSubmissions.length >= 5) {
      throw new Error("The DEC-056 sandbox submission limit has been reached; manual Founder review is required.");
    }
    const intentId = attempt.paymentIntentId;
    if (!intentId) throw new Error("PayFast sandbox attempt requires review.");
    const startedAt = Date.now();
    await ctx.db.patch(args.attemptId, { payfastTokenRequestState: "requesting",
      payfastTokenRequestClaimId: args.claimId, payfastTokenRequestStartedAt: startedAt });
    await ctx.db.insert("paymentEvents", { intentId, attemptId: args.attemptId,
      kind: "payfast_token_request_claimed", environment: "sandbox", createdAt: startedAt });
    return request;
  },
});

export const resolveSandboxTokenRequest = internalMutation({
  args: { attemptId: v.id("paymentTransactions"), claimId: v.string(), state: v.union(v.literal("issued"), v.literal("unknown")) },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const attempt = await ctx.db.get(args.attemptId);
    if (!attempt || attempt.provider !== "payfast" || attempt.environment !== "sandbox"
      || attempt.payfastTokenRequestState !== "requesting" || attempt.payfastTokenRequestClaimId !== args.claimId) {
      throw new Error("PayFast token request state requires review.");
    }
    const intentId = attempt.paymentIntentId;
    if (!intentId) throw new Error("PayFast token request state requires review.");
    const callbackEvidence = args.state === "issued"
      ? await ctx.db.query("payfastIpnInbox")
        .withIndex("by_basketId_and_transactionId", (q) => q.eq("basketId", attempt.orderRefNum)).take(1)
      : [];
    const tokenWithheld = args.state === "issued" && callbackEvidence.length > 0;
    const resolvedState = tokenWithheld ? "unknown" : args.state;
    const resolvedAt = Date.now();
    await ctx.db.patch(args.attemptId, { payfastTokenRequestState: resolvedState,
      payfastTokenRequestResolvedAt: resolvedAt });
    await ctx.db.insert("paymentEvents", { intentId, attemptId: args.attemptId,
      kind: tokenWithheld ? "payfast_token_issued_withheld_for_review"
        : args.state === "issued" ? "payfast_token_issued" : "payfast_token_outcome_unknown",
      environment: "sandbox", createdAt: resolvedAt });
    return args.state === "issued" && !tokenWithheld;
  },
});

/**
 * Internal only. No public route calls this action. The second opt-in gate is
 * deliberately separate from intent preparation so token requests stay off by
 * default in every deployment.
 */
export const requestSandboxAccessToken = internalAction({
  args: { attemptId: v.id("paymentTransactions"), ownerUserId: v.id("users") },
  returns: v.object({ accessToken: v.string() }),
  handler: async (ctx, args) => {
    assertTokenRequestEnabled(process.env);
    const claimId = crypto.randomUUID();
    const request: SandboxTokenRequest = await ctx.runMutation(claimSandboxTokenRequestReference, { ...args, claimId });
    const securedKey = process.env.PAYFAST_SANDBOX_SECURED_KEY;
    if (!securedKey) throw new Error("PayFast sandbox merchant credentials are unavailable.");
    let accessToken: string;
    try {
      accessToken = await requestPayFastAccessToken({ ...request, merchantId: request.merchantId, securedKey });
    } catch {
      await ctx.runMutation(resolveSandboxTokenRequestReference, { attemptId: args.attemptId, claimId, state: "unknown" });
      throw new Error("PayFast token request outcome is unknown; manual review is required.");
    }
    const tokenMayBeDelivered: boolean = await ctx.runMutation(resolveSandboxTokenRequestReference,
      { attemptId: args.attemptId, claimId, state: "issued" });
    if (!tokenMayBeDelivered) {
      throw new Error("PayFast callback evidence requires manual review; token was withheld.");
    }
    return { accessToken };
  },
});
