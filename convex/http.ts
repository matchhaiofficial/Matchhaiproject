import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { authComponent, createAuth } from "./auth";
import {
  easypaisaCheckoutPage,
  easypaisaFinalizeHandler,
  easypaisaIpnHandler,
  easypaisaPaths,
  easypaisaTokenHandler,
} from "./easypaisa";
import { diditWebhook } from "./kyc";
import { payFastSandboxIpnHandler } from "./payfastIpn";
import { supportAgentTools } from "./support";
import { payFastLaunchExchange, payFastLaunchPage } from "./payfastBrowser";

const http = httpRouter();
const CONVEX_SITE_ORIGIN = String(process.env.CONVEX_SITE_URL || "").replace(/\/$/, "");

// Provider browser returns are display-only signals. Ignore their request
// bodies and never log, persist, or interpret them as payment evidence.
const payFastBrowserReturn = httpAction(async (_ctx, request) => {
  const attemptId = new URL(request.url).searchParams.get("attemptId") || "";
  const valid = /^[A-Za-z0-9_-]{1,128}$/.test(attemptId);
  const suffix = valid ? `?attemptId=${encodeURIComponent(attemptId)}` : "";
  const universalLink = `${CONVEX_SITE_ORIGIN}/payments/payfast-return${suffix}`;
  const deepLink = `matchhai-qa://payments/payfast-return${suffix}`;
  const body = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Return to Matchhai</title><p>Payment status is not verified. Check the authenticated status in Matchhai.</p><p><a href="${universalLink}">Return to Matchhai</a></p><p><a href="${deepLink}">Open app manually</a></p>`;
  return new Response(body, { status: 200, headers: {
    "Cache-Control": "no-store, max-age=0", "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
  } });
});

const payFastReturnLink = httpAction(async (_ctx, request) => {
  const attemptId = new URL(request.url).searchParams.get("attemptId") || "";
  const suffix = /^[A-Za-z0-9_-]{1,128}$/.test(attemptId) ? `?attemptId=${encodeURIComponent(attemptId)}` : "";
  const deepLink = `matchhai-qa://payments/payfast-return${suffix}`;
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Return to Matchhai</title><p>Payment status is not verified. Check its authenticated status in Matchhai.</p><p><a href="${deepLink}">Open Matchhai</a></p>`, {
    status: 200, headers: { "Cache-Control": "no-store, max-age=0", "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" },
  });
});

const payFastAssociationFile = httpAction(async (_ctx, request) => {
  const url = new URL(request.url);
  if (!CONVEX_SITE_ORIGIN || url.origin !== CONVEX_SITE_ORIGIN) return new Response("Not found", { status: 404 });
  if (url.pathname.endsWith("assetlinks.json")) {
    const fingerprint = String(process.env.MATCHHAI_QA_ANDROID_SHA256_CERT_FINGERPRINT || "").toUpperCase();
    if (!/^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(fingerprint)) return new Response("Not configured", { status: 503 });
    return Response.json([{ relation: ["delegate_permission/common.handle_all_urls"], target: {
      namespace: "android_app", package_name: "com.ovaisto.matchhai.qa", sha256_cert_fingerprints: [fingerprint],
    } }], { headers: { "Cache-Control": "no-store", "Content-Type": "application/json" } });
  }
  const teamId = String(process.env.MATCHHAI_QA_IOS_TEAM_ID || "");
  if (!/^[A-Z0-9]{10}$/.test(teamId)) return new Response("Not configured", { status: 503 });
  return Response.json({ applinks: { apps: [], details: [{ appID: `${teamId}.com.ovaisto.matchhai.qa`, paths: ["/payments/payfast-return*"] }] } },
    { headers: { "Cache-Control": "no-store", "Content-Type": "application/json" } });
});

// Register Better Auth routes
authComponent.registerRoutes(http, createAuth);
http.route({
  path: easypaisaPaths.checkout,
  method: "GET",
  handler: easypaisaCheckoutPage,
});
http.route({
  path: easypaisaPaths.token,
  method: "GET",
  handler: easypaisaTokenHandler,
});
http.route({
  path: easypaisaPaths.finalize,
  method: "GET",
  handler: easypaisaFinalizeHandler,
});
http.route({
  path: easypaisaPaths.finalize,
  method: "POST",
  handler: easypaisaFinalizeHandler,
});
http.route({
  path: easypaisaPaths.ipn,
  method: "GET",
  handler: easypaisaIpnHandler,
});
http.route({
  path: "/support/agentTools",
  method: "POST",
  handler: supportAgentTools,
});
http.route({
  path: "/support/agentTools",
  method: "OPTIONS",
  handler: supportAgentTools,
});
http.route({
  path: "/kyc/didit/webhook",
  method: "POST",
  handler: diditWebhook,
});
http.route({
  path: "/.well-known/assetlinks.json",
  method: "GET",
  handler: payFastAssociationFile,
});
http.route({
  path: "/.well-known/apple-app-site-association",
  method: "GET",
  handler: payFastAssociationFile,
});
http.route({
  path: "/payments/payfast-return",
  method: "GET",
  handler: payFastReturnLink,
});
http.route({
  path: "/payments/payfast/launch",
  method: "GET",
  handler: payFastLaunchPage,
});
http.route({
  path: "/payments/payfast/exchange",
  method: "POST",
  handler: payFastLaunchExchange,
});
http.route({
  path: "/payments/payfast/ipn",
  method: "POST",
  handler: payFastSandboxIpnHandler,
});
for (const path of ["/payments/payfast/success", "/payments/payfast/failure"]) {
  http.route({ path, method: "GET", handler: payFastBrowserReturn });
  http.route({ path, method: "POST", handler: payFastBrowserReturn });
}

export default http;
