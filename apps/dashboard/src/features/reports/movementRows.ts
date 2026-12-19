import type { Allocation, Event, Harvest } from "@/api/types";
import { bases, kinds, reasons, sexNames, sites } from "@/lib/farm";
import type { Cell } from "@/lib/download";
import type { Report } from "./snapshot";

const purposes = { food: "食用", breeding: "種蝦", export: "出口", other: "其他" } satisfies Record<
  Harvest["purpose"],
  string
>;
type Destination = Pick<Allocation, "count" | "pond" | "sex">;

function describe(site: Report["site"], destinations?: Destination[]) {
  return destinations
    ?.map((d) => {
      const sex = d.sex ? " " + sexNames[d.sex] : "";
      return sites[site] + " " + d.pond + sex + " " + d.count + " 尾";
    })
    .join("、");
}

// Keep the original transaction total in its own column. Several target pools
// can refer to the very same source ID. Only the allocated quantity belongs to
// this pond, even when the first allocation points to a different cycle.
export function movementRows(report: Report): Cell[][] {
  const shipments = new Map(report.shipments.map((s) => [s.id, s]));
  const eventRow = (e: Event): Cell[][] => {
    const { move, receive, stock, harvest, brood } = e.data;
    const split = brood?.action === "distribute" ? brood : undefined;
    if (!move && !receive && !stock && !harvest && !split) return [];
    const dispatch = shipments.get(receive?.shipmentId ?? e.id);
    const source = e.pond === report.pond && e.site === report.site;
    const allocations: Destination[] =
      receive?.destinations ?? move?.destinations ?? split?.allocations ?? [];
    const allocatedHere = allocations.reduce(
      (total, d) => (d.pond === report.pond ? total + d.count : total),
      0,
    );
    const incoming = stock?.count ?? allocatedHere;
    const outgoing = source ? (move?.count ?? harvest?.count ?? 0) : 0;
    const total = receive?.received ?? move?.count ?? stock?.count ?? harvest?.count ?? split?.n5;
    const operation = move ? reasons[move.reason] : split ? "分苗" : kinds[e.kind];
    const basis = receive?.basis ?? move?.basis ?? stock?.basis;
    const destination =
      move?.reason === "send" && dispatch
        ? describe(dispatch.target, dispatch.receipt?.destinations) || sites[dispatch.target]
        : harvest?.destination || describe(report.site, allocations);
    return [
      [
        e.at,
        e.id,
        operation,
        e.batchId ?? dispatch?.batchId,
        report.pond,
        incoming,
        outgoing,
        incoming - outgoing,
        total,
        basis ? bases[basis] : undefined,
        dispatch ? sites[dispatch.source] : receive ? undefined : sites[e.site],
        dispatch?.pond ?? (receive ? undefined : e.pond),
        destination,
        dispatch?.id ?? receive?.shipmentId,
        dispatch?.sent,
        dispatch?.received ?? receive?.received,
        dispatch?.arrivedAt,
        dispatch?.sentStage ?? move?.stage,
        receive?.receivedStage ?? dispatch?.receipt?.receivedStage,
        receive?.explanation ?? dispatch?.explanation,
        harvest ? purposes[harvest.purpose] : undefined,
        harvest?.boxes,
        harvest?.weightKg,
        harvest?.meanWeightG ?? move?.meanWeightG,
        move?.bagWeightG,
        e.note,
        dispatch?.at,
        dispatch?.received != null ? dispatch.received - dispatch.sent : undefined,
        dispatch?.note,
      ],
    ];
  };
  return [
    [
      "發生時間",
      "作業編號",
      "作業",
      "批次編號",
      "報表池號",
      "本池入帳尾數",
      "本池扣帳尾數",
      "本池淨異動尾數",
      "原單總尾數（跨池勿加總）",
      "計數依據",
      "原始場別",
      "原始池號",
      "去向與分配",
      "交接單編號",
      "全單送出尾數",
      "全單實收尾數",
      "實收時間",
      "移出階段",
      "到池階段",
      "差額說明",
      "收成用途",
      "盒數",
      "實秤總重 kg",
      "均重 g/尾",
      "蝦袋淨重 g",
      "備註",
      "跨場送出時間",
      "交接差額（實收減送出）",
      "送方備註",
    ],
    ...report.events.flatMap(eventRow),
  ];
}
