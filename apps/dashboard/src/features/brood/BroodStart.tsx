import { PageTitle } from "@/app/HeaderActions";
import { useState } from "react";
import { ClipboardCheck, Tag, ArrowRight } from "lucide-react";
import { useApp } from "@/app/context";
import { useSteps } from "@/components/HistoricalLedger";
import { CycleStartButton } from "@/components/CycleStartButton";
import { PondCode } from "@/components/PondCode";
import { SearchBox, Segments } from "@/components/FarmControls";
import { labelBatch, references } from "../workflow/inventoryReview";
import "./editor.css";

function latestBatches(steps: ReturnType<typeof references>, code: string) {
  const batches = new Map<string, Set<string>>();
  for (const step of steps) {
    const title = labelBatch(step.batch, step.family, step);
    const entries = batches.get(title) ?? new Set<string>();
    const amount = /\d/.test(step.amount)
      ? step.amount
      : [step.amount, "尾數未記"].filter(Boolean).join(" · ");
    entries.add([step.origin === code ? "移出" : step.kind, amount].join(" "));
    batches.set(title, entries);
  }
  return Array.from(batches, ([title, entries]) => (
    <div key={title}>
      {title}
      <small>
        {steps[0].day} · {[...entries].join("、")}
      </small>
    </div>
  ));
}

export function BroodStart({ embedded }: { embedded: boolean }) {
  const { board } = useApp();
  const history = useSteps();
  const [term, search] = useState("");
  const [zone, choose] = useState<"M" | "MT" | "all">(
    board.ponds.some((p) => p.site === "annan" && p.pendingInventory && /^M\d/.test(p.code))
      ? "M"
      : "all",
  );
  const list = board.ponds
    .filter(
      (p) =>
        p.site === "annan" &&
        p.pendingInventory &&
        !p.code.startsWith("SP") &&
        (zone === "all" || (zone === "M" ? /^M\d/.test(p.code) : p.code.startsWith("MT"))),
    )
    .map((pond) => {
      const rows = references(history.data ?? [], pond.code);
      return { pond, steps: rows.filter((row) => row.day === rows[0]?.day) };
    })
    .filter(({ pond, steps }) =>
      [pond.code, pond.zone, ...steps.flatMap((step) => [step.family, step.batch])]
        .join(" ")
        .toLowerCase()
        .includes(term.trim().toLowerCase()),
    );
  return (
    <section className="brood-start">
      {!embedded && <PageTitle>種蝦與繁殖</PageTitle>}
      <div className="tag-steps">
        <strong>
          <ClipboardCheck size={17} /> 核對來源缸
        </strong>
        <ArrowRight size={15} />
        <span>
          <Tag size={17} /> 上眼標
        </span>
      </div>
      <p className="fine">還沒有可標記的在池群體。先核對現場批次與尾數，才能把個體連到來源。</p>
      <div className="tag-filter">
        <Segments
          name="來源區域"
          value={zone}
          choose={choose}
          indicator="capsule"
          items={[
            { value: "M", label: "催熟" },
            { value: "MT", label: "肥育" },
            { value: "all", label: "全部" },
          ]}
        />
        <SearchBox value={term} onChange={search} placeholder="搜尋缸號或家系" />
      </div>
      {!list.length && <p>此區沒有符合的待盤點缸，請切換區域或清除搜尋。</p>}
      {list.map(({ pond, steps }) => (
        <div key={pond.code} className="tag-origin">
          <strong>
            <PondCode site="annan" code={pond.code} />
          </strong>
          <div>
            {steps.length ? (
              latestBatches(steps, pond.code)
            ) : (
              <>
                {pond.zone}
                <small>
                  {history.isPending
                    ? "讀取紀錄中"
                    : history.error
                      ? "無法取得歷史紀錄"
                      : "尚無可核對的批次"}
                </small>
              </>
            )}
          </div>
          <CycleStartButton code={pond.code} inventory="盤點" />
        </div>
      ))}
    </section>
  );
}
