import { QRCodeSVG } from "qrcode.react";
import type { Board, Pond, Trace } from "@/api/types";
import { balance, fmt, getBatch, sexNames, sites, statusNames } from "@/lib/farm";
import { localInput } from "@/lib/time";
import { firstArrival } from "./firstArrival";

type Cell = [string, string | undefined, string?];
function fit(value: string, width: number, size: number) {
  const units = Array.from(value).reduce((w, c) => w + (/[ -~]/.test(c) ? 0.68 : 1), 0);
  return {
    fontSize: size,
    ...(units * size > width
      ? { textLength: width, lengthAdjust: "spacingAndGlyphs" as const }
      : {}),
  };
}
function Row({ y, fields }: { y: number; fields: Cell[] }) {
  const width = 768 / fields.length;
  return (
    <g transform={"translate(36 " + y + ")"}>
      <path d="M0 0H768" stroke="#96999d" />
      {fields.map(([label, value, note], i) => (
        <g key={label} transform={"translate(" + i * width + " 0)"}>
          <text y="33" fontSize="19" fill="#45484b">
            {label}
          </text>
          <text y="72" fontWeight="600" {...fit(value || "—", width - 14, 27)}>
            {value || "—"}
          </text>
          {note && (
            <text y="101" {...fit(note, width - 12, 18)} fill="#45484b">
              {note}
            </text>
          )}
        </g>
      ))}
    </g>
  );
}
export function pondLots(p: Pond) {
  return Array.from(new Set(p.holdings.filter((h) => h.count > 0).map((h) => h.batchId)));
}
export function PondPlacard({
  pond: p,
  board,
  demo,
  href,
  trace,
}: {
  pond: Pond;
  board: Board;
  demo: boolean;
  href: string;
  trace?: Trace;
}) {
  const lots = pondLots(p),
    multi = lots.length > 1;
  const batch = lots.length === 1 ? getBatch(board, lots[0]) : undefined;
  const family = multi
    ? lots.length + " 批混養"
    : [batch?.family, batch?.generation].filter(Boolean).join(" · ") || "—";
  const brood = /催熟|產卵|肥育|檢疫/.test(p.zone);
  const nursery = p.zone === "預苗區";
  const sample = p.sample;
  const weight =
    sample?.sampleCount && sample.totalWeightG !== undefined
      ? fmt(sample.totalWeightG / sample.sampleCount, 3) + " g／尾"
      : undefined;
  const sampled = p.sampleAt?.slice(0, 10);
  const arrival = firstArrival(trace, p.cycleId);
  const readings: Cell[] = [
    lots.length === 1
      ? ["首次入池", arrival ? fmt(arrival.count) + " 尾" : undefined, arrival?.day]
      : ["開池日", p.openedAt?.slice(0, 10)],
    ["帳列尾數", fmt(balance(p)) + " 尾"],
    brood
      ? ["眼標個體", fmt(p.tagged) + " 尾"]
      : [
          "抽樣推估尾數",
          sample?.estimatedCount !== undefined ? fmt(sample.estimatedCount) + " 尾" : undefined,
          sample?.estimatedCount !== undefined ? sampled : undefined,
        ],
    [
      "抽樣均重",
      weight,
      weight ? [sampled, sample?.sex && sexNames[sample.sex]].filter(Boolean).join(" ") : undefined,
    ],
  ];
  const lineage: Cell[] = multi
    ? lots.slice(0, 3).map((id, i) => {
        const lot = getBatch(board, id);
        return [
          "批次 " + (i + 1),
          lot?.name,
          [lot?.family, lot?.generation].filter(Boolean).join(" · "),
        ];
      })
    : [
        ["母蝦眼標", batch?.mother],
        ["父系", batch?.father],
        ["交配方式", batch?.method],
      ];
  const water: Cell = [
    "最近水溫",
    p.water?.temperature !== undefined ? fmt(p.water.temperature) + " °C" : undefined,
    p.waterAt?.slice(0, 10),
  ];
  const details: Cell[] = multi
    ? [
        [
          "在池批次",
          lots.length + " 批",
          lots.length > 3 ? "另有 " + (lots.length - 3) + " 批未列出" : undefined,
        ],
        water,
        ["今日投餵", p.todayFeeds ? fmt(p.todayGrams) + " g" : undefined],
      ]
    : [
        ["基因代碼", batch?.genes],
        brood || nursery ? ["產卵日", batch?.spawnDate] : ["起始階段", batch?.stage],
        nursery ? ["批次 N5", fmt(batch?.n5)] : water,
      ];
  return (
    <g aria-label={p.code + " 池位牆板"} fontFamily="Arial, sans-serif" fill="#191c20">
      <text x="36" y="53" fontSize="18" fontWeight="600">
        國立成功大學　前瞻蝦類養殖國際研發中心　{sites[p.site]}
      </text>
      <text x="804" y="53" textAnchor="end" fontSize="17">
        {demo ? "示範資料　" : ""}
        {localInput(new Date(board.now)).replace("T", " ")}
      </text>
      <path d="M36 68H804 M36 558H804" stroke="#1d2226" strokeWidth="2" />
      <rect x="36" y="85" width="247" height="108" fill="#20282f" />
      <text
        x="159.5"
        y="159"
        textAnchor="middle"
        fill="white"
        fontWeight="700"
        {...fit(p.code, 219, 58)}
      >
        {p.code}
      </text>
      <text x="310" y="105" fontSize="19">
        {p.zone}　{statusNames[p.status]}
      </text>
      <text x="309" y="153" fontWeight="700" {...fit(family, 342, 38)}>
        {family}
      </text>
      <text x="310" y="190" {...fit(batch?.name || "", 342, 22)}>
        {batch?.name}
      </text>
      <g transform="translate(669 71)">
        <QRCodeSVG value={href} size={136} level="M" marginSize={4} />
      </g>
      <Row y={210} fields={readings} />
      <Row y={329} fields={lineage} />
      <Row y={445} fields={details} />
    </g>
  );
}
