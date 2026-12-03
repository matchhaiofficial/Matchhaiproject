import React from "react";
import { ActivityIndicator, Alert } from "react-native";
import { act, render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { useMutation, usePaginatedQuery } from "convex/react";
import BlockedPlayersScreen from "../../app/(player)/blocked-players";

const mockUnblock = jest.fn();
const mockLoadMore = jest.fn();
let mockPage: { results: any[]; status: string; loadMore: typeof mockLoadMore };
const mockToast = jest.fn();
const mockBack = jest.fn();
let mockQueryError = false;
let consoleErrorSpy: jest.SpyInstance | null = null;

jest.mock("convex/react", () => ({
  useMutation: () => mockUnblock,
  usePaginatedQuery: () => {
    if (mockQueryError) throw new Error("query unavailable");
    return mockPage;
  },
}));
jest.mock("expo-router", () => ({ useRouter: () => ({ back: mockBack }) }));
jest.mock("../../src/hooks/useToast", () => ({ useToast: () => ({ showToast: mockToast }) }));
jest.mock("../../src/components/AppHeader", () => {
  const React = require("react");
  const { Pressable, Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ title, onBack }: { title: string; onBack: () => void }) => React.createElement(
      Pressable,
      { accessibilityRole: "button", accessibilityLabel: `Back from ${title}`, onPress: onBack },
      React.createElement(Text, null, title),
    ),
  };
});

