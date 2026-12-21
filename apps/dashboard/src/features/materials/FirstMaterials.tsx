import { PencilLine } from "lucide-react";
import type { Material } from "@/api/types";
import { MaterialMark } from "./MaterialMark";

const starters = {
  feed: [
    { category: "feed", name: "配合飼料", hint: "顆粒、粉料", code: "1" },
    { category: "fresh", name: "生餌", hint: "魷魚、沙蠶、貽貝", code: "生餌" },
    { category: "live", name: "活餌", hint: "豐年蝦", code: "活餌" },
  ],
  additive: [
    { category: "additive", name: "添加劑", hint: "益生菌、維生素", code: "添加劑" },
    { category: "carbon", name: "碳源", hint: "糖蜜", code: "碳源" },
  ],
} satisfies Record<
  "feed" | "additive",
  { category: Material["category"]; name: string; hint: string; code: string }[]
>;

// An empty shelf still shows what belongs on it. Each kind opens the editor
// with that category filled in.
export function FirstMaterials({
  kind,
  start,
  manual,
}: {
  kind: "feed" | "additive";
  start?: (category: Material["category"]) => void;
  manual?: () => void;
}) {
  return (
    <div className="first-materials">
      {start &&
        starters[kind].map((item) => (
          <button
            type="button"
            className="material-key"
            key={item.category}
            aria-label={"建立" + item.name}
            onClick={() => start(item.category)}
          >
            <MaterialMark item={item} size={60} />
            <strong>{item.name}</strong>
            <small>{item.hint}</small>
          </button>
        ))}
      {manual && (
        <button type="button" className="material-key" aria-label="手動輸入料號" onClick={manual}>
          <PencilLine size={30} aria-hidden />
          <strong>直接填名稱</strong>
          <small>只用這一次</small>
        </button>
      )}
    </div>
  );
}
