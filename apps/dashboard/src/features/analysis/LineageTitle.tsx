import { massParts } from "@/lib/mass";
import { readableBatch, lineageLabel } from "./batchLabel";
import { ArrowUpRight, Bug, Dna, MapPin, Venus, Layers } from "lucide-react";
import type { Lineage } from "@/api/types";
import { useApp } from "@/app/context";
import { InfoPopover } from "@/components/InfoPopover";
import { PondCode } from "@/components/PondCode";
import { useJump } from "@/hooks/useJump";
import { growth } from "./lineage";

export function LineageTitle({ row }: { row: Lineage }) {
  const jump = useJump();
  const { site } = useApp();
  const { batchId } = row;
  return (
    <>
      {" "}
      <div className="lineage-title">
        <h2>
          <span>批次</span>
          {lineageLabel(row)}
        </h2>
        {batchId && (
          <button className="trace-action" onClick={() => jump.batch(batchId)}>
            批次追溯 <ArrowUpRight size={15} />
          </button>
        )}
        <InfoPopover label="批次資料">
          <p>
            家系　{row.family || "未登記"}
            {row.generation && " · " + row.generation}
          </p>
          <p>母蝦眼標　{readableBatch(row.mother) || "未登記"}</p>
          {row.genes && (
            <p>
              {batchId || site === "hualien" ? "基因" : "家系特性"}　{row.genes}
            </p>
          )}
          {row.points.length > 0 && (
            <p>
              秤重　{row.points[0].day}
              {row.points.length > 1 && " 至 " + row.points.at(-1)?.day}
            </p>
          )}
        </InfoPopover>
        {import.meta.env.DEV && row.source && (
          <InfoPopover icon={Bug} label="查核匯入來源">
            <p>{row.source}</p>
            <p>來源識別碼　{row.id}</p>
          </InfoPopover>
        )}
      </div>
      <div className="lineage-meta">
        <span>
          <Dna aria-hidden />
          家系 <b>{row.family || "未登記"}</b>
        </span>
        {row.generation && (
          <span>
            <Layers aria-hidden />
            世代 <b>{row.generation}</b>
          </span>
        )}
        <span>
          <Venus aria-hidden />
          母蝦 <b>{readableBatch(row.mother) || "未登記"}</b>
        </span>
        <span>
          <MapPin aria-hidden />
          池位{" "}
          <b>
            <PondCode site={site} code={row.pond} />
          </b>
        </span>
      </div>
    </>
  );
}

export function Summary({
  row,
  compare,
  range,
}: {
  row: Lineage;
  compare: boolean;
  range?: { start: string; end: string };
}) {
  const { first, last, adg, gain } = growth(
    range
      ? { ...row, points: row.points.filter((p) => p.day >= range.start && p.day <= range.end) }
      : row,
  );
  return (
    <div className="lineage-summary">
      {compare && <LineageTitle row={row} />}
      {first && last && (
        <dl>
          <div>
            <dt>最近均重</dt>
            <dd>
              {massParts(last.grams).value} <small>{massParts(last.grams).unit}／尾</small>
            </dd>
          </div>
          <div>
            <dt>日增重</dt>
            <dd>
              {adg === undefined ? "—" : adg.toFixed(3)} <small>g／日</small>
            </dd>
          </div>
          <div>
            <dt>期間增幅</dt>
            <dd>{gain === undefined ? "—" : gain.toFixed(1) + "%"}</dd>
          </div>
        </dl>
      )}
    </div>
  );
}
