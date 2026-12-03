import React from "react";
import { act, render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { useAction, useConvex, useMutation, useQuery } from "convex/react";
import { useFocusEffect } from "expo-router";
import { getFunctionName } from "convex/server";
import WalletScreen from "../../app/(player)/wallet";

const mockToast = jest.fn();
const mockGetUserRequests = jest.fn(async () => ({ ok: true, data: [] }));
const mockGetOffersForUser = jest.fn(async () => ({ ok: true, data: [] }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
let mockUser = { _id: "wallet-owner", email: "owner@example.test", username: "owner" };
jest.mock("../../src/context/AuthContext", () => ({ useAuth: () => ({ user: mockUser, loading: false }) }));
jest.mock("../../src/hooks/useToast", () => ({ useToast: () => ({ showToast: mockToast }) }));
jest.mock("../../src/hooks/usePerfLoadingDeps", () => ({ usePerfLoadingDeps: () => {} }));
jest.mock("../../src/hooks/useRouteLogger", () => ({ useRouteLogger: () => {} }));
jest.mock("../../src/components/Screen", () => {
  const React = require("react");
  const { Text, View } = require("react-native");
  return { __esModule: true, default: ({ children }: { children: React.ReactNode }) => React.createElement(View, null, children) };
});
jest.mock("../../src/components/AppHeader", () => ({ __esModule: true, default: () => null }));
jest.mock("../../src/features/payments/NativePaymentPanel", () => ({ __esModule: true, default: () => null }));
jest.mock("../../src/components/AppModalPrimitives", () => {
  const React = require("react");
  const { Text, View } = require("react-native");
  return {
    AppDrawer: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => visible ? React.createElement(View, null, children) : null,
    AppDialog: () => null,
    AppModalBody: ({ children }: { children: React.ReactNode }) => React.createElement(View, null, children),
    AppModalFooter: ({ children }: { children: React.ReactNode }) => React.createElement(View, null, children),
    AppModalHeader: ({ title }: { title: string }) => React.createElement(View, null, React.createElement(Text, null, title)),
  };
});
jest.mock("../../src/services/convex/bookingRequestService", () => ({
  getUserRequests: mockGetUserRequests, getOffersForUser: mockGetOffersForUser,
}));
jest.mock("../../src/utils/perfInstrumentation", () => ({ Perf: { measureAsync: (_name: string, work: () => unknown) => work(), metric: () => {} } }));

const repair = jest.fn();
const empty = { ok: true, repairedCount: 0, creditedAmount: 0, hasMore: false };
beforeEach(() => {
  jest.useRealTimers();
  mockUser = { _id: "wallet-owner", email: "owner@example.test", username: "owner" };
  mockToast.mockReset();
  mockGetUserRequests.mockReset().mockResolvedValue({ ok: true, data: [] });
  mockGetOffersForUser.mockReset().mockResolvedValue({ ok: true, data: [] });
  repair.mockReset().mockResolvedValue(empty);
  (useFocusEffect as jest.Mock).mockImplementation((effect) => React.useEffect(effect, [effect]));
  (useMutation as jest.Mock).mockReturnValue(repair);
  const action = jest.fn();
  (useAction as jest.Mock).mockReturnValue(action);
  const client = { query: jest.fn(async () => ({ page: [], isDone: true, continueCursor: null, total: 0 })) };
  (useConvex as jest.Mock).mockReturnValue(client);
  (useQuery as jest.Mock).mockImplementation((reference, args) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(reference);
    if (name === "wallet:getSummary") return { balance: 100, heldBalance: 0 };
    if (name === "bookings:listIntentsByUser") return [];
    if (name === "easypaisa:getCapability") return { available: false, reason: "Unavailable" };
    return undefined;
  });
});

afterEach(() => jest.useRealTimers());

const historyRow = (title: string) => ({ id: title, title, amount: 10, createdAt: 100, kind: "deposit", status: "completed", reference: null });
const openTransactions = async () => {
  const user = userEvent.setup();
  await user.press(screen.getByText(/^Transactions \(/));
  return user;
};

test("wallet overview renders balance and zero-count states without primitive children", async () => {
  expect(() => render(<WalletScreen />)).not.toThrow();
  expect(await screen.findByText("Wallet Balance")).toBeOnTheScreen();
  expect(screen.getByText("My Requests")).toBeOnTheScreen();
  expect(screen.getByText("Offers Received")).toBeOnTheScreen();
}, 15000);

test("a pending booking-intent subscription does not block balance or history", async () => {
  const query = jest.fn(async () => ({ page: [], isDone: true, continueCursor: null, total: 0 }));
  (useConvex as jest.Mock).mockReturnValue({ query });
  (useQuery as jest.Mock).mockImplementation((reference, args) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(reference);
    if (name === "bookings:listIntentsByUser") return undefined;
    if (name === "wallet:getSummary") return { balance: 100, heldBalance: 0 };
    if (name === "easypaisa:getCapability") return { available: false, reason: "Unavailable" };
    return undefined;
  });

  render(<WalletScreen />);
  expect(await screen.findByText("Wallet Balance")).toBeOnTheScreen();
  expect(screen.getByText(/Booking payment totals are loading/)).toBeOnTheScreen();
  expect(screen.queryByText("Total Spent")).not.toBeOnTheScreen();

  await openTransactions();
  await waitFor(() => expect(query).toHaveBeenCalledTimes(1));
});

test("overview does not wait for transaction history, and service-read timeout offers retry", async () => {
  jest.useFakeTimers();
  mockGetOffersForUser.mockImplementation(() => new Promise(() => {}));
  const query = jest.fn(async () => ({ page: [], isDone: true, continueCursor: null, total: 0 }));
  (useConvex as jest.Mock).mockReturnValue({ query });

  render(<WalletScreen />);
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(query).not.toHaveBeenCalled();

  await act(async () => {
    jest.advanceTimersByTime(15_000);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });

  expect(screen.getByText("Wallet Balance")).toBeOnTheScreen();
  expect(screen.getByText("Wallet request and offer counts could not be refreshed.")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Retry wallet activity" })).toBeOnTheScreen();
});

test("an unresolved wallet summary stops blocking the screen and never displays zero as its balance", async () => {
  jest.useFakeTimers();
  (useQuery as jest.Mock).mockImplementation((reference, args) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(reference);
    if (name === "wallet:getSummary") return undefined;
    if (name === "bookings:listIntentsByUser") return [];
    if (name === "easypaisa:getCapability") return { available: false, reason: "Unavailable" };
    return undefined;
  });

  render(<WalletScreen />);
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(screen.queryByText("Wallet Balance")).not.toBeOnTheScreen();

  await act(async () => {
    jest.advanceTimersByTime(14_999);
    await Promise.resolve();
  });
  expect(screen.queryByText("Wallet Balance")).not.toBeOnTheScreen();

  await act(async () => {
    jest.advanceTimersByTime(1);
    await Promise.resolve();
  });
  expect(screen.getByText("Wallet Balance")).toBeOnTheScreen();
  expect(screen.getByText("Your balance could not be loaded. Reconnect and return to Wallet to retry.")).toBeOnTheScreen();
  expect(screen.getAllByText("Unavailable").length).toBeGreaterThanOrEqual(4);
  expect(screen.queryByText("PKR 0")).not.toBeOnTheScreen();
});

test("a first-page history timeout exits the spinner and exposes retry", async () => {
  jest.useFakeTimers();
  const query = jest.fn(() => new Promise(() => {}));
  (useConvex as jest.Mock).mockReturnValue({ query });
  render(<WalletScreen />);
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  await user.press(screen.getByText(/^Transactions \(/));
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(query).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("History is unavailable. Retry to continue.")).not.toBeOnTheScreen();

  await act(async () => {
    jest.advanceTimersByTime(15_000);
    await Promise.resolve();
    await Promise.resolve();
  });

  expect(screen.getByText("History is unavailable. Retry to continue.")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Retry history" })).toBeOnTheScreen();
});

test("an empty page offers explicit continuation and uses the complete-history cursor", async () => {
  const query = jest.fn().mockResolvedValueOnce({ page: [], isDone: false, continueCursor: "older-cursor" })
    .mockResolvedValueOnce({ page: [historyRow("Older transaction")], isDone: true, continueCursor: null });
  (useConvex as jest.Mock).mockReturnValue({ query });
  render(<WalletScreen />);
  const user = await openTransactions();
  const button = await screen.findByRole("button", { name: "Load older transactions" });
  expect(query).toHaveBeenCalledTimes(1);
  expect(screen.getByText("No matching transactions on this page")).toBeOnTheScreen();
  await user.press(button);
  expect(await screen.findByText("Older transaction")).toBeOnTheScreen();
  expect(query).toHaveBeenCalledTimes(2);
  expect(getFunctionName(query.mock.calls[1][0])).toBe("wallet:listCompleteHistoryPage");
  expect(query.mock.calls[1][1]).toMatchObject({ cursor: "older-cursor", userId: "wallet-owner" });
  expect(screen.queryByRole("button", { name: "Load older transactions" })).not.toBeOnTheScreen();
  expect(screen.queryByText(/total|Contact support if you need a complete statement/)).not.toBeOnTheScreen();
});

test("an empty filtered history keeps filter controls available to reset the filter", async () => {
  const query = jest.fn().mockResolvedValue({ page: [], isDone: true, continueCursor: null });
  (useConvex as jest.Mock).mockReturnValue({ query });
  render(<WalletScreen />);
  const user = await openTransactions();

  const openFilters = await screen.findByRole("button", { name: "Filter transactions" });
  await user.press(openFilters);
  await user.press(screen.getByText("Refund"));
  await user.press(screen.getByText("Done"));
  expect(await screen.findByText("No transactions match the active filters.")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Filter transactions" })).toBeOnTheScreen();

  await user.press(screen.getByRole("button", { name: "Filter transactions" }));
  await user.press(screen.getByText("Reset"));
  await user.press(screen.getByText("Done"));
  await waitFor(() => expect(query).toHaveBeenLastCalledWith(
    expect.anything(),
    expect.objectContaining({ filters: expect.objectContaining({ type: "all" }) }),
  ));
  expect(await screen.findByText("No matching transactions")).toBeOnTheScreen();
});

test("a failed continuation preserves loaded records and retries the same cursor", async () => {
  const query = jest.fn().mockResolvedValueOnce({ page: [historyRow("Recent transaction")], isDone: false, continueCursor: "same-cursor" })
    .mockRejectedValueOnce(new Error("secret-backend-details"))
    .mockResolvedValueOnce({ page: [historyRow("Older transaction")], isDone: true, continueCursor: null });
  (useConvex as jest.Mock).mockReturnValue({ query });
  render(<WalletScreen />);
  const user = await openTransactions();
  await user.press(await screen.findByRole("button", { name: "Load older transactions" }));
  const retry = await screen.findByRole("button", { name: "Retry history" });
  expect(screen.getByText("Recent transaction")).toBeOnTheScreen();
  expect(screen.queryByText("secret-backend-details")).not.toBeOnTheScreen();
  await user.press(retry);
  expect(await screen.findByText("Older transaction")).toBeOnTheScreen();
  expect(query.mock.calls.slice(1).map(([, args]) => args.cursor)).toEqual(["same-cursor", "same-cursor"]);
});

test("a loaded previous account and its late continuation cannot appear under the new account", async () => {
  let resolve!: (value: any) => void;
  const pending = new Promise(done => { resolve = done; });
  const query = jest.fn().mockResolvedValueOnce({ page: [historyRow("Owner private transaction")], isDone: false, continueCursor: "owner-cursor" })
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce({ page: [historyRow("Other transaction")], isDone: true, continueCursor: null });
  (useConvex as jest.Mock).mockReturnValue({ query });
  const view = render(<WalletScreen />);
  const user = await openTransactions();
  await user.press(await screen.findByRole("button", { name: "Load older transactions" }));
  mockUser = { _id: "wallet-other", email: "other@example.test", username: "other" };
  view.rerender(<WalletScreen />);
  expect(screen.queryByText("Owner private transaction")).not.toBeOnTheScreen();
  expect(await screen.findByText("Other transaction")).toBeOnTheScreen();
  resolve({ page: [historyRow("Late private transaction")], isDone: false, continueCursor: "private-cursor" });
  await pending;
  expect(screen.queryByText("Late private transaction")).not.toBeOnTheScreen();
  expect(screen.getByText("Other transaction")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Load older transactions" })).not.toBeOnTheScreen();
});

test("unmounted history responses cannot surface through a new wallet instance", async () => {
  let resolve!: (value: any) => void;
  const pending = new Promise(done => { resolve = done; });
  const query = jest.fn().mockReturnValueOnce(pending)
    .mockResolvedValueOnce({ page: [], isDone: true, continueCursor: null });
  (useConvex as jest.Mock).mockReturnValue({ query });
  const first = render(<WalletScreen />);
  await openTransactions();
  await waitFor(() => expect(query).toHaveBeenCalledTimes(1));
  first.unmount();
  render(<WalletScreen />);
  await openTransactions();
  resolve({ page: [historyRow("Unmounted private transaction")], isDone: false, continueCursor: "private-cursor" });
  await pending;
  expect(screen.queryByText("Unmounted private transaction")).not.toBeOnTheScreen();
  expect(mockToast).not.toHaveBeenCalled();
});
