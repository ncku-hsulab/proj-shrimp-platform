import { useApp } from "@/app/context";
import { useWorkspaceWriter } from "@/app/state";

export function useReceipts() {
  const { board, site } = useApp();
  const write = useWorkspaceWriter();
  const waiting = board.shipments.filter(
    (s) => s.target === site && s.received === undefined,
  ).length;
  function openReceipts() {
    write("exchangeStage/" + site, "waiting");
    write("exchangeQuery/" + site, "");
    write("exchangeFocus/" + site, "");
    write("exchangeDirection/" + site, site === "annan" ? "hualien" : "annan");
  }
  return { waiting, openReceipts };
}
