import { alignRow, clamp, menuHeight } from "./position";

export type LayerKind = "menu" | "calendar";

export function position(layer: HTMLElement, anchor: HTMLElement, kind: LayerKind) {
  const view = window.visualViewport;
  const frame = anchor.getBoundingClientRect();
  const pad = getComputedStyle(layer);
  const top =
    (view?.offsetTop ?? 0) + Math.max(10, parseFloat(pad.getPropertyValue("--inset-top")) || 0);
  const bottom =
    (view?.offsetTop ?? 0) +
    (view?.height ?? innerHeight) -
    Math.max(10, parseFloat(pad.getPropertyValue("--inset-bottom")) || 0);
  const left =
    (view?.offsetLeft ?? 0) + Math.max(10, parseFloat(pad.getPropertyValue("--inset-left")) || 0);
  const right =
    (view?.offsetLeft ?? 0) +
    (view?.width ?? document.documentElement.clientWidth) -
    Math.max(10, parseFloat(pad.getPropertyValue("--inset-right")) || 0);
  const calendar = kind === "calendar";
  if (kind === "menu") matchTrigger(layer, anchor, frame.height);
  const preferredWidth = parseFloat(pad.getPropertyValue("--picker-width"));
  const menuWidth = preferredWidth || clamp(frame.width + 12, 226, 520);
  const width = Math.min(right - left, calendar ? 346 : menuWidth);
  layer.style.width = width + "px";
  const limit = Math.max(0, Math.floor(Math.min(bottom - top, calendar ? 510 : 442)));
  layer.style.maxHeight = limit + "px";
  const edge = anchor.closest<HTMLElement>("[data-menu-edge]");
  const side = edge?.dataset.menuEdge;
  const x = clamp(
    side === "right" && edge
      ? edge.getBoundingClientRect().right + 10
      : calendar && right - left < 480
        ? (left + right - width) / 2
        : frame.left - 6,
    left,
    right - width,
  );
  let h = layer.offsetHeight;
  const center = frame.top + frame.height / 2;
  let y = clamp(center - h / 2, top, bottom - h);
  const list = layer.querySelector<HTMLElement>("[role=listbox]");
  const current =
    list?.querySelector<HTMLElement>("[data-current]") ??
    list?.querySelector<HTMLElement>("[aria-selected=true]") ??
    list?.querySelector<HTMLElement>("[role=option]");
  if (side === "right") y = frame.top - 8;
  else if (side === "bottom") y = frame.bottom + 8;
  else if (calendar) {
    if (frame.bottom + 8 + h <= bottom) y = frame.bottom + 8;
    else if (frame.top - 8 - h >= top) y = frame.top - 8 - h;
    else y = clamp((bottom + top - h) / 2, top, bottom - h);
  } else if (list && current) {
    const row = current.offsetTop + current.offsetHeight / 2;
    const fitted = menuHeight(center, top, bottom, h, list.offsetTop, row, list.scrollHeight);
    if (fitted < h) {
      layer.style.maxHeight = fitted + "px";
      h = layer.offsetHeight;
    }
    const result = alignRow({
      center,
      edge: top,
      limit: bottom,
      height: h,
      header: list.offsetTop,
      row,
      rowHeight: current.offsetHeight,
      visible: list.clientHeight,
      scrollRoom: list.scrollHeight - list.clientHeight,
    });
    y = result.top;
    list.scrollTop = result.scroll;
  }
  // A keyboard can move the dialog and the visual viewport on separate
  // frames. Neither side of an off-screen anchor can be treated as safe.
  y = clamp(y, top, bottom - h);
  if (list) {
    // A type-to-open query may initially have zero matches. Keep the search
    // box stationary when clearing it and let the list below it scroll.
    if (layer.querySelector<HTMLInputElement>(".picker-search input")?.value) {
      const room = Math.min(limit, list.offsetTop + 3 * 44 + 12);
      y = clamp(y, top, bottom - room);
    }
    const available = Math.floor(bottom - y);
    if (available < parseFloat(layer.style.maxHeight)) layer.style.maxHeight = available + "px";
  }
  layer.style.left = x + "px";
  layer.style.top = y + "px";
  setOrigin(layer, frame, x, y);
  layer.dataset.placed = "";
}

// A compact trigger opens a compact list. Touch screens keep a full-size
// target whatever the trigger looks like.
function matchTrigger(layer: HTMLElement, anchor: HTMLElement, height: number) {
  const label = anchor.querySelector("span:not(.sr-only)") ?? anchor;
  const touch = window.matchMedia("(pointer: coarse)").matches;
  const row = touch ? 44 : clamp(Math.round(height), 32, 44);
  const text = clamp(parseFloat(getComputedStyle(label).fontSize) || 15, touch ? 15 : 13, 16);
  layer.style.setProperty("--picker-row", row + "px");
  layer.style.setProperty("--picker-text", text + "px");
}

// Filtering changes the height and the active row without moving the search
// field. Measure the actual visible selection again on the way back.
export function setOrigin(layer: HTMLElement, frame: DOMRect, x: number, y: number) {
  const width = layer.offsetWidth;
  const h = layer.offsetHeight;
  const center = frame.top + frame.height / 2 - y;
  const list = layer.querySelector<HTMLElement>("[role=listbox]");
  const row = list?.querySelector<HTMLElement>("[aria-selected=true]");
  const margin = Math.min(h, frame.height) / 2;
  const fallback = clamp(center, margin, h - margin);
  const chosen = list && row ? row.offsetTop + row.offsetHeight / 2 - list.scrollTop : null;
  const origin =
    list && chosen !== null && chosen > 0 && chosen <= list.clientHeight
      ? list.offsetTop + chosen
      : fallback;
  const left = clamp(frame.left - x, 0, width - 30);
  const right = clamp(x + width - frame.right, 0, width - 30 - left);
  const top = Math.max(0, origin - margin);
  const bottom = Math.max(0, h - origin - margin);
  layer.style.setProperty(
    "--picker-start",
    "inset(" +
      [top, right, bottom, left].map((v) => v + "px").join(" ") +
      " round var(--picker-radius,13px))",
  );
  layer.style.setProperty("--picker-offset", center - origin + "px");
  layer.style.setProperty(
    "--picker-origin",
    clamp(frame.left + frame.width / 2 - x, 0, width) + "px " + clamp(origin, 0, h) + "px",
  );
}
