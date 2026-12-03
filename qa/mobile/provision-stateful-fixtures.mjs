import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const expectedRoot = path.resolve(process.env.LOCALAPPDATA, "Matchhai", "qa-stateful-e2e", "qa-stateful-disposable");
const privateRoot = path.resolve(process.env.USERPROFILE, ".codex", "private", "matchhai-stateful-e2e");
const deploymentId = "matchhai-stateful-e2e-2026-12-02";
const deployment = "anonymous:anonymous-qa-stateful-disposable";
if (root.toLowerCase() !== expectedRoot.toLowerCase()) throw new Error("Provisioning requires the dedicated disposable root.");

const envText = fs.readFileSync(path.join(root, ".env.local"), "utf8");
const env = Object.fromEntries(envText.split(/\r?\n/).filter(Boolean).map((line) => {
  const index = line.indexOf("=");
  return [line.slice(0, index), line.slice(index + 1)];
}));
if (env.CONVEX_DEPLOYMENT !== deployment || env.EXPO_PUBLIC_QA_DEPLOYMENT_ID !== deploymentId
  || env.EXPO_PUBLIC_CONVEX_URL !== "http://127.0.0.1:3220" || env.EXPO_PUBLIC_CONVEX_SITE_URL !== "http://127.0.0.1:3221"
  || env.EXPO_PUBLIC_SKIP_PHONE_OTP !== "0" || env.EXPO_PUBLIC_SKIP_KYC_VERIFICATION !== "0") {
  throw new Error("Disposable app configuration did not pass identity checks.");
}
const dbPath = path.join(root, ".convex", "local", "default", "convex_local_backend.sqlite3");
const resolvedDbPath = path.resolve(dbPath).toLowerCase();
const expectedDisposableDbPath = path.resolve(root, ".convex", "local", "default", "convex_local_backend.sqlite3").toLowerCase();
const persistentDbPath = path.resolve("D:\\matchhai_payfast\\.convex\\local\\default\\convex_local_backend.sqlite3").toLowerCase();
if (!fs.existsSync(dbPath) || resolvedDbPath !== expectedDisposableDbPath || resolvedDbPath === persistentDbPath) {
  throw new Error("Disposable database path validation failed.");
}

const client = new ConvexHttpClient("http://127.0.0.1:3220");
const identity = await client.query(makeFunctionReference("qaStatefulIdentity:getEnvironment"), {});
const before = await client.query(makeFunctionReference("qaStatefulSeed:getFixtureStatus"), {});
if (identity.deploymentId !== deploymentId || identity.environment !== "disposable-local" || identity.sitePort !== 3221
  || before.deploymentId !== deploymentId || before.seeded || before.accountCount !== 0) {
  throw new Error("Disposable Convex identity or empty-fixture gate failed.");
}

const credentialsPath = path.join(privateRoot, "credentials.json");
const seedPath = path.join(privateRoot, "seed-key.env");
const accounts = JSON.parse(fs.readFileSync(credentialsPath, "utf8"));
const seedLine = fs.readFileSync(seedPath, "utf8").trim();
const seedKey = seedLine.startsWith("MATCHHAI_STATEFUL_SEED_KEY=") ? seedLine.slice(seedLine.indexOf("=") + 1) : "";
if (accounts.length !== 18 || seedKey.length < 32) throw new Error("Protected fixture credentials are incomplete.");

for (const [index, account] of accounts.entries()) {
  const body = JSON.stringify({ email: account.email, name: account.fullName, password: account.password });
  const signup = await fetch("http://127.0.0.1:3221/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:8082" },
    body,
  });
  if (signup.ok) continue;
  const signin = await fetch("http://127.0.0.1:3221/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:8082" },
    body,
  });
  if (!signin.ok) throw new Error(`Normal local authentication setup failed for synthetic account ${index + 1}.`);
}

const metadata = accounts.map(({ alias, email, fullName, username, role, zoneIndex, mustChangePassword }) => ({
  alias, email, fullName, username, role, ...(zoneIndex ? { zoneIndex } : {}),
  ...(typeof mustChangePassword === "boolean" ? { mustChangePassword } : {}),
}));
await client.mutation(makeFunctionReference("qaStatefulSeed:provision"), { seedKey, accounts: metadata });
const after = await client.query(makeFunctionReference("qaStatefulSeed:getFixtureStatus"), {});
if (!after.seeded || after.accountCount !== 18 || after.zoneCount !== 2 || after.branchCount !== 4
  || after.resourceCount !== 48 || after.teamCount !== 2 || after.walletCreditTotal !== 240000) {
  throw new Error("Fixture totals did not match the approved synthetic roster.");
}
console.log(JSON.stringify({ deploymentId, seeded: true, accountCount: 18, zoneCount: 2, branchCount: 4, resourceCount: 48, teamCount: 2, walletCreditTotal: 240000 }));
