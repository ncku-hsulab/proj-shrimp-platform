import { PondCode } from "@/components/PondCode";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import type { Pond } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { Empty, Loading, Problem } from "@/components/States";
import { SearchBox } from "@/components/FarmControls";
import { useJump } from "@/hooks/useJump";
import { BroodDrafts, useBroodDrafts } from "@/features/brood/BroodDrafts";
import { BroodEditor } from "@/features/brood/BroodEditor";
import { startDraft, groupSex, tagSources } from "@/features/brood/draft";
import { indexProfiles, type Profile } from "@/features/brood/records";
import { balance, fmt, holdingKey, matchesPond, writable } from "@/lib/farm";
import "@/features/brood/brood.css";

export default function Individuals({ ponds, task }: { ponds: Pond[]; task: "weigh" | "tag" }) {
  const { board, queries, save, user, site } = useApp();
  const jump = useJump();
  const { data, error, refetch } = useQuery(queries.brood());
  const profiles = useMemo(() => (data ? indexProfiles(board, data) : undefined), [board, data]);
  const [text, search] = useWorkspaceState("individualSearch/" + site + "/" + task, "");
  const { drafts, setDrafts, drop } = useBroodDrafts("individualDrafts/" + site + "/" + task);
  const [key, choose] = useWorkspaceState("individualEntry/" + site + "/" + task, "");
  const draft = drafts[key];
  const allowed = writable(user, site);
  if (!profiles)
    return error ? <Problem error={error} retry={() => void refetch()} /> : <Loading />;
  const sources =
    task === "tag"
      ? tagSources({ ...board, ponds }).filter((p) => matchesPond(p, text, board.batches))
      : [];
  const rows =
    task === "weigh"
      ? [...profiles.values()].filter(
          ({ animal: a }) =>
            !a.retiredAt &&
            ponds.some((p) => p.code === a.pond) &&
            [a.pond, a.tag].join(" ").toLowerCase().includes(text.trim().toLowerCase()),
        )
      : [];
  function start(p: Pond, profile?: Profile) {
    if (!allowed) {
      if (profile) jump.tag(profile.animal.tag);
      else jump.pond(p.site, p.code);
      return;
    }
    const id = task + "/" + (profile?.animal.id ?? p.code);
    const next = startDraft(board, task === "tag" ? "tag" : "observe", profile);
    if (task === "tag") {
      const group = p.holdings.length === 1 ? p.holdings[0] : undefined;
      next.pond = p.code;
      next.group = group ? holdingKey(group) : "";
      next.sex = groupSex(group);
    }
    if (!drafts[id]) setDrafts((old) => ({ ...old, [id]: next }));
    choose(id);
  }
  return (
    <>
      <div className="assignment-tools">
        <SearchBox
          value={text}
          onChange={search}
          placeholder={task === "weigh" ? "搜尋眼標或池號" : "搜尋池號或批次"}
        />
        {allowed && <BroodDrafts drafts={drafts} drop={drop} resume={choose} />}
      </div>
      <div className="assignment-list">
        {sources.map((p) => (
          <button type="button" key={p.code} onClick={() => start(p)}>
            <span>
              <strong>
                <PondCode site={site} code={p.code} />
              </strong>
              <small>{p.zone}</small>
            </span>
            <span>{fmt(balance(p) - p.tagged)} 尾未標</span>
            <ChevronRight size={16} />
          </button>
        ))}
        {rows.map((row) => (
          <button
            type="button"
            key={row.animal.id}
            onClick={() =>
              start(
                ponds.find((p) => p.code === row.animal.pond)!,
                row,
              )
            }
          >
            <span>
              <strong>{row.animal.tag}</strong>
              <small>
                <PondCode site={site} code={row.animal.pond} /> ·{" "}
                {row.animal.sex === "F" ? "母" : "公"}
              </small>
            </span>
            <span>{row.batch?.name}</span>
            <ChevronRight size={16} />
          </button>
        ))}
        {!rows.length && !sources.length && (
          <Empty
            title={text ? "沒有符合的結果" : task === "tag" ? "沒有可上眼標的批次" : "沒有在場眼標"}
          />
        )}
      </div>
      {allowed && (
        <BroodEditor
          draft={draft}
          board={task === "tag" ? { ...board, ponds } : board}
          profile={profiles.get(draft?.animalId ?? "")}
          save={(entry, data) => save(entry, { kind: "brood", data })}
          update={(changes) =>
            setDrafts((old) => ({ ...old, [key]: { ...old[key], ...changes, dirty: true } }))
          }
          close={(keep) => {
            if (draft && (!keep || !draft.dirty)) drop(key, draft.id);
            choose("");
          }}
        />
      )}
    </>
  );
}
