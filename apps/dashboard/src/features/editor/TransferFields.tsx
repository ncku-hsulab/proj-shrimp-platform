import { pondStage } from "@/lib/workflow";
import { PondCode } from "@/components/PondCode";
import { ArrowRight, MapPin, Truck, Split, MinusCircle } from "lucide-react";
import { transferPolicy } from "./transferPolicy";
import "./transfer.css";
import { AutoHeight } from "@ui";
import { useApp } from "@/app/context";
import { acceptsShipment, isZeroReceipt, shipmentFacts } from "@/features/exchange/shipment";
import { fmt, getBatch, holdingKey, reasons, sites } from "@/lib/farm";
import { CountingBasis, CountInput, SourceGroup } from "./CountFields";
import { Input, Pick } from "./Inputs";
import { Targets } from "./Targets";
import { draftInputs, type DraftProps } from "./draft";

export function MoveFields(props: DraftProps) {
  const controls = draftInputs(props);
  const { draft, request, change } = props;
  const { pond } = request;
  const fields = controls.fields;
  const selected = pond.holdings.find((g) => holdingKey(g) === fields.group);
  const send = fields.reason === "send";
  const retain = fields.reason === "retain";
  const loss = fields.reason === "loss";
  const other = pond.site === "annan" ? "hualien" : "annan";
  const rule = transferPolicy[pond.site];
  const count = Number(fields.count);
  const after = selected && fields.count ? selected.count - count : undefined;
  const Icon = send ? Truck : loss ? MinusCircle : Split;
  return (
    <div className="transfer-desk span">
      {request.assignment !== "send" && request.assignment !== "retain" && (
        <Pick
          name="reason"
          {...controls}
          label="作業"
          className="span"
          options={Object.fromEntries(
            Object.entries(reasons).filter(([k]) =>
              request.assignment === "move"
                ? k !== "retain" && k !== "send"
                : k !== "retain" || !!rule.retain,
            ),
          )}
        />
      )}
      <div className="transfer-source form-grid">
        <h3 className="span">
          <MapPin size={17} />
          {sites[pond.site]} · <PondCode site={pond.site} code={pond.code} />
        </h3>
        <SourceGroup pond={pond} {...controls} />
        <div className="span transfer-stage">
          <Input {...controls} name="stage" label="移出階段" placeholder="依觀測填入，可留空" />
          <div>
            {(pondStage(pond) === "nursery" || send || retain) &&
              rule.stageShortcuts.map((stage) => (
                <button
                  key={stage}
                  type="button"
                  aria-pressed={fields.stage === stage}
                  onClick={() => controls.set("stage", fields.stage === stage ? "" : stage)}
                >
                  {stage}
                </button>
              ))}
          </div>
        </div>
        <CountInput {...controls} all={fields.reason === "loss" ? undefined : selected?.count} />
        <AutoHeight className="span move-basis">
          <div className="form-grid">
            <CountingBasis {...controls} />

            {fields.basis === "weighed" && (
              <>
                <Input
                  {...controls}
                  name="bagWeightG"
                  label="蝦袋淨重 g"
                  type="decimal"
                  adjust={{ unit: "g" }}
                />
                <Input
                  {...controls}
                  name="meanWeightG"
                  label="抽樣均重 g"
                  type="decimal"
                  adjust={{ unit: "g", increment: 0.1 }}
                />
                {Number(fields.meanWeightG) > 0 && fields.bagWeightG && (
                  <div className="span hint">
                    換算約 {fmt(Number(fields.bagWeightG) / Number(fields.meanWeightG), 1)}{" "}
                    尾。請依現場核對結果填寫移出尾數。
                  </div>
                )}
              </>
            )}
          </div>
        </AutoHeight>
      </div>
      <div className="transfer-result stack">
        <h3>
          <Icon size={18} />
          {send
            ? "送往" + sites[other]
            : retain
              ? "場內留種"
              : loss
                ? "減損"
                : fields.reason === "separate"
                  ? "分公母"
                  : "移池與分缸"}
        </h3>
        <div className="transfer-counter" aria-live="polite">
          <span>
            來源群體<strong>{selected ? fmt(selected.count) : "—"}</strong>
          </span>
          <ArrowRight size={18} />
          <span>
            移出後剩餘<strong>{after !== undefined && after >= 0 ? fmt(after) : "—"}</strong>
          </span>
          <span>
            {send ? "送出" : loss ? "減損" : "移出"}尾數
            <strong>{count > 0 ? fmt(count) : "—"}</strong>
          </span>
        </div>
        {after !== undefined && after < 0 && (
          <p role="alert" className="warning">
            超出來源群體 {fmt(-after)} 尾
          </p>
        )}
        <AutoHeight>
          {send ? (
            <div className="transfer-steps">
              <b>送出並扣除來源尾數</b>
              <span>{sites[other]} 核對實收</span>
              <span>收方分池後入帳</span>
            </div>
          ) : loss ? (
            <p className="hint">請在備註填寫減損原因。</p>
          ) : (
            <div className="stack">
              {retain && (
                <p className="hint">儲存後直接移入所選池。選育成池即可在育成作業接續登記。</p>
              )}
              <Targets
                pond={pond}
                rows={draft.destinations}
                set={(rows) => change("destinations", rows)}
                total={Number(fields.count || 0)}
                grouping={fields.reason === "separate"}
                retain={retain}
              />
            </div>
          )}
        </AutoHeight>
      </div>
    </div>
  );
}

export function ReceiveFields(props: DraftProps) {
  const controls = draftInputs(props);
  const { board } = useApp();
  const {
    draft,
    request: { shipment, pond },
    change,
  } = props;
  const fields = controls.fields;
  const difference = Number(fields.received) - (shipment?.sent ?? 0);
  const zero = isZeroReceipt(fields.received);
  const canAllocate = board.ponds.some((candidate) => acceptsShipment(candidate, pond.site));
  const batch = getBatch(board, shipment?.batchId);
  return (
    <>
      {shipment && (
        <div className="hint span">
          {sites[shipment.source]} <PondCode site={shipment.source} code={shipment.pond} /> ·{" "}
          {batch?.name} · 送出 {fmt(shipment.sent)} 尾<div>{shipmentFacts(batch, shipment)}</div>
        </div>
      )}
      <Input
        {...controls}
        name="received"
        label="實收尾數"
        type="int"
        required
        adjust={{ unit: "尾" }}
      />
      <CountingBasis {...controls} />
      {!zero && canAllocate && (
        <Input {...controls} name="receivedStage" label="到池階段" placeholder="未觀察可留空" />
      )}
      {fields.received && difference !== 0 && (
        <div className="span warning">
          實收{difference > 0 ? "多" : "少"} {fmt(Math.abs(difference))} 尾。差異不會自動列入死亡。
        </div>
      )}
      <Input
        {...controls}
        name="explanation"
        label="差額說明"
        className="span"
        required={!!fields.received && difference !== 0}
        placeholder="尚不確定可填「待核」"
      />
      {zero ? (
        <p className="span hint">零實收只保留交接單，不會變更池況。</p>
      ) : !canAllocate ? (
        <p className="span warning">
          收方目前無可分配的池位。若有實收請先核對池況，確實未收到才填 0 並註明原因。
        </p>
      ) : (
        <Targets
          received
          rows={draft.destinations}
          pond={pond}
          set={(rows) => change("destinations", rows)}
          total={Number(fields.received || 0)}
        />
      )}
    </>
  );
}
