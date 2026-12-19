import { Button, Field } from "@ui";
import { Plus, Trash2 } from "lucide-react";
import type { Fields, Portion } from "./draft";
import { blankPortion } from "./draft";
import { useApp } from "@/app/context";
import { fmt, sexNames, statusNames } from "@/lib/farm";
import type { Pond } from "@/api/types";

export type InputProps = { fields: Fields; set: (key: string, value: string) => void };
type Common = InputProps & {
  name: string;
  label: string;
  required?: boolean;
  hint?: string;
  className?: string;
  disabled?: boolean;
};
export function Input({
  fields,
  set,
  name,
  label,
  hint,
  className,
  required,
  disabled,
  type = "text",
  max,
  min = 0,
  step,
  placeholder,
}: {
  type?: "text" | "date" | "decimal" | "int" | "textarea";
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
} & Common) {
  const number = type === "int" || type === "decimal";
  const bindings = {
    name,
    required,
    disabled,
    placeholder,
    value: fields[name] ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      set(name, e.target.value),
  };
  return (
    <Field label={label} required={required} hint={hint} className={className}>
      {type === "textarea" ? (
        <textarea {...bindings} />
      ) : (
        <input
          {...bindings}
          type={number ? "number" : type}
          min={number ? min : undefined}
          max={number ? max : undefined}
          step={number ? (type === "int" ? 1 : (step ?? "any")) : undefined}
          inputMode={number ? (type === "int" ? "numeric" : "decimal") : undefined}
        />
      )}
    </Field>
  );
}
export function Pick({
  fields,
  set,
  name,
  label,
  options,
  required,
  hint,
  className,
  disabled,
}: Common & { options: Record<string, string> }) {
  return (
    <Field label={label} hint={hint} required={required} className={className}>
      <select
        value={fields[name] ?? ""}
        onChange={(e) => set(name, e.target.value)}
        name={name}
        required={required}
        disabled={disabled}
      >
        {Object.entries(options).map(([key, l]) => (
          <option key={key} value={key}>
            {l}
          </option>
        ))}
      </select>
    </Field>
  );
}
export function Targets({
  pond,
  rows,
  set,
  received,
  grouping,
  total,
}: {
  pond: Pond;
  rows: Portion[];
  set: (v: Portion[]) => void;
  received?: boolean;
  grouping?: boolean;
  total: number;
}) {
  const { board } = useApp();
  const options = board.ponds.filter(
    (p) =>
      p.site === pond.site &&
      (grouping || received || p.code !== pond.code) &&
      (p.status === "active" || p.status === "empty"),
  );
  const sum = rows.reduce((n, r) => n + Number(r.count), 0);
  function edit(index: number, patch: Partial<Portion>) {
    set(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }
  return (
    <div className="span stack allocation-box">
      <div className="split">
        <h3>{received ? "實際分池" : "移入池缸"}</h3>
        <span className={total === sum ? "fine" : "warning-txt"}>
          已分配 {fmt(sum)} ／ {fmt(total)} 尾
        </span>
      </div>
      {rows.map((row, i) => {
        const selected = options.find((p) => p.code === row.pond);
        return (
          <div className="target-row" key={i}>
            <Field required label={"目的池 " + (i + 1)}>
              <select
                required
                value={row.pond}
                onChange={(e) => {
                  const target = options.find((p) => p.code === e.target.value);
                  edit(i, { pond: target?.code ?? "", version: target?.version ?? 0 });
                }}
              >
                <option value="">請選擇</option>
                {options.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.code} · {statusNames[p.status]}
                    {p.holdings.length ? " · " + p.holdings.length + " 批" : ""}
                  </option>
                ))}
              </select>
            </Field>
            {grouping && (
              <Field label="性別" required>
                <select
                  required
                  value={row.sex}
                  onChange={(e) => edit(i, { sex: e.target.value as Portion["sex"] })}
                >
                  <option value="">選擇</option>
                  {Object.entries(sexNames).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="尾數" required>
              <input
                type="number"
                min={1}
                step={1}
                required
                inputMode="numeric"
                value={row.count}
                onChange={(e) => edit(i, { count: e.target.value })}
              />
            </Field>
            <Button
              className="icon-btn"
              disabled={rows.length <= 1}
              aria-label={"移除分配 " + (i + 1)}
              variant="ghost"
              onClick={() => set(rows.filter((_, j) => j !== i))}
            >
              <Trash2 size={16} />
            </Button>
            {selected?.holdings.length ? (
              <small className="span warning-txt">此池已有群體，將依批次與性別分開留存。</small>
            ) : null}
          </div>
        );
      })}
      <div className="split">
        <Button size="sm" onClick={() => set([...rows, blankPortion()])}>
          <Plus size={15} />
          再分一池
        </Button>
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
