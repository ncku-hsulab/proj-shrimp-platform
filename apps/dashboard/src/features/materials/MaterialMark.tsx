import type { Material } from "@/api/types";

type Mark = Pick<Material, "category" | "name" | "code" | "visual">;

export const wraps = [
  ["#e4b472", "#a96933", "#784322"],
  ["#86cbc1", "#348d86", "#1f6461"],
  ["#afc4ed", "#597cb3", "#354e82"],
  ["#f3a899", "#b95847", "#833c38"],
] as const;

function Grain({ code, visual }: Pick<Mark, "code" | "visual">) {
  const number = visual?.label || code.normalize("NFKC").match(/\d{1,2}(?=\s*號|$)/u)?.[0];
  const color = number ? Number(number) : Array.from(code).reduce((n, c) => n + c.charCodeAt(0), 0);
  const [paper, band, dark] = wraps[visual?.tone ?? (color + 2) % wraps.length];
  return (
    <>
      <path fill={dark} d="M13 6.5 44 5l-1.5 5L48 39l2 8-37 3 2-6-4-32Z" />
      <path fill={paper} d="m9 7 31-1 2.5 7L46 45q.3 3-3.6 3.5L11 50l2-6L11 14Z" />
      <path fill="#fff" opacity=".27" d="M13 13l5-1-1 30-3 5-2-32Z" />
      <path fill={band} d="m9 7 35-2-1.5 6-31.2 1.5Zm3.5 33L45 38l1 9-35 3 2-5Z" />
      <path d="m12 9 29-1.6m-26 37 26-1.9" stroke="#fffd" strokeDasharray="1 1.2" opacity=".55" />
      <g transform="rotate(-4 28 26)">
        <rect x="18" y="16" width="20" height="20" rx="7" fill="#fff6e1" />
        {number ? (
          <text
            x="28"
            y="31.4"
            textAnchor="middle"
            fontSize={number.length === 1 ? 16 : number.length === 2 ? 10 : 7}
            fontWeight="850"
            fill={dark}
          >
            {number}
          </text>
        ) : (
          <path d="M22 20q7 0 6 7-6-1-6-7m12 3q0 6-6 7 0-6 6-7m-12 4q5 0 6 6-5-1-6-6" fill={band} />
        )}
      </g>
      <g fill="#855531" stroke="#5d3a25" strokeWidth=".8">
        <ellipse cx="38.2" cy="46" rx="3.7" ry="2.5" transform="rotate(28 38 46)" />
        <ellipse cx="46" cy="43" rx="3.4" ry="2.5" transform="rotate(-28 46 43)" />
        <ellipse cx="45" cy="49" rx="4" ry="2.6" />
      </g>
      <path
        d="m36.5 44.6 2 .7m6.3-3 1.8-.8m-3.7 6.6h2.4"
        stroke="#d7a669"
        strokeLinecap="round"
        strokeWidth="1.4"
      />
    </>
  );
}

function Shell() {
  return (
    <>
      <path
        d="M12 29C4 24 3 18 8 14c-2-6 6-10 11-7 5-6 12-3 12 2 8-2 13 7 7 12L27 38Z"
        fill="#8c9cb3"
      />
      <path
        d="M13 28Q6 23 6 16M18 27 12 11m10 14L19 8m7 15 1-14m3 13 6-8"
        fill="none"
        stroke="#dbe1e7"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M9 33C4 25 12 18 19 18c3-6 11-7 16-1 6-3 14 2 14 9 6 8-1 17-7 18-2 6-13 8-20 3L9 44c-5-2-6-7 0-11"
        fill="#758795"
      />
      <path
        d="M8 34c-1-9 5-13 12-13 3-6 12-6 14-1 6-3 13 2 13 7 6 5 0 14-6 14-4 7-13 6-18 3L9 41c-3-2-3-5-1-7"
        fill="#f0ece2"
      />
      <path d="M15 34q0-8 8-9 6-7 13-2c12 1 11 15 1 16-4 5-13 3-15 0q-9 0-7-5" fill="#d7bba4" />
      <path d="M18 35c1-5 8-6 11-9 5-3 13-2 11 4l-5 6q-6 1-8 4-9-1-9-5" fill="#f1d592" />
      <ellipse cx="32" cy="31" rx="5.8" ry="4.4" fill="#d29f64" />
      <path d="M21 35q0-2 5-3m6-4 3 1" stroke="#fff4d2" strokeWidth="2.2" strokeLinecap="round" />
    </>
  );
}

