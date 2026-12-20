import { PondCode } from "@/components/PondCode";
import { useDeferredValue } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Button, DatePicker, Disclosure, Selector } from "@ui";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { Empty, Loading, Problem } from "@/components/States";
import { sites, fmt } from "@/lib/farm";
import type { ArchiveFilter } from "@/api/client";
import "./archive.css";

export default function Archive({ close }: { close: () => void }) {
  const { site, api } = useApp();
  const [filter, set] = useWorkspaceState<ArchiveFilter>("archive/" + site, {});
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
  const offset = filter.offset ?? 0;
  const end = offset + (data?.items?.length ?? 0);
  const busy = query.isPlaceholderData || deferred !== filter;
  return (
    <>
      <div className="page-head compact-heading ledger-heading">
        <h1>歷史資料</h1>
        <Button onClick={close}>作業紀錄</Button>
      </div>
      <section className="log-panel archive">
        <div className="archive-filters">
          <input
            type="search"
            aria-label="搜尋歷史資料"
            placeholder="搜尋歷史資料"
            value={filter.search ?? ""}
            maxLength={100}
            onChange={(e) => update({ search: e.target.value })}
          />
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
          <DatePicker
            kind={filter.day ? "date" : "month"}
            aria-label={filter.day ? "紀錄日期" : "紀錄月份"}
            value={filter.day ?? filter.month ?? ""}
            onValueChange={(month) =>
              update(filter.day ? { day: month || undefined } : { month: month || undefined })
            }
          />
        </div>
        <div className="archive-pages">
          <output>
            {sites[site]} ·{" "}
            {data?.total ? offset + 1 + "–" + end + " / " + fmt(data.total) + " 筆" : "0 筆"}
          </output>
          <Button variant="ghost" size="sm" onClick={() => set({})}>
            重設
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
            {data.items?.map((row) => {
              const fields = Object.entries(row.fields);
              return (
                <Disclosure
                  key={row.id}
                  label={
                    <span className="archive-title">
                      <span>{row.day || "日期未註明"}</span>
                      <strong>
                        <PondCode code={row.pond || sites[site]} />
                      </strong>
                      <span>{row.kind}</span>
                    </span>
                  }
                  summary={fields
                    .slice(0, 3)
                    .map(([k, v]) => k + " " + v)
                    .join("　")}
                >
                  <dl>
                    {fields.map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <p>來源　{row.source}</p>
                </Disclosure>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
