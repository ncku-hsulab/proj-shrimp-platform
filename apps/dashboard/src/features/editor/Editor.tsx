import { useQuery } from "@tanstack/react-query";
import { isAdditive } from "../materials/catalog";
import { actions, available } from "@/lib/workflow";
import { TaskMark, isFrequent } from "./TaskMark";
import { useEffect, useRef, useState, useId } from "react";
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
  ArrowRight,
} from "lucide-react";
import { AutoHeight, Selector, Button, Dialog, useDialogStep } from "@ui";
import { useApp, type EditRequest, type EditorKind } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { sites, statusNames, writable } from "@/lib/farm";
import { isInspection, type Draft } from "./draft";
import { RecordForm } from "./RecordForm";
import { slotFor } from "./draftRevision";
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
  const [kind, setKind] = useDialogStep<EditorKind>(request.kind);
  const [pond, setPond] = useState(request.pond);
  const { board, user, queries, select } = useApp();
  const catalog = useQuery({ ...queries.materials(pond.site), enabled: kind === "additive" });
  const setup =
    kind === "additive" &&
    !request.event &&
    !catalog.data?.items.some(({ item }) => item.active && isAdditive(item));
  const changeable = !request.assignment && !request.event && !request.shipment && !request.feedDay;
  const title = kind
    ? (request.event ? "更正 · " : "") +
      (isInspection(request)
        ? "肥育巡檢"
        : request.assignment &&
            ["close", "retain", "send", "move", "stock", "restock"].includes(request.assignment)
          ? actions[request.assignment]
          : operations[kind].name)
    : "新增紀錄";
  const description = request.shipment
    ? sites[request.shipment.target]
    : sites[pond.site] + " · " + pond.zone + " · " + pond.code;
  const [pending, setPending] = useState(false);
  const id = useId();
  // Keep the sheet in place between ponds. Only the form inside is replaced.
  const [visited, visit] = useState<string[]>([]);
  const continuing = useRef(false);
  const next = request.queue
    ?.filter((code) => code !== pond.code && !visited.includes(code))
    .map((code) => board.ponds.find((p) => p.site === pond.site && p.code === code))
    .find((p) => !!p);
  function finish() {
    if (!continuing.current || !next) return setOpen(false);
    continuing.current = false;
    visit([...visited, pond.code]);
    select(next.site, next.code);
    setPond(next);
  }
  useEffect(() => {
    if (!visited.length) return;
    const fields = document
      .getElementById(id)
      ?.querySelectorAll<HTMLElement>(
        "input:enabled:not([type=hidden], [type=checkbox], [hidden])",
      );
    // Custom controls keep a form value in an input without a box.
    [...(fields ?? [])].find((el) => el.getClientRects().length)?.focus({ preventScroll: true });
  }, [id, visited.length]);
  const [drafts] = useWorkspaceState<Record<string, Draft>>("editorDrafts", {});
  return (
    <Dialog
      textSizeControl
      open={open}
      onOpenChange={setOpen}
      title={title}
      description={kind ? description : sites[pond.site]}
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
                onClick={(e) => setKind(undefined, e.currentTarget)}
              >
                <ArrowLeft size={16} />
                作業
              </Button>
            )}
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              取消
            </Button>
            {next && !setup && (
              <Button
                className="save-next"
                disabled={pending}
                onClick={() => {
                  const form = document.getElementById(id);
                  if (!(form instanceof HTMLFormElement)) return;
                  continuing.current = true;
                  form.requestSubmit();
                }}
              >
                儲存，接 {next.code}
                <ArrowRight size={16} aria-hidden />
              </Button>
            )}
            {!setup && (
              <Button
                form={id}
                type="submit"
                variant="primary"
                loading={pending}
                onClick={() => (continuing.current = false)}
              >
                {request.event ? "儲存更正" : kind === "receive" ? "確認簽收" : "儲存紀錄"}
              </Button>
            )}
          </>
        ) : undefined
      }
      wide={
        !!kind && ["move", "receive", "journal", "lab", "check", "feed", "additive"].includes(kind)
      }
    >
      {kind && writable(user, pond.site) ? (
        <RecordForm
          key={kind + pond.code}
          kind={kind}
          request={{ ...request, pond }}
          close={finish}
          setBusy={setPending}
          id={id}
        />
      ) : (
        <div className="stack">
          <div className="op-pond">
            <Selector
              aria-label="登記池缸"
              value={pond.code}
              onValueChange={(nextChoice) => {
                const p = board.ponds.find((v) => v.site === pond.site && v.code === nextChoice);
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
            </Selector>
          </div>
          <AutoHeight className="op-availability">
            <div key={pond.status} className="stack op-groups">
              {[true, false].map((common) => {
                const choices = available(pond).filter(
                  (k) => (pond.status === "active" && isFrequent(k)) === common,
                );
                if (!choices.length) return null;
                return (
                  <div key={String(common)} className={common ? "op-picker" : "op-list"}>
                    {choices.map((k) => {
                      const { name, Icon } = operations[k];
                      return (
                        <button
                          key={k}
                          type="button"
                          data-step={k}
                          onClick={(e) => setKind(k, e.currentTarget)}
                        >
                          {common && isFrequent(k) ? (
                            <TaskMark task={k} />
                          ) : (
                            <Icon size={20} aria-hidden />
                          )}
                          <span>{name}</span>
                          {drafts[slotFor({ pond }, k)] && <small>草稿</small>}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </AutoHeight>
        </div>
      )}
    </Dialog>
  );
}
