import { useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { useCompact } from "@/hooks/useCompact";
import { PondPanel, PondSheet } from "@/features/overview/PondPanel";
import { PondPeek } from "@/features/overview/PondPeek";
import { FindTrigger, Lookup } from "@/features/overview/Lookup";
import { RoundsDialog } from "@/features/rounds/RoundsDialog";
import { fmt, balance, statusNames } from "@/lib/farm";
import "@/features/overview/overview.css";
import "./desk.css";

export function PondDesk() {
  const { site, board, selected, select } = useApp();
  const compact = useCompact();
  const [rounds, setRounds] = useState(false);
  const [find, setFind] = useWorkspaceState("pondLookup", false);
  const [detail, setDetail] = useState(false);
  const [area, filter] = useWorkspaceState("deskArea/" + site, "");
  const ref = useRef<HTMLDivElement>(null);
  const ponds = board.ponds.filter((p) => p.site === site);
  const zones = [...new Set(ponds.map((p) => p.zone))];
  function pick(code: string) {
    select(site, code);
    if (compact) setDetail(true);
  }
  return (
    <div className="pond-desk">
      <section className="desk-list">
        <header>
          <h1>依池登記</h1>
          {compact && <FindTrigger compact onClick={() => setFind(true)} />}
        </header>
        {zones.length > 1 && (
          <select aria-label="區域" value={area} onChange={(e) => filter(e.target.value)}>
            <option value="">全部區域</option>
            {zones.map((zone) => (
              <option key={zone}>{zone}</option>
            ))}
          </select>
        )}
        <div data-scroll-restoration-id={"desk-" + site} className="desk-ponds">
          {ponds
            .filter((p) => !area || area === p.zone)
            .map((p) => (
              <button
                type="button"
                key={p.code}
                aria-pressed={p.code === selected.code}
                onClick={() => pick(p.code)}
              >
                <span>
                  <strong>{p.code}</strong>
                  <small>{p.zone}</small>
                </span>
                <span>
                  {p.status === "active" ? fmt(balance(p)) + " 尾" : statusNames[p.status]}
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
        </div>
      </section>
      {compact ? (
        <>
          <PondPeek source={ref} expand={() => setDetail(true)} />
          <PondSheet source={ref} open={detail} onOpenChange={setDetail} />
        </>
      ) : (
        <div className="field-detail" key={selected.code}>
          <PondPanel layout="inspector" rounds={() => setRounds(true)} />
        </div>
      )}
      <Lookup
        open={find}
        close={() => setFind(false)}
        choose={(p) => {
          setFind(false);
          if (area && p.zone !== area) filter("");
          select(site, p.code);
        }}
      />
      {rounds && <RoundsDialog close={() => setRounds(false)} />}
    </div>
  );
}
