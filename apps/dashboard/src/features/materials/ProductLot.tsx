import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/app/context";
import type { Site } from "@/api/client";
import { Input, type InputProps } from "../editor/Inputs";

export function ProductLot({ controls, site }: { controls: InputProps; site: Site }) {
  const { queries } = useApp();
  const { data } = useQuery({ ...queries.materials(site), refetchOnMount: "always" });
  const { fields, set } = controls;
  const lots = data?.recentLots?.[fields.materialId] ?? [];
  return (
    <div className="product-lot">
      <Input
        {...controls}
        name="lot"
        label="產品批號"
        placeholder="填包裝上的 LOT 編號，不明可留空"
      />
      {lots.length > 0 && (
        <fieldset aria-label="最近使用的產品批號">
          <span>最近使用</span>
          {lots.map((lot) => (
            <button
              type="button"
              key={lot}
              aria-pressed={fields.lot === lot}
              onClick={() => set("lot", lot)}
            >
              {lot}
            </button>
          ))}
        </fieldset>
      )}
    </div>
  );
}
