import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ChevronRight, Hourglass } from "lucide-react";
import { Button } from "@ui";
import { useApp } from "@/app/context";
import { PondCode } from "@/components/PondCode";
import type { Event, Pond } from "@/api/types";
import { writable } from "@/lib/farm";
import { daysWaiting } from "@/lib/waiting";
import { shortDate } from "@/lib/time";
import "./awaiting-results.css";

export function useAwaitingResults(ponds: Pond[]) {
  const { site, queries } = useApp();
  const query = useInfiniteQuery(queries.events({ site, awaitingResult: true, limit: 300 }));
  const codes = new Set(ponds.map((p) => p.code));
  const items = (query.data?.pages.flatMap((page) => page.items) ?? []).filter((e) =>
    codes.has(e.pond ?? ""),
  );
  // The longest wait is the one to chase first.
  return { items: items.toSorted((a, b) => a.at.localeCompare(b.at)), more: query.hasNextPage };
}

// A sent sample is easy to forget. Open ones stay above the ponds until the
// report is entered, and one tap goes straight to that form.
export function AwaitingResults({ ponds }: { ponds: Pond[] }) {
  const { board, site, user, edit, inspect } = useApp();
  const [all, showAll] = useState(false);
  const { items, more } = useAwaitingResults(ponds);
  if (!items.length) return null;
  const open = (event: Event) => {
    const pond = board.ponds.find((p) => p.site === site && p.code === event.pond);
    if (pond && pond.cycleId === event.cycleId && event.source === "manual" && writable(user, site))
      edit({ pond, kind: "lab", event });
    else inspect(event);
  };
  return (
    <section className="awaiting" aria-label="待回報送檢">
      <h2>
        <Hourglass size={17} aria-hidden />
        待回報 <span>{items.length + (more ? "+" : "")}</span>
      </h2>
      <div>
        {items.slice(0, all ? undefined : 3).map((event) => {
          const days = daysWaiting(event.at, board.now);
          return (
            <button type="button" key={event.id} onClick={() => open(event)}>
              <strong>{event.data.lab?.item}</strong>
              <small>
                {event.pond && <PondCode site={site} code={event.pond} />} ·{" "}
                {event.data.lab?.reference} · {shortDate(event.at)} 送檢
              </small>
              <b>{days ? "已等 " + days + " 天" : "今天送出"}</b>
              <ChevronRight size={16} aria-hidden />
            </button>
          );
        })}
      </div>
      {items.length > 3 && (
        <Button size="sm" variant="ghost" onClick={() => showAll(!all)}>
          {all ? "收合" : "全部 " + items.length + " 筆"}
        </Button>
      )}
    </section>
  );
}
