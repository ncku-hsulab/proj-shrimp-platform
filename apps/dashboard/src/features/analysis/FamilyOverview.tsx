import { Layers, MapPin } from "lucide-react";
import { InfoPopover } from "@/components/InfoPopover";
import { RangeTrend } from "@/components/RangeTrend";

import { BatchJourney } from "./BatchJourney";
import { weightSeries } from "./familyWeights";
import { batchRows, type GrowthGroup } from "./lineage";
import { Empty } from "@/components/States";

type Props = {
  focus: string;
  setFocus: (id: string) => void;
  group: GrowthGroup;
  filtered: boolean;
  height: number;
};

export function FamilyOverview({ focus, setFocus, group, filtered, height }: Props) {
  const { kind, title, items } = group;

  const selected = items.find((row) => row.id === focus);
  const lines = weightSeries(selected ? [selected] : items);
  const points = lines[0]?.points ?? [];
  const batch = kind === "批次";
  const ponds = new Set(items.map((r) => r.pond).filter(Boolean));
  const families = [...new Set(items.map((r) => r.family).filter(Boolean))];
  const mothers = [...new Set(items.map((r) => r.mother).filter(Boolean))];
  return (
    <>
      <div className="lineage-title">
        <h2>
          <span>{kind}</span>
          {title}
        </h2>
        <InfoPopover label={kind + "均重計算方式"}>
          <p>
            {kind} {title} · {items.length} 段在池紀錄
          </p>
          {families.length > 0 && <p>家系　{families.join("、")}</p>}
          {mothers.length > 0 && <p>母蝦眼標　{mothers.join("、")}</p>}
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
      <div className="lineage-meta">
        <span>
          <Layers aria-hidden />
          {filtered && "符合搜尋 · "}
          {batchRows(items, "name").length} 批
        </span>
        {kind !== "家系" && families.length === 1 && (
          <span>
            家系 <b>{families[0]}</b>
          </span>
        )}
        {kind !== "母蝦" && mothers.length > 0 && (
          <span>
            母蝦 <b>{mothers.length === 1 ? mothers[0] : mothers.length + " 尾"}</b>
          </span>
        )}
        {ponds.size > 0 && (
          <span>
            <MapPin aria-hidden />
            歷來池位 <b>{ponds.size} 池</b>
          </span>
        )}
      </div>
      {batch && <BatchJourney items={items} selected={selected?.id ?? ""} choose={setFocus} />}
      {selected && (
        <button className="inline-link" onClick={() => setFocus("")}>
          {selected.pond || "所選池段"} · 回到整批
        </button>
      )}
      {points.length ? (
        <RangeTrend
          label={kind + "平均體重"}
          unit="g／尾"
          decimals={2}
          height={height}
          series={lines}
          summary={({ start, end }) => {
            if (lines.length > 1)
              return (
                <div className="lineage-summary">
                  <dl>
                    {lines.map((line) => {
                      const p = line.points.filter((r) => r.date >= start && r.date <= end).at(-1);
                      return (
                        <div key={line.sex}>
                          <dt>
                            {line.name} · {p?.date ?? "本期未測"}
                          </dt>
                          <dd>
                            {p?.value.toFixed(2) ?? "—"} <small>g／尾</small>
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              );
            const last = points.filter((p) => p.date >= start && p.date <= end).at(-1);
            if (!last) return null;
            return (
              <div className="lineage-summary">
                <dl>
                  <div>
                    <dt>
                      {lines[0].sex !== "mixed"
                        ? lines[0].name
                        : selected
                          ? "所選池段"
                          : kind + "整體"}
                      均重
                    </dt>
                    <dd>
                      {last.value.toFixed(2)} <small>g／尾</small>
                    </dd>
                  </div>
                  <div>
                    <dt>秤重日</dt>
                    <dd>
                      {last.date.slice(5).replace("-", "/")} <small>{last.date.slice(0, 4)}</small>
                    </dd>
                  </div>
                  <div>
                    <dt>當日量測</dt>
                    <dd>
                      {last.coverage} <small>{last.method}</small>
                    </dd>
                  </div>
                </dl>
              </div>
            );
          }}
        />
      ) : (
        <Empty title="尚無可歸屬的秤重紀錄" />
      )}
    </>
  );
}
