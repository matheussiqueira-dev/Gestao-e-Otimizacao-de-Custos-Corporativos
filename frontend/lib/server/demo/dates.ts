/** ISO calendar dates ("YYYY-MM-DD"), compared lexicographically, computed in UTC. */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

export function isIsoDate(value: string): boolean {
  const match = ISO_DATE.exec(value);
  if (!match) {
    return false;
  }
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day && year >= 1;
}

function parse(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function format(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(value: string, days: number): string {
  return format(new Date(parse(value).getTime() + days * DAY_MS));
}

/** Whole days from `start` to `end` (Python `(end - start).days`). */
export function daysBetween(start: string, end: string): number {
  return Math.round((parse(end).getTime() - parse(start).getTime()) / DAY_MS);
}

/** `date - relativedelta(months=n)`: same day of month, clamped to the target month's length. */
export function subtractMonths(value: string, months: number): string {
  const date = parse(value);
  const targetMonthIndex = date.getUTCFullYear() * 12 + date.getUTCMonth() - months;
  const year = Math.floor(targetMonthIndex / 12);
  const month = targetMonthIndex - year * 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return format(new Date(Date.UTC(year, month, Math.min(date.getUTCDate(), lastDay))));
}

/** Start of the `months` months that end on `end`; whole months when `end` closes one (services/periods.py). */
export function lookbackStart(end: string, months: number): string {
  if (end === monthEnd(end)) {
    return addMonths(monthStart(end), -(months - 1));
  }
  return addDays(subtractMonths(end, months), 1);
}

export function monthStart(value: string): string {
  return `${value.slice(0, 7)}-01`;
}

/** Calendar months touched by [start, end], at least 1 (CostService._months_between). */
export function monthsBetween(start: string, end: string): number {
  const [startYear, startMonth] = start.split("-").map(Number);
  const [endYear, endMonth] = end.split("-").map(Number);
  return Math.max(1, (endYear - startYear) * 12 + (endMonth - startMonth) + 1);
}

export function todayIso(): string {
  return format(new Date());
}

/** First day of the month `months` after the month of `value` ("YYYY-MM-01"). */
export function addMonths(value: string, months: number): string {
  const [year, month] = value.split("-").map(Number);
  const index = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(index / 12);
  return `${String(targetYear).padStart(4, "0")}-${String(index - targetYear * 12 + 1).padStart(2, "0")}-01`;
}

/** Month starts from `start` to `end` inclusive (both "YYYY-MM-01"). */
export function monthRange(start: string, end: string): string[] {
  const months: string[] = [];
  // Counted, not compared: "10000-01-01" sorts before "9999-12-01".
  const count = start <= end ? monthsBetween(start, end) : 0;
  for (let index = 0; index < count; index += 1) {
    months.push(addMonths(start, index));
  }
  return months;
}

/** Last day of the month of `value`. */
export function monthEnd(value: string): string {
  return addDays(addMonths(monthStart(value), 1), -1);
}
