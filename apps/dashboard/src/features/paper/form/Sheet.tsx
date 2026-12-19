import type { PaperForm, PaperRow } from "@/api/types";
import { sites } from "@/lib/farm";
import { formatTime } from "@/lib/time";
import { barcodeRect, markers, type Field, type Kind, type Rect } from "../schema";
import { divisions, grid, layout } from "./layout";

type Props = { form: PaperForm; barcode: string; demo?: boolean };

const titles: Record<Kind, string> = {
  water: "水質巡測紀錄",
  feed: "投餵紀錄",
  weigh: "個體秤重紀錄",
  checklist: "肥育巡檢紀錄",
};
const notes: Record<Kind, string> = {
  water: "小數點已印好。整數靠右填，小數由左填。請勿在數字格內寫單位或另加符號。",
  feed: "實投與停餌擇一。只有確認停餌才塗黑停餌格。跨夜投餵限安南場，另塗黑翌日格。",
  weigh: "請逐尾核對池號與眼標。每列只填這一尾的體重，單位為公克。眼標有疑義請註記。",
  checklist: "殘餌 M、K 分別塗黑有或無。舊單 V、X 意義未確認，請照抄至備註。死亡數僅為觀察紀錄。",
};

function line(
  y: number,
  x: number = grid.left,
  end: number = grid.right,
  width = 0.23,
  color = "#828282",
) {
  return <line x1={x} x2={end} y1={y} y2={y} stroke={color} strokeWidth={width} />;
}

// All lettering stays outside the scan rectangles. Only the outlines belong to
// the rectangles. Each preprinted decimal point sits in its own wider gap.
function Boxes({ field }: { field: Field }) {
  const cells = field.type === "number" ? field.cells : field.choices.map((c) => c.cell);
  const decimal = field.type === "number" && field.decimals > 0 ? cells.length - field.decimals : 0;
  const left = cells[decimal - 1];
  const right = cells[decimal];
  return (
    <g data-field={field.key}>
      {cells.map((cell, i) => (
        <rect key={i} {...cell} stroke="#b4b4b4" strokeWidth={0.18} fill="none" />
      ))}
      {decimal > 0 && (
        <circle
          cx={(left.x + left.width + right.x) / 2}
          cy={left.y + left.height - 0.55}
          r={0.44}
        />
      )}
    </g>
  );
}

function Header({ form, demo }: Omit<Props, "barcode">) {
  const code = Array.from(form.feedCode ?? "");
  return (
    <g>
      <text x={20} y={13.5} fontSize={3.2} fontWeight="650">
        草蝦場務　／　{sites[form.site]}
      </text>
      {demo && (
        <g>
          <rect
            x={125}
            y={9}
            width={28}
            height={6.4}
            rx={0.9}
            stroke="#333"
            strokeWidth={0.32}
            fill="none"
          />
          <text x={139} y={13.5} textAnchor="middle" fontSize={3.05} fontWeight="700">
            示範資料
          </text>
        </g>
      )}
      <text x={20} y={23.8} fontSize={6.8} fontWeight="700" letterSpacing={0.32}>
        {titles[form.kind]}
      </text>
      <text x={88} y={23.5} fontSize={3.2}>
        作業日
      </text>
      <text x={101} y={23.8} fontSize={4.8} fontWeight="650">
        {form.date}
      </text>
      <text x={153} y={23.5} fontSize={3.15} textAnchor="end">
        共 {form.rows.length} 列
      </text>
      <text x={20} y={29.6} fontSize={2.9} fill="#414141">
        紙單編號
      </text>
      <text x={36} y={29.6} fontSize={3.35} fontFamily="monospace" letterSpacing=".09">
        {form.id}
      </text>
      {form.at && (
        <text x={153} y={29.6} fontSize={2.85} fontWeight={600} textAnchor="end">
          沿用 {formatTime(form.at)}
        </text>
      )}
      {form.kind === "feed" ? (
        <g>
          <text x={20} y={36.1} fontSize={3.05} fontWeight={600}>
            料號
          </text>
          {code.length > 40 ? (
            <>
              <text x={36} y={33.85} fontSize={2.6}>
                {code.slice(0, 40).join("")}
              </text>
              <text x={36} y={38.1} fontSize={2.6}>
                {code.slice(40).join("")}
              </text>
            </>
          ) : (
            <text x={36} y={36.1} fontSize={2.9}>
              {form.feedCode}
            </text>
          )}
        </g>
      ) : (
        <text x={20} y={36.1} fontSize={2.9} fill="#414141">
          掃描右側條碼或輸入完整紙單編號，即可找回原單。
        </text>
      )}
      {line(40, 12, 198, 0.4, "#111")}
    </g>
  );
}

