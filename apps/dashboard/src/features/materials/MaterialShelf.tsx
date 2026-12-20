import { Check, LayoutGrid, PencilLine, Plus } from "lucide-react";
import { motion } from "motion/react";
import { useId, type ReactNode } from "react";
import { MaterialMark } from "./MaterialMark";
import type { Material } from "@/api/types";
import "./material-shelf.css";

export function materialOptions(items: Material[], by: "id" | "code" = "id") {
  const lookup = new Map(items.map((m) => [m[by], m]));
  return {
    icon(id: string) {
      if (by === "id" && id === "create") return <Plus size={17} aria-hidden />;
      if (by === "id" && id === "manual") return <PencilLine size={17} aria-hidden />;
      const material = lookup.get(id);
      return material ? <MaterialMark item={material} size={33} /> : null;
    },
    renderOption(id: string) {
      const material = lookup.get(id);
      if (!material || material.code === material.name) return null;
      return (
        <>
          {material.code}
          <small className="material-description">{material.name}</small>
        </>
      );
    },
  };
}

export const moreMaterials = (
  <>
    <LayoutGrid size={25} aria-hidden />
    <span>更多</span>
  </>
);

export function MaterialShelf({
  items,
  selected,
  label,
  choose,
  children,
}: {
  items: Material[];
  selected?: Material;
  label: string;
  choose: (item: Material) => void;
  children: ReactNode;
}) {
  const group = useId();
  const quick = items.slice(0, 3);
  if (selected && !quick.includes(selected)) quick[2] = selected;
  return (
    <fieldset className="material-shelf" aria-label={label}>
      {quick.map((item) => {
        const active = item.id === selected?.id;
        const tag = item.category === "feed" ? item.code : item.name;
        return (
          <motion.button
            type="button"
            key={item.id}
            className="material-key"
            whileTap={{ scale: 0.965 }}
            title={item.code + " · " + item.name}
            aria-pressed={active}
            onClick={() => {
              if (!active) choose(item);
            }}
          >
            {active && (
              <motion.i
                layoutId={group}
                aria-hidden
                initial={false}
                transition={{ type: "spring", stiffness: 460, damping: 39 }}
              >
                <Check size={11} strokeWidth={3} />
              </motion.i>
            )}
            <MaterialMark item={item} size={52} />
            <span>{tag}</span>
            {item.category !== "feed" && item.code !== tag && <small>{item.code}</small>}
          </motion.button>
        );
      })}
      {children}
    </fieldset>
  );
}
