const mockGetSession = jest.fn();
const mockSignInEmail = jest.fn();
const mockConvexQuery = jest.fn();

jest.mock("../../src/lib/auth-client", () => ({
  authClient: {
    getSession: (...args: unknown[]) => mockGetSession(...args),
    signIn: { email: (...args: unknown[]) => mockSignInEmail(...args) },
  },
}));
jest.mock("../../src/lib/authSessionCache", () => ({ clearCachedAuthSession: jest.fn() }));
jest.mock("../../src/lib/convex", () => ({
  convex: {
    query: (...args: unknown[]) => mockConvexQuery(...args),
    mutation: jest.fn(),
  },
}));
jest.mock("../../src/utils/verificationGate", () => ({
  isKycAccessAllowed: jest.fn(() => true),
  isKycVerificationBypassEnabled: jest.fn(() => false),
}));
jest.mock("../../src/services/pushRegistration", () => ({
  cancelPendingPushRegistrationSync: jest.fn(),
  deactivateCurrentInstallation: jest.fn(),
}));

import { signInWithEmail, type AuthResult } from "../../src/services/convex/authService";

function expectAuthFailure(result: AuthResult) {
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error("Expected sign-in to fail.");
  return result;
}

beforeEach(() => {
  mockGetSession.mockReset().mockResolvedValue({ data: null });
  mockSignInEmail.mockReset();
  mockConvexQuery.mockReset();
  jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

test.each([
  ["thrown fetch failure", () => mockSignInEmail.mockRejectedValue(new TypeError("Network request failed"))],
  ["returned network error", () => mockSignInEmail.mockResolvedValue({ data: null, error: { message: "Failed to fetch" } })],
])("%s reports a recoverable network error rather than a failed password", async (_label, arrange) => {
  arrange();

  const result = expectAuthFailure(await signInWithEmail("player@example.test", "synthetic-password"));

  expect(result).toMatchObject({
    ok: false,
    code: "auth/network-error",
    message: "Can’t reach MatchHai right now. Check your internet connection and try again.",
  });
  expect(result.message).not.toMatch(/QA network/i);
});

test("invalid credentials keep the existing wrong-password result", async () => {
  mockSignInEmail.mockResolvedValue({
    data: null,
    error: { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" },
  });
  mockConvexQuery.mockResolvedValue({ _id: "synthetic-user-id" });

  const result = expectAuthFailure(await signInWithEmail("player@example.test", "incorrect-password"));

  expect(result).toMatchObject({ ok: false, code: "auth/wrong-password" });
  expect(result.message).toBe("Incorrect password. Please try again.");
});

test("phone sign-in network errors use the same recoverable result", async () => {
  mockConvexQuery.mockResolvedValueOnce({ _id: "synthetic-user-id", email: "player@example.test" });
  mockSignInEmail.mockResolvedValue({ data: null, error: { message: "Network error" } });

  const result = expectAuthFailure(await signInWithEmail("03001234567", "synthetic-password"));

  expect(result).toMatchObject({ ok: false, code: "auth/network-error" });
  expect(result.message).toMatch(/internet connection/i);
});
