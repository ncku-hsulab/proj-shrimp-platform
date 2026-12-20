import { Plus, Trash2 } from "lucide-react";
import { Selector, Button, Field, Branches, ScrubField, useDraftRows } from "@ui";
import type { Board, BroodSpawn } from "@/api/types";
import {
  allocationInput,
  destinations,
  offspringName,
  type AllocationInput,
  type Draft,
} from "./draft";
import { formatted } from "./records";

type Props = {
  board: Board;
  d: Draft;
  update: (changes: Partial<Draft>) => void;
  spawn?: BroodSpawn;
};

export function DistributionFields({ board, d, update, spawn }: Props) {
  const ponds = destinations(board, "distribute", d.pond);
  const removed = useDraftRows(d.allocations, (allocations) => update({ allocations }));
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
        <ScrubField
          compact
          required
          min={1}
          max={1e9}
          integer
          unit="尾"
          value={d.n5}
          onValueChange={(next) => update({ n5: next })}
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
        <Branches total={Number(d.n5)} counts={d.allocations.map((v) => Number(v.count))}>
          {d.allocations.map((line, i) => (
            <div key={line.id} className="brood-allocation-row">
              <Field label={"育苗缸 " + (i + 1)} required>
                <Selector
                  required
                  value={line.pond}
                  onValueChange={(nextChoice) => edit(line.id, { pond: nextChoice })}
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
                </Selector>
              </Field>
              <Field label={"分配尾數 " + (i + 1)} required>
                <ScrubField
                  compact
                  required
                  min={1}
                  max={1e9}
                  integer
                  unit="尾"
                  value={line.count}
                  onValueChange={(count) => edit(line.id, { count })}
                />
              </Field>
              {d.allocations.length > 1 && (
                <Button
                  variant="ghost"
                  className="icon-btn"
                  aria-label={"移除第 " + (i + 1) + " 缸"}
                  onClick={() =>
                    removed.remove(i, line.pond ? " " + line.pond : "育苗缸 " + (i + 1))
                  }
                >
                  <Trash2 size={16} />
                </Button>
              )}
            </div>
          ))}
        </Branches>
        {removed.restore}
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
