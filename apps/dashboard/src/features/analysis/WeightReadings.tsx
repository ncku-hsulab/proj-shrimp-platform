import { mass, massInGrams } from "@/lib/mass";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ShrimpMark } from "./ShrimpMark";
import type { weightSeries } from "./familyWeights";

type Lines = ReturnType<typeof weightSeries>;
export function readingDescription(series: Lines) {
  return series
    .map((line) => {
      const last = line.points.at(-1)!;
      return [
        line.name,
        last.date,
        "均重",
        mass(last.value) + "／尾",
        last.coverage,
        last.method,
      ].join(" ");
    })
    .join("。");
}

// Keep the preview outside both scroll containers; scrolling dismisses it.
export function WeightReadings({ series }: { series: Lines }) {
  const anchor = useRef<HTMLSpanElement>(null);

  const [position, place] = useState<{ left: number; top: number; above: boolean }>();
  useEffect(() => {
    const row = anchor.current?.closest("button");
    if (!row) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number;
    function hide() {
      window.clearTimeout(timer);
      place(undefined);
    }
    function show() {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const rect = anchor.current?.getBoundingClientRect();
        if (!rect) return;
        if (rect.bottom < 0 || rect.top > window.innerHeight) return;
        const above = rect.bottom + 185 > window.innerHeight;
        place({
          left: Math.max(8, Math.min(rect.left, innerWidth - 298)),
          top: above ? rect.top - 10 : rect.bottom + 10,
          above,
        });
      }, 280);
    }
    function focus() {
      if (row?.matches(":focus-visible")) show();
    }
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") hide();
    }
    function hover(e: PointerEvent) {
      if (e.pointerType !== "touch") show();
    }
    row.addEventListener("focus", focus, { signal });
    row.addEventListener("blur", hide, { signal });
    row.addEventListener("pointerenter", hover, { signal });
    row.addEventListener("pointerleave", hide, { signal });
    row.addEventListener("pointerdown", hide, { signal });
    row.addEventListener("keydown", key, { signal });
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);
  useEffect(() => {
    if (!position) return;
    const controller = new AbortController();
    const hide = () => place(undefined);
    window.addEventListener("scroll", hide, { capture: true, signal: controller.signal });
    window.addEventListener("resize", hide, { signal: controller.signal });
    return () => controller.abort();
  }, [position]);
  return (
    <span ref={anchor} className="growth-readings">
      {series.map((line) => (
        <span key={line.sex}>
          <ShrimpMark line={line} />
          {line.sex === "mixed" ? "未分" : line.sex === "male" ? "公" : "母"}{" "}
          <strong>{massInGrams(line.points.at(-1)!.value)}</strong>
        </span>
      ))}
      {position &&
        createPortal(
          <div
            role="tooltip"
            className="weight-tooltip"
            style={{
              left: position.left,
              top: position.top,
              transform: position.above ? "translateY(-100%)" : undefined,
            }}
          >
            <b>最近秤重 · 每尾平均</b>
            {series.map((line) => {
              const p = line.points.at(-1)!;
              return (
                <div key={line.sex}>
                  <ShrimpMark line={line} />
                  <span>{line.name}</span>
                  <b>{mass(p.value)}／尾</b>
                  <small>
                    {p.date} · {p.coverage} · {p.method}
                  </small>
                </div>
              );
            })}
          </div>,
          document.body,
        )}
    </span>
  );
}
