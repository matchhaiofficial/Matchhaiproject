import { describe, expect, test } from "vitest";
import { extractSteamIdOrVanity } from "../convex/externalApis";

describe("Steam profile input parsing", () => {
  test.each([
    ["76561198000000000", { type: "id", value: "76561198000000000" }],
    ["https://steamcommunity.com/profiles/76561198000000000", { type: "id", value: "76561198000000000" }],
    ["https://www.steamcommunity.com/id/m_ahmed", { type: "vanity", value: "m_ahmed" }],
    ["m_ahmed", { type: "vanity", value: "m_ahmed" }],
  ])("parses a supported public profile: %s", (input, expected) => {
    expect(extractSteamIdOrVanity(input)).toEqual(expected);
  });

  test.each([
    "https://steamcommunity.com/my",
    "https://steamcommunity.com/my/",
    "https://steamcommunity.com/profiles/1234",
    "https://steamcommunity.com/not-a-profile/path",
    "https://notsteamcommunity.com/id/looks-valid",
  ])("rejects a non-shareable or malformed Steam URL: %s", (input) => {
    expect(extractSteamIdOrVanity(input)).toBeNull();
  });
});
