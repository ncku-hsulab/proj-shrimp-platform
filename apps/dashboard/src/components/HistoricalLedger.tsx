import { BarSlot, PageTitle } from "@/app/HeaderActions";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ChevronRight, History } from "lucide-react";
import { Button, Disclosure } from "@ui";
import { useApp } from "@/app/context";
import type { HistoricalStep } from "@/api/types";
import { SearchBox } from "./FarmControls";
import { Loading, Problem } from "./States";
import { RosterPager, useRosterPage } from "./RosterPager";
import "./historical-ledger.css";

export function useSteps() {
  const { site, user, api } = useApp();
  return useQuery({
    queryKey: ["reconstructed", site],
    queryFn: ({ signal }) => api.reconstructed(site, signal),
    enabled: !!user.archive,
    staleTime: 60000,
  });
}

function grouped(rows: HistoricalStep[]) {
  const groups = new Map<string, HistoricalStep[]>();
  for (const r of rows) {
    const group = groups.get(r.batch);
    if (group) group.push(r);
    else groups.set(r.batch, [r]);
  }
  return [...groups.values()];
}
function name(rows: HistoricalStep[]) {
  const first = rows[rows.length - 1];
  return /^(monthly-|[^:]+:)/.test(first.batch) ? first.pond + " · " + first.day : first.batch;
}

function periods(rows: HistoricalStep[]) {
  return rows
    .filter((x) => ["放苗", "移入", "移池", "全池移出", "部分移池", "分池"].includes(x.kind))
    .map((x) => {
      const end = rows.findLast(
        (y) =>
          y.day > x.day &&
          ((y.kind === "清池" && y.pond === x.pond) ||
            (y.kind === "全池移出" && y.origin === x.pond)),
      );
      return { pond: x.pond, start: x.day, end: end?.day };
    });
}

function Timeline({ rows }: { rows: HistoricalStep[] }) {
  return (
    <div className="past-timeline">
      {rows.map((r) => (
        <Disclosure
          key={[r.day, r.kind, r.source, r.pond].join("/")}
          label={
            <span className="past-step">
              <time>{r.day}</time>
              <b>{r.kind}</b>
              <span>
                {r.origin}
                {r.origin && r.pond && <ArrowRight size={14} aria-label="至" />}
                {r.pond}
              </span>
              <span>{r.amount}</span>
            </span>
          }
        >
          <p className="fine">
            {r.batch} · {r.source}
          </p>
        </Disclosure>
      ))}
    </div>
  );
}

export function PastPond({ code, month = "" }: { code: string; month?: string }) {
  const query = useSteps();
  if (query.error) return <Problem error={query.error} retry={() => void query.refetch()} />;
  if (!query.data) return query.isLoading ? <Loading /> : null;
  const rows = query.data.filter((r) => r.pond === code || r.origin === code);
  if (!rows.length) return <p className="fine">尚無可核對的 {code} 歷史池段。</p>;
  const spans = grouped(rows).flatMap((group) =>
    periods(group)
      .filter((s) => s.pond === code)
      .map((s) => ({ ...s, label: name(group), family: group[0].family })),
  );
  const visible = rows.filter((r) => r.day.startsWith(month));
  return (
    <section className="past-pond">
      <h3>歷史池段 · {code}</h3>
      {spans.map((s) => (
        <div className="past-span" key={s.label + s.start}>
          <strong>{[s.family, s.label].filter(Boolean).join(" · ")}</strong>
          <span>
            {s.start} {s.end ? "至 " + s.end : "入池 · 結束日待核"}
          </span>
        </div>
      ))}
      {!spans.length && <p className="fine">有在池或移出紀錄，開池日待核。</p>}
      <p className="fine">
        {month || "歷年"}異動與觀測 · {visible.length} 筆 · 數量按原表列示
      </p>
      <Timeline rows={visible} />
    </section>
  );
}

export function PastBatches({ back }: { back?: () => void }) {
  const query = useSteps();
  const [search, setSearch] = useState("");
  const [batch, setBatch] = useState("");
  const groups = grouped(query.data ?? []).filter((group) =>
    group.some((r) =>
      [r.batch, r.family, r.pond, r.origin, r.day]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
    ),
  );
  const index = Math.max(
    0,
    groups.findIndex((g) => g[0].batch === batch),
  );
  const page = useRosterPage(groups.length, index, search);
  const group = groups[index];
  return (
    <>
      <div className="page-head compact-heading">
        <PageTitle>批次追溯</PageTitle>
        {back && (
          <BarSlot id="header-actions">
            <Button onClick={back}>現行批次</Button>
          </BarSlot>
        )}
      </div>
      {query.error ? (
        <Problem error={query.error} retry={() => void query.refetch()} />
      ) : !query.data ? (
        <Loading />
      ) : (
        <div className="trace-grid">
          <aside className="batch-list" aria-label="歷史批次">
            <SearchBox value={search} placeholder="批次、家系或池號" onChange={setSearch} />
            <div className="batch-page">
              <span className="fine">歷史重建 · {groups.length} 批</span>
              {groups.length > page.size && <RosterPager page={page} label="批次" />}
            </div>
            <div className="batch-menu roster-page">
              {groups.slice(page.start, page.end).map((g) => (
                <button
                  key={g[0].batch}
                  type="button"
                  aria-pressed={group === g}
                  onClick={() => setBatch(g[0].batch)}
                >
                  <span>
                    <strong>{name(g)}</strong>
                    <small>
                      {g[0].family ? g[0].family + " · " : ""}
                      {g.length} 筆
                    </small>
                  </span>
                  <ChevronRight size={15} />
                </button>
              ))}
            </div>
          </aside>
          {group ? (
            <section className="past-pond">
              <h2>{name(group)}</h2>
              <p className="fine">
                {group[0].family ? group[0].family + " · " : ""}歷史數量，現存尾數待盤點
              </p>
              {periods(group)
                .reverse()
                .map((s) => (
                  <div className="past-span" key={s.pond + s.start}>
                    <strong>{s.pond}</strong>
                    <span>
                      {s.start} {s.end ? "至 " + s.end : "入池 · 結束日待核"}
                    </span>
                  </div>
                ))}
              <h3>
                <History size={16} /> 批次歷程
              </h3>
              <Timeline rows={group.slice().reverse()} />
            </section>
          ) : (
            <p>查無符合的歷史批次</p>
          )}
        </div>
      )}
    </>
  );
}
