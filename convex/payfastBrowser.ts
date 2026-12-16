import { v } from "convex/values";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import { httpAction, internalMutation, type ActionCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { configuredPayFastSandboxMerchantId } from "./payfastSandboxMerchant";
import { isAccountSuspensionActive } from "./accountStatusPolicy";
import { getPayFastCheckoutConfiguration } from "./payfastCheckoutConfiguration";
import { isPayFastPilotInitiationEnabled } from "./payfastPilot";

const fieldValidator = v.array(v.object({ name: v.string(), value: v.string() }));
const allowedFormFields = new Set(["TOKEN", "MERCHANT_ID", "MERCHANT_NAME", "PROCCODE", "CURRENCY_CODE", "TXNAMT",
  "BASKET_ID", "ORDER_DATE", "CUSTOMER_MOBILE_NO", "CUSTOMER_EMAIL_ADDRESS", "SIGNATURE", "VERSION", "TXNDESC",
  "STORE_ID", "BILL_NUMBER", "CUSTOMER_ID", "ADDITIONAL_VALUE", "RECURRING_TXN", "SUCCESS_URL", "FAILURE_URL",
  "CHECKOUT_URL", "TRAN_TYPE"]);
const createLaunchReference = makeFunctionReference<"mutation", {
  grantHash: string; attemptId: Id<"paymentTransactions">; ownerUserId: Id<"users">;
  merchantId: "102" | "14833" | "795495"; formFields: Array<{ name: string; value: string }>;
}, { expiresAt: number }>("payfastBrowser:createReadyLaunch") as unknown as FunctionReference<"mutation", "internal", {
  grantHash: string; attemptId: Id<"paymentTransactions">; ownerUserId: Id<"users">;
  merchantId: "102" | "14833" | "795495"; formFields: Array<{ name: string; value: string }>;
}, { expiresAt: number }>;
const consumeLaunchReference = makeFunctionReference<"mutation", { grantHash: string },
  { fields: Array<{ name: string; value: string }> } | null>("payfastBrowser:consumeLaunch") as unknown as FunctionReference<"mutation", "internal",
  { grantHash: string }, { fields: Array<{ name: string; value: string }> } | null>;
const expireLaunchReference = makeFunctionReference<"mutation", { launchId: Id<"payfastCheckoutLaunches"> }, null>(
  "payfastBrowser:expireLaunch") as unknown as FunctionReference<"mutation", "internal", { launchId: Id<"payfastCheckoutLaunches"> }, null>;

async function hashGrant(grant: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(grant));
  return Array.from(new Uint8Array(digest), (part) => part.toString(16).padStart(2, "0")).join("");
}

