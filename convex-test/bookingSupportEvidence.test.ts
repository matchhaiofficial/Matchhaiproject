import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { inspectBookingSupportEvidence } from "../convex/bookingSupportEvidenceValidation";
import { modules } from "../convex/test.setup";

afterEach(() => vi.useRealTimers());

function png(width: number, height: number) {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  new DataView(bytes.buffer).setUint32(16, width);
  new DataView(bytes.buffer).setUint32(20, height);
  return bytes;
}

function webp(width: number, height: number) {
  const bytes = new Uint8Array(30);
  bytes.set(Array.from("RIFF", (char) => char.charCodeAt(0)), 0);
  bytes.set(Array.from("WEBPVP8X", (char) => char.charCodeAt(0)), 8);
  bytes.set([width - 1, 0, 0], 24);
  bytes.set([height - 1, 0, 0], 27);
  return bytes;
}

function jpeg(width: number, height: number) {
  const bytes = new Uint8Array(21);
  bytes.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, (height >> 8) & 0xff, height & 0xff, (width >> 8) & 0xff, width & 0xff]);
  return bytes;
}

describe("Booking Support private evidence", () => {
  test.each([
    ["JPEG", () => jpeg(1024, 768), "image/jpeg"],
    ["PNG", () => png(800, 600), "image/png"],
    ["WebP", () => webp(1280, 720), "image/webp"],
  ])("inspects actual %s type and dimensions", (_name, makeBytes, expectedMime) => {
    expect(inspectBookingSupportEvidence(makeBytes())).toMatchObject({ mimeType: expectedMime });
  });

  test("rejects unsupported, truncated, zero-dimension, and over-limit images", () => {
    expect(inspectBookingSupportEvidence(new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toBeNull();
    expect(inspectBookingSupportEvidence(png(0, 5))).toBeNull();
    expect(inspectBookingSupportEvidence(png(4097, 2))).toBeNull();
    expect(inspectBookingSupportEvidence(png(4096, 4096))).toMatchObject({ width: 4096, height: 4096 });
    expect(inspectBookingSupportEvidence(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
  });

  test("scopes upload reservations to case owners and caps file count and orphan attempts", async () => {
    vi.useFakeTimers();
    const now = Date.parse("2026-12-04T12:00:00.000Z");
    vi.setSystemTime(now);
    const t = convexTest(schema, modules);
    const { userId, roomId } = await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { authId: "evidence-owner", email: "evidence@example.test", fullName: "Evidence Owner", username: "evidence_owner", usernameLower: "evidence_owner", accountType: "player", isOnline: false, createdAt: now, updatedAt: now });
      await ctx.db.insert("users", { authId: "evidence-unrelated", email: "unrelated-evidence@example.test", fullName: "Unrelated", username: "unrelated_evidence", usernameLower: "unrelated_evidence", accountType: "player", isOnline: false, createdAt: now, updatedAt: now });
      const roomId = await ctx.db.insert("matchrooms", { hostUid: String(userId), hostName: "Evidence Owner", game: "cs2", title: "Evidence test booking", status: "open", maxPlayers: 1, currentPlayers: 1, players: [{ uid: String(userId), username: "Evidence Owner", joinedAt: now }], playerUids: [String(userId)], locationMode: "zone", venueConfirmedAt: now - 1_000, scheduledStartAt: now - 1_000, durationMinutes: 60, pricing: { perPlayer: 50, currency: "PKR" }, slotsA: [{ slotId: "a1", uid: String(userId), status: "confirmed" }], slotsB: [], createdAt: now - 10_000, updatedAt: now - 1_000 });
      const intentId = await ctx.db.insert("bookingIntents", { matchroomId: roomId, createdByUid: userId, side: "A", selectedSlots: [0], status: "confirmed", paymentStatus: "paid", heldStatus: "captured", heldReference: `hold:${String(roomId)}`, heldAmount: 50, pricing: { totalCost: 50, perPlayerCost: 50, currency: "PKR" }, createdAt: now - 2_000, updatedAt: now - 1_000 });
      await ctx.db.insert("walletTransactions", { userId, type: "hold_capture", amount: 50, status: "completed", reference: `capture:booking_intent:${String(intentId)}`, createdAt: now - 1_000 });
      return { userId, roomId };
    });
    const owner = t.withIdentity({ subject: "evidence-owner" });
    const unrelated = t.withIdentity({ subject: "evidence-unrelated" });
    const { ticketId } = await owner.mutation(api.support.createBookingSupportCase, { matchroomId: roomId, category: "other", details: "Please review this booking issue." });
    const storageId = await t.run(async (ctx) => {
      const storedId = await ctx.storage.store(new Blob([png(2, 2)], { type: "image/png" }));
      await ctx.db.insert("bookingSupportEvidence", { ticketId, storageId: storedId, uploaderId: userId, mimeType: "image/png", size: 24, width: 2, height: 2, createdAt: now });
      return storedId;
    });

    await expect(unrelated.mutation(api.support.beginBookingSupportEvidenceUpload, { ticketId, mimeType: "image/png", size: 10 })).rejects.toThrow(/Support case not found/i);
    await expect(owner.mutation(api.support.beginBookingSupportEvidenceUpload, { ticketId, mimeType: "image/png", size: 5 * 1024 * 1024 + 1 })).rejects.toThrow(/5 MB/i);
    let orphanReservationId: any;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const upload = await owner.mutation(api.support.beginBookingSupportEvidenceUpload, { ticketId, mimeType: "image/png", size: 100 });
      expect(upload.uploadId).toBeTruthy();
      expect(upload.uploadUrl).toBeTruthy();
      if (attempt === 0) orphanReservationId = upload.uploadId;
    }
    const orphanStorageId = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(100)], { type: "image/png" })));
    await owner.mutation(api.support.recordBookingSupportEvidenceStorage, { ticketId, uploadId: orphanReservationId, storageId: orphanStorageId });
    await expect(unrelated.query(api.storage.getFileUrl, { storageId: orphanStorageId })).rejects.toThrow(/case authorization/i);
    await expect(owner.mutation(api.support.beginBookingSupportEvidenceUpload, { ticketId, mimeType: "image/png", size: 100 })).rejects.toThrow(/retry limit/i);
    expect(await unrelated.query(api.support.getMyBookingSupportCase, { ticketId })).toBeNull();
    expect(await owner.query(api.support.getMyBookingSupportCase, { ticketId })).toMatchObject({ evidence: [{ mimeType: "image/png", width: 2, height: 2 }] });
    await expect(unrelated.query(api.storage.getFileUrl, { storageId })).rejects.toThrow(/case authorization/i);
    await expect(owner.query(api.storage.getFileUrl, { storageId })).rejects.toThrow(/case authorization/i);
    await expect(unrelated.query(api.storage.getFileUrls, { storageIds: [storageId] })).rejects.toThrow(/case authorization/i);
    await expect(unrelated.mutation(api.storage.deleteFile, { storageId })).rejects.toThrow(/case authorization/i);
    await expect(unrelated.query(api.storage.getFileMetadata, { storageId })).rejects.toThrow(/case authorization/i);
  });
});
