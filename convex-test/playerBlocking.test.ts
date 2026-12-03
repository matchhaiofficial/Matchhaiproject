import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

function player(authId: string, username: string) {
  return {
    authId,
    email: `${username}@example.test`,
    fullName: username,
    username,
    usernameLower: username.toLowerCase(),
    accountType: "player" as const,
    role: "player",
    isOnline: false,
    isVerified: true,
    kycVerificationStatus: "verified" as const,
    walletBalance: 1000,
    playsCs2: true,
    skillScores: { cs2: { rating: 50, tier: "Casual", matchesPlayed: 0, wins: 0, losses: 0, lastUpdated: 1 } },
    accountStatus: "active" as const,
    createdAt: 1,
    updatedAt: 1,
  };
}

function discoverPlayersArgs(viewerUserId: string, searchQuery = "") {
  return {
    viewerUserId: viewerUserId as any,
    selectedGame: "all",
    searchQuery,
    selectedRole: "Any",
    selectedSkill: "Any",
    selectedAvailability: "Any",
    selectedArea: "Any",
    selectedPlatform: "Any",
    selectedCompetitiveIntent: "Any",
    limit: 100,
  };
}

describe("PRIV-001 player blocking behavior", () => {
  test.each([
    ["sender blocked recipient", "dm-sender-auth", "dm-recipient-auth"],
    ["recipient blocked sender", "dm-recipient-auth", "dm-sender-auth"],
  ])("a later block prevents sending in an existing DM (%s)", async (_label, blockerAuth, blockedAuth) => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const senderId = await ctx.db.insert("users", player("dm-sender-auth", "dm-sender"));
      const recipientId = await ctx.db.insert("users", player("dm-recipient-auth", "dm-recipient"));
      const chatroomId = await ctx.db.insert("chatrooms", {
        type: "dm",
        dmPairKey: [String(senderId), String(recipientId)].sort().join("_"),
        participantUids: [String(senderId), String(recipientId)],
        lastMessage: { text: "Before block", senderUid: String(recipientId), senderName: "dm-recipient", createdAt: 1 },
        lastReadBy: { [String(senderId)]: 1 },
        createdAt: 1,
        updatedAt: 1,
      });
      await ctx.db.insert("chatroomMembers", {
        chatroomId,
        userId: String(senderId),
        joinedAt: 1,
        lastReadAt: 1,
        unreadCount: 2,
        updatedAt: 1,
      });
      const blockerId = blockerAuth === "dm-sender-auth" ? senderId : recipientId;
      const blockedId = blockedAuth === "dm-sender-auth" ? senderId : recipientId;
      await ctx.db.insert("userBlocks", { userId: blockerId, blockedUserId: blockedId, createdAt: 2, source: "user_action" });
      return { senderId, recipientId, chatroomId };
    });

    await expect(t.withIdentity({ subject: "dm-sender-auth" }).mutation(api.friendChat.sendMessage, {
      chatroomId: fixture.chatroomId,
      content: "Must not be delivered",
    })).rejects.toThrow("This conversation is no longer available.");
    const sender = t.withIdentity({ subject: "dm-sender-auth" });
    await expect(sender.query(api.friendChat.getDMAccess, { friendId: fixture.recipientId })).resolves.toMatchObject({ status: "blocked" });
    await expect(sender.query(api.friendChat.getChatroom, { chatroomId: fixture.chatroomId })).resolves.toBeNull();
    await expect(sender.query(api.friendChat.listMessages, { chatroomId: fixture.chatroomId })).resolves.toEqual([]);
    await expect(sender.query(api.friendChat.listForUser, {})).resolves.toEqual([]);
    await expect(sender.query(api.friendChat.getUnreadCounts, {})).resolves.toEqual({});
    await sender.mutation(api.friendChat.markRead, { chatroomId: fixture.chatroomId });

    const after = await t.run(async (ctx) => ({
      chatroom: await ctx.db.get(fixture.chatroomId),
      membership: await ctx.db.query("chatroomMembers").withIndex("by_chatroomId_and_userId", (q) => q.eq("chatroomId", fixture.chatroomId).eq("userId", String(fixture.senderId))).unique(),
      messages: await ctx.db.query("chatMessages").withIndex("by_chatroomId", (q) => q.eq("chatroomId", fixture.chatroomId)).take(10),
      sender: await ctx.db.get(fixture.senderId),
    }));
    expect(after.chatroom?.lastMessage?.text).toBe("Before block");
    expect(after.chatroom?.lastReadBy).toEqual({ [String(fixture.senderId)]: 1 });
    expect(after.chatroom?.updatedAt).toBe(1);
    expect(after.membership?.lastReadAt).toBe(1);
    expect(after.membership?.unreadCount).toBe(2);
    expect(after.messages).toHaveLength(0);
    expect(after.sender?.isOnline).toBe(false);
    expect(after.sender?.lastActiveAt).toBeUndefined();
  }, 30000);

  test("an existing DM block stops uploads, reactions, and edits but preserves the message", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const senderId = await ctx.db.insert("users", player("dm-mutation-sender", "mutation-sender"));
      const recipientId = await ctx.db.insert("users", player("dm-mutation-recipient", "mutation-recipient"));
      const chatroomId = await ctx.db.insert("chatrooms", {
        type: "dm",
        participantUids: [String(senderId), String(recipientId)],
        createdAt: 1,
      });
      const messageId = await ctx.db.insert("chatMessages", {
        chatroomId,
        senderUid: senderId,
        senderUsername: "mutation-sender",
        content: "Original message",
        createdAt: Date.now(),
      });
      await ctx.db.insert("userBlocks", { userId: senderId, blockedUserId: recipientId, createdAt: 2, source: "user_action" });
      return { chatroomId, messageId };
    });

    const sender = t.withIdentity({ subject: "dm-mutation-sender" });
    await expect(sender.mutation(api.friendChat.generateUploadUrl, { chatroomId: fixture.chatroomId })).rejects.toThrow("This conversation is no longer available.");
    await expect(sender.mutation(api.friendChat.toggleReaction, { messageId: fixture.messageId, emoji: "👍" })).rejects.toThrow("This conversation is no longer available.");
    await expect(sender.mutation(api.friendChat.editMessage, { messageId: fixture.messageId, newContent: "Changed after block" })).rejects.toThrow("This conversation is no longer available.");

    const message = await t.run((ctx) => ctx.db.get(fixture.messageId));
    expect(message?.content).toBe("Original message");
    expect(message?.editedAt).toBeUndefined();
    expect(message?.reactions).toBeUndefined();
  }, 30000);

  test("a report persists its description and does not create a block or prevent eligible joining", async () => {
    const t = convexTest(schema, modules);
    const { reporterId, hostId, roomId } = await t.run(async (ctx) => {
      const reporterId = await ctx.db.insert("users", player("reporter-auth", "reporter"));
      const hostId = await ctx.db.insert("users", player("host-auth", "host"));
      const roomId = await ctx.db.insert("matchrooms", {
        hostUid: String(hostId), hostName: "host", game: "cs2", title: "Open room", status: "open",
        maxPlayers: 4, currentPlayers: 1, players: [{ uid: String(hostId), username: "host", joinedAt: 1, role: "Player", skillTier: "Casual" }],
        playerUids: [String(hostId)], pricing: { perPlayer: 0, currency: "PKR" },
        slotsA: [{ slotId: "open-a", status: "open" }], slotsB: [], avgSkillScoreLive: 50, totalSkillSum: 50, ratedPlayerCount: 1,
        createdAt: 1, updatedAt: 1,
      });
      return { reporterId, hostId, roomId };
    });

    const report = await t.withIdentity({ subject: "reporter-auth" }).mutation(api.reports.createUserReport, {
      reportedUserId: hostId,
      reason: "harassment",
      description: "Synthetic isolated test report description.",
    });
    expect(report.created).toBe(true);
    const storedReport = await t.run((ctx) => ctx.db.get(report.reportId as Id<"reports">));
    expect(storedReport?.description).toBe("Synthetic isolated test report description.");
    expect(await t.run((ctx) => ctx.db.query("userBlocks").take(10))).toHaveLength(0);

    const discover = await t.withIdentity({ subject: "reporter-auth" }).query(api.discover.listDiscoverPlayers, discoverPlayersArgs(reporterId, "host"));
    expect(discover.map((entry: any) => entry._id)).toContain(hostId);

    const joined = await t.withIdentity({ subject: "reporter-auth" }).mutation(api.matchrooms.requestToJoinMatchroom, {
      matchroomId: roomId,
      fromUid: reporterId,
      fromUsername: "reporter",
      role: "Player",
    });
    expect(joined).toMatchObject({ ok: true, joined: true });
    const updatedRoom = await t.run((ctx) => ctx.db.get(roomId));
    expect(updatedRoom?.playerUids).toContain(String(reporterId));
  }, 30000);

  test("friend lists and friendship status hide legacy friendships across reciprocal blocks", async () => {
    const t = convexTest(schema, modules);
    const fixture = await t.run(async (ctx) => {
      const aId = await ctx.db.insert("users", player("legacy-friend-a", "legacy-a"));
      const bId = await ctx.db.insert("users", player("legacy-friend-b", "legacy-b"));
      await ctx.db.insert("friendships", { userId: aId, friendId: bId, friendUsername: "legacy-b", createdAt: 1 });
      await ctx.db.insert("friendships", { userId: bId, friendId: aId, friendUsername: "legacy-a", createdAt: 1 });
      await ctx.db.insert("userBlocks", { userId: aId, blockedUserId: bId, createdAt: 2 });
      return { aId, bId };
    });

    await expect(t.withIdentity({ subject: "legacy-friend-a" }).query(api.social.listFriends, {
      userId: fixture.aId,
    })).resolves.toEqual([]);
    await expect(t.withIdentity({ subject: "legacy-friend-b" }).query(api.social.listFriends, {
      userId: fixture.bId,
    })).resolves.toEqual([]);
    await expect(t.withIdentity({ subject: "legacy-friend-a" }).query(api.social.listFriendsForGame, {
      userId: fixture.aId,
      game: "cs2",
    })).resolves.toEqual([]);
    await expect(t.withIdentity({ subject: "legacy-friend-b" }).query(api.social.listFriendsForGame, {
      userId: fixture.bId,
      game: "cs2",
    })).resolves.toEqual([]);
    await expect(t.withIdentity({ subject: "legacy-friend-a" }).query(api.social.areFriends, {
      userId: fixture.aId,
      friendId: fixture.bId,
    })).resolves.toBe(false);
    await expect(t.withIdentity({ subject: "legacy-friend-b" }).query(api.social.areFriends, {
      userId: fixture.bId,
      friendId: fixture.aId,
    })).resolves.toBe(false);
    await expect(t.withIdentity({ subject: "outsider-auth" }).query(api.social.listFriends, {
      userId: fixture.aId,
    })).rejects.toThrow();

    expect(await t.run((ctx) => ctx.db.query("userBlocks").take(10))).toHaveLength(1);
    expect(await t.run((ctx) => ctx.db.query("friendships").take(10))).toHaveLength(2);
  });

  test("block direction is independent, idempotent, private, and safe to remove", async () => {
    const t = convexTest(schema, modules);
    const { aId, bId } = await t.run(async (ctx) => ({
      aId: await ctx.db.insert("users", player("a-auth", "player-a")),
      bId: await ctx.db.insert("users", player("b-auth", "player-b")),
    }));

    await expect(t.mutation(api.social.blockUser, { blockedUserId: bId })).rejects.toThrow();
    await expect(t.withIdentity({ subject: "a-auth" }).mutation(api.social.blockUser, { blockedUserId: aId })).rejects.toThrow(/own account/i);
    await t.withIdentity({ subject: "a-auth" }).mutation(api.social.blockUser, { blockedUserId: bId });
    await Promise.all([
      t.withIdentity({ subject: "a-auth" }).mutation(api.social.blockUser, { blockedUserId: bId }),
      t.withIdentity({ subject: "a-auth" }).mutation(api.social.blockUser, { blockedUserId: bId }),
    ]);
    await t.withIdentity({ subject: "b-auth" }).mutation(api.social.blockUser, { blockedUserId: aId });

    const rowsBefore = await t.run((ctx) => ctx.db.query("userBlocks").take(10));
    expect(rowsBefore).toHaveLength(2);
    expect(rowsBefore.every((row) => row.source === "user_action")).toBe(true);
    expect(await t.run((ctx) => ctx.db.query("reports").take(10))).toHaveLength(0);
    await expect(t.withIdentity({ subject: "a-auth" }).query(api.social.listBlocked, {
      paginationOpts: { numItems: 25, cursor: null },
    })).resolves.toMatchObject({ page: [{ userId: bId }] });
    await expect(t.withIdentity({ subject: "outsider-auth" }).query(api.social.listBlocked, {
      paginationOpts: { numItems: 25, cursor: null },
    })).rejects.toThrow();

    await t.withIdentity({ subject: "a-auth" }).mutation(api.social.unblockUser, { blockedUserId: bId });
    await t.withIdentity({ subject: "a-auth" }).mutation(api.social.unblockUser, { blockedUserId: bId });
    expect(await t.withIdentity({ subject: "a-auth" }).query(api.social.isBlocked, { blockedUserId: bId })).toBe(false);
    expect(await t.withIdentity({ subject: "b-auth" }).query(api.social.isBlocked, { blockedUserId: aId })).toBe(true);
    await expect(t.withIdentity({ subject: "a-auth" }).query(api.users.getPublicById, { userId: bId })).resolves.toBeNull();
  }, 30000);

  test("outgoing blocked-player pages expose all records including unavailable targets", async () => {
    const t = convexTest(schema, modules);
    const { ownerId, deletedTargetId } = await t.run(async (ctx) => {
      const ownerId = await ctx.db.insert("users", player("owner-auth", "owner"));
      let deletedTargetId: any;
      for (let index = 0; index < 31; index += 1) {
        const targetId = await ctx.db.insert("users", player(`target-${index}`, `target-${index}`));
        if (index === 30) deletedTargetId = targetId;
        await ctx.db.insert("userBlocks", { userId: ownerId, blockedUserId: targetId, createdAt: index + 1 });
      }
      await ctx.db.delete(deletedTargetId);
      return { ownerId, deletedTargetId };
    });
    void ownerId;

    const first = await t.withIdentity({ subject: "owner-auth" }).query(api.social.listBlocked, {
      paginationOpts: { numItems: 25, cursor: null },
    });
    expect(first.page).toHaveLength(25);
    expect(first.isDone).toBe(false);
    const second = await t.withIdentity({ subject: "owner-auth" }).query(api.social.listBlocked, {
      paginationOpts: { numItems: 25, cursor: first.continueCursor },
    });
    expect(second.page).toHaveLength(6);
    expect(second.isDone).toBe(true);
    expect([...first.page, ...second.page].map((row) => row.userId)).toHaveLength(31);
    const unavailable = [...first.page, ...second.page].find((row) => row.userId === deletedTargetId);
    expect(unavailable).toBeDefined();
    expect(unavailable).not.toHaveProperty("username");
    expect(unavailable).not.toHaveProperty("fullName");
    expect(unavailable).not.toHaveProperty("photoURL");
  });

  test("either block direction filters player discovery and username search", async () => {
    const t = convexTest(schema, modules);
    const { aId, bId, cId } = await t.run(async (ctx) => {
      const aId = await ctx.db.insert("users", player("a-discover-auth", "a-search-target"));
      const bId = await ctx.db.insert("users", player("b-discover-auth", "b-search-target"));
      const cId = await ctx.db.insert("users", player("c-discover-auth", "c-visible"));
      await ctx.db.insert("userBlocks", { userId: aId, blockedUserId: bId, createdAt: 1 });
      return { aId, bId, cId };
    });
    const aResults = await t.withIdentity({ subject: "a-discover-auth" }).query(api.discover.listDiscoverPlayers, discoverPlayersArgs(aId));
    const bResults = await t.withIdentity({ subject: "b-discover-auth" }).query(api.discover.listDiscoverPlayers, discoverPlayersArgs(bId, "a-search-target"));
    expect(aResults.map((row: any) => row._id)).not.toContain(bId);
    expect(aResults.map((row: any) => row._id)).toContain(cId);
    expect(bResults.map((row: any) => row._id)).not.toContain(aId);
    await expect(t.withIdentity({ subject: "b-discover-auth" }).query(api.users.getPublicById, { userId: aId })).resolves.toBeNull();
  });

  test("blocked admission leaves paid-seat financial state and roster untouched", async () => {
    const t = convexTest(schema, modules);
    const { aId, bId, hostId, roomId } = await t.run(async (ctx) => {
      const aId = await ctx.db.insert("users", player("admission-a-auth", "admission-a"));
      const bId = await ctx.db.insert("users", player("admission-b-auth", "admission-b"));
      const hostId = await ctx.db.insert("users", player("admission-host-auth", "admission-host"));
      const roomId = await ctx.db.insert("matchrooms", {
        hostUid: String(hostId), hostName: "admission-host", game: "cs2", title: "Paid room", status: "open",
        maxPlayers: 4, currentPlayers: 2,
        players: [
          { uid: String(hostId), username: "admission-host", joinedAt: 1, role: "Player", skillTier: "Casual" },
          { uid: String(aId), username: "admission-a", joinedAt: 2, role: "Player", skillTier: "Casual" },
        ],
        playerUids: [String(hostId), String(aId)], pricing: { perPlayer: 500, currency: "PKR" },
        slotsA: [{ slotId: "seat-1", uid: String(hostId), status: "confirmed" }, { slotId: "seat-2", uid: String(aId), status: "confirmed" }],
        slotsB: [{ slotId: "seat-3", status: "open" }, { slotId: "seat-4", status: "open" }],
        avgSkillScoreLive: 50, totalSkillSum: 100, ratedPlayerCount: 2, createdAt: 1, updatedAt: 1,
      });
      await ctx.db.insert("userBlocks", { userId: aId, blockedUserId: bId, createdAt: 3, source: "user_action" });
      return { aId, bId, hostId, roomId };
    });
    void hostId;
    const initialBalance = await t.run(async (ctx) => (await ctx.db.get(bId))?.walletBalance);

    await expect(t.withIdentity({ subject: "admission-b-auth" }).mutation(api.matchrooms.requestToJoinMatchroom, {
      matchroomId: roomId,
      fromUid: bId,
      fromUsername: "admission-b",
      role: "Player",
    })).rejects.toMatchObject({ data: { code: "BLOCKED_MATCHROOM_PARTICIPANT" } });

    const snapshot = await t.run(async (ctx) => ({
      room: await ctx.db.get(roomId),
      user: await ctx.db.get(bId),
      intents: await ctx.db.query("bookingIntents").withIndex("by_matchroomId", (q) => q.eq("matchroomId", roomId)).take(10),
      transactions: await ctx.db.query("walletTransactions").withIndex("by_userId", (q) => q.eq("userId", bId)).take(10),
      notifications: await ctx.db.query("notifications").withIndex("by_matchroomId", (q) => q.eq("matchroomId", roomId)).take(10),
    }));
    expect(snapshot.room?.playerUids).toEqual([String(hostId), String(aId)]);
    expect(snapshot.room?.currentPlayers).toBe(2);
    expect(snapshot.user?.walletBalance).toBe(initialBalance);
    expect(snapshot.intents).toHaveLength(0);
    expect(snapshot.transactions).toHaveLength(0);
    expect(snapshot.notifications).toHaveLength(0);
  }, 30000);

  test("concurrent eligible join attempts cannot admit both blocked players to a third-party room", async () => {
    const t = convexTest(schema, modules);
    const { aId, bId, hostId, roomId } = await t.run(async (ctx) => {
      const aId = await ctx.db.insert("users", player("race-a-auth", "race-a"));
      const bId = await ctx.db.insert("users", player("race-b-auth", "race-b"));
      const hostId = await ctx.db.insert("users", player("race-host-auth", "race-host"));
      const roomId = await ctx.db.insert("matchrooms", {
        hostUid: String(hostId), hostName: "race-host", game: "cs2", title: "Third party room", status: "open",
        maxPlayers: 3, currentPlayers: 1,
        players: [{ uid: String(hostId), username: "race-host", joinedAt: 1, role: "Player", skillTier: "Casual" }],
        playerUids: [String(hostId)], pricing: { perPlayer: 0, currency: "PKR" },
        slotsA: [{ slotId: "race-a-slot", status: "open" }], slotsB: [{ slotId: "race-b-slot", status: "open" }],
        avgSkillScoreLive: 50, totalSkillSum: 50, ratedPlayerCount: 1, createdAt: 1, updatedAt: 1,
      });
      await ctx.db.insert("userBlocks", { userId: aId, blockedUserId: bId, createdAt: 3, source: "user_action" });
      return { aId, bId, hostId, roomId };
    });

    const results = await Promise.allSettled([
      t.withIdentity({ subject: "race-a-auth" }).mutation(api.matchrooms.requestToJoinMatchroom, {
        matchroomId: roomId, fromUid: aId, fromUsername: "race-a", role: "Player",
      }),
      t.withIdentity({ subject: "race-b-auth" }).mutation(api.matchrooms.requestToJoinMatchroom, {
        matchroomId: roomId, fromUid: bId, fromUsername: "race-b", role: "Player",
      }),
    ]);
    const room = await t.run((ctx) => ctx.db.get(roomId));
    const newlyAdmitted = [String(aId), String(bId)].filter((uid) => room?.playerUids.includes(uid));
    expect(newlyAdmitted.length).toBeLessThanOrEqual(1);
    expect(results.some((result) => result.status === "fulfilled" && (result.value as any).joined)).toBe(true);
    expect(room?.playerUids).toContain(String(hostId));
  }, 30000);

  test("captain approval and an existing invitation recheck the current block before allocating a seat", async () => {
    const t = convexTest(schema, modules);
    const { aId, bId, hostId, roomId, requestId, inviteId } = await t.run(async (ctx) => {
      const aId = await ctx.db.insert("users", player("approval-a-auth", "approval-a"));
      const bId = await ctx.db.insert("users", player("approval-b-auth", "approval-b"));
      const hostId = await ctx.db.insert("users", player("approval-host-auth", "approval-host"));
      const roomId = await ctx.db.insert("matchrooms", {
        hostUid: String(hostId), hostName: "approval-host", game: "cs2", title: "Approval room", status: "open",
        maxPlayers: 4, currentPlayers: 2,
        players: [
          { uid: String(hostId), username: "approval-host", joinedAt: 1, role: "Captain", skillTier: "Casual" },
          { uid: String(aId), username: "approval-a", joinedAt: 2, role: "Player", skillTier: "Casual" },
        ],
        playerUids: [String(hostId), String(aId)], pricing: { perPlayer: 0, currency: "PKR" },
        slotsA: [{ slotId: "approval-1", uid: String(hostId), status: "confirmed" }, { slotId: "approval-2", uid: String(aId), status: "confirmed" }],
        slotsB: [{ slotId: "approval-3", status: "open" }, { slotId: "approval-4", status: "open" }],
        avgSkillScoreLive: 50, totalSkillSum: 100, ratedPlayerCount: 2, createdAt: 1, updatedAt: 1,
      });
      const requestId = await ctx.db.insert("notifications", {
        toUid: hostId, fromUid: bId, fromUsername: "approval-b", type: "match.join_request", status: "pending",
        matchroomId: roomId, data: { matchroomId: roomId, requesterUid: String(bId), role: "Player", targetTeam: "Any", approvalRequired: false },
        createdAt: 3, updatedAt: 3,
      });
      const inviteId = await ctx.db.insert("notifications", {
        toUid: bId, fromUid: hostId, fromUsername: "approval-host", type: "match.invite", status: "pending",
        matchroomId: roomId, data: { matchroomId: roomId, role: "Player", team: "B", slotId: "approval-3" },
        createdAt: 4, updatedAt: 4,
      });
      await ctx.db.insert("userBlocks", { userId: aId, blockedUserId: bId, createdAt: 5, source: "user_action" });
      return { aId, bId, hostId, roomId, requestId, inviteId };
    });
    void aId;

    await expect(t.withIdentity({ subject: "approval-host-auth" }).mutation(api.matchrooms.respondToMatchroomJoinRequest, {
      notificationId: requestId, hostUid: String(hostId), accept: true,
    })).rejects.toMatchObject({ data: { code: "BLOCKED_MATCHROOM_PARTICIPANT" } });
    await expect(t.withIdentity({ subject: "approval-b-auth" }).mutation(api.matchrooms.respondToMatchroomInvite, {
      notificationId: inviteId, userId: bId, accept: true,
    })).rejects.toMatchObject({ data: { code: "BLOCKED_MATCHROOM_PARTICIPANT" } });

    const snapshot = await t.run(async (ctx) => ({
      room: await ctx.db.get(roomId),
      request: await ctx.db.get(requestId),
      invite: await ctx.db.get(inviteId),
      intents: await ctx.db.query("bookingIntents").withIndex("by_matchroomId", (q) => q.eq("matchroomId", roomId)).take(10),
    }));
    expect(snapshot.room?.playerUids).toEqual([String(hostId), String(aId)]);
    expect(snapshot.request?.status).toBe("pending");
    expect(snapshot.invite?.status).toBe("pending");
    expect(snapshot.intents).toHaveLength(0);
  }, 30000);
});
