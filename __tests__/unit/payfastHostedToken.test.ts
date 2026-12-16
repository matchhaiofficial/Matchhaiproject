import {
  requestPayFastAccessToken,
  type PayFastHostedTokenInput,
} from "../../convex/payfastHostedToken";
import { formatPayFastOrderDate } from "../../convex/payfastOrderDate";

type FetchMock = jest.Mock<Promise<Response>, [RequestInfo | URL, RequestInit?]>;

const input: PayFastHostedTokenInput = {
  environment: "sandbox",
  merchantId: "14833",
  securedKey: "unit-test-secret",
  basketId: "wallet-intent-1",
  amountMinor: 15000,
  currency: "PKR",
};

const productionGateKeys = [
  "PAYFAST_OPEN_010_PROVIDER_SUBMISSION_AUTHORIZED",
  "PAYFAST_OPEN_011_PRODUCTION_AUTHORIZED",
  "PAYFAST_PRODUCTION_ENABLED",
  "PAYFAST_PRODUCTION_PILOT_ENABLED",
  "PAYFAST_PRODUCTION_TOKEN_REQUEST_ENABLED",
  "PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED",
  "PAYFAST_PRODUCTION_IPN_ENABLED",
  "PAYFAST_PRODUCTION_WITHDRAWALS_ENABLED",
  "PAYFAST_ENV",
  "MATCHHAI_ENV",
  "CONVEX_CLOUD_URL",
  "CONVEX_SITE_URL",
  "PAYFAST_PRODUCTION_TOKEN_ENDPOINT_URL",
  "PAYFAST_PRODUCTION_MERCHANT_ID",
  "PAYFAST_PRODUCTION_SECURED_KEY",
  "PAYFAST_SANDBOX_SECURED_KEY",
] as const;

