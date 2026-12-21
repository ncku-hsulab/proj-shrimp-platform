import { AdditiveSetup, suggestedItem, useSourceNames } from "./AdditiveSetup";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Selector, Field } from "@ui";
import type { Site } from "@/api/client";
import type { Material } from "@/api/types";
import { useApp } from "@/app/context";
import { writable } from "@/lib/farm";
import { blankMaterial, categories, isAdditive, sameCode } from "./catalog";
import { MaterialShelf, moreMaterials, materialOptions } from "./MaterialShelf";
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
  pond,
  exclude = [],
}: {
  historical?: boolean;
  pond?: string;
  exclude?: string[];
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
  const known = (list.data?.items ?? []).map((v) => v.item);
  const names = useSourceNames(site, locked && writable(user, site) ? pond : undefined, known);
  const choices = known.filter(
    (m) =>
      m.active &&
      (!exclude.some((excluded) => sameCode(excluded, m.code)) || sameCode(code, m.code)) &&
      isAdditive(m) === locked &&
      (kind !== "paper" || m.unit === "g" || m.unit === "kg"),
  );
  const selected = choices.find(
    (m) =>
      sameCode(m.code, code) &&
      (!values.materialId ||
        (values.materialId === m.id && String(m.version) === values.materialVersion)),
  );
  const manual = !locked && typing && !values.materialId;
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
  const shelf = kind !== "paper" && !!choices.length && !(code && !selected) && !manual;
  if (list.isPending && !manual && kind !== "paper")
    return (
      <div className="material-wait" aria-busy="true">
        <span className="sr-only">讀取品項</span>
      </div>
    );
  const picker = (
    <Selector
      aria-label={label}
      {...materialOptions(choices)}
      triggerContent={shelf ? moreMaterials : undefined}
      name={key}
      required={required || stale}
      value={stale ? "" : (selected?.id ?? (code ? "current" : ""))}
      onValueChange={(id) => {
        const index = names.findIndex((_, i) => id === "from-sheet-" + i);
        if (index >= 0) {
          create(suggestedItem(site, names[index], index));
          return;
        }
        if (id === "create") {
          create(blankMaterial(site, locked ? "additive" : "feed"));
          return;
        }
        if (id === "manual") {
          choose();
          type(true);
          return;
        }
        if (id === selected?.id) return;
        if (id !== "current") choose(choices.find((m) => m.id === id));
      }}
    >
      <option value="">{list.isPending ? "讀取品項中…" : required ? "選擇品項" : "未指定"}</option>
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
      {writable(user, site) && <option value="create">新增品項</option>}
      {names.length > 0 && (
        <optgroup label="從本池原表建檔">
          {names.map((name, i) => (
            <option key={name} value={"from-sheet-" + i}>
              {name}
            </option>
          ))}
        </optgroup>
      )}
      {!locked && <option value="manual">手動輸入料號</option>}
    </Selector>
  );
  return (
    <>
      {locked &&
      pond &&
      !choices.length &&
      !code &&
      list.data &&
      !list.error &&
      writable(user, site) ? (
        <AdditiveSetup site={site} pond={pond} names={names} create={create} />
      ) : manual ? (
        <div className={"material-free" + (span ? " span" : "")}>
          <Field label={label} required={required}>
            <input
              type="text"
              name={key}
              maxLength={80}
              value={code}
              required={required}
              onChange={(e) =>
                update({ [key]: e.target.value, materialId: "", materialVersion: "" })
              }
            />
          </Field>
          <button type="button" className="inline-link" onClick={() => type(false)}>
            從品項選取
          </button>
        </div>
      ) : shelf ? (
        <div className={"material-select" + (span ? " span" : "")}>
          <MaterialShelf items={choices} selected={selected} label={label} choose={choose}>
            {picker}
          </MaterialShelf>
        </div>
      ) : (
        <Field label={label} required={required} className={span ? "span" : undefined}>
          {picker}
        </Field>
      )}
      {stale && (
        <p role="alert" className="warning span">
          {code} 已更新或停用，請重新選擇。
        </p>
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
