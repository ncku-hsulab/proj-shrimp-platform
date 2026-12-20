import { AutoHeight, Field, ScrubField, Selector } from "@ui";
import type { WorkItem, WorkUpdate } from "@/api/types";
import { useApp } from "@/app/context";
import { TimeField } from "@/components/TimeField";
import { advanceField } from "@/features/editor/advance";
import { fmt } from "@/lib/farm";
import { actions } from "./records";

type ReplyProps = {
  item: WorkItem;
  reply: WorkUpdate;
  outdated: boolean;
  change: (patch: Partial<WorkUpdate>) => void;
};

function StockPreview({ item, reply }: { item: WorkItem; reply: WorkUpdate }) {
  const amount = reply.quantity;
  const issuing = reply.action === "issue";
  const balance = item.stock + (issuing ? -1 : 1) * (amount ?? 0);
  let error = "";
  if (amount !== undefined && (!Number.isInteger(amount) || amount < 1))
    error = "請填寫大於零的整數。";
  else if (balance < 0) error = "領用數量超過可領庫存。";
  else if (balance > 1e9) error = "超過單批庫存上限。";
  const label = amount === undefined ? (issuing ? "可領" : "現有庫存") : "登記後剩餘";
  return (
    <output className="work-stock" data-error={!!error || undefined}>
      {error || label + " " + fmt(balance) + " " + item.start.unit}
    </output>
  );
}

function StockFields({ item, reply, outdated, change }: ReplyProps) {
  const { board } = useApp();
  const w = item.start;
  return (
    <div className="work-specific form-grid">
      <Field
        label={"數量（" + w.unit + "）"}
        required
        className={reply.action === "store" ? "span" : ""}
      >
        <ScrubField
          compact
          integer
          unit={w.unit}
          value={String(reply.quantity ?? "")}
          required
          min={1}
          max={reply.action === "issue" ? item.stock : 1e9 - item.stock}
          enterKeyHint="next"
          onKeyDown={advanceField}
          onValueChange={(v) => change({ quantity: v === "" ? undefined : Number(v) })}
        />
      </Field>
      {reply.action === "issue" && (
        <Field label="領用去向">
          <Selector
            value={reply.pond ?? ""}
            onValueChange={(nextChoice) => change({ pond: nextChoice || undefined })}
          >
            <option value="">詳見內容</option>
            {board.ponds
              .filter((p) => p.site === w.site)
              .map((p) => (
                <option key={p.code}>{p.code}</option>
              ))}
          </Selector>
        </Field>
      )}
      {!outdated && (
        <div className="span work-balance">
          <StockPreview item={item} reply={reply} />
          {reply.action === "issue" && item.stock > 0 && (
            <button
              type="button"
              className="inline-link"
              onClick={() => change({ quantity: item.stock })}
            >
              填入全部
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function ReplyFields({
  item,
  reply,
  outdated,
  change,
  choices,
}: ReplyProps & { choices: WorkUpdate["action"][] }) {
  const w = item.start;
  const stock = reply.action === "store" || reply.action === "issue";
  return (
    <>
      <h3 className="span">處理與回覆</h3>
      <div className="span">
        <div className="work-at">
          <Selector
            aria-label="接續作業"
            value={reply.action}
            onValueChange={(nextChoice) =>
              change({
                action: nextChoice as WorkUpdate["action"],
                quantity: undefined,
                pond: undefined,
              })
            }
          >
            {choices.map((k) => (
              <option key={k} value={k}>
                {actions[k]}
              </option>
            ))}
          </Selector>
          <TimeField
            title="實際時間"
            inline
            min={item.updated.slice(0, 16)}
            value={reply.at}
            onChange={(at) => change({ at })}
          />
        </div>
        <AutoHeight className="work-adjust">
          {stock && <StockFields item={item} reply={reply} outdated={outdated} change={change} />}
        </AutoHeight>
      </div>
      {w.lot && <p className="fine span">領用只扣本批庫存，投餵請在池位登記。庫存歸零後可結案。</p>}
      {reply.action === "void" && (
        <div className="span warning">
          作廢後不能重新開啟，原單仍可查閱。
          {w.kind === "algae" && "本次觀測將從藻房月計中移除。"}
        </div>
      )}
      <Field label="回覆或核對結果" className="span" required>
        <textarea
          required
          rows={2}
          maxLength={4000}
          value={reply.detail}
          onChange={(e) => change({ detail: e.target.value })}
        />
      </Field>
    </>
  );
}
