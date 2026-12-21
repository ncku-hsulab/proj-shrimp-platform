import { Mars, Shrimp, Venus } from "lucide-react";
import type { weightSeries } from "./familyWeights";
export function ShrimpMark({ line }: { line: ReturnType<typeof weightSeries>[number] }) {
  const Symbol = line.sex === "male" ? Mars : line.sex === "female" ? Venus : null;
  return (
    <span
      aria-hidden="true"
      title={line.name}
      className="shrimp-mark"
      style={{ color: line.color }}
    >
      <Shrimp size={18} aria-hidden />
      {Symbol && <Symbol size={12} strokeWidth={2.8} aria-hidden />}
    </span>
  );
}
