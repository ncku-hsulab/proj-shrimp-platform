import { memo, useCallback, useId, useState, type CSSProperties, type KeyboardEvent } from "react";
import { adjacentPond, pondLayout, type PlanSite, type PondSlot } from "./geometry";
import { Scene } from "./Scene";
import { type Projection, plan as drawing } from "./projection";
import { heightOf, survey, reservoirs } from "./survey";
import "./plan.css";

export interface PondMarker {
  code: string;
  status: "active" | "empty" | "holding" | "disabled" | "pending";
  attention?: boolean;
}
export interface SitePlanProps {
  site: PlanSite;
  pose?: Projection;
  ponds: readonly PondMarker[];
  selected: string;
  matchingCodes?: ReadonlySet<string>;
  onSelect: (code: string) => void;
}
const statusName = {
  active: "養殖中",
  holding: "蓄養中",
  empty: "空池",
  pending: "盤點待核",
  disabled: "停用",
  unknown: "未同步",
};

const Floor = memo(function Floor({ site, pose }: { site: PlanSite; pose: Projection }) {
  const plan = survey[site];
  return (
    <g className="plan-structure" transform={pose.floorTransform} aria-hidden="true">
      {[...plan.wings, ...plan.lanes].map(([x, y, w, h]) => (
        <rect key={x + "-" + y} x={x} y={y} width={w} height={h} />
      ))}
      {plan.utility.map(([x, y, w, h]) => (
        <rect className="plan-utility" key={x + "-" + y} x={x} y={y} width={w} height={h} />
      ))}
      {plan.walls.map(([x, y, u, v], i) => (
        <path key={i} d={`M${x} ${y}L${u} ${v}`} />
      ))}
      {site === "annan" ? (
        <circle cx={542} cy={711} r={31} />
      ) : (
        reservoirs.map(([x, y, w, h]) => (
          <rect
            className="plan-reserve"
            key={x + "-" + y}
            x={x}
            y={y}
            width={w}
            height={h}
            rx={12}
          />
        ))
      )}
    </g>
  );
});

const Names = memo(function Names({ site, pose }: { site: PlanSite; pose: Projection }) {
  const { zones, names } = survey[site];
  const labels =
    site === "annan" ? [...zones, ...names, ["過濾槽", 542, 711] as const] : [...zones, ...names];
  return (
    <g className="plan-label" aria-hidden="true">
      {labels.map(([label, x, y], i) => {
        const pos = pose.project(x, y, 5);
        const vertical = label === "檢疫室" || label === "RW 設備";
        return (
          <text
            key={label}
            className={i >= zones.length ? "aux" : undefined}
            fontSize={
              label === "過濾槽" ? 15 : i >= zones.length ? 21 : label === "檢疫室" ? 19 : 25
            }
            x={pos.x}
            y={pos.y}
            writingMode={vertical ? "vertical-rl" : undefined}
          >
            {label}
          </text>
        );
      })}
    </g>
  );
});

function shape(slot: PondSlot, extra = 0) {
  return {
    x: -slot.width / 2 - extra,
    y: -slot.height / 2 - extra,
    width: slot.width + extra * 2,
    height: slot.height + extra * 2,
    rx: slot.radius + extra,
  };
}

