/**
 * Pure scheduling helpers for recurring rosters.
 *
 * A roster defines one weekday (0 = Monday … 6 = Sunday) and one time of day
 * stored as Amsterdam wall-clock `HH:mm` (club timezone, Europe/Amsterdam).
 * Occurrence dates are plain `YYYY-MM-DD` calendar dates in that same
 * wall-clock sense; converting a wall-clock date+time to an absolute instant
 * goes through `Intl` so CET (UTC+1) / CEST (UTC+2) offsets are handled.
 * No DST gap/overlap special cases: club games never fall in those windows.
 */

export const CLUB_TIMEZONE = 'Europe/Amsterdam';

export type RosterScheduleInput = {
  /** 0 = Monday … 6 = Sunday */
  dayOfWeek: number;
  /** Inclusive `YYYY-MM-DD` */
  startDate: string;
  /** Inclusive `YYYY-MM-DD` */
  endDate: string;
  /** `YYYY-MM-DD` dates to skip */
  exceptionDates?: readonly string[];
};

/** Validate `YYYY-MM-DD` shape and real calendar date. Returns parsed parts. */
export function parseDateString(value: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    throw new RangeError(`Invalid date string: ${value}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid calendar date: ${value}`);
  }
  return { year, month, day };
}

function formatDateString(year: number, month: number, day: number): string {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

/** Monday=0 … Sunday=6 for a UTC calendar date. */
function mondayBasedDayOfWeekFromUtc(year: number, month: number, day: number): number {
  const jsDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay(); // 0=Sunday
  return jsDay === 0 ? 6 : jsDay - 1;
}

/**
 * Expand a roster schedule into occurrence dates (`YYYY-MM-DD`, Amsterdam
 * wall-clock calendar dates) within the inclusive range, minus exceptions.
 * Returns [] when startDate > endDate. Throws RangeError on bad input.
 */
export function generateOccurrenceDates(input: RosterScheduleInput): string[] {
  const { dayOfWeek, startDate, endDate, exceptionDates = [] } = input;
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
    throw new RangeError(`dayOfWeek must be an integer 0..6, got: ${dayOfWeek}`);
  }
  const start = parseDateString(startDate);
  const end = parseDateString(endDate);
  const exceptions = new Set(exceptionDates);
  for (const exception of exceptions) {
    parseDateString(exception);
  }

  const startMs = Date.UTC(start.year, start.month - 1, start.day);
  const endMs = Date.UTC(end.year, end.month - 1, end.day);
  if (startMs > endMs) {
    return [];
  }

  const occurrences: string[] = [];
  for (let ms = startMs; ms <= endMs; ms += 86_400_000) {
    const d = new Date(ms);
    const year = d.getUTCFullYear();
    const month = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    if (mondayBasedDayOfWeekFromUtc(year, month, day) !== dayOfWeek) {
      continue;
    }
    const dateStr = formatDateString(year, month, day);
    if (!exceptions.has(dateStr)) {
      occurrences.push(dateStr);
    }
  }
  return occurrences;
}

/** Parse `HH:mm` (00:00–23:59). Throws RangeError otherwise. */
export function parseTimeOfDay(value: string): { hour: number; minute: number } {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) {
    throw new RangeError(`Invalid time of day (expected HH:mm): ${value}`);
  }
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

/**
 * Offset (ms) of `Europe/Amsterdam` from UTC at the given UTC instant.
 * Computed via Intl so CET/CEST transitions are handled by the runtime.
 */
function clubTimezoneOffsetMs(utcInstant: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: CLUB_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(utcInstant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value ?? 'NaN');
  // hour may come back as "24" at midnight in some ICU versions.
  const hour = get('hour') % 24;
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), hour, get('minute'), get('second'));
  return asUtc - Math.floor(utcInstant.getTime() / 1000) * 1000;
}

/**
 * Convert an Amsterdam wall-clock date + time (`YYYY-MM-DD`, `HH:mm`) to an
 * absolute instant. E.g. 20:00 in January → 19:00Z; 20:00 in July → 18:00Z.
 */
export function clubWallTimeToUtc(date: string, timeOfDay: string): Date {
  const { year, month, day } = parseDateString(date);
  const { hour, minute } = parseTimeOfDay(timeOfDay);
  const naiveAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  const firstGuess = new Date(naiveAsUtc - clubTimezoneOffsetMs(new Date(naiveAsUtc)));
  // One refinement pass: offset at the guessed instant (handles the DST
  // transition day itself without any gap/overlap logic).
  return new Date(naiveAsUtc - clubTimezoneOffsetMs(firstGuess));
}

/** Club-timezone (`CLUB_TIMEZONE`) calendar date `YYYY-MM-DD` of an instant. */
export function clubCalendarDate(instant: Date | string): string {
  const d = instant instanceof Date ? instant : new Date(instant);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CLUB_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}
