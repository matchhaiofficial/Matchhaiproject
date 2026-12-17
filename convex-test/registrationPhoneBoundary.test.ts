import { afterEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

describe("registration phone validation without external reputation services", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([
    { accountType: "player" as const, username: "player_test" },
    { accountType: "zone" as const, username: undefined },
  ])("keeps OTP ownership mandatory for $accountType signup", async ({ accountType, username }) => {
    vi.stubEnv("SKIP_PHONE_OTP", "0");
    const fetch = vi.fn(async () => {
      throw new Error("Registration must not call an external phone validation service");
    });
    vi.stubGlobal("fetch", fetch);
    const t = convexTest(schema, modules);

    await expect(
      t.action(api.users.validateRegistrationIdentity, {
        email: `${accountType}@example.test`,
        phone: "03001234567",
        username,
        accountType,
      }),
    ).rejects.toThrow(/verify your phone/i);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects malformed or non-Pakistani phone numbers before OTP or provider work", async () => {
    vi.stubEnv("SKIP_PHONE_OTP", "0");
    const fetch = vi.fn(async () => {
      throw new Error("Registration must not call an external phone validation service");
    });
    vi.stubGlobal("fetch", fetch);
    const t = convexTest(schema, modules);

    await expect(
      t.action(api.users.validateRegistrationIdentity, {
        email: "player@example.test",
        phone: "+1 202 555 0100",
        username: "player_test",
        accountType: "player",
      }),
    ).rejects.toThrow(/Pakistani mobile number/i);
    expect(fetch).not.toHaveBeenCalled();
  });
});
