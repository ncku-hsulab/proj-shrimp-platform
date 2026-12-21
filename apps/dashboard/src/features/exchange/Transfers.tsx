import { BarSlot, PageTitle } from "@/app/HeaderActions";
import { PondCode } from "@/components/PondCode";
import { DockTitle } from "@/app/routing/DockTitle";
import { Fragment, useMemo, useRef, type KeyboardEvent } from "react";
import { AnimatePresence, useReducedMotion } from "motion/react";
import { ArrowRight, Check, ChevronDown, Clock3, MoveRight } from "lucide-react";
import { Selector, Button, Field } from "@ui";
import { FilterSheet } from "@/components/FilterSheet";
import { useApp } from "@/app/context";
import { useWorkspaceState } from "@/app/state";
import { fmt } from "@/lib/farm";
import { Segments, SearchBox } from "@/components/FarmControls";
import { Empty } from "@/components/States";
import { filterOrders, orderIndex, type Stage, type Order, type Direction } from "./orders";
import { Preview } from "./Preview";
import { StartOrder } from "./StartOrder";
import "./exchange.css";

const stages: Stage[] = ["all", "waiting", "received", "difference"];
const labels: Record<Stage, string> = {
  all: "全部",
  waiting: "待簽收",
  received: "已簽收",
  difference: "有差額",
};
const shortSite = { annan: "安南", hualien: "花蓮" };
const pageSize = 48;

function Summary({ order }: { order: Order }) {
  const { shipment: s, batch, delta, sentAt } = order;
  const pending = delta === undefined;
  return (
    <>
      <span className="exchange-id">
        <strong>{batch?.name || "未記錄批次"}</strong>
        <time dateTime={s.at}>{sentAt}</time>
      </span>
      <span className="exchange-journey">
        <span>
          {shortSite[s.source]} <PondCode site={s.source} code={s.pond} />
        </span>
        <MoveRight size={16} aria-hidden="true" />
        <span>{shortSite[s.target]}</span>
      </span>
      <span className="exchange-amount" data-received={!pending}>
        <span>
          <small>送出 </small>
          {fmt(s.sent)} 尾
        </span>
        <small>實收 {pending ? "—" : <b>{fmt(s.received)} 尾</b>}</small>
      </span>
      <span
        className="exchange-state"
        data-state={pending ? "waiting" : delta ? "difference" : "signed"}
      >
        {pending ? (
          <span>
            <Clock3 size={14} aria-hidden="true" />
            待簽收
          </span>
        ) : delta ? (
          <span>
            差額 {delta > 0 ? "+" : ""}
            {fmt(delta)} 尾
          </span>
        ) : (
          <span>
            <Check size={15} aria-hidden="true" />
            已簽收
          </span>
        )}
      </span>
      <ChevronDown size={15} className="exchange-chevron" aria-hidden="true" />
    </>
  );
}

