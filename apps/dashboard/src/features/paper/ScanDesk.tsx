import { useRef, useState } from "react";
import {
  Camera,
  FileUp,
  Files,
  ScanLine,
  X,
  LoaderCircle,
  Scan,
  FileCheck2,
  FileText,
} from "lucide-react";
import { Button, Dialog } from "@ui";
import { completed, serial, titles } from "./common";
import type { Intake } from "./useIntake";
import { Review } from "./review/Review";
import "./scan-desk.css";

function PaperStack() {
  return (
    <svg className="sheet-stack" viewBox="0 0 196 144" fill="none" aria-hidden="true">
      <g className="sheet-back">
        <rect
          x="78"
          y="25"
          width="76"
          height="94"
          rx="5"
          fill="currentColor"
          opacity=".15"
          stroke="currentColor"
          strokeOpacity=".4"
        />
      </g>
      <g className="sheet-front">
        <rect
          x="54"
          y="17"
          width="78"
          height="103"
          rx="5"
          fill="var(--raised)"
          stroke="var(--border)"
        />
        <g fill="currentColor">
          <path d="M63 27h21v3H63zM63 34h33v2H63zM63 39h19v2H63z" />
          <path d="M108 27v14h14v-3h-11V27zm5 0h3v3h-3zm6 0h3v4h-3zm-6 6h5v3h-5zm7 0h2v2h-2z" />
        </g>
        {Array.from({ length: 6 }, (_, i) => (
          <g key={i} transform={`translate(63 ${49 + i * 10})`}>
            <path
              d="M0 0h60v10H0zM18 0v10m14-10v10m14-10v10"
              stroke="currentColor"
              strokeOpacity=".28"
              strokeWidth=".7"
            />
            <path d="M4 5h9" stroke="currentColor" opacity=".65" strokeWidth="1.35" />
          </g>
        ))}
      </g>
      <path
        d="M35 47V32q0-4 4-4h15m86 0h15q4 0 4 4v15M35 93v15q0 4 4 4h15m86 0h15q4 0 4-4V93"
        stroke="var(--muted)"
        strokeWidth="1.6"
      />
      <path className="paper-beam" d="M27 68h143" stroke="var(--brand)" strokeWidth="1.6" />
    </svg>
  );
}
export default function ScanDesk({ intake, archive }: { intake: Intake; archive: () => void }) {
  const { state, active } = intake;
  const pick = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [removing, ask] = useState(false);
  function ingest(files: FileList | null) {
    setDrag(false);
    if (files?.length) void intake.read(Array.from(files));
  }
  const actions = (
    <div className="scan-actions">
      <Button
        variant={active ? "secondary" : "primary"}
        onClick={() => pick.current?.click()}
        disabled={!!state.progress}
      >
        <FileUp size={16} />
        {active ? "繼續匯入" : "選取照片或 PDF"}
      </Button>
      <Button
        className="use-camera"
        onClick={() => camera.current?.click()}
        disabled={!!state.progress}
      >
        <Camera size={16} />
        拍攝紙單
      </Button>
      {!active && (
        <Button variant="ghost" onClick={archive}>
          <Files size={15} />
          手動回填
        </Button>
      )}
    </div>
  );
  return (
    <div
      className="scan-desk"
      data-dragging={drag || undefined}
      onDragOver={(e) => {
        e.preventDefault();
        if (!state.progress) setDrag(true);
      }}
      onDragLeave={(e) => {
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
          setDrag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        ingest(e.dataTransfer.files);
      }}
    >
      <input
        aria-label="匯入紙單檔案"
        type="file"
        multiple
        hidden
        ref={pick}
        accept="image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf"
        onChange={(e) => {
          ingest(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        aria-label="拍攝整張紙單"
        type="file"
        hidden
        ref={camera}
        accept="image/jpeg,image/png"
        capture="environment"
        onChange={(e) => {
          ingest(e.target.files);
          e.target.value = "";
        }}
      />
      {state.progress && (
        <div className="scan-progress">
          <LoaderCircle size={16} className="spin" />
          <output>{state.progress}</output>
          <Button size="sm" onClick={intake.stop}>
            停止辨識
          </Button>
        </div>
      )}
      {!!state.failures.length && (
        <div className="warning scan-failures" role="alert">
          <button type="button" aria-label="關閉辨識提醒" onClick={intake.dismiss}>
            <X size={16} />
          </button>
          {state.failures.map((m, i) => (
            <p key={i}>{m}</p>
          ))}
        </div>
      )}
      {active ? (
        <div className="review-stack">
          <div className="paper-toolbar scan-queue">
            <div className="scan-pages">
              {state.pages.map((p, i) => {
                const done = completed(p.form) === p.form.rows.length;
                const Icon = done ? FileCheck2 : p.scan ? ScanLine : FileText;
                return (
                  <button
                    type="button"
                    key={p.key}
                    title={p.source}
                    className={done ? "done" : undefined}
                    aria-pressed={active.key === p.key}
                    disabled={!!state.saving}
                    onClick={() => intake.select(p.key)}
                  >
                    <Icon size={15} />
                    {i + 1} · {titles[p.form.kind]} {serial(p.form.id)}
                  </button>
                );
              })}
            </div>
            {actions}
            <Button
              size="sm"
              variant="ghost"
              className="icon-btn"
              aria-label="移除核對頁"
              title="移除核對頁"
              disabled={!!state.saving}
              onClick={() => ask(true)}
            >
              <X size={17} />
            </Button>
          </div>
          <Review key={active.key} page={active} intake={intake} />
          <Dialog
            open={removing}
            onOpenChange={ask}
            title="移除這一張的核對內容？"
            description="這會清除暫存的圖片和未送出的讀值。原單與已入帳的紀錄都會保留。"
            footer={
              <>
                <Button onClick={() => ask(false)}>取消</Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    ask(false);
                    intake.remove();
                  }}
                >
                  移除此頁
                </Button>
              </>
            }
          >
            <p>
              {active.source}　{serial(active.key)}
            </p>
          </Dialog>
        </div>
      ) : (
        <div className="empty-scanner">
          <PaperStack />
          <h2>{drag ? "放開以開始辨識" : "把填好的紙單拖到這裡"}</h2>
          <p>拍下完整四角與右上角辨識碼，或匯入整疊掃描檔。</p>
          {actions}
          <span>JPEG、PNG 或 PDF，每次最多 20 頁</span>
          <footer>
            <Scan size={16} />
            只讀取本系統開立的紙單。圖片留在此裝置，核對後才送出資料。
          </footer>
        </div>
      )}
    </div>
  );
}
