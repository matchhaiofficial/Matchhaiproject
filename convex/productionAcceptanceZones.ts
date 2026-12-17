import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { createDefaultBranchOperatingHours, validateBranchOperatingHours } from "../constants/branchOperatingHours";

const PRODUCTION_CLOUD_URL = "https://graceful-ant-859.convex.cloud";
const PRODUCTION_SITE_URL = "https://graceful-ant-859.convex.site";
const SEED_ROOT = "production_acceptance_testing_2026_12";

const RESOURCE_INVENTORY = [
  { zoneNumber: 1, pcRegular: 18, pcPremium: 14, ps5: 7 },
  { zoneNumber: 2, pcRegular: 17, pcPremium: 13, ps5: 7 },
] as const;

function requireProductionDeployment() {
  if (process.env.MATCHHAI_ENV !== "production"
    || process.env.CONVEX_CLOUD_URL !== PRODUCTION_CLOUD_URL
    || process.env.CONVEX_SITE_URL !== PRODUCTION_SITE_URL) {
    throw new Error("Production acceptance fixture provisioning is available only on graceful-ant-859.");
  }
}

function zoneSeedSource(zoneNumber: number) {
  return `${SEED_ROOT}:zone:${zoneNumber}`;
}

function resourceSeedSource(zoneNumber: number, kind: "regular_pc" | "premium_pc" | "ps5", number: number) {
  return `${SEED_ROOT}:zone:${zoneNumber}:resource:${kind}:${String(number).padStart(2, "0")}`;
}

async function ensureResource(ctx: MutationCtx, input: {
  zoneId: Id<"zones">;
  branchId: string;
  zoneNumber: number;
  name: string;
  kind: "regular_pc" | "premium_pc" | "ps5";
  rate: number;
  capacity: number;
  number: number;
}) {
  const seedSource = resourceSeedSource(input.zoneNumber, input.kind, input.number);
  const existing = await ctx.db.query("zoneResources")
    .withIndex("by_seedSource", (q) => q.eq("seedSource", seedSource)).unique();
  const expected = {
    zoneId: input.zoneId,
    branchId: input.branchId,
    name: input.name,
    assetType: input.kind === "ps5" ? "console" : "pc",
    tier: input.kind === "regular_pc" ? "regular" : input.kind === "premium_pc" ? "premium" : "ps5",
    capacity: input.capacity,
    hourlyRate: input.rate,
    lifecycleStatus: "available" as const,
    isActive: true,
    seedSource,
  };
  if (existing) {
    if (existing.zoneId !== expected.zoneId || existing.branchId !== expected.branchId
      || existing.name !== expected.name || existing.assetType !== expected.assetType
      || existing.tier !== expected.tier || existing.capacity !== expected.capacity
      || existing.hourlyRate !== expected.hourlyRate || existing.lifecycleStatus !== "available"
      || existing.isActive !== true || existing.isDemo === true || existing.seedSource !== seedSource) {
      throw new Error("An acceptance fixture resource marker conflicts with its expected production record.");
    }
    return false;
  }
  const now = Date.now();
  await ctx.db.insert("zoneResources", {
    zoneId: expected.zoneId,
    branchId: expected.branchId,
    kind: "seat",
    name: expected.name,
    assetType: expected.assetType,
    tier: expected.tier,
    surface: input.kind === "ps5" ? "ps5" : "pc",
    roomLabel: input.kind === "ps5" ? "Acceptance Testing Console Room" : "Acceptance Testing PC Hall",
    lifecycleStatus: "available",
    isActive: true,
    isDemo: false,
    seedSource,
    capacity: expected.capacity,
    hourlyRate: expected.hourlyRate,
    createdAt: now,
    updatedAt: now,
  });
  return true;
}

