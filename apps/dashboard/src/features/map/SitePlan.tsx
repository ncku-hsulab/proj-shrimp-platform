import { memo, useCallback, useId, useState, type KeyboardEvent } from "react";
import { adjacentPond, planViewBox, pondLayout, type PlanSite, type PondSlot } from "./geometry";
import { Deck, projection, reliefBox, Tank, upright } from "./Relief";
import "./plan.css";

export interface PondMarker {
  code: string;
  status: "active" | "empty" | "holding" | "disabled";
  attention?: boolean;
}

export interface SitePlanProps {
  site: PlanSite;
  relief?: boolean;
  ponds: readonly PondMarker[];
  selected: string;
  onSelect: (code: string) => void;
}

const statusName = {
  active: "養殖中",
  empty: "空池",
  holding: "蓄養中",
  disabled: "停用",
  unknown: "未同步",
};

const Drawing = memo(function Drawing({
  site,
  id,
  relief,
}: {
  site: PlanSite;
  id: string;
  relief: boolean;
}) {
  return (
    <g aria-hidden="true" pointerEvents="none">
      <defs>
        <pattern id={`${id}-grid`} width="29" height="29" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.15" fill="#c5ccc9" />
        </pattern>
        <pattern id={`${id}-hatch`} width="12" height="12" patternUnits="userSpaceOnUse">
          <path
            d="M-3 3L3 -3 M0 12L12 0 M9 15L15 9"
            stroke="#839297"
            strokeWidth="1.5"
            opacity=".42"
          />
        </pattern>
        <linearGradient id={`${id}-sheen`} x1="0%" x2="20%" y2="100%">
          <stop stopColor="white" stopOpacity=".48" />
          <stop offset=".7" stopColor="white" stopOpacity=".05" />
          <stop offset="1" stopColor="#345969" stopOpacity=".07" />
        </linearGradient>
        <g
          id={`${id}-waves`}
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="2"
        >
          <path d="M-55 38Q-28 27 0 38T55 38 M-46 48Q-23 38 0 48T46 48 M-32 57Q-16 50 0 57T32 57" />
          <path d="M-57 -32 A65 65 0 0 1 -5 -65" stroke="white" strokeWidth="3" />
        </g>
      </defs>
      {relief ? (
        <Deck id={id} />
      ) : (
        <rect x="0" y="80" width="1800" height="1268" fill={`url(#${id}-grid)`} />
      )}
      {site === "annan" ? <Annan /> : <Hualien />}
    </g>
  );
});

/** Door openings and room walls are reference landmarks, not selectable stock. */
function Annan() {
  return (
    <>
      <path className="plan-room" d="M33 108H1764V669H33Z M33 872H1768V1086H1697V1317H33Z" />
      <path
        className="plan-service"
        d="M410 367H607V669H410Z M1463 553H1764V669H1463Z M33 872H183V1317H33Z M183 981H300V1252H183Z M1234 872H1544V1317H1234Z M1544 872H1768V1086H1544Z"
      />
      <path
        className="plan-wall"
        d="M176 669H33V108H410 M470 108H1764V669H1571 M264 669H738 M855 669H885 M995 669H1088 M1198 669H1321 M1431 669H1483 M209 872H33V1317H1697V1252 M271 872H1433 M1544 872H1768V1086H1761 M1707 1086H1697V1211"
      />
      <path
        className="plan-wall"
        d="M410 138V640 M410 367H867V669 M607 367V640 M1006 108V669 M1287 108V669 M1463 669V553H1764 M183 872V1252H269 M183 981H300V1205 M300 872V932 M1234 872V1317 M1544 872V1317 M1544 1086H1707"
      />
      <g className="plan-door">
        {[738, 885, 1088, 1321].map((x) => (
          <path
            key={x}
            transform={`translate(${x} 669)`}
            d="M0 0V-55A55 55 0 0 1 55 0 A55 55 0 0 1 110 -55V0"
          />
        ))}
        <path d="M470 108V168A60 60 0 0 1 410 108 M176 669V625A44 44 0 0 1 220 669 A44 44 0 0 1 264 625V669 M1483 669V625A44 44 0 0 1 1527 669 A44 44 0 0 1 1571 625V669 M209 872V934A62 62 0 0 0 271 872 M1433 872V927A55 55 0 0 0 1488 872 A55 55 0 0 0 1543 927V872 M300 932H251A49 49 0 0 0 300 981 M300 1205H253A47 47 0 0 0 300 1252 M1707 1086V1032A54 54 0 0 1 1761 1086 M1697 1211H1738A41 41 0 0 1 1697 1252" />
      </g>
      <g className="plan-label">
        <text x="221" y="597">
          育成後期區
        </text>
        <text x="713" y="236">
          預苗區
        </text>
        <text x="738" y="511">
          產卵室
        </text>
        <text x="1146" y="347">
          肥
        </text>
        <text x="1146" y="386">
          育
        </text>
        <text x="1146" y="425">
          區
        </text>
        <text x="1525" y="310">
          催熟區
        </text>
        <text x="542" y="781">
          半肥育區
        </text>
        <text x="1194" y="765">
          育成前期區
        </text>
        <text x="1652" y="1177">
          檢
        </text>
        <text x="1652" y="1208">
          疫
        </text>
        <text x="1652" y="1239">
          室
        </text>
      </g>
      <g className="plan-label plan-auxiliary">
        <text x="508" y="489">
          UF 過濾系統
        </text>
        <text x="508" y="525">
          設備室
        </text>
        <text x="1615" y="602">
          小廚房
        </text>
        <text x="108" y="1095">
          機房
        </text>
        <text x="242" y="1098">
          RW
        </text>
        <text x="242" y="1132">
          設備
        </text>
        <text x="1388" y="1095">
          藻類室
        </text>
        <text x="1655" y="977">
          飼料暫存室
        </text>
        <circle className="plan-filter" cx="542" cy="711" r="32" />
        <text x="542" y="711" fontSize="17" letterSpacing="0">
          過濾槽
        </text>
      </g>
    </>
  );
}

