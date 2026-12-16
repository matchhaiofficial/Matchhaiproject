import { resolveDiditCallbackUrl } from "../../convex/diditCallback";

describe("Didit callback scheme routing", () => {
  const base = {
    configuredCallbackUrl: "matchhai://",
    defaultAppScheme: "matchhai",
    allowedCallbackSchemes: "matchhai,matchhai-qa",
  };

  it("keeps the configured public callback when the caller omits a scheme", () => {
    expect(resolveDiditCallbackUrl(base)).toBe("matchhai://");
  });

  it("routes a verified caller to its explicitly allowed app scheme", () => {
    expect(resolveDiditCallbackUrl({ ...base, requestedCallbackScheme: "matchhai-qa" }))
      .toBe("matchhai-qa://");
  });

  it.each(["https", "javascript", "matchhai-qa://evil.test", "../matchhai"])(
    "rejects unapproved or malformed callback scheme %s",
    (requestedCallbackScheme) => {
      expect(() => resolveDiditCallbackUrl({ ...base, requestedCallbackScheme }))
        .toThrow(/callback scheme is unavailable/i);
    },
  );

  it("normalizes the old verification-required path to the configured app scheme", () => {
    expect(resolveDiditCallbackUrl({
      configuredCallbackUrl: "matchhai://auth/verification-required",
      defaultAppScheme: "matchhai",
    })).toBe("matchhai://");
  });
});
