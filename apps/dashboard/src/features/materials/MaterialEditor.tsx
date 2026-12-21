import { useId, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Selector, Button, Dialog, Disclosure, Field, SquishSwitch } from "@ui";
import { History } from "lucide-react";
import type { Material, MaterialChange } from "@/api/types";
import { ApiError } from "@/api/client";
import { useApp } from "@/app/context";
import { sites, writable } from "@/lib/farm";
import { formatTime } from "@/lib/time";
import { categories, materialUnits, isAdditive } from "./catalog";
import { VisualEditor } from "./VisualEditor";
import { MaterialMark } from "./MaterialMark";
import "./materials.css";

export function MaterialEditor({
  item,
  only,
  close,
  saved,
}: {
  item: Material;
  only?: "feed" | "additive";
  close: () => void;
  saved?: (next: Material) => void;
}) {
  const { user, api, client, queries, notice } = useApp();
  const id = useId();
  const [reading, busy] = useState(false);
  const [open, show] = useState(true);
  const [value, setValue] = useState(item);
  const [lower, setLower] = useState(String(item.fromWeightG ?? ""));
  const [pack, setPack] = useState(String(item.packKg ?? ""));
  const [requestId, setId] = useState(() => crypto.randomUUID());
  const write = writable(user, item.site);
  const newItem = item.version === 0;
  const [chooseUnit, setChooseUnit] = useState(newItem && only === "additive" && !!item.name);
  const weight = !chooseUnit && (value.unit === "g" || value.unit === "kg");
  const [history, expand] = useState(false);
  const trail = useQuery({
    ...queries.materials(item.site, item.id),
    enabled: history && !newItem,
  });
  const mutation = useMutation({
    mutationFn: (command: MaterialChange) => api.saveMaterial(command),
    onSuccess: async (record) => {
      await client.invalidateQueries({ queryKey: ["materials", item.site] });
      saved?.(record.item);
      notice(record.item.code + (record.item.active ? " 已儲存" : " 已停用"));
      show(false);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409)
        void client.invalidateQueries({ queryKey: ["materials", item.site] });
    },
  });
  const current = useQuery(queries.materials(item.site)).data?.items.find(
    (m) => m.item.id === item.id,
  )?.item;
  const stale = !newItem && current && current.version > value.version;
  function update(change: Partial<Material>) {
    setValue((prev) => ({ ...prev, ...change }));
    if (mutation.isError) {
      mutation.reset();
      setId(crypto.randomUUID());
    }
  }
  return (
    <Dialog
      wide
      textSizeControl
      open={open}
      onOpenChange={show}
      onExited={close}
      busy={mutation.isPending || reading}
      title={newItem ? "新增品項" : item.code}
      description={sites[item.site] + (newItem ? "" : " · " + categories[item.category])}
      footer={
        write ? (
          <>
            <Button variant="ghost" disabled={mutation.isPending} onClick={() => show(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              form={id}
              type="submit"
              disabled={!!stale || reading || chooseUnit}
              loading={mutation.isPending}
            >
              儲存品項
            </Button>
          </>
        ) : undefined
      }
    >
      <form
        id={id}
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!write || stale || reading || chooseUnit || mutation.isPending) return;
          mutation.mutate({
            requestId,
            item: {
              ...value,
              fromWeightG: weight && value.category === "feed" && lower ? Number(lower) : undefined,
              packKg: weight && pack ? Number(pack) : undefined,
            },
          });
        }}
      >
        <fieldset className="material-design" disabled={mutation.isPending || !write}>
          <VisualEditor item={value} busy={busy} change={(visual) => update({ visual })} />
          <div className="form-grid editor-fields">
            {newItem && (
              <>
                <Field label="類別" required>
                  <Selector
                    value={value.category}
                    onValueChange={(nextChoice) =>
                      update({ category: nextChoice as Material["category"] })
                    }
                  >
                    {Object.entries(categories)
                      .filter(
                        ([k]) =>
                          !only ||
                          isAdditive({ category: k as Material["category"] }) ===
                            (only === "additive"),
                      )
                      .map(([k, name]) => (
                        <option key={k} value={k}>
                          {name}
                        </option>
                      ))}
                  </Selector>
                </Field>
                <Field label="品號" required>
                  <input
                    autoComplete="off"
                    required
                    maxLength={80}
                    value={value.code}
                    placeholder="料號或品項代碼"
                    onChange={(e) => update({ code: e.target.value })}
                  />
                </Field>
              </>
            )}
            <Field label="品名" required className="span">
              <input
                required
                autoComplete="off"
                maxLength={100}
                value={value.name}
                onChange={(e) => update({ name: e.target.value })}
              />
            </Field>
            <Field label="常用單位" required className={weight ? "" : "span"}>
              <Selector
                value={chooseUnit ? "" : value.unit}
                required
                onValueChange={(nextChoice) => {
                  setChooseUnit(false);
                  update({ unit: nextChoice as Material["unit"] });
                }}
              >
                {chooseUnit && <option value="">選擇實際用量單位</option>}
                {materialUnits.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </Selector>
            </Field>
            {weight && (
              <Field label="每包重量 kg">
                <input
                  type="number"
                  min="0.000001"
                  max="1000000"
                  inputMode="decimal"
                  step="any"
                  value={pack}
                  onChange={(e) => {
                    setPack(e.target.value);
                    update({});
                  }}
                />
              </Field>
            )}
            {weight && value.category === "feed" && (
              <Field label="試算換料均重下限 g／尾">
                <input
                  type="number"
                  min="0"
                  max="1000000"
                  step="any"
                  inputMode="decimal"
                  value={lower}
                  placeholder="留空不參與試算"
                  onChange={(e) => {
                    setLower(e.target.value);
                    update({});
                  }}
                />
              </Field>
            )}
            <Field label="備註" className="span">
              <textarea
                maxLength={500}
                rows={2}
                value={value.note ?? ""}
                onChange={(e) => update({ note: e.target.value })}
              />
            </Field>
            {!newItem && (
              <SquishSwitch
                className="choice span"
                checked={value.active}
                onChange={(e) => update({ active: e.target.checked })}
              >
                開放新作業選用
              </SquishSwitch>
            )}
          </div>
        </fieldset>
        {stale && (
          <div role="alert" className="warning">
            這個品項剛被更新。{" "}
            <button
              type="button"
              className="inline-link"
              onClick={() => {
                update(current);
                setLower(String(current.fromWeightG ?? ""));
                setPack(String(current.packKg ?? ""));
              }}
            >
              載入最新資料
            </button>
          </div>
        )}
        {mutation.isError && !stale && (
          <p className="warning" role="alert">
            {mutation.error.message}
          </p>
        )}
        {!newItem && (
          <Disclosure
            icon={<History size={16} />}
            label="異動紀錄"
            open={history}
            onOpenChange={expand}
          >
            <div className="material-history">
              {trail.isError ? (
                <p role="alert">{trail.error.message}</p>
              ) : trail.isPending ? (
                <span>讀取中…</span>
              ) : (
                trail.data.items.map(({ item: m, at, actor }) => (
                  <div key={m.version}>
                    <MaterialMark item={m} size={32} />
                    <span>
                      {m.name} · {m.unit}
                      {m.fromWeightG !== undefined ? " · " + m.fromWeightG + " g／尾起" : ""}
                      {m.packKg ? " · " + m.packKg + " kg／包" : ""} · {m.active ? "啟用" : "停用"}
                    </span>
                    {m.note && <span>{m.note}</span>}
                    <small>
                      {at.slice(0, 4)}/{formatTime(at)} · {actor} · 第 {m.version} 版
                    </small>
                  </div>
                ))
              )}
            </div>
          </Disclosure>
        )}
      </form>
    </Dialog>
  );
}
