import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import schema from "../convex/schema";
import { modules } from "../convex/test.setup";

const transport = vi.hoisted(() => ({ calls: 0 }));
vi.mock("../convex/easypaisaNode", async () => {
  const { internalAction } = await import("../convex/_generated/server");
  const { v } = await import("convex/values");
  return { inquireRestTransaction: internalAction({ args: { orderId: v.string(), storeId: v.string() }, handler: async () => {
    transport.calls++;
    return { status: 200, ok: true, body: { responseCode: "0000", transactionStatus: "PENDING" } };
  } }) };
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const PROVIDER_URL = "https://easypaystg.easypaisa.com.pk/synthetic-status";
const BODY = JSON.stringify({ orderRefNum: "synthetic-ipn-order" });

async function fixture(response: Response = new Response(BODY)) {
  for (const [key, value] of Object.entries({ MATCHHAI_ENV: "test", EASYPAISA_ENABLED: "1", EASYPAISA_ENV: "staging",
    CONVEX_SITE_URL: "https://example.test", EASYPAISA_STORE_ID: "synthetic-store", EASYPAISA_API_USERNAME: "synthetic-user",
    EASYPAISA_API_PASSWORD: "synthetic-mock-only", EASYPAISA_HOSTED_FALLBACK_ENABLED: "1", POSTHOG_PROJECT_TOKEN: "" })) vi.stubEnv(key, value);
  transport.calls = 0;
  // This is the only fetch implementation available; no actual provider transport is imported.
  const lookup = vi.fn(async (_url: string | URL | Request, _options?: RequestInit) => response);
  vi.stubGlobal("fetch", lookup);
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { authId: "ipn_owner", email: "ipn-owner@example.test", fullName: "Synthetic Player",
      username: "ipn_owner", usernameLower: "ipn_owner", accountType: "player", isOnline: false, walletBalance: 0, createdAt: 1, updatedAt: 1 });
    await ctx.db.insert("paymentTransactions", { provider: "easypaisa", kind: "wallet_topup", status: "pending", userId, amount: 15, currency: "PKR",
      orderRefNum: "synthetic-ipn-order", checkoutToken: "synthetic-ipn-token", appReturnUrl: "matchhai://wallet", createdAt: 1, updatedAt: 1 });
  });
  const callback = (url = PROVIDER_URL) => t.fetch(`/payments/easypaisa/ipn?url=${encodeURIComponent(url)}`);
  const state = () => t.run(async (ctx) => ({ payments: await ctx.db.query("paymentTransactions").take(10),
    users: await ctx.db.query("users").take(10), ledger: await ctx.db.query("walletTransactions").take(10) }));
  return { callback, lookup, state };
}

describe("legacy IPN URL lookup network boundary", () => {
  test.each(["https://synthetic:private@easypaystg.easypaisa.com.pk/status", "https://easypaystg.easypaisa.com.pk:8443/status",
    "http://easypaystg.easypaisa.com.pk/status", "https://unknown.example.test/status"])("unsafe destination %s is refused before fetch", async (url) => {
    const { callback, lookup, state } = await fixture();
    const before = await state();
    expect((await callback(url)).status).toBe(400);
    expect(lookup).not.toHaveBeenCalled();
    expect(transport.calls).toBe(0);
    expect(await state()).toEqual(before);
  });

  test("allowed lookup explicitly refuses redirects and still requires a separate inquiry", async () => {
    const { callback, lookup } = await fixture();
    expect((await callback()).status).toBe(200);
    expect(lookup).toHaveBeenCalledWith(PROVIDER_URL, expect.objectContaining({ redirect: "error" }));
    expect(transport.calls).toBe(1);
  });

  test("a transport response already redirected cannot drive inquiry", async () => {
    const response = new Response(BODY);
    Object.defineProperty(response, "redirected", { value: true });
    const { callback, state } = await fixture(response);
    const before = await state();
    expect((await callback()).status).toBe(400);
    expect(transport.calls).toBe(0);
    expect(await state()).toEqual(before);
  });

  test.each(["declared", "streamed"])("oversized %s body cannot reach inquiry", async (mode) => {
    const body = JSON.stringify({ orderRefNum: "synthetic-ipn-order", padding: "x".repeat(65536) });
    const response = mode === "declared" ? new Response(BODY, { headers: { "content-length": "65537" } }) : new Response(body);
    const { callback, state } = await fixture(response);
    const before = await state();
    expect((await callback()).status).toBe(400);
    expect(transport.calls).toBe(0);
    expect(await state()).toEqual(before);
  });

  test("non-success status is rejected without reading provider body", async () => {
    const response = new Response("synthetic-private-error", { status: 503 });
    const bodyReader = vi.spyOn(response, "text");
    const { callback } = await fixture(response);
    expect((await callback()).status).toBe(502);
    expect(bodyReader).not.toHaveBeenCalled();
    expect(transport.calls).toBe(0);
  });

  test("a complete body at the exact local byte limit is accepted", async () => {
    const empty = JSON.stringify({ orderRefNum: "synthetic-ipn-order", padding: "" });
    const body = JSON.stringify({ orderRefNum: "synthetic-ipn-order", padding: "x".repeat(65536 - new TextEncoder().encode(empty).byteLength) });
    expect(new TextEncoder().encode(body).byteLength).toBe(65536);
    const { callback } = await fixture(new Response(body));
    expect((await callback()).status).toBe(200);
    expect(transport.calls).toBe(1);
  });

  test("an oversized streamed response is cancelled despite a false small declared length", async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({ start(controller) {
      for (let i = 0; i < 4; i++) controller.enqueue(new Uint8Array(32768));
    }, cancel });
    const { callback, state } = await fixture(new Response(stream, { headers: { "content-length": "1" } }));
    const before = await state();
    expect((await callback()).status).toBe(400);
    expect(cancel).toHaveBeenCalledOnce();
    expect(transport.calls).toBe(0);
    expect(await state()).toEqual(before);
  });

  test("split UTF-8 bytes are decoded without truncating valid order data", async () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ label: "synthetic ✓", orderRefNum: "synthetic-ipn-order" }));
    const split = bytes.indexOf(0xe2) + 1;
    const stream = new ReadableStream<Uint8Array>({ start(controller) {
      controller.enqueue(bytes.slice(0, split));
      controller.enqueue(bytes.slice(split));
      controller.close();
    } });
    const { callback } = await fixture(new Response(stream));
    expect((await callback()).status).toBe(200);
    expect(transport.calls).toBe(1);
  });

  test("an un-followed redirect status cannot drive inquiry", async () => {
    const { callback } = await fixture(new Response(null, { status: 302, headers: { location: "https://untrusted.example.test/" } }));
    expect((await callback()).status).toBe(502);
    expect(transport.calls).toBe(0);
  });

  test.each(["read", "cancel"])("stream %s failures cannot reach inquiry or financial writes", async (mode) => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) { if (mode === "read") controller.error(new Error("Synthetic read failure")); },
      cancel() { throw new Error("Synthetic cancellation failure"); },
    });
    const { callback, state } = await fixture(new Response(stream, mode === "cancel" ? { headers: { "content-length": "65537" } } : {}));
    const before = await state();
    expect((await callback()).status).toBe(400);
    expect(transport.calls).toBe(0);
    expect(await state()).toEqual(before);
  });
});
