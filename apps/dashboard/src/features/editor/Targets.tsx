import { PondCode } from "@/components/PondCode";
import { Branches, Button, Field, ScrubField, Selector, useDraftRows } from "@ui";
import { Plus, Trash2 } from "lucide-react";
import type { Pond } from "@/api/types";
import { useApp } from "@/app/context";
import { preferredStage, splitEvenly } from "./transferPolicy";
import { pondStage, stageLabel } from "@/lib/workflow";
import { balance, fmt, sexNames, statusNames } from "@/lib/farm";
import { advanceField } from "./advance";
import { blankPortion, type Portion } from "./draft";

export function Targets({
  pond,
  rows,
  set,
  received,
  grouping,
  retain,
  total,
}: {
  pond: Pond;
  rows: Portion[];
  set: (v: Portion[]) => void;
  received?: boolean;
  grouping?: boolean;
  retain?: boolean;
  total: number;
}) {
  const { board } = useApp();
  const preferred = preferredStage(pond, !!retain);
  const options = board.ponds.filter(
    (p) =>
      p.site === pond.site &&
      (grouping || received || p.code !== pond.code) &&
      (p.status === "active" || p.status === "empty"),
  );
  options.sort((a, b) => Number(pondStage(b) === preferred) - Number(pondStage(a) === preferred));
  const removed = useDraftRows(rows, set);
  const sum = rows.reduce((n, r) => n + Number(r.count), 0);
  function edit(index: number, patch: Partial<Portion>) {
    set(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }
  return (
    <div className="span stack allocation-box">
      <div className="split">
        <h3>{received ? "實際分池" : "移入池缸"}</h3>
        <span className={total === sum ? "fine" : "warning-txt"}>
          {!total && !sum
            ? "尚未分配"
            : sum > total
              ? "超出 " + fmt(sum - total) + " 尾"
              : sum === total
                ? "已分配 " + fmt(total) + " 尾"
                : "尚餘 " + fmt(total - sum) + " 尾"}
        </span>
      </div>
      <Branches total={total} counts={rows.map((row) => Number(row.count))}>
        {rows.map((row, i) => {
          const selected = options.find((p) => p.code === row.pond);
          const incoming = rows.reduce(
            (sum, r) => (r.pond === row.pond ? sum + Number(r.count) : sum),
            0,
          );
          const before = selected ? balance(selected) : 0;
          const after = before + incoming - (grouping && selected?.code === pond.code ? total : 0);
          return (
            <div className="target-row" key={i}>
              <Field required label={"目的池 " + (i + 1)}>
                <Selector
                  required
                  value={row.pond}
                  onValueChange={(nextChoice) => {
                    const target = options.find((p) => p.code === nextChoice);
                    edit(i, { pond: target?.code ?? "", version: target?.version ?? 0 });
                  }}
                >
                  <option value="">請選擇</option>
                  {options.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.code} · {stageLabel[pondStage(p)]} · {statusNames[p.status]}
                      {p.holdings.length ? " · " + p.holdings.length + " 批" : ""}
                    </option>
                  ))}
                </Selector>
              </Field>
              {grouping && (
                <Field label="性別" required>
                  <Selector
                    required
                    value={row.sex}
                    onValueChange={(nextChoice) => edit(i, { sex: nextChoice as Portion["sex"] })}
                  >
                    <option value="">選擇</option>
                    {Object.entries(sexNames).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </Selector>
                </Field>
              )}
              <Field label="尾數" required>
                <ScrubField
                  compact
                  integer
                  min={1}
                  required
                  unit="尾"
                  enterKeyHint="next"
                  onKeyDown={advanceField}
                  value={row.count}
                  onValueChange={(count) => edit(i, { count })}
                />
              </Field>
              <Button
                className="icon-btn"
                disabled={rows.length <= 1}
                aria-label={"移除分配 " + (i + 1)}
                variant="ghost"
                onClick={() => removed.remove(i, row.pond ? " " + row.pond : "目的池 " + (i + 1))}
              >
                <Trash2 size={16} />
              </Button>
              {selected && (
                <small className="span target-balance">
                  <PondCode site={selected.site} code={selected.code} /> · {selected.zone} ·{" "}
                  {fmt(before)} 尾 {incoming > 0 && after >= 0 ? " → " + fmt(after) + " 尾" : ""}
                </small>
              )}
              {selected?.holdings.length ? (
                <small className="span warning-txt">此池已有群體，將依批次與性別分開留存。</small>
              ) : null}
            </div>
          );
        })}
      </Branches>
      {removed.restore}
      <div className="split">
        <Button size="sm" onClick={() => set([...rows, blankPortion()])}>
          <Plus size={15} />
          再分一池
        </Button>
        {rows.length > 1 && total >= rows.length && sum === 0 && (
          <button
            type="button"
            className="inline-link"
            onClick={() => {
              const counts = splitEvenly(total, rows.length);
              if (counts.length) set(rows.map((r, i) => ({ ...r, count: String(counts[i]) })));
            }}
          >
            平均分配
          </button>
        )}
        {total > 0 && total > sum && (
          <button
            type="button"
            className="inline-link"
            onClick={() =>
              edit(rows.length - 1, { count: String(total - sum + Number(rows.at(-1)?.count)) })
            }
          >
            末池填入餘數
          </button>
        )}
      </div>
    </div>
  );
}
