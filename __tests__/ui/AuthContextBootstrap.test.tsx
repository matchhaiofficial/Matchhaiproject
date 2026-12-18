import React from "react";
import { act, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import AuthProvider, { shouldBlockProfileLoadingForAuthRefresh, useAuth } from "../../src/context/AuthContext";
import { loadCachedAuthSession } from "../../src/lib/authSessionCache";

const mockGetSession = jest.fn();
const mockStoreListen = jest.fn((..._args: unknown[]) => () => {});
jest.mock("../../src/lib/auth-client", () => ({
  authClient: {
    getSession: (...args: unknown[]) => mockGetSession(...args),
    signOut: jest.fn(),
    $store: { listen: (...args: unknown[]) => mockStoreListen(...args) },
  },
}));
jest.mock("../../src/lib/authSessionCache", () => ({
  clearCachedAuthSession: jest.fn(async () => {}),
  loadCachedAuthSession: jest.fn(async () => null),
  saveCachedAuthSession: jest.fn(async () => {}),
}));
jest.mock("../../src/lib/convex", () => ({ convex: { query: jest.fn() } }));

function AuthLoadingProbe() {
  const { authUser, loading } = useAuth();
  return <Text>{`${loading ? "Loading session" : "Auth ready"}:${authUser?.email || "signed out"}`}</Text>;
}

beforeEach(() => {
  jest.useFakeTimers();
  mockGetSession.mockReset().mockImplementation(() => new Promise(() => {}));
  (loadCachedAuthSession as jest.Mock).mockReset().mockResolvedValue(null);
  mockStoreListen.mockClear();
  jest.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test("same-account auth refresh does not block and unmount the protected route", () => {
  expect(shouldBlockProfileLoadingForAuthRefresh("auth-user-1", "auth-user-1")).toBe(false);
  expect(shouldBlockProfileLoadingForAuthRefresh("auth-user-1", "auth-user-2")).toBe(true);
  expect(shouldBlockProfileLoadingForAuthRefresh(null, "auth-user-1")).toBe(true);
});

test("auth bootstrap loading ends after 15 seconds when session retrieval never settles", async () => {
  render(<AuthProvider><AuthLoadingProbe /></AuthProvider>);
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(screen.getByText("Loading session:signed out")).toBeOnTheScreen();

  await act(async () => {
    jest.advanceTimersByTime(14_999);
    await Promise.resolve();
  });
  expect(screen.getByText("Loading session:signed out")).toBeOnTheScreen();

  await act(async () => {
    jest.advanceTimersByTime(1);
    await Promise.resolve();
  });
  expect(screen.getByText("Auth ready:signed out")).toBeOnTheScreen();
  expect(mockGetSession).toHaveBeenCalledTimes(1);
});

test("auth bootstrap timeout preserves an already restored cached identity", async () => {
  (loadCachedAuthSession as jest.Mock).mockResolvedValue({
    user: { id: "cached-auth-id", email: "cached@example.test", name: "Cached Player" },
    session: {
      id: "cached-session-id",
      userId: "cached-auth-id",
      expiresAt: new Date(Date.now() + 60_000),
      token: "synthetic-cache-token",
      createdAt: new Date(1),
      updatedAt: new Date(1),
    },
  });

  render(<AuthProvider><AuthLoadingProbe /></AuthProvider>);
  await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
  expect(screen.getByText("Loading session:cached@example.test")).toBeOnTheScreen();

  await act(async () => {
    jest.advanceTimersByTime(15_000);
    await Promise.resolve();
  });
  expect(screen.getByText("Auth ready:cached@example.test")).toBeOnTheScreen();
});

test("session-store network failure preserves cached identity without leaking a rejected listener promise", async () => {
  const cachedSession = {
    user: { id: "cached-auth-id", email: "cached@example.test", name: "Cached Player" },
    session: {
      id: "cached-session-id",
      userId: "cached-auth-id",
      expiresAt: new Date(Date.now() + 60_000),
      token: "synthetic-cache-token",
      createdAt: new Date(1),
      updatedAt: new Date(1),
    },
  };
  (loadCachedAuthSession as jest.Mock).mockResolvedValue(cachedSession);
  mockGetSession
    .mockReset()
    .mockResolvedValueOnce({ data: null })
    .mockRejectedValueOnce(new Error("Network request failed"));

  render(<AuthProvider><AuthLoadingProbe /></AuthProvider>);
  await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
  expect(screen.getByText("Auth ready:cached@example.test")).toBeOnTheScreen();

  const sessionListener = mockStoreListen.mock.calls[0]?.[1] as (session: unknown) => void;
  expect(sessionListener).toBeInstanceOf(Function);
  await act(async () => {
    sessionListener(null);
    jest.advanceTimersByTime(500);
    await Promise.resolve();
    await Promise.resolve();
  });

  expect(screen.getByText("Auth ready:cached@example.test")).toBeOnTheScreen();
  expect(loadCachedAuthSession).toHaveBeenCalledTimes(2);
});
