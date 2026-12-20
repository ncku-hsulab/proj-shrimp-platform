import { PondCode } from "@/components/PondCode";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Download } from "lucide-react";
import { Button, Disclosure } from "@ui";
import { useApp } from "@/app/context";
import { Loading, Problem } from "@/components/States";
import type { PondAnalysis } from "@/api/types";
import { fmt, sites } from "@/lib/farm";
import { shortDate } from "@/lib/time";
import { saveCsv } from "@/lib/download";
import { forecast } from "./forecast";
import { offsetDate } from "./Week";

export function Orders({
  ponds,
  date,
  choose,
}: {
  ponds: PondAnalysis[];
  date: string;
  choose: (code: string) => void;
}) {
  const { queries, site, user } = useApp();
  const { data, error, refetch } = useQuery(queries.materials(site));
  if (!data) return error ? <Problem error={error} retry={() => void refetch()} /> : <Loading />;
  const { demand, rows } = forecast(
    ponds,
    data.items.map((m) => m.item),
    date,
  );
  const included = rows.filter((r) => r.dailyKg !== undefined);
  const max = Math.max(0.001, ...demand.map((d) => d.first + d.second));
  const ranges = [1, 31].map(
    (d) => shortDate(offsetDate(date, d)) + " – " + shortDate(offsetDate(date, d + 29)),
  );
  function download() {
    saveCsv((user.demo ? "示範_" : "") + sites[site] + "_" + date + "_飼料進貨試算", [
      ["試算日", date, "採計池數", included.length, "育成池數", rows.length],
      ["料號", ranges[0] + " kg", ranges[1] + " kg", "合計 kg", "每包 kg", "整包數"],
      ...demand.map((d) => [
        d.code || "未分配",
        d.first,
        d.second,
        d.first + d.second,
        d.packKg,
        d.packKg ? bags(d.first + d.second, d.packKg) : undefined,
      ]),
      [],
      [
        "池號",
        "回看日數",
        "採計日數",
        "未採計筆數",
        "日均 kg",
        "最近全池秤重",
        "均重 g",
        "試算日增重 g",
        "試算起始料號",
        "預估換料",
      ],
      ...rows.map((r) => [
        r.pond,
        r.span,
        r.days,
        r.omitted,
        r.dailyKg,
        r.sampleDate,
        r.measured,
        r.growth,
        r.code || "未分配",
        r.changes.map((c) => offsetDate(date, c.day) + " " + c.code).join(" · "),
      ]),
    ]);
  }
  return (
    <div className="analysis-split order-layout">
      <section className="order-projection">
        <div className="order-title">
          <div>
            <h2>飼料進貨試算</h2>
            <span>
              {included.length} / {rows.length} 池有實投資料
            </span>
          </div>
          <Button variant="ghost" size="sm" onClick={download}>
            <Download size={16} />
            匯出
          </Button>
        </div>
        {demand.length > 0 ? (
          <div className="feed-forecast">
            <div className="order-line order-head">
              <span>料號</span>
              <span>{ranges[0]}</span>
              <span>{ranges[1]}</span>
            </div>
            {demand.map((d) => (
              <div key={d.code} className="forecast-group">
                <div className="order-line">
                  <strong>{d.code || "未分配"}</strong>
                  <span>{fmt(d.first, 2)} kg</span>
                  <span>{fmt(d.second, 2)} kg</span>
                </div>
                <div className="demand-bar" aria-hidden>
                  <i style={{ width: (d.first / max) * 100 + "%" }} />
                  <i style={{ width: (d.second / max) * 100 + "%" }} />
                </div>
                <small>
                  {d.ponds} 池 · 合計 {fmt(d.first + d.second, 2)} kg
                  {d.packKg
                    ? " · " +
                      fmt(bags(d.first + d.second, d.packKg)) +
                      " 包（" +
                      fmt(d.packKg) +
                      " kg／包）"
                    : ""}
                </small>
              </div>
            ))}
          </div>
        ) : (
          <p className="week-empty">近 30 天沒有可用的實投重量。</p>
        )}
        <Disclosure className="forecast-method" label="試算依據">
          <p>
            依序找近 10、20、30
            天的日實投量，取有紀錄日的平均。停餌算零，缺實投或含非重量單位的日期不採計。
          </p>
          <p>
            取最近一次存量變動後、近 60
            天最多四個不同日期的全池均重，以區間日增重中位數推估換料。日增重為負或只有一次秤重時沿用原均重。
          </p>
          <p>試算沿用近期日量，未扣現有庫存。缺少適用料號或均重的量列為未分配。</p>
        </Disclosure>
      </section>
      <section className="order-usage">
        <h2>各池用量</h2>
        {rows.map((r) => (
          <button
            type="button"
            key={r.pond}
            className="analysis-detail"
            onClick={() => choose(r.pond)}
          >
            <span>
              <b>
                <PondCode code={r.pond} />
              </b>
              <small>{r.days ? "近 " + r.span + " 天採計 " + r.days + " 天" : "缺實投重量"}</small>
            </span>
            <span>
              {r.dailyKg !== undefined ? fmt(r.dailyKg, 3) + " kg／日" : "—"}
              <small>
                {r.current === undefined ? "缺全池均重" : !r.code ? "未設定適用料號" : r.code}
                {r.changes
                  .map((c) => " → " + shortDate(offsetDate(date, c.day)) + " " + c.code)
                  .join("")}
              </small>
            </span>
            <ChevronRight size={16} />
          </button>
        ))}
      </section>
    </div>
  );
}
function bags(kg: number, pack: number) {
  // Avoid an extra pack from accumulating the same decimal for sixty days.
  return Math.ceil(Number((kg / pack).toPrecision(13)));
}
