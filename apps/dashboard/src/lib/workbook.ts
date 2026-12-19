import type { Cell } from "./download";

type Sheet = { name: string; rows: Cell[][] };
const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml";
const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const pkg = "http://schemas.openxmlformats.org/package/2006";
const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

const styles = `<styleSheet xmlns="${main}">
  <fonts count="2">
    <font><sz val="11"/><name val="Microsoft JhengHei"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Microsoft JhengHei"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF921F3B"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="3">
    <xf xfId="0" numFmtId="0" fontId="0" fillId="0" borderId="0"/>
    <xf xfId="0" numFmtId="0" fontId="1" fillId="2" borderId="0" applyFont="1" applyFill="1" applyAlignment="1">
      <alignment vertical="center" wrapText="1"/>
    </xf>
    <xf xfId="0" numFmtId="0" fontId="0" fillId="0" borderId="0" applyAlignment="1">
      <alignment vertical="center" wrapText="1"/>
    </xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function xml(value: string) {
  // Protect literal Excel escape sequences before escaping XML markup.
  return value
    .replace(/_(?=x[0-9a-f]{4}_)/gi, "_x005F_")
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "\uFFFD")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function sheetTitle(name: string, used: Set<string>) {
  const base =
    name
      .replace(/[\\/?*:[\]\p{Cc}]/gu, "-")
      .trim()
      .replace(/^'+|'+$/g, "")
      .trim() || "工作表";
  for (let i = 1; ; i++) {
    const suffix = i === 1 ? "" : ` (${i})`;
    const title = base.slice(0, 31 - suffix.length).replace(/[\p{Cs}\s']+$/u, "") + suffix;
    const key = title.toLowerCase();
    if (!used.has(key)) {
      used.add(key);
      return title;
    }
  }
}

function column(index: number) {
  let result = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26))
    result = String.fromCharCode(65 + ((n - 1) % 26)) + result;
  return result;
}

function lineWidths(value: Cell) {
  return String(value ?? "")
    .split(/\r\n?|\n/)
    .map((line) => {
      let size = 0;
      for (const char of line) {
        if (/\p{Mark}/u.test(char)) continue;
        size +=
          char === "\t"
            ? 4
            : /[\p{Script=Han}\p{Extended_Pictographic}\u3000-\u30ff\uff01-\uff60]/u.test(char)
              ? 2
              : 1;
      }
      return size;
    });
}

function cell(value: Cell, ref: string, style: number) {
  const start = `<c r="${ref}" s="${style}"`;
  if (value == null) return start + "/>";
  if (typeof value === "boolean") return `${start} t="b"><v>${Number(value)}</v></c>`;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`${ref} 的數字無法匯出`);
    return `${start} t="n"><v>${value}</v></c>`;
  }
  const text = value.replace(/\r\n?/g, "\n");
  if (text.length > 32767 || text.split("\n").length > 254)
    throw new Error(`${ref} 的文字超過 Excel 儲存格上限`);
  // A string always stays inline text, including leading =, +, -, @ and tabs.
  return `${start} t="inlineStr"><is><t xml:space="preserve">${xml(text)}</t></is></c>`;
}

function worksheet({ name, rows }: Sheet) {
  if (rows.length > 1048576 || rows.some((row) => row.length > 16384))
    throw new Error(`工作表「${name}」超過 Excel 行列上限`);
  const widths: number[] = [];
  for (const row of rows) {
    row.forEach((value, i) => {
      let width = widths[i] ?? 12;
      for (const n of lineWidths(value)) width = Math.max(width, Math.min(52, n + 4));
      widths[i] = width;
    });
  }
  const last = `${column(Math.max(0, widths.length - 1))}${Math.max(1, rows.length)}`;
  const columns = widths
    .map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`)
    .join("");
  const data = rows
    .map((row, i) => {
      let lines = 1;
      const cells = row
        .map((value, j) => {
          const n = lineWidths(value).reduce(
            (sum, width) => sum + Math.max(1, Math.ceil(width / (widths[j] - 3))),
            0,
          );
          lines = Math.max(lines, n);
          return cell(value, `${column(j)}${i + 1}`, i === 0 ? 1 : 2);
        })
        .join("");
      const height = Math.min(409, lines * 17 + (i === 0 ? 11 : 5));
      return `<row r="${i + 1}" ht="${height}" customHeight="1">${cells}</row>`;
    })
    .join("");
  return `<worksheet xmlns="${main}">
    <dimension ref="A1:${last}"/>
    <sheetViews><sheetView workbookViewId="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
      <selection pane="bottomLeft" activeCell="A2" sqref="A2"/>
    </sheetView></sheetViews>
    ${columns ? `<cols>${columns}</cols>` : ""}
    <sheetData>${data}</sheetData>
    ${rows.length > 1 && rows[0].length ? `<autoFilter ref="A1:${last}"/>` : ""}
  </worksheet>`;
}

