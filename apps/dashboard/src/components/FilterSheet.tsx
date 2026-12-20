import { useId, useState, type ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button, Dialog } from "@ui";
import "./filter-sheet.css";

// Opening is a snapshot. Leave the list, its scroll position and its query
// untouched until the user applies the whole selection.
interface Props<T> {
  title: string;
  className: string;
  label?: string;
  count: number;
  value: T;
  reset: T;
  apply: (next: T) => void;
  children: (draft: T, change: (updates: Partial<T>) => void) => ReactNode;
}
export function FilterSheet<T extends object>({
  title,
  className,
  label,
  count,
  value,
  reset,
  apply,
  children,
}: Props<T>) {
  const [draft, setDraft] = useState<T>();
  const id = useId();
  const open = draft !== undefined;
  return (
    <>
      <button
        type="button"
        className={className + " refine-trigger"}
        data-filtered={count > 0}
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setDraft(value)}
      >
        <SlidersHorizontal size={16} aria-hidden />
        篩選{count ? " " + count : ""}
      </button>
      <Dialog
        open={open}
        onOpenChange={(next) => setDraft(next ? value : undefined)}
        title={title}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDraft(reset)}>
              清除條件
            </Button>
            <Button variant="primary" form={id} type="submit">
              套用篩選
            </Button>
          </>
        }
      >
        {draft && (
          <form
            id={id}
            className="refine-content"
            onSubmit={(e) => {
              e.preventDefault();
              apply(draft);
              setDraft(undefined);
            }}
          >
            {children(draft, (updates) => setDraft((prev) => prev && { ...prev, ...updates }))}
          </form>
        )}
      </Dialog>
    </>
  );
}
