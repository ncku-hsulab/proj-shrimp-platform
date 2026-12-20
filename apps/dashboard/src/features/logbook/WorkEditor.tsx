import { TimeField } from "@/components/TimeField";
import { useId, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button, Dialog, Field } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import type { AlgaeOutput, WorkStart } from "@/api/types";
import { sites } from "@/lib/farm";
import {
  categories,
  supportsWork,
  makeStart,
  measurements,
  quantities,
  startDraft,
  units,
  type StartDraft,
} from "./records";

function AlgaeFields({ values, set }: { values: AlgaeOutput; set: (v: AlgaeOutput) => void }) {
  return (
    <>
      {quantities.map((k) => (
        <Field key={k} label={measurements[k]}>
          <input
            type="number"
            min={0}
            max={1e9}
            step={k === "usedL" ? "any" : 1}
            value={values[k] ?? ""}
            onChange={(e) =>
              set({ ...values, [k]: e.target.value === "" ? undefined : Number(e.target.value) })
            }
          />
        </Field>
      ))}
      <Field label="葉綠素飽滿度">
        <select
          value={values.grade ?? ""}
          onChange={(e) =>
            set({ ...values, grade: (e.target.value || undefined) as AlgaeOutput["grade"] })
          }
        >
          <option value="">未評</option>
          <option value="A">A · 優</option>
          <option value="B">B · 普通</option>
          <option value="C">C · 不佳</option>
        </select>
      </Field>
      <Field className="span" label="平均藻密度與原單位">
        <input
          value={values.density ?? ""}
          maxLength={100}
          onChange={(e) => set({ ...values, density: e.target.value || undefined })}
        />
      </Field>
      <p className="fine span">未測項目請留空。每次製備記一筆，月計加總已填的數量與取用量。</p>
    </>
  );
}
export function WorkEditor({
  initialKind,
  date,
  close,
  saved,
}: {
  initialKind: WorkStart["kind"];
  date?: string;
  close: () => void;
  saved: (task: WorkStart) => void;
}) {
  const { site, board, api, client, notice } = useApp();
  const form = useId();
  const [open, setOpen] = useState(true);
  const [stored, remember] = useWorkspaceState<StartDraft | undefined>(
    "newWork-" + site,
    undefined,
  );
  const [initial, setInitial] = useState(() => startDraft(site, initialKind, date));
  const [resumed, resume] = useState(!!stored);
  const draft = stored ?? initial;
  const [error, setError] = useState("");
  const pond = board.ponds.find((p) => p.site === site && p.code === draft.pond);
  const change = (v: Partial<StartDraft>) => remember({ ...draft, ...v });
  const create = useMutation({
    mutationFn: api.startWork,
    onSuccess: async (receipt, task) => {
      await client.invalidateQueries({ queryKey: ["logbook", site] });
      saved(task);
      notice(receipt.duplicate ? "此單已經登記" : "已新增場務紀錄");
      remember(undefined);
      setOpen(false);
    },
  });
  const task = draft.kind;
  return (
    <Dialog
      drawer
      title={resumed ? "接續場務草稿" : "新增場務紀錄"}
      description={sites[site] + " · " + categories[task]}
      open={open}
      onOpenChange={setOpen}
      onExited={close}
      busy={create.isPending}
      footer={
        <>
          <Button disabled={create.isPending} onClick={() => setOpen(false)}>
            {stored ? "保留草稿" : "取消"}
          </Button>
          <Button variant="primary" type="submit" form={form} loading={create.isPending}>
            登記場務
          </Button>
        </>
      }
    >
      <form
        id={form}
        className="stack work-editor"
        onSubmit={(e) => {
          e.preventDefault();
          if (create.isPending) return;
          setError("");
          try {
            create.mutate(makeStart(draft));
          } catch (e) {
            setError(e instanceof Error ? e.message : "請核對內容");
          }
        }}
      >
        <fieldset className="form-grid" disabled={create.isPending}>
          {resumed && (
            <div className="span hint split">
              已接續此場的草稿
              <button
                className="inline-link"
                type="button"
                onClick={() => {
                  setInitial(startDraft(site, initialKind, date));
                  remember(undefined);
                  resume(false);
                  setError("");
                  create.reset();
                }}
              >
                清空重填
              </button>
            </div>
          )}
          <Field className="work-kind-field" label="類別" required>
            <select
              value={task}
              onChange={(e) => {
                const kind = e.target.value as WorkStart["kind"];
                change({ kind, done: kind === "visit" || kind === "algae", due: undefined });
              }}
            >
              {Object.entries(categories)
                .filter(([k]) => supportsWork(site, k))
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </select>
          </Field>
          <TimeField
            title="發生時間"
            className="work-date"
            value={draft.when}
            onChange={(when) => change({ when })}
          />
          <Field label="主旨" required className="span">
            <input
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
          <Field className="span" label="工作內容" required>
            <textarea
              value={draft.detail}
              required
              maxLength={4000}
              rows={3}
              onChange={(e) => change({ detail: e.target.value })}
              placeholder="記錄現況、結果或下一班要接手的事"
            />
          </Field>
          {task === "preparation" && (
            <>
              <h3 className="span">備餌資訊</h3>
              <Field label="備餌批號" required>
                <input
                  required
                  maxLength={80}
                  value={draft.lot ?? ""}
                  onChange={(e) => change({ lot: e.target.value })}
                />
              </Field>
              <Field label="庫存單位" required>
                <select
                  value={draft.unit}
                  onChange={(e) => change({ unit: e.target.value as WorkStart["unit"] })}
                >
                  {units.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              </Field>
              <p className="span fine">
                先記開始時間，次日回原單補結果、登記成品入庫與領用。請選可用整數記錄的單位。
              </p>
            </>
          )}
          {task === "algae" && (
            <>
              <h3 className="span">藻房觀測</h3>
              <AlgaeFields values={draft.output} set={(output) => change({ output })} />
            </>
          )}
          <h3 className="span">作業位置與設備</h3>
          <Field label="關聯池位">
            <select
              value={draft.pond ?? ""}
              onChange={(e) => change({ pond: e.target.value || undefined, cycleId: undefined })}
            >
              <option value="">全場記事</option>
              {board.ponds
                .filter((p) => p.site === site)
                .map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.code} · {p.zone}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="設備或器具清單">
            <input
              value={draft.equipment ?? ""}
              maxLength={400}
              placeholder="選填"
              onChange={(e) => change({ equipment: e.target.value || undefined })}
            />
          </Field>
          {draft.cycleId && draft.cycleId !== pond?.cycleId ? (
            <label className="span choice">
              <input type="checkbox" checked onChange={() => change({ cycleId: undefined })} />
              保留原池期的連結。此池已更換池期或結束養殖。
            </label>
          ) : (
            pond?.cycleId && (
              <label className="span choice">
                <input
                  type="checkbox"
                  checked={!!draft.cycleId}
                  onChange={(e) => change({ cycleId: e.target.checked ? pond.cycleId : undefined })}
                />
                連結此池目前的養殖期（{pond.openedAt?.slice(0, 10)} 開始）
              </label>
            )
          )}
          <h3 className="span">交接安排</h3>
          <label className="choice">
            <input
              type="checkbox"
              checked={draft.done}
              onChange={(e) => change({ done: e.target.checked, due: undefined })}
            />
            已完成，直接結案
          </label>
          {!draft.done && (
            <Field className="work-date" label="交辦期限">
              <input
                type="date"
                min={draft.when.slice(0, 10)}
                value={draft.due ?? ""}
                onChange={(e) => change({ due: e.target.value || undefined })}
              />
            </Field>
          )}
        </fieldset>
        {(error || create.error) && (
          <p className="alert" role="alert">
            {error || create.error?.message}
          </p>
        )}
      </form>
    </Dialog>
  );
}
