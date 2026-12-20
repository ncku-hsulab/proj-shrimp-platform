import { useState } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { Selector, Button, Dialog, Field } from "@ui";
import { useApp } from "@/app/context";
import { Empty } from "@/components/States";
import { fmt, sites, writable, sexNames } from "@/lib/farm";

export function StartOrder() {
  const { board, user, site, selected, edit } = useApp();
  const [open, setOpen] = useState(false);
  const [from, choose] = useState("");
  const candidates = board.ponds.filter(
    (p) => p.site === site && p.status === "active" && p.holdings.length && writable(user, p.site),
  );
  // Never silently swap out a previously selected source after a board refresh.
  const origin = candidates.find((p) => p.code === from);
  function start() {
    const initial =
      candidates.find((p) => p.site === site && p.code === selected.code) ??
      candidates.find((p) => p.site === site) ??
      candidates[0];
    choose(initial?.code ?? "");
    setOpen(true);
  }
  if (!writable(user, site)) return null;
  return (
    <>
      <Button variant="primary" className="exchange-primary" onClick={start}>
        <Plus size={16} aria-hidden="true" />
        建立送出單
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="選擇送出來源"
        description="先核對來源池與群體，收方到貨後再簽收。"
        footer={
          <>
            <Button onClick={() => setOpen(false)}>取消</Button>
            <Button
              variant="primary"
              disabled={!origin}
              onClick={() => {
                if (!origin) return;
                setOpen(false);
                edit({ pond: origin, kind: "move", send: true });
              }}
            >
              填寫送出單 <ArrowRight size={15} aria-hidden="true" />
            </Button>
          </>
        }
      >
        {candidates.length ? (
          <>
            <Field label="來源池缸" required>
              <Selector
                value={origin ? from : ""}
                onValueChange={(nextChoice) => choose(nextChoice)}
              >
                {!origin && <option value="">請重新選擇可送出的池位</option>}
                {candidates.map((p) => (
                  <option key={p.site + "/" + p.code} value={p.code}>
                    {sites[p.site]} · {p.code} · {new Set(p.holdings.map((h) => h.batchId)).size} 批
                  </option>
                ))}
              </Selector>
            </Field>
            {origin && (
              <div className="exchange-source">
                <p>送往 {origin.site === "annan" ? sites.hualien : sites.annan}</p>
                {origin.holdings.map((h, i) => (
                  <div key={i}>
                    <span>
                      {board.batches.find((b) => b.id === h.batchId)?.name || "批次未登記"}
                      {" · "}
                      {sexNames[h.sex]}
                    </span>
                    <b>{fmt(h.count)} 尾</b>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <Empty title="目前沒有可送出的群體" detail="請先核對本場在池批次。" />
        )}
      </Dialog>
    </>
  );
}
