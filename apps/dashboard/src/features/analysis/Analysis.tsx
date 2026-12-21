import { PageTitle } from "@/app/HeaderActions";
import { InfoPopover } from "@/components/InfoPopover";
import { extent } from "@/components/trendWindow";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Segments } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { inStage } from "@/lib/workflow";
import { Empty, Loading, Problem } from "@/components/States";
import { FamilyGrowth } from "./FamilyGrowth";
import { Week } from "./Week";
import { Orders } from "./Orders";
import { PondTrends } from "./PondTrends";
import "./analysis.css";

const views = [
  { value: "family", label: "家系成長" },
  { value: "week", label: "七日巡池" },
  { value: "trends", label: "池況趨勢" },
  { value: "order", label: "進貨試算" },
] as const;
type View = (typeof views)[number]["value"];
export function Analysis() {
  const { board, site, selected, select, queries } = useApp();
  const [view, show] = useWorkspaceState<View>("analysisView/" + site, "family");
  const reduced = useReducedMotion();
  const { data, error, refetch } = useQuery(queries.analysis(site));
  const all = board.ponds.filter((p) => inStage(p, site, "grow") && p.status === "active");
  const current = all.find((p) => selected.code === p.code) ?? all[0];
  const byCode = new Map(all.map((p) => [p.code, p]));
  const rows = data?.ponds.filter((p) => byCode.get(p.pond)?.cycleId === p.cycleId) ?? [];
  const date = data?.asOf.slice(0, 10) ?? "";
  const overview = {
    ponds: rows,
    date,
    choose: (code: string) => {
      select(site, code);
      show("trends");
    },
  };
  const span = extent(data?.lineages?.flatMap((row) => row.points.map((p) => p.day)) ?? []);
  const historic = !current && view === "trends" && !!data?.lineages?.length;
  return (
    <div className="analysis">
      <header className="analysis-toolbar">
        <PageTitle>育成分析</PageTitle>
        <Segments indicator="capsule" name="分析檢視" items={views} value={view} choose={show} />
        {(historic || view === "family") && span.start ? (
          <InfoPopover label="秤重資料範圍">
            <p>
              全場秤重　{span.start.replaceAll("-", "/")} 至 {span.end.replaceAll("-", "/")}
            </p>
            <p>圖表以所選批次的秤重日期為準。快捷天數從最後一次秤重往前算。</p>
          </InfoPopover>
        ) : (
          date && <time dateTime={date}>{date.replaceAll("-", " / ")}</time>
        )}
      </header>
      {!current && !historic && view !== "family" ? (
        <Empty title="本場沒有進行中的育成池期" />
      ) : error ? (
        <Problem error={error} retry={() => void refetch()} />
      ) : !data ? (
        <Loading />
      ) : (
        <AnimatePresence
          mode="wait"
          initial={false}
          onExitComplete={() => window.scrollTo({ top: 0, behavior: "instant" })}
        >
          <motion.section
            key={site + view}
            initial={reduced ? false : { opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? {} : { opacity: 0, y: -3 }}
            transition={{ duration: reduced ? 0 : 0.14 }}
          >
            {historic ? (
              <FamilyGrowth byPond rows={data.lineages ?? []} />
            ) : view === "family" ? (
              <FamilyGrowth rows={data.lineages ?? []} />
            ) : view === "week" ? (
              <Week {...overview} />
            ) : view === "order" ? (
              <Orders {...overview} />
            ) : (
              <PondTrends
                pond={current}
                ponds={all}
                row={rows.find((r) => r.pond === current.code)}
                date={date}
              />
            )}
          </motion.section>
        </AnimatePresence>
      )}
    </div>
  );
}
