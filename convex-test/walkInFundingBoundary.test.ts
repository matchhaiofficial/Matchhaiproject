import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { getKarachiDateString } from "../convex/karachiDateTime";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";
import { syntheticLegacyInquiryEvidence } from "../__tests__/fixtures/legacyInquiry";

afterEach(() => vi.unstubAllEnvs());

async function fixture() {
  vi.stubEnv("MATCHHAI_ENV", "test");
  vi.stubEnv("SKIP_KYC_VERIFICATION", "0");
  const t = convexTest(schema, modules);
  const userId = await t.run((ctx) => ctx.db.insert("users", {
    authId: "walkin-owner", email: "walkin@example.test", fullName: "Synthetic Owner",
    username: "walkin_owner", usernameLower: "walkin_owner", accountType: "zone", isOnline: false,
    kycVerificationStatus: "verified", walletBalance: 500, walletHeldBalance: 0, createdAt: 1, updatedAt: 1,
  }));
  const zoneId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("zones", {
      ownerUid: userId, name: "Synthetic Venue", status: "active", games: ["tekken8"],
      branches: [{ id: "b1", name: "Synthetic Branch" }], createdAt: 1, updatedAt: 1,
    });
    await ctx.db.insert("zoneResources", {
      zoneId: id, branchId: "b1", kind: "console", name: "Synthetic Console", assetType: "console",
      lifecycleStatus: "available", createdAt: 1, updatedAt: 1,
    });
    return id;
  });
  const scheduledDate = getKarachiDateString(Date.now() + 3 * 24 * 60 * 60 * 1000);
  if (!scheduledDate) throw new Error("Missing synthetic date");
  const args = {
    zoneId: String(zoneId), zoneOwnerUid: String(userId), branchId: "b1", branchName: "Synthetic Branch",
    adminUid: String(userId), adminName: "Synthetic Owner", gameKey: "tekken8", title: "Synthetic Walk-in",
    scheduledDate, scheduledTime: "12:00", durationMinutes: 60, seatCount: 2, bookedSeatCount: 1,
    paymentMode: "matchhai_pay" as const, pricePerPlayer: 100, currency: "PKR",
    slotsA: [{ slotId: "A1", status: "confirmed" as const, uid: String(userId) }],
    slotsB: [{ slotId: "B1", status: "open" as const }],
    players: [{ uid: String(userId), username: "walkin_owner", joinedAt: 1 }],
    playerUids: [String(userId)], currentPlayers: 1, paymentStatus: "paid" as const,
    paymentAmount: 100, paymentReservedSlots: 1, paymentMethod: "wallet", clientCreateRequestId: "synthetic-walkin-1",
    walkIn: { branchId: "b1" },
  };
  const actor = t.withIdentity({ subject: "walkin-owner" });
  const state = () => t.run(async (ctx) => ({
    user: await ctx.db.get(userId), rooms: await ctx.db.query("matchrooms").take(20),
    ledger: await ctx.db.query("walletTransactions").take(20), audits: await ctx.db.query("zoneAuditEvents").take(20),
  }));
  return { t, actor, args, state, userId };
}

describe("walk-in funding authority", () => {
  test("public source reference cannot bypass wallet funding", async () => {
    const { actor, args, state } = await fixture();
    const before = await state();
    const forged = { ...args, sourcePaymentOrderRefNum: "synthetic-forged-order" };
    await expect(actor.mutation(api.zoneAdminBooking.createWalkInMatchroom, forged)).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test("ordinary wallet walk-in charges once under exact retry", async () => {
    const { actor, args, state } = await fixture();
    const first = await actor.mutation(api.zoneAdminBooking.createWalkInMatchroom, args);
    const second = await actor.mutation(api.zoneAdminBooking.createWalkInMatchroom, args);
    expect(second).toBe(first);
    const result = await state();
    expect(result.user?.walletBalance).toBe(400);
    expect(result.rooms).toHaveLength(1);
    expect(result.ledger).toHaveLength(1);
    expect(result.ledger[0]).toMatchObject({ type: "withdrawal", amount: 100, reference: `matchroom_create:${first}` });
  });

  test.each(["venue_pay", "guest_pay", "free"] as const)("preserves legitimate %s creation", async (mode) => {
    const { actor, args, state } = await fixture();
    await actor.mutation(api.zoneAdminBooking.createWalkInMatchroom, {
      ...args, paymentMode: mode === "free" ? "matchhai_pay" : mode,
      paymentAmount: mode === "free" ? 0 : 100, pricePerPlayer: mode === "free" ? 0 : 100,
    });
    const result = await state();
    expect(result.rooms).toHaveLength(1);
    expect(result.user?.walletBalance).toBe(500);
    expect(result.ledger).toHaveLength(0);
  });

  test("internal legacy finalization requires actual linked funding evidence", async () => {
    const { t, args, state, userId } = await fixture();
    const before = await state();
    await expect(t.mutation(internal.zoneAdminBooking.finalizePaidWalkInCreateFromProvider, {
      userId, amount: 100, orderRefNum: "missing-order", zoneWalkInCreateArgs: args,
    })).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test("legacy credited provider path creates one walk-in and one charge on replay", async () => {
    const { t, args, state, userId } = await fixture();
    await t.run((ctx) => ctx.db.insert("paymentTransactions", {
      provider: "easypaisa", kind: "wallet_topup", status: "pending", userId, amount: 100, currency: "PKR",
      orderRefNum: "synthetic-walkin-order", checkoutToken: "synthetic-token", appReturnUrl: "matchhai://wallet",
      providerPayload: { checkoutContext: { zoneWalkInCreateArgs: args } }, createdAt: 1, updatedAt: 1,
    }));
    const update = {
      orderRefNum: "synthetic-walkin-order", source: "inquiry" as const,
      snapshot: { responseCode: "0000", responseDesc: "SUCCESS", transactionStatus: "SUCCESS",
        transactionId: "synthetic-provider-receipt", orderRefNumber: "synthetic-walkin-order", amount: 100,
        rawPayload: syntheticLegacyInquiryEvidence("synthetic-walkin-order", 100, "synthetic-provider-receipt") },
    };
    await t.mutation(internal.easypaisa.applyProviderUpdate, update);
    const first = await state();
    await t.mutation(internal.easypaisa.applyProviderUpdate, update);
    const result = await state();
    expect(result.user?.walletBalance).toBe(500);
    expect(result.rooms).toHaveLength(1);
    expect(result.ledger.filter((row) => row.type === "deposit")).toHaveLength(1);
    expect(result.ledger.filter((row) => row.type === "withdrawal")).toHaveLength(1);
    expect(result).toEqual(first);
  });
});
