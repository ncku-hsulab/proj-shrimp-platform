import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/app/context";
import type { Board, Pond } from "@/api/types";
import { isAdditive } from "@/features/materials/catalog";
import { today } from "@/lib/time";
import type { Draft, Mode } from "./draft";
import { matchReferences, siteVersions } from "./references";

type Options = {
  board: Board;
  site: Pond["site"];
  mode: Mode;
  draft: Draft;
  enabled: boolean;
};

// Both steps use one lookup. A change of category can reuse the day's entries,
// but a pond version change requires a fresh comparison.
export function useRoundReferences({ board, site, mode, draft, enabled }: Options) {
  const { client, queries } = useApp();
  const date = draft.when.slice(0, 10);
  const validDate = date.length === 10 && date >= "1900-01-01" && date <= today();
  const versions = useMemo(() => siteVersions(board, site), [board, site]);
  const materials = useQuery({ ...queries.materials(site), enabled: mode === "feed" });
  const feeds = useMemo(
    () =>
      materials.data?.items
        .map(({ item }) => item)
        .filter((m) => m.active && !isAdditive(m) && (m.unit === "kg" || m.unit === "g")) ?? [],
    [materials.data],
  );
  const references = useQuery({
    ...queries.roundReferences(site, date, versions),
    enabled: validDate && enabled,
  });
  const { byPond, dailyEntries, stale } = useMemo(
    () => matchReferences(board, site, date, mode, draft.kind, references.data),
    [board, site, date, mode, draft.kind, references.data],
  );
  const ready = validDate && references.isSuccess && !stale;
  async function retryReferences() {
    if (stale) {
      const { queryKey } = queries.board();
      await client.invalidateQueries({ queryKey });
      const current = client.getQueryData(queryKey);
      // A new board version already triggers a new query. Otherwise retry
      // this lookup too, e.g. if an old response raced with the board.
      if (!current || siteVersions(current, site) !== versions) return;
    }
    await references.refetch();
  }

  const status = ready
    ? null
    : {
        validDate,
        stale,
        failed: references.isError,
        fetching: references.isFetching,
        retry: retryReferences,
      };
  return { feeds, byPond, dailyEntries, ready, status };
}

export type RoundLookups = ReturnType<typeof useRoundReferences>;
