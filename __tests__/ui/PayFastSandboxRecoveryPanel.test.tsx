import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { useAction, useMutation, useQuery } from "convex/react";
import { getFunctionName } from "convex/server";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import PayFastSandboxRecoveryPanel from "../../src/features/payments/PayFastSandboxRecoveryPanel";

jest.mock("expo-secure-store", () => ({ setItemAsync: jest.fn(async () => undefined), getItemAsync: jest.fn(async () => null) }));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(async () => ({ type: "opened" })), WebBrowserPresentationStyle: { FULL_SCREEN: "full-screen" } }));

type Page = FunctionReturnType<typeof api.payments.listMyPayFastSandboxAttempts>;
const row: Page["page"][number] = {
  intentId: "payfast-intent" as Id<"paymentIntents">,
  attemptId: "payfast-attempt" as Id<"paymentTransactions">,
  basketId: "PF-payfast-intent",
  amountMinor: 1500,
  currency: "PKR",
  checkoutState: "token_issued",
  callbackEvidence: "needs_review",
  paymentStatus: "not_verified",
  receiptId: null,
  applicationState: "not_started",
  createdAt: 1,
  updatedAt: 2,
};
let history: Page;
let prepareAttempt: jest.Mock;
let launchCheckout: jest.Mock;

beforeEach(async () => {
  await AsyncStorage.clear();
  prepareAttempt = jest.fn(async () => ({ attempt: { basketId: "PF-payfast-intent" } }));
  launchCheckout = jest.fn(async () => ({ launchUrl: "https://ardent-lynx-28.convex.site/payments/payfast/launch?attemptId=payfast-attempt#opaque", attemptId: "payfast-attempt", expiresAt: Date.now() + 1000 }));
  history = { page: [row], isDone: true, continueCursor: "" };
  (useMutation as jest.Mock).mockImplementation((reference) => {
    const name = getFunctionName(reference);
    if (name === "payments:prepareMyPayFastSandboxAttempt") return prepareAttempt;
    throw new Error(`Unexpected mutation: ${name}`);
  });
  (useAction as jest.Mock).mockReturnValue(launchCheckout);
  (useQuery as jest.Mock).mockImplementation((reference, args) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(reference);
    if (name === "payments:listMyPayFastSandboxAttempts") return history;
    throw new Error(`Unexpected query: ${name}`);
  });
});

test("disabled panel skips the owner history query and renders nothing", () => {
  render(<PayFastSandboxRecoveryPanel enabled={false} ownerId="wallet-owner" />);
  expect(screen.queryByText("PayFast sandbox history")).not.toBeOnTheScreen();
  expect(useQuery).toHaveBeenCalledWith(api.payments.listMyPayFastSandboxAttempts, "skip");
  expect(prepareAttempt).not.toHaveBeenCalled();
});

