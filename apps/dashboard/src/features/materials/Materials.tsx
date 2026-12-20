import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Plus, Pipette, Wheat, Shell, Shrimp, Droplets } from "lucide-react";
import { Button, Segments } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import type { Material } from "@/api/types";
import { SearchBox } from "@/components/FarmControls";
import { Empty, Loading, Problem } from "@/components/States";
import { writable } from "@/lib/farm";
import { formatTime } from "@/lib/time";
import { MaterialEditor } from "./MaterialEditor";
import { blankMaterial, categories, isAdditive } from "./catalog";
import "./materials.css";

const icons = { feed: Wheat, fresh: Shell, live: Shrimp, additive: Pipette, carbon: Droplets };
const sections = [
  { value: "feed", label: "餌料" },
  { value: "additive", label: "添加劑" },
  { value: "inactive", label: "已停用" },
] as const;
type Section = (typeof sections)[number]["value"];
function group(m: Material): Section {
  return !m.active ? "inactive" : isAdditive(m) ? "additive" : "feed";
}

export function Materials() {
  const { site, user, queries } = useApp();
  const [section, setSection] = useWorkspaceState<Section>("materials-kind-" + site, "feed");
  const [term, search] = useWorkspaceState("materials-search-" + site, "");
  const [current, open] = useState<Material>();
  const catalog = useQuery(queries.materials(site));
  const all = catalog.data?.items ?? [];
  const q = term.trim().toLocaleLowerCase();
  const rows = all.filter(
    ({ item: m }) =>
      group(m) === section &&
      [m.name, m.code, categories[m.category], m.note].some((v) =>
        v?.toLocaleLowerCase().includes(q),
      ),
  );
  return (
    <section className="materials">
      <div className="page-head compact-heading">
        <h1>餌料與添加劑</h1>
        {writable(user, site) && (
          <Button
            variant="primary"
            onClick={() => open(blankMaterial(site, section === "additive" ? "additive" : "feed"))}
          >
            <Plus size={17} />
            新增品項
          </Button>
        )}
      </div>
      <div className="material-tools">
        <SearchBox placeholder="搜尋品號或品名" value={term} onChange={search} />
        <Segments
          name="品項分類"
          items={sections}
          value={section}
          choose={(s) => {
            setSection(s);
            search("");
          }}
        />
      </div>
      {!catalog.data ? (
        catalog.isError ? (
          <Problem error={catalog.error} retry={() => void catalog.refetch()} />
        ) : (
          <Loading />
        )
      ) : !rows.length ? (
        <Empty
          title={
            q
              ? "找不到品項"
              : section === "inactive"
                ? "沒有停用品項"
                : "尚未建立" + (section === "additive" ? "添加劑" : "餌料")
          }
        />
      ) : (
        <ul className="material-list">
          {rows.map(({ item: m, at }) => {
            const Icon = icons[m.category];
            return (
              <li key={m.id}>
                <button type="button" onClick={() => open(m)}>
                  <Icon size={22} aria-hidden />
                  <span className="material-name">
                    <strong>{m.code}</strong> <span>{m.name}</span>
                  </span>
                  <span className="material-kind">{categories[m.category]}</span>
                  <span className="material-unit">
                    {m.unit}
                    {m.packKg ? <small>{m.packKg} kg／包</small> : null}
                  </span>
                  <time dateTime={at}>{formatTime(at)}</time>
                  <ChevronRight size={16} aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {current && (
        <MaterialEditor
          item={current}
          saved={(m) => {
            setSection(group(m));
            search("");
          }}
          close={() => open(undefined)}
        />
      )}
    </section>
  );
}
