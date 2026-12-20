import { paperKey, type PaperContext } from "../context";
import { inStage, feedDayKey } from "@/lib/workflow";
import { MaterialField } from "@/features/materials/MaterialField";
import { useEffect, useId, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { ClipboardCheck, Droplets, FilePlus2, Scale, Wheat } from "lucide-react";
import { DatePicker, Button, Field, JellyRadio } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceRef, useWorkspaceState } from "@/app/state";
import { ApiError } from "@/api/client";
import type { PaperForm } from "@/api/types";
import { sites, writable } from "@/lib/farm";
import type { Kind } from "../schema";
import { Picker } from "./Picker";
import {
  issuePages,
  pageSize,
  plan,
  TargetChanged,
  targets,
  type Plan,
  type Settings,
  type Target,
} from "./plan";
import "./issue.css";

type Props = { scope?: PaperContext; onIssued: (pages: PaperForm[]) => void };
type Draft = Omit<Settings, "site"> & { picks: Partial<Record<Kind, Target[]>> };
type Batch = Plan & { busy: boolean; error?: string; editable?: boolean; mismatch?: boolean };

const types = [
  { kind: "water", name: "水質巡測", icon: Droplets, detail: "水溫、pH、溶氧與鹽度" },
  { kind: "feed", name: "投餵紀錄", icon: Wheat, detail: "實投公克數與停餌註記" },
  { kind: "weigh", name: "個體秤重", icon: Scale, detail: "依眼標逐尾記錄體重" },
  { kind: "checklist", name: "肥育巡檢", icon: ClipboardCheck, detail: "隻數、脫殼、死亡與殘餌" },
] as const;

export function Issue({ onIssued, scope }: Props) {
  const { user, site } = useApp();
  if (!writable(user, site)) return <p className="fine">此帳號無法在{sites[site]}開立紙單。</p>;
  return <SiteIssue key={paperKey(site, scope)} scope={scope} onIssued={onIssued} />;
}

