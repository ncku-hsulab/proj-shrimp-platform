import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it, vi } from "vitest";
import { saveWorkbook, workbookBlob } from "./workbook";

async function readParts(blob: Blob) {
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  return (key: string) => strFromU8(files[key]);
}

describe("Excel 月結匯出", () => {
  it("keeps sheets in order and freezes and styles the first row", async () => {
    const blob = await workbookBlob([
      {
        name: "花蓮場",
        rows: [
          ["池號", "實投量 g", "備註"],
          ["12E-1", 0, "第一行\r\n第二行\n第三行"],
        ],
      },
      { name: '觀測 & "補記"', rows: [["水質"], [7.93]] },
    ]);
    expect(blob.type).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    const part = await readParts(blob);
    expect(part("_rels/.rels")).toContain('Target="xl/workbook.xml"');
    expect(part("xl/workbook.xml")).toMatch(/name="花蓮場".*name="觀測 &amp; &quot;補記&quot;"/);
    for (const id of [1, 2]) {
      const path = `worksheets/sheet${id}.xml`;
      expect(part("xl/_rels/workbook.xml.rels")).toContain(`Target="${path}"`);
      expect(part("[Content_Types].xml")).toContain(`PartName="/xl/${path}"`);
      const sheet = part("xl/" + path);
      expect(sheet).toContain('topLeftCell="A2" activePane="bottomLeft" state="frozen"');
      expect(sheet).toContain('r="A1" s="1"');
    }
    const first = part("xl/worksheets/sheet1.xml");
    expect(first).toContain('<autoFilter ref="A1:C2"/>');
    expect(first).toContain("第一行\n第二行\n第三行");
    expect(first).toContain('<row r="2" ht="56"');
    expect(part("xl/styles.xml")).toContain('wrapText="1"');
  });

  it("stores numbers and booleans as values and never interprets user text as a formula", async () => {
    const values = ["=1+2", "+A1", "-2+3", "@SUM(A1)", "\t=1", "0012", "  =2", "</t></is><f>X</f>"];
    const part = await readParts(
      await workbookBlob([
        { name: "資料", rows: [["欄位"], [0, -12.75, true, false, null, undefined], values] },
      ]),
    );
    const data = part("xl/worksheets/sheet1.xml");
    expect(data).toContain('r="A2" s="2" t="n"><v>0</v>');
    expect(data).toContain('r="B2" s="2" t="n"><v>-12.75</v>');
    expect(data).toContain('r="C2" s="2" t="b"><v>1</v>');
    expect(data).toContain('r="D2" s="2" t="b"><v>0</v>');
    expect(data).toContain('<c r="E2" s="2"/><c r="F2" s="2"/>');
    for (const v of values.slice(0, -1))
      expect(data).toContain(`t="inlineStr"><is><t xml:space="preserve">${v}</t>`);
    expect(data).toContain("&lt;f&gt;X&lt;/f&gt;");
    expect(data).not.toMatch(/<f[ >]/);
  });

  it("measures Chinese text, wraps long lines and names columns beyond Z", async () => {
    const long = "養殖日期池號";
    const row = ["ABCDEF", long, "長".repeat(80), ...Array<string>(24).fill("其他")];
    const part = await readParts(await workbookBlob([{ name: "量測", rows: [row] }]));
    const data = part("xl/worksheets/sheet1.xml");
    expect(data).toContain('min="1" max="1" width="12"');
    expect(data).toContain('min="2" max="2" width="16"');
    expect(data).toContain('min="3" max="3" width="52"');
    expect(data).toContain('r="AA1"');
    expect(data).toContain('<row r="1" ht="79"');
  });

  it("disambiguates illegal, reserved, repeated and long sheet names", async () => {
    const raw = [
      "'月結/紀錄'",
      "月結:紀錄",
      "History",
      "aBc",
      "AbC",
      " ",
      "蝦".repeat(30) + "🦐",
      "蝦".repeat(55),
    ];
    const part = await readParts(await workbookBlob(raw.map((name) => ({ name, rows: [] }))));
    const names = Array.from(
      part("xl/workbook.xml").matchAll(/<sheet name="([^"]+)"/g),
      (match) => match[1],
    );
    expect(names).toEqual([
      "月結-紀錄",
      "月結-紀錄 (2)",
      "History (2)",
      "aBc",
      "AbC (2)",
      "工作表",
      "蝦".repeat(30),
      "蝦".repeat(31),
    ]);
    expect(part("xl/worksheets/sheet1.xml")).toContain('<dimension ref="A1:A1"');
  });

  it("reports unsupported workbook sizes and invalid numbers instead of silently truncating data", async () => {
    await expect(workbookBlob([])).rejects.toThrow("工作表");
    await expect(workbookBlob([{ name: "寬表", rows: [Array<string>(16385)] }])).rejects.toThrow(
      "行列上限",
    );
    await expect(workbookBlob([{ name: "長文", rows: [["蝦".repeat(32768)]] }])).rejects.toThrow(
      "A1",
    );
    await expect(workbookBlob([{ name: "計算", rows: [["總量"], [null, NaN]] }])).rejects.toThrow(
      "B2",
    );
  });

  it("starts one local .xlsx download and releases its object URL", async () => {
    vi.useFakeTimers();
    const link = { download: "", href: "", click: vi.fn() };
    const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.stubGlobal("document", { createElement: () => link });
    try {
      await saveWorkbook("花蓮/12月.xlsx", [{ name: "盤點", rows: [["池號"]] }]);
      expect(link.download).toBe("花蓮-12月.xlsx");
      expect(link.href).toBe("blob:test");
      expect(link.click).toHaveBeenCalledOnce();
      expect(create).toHaveBeenCalledWith(expect.any(Blob));
      expect(revoke).not.toHaveBeenCalled();
      vi.runAllTimers();
      expect(revoke).toHaveBeenCalledWith("blob:test");
    } finally {
      vi.useRealTimers();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });
});
