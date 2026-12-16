import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";
import { syntheticLegacyInquiryEvidence } from "../__tests__/fixtures/legacyInquiry";

afterEach(() => vi.unstubAllEnvs());

async function fixture() {
  vi.stubEnv("MATCHHAI_ENV", "test");
  vi.stubEnv("SKIP_KYC_VERIFICATION", "0");
  const t = convexTest(schema, modules);
  const userId = await t.run((ctx) => ctx.db.insert("users", {
    authId: "room-owner", email: "room-owner@example.test", fullName: "Synthetic Player", username: "room_owner", usernameLower: "room_owner",
    accountType: "player", isOnline: false, playsCs2: true, kycVerificationStatus: "verified", walletBalance: 100,
    skillScores: { cs2: { rating: 50, tier: "Gold", matchesPlayed: 0, wins: 0, losses: 0, lastUpdated: 1 } }, createdAt: 1, updatedAt: 1,
  }));
  const zoneId = await t.run((ctx) => ctx.db.insert("zones", {
    ownerUid: userId,
    name: "Synthetic Broadcast Venue",
    status: "active",
    games: ["cs2"],
    primaryBranch: { areaLabel: "Karachi" },
    branches: [{ id: "b1", name: "Synthetic Branch" }],
    pricing: { pc: { standard: { price: 10 } } },
    createdAt: 1,
    updatedAt: 1,
  }));
  await t.run(async (ctx) => {
    for (let i = 0; i < 10; i++) await ctx.db.insert("zoneResources", {
      zoneId, branchId: "b1", kind: "pc", assetType: "pc", tier: "standard", name: `Synthetic PC ${i}`,
      lifecycleStatus: "available", createdAt: 1, updatedAt: 1,
    });
  });
  const args = {
    hostUid: String(userId), hostName: "room_owner", game: "cs2", title: "Synthetic Room", maxPlayers: 2,
    players: [{ uid: String(userId), username: "room_owner", joinedAt: 1 }], playerUids: [String(userId)],
    location: "Online", locationMode: "broadcast", broadcastAreas: ["Karachi"],
    broadcastRequestStatus: "waiting_for_fill" as const, scheduledStartAt: Date.now() + 5 * 86400000,
    pricing: { perPlayer: 15, currency: "PKR" }, slotsA: [], slotsB: [], bookingSource: "player",
    paymentStatus: "paid", paymentAmount: 15, paymentReservedSlots: 1, paymentCurrency: "PKR", clientCreateRequestId: "synthetic-room-create",
  };
  const state = () => t.run(async (ctx) => ({ user: await ctx.db.get(userId), rooms: await ctx.db.query("matchrooms").take(20), ledger: await ctx.db.query("walletTransactions").take(20) }));
  return { t, actor: t.withIdentity({ subject: "room-owner" }), userId, zoneId, args, state };
}