function SiteIssue({ onIssued, scope }: Props) {
  const { board, site, queries, api } = useApp();
  const group = useId();
  const now = board.now.slice(0, 10);
  const [day] = useWorkspaceState(feedDayKey(site, now), now);
  const fromDailyFeed = scope?.kind === "feed" && site === "hualien";
  const selectedDate =
    fromDailyFeed && day.length === 10 && day >= "1900-01-01" && day <= now ? day : now;
  const key = "paper/issue/" + paperKey(site, scope) + (fromDailyFeed ? "/" + selectedDate : "");
  const [draft, setDraft] = useWorkspaceState<Draft>(key, () => ({
    kind: scope?.kind ?? "water",
    date: selectedDate,
    feedCode: "",
    meal: "",
    picks: {},
  }));
  const [batch, setBatch] = useWorkspaceState<Batch | undefined>(key + "/batch", undefined);
  const lockRef = useWorkspaceRef(key + "/lock", false);
  const visible = useRef(false);
  useEffect(() => {
    visible.current = true;
    return () => {
      visible.current = false;
    };
  }, []);

  const { kind, date, feedCode, meal } = draft;
  const eyes = kind === "weigh";
  const brood = useQuery({ ...queries.brood(), enabled: eyes && site === "annan" });
  const settings = { site, kind, date, feedCode, meal };
  const available = targets(
    scope ? board.ponds.filter((p) => inStage(p, site, scope.stage)) : board.ponds,
    brood.data?.animals ?? [],
    settings,
  );
  const selected = draft.picks[kind] ?? [];
  const live = new Set(available.map((row) => row.key));
  const remaining = selected.filter((row) => live.has(row.key));
  const stale = selected.length - remaining.length;
  const count = selected.length;
  const pages = Math.ceil(count / pageSize);
  const readyDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= "1900-01-01";
  const readyFeed =
    kind !== "feed" ||
    (!!feedCode.trim() &&
      (site === "hualien" || (Number.isSafeInteger(Number(meal)) && Number(meal) > 0)));
  const rosterReady = !eyes || (brood.isSuccess && !brood.isFetching);
  const canCreate = readyDate && readyFeed && rosterReady && !!count && !stale;
  const complete = batch && batch.completed.length === batch.requests.length;

  function select(rows: Target[]) {
    setDraft((prev) => ({ ...prev, picks: { ...prev.picks, [kind]: rows } }));
  }

  async function create() {
    if (lockRef.current || (!batch && !canCreate) || batch?.mismatch) return;
    const login = api.signal();
    let current: Plan = batch ?? plan(settings, selected);
    lockRef.current = true;
    setBatch({ ...current, busy: true, error: undefined });
    try {
      await issuePages(current, api.issuePaper, login, (next) => {
        current = next;
        setBatch({ ...current, busy: true });
      });
      login.throwIfAborted();
    } catch (error) {
      if (!login.aborted) {
        setBatch({
          ...current,
          busy: false,
          error: error instanceof Error ? error.message : "暫時無法開立，已保留原單號。",
          mismatch: error instanceof TargetChanged,
          editable:
            error instanceof TargetChanged ||
            (error instanceof ApiError && [409, 422].includes(error.status)),
        });
      }
      return;
    } finally {
      lockRef.current = false;
    }
    // When the operator has switched tabs, keep the completed batch in the
    // login-scoped workspace until they return and choose to view it.
    if (!visible.current) {
      setBatch({ ...current, busy: false });
      return;
    }
    setBatch(undefined);
    select([]);
    onIssued(current.completed);
  }

  const rosterStatus =
    eyes && brood.isError ? (
      <div className="issue-empty" role="alert">
        未取得在場眼標。
        <button type="button" className="issue-link" onClick={() => void brood.refetch()}>
          重新讀取
        </button>
      </div>
    ) : eyes && !brood.data ? (
      <output className="issue-empty">讀取在場眼標中…</output>
    ) : undefined;

  return (
    <div className="paper-issue">
      <div className="issue-grid">
        <fieldset className="issue-setup" disabled={!!batch}>
          {!scope && <legend>表單類型</legend>}
          {!scope &&
            types.map(({ kind: id, name, detail, icon: Icon }) => {
              if (site === "hualien" && (id === "weigh" || id === "checklist")) return null;
              return (
                <label className="issue-type" key={id} htmlFor={group + "-" + id}>
                  <Icon size={19} aria-hidden />
                  <span>
                    <strong>{name}</strong>
                    <small>
                      {id === "feed" && site === "hualien" ? "每日實投總量與停餌註記" : detail}
                    </small>
                  </span>
                  <JellyRadio
                    id={group + "-" + id}
                    name="paper-kind"
                    checked={kind === id}
                    value={id}
                    onChange={() => setDraft({ ...draft, kind: id })}
                  />
                </label>
              );
            })}
          <div className="issue-fields">
            <Field label="作業日期">
              <DatePicker
                required
                min="1900-01-01"
                value={date}
                onValueChange={(nextChoice) => setDraft({ ...draft, date: nextChoice })}
              />
            </Field>
            {kind === "feed" && (
              <div className="issue-feed">
                <MaterialField
                  site={site}
                  values={{ code: feedCode }}
                  update={(v) => setDraft({ ...draft, feedCode: v.code })}
                  label="料號"
                  required
                  kind="paper"
                />
                {site === "annan" && (
                  <Field label="餐次" required>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      step={1}
                      required
                      value={meal}
                      onChange={(e) => setDraft({ ...draft, meal: e.target.value })}
                    />
                  </Field>
                )}
              </div>
            )}
          </div>
        </fieldset>

        <div className="issue-right">
          <fieldset className="issue-options" disabled={!!batch}>
            <legend className="sr-only">巡場範圍與順序</legend>
            <Picker
              key={kind}
              site={site}
              eyes={eyes}
              rows={available}
              selected={selected}
              select={select}
              status={rosterStatus}
            />
          </fieldset>
          {!batch && readyDate && rosterReady && stale > 0 && (
            <div className="issue-alert" role="alert">
              {stale} 列的池期、日期或眼標已不適用。
              <button type="button" className="issue-link" onClick={() => select(remaining)}>
                移除並重選
              </button>
            </div>
          )}
          {batch?.error && (
            <div className="issue-alert" role="alert">
              <p>{batch.error}</p>
              {!batch.mismatch && <p>已保留原單號，重試只處理未完成的紙單。</p>}
              {!batch.mismatch && !!batch.completed.length && (
                <button
                  type="button"
                  className="issue-link"
                  onClick={() => onIssued(batch.completed)}
                >
                  查看已開立的 {batch.completed.length} 張
                </button>
              )}
              {batch.editable && (
                <button
                  type="button"
                  className="issue-link"
                  onClick={() => {
                    select(selected.slice(batch.completed.length * pageSize));
                    setBatch(undefined);
                  }}
                >
                  {batch.mismatch ? "重新選擇" : "調整未開立的列"}
                </button>
              )}
            </div>
          )}
          <div className="issue-line issue-footer">
            <output>
              <strong>
                {batch
                  ? "已開立 " + batch.completed.length + " / " + batch.requests.length + " 張"
                  : "已選 " + count + (eyes ? " 尾" : " 池")}
              </strong>
              <span>{count ? " · " + pages + " 張 A4" : " · 依勾選順序列印"}</span>
            </output>
            <Button
              className="issue-create"
              loading={batch?.busy}
              disabled={batch ? batch.mismatch : !canCreate}
              onClick={() => void create()}
            >
              {!batch?.busy && <FilePlus2 size={16} aria-hidden />}
              {batch?.busy
                ? "開立中"
                : batch?.mismatch
                  ? "暫停列印"
                  : complete
                    ? "查看已開紙單"
                    : batch
                      ? "重試未完成紙單"
                      : "建立紙單"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
