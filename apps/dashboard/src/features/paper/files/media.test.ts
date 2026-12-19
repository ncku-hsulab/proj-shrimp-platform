import { expect, it } from "vitest";
import { mediaType, rasterSize } from "./media";

const MiB = 1024 * 1024;

function png(width: number, height: number) {
  const view = new DataView(new ArrayBuffer(24));
  [0x89504e47, 0x0d0a1a0a, 13, 0x49484452, width, height].forEach((value, i) =>
    view.setUint32(i * 4, value),
  );
  return new Uint8Array(view.buffer);
}

function jpeg(width: number, height: number, frame = 0xc0) {
  // APP1 contains thumbnail marker bytes. Its SOF is not the main photo.
  return new Uint8Array([
    0xff,
    0xd8,
    0xff,
    0xe1,
    0,
    6,
    0xff,
    0xc0,
    0,
    8,
    0xff,
    0xff,
    frame,
    0,
    11,
    8,
    height >> 8,
    height,
    width >> 8,
    width,
    1,
    1,
    0x11,
    0,
  ]);
}

it("以檔頭辨認無副檔名的 PNG、一般與漸進式 JPEG，跳過內嵌縮圖", () => {
  expect(mediaType(png(800, 1100), 400)).toBe("image/png");
  expect(mediaType(jpeg(6000, 4000), 24 * MiB)).toBe("image/jpeg");
  expect(mediaType(jpeg(5712, 4284), 15 * MiB)).toBe("image/jpeg");
  expect(mediaType(jpeg(4000, 6000, 0xc2), 32000)).toBe("image/jpeg");
  expect(() => mediaType(jpeg(900, 900).slice(0, -1), 23)).toThrow(/JPEG/);
  expect(() => mediaType(new Uint8Array(), 0)).toThrow(/空/);
  expect(() => mediaType(new Uint8Array([0xff, 0xd8, 0xff]), 3)).toThrow(/JPEG/);
});

it("像素、邊長與檔案大小在解碼之前分別檢查", () => {
  expect(() => mediaType(png(8000, 4000), 120)).toThrow(/像素/);
  expect(() => mediaType(jpeg(8193, 1024), 120)).toThrow(/長邊/);
  expect(() => mediaType(jpeg(5000, 5001, 0xc2), 120)).toThrow(/像素/);
  expect(() => mediaType(png(128, 96), 24 * MiB + 1)).toThrow(/24 MiB/);
  const pdf = new TextEncoder().encode("%PDF-1.7");
  expect(mediaType(pdf, 50 * MiB)).toBe("application/pdf");
  expect(mediaType(new TextEncoder().encode("\uFEFF\r\n%PDF-1.7"), 300)).toBe("application/pdf");
  expect(() => mediaType(pdf, 50 * MiB + 1)).toThrow(/50 MiB/);
});

it("保持照片方向與比例，僅向量頁放大，拒絕無法辨識的頁面比例", () => {
  expect(rasterSize(6000, 4000)).toMatchObject({ width: 2600, height: 1733 });
  expect(rasterSize(800, 1120)).toEqual({ width: 800, height: 1120, scale: 1 });
  expect(rasterSize(595, 842, true)).toMatchObject({ width: 1837, height: 2600 });
  expect(() => rasterSize(0, 0, true)).toThrow(/尺寸/);
  expect(() => rasterSize(Infinity, 800, true)).toThrow(/尺寸/);
  expect(() => rasterSize(1, 800, true)).toThrow(/比例/);
});
