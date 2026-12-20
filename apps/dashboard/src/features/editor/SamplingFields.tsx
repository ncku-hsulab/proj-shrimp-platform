import { Mars, Plus, Scale, Shrimp, Trash2, Venus } from "lucide-react";
import { Button, DatePicker, Disclosure, Field } from "@ui";
import { MaterialField } from "@/features/materials/MaterialField";
import { fmt, labNames } from "@/lib/farm";
import { today } from "@/lib/time";
import { BatchScope } from "./CountFields";
import { Input, Pick, QuickPick } from "./Inputs";
import { draftInputs, type DraftProps } from "./draft";

export function SampleFields(props: DraftProps) {
  const controls = draftInputs(props);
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

export function StageFields(props: DraftProps) {
  const controls = draftInputs(props);
  const {
    draft: { values: fields, stages },
    request,
    change,
  } = props;
  return (
    <>
      <BatchScope request={request} {...controls} />
      {stages.map((stage, i) => {
        const bind = {
          fields: stage,
          set: (k: string, v: string) =>
            change(
              "stages",
              stages.map((x, j) => (i === j ? { ...x, [k]: v } : x)),
            ),
        };
        return (
          <div className="target-row span" key={i}>
            <Input {...bind} label={"階段 " + (i + 1)} name="stage" placeholder="N5、Z2、PL12" />
            <Input
              {...bind}
              label="比例 %"
              name="percent"
              type="decimal"
              max={100}
              adjust={{ unit: "%" }}
            />
            <Button
              className="icon-btn"
              variant="ghost"
              aria-label="移除階段"
              disabled={stages.length === 1}
              onClick={() =>
                change(
                  "stages",
                  stages.filter((_, j) => i !== j),
                )
              }
            >
              <Trash2 size={15} />
            </Button>
          </div>
        );
      })}
      <div className="span">
        <Button size="sm" onClick={() => change("stages", [...stages, { stage: "", percent: "" }])}>
          <Plus size={15} />
          增加階段
        </Button>
      </div>
      <Input {...controls} name="sampleCount" label="樣本尾數" type="int" adjust={{ unit: "尾" }} />
      <Input
        {...controls}
        name="sampleVolumeMl"
        label="取樣水量 mL"
        type="decimal"
        adjust={{ unit: "mL", increment: 0.1 }}
      />
      <Input {...controls} name="dead" label="死亡尾數" type="int" adjust={{ unit: "尾" }} />
      <Input {...controls} name="deformed" label="畸形尾數" type="int" adjust={{ unit: "尾" }} />
      <Input
        {...controls}
        name="estimatedCount"
        label="全缸推估尾數"
        type="int"
        adjust={{ unit: "尾" }}
      />
      <Disclosure
        className="span"
        label="活力、攝食與其他所見"
        initial={!!(fields.activity || fields.feeding || fields.findings)}
      >
        <div className="form-grid">
          <Input {...controls} name="activity" label="活力" />
          <Input {...controls} name="feeding" label="攝食與腸道飽滿度" />
          <Input {...controls} name="findings" label="其他所見" className="span" />
        </div>
      </Disclosure>
    </>
  );
}

export function LabFields(props: DraftProps) {
  const controls = draftInputs(props);
  const { request, draft } = props;
  return (
    <>
      <BatchScope request={request} {...controls} />
      <Input {...controls} name="reference" label="送檢編號" required />
      <Input {...controls} name="item" label="檢測項目" required />
      <Pick {...controls} name="result" label="結果" options={labNames} required />
      <Field label="報告日期">
        <DatePicker
          name="reportDate"
          value={controls.fields.reportDate ?? ""}
          min={draft.when.slice(0, 10)}
          max={today()}
          onValueChange={(v) => controls.set("reportDate", v)}
        />
      </Field>
      <p className="span fine">收到報告後，可從原紀錄補登。</p>
    </>
  );
}
