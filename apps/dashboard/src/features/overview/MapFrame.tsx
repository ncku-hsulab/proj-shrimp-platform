import { useMemo } from "react";
import { pendingInventory, statusLabel } from "@/features/overview/inventory";
import type { CSSProperties, ReactNode } from "react";
import { Minus, Plus, Scan, LocateFixed } from "lucide-react";
import { balance, fmt } from "@/lib/farm";
import { Selector, Button } from "@ui";
import type { Pond } from "@/api/types";
import { useApp } from "@/app/context";
import { useProjection } from "@/features/map/useProjection";
import { SitePlan } from "@/features/map/SitePlan";
import { useMapPosition } from "./useMapPosition";

import { useMapControls, useMapTarget, narrowView, type MapControls } from "./useMapControls";

type FrameProps = {
  ponds: Pond[];
  matchingCodes?: ReadonlySet<string>;
  pick: (code: string) => void;
  children: ReactNode;
  relief?: boolean;
  history?: boolean;
  request?: number;
};

export function MapFrame({ children, history = false, ...props }: FrameProps) {
  const { site } = useApp();
  const scope = site;
  const controls = useMapControls(scope);
  const { zoom, zone, moveTo, change } = controls;
  const { ponds } = props;
  const areas = [...new Set(ponds.map((p) => p.zone))];
  const customZoom = zoom > 1 && !zone;
  return (
    <div className="plan-wrap" inert={history && !ponds.length}>
      <div className="plan-controls">
        {children}
        <fieldset className="map-tools floating-tool" aria-label="地圖工具">
          <Selector
            className="zone-locator"
            value={zone}
            aria-label="定位區域"
            onValueChange={(nextChoice) =>
              nextChoice === "__fit" ? change(1) : moveTo(nextChoice)
            }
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
          </Selector>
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

      <MapViewport history={history} {...props} controls={controls} scope={scope} />
    </div>
  );
}

// Only the camera, drawing, and hit targets change during a turn. Pickers
// and gesture listeners above stay mounted without rendering on every frame.
function MapViewport({
  controls,
  scope,
  ponds,
  pick,
  matchingCodes,
  history,
  relief = false,
  request = 0,
}: Omit<FrameProps, "children"> & { controls: MapControls; scope: string }) {
  const { site, selected: current, user } = useApp();
  // The live selection gives us the location while a snapshot is loading,
  // but only the displayed dataset may supply a status or a count.
  const markers = useMemo(
    () =>
      user.archive
        ? ponds.map((p) =>
            (history ? pendingInventory(user.archive, p) : p.pendingInventory)
              ? { code: p.code, status: "pending" as const, attention: p.attention }
              : p,
          )
        : ponds,
    [ponds, user.archive, history],
  );
  const marker = ponds.find((p) => p.code === current.code);
  const selected = marker ?? current;
  const pose = useProjection(relief);
  const atRest = pose.tilt === (relief ? 1 : 0);

  const { frame, label, surface, zoom } = controls;
  useMapPosition(frame, surface, scope, zoom, pose);
  useMapTarget(controls, scope, selected, relief, atRest, request, marker?.version);
  return (
    <div className="plan-scroll" ref={frame} data-zoomed={zoom > 1 || undefined}>
      <div
        className="plan-stage"
        style={
          {
            "--plan-ratio": pose.width / pose.height,
            "--plan-zoom": zoom,
          } as CSSProperties
        }
      >
        <div ref={surface} className="plan-size">
          <SitePlan
            site={site}
            ponds={markers}
            matchingCodes={matchingCodes}
            selected={selected.code}
            onSelect={pick}
            pose={pose}
          />
          <span
            hidden={!marker || pose.tilt === 0}
            className="map-beacon floating-tool"
            aria-hidden="true"
            ref={label}
          >
            {marker && (
              <span key={marker.code}>
                <b>{marker.code}</b>
                <small>
                  {marker.cycleId
                    ? fmt(balance(marker)) + " 尾"
                    : statusLabel(history ? user.archive : marker.pendingInventory, marker.status)}
                </small>
              </span>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}
