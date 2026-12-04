import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { describe, expect, test } from "vitest";
import { api, components } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

async function fixture(role = "super_admin") {
  const t = convexTest(schema, modules);
  betterAuthTest.register(t);
  const authUser = await t.mutation(components.betterAuth.adapter.create, { input: {
    model: "user", data: { name: "Synthetic Moderator", email: "moderator@example.test", emailVerified: true, createdAt: 1, updatedAt: 1 },
  } });
  const sessionToken = "synthetic-report-moderator-session";
  await t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: {
    userId: String(authUser._id), token: sessionToken, expiresAt: Date.now() + 60_000, createdAt: 1, updatedAt: 1,
  } } });
  const { moderatorId, targetId, reportId } = await t.run(async (ctx) => {
    const moderatorId = await ctx.db.insert("users", {
      authId: String(authUser._id), email: "moderator@example.test", fullName: "Synthetic Moderator", username: "moderator",
      usernameLower: "moderator", accountType: "player", role, isOnline: false, createdAt: 1, updatedAt: 1,
    });
    const targetId = await ctx.db.insert("users", {
      authId: "synthetic-report-target", email: "target@example.test", fullName: "Synthetic Target", username: "target",
      usernameLower: "target", accountType: "player", isOnline: false, createdAt: 1, updatedAt: 1,
    });
    const reporterUid = await ctx.db.insert("users", {
      authId: "synthetic-report-reporter", email: "reporter@example.test", fullName: "Synthetic Reporter", username: "reporter",
      usernameLower: "reporter", accountType: "player", isOnline: false, createdAt: 1, updatedAt: 1,
    });
    const reportId = await ctx.db.insert("reports", {
      reporterUid, reportedUserId: targetId, type: "user_report", status: "pending", reason: "impersonation",
      description: "Original report description", createdAt: 1, updatedAt: 1,
    });
    return { moderatorId, targetId, reportId };
  });
  const read = () => t.run(async (ctx) => ({
    target: await ctx.db.get(targetId), report: await ctx.db.get(reportId),
    audit: await ctx.db.query("superAdminAuditLogs").collect(),
  }));
  return { t, moderatorId, targetId, reportId, sessionToken, read };
}

