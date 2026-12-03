import React from "react";
import { render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { useAction, useConvex, useMutation, useQuery } from "convex/react";
import { useFocusEffect } from "expo-router";
import { getFunctionName } from "convex/server";
import WalletScreen from "../../app/(player)/wallet";

const mockToast = jest.fn();
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
let mockUser = { _id: "wallet-owner", email: "owner@example.test", username: "owner" };
jest.mock("../../src/context/AuthContext", () => ({ useAuth: () => ({ user: mockUser, loading: false }) }));
jest.mock("../../src/hooks/useToast", () => ({ useToast: () => ({ showToast: mockToast }) }));
jest.mock("../../src/hooks/usePerfLoadingDeps", () => ({ usePerfLoadingDeps: () => {} }));
jest.mock("../../src/hooks/useRouteLogger", () => ({ useRouteLogger: () => {} }));
jest.mock("../../src/components/Screen", () => {
  const React = require("react");
  const { View } = require("react-native");
  return { __esModule: true, default: ({ children }: { children: React.ReactNode }) => React.createElement(View, null, children) };
});
jest.mock("../../src/components/AppHeader", () => ({ __esModule: true, default: () => null }));
jest.mock("../../src/components/SegmentedTabs", () => ({ __esModule: true, default: () => null }));
jest.mock("../../src/features/payments/NativePaymentPanel", () => ({ __esModule: true, default: () => null }));
jest.mock("../../src/components/AppModalPrimitives", () => ({ AppDrawer: () => null, AppDialog: () => null,
  AppModalBody: () => null, AppModalFooter: () => null, AppModalHeader: () => null }));
jest.mock("../../src/services/convex/bookingRequestService", () => ({
  getUserRequests: jest.fn(async () => ({ ok: true, data: [] })), getOffersForUser: jest.fn(async () => ({ ok: true, data: [] })),
}));
jest.mock("../../src/utils/perfInstrumentation", () => ({ Perf: { measureAsync: (_name: string, work: () => unknown) => work(), metric: () => {} } }));

const repair = jest.fn();
const empty = { ok: true, repairedCount: 0, creditedAmount: 0, hasMore: false };
beforeEach(() => {
  mockUser = { _id: "wallet-owner", email: "owner@example.test", username: "owner" };
  mockToast.mockReset();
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

test("automatic repair cannot disclose a refunded amount after the wallet unmounts", async () => {
  let resolve!: (result: typeof empty) => void;
  const pending = new Promise<typeof empty>((done) => { resolve = done; });
  repair.mockReturnValueOnce(pending);
  const view = render(<WalletScreen />);
  await waitFor(() => expect(repair).toHaveBeenCalledTimes(1));
  view.unmount();
  resolve({ ok: true, repairedCount: 10, creditedAmount: 150, hasMore: true });
  await pending;
  expect(mockToast).not.toHaveBeenCalled();
});

test("automatic old-owner response cannot change the new owner's continuation or toast", async () => {
  let resolve!: (result: typeof empty) => void;
  const pending = new Promise<typeof empty>((done) => { resolve = done; });
  repair.mockReturnValueOnce(pending);
  const view = render(<WalletScreen />);
  await waitFor(() => expect(repair).toHaveBeenCalledTimes(1));
  mockUser = { _id: "wallet-other", email: "other@example.test", username: "other" };
  view.rerender(<WalletScreen />);
  await waitFor(() => expect(repair).toHaveBeenCalledTimes(2));
  resolve({ ok: true, repairedCount: 10, creditedAmount: 150, hasMore: true });
  await pending;
  expect(mockToast).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Check remaining refunds" })).not.toBeOnTheScreen();
});

test("one automatic command reveals explicit continuation and each press runs only one more command", async () => {
  repair.mockResolvedValueOnce({ ok: true, repairedCount: 10, creditedAmount: 150, hasMore: true })
    .mockResolvedValueOnce({ ok: true, repairedCount: 1, creditedAmount: 15, hasMore: false });
  const user = userEvent.setup();
  render(<WalletScreen />);
  const button = await screen.findByRole("button", { name: "Check remaining refunds" });
  expect(repair).toHaveBeenCalledTimes(1);
  await user.press(button);
  await waitFor(() => expect(screen.queryByRole("button", { name: "Check remaining refunds" })).not.toBeOnTheScreen());
  expect(repair).toHaveBeenCalledTimes(2);
  expect(mockToast.mock.calls.map(([message]) => message.message)).toEqual(["PKR 150 was returned to your wallet.", "PKR 15 was returned to your wallet."]);
});

test("failed automatic repair shows a user-triggered retry", async () => {
  repair.mockRejectedValueOnce(new Error("synthetic repair interruption"))
    .mockResolvedValueOnce({ ...empty, repairedCount: 1, creditedAmount: 15, hasMore: true });
  const user = userEvent.setup();
  render(<WalletScreen />);

  expect(await screen.findByText("We could not confirm whether rejected challenge refunds finished.")).toBeOnTheScreen();
  const retry = screen.getByRole("button", { name: "Check remaining refunds" });
  await user.press(retry);
  await waitFor(() => expect(screen.queryByText("We could not confirm whether rejected challenge refunds finished.")).not.toBeOnTheScreen());
  expect(screen.getByRole("button", { name: "Check remaining refunds" })).toBeOnTheScreen();
  expect(repair).toHaveBeenCalledTimes(2);
});
