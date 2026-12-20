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
  return (
    <>
      <SourceGroup pond={pond} {...controls} />
      {request.assignment !== "send" && request.assignment !== "retain" && (
        <Pick
          name="reason"
          {...controls}
          label="作業"
          options={Object.fromEntries(
            Object.entries(reasons).filter(([k]) =>
              request.assignment === "move"
                ? k !== "retain" && k !== "send"
                : k !== "retain" || pond.site === "annan",
            ),
          )}
        />
      )}
      <Input {...controls} name="stage" label="移出階段" />
      <CountInput {...controls} all={fields.reason === "loss" ? undefined : selected?.count} />
      <AutoHeight className="span move-basis">
        <div className="form-grid">
          <CountingBasis {...controls} />
          {selected && fields.count && (
            <span className="span fine">
              移出後來源群體剩餘 {fmt(selected.count - Number(fields.count))} 尾
            </span>
          )}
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
      {send ? (
        <p className="hint span">
          送往{pond.site === "annan" ? "花蓮場" : "安南試驗場"}
          。送出後扣來源群體，收方另行確認實收和分池。
        </p>
      ) : (
        fields.reason !== "loss" && (
          <Targets
            pond={pond}
            rows={draft.destinations}
            set={(rows) => change("destinations", rows)}
            total={Number(fields.count || 0)}
            grouping={fields.reason === "separate"}
          />
        )
      )}
    </>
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
          {sites[shipment.source]} {shipment.pond} · {batch?.name} · 送出 {fmt(shipment.sent)} 尾
          <div>{shipmentFacts(batch, shipment)}</div>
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