function Hualien() {
  return (
    <>
      <path
        className="plan-room"
        d="M95 158H675V950H95Z M58 1120H912V1318H58Z M1378 245H1770V460H1378Z"
      />
      <path className="plan-service plan-wall" d="M1050 246H1335V458H1050Z" />
      <path
        className="plan-wall"
        d="M432 158H95V950H432 M515 158H675V950H515 M432 1120H58V1318H912V1120H515 M1532 460H1378V245H1770V460H1616 M739 140H995"
      />
      <path className="plan-lane" d="M800 213H930V571H1770V653H930V1060H33V983H800Z" />
      <path
        className="plan-lane-mark"
        d="M865 248V529 M865 665V1022H523 M450 1022H62 M980 612H1310 M1435 612H1730"
      />
      <g className="plan-label">
        <text x="385" y="121">
          十二池區
        </text>
        <text x="485" y="1090">
          六池區
        </text>
        <text x="1574" y="202">
          二池區
        </text>
        <text x="1380" y="716">
          蓄水池
        </text>
      </g>
      <g className="plan-label plan-auxiliary">
        <text x="867" y="177">
          大門
        </text>
        <text x="1192" y="352">
          辦公室
        </text>
        <text x="865" y="612">
          通道
        </text>
        <text x="1374" y="612">
          通道
        </text>
        <text x="485" y="1022">
          通道
        </text>
        <path className="plan-compass" d="M1608 135L1708 150L1608 165L1635 150Z M1635 150H1708" />
        <text x="1740" y="150">
          N
        </text>
      </g>
      {[893, 1187].flatMap((y) =>
        [1215, 1545].map((x) => (
          <g key={`${x}:${y}`} transform={`translate(${x} ${y})`}>
            <rect className="plan-reservoir" x="-152" y="-121" width="304" height="242" rx="31" />
            <rect className="plan-reservoir" x="-142" y="-111" width="284" height="222" rx="22" />
            <path
              className="plan-ripples"
              d="M-120 -17Q-60 -40 0 -17T120 -17 M-120 0Q-60 -23 0 0T120 0 M-120 17Q-60 -6 0 17T120 17"
            />
          </g>
        )),
      )}
    </>
  );
}

