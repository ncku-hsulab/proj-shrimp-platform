import { TimeField } from "@/components/TimeField";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button, Dialog, Field, Disclosure } from "@ui";
import type { Board, BroodCommand, Entry, Saved } from "@/api/types";
import { formatTime } from "@/lib/time";
import { Fields } from "./Fields";
import {
  archivedSpawn,
  buildRequest,
  changedPonds,
  destinations,
  snapshotVersions,
  tagSources,
  type Draft,
} from "./draft";
import { labels, type Profile } from "./records";

export type SaveBrood = (entry: Entry, data: BroodCommand) => Promise<Saved>;

interface Props {
  board: Board;
  draft?: Draft;
  profile?: Profile;
  save: SaveBrood;
  update: (changes: Partial<Draft>) => void;
  close: (keep: boolean, saved?: Saved) => void;
}

function description(d: Draft, board: Board, p?: Profile) {
  const spawn = p?.spawns.find((s) => s.id === d.spawnId);
  const origin = d.tag + " · " + d.pond;
  switch (d.action) {
    case "tag":
      return "選擇個體目前所在的缸與批次。";
    case "observe":
      return origin + (d.sex === "F" ? " · 母蝦" : " · 公蝦");
    case "move":
      return origin + "，選擇要移入的肥育或催熟缸。";
    case "visit":
      return origin + "，選擇這隻母蝦使用的產卵桶。";
    case "return":
      return (
        origin +
        " → " +
        d.to +
        (p?.visit?.spawnId ? "，已登記產卵。" : "，尚無產卵紀錄。已產卵請先登記再回缸。")
      );
    case "spawn":
      return origin + "，記錄實際產卵。卵數或受精率未量測時請留空。";
    case "retire":
      return origin + "，移除後會保留歷程，並從在場名冊扣除一尾。";
    case "recordEggs":
    case "hatch":
    case "end":
    case "distribute":
      return (
        origin +
        (spawn ? " · " + formatTime(spawn.spawnedAt) + " 產卵" : "") +
        (archivedSpawn(
          board.ponds.find((pond) => pond.site === "annan" && pond.code === d.pond),
          spawn,
        )
          ? "（原池期已封存，本次仍連回該次產卵）"
          : "") +
        (d.action === "recordEggs" ? "。請填這次的卵數或受精率。每次量測都會保留。" : "") +
        (d.action === "end" ? "。結束後會保留已有紀錄，無法再分苗。" : "")
      );
  }
}

export function BroodEditor({ board, draft: d, profile, save, update, close }: Props) {
  const formId = useId();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const posting = useRef(false);
  const [discard, setDiscard] = useState(false);
  const stale = d ? changedPonds(d, board) : [];
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (error || stale.length)
      form.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: "nearest" });
  }, [error, stale.length]);
  const spawn = profile?.spawns.find((s) => s.id === d?.spawnId);
  const destructive = d?.action === "retire" || d?.action === "end";
  const unavailable =
    d &&
    (d.action === "tag"
      ? !tagSources(board).length
      : ["visit", "move", "distribute"].includes(d.action) &&
        !destinations(board, d.action, d.pond).length);

  function dismiss(keep: boolean, saved?: Saved) {
    setError("");
    setDiscard(false);
    close(keep, saved);
  }

  function patch(changes: Partial<Draft>) {
    setError("");
    setDiscard(false);
    update(changes);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!d || posting.current || discard || unavailable || stale.length) return;
    posting.current = true;
    setSaving(true);
    setError("");
    try {
      const req = buildRequest(d, board, profile);
      const saved = await save(req.entry, req.data);
      dismiss(false, saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : "無法儲存，請稍後再試");
    } finally {
      posting.current = false;
      setSaving(false);
    }
  }

  const footer = d && (
    <div className="brood-footer">
      {discard ? (
        <>
          <span>放棄這筆草稿？</span>
          <Button size="sm" onClick={() => setDiscard(false)}>
            保留
          </Button>
          <Button size="sm" variant="danger" onClick={() => dismiss(false)}>
            確定放棄
          </Button>
        </>
      ) : (
        <>
          {d.dirty && (
            <Button size="sm" variant="ghost" disabled={saving} onClick={() => setDiscard(true)}>
              放棄草稿
            </Button>
          )}
          <Button size="sm" disabled={saving} onClick={() => dismiss(true)}>
            {d.dirty ? "稍後繼續" : "取消"}
          </Button>
          <Button
            size="sm"
            form={formId}
            type="submit"
            loading={saving}
            disabled={!!stale.length || !!unavailable}
            variant={destructive ? "danger" : "primary"}
          >
            {d.action === "retire"
              ? "確認移除"
              : d.action === "end"
                ? "確認結束"
                : d.action === "return" && !profile?.visit?.spawnId
                  ? "未產回缸"
                  : "確認登記"}
          </Button>
        </>
      )}
    </div>
  );

  return (
    <Dialog
      textSizeControl
      open={!!d}
      onOpenChange={(open) => {
        if (!open) dismiss(true);
      }}
      title={d ? labels[d.action] : "種蝦作業"}
      description={d ? description(d, board, profile) : undefined}
      footer={footer}
      busy={saving}
      wide={d?.action === "distribute" || (d?.action === "observe" && d.sex === "F")}
    >
      {d && (
        <form id={formId} ref={form} onSubmit={submit}>
          <fieldset disabled={saving} className="form-grid brood-fields" data-action={d.action}>
            {d.action !== "observe" && (
              <TimeField
                inline={d.action === "tag"}
                title="作業時間"
                className="span"
                value={d.at}
                onChange={(at) => patch({ at })}
              />
            )}
            <Fields profile={profile} board={board} d={d} spawn={spawn} update={patch} />
            {d.action === "tag" || d.action === "hatch" ? (
              <Disclosure className="span" label="備註" initial={!!d.note}>
                <input
                  aria-label="備註"
                  value={d.note}
                  maxLength={1000}
                  onChange={(e) => patch({ note: e.target.value })}
                />
              </Disclosure>
            ) : (
              <Field className="span" label="備註">
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={d.note}
                  onChange={(e) => patch({ note: e.target.value })}
                />
              </Field>
            )}
            {!!stale.length && (
              <div role="alert" className="span brood-notice">
                <p>{stale.join("、")} 的缸況已變更。請重新核對此筆資料後再送出。</p>
                <Button size="sm" onClick={() => patch({ versions: snapshotVersions(board) })}>
                  已核對最新缸況
                </Button>
              </div>
            )}
            {error && (
              <p role="alert" className="span error">
                {error}
              </p>
            )}
          </fieldset>
        </form>
      )}
    </Dialog>
  );
}
