import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Dialog } from "@ui";
import { useApp } from "./context";
import { sites, writable } from "@/lib/farm";
import type { Site } from "@/api/client";

export function LocationSwitch({ collapse }: { collapse: () => void }) {
  const { board, site, user, select } = useApp();
  const [open, show] = useState(false);
  const places = Object.keys(sites) as Site[];
  return (
    <>
      <button
        type="button"
        className="choose-site"
        aria-label={sites[site]}
        title="切換場域"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          collapse();
          show(true);
        }}
      >
        <span>
          {sites[site].slice(0, 2)}
          <span className="location-long">{sites[site].slice(2)}</span>
        </span>
        <ChevronDown size={15} aria-hidden />
      </button>
      <Dialog open={open} onOpenChange={show} title="切換場域">
        <div className="site-menu">
          {places.map((code) => (
            <button
              type="button"
              key={code}
              className="split"
              aria-pressed={site === code}
              onClick={() => {
                if (site !== code) select(code);
                show(false);
              }}
            >
              <span>
                <b>{sites[code]}</b>
                <small>
                  {board.ponds.filter((p) => p.site === code).length} 池
                  {!writable(user, code) ? " · 唯讀" : ""}
                </small>
              </span>
              {site === code && <Check size={19} aria-hidden />}
            </button>
          ))}
        </div>
      </Dialog>
    </>
  );
}
