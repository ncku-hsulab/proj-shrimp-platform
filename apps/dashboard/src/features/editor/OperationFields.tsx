import { unitsFor } from "@/features/materials/catalog";
import type { Material } from "@/api/types";
import { MaterialField } from "@/features/materials/MaterialField";
import { Button } from "@ui";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import type { EditRequest, EditorKind } from "@/app/context";
import { useApp } from "@/app/context";
import { Input, Pick, Targets } from "./Inputs";
import { emptyFeed, readings, units, type Draft } from "./draft";
import {
  bases,
  balance,
  fmt,
  getBatch,
  holdingKey,
  journals,
  labNames,
  reasons,
  sexNames,
  sites,
  statusAction,
  waterKinds,
} from "@/lib/farm";
import { today } from "@/lib/time";
import { acceptsShipment, isZeroReceipt, shipmentFacts } from "@/features/exchange/shipment";

function materialUnits(row: Record<string, string>) {
  return row.materialId
    ? Object.fromEntries(unitsFor(row.unit as Material["unit"]).map((u) => [u, u]))
    : units;
}
type EditorProps = {
  draft: Draft;
  kind: EditorKind;
  request: EditRequest;
  change: <K extends keyof Draft>(key: K, value: Draft[K]) => void;
};
export function OperationFields({ draft: d, kind, request, change }: EditorProps) {
  const { board } = useApp();
  const { pond: p, shipment, event } = request;
  const { lines, stages, values: f } = d;
  const controls = {
    fields: f,
    set: (name: string, value: string) => change("values", { ...f, [name]: value }),
  };
  const input = (
    name: string,
    label: string,
    type: "int" | "decimal" | "text" | "textarea" | "date" = "text",
    required = false,
    placeholder?: string,
  ) => (
    <Input
      key={name}
      {...controls}
      name={name}
      label={label}
      type={type}
      required={required}
      placeholder={placeholder}
    />
  );
  const count = input("count", "尾數", "int", true);
  const basis = <Pick {...controls} name="basis" label="計數依據" options={bases} required />;
  const group = (
    <Pick
      {...controls}
      name="group"
      label="來源群體"
      className="span"
      required
      options={{
        "": "請選擇批次與性別",
        ...Object.fromEntries(
          p.holdings.map((g) => [
            holdingKey(g),
            `${getBatch(board, g.batchId)?.name} · ${sexNames[g.sex]} · ${fmt(g.count)} 尾`,
          ]),
        ),
      }}
    />
  );
  const scope = (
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
              ...p.holdings.map((g) => g.batchId),
              ...(event?.batchId ? [event.batchId] : []),
            ]),
          ].map((k) => [k, getBatch(board, k)?.name ?? k]),
        ),
      }}
    />
  );
  switch (kind) {
    case "water":
      return (
        <>
          <Pick {...controls} name="kind" label="量測類別" options={waterKinds} required />
          {input("color", "水色", "text", false, "可只記水色")}
          <div className="span field-list">
            {Object.entries(readings)
              .slice(0, 4)
              .map(([key, name]) => input(key, name, "decimal", false, "—"))}
          </div>
          <details
            className="span extra-fields"
            open={
              Object.keys(readings)
                .slice(4)
                .some((k) => !!f[k]) || undefined
            }
          >
            <summary>
              其他檢測與 pH 範圍
              <ChevronDown size={16} />
            </summary>
            <div className="field-list">
              {Object.entries(readings)
                .slice(4)
                .map(([k, name]) => input(k, name, "decimal", false, "—"))}
            </div>
          </details>
          <p className="span fine">未量測請留空。實測 0 請填 0。複測會另外保留一筆。</p>
        </>
      );
    case "additive":
      return (
        <>
          <MaterialField
            historical={!!event}
            label="添加劑"
            kind="additive"
            site={p.site}
            values={f}
            update={(v) => change("values", { ...f, ...v })}
            required
            span
          />
          {input("amount", "添加量", "decimal", true)}
          <Pick {...controls} name="unit" label="單位" options={materialUnits(f)} required />
          <Input {...controls} name="lot" label="產品批號" className="span" />
        </>
      );
    case "feed":
      return (
        <>
          {p.site === "annan" ? (
            <>
              {input("meal", "餐次", "int", true)}
              {request.feedDay ? (
                <p className="fine">作業日 {request.feedDay}</p>
              ) : (
                <Input
                  {...controls}
                  name="day"
                  label="作業日"
                  type="date"
                  hint="留空沿用當日，跨夜可選前一日"
                />
              )}
            </>
          ) : (
            <p className="span hint">花蓮按日記總量。混料可加多個品項，請分別填實投量。</p>
          )}
          <label className="choice span">
            <input
              type="checkbox"
              checked={f.stopped === "true"}
              onChange={(e) => controls.set("stopped", String(e.target.checked))}
            />
            確認{p.site === "annan" ? "此餐" : "本日"}停餌
          </label>
          {f.stopped === "true" && (
            <p className="hint span">
              停餌可保留原訂餌料，也可將餌料列全部留空。實投及殘餌須為零或留空。
            </p>
          )}
          <>
            {lines.map((line, i) => {
              const bind = {
                fields: line,
                set: (k: string, v: string) =>
                  change(
                    "lines",
                    lines.map((row, j) => (i === j ? { ...row, [k]: v } : row)),
                  ),
              };
              return (
                <div key={i} className="line-item span">
                  <div className="split">
                    <b>餌料 {i + 1}</b>
                    {line.sampleAt && (
                      <span className="fine">
                        沿用 {line.sampleAt.slice(5, 10).replace("-", "/")} 秤重料號
                      </span>
                    )}
                    {lines.length > 1 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="icon-btn"
                        aria-label="移除餌料"
                        onClick={() =>
                          change(
                            "lines",
                            lines.filter((_, j) => i !== j),
                          )
                        }
                      >
                        <Trash2 size={16} />
                      </Button>
                    )}
                  </div>
                  <div className="form-grid">
                    <MaterialField
                      historical={!!event}
                      site={p.site}
                      label="料號或名稱"
                      kind="feed"
                      values={line}
                      update={(patch) =>
                        change(
                          "lines",
                          lines.map((current, j) =>
                            i === j
                              ? {
                                  ...current,
                                  ...patch,
                                  manual: "true",
                                  sampleDay: "",
                                  sampleAt: "",
                                }
                              : current,
                          ),
                        )
                      }
                      required={f.stopped !== "true"}
                    />
                    <Pick
                      {...bind}
                      name="unit"
                      label="單位"
                      options={materialUnits(line)}
                      required
                    />
                    <Input
                      {...bind}
                      name="offered"
                      label="實投量"
                      type="decimal"
                      hint={
                        p.site === "hualien" ? "尚未實投可留空，系統只統計已知用量。" : undefined
                      }
                    />
                    <Input {...bind} name="planned" label="原訂量" type="decimal" />
                    {(p.site === "annan" || line.residual || line.residualSeen) && (
                      <>
                        <Input {...bind} name="residual" label="殘餌回秤" type="decimal" />
                        <Pick
                          {...bind}
                          name="residualSeen"
                          label="目視殘餌"
                          options={{ "": "未觀察", true: "有", false: "無" }}
                        />
                      </>
                    )}
                  </div>
                </div>
              );
            })}
            <div className="span">
              <Button size="sm" onClick={() => change("lines", [...lines, emptyFeed()])}>
                <Plus size={15} />
                加入混料
              </Button>
            </div>
          </>
        </>
      );
    case "sample":
      return (
        <>
          {scope}
          {input("totalWeightG", "樣本總重 g", "decimal")}
          {input("sampleCount", "樣本尾數", "int")}
          {Number(f.sampleCount) > 0 && f.totalWeightG && (
            <p className="span hint">
              本次均重{" "}
              <strong>{fmt(Number(f.totalWeightG) / Number(f.sampleCount), 3)} g／尾</strong>
            </p>
          )}
          <Pick
            {...controls}
            name="sex"
            label="樣本性別"
            options={{ mixed: "混養或未分", male: "公", female: "母" }}
          />
          {input("estimatedCount", "推估存量（尾）", "int")}
          <MaterialField
            historical={!!event}
            site={p.site}
            values={f}
            update={(v) => change("values", { ...f, ...v })}
            kind="sample"
            label="料號"
          />
          <p className="fine span">
            總重與樣本數成對登記。也可以單獨登記推估尾數，帳面尾數不會變更。
          </p>
        </>
      );
    case "check":
      return (
        <>
          {scope}
          {stages.map((stage, i) => {
            const bind = {
              fields: stage,
              set: (k: string, v: string) =>
                change(
                  "stages",
                  stages.map((x, j) => (i === j ? { ...x, [k]: v } : x)),
                ),
            };
            return (
              <div className="target-row span" key={i}>
                <Input
                  {...bind}
                  label={"階段 " + (i + 1)}
                  name="stage"
                  placeholder="N5、Z2、PL12"
                />
                <Input {...bind} label="比例 %" name="percent" type="decimal" max={100} />
                <Button
                  className="icon-btn"
                  variant="ghost"
                  aria-label="移除階段"
                  disabled={stages.length === 1}
                  onClick={() =>
                    change(
                      "stages",
                      stages.filter((_, j) => i !== j),
                    )
                  }
                >
                  <Trash2 size={15} />
                </Button>
              </div>
            );
          })}
          <div className="span">
            <Button
              size="sm"
              onClick={() => change("stages", [...stages, { stage: "", percent: "" }])}
            >
              <Plus size={15} />
              增加階段
            </Button>
          </div>
          {input("sampleCount", "樣本尾數", "int")}
          {input("sampleVolumeMl", "取樣水量 mL", "decimal")}
          {input("dead", "死亡尾數", "int")}
          {input("deformed", "畸形尾數", "int")}
          {input("estimatedCount", "全缸推估尾數", "int")}
          {input("activity", "活力")}
          {input("feeding", "攝食與腸道飽滿度")}
          {input("findings", "其他所見")}
        </>
      );
    case "journal":
      if (request.assignment === "checklist" || event?.data.observation?.journal?.inspection) {
        const options = { "": "未確認", yes: "有", no: "無" };
        return (
          <>
            {input("count", "在池隻數", "int")}
            {input("femaleCount", "母蝦隻數", "int")}
            {input("maleCount", "公蝦隻數", "int")}
            {input("molts", "脫殼數", "int")}
            {input("deaths", "死亡觀察數", "int")}
            <p className="fine">死亡觀察不扣庫存。</p>
            <Pick {...controls} name="residualM" label="殘餌 M" options={options} />
            <Pick {...controls} name="residualK" label="殘餌 K" options={options} />
          </>
        );
      }
      return (
        <>
          <Pick {...controls} name="kind" label="記事類別" options={journals} required />
          {input("waterChangePercent", "換水比例 %", "decimal")}
          <Input
            {...controls}
            name="text"
            label="記事內容"
            type="textarea"
            required
            className="span"
          />
          {input("cause", "可能原因")}
          {input("response", "採取處置")}
          <Input
            {...controls}
            name="result"
            label="追蹤結果"
            className="span"
            hint={
              f.kind === "incident"
                ? "留空時會在場域圖標示待追蹤，後續可從這筆紀錄補上結果。"
                : undefined
            }
          />
        </>
      );
    case "lab":
      return (
        <>
          {scope}
          {input("reference", "送檢編號", "text", true)}
          {input("item", "檢測項目", "text", true)}
          <Pick {...controls} name="result" label="結果" options={labNames} required />
          {input("reportDate", "報告日期", "date")}
          <p className="span fine">採樣後可先存為待回報。有報告時從原紀錄補登，保留前一版。</p>
        </>
      );
    case "stock":
      return (
        <>
          <div className="span hint">
            這裡開立新批次。既有批次請從來源缸移出，外場送達請到「跨場交接」簽收。
          </div>
          {input("name", "批次名稱", "text", true)}
          {input("stage", "放養階段", "text", false, "例如 PL13")}
          {count}
          {basis}
          {input("family", "家系")}
          {input("generation", "代數")}
          {input("genes", "基因")}
          {input("mother", "母蝦眼標")}
          {input("father", "父系或公蝦眼標")}
          {input("spawnDate", "產卵日", "date")}
          {input("method", "交配方式")}
          <Pick {...controls} label="性別群組" name="sex" options={sexNames} />
          {input("raw", "原始識別字串")}
          {p.site === "annan" && input("n5", "本批 N5 數量", "int")}
        </>
      );
    case "move": {
      const selected = p.holdings.find((g) => holdingKey(g) === f.group);
      const send = f.reason === "send";
      return (
        <>
          {group}
          {request.assignment !== "send" && request.assignment !== "retain" && (
            <Pick
              name="reason"
              {...controls}
              label="作業"
              options={Object.fromEntries(
                Object.entries(reasons).filter(([k]) =>
                  request.assignment === "move"
                    ? k !== "retain" && k !== "send"
                    : k !== "retain" || p.site === "annan",
                ),
              )}
            />
          )}
          {input("stage", "移出階段")}
          {count}
          {basis}
          {selected && f.count && (
            <span className="span fine">
              移出後來源群體剩餘 {fmt(selected.count - Number(f.count))} 尾
            </span>
          )}
          {f.basis === "weighed" && (
            <>
              {input("bagWeightG", "蝦袋淨重 g", "decimal")}
              {input("meanWeightG", "抽樣均重 g", "decimal")}
              {Number(f.meanWeightG) > 0 && f.bagWeightG && (
                <div className="span hint">
                  換算約 {fmt(Number(f.bagWeightG) / Number(f.meanWeightG), 1)}{" "}
                  尾。請依現場核對結果填寫移出尾數。
                </div>
              )}
            </>
          )}
          {send ? (
            <p className="hint span">
              送往{p.site === "annan" ? "花蓮場" : "安南試驗場"}
              。送出後扣來源群體，收方另行確認實收和分池。
            </p>
          ) : (
            f.reason !== "loss" && (
              <Targets
                pond={p}
                rows={d.destinations}
                set={(rows) => change("destinations", rows)}
                total={Number(f.count || 0)}
                grouping={f.reason === "separate"}
              />
            )
          )}
        </>
      );
    }
    case "receive": {
      const difference = Number(f.received) - (shipment?.sent ?? 0);
      const zero = isZeroReceipt(f.received);
      const canAllocate = board.ponds.some((candidate) => acceptsShipment(candidate, p.site));
      const batch = getBatch(board, shipment?.batchId);
      return (
        <>
          {shipment && (
            <div className="hint span">
              {sites[shipment.source]} {shipment.pond} · {batch?.name} · 送出 {fmt(shipment.sent)}{" "}
              尾<div>{shipmentFacts(batch, shipment)}</div>
            </div>
          )}
          {input("received", "實收尾數", "int", true)}
          {basis}
          {!zero &&
            canAllocate &&
            input("receivedStage", "到池階段", "text", false, "未觀察可留空")}
          {f.received && difference !== 0 && (
            <div className="span warning">
              實收{difference > 0 ? "多" : "少"} {fmt(Math.abs(difference))}{" "}
              尾。差異不會自動列入死亡。
            </div>
          )}
          <Input
            {...controls}
            name="explanation"
            label="差額說明"
            className="span"
            required={!!f.received && difference !== 0}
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
              rows={d.destinations}
              pond={p}
              set={(rows) => change("destinations", rows)}
              total={Number(f.received || 0)}
            />
          )}
        </>
      );
    }
    case "harvest":
      return (
        <>
          {group}
          {count}
          {input("meanWeightG", "均重 g／尾", "decimal", true)}
          <Pick
            name="purpose"
            {...controls}
            label="用途"
            options={{ food: "食用", breeding: "種蝦", export: "出口", other: "其他" }}
          />
          {input("destination", "去向", "text", true)}
          {input("weightKg", "實秤總重 kg", "decimal")}
          {input("boxes", "盒數", "int")}
          <div className="span hint">
            收成只扣本次尾數。間捕後保留原池期，整池收完再另行清池。跨場回運請使用移出。
          </div>
        </>
      );
    case "lifecycle": {
      const choices = (
        {
          active: ["hold", "close"],
          holding: ["resume", "close"],
          disabled: ["enable"],
          empty: ["disable"],
        } as const
      )[p.status];
      return (
        <>
          {request.assignment !== "close" && (
            <Pick
              name="action"
              label="變更池況"
              options={Object.fromEntries(choices.map((k) => [k, statusAction[k]]))}
              {...controls}
              required
            />
          )}
          {input("explain", "原因", "text", f.action === "close")}
          <div className="span warning">
            {
              {
                hold: "蓄養期間僅可登記水質。",
                close:
                  balance(p) > 0
                    ? "尚有 " + fmt(balance(p)) + " 尾。請先完成收成、移出或減損登記。"
                    : "封存後保留原始紀錄，新放養另開池期。",
                resume: "恢復後可繼續記錄同池期的作業。",
                disable: "停用後不能登記或移入。",
                enable: "啟用後此處為空池。",
              }[f.action as keyof typeof statusAction]
            }
          </div>
          {["close", "disable"].includes(f.action) && (
            <label className="span choice">
              <input key={d.when + f.action} type="checkbox" required />
              已核對池號和實際作業日期（今天為 {today()}）
            </label>
          )}
        </>
      );
    }
  }
}
