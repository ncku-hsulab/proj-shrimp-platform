import { useNavigate } from "@tanstack/react-router";
import { useState, useRef } from "react";
import { ChevronDown, ChartNoAxesCombined, House, ListChecks, Settings2 } from "lucide-react";
import { Selector, Segments } from "@ui";
import { useApp } from "./context";
import { changeView } from "./routing/changeView";
import { sites } from "@/lib/farm";
import type { Site } from "@/api/client";

export function SiteSwitcher({ settings }: { settings?: () => void }) {
  const { board, site, select, area } = useApp();
  const navigate = useNavigate();
  // Let the picker exit against its original anchor before changing rail geometry.
  const pending = useRef<(() => void) | null>(null);
  function afterClose() {
    const action = pending.current;
    pending.current = null;
    action?.();
  }
  const [cursor, setCursor] = useState<"pointer" | "keyboard" | null>(null);
  const available = (Object.keys(sites) as Site[])
    .filter((code) => board.ponds.some((p) => p.site === code))
    .sort((a, b) => Number(b === site) - Number(a === site));
  return (
    // Focus events from the portaled list still reach this React parent.
    // Returning from a dismissed menu shouldn't summon a second popup.
    <div
      className="site-anchor"
      data-quiet={cursor ? true : undefined}
      onFocus={(event) => {
        if (!event.currentTarget.contains(event.target))
          setCursor(event.target.matches(":focus-visible") ? "keyboard" : "pointer");
      }}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.target)) setCursor(null);
      }}
      onPointerMove={(event) => {
        const trigger = event.currentTarget.contains(event.target as Node);
        if (trigger && cursor) setCursor(null);
        if (!trigger && cursor !== "pointer") setCursor("pointer");
      }}
      onKeyDownCapture={(event) => {
        if (!event.currentTarget.contains(event.target as Node)) setCursor("keyboard");
      }}
    >
      <Selector
        className="site-switch"
        onClosed={afterClose}
        aria-label="切換場域"
        menuHeader={(close) => (
          <div className="site-areas">
            <Segments
              name="切換工作區"
              indicator="capsule"
              value={area === "browse" ? "browse" : "work"}
              items={[
                {
                  value: "work",
                  label: (
                    <>
                      <ListChecks size={15} />
                      作業
                    </>
                  ),
                },
                {
                  value: "browse",
                  label: (
                    <>
                      <ChartNoAxesCombined size={15} />
                      分析
                    </>
                  ),
                },
              ]}
              choose={(next) => {
                pending.current = () =>
                  void navigate({ to: next === "browse" ? "/dashboard" : "/work" });
                close();
              }}
            />
            {settings && (
              <div className="site-links">
                <button
                  type="button"
                  onClick={() => {
                    pending.current = () => void navigate({ to: "/" });
                    close();
                  }}
                >
                  <House size={17} aria-hidden />
                  回首頁
                </button>
                <button
                  type="button"
                  className="account"
                  onClick={() => {
                    pending.current = settings;
                    close();
                  }}
                >
                  <Settings2 size={17} aria-hidden />
                  設定
                </button>
              </div>
            )}
          </div>
        )}
        value={site}
        onValueChange={(value) => {
          const next = available.find((code) => code === value);
          if (!next || next === site) return;
          pending.current = () =>
            changeView("site", () => {
              select(next);
              window.scrollTo({ top: 0, behavior: "instant" });
            });
        }}
        renderOption={(value) => {
          const name = sites[value as Site];
          return (
            <span className="site-choice" data-pointing={cursor === "pointer" || undefined}>
              <b className="site-emblem" aria-hidden data-site={value}>
                {name[0]}
              </b>
              {name}
            </span>
          );
        }}
        triggerContent={
          <>
            <span aria-hidden="true" className="site-badge">
              {sites[site][0]}
            </span>
            <span className="site-name">
              <span className="site-caption">{sites[site]}</span>
            </span>
            <ChevronDown aria-hidden size={15} />
          </>
        }
      >
        {available.map((code) => (
          <option key={code} value={code}>
            {sites[code]}
          </option>
        ))}
      </Selector>
    </div>
  );
}