export async function workbookBlob(sheets: Sheet[], signal?: AbortSignal): Promise<Blob> {
  signal?.throwIfAborted();
  if (!sheets.length) throw new Error("請至少選擇一張工作表");
  const { zipSync } = await import("fflate");
  signal?.throwIfAborted();
  const parts: Record<string, Uint8Array> = {};
  const encoder = new TextEncoder();
  const add = (path: string, body: string) => {
    parts[path] = encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${body}`);
  };
  const used = new Set(["history"]);
  const links: string[] = [];
  const names: string[] = [];
  const types: string[] = [];
  // Give navigation and sign-out handlers a turn during large exports, and
  // once more after synchronous compression before the browser starts saving.
  let lastYield = performance.now();
  const yieldIfBusy = async () => {
    if (!signal) return;
    if (performance.now() - lastYield > 16) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      lastYield = performance.now();
    }
    signal.throwIfAborted();
  };
  for (const [index, sheet] of sheets.entries()) {
    const id = index + 1;
    const path = `worksheets/sheet${id}.xml`;
    add("xl/" + path, worksheet(sheet));
    names.push(
      `<sheet name="${xml(sheetTitle(sheet.name, used))}" sheetId="${id}" r:id="rId${id}"/>`,
    );
    links.push(`<Relationship Id="rId${id}" Type="${rel}/worksheet" Target="${path}"/>`);
    types.push(`<Override PartName="/xl/${path}" ContentType="${mime}.worksheet+xml"/>`);
    await yieldIfBusy();
  }
  add(
    "[Content_Types].xml",
    `<Types xmlns="${pkg}/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    <Override PartName="/xl/workbook.xml" ContentType="${mime}.sheet.main+xml"/>
    <Override PartName="/xl/styles.xml" ContentType="${mime}.styles+xml"/>
    ${types.join("")}</Types>`,
  );
  add(
    "_rels/.rels",
    `<Relationships xmlns="${pkg}/relationships">
    <Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  );
  add(
    "xl/workbook.xml",
    `<workbook xmlns="${main}" xmlns:r="${rel}">
    <bookViews><workbookView activeTab="0"/></bookViews><sheets>${names.join("")}</sheets></workbook>`,
  );
  add(
    "xl/_rels/workbook.xml.rels",
    `<Relationships xmlns="${pkg}/relationships">
    <Relationship Id="styles" Type="${rel}/styles" Target="styles.xml"/>${links.join("")}</Relationships>`,
  );
  add("xl/styles.xml", styles);
  const file = new Blob([zipSync(parts, { level: 6 })], { type: mime + ".sheet" });
  await yieldIfBusy();
  return file;
}

export async function saveWorkbook(
  name: string,
  sheets: Sheet[],
  signal?: AbortSignal,
): Promise<void> {
  const file = await workbookBlob(sheets, signal);
  signal?.throwIfAborted();
  const filename = name
    .replace(/\.xlsx$/i, "")
    .replace(/[<>:"/\\|?*\p{Cc}]/gu, "-")
    .trim()
    .replace(/[. ]+$/, "");
  const url = URL.createObjectURL(file);
  try {
    const link = document.createElement("a");
    link.download = (filename || "養殖紀錄") + ".xlsx";
    link.href = url;
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}
