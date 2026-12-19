import { memo } from "react";
import type { PondSlot } from "./geometry";

// Orthographic projection of the same measured plan centres. Elevation is
// illustrative. It has no bearing on capacity, depth, or a recorded state.
export const reliefBox = "-140 58 2080 1292";
export const projection = "translate(900 714) scale(1 .73) rotate(-12) translate(-900 -714)";
export const upright = "rotate(12) scale(1 1.36986)";
export const Deck = memo(function Deck({ id }: { id: string }) {
  return (
    <g aria-hidden="true" pointerEvents="none">
      <defs>
        <linearGradient id={id + "-slab"} x2=".12" y2="1">
          <stop stopColor="#f9fdfa" />
          <stop offset="1" stopColor="#e8f1ed" />
        </linearGradient>
        <linearGradient id={id + "-rim"}>
          <stop stopColor="#8da6a4" />
          <stop offset=".07" stopColor="#bed2ce" />
          <stop offset=".14" stopColor="#eef6f3" />
          <stop offset=".44" stopColor="#d2e2df" />
          <stop offset=".78" stopColor="#a7bebb" />
          <stop offset="1" stopColor="#76908f" />
        </linearGradient>
        <linearGradient id={id + "-depth"} x1="0%" x2="86%" y2="100%">
          <stop stopColor="#688783" />
          <stop offset=".18" stopColor="#b4cfca" />
          <stop offset=".52" stopColor="#8daaa5" />
          <stop offset=".96" stopColor="#a7c4bd" />
          <stop offset="1" stopColor="#ceddd7" />
        </linearGradient>
        <radialGradient id={id + "-water"} cx=".4" cy=".35" r=".72">
          <stop stopColor="#9ce4da" />
          <stop offset=".57" stopColor="#48bfb5" />
          <stop offset=".87" stopColor="#19938f" />
          <stop offset="1" stopColor="#0a626a" />
        </radialGradient>
        <linearGradient id={id + "-race"} x2="0" y2="1">
          <stop stopColor="#0c666c" />
          <stop offset=".09" stopColor="#209894" />
          <stop offset=".58" stopColor="#53c6bd" />
          <stop offset="1" stopColor="#8bdcce" />
        </linearGradient>
        <linearGradient id={id + "-dry"} x2=".2" y2="1">
          <stop stopColor="#a6b9b6" />
          <stop offset=".3" stopColor="#d5dfda" />
          <stop offset="1" stopColor="#ecf2ef" />
        </linearGradient>
        <pattern id={id + "-walk"} width="86" height="86" patternUnits="userSpaceOnUse">
          <path d="M0 86V0H86" stroke="#859d95" strokeWidth="1" fill="none" opacity=".23" />
        </pattern>
        <pattern
          id={id + "-light"}
          width="128"
          height="96"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-18)"
        >
          <path
            d="M-5 33 Q9 25 29 31 T70 42 T135 33 M53 16 q12 -6 28 0 t32 -3 M13 68 q16 -7 30 0 t31 2 M27 77 q9 -4 17 0 t16 2 M79 59 q13 -4 25 -1"
            fill="none"
            stroke="#ebfffb"
            strokeWidth="2.1"
            strokeLinecap="round"
            opacity=".31"
          />
        </pattern>
        <rect id={id + "-deck"} x="6" y="80" width="1788" height="1270" rx="40" />
      </defs>
      <use
        href={"#" + id + "-deck"}
        transform="translate(-10 42)"
        fill="#214a42"
        opacity=".13"
        className="deck-shadow"
      />
      <use href={"#" + id + "-deck"} transform="translate(-6 26)" fill={"url(#" + id + "-depth)"} />
      <use href={"#" + id + "-deck"} transform="translate(-4 18)" fill={"url(#" + id + "-rim)"} />
      <use href={"#" + id + "-deck"} fill={"url(#" + id + "-slab)"} stroke="#fff" strokeWidth="5" />
      <use href={"#" + id + "-deck"} fill={"url(#" + id + "-walk)"} />
    </g>
  );
});

export function Tank({
  slot,
  id,
  wet,
  water,
}: {
  slot: PondSlot;
  id: string;
  wet: boolean;
  water: boolean;
}) {
  const { width: w, height: h, radius: r } = slot;
  const layer = (grow: number) => ({
    x: -w / 2 - grow,
    y: -h / 2 - grow,
    width: w + grow * 2,
    height: h + grow * 2,
    rx: r + grow,
  });
  const wide = w > h;
  const fill = (key: string) => "url(#" + id + "-" + key + ")";
  const volume = h > 110 ? 23 : 10;
  return (
    <g>
      <rect
        {...layer(3)}
        transform={"translate(-5 " + (volume + 3) + ")"}
        fill="#1c534c"
        opacity=".15"
      />
      <rect {...layer(1)} transform={"translate(-2 " + volume + ")"} fill="#759b97" />
      <rect {...layer(1)} transform={"translate(-1 " + (volume - 3) + ")"} fill={fill("rim")} />
      <rect {...layer(1)} transform={"translate(-.5 " + volume / 2 + ")"} fill={fill("rim")} />
      <rect {...layer(0)} stroke="#a9bebb" strokeWidth="1.5" fill="#fff" />
      <rect
        {...layer(h > 110 ? -6 : -3)}
        fill={water ? fill(wide ? "race" : "water") : wet ? "var(--pond-base)" : fill("dry")}
      />
      {wet && h > 110 && <rect {...layer(-7)} fill={fill("light")} />}
    </g>
  );
}
