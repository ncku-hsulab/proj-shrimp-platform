import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Minus, Plus, Scan, LocateFixed, ChevronDown } from "lucide-react";
import { balance, fmt, statusNames } from "@/lib/farm";
import { Button } from "@ui";
import type { Pond } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState, useWorkspaceRef } from "@/app/state";
import { frame as sceneSize } from "@/features/map/projection";
import { SitePlan } from "@/features/map/SitePlan";
import { extent, labelOffset } from "./locator";
import { useMapPosition } from "./useMapPosition";
import { useMapPan } from "./useMapPan";
import { limitZoom, useMapPinch } from "./useMapPinch";

const narrowView = () =>
  matchMedia("(max-width:600px), (max-width:960px) and (max-height:540px)").matches;

function zoneBounds(node: HTMLElement, area: string) {
  const group = Array.from(node.querySelectorAll<SVGGElement>("[data-pond-code]")).filter(
    (p) => p.dataset.zone === area,
  );
  return group.length ? extent(group.map((p) => p.getBoundingClientRect())) : null;
}

export function MapFrame({
  ponds,
  matchingCodes,
  pick,
  children,
  relief = false,
  history = false,
  request = 0,
}: {
  ponds: Pond[];
  matchingCodes?: ReadonlySet<string>;
  pick: (code: string) => void;
  children: ReactNode;
  relief?: boolean;
  history?: boolean;
  request?: number;
}) {
  const { site, selected: current } = useApp();
  // The live selection gives us the location while a snapshot is loading,
  // but only the displayed dataset may supply a status or a count.
  const marker = ponds.find((p) => p.code === current.code);
  const selected = marker ?? current;
  const frame = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const scope = site + (history ? "-history" : "") + (relief ? "-relief" : "-flat");
  const previousRef = useWorkspaceRef("planSelection-" + scope, selected.code);
  const lastRequest = useRef(0);
  const [zoom, setZoom] = useWorkspaceState("planZoom-" + scope, 1);
  const initialViewRef = useWorkspaceRef("initialArea-" + scope, false);
  const [preview, showPreview] = useState("");
  const hovered = preview ? ponds.find((p) => p.code === preview) : undefined;
  const tagged = hovered ?? marker;
  const [focus, setFocus] = useState(0);
  const centered = useRef(false);
  const targetZoom = useRef(0);
  const [zone, setZone] = useWorkspaceState("planZone-" + scope, "");
  const areas = [...new Set(ponds.map((p) => p.zone))];
  function moveTo(area: string) {
    showPreview("");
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
  useMapPinch(frame, surface, zoom, setZoom, setZone);
  const customZoom = zoom > 1 && !zone;

  useMapPosition(frame, surface, scope, zoom);

  useLayoutEffect(() => {
    const el = frame.current;
    const sheet = surface.current;
    const target = el?.querySelector<SVGGElement>('[aria-pressed="true"][data-pond-code]');
    const previewNode = preview
      ? el?.querySelector<SVGGElement>(`[data-pond-code="${CSS.escape(preview)}"]`)
      : null;
    if (!el || !sheet || !target) return;
    const changed = previousRef.current !== selected.code || lastRequest.current !== request;
    previousRef.current = selected.code;
    lastRequest.current = request;
    // Strict mode can replay this effect before the external workspace state
    // commits its next zoom. Center only against the new sheet dimensions.
    if (targetZoom.current && zoom !== targetZoom.current) return;
    targetZoom.current = 0;
    if (!initialViewRef.current) {
      initialViewRef.current = true;
      if (relief && narrowView()) {
        const zoneBox = zoneBounds(el, selected.zone);
        if (zoneBox) {
          const ratio =
            0.83 *
            Math.min(
              el.clientWidth / (zoneBox.right - zoneBox.left),
              el.clientHeight / (zoneBox.bottom - zoneBox.top),
            );
          if (ratio > 1.05) {
            centered.current = true;
            setZone(selected.zone);
            targetZoom.current = limitZoom(ratio);
            setZoom(targetZoom.current);
            return;
          }
        }
      }
    }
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
      const box = (previewNode && !centered.current ? previewNode : target).getBoundingClientRect();
      const x = box.left + box.width / 2 - bounds.left;
      const y = box.top + box.height / 2 - bounds.top;
      const half = Math.max(35, tag.offsetWidth / 2 + 4);
      const left = Math.max(half, Math.min(bounds.width - half, x));
      if (relief) {
        const occupied = Array.from(
          sheet.querySelectorAll("[data-pond-code], .plan-label text"),
        ).map((node) => node.getBoundingClientRect());
        const area = el.getBoundingClientRect();
        const limits = {
          ...extent([bounds]),
          top: area.top,
          bottom: area.bottom,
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
        tag.style.setProperty("--delta", x - left + "px");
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
          behavior:
            narrowView() || matchMedia("(prefers-reduced-motion: reduce)").matches
              ? "instant"
              : "smooth",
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
    initialViewRef,
    preview,
    tagged?.version,
    setZoom,
    request,
    setZone,
  ]);
  function change(next: number, area = "") {
    setZone(area);
    centered.current = true;
    targetZoom.current = limitZoom(next);
    setZoom(targetZoom.current);
    setFocus((n) => n + 1);
  }
  return (
    <div className="plan-wrap" inert={history && !ponds.length}>
      <div className="plan-controls">
        {children}
        <fieldset className="map-tools floating-tool" aria-label="地圖工具">
          <label className="zone-locator">
            <span>{customZoom ? Math.round(zoom * 100) + "%" : zone || "全場"}</span>
            <ChevronDown size={14} />
            <select
              value={zone}
              aria-label="定位區域"
              onChange={(e) => (e.target.value === "__fit" ? change(1) : moveTo(e.target.value))}
            >
              {customZoom && (
                <option hidden disabled value="">
                  {Math.round(zoom * 100)}%
                </option>
              )}
              <option value={customZoom ? "__fit" : ""}>全場</option>
              {areas.map((area) => (
                <option key={area}>{area}</option>
              ))}
            </select>
          </label>
          <Button
            variant="ghost"
            size="sm"
            className="icon-btn"
            title="定位所選池"
            aria-label="定位所選池"
            onClick={() => change(Math.max(zoom, narrowView() ? 3 : 1.75))}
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
      <div
        className="plan-scroll"
        ref={frame}
        data-zoomed={zoom > 1 || undefined}
        onPointerOver={(e) => {
          if (!relief || e.pointerType !== "mouse" || e.buttons || !(e.target instanceof Element))
            return;
          showPreview(e.target.closest<SVGGElement>("[data-pond-code]")?.dataset.pondCode ?? "");
        }}
        onPointerLeave={() => showPreview("")}
        onPointerDown={() => showPreview("")}
        onFocusCapture={(e) => {
          if (e.target instanceof Element)
            showPreview(e.target.closest<SVGGElement>("[data-pond-code]")?.dataset.pondCode ?? "");
        }}
        onBlurCapture={() => showPreview("")}
      >
        <div
          className="plan-stage"
          style={
            {
              "--plan-ratio": relief ? sceneSize.width / sceneSize.height : 1800 / 1268,
              "--plan-zoom": zoom,
            } as CSSProperties
          }
        >
          <div ref={surface} className="plan-size">
            <SitePlan
              site={site}
              ponds={ponds}
              matchingCodes={matchingCodes}
              selected={selected.code}
              onSelect={pick}
              relief={relief}
            />
            <span
              hidden={!relief || !tagged}
              className="map-beacon floating-tool"
              aria-hidden="true"
              ref={label}
            >
              {tagged && (
                <span key={tagged.code}>
                  <b>{tagged.code}</b>
                  <small>
                    {tagged.cycleId ? fmt(balance(tagged)) + " 尾" : statusNames[tagged.status]}
                  </small>
                </span>
              )}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
