import { HeaderActions, PageTitle } from "@/app/HeaderActions";
import { useSteps } from "@/components/HistoricalLedger";
import { statusNames } from "@/lib/farm";
import { PondCode } from "@/components/PondCode";
import { Selector, ScrollEdge, ScrollStart } from "@ui";
import { useRef, useState, useLayoutEffect } from "react";
import { ChevronRight } from "lucide-react";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { useCompact } from "@/hooks/useCompact";
import { PondPanel, PondCommands, PondSheet } from "@/features/overview/PondPanel";
import { PondPeek } from "@/features/overview/PondPeek";
import { FindTrigger, Lookup } from "@/features/overview/Lookup";
import { RoundsDialog } from "@/features/rounds/RoundsDialog";
import { fmt, balance, writable } from "@/lib/farm";
import "@/features/overview/overview.css";
import "./desk.css";

// A tiny scroll should complete the same transition as a long swipe.
function trackHeading(pane: HTMLDivElement | null) {
  if (!pane) return;
  const update = () => pane.toggleAttribute("data-scrolled", pane.scrollTop > 0);
  update();
  pane.addEventListener("scroll", update, { passive: true });
  return () => pane.removeEventListener("scroll", update);
}

export function PondDesk() {
  const { site, board, selected, select, user, area: workspace } = useApp();
  const history = useSteps();
  const compact = useCompact();
  const [rounds, setRounds] = useState(false);
  const [find, setFind] = useWorkspaceState("pondLookup", false);
  const [fromLabel, consume] = useWorkspaceState("deskFromLabel", false);
  const [preview, setPreview] = useState(fromLabel && compact);
  const [detail, setDetail] = useState(fromLabel && compact);
  function openDetail() {
    setPreview(false);
    setDetail(true);
  }
  const [area, filter] = useWorkspaceState("deskArea/" + site, "");
  const ref = useRef<HTMLDivElement>(null);
  const desk = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!fromLabel) return;
    desk.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
    consume(false);
  }, [fromLabel, consume]);
  const ponds = board.ponds.filter((p) => p.site === site);
  const zones = [...new Set(ponds.map((p) => p.zone))];
  function latestLabel(code: string) {
    const latest = history.data?.find((r) => r.pond === code || r.origin === code);
    if (!latest) return history.isLoading ? "讀取中" : "尚無批次";
    return (
      latest.day.slice(5).replace("-", "/") +
      " · " +
      (latest.origin === code ? "移出" : latest.origin ? "移入" : latest.kind)
    );
  }
  function pick(code: string) {
    select(site, code);
    if (compact) openDetail();
  }
  return (
    <div className="pond-desk">
      <section className="desk-list">
        <header>
          <PageTitle>依池登記</PageTitle>
          {compact && (
            <HeaderActions>
              <FindTrigger compact onClick={() => setFind(true)} />
            </HeaderActions>
          )}
        </header>
        {zones.length > 1 && (
          <Selector
            aria-label="區域"
            value={area}
            onValueChange={(nextChoice) => filter(nextChoice)}
          >
            <option value="">全部區域</option>
            {zones.map((zone) => (
              <option key={zone}>{zone}</option>
            ))}
          </Selector>
        )}
        <div ref={desk} data-scroll-restoration-id={"desk-" + site} className="desk-ponds">
          <ScrollStart />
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
                  <strong>
                    <PondCode code={p.code} />
                  </strong>
                  <small>{p.zone}</small>
                </span>
                <span>
                  {p.status === "active"
                    ? fmt(balance(p)) + " 尾"
                    : p.pendingInventory
                      ? latestLabel(p.code)
                      : statusNames[p.status]}
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
          <ScrollEdge />
        </div>
      </section>
      {compact ? (
        <>
          <PondPeek source={ref} expand={openDetail} />
          <PondSheet preview={preview} source={ref} open={detail} onOpenChange={setDetail} />
        </>
      ) : (
        <section className="desk-inspector">
          <div className="field-detail" key={site + "/" + selected.code} ref={trackHeading}>
            <ScrollStart />
            <PondPanel layout="inspector" />
            <ScrollEdge />
          </div>
          {workspace === "work" && writable(user, site) && (
            <div className="field-commands">
              <PondCommands rounds={() => setRounds(true)} />
            </div>
          )}
        </section>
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
