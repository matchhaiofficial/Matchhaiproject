import { buildPayFastHostedCheckoutHtml } from "../../src/features/payments/payfastHostedCheckout";

const validInput = {
  environment: "uat" as const,
  callbackOrigin: "https://matchhai.example",
  token: "server-token",
  merchantId: "14833",
  merchantName: "Matchhai",
  basketId: "wallet:intent-1",
  amount: "150.00",
  orderDate: "2026-12-09 12:30:00",
  successUrl: "https://matchhai.example/payments/payfast/success",
  failureUrl: "https://matchhai.example/payments/payfast/failure",
  checkoutUrl: "https://matchhai.example/payments/payfast/ipn",
};

describe("PayFast Hosted Checkout form preparation", () => {
  it("renders the documented UAT POST endpoint and core parameters without network access", () => {
    const html = buildPayFastHostedCheckoutHtml(validInput);

    expect(html).toContain('action="https://ipguat.apps.net.pk/Ecommerce/api/Transaction/PostTransaction"');
    expect(html).toContain('name="TOKEN" value="server-token"');
    expect(html).toContain('name="MERCHANT_ID" value="14833"');
    expect(html).toContain('name="BASKET_ID" value="wallet:intent-1"');
    expect(html).toContain('name="TXNAMT" value="150.00"');
    expect(html).toContain('name="CURRENCY_CODE" value="PKR"');
    expect(html).toContain('name="CHECKOUT_URL" value="https://matchhai.example/payments/payfast/ipn"');
    expect(html).not.toContain("SECURED_KEY");
  });

  it("selects the production endpoint only for the explicit production environment", () => {
    const html = buildPayFastHostedCheckoutHtml({ ...validInput, environment: "production" });

    expect(html).toContain('action="https://ipg1.apps.net.pk/Ecommerce/api/Transaction/PostTransaction"');
    expect(html).not.toContain("ipguat.apps.net.pk");
  });

  it("escapes every dynamic value before placing it in an HTML attribute", () => {
    const html = buildPayFastHostedCheckoutHtml({
      ...validInput,
      merchantName: `A&B "<team>'`,
      token: `x&y"<z>'`,
    });

    expect(html).toContain('name="MERCHANT_NAME" value="A&amp;B &quot;&lt;team&gt;&#39;"');
    expect(html).toContain('name="TOKEN" value="x&amp;y&quot;&lt;z&gt;&#39;"');
  });

  it("includes only the supported optional customer fields when supplied", () => {
    const html = buildPayFastHostedCheckoutHtml({
      ...validInput,
      customerMobile: "03001234567",
      customerEmail: "player@example.test",
    });

    expect(html).toContain('name="CUSTOMER_MOBILE_NO" value="03001234567"');
    expect(html).toContain('name="CUSTOMER_EMAIL_ADDRESS" value="player@example.test"');
    expect(html).not.toContain("SECURED_KEY");
  });

  it.each([
    ["HTTP callback origin", { callbackOrigin: "http://matchhai.example" }],
    ["external success URL", { successUrl: "https://attacker.example/collect" }],
    ["external checkout URL", { checkoutUrl: "https://attacker.example/ipn" }],
    ["embedded callback credentials", { failureUrl: "https://user:pass@matchhai.example/return" }],
    ["zero amount", { amount: "0.00" }],
    ["excess precision", { amount: "1.001" }],
    ["surrounding whitespace", { basketId: " wallet:1" }],
  ])("rejects unsafe or ambiguous input: %s", (_label, override) => {
    expect(() => buildPayFastHostedCheckoutHtml({ ...validInput, ...override })).toThrow();
  });

  it("fails closed when the environment is missing or unsupported", () => {
    expect(() => buildPayFastHostedCheckoutHtml({ ...validInput, environment: "" as "uat" })).toThrow(
      "PayFast environment must be explicitly set",
    );
  });
});