export function Transfers() {
  const { board, user, site } = useApp();
  const [stage, setStage] = useWorkspaceState<Stage>("exchangeStage/" + site, "all");
  const [search, setSearch] = useWorkspaceState("exchangeQuery/" + site, "");
  const [direction, setDirection] = useWorkspaceState<Direction>(
    "exchangeDirection/" + site,
    "both",
  );
  // Empty string follows the first match. Null is an explicit collapse.
  const [focus, setFocus] = useWorkspaceState<string | null>("exchangeFocus/" + site, "");
  const [limit, setLimit] = useWorkspaceState("exchangeLimit/" + site, pageSize);
  const reduced = useReducedMotion();
  const list = useRef<HTMLDivElement>(null);
  const indexed = useMemo(
    () =>
      orderIndex(
        board.shipments.filter((s) => s.source === site || s.target === site),
        board.batches,
        user,
        site,
      ),
    [board.shipments, board.batches, user, site],
  );
  const { rows, counts } = useMemo(
    () => filterOrders(indexed, stage, direction, search),
    [indexed, stage, direction, search],
  );
  const visible = rows.slice(0, limit);
  const chosen =
    focus === null ? undefined : (visible.find((row) => row.shipment.id === focus) ?? visible[0]);

  function resetPage() {
    setLimit(pageSize);
    setFocus("");
  }
  function choose(id: string | null, keyboard = false) {
    setFocus(id);
    if (!id) return;
    const grid = list.current;
    if (!grid) return;
    const row =
      grid.querySelectorAll<HTMLButtonElement>(".exchange-line")[
        visible.findIndex((r) => r.shipment.id === id)
      ];
    if (!row) return;
    if (keyboard) row.focus({ preventScroll: true });
    // In narrow view an earlier order may collapse above this row. Anchor
    // the newly opened heading rather than jumping to unrelated content.
    requestAnimationFrame(() => {
      if (!row.isConnected) return;
      if (getComputedStyle(grid).display === "block") {
        row.scrollIntoView({ block: "start", behavior: reduced ? "instant" : "smooth" });
      } else if (keyboard) row.scrollIntoView({ block: "nearest" });
    });
  }
  function onKey(event: KeyboardEvent, index: number) {
    if (event.key === "Escape" && visible[index] === chosen) {
      collapse();
      return;
    }
    const next = (
      { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: visible.length - 1 } as Record<
        string,
        number
      >
    )[event.key];
    if (next === undefined) return;
    event.preventDefault();
    if (visible[next]) choose(visible[next].shipment.id, true);
  }
  function collapse() {
    list.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus();
    setFocus(null);
  }
  return (
    <div className="exchange">
      <div className="page-head compact-heading">
        <PageTitle>跨場交接</PageTitle>
        <BarSlot id="header-actions">
          <StartOrder />
        </BarSlot>
      </div>
      <div className="exchange-tools title-dock sticky-edge">
        <DockTitle />
        <Segments
          name="交接單狀態"
          indicator="capsule"
          value={stage}
          choose={(v) => {
            setStage(v);
            resetPage();
          }}
          items={stages.map((value) => ({
            value,
            label: (
              <>
                {labels[value]} <span aria-hidden={value !== "waiting"}>{counts[value]}</span>
              </>
            ),
          }))}
        />
        <div className="exchange-filter">
          <FilterSheet<{ stage: Stage; direction: Direction }>
            title="篩選交接單"
            label="篩選交接單"
            className="exchange-options"
            count={Number(stage !== "all") + Number(direction !== "both")}
            value={{ stage, direction }}
            reset={{ stage: "all", direction: "both" }}
            apply={(next) => {
              setDirection(next.direction);
              setStage(next.stage);
              resetPage();
            }}
          >
            {(draft, change) => (
              <>
                <Field label="狀態" className="span">
                  <Selector
                    value={draft.stage}
                    onValueChange={(nextChoice) => change({ stage: nextChoice as Stage })}
                  >
                    {stages.map((key) => (
                      <option key={key} value={key}>
                        {labels[key]} · {counts[key]}
                      </option>
                    ))}
                  </Selector>
                </Field>
                <Field label="方向" className="span">
                  <Selector
                    value={draft.direction}
                    onValueChange={(nextChoice) => change({ direction: nextChoice as Direction })}
                  >
                    <option value="both">全部方向</option>
                    <option value="annan">安南 → 花蓮</option>
                    <option value="hualien">花蓮 → 安南</option>
                  </Selector>
                </Field>
              </>
            )}
          </FilterSheet>
          <div className="picker-slot">
            <Selector
              aria-label="交接方向"
              value={direction}
              onValueChange={(nextChoice) => {
                setDirection(nextChoice as Direction);
                resetPage();
              }}
            >
              <option value="both">全部方向</option>
              <option value="annan">安南 → 花蓮</option>
              <option value="hualien">花蓮 → 安南</option>
            </Selector>
          </div>
          <SearchBox
            value={search}
            onChange={(v) => {
              setSearch(v);
              resetPage();
            }}
            placeholder="搜尋池位、批次、眼標或登記人"
            onEnter={() => {
              if (rows[0]) choose(rows[0].shipment.id, true);
            }}
          />
        </div>
        <div className="exchange-applied">
          {direction !== "both" && shortSite[direction] + "送出 · "}
          {labels[stage]} {rows.length} 筆
          {stage === "all" && counts.waiting > 0 && "　待簽收 " + counts.waiting + " 筆"}
        </div>
      </div>
      {!rows.length ? (
        <div className="exchange-empty">
          <Empty
            title={indexed.length ? "沒有相符的交接單" : "尚無跨場交接單"}
            detail={
              indexed.length
                ? "可切換狀態、方向或清除搜尋條件。"
                : "送方登記後，收方即可在這裡核對實收與分池。"
            }
          />
          {indexed.length > 0 && (
            <Button
              onClick={() => {
                setSearch("");
                setStage("all");
                setDirection("both");
                resetPage();
              }}
            >
              清除篩選
            </Button>
          )}
        </div>
      ) : (
        <div
          className="exchange-list"
          ref={list}
          data-preview={!!chosen}
          style={{
            gridTemplateRows: "auto repeat(" + visible.length + ", max-content) minmax(0,1fr)",
          }}
        >
          <div className="exchange-columns" aria-hidden="true">
            <span>批次與送出時間</span>
            <span>
              來源池 <ArrowRight size={12} /> 收方
            </span>
            <span>送出 / 實收</span>
            <span>狀態與差額</span>
          </div>
          {visible.map((order, i) => {
            const id = order.shipment.id;
            const active = chosen === order;
            return (
              <Fragment key={id}>
                <button
                  type="button"
                  className="exchange-line"
                  aria-expanded={active}
                  aria-controls={active ? "exchange-" + id : undefined}
                  onKeyDown={(e) => onKey(e, i)}
                  onClick={() => choose(active ? null : id)}
                >
                  <Summary order={order} />
                </button>
                <AnimatePresence initial={false}>
                  {active && (
                    <Preview key={id} order={order} close={collapse} pin={() => setFocus(id)} />
                  )}
                </AnimatePresence>
              </Fragment>
            );
          })}
          {rows.length > limit && (
            <button
              className="exchange-more"
              type="button"
              onClick={() => setLimit((n) => n + pageSize)}
            >
              顯示更多交接單 · 尚有 {fmt(rows.length - limit)} 筆 <ChevronDown size={15} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
