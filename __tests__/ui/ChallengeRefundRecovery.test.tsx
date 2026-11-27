import React from "react";
import { View } from "react-native";
import { render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { useMutation } from "convex/react";
import type { Id } from "../../convex/_generated/dataModel";
import ChallengeRefundRecovery, { type ChallengeRefundRepairResult } from "../../src/features/payments/ChallengeRefundRecovery";

const owner = "refund-owner" as Id<"users">;
const restored: ChallengeRefundRepairResult = { ok: true, repairedCount: 10, creditedAmount: 150, hasMore: true };
const repair = jest.fn();
beforeEach(() => {
  repair.mockReset().mockResolvedValue(restored);
  (useMutation as jest.Mock).mockReturnValue(repair);
});

test("one explicit press requests one server-authoritative continuation", async () => {
  const onResult = jest.fn();
  const user = userEvent.setup();
  render(<ChallengeRefundRecovery actorUid={owner} onResult={onResult} />);
  expect(repair).not.toHaveBeenCalled();
  await user.press(screen.getByRole("button", { name: "Check remaining refunds" }));
  await waitFor(() => expect(onResult).toHaveBeenCalledWith(restored));
  expect(repair).toHaveBeenCalledTimes(1);
  expect(repair).toHaveBeenCalledWith({ actorUid: owner });
  expect(screen.getByText("Some rejected challenges still need a refund check.")).toBeVisible();
});

test("failure exposes no raw financial context and explicit retry remains available", async () => {
  repair.mockRejectedValueOnce(new Error("PRIVATE-CONTEXT-DO-NOT-DISPLAY"));
  const onResult = jest.fn();
  const user = userEvent.setup();
  render(<ChallengeRefundRecovery actorUid={owner} onResult={onResult} />);
  await user.press(screen.getByRole("button", { name: "Check remaining refunds" }));
  expect(await screen.findByText(/Could not confirm these refunds/)).toBeVisible();
  expect(screen.queryByText(/PRIVATE-CONTEXT/)).not.toBeOnTheScreen();
  expect(onResult).not.toHaveBeenCalled();
  await user.press(screen.getByRole("button", { name: "Check remaining refunds" }));
  await waitFor(() => expect(onResult).toHaveBeenCalledWith(restored));
  expect(repair).toHaveBeenCalledTimes(2);
  expect(repair.mock.calls[1][0]).toEqual(repair.mock.calls[0][0]);
});

test("a pending command coalesces presses and never signals optimistic credit", async () => {
  repair.mockReturnValue(new Promise(() => {}));
  const onResult = jest.fn();
  const user = userEvent.setup();
  render(<ChallengeRefundRecovery actorUid={owner} onResult={onResult} />);
  await user.press(screen.getByRole("button", { name: "Check remaining refunds" }));
  expect(screen.getByRole("button", { name: "Check remaining refunds" })).toBeDisabled();
  await user.press(screen.getByRole("button", { name: "Check remaining refunds" }));
  expect(repair).toHaveBeenCalledTimes(1);
  expect(onResult).not.toHaveBeenCalled();
});

test("changing the keyed owner suppresses the old response and preserves the new owner's request", async () => {
  let resolve!: (result: ChallengeRefundRepairResult) => void;
  const pending = new Promise<ChallengeRefundRepairResult>((done) => { resolve = done; });
  repair.mockReturnValueOnce(pending);
  const oldResult = jest.fn();
  const newResult = jest.fn();
  const other = "refund-other" as Id<"users">;
  const user = userEvent.setup();
  const view = render(<View><ChallengeRefundRecovery key={owner} actorUid={owner} onResult={oldResult} /></View>);
  await user.press(screen.getByRole("button", { name: "Check remaining refunds" }));
  view.rerender(<View><ChallengeRefundRecovery key={other} actorUid={other} onResult={newResult} /></View>);
  resolve(restored);
  await pending;
  expect(oldResult).not.toHaveBeenCalled();
  expect(newResult).not.toHaveBeenCalled();
  await user.press(screen.getByRole("button", { name: "Check remaining refunds" }));
  await waitFor(() => expect(newResult).toHaveBeenCalledWith(restored));
  expect(repair.mock.calls[1][0]).toEqual({ actorUid: other });
});
