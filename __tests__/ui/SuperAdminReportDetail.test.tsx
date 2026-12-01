import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Alert } from "react-native";

const mockGetReportById = jest.fn();

jest.mock("expo-router", () => ({ useLocalSearchParams: () => ({ id: "synthetic-report" }), useRouter: () => ({ back: jest.fn() }) }));
jest.mock("../../src/components/AppHeader", () => () => null);
jest.mock("../../src/components/ReportTimeline", () => () => null);
jest.mock("../../src/components/Screen", () => {
  const ReactModule = require("react");
  const { View } = require("react-native");
  return ({ children }: { children: React.ReactNode }) => ReactModule.createElement(View, null, children);
});
jest.mock("../../src/hooks/useRouteLogger", () => ({ useRouteLogger: jest.fn() }));
jest.mock("../../src/services/convex/superAdminService", () => ({
  addReportModerationNote: jest.fn(), cancelReportedMatchroom: jest.fn(), flagReportedZone: jest.fn(),
  getReportById: (...args: unknown[]) => mockGetReportById(...args), markReportedMatchroomForReview: jest.fn(),
  reactivateReportedUser: jest.fn(), reactivateReportedZone: jest.fn(), suspendReportedUser: jest.fn(),
  suspendReportedZone: jest.fn(), updateReportStatus: jest.fn(), warnReportedUser: jest.fn(), warnReportedZoneAdmin: jest.fn(),
}));

import SuperAdminReportDetail from "../../app/super-admin/report/[id]";

function report(description?: string) {
  return {
    ok: true as const,
    data: {
      id: "synthetic-report", type: "user_report", status: "pending", reason: "Impersonation",
      description, reporterName: "Synthetic Reporter", reportedUserName: "Synthetic Target", reportedUserStatus: "active",
      createdAt: 1, updatedAt: 1,
      moderationNotes: [{ id: "note-1", note: "Private moderation context", action: "note", authorName: "Synthetic Admin", createdAt: 2 }],
    } as any,
  };
}

describe("Super Admin report description rendering", () => {
  beforeEach(() => jest.clearAllMocks());

  it("shows the submitted description separately from moderation notes", async () => {
    mockGetReportById.mockResolvedValue(report("Original report details from the reporter."));
    render(<SuperAdminReportDetail />);
    expect(await screen.findByText("Original report details from the reporter.")).toBeTruthy();
    expect(screen.getByText("Private moderation context")).toBeTruthy();
    expect(screen.getByText("Original report description")).toBeTruthy();
    expect(screen.getByText("Moderation Notes")).toBeTruthy();
  }, 20000);

  it("shows an honest empty state for a historical report with no description", async () => {
    mockGetReportById.mockResolvedValue(report(undefined));
    render(<SuperAdminReportDetail />);
    expect(await screen.findByText("No additional description was provided with this report.")).toBeTruthy();
  }, 20000);

  it("requires suspension text before opening the destructive confirmation", async () => {
    mockGetReportById.mockResolvedValue(report("Original description."));
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    render(<SuperAdminReportDetail />);
    await screen.findByText("Original description.");
    fireEvent.press(screen.getByText("Choose moderation action"));
    fireEvent.press(screen.getByText("Suspend 7 Days"));
    const submit = () => screen.getAllByText("Suspend 7 Days").at(-1)!;

    fireEvent.press(submit());
    expect(screen.getByText("A reason is required for this action.")).toBeTruthy();
    expect(alertSpy).not.toHaveBeenCalled();

    fireEvent.changeText(screen.getByPlaceholderText("Reason for the 7-day suspension."), "Synthetic review reason");
    fireEvent.press(submit());
    expect(alertSpy).toHaveBeenCalledWith(
      "Suspend User (7 days)",
      expect.stringContaining("suspended for 7 days"),
      expect.arrayContaining([expect.objectContaining({ text: "Cancel", style: "cancel" }), expect.objectContaining({ text: "Suspend 7 Days", style: "destructive" })]),
    );
    alertSpy.mockRestore();
  }, 20000);
});
