import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createHash } from "node:crypto";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

const unexpectedFetch = vi.fn(async () => { throw new Error("Unexpected PayFast request in disabled action test"); });

afterEach(() => {
  try { expect(unexpectedFetch).not.toHaveBeenCalled(); }
  finally { vi.unstubAllEnvs(); vi.unstubAllGlobals(); }
});

async function fixture() {
  for (const [key, value] of Object.entries({ MATCHHAI_ENV: "test", CONVEX_CLOUD_URL: "https://ardent-lynx-28.convex.cloud",
    CONVEX_SITE_URL: "https://ardent-lynx-28.convex.site",
    PAYFAST_HOSTED_CHECKOUT_ENABLED: "1", PAYFAST_ENV: "sandbox", PAYFAST_TOKEN_REQUEST_ENABLED: "1",
    PAYFAST_TASK09_PROVIDER_REQUESTS_ALLOWED: "1",
    PAYFAST_OPEN_010_PROVIDER_SUBMISSION_AUTHORIZED: "1",
    PAYFAST_UAT_CREDENTIALS_CONFIRMED_SAFE: "1",
    PAYFAST_SANDBOX_MERCHANT_ID: "14833", PAYFAST_SANDBOX_SECURED_KEY: "sandbox-key",
    MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED: "0", SKIP_KYC_VERIFICATION: "0" })) vi.stubEnv(key, value);
  vi.stubGlobal("fetch", unexpectedFetch);
  unexpectedFetch.mockClear();
  const t = convexTest(schema, modules);
  const ownerUserId = await t.run((ctx) => ctx.db.insert("users", { authId: "payfast-token-owner", email: "owner@example.test",
    fullName: "PayFast Player", username: "payfast_token_owner", usernameLower: "payfast_token_owner",
    accountType: "player", isOnline: false, kycVerificationStatus: "verified", walletBalance: 0, createdAt: 1, updatedAt: 1 }));
  const actor = t.withIdentity({ subject: "payfast-token-owner" });
  const prepared = await actor.mutation(api.payments.prepareMyPayFastSandboxAttempt, {
    amount: 15, intentRequestKey: "token-intent", attemptRequestKey: "token-attempt",
  });
  return { t, attemptId: prepared.attempt.attemptId, ownerUserId };
}

