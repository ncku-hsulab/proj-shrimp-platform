import { Annotate } from "@/components/Annotate";
import { useId, useState, useRef, useLayoutEffect } from "react";
import { useQuery, useInfiniteQuery } from "@tanstack/react-query";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import {
  Plus,
  Trash2,
  Scale,
  Waves,
  ChevronLeft,
  ChevronRight,
  ArrowLeftRight,
  Check,
  History,
} from "lucide-react";
import { useDraftRows, Button, Disclosure, Segments, AutoHeight, SpringCheck } from "@ui";
import { useApp } from "@/app/context";
import { InfoPopover } from "@/components/InfoPopover";
import { sameCode } from "../materials/catalog";
import { FeedTime } from "./FeedTime";
import { Input } from "./Inputs";
import { emptyFeed, type DraftProps, type Fields } from "./draft";
import { Portion } from "./Portion";
import { StepNumber } from "./Quantity";
import { hasAmounts, quantityStep } from "./quantity";
import { FeedInventory, FeedMark } from "./FeedInventory";
import { chosenLines, feedOptions, portionPatch, type FeedOption } from "./feedOptions";
import { previousFeed } from "./previousFeed";
import { shortDate } from "@/lib/time";
import { fmt } from "@/lib/farm";
import "./feeding.css";
import "./feed-inventory.css";

