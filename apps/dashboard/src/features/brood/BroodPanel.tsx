import { useEffect, useMemo } from "react";
import { Plus, Search, Tag } from "lucide-react";
import { Selector, Button, Field, Segments } from "@ui";
import { BarSlot } from "@/app/HeaderActions";
import { RosterHeading } from "@/components/RosterHeading";
import { FilterSheet } from "@/components/FilterSheet";
import type { Board, BroodView, BroodSpawn, Saved } from "@/api/types";
import { useWorkspaceState } from "@/app/state";
import { BroodEditor, type SaveBrood } from "./BroodEditor";
import { startDraft, type Draft } from "./draft";
import { Individual } from "./Individual";
import { byTagOrPond, indexProfiles, pendingLabel, profileText, type Action } from "./records";
import { Roster } from "./Roster";
import { SpawnBoard } from "./SpawnBoard";
import { BroodDrafts, useBroodDrafts } from "./BroodDrafts";
import "./brood.css";

interface Props {
  embedded?: boolean;
  spawning?: boolean;
  board: Board;
  brood: BroodView;
  canWrite: boolean;
  save: SaveBrood;
  initialTag?: string;
}

const filters = { active: "在場", pending: "待辦", retired: "已離場" };
type Filter = keyof typeof filters;
type Selection = { filter: Filter; term: string; id?: string; pond?: string; sex?: string };