const Pond = memo(function Pond({
  slot,
  relief,
  status,
  attention,
  selected,
  tabStop,
  id,
  onSelect,
  onFocus,
  onKeyDown,
}: {
  slot: PondSlot;
  relief: boolean;
  status: keyof typeof statusName;
  attention: boolean;
  selected: boolean;
  tabStop: boolean;
  id: string;
  onSelect: (code: string) => void;
  onFocus: (code: string) => void;
  onKeyDown: (event: KeyboardEvent<SVGGElement>, slot: PondSlot) => void;
}) {
  const { x, y, width, height, radius, code, zone } = slot;
  const label = `${code}，${zone}，${statusName[status]}${attention ? "，待處理" : ""}`;
  const wet = status === "active" || status === "holding";
  const wide = width > height;
  const shape = (margin: number) => ({
    x: -width / 2 - margin,
    y: -height / 2 - margin,
    width: width + margin * 2,
    height: height + margin * 2,
    rx: radius + margin,
  });
  const fontSize = height > 110 ? 31 : height < 55 ? 18 : code.length > 5 ? 17 : 20;
  return (
    <g
      className="plan-pond"
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- SVG has no native button element.
      role="button"
      aria-label={label}
      aria-pressed={selected}
      data-pond-code={code}
      data-zone={zone}
      data-status={status}
      data-attention={attention || undefined}
      tabIndex={tabStop ? 0 : -1}
      transform={`translate(${x} ${y})`}
      onFocus={() => onFocus(code)}
      onBlur={(event) => {
        if (!event.currentTarget.ownerSVGElement?.contains(event.relatedTarget)) onFocus("");
      }}
      onClick={() => onSelect(code)}
      onKeyDown={(event) => onKeyDown(event, slot)}
    >
      <title>{label}</title>
      {relief ? (
        <Tank slot={slot} wet={wet} water={status === "active" && !attention} id={id} />
      ) : (
        <rect {...shape(0)} className="plan-surface" />
      )}
      <rect {...shape(relief ? 3 : 4)} className="plan-indicator" />
      {wet && !relief && (
        <rect {...shape(-2)} className="plan-reflection" fill={`url(#${id}-sheen)`} />
      )}
      {wet &&
        !relief &&
        height > 100 &&
        (wide ? (
          <path
            className="plan-ripples"
            d="M-362 -44Q-300 -65 -223 -44T-81 -44T65 -44T211 -44T362 -44 M-362 41Q-300 20 -223 41T-81 41T65 41T211 41T362 41 M-362 54Q-300 33 -223 54T-81 54T65 54T211 54T362 54"
          />
        ) : (
          <use href={`#${id}-waves`} opacity=".55" transform={`scale(${radius / 78})`} />
        ))}
      {(status === "disabled" || status === "unknown") && (
        <rect {...shape(-2)} fill={`url(#${id}-hatch)`} />
      )}
      <text
        className="plan-code"
        transform={relief ? upright : undefined}
        fontSize={relief && height > 110 ? 33 : fontSize}
        y="0.35em"
        textLength={width < 75 && code.length > 4 ? width - 12 : undefined}
        lengthAdjust="spacingAndGlyphs"
      >
        {code}
      </text>
      {attention && (
        <circle
          className="plan-flag"
          cx={wide ? width / 2 - 8 : radius * 0.69}
          cy={wide ? -height / 2 + 8 : -radius * 0.69}
          r={height > 110 ? 9 : 6}
        />
      )}
    </g>
  );
});

export function SitePlan({ site, ponds, selected, onSelect, relief = false }: SitePlanProps) {
  const id = useId();
  const [focused, setFocused] = useState("");
  const slots = pondLayout[site];
  const point = slots.find((p) => p.code === selected);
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
    <svg
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- A fieldset cannot contain SVG paths.
      role="group"
      className="site-plan"
      data-site={site}
      viewBox={relief ? reliefBox : planViewBox}
      data-relief={relief || undefined}
      aria-label={`${site === "annan" ? "安南試驗場" : "花蓮場"}池位圖，方向鍵移動，Enter 或空白鍵選取`}
    >
      <g transform={relief ? projection : undefined}>
        <Drawing site={site} id={id} relief={relief} />
        {slots.map((slot) => (
          <Pond
            key={slot.code}
            slot={slot}
            relief={relief}
            status={markers.get(slot.code)?.status ?? "unknown"}
            attention={markers.get(slot.code)?.attention ?? false}
            selected={slot.code === selected}
            tabStop={tabStop === slot}
            id={id}
            onSelect={onSelect}
            onFocus={setFocused}
            onKeyDown={move}
          />
        ))}
        {relief && point && (
          <g
            className="selected-beacon"
            aria-hidden="true"
            pointerEvents="none"
            transform={"translate(" + point.x + " " + point.y + ") " + upright}
          >
            <circle r={point.height > 100 ? 27 : 18} fill="#a31f34" stroke="#fff" strokeWidth={4} />
            <circle r={7} fill="#fff" />
          </g>
        )}
      </g>
    </svg>
  );
}
