import { useState, type ReactNode } from "react";
import { Button, Dialog } from "@ui";
import type { Site } from "@/api/client";
import { MaterialField } from "@/features/materials/MaterialField";
import type { Fields } from "./draft";
import { Amount } from "./Quantity";
import { clearedAmounts, reviewPortionChange } from "./quantity";

export function Portion({
  site,
  historical,
  row,
  edit,
  additive = false,
  pond,
  setup,
  stopped = false,
  picker,
}: {
  site: Site;
  historical: boolean;
  row: Fields;
  edit: (changes: Fields) => void;
  additive?: boolean;
  pond?: string;
  setup?: boolean;
  stopped?: boolean;
  picker?: (choose: (patch: Fields) => void) => ReactNode;
}) {
  const [pending, confirm] = useState<ReturnType<typeof reviewPortionChange>>();
  function request(change: Fields) {
    const review = reviewPortionChange(row, change, additive);
    if (review) confirm(review);
    else edit(change);
  }
  function apply(clearAmounts: boolean) {
    if (!pending) return;
    edit(clearAmounts ? { ...pending.patch, ...clearedAmounts(row) } : pending.patch);
    confirm(undefined);
  }
  const newUnit = pending?.patch.unit ?? row.unit;
  const sameUnit = newUnit === row.unit;
  const lotOnly = pending && !pending.reviewAmounts;
  const title = lotOnly ? "更換添加劑？" : sameUnit ? "換料後保留用量？" : "單位改為 " + newUnit;
  const entries = additive
    ? [["添加量", row.amount]]
    : [
        ["實投", row.offered],
        ["原訂", row.planned],
        ["殘餌", row.residual],
      ];
  return (
    <>
      {picker ? (
        picker(request)
      ) : (
        <MaterialField
          site={site}
          pond={pond}
          historical={historical}
          label={additive ? "添加劑" : "料號或名稱"}
          kind={additive ? "additive" : "feed"}
          values={row}
          required={!stopped}
          update={(patch) =>
            request(additive ? patch : { ...patch, manual: "true", sampleDay: "", sampleAt: "" })
          }
        />
      )}
      {!setup && (
        <Amount
          row={row}
          update={edit}
          additive={additive}
          dayTotal={site === "hualien"}
          changeUnit={(unit) => request({ unit })}
        />
      )}
      <Dialog
        title={title}
        open={!!pending}
        onOpenChange={(open) => {
          if (!open) confirm(undefined);
        }}
        footer={
          <>
            <Button variant="ghost" onClick={() => confirm(undefined)}>
              取消
            </Button>
            {pending?.reviewAmounts && <Button onClick={() => apply(true)}>重新填寫</Button>}
            <Button variant="primary" onClick={() => apply(false)}>
              {lotOnly ? "確認更換" : sameUnit ? "保留用量" : "沿用數字"}
            </Button>
          </>
        }
      >
        <div className="portion-confirm">
          {pending?.patch.code !== undefined && (
            <p>
              {row.code && row.code + " → "}
              {pending.patch.code || "手動輸入"}
            </p>
          )}
          {pending?.clearLot && <p>確認後會一併清除原產品批號。</p>}
          {entries.map(
            ([label, value]) =>
              value && (
                <p className="portion-comparison" key={label}>
                  <span>{label}</span>
                  <strong>
                    {value} {row.unit}
                    {!sameUnit && " → " + value + " " + newUnit}
                  </strong>
                </p>
              ),
          )}
          {row.residualSeen && <p>目視殘餌 · {row.residualSeen === "true" ? "有" : "無"}</p>}
        </div>
      </Dialog>
    </>
  );
}
