import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Minus, Plus, Scan, LocateFixed, Focus, ChevronDown } from "lucide-react";
import { Button } from "@ui";
import type { Pond } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState, useWorkspaceRef } from "@/app/state";
import { SitePlan } from "@/features/map/SitePlan";
import { extent, labelOffset } from "./locator";
import { useMapPan } from "./useMapPan";

function zoneBounds(node: HTMLElement, area: string) {
  const group = Array.from(node.querySelectorAll<SVGGElement>("[data-pond-code]")).filter(
    (p) => p.dataset.zone === area,
  );
  return group.length ? extent(group.map((p) => p.getBoundingClientRect())) : null;
}

export function MapFrame({
  ponds,
  pick,
  children,
  relief = false,
  history = false,
  request = 0,
}: {
  ponds: Pond[];
  pick: (code: string) => void;
  children: ReactNode;
  relief?: boolean;
  history?: boolean;
  request?: number;
}) {
  const { site, selected } = useApp();
  const frame = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const scope = site + (history ? "-history" : relief ? "-relief" : "-flat");
  const previousRef = useWorkspaceRef("planSelection-" + scope, selected.code);
  const lastRequest = useRef(0);
  const [zoom, setZoom] = useWorkspaceState("planZoom-" + scope, 1);
  const positionRef = useWorkspaceRef("planPosition-" + scope, { x: 0, y: 0 });
  const [focus, setFocus] = useState(0);
  const centered = useRef(false);
  const [zone, setZone] = useWorkspaceState("planZone-" + scope, "");
  const areas = [...new Set(ponds.map((p) => p.zone))];
  function moveTo(area: string) {
    const el = frame.current;
    const box = el && zoneBounds(el, area);
    if (!box || !el) {
      change(1);
      return;
    }
    const size =
      zoom *
      Math.min(el.clientWidth / (box.right - box.left), el.clientHeight / (box.bottom - box.top));
    change(size * 0.82, area);
  }
  useMapPan(frame, zoom > 1);

  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    el.scrollLeft = positionRef.current.x;
    el.scrollTop = positionRef.current.y;
  }, [positionRef]);

  useLayoutEffect(() => {
    const el = frame.current;
    const sheet = surface.current;
    const target = el?.querySelector<SVGGElement>('[aria-pressed="true"][data-pond-code]');
    if (!el || !sheet || !target) return;
    const changed = previousRef.current !== selected.code || lastRequest.current !== request;
    previousRef.current = selected.code;
    lastRequest.current = request;
    if (changed && zoom > 1) {
      const box = target.getBoundingClientRect();
      const viewport = el.getBoundingClientRect();
      const outside =
        box.left < viewport.left ||
        box.right > viewport.right ||
        box.top < viewport.top ||
        box.bottom > viewport.bottom;
      if (outside) centered.current = true;
      if (zone && selected.zone !== zone) setZone("");
    }
    function locate() {
      const tag = label.current;
      if (!tag || !sheet || !target || !el) return;
      const bounds = sheet.getBoundingClientRect();
      const box = target.getBoundingClientRect();
      const x = box.left + box.width / 2 - bounds.left;
      const y = box.top + box.height / 2 - bounds.top;
      const left = Math.max(40, Math.min(bounds.width - 40, x));
      if (relief) {
        const occupied = Array.from(
          sheet.querySelectorAll("[data-pond-code], .plan-label text"),
        ).map((node) => node.getBoundingClientRect());
        const area = el.getBoundingClientRect();
        const limits = {
          ...extent([bounds]),
          top: Math.min(bounds.top, area.top),
          bottom: Math.max(bounds.bottom, area.bottom),
        };
        const offset = labelOffset(
          left + bounds.left,
          y + bounds.top,
          tag.offsetWidth + 5,
          tag.offsetHeight + 4,
          occupied,
          limits,
        );
        tag.style.left = left + "px";
        tag.style.top = y + offset + "px";
        tag.style.setProperty("--leader", Math.max(0, Math.abs(offset) - 6) + "px");
        tag.classList.toggle("below", offset > 0);
      }
      if (centered.current) {
        centered.current = false;
        const group = !changed && zone && zoneBounds(el, zone);
        el.scrollTo({
          left:
            sheet.offsetLeft +
            (group ? (group.left + group.right) / 2 - bounds.left : x) -
            el.clientWidth / 2,
          top:
            sheet.offsetTop +
            (group ? (group.top + group.bottom) / 2 - bounds.top : y) -
            el.clientHeight / 2,
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
        });
      }
    }
    locate();
    const observer = new ResizeObserver(locate);
    observer.observe(sheet);
    return () => observer.disconnect();
  }, [
    site,
    selected.code,
    selected.zone,
    relief,
    zoom,
    zone,
    focus,
    previousRef,
    request,
    setZone,
  ]);
  function change(next: number, area = "") {
    setZone(area);
    centered.current = true;
    setZoom(Math.max(1, Math.min(4, next)));
    setFocus((n) => n + 1);
  }
  return (
    <div className="plan-wrap">
      <label className="zone-locator">
        <Focus size={16} />
        <span>{zone || "全場"}</span>
        <ChevronDown size={14} />
        <select value={zone} aria-label="定位區域" onChange={(e) => moveTo(e.target.value)}>
          <option value="">全場</option>
          {areas.map((area) => (
            <option key={area}>{area}</option>
          ))}
        </select>
      </label>
      <div
        className="plan-scroll"
        ref={frame}
        data-zoomed={zoom > 1 || undefined}
        onScroll={(e) => {
          positionRef.current = { x: e.currentTarget.scrollLeft, y: e.currentTarget.scrollTop };
        }}
      >
        <div
          className="plan-stage"
          style={
            {
              "--plan-ratio": relief ? 2080 / 1292 : 1800 / 1268,
              "--plan-zoom": zoom,
            } as CSSProperties
          }
        >
          <div ref={surface} className="plan-size">
            <SitePlan
              site={site}
              ponds={ponds}
              selected={selected.code}
              onSelect={pick}
              relief={relief}
            />
            <span className="map-beacon" aria-hidden="true" ref={label}>
              {selected.code}
            </span>
          </div>
        </div>
      </div>
      <div className="plan-footer">
        {children}
        <fieldset className="map-tools" aria-label="地圖工具">
          <Button
            variant="ghost"
            size="sm"
            className="icon-btn"
            title="定位所選池"
            aria-label="定位所選池"
            onClick={() =>
              change(Math.max(zoom, matchMedia("(max-width:600px)").matches ? 3 : 1.75))
            }
          >
            <LocateFixed size={18} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="icon-btn"
            title="縮小"
            aria-label="縮小"
            disabled={zoom <= 1}
            onClick={() => change(zoom - 0.5, zoom <= 1.5 ? "" : zone)}
          >
            <Minus size={17} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="icon-btn"
            title="放大"
            aria-label="放大"
            disabled={zoom >= 4}
            onClick={() => change(zoom + 0.5, zone)}
          >
            <Plus size={17} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="icon-btn"
            title="重設比例"
            aria-label="重設比例"
            onClick={() => change(1)}
          >
            <Scan size={17} />
          </Button>
        </fieldset>
      </div>
    </div>
  );
}
