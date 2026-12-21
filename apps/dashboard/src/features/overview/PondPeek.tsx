import { type RefObject, useId } from "react";
import { ChevronUp } from "lucide-react";
import { EntryTray } from "@/app/EntryTray";
import type { Pond } from "@/api/types";
import { useApp } from "@/app/context";
import { pendingInventory, statusLabel } from "./inventory";
import { balance, fmt, writable } from "@/lib/farm";

import { useQuery } from "@tanstack/react-query";
import { latestReadings } from "@/lib/water";
import { motion } from "motion/react";

type Origin = { expand: () => void; source: RefObject<HTMLDivElement | null> };
export function PondPeek({ expand, source }: Origin) {
  const { selected: p, queries, site, user, area } = useApp();
  const { data } = useQuery(queries.pond(site, p.code));
  const water = latestReadings(
    data?.water ?? (p.water && p.waterAt ? [{ data: p.water, at: p.waterAt }] : []),
  );

  return (
    <PondStrip
      source={source}
      pond={p}
      archive={p.pendingInventory}
      water={water}
      expand={expand}
      add={area === "work" && writable(user, site)}
    />
  );
}
export function PondStrip({
  pond: p,
  archive,
  water,
  expand,
  add,
  source,
}: Origin & {
  pond: Pond;
  archive?: boolean;
  add?: boolean;
  water: ReturnType<typeof latestReadings>;
}) {
  const readings = useId();
  return (
    <div ref={source} className="pond-peek" data-entry={add || undefined}>
      <motion.button
        className="peek-expand"
        aria-haspopup="dialog"
        aria-describedby={readings}
        onPanEnd={(_, info) => {
          if (info.offset.y < -35 && Math.abs(info.offset.x) < Math.abs(info.offset.y)) expand();
        }}
        type="button"
        onClick={expand}
        title="展開池況"
      >
        <span>
          <b data-dialog-label="">{p.code}</b>
          <span className="sr-only">展開池況</span>
          <span className="fine">
            <span className="sr-only">{p.zone} · </span>
            {statusLabel(archive, p.status)}
          </span>
        </span>
        <span className="peek-amount">
          {pendingInventory(archive, p) ? "查看池況" : fmt(balance(p)) + " 尾"}{" "}
          <ChevronUp size={17} />
        </span>
      </motion.button>
      {add && <EntryTray />}
      <motion.div
        className="peek-data"
        id={readings}
        key={p.site + ":" + p.code}
        initial={{ y: 4 }}
        animate={{ y: 0 }}
      >
        {pendingInventory(archive, p) ? (
          <span>{p.zone}</span>
        ) : (
          water.map((v) => (
            <span key={v.name} title={v.at}>
              {v.unit === "pH" ? "pH" : v.name} <b>{v.value}</b>
              {v.unit !== "pH" && <small> {v.unit}</small>}
            </span>
          ))
        )}
      </motion.div>
    </div>
  );
}
