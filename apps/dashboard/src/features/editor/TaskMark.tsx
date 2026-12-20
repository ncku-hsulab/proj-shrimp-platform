import { MaterialMark } from "@/features/materials/MaterialMark";

const pictures = {
  water: (
    <>
      <path d="M27 3Q9 23 9 33a19 19 0 0 0 38 0Q47 23 29 3q-1-1-2 0" fill="#a7dce7" />
      <path d="M10 29c10-8 23 9 35-1q4 19-17 23C15 51 6 40 10 29Z" fill="#398baa" />
      <path d="M11 40c12 3 26-8 36-6-2 22-29 23-36 6Z" fill="#327397" />
      <path
        d="M16 27q1-5 8-12"
        fill="none"
        stroke="#e9fbff"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle cx="30" cy="42" r="3" fill="#bfe5ed" />
      <circle cx="37" cy="37" r="2" fill="#bfe5ed" />
    </>
  ),
  sample: (
    <>
      <path d="M10 23Q10 18 16 18H40Q46 18 46 23L51 43Q51 50 44 50H12Q5 50 5 43Z" fill="#426d68" />
      <path d="M10 20Q10 16 16 16H40Q46 16 46 20L51 40Q51 46 44 46H12Q5 46 5 40Z" fill="#8bc4b1" />
      <rect x="8" y="7" width="40" height="18" rx="8" fill="#788f9e" />
      <rect x="8" y="4" width="40" height="17" rx="8" fill="#dce5ed" />
      <path d="m26 5-9 15h-5l9-15Zm6 0-9 15h-3l9-15Z" fill="#f4fafc" />
      <rect x="11" y="29" width="23" height="11" rx="2" fill="#275452" />
      <g stroke="#bdeacb" fill="none" strokeWidth="1.25">
        <path d="M16 32h3v5h-3zM22 32h3v5h-3zM28 32h3v5h-3z" />
      </g>
      <circle cx="41" cy="34.5" r="3.8" fill="#ffecbc" />
    </>
  ),
  journal: (
    <g transform="rotate(-7 28 28)">
      <rect x="10" y="6" width="35" height="45" rx="5" fill="#9b5148" />
      <rect x="12" y="9" width="31" height="40" rx="4" fill="#ffe7c1" />
      <rect x="9" y="4" width="36" height="42" rx="5" fill="#e18d76" />
      <path d="M15 5v40" stroke="#984138" opacity=".58" strokeWidth="2" />
      <rect x="20" y="12" width="19" height="12" rx="2" fill="#fff2d9" />
      <path d="M23 16h12m-12 4h7" stroke="#c18570" strokeWidth="1.6" strokeLinecap="round" />
      <g transform="rotate(27 41 37)">
        <path d="M38 19h7v24l-3.5 7-3.5-7Z" fill="#f5d7a3" />
        <path d="M38 17h7v25h-7Z" fill="#efb14e" />
        <path d="M42 17h3v25h-3" fill="#ce873a" />
        <path d="M38 19v-2q0-2 2-2h3q2 0 2 2v2Zm2 28h3l-1.5 3Z" fill="#456074" />
      </g>
    </g>
  ),
  lab: (
    <>
      <path
        d="M21 7v15L6 43q-4 8 7 8h30q11 0 7-8L35 22V7"
        stroke="#8f99b7"
        strokeWidth="2.4"
        fill="#dce0f2"
      />
      <path d="m16 34 2-3c7-4 13 5 22 3l7 11q1 3-4 3H13q-5 0-4-3Z" fill="#8685bd" />
      <path d="M9 45q7-1 14-5t20-2l4 7q1 3-4 3H13q-5 0-4-3Z" fill="#6b6ea8" />
      <rect x="17" y="4" width="22" height="7" rx="3" fill="#909cbb" />
      <path d="M25 13v10l-3 5" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M28 40h5m-3 4h3m-3-8h3" stroke="#eeedff" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="18" cy="41" r="2.4" fill="#d7d6f2" />
      <circle cx="21" cy="36" r="1.5" fill="#d7d6f2" />
    </>
  ),
};
type Frequent = keyof typeof pictures | "feed" | "additive";
export function TaskMark({ task }: { task: Frequent }) {
  if (task === "feed" || task === "additive")
    return <MaterialMark item={{ category: task, code: "", name: "" }} size={46} />;
  return (
    <svg width="46" height="46" viewBox="0 0 56 56" focusable="false" aria-hidden>
      {pictures[task]}
    </svg>
  );
}
export const frequent = ["water", "feed", "additive", "sample", "journal", "lab"] as const;
export function isFrequent(kind: string): kind is Frequent {
  return frequent.some((key) => key === kind);
}
