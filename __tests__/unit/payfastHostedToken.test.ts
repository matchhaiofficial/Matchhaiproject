import {
  requestPayFastAccessToken,
  type PayFastHostedTokenInput,
} from "../../convex/payfastHostedToken";

type FetchMock = jest.Mock<Promise<Response>, [RequestInfo | URL, RequestInit?]>;

const input: PayFastHostedTokenInput = {
  environment: "sandbox",
  merchantId: "14833",
  securedKey: "unit-test-secret",
  basketId: "wallet-intent-1",
  amountMinor: 15000,
  currency: "PKR",
};

describe("PayFast Hosted Checkout token transport", () => {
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

  it("uses the production endpoint only when explicitly requested", async () => {
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockResolvedValue(
      new Response(JSON.stringify({ ACCESS_TOKEN: "provider-token" }), { status: 200 }),
    );
    await requestPayFastAccessToken({ ...input, environment: "production" }, fetchMock);
    expect(fetchMock.mock.calls[0][0]).toBe("https://ipg1.apps.net.pk/Ecommerce/api/Transaction/GetAccessToken");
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
    ["unexpected field", JSON.stringify({ access_token: "lowercase" })],
    ["empty token", JSON.stringify({ ACCESS_TOKEN: "  " })],
    ["non-string token", JSON.stringify({ ACCESS_TOKEN: 123 })],
  ])("fails closed for %s", async (_label, body) => {
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockResolvedValue(new Response(body, { status: 200 }));
    await expect(requestPayFastAccessToken(input, fetchMock)).rejects.toThrow();
  });

  it("bounds the provider response before parsing it", async () => {
    const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>().mockResolvedValue(
      new Response("", { status: 200, headers: { "Content-Length": String(16 * 1024 + 1) } }),
    );
    await expect(requestPayFastAccessToken(input, fetchMock)).rejects.toThrow("too large");
  });
});