async function withPayFastEnvironment<T>(values: Record<string, string>, run: () => Promise<T>): Promise<T> {
  const previous = new Map(productionGateKeys.map((key) => [key, process.env[key]]));
  for (const key of productionGateKeys) delete process.env[key];
  for (const [key, value] of Object.entries(values)) process.env[key] = value;
  try {
    return await run();
  } finally {
    for (const key of productionGateKeys) {
      const value = previous.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

describe("PayFast Hosted Checkout token transport", () => {
  const fullyAuthorizedProductionEnvironment = {
    PAYFAST_OPEN_010_PROVIDER_SUBMISSION_AUTHORIZED: "1",
    PAYFAST_OPEN_011_PRODUCTION_AUTHORIZED: "1",
    PAYFAST_PRODUCTION_ENABLED: "1",
    PAYFAST_PRODUCTION_PILOT_ENABLED: "1",
    PAYFAST_PRODUCTION_TOKEN_REQUEST_ENABLED: "1",
    PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED: "1",
    PAYFAST_PRODUCTION_IPN_ENABLED: "1",
    PAYFAST_PRODUCTION_WITHDRAWALS_ENABLED: "0",
    PAYFAST_ENV: "production",
    MATCHHAI_ENV: "production",
    CONVEX_CLOUD_URL: "https://graceful-ant-859.convex.cloud",
    CONVEX_SITE_URL: "https://graceful-ant-859.convex.site",
    PAYFAST_PRODUCTION_MERCHANT_ID: "795495",
    PAYFAST_PRODUCTION_SECURED_KEY: "unit-test-production-secret",
  };

  it("formats a fresh order timestamp in Pakistan time as required by the reference flow", () => {
    expect(formatPayFastOrderDate(new Date("2026-12-11T12:00:00.000Z"))).toBe("2026-12-11 17:00:00");
  });

  it("posts the canonical amount and merchant fields to the explicit sandbox endpoint", async () => {
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockResolvedValue(
      new Response(JSON.stringify({ ACCESS_TOKEN: "provider-token" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(requestPayFastAccessToken(input, fetchMock)).resolves.toBe("provider-token");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://ipguat.apps.net.pk/Ecommerce/api/Transaction/GetAccessToken");
    expect(init).toMatchObject({ method: "POST", redirect: "error" });
    expect(init?.headers).toMatchObject({
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": expect.stringMatching(/\S/),
    });
    const body = new URLSearchParams(String(init?.body));
    expect(Object.fromEntries(body.entries())).toEqual({
      MERCHANT_ID: "14833",
      SECURED_KEY: "unit-test-secret",
      BASKET_ID: "wallet-intent-1",
      TXNAMT: "150.00",
      CURRENCY_CODE: "PKR",
    });
  });

  it("rejects production token transport unless every production gate is enabled", async () => {
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockResolvedValue(
      new Response(JSON.stringify({ ACCESS_TOKEN: "provider-token" }), { status: 200 }),
    );

    await withPayFastEnvironment({}, async () => {
      await expect(requestPayFastAccessToken({ ...input, environment: "production" }, fetchMock))
        .rejects.toThrow("PayFast production token request requires separate OPEN-010 and OPEN-011 authorization.");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it.each([
    ["OPEN-010", { PAYFAST_OPEN_010_PROVIDER_SUBMISSION_AUTHORIZED: "1" }],
    ["OPEN-011", { PAYFAST_OPEN_011_PRODUCTION_AUTHORIZED: "1" }],
    ["production feature", { PAYFAST_PRODUCTION_TOKEN_REQUEST_ENABLED: "1" }],
    ["pilot kill switch", { PAYFAST_PRODUCTION_ENABLED: "1" }],
    ["pilot authorization", { PAYFAST_PRODUCTION_PILOT_ENABLED: "1" }],
    ["production deployment", { PAYFAST_ENV: "production" }],
  ])("does not reach production when only the %s gate is enabled", async (_label, env) => {
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>();
    await withPayFastEnvironment(env, async () => {
      await expect(requestPayFastAccessToken({ ...input, environment: "production" }, fetchMock))
        .rejects.toThrow("PayFast production token request requires separate OPEN-010 and OPEN-011 authorization.");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it.each([
    ["OPEN-010", { PAYFAST_OPEN_010_PROVIDER_SUBMISSION_AUTHORIZED: "0" }],
    ["OPEN-011", { PAYFAST_OPEN_011_PRODUCTION_AUTHORIZED: "0" }],
    ["payment kill switch", { PAYFAST_PRODUCTION_ENABLED: "0" }],
    ["pilot gate", { PAYFAST_PRODUCTION_PILOT_ENABLED: "0" }],
    ["token gate", { PAYFAST_PRODUCTION_TOKEN_REQUEST_ENABLED: "0" }],
    ["hosted checkout gate", { PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED: "0" }],
    ["IPN gate", { PAYFAST_PRODUCTION_IPN_ENABLED: "0" }],
    ["payout guard", { PAYFAST_PRODUCTION_WITHDRAWALS_ENABLED: "1" }],
    ["Matchhai environment", { MATCHHAI_ENV: "development" }],
    ["Convex cloud origin", { CONVEX_CLOUD_URL: "https://hip-newt-300.convex.cloud" }],
    ["Convex site origin", { CONVEX_SITE_URL: "https://hip-newt-300.convex.site" }],
  ])("blocks production transport when the %s control is unsafe", async (_label, override) => {
    const fetchMock: FetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>();
    await withPayFastEnvironment({ ...fullyAuthorizedProductionEnvironment, ...override }, async () => {
      await expect(requestPayFastAccessToken({ ...input, environment: "production" }, fetchMock))
        .rejects.toThrow("PayFast production token request requires separate OPEN-010 and OPEN-011 authorization.");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it.each([
    ["non-production Matchhai environment", { MATCHHAI_ENV: "development", CONVEX_CLOUD_URL: "https://graceful-ant-859.convex.cloud", CONVEX_SITE_URL: "https://graceful-ant-859.convex.site" }],
    ["non-production Convex deployment", { MATCHHAI_ENV: "production", CONVEX_CLOUD_URL: "https://hip-newt-300.convex.cloud", CONVEX_SITE_URL: "https://hip-newt-300.convex.site" }],
  ])("does not reach production from a %s", async (_label, runtime) => {
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>();
    await withPayFastEnvironment({
      ...fullyAuthorizedProductionEnvironment,
      ...runtime,
    }, async () => {
      await expect(requestPayFastAccessToken({ ...input, environment: "production" }, fetchMock))
        .rejects.toThrow("PayFast production token request requires separate OPEN-010 and OPEN-011 authorization.");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it("uses the production endpoint only when OPEN-010, OPEN-011, deployment, and feature gates are enabled", async () => {
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockResolvedValue(
      new Response(JSON.stringify({ ACCESS_TOKEN: "provider-token" }), { status: 200 }),
    );
    await withPayFastEnvironment({
      ...fullyAuthorizedProductionEnvironment,
      MATCHHAI_ENV: "production",
      PAYFAST_PRODUCTION_TOKEN_ENDPOINT_URL: "https://ipg1.apps.net.pk/Ecommerce/api/Transaction/GetAccessToken",
    }, async () => {
      await requestPayFastAccessToken({ ...input, environment: "production", merchantId: "795495",
        securedKey: "unit-test-production-secret" }, fetchMock);
      expect(fetchMock.mock.calls[0][0]).toBe("https://ipg1.apps.net.pk/Ecommerce/api/Transaction/GetAccessToken");
    });
  });

  it("uses the confirmed production token endpoint by default and fails closed when unsafe", async () => {
    const fetchMock: FetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockResolvedValue(
      new Response(JSON.stringify({ ACCESS_TOKEN: "production-token" }), { status: 200 }),
    );
    const gates = {
      PAYFAST_OPEN_010_PROVIDER_SUBMISSION_AUTHORIZED: "1",
      PAYFAST_OPEN_011_PRODUCTION_AUTHORIZED: "1",
      PAYFAST_PRODUCTION_TOKEN_REQUEST_ENABLED: "1",
      PAYFAST_PRODUCTION_ENABLED: "1",
      PAYFAST_PRODUCTION_PILOT_ENABLED: "1",
      PAYFAST_PRODUCTION_HOSTED_CHECKOUT_ENABLED: "1",
      PAYFAST_PRODUCTION_IPN_ENABLED: "1",
      PAYFAST_PRODUCTION_WITHDRAWALS_ENABLED: "0",
      PAYFAST_ENV: "production",
      MATCHHAI_ENV: "production",
      CONVEX_CLOUD_URL: "https://graceful-ant-859.convex.cloud",
      CONVEX_SITE_URL: "https://graceful-ant-859.convex.site",
      PAYFAST_PRODUCTION_MERCHANT_ID: "795495",
      PAYFAST_PRODUCTION_SECURED_KEY: "unit-test-production-secret",
    };
    await withPayFastEnvironment(gates, async () => {
      await expect(requestPayFastAccessToken({ ...input, environment: "production", merchantId: "795495",
        securedKey: "unit-test-production-secret" }, fetchMock)).resolves.toBe("production-token");
      expect(fetchMock.mock.calls[0][0]).toBe("https://ipg1.apps.net.pk/Ecommerce/api/Transaction/GetAccessToken");
    });
    fetchMock.mockClear();
    await withPayFastEnvironment({ ...gates, PAYFAST_PRODUCTION_TOKEN_ENDPOINT_URL: "http://ipg1.apps.net.pk/Ecommerce/api/Transaction/GetAccessToken" }, async () => {
      await expect(requestPayFastAccessToken({ ...input, environment: "production", merchantId: "795495",
        securedKey: "unit-test-production-secret" }, fetchMock))
        .rejects.toThrow("PayFast production token endpoint configuration is unavailable or invalid.");
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["sandbox merchant ID", { merchantId: "14833", securedKey: "unit-test-production-secret" }],
    ["sandbox secured key", { merchantId: "795495", securedKey: "unit-test-secret" }],
  ])("does not mix production checkout with a %s", async (_label, credentials) => {
    const fetchMock: FetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>();
    await withPayFastEnvironment({
      ...fullyAuthorizedProductionEnvironment,
      PAYFAST_PRODUCTION_TOKEN_ENDPOINT_URL: "https://ipg1.apps.net.pk/Ecommerce/api/Transaction/GetAccessToken",
    }, async () => {
      await expect(requestPayFastAccessToken({ ...input, environment: "production", ...credentials }, fetchMock))
        .rejects.toThrow("PayFast production merchant credentials are unavailable or do not match this environment.");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it("reads the root access token without confusing nested metadata with a duplicate", async () => {
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockResolvedValue(
      new Response(JSON.stringify({ metadata: { ACCESS_TOKEN: "nested-value" }, ACCESS_TOKEN: "root-value" }), { status: 200 }),
    );
    await expect(requestPayFastAccessToken(input, fetchMock)).resolves.toBe("root-value");
  });

  it.each([
    ["fractional minor units", { amountMinor: 15000.5 }],
    ["zero amount", { amountMinor: 0 }],
    ["negative amount", { amountMinor: -1 }],
    ["empty merchant ID", { merchantId: " " }],
    ["empty secured key", { securedKey: "" }],
    ["trimmed secured key", { securedKey: " unit-test-secret " }],
    ["control characters in basket ID", { basketId: "wallet\nintent" }],
    ["unsupported currency", { currency: "USD" as "PKR" }],
  ])("rejects invalid input before network access: %s", async (_label, override) => {
    const fetchMock: FetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>();
    await expect(requestPayFastAccessToken({ ...input, ...override }, fetchMock)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects non-success HTTP responses without exposing provider response details", async () => {
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockResolvedValue(
      new Response("merchant error details", { status: 403 }),
    );
    await expect(requestPayFastAccessToken(input, fetchMock)).rejects.toThrow("PayFast token request was rejected.");
  });

  it.each([
    ["invalid JSON", "not-json"],
    ["duplicate ACCESS_TOKEN keys", '{"ACCESS_TOKEN":"first","ACCESS_TOKEN":"second"}'],
    ["escaped duplicate ACCESS_TOKEN keys", '{"ACCESS_TOKEN":"first","ACCESS_\\u0054OKEN":"second"}'],
    ["unexpected field", JSON.stringify({ access_token: "lowercase" })],
    ["empty token", JSON.stringify({ ACCESS_TOKEN: "  " })],
    ["padded token", JSON.stringify({ ACCESS_TOKEN: " provider-token " })],
    ["unpaired surrogate token", JSON.stringify({ ACCESS_TOKEN: String.fromCharCode(0xd800) })],
    ["non-string token", JSON.stringify({ ACCESS_TOKEN: 123 })],
  ])("fails closed for %s", async (_label, body) => {
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockResolvedValue(new Response(body, { status: 200 }));
    await expect(requestPayFastAccessToken(input, fetchMock)).rejects.toThrow();
  });

  it("rejects malformed UTF-8 rather than replacing bytes in an opaque token", async () => {
    const prefix = new TextEncoder().encode('{"ACCESS_TOKEN":"bad');
    const suffix = new TextEncoder().encode('token"}');
    const body = new Uint8Array(prefix.length + 1 + suffix.length);
    body.set(prefix);
    body[prefix.length] = 0xff;
    body.set(suffix, prefix.length + 1);
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockResolvedValue(
      new Response(body, { status: 200 }),
    );

    await expect(requestPayFastAccessToken(input, fetchMock))
      .rejects.toThrow("PayFast returned an invalid token response.");
  });

  it("aborts a token request that exceeds its timeout", async () => {
    jest.useFakeTimers();
    try {
      const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockImplementation(
        (_url, init) => new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
        }),
      );
      const request = requestPayFastAccessToken(input, fetchMock);
      const requestError = expect(request).rejects.toThrow("PayFast token request could not be completed.");

      await jest.advanceTimersByTimeAsync(15_000);

      await requestError;
      expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it("bounds the provider response before parsing it", async () => {
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockResolvedValue(
      new Response("", { status: 200, headers: { "Content-Length": String(16 * 1024 + 1) } }),
    );
    await expect(requestPayFastAccessToken(input, fetchMock)).rejects.toThrow("too large");
  });

  it("cancels a streamed response that exceeds the byte limit without Content-Length", async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(16 * 1024));
        controller.enqueue(new Uint8Array(1));
      },
      cancel() { cancelled = true; },
    });
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockResolvedValue(
      new Response(body, { status: 200 }),
    );

    await expect(requestPayFastAccessToken(input, fetchMock)).rejects.toThrow("too large");
    expect(cancelled).toBe(true);
  });
});
