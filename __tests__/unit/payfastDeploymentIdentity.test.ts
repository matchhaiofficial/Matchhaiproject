import { isPayFastSandboxPreparationEnabled } from "../../convex/paymentModel";

const base = {
  MATCHHAI_ENV: "development",
  PAYFAST_HOSTED_CHECKOUT_ENABLED: "1",
  PAYFAST_ENV: "sandbox",
  MATCHHAI_SYNTHETIC_DATA_RESET_ENABLED: "0",
  PAYFAST_OPEN_011_PRODUCTION_AUTHORIZED: "0",
  PAYFAST_PRODUCTION_TOKEN_REQUEST_ENABLED: "0",
  PAYFAST_PRODUCTION_IPN_ENABLED: "0",
};

describe("PayFast sandbox deployment identity", () => {
  it("accepts only the exact hosted Convex development identity", () => {
    expect(isPayFastSandboxPreparationEnabled({
      ...base,
      CONVEX_CLOUD_URL: "https://ardent-lynx-28.convex.cloud",
      CONVEX_SITE_URL: "https://ardent-lynx-28.convex.site",
    })).toBe(true);
  });

  it.each([
    ["deployment label only", { CONVEX_DEPLOYMENT: "dev:ardent-lynx-28" }],
    ["wrong cloud URL", { CONVEX_CLOUD_URL: "https://other.convex.cloud", CONVEX_SITE_URL: "https://ardent-lynx-28.convex.site" }],
    ["wrong site URL", { CONVEX_CLOUD_URL: "https://ardent-lynx-28.convex.cloud", CONVEX_SITE_URL: "https://other.convex.site" }],
    ["production payment gate", { CONVEX_CLOUD_URL: "https://ardent-lynx-28.convex.cloud", CONVEX_SITE_URL: "https://ardent-lynx-28.convex.site", PAYFAST_PRODUCTION_IPN_ENABLED: "1" }],
  ])("fails closed for %s", (_label, override) => {
    expect(isPayFastSandboxPreparationEnabled({ ...base, ...override })).toBe(false);
  });
});
