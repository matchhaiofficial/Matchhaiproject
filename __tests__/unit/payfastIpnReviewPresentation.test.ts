import { getPayFastIpnReviewEmptyDescription } from "../../src/features/payments/payfastIpnReviewPresentation";

describe("PayFast callback review empty-state copy", () => {
  it("describes the needs-review queue as stored evidence, not an accepted payment", () => {
    const description = getPayFastIpnReviewEmptyDescription("needs_review");

    expect(description).toContain("Durably stored callback evidence");
    expect(description).toContain("awaiting review");
    expect(description).not.toMatch(/payment (?:accepted|confirmed|successful)/i);
  });

  it("describes the conflict queue separately", () => {
    expect(getPayFastIpnReviewEmptyDescription("conflict")).toContain("conflicting evidence");
  });
});
