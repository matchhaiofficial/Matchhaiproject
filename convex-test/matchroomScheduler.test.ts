import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

describe("matchroom scheduled lifecycle", () => {
  afterEach(() => vi.useRealTimers());

  test("a due room advances once and leaves only a future completion job", async () => {
    vi.useFakeTimers();
    const now = Date.parse("2026-09-11T12:00:00.000Z");
    vi.setSystemTime(now);
    const t = convexTest(schema, modules);

    const roomId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("matchrooms", {
        hostUid: "player-a",
        hostName: "Player A",
        game: "cs2",
        title: "Scheduler safety test",
        status: "locked",
        maxPlayers: 2,
        currentPlayers: 2,
        players: [
          { uid: "player-a", username: "Player A", joinedAt: now - 1_000 },
          { uid: "player-b", username: "Player B", joinedAt: now - 1_000 },
        ],
        playerUids: ["player-a", "player-b"],
        locationMode: "zone",
        zoneAdminApproved: true,
        venueConfirmedAt: now - 1_000,
        scheduledStartAt: now,
        durationMinutes: 60,
        pricing: { perPlayer: 0, currency: "PKR" },
        slotsA: [{ slotId: "a1", uid: "player-a", status: "confirmed" }],
        slotsB: [{ slotId: "b1", uid: "player-b", status: "confirmed" }],
        captainUidA: "player-a",
        captainUidB: "player-b",
        lifecycleDueAt: now,
        lifecycleScheduledAt: now,
        lifecycleScheduledFnId: "pending",
        createdAt: now - 10_000,
        updatedAt: now - 1_000,
      });
      const scheduledId = await ctx.scheduler.runAt(
        now + 1_000,
        internal.matchrooms.processScheduledLifecycle,
        { matchroomId: id, expectedDueAt: now },
      );
      await ctx.db.patch(id, { lifecycleScheduledFnId: String(scheduledId) });
      return id;
    });

    await vi.advanceTimersByTimeAsync(1_001);
    await t.finishInProgressScheduledFunctions();

    const result = await t.run(async (ctx) => {
      const room = await ctx.db.get(roomId as Id<"matchrooms">);
      const jobs = await ctx.db.system.query("_scheduled_functions").collect();
      return { room, jobs };
    });

    expect(result.room?.status).toBe("in-progress");
    expect(result.room?.lifecycleDueAt).toBe(now + 60 * 60 * 1_000);
    const pending = result.jobs.filter((job) => job.state.kind === "pending");
    expect(pending).toHaveLength(1);
    expect(pending[0].scheduledTime).toBe(now + 60 * 60 * 1_000);
  });

  test("an unconfirmed selected-venue room expires at the final 24-hour lock", async () => {
    vi.useFakeTimers();
    const now = Date.parse("2026-09-11T12:00:00.000Z");
    vi.setSystemTime(now);
    const t = convexTest(schema, modules);
    const ids = await t.run(async (ctx) => {
      const requestUserId = await ctx.db.insert("users", {
        authId: "scheduler-selected-player", email: "scheduler-selected-player@example.test",
        fullName: "Scheduler Player", username: "scheduler_selected_player", usernameLower: "scheduler_selected_player",
        accountType: "player", isOnline: false, kycVerificationStatus: "verified",
        walletBalance: 0, createdAt: now, updatedAt: now,
      });
      const zoneId = await ctx.db.insert("zones", {
        ownerUid: requestUserId, name: "Selected Venue", status: "active", games: ["cs2"],
        branches: [],
        createdAt: now, updatedAt: now,
      });
      const roomId = await ctx.db.insert("matchrooms", {
        hostUid: "player-a", hostName: "Player A", game: "cs2", title: "Pending Selected Venue",
        status: "open", maxPlayers: 2, currentPlayers: 2,
        players: [
          { uid: "player-a", username: "Player A", joinedAt: now - 2_000 },
          { uid: "player-b", username: "Player B", joinedAt: now - 1_000 },
        ],
        playerUids: ["player-a", "player-b"], locationMode: "zone", zoneId: String(zoneId),
        zoneAdminApproved: false, scheduledStartAt: now + 24 * 60 * 60 * 1_000 + 1_000,
        lockAt: now + 1_000, durationMinutes: 60, pricing: { perPlayer: 0, currency: "PKR" },
        slotsA: [{ slotId: "a1", uid: "player-a", status: "confirmed" }],
        slotsB: [{ slotId: "b1", uid: "player-b", status: "confirmed" }],
        lifecycleDueAt: now + 1_000, createdAt: now - 10_000, updatedAt: now,
        lifecycleScheduledAt: now + 1_000,
      });
      const requestId = await ctx.db.insert("bookingRequests", {
        userId: requestUserId, gameKey: "cs2", zoneId, title: "Pending Selected Venue",
        status: "open", requestKind: "direct_zone", locationMode: "zone", playerCount: 2,
        matchroomId: roomId, lifecycleStatus: "zone_admin_pending", createdAt: now, updatedAt: now,
      });
      return { roomId, requestId };
    });

    await vi.advanceTimersByTimeAsync(1_001);
    await t.mutation(internal.matchrooms.processScheduledLifecycle, {
      matchroomId: ids.roomId,
      expectedDueAt: now + 1_000,
    });
    const after = await t.run(async (ctx) => ({
      room: await ctx.db.get(ids.roomId),
      request: await ctx.db.get(ids.requestId),
    }));
    expect(after.room).toMatchObject({ status: "expired", cancelReason: "selected_venue_acceptance_deadline" });
    expect(after.request).toMatchObject({ status: "cancelled", closedReason: "selected_venue_acceptance_deadline" });
  });
});
