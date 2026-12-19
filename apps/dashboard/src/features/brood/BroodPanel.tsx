import { useEffect, useMemo } from "react";
import { ChevronRight, ClipboardPen, Plus, Search, Tag } from "lucide-react";
import { Button } from "@ui";
import type { Board, BroodView, BroodSpawn, Saved } from "@/api/types";
import { useWorkspaceState } from "@/app/state";
import { BroodEditor, type SaveBrood } from "./BroodEditor";
import { startDraft, type Draft } from "./draft";
import { Individual } from "./Individual";
import { indexProfiles, labels, matches, pendingLabel, type Action } from "./records";
import { Roster } from "./Roster";
import "./brood.css";

interface Props {
  board: Board;
  brood: BroodView;
  canWrite: boolean;
  save: SaveBrood;
  initialTag?: string;
}

const filters = { active: "在場", pending: "待辦", retired: "已離場" };
type Filter = keyof typeof filters;
type Selection = { filter: Filter; term: string; id?: string; exactPond?: boolean };

export function BroodPanel({ board, brood, canWrite, save, initialTag }: Props) {
  const profiles = useMemo(() => indexProfiles(board, brood), [board, brood]);
  const [focus, setFocus] = useWorkspaceState("focusTag", "");
  const requested = useMemo<Selection>(() => {
    const tag = initialTag?.trim().toUpperCase() ?? "";
    const first = tag && [...profiles.values()].find((p) => p.animal.tag === tag);
    if (first)
      return {
        filter: first.animal.retiredAt ? "retired" : "active",
        term: "",
        id: first.animal.id,
      };
    return {
      filter: "active",
      term: tag,
      exactPond: !!tag && board.ponds.some((p) => p.site === "annan" && p.code === tag),
    };
  }, [profiles, initialTag, board.ponds]);
  const [remembered, setSelection] = useWorkspaceState<Selection>("brood:selection", requested);
  const jumping = !!focus && initialTag === focus;
  const selection = jumping ? requested : remembered;
  // Consume an explicit jump once. Returning via navigation keeps the last
  // filter and position, even if the prior jump happened to use the same tag.
  useEffect(() => {
    if (jumping) {
      setSelection(requested);
      setFocus("");
    }
  }, [jumping, requested, setFocus, setSelection]);
  const [drafts, setDrafts] = useWorkspaceState<Record<string, Draft>>("brood:drafts", {});
  const [key, setKey] = useWorkspaceState("brood:editor", "");
  const editing = canWrite ? drafts[key] : undefined;
  const lists = useMemo(() => {
    const all = [...profiles.values()];
    return {
      active: all.filter((p) => !p.animal.retiredAt),
      pending: all.filter((p) => pendingLabel(p)),
      retired: all.filter((p) => p.animal.retiredAt),
    };
  }, [profiles]);
  const rows = useMemo(
    () =>
      lists[selection.filter].filter((p) =>
        selection.exactPond ? p.animal.pond === selection.term : matches(p, selection.term),
      ),
    [lists, selection.filter, selection.term, selection.exactPond],
  );
  const selected = rows.find((p) => p.animal.id === selection.id) ?? rows[0];

  function begin(action: Action, spawn?: BroodSpawn) {
    if (!canWrite) return;
    const profile = action === "tag" ? undefined : selected;
    const id = action + ":" + (spawn?.id ?? profile?.animal.id ?? "new");
    if (!drafts[id])
      setDrafts((old) => ({ ...old, [id]: startDraft(board, action, profile, spawn) }));
    setKey(id);
  }
  function close(keep: boolean, saved?: Saved) {
    if (!editing) return;
    if (!keep || !editing.dirty)
      setDrafts((old) => {
        if (old[key]?.id !== editing.id) return old;
        const copy = { ...old };
        delete copy[key];
        return copy;
      });
    setKey((current) => (current === key ? "" : current));
    if (saved) {
      if (
        selected &&
        editing.animalId === selected.animal.id &&
        ["observe", "spawn", "recordEggs", "hatch"].includes(editing.action)
      ) {
        setSelection({ ...selection, id: editing.animalId });
        return;
      }
      const retired =
        editing.action === "retire" ||
        (editing.animalId && profiles.get(editing.animalId)?.animal.retiredAt);
      setSelection({
        filter: retired ? "retired" : "active",
        term: "",
        id: editing.action === "tag" ? saved.id : editing.animalId,
      });
    }
  }
  function update(changes: Partial<Draft>) {
    if (!editing) return;
    setDrafts((old) => ({ ...old, [key]: { ...old[key], ...changes, dirty: true } }));
  }

  return (
    <div className="brood-workspace">
      <section className="brood-card brood-roster" aria-label="種蝦名冊">
        <div className="brood-sectionbar">
          <h2>眼標名冊</h2>
          {canWrite && (
            <Button size="sm" onClick={() => begin("tag")}>
              <Plus size={15} />
              上眼標
            </Button>
          )}
        </div>
        <label className="brood-search">
          <Search aria-hidden="true" size={16} />
          <input
            type="search"
            value={selection.term}
            aria-label="搜尋眼標、缸號、批次或家系"
            placeholder="搜尋眼標、缸號或家系"
            onChange={(e) => setSelection({ ...selection, term: e.target.value, exactPond: false })}
          />
        </label>
        <fieldset className="brood-filters" aria-label="眼標狀態">
          {(Object.keys(filters) as Filter[]).map((filter) => (
            <button
              type="button"
              aria-pressed={selection.filter === filter}
              key={filter}
              onClick={() => setSelection({ ...selection, filter })}
            >
              {filters[filter]} <span>{lists[filter].length}</span>
            </button>
          ))}
        </fieldset>
        <Roster
          filter={selection.filter + ":" + selection.term}
          rows={rows}
          selected={selected}
          pick={(id) => setSelection({ ...selection, id })}
        />
      </section>
      <div className="brood-main">
        {canWrite &&
          Object.entries(drafts).map(
            ([id, d]) =>
              d.dirty &&
              id !== key && (
                <div key={id} className="brood-draft">
                  <span>
                    <ClipboardPen size={16} /> {d.tag && d.tag + " · "}
                    {labels[d.action]}草稿
                  </span>
                  <Button variant="ghost" size="sm" onClick={() => setKey(id)}>
                    繼續填寫
                    <ChevronRight size={15} />
                  </Button>
                </div>
              ),
          )}
        {selected ? (
          <Individual
            key={selected.animal.id}
            profile={selected}
            open={canWrite ? begin : undefined}
          />
        ) : (
          <div className="brood-card brood-empty">
            <Tag size={30} aria-hidden="true" />
            {profiles.size ? (
              <>
                <h2>
                  {selection.filter === "pending" && !selection.term
                    ? "暫無待辦"
                    : "沒有符合條件的眼標"}
                </h2>
                <Button
                  onClick={() =>
                    setSelection({ term: "", filter: lists.active.length ? "active" : "retired" })
                  }
                >
                  重設篩選
                </Button>
              </>
            ) : (
              <>
                <h2>尚未登記眼標</h2>
                <p>上眼標後，即可逐尾記錄體重、移缸與繁殖歷程。</p>
                {canWrite && (
                  <Button variant="primary" onClick={() => begin("tag")}>
                    <Plus size={16} />
                    登記第一尾
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </div>
      {canWrite && (
        <BroodEditor
          board={board}
          draft={editing}
          profile={editing?.animalId ? profiles.get(editing.animalId) : undefined}
          save={save}
          close={close}
          update={update}
        />
      )}
    </div>
  );
}
