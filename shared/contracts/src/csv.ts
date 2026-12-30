/**
 * One CSV cell: quoted when it must be, and never a formula. A cell a
 * spreadsheet would read as one (it starts with =, +, - or @, also after
 * spaces some spreadsheets trim, or with a tab or a return) is kept as
 * text with a leading apostrophe, so nothing typed in Robis can run when
 * the file is opened.
 */
export function csvCell(value: string | number): string {
  let text = String(value);
  if (/^ *[=+\-@]|^[\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
