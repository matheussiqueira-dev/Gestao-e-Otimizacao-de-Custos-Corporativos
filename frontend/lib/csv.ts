// Spreadsheet apps execute cells starting with these characters as formulas.
// Leading whitespace and the full-width variants are also covered.
const FORMULA_TRIGGERS = /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/;

/** Quotes a cell and neutralizes formula injection for text values (CWE-1236). */
export function escapeCsvCell(value: string | number): string {
  // Decimal comma, so pt-BR spreadsheets read numbers as numbers.
  let text = typeof value === "number" ? String(value).replace(".", ",") : value;
  if (typeof value === "string" && FORMULA_TRIGGERS.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replaceAll('"', '""')}"`;
}

export function downloadCsv(filename: string, csv: string) {
  // The BOM makes Excel read the file as UTF-8 (accents in entity names).
  const blob = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8;" });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  // Revoking synchronously can cancel the download in some browsers.
  setTimeout(() => window.URL.revokeObjectURL(url), 0);
}
