import { History } from "lucide-react";
import type { FamilyInfo, ProfileVersion } from "@/api/types";
import { sites } from "@/lib/farm";
import { localInput } from "@/lib/time";
import "./family.css";

export const fields: { name: keyof FamilyInfo; label: string; length: number; origin?: boolean }[] =
  [
    { name: "family", label: "家系", length: 60 },
    { name: "generation", label: "代數", length: 32 },
    { name: "genes", label: "基因", length: 160 },
    { name: "mother", label: "母蝦眼標", length: 48, origin: true },
    { name: "father", label: "父系或公蝦", length: 48, origin: true },
    { name: "method", label: "授精方式", length: 64, origin: true },
  ];
function HistoryEntry({
  version,
  previous,
}: {
  version: ProfileVersion;
  previous?: ProfileVersion;
}) {
  const v = version;
  return (
    <li>
      <div className="split">
        <b>{v.version ? "第 " + v.version + " 版" : "原始登記"}</b>
        <time dateTime={v.at}>{localInput(new Date(v.at)).replace("T", " ")}</time>
      </div>
      <small>
        {sites[v.site]} · {v.actor}
      </small>
      {v.reason && <p>{v.reason}</p>}
      {fields.map(({ name, label }) => {
        const before = previous?.info[name];
        const after = v.info[name];
        return (before ?? "") === (after ?? "") ? null : (
          <div key={name} className="family-diff">
            <span>{label}</span>
            <span>
              {previous && (before || "—") + " → "}
              {after || "—"}
            </span>
          </div>
        );
      })}
    </li>
  );
}

export function ProfileHistory({ versions }: { versions: ProfileVersion[] }) {
  return (
    <details className="family-history">
      <summary>
        <History size={16} />
        異動紀錄
      </summary>
      <ol>
        {versions.map((v, i) => (
          <HistoryEntry version={v} previous={versions[i + 1]} key={v.version} />
        ))}
      </ol>
    </details>
  );
}
