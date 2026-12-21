import { Microscope, Plus, Trash2, Shrimp, Info, FileText, FlaskConical } from "lucide-react";
import { Button, AutoHeight, DatePicker, Disclosure, Field } from "@ui";
import { fmt, labNames } from "@/lib/farm";
import { today } from "@/lib/time";
import { ReportPicker } from "../ledger/LabReports";
import { BatchScope } from "./CountFields";
import { Input } from "./Inputs";
import { draftInputs, type DraftProps, type Draft } from "./draft";
import { sampleReadings, stageSummary } from "./specimen";
import "./specimen.css";

function StageGuide({ stages }: { stages: Draft["stages"] }) {
  const { total, problem } = stageSummary(stages);
  return (
    <div className="stage-guide">
      <div className="split">
        <span>已記錄比例</span>
        <output className={problem ? "error" : ""}>
          {problem || (total === undefined ? "—" : fmt(total, 2) + "%")}
        </output>
      </div>
      <div className="stage-strip">
        {stages.map((row, i) => (
          <span key={i} style={{ width: (Number(row.percent) || 0) + "%" }} />
        ))}
      </div>
    </div>
  );
}
export function StageFields(props: DraftProps) {
  const controls = { ...draftInputs(props), requireReading: true };
  const readings = sampleReadings(props.draft.values);
  const {
    draft: { values: fields, stages },
    request,
    change,
  } = props;
  return (
    <>
      <BatchScope request={request} {...controls} />
      <div className="span specimen">
        <section className="stack">
          <h3>
            <Microscope size={17} /> 樣本計數
          </h3>
          <div className="form-grid">
            <Input
              {...controls}
              name="sampleCount"
              label="樣本尾數"
              type="int"
              adjust={{ unit: "尾" }}
            />
            <Input
              {...controls}
              name="sampleVolumeMl"
              label="取樣水量 mL"
              type="decimal"
              adjust={{ unit: "mL", increment: 0.1 }}
            />
            <Input {...controls} name="dead" label="死亡尾數" type="int" adjust={{ unit: "尾" }} />
            <Input
              {...controls}
              name="deformed"
              label="畸形尾數"
              type="int"
              adjust={{ unit: "尾" }}
            />
            <Input
              {...controls}
              name="estimatedCount"
              label="全缸推估尾數"
              type="int"
              adjust={{ unit: "尾" }}
            />
          </div>
          <AutoHeight>
            <div className="specimen-count" aria-live="polite">
              {readings.map(({ key, label, exceeds, percent }) => (
                <span key={key} className={exceeds ? "error" : ""}>
                  {exceeds
                    ? label + "尾數超過樣本尾數"
                    : "樣本" + label + "比例　" + (percent ?? "—")}
                </span>
              ))}
            </div>
          </AutoHeight>
          <Disclosure label="樣本與全缸怎麼分？" icon={<Info size={16} />}>
            <p className="fine">
              例如取樣 50 尾，看到 2 尾死亡，樣本填 50、死亡填
              2。死亡與畸形各自以樣本尾數計算比例。確認沒有才填 0，未測留空。
            </p>
            <p className="fine">全缸推估另填，鏡檢紀錄不會扣減在池尾數。</p>
          </Disclosure>
        </section>
        <section className="stack">
          <h3>
            <Shrimp size={17} /> 發育階段
          </h3>
          <StageGuide stages={stages} />
          <Disclosure label="階段與比例怎麼填？" icon={<Info size={16} />}>
            <p className="fine">
              選代號後可接著輸入數字，例如選 PL 再輸入
              12。每個階段各記一列，比例只填已知部分，不必湊滿 100%。
            </p>
          </Disclosure>
          <AutoHeight>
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
                <div className="stage-entry" key={i}>
                  <fieldset className="stage-codes" aria-label={"階段 " + (i + 1) + " 快選"}>
                    {["N", "Z", "M", "PL"].map((code) => (
                      <button
                        type="button"
                        key={code}
                        aria-pressed={stage.stage?.toUpperCase().replace(/[0-9]/g, "") === code}
                        onClick={(e) => {
                          const current = stage.stage?.trim().toUpperCase() ?? "";
                          if (current.replace(/[0-9]/g, "") !== code) bind.set("stage", code);
                          e.currentTarget
                            .closest(".stage-entry")
                            ?.querySelector<HTMLInputElement>('input[name="stage"]')
                            ?.focus();
                        }}
                      >
                        {code}
                      </button>
                    ))}
                  </fieldset>
                  <div className="target-row span">
                    <Input
                      {...bind}
                      label={"階段 " + (i + 1)}
                      name="stage"
                      placeholder="N5、Z2、PL12"
                    />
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
                </div>
              );
            })}
            <div className="span">
              <Button
                size="sm"
                disabled={stages.length >= 32}
                onClick={() => change("stages", [...stages, { stage: "", percent: "" }])}
              >
                <Plus size={15} />
                增加階段
              </Button>
            </div>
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

export function LabFields(props: DraftProps) {
  const controls = draftInputs(props);
  const { request, draft, change } = props;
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
        <Input {...controls} name="item" label="檢測項目" required />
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
        <p className="fine">待回報可先儲存，收到報告後再從作業紀錄補登。</p>
      </section>
    </div>
  );
}
