// A table as a CSV file, built in the browser from the rows on screen: nothing is sent anywhere. A cell that a spreadsheet
// would read as a formula (it starts with = + - or @) is written as text, and every cell is quoted.
const FORMULA = /^[=+\-@\t\r]/;

/** The CSV text of rows of cells (the first row is usually the header). */
export function csvOf(rows: readonly (readonly (string | number | null)[])[]): string {
  const cell = (value: string | number | null): string => {
    const text = value === null ? '' : String(value);
    return `"${(typeof value === 'string' && FORMULA.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
  };
  return rows.map((row) => row.map(cell).join(',')).join('\r\n');
}

/** Saves rows as a CSV file with the browser's own download (a UTF-8 mark first, so a spreadsheet reads the letters right). */
export function downloadCsv(filename: string, rows: readonly (readonly (string | number | null)[])[]): void {
  const url = URL.createObjectURL(new Blob(['﻿', csvOf(rows)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
