import { useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@ui";
import type { Cell } from "@/lib/download";
import { useApp } from "@/app/context";

type Sheet = { name: string; rows: Cell[][] };
export function WorkbookButton({
  name,
  disabled,
  sheets,
}: {
  name: string;
  disabled?: boolean;
  sheets: () => Sheet[];
}) {
  const { notice } = useApp();
  const [running, setRunning] = useState(false);
  async function exportFile() {
    if (running) return;
    setRunning(true);
    try {
      const { saveWorkbook } = await import("@/lib/workbook");
      await saveWorkbook(name, sheets());
    } catch (e) {
      notice(e instanceof Error ? e.message : "無法匯出工作簿");
    } finally {
      setRunning(false);
    }
  }
  return (
    <Button loading={running} disabled={disabled} onClick={exportFile}>
      <FileSpreadsheet size={16} />
      Excel
    </Button>
  );
}
