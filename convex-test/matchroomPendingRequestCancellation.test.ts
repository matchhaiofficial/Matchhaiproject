import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const playerId = await ctx.db.insert("users", {
      authId: "pending-request-player",
      email: "pending-request-player@example.test",
      fullName: "Synthetic Requester",
      username: "pending_request_player",
      usernameLower: "pending_request_player",
      accountType: "player",
      isOnline: false,
      walletBalance: 75,
      walletHeldBalance: 10,
      createdAt: 1,
      updatedAt: 1,
    });
    const otherPlayerId = await ctx.db.insert("users", {
      authId: "pending-request-other-player",
      email: "pending-request-other@example.test",
      fullName: "Other Requester",
      username: "pending_request_other",
      usernameLower: "pending_request_other",
      accountType: "player",
      isOnline: false,
      walletBalance: 40,
      walletHeldBalance: 0,
      createdAt: 1,
      updatedAt: 1,
    });
    const roomId = await ctx.db.insert("matchrooms", {
      hostUid: String(otherPlayerId),
      hostName: "pending_request_other",
      game: "cs2",
      title: "Synthetic pending request room",
      maxPlayers: 4,
      currentPlayers: 1,
      players: [{ uid: String(otherPlayerId), username: "pending_request_other", joinedAt: 1 }],
      playerUids: [String(otherPlayerId)],
      location: "Online",
      status: "open",
      pricing: { perPlayer: 15, currency: "PKR" },
      slotsA: [],
      slotsB: [],
      createdAt: 1,
      updatedAt: 1,
    });

    const insertRequestNotification = (fromUid: typeof playerId, type: string) => ctx.db.insert("notifications", {
      toUid: otherPlayerId,
      fromUid,
      fromUsername: fromUid === playerId ? "pending_request_player" : "pending_request_other",
      type,
      status: "pending",
      matchroomId: roomId,
      data: { matchroomId: String(roomId) },
      createdAt: 2,
      updatedAt: 2,
    });
    const ownRequestId = await insertRequestNotification(playerId, "match.join_request");
    const ownLegacyRequestId = await insertRequestNotification(playerId, "match_join_request");
    const otherRequestId = await insertRequestNotification(otherPlayerId, "match_join_request");
    const unrelatedId = await insertRequestNotification(playerId, "team.join_request");
    return { playerId, otherPlayerId, roomId, ownRequestId, ownLegacyRequestId, otherRequestId, unrelatedId };
  });
  return { t, ids, actor: t.withIdentity({ subject: "pending-request-player" }) };
}

test("self-cancellation expires only the caller's matchroom join requests without changing booking or money state", async () => {
  const f = await fixture();
  const cancel = () => f.actor.mutation(api.matchrooms.cancelUserPendingMatchroomRequests, {
    userUid: f.ids.playerId,
  });

  await expect(cancel()).resolves.toMatchObject({ ok: true, count: 2 });
  await expect(cancel()).resolves.toMatchObject({ ok: true, count: 0 });

  const after = await f.t.run(async (ctx) => ({
    player: await ctx.db.get(f.ids.playerId),
    otherPlayer: await ctx.db.get(f.ids.otherPlayerId),
    room: await ctx.db.get(f.ids.roomId),
    notifications: await Promise.all([
      ctx.db.get(f.ids.ownRequestId),
      ctx.db.get(f.ids.ownLegacyRequestId),
      ctx.db.get(f.ids.otherRequestId),
      ctx.db.get(f.ids.unrelatedId),
    ]),
    bookingIntents: await ctx.db.query("bookingIntents").collect(),
    walletTransactions: await ctx.db.query("walletTransactions").collect(),
  }));

  expect(after.player).toMatchObject({ walletBalance: 75, walletHeldBalance: 10 });
  expect(after.otherPlayer).toMatchObject({ walletBalance: 40, walletHeldBalance: 0 });
  expect(after.room).toMatchObject({ status: "open", currentPlayers: 1, playerUids: [String(f.ids.otherPlayerId)] });
  expect(after.notifications.map((notification) => notification?.status)).toEqual(["expired", "expired", "pending", "pending"]);
  expect(after.bookingIntents).toHaveLength(0);
  expect(after.walletTransactions).toHaveLength(0);
});

test("a player cannot cancel another user's pending matchroom requests", async () => {
  const f = await fixture();
  const before = await f.t.run((ctx) => ctx.db.get(f.ids.ownRequestId));
  const otherActor = f.t.withIdentity({ subject: "pending-request-other-player" });

  await expect(otherActor.mutation(api.matchrooms.cancelUserPendingMatchroomRequests, {
    userUid: f.ids.playerId,
  })).rejects.toThrow("Not authorized");

  await expect(f.t.run((ctx) => ctx.db.get(f.ids.ownRequestId))).resolves.toMatchObject({
    status: before?.status,
    updatedAt: before?.updatedAt,
  });
});
