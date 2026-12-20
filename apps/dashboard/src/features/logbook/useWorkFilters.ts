import { useState } from "react";
import type { WorkStart } from "@/api/types";
import { useWorkspaceState } from "@/app/state";
import { currentMonth } from "@/lib/time";
import type { View, Sort } from "./records";

// Remember the query for each site, but keep the mobile popover local to
// the mounted page. Switching views resets both the search and category.
export function useWorkFilters(scope: string) {
  const [month, pick] = useWorkspaceState(scope + "month", currentMonth);
  const [tab, choose] = useWorkspaceState<View>(scope + "view", "all");
  const [filter, setFilter] = useWorkspaceState<WorkStart["kind"] | "">(scope + "category", "");
  const [search, setSearch] = useWorkspaceState(scope + "search", "");
  const [order, sort] = useWorkspaceState<Sort>(scope + "sort", "priority");
  const [expanded, expand] = useState(false);
  const max = currentMonth();
  const valid = /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= "1900-01" && month <= max;
  const specific = tab === "algae" || tab === "preparation";
  const initialKind: WorkStart["kind"] = specific ? tab : filter || "handover";

  function reset() {
    setFilter("");
    setSearch("");
  }
  function show(view: View) {
    choose(view);
    reset();
    expand(false);
  }
  return {
    month,
    pick,
    max,
    valid,
    tab,
    specific,
    initialKind,
    filter,
    setFilter,
    search,
    setSearch,
    order,
    sort,
    expanded,
    expand,
    show,
    reset,
  };
}

export type WorkFilters = ReturnType<typeof useWorkFilters>;
