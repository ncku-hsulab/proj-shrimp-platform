import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/app/context";
import { Annotate } from "@/components/Annotate";
import { isAdditive } from "../materials/catalog";
import type { EditorKind } from "@/app/context";
import { Feeding } from "./Feeding";
import { ProductLot } from "../materials/ProductLot";
import { InspectionFields, JournalFields } from "./JournalFields";
import { Portion } from "./Portion";
import { LabFields, SampleFields, StageFields } from "./SamplingFields";
import { HarvestFields, LifecycleFields, StockFields } from "./StockFields";
import { MoveFields, ReceiveFields } from "./TransferFields";
import { Water } from "./Water";
import { draftInputs, isInspection, type DraftProps } from "./draft";

export function OperationFields({ kind, ...props }: DraftProps & { kind: EditorKind }) {
  switch (kind) {
    case "water":
      return <Water {...draftInputs(props)} />;
    case "additive":
      return (
        <Annotate at="additive">
          <AdditiveFields {...props} />
        </Annotate>
      );
    case "feed":
      return <Feeding {...props} />;
    case "sample":
      return <SampleFields {...props} />;
    case "check":
      return <StageFields {...props} />;
    case "journal":
      return isInspection(props.request) ? (
        <InspectionFields {...draftInputs(props)} />
      ) : (
        <JournalFields {...draftInputs(props)} />
      );
    case "lab":
      return (
        <Annotate at="lab">
          <LabFields {...props} />
        </Annotate>
      );
    case "stock":
      return <StockFields {...props} />;
    case "move":
      return <MoveFields {...props} />;
    case "receive":
      return <ReceiveFields {...props} />;
    case "harvest":
      return <HarvestFields {...props} />;
    case "lifecycle":
      return <LifecycleFields {...props} />;
  }
}

function AdditiveFields(props: DraftProps) {
  const controls = draftInputs(props);
  const {
    request: { pond, event },
    change,
  } = props;
  const fields = controls.fields;
  const { queries } = useApp();
  const catalog = useQuery(queries.materials(pond.site));
  const setup =
    !fields.code && !catalog.data?.items.some(({ item }) => item.active && isAdditive(item));
  return (
    <div className="feeding span additive-entry">
      <Portion
        site={pond.site}
        historical={!!event}
        row={fields}
        edit={(patch) => change("values", { ...fields, ...patch })}
        additive
        pond={pond.code}
        setup={setup}
      />
      {!setup && <ProductLot controls={controls} site={pond.site} />}
    </div>
  );
}
