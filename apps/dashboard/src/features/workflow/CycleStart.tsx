import { InventoryReview } from "./InventoryReview";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, ArrowRightLeft, Shrimp, Truck } from "lucide-react";
import { Button, Dialog, Disclosure, Selector } from "@ui";
import type { Pond } from "@/api/types";
import { useApp } from "@/app/context";
import { useReceipts } from "./useReceipts";
import { useSheetStep } from "@/hooks/useSheetStep";
import { useJump } from "@/hooks/useJump";
import { fmt } from "@/lib/farm";

function Review({ pond, open }: { pond: Pond; open: () => void }) {
  const { api } = useApp();
  const filter = { pond: pond.code };
  const { data, isError } = useQuery({
    queryKey: ["archive", pond.site, filter],
    queryFn: ({ signal }) => api.archive(pond.site, filter, signal),
    staleTime: Infinity,
  });
  return (
    <section className="stack">
      <strong>{pond.code} · 在養狀況待核對</strong>
      <p>
        歷史原表無法確認目前存量。若池裡已有蝦，請先核對原放養時間、批次、尾數與後續異動，避免重複放養。
      </p>
      <button className="inline-link" type="button" onClick={open}>
        {data
          ? data.total
            ? "核對本池原表 · " + fmt(data.total) + " 筆"
            : "本池查無原表 · 查看其他池號"
          : isError
            ? "前往歷史資料查詢"
            : "查看本池原表"}{" "}
        <ArrowUpRight size={15} />
      </button>
    </section>
  );
}

export default function CycleStart({
  initial,
  inventory,
  close,
}: {
  initial: string;
  inventory: boolean;
  close: () => void;
}) {
  return inventory ? (
    <InventoryReview initial={initial} close={close} />
  ) : (
    <StartOptions initial={initial} close={close} />
  );
}
function StartOptions({ initial, close }: { initial: string; close: () => void }) {
  const { board, site, edit, select } = useApp();
  const jump = useJump();
  const navigate = useNavigate();
  const { waiting, openReceipts } = useReceipts();
  const { sheet, advance } = useSheetStep(close);
  const [code, setCode] = useState(initial);
  const ponds = board.ponds.filter((p) => p.site === site);
  const available = ponds.filter((p) => p.status === "empty" && !p.cycleId);
  const target = available.find((p) => p.code === code);
  const sources = ponds.filter((p) => p.status === "active" && p.holdings.length);
  return (
    <Dialog
      {...sheet}
      title="建立池期"
      description="同一池從首次入池到清池封存算一期。首筆入池儲存後自動開期。"
    >
      <div className="stack">
        <strong>蝦從哪裡來？</strong>
        <section className="stack">
          <h3>
            <Shrimp size={17} aria-hidden /> 新批次放養
          </h3>
          <Selector aria-label="放養池位" value={target?.code ?? ""} onValueChange={setCode}>
            <option value="">{available.length ? "選擇放養池位" : "目前沒有可開期的池位"}</option>
            {available.map((p) => (
              <option key={p.code} value={p.code}>
                {p.code} · {p.zone}
                {p.pendingInventory ? " · 待核對" : ""}
              </option>
            ))}
          </Selector>
          {code && !target && <output>此池狀態已變更，請重新選擇。</output>}
          {target?.pendingInventory && (
            <Review pond={target} open={() => advance(() => jump.archive(target))} />
          )}
          <Button
            variant="primary"
            disabled={!target}
            onClick={() =>
              target &&
              advance(() => {
                select(site, target.code);
                edit({ pond: target, assignment: "stock", kind: "stock" });
              })
            }
          >
            {target ? "填寫 " + target.code + " 放養紀錄" : "填寫放養紀錄"}
          </Button>
        </section>
        <Disclosure label="從場內其他池移入" icon={<ArrowRightLeft size={17} />}>
          {sources.length ? (
            <div className="stack">
              <p>先選來源池，再於「移池與分缸」指定接收池與尾數。</p>
              <Selector
                aria-label="來源池"
                value=""
                onValueChange={(value) => {
                  const source = sources.find((p) => p.code === value);
                  if (source)
                    advance(() => {
                      select(site, source.code);
                      edit({ pond: source, assignment: "move", kind: "move" });
                    });
                }}
              >
                <option value="">選擇來源池</option>
                {sources.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.code} · {p.zone}
                  </option>
                ))}
              </Selector>
            </div>
          ) : (
            <p>目前沒有可移出的在池批次。請先核對來源池的入池紀錄。</p>
          )}
        </Disclosure>
        <Disclosure label="從其他場簽收" icon={<Truck size={17} />}>
          {waiting ? (
            <Button
              onClick={() =>
                advance(() => {
                  openReceipts();
                  void navigate({ to: "/transfers" });
                })
              }
            >
              選擇待簽收單與接收池 · {waiting} 筆
            </Button>
          ) : (
            <p>目前沒有待簽收單。請確認送出場已登記跨場送出。</p>
          )}
        </Disclosure>
      </div>
    </Dialog>
  );
}
