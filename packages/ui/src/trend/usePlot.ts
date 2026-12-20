import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DOMAttributes,
  type InputHTMLAttributes,
  type PointerEvent,
} from "react";
import { nearest, type TrendData } from "./data";
import { scale } from "./scale";

export interface PlotOptions {
  data: TrendData;
  readout: boolean;
  onOpen?: () => void;
  height: number;
  decimals: number;
}

function usePlotSize({ data, height, decimals, readout }: PlotOptions) {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(480);
  useEffect(() => {
    const plot = host.current;
    if (!plot) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(plot);
    return () => observer.disconnect();
  }, []);
  const axes = useMemo(
    () => scale(data, width, height, decimals, readout),
    [data, width, height, decimals, readout],
  );

  return { host, axes };
}

export function usePlot(options: PlotOptions) {
  const { data, readout, onOpen } = options;
  const { host, axes } = usePlotSize(options);
  const [cursor, setCursor] = useState<number | null>(null);
  const frames = data.frames;
  const scrubbing = cursor !== null;
  // Keep the chosen reading visible after lifting a finger. The first action
  // outside this plot returns to the latest measurement, even on iOS, where
  // tapping a button need not move the DOM focus.
  useEffect(() => {
    if (!scrubbing) return;
    function dismiss(event: Event) {
      if (event.target instanceof Node && !host.current?.contains(event.target)) setCursor(null);
    }
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss, true);
    };
  }, [host, scrubbing]);
  const latest = useMemo(
    () =>
      readout
        ? frames.findLastIndex((item) => item.readings[0]?.some((point) => point.value !== null))
        : frames.length - 1,
    [frames, readout],
  );
  const index = cursor === null ? latest : nearest(frames, cursor);

  // A native range models keyboard steps by record index. Pointing at the plot
  // uses elapsed time, so a long sampling gap cannot shift the chosen record.
  function locate(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const position = ((event.clientX - bounds.left) * axes.width) / bounds.width;
    setCursor(frames[axes.frameAt(position)].time);
  }
  const pointer = {
    onPointerDown(event) {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      locate(event);
    },
    onPointerMove(event) {
      if (event.pointerType === "mouse" || event.buttons) locate(event);
    },
    onPointerLeave(event) {
      if (event.pointerType === "mouse") setCursor(null);
    },
    onPointerCancel: () => setCursor(null),
  } satisfies DOMAttributes<HTMLDivElement>;

  const slider = {
    min: 1,
    max: frames.length,
    step: 1,
    value: index + 1,
    onChange: (event) => setCursor(frames[event.currentTarget.valueAsNumber - 1].time),
    onFocus: () => setCursor((current) => current ?? frames[latest].time),
    onBlur: () => setCursor(null),
    onKeyDown(event) {
      if (event.key === "Escape") {
        event.stopPropagation();
        setCursor(null);
      }
      if (event.key === "Enter") onOpen?.();
    },
  } satisfies InputHTMLAttributes<HTMLInputElement>;

  return { host, axes, index, scrubbing, pointer, slider };
}
