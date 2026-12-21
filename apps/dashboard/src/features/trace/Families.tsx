import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Segments } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { fmt } from "@/lib/farm";
import { RosterHeading } from "@/components/RosterHeading";
import { SearchBox } from "@/components/FarmControls";
import { Empty } from "@/components/States";
import { useSteps } from "@/components/HistoricalLedger";
import { CycleStartButton } from "@/components/CycleStartButton";
import { ProfileEditor } from "./ProfileEditor";
import "./family-roster.css";

// Reconstructed batches describe the past. They become current only after
// someone confirms what is in the pond, so offer both ways forward.
function ArchivedFamilies() {
  const steps = useSteps();
  const count = new Set(steps.data?.map((s) => s.batch)).size;
  return (
    <Empty
      title="還沒有確認在池的批次"
      detail={count ? "歷史資料已整理出 " + count + " 批，盤點後就會列在這裡。" : undefined}
    >
      <CycleStartButton inventory="開始盤點" />
      <Link className="btn" to="/batches">
        查看歷史批次
      </Link>
    </Empty>
  );
}

export function Families() {
  const { site, board, user } = useApp();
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
    // Sum this site's groups once per holding, even if two sexes share
    // a pond. Tagged individuals and shipments in transit are separate.
    const groups = new Map<string, { ponds: Set<string>; count: number }>();
    for (const p of board.ponds) {
      if (p.site !== site) continue;
      for (const h of p.holdings) {
        if (h.count <= 0) continue;
        const group = groups.get(h.batchId) ?? { ponds: new Set<string>(), count: 0 };
        group.ponds.add(p.code);
        group.count += h.count;
        groups.set(h.batchId, group);
      }
    }
    return board.batches
      .filter((b) => b.id && board.batchSites?.[b.id]?.includes(site))
      .map((b) => ({
        batch: b,
        ponds: [...(groups.get(b.id!)?.ponds ?? [])],
        count: groups.get(b.id!)?.count ?? 0,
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
      <RosterHeading title="家系與批次" className="family-heading">
        <span className="family-count">{matches.length} 批</span>
        <div className="family-tools sticky-edge">
          <Segments
            indicator="capsule"
            name="批次狀態"
            items={[
              { value: "all", label: "全部" },
              { value: "current", label: "在池群體" },
              { value: "transit", label: "待簽收" },
            ]}
            value={filter}
            choose={change}
          />
          <SearchBox
            placeholder="批次、眼標、基因或池號"
            value={term}
            onChange={find}
            onEnter={() => {
              if (matches.length === 1) open(matches[0].batch.id!);
            }}
          />
        </div>
        <div className="family-columns" aria-hidden>
          <span>批次</span>
          <span>家系與代數</span>
          <span>起始階段</span>
          <span>本場池位</span>
          <span>在池群體</span>
        </div>
      </RosterHeading>
      {matches.map(({ batch: b, ponds, incoming, count }) => (
        <button type="button" className="family-row" key={b.id} onClick={() => open(b.id!)}>
          <strong className="family-name">{b.name}</strong>
          <span className="family-line">
            {[b.family, b.generation].filter(Boolean).join(" · ") || "未登記家系"}
            {b.genes && <small>{b.genes}</small>}
          </span>
          <span className="family-stage">
            <span className="sr-only">起始階段 </span>
            {b.stage || "—"}
          </span>
          <span className="family-ponds" title={ponds.join("、")}>
            {incoming && <span>待簽收</span>}
            {ponds.length > 2 ? ponds.length + " 池" : ponds.join("、") || (!incoming && "—")}
          </span>
          <span className="family-total">
            <span className="sr-only">本場在池群體 </span>
            {fmt(count, 0)} 尾
          </span>
          <ChevronRight size={17} aria-hidden />
        </button>
      ))}
      {!matches.length &&
        (rows.length || !user.archive ? (
          <Empty title={term ? "找不到相符批次" : "目前沒有符合的批次"} />
        ) : (
          <ArchivedFamilies />
        ))}
      {focused && (
        <ProfileEditor key={focused.id} batch={focused} close={() => open("")} fromRoster />
      )}
    </section>
  );
}
