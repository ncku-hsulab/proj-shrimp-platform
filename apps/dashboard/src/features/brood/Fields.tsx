import { DistributionFields } from "./DistributionFields";
import { Disclosure, Selector, Field, ScrubField } from "@ui";
import type { Board, BroodSpawn } from "@/api/types";
import { holdingKey as groupKey, sexNames as groupLabels } from "@/lib/farm";
import { destinations, groupSex, tagSources, type Draft } from "./draft";
import { Observation } from "./Observation";
import { formatted, shellStatusLabels, type Profile } from "./records";

type Props = {
  board: Board;
  profile?: Profile;
  d: Draft;
  update: (changes: Partial<Draft>) => void;
};

function TagFields({ board, d, update }: Props) {
  const sources = tagSources(board);
  const pond = sources.find((p) => p.code === d.pond);
  const groups = pond?.holdings.filter((g) => g.count > 0) ?? [];
  const selected = groups.find((g) => groupKey(g) === d.group);
  const fixed = groupSex(selected);
  const names = new Map(board.batches.map((b) => [b.id, b.name]));
  function selectSource(code: string) {
    const holdings = sources.find((p) => p.code === code)?.holdings;
    const only = holdings?.length === 1 ? holdings[0] : undefined;
    update({ pond: code, group: only ? groupKey(only) : "", sex: groupSex(only) });
  }
  if (!sources.length)
    return (
      <p className="span brood-notice">安南目前沒有未標記的群體。請先在場區登記放養或接收批次。</p>
    );
  return (
    <>
      <Field className="brood-source" label="來源缸" required>
        <Selector required value={d.pond} onValueChange={(nextChoice) => selectSource(nextChoice)}>
          <option value="">選擇來源缸</option>
          {sources.map((p) => (
            <option key={p.code} value={p.code}>
              {p.code} · {p.zone}
            </option>
          ))}
        </Selector>
      </Field>
      <Field className="brood-source" label="來源批次" required>
        <Selector
          required
          disabled={!pond}
          value={d.group}
          onValueChange={(nextChoice) =>
            update({
              group: nextChoice,
              sex: groupSex(groups.find((g) => groupKey(g) === nextChoice)),
            })
          }
        >
          <option value="">{pond ? "選擇批次" : "請先選缸"}</option>
          {groups.map((g) => (
            <option key={groupKey(g)} value={groupKey(g)}>
              {names.get(g.batchId)} · {groupLabels[g.sex]} · {formatted(g.count)} 尾
            </option>
          ))}
        </Selector>
      </Field>
      <Field label="眼標" required>
        <input
          required
          autoComplete="off"
          value={d.tag}
          maxLength={48}
          placeholder="輸入眼標編號"
          onChange={(e) => update({ tag: e.target.value })}
        />
      </Field>
      <Field label="性別" required>
        <Selector
          required
          value={d.sex}
          onValueChange={(nextChoice) => update({ sex: nextChoice })}
        >
          <option value="">選擇性別</option>
          <option value="F" disabled={fixed === "M"}>
            母蝦
          </option>
          <option value="M" disabled={fixed === "F"}>
            公蝦
          </option>
        </Selector>
      </Field>
      {selected && (
        <p className="span brood-notice">
          登記後，{d.pond} 這批未標記尾數將由 {formatted(selected.count)} 減為{" "}
          {formatted(selected.count - 1)}，缸內總尾數不變。
        </p>
      )}
    </>
  );
}

