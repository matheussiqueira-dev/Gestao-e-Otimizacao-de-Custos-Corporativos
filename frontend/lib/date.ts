import { addDays, addMonths, daysBetween, monthEnd, monthsBetween, monthStart } from "@/lib/server/demo/dates";

/** ISO dates ("YYYY-MM-DD") compared and moved in UTC, so daylight saving never shifts a day. */
export type DateWindow = {
  startDate: string;
  endDate: string;
};

export function toInputDate(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Anchors default windows on the most recent data: when the latest cost entry is
 * older than today, use the end of that entry's month instead of today.
 */
export function resolveReferenceDate(latestDataDate: string | null | undefined, today: string = toInputDate(new Date())): string {
  if (!latestDataDate || !/^\d{4}-\d{2}-\d{2}$/.test(latestDataDate)) {
    return today;
  }
  const endOfLatestMonth = monthEnd(latestDataDate);
  return endOfLatestMonth < today ? endOfLatestMonth : today;
}

/** The six calendar months that end on the reference date. */
export function getDefaultDashboardDates(reference: string = toInputDate(new Date())): DateWindow {
  return { startDate: addMonths(monthStart(reference), -5), endDate: reference };
}

export function getCurrentMonthWindow(reference: string = toInputDate(new Date())): DateWindow {
  return { startDate: monthStart(reference), endDate: monthEnd(reference) };
}

export function isWholeMonths(window: DateWindow): boolean {
  return window.startDate === monthStart(window.startDate) && window.endDate === monthEnd(window.endDate);
}

/** Equivalent window right before this one: the same number of months, or of days when it is not made of whole months. */
export function getPreviousPeriodRange(window: DateWindow): DateWindow {
  const endDate = addDays(window.startDate, -1);
  if (isWholeMonths(window)) {
    return { startDate: addMonths(window.startDate, -monthsBetween(window.startDate, window.endDate)), endDate };
  }
  return { startDate: addDays(endDate, -Math.max(0, daysBetween(window.startDate, window.endDate))), endDate };
}

export function isDateWindowValid(window: DateWindow): boolean {
  return Boolean(window.startDate && window.endDate) && window.startDate <= window.endDate;
}

export function countMonths(window: DateWindow): number {
  return monthsBetween(window.startDate, window.endDate);
}