/** Keeps the bearer capability hash-only and binds checkout contents to the immutable attempt quote. */
export const createReadyLaunch = internalMutation({
  args: { grantHash: v.string(), attemptId: v.id("paymentTransactions"), ownerUserId: v.id("users"),
    merchantId: v.union(v.literal("102"), v.literal("14833"), v.literal("795495")), formFields: fieldValidator },
  returns: v.object({ expiresAt: v.number() }),
  handler: async (ctx, args) => {
    if (!/^[a-f0-9]{64}$/.test(args.grantHash) || args.formFields.length !== 22
      || args.formFields.some((field) => !allowedFormFields.has(field.name) || field.value.length > 2048)
      || new Set(args.formFields.map((field) => field.name)).size !== allowedFormFields.size
      || args.formFields.some((field) => !allowedFormFields.has(field.name))) {
      throw new Error("PayFast launch data requires review.");
    }
    const attempt = await ctx.db.get(args.attemptId);
    const intent = attempt?.paymentIntentId ? await ctx.db.get(attempt.paymentIntentId) : null;
    const expectedMerchant = attempt?.environment === "production" ? "795495" : configuredPayFastSandboxMerchantId(process.env);
    const environmentAllowed = attempt?.environment === "production"
      ? isPayFastPilotInitiationEnabled(process.env) && process.env.PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED === "1"
      : configuredPayFastSandboxMerchantId(process.env) !== null;
    const productionRows = attempt?.environment === "production" ? await ctx.db.query("payfastPilotAttempts")
      .withIndex("by_providerAttemptId", (q) => q.eq("providerAttemptId", attempt.orderRefNum)).take(2) : [];
    const callbacks = attempt?.environment === "production" ? await ctx.db.query("payfastIpnInbox")
      .withIndex("by_basketId_and_transactionId", (q) => q.eq("basketId", attempt.orderRefNum)).take(1) : [];
    if (!attempt || !intent || attempt.userId !== args.ownerUserId || intent.userId !== args.ownerUserId
      || attempt.provider !== "payfast" || !(attempt.environment === "sandbox" || attempt.environment === "production") || attempt.status !== "created"
      || attempt.payfastTokenRequestState !== "issued" || attempt.processedAt !== undefined
      || intent.environment !== attempt.environment || intent.state !== "created"
      || attempt.amountMinor !== intent.quote.amountMinor || attempt.currency !== intent.quote.currency
      || intent.quote.currency !== "PKR" || !Number.isSafeInteger(intent.quote.amountMinor)
      || attempt.payfastMerchantId !== args.merchantId || expectedMerchant !== args.merchantId || !environmentAllowed
      || (attempt.environment === "production" && (productionRows.length !== 1 || productionRows[0].paymentAttemptId !== attempt._id
        || productionRows[0].state !== "submitted" || callbacks.length > 0))) {
      throw new Error("PayFast launch attempt no longer matches its authorized quote.");
    }
    const prior = await ctx.db.query("payfastCheckoutLaunches").withIndex("by_attemptId", (q) => q.eq("attemptId", args.attemptId)).take(1);
    if (prior.length) throw new Error("This PayFast attempt already has a launch grant.");
    const purposeIdentity = JSON.stringify(intent.purpose.kind === "wallet_topup" ? ["wallet_topup"]
      : intent.purpose.kind === "booking_intent" ? ["booking_intent", String(intent.purpose.bookingIntentId)]
        : ["team_challenge_hold", String(intent.purpose.challengeId), intent.purpose.side]);
    const createdAt = Date.now();
    const expiresAt = createdAt + 3 * 60 * 1000;
    const launchId = await ctx.db.insert("payfastCheckoutLaunches", { grantHash: args.grantHash, attemptId: args.attemptId,
      intentId: intent._id, ownerUserId: args.ownerUserId, merchantId: args.merchantId,
      amountMinor: intent.quote.amountMinor, currency: "PKR", purposeIdentity, state: "ready",
      createdAt, expiresAt, formFields: args.formFields });
    await ctx.scheduler.runAfter(3 * 60 * 1000, expireLaunchReference, { launchId });
    return { expiresAt };
  },
});

export const expireLaunch = internalMutation({
  args: { launchId: v.id("payfastCheckoutLaunches") }, returns: v.null(),
  handler: async (ctx, { launchId }) => {
    const launch = await ctx.db.get(launchId);
    if (launch?.state === "ready" && launch.expiresAt <= Date.now()) {
      await ctx.db.patch(launchId, { state: "failed", formFields: undefined });
    }
    return null;
  },
});

export const consumeLaunch = internalMutation({
  args: { grantHash: v.string() },
  returns: v.union(v.object({ fields: fieldValidator }), v.null()),
  handler: async (ctx, args) => {
    const launch = await ctx.db.query("payfastCheckoutLaunches").withIndex("by_grantHash", (q) => q.eq("grantHash", args.grantHash)).unique();
    if (!launch || launch.state !== "ready" || launch.expiresAt <= Date.now() || !launch.formFields) return null;
    const attempt = await ctx.db.get(launch.attemptId);
    const intent = await ctx.db.get(launch.intentId);
    const owner = await ctx.db.get(launch.ownerUserId);
    const purposeIdentity = intent?.purpose.kind === "wallet_topup" ? JSON.stringify(["wallet_topup"])
      : intent?.purpose.kind === "booking_intent" ? JSON.stringify(["booking_intent", String(intent.purpose.bookingIntentId)])
        : intent?.purpose.kind === "team_challenge_hold" ? JSON.stringify(["team_challenge_hold", String(intent.purpose.challengeId), intent.purpose.side]) : "invalid";
    if (!attempt || !intent || attempt.userId !== launch.ownerUserId || intent.userId !== launch.ownerUserId
      || !owner || isAccountSuspensionActive(owner)
      || attempt.paymentIntentId !== intent._id || attempt.status !== "created" || attempt.processedAt !== undefined
      || !(attempt.environment === "sandbox" || attempt.environment === "production") || attempt.provider !== "payfast" || attempt.payfastMerchantId !== launch.merchantId
      || attempt.amountMinor !== launch.amountMinor || intent.quote.amountMinor !== launch.amountMinor
      || intent.quote.currency !== launch.currency || intent.state !== "created" || launch.purposeIdentity !== purposeIdentity
      || intent.environment !== attempt.environment || attempt.payfastTokenRequestState !== "issued" || attempt.checkoutToken !== undefined
      || (attempt.environment === "production" ? (!isPayFastPilotInitiationEnabled(process.env)
        || process.env.PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED !== "1" || launch.merchantId !== "795495")
        : configuredPayFastSandboxMerchantId(process.env) !== launch.merchantId)) return null;
    const fields = launch.formFields;
    await ctx.db.patch(launch._id, { state: "consumed", consumedAt: Date.now(), formFields: undefined });
    return { fields };
  },
});

