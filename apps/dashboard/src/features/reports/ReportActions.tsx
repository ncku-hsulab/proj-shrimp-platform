import { Download, FileJson, FileSpreadsheet } from "lucide-react";
import { Button } from "@ui";
import type { Detail, Pond } from "@/api/types";
import { useApp } from "@/app/context";
import { useFileExport } from "@/components/WorkbookButton";
import { saveCsv, saveJson } from "@/lib/download";

type Props = { detail?: Detail; pond: Pond; month: string; title: string };
type Format = "json" | "xlsx" | "csv";

export function ReportActions({ detail, pond, month, title }: Props) {
  const { api, user } = useApp();
  const cycle = detail?.current;
  const { running, run } = useFileExport([pond.site, pond.code, cycle, month].join("/"));
  const enabled = cycle && detail.cycles.some((period) => period.id === cycle) && !running;
  function submit(format: Format) {
    if (!enabled || !cycle) return;
    void run(format, async (signal) => {
      const { loadReport, reportSheets, reportCsv } = await import("./exports");
      signal.throwIfAborted();
      const report = await loadReport(api, pond, cycle, month, user.demo, signal);
      signal.throwIfAborted();
      if (format === "json") {
        saveJson(title, report);
        return;
      }
      const sheets = reportSheets(report);
      if (format === "csv") saveCsv(title, reportCsv(sheets));
      else {
        const { saveWorkbook } = await import("@/lib/workbook");
        await saveWorkbook(title, sheets, signal);
      }
    });
  }
  return (
    <>
      <Button disabled={!enabled} loading={running === "json"} onClick={() => submit("json")}>
        <FileJson size={16} />
        JSON
      </Button>
      <Button disabled={!enabled} loading={running === "xlsx"} onClick={() => submit("xlsx")}>
        <FileSpreadsheet size={16} />
        Excel
      </Button>
      <Button
        variant="primary"
        disabled={!enabled}
        loading={running === "csv"}
        onClick={() => submit("csv")}
      >
        <Download size={16} />
        下載 CSV
      </Button>
    </>
  );
}
