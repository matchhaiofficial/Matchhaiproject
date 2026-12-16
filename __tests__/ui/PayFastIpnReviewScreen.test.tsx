import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

const mockGetPayFastIpnReviewPage = jest.fn();

jest.mock("expo-router", () => ({
  router: { back: jest.fn() },
  useFocusEffect: (callback: () => void | (() => void)) => require("react").useEffect(callback, [callback]),
}));
jest.mock("../../src/components/Screen", () => {
  const ReactModule = require("react");
  const { View } = require("react-native");
  return ({ children }: { children: React.ReactNode }) => ReactModule.createElement(View, null, children);
});
jest.mock("../../src/components/AdminSurface", () => {
  const ReactModule = require("react");
  const { Text, View } = require("react-native");
  return {
    AdminEmptyStateCard: ({ title }: { title: string }) => ReactModule.createElement(Text, null, title),
    AdminInfoLine: ({ label, value }: { label: string; value: string }) => ReactModule.createElement(Text, null, `${label}: ${value}`),
    AdminListCard: ({ title, children }: { title: string; children: React.ReactNode }) => ReactModule.createElement(View, null,
      ReactModule.createElement(Text, null, title), children),
    AdminPageHeader: ({ title }: { title: string }) => ReactModule.createElement(Text, null, title),
  };
});
jest.mock("../../src/components/AppPrimitives", () => {
  const ReactModule = require("react");
  const { Pressable, Text } = require("react-native");
  return {
    AppButton: ({ children, onPress }: { children: React.ReactNode; onPress: () => void }) => ReactModule.createElement(
      Pressable, { onPress }, ReactModule.createElement(Text, null, children)),
    StatusPill: ({ label }: { label: string }) => ReactModule.createElement(Text, null, label),
  };
});
jest.mock("../../src/hooks/useTabBarClearance", () => ({ useTabBarClearance: () => 0 }));
jest.mock("../../src/hooks/useToast", () => ({ useToast: () => ({ showToast: jest.fn() }) }));
jest.mock("../../src/services/convex/superAdminService", () => ({
  getPayFastIpnReviewPage: (...args: unknown[]) => mockGetPayFastIpnReviewPage(...args),
}));

import PayFastIpnReviewScreen from "../../app/super-admin/payfast-ipn-review";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => { resolve = resolvePromise; });
  return { promise, resolve };
}

function page(transactionId: string, state: "needs_review" | "conflict") {
  return {
    ok: true as const,
    data: {
      page: [{
        id: transactionId,
        transactionId,
        state,
        attemptStatus: state === "conflict" ? "pending" : "created",
        attemptAmountMinor: 10000,
        attemptCurrency: "PKR",
        ownerDisplayName: "QA Player",
        currency: "PKR",
        reportedAmount: "100",
        basketId: "basket_1",
        errorCode: "OK",
        qrType: null,
        amountBinding: "none",
        transactionAmount: null,
        amountMatchesQuote: null,
        hasValidationData: false,
        firstReceivedAt: 1000,
        lastReceivedAt: 1000,
        deliveryCount: 1,
        conflictCount: 0,
        issueCodes: [],
      }],
      continueCursor: "cursor",
      isDone: true,
    },
  };
}

describe("PayFastIpnReviewScreen", () => {
  beforeEach(() => jest.clearAllMocks());

  it("ignores an older queue response after the admin switches filters", async () => {
    const needsReviewRequest = deferred<ReturnType<typeof page>>();
    const conflictsRequest = deferred<ReturnType<typeof page>>();
    mockGetPayFastIpnReviewPage
      .mockReturnValueOnce(needsReviewRequest.promise)
      .mockReturnValueOnce(conflictsRequest.promise);

    render(<PayFastIpnReviewScreen />);
    await waitFor(() => expect(mockGetPayFastIpnReviewPage).toHaveBeenCalledTimes(1));
    fireEvent.press(screen.getByText("Conflicts"));
    await waitFor(() => expect(mockGetPayFastIpnReviewPage).toHaveBeenCalledTimes(2));

    await act(async () => { conflictsRequest.resolve(page("conflict_txn", "conflict")); });
    expect(screen.getByText("Gateway transaction conflict_txn")).toBeTruthy();
    expect(screen.getByText("Stored attempt amount: PKR 100.00 · not provider-confirmed")).toBeTruthy();
    expect(screen.getByText("Attempt status: pending")).toBeTruthy();

    await act(async () => { needsReviewRequest.resolve(page("old_txn", "needs_review")); });
    expect(screen.getByText("Gateway transaction conflict_txn")).toBeTruthy();
    expect(screen.queryByText("Gateway transaction old_txn")).toBeNull();
  });
});
