import type { PaperForm, PaperReading } from "@/api/types";

export type Kind = PaperForm["kind"];
export type ReadingKey = Exclude<keyof PaperReading, "index" | "version" | "note">;
export type FieldKey = ReadingKey | "hour" | "minute" | "overnight";
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface NumericField {
  type: "number";
  key: FieldKey;
  label: string;
  unit?: string;
  decimals: number;
  cells: Rect[];
}
export interface MarkField {
  type: "mark";
  key: FieldKey;
  label: string;
  choices: { value: "yes" | "no"; label: string; cell: Rect }[];
}
export type Field = NumericField | MarkField;
export interface Layout {
  time: Field[];
  rows: { bounds: Rect; fields: Field[] }[];
}
export interface Guess {
  /** Empty for a blank, ambiguous or unreadable input. */
  value: string;
  uncertain: boolean;
}
export type Values = Partial<Record<FieldKey, Guess>>;
export interface PageScan {
  id: string;
  kind: Kind;
  rowCount: number;
  time: Values;
  rows: Values[];
  /** Corrected A4 full page image, including header and every row. */
  preview: Blob;
}
export const markers = [
  { x: 12, y: 12 },
  { x: 198, y: 12 },
  { x: 198, y: 285 },
  { x: 12, y: 285 },
] as const;
export const barcodeRect: Rect = { x: 163, y: 12, width: 23, height: 23 };
export function payload({ kind, id, rows }: Pick<PaperForm, "kind" | "id" | "rows">) {
  return "AQP1:" + id + ":" + kind + ":" + rows.length;
}
export function parsePayload(text: string) {
  const m =
    /^AQP1:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):(water|feed|weigh|checklist):([1-9]|1[0-6])$/i.exec(
      text,
    );
  return m
    ? { id: m[1].toLowerCase(), kind: m[2].toLowerCase() as Kind, rowCount: Number(m[3]) }
    : null;
}
