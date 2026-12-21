import { statusLabel } from "@/features/overview/inventory";
import { PondCode } from "@/components/PondCode";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { CornerDownLeft, Search, ArrowUpRight, ScanQrCode, Keyboard } from "lucide-react";
import { AutoHeight, ChoiceList, Choice, Dialog } from "@ui";
import type { Pond } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { matchesPond, norm, sites } from "@/lib/farm";
import { useNavigate } from "@tanstack/react-router";
import { PondScanner } from "./PondScanner";
import "./lookup.css";

const keyOf = (p: Pond) => p.site + ":" + p.code;

export function FindTrigger({
  onClick,
  compact = false,
}: {
  onClick: () => void;
  compact?: boolean;
}) {
  return (
    <button
      className="pond-switcher"
      type="button"
      onClick={onClick}
      aria-label="搜尋池號或批次"
      aria-haspopup="dialog"
      title="搜尋池號或批次（/）"
    >
      <Search size={compact ? 21 : 17} />
      {!compact && (
        <>
          <span>搜尋池號或批次</span>
          <kbd>/</kbd>
        </>
      )}
    </button>
  );
}
function rank(p: Pond, query: string, site: Pond["site"]) {
  const q = norm(query, p.site),
    code = norm(p.code, p.site);
  return (code === q ? 0 : code.startsWith(q) ? 2 : 4) + (p.site === site ? 0 : 1);
}
export function Lookup({
  open,
  close,
  choose,
  purpose = "find",
}: {
  purpose?: "find" | "entry";
  open: boolean;
  close: () => void;
  choose: (p: Pond) => void;
}) {
  const { board, site, selected } = useApp();

  const navigate = useNavigate();
  const [scanning, scan] = useState(false);
  const stop = useCallback(() => scan(false), []);

  const [needle, setNeedle] = useState("");
  const [recent, remember] = useWorkspaceState<string[]>("pondSearchHistory-" + site, []);
  const [index, focus] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const list = useRef<HTMLDivElement>(null);
  const query = needle.trim();
  const results = useMemo(() => {
    if (!open) return [];
    if (!query && purpose === "entry") return board.ponds.filter((p) => p.site === site);
    if (!query) {
      const keys = new Set([
        ...recent,
        keyOf(selected),
        ...board.ponds.filter((p) => p.site === site && p.attention).map(keyOf),
      ]);
      return Array.from(keys, (k) => board.ponds.find((p) => keyOf(p) === k))
        .filter((p): p is Pond => p?.site === site)
        .slice(0, 6);
    }
    return board.ponds
      .filter((p) => p.site === site && matchesPond(p, query, board.batches))
      .sort((a, b) => rank(a, query, site) - rank(b, query, site));
  }, [open, query, board, site, selected, recent, purpose]);
  const active = Math.min(index, results.length - 1);
  const target = results[active];
  function pick(p: Pond) {
    remember((current) => [keyOf(p), ...current.filter((k) => k !== keyOf(p))].slice(0, 4));
    choose(p);
  }
  function search(value: string) {
    setNeedle(value);
    focus(0);
    list.current?.scrollTo(0, 0);
  }
  useEffect(() => {
    if (!open) return;
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active, query, open]);
  function keys(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && target) {
      e.preventDefault();
      pick(target);
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && results.length) {
      e.preventDefault();
      focus((active + results.length + (e.key === "ArrowDown" ? 1 : -1)) % results.length);
    }
  }
  return (
    <Dialog
      searchInput={input}
      title={purpose === "entry" ? "選擇登記池位" : "查找池缸"}
      open={open}
      onOpenChange={close}
      onExited={() => {
        stop();
        search("");
      }}
    >
      <div className="lookup-line">
        <label>
          <Search size={19} />
          <input
            ref={input}
            type="search"
            placeholder="池號、區域、批次或家系"
            aria-label="搜尋本場池號、區域、眼標或家系"
            autoComplete="off"
            enterKeyHint="search"
            onFocus={stop}
            aria-controls={scanning ? undefined : "pond-choices"}
            aria-activedescendant={!scanning && target ? "pond-match-" + active : undefined}
            value={needle}
            onChange={(event) => search(event.target.value)}
            onKeyDown={keys}
          />
        </label>
        <button
          type="button"
          aria-label={scanning ? "輸入池號" : "掃描池位 QR Code"}
          title={scanning ? "輸入池號" : "掃描池位 QR Code"}
          onClick={() => {
            if (scanning) {
              stop();
              input.current?.focus();
            } else {
              input.current?.blur();
              scan(true);
            }
          }}
        >
          {scanning ? <Keyboard size={20} /> : <ScanQrCode size={20} />}
        </button>
        <button type="button" onClick={close} aria-label="取消搜尋">
          取消
        </button>
      </div>
      <AutoHeight>
        {scanning ? (
          <PondScanner
            found={(p) => {
              stop();
              if (purpose === "entry") {
                pick(p);
                return;
              }
              close();
              void navigate({
                to: "/p/$site/$pond",
                params: { site: p.site, pond: p.code },
              });
            }}
            onlySite={purpose === "entry" ? site : undefined}
          />
        ) : (
          <>
            <output className="lookup-scope">
              {purpose === "entry"
                ? sites[site] + " · 選擇登記池位"
                : query
                  ? sites[site] + " · " + results.length + " 池"
                  : recent.length
                    ? "最近查找與待追蹤"
                    : "目前池位與待追蹤"}
            </output>
            <ChoiceList
              ref={list}
              name="池位結果"
              id="pond-choices"
              active={target ? keyOf(target) : null}
            >
              {results.map((pond, i) => (
                <Choice
                  key={keyOf(pond)}
                  id={"pond-match-" + i}
                  value={keyOf(pond)}
                  selected={active === i}
                  onPoint={() => focus(i)}
                  onSelect={() => pick(pond)}
                >
                  <span className="lookup-identity">
                    <strong>
                      <PondCode code={pond.code} />
                    </strong>
                    <span>
                      {sites[pond.site]} · {pond.zone}
                    </span>
                  </span>
                  <small data-attention={pond.attention || undefined}>
                    {pond.attention ? "待追蹤" : statusLabel(pond.pendingInventory, pond.status)}
                  </small>
                  {active === i ? (
                    <CornerDownLeft aria-hidden="true" size={16} />
                  ) : (
                    <ArrowUpRight aria-hidden="true" size={16} />
                  )}
                </Choice>
              ))}
            </ChoiceList>
            {!results.length && <p className="lookup-none">沒有符合的池位，試試 NR2-3 或 E1</p>}
          </>
        )}
      </AutoHeight>
    </Dialog>
  );
}
