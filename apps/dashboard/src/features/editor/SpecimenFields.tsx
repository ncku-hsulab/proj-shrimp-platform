import { Annotate } from "@/components/Annotate";
import { useState } from "react";
import { Check, Microscope, Plus, Trash2, Shrimp, FileText, FlaskConical } from "lucide-react";
import { Button, AutoHeight, DatePicker, Disclosure, Field, RatioBar, Reveal, Segments } from "@ui";
import { InfoPopover } from "@/components/InfoPopover";
import { fmt, labNames } from "@/lib/farm";
import { today } from "@/lib/time";
import { ReportPicker } from "../ledger/LabReports";
import { BatchScope } from "./CountFields";
import { Input, type InputProps } from "./Inputs";
import { draftInputs, type DraftProps, type Draft } from "./draft";
import { sampleReadings, stageSummary } from "./specimen";
import { Tally } from "./Tally";
import "./specimen.css";

type Stages = Draft["stages"];
const stageFamilies = [
  { code: "N", name: "無節幼蟲" },
  { code: "Z", name: "眼幼蟲" },
  { code: "M", name: "糠蝦期" },
  { code: "PL", name: "後期幼蟲" },
];
const familyOf = (stage?: string) => (stage ?? "").trim().toUpperCase().replace(/[0-9]/g, "");

function StageGuide({ stages, change }: { stages: Stages; change: (next: Stages) => void }) {
  const { total, problem } = stageSummary(stages);
  return (
    <div className="stage-guide">
      <div className="split">
        <span>已記錄比例</span>
        <output className={problem ? "error" : ""}>
          {problem || (total === undefined ? "—" : fmt(total, 2) + "%")}
        </output>
      </div>
      <RatioBar
        parts={stages.map((row, i) => ({
          label: row.stage?.trim().toUpperCase() ?? "",
          name: (row.stage?.trim().toUpperCase() || "階段 " + (i + 1)) + " 比例",
          value: row.percent ?? "",
        }))}
        onValueChange={(index, percent) =>
          change(stages.map((row, i) => (i === index ? { ...row, percent } : row)))
        }
      />
    </div>
  );
}

function SampleCounts(controls: InputProps) {
  const readings = sampleReadings(controls.fields);
  const more = [controls.fields.sampleVolumeMl, controls.fields.estimatedCount].some(Boolean);
  return (
    <section className="stack" data-page="count">
      <h3>
        <Microscope size={17} /> 樣本計數
        <InfoPopover label="樣本計數說明">
          <p>
            例如取樣 50 尾，看到 2 尾死亡，樣本填 50、死亡填 2。死亡與畸形各自以樣本尾數計算比例。
          </p>
          <p>確認沒有才記 0，未測留空。</p>
        </InfoPopover>
      </h3>
      <div className="tally-list">
        <Tally {...controls} large name="sampleCount" label="取樣" unit="尾" />
        <Tally {...controls} name="dead" label="死亡" unit="尾" />
        <Tally {...controls} name="deformed" label="畸形" unit="尾" />
      </div>
      <AutoHeight>
        <div className="specimen-count" aria-live="polite">
          {readings.map(({ key, label, exceeds, percent }) => (
            <span key={key} className={exceeds ? "error" : ""}>
              {exceeds ? label + "尾數超過樣本尾數" : "樣本" + label + "比例　" + (percent ?? "—")}
            </span>
          ))}
        </div>
      </AutoHeight>
      <Annotate at="check">
        <Disclosure label="取樣水量與全缸推估" summary={more ? "已填寫" : "選填"} initial={more}>
          <div className="form-grid">
            <Input
              {...controls}
              requireReading
              name="sampleVolumeMl"
              label="取樣水量 mL"
              type="decimal"
              adjust={{ unit: "mL", increment: 0.1 }}
            />
            <Input
              {...controls}
              requireReading
              name="estimatedCount"
              label="全缸推估尾數"
              type="int"
              adjust={{ unit: "尾" }}
            />
            <p className="fine span">鏡檢紀錄不會扣減在池尾數。</p>
          </div>
        </Disclosure>
      </Annotate>
    </section>
  );
}

function StageRow({
  stages,
  index,
  change,
}: {
  stages: Stages;
  index: number;
  change: (next: Stages) => void;
}) {
  const row = stages[index];
  const total = stageSummary(stages.filter((_, i) => i !== index)).total ?? 0;
  const rest = Number((100 - total).toFixed(2));
  const set = (key: string, value: string) =>
    change(stages.map((r, i) => (i === index ? { ...r, [key]: value } : r)));
  const bind = { fields: row, set };
  return (
    <div className="stage-entry">
      <fieldset className="stage-codes" aria-label={"階段 " + (index + 1) + " 快選"}>
        {stageFamilies.map(({ code, name }) => (
          <button
            type="button"
            key={code}
            aria-pressed={familyOf(row.stage) === code}
            aria-label={code}
            title={name}
            onClick={(e) => {
              if (familyOf(row.stage) !== code) set("stage", code);
              e.currentTarget
                .closest(".stage-entry")
                ?.querySelector<HTMLInputElement>('input[name="stage"]')
                ?.focus();
            }}
          >
            <b>{code}</b>
            <small>{name}</small>
          </button>
        ))}
      </fieldset>
      <div className="target-row span">
        <Input {...bind} label={"階段 " + (index + 1)} name="stage" placeholder="N5、Z2、PL12" />
        <Input
          {...bind}
          requireReading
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
          onClick={() => change(stages.filter((_, i) => i !== index))}
        >
          <Trash2 size={15} />
        </Button>
      </div>
      {!!row.stage?.trim() && !row.percent?.trim() && rest > 0 && (
        <button
          type="button"
          className="inline-link stage-rest"
          onClick={() => set("percent", String(rest))}
        >
          {total ? "其餘 " + rest + "% 都是 " : "全部都是 "}
          {row.stage.trim().toUpperCase()}
        </button>
      )}
    </div>
  );
}

