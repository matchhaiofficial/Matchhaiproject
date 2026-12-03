import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { describe, expect, test } from "vitest";
import { api, components } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

const PRIVATE = "synthetic-private-provider-context";

async function fixture(role = "super_admin", expired = false) {
  const t = convexTest(schema, modules);
  betterAuthTest.register(t);
  const authUser = await t.mutation(components.betterAuth.adapter.create, { input: {
    model: "user", data: { name: "Synthetic Admin", email: "synthetic-admin@example.test", emailVerified: true, createdAt: 1, updatedAt: 1 },
  } });
  const authId = String(authUser._id);
  await t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: {
    userId: authId, token: "synthetic-admin-session", expiresAt: expired ? 1 : Date.now() + 60000, createdAt: 1, updatedAt: 1,
  } } });
  const userId = await t.run((ctx) => ctx.db.insert("users", {
    authId, email: "synthetic-admin@example.test", fullName: "Synthetic Admin", username: "synthetic_admin", usernameLower: "synthetic_admin",
    accountType: "player", role, isOnline: false, createdAt: 1, updatedAt: 1,
  }));
  const paymentId = await t.run((ctx) => ctx.db.insert("paymentTransactions", {
    provider: "easypaisa", kind: "wallet_topup", status: "pending", userId, amount: 100, currency: "PKR", orderRefNum: "synthetic-admin-order",
    checkoutToken: PRIVATE, authToken: PRIVATE, appReturnUrl: "matchhai://wallet", providerStatus: PRIVATE,
    providerDescription: PRIVATE, paymentMethod: PRIVATE, lastError: PRIVATE,
    providerPayload: { ipn: { token: PRIVATE }, hosted: { token: PRIVATE }, flow: PRIVATE, lastProviderStatus: PRIVATE,
      anomaly: { reason: PRIVATE, source: PRIVATE, expectedAmount: 100, providerAmount: 99 },
    }, createdAt: 1, updatedAt: 1,
  }));
  return { t, userId, paymentId, actor: t.withIdentity({ subject: authId }), sessionToken: "synthetic-admin-session" };
}

