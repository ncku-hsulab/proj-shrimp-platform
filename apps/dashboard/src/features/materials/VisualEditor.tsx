import { useId, useState } from "react";
import { AutoHeight, Button, Field } from "@ui";
import { ImagePlus, Pencil, RotateCcw } from "lucide-react";
import type { Material, MaterialVisual } from "@/api/types";
import { MaterialMark, wraps } from "./MaterialMark";
import "./visual-editor.css";

const templates = [
  ["feed", "飼料袋"],
  ["additive", "添加劑"],
  ["carbon", "滴劑"],
  ["jar", "藥罐"],
  ["fresh", "貝類"],
  ["live", "活餌"],
] as const;
const colors = ["琥珀", "松綠", "靛藍", "珊瑚"];

async function thumbnail(file: File) {
  if (!["image/png", "image/jpeg"].includes(file.type) || file.size > 4 * 1024 * 1024)
    throw new Error();
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error();
    const scale = 64 / Math.max(bitmap.width, bitmap.height);
    const width = bitmap.width * scale,
      height = bitmap.height * scale;
    ctx.drawImage(bitmap, (64 - width) / 2, (64 - height) / 2, width, height);
    return canvas.toDataURL("image/png").split(",")[1];
  } finally {
    bitmap.close();
  }
}

export function VisualEditor({
  item,
  change,
  busy,
}: {
  item: Material;
  change: (visual?: MaterialVisual) => void;
  busy: (loading: boolean) => void;
}) {
  const [open, toggle] = useState(false);
  const [error, failed] = useState(false);
  const id = useId();
  const visual = item.visual ?? { shape: item.category, tone: 0 };
  const [reading, read] = useState(false);
  async function upload(file: File) {
    read(true);
    busy(true);
    failed(false);
    try {
      change({ ...visual, shape: "image", png: await thumbnail(file) });
    } catch {
      failed(true);
    } finally {
      read(false);
      busy(false);
    }
  }
  return (
    <div className="visual-editor">
      <button
        type="button"
        className="visual-preview"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => toggle(!open)}
      >
        <MaterialMark item={item} size={92} />
        <span>
          <Pencil size={14} />
          編輯圖示
        </span>
      </button>
      <AutoHeight>
        {open && (
          <fieldset id={id} disabled={reading} className="visual-controls">
            <div className="visual-grid">
              {templates.map(([shape, label]) => {
                const option = { ...visual, shape, png: undefined };
                return (
                  <button
                    type="button"
                    key={shape}
                    aria-label={label}
                    aria-pressed={shape === visual.shape}
                    onClick={() => {
                      failed(false);
                      change(option);
                    }}
                  >
                    <MaterialMark item={{ ...item, visual: option }} size={40} />
                  </button>
                );
              })}
            </div>
            <div className="visual-colors">
              {wraps.map(([, band], tone) => (
                <button
                  type="button"
                  aria-label={colors[tone]}
                  aria-pressed={tone === visual.tone}
                  key={band}
                  onClick={() => change({ ...visual, tone })}
                >
                  <i style={{ background: band }} />
                </button>
              ))}
            </div>
            <Field label="圖示代號">
              <input
                value={visual.label ?? ""}
                maxLength={3}
                placeholder="最多 3 字"
                onChange={(e) => change({ ...visual, label: e.target.value })}
              />
            </Field>
            <label className="visual-upload">
              <ImagePlus size={17} />
              {reading ? "處理中…" : "上傳圖片"}
              <input
                type="file"
                accept="image/png,image/jpeg"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void upload(file);
                }}
              />
            </label>
            {error && (
              <small className="warning" role="alert">
                請選擇 4 MB 內的 JPEG 或 PNG。
              </small>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                failed(false);
                change();
              }}
            >
              <RotateCcw size={14} />
              使用預設
            </Button>
          </fieldset>
        )}
      </AutoHeight>
    </div>
  );
}
