import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

afterEach(() => vi.unstubAllEnvs());

async function fixture() {
  vi.stubEnv("MATCHHAI_ENV", "test");
  vi.stubEnv("SKIP_KYC_VERIFICATION", "0");
  const t = convexTest(schema, modules);
  const { userId, otherId, roomId, intentId } = await t.run(async (ctx) => {
    const user = (name: string) => ({ authId: name, email: `${name}@example.test`, fullName: "Synthetic Player", username: name, usernameLower: name,
      accountType: "player" as const, isOnline: false, playsCs2: true, kycVerificationStatus: "verified" as const, walletBalance: 100,
      skillScores: { cs2: { rating: 50, tier: "Gold", matchesPlayed: 0, wins: 0, losses: 0, lastUpdated: 1 } }, createdAt: 1, updatedAt: 1 });
    const userId = await ctx.db.insert("users", user("seat_payer"));
    const otherId = await ctx.db.insert("users", user("seat_other"));
    const roomId = await ctx.db.insert("matchrooms", { hostUid: String(otherId), hostName: "seat_other", game: "cs2", title: "Synthetic Seat", status: "open",
      maxPlayers: 4, currentPlayers: 1, players: [{ uid: String(otherId), username: "seat_other", joinedAt: 1 }], playerUids: [String(otherId)], captainUidA: String(otherId), pricing: { perPlayer: 15, currency: "PKR" },
      slotsA: [{ slotId: "A1", status: "open" }], slotsB: [{ slotId: "B1", status: "open" }],
      scheduledStartAt: Date.now() + 5 * 86400000, createdAt: 1, updatedAt: 1 });
    const intentId = await ctx.db.insert("bookingIntents", { matchroomId: roomId, createdByUid: userId, side: "A", selectedSlots: [0], selectedSlotIds: ["A1"],
      status: "approved_pending_payment", paymentStatus: "unpaid", pricing: { totalCost: 15, perPlayerCost: 15, currency: "PKR" }, createdAt: 1, updatedAt: 1 });
    return { userId, otherId, roomId, intentId };
  });
  const pay = () => t.withIdentity({ subject: "seat_payer" }).mutation(api.matchrooms.payMatchroomSeatIntent, { intentId });
  const request = () => t.withIdentity({ subject: "seat_payer" }).mutation(api.matchrooms.requestToJoinMatchroom,
    { matchroomId: roomId, fromUid: userId, fromUsername: "seat_payer" });
  const state = () => t.run(async (ctx) => ({ user: await ctx.db.get(userId), room: await ctx.db.get(roomId), intent: await ctx.db.get(intentId),
    intents: await ctx.db.query("bookingIntents").take(2000),
    ledger: await ctx.db.query("walletTransactions").take(20), notifications: await ctx.db.query("notifications").take(2000),
    scheduled: await ctx.db.system.query("_scheduled_functions").take(20) }));
  return { t, userId, otherId, roomId, intentId, pay, request, state };
}

