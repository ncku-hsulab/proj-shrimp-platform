import { chosenLines, feedIssue } from "./feedOptions";
import { pondOnlyEntry } from "@/lib/workflow";
import type { Command } from "@/api/commands.generated";
import type { Board, Entry } from "@/api/types";
import type { EditRequest, EditorKind } from "@/app/context";
import { localInput, timestamp } from "@/lib/time";
import { holdingKey } from "@/lib/farm";
import type { Draft } from "./draft";
import { required, text } from "./commands/values";
import { observationCommand } from "./commands/observations";
import { receiptCommand, stockCommand } from "./commands/stock";

export function serialize(
  kind: EditorKind,
  draft: Draft,
  request: EditRequest,
  board: Board,
): { entry: Entry; command: Command } {
  const { values: fields } = draft;
  // 更正數值時保留原始時間的秒數。
  const at =
    request.event && localInput(new Date(request.event.at)) === draft.when
      ? request.event.at
      : timestamp(draft.when);
  const entry: Entry = { ...draft.entry, at, note: text(fields, "note") };
  if (kind === "receive") return receiptCommand(draft, request, board, entry);

  const active = board.ponds.find((pond) => pond.site === entry.site && pond.code === entry.pond);
  if (!active) throw new Error("請重新選擇池位");
  if (pondOnlyEntry(request.pond, kind)) entry.pondOnly = true;
  if (kind === "sample" || kind === "check" || kind === "lab")
    entry.batchId = text(fields, "batch");
  if (kind === "move" || kind === "harvest") {
    const source = active.holdings.find((group) => holdingKey(group) === fields.group);
    if (!source) throw new Error("請確認來源批次及性別群組");
    if (required(fields.count, "尾數") > source.count)
      throw new Error("此群體只有 " + source.count + " 尾，請重新核對");
    entry.batchId = source.batchId;
    entry.sex = source.sex;
  }
  if (kind === "feed") {
    const lines = chosenLines(draft.lines);
    const issue = feedIssue(lines, fields.stopped === "true");
    if (issue) throw new Error(issue);
    draft = { ...draft, lines };
  }
  const command =
    kind === "stock" || kind === "move" || kind === "harvest" || kind === "lifecycle"
      ? stockCommand(kind, draft)
      : observationCommand(kind, draft, request);
  return { entry, command };
}
