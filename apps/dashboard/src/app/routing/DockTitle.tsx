import { useApp } from "../context";
import { useRoutePath } from "./RouteFrame";
import { useCollapsedHeading } from "./useCollapsedHeading";

// Mirror the route heading inside an existing toolbar when it leaves the
// viewport. The original h1 remains the single accessible heading.
export function DockTitle() {
  const { site } = useApp();
  const { title, collapsed } = useCollapsedHeading(useRoutePath(), site, "toolbar");
  return (
    <span
      className="dock-title"
      data-sticky-label
      aria-hidden="true"
      data-visible={collapsed || undefined}
    >
      {title}
    </span>
  );
}
