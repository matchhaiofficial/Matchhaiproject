import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

afterEach(() => vi.unstubAllEnvs());

function setProductionEnvironment() {
  vi.stubEnv("MATCHHAI_ENV", "production");
  vi.stubEnv("CONVEX_CLOUD_URL", "https://graceful-ant-859.convex.cloud");
  vi.stubEnv("CONVEX_SITE_URL", "https://graceful-ant-859.convex.site");
}

async function createOwner(t: ReturnType<typeof convexTest>, verified = true) {
  return t.run((ctx) => ctx.db.insert("users", {
    email: "verified-zone-owner@example.test",
    fullName: "Verified Zone Owner",
    username: "verified_zone_owner",
    usernameLower: "verified_zone_owner",
    accountType: "zone",
    isOnline: false,
    phoneOtpVerified: verified,
    phoneValidated: verified,
    kycVerificationStatus: verified ? "verified" : "not_started",
    createdAt: 1,
    updatedAt: 1,
  }));
}

describe("production acceptance zone provisioning", () => {
  test("requires a real verified Zone owner and production target", async () => {
    setProductionEnvironment();
    const t = convexTest(schema, modules);
    const unverifiedOwner = await createOwner(t, false);
    await expect(t.mutation(internal.productionAcceptanceZones.provisionProductionAcceptanceZones, {
      ownerId: unverifiedOwner,
    })).rejects.toThrow(/verified phone OTP and completed identity verification/);

    vi.stubEnv("CONVEX_CLOUD_URL", "https://wrong-deployment.convex.cloud");
    const verifiedOwner = await createOwner(t);
    await expect(t.mutation(internal.productionAcceptanceZones.provisionProductionAcceptanceZones, {
      ownerId: verifiedOwner,
    })).rejects.toThrow(/only on graceful-ant-859/);
  });

  test("creates the approved inventory atomically, audits it, and is idempotent", async () => {
    setProductionEnvironment();
    const t = convexTest(schema, modules);
    const ownerId = await createOwner(t);
    const provision = () => t.mutation(internal.productionAcceptanceZones.provisionProductionAcceptanceZones, { ownerId });

    const first = await provision();
    expect(first.alreadyProvisioned).toBe(false);
    expect(first.zones.map((zone) => zone.resourceCount)).toEqual([39, 37]);
    expect(first.zones.reduce((total, zone) => total + zone.resourcesCreated, 0)).toBe(76);

    const [zones, resources, audits] = await t.run(async (ctx) => Promise.all([
      ctx.db.query("zones").collect(),
      ctx.db.query("zoneResources").collect(),
      ctx.db.query("zoneAuditEvents").collect(),
    ]));
    expect(zones).toHaveLength(2);
    expect(resources).toHaveLength(76);
    expect(audits).toHaveLength(2);
    expect(zones.every((zone) => zone.status === "active" && zone.isDemo === false)).toBe(true);
    expect(zones.every((zone) => zone.branches[0]?.operatingHours?.weekly?.length === 7)).toBe(true);
    expect(resources.filter((resource) => resource.tier === "regular")).toHaveLength(35);
    expect(resources.filter((resource) => resource.tier === "premium")).toHaveLength(27);
    expect(resources.filter((resource) => resource.tier === "ps5")).toHaveLength(14);
    expect(resources.filter((resource) => resource.hourlyRate === 3)).toHaveLength(35);
    expect(resources.filter((resource) => resource.hourlyRate === 5)).toHaveLength(41);

    const retry = await provision();
    expect(retry.alreadyProvisioned).toBe(true);
    expect(retry.zones.every((zone) => zone.resourcesCreated === 0)).toBe(true);
    expect(await t.run((ctx) => ctx.db.query("zoneResources").collect())).toHaveLength(76);
    expect(await t.run((ctx) => ctx.db.query("zoneAuditEvents").collect())).toHaveLength(2);
  });
});