function headers(extra: Record<string, string> = {}) {
  return { "Cache-Control": "no-store, max-age=0", "Pragma": "no-cache", "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer", ...extra };
}
function html(value: string) { return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!)); }

export const payFastLaunchPage = httpAction(async (_ctx, request) => {
  const url = new URL(request.url);
  let checkout;
  try { checkout = getPayFastCheckoutConfiguration(process.env); }
  catch { return new Response("Checkout is unavailable.", { status: 503, headers: headers({ "Content-Type": "text/plain; charset=utf-8" }) }); }
  if (url.origin !== checkout.callbackOrigin || !/^[^/?#]{1,128}$/.test(url.searchParams.get("attemptId") || "")) {
    return new Response("Invalid checkout launch.", { status: 400, headers: headers({ "Content-Type": "text/plain; charset=utf-8" }) });
  }
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const body = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Opening secure checkout</title><p id="status">Opening secure checkout…</p><script nonce="${nonce}">(()=>{const grant=location.hash.slice(1);history.replaceState(null,"",location.pathname+location.search);if(!/^[A-Za-z0-9_-]{40,128}$/.test(grant)){document.getElementById("status").textContent="This checkout link is invalid or expired. Return to Matchhai and check payment status.";return;}fetch('/payments/payfast/exchange',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({grant})}).then(async r=>{if(!r.ok)throw Error();document.open();document.write(await r.text());document.close();}).catch(()=>{document.getElementById("status").textContent="Checkout could not be opened. Return to Matchhai and check payment status.";});})();</script>`;
  return new Response(body, { status: 200, headers: headers({ "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self'; form-action ${new URL(checkout.postTransactionUrl).origin}; base-uri 'none'; frame-ancestors 'none'` }) });
});

export const payFastLaunchExchange = httpAction(async (ctx, request) => {
  let checkout;
  try { checkout = getPayFastCheckoutConfiguration(process.env); }
  catch { return new Response("Checkout is unavailable.", { status: 503, headers: headers({ "Content-Type": "text/plain; charset=utf-8" }) }); }
  if (request.method !== "POST" || request.headers.get("origin") !== checkout.callbackOrigin
    || !/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "")) {
    return new Response("Invalid checkout exchange.", { status: 403, headers: headers({ "Content-Type": "text/plain; charset=utf-8" }) });
  }
  const contentLength = Number(request.headers.get("content-length") || "0");
  if (contentLength > 512) return new Response("Invalid checkout exchange.", { status: 400, headers: headers() });
  let raw = "";
  if (request.body) {
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      raw += decoder.decode(value, { stream: true });
      if (raw.length > 512) { await reader.cancel(); return new Response("Invalid checkout exchange.", { status: 400, headers: headers() }); }
    }
    raw += decoder.decode();
  }
  let grant = "";
  try { const parsed = JSON.parse(raw); grant = typeof parsed?.grant === "string" ? parsed.grant : ""; } catch {}
  if (!/^[A-Za-z0-9_-]{40,128}$/.test(grant)) return new Response("Invalid or expired checkout link.", { status: 410, headers: headers() });
  const result = await ctx.runMutation(consumeLaunchReference, { grantHash: await hashGrant(grant) });
  if (!result) return new Response("Invalid or expired checkout link. Return to Matchhai and check payment status.",
    { status: 410, headers: headers({ "Content-Type": "text/plain; charset=utf-8" }) });
  const inputs = result.fields.map((field) => `<input type="hidden" name="${html(field.name)}" value="${html(field.value)}">`).join("");
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const postTransactionUrl = html(checkout.postTransactionUrl);
  const body = `<!doctype html><meta charset="utf-8"><title>Opening PayFast</title><form id="checkout" method="post" action="${postTransactionUrl}">${inputs}</form><p>Opening PayFast secure checkout…</p><script nonce="${nonce}">document.getElementById('checkout').submit()</script>`;
  return new Response(body, { status: 200, headers: headers({ "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; form-action ${new URL(checkout.postTransactionUrl).origin}; base-uri 'none'; frame-ancestors 'none'` }) });
});

export async function createPayFastLaunch(ctx: ActionCtx,
  grantHash: string, attemptId: Id<"paymentTransactions">, ownerUserId: Id<"users">,
  merchantId: "102" | "14833" | "795495", formFields: Array<{ name: string; value: string }>) {
  return ctx.runMutation(createLaunchReference, { grantHash, attemptId, ownerUserId, merchantId, formFields });
}
