import { isEvaluatedAvailabilitySelection } from "../../app-shared/matchrooms/create/availabilitySelection";

const evaluatedDates = [
  { scheduledDate: "2026-12-08", availableTimes: ["18:00", "19:00"] },
  { scheduledDate: "2026-12-09", availableTimes: ["20:00"] },
] as const;

describe("availability explorer staged selection", () => {
  it("allows a date and time returned by the bounded availability query", () => {
    expect(isEvaluatedAvailabilitySelection(evaluatedDates, "2026-12-08", "19:00")).toBe(true);
  });

  it("rejects a time that was not suggested for the selected date", () => {
    expect(isEvaluatedAvailabilitySelection(evaluatedDates, "2026-12-08", "20:00")).toBe(false);
  });

  it("rejects a date outside the evaluated window", () => {
    expect(isEvaluatedAvailabilitySelection(evaluatedDates, "2026-12-10", "18:00")).toBe(false);
  });

  it("rejects incomplete staged selections", () => {
    expect(isEvaluatedAvailabilitySelection(evaluatedDates, "2026-12-08", "")).toBe(false);
    expect(isEvaluatedAvailabilitySelection(evaluatedDates, "", "18:00")).toBe(false);
  });
});
