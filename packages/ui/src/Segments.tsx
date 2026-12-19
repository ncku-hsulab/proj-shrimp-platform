import { useId, type ReactNode } from "react";
import { motion } from "motion/react";

export const slideSelection = { type: "spring", stiffness: 480, damping: 40, mass: 0.8 } as const;
export function ActiveSegment({ group }: { group: string }) {
  return (
    <motion.i
      aria-hidden="true"
      className="segment-thumb"
      layoutId={group}
      transition={slideSelection}
    />
  );
}
type Item<T> = { value: T; label: ReactNode };
export function Segments<T extends string>({
  name,
  value,
  items,
  choose,
  group,
  floating,
}: {
  name: string;
  value: T;
  items: readonly Item<T>[];
  choose: (value: T) => void;
  group?: string;
  floating?: boolean;
}) {
  const instance = useId();
  return (
    <fieldset className={floating ? "segments floating-tool" : "segments"} aria-label={name}>
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          onClick={() => choose(item.value)}
          aria-pressed={item.value === value}
        >
          {value === item.value && <ActiveSegment group={group ?? instance} />}
          {item.label}
        </button>
      ))}
    </fieldset>
  );
}
