jest.mock("@sentry/react-native", () => ({
  init: jest.fn(),
  captureException: jest.fn(),
  captureMessage: jest.fn(),
  addBreadcrumb: jest.fn(),
  setUser: jest.fn(),
}));

import * as SentryModule from "@sentry/react-native";
import { createSentryAdapter } from "../../src/lib/monitoring/sentryAdapter";

const Sentry = SentryModule as unknown as {
  init: jest.Mock;
  setUser: jest.Mock;
};

describe("Sentry adapter privacy boundary", () => {
  beforeEach(() => jest.clearAllMocks());

  test("scrubs PII and credential text and drops request payloads", () => {
    createSentryAdapter({ dsn: "https://public@example.invalid/1", environment: "test" });
    const options = Sentry.init.mock.calls[0][0];
    const event = {
      message: "OTP: 123456 from player@example.com at +923001234567 card 4111 1111 1111 1111",
      exception: { values: [{ type: "Error", value: "Authorization: Bearer private-token" }] },
      request: { url: "https://example.invalid?token=private-token", data: { phone: "+923001234567" } },
      contexts: { authToken: "private-token", status: "failed" },
    };

    const safeEvent = options.beforeSend(event);

    expect(safeEvent.message).not.toMatch(/123456|player@example\.com|923001234567|4111 1111/);
    expect(safeEvent.exception.values[0].value).not.toContain("private-token");
    expect(safeEvent.request).toBeUndefined();
    expect(safeEvent.contexts.authToken).toBe("[redacted]");
    expect(safeEvent.contexts.status).toBe("failed");
    expect(options.sendDefaultPii).toBe(false);
  });

  test("scrubs breadcrumb text and hashes the correlated user identifier", () => {
    const adapter = createSentryAdapter({ dsn: "https://public@example.invalid/1", environment: "test" });
    const options = Sentry.init.mock.calls[0][0];
    const safeBreadcrumb = options.beforeBreadcrumb({
      category: "support",
      message: "User player@example.com entered OTP: 123456",
      data: { token: "private-token", state: "opened" },
    });

    adapter?.setUser({ id: "private-account-id" });

    expect(safeBreadcrumb.message).not.toMatch(/player@example\.com|123456/);
    expect(safeBreadcrumb.data.token).toBe("[redacted]");
    expect(safeBreadcrumb.data.state).toBe("opened");
    expect(Sentry.setUser).toHaveBeenCalledWith({ id: expect.not.stringContaining("private-account-id") });
  });
});
