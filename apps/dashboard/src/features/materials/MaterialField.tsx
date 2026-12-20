import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Field } from "@ui";
import type { Site } from "@/api/client";
import type { Material } from "@/api/types";
import { useApp } from "@/app/context";
import { writable } from "@/lib/farm";
import { blankMaterial, categories, isAdditive, sameCode } from "./catalog";
import { MaterialEditor } from "./MaterialEditor";
type Values = Record<string, string>;

export function MaterialField({
  site,
  values,
  update,
  kind,
  label,
  required,
  span,
  historical,
}: {
  historical?: boolean;
  site: Site;
  values: Values;
  update: (changes: Values) => void;
  kind: "additive" | "feed" | "sample" | "paper";
  label: string;
  required?: boolean;
  span?: boolean;
}) {
  const { user, queries } = useApp();
  const list = useQuery(queries.materials(site));
  const [newItem, create] = useState<Material>();
  const [typing, type] = useState(false);
  const key = kind === "sample" ? "feedCode" : "code";
  const code = values[key] ?? "";
  const locked = kind === "additive";
  const choices = (list.data?.items ?? [])
    .map((v) => v.item)
    .filter(
      (m) =>
        m.active &&
        isAdditive(m) === locked &&
        (kind !== "paper" || m.unit === "g" || m.unit === "kg"),
    );
  const selected = choices.find(
    (m) =>
      sameCode(m.code, code) &&
      (!values.materialId ||
        (values.materialId === m.id && String(m.version) === values.materialVersion)),
  );
  const manual = !locked && typing;
  const stale = !!values.materialId && !!list.data && !selected && !historical;
  function choose(m?: Material) {
    type(false);
    update({
      [key]: m?.code ?? "",
      materialId: m?.id ?? "",
      materialVersion: m ? String(m.version) : "",
      unit: m?.unit ?? "g",
    });
  }
  const groups = Object.entries(categories)
    .map(([category, name]) => ({ name, items: choices.filter((m) => m.category === category) }))
    .filter((g) => g.items.length);
  return (
    <>
      <Field label={label} required={required} className={span ? "span" : undefined}>
        {manual ? (
          <input
            type="text"
            name={key}
            maxLength={80}
            value={code}
            required={required}
            onChange={(e) => update({ [key]: e.target.value, materialId: "", materialVersion: "" })}
          />
        ) : (
          <select
            name={key}
            required={required || stale}
            value={stale ? "" : (selected?.id ?? (code ? "current" : ""))}
            onChange={(e) => {
              const id = e.target.value;
              if (id === "create") {
                create(blankMaterial(site, locked ? "additive" : "feed"));
                return;
              }
              if (id === "manual") {
                choose();
                type(true);
                return;
              }
              if (id !== "current") choose(choices.find((m) => m.id === id));
            }}
          >
            <option value="">
              {list.isPending ? "讀取品項中…" : required ? "選擇品項" : "未指定"}
            </option>
            {!stale && !selected && code && (
              <option value="current">
                {code}
                {values.materialVersion ? " · 原單第 " + values.materialVersion + " 版" : ""}
              </option>
            )}
            {groups.map((g) => (
              <optgroup key={g.name} label={g.name}>
                {g.items.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code}
                    {m.code !== m.name ? " · " + m.name : ""}
                  </option>
                ))}
              </optgroup>
            ))}
            {writable(user, site) && <option value="create">＋ 新增品項</option>}
            {!locked && <option value="manual">手動輸入料號</option>}
          </select>
        )}
      </Field>
      {stale && (
        <p role="alert" className="warning span">
          {code} 已更新或停用，請重新選擇。
        </p>
      )}
      {manual && (
        <button type="button" className="inline-link" onClick={() => type(false)}>
          從品項選取
        </button>
      )}
      {list.error && (
        <p className="warning span" role="alert">
          {list.error.message}{" "}
          <button type="button" className="inline-link" onClick={() => void list.refetch()}>
            重試
          </button>
        </p>
      )}
      {newItem && (
        <MaterialEditor
          item={newItem}
          only={locked ? "additive" : "feed"}
          close={() => create(undefined)}
          saved={choose}
        />
      )}
    </>
  );
}
