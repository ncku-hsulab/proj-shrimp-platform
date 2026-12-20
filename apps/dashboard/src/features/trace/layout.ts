import type { Flow, FlowLink, FlowNode } from "./flow";

export type PlacedNode = FlowNode & { x: number; y: number };
export const nodeHeight = 84;
export type Connection = FlowLink & { path: string; reverse: boolean; x: number; y: number };

export function placeFlow(flow: Flow, width: number) {
  const columns: FlowNode[][] = [];
  for (const node of flow.nodes) (columns[node.column] ??= []).push(node);
  const n = Math.max(1, columns.length);
  const maxRows = columns.reduce((size, col) => Math.max(size, col.length), 1);
  // A return or a skipped column needs extra room for the bypass wires.
  const columnById = new Map(flow.nodes.map((node) => [node.id, node.column]));
  const routed = flow.links.some(
    ({ from, to }) => columnById.get(to) !== (columnById.get(from) ?? -1) + 1,
  );
  // On a narrow phone fit a complete pair, including their connecting arrow.
  const tight = width < 340 && !routed;
  const gutter = routed ? 24 : tight ? 6 : 16;
  const minGap = tight ? 24 : width >= 450 && width < 540 ? 36 : 48;
  const room = Math.max(width, n * (tight ? 124 : 130) + (n - 1) * minGap + 2 * gutter);
  const nodeWidth = Math.min(162, Math.floor((room - 2 * gutter - (n - 1) * minGap) / n));
  const gap = Math.min(106, Math.floor((room - 2 * gutter - nodeWidth * n) / Math.max(1, n - 1)));
  const left = (room - (nodeWidth * n + gap * (n - 1))) / 2;
  const spacing = nodeHeight + 24;
  const margin = routed ? 60 : 20;
  const height = (maxRows - 1) * spacing + nodeHeight + margin * 2;
  const nodes: PlacedNode[] = [];
  const points = new Map<string, PlacedNode>();
  const parents = new Map<string, string[]>();
  for (const { from, to } of flow.links) {
    const incoming = parents.get(to) ?? [];
    incoming.push(from);
    parents.set(to, incoming);
  }
  columns.forEach((column, index) => {
    const sources = column
      .flatMap((node) => parents.get(node.id) ?? [])
      .flatMap((id) => {
        const p = points.get(id);
        return p ? [p.y + nodeHeight / 2] : [];
      });
    // Nudge branch tips towards their shared origin without overlapping
    // siblings or the upper tracks used to draw re-entry and self-loops.
    const roomBelow = (height - (column.length - 1) * spacing - nodeHeight) / 2 - 20;
    const offset = sources.length
      ? Math.min(
          roomBelow,
          Math.max(0, sources.reduce((sum, v) => sum + v, 0) / sources.length - height / 2),
        )
      : 0;
    column.forEach((node, row) => {
      const p = {
        ...node,
        x: left + index * (nodeWidth + gap),
        y: height / 2 + offset + (row - (column.length - 1) / 2) * spacing - nodeHeight / 2,
      };
      nodes.push(p);
      points.set(p.id, p);
    });
  });
  const paths: Connection[] = [];
  let track = 0;
  for (const edge of flow.links) {
    const a = points.get(edge.from);
    const b = points.get(edge.to);
    if (!a || !b) continue;
    const sx = a.x + nodeWidth,
      sy = a.y + nodeHeight / 2;
    const x = b.x,
      y = b.y + nodeHeight / 2;
    const reverse = b.column <= a.column;
    let path;
    if (b.column === a.column + 1) {
      const bend = (x - sx) * 0.52;
      path = ["M", sx, sy, "C", sx + bend, sy, x - bend, y, x, y].join(" ");
    } else {
      // Re-entry into an earlier cycle uses the upper lane. Same-pond
      // separation can also form a genuine loop without another holding.
      const top = 14 + (track++ % 4) * 8;
      const r = sx + 16,
        l = x - 16;
      const direction = reverse ? -1 : 1;
      path = [
        "M",
        sx,
        sy,
        "Q",
        r,
        sy,
        r,
        sy - 16,
        "V",
        top + 10,
        "Q",
        r,
        top,
        r + direction * 10,
        top,
        "H",
        l - direction * 10,
        "Q",
        l,
        top,
        l,
        top + 10,
        "V",
        y - 16,
        "Q",
        l,
        y,
        x,
        y,
      ].join(" ");
    }
    paths.push({ ...edge, path, reverse, x, y });
  }
  return { width: room, height, nodeWidth, gutter, nodes, paths };
}
