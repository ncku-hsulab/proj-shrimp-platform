import { useState } from "react";
import { MapPin } from "lucide-react";
import {
  AutoHeight,
  DatePicker,
  Disclosure,
  Field,
  ScrubField,
  Segments,
  Selector,
  SpringCheck,
  SquishSwitch,
} from "@ui";
import type { AlgaeOutput, Pond, WorkStart } from "@/api/types";
import { useApp } from "@/app/context";
import { TimeField } from "@/components/TimeField";
import { advanceField } from "@/features/editor/advance";
import {
  categories,
  measurements,
  quantities,
  supportsWork,
  units,
  type StartDraft,
} from "./records";
import { symbols } from "./symbols";

type FieldProps = {
  draft: StartDraft;
  change: (patch: Partial<StartDraft>) => void;
};

const unitOptions = units.map((unit) => ({ value: unit, label: unit }));
const grades = [
  { value: "", label: "未評" },
  { value: "A", label: "A 優" },
  { value: "B", label: "B 普通" },
  { value: "C", label: "C 不佳" },
] as const;

function categoryIcon(kind: string) {
  const Icon = symbols[kind as WorkStart["kind"]];
  return <Icon size={17} aria-hidden />;
}

// Keep the full area searchable in the menu and the selected pond legible
// in a narrow field next to the equipment list.
function pondOptions(ponds: Pond[], site: WorkStart["site"]) {
  const zones = new Map<string, string[]>();
  for (const pond of ponds) {
    if (pond.site !== site) continue;
    const group = zones.get(pond.zone);
    if (group) group.push(pond.code);
    else zones.set(pond.zone, [pond.code]);
  }
  return Array.from(zones, ([zone, codes]) => (
    <optgroup key={zone} label={zone}>
      {codes.map((code) => (
        <option key={code}>{code}</option>
      ))}
    </optgroup>
  ));
}

function AlgaeFields({ values, set }: { values: AlgaeOutput; set: (v: AlgaeOutput) => void }) {
  // Keep intermediate digits (e.g. 0.00) until the next keystroke. The workspace
  // draft and the API still receive numeric observations, or undefined if blank.
  const [litres, setLitres] = useState(String(values.usedL ?? ""));
  return (
    <>
      <div className="span split work-observation">
        <strong>藻房觀測</strong>
        <span>未測留空，實測為零填 0</span>
      </div>
      {quantities.map((k) => (
        <Field key={k} label={measurements[k]} className={k === "usedL" ? "work-reading" : ""}>
          <ScrubField
            compact
            min={0}
            max={1e9}
            integer={k !== "usedL"}
            unit={k === "usedL" ? "L" : undefined}
            step={k === "usedL" ? 0.1 : 1}
            accelerate={false}
            enterKeyHint="next"
            onKeyDown={advanceField}
            value={k === "usedL" ? litres : String(values[k] ?? "")}
            onValueChange={(v) => {
              if (k === "usedL") setLitres(v);
              set({ ...values, [k]: v === "" ? undefined : Number(v) });
            }}
          />
        </Field>
      ))}
      <Field className="work-reading" label="平均藻密度與原單位">
        <input
          value={values.density ?? ""}
          maxLength={100}
          onChange={(e) => set({ ...values, density: e.target.value || undefined })}
        />
      </Field>
      <div className="field span work-options-row">
        <span>葉綠素飽滿度</span>
        <Segments
          name="葉綠素飽滿度"
          value={values.grade ?? ""}
          choose={(grade) => set({ ...values, grade: grade || undefined })}
          items={grades}
        />
      </div>
    </>
  );
}

function PreparationFields({ draft, change }: FieldProps) {
  return (
    <div className="work-specific form-grid">
      <Field className="span" label="備餌批號" required>
        <input
          required
          maxLength={80}
          value={draft.lot ?? ""}
          onChange={(e) => change({ lot: e.target.value })}
        />
      </Field>
      <div className="span field work-options-row">
        <span className="split">
          庫存單位 <small>入庫、領用請在此單填整數</small>
        </span>
        <Segments
          name="庫存單位"
          value={draft.unit ?? units[0]}
          items={unitOptions}
          choose={(unit) => change({ unit })}
        />
      </div>
    </div>
  );
}

