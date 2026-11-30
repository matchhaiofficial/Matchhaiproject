export type MatchroomTimeWindow = {
  startMs: number;
  endMs: number;
};

export const VENUE_TIME_ZONE = "Asia/Karachi";

export function formatVenueClock(value: string | number | Date | null | undefined) {
  if (value == null || value === "") return "";
  if (typeof value === "string") {
    const match = value.trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
    if (match) {
      let hour = Number(match[1]);
      const minute = Number(match[2]);
      if (hour > 23 || minute > 59) return value;
      if (match[3]) {
        const period = match[3].toUpperCase();
        if (hour < 1 || hour > 12) return value;
        if (period === "PM" && hour < 12) hour += 12;
        if (period === "AM" && hour === 12) hour = 0;
      }
      return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`;
    }
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric", minute: "2-digit", hour12: true, timeZone: VENUE_TIME_ZONE,
  }).format(date).replace(/\b(am|pm)\b/i, (period) => period.toUpperCase());
}

function formatVenueDateParts(
  date: Date,
  options: { weekday?: boolean; year?: boolean },
  timeZone: string,
) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    ...(options.weekday ? { weekday: "short" as const } : {}),
    day: "numeric",
    month: "short",
    ...(options.year ? { year: "numeric" as const } : {}),
    timeZone,
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value])) as Record<string, string>;
  return `${options.weekday ? `${values.weekday}, ` : ""}${values.day} ${values.month}${options.year ? ` ${values.year}` : ""}`;
}

export function formatVenueDate(value: string | number | Date | null | undefined, options: { weekday?: boolean; year?: boolean } = {}) {
  if (value == null || value === "") return "";
  if (typeof value === "string") {
    const key = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (key) {
      const date = new Date(Date.UTC(Number(key[1]), Number(key[2]) - 1, Number(key[3]), 12));
      return formatVenueDateParts(date, options, "UTC");
    }
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return formatVenueDateParts(date, options, VENUE_TIME_ZONE);
}

export function formatVenueDateTime(date: string, time: string, weekday = true) {
  const parsedDate = formatVenueDate(date, { weekday });
  const clock = formatVenueClock(time);
  return parsedDate && clock ? `${parsedDate} · ${clock}` : parsedDate || clock;
}

export function formatVenueDeadline(value: number | Date | null | undefined) {
  if (value == null) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const dateLabel = formatVenueDate(date, { year: true });
  const clock = formatVenueClock(date);
  return `${dateLabel} · ${clock}`;
}

export function formatVenueTimestamp(value: number | Date | null | undefined, weekday = false) {
  if (value == null) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${formatVenueDate(date, { year: true, weekday })} · ${formatVenueClock(date)}`;
}

export function parseScheduledDateTime(dateStr?: string, timeStr?: string): Date | null {
  if (!dateStr || !timeStr) return null;

  let year: number | null = null;
  let month: number | null = null;
  let day: number | null = null;

  if (dateStr.includes("-")) {
    const [y, m, d] = dateStr.split("-").map((v) => Number(v));
    year = y;
    month = m;
    day = d;
  } else if (dateStr.includes("/")) {
    const [d, m, y] = dateStr.split("/").map((v) => Number(v));
    year = y;
    month = m;
    day = d;
  }

  if (!year || !month || !day) return null;

  let hour = 0;
  let minute = 0;
  const trimmed = timeStr.trim();
  const ampmMatch = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampmMatch) {
    hour = Number(ampmMatch[1]);
    minute = Number(ampmMatch[2]);
    const meridian = ampmMatch[3].toUpperCase();
    if (meridian === "PM" && hour < 12) hour += 12;
    if (meridian === "AM" && hour === 12) hour = 0;
  } else {
    const parts = trimmed.split(":");
    if (parts.length >= 2) {
      hour = Number(parts[0]);
      minute = Number(parts[1]);
    } else {
      return null;
    }
  }

  const dt = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

export function getMatchroomWindow(input: {
  scheduledDate?: string;
  scheduledTime?: string;
  durationMinutes?: number | null;
}): MatchroomTimeWindow | null {
  const start = parseScheduledDateTime(input.scheduledDate, input.scheduledTime);
  const duration = Number(input.durationMinutes);
  if (!start || !Number.isFinite(duration) || duration <= 0) return null;
  const startMs = start.getTime();
  return { startMs, endMs: startMs + duration * 60 * 1000 };
}

export function doWindowsOverlap(a: MatchroomTimeWindow, b: MatchroomTimeWindow) {
  return a.startMs < b.endMs && b.startMs < a.endMs;
}

export function formatTimeRange(window: MatchroomTimeWindow) {
  const start = new Date(window.startMs);
  const end = new Date(window.endMs);
  const time = (d: Date) =>
    formatVenueClock(d);
  const date = formatVenueDate(start, { weekday: true });
  return `${time(start)} – ${time(end)} on ${date}`;
}