export function BroodPanel({
  board,
  brood,
  canWrite,
  save,
  initialTag,
  embedded,
  spawning,
}: Props) {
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
    const exactPond = !!tag && board.ponds.some((p) => p.site === "annan" && p.code === tag);
    return {
      filter: "active",
      term: exactPond ? "" : tag,
      pond: exactPond ? tag : undefined,
    };
  }, [profiles, initialTag, board.ponds]);
  const [remembered, setSelection] = useWorkspaceState<Selection>("brood:selection", requested);
  const jumping = !!focus && initialTag === focus;
  const selection = jumping ? requested : remembered;
  const criteria = [
    selection.filter !== "active" ? filters[selection.filter] : "",
    selection.pond,
    selection.sex === "F" ? "母蝦" : selection.sex === "M" ? "公蝦" : "",
  ].filter(Boolean);
  // Consume an explicit jump once. Returning via navigation keeps the last
  // filter and position, even if the prior jump happened to use the same tag.
  useEffect(() => {
    if (jumping) {
      setSelection(requested);
      setFocus("");
    }
  }, [jumping, requested, setFocus, setSelection]);
  const { drafts, setDrafts, drop } = useBroodDrafts("brood:drafts");
  const [key, setKey] = useWorkspaceState("brood:editor", "");
  const editing = canWrite ? drafts[key] : undefined;
  const lists = useMemo(() => {
    const all = [...profiles.values()];
    return {
      index: new Map(all.map((p) => [p.animal.id, profileText(p)])),
      ponds: [...new Set(all.map((p) => p.animal.pond))].sort((a, b) =>
        a.localeCompare(b, "zh-TW", { numeric: true }),
      ),
      active: all.filter((p) => !p.animal.retiredAt),
      pending: all.filter((p) => pendingLabel(p)),
      retired: all.filter((p) => p.animal.retiredAt),
    };
  }, [profiles]);
  const rows = useMemo(
    () =>
      byTagOrPond(
        lists[selection.filter],
        selection.term,
        selection.pond,
        selection.sex,
        lists.index,
      ),
    [lists, selection.filter, selection.term, selection.pond, selection.sex],
  );
  const selected = rows.find((p) => p.animal.id === selection.id) ?? rows[0];

  function begin(action: Action, spawn?: BroodSpawn, owner = selected) {
    if (!canWrite) return;
    const profile = action === "tag" ? undefined : owner;
    const id = action + ":" + (spawn?.id ?? profile?.animal.id ?? "new");
    if (!drafts[id])
      setDrafts((old) => ({ ...old, [id]: startDraft(board, action, profile, spawn) }));
    setKey(id);
  }
  function close(keep: boolean, saved?: Saved) {
    if (!editing) return;
    if (!keep || !editing.dirty) drop(key, editing.id);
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

  const tools = canWrite && (
    <div className="brood-tools">
      <BroodDrafts drafts={drafts} drop={drop} resume={setKey} />
      <Button variant={spawning ? "secondary" : "primary"} size="sm" onClick={() => begin("tag")}>
        <Plus size={15} aria-hidden="true" />
        上眼標
      </Button>
    </div>
  );
  return (
    <>
      {embedded ? (
        <BarSlot id="header-actions">
          <div className="brood-task-tools">{tools}</div>
        </BarSlot>
      ) : (
        <RosterHeading title="種蝦與繁殖" className="page-head compact-heading brood-heading">
          {tools}
        </RosterHeading>
      )}

      {spawning && (
        <SpawnBoard
          profiles={profiles}
          selected={selected?.animal.id}
          pick={({ profile }) =>
            setSelection({ filter: "pending", term: "", id: profile.animal.id })
          }
          begin={
            canWrite
              ? ({ profile, action, spawn }) => {
                  setSelection({ filter: "pending", term: "", id: profile.animal.id });
                  begin(action, spawn, profile);
                }
              : undefined
          }
        />
      )}
      <div className="brood-workspace">
        <section className="brood-roster" aria-label="種蝦名冊">
          <div className="brood-searchbar">
            <label className="brood-search">
              <Search aria-hidden="true" size={16} />
              <input
                type="search"
                value={selection.term}
                aria-label="搜尋眼標、缸號、批次或家系"
                placeholder="搜尋眼標、缸號或家系"
                onChange={(e) =>
                  setSelection({ ...selection, term: e.target.value, id: undefined })
                }
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if ((e.key === "ArrowDown" || e.key === "Enter") && rows.length) {
                    e.preventDefault();
                    e.currentTarget
                      .closest(".brood-roster")
                      ?.querySelector<HTMLElement>(
                        ".brood-person[tabindex='0'], .brood-mobile-select",
                      )
                      ?.focus();
                  }
                }}
              />
            </label>
            <FilterSheet<Selection>
              title="篩選眼標"
              label="篩選眼標"
              className="brood-filter-toggle"
              count={criteria.length}
              value={selection}
              reset={{ term: selection.term, filter: "active" }}
              apply={(next) => setSelection({ ...next, id: undefined })}
            >
              {(draft, change) => (
                <>
                  <Field className="span" label="眼標狀態">
                    <Selector
                      value={draft.filter}
                      onValueChange={(nextChoice) => change({ filter: nextChoice as Filter })}
                    >
                      {(Object.keys(filters) as Filter[]).map((key) => (
                        <option key={key} value={key}>
                          {filters[key]} · {lists[key].length}
                        </option>
                      ))}
                    </Selector>
                  </Field>
                  <Field label="池缸">
                    <Selector
                      value={draft.pond ?? ""}
                      onValueChange={(nextChoice) => change({ pond: nextChoice })}
                    >
                      <option value="">全部池缸</option>
                      {draft.pond && !lists.ponds.includes(draft.pond) && (
                        <option>{draft.pond}</option>
                      )}
                      {lists.ponds.map((code) => (
                        <option key={code}>{code}</option>
                      ))}
                    </Selector>
                  </Field>
                  <Field label="性別">
                    <Selector
                      value={draft.sex ?? ""}
                      onValueChange={(nextChoice) => change({ sex: nextChoice })}
                    >
                      <option value="">公母皆列</option>
                      <option value="F">母蝦</option>
                      <option value="M">公蝦</option>
                    </Selector>
                  </Field>
                </>
              )}
            </FilterSheet>
          </div>
          <div
            className="brood-applied"
            data-refined={!!(selection.term || selection.pond || selection.sex)}
          >
            {criteria.join(" · ") || "在場"} {rows.length} 尾
            {!criteria.length && !!lists.pending.length && "　待辦 " + lists.pending.length + " 尾"}
          </div>
          <div className="brood-filters">
            <Segments
              name="眼標狀態"
              indicator="capsule"
              value={selection.filter}
              choose={(filter) => setSelection({ ...selection, filter, id: undefined })}
              items={(Object.keys(filters) as Filter[]).map((filter) => ({
                value: filter,
                label: (
                  <>
                    {filters[filter]} <span>{lists[filter].length}</span>
                  </>
                ),
              }))}
            />
          </div>
          <Roster
            filter={[selection.filter, selection.pond, selection.sex, selection.term].join(":")}
            rows={rows}
            selected={selected}
            pick={(id) => setSelection({ ...selection, id })}
          />
        </section>
        <div className="brood-main">
          {selected ? (
            <Individual
              key={selected.animal.id}
              profile={selected}
              open={canWrite ? begin : undefined}
            />
          ) : (
            <div className="brood-empty">
              <Tag size={30} aria-hidden="true" />
              {profiles.size ? (
                <>
                  <h2>
                    {selection.filter === "pending" &&
                    !selection.term &&
                    !selection.pond &&
                    !selection.sex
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
    </>
  );
}
