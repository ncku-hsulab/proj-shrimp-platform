import { useState } from "react";
import { Plus, X, ArrowRight, History } from "lucide-react";
import {
  Button,
  Dialog,
  Disclosure,
  Field,
  Selector,
  SpringCheck,
  Reveal,
  type DialogProps,
} from "@ui";
import { Segments } from "@/components/FarmControls";
import type { Pond, HistoricalStep, SourceRecord } from "@/api/types";
import { bases, sexNames, fmt } from "@/lib/farm";
import {
  initialGroup,
  recentGroups,
  sourceHints,
  type Choices,
  type ReviewGroup,
} from "./inventoryReview";

export function InventoryFields({
  pond,
  rows,
  archive,
  choices,
  submit,
  dialog,
  error,
}: {
  pond: Pond;
  rows: HistoricalStep[];
  archive: SourceRecord[];
  choices: Choices;
  submit: (groups: ReviewGroup[], note: string) => void;
  dialog: Omit<DialogProps, "children">;
  error: string;
}) {
  const { vacant, estimate, amounts } = sourceHints(archive, rows[0]?.day ?? "");
  const [groups, setGroups] = useState(() => {
    const recent = recentGroups(rows, pond.code);
    const result = recent.length ? recent.map(initialGroup) : [initialGroup()];
    if (vacant || amounts.length > 1) for (const g of result) g.count = "";
    if (
      !vacant &&
      amounts.length === 1 &&
      recent.length === 1 &&
      /^\d+$/.test(amounts[0][1]) &&
      (estimate?.kind === "推估尾數" ||
        estimate?.fields["家族名稱（眼標與日期）"] === recent[0].batch)
    )
      result[0].count = amounts[0][1];
    return result;
  });
  const [mode, setMode] = useState<"stock" | "empty">(
    vacant?.kind === "月報池況" || rows[0]?.kind === "清池" ? "empty" : "stock",
  );
  const [note, setNote] = useState("");
  const [verified, verify] = useState(false);
  const empty = mode === "empty";
  function update(next: ReviewGroup[]) {
    verify(false);
    setGroups(next);
  }
  const total = groups.reduce((n, g) => n + (Number(g.count) || 0), 0);
  const duplicate = groups.some(
    (g, i) => g.key && groups.slice(0, i).some((x) => x.key === g.key && x.sex === g.sex),
  );
  const ready =
    empty ||
    (!duplicate &&
      groups.every(
        (g) =>
          choices.has(g.key) &&
          /^\d+$/.test(g.count) &&
          Number(g.count) > 0 &&
          Number(g.count) <= 1e9,
      ));
  const latest = rows.filter((r) => r.day === rows[0].day);
  const source = [
    ...new Set(
      [vacant, estimate].flatMap((r) =>
        r ? [r.day + " " + Object.values(r.fields).join(" · ") + " " + r.source] : [],
      ),
    ),
  ].join("\n");
  return (
    <Dialog
      {...dialog}
      footer={
        <div className="inventory-footer">
          <SpringCheck
            disabled={!ready || dialog.busy}
            checked={verified}
            onChange={(e) => verify(e.target.checked)}
          >
            {!ready
              ? "請選批次並核對尾數"
              : empty
                ? "已到場確認 " + pond.code + " 為空池"
                : "已核對 " + groups.length + " 組，共 " + fmt(total) + " 尾"}
          </SpringCheck>
          <Button
            variant="primary"
            loading={dialog.busy}
            disabled={dialog.busy || !ready || !verified}
            onClick={() =>
              submit(empty ? [] : groups, [note, source].filter(Boolean).join("\n").slice(0, 400))
            }
          >
            {empty ? "確認空池" : "確認並開期"}
          </Button>
        </div>
      }
    >
      <div className="inventory-check">
        <div className="split inventory-question">
          <h3>現在池裡還有蝦嗎？</h3>
          <Segments
            name="現場池況"
            indicator="capsule"
            value={mode}
            choose={(v) => {
              setMode(v);
              verify(false);
            }}
            items={[
              { value: "stock", label: "仍在養" },
              { value: "empty", label: "已清池／空池" },
            ]}
          />
        </div>
        <section className="inventory-summary">
          {vacant && (
            <strong>
              {vacant.day}　
              {vacant.kind === "月報池況" ? "月報列為空池" : "有收成紀錄，請確認是否仍有在養批次"}
            </strong>
          )}
          {amounts.length > 0 && (
            <strong>
              {estimate?.day}　
              {amounts
                .map(([k, v]) => k.replace("推估尾數（尾）", "") + " " + fmt(Number(v)) + " 尾")
                .join(" ／ ")}
              {amounts.length > 1 ? " · 數量待核" : ""}
            </strong>
          )}
          {latest.length ? (
            latest.map((r) => (
              <div key={[r.batch, r.source, r.pond].join("/")} className="inventory-source">
                <time>{r.day}</time>
                <span>
                  {r.origin && r.pond ? (
                    <>
                      {r.origin}
                      <ArrowRight size={14} />
                      {r.pond}
                    </>
                  ) : (
                    r.kind
                  )}
                </span>
                <span>{choices.get(r.batch)?.label}</span>
                <b>{r.amount || "尾數未記"}</b>
              </div>
            ))
          ) : (
            <p>沒有本池批次紀錄，可從全場批次選取。</p>
          )}
          <Disclosure label="查閱原表與較早紀錄" icon={<History size={15} />}>
            {[vacant, estimate].map(
              (r) =>
                r && (
                  <p key={r.id}>
                    {r.day} · {r.source}
                  </p>
                ),
            )}
            {rows.map((r) => (
              <p key={[r.day, r.batch, r.source, r.pond].join("/")}>
                <b>
                  {r.day} · {r.kind} · {choices.get(r.batch)?.label} {r.amount}
                </b>
                <br />
                {r.source}
              </p>
            ))}
          </Disclosure>
        </section>
        <Reveal open={!empty}>
          <div className="inventory-rows">
            {groups.map((g, i) => {
              const change = (patch: Partial<ReviewGroup>) =>
                update(groups.map((x) => (x.id === g.id ? { ...x, ...patch } : x)));
              return (
                <fieldset className="inventory-row" key={g.id} disabled={dialog.busy}>
                  <Field label="在池批次">
                    <Selector
                      value={g.key}
                      aria-label={"在池批次 " + (i + 1)}
                      onValueChange={(key) => {
                        const r = recentGroups(rows, pond.code).find((x) => x.batch === key);
                        const next = initialGroup(r);
                        change({
                          ...next,
                          id: g.id,
                          key,
                          count: vacant || amounts.length > 1 ? "" : next.count,
                        });
                      }}
                    >
                      <option value="" hidden>
                        選家系、母蝦或批次
                      </option>
                      {["本池紀錄", "其他批次"].map((label, idx) => (
                        <optgroup key={label} label={label}>
                          {[...choices]
                            .filter(([k]) => rows.some((r) => r.batch === k) === (idx === 0))
                            .map(([key, c]) => (
                              <option key={key} value={key}>
                                {c.label}
                              </option>
                            ))}
                        </optgroup>
                      ))}
                    </Selector>
                  </Field>
                  <Field label="現存尾數">
                    <input
                      aria-label={"現存尾數 " + (i + 1)}
                      inputMode="numeric"
                      value={g.count}
                      placeholder="待核對"
                      maxLength={10}
                      onChange={(e) => change({ count: e.target.value })}
                    />
                  </Field>
                  <Field label="計數依據">
                    <Selector
                      value={g.basis}
                      onValueChange={(v) => change({ basis: v as ReviewGroup["basis"] })}
                    >
                      {Object.entries(bases).map(([key, v]) => (
                        <option key={key} value={key}>
                          {v}
                        </option>
                      ))}
                    </Selector>
                  </Field>
                  <Field label="性別">
                    <Selector
                      value={g.sex}
                      onValueChange={(v) => change({ sex: v as ReviewGroup["sex"] })}
                    >
                      {Object.entries(sexNames).map(([key, v]) => (
                        <option key={key} value={key}>
                          {v}
                        </option>
                      ))}
                    </Selector>
                  </Field>
                  {groups.length > 1 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={"移除批次 " + (i + 1)}
                      onClick={() => update(groups.filter((x) => x.id !== g.id))}
                    >
                      <X size={15} />
                    </Button>
                  )}
                </fieldset>
              );
            })}
            {duplicate && <p role="alert">同批、同性別請合併尾數。</p>}
            <Button
              size="sm"
              variant="ghost"
              disabled={dialog.busy || groups.length >= 32}
              onClick={() => update([...groups, initialGroup()])}
            >
              <Plus size={15} />
              加入其他批次
            </Button>
          </div>
        </Reveal>
        {empty && <p className="fine">保留歷史紀錄，下一次放養再開期。</p>}
        <Disclosure label="盤點備註">
          <input
            aria-label="盤點備註"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
          />
        </Disclosure>
        {error && <p role="alert">{error}</p>}
      </div>
    </Dialog>
  );
}
