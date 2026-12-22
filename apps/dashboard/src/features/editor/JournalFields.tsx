import { useState } from "react";
import {
  CalendarRange,
  ClipboardPenLine,
  MessageSquareText,
  Check,
  ClipboardCheck,
  Droplets,
  Mars,
  Route,
  Shell,
  Shrimp,
  TriangleAlert,
  Utensils,
  Venus,
  type LucideIcon,
} from "lucide-react";
import { Disclosure, LiquidGauge } from "@ui";
import { Annotate } from "@/components/Annotate";
import { journals } from "@/lib/farm";
import { Input, QuickPick, type InputProps } from "./Inputs";
import { sexBalance } from "./inspection";
import { Tally } from "./Tally";
import "./journal-fields.css";
import "./weigh-scene.css";
import { usePhrases } from "./phrases";

const measureIcons: Partial<Record<string, LucideIcon>> = {
  換水: Droplets,
  減料: Utensils,
};
const symbols = {
  operation: ClipboardPenLine,
  incident: TriangleAlert,
  monthly: CalendarRange,
  handover: MessageSquareText,
};
function typeIcon(kind: string) {
  const Icon = symbols[kind as keyof typeof symbols];
  return Icon && <Icon size={20} aria-hidden />;
}

export function JournalFields({ fields, set }: InputProps) {
  const controls = { fields, set };
  const water = fields.waterChangePercent ?? "";
  const followup = [fields.cause, fields.response, fields.result].filter(Boolean);
  const incident = fields.kind === "incident";
  const [showFollowup, setShowFollowup] = useState(
    fields.kind !== "operation" || !!followup.length,
  );
  const [showWater, setShowWater] = useState(!!water);
  const phrases = usePhrases(showFollowup);
  return (
    <>
      <fieldset className="span journal-kinds" aria-label="記事類別">
        {Object.entries(journals).map(([kind, title]) => (
          <button
            type="button"
            key={kind}
            data-kind={kind}
            aria-pressed={fields.kind === kind}
            onClick={() => {
              if (kind === fields.kind) return;
              set("kind", kind);
              setShowFollowup(kind !== "operation" || !!followup.length);
            }}
          >
            {typeIcon(kind)}
            {title}
          </button>
        ))}
      </fieldset>
      {fields.kind === "operation" && <Measures {...controls} water={() => setShowWater(true)} />}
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
          open={showWater}
          onOpenChange={setShowWater}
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
  const balance = sexBalance(controls.fields);
  return (
    <>
      <div className="span tally-list">
        <Tally
          {...controls}
          large
          name="count"
          label="在池"
          icon={<Shrimp size={20} aria-hidden />}
        />
        <div className="tally-pair">
          <Tally
            {...controls}
            name="femaleCount"
            label="母蝦"
            icon={<Venus size={18} aria-hidden className="sex-female" />}
          />
          <Tally
            {...controls}
            name="maleCount"
            label="公蝦"
            icon={<Mars size={18} aria-hidden className="sex-male" />}
          />
        </div>
        {balance && (
          <output className="inspection-balance" data-state={balance.state}>
            {balance.state === "match" ? (
              <>
                <Check size={16} aria-hidden /> 公母合計相符
              </>
            ) : balance.state === "differs" ? (
              <>
                <TriangleAlert size={16} aria-hidden /> 公母合計 {balance.sexed} 隻，與在池數差{" "}
                {balance.difference} 隻
              </>
            ) : (
              <>
                公母合計 {balance.sexed} 隻
                <button
                  type="button"
                  className="inline-link"
                  onClick={() => controls.set("count", String(balance.sexed))}
                >
                  填入在池數
                </button>
              </>
            )}
          </output>
        )}
      </div>
      <div className="span tally-pair">
        <Tally {...controls} name="molts" label="脫殼" icon={<Shell size={18} aria-hidden />} />
        <Tally
          {...controls}
          name="deaths"
          label="死亡"
          tone="alert"
          icon={<TriangleAlert size={18} aria-hidden />}
          aside="僅記觀察，不扣庫存"
        />
      </div>
      <Annotate at="inspection">
        <QuickPick {...controls} name="residualM" label="殘餌 M" options={options} />
      </Annotate>
      <Annotate at="inspection">
        <QuickPick {...controls} name="residualK" label="殘餌 K" options={options} />
      </Annotate>
    </>
  );
}

// Common measures become the first words of the note. The site's own list is
// maintained under 處置快捷語, only water exchange has a value of its own.
function Measures({ fields, set, water }: InputProps & { water: () => void }) {
  const phrases = usePhrases();
  const parts = (fields.text ?? "").split("、").filter(Boolean);
  const choices = ["換水", "減料", ...(phrases.data?.responses ?? [])];
  return (
    <fieldset className="span measures" aria-label="本次措施">
      {[...new Set(choices)].map((name) => {
        const Icon = measureIcons[name] ?? ClipboardCheck;
        const chosen = parts.includes(name);
        return (
          <button
            type="button"
            key={name}
            aria-pressed={chosen}
            onClick={() => {
              set("text", (chosen ? parts.filter((p) => p !== name) : [...parts, name]).join("、"));
              if (name === "換水" && !chosen) water();
            }}
          >
            <Icon size={20} aria-hidden />
            {name}
          </button>
        );
      })}
    </fieldset>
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
