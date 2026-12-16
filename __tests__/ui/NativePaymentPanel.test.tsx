import React from "react";
import { render, screen, userEvent } from "@testing-library/react-native";
import { useMutation, useQuery } from "convex/react";
import { getFunctionName } from "convex/server";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import NativePaymentPanel, { PaymentStatus } from "../../src/features/payments/NativePaymentPanel";

const intentId = "synthetic-intent" as Id<"paymentIntents">;
const quote = { intentId, environment: "synthetic" as const, purpose: { kind: "wallet_topup" as const },
  quote: { version: 1 as const, source: "customer_topup" as const, currency: "PKR" as const, amountMinor: 1001 }, state: "created" as const, createdAt: 1 };
const payment = { attemptId: "synthetic-attempt" as Id<"paymentTransactions">, provider: "mock" as const, environment: "synthetic" as const,
  simulation: true as const, paymentState: "paid" as const, verificationState: "synthetic" as const, applicationState: "pending" as const,
  fulfillmentState: "not_applicable" as const, successful: false, receiptId: "synthetic-receipt" as Id<"paymentReceipts">, walletTransactionId: null };
let capabilities = { syntheticIntentCreation: true, initiationAvailable: true };
const historyItem = { intentId, amountMinor: 1001, currency: "PKR" as const, createdAt: 1,
  status: "paid" as const, verification: "synthetic" as const, application: "applied" as const, reference: "mock:synthetic-intent" };
let history = { page: [historyItem], isDone: true, continueCursor: "" };
let selectedStatus: FunctionReturnType<typeof api.payments.getStatus> | undefined;
const create = jest.fn();
const initiate = jest.fn();
const cancel = jest.fn();

beforeEach(() => {
  capabilities = { syntheticIntentCreation: true, initiationAvailable: true };
  history = { page: [historyItem], isDone: true, continueCursor: "" };
  selectedStatus = quote;
  create.mockReset().mockResolvedValue(quote);
  initiate.mockReset().mockResolvedValue({ attemptId: payment.attemptId, status: "pending" });
  cancel.mockReset().mockResolvedValue({ attemptId: payment.attemptId, status: "cancelled" });
  (useQuery as jest.Mock).mockImplementation((reference, args) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(reference);
    if (name === "payments:getCapabilities") return capabilities;
    if (name === "payments:listMyHistory") return history;
    if (name === "payments:getStatus") return selectedStatus;
    throw new Error(`Unexpected query: ${name}`);
  });
  (useMutation as jest.Mock).mockImplementation((reference) => {
    const name = getFunctionName(reference);
    if (name === "payments:createIntent") return create;
    if (name === "payments:initiate") return initiate;
    if (name === "payments:requestCancellation") return cancel;
    throw new Error(`Unexpected mutation: ${name}`);
  });
});

test("quote review uses exact cents and initiation sends only the stored intent ID", async () => {
  initiate.mockResolvedValue({ attemptId: payment.attemptId, status: "paid" });
  const user = userEvent.setup();
  render(<NativePaymentPanel enabled />);
  await user.type(screen.getByLabelText("Test top-up amount in PKR"), "0.29");
  await user.press(screen.getByRole("button", { name: "Review test top-up" }));
  expect(create).toHaveBeenCalledWith({ purpose: { kind: "wallet_topup" }, amount: 0.29, currency: "PKR", requestKey: expect.stringMatching(/^native:/) });
  await user.press(await screen.findByRole("button", { name: "Start simulation" }));
  expect(initiate).toHaveBeenCalledWith({ intentId });
  expect(screen.getByText("Simulation · Test funds only")).toBeVisible();
  expect(screen.queryByText("Test funds added to your wallet.")).not.toBeOnTheScreen();
});

test("lost quote response retries the same request identity", async () => {
  const user = userEvent.setup();
  create.mockRejectedValueOnce(new Error("response lost"));
  render(<NativePaymentPanel enabled />);
  await user.type(screen.getByLabelText("Test top-up amount in PKR"), "10.01");
  await user.press(screen.getByRole("button", { name: "Review test top-up" }));
  await screen.findByText(/Could not confirm the request/);
  await user.press(screen.getByRole("button", { name: "Review test top-up" }));
  await screen.findByRole("button", { name: "Start simulation" });
  expect(create).toHaveBeenCalledTimes(2);
  expect(create.mock.calls[1][0]).toEqual(create.mock.calls[0][0]);
});

test.each(["1.001", "-1", "0", "Infinity"])("invalid customer amount %s cannot create a quote", async (amount) => {
  const user = userEvent.setup();
  render(<NativePaymentPanel enabled />);
  await user.type(screen.getByLabelText("Test top-up amount in PKR"), amount);
  await user.press(screen.getByRole("button", { name: "Review test top-up" }));
  expect(screen.getByText(/Enter a positive PKR amount/)).toBeVisible();
  expect(create).not.toHaveBeenCalled();
});