function ShellFields({ d, update }: Pick<Props, "d" | "update">) {
  const hasNotes = Boolean(d.shellStatus || d.shellNote || d.shellPrevious || d.shellCurrent);
  return (
    <Disclosure
      className="span brood-extra"
      label="殼標變更與待核紀錄"
      summary={hasNotes ? "已填寫" : "選填"}
      initial={hasNotes}
    >
      <div className="form-grid">
        <Field
          className="span"
          label="殼標狀況"
          hint={"眼標 " + d.tag + " 維持不變。若無法確認個體，請改在原缸池誌留待核說明。"}
        >
          <Selector
            value={d.shellStatus ?? ""}
            onValueChange={(nextChoice) => {
              const value = nextChoice;
              update({
                shellStatus:
                  value === "changed" || value === "pending" || value === "unmarked"
                    ? value
                    : undefined,
              });
            }}
          >
            <option value="">未記錄</option>
            {Object.entries(shellStatusLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Selector>
        </Field>
        <Field label="原殼標">
          <input
            maxLength={48}
            value={d.shellPrevious}
            onChange={(e) => update({ shellPrevious: e.target.value })}
          />
        </Field>
        <Field label="本次殼標">
          <input
            maxLength={48}
            value={d.shellCurrent}
            onChange={(e) => update({ shellCurrent: e.target.value })}
          />
        </Field>
        <Field className="span" label="變更或待核說明">
          <textarea
            rows={2}
            maxLength={500}
            value={d.shellNote}
            onChange={(e) => update({ shellNote: e.target.value })}
          />
        </Field>
      </div>
    </Disclosure>
  );
}

function HatchFields({ d, update }: Props) {
  return (
    <>
      <Field required className="span" label="N2 估計尾數">
        <ScrubField
          compact
          required
          min={1}
          max={1e9}
          integer
          unit="尾"
          value={d.n2}
          onValueChange={(next) => update({ n2: next })}
        />
      </Field>
      <Field className="span" label="N2 暫置位置">
        <input
          maxLength={120}
          value={d.temporaryLocation}
          onChange={(e) => update({ temporaryLocation: e.target.value })}
        />
      </Field>
      <Field className="span" label="備缸情形" hint="只供交接參考，分苗時再確認育苗缸及尾數。">
        <input
          maxLength={500}
          value={d.nurseryPrep}
          onChange={(e) => update({ nurseryPrep: e.target.value })}
        />
      </Field>
      <Field className="span" label="交班事項">
        <textarea
          rows={2}
          maxLength={500}
          value={d.handover}
          onChange={(e) => update({ handover: e.target.value })}
        />
      </Field>
    </>
  );
}

function SpawnFields({ d, update }: Props) {
  return (
    <>
      <Field label="卵數（顆）">
        <ScrubField
          compact
          min={0}
          max={1e9}
          integer
          unit="顆"
          value={d.eggs}
          onValueChange={(next) => update({ eggs: next })}
        />
      </Field>
      <Field label="受精率（%）">
        <ScrubField
          compact
          min={0}
          max={100}
          step={0.1}
          unit="%"
          value={d.fertilityPct}
          onValueChange={(next) => update({ fertilityPct: next })}
        />
      </Field>
      {d.action === "spawn" && (
        <>
          <Field label="交配方式">
            <Selector
              value={d.method}
              onValueChange={(nextChoice) => update({ method: nextChoice })}
            >
              <option value="">未記錄</option>
              <option>自然交配</option>
              <option>人工授精</option>
              <option>其他</option>
            </Selector>
          </Field>
          <Field label="父系或公蝦眼標">
            <input
              value={d.father}
              maxLength={48}
              onChange={(e) => update({ father: e.target.value })}
            />
          </Field>
        </>
      )}
    </>
  );
}

export function Fields(props: Props & { spawn?: BroodSpawn }) {
  const { board, d, update } = props;
  const targetOptions = destinations(board, d.action, d.pond);
  return (
    <>
      {d.action === "tag" && <TagFields {...props} />}
      {(d.action === "move" || d.action === "visit") && (
        <Field
          required
          className="span"
          label={d.action === "visit" ? "產卵桶" : "目的缸"}
          hint={!targetOptions.length ? "目前沒有可用的目的缸" : undefined}
        >
          <Selector
            required
            value={d.to}
            onValueChange={(nextChoice) => update({ to: nextChoice })}
          >
            <option value="">選擇{d.action === "visit" ? "空的產卵桶" : "肥育或催熟缸"}</option>
            {targetOptions.map((p) => (
              <option value={p.code} key={p.code}>
                {p.code} · {p.zone}
              </option>
            ))}
          </Selector>
        </Field>
      )}
      {["tag", "move", "retire"].includes(d.action) && (
        <Field label="個體體重（g）" className="span">
          <ScrubField
            compact
            requireReading
            min={0}
            step={0.1}
            unit="g"
            value={d.weightG}
            onValueChange={(weightG) => update({ weightG })}
          />
        </Field>
      )}
      {d.action === "observe" && (
        <>
          <Observation {...props} />
          <ShellFields {...props} />
        </>
      )}
      {(d.action === "spawn" || d.action === "recordEggs") && <SpawnFields {...props} />}
      {d.action === "hatch" && <HatchFields {...props} />}
      {d.action === "distribute" && <DistributionFields {...props} />}
      {(d.action === "retire" || d.action === "end") && (
        <Field required className="span" label={d.action === "end" ? "結束原因" : "移除原因"}>
          <input
            required
            maxLength={500}
            value={d.reason}
            onChange={(e) => update({ reason: e.target.value })}
          />
        </Field>
      )}
    </>
  );
}