describe("seat confirmation notification read boundary", () => {
  test.each([
    ["match_join_request", false], ["match_join_request", true], ["match.join_request", false], ["match.join_request", true],
  ] as const)("join request retry refuses excess %s legacy=%s before reusing an intent", async (type, legacy) => {
    const f = await fixture();
    await f.t.run(async (ctx) => {
      for (let i = 0; i < 513; i++) await ctx.db.insert("notifications", { toUid: f.otherId, matchroomId: f.roomId,
        ...(legacy ? {} : { fromUid: f.userId }), type, status: "pending", data: { requesterUid: String(f.userId) }, createdAt: 1, updatedAt: 1 });
    });
    const before = await f.state();
    await expect(f.request()).rejects.toThrow(/join.*notification.*review/i);
    expect(await f.state()).toEqual(before);
  });

  test("retry preserves the earliest pending notification across legacy and direct formats", async () => {
    const f = await fixture();
    const first = await f.t.run(async (ctx) => {
      const first = await ctx.db.insert("notifications", { toUid: f.otherId, matchroomId: f.roomId, type: "match.join_request",
        status: "pending", data: { requesterUid: String(f.userId) }, createdAt: 1, updatedAt: 1 });
      await ctx.db.insert("notifications", { toUid: f.otherId, fromUid: f.userId, matchroomId: f.roomId, type: "match_join_request",
        status: "pending", data: { requesterUid: String(f.userId) }, createdAt: 1, updatedAt: 1 });
      for (let i = 0; i < 600; i++) await ctx.db.insert("notifications", { toUid: f.otherId, fromUid: f.otherId, matchroomId: f.roomId,
        type: "match.join_request", status: "pending", data: { requesterUid: String(f.otherId) }, createdAt: 1, updatedAt: 1 });
      return first;
    });
    const before = await f.state();
    expect(await f.request()).toMatchObject({ ok: true, alreadyPending: true, notificationIds: [first], intentId: f.intentId });
    expect(await f.state()).toEqual(before);
  });

  test("latest eligible unpaid intent survives large terminal history and stable creation-time ties", async () => {
    const f = await fixture();
    const first = await f.t.run(async (ctx) => {
      await ctx.db.insert("notifications", { toUid: f.otherId, fromUid: f.userId, matchroomId: f.roomId, type: "match.join_request",
        status: "pending", data: { requesterUid: String(f.userId) }, createdAt: 1, updatedAt: 1 });
      const base = { matchroomId: f.roomId, createdByUid: f.userId, side: "A" as const, selectedSlots: [0], createdAt: 100, updatedAt: 1 };
      const first = await ctx.db.insert("bookingIntents", { ...base, status: "approved", paymentStatus: "unpaid" });
      await ctx.db.insert("bookingIntents", { ...base, status: "approved", paymentStatus: "unpaid" });
      await ctx.db.insert("bookingIntents", { ...base, status: "pending_approvals", paymentStatus: "unpaid" });
      for (let i = 0; i < 900; i++) await ctx.db.insert("bookingIntents", { ...base, createdAt: 200 + i,
        status: i % 3 === 0 ? "cancelled" : i % 3 === 1 ? "expired" : "confirmed", paymentStatus: i % 3 === 2 ? "paid" : "unpaid" });
      return first;
    });
    const before = await f.state();
    expect(await f.request()).toMatchObject({ ok: true, alreadyPending: true, intentId: first });
    expect(await f.state()).toEqual(before);
  });

  test.each(["pending_approvals", "approved", "approved_pending_payment", "confirmed", "rejected"] as const)("retry preserves existing unpaid %s selection without reinterpreting eligibility", async (status) => {
    const f = await fixture();
    const expected = await f.t.run(async (ctx) => {
      await ctx.db.insert("notifications", { toUid: f.otherId, fromUid: f.userId, matchroomId: f.roomId, type: "match.join_request",
        status: "pending", data: { requesterUid: String(f.userId) }, createdAt: 1, updatedAt: 1 });
      const base = { matchroomId: f.roomId, side: "A" as const, selectedSlots: [0], status, paymentStatus: "unpaid" as const, updatedAt: 1 };
      const expected = await ctx.db.insert("bookingIntents", { ...base, createdByUid: f.userId, createdAt: 100 });
      await ctx.db.insert("bookingIntents", { ...base, createdByUid: f.otherId, createdAt: 1000 });
      await ctx.db.insert("bookingIntents", { ...base, createdByUid: f.userId, paymentStatus: "paid", createdAt: 2000 });
      return expected;
    });
    const before = await f.state();
    expect(await f.request()).toMatchObject({ ok: true, alreadyPending: true, intentId: expected });
    expect(await f.state()).toEqual(before);
  });

  test.each([NaN, Infinity, -Infinity])("nonfinite retry timestamp %s requires review without a new intent", async (createdAt) => {
    const f = await fixture();
    await f.t.run(async (ctx) => {
      await ctx.db.insert("notifications", { toUid: f.otherId, fromUid: f.userId, matchroomId: f.roomId, type: "match.join_request",
        status: "pending", data: { requesterUid: String(f.userId) }, createdAt: 1, updatedAt: 1 });
      await ctx.db.insert("bookingIntents", { matchroomId: f.roomId, createdByUid: f.userId, side: "A", selectedSlots: [0],
        status: "approved", paymentStatus: "unpaid", createdAt, updatedAt: 1 });
    });
    const before = await f.state();
    await expect(f.request()).rejects.toThrow(/intent history requires review/i);
    expect(await f.state()).toEqual(before);
  });

  test.each([true, false])("a captain cannot submit another captain's required decision accept=%s", async (accept) => {
    const f = await fixture();
    const target = await f.t.run(async (ctx) => {
      const owner = await ctx.db.get(f.otherId);
      if (!owner) throw new Error("Missing fixture captain");
      const { _id, _creationTime, ...fields } = owner;
      const captainB = await ctx.db.insert("users", { ...fields, authId: "captain_b", email: "captain_b@example.test", username: "captain_b", usernameLower: "captain_b" });
      const room = await ctx.db.get(f.roomId);
      await ctx.db.patch(f.roomId, { captainUidA: String(f.otherId), captainUidB: String(captainB),
        players: [...(room?.players || []), { uid: String(captainB), username: "captain_b", joinedAt: 1 }],
        playerUids: [...(room?.playerUids || []), String(captainB)], currentPlayers: 2 });
      const data = { requesterUid: String(f.userId), approvalRequired: true, requiredCaptainUids: [String(f.otherId), String(captainB)] };
      await ctx.db.insert("notifications", { toUid: f.otherId, fromUid: f.userId, matchroomId: f.roomId, type: "match.join_request", status: "accepted", data, createdAt: 1, updatedAt: 1 });
      return await ctx.db.insert("notifications", { toUid: captainB, fromUid: f.userId, matchroomId: f.roomId, type: "match.join_request", status: "pending", data, createdAt: 1, updatedAt: 1 });
    });
    const before = await f.state();
    await expect(f.t.withIdentity({ subject: "seat_other" }).mutation(api.matchrooms.respondToMatchroomJoinRequest,
      { notificationId: target, hostUid: String(f.otherId), accept })).rejects.toThrow(/own.*approval|approval.*recipient/i);
    expect(await f.state()).toEqual(before);
  });

  test("two captains approving their own notifications satisfy the unchanged approval requirement", async () => {
    const f = await fixture();
    const { captainB, first, second } = await f.t.run(async (ctx) => {
      const owner = await ctx.db.get(f.otherId);
      if (!owner) throw new Error("Missing fixture captain");
      const { _id, _creationTime, ...fields } = owner;
      const captainB = await ctx.db.insert("users", { ...fields, authId: "captain_b", email: "captain_b@example.test", username: "captain_b", usernameLower: "captain_b" });
      const room = await ctx.db.get(f.roomId);
      await ctx.db.patch(f.roomId, { captainUidA: String(f.otherId), captainUidB: String(captainB),
        players: [...(room?.players || []), { uid: String(captainB), username: "captain_b", joinedAt: 1 }],
        playerUids: [...(room?.playerUids || []), String(captainB)], currentPlayers: 2 });
      const data = { requesterUid: String(f.userId), approvalRequired: true, requiredCaptainUids: [String(f.otherId), String(captainB)] };
      const base = { fromUid: f.userId, matchroomId: f.roomId, type: "match.join_request", status: "pending" as const, data, createdAt: 1, updatedAt: 1 };
      return { captainB, first: await ctx.db.insert("notifications", { ...base, toUid: f.otherId }), second: await ctx.db.insert("notifications", { ...base, toUid: captainB }) };
    });
    expect(await f.t.withIdentity({ subject: "seat_other" }).mutation(api.matchrooms.respondToMatchroomJoinRequest,
      { notificationId: first, hostUid: String(f.otherId), accept: true })).toMatchObject({ ok: true, message: "Approval recorded. Waiting for the remaining captain approvals." });
    expect((await f.state()).notifications.find((n) => n._id === second)?.status).toBe("pending");
    expect(await f.t.withIdentity({ subject: "captain_b" }).mutation(api.matchrooms.respondToMatchroomJoinRequest,
      { notificationId: second, hostUid: String(captainB), accept: true })).toMatchObject({ ok: true, message: "All captains approved. The player must now pay to confirm the slot." });
    expect((await f.state()).ledger).toHaveLength(0);
  });

  test("large unrelated history and terminal requests do not block payer cleanup or change other owners", async () => {
    const f = await fixture();
    const ids = await f.t.run(async (ctx) => {
      for (let i = 0; i < 600; i++) {
        await ctx.db.insert("notifications", { toUid: f.otherId, fromUid: f.otherId, matchroomId: f.roomId, type: "match.join_request",
          status: "pending", data: { requesterUid: String(f.otherId) }, createdAt: 1, updatedAt: 1 });
        await ctx.db.insert("notifications", { toUid: f.otherId, fromUid: f.userId, matchroomId: f.roomId, type: "match.join_request",
          status: "accepted", data: { requesterUid: String(f.userId) }, createdAt: 1, updatedAt: 1 });
      }
      const direct = await ctx.db.insert("notifications", { toUid: f.otherId, fromUid: f.userId, matchroomId: f.roomId,
        type: "match.join_request", status: "pending", data: { requesterUid: String(f.otherId) }, createdAt: 1, updatedAt: 1 });
      const legacy = await ctx.db.insert("notifications", { toUid: f.otherId, matchroomId: f.roomId,
        type: "match_join_request", status: "pending", data: { requesterUid: String(f.userId) }, createdAt: 1, updatedAt: 1 });
      const conflicting = await ctx.db.insert("notifications", { toUid: f.otherId, fromUid: f.otherId, matchroomId: f.roomId,
        type: "match_join_request", status: "pending", data: { requesterUid: String(f.userId) }, createdAt: 1, updatedAt: 1 });
      const otherType = await ctx.db.insert("notifications", { toUid: f.otherId, fromUid: f.userId, matchroomId: f.roomId,
        type: "unrelated", status: "pending", createdAt: 1, updatedAt: 1 });
      return { direct, legacy, conflicting, otherType };
    });
    const before = await f.state();
    await f.pay();
    const after = await f.state();
    expect(after.user).toMatchObject({ walletBalance: 85, walletHeldBalance: 15 });
    for (const id of [ids.direct, ids.legacy]) expect(after.notifications.find((n) => n._id === id)?.status).toBe("accepted");
    for (const n of before.notifications.filter((n) => n._id !== ids.direct && n._id !== ids.legacy))
      expect(after.notifications.find((row) => row._id === n._id)).toEqual(n);
  });

  test.each([512, 513])("mixed legacy/direct/types share a single %s-item resource budget", async (count) => {
    const f = await fixture();
    await f.t.run(async (ctx) => {
      for (let i = 0; i < count; i++) await ctx.db.insert("notifications", { toUid: f.otherId, matchroomId: f.roomId,
        ...(i % 2 ? {} : { fromUid: f.userId }), type: i % 4 < 2 ? "match_join_request" : "match.join_request",
        status: "pending", data: { requesterUid: String(f.userId) }, createdAt: 1, updatedAt: 1 });
    });
    const before = await f.state();
    if (count > 512) {
      await expect(f.pay()).rejects.toThrow(/join.*notification.*review/i);
      expect(await f.state()).toEqual(before);
    } else {
      await f.pay();
      const after = await f.state();
      expect(after.notifications.filter((n) => n.type === "match_join_request" || n.type === "match.join_request").every((n) => n.status === "accepted")).toBe(true);
      expect(after.ledger.filter((row) => row.type === "hold")).toHaveLength(1);
    }
  });

  test("captain approval retains an already accepted legacy co-captain record", async () => {
    const f = await fixture();
    const target = await f.t.run(async (ctx) => {
      const captainB = await ctx.db.insert("users", { authId: "captain_b", email: "captain_b@example.test", fullName: "Captain B", username: "captain_b", usernameLower: "captain_b", accountType: "player",
        isOnline: false, kycVerificationStatus: "verified", createdAt: 1, updatedAt: 1 });
      const room = await ctx.db.get(f.roomId);
      await ctx.db.patch(f.roomId, { captainUidA: String(f.otherId), captainUidB: String(captainB),
        players: [...(room?.players || []), { uid: String(captainB), username: "captain_b", joinedAt: 1 }],
        playerUids: [...(room?.playerUids || []), String(captainB)], currentPlayers: 2 });
      await ctx.db.insert("notifications", { toUid: captainB, matchroomId: f.roomId, type: "match_join_request", status: "accepted",
        data: { requesterUid: String(f.userId), approvalRequired: true }, createdAt: 1, updatedAt: 1 });
      return await ctx.db.insert("notifications", { toUid: f.otherId, fromUid: f.userId, matchroomId: f.roomId, type: "match.join_request", status: "pending",
        data: { requesterUid: String(f.userId), approvalRequired: true, requiredCaptainUids: [String(f.otherId), String(captainB)] }, createdAt: 1, updatedAt: 1 });
    });
    expect(await f.t.withIdentity({ subject: "seat_other" }).mutation(api.matchrooms.respondToMatchroomJoinRequest,
      { notificationId: target, hostUid: String(f.otherId), accept: true })).toMatchObject({ ok: true, message: "All captains approved. The player must now pay to confirm the slot." });
    const after = await f.state();
    expect(after.ledger).toHaveLength(0);
    expect(after.notifications.find((n) => n._id === target)?.status).toBe("accepted");
  });

  test.each([
    ["match_join_request", false], ["match_join_request", true], ["match.join_request", false], ["match.join_request", true],
  ] as const)("excess payer join history %s legacy=%s rolls back all financial writes", async (type, legacy) => {
    const f = await fixture();
    await f.t.run(async (ctx) => {
      for (let i = 0; i < 513; i++) await ctx.db.insert("notifications", { toUid: f.otherId, matchroomId: f.roomId,
        ...(legacy ? {} : { fromUid: f.userId }), type, status: "pending", data: { requesterUid: String(f.userId) }, createdAt: 1, updatedAt: 1 });
    });
    const before = await f.state();
    await expect(f.pay()).rejects.toThrow(/join.*notification.*review/i);
    expect(await f.state()).toEqual(before);
  });

  test.each([
    ["match_join_request", false], ["match_join_request", true], ["match.join_request", false], ["match.join_request", true],
  ] as const)("captain response refuses excess related %s legacy=%s before changing approvals", async (type, legacy) => {
    const f = await fixture();
    const ids = await f.t.run(async (ctx) => {
      const ids = [];
      for (let i = 0; i < 513; i++) ids.push(await ctx.db.insert("notifications", { toUid: f.otherId, matchroomId: f.roomId,
        ...(legacy ? {} : { fromUid: f.userId }), type, status: "pending", data: { requesterUid: String(f.userId), approvalRequired: true }, createdAt: 1, updatedAt: 1 }));
      return ids;
    });
    const before = await f.state();
    await expect(f.t.withIdentity({ subject: "seat_other" }).mutation(api.matchrooms.respondToMatchroomJoinRequest,
      { notificationId: ids[0], hostUid: String(f.otherId), accept: false })).rejects.toThrow(/join.*notification.*review/i);
    expect(await f.state()).toEqual(before);
  });

  test.each(["match_seat_invitation", "match.payment_required"])("excess matching %s history is explicit review and rolls back the hold", async (type) => {
    const { t, userId, intentId, pay, state } = await fixture();
    await t.run(async (ctx) => {
      for (let i = 0; i < 513; i++) await ctx.db.insert("notifications", { toUid: userId, type, status: "pending", data: { intentId: String(intentId) }, createdAt: 1, updatedAt: 1 });
    });
    const before = await state();
    await expect(pay()).rejects.toThrow(/notification.*review|review.*notification/i);
    expect(await state()).toEqual(before);
  });

  test("only payer pending payment notifications for this intent are accepted", async () => {
    const { t, userId, otherId, intentId, pay, state } = await fixture();
    const ids = await t.run(async (ctx) => {
      const base = { toUid: userId, type: "match.payment_required", status: "pending" as const, data: { intentId: String(intentId) }, createdAt: 1, updatedAt: 1 };
      const targetA = await ctx.db.insert("notifications", base);
      const targetB = await ctx.db.insert("notifications", { ...base, type: "match_seat_invitation" });
      const foreign = await ctx.db.insert("notifications", { ...base, toUid: otherId });
      const unrelated = await ctx.db.insert("notifications", { ...base, data: { intentId: "unrelated-intent" } });
      const terminal = await ctx.db.insert("notifications", { ...base, status: "expired" });
      const otherType = await ctx.db.insert("notifications", { ...base, type: "unrelated-type" });
      return { targetA, targetB, foreign, unrelated, terminal, otherType };
    });
    const before = await state();
    await pay();
    const first = await state();
    expect(first.user).toMatchObject({ walletBalance: 85, walletHeldBalance: 15 });
    for (const id of [ids.targetA, ids.targetB]) expect(first.notifications.find((row) => row._id === id)?.status).toBe("accepted");
    for (const id of [ids.foreign, ids.unrelated, ids.terminal, ids.otherType]) {
      expect(first.notifications.find((row) => row._id === id)).toEqual(before.notifications.find((row) => row._id === id));
    }
    await pay();
    expect(await state()).toEqual(first);
  });

  test("large unrelated payer history does not trigger matching-history review", async () => {
    const { t, userId, pay, state } = await fixture();
    await t.run(async (ctx) => {
      for (let i = 0; i < 600; i++) await ctx.db.insert("notifications", { toUid: userId, type: "match.payment_required", status: "pending", data: { intentId: `unrelated-${i}` }, createdAt: 1, updatedAt: 1 });
    });
    await pay();
    const after = await state();
    expect(after.user).toMatchObject({ walletBalance: 85, walletHeldBalance: 15 });
    expect(after.notifications.filter((row) => row.data?.intentId?.startsWith("unrelated-")).every((row) => row.status === "pending")).toBe(true);
  });

  test("the complete supported matching batch is accepted", async () => {
    const { t, userId, intentId, pay, state } = await fixture();
    await t.run(async (ctx) => {
      for (let i = 0; i < 512; i++) await ctx.db.insert("notifications", { toUid: userId, type: "match.payment_required", status: "pending", data: { intentId: String(intentId) }, createdAt: 1, updatedAt: 1 });
    });
    await pay();
    const after = await state();
    const paymentNotifications = after.notifications.filter((row) => row.type === "match.payment_required");
    expect(paymentNotifications).toHaveLength(512);
    expect(paymentNotifications.every((row) => row.status === "accepted")).toBe(true);
    expect(after.ledger.filter((row) => row.type === "hold")).toHaveLength(1);
  });

  test("overflow in the second type rolls back the first type and financial schedules", async () => {
    const { t, userId, intentId, pay, state } = await fixture();
    await t.run(async (ctx) => {
      await ctx.db.insert("notifications", { toUid: userId, type: "match_seat_invitation", status: "pending", data: { intentId: String(intentId) }, createdAt: 1, updatedAt: 1 });
      for (let i = 0; i < 513; i++) await ctx.db.insert("notifications", { toUid: userId, type: "match.payment_required", status: "pending", data: { intentId: String(intentId) }, createdAt: 1, updatedAt: 1 });
    });
    const before = await state();
    await expect(pay()).rejects.toThrow(/notification.*review/i);
    expect(await state()).toEqual(before);
  });
});
