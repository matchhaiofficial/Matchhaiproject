import React from "react";
import { Alert, Button } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { usePlayerBlockAction } from "../../src/hooks/usePlayerBlockAction";

const mockBlockUser = jest.fn();
const mockShowToast = jest.fn();
const mockHideToast = jest.fn();
const mockOnBlocked = jest.fn();
jest.mock("convex/react", () => ({ useMutation: () => mockBlockUser }));
jest.mock("../../src/hooks/useToast", () => ({ useToast: () => ({ showToast: mockShowToast, hideToast: mockHideToast }) }));

function Harness() {
  const { confirmBlock } = usePlayerBlockAction({ onBlocked: mockOnBlocked });
  return <Button title="Block player" onPress={() => confirmBlock("target-user", "Player Two")} />;
}

describe("usePlayerBlockAction", () => {
  let alertSpy: jest.SpyInstance;
  let buttons: Parameters<typeof Alert.alert>[2];

  beforeEach(() => {
    mockBlockUser.mockReset().mockResolvedValue(undefined);
    mockShowToast.mockReset();
    mockHideToast.mockReset();
    mockOnBlocked.mockReset();
    buttons = undefined;
    alertSpy = jest.spyOn(Alert, "alert").mockImplementation((_title, _message, nextButtons) => {
      buttons = nextButtons;
    });
  });

  afterEach(() => alertSpy.mockRestore());

  it("asks before blocking, prevents duplicate confirmations, and reports progress and success", async () => {
    mockBlockUser.mockImplementation(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
    render(<Harness />);

    fireEvent.press(screen.getByRole("button", { name: "Block player" }));
    fireEvent.press(screen.getByRole("button", { name: "Block player" }));
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy.mock.calls[0][0]).toBe("Block this player?");
    expect(alertSpy.mock.calls[0][1]).toContain("Neither of you will appear in the other's ordinary player discovery");
    expect(alertSpy.mock.calls[0][1]).toContain("Existing confirmed bookings and financial obligations are not automatically cancelled");

    const confirm = buttons?.find((button) => button?.text === "Block player");
    expect(confirm).toBeDefined();
    await act(async () => {
      const pending = confirm?.onPress?.();
      const duplicate = confirm?.onPress?.();
      expect(mockBlockUser).toHaveBeenCalledTimes(1);
      expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ type: "info", title: "Blocking player", autoHide: false }));
      await pending;
      await duplicate;
    });
    expect(mockBlockUser).toHaveBeenCalledTimes(1);
    expect(mockOnBlocked).toHaveBeenCalledTimes(1);
    expect(mockOnBlocked).toHaveBeenCalledWith("target-user");
    expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: "Player blocked" }));
    expect(mockHideToast).toHaveBeenCalledTimes(1);
  });

  it("keeps the user informed when the block mutation fails", async () => {
    mockBlockUser.mockRejectedValue(new Error("network unavailable"));
    render(<Harness />);
    fireEvent.press(screen.getByRole("button", { name: "Block player" }));
    const confirm = buttons?.find((button) => button?.text === "Block player");

    await act(async () => {
      await confirm?.onPress?.();
    });

    expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ type: "info", title: "Blocking player", autoHide: false }));
    expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ type: "error", title: "Could not block player" }));
    expect(mockHideToast).toHaveBeenCalledTimes(1);
    expect(mockShowToast).not.toHaveBeenCalledWith(expect.objectContaining({ title: "Player blocked" }));
    expect(mockOnBlocked).not.toHaveBeenCalled();
  });

  it("cancel leaves the relationship untouched", async () => {
    render(<Harness />);
    fireEvent.press(screen.getByRole("button", { name: "Block player" }));
    const cancel = buttons?.find((button) => button?.text === "Cancel");
    await act(async () => cancel?.onPress?.());
    expect(mockBlockUser).not.toHaveBeenCalled();
    expect(mockOnBlocked).not.toHaveBeenCalled();
  });
});
