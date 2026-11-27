import React from "react";
import { render, screen, userEvent } from "@testing-library/react-native";
import { usePaginatedQuery, useQuery } from "convex/react";
import { getFunctionName } from "convex/server";
import ZoneWalletScreen from "../../app/zone/wallet";

jest.mock("../../src/hooks/useZoneData", () => ({ useZoneData: () => ({ zone: { _id: "synthetic-zone", branches: [{ id: "b1", name: "Main" }] } }) }));
jest.mock("../../src/hooks/useTabBarClearance", () => ({ useTabBarClearance: () => 24 }));
jest.mock("../../src/hooks/useRouteLogger", () => ({ useRouteLogger: () => {} }));
jest.mock("../../src/components/AppHeader", () => ({ __esModule: true, default: () => null }));
jest.mock("../../src/components/Screen", () => {
  const React = require("react"); const { View } = require("react-native");
  return { __esModule: true, default: ({ children }: { children: React.ReactNode }) => React.createElement(View, null, children) };
});
const loadMore = jest.fn();
beforeEach(() => {
  loadMore.mockReset();
  (useQuery as jest.Mock).mockReturnValue({ availableBalance: 0.29, pendingWithdrawals: 0, pendingBalance: 0, pendingEarningCount: 0,
    pendingEarnings: 0, todayEarned: 0, weekEarned: 0, monthEarned: 0, totalEarned: 0, totalWithdrawn: 0 });
  (usePaginatedQuery as jest.Mock).mockReturnValue({ results: [], status: "Exhausted", loadMore });
});

test("venue available balance displays actual cents", () => {
  render(<ZoneWalletScreen />);
  expect(screen.getByText("Rs 0.29")).toBeOnTheScreen();
});

test("transaction amount displays cents and the native caller uses complete history", async () => {
  (usePaginatedQuery as jest.Mock).mockReturnValue({ results: [{ _id: "synthetic-row", type: "deposit", status: "completed", amount: 0.29,
    source: "matchroom_completion_payout", createdAt: 1000, reference: "synthetic" }], status: "Exhausted", loadMore });
  const user = userEvent.setup(); render(<ZoneWalletScreen />);
  await user.press(screen.getByText("Transactions"));
  expect(screen.getByText("+Rs 0.29")).toBeOnTheScreen();
  const reference = (usePaginatedQuery as jest.Mock).mock.calls[(usePaginatedQuery as jest.Mock).mock.calls.length - 1][0];
  expect(getFunctionName(reference)).toBe("zoneWallet:listCompleteTransactionsPage");
});

test("an empty branch page still exposes one explicit continuation without claiming no history", async () => {
  (usePaginatedQuery as jest.Mock).mockReturnValue({ results: [], status: "CanLoadMore", loadMore });
  const user = userEvent.setup(); render(<ZoneWalletScreen />);
  await user.press(screen.getByText("Main"));
  await user.press(screen.getByText("Transactions"));
  expect(screen.getByText("No matching transactions on this page")).toBeOnTheScreen();
  expect(screen.queryByText("No transactions for this branch yet")).not.toBeOnTheScreen();
  expect(loadMore).not.toHaveBeenCalled();
  await user.press(screen.getByRole("button", { name: "Load older transactions" }));
  expect(loadMore).toHaveBeenCalledTimes(1); expect(loadMore).toHaveBeenCalledWith(20);
  expect((usePaginatedQuery as jest.Mock).mock.calls[(usePaginatedQuery as jest.Mock).mock.calls.length - 1][1]).toEqual({ branchId: "b1" });
});
