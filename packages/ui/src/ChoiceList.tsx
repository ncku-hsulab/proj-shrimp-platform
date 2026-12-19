import { Highlight, HighlightItem } from "@animate-ui/react/primitives/effects/highlight";
import { ScrollFade } from "@animate-ui/react/primitives/effects/scroll-fade";
import { useReducedMotion } from "motion/react";
import { type ReactNode, type Ref } from "react";
import { slideSelection } from "./Segments";

// The search field keeps DOM focus. Only the selected background moves,
// including when the user navigates a long, scrolled list with the keyboard.
export function ChoiceList({
  id,
  name,
  active,
  children,
  ref,
}: {
  id: string;
  name: string;
  active: string | null;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
}) {
  const reduce = useReducedMotion();
  return (
    <ScrollFade
      ref={ref}
      id={id}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- The owning searchbox traverses rich options via aria-activedescendant.
      role="listbox"
      aria-label={name}
      className="choice-list"
      size={14}
      shrink={0}
      blur={0}
    >
      <Highlight
        controlledItems
        mode="parent"
        click={false}
        value={active}
        transition={reduce ? { duration: 0 } : slideSelection}
        exitDelay={0}
        className="choice-cursor"
      >
        {children}
      </Highlight>
    </ScrollFade>
  );
}

export function Choice({
  id,
  value,
  selected,
  onPoint,
  onSelect,
  children,
}: {
  id: string;
  value: string;
  selected: boolean;
  onPoint: () => void;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <HighlightItem asChild value={value}>
      <button
        type="button"
        tabIndex={-1}
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- Virtual focus is on the owning input, not on individual options.
        role="option"
        id={id}
        aria-selected={selected}
        onMouseMove={onPoint}
        onMouseDown={(event) => event.preventDefault()}
        onClick={onSelect}
      >
        {children}
      </button>
    </HighlightItem>
  );
}
