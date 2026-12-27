const CURRENCY = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const SIGNED_CURRENCY = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", signDisplay: "exceptZero" });
const COMPACT_CURRENCY = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  minimumFractionDigits: 0,
  maximumFractionDigits: 1
});
const PERCENT = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const SIGNED_PERCENT = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" });
const DECIMAL = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export function formatCurrency(value: number): string {
  return CURRENCY.format(value);
}

/** "+R$ 10,00" / "-R$ 10,00": deviations always carry their sign. */
export function formatSignedCurrency(value: number): string {
  return SIGNED_CURRENCY.format(value);
}

/** "R$ 29,1 mi", for sentences and chart axes. */
export function formatCompactCurrency(value: number): string {
  return COMPACT_CURRENCY.format(value);
}

export function formatCompactPercent(value: number): string {
  return `${PERCENT.format(value)}%`;
}

export function formatSignedPercent(value: number): string {
  return `${SIGNED_PERCENT.format(value)}%`;
}

export function formatDecimal(value: number): string {
  return DECIMAL.format(value);
}

/** "2025-08-01" -> "ago/2025". */
export function formatMonthLabel(month: string): string {
  const [year, monthNumber] = month.split("-");
  return `${MONTHS[Number(monthNumber) - 1] ?? monthNumber}/${year}`;
}

/** "2025-08-01" -> "ago/25", for table headers and axes. */
export function formatShortMonth(month: string): string {
  const [year, monthNumber] = month.split("-");
  return `${MONTHS[Number(monthNumber) - 1] ?? monthNumber}/${year.slice(2)}`;
}

/** "2025-08-01" -> "01/08/2025". */
export function formatDate(value: string): string {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

/** Period in the shortest exact form: whole months as months, anything else as days. */
export function formatPeriod(start: string, end: string): string {
  const [year, month] = end.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (start.endsWith("-01") && Number(end.slice(8)) === lastDay) {
    return start.slice(0, 7) === end.slice(0, 7) ? formatMonthLabel(start) : `${formatMonthLabel(start)} a ${formatMonthLabel(end)}`;
  }
  return `${formatDate(start)} a ${formatDate(end)}`;
}
