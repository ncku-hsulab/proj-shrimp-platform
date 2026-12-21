import { useRoutePath } from "@/app/routing/RouteFrame";
import { useWorkspaceState } from "@/app/state";
import { startDraft, tagSources, type Draft } from "../brood/draft";
import { useState } from "react";
import { useInventoryEvidence } from "./useInventoryEvidence";
import { CheckCircle2, ChevronRight } from "lucide-react";
import { Button, Dialog } from "@ui";
import { useApp } from "@/app/context";
import type { Pond } from "@/api/types";
import { useSteps } from "@/components/HistoricalLedger";
import { SearchBox } from "@/components/FarmControls";
import { Loading, Problem } from "@/components/States";
import { useSheetStep } from "@/hooks/useSheetStep";
import { makeEntry, sites } from "@/lib/farm";
import { localInput, timestamp } from "@/lib/time";
import {
  inventoryGroup,
  batchOptions,
  references,
  labelBatch,
  type ReviewGroup,
} from "./inventoryReview";
import { InventoryFields } from "./InventoryFields";
import "./inventory-review.css";

export function InventoryReview({ initial, close }: { initial: string; close: () => void }) {
  const { board, site, save, select, edit } = useApp();
  const { sheet, advance } = useSheetStep(close);
  const query = useSteps();
  const [selected, pick] = useState(() =>
    board.ponds.find((p) => p.site === site && p.code === initial && p.pendingInventory),
  );
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, finish] = useState(false);
  const [error, setError] = useState("");
  const pending = board.ponds.filter((p) => p.site === site && p.pendingInventory);
  const current = board.ponds.find((p) => p.site === site && p.code === selected?.code);
  const path = useRoutePath();
  const [drafts, setDrafts] = useWorkspaceState<Record<string, Draft>>("brood:drafts", {});
  const [, openBrood] = useWorkspaceState("brood:editor", "");
  const forTag =
    done &&
    (path === "/tasks/mature/brood" || path === "/breeding" || path === "/tasks/spawn/spawn") &&
    tagSources(board).some((p) => p.code === current?.code);
  const rows = references(query.data ?? [], selected?.code ?? "");
  const code = selected?.code ?? "";
  const archive = useInventoryEvidence(code);
  const choices = selected ? batchOptions(query.data ?? [], board, selected) : new Map();
  function choose(p?: Pond) {
    pick(p);
    finish(false);
    setError("");
  }
  async function submit(groups: ReviewGroup[], note: string) {
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    const entry = makeEntry(selected, timestamp(localInput()));
    entry.note = rows
      .filter((r) => r.day === rows[0]?.day)
      .map((r) => [r.day, r.batch, r.kind, r.amount, r.source].join(" · "))
      .join("\n")
      .slice(0, 990);
    try {
      await save(entry, {
        kind: "lifecycle",
        data: {
          action: groups.length ? "inventory" : "vacant",
          groups: groups.map((g) => inventoryGroup(g, choices)),
          reason: note,
        },
      });
      select(site, selected.code);
      finish(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "儲存失敗，請重試");
    } finally {
      setBusy(false);
    }
  }
  const back = () => choose();
  const dialog = {
    ...sheet,
    busy,
    wide: true,
    textSizeControl: true,
    title: code + " · 現場盤點",
    description: sites[site] + " · 依現場確認時間開期",
    onBack: back,
    backLabel: "返回待盤點池位",
  };
  if (selected && !done) {
    const problem = query.error ?? archive.error;
    if (problem)
      return (
        <Dialog {...dialog}>
          <Problem
            error={problem}
            retry={() => {
              void query.refetch();
              void archive.refetch();
            }}
          />
        </Dialog>
      );
    if (!query.data || !archive.data)
      return (
        <Dialog {...dialog}>
          <Loading />
        </Dialog>
      );
    if (current?.version !== selected.version && !busy)
      return (
        <Dialog {...dialog}>
          <p role="alert">池況已變更，請返回清單重新選池。</p>
        </Dialog>
      );
    return (
      <InventoryFields
        key={code}
        dialog={dialog}
        choices={choices}
        rows={rows}
        pond={selected}
        archive={archive.data}
        submit={submit}
        error={error}
      />
    );
  }
  return (
    <Dialog
      {...sheet}
      busy={busy}
      wide
      textSizeControl
      title={selected ? selected.code + " · 現場盤點" : "待盤點池位"}
      description={
        sites[site] +
        " · " +
        (selected && !done
          ? "以確認時間起算池期，不回填舊放養日"
          : "剩餘 " + pending.length + " 池")
      }
    >
      {done && current ? (
        <div className="stack">
          <h3>
            <CheckCircle2 size={18} /> {current.code} {current.cycleId ? "已開期" : "已確認空池"}
          </h3>
          {!current.pendingInventory && (
            <Button
              variant="primary"
              onClick={() =>
                advance(() => {
                  if (forTag) {
                    setDrafts((old) =>
                      old["tag:new"]
                        ? old
                        : {
                            ...old,
                            "tag:new": startDraft(board, "tag", undefined, undefined, current.code),
                          },
                    );
                    openBrood("tag:new");
                    return;
                  }
                  edit(
                    current.cycleId
                      ? { pond: current }
                      : { pond: current, kind: "stock", assignment: "stock" },
                  );
                })
              }
            >
              {forTag
                ? drafts["tag:new"]
                  ? "繼續上眼標草稿"
                  : "繼續上眼標"
                : current.cycleId
                  ? "繼續登記"
                  : "開池放養"}
            </Button>
          )}
          {pending.length > 0 && <Button onClick={() => choose()}>盤點下一池</Button>}
        </div>
      ) : query.error ? (
        <Problem error={query.error} retry={() => void query.refetch()} />
      ) : !query.data ? (
        <Loading />
      ) : (
        <div className="stack">
          <SearchBox value={search} onChange={setSearch} placeholder="池號、區域或批次" />
          <div className="inventory-grid">
            {pending.map((p) => {
              const refs = references(query.data ?? [], p.code);
              const r = refs[0];
              if (
                ![p.code, p.zone, ...refs.map((x) => x.batch + " " + x.family)]
                  .join(" ")
                  .toLowerCase()
                  .includes(search.trim().toLowerCase())
              )
                return null;
              return (
                <button type="button" key={p.code} onClick={() => choose(p)}>
                  <strong>
                    {p.code} <small>{p.zone}</small>
                  </strong>
                  <span>{r ? labelBatch(r.batch, r.family, r) : "待現場確認"}</span>
                  <small>
                    {r && [r.day, r.origin === p.code ? "移出" : r.kind, r.amount].join(" ")}
                  </small>
                  <ChevronRight size={15} />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </Dialog>
  );
}
