type Rect = { left: number; right: number; top: number; bottom: number };
export function extent(rects: Rect[]) {
  return {
    left: Math.min(...rects.map((r) => r.left)),
    right: Math.max(...rects.map((r) => r.right)),
    top: Math.min(...rects.map((r) => r.top)),
    bottom: Math.max(...rects.map((r) => r.bottom)),
  };
}

// Find room for the selected code above or below the pond without covering
// neighbouring targets. This also works after screen rotation and zoom.
export function labelOffset(
  x: number,
  y: number,
  width: number,
  height: number,
  occupied: Rect[],
  bounds: Rect,
) {
  const topLimit = bounds.top + height + 4;
  const bottomLimit = bounds.bottom - height - 4;
  let best = Number.POSITIVE_INFINITY;
  let result = 0;
  for (const direction of [-1, 1]) {
    for (let space = 16; space <= Math.max(y - topLimit, bottomLimit - y); space += 4) {
      const anchor = y + direction * space;
      if ((anchor < topLimit && direction === -1) || (anchor > bottomLimit && direction === 1))
        break;
      const top = direction > 0 ? anchor : anchor - height;
      const overlap = occupied.reduce((n, r) => {
        const dx = Math.min(x + width / 2, r.right) - Math.max(x - width / 2, r.left);
        const dy = Math.min(top + height, r.bottom) - Math.max(top, r.top);
        return n + (dx > 0 && dy > 0 ? dx * dy : 0);
      }, 0);
      const cost = overlap * 5 + space + (direction > 0 ? 14 : 0);
      if (cost < best) {
        best = cost;
        result = direction * space;
      }
      if (overlap === 0 || space >= best) break;
    }
  }
  return result || -16;
}