export function StageFields(props: DraftProps) {
  const controls = draftInputs(props);
  const { draft, request, change } = props;
  const { values: fields, stages } = draft;
  // One part at a time on a phone. Both stay mounted, so validation can still
  // reach a value on the other page and bring it forward.
  const [page, turn] = useState<"count" | "stage">("count");
  const recorded = stages.filter((s) => s.stage?.trim()).length;
  return (
    <>
      <BatchScope request={request} {...controls} />
      <div className="span specimen-pages">
        <Segments
          indicator="capsule"
          name="鏡檢步驟"
          value={page}
          choose={turn}
          items={[
            { value: "count", label: "樣本計數" },
            { value: "stage", label: "發育階段" + (recorded ? " " + recorded : "") },
          ]}
        />
      </div>
      <div
        className="span specimen specimen-check"
        data-view={page}
        onInvalidCapture={(e) => {
          const part = (e.target as HTMLElement).closest<HTMLElement>("[data-page]")?.dataset.page;
          if (part === "count" || part === "stage") turn(part);
        }}
      >
        <SampleCounts {...controls} />
        <section className="stack" data-page="stage">
          <h3>
            <Shrimp size={17} /> 發育階段
            <InfoPopover label="階段與比例說明">
              <p>選代號後接著輸入數字，例如選 PL 再輸入 12。</p>
              <p>每個階段記一列。比例可拖曳色條或輸入，只填已知部分，不必湊滿 100%。</p>
            </InfoPopover>
          </h3>
          <StageGuide stages={stages} change={(next) => change("stages", next)} />
          <AutoHeight>
            {stages.map((_, i) => (
              <StageRow
                key={i}
                index={i}
                stages={stages}
                change={(next) => change("stages", next)}
              />
            ))}
            <Button
              size="sm"
              disabled={stages.length >= 32}
              onClick={() => change("stages", [...stages, { stage: "", percent: "" }])}
            >
              <Plus size={15} />
              增加階段
            </Button>
          </AutoHeight>
        </section>
      </div>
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

const labTests = ["WSSV", "IHHNV", "EHP", "EMS", "YHV", "TPD"];
function LabTests({ value, set }: { value: string; set: (next: string) => void }) {
  const chosen = value.split("、").filter(Boolean);
  return (
    <fieldset className="lab-tests" aria-label="常用檢測">
      {labTests.map((name) => {
        const active = chosen.includes(name);
        return (
          <button
            type="button"
            key={name}
            aria-pressed={active}
            onClick={() =>
              set((active ? chosen.filter((x) => x !== name) : [...chosen, name]).join("、"))
            }
          >
            {active && <Check size={14} aria-hidden />}
            {name}
          </button>
        );
      })}
    </fieldset>
  );
}

export function LabFields(props: DraftProps) {
  const controls = draftInputs(props);
  const { request, draft, change } = props;
  const { result, reportDate } = controls.fields;
  // Keep anything already filled in visible, whatever the result says.
  const reported = result !== "pending" || !!reportDate || !!draft.report;
  return (
    <div className="span specimen">
      <section className="stack">
        <h3>
          <FlaskConical size={17} /> 送檢樣本
        </h3>
        <BatchScope request={request} {...controls} />
        <Input
          {...controls}
          name="reference"
          label="送檢編號"
          placeholder="檢驗單上的識別碼"
          required
        />
        <div>
          <Input {...controls} name="item" label="檢測項目" required />
          <LabTests value={controls.fields.item ?? ""} set={(v) => controls.set("item", v)} />
        </div>
      </section>
      <section className="stack">
        <h3>
          <FileText size={17} /> 檢驗報告
        </h3>
        <fieldset className="lab-choice" aria-label="結果">
          {Object.entries(labNames).map(([k, v]) => (
            <button
              type="button"
              key={k}
              aria-pressed={controls.fields.result === k}
              onClick={() => controls.set("result", k)}
            >
              {v}
            </button>
          ))}
        </fieldset>
        <Reveal open={reported}>
          <div className="stack">
            <Field label="報告日期">
              <DatePicker
                name="reportDate"
                value={controls.fields.reportDate ?? ""}
                min={draft.when.slice(0, 10)}
                max={today()}
                onValueChange={(v) => controls.set("reportDate", v)}
              />
            </Field>
            <ReportPicker file={draft.report} choose={(file) => change("report", file)} />
          </div>
        </Reveal>
        {!reported && <p className="fine">先儲存送檢。收到報告後，從作業紀錄補上結果。</p>}
      </section>
    </div>
  );
}