async function ensureZone(ctx: MutationCtx, ownerId: Id<"users">, spec: typeof RESOURCE_INVENTORY[number]) {
  const now = Date.now();
  const zoneNumber = spec.zoneNumber;
  const seedSource = zoneSeedSource(zoneNumber);
  const branchId = `${SEED_ROOT}:branch:${zoneNumber}`;
  const zoneName = `Matchhai Acceptance Testing Gaming Zone ${zoneNumber}`;
  const branchName = `Acceptance Testing Branch ${zoneNumber}`;
  const existing = await ctx.db.query("zones")
    .withIndex("by_seedSource", (q) => q.eq("seedSource", seedSource)).unique();

  const branchPricing = {
    pc: {
      regular: { count: spec.pcRegular, price: 3 },
      premium: { count: spec.pcPremium, price: 5 },
    },
    console: { ps5: { count: spec.ps5, price1v1: 5, price2v2: 5 } },
  };
  const branch = {
    id: branchId,
    branchDisplayName: branchName,
    name: branchName,
    city: "Karachi",
    areaLabel: "Acceptance Testing",
    addressLine1: "Matchhai production acceptance fixture; not a public venue",
    supportsCs2: true,
    supportsFc25: true,
    supportsTekken8: true,
    pricing: branchPricing,
    notes: "Clearly labeled production acceptance-testing resources; PKR 3–5 per hour.",
    source: "production_acceptance_testing",
    isActive: true,
    isDemo: false,
    seedSource,
    resourceModelVersion: 1,
    operatingHours: createDefaultBranchOperatingHours(),
  };
  const zoneRecordOrId = existing ?? await ctx.db.insert("zones", {
    ownerUid: ownerId,
    name: zoneName,
    venueBrandName: zoneName,
    type: "gaming",
    status: "active",
    onboardingStep: 4,
    description: "ACCEPTANCE TESTING FIXTURE — not a real customer venue. Only use for Founder-approved production workflow verification.",
    address: branch.addressLine1,
    city: branch.city,
    notes: "This is a clearly identified acceptance-testing fixture.",
    isDemo: false,
    seedSource,
    games: ["cs2", "fc26", "tekken8"],
    branches: [branch],
    primaryBranch: {
      branchDisplayName: branchName,
      city: branch.city,
      areaLabel: branch.areaLabel,
      addressLine1: branch.addressLine1,
    },
    capacity: {
      pcSeats: spec.pcRegular + spec.pcPremium,
      consoleSeats: spec.ps5 * 2,
      consolePlatform: "PS5",
    },
    pricing: branchPricing,
    defaultPricing: { hourlyRate: 3, currency: "PKR" },
    approvedAt: now,
    migration: { status: "succeeded", perBranchSeatModel: true, resourceModelVersion: 1,
      migratedAt: now, branchCount: 1, resourceCount: spec.pcRegular + spec.pcPremium + spec.ps5 },
    createdAt: now,
    updatedAt: now,
  });
  const zoneId = (existing ? existing._id : zoneRecordOrId) as Id<"zones">;
  if (existing) {
    const existingBranch = existing.branches?.[0];
    const pricingMatches = existingBranch?.pricing?.pc?.regular?.count === spec.pcRegular
      && existingBranch?.pricing?.pc?.regular?.price === 3
      && existingBranch?.pricing?.pc?.premium?.count === spec.pcPremium
      && existingBranch?.pricing?.pc?.premium?.price === 5
      && existingBranch?.pricing?.console?.ps5?.count === spec.ps5
      && existingBranch?.pricing?.console?.ps5?.price1v1 === 5
      && existingBranch?.pricing?.console?.ps5?.price2v2 === 5;
    if (existing.ownerUid !== ownerId || existing.name !== zoneName || existing.status !== "active"
      || existing.isDemo === true || !Array.isArray(existing.branches) || existing.branches.length !== 1
      || String(existingBranch?.id) !== branchId || existingBranch?.isActive !== true
      || existingBranch?.isDemo === true || existingBranch?.seedSource !== seedSource
      || !pricingMatches || validateBranchOperatingHours(existingBranch?.operatingHours)) {
      throw new Error("An acceptance fixture zone marker conflicts with an existing production zone.");
    }
  }

  let resourcesCreated = 0;
  for (let number = 1; number <= spec.pcRegular; number += 1) {
    if (await ensureResource(ctx, { zoneId, branchId, zoneNumber, number,
      name: `Acceptance Regular PC ${String(number).padStart(2, "0")}`, kind: "regular_pc", rate: 3, capacity: 1 })) {
      resourcesCreated += 1;
    }
  }
  for (let number = 1; number <= spec.pcPremium; number += 1) {
    if (await ensureResource(ctx, { zoneId, branchId, zoneNumber, number,
      name: `Acceptance Premium PC ${String(number).padStart(2, "0")}`, kind: "premium_pc", rate: 5, capacity: 1 })) {
      resourcesCreated += 1;
    }
  }
  for (let number = 1; number <= spec.ps5; number += 1) {
    if (await ensureResource(ctx, { zoneId, branchId, zoneNumber, number,
      name: `Acceptance PS5 ${String(number).padStart(2, "0")}`, kind: "ps5", rate: 5, capacity: 2 })) {
      resourcesCreated += 1;
    }
  }

  const auditRows = await ctx.db.query("zoneAuditEvents")
    .withIndex("by_zoneId_action_createdAt", (q) => q.eq("zoneId", String(zoneId)).eq("action", "provisioned"))
    .take(5);
  const hasAudit = auditRows.some((row) => row.module === "production_acceptance_fixture"
    && row.details?.provisioningKey === seedSource);
  if (!hasAudit) {
    await ctx.db.insert("zoneAuditEvents", {
      zoneId: String(zoneId), module: "production_acceptance_fixture", action: "provisioned",
      actorUid: String(ownerId), actorLabel: "Production acceptance fixture provisioner",
      targetType: "zone", targetId: String(zoneId), summary: "Provisioned labeled production acceptance testing venue and resource inventory.",
      details: { provisioningKey: seedSource, branchId, resourceCount: spec.pcRegular + spec.pcPremium + spec.ps5,
        createdResources: resourcesCreated, pricingPkrPerHour: { regularPc: 3, premiumPc: 5, ps5: 5 } },
      createdAt: now,
    });
  }
  return { zoneId, zoneNumber, resourcesCreated,
    resourceCount: spec.pcRegular + spec.pcPremium + spec.ps5 };
}

