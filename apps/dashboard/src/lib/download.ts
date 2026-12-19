export type Cell = string | number | boolean | null | undefined;
// Quotes and line breaks must round-trip. Never execute text as a spreadsheet formula.
function csvCell(value: Cell) {
  if (value == null) return "";
  if (typeof value !== "string") return String(value);
  const safe = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}
export function csv(rows: Cell[][]) {
  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
}
export function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.download = filename;
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export function saveCsv(name: string, rows: Cell[][]) {
  download(name + ".csv", csv(rows), "text/csv;charset=utf-8");
}
export function saveJson(name: string, data: unknown) {
  download(name + ".json", JSON.stringify(data, null, 2), "application/json");
}
