import { ArchiveReadings } from "./ArchiveReadings";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import type { Pond } from "@/api/types";
import { useApp } from "@/app/context";
import { useJump } from "@/hooks/useJump";
import { fmt } from "@/lib/farm";
import { recentCategories, summaryFields } from "./inventory";

export function ArchiveSummary({ pond }: { pond: Pond }) {
  const { api, queries, board } = useApp();
  const history = useQuery({ ...queries.history(pond.site, board.now), staleTime: 60000 });
  const coverage = history.data?.archive?.find((item) => item.pond === pond.code);
  const jump = useJump();
  const filter = { pond: pond.code };
  const { data, isError, refetch } = useQuery({
    queryKey: ["archive", pond.site, filter],
    queryFn: ({ signal }) => api.archive(pond.site, filter, signal),
    staleTime: Infinity,
  });
  const rows = recentCategories(data?.items ?? []);
  return (
    <section className="pond-archive">
      {coverage && <ArchiveReadings key={pond.code} data={coverage} />}
      <div className="split">
        <h3>近期歷史紀錄</h3>
        <button type="button" className="inline-link" onClick={() => jump.archive(pond)}>
          {pond.code} 歷史資料 {data && " · " + fmt(data.total) + " 筆"} <ArrowUpRight size={14} />
        </button>
      </div>
      {isError ? (
        <button type="button" className="inline-link" onClick={() => void refetch()}>
          讀取失敗，重試
        </button>
      ) : !data ? (
        <output>讀取歷史紀錄中…</output>
      ) : !rows.length ? (
        <p className="fine">沒有對應此池號的歷史紀錄。</p>
      ) : (
        rows.map((row) => (
          <div key={row.id}>
            <div className="split">
              <strong>{row.kind}</strong>
              <span className="fine">
                {row.fields["日期待核"] || !row.day ? "日期待核" : row.day}
              </span>
            </div>
            <dl>
              {summaryFields(row).map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd title={value}>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))
      )}
    </section>
  );
}
