import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

function userRecord(authId: string, username: string, role = "player") {
  return {
    authId,
    email: `${username}@example.test`,
    fullName: username,
    username,
    usernameLower: username.toLowerCase(),
    accountType: "player" as const,
    role,
    isOnline: false,
    isVerified: true,
    kycVerificationStatus: "verified" as const,
    walletBalance: 0,
    createdAt: 1,
    updatedAt: 1,
  };
}

describe("report details access", () => {
  test("persists the original description, exposes it to the reporter and Super Admin, and keeps internal notes private", async () => {
    const t = convexTest(schema, modules);
    const { reportedId } = await t.run(async (ctx) => {
      await ctx.db.insert("users", userRecord("reporter-auth", "reporter"));
      await ctx.db.insert("users", userRecord("admin-auth", "admin", "super_admin"));
      await ctx.db.insert("users", userRecord("outsider-auth", "outsider"));
      return { reportedId: await ctx.db.insert("users", userRecord("reported-auth", "reported")) };
    });

    const created = await t.withIdentity({ subject: "reporter-auth" }).mutation(api.reports.createUserReport, {
      reportedUserId: reportedId,
      reason: "impersonation",
      description: "Profile is using another player's identity.",
    });
    expect(created.created).toBe(true);
    await t.run(async (ctx) => ctx.db.patch(created.reportId, {
      moderationNotes: [{ id: "internal-1", note: "Private review context", action: "note", authorUid: undefined, authorName: "Synthetic Admin", createdAt: 2 }],
      reviewerNote: "Internal review summary",
    }));

    const reporterView = await t.withIdentity({ subject: "reporter-auth" }).query(api.reports.getMineById, { reportId: created.reportId });
    expect(reporterView?.reason).toBe("impersonation");
    expect(reporterView?.description).toBe("Profile is using another player's identity.");
    expect(reporterView).not.toHaveProperty("moderationNotes");
    expect(reporterView).not.toHaveProperty("reviewerNote");

    const adminView = await t.withIdentity({ subject: "admin-auth" }).query(api.reports.getById, { reportId: created.reportId });
    expect(adminView?.description).toBe("Profile is using another player's identity.");
    expect(adminView?.moderationNotes?.[0]?.note).toBe("Private review context");
    expect(adminView?.reviewerNote).toBe("Internal review summary");

    await expect(t.withIdentity({ subject: "outsider-auth" }).query(api.reports.getById, { reportId: created.reportId })).rejects.toThrow(/Super admin access required/);
    await expect(t.withIdentity({ subject: "outsider-auth" }).query(api.reports.getMineById, { reportId: created.reportId })).rejects.toThrow(/Report not found/);
  });

  test("historical reports without a description remain readable as empty optional content", async () => {
    const t = convexTest(schema, modules);
    const { reportId } = await t.run(async (ctx) => {
      const reporterId = await ctx.db.insert("users", userRecord("historical-reporter", "history"));
      const reportedId = await ctx.db.insert("users", userRecord("historical-target", "target"));
      const reportId = await ctx.db.insert("reports", {
        reporterUid: reporterId,
        reportedUserId: reportedId,
        type: "user_report",
        status: "pending",
        reason: "impersonation",
        createdAt: 1,
        updatedAt: 1,
      });
      return { reportId };
    });
    const report = await t.withIdentity({ subject: "historical-reporter" }).query(api.reports.getMineById, { reportId });
    expect(report?.reason).toBe("impersonation");
    expect(report?.description).toBeUndefined();
  });
});
