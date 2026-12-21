import { Children, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

// Supply ordinary typed router links, ordered from the root to the direct parent.
// The page's own h1 names the current step, so it isn't repeated in the trail.
export function Trail({
  children,
  actions,
  current,
}: {
  children: ReactNode;
  actions?: ReactNode;
  current?: ReactNode;
}) {
  const links = Children.toArray(children);
  return (
    <div className="route-bar">
      <nav className="route-trail" aria-label="返回路徑">
        {links.map((link, index) => (
          <span key={index} className="route-parent">
            {index > 0 && <ChevronRight size={13} aria-hidden className="route-divider" />}
            {(index === 0 || index === links.length - 1) && (
              <ChevronLeft size={19} aria-hidden className="route-back-arrow" />
            )}
            {link}
          </span>
        ))}
      </nav>
      {current && (
        <h1 className="route-current">
          <ChevronRight aria-hidden size={15} />
          {current}
        </h1>
      )}
      {actions}
    </div>
  );
}
