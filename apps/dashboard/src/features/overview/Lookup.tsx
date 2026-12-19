import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import * as Radix from "@radix-ui/react-dialog";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, CornerDownLeft, Search } from "lucide-react";
import { AutoHeight, slideSelection } from "@ui";
import type { Pond } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { matchesPond, norm, sites, statusNames } from "@/lib/farm";
import "./lookup.css";

const keyOf = (p: Pond) => p.site + ":" + p.code;
const shape = "pond-search-surface";
export function FindTrigger({
  onClick,
  compact = false,
}: {
  onClick: () => void;
  compact?: boolean;
}) {
  const reduce = useReducedMotion();
  return (
    <button
      className="pond-switcher"
      type="button"
      onClick={onClick}
      aria-label="搜尋池號或批次"
      aria-haspopup="dialog"
      title="搜尋池號或批次（/）"
    >
      <motion.span
        aria-hidden="true"
        className="query-surface"
        layoutId={reduce ? undefined : shape}
        transition={slideSelection}
      />
      <Search size={compact ? 17 : 15} />
      {compact ? "搜尋" : "搜尋池號或批次"}
      {!compact && <kbd>/</kbd>}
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
}: {
  open: boolean;
  close: () => void;
  choose: (p: Pond) => void;
}) {
  const { board, site, selected } = useApp();
  const reduce = useReducedMotion();
  const [needle, setNeedle] = useState("");
  const [recent, remember] = useWorkspaceState<string[]>("pondSearchHistory", []);
  const [index, focus] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const caller = useRef<HTMLElement | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const query = needle.trim();
  const results = useMemo(() => {
    if (!open) return [];
    if (!query) {
      const keys = new Set([
        ...recent,
        keyOf(selected),
        ...board.ponds.filter((p) => p.site === site && p.attention).map(keyOf),
      ]);
      return Array.from(keys, (k) => board.ponds.find((p) => keyOf(p) === k))
        .filter((p): p is Pond => !!p)
        .slice(0, 6);
    }
    return board.ponds
      .filter((p) => matchesPond(p, query, board.batches))
      .sort((a, b) => rank(a, query, site) - rank(b, query, site));
  }, [open, query, board, site, selected, recent]);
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
    list.current?.children[active]?.scrollIntoView({ block: "nearest" });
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
              <motion.div
                className="lookup-veil"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14 }}
              >
                <Radix.Content
                  forceMount
                  className="lookup-sheet"
                  aria-describedby={undefined}
                  onOpenAutoFocus={(e) => {
                    e.preventDefault();
                    caller.current =
                      document.activeElement instanceof HTMLElement ? document.activeElement : null;
                    input.current?.focus({ preventScroll: true });
                  }}
                  onCloseAutoFocus={(e) => {
                    e.preventDefault();
                    if (document.activeElement === document.body)
                      caller.current?.focus({ preventScroll: true });
                  }}
                >
                  <motion.div
                    aria-hidden="true"
                    className="query-surface"
                    layoutId={reduce ? undefined : shape}
                    transition={slideSelection}
                  />
                  <Radix.Title className="sr-only">查找池缸</Radix.Title>
                  <motion.div
                    className="lookup-inner"
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 0 }}
                    transition={{ duration: 0.16 }}
                  >
                    <div className="lookup-line">
                      <Search size={20} />
                      <input
                        ref={input}
                        type="search"
                        placeholder="池號、區域、批次或家系"
                        aria-label="搜尋兩場池號、區域、眼標或家系"
                        autoComplete="off"
                        enterKeyHint="search"
                        aria-controls="pond-choices"
                        aria-activedescendant={target ? "pond-match-" + active : undefined}
                        value={needle}
                        onChange={(e) => search(e.target.value)}
                        onKeyDown={keys}
                      />
                      <Radix.Close aria-label="取消搜尋">取消</Radix.Close>
                    </div>
                    <div className="lookup-scope">
                      <output>
                        {query
                          ? "兩場共 " + results.length + " 池"
                          : recent.length
                            ? "最近查找與待追蹤"
                            : "目前池位與待追蹤"}
                      </output>
                      <span>選取後定位池位</span>
                    </div>
                    <AutoHeight>
                      <div
                        className="lookup-options"
                        ref={list}
                        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- Rich option text and virtual focus from an external search field.
                        role="listbox"
                        id="pond-choices"
                        aria-label="池位結果"
                      >
                        {results.map((pond, i) => (
                          <motion.div
                            key={keyOf(pond)}
                            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- Rich option with site, name, and state.
                            role="option"
                            id={"pond-match-" + i}
                            aria-selected={active === i}
                            initial={reduce ? false : { opacity: 0.42, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.15, delay: Math.min(5, i) * 0.014 }}
                            onMouseMove={() => focus(i)}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => pick(pond)}
                          >
                            <strong>{pond.code}</strong>
                            <span>
                              {sites[pond.site]} · {pond.zone}
                            </span>
                            <small>{pond.attention ? "待追蹤" : statusNames[pond.status]}</small>
                            {active === i ? (
                              <CornerDownLeft aria-hidden="true" size={15} />
                            ) : (
                              <ArrowRight aria-hidden="true" size={14} />
                            )}
                          </motion.div>
                        ))}
                      </div>
                      {!results.length && (
                        <p className="lookup-none">沒有符合的池位，試試 NR2-3 或 E1</p>
                      )}
                    </AutoHeight>
                  </motion.div>
                </Radix.Content>
              </motion.div>
            </Radix.Overlay>
          )}
        </AnimatePresence>
      </Radix.Portal>
    </Radix.Root>
  );
}
