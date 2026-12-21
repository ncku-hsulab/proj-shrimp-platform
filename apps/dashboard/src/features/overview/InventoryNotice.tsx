import { ArrowUpRight } from "lucide-react";
import type { Pond } from "@/api/types";
import { CycleStartButton } from "@/components/CycleStartButton";
import { useSteps } from "@/components/HistoricalLedger";
import { useJump } from "@/hooks/useJump";
import { useInventoryEvidence } from "../workflow/useInventoryEvidence";
import { references, labelBatch, sourceHints } from "../workflow/inventoryReview";

export function InventoryNotice({ pond, preview }: { pond: Pond; preview: boolean }) {
  const jump = useJump();
  const history = useSteps();
  const archive = useInventoryEvidence(pond.code);
  const rows = references(history.data ?? [], pond.code);
  const latest = rows.filter((r) => r.day === rows[0].day);
  const { vacant, estimate, amounts } = sourceHints(archive.data ?? [], rows[0]?.day ?? "");
  return (
    <section className="inventory-notice">
      <div className="split">
        <h3>上次紀錄</h3>
        <button type="button" className="inline-link" onClick={() => jump.report(pond)}>
          歷史池段 <ArrowUpRight size={14} />
        </button>
      </div>
      {history.isLoading || archive.isLoading ? (
        <p>讀取原表中…</p>
      ) : vacant ? (
        <strong>
          {vacant.day} · {vacant.kind === "月報池況" ? "月報列為空池" : "有收成紀錄，餘量未確認"}
        </strong>
      ) : (
        <>
          {latest.map((r) => (
            <div key={[r.source, r.batch, r.pond].join("/")}>
              <strong>{labelBatch(r.batch, r.family, r)}</strong>
              <p>
                {r.day} ·{" "}
                {r.origin === pond.code
                  ? "移出至 " + (r.pond || "外場")
                  : r.origin
                    ? "從 " + r.origin + " 移入"
                    : r.kind}{" "}
                {r.amount}
              </p>
            </div>
          ))}
          {estimate && (
            <p>
              {estimate.day} · 原表估計 {amounts.map(([, n]) => n).join(" ／ ")} 尾
            </p>
          )}
          {!latest.length && !estimate && <p>尚無可對應本池的批次。</p>}
        </>
      )}
      {!preview && <CycleStartButton code={pond.code} inventory="確認本池現況" />}
    </section>
  );
}
