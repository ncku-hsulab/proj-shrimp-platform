import { Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import { slideSelection } from "@ui";
import { destinationPath, type Destination } from "./destinations";

export function NavItem({
  item,
  active,
  pending = 0,
  tabs = false,
  onNavigate,
  onKeyDown,
  surface = "main",
}: {
  item: Destination;
  active: string;
  pending?: number;
  tabs?: boolean;
  surface?: "main" | "mobile" | "menu";
  onKeyDown?: import("react").KeyboardEventHandler<HTMLAnchorElement>;
  onNavigate?: () => void;
}) {
  const { label, Icon, to } = item;
  const selected = destinationPath(item) === active;
  const count = to === "/transfers" ? pending : 0;
  const target = "params" in item ? { to: item.to, params: item.params } : { to: item.to };
  return (
    <Link
      {...target}
      aria-label={count ? label + " " + count + " 筆待簽收" : label}
      aria-current={selected ? "page" : undefined}
      data-label={label}
      activeOptions={{ exact: true }}
      className={"nav-link" + (selected ? " active" : "")}
      onClick={onNavigate}
      onKeyDown={onKeyDown}
    >
      {selected && (tabs || surface !== "main") && (
        <motion.span
          layoutId={tabs ? "current-tab" : "current-" + surface}
          className="nav-current"
          transition={slideSelection}
        />
      )}
      <span className="nav-symbol" aria-hidden="true">
        <Icon size={tabs ? 21 : 18} />
      </span>
      <span className="nav-text">{tabs && "short" in item ? item.short : label}</span>
      {!tabs && surface === "main" && (
        <span aria-hidden className="nav-caption">
          {"short" in item ? item.short : label}
        </span>
      )}
      {!!count && (
        <span className="count" aria-hidden>
          {count}
        </span>
      )}
    </Link>
  );
}
