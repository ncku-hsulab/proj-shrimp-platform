import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@ui";
import type { EventFilter } from "@/api/client";
import { useApp } from "@/app/context";
import { Lookup } from "@/features/overview/Lookup";
import { writable } from "@/lib/farm";

// A ledger filter is explicit. The pond last inspected on the map isn't.
export function NewRecord({ filter }: { filter: EventFilter }) {
  const { board, site, area, user, edit } = useApp();
  const [choosing, show] = useState(false);
  if (area !== "work" || !writable(user, site)) return null;
  const target = filter.pond
    ? board.ponds.find((p) => p.code === filter.pond && p.site === site)
    : undefined;
  if ((filter.pond && !target) || (filter.cycle && filter.cycle !== target?.cycleId)) return null;
  return (
    <>
      <Button
        variant="primary"
        className="page-create"
        aria-label="新增紀錄"
        aria-haspopup="dialog"
        title={target ? "登記 " + target.code : "選擇登記池位"}
        onClick={() => (target ? edit({ pond: target }) : show(true))}
      >
        <Plus size={17} />
        <span>新增紀錄</span>
      </Button>
      <Lookup
        purpose="entry"
        open={choosing}
        close={() => show(false)}
        choose={(pond) => {
          show(false);
          edit({ pond });
        }}
      />
    </>
  );
}
