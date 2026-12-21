import { AgeComparison } from "./AgeComparison";

import { batchLabel, batchIdentity, lineageLabel } from "./batchLabel";
import { Layers, MapPin } from "lucide-react";
import { InfoPopover } from "@/components/InfoPopover";
import { useState } from "react";
import { Segments, Reveal } from "@ui";
import { GrowthPlot } from "./GrowthPlot";
import { BatchComparison } from "./BatchComparison";
import { useHualienComparison, ComparisonPicker } from "./HualienComparison";
import type { Lineage } from "@/api/types";
import "./growth-plot.css";

import { BatchJourney } from "./BatchJourney";

import { batchRows, type GrowthGroup } from "./lineage";

type Props = {
  archive: Lineage[];
  local: Lineage[];
  onBatch: (key: string) => void;
  focus: string;
  setFocus: (id: string) => void;
  group: GrowthGroup;
  filtered: boolean;
  height: number;
};

export function FamilyOverview({
  archive,
  local,
  onBatch,
  focus,
  setFocus,
  group,
  filtered,
  height,
}: Props) {
  const { kind, title, items } = group;

  const selected = items.find((row) => row.id === focus);
  const [tab, choose] = useState<"plot" | "detail" | "age">("plot");
  const compare = useHualienComparison(archive, group);
  const paired = compare.selected?.source?.group.items;
  const batch = kind === "批次";
  const { code, birth } = batchIdentity(items[0]);
  const multiple = (group.batches?.length ?? 0) > 1;
  const detail = tab === "detail";
  const age = tab === "age";
  const scope = tab === "plot" && paired ? paired : items;
  const ponds = new Set(scope.map((r) => r.pond).filter(Boolean));
  const families = [...new Set(scope.map((r) => r.family).filter(Boolean))];
  const mothers = [...new Set(scope.map((r) => r.mother).filter(Boolean))];
  return (
    <>
      <div className="lineage-title">
        <h2>
          <span>{kind}</span>
          {batch ? code : title}
        </h2>
        <Segments
          name="成長資料"
          indicator="capsule"
          value={tab}
          choose={choose}
          items={[
            { value: "plot", label: paired ? "同批對照" : multiple ? "每日均重" : "成長曲線" },
            { value: "age", label: "同齡家系" },
            { value: "detail", label: batch ? "池位歷程" : "分批比較" },
          ]}
        />
        {compare.available && !age && (
          <button
            className="east-toggle"
            role="switch"
            aria-checked={compare.enabled}
            onClick={() => {
              choose("plot");
              compare.choose(compare.enabled ? undefined : "");
            }}
          >
            <i />
            花蓮對照
          </button>
        )}
        <InfoPopover label={kind + "均重計算方式"}>
          <p>
            {kind} {title} · {items.length} 段在池紀錄
          </p>
          {families.length > 0 && <p>家系　{families.join("、")}</p>}
          {mothers.length > 0 && (
            <p>母蝦眼標　{mothers.map((m) => batchLabel(m).code).join("、")}</p>
          )}
          {batch &&
            [...new Set(items.map((row) => row.sourceName).filter(Boolean))].map((name) => (
              <p key={name}>原表　{name}</p>
            ))}
          <p>公、母與未分性別樣本分開計算。</p>
          <p>
            同日樣本總重除以抽樣總尾數。缺少樣本資料時，先算各池當日均重，再讓每池等權。若連池號也不完整，則每筆均重等權。
          </p>
          <p>
            只計入當天有秤重的批次。不同日期的池位、批次與蝦齡可能不同，曲線變化不代表同一群蝦的增重。
          </p>
        </InfoPopover>
      </div>
      {!age && (
        <div className="lineage-meta">
          {batch && birth && (
            <span>
              出生 <b>{birth.replaceAll("-", "/")}</b>
            </span>
          )}
          <span>
            <Layers aria-hidden />
            {filtered && "符合搜尋 · "}
            {paired && !batch && !detail
              ? "對照 " + lineageLabel(paired[0])
              : batchRows(items, "name").length + " 批"}
          </span>
          {kind !== "家系" && families.length === 1 && (
            <span>
              家系 <b>{families[0]}</b>
            </span>
          )}
          {kind !== "母蝦" && mothers.length > 0 && (
            <span>
              母蝦{" "}
              <b>{mothers.length === 1 ? batchLabel(mothers[0]).code : mothers.length + " 尾"}</b>
            </span>
          )}
          {ponds.size > 0 && (
            <span>
              <MapPin aria-hidden />
              歷來池位 <b>{ponds.size} 池</b>
            </span>
          )}
        </div>
      )}
      {!age && selected && (
        <button className="inline-link" onClick={() => setFocus("")}>
          {selected.pond || "所選池段"} · 回到整批
        </button>
      )}
      <Reveal open={compare.enabled && tab === "plot"}>
        <ComparisonPicker state={compare} />
      </Reveal>
      <Reveal open={age}>
        <AgeComparison rows={local} family={families.length === 1 ? families[0] : ""} />
      </Reveal>
      <Reveal open={detail}>
        {batch ? (
          <BatchJourney
            items={items}
            selected={selected?.id ?? ""}
            choose={(id) => {
              setFocus(id);
              choose("plot");
            }}
          />
        ) : (
          <BatchComparison batches={group.batches ?? []} select={onBatch} />
        )}
      </Reveal>
      <Reveal open={tab === "plot"}>
        <GrowthPlot
          rows={selected ? [selected] : (paired ?? items)}
          compare={compare.selected?.items}
          kind={kind}
          scatter={multiple && !paired}
          height={height}
        />
      </Reveal>
    </>
  );
}
