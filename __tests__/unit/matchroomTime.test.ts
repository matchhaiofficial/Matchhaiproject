// Phase 1B — scheduled date/time parsing, windows, overlap.
import {
  formatTimeRange,
  formatVenueClock,
  formatVenueDate,
  formatVenueDateTime,
  formatVenueDeadline,
  formatVenueTimestamp,
  parseScheduledDateTime,
  getMatchroomWindow,
  doWindowsOverlap,
} from "../../src/utils/matchroomTime";

describe("venue-local schedule presentation", () => {
  it("formats midnight, noon, and AM/PM boundaries consistently", () => {
    expect(formatVenueClock("00:00")).toBe("12:00 AM");
    expect(formatVenueClock("12:00")).toBe("12:00 PM");
    expect(formatVenueClock("17:00")).toBe("5:00 PM");
    expect(formatVenueClock("23:59")).toBe("11:59 PM");
  });

  it("formats explicit dates and timestamps in the venue timezone", () => {
    expect(formatVenueDate("2026-12-02", { year: true })).toBe("2 Dec 2026");
    expect(formatVenueDateTime("2026-12-02", "16:00")).toBe("Wed, 2 Dec · 4:00 PM");
    expect(formatVenueDate("2026-12-06", { weekday: true })).toBe("Sun, 6 Dec");
    expect(formatVenueDate("2026-12-06", { weekday: true })).not.toMatch(/,,/);
    expect(formatVenueTimestamp(Date.parse("2026-11-29T19:00:00Z"))).toContain("30 Nov 2026 · 12:00 AM");
    expect(formatVenueDeadline(Date.parse("2026-11-28T21:15:00Z"))).toBe("29 Nov 2026 · 2:15 AM");
  });

  it("formats time ranges without device-local 24-hour clocks", () => {
    const start = parseScheduledDateTime("2026-12-02", "17:00")!;
    expect(formatTimeRange({ startMs: start.getTime(), endMs: start.getTime() + 60 * 60 * 1000 })).toBe("5:00 PM – 6:00 PM on Wed, 2 Dec");
  });
});

describe("parseScheduledDateTime", () => {
  it("parses ISO-like yyyy-mm-dd with 24h time", () => {
    const d = parseScheduledDateTime("2026-06-10", "18:30");
    expect(d).not.toBeNull();
    expect(d!.getFullYear()).toBe(2026);
    expect(d!.getMonth()).toBe(5); // June (0-indexed)
    expect(d!.getDate()).toBe(10);
    expect(d!.getHours()).toBe(18);
    expect(d!.getMinutes()).toBe(30);
  });

  it("parses dd/mm/yyyy with 12h AM/PM time", () => {
    const d = parseScheduledDateTime("10/06/2026", "6:30 PM");
    expect(d!.getDate()).toBe(10);
    expect(d!.getMonth()).toBe(5);
    expect(d!.getHours()).toBe(18);
  });

  it("handles 12 AM (midnight) and 12 PM (noon)", () => {
    expect(parseScheduledDateTime("2026-06-10", "12:00 AM")!.getHours()).toBe(0);
    expect(parseScheduledDateTime("2026-06-10", "12:00 PM")!.getHours()).toBe(12);
  });

  it("returns null on missing/invalid inputs", () => {
    expect(parseScheduledDateTime(undefined, "18:00")).toBeNull();
    expect(parseScheduledDateTime("2026-06-10", undefined)).toBeNull();
    expect(parseScheduledDateTime("not-a-date", "18:00")).toBeNull();
    expect(parseScheduledDateTime("2026-06-10", "notime")).toBeNull();
  });
});

describe("getMatchroomWindow / doWindowsOverlap", () => {
  it("builds a window from start + duration", () => {
    const w = getMatchroomWindow({ scheduledDate: "2026-06-10", scheduledTime: "18:00", durationMinutes: 60 });
    expect(w).not.toBeNull();
    expect(w!.endMs - w!.startMs).toBe(60 * 60 * 1000);
  });

  it("returns null for non-positive / missing duration", () => {
    expect(getMatchroomWindow({ scheduledDate: "2026-06-10", scheduledTime: "18:00", durationMinutes: 0 })).toBeNull();
    expect(getMatchroomWindow({ scheduledDate: "2026-06-10", scheduledTime: "18:00", durationMinutes: null })).toBeNull();
  });

  it("detects overlapping and non-overlapping windows", () => {
    const a = { startMs: 1000, endMs: 5000 };
    const overlapping = { startMs: 4000, endMs: 9000 };
    const adjacent = { startMs: 5000, endMs: 9000 }; // touching edges do not overlap
    const apart = { startMs: 6000, endMs: 9000 };
    expect(doWindowsOverlap(a, overlapping)).toBe(true);
    expect(doWindowsOverlap(a, adjacent)).toBe(false);
    expect(doWindowsOverlap(a, apart)).toBe(false);
  });
});
