/**
 * Times as the site prints them (web/src/pages/time.ts), on the wall
 * clocks of San Francisco whatever the reader's zone: the same strings,
 * from the browser's Intl rather than Effect's DateTime, which the view
 * doesn't bundle. Only numbers are read from Intl's parts, so the text
 * never depends on the reader's locale. Where the reader keeps another
 * zone's clocks, an evening also says when it is on theirs (yourTimeParts).
 */

/** Where every evening happens; the contract's `timeZone` says the same. */
const timeZone = "America/Los_Angeles";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const months = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/** Each zone's formatter, made once: Intl's are slow to make. */
const formatters = new Map<string, Intl.DateTimeFormat>();

const partsIn = (zone: string): Intl.DateTimeFormat => {
  const made =
    formatters.get(zone) ??
    new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      hourCycle: "h23",
    });
  formatters.set(zone, made);
  return made;
};

interface Local {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly weekDay: number;
}

/** The instant's date and time on `zone`'s clocks, San Francisco's unless said. */
function local(instant: string, zone: string = timeZone): Local {
  const read = Object.fromEntries(
    partsIn(zone)
      .formatToParts(new Date(instant))
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)]),
  );
  const at = (name: string) => read[name] ?? 0;
  const [year, month, date] = [at("year"), at("month"), at("day")];
  return {
    year,
    month,
    day: date,
    hour: at("hour"),
    minute: at("minute"),
    // The weekday of the local date, by the calendar alone.
    weekDay: new Date(Date.UTC(year, month - 1, date)).getUTCDay(),
  };
}

const twoDigits = (value: number) => String(value).padStart(2, "0");

/** "2026.09.30": how lists of evenings date one. */
export function simpleDate(instant: string): string {
  const { year, month, day: date } = local(instant);
  return `${String(year).padStart(4, "0")}.${twoDigits(month)}.${twoDigits(date)}`;
}

/** "Wed Sep 30": the day of an evening. */
export function day(instant: string, zone: string = timeZone): string {
  return dayLabel(local(instant, zone));
}

function dayLabel({ weekDay, month, day: date }: Local): string {
  return `${weekdays[weekDay] ?? ""} ${months[month - 1] ?? ""} ${date}`;
}

/** "Wed Sep 30, 2026": the day of an evening, on its own page. */
export function fullDate(instant: string): string {
  const parts = local(instant);
  return `${dayLabel(parts)}, ${parts.year}`;
}

/** "5:30 PM": the time of an evening. */
export function clockTime(instant: string, zone: string = timeZone): string {
  return clockLabel(local(instant, zone));
}

function clockLabel({ hour, minute }: Local): string {
  const twelveHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelveHour}:${twoDigits(minute)} ${hour < 12 ? "AM" : "PM"}`;
}

/**
 * "5:30–8:30 PM", "10:30 AM–8:30 PM", or, past midnight, "8:00 PM – Wed
 * Nov 5, 1:00 AM": when an evening starts and ends, each said once.
 */
export function timeRange(
  start: string,
  end: string,
  zone: string = timeZone,
): string {
  return rangeLabel(local(start, zone), local(end, zone));
}

function rangeLabel(start: Local, end: Local): string {
  const from = clockLabel(start);
  const to = clockLabel(end);
  if (
    start.year !== end.year ||
    start.month !== end.month ||
    start.day !== end.day
  ) {
    return `${from} – ${dayLabel(end)}, ${to}`;
  }
  const [fromClock = "", fromHalf] = from.split(" ");
  const [toClock = "", toHalf] = to.split(" ");
  return fromHalf === toHalf
    ? `${fromClock}–${toClock} ${toHalf ?? ""}`
    : `${from}–${to}`;
}

/** "1 evening", "3 evenings". */
export const count = (n: number, one: string, many: string): string =>
  `${n} ${n === 1 ? one : many}`;

/** The months of the year, short, as the site writes them. */
export const monthNames = months;

/** The month an instant falls in, in San Francisco: 0 for January. */
export const monthOf = (instant: string): number => local(instant).month - 1;

/** "2,852": a count, grouped as the site writes one. */
export const grouped = (n: number): string =>
  n.toLocaleString("en-US", { maximumFractionDigits: 0 });

/** The calendar day in San Francisco now, "YYYY-MM-DD". */
export function todayInSanFrancisco(now: Date = new Date()): string {
  const { year, month, day: date } = local(now.toISOString());
  return `${String(year).padStart(4, "0")}-${twoDigits(month)}-${twoDigits(date)}`;
}

/**
 * "2027.04.29–30": days from `from` through `to`, both "YYYY-MM-DD", each
 * part said once, as the site's simpleDays writes them.
 */
export function simpleDays(from: string, to: string): string {
  const [fromYear, fromMonth, fromDay] = from.split("-");
  const [toYear, toMonth, toDay] = to.split("-");
  const first = `${fromYear}.${fromMonth}.${fromDay}`;
  if (fromYear !== toYear) return `${first}–${toYear}.${toMonth}.${toDay}`;
  if (fromMonth !== toMonth) return `${first}–${toMonth}.${toDay}`;
  return fromDay === toDay ? first : `${first}–${toDay}`;
}

/**
 * The zone the reader keeps, as the host says it (its context's
 * `timeZone`), or else as their browser does; undefined for a name Intl
 * doesn't know, which is then never used.
 */
let readerZone: string | undefined = knownZone(
  Intl.DateTimeFormat().resolvedOptions().timeZone,
);

/** `zone` when Intl knows it, else undefined. */
function knownZone(zone: string | undefined): string | undefined {
  if (zone === undefined || zone === "") return undefined;
  try {
    partsIn(zone);
    return zone;
  } catch {
    return undefined;
  }
}

/**
 * Takes the zone the host says the reader keeps. One Intl doesn't know is
 * ignored, and the zone known before is kept.
 */
export function setReaderZone(zone: string): void {
  readerZone = knownZone(zone) ?? readerZone;
}

/** "EST", "GMT+1": the zone's short name at the instant, in English. */
function zoneName(instant: string, zone: string): string {
  return (
    new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "short" })
      .formatToParts(new Date(instant))
      .find((part) => part.type === "timeZoneName")?.value ?? zone
  );
}

const sameClock = (a: Local, b: Local): boolean =>
  a.year === b.year &&
  a.month === b.month &&
  a.day === b.day &&
  a.hour === b.hour &&
  a.minute === b.minute;

/** When an evening is on the reader's clocks, part by part. */
export interface YourTime {
  /** "Thu Oct 1": the day it starts on theirs, where it isn't San Francisco's. */
  readonly day: string | null;
  /** "9:30 AM–12:30 PM", as timeRange says it. */
  readonly clock: string;
  /** "GMT+9": the zone's short name. */
  readonly zone: string;
}

/**
 * When an evening is on the reader's clocks, or null where they read the
 * same as San Francisco's: "8:30–11:30 PM" "EST", or "Thu Oct 1" "9:30
 * AM–12:30 PM" "GMT+9" on another day.
 */
export function yourTimeParts(
  start: string,
  end: string,
  zone: string | undefined = readerZone,
): YourTime | null {
  if (zone === undefined || zone === timeZone) return null;
  const here = local(start);
  const from = local(start, zone);
  const to = local(end, zone);
  if (sameClock(here, from) && sameClock(local(end), to)) return null;
  const date = dayLabel(from);
  return {
    day: date === dayLabel(here) ? null : date,
    clock: rangeLabel(from, to),
    zone: zoneName(start, zone),
  };
}
