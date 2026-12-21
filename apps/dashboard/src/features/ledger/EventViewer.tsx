import { PondCode } from "@/components/PondCode";
import { Fragment, useState } from "react";
import { Button, Dialog } from "@ui";
import { ArrowUpRight, FilePenLine } from "lucide-react";
import type { Event } from "@/api/types";
import { useApp, type EditorKind } from "@/app/context";
import { useJump } from "@/hooks/useJump";
import { getBatch, kinds, sites, writable } from "@/lib/farm";
import { serial } from "../paper/common";
import { LabReports } from "./LabReports";
import { Photos } from "./Photos";
import { details } from "./details";

export default function EventViewer({ event: e, close }: { event: Event; close: () => void }) {
  const { area, board, user, edit, site } = useApp();
  const [open, setOpen] = useState(true);
  const jump = useJump();
  const pond = board.ponds.find((p) => p.site === e.site && p.code === e.pond);
  const batch = getBatch(board, e.batchId);
  const correctable =
    pond &&
    pond.site === site &&
    pond.cycleId === e.cycleId &&
    (e.data.observation || e.data.lab) &&
    !e.replacedBy &&
    e.source === "manual" &&
    area === "work" &&
    writable(user, e.site);
  const entries = details(e);
  const visit = (action: () => void) => {
    close();
    action();
  };
  return (
    <Dialog
      textSizeControl
      title={kinds[e.kind] + "紀錄"}
      open={open}
      onOpenChange={setOpen}
      onExited={close}
      description={
        sites[e.site] + " · " + (e.pond || "零實收") + " · " + e.at.slice(0, 16).replace("T", " ")
      }
      footer={
        <>
          {correctable && (
            <Button
              className="footer-back"
              onClick={() => edit({ pond, kind: e.kind as EditorKind, event: e })}
            >
              <FilePenLine size={15} />
              {e.kind === "lab" ? "補登報告" : "更正紀錄"}
            </Button>
          )}
          <Button variant="primary" onClick={() => setOpen(false)}>
            完成
          </Button>
        </>
      }
    >
      <div className="stack">
        {e.replacedBy && (
          <div className="warning">這是已被更正的版本。目前統計只採用更正後資料。</div>
        )}
        {e.supersedes && (
          <div className="hint">這是更正紀錄。作業紀錄勾選「含更正前版本」可查閱原始值。</div>
        )}
        <dl className="definition">
          {pond && (
            <>
              <dt>原始池位</dt>
              <dd>
                {e.cycleId ? (
                  <button
                    type="button"
                    className="inline-link"
                    onClick={() => visit(() => jump.report(pond, e.cycleId))}
                  >
                    <PondCode code={e.pond} /> · 池期報表 <ArrowUpRight size={15} />
                  </button>
                ) : (
                  <>
                    <PondCode code={e.pond} /> · 未綁定池期
                  </>
                )}
              </dd>
            </>
          )}
          {pond && !e.replacedBy && (
            <>
              <dt>當時全場</dt>
              <dd>
                <button
                  className="inline-link"
                  type="button"
                  onClick={() => visit(() => jump.snapshot(pond, e.at))}
                >
                  回看 {e.at.slice(11, 19)} 的場況 <ArrowUpRight size={15} />
                </button>
              </dd>
            </>
          )}
          {batch && e.batchId ? (
            <>
              <dt>批次</dt>
              <dd>
                <button
                  type="button"
                  className="inline-link"
                  onClick={() => visit(() => jump.batch(batch.id ?? ""))}
                >
                  {batch.name}
                  <ArrowUpRight size={14} />
                </button>
              </dd>
            </>
          ) : null}
          {e.paperId && (
            <>
              <dt>紙單回填</dt>
              <dd>
                <button
                  className="inline-link"
                  type="button"
                  onClick={() => visit(() => jump.records({ site: e.site, search: e.paperId }))}
                >
                  {serial(e.paperId)}
                  {e.paperIndex !== undefined && " · 第 " + (e.paperIndex + 1) + " 列"} · 查同單{" "}
                  <ArrowUpRight size={15} />
                </button>
              </dd>
            </>
          )}
          {entries.map(([key, value], i) => (
            <Fragment key={key + i}>
              <dt>{key}</dt>
              <dd>{value}</dd>
            </Fragment>
          ))}
        </dl>
        {e.kind === "lab" && <LabReports event={e} />}
        <Photos event={e} />
        <div className="audit-line">
          <span>
            {e.source === "sensor" ? "感測器" : "登記人"} · {e.actor}
          </span>
          <span>登錄於 {e.recorded.slice(0, 19).replace("T", " ")}</span>
        </div>
        <details className="fine">
          <summary>識別碼與修訂關聯</summary>
          <div className="code-lines">
            <p>作業 {e.id}</p>
            {e.paperId && <p>紙單 {e.paperId}</p>}
            {e.cycleId && <p>池期 {e.cycleId}</p>}
            {e.supersedes && <p>原紀錄 {e.supersedes}</p>}
            {e.replacedBy && <p>由此筆取代 {e.replacedBy}</p>}
          </div>
        </details>
      </div>
    </Dialog>
  );
}
