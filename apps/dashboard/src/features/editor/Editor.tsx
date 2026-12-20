import { actions } from "@/lib/workflow";
import { siteVersions } from "@/features/rounds/references";
import { applyReference, changeFeedDay, feedReference } from "./dailyFeed";
import { today } from "@/lib/time";
import { available } from "@/lib/workflow";
import { useState, useId, useRef } from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  ClipboardPenLine,
  Droplets,
  FlaskConical,
  Layers,
  Microscope,
  Pipette,
  PackageOpen,
  Scale,
  Shrimp,
  Utensils,
  Waves,
  ArrowLeft,
  AlertTriangle,
} from "lucide-react";
import { Button, Dialog, Field } from "@ui";
import { ApiError } from "@/api/client";
import { useApp, type EditRequest, type EditorKind } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { sites, statusNames, writable } from "@/lib/farm";
import { ActivityTime } from "./ActivityTime";
import { isZeroReceipt } from "@/features/exchange/shipment";
import { newDraft, serialize, type Draft } from "./draft";
import { FeedTime } from "./FeedTime";
import { OperationFields } from "./OperationFields";
import "./editor.css";

const operations = {
  water: { name: "水質量測", Icon: Droplets },
  additive: { name: "添加劑用量", Icon: Pipette },
  feed: { name: "投餵紀錄", Icon: Utensils },
  sample: { name: "抽樣秤重", Icon: Scale },
  check: { name: "蝦苗鏡檢", Icon: Microscope },
  journal: { name: "池誌與交班", Icon: ClipboardPenLine },
  lab: { name: "送檢紀錄", Icon: FlaskConical },
  stock: { name: "放養新批次", Icon: Shrimp },
  move: { name: "分缸與移出", Icon: ArrowLeftRight },
  harvest: { name: "間捕與收成", Icon: PackageOpen },
  lifecycle: { name: "池況與清池", Icon: Layers },
  receive: { name: "跨場簽收", Icon: Waves },
};
type Props = { request: EditRequest; close: () => void };
export default function Editor({ request, close }: Props) {
  const [open, setOpen] = useState(true);
  const [kind, setKind] = useState(request.kind);
  const [pond, setPond] = useState(request.pond);
  const { board, user } = useApp();
  const changeable = !request.assignment && !request.event && !request.shipment && !request.feedDay;
  const title = kind
    ? (request.event ? "更正 · " : "") +
      (request.assignment === "checklist" || request.event?.data.observation?.journal?.inspection
        ? "肥育巡檢"
        : request.assignment &&
            ["close", "retain", "send", "move", "stock", "restock"].includes(request.assignment)
          ? actions[request.assignment]
          : operations[kind].name)
    : "新增紀錄";
  const description = request.shipment
    ? sites[request.shipment.target]
    : "" + sites[pond.site] + " · " + pond.zone + " · " + pond.code;
  const [pending, setPending] = useState(false);
  const id = useId();
  const [drafts] = useWorkspaceState<Record<string, Draft>>("editorDrafts", {});
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={title}
      description={description}
      busy={pending}
      onExited={close}
      footer={
        kind ? (
          <>
            {changeable && (
              <Button
                size="sm"
                variant="ghost"
                className="footer-back"
                disabled={pending}
                onClick={() => setKind(undefined)}
              >
                <ArrowLeft size={16} />
                作業
              </Button>
            )}
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              取消
            </Button>
            <Button form={id} type="submit" variant="primary" loading={pending}>
              {request.event ? "儲存更正" : kind === "receive" ? "確認簽收" : "儲存紀錄"}
            </Button>
          </>
        ) : undefined
      }
      wide={kind === "feed" || kind === "move" || kind === "receive"}
    >
      {kind && writable(user, pond.site) ? (
        <RecordForm
          key={kind + pond.code}
          kind={kind}
          request={{ ...request, pond }}
          close={() => setOpen(false)}
          setBusy={setPending}
          id={id}
        />
      ) : (
        <div className="stack">
          <Field label="登記池缸">
            <select
              value={pond.code}
              onChange={(e) => {
                const p = board.ponds.find(
                  (v) => v.site === pond.site && v.code === e.target.value,
                );
                if (p) setPond(p);
              }}
            >
              {board.ponds
                .filter((p) => p.site === pond.site)
                .map((p) => (
                  <option value={p.code} key={p.code}>
                    {p.code} · {p.zone} · {statusNames[p.status]}
                  </option>
                ))}
            </select>
          </Field>
          <div className="op-picker">
            {available(pond).map((k) => {
              const { name, Icon } = operations[k];
              return (
                <button key={k} type="button" onClick={() => setKind(k)}>
                  <Icon size={20} />
                  {name}
                  {drafts[slotFor({ pond }, k)] && <small>草稿</small>}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </Dialog>
  );
}
function slotFor(req: EditRequest, kind: EditorKind) {
  return [
    req.pond.site,
    req.shipment ? "" : req.pond.code,
    kind,
    req.send
      ? "send"
      : ["close", "retain", "checklist", "move"].includes(req.assignment ?? "")
        ? req.assignment
        : req.journalKind || "",
    req.event?.id ?? req.shipment?.id ?? req.feedDay ?? req.journalDate ?? "",
  ].join("/");
}
function RecordForm({
  request,
  kind,
  close,
  setBusy,
  id,
}: Props & { kind: EditorKind; setBusy: (v: boolean) => void; id: string }) {
  const { save, board, queries, inspect } = useApp();
  const [drafts, setDrafts] = useWorkspaceState<Record<string, Draft>>("editorDrafts", {});
  const slot = slotFor(request, kind);
  const [initial, setInitial] = useState(() => drafts[slot] ?? newDraft(request, kind));
  const [restored, setRestored] = useState(Boolean(drafts[slot]));
  const [problem, setProblem] = useState("");
  const [conflict, setConflict] = useState(false);
  const banner = useRef<HTMLDivElement>(null);
  const mutation = useMutation({
    mutationFn: ({ entry, command }: ReturnType<typeof serialize>) => save(entry, command),
  });
  const forget = () =>
    setDrafts((all) => {
      const copy = { ...all };
      delete copy[slot];
      return copy;
    });
  const cache = (value: Draft) => setDrafts((all) => ({ ...all, [slot]: value }));
  const form = useForm({
    defaultValues: initial,

    onSubmit: async ({ value }) => {
      setProblem("");
      setBusy(true);
      setConflict(false);
      try {
        if (ref.existing) throw new Error("本日已有投料量，請核對原單。");
        const command = serialize(kind, applyReference(value, ref), request, board);
        await mutation.mutateAsync(command);
        forget();
        close();
      } catch (e) {
        cache(value);
        setConflict(e instanceof ApiError && e.status === 409);
        setProblem(e instanceof Error ? e.message : "未完成送出，請核對資料");
        requestAnimationFrame(() => banner.current?.scrollIntoView({ block: "nearest" }));
      } finally {
        setBusy(false);
      }
    },
  });
  const draft = useStore(form.store, (s) => s.values);
  const busy = useStore(form.store, (s) => s.isSubmitting);
  const daily = kind === "feed" && request.pond.site === "hualien" && !request.event;
  const day = draft.when.slice(0, 10);
  const refs = useQuery({
    ...queries.roundReferences(
      request.pond.site,
      day,
      daily ? siteVersions(board, request.pond.site) : "",
    ),
    enabled: daily && day.length === 10 && day <= today() && day >= "1900-01-01",
  });
  const catalog = useQuery({ ...queries.materials(request.pond.site), enabled: daily });
  const ref = daily ? feedReference(draft, refs.data, catalog.data) : {};
  const displayed = applyReference(draft, ref);
  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    const lines = daily && key === "when" ? changeFeedDay(draft, value as string) : draft.lines;
    if (lines !== draft.lines) form.setFieldValue("lines", lines);
    cache({ ...draft, lines, [key]: value });
    if (key === "values") form.setFieldValue("values", value as Draft["values"]);
    if (key === "when") form.setFieldValue("when", value as string);
    if (key === "lines") form.setFieldValue("lines", value as Draft["lines"]);
    if (key === "stages") form.setFieldValue("stages", value as Draft["stages"]);
    if (key === "destinations") form.setFieldValue("destinations", value as Draft["destinations"]);
  }
  function reset() {
    forget();
    setRestored(false);
    setProblem("");
    setConflict(false);
    const next = newDraft({ ...request, pond: current ?? request.pond }, kind);
    setInitial(next);
    form.reset(next);
  }
  const current = board.ponds.find(
    (p) => p.site === draft.entry.site && p.code === draft.entry.pond,
  );
  const periodChanged = kind !== "receive" && current?.cycleId !== draft.entry.cycleId;
  const hasDestinations =
    (kind === "receive" && !isZeroReceipt(draft.values.received)) ||
    (kind === "move" && !["loss", "send"].includes(draft.values.reason));
  const updatedDestinations = hasDestinations
    ? draft.destinations.filter(
        (d) =>
          d.pond &&
          board.ponds.find((p) => p.site === draft.entry.site && p.code === d.pond)?.version !==
            d.version,
      )
    : [];
  const outdated =
    (current?.version !== draft.entry.version && kind !== "receive") ||
    updatedDestinations.length > 0;
  function review() {
    if ((!current && kind !== "receive") || periodChanged) return;
    const latest = {
      ...draft,
      entry: { ...draft.entry, version: current?.version ?? 0, id: crypto.randomUUID() },
      destinations: draft.destinations.map((d) => ({
        ...d,
        version:
          board.ponds.find((p) => p.site === draft.entry.site && p.code === d.pond)?.version ?? 0,
      })),
    };
    setInitial(latest);
    form.reset(latest);
    cache(latest);
    setConflict(false);
    setProblem("");
  }
  const isolated = !!request.event || (kind === "move" && draft.values.reason === "loss");

  return (
    <form
      id={id}
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!form.state.isSubmitting) void form.handleSubmit();
      }}
    >
      <fieldset disabled={busy} className="form-grid editor-fields">
        {restored && (
          <div className="hint split span">
            {kind === "receive" ? "已恢復這張交接單的草稿" : "已恢復此池草稿"}
            <button className="inline-link" type="button" onClick={reset}>
              清空重填
            </button>
          </div>
        )}
        {request.feedDay ? (
          <FeedTime
            day={request.feedDay}
            value={draft.when}
            allowOvernight={request.pond.site === "annan"}
            change={(v) => change("when", v)}
          />
        ) : (
          <ActivityTime
            value={draft.when}
            latestAt={
              ["stock", "harvest", "move", "lifecycle"].includes(kind) &&
              draft.values.action !== "enable"
                ? current?.latestAt
                : undefined
            }
            change={(value) => change("when", value)}
          />
        )}
        {ref.existing && (
          <div className="span hint split">
            <span>本日已登記投料量</span>
            <button
              type="button"
              className="inline-link"
              onClick={() => {
                if (ref.existing) {
                  inspect(ref.existing);
                  close();
                }
              }}
            >
              核對原單
            </button>
          </div>
        )}
        {ref.mixed && <p className="span hint">本月有多個料號，請核對各品項用量。</p>}
        <OperationFields
          draft={displayed}
          kind={kind}
          request={{ ...request, pond: current ?? request.pond }}
          change={change}
        />
        <Field
          label={
            request.event
              ? "更正原因"
              : kind === "move" && draft.values.reason === "loss"
                ? "減損原因"
                : "備註"
          }
          required={isolated}
          className="span"
        >
          <input
            type="text"
            maxLength={1000}
            value={draft.values.note ?? ""}
            required={isolated}
            onChange={(e) => change("values", { ...draft.values, note: e.target.value })}
          />
        </Field>
      </fieldset>
      {(problem || outdated) && (
        <div className="alert" ref={banner} role="alert">
          <AlertTriangle size={15} /> {problem || "此池已有更新，請核對內容。"}
          {updatedDestinations.length > 0 && (
            <p>
              目的池已更新，請重新確認 {updatedDestinations.map((row) => row.pond).join("、")}{" "}
              的池況。
            </p>
          )}
          {outdated && !periodChanged && (
            <div>
              <button type="button" className="inline-link" onClick={review}>
                已核對，使用最新版本
              </button>
            </div>
          )}
          {conflict && !outdated && <p>請至作業紀錄確認最新內容，這份草稿已保留。</p>}
          {periodChanged && <p>此池已換期，請返回總覽重新選擇。</p>}
        </div>
      )}
    </form>
  );
}
