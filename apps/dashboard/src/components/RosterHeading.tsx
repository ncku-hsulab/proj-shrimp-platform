import { PageTitle } from "@/app/HeaderActions";
import { useSyncExternalStore, type ReactNode } from "react";
import "./roster-heading.css";

function observe(change: () => void) {
  window.addEventListener("scroll", change, { passive: true });
  window.addEventListener("resize", change);
  return () => {
    window.removeEventListener("scroll", change);
    window.removeEventListener("resize", change);
  };
}

// The mobile app bar already carries the heading once it scrolls away.
// Only update React when the desktop heading crosses its top inset.
function pinned() {
  return window.innerWidth > 960 && window.scrollY > 8;
}

export function RosterHeading({
  title,
  className,
  children,
}: {
  title: string;
  className: string;
  children?: ReactNode;
}) {
  const stuck = useSyncExternalStore(observe, pinned, () => false);
  return (
    <header
      className={"roster-heading " + className + (stuck ? " sticky-edge" : "")}
      data-pinned={stuck || undefined}
    >
      <PageTitle>{title}</PageTitle>
      {children}
    </header>
  );
}
