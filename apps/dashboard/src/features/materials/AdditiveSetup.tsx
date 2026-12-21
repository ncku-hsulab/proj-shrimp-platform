import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Button } from "@ui";
import { useApp } from "@/app/context";
import type { Material, SourceRecord } from "@/api/types";
import type { Site } from "@/api/client";
import { blankMaterial, sameCode } from "./catalog";
import { FirstMaterials } from "./FirstMaterials";
import { MaterialMark } from "./MaterialMark";
import "./material-shelf.css";

// Nursery sheets put feed and additives in the same columns. A ppm entry
// is a lead for catalog review, never a stock unit or a dose to reuse.
export function sourceNames(rows: SourceRecord[], known: Material[]) {
  const names = new Set<string>();
  for (const row of rows) {
    for (const [key, value] of Object.entries(row.fields)) {
      const name = value.trim();
      if (
        !key.endsWith(" 餌料") ||
        !/ppm/i.test(row.fields[key.replace("餌料", "數量（原表）")] ?? "")
      )
        continue;
      if (
        !name ||
        name.length > 80 ||
        known.some((m) => sameCode(m.code, name) || sameCode(m.name, name))
      )
        continue;
      names.add(name);
    }
  }
  return [...names].slice(0, 4);
}

export function useSourceNames(site: Site, pond: string | undefined, known: Material[]) {
  const { api, user } = useApp();
  const filter = { pond, kind: "蝦苗餵食" };
  const { data } = useQuery({
    queryKey: ["archive", site, filter],
    queryFn: ({ signal }) => api.archive(site, filter, signal),
    enabled: !!user.archive && site === "annan" && pond?.startsWith("LR") === true,
    staleTime: 60000,
  });
  return pond && site === "annan" && pond.startsWith("LR") && user.archive
    ? sourceNames(data?.items ?? [], known)
    : [];
}

export function suggestedItem(site: Site, name: string, index: number): Material {
  return {
    ...blankMaterial(site, "additive"),
    name,
    code: name,
    visual: { shape: "jar", tone: index, label: name.slice(0, 2) },
  };
}

export function AdditiveSetup({
  site,
  pond,
  names,
  create,
}: {
  site: Site;
  pond: string;
  names: string[];
  create: (m: Material) => void;
}) {
  return (
    <section className="additive-setup">
      <h3>加了什麼？</h3>
      {names.length > 0 ? (
        <>
          <p className="fine">從 {pond} 餵食原表選取名稱，核對品項與單位後建檔。</p>
          <div className="material-shelf">
            {names.map((name, index) => {
              const item = suggestedItem(site, name, index);
              return (
                <button
                  className="material-key"
                  type="button"
                  key={name}
                  onClick={() => create(item)}
                >
                  <MaterialMark item={item} size={44} />
                  <span>{name}</span>
                </button>
              );
            })}
          </div>
          <Button size="sm" variant="ghost" onClick={() => create(blankMaterial(site, "additive"))}>
            <Plus size={16} />
            新增其他品項
          </Button>
        </>
      ) : (
        <FirstMaterials
          kind="additive"
          start={(category) => create(blankMaterial(site, category))}
        />
      )}
    </section>
  );
}
