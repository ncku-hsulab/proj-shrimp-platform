import { useEffect, useRef, useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@ui";
import type { Cell } from "@/lib/download";
import { useApp } from "@/app/context";

type Sheet = { name: string; rows: Cell[][] };

// One active download per set of report controls. Switching pond, cycle, month
// or login cancels the request, including a delayed workbook encoder import.
export function useFileExport(scope: string) {
  const { api, notice } = useApp();
  const [running, setRunning] = useState<string>();
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), [scope]);

  async function run(format: string, download: (signal: AbortSignal) => Promise<void>) {
    if (pending.current) return;
    const request = new AbortController();
    pending.current = request;
    const signal = AbortSignal.any([api.signal(), request.signal]);
    setRunning(format);
    try {
      await download(signal);
    } catch (error) {
      if (!signal.aborted) notice(error instanceof Error ? error.message : "無法匯出檔案", "error");
    } finally {
      request.abort();
      pending.current = null;
      setRunning(undefined);
    }
  }
  return { running, run };
}

export function WorkbookButton({
  name,
  disabled,
  sheets,
}: {
  name: string;
  disabled?: boolean;
  sheets: () => Sheet[];
}) {
  const { running, run } = useFileExport(name);
  function exportFile() {
    return run("xlsx", async (signal) => {
      const { saveWorkbook } = await import("@/lib/workbook");
      signal.throwIfAborted();
      await saveWorkbook(name, sheets(), signal);
    });
  }
  return (
    <Button
      className="condense"
      title="Excel"
      loading={!!running}
      disabled={disabled}
      onClick={exportFile}
    >
      <FileSpreadsheet size={16} />
      <span>Excel</span>
    </Button>
  );
}
