import { ArchiveRow } from "./ArchiveRow";
import { useDeferredValue, useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Button, DatePicker, Segments, Selector } from "@ui";
import { ChevronLeft, ChevronRight, Search, RotateCcw } from "lucide-react";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { Empty, Loading, Problem } from "@/components/States";
import { fmt } from "@/lib/farm";
import type { ArchiveFilter } from "@/api/client";

export default function Archive() {
  const { site, api } = useApp();
  const [filter, set] = useWorkspaceState<ArchiveFilter>("archive/" + site, {});
  const [period, setPeriod] = useState<"day" | "month">(filter.day ? "day" : "month");
  const deferred = useDeferredValue(filter);
  const query = useQuery({
    queryKey: ["archive", site, deferred],
    queryFn: ({ signal }) => api.archive(site, deferred, signal),
    placeholderData: keepPreviousData,
    staleTime: Infinity,
  });
  function update(changes: ArchiveFilter) {
    set({ ...filter, offset: 0, ...changes });
  }
  const { data } = query;
  const offset = deferred.offset ?? 0;
  const end = offset + (data?.items?.length ?? 0);
  const busy = query.isPlaceholderData || deferred !== filter;
  return (
    <section className="log-panel archive">
      <div className="archive-filters">
        <label className="search">
          <Search size={16} aria-hidden />
          <input
            type="search"
            aria-label="搜尋歷史資料"
            placeholder="搜尋歷史資料"
            value={filter.search ?? ""}
            maxLength={100}
            onChange={(e) => update({ search: e.target.value })}
          />
        </label>
        <Selector
          aria-label="資料類別"
          value={filter.kind ?? ""}
          onValueChange={(kind) => update({ kind })}
        >
          <option value="">全部類別</option>
          {data?.kinds?.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </Selector>
        <Selector
          aria-label="歷史池位"
          value={filter.pond ?? ""}
          onValueChange={(pond) => update({ pond })}
        >
          <option value="">全部池位</option>
          {filter.pond && !data?.ponds?.includes(filter.pond) && (
            <option value={filter.pond}>{filter.pond}</option>
          )}
          {data?.ponds?.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </Selector>
        <div className="archive-time">
          <Segments
            name="原表日期精度"
            value={period}
            items={[
              { value: "month", label: "月" },
              { value: "day", label: "日" },
            ]}
            choose={(next) => {
              if (next === period) return;
              setPeriod(next);
              update({
                day: undefined,
                month: next === "month" ? filter.day?.slice(0, 7) : undefined,
              });
            }}
          />
          <DatePicker
            kind={period === "day" ? "date" : "month"}
            aria-label={period === "day" ? "紀錄日期" : "紀錄月份"}
            value={filter[period] ?? ""}
            onValueChange={(value) => update({ [period]: value || undefined })}
          />
        </div>
      </div>
      <div className="archive-pages">
        <output>
          {busy || query.isPending
            ? "查詢中…"
            : query.error
              ? "查詢失敗"
              : data?.total
                ? fmt(offset + 1) + "–" + fmt(end) + " / " + fmt(data.total) + " 筆"
                : "0 筆"}
        </output>
        <Button
          variant="ghost"
          size="sm"
          aria-label="重設篩選"
          disabled={
            !filter.search &&
            !filter.kind &&
            !filter.pond &&
            !filter.day &&
            !filter.month &&
            !offset
          }
          onClick={() => {
            set({});
            setPeriod("month");
          }}
        >
          <RotateCcw size={15} />
          <span>重設</span>
        </Button>
        <Button
          variant="ghost"
          aria-label="上一頁"
          disabled={busy || offset === 0}
          onClick={() => update({ offset: Math.max(0, offset - 50) })}
        >
          <ChevronLeft size={17} />
        </Button>
        <Button
          variant="ghost"
          aria-label="下一頁"
          disabled={busy || !data || end >= data.total}
          onClick={() => update({ offset: end })}
        >
          <ChevronRight size={17} />
        </Button>
      </div>
      {query.error ? (
        <Problem error={query.error} retry={() => void query.refetch()} />
      ) : !data ? (
        <Loading />
      ) : !data.total ? (
        <Empty title="查無歷史資料" detail="請調整池位、月份或關鍵字。" />
      ) : (
        <div
          className="archive-list"
          key={JSON.stringify(query.isPlaceholderData ? null : deferred)}
          aria-busy={busy}
        >
          {data.items?.map((row) => (
            <ArchiveRow row={row} key={row.id} search={deferred.search ?? ""} site={site} />
          ))}
        </div>
      )}
    </section>
  );
}
