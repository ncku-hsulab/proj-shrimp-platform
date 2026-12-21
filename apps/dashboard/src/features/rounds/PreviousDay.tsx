import { useState } from "react";
import { History } from "lucide-react";
import { Button, shiftDay } from "@ui";
import { useApp } from "@/app/context";
import { sameCode } from "@/features/materials/catalog";
import { shortDate } from "@/lib/time";
import type { Board, Pond } from "@/api/types";
import type { Draft } from "./draft";
import { carryPreviousDay, siteVersions } from "./references";
import type { RoundLookups } from "./useRoundReferences";

type Props = {
  board: Board;
  site: Pond["site"];
  ponds: Pond[];
  draft: Draft;
  references: RoundLookups;
  update: (change: (draft: Draft) => Draft) => void;
};

// Requested only on demand. Opening the table must not read a second day.
export function PreviousDay({ board, site, ponds, draft, references, update }: Props) {
  const { client, queries } = useApp();
  const [busy, setBusy] = useState(false);
  const [message, tell] = useState("");
  const day = shiftDay(draft.when.slice(0, 10), -1);
  async function carry() {
    setBusy(true);
    tell("");
    try {
      const previous = await client.fetchQuery(
        queries.roundReferences(site, day, siteVersions(board, site)),
      );
      const usable = (code: string) => references.feeds.some((m) => sameCode(m.code, code));
      const args = [ponds, previous, references.dailyEntries, usable] as const;
      const { filled } = carryPreviousDay(draft, ...args);
      update((current) => carryPreviousDay(current, ...args).draft);
      tell(filled ? "已帶入 " + filled + " 池，請核對後送出" : "沒有可帶入的單一料號紀錄");
    } catch {
      tell("讀取失敗，請再試一次");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounds-carry">
      <Button size="sm" loading={busy} onClick={() => void carry()}>
        <History size={15} />
        帶入 {shortDate(day)} 餵量
      </Button>
      <output>{message}</output>
    </div>
  );
}
