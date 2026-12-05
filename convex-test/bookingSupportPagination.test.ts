import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

describe("Booking Support history pagination", () => {
  test("returns every owned case beyond the former 100-row cap and excludes ordinary tickets", async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { authId: "case-history-owner", email: "case-history@example.test", fullName: "Case Owner", username: "case_history_owner", usernameLower: "case_history_owner", accountType: "player", isOnline: false, createdAt: Date.now(), updatedAt: Date.now() });
      for (let index = 0; index < 105; index += 1) {
        await ctx.db.insert("supportTickets", { caseType: "booking_support", bookingCaseStatus: "submitted", reference: `MH-HISTORY-${index}`, userId, issueSummary: `Case ${index}`, conversationExcerpt: [], status: "open", source: "help_support_chat", createdAt: Date.now() + index, updatedAt: Date.now() + index });
      }
      await ctx.db.insert("supportTickets", { reference: "MH-ORDINARY", userId, issueSummary: "Ordinary support", conversationExcerpt: [], status: "open", source: "help_support_chat", createdAt: Date.now() + 1000, updatedAt: Date.now() + 1000 });
      return userId;
    });
    const owner = t.withIdentity({ subject: "case-history-owner" });
    let cursor: string | null = null;
    const references: string[] = [];
    for (let pageCount = 0; pageCount < 5; pageCount += 1) {
      const result: { page: Array<{ reference: string }>; isDone: boolean; continueCursor: string | null } = await owner.query(api.support.listMyBookingSupportCases, { paginationOpts: { numItems: 25, cursor } });
      references.push(...result.page.map((row) => row.reference));
      cursor = result.isDone ? null : result.continueCursor;
      if (result.isDone) break;
    }
    expect(references).toHaveLength(105);
    expect(new Set(references).size).toBe(105);
    expect(references).not.toContain("MH-ORDINARY");
    expect(await t.run((ctx) => ctx.db.get(userId))).not.toBeNull();
  });
});
