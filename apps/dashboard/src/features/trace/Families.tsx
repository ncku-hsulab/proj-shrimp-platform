import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Segments } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { SearchBox } from "@/components/FarmControls";
import { Empty } from "@/components/States";
import { ProfileEditor } from "./ProfileEditor";
import "./family.css";

export function Families() {
  const { site, board } = useApp();
  const [term, find] = useWorkspaceState("familyTerm/" + site, "");
  const [filter, change] = useWorkspaceState<"all" | "current" | "transit">(
    "familyFilter/" + site,
    "all",
  );
  const [id, open] = useState("");
  const focused = board.batches.find((b) => b.id === id);
  const rows = useMemo(() => {
    const transit = new Set(
      board.shipments.filter((s) => s.target === site && !s.received).map((s) => s.batchId),
    );
    const codes = new Map<string, Set<string>>();
    for (const p of board.ponds) {
      if (p.site !== site) continue;
      for (const h of p.holdings) {
        const set = codes.get(h.batchId) ?? new Set<string>();
        set.add(p.code);
        codes.set(h.batchId, set);
      }
    }
    return board.batches
      .filter((b) => b.id && board.batchSites?.[b.id]?.includes(site))
      .map((b) => ({
        batch: b,
        ponds: [...(codes.get(b.id!) ?? [])],
        incoming: transit.has(b.id!),
      }))
      .sort(
        (a, b) =>
          Number(b.incoming) - Number(a.incoming) ||
          b.ponds.length - a.ponds.length ||
          a.batch.name.localeCompare(b.batch.name, "zh-TW", { numeric: true }),
      );
  }, [site, board]);
  const matches = rows.filter(({ batch: b, ponds, incoming }) => {
    if (filter === "transit" && !incoming) return false;
    if (filter === "current" && !ponds.length) return false;
    return [b.name, b.family, b.generation, b.genes, b.father, b.mother, b.raw, ...ponds]
      .join(" ")
      .toLowerCase()
      .includes(term.trim().toLowerCase());
  });
  return (
    <section className="families">
      <header className="page-head">
        <h1>家系與批次</h1>
        <span className="fine">{matches.length} 批</span>
      </header>
      <div className="family-tools">
        <SearchBox
          placeholder="批次、眼標、基因或池號"
          value={term}
          onChange={find}
          onEnter={() => {
            if (matches.length === 1) open(matches[0].batch.id!);
          }}
        />
        <Segments
          name="批次狀態"
          items={[
            { value: "all", label: "全部" },
            { value: "current", label: "在池群體" },
            { value: "transit", label: "待簽收" },
          ]}
          value={filter}
          choose={change}
        />
      </div>
      {matches.map(({ batch: b, ponds, incoming }) => (
        <button type="button" className="family-row" key={b.id} onClick={() => open(b.id!)}>
          <span>
            <strong>{b.name}</strong>
            <small>
              {[b.family, b.generation, b.genes].filter(Boolean).join(" · ") || "未登記家系"}
            </small>
          </span>
          <span>
            {incoming ? "待簽收" : ponds.length > 2 ? ponds.length + " 池" : ponds.join("、")}
          </span>
          <ChevronRight size={17} aria-hidden />
        </button>
      ))}
      {!matches.length && <Empty title={term ? "找不到相符批次" : "目前沒有符合的批次"} />}
      {focused && (
        <ProfileEditor key={focused.id} batch={focused} close={() => open("")} fromRoster />
      )}
    </section>
  );
}
