import { lazy, Suspense } from "react";
import { useApp } from "@/app/context";

const Rounds = lazy(() => import("./Rounds").then((m) => ({ default: m.Rounds })));
export function RoundsDialog({ close }: { close: () => void }) {
  const { board, site, api, client, notice } = useApp();
  return (
    <Suspense fallback={null}>
      <Rounds
        board={board}
        site={site}
        close={close}
        save={async (items) => {
          try {
            await api.rounds(items);
          } finally {
            await client.invalidateQueries({ queryKey: ["board"] });
          }
          notice("已儲存 " + items.length + " 池巡池紀錄");
        }}
      />
    </Suspense>
  );
}