describe("matchroom funding authority", () => {
  async function cappedZoneFixture() {
    const f = await fixture();
    const zoneId = await f.t.run(async (ctx) => {
      const id = await ctx.db.insert("zones", {
        ownerUid: f.userId, name: "Synthetic Priced Venue", status: "active", games: ["cs2"],
        branches: [{ id: "b1", name: "Synthetic Branch" }], pricing: { pc: { standard: { price: 10 } } }, createdAt: 1, updatedAt: 1,
      });
      for (let i = 0; i < 10; i++) await ctx.db.insert("zoneResources", {
        zoneId: id, branchId: "b1", kind: "pc", assetType: "pc", tier: "standard", name: `Synthetic PC ${i}`,
        lifecycleStatus: "available", createdAt: 1, updatedAt: 1,
      });
      return id;
    });
    return { ...f, zoneId, args: { ...f.args, locationMode: "zone", zoneId: String(zoneId), branchId: "b1", requestedResourceAssetType: "pc", requestedResourceTier: "standard" } };
  }

  test.each([100, 10])("server-capped quote replays its charge with starting balance %s", async (balance) => {
    const { t, userId, zoneId, actor, args, state } = await cappedZoneFixture();
    await t.run((ctx) => ctx.db.patch(userId, { walletBalance: balance }));
    const roomId = await actor.mutation(api.matchrooms.create, args);
    const first = await state();
    expect(first.user?.walletBalance).toBe(balance - 10);
    expect(first.rooms[0].paymentAmount).toBe(10);
    await t.run((ctx) => ctx.db.patch(zoneId, { pricing: { pc: { standard: { price: 20 } } } }));
    expect(await actor.mutation(api.matchrooms.create, args)).toBe(roomId);
    expect(await state()).toEqual(first);
  });

  test("equivalent explicit defaults preserve a new request identity", async () => {
    const { actor, args, state } = await cappedZoneFixture();
    const { requestedResourceAssetType, ...implicitDefault } = args;
    const roomId = await actor.mutation(api.matchrooms.create, implicitDefault);
    const first = await state();
    expect(await actor.mutation(api.matchrooms.create, { ...args, durationMinutes: 999 })).toBe(roomId);
    expect(await state()).toEqual(first);
  });

  test("a legacy capped quote without original identity requires review", async () => {
    const { t, actor, args, state } = await cappedZoneFixture();
    const roomId = await actor.mutation(api.matchrooms.create, args);
    if (typeof roomId !== "string") throw new Error("Missing synthetic room");
    await t.run(async (ctx) => {
      const id = ctx.db.normalizeId("matchrooms", roomId);
      if (!id) throw new Error("Invalid synthetic room ID");
      await ctx.db.patch(id, { createFinancialIdentity: undefined });
    });
    const before = await state();
    await expect(actor.mutation(api.matchrooms.create, args)).rejects.toThrow(/identity|review/i);
    expect(await state()).toEqual(before);
  });

  test("legacy free amount omission and explicit zero are compatible without backfill", async () => {
    const { t, actor, args, state } = await fixture();
    const freeArgs = { ...args, pricing: { perPlayer: 0, currency: "PKR" }, paymentAmount: 0 };
    const roomId = await actor.mutation(api.matchrooms.create, freeArgs);
    if (typeof roomId !== "string") throw new Error("Missing synthetic room");
    await t.run(async (ctx) => {
      const id = ctx.db.normalizeId("matchrooms", roomId);
      if (!id) throw new Error("Invalid synthetic room ID");
      await ctx.db.patch(id, { createFinancialIdentity: undefined, paymentAmount: undefined });
    });
    const before = await state();
    expect(await actor.mutation(api.matchrooms.create, freeArgs)).toBe(roomId);
    expect(await state()).toEqual(before);
    expect(before.rooms[0].createFinancialIdentity).toBeUndefined();
  });

  test("exact legacy paid request replays without a second charge or identity backfill", async () => {
    const { t, actor, args, state } = await fixture();
    const roomId = await actor.mutation(api.matchrooms.create, args);
    if (typeof roomId !== "string") throw new Error("Missing synthetic room");
    await t.run(async (ctx) => {
      const id = ctx.db.normalizeId("matchrooms", roomId);
      if (!id) throw new Error("Invalid synthetic room ID");
      await ctx.db.patch(id, { createFinancialIdentity: undefined });
    });
    const before = await state();
    expect(await actor.mutation(api.matchrooms.create, args)).toBe(roomId);
    expect(await state()).toEqual(before);
  });

  test.each([{ seriesType: "BO3" }, { requestedResourceTier: "premium" }, { reservedSlots: 2 }, { teamPaymentMode: "captain_pays_all" }, { branchId: "different-branch" }])("legacy replay rejects changed persisted or unknown intent fields %j", async (change) => {
    const { t, actor, args, state } = await fixture();
    const roomId = await actor.mutation(api.matchrooms.create, args);
    if (typeof roomId !== "string") throw new Error("Missing synthetic room");
    await t.run(async (ctx) => {
      const id = ctx.db.normalizeId("matchrooms", roomId);
      if (!id) throw new Error("Invalid synthetic room ID");
      await ctx.db.patch(id, { createFinancialIdentity: undefined });
    });
    const before = await state();
    await expect(actor.mutation(api.matchrooms.create, { ...args, ...change })).rejects.toThrow(/identity|review/i);
    expect(await state()).toEqual(before);
  });

  test("server-capped provider purchase retains the genuine excess as wallet credit", async () => {
    const { t, userId, args, state } = await cappedZoneFixture();
    await t.run((ctx) => ctx.db.insert("paymentTransactions", {
      provider: "easypaisa", kind: "wallet_topup", status: "pending", userId, amount: 15, currency: "PKR", orderRefNum: "synthetic-capped-order",
      checkoutToken: "synthetic-capped-token", appReturnUrl: "matchhai://wallet", providerPayload: { checkoutContext: { matchroomCreateArgs: args } }, createdAt: 1, updatedAt: 1,
    }));
    const update = { orderRefNum: "synthetic-capped-order", source: "inquiry" as const, snapshot: {
      transactionStatus: "SUCCESS", responseCode: "0000", paymentMode: "MA", rawPayload: syntheticLegacyInquiryEvidence("synthetic-capped-order", 15, "synthetic-capped-receipt"),
    } };
    await t.mutation(internal.easypaisa.applyProviderUpdate, update);
    const first = await state();
    expect(first.rooms[0].paymentAmount).toBe(10);
    expect(first.ledger.filter((row) => row.type === "withdrawal").map((row) => row.amount)).toEqual([10]);
    expect(first.user?.walletBalance).toBe(105);
    await t.mutation(internal.easypaisa.applyProviderUpdate, update);
    expect(await state()).toEqual(first);
  });

  async function fundedSeatFixture() {
    const f = await fixture();
    const roomId = await f.t.run((ctx) => ctx.db.insert("matchrooms", {
      hostUid: String(f.userId), hostName: "Synthetic Host", game: "cs2", title: "Synthetic Funded Seat", status: "open",
      maxPlayers: 2, currentPlayers: 0, players: [], playerUids: [], pricing: { perPlayer: 15, currency: "PKR" },
      slotsA: [{ slotId: "A1", status: "open" }], slotsB: [{ slotId: "B1", status: "open" }],
      scheduledStartAt: Date.now() + 5 * 86400000, createdAt: 1, updatedAt: 1,
    }));
    const intentId = await f.t.run((ctx) => ctx.db.insert("bookingIntents", {
      matchroomId: roomId, createdByUid: f.userId, side: "A", selectedSlots: [0], selectedSlotIds: ["A1"],
      status: "approved_pending_payment", paymentStatus: "unpaid", pricing: { totalCost: 15, perPlayerCost: 15, currency: "PKR" }, createdAt: 1, updatedAt: 1,
    }));
    const paymentId = await f.t.run((ctx) => ctx.db.insert("paymentTransactions", {
      provider: "easypaisa", kind: "booking_intent", bookingIntentId: intentId, status: "pending", userId: f.userId, amount: 15, currency: "PKR",
      orderRefNum: "synthetic-seat-order", checkoutToken: "synthetic-token", appReturnUrl: "matchhai://wallet", createdAt: 1, updatedAt: 1,
    }));
    const credit = () => f.t.mutation(internal.wallet.addFunds, {
      userId: f.userId, amount: 15, reference: "easypaisa:synthetic-seat-order", metadata: {
        provider: "easypaisa", transactionId: String(paymentId), orderRefNum: "synthetic-seat-order", bookingIntentId: String(intentId), source: "booking_intent_funding",
      },
    });
    return { ...f, roomId, intentId, paymentId, credit, confirmArgs: { userId: f.userId, intentId, externalPaymentReference: "easypaisa:synthetic-seat-order" } };
  }

  test("funded seat confirms one hold and exact replay preserves it", async () => {
    const { t, credit, confirmArgs, state, intentId } = await fundedSeatFixture();
    await credit();
    await t.mutation(internal.matchrooms.confirmPaidMatchroomSeatIntentFromProvider, confirmArgs);
    const first = await state();
    await t.mutation(internal.matchrooms.confirmPaidMatchroomSeatIntentFromProvider, confirmArgs);
    expect(await state()).toEqual(first);
    expect(first.user?.walletBalance).toBe(100);
    expect(first.user?.walletHeldBalance).toBe(15);
    expect(first.ledger.filter((row) => row.type === "hold")).toHaveLength(1);
    expect(await t.run((ctx) => ctx.db.get(intentId))).toMatchObject({ status: "confirmed", heldStatus: "held" });
  });

  test("stored payment without deposit cannot confirm a seat", async () => {
    const { t, confirmArgs, state, intentId } = await fundedSeatFixture();
    const before = await state();
    await expect(t.mutation(internal.matchrooms.confirmPaidMatchroomSeatIntentFromProvider, confirmArgs)).rejects.toThrow(/funding/i);
    expect(await state()).toEqual(before);
    expect(await t.run((ctx) => ctx.db.get(intentId))).toMatchObject({ status: "approved_pending_payment", paymentStatus: "unpaid" });
  });

  test("paid funding cannot replace the stored booking amount or KYC", async () => {
    const { t, credit, confirmArgs, state, intentId, userId } = await fundedSeatFixture();
    await credit();
    await t.run((ctx) => ctx.db.patch(intentId, { pricing: { totalCost: 16, perPlayerCost: 16, currency: "PKR" } }));
    const credited = await state();
    await expect(t.mutation(internal.matchrooms.confirmPaidMatchroomSeatIntentFromProvider, confirmArgs)).rejects.toThrow(/purpose/i);
    expect(await state()).toEqual(credited);
    await t.run(async (ctx) => {
      await ctx.db.patch(intentId, { pricing: { totalCost: 15, perPlayerCost: 15, currency: "PKR" } });
      await ctx.db.patch(userId, { kycVerificationStatus: "not_started" });
    });
    const unverified = await state();
    await expect(t.mutation(internal.matchrooms.confirmPaidMatchroomSeatIntentFromProvider, confirmArgs)).rejects.toThrow(/verification/i);
    expect(await state()).toEqual(unverified);
  });

  test.each(["payer_blocks_participant", "participant_blocks_payer"] as const)(
    "a newly incompatible funded seat is rejected before hold or roster changes (%s)",
    async (blockDirection) => {
      const { t, credit, confirmArgs, state, roomId, userId, intentId } = await fundedSeatFixture();
      const participantId = await t.run(async (ctx) => {
        const id = await ctx.db.insert("users", {
          authId: "synthetic-existing-participant", email: "participant@example.test", fullName: "Existing Participant",
          username: "existing_participant", usernameLower: "existing_participant", accountType: "player", role: "player",
          isOnline: false, isVerified: true, kycVerificationStatus: "verified", walletBalance: 100,
          playsCs2: true, skillScores: { cs2: { rating: 50, tier: "Gold", matchesPlayed: 0, wins: 0, losses: 0, lastUpdated: 1 } },
          createdAt: 1, updatedAt: 1,
        });
        const room = await ctx.db.get(roomId);
        if (!room) throw new Error("Synthetic matchroom missing");
        await ctx.db.patch(roomId, {
          players: [...(room.players || []), { uid: String(id), username: "existing_participant", joinedAt: 2, role: "Player" }],
          playerUids: [...(room.playerUids || []), String(id)],
          currentPlayers: 1,
        });
        await ctx.db.insert("userBlocks", {
          userId: blockDirection === "payer_blocks_participant" ? userId : id,
          blockedUserId: blockDirection === "payer_blocks_participant" ? id : userId,
          createdAt: 3,
          source: "user_action",
        });
        return id;
      });
      await credit();
      const funded = await state();

      await expect(t.mutation(internal.matchrooms.confirmPaidMatchroomSeatIntentFromProvider, confirmArgs))
        .rejects.toMatchObject({ data: { code: "BLOCKED_MATCHROOM_PARTICIPANT" } });

      expect(await state()).toEqual(funded);
      expect(await t.run((ctx) => ctx.db.get(intentId))).toMatchObject({
        status: "approved_pending_payment",
        paymentStatus: "unpaid",
      });
      expect(await t.run(async (ctx) => (await ctx.db.get(roomId))?.playerUids)).toEqual([String(participantId)]);
      expect(funded.user?.walletBalance).toBe(115);
      expect(funded.user?.walletHeldBalance || 0).toBe(0);
      expect(funded.ledger.filter((row) => row.type === "hold")).toHaveLength(0);
    },
  );

  test("a concurrent block and funded seat confirmation settle in one serializable order", async () => {
    const { t, credit, confirmArgs, state, roomId, userId, intentId } = await fundedSeatFixture();
    const participantId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("users", {
        authId: "synthetic-racing-seat-participant", email: "racing-participant@example.test", fullName: "Racing Participant",
        username: "racing_participant", usernameLower: "racing_participant", accountType: "player", role: "player",
        isOnline: false, isVerified: true, kycVerificationStatus: "verified", walletBalance: 100,
        playsCs2: true, skillScores: { cs2: { rating: 50, tier: "Gold", matchesPlayed: 0, wins: 0, losses: 0, lastUpdated: 1 } },
        createdAt: 1, updatedAt: 1,
      });
      await ctx.db.patch(roomId, {
        players: [{ uid: String(id), username: "racing_participant", joinedAt: 2, role: "Player" }],
        playerUids: [String(id)], currentPlayers: 1,
      });
      return id;
    });
    await credit();

    const [blockResult, admissionResult] = await Promise.allSettled([
      t.run((ctx) => ctx.db.insert("userBlocks", {
        userId, blockedUserId: participantId, createdAt: Date.now(), source: "user_action",
      })),
      t.mutation(internal.matchrooms.confirmPaidMatchroomSeatIntentFromProvider, confirmArgs),
    ]);

    expect(blockResult.status).toBe("fulfilled");
    const snapshot = await t.run(async (ctx) => ({
      user: await ctx.db.get(userId),
      intent: await ctx.db.get(intentId),
      room: await ctx.db.get(roomId),
      holds: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", userId)).take(20),
    }));
    expect(snapshot.room?.playerUids).toContain(String(participantId));
    if (admissionResult.status === "fulfilled") {
      // Funding serialized before the block, so the confirmed player is preserved.
      expect(snapshot.intent).toMatchObject({ status: "confirmed", heldStatus: "held" });
      expect(snapshot.user?.walletHeldBalance).toBe(15);
      expect(snapshot.holds.filter((row) => row.type === "hold")).toHaveLength(1);
      expect(snapshot.room?.playerUids).toContain(String(userId));
    } else {
      // The block serialized first; no payment or roster side effect may commit.
      expect(admissionResult.reason).toMatchObject({ data: { code: "BLOCKED_MATCHROOM_PARTICIPANT" } });
      expect(snapshot.intent).toMatchObject({ status: "approved_pending_payment", paymentStatus: "unpaid" });
      expect(snapshot.user?.walletBalance).toBe(115);
      expect(snapshot.user?.walletHeldBalance || 0).toBe(0);
      expect(snapshot.holds.filter((row) => row.type === "hold")).toHaveLength(0);
      expect(snapshot.room?.playerUids).not.toContain(String(userId));
    }
  });

  test("verified provider payment remains available as wallet credit when a new block prevents seat fulfillment", async () => {
    const { t, roomId, userId, intentId, paymentId, state } = await fundedSeatFixture();
    const participantId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("users", {
        authId: "synthetic-blocked-seat-participant", email: "blocked-participant@example.test", fullName: "Blocked Participant",
        username: "blocked_participant", usernameLower: "blocked_participant", accountType: "player", role: "player",
        isOnline: false, isVerified: true, kycVerificationStatus: "verified", walletBalance: 100,
        playsCs2: true, skillScores: { cs2: { rating: 50, tier: "Gold", matchesPlayed: 0, wins: 0, losses: 0, lastUpdated: 1 } },
        createdAt: 1, updatedAt: 1,
      });
      const room = await ctx.db.get(roomId);
      if (!room) throw new Error("Synthetic matchroom missing");
      await ctx.db.patch(roomId, {
        players: [{ uid: String(id), username: "blocked_participant", joinedAt: 2, role: "Player" }],
        playerUids: [String(id)],
        currentPlayers: 1,
      });
      await ctx.db.insert("userBlocks", { userId, blockedUserId: id, createdAt: 3, source: "user_action" });
      return id;
    });

    const update = {
      orderRefNum: "synthetic-seat-order",
      source: "inquiry",
      snapshot: {
        transactionStatus: "SUCCESS",
        responseCode: "0000",
        paymentMode: "MA",
        rawPayload: syntheticLegacyInquiryEvidence("synthetic-seat-order", 15, "synthetic-seat-receipt"),
      },
    } as const;
    const result = await t.mutation(internal.easypaisa.applyProviderUpdate, update);

    expect(result).toMatchObject({ ok: true, shouldRetry: false, status: "paid" });
    const snapshot = await t.run(async (ctx) => ({
      user: await ctx.db.get(userId),
      intent: await ctx.db.get(intentId),
      room: await ctx.db.get(roomId),
      payment: await ctx.db.get(paymentId),
      transactions: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", userId)).take(10),
    }));
    expect(snapshot.user?.walletBalance).toBe(115);
    expect(snapshot.user?.walletHeldBalance || 0).toBe(0);
    expect(snapshot.transactions.filter((row) => row.type === "deposit")).toHaveLength(1);
    expect(snapshot.transactions.filter((row) => row.type === "hold")).toHaveLength(0);
    expect(snapshot.intent).toMatchObject({ status: "approved_pending_payment", paymentStatus: "unpaid" });
    expect(snapshot.room?.playerUids).toEqual([String(participantId)]);
    expect(snapshot.payment).toMatchObject({ status: "paid", providerPayload: { bookingFundsMode: "wallet_hold" } });
    expect(snapshot.payment?.lastError).toMatch(/blocked user/i);
    const replayResult = await t.mutation(internal.easypaisa.applyProviderUpdate, update);
    expect(replayResult).toMatchObject({ ok: true, shouldRetry: false, status: "paid" });
    const replayed = await t.run(async (ctx) => ({
      user: await ctx.db.get(userId),
      intent: await ctx.db.get(intentId),
      room: await ctx.db.get(roomId),
      payment: await ctx.db.get(paymentId),
      transactions: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", userId)).take(10),
    }));
    expect(replayed.user?.walletBalance).toBe(115);
    expect(replayed.user?.walletHeldBalance || 0).toBe(0);
    expect(replayed.transactions).toEqual(snapshot.transactions);
    expect(replayed.intent).toEqual(snapshot.intent);
    expect(replayed.room).toEqual(snapshot.room);
    expect(replayed.payment).toMatchObject({ status: "paid", callbackCount: 2 });
  });

  test("public create cannot attach an invented provider source", async () => {
    const { actor, args, state } = await fixture();
    const before = await state();
    await expect(actor.mutation(api.matchrooms.create, { ...args, sourcePaymentOrderRefNum: "invented-order" })).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test("ordinary wallet creation still charges exactly once", async () => {
    const { actor, args, state } = await fixture();
    const first = await actor.mutation(api.matchrooms.create, args);
    expect(await actor.mutation(api.matchrooms.create, args)).toBe(first);
    const result = await state();
    expect(result.user?.walletBalance).toBe(85);
    expect(result.rooms).toHaveLength(1);
    expect(result.ledger).toHaveLength(1);
  });

  test("no eligible broadcast venue settles the already-recorded create payment", async () => {
    const { t, actor, userId, zoneId, args, state } = await fixture();
    await t.run((ctx) => ctx.db.delete(zoneId));
    const roomId = await actor.mutation(api.matchrooms.create, args);
    const result = await state();
    expect(result.rooms.find((room) => room._id === roomId)?.status).toBe("expired");
    expect(result.user?.walletBalance).toBe(100);
    expect(result.ledger.filter((row) => row.userId === userId && row.type === "withdrawal")).toHaveLength(1);
    expect(result.ledger.filter((row) => row.userId === userId && row.type === "refund")).toHaveLength(1);
  });

  test("parallel duplicate submissions create one synthetic booking and one charge", async () => {
    const { actor, args, state } = await fixture();
    const results = await Promise.allSettled([
      actor.mutation(api.matchrooms.create, args),
      actor.mutation(api.matchrooms.create, args),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(2);
    const sameHostRetries = results;
    expect(sameHostRetries[0]).toMatchObject({ status: "fulfilled" });
    expect(sameHostRetries[1]).toMatchObject({ status: "fulfilled" });
    if (sameHostRetries[0].status !== "fulfilled" || sameHostRetries[1].status !== "fulfilled") throw new Error("Same-host retry unexpectedly failed");
    expect(sameHostRetries[0].value).toBe(sameHostRetries[1].value);
    const result = await state();
    expect(result.rooms).toHaveLength(1);
    expect(result.user?.walletBalance).toBe(85);
    expect(result.ledger).toHaveLength(1);
  });

  test("same create key cannot change covered seats while retaining the same total", async () => {
    const { actor, args, state } = await fixture();
    await actor.mutation(api.matchrooms.create, args);
    const first = await state();
    await expect(actor.mutation(api.matchrooms.create, { ...args, pricing: { perPlayer: 7.5, currency: "PKR" }, paymentReservedSlots: 2 })).rejects.toThrow(/identity/i);
    expect(await state()).toEqual(first);
  });

  test("host cancellation through updateStatus returns the exact room-create payment", async () => {
    const { actor, args, state } = await fixture();
    const roomId = await actor.mutation(api.matchrooms.create, args);

    await actor.mutation(api.matchrooms.updateStatus, { matchroomId: roomId, status: "cancelled" });

    const after = await state();
    expect(after.rooms[0]).toMatchObject({ status: "cancelled" });
    expect(after.user?.walletBalance).toBe(100);
    expect(after.ledger.map((row) => row.type).sort()).toEqual(["refund", "withdrawal"]);
    expect(after.ledger.find((row) => row.type === "refund")?.reference).toBe(`matchroom_create_refund:${roomId}`);
  });

  test("ordinary host cancellation is blocked after venue confirmation", async () => {
    const { t, actor, args, state } = await fixture();
    const roomId = await actor.mutation(api.matchrooms.create, args);
    await t.run((ctx) => ctx.db.patch(roomId, {
      zoneAdminApproved: true,
      venueConfirmedAt: Date.now(),
      confirmedZoneId: "synthetic-confirmed-zone",
    }));
    const before = await state();
    await expect(actor.mutation(api.matchrooms.updateStatus, { matchroomId: roomId, status: "cancelled" }))
      .rejects.toThrow(/ordinary cancellation is unavailable/i);
    expect(await state()).toEqual(before);
  });

  test("host deletion is blocked inside the final 24-hour lock", async () => {
    const { t, actor, args, state } = await fixture();
    const roomId = await actor.mutation(api.matchrooms.create, args);
    await t.run((ctx) => ctx.db.patch(roomId, {
      scheduledStartAt: Date.now() + 24 * 60 * 60 * 1000,
      lockAt: Date.now(),
    }));
    const before = await state();
    await expect(actor.mutation(api.matchrooms.remove, { matchroomId: roomId }))
      .rejects.toThrow(/cannot be ordinarily cancelled/i);
    expect(await state()).toEqual(before);
  });

  test("host deletion refuses to cancel while booking funds remain held", async () => {
    const { t, actor, args, state, userId } = await fixture();
    const roomId = await actor.mutation(api.matchrooms.create, args);
    const intentId = await t.run((ctx) => ctx.db.insert("bookingIntents", {
      matchroomId: roomId, createdByUid: userId, side: "A", selectedSlots: [0], status: "confirmed", paymentStatus: "paid",
      heldStatus: "held", heldAmount: 0, createdAt: 1, updatedAt: 1,
    }));
    const before = await state();

    await expect(actor.mutation(api.matchrooms.remove, { matchroomId: roomId }))
      .rejects.toThrow(/settlement|held|unsettled|cannot be ordinarily cancelled/i);

    expect(await state()).toEqual(before);
    expect(await t.run((ctx) => ctx.db.get(intentId))).toMatchObject({ heldStatus: "held" });
  });

  test("already-cancelled host room retries settlement instead of returning early", async () => {
    const { t, actor, userId } = await fixture();
    const roomId = await t.run((ctx) => ctx.db.insert("matchrooms", {
      hostUid: String(userId), hostName: "Synthetic Host", game: "cs2", title: "Legacy Cancelled Room", status: "cancelled",
      maxPlayers: 2, currentPlayers: 0, players: [], playerUids: [], pricing: { perPlayer: 15, currency: "PKR" },
      slotsA: [], slotsB: [], createdAt: 1, updatedAt: 1,
    }));
    const intentId = await t.run((ctx) => ctx.db.insert("bookingIntents", {
      matchroomId: roomId, createdByUid: userId, side: "A", selectedSlots: [0], status: "cancelled", paymentStatus: "paid",
      heldStatus: "held", heldAmount: 0, createdAt: 1, updatedAt: 1,
    }));

    await expect(actor.mutation(api.matchrooms.remove, { matchroomId: roomId })).rejects.toThrow(/settlement|held|unsettled/i);
    expect(await t.run((ctx) => ctx.db.get(intentId))).toMatchObject({ heldStatus: "held" });
  });

  test("invalid-lifecycle expiry does not commit while booking funds remain held", async () => {
    const { t, userId } = await fixture();
    const matchroomId = await t.run((ctx) => ctx.db.insert("matchrooms", {
      hostUid: String(userId), hostName: "Synthetic Host", game: "cs2", title: "Expiry Settlement Review", status: "open",
      maxPlayers: 2, currentPlayers: 0, players: [], playerUids: [], pricing: { perPlayer: 15, currency: "PKR" },
      slotsA: [], slotsB: [], scheduledStartAt: Date.now() - 1000, createdAt: 1, updatedAt: 1,
    }));
    const intentId = await t.run((ctx) => ctx.db.insert("bookingIntents", {
      matchroomId, createdByUid: userId, side: "A", selectedSlots: [0], status: "confirmed", paymentStatus: "paid",
      heldStatus: "held", heldAmount: 0, createdAt: 1, updatedAt: 1,
    }));

    await expect(t.mutation(internal.matchrooms.checkExpiration, { matchroomId })).rejects.toThrow(/unsettled|settlement/i);
    expect(await t.run((ctx) => ctx.db.get(matchroomId))).toMatchObject({ status: "open" });
    expect(await t.run((ctx) => ctx.db.get(intentId))).toMatchObject({ status: "confirmed", heldStatus: "held" });
  });

  test("scheduled expiry retries a legacy expired room and releases its valid held intent", async () => {
    const { t, userId } = await fixture();
    const matchroomId = await t.run((ctx) => ctx.db.insert("matchrooms", {
      hostUid: String(userId), hostName: "Synthetic Host", game: "cs2", title: "Legacy Expired Room", status: "expired",
      maxPlayers: 2, currentPlayers: 0, players: [], playerUids: [], pricing: { perPlayer: 15, currency: "PKR" },
      slotsA: [], slotsB: [], createdAt: 1, updatedAt: 1,
    }));
    const intentId = await t.run((ctx) => ctx.db.insert("bookingIntents", {
      matchroomId, createdByUid: userId, side: "A", selectedSlots: [0], status: "expired", paymentStatus: "paid",
      heldStatus: "held", heldAmount: 15, heldReference: "legacy-expired-hold", createdAt: 1, updatedAt: 1,
    }));
    await t.mutation(internal.wallet.holdFunds, {
      userId, amount: 15, reference: "legacy-expired-hold", metadata: { source: "test_fixture" },
    });

    const result = await t.mutation(internal.matchrooms.checkExpiration, { matchroomId });

    expect(result).toMatchObject({ changed: false, retriedSettlement: true });
    expect(await t.run((ctx) => ctx.db.get(matchroomId))).toMatchObject({ status: "expired" });
    expect(await t.run((ctx) => ctx.db.get(intentId))).toMatchObject({ heldStatus: "released" });
    const balances = await t.run((ctx) => ctx.db.get(userId));
    expect(balances).toMatchObject({ walletBalance: 100, walletHeldBalance: 0 });
  });

  test("match start does not proceed when a booking hold cannot be captured", async () => {
    const { t, actor, userId } = await fixture();
    const { roomId, intentId } = await t.run(async (ctx) => {
      const otherId = await ctx.db.insert("users", {
        authId: "start-match-player", email: "start-match-player@example.test", fullName: "Second Player",
        username: "start_match_player", usernameLower: "start_match_player", accountType: "player", isOnline: false,
        kycVerificationStatus: "verified", walletBalance: 100, walletHeldBalance: 0, createdAt: 1, updatedAt: 1,
      });
      const roomId = await ctx.db.insert("matchrooms", {
        hostUid: String(userId), hostName: "Synthetic Host", game: "cs2", title: "Capture Gate Room", status: "open",
        maxPlayers: 2, currentPlayers: 2,
        players: [
          { uid: String(userId), username: "room_owner", joinedAt: 1 },
          { uid: String(otherId), username: "start_match_player", joinedAt: 1 },
        ],
        playerUids: [String(userId), String(otherId)], captainUidA: String(userId), pricing: { perPlayer: 15, currency: "PKR" },
        slotsA: [], slotsB: [], scheduledStartAt: Date.now() - 1000, createdAt: 1, updatedAt: 1,
      });
      const intentId = await ctx.db.insert("bookingIntents", {
        matchroomId: roomId, createdByUid: otherId, side: "A", selectedSlots: [0], status: "confirmed", paymentStatus: "paid",
        heldStatus: "held", heldAmount: 0, heldReference: "invalid-capture-amount", createdAt: 1, updatedAt: 1,
      });
      return { roomId, intentId };
    });

    await expect(actor.mutation(api.matchrooms.startMatch, { matchroomId: roomId, hostUid: String(userId) }))
      .rejects.toThrow(/unsettled|capture/i);
    await expect(actor.mutation(api.matchrooms.updateStatus, { matchroomId: roomId, status: "in-progress" }))
      .rejects.toThrow(/unsettled|capture/i);
    expect(await t.run((ctx) => ctx.db.get(roomId))).toMatchObject({ status: "open" });
    expect(await t.run((ctx) => ctx.db.get(intentId))).toMatchObject({ heldStatus: "held" });
  });

  test("result completion does not proceed while a Team Challenge hold remains uncaptured", async () => {
    const { t, actor, userId } = await fixture();
    const { roomId, challengeId } = await t.run(async (ctx) => {
      const otherId = await ctx.db.insert("users", {
        authId: "completion-challenge-player", email: "completion-challenge-player@example.test", fullName: "Second Captain",
        username: "completion_challenge_player", usernameLower: "completion_challenge_player", accountType: "player", isOnline: false,
        kycVerificationStatus: "verified", walletBalance: 100, walletHeldBalance: 0, createdAt: 1, updatedAt: 1,
      });
      const roomId = await ctx.db.insert("matchrooms", {
        hostUid: String(userId), hostName: "Synthetic Host", game: "cs2", title: "Challenge Capture Gate", status: "in-progress",
        maxPlayers: 2, currentPlayers: 2,
        players: [
          { uid: String(userId), username: "room_owner", joinedAt: 1 },
          { uid: String(otherId), username: "completion_challenge_player", joinedAt: 1 },
        ],
        playerUids: [String(userId), String(otherId)], pricing: { perPlayer: 0, currency: "PKR" },
        slotsA: [], slotsB: [], startedWithFullRoster: true, captainUidA: String(userId), captainUidB: String(otherId),
        startTime: Date.now() - 2 * 60 * 1000, durationMinutes: 1, createdAt: 1, updatedAt: 1,
      });
      const makeTeam = (captainUid: typeof userId, name: string) => ({
        captainUid, name, nameLower: name.toLowerCase(), game: "cs2", memberUids: [String(captainUid)], memberCount: 1,
        maxMembers: 1, createdAt: 1, updatedAt: 1,
      });
      const teamAId = await ctx.db.insert("teams", makeTeam(userId, "Completion A"));
      const teamBId = await ctx.db.insert("teams", makeTeam(otherId, "Completion B"));
      const challengeId = await ctx.db.insert("teamChallenges", {
        challengerTeamId: teamAId, opponentTeamId: teamBId, game: "cs2", status: "accepted", captainAUid: userId,
        captainBUid: otherId, teamAPaymentState: "held", teamAAmountDue: 15, matchroomId: roomId, createdAt: 1, updatedAt: 1,
      });
      return { roomId, challengeId };
    });

    await expect(actor.mutation(api.matchrooms.updateStatus, { matchroomId: roomId, status: "completed" }))
      .rejects.toThrow(/uncaptured|financial review/i);
    expect(await t.run((ctx) => ctx.db.get(roomId))).toMatchObject({ status: "in-progress" });
    expect(await t.run((ctx) => ctx.db.get(challengeId))).toMatchObject({ teamAPaymentState: "held" });
  });

  test("same create key cannot change team mode", async () => {
    const { actor, args, state } = await fixture();
    await actor.mutation(api.matchrooms.create, args);
    const before = await state();
    await expect(actor.mutation(api.matchrooms.create, { ...args, teamMode: "team" })).rejects.toThrow(/identity/i);
    expect(await state()).toEqual(before);
  });

  test("failed funded creation rolls back room writes without altering earlier credit/spend", async () => {
    const { t, userId, args, state } = await fixture();
    const paymentId = await t.run((ctx) => ctx.db.insert("paymentTransactions", {
      provider: "easypaisa", kind: "wallet_topup", status: "pending", userId, amount: 15, currency: "PKR", orderRefNum: "synthetic-spent-order",
      checkoutToken: "synthetic-spent-token", appReturnUrl: "matchhai://wallet", providerPayload: { checkoutContext: { matchroomCreateArgs: args } }, createdAt: 1, updatedAt: 1,
    }));
    await t.mutation(internal.wallet.addFunds, { userId, amount: 15, reference: "easypaisa:synthetic-spent-order", metadata: {
      provider: "easypaisa", transactionId: String(paymentId), orderRefNum: "synthetic-spent-order", source: "wallet_topup",
    } });
    await t.mutation(internal.wallet.deductFundsInternal, { userId, amount: 115, reference: "synthetic-prior-spend" });
    const before = await state();
    await expect(t.mutation(internal.matchrooms.finalizePaidCreateFromProvider, { userId, amount: 15, orderRefNum: "synthetic-spent-order", matchroomCreateArgs: args })).rejects.toThrow(/insufficient/i);
    expect(await state()).toEqual(before);
    expect(before.rooms).toHaveLength(0);
  });

  test.each([
    { paymentAmount: 0 }, { paymentAmount: 1 }, { paymentAmount: 15.01 }, { paymentAmount: NaN }, { paymentAmount: Infinity },
    { paymentReservedSlots: 0 }, { paymentReservedSlots: -1 }, { paymentReservedSlots: 1.5 }, { paymentReservedSlots: 3 },
    { paymentStatus: "unpaid" }, { paymentCurrency: "USD" }, { pricing: { perPlayer: NaN, currency: "PKR" } },
  ])("public create rejects inconsistent monetary inputs %j without effects", async (change) => {
    const { actor, args, state } = await fixture();
    const before = await state();
    await expect(actor.mutation(api.matchrooms.create, { ...args, ...change })).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test.each([
    { pricing: { perPlayer: 0, currency: "PKR" }, paymentAmount: 0, paymentReservedSlots: 1, remaining: 100 },
    { pricing: { perPlayer: 12.5, currency: "PKR" }, paymentAmount: 13, paymentReservedSlots: 1, remaining: 87 },
    { pricing: { perPlayer: 15, currency: "PKR" }, paymentAmount: 30, paymentReservedSlots: 2, remaining: 70 },
  ])("preserves existing free, rounded and captain-covered totals %j", async ({ remaining, ...change }) => {
    const { actor, args, state } = await fixture();
    await actor.mutation(api.matchrooms.create, { ...args, ...change });
    const result = await state();
    expect(result.user?.walletBalance).toBe(remaining);
    expect(result.rooms).toHaveLength(1);
  });

  test("legacy internal creation requires stored funding evidence", async () => {
    const { t, args, userId, state } = await fixture();
    const before = await state();
    await expect(t.mutation(internal.matchrooms.finalizePaidCreateFromProvider, {
      orderRefNum: "missing-order", userId, amount: 15, matchroomCreateArgs: args,
    })).rejects.toThrow();
    expect(await state()).toEqual(before);
  });

  test("stored checkout purpose wins over replacement caller context", async () => {
    const { t, args, userId, state } = await fixture();
    const paymentId = await t.run((ctx) => ctx.db.insert("paymentTransactions", {
      provider: "easypaisa", kind: "wallet_topup", status: "pending", userId, amount: 15, currency: "PKR", orderRefNum: "synthetic-room-order",
      checkoutToken: "synthetic-token", appReturnUrl: "matchhai://wallet", providerPayload: { checkoutContext: { matchroomCreateArgs: args } }, createdAt: 1, updatedAt: 1,
    }));
    await t.mutation(internal.wallet.addFunds, { userId, amount: 15, reference: "easypaisa:synthetic-room-order", metadata: {
      provider: "easypaisa", transactionId: String(paymentId), orderRefNum: "synthetic-room-order", source: "wallet_topup",
    } });
    await t.mutation(internal.matchrooms.finalizePaidCreateFromProvider, {
      orderRefNum: "synthetic-room-order", userId, amount: 15, matchroomCreateArgs: { ...args, title: "Caller replacement" },
    });
    expect((await state()).rooms[0].title).toBe("Synthetic Room");
  });

  test.each([
    { heldAmount: 15, heldReference: "missing-synthetic-hold" },
    { heldAmount: 0, heldReference: "synthetic-hold-reference" },
    { heldAmount: 15, heldReference: undefined },
  ])("cancelled-matchroom recovery reports an unsettled per-intent hold %j", async ({ heldAmount, heldReference }) => {
    const { t, userId } = await fixture();
    const matchroomId = await t.run((ctx) => ctx.db.insert("matchrooms", {
      hostUid: String(userId), hostName: "Synthetic Host", game: "cs2", title: "Settlement Review Room", status: "cancelled",
      maxPlayers: 2, currentPlayers: 0, players: [], playerUids: [], pricing: { perPlayer: 15, currency: "PKR" },
      slotsA: [], slotsB: [], createdAt: 1, updatedAt: 1,
    }));
    await t.run((ctx) => ctx.db.insert("bookingIntents", {
      matchroomId, createdByUid: userId, side: "A", selectedSlots: [0], status: "cancelled", paymentStatus: "paid",
      heldStatus: "held", heldAmount, heldReference, createdAt: 1, updatedAt: 1,
    }));

    const result = await t.mutation(internal.matchrooms.returnPaymentsForCancelledMatchroom, {
      matchroomId, reason: "booking_request_rejected",
    });

    expect(result.ok).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(await t.run((ctx) => ctx.db.query("bookingIntents").withIndex("by_matchroomId", (q) => q.eq("matchroomId", matchroomId)).first()))
      .toMatchObject({ heldStatus: "held" });
  });

  test("cancelled-matchroom recovery reports a Team Challenge side that could not be released", async () => {
    const { t, userId } = await fixture();
    const matchroomId = await t.run((ctx) => ctx.db.insert("matchrooms", {
      hostUid: String(userId), hostName: "Synthetic Host", game: "cs2", title: "Challenge Settlement Review", status: "cancelled",
      maxPlayers: 2, currentPlayers: 0, players: [], playerUids: [], pricing: { perPlayer: 15, currency: "PKR" },
      slotsA: [], slotsB: [], createdAt: 1, updatedAt: 1,
    }));
    const challengeId = await t.run(async (ctx) => {
      const otherId = await ctx.db.insert("users", {
        authId: "other-challenge-captain", email: "other-challenge-captain@example.test", fullName: "Other Captain",
        username: "other_challenge_captain", usernameLower: "other_challenge_captain", accountType: "player", isOnline: false,
        kycVerificationStatus: "verified", walletBalance: 100, walletHeldBalance: 0, createdAt: 1, updatedAt: 1,
      });
      const makeTeam = (captainUid: typeof userId, name: string) => ({
        captainUid, name, nameLower: name.toLowerCase(), game: "cs2", memberUids: [String(captainUid)], memberCount: 1,
        maxMembers: 1, createdAt: 1, updatedAt: 1,
      });
      const teamAId = await ctx.db.insert("teams", makeTeam(userId, "Settlement A"));
      const teamBId = await ctx.db.insert("teams", makeTeam(otherId, "Settlement B"));
      return await ctx.db.insert("teamChallenges", {
        challengerTeamId: teamAId, opponentTeamId: teamBId, game: "cs2", status: "accepted", captainAUid: userId,
        captainBUid: otherId, teamAPaymentState: "held", teamAAmountDue: 15, matchroomId, createdAt: 1, updatedAt: 1,
      });
    });

    const result = await t.mutation(internal.matchrooms.returnPaymentsForCancelledMatchroom, {
      matchroomId, reason: "booking_request_rejected",
    });

    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({ stage: "team_challenge_release", message: expect.stringContaining("remains held") }),
    ]));
    expect(await t.run((ctx) => ctx.db.get(challengeId))).toMatchObject({ teamAPaymentState: "held" });
  });

  test("public seat payment refuses external authority even on an existing confirmed intent", async () => {
    const { t, actor, userId } = await fixture();
    const roomId = await t.run((ctx) => ctx.db.insert("matchrooms", {
      hostUid: String(userId), hostName: "Synthetic Host", game: "cs2", title: "Synthetic Seat Room", status: "open",
      maxPlayers: 2, currentPlayers: 1, players: [], playerUids: [], pricing: { perPlayer: 15, currency: "PKR" }, slotsA: [], slotsB: [], createdAt: 1, updatedAt: 1,
    }));
    const intentId = await t.run((ctx) => ctx.db.insert("bookingIntents", {
      matchroomId: roomId, createdByUid: userId, side: "A", selectedSlots: [0], status: "confirmed", paymentStatus: "paid", createdAt: 1, updatedAt: 1,
    }));
    await expect(actor.mutation(api.matchrooms.payMatchroomSeatIntent, { intentId, userId, externalPaymentReference: "invented-source" })).rejects.toThrow();
    expect(await actor.mutation(api.matchrooms.payMatchroomSeatIntent, { intentId, userId })).toMatchObject({ alreadyConfirmed: true });
  });
});
