import { ChevronUp } from "lucide-react";
import { EntryTray } from "@/app/EntryTray";
import type { Pond } from "@/api/types";
import { useApp } from "@/app/context";
import { balance, fmt, statusNames, writable } from "@/lib/farm";

import { useQuery } from "@tanstack/react-query";
import { latestReadings } from "@/lib/water";
import { motion } from "motion/react";

export function PondPeek({ expand }: { expand: () => void }) {
  const { selected: p, queries, site, user } = useApp();
  const { data } = useQuery(queries.pond(site, p.code));
  const water = latestReadings(
    data?.water ?? (p.water && p.waterAt ? [{ data: p.water, at: p.waterAt }] : []),
  );

  return <PondStrip pond={p} water={water} expand={expand} add={writable(user, site)} />;
}
export function PondStrip({
  pond: p,
  water,
  expand,
  add,
}: {
  pond: Pond;
  add?: boolean;
  water: ReturnType<typeof latestReadings>;
  expand: () => void;
}) {
  return (
    <div className="pond-peek" data-entry={add || undefined}>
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
            <span className="sr-only">{p.zone} · </span>
            {statusNames[p.status]}
          </span>
        </span>
        <span className="peek-amount">
          {fmt(balance(p))} 尾 <ChevronUp size={17} />
        </span>
      </motion.button>
      {add && <EntryTray />}
      <motion.div
        className="peek-data"
        key={p.site + ":" + p.code}
        initial={{ y: 4 }}
        animate={{ y: 0 }}
      >
        {water.map((v) => (
          <span key={v.name} title={v.at}>
            {v.unit === "pH" ? "pH" : v.name} <b>{v.value}</b>
            {v.unit !== "pH" && <small> {v.unit}</small>}
          </span>
        ))}
      </motion.div>
    </div>
  );
}