test("history reopens received funds without presenting success or a cancellation button", async () => {
  selectedStatus = { ...quote, payment };
  const user = userEvent.setup();
  render(<NativePaymentPanel enabled />);
  await user.press(screen.getByRole("button", { name: `Open test payment ${intentId}` }));
  expect(screen.getByText(/Simulated payment received. Wallet update pending/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Cancel simulation" })).not.toBeOnTheScreen();
  expect(screen.queryByText("Test funds added to your wallet.")).not.toBeOnTheScreen();
  await user.press(screen.getByRole("button", { name: "Recover simulation" }));
  expect(initiate).toHaveBeenCalledWith({ intentId });
  expect(create).not.toHaveBeenCalled();
});

test("disabled writes keep applied history readable with explicit test-funds labels", async () => {
  capabilities = { syntheticIntentCreation: false, initiationAvailable: false };
  selectedStatus = { ...quote, payment: { ...payment, applicationState: "applied", successful: true } };
  const user = userEvent.setup();
  render(<NativePaymentPanel enabled />);
  await user.press(screen.getByRole("button", { name: `Open test payment ${intentId}` }));
  expect(screen.getByText("Test funds added to your wallet.")).toBeVisible();
  expect(screen.getByText("Simulation · Test funds only")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Review test top-up" })).not.toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Recover simulation" })).not.toBeOnTheScreen();
});

test("history pagination requests ten items without background polling", async () => {
  history = { page: [historyItem], isDone: false, continueCursor: "owned-next-page" };
  const user = userEvent.setup();
  render(<NativePaymentPanel enabled />);
  await user.press(screen.getByRole("button", { name: "Older simulations" }));
  expect(useQuery).toHaveBeenCalledWith(api.payments.listMyHistory, { paginationOpts: { numItems: 10, cursor: "owned-next-page" } });
  await user.press(screen.getByRole("button", { name: "Latest simulations" }));
  expect((useQuery as jest.Mock).mock.calls.filter(([ref]) => getFunctionName(ref) === "payments:listMyHistory").at(-1)?.[1])
    .toEqual({ paginationOpts: { numItems: 10, cursor: null } });
});

test("history displays authoritative amount, status, timestamp and safe reference", () => {
  render(<NativePaymentPanel enabled />);
  expect(screen.getByText("PKR 10.01")).toBeVisible();
  expect(screen.getByText("Applied to test wallet")).toBeVisible();
  expect(screen.getByText(/Reference: mock:synthetic-intent/)).toBeVisible();
  expect(screen.getByText("TEST")).toBeVisible();
});

test("a paid marker or optimistic mutation response cannot render applied success", () => {
  render(<PaymentStatus status={{ ...quote, payment }} />);
  expect(screen.queryByText("Test funds added to your wallet.")).not.toBeOnTheScreen();
  expect(screen.getByText(/Wallet update pending/)).toBeVisible();
});

test.each(["failed", "expired", "cancelled"] as const)("%s state is explicit and has no false success", (state) => {
  render(<PaymentStatus status={{ ...quote, payment: { ...payment, paymentState: state, verificationState: "not_verified", applicationState: "not_started", receiptId: null } }} />);
  expect(screen.getByText(`Simulation ${state}. No test funds were added.`)).toBeVisible();
  expect(screen.queryByText("Test funds added to your wallet.")).not.toBeOnTheScreen();
});

test("pending simulation can be cancelled using only its owned intent ID", async () => {
  selectedStatus = { ...quote, payment: { ...payment, paymentState: "pending", verificationState: "not_verified", applicationState: "not_started", receiptId: null } };
  const user = userEvent.setup();
  render(<NativePaymentPanel enabled />);
  await user.press(screen.getByRole("button", { name: `Open test payment ${intentId}` }));
  expect(screen.getByText(/Simulation pending/)).toBeVisible();
  await user.press(screen.getByRole("button", { name: "Cancel simulation" }));
  expect(cancel).toHaveBeenCalledWith({ intentId });
  expect(screen.queryByText("Simulation cancelled. No test funds were added.")).not.toBeOnTheScreen();
});

test("changing history selection clears the previous success while new status loads", async () => {
  const otherId = "second-intent" as Id<"paymentIntents">;
  history.page = [historyItem, { ...historyItem, intentId: otherId }];
  selectedStatus = { ...quote, payment: { ...payment, applicationState: "applied", successful: true } };
  const user = userEvent.setup();
  render(<NativePaymentPanel enabled />);
  await user.press(screen.getByRole("button", { name: `Open test payment ${intentId}` }));
  expect(screen.getByText("Test funds added to your wallet.")).toBeVisible();
  selectedStatus = undefined;
  await user.press(screen.getByRole("button", { name: `Open test payment ${otherId}` }));
  expect(screen.getByText("Loading payment status…")).toBeVisible();
  expect(screen.queryByText("Test funds added to your wallet.")).not.toBeOnTheScreen();
  expect(useQuery).toHaveBeenCalledWith(api.payments.getStatus, { intentId: otherId });
});

test("disabled environment with no synthetic history does not present a simulator", () => {
  capabilities = { syntheticIntentCreation: false, initiationAvailable: false };
  history.page = [];
  render(<NativePaymentPanel />);
  expect(screen.queryByText("Payment simulation")).not.toBeOnTheScreen();
  expect(create).not.toHaveBeenCalled();
});

test("enabled simulator renders its empty history copy inside native text content", () => {
  history.page = [];
  render(<NativePaymentPanel enabled />);
  expect(screen.getByText("Simulation history")).toBeOnTheScreen();
  expect(screen.getByText("No simulations yet")).toBeOnTheScreen();
  expect(screen.getByText("Test top-ups you start will appear here with their current status.")).toBeOnTheScreen();
});
