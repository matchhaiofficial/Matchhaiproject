import { readFileSync } from "node:fs";
import { join } from "node:path";

const mockGetSession = jest.fn();
const mockConvexMutation = jest.fn();

jest.mock("../../src/lib/convex", () => ({
  convex: { mutation: (...args: unknown[]) => mockConvexMutation(...args) },
}));

jest.mock("../../src/lib/auth-client", () => ({
  authClient: { getSession: (...args: unknown[]) => mockGetSession(...args) },
}));

import {
  getAdminPayments,
  getAdminPaymentsPage,
  getDashboardSummary,
  getEasypaisaTransactions,
  getPaymentDetailByOrderRefNum,
  getPayFastIpnReviewPage,
  getZoneFinanceSummaries,
  getZoneWithdrawalPayoutDetails,
  getZoneWithdrawalRequests,
  getZoneWithdrawalRequestsPage,
} from "../../src/services/convex/superAdminService";
import { updateIntentPaymentStatus } from "../../src/services/convex/bookingService";

describe("Super Admin service error logging", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetSession.mockResolvedValue({ data: { session: { token: "test-session-token" } } });
  });

  it("never passes raw exception objects from payment-facing services to console.error", () => {
    for (const sourcePath of [
      "src/services/convex/superAdminService.ts",
      "src/services/convex/bookingService.ts",
      "src/services/convex/matchService.ts",
      "src/services/convex/zoneService.ts",
    ]) {
      const source = readFileSync(join(process.cwd(), sourcePath), "utf8");
      expect(source).not.toMatch(/console\.error\([^;]*,\s*(?:error|e)\s*\);/s);
    }
  });

  it("does not log raw Convex errors or provider text", async () => {
    const rawProviderText = "provider response contained private-token-value";
    const backendError = new Error(rawProviderText);
    mockConvexMutation.mockRejectedValue(backendError);
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);

    const result = await getPayFastIpnReviewPage();

    expect(result).toEqual({ ok: false, message: "Failed to load PayFast callback review evidence." });
    expect(errorLog).toHaveBeenCalledWith("[superAdminService] getPayFastIpnReviewPage failed");
    expect(errorLog.mock.calls.flat()).not.toContain(backendError);
    expect(errorLog.mock.calls.flat().some((argument) => argument instanceof Error && argument.message.includes("private-token-value"))).toBe(false);
    expect(errorLog.mock.calls.flat().some((argument) => typeof argument === "string" && argument.includes("private-token-value"))).toBe(false);
  });

  it.each([
    ["dashboard financial summary", () => getDashboardSummary(), "Failed to load dashboard summary."],
    ["Easypaisa transactions", () => getEasypaisaTransactions(), "Failed to load Easypaisa transactions."],
    ["payments list", () => getAdminPayments(), "Failed to load payments."],
    ["payment detail", () => getPaymentDetailByOrderRefNum("order-1"), "Failed to load payment detail."],
    ["zone finance summary", () => getZoneFinanceSummaries(), "Failed to load zone finance summaries."],
    ["withdrawal queue", () => getZoneWithdrawalRequests(), "Failed to load withdrawal requests."],
    ["withdrawal page", () => getZoneWithdrawalRequestsPage(), "Failed to load withdrawal requests."],
    ["withdrawal payout detail", () => getZoneWithdrawalPayoutDetails("withdrawal-1"), "Failed to load payout details."],
    ["payments page", () => getAdminPaymentsPage(), "Failed to load payments."],
  ])("does not log raw backend errors for %s", async (_label, call, message) => {
    const rawBackendError = "private-token-value bank-account-123 merchant-key-456";
    const backendError = new Error(rawBackendError);
    mockConvexMutation.mockRejectedValue(backendError);
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);

    const result = await call();

    expect(result).toEqual({ ok: false, message });
    expect(errorLog).toHaveBeenCalled();
    expect(errorLog.mock.calls.flat()).not.toContain(backendError);
    expect(errorLog.mock.calls.flat().some((argument) => argument instanceof Error && argument.message.includes(rawBackendError))).toBe(false);
    expect(errorLog.mock.calls.flat().some((argument) => typeof argument === "string" && argument.includes("private-token-value"))).toBe(false);
    expect(errorLog.mock.calls.flat().some((argument) => typeof argument === "string" && argument.includes("bank-account-123"))).toBe(false);
    expect(errorLog.mock.calls.flat().some((argument) => typeof argument === "string" && argument.includes("merchant-key-456"))).toBe(false);
  });

  it("does not log backend exception data when updating booking payment status", async () => {
    const backendError = new Error("payment provider body included private-token-value");
    mockConvexMutation.mockRejectedValue(backendError);
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);

    const result = await updateIntentPaymentStatus("intent-1", "unpaid");

    expect(result).toEqual({ ok: false, message: "Failed to update payment status" });
    expect(errorLog.mock.calls.flat()).not.toContain(backendError);
    expect(errorLog.mock.calls.flat().some((argument) => argument instanceof Error && argument.message.includes("private-token-value"))).toBe(false);
  });
});