describe("Blocked Players screen", () => {
  let alertSpy: jest.SpyInstance;
  let alertButtons: Parameters<typeof Alert.alert>[2];

  beforeEach(() => {
    mockPage = { results: [], status: "Exhausted", loadMore: mockLoadMore };
    mockLoadMore.mockReset();
    mockUnblock.mockReset().mockResolvedValue(undefined);
    mockToast.mockReset();
    mockBack.mockReset();
    mockQueryError = false;
    consoleErrorSpy = null;
    alertButtons = undefined;
    alertSpy = jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => {
      alertButtons = buttons;
    });
  });

  afterEach(() => {
    alertSpy.mockRestore();
    consoleErrorSpy?.mockRestore();
  });

  it("renders the empty state when the list is exhausted", () => {
    render(<BlockedPlayersScreen />);
    expect(screen.getByText("No blocked players")).toBeOnTheScreen();
    expect(screen.getByText("Players you block will appear here.")).toBeOnTheScreen();
  });

  it("returns to the previous settings screen from the header", async () => {
    render(<BlockedPlayersScreen />);
    const user = userEvent.setup();
    await user.press(screen.getByRole("button", { name: "Back from Blocked Players" }));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("shows a loading indicator before the first page arrives", () => {
    mockPage = { results: [], status: "LoadingFirstPage", loadMore: mockLoadMore };
    const view = render(<BlockedPlayersScreen />);
    expect(view.UNSAFE_getByType(ActivityIndicator)).toBeTruthy();
    expect(screen.queryByText("No blocked players")).toBeNull();
  });

  it("shows a recoverable list error and retries by remounting the paginated query", async () => {
    consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    mockQueryError = true;
    const view = render(<BlockedPlayersScreen />);
    expect(screen.getByText("Blocked players could not be loaded.")).toBeOnTheScreen();

    mockQueryError = false;
    const user = userEvent.setup();
    await user.press(screen.getByText("Retry"));

    expect(screen.getByText("No blocked players")).toBeOnTheScreen();
    expect(view.UNSAFE_queryAllByType(ActivityIndicator)).toHaveLength(0);
  });

  it("paginates populated entries and keeps deleted targets available to unblock", async () => {
    mockPage = {
      results: [
        { blockId: "block-1", userId: "player-1", username: "player_one", fullName: "Player One", createdAt: 1 },
        { blockId: "block-2", userId: "deleted-player", username: undefined, fullName: undefined, createdAt: 2 },
      ],
      status: "CanLoadMore",
      loadMore: mockLoadMore,
    };
    render(<BlockedPlayersScreen />);
    expect(screen.getByText("Player One")).toBeOnTheScreen();
    expect(screen.getByText("Unavailable player")).toBeOnTheScreen();

    const user = userEvent.setup();
    await user.press(screen.getByText("Load more"));
    expect(mockLoadMore).toHaveBeenCalledWith(25);
  });

  it("requires confirmation and refreshes the list after a successful unblock", async () => {
    mockPage = {
      results: [{ blockId: "block-1", userId: "player-1", username: "player_one", fullName: "Player One", createdAt: 1 }],
      status: "Exhausted",
      loadMore: mockLoadMore,
    };
    mockUnblock.mockImplementation(async () => {
      mockPage = { results: [], status: "Exhausted", loadMore: mockLoadMore };
    });
    const view = render(<BlockedPlayersScreen />);
    const user = userEvent.setup();
    await user.press(screen.getByLabelText("Unblock player_one"));
    expect(alertSpy).toHaveBeenCalledWith(
      "Unblock this player?",
      expect.stringContaining("Old requests, invitations, and conversations will not be recreated."),
      expect.any(Array),
    );
    expect(mockUnblock).not.toHaveBeenCalled();

    const confirm = alertButtons?.find((button) => button?.text === "Unblock player");
    await act(async () => { await confirm?.onPress?.(); });
    view.rerender(<BlockedPlayersScreen />);
    expect(mockUnblock).toHaveBeenCalledWith({ blockedUserId: "player-1" });
    expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: "Player unblocked" }));
    expect(screen.getByText("No blocked players")).toBeOnTheScreen();
  });

  it("leaves the block intact when the player cancels the unblock confirmation", async () => {
    mockPage = {
      results: [{ blockId: "block-1", userId: "player-1", username: "player_one", fullName: "Player One", createdAt: 1 }],
      status: "Exhausted",
      loadMore: mockLoadMore,
    };
    render(<BlockedPlayersScreen />);
    const user = userEvent.setup();
    await user.press(screen.getByLabelText("Unblock player_one"));

    const cancel = alertButtons?.find((button) => button?.text === "Cancel");
    await act(async () => { await cancel?.onPress?.(); });

    expect(mockUnblock).not.toHaveBeenCalled();
    expect(screen.getByText("Player One")).toBeOnTheScreen();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("disables repeat unblock taps while the mutation is pending", async () => {
    mockPage = {
      results: [{ blockId: "block-1", userId: "player-1", username: "player_one", fullName: "Player One", createdAt: 1 }],
      status: "Exhausted",
      loadMore: mockLoadMore,
    };
    let resolveUnblock: (() => void) | undefined;
    mockUnblock.mockImplementation(() => new Promise<void>((resolve) => { resolveUnblock = resolve; }));
    render(<BlockedPlayersScreen />);
    const user = userEvent.setup();
    await user.press(screen.getByLabelText("Unblock player_one"));
    const confirm = alertButtons?.find((button) => button?.text === "Unblock player");
    let completion: Promise<void> | undefined;
    await act(async () => {
      const pending = confirm?.onPress?.() as unknown;
      if (pending && typeof (pending as Promise<void>).then === "function") completion = pending as Promise<void>;
      await Promise.resolve();
    });

    const unblockButton = screen.getByLabelText("Unblock player_one");
    expect(unblockButton.props.accessibilityState?.disabled).toBe(true);
    await user.press(unblockButton);
    expect(mockUnblock).toHaveBeenCalledTimes(1);

    await act(async () => { resolveUnblock?.(); await completion; });
    await waitFor(() => expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ type: "success" })));
    expect(mockUnblock).toHaveBeenCalledTimes(1);
  });

  it("preserves a failed unblock entry and offers a retry message", async () => {
    mockPage = {
      results: [{ blockId: "block-1", userId: "player-1", username: "player_one", fullName: "Player One", createdAt: 1 }],
      status: "Exhausted",
      loadMore: mockLoadMore,
    };
    mockUnblock.mockRejectedValue(new Error("network unavailable"));
    render(<BlockedPlayersScreen />);
    const user = userEvent.setup();
    await user.press(screen.getByLabelText("Unblock player_one"));
    const confirm = alertButtons?.find((button) => button?.text === "Unblock player");
    await act(async () => { await confirm?.onPress?.(); });

    expect(mockUnblock).toHaveBeenCalledWith({ blockedUserId: "player-1" });
    expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ type: "error", title: "Could not unblock player" }));
    expect(screen.getByText("Player One")).toBeOnTheScreen();
  });
});
