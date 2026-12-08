const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const isBadText = (v: unknown) =>
  v !== undefined && v !== null && typeof v !== "string";

// A real calendar date in YYYY-MM-DD form, between the years 2000 and 2100.
export function isValidDate(v: unknown): v is string {
  if (typeof v !== "string" || !DATE_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) {
    return false;
  }
  const year = d.getUTCFullYear();
  return year >= 2000 && year <= 2100;
}

// 24-hour time as HH:MM, for example "09:30" or "16:00".
export function isValidTime(v: unknown): v is string {
  return typeof v === "string" && TIME_RE.test(v);
}

// Pure calendar arithmetic on date strings, so daylight-saving changes
// can never shift a lesson by a day.
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
