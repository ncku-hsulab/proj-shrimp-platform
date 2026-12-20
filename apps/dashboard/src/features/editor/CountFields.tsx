import { Calculator, Hash, Scale, Shrimp } from "lucide-react";
import type { Pond } from "@/api/types";
import { useApp, type EditRequest } from "@/app/context";
import { bases, fmt, getBatch, holdingKey, sexNames } from "@/lib/farm";
import { Input, Pick, QuickPick, type InputProps } from "./Inputs";

export function CountInput({
  all,
  wide,
  ...controls
}: InputProps & { all?: number; wide?: boolean }) {
  const { fields } = controls;
  return (
    <div className={"capture-count" + (wide ? " span" : "")}>
      <Input
        name="count"
        type="int"
        label="尾數"
        icon={<Shrimp size={16} aria-hidden />}
        {...controls}
        required
        adjust={{ unit: "尾" }}
      />
      {all !== undefined && (
        <button
          className="inline-link"
          type="button"
          aria-label={"填入全數 " + fmt(all) + " 尾"}
          disabled={fields.count === String(all)}
          onClick={() => controls.set("count", String(all))}
        >
          全數
        </button>
      )}
    </div>
  );
}
export function CountingBasis(controls: InputProps) {
  return (
    <QuickPick
      {...controls}
      name="basis"
      label="計數依據"
      options={bases}
      icons={{
        counted: <Hash size={15} aria-hidden />,
        estimated: <Calculator size={15} aria-hidden />,
        weighed: <Scale size={15} aria-hidden />,
      }}
    />
  );
}
export function SourceGroup({ pond, ...controls }: InputProps & { pond: Pond }) {
  const { board } = useApp();
  return (
    <Pick
      {...controls}
      name="group"
      label="來源群體"
      className="span"
      required
      options={{
        "": "請選擇批次與性別",
        ...Object.fromEntries(
          pond.holdings.map((g) => [
            holdingKey(g),
            `${getBatch(board, g.batchId)?.name} · ${sexNames[g.sex]} · ${fmt(g.count)} 尾`,
          ]),
        ),
      }}
    />
  );
}
export function BatchScope({ request, ...controls }: InputProps & { request: EditRequest }) {
  const { board } = useApp();
  const { pond, event } = request;
  return (
    <Pick
      {...controls}
      name="batch"
      label="登記範圍"
      className="span"
      disabled={!!event}
      options={{
        "": "整池，不指定批次",
        ...Object.fromEntries(
          [
            ...new Set([
              ...pond.holdings.map((g) => g.batchId),
              ...(event?.batchId ? [event.batchId] : []),
            ]),
          ].map((k) => [k, getBatch(board, k)?.name ?? k]),
        ),
      }}
    />
  );
}
