import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { Lineage } from "@/api/types";
import { useApp } from "@/app/context";
import { Selector } from "@ui";
import type { GrowthGroup } from "./lineage";
import { eastOptions } from "./eastMatch";
export { isHualienArchive } from "./eastMatch";

export function useHualienComparison(archive: Lineage[], group: GrowthGroup) {
  const { site, queries } = useApp();
  const [manual, choose] = useState<string>();
  const enabled = site === "annan" && manual !== undefined;
  const query = useQuery({ ...queries.analysis("hualien"), enabled });
  const { options, automatic, conflict } = useMemo(
    () =>
      eastOptions(group.items, enabled ? archive : [], enabled ? (query.data?.lineages ?? []) : []),
    [group.items, archive, enabled, query.data],
  );
  const selected = manual
    ? options.find((o) => o.key === manual)
    : query.isSuccess
      ? automatic
      : undefined;
  function comparisonStatus() {
    if (manual) return "手選";
    if (query.isLoading) return "讀取花蓮批次…";
    if (query.isError) return "花蓮場讀取失敗";
    if (conflict) return "批次對應不唯一，請手選";
    if (!automatic) return "未找到同批，請選擇對照批次";
    return automatic.source?.strength === 2 ? "同批" : "推定";
  }

  return {
    available: site === "annan",
    enabled,
    choose,
    options,
    selected,
    key: selected?.key ?? "",
    query,
    status: comparisonStatus(),
  };
}

export function ComparisonPicker({ state }: { state: ReturnType<typeof useHualienComparison> }) {
  const { query, options, choose, key, status } = state;
  return (
    <div className="east-picker">
      <Selector aria-label="花蓮對照批次" value={key} onValueChange={choose}>
        <option value="">{key ? "恢復自動配對" : status}</option>
        {options.map((o) => (
          <option key={o.key} value={o.key}>
            {o.key === key ? status + " · " : o.source ? "候選 · " : ""}
            {o.label}
          </option>
        ))}
      </Selector>
      {query.isError && (
        <button className="inline-link" onClick={() => void query.refetch()}>
          重試讀取花蓮場
        </button>
      )}
    </div>
  );
}