function Clock({ form, time }: { form: PaperForm; time: Field[] }) {
  return (
    <g>
      <text x={12} y={47.8} fontWeight={650} fontSize={3.55}>
        現場時間
      </text>
      {time.map((f) => (
        <Boxes key={f.key} field={f} />
      ))}
      <circle cx={60.5} cy={45} r={0.39} />
      <circle cx={60.5} cy={48} r={0.39} />
      <text x={81} y={47.6} fontSize={2.8} fill="#414141">
        24 小時制
      </text>
      {form.kind === "feed" ? (
        <>
          <text x={112} y={47.6} fontSize={3.15}>
            {form.site === "annan" ? "翌日投餵" : "翌日格留白"}
          </text>
          <text x={198} y={47.8} fontSize={3.55} fontWeight={650} textAnchor="end">
            {form.meal ? "第 " + form.meal + " 餐" : "每日總量"}　／　公克
          </text>
        </>
      ) : (
        <text x={198} y={47.6} fontSize={3.05} textAnchor="end">
          全單共用同一觀測時間
        </text>
      )}
    </g>
  );
}

function ColumnHead({ kind, fields }: { kind: Kind; fields: Field[] }) {
  const cols = divisions[kind];
  const middle = (i: number) => (cols[i] + cols[i + 1]) / 2;
  return (
    <g fontSize={3.35} textAnchor="middle" fontWeight={650}>
      <rect
        x={grid.left}
        y={grid.head}
        width={grid.right - grid.left}
        height={grid.firstRow - grid.head}
        className="column-strip"
        fill="#ededed"
      />
      {line(grid.head, 12, 198, 0.25, "#333")}
      {line(grid.firstRow, 12, 198, 0.32, "#333")}
      <text x={24} y={59.8}>
        池號
      </text>
      {kind === "weigh" && (
        <text x={middle(0)} y={59.8}>
          眼標編號
        </text>
      )}
      {fields.map((field) => {
        if (field.type === "mark" && field.choices.length > 1) {
          const [a, b] = field.choices;
          const center = (a.cell.x + b.cell.x + a.cell.width) / 2;
          return (
            <g key={field.key}>
              <text x={center} y={57.5} fontSize={3.05}>
                {field.label}
              </text>
              {field.choices.map((c) => (
                <text key={c.value} x={c.cell.x + c.cell.width / 2} y={62.2} fontSize={2.85}>
                  {c.label}
                </text>
              ))}
            </g>
          );
        }
        const boxes = field.type === "number" ? field.cells : field.choices.map((c) => c.cell);
        const end = boxes[boxes.length - 1];
        return (
          <text x={(boxes[0].x + end.x + end.width) / 2} y={59.8} key={field.key}>
            {field.label}
            {field.type === "number" && field.unit && <tspan fontSize={3.05}> {field.unit}</tspan>}
          </text>
        );
      })}
      {(kind === "feed" || kind === "weigh") && (
        <text x={middle(2)} y={59.8}>
          備註
        </text>
      )}
    </g>
  );
}

function Identifier({
  text,
  x,
  y,
  width,
  size,
}: {
  text: string;
  x: number;
  y: number;
  width: number;
  size: number;
}) {
  const chars = Array.from(text);
  const twoLines = chars.length * size > width && chars.length > 12;
  const split = Math.ceil(chars.length / 2);
  const lines = twoLines ? [chars.slice(0, split), chars.slice(split)] : [chars];
  return (
    <g textAnchor="middle" fontWeight={600}>
      {lines.map((part, i) => {
        const font = twoLines ? 2.55 : size;
        const expected = part.reduce((n, c) => n + (c.codePointAt(0)! < 128 ? 0.72 : 1) * font, 0);
        return (
          <text
            key={i}
            x={x}
            y={y + font * 0.35 + (twoLines ? (i - 0.5) * 4.1 : 0)}
            fontSize={font}
            textLength={expected > width ? width : undefined}
            lengthAdjust="spacingAndGlyphs"
          >
            {part.join("")}
          </text>
        );
      })}
    </g>
  );
}

