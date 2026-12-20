export function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

// Shorten a long menu at an end of the list so the first or last item can
// stay over the trigger. Keep a few choices visible even in a tight corner.
export function menuHeight(
  center: number,
  top: number,
  bottom: number,
  height: number,
  header: number,
  row: number,
  content: number,
) {
  const above = center - top + (content - row);
  const below = bottom - center + header + row;
  return Math.min(height, Math.max(header + 3.5 * 44 + 12, Math.floor(Math.min(above, below))));
}

// The list can slide and scroll. Spend scroll room before letting the
// selected value leave its original line, even with a search field above it.
export function alignRow({
  center,
  edge,
  limit,
  height,
  header,
  row,
  rowHeight,
  visible,
  scrollRoom,
}: {
  center: number;
  edge: number;
  limit: number;
  height: number;
  header: number;
  row: number;
  rowHeight: number;
  visible: number;
  scrollRoom: number;
}) {
  const middle = clamp(row - visible / 2, 0, scrollRoom);
  const top = clamp(center - header - row + middle, edge, limit - height);
  const scroll = clamp(
    top + header + row - center,
    Math.max(0, row + rowHeight / 2 - visible),
    Math.min(scrollRoom, row - rowHeight / 2),
  );
  return { top, scroll };
}
