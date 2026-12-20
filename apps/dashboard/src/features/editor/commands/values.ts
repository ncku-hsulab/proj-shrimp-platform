import type { Fields } from "../draft";
export function numberValue(value?: string): number | undefined {
  if (!value?.trim()) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new Error("請輸入非負的有效數字");
  return n;
}
export function required(value: string, key: string) {
  const v = numberValue(value);
  if (v === undefined) throw new Error("請填寫" + key);
  return v;
}
export function pick<T extends string>(s: string, options: readonly T[]): T {
  const value = options.find((opt) => opt === s);
  if (!value) throw new Error("欄位選項已改變，請重新選擇");
  return value;
}

export function text(f: Fields, key: string) {
  return f[key]?.trim() || undefined;
}

export function countingBasis(fields: Fields) {
  return pick(fields.basis, ["counted", "estimated", "weighed"] as const);
}
