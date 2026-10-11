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
export function resolveReferenceDate(latestDataDate: string | null | undefined, today: Date = new Date()): Date {
  if (!latestDataDate) {
    return today;
  }

  const latest = new Date(`${latestDataDate}T00:00:00`);
  if (Number.isNaN(latest.getTime())) {
    return today;
  }

  const endOfLatestMonth = new Date(latest.getFullYear(), latest.getMonth() + 1, 0);
  return endOfLatestMonth < today ? endOfLatestMonth : today;
}

export function getDefaultDashboardDates(reference: Date = new Date()): DateWindow {
  const endDate = toInputDate(reference);
  const start = new Date(reference.getFullYear(), reference.getMonth() - 5, 1);
  return { startDate: toInputDate(start), endDate };
}

export function getCurrentMonthWindow(reference: Date = new Date()): DateWindow {
  const startDate = new Date(reference.getFullYear(), reference.getMonth(), 1);
  const endDate = new Date(reference.getFullYear(), reference.getMonth() + 1, 0);
  return { startDate: toInputDate(startDate), endDate: toInputDate(endDate) };
}

export function getPreviousPeriodRange(window: DateWindow): DateWindow {
  const start = new Date(`${window.startDate}T00:00:00`);
  const end = new Date(`${window.endDate}T00:00:00`);

  const diffMs = end.getTime() - start.getTime();
  const safeDiff = diffMs > 0 ? diffMs : 0;
  const previousEnd = new Date(start.getTime() - 24 * 60 * 60 * 1000);
  const previousStart = new Date(previousEnd.getTime() - safeDiff);

  return {
    startDate: toInputDate(previousStart),
    endDate: toInputDate(previousEnd)
  };
}

export function isDateWindowValid(window: DateWindow): boolean {
  return window.startDate <= window.endDate;
}
