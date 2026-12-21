import { PondCode } from "@/components/PondCode";
import { useId, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { AutoHeight, Button, Dialog } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { useJump } from "@/hooks/useJump";
import type { WorkItem, WorkUpdate } from "@/api/types";
import { localInput, timestamp } from "@/lib/time";
import { fmt, sites, writable } from "@/lib/farm";
import {
  actions,
  allowedActions,
  categories,
  matchingStep,
  measurements,
  quantities,
  states,
} from "./records";
import { ReplyFields } from "./ReplyFields";
import "./work-controls.css";

function draft(item: WorkItem): WorkUpdate {
  return {
    id: crypto.randomUUID(),
    action: allowedActions(item)[0] ?? "note",
    version: item.version,
    detail: "",
    at: localInput(),
  };
}

function WorkDetails({ item, exit }: { item: WorkItem; exit: () => void }) {
  const { board } = useApp();
  const jump = useJump();
  const w = item.start;
  const pond = board.ponds.find((p) => p.site === w.site && p.code === w.pond);
  return (
    <dl className="definition">
      {pond && (
        <>
          <dt>關聯池位</dt>
          <dd>
            <button
              type="button"
              className="inline-link"
              onClick={() => {
                exit();
                if (w.cycleId) jump.report(pond, w.cycleId);
                else jump.pond(w.site, pond.code);
              }}
            >
              <PondCode code={w.pond ?? ""} /> · {w.cycleId ? "池期報表" : "目前池況"}
            </button>
          </dd>
        </>
      )}
      {w.due && (
        <>
          <dt>交辦期限</dt>
          <dd>{w.due}</dd>
        </>
      )}
      {w.equipment && (
        <>
          <dt>設備或器具</dt>
          <dd>{w.equipment}</dd>
        </>
      )}
      {w.lot && (
        <>
          <dt>成品批號</dt>
          <dd>{w.lot}</dd>
          <dt>可領庫存</dt>
          <dd>
            {fmt(item.stock)} {w.unit}
          </dd>
        </>
      )}
      {w.output && (
        <>
          <dt>本次數量</dt>
          <dd>{quantities.map((k) => measurements[k] + " " + fmt(w.output?.[k])).join("　")}</dd>
          <dt>平均密度</dt>
          <dd>{w.output.density || "—"}</dd>
          <dt>飽滿度</dt>
          <dd>{w.output.grade || "—"}</dd>
        </>
      )}
    </dl>
  );
}

function WorkHistory({ item, search }: { item: WorkItem; search: string }) {
  const w = item.start;
  const match = matchingStep(item, search);
  const [expanded, expand] = useState(!!match);
  const earlier = item.steps.length - 3;
  const history =
    expanded || earlier <= 0 ? item.steps : [...item.steps.slice(0, 1), ...item.steps.slice(-2)];
  return (
    <div>
      <h3>
        交班歷程 <small>{item.steps.length} 筆</small>
      </h3>
      <AutoHeight>
        <ol className="work-history" aria-label="交班歷程，由新到舊">
          {history.toReversed().map((v) => (
            <li key={v.id} data-match={v.id === match?.id || undefined}>
              {!expanded && earlier > 0 && v.action === "start" && (
                <button className="inline-link" type="button" onClick={() => expand(true)}>
                  顯示中間 {earlier} 筆紀錄
                </button>
              )}
              <div className="split wrap">
                <b>
                  {actions[v.action]}　{v.actor}
                </b>
                <time className="fine" dateTime={v.at} title={"登錄於 " + v.recorded}>
                  {v.at.slice(0, 16).replace("T", " ")}
                </time>
              </div>
              {v.quantity !== undefined && (
                <div className="fine">
                  {v.pond && (
                    <>
                      <PondCode site={w.site} code={v.pond} /> ·{" "}
                    </>
                  )}
                  {fmt(v.quantity)} {w.unit}
                </div>
              )}
              <p>{v.detail}</p>
            </li>
          ))}
        </ol>
      </AutoHeight>
    </div>
  );
}

export function WorkThread({
  item,
  search,
  missing,
  exit,
}: {
  item: WorkItem;
  search: string;
  missing: boolean;
  exit: () => void;
}) {
  const { user, api, client, notice } = useApp();
  const w = item.start;
  const choices = allowedActions(item);
  const [stored, remember] = useWorkspaceState<WorkUpdate | undefined>("reply-" + w.id, undefined);
  const [initial] = useState(() => draft(item));
  const reply = stored ?? initial;
  const [open, show] = useState(true);
  const form = useId();
  const [empty, setEmpty] = useState(false);
  const canReply = !missing && writable(user, w.site) && choices.length > 0;
  const outdated = reply.version !== item.version;
  const refresh = () => client.invalidateQueries({ queryKey: ["logbook", w.site] });
  const post = useMutation({
    mutationFn: (step: WorkUpdate) => api.updateWork(w.id, step),
    onSuccess: async (r) => {
      await refresh();
      remember(undefined);
      show(false);
      notice(r.duplicate ? "已確認先前的回覆" : "已儲存場務回覆");
    },
    onError: refresh,
  });
  function change(patch: Partial<WorkUpdate>) {
    if (patch.detail !== undefined) setEmpty(false);
    remember({ ...reply, ...patch });
  }
  return (
    <Dialog
      drawer
      title={w.title}
      description={[sites[w.site], categories[w.kind], states[item.status]].join(" · ")}
      open={open}
      onOpenChange={show}
      busy={post.isPending}
      onExited={exit}
      footer={
        <>
          <Button disabled={post.isPending} onClick={() => show(false)}>
            {canReply && stored ? "保留草稿" : "關閉紀錄"}
          </Button>
          {canReply && (
            <Button
              variant={reply.action === "void" ? "danger" : "primary"}
              type="submit"
              form={form}
              loading={post.isPending}
              disabled={outdated}
            >
              儲存回覆
            </Button>
          )}
        </>
      }
    >
      <div className="stack work-thread">
        {missing && !post.isPending && (
          <p role="alert" className="alert">
            工作單已移出此月份。以下是開啟時的紀錄，請切換至開單月份查看最新狀態。
          </p>
        )}
        <WorkDetails item={item} exit={exit} />
        <WorkHistory item={item} search={search} />
        {canReply && (
          <form
            id={form}
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              if (post.isPending || outdated) return;
              const step = { ...reply, detail: reply.detail.trim(), at: timestamp(reply.at) };
              if (!step.detail) {
                setEmpty(true);
                return;
              }
              post.mutate(step);
            }}
          >
            <fieldset className="form-grid work-reply" disabled={post.isPending}>
              <ReplyFields
                item={item}
                reply={reply}
                choices={choices}
                outdated={outdated}
                change={change}
              />
            </fieldset>
            {empty && (
              <p role="alert" className="alert">
                請填寫回覆或核對結果。
              </p>
            )}
            {outdated && (
              <div role="alert" className="alert">
                工作單已有更新。核對現況後請重新選擇接續作業。
                <button
                  type="button"
                  className="inline-link"
                  onClick={() => {
                    post.reset();
                    remember({
                      ...draft(item),
                      detail: item.steps.some((x) => x.id === reply.id) ? "" : reply.detail,
                    });
                  }}
                >
                  已核對最新狀態
                </button>
              </div>
            )}
            {post.error && !outdated && (
              <p role="alert" className="alert">
                {post.error.message}
              </p>
            )}
          </form>
        )}
      </div>
    </Dialog>
  );
}
