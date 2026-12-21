import { Children, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCompact } from "@/hooks/useCompact";
import { BarSlot, HeaderActions, PageTitle } from "../HeaderActions";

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
  const compact = useCompact();
  const links = Children.toArray(children);
  if (compact)
    return (
      <>
        <BarSlot id="header-back">
          <nav className="route-trail" aria-label="返回路徑">
            <span className="route-parent">
              <ChevronLeft size={22} aria-hidden className="route-back-arrow" />
              {links.at(-1)}
            </span>
          </nav>
        </BarSlot>
        {current && <PageTitle className="route-current">{current}</PageTitle>}
        {actions && <HeaderActions>{actions}</HeaderActions>}
      </>
    );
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
