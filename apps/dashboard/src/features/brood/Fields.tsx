import { Plus, Trash2 } from "lucide-react";
import { Button, Field } from "@ui";
import type { Board, BroodSpawn } from "@/api/types";
import { holdingKey as groupKey, sexNames as groupLabels } from "@/lib/farm";
import {
  allocationInput,
  destinations,
  groupSex,
  offspringName,
  tagSources,
  type AllocationInput,
  type Draft,
} from "./draft";
import { formatted, shellStatusLabels } from "./records";

type Props = {
  board: Board;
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
        <select required value={d.pond} onChange={(e) => selectSource(e.target.value)}>
          <option value="">選擇來源缸</option>
          {sources.map((p) => (
            <option key={p.code} value={p.code}>
              {p.code} · {p.zone}
            </option>
          ))}
        </select>
      </Field>
      <Field className="brood-source" label="來源批次" required>
        <select
          required
          disabled={!pond}
          value={d.group}
          onChange={(e) =>
            update({
              group: e.target.value,
              sex: groupSex(groups.find((g) => groupKey(g) === e.target.value)),
            })
          }
        >
          <option value="">{pond ? "選擇批次" : "請先選缸"}</option>
          {groups.map((g) => (
            <option key={groupKey(g)} value={groupKey(g)}>
              {names.get(g.batchId)} · {groupLabels[g.sex]} · {formatted(g.count)} 尾
            </option>
          ))}
        </select>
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
        <select required value={d.sex} onChange={(e) => update({ sex: e.target.value })}>
          <option value="">選擇性別</option>
          <option value="F" disabled={fixed === "M"}>
            母蝦
          </option>
          <option value="M" disabled={fixed === "F"}>
            公蝦
          </option>
        </select>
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

function ReadingFields({ d, update }: Props) {
  const showStage = d.sex === "F" && d.action === "observe";
  return (
    <>
      <Field label="個體體重（g）" className={showStage ? "" : "span"}>
        <input
          type="number"
          step="any"
          min="0"
          inputMode="decimal"
          value={d.weightG}
          onChange={(e) => update({ weightG: e.target.value })}
        />
      </Field>
      {showStage && (
        <>
          <Field label="卵巢階段">
            <input
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              disabled={!!d.stageNotMeasured.trim()}
              value={d.ovaryStage}
              onChange={(e) => update({ ovaryStage: e.target.value })}
            />
          </Field>
          <Field label="階段未測原因" className="span" hint="未測可留原因，實測為零請在上方填 0。">
            <input
              type="text"
              maxLength={240}
              disabled={!!d.ovaryStage}
              value={d.stageNotMeasured}
              onChange={(e) => update({ stageNotMeasured: e.target.value })}
            />
          </Field>
        </>
      )}
      {d.action === "observe" && <ShellFields d={d} update={update} />}
    </>
  );
}

function ShellFields({ d, update }: Pick<Props, "d" | "update">) {
  const hasNotes = Boolean(d.shellStatus || d.shellNote || d.shellPrevious || d.shellCurrent);
  return (
    <details className="span brood-extra" open={hasNotes}>
      <summary>殼標變更與待核紀錄（選填）</summary>
      <div className="form-grid">
        <Field
          className="span"
          label="殼標狀況"
          hint={"眼標 " + d.tag + " 維持不變。若無法確認個體，請改在原缸池誌留待核說明。"}
        >
          <select
            value={d.shellStatus ?? ""}
            onChange={(e) => {
              const value = e.target.value;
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
          </select>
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
    </details>
  );
}

function HatchFields({ d, update }: Props) {
  return (
    <>
      <Field required className="span" label="N2 估計尾數">
        <input
          required
          type="number"
          inputMode="numeric"
          min="1"
          max="1000000000"
          step="1"
          value={d.n2}
          onChange={(e) => update({ n2: e.target.value })}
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
        <input
          type="number"
          min="0"
          step="1"
          max="1000000000"
          inputMode="numeric"
          value={d.eggs}
          onChange={(e) => update({ eggs: e.target.value })}
        />
      </Field>
      <Field label="受精率（%）">
        <input
          type="number"
          min="0"
          step="any"
          max="100"
          inputMode="decimal"
          value={d.fertilityPct}
          onChange={(e) => update({ fertilityPct: e.target.value })}
        />
      </Field>
      {d.action === "spawn" && (
        <>
          <Field label="交配方式">
            <select value={d.method} onChange={(e) => update({ method: e.target.value })}>
              <option value="">未記錄</option>
              <option>自然交配</option>
              <option>人工授精</option>
              <option>其他</option>
            </select>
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

function DistributionFields({ board, d, update, spawn }: Props & { spawn?: BroodSpawn }) {
  const ponds = destinations(board, "distribute", d.pond);
  const total = d.allocations.reduce((v, a) => v + Number(a.count), 0);
  const gap = Number(d.n5) - total;
  function edit(id: string, patch: Partial<AllocationInput>) {
    update({ allocations: d.allocations.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  }
  return (
    <>
      <Field required label="子代家系">
        <input
          required
          maxLength={60}
          value={d.family}
          onChange={(e) => update({ family: e.target.value })}
        />
      </Field>
      <Field required label="子代代數" hint="依本次親本組合填寫">
        <input
          required
          maxLength={32}
          value={d.generation}
          onChange={(e) => update({ generation: e.target.value })}
        />
      </Field>
      <Field label="子代批次名" hint="留空時沿用母蝦眼標與產卵日">
        <input
          maxLength={96}
          placeholder={offspringName(spawn)}
          value={d.name}
          onChange={(e) => update({ name: e.target.value })}
        />
      </Field>
      <Field required label="N5 總尾數">
        <input
          required
          type="number"
          inputMode="numeric"
          min="1"
          step="1"
          max="1000000000"
          value={d.n5}
          onChange={(e) => update({ n5: e.target.value })}
        />
      </Field>
      <div className="span brood-allocation">
        <div className="brood-sectionbar">
          <h3>育苗缸分配</h3>
          <span aria-live="polite" className={gap === 0 && d.n5 ? "brood-balanced" : ""}>
            {d.n5
              ? gap === 0
                ? "已全數分配"
                : gap > 0
                  ? "尚餘 " + formatted(gap) + " 尾"
                  : "超出 " + formatted(-gap) + " 尾"
              : "已分配 " + formatted(total) + " 尾"}
          </span>
        </div>
        {d.allocations.map((line, i) => (
          <div key={line.id} className="brood-allocation-row">
            <Field label={"育苗缸 " + (i + 1)} required>
              <select
                required
                value={line.pond}
                onChange={(e) => edit(line.id, { pond: e.target.value })}
              >
                <option value="">選擇 LR 缸</option>
                {ponds.map((p) => (
                  <option
                    key={p.code}
                    value={p.code}
                    disabled={d.allocations.some((a) => a.id !== line.id && a.pond === p.code)}
                  >
                    {p.code} · {p.holdings.length || p.tagged ? "有在養" : "空缸"}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={"分配尾數 " + (i + 1)} required>
              <input
                required
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                max="1000000000"
                value={line.count}
                onChange={(e) => edit(line.id, { count: e.target.value })}
              />
            </Field>
            {d.allocations.length > 1 && (
              <Button
                variant="ghost"
                className="icon-btn"
                aria-label={"移除第 " + (i + 1) + " 缸"}
                onClick={() =>
                  update({ allocations: d.allocations.filter((a) => a.id !== line.id) })
                }
              >
                <Trash2 size={16} />
              </Button>
            )}
          </div>
        ))}
        <Button
          size="sm"
          onClick={() => update({ allocations: [...d.allocations, allocationInput()] })}
          disabled={d.allocations.length >= ponds.length}
        >
          <Plus size={15} />
          增加育苗缸
        </Button>
      </div>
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
          <select required value={d.to} onChange={(e) => update({ to: e.target.value })}>
            <option value="">選擇{d.action === "visit" ? "空的產卵桶" : "肥育或催熟缸"}</option>
            {targetOptions.map((p) => (
              <option value={p.code} key={p.code}>
                {p.code} · {p.zone}
              </option>
            ))}
          </select>
        </Field>
      )}
      {["tag", "observe", "move", "retire"].includes(d.action) && <ReadingFields {...props} />}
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