describe("PayFast sandbox token action", () => {
  test("owner launch preflights synthetic KYC and submits only the immutable PKR 100 quote", async () => {
    const { t } = await fixture();
    const ownerUserId = await t.run((ctx) => ctx.db.insert("users", { authId: "uat-owner", email: "qa@example.test",
      fullName: "Synthetic QA Player", username: "synthetic_uat_owner", usernameLower: "synthetic_uat_owner",
      phone: "+923000000000", phoneValidated: true, phoneOtpVerified: true, phoneOtpVerifiedAt: 1,
      accountType: "player", isOnline: false, isDemo: true, seedSource: "karachi_realistic_demo_2026",
      kycVerificationStatus: "verified", kycVerifiedAt: 1, walletBalance: 0, createdAt: 1, updatedAt: 1 }));
    vi.stubEnv("PAYFAST_UAT_OWNER_USER_ID", String(ownerUserId));
    vi.stubEnv("PAYFAST_SANDBOX_MERCHANT_ID", "14833");
    for (const [key, value] of Object.entries({ PAYFAST_UAT_CHECKOUT_LAUNCH_ENABLED: "1", PAYFAST_IPN_SANDBOX_ENABLED: "1",
      PAYFAST_UAT_MERCHANT_NAME: "Matchhai UAT", PAYFAST_UAT_PROCESS_CODE: "00",
      PAYFAST_UAT_SIGNATURE: "test-signature", PAYFAST_UAT_VERSION: "test-version",
      PAYFAST_UAT_TXNDESC: "Wallet top-up", PAYFAST_UAT_ORDER_DATE: "2026-12-11",
      PAYFAST_UAT_APPROVED_ISSUER_ORIGINS: "" })) vi.stubEnv(key, value);
    const actor = t.withIdentity({ subject: "uat-owner" });
    const prepared = await actor.mutation(api.payments.prepareMyPayFastSandboxAttempt, {
      amount: 100, intentRequestKey: "uat-intent", attemptRequestKey: "uat-attempt",
    });
    const mockedFetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(JSON.stringify({ ACCESS_TOKEN: "sandbox-uAT-token" }),
      { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", mockedFetch);
    const result = await actor.action(api.payfastTokenAction.launchMySandboxHostedCheckout,
      { attemptId: prepared.attempt.attemptId });
    expect(result).toMatchObject({ attemptId: prepared.attempt.attemptId,
      launchUrl: expect.stringMatching(/^https:\/\/ardent-lynx-28\.convex\.site\/payments\/payfast\/launch\?attemptId=.+#/),
      expiresAt: expect.any(Number) });
    expect(JSON.stringify(result)).not.toContain("sandbox-uAT-token");
    const grant = new URL(result.launchUrl).hash.slice(1);
    expect(grant).toMatch(/^[A-Za-z0-9_-]{40,128}$/);
    const grantHash = createHash("sha256").update(grant).digest("hex");
    const exchanged = await t.mutation(internal.payfastBrowser.consumeLaunch, { grantHash });
    expect(exchanged?.fields).toContainEqual({ name: "TOKEN", value: "sandbox-uAT-token" });
    expect(await t.mutation(internal.payfastBrowser.consumeLaunch, { grantHash })).toBeNull();
    expect(mockedFetch).toHaveBeenCalledTimes(1);
    const formBody = new URLSearchParams(String(mockedFetch.mock.calls[0][1]?.body));
    expect(Object.fromEntries(formBody.entries())).toMatchObject({ BASKET_ID: prepared.attempt.basketId,
      TXNAMT: "100.00", CURRENCY_CODE: "PKR" });
    const financialState = await t.run(async (ctx) => ({
      receipts: await ctx.db.query("paymentReceipts").collect(), wallet: await ctx.db.query("walletTransactions").collect(),
      attempt: await ctx.db.get(prepared.attempt.attemptId),
    }));
    expect(financialState.receipts).toHaveLength(0);
    expect(financialState.wallet).toHaveLength(0);
    expect(financialState.attempt?.status).toBe("created");
    expect(financialState.attempt?.payfastTokenRequestState).toBe("issued");
  }, 20000);

  test("MID 102 launch uses the matching demo key for token request and checkout identity", async () => {
    const { t } = await fixture();
    const ownerUserId = await t.run((ctx) => ctx.db.insert("users", { authId: "demo-uat-owner", email: "qa@example.test",
      fullName: "Synthetic QA Player", username: "synthetic_demo_uat_owner", usernameLower: "synthetic_demo_uat_owner",
      phone: "+923000000000", phoneValidated: true, phoneOtpVerified: true, phoneOtpVerifiedAt: 1,
      accountType: "player", isOnline: false, isDemo: true, seedSource: "karachi_realistic_demo_2026",
      kycVerificationStatus: "verified", kycVerifiedAt: 1, walletBalance: 0, createdAt: 1, updatedAt: 1 }));
    vi.stubEnv("PAYFAST_UAT_OWNER_USER_ID", String(ownerUserId));
    vi.stubEnv("PAYFAST_SANDBOX_MERCHANT_ID", "102");
    for (const [key, value] of Object.entries({ PAYFAST_UAT_CHECKOUT_LAUNCH_ENABLED: "1", PAYFAST_IPN_SANDBOX_ENABLED: "1",
      PAYFAST_UAT_MERCHANT_NAME: "PayFast Demo", PAYFAST_UAT_PROCESS_CODE: "00",
      PAYFAST_UAT_SIGNATURE: "test-signature", PAYFAST_UAT_VERSION: "test-version",
      PAYFAST_UAT_TXNDESC: "Wallet top-up", PAYFAST_UAT_APPROVED_ISSUER_ORIGINS: "" })) vi.stubEnv(key, value);
    const actor = t.withIdentity({ subject: "demo-uat-owner" });
    const prepared = await actor.mutation(api.payments.prepareMyPayFastSandboxAttempt, {
      amount: 100, intentRequestKey: "demo-uat-intent", attemptRequestKey: "demo-uat-attempt",
    });
    expect(await t.run((ctx) => ctx.db.get(prepared.attempt.attemptId))).toMatchObject({ payfastMerchantId: "102" });
    const mockedFetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(JSON.stringify({ ACCESS_TOKEN: "demo-token" }),
      { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", mockedFetch);
    const result = await actor.action(api.payfastTokenAction.launchMySandboxHostedCheckout,
      { attemptId: prepared.attempt.attemptId });
    expect(result.launchUrl).toContain("#");
    expect(JSON.stringify(result)).not.toContain("demo-token");
    const tokenBody = new URLSearchParams(String(mockedFetch.mock.calls[0][1]?.body));
    expect(tokenBody.get("MERCHANT_ID")).toBe("102");
    expect(tokenBody.get("SECURED_KEY")).toBe("sandbox-key");
    expect(tokenBody.get("BASKET_ID")).toBe(prepared.attempt.basketId);
  }, 20000);

  test("owner checkout launch fails before provider access when explicit owner does not match", async () => {
    const { t } = await fixture();
    const ownerUserId = await t.run((ctx) => ctx.db.insert("users", { authId: "uat-owner", email: "qa@example.test",
      fullName: "Synthetic QA Player", username: "synthetic_uat_owner", usernameLower: "synthetic_uat_owner",
      phone: "+923000000000", phoneValidated: true, phoneOtpVerified: true, phoneOtpVerifiedAt: 1,
      accountType: "player", isOnline: false, isDemo: true, seedSource: "synthetic_qa_fixture",
      kycVerificationStatus: "verified", kycVerifiedAt: 1, walletBalance: 0, createdAt: 1, updatedAt: 1 }));
    vi.stubEnv("PAYFAST_UAT_OWNER_USER_ID", "users_wrong_owner");
    for (const [key, value] of Object.entries({ PAYFAST_UAT_CHECKOUT_LAUNCH_ENABLED: "1", PAYFAST_IPN_SANDBOX_ENABLED: "1",
      PAYFAST_UAT_MERCHANT_NAME: "Matchhai UAT", PAYFAST_UAT_PROCESS_CODE: "00",
      PAYFAST_UAT_SIGNATURE: "test-signature", PAYFAST_UAT_VERSION: "test-version",
      PAYFAST_UAT_TXNDESC: "Wallet top-up", PAYFAST_UAT_ORDER_DATE: "2026-12-11",
      PAYFAST_UAT_APPROVED_ISSUER_ORIGINS: "" })) vi.stubEnv(key, value);
    const prepared = await t.withIdentity({ subject: "uat-owner" }).mutation(api.payments.prepareMyPayFastSandboxAttempt, {
      amount: 100, intentRequestKey: "uat-intent-owner-mismatch", attemptRequestKey: "uat-attempt-owner-mismatch",
    });
    expect(String(ownerUserId)).not.toBe("users_wrong_owner");
    await expect(t.withIdentity({ subject: "uat-owner" }).action(api.payfastTokenAction.launchMySandboxHostedCheckout,
      { attemptId: prepared.attempt.attemptId })).rejects.toThrow(/explicitly configured owner/i);
    expect(unexpectedFetch).not.toHaveBeenCalled();
  }, 20000);

  test("checkout launch requires the review-only IPN gate before any provider request", async () => {
    const { t, attemptId } = await fixture();
    vi.stubEnv("PAYFAST_UAT_CHECKOUT_LAUNCH_ENABLED", "1");
    vi.stubEnv("PAYFAST_IPN_SANDBOX_ENABLED", "0");
    await expect(t.withIdentity({ subject: "payfast-token-owner" }).action(api.payfastTokenAction.launchMySandboxHostedCheckout,
      { attemptId })).rejects.toThrow(/sandbox IPN review endpoint/i);
    expect(unexpectedFetch).not.toHaveBeenCalled();
    expect((await t.run((ctx) => ctx.db.get(attemptId)))?.payfastTokenRequestState).toBeUndefined();
  });

  test("DEC-056 submission claims stop at five before provider access", async () => {
    const { t, attemptId, ownerUserId } = await fixture();
    const intentId = await t.run(async (ctx) => {
      const attempt = await ctx.db.get(attemptId);
      if (!attempt?.paymentIntentId) throw new Error("Missing intent");
      for (let index = 0; index < 5; index += 1) {
        await ctx.db.insert("paymentEvents", { intentId: attempt.paymentIntentId, attemptId,
          kind: "payfast_token_request_claimed", environment: "sandbox", createdAt: index + 1 });
      }
      return attempt.paymentIntentId;
    });
    expect(intentId).toBeTruthy();
    await expect(t.action((internal as any).payfastTokenAction.requestSandboxAccessToken,
      { attemptId, ownerUserId }))
      .rejects.toThrow(/submission limit/i);
    expect(unexpectedFetch).not.toHaveBeenCalled();
  });

  test.each([
    ["preflight_basics", undefined], ["preflight_basics", "requesting"], ["preflight_basics", "issued"], ["preflight_basics", "unknown"],
    ["preflight_final", undefined], ["preflight_final", "requesting"], ["preflight_final", "issued"], ["preflight_final", "unknown"],
  ] as const)("unresolved PayFast attempt blocks account deletion at %s with token state %s", async (stage, tokenState) => {
    const { t, attemptId, ownerUserId } = await fixture();
    if (tokenState) {
      await t.run((ctx) => ctx.db.patch(attemptId, {
        payfastTokenRequestState: tokenState,
        payfastTokenRequestClaimId: "123e4567-e89b-42d3-a456-426614174000",
        payfastTokenRequestStartedAt: 1,
        ...(tokenState === "requesting" ? {} : { payfastTokenRequestResolvedAt: 2 }),
      }));
    }
    const jobId = await t.run((ctx) => ctx.db.insert("accountDeletionJobs", {
      userId: ownerUserId, status: "queued", stage,
      requestedByAdminName: "Synthetic Admin", requestedByAdminEmail: "synthetic-admin@example.test",
      verificationIdentifiers: [], shortId: "payfast-review", anonEmail: "deleted-payfast@example.test",
      processedRows: 0, attempts: 0, createdAt: 1, updatedAt: 1, priorAccountStatus: "active",
    }));

    expect((await t.mutation(internal.accountDeletion.processAccountDeletionJob, { jobId })).status).toBe("blocked");
    expect(await t.run((ctx) => ctx.db.get(attemptId))).not.toBeNull();
    expect(await t.run((ctx) => ctx.db.get(ownerUserId))).not.toBeNull();
    expect((await t.run((ctx) => ctx.db.get(jobId)))?.error).toMatch(/provider payment is pending/i);
    expect(unexpectedFetch).not.toHaveBeenCalled();
  });

  test("legacy public token endpoint cannot bypass the Hosted Checkout launch", async () => {
    const { t, attemptId } = await fixture();
    await expect(t.action((api as any).payfastTokenAction.requestMySandboxAccessToken, { attemptId }))
      .rejects.toThrow(/Direct PayFast token requests are disabled/i);
    expect(unexpectedFetch).not.toHaveBeenCalled();
  });

  test("legacy public token endpoint cannot issue tokens even to the attempt owner", async () => {
    const { t, attemptId } = await fixture();
    await t.run((ctx) => ctx.db.insert("users", { authId: "payfast-token-other", email: "other@example.test",
      fullName: "Other Player", username: "payfast_token_other", usernameLower: "payfast_token_other",
      accountType: "player", isOnline: false, kycVerificationStatus: "verified", walletBalance: 0, createdAt: 1, updatedAt: 1 }));
    const mockedFetch = vi.fn(async () => new Response(JSON.stringify({ ACCESS_TOKEN: "owner-only-token" }), { status: 200 }));
    vi.stubGlobal("fetch", mockedFetch);
    const publicAction = (api as any).payfastTokenAction.requestMySandboxAccessToken;
    await expect(t.withIdentity({ subject: "payfast-token-other" }).action(publicAction, { attemptId }))
      .rejects.toThrow(/Direct PayFast token requests are disabled/i);
    await expect(t.withIdentity({ subject: "payfast-token-owner" }).action(publicAction, { attemptId }))
      .rejects.toThrow(/Direct PayFast token requests are disabled/i);
    expect(mockedFetch).not.toHaveBeenCalled();
    expect((await t.run((ctx) => ctx.db.get(attemptId)))?.payfastTokenRequestState).toBeUndefined();
  });

  test("identity aliases that resolve to conflicting profiles fail closed", async () => {
    const { t, attemptId, ownerUserId } = await fixture();
    await t.run((ctx) => ctx.db.insert("users", { authId: "payfast-token-other", email: "other@example.test",
      fullName: "Other Player", username: "payfast_token_other", usernameLower: "payfast_token_other",
      accountType: "player", isOnline: false, kycVerificationStatus: "verified", walletBalance: 0,
      createdAt: 1, updatedAt: 1 }));
    const authorize = (internal as any).payfastTokenAction.authorizeSandboxAttempt;
    await expect(t.query(authorize, { attemptId, authIds: ["payfast-token-owner"] })).resolves.toBe(ownerUserId);
    await expect(t.query(authorize, { attemptId, authIds: ["payfast-token-owner", "payfast-token-other"] }))
      .resolves.toBeNull();
    await expect(t.query(authorize, { attemptId, authIds: ["payfast-token-other"] })).resolves.toBeNull();
    expect(unexpectedFetch).not.toHaveBeenCalled();
  });

  test("atomic token claim rejects an owner mismatch before provider transport", async () => {
    const { t, attemptId } = await fixture();
    const otherUserId = await t.run((ctx) => ctx.db.insert("users", { authId: "payfast-token-other", email: "other@example.test",
      fullName: "Other Player", username: "payfast_token_other", usernameLower: "payfast_token_other",
      accountType: "player", isOnline: false, kycVerificationStatus: "verified", walletBalance: 0, createdAt: 1, updatedAt: 1 }));
    await expect(t.action((internal as any).payfastTokenAction.requestSandboxAccessToken, { attemptId, ownerUserId: otherUserId }))
      .rejects.toThrow(/ownership changed/i);
    expect(unexpectedFetch).not.toHaveBeenCalled();
    expect((await t.run((ctx) => ctx.db.get(attemptId)))?.payfastTokenRequestState).toBeUndefined();
  });

  test("stored callback evidence blocks token transport and leaves the attempt untouched", async () => {
    const { t, attemptId, ownerUserId } = await fixture();
    const attempt = await t.run((ctx) => ctx.db.get(attemptId));
    if (!attempt) throw new Error("Missing PayFast test attempt");
    await t.run((ctx) => ctx.db.insert("payfastIpnInbox", {
      attemptId, intentId: attempt.paymentIntentId, userId: ownerUserId, basketId: attempt.orderRefNum,
      environment: "sandbox", state: "needs_review", transactionId: "callback-txn-1", requestId: "callback-request-1",
      errorCode: "000", currency: "PKR", reportedAmount: "15.00", transactionAmount: "15.00",
      validationHash: "review-only-hash", amountBinding: "common_hash_only", amountMatchesQuote: null,
      issueCodes: ["UNVERIFIED_CALLBACK_EVIDENCE"], fingerprint: "callback-fingerprint-1",
      deliveryCount: 1, conflictCount: 0, firstReceivedAt: 1, lastReceivedAt: 1, lastRequestId: "callback-request-1",
    }));

    await expect(t.action((internal as any).payfastTokenAction.requestSandboxAccessToken, { attemptId, ownerUserId }))
      .rejects.toThrow(/callback evidence requires manual review/i);
    expect(unexpectedFetch).not.toHaveBeenCalled();
    expect((await t.run((ctx) => ctx.db.get(attemptId)))?.payfastTokenRequestState).toBeUndefined();
    expect((await t.run((ctx) => ctx.db.query("paymentEvents").collect()))
      .filter((event) => event.kind.startsWith("payfast_token_"))).toHaveLength(0);
  });

  test("orphan callback evidence for a subsequently prepared basket blocks token transport", async () => {
    const { t, attemptId, ownerUserId } = await fixture();
    const attempt = await t.run((ctx) => ctx.db.get(attemptId));
    if (!attempt) throw new Error("Missing PayFast test attempt");
    await t.run((ctx) => ctx.db.insert("payfastIpnInbox", {
      basketId: attempt.orderRefNum, environment: "sandbox", state: "needs_review",
      transactionId: "orphan-callback-txn-1", requestId: "orphan-callback-request-1",
      errorCode: "000", currency: "PKR", reportedAmount: "15.00", transactionAmount: "15.00",
      validationHash: "review-only-hash", amountBinding: "common_hash_only", amountMatchesQuote: null,
      issueCodes: ["STORED_ATTEMPT_NOT_FOUND"], fingerprint: "orphan-callback-fingerprint-1",
      deliveryCount: 1, conflictCount: 0, firstReceivedAt: 1, lastReceivedAt: 1, lastRequestId: "orphan-callback-request-1",
    }));

    await expect(t.action((internal as any).payfastTokenAction.requestSandboxAccessToken, { attemptId, ownerUserId }))
      .rejects.toThrow(/callback evidence requires manual review/i);
    expect(unexpectedFetch).not.toHaveBeenCalled();
    expect((await t.run((ctx) => ctx.db.get(attemptId)))?.payfastTokenRequestState).toBeUndefined();
    expect((await t.run((ctx) => ctx.db.query("paymentEvents").collect()))
      .filter((event) => event.kind.startsWith("payfast_token_"))).toHaveLength(0);
  });

  test("callback evidence arriving during token transport withholds the token", async () => {
    const { t, attemptId, ownerUserId } = await fixture();
    const attempt = await t.run((ctx) => ctx.db.get(attemptId));
    if (!attempt) throw new Error("Missing PayFast test attempt");
    const mockedFetch = vi.fn(async () => {
      await t.run((ctx) => ctx.db.insert("payfastIpnInbox", {
        basketId: attempt.orderRefNum, environment: "sandbox", state: "needs_review",
        transactionId: "racing-callback-txn-1", requestId: "racing-callback-request-1",
        errorCode: "000", currency: "PKR", reportedAmount: "15.00", transactionAmount: "15.00",
        validationHash: "review-only-hash", amountBinding: "common_hash_only", amountMatchesQuote: null,
        issueCodes: ["STORED_ATTEMPT_NOT_FOUND"], fingerprint: "racing-callback-fingerprint-1",
        deliveryCount: 1, conflictCount: 0, firstReceivedAt: 1, lastReceivedAt: 1, lastRequestId: "racing-callback-request-1",
      }));
      return new Response(JSON.stringify({ ACCESS_TOKEN: "withheld-sandbox-token" }), { status: 200 });
    });
    vi.stubGlobal("fetch", mockedFetch);

    await expect(t.action((internal as any).payfastTokenAction.requestSandboxAccessToken, { attemptId, ownerUserId }))
      .rejects.toThrow(/callback evidence requires manual review; token was withheld/i);
    expect(mockedFetch).toHaveBeenCalledTimes(1);
    expect((await t.run((ctx) => ctx.db.get(attemptId)))?.payfastTokenRequestState).toBe("unknown");
    const events = await t.run((ctx) => ctx.db.query("paymentEvents").collect());
    expect(events.filter((event) => event.kind.startsWith("payfast_token_")).map((event) => event.kind))
      .toEqual(["payfast_token_request_claimed", "payfast_token_issued_withheld_for_review"]);
    expect(JSON.stringify(events)).not.toContain("withheld-sandbox-token");
    const status = await t.withIdentity({ subject: "payfast-token-owner" })
      .query((api as any).payments.getMyPayFastSandboxStatus, { attemptId });
    expect(status).toMatchObject({ checkoutState: "token_outcome_unknown", callbackEvidence: "needs_review",
      paymentStatus: "not_verified" });
    expect(JSON.stringify(status)).not.toContain("withheld-sandbox-token");
  });

  test("separate token gate blocks network and leaves persisted state unchanged", async () => {
    const { t, attemptId, ownerUserId } = await fixture();
    vi.stubEnv("PAYFAST_TOKEN_REQUEST_ENABLED", "0");
    const before = await t.run(async (ctx) => ({ attempts: await ctx.db.query("paymentTransactions").collect(),
      users: await ctx.db.query("users").collect(), ledger: await ctx.db.query("walletTransactions").collect() }));
    await expect(t.action((internal as any).payfastTokenAction.requestSandboxAccessToken, { attemptId, ownerUserId })).rejects.toThrow(/unavailable/i);
    const after = await t.run(async (ctx) => ({ attempts: await ctx.db.query("paymentTransactions").collect(),
      users: await ctx.db.query("users").collect(), ledger: await ctx.db.query("walletTransactions").collect() }));
    expect(after).toEqual(before);
    expect(unexpectedFetch).not.toHaveBeenCalled();
  });

  test("Founder credential-safety confirmation is required before any provider request", async () => {
    const { t, attemptId, ownerUserId } = await fixture();
    vi.stubEnv("PAYFAST_UAT_CREDENTIALS_CONFIRMED_SAFE", "0");
    await expect(t.action((internal as any).payfastTokenAction.requestSandboxAccessToken, { attemptId, ownerUserId }))
      .rejects.toThrow(/Founder confirmation/i);
    expect(unexpectedFetch).not.toHaveBeenCalled();
    expect((await t.run((ctx) => ctx.db.get(attemptId)))?.payfastTokenRequestState).toBeUndefined();
  });

  test("token feature flag alone cannot bypass the OPEN-010 provider-submission gate", async () => {
    const { t, attemptId, ownerUserId } = await fixture();
    vi.stubEnv("PAYFAST_OPEN_010_PROVIDER_SUBMISSION_AUTHORIZED", "0");
    const before = await t.run((ctx) => ctx.db.get(attemptId));
    await expect(t.action((internal as any).payfastTokenAction.requestSandboxAccessToken, { attemptId, ownerUserId }))
      .rejects.toThrow(/OPEN-010 Founder authorization/i);
    expect(await t.run((ctx) => ctx.db.get(attemptId))).toEqual(before);
    expect(unexpectedFetch).not.toHaveBeenCalled();
  });

  test("rechecks current KYC before requesting a token", async () => {
    const { t, attemptId, ownerUserId } = await fixture();
    await t.run(async (ctx) => {
      const attempt = await ctx.db.get(attemptId);
      if (!attempt) throw new Error("Missing PayFast test attempt");
      await ctx.db.patch(attempt.userId, { kycVerificationStatus: "pending" });
    });
    await expect(t.action((internal as any).payfastTokenAction.requestSandboxAccessToken, { attemptId, ownerUserId }))
      .rejects.toThrow(/verification/i);
    expect(unexpectedFetch).not.toHaveBeenCalled();
  });

  test("rejects attempts with pre-existing provider response state before transport", async () => {
    const { t, attemptId, ownerUserId } = await fixture();
    await t.run((ctx) => ctx.db.patch(attemptId, { providerStatus: "PAID" }));
    await expect(t.action((internal as any).payfastTokenAction.requestSandboxAccessToken, { attemptId, ownerUserId }))
      .rejects.toThrow(/requires review/i);
    expect(unexpectedFetch).not.toHaveBeenCalled();
  });

  test("missing merchant credentials fail before transport", async () => {
    const { t, attemptId, ownerUserId } = await fixture();
    vi.stubEnv("PAYFAST_SANDBOX_SECURED_KEY", "");
    vi.stubEnv("PAYFAST_MERCHANT_ID", "production-merchant-must-not-be-used");
    vi.stubEnv("PAYFAST_SECURED_KEY", "production-key-must-not-be-used");
    await expect(t.action((internal as any).payfastTokenAction.requestSandboxAccessToken, { attemptId, ownerUserId }))
      .rejects.toThrow(/credentials are unavailable/i);
    expect(unexpectedFetch).not.toHaveBeenCalled();
  });

  test("uses persisted sandbox quote and server credentials with a mocked fetch", async () => {
    const { t, attemptId, ownerUserId } = await fixture();
    const mockedFetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      new Response(JSON.stringify({ ACCESS_TOKEN: "sandbox-access-token" }), { status: 200,
        headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", mockedFetch);

    const result = await t.action((internal as any).payfastTokenAction.requestSandboxAccessToken, { attemptId, ownerUserId });
    expect(result).toEqual({ accessToken: "sandbox-access-token" });
    expect(mockedFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockedFetch.mock.calls[0];
    expect(String(url)).toBe("https://ipguat.apps.net.pk/Ecommerce/api/Transaction/GetAccessToken");
    expect(init?.method).toBe("POST");
    const body = new URLSearchParams(String(init?.body));
    expect(Object.fromEntries(body.entries())).toEqual({ MERCHANT_ID: "14833", SECURED_KEY: "sandbox-key",
      BASKET_ID: `PF${(await t.run((ctx) => ctx.db.query("paymentIntents").first()))?._id}`,
      TXNAMT: "15.00", CURRENCY_CODE: "PKR" });
    expect((await t.run((ctx) => ctx.db.get(attemptId)))?.payfastTokenRequestState).toBe("issued");
    const events = await t.run((ctx) => ctx.db.query("paymentEvents").collect());
    expect(events.filter((event) => event.kind.startsWith("payfast_token_"))).toMatchObject([
      { kind: "payfast_token_request_claimed", attemptId },
      { kind: "payfast_token_issued", attemptId },
    ]);
    expect(JSON.stringify(events)).not.toContain("sandbox-access-token");
    expect(JSON.stringify(events)).not.toContain("sandbox-key");
    await expect(t.action((internal as any).payfastTokenAction.requestSandboxAccessToken, { attemptId, ownerUserId }))
      .rejects.toThrow(/already attempted/i);
    expect(mockedFetch).toHaveBeenCalledTimes(1);
    expect(unexpectedFetch).not.toHaveBeenCalled();
  });

  test("concurrent invocations make at most one provider request", async () => {
    const { t, attemptId, ownerUserId } = await fixture();
    const mockedFetch = vi.fn(async () => new Response(JSON.stringify({ ACCESS_TOKEN: "single-token" }), { status: 200 }));
    vi.stubGlobal("fetch", mockedFetch);
    const action = (internal as any).payfastTokenAction.requestSandboxAccessToken;
    const results = await Promise.allSettled([
      t.action(action, { attemptId, ownerUserId }),
      t.action(action, { attemptId, ownerUserId }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(mockedFetch).toHaveBeenCalledTimes(1);
  });

  test("an uncertain transport outcome is recorded and cannot be retried", async () => {
    const { t, attemptId, ownerUserId } = await fixture();
    const mockedFetch = vi.fn(async () => { throw new Error("simulated connection loss"); });
    vi.stubGlobal("fetch", mockedFetch);
    const action = (internal as any).payfastTokenAction.requestSandboxAccessToken;
    await expect(t.action(action, { attemptId, ownerUserId })).rejects.toThrow(/outcome is unknown/i);
    expect((await t.run((ctx) => ctx.db.get(attemptId)))?.payfastTokenRequestState).toBe("unknown");
    expect((await t.run((ctx) => ctx.db.query("paymentEvents").collect()))
      .filter((event) => event.kind.startsWith("payfast_token_")).map((event) => event.kind))
      .toEqual(["payfast_token_request_claimed", "payfast_token_outcome_unknown"]);
    await expect(t.action(action, { attemptId, ownerUserId })).rejects.toThrow(/already attempted/i);
    expect(mockedFetch).toHaveBeenCalledTimes(1);
  });

  test("records the outcome when the request gate closes in flight", async () => {
    const { t, attemptId, ownerUserId } = await fixture();
    const mockedFetch = vi.fn(async () => {
      vi.stubEnv("PAYFAST_TOKEN_REQUEST_ENABLED", "0");
      return new Response(JSON.stringify({ ACCESS_TOKEN: "issued-before-gate-closed" }), { status: 200 });
    });
    vi.stubGlobal("fetch", mockedFetch);
    const result = await t.action((internal as any).payfastTokenAction.requestSandboxAccessToken, { attemptId, ownerUserId });
    expect(result).toEqual({ accessToken: "issued-before-gate-closed" });
    expect((await t.run((ctx) => ctx.db.get(attemptId)))?.payfastTokenRequestState).toBe("issued");
    expect(mockedFetch).toHaveBeenCalledTimes(1);
  });
});
