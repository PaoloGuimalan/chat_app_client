export const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

const dateTimeFormatter = (timeZone: string) => new Intl.DateTimeFormat("en-CA", {
  timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function formattedParts(instant: Date, formatter: Intl.DateTimeFormat) {
  const values = formatter.formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) => values.find((value) => value.type === type)?.value ?? "";
  return { day: part("year") + "-" + part("month") + "-" + part("day"), time: part("hour") + ":" + part("minute") };
}

export function dateParts(instant: Date | string, zone: string) {
  return formattedParts(new Date(instant), dateTimeFormatter(zone));
}

export function dateValue(day: string) {
  return new Date(day + "T12:00:00Z");
}

export const dateKey = (date: Date) => date.toISOString().slice(0, 10);
export const dateLabel = (date: Date, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(undefined, { ...options, timeZone: "UTC" }).format(date);

export function initialComposerDay(requested: string | null, zone: string) {
  if (requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) &&
    !Number.isNaN(dateValue(requested).getTime()) && dateKey(dateValue(requested)) === requested) return requested;
  return dateParts(new Date(), zone).day;
}

export function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

export function addMonths(date: Date, months: number) {
  const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1, 12));
  const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(date.getUTCDate(), lastDay));
  return next;
}

export function monthStart(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1, 12));
}

export function weekStart(date: Date) {
  return addDays(date, -date.getUTCDay());
}

export function calendarMidnight(date: Date, zone: string) {
  const key = dateKey(date);
  const target = Date.parse(key + "T00:00:00Z");
  let instant = target;
  for (let attempt = 0; attempt < 4; attempt++) {
    const parts = dateParts(new Date(instant), zone);
    const delta = target - Date.parse(parts.day + "T" + parts.time + ":00Z");
    if (!delta) break;
    instant += delta;
  }
  return new Date(instant).toISOString();
}

const oneDay = 86_400_000;

function eventInstant(local: number, formatter: Intl.DateTimeFormat) {
  // Try the offsets on both sides of a clock change. Use the earlier
  // instant for repeated times, matching Django's treatment of local input.
  const toLocal = (instant: number) => {
    const parts = formattedParts(new Date(instant), formatter);
    return Date.parse(`${parts.day}T${parts.time}:00Z`);
  };
  const offsets = new Set([local - oneDay, local, local + oneDay].map((sample) => toLocal(sample) - sample));
  const matches = [...offsets].map((offset) => local - offset).filter((candidate) => toLocal(candidate) === local);
  return matches.length ? Math.min(...matches) : null;
}

export function eventScheduleError(start: string, end: string, zone: string | null) {
  const startLocal = Date.parse(start + "Z");
  const endLocal = Date.parse(end + "Z");
  if (!Number.isFinite(startLocal) || !Number.isFinite(endLocal)) return "Enter a start and end date and time.";
  if (endLocal <= startLocal) return "Choose an end date and time after the start.";
  if (!zone) return null;
  const formatter = dateTimeFormatter(zone);
  const startInstant = eventInstant(startLocal, formatter);
  if (startInstant === null) return "Choose a start time outside the daylight-saving gap.";
  const endInstant = eventInstant(endLocal, formatter);
  if (endInstant === null) return "Choose an end time outside the daylight-saving gap.";
  if (endInstant <= startInstant) return "Choose an end date and time after the start.";
  if (endInstant - startInstant > 366 * oneDay) return "An event can last up to 366 days.";
  return null;
}

export function eventDate(instant: string, zone: string) {
  return new Intl.DateTimeFormat(undefined, {
    timeZone: zone, weekday: "long", month: "long", day: "numeric",
  }).format(new Date(instant));
}

export function eventRange(start: string, end: string, zone: string) {
  const formatter = new Intl.DateTimeFormat(undefined, {
    timeZone: zone, hour: "numeric", minute: "2-digit",
  });
  const left = new Date(start);
  const right = new Date(end);
  const endDay = dateParts(start, zone).day === dateParts(end, zone).day ? "" : eventDate(end, zone) + " · ";
  return formatter.format(left) + " – " + endDay + formatter.format(right);
}