export function Feeding({ draft, request, change }: DraftProps) {
  const { pond, event } = request;
  const byMeal = pond.site === "annan";
  const { api, user, queries } = useApp();
  const catalog = useQuery(queries.materials(pond.site));
  const kind = !byMeal
    ? "月料號"
    : pond.code.startsWith("LR")
      ? "蝦苗餵食"
      : /^M\d/.test(pond.code)
        ? "催熟生殘餌"
        : "";
  const filter = { pond: pond.code, kind };
  const archive = useQuery({
    queryKey: ["archive", pond.site, filter],
    queryFn: ({ signal }) => api.archive(pond.site, filter, signal),
    enabled: !!user.archive && !!kind,
    staleTime: 60000,
  });
  const recent = useInfiniteQuery(
    queries.events({ site: pond.site, pond: pond.code, kind: "feed", limit: 12 }),
  );
  const known = catalog.data?.items.map((x) => x.item) ?? [];
  const items = feedOptions(known, archive.data?.items ?? [], recent.data?.pages[0]?.items);
  const { values } = draft;
  const lines = chosenLines(draft.lines);
  const removed = useDraftRows(lines, (next) => change("lines", next), 0);
  // A daily sample may resolve after the sheet opens. Null means the
  // operator explicitly returned to the summary, even with an empty dose.
  const [selection, setFocus] = useState<number | null>();
  const focus =
    selection === undefined ? (lines.length === 1 && !hasAmounts(lines[0]) ? 0 : null) : selection;
  const [picking, pick] = useState(false);

  const stopped = values.stopped === "true";
  const conflict =
    stopped &&
    lines.some((l) => Number(l.offered) > 0 || Number(l.residual) > 0 || l.residualSeen === "true");
  const active = focus === null ? undefined : lines[focus];
  const adding = !active && (picking || (!lines.length && !stopped));
  const prior =
    event || lines.length || stopped
      ? undefined
      : previousFeed(recent.data?.pages.flatMap((p) => p.items) ?? [], items, {
          cycleId: draft.entry.cycleId,
          day: values.day || draft.when.slice(0, 10),
          meal: byMeal ? Number(values.meal) || undefined : undefined,
        });
  function repeat() {
    if (!prior) return;
    change(
      "lines",
      prior.lines.map((row) => ({ ...row, localKey: crypto.randomUUID() })),
    );
    pick(false);
    setFocus(prior.lines.length === 1 ? 0 : null);
  }
  const group = useId();
  const reduce = useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  const last = useRef("");
  const view = adding ? "shelf" : active ? (picking ? "replace" : "dose") : "list";
  useLayoutEffect(() => {
    if (last.current && last.current !== view) {
      const el = panel.current?.querySelector<HTMLElement>(
        ".feed-shelf button,.feed-return,.feed-edit,.feed-add",
      );
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "nearest" });
    }
    last.current = view;
  }, [view]);
  function option(row: Fields): FeedOption {
    return (
      items.find((m) => sameCode(m.code, row.code)) ?? {
        name: row.code,
        code: row.code,
        category: "feed",
        unit: "g",
      }
    );
  }
  function edit(patch: Fields) {
    // Keep an asynchronously suggested daily ration open after its first keystroke.
    setFocus(focus);
    change(
      "lines",
      lines.map((r, i) => (i === focus ? { ...r, ...patch } : r)),
    );
    if (patch.code) pick(false);
  }
  function add(item: FeedOption) {
    change("lines", [
      ...lines,
      { ...emptyFeed(), localKey: crypto.randomUUID(), ...portionPatch(item) },
    ]);
    setFocus(lines.length);
    pick(false);
  }
  function back() {
    pick(false);
    setFocus(null);
  }
  function shelf(choose: (m: FeedOption) => void) {
    // The order depends on recent use. Never move a feed under a finger.
    if (catalog.isPending || archive.isLoading || recent.isLoading)
      return (
        <output className="feed-shelf feed-waiting" aria-label="讀取餌料">
          <span />
          <span />
          <span />
        </output>
      );
    const available = items.filter((m) => !lines.some((row) => sameCode(row.code, m.code)));
    return (
      <FeedInventory
        pond={pond}
        items={available}
        excluded={lines.map((l) => l.code)}
        known={known}
        choose={choose}
        returnToList={active ? () => pick(false) : lines.length || stopped ? back : undefined}
      />
    );
  }
  return (
    <div className="feeding span">
      <div className="feed-context">
        <FeedTime
          day={request.feedDay}
          workDay={values.day}
          setDay={(day) => change("values", { ...values, day })}
          value={draft.when}
          allowOvernight={byMeal}
          change={(v) => change("when", v)}
        />
        <div className="meal-plan">
          {byMeal ? (
            <StepNumber
              compact
              name="meal"
              label="餐次"
              minimum={1}
              value={values.meal}
              required
              change={(v) => change("values", { ...values, meal: v })}
            />
          ) : (
            <strong>每日總量</strong>
          )}
          <SpringCheck
            className="pause-feed"
            tone="amber"
            checked={stopped}
            aria-label={byMeal ? "確認此餐停餌" : "確認本日停餌"}
            onChange={(e) => {
              back();
              change("values", { ...values, stopped: String(e.target.checked) });
            }}
          >
            停餌
          </SpringCheck>
          <InfoPopover label="投餵登記說明">
            <p>
              {byMeal
                ? "每餐一筆。跨夜投餵可指定前一個作業日。"
                : "同一池每天一筆，請填當日累計實投量。"}
            </p>
            <p>混料逐項記錄。未量測留空，確定未投填 0。整{byMeal ? "餐" : "天"}未餵請選停餌。</p>
          </InfoPopover>
        </div>
      </div>
      {conflict && (
        <p className="warning" role="alert">
          停餌時，實投量和殘餌須留空或填零。
        </p>
      )}
      {catalog.error && (
        <button type="button" className="inline-link" onClick={() => void catalog.refetch()}>
          品項讀取失敗，重試
        </button>
      )}
      <LayoutGroup id={group}>
        <Annotate at="feed">
          <AutoHeight>
            <div ref={panel} className="feed-station">
              {active ? (
                <section className="feed-portion">
                  <Portion
                    site={pond.site}
                    historical={!!event}
                    row={active}
                    edit={edit}
                    stopped={stopped}
                    setup={picking}
                    picker={(requestChange) =>
                      picking ? (
                        shelf((item) => requestChange(portionPatch(item)))
                      ) : (
                        <>
                          <div className="feed-detail-head">
                            <Button
                              size="sm"
                              className="feed-return"
                              variant="ghost"
                              onClick={back}
                            >
                              <ChevronLeft size={16} />
                              {byMeal ? "本餐清單" : "本日清單"}
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => pick(true)}>
                              <ArrowLeftRight size={15} />
                              更換餌料
                            </Button>
                          </div>
                          <div className="feed-hero">
                            <span className="feed-selected">
                              <FeedMark item={option(active)} size={64} />
                              <strong>{active.code || "請更換餌料"}</strong>
                            </span>
                            {active.sampleAt ? (
                              <small>
                                <Scale size={14} /> 沿用 {active.sampleAt.slice(5, 10)} 秤重料號
                              </small>
                            ) : (
                              <small>
                                {option(active).material?.name !== active.code &&
                                  option(active).material?.name}
                                {option(active).source && option(active).source + "，請確認單位"}
                              </small>
                            )}
                          </div>
                        </>
                      )
                    }
                  />
                  {!picking && (
                    <>
                      <FeedObservations
                        row={active}
                        edit={edit}
                        seen={byMeal || !!(active.residual || active.residualSeen)}
                      />
                      <div className="feed-detail-end">
                        <Button size="sm" onClick={back}>
                          <Check size={16} />
                          完成此項
                        </Button>
                      </div>
                    </>
                  )}
                </section>
              ) : adding ? (
                <>
                  {prior && (
                    <button type="button" className="feed-repeat" onClick={repeat}>
                      <History size={18} aria-hidden />
                      <span>
                        <strong>
                          帶入 {shortDate(prior.day)}
                          {prior.meal ? " 第 " + prior.meal + " 餐" : ""}
                        </strong>
                        <small>
                          {prior.lines
                            .map((l) => l.code + " " + fmt(Number(l.offered)) + " " + l.unit)
                            .join("、")}
                          {prior.skipped.length > 0 &&
                            "（" + prior.skipped.join("、") + " 請另選）"}
                        </small>
                      </span>
                      <ChevronRight size={16} aria-hidden />
                    </button>
                  )}
                  {shelf(add)}
                </>
              ) : (
                <>
                  <div className="split">
                    <h3>
                      {stopped ? "停餌" : byMeal ? "本餐餌料" : "本日餌料"}
                      {lines.length > 0 && " · " + lines.length + " 項"}
                    </h3>
                  </div>
                  {lines.map((row, i) => (
                    <motion.div
                      layout={reduce ? false : "position"}
                      key={row.localKey ?? row.code}
                      className="feed-summary"
                    >
                      <button className="feed-edit" type="button" onClick={() => setFocus(i)}>
                        <FeedMark item={option(row)} size={40} />
                        <strong>{row.code || "未指定餌料"}</strong>
                        <span>
                          {row.offered
                            ? row.offered + " " + row.unit
                            : row.planned
                              ? "原訂 " + row.planned + " " + row.unit
                              : stopped
                                ? "停餌"
                                : hasAmounts(row)
                                  ? "已記殘餌"
                                  : "待填用量"}
                        </span>
                        <ChevronRight size={15} />
                      </button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={"移除餌料 " + (i + 1)}
                        onClick={() => removed.remove(i, " " + row.code)}
                      >
                        <Trash2 size={16} />
                      </Button>
                    </motion.div>
                  ))}
                  <Button
                    className="feed-add"
                    variant="ghost"
                    size="sm"
                    disabled={lines.length >= 100}
                    onClick={() => {
                      pick(true);
                    }}
                  >
                    <Plus size={16} />
                    {stopped ? "保留原訂餌料" : "加入混料"}
                  </Button>
                </>
              )}
              {removed.restore}
            </div>
          </AutoHeight>
        </Annotate>
      </LayoutGroup>
    </div>
  );
}

