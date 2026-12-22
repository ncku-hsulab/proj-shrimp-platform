import { Annotate } from "@/components/Annotate";
import { useState } from "react";
import { Dna, PackageOpen } from "lucide-react";
import { Disclosure, SpringCheck } from "@ui";
import { balance, fmt, holdingKey, sexNames, statusAction } from "@/lib/farm";
import { today } from "@/lib/time";
import { CountingBasis, CountInput, SourceGroup } from "./CountFields";
import { Input, Pick, QuickPick } from "./Inputs";
import { draftInputs, type DraftProps } from "./draft";

export function StockFields(props: DraftProps) {
  const controls = draftInputs(props);
  const { pond } = props.request;
  const fields = controls.fields;
  return (
    <>
      <p className="span fine">
        {!pond.cycleId && "請填實際放養時間，儲存後自動建立池期。"}
        既有批次請從來源缸移出，外場送達請到「跨場交接」簽收。
      </p>
      <Input {...controls} name="name" label="批次名稱" required />
      <Input {...controls} name="stage" label="放養階段" placeholder="例如 PL13" />
      <CountInput {...controls} wide />
      <CountingBasis {...controls} />
      <QuickPick {...controls} label="性別群組" name="sex" options={sexNames} />
      <Disclosure
        label="家系與繁殖來源"
        className="span"
        icon={<Dna size={17} aria-hidden />}
        initial={[
          "family",
          "generation",
          "genes",
          "mother",
          "father",
          "spawnDate",
          "method",
          "raw",
          "n5",
        ].some((k) => !!fields[k])}
      >
        <div className="form-grid">
          <Input {...controls} name="family" label="家系" />
          <Input {...controls} name="generation" label="代數" />
          <Input {...controls} name="genes" label="基因" />
          <Input {...controls} name="mother" label="母蝦眼標" />
          <Input {...controls} name="father" label="父系或公蝦眼標" />
          <Input {...controls} name="spawnDate" label="產卵日" type="date" />
          <Input {...controls} name="method" label="交配方式" />
          <Input {...controls} name="raw" label="原始識別字串" />
          {pond.site === "annan" && (
            <Input
              {...controls}
              name="n5"
              label="本批 N5 數量"
              type="int"
              adjust={{ unit: "尾" }}
            />
          )}
        </div>
      </Disclosure>
    </>
  );
}

export function HarvestFields(props: DraftProps) {
  const controls = draftInputs(props);
  const { pond } = props.request;
  const fields = controls.fields;
  const source = pond.holdings.find((g) => holdingKey(g) === fields.group);
  return (
    <>
      <SourceGroup pond={pond} {...controls} />
      <CountInput {...controls} all={source?.count} />
      <Input
        {...controls}
        name="meanWeightG"
        label="均重 g／尾"
        type="decimal"
        required
        adjust={{ unit: "g／尾", increment: 0.1 }}
      />
      <QuickPick
        name="purpose"
        {...controls}
        label="用途"
        options={{ food: "食用", breeding: "種蝦", export: "出口", other: "其他" }}
      />
      <Input name="destination" label="去向" required {...controls} className="span" />
      <Disclosure
        className="span"
        label="實秤與裝箱"
        icon={<PackageOpen size={17} aria-hidden />}
        initial={!!(fields.weightKg || fields.boxes)}
        summary={[fields.weightKg && fields.weightKg + " kg", fields.boxes && fields.boxes + " 盒"]
          .filter(Boolean)
          .join(" · ")}
      >
        <div className="form-grid">
          <Input
            {...controls}
            name="weightKg"
            label="實秤總重 kg"
            type="decimal"
            adjust={{ unit: "kg", increment: 0.1 }}
          />
          <Input {...controls} name="boxes" label="盒數" type="int" adjust={{ unit: "盒" }} />
        </div>
      </Disclosure>
      {source && fields.count && (
        <output className="span fine">
          {Number(fields.count) === source.count
            ? "本群體收完後，清池須另行登記。"
            : Number(fields.count) > source.count
              ? "超過本群體可收成尾數"
              : "收成後本群體剩 " + fmt(source.count - Number(fields.count)) + " 尾"}
        </output>
      )}
    </>
  );
}

export function LifecycleFields(props: DraftProps) {
  const controls = draftInputs(props);
  const { draft, request } = props;
  const { pond } = request;
  const fields = controls.fields;
  const choices = (
    {
      active: ["hold", "close"],
      holding: ["resume", "close"],
      disabled: ["enable"],
      empty: ["disable"],
    } as const
  )[pond.status];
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
      <Input {...controls} name="explain" label="原因" required={fields.action === "close"} />
      <Annotate at="lifecycle">
        <div className="span warning">
          {
            {
              hold: "蓄養期間僅可登記水質。",
              close:
                balance(pond) > 0
                  ? "尚有 " + fmt(balance(pond)) + " 尾。請先完成收成、移出或減損登記。"
                  : "封存後保留原始紀錄，新放養另開池期。",
              resume: "恢復後可繼續記錄同池期的作業。",
              disable: "停用後不能登記或移入。",
              enable: "啟用後此處為空池。",
            }[fields.action as (typeof choices)[number]]
          }
        </div>
      </Annotate>
      {["close", "disable"].includes(fields.action) && (
        <ConfirmDate key={draft.when + fields.action} />
      )}
    </>
  );
}

function ConfirmDate() {
  const [confirmed, check] = useState(false);
  return (
    <SpringCheck
      className="span choice"
      required
      tone="amber"
      checked={confirmed}
      onChange={(e) => check(e.target.checked)}
    >
      已核對池號和實際作業日期（今天為 {today()}）
    </SpringCheck>
  );
}
