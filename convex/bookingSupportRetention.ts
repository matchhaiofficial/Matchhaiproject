import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";

const BATCH_SIZE = 50;
const DAY_MS = 24 * 60 * 60 * 1000;
const EVIDENCE_RETENTION_MS = 90 * DAY_MS;

export const cleanupBookingSupportStorage = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const orphanRows = await ctx.db.query("bookingSupportEvidenceUploads")
      .withIndex("by_orphanAfter", (q) => q.lt("orphanAfter", now))
      .take(BATCH_SIZE);
    let orphanBytesDeleted = 0;
    let unresolvedReservations = 0;
    for (const row of orphanRows) {
      if (row.status === "attached") {
        await ctx.db.patch(row._id, { orphanAfter: undefined });
      } else if (row.storageId) {
        await ctx.storage.delete(row.storageId);
        orphanBytesDeleted += 1;
        await ctx.db.patch(row._id, { status: "rejected", orphanAfter: undefined, orphanCleanedAt: now, failureCode: "expired_orphan_deleted" });
      } else {
        // No storage ID means the platform cannot prove which object to delete.
        // Keep that outcome explicit; never label an unlocated object as cleaned.
        await ctx.db.patch(row._id, { status: "unresolved", orphanAfter: undefined, failureCode: "storage_id_unavailable" });
        unresolvedReservations += 1;
      }
    }

    const expiredEvidence = await ctx.db.query("bookingSupportEvidence")
      .withIndex("by_retainUntil", (q) => q.lt("retainUntil", now))
      .take(BATCH_SIZE);
    let retainedBytesDeleted = 0;
    for (const evidence of expiredEvidence) {
      if (evidence.deletedAt || !evidence.storageId) {
        await ctx.db.patch(evidence._id, { retainUntil: undefined });
        continue;
      }
      const ticket = await ctx.db.get(evidence.ticketId);
      if (ticket?.bookingCasePreservationHold?.active) continue;
      const finalStatus = ["resolved_no_refund", "refund_complete", "rejected"].includes(String(ticket?.bookingCaseStatus || ""));
      if (!ticket || !finalStatus || !ticket.bookingCaseResolvedAt) {
        await ctx.db.patch(evidence._id, { retainUntil: undefined });
        continue;
      }
      if (ticket.bookingCaseResolvedAt + EVIDENCE_RETENTION_MS > now) {
        await ctx.db.patch(evidence._id, { retainUntil: ticket.bookingCaseResolvedAt + EVIDENCE_RETENTION_MS });
        continue;
      }
      await ctx.storage.delete(evidence.storageId);
      await ctx.db.patch(evidence._id, { storageId: undefined, deletedAt: now, retainUntil: undefined });
      await ctx.db.insert("bookingSupportEvents", {
        ticketId: evidence.ticketId,
        visibility: "internal",
        eventType: "evidence_retention_expired",
        message: "Supporting image bytes were deleted after the approved 90-day retention period; the evidence record is retained.",
        createdAt: now,
      });
      retainedBytesDeleted += 1;
    }

    if (orphanRows.length === BATCH_SIZE || expiredEvidence.length === BATCH_SIZE) {
      await ctx.scheduler.runAfter(0, (internal as any).bookingSupportRetention.cleanupBookingSupportStorage, {});
    }
    return { orphanReservationsProcessed: orphanRows.length, orphanBytesDeleted, unresolvedReservations, expiredEvidenceProcessed: expiredEvidence.length, retainedBytesDeleted };
  },
});
