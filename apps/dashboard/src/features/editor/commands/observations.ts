import type { Command } from "@/api/commands.generated";
import type { FeedLine, MaterialRef } from "@/api/types";
import type { EditRequest } from "@/app/context";
import { localInput } from "@/lib/time";
import { isInspection, feedUnits, type Draft, type Fields } from "../draft";
import { sampleReadings, stageSummary } from "../specimen";
import { waterReadings } from "../waterReadings";
import { numberValue, required, pick, text } from "./values";

function reference(row: Fields): MaterialRef | undefined {
  return row.materialId
    ? { id: row.materialId, version: required(row.materialVersion, "品項版本") }
    : undefined;
}
function rowToFeed(row: Fields): FeedLine {
  return {
    code: row.code.trim(),
    material: reference(row),
    unit: pick(row.unit, feedUnits),
    planned: numberValue(row.planned),
    offered: numberValue(row.offered),
    residual: numberValue(row.residual),
    residualSeen: row.residualSeen ? row.residualSeen === "true" : undefined,
  };
}

export function observationCommand(
  kind: "water" | "additive" | "feed" | "sample" | "check" | "journal" | "lab",
  draft: Draft,
  request: EditRequest,
): Command {
  const { values: fields } = draft;
  const { pond } = request;
  const numeric = (key: string) => numberValue(fields[key]);
  const stringValue = (key: string) => text(fields, key);
  switch (kind) {
    case "water": {
      const data = waterReadings(fields);
      return {
        kind,
        data: {
          ...data,
          kind: pick(fields.kind, ["routine", "retest", "monthly"] as const),
          color: stringValue("color"),
        },
      };
    }
    case "additive": {
      const material = reference(fields);
      if (!material || !fields.code) throw new Error("請選擇添加劑");
      const amount = required(fields.amount, "添加量");
      if (amount <= 0) throw new Error("添加量須大於零");
      return {
        kind,
        data: {
          material,
          code: fields.code,
          amount,
          unit: pick(fields.unit, feedUnits),
          lot: stringValue("lot"),
        },
      };
    }
    case "feed": {
      const meal = pond.site === "annan";
      if (request.feedDay) {
        const elapsed = Date.parse(draft.when.slice(0, 10)) - Date.parse(request.feedDay);
        if (
          !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(draft.when) ||
          draft.when > localInput() ||
          (elapsed !== 0 && (!meal || elapsed !== 86400000)) ||
          fields.day !== request.feedDay
        )
          throw new Error("請核對投餵時間與作業日");
      }
      const stopped = fields.stopped === "true";
      return {
        kind,
        data: {
          day: meal ? stringValue("day") : undefined,
          mode: meal ? "meal" : "daily",
          meal: meal ? required(fields.meal, "餐次") : undefined,
          stopped,
          lines: draft.lines
            .filter(
              (row) =>
                !stopped ||
                [row.code, row.planned, row.offered, row.residual, row.residualSeen].some((v) =>
                  v?.trim(),
                ),
            )
            .map(rowToFeed),
        },
      };
    }
    case "sample":
      return {
        kind,
        data: {
          sampleCount: numeric("sampleCount"),
          totalWeightG: numeric("totalWeightG"),
          estimatedCount: numeric("estimatedCount"),
          sex: pick(fields.sex, ["male", "female", "mixed"] as const),
          feedCode: stringValue("feedCode"),
          material: reference(fields),
        },
      };
    case "check": {
      const invalid = sampleReadings(fields).find((r) => r.exceeds);
      if (invalid) throw new Error(invalid.label + "尾數超過樣本尾數");
      const { problem } = stageSummary(draft.stages);
      if (problem) throw new Error(problem);
      return {
        kind,
        data: {
          sampleCount: numeric("sampleCount"),
          sampleVolumeMl: numeric("sampleVolumeMl"),
          estimatedCount: numeric("estimatedCount"),
          dead: numeric("dead"),
          deformed: numeric("deformed"),
          activity: stringValue("activity"),
          feeding: stringValue("feeding"),
          findings: stringValue("findings"),
          stages: draft.stages
            .filter((x) => x.stage || x.percent)
            .map((x) => ({
              stage: x.stage?.trim().toUpperCase() ?? "",
              percent: numberValue(x.percent),
            })),
        },
      };
    }
    case "journal": {
      const waterChange = numeric("waterChangePercent");
      if (waterChange !== undefined && waterChange > 100)
        throw new Error("換水比例須介於 0 與 100% 之間");
      const inspection = isInspection(request)
        ? {
            count: numeric("count"),
            maleCount: numeric("maleCount"),
            femaleCount: numeric("femaleCount"),
            molts: numeric("molts"),
            deaths: numeric("deaths"),
            residualM: fields.residualM
              ? pick(fields.residualM, ["yes", "no"] as const)
              : undefined,
            residualK: fields.residualK
              ? pick(fields.residualK, ["yes", "no"] as const)
              : undefined,
          }
        : undefined;
      if (inspection && Object.values(inspection).every((x) => x === undefined))
        throw new Error("請填寫至少一項巡檢觀察");
      return {
        kind,
        data: {
          kind: pick(fields.kind, ["monthly", "incident", "operation", "handover"] as const),
          inspection,
          text: inspection ? "肥育巡檢" : fields.text.trim(),
          cause: stringValue("cause"),
          action: stringValue("response"),
          result: stringValue("result"),
          waterChangePercent: waterChange,
        },
      };
    }
    case "lab":
      return {
        kind,
        data: {
          reference: fields.reference.trim(),
          item: fields.item.trim(),
          result: pick(fields.result, [
            "pending",
            "positive",
            "negative",
            "untested",
            "inconclusive",
          ] as const),
          reportDate: stringValue("reportDate"),
        },
      };
  }
}
