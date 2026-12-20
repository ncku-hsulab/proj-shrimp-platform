import { useId } from "react";

// Drawn in a common oblique projection. Scene labels are supplied by the link.
function Basin({ x, y, r, depth }: { x: number; y: number; r: number; depth: number }) {
  const h = r * 0.42;
  const water = r * 0.88;
  return (
    <g transform={"translate(" + x + " " + y + ")"}>
      <path d={`M-${r} 0v${depth}a${r} ${h} 0 0 0 ${2 * r} 0V0`} fill="var(--wall)" />
      <path
        d={`M${r * 0.18} ${h}v${depth}A${r} ${h} 0 0 0 ${r} ${depth}V0`}
        stroke="none"
        fill="currentColor"
        opacity=".09"
      />
      <ellipse rx={r} ry={h} fill="var(--lip)" />
      <ellipse rx={water} ry={water * 0.42} fill="var(--sea)" />
      <path
        className="surface-line"
        d={`M-${r * 0.66} ${h * 0.1}q${r * 0.08} 0 ${r * 0.17} ${h * 0.13}t${r * 0.35} .1m-${r * 0.23} ${h * 0.14}q${r * 0.1} ${h * 0.18} ${r * 0.23} ${h * 0.14}m${r * 0.25} -${h * 0.7}h${r * 0.18}`}
      />
      <path
        d={`M${r * 0.43} 0v-${r * 0.36}q0 -5 6 -7l${r * 0.26} -${r * 0.11}`}
        strokeWidth="4.6"
      />
      <path
        d={`M${r * 0.43} 0v-${r * 0.36}q0 -5 6 -7l${r * 0.26} -${r * 0.11}`}
        stroke="var(--lip)"
        strokeWidth="2.6"
      />
      <ellipse cx={r * 0.43} cy="1" rx="5" ry="2" stroke="var(--lip)" opacity=".85" />
    </g>
  );
}
function Hualien() {
  return (
    <>
      <path d="m28 143 124-52 151 62-123 52Z" fill="var(--shade)" stroke="none" />
      <g stroke="currentColor" fill="none">
        <Basin x={168} y={62} r={49} depth={36} />
        <Basin x={96} y={96} r={52} depth={37} />
        <Basin x={243} y={100} r={48} depth={37} />
        <Basin x={176} y={133} r={53} depth={37} />
        <path d="m38 115v26q0 5 5 7l110 46q5 2 10 0l9-4M43 148l10-4" strokeWidth="6" />
        <path
          d="m38 115v26q0 5 5 7l110 46q5 2 10 0l9-4M43 148l10-4"
          stroke="var(--lip)"
          strokeWidth="4"
        />
      </g>
    </>
  );
}
function Raceway({ x, y }: { x: number; y: number }) {
  return (
    <g transform={"translate(" + x + " " + y + ")"}>
      <path d="m0 0 55 22 131-54v27L55 50 0 28Z" fill="var(--wall)" />
      <path d="m55 22 131-54v27L55 50Z" fill="currentColor" opacity=".08" stroke="none" />
      <path d="m55 22v28" />
      <path d="m0 0 131-54 55 22L55 22Z" fill="var(--lip)" />
      <path d="m10 0 121-50 45 18L55 18Z" fill="var(--sea)" />
      <path
        d="m10 0 121-50 45 18-8 3-37-15L18 3Z"
        fill="currentColor"
        stroke="none"
        opacity=".14"
      />
      <path className="surface-line" d="m40 3q6 3 13 0t16 0m-18 4h8m48-29q5 3 10 0t13 0" />
      <path d="M143 -36v-10q0-3 4-5l14-6q5-2 5 4v12" strokeWidth="5" />
      <path d="M143 -36v-10q0-3 4-5l14-6q5-2 5 4v12" strokeWidth="3" stroke="var(--lip)" />
    </g>
  );
}
function Annan() {
  return (
    <>
      <path d="m25 144 139-57 145 59-139 59Z" fill="var(--shade)" stroke="none" />
      <Basin x={143} y={46} r={37} depth={26} />
      <Basin x={86} y={71} r={38} depth={26} />
      <Raceway x={38} y={108} />
      <Raceway x={109} y={140} />
      <path
        d="m188 164 3-20q1-6 7-8l4-2q6-3 8 2m-8 22 3-20q1-6 7-8l4-2q6-3 8 2m-34 24 13-6m-12-1 13-6m-15 23 14-6"
        strokeWidth="2.6"
      />
    </>
  );
}
function Diagram() {
  return (
    <>
      <path stroke="var(--subtle)" d="M41 118 165 65l121 50-120 53Z" strokeDasharray="3 5" />
      {[
        [169, 77],
        [249, 111],
        [89, 111],
        [169, 144],
      ].map(([x, y], idx) => (
        <g
          key={idx}
          className={idx === 3 ? "scene-check" : undefined}
          transform={"translate(" + x + " " + y + ")"}
        >
          <path d="m-35 0 35-15L35 0v11L0 26l-35-15Z" fill="var(--wall)" />
          <path d="M0 15v11" />
          <path d="m-35 0 35-15L35 0 0 15Z" fill={idx === 3 ? "var(--sea)" : "var(--lip)"} />
          {idx === 3 ? (
            <path d="M-10 0 0 5 11-5" strokeWidth="2.6" />
          ) : (
            <ellipse rx="5" ry="2.4" fill="var(--wall)" />
          )}
        </g>
      ))}
      <path d="M169 62V40m-7 5 7-5 7 5" strokeWidth="2" />
    </>
  );
}
function Trend() {
  return (
    <>
      <path d="m33 146 164-67 100 43-160 66Z" fill="var(--shade)" stroke="none" />
      {[0, 1, 2, 3, 4].map((i) => (
        <g
          className="scene-bar"
          style={{ transitionDelay: i * 28 + "ms" }}
          transform={"translate(" + (75 + i * 38) + " " + (140 - i * 5) + ")"}
          key={i}
        >
          <path
            d={`M-14 0v-${20 + i * i * 2}l15-6 14 6v${20 + i * i * 2}L0 6Z`}
            fill="var(--wall)"
          />
          <path d={`M0 6v-${20 + i * i * 2}l15-6v${20 + i * i * 2}Z`} fill="var(--sea)" />
          <path d={`M-14 -${20 + i * i * 2}l15-6 14 6-15 6Z`} fill="var(--lip)" />
        </g>
      ))}
      <path d="M55 104 108 76l40 5 46-30 43-8 25-17" strokeWidth="2.3" />
      {[
        [55, 104],
        [108, 76],
        [148, 81],
        [194, 51],
        [237, 43],
        [262, 26],
      ].map(([cx, cy]) => (
        <circle key={cx} cx={cx} cy={cy} r={4} fill="var(--lip)" strokeWidth="2" />
      ))}
    </>
  );
}
export function Scene({ kind }: { kind: "annan" | "hualien" | "work" | "browse" }) {
  const id = useId();
  return (
    <svg
      aria-hidden="true"
      className="entry-scene"
      viewBox="0 0 332 216"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <defs>
        <pattern id={id} x="0" y="0" width="18" height="15" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r=".8" stroke="none" fill="currentColor" />
        </pattern>
      </defs>
      <rect
        x="12"
        y="12"
        width="308"
        height="192"
        fill={"url(#" + id + ")"}
        opacity=".16"
        stroke="none"
      />
      {kind === "annan" ? (
        <Annan />
      ) : kind === "hualien" ? (
        <Hualien />
      ) : kind === "work" ? (
        <Diagram />
      ) : (
        <Trend />
      )}
    </svg>
  );
}
