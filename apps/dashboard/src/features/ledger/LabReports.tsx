import { useState, useRef } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@ui";
import { FileUp, Download, X } from "lucide-react";
import type { Event, LabReport } from "@/api/types";
import { useApp } from "@/app/context";
import { writable } from "@/lib/farm";
import { formatTime } from "@/lib/time";

export function ReportPicker({ file, choose }: { file?: File; choose: (f?: File) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  return (
    <div className="stack">
      <input
        type="file"
        hidden
        ref={picker}
        accept=".pdf,application/pdf"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          if (!/\.pdf$/i.test(f.name) || !f.size || f.size > 10 * 1024 * 1024) {
            setError("請選擇 10 MiB 以內的 PDF");
            return;
          }
          setError("");
          choose(f);
        }}
      />
      <div className="split">
        <Button size="sm" onClick={() => picker.current?.click()}>
          <FileUp size={16} /> {file ? "更換 PDF" : "附加報告 PDF"}
        </Button>
        {file ? (
          <Button variant="ghost" aria-label="移除待附報告" onClick={() => choose()}>
            <X size={16} />
          </Button>
        ) : (
          <small className="fine">上限 10 MiB</small>
        )}
      </div>
      {file && <span style={{ overflowWrap: "anywhere" }}>{file.name}</span>}
      {error && (
        <span role="alert" className="error">
          {error}
        </span>
      )}
    </div>
  );
}
export function LabReports({ event }: { event: Event }) {
  const { client, area, user, api } = useApp();
  const [file, pick] = useState<File>();
  const key = ["reports", event.id];
  const docs = useQuery({ queryKey: key, queryFn: ({ signal }) => api.reports(event.id, signal) });
  const attach = useMutation({
    mutationFn: (f: File) => api.attachReport(event.id, f),
    onSuccess: () => {
      pick(undefined);
      void client.invalidateQueries({ queryKey: key });
    },
  });
  const download = useMutation({
    mutationFn: async (r: LabReport) => {
      const url = URL.createObjectURL(await api.report(r.id));
      const a = document.createElement("a");
      a.href = url;
      a.download = r.filename;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    },
  });
  const error = docs.error || attach.error || download.error;
  return (
    <section className="stack" aria-label="送檢文件">
      <strong>送檢文件</strong>
      {docs.data?.map((r) => (
        <div key={r.id}>
          <button
            className="inline-link"
            type="button"
            onClick={() => download.mutate(r)}
            disabled={download.isPending}
          >
            <Download size={16} />
            <span style={{ overflowWrap: "anywhere" }}>{r.filename}</span>
          </button>
          <div className="fine">
            {event.id !== r.eventId ? "前版 · " : ""}
            {r.uploadedBy} · {formatTime(r.uploadedAt)}
          </div>
        </div>
      ))}
      {area === "work" && writable(user, event.site) && !event.replacedBy && (
        <fieldset
          disabled={attach.isPending}
          className="stack"
          style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
        >
          <ReportPicker
            file={file}
            choose={(f) => {
              attach.reset();
              pick(f);
            }}
          />
          {file && (
            <Button onClick={() => attach.mutate(file)}>
              {attach.isPending ? "上傳中" : "上傳報告"}
            </Button>
          )}
        </fieldset>
      )}
      {error && (
        <span role="alert" className="error">
          {error.message}
        </span>
      )}
    </section>
  );
}
