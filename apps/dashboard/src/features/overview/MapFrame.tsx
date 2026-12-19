import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Minus, Plus, Scan, LocateFixed } from "lucide-react";
import { Button } from "@ui";
import type { Pond } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState, useWorkspaceRef } from "@/app/state";
import { SitePlan } from "@/features/map/SitePlan";
import { pondLayout } from "@/features/map/geometry";

export function MapFrame({
  ponds,
  pick,
  children,
}: {
  ponds: Pond[];
  pick: (code: string) => void;
  children: ReactNode;
}) {
  const { site, selected } = useApp();
  const frame = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useWorkspaceState("planZoom-" + site, 1);
  const positionRef = useWorkspaceRef("planPosition-" + site, { x: 0, y: 0 });
  const [focus, setFocus] = useState(0);
  const centered = useRef(false);
  function center() {
    const el = frame.current;
    const point = pondLayout[site].find((v) => v.code === selected.code);
    if (!el || !point) return;
    const left = (point.x / 1800) * el.scrollWidth - el.clientWidth / 2;
    const top = ((point.y - 80) / 1268) * el.scrollHeight - el.clientHeight / 2;
    el.scrollTo({
      left,
      top,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }
  useLayoutEffect(() => {
    const el = frame.current;
    if (el) {
      el.scrollLeft = positionRef.current.x;
      el.scrollTop = positionRef.current.y;
    }
  }, [positionRef]);
  useLayoutEffect(() => {
    if (centered.current) {
      center();
      centered.current = false;
    }
    // Only explicit focus/zoom changes recenter, a normal click must not move the map.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [zoom, focus]);
  function change(next: number) {
    centered.current = true;
    setZoom(Math.max(1, Math.min(3, next)));
    setFocus((n) => n + 1);
  }
  return (
    <div className="plan-wrap">
      <div
        className="plan-scroll"
        ref={frame}
        onScroll={(e) => {
          positionRef.current = { x: e.currentTarget.scrollLeft, y: e.currentTarget.scrollTop };
        }}
      >
        <div
          className="plan-size"
          style={{
            width: zoom * 100 + "%",
            minWidth: `min(${zoom * 840}px, max(${zoom * 100}%, ${zoom * 685}px))`,
          }}
        >
          <SitePlan site={site} ponds={ponds} selected={selected.code} onSelect={pick} />
        </div>
      </div>
      <div className="plan-footer">
        <fieldset className="map-tools" aria-label="地圖工具">
          <Button
            variant="ghost"
            size="sm"
            className="icon-btn"
            title="定位所選池"
            aria-label="定位所選池"
            onClick={() => change(Math.max(zoom, 1.5))}
          >
            <LocateFixed size={16} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="icon-btn"
            title="縮小"
            aria-label="縮小"
            disabled={zoom <= 1}
            onClick={() => change(zoom - 0.5)}
          >
            <Minus size={16} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="icon-btn"
            title="放大"
            aria-label="放大"
            disabled={zoom >= 3}
            onClick={() => change(zoom + 0.5)}
          >
            <Plus size={16} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="icon-btn"
            title="重設比例"
            aria-label="重設比例"
            onClick={() => change(1)}
          >
            <Scan size={16} />
          </Button>
        </fieldset>
        {children}
      </div>
    </div>
  );
}
