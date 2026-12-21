import { Mars, Scale, Shrimp, Venus } from "lucide-react";

import { MaterialField } from "@/features/materials/MaterialField";
import { fmt } from "@/lib/farm";

import { BatchScope } from "./CountFields";
import { Input, QuickPick } from "./Inputs";
import { draftInputs, type DraftProps } from "./draft";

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
  return (
    <>
      <BatchScope request={request} {...controls} />
      <div className="span sample-mass">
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
        <output>
          <span>本次均重</span>
          <strong>{paired ? fmt(Number(fields.totalWeightG) / count, 3) : "—"}</strong> g／尾
        </output>
      </div>
      <QuickPick
        {...controls}
        name="sex"
        label="樣本性別"
        options={{ mixed: "混養或未分", male: "公", female: "母" }}
        icons={{
          male: <Mars size={15} aria-hidden />,
          female: <Venus size={15} aria-hidden />,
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
        <h3>採樣時料號</h3>
        <MaterialField
          historical={!!event}
          site={pond.site}
          values={fields}
          update={(v) => change("values", { ...fields, ...v })}
          kind="sample"
          label="料號"
        />
      </div>
    </>
  );
}

export { StageFields, LabFields } from "./SpecimenFields";
