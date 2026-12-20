import { useState } from "react";
import {
  CalendarRange,
  ClipboardPenLine,
  MessageSquareText,
  Droplets,
  Route,
  TriangleAlert,
} from "lucide-react";
import { Disclosure, LiquidGauge, Selector } from "@ui";
import { journals } from "@/lib/farm";
import { Input, QuickPick, type InputProps } from "./Inputs";
import "./journal-fields.css";
import { usePhrases } from "./phrases";

const symbols = {
  operation: ClipboardPenLine,
  incident: TriangleAlert,
  monthly: CalendarRange,
  handover: MessageSquareText,
};
function typeIcon(kind: string) {
  const Icon = symbols[kind as keyof typeof symbols];
  return Icon && <Icon size={17} aria-hidden />;
}

export function JournalFields({ fields, set }: InputProps) {
  const controls = { fields, set };
  const water = fields.waterChangePercent ?? "";
  const followup = [fields.cause, fields.response, fields.result].filter(Boolean);
  const incident = fields.kind === "incident";
  const [showFollowup, setShowFollowup] = useState(
    fields.kind !== "operation" || !!followup.length,
  );
  const phrases = usePhrases(showFollowup);
  return (
    <>
      <Selector
        aria-label="記事類別"
        required
        name="kind"
        className="journal-type"
        icon={typeIcon}
        value={fields.kind}
        onValueChange={(next) => {
          set("kind", next);
          if (next !== fields.kind) setShowFollowup(next !== "operation" || !!followup.length);
        }}
      >
        {Object.entries(journals).map(([v, title]) => (
          <option key={v} value={v}>
            {title}
          </option>
        ))}
      </Selector>
      <Input
        name="text"
        label="記事內容"
        {...controls}
        type="textarea"
        required
        className="span journal-body"
      />
      <div className="journal-sections span">
        <Disclosure
          label="換水比例"
          icon={<Droplets size={18} aria-hidden />}
          initial={!!water}
          summary={water && water + "%"}
        >
          <LiquidGauge
            label="換水比例"
            name="waterChangePercent"
            value={water}
            onValueChange={(v) => set("waterChangePercent", v)}
          />
        </Disclosure>
        <Disclosure
          label="處置與追蹤"
          icon={<Route size={18} aria-hidden />}
          open={showFollowup}
          onOpenChange={setShowFollowup}
          summary={followup.at(-1)}
        >
          <div className="form-grid">
            <PhraseField
              controls={controls}
              name="cause"
              label="可能原因"
              items={phrases.data?.causes}
            />
            <PhraseField
              controls={controls}
              name="response"
              label="採取處置"
              items={phrases.data?.responses}
            />
            <Input
              {...controls}
              name="result"
              label="追蹤結果"
              className="span"
              hint={incident ? "未填結果會列為待追蹤。" : undefined}
            />
          </div>
        </Disclosure>
      </div>
    </>
  );
}

export function InspectionFields(controls: InputProps) {
  const options = { "": "未確認", yes: "有", no: "無" };
  return (
    <>
      <Input {...controls} name="count" label="在池隻數" type="int" adjust={{ unit: "隻" }} />
      <Input {...controls} name="femaleCount" label="母蝦隻數" type="int" adjust={{ unit: "隻" }} />
      <Input {...controls} name="maleCount" label="公蝦隻數" type="int" adjust={{ unit: "隻" }} />
      <Input {...controls} name="molts" label="脫殼數" type="int" adjust={{ unit: "隻" }} />
      <Input {...controls} name="deaths" label="死亡觀察數" type="int" adjust={{ unit: "隻" }} />
      <p className="fine">死亡觀察不扣庫存。</p>
      <QuickPick {...controls} name="residualM" label="殘餌 M" options={options} />
      <QuickPick {...controls} name="residualK" label="殘餌 K" options={options} />
    </>
  );
}

function PhraseField({
  controls,
  name,
  label,
  items,
}: {
  controls: InputProps;
  name: string;
  label: string;
  items?: string[];
}) {
  const value = controls.fields[name] ?? "";
  return (
    <div className="span">
      <Input {...controls} name={name} label={label} />
      {items?.length ? (
        <div className="phrase-chips">
          {items.map((v) => {
            const applied = value.split("、").includes(v) || value === v;
            return (
              <button
                type="button"
                key={v}
                disabled={applied}
                onClick={() => controls.set(name, value ? value + "、" + v : v)}
              >
                {v}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
