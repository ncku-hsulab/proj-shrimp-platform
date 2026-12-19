import { useCallback, useState } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import { Button, Dialog } from "@ui";
import type { PageScan, Rect } from "../schema";
import { grid } from "../form/layout";

// Keep the scan local. Revoke each object URL on ref replacement,
// page switch or logout, including React's strict-mode remount.
function usePhoto(blob: Blob) {
  return useCallback(
    (el: SVGImageElement | HTMLImageElement | null) => {
      if (!el) return;
      const src = URL.createObjectURL(blob);
      if (el instanceof SVGImageElement) el.setAttribute("href", src);
      else el.src = src;
      return () => URL.revokeObjectURL(src);
    },
    [blob],
  );
}
function strip(row: number): Rect {
  return row < 0
    ? { x: 11, y: 40, width: 188, height: 13 }
    : {
        x: grid.left - 1,
        y: grid.firstRow + row * grid.rowHeight - 0.5,
        width: grid.right - grid.left + 2,
        height: grid.rowHeight + 1,
      };
}

export function Original({
  scan,
  focus,
  onFocus,
}: {
  scan: PageScan;
  focus: number;
  onFocus: (value: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [zoom, resize] = useState(1);
  const photo = usePhoto(scan.preview);
  const current = strip(focus);
  const caption = focus < 0 ? "現場時間" : "第 " + (focus + 1) + " 列";
  return (
    <div className="scan-original">
      <div className="scan-preview">
        <svg viewBox="0 0 210 297" role="img" aria-label={"已校正原紙，反白" + caption}>
          <image ref={photo} width="210" height="297" />
          <rect
            {...current}
            fill="#a31f3416"
            stroke="#a31f34"
            strokeWidth=".44"
            pointerEvents="none"
          />
          {Array.from({ length: scan.rowCount + 1 }, (_, i) => (
            <rect
              {...strip(i - 1)}
              key={i}
              fill="transparent"
              className="original-hit"
              onPointerDown={() => onFocus(i - 1)}
            />
          ))}
        </svg>
      </div>
      <div className="original-heading">
        <span>原稿 · {caption}</span>
        <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
          檢視整張
          <Maximize2 size={13} />
        </Button>
      </div>
      <svg
        className="matched-row"
        role="img"
        aria-label={caption + "原稿"}
        viewBox={`${current.x} ${current.y} ${current.width} ${current.height}`}
      >
        <image ref={photo} width="210" height="297" />
      </svg>
      <Dialog
        wide
        open={open}
        onOpenChange={setOpen}
        title="紙單原稿"
        footer={
          <>
            <Button aria-label="縮小原稿" disabled={zoom <= 1} onClick={() => resize(zoom - 0.5)}>
              <Minus size={15} />
            </Button>
            <output>{zoom * 100}%</output>
            <Button aria-label="放大原稿" disabled={zoom >= 4} onClick={() => resize(zoom + 0.5)}>
              <Plus size={15} />
            </Button>
            <Button variant="primary" onClick={() => setOpen(false)}>
              完成
            </Button>
          </>
        }
      >
        <div className="entire-page">
          <img ref={photo} alt="校正後的整張紙單" style={{ width: zoom * 100 + "%" }} />
        </div>
      </Dialog>
    </div>
  );
}