function WorkLocation({ draft, change }: FieldProps) {
  const { site, board } = useApp();
  const pond = board.ponds.find((p) => p.site === site && p.code === draft.pond);
  const oldCycle = draft.cycleId && draft.cycleId !== pond?.cycleId;
  return (
    <Disclosure
      className="span work-location"
      label="池位與設備"
      icon={<MapPin size={17} aria-hidden />}
      initial={!!(draft.pond || draft.cycleId || draft.equipment)}
      summary={[
        draft.pond || "全場",
        oldCycle ? "已連結原池期" : draft.cycleId && "已連結池期",
        draft.equipment,
      ]
        .filter(Boolean)
        .join(" · ")}
    >
      <div className="form-grid">
        <Field label="關聯池位">
          <Selector
            value={draft.pond ?? ""}
            onValueChange={(nextChoice) =>
              change({ pond: nextChoice || undefined, cycleId: undefined })
            }
          >
            <option value="">全場記事</option>
            {pondOptions(board.ponds, site)}
          </Selector>
        </Field>
        <Field label="設備或器具清單">
          <input
            value={draft.equipment ?? ""}
            maxLength={400}
            placeholder="選填"
            onChange={(e) => change({ equipment: e.target.value || undefined })}
          />
        </Field>
        {oldCycle ? (
          <SpringCheck className="span" checked onChange={() => change({ cycleId: undefined })}>
            保留原池期的連結。此池已更換池期或結束養殖。
          </SpringCheck>
        ) : (
          pond?.cycleId && (
            <SpringCheck
              className="span"
              checked={!!draft.cycleId}
              onChange={(e) => change({ cycleId: e.target.checked ? pond.cycleId : undefined })}
            >
              連結此池養殖期
              {pond.openedAt && " · " + pond.openedAt.slice(0, 10).replaceAll("-", "/") + " 起"}
            </SpringCheck>
          )
        )}
      </div>
    </Disclosure>
  );
}

function WorkCompletion({ draft, change }: FieldProps) {
  return (
    <AutoHeight className="span work-adjust">
      <div className="work-closing">
        <SquishSwitch
          checked={draft.done}
          onChange={(e) => change({ done: e.target.checked, due: undefined })}
        >
          已完成，直接結案
        </SquishSwitch>
        {!draft.done && (
          <Field label="交辦期限">
            <DatePicker
              min={draft.when.slice(0, 10)}
              value={draft.due ?? ""}
              onValueChange={(nextChoice) => change({ due: nextChoice || undefined })}
            />
          </Field>
        )}
      </div>
    </AutoHeight>
  );
}

export function WorkFields({ draft, change }: FieldProps) {
  const task = draft.kind;
  return (
    <>
      <div className="span work-at">
        <Selector
          aria-label="類別"
          icon={categoryIcon}
          value={task}
          onValueChange={(nextChoice) => {
            const kind = nextChoice as WorkStart["kind"];
            change({ kind, done: kind === "visit" || kind === "algae", due: undefined });
          }}
        >
          {Object.entries(categories)
            .filter(([k]) => supportsWork(draft.site, k))
            .map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
        </Selector>
        <TimeField
          title="發生時間"
          inline
          value={draft.when}
          onChange={(when) => change({ when })}
        />
      </div>
      <Field label="主旨" required className="span">
        <input
          enterKeyHint="next"
          onKeyDown={advanceField}
          value={draft.title}
          maxLength={120}
          required
          onChange={(e) => change({ title: e.target.value })}
          placeholder={
            task === "algae"
              ? "例如 早班藻房日誌"
              : task === "preparation"
                ? "例如 夜班備餌交接"
                : "一句話說明要核對的事"
          }
        />
      </Field>
      <div className="span">
        <Field label="工作內容" required>
          <textarea
            value={draft.detail}
            required
            maxLength={4000}
            rows={2}
            onChange={(e) => change({ detail: e.target.value })}
            placeholder="記錄現況或交班事項"
          />
        </Field>
        <AutoHeight className="work-adjust">
          {task === "preparation" && <PreparationFields draft={draft} change={change} />}
          {task === "algae" && (
            <div className="work-specific form-grid work-measures">
              <AlgaeFields
                key={draft.id}
                values={draft.output}
                set={(output) => change({ output })}
              />
            </div>
          )}
        </AutoHeight>
      </div>

      <WorkLocation key={draft.id} draft={draft} change={change} />
      <WorkCompletion draft={draft} change={change} />
    </>
  );
}
