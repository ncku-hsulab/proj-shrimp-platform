import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Disclosure, Selector, Segments } from "@ui";
import { InfoPopover } from "@/components/InfoPopover";
import type { Lineage } from "@/api/types";
import { ageIndex, preferredAge, rankedFamilies, type SampleSex } from "./ageData";
import "./age-comparison.css";

const sexes = [
  { value: "mixed", label: "未分性別" },
  { value: "female", label: "母蝦" },
  { value: "male", label: "公蝦" },
] as const;

export function AgeComparison({ rows, family }: { rows: Lineage[]; family: string }) {
  const data = useMemo(() => ageIndex(rows), [rows]);
  const [choice, setChoice] = useState<{ sex: SampleSex; age?: number }>();
  const reduced = useReducedMotion();
  const options = sexes.filter((s) => data.bySex[s.value].size);
  const sex = choice?.sex ?? options[0]?.value ?? "mixed";
  const days = data.bySex[sex];

  const age = choice?.age ?? preferredAge(days, family);
  const ages = [...days.keys()];
  if (age !== undefined && !days.has(age)) ages.push(age);
  ages.sort((a, b) => a - b);
  const index = ages.indexOf(age);
  const results = rankedFamilies(days.get(age) ?? new Map());
  const peak = results[0]?.mean ?? 0;
  const selected = results.find((row) => row.name === family);
  const select = (next: number) => setChoice({ sex, age: next });
  return (
    <section className="age-comparison" aria-label="全場同齡家系比較">
      <header>
        <strong>本場家系 · 同齡均重</strong>
        <InfoPopover label="同齡比較依據">
          <p>
            本場全部有家系與生日的批次，包含左側篩選以外的家系。孵化當日算 0
            日，歷史資料依批次碼中的生日計算。
          </p>
          <p>只計同一蝦齡、同一性別分類的實測值。每批先合併分池樣本，再將各批均重等權平均。</p>
          <p>
            未納入缺少家系 {data.missingFamily} 批、缺少生日 {data.missingBirth} 批、日期異常{" "}
            {data.invalid} 筆。
          </p>
        </InfoPopover>
      </header>
      {!ages.length ? (
        <p>本場尚無可核對生日、家系與秤重日期的批次。</p>
      ) : (
        <>
          <div className="age-controls">
            <div>
              <button
                aria-label="前一個實測蝦齡"
                disabled={index <= 0}
                onClick={() => select(ages[index - 1])}
              >
                <ChevronLeft size={16} />
              </button>
              <Selector
                aria-label="實測蝦齡"
                value={String(age)}
                onValueChange={(value) => select(Number(value))}
              >
                {ages.map((day) => (
                  <option key={day} value={day}>
                    {day} 日齡 · {days.get(day)?.size ?? 0} 家系
                  </option>
                ))}
              </Selector>
              <button
                aria-label="下一個實測蝦齡"
                disabled={index === ages.length - 1}
                onClick={() => select(ages[index + 1])}
              >
                <ChevronRight size={16} />
              </button>
            </div>
            {options.length > 1 ? (
              <Segments
                name="同齡樣本性別"
                indicator="capsule"
                items={options}
                value={sex}
                choose={(next) => setChoice({ sex: next, age })}
              />
            ) : (
              <small>{options[0].label}</small>
            )}
          </div>
          <div className="age-context" aria-live="polite">
            {family && results.length > 0 && !selected ? (
              <span>{family} 在此日齡無實測。</span>
            ) : null}
            {!results.length
              ? "所選性別在此日齡沒有實測，請切換日齡。"
              : results.length < 2
                ? "僅一個家系有實測，無法比較。"
                : "同齡體重由重到輕 · 每批等權"}
          </div>
          {results.length > 0 && (
            <div className="age-head">
              <span>家系</span>
              <span>實測批數</span>
              <span>均重 g／尾</span>
            </div>
          )}
          {results.map(({ name, mean, samples }) => (
            <Disclosure
              key={sex + age + "/" + name}
              className={"age-family" + (name === family ? " is-selected" : "")}
              label={
                <span className="age-row">
                  <b>{name}</b>
                  <span>{samples.length} 批</span>
                  <span className="age-bar">
                    <motion.i
                      initial={false}
                      animate={{ scaleX: peak ? mean / peak : 0 }}
                      transition={{ duration: reduced ? 0 : 0.2 }}
                    />
                  </span>
                  <strong>{mean.toFixed(2)}</strong>
                </span>
              }
            >
              {samples.map((s, i) => (
                <div className="age-source" key={i}>
                  <b>{s.code}</b>
                  <small>
                    {s.source} · 出生 {s.birth}
                  </small>
                  <small>
                    {s.date} 秤重 · {s.coverage} · {s.method}
                  </small>
                  <strong>{s.value.toFixed(2)} g／尾</strong>
                </div>
              ))}
            </Disclosure>
          ))}
          <p className="weight-note">僅比較當日實測體重。單一日齡無法判斷生長速度。</p>
        </>
      )}
    </section>
  );
}
