// Tie movement to the actual height of the expanding section. A delayed
// layout frame must not leave a new row underneath the fixed sheet footer.
export function revealSection(
  element: Element | null | undefined,
  { above = 16, below = 58, preview = Infinity } = {},
) {
  const pane = element?.closest<HTMLElement>(".dialog-body");
  const layer = element?.closest<HTMLElement>("[data-expander]");
  const inner = layer?.firstElementChild;
  if (!element || !pane || !layer || !inner) return;
  const frame = element.getBoundingClientRect();
  const from = pane.scrollTop;
  const top = frame.top - pane.getBoundingClientRect().top;
  const bottom = top + Math.min(frame.height, preview) + below;
  if (top <= above || bottom <= pane.clientHeight) return;
  const start = layer.offsetHeight;
  const end = inner.getBoundingClientRect().height;
  // A disclosure can also be inside an animated list, so wait for its
  // parent to expose enough content before detaching the observer.
  const parent = layer.parentElement?.closest<HTMLElement>("[data-expander]");
  const events = new AbortController();
  const observer = new ResizeObserver(() => {
    const part =
      end <= start ? 1 : Math.min(1, Math.max(0, (layer.offsetHeight - start) / (end - start)));
    const delta = Math.max(0, Math.min(top - above, bottom - pane.clientHeight));
    const goal = from + part * delta;
    pane.scrollTop = goal;
    if (part >= 0.99 && (!parent || pane.scrollTop >= goal - 1)) cancel();
  });
  function cancel() {
    observer.disconnect();
    events.abort();
  }
  observer.observe(layer);
  if (parent) observer.observe(parent);
  for (const event of ["pointerdown", "wheel", "keydown", "touchstart"]) {
    pane.addEventListener(event, cancel, { passive: true, signal: events.signal });
  }
  return cancel;
}
