import { configuredPayFastSandboxMerchantId, payFastSandboxAttemptMerchantId } from "../../convex/payfastSandboxMerchant";

describe("PayFast sandbox merchant isolation", () => {
  test("allows only the two explicitly approved sandbox merchant IDs", () => {
    expect(configuredPayFastSandboxMerchantId({ PAYFAST_SANDBOX_MERCHANT_ID: "102" })).toBe("102");
    expect(configuredPayFastSandboxMerchantId({ PAYFAST_SANDBOX_MERCHANT_ID: "14833" })).toBe("14833");
    expect(configuredPayFastSandboxMerchantId({ PAYFAST_SANDBOX_MERCHANT_ID: "999" })).toBeNull();
  });

  test("snapshots each explicit MID and treats legacy attempts as assigned MID 14833", () => {
    expect(payFastSandboxAttemptMerchantId(undefined)).toBe("14833");
    expect(payFastSandboxAttemptMerchantId("102")).toBe("102");
    expect(payFastSandboxAttemptMerchantId("999")).toBeNull();
  });
});
