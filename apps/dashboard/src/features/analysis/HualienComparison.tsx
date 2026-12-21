import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { Lineage } from "@/api/types";
import { useApp } from "@/app/context";
import { Selector } from "@ui";
import { batchRows } from "./lineage";

// Only this explicit archive suffix identifies a Hualien copy in the Annan import.
export function isHualienArchive(row: Lineage) {
  return !row.batchId && /[(（]花蓮[)）]$/.test(row.name.trim());
}

export function useHualienComparison(archive: Lineage[]) {
  const { site, queries } = useApp();
  const [key, choose] = useState<string>();
  const enabled = site === "annan" && key !== undefined;
  const query = useQuery({ ...queries.analysis("hualien"), enabled });
  const options = useMemo(() => {
    if (!enabled) return [];
    return [archive.filter(isHualienArchive), query.data?.lineages ?? []].flatMap((rows, i) =>
      batchRows(
        rows.filter((r) => r.points.length),
        "name",
      ).map(({ key, items }) => {
        const r = items[0];
        return {
          key: i + "/" + key,
          items,
          label: [
            i === 0 ? "安南原表" : "花蓮場",
            r.family,
            r.name,
            r.mother && "母蝦 " + r.mother,
            r.pond,
          ]
            .filter(Boolean)
            .join(" · "),
        };
      }),
    );
  }, [archive, enabled, query.data]);
  return {
    available: site === "annan",
    enabled,
    choose,
    key,
    options,
    selected: options.find((o) => o.key === key),
    query,
  };
}

export function ComparisonPicker({ state }: { state: ReturnType<typeof useHualienComparison> }) {
  const { query, options, choose, key } = state;
  return (
    <div className="east-picker">
      <Selector aria-label="花蓮對照批次" value={key ?? ""} onValueChange={choose}>
        <option value="">
          {query.isLoading
            ? "讀取花蓮批次…"
            : options.length
              ? "選擇花蓮對照批次"
              : "未找到可對照的批次"}
        </option>
        {options.map((o) => (
          <option key={o.key} value={o.key}>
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