/** Internal, production-only, atomic and idempotent fixture provisioning. Never creates users or financial/KYC records. */
export const provisionProductionAcceptanceZones = internalMutation({
  args: { ownerId: v.id("users") },
  returns: v.object({ alreadyProvisioned: v.boolean(), zones: v.array(v.object({
    zoneId: v.id("zones"), zoneNumber: v.number(), resourcesCreated: v.number(), resourceCount: v.number(),
  })) }),
  handler: async (ctx, args) => {
    requireProductionDeployment();
    const owner = await ctx.db.get(args.ownerId);
    if (!owner || owner.accountType !== "zone" || owner.isDemo === true || owner.accountStatus === "suspended"
      || owner.phoneOtpVerified !== true || owner.kycVerificationStatus !== "verified") {
      throw new Error("A genuine active Zone account with verified phone OTP and completed identity verification is required.");
    }
    const existingOwnerZones = await ctx.db.query("zones")
      .withIndex("by_ownerUid", (q) => q.eq("ownerUid", args.ownerId)).take(3);
    if (existingOwnerZones.length > 2) throw new Error("Production acceptance fixture ownership is ambiguous.");
    const markedZoneCount = existingOwnerZones.filter((zone) => zone.seedSource?.startsWith(`${SEED_ROOT}:zone:`)).length;
    if (existingOwnerZones.some((zone) => !zone.seedSource?.startsWith(`${SEED_ROOT}:zone:`))) {
      throw new Error("Use a production acceptance owner without an existing business venue.");
    }
    if (markedZoneCount > 2) throw new Error("Production acceptance fixture ownership is ambiguous.");

    const zones = [];
    for (const spec of RESOURCE_INVENTORY) zones.push(await ensureZone(ctx, args.ownerId, spec));
    return { alreadyProvisioned: zones.every((zone) => zone.resourcesCreated === 0), zones };
  },
});
