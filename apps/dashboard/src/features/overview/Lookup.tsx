import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import * as Radix from "@radix-ui/react-dialog";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CornerDownLeft, Search, ArrowUpRight } from "lucide-react";
import { AutoHeight, ChoiceList, Choice, useDialogFocus } from "@ui";
import type { Pond } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { matchesPond, norm, sites, statusNames } from "@/lib/farm";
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
  const reduce = useReducedMotion();
  const [needle, setNeedle] = useState("");
  const [recent, remember] = useWorkspaceState<string[]>("pondSearchHistory-" + site, []);
  const [index, focus] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const dialogFocus = useDialogFocus();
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
    <Radix.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <Radix.Portal forceMount>
        <AnimatePresence onExitComplete={() => search("")}>
          {open && (
            <Radix.Overlay key="lookup" asChild forceMount>
              <div className="lookup-veil" {...dialogFocus.capture}>
                <motion.div
                  className="lookup-scrim"
                  aria-hidden="true"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduce ? 0.1 : 0.2 }}
                />
                <Radix.Content
                  asChild
                  forceMount
                  aria-describedby={undefined}
                  onOpenAutoFocus={(event) => {
                    event.preventDefault();
                    dialogFocus.remember();
                    input.current?.focus({ preventScroll: true });
                  }}
                  onCloseAutoFocus={dialogFocus.restore}
                >
                  <motion.div
                    className="lookup-sheet"
                    initial={{ y: reduce ? 0 : -14, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{
                      y: reduce ? 0 : -14,
                      opacity: 0,
                      transition: { duration: reduce ? 0.1 : 0.21, ease: [0.32, 0.08, 0.48, 1] },
                    }}
                    transition={{ duration: reduce ? 0.1 : 0.26, ease: [0.22, 0.87, 0.27, 1] }}
                  >
                    <Radix.Title className="sr-only">
                      {purpose === "entry" ? "選擇登記池位" : "查找池缸"}
                    </Radix.Title>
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
                          aria-controls="pond-choices"
                          aria-activedescendant={target ? "pond-match-" + active : undefined}
                          value={needle}
                          onChange={(event) => search(event.target.value)}
                          onKeyDown={keys}
                        />
                      </label>
                      <Radix.Close aria-label="取消搜尋">取消</Radix.Close>
                    </div>
                    <output className="lookup-scope">
                      {purpose === "entry"
                        ? sites[site] + " · 選擇登記池位"
                        : query
                          ? sites[site] + " · " + results.length + " 池"
                          : recent.length
                            ? "最近查找與待追蹤"
                            : "目前池位與待追蹤"}
                    </output>
                    <AutoHeight>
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
                              <strong>{pond.code}</strong>
                              <span>
                                {sites[pond.site]} · {pond.zone}
                              </span>
                            </span>
                            <small data-attention={pond.attention || undefined}>
                              {pond.attention ? "待追蹤" : statusNames[pond.status]}
                            </small>
                            {active === i ? (
                              <CornerDownLeft aria-hidden="true" size={16} />
                            ) : (
                              <ArrowUpRight aria-hidden="true" size={16} />
                            )}
                          </Choice>
                        ))}
                      </ChoiceList>
                      {!results.length && (
                        <p className="lookup-none">沒有符合的池位，試試 NR2-3 或 E1</p>
                      )}
                    </AutoHeight>
                  </motion.div>
                </Radix.Content>
              </div>
            </Radix.Overlay>
          )}
        </AnimatePresence>
      </Radix.Portal>
    </Radix.Root>
  );
}
