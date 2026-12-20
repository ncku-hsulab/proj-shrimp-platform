import { useState } from "react";
import { ChevronDown, Grid2x2 } from "lucide-react";
import { AutoHeight, Dialog } from "@ui";
import { useApp } from "./context";
import { NavItem } from "./routing/NavItem";
import {
  daily,
  handoffs,
  masters,
  destinationPath,
  type Destination,
} from "./routing/destinations";

export function MobileMenu({ active, pending }: { active: string; pending: number }) {
  const { site } = useApp();
  const [open, show] = useState(false);
  const [expanded, expand] = useState(false);
  const list = masters(site);
  const current = list.some((i) => destinationPath(i) === active);
  const row = (item: Destination) => (
    <NavItem
      key={item.to}
      item={item}
      active={active}
      surface="mobile"
      pending={pending}
      onNavigate={() => show(false)}
    />
  );
  return (
    <>
      <button
        className="work-menu"
        aria-label="作業選單"
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          expand(current);
          show(true);
        }}
      >
        <Grid2x2 size={17} aria-hidden />
        選單{pending > 0 && <span className="pending-dot" />}
      </button>
      <Dialog title="作業選單" open={open} onOpenChange={show}>
        <nav className="mobile-links" aria-label="作業導覽">
          <div>{daily.map(row)}</div>
          <div>{handoffs.map(row)}</div>
          <div>
            <button
              className="mobile-catalog"
              type="button"
              aria-expanded={expanded}
              aria-controls="catalog-links"
              onClick={() => expand((v) => !v)}
            >
              基本資料 <ChevronDown size={16} />
            </button>
            <div id="catalog-links">
              <AutoHeight>{expanded && list.map(row)}</AutoHeight>
            </div>
          </div>
        </nav>
      </Dialog>
    </>
  );
}