export function SitePlan({
  site,
  ponds,
  selected,
  onSelect,
  matchingCodes,
  pose = drawing,
}: SitePlanProps) {
  const reflection = useId();
  const relief = pose.tilt > 0;
  const moving = relief && pose.tilt < 1;
  // Lay down the linework while the model is still opaque. Fading both
  // layers at the same rate would reveal the canvas colour between them.
  const linework = 1 - Math.min(1, pose.tilt / 0.46);
  const [focused, setFocused] = useState("");
  const [rendered, setRendered] = useState(false);
  const slots = pondLayout[site];
  const markers = new Map(ponds.map((pond) => [pond.code, pond]));
  const tabStop = slots.find((slot) => slot.code === (focused || selected)) ?? slots[0];
  const move = useCallback(
    (event: KeyboardEvent<SVGGElement>, slot: PondSlot) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        if (!event.repeat) onSelect(slot.code);
        return;
      }
      if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
        return;
      event.preventDefault();
      const target = adjacentPond(site, slot, event.key);
      if (target)
        event.currentTarget.ownerSVGElement
          ?.querySelector<SVGGElement>(`[data-pond-code="${target.code}"]`)
          ?.focus();
    },
    [onSelect, site],
  );
  return (
    <div
      className="site-figure"
      data-tilt={pose.tilt >= 0.26 || undefined}
      data-orbit={moving || undefined}
      style={
        moving
          ? ({
              "--model-ink": Math.min(1, pose.tilt / 0.12),
              "--tank-ink": linework,
              "--floor-ink": linework * linework,
              "--labels": Math.min(1, Math.abs(pose.tilt - 0.26) / 0.22),
            } as CSSProperties)
          : undefined
      }
      data-rendered={(relief && rendered) || undefined}
    >
      {relief && <Scene pose={pose} site={site} ponds={ponds} ready={setRendered} />}
      <svg
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- An SVG is a group of interactive shapes.
        role="group"
        className="site-plan"
        data-site={site}
        viewBox={pose.viewBox}
        aria-label={`${site === "annan" ? "安南試驗場" : "花蓮場"}池位圖，方向鍵移動，Enter 或空白鍵選取`}
      >
        {relief && (
          <defs>
            <linearGradient id={reflection} x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#edfffd" />
              <stop offset=".5" stopColor="#9edcda" />
              <stop offset="1" stopColor="#c7e4ee" />
            </linearGradient>
          </defs>
        )}
        <Floor site={site} pose={pose} />
        <Names site={site} pose={pose} />
        {slots.map((slot) => {
          const { x, y, width, height, code, zone } = slot;
          const marker = markers.get(code);
          const status = marker?.status ?? "unknown";
          const active = code === selected;
          const location = pose.project(x, y, heightOf(slot));
          const label = `${code}，${zone}，${statusName[status]}${marker?.attention ? "，待處理" : ""}`;
          const major = height > 110;
          return (
            <g
              key={code}
              // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- SVG has no native button element.
              role="button"
              className="plan-pond"
              aria-pressed={active}
              aria-label={label}
              data-pond-code={code}
              data-match={matchingCodes?.has(code)}
              data-major={major || undefined}
              data-zone={zone}
              data-status={status}
              data-attention={marker?.attention || undefined}
              tabIndex={slot === tabStop ? 0 : -1}
              onFocus={() => setFocused(code)}
              onBlur={(event) => {
                if (!event.currentTarget.ownerSVGElement?.contains(event.relatedTarget))
                  setFocused("");
              }}
              onClick={() => onSelect(code)}
              onKeyDown={(event) => move(event, slot)}
              transform={`translate(${location.x} ${location.y})`}
            >
              <g transform={pose.basis}>
                <rect
                  {...shape(slot, 3)}
                  className="plan-hit"
                  stroke={active && relief ? "url(#" + reflection + ")" : undefined}
                />
                <rect {...shape(slot)} className="plan-tank" />
                {status === "disabled" && (
                  <path
                    d={`M${-width * 0.33} ${-height * 0.33}l${width * 0.66} ${height * 0.66}`}
                    className="plan-slash"
                  />
                )}
                {marker?.attention && (
                  <circle
                    className="plan-flag"
                    cx={width * 0.36}
                    cy={-height * 0.36}
                    r={major ? 11 : 8}
                  />
                )}
              </g>
              <text
                className="plan-code"
                fontSize={major ? 28 : height < 55 ? 18 : code.length > 5 ? 16 : 20}
                textLength={width < 75 && code.length > 4 ? width - 8 : undefined}
                lengthAdjust="spacingAndGlyphs"
              >
                {code}
              </text>
              {pose.tilt >= 0.26 && active && (
                <g className="plan-selected" aria-hidden="true">
                  <circle r={16} />
                  <circle r={5} />
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