function Live() {
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <path
        fill="none"
        stroke="#f49f65"
        strokeWidth="2"
        d="M24 17Q13 4 5 10m20 6Q22 2 11 3m8 22q-6 4-7 10m15-10q-7 3-8 9m15-6q-7 5-7 10"
      />
      <path
        fill="#ef8c58"
        d="M5 23c10-14 30-17 41-1 9 13-3 22-13 22-2 5-8 7-14 5l6-7-8-3q7-6 15 1c14-4 2-16-6-14Q14 29 5 23Z"
      />
      <path
        d="M29 12 25 26m15-9-8 10m15-3-10 7m10 2-8 2m4 5-6-2"
        fill="none"
        stroke="#ffdfb8"
        strokeWidth="2"
      />
      <circle fill="#493629" cx="17" cy="19" r="2.5" />
      <path stroke="#ffd5a0" strokeWidth="2.6" fill="none" d="M33 16Q44 21 44 28" />
    </g>
  );
}

function Bottle({ carbon, visual }: { carbon: boolean; visual?: Mark["visual"] }) {
  const cap = visual ? wraps[visual.tone][2] : carbon ? "#815235" : "#38798e";
  return (
    <>
      <rect x="21" y="8" width="14" height="11" rx="3" fill="#f0efe6" />
      <path
        d="M21 13h14q0 4 5 6 5 2 5 9v17c0 4-4 6-8 6H19c-4 0-8-2-8-6V28q0-7 5-9 5-2 5-6"
        fill={visual ? wraps[visual.tone][0] : carbon ? "#985634" : "#93cddb"}
      />
      <path d="M41 24v20q0 5-10 7h6q8 0 8-6V27c0-3-1-5-3-7" fill={cap} opacity=".6" />
      <path d="M16 26q0-4 6-6" stroke="#fffc" strokeWidth="3.4" strokeLinecap="round" />
      <rect x="18" y="4" width="20" height="9" rx="2.8" fill={cap} />
      <path d="M21 6v5m3-5v5m3-5v5m3-5v5m3-5v5" stroke="#fff" strokeWidth="1.4" opacity=".32" />
      <path d="M11 27c9 2 22 2 31-1v17c-12 3-21 3-31 1" fill="#fff1cf" />
      {visual?.label ? (
        <text
          x="27"
          y="40"
          fill={cap}
          fontWeight={800}
          fontSize={visual.label.length === 3 ? 9 : 11}
          textAnchor="middle"
        >
          {visual.label}
        </text>
      ) : carbon ? (
        <path d="M26 29q11 13 0 14-11-1 0-14" fill="#bd7339" />
      ) : (
        <path d="M24 30h5v4h4v5h-4v4h-5v-4h-4v-5h4Z" fill={cap} />
      )}
    </>
  );
}

export function MaterialMark({ item, size = 44 }: { item: Mark; size?: number }) {
  const v = item.visual;
  const shape = v?.shape ?? item.category;
  const [paper, band, dark] = wraps[v?.tone ?? 0];
  return (
    <svg
      viewBox="0 0 56 56"
      width={size}
      height={size}
      className="material-mark"
      aria-hidden
      focusable="false"
    >
      {shape === "image" && v?.png ? (
        <image href={"data:image/png;base64," + v.png} width={56} height={56} />
      ) : shape === "jar" ? (
        <g>
          <rect x="9" y="12" width="38" height="39" rx="9" fill={paper} />
          <rect x="10" y="6" width="36" height="11" rx="3" fill={dark} />
          <path d="M9 24h38v19H9z" fill={band} />
          <rect x="12" y="24" width="32" height="18" rx="4" fill="#fff6e1" />
          <text
            x="28"
            y="37"
            textAnchor="middle"
            fontWeight={850}
            fontSize={v?.label?.length === 3 ? 10 : 14}
            fill={dark}
          >
            {v?.label || "+"}
          </text>
        </g>
      ) : shape === "feed" ? (
        <Grain code={item.code} visual={v} />
      ) : shape === "fresh" ? (
        <Shell />
      ) : shape === "live" ? (
        <Live />
      ) : (
        <Bottle carbon={shape === "carbon"} visual={v} />
      )}
      {v && (shape === "live" || shape === "fresh" || shape === "image") && !v.label && (
        <circle cx="44" cy="43" r="7" fill={band} stroke="white" strokeWidth="1.5" />
      )}
      {v && (shape === "live" || shape === "fresh" || shape === "image") && v.label && (
        <g>
          <rect x="22" y="37" rx="6" width="34" height="18" fill={dark} />
          <text x="39" y="50" fontSize={10} textAnchor="middle" fontWeight="bold" fill="white">
            {v.label}
          </text>
        </g>
      )}
    </svg>
  );
}
