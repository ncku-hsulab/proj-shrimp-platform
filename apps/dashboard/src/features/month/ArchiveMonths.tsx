import { ReportHeader } from "@/components/ReportHeader";
import { Button, DatePicker, Selector } from "@ui";
import { useState } from "react";
import { sites } from "@/lib/farm";
import { currentMonth } from "@/lib/time";
import { saveCsv } from "@/lib/download";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { useApp } from "@/app/context";
import { useWorkspaceWriter } from "@/app/state";
import { Loading, Problem } from "@/components/States";
import { fmt } from "@/lib/farm";

export function ArchiveMonths({
  month,
  choose,
}: {
  month: string;
  choose: (value: string) => void;
}) {
  const { site, api } = useApp();
  const [year, setYear] = useState("");
  const write = useWorkspaceWriter();
  const { data, error, refetch } = useQuery({
    queryKey: ["archive", site, { summary: true }],
    queryFn: ({ signal }) => api.archive(site, { summary: true }, signal),
    staleTime: Infinity,
  });
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!data) return <Loading />;
  const months = data.months ?? [];
  const max = Math.max(1, ...months.map((m) => m.records));
  const current = months.find((m) => m.month === month);
  const years = [...new Set(months.map((m) => m.month.slice(0, 4)))];
  const list = months.filter((m) => m.month.startsWith(year));
  return (
    <div className="month-content">
      <ReportHeader
        title="全場月結"
        tabs={
          <DatePicker
            kind="month"
            aria-label="月結月份"
            clearable={false}
            value={month}
            max={currentMonth()}
            onValueChange={(m) => {
              setYear(m.slice(0, 4));
              choose(m);
            }}
          />
        }
        actions={
          <Button
            size="sm"
            onClick={() =>
              saveCsv(sites[site] + "_歷史月統計" + year, [
                ["月份", "池號數", "紀錄數"],
                ...list.map((m) => [m.month, m.ponds, m.records]),
              ])
            }
            disabled={!list.length}
          >
            匯出月統計
          </Button>
        }
      >
        {sites[site]} · {months.at(-1)?.month} 至 {months[0]?.month}
      </ReportHeader>
      <section className="archive-months">
        <div className="split">
          <h2>歷史紀錄 · {fmt(data.total)} 筆</h2>
          <Selector aria-label="歷史年份" value={year} onValueChange={setYear}>
            <option value="">全部年份</option>
            {years.map((y) => (
              <option value={y} key={y}>
                {y} 年
              </option>
            ))}
          </Selector>
        </div>
        <p>
          {month} 沒有已登記的池期。
          {current ? "本月有 " + fmt(current.records) + " 筆原始紀錄。" : ""}
          歷史資料按月份查閱，未核定池期的紀錄不計入尾數或 FCR。
        </p>
        {list.map((m) => (
          <Link
            to="/activity"
            key={m.month}
            data-current={m.month === month || undefined}
            onClick={() => {
              write("sourceHistory", true);
              write("archive/" + site, { month: m.month });
            }}
          >
            <strong>{m.month}</strong>
            <span>{m.ponds} 池</span>
            <i aria-hidden>
              <b style={{ width: (m.records / max) * 100 + "%" }} />
            </i>
            <span>{fmt(m.records)} 筆</span>
            <ArrowUpRight size={15} />
          </Link>
        ))}
      </section>
    </div>
  );
}
