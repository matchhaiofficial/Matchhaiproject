export type EvaluatedAvailabilityDate = {
  scheduledDate: string;
  availableTimes: readonly string[];
};

/** Only allow a staged slot to be applied when it came from the bounded query. */
export function isEvaluatedAvailabilitySelection(
  dates: readonly EvaluatedAvailabilityDate[],
  scheduledDate: string,
  scheduledTime: string,
): boolean {
  if (!scheduledDate || !scheduledTime) return false;
  return dates.some(
    (day) => day.scheduledDate === scheduledDate && day.availableTimes.includes(scheduledTime),
  );
}
