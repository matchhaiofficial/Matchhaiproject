import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { describe, expect, test } from "vitest";
import { api, components } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";
import { retryRegistrationAuthOperation } from "../src/utils/registrationAuth";

describe("registration with optional gaming accounts", () => {
  test.each([
    { label: "neither", steam: undefined, faceit: undefined },
    { label: "Steam only", steam: "https://steamcommunity.com/id/steam-only", faceit: undefined },
    { label: "FACEIT only", steam: undefined, faceit: "https://www.faceit.com/en/players/faceit-only" },
    { label: "both", steam: "https://steamcommunity.com/id/both", faceit: "https://www.faceit.com/en/players/both" },
  ])("creates and completes a profile when linking $label", async ({ label, steam, faceit }) => {
    const t = convexTest(schema, modules);
    betterAuthTest.register(t);
    const now = Date.now();
    const authUser = await t.mutation(components.betterAuth.adapter.create, {
      input: {
        model: "user",
        data: {
          name: `Registration ${label}`,
          email: `registration-${label.toLowerCase().replace(/\s+/g, "-")}@example.test`,
          emailVerified: true,
          createdAt: now,
          updatedAt: now,
        },
      },
    });
    const authId = String(authUser._id);
    const phoneSuffix: Record<string, string> = { neither: "01", "Steam only": "02", "FACEIT only": "03", both: "04" };
    const phone = `+9230012345${phoneSuffix[label]}`;
    const phoneHashBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(phone));
    const phoneHash = Array.from(new Uint8Array(phoneHashBytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
    await t.run(async (ctx) => {
      await ctx.db.insert("phoneVerifications", {
        phoneHash,
        phoneMasked: `${phone.slice(0, 5)}******${phone.slice(-2)}`,
        otpHash: "fixture-hash-only",
        status: "verified",
        attempts: 1,
        resendCount: 1,
        provider: "veevotech",
        expiresAt: now + 24 * 60 * 60 * 1000,
        createdAt: now - 1_000,
        updatedAt: now - 1_000,
      });
    });
    const session = await t.mutation(components.betterAuth.adapter.create, {
      input: {
        model: "session",
        data: {
          userId: authId,
          token: `registration-session-${label.toLowerCase().replace(/\s+/g, "-")}`,
          expiresAt: now + 60_000,
          createdAt: now,
          updatedAt: now,
        },
      },
    });
    const owner = t.withIdentity({
      subject: authId,
      sessionId: String(session._id),
      email: `registration-${label.toLowerCase().replace(/\s+/g, "-")}@example.test`,
      emailVerified: true,
    });
    const createProfileArgs = {
      authId,
      email: `registration-${label.toLowerCase().replace(/\s+/g, "-")}@example.test`,
      fullName: `Registration ${label}`,
      username: `registration_${label.toLowerCase().replace(/\s+/g, "_")}`,
      usernameLower: `registration_${label.toLowerCase().replace(/\s+/g, "_")}`,
      phone,
      phoneOtpVerified: true,
      accountType: "player",
    } as const;
    let authBridgeAttempts = 0;
    const userId = await retryRegistrationAuthOperation(
      async () => {
        authBridgeAttempts += 1;
        // Immediately after sign-up, the app may still hold its anonymous
        // Convex client until the Better Auth session effect propagates.
        return label === "neither" && authBridgeAttempts === 1
          ? t.mutation(api.users.create, createProfileArgs)
          : owner.mutation(api.users.create, createProfileArgs);
      },
      [0, 1],
    );
    if (label === "neither") expect(authBridgeAttempts).toBe(2);
    const recoveredUserId = await owner.mutation(api.users.create, createProfileArgs);
    expect(recoveredUserId).toBe(userId);

    if (steam || faceit) {
      await owner.mutation(api.users.saveOnboardingStep3, {
        userId,
        ...(steam ? { steamProfileUrl: steam } : {}),
        ...(faceit ? { faceitProfileUrl: faceit } : {}),
      });
    }
    await owner.mutation(api.users.completeOnboarding, { userId });

    const profile = await t.run((ctx) => ctx.db.get(userId));
    expect(profile).toMatchObject({
      authId,
      accountType: "player",
      onboardingCompleted: true,
      ...(steam ? { steamProfileUrl: steam } : {}),
      ...(faceit ? { faceitProfileUrl: faceit } : {}),
    });
    expect(profile?.kycVerificationStatus).toBe("not_started");

    if (label === "neither") {
      const incompleteAuthUser = await t.mutation(components.betterAuth.adapter.create, {
        input: {
          model: "user",
          data: {
            name: "Incomplete phone registration",
            email: "registration-incomplete-phone@example.test",
            emailVerified: true,
            createdAt: now,
            updatedAt: now,
          },
        },
      });
      const incompleteAuthId = String(incompleteAuthUser._id);
      const incompleteSession = await t.mutation(components.betterAuth.adapter.create, {
        input: {
          model: "session",
          data: {
            userId: incompleteAuthId,
            token: "registration-session-incomplete-phone",
            expiresAt: now + 60_000,
            createdAt: now,
            updatedAt: now,
          },
        },
      });
      const incompleteOwner = t.withIdentity({
        subject: incompleteAuthId,
        sessionId: String(incompleteSession._id),
        email: "registration-incomplete-phone@example.test",
        emailVerified: true,
      });
      await expect(incompleteOwner.mutation(api.users.create, {
        authId: incompleteAuthId,
        email: "registration-incomplete-phone@example.test",
        fullName: "Incomplete phone registration",
        username: "incomplete_phone",
        usernameLower: "incomplete_phone",
        phone: null,
        accountType: "player",
      })).rejects.toThrow("verify your phone");
    }
  });
});
