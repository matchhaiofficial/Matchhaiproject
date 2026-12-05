import { convexTest } from "convex-test";
import { describe, expect, test, vi } from "vitest";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

describe("Booking Support evidence retention", () => {
  test("deletes expired orphan and resolved evidence bytes while keeping audit metadata", async () => {
    vi.useFakeTimers();
    const now = Date.parse("2026-12-05T12:00:00Z");
    vi.setSystemTime(now);
    const t = convexTest(schema, modules);
    const { ticketId, uploadId, evidenceId, orphanStorageId, attachedStorageId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { authId: "retention-user", email: "retention@example.test", fullName: "Retention", username: "retention", usernameLower: "retention", accountType: "player", isOnline: false, createdAt: now, updatedAt: now });
      const ticketId = await ctx.db.insert("supportTickets", { caseType: "booking_support", bookingCaseStatus: "refund_complete", bookingCaseResolvedAt: now - 91 * 24 * 60 * 60_000, reference: "MH-RETENTION", userId, issueSummary: "Retention fixture", conversationExcerpt: [], status: "resolved", source: "help_support_chat", createdAt: now - 100_000, updatedAt: now });
      const orphanStorageId = await ctx.storage.store(new Blob(["orphan"]));
      const attachedStorageId = await ctx.storage.store(new Blob(["evidence"]));
      const uploadId = await ctx.db.insert("bookingSupportEvidenceUploads", { ticketId, uploaderId: userId, expectedMimeType: "image/png", expectedSize: 6, createdAt: now - 25 * 60 * 60_000, expiresAt: now - 24 * 60 * 60_000, orphanAfter: now - 1, status: "pending", storageId: orphanStorageId });
      const evidenceId = await ctx.db.insert("bookingSupportEvidence", { ticketId, storageId: attachedStorageId, uploaderId: userId, mimeType: "image/png", size: 8, width: 2, height: 2, createdAt: now - 100 * 24 * 60 * 60_000, retainUntil: now - 1 });
      return { ticketId, uploadId, evidenceId, orphanStorageId, attachedStorageId };
    });
    const internal = await import("../convex/_generated/api");
    await t.mutation((internal.internal as any).bookingSupportRetention.cleanupBookingSupportStorage, {});
    const state = await t.run(async (ctx) => ({
      upload: await ctx.db.get(uploadId), evidence: await ctx.db.get(evidenceId),
      orphan: await ctx.db.system.get("_storage", orphanStorageId), attached: await ctx.db.system.get("_storage", attachedStorageId),
      events: await ctx.db.query("bookingSupportEvents").withIndex("by_ticketId_createdAt", (q) => q.eq("ticketId", ticketId)).collect(),
    }));
    expect(state.upload).toMatchObject({ status: "rejected", orphanCleanedAt: now });
    expect(state.evidence?.deletedAt).toBe(now);
    expect(state.evidence).not.toHaveProperty("retainUntil");
    expect(state.evidence).not.toHaveProperty("storageId");
    expect(state.orphan).toBeNull();
    expect(state.attached).toBeNull();
    expect(state.events).toContainEqual(expect.objectContaining({ eventType: "evidence_retention_expired", visibility: "internal" }));
    vi.useRealTimers();
  });

  test("preserves active case evidence", async () => {
    vi.useFakeTimers();
    const now = Date.now();
    vi.setSystemTime(now);
    const t = convexTest(schema, modules);
    const ids = await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { authId: "active-retention-user", email: "active-retention@example.test", fullName: "Active", username: "active_retention", usernameLower: "active_retention", accountType: "player", isOnline: false, createdAt: now, updatedAt: now });
      const ticketId = await ctx.db.insert("supportTickets", { caseType: "booking_support", bookingCaseStatus: "under_review", reference: "MH-ACTIVE", userId, issueSummary: "Active", conversationExcerpt: [], status: "in_review", source: "help_support_chat", createdAt: now, updatedAt: now });
      const storageId = await ctx.storage.store(new Blob(["keep"]));
      const evidenceId = await ctx.db.insert("bookingSupportEvidence", { ticketId, storageId, uploaderId: userId, mimeType: "image/png", size: 4, width: 1, height: 1, createdAt: now });
      return { storageId, evidenceId };
    });
    const internal = await import("../convex/_generated/api");
    await t.mutation((internal.internal as any).bookingSupportRetention.cleanupBookingSupportStorage, {});
    const evidence = await t.run((ctx) => ctx.db.get(ids.evidenceId));
    expect(evidence?.storageId).toBe(ids.storageId);
    expect(evidence).not.toHaveProperty("deletedAt");
    expect(await t.run((ctx) => ctx.db.system.get("_storage", ids.storageId))).not.toBeNull();
    vi.useRealTimers();
  });

  test("marks an expired reservation unresolved when no storage ID can be deleted", async () => {
    vi.useFakeTimers();
    const now = Date.parse("2026-12-05T12:00:00Z");
    vi.setSystemTime(now);
    const t = convexTest(schema, modules);
    const uploadId = await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { authId: "missing-storage-id", email: "missing-storage-id@example.test", fullName: "Player", username: "missing_storage_id", usernameLower: "missing_storage_id", accountType: "player", isOnline: false, createdAt: now, updatedAt: now });
      const ticketId = await ctx.db.insert("supportTickets", { caseType: "booking_support", bookingCaseStatus: "submitted", reference: "MH-NO-STORAGE", userId, issueSummary: "Upload interrupted", conversationExcerpt: [], status: "open", source: "help_support_chat", createdAt: now, updatedAt: now });
      return await ctx.db.insert("bookingSupportEvidenceUploads", { ticketId, uploaderId: userId, expectedMimeType: "image/png", expectedSize: 4, createdAt: now - 2 * 60 * 60_000, expiresAt: now - 60 * 60_000, orphanAfter: now - 1, status: "pending" });
    });
    const internal = await import("../convex/_generated/api");
    const result = await t.mutation((internal.internal as any).bookingSupportRetention.cleanupBookingSupportStorage, {});
    const row = await t.run((ctx) => ctx.db.get(uploadId));
    expect(result.unresolvedReservations).toBe(1);
    expect(row).toMatchObject({ status: "unresolved", failureCode: "storage_id_unavailable" });
    expect(row).not.toHaveProperty("orphanCleanedAt");
    vi.useRealTimers();
  });
});
