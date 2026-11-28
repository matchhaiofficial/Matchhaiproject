import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

function futureDate(daysAhead: number) {
  const value = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return value.toISOString().slice(0, 10);
}

async function availabilityFixture() {
  const t = convexTest(schema, modules);
  const fixture = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {
      authId: "availability_actor",
      email: "availability_actor@example.test",
      fullName: "Availability Actor",
      username: "availability_actor",
      usernameLower: "availability_actor",
      accountType: "player",
      isOnline: false,
      isVerified: true,
      kycVerificationStatus: "verified",
      walletBalance: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    const createZone = async (name: string) => await ctx.db.insert("zones", {
      ownerUid: userId,
      name,
      venueBrandName: name,
      city: "Karachi",
      status: "active",
      games: { supportsFc26: true },
      pricing: { console: { ps5: { price1v1: 100, price2v2: 100 } } },
      primaryBranch: { branchDisplayName: "Main Branch", city: "Karachi", areaLabel: "Gulshan" },
      branches: [{
        id: "main",
        branchDisplayName: "Main Branch",
        city: "Karachi",
        areaLabel: "Gulshan",
        pricing: { console: { ps5: { price1v1: 100, price2v2: 100 } } },
      }],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    const selectedZoneId = await createZone("Preferred Venue");
    const availableZoneId = await createZone("Available Alternative");
    const unavailableZoneId = await createZone("Full Alternative");
    await ctx.db.insert("zoneResources", {
      zoneId: availableZoneId,
      branchId: "main",
      kind: "console",
      name: "PS5 1",
      assetType: "console",
      tier: "ps5",
      surface: "1v1",
      lifecycleStatus: "available",
      isActive: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    return { selectedZoneId, availableZoneId, unavailableZoneId };
  });
  return { t, ...fixture };
}

const resourceOption = {
  key: "console:ps5",
  assetType: "console",
  tier: "ps5",
  surface: "1v1",
};

describe("bounded matchroom availability search", () => {
  test("returns same-city branch availability for the exact category and duration", async () => {
    const f = await availabilityFixture();
    const result = await f.t.withIdentity({ subject: "availability_actor" }).query(
      api.matchrooms.findAlternativeRateLocations,
      {
        zoneId: f.selectedZoneId,
        candidateZoneIds: [f.selectedZoneId, f.availableZoneId, f.unavailableZoneId],
        game: "fc26",
        scheduledDate: futureDate(8),
        scheduledTime: "16:00",
        durationMinutes: 120,
        option: resourceOption,
      },
    );

    expect(result).toHaveLength(2);
    expect(result.map((candidate) => candidate.available)).toEqual([true, false]);
    expect(result[0]).toMatchObject({ venueName: "Available Alternative", branchName: "Main Branch", availableCount: 1, requiredCount: 1 });
    expect(result[1]).toMatchObject({ venueName: "Full Alternative", availableCount: 0, requiredCount: 1 });
  });

  test("returns only available nearby starts in a five-date bounded window", async () => {
    const f = await availabilityFixture();
    await f.t.run(async (ctx) => {
      await ctx.db.insert("zoneResources", {
        zoneId: f.selectedZoneId,
        branchId: "main",
        kind: "console",
        name: "Preferred PS5",
        assetType: "console",
        tier: "ps5",
        surface: "1v1",
        lifecycleStatus: "available",
        isActive: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    });
    const date = futureDate(8);
    const result = await f.t.withIdentity({ subject: "availability_actor" }).query(
      api.matchrooms.findAvailableRateSlots,
      {
        zoneId: f.selectedZoneId,
        branchId: "main",
        game: "fc26",
        scheduledDate: date,
        preferredTime: "16:00",
        durationMinutes: 120,
        option: resourceOption,
      },
    );

    expect(result).toHaveLength(5);
    expect(result[0]?.scheduledDate).toBe(date);
    expect(result[0]?.availableTimes).toEqual(["14:00", "15:00", "16:00", "17:00", "18:00"]);
    expect(result.every((day) => day.availableTimes.length <= 5)).toBe(true);
  });
});
