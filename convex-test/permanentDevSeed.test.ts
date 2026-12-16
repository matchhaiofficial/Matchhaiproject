import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { afterEach, expect, test, vi } from "vitest";
import { api, components } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

afterEach(() => vi.unstubAllEnvs());

test("protected permanent dev fixture seeds approved inventory and CS2 scenarios without financial history", async () => {
  vi.stubEnv("MATCHHAI_ENV", "development");
  vi.stubEnv("DEMO_SEED_ENABLED", "true");
  vi.stubEnv("MATCHHAI_PERMANENT_DEV_SEED_TARGET", "hip-newt-300");
  vi.stubEnv("DEMO_SEED_KEY", "synthetic-dev-seed-key-for-test-only");
  const t = convexTest(schema, modules);
  betterAuthTest.register(t);
  const roster = [
    { kind: "super_admin" as const, ordinal: 1 },
    { kind: "zone_admin" as const, ordinal: 2 }, { kind: "zone_admin" as const, ordinal: 3 },
    ...Array.from({ length: 6 }, (_, index) => ({ kind: "player" as const, ordinal: index + 4 })),
  ].map((item) => ({ ...item, email: `fixture-${item.ordinal}@matchhai.demo`, fullName: `Fixture ${item.ordinal}`, username: `fixture_${item.ordinal}` }));
  const authUsers = new Map<string, string>();
  for (const account of roster) {
    const authUser = await t.mutation(components.betterAuth.adapter.create, { input: { model: "user", data: {
      email: account.email, name: account.fullName, emailVerified: true, createdAt: 1, updatedAt: 1,
    } } });
    authUsers.set(account.email, String(authUser._id));
  }
  const legacyRows = await t.run(async (ctx) => {
    const account = roster.find((row) => row.kind === "zone_admin" && row.ordinal === 3)!;
    const ownerUid = await ctx.db.insert("users", { authId: authUsers.get(account.email)!, email: account.email,
      fullName: account.fullName, username: account.username, usernameLower: account.username,
      accountType: "zone", isOnline: false, isDemo: true, seedSource: "permanent_dev_manual_qa_2026",
      walletBalance: 0, walletHeldBalance: 0, createdAt: 1, updatedAt: 1 });
    const zoneId = await ctx.db.insert("zones", { ownerUid, name: "Legacy QA zone", venueBrandName: "Legacy QA zone",
      status: "active", type: "gaming", games: ["cs2"], isDemo: true, seedSource: "permanent_dev_manual_qa_2026",
      branches: [{ branchId: "manual_qa_branch_2", branchDisplayName: "Existing manual QA branch", city: "Karachi" }],
      createdAt: 1, updatedAt: 1 });
    const resourceId = await ctx.db.insert("zoneResources", { zoneId, branchId: "manual_qa_branch_2", kind: "pc",
      name: "Existing manual QA resource", assetType: "pc", tier: "regular", lifecycleStatus: "available",
      isActive: true, isDemo: false, hourlyRate: 9, createdAt: 1, updatedAt: 1 });
    const sameBranchResourceId = await ctx.db.insert("zoneResources", { zoneId, branchId: "manual-qa-branch-2", kind: "pc",
      name: "Existing same-branch manual QA resource", assetType: "pc", tier: "regular", lifecycleStatus: "available",
      isActive: true, isDemo: false, hourlyRate: 11, createdAt: 1, updatedAt: 1 });
    return { zoneId, resourceId, sameBranchResourceId };
  });
  const result = await t.mutation(api.permanentDevSeed.seedManualQaData, { seedKey: "synthetic-dev-seed-key-for-test-only", accounts: roster });
  expect(result).toMatchObject({ accounts: 9, superAdmins: 1, zoneAdmins: 2, players: 6, zones: 2, resources: 76,
    pricingRules: 4, teams: 2, bookings: 1, matchrooms: 1, challenges: 1, walletTransactions: 0, tournaments: 0 });
  const state = await t.run(async (ctx) => ({
    zones: await ctx.db.query("zones").collect(), resources: await ctx.db.query("zoneResources").collect(),
    players: await ctx.db.query("users").collect(), teams: await ctx.db.query("teams").collect(),
    bookings: await ctx.db.query("bookingRequests").collect(), rooms: await ctx.db.query("matchrooms").collect(),
    challenges: await ctx.db.query("teamChallenges").collect(), wallet: await ctx.db.query("walletTransactions").collect(),
  }));
  expect(state.zones.filter((row) => row.isDemo && row.seedSource === "permanent_dev_manual_qa_2026")).toHaveLength(2);
  const fixtureResources = state.resources.filter((row) => row.isDemo && row.seedSource?.startsWith("permanent_dev_manual_qa_2026:"));
  expect(fixtureResources.filter((row) => row.tier === "regular")).toHaveLength(35);
  expect(fixtureResources.filter((row) => row.tier === "premium")).toHaveLength(27);
  expect(fixtureResources.filter((row) => row.tier === "ps5")).toHaveLength(14);
  expect(fixtureResources.every((row) => [3, 5].includes(Number(row.hourlyRate)))).toBe(true);
  expect(state.zones.every((zone) => {
    const fixtureBranch = zone.branches?.find((branch: any) => String(branch.branchId).startsWith("manual-qa-branch-"));
    return fixtureBranch?.operatingHours?.timezone === "Asia/Karachi"
      && fixtureBranch?.operatingHours?.weekly?.length === 7
      && fixtureBranch?.operatingHours?.weekly?.every((day: any) => day.openTime === "12:00" && day.closeTime === "23:30")
      && fixtureBranch?.operatingHours?.exceptions?.length === 0;
  })).toBe(true);
  const fixturePlayers = state.players.filter((row) => row.seedSource === "permanent_dev_manual_qa_2026" && row.accountType === "player");
  expect(fixturePlayers).toHaveLength(6);
  expect(fixturePlayers.every((row) => row.playsCs2 === true)).toBe(true);
  expect(state.teams.filter((row) => row.game === "cs2")).toHaveLength(2);
  expect(state.bookings).toHaveLength(1);
  expect(state.rooms).toHaveLength(1);
  expect(state.challenges).toHaveLength(1);
  expect(state.wallet).toHaveLength(0);
  const preservedZone = state.zones.find((row) => row._id === legacyRows.zoneId)!;
  expect(preservedZone.branches).toEqual(expect.arrayContaining([
    expect.objectContaining({ branchId: "manual_qa_branch_2", branchDisplayName: "Existing manual QA branch" }),
    expect.objectContaining({ branchId: "manual-qa-branch-2", branchDisplayName: "DHA Branch" }),
  ]));
  expect(state.resources.find((row) => row._id === legacyRows.resourceId)).toMatchObject({
    branchId: "manual_qa_branch_2", isDemo: false, hourlyRate: 9, lifecycleStatus: "available",
  });
  expect(state.resources.find((row) => row._id === legacyRows.sameBranchResourceId)).toMatchObject({
    branchId: "manual-qa-branch-2", isDemo: false, hourlyRate: 11, lifecycleStatus: "available",
  });

  const protectedResourceId = fixtureResources.find((row) => row.assetType === "pc" && row.tier === "regular")!._id;
  await t.run((ctx) => ctx.db.patch(protectedResourceId, { isDemo: false, seedSource: undefined }));
  const rerun = await t.mutation(api.permanentDevSeed.seedManualQaData, {
    seedKey: "synthetic-dev-seed-key-for-test-only", accounts: roster,
  });
  expect(rerun.resources).toBe(76);
  const protectedResource = await t.run((ctx) => ctx.db.get(protectedResourceId));
  expect(protectedResource).toMatchObject({ isDemo: false });
  expect(protectedResource?.seedSource).toBeUndefined();
  expect(await t.run((ctx) => ctx.db.query("zoneResources").collect()
    .then((rows) => rows.filter((row) => row.isDemo === true && row.seedSource?.startsWith("permanent_dev_manual_qa_2026:")).length))).toBe(76);
});
