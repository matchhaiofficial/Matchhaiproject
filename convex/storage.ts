import { query, mutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";

async function assertNotBookingSupportEvidence(ctx: MutationCtx | QueryCtx, storageId: Id<"_storage">) {
  const evidence = await ctx.db.query("bookingSupportEvidence")
    .withIndex("by_storageId", (q: any) => q.eq("storageId", storageId))
    .first();
  const reservation = await ctx.db.query("bookingSupportEvidenceUploads")
    .withIndex("by_storageId", (q: any) => q.eq("storageId", storageId))
    .first();
  if (evidence || reservation) throw new Error("Booking Support evidence requires case authorization.");
}

// ============================================
// FILE STORAGE
// ============================================

// Generate upload URL
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    return await ctx.storage.generateUploadUrl();
  },
});

// Get file URL by storage ID
export const getFileUrl = query({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    await assertNotBookingSupportEvidence(ctx, args.storageId);
    return await ctx.storage.getUrl(args.storageId);
  },
});

// Get multiple file URLs
export const getFileUrls = query({
  args: { storageIds: v.array(v.id("_storage")) },
  handler: async (ctx, args) => {
    for (const storageId of args.storageIds) await assertNotBookingSupportEvidence(ctx, storageId);
    const urls = await Promise.all(
      args.storageIds.map(async (id) => ({
        storageId: id,
        url: await ctx.storage.getUrl(id),
      }))
    );
    return urls;
  },
});

// Delete file
export const deleteFile = mutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    await assertNotBookingSupportEvidence(ctx, args.storageId);
    await ctx.storage.delete(args.storageId);
    return true;
  },
});

// Get file metadata
export const getFileMetadata = query({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    await assertNotBookingSupportEvidence(ctx, args.storageId);
    const metadata = await ctx.db.system.get(args.storageId);
    return metadata;
  },
});