describe("admin payment projections", () => {
  test("Super Admin retains authorized booking payment context for a blocked player", async () => {
    const { t, sessionToken } = await fixture();
    const setup = await t.run(async (ctx) => {
      const hostId = await ctx.db.insert("users", {
        authId: "blocked-payment-host-auth",
        email: "blocked-payment-host@example.test",
        fullName: "Synthetic Host",
        username: "blocked_payment_host",
        usernameLower: "blocked_payment_host",
        accountType: "player",
        role: "player",
        isOnline: false,
        createdAt: 1,
        updatedAt: 1,
      });
      const blockedPlayerId = await ctx.db.insert("users", {
        authId: "blocked-payment-player-auth",
        email: "blocked-payment-player@example.test",
        fullName: "Blocked Synthetic Player",
        username: "blocked_payment_player",
        usernameLower: "blocked_payment_player",
        accountType: "player",
        role: "player",
        isOnline: false,
        createdAt: 1,
        updatedAt: 1,
      });
      const matchroomId = await ctx.db.insert("matchrooms", {
        hostUid: String(hostId),
        hostName: "blocked_payment_host",
        game: "cs2",
        title: "Blocked Player Support Matchroom",
        status: "open",
        maxPlayers: 2,
        currentPlayers: 2,
        players: [
          { uid: String(hostId), username: "blocked_payment_host", joinedAt: 1 },
          { uid: String(blockedPlayerId), username: "blocked_payment_player", joinedAt: 2 },
        ],
        playerUids: [String(hostId), String(blockedPlayerId)],
        pricing: { perPlayer: 500, currency: "PKR" },
        slotsA: [],
        slotsB: [],
        createdAt: 1,
        updatedAt: 1,
      });
      const bookingIntentId = await ctx.db.insert("bookingIntents", {
        matchroomId,
        createdByUid: blockedPlayerId,
        createdByUsername: "blocked_payment_player",
        side: "A",
        selectedSlots: [1],
        status: "confirmed",
        paymentStatus: "paid",
        heldStatus: "captured",
        heldAmount: 500,
        pricing: { totalCost: 500, perPlayerCost: 500, currency: "PKR" },
        game: "cs2",
        createdAt: 2,
        updatedAt: 2,
      });
      const orderRefNum = "blocked-player-booking-payment";
      await ctx.db.insert("paymentTransactions", {
        provider: "easypaisa",
        kind: "booking_intent",
        status: "paid",
        userId: blockedPlayerId,
        bookingIntentId,
        amount: 500,
        currency: "PKR",
        orderRefNum,
        createdAt: 3,
        updatedAt: 3,
      });
      await ctx.db.insert("walletTransactions", {
        userId: blockedPlayerId,
        type: "booking_payment",
        amount: 500,
        status: "completed",
        reference: `easypaisa:${orderRefNum}`,
        createdAt: 3,
      });
      await ctx.db.insert("userBlocks", {
        userId: hostId,
        blockedUserId: blockedPlayerId,
        source: "user_action",
        createdAt: 4,
      });
      return { orderRefNum, bookingIntentId, matchroomId };
    });

    const detail = await t.query(api.admin.getPaymentDetailByOrderRefNum, {
      sessionToken,
      orderRefNum: setup.orderRefNum,
    });

    expect(detail?.paymentTransaction).toMatchObject({ amount: 500, status: "paid", currency: "PKR" });
    expect(detail?.linkedBookingIntent).toMatchObject({
      _id: String(setup.bookingIntentId),
      matchroomId: String(setup.matchroomId),
      paymentStatus: "paid",
      pricingTotalCost: 500,
    });
    expect(detail?.linkedMatchroom).toMatchObject({
      _id: String(setup.matchroomId),
      title: "Blocked Player Support Matchroom",
      status: "open",
    });
    expect(detail?.linkedUser).toMatchObject({ displayName: "Blocked Synthetic Player" });
    expect(detail?.linkedUser?.emailMasked).not.toBe("blocked-payment-player@example.test");
    expect(detail?.linkedWalletTransaction).toMatchObject({ amount: 500, status: "completed" });
    expect(detail).not.toHaveProperty("userBlocks");
  });

  test.each(["list", "page", "list-status", "page-status"])("%s preserves legacy rows behind a full newer mock window", async (surface) => {
    const { t, sessionToken, userId } = await fixture();
    await t.run(async (ctx) => {
      for (let i = 0; i < 501; i++) await ctx.db.insert("paymentTransactions", {
        provider: "mock", environment: "synthetic", kind: "wallet_topup", status: "pending", userId,
        amount: 1, amountMinor: 100, currency: "PKR", orderRefNum: `synthetic-window-${i}`, createdAt: 2 + i, updatedAt: 1,
      });
    });
    const args = { sessionToken, limit: 100, dateFrom: 1, dateTo: 1000,
      ...(surface.endsWith("status") ? { status: "pending" as const } : {}) };
    const result = surface.startsWith("list")
      ? await t.query(api.admin.listPaymentsV2, args)
      : await t.query(api.admin.listPaymentsPageV2, args);
    expect(JSON.stringify(result)).toContain("synthetic-admin-order");
    expect(JSON.stringify(result)).not.toContain("synthetic-window-");
  });

  test("paid mock bookings do not increase actual dashboard revenue", async () => {
    const { t, sessionToken, userId, paymentId } = await fixture();
    await t.run((ctx) => ctx.db.patch(paymentId, { kind: "booking_intent", status: "paid" }));
    const before = await t.query(api.admin.getDashboardSummary, { sessionToken });
    expect(before.revenue).toEqual({ total: 100, currency: "PKR" });
    await t.run((ctx) => ctx.db.insert("paymentTransactions", {
      provider: "mock", environment: "synthetic", kind: "booking_intent", status: "paid", userId,
      amount: 23, amountMinor: 2300, currency: "PKR", orderRefNum: "synthetic-paid-mock", createdAt: 2, updatedAt: 2,
    }));
    expect((await t.query(api.admin.getDashboardSummary, { sessionToken })).revenue).toEqual(before.revenue);
  });

  test("mock attempt volume cannot hide legacy rows in the bounded Easypaisa list", async () => {
    const { t, sessionToken, userId } = await fixture();
    await t.run(async (ctx) => {
      for (let i = 0; i < 101; i++) await ctx.db.insert("paymentTransactions", { provider: "mock", environment: "synthetic", kind: "wallet_topup",
        status: "pending", userId, amount: 1, amountMinor: 100, currency: "PKR", orderRefNum: `synthetic-admin-mock-${i}`, createdAt: 2 + i, updatedAt: 1 });
    });
    const result = await t.query(api.admin.listEasypaisaTransactions, { sessionToken, limit: 100 });
    expect(JSON.stringify(result)).toContain("synthetic-admin-order");
    expect(JSON.stringify(result)).not.toContain("synthetic-admin-mock-");
  });
  test.each(["legacy-list", "list", "page", "detail", "debug"])("%s excludes arbitrary provider diagnostics", async (surface) => {
    const { t, actor, sessionToken } = await fixture();
    const result = surface === "legacy-list" ? await t.query(api.admin.listEasypaisaTransactions, { sessionToken })
      : surface === "list" ? await t.query(api.admin.listPaymentsV2, { sessionToken })
      : surface === "page" ? await t.query(api.admin.listPaymentsPageV2, { sessionToken })
      : surface === "detail" ? await t.query(api.admin.getPaymentDetailByOrderRefNum, { sessionToken, orderRefNum: "synthetic-admin-order" })
      : await actor.query(api.easypaisa.getLatestCheckoutDebug, { orderRefNum: "synthetic-admin-order" });
    expect(JSON.stringify(result)).toContain("synthetic-admin-order");
    expect(JSON.stringify(result)).not.toContain(PRIVATE);
  });

  test.each([true, false])("expired session or nonadmin role denies payment access (expired=%s)", async (expired) => {
    const { t, sessionToken } = await fixture(expired ? "super_admin" : "player", expired);
    await expect(t.query(api.admin.listEasypaisaTransactions, { sessionToken })).rejects.toThrow();
    await expect(t.query(api.admin.getPaymentDetailByOrderRefNum, { sessionToken, orderRefNum: "synthetic-admin-order" })).rejects.toThrow();
  });

  test("debug endpoint rejects a nonadmin identity", async () => {
    const { actor } = await fixture("player");
    await expect(actor.query(api.easypaisa.getLatestCheckoutDebug, {})).rejects.toThrow(/admin/i);
  });

  test("safe diagnostics retain support identity and amount-mismatch reconciliation", async () => {
    const { t, actor, sessionToken, paymentId } = await fixture();
    await t.run((ctx) => ctx.db.patch(paymentId, {
      providerStatus: "SUCCESS", providerDescription: "SUCCESS", paymentMethod: "MA", lastError: "inquiry_unverified",
      providerReference: "synthetic-provider-reference", providerPayload: { flow: "rest", lastProviderStatus: "SUCCESS", lastSyncAt: 123,
        anomaly: { reason: "provider_amount_mismatch", source: "inquiry", expectedAmount: 100, providerAmount: 99, detectedAt: 123,
          expectedOrderRefNum: "synthetic-admin-order", providerOrderRef: "synthetic-provider-order" },
      },
    }));
    const detail = await t.query(api.admin.getPaymentDetailByOrderRefNum, { sessionToken, orderRefNum: "synthetic-admin-order" });
    expect(detail?.paymentTransaction).toMatchObject({ providerStatus: "SUCCESS", paymentMethod: "MA", lastError: "inquiry_unverified", providerReference: "synthetic-provider-reference" });
    expect(detail?.providerContext).toMatchObject({ flow: "rest", lastSyncAt: 123, anomaly: { reason: "provider_amount_mismatch", expectedAmount: 100, providerAmount: 99 } });
    expect(detail?.reconciliation.messages).toContain("Provider amount does not match the expected payment amount.");
    expect(await actor.query(api.easypaisa.getLatestCheckoutDebug, {})).toMatchObject({ providerStatus: "SUCCESS", paymentMethod: "MA" });
  });

  test.each(["payment", "wallet"])("duplicate %s references require review instead of selecting a row", async (kind) => {
    const { t, sessionToken, paymentId, userId } = await fixture();
    await t.run(async (ctx) => {
      if (kind === "payment") {
        const row = await ctx.db.get(paymentId);
        if (!row) throw new Error("Missing synthetic payment");
        const { _id, _creationTime, ...copy } = row;
        await ctx.db.insert("paymentTransactions", copy);
      } else {
        for (let i = 0; i < 2; i++) await ctx.db.insert("walletTransactions", {
          userId, type: "deposit", amount: 100, status: "completed", reference: "easypaisa:synthetic-admin-order", createdAt: i,
        });
      }
    });
    await expect(t.query(api.admin.getPaymentDetailByOrderRefNum, { sessionToken, orderRefNum: "synthetic-admin-order" })).rejects.toThrow(/ambiguous|review/i);
  });
});