function FeedObservations({
  row,
  edit,
  seen,
}: {
  row: Fields;
  edit: (changes: Fields) => void;
  seen: boolean;
}) {
  const status =
    row.residualSeen === "true" ? "有殘餌" : row.residualSeen === "false" ? "無殘餌" : "";
  const adjust = { unit: row.unit, increment: quantityStep(row.unit) };
  const note = [
    row.planned && "原訂 " + row.planned + " " + row.unit,
    row.residual && "回秤 " + row.residual + " " + row.unit,
    status,
  ]
    .filter(Boolean)
    .join(" · ");
  const controls = { fields: row, set: (k: string, v: string) => edit({ [k]: v }) };
  return (
    <Disclosure label={seen ? "原訂量與殘餌" : "原訂量"} summary={note} initial={!!note}>
      <div className="form-grid">
        <Input
          {...controls}
          name="planned"
          adjust={adjust}
          label={"原訂量 " + row.unit}
          type="decimal"
        />
        {seen && (
          <>
            <Input
              {...controls}
              name="residual"
              adjust={adjust}
              label={"殘餌回秤 " + row.unit}
              type="decimal"
            />
            <div className="residual-seen span">
              <span>
                <Waves size={16} aria-hidden />
                目視殘餌
              </span>
              <Segments
                name="目視殘餌"
                value={row.residualSeen ?? ""}
                choose={(v) => edit({ residualSeen: v })}
                items={[
                  { value: "", label: "未觀察" },
                  { value: "true", label: "有" },
                  { value: "false", label: "無" },
                ]}
              />
            </div>
          </>
        )}
      </div>
    </Disclosure>
  );
}
