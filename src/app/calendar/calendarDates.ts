export const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export function dateParts(instant: Date | string, zone: string) {
  const values = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(instant));
  const part = (type: Intl.DateTimeFormatPartTypes) => values.find((value) => value.type === type)?.value ?? "";
  return { day: part("year") + "-" + part("month") + "-" + part("day"), time: part("hour") + ":" + part("minute") };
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