describe("Super Admin report moderation behavior", () => {
  test("warns without suspending and records the internal reason and audit effect", async () => {
    const f = await fixture();
    await f.t.mutation(api.admin.warnReportedUser, { sessionToken: f.sessionToken, reportId: f.reportId, note: "Please stop impersonating other players." });
    const after = await f.read();
    expect(after.target?.accountStatus).not.toBe("suspended");
    expect(after.report?.moderationNotes?.at(-1)).toMatchObject({ action: "warn_user", note: "Please stop impersonating other players." });
    expect(after.audit.map((row) => row.action)).toContain("warn_reported_user");
  });

  test.each(["temporary", "permanent"] as const)("applies %s suspension and audits the moderation reason", async (mode) => {
    const f = await fixture();
    const before = Date.now();
    await f.t.mutation(api.admin.suspendReportedUser, { sessionToken: f.sessionToken, reportId: f.reportId, mode, reason: "Synthetic test moderation reason" });
    const after = await f.read();
    expect(after.target?.accountStatus).toBe("suspended");
    if (mode === "temporary") expect(after.target?.suspendedUntil).toBeGreaterThanOrEqual(before + 7 * 24 * 60 * 60 * 1000 - 1000);
    else expect(after.target?.suspendedUntil).toBeNull();
    expect(after.report?.moderationNotes?.at(-1)?.note).toContain("Synthetic test moderation reason");
    expect(after.audit.map((row) => row.action)).toContain("suspend_reported_user");
  });

  test("keeps internal notes distinct from the original description and supports reviewed/resolved audit transitions", async () => {
    const f = await fixture();
    await f.t.mutation(api.admin.addReportModerationNote, { sessionToken: f.sessionToken, reportId: f.reportId, note: "Private staff-only context" });
    await f.t.mutation(api.admin.setReportStatus, { sessionToken: f.sessionToken, reportId: f.reportId, status: "reviewed", reviewerNote: "Reviewed safely" });
    await f.t.mutation(api.admin.setReportStatus, { sessionToken: f.sessionToken, reportId: f.reportId, status: "resolved", resolutionSummary: "Resolved after review" });
    const after = await f.read();
    expect(after.report).toMatchObject({
      description: "Original report description", reviewerNote: "Reviewed safely", resolutionSummary: "Resolved after review", status: "resolved",
    });
    expect(after.report?.moderationNotes?.[0]?.note).toBe("Private staff-only context");
    expect(after.audit.map((row) => row.action)).toEqual(expect.arrayContaining(["add_report_moderation_note", "update_report_status"]));
    const reporterView = await f.t.withIdentity({ subject: "synthetic-report-reporter" }).query(api.reports.getMineById, { reportId: f.reportId });
    expect(reporterView?.description).toBe("Original report description");
    expect(reporterView).not.toHaveProperty("moderationNotes");
    expect(reporterView).not.toHaveProperty("reviewerNote");
  });

  test("rejects empty required text, invalid sessions, and a non-admin session without writing", async () => {
    const f = await fixture();
    const before = await f.read();
    await expect(f.t.mutation(api.admin.warnReportedUser, { sessionToken: f.sessionToken, reportId: f.reportId, note: "  " })).rejects.toThrow(/required/);
    await expect(f.t.mutation(api.admin.suspendReportedUser, { sessionToken: f.sessionToken, reportId: f.reportId, mode: "temporary", reason: " " })).rejects.toThrow(/reason is required/i);
    await expect(f.t.mutation(api.admin.addReportModerationNote, { sessionToken: f.sessionToken, reportId: f.reportId, note: " " })).rejects.toThrow(/note is required/i);
    await expect(f.t.mutation(api.admin.warnReportedUser, { sessionToken: "invalid", reportId: f.reportId, note: "synthetic" })).rejects.toThrow();
    expect(await f.read()).toEqual(before);

    const denied = await fixture("player");
    await expect(denied.t.mutation(api.admin.addReportModerationNote, { sessionToken: denied.sessionToken, reportId: denied.reportId, note: "synthetic" })).rejects.toThrow(/Super admin access required/);
    await expect(denied.t.query(api.admin.getReportById, { sessionToken: denied.sessionToken, reportId: denied.reportId })).rejects.toThrow(/Super admin access required/);
  });

  test("paid venue cancellation failure records a review outcome without changing room or player funds", async () => {
    const f = await fixture();
    const scenario = await f.t.run(async (ctx) => {
      const ownerId = await ctx.db.insert("users", {
        authId: "report-payout-owner", email: "report-owner@example.test", fullName: "Review Venue",
        username: "report_owner", usernameLower: "report_owner", accountType: "zone", role: "zone_admin",
        isOnline: false, walletBalance: 0, createdAt: 1, updatedAt: 1,
      });
      const roomId = await ctx.db.insert("matchrooms", {
        hostUid: String(f.targetId), hostName: "target", game: "cs2", title: "Reported paid room",
        status: "completed", maxPlayers: 2, currentPlayers: 2,
        players: [{ uid: String(f.targetId), username: "target", joinedAt: 1 }],
        playerUids: [String(f.targetId)], pricing: { perPlayer: 250, currency: "PKR" },
        slotsA: [], slotsB: [], zoneOwnerUid: String(ownerId),
        venuePayoutStatus: "paid", venuePayoutAmount: 450, venuePayoutReference: "venue_payout:reported",
        merchantSettlementAmount: 500, createdAt: 1, updatedAt: 1,
      });
      await ctx.db.insert("walletTransactions", {
        userId: ownerId, type: "deposit", amount: 450, status: "completed", reference: "venue_payout:reported",
        metadata: { grossAmount: 500, platformShareAmount: 50 }, createdAt: 1,
      });
      await ctx.db.patch(f.reportId, { matchroomId: roomId });
      return { roomId, ownerId };
    });

    await expect(f.t.mutation(api.admin.cancelReportedMatchroom, {
      sessionToken: f.sessionToken,
      reportId: f.reportId,
      reason: "Synthetic payout recovery review",
    })).resolves.toMatchObject({ ok: false, reviewRequired: true });

    const after = await f.t.run(async (ctx) => ({
      room: await ctx.db.get(scenario.roomId),
      owner: await ctx.db.get(scenario.ownerId),
      player: await ctx.db.get(f.targetId),
      report: await ctx.db.get(f.reportId),
      ledger: await ctx.db.query("walletTransactions").collect(),
      audit: await ctx.db.query("superAdminAuditLogs")
        .withIndex("by_targetType_targetId", (q) => q.eq("targetType", "matchroom").eq("targetId", String(scenario.roomId))).collect(),
    }));
    expect(after.room).toMatchObject({ status: "completed", venuePayoutStatus: "paid" });
    expect(after.owner?.walletBalance).toBe(0);
    expect(after.player?.walletBalance).toBeUndefined();
    expect(after.report?.status).toBe("pending");
    expect(after.report?.moderationNotes).toBeUndefined();
    expect(after.ledger.filter((row) => row.reference?.startsWith("venue_payout_recovery:"))).toHaveLength(0);
    expect(after.audit).toHaveLength(1);
    expect(after.audit[0]).toMatchObject({
      action: "venue_payout_recovery_cancel", status: "failed",
      metadataSafe: { cancellationApplied: false, playerRefundApplied: false, venuePayoutChanged: false, commissionChanged: false, reviewRequired: true },
    });
  });
});
