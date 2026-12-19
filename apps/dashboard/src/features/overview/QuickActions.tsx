import { ArrowLeftRight, Droplets, NotebookPen, Scale, Utensils } from "lucide-react";
import { motion } from "motion/react";
import { useApp, type EditorKind } from "@/app/context";
import { writable } from "@/lib/farm";

const shortcuts = [
  ["water", "測水質", Droplets],
  ["feed", "投餵", Utensils],
  ["sample", "秤重", Scale],
  ["journal", "寫池誌", NotebookPen],
] as const;
export function QuickActions({ onChoose }: { onChoose?: () => void } = {}) {
  const { user, site, edit, selected: pond } = useApp();
  if (!writable(user, site) || !pond.cycleId) return null;
  const active = pond.status === "active";
  const action = (kind: EditorKind) => {
    onChoose?.();
    edit({ pond, kind });
  };
  return (
    <div className="shortcuts">
      {shortcuts
        .filter(([kind]) => active || kind === "water")
        .map(([kind, name, Icon]) => (
          <motion.button
            type="button"
            key={kind}
            whileTap={{ scale: 0.94 }}
            onClick={() => action(kind)}
            data-kind={kind}
          >
            <span>
              <Icon size={16} />
            </span>
            {name}
          </motion.button>
        ))}
      {!active && (
        <button type="button" onClick={() => action("lifecycle")}>
          <span>
            <ArrowLeftRight size={20} />
          </span>
          池況管理
        </button>
      )}
    </div>
  );
}