test("renders owner history with explicit unverified and review states", async () => {
  render(<PayFastSandboxRecoveryPanel enabled ownerId="wallet-owner" />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Prepare sandbox attempt" })).toBeEnabled());
  expect(screen.getByText("PayFast sandbox history")).toBeOnTheScreen();
  expect(screen.getByText("PKR 15.00")).toBeOnTheScreen();
  expect(screen.getByText("Payment: not_verified")).toBeOnTheScreen();
  expect(screen.getByText("Callback: Callback received; review required")).toBeOnTheScreen();
  expect(screen.getByText(/Verified sandbox receipts remain separate from wallet application/)).toBeOnTheScreen();
});

test("empty history and older-page navigation use the bounded owner query", async () => {
  history = { page: [], isDone: false, continueCursor: "next-payfast-page" };
  const user = userEvent.setup();
  render(<PayFastSandboxRecoveryPanel enabled ownerId="wallet-owner" />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Prepare sandbox attempt" })).toBeEnabled());
  expect(screen.getByText("No PayFast sandbox attempts to review.")).toBeOnTheScreen();
  await user.press(screen.getByRole("button", { name: "Older PayFast attempts" }));
  expect(useQuery).toHaveBeenCalledWith(api.payments.listMyPayFastSandboxAttempts, {
    paginationOpts: { numItems: 10, cursor: "next-payfast-page" },
  });
});

test("prepares an owner sandbox attempt without requesting payment", async () => {
  const user = userEvent.setup();
  render(<PayFastSandboxRecoveryPanel enabled ownerId="wallet-owner" />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Prepare sandbox attempt" })).toBeEnabled());
  await user.type(screen.getByLabelText("Sandbox top-up amount in PKR"), "15.25");
  await user.press(screen.getByRole("button", { name: "Prepare sandbox attempt" }));

  await waitFor(() => expect(prepareAttempt).toHaveBeenCalledTimes(1));
  const [args] = prepareAttempt.mock.calls[0];
  expect(args).toMatchObject({ amount: 15.25 });
  expect(args.intentRequestKey).toMatch(/^payfast-sandbox-intent:/);
  expect(args.attemptRequestKey).toMatch(/^payfast-sandbox-attempt:/);
  expect(screen.getByText(/No PayFast request was made and no funds were added/)).toBeOnTheScreen();
});

test("opens the single PKR 100 launch in the system browser and keeps returns unverified", async () => {
  history = { page: [{ ...row, amountMinor: 10000, checkoutState: "not_requested", callbackEvidence: "none" }],
    isDone: true, continueCursor: "" };
  launchCheckout.mockResolvedValue({ launchUrl: "https://ardent-lynx-28.convex.site/payments/payfast/launch?attemptId=payfast-attempt#opaque", attemptId: row.attemptId, expiresAt: Date.now() + 1000 });
  const user = userEvent.setup();
  render(<PayFastSandboxRecoveryPanel enabled ownerId="wallet-owner" />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Start one PKR 100 UAT checkout" })).toBeEnabled());
  await user.press(screen.getByRole("button", { name: "Start one PKR 100 UAT checkout" }));
  await waitFor(() => expect(launchCheckout).toHaveBeenCalledWith({ attemptId: row.attemptId }));
  const browser = require("expo-web-browser").openBrowserAsync;
  await waitFor(() => expect(browser).toHaveBeenCalledWith(expect.stringContaining("#opaque"), expect.any(Object)));
  expect(screen.getByText("Hosted Checkout status")).toBeOnTheScreen();
  expect(screen.getByText(/Awaiting payment verification/)).toBeOnTheScreen();
  expect(screen.getByText(/Browser returns and dismissal do not determine payment status/)).toBeOnTheScreen();
  expect(screen.queryByTestId("payfast-hosted-checkout")).not.toBeOnTheScreen();
  expect(screen.getByText("Payment: not_verified")).toBeOnTheScreen();
});
test("does not offer the UAT launch for another amount", async () => {
  history = { page: [{ ...row, amountMinor: 15000, checkoutState: "not_requested", callbackEvidence: "none" }],
    isDone: true, continueCursor: "" };
  render(<PayFastSandboxRecoveryPanel enabled ownerId="wallet-owner" />);
  await waitFor(() => expect(screen.getByText("PKR 150.00")).toBeOnTheScreen());
  expect(screen.queryByRole("button", { name: "Start one PKR 100 UAT checkout" })).not.toBeOnTheScreen();
  expect(launchCheckout).not.toHaveBeenCalled();
});

test("rejects invalid amount precision before calling the preparation mutation", async () => {
  const user = userEvent.setup();
  render(<PayFastSandboxRecoveryPanel enabled ownerId="wallet-owner" />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Prepare sandbox attempt" })).toBeEnabled());
  await user.type(screen.getByLabelText("Sandbox top-up amount in PKR"), "15.251");
  await user.press(screen.getByRole("button", { name: "Prepare sandbox attempt" }));

  expect(screen.getByText("Enter a positive PKR amount with up to two decimal places.")).toBeOnTheScreen();
  expect(prepareAttempt).not.toHaveBeenCalled();
});

test("reuses the same idempotency keys after an uncertain preparation response", async () => {
  prepareAttempt.mockRejectedValueOnce(new Error("offline"));
  const user = userEvent.setup();
  render(<PayFastSandboxRecoveryPanel enabled ownerId="wallet-owner" />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Prepare sandbox attempt" })).toBeEnabled());
  await user.type(screen.getByLabelText("Sandbox top-up amount in PKR"), "15");
  const button = screen.getByRole("button", { name: "Prepare sandbox attempt" });
  await user.press(button);
  await waitFor(() => expect(screen.getByText(/Could not confirm preparation/)).toBeOnTheScreen());
  await user.press(button);
  await waitFor(() => expect(prepareAttempt).toHaveBeenCalledTimes(2));

  expect(prepareAttempt.mock.calls[1][0].intentRequestKey).toBe(prepareAttempt.mock.calls[0][0].intentRequestKey);
  expect(prepareAttempt.mock.calls[1][0].attemptRequestKey).toBe(prepareAttempt.mock.calls[0][0].attemptRequestKey);
});

test("restores the same idempotency keys after an uncertain response and panel remount", async () => {
  prepareAttempt.mockRejectedValueOnce(new Error("response lost"));
  const user = userEvent.setup();
  const first = render(<PayFastSandboxRecoveryPanel enabled ownerId="wallet-owner" />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Prepare sandbox attempt" })).toBeEnabled());
  await user.type(screen.getByLabelText("Sandbox top-up amount in PKR"), "22.50");
  const button = screen.getByRole("button", { name: "Prepare sandbox attempt" });
  await user.press(button);
  await waitFor(() => expect(screen.getByText(/Could not confirm preparation/)).toBeOnTheScreen());
  const originalArgs = prepareAttempt.mock.calls[0][0];
  first.unmount();

  render(<PayFastSandboxRecoveryPanel enabled ownerId="wallet-owner" />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Prepare sandbox attempt" })).toBeEnabled());
  expect(screen.getByLabelText("Sandbox top-up amount in PKR")).toHaveDisplayValue("22.50");
  expect(screen.getByLabelText("Sandbox top-up amount in PKR")).toHaveProp("editable", false);
  await user.press(screen.getByRole("button", { name: "Prepare sandbox attempt" }));
  await waitFor(() => expect(prepareAttempt).toHaveBeenCalledTimes(2));
  expect(prepareAttempt.mock.calls[1][0]).toMatchObject({
    amount: originalArgs.amount,
    intentRequestKey: originalArgs.intentRequestKey,
    attemptRequestKey: originalArgs.attemptRequestKey,
  });
});

test("does not restore one wallet owner's unresolved draft for another owner", async () => {
  await AsyncStorage.setItem("matchhai.payfast.sandboxPreparationDraft.v1", JSON.stringify({
    amount: 22.5,
    intentKey: "payfast-sandbox-intent:wallet-owner-a-draft",
    attemptKey: "payfast-sandbox-attempt:wallet-owner-a-draft",
  }));

  render(<PayFastSandboxRecoveryPanel enabled ownerId="wallet-owner-b" />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Prepare sandbox attempt" })).toBeEnabled());
  expect(screen.getByLabelText("Sandbox top-up amount in PKR")).toHaveDisplayValue("");
  expect(screen.getByLabelText("Sandbox top-up amount in PKR")).toHaveProp("editable", true);
});
