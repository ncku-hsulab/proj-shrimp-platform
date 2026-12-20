import { Layers, MapPin } from "lucide-react";
import { InfoPopover } from "@/components/InfoPopover";
import { RangeTrend } from "@/components/RangeTrend";
import type { familyWeights } from "./familyWeights";

type Props = {
  family: string;
  filtered: boolean;
  points: ReturnType<typeof familyWeights>;
  height: number;
};

export function FamilyOverview({ family, filtered, points, height }: Props) {
  const ponds = new Set(points.flatMap((p) => p.ponds));
  return (
    <>
      <div className="lineage-title">
        <h2>
          <span>家系</span>
          {family}
        </h2>
        <InfoPopover label="家系均重計算方式">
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
          {filtered ? "符合搜尋的批次" : "全部批次"}
        </span>
        {ponds.size > 0 && (
          <span>
            <MapPin aria-hidden />
            全期已知池位 <b>{ponds.size} 池</b>
          </span>
        )}
      </div>
      <RangeTrend
        label="家系平均體重"
        unit="g／尾"
        decimals={2}
        height={height}
        series={[{ name: "家系均重", points }]}
        summary={({ start, end }) => {
          const last = points.filter((p) => p.date >= start && p.date <= end).at(-1);
          if (!last) return null;
          return (
            <div className="lineage-summary">
              <dl>
                <div>
                  <dt>最近均重</dt>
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
                  <dt>{last.method}</dt>
                  <dd>{last.coverage}</dd>
                </div>
              </dl>
            </div>
          );
        }}
      />
    </>
  );
}
