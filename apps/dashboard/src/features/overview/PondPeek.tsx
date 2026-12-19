import { ChevronUp, ArrowUpRight } from "lucide-react";
import { useApp } from "@/app/context";
import { balance, fmt, statusNames } from "@/lib/farm";
import { useJump } from "@/hooks/useJump";
import { QuickActions } from "./QuickActions";
import { useQuery } from "@tanstack/react-query";
import { latestReadings } from "@/lib/water";
import { motion } from "motion/react";

export function PondPeek({ expand }: { expand: () => void }) {
  const { selected: p, queries, site } = useApp();
  const { data } = useQuery(queries.pond(site, p.code));
  const water = latestReadings(
    data?.water ?? (p.water && p.waterAt ? [{ data: p.water, at: p.waterAt }] : []),
  );
  const jump = useJump();
  return (
    <div className="pond-peek">
      <motion.button
        className="peek-expand"
        onPanEnd={(_, info) => {
          if (info.offset.y < -35 && Math.abs(info.offset.x) < Math.abs(info.offset.y)) expand();
        }}
        type="button"
        onClick={expand}
        title="展開池況"
      >
        <span>
          <b>{p.code}</b>
          <span className="sr-only">展開池況</span>
          <span className="fine">
            {p.zone} · {statusNames[p.status]}
          </span>
        </span>
        <span className="peek-amount">
          {fmt(balance(p))} 尾 <ChevronUp size={17} />
        </span>
      </motion.button>
      <motion.div
        className="peek-data"
        key={p.code}
        initial={{ opacity: 0.7, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
      >
        {water.map((v) => (
          <span key={v.name} title={v.at}>
            {v.unit === "pH" ? "pH" : v.name} <b>{v.value}</b>
            {v.unit !== "pH" && <small> {v.unit}</small>}
          </span>
        ))}
        <button type="button" aria-label="開啟所選池報表" onClick={() => jump.report(p)}>
          報表 <ArrowUpRight size={14} />
        </button>
      </motion.div>
      <QuickActions />
    </div>
  );
}
