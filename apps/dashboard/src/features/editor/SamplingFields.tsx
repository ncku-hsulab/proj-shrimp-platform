import { Mars, Scale, Shrimp, TriangleAlert, Venus } from "lucide-react";

import { Annotate } from "@/components/Annotate";
import { MaterialField } from "@/features/materials/MaterialField";
import { fmt } from "@/lib/farm";
import { shortDate, timestamp } from "@/lib/time";

import { BatchScope } from "./CountFields";
import { Input, QuickPick } from "./Inputs";
import { compareSample } from "./inspection";
import { draftInputs, type DraftProps } from "./draft";
import { WeighScene } from "./WeighScene";

export function SampleFields(props: DraftProps) {
  const controls = { ...draftInputs(props), requireReading: true };
  const {
    draft: { values: fields },
    request,
    change,
  } = props;
  const { pond, event } = request;
  const count = Number(fields.sampleCount);
  const paired = fields.totalWeightG && count > 0;
  const mean = paired ? Number(fields.totalWeightG) / count : undefined;
  // Only the same scope is comparable: the whole pond and the same sex.
  const previous = pond.sample;
  const last =
    !event &&
    !fields.batch &&
    pond.sampleAt &&
    previous?.totalWeightG !== undefined &&
    previous.sampleCount &&
    (previous.sex ?? "mixed") === (fields.sex || "mixed")
      ? { at: pond.sampleAt, mean: previous.totalWeightG / previous.sampleCount }
      : undefined;
  const growth = compareSample(mean, last, timestamp(props.draft.when));
  return (
    <>
      <BatchScope request={request} {...controls} />
      <Annotate at="sample">
        <div className="span sample-mass">
          <WeighScene count={count} loaded={!!fields.totalWeightG}>
            <output>
              <span>本次均重</span>
              <strong>{mean === undefined ? "—" : fmt(mean, 3)}</strong> g／尾
            </output>
          </WeighScene>
          <div className="form-grid">
            <Input
              {...controls}
              icon={<Scale size={17} aria-hidden />}
              adjust={{ unit: "g", increment: 0.1 }}
              name="totalWeightG"
              label="樣本總重 g"
              type="decimal"
            />
            <Input
              {...controls}
              icon={<Shrimp size={17} aria-hidden />}
              adjust={{ unit: "尾" }}
              name="sampleCount"
              label="樣本尾數"
              type="int"
            />
          </div>
          {last && (
            <div className="sample-last">
              <span>
                上次 {shortDate(last.at)}　<b>{fmt(last.mean, 3)}</b> g／尾
              </span>
              {growth && (
                <span>
                  {growth.change >= 0 ? "＋" : "－"}
                  {fmt(Math.abs(growth.change), 3)} g
                  {growth.perDay !== undefined && "　日增重 " + fmt(growth.perDay, 3) + " g"}
                </span>
              )}
            </div>
          )}
          {growth?.check && (
            <p className="sample-check">
              <TriangleAlert size={15} aria-hidden />
              {growth.check === "lighter" ? "比上次輕" : "超過上次兩倍"}，請核對總重與尾數
            </p>
          )}
        </div>
      </Annotate>
      <QuickPick
        {...controls}
        name="sex"
        label="樣本性別"
        options={{ mixed: "混養或未分", male: "公", female: "母" }}
        icons={{
          male: <Mars size={15} aria-hidden className="sex-male" />,
          female: <Venus size={15} aria-hidden className="sex-female" />,
        }}
      />
      <Input
        {...controls}
        name="estimatedCount"
        className="span"
        label="推估存量（尾）"
        type="int"
        adjust={{ unit: "尾" }}
        placeholder="選填，帳面尾數不變"
      />
      <div className="span sample-feed">
        <h3>
          目前餵的飼料 <small>選填，方便對照成長</small>
        </h3>
        <MaterialField
          historical={!!event}
          site={pond.site}
          values={fields}
          update={(v) => change("values", { ...fields, ...v })}
          kind="sample"
          label="目前餵的飼料"
        />
      </div>
    </>
  );
}

export { StageFields, LabFields } from "./SpecimenFields";