function Row({
  row,
  index,
  bounds,
  fields,
  kind,
}: {
  row: PaperRow;
  index: number;
  bounds: Rect;
  fields: Field[];
  kind: Kind;
}) {
  const y = bounds.y + bounds.height / 2;
  return (
    <g data-row={index}>
      <text x={13} y={y + (row.entryId ? -0.9 : 1)} fill="#555" fontSize={2.55}>
        {String(index + 1).padStart(2, "0")}
      </text>
      <Identifier x={26.4} y={y} width={16.4} size={3.45} text={row.pond} />
      {row.entryId && (
        <text
          textAnchor="middle"
          x={15}
          y={y + 3.1}
          fontSize={2.35}
          textLength={5.6}
          lengthAdjust="spacingAndGlyphs"
        >
          已登記
        </text>
      )}
      {kind === "weigh" && <Identifier x={70} y={y} width={64} size={3.6} text={row.tag ?? ""} />}
      {fields.map((field) => (
        <Boxes key={field.key} field={field} />
      ))}
      {line(bounds.y + bounds.height)}
    </g>
  );
}

function Footer({ kind, end }: { kind: Kind; end: number }) {
  const lines = Math.max(1, Math.floor((257 - end) / 10));
  return (
    <g>
      <text x={12} y={end + 6.9} fontSize={3.2} fontWeight={600}>
        現場備註
      </text>
      <text x={30} y={end + 6.9} fontSize={2.85} fill="#555">
        請註明列號，文字需人工補登
      </text>
      {Array.from({ length: lines }, (_, i) => (
        <line
          key={i}
          x1={i === 0 ? 72 : 12}
          y1={end + 9.5 + i * 10}
          x2={198}
          y2={end + 9.5 + i * 10}
          stroke="#aaa"
          strokeDasharray="1.2 .85"
          strokeWidth={0.18}
        />
      ))}
      <g fontSize={3.25} fontWeight={600}>
        <text x={12} y={266.2}>
          填寫人簽名
        </text>
        {line(267, 32, 98, 0.22, "#555")}
        <text x={110} y={266.2}>
          核對人簽名
        </text>
        {line(267, 130, 198, 0.22, "#555")}
      </g>
      <text x={12} y={273.6} fontSize={3} fontWeight={650}>
        填寫須知
      </text>
      <g fontSize={2.9} fill="#333">
        <text x={29} y={273.6}>
          黑筆每格一碼，不碰框線。零值寫 0，未確認留白。超出格數請在備註寫完整數字，改由人工核對。
        </text>
        <text x={29} y={278.3}>
          {notes[kind]}
        </text>
      </g>
    </g>
  );
}

export function Sheet({ form, barcode, demo = false }: Props) {
  const { kind, rows } = form;
  const template = layout(kind);
  const end = grid.firstRow + grid.rowHeight * rows.length;
  return (
    <svg
      className="paper-sheet"
      xmlns="http://www.w3.org/2000/svg"
      width="210mm"
      height="297mm"
      viewBox="0 0 210 297"
      role="img"
      aria-label={sites[form.site] + " " + form.date + " " + titles[kind]}
      fontFamily='"Noto Sans CJK TC", "PingFang TC", "Microsoft JhengHei", sans-serif'
      fill="#111"
    >
      <g className="sheet-layout">
        <rect className="page-stock" width="210" height="297" fill="white" />
        {markers.map((m) => (
          <rect
            className="registration-mark"
            key={m.x + "/" + m.y}
            x={m.x - 3}
            y={m.y - 3}
            width={6}
            height={6}
            fill="black"
          />
        ))}
        <Header form={form} demo={demo} />
        <Clock form={form} time={template.time} />
        <ColumnHead kind={kind} fields={template.rows[0].fields} />
        {divisions[kind].slice(0, -1).map((x) => (
          <line key={x} x1={x} y1={grid.head} x2={x} y2={end} stroke="#aaa" strokeWidth={0.2} />
        ))}
        {rows.map((row, index) => (
          <Row key={index} row={row} index={index} kind={kind} {...template.rows[index]} />
        ))}
        {line(end, 12, 198, 0.35, "#222")}
        <Footer kind={kind} end={end} />
      </g>
      {/* Keep a dark-on-white symbol and quiet zone even in the night preview. */}
      <rect {...barcodeRect} fill="white" stroke="white" strokeWidth={3} />
      <image href={barcode} {...barcodeRect} preserveAspectRatio="xMidYMid meet" />
    </svg>
  );
}
